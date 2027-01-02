// Helicopter support, snow map only. Fire the flare gun and the SH-60 flies in, circles the map for exactly
// 30 seconds and leaves. Whoever fires the flare is put straight behind the door gun, standing. One call each round.
const HELI = (() => {
  const IN = 8, ORBIT = 30, OUT = 8, RADIUS = 55, HEIGHT = 30, SPEED = RADIUS * Math.PI * 2 / ORBIT;
  // helicopter space: you stand in the open door on the inner side, facing out (+x)
  const EYE = [1.1, 2.05, 0.4], PIVOT = [1.72, 1.6, 0.4];
  // your eyes start at EYE whatever your height (the platform goes under your feet), so the handles are always mid-chest
  const HANDLE = 0.086, BACK = 0.31;        // the M2 spade grips: half their spacing, and how far behind the gun's pivot they sit
  const SIGHT = [0, 0.19, 0.1];             // the EOTech on its riser, clear over the top of the gun
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  const models = {}, waiting = {}, smoke = [];
  let beam, dot, stature = 1.6, heights = [], flareGun, beltGun, heli, rotor, tail, mount, gun, barrels, shadow, flare, button, note, sound, deck;
  const on = { off: null, main: null };      // which handle each hand has hold of
  const was = { off: false, main: false };
  let state = null, called = 0, trigWas = false, press = false, nextShot = 0, spin = 0, puff = 0, noteLeft = 0;

  const model = (name, into) => { if (models[name]) into.add(models[name].clone(true)); else waiting[name].push(into); return into; };
  const load = (game, name) => {
    waiting[name] = [];
    const e = make(game.el, 'entity', { 'gltf-model': 'url(' + name + '.glb?v=52)', visible: 'false' });
    e.addEventListener('model-loaded', ev => {
      const m = ev.detail.model;
      m.removeFromParent();
      m.traverse(o => { if (o.isMesh) { o.material.metalness = Math.min(o.material.metalness, 0.3); o.material.emissive.set('#101214'); o.userData.shared = true; } });
      models[name] = m;
      waiting[name].splice(0).forEach(into => into.add(m.clone(true)));
    });
  };

  let soft;
  const glow = (color, size, additive, opacity) => {
    if (!soft) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      soft = new THREE.CanvasTexture(c);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: color, transparent: true, depthWrite: false, fog: false,
      opacity: opacity === undefined ? 1 : opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.scale.setScalar(size);
    return s;
  };

  // ---------- the engine and rotor, made in code and placed by distance and direction ----------
  const startSound = () => {
    const a = SFX.ctx;
    if (!a || sound) return;
    const noise = a.createBuffer(1, a.sampleRate, a.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = noise; src.loop = true;
    const low = a.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 280;
    const chop = a.createGain(); chop.gain.value = 0.6;
    const lfo = a.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 17;        // four blades going round
    const depth = a.createGain(); depth.gain.value = 0.55;
    lfo.connect(depth).connect(chop.gain);
    const whine = a.createOscillator(); whine.type = 'triangle'; whine.frequency.value = 640;
    const soften = a.createGain(); soften.gain.value = 0.045;
    const pan = a.createStereoPanner(), level = a.createGain(); level.gain.value = 0;
    src.connect(low).connect(chop).connect(pan);
    whine.connect(soften).connect(pan);
    pan.connect(level).connect(SFX.bus.others);
    [src, lfo, whine].forEach(n => n.start());
    sound = { nodes: [src, lfo, whine], pan: pan, level: level };
  };
  const stopSound = () => {
    if (!sound) return;
    sound.nodes.forEach(n => n.stop());
    sound.level.disconnect();
    sound = null;
  };
  const hear = game => {
    if (!sound) return;
    const cam = game.el.camera, at = heli.position.clone().applyMatrix4(cam.matrixWorldInverse), dist = at.length();
    sound.pan.pan.value = HELI.aboard ? 0 : THREE.MathUtils.clamp(at.x / Math.max(1, dist), -0.9, 0.9);
    sound.level.gain.value = game.save.sound ? (HELI.aboard ? 0.5 : 2.2 / (1 + dist / 22)) : 0;
  };

  // ---------- where the helicopter is, t seconds after the call ----------
  const path = t => {
    const p = V(), v = V();
    const s = THREE.MathUtils.clamp(t - IN, 0, ORBIT), a = state.start - s * (Math.PI * 2 / ORBIT);     // clockwise, so the door faces in
    p.set(Math.cos(a) * RADIUS, state.height, Math.sin(a) * RADIUS);
    v.set(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(SPEED);
    const away = t < IN ? IN - t : t > IN + ORBIT ? t - IN - ORBIT : 0;
    if (away) {                          // straight in from, and out to, far beyond the boundary
      const dir = v.clone().normalize();
      p.addScaledVector(dir, (t < IN ? -1 : 1) * (SPEED * away + 0.8 * away * away));
      p.y += away * away * 0.35;
    }
    return { p: p, yaw: Math.atan2(v.x, v.z) };
  };

  const fade = game => { if (game.veil) Object.assign(game.veil, { level: 1, goal: 0, speed: 2.4 }); };

  const board = game => {
    if (game.gunOut) game.stow();
    if (game.gunOut) return;
    ['off', 'main'].forEach(h => { const it = game.held[h]; if (it && it.type === 'flare') release(game, h); else if (it && it.type === 'melee') MELEE.release(game, h); });
    game.twoHand = false;
    const head = game.el.camera.getWorldPosition(V());
    state.back = { x: head.x, z: head.z };
    HELI.aboard = true;
    state.fix = null;
    fade(game);
    game.stance = 0; game.drop = 0;
    SFX.touch(game, 300);
  };
  const leave = (game, alive) => {
    if (!HELI.aboard) return;
    HELI.aboard = false;
    fade(game);
    ['off', 'main'].forEach(h => drop(game, h));
    deck.visible = false;
    if (alive && state && state.back) game.teleport(state.back.x, WOODS.height(state.back.x, state.back.z), state.back.z);
  };
  const end = game => {
    leave(game, game.woods && !game.replay && game.me.alive !== false && !game.spectating);
    state = null;
    stopSound();
    heli.visible = shadow.visible = flare.visible = button.mesh.visible = beam.visible = dot.visible = false;
  };

  const fireFlare = game => {
    const held = holder(game), mesh = game.held[held].mesh;
    mesh.updateWorldMatrix(true, false);
    const from = mesh.localToWorld(V().set(0, 0.06, -0.2));
    // no call if the helicopter cannot be brought in: wrong map, already used, or its models are not loaded
    const ready = models.Heli && models.Minigun && models.SpadeGrips;
    if (!(ready && game.woods && game.inArena && game.playing) || state || called === game.roundStart) { SFX.touch(game, 180, 0.35); game.pulse(held, 0.25, 40); return; }
    called = game.roundStart;
    const dir = V().set(0, 0, -1).applyQuaternion(mesh.getWorldQuaternion(Q()));
    dir.y = Math.max(dir.y, 0.35);                  // it always climbs
    flare.position.copy(from);
    flare.visible = true;
    const start = Math.random() * Math.PI * 2;
    let ground = 0;
    for (let k = 0; k < 24; k++) ground = Math.max(ground, WOODS.height(Math.cos(k / 24 * Math.PI * 2) * RADIUS, Math.sin(k / 24 * Math.PI * 2) * RADIUS));
    state = { t: 0, start: start, height: ground + HEIGHT, vel: dir.normalize().multiplyScalar(30), age: 0 };
    SFX.touch(game, 90, 1); SFX.touch(game, 900, 0.5);
    game.pulse(held, 1, 120);
    BOTS.noise(from.x, from.z, 120, game.me);
    note.mesh.visible = true;
    noteLeft = 3.5;
    startSound();
    state.seat = true;          // and you are taken straight to the gun
  };

  // ---------- the door gun ----------
  const glove = (game, h) => game.myHands && game.myHands[h === 'off' ? 1 : 0].group;
  const drop = (game, h) => {                       // let go: the hand goes back on its controller
    on[h] = null;
    const g = glove(game, h), home = g && g.userData.home;
    if (!home) return;
    home.parent.add(g);
    g.position.copy(home.p); g.quaternion.copy(home.q); g.scale.copy(home.s);
    delete g.userData.home;
  };
  const handle = (game, h, k) => {                  // close a hand round a handle
    on[h] = k;
    const g = glove(game, h);
    if (h === 'off') game.handGoal = null;        // nothing else moves this hand while it is on the gun
    if (g) {
      g.userData.home = { parent: g.parent, p: g.position.clone(), q: g.quaternion.clone(), s: g.scale.clone() };
      gun.add(g);
      g.position.set(k * HANDLE, -0.01, BACK);
      g.quaternion.setFromEuler(new THREE.Euler(0.15, 0, 0));
      g.scale.set(1, 1, 1);
    }
    SFX.touch(game, 420);
    game.pulse(h, 0.5, 40);
  };

  const doorGun = (game, dt) => {
    gun.updateWorldMatrix(true, false);
    ['off', 'main'].forEach(h => {
      const down = !!game.grips[h];
      if (down && !was[h] && on[h] === null && !game.menuOpen) {
        const at = NADE.handAt(game, h), other = on[NADE.other(h)];
        let best = null, near = 0.3;
        [-1, 1].forEach(k => {
          const d = gun.localToWorld(V().set(k * HANDLE, 0, BACK)).distanceTo(at);
          if (k !== other && d < near) { near = d; best = k; }
        });
        if (best !== null) handle(game, h, best);
      } else if (!down && on[h] !== null) drop(game, h);
      was[h] = down;
    });

    // the gun swings on its pivot: push the handles one way and the barrels go the other
    const hands = ['off', 'main'].filter(h => on[h] !== null);
    mount.updateWorldMatrix(true, false);
    if (hands.length) {
      const mid = V(), turn = gun.quaternion;
      hands.forEach(h => {
        const p = mount.worldToLocal(NADE.handAt(game, h));
        if (hands.length === 1) p.sub(V().set(on[h] * HANDLE, 0, 0).applyQuaternion(turn));
        mid.addScaledVector(p, 1 / hands.length);
      });
      const d = mid.negate().normalize();
      const yaw = THREE.MathUtils.clamp(Math.atan2(d.z, d.x), -1.1, 1.1), pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)), -1.0, 0.4);
      const want = Q().setFromEuler(new THREE.Euler(pitch, Math.atan2(-Math.cos(yaw), -Math.sin(yaw)), 0, 'YXZ'));
      gun.quaternion.slerp(want, 1 - Math.exp(-dt * 18));
    }
    const firing = hands.some(h => game.analog[h].trigger > 0.5) && !game.menuOpen;
    spin += ((firing ? 40 : 0) - spin) * Math.min(1, dt * 6);
    barrels.rotation.z += spin * dt;
    const now = performance.now();
    if (!firing || now < nextShot || spin < 20) return;
    nextShot = now + 60;
    mount.updateWorldMatrix(true, true);
    const q = gun.getWorldQuaternion(Q()), muzzle = gun.localToWorld(V().set(0, 0, -0.62));
    const vel = V().set((Math.random() - 0.5) * 0.024, (Math.random() - 0.5) * 0.024, -1).applyQuaternion(q).multiplyScalar(700);
    const mesh = new THREE.Mesh(tracerGeo, tracerMat);
    mesh.position.copy(muzzle);
    mesh.lookAt(muzzle.clone().add(vel));
    game.el.object3D.add(mesh);
    game.bullets.push({ path: [muzzle.clone()], origin: muzzle.clone(), dir0: vel.clone().normalize(), weapon: 8, ammo: 0, age: 0, pos: muzzle.clone(), vel: vel, mesh: mesh, life: 1.5, damage: 30, pierce: false, practice: false, drop: 9.81 });
    flash.visible = true;
    puff = 0.04;
    hands.forEach(h => game.pulse(h, 0.5, 40));
    game.me.firedAt = now;
    if ((state.shots = (state.shots || 0) + 1) % 2) SFX.shot(game, 8);
  };
  let tracerGeo, tracerMat, flash;

  const holder = game => ['off', 'main'].find(h => game.held[h] && game.held[h].type === 'flare');
  const pose = mesh => { mesh.position.set(0, -0.015, -0.02); mesh.rotation.set(-0.55, 0, 0); };
  const release = (game, hand) => {
    const mesh = game.held[hand].mesh;
    NADE.clear(game, hand);
    mesh.removeFromParent();
    SFX.touch(game, 260);
    return true;
  };

  return {
    aboard: false, pose, release,
    state: () => state,

    setup: function (game) {
      ['Heli', 'Minigun', 'Flaregun', 'SpadeGrips', 'P_holo'].forEach(n => load(game, n));
      flareGun = model('Flaregun', new THREE.Group());
      beltGun = model('Flaregun', new THREE.Group());
      beltGun.position.set(-0.14, -0.4, 0.2);
      beltGun.rotation.set(-Math.PI / 2, 0, 0);
      game.body.torso.add(beltGun);

      heli = new THREE.Group();
      const air = model('Heli', new THREE.Group());
      heli.add(air);
      mount = new THREE.Group();
      mount.position.set(...PIVOT);
      gun = model('Minigun', new THREE.Group());
      gun.rotation.y = -Math.PI / 2;
      const grips = model('SpadeGrips', new THREE.Group());
      grips.position.z = BACK;
      const sight = model('P_holo', new THREE.Group());
      sight.position.set(...SIGHT);
      sight.add(OPTICS.reticle('holo'));
      const steel = new THREE.MeshStandardMaterial({ color: '#23262a', metalness: 0.4, roughness: 0.6 });
      const bar = (a, b, r, into) => {               // a strut from a to b
        const from = V().set(...a), along = V().set(...b).sub(from), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, along.length(), 8), steel);
        m.position.copy(from).addScaledVector(along, 0.5);
        m.quaternion.setFromUnitVectors(V().set(0, 1, 0), along.normalize());
        into.add(m);
      };
      const riser = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.06), steel);
      riser.position.set(0, SIGHT[1] - 0.08, SIGHT[2]);
      gun.add(grips, riser, sight);
      // the door gun's laser: a small box under the barrels, and a beam three times as thick as a rifle's. Always on
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.09), steel);
      box.position.set(0, -0.068, -0.36);
      gun.add(box);
      const red = () => new THREE.MeshBasicMaterial({ color: '#ff2a20', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 1, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5), red());
      dot = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), red());
      beam.frustumCulled = false;
      beam.visible = dot.visible = false;
      game.el.object3D.add(beam, dot);
      // the pintle: a post up from the cabin floor to the pivot
      bar([1.45, 1.05, 0.4], [PIVOT[0], PIVOT[1] - 0.09, PIVOT[2]], 0.035, heli);
      // your platform in the door, with a waist rail behind you and uprights holding it
      deck = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.9), steel);
      plate.position.set(1.08, -0.025, 0.4);
      deck.add(plate);
      [-0.03, 0.83].forEach(z => bar([0.68, 0, z], [0.68, 0.95, z], 0.022, deck));
      bar([0.68, 0.95, -0.03], [0.68, 0.95, 0.83], 0.022, deck);
      deck.visible = false;
      heli.add(deck);
      mount.add(gun);
      flash = glow('#ffcf70', 0.35, true);
      flash.position.set(0, 0, -0.68);
      flash.visible = false;
      gun.add(flash);
      heli.add(mount);
      [['#ff3020', 1.5], ['#30ff60', -1.5]].forEach(([c, x]) => { const l = glow(c, 0.5, true); l.position.set(x, 1.6, 0.4); heli.add(l); });
      tracerGeo = new THREE.BoxGeometry(0.03, 0.03, 1.6);
      tracerMat = new THREE.MeshBasicMaterial({ color: '#ffd27a' });

      shadow = new THREE.Mesh(new THREE.CircleGeometry(6, 20), new THREE.MeshBasicMaterial({ color: '#0a0e14', transparent: true, opacity: 0.3, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      flare = new THREE.Group();
      flare.add(glow('#ff3a20', 3.2, true, 0.85), glow('#fff0c0', 0.6, true));
      for (let k = 0; k < 40; k++) { const s = glow('#b86a60', 0.5, false, 0); s.userData.life = 0; s.visible = false; smoke.push(s); }
      button = panel(1.4, 0.3, {});
      button.mesh.scale.setScalar(0.3);
      note = panel(1.6, 0.22, {});
      note.mesh.scale.setScalar(0.24);
      note.setAttribute('value', 'HELICOPTER INBOUND');
      heli.visible = shadow.visible = flare.visible = button.mesh.visible = note.mesh.visible = false;
      game.el.object3D.add(heli, shadow, flare, button.mesh, note.mesh, ...smoke);
    },

    // grip at the back of your belt
    grab: function (game, hand, add, far) {
      if (!heli || game.out || game.spectating || game.held[hand] || PACKS.kit(game) !== 'heli' || holder(game)) return;
      if (hand === 'off' && game.offBusy()) return;
      add(far(beltGun.getWorldPosition(V()), 0.16), () => {
        NADE.put(game, hand, { type: 'flare', armed: false, mesh: flareGun });
        trigWas = true;
        SFX.touch(game, 420);
        return true;
      });
    },

    tick: function (game, delta) {
      if (!heli) return;
      const dt = Math.min(delta, 50) / 1000;
      // your standing height: the highest your headset has been lately, so crouching to fire the flare does not count
      if (!HELI.aboard) {
        const now = performance.now(), tall = game.el.camera.el.object3D.position.y;
        heights = heights.filter(x => now - x[0] < 8000);
        if (!heights.length || now - heights[heights.length - 1][0] > 250) heights.push([now, tall]);
        else heights[heights.length - 1][1] = Math.max(heights[heights.length - 1][1], tall);
        stature = THREE.MathUtils.clamp(Math.max(...heights.map(x => x[1])), 0.9, 2.1);
      }
      const held = holder(game);
      beltGun.visible = PACKS.kit(game) === 'heli' && !held && !game.out;
      const trig = held ? game.analog[held].trigger > 0.6 : false;
      if (trig && !trigWas && !game.menuOpen) fireFlare(game);
      trigWas = trig;
      if (flash.visible && (puff -= dt) <= 0) flash.visible = false;

      // floating words just below your eye line
      const cam = game.el.camera, eye = cam.getWorldPosition(V()), ahead = V().set(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(Q()));
      ahead.y = 0; ahead.normalize();
      if (noteLeft > 0) {
        noteLeft -= dt;
        note.mesh.visible = noteLeft > 0;
        note.mesh.position.copy(eye).addScaledVector(ahead, 1.4).y -= 0.25;
        note.mesh.lookAt(eye);
      }
      smoke.forEach(s => {
        if (s.userData.life <= 0) return;
        s.userData.life -= dt;
        s.material.opacity = Math.max(0, s.userData.life / 2.5) * 0.5;
        s.scale.setScalar(0.5 + (2.5 - s.userData.life) * 0.8);
        s.visible = s.userData.life > 0;
      });

      if (!state) return;
      if (state.seat) { state.seat = false; board(game); }
      if (!game.woods || !game.playing || game.replay || game.roundStart !== called) { end(game); return; }
      state.t += dt;
      // the flare: up fast, then drifting down on its little parachute
      if ((state.age += dt) < 14) {
        state.vel.multiplyScalar(Math.exp(-dt * 0.7));
        state.vel.y -= 7 * dt;
        state.vel.y = Math.max(state.vel.y, -1.5);
        flare.position.addScaledVector(state.vel, dt);
        flare.children[0].material.opacity = 0.65 + Math.random() * 0.35;
        if ((state.smoke = (state.smoke || 0) - dt) <= 0) {
          state.smoke = 0.12;
          const s = smoke.find(x => x.userData.life <= 0);
          if (s) { s.position.copy(flare.position); s.userData.life = 2.5; }
        }
      } else flare.visible = false;

      if (state.t >= IN + ORBIT + OUT) { end(game); return; }
      const at = path(state.t);
      heli.visible = shadow.visible = true;
      heli.position.copy(at.p);
      heli.rotation.set(0, at.yaw, 0);
      heli.updateMatrixWorld(true);
      if (!rotor && gun.getObjectByName('barrels')) { rotor = heli.getObjectByName('rotor'); tail = heli.getObjectByName('tail'); barrels = gun.getObjectByName('barrels'); }
      if (!rotor || !barrels) { rotor = null; return; }
      rotor.rotation.y += dt * 27;
      tail.rotation.x += dt * 45;
      shadow.position.set(at.p.x, WOODS.height(at.p.x, at.p.z) + 0.2, at.p.z);
      hear(game);
      // the laser follows the barrels and stops at whatever they are pointing at
      mount.updateWorldMatrix(true, true);
      const from = gun.localToWorld(V().set(0, -0.068, -0.41)), aim = V().set(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(Q()));
      const reach = Math.min(200, WOODS.ray(from, aim, 200));
      beam.position.copy(from);
      beam.quaternion.copy(gun.getWorldQuaternion(Q()));
      beam.scale.z = reach;
      dot.position.copy(from).addScaledVector(aim, reach);
      dot.scale.setScalar(0.03 + reach * 0.004);
      beam.visible = dot.visible = true;

      const station = state.t >= IN && state.t < IN + ORBIT;
      if (HELI.aboard && (state.t >= IN + ORBIT || game.me.alive === false || game.spectating)) leave(game, game.me.alive !== false && !game.spectating);

      if (HELI.aboard) {                  // you ride with it: it carries you, and turns you as it turns
        // Line you up with the gunner's anchor once, when you get on. After that only the helicopter moves you, so
        // ducking, leaning and stepping are your own real movements and your hands stay where your controllers are
        const rig = game.rig.object3D;
        if (!state.fix) {
          game.swing(at.yaw - Math.PI / 2 - Math.atan2(-ahead.x, -ahead.z));        // facing out of the door
          const anchor = heli.localToWorld(V().set(EYE[0], EYE[1] - stature, EYE[2])), off = game.headOffset();
          rig.position.set(anchor.x - off.x, anchor.y, anchor.z - off.z);
          state.fix = { p: heli.worldToLocal(rig.position.clone()), yaw: rig.rotation.y - at.yaw };
          deck.position.y = Math.min(EYE[1] - stature, 1.06);
          deck.visible = true;
        }
        rig.position.copy(heli.localToWorld(state.fix.p.clone()));
        rig.rotation.y = at.yaw + state.fix.yaw;
        game.floorY = rig.position.y;
        doorGun(game, dt);
      }

      // the seat button: touch it, or point your hand near it and pull the trigger
      button.mesh.visible = (station || HELI.aboard) && !held && !game.menuOpen && game.me.alive !== false && !game.spectating;
      if (!button.mesh.visible) return;
      const text = HELI.aboard ? 'LEAVE GUN' : 'BACK TO GUN  ' + Math.ceil(IN + ORBIT - state.t) + 's';
      if (button.shown !== text) { button.shown = text; button.setAttribute('value', text); }
      if (HELI.aboard) {
        const back = heli.localToWorld(V().set(EYE[0] + 0.15, PIVOT[1] - 0.15, EYE[2] - 0.6));
        button.mesh.position.copy(back);
      } else button.mesh.position.copy(eye).addScaledVector(ahead, 0.55).y -= 0.42;
      button.mesh.lookAt(eye);
      const touched = ['main', 'off'].some(h => {
        if (on[h] !== null) return false;
        const reach = NADE.handAt(game, h).distanceTo(button.mesh.position);
        return reach < 0.09 || (reach < 0.24 && game.analog[h].trigger > 0.6);
      });
      if (touched && !press) { if (HELI.aboard) leave(game, true); else board(game); }
      press = touched;
    }
  };
})();
