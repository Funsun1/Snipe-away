// All sounds are made in code. Every sound goes through one "ears" filter,
// so a flashbang can muffle everything at once.

// per gun, same order as RIFLES: boom pitch (Hz), crack level, body length (s), echo length (s), loudness
const SHOT_VOICES = [
  { pitch: 58, crack: 1.0, body: 0.42, echo: 2.2, gain: 1.0 },    // AWM: hard crack, deep boom, long roll
  { pitch: 80, crack: 0.9, body: 0.28, echo: 1.5, gain: 0.85 },   // SVD
  { pitch: 40, crack: 1.0, body: 0.65, echo: 2.8, gain: 1.15 },   // Heavy
  { pitch: 95, crack: 0.8, body: 0.24, echo: 1.2, gain: 0.75 },   // Scout
  { pitch: 150, crack: 0.9, body: 0.13, echo: 0.6, gain: 0.6 },   // Glock
  { pitch: 130, crack: 0.8, body: 0.15, echo: 0.7, gain: 0.62 },  // Luger
  { pitch: 70, crack: 1.0, body: 0.3, echo: 1.3, gain: 0.9 },     // Desert Eagle
  { pitch: 110, crack: 1.0, body: 0.18, echo: 1.1, gain: 0.7 }   // M4A1
];

const SFX = {
  ctx: null,
  cache: {},

  init: function () {
    if (SFX.ctx) { SFX.ctx.resume(); return SFX.ctx; }
    const a = new (window.AudioContext || window.webkitAudioContext)();
    SFX.ctx = a;
    SFX.ears = a.createBiquadFilter();
    SFX.ears.type = 'lowpass';
    SFX.ears.frequency.value = 20000;
    SFX.out = a.createDynamicsCompressor();       // stops loud shots from clipping
    SFX.ears.connect(SFX.out).connect(a.destination);
    return a;
  },

  // builds a sound once: fn(t) returns a sample at time t
  render: function (key, seconds, fn) {
    if (SFX.cache[key]) return SFX.cache[key];
    const a = SFX.ctx, buffer = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
    const d = buffer.getChannelData(0), dt = 1 / a.sampleRate;
    let low = 0, lower = 0;
    const noise = () => Math.random() * 2 - 1;
    const filtered = (hz) => { low += (noise() - low) * Math.min(1, hz * 6.28 * dt); lower += (low - lower) * Math.min(1, hz * 6.28 * dt); return lower; };
    for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, fn(i * dt, noise, filtered)));
    return (SFX.cache[key] = buffer);
  },

  play: function (game, buffer, volume, rate) {
    if (!game.save.sound) return;
    const a = SFX.ctx, src = a.createBufferSource(), gain = a.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate || 1;
    gain.gain.value = volume;
    src.connect(gain).connect(SFX.ears);
    src.start();
  },

  shot: function (game, i, suppressed) {
    if (!game.save.sound) return;
    SFX.init();
    const v = SHOT_VOICES[i] || SHOT_VOICES[0];
    const buffer = suppressed
      ? SFX.render('quiet' + i, 0.4, (t, n, f) =>            // a dull cough and the action clacking
        f(900) * 2.6 * Math.exp(-t * 28) + Math.sin(6.28 * v.pitch * 1.6 * t) * 0.25 * Math.exp(-t * 30)
        + (t > 0.05 ? n() * 0.18 * Math.exp(-(t - 0.05) * 90) : 0))
      : SFX.render('shot' + i, v.echo, (t, n, f) => {
        const crack = n() * v.crack * Math.exp(-t * 130);
        const boom = Math.sin(6.28 * v.pitch * t * (1 - Math.min(0.4, t))) * 0.75 * Math.exp(-t * 6 / v.body * 0.4);
        const body = f(1400) * 3.4 * Math.exp(-t * 4 / v.body);
        // echoes slapping back off the buildings
        let echo = 0;
        [[0.19, 0.5], [0.43, 0.34], [0.78, 0.22], [1.25, 0.14]].forEach(([at, level]) => { if (t > at) echo += level * Math.exp(-(t - at) * 7); });
        return (crack + boom + body + f(500) * 4 * echo) * 0.8 * Math.min(1, (v.echo - t) * 3);
      });
    SFX.play(game, buffer, suppressed ? 0.5 : v.gain, 0.97 + Math.random() * 0.06);
  },

  // metal on metal: a few quick ticks
  click: function (game, pitch, level) {
    if (!game.save.sound) return;
    SFX.init();
    const key = 'click' + Math.round(pitch);
    SFX.play(game, SFX.render(key, 0.09, (t, n) =>
      (Math.sin(6.28 * pitch * 3 * t) * 0.5 + n() * 0.6) * Math.exp(-t * 110)
      + (t > 0.035 ? Math.sin(6.28 * pitch * 4.3 * t) * 0.4 * Math.exp(-(t - 0.035) * 130) : 0)), level || 0.5);
  },

  drill: function (game) {
    if (!game.save.sound) return;
    SFX.init();
    SFX.play(game, SFX.render('drill', 0.9, (t, n) =>
      (Math.sign(Math.sin(6.28 * (140 + 60 * Math.min(1, t * 5)) * t)) * 0.25 + n() * 0.12) * Math.min(1, t * 30) * Math.min(1, (0.9 - t) * 8)), 0.35);
  },

  ratchet: function (game) {
    if (!game.save.sound) return;
    SFX.init();
    SFX.play(game, SFX.render('ratchet', 0.7, (t, n) => n() * Math.exp(-((t * 11) % 1) * 14) * 0.6), 0.35);
  },

  ping: function (game) {
    if (!game.save.sound) return;
    SFX.init();
    SFX.play(game, SFX.render('ping', 0.35, t => (Math.sin(6.28 * 2900 * t) + Math.sin(6.28 * 4310 * t) * 0.6) * Math.exp(-t * 14) * 0.3), 0.5);
  },

  boom: function (game, distance, flash) {
    if (!game.save.sound) return;
    SFX.init();
    const buffer = flash
      ? SFX.render('bang', 0.9, (t, n, f) => n() * Math.exp(-t * 45) + f(3000) * 2 * Math.exp(-t * 8))
      : SFX.render('frag', 2.0, (t, n, f) => n() * Math.exp(-t * 60) + Math.sin(6.28 * 45 * t) * Math.exp(-t * 4) + f(600) * 5 * Math.exp(-t * 2.6));
    SFX.play(game, buffer, Math.max(0.15, 1 - distance / 40));
  },

  // strength 0..1: muffled hearing and ringing that fade away
  deafen: function (game, strength) {
    if (!game.save.sound || strength <= 0.05) return;
    const a = SFX.init(), now = a.currentTime, length = 1.5 + strength * 3.5;
    SFX.ears.frequency.cancelScheduledValues(now);
    SFX.ears.frequency.setValueAtTime(20000 - 19600 * strength, now + 0.15);
    SFX.ears.frequency.exponentialRampToValueAtTime(20000, now + length);
    const tone = a.createOscillator(), gain = a.createGain();
    tone.frequency.value = 3600;
    gain.gain.setValueAtTime(0.09 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + length);
    tone.connect(gain).connect(SFX.out);      // the ringing is not muffled
    tone.start();
    tone.stop(now + length);
  }
};
