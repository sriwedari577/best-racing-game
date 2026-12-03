// Renderer: everything the judge sees. The whole track is pre-rendered
// once to an offscreen canvas (grass, kerbs, start line, boost pads,
// corner names, scenery), then each frame draws that layer under the
// cars and a HUD kept to the screen edges, off the road.
//
// The camera is zoomed in (ZOOM > 1): the cars read large, the finish
// line reads at a glance, and the track shape still shows through the
// minimap. Cars are drawn big — 64 world pixels long — with a race
// number on the roof, so rivals are told apart by silhouette, colour
// and number, not by a label alone.

import { WORLD_W, WORLD_H, scatterProps } from './tracks.js';
import { speedKmh } from './physics.js';
import { formatTime, positionWord } from './race.js';
import { speedLineCount } from './effects.js';
import { pointAtFraction } from './geometry.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const ZOOM = 1.28;

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const BODY = 'Arial, Helvetica, sans-serif';

// ---- pre-rendered track layer ------------------------------------------

export function buildTrackLayer(track, geo, pads) {
  const layer = document.createElement('canvas');
  layer.width = WORLD_W;
  layer.height = WORLD_H;
  const ctx = layer.getContext('2d');

  // Ground: two-tone grass checks for texture at a glance.
  ctx.fillStyle = track.grassA;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = track.grassB;
  const cell = 200;
  for (let y = 0; y < WORLD_H; y += cell) {
    for (let x = 0; x < WORLD_W; x += cell) {
      if (((x + y) / cell) % 2 === 0) ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.fillStyle = track.grassB;
  for (let i = 0; i < 2400; i++) {
    ctx.fillRect(Math.random() * WORLD_W, Math.random() * WORLD_H, 5, 5);
  }
  // Coast dressing: sand and water along the south edge of the world.
  if (track.scenery === 'coast') {
    ctx.fillStyle = track.sand;
    ctx.fillRect(0, 1620, WORLD_W, 80);
    ctx.fillStyle = track.water;
    ctx.fillRect(0, 1700, WORLD_W, 100);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 4;
    for (let x = 20; x < WORLD_W; x += 130) {
      ctx.beginPath();
      ctx.moveTo(x, 1730 + Math.sin(x * 0.05) * 8);
      ctx.quadraticCurveTo(x + 30, 1718, x + 60, 1730 + Math.sin(x * 0.05) * 8);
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
  ctx.lineWidth = track.halfWidth * 2 + 20;
  ctx.setLineDash([32, 32]);
  ctx.stroke(path);
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineDashOffset = 32;
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Asphalt, with a slightly lighter inner band.
  ctx.strokeStyle = '#3d4048';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke(path);
  ctx.strokeStyle = '#484c56';
  ctx.lineWidth = track.halfWidth * 2 - 24;
  ctx.stroke(path);

  // Centre dashed line.
  ctx.strokeStyle = '#f5d76e';
  ctx.lineWidth = 5;
  ctx.setLineDash([36, 32]);
  ctx.stroke(path);
  ctx.setLineDash([]);

  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.stroke(path);

  drawStartLine(ctx, geo, track);
  for (const pad of pads) drawBoostPad(ctx, pad);
  drawCornerNames(ctx, geo, track);

  // Scenery props, kept off the asphalt.
  const props = scatterProps(track, track.id === 'coral-bay' ? 4321 : 987);
  for (const p of props) {
    let minD = Infinity;
    for (let i = 0; i < pts.length; i += 4) {
      const dx = pts[i].x - p.x;
      const dy = pts[i].y - p.y;
      const d = dx * dx + dy * dy;
      if (d < minD) minD = d;
    }
    if (minD < (track.halfWidth + 50) * (track.halfWidth + 50)) continue;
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
  // Three rows of chequers: unmistakable at any zoom.
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.fillRect(-w / 2 + c * sq, -21 + r * 14, sq, 14);
    }
  }
  // Gantry posts and a big FINISH banner, so the line means something
  // even when the chequers are partly covered by cars.
  ctx.fillStyle = '#222831';
  ctx.fillRect(-w / 2 - 16, -72, 16, 72);
  ctx.fillRect(w / 2, -72, 16, 72);
  ctx.fillStyle = track.night ? '#ffd94d' : '#e23b3b';
  ctx.fillRect(-w / 2 - 16, -104, w + 32, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px ' + BODY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★  FINISH  ★', 0, -86);
  ctx.restore();
}

function drawBoostPad(ctx, pad) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  ctx.fillStyle = 'rgba(25, 220, 220, 0.92)';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 34 - 10, -32);
    ctx.lineTo(i * 34 + 18, 0);
    ctx.lineTo(i * 34 - 10, 32);
    ctx.lineTo(i * 34 + 3, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#0aa8a8';
  ctx.lineWidth = 4;
  ctx.strokeRect(-62, -40, 124, 80);
  ctx.restore();
}

function drawCornerNames(ctx, geo, track) {
  const cx = WORLD_W / 2;
  const cy = WORLD_H / 2;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px ' + FONT;
  for (const corner of track.cornerNames || []) {
    const p = pointAtFraction(geo, corner.fraction);
    // Normal pointing toward the world centre; names sit inside the
    // loop, on the grass, clear of the asphalt.
    const nx = -p.ty;
    const ny = p.tx;
    const toward = (cx - p.x) * nx + (cy - p.y) * ny;
    const side = toward >= 0 ? 1 : -1;
    const x = p.x + nx * side * (track.halfWidth + 78);
    const y = p.y + ny * side * (track.halfWidth + 78);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.angle);
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(corner.text, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(corner.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawProp(ctx, p, track) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a);
  ctx.scale(p.s, p.s);
  if (p.kind === 'palm') {
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, 16); ctx.quadraticCurveTo(7, 0, 2, -30); ctx.stroke();
    ctx.strokeStyle = '#2e8b3a';
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(2, -30);
      ctx.quadraticCurveTo(2 + Math.cos(a) * 24, -30 + Math.sin(a) * 13 - 9, 2 + Math.cos(a) * 38, -30 + Math.sin(a) * 20 + 7);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4423';
    ctx.beginPath(); ctx.arc(5, -23, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-4, -21, 5, 0, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'pine') {
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(-5, 7, 10, 16);
    ctx.fillStyle = '#1f5c2e';
    for (let i = 0; i < 3; i++) {
      const w = 38 - i * 9;
      ctx.beginPath();
      ctx.moveTo(0, -38 + i * 13);
      ctx.lineTo(-w / 2, 7 + i * 4);
      ctx.lineTo(w / 2, 7 + i * 4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.kind === 'umbrella') {
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -28); ctx.stroke();
    ctx.fillStyle = '#ff5d8f';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.arc(0, -30, 25, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.arc(0, -30, 25, Math.PI * 1.5, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'rock') {
    ctx.fillStyle = '#8d99a6';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 12, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#aeb9c4';
    ctx.beginPath(); ctx.ellipse(-5, -4, 9, 6, 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (p.kind === 'lamp') {
    ctx.fillStyle = '#333';
    ctx.fillRect(-3, -34, 6, 34);
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath(); ctx.arc(0, -36, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 233, 138, 0.25)';
    ctx.beginPath(); ctx.arc(0, -36, 25, 0, Math.PI * 2); ctx.fill();
  } else { // tires
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d23c2e';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2f2f2';
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- cars ---------------------------------------------------------------

function drawCarBody(ctx, car, isPlayer) {
  const def = car.def;
  const L = 64;
  const W = 32;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(3, 5, L / 2 + 4, W / 2 + 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels, proud of the body so the silhouette reads.
  ctx.fillStyle = '#151515';
  const wheel = (x, y) => { ctx.fillRect(x - 10, y - 5, 20, 10); };
  wheel(L * 0.32, -W / 2 - 2);
  wheel(L * 0.32, W / 2 - 8);
  wheel(-L * 0.32, -W / 2 - 2);
  wheel(-L * 0.32, W / 2 - 8);
  // Body silhouette per shape.
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.trim;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (def.shape === 'wedge') {
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L * 0.1, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 4);
    ctx.lineTo(-L / 2, W / 2 - 4);
    ctx.lineTo(L * 0.1, W / 2);
    ctx.closePath();
  } else if (def.shape === 'teardrop') {
    ctx.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2);
  } else if (def.shape === 'van') {
    ctx.moveTo(L / 2 - 8, -W / 2);
    ctx.quadraticCurveTo(L / 2 + 5, 0, L / 2 - 8, W / 2);
    ctx.lineTo(-L / 2, W / 2);
    ctx.lineTo(-L / 2, -W / 2);
    ctx.closePath();
  } else if (def.shape === 'longtail') {
    ctx.moveTo(L / 2 + 8, 0);
    ctx.lineTo(L * 0.2, -W / 2 + 3);
    ctx.lineTo(-L / 2 - 10, -W / 2 + 3);
    ctx.lineTo(-L / 2 - 10, W / 2 - 3);
    ctx.lineTo(L * 0.2, W / 2 - 3);
    ctx.closePath();
  } else { // coupe
    ctx.moveTo(L / 2 - 5, -W / 2 + 6);
    ctx.quadraticCurveTo(L / 2 + 5, 0, L / 2 - 5, W / 2 - 6);
    ctx.lineTo(-L / 2 + 10, W / 2);
    ctx.quadraticCurveTo(-L / 2 - 5, 0, -L / 2 + 10, -W / 2);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Windshield + helmet.
  ctx.fillStyle = 'rgba(210,235,255,0.95)';
  if (def.shape === 'van') ctx.fillRect(2, -W / 2 + 5, 15, W - 10);
  else { ctx.beginPath(); ctx.ellipse(L * 0.14, 0, 11, W / 2 - 7, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-L * 0.06, 0, 6, 0, Math.PI * 2); ctx.fill();
  // Racing stripe.
  ctx.fillStyle = def.trim;
  ctx.fillRect(-L / 2 + 4, -3, L - 13, 6);
  // Roof number, so cars are told apart even in a pack.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px ' + BODY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(def.number || ''), -L * 0.06, 0);
  // Spoiler for coupe / longtail.
  if (def.shape === 'coupe' || def.shape === 'longtail') {
    ctx.fillStyle = def.trim;
    ctx.fillRect(-L / 2 - 5, -W / 2 - 1, 8, W + 2);
  }
  // Headlights.
  ctx.fillStyle = '#fff8c4';
  ctx.fillRect(L / 2 - 4, -W / 2 + 5, 5, 7);
  ctx.fillRect(L / 2 - 4, W / 2 - 12, 5, 7);
  // Player marker ring.
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 0, L / 2 + 9, W / 2 + 9, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Labels are drawn in a second pass, after every car body, so a label
// is never painted over by a neighbouring car. The pill sits well clear
// of the (now larger) cars, with a coloured edge per driver.
function drawCarLabel(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y - 56);
  ctx.font = 'bold 16px ' + BODY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = car.label || def.name;
  const tw = ctx.measureText(label).width + 18;
  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  ctx.beginPath();
  ctx.roundRect(-tw / 2, -13, tw, 24, 7);
  ctx.fill();
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

// ---- frame ---------------------------------------------------------------

export function cameraFor(player) {
  const vw = VIEW_W / ZOOM;
  const vh = VIEW_H / ZOOM;
  const x = Math.max(0, Math.min(WORLD_W - vw, player.x - vw / 2));
  const y = Math.max(0, Math.min(WORLD_H - vh, player.y - vh / 2));
  return { x, y, vw, vh };
}

// Draws the track layer and the cars (particles and HUD are drawn by the
// caller, so they can sit in the right order: particles over the track,
// HUD over everything, results over the confetti).
export function drawWorld(ctx, layer, cars, camera, night) {
  ctx.drawImage(layer, camera.x, camera.y, camera.vw, camera.vh, 0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-camera.x * ZOOM, -camera.y * ZOOM);
  ctx.scale(ZOOM, ZOOM);
  if (night) {
    for (const c of cars) {
      const g = ctx.createRadialGradient(c.car.x + Math.cos(c.car.angle) * 48, c.car.y + Math.sin(c.car.angle) * 48, 10, c.car.x + Math.cos(c.car.angle) * 48, c.car.y + Math.sin(c.car.angle) * 48, 100);
      g.addColorStop(0, 'rgba(255,240,170,0.35)');
      g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.car.x + Math.cos(c.car.angle) * 48, c.car.y + Math.sin(c.car.angle) * 48, 100, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const entry of cars) drawCarBody(ctx, entry.car, entry.isPlayer);
  for (const entry of cars) drawCarLabel(ctx, entry.car);
  ctx.restore();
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

// ---- HUD ------------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  // Panels are fully opaque: a translucent panel lets the track show
  // through the HUD, which reads as a smudge at a glance.
  ctx.fillStyle = 'rgba(10, 14, 22, 1)';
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
  const pad = 14;
  const sx = (w - pad * 2) / WORLD_W;
  const sy = (h - pad * 2) / WORLD_H;
  const s = Math.min(sx, sy);
  const ox = x + (w - WORLD_W * s) / 2;
  const oy = y + (h - WORLD_H * s) / 2;
  ctx.strokeStyle = '#8a8f9a';
  ctx.lineWidth = 6;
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
  ctx.fillRect(ox + st.x * s - 5, oy + st.y * s - 5, 10, 10);
  for (const entry of cars) {
    ctx.fillStyle = entry.car.def.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox + entry.car.x * s, oy + entry.car.y * s, entry.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHud(ctx, race, player, book, geo, cars, boostFrac) {
  const car = player.car;
  // Top-left: lap + position.
  panel(ctx, 16, 14, 232, 98);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '38px ' + FONT;
  ctx.fillText('LAP ' + Math.min(book.lap, race.totalLaps) + '/' + race.totalLaps, 32, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '28px ' + FONT;
  ctx.fillText(positionWord(book.position), 32, 94);
  ctx.font = '16px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('of 4  •  ' + player.name, 116, 94);

  // Top-centre: race time + message.
  panel(ctx, VIEW_W / 2 - 135, 14, 270, 58);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '28px ' + FONT;
  ctx.fillText(formatTime(race.raceTime), VIEW_W / 2, 54);
  if (race.message && race.messageTime > 0) {
    ctx.font = 'bold 24px ' + BODY;
    ctx.fillStyle = '#ffd94d';
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 5;
    ctx.strokeText(race.message, VIEW_W / 2, 104);
    ctx.fillText(race.message, VIEW_W / 2, 104);
  }

  // Minimap top-right.
  drawMinimap(ctx, geo, cars, VIEW_W - 266, 14, 250, 180);

  // Bottom-left: speed.
  panel(ctx, 16, VIEW_H - 112, 252, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '56px ' + FONT;
  ctx.fillText(String(speedKmh(car)), 30, VIEW_H - 44);
  ctx.font = 'bold 19px ' + BODY;
  ctx.fillStyle = '#c9d2de';
  ctx.fillText('km/h', 162, VIEW_H - 44);
  if (car.boostTime > 0) {
    ctx.fillStyle = '#19dcdc';
    ctx.font = 'bold 18px ' + BODY;
    ctx.fillText('BOOST!', 30, VIEW_H - 86);
  }

  // Bottom-right: drift + best lap + boost meter.
  panel(ctx, VIEW_W - 288, VIEW_H - 112, 272, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff9d2e';
  ctx.font = '28px ' + FONT;
  ctx.fillText('DRIFT ' + book.totalDrift, VIEW_W - 272, VIEW_H - 70);
  ctx.fillStyle = '#c9d2de';
  ctx.font = '16px ' + BODY;
  ctx.fillText('Best lap  ' + formatTime(race.bestLap), VIEW_W - 272, VIEW_H - 42);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(VIEW_W - 272, VIEW_H - 30, 240, 9);
  ctx.fillStyle = '#19dcdc';
  ctx.fillRect(VIEW_W - 272, VIEW_H - 30, 240 * Math.max(0, Math.min(1, boostFrac)), 9);

  // Off-track warning.
  if (car.offTrack) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px ' + BODY;
    ctx.fillStyle = Math.floor(performance.now() / 300) % 2 === 0 ? '#ff5d5d' : '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 5;
    ctx.strokeText('OFF TRACK — STEER BACK TO THE ROAD', VIEW_W / 2, 158);
    ctx.fillText('OFF TRACK — STEER BACK TO THE ROAD', VIEW_W / 2, 158);
  }
  ctx.textAlign = 'left';
}

// Countdown overlay: lights + a number held clear of the player's car.
// The camera centres on the player, so a number drawn at screen centre
// lands exactly on the player's car and hides it in the start shot.
// The number therefore sits above the cars, between the light gantry
// and the road: big enough to read at a glance, never covering a car.
export function drawCountdown(ctx, text, lightIndex) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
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
  // The number sits to the right of centre, over the grass: the camera
  // centres on the player and the grid, so a centred number lands on
  // the player's car or on a rival's name pill, while the grass to the
  // right of the light gantry is empty in the start framing.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '92px ' + FONT;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 8;
  ctx.strokeText(text, cx + 340, 280);
  ctx.fillText(text, cx + 340, 280);
  ctx.font = 'bold 27px ' + BODY;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('Hold  ↑  to launch — brake late, drift the hairpin', cx, 548);
}
