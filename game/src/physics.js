// Car physics: one arcade model shared by the player and the rivals.
//
// A car keeps a heading and a velocity vector. Steering turns the
// heading; grip pulls the velocity toward the heading. Drifting drops
// the grip, so the tail hangs out — that slide is where the drift score
// comes from. Grass and sand drag the car down, and a soft outer barrier
// scrapes speed off instead of ending the race.

import { nearestSample } from './geometry.js';

export function makeCar(def, x, y, angle) {
  return {
    def, x, y, angle,
    vx: 0, vy: 0, speed: 0,
    drifting: false, driftTime: 0, driftScore: 0,
    offTrack: false, scraping: false,
    boostTime: 0, boostCooldown: 0,
    sampleIndex: 0, lateral: 0, progress: 0, lastRaw: undefined,
    spin: 0, label: '', wobblePhase: 0,
  };
}

// Signed smallest difference between two headings.
export function headingDelta(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Windowed nearest-sample search, local to this module so physics never
// imports the renderer: it searches around the car's last known sample.
function nearestLocal(geo, car) {
  const { points, count } = geo;
  let best = car.sampleIndex;
  let bestD = Infinity;
  for (let k = -30; k <= 30; k++) {
    const i = (car.sampleIndex + k + count) % count;
    const dx = points[i].x - car.x;
    const dy = points[i].y - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const p = points[best];
  const lateral = (car.x - p.x) * (-p.ty) + (car.y - p.y) * p.tx;
  const along = (car.x - p.x) * p.tx + (car.y - p.y) * p.ty;
  return { index: best, lateral, along, point: p };
}

// Advance one car one step. `drive` carries throttle/brake/steer in
// [-1, 1] plus a drift flag. Returns events the race layer reacts to.
export function stepCar(car, drive, dt, geo, halfWidth) {
  const events = { leftTrack: false, scraped: false, driftPoints: 0 };
  const def = car.def;

  // Longitudinal: throttle, brake, drag, boost.
  const boost = car.boostTime > 0 ? 1.35 : 1;
  const top = def.topSpeed * boost * (car.offTrack ? 0.52 : 1);
  if (drive.throttle > 0) car.speed += def.accel * (car.offTrack ? 0.45 : 1) * drive.throttle * dt;
  if (drive.brake > 0) {
    if (car.speed > 8) car.speed -= 640 * drive.brake * dt;
    else car.speed -= 150 * drive.brake * dt; // reverse, capped below
  }
  const drag = car.offTrack ? 1.9 : 0.55;
  car.speed -= car.speed * drag * dt * 0.35;
  if (drive.throttle <= 0 && drive.brake <= 0) {
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 90 * dt);
  }
  car.speed = Math.max(-140, Math.min(top, car.speed));
  if (car.boostTime > 0) car.boostTime -= dt;
  if (car.boostCooldown > 0) car.boostCooldown -= dt;

  // Steering: authority grows with speed, and rises while drifting.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const authority = def.steer * (0.55 + 0.45 * speedFactor) * (car.drifting ? 1.35 : 1);
  const steerInput = drive.steer * (car.speed < 0 ? -1 : 1);
  car.angle += steerInput * authority * dt * Math.min(1, Math.abs(car.speed) / 90 + 0.25);

  // Drift: entering needs speed and steering; releasing a long drift
  // pays out a small burst of speed.
  const wantDrift = drive.drift && Math.abs(car.speed) > 160 && Math.abs(drive.steer) > 0.35;
  if (wantDrift && !car.drifting) { car.drifting = true; car.driftTime = 0; }
  if (!wantDrift && car.drifting) {
    if (car.driftTime > 0.7) car.speed = Math.min(car.speed + 55, def.topSpeed * 1.08);
    car.drifting = false;
  }
  if (car.drifting) {
    car.driftTime += dt;
    const gained = Math.round(26 * dt * (0.6 + Math.abs(drive.steer)));
    car.driftScore += gained;
    events.driftPoints += gained;
  }

  // Velocity follows the heading, with grip.
  const grip = (car.drifting ? def.grip * 0.38 : def.grip) * (car.offTrack ? 0.6 : 1);
  const wantVx = Math.cos(car.angle) * car.speed;
  const wantVy = Math.sin(car.angle) * car.speed;
  const k = Math.min(1, grip * dt);
  car.vx += (wantVx - car.vx) * k;
  car.vy += (wantVy - car.vy) * k;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.spin = headingDelta(Math.atan2(car.vy, car.vx), car.angle);

  // Track position, off-track drag, soft barrier.
  if (geo) {
    const near = nearestLocal(geo, car);
    car.sampleIndex = near.index;
    car.lateral = near.lateral;
    const wasOff = car.offTrack;
    car.offTrack = Math.abs(near.lateral) > halfWidth + 6;
    if (car.offTrack && !wasOff) events.leftTrack = true;
    const beyond = Math.abs(near.lateral) - (halfWidth + 78);
    car.scraping = false;
    if (beyond > 0) {
      const p = geo.points[near.index];
      const side = Math.sign(near.lateral) || 1;
      const nudge = Math.min(beyond, 340 * dt);
      car.x += p.ty * side * nudge;
      car.y += -p.tx * side * nudge;
      car.speed *= (1 - 1.6 * dt);
      car.scraping = true;
      events.scraped = true;
    }
    // Unwrapped progress along the centreline; teleport-sized jumps are
    // ignored so a reset can never cheat a lap.
    const raw = near.point.dist + Math.max(-30, Math.min(30, near.along));
    if (car.lastRaw === undefined) car.lastRaw = raw;
    let delta = raw - car.lastRaw;
    if (delta > geo.totalLength / 2) delta -= geo.totalLength;
    if (delta < -geo.totalLength / 2) delta += geo.totalLength;
    if (Math.abs(delta) < 220) car.progress += delta;
    car.lastRaw = raw;
  }
  return events;
}

// Place a car exactly on the track at a lap fraction, facing along it.
export function placeOnTrack(car, geo, fraction, lateralOffset) {
  const target = (((fraction % 1) + 1) % 1) * geo.totalLength;
  let lo = 0;
  let hi = geo.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (geo.points[mid].dist < target) lo = mid + 1; else hi = mid;
  }
  const p = geo.points[lo % geo.count];
  car.x = p.x - p.ty * lateralOffset;
  car.y = p.y + p.tx * lateralOffset;
  car.angle = p.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.sampleIndex = lo % geo.count;
  car.lateral = lateralOffset;
  car.progress = p.dist;
  car.lastRaw = p.dist;
}

// True speed in km/h for the readout: world pixels map to a plausible
// road speed, so 500 px/s reads as a fast 187 km/h.
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.375);
}

// Re-exported for the race layer's convenience: the shared nearest
// search, used when a module needs the full sample record.
export { nearestSample };
