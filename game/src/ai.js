// The brains: how teammates hold shape, opponents press, goalkeepers guard
// the line, and attackers decide between dribbling, passing and shooting.
// One function per role, all reading the same match state, so the outline
// shows what each part of the game does. Difficulty scales the away side.

import { GOAL, PITCH, TUNE } from './config.js';
import { gaussian } from './rng.js';
import {
  attackGoalX,
  dist,
  kickBall,
  movePlayerToward,
  nearestPlayer,
  ownGoalX,
  passSpeedFor,
} from './physics.js';

// Where a player should stand when their team does not have the ball: their
// formation slot, pulled toward the ball so the shape shifts as a unit.
export function defensiveSpot(player, ball, attackRight) {
  const goalX = ownGoalX(player.team, attackRight);
  const pull = 0.35;
  const slotX = player.homeX + (ball.x - player.homeX) * pull * 0.5;
  const slotY = player.homeY + (ball.y - player.homeY) * pull;
  // The back line never drifts past its own goal.
  const clampedX =
    goalX === 0
      ? Math.max(slotX, 30)
      : Math.min(slotX, PITCH.width - 30);
  return { x: clampedX, y: slotY };
}

// Where a player should stand when their team has the ball: push up, spread
// wide, and make a run into the space ahead of the carrier.
export function attackingSpot(player, ball, attackRight) {
  const goalX = attackGoalX(player.team, attackRight);
  const direction = goalX === PITCH.width ? 1 : -1;
  const upfield = player.role === 'FW' ? 0.34 : player.role === 'MF' ? 0.2 : 0.08;
  return {
    x: player.homeX + direction * PITCH.width * upfield + (ball.x - player.homeX) * 0.12,
    y: player.homeY + (ball.y - player.homeY) * 0.18,
  };
}

