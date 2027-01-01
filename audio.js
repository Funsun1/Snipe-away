// Gun sounds are real recordings (guns.ogg, built by make_sounds.py); everything else is made in code.
// Every sound goes through one "ears" filter, so a flashbang can muffle everything at once.
// Recordings: The Free Firearm Sound Library by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney, CC0.

// where each sound starts in guns.ogg and how long it is, in seconds. The number is the gun, in RIFLES order.
const GUN_CLIPS = {
  '0shot': [0.0, 2.8], '0quiet': [16.45, 0.7575], '0in': [21.6742, 0.513], '0out': [22.2372, 0.463], '0up': [22.7503, 0.263], '0back': [23.0633, 0.413], '0home': [23.5263, 0.7], '0dry': [24.2763, 0.313],
  '1shot': [2.85, 2.1], '1quiet': [17.2575, 0.6062], '1in': [24.6394, 0.512], '1out': [25.2014, 0.462], '1back': [25.7134, 0.362], '1home': [26.1254, 0.412], '1dry': [26.5874, 0.312],
  '2shot': [5.0, 3.3], '2quiet': [17.9136, 1.01], '2in': [26.9495, 0.6682], '2out': [27.6676, 0.6182], '2up': [28.3358, 0.3662], '2back': [28.752, 0.5662], '2home': [29.3682, 0.95], '2dry': [30.3682, 0.4154],
  '3shot': [8.35, 1.7], '3quiet': [18.9736, 0.5052], '3in': [30.8335, 0.4607], '3out': [31.3442, 0.4609], '3up': [31.8551, 0.2609], '3back': [32.1661, 0.3609], '3home': [32.577, 0.6], '3dry': [33.227, 0.3109],
  '4shot': [10.1, 0.95], '4quiet': [19.5288, 0.456], '4in': [33.5879, 0.462], '4out': [34.0999, 0.412], '4back': [34.5619, 0.362], '4home': [34.9739, 0.362], '4dry': [35.3859, 0.262],
  '5shot': [11.1, 0.95], '5quiet': [20.0348, 0.4554], '5in': [35.698, 0.4626], '5out': [36.2106, 0.4126], '5back': [36.6732, 0.4113], '5home': [37.1345, 0.4109], '5dry': [37.5954, 0.312],
  '6shot': [12.1, 1.7], '6quiet': [20.5403, 0.6086], '6in': [37.9575, 0.514], '6out': [38.5214, 0.4639], '6back': [39.0354, 0.4646], '6home': [39.55, 0.465], '6dry': [40.065, 0.3136],
  '7shot': [13.85, 1.25], '7shotb': [15.15, 1.25], '7quiet': [21.1988, 0.4254], '7in': [40.4286, 0.562], '7out': [41.0407, 0.462], '7back': [41.5527, 0.412], '7home': [42.0147, 0.412], '7dry': [42.4767, 0.312]
};
// how loud each gun is, unsuppressed and suppressed
const GUN_LEVEL = [[1.0, 0.42], [0.85, 0.36], [1.25, 0.55], [0.75, 0.3], [0.6, 0.26], [0.58, 0.24], [0.95, 0.4], [0.72, 0.32]];

// extra low end for each gun: [below this pitch (Hz), boost (dB)]
const GUN_BODY = [[150, 8], [180, 6], [120, 10], [200, 5], [260, 4], [240, 4], [170, 8], [210, 6]];

