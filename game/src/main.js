// Coral Bay Grand Prix (revision) — boot, game loop and screen flow.
//
// Screens: menu → countdown → racing → results, with a how-to overlay
// and a pause. The race itself lives in the other modules; this file
// only wires them together, steps the simulation, and decides what to
// draw. A `?shot=` query selects a staged scene (race / start / drift /
// finish) for screenshots: the scene is built from the same state the
// live game uses, rendered by the same code, with no edits afterwards.
// The cover shot is `race`: the final lap, all four cars straddling the
// chequered finish line.

import { TRACKS, PLAYER_CARS, RIVALS } from './tracks.js';
import { buildGeometry } from './geometry.js';
import { makeCar, placeOnTrack, stepCar, speedKmh } from './physics.js';
import { driveRival, gridSlots } from './rivals.js';
import { makeEffects, puffSmoke, spraySparks, boostFlame, throwConfetti, stepEffects, drawEffects } from './effects.js';
import { makeAudio, startAudio, updateAudio, countdownBeep, boostWhoosh, lapChime, finishFanfare, toggleMute } from './audio.js';
import { makeRace, makeBook, updateProgress, computePositions, checkBoostPads, boostPadPositions, buildStandings, PHASES } from './race.js';
import { makeInput, attachInput, readDrive, clickedIn, consumeJustPressed } from './controls.js';
import { VIEW_W, VIEW_H, ZOOM, buildTrackLayer, drawWorld, drawHud, drawCountdown, cameraFor } from './render.js';
import { drawMenu, drawHowto, drawPaused, drawResults, menuButtons, resultsButtons } from './screens.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// --- session state ---------------------------------------------------------

const state = {
  screen: 'menu', // menu | howto | countdown | racing | paused | finished
  prevScreen: 'menu',
  trackIndex: 0,
  carIndex: 0,
  geo: null,
  layer: null,
  backdrop: null,
  pads: [],
  padStates: [],
  cars: [], // {car, book, name, isPlayer}
  race: null,
  effects: makeEffects(),
  audio: makeAudio(),
  input: makeInput(),
  countdownLeft: 0,
  lastCount: 4,
  driftRun: 0,
  driftShow: 0,
  boostMeter: 0,
  errors: [],
};

window.addEventListener('error', (e) => { state.errors.push(String(e.message || e.error)); });

// Deterministic pseudo-random for staged smoke, so a re-capture of the
// same shot stages the same trail.
function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- race setup ------------------------------------------------------------

function currentTrack() {
  return TRACKS[state.trackIndex];
}

function setupTrack() {
  const track = currentTrack();
  state.geo = buildGeometry(track);
  state.pads = boostPadPositions(state.geo, track);
  state.padStates = track.boostFractions.map(() => false);
  state.layer = buildTrackLayer(track, state.geo, state.pads);
  // Dimmed backdrop for the menu: the whole circuit, shrunk to the view.
  const bg = document.createElement('canvas');
  bg.width = VIEW_W;
  bg.height = VIEW_H;
  const bctx = bg.getContext('2d');
  bctx.fillStyle = track.grassA;
  bctx.fillRect(0, 0, VIEW_W, VIEW_H);
  bctx.drawImage(state.layer, 0, 0, VIEW_W, VIEW_H);
  state.backdrop = bg;
}

function setupCars() {
  const slots = gridSlots();
  const start = state.geo.start;
  state.cars = [];
  const defs = [
    { def: RIVALS[0], name: 'VEX', isPlayer: false },
    { def: RIVALS[1], name: 'MOSS', isPlayer: false },
    { def: RIVALS[2], name: 'ROOK', isPlayer: false },
    { def: PLAYER_CARS[state.carIndex], name: 'YOU', isPlayer: true },
  ];
  defs.forEach((d, i) => {
    const car = makeCar(d.def, start.x, start.y, start.angle);
    car.label = d.name;
    car.wobblePhase = i * 2.1;
    const slot = slots[i];
    placeOnTrack(car, state.geo, slot.fraction, slot.lateral);
    state.cars.push({ car, book: makeBook(), name: d.name, isPlayer: d.isPlayer });
  });
  state.race = makeRace(currentTrack(), currentTrack().laps);
  state.padStates = currentTrack().boostFractions.map(() => false);
  state.effects.length = 0;
  state.driftRun = 0;
  state.driftShow = 0;
  state.boostMeter = 0;
}

