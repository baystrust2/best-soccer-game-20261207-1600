// The match: phases, the clock, restarts, goals and the scoreboard's facts.
// The simulation ticks here; physics moves bodies, AI moves players, and
// this module decides what a crossing, a whistle or a second means.

import {
  BALL_RADIUS,
  FORMATION,
  GOAL,
  HALF_SECONDS,
  MATCH_LENGTHS,
  PITCH,
  TEAMS,
  TUNE,
} from './config.js';
import { gaussian, mulberry32 } from './rng.js';
import {
  attackGoalX,
  dist,
  integrateBall,
  integratePlayer,
  kickBall,
  makeBall,
  makePlayer,
  nearestPlayer,
  ownGoalX,
  passSpeedFor,
  separatePlayers,
} from './physics.js';
import { autopilotControl, bestPassTarget, drivePlayer } from './ai.js';

export const PHASE = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  SETPIECE: 'setpiece', // throw-in, corner or goal kick, ball placed, waiting
  HALFTIME: 'halftime',
  FULLTIME: 'fulltime',
  PAUSED: 'paused',
};

const KICKOFF_WAIT = 1.2;
const GOAL_WAIT = 2.8;
const SETPIECE_WAIT = 1.4;
const HALFTIME_WAIT = 4;

export function newMatch(options = {}) {
  const length = MATCH_LENGTHS.find((m) => m.id === options.lengthId) || MATCH_LENGTHS[0];
  const difficulty = options.difficulty || null;
  const seed = options.seed ?? ((Math.random() * 1e9) | 0);
  const state = {
    rng: mulberry32(seed),
    seed,
    difficulty,
    length,
    phase: PHASE.TITLE,
    phaseTimer: 0,
    pausedFrom: null,
    clock: 0, // seconds of played time, 0..length.seconds
    half: 1,
    attackRight: true, // team 0 attacks right in the first half
    scores: [0, 0],
    players: [],
    ball: makeBall(),
    controlled: null, // the human's player object
    controlledTeam: 0,
    charge: 0, // shot charge while Space is held, 0..1
    aimAngle: 0,
    events: [], // { text, time } feed, newest first
    stats: [
      { shots: 0, passes: 0, saves: 0, possession: 0 },
      { shots: 0, passes: 0, saves: 0, possession: 0 },
    ],
    lastGoal: null, // { team, scorer } for the celebration banner
    goalLog: [], // { team, clock, lastTouch, speed, z } — how each goal happened
    setPiece: null, // { kind, team, x, y } while placing a restart
    shotLog: [],
    autopilot: false, // the screenshot stager drives the human side
    crowdExcitement: 0.25,
    goalFlash: 0,
  };
  placeTeams(state);
  return state;
}

// Line both teams up in formation for a kickoff. The attacking team's
// forward and midfielder stand either side of the ball at centre.
export function placeTeams(state, kickoffTeam = 0) {
  const { players } = state;
  players.length = 0;
  for (let team = 0; team < 2; team += 1) {
    const attacksRight = team === 0 ? state.attackRight : !state.attackRight;
    for (const slot of FORMATION) {
      const fx = attacksRight ? slot.x : 1 - slot.x;
      const x = fx * PITCH.width;
      const y = slot.y * PITCH.height;
      players.push(makePlayer(team, slot.role, slot.number, x, y));
    }
  }
  // Kickoff pair: the forward just behind the ball, the midfielder beside.
  const kickers = players.filter((p) => p.team === kickoffTeam && (p.role === 'FW' || p.role === 'MF'));
  kickers[0].x = PITCH.width / 2 - 26;
  kickers[0].y = PITCH.height / 2 - 12;
  kickers[1].x = PITCH.width / 2 - 26;
  kickers[1].y = PITCH.height / 2 + 12;
  state.ball = makeBall();
  const fw = kickers[0];
  state.ball.owner = fw;
  fw.hasBall = true;
  state.ball.lastTouch = kickoffTeam;
  state.controlled = players.find((p) => p.team === state.controlledTeam && p.role === 'FW');
  state.charge = 0;
}

