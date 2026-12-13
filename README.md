# maze-game-2026

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Cenzer0/maze-game-2026/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Cenzer0/maze-game-2026/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**GLOAMWICK** is an original lantern maze game. Five moonlit stone-and-hedge
mazes grow larger and meaner — The Outer Hedge, Stonewater Rows, The Sunken
Court, Brambledeep and The Wickspire Gate, then endless depths beyond. Your
lantern is the only light: the maze is fog-of-war dark, and the charted
minimap fills in only where your light has actually been. Every level hides
a brass key on a real detour, locks a brass door across the solution path,
and marks the way out with a golden exit beacon that shines through the
dark. Hooded wardens patrol the corridors and chase on sight; thorn snares
slow you and violet rune traps bite. Gather ember shards, lantern oil
(wider light), hourglasses (wardens frozen) and ember-hearts, beat the par
time, and get out — every run is timed, step-counted, mapped by percentage
and scored, with a persistent best score.

Placement is proof-carrying, not hopeful: the exit is the farthest tile from
the start, the door sits on the solution path, and the key is the farthest
tile reachable without crossing the door, so every generated maze is always
solvable in key → door → exit order. Add `?seed=<anything>` for a repeatable
maze; `?shot=cover|title|deep|win` stages the screenshots deterministically.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. WASD / arrow keys move,
Shift sprints, click any corridor to pathfind-walk there (the route prices
in traps and nearby wardens), P pauses, M mutes, R restarts the level,
Enter starts/continues. Sound is synthesized live with Web Audio — night
pad, footsteps, brass key, door, warden alerts — no audio files. No build
step, no network requests: every file the game loads lives under `game/`.

## Layout

- `game/index.html` + `game/src/` — the game (canvas 2D, ES modules):
  `config.js` levels/tuning/palette, `random.js` seeded RNG, `maze.js`
  braided-maze generation + Dijkstra/BFS pathfinding, `game.js` simulation
  (fog-of-war charting, wardens, traps, pickups, key/door/exit, timer,
  steps, score), `render.js` lantern light, beacon, HUD and minimap,
  `audio.js` Web Audio synth, `shots.js` staged screenshots, `main.js`
  bootstrap + keyboard/mouse + story panels, `style.css` shell
- `screenshots/` — 4 real renders of the game, taken in desktop Chrome
  (cover: mid-run with key held, charted map trailing, warden in the dark)
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `serve.ts` — tiny static server for local play

---

<sub>Entered on [make.fun](https://make.fun/?ref=7gqwf76w&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