function startRace() {
  setupCars();
  state.race.phase = PHASES.COUNTDOWN;
  state.screen = 'countdown';
  state.countdownLeft = 3.6;
  state.lastCount = 4;
  state.race.message = 'GET READY…';
  state.race.messageTime = 1;
  statusEl.textContent = 'Countdown. The race starts in three seconds.';
}

function finishRace() {
  state.screen = 'finished';
  state.race.phase = PHASES.FINISHED;
  const player = state.cars.find((c) => c.isPlayer);
  computePositions(state.cars);
  throwConfetti(state.effects, player.car.x, player.car.y);
  finishFanfare(state.audio);
  statusEl.textContent = 'Race finished. You placed ' + player.book.position + ' of 4.';
}

// --- per-frame update ------------------------------------------------------

function updateCountdown(dt) {
  const prev = state.countdownLeft;
  state.countdownLeft -= dt;
  const shown = Math.ceil(state.countdownLeft);
  if (shown !== state.lastCount && shown >= 0 && shown <= 3) {
    state.lastCount = shown;
    countdownBeep(state.audio, shown === 0);
  }
  if (prev > 0 && state.countdownLeft <= 0) {
    state.screen = 'racing';
    state.race.phase = PHASES.RACING;
    state.race.raceTime = 0;
    state.race.lapStartTime = 0;
    state.race.message = 'GO! GO! GO!';
    state.race.messageTime = 1.4;
    statusEl.textContent = 'Go! Lap 1 of ' + state.race.totalLaps + '.';
  }
}

function updateRacing(dt, time) {
  const race = state.race;
  race.raceTime += dt;
  if (race.messageTime > 0) race.messageTime -= dt;
  const playerEntry = state.cars.find((c) => c.isPlayer);
  const player = playerEntry.car;

  // Player drive.
  const drive = readDrive(state.input, dt);
  const events = stepCar(player, drive, dt, state.geo, currentTrack().halfWidth);
  if (events.driftPoints > 0) {
    state.driftRun += events.driftPoints;
    playerEntry.book.totalDrift += events.driftPoints;
    state.driftShow = 1.2;
    state.boostMeter = Math.min(1, state.boostMeter + events.driftPoints / 900);
  }
  if (!player.drifting) {
    if (state.driftShow > 0) state.driftShow -= dt;
    else state.driftRun = 0;
  }
  if (player.drifting) {
    puffSmoke(state.effects, player.x - Math.cos(player.angle) * 24, player.y - Math.sin(player.angle) * 24, player.angle, 1, '#c3ccd4');
  }
  if (player.scraping) {
    spraySparks(state.effects, player.x, player.y, player.angle + Math.PI / 2);
  }
  if (player.boostTime > 0) {
    boostFlame(state.effects, player.x, player.y, player.angle);
  }

  // Rivals drive.
  for (const entry of state.cars) {
    if (entry.isPlayer) continue;
    if (entry.book.finished) continue;
    const rivalDrive = driveRival(entry.car, player, state.geo, dt, time);
    const rev = stepCar(entry.car, rivalDrive, dt, state.geo, currentTrack().halfWidth);
    if (rev.driftPoints > 0) entry.book.totalDrift += rev.driftPoints;
    if (entry.car.drifting) {
      puffSmoke(state.effects, entry.car.x - Math.cos(entry.car.angle) * 24, entry.car.y - Math.sin(entry.car.angle) * 24, entry.car.angle, 0.8, '#b9c4cd');
    }
    if (entry.car.scraping) spraySparks(state.effects, entry.car.x, entry.car.y, entry.car.angle);
  }

  // Boost pads (player only — rivals run their own pace).
  const padHit = checkBoostPads(player, state.pads, state.padStates);
  if (padHit >= 0 && player.boostCooldown <= 0) {
    player.boostTime = 1.35;
    player.boostCooldown = 2.5;
    player.speed = Math.min(player.speed + 130, player.def.topSpeed * 1.3);
    boostWhoosh(state.audio);
    race.message = 'BOOST PAD!';
    race.messageTime = 0.9;
  }

  // Laps, positions, finish.
  for (const entry of state.cars) {
    if (entry.book.finished) continue;
    updateProgress(race, entry.book, entry.car, state.geo,
      (lap) => {
        if (entry.isPlayer) {
          lapChime(state.audio);
          race.message = lap === race.totalLaps ? 'FINAL LAP!' : 'LAP ' + lap;
          race.messageTime = 1.6;
          statusEl.textContent = 'Lap ' + Math.min(lap, race.totalLaps) + ' of ' + race.totalLaps + '.';
        }
      },
      () => {
        if (entry.isPlayer) finishRace();
      });
  }
  computePositions(state.cars);

  stepEffects(state.effects, dt);
  updateAudio(state.audio, player.speed, player.drifting, player.scraping, true);

  // Screen-reader status, sparingly.
  if (Math.floor(race.raceTime * 2) !== Math.floor((race.raceTime - dt) * 2)) {
    statusEl.textContent = 'Lap ' + Math.min(playerEntry.book.lap, race.totalLaps) + ' of ' + race.totalLaps + ', position ' + playerEntry.book.position + ' of 4, ' + speedKmh(player) + ' kilometres per hour.';
  }
}

