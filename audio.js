// Gun sounds are real recordings (guns.ogg, built by make_sounds.py); everything else is made in code.
// Every sound goes through one "ears" filter, so a flashbang can muffle everything at once.
// Recordings: The Free Firearm Sound Library by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney, CC0.

// where each sound starts in guns.ogg and how long it is, in seconds. The number is the gun, in RIFLES order.
const GUN_CLIPS = {
  '0shot': [0.0, 2.8], '0quiet': [16.45, 0.7575], '0in': [21.6742, 0.513], '0out': [22.2372, 0.463], '0up': [22.7503, 0.263], '0back': [23.0633, 0.413], '0home': [23.5263, 0.7], '0dry': [24.2763, 0.313],
  '1shot': [2.85, 2.1], '1quiet': [17.2575, 0.6062], '1in': [24.6394, 0.512], '1out': [25.2014, 0.462], '1back': [25.7134, 0.362], '1home': [26.1254, 0.412], '1dry': [26.5874, 0.312],
  '2shot': [5.0, 3.3], '2quiet': [17.9136, 1.01], '2in': [26.9495, 0.6682], '2out': [27.6676, 0.6182], '2up': [28.3358, 0.3662], '2back': [28.752, 0.5662], '2home': [29.3682, 0.95], '2dry': [30.3682, 0.4154],
    '4shot': [10.1, 0.95], '4quiet': [19.5288, 0.456], '4in': [33.5879, 0.462], '4out': [34.0999, 0.412], '4back': [34.5619, 0.362], '4home': [34.9739, 0.362], '4dry': [35.3859, 0.262],
  '5shot': [11.1, 0.95], '5quiet': [20.0348, 0.4554], '5in': [35.698, 0.4626], '5out': [36.2106, 0.4126], '5back': [36.6732, 0.4113], '5home': [37.1345, 0.4109], '5dry': [37.5954, 0.312],
  '6shot': [12.1, 1.7], '6quiet': [20.5403, 0.6086], '6in': [37.9575, 0.514], '6out': [38.5214, 0.4639], '6back': [39.0354, 0.4646], '6home': [39.55, 0.465], '6dry': [40.065, 0.3136],
  '7shot': [13.85, 1.25], '7shotb': [15.15, 1.25], '7quiet': [21.1988, 0.4254], '7in': [40.4286, 0.562], '7out': [41.0407, 0.462], '7back': [41.5527, 0.412], '7home': [42.0147, 0.412], '7dry': [42.4767, 0.312]
};
// Your own recordings (packs.ogg, built by make_packs.py from Sounds/): several takes of each shot.
// Anything a gun has no recording for (AWM, Barrett, suppressed shots) comes from guns.ogg.
const PACK_CLIPS = {
  '1shot': [[0.0, 1.2], [1.25, 1.15], [2.45, 1.2966], [3.7966, 1.7353]],
  '1dry': [[5.5819, 0.38]],
  '1out': [[6.0119, 0.5]],
  '1in': [[6.5619, 0.7]],
  '1back': [[7.3119, 0.32]],
  '1home': [[7.6819, 0.4]],
  '4shot': [[8.1319, 0.4568], [8.6387, 0.45], [9.1387, 0.45], [9.6387, 0.4568], [10.1455, 0.4554]],
  '4out': [[10.6509, 0.19]],
  '4in': [[10.8909, 0.3]],
  '4back': [[11.2409, 0.11]],
  '4home': [[11.4009, 0.3]],
  '4dry': [[11.7509, 0.12]],
  '5shot': [[11.9209, 0.34], [12.3109, 0.34], [12.7009, 0.34], [13.0909, 0.34], [13.4809, 0.3349], [13.8659, 0.38]],
  '5dry': [[14.2959, 0.08]],
  '5out': [[14.4258, 0.22]],
  '5in': [[14.6958, 0.26]],
  '5back': [[15.0058, 0.26]],
  '5home': [[15.3158, 0.2]],
  '6shot': [[15.5658, 1.23], [16.8458, 1.3], [18.1958, 1.7]],
  '6out': [[19.9458, 0.2]],
  '6in': [[20.1958, 0.3]],
  '6back': [[20.5458, 0.12]],
  '6home': [[20.7158, 0.25]],
  '6dry': [[21.0158, 0.12]],
  '7shot': [[21.1858, 0.92], [22.1558, 0.3859], [22.5916, 0.36], [23.0016, 0.42], [23.4716, 0.4]],
  '7dry': [[23.9216, 0.2]],
  '7out': [[24.1716, 0.24]],
  '7back': [[24.4616, 0.2]],
  '7home': [[24.7116, 0.28]],
  '7in': [[25.0416, 0.36]]
};

