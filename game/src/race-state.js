// Race state: laps, checkpoints, positions, timing, boost pads and the
// results table. A lap only counts after the car has passed all three
// quarter checkpoints, so cutting a corner can never steal a lap.

import { lapFraction } from './track-geometry.js';

export const RACE_PHASES = {
  MENU: 'menu',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISHED: 'finished',
};

export function makeRace(trackDef, totalLaps) {
  return {
    track: trackDef,
    totalLaps,
    phase: RACE_PHASES.MENU,
    countdown: 0,
    countdownShown: '',
    raceTime: 0,
    lapStartTime: 0,
    bestLap: null,
    lastLap: null,
    message: '',
    messageTime: 0,
    finishOrder: [],
    finishTimes: new Map(),
  };
}

// Per-car race bookkeeping, reset at the start of every race.
export function makeRacerBook() {
  return {
    lap: 1,
    checkpoints: [false, false, false],
    lapTimes: [],
    finished: false,
    finishTime: null,
    position: 4,
    totalDrift: 0,
  };
}

// Checkpoint fractions of a lap. Crossing the start line only counts
// when every checkpoint flag is set.
const CHECKPOINTS = [0.25, 0.5, 0.75];

export function updateRacerProgress(race, book, car, geo, onLap, onFinish) {
  const frac = lapFraction(geo, car.sampleIndex);
  CHECKPOINTS.forEach((c, i) => {
    if (!book.checkpoints[i] && frac > c && frac < c + 0.22) book.checkpoints[i] = true;
  });
  // Start-line crossing: lap fraction wraps from high to low while the
  // car is actually moving forward (progress still increasing).
  if (book.prevFrac !== undefined && book.prevFrac > 0.9 && frac < 0.1) {
    const all = book.checkpoints.every(Boolean);
    if (all) {
      const lapTime = race.raceTime - race.lapStartTime;
      race.lapStartTime = race.raceTime;
      book.lapTimes.push(lapTime);
      race.lastLap = lapTime;
      if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
      book.lap += 1;
      book.checkpoints = [false, false, false];
      if (book.lap > race.totalLaps) {
        book.finished = true;
        book.finishTime = race.raceTime;
        onFinish && onFinish();
      } else {
        onLap && onLap(book.lap, lapTime);
      }
    }
  }
  book.prevFrac = frac;
}

// Positions from (lap, unwrapped progress): most laps first, then the
// car furthest along its current lap. Finished cars keep their order.
export function computePositions(cars) {
  const order = [...cars].sort((a, b) => {
    const fa = a.book.finished ? -1 : 0;
    const fb = b.book.finished ? -1 : 0;
    if (fa !== fb) return fa - fb;
    if (a.book.finished && b.book.finished) return (a.book.finishTime || 0) - (b.book.finishTime || 0);
    if (a.book.lap !== b.book.lap) return b.book.lap - a.book.lap;
    return b.car.progress - a.car.progress;
  });
  order.forEach((entry, i) => { entry.book.position = i + 1; });
  return order;
}

// Boost pads sit at fixed points on the track. A pad fires once when a
// car comes within its trigger radius, and re-arms only after the car
// has driven well clear — so stopping on a pad cannot farm it, and a
// car arriving at a pad always gets its boost.
export function checkBoostPads(car, padPoints, padStates) {
  for (let i = 0; i < padPoints.length; i++) {
    const pad = padPoints[i];
    const d = Math.hypot(car.x - pad.x, car.y - pad.y);
    if (d < 46 && !padStates[i]) {
      padStates[i] = true;
      return i;
    }
    if (d > 60) padStates[i] = false;
  }
  return -1;
}

// Pad world positions for the renderer, from lap fractions.
export function boostPadPositions(geo, trackDef) {
  return trackDef.boostFractions.map((f) => {
    const target = f * geo.totalLength;
    let lo = 0;
    let hi = geo.count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (geo.points[mid].dist < target) lo = mid + 1; else hi = mid;
    }
    return geo.points[lo % geo.count];
  });
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}

export function positionWord(position) {
  return ['1st', '2nd', '3rd', '4th'][position - 1] || (position + 'th');
}

// Final standings rows for the results screen.
export function buildStandings(entries) {
  return [...entries]
    .sort((a, b) => (a.book.position || 99) - (b.book.position || 99))
    .map((e) => ({
      name: e.name,
      color: e.car.def.color,
      position: e.book.position,
      time: e.book.finishTime,
      bestLap: e.book.lapTimes.length ? Math.min(...e.book.lapTimes) : null,
      drift: e.book.totalDrift,
      isPlayer: !!e.isPlayer,
    }));
}
