// Coral Bay Grand Prix — boot, game loop and screen flow.
//
// Screens: menu → countdown → racing → results, with a how-to overlay and
// a pause. The race itself lives in the other modules; this file only
// wires them together, steps the simulation, and decides what to draw.
// A `?shot=` query selects a staged scene (howto / race / drift /
// finish) for screenshots: the scene is built from the same state the
// live game uses, rendered by the same code, with no edits afterwards.

import { TRACKS, PLAYER_CARS, RIVALS } from './track-data.js';
import { buildTrackGeometry, pointAhead } from './track-geometry.js';
import { makeCar, placeCarOnTrack, stepCar, speedKmh } from './car-physics.js';
import { driveRival, gridSlots } from './rival-ai.js';
import { makeParticles, puffSmoke, spraySparks, boostFlame, throwConfetti, stepParticles, drawParticles } from './particles.js';
import { makeSoundEngine, startSound, updateSound, countdownBeep, boostWhoosh, lapChime, finishFanfare, toggleMute } from './sound-engine.js';
import { makeRace, makeRacerBook, updateRacerProgress, computePositions, checkBoostPads, boostPadPositions, buildStandings, RACE_PHASES } from './race-state.js';
import { makeInput, attachInput, readDrive, clickedIn, consumeJustPressed, anyClick } from './input-controls.js';
import { VIEW_W, VIEW_H, buildTrackLayer, drawWorld, drawHud, drawCountdown, cameraFor } from './renderer.js';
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
  particles: makeParticles(),
  sound: makeSoundEngine(),
  input: makeInput(),
  countdownLeft: 0,
  lastCount: 4,
  driftRun: 0,
  driftShow: 0,
  boostMeter: 0,
  errors: [],
};

window.addEventListener('error', (e) => { state.errors.push(String(e.message || e.error)); });

// --- race setup ------------------------------------------------------------

function currentTrack() {
  return TRACKS[state.trackIndex];
}

function setupTrack() {
  const track = currentTrack();
  state.geo = buildTrackGeometry(track);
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
  const track = currentTrack();
  const slots = gridSlots(state.geo);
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
    // Grid slots are fractions behind the line; place via progress offset.
    const slot = slots[i];
    const target = ((slot.fraction % 1) + 1) % 1;
    placeCarOnTrack(car, state.geo, target, slot.lateral);
    state.cars.push({ car, book: makeRacerBook(), name: d.name, isPlayer: d.isPlayer });
  });
  state.race = makeRace(track, track.laps);
  state.padStates = track.boostFractions.map(() => false);
  state.particles.length = 0;
  state.driftRun = 0;
  state.driftShow = 0;
  state.boostMeter = 0;
}

function startRace() {
  setupCars();
  state.race.phase = RACE_PHASES.COUNTDOWN;
  state.screen = 'countdown';
  state.countdownLeft = 3.6;
  state.lastCount = 4;
  state.race.message = 'GET READY…';
  state.race.messageTime = 1;
  statusEl.textContent = 'Countdown. The race starts in three seconds.';
}

function finishRace() {
  state.screen = 'finished';
  state.race.phase = RACE_PHASES.FINISHED;
  const player = state.cars.find((c) => c.isPlayer);
  computePositions(state.cars);
  throwConfetti(state.particles, player.car.x, player.car.y);
  finishFanfare(state.sound);
  statusEl.textContent = 'Race finished. You placed ' + player.book.position + ' of 4.';
}

// --- per-frame update ------------------------------------------------------

