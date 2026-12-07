// Everything the eye sees: the stands and crowd, the striped pitch, goals,
// players, the ball, the scoreboard, the event feed and the menus. The
// renderer never mutates match state; it only reads it and the clock.

import { BALL_RADIUS, GOAL, PITCH, TEAMS, TUNE, VIEW } from './config.js';
import { mulberry32 } from './rng.js';
import { PHASE, clockLabel, halfLabel } from './match.js';

// Pitch rectangle inside the 1280x800 frame, with stands above and below.
export const LAYOUT = {
  pitchX: 90,
  pitchY: 96,
  pitchW: 1100,
  pitchH: 608,
  standTop: 84,
  standBottom: 716,
};

const SCALE_X = LAYOUT.pitchW / PITCH.width;
const SCALE_Y = LAYOUT.pitchH / PITCH.height;

export function worldToScreen(x, y) {
  return { x: LAYOUT.pitchX + x * SCALE_X, y: LAYOUT.pitchY + y * SCALE_Y };
}

export function screenToWorld(sx, sy) {
  return {
    x: (sx - LAYOUT.pitchX) / SCALE_X,
    y: (sy - LAYOUT.pitchY) / SCALE_Y,
  };
}

// The crowd: one seeded scatter of dots per stand, each with a colour, a
// phase and a home seat, so the stands look the same every render.
function buildCrowd() {
  const rng = mulberry32(20261207);
  const dots = [];
  const palette = ['#e5484d', '#2f7fd0', '#ffd166', '#f4f1e8', '#7bc96f', '#e88ca0', '#8ecae6'];
  for (let band = 0; band < 2; band += 1) {
    const top = band === 0 ? 6 : LAYOUT.standBottom + 8;
    const height = band === 0 ? 72 : 68;
    for (let i = 0; i < 520; i += 1) {
      dots.push({
        x: 20 + rng() * (VIEW.width - 40),
        y: top + rng() * height,
        r: 2.2 + rng() * 2.2,
        color: palette[Math.floor(rng() * palette.length)],
        phase: rng() * Math.PI * 2,
        speed: 2 + rng() * 3,
      });
    }
  }
  return dots;
}

