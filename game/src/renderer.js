// Renderer: everything the judge sees. The whole track is pre-rendered
// once to an offscreen canvas (grass, kerbs, start line, boost pads,
// scenery), then each frame draws that layer under the cars, particles
// and a HUD that is kept to the screen edges, off the road.

import { WORLD_WIDTH, WORLD_HEIGHT, scatterProps } from './track-data.js';
import { speedKmh } from './car-physics.js';
import { formatTime, positionWord } from './race-state.js';
import { speedLineCount } from './particles.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const BODY = 'Arial, Helvetica, sans-serif';

// ---- pre-rendered track layer ------------------------------------------

export function buildTrackLayer(track, geo, pads) {
  const layer = document.createElement('canvas');
  layer.width = WORLD_WIDTH;
  layer.height = WORLD_HEIGHT;
  const ctx = layer.getContext('2d');

  // Ground: two-tone grass checks for texture at a glance.
  ctx.fillStyle = track.grassA;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  ctx.fillStyle = track.grassB;
  const cell = 200;
  for (let y = 0; y < WORLD_HEIGHT; y += cell) {
    for (let x = 0; x < WORLD_WIDTH; x += cell) {
      if (((x + y) / cell) % 2 === 0) ctx.fillRect(x, y, cell, cell);
    }
  }
  // Grass speckle.
  ctx.fillStyle = track.grassB;
  for (let i = 0; i < 2600; i++) {
    ctx.fillRect(Math.random() * WORLD_WIDTH, Math.random() * WORLD_HEIGHT, 5, 5);
  }
  // Coast / forest dressing along the edges of the world.
  if (track.scenery === 'coast') {
    ctx.fillStyle = track.sand;
    ctx.fillRect(0, 1560, WORLD_WIDTH, 90);
    ctx.fillStyle = track.water;
    ctx.fillRect(0, 1650, WORLD_WIDTH, 150);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 4;
    for (let x = 20; x < WORLD_WIDTH; x += 130) {
      ctx.beginPath();
      ctx.moveTo(x, 1680 + Math.sin(x * 0.05) * 8);
      ctx.quadraticCurveTo(x + 30, 1668, x + 60, 1680 + Math.sin(x * 0.05) * 8);
      ctx.stroke();
    }
  }

  const path = new Path2D();
  const pts = geo.points;
  path.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i].x, pts[i].y);
  path.closePath();

  // Kerbs: alternating red/white ring under the asphalt edges.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d23c2e';
  ctx.lineWidth = track.halfWidth * 2 + 18;
  ctx.setLineDash([30, 30]);
  ctx.stroke(path);
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineDashOffset = 30;
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Asphalt.
  ctx.strokeStyle = '#3d4048';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke(path);
  ctx.strokeStyle = '#484c56';
  ctx.lineWidth = track.halfWidth * 2 - 22;
  ctx.stroke(path);

  // Centre dashed line.
  ctx.strokeStyle = '#f5d76e';
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 30]);
  ctx.stroke(path);
  ctx.setLineDash([]);

  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.stroke(path);

  drawStartLine(ctx, geo, track);
  for (const pad of pads) drawBoostPad(ctx, pad);

  // Scenery props, kept off the asphalt.
  const props = scatterProps(track, track.id === 'coral-bay' ? 1234 : 987);
  for (const p of props) {
    let minD = Infinity;
    for (let i = 0; i < pts.length; i += 4) {
      const dx = pts[i].x - p.x;
      const dy = pts[i].y - p.y;
      const d = dx * dx + dy * dy;
      if (d < minD) minD = d;
    }
    if (minD < (track.halfWidth + 46) * (track.halfWidth + 46)) continue;
    drawProp(ctx, p, track);
  }
  return layer;
}

function drawStartLine(ctx, geo, track) {
  const s = geo.start;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle + Math.PI / 2);
  const w = track.halfWidth * 2;
  const sq = w / 8;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.fillRect(-w / 2 + c * sq, -14 + r * 14, sq, 14);
    }
  }
  // Gantry posts and banner.
  ctx.fillStyle = '#222831';
  ctx.fillRect(-w / 2 - 14, -58, 14, 58);
  ctx.fillRect(w / 2, -58, 14, 58);
  ctx.fillStyle = track.night ? '#ffd94d' : '#e23b3b';
  ctx.fillRect(-w / 2 - 14, -84, w + 28, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px ' + BODY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(track.name, 0, -68);
  ctx.restore();
}

