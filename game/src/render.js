// Canvas rendering for Gloamwick: moonlit stone-and-hedge maze, lantern
// light with fog-of-war, the exit beacon, minimap that fills as you chart,
// and a HUD with timer, steps, score, hearts and a compass objective.
import { PALETTE as C } from './config.js';
import { tileHash } from './random.js';
import { formatTime, lightRadius, objective } from './game.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function cameraFor(state, W, H) {
  const zoom = Math.max(30, Math.min(W / 23.5, H / 13.9));
  const viewW = W / zoom, viewH = H / zoom;
  const { maze, player } = state;
  let cx = player.x, cy = player.y + 0.4;
  cx = maze.w <= viewW ? maze.w / 2 : Math.max(viewW / 2, Math.min(maze.w - viewW / 2, cx));
  cy = maze.h <= viewH ? maze.h / 2 : Math.max(viewH / 2, Math.min(maze.h - viewH / 2, cy));
  return { zoom, cx, cy, viewW, viewH };
}

export function screenToTile(state, W, H, px, py) {
  const cam = state._cam || cameraFor(state, W, H);
  return {
    x: Math.floor(cam.cx + (px - W / 2) / cam.zoom),
    y: Math.floor(cam.cy + (py - H / 2) / cam.zoom),
  };
}

