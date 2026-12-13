// Deterministic screenshot staging (?shot=cover|title|deep|win&seed=N).
// Each stage plays the opening honestly — the charted map is revealed by
// walking the lantern along real corridors — then freezes the clock so
// the same URL always renders the same frame.
import { loadLevel, revealAround, toast } from './game.js';

function chartAlong(state, points, radius = 4.4) {
  for (const p of points) revealAround(state, p.x + 0.5, p.y + 0.5, radius);
}

function placeOnSolution(state, fraction) {
  const sol = state.maze.solution;
  const i = Math.min(sol.length - 2, Math.max(1, Math.floor(sol.length * fraction)));
  const here = sol[i], next = sol[i + 1];
  state.player.x = here.x + 0.5;
  state.player.y = here.y + 0.5;
  state.player.tileX = here.x;
  state.player.tileY = here.y;
  state.player.face = next.x >= here.x ? 1 : -1;
  state.player.moving = true;
  chartAlong(state, sol.slice(0, i + 1));
  revealAround(state, state.player.x, state.player.y, 5.2);
  return i;
}

function collectAlongPath(state, fraction) {
  const sol = new Set(state.maze.solution.slice(0, Math.floor(state.maze.solution.length * fraction)).map((p) => `${p.x},${p.y}`));
  for (const gem of state.maze.gems) {
    if (sol.has(`${gem.x},${gem.y}`)) { gem.taken = true; state.gemsTotal++; }
  }
}

function parkWardenNear(state, dx, dy, chase = false) {
  const { maze } = state;
  const px = Math.floor(state.player.x), py = Math.floor(state.player.y);
  outer: for (let r = 0; r < 6; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const tx = px + dx + ox, ty = py + dy + oy;
        if (tx < 1 || ty < 1 || tx >= maze.w - 1 || ty >= maze.h - 1) continue;
        if (maze.grid[ty * maze.w + tx] !== 0) continue;
        if (Math.hypot(tx - px, ty - py) < 2.6) continue;
        state.wardens[0].x = tx + 0.5;
        state.wardens[0].y = ty + 0.5;
        state.wardens[0].face = tx > px ? -1 : 1;
        state.wardens[0].state = chase ? 'chase' : 'patrol';
        revealAround(state, tx + 0.5, ty + 0.5, 2.2);
        break outer;
      }
    }
  }
}

export function stageShot(state, shot) {
  state.shot = shot;
  state.clock = 14.35;
  if (shot === 'title') {
    loadLevel(state, 1);
    chartAlong(state, state.maze.solution.slice(0, 26), 3.8);
    placeOnSolution(state, 0.16);
    state.mode = 'title';
    state.toastTimer = 0;
    return;
  }
  if (shot === 'deep') {
    loadLevel(state, 3);
    state.score = 3420;
    state.hearts = 2;
    state.hasKey = true;
    placeOnSolution(state, 0.6);
    collectAlongPath(state, 0.6);
    // Chart the key's detour too, so the minimap tells the story.
    revealAround(state, state.maze.keyTile.x + 0.5, state.maze.keyTile.y + 0.5, 3.6);
    parkWardenNear(state, -3, -2, true);
    if (state.wardens[1]) { state.wardens[1].x = state.wardens[0].x + 2; state.wardens[1].y = state.wardens[0].y + 1; }
    state.time = 96.4;
    state.steps = 287;
    state.player.lightTimer = 14;
    state.mode = 'play';
    toast(state, 'A warden has your scent — sprint, or lose it in the loops!', 99);
    return;
  }
  if (shot === 'win') {
    loadLevel(state, 5);
    state.score = 9840;
    state.hearts = 3;
    state.hasKey = true;
    state.doorOpen = true;
    state.doorAnim = 1;
    chartAlong(state, state.maze.solution, 3.6);
    const exit = state.maze.exit;
    state.player.x = exit.x + 0.5;
    state.player.y = exit.y + 0.5;
    revealAround(state, state.player.x, state.player.y, 6);
    state.time = 187.2;
    state.steps = 612;
    state.totalTime = 691;
    state.totalSteps = 2384;
    state.gemsTotal = 87;
    state.lastClear = {
      level: 5, name: state.spec.name, time: 187.2, steps: 612,
      mapped: Math.round((state.exploredCount / Math.max(1, state.floorCount)) * 100),
      parBonus: 530, heartBonus: 300, total: 1330, final: true,
    };
    state.mode = 'win';
    state.toastTimer = 0;
    return;
  }
  // cover (default): mid-run on level 1, key held, door and beacon ahead,
  // charted map trailing behind, a warden closing in from the dark.
  loadLevel(state, 1);
  state.score = 1380;
  state.hearts = 3;
  state.hasKey = true;
  placeOnSolution(state, 0.62);
  collectAlongPath(state, 0.62);
  revealAround(state, state.maze.keyTile.x + 0.5, state.maze.keyTile.y + 0.5, 3.4);
  revealAround(state, state.maze.door.x + 0.5, state.maze.door.y + 0.5, 3.2);
  revealAround(state, state.maze.exit.x + 0.5, state.maze.exit.y + 0.5, 2.8);
  parkWardenNear(state, -4, 1, false);
  state.time = 48.6;
  state.steps = 154;
  state.mode = 'play';
  toast(state, 'Brass key in hand — the door is ahead, the beacon beyond it.', 99);
}
