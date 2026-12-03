// Rival AI: each rival steers for a point ahead on the racing line and
// brakes for corners the way a driver would — early for a hairpin, late
// for a kink. A gentle rubber band keeps the field close: a rival far
// behind the player finds a little extra pace, one far ahead eases off.

import { headingDelta } from './physics.js';
import { worstCurvatureAhead, pointAhead } from './geometry.js';

// A safe cornering speed from curvature: sharper corner, slower entry.
// Tuned so rivals visibly brake for the hairpin.
function cornerSpeed(curv) {
  if (curv <= 0.0004) return 560;
  return Math.max(170, Math.min(540, Math.sqrt(95 / curv)));
}

export function driveRival(rival, player, geo, dt, time) {
  const def = rival.def;
  const lookAhead = 60 + Math.abs(rival.speed) * 0.55;
  const target = pointAhead(geo, rival.sampleIndex, lookAhead, def.offset);

  // A slow sinusoidal wobble per rival keeps their lines organic and
  // stops the three of them stacking into one train.
  const wobble = Math.sin(time * 0.7 + rival.wobblePhase) * 10;
  const tx = target.x - rival.x + (-target.point.ty) * wobble * 0.1;
  const ty = target.y - rival.y + (target.point.tx) * wobble * 0.1;
  const wantAngle = Math.atan2(ty, tx);
  const turn = headingDelta(rival.angle, wantAngle);
  const steer = Math.max(-1, Math.min(1, turn * 2.4));

  // Brake early: look at the worst corner in the braking zone ahead.
  const worst = worstCurvatureAhead(geo, rival.sampleIndex, 90, 320);
  let targetSpeed = cornerSpeed(worst) * def.aggression;

  // Rubber band: within +/-8%, scaled by how far ahead/behind the
  // player the rival is in unwrapped track progress.
  const gap = player.progress - rival.progress;
  const band = Math.max(-0.08, Math.min(0.08, gap / 2600));
  targetSpeed *= (1 + band);

  const throttle = rival.speed < targetSpeed ? 1 : 0;
  const brake = rival.speed > targetSpeed + 45 ? 1 : 0;
  // Rivals drift through the fastest sweepers, never through hairpins.
  const drift = worst > 0.0004 && worst < 0.0022 && Math.abs(steer) > 0.5 && rival.speed > 260;
  return { throttle, brake, steer, drift };
}

// Starting grid: staggered pairs just behind the start line, the player
// at the back so the opening corners are a fight through the field.
// The rows sit a full car length apart along the track and wide across
// it, so no name pill lands on a neighbouring car and the four cars
// read as four at the start instead of one pile.
export function gridSlots() {
  return [
    { fraction: -0.001, lateral: -42 },
    { fraction: -0.001, lateral: 42 },
    { fraction: -0.023, lateral: -42 },
    { fraction: -0.023, lateral: 42 },
  ];
}