export function startMatch(state) {
  state.phase = PHASE.KICKOFF;
  state.phaseTimer = KICKOFF_WAIT;
  state.clock = 0;
  state.half = 1;
  state.scores = [0, 0];
  state.events = [];
  state.stats = [
    { shots: 0, passes: 0, saves: 0, possession: 0 },
    { shots: 0, passes: 0, saves: 0, possession: 0 },
  ];
  state.lastGoal = null;
  state.attackRight = true;
  placeTeams(state, 0);
  addEvent(state, 'Kick-off at the Lantern Yard — Ember Rovers get us going!');
}

export function addEvent(state, text) {
  state.events.unshift({ text, clock: state.clock });
  if (state.events.length > 4) state.events.length = 4;
}

export function clockLabel(state) {
  const totalMinutes = 90;
  const played = (state.clock / state.length.seconds) * totalMinutes;
  const minute = Math.min(90, Math.floor(played) + 1);
  const extra = state.half === 2 && played >= 90 ? '+' : '';
  return `${minute}'${extra}`;
}

export function halfLabel(state) {
  if (state.phase === PHASE.FULLTIME) return 'FULL-TIME';
  if (state.phase === PHASE.HALFTIME) return 'HALF-TIME';
  return state.half === 1 ? '1ST HALF' : '2ND HALF';
}

// The human shoots: hold Space to charge, release to strike. Power grows
// with the charge and with fresh legs; the aim is the goal mouth, spread by
// error so a rushed shot can miss.
export function humanShoot(state) {
  const player = state.controlled;
  const ball = state.ball;
  if (!player || ball.owner !== player) return false;
  const goalX = attackGoalX(player.team, state.attackRight);
  const goalY = PITCH.height / 2;
  const power = 0.55 + state.charge * 0.45;
  const tired = player.stamina < TUNE.staminaShootFloor ? 0.8 : 1;
  const spread = gaussian(state.rng) * 46 * (1.4 - power);
  const aimY = goalY + spread;
  const angle = Math.atan2(aimY - player.y, goalX - player.x);
  kickBall(ball, player, angle, TUNE.shotSpeed * power * tired, TUNE.shotLift * power);
  state.stats[player.team].shots += 1;
  state.shotLog.push({ team: player.team, power, clock: state.clock });
  state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.35);
  state.charge = 0;
  return true;
}

// The human passes: X passes to the best teammate in the facing direction;
// a mouse click passes toward the clicked spot's nearest teammate.
export function humanPass(state, target = null) {
  const player = state.controlled;
  const ball = state.ball;
  if (!player || ball.owner !== player) return false;
  const mate =
    target ||
    bestPassTarget(state.players, player, state.attackRight) ||
    nearestPlayer(state.players, player.team, player.x, player.y, player);
  if (!mate) return false;
  const angle = Math.atan2(mate.y + mate.vy * 0.2 - player.y, mate.x + mate.vx * 0.2 - player.x);
  kickBall(ball, player, angle, passSpeedFor(player, mate), 0, mate);
  state.stats[player.team].passes += 1;
  // Control follows the pass: the receiver becomes the human's player.
  state.controlled = mate;
  return true;
}

// Switch control to the teammate nearest the ball (Q / Tab), or auto-switch
// when the ball runs loose near someone else.
export function switchControl(state) {
  const mate = nearestPlayer(state.players, state.controlledTeam, state.ball.x, state.ball.y);
  if (mate && mate.role !== 'GK') state.controlled = mate;
}

function concedeGoal(state, scoringTeam, side) {
  state.scores[scoringTeam] += 1;
  state.goalLog.push({
    team: scoringTeam,
    clock: state.clock,
    lastTouch: state.ball.lastTouch,
    speed: Math.hypot(state.ball.vx, state.ball.vy),
    z: state.ball.z,
    x: state.ball.x,
    y: state.ball.y,
    phase: state.phase,
  });
  const scorer = state.ball.lastTouch === scoringTeam ? 'a flowing move' : 'a scramble in the box';
  state.lastGoal = { team: scoringTeam, scorer };
  state.phase = PHASE.GOAL;
  state.phaseTimer = GOAL_WAIT;
  state.crowdExcitement = 1;
  state.goalFlash = 1;
  const team = TEAMS[scoringTeam];
  addEvent(state, `GOAL! ${team.name} score — ${team.chant}`);
  state.ball.owner = null;
}