// --- drawing ---------------------------------------------------------------

function drawFrame(time) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (state.screen === 'menu') {
    drawMenu(ctx, state.geo, state.cars, { trackIndex: state.trackIndex, carIndex: state.carIndex, backdrop: state.backdrop });
    return;
  }
  if (state.screen === 'howto') {
    drawHowto(ctx);
    return;
  }
  const player = state.cars.find((c) => c.isPlayer);
  const camera = cameraFor(player.car);
  drawWorld(ctx, state.layer, state.cars, camera, currentTrack().night);
  drawEffects(ctx, state.effects, camera, ZOOM, VIEW_W, VIEW_H);
  // Floating drift feedback above the player's car.
  if (state.driftShow > 0 && state.driftRun > 0 && state.screen !== 'finished') {
    ctx.save();
    ctx.translate((player.car.x - camera.x) * ZOOM, (player.car.y - camera.y) * ZOOM - 98);
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9d2e';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 5;
    ctx.strokeText('DRIFT +' + state.driftRun, 0, 0);
    ctx.fillText('DRIFT +' + state.driftRun, 0, 0);
    ctx.restore();
  }
  if (state.screen === 'countdown') {
    const shown = Math.max(0, Math.ceil(state.countdownLeft));
    drawCountdown(ctx, shown === 0 ? 'GO!' : String(shown), 3 - shown);
    return;
  }
  if (state.screen === 'racing' || state.screen === 'paused') {
    drawHud(ctx, state.race, player, player.book, state.geo, state.cars, state.boostMeter);
    if (state.screen === 'paused') drawPaused(ctx);
    return;
  }
  if (state.screen === 'finished') {
    // Confetti was drawn with the effects above, BEFORE this panel, so
    // it never obscures the standings table.
    const standings = buildStandings(state.cars);
    drawResults(ctx, standings, state.race, 'YOU');
  }
}

// --- menu interaction ------------------------------------------------------

function handleMenuKeys(pressed) {
  if (pressed.has('car1')) state.carIndex = 0;
  if (pressed.has('car2')) state.carIndex = 1;
  if (pressed.has('car3')) state.carIndex = 2;
  if (pressed.has('track')) {
    state.trackIndex = (state.trackIndex + 1) % TRACKS.length;
    setupTrack();
    setupCars();
  }
  if (pressed.has('howto')) state.screen = 'howto';
  if (pressed.has('confirm')) startRace();
  if (pressed.has('mute')) toggleMute(state.audio);
}

function handleMenuClicks() {
  const buttons = menuButtons();
  for (const b of buttons) {
    if (clickedIn(state.input, b.x, b.y, b.w, b.h)) {
      if (b.id.startsWith('car:')) {
        state.carIndex = PLAYER_CARS.findIndex((c) => c.id === b.id.slice(4));
      } else if (b.id === 'track') {
        state.trackIndex = (state.trackIndex + 1) % TRACKS.length;
        setupTrack();
        setupCars();
      } else if (b.id === 'howto') {
        state.screen = 'howto';
      } else if (b.id === 'start') {
        startRace();
      }
      return;
    }
  }
}

function handleHowto(pressed) {
  if (pressed.has('howto') || pressed.has('back') || pressed.has('confirm')) {
    state.screen = 'menu';
    return;
  }
  if (clickedIn(state.input, 430, 636, 420, 56)) state.screen = 'menu';
}