// Pick the best pass target for a carrier: the teammate furthest upfield who
// is not tightly marked, preferring one in the direction of the attack.
export function bestPassTarget(players, carrier, attackRight) {
  const goalX = attackGoalX(carrier.team, attackRight);
  const direction = goalX === PITCH.width ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const p of players) {
    if (p.team !== carrier.team || p === carrier) continue;
    const upfield = (p.x - carrier.x) * direction;
    const d = dist(p.x, p.y, carrier.x, carrier.y);
    if (d < 40) continue;
    // Penalise targets with an opponent breathing down their neck.
    let mark = 0;
    for (const q of players) {
      if (q.team === carrier.team) continue;
      mark = Math.max(mark, 1 - dist(q.x, q.y, p.x, p.y) / 120);
    }
    const score = upfield * 1.2 - d * 0.4 - mark * 160;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

// Where a dribbling carrier heads: a shooting spot short of the goal, not
// the goal line itself — a carrier who runs into the net can only shoot
// sideways along it.
export function dribbleTarget(player, attackRight) {
  const goalX = attackGoalX(player.team, attackRight);
  const dir = goalX === PITCH.width ? -1 : 1;
  return {
    x: goalX + dir * 140,
    y: PITCH.height / 2 + (player.y < PITCH.height / 2 ? -55 : 55),
  };
}
export function carrierDecision(state, carrier, rng) {
  const { ball, players, attackRight, difficulty } = state;
  const goalX = attackGoalX(carrier.team, attackRight);
  const goalY = PITCH.height / 2;
  const goalDist = dist(carrier.x, carrier.y, goalX, goalY);
  const pressed = players.some(
    (q) => q.team !== carrier.team && dist(q.x, q.y, carrier.x, carrier.y) < 60,
  );
  const react = carrier.team === 0 ? 0.85 : difficulty.oppReact;
  if (rng() > react) return { action: 'dribble' };
  if (goalDist < TUNE.shootRange && rng() < 0.6) {
    // Aim for a corner of the goal mouth, not the keeper's chest: pick a
    // side and a distance from the centre post, so some shots beat the dive.
    // A little error keeps some shots wide of the post entirely.
    const side = rng() < 0.5 ? -1 : 1;
    const aimY = goalY + side * (28 + rng() * 38) + gaussian(rng) * 22;
    return { action: 'shoot', angle: Math.atan2(aimY - carrier.y, goalX - carrier.x) };
  }
  if (pressed || rng() < 0.3) {
    const target = bestPassTarget(players, carrier, attackRight);
    if (target) return { action: 'pass', target };
  }
  return { action: 'dribble' };
}

// Drive one AI-controlled player for a tick. `controlled` is the human's
// player (skipped); everyone else runs their role logic. Returns an event
// string ('pass' | 'shoot' | 'tackle' | null) for the match log.
export function drivePlayer(state, player, dt, rng) {
  const { ball, players, difficulty } = state;
  const speedScale = player.team === 0 ? 1 : difficulty.oppSpeed;
  const tired = player.stamina < 30 ? 0.88 : 1;
  const speed = TUNE.playerSpeed * speedScale * tired;

  if (player.role === 'GK') return driveKeeper(state, player, dt, rng, speed);

  const hasBall = ball.owner === player;
  const teamHasBall = ball.owner && ball.owner.team === player.team;
  const loose = !ball.owner;
  if (player.decideTimer > 0) player.decideTimer -= dt;

  if (hasBall) {
    // Decide at most twice a second: without this the carrier shoots or
    // passes on nearly every tick and the match turns into pinball.
    if (player.decideTimer > 0) {
      const spot = dribbleTarget(player, state.attackRight);
      movePlayerToward(player, spot.x, spot.y, speed, dt);
      return null;
    }
    const decision = carrierDecision(state, player, rng);
    player.decideTimer = 0.4 + rng() * 0.3;
    const goalX = attackGoalX(player.team, state.attackRight);
    if (decision.action === 'shoot') {
      const power = 0.75 + rng() * 0.25;
      kickBall(ball, player, decision.angle, TUNE.shotSpeed * power, TUNE.shotLift * power);
      state.stats[player.team].shots += 1;
      return 'shoot';
    }
    if (decision.action === 'pass' && decision.target) {
      const t = decision.target;
      // Lead the receiver slightly so the pass arrives ahead of them.
      const lead = 0.25;
      const angle = Math.atan2(
        t.y + t.vy * lead - player.y,
        t.x + t.vx * lead - player.x,
      );
      kickBall(ball, player, angle, passSpeedFor(player, t), 0, t);
      state.stats[player.team].passes += 1;
      return 'pass';
    }
    // Dribble: head for the shooting spot, veering away from the nearest
    // opponent — never run past it onto the goal line.
    const nearest = nearestPlayer(players, 1 - player.team, player.x, player.y);
    const spot = dribbleTarget(player, state.attackRight);
    let tx = spot.x;
    let ty = spot.y;
    if (nearest && dist(nearest.x, nearest.y, player.x, player.y) < 70) {
      ty = player.y + (player.y < nearest.y ? -90 : 90);
      tx = player.x + (spot.x - player.x) * 0.4;
    }
    movePlayerToward(player, tx, ty, speed, dt);
    return null;
  }

  // No ball: press, mark, or hold shape.
  if (loose) {
    // A loose ball is chased to its intercept point by the nearest player
    // of each team, so a pass is met by its receiver instead of rolling on
    // past them and into the goal behind them. The intended receiver of a
    // pass or clearance always comes to meet it, even when a nearer
    // teammate would otherwise chase — otherwise every goalkeeper clearance
    // is intercepted and one team starves.
    const ix = ball.x + ball.vx * 0.35;
    const iy = ball.y + ball.vy * 0.35;
    let chaser = nearestPlayer(players, player.team, ix, iy);
    if (ball.target && ball.target.team === player.team) chaser = ball.target;
    if (chaser === player) {
      movePlayerToward(player, ix, iy, speed * 1.08, dt);
      return tryTackle(state, player, rng);
    }
    const spot = defensiveSpot(player, ball, state.attackRight);
    movePlayerToward(player, spot.x, spot.y, speed * 0.85, dt);
    return tryTackle(state, player, rng);
  }
  const ballNear = dist(player.x, player.y, ball.x, ball.y);
  const isPresser =
    !teamHasBall
      ? nearestPlayer(players, player.team, ball.x, ball.y, player.role === 'GK' ? player : null) === player
      : false;
  if (isPresser && ballNear < 420) {
    movePlayerToward(player, ball.x, ball.y, speed * 1.08, dt);
    return tryTackle(state, player, rng);
  }
  const spot = teamHasBall
    ? attackingSpot(player, ball, state.attackRight)
    : defensiveSpot(player, ball, state.attackRight);
  // Midfielders cheat toward the ball when it is loose nearby.
  if (loose && player.role === 'MF' && ballNear < 200) {
    movePlayerToward(player, ball.x, ball.y, speed, dt);
  } else {
    movePlayerToward(player, spot.x, spot.y, speed * 0.85, dt);
  }
  return tryTackle(state, player, rng);
}

// A defender close to the carrier lunges for the ball. Success depends on
// difficulty (the human's tackles are the player's own input, handled in
// match.js); a failed lunge leaves the tackler briefly flat-footed.
export function tryTackle(state, player, rng) {
  const { ball } = state;
  if (!ball.owner || ball.owner.team === player.team) return null;
  if (player.tackleTimer > 0) return null;
  const carrier = ball.owner;
  if (dist(player.x, player.y, carrier.x, carrier.y) > TUNE.tackleRadius) return null;
  player.tackleTimer = TUNE.tackleCooldown;
  const chance = player.team === 0 ? 0.5 : state.difficulty.tackle;
  if (rng() < chance) {
    ball.owner = player;
    carrier.hasBall = false;
    player.hasBall = true;
    ball.lastTouch = player.team;
    return 'tackle';
  }
  return null;
}

// The goalkeeper: hold the line between the ball and the goal mouth, shuffle
// with the ball, and dive at fast shots heading for the net.
export function driveKeeper(state, keeper, dt, rng, speed) {
  const { ball } = state;
  const goalX = ownGoalX(keeper.team, state.attackRight);
  const dir = goalX === 0 ? 1 : -1; // stand just off the line, inside the box
  const baseX = goalX + dir * 34;
  const ballComing =
    !ball.owner &&
    Math.hypot(ball.vx, ball.vy) > 320 &&
    ((goalX === 0 && ball.vx < 0) || (goalX === PITCH.width && ball.vx > 0)) &&
    Math.abs(ball.x - goalX) < 340;
  if (ballComing && ball.z < 40) {
    const timeToLine = Math.abs((goalX - ball.x) / (ball.vx || 1));
    const arriveY = ball.y + ball.vy * timeToLine;
    // Dive at any on-target shot, not only ones inside arm's reach: the
    // lunge itself is what decides the save, so the gate must not.
    if (timeToLine < 0.3) {
      // Dive: lunge at the ball's arrival point. Even a well-placed dive
      // does not always hold the ball — a hard corner shot can be parried
      // instead of caught, and a parried ball stays live.
      keeper.dive = 0.45;
      keeper.diveX = goalX;
      keeper.diveY = arriveY;
      movePlayerToward(keeper, goalX, arriveY, speed * 1.0, dt);
      if (dist(keeper.x, keeper.y, ball.x, ball.y) < 24) {
        const saveChance = keeper.team === 0 ? 0.6 : 0.4 + state.difficulty.gkReach * 0.1;
        if (rng() < saveChance) {
          ball.owner = keeper;
          keeper.hasBall = true;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          state.stats[keeper.team].saves += 1;
          return 'save';
        }
        if (rng() < 0.4) {
          // Spilled: the glove gets there but the ball squirms through and
          // on into the net — a goal the keeper will want back.
          ball.vx = (goalX === 0 ? -1 : 1) * Math.abs(ball.vx) * 0.55;
          ball.vy *= 0.3;
          ball.vz = 0;
          return 'fumble';
        }
        // Parry: punch the ball wide and high, still in play.
        ball.vx = -ball.vx * 0.25 + (rng() - 0.5) * 120;
        ball.vy = (rng() - 0.5) * 420;
        ball.vz = 90;
        ball.x = keeper.x + (goalX === 0 ? 20 : -20);
        return 'parry';
      }
      return null;
    }
  }
  // Position: track the ball laterally, shading toward the near post.
  const targetY = PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.3;
  movePlayerToward(keeper, baseX, targetY, speed * 0.9, dt);
  // A keeper who catches a loose ball near the box clears it upfield.
  if (ball.owner === keeper) {
    const goalX2 = attackGoalX(keeper.team, state.attackRight);
    const target = bestPassTarget(state.players, keeper, state.attackRight);
    if (target && rng() < 0.7) {
      kickBall(ball, keeper, Math.atan2(target.y - keeper.y, target.x - keeper.x), passSpeedFor(keeper, target), 0, target);
    } else {
      // No safe teammate: clear to a wing, never straight down the middle
      // at the opposite goal — a clearance must not score itself.
      const wingY = keeper.y < PITCH.height / 2 ? 90 : PITCH.height - 90;
      kickBall(ball, keeper, Math.atan2(wingY - keeper.y, goalX2 - keeper.x), TUNE.passSpeed * 1.15, 30);
    }
    return 'clearance';
  }
  return null;
}

// The screenshot stager's autopilot: the human side plays itself with the
// same decisions the AI uses, so a staged frame is a real passage of play.
export function autopilotControl(state, player, dt, rng) {
  if (state.ball.owner === player) {
    // Same twice-a-second decision rhythm as the AI, or the staged scenes
    // turn into a shooting gallery.
    if (player.decideTimer > 0) {
      player.decideTimer -= dt;
      const spot = dribbleTarget(player, state.attackRight);
      movePlayerToward(player, spot.x, spot.y, TUNE.playerSpeed, dt);
      return null;
    }
    player.decideTimer = 0.4 + rng() * 0.3;
    const decision = carrierDecision(state, player, rng);
    const goalX = attackGoalX(player.team, state.attackRight);
    if (decision.action === 'shoot') {
      const power = 0.8 + rng() * 0.2;
      kickBall(state.ball, player, decision.angle, TUNE.shotSpeed * power, TUNE.shotLift * power);
      state.stats[player.team].shots += 1;
      return 'shoot';
    }
    if (decision.action === 'pass' && decision.target) {
      const t = decision.target;
      kickBall(state.ball, player, Math.atan2(t.y - player.y, t.x - player.x), passSpeedFor(player, t), 0, t);
      state.stats[player.team].passes += 1;
      return 'pass';
    }
    const spot = dribbleTarget(player, state.attackRight);
    movePlayerToward(player, spot.x, spot.y, TUNE.playerSpeed, dt);
    return null;
  }
  return drivePlayer(state, player, dt, rng);
}