const CROWD = buildCrowd();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStands(ctx, state, time) {
  const excitement = state.crowdExcitement;
  for (const band of [0, 1]) {
    const y0 = band === 0 ? 0 : LAYOUT.standBottom;
    const h = band === 0 ? LAYOUT.standTop : VIEW.height - LAYOUT.standBottom;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
    grad.addColorStop(0, '#1c2733');
    grad.addColorStop(1, '#10161d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, VIEW.width, h);
    // Seat rows.
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let y = y0 + 14; y < y0 + h; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VIEW.width, y);
      ctx.stroke();
    }
  }
  // The crowd bounces with the excitement: a goal makes the stands jump.
  for (const dot of CROWD) {
    const bounce = Math.abs(Math.sin(time * dot.speed + dot.phase)) * excitement * 5;
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y - bounce, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Banners for the two clubs, one each end of the top stand.
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawBanner(ctx, 150, 42, TEAMS[0].primary, 'EMBER ROVERS');
  drawBanner(ctx, VIEW.width - 150, 42, TEAMS[1].primary, 'TIDE UNITED');
  // Floodlight glow in the corners.
  ctx.fillStyle = 'rgba(255,244,200,0.10)';
  ctx.beginPath();
  ctx.ellipse(60, 30, 90, 26, 0, 0, Math.PI * 2);
  ctx.ellipse(VIEW.width - 60, 30, 90, 26, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBanner(ctx, x, y, color, text) {
  ctx.fillStyle = color;
  roundRect(ctx, x - 78, y - 13, 156, 26, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y + 1);
}

function drawPitch(ctx) {
  const { pitchX, pitchY, pitchW, pitchH } = LAYOUT;
  // Mowing stripes, alternating light and dark green.
  for (let i = 0; i < 10; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#3d9e4d' : '#359245';
    ctx.fillRect(pitchX + (pitchW / 10) * i, pitchY, pitchW / 10, pitchH);
  }
  // Touchline and markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(pitchX, pitchY, pitchW, pitchH);
  ctx.beginPath();
  ctx.moveTo(pitchX + pitchW / 2, pitchY);
  ctx.lineTo(pitchX + pitchW / 2, pitchY + pitchH);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitchX + pitchW / 2, pitchY + pitchH / 2, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(pitchX + pitchW / 2, pitchY + pitchH / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes and arcs, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? pitchX : pitchX + pitchW;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(x0, pitchY + pitchH / 2 - 150, dir * 130, 300);
    ctx.strokeRect(x0, pitchY + pitchH / 2 - 78, dir * 52, 156);
    ctx.beginPath();
    ctx.arc(x0 + dir * 130, pitchY + pitchH / 2, 58, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
    ctx.stroke();
    // Corner arcs.
    for (const cy of [pitchY, pitchY + pitchH]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  const { pitchX, pitchY, pitchH } = LAYOUT;
  const goalH = (GOAL.width / PITCH.height) * pitchH;
  const depth = 22;
  for (const side of [0, 1]) {
    const gx = side === 0 ? pitchX : pitchX + LAYOUT.pitchW;
    const gy = pitchY + pitchH / 2 - goalH / 2;
    // Net, drawn behind the line so the ball visibly enters it.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    const nx = side === 0 ? gx - depth : gx;
    ctx.fillRect(nx, gy, depth, goalH);
    ctx.strokeRect(nx, gy, depth, goalH);
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(nx, gy + (goalH / 5) * i);
      ctx.lineTo(nx + depth, gy + (goalH / 5) * i);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 3, gy - 3, 6, goalH + 6);
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  const pos = worldToScreen(ball.x, ball.y);
  const lift = ball.z * SCALE_Y * 0.9;
  const scale = 1 + ball.z / 220;
  // Shadow stays on the turf; the ball rises above it.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 4, BALL_RADIUS * SCALE_X * 0.9, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const r = BALL_RADIUS * SCALE_X * scale;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y - lift, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Pentagon patches, rotating with the ball's spin.
  ctx.fillStyle = '#222';
  for (let i = 0; i < 3; i += 1) {
    const a = ball.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(pos.x + Math.cos(a) * r * 0.45, pos.y - lift + Math.sin(a) * r * 0.45, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayers(ctx, state, time) {
  // Keepers and the ball's owner draw last so they sit on top of the pack.
  const sorted = [...state.players].sort((a, b) => (a.hasBall ? 1 : 0) - (b.hasBall ? 1 : 0));
  for (const p of sorted) {
    const pos = worldToScreen(p.x, p.y);
    const team = TEAMS[p.team];
    const r = 15 * SCALE_X;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + r * 0.7, r * 0.9, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    // Diving keeper stretches toward the ball.
    let rx = r;
    let ry = r;
    if (p.dive > 0) {
      rx = r * 1.5;
      ry = r * 0.7;
    }
    // Kit: primary shirt, trim ring, secondary shorts stripe.
    ctx.fillStyle = team.primary;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = team.secondary;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y + ry * 0.45, rx * 0.42, 0, Math.PI);
    ctx.fill();
    // Facing tick so the direction of play reads at a glance.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(pos.x + Math.cos(p.facing) * (rx + 6), pos.y + Math.sin(p.facing) * (ry + 6));
    ctx.stroke();
    // Shirt number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), pos.x, pos.y - 1);
    // The controlled player gets a ring, a name tag and a stamina arc.
    if (p === state.controlled && state.phase !== PHASE.TITLE) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 7 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      const label = p.role === 'GK' ? 'YOU · GK' : `YOU · ${team.short} ${p.number}`;
      ctx.font = 'bold 11px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 12;
      roundRect(ctx, pos.x - w / 2, pos.y - r - 24, w, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillText(label, pos.x, pos.y - r - 15);
      // Stamina arc under the player.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 13, Math.PI * 0.75, Math.PI * 2.25);
      ctx.stroke();
      ctx.strokeStyle = p.stamina > 30 ? '#7bc96f' : '#e5484d';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 13, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * (p.stamina / 100));
      ctx.stroke();
      // Shot charge bar while Space is held.
      if (state.charge > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        roundRect(ctx, pos.x - 26, pos.y + r + 10, 52, 8, 4);
        ctx.fill();
        ctx.fillStyle = state.charge > 0.7 ? '#e5484d' : '#ffd166';
        roundRect(ctx, pos.x - 24, pos.y + r + 12, 48 * state.charge, 4, 2);
        ctx.fill();
      }
    }
  }
}

function drawScoreboard(ctx, state) {
  const cx = VIEW.width / 2;
  const w = 420;
  const h = 56;
  const x = cx - w / 2;
  const y = 14;
  ctx.fillStyle = 'rgba(8,12,16,0.88)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  // Team chips.
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = TEAMS[0].primary;
  ctx.fillText(TEAMS[0].short, x + 78, y + h / 2 - 9);
  ctx.textAlign = 'left';
  ctx.fillStyle = TEAMS[1].primary;
  ctx.fillText(TEAMS[1].short, x + w - 78, y + h / 2 - 9);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${state.scores[0]} – ${state.scores[1]}`, cx, y + h / 2 - 8);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${clockLabel(state)}  ·  ${halfLabel(state)}`, cx, y + h - 12);
  // The difficulty and length are shown on the title screen; repeating them
  // beside the scoreboard only collides with the stand banners.
}

function drawFeed(ctx, state) {
  const x = 16;
  let y = VIEW.height - 96;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const event of state.events.slice(0, 3)) {
    ctx.font = '13px system-ui, sans-serif';
    const w = ctx.measureText(event.text).width + 20;
    ctx.fillStyle = 'rgba(8,12,16,0.72)';
    roundRect(ctx, x, y - 11, w, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#f4f1e8';
    ctx.fillText(event.text, x + 10, y + 1);
    y -= 26;
  }
  // Controls hint, bottom right.
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'right';
  ctx.fillText('WASD move · Shift sprint · X pass · Space shoot · Q switch · Click pass · P pause', VIEW.width - 16, VIEW.height - 16);
}

function drawGoalBanner(ctx, state) {
  if (state.phase !== PHASE.GOAL || !state.lastGoal) return;
  const team = TEAMS[state.lastGoal.team];
  const alpha = Math.min(1, state.phaseTimer);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8,12,16,0.55)';
  ctx.fillRect(0, 300, VIEW.width, 120);
  ctx.fillStyle = team.primary;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', VIEW.width / 2, 340);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${team.name}  ${state.scores[0]} – ${state.scores[1]}`, VIEW.width / 2, 388);
  ctx.restore();
}

function drawSetPieceBanner(ctx, state) {
  if (state.phase !== PHASE.SETPIECE || !state.setPiece) return;
  const label =
    state.setPiece.kind === 'throw'
      ? 'Throw-in'
      : state.setPiece.kind === 'corner'
        ? 'Corner'
        : 'Goal kick';
  ctx.fillStyle = 'rgba(8,12,16,0.6)';
  roundRect(ctx, VIEW.width / 2 - 130, 96, 260, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${label} — ${TEAMS[state.setPiece.team].name}`, VIEW.width / 2, 114);
}

function drawPauseBanner(ctx) {
  ctx.fillStyle = 'rgba(8,12,16,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 20);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('Press P to resume · R to restart the match', VIEW.width / 2, VIEW.height / 2 + 18);
}

// Menu buttons for the current phase, with rects the input layer hit-tests.
// Returned in draw order; each carries an `id` the main loop acts on.
export function menuButtons(state) {
  const cx = VIEW.width / 2;
  const buttons = [];
  if (state.phase === PHASE.TITLE) {
    const diffs = ['amateur', 'pro', 'legend'];
    diffs.forEach((id, i) => {
      buttons.push({ id: `diff:${id}`, x: cx - 330 + i * 220, y: 470, w: 200, h: 52 });
    });
    const lengths = ['quick', 'full'];
    lengths.forEach((id, i) => {
      buttons.push({ id: `len:${id}`, x: cx - 210 + i * 220, y: 548, w: 200, h: 48 });
    });
    buttons.push({ id: 'start', x: cx - 130, y: 616, w: 260, h: 58 });
  } else if (state.phase === PHASE.FULLTIME) {
    buttons.push({ id: 'restart', x: cx - 130, y: 560, w: 260, h: 58 });
  } else if (state.phase === PHASE.PAUSED) {
    buttons.push({ id: 'resume', x: cx - 130, y: 470, w: 260, h: 52 });
    buttons.push({ id: 'restart', x: cx - 130, y: 536, w: 260, h: 52 });
  }
  return buttons;
}

function drawButton(ctx, b, label, sub, active, hover) {
  ctx.fillStyle = active ? '#ffd166' : hover ? '#3a4a5a' : '#232f3c';
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = active ? '#ffd166' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = active ? 2.5 : 1.5;
  ctx.stroke();
  ctx.fillStyle = active ? '#1a1a1a' : '#ffffff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 - (sub ? 9 : 0));
  if (sub) {
    ctx.fillStyle = active ? '#4a3a00' : 'rgba(255,255,255,0.65)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(sub, b.x + b.w / 2, b.y + b.h / 2 + 13);
  }
}

function drawTitle(ctx, state, hoverId) {
  ctx.fillStyle = 'rgba(6,10,14,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cx = VIEW.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('THE LANTERN YARD · FIVE-A-SIDE · EST. 2026', cx, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('LANTERN YARD', cx, 215);
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillStyle = TEAMS[0].primary;
  ctx.fillText('SOCCER', cx, 290);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Ember Rovers vs Tide United — pass, press, shoot, and lift the cup under the lights.', cx, 340);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('Pick a difficulty and a match length, then take the pitch.', cx, 368);

  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('DIFFICULTY', cx, 452);
  const diffs = [
    { id: 'amateur', label: 'Amateur', sub: 'Gentle press' },
    { id: 'pro', label: 'Pro', sub: 'Honest press' },
    { id: 'legend', label: 'Legend', sub: 'Relentless press' },
  ];
  for (const b of menuButtons(state).filter((x) => x.id.startsWith('diff:'))) {
    const d = diffs.find((x) => `diff:${x.id}` === b.id);
    drawButton(ctx, b, d.label, d.sub, state.difficulty?.id === d.id, hoverId === b.id);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('MATCH LENGTH', cx, 534);
  const lengths = [
    { id: 'quick', label: 'Quick · 3 min' },
    { id: 'full', label: 'Full · 6 min' },
  ];
  for (const b of menuButtons(state).filter((x) => x.id.startsWith('len:'))) {
    const l = lengths.find((x) => `len:${x.id}` === b.id);
    drawButton(ctx, b, l.label, null, state.length.id === l.id, hoverId === b.id);
  }
  const start = menuButtons(state).find((x) => x.id === 'start');
  drawButton(ctx, start, 'KICK OFF', 'Enter or click', false, hoverId === 'start');
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('WASD / arrows move · Shift sprint · X pass · Space (hold) shoot · Q switch player · Click to pass', cx, 700);
  ctx.fillText('P pause · M mute · R restart after full-time', cx, 724);
}

function drawFullTime(ctx, state, hoverId) {
  ctx.fillStyle = 'rgba(6,10,14,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cx = VIEW.width / 2;
  const [a, b] = state.scores;
  const winner = a === b ? null : a > b ? 0 : 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('FULL-TIME', cx, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(`${TEAMS[0].short} ${a} – ${b} ${TEAMS[1].short}`, cx, 235);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillStyle = winner === null ? '#ffffff' : TEAMS[winner].primary;
  ctx.fillText(
    winner === null ? 'Honours even at the Lantern Yard.' : `${TEAMS[winner].name} take the match!`,
    cx,
    285,
  );
  // Stats table: shots, passes, saves, possession.
  const rows = [
    ['Shots', state.stats[0].shots, state.stats[1].shots],
    ['Passes', state.stats[0].passes, state.stats[1].passes],
    ['Saves', state.stats[0].saves, state.stats[1].saves],
    ['Possession', `${possessionPct(state, 0)}%`, `${possessionPct(state, 1)}%`],
  ];
  ctx.font = '17px system-ui, sans-serif';
  let y = 340;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('EMBER ROVERS', cx - 190, y);
  ctx.fillText('TIDE UNITED', cx + 190, y);
  y += 34;
  for (const [label, va, vb] of rows) {
    ctx.fillStyle = '#ffd166';
    ctx.fillText(label, cx, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(va), cx - 190, y);
    ctx.fillText(String(vb), cx + 190, y);
    y += 30;
  }
  const restart = menuButtons(state).find((x) => x.id === 'restart');
  drawButton(ctx, restart, 'PLAY AGAIN', 'R or click', false, hoverId === 'restart');
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Press R or click Play Again for another match.', cx, 650);
}

function possessionPct(state, team) {
  const total = state.stats[0].possession + state.stats[1].possession;
  if (total < 1) return 50;
  return Math.round((state.stats[team].possession / total) * 100);
}

// The one entry point the main loop calls each frame.
export function drawScene(ctx, state, time, hoverId = null) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#0e141a';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawStands(ctx, state, time);
  drawPitch(ctx);
  drawGoals(ctx);
  drawPlayers(ctx, state, time);
  drawBall(ctx, state);
  drawScoreboard(ctx, state);
  drawFeed(ctx, state);
  drawGoalBanner(ctx, state);
  drawSetPieceBanner(ctx, state);
  if (state.phase === PHASE.TITLE) drawTitle(ctx, state, hoverId);
  else if (state.phase === PHASE.FULLTIME) drawFullTime(ctx, state, hoverId);
  else if (state.phase === PHASE.PAUSED) drawPauseBanner(ctx);
  if (state.phase === PHASE.HALFTIME) {
    ctx.fillStyle = 'rgba(8,12,16,0.55)';
    ctx.fillRect(0, 330, VIEW.width, 90);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`HALF-TIME  ·  ${TEAMS[0].short} ${state.scores[0]} – ${state.scores[1]} ${TEAMS[1].short}`, VIEW.width / 2, 375);
  }
}
