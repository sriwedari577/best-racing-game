[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/sriwedari577/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/sriwedari577/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Coral Bay Grand Prix (revision)

An original top-down arcade racing game that runs offline in a desktop
browser from static files. Three laps around a coastal circuit (or a
night forest loop) against three rival drivers with different cars and
driving styles, over boost pads, through a hairpin, with drift scoring.

This revision fixes the cover: the first screenshot is now a race shot
on the final lap, all four cars straddling the chequered finish line,
with the lap counter, speed readout and minimap legible. The circuit
was redrawn so its shape reads at a glance — beach straight, hairpin,
S-bends and a pinched west chicane, with the corner names painted on
the grass — and the camera is zoomed in so the cars read large. The
how-to screen is still in the game (menu flow, H key); it is no longer
the cover.

## How to play

- **Arrow keys / WASD** — accelerate, brake/reverse, steer
- **Space** — drift (hold with steering at speed; release a long drift
  for a speed burst)
- **Enter** — start the race · **P** — pause · **M** — mute ·
  **R** — restart · **1 / 2 / 3** — pick a car · **T** — switch track
- Menus also work with the mouse: click the car cards, the track panel,
  or the start button.

Laps only count after passing all three quarter-way checkpoints, so
cutting a corner never steals a lap. Grass and sand slow you down; the
soft barrier at the edge of the world scrapes speed off instead of
ending the race. Finish all 3 laps to see the standings.

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/`
  to the output directory and writes `dossier.json`.
- `game/index.html` + `game/styles.css` — the page shell.
- `game/src/tracks.js` — the two original circuits, the cars and
  the rival field.
- `game/src/geometry.js` — spline centreline, curvature, lap
  fractions and points ahead on the racing line.
- `game/src/physics.js` — the shared arcade car model: grip, drift,
  off-track drag and the soft barrier.
- `game/src/rivals.js` — rival steering, corner braking and the
  rubber band that keeps the field close.
- `game/src/race.js` — laps, checkpoints, positions, boost pads,
  timing and standings.
- `game/src/effects.js` — tyre smoke, sparks, boost flames, speed
  lines and finish confetti.
- `game/src/audio.js` — synthesised engine, drift scrape and
  stingers (WebAudio, no audio files).
- `game/src/controls.js` — keyboard driving and mouse clicks.
- `game/src/render.js` — the pre-rendered track layer, car silhouettes
  with roof numbers, zoomed camera, HUD and countdown.
- `game/src/screens.js` — menu, how-to, pause and results screens.
- `game/src/main.js` — boot, game loop, screen flow and screenshot
  staging (`?shot=race|start|drift|finish`).

## Play it locally

```
node serve.ts
```

then open http://localhost:8080 in desktop Chrome. No build step, no
network requests: every file the game loads lives under `game/`.
