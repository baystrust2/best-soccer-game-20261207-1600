// Ball and player physics: dribbling, kicks, post bounces, goal detection.
// The match module owns the rules (throw-ins, corners, goals); this module
// only moves bodies and reports what crossed a line.

import { BALL_RADIUS, GOAL, PITCH, PLAYER_RADIUS, TUNE } from './config.js';

export function makePlayer(team, role, number, x, y) {
  return {
    team,
    role,
    number,
    x,
    y,
    vx: 0,
    vy: 0,
    homeX: x,
    homeY: y,
    stamina: 100,
    tackleTimer: 0,
    decideTimer: 0, // AI re-decides only when this hits zero
    facing: team === 0 ? 0 : Math.PI, // radians; 0 faces right
    hasBall: false,
    dive: 0, // goalkeeper dive timer, > 0 while lunging
    diveX: 0,
    diveY: 0,
  };
}

export function makeBall() {
  return {
    x: PITCH.width / 2,
    y: PITCH.height / 2,
    vx: 0,
    vy: 0,
    z: 0, // height above the turf; a shot rises, then gravity brings it down
    vz: 0,
    lastTouch: -1, // team index that last touched it, for throw-ins/corners
    owner: null, // the player dribbling it, or null when loose
    spin: 0,
    grace: 0, // seconds after a kick during which nobody may trap it, so a
    // pass or shot travels instead of dying on the nearest boot
    target: null, // the intended receiver of a pass, who may trap it early
  };
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Move one player toward a target at up to `speed`, with acceleration and
// friction; stamina gates the sprint multiplier. Returns distance travelled.
export function movePlayerToward(player, tx, ty, speed, dt) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    player.vx *= Math.max(0, 1 - TUNE.friction * dt * 4);
    player.vy *= Math.max(0, 1 - TUNE.friction * dt * 4);
    return 0;
  }
  // Arrive gently: the wanted speed shrinks with the distance, so a player
  // stops on their spot instead of orbiting it at full pace.
  const want = Math.min(speed, d * 6);
  player.vx += (dx / d) * want * TUNE.accel * dt * 0.12;
  player.vy += (dy / d) * want * TUNE.accel * dt * 0.12;
  const sp = Math.hypot(player.vx, player.vy);
  const cap = speed * 1.15;
  if (sp > cap) {
    player.vx = (player.vx / sp) * cap;
    player.vy = (player.vy / sp) * cap;
  }
  player.facing = Math.atan2(player.vy, player.vx);
  return sp * dt;
}

export function integratePlayer(player, dt) {
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.vx *= Math.max(0, 1 - TUNE.friction * dt);
  player.vy *= Math.max(0, 1 - TUNE.friction * dt);
  // Keep bodies on the pitch (goalkeepers may step a little behind the line).
  const m = PLAYER_RADIUS;
  player.x = Math.max(m - 8, Math.min(PITCH.width - m + 8, player.x));
  player.y = Math.max(m, Math.min(PITCH.height - m, player.y));
  if (player.tackleTimer > 0) player.tackleTimer -= dt;
  if (player.dive > 0) player.dive -= dt;
}

// Push overlapping players apart so the pack never collapses into one dot.
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 1.7;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

// Roll the ball, apply gravity to its height, bounce it off the posts, and
// report where it left the pitch: 'goal-left' / 'goal-right' when it crosses
// a goal line inside the posts, 'out-top' / 'out-bottom' / 'out-left' /
// 'out-right' for the other lines, null while it stays in play.
export function integrateBall(ball, dt) {
  if (ball.owner) {
    // A dribbled ball rides just ahead of its carrier, on the ground. It is
    // clamped to the pitch: a keeper facing their own goal line must not
    // carry the ball behind the line, or the next clearance reads as a goal.
    const p = ball.owner;
    ball.x = Math.max(0, Math.min(PITCH.width, p.x + Math.cos(p.facing) * TUNE.dribbleDistance));
    ball.y = Math.max(0, Math.min(PITCH.height, p.y + Math.sin(p.facing) * TUNE.dribbleDistance));
    ball.z = 0;
    ball.vx = p.vx;
    ball.vy = p.vy;
    ball.spin += Math.hypot(p.vx, p.vy) * dt * 0.05;
    return null;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= TUNE.gravity * dt;
  if (ball.grace > 0) ball.grace -= dt;
  if (ball.z < 0) {
    ball.z = 0;
    ball.vz = 0;
  }
  const damp = Math.max(0, 1 - TUNE.ballFriction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.03;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const goalTop = PITCH.height / 2 - GOAL.width / 2;
  const goalBottom = PITCH.height / 2 + GOAL.width / 2;
  const inMouth = ball.y > goalTop && ball.y < goalBottom;
  // Goal posts: the ball bounces off the two posts of either goal.
  for (const gx of [0, PITCH.width]) {
    for (const gy of [goalTop, goalBottom]) {
      const d = dist(ball.x, ball.y, gx, gy);
      if (d < BALL_RADIUS + GOAL.post && d > 0.01) {
        const nx = (ball.x - gx) / d;
        const ny = (ball.y - gy) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= TUNE.ballBounce;
          ball.vy *= TUNE.ballBounce;
        }
        ball.x = gx + nx * (BALL_RADIUS + GOAL.post);
        ball.y = gy + ny * (BALL_RADIUS + GOAL.post);
      }
    }
  }
  // Goal line crossings, only while the ball is low enough to count.
  if (ball.x < -BALL_RADIUS && ball.z < 26) {
    return inMouth ? 'goal-left' : 'out-left';
  }
  if (ball.x > PITCH.width + BALL_RADIUS && ball.z < 26) {
    return inMouth ? 'goal-right' : 'out-right';
  }
  if (ball.y < -BALL_RADIUS) return 'out-top';
  if (ball.y > PITCH.height + BALL_RADIUS) return 'out-bottom';
  return null;
}

// Kick the ball loose from a player with a speed and direction, optionally
// with lift. The kicker becomes lastTouch and loses the dribble. A pass
// names its receiver, who may trap the ball before the grace expires.
export function kickBall(ball, from, angle, speed, lift = 0, target = null) {
  ball.owner = null;
  from.hasBall = false;
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.vz = lift;
  ball.lastTouch = from.team;
  ball.grace = 0.3;
  ball.target = target;
}

// A pass kicked just hard enough to die at its receiver: with the rolling
// friction, a ball kicked at speed v travels about v / 0.85 units, so the
// speed follows the distance instead of blasting every ball past its man.
export function passSpeedFor(from, to) {
  return Math.min(430, Math.max(200, dist(from.x, from.y, to.x, to.y) * 0.95));
}

// The nearest free player of `team` to a point, used for throw-ins and
// kickoffs, and for the AI to pick a presser.
export function nearestPlayer(players, team, x, y, exclude = null) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.team !== team || p === exclude) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Goal mouth centre for a team: the goal it attacks. Team 0 attacks right
// in the first half; `attackRight` flips after half-time.
export function attackGoalX(team, attackRight) {
  const attacksRight = team === 0 ? attackRight : !attackRight;
  return attacksRight ? PITCH.width : 0;
}

export function ownGoalX(team, attackRight) {
  return attackGoalX(team, attackRight) === PITCH.width ? 0 : PITCH.width;
}