// volume sliders, in the order the Sound tab shows them
const MIXER = [['mine', 'My gun'], ['others', 'Other guns'], ['mech', 'Gun parts'], ['reload', 'Reloading'], ['steps', 'Footsteps'],
  ['flyby', 'Bullet flybys'], ['ambience', 'Outdoors'], ['echo', 'Echo / rooms'], ['ui', 'Clicks / gear']];

// how loud each gun is, unsuppressed and suppressed
const GUN_LEVEL = [[1.0, 0.42], [0.85, 0.36], [1.25, 0.55], [0.85, 0.36], [0.6, 0.26], [0.58, 0.24], [0.95, 0.4], [0.72, 0.32], [0.95, 0.4], [0.9, 0.38], [0.95, 0.4], [1.25, 0.5]];

// extra low end for each gun: [below this pitch (Hz), boost (dB)]
const GUN_BODY = [[150, 8], [180, 6], [120, 10], [180, 7], [260, 4], [240, 4], [170, 8], [210, 6], [155, 9], [180, 8], [220, 6], [120, 10]];

// stand-ins if the recordings have not loaded. per gun, same order as RIFLES: boom pitch (Hz), crack level, body length (s), echo length (s), loudness
const SHOT_VOICES = [
  { pitch: 58, crack: 1.0, body: 0.42, echo: 2.2, gain: 1.0 },    // AWM: hard crack, deep boom, long roll
  { pitch: 80, crack: 0.9, body: 0.28, echo: 1.5, gain: 0.85 },   // SVD
  { pitch: 40, crack: 1.0, body: 0.65, echo: 2.8, gain: 1.15 },   // Heavy
  { pitch: 72, crack: 1.0, body: 0.26, echo: 1.5, gain: 0.9 },     // MCX Spear
  { pitch: 150, crack: 0.9, body: 0.13, echo: 0.6, gain: 0.6 },   // Glock
  { pitch: 130, crack: 0.8, body: 0.15, echo: 0.7, gain: 0.62 },  // Luger
  { pitch: 70, crack: 1.0, body: 0.3, echo: 1.3, gain: 0.9 },     // Desert Eagle
  { pitch: 110, crack: 1.0, body: 0.18, echo: 1.1, gain: 0.7 },  // M4A1
  { pitch: 85, crack: 0.95, body: 0.22, echo: 1.3, gain: 0.85 },  // M249
  { pitch: 75, crack: 1.0, body: 0.27, echo: 1.2, gain: 0.88 },  // Glock .50
  { pitch: 105, crack: 1.0, body: 0.3, echo: 1.4, gain: 0.95 },   // .38 Revolver
  { pitch: 52, crack: 0.85, body: 0.5, echo: 2.0, gain: 1.05 }    // 12 gauge
];

const EXTRA_CLIPS = {
  '8shot': [[0.0, 1.3441], [1.3941, 1.3889], [2.8329, 1.2953]],
  '8quiet': [[4.1783, 0.4946]],
  '8out': [[4.7229, 0.6311]],
  '8in': [[5.404, 0.7698]],
  '8back': [[6.2238, 0.4798]],
  '8home': [[6.7537, 0.8261]],
  '8dry': [[7.6297, 0.3461]],
  '3shot': [[8.0259, 1.5244], [9.6002, 1.5715], [11.2218, 1.4728]],
  '3quiet': [[12.7446, 0.6315]],
  '3out': [[13.4261, 0.4125]],
  '3in': [[13.8886, 0.6844]],
  '3back': [[14.623, 0.4905]],
  '3home': [[15.1635, 0.479]],
  '3dry': [[15.6925, 0.3805]]
};