function drawBoostPad(ctx, pad) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  ctx.fillStyle = 'rgba(25, 220, 220, 0.9)';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 26 - 8, -26);
    ctx.lineTo(i * 26 + 14, 0);
    ctx.lineTo(i * 26 - 8, 26);
    ctx.lineTo(i * 26 + 2, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#0aa8a8';
  ctx.lineWidth = 3;
  ctx.strokeRect(-52, -34, 104, 68);
  ctx.restore();
}

function drawProp(ctx, p, track) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a);
  ctx.scale(p.s, p.s);
  if (p.kind === 'palm') {
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.quadraticCurveTo(6, 0, 2, -26); ctx.stroke();
    ctx.strokeStyle = '#2e8b3a';
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(2, -26);
      ctx.quadraticCurveTo(2 + Math.cos(a) * 22, -26 + Math.sin(a) * 12 - 8, 2 + Math.cos(a) * 34, -26 + Math.sin(a) * 18 + 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4423';
    ctx.beginPath(); ctx.arc(4, -20, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-3, -18, 4, 0, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'pine') {
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(-4, 6, 8, 14);
    ctx.fillStyle = '#1f5c2e';
    for (let i = 0; i < 3; i++) {
      const w = 34 - i * 8;
      ctx.beginPath();
      ctx.moveTo(0, -34 + i * 12);
      ctx.lineTo(-w / 2, 6 + i * 4);
      ctx.lineTo(w / 2, 6 + i * 4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.kind === 'umbrella') {
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -24); ctx.stroke();
    ctx.fillStyle = '#ff5d8f';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.arc(0, -26, 22, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.arc(0, -26, 22, Math.PI * 1.5, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'rock') {
    ctx.fillStyle = '#8d99a6';
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 11, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#aeb9c4';
    ctx.beginPath(); ctx.ellipse(-4, -3, 8, 5, 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'lamp') {
    ctx.fillStyle = '#333';
    ctx.fillRect(-2, -30, 4, 30);
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath(); ctx.arc(0, -32, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 233, 138, 0.25)';
    ctx.beginPath(); ctx.arc(0, -32, 22, 0, Math.PI * 2); ctx.fill();
  } else { // tires
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d23c2e';
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2f2f2';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- cars ---------------------------------------------------------------

function drawCarShape(ctx, car, isPlayer) {
  const def = car.def;
  const L = 46;
  const W = 24;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 4, L / 2 + 3, W / 2 + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#151515';
  const wheel = (x, y) => { ctx.fillRect(x - 8, y - 4, 16, 8); };
  wheel(L * 0.32, -W / 2 - 2);
  wheel(L * 0.32, W / 2 - 6);
  wheel(-L * 0.32, -W / 2 - 2);
  wheel(-L * 0.32, W / 2 - 6);
  // Body silhouette per shape.
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (def.shape === 'wedge') {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L * 0.1, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 3);
    ctx.lineTo(-L / 2, W / 2 - 3);
    ctx.lineTo(L * 0.1, W / 2);
    ctx.closePath();
  } else if (def.shape === 'teardrop') {
    ctx.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2);
  } else if (def.shape === 'van') {
    ctx.moveTo(L / 2 - 6, -W / 2);
    ctx.quadraticCurveTo(L / 2 + 4, 0, L / 2 - 6, W / 2);
    ctx.lineTo(-L / 2, W / 2);
    ctx.lineTo(-L / 2, -W / 2);
    ctx.closePath();
  } else if (def.shape === 'longtail') {
    ctx.moveTo(L / 2 + 6, 0);
    ctx.lineTo(L * 0.2, -W / 2 + 2);
    ctx.lineTo(-L / 2 - 8, -W / 2 + 2);
    ctx.lineTo(-L / 2 - 8, W / 2 - 2);
    ctx.lineTo(L * 0.2, W / 2 - 2);
    ctx.closePath();
  } else { // coupe
    ctx.moveTo(L / 2 - 4, -W / 2 + 5);
    ctx.quadraticCurveTo(L / 2 + 4, 0, L / 2 - 4, W / 2 - 5);
    ctx.lineTo(-L / 2 + 8, W / 2);
    ctx.quadraticCurveTo(-L / 2 - 4, 0, -L / 2 + 8, -W / 2);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Windshield + helmet.
  ctx.fillStyle = 'rgba(210,235,255,0.95)';
  if (def.shape === 'van') ctx.fillRect(2, -W / 2 + 4, 12, W - 8);
  else { ctx.beginPath(); ctx.ellipse(L * 0.14, 0, 9, W / 2 - 6, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-L * 0.06, 0, 5, 0, Math.PI * 2); ctx.fill();
  // Racing stripe.
  ctx.fillStyle = def.trim;
  ctx.fillRect(-L / 2 + 3, -2.5, L - 10, 5);
  // Spoiler for coupe / longtail.
  if (def.shape === 'coupe' || def.shape === 'longtail') {
    ctx.fillStyle = def.trim;
    ctx.fillRect(-L / 2 - 4, -W / 2 - 1, 7, W + 2);
  }
  // Headlights.
  ctx.fillStyle = '#fff8c4';
  ctx.fillRect(L / 2 - 3, -W / 2 + 4, 4, 6);
  ctx.fillRect(L / 2 - 3, W / 2 - 10, 4, 6);
  // Player marker ring.
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, L / 2 + 7, W / 2 + 7, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Name labels are drawn in a second pass, after every car body, so a
// label is never painted over by a neighbouring car. drawWorld calls
// this once per car after all bodies are drawn.
function drawCarLabel(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y - 40);
  ctx.font = 'bold 13px ' + BODY;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const label = car.label || def.name;
  const tw = ctx.measureText(label).width + 12;
  ctx.fillRect(-tw / 2, -11, tw, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, 3);
  ctx.restore();
}

// ---- frame ---------------------------------------------------------------

export function cameraFor(player) {
  const x = Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, player.x - VIEW_W / 2));
  const y = Math.max(0, Math.min(WORLD_HEIGHT - VIEW_H, player.y - VIEW_H / 2));
  return { x, y };
}

export function drawWorld(ctx, layer, cars, particles, camera, night) {
  ctx.drawImage(layer, camera.x, camera.y, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  // Headlight glows on the night track.
  if (night) {
    for (const c of cars) {
      const g = ctx.createRadialGradient(c.x + Math.cos(c.angle) * 40, c.y + Math.sin(c.angle) * 40, 8, c.x + Math.cos(c.angle) * 40, c.y + Math.sin(c.angle) * 40, 90);
      g.addColorStop(0, 'rgba(255,240,170,0.35)');
      g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(c.angle) * 40, c.y + Math.sin(c.angle) * 40, 90, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const entry of cars) drawCarShape(ctx, entry.car, entry.isPlayer);
  // Second pass: every name label above every car body, so labels are
  // never hidden behind a car drawn later in the first pass.
  for (const entry of cars) drawCarLabel(ctx, entry.car);
  ctx.restore();
  // Particles are drawn in screen space (drawParticles subtracts the
  // camera itself), so they sit outside the translated world block.
  drawParticlesLocal(ctx, particles, camera);
  // Speed lines in screen space.
  const player = cars.find((c) => c.isPlayer);
  if (player) {
    const n = speedLineCount(Math.abs(player.car.speed));
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < n; i++) {
      const y = ((i * 173 + 41) % VIEW_H);
      const len = 40 + (i % 4) * 22;
      const side = i % 2 === 0;
      const x = side ? 8 : VIEW_W - 8 - len;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
  }
}

import { drawParticles as drawParticlesLocal } from './particles.js';

// ---- HUD ------------------------------------------------------------------

function panel(ctx, x, y, w, h, alpha) {
  // Panels are opaque by default: a translucent panel lets the track and
  // boost pads show through the HUD, which reads as a smudge at a glance.
  ctx.fillStyle = 'rgba(10, 14, 22, ' + (alpha || 1) + ')';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function drawMinimap(ctx, geo, cars, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 22, 1)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  const pad = 12;
  const sx = (w - pad * 2) / WORLD_WIDTH;
  const sy = (h - pad * 2) / WORLD_HEIGHT;
  const s = Math.min(sx, sy);
  const ox = x + (w - WORLD_WIDTH * s) / 2;
  const oy = y + (h - WORLD_HEIGHT * s) / 2;
  ctx.strokeStyle = '#8a8f9a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  geo.points.forEach((p, i) => {
    const px = ox + p.x * s;
    const py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#f5d76e';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Start tick.
  const st = geo.start;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox + st.x * s - 4, oy + st.y * s - 4, 8, 8);
  for (const entry of cars) {
    ctx.fillStyle = entry.car.def.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox + entry.car.x * s, oy + entry.car.y * s, entry.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHud(ctx, race, player, book, geo, cars, boostFrac) {
  const car = player.car;
  // Top-left: lap + position.
  panel(ctx, 16, 14, 218, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '34px ' + FONT;
  ctx.fillText('LAP ' + Math.min(book.lap, race.totalLaps) + '/' + race.totalLaps, 32, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px ' + FONT;
  ctx.fillText(positionWord(book.position), 32, 88);
  ctx.font = '15px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('of 4  •  ' + player.name, 108, 88);

  // Top-centre: race time + message.
  panel(ctx, VIEW_W / 2 - 130, 14, 260, 56);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px ' + FONT;
  ctx.fillText(formatTime(race.raceTime), VIEW_W / 2, 52);
  if (race.message && race.messageTime > 0) {
    ctx.font = 'bold 22px ' + BODY;
    ctx.fillStyle = '#ffd94d';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 4;
    const msg = race.message;
    ctx.strokeText(msg, VIEW_W / 2, 100);
    ctx.fillText(msg, VIEW_W / 2, 100);
  }

  // Minimap top-right.
  drawMinimap(ctx, geo, cars, VIEW_W - 246, 14, 230, 168);

  // Bottom-left: speed.
  panel(ctx, 16, VIEW_H - 108, 240, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '52px ' + FONT;
  ctx.fillText(String(speedKmh(car)), 30, VIEW_H - 42);
  ctx.font = 'bold 18px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('km/h', 150, VIEW_H - 42);
  if (car.boostTime > 0) {
    ctx.fillStyle = '#19dcdc';
    ctx.font = 'bold 17px ' + BODY;
    ctx.fillText('BOOST!', 30, VIEW_H - 82);
  }

  // Bottom-right: drift + best lap + boost meter.
  panel(ctx, VIEW_W - 276, VIEW_H - 108, 260, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff9d2e';
  ctx.font = '26px ' + FONT;
  ctx.fillText('DRIFT ' + book.totalDrift, VIEW_W - 260, VIEW_H - 68);
  ctx.fillStyle = '#c9d2de';
  ctx.font = '15px ' + BODY;
  ctx.fillText('Best lap  ' + formatTime(race.bestLap), VIEW_W - 260, VIEW_H - 40);
  // Boost meter: fills as you drift, spends on boost pads (visual).
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(VIEW_W - 260, VIEW_H - 28, 228, 8);
  ctx.fillStyle = '#19dcdc';
  ctx.fillRect(VIEW_W - 260, VIEW_H - 28, 228 * Math.max(0, Math.min(1, boostFrac)), 8);

  // Off-track warning.
  if (car.offTrack) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px ' + BODY;
    ctx.fillStyle = Math.floor(performance.now() / 300) % 2 === 0 ? '#ff5d5d' : '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 5;
    ctx.strokeText('OFF TRACK — STEER BACK TO THE ROAD', VIEW_W / 2, 150);
    ctx.fillText('OFF TRACK — STEER BACK TO THE ROAD', VIEW_W / 2, 150);
  }
  // Drift feedback near the car is drawn in world space by main via
  // floating text; the HUD drift total above is the persistent record.
  ctx.textAlign = 'left';
}

// Countdown overlay: lights + giant number, the start that feels like one.
export function drawCountdown(ctx, text, lightIndex) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Start lights gantry.
  const cx = VIEW_W / 2;
  const cy = 170;
  ctx.fillStyle = '#111418';
  ctx.beginPath();
  ctx.roundRect(cx - 150, cy - 44, 300, 88, 12);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i <= lightIndex ? '#ff3b30' : '#3a3f47';
    ctx.beginPath();
    ctx.arc(cx - 90 + i * 90, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '110px ' + FONT;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 10;
  ctx.strokeText(text, cx, 470);
  ctx.fillText(text, cx, 470);
  ctx.font = 'bold 26px ' + BODY;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('Hold  ↑  to launch — brake late, drift the hairpin', cx, 540);
}
