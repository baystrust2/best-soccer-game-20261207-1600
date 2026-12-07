// Staged screenshot scenes behind ?shot=cover|goal|menu|fulltime&seed=N.
// Each scene plays the real rules forward from a fresh match with a fixed
// seed, steered by the same autopilot that drives the AI, so every frame is
// what a short game really looks like — and the same seed always gives the
// same frame. The live game never reads these paths.

import { PHASE, newMatch, startMatch, stepMatch } from './match.js';
import { DIFFICULTIES } from './config.js';

const STEP = 1 / 60;
const SIM_CAP = 60 * 240; // never simulate more than 4 real minutes of play

// Run the match forward with both sides on autopilot until `stop(state)`
// returns true, or the cap is hit. Returns the number of steps run.
function simulate(state, stop) {
  let steps = 0;
  while (steps < SIM_CAP) {
    stepMatch(state, STEP, null);
    steps += 1;
    if (stop(state)) break;
  }
  return steps;
}

// The cover wants a mid-match frame with goals on the board, so try seeds in
// order until one produces at least one goal each side inside a minute of
// play; the first seed that does is the cover's seed, deterministically.
function findCoverSeed(baseSeed) {
  for (let seed = baseSeed; seed < baseSeed + 40; seed += 1) {
    const probe = newMatch({ seed, difficulty: DIFFICULTIES[1], lengthId: 'quick' });
    probe.autopilot = true;
    startMatch(probe);
    simulate(probe, (s) => s.clock >= 62 || s.scores[0] + s.scores[1] >= 4);
    if (probe.scores[0] >= 1 && probe.scores[1] >= 1) return seed;
  }
  return baseSeed;
}

export function stageShot(name, seed) {
  const state = newMatch({ seed, difficulty: DIFFICULTIES[1], lengthId: 'quick' });
  state.autopilot = true;
  if (name === 'menu') {
    // Title screen over a live pitch: teams in shape, ball at centre.
    return state;
  }
  startMatch(state);
  if (name === 'goal') {
    // Play until somebody scores, then hold the celebration frame.
    simulate(state, (s) => s.phase === PHASE.GOAL);
    // Let the banner settle and the crowd reach full roar.
    for (let i = 0; i < 45; i += 1) stepMatch(state, STEP, null);
    return state;
  }
  if (name === 'fulltime') {
    // A whole quick match, then the full-time panel with its stats.
    simulate(state, (s) => s.phase === PHASE.FULLTIME);
    return state;
  }
  // Cover (and any unknown name): a busy mid-match frame, goals on the board.
  const coverSeed = findCoverSeed(seed);
  const cover = newMatch({ seed: coverSeed, difficulty: DIFFICULTIES[1], lengthId: 'quick' });
  cover.autopilot = true;
  startMatch(cover);
  simulate(cover, (s) => s.clock >= 58);
  // Nudge the ball into open play if a set piece froze the frame.
  if (cover.phase !== PHASE.PLAY) {
    for (let i = 0; i < 90 && cover.phase !== PHASE.PLAY; i += 1) stepMatch(cover, STEP, null);
  }
  return cover;
}
