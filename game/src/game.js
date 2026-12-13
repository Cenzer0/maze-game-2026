// Gloamwick game state and simulation: lantern-bearer, wardens, traps,
// pickups, the brass key and door, fog-of-war exploration, timer and score.
import { PLAYER, WARDEN, SCORE, levelSpec } from './config.js';
import { generateMaze, findPath, hasLineOfSight, key2 } from './maze.js';
import { mulberry32 } from './random.js';

export function createState(seed) {
  return {
    seed,
    mode: 'title', // title | play | pause | clear | win | over
    level: 1,
    score: 0,
    best: loadBest(),
    hearts: PLAYER.hearts,
    gemsTotal: 0,
    totalTime: 0,
    totalSteps: 0,
    time: 0, // current level clock
    steps: 0,
    clock: 0, // animation clock, always runs
    maze: null,
    spec: null,
    explored: null,
    exploredCount: 0,
    floorCount: 0,
    player: null,
    wardens: [],
    hasKey: false,
    doorOpen: false,
    doorAnim: 0,
    autoPath: null,
    particles: [],
    floaters: [],
    toast: '',
    toastTimer: 0,
    shake: 0,
    gemChain: 0,
    lastClear: null,
    muted: false,
    shot: null,
  };
}

function loadBest() {
  try { return Number(localStorage.getItem('gloamwick-best')) || 0; } catch { return 0; }
}
function saveBest(state) {
  if (state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem('gloamwick-best', String(state.best)); } catch { /* private mode */ }
  }
}

export function startRun(state) {
  state.level = 1;
  state.score = 0;
  state.hearts = PLAYER.hearts;
  state.gemsTotal = 0;
  state.totalTime = 0;
  state.totalSteps = 0;
  loadLevel(state, 1);
  state.mode = 'play';
}

export function loadLevel(state, level) {
  state.level = level;
  state.spec = levelSpec(level);
  const rng = mulberry32((state.seed ^ Math.imul(level, 0x9e3779b9)) >>> 0);
  state.maze = generateMaze(state.spec, rng);
  state.rng = rng;
  const { maze } = state;
  state.explored = new Uint8Array(maze.w * maze.h);
  state.exploredCount = 0;
  state.floorCount = 0;
  for (let i = 0; i < maze.grid.length; i++) if (maze.grid[i] === 0) state.floorCount++;
  state.player = {
    x: maze.start.x + 0.5, y: maze.start.y + 0.5,
    vx: 0, vy: 0, face: 1, moving: false, sprinting: false,
    invuln: 0, lightTimer: 0, freezeTimer: 0, stepAcc: 0,
    tileX: maze.start.x, tileY: maze.start.y,
  };
  state.wardens = maze.wardenSpawns.map((s, i) => ({
    x: s.x + 0.5, y: s.y + 0.5, path: null, pathI: 0,
    state: 'patrol', stun: 0, repath: i * 0.37, alerted: false, face: 1, wobble: i * 1.7,
  }));
  state.hasKey = false;
  state.doorOpen = false;
  state.doorAnim = 0;
  state.autoPath = null;
  state.particles = [];
  state.floaters = [];
  state.time = 0;
  state.steps = 0;
  state.gemChain = 0;
  revealAround(state, state.player.x, state.player.y, lightRadius(state));
  toast(state, `Level ${level} — ${state.spec.name}. Find the brass key.`);
}

export function lightRadius(state) {
  return state.player && state.player.lightTimer > 0 ? PLAYER.lightBoost : PLAYER.light;
}

export function toast(state, text, seconds = 3.2) {
  state.toast = text;
  state.toastTimer = seconds;
}

export function objective(state) {
  if (!state.hasKey) return { label: 'Find the brass key', target: state.maze.keyTile, kind: 'key' };
  if (!state.doorOpen) return { label: 'Unlock the brass door', target: state.maze.door, kind: 'door' };
  return { label: 'Reach the glowing exit', target: state.maze.exit, kind: 'exit' };
}