function handleFinished(pressed) {
  if (pressed.has('restart')) startRace();
  if (pressed.has('back')) { state.screen = 'menu'; setupCars(); }
  for (const b of resultsButtons()) {
    if (clickedIn(state.input, b.x, b.y, b.w, b.h)) {
      if (b.id === 'again') startRace();
      else { state.screen = 'menu'; setupCars(); }
      return;
    }
  }
}

// --- screenshot presets ----------------------------------------------------
// Staged scenes for screenshots: same state, same renderer, no edits.
// The cover (`race`) puts all four cars straddling the chequered line on
// the final lap, so the first screenshot by name shows track, cars, lap
// counter, speed readout and a finish line that means something.

function stageScene(name) {
  if (name === 'start') {
    setupCars();
    state.screen = 'countdown';
    state.race.phase = PHASES.COUNTDOWN;
    state.countdownLeft = 2.4;
    state.lastCount = 4;
    state.race.message = 'GET READY…';
    state.race.messageTime = 99;
    window.__shotReady = true;
    return;
  }
  setupCars();
  const player = state.cars.find((c) => c.isPlayer);
  const setPace = (entry, fraction, lateral, kmh) => {
    placeOnTrack(entry.car, state.geo, fraction, lateral);
    entry.car.speed = kmh / 0.375;
    entry.car.vx = Math.cos(entry.car.angle) * entry.car.speed;
    entry.car.vy = Math.sin(entry.car.angle) * entry.car.speed;
    entry.book.lap = 3;
    entry.book.checkpoints = [true, true, true];
    entry.book.prevFrac = fraction;
  };
  if (name === 'race') {
    state.screen = 'racing';
    state.race.phase = PHASES.RACING;
    state.race.raceTime = 178.6;
    state.race.lapStartTime = 120.7;
    state.race.bestLap = 57.9;
    state.race.message = 'FINAL LAP — PHOTO FINISH!';
    state.race.messageTime = 99;
    setPace(player, 0.962, 48, 196);
    setPace(state.cars[0], 0.994, -48, 198);
    setPace(state.cars[1], 0.946, -48, 192);
    setPace(state.cars[2], 0.978, 48, 200);
    // Zig-zag across the road, a car length apart along it: the pack
    // stays nose-to-tail for the photo finish, but every car keeps its
    // own patch of asphalt and no name pill covers another car.
    player.book.totalDrift = 640;
    state.boostMeter = 0.7;
    computePositions(state.cars);
  } else if (name === 'drift') {
    state.screen = 'racing';
    state.race.phase = PHASES.RACING;
    state.race.raceTime = 96.8;
    state.race.lapStartTime = 40.2;
    state.race.bestLap = 57.9;
    state.race.message = 'DRIFT THE HAIRPIN!';
    state.race.messageTime = 99;
    // Hairpin entry on the Coral Bay loop (apex near fraction 0.31).
    // Rivals are spread well clear of the player's smoke trail: one
    // ahead on the inside, one at the apex, one held back on the far
    // side, so the drift smoke never hides a rival car.
    setPace(player, 0.268, 8, 148);
    player.car.drifting = true;
    player.car.driftTime = 0.9;
    player.car.angle += 0.5;
    state.driftRun = 240;
    state.driftShow = 99;
    player.book.totalDrift = 890;
    setPace(state.cars[0], 0.298, -32, 152);
    setPace(state.cars[1], 0.236, 34, 140);
    setPace(state.cars[2], 0.306, 18, 154);
    const rnd = seededRand(20261203);
    for (let i = 0; i < 24; i++) {
      const back = 34 + i * 3.4;
      state.effects.push({
        kind: 'smoke',
        x: player.car.x - Math.cos(player.car.angle) * back + (rnd() - 0.5) * 26,
        y: player.car.y - Math.sin(player.car.angle) * back + (rnd() - 0.5) * 26,
        vx: 0, vy: 0,
        life: rnd() * 0.4,
        max: 0.85,
        size: 10 + rnd() * 14,
        color: '#c3ccd4',
      });
    }
    computePositions(state.cars);
  } else if (name === 'finish') {
    state.screen = 'finished';
    state.race.phase = PHASES.FINISHED;
    state.race.raceTime = 185.2;
    state.race.bestLap = 57.9;
    const times = [185.2, 186.8, 188.1, 191.4];
    const lapSets = [[60.1, 58.9, 58.3], [59.8, 59.2, 58.6], [60.6, 59.9, 59.1], [59.4, 58.6, 57.9]];
    state.cars.forEach((entry, i) => {
      entry.book.lap = 4;
      entry.book.finished = true;
      entry.book.finishTime = times[i];
      entry.book.lapTimes = lapSets[i];
      entry.book.totalDrift = [640, 410, 520, 380][i];
    });
    // Player wins: reorder finish times so YOU is first, by a nose.
    const order = [state.cars[3], state.cars[0], state.cars[1], state.cars[2]];
    order.forEach((entry, i) => {
      entry.book.position = i + 1;
      entry.book.finishTime = times[i];
    });
    const p = state.cars[3];
    throwConfetti(state.effects, p.car.x, p.car.y);
    const rnd = seededRand(77);
    state.effects.forEach((pt) => { pt.life = rnd() * 0.8; });
  }
  window.__shotReady = true;
}