// A restart after the ball leaves play: throw-in from the touchline, corner
// or goal kick from behind the goal line, each with the right team to take it.
function awardSetPiece(state, kind, team, x, y) {
  state.setPiece = { kind, team, x, y };
  state.phase = PHASE.SETPIECE;
  state.phaseTimer = SETPIECE_WAIT;
  const label = kind === 'throw' ? 'Throw-in' : kind === 'corner' ? 'Corner' : 'Goal kick';
  addEvent(state, `${label} — ${TEAMS[team].name}`);
  const taker = nearestPlayer(state.players, team, x, y);
  if (taker) {
    taker.x = Math.max(20, Math.min(PITCH.width - 20, x));
    taker.y = Math.max(20, Math.min(PITCH.height - 20, y));
    taker.vx = 0;
    taker.vy = 0;
  }
  state.ball.x = x;
  state.ball.y = y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.owner = taker;
  if (taker) taker.hasBall = true;
  state.ball.lastTouch = team;
  if (team === state.controlledTeam && taker) state.controlled = taker;
}

function takeSetPiece(state) {
  const piece = state.setPiece;
  if (!piece) return;
  const taker = state.ball.owner;
  state.phase = PHASE.PLAY;
  if (!taker) return;
  if (piece.kind === 'corner') {
    // Swing it toward the near post; the crowd holds its breath.
    const goalX = attackGoalX(piece.team, state.attackRight);
    const angle = Math.atan2(PITCH.height / 2 - 40 - taker.y, goalX - taker.x);
    const crossDist = dist(taker.x, taker.y, goalX, PITCH.height / 2 - 40);
    kickBall(state.ball, taker, angle, Math.min(460, Math.max(260, crossDist * 0.95)), 60);
  } else if (piece.kind === 'goalkick') {
    // Goal kick: find a teammate upfield, or play it wide to the wing —
    // never straight at the opposite goal.
    const mate = bestPassTarget(state.players, taker, state.attackRight);
    if (mate) {
      kickBall(state.ball, taker, Math.atan2(mate.y - taker.y, mate.x - taker.x), passSpeedFor(taker, mate), 20, mate);
    } else {
      const goalX = attackGoalX(piece.team, state.attackRight);
      const wingY = taker.y < PITCH.height / 2 ? 110 : PITCH.height - 110;
      kickBall(state.ball, taker, Math.atan2(wingY - taker.y, goalX - taker.x), TUNE.passSpeed * 1.2, 40);
    }
  } else {
    const mate = bestPassTarget(state.players, taker, state.attackRight);
    if (mate) {
      kickBall(state.ball, taker, Math.atan2(mate.y - taker.y, mate.x - taker.x), passSpeedFor(taker, mate), 0, mate);
    } else {
      kickBall(state.ball, taker, Math.atan2(PITCH.height / 2 - taker.y, (attackGoalX(piece.team, state.attackRight)) - taker.x), TUNE.passSpeed, 0);
    }
  }
  state.setPiece = null;
}

function endHalf(state) {
  if (state.half === 1) {
    state.half = 2;
    state.phase = PHASE.HALFTIME;
    state.phaseTimer = HALFTIME_WAIT;
    state.attackRight = !state.attackRight;
    addEvent(state, `Half-time: ${TEAMS[0].short} ${state.scores[0]} – ${state.scores[1]} ${TEAMS[1].short}. Sides swap.`);
  } else {
    state.phase = PHASE.FULLTIME;
    state.phaseTimer = 0;
    const [a, b] = state.scores;
    const result =
      a === b
        ? 'It ends all square at the Lantern Yard.'
        : `${TEAMS[a > b ? 0 : 1].name} take it ${a}–${b}!`;
    addEvent(state, `Full-time — ${result}`);
  }
}

