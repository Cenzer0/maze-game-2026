// Gloamwick bootstrap: canvas, keyboard + mouse input, story panels,
// and the frame loop. Everything is local — no network requests at all.
import { createState, startRun, loadLevel, nextLevel, update, setAutoTarget, formatTime, objective } from './game.js';
import { draw, screenToTile } from './render.js';
import { SoundBank } from './audio.js';
import { stageShot } from './shots.js';
import { hashSeed } from './random.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const seed = seedParam !== null ? hashSeed(seedParam) : (Date.now() % 2147483647);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const state = createState(seed);

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

if (shot) {
  stageShot(state, shot);
} else {
  loadLevel(state, 1);
  state.mode = 'title';
  state.toastTimer = 0;
}

// ---------- input ----------
const keys = new Set();
const input = { dx: 0, dy: 0, sprint: false };
function refreshInput() {
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  input.dx = (right ? 1 : 0) - (left ? 1 : 0);
  input.dy = (down ? 1 : 0) - (up ? 1 : 0);
  input.sprint = keys.has('shift');
}

function primaryAction() {
  sound.ensure();
  sound.click();
  if (state.mode === 'title' || state.mode === 'over') startRun(state);
  else if (state.mode === 'clear' || state.mode === 'win') nextLevel(state);
  else if (state.mode === 'pause') state.mode = 'play';
  syncPanel(true);
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  sound.ensure();
  if (key === 'enter' || key === ' ') {
    if (state.mode !== 'play') { primaryAction(); return; }
  }
  if (key === 'p' || key === 'escape') {
    if (state.mode === 'play') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'play';
    syncPanel(true);
    return;
  }
  if (key === 'm') { toggleMute(); return; }
  if (key === 'r' && (state.mode === 'play' || state.mode === 'pause')) {
    loadLevel(state, state.level);
    state.mode = 'play';
    syncPanel(true);
    return;
  }
  keys.add(key);
  refreshInput();
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
  refreshInput();
});
window.addEventListener('blur', () => { keys.clear(); refreshInput(); });

canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  if (state.mode !== 'play') return;
  const tile = screenToTile(state, W, H, event.clientX, event.clientY);
  if (setAutoTarget(state, tile.x, tile.y)) sound.click();
  else sound.bump();
});

function toggleMute() {
  state.muted = !state.muted;
  sound.ensure();
  sound.setMuted(state.muted);
  document.getElementById('btn-sound').innerHTML = state.muted ? '&#128263;' : '&#128266;';
}
document.getElementById('btn-sound').addEventListener('click', toggleMute);
document.getElementById('btn-pause').addEventListener('click', () => {
  sound.ensure();
  if (state.mode === 'play') state.mode = 'pause';
  else if (state.mode === 'pause') state.mode = 'play';
  syncPanel(true);
});
document.getElementById('btn-restart').addEventListener('click', () => {
  sound.ensure();
  if (state.mode === 'play' || state.mode === 'pause') {
    loadLevel(state, state.level);
    state.mode = 'play';
    syncPanel(true);
  }
});

