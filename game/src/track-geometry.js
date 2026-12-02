// Track geometry: turns control points into a smooth sampled centreline
// and answers the questions racing needs — where am I on the lap, how
// sharp is the corner ahead, and how far am I from the racing line.

import { WORLD_WIDTH, WORLD_HEIGHT } from './track-data.js';

const SAMPLES_PER_SEGMENT = 30;

// Catmull-Rom through the control points, closed loop, uniform samples.
export function sampleCentreline(points) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let t = 0; t < SAMPLES_PER_SEGMENT; t++) {
      const u = t / SAMPLES_PER_SEGMENT;
      const u2 = u * u;
      const u3 = u2 * u;
      out.push({
        x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
        y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
      });
    }
  }
  return out;
}

// Build everything the race needs from a track definition: sampled points
// with tangents, cumulative distance, curvature and the start heading.
export function buildTrackGeometry(track) {
  const pts = sampleCentreline(track.controlPoints);
  const count = pts.length;
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    pts[i].dist = total;
    pts[i].seg = d;
    total += d;
    pts[i].tx = dx / (d || 1);
    pts[i].ty = dy / (d || 1);
    pts[i].angle = Math.atan2(dy, dx);
  }
  // Curvature from the change in heading over a short window each way.
  for (let i = 0; i < count; i++) {
    const before = pts[(i - 6 + count) % count];
    const after = pts[(i + 6) % count];
    let da = after.angle - before.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const span = (before.seg + after.seg) * 6 + 1;
    pts[i].curv = Math.abs(da) / span;
    pts[i].turn = da;
  }
  return { points: pts, count, totalLength: total, start: pts[0] };
}

// Nearest centreline sample to (x, y). The hint index from last frame
// keeps the search local; a full sweep is the fallback on the first call.
export function nearestSample(geo, x, y, hint) {
  const { points, count } = geo;
  let best = hint ?? 0;
  let bestD = Infinity;
  const window = hint === undefined ? count : 40;
  const start = hint === undefined ? 0 : (hint - window + count) % count;
  for (let k = 0; k < window; k++) {
    const i = (start + k) % count;
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // Refine with the two neighbours for a smoother lateral distance.
  const p = points[best];
  const nx = -(p.ty);
  const ny = p.tx;
  const lateral = (x - p.x) * nx + (y - p.y) * ny;
  const along = (x - p.x) * p.tx + (y - p.y) * p.ty;
  return { index: best, dist: Math.sqrt(bestD), lateral, along, point: p };
}

// Fraction of the lap covered by a sample index.
export function lapFraction(geo, index) {
  return geo.points[index].dist / geo.totalLength;
}

// Point on the centreline a given distance ahead of an index, with the
// lateral offset applied (positive = left of travel direction).
export function pointAhead(geo, index, aheadDist, lateralOffset) {
  const target = (geo.points[index].dist + aheadDist) % geo.totalLength;
  // Binary search the distance table for the target distance.
  let lo = 0;
  let hi = geo.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (geo.points[mid].dist < target) lo = mid + 1; else hi = mid;
  }
  const p = geo.points[lo % geo.count];
  return { x: p.x - p.ty * lateralOffset, y: p.y + p.tx * lateralOffset, point: p, index: lo % geo.count };
}

// Worst (largest) curvature in the stretch ahead — the corner the driver
// must brake for. Returns 0 on a straight.
export function maxCurvatureAhead(geo, index, aheadFrom, aheadTo) {
  const from = geo.points[index].dist + aheadFrom;
  const to = geo.points[index].dist + aheadTo;
  let worst = 0;
  for (let d = from; d <= to; d += 18) {
    const frac = ((d % geo.totalLength) + geo.totalLength) % geo.totalLength;
    let lo = 0;
    let hi = geo.count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (geo.points[mid].dist < frac) lo = mid + 1; else hi = mid;
    }
    worst = Math.max(worst, geo.points[lo % geo.count].curv);
  }
  return worst;
}

// World bounds the camera clamps to, with a margin of scenery outside.
export function worldBounds() {
  return { w: WORLD_WIDTH, h: WORLD_HEIGHT };
}
