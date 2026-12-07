// Lantern Yard Soccer — shared constants: pitch, teams, rules, difficulty.
// Everything the simulation and the renderer agree on lives here, so a tweak
// to a number changes the game in one place only.

// Logical pitch size in world units. The renderer scales this to the canvas.
export const PITCH = { width: 1050, height: 680 };
export const GOAL = { width: 150, depth: 26, post: 6 };
export const BALL_RADIUS = 9;
export const PLAYER_RADIUS = 15;

// A match is two halves of HALF_SECONDS of played time. The clock the crowd
// sees runs 0'..45' in the first half and 45'..90' in the second, whatever the
// real length, so a 3-minute quick match still reads like a full game.
export const HALF_SECONDS = 90;
export const MATCH_LENGTHS = [
  { id: 'quick', label: 'Quick match · 3 min', seconds: 180 },
  { id: 'full', label: 'Full match · 6 min', seconds: 360 },
];

// The two original clubs. Ember Rovers attack left-to-right in the first half;
// Tide United attack right-to-left. Sides swap at half-time.
export const TEAMS = [
  {
    id: 'ember',
    name: 'Ember Rovers',
    short: 'EMB',
    primary: '#e5484d',
    secondary: '#ffd166',
    trim: '#7a1d20',
    chant: 'Ember! Ember! Rovers!',
  },
  {
    id: 'tide',
    name: 'Tide United',
    short: 'TID',
    primary: '#2f7fd0',
    secondary: '#eaf6ff',
    trim: '#123a5e',
    chant: 'Tide! Tide! United!',
  },
];

// Five-a-side formations: goalkeeper, two defenders, one midfielder, one
// forward. Home slots are fractions of the pitch (x from the team's own goal).
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5, number: 1 },
  { role: 'DF', x: 0.24, y: 0.24, number: 2 },
  { role: 'DF', x: 0.24, y: 0.76, number: 3 },
  { role: 'MF', x: 0.46, y: 0.5, number: 4 },
  { role: 'FW', x: 0.68, y: 0.5, number: 5 },
];

export const DIFFICULTIES = [
  {
    id: 'amateur',
    label: 'Amateur',
    blurb: 'Gentle pressing, sleepy keeper',
    oppSpeed: 0.86,
    oppReact: 0.55,
    gkReach: 0.8,
    tackle: 0.35,
  },
  {
    id: 'pro',
    label: 'Pro',
    blurb: 'Honest pressing, alert keeper',
    oppSpeed: 1.0,
    oppReact: 0.8,
    gkReach: 1.0,
    tackle: 0.55,
  },
  {
    id: 'legend',
    label: 'Legend',
    blurb: 'Relentless press, cat-like keeper',
    oppSpeed: 1.12,
    oppReact: 1.0,
    gkReach: 1.25,
    tackle: 0.75,
  },
];

// Physics and feel, tuned so a pass travels, a shot rises and a sprint costs.
export const TUNE = {
  playerSpeed: 235, // world units per second, fresh legs
  sprintMultiplier: 1.35,
  staminaDrain: 26, // per second while sprinting
  staminaRegen: 13, // per second while not sprinting
  staminaShootFloor: 18, // below this, shots lose power
  accel: 1500,
  friction: 0.9, // player velocity damping per second
  ballFriction: 0.85, // rolling friction per second; a pass dies near its man
  ballBounce: 0.55, // post / wall restitution
  dribbleDistance: 26, // ball sits this far ahead of its carrier
  controlRadius: 30, // ball must be this close to be trapped
  passSpeed: 400,
  shotSpeed: 860,
  shotLift: 150, // vertical speed of a full-power shot
  tackleRadius: 30,
  tackleCooldown: 0.9,
  pressRadius: 190, // opponents start pressing inside this
  shootRange: 300, // AI shoots inside this distance to goal
  gravity: 520, // pulls the ball's height back down
};

// Canvas size the screenshots are taken at; the renderer fits the pitch and
// the stands into this frame.
export const VIEW = { width: 1280, height: 800 };