const SFX = {
  ctx: null,
  cache: {},
  guns: null,            // the decoded recordings

  // fetched as soon as the page opens, unpacked once sound is allowed to start
  fetchGuns: fetch('guns.ogg?v=12').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null),
  packs: null,
  fetchExtra: fetch('extra.ogg?v=44').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null),
  fetchPacks: fetch('packs.ogg?v=21').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null),
  bus: {},
  takes: {},             // which take of each sound played last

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
    MIXER.forEach(([name]) => { SFX.bus[name] = a.createGain(); SFX.bus[name].connect(SFX.ears); });
    // walls indoors, and slap-back off trees and buildings outdoors
    SFX.room = SFX.space(0.6, [[0.011, 0.6], [0.019, 0.5], [0.031, 0.4], [0.047, 0.3]], 9, 0.5);
    SFX.open = SFX.space(2.0, [[0.14, 0.35], [0.31, 0.25], [0.55, 0.18], [0.9, 0.11]], 3, 0.12);
    SFX.fetchGuns.then(data => data && a.decodeAudioData(data)).then(b => { SFX.guns = b || null; }).catch(() => {});
    SFX.fetchPacks.then(data => data && a.decodeAudioData(data)).then(b => { SFX.packs = b || null; }).catch(() => {});
    SFX.fetchExtra.then(data => data && a.decodeAudioData(data)).then(b => { SFX.extra = b || null; }).catch(() => {});
    return a;
  },

  // where to find one sound of gun i: your recording if there is one, otherwise the old library one
  find: function (i, name) {
    const extra = SFX.extra && EXTRA_CLIPS[i + name];          // M249 and MCX Spear (extra.ogg)
    if (extra) {
      const [at, length] = extra[Math.floor(Math.random() * extra.length)];
      return { buffer: SFX.extra, at: at, length: length };
    }
    const takes = SFX.packs && PACK_CLIPS[i + name];
    if (takes) {
      let k = Math.floor(Math.random() * takes.length);
      if (takes.length > 1 && k === SFX.takes[i + name]) k = (k + 1) % takes.length;      // never the same take twice running
      SFX.takes[i + name] = k;
      return { buffer: SFX.packs, at: takes[k][0], length: takes[k][1], own: true };
    }
    let clip = GUN_CLIPS[i + name];
    if (name === 'shot' && GUN_CLIPS[i + 'shotb'] && Math.random() < 0.5) clip = GUN_CLIPS[i + 'shotb'];
    return SFX.guns && clip ? { buffer: SFX.guns, at: clip[0], length: clip[1] } : null;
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
    echo.connect(SFX.bus.echo);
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
    src.connect(tone).connect(gain).connect(shape).connect(SFX.bus.mine);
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

  play: function (game, buffer, volume, rate, bus) {
    if (!game.save.sound) return;
    const a = SFX.ctx, src = a.createBufferSource(), gain = a.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate || 1;
    gain.gain.value = volume;
    src.connect(gain).connect(SFX.bus[bus || 'ui']);
    src.start();
  },

  // one recorded sound of gun i: shot, quiet, in, out, up, back, home or dry. False if it is not ready.
  gun: function (game, i, name, level, rate) {
    const a = SFX.init(), clip = SFX.find(i, name);
    if (!clip) return false;
    if (!game.save.sound) return true;
    const src = a.createBufferSource(), now = a.currentTime;
    src.buffer = clip.buffer;
    src.playbackRate.value = (rate || 1) * (0.98 + Math.random() * 0.04);
    let gain;
    if (name === 'shot' || name === 'quiet') {
      const suppressed = name === 'quiet';
      gain = SFX.blast(game, src, i, level * (suppressed ? 1.25 : 2.1), suppressed);
      if (!suppressed && game.inLobby && !clip.own) {          // indoors the long outdoor echo in the recording is cut short
        gain.gain.setValueAtTime(level * 2.1, now + 0.25);
        gain.gain.exponentialRampToValueAtTime(level * 0.04, now + 1.1);
      }
    } else {
      gain = a.createGain();
      gain.gain.value = level * (clip.own ? 1.3 : 1);
      src.connect(gain).connect(SFX.bus[name === 'in' || name === 'out' ? 'reload' : 'mech']);
    }
    src.start(now, clip.at, clip.length);
    return true;
  },

  shot: function (game, i, suppressed) {
    if (!game.save.sound) return;
    SFX.init();
    if (SFX.gun(game, i, suppressed ? 'quiet' : 'shot', GUN_LEVEL[i][suppressed ? 1 : 0])) return;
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
    SFX.play(game, buffer, suppressed ? 0.6 : v.gain * 1.6, 0.97 + Math.random() * 0.06, 'mine');
  },

  // ---------- sounds out in the world: they come from where they happen ----------
  // an input that places whatever you feed it at a point (head-related, so left, right and behind are clear)
  point: function (at) {
    const a = SFX.ctx, p = a.createPanner();
    p.panningModel = 'HRTF';
    p.rolloffFactor = 0;                // loudness with distance is set by hand
    SFX.move(p, at);
    return p;
  },
  move: function (p, at, when) {
    if (p.positionX) {
      if (when === undefined) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; }
      else { p.positionX.linearRampToValueAtTime(at.x, when); p.positionY.linearRampToValueAtTime(at.y, when); p.positionZ.linearRampToValueAtTime(at.z, when); }
    } else p.setPosition(at.x, at.y, at.z);
  },
  head: new THREE.Vector3(),
  listen: function (game) {
    const a = SFX.ctx, l = a.listener, cam = game.el.camera;
    const at = cam.getWorldPosition(SFX.head), q = cam.getWorldQuaternion(new THREE.Quaternion());
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    if (![at.x, at.y, at.z, f.x, f.y, f.z, up.x, up.y, up.z].every(Number.isFinite)) return;      // never hand the browser a broken number
    if (l.positionX) {
      [['positionX', at.x], ['positionY', at.y], ['positionZ', at.z], ['forwardX', f.x], ['forwardY', f.y], ['forwardZ', f.z], ['upX', up.x], ['upY', up.y], ['upZ', up.z]]
        .forEach(([k, v]) => { l[k].value = v; });
    } else { l.setPosition(at.x, at.y, at.z); l.setOrientation(f.x, f.y, f.z, up.x, up.y, up.z); }
  },

  // somebody else firing: their gun, from where they stand. Only a little duller far off; muffled more behind cover
  voices: [],
  remote: function (game, i, from) {
    const a = SFX.init(), clip = SFX.find(i, 'shot');
    if (!clip) return false;
    if (!game.save.sound) return true;
    SFX.listen(game);
    const ear = SFX.head, metres = ear.distanceTo(from);
    const covered = game.woods && !WOODS.sees(from, ear);
    const src = a.createBufferSource(), air = a.createBiquadFilter(), gain = a.createGain(), send = a.createGain(), where = SFX.point(from);
    src.buffer = clip.buffer;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    air.type = 'lowpass';
    air.frequency.value = covered ? 2800 : Math.max(3500, 20000 / (1 + metres / 55));
    gain.gain.value = GUN_LEVEL[i][0] * 2.2 / (1 + metres / 20) * (covered ? 0.6 : 1);
    src.connect(air).connect(gain).connect(where).connect(SFX.bus.others);
    send.gain.value = Math.min(0.9, 0.18 + metres / 90) * (covered ? 1.3 : 1);       // further off, more of it is echo
    gain.connect(send).connect(game.inLobby || SFX.roofed(game) ? SFX.room : SFX.open);
    const now = a.currentTime;
    src.start(now + Math.min(0.4, metres / 343), clip.at, clip.length);              // sound takes a moment to arrive
    if (SFX.voices.length >= 12) { const old = SFX.voices.shift(); try { old.stop(); } catch (e) { /* already over */ } }
    SFX.voices.push(src);
    src.onended = () => { const k = SFX.voices.indexOf(src); if (k >= 0) SFX.voices.splice(k, 1); where.disconnect(); send.disconnect(); };
    return true;
  },

  // a bullet going past your head: a snap if it is very close, then the hiss moving the way the bullet went
  flyby: function (game, from, to) {
    if (!game.save.sound || !SFX.ctx) return;
    SFX.listen(game);
    const head = SFX.head.clone(), dir = to.clone().sub(from), length = dir.length();
    if (length < 4) return;
    dir.divideScalar(length);
    const along = head.clone().sub(from).dot(dir);
    if (along < 3 || along > length + 12) return;                   // it never got past you
    const closest = from.clone().addScaledVector(dir, along), miss = closest.distanceTo(head);
    if (miss > 3.2) return;
    const a = SFX.ctx, now = a.currentTime + Math.min(0.3, along / 700), near = 1 - miss / 3.2;
    const k = Math.floor(Math.random() * 3);
    const buffer = SFX.render('flyby' + k, 0.3, (t, n, f) => {
      const snap = n() * Math.exp(-t * 320) * 0.9;
      const hiss = f(5200 - k * 900) * 3.2 * Math.exp(-Math.pow((t - 0.07) * (20 + k * 4), 2));
      return snap + hiss + Math.sin(6.28 * (1900 + k * 260 - t * 4200) * t) * 0.12 * Math.exp(-Math.pow((t - 0.08) * 16, 2));
    });
    const src = a.createBufferSource(), gain = a.createGain(), where = SFX.point(closest.clone().addScaledVector(dir, -6));
    src.buffer = buffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.25;
    gain.gain.value = 0.35 + near * 0.9;
    src.connect(gain).connect(where).connect(SFX.bus.flyby);
    if (where.positionX) [where.positionX, where.positionY, where.positionZ].forEach(p => p.setValueAtTime(p.value, now));
    SFX.move(where, closest.clone().addScaledVector(dir, 8), now + 0.2);
    src.start(now);
    src.onended = () => where.disconnect();
  },

  // under a roof out in the woods?
  roofed: function (game) {
    const spots = game.woods && typeof FIELDS !== 'undefined' && FIELDS.indoors;
    return !!spots && spots.some(s => Math.hypot(s[0] - SFX.head.x, s[1] - SFX.head.z) < 2.6);
  },

  // ---------- footsteps ----------
  step: function (game, at, speed, mine) {
    if (!game.save.sound || !SFX.ctx) return;
    const snow = game.woods && !(mine && SFX.indoors), k = Math.floor(Math.random() * 5), key = (snow ? 'snow' : 'hard') + k;
    const buffer = SFX.render(key, 0.26, snow
      ? (t, n, f) => f(2400 + k * 250) * 2.4 * Math.exp(-Math.pow((t - 0.06) * (22 + k), 2)) * (0.55 + 0.45 * Math.abs(Math.sin(t * (380 + k * 47))))      // packed snow creaks
        + Math.sin(6.28 * 62 * t) * 0.3 * Math.exp(-t * 35)
      : (t, n, f) => Math.sin(6.28 * (95 + k * 11) * t) * 0.6 * Math.exp(-t * 45) + f(1300 + k * 160) * 2.2 * Math.exp(-t * 38)
        + (t > 0.05 ? f(2000) * 0.6 * Math.exp(-(t - 0.05) * 60) : 0));
    const force = Math.max(0.35, Math.min(1.3, speed / 2.6));        // creeping is quiet, running is loud
    if (mine) { SFX.play(game, buffer, 0.22 * force, 0.92 + Math.random() * 0.16, 'steps'); return; }
    const a = SFX.ctx, metres = SFX.head.distanceTo(at);
    if (metres > 28) return;
    const src = a.createBufferSource(), gain = a.createGain(), where = SFX.point(at);
    src.buffer = buffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.18;
    gain.gain.value = 1.5 * force / (1 + metres / 4.5) * Math.min(1, (28 - metres) / 6);
    src.connect(gain).connect(where).connect(SFX.bus.steps);
    src.start();
    src.onended = () => where.disconnect();
  },

  walked: 0, last: null, foot: 0, indoors: false,
  feet: function (game, dt) {
    const at = SFX.head;
    if (!SFX.last) SFX.last = at.clone();
    const moved = Math.hypot(at.x - SFX.last.x, at.z - SFX.last.z);
    SFX.last.copy(at);
    const speed = moved / Math.max(dt, 0.001);
    if (moved > 0.6 || speed < 0.5 || game.spectating || game.replay) { if (speed < 0.2) SFX.walked = 0.45; return; }      // standing still, or you were put somewhere
    SFX.walked += moved;
    if (SFX.walked >= (speed > 2.8 ? 1.15 : 0.75)) { SFX.walked = 0; SFX.step(game, at, speed, true); }
  },
  others: function (game) {
    game.bots.forEach(b => {
      const body = b.el.object3D.visible && b.el.object3D.children[0], st = body && body.userData.rig;
      if (!st || !st.landed) return;
      const speed = st.landed;
      st.landed = 0;
      SFX.step(game, b.el.object3D.position, speed, false);
    });
  },

  // ---------- the outdoors: wind that never repeats the same way, and the odd creak from the trees ----------
  air: null, next: 0,
  wind: function () {
    const a = SFX.ctx, master = a.createGain();
    master.gain.value = 0;
    master.connect(SFX.bus.ambience);
    // two loops of different lengths, each with its own slowly wandering strength and pitch
    const layers = [[11.3, 320, 0.6], [17.9, 900, 1.4]].map(([seconds, pitch, q]) => {
      const n = Math.floor(seconds * a.sampleRate), fade = a.sampleRate, raw = new Float32Array(n + fade);
      let low = 0;
      for (let i = 0; i < raw.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.12; raw[i] = low; }
      const buffer = a.createBuffer(1, n, a.sampleRate), d = buffer.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = i < fade ? raw[i] * (i / fade) + raw[n + i] * (1 - i / fade) : raw[i];    // no seam
      const src = a.createBufferSource(), band = a.createBiquadFilter(), gain = a.createGain();
      src.buffer = buffer;
      src.loop = true;
      band.type = 'bandpass';
      band.frequency.value = pitch;
      band.Q.value = q;
      gain.gain.value = 0.2;
      src.connect(band).connect(gain).connect(master);
      src.start();
      return { band: band, gain: gain, pitch: pitch, next: 0 };
    });
    return { master: master, layers: layers };
  },
  ambience: function (game) {
    const a = SFX.ctx, now = a.currentTime, outdoors = !!game.woods && !game.inLobby;
    if (!outdoors && !SFX.air) return;
    const air = SFX.air || (SFX.air = SFX.wind());
    air.master.gain.setTargetAtTime(outdoors ? (SFX.indoors ? 0.22 : 0.65) : 0, now, 0.8);
    air.layers.forEach(l => {
      if (now < l.next) return;
      l.next = now + 2 + Math.random() * 5;
      l.gain.gain.setTargetAtTime(0.08 + Math.random() * 0.34, now, 1.6);
      l.band.frequency.setTargetAtTime(l.pitch * (0.65 + Math.random() * 0.8), now, 2.2);
    });
    if (!outdoors || now < SFX.next) return;
    SFX.next = now + 6 + Math.random() * 12;
    const turn = Math.random() * Math.PI * 2, far = 8 + Math.random() * 20;
    const at = { x: SFX.head.x + Math.cos(turn) * far, y: SFX.head.y + 1 + Math.random() * 4, z: SFX.head.z + Math.sin(turn) * far };
    const k = Math.floor(Math.random() * 4);
    const buffer = SFX.render('creak' + k, 0.9, k < 2
      ? t => Math.sin(6.28 * (210 + k * 70) * t + Math.sin(6.28 * 23 * t) * 5) * (Math.sin(6.28 * (13 + k * 4) * t) > 0.2 ? 0.35 : 0.05) * Math.sin(Math.PI * t / 0.9)     // a trunk creaking
      : (t, n, f) => f(1500) * 1.4 * Math.sin(Math.PI * t / 0.9) * (k === 2 ? 1 : Math.abs(Math.sin(t * 31))));        // snow sliding off a branch
    const src = a.createBufferSource(), gain = a.createGain(), where = SFX.point(at);
    src.buffer = buffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    gain.gain.value = 2.2 / (1 + far / 8);
    src.connect(gain).connect(where).connect(air.master);
    src.start();
    src.onended = () => where.disconnect();
  },

  // once a frame: where your ears are, the sliders, footsteps and weather
  tick: function (game, delta) {
    if (!SFX.ctx || SFX.ctx.state !== 'running') return;
    const vol = game.save.vol || {};
    MIXER.forEach(([name]) => {
      const want = game.save.sound ? (vol[name] === undefined ? 1 : vol[name]) : 0;
      if (SFX.bus[name].gain.value !== want) SFX.bus[name].gain.value = want;
    });
    SFX.listen(game);
    SFX.indoors = SFX.roofed(game);
    SFX.feet(game, Math.min(delta, 50) / 1000);
    SFX.others(game);
    SFX.ambience(game);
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

  // something touching something: a dull, soft contact with no electronic tone. Screen buttons use click() instead
  touch: function (game, pitch, level) {
    if (!game.save.sound) return;
    SFX.init();
    const soft = Math.max(350, Math.min(2200, (pitch || 500) * 2));
    SFX.play(game, SFX.render('touch' + Math.round(soft), 0.11, (t, n, f) => f(soft) * 2.4 * Math.min(1, t * 400) * Math.exp(-t * 55)),
      level || 0.45, 0.94 + Math.random() * 0.12, 'mech');
  },

  // a pistol clicking in or out of its moulded holster, or a rifle swinging on its sling
  holster: function (game, slot, out) {
    if (!game.save.sound) return;
    SFX.init();
    const hip = slot === 'sidearm';
    SFX.play(game, hip ? SFX.render('holster' + (out ? 1 : 0), 0.26, (t, n, f) => {
      const snap = out ? 0.03 : 0.15, k = t - snap;
      return f(2000) * 1.3 * Math.exp(-Math.pow((t - (out ? 0.12 : 0.07)) * 15, 2)) + (k > 0 ? f(900) * 1.6 * Math.exp(-k * 70) : 0);
    }) : SFX.render('sling' + (out ? 1 : 0), 0.42, (t, n, f) => {
      const k = t - (out ? 0.05 : 0.24);
      return f(1100) * 1.9 * Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.42)), 2) + (k > 0 ? f(700) * 1.4 * Math.exp(-k * 55) : 0);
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
    SFX.play(game, buffer, Math.max(0.15, 1 - distance / 40), 1, 'others');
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

// the Glock .50 works like the Glock and barks like the Desert Eagle
[typeof GUN_CLIPS !== 'undefined' && GUN_CLIPS, typeof PACK_CLIPS !== 'undefined' && PACK_CLIPS].forEach(t => {
  if (!t) return;
  Object.keys(t).forEach(k => { if (k[0] === '4') t['9' + k.slice(1)] = t[k]; });
  delete t['9shotb'];
  if (t['6shot']) t['9shot'] = t['6shot'];
  // mechanical sounds for the revolver (10) and shotgun (11); their shots are made in code
  [['10dry', '5dry'], ['10in', '5in'], ['10out', '5out'], ['11dry', '0dry'], ['11in', '1in'], ['11back', '0back'], ['11home', '0home'], ['11up', '0up']].forEach(([to, from]) => { if (t[from]) t[to] = t[from]; });
});
