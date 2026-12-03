// Track geometry: control points become a smooth sampled centreline,
// and the race asks it where a car is on the lap, how sharp the corner
// ahead is, and where a point a given distance ahead sits.

import { WORLD_W, WORLD_H } from './tracks.js';

const PER_SEGMENT = 30;

// Closed-loop Catmull-Rom through the control points, uniform samples.
export function sampleCentreline(points) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let t = 0; t < PER_SEGMENT; t++) {
      const u = t / PER_SEGMENT;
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

// Build the sampled centreline with tangents, cumulative distance,
// curvature and the start point, from one track definition.
export function buildGeometry(track) {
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
// keeps the search local; without one the whole loop is swept.
export function nearestSample(geo, x, y, hint) {
  const { points, count } = geo;
  let best = hint ?? 0;
  let bestD = Infinity;
  const window = hint === undefined ? count : 44;
  const start = hint === undefined ? 0 : (hint - window + count) % count;
  for (let k = 0; k < window; k++) {
    const i = (start + k) % count;
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const p = points[best];
  const lateral = (x - p.x) * (-p.ty) + (y - p.y) * p.tx;
  const along = (x - p.x) * p.tx + (y - p.y) * p.ty;
  return { index: best, dist: Math.sqrt(bestD), lateral, along, point: p };
}

// Lap fraction (0..1) covered by a sample index.
export function lapFraction(geo, index) {
  return geo.points[index].dist / geo.totalLength;
}

// Centreline point a given distance ahead of an index, with a lateral
// offset applied (positive = left of the travel direction).
export function pointAhead(geo, index, aheadDist, lateralOffset) {
  const target = (((geo.points[index].dist + aheadDist) % geo.totalLength) + geo.totalLength) % geo.totalLength;
  let lo = 0;
  let hi = geo.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (geo.points[mid].dist < target) lo = mid + 1; else hi = mid;
  }
  const p = geo.points[lo % geo.count];
  return { x: p.x - p.ty * lateralOffset, y: p.y + p.tx * lateralOffset, point: p, index: lo % geo.count };
}

// Centreline point at an exact lap fraction, for painted corner names.
export function pointAtFraction(geo, fraction) {
  const target = ((fraction % 1) + 1) % 1 * geo.totalLength;
  let lo = 0;
  let hi = geo.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (geo.points[mid].dist < target) lo = mid + 1; else hi = mid;
  }
  return geo.points[lo % geo.count];
}

// Worst (largest) curvature in the stretch ahead — the corner the driver
// must brake for. Returns 0 on a straight.
export function worstCurvatureAhead(geo, index, aheadFrom, aheadTo) {
  let worst = 0;
  for (let d = aheadFrom; d <= aheadTo; d += 18) {
    const frac = (((geo.points[index].dist + d) % geo.totalLength) + geo.totalLength) % geo.totalLength;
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

export function worldSize() {
  return { w: WORLD_W, h: WORLD_H };
}
