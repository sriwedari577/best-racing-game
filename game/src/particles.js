// Particles: tyre smoke, barrier sparks, speed lines, boost flames and
// finish confetti. Everything here is drawn from the game's own state —
// no images — so the feel moments read in a still screenshot too.

export function makeParticles() {
  return [];
}

export function puffSmoke(list, x, y, angle, strength, color) {
  if (list.length > 420) return;
  list.push({
    kind: 'smoke',
    x: x + (Math.random() - 0.5) * 14,
    y: y + (Math.random() - 0.5) * 14,
    vx: Math.cos(angle + Math.PI / 2) * (Math.random() - 0.5) * 40,
    vy: Math.sin(angle + Math.PI / 2) * (Math.random() - 0.5) * 40,
    life: 0,
    max: 0.55 + Math.random() * 0.4,
    size: 8 + Math.random() * 10 * strength,
    color: color || '#e8e8e8',
  });
}

export function spraySparks(list, x, y, angle) {
  for (let i = 0; i < 4; i++) {
    if (list.length > 420) return;
    const a = angle + (Math.random() - 0.5) * 1.6;
    const sp = 160 + Math.random() * 220;
    list.push({
      kind: 'spark',
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      max: 0.22 + Math.random() * 0.18,
      size: 2 + Math.random() * 2,
      color: '#ffd94d',
    });
  }
}

export function boostFlame(list, x, y, angle) {
  if (list.length > 420) return;
  const back = angle + Math.PI;
  list.push({
    kind: 'flame',
    x: x + Math.cos(back) * 26,
    y: y + Math.sin(back) * 26,
    vx: Math.cos(back) * 90 + (Math.random() - 0.5) * 30,
    vy: Math.sin(back) * 90 + (Math.random() - 0.5) * 30,
    life: 0,
    max: 0.28,
    size: 7 + Math.random() * 6,
    color: Math.random() < 0.5 ? '#ff9d2e' : '#ffd94d',
  });
}

export function throwConfetti(list, cx, cy) {
  const colors = ['#ffcf3f', '#e23b3b', '#3f9dff', '#7bc950', '#ffffff', '#a06be0'];
  for (let i = 0; i < 130; i++) {
    list.push({
      kind: 'confetti',
      x: cx + (Math.random() - 0.5) * 500,
      y: cy - 120 - Math.random() * 260,
      vx: (Math.random() - 0.5) * 70,
      vy: 60 + Math.random() * 90,
      life: 0,
      max: 2.4 + Math.random(),
      size: 4 + Math.random() * 5,
      color: colors[i % colors.length],
      spin: (Math.random() - 0.5) * 9,
      rot: Math.random() * Math.PI,
    });
  }
}

export function stepParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.max) { list.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'smoke') { p.size += 26 * dt; p.vx *= (1 - 2.2 * dt); p.vy *= (1 - 2.2 * dt); }
    if (p.kind === 'confetti') { p.rot += p.spin * dt; p.vx = Math.sin(p.life * 6 + p.rot) * 40; }
    if (p.kind === 'flame') { p.size *= (1 - 1.8 * dt); }
  }
}

// Speed lines streaking past the screen edges at high speed. Drawn in
// screen space by the renderer; this helper only decides how many.
export function speedLineCount(speed) {
  if (speed < 380) return 0;
  return Math.min(14, Math.floor((speed - 380) / 14));
}

export function drawParticles(ctx, list, camera) {
  for (const p of list) {
    const t = p.life / p.max;
    const sx = p.x - camera.x;
    const sy = p.y - camera.y;
    if (p.kind === 'smoke') {
      ctx.globalAlpha = 0.7 * (1 - t);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = p.color;
      ctx.fillRect(sx - p.size / 2, sy - p.size / 2, p.size, p.size);
    } else if (p.kind === 'flame') {
      ctx.globalAlpha = 0.85 * (1 - t);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1, p.size), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'confetti') {
      ctx.globalAlpha = Math.min(1, 2.2 * (1 - t));
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
