// Sound engine: every sound is synthesised with WebAudio oscillators
// and filtered noise — no audio files, no network. The engine hum tracks
// speed, the drift scrape is looped noise gated by sliding, and the
// countdown, boost and finish stingers are short scheduled blips.

export function makeSoundEngine() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    scrapeSrc: null,
    scrapeGain: null,
    muted: false,
    started: false,
  };
}

export function startSound(engine) {
  if (engine.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    engine.ctx = new Ctx();
    engine.master = engine.ctx.createGain();
    engine.master.gain.value = 0.5;
    engine.master.connect(engine.ctx.destination);

    // Engine: a sawtooth whose pitch follows speed, through a lowpass.
    engine.engineOsc = engine.ctx.createOscillator();
    engine.engineOsc.type = 'sawtooth';
    engine.engineOsc.frequency.value = 60;
    const filter = engine.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    engine.engineGain = engine.ctx.createGain();
    engine.engineGain.gain.value = 0;
    engine.engineOsc.connect(filter);
    filter.connect(engine.engineGain);
    engine.engineGain.connect(engine.master);
    engine.engineOsc.start();

    // Drift scrape: looped white noise through a bandpass, gated.
    const len = engine.ctx.sampleRate * 1;
    const buf = engine.ctx.createBuffer(1, len, engine.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    engine.scrapeSrc = engine.ctx.createBufferSource();
    engine.scrapeSrc.buffer = buf;
    engine.scrapeSrc.loop = true;
    const bp = engine.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.8;
    engine.scrapeGain = engine.ctx.createGain();
    engine.scrapeGain.gain.value = 0;
    engine.scrapeSrc.connect(bp);
    bp.connect(engine.scrapeGain);
    engine.scrapeGain.connect(engine.master);
    engine.scrapeSrc.start();
    engine.started = true;
  } catch (e) {
    engine.started = false;
  }
}

function blip(engine, freq, dur, type, vol, when) {
  if (!engine.started || engine.muted) return;
  const t = engine.ctx.currentTime + (when || 0);
  const osc = engine.ctx.createOscillator();
  osc.type = type || 'square';
  osc.frequency.value = freq;
  const g = engine.ctx.createGain();
  g.gain.setValueAtTime(vol || 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(engine.master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// Continuous state: engine pitch from speed, scrape from sliding.
export function updateSound(engine, speed, drifting, scraping, racing) {
  if (!engine.started || engine.muted) {
    if (engine.engineGain) engine.engineGain.gain.value = 0;
    if (engine.scrapeGain) engine.scrapeGain.gain.value = 0;
    return;
  }
  if (engine.ctx.state === 'suspended') engine.ctx.resume();
  const target = racing ? 0.05 + Math.min(0.22, Math.abs(speed) / 2600) : 0;
  engine.engineGain.gain.setTargetAtTime(target, engine.ctx.currentTime, 0.08);
  engine.engineOsc.frequency.setTargetAtTime(55 + Math.abs(speed) * 0.42, engine.ctx.currentTime, 0.08);
  const scrape = (drifting || scraping) && racing ? 0.16 : 0;
  engine.scrapeGain.gain.setTargetAtTime(scrape, engine.ctx.currentTime, 0.05);
}

export function countdownBeep(engine, final) {
  blip(engine, final ? 880 : 440, final ? 0.45 : 0.16, 'square', 0.22, 0);
}

export function boostWhoosh(engine) {
  if (!engine.started || engine.muted) return;
  const t = engine.ctx.currentTime;
  const osc = engine.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(720, t + 0.35);
  const g = engine.ctx.createGain();
  g.gain.setValueAtTime(0.18, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  osc.connect(g);
  g.connect(engine.master);
  osc.start(t);
  osc.stop(t + 0.42);
}

export function lapChime(engine) {
  blip(engine, 660, 0.14, 'triangle', 0.25, 0);
  blip(engine, 990, 0.22, 'triangle', 0.25, 0.13);
}

export function finishFanfare(engine) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => blip(engine, n, 0.3, 'triangle', 0.25, i * 0.14));
}

export function toggleMute(engine) {
  engine.muted = !engine.muted;
  return engine.muted;
}