export function revealAround(state, cx, cy, radius) {
  const { maze, explored } = state;
  const x0 = Math.max(0, Math.floor(cx - radius - 1)), x1 = Math.min(maze.w - 1, Math.ceil(cx + radius + 1));
  const y0 = Math.max(0, Math.floor(cy - radius - 1)), y1 = Math.min(maze.h - 1, Math.ceil(cy + radius + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > radius + 0.6) continue;
      // Walls block the lantern: a tile is charted only with line of sight,
      // except the wall faces right next to the light.
      if (d > 1.6 && !hasLineOfSight(maze.grid, maze.w, maze.h, cx, cy, x + 0.5, y + 0.5)) continue;
      const i = y * maze.w + x;
      if (!explored[i]) {
        explored[i] = 1;
        if (maze.grid[i] === 0) state.exploredCount++;
      }
    }
  }
}

function isSolid(state, tx, ty) {
  const { maze } = state;
  if (tx < 0 || ty < 0 || tx >= maze.w || ty >= maze.h) return true;
  if (maze.grid[ty * maze.w + tx] === 1) return true;
  if (!state.doorOpen && tx === maze.door.x && ty === maze.door.y) return true;
  return false;
}

function moveCircle(state, body, dx, dy, radius) {
  // Axis-separated movement so the bearer slides along walls.
  let bumped = false;
  const tryAxis = (nx, ny) => {
    const x0 = Math.floor(nx - radius), x1 = Math.floor(nx + radius);
    const y0 = Math.floor(ny - radius), y1 = Math.floor(ny + radius);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!isSolid(state, tx, ty)) continue;
        const closestX = Math.max(tx, Math.min(nx, tx + 1));
        const closestY = Math.max(ty, Math.min(ny, ty + 1));
        if (Math.hypot(nx - closestX, ny - closestY) < radius) return false;
      }
    }
    body.x = nx; body.y = ny;
    return true;
  };
  if (dx !== 0 && !tryAxis(body.x + dx, body.y)) bumped = true;
  if (dy !== 0 && !tryAxis(body.x, body.y + dy)) bumped = true;
  return bumped;
}

function burst(state, x, y, color, count = 14, speed = 2.4) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2;
    const v = speed * (0.35 + state.rng() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      life: 0.55 + state.rng() * 0.5, age: 0, color, size: 0.05 + state.rng() * 0.09,
    });
  }
}

function floater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color, age: 0, life: 1.25 });
}

function addScore(state, points, x, y, label, color = '#ffc94d') {
  state.score += points;
  if (x !== undefined) floater(state, x, y, label || `+${points}`, color);
}

function damage(state, sound, fromX, fromY, reason) {
  const p = state.player;
  if (p.invuln > 0 || state.mode !== 'play') return;
  state.hearts--;
  p.invuln = 1.5;
  state.shake = 0.45;
  state.gemChain = 0;
  const a = Math.atan2(p.y - fromY, p.x - fromX);
  moveCircle(state, p, Math.cos(a) * 0.85, Math.sin(a) * 0.85, PLAYER.radius);
  burst(state, p.x, p.y, '#ff5d73', 18, 3);
  sound.hurt();
  if (state.hearts <= 0) {
    state.mode = 'over';
    saveBest(state);
    sound.over();
  } else {
    toast(state, `${reason} ${state.hearts} ${state.hearts === 1 ? 'heart' : 'hearts'} left.`);
  }
}