export function draw(ctx, state, W, H) {
  const { maze } = state;
  const cam = cameraFor(state, W, H);
  state._cam = cam;
  const { zoom } = cam;
  const t = state.clock;

  // Night backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0d1330');
  bg.addColorStop(0.55, C.night);
  bg.addColorStop(1, '#070b1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, W, H, t);

  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake * 14, (Math.random() - 0.5) * state.shake * 14);
  }
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.cx, -cam.cy);

  const x0 = Math.max(0, Math.floor(cam.cx - cam.viewW / 2 - 1));
  const x1 = Math.min(maze.w - 1, Math.ceil(cam.cx + cam.viewW / 2 + 1));
  const y0 = Math.max(0, Math.floor(cam.cy - cam.viewH / 2 - 1));
  const y1 = Math.min(maze.h - 1, Math.ceil(cam.cy + cam.viewH / 2 + 1));
  const light = lightRadius(state);
  const p = state.player;

  // Floor and walls.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const explored = state.explored[y * maze.w + x];
      if (maze.grid[y * maze.w + x] === 0) drawFloor(ctx, x, y, explored);
      else drawWall(ctx, state, x, y, explored);
    }
  }

  drawStartMarker(ctx, maze.start);
  for (const trap of maze.traps) {
    if (state.explored[trap.y * maze.w + trap.x]) drawTrap(ctx, trap, t);
  }
  for (const gem of maze.gems) {
    if (!gem.taken && state.explored[gem.y * maze.w + gem.x]) drawGem(ctx, gem, t);
  }
  for (const item of maze.powerups) {
    if (!item.taken && state.explored[item.y * maze.w + item.x]) drawPowerup(ctx, item, t);
  }
  if (!state.hasKey && state.explored[maze.keyTile.y * maze.w + maze.keyTile.x]) {
    drawKey(ctx, maze.keyTile.x + 0.5, maze.keyTile.y + 0.5 + Math.sin(t * 2.6) * 0.06, 0.62, t);
  }
  drawDoor(ctx, state, t);
  drawExit(ctx, state, t);

  if (state.autoPath) {
    ctx.fillStyle = 'rgba(111,211,255,0.75)';
    state.autoPath.forEach((step, i) => {
      if (i % 2) return;
      ctx.beginPath();
      ctx.arc(step.x + 0.5, step.y + 0.5, 0.07, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  for (const w of state.wardens) {
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < light + 1.2) drawWarden(ctx, w, t, state.player.freezeTimer > 0);
  }
  drawPlayer(ctx, state, t);

  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, 1 - pt.age / pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fog of war: unexplored is near-black, charted-but-dark is moonlit dim,
  // and the lantern radius burns through with a soft falloff.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
      const explored = state.explored[y * maze.w + x];
      let alpha;
      if (d < light * 0.55) alpha = 0;
      else if (d < light) alpha = ((d - light * 0.55) / (light * 0.45)) * (explored ? 0.34 : 0.78);
      else alpha = explored ? 0.36 : 0.9;
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(5,8,24,${alpha.toFixed(3)})`;
      ctx.fillRect(x - 0.02, y - 0.02, 1.04, 1.04);
    }
  }

  // Lantern glow over the fog.
  const glow = ctx.createRadialGradient(p.x, p.y, 0.2, p.x, p.y, light);
  glow.addColorStop(0, 'rgba(255,190,90,0.34)');
  glow.addColorStop(0.45, 'rgba(255,160,70,0.14)');
  glow.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - light, p.y - light, light * 2, light * 2);
  // The exit beacon shines through the dark so the way out is always marked.
  drawBeacon(ctx, state, t);
  ctx.globalCompositeOperation = 'source-over';

  ctx.font = `700 0.34px ${FONT}`;
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.age / f.life);
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(10,12,30,0.85)';
    ctx.lineWidth = 0.07;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Vignette.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,4,14,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (state.player.invuln > 0.9) {
    ctx.fillStyle = `rgba(255,60,80,${((state.player.invuln - 0.9) * 0.22).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (state.player.freezeTimer > 0) {
    ctx.strokeStyle = 'rgba(111,211,255,0.5)';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, W - 6, H - 6);
  }

  drawHud(ctx, state, W, H);
  drawExitEdgeMarker(ctx, state, W, H);
  drawMinimap(ctx, state, W, H);
  drawToast(ctx, state, W, H);
}

function drawStars(ctx, W, H, t) {
  ctx.fillStyle = '#cdd8ff';
  for (let i = 0; i < 90; i++) {
    const x = tileHash(i, 7, 3) * W;
    const y = tileHash(i, 13, 5) * H * 0.7;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 0.7 + i * 1.7));
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // Moon, top-left, behind the HUD bar's left end.
  const moon = ctx.createRadialGradient(66, 118, 4, 66, 118, 46);
  moon.addColorStop(0, 'rgba(240,244,255,0.9)');
  moon.addColorStop(0.45, 'rgba(200,212,255,0.35)');
  moon.addColorStop(1, 'rgba(180,196,255,0)');
  ctx.fillStyle = moon;
  ctx.beginPath(); ctx.arc(66, 118, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#eef1ff';
  ctx.beginPath(); ctx.arc(66, 118, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d5dcf5';
  ctx.beginPath(); ctx.arc(60, 112, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(72, 124, 3, 0, Math.PI * 2); ctx.fill();
}

function drawFloor(ctx, x, y, explored) {
  ctx.fillStyle = (x + y) % 2 ? C.floorA : C.floorB;
  ctx.fillRect(x, y, 1, 1);
  ctx.strokeStyle = 'rgba(16,20,44,0.55)';
  ctx.lineWidth = 0.035;
  ctx.strokeRect(x + 0.02, y + 0.02, 0.96, 0.96);
  const h = tileHash(x, y, 11);
  if (h > 0.72) { // pebbles / cracks
    ctx.fillStyle = 'rgba(140,155,205,0.35)';
    ctx.beginPath();
    ctx.arc(x + 0.25 + h * 0.5, y + 0.3 + tileHash(x, y, 12) * 0.4, 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  if (h < 0.1) { // grass tuft in a crack
    ctx.strokeStyle = C.mossDark;
    ctx.lineWidth = 0.045;
    const gx = x + 0.2 + h * 5, gy = y + 0.85;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + i * 0.07, gy - 0.16, gx + i * 0.13, gy - 0.26);
      ctx.stroke();
    }
  }
  if (!explored) {
    ctx.fillStyle = 'rgba(6,9,26,0.35)';
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawWall(ctx, state, x, y, explored) {
  const { maze } = state;
  const belowFloor = y + 1 < maze.h && maze.grid[(y + 1) * maze.w + x] === 0;
  // Body
  ctx.fillStyle = C.wallFace;
  ctx.fillRect(x, y, 1, 1);
  // Cap stone (top face) with a lit rim
  const inset = 0.07;
  ctx.fillStyle = C.wallTop;
  roundRect(ctx, x + inset, y + inset, 1 - inset * 2, 1 - inset * 2 - (belowFloor ? 0.16 : 0), 0.12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,205,255,0.4)';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(x + inset + 0.08, y + inset + 0.03);
  ctx.lineTo(x + 1 - inset - 0.08, y + inset + 0.03);
  ctx.stroke();
  // Brick seams
  ctx.strokeStyle = 'rgba(24,30,62,0.5)';
  ctx.lineWidth = 0.03;
  const seamY = y + 0.38 + tileHash(x, y, 21) * 0.24;
  ctx.beginPath(); ctx.moveTo(x + 0.1, seamY); ctx.lineTo(x + 0.9, seamY); ctx.stroke();
  const seamX = x + 0.3 + tileHash(x, y, 22) * 0.4;
  ctx.beginPath(); ctx.moveTo(seamX, y + 0.12); ctx.lineTo(seamX, seamY); ctx.stroke();
  // Moss creeping over the cap
  const mh = tileHash(x, y, 23);
  if (mh > 0.45) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = mh > 0.8 ? C.moss : C.mossDark;
    for (let i = 0; i < 3; i++) {
      const mx = x + 0.18 + tileHash(x, y, 30 + i) * 0.64;
      const my = y + 0.16 + tileHash(x, y, 40 + i) * 0.5;
      ctx.beginPath();
      ctx.ellipse(mx, my, 0.09 + tileHash(x, y, 50 + i) * 0.08, 0.055, tileHash(x, y, 60 + i) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (belowFloor) { // shadowed front face above the corridor
    ctx.fillStyle = C.wallDark;
    ctx.fillRect(x, y + 0.86, 1, 0.14);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y + 1, 1, 0.1);
  }
  if (!explored) {
    ctx.fillStyle = 'rgba(6,9,26,0.4)';
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawStartMarker(ctx, start) {
  ctx.strokeStyle = 'rgba(95,227,179,0.65)';
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.arc(start.x + 0.5, start.y + 0.5, 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(95,227,179,0.8)';
  ctx.font = `700 0.26px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('IN', start.x + 0.5, start.y + 0.6);
}

function drawTrap(ctx, trap, t) {
  const cx = trap.x + 0.5, cy = trap.y + 0.5;
  if (trap.kind === 'thorns') {
    ctx.strokeStyle = '#7a4a63';
    ctx.lineWidth = 0.07;
    for (let i = 0; i < 5; i++) {
      const a = tileHash(trap.x, trap.y, 70 + i) * Math.PI * 2;
      const r = 0.3 + tileHash(trap.x, trap.y, 80 + i) * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r * 0.7);
      ctx.quadraticCurveTo(cx + Math.sin(a) * 0.14, cy - 0.16, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = C.rose;
    for (let i = 0; i < 4; i++) {
      const a = tileHash(trap.x, trap.y, 90 + i) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 0.28, cy + Math.sin(a) * 0.2, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const armed = trap.cooldown <= 0;
    const pulse = armed ? 0.55 + Math.sin(t * 3.4 + trap.x) * 0.3 : 0.15;
    ctx.strokeStyle = `rgba(183,140,255,${pulse.toFixed(3)})`;
    ctx.lineWidth = 0.055;
    ctx.beginPath(); ctx.arc(cx, cy, 0.36, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 0.22, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(183,140,255,${pulse.toFixed(3)})`;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.8);
    ctx.fillRect(-0.05, -0.3, 0.1, 0.6);
    ctx.fillRect(-0.3, -0.05, 0.6, 0.1);
    ctx.restore();
  }
}

function drawGem(ctx, gem, t) {
  const cx = gem.x + 0.5, cy = gem.y + 0.5 + Math.sin(t * 3 + gem.x * 1.3 + gem.y) * 0.05;
  const glow = ctx.createRadialGradient(cx, cy, 0.02, cx, cy, 0.42);
  glow.addColorStop(0, 'rgba(255,138,61,0.5)');
  glow.addColorStop(1, 'rgba(255,138,61,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 0.42, cy - 0.42, 0.84, 0.84);
  ctx.fillStyle = C.ember;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.2);
  ctx.lineTo(cx + 0.13, cy);
  ctx.lineTo(cx, cy + 0.2);
  ctx.lineTo(cx - 0.13, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd9a8';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.2);
  ctx.lineTo(cx + 0.13, cy);
  ctx.lineTo(cx, cy + 0.02);
  ctx.lineTo(cx - 0.13, cy);
  ctx.closePath();
  ctx.fill();
}

export function drawKey(ctx, cx, cy, scale, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6 + Math.sin(t * 2.2) * 0.12);
  ctx.scale(scale, scale);
  const glow = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 0.85);
  glow.addColorStop(0, 'rgba(255,201,77,0.55)');
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-0.85, -0.85, 1.7, 1.7);
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 0.13;
  ctx.beginPath(); ctx.arc(-0.34, 0, 0.24, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.12, 0); ctx.lineTo(0.52, 0); ctx.stroke();
  ctx.lineWidth = 0.11;
  ctx.beginPath(); ctx.moveTo(0.34, 0); ctx.lineTo(0.34, 0.22); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0.52, 0); ctx.lineTo(0.52, 0.28); ctx.stroke();
  ctx.strokeStyle = '#ffe9b0';
  ctx.lineWidth = 0.045;
  ctx.beginPath(); ctx.arc(-0.34, 0, 0.24, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
  ctx.restore();
}

function drawPowerup(ctx, item, t) {
  const cx = item.x + 0.5, cy = item.y + 0.5 + Math.sin(t * 2.8 + item.x) * 0.05;
  const colors = { oil: C.gold, hourglass: C.sky, heart: C.rose };
  const color = colors[item.kind];
  const glow = ctx.createRadialGradient(cx, cy, 0.03, cx, cy, 0.55);
  glow.addColorStop(0, 'rgba(255,255,255,0.28)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 0.55, cy - 0.55, 1.1, 1.1);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.045;
  ctx.beginPath(); ctx.arc(cx, cy, 0.4, t, t + Math.PI * 1.5); ctx.stroke();
  ctx.fillStyle = color;
  if (item.kind === 'oil') {
    roundRect(ctx, cx - 0.13, cy - 0.08, 0.26, 0.34, 0.08); ctx.fill();
    ctx.fillRect(cx - 0.055, cy - 0.24, 0.11, 0.18);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(cx, cy + 0.08, 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (item.kind === 'hourglass') {
    ctx.beginPath();
    ctx.moveTo(cx - 0.16, cy - 0.26); ctx.lineTo(cx + 0.16, cy - 0.26);
    ctx.lineTo(cx + 0.04, cy); ctx.lineTo(cx + 0.16, cy + 0.26);
    ctx.lineTo(cx - 0.16, cy + 0.26); ctx.lineTo(cx - 0.04, cy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8f7ff';
    ctx.beginPath();
    ctx.moveTo(cx - 0.09, cy + 0.2); ctx.lineTo(cx + 0.09, cy + 0.2); ctx.lineTo(cx, cy + 0.04);
    ctx.closePath(); ctx.fill();
  } else {
    drawHeart(ctx, cx, cy + 0.02, 0.3, color);
  }
}

export function drawHeart(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.25, cy + s * 0.1, cx - s * 0.72, cy - s * 0.95, cx, cy - s * 0.32);
  ctx.bezierCurveTo(cx + s * 0.72, cy - s * 0.95, cx + s * 1.25, cy + s * 0.1, cx, cy + s * 0.85);
  ctx.fill();
}

function drawDoor(ctx, state, t) {
  const { door } = state.maze;
  const x = door.x, y = door.y;
  const open = state.doorAnim;
  // Stone frame
  ctx.fillStyle = '#5a6ca8';
  ctx.fillRect(x - 0.04, y - 0.06, 0.18, 1.12);
  ctx.fillRect(x + 0.86, y - 0.06, 0.18, 1.12);
  ctx.fillRect(x - 0.04, y - 0.08, 1.08, 0.2);
  // Brass gate, sliding up as it opens
  const lift = open * 0.92;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 0.1, y + 0.08, 0.8, 0.94);
  ctx.clip();
  ctx.translate(0, -lift);
  ctx.fillStyle = '#8a5a1d';
  ctx.fillRect(x + 0.1, y + 0.08, 0.8, 0.94);
  ctx.fillStyle = C.goldDeep;
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 0.17 + i * 0.2, y + 0.08, 0.1, 0.94);
  ctx.fillStyle = '#6e4513';
  ctx.fillRect(x + 0.1, y + 0.3, 0.8, 0.09);
  ctx.fillRect(x + 0.1, y + 0.72, 0.8, 0.09);
  ctx.restore();
  if (!state.doorOpen) {
    // Keyhole plate, pulsing while locked
    const pulse = 0.75 + Math.sin(t * 3) * 0.25;
    ctx.fillStyle = C.gold;
    ctx.beginPath(); ctx.arc(x + 0.5, y + 0.52, 0.17 * pulse + 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a2f08';
    ctx.beginPath(); ctx.arc(x + 0.5, y + 0.48, 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x + 0.472, y + 0.48, 0.056, 0.13);
  }
}

function drawExit(ctx, state, t) {
  const { exit } = state.maze;
  const cx = exit.x + 0.5, cy = exit.y + 0.52;
  // Portal arch
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.arc(cx, cy + 0.12, 0.42, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 0.42, cy + 0.12); ctx.lineTo(cx - 0.42, cy + 0.48);
  ctx.moveTo(cx + 0.42, cy + 0.12); ctx.lineTo(cx + 0.42, cy + 0.48);
  ctx.stroke();
  const swirl = ctx.createRadialGradient(cx, cy + 0.05, 0.03, cx, cy + 0.05, 0.44);
  swirl.addColorStop(0, 'rgba(255,244,200,0.95)');
  swirl.addColorStop(0.55, 'rgba(255,201,77,0.55)');
  swirl.addColorStop(1, 'rgba(255,160,60,0.05)');
  ctx.fillStyle = swirl;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.12, 0.38, 0.44, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rotating rune ticks
  ctx.strokeStyle = 'rgba(255,233,176,0.9)';
  ctx.lineWidth = 0.05;
  for (let i = 0; i < 8; i++) {
    const a = t * 0.9 + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 0.3, cy + 0.08 + Math.sin(a) * 0.34);
    ctx.lineTo(cx + Math.cos(a) * 0.38, cy + 0.08 + Math.sin(a) * 0.43);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `800 0.3px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, exit.y - 0.14 + Math.sin(t * 2.4) * 0.04);
}

function drawBeacon(ctx, state, t) {
  const { exit } = state.maze;
  const cx = exit.x + 0.5, cy = exit.y + 0.5;
  const flicker = 0.16 + Math.sin(t * 2.1) * 0.035;
  const pillar = ctx.createLinearGradient(0, cy - 7, 0, cy);
  pillar.addColorStop(0, 'rgba(255,201,77,0)');
  pillar.addColorStop(1, `rgba(255,201,77,${flicker.toFixed(3)})`);
  ctx.fillStyle = pillar;
  ctx.beginPath();
  ctx.moveTo(cx - 0.16, cy);
  ctx.lineTo(cx - 0.42, cy - 7);
  ctx.lineTo(cx + 0.42, cy - 7);
  ctx.lineTo(cx + 0.16, cy);
  ctx.closePath();
  ctx.fill();
  const halo = ctx.createRadialGradient(cx, cy, 0.05, cx, cy, 1.5);
  halo.addColorStop(0, 'rgba(255,220,130,0.5)');
  halo.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
}

function drawWarden(ctx, w, t, frozen) {
  const bob = Math.sin(w.wobble * 2.2) * 0.045;
  const x = w.x, y = w.y + bob;
  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x, w.y + 0.38, 0.3, 0.1, 0, 0, Math.PI * 2); ctx.fill();
  // Tattered cloak
  const chase = w.state === 'chase' && !frozen;
  ctx.fillStyle = frozen ? '#3d5a78' : chase ? '#3a1f3d' : '#241d45';
  ctx.beginPath();
  ctx.moveTo(x, y - 0.46);
  ctx.bezierCurveTo(x + 0.34, y - 0.42, x + 0.38, y + 0.05, x + 0.34, y + 0.4);
  for (let i = 0; i < 4; i++) {
    const fx = x + 0.34 - (i + 0.5) * 0.17;
    ctx.lineTo(fx, y + 0.4 - ((i % 2) ? 0.13 : 0.02) + Math.sin(t * 5 + i + w.wobble) * 0.02);
  }
  ctx.lineTo(x - 0.34, y + 0.4);
  ctx.bezierCurveTo(x - 0.38, y + 0.05, x - 0.34, y - 0.42, x, y - 0.46);
  ctx.fill();
  ctx.strokeStyle = frozen ? 'rgba(111,211,255,0.8)' : chase ? 'rgba(255,93,115,0.75)' : 'rgba(140,120,255,0.55)';
  ctx.lineWidth = 0.045;
  ctx.stroke();
  // Hood void and eyes
  ctx.fillStyle = '#0a0d24';
  ctx.beginPath(); ctx.ellipse(x + w.face * 0.03, y - 0.24, 0.19, 0.21, 0, 0, Math.PI * 2); ctx.fill();
  const eye = frozen ? C.sky : chase ? '#ff4757' : C.violet;
  ctx.fillStyle = eye;
  const blink = Math.sin(t * 1.3 + w.wobble * 3) > 0.96 ? 0.012 : 0.04;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + w.face * 0.05 + s * 0.085, y - 0.25, 0.042, blink, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (chase) {
    ctx.fillStyle = '#ff4757';
    ctx.font = `900 0.42px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('!', x, y - 0.62 + Math.sin(t * 9) * 0.04);
  }
  if (frozen) {
    ctx.strokeStyle = 'rgba(180,230,255,0.85)';
    ctx.lineWidth = 0.04;
    ctx.beginPath(); ctx.arc(x, y - 0.02, 0.46, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawPlayer(ctx, state, t) {
  const p = state.player;
  if (p.invuln > 0 && Math.floor(t * 14) % 2 === 0 && state.mode === 'play') {
    ctx.globalAlpha = 0.45;
  }
  const runBob = p.moving ? Math.abs(Math.sin(t * (p.sprinting ? 13 : 10))) * 0.07 : Math.sin(t * 2.2) * 0.02;
  const x = p.x, y = p.y - runBob;
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.38, 0.29, 0.1, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak
  const sway = p.moving ? Math.sin(t * 10) * 0.05 : 0;
  ctx.fillStyle = '#14665e';
  ctx.beginPath();
  ctx.moveTo(x, y - 0.44);
  ctx.bezierCurveTo(x + 0.32, y - 0.4, x + 0.34, y + 0.02, x + 0.3 + sway, y + 0.4);
  ctx.quadraticCurveTo(x, y + 0.3, x - 0.3 + sway, y + 0.4);
  ctx.bezierCurveTo(x - 0.34, y + 0.02, x - 0.32, y - 0.4, x, y - 0.44);
  ctx.fill();
  ctx.fillStyle = '#1b8577';
  ctx.beginPath();
  ctx.moveTo(x, y - 0.44);
  ctx.bezierCurveTo(x + 0.2, y - 0.4, x + 0.22, y, x + 0.18 + sway, y + 0.38);
  ctx.quadraticCurveTo(x, y + 0.3, x - 0.18 + sway, y + 0.38);
  ctx.bezierCurveTo(x - 0.22, y, x - 0.2, y - 0.4, x, y - 0.44);
  ctx.fill();
  // Belt + satchel
  ctx.fillStyle = '#7a4a21';
  ctx.fillRect(x - 0.2, y + 0.1, 0.4, 0.09);
  ctx.fillStyle = C.gold;
  ctx.fillRect(x - 0.045, y + 0.105, 0.09, 0.08);
  // Hood and face
  ctx.fillStyle = '#0f4f48';
  ctx.beginPath(); ctx.arc(x, y - 0.3, 0.24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(x + p.face * 0.045, y - 0.27, 0.155, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#23304d';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + p.face * 0.07 + s * 0.062, y - 0.29, 0.026, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#b06a3b';
  ctx.lineWidth = 0.028;
  ctx.beginPath(); ctx.arc(x + p.face * 0.06, y - 0.2, 0.055, 0.25, Math.PI - 0.6); ctx.stroke();
  // Scarf tails
  ctx.strokeStyle = C.ember;
  ctx.lineWidth = 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - p.face * 0.12, y - 0.12);
  ctx.quadraticCurveTo(x - p.face * 0.34, y - 0.02 + sway * 2, x - p.face * 0.4, y + 0.16 + Math.sin(t * 6) * 0.04);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // Lantern arm, swinging
  const swing = p.moving ? Math.sin(t * (p.sprinting ? 13 : 10)) * 0.14 : Math.sin(t * 2.2) * 0.05;
  const lx = x + p.face * 0.42 + swing * 0.4;
  const ly = y + 0.12 + Math.abs(swing) * 0.3;
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 0.085;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + p.face * 0.18, y - 0.02);
  ctx.lineTo(lx, ly - 0.14);
  ctx.stroke();
  ctx.lineCap = 'butt';
  const flame = 0.85 + Math.sin(t * 11) * 0.15;
  const lg = ctx.createRadialGradient(lx, ly, 0.03, lx, ly, 0.62);
  lg.addColorStop(0, 'rgba(255,214,130,0.85)');
  lg.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(lx - 0.62, ly - 0.62, 1.24, 1.24);
  ctx.fillStyle = '#3a2c14';
  roundRect(ctx, lx - 0.11, ly - 0.16, 0.22, 0.32, 0.05); ctx.fill();
  ctx.fillStyle = `rgba(255,205,95,${flame.toFixed(3)})`;
  roundRect(ctx, lx - 0.075, ly - 0.11, 0.15, 0.22, 0.04); ctx.fill();
  ctx.fillStyle = '#fff6da';
  ctx.beginPath();
  ctx.ellipse(lx, ly + 0.02, 0.04, 0.075 * flame, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a2c14';
  ctx.lineWidth = 0.035;
  ctx.beginPath(); ctx.arc(lx, ly - 0.18, 0.07, Math.PI, 0); ctx.stroke();
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(13,18,43,0.82)';
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,168,230,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawHud(ctx, state, W, H) {
  panel(ctx, 14, 12, W - 28, 62, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.parchment;
  ctx.font = `900 25px ${FONT}`;
  ctx.fillText('GLOAMWICK', 30, 42);
  ctx.fillStyle = '#9fb0e8';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText(`Level ${state.level} · ${state.spec.name}`, 30, 63);

  const stats = [
    ['TIME', formatTime(state.time), state.time <= state.spec.par ? C.mint : C.gold],
    ['STEPS', String(state.steps), '#e8ecff'],
    ['SCORE', state.score.toLocaleString('en-US'), C.gold],
    ['MAPPED', `${Math.round((state.exploredCount / Math.max(1, state.floorCount)) * 100)}%`, C.sky],
  ];
  let sx = Math.max(330, W / 2 - 300);
  for (const [label, value, color] of stats) {
    ctx.fillStyle = '#8d9cd6';
    ctx.font = `800 11px ${FONT}`;
    ctx.fillText(label, sx, 32);
    ctx.fillStyle = color;
    ctx.font = `900 27px ${FONT}`;
    ctx.fillText(value, sx, 63);
    sx += label === 'SCORE' ? 150 : 118;
  }

  // Hearts and key, right side of the bar.
  const hx = W - 250;
  for (let i = 0; i < Math.max(3, state.hearts); i++) {
    drawHeart(ctx, hx + i * 34, 40, 13, i < state.hearts ? C.rose : 'rgba(120,130,175,0.35)');
  }
  ctx.save();
  ctx.translate(W - 92, 42);
  ctx.globalAlpha = state.hasKey ? 1 : 0.28;
  drawKey(ctx, 0, 0, 26, state.clock);
  ctx.restore();
  ctx.fillStyle = state.hasKey ? C.gold : '#7787bd';
  ctx.font = `800 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(state.hasKey ? 'KEY HELD' : 'NO KEY', W - 92, 66);

  // Objective + compass, under the bar on the left.
  const obj = objective(state);
  const label = `Objective: ${obj.label}`;
  ctx.font = `700 16px ${FONT}`;
  const tw = ctx.measureText(label).width;
  panel(ctx, 14, 84, tw + 138, 42, 12);
  const targetX = obj.target.x + 0.5, targetY = obj.target.y + 0.5;
  const angle = Math.atan2(targetY - state.player.y, targetX - state.player.x);
  const dist = Math.round(Math.hypot(targetX - state.player.x, targetY - state.player.y));
  ctx.save();
  ctx.translate(42, 105);
  ctx.strokeStyle = 'rgba(159,176,232,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(angle);
  ctx.fillStyle = obj.kind === 'exit' ? C.gold : obj.kind === 'door' ? C.ember : C.mint;
  ctx.beginPath();
  ctx.moveTo(12, 0); ctx.lineTo(-6, -6); ctx.lineTo(-2, 0); ctx.lineTo(-6, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eef1ff';
  ctx.fillText(label, 68, 111);
  ctx.fillStyle = '#9fb0e8';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`${dist} paces`, 68 + tw + 8, 111);

  // Active-effect timers.
  let ey = 136;
  const effects = [];
  if (state.player.lightTimer > 0) effects.push(['Lantern oil', state.player.lightTimer, 22, C.gold]);
  if (state.player.freezeTimer > 0) effects.push(['Wardens frozen', state.player.freezeTimer, 6, C.sky]);
  for (const [name, left, total, color] of effects) {
    panel(ctx, 14, ey, 196, 30, 10);
    ctx.fillStyle = '#eef1ff';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(`${name} ${left.toFixed(0)}s`, 26, ey + 20);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, 26, ey + 23, 172, 4, 2); ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, 26, ey + 23, 172 * Math.max(0, left / total), 4, 2); ctx.fill();
    ey += 38;
  }

  ctx.fillStyle = 'rgba(190,200,240,0.78)';
  ctx.font = `600 13.5px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('WASD / arrows move · Shift sprint · Click a corridor to walk there · P pause · M mute · R restart', 18, H - 16);
}

// When the exit beacon is off-screen, a golden marker rides the screen edge
// toward it, so the way out is always marked.
function drawExitEdgeMarker(ctx, state, W, H) {
  const cam = state._cam;
  if (!cam) return;
  const ex = state.maze.exit.x + 0.5, ey = state.maze.exit.y + 0.5;
  const sx = W / 2 + (ex - cam.cx) * cam.zoom;
  const sy = H / 2 + (ey - cam.cy) * cam.zoom;
  const margin = 54;
  if (sx > margin && sx < W - margin && sy > 150 && sy < H - margin) return;
  const cx = Math.max(margin, Math.min(W - margin, sx));
  let cy = Math.max(160, Math.min(H - margin, sy));
  if (cx > W - 300 && cy < 340) cy = 352; // keep clear of the minimap panel
  const angle = Math.atan2(sy - cy, sx - cx);
  const pulse = 0.75 + Math.sin(state.clock * 3.2) * 0.25;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 44);
  glow.addColorStop(0, `rgba(255,201,77,${(0.55 * pulse).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, 44, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.moveTo(20, 0); ctx.lineTo(-8, -11); ctx.lineTo(-2, 0); ctx.lineTo(-8, 11);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `900 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy + 30);
}

function drawMinimap(ctx, state, W, H) {
  const { maze } = state;
  const maxW = 252, maxH = 196;
  const cell = Math.min(maxW / maze.w, maxH / maze.h);
  const mw = maze.w * cell, mh = maze.h * cell;
  const x = W - mw - 18, y = 84;
  panel(ctx, x - 10, y - 10, mw + 20, mh + 42, 14);
  ctx.fillStyle = '#9fb0e8';
  ctx.font = `800 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('CHARTED MAP — FILLS AS YOU EXPLORE', x, y + mh + 24);
  ctx.fillStyle = '#0a0f28';
  ctx.fillRect(x, y, mw, mh);
  for (let ty = 0; ty < maze.h; ty++) {
    for (let tx = 0; tx < maze.w; tx++) {
      if (!state.explored[ty * maze.w + tx]) continue;
      ctx.fillStyle = maze.grid[ty * maze.w + tx] === 1 ? '#46548c' : '#aebbe8';
      ctx.fillRect(x + tx * cell, y + ty * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  const dot = (tx, ty, color, r = 4) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + (tx + 0.5) * cell, y + (ty + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,26,0.8)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };
  // The exit is always charted (its beacon); key/door appear once explored.
  dot(maze.exit.x, maze.exit.y, C.gold, 5);
  if (!state.hasKey && state.explored[maze.keyTile.y * maze.w + maze.keyTile.x]) dot(maze.keyTile.x, maze.keyTile.y, C.mint, 4);
  if (state.explored[maze.door.y * maze.w + maze.door.x]) dot(maze.door.x, maze.door.y, state.doorOpen ? C.mint : C.ember, 4);
  for (const w of state.wardens) {
    if (Math.hypot(w.x - state.player.x, w.y - state.player.y) < lightRadius(state)) {
      dot(Math.floor(w.x), Math.floor(w.y), '#ff4757', 3.6);
    }
  }
  // Player arrow
  const px = x + state.player.x * cell, py = y + state.player.y * cell;
  const pulse = 5 + Math.sin(state.clock * 5) * 1.2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14665e';
  ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
}

function drawToast(ctx, state, W, H) {
  if (state.toastTimer <= 0 || !state.toast) return;
  ctx.font = `700 17px ${FONT}`;
  const tw = ctx.measureText(state.toast).width;
  const alpha = Math.min(1, state.toastTimer / 0.5);
  ctx.globalAlpha = alpha;
  panel(ctx, W / 2 - tw / 2 - 22, H - 76, tw + 44, 42, 21);
  ctx.fillStyle = C.parchment;
  ctx.textAlign = 'center';
  ctx.fillText(state.toast, W / 2, H - 49);
  ctx.globalAlpha = 1;
}
