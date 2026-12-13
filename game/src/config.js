// Gloamwick — tuning and palette. All names, art direction and numbers are original.
export const TILE = 46; // world pixels per maze tile

export const LEVELS = [
  { name: 'The Outer Hedge', cols: 13, rows: 9, wardens: 1, traps: 3, gems: 14, par: 75 },
  { name: 'Stonewater Rows', cols: 16, rows: 11, wardens: 2, traps: 5, gems: 18, par: 110 },
  { name: 'The Sunken Court', cols: 19, rows: 12, wardens: 3, traps: 7, gems: 22, par: 150 },
  { name: 'Brambledeep', cols: 22, rows: 14, wardens: 4, traps: 9, gems: 26, par: 195 },
  { name: 'The Wickspire Gate', cols: 25, rows: 15, wardens: 5, traps: 12, gems: 30, par: 240 },
];

export function levelSpec(level) {
  if (level <= LEVELS.length) return LEVELS[level - 1];
  const extra = level - LEVELS.length;
  const base = LEVELS[LEVELS.length - 1];
  return {
    name: `Beyond the Gate ${extra}`,
    cols: base.cols + extra * 2,
    rows: base.rows + extra,
    wardens: Math.min(9, base.wardens + extra),
    traps: base.traps + extra * 2,
    gems: base.gems + extra * 4,
    par: base.par + extra * 45,
  };
}

export const PLAYER = {
  speed: 4.55, // tiles per second
  sprint: 6.3,
  radius: 0.32, // tiles
  light: 4.6, // tiles
  lightBoost: 7.2,
  hearts: 3,
};

export const WARDEN = { patrolSpeed: 1.85, chaseSpeed: 3.35, sight: 5.2, radius: 0.34 };

export const SCORE = { gem: 50, key: 200, door: 150, powerup: 75, heart: 100, clear: 500, parSecond: 10 };

export const PALETTE = {
  night: '#0b1026',
  deep: '#101736',
  floorA: '#39426e',
  floorB: '#323b63',
  floorEdge: '#1a2142',
  wallTop: '#5b6ea6',
  wallFace: '#33406e',
  wallDark: '#232c52',
  moss: '#3f9d74',
  mossDark: '#2c7a58',
  gold: '#ffc94d',
  goldDeep: '#e08a1e',
  ember: '#ff8a3d',
  rose: '#ff5d73',
  mint: '#5fe3b3',
  sky: '#6fd3ff',
  violet: '#b78cff',
  parchment: '#f4e3bb',
  ink: '#141a33',
};