// ---------- panels ----------
let panelMode = null;
function statsTable(rows) {
  return `<table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
}
function syncPanel(force = false) {
  if (!force && panelMode === state.mode) return;
  panelMode = state.mode;
  if (state.mode === 'play') {
    overlay.hidden = true;
    return;
  }
  overlay.hidden = false;
  const best = state.best > 0 ? `<p class="hint">Best score so far: ${state.best.toLocaleString('en-US')}</p>` : '';
  if (state.mode === 'title') {
    panel.innerHTML = `
      <p class="kicker">A lantern maze in five depths</p>
      <h1 id="panel-title">GLOAMWICK</h1>
      <p>The hedge-maze of Gloamwick swallows the moonlight, and its wardens
      do not love visitors. Carry your lantern through five growing mazes:
      chart the map as you walk, find each <b>brass key</b>, unlock the door,
      and step into the <b>exit beacon</b> — timed, counted, and very much hunted.</p>
      <div class="rules">
        <div><b>Move</b> — WASD / arrows, or click a corridor to walk there</div>
        <div><b>Sprint</b> — hold Shift (wardens are slower, but not by much)</div>
        <div><b>Chart</b> — the minimap fills only where your light has been</div>
        <div><b>Beware</b> — thorn snares slow you; violet runes bite; wardens chase on sight</div>
        <div><b>Gather</b> — ember shards, lantern oil, hourglasses, ember-hearts</div>
        <div><b>Score</b> — beat the par time for a fat bonus each level</div>
      </div>
      <div class="buttons"><button id="panel-primary" type="button">Light the lantern</button></div>
      <p class="hint">Enter also starts · P pauses · M mutes · R restarts the level</p>
      ${best}`;
  } else if (state.mode === 'pause') {
    panel.innerHTML = `
      <p class="kicker">The lantern rests</p>
      <h2 id="panel-title">Paused</h2>
      <p>Level ${state.level} · ${state.spec.name} — ${formatTime(state.time)} on the clock,
      ${state.steps} steps taken, score ${state.score.toLocaleString('en-US')}.</p>
      <div class="buttons">
        <button id="panel-primary" type="button">Keep walking</button>
        <button id="panel-restart" class="secondary" type="button">Restart level</button>
      </div>`;
  } else if (state.mode === 'clear' && state.lastClear) {
    const c = state.lastClear;
    panel.innerHTML = `
      <p class="kicker">Level ${c.level} cleared</p>
      <h2 id="panel-title">${c.name} — escaped!</h2>
      ${statsTable([
        ['Time', `${formatTime(c.time)} (par ${formatTime(state.spec.par)})`],
        ['Steps', c.steps],
        ['Map charted', `${c.mapped}%`],
        ['Par bonus', `+${c.parBonus}`],
        ['Heart bonus', `+${c.heartBonus}`],
        ['Level bonus', `+${c.total}`],
      ])}
      <div class="big-score">${state.score.toLocaleString('en-US')}</div>
      <p>score so far · one heart mended for the road</p>
      <div class="buttons"><button id="panel-primary" type="button">Descend to level ${state.level + 1}</button></div>
      <p class="hint">Enter continues</p>`;
  } else if (state.mode === 'win' && state.lastClear) {
    const c = state.lastClear;
    panel.innerHTML = `
      <p class="kicker">The Wickspire Gate opens</p>
      <h2 id="panel-title">You escaped Gloamwick!</h2>
      <p>Five mazes charted, five brass doors unlocked, and the wardens left
      holding nothing but darkness. The lantern is yours to keep.</p>
      ${statsTable([
        ['Total time', formatTime(state.totalTime)],
        ['Total steps', state.totalSteps.toLocaleString('en-US')],
        ['Ember shards', state.gemsTotal],
        ['Final map charted', `${c.mapped}%`],
      ])}
      <div class="big-score">${state.score.toLocaleString('en-US')}</div>
      <p>final score${state.score >= state.best && state.best > 0 ? ' — a new best!' : ''}</p>
      <div class="buttons">
        <button id="panel-primary" type="button">Keep going — endless depths</button>
        <button id="panel-again" class="secondary" type="button">New run</button>
      </div>`;
  } else if (state.mode === 'over') {
    panel.innerHTML = `
      <p class="kicker">The light goes out</p>
      <h2 id="panel-title">The wardens win this time</h2>
      <p>Your lantern gutters in ${state.spec.name}, level ${state.level}.
      The maze keeps your chart — and your score.</p>
      ${statsTable([
        ['Score', state.score.toLocaleString('en-US')],
        ['Time survived', formatTime(state.totalTime)],
        ['Steps taken', state.totalSteps.toLocaleString('en-US')],
        ['Ember shards', state.gemsTotal],
      ])}
      <div class="buttons"><button id="panel-primary" type="button">Light it again</button></div>
      <p class="hint">Enter retries</p>
      ${best}`;
  }
  const primary = document.getElementById('panel-primary');
  if (primary) primary.addEventListener('click', primaryAction);
  const restart = document.getElementById('panel-restart');
  if (restart) restart.addEventListener('click', () => {
    loadLevel(state, state.level);
    state.mode = 'play';
    syncPanel(true);
  });
  const again = document.getElementById('panel-again');
  if (again) again.addEventListener('click', () => { startRun(state); syncPanel(true); });
}
syncPanel(true);

// ---------- loop ----------
let last = performance.now();
let statusTimer = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) {
    update(state, dt, input, sound);
    sound.updatePad(dt, state.mode === 'play' || state.mode === 'title');
    syncPanel();
    statusTimer -= dt;
    if (statusTimer <= 0) {
      statusTimer = 1;
      statusEl.textContent = state.mode === 'play'
        ? `${objective(state).label}. Time ${formatTime(state.time)}, ${state.steps} steps, score ${state.score}, ${state.hearts} hearts.`
        : `Gloamwick, ${state.mode}.`;
    }
  }
  draw(ctx, state, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handle for automated playtests (read-only convenience, not a cheat menu).
window.__gloamwick = {
  state,
  startRun: () => startRun(state),
  loadLevel: (level) => loadLevel(state, level),
  setAutoTarget: (x, y) => setAutoTarget(state, x, y),
};