// stand-ins if the recordings have not loaded. per gun, same order as RIFLES: boom pitch (Hz), crack level, body length (s), echo length (s), loudness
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
  guns: null,            // the decoded recordings

  // fetched as soon as the page opens, unpacked once sound is allowed to start
  fetchGuns: fetch('guns.ogg?v=12').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null),

  init: function () {
    if (SFX.ctx) { SFX.ctx.resume(); return SFX.ctx; }
    const a = new (window.AudioContext || window.webkitAudioContext)();
    SFX.ctx = a;
    SFX.ears = a.createBiquadFilter();
    SFX.ears.type = 'lowpass';
    SFX.ears.frequency.value = 20000;
    // mix: everything -> ears -> level -> a gentle limiter, so loud shots never distort
    SFX.out = a.createDynamicsCompressor();
    SFX.out.threshold.value = -8; SFX.out.knee.value = 6; SFX.out.ratio.value = 12;
    SFX.out.attack.value = 0.002; SFX.out.release.value = 0.12;
    const level = a.createGain();
    level.gain.value = 1.5;
    SFX.ears.connect(level).connect(SFX.out).connect(a.destination);
    // walls indoors, and slap-back off trees and buildings outdoors
    SFX.room = SFX.space(0.6, [[0.011, 0.6], [0.019, 0.5], [0.031, 0.4], [0.047, 0.3]], 9, 0.5);
    SFX.open = SFX.space(2.0, [[0.14, 0.35], [0.31, 0.25], [0.55, 0.18], [0.9, 0.11]], 3, 0.12);
    SFX.fetchGuns.then(data => data && a.decodeAudioData(data)).then(b => { SFX.guns = b || null; }).catch(() => {});
    return a;
  },

  // an echo made in code: a few sharp reflections and a fading tail
  space: function (seconds, taps, fade, tail) {
    const a = SFX.ctx, buffer = a.createBuffer(2, Math.ceil(a.sampleRate * seconds), a.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / a.sampleRate;
        low += (Math.random() * 2 - 1 - low) * 0.25;
        d[i] = low * tail * Math.exp(-t * fade) * Math.min(1, t * 60);
      }
      taps.forEach(([at, level]) => {
        const from = Math.floor((at + c * 0.004) * a.sampleRate);
        for (let i = 0; i < 200 && from + i < d.length; i++) d[from + i] += (Math.random() * 2 - 1) * level * Math.exp(-i / 50);
      });
    }
    const echo = a.createConvolver();
    echo.buffer = buffer;
    echo.connect(SFX.ears);
    return echo;
  },

  // the path a gunshot takes: extra weight for this gun, rounded-off peaks (louder without crackling) and its echo
  blast: function (game, src, i, level, suppressed) {
    const a = SFX.ctx, gain = a.createGain(), shape = a.createWaveShaper(), send = a.createGain();
    if (!SFX.curve) {
      SFX.curve = new Float32Array(1024);
      for (let k = 0; k < 1024; k++) SFX.curve[k] = Math.tanh((k / 511.5 - 1) * 2) / Math.tanh(2) * 0.97;
    }
    shape.curve = SFX.curve;
    const tone = a.createBiquadFilter();
    if (suppressed) {               // the crack is gone: a duller cough
      tone.type = 'lowpass';
      tone.frequency.value = 3800;
    } else {                        // weight in the chest, different for each gun
      tone.type = 'lowshelf';
      tone.frequency.value = GUN_BODY[i][0];
      tone.gain.value = GUN_BODY[i][1];
    }
    gain.gain.value = level;
    src.connect(tone).connect(gain).connect(shape).connect(SFX.ears);
    send.gain.value = (game.inLobby ? 0.8 : 0.55) * (suppressed ? 0.3 : 1);
    shape.connect(send).connect(game.inLobby ? SFX.room : SFX.open);
    return gain;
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

  // one recorded sound of gun i: shot, quiet, in, out, up, back, home or dry. False if it is not ready.
  gun: function (game, i, name, level, rate) {
    const a = SFX.init(), clip = GUN_CLIPS[i + name];
    if (!SFX.guns || !clip) return false;
    if (!game.save.sound) return true;
    const src = a.createBufferSource(), now = a.currentTime;
    src.buffer = SFX.guns;
    src.playbackRate.value = (rate || 1) * (0.98 + Math.random() * 0.04);
    let gain;
    if (name.startsWith('shot') || name === 'quiet') {
      const suppressed = name === 'quiet';
      gain = SFX.blast(game, src, i, level * (suppressed ? 1.25 : 2.1), suppressed);
      if (!suppressed && game.inLobby) {          // indoors the long outdoor echo in the recording is cut short
        gain.gain.setValueAtTime(level * 2.1, now + 0.25);
        gain.gain.exponentialRampToValueAtTime(level * 0.04, now + 1.1);
      }
    } else {
      gain = a.createGain();
      gain.gain.value = level;
      src.connect(gain).connect(SFX.ears);
    }
    src.start(now, clip[0], clip[1]);
    return true;
  },

  shot: function (game, i, suppressed) {
    if (!game.save.sound) return;
    SFX.init();
    const take = !suppressed && GUN_CLIPS[i + 'shotb'] && Math.random() < 0.5 ? 'shotb' : 'shot';      // no two bursts alike
    if (SFX.gun(game, i, suppressed ? 'quiet' : take, GUN_LEVEL[i][suppressed ? 1 : 0])) return;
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
    SFX.play(game, buffer, suppressed ? 0.6 : v.gain * 1.6, 0.97 + Math.random() * 0.06);
  },

  // somebody else firing: the recording of their gun, quieter and duller with distance
  distant: function (game, i, metres) {
    const a = SFX.init(), clip = GUN_CLIPS[i + 'shot'];
    if (!SFX.guns || !clip) return false;
    if (!game.save.sound) return true;
    const src = a.createBufferSource(), air = a.createBiquadFilter(), gain = a.createGain();
    src.buffer = SFX.guns;
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    air.type = 'lowpass';
    air.frequency.value = Math.max(700, 14000 - metres * 150);
    gain.gain.value = Math.min(1, 11 / (9 + metres)) * GUN_LEVEL[i][0];
    src.connect(air).connect(gain).connect(SFX.ears);
    const send = a.createGain();                  // the further off, the more of what you hear is echo
    send.gain.value = Math.min(1.4, 0.3 + metres / 50);
    gain.connect(send).connect(game.inLobby ? SFX.room : SFX.open);
    src.start(a.currentTime + Math.min(0.35, metres / 343), clip[0], clip[1]);       // sound takes a moment to arrive
    return true;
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

  // a pistol clicking in or out of its moulded holster, or a rifle swinging on its sling
  holster: function (game, slot, out) {
    if (!game.save.sound) return;
    SFX.init();
    const hip = slot === 'sidearm';
    SFX.play(game, hip ? SFX.render('holster' + (out ? 1 : 0), 0.26, (t, n, f) => {
      const snap = out ? 0.03 : 0.15, k = t - snap;
      return f(2600) * 1.3 * Math.exp(-Math.pow((t - (out ? 0.12 : 0.07)) * 15, 2)) + (k > 0 ? (n() * 0.6 + Math.sin(6.28 * 1700 * k) * 0.5) * Math.exp(-k * 120) : 0);
    }) : SFX.render('sling' + (out ? 1 : 0), 0.42, (t, n, f) => {
      const k = t - (out ? 0.05 : 0.24);
      return f(1100) * 1.9 * Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.42)), 2) + (k > 0 ? (n() * 0.35 + Math.sin(6.28 * 620 * k) * 0.4) * Math.exp(-k * 75) : 0);
    }), hip ? 0.4 : 0.34);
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