function updateCountdown(dt) {
  const prev = state.countdownLeft;
  state.countdownLeft -= dt;
  const shown = Math.ceil(state.countdownLeft);
  if (shown !== state.lastCount && shown >= 0 && shown <= 3) {
    state.lastCount = shown;
    countdownBeep(state.sound, shown === 0);
  }
  if (prev > 0 && state.countdownLeft <= 0) {
    state.screen = 'racing';
    state.race.phase = RACE_PHASES.RACING;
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
    puffSmoke(state.particles, player.x - Math.cos(player.angle) * 20, player.y - Math.sin(player.angle) * 20, player.angle, 1, '#c3ccd4');
  }
  if (player.scraping) {
    spraySparks(state.particles, player.x, player.y, player.angle + Math.PI / 2);
  }
  if (player.boostTime > 0) {
    boostFlame(state.particles, player.x, player.y, player.angle);
  }

  // Rivals drive.
  for (const entry of state.cars) {
    if (entry.isPlayer) continue;
    if (entry.book.finished) continue;
    const rivalDrive = driveRival(entry.car, player, state.geo, dt, time);
    const rev = stepCar(entry.car, rivalDrive, dt, state.geo, currentTrack().halfWidth);
    if (rev.driftPoints > 0) entry.book.totalDrift += rev.driftPoints;
    if (entry.car.drifting) {
      puffSmoke(state.particles, entry.car.x - Math.cos(entry.car.angle) * 20, entry.car.y - Math.sin(entry.car.angle) * 20, entry.car.angle, 0.8, '#b9c4cd');
    }
    if (entry.car.scraping) spraySparks(state.particles, entry.car.x, entry.car.y, entry.car.angle);
  }

  // Boost pads (player only — rivals run their own pace).
  const padHit = checkBoostPads(player, state.pads, state.padStates);
  if (padHit >= 0 && player.boostCooldown <= 0) {
    player.boostTime = 1.35;
    player.boostCooldown = 2.5;
    player.speed = Math.min(player.speed + 130, player.def.topSpeed * 1.3);
    boostWhoosh(state.sound);
    race.message = 'BOOST PAD!';
    race.messageTime = 0.9;
  }

  // Laps, positions, finish.
  for (const entry of state.cars) {
    if (entry.book.finished) continue;
    updateRacerProgress(race, entry.book, entry.car, state.geo,
      (lap) => {
        if (entry.isPlayer) {
          lapChime(state.sound);
          race.message = lap > race.totalLaps ? '' : (lap === race.totalLaps ? 'FINAL LAP!' : 'LAP ' + lap);
          race.messageTime = 1.6;
          statusEl.textContent = 'Lap ' + Math.min(lap, race.totalLaps) + ' of ' + race.totalLaps + '.';
        }
      },
      () => {
        if (entry.isPlayer) finishRace();
      });
  }
  computePositions(state.cars);
  // If every rival finished and the player is still out there, the race
  // still ends only when the player crosses the line — as it should.

  stepParticles(state.particles, dt);
  updateSound(state.sound, player.speed, player.drifting, player.scraping, true);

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
  drawWorld(ctx, state.layer, state.cars, state.particles, camera, currentTrack().night);
  // Floating drift feedback above the player's car.
  if (state.driftShow > 0 && state.driftRun > 0) {
    ctx.save();
    ctx.translate(player.car.x - camera.x, player.car.y - camera.y - 58);
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9d2e';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 4;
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
    const standings = buildStandings(state.cars);
    drawResults(ctx, standings, state.race, 'YOU');
    // Confetti falls in front of the results panel, around the winner.
    drawParticles(ctx, state.particles, cameraFor(player.car));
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
  if (pressed.has('mute')) toggleMute(state.sound);
}

function handleMenuClicks() {
  const buttons = menuButtons(state);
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
// Positions are set on the track so rivals sit close to the player and
// the frame reads as a race, not a parade.

function stageScene(name) {
  const track = currentTrack();
  if (name === 'howto') {
    state.screen = 'howto';
    window.__shotReady = true;
    return;
  }
  setupCars();
  const player = state.cars.find((c) => c.isPlayer);
  const setPace = (entry, fraction, lateral, kmh) => {
    placeCarOnTrack(entry.car, state.geo, fraction, lateral);
    entry.car.speed = kmh / 0.375;
    entry.car.vx = Math.cos(entry.car.angle) * entry.car.speed;
    entry.car.vy = Math.sin(entry.car.angle) * entry.car.speed;
    entry.book.lap = 2;
    entry.book.checkpoints = [true, true, true];
    entry.book.prevFrac = fraction;
  };
  if (name === 'race') {
    state.screen = 'racing';
    state.race.phase = RACE_PHASES.RACING;
    state.race.raceTime = 62.4;
    state.race.lapStartTime = 4.1;
    state.race.bestLap = 58.3;
    state.race.message = 'LAP 2 — RIVALS ALL AROUND';
    state.race.messageTime = 99;
    setPace(player, 0.578, -6, 184);
    setPace(state.cars[0], 0.592, -30, 188);
    setPace(state.cars[1], 0.564, 26, 181);
    setPace(state.cars[2], 0.600, 8, 190);
    player.book.totalDrift = 640;
    state.boostMeter = 0.7;
    computePositions(state.cars);
  } else if (name === 'drift') {
    state.screen = 'racing';
    state.race.phase = RACE_PHASES.RACING;
    state.race.raceTime = 96.8;
    state.race.lapStartTime = 40.2;
    state.race.bestLap = 58.3;
    state.race.message = 'DRIFT THE HAIRPIN!';
    state.race.messageTime = 99;
    // Hairpin approach on the Coral Bay loop.
    setPace(player, 0.542, 16, 142);
    player.car.drifting = true;
    player.car.driftTime = 0.9;
    player.car.angle += 0.42;
    state.driftRun = 240;
    state.driftShow = 99;
    player.book.totalDrift = 890;
    setPace(state.cars[0], 0.556, -28, 150);
    setPace(state.cars[1], 0.530, 30, 138);
    setPace(state.cars[2], 0.564, 2, 152);
    for (let i = 0; i < 26; i++) {
      puffSmoke(state.particles,
        player.car.x - Math.cos(player.car.angle) * (18 + i * 2.2),
        player.car.y - Math.sin(player.car.angle) * (18 + i * 2.2) + (i % 3 - 1) * 10,
        player.car.angle, 1.2, '#c3ccd4');
    }
    state.particles.forEach((p) => { p.life = Math.random() * 0.4; });
    computePositions(state.cars);
  } else if (name === 'finish') {
    state.screen = 'finished';
    state.race.phase = RACE_PHASES.FINISHED;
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
    // Player wins: reorder finish times so YOU is first.
    const order = [state.cars[3], state.cars[0], state.cars[1], state.cars[2]];
    order.forEach((entry, i) => {
      entry.book.position = i + 1;
      entry.book.finishTime = times[i];
    });
    const p = state.cars[3];
    throwConfetti(state.particles, p.car.x, p.car.y);
    state.particles.forEach((pt) => { pt.life = Math.random() * 0.8; });
  }
  window.__shotReady = true;
}

// --- boot ------------------------------------------------------------------

setupTrack();
setupCars();
attachInput(state.input, canvas, () => startSound(state.sound));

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
    updateCountdown(dt);
  } else if (state.screen === 'racing') {
    if (pressed.has('pause')) { state.screen = 'paused'; updateSound(state.sound, 0, false, false, false); }
    else if (pressed.has('restart')) startRace();
    else if (pressed.has('mute')) toggleMute(state.sound);
    else if (!frozen) updateRacing(dt, elapsed);
  } else if (state.screen === 'paused') {
    if (pressed.has('pause') || pressed.has('confirm')) {
      state.screen = state.prevScreen === 'countdown' ? 'countdown' : 'racing';
      state.prevScreen = 'menu';
    } else if (pressed.has('restart')) startRace();
    else if (pressed.has('mute')) toggleMute(state.sound);
  } else if (state.screen === 'finished') {
    handleFinished(pressed);
    if (!frozen) stepParticles(state.particles, dt);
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
    placeCarOnTrack(p.car, state.geo, fraction, lateral);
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