// Click-to-move: pathfind to a tile, pricing traps and warden proximity.
export function setAutoTarget(state, tx, ty) {
  const { maze } = state;
  if (tx < 0 || ty < 0 || tx >= maze.w || ty >= maze.h) return false;
  if (maze.grid[ty * maze.w + tx] === 1) return false;
  const blocked = new Set();
  if (!state.doorOpen) blocked.add(key2(maze.door.x, maze.door.y));
  const trapSet = new Set(state.maze.traps.map((t) => key2(t.x, t.y)));
  const path = findPath(maze.grid, maze.w, maze.h,
    Math.floor(state.player.x), Math.floor(state.player.y), tx, ty, {
      blocked,
      cost: (x, y) => {
        let c = trapSet.has(key2(x, y)) ? 6 : 0;
        for (const w of state.wardens) {
          const d = Math.hypot(w.x - (x + 0.5), w.y - (y + 0.5));
          if (d < 2.5) c += (2.5 - d) * 3;
        }
        return c;
      },
    });
  if (!path || path.length < 2) return false;
  state.autoPath = path.slice(1);
  return true;
}

function clearLevel(state, sound) {
  const parBonus = Math.max(0, Math.round(state.spec.par - state.time)) * SCORE.parSecond;
  const heartBonus = state.hearts * 100;
  const total = SCORE.clear + parBonus + heartBonus;
  state.score += total;
  state.lastClear = {
    level: state.level, name: state.spec.name,
    time: state.time, steps: state.steps,
    mapped: Math.round((state.exploredCount / Math.max(1, state.floorCount)) * 100),
    parBonus, heartBonus, total,
    final: state.level === 5,
  };
  burst(state, state.player.x, state.player.y, '#ffc94d', 42, 3.6);
  burst(state, state.player.x, state.player.y, '#5fe3b3', 26, 2.6);
  saveBest(state);
  sound.clear();
  state.mode = state.level === 5 ? 'win' : 'clear';
}

export function nextLevel(state) {
  state.hearts = Math.min(PLAYER.hearts + 1, state.hearts + 1);
  loadLevel(state, state.level + 1);
  state.mode = 'play';
}