// One fixed simulation step. The renderer calls this with dt in seconds.
export function stepMatch(state, dt, input = null) {
  if (state.phase === PHASE.TITLE || state.phase === PHASE.FULLTIME) {
    // The title screen still shows a living pitch: players idle in shape.
    idleDrift(state, dt);
    return;
  }
  if (state.phase === PHASE.PAUSED) return;

  if (state.phase === PHASE.KICKOFF) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = PHASE.PLAY;
    return;
  }
  if (state.phase === PHASE.GOAL) {
    state.phaseTimer -= dt;
    state.goalFlash = Math.max(0, state.goalFlash - dt * 0.5);
    state.crowdExcitement = Math.max(0.5, state.crowdExcitement - dt * 0.15);
    if (state.phaseTimer <= 0) {
      placeTeams(state, 1 - state.lastGoal.team);
      state.phase = PHASE.KICKOFF;
      state.phaseTimer = KICKOFF_WAIT;
    }
    return;
  }
  if (state.phase === PHASE.SETPIECE) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) takeSetPiece(state);
    return;
  }
  if (state.phase === PHASE.HALFTIME) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      placeTeams(state, 1);
      state.phase = PHASE.KICKOFF;
      state.phaseTimer = KICKOFF_WAIT;
    }
    return;
  }

  // --- PLAY ---
  state.clock += dt;
  if (state.ball.owner) state.stats[state.ball.owner.team].possession += dt;
  state.crowdExcitement = Math.max(0.2, state.crowdExcitement - dt * 0.08);

  // Human input: move the controlled player, charge or release a shot.
  const ctrl = state.controlled;
  if (input && ctrl) {
    const move = input.moveVector();
    const sprinting = input.sprinting && ctrl.stamina > 5 && (move.x !== 0 || move.y !== 0);
    const speed =
      TUNE.playerSpeed *
      (sprinting ? TUNE.sprintMultiplier : 1) *
      (ctrl.stamina < 30 ? 0.88 : 1);
    if (move.x !== 0 || move.y !== 0) {
      ctrl.vx += move.x * TUNE.accel * dt;
      ctrl.vy += move.y * TUNE.accel * dt;
      const sp = Math.hypot(ctrl.vx, ctrl.vy);
      if (sp > speed) {
        ctrl.vx = (ctrl.vx / sp) * speed;
        ctrl.vy = (ctrl.vy / sp) * speed;
      }
      ctrl.facing = Math.atan2(move.y, move.x);
    }
    if (sprinting) ctrl.stamina = Math.max(0, ctrl.stamina - TUNE.staminaDrain * dt);
    else ctrl.stamina = Math.min(100, ctrl.stamina + TUNE.staminaRegen * dt);
    // Tackling is a shoulder-to-shoulder steal: get close to the carrier and
    // the ball can change feet, on a cooldown so it cannot be spammed.
    const carrier = state.ball.owner;
    if (carrier && carrier.team !== ctrl.team && ctrl.tackleTimer <= 0) {
      if (dist(ctrl.x, ctrl.y, carrier.x, carrier.y) < TUNE.tackleRadius) {
        ctrl.tackleTimer = TUNE.tackleCooldown;
        if (state.rng() < 0.5) {
          state.ball.owner = ctrl;
          carrier.hasBall = false;
          ctrl.hasBall = true;
          state.ball.lastTouch = ctrl.team;
        }
      }
    }
    if (state.ball.owner === ctrl) {
      if (input.shootHeld) state.charge = Math.min(1, state.charge + dt * 1.4);
      else if (state.charge > 0.12) humanShoot(state);
      else state.charge = 0;
    } else if (state.charge > 0) {
      state.charge = 0;
    }
    // A loose ball near the controlled player is trapped automatically —
    // but not a shot: a ball travelling over 420 units a second can only be
    // stopped by the keeper's dive, never by a standing trap.
    if (!state.ball.owner && state.ball.z < 14 && state.ball.grace <= 0 && Math.hypot(state.ball.vx, state.ball.vy) < 420) {
      const d = dist(ctrl.x, ctrl.y, state.ball.x, state.ball.y);
      if (d < TUNE.controlRadius) {
        state.ball.owner = ctrl;
        ctrl.hasBall = true;
        state.ball.lastTouch = ctrl.team;
      }
    }
  }

  // AI drives everyone except the human's player; the autopilot drives them
  // too when a screenshot scene is being staged.
  for (const p of state.players) {
    if (p === ctrl && !state.autopilot) continue;
    if (p === ctrl && state.autopilot) {
      autopilotControl(state, p, dt, state.rng);
      continue;
    }
    const event = drivePlayer(state, p, dt, state.rng);
    if (event === 'save') {
      addEvent(state, `What a save! The ${TEAMS[p.team].short} keeper claws it away.`);
      state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.3);
    } else if (event === 'parry') {
      addEvent(state, `Parried away! The ${TEAMS[p.team].short} keeper gets a glove to it.`);
      state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.25);
    } else if (event === 'tackle') {
      state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.12);
    }
  }

  // Any loose ball near a player is trapped; keepers claim high balls.
  // The intended receiver may trap a pass early and from further out;
  // everyone else waits out the grace after a kick.
  if (!state.ball.owner) {
    const target = state.ball.target;
    if (target && state.ball.z < 14 && dist(target.x, target.y, state.ball.x, state.ball.y) < 48) {
      state.ball.owner = target;
      target.hasBall = true;
      state.ball.lastTouch = target.team;
      state.ball.target = null;
      if (target.team === state.controlledTeam && target.role !== 'GK') state.controlled = target;
    }
  }
  if (!state.ball.owner && state.ball.grace <= 0 && Math.hypot(state.ball.vx, state.ball.vy) < 420) {
    for (const p of state.players) {
      if (state.ball.z < 14 && dist(p.x, p.y, state.ball.x, state.ball.y) < TUNE.controlRadius) {
        state.ball.owner = p;
        p.hasBall = true;
        state.ball.lastTouch = p.team;
        if (p.team === state.controlledTeam && p.role !== 'GK') state.controlled = p;
        break;
      }
    }
  }

  for (const p of state.players) integratePlayer(p, dt);
  separatePlayers(state.players);

  const out = integrateBall(state.ball, dt);
  if (out === 'goal-left' || out === 'goal-right') {
    // The goal the ball entered belongs to the team defending that side.
    const scoringTeam = out === 'goal-right' ? (state.attackRight ? 0 : 1) : state.attackRight ? 1 : 0;
    concedeGoal(state, scoringTeam, out);
    return;
  }
  if (out === 'out-top' || out === 'out-bottom') {
    const team = 1 - state.ball.lastTouch;
    const y = out === 'out-top' ? 16 : PITCH.height - 16;
    awardSetPiece(state, 'throw', team, state.ball.x, y);
    return;
  }
  if (out === 'out-left' || out === 'out-right') {
    const crossedRight = out === 'out-right';
    const lastTouch = state.ball.lastTouch;
    // Behind the goal line: a goal kick if the attackers touched it last,
    // a corner if the defenders did.
    const defendingRight = crossedRight ? (state.attackRight ? 1 : 0) : state.attackRight ? 0 : 1;
    const x = crossedRight ? PITCH.width - 16 : 16;
    const y = state.ball.y < PITCH.height / 2 ? 16 : PITCH.height - 16;
    if (lastTouch === 1 - defendingRight) {
      awardSetPiece(state, 'goalkick', defendingRight, crossedRight ? PITCH.width - 60 : 60, PITCH.height / 2);
    } else {
      awardSetPiece(state, 'corner', 1 - defendingRight, x, y);
    }
    return;
  }

  // Full-time and half-time arrive on the clock, never mid-celebration.
  const halfEnd = (HALF_SECONDS * state.half * state.length.seconds) / (HALF_SECONDS * 2);
  if (state.clock >= halfEnd) endHalf(state);
}

// Gentle idle motion behind the title screen so the pitch feels alive.
function idleDrift(state, dt) {
  const t = state.clock + dt;
  state.clock = t;
  for (const p of state.players) {
    p.x = p.homeX + Math.sin(t * 0.5 + p.number) * 6;
    p.y = p.homeY + Math.cos(t * 0.4 + p.number * 2) * 6;
  }
  state.ball.x = PITCH.width / 2;
  state.ball.y = PITCH.height / 2 + Math.sin(t * 0.8) * 4;
}

export { BALL_RADIUS, GOAL, PITCH };