// --- boot ------------------------------------------------------------------

setupTrack();
setupCars();
attachInput(state.input, canvas, () => startAudio(state.audio));

if (SHOT) stageScene(SHOT);

let last = performance.now();
let elapsed = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;
  const pressed = consumeJustPressed(state.input);
  // Screenshot staging freezes the simulation: the staged scene is the
  // shot, rendered by the same code, and must not drive away from it.
  const frozen = !!SHOT;

  if (state.screen === 'menu') {
    handleMenuKeys(pressed);
    handleMenuClicks();
  } else if (state.screen === 'howto') {
    handleHowto(pressed);
  } else if (state.screen === 'countdown') {
    if (pressed.has('pause')) { state.prevScreen = 'countdown'; state.screen = 'paused'; }
    else if (!frozen) updateCountdown(dt);
  } else if (state.screen === 'racing') {
    if (pressed.has('pause')) { state.screen = 'paused'; updateAudio(state.audio, 0, false, false, false); }
    else if (pressed.has('restart')) startRace();
    else if (pressed.has('mute')) toggleMute(state.audio);
    else if (!frozen) updateRacing(dt, elapsed);
  } else if (state.screen === 'paused') {
    if (pressed.has('pause') || pressed.has('confirm')) {
      state.screen = state.prevScreen === 'countdown' ? 'countdown' : 'racing';
      state.prevScreen = 'menu';
    } else if (pressed.has('restart')) startRace();
    else if (pressed.has('mute')) toggleMute(state.audio);
  } else if (state.screen === 'finished') {
    handleFinished(pressed);
    if (!frozen) stepEffects(state.effects, dt);
  }
  drawFrame(elapsed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hooks: the automated play-through drives the game through these.
window.__game = {
  get state() { return state; },
  get screen() { return state.screen; },
  get errors() { return state.errors; },
  startRace,
  setupCars,
  get player() { return state.cars.find((c) => c.isPlayer); },
  get rivals() { return state.cars.filter((c) => !c.isPlayer); },
  get geo() { return state.geo; },
  placePlayer(fraction, lateral, kmh) {
    const p = state.cars.find((c) => c.isPlayer);
    placeOnTrack(p.car, state.geo, fraction, lateral);
    p.car.speed = (kmh || 0) / 0.375;
    p.car.vx = Math.cos(p.car.angle) * p.car.speed;
    p.car.vy = Math.sin(p.car.angle) * p.car.speed;
  },
  press(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  },
  release(code) {
    window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  },
  click(x, y) {
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('mousedown', {
      clientX: r.left + (x / VIEW_W) * r.width,
      clientY: r.top + (y / VIEW_H) * r.height,
      bubbles: true,
    }));
  },
  snapshot() {
    const p = state.cars.find((c) => c.isPlayer);
    return {
      screen: state.screen,
      lap: p.book.lap,
      position: p.book.position,
      speedKmh: speedKmh(p.car),
      progress: Math.round(p.car.progress),
      raceTime: +(state.race ? state.race.raceTime : 0).toFixed(2),
      finished: p.book.finished,
      drift: p.book.totalDrift,
      offTrack: p.car.offTrack,
      x: Math.round(p.car.x),
      y: Math.round(p.car.y),
    };
  },
};
