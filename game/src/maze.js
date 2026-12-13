// Maze generation and pathfinding for Gloamwick.
//
// A level is a tile grid (1 = wall, 0 = floor) carved by a recursive
// backtracker over a cell lattice, then "braided" (some dead-end walls
// knocked through) so there are loops to flee through. Placement is
// proof-carrying rather than hopeful:
//   * the exit is the floor tile farthest (by BFS) from the start;
//   * a locked brass door sits ON the start->exit solution path;
//   * the key is the farthest tile still reachable WITHOUT crossing the
//     door, so the level is always solvable in key -> door -> exit order;
//   * traps and wardens keep off the solution path's early stretch.
import { randInt, shuffle } from './random.js';

export const key2 = (x, y) => `${x},${y}`;

export function bfsDistances(grid, w, h, sx, sy, blocked = null) {
  const dist = new Int32Array(w * h).fill(-1);
  const queue = [sx, sy];
  dist[sy * w + sx] = 0;
  for (let head = 0; head < queue.length; head += 2) {
    const x = queue[head], y = queue[head + 1];
    const d = dist[y * w + x];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny * w + nx] === 1 || dist[ny * w + nx] !== -1) continue;
      if (blocked && blocked.has(key2(nx, ny))) continue;
      dist[ny * w + nx] = d + 1;
      queue.push(nx, ny);
    }
  }
  return dist;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Shortest tile path (inclusive of both ends), or null. `cost` optionally
// adds per-tile penalty (traps, warden proximity) via Dijkstra.
export function findPath(grid, w, h, sx, sy, tx, ty, opts = {}) {
  const blocked = opts.blocked || null;
  const cost = opts.cost || null;
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const prev = new Int32Array(w * h).fill(-2);
  const dist = new Float64Array(w * h).fill(Infinity);
  const start = sy * w + sx, goal = ty * w + tx;
  dist[start] = 0;
  prev[start] = -1;
  // Small binary heap of [dist, index].
  const heap = [[0, start]];
  const push = (d, i) => {
    heap.push([d, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    if (i === goal) break;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (grid[ni] === 1) continue;
      if (blocked && blocked.has(key2(nx, ny)) && ni !== goal) continue;
      const nd = d + 1 + (cost ? cost(nx, ny) : 0);
      if (nd < dist[ni]) {
        dist[ni] = nd;
        prev[ni] = i;
        push(nd, ni);
      }
    }
  }
  if (prev[goal] === -2) return null;
  const path = [];
  for (let i = goal; i !== -1; i = prev[i]) path.push({ x: i % w, y: (i / w) | 0 });
  return path.reverse();
}

export function hasLineOfSight(grid, w, h, x0, y0, x1, y1) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor(x0 + (x1 - x0) * t);
    const ty = Math.floor(y0 + (y1 - y0) * t);
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
    if (grid[ty * w + tx] === 1) return false;
  }
  return true;
}