export function update(state, dt, input, sound) {
  state.clock += dt;
  if (state.toastTimer > 0) state.toastTimer -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.6);
  if (state.doorOpen && state.doorAnim < 1) state.doorAnim = Math.min(1, state.doorAnim + dt * 1.4);

  // Particles and floaters animate in every mode so end screens stay alive.
  for (const pt of state.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += 2.2 * dt; pt.vx *= 0.96;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);
  for (const f of state.floaters) { f.age += dt; f.y -= dt * 0.55; }
  state.floaters = state.floaters.filter((f) => f.age < f.life);

  if (state.mode !== 'play') return;

  state.time += dt;
  state.totalTime += dt;
  const p = state.player;
  const { maze } = state;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.lightTimer > 0) p.lightTimer -= dt;
  if (p.freezeTimer > 0) p.freezeTimer -= dt;
  for (const t of maze.traps) if (t.cooldown > 0) t.cooldown -= dt;

  // --- movement: keys win, otherwise follow the click path
  let dx = input.dx, dy = input.dy;
  if (dx !== 0 || dy !== 0) state.autoPath = null;
  let sprinting = input.sprint && (dx !== 0 || dy !== 0);
  if (dx === 0 && dy === 0 && state.autoPath && state.autoPath.length) {
    const target = state.autoPath[0];
    const tx = target.x + 0.5 - p.x, ty = target.y + 0.5 - p.y;
    if (Math.hypot(tx, ty) < 0.09) {
      state.autoPath.shift();
      if (!state.autoPath.length) state.autoPath = null;
    } else {
      dx = tx; dy = ty;
      sprinting = input.sprint;
    }
  }
  const mag = Math.hypot(dx, dy);
  p.moving = mag > 0.01;
  p.sprinting = sprinting && p.moving;
  const onThorns = maze.traps.some((t) => t.kind === 'thorns' && Math.floor(p.x) === t.x && Math.floor(p.y) === t.y);
  if (p.moving) {
    let speed = sprinting ? PLAYER.sprint : PLAYER.speed;
    if (onThorns) speed *= 0.52;
    const vx = (dx / mag) * speed, vy = (dy / mag) * speed;
    p.vx = vx; p.vy = vy;
    if (Math.abs(vx) > 0.2) p.face = vx > 0 ? 1 : -1;
    const bumped = moveCircle(state, p, vx * dt, vy * dt, PLAYER.radius);
    if (bumped && input.dx === 0 && input.dy === 0 && state.autoPath) {
      // Click path wedged on a corner: re-centre on the current tile.
      p.x += (Math.floor(p.x) + 0.5 - p.x) * 0.4;
      p.y += (Math.floor(p.y) + 0.5 - p.y) * 0.4;
    }
    p.stepAcc += speed * dt;
    if (p.stepAcc > 0.62) { p.stepAcc = 0; sound.step(sprinting); }
  } else {
    p.vx = 0; p.vy = 0;
  }

  const tileX = Math.floor(p.x), tileY = Math.floor(p.y);
  if (tileX !== p.tileX || tileY !== p.tileY) {
    p.tileX = tileX; p.tileY = tileY;
    state.steps++;
    state.totalSteps++;
  }
  revealAround(state, p.x, p.y, lightRadius(state));

  // --- traps
  for (const trap of maze.traps) {
    if (trap.kind !== 'rune' || trap.cooldown > 0) continue;
    if (tileX === trap.x && tileY === trap.y) {
      trap.cooldown = 2.4;
      sound.trap();
      burst(state, trap.x + 0.5, trap.y + 0.5, '#b78cff', 12, 2.6);
      damage(state, sound, trap.x + 0.5, trap.y + 0.5, 'A rune trap flares!');
    }
  }

  // --- pickups
  for (const gem of maze.gems) {
    if (gem.taken) continue;
    if (Math.hypot(p.x - (gem.x + 0.5), p.y - (gem.y + 0.5)) < 0.52) {
      gem.taken = true;
      state.gemsTotal++;
      state.gemChain++;
      addScore(state, SCORE.gem, gem.x + 0.5, gem.y + 0.2);
      burst(state, gem.x + 0.5, gem.y + 0.5, '#ff8a3d', 8, 1.7);
      sound.gem(state.gemChain);
    }
  }
  for (const item of maze.powerups) {
    if (item.taken) continue;
    if (Math.hypot(p.x - (item.x + 0.5), p.y - (item.y + 0.5)) >= 0.55) continue;
    item.taken = true;
    if (item.kind === 'oil') {
      p.lightTimer = 22;
      addScore(state, SCORE.powerup, item.x + 0.5, item.y + 0.2, 'Lantern oil!');
      toast(state, 'Lantern oil — your light reaches farther for a while.');
      sound.powerup();
    } else if (item.kind === 'hourglass') {
      p.freezeTimer = 6;
      addScore(state, SCORE.powerup, item.x + 0.5, item.y + 0.2, 'Wardens frozen!', '#6fd3ff');
      toast(state, 'The hourglass stills every warden for 6 seconds.');
      sound.freeze();
    } else {
      state.hearts = Math.min(PLAYER.hearts + 2, state.hearts + 1);
      addScore(state, SCORE.heart, item.x + 0.5, item.y + 0.2, '+1 heart', '#ff5d73');
      toast(state, 'A warm ember-heart mends you.');
      sound.powerup();
    }
    burst(state, item.x + 0.5, item.y + 0.5, '#5fe3b3', 16, 2.2);
  }

  // --- key, door, exit
  if (!state.hasKey && Math.hypot(p.x - (maze.keyTile.x + 0.5), p.y - (maze.keyTile.y + 0.5)) < 0.58) {
    state.hasKey = true;
    addScore(state, SCORE.key, maze.keyTile.x + 0.5, maze.keyTile.y + 0.1, 'Brass key!');
    burst(state, maze.keyTile.x + 0.5, maze.keyTile.y + 0.5, '#ffc94d', 22, 2.6);
    toast(state, 'Brass key in hand — follow the compass to the door.');
    sound.key();
  }
  const doorDist = Math.hypot(p.x - (maze.door.x + 0.5), p.y - (maze.door.y + 0.5));
  if (!state.doorOpen && doorDist < 1.18) {
    if (state.hasKey) {
      state.doorOpen = true;
      addScore(state, SCORE.door, maze.door.x + 0.5, maze.door.y, 'Door unlocked!');
      burst(state, maze.door.x + 0.5, maze.door.y + 0.5, '#ffc94d', 20, 2.4);
      toast(state, 'The brass door swings open. The exit beacon is close!');
      sound.door();
    } else if (!state.lockedToastAt || state.time - state.lockedToastAt > 2.5) {
      state.lockedToastAt = state.time;
      toast(state, 'Locked. The brass key is somewhere in the dark.');
      sound.locked();
    }
  }
  if (state.doorOpen && Math.hypot(p.x - (maze.exit.x + 0.5), p.y - (maze.exit.y + 0.5)) < 0.52) {
    clearLevel(state, sound);
    return;
  }

  // --- wardens
  const frozen = p.freezeTimer > 0;
  for (const w of state.wardens) {
    w.wobble += dt * 3;
    if (w.stun > 0) { w.stun -= dt; continue; }
    if (frozen) continue;
    const distP = Math.hypot(p.x - w.x, p.y - w.y);
    const sees = distP < WARDEN.sight && hasLineOfSight(maze.grid, maze.w, maze.h, w.x, w.y, p.x, p.y);
    if (sees && w.state !== 'chase') {
      w.state = 'chase';
      if (!w.alerted) { sound.alert(); w.alerted = true; }
      w.repath = 0;
    } else if (!sees && w.state === 'chase') {
      w.state = 'patrol';
      w.alerted = false;
      w.path = null;
    }
    w.repath -= dt;
    if (w.repath <= 0) {
      w.repath = w.state === 'chase' ? 0.45 : 1.2;
      let tx, ty;
      if (w.state === 'chase') {
        tx = Math.floor(p.x); ty = Math.floor(p.y);
      } else if (!w.path || w.pathI >= w.path.length) {
        // Patrol toward a random charted-by-nobody floor tile in range.
        tx = Math.floor(w.x); ty = Math.floor(w.y);
        for (let tries = 0; tries < 12; tries++) {
          const cx = Math.floor(w.x) + Math.floor(state.rng() * 17) - 8;
          const cy = Math.floor(w.y) + Math.floor(state.rng() * 17) - 8;
          if (cx > 0 && cy > 0 && cx < maze.w - 1 && cy < maze.h - 1 && maze.grid[cy * maze.w + cx] === 0) {
            tx = cx; ty = cy; break;
          }
        }
      }
      if (tx !== undefined) {
        const blocked = new Set();
        if (!state.doorOpen) blocked.add(key2(maze.door.x, maze.door.y));
        const path = findPath(maze.grid, maze.w, maze.h, Math.floor(w.x), Math.floor(w.y), tx, ty, { blocked });
        if (path && path.length > 1) { w.path = path.slice(1); w.pathI = 0; }
      }
    }
    if (w.path && w.pathI < w.path.length) {
      const target = w.path[w.pathI];
      const tx = target.x + 0.5 - w.x, ty = target.y + 0.5 - w.y;
      const d = Math.hypot(tx, ty);
      const speed = w.state === 'chase' ? WARDEN.chaseSpeed : WARDEN.patrolSpeed;
      if (d < 0.08) {
        w.pathI++;
      } else {
        if (Math.abs(tx) > 0.1) w.face = tx > 0 ? 1 : -1;
        moveCircle(state, w, (tx / d) * speed * dt, (ty / d) * speed * dt, WARDEN.radius);
      }
    }
    if (distP < 0.62 && p.invuln <= 0) {
      w.stun = 1.6;
      w.state = 'patrol';
      w.path = null;
      damage(state, sound, w.x, w.y, 'A warden catches your lantern arm!');
    }
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
