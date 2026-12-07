// Lantern Yard Soccer — game loop and wiring. This file owns the canvas, the
// frame loop, the menu clicks and the keyboard shortcuts; the match module
// owns the rules and the renderer owns the picture.

import { DIFFICULTIES, MATCH_LENGTHS, VIEW } from './config.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import {
  PHASE,
  humanPass,
  newMatch,
  startMatch,
  stepMatch,
  switchControl,
} from './match.js';
import { drawScene, menuButtons, screenToWorld } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

// Errors the play-test harness reads back through the page: any uncaught
// exception or failed resource lands here as well as in the console.
window.__gameErrors = [];
window.addEventListener('error', (e) => window.__gameErrors.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => window.__gameErrors.push(`rejection: ${e.reason}`));

// Fit the 1280x800 frame into the window, keeping the aspect, and sharpen
// it on high-density displays.
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${VIEW.width * scale}px`;
  canvas.style.height = `${VIEW.height * scale}px`;
  canvas.width = VIEW.width * dpr;
  canvas.height = VIEW.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const sounds = new SoundBank();
const input = new Input(canvas);
input.onFirstGesture = () => sounds.ensure();

// Default options: Pro difficulty, quick match. The title menu can change
// both before kick-off, and the choice rides on the match state.
let state = newMatch({ difficulty: DIFFICULTIES[1], lengthId: 'quick' });

// A staged screenshot (?shot=cover|goal|menu|fulltime&seed=N) replaces the
// live match with a deterministic scene played forward by the autopilot.
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') || '1');
let staged = false;
if (shotName) {
  state = stageShot(shotName, shotSeed);
  staged = true;
}

let hoverId = null;

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const scale = VIEW.width / rect.width;
  return { x: (e.clientX - rect.left) * scale, y: (e.clientY - rect.top) * scale };
}

canvas.addEventListener('pointermove', (e) => {
  const p = canvasPoint(e);
  hoverId = null;
  for (const b of menuButtons(state)) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) hoverId = b.id;
  }
  if (state.phase === PHASE.PLAY && state.controlled) {
    const w = screenToWorld(p.x, p.y);
    input.mouse.worldX = w.x;
    input.mouse.worldY = w.y;
  }
});

canvas.addEventListener('click', (e) => {
  sounds.ensure();
  const p = canvasPoint(e);
  for (const b of menuButtons(state)) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      actOnButton(b.id);
      return;
    }
  }
  // A click on the pitch passes toward that spot (or toward the nearest
  // teammate to it); a click anywhere else during play does nothing.
  if (state.phase === PHASE.PLAY && state.ball.owner === state.controlled) {
    const w = screenToWorld(p.x, p.y);
    humanPass(state, nearestTeammateTo(state, w.x, w.y));
  }
});

function nearestTeammateTo(match, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== match.controlledTeam || p === match.controlled) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function actOnButton(id) {
  if (id.startsWith('diff:')) {
    const diff = DIFFICULTIES.find((d) => d.id === id.slice(5));
    if (diff) {
      state.difficulty = diff;
      sounds.thump(0.4);
    }
    return;
  }
  if (id.startsWith('len:')) {
    const len = MATCH_LENGTHS.find((m) => m.id === id.slice(4));
    if (len) {
      state.length = len;
      sounds.thump(0.4);
    }
    return;
  }
  if (id === 'start') {
    sounds.ensure();
    startMatch(state);
    sounds.whistle();
    return;
  }
  if (id === 'restart') {
    state = newMatch({ difficulty: state.difficulty, lengthId: state.length.id });
    startMatch(state);
    sounds.whistle();
    return;
  }
  if (id === 'resume') {
    state.phase = state.pausedFrom || PHASE.PLAY;
    state.pausedFrom = null;
  }
}

function announce() {
  if (!statusEl) return;
  const phaseText =
    state.phase === PHASE.FULLTIME
      ? `Full time. ${state.scores[0]} to ${state.scores[1]}.`
      : state.phase === PHASE.TITLE
        ? 'Lantern Yard Soccer. Choose a difficulty and kick off.'
        : `${state.scores[0]} to ${state.scores[1]}.`;
  statusEl.textContent = phaseText;
}

// The frame loop: fixed 1/60 steps, a capped catch-up so a slow frame never
// spirals, and the sounds following the crowd's excitement.
let last = performance.now();
let time = 0;
let lastPhase = state.phase;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;

  if (!staged) {
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
      if (state.phase === PHASE.PAUSED) {
        state.phase = state.pausedFrom || PHASE.PLAY;
        state.pausedFrom = null;
      } else if (state.phase === PHASE.PLAY || state.phase === PHASE.KICKOFF) {
        state.pausedFrom = state.phase;
        state.phase = PHASE.PAUSED;
      }
    }
    if (input.wasPressed('KeyM')) sounds.toggleMute();
    if (input.wasPressed('Enter') && state.phase === PHASE.TITLE) actOnButton('start');
    if (input.wasPressed('KeyR') && (state.phase === PHASE.FULLTIME || state.phase === PHASE.PAUSED)) {
      actOnButton('restart');
    }
    if (state.phase === PHASE.PLAY) {
      if (input.wasPressed('KeyX')) humanPass(state);
      if (input.wasPressed('KeyQ') || input.wasPressed('Tab')) switchControl(state);
      // Space is held to charge and released to shoot; the release is caught
      // inside stepMatch, which watches the held state each tick.
    }
    stepMatch(state, dt, state.phase === PHASE.PLAY ? input : null);
    // Sound follows the match: the crowd bed tracks excitement, and a goal
    // fires the horn and a roar exactly once, on the phase change.
    sounds.setExcitement(state.crowdExcitement, dt);
    if (state.phase === PHASE.GOAL && lastPhase !== PHASE.GOAL) {
      sounds.horn();
      sounds.roar(1);
      sounds.whistle();
    }
    if (state.phase === PHASE.FULLTIME && lastPhase !== PHASE.FULLTIME) {
      sounds.whistle(true);
    }
    lastPhase = state.phase;
    announce();
  } else {
    // A staged scene is a still: the crowd holds one fixed pose, so the
    // same seed always renders the same frame.
    time += 0;
  }

  drawScene(ctx, state, staged ? 2.5 : time, hoverId);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Let the harness know the game booted and which phase it is in.
window.__gameReady = true;
window.__gamePhase = () => state.phase;
window.__gameScore = () => state.scores.slice();
window.__gameClock = () => state.clock;