export function generateMaze(spec, rng) {
  const { cols, rows } = spec;
  const w = cols * 2 + 1, h = rows * 2 + 1;
  const grid = new Uint8Array(w * h).fill(1);
  const at = (x, y) => y * w + x;

  // Recursive backtracker over cells (cell centres live on odd tiles).
  const visited = new Uint8Array(cols * rows);
  const stack = [[0, rows - 1]];
  visited[(rows - 1) * cols] = 1;
  grid[at(1, h - 2)] = 0;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!visited[ny * cols + nx]) options.push([nx, ny, dx, dy]);
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = options[randInt(rng, options.length)];
    visited[ny * cols + nx] = 1;
    grid[at(cx * 2 + 1 + dx, cy * 2 + 1 + dy)] = 0; // wall between cells
    grid[at(nx * 2 + 1, ny * 2 + 1)] = 0;
    stack.push([nx, ny]);
  }

  // Braid: knock through ~18% of removable interior walls to make loops.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[at(x, y)] !== 1) continue;
      const horiz = grid[at(x - 1, y)] === 0 && grid[at(x + 1, y)] === 0;
      const vert = grid[at(x, y - 1)] === 0 && grid[at(x, y + 1)] === 0;
      if ((horiz !== vert) && rng() < 0.18) grid[at(x, y)] = 0;
    }
  }

  const start = { x: 1, y: h - 2 };
  const distFromStart = bfsDistances(grid, w, h, start.x, start.y);
  let exit = start, best = -1;
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const d = distFromStart[at(x, y)];
      // Prefer far tiles, nudged toward the top-right so the beacon reads well.
      const score = d + (x / w + (1 - y / h)) * 2;
      if (d > 0 && score > best) { best = score; exit = { x, y }; }
    }
  }

  const solution = findPath(grid, w, h, start.x, start.y, exit.x, exit.y);
  const onSolution = new Set(solution.map((p) => key2(p.x, p.y)));

  // Door on the solution path, ~68% of the way, on a straight-ish tile.
  let door = solution[Math.floor(solution.length * 0.68)];
  for (let i = Math.floor(solution.length * 0.68); i < solution.length - 2; i++) {
    const p = solution[i];
    const straight = (solution[i - 1].x === solution[i + 1].x) || (solution[i - 1].y === solution[i + 1].y);
    if (straight) { door = p; break; }
  }
  const doorSet = new Set([key2(door.x, door.y)]);

  // Key: farthest reachable tile without crossing the door, off the solution
  // path if possible so finding it is a real detour.
  const distNoDoor = bfsDistances(grid, w, h, start.x, start.y, doorSet);
  let keyTile = null, keyBest = -1;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[at(x, y)] === 1) continue;
      const d = distNoDoor[at(x, y)];
      if (d < 6) continue;
      const score = d + (onSolution.has(key2(x, y)) ? 0 : 14);
      if (score > keyBest) { keyBest = score; keyTile = { x, y }; }
    }
  }
  if (!keyTile) keyTile = solution[Math.floor(solution.length * 0.3)];

  const used = new Set([key2(start.x, start.y), key2(exit.x, exit.y), key2(door.x, door.y), key2(keyTile.x, keyTile.y)]);
  const floors = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[at(x, y)] === 0 && !used.has(key2(x, y))) floors.push({ x, y, d: distFromStart[at(x, y)] });
    }
  }
  const shuffled = shuffle(rng, floors);
  const take = (predicate, count) => {
    const out = [];
    for (const f of shuffled) {
      if (out.length >= count) break;
      const k = key2(f.x, f.y);
      if (used.has(k) || !predicate(f)) continue;
      used.add(k);
      out.push({ x: f.x, y: f.y, taken: false });
    }
    return out;
  };

  // Traps favour side branches (off the solution path) so the fair route is
  // clean and shortcuts are the risky ones. Two kinds alternate.
  const traps = take((f) => f.d > 8 && !onSolution.has(key2(f.x, f.y)), spec.traps)
    .map((t, i) => ({ ...t, kind: i % 2 === 0 ? 'thorns' : 'rune', cooldown: 0 }));
  if (traps.length < spec.traps) {
    traps.push(...take((f) => f.d > 8, spec.traps - traps.length)
      .map((t, i) => ({ ...t, kind: i % 2 ? 'thorns' : 'rune', cooldown: 0 })));
  }

  const gems = take((f) => f.d > 2, spec.gems);
  const powerups = [
    ...take((f) => f.d > 10, 1).map((p) => ({ ...p, kind: 'oil' })),
    ...take((f) => f.d > 12, 1).map((p) => ({ ...p, kind: 'hourglass' })),
    ...take((f) => f.d > 14, 1).map((p) => ({ ...p, kind: 'heart' })),
  ];

  // Warden spawns: far from the start, spread apart.
  const wardenSpawns = [];
  for (const f of shuffled.slice().sort((a, b) => b.d - a.d)) {
    if (wardenSpawns.length >= spec.wardens) break;
    if (f.d < 16) continue;
    if (wardenSpawns.some((s) => Math.hypot(s.x - f.x, s.y - f.y) < 7)) continue;
    wardenSpawns.push({ x: f.x, y: f.y });
  }
  while (wardenSpawns.length < spec.wardens) {
    wardenSpawns.push({ x: exit.x, y: Math.max(1, exit.y + 2) });
  }

  return {
    grid, w, h, start, exit, door, keyTile, solution,
    gems, traps, powerups, wardenSpawns,
    distFromStart,
  };
}
