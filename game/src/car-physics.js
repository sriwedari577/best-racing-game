// Car physics: one arcade model shared by the player and the rivals.
//
// The car keeps a heading and a velocity vector. Steering turns the
// heading; grip pulls the velocity toward the heading. Low grip while
// drifting lets the tail hang out, which is where the slide — and the
// drift score — comes from. Grass and sand drag the car down, and a soft
// outer barrier scrapes speed off instead of stopping the race dead.

export function makeCar(def, x, y, angle) {
  return {
    def,
    x, y,
    angle,
    vx: 0, vy: 0,
    speed: 0,
    drifting: false,
    driftTime: 0,
    driftScore: 0,
    offTrack: false,
    scraping: false,
    boostTime: 0,
    boostCooldown: 0,
    sampleIndex: 0,
    lateral: 0,
    progress: 0,
    spin: 0,
  };
}

// Signed smallest difference between two headings.
export function angleDelta(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Advance one car one step. `drive` carries throttle/brake/steer in
// [-1, 1] plus a drift flag. Returns events the race layer may react to:
// off-track state, scraping, boost pickups and drift scoring.
export function stepCar(car, drive, dt, geo, halfWidth) {
  const events = { leftTrack: false, scraped: false, boostPad: false, driftPoints: 0 };
  const def = car.def;

  // --- longitudinal: throttle, brake, drag, boost -----------------------
  const boost = car.boostTime > 0 ? 1.35 : 1;
  const top = def.topSpeed * boost * (car.offTrack ? 0.52 : 1);
  const accel = def.accel * (car.offTrack ? 0.45 : 1) * (drive.throttle > 0 ? drive.throttle : 0);
  if (drive.throttle > 0) car.speed += accel * dt;
  if (drive.brake > 0) {
    if (car.speed > 8) car.speed -= 640 * drive.brake * dt;
    else car.speed -= 150 * drive.brake * dt; // reverse, capped below
  }
  // Drag and rolling resistance pull toward the top speed, never past it.
  const drag = car.offTrack ? 1.9 : 0.55;
  car.speed -= car.speed * drag * dt * 0.35;
  if (drive.throttle <= 0 && drive.brake <= 0) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 90 * dt);
  car.speed = Math.max(-140, Math.min(top, car.speed));
  if (car.boostTime > 0) car.boostTime -= dt;
  if (car.boostCooldown > 0) car.boostCooldown -= dt;

  // --- steering ---------------------------------------------------------
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const steerAuthority = def.steer * (0.55 + 0.45 * speedFactor) * (car.drifting ? 1.35 : 1);
  const steerInput = drive.steer * (car.speed < 0 ? -1 : 1);
  car.angle += steerInput * steerAuthority * dt * Math.min(1, Math.abs(car.speed) / 90 + 0.25);

  // --- drift ------------------------------------------------------------
  const wantDrift = drive.drift && Math.abs(car.speed) > 160 && Math.abs(drive.steer) > 0.35;
  if (wantDrift && !car.drifting) { car.drifting = true; car.driftTime = 0; }
  if (!wantDrift && car.drifting) {
    // Releasing a long drift pays out a small burst of speed.
    if (car.driftTime > 0.7) car.speed = Math.min(car.speed + 55, def.topSpeed * 1.08);
    car.drifting = false;
  }
  if (car.drifting) {
    car.driftTime += dt;
    const gained = Math.round(26 * dt * (0.6 + Math.abs(drive.steer)));
    car.driftScore += gained;
    events.driftPoints += gained;
  }

  // --- velocity follows heading, with grip ------------------------------
  const grip = (car.drifting ? def.grip * 0.38 : def.grip) * (car.offTrack ? 0.6 : 1);
  const wantVx = Math.cos(car.angle) * car.speed;
  const wantVy = Math.sin(car.angle) * car.speed;
  const k = Math.min(1, grip * dt);
  car.vx += (wantVx - car.vx) * k;
  car.vy += (wantVy - car.vy) * k;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.spin = angleDelta(Math.atan2(car.vy, car.vx), car.angle);

  // --- track position, off-track drag, soft barrier ----------------------
  if (geo) {
    const near = nearestSampleLocal(geo, car);
    car.sampleIndex = near.index;
    car.lateral = near.lateral;
    const wasOff = car.offTrack;
    car.offTrack = Math.abs(near.lateral) > halfWidth + 6;
    if (car.offTrack && !wasOff) events.leftTrack = true;
    const beyond = Math.abs(near.lateral) - (halfWidth + 78);
    car.scraping = false;
    if (beyond > 0) {
      // Soft barrier: nudge back toward the centreline and bleed speed.
      const p = geo.points[near.index];
      const side = Math.sign(near.lateral) || 1;
      const nudge = Math.min(beyond, 260 * dt);
      car.x += p.ty * side * nudge;
      car.y += -p.tx * side * nudge;
      car.speed *= (1 - 1.6 * dt);
      car.scraping = true;
      events.scraped = true;
    }
    // Progress is the unwrapped distance along the centreline.
    const raw = near.point.dist + Math.max(-30, Math.min(30, near.along));
    if (car.lastRaw === undefined) car.lastRaw = raw;
    let delta = raw - car.lastRaw;
    if (delta > geo.totalLength / 2) delta -= geo.totalLength;
    if (delta < -geo.totalLength / 2) delta += geo.totalLength;
    // Ignore teleport-sized jumps (resets) so laps cannot be cheated.
    if (Math.abs(delta) < 220) car.progress += delta;
    car.lastRaw = raw;
  }
  return events;
}

// Local copy of the nearest-sample search so physics never imports the
// renderer: windowed around the car's last known sample.
function nearestSampleLocal(geo, car) {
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

// Place a car exactly on the track at a lap fraction, facing along it.
export function placeCarOnTrack(car, geo, fraction, lateralOffset) {
  const target = fraction * geo.totalLength;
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
  car.vx = Math.cos(p.angle) * 0;
  car.vy = Math.sin(p.angle) * 0;
  car.speed = 0;
  car.sampleIndex = lo % geo.count;
  car.lateral = lateralOffset;
  car.progress = p.dist;
  car.lastRaw = p.dist;
}

// True speed in km/h for the readout: world pixels map to a plausible
// road speed so 500 px/s reads as a fast 187 km/h.
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.375);
}
