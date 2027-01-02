// Frag grenades and flashbangs: models, holding in either hand, the pin, throwing and bursting.
// States of a grenade: held (safe) -> armed (pin out, still held) -> flying -> gone.
// A grenade let go with its pin still in just drops, harmlessly.

const THROW_POWER = [{ name: 'Gentle', gain: 1.5 }, { name: 'Normal', gain: 2.1 }, { name: 'Strong', gain: 2.7 }, { name: 'Max', gain: 3.4 }];
const THROW_LIMIT = 32;     // m/s

const NADE = {
  // joins the pieces of a model that share a material, so each costs one draw call
  merge: function (group) {
    const sets = new Map();
    group.children.slice().forEach(m => {
      if (!m.isMesh) return;
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      if (!sets.has(m.material)) sets.set(m.material, []);
      sets.get(m.material).push(g);
      group.remove(m);
    });
    sets.forEach((list, material) => {
      const geo = new THREE.BufferGeometry();
      [['position', 3], ['normal', 3], ['uv', 2]].forEach(([name, size]) => {
        const all = new Float32Array(list.reduce((n, g) => n + g.attributes.position.count * size, 0));
        let at = 0;
        list.forEach(g => { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; });
        geo.setAttribute(name, new THREE.BufferAttribute(all, size));
      });
      group.add(new THREE.Mesh(geo, material));
    });
    return group;
  },

  // ---------- models ----------
  label: function (draw) {
    const cv = canvasTexture(512, 256);
    draw(cv.g, cv.w, cv.h);
    return cv.tex;
  },

  material: function (name, color, extra) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.55 }, extra));
    m.name = name;
    DECOR.shine(m);
    return m;
  },

  // pin + pull ring, built so it can be lifted off on its own. Origin = where the pin goes in.
  pin: function () {
    const g = new THREE.Group(), steel = NADE.material('Brushed', '#b9bdc0', { roughness: 0.35 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 8).rotateZ(Math.PI / 2), steel);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0021, 8, 24), steel);
    ring.position.set(0.03, -0.006, 0);
    ring.rotation.y = 0.35;
    g.add(rod, ring);
    return NADE.merge(g);
  },

  model: function (type) {
    if (!NADE.parts) NADE.parts = {};
    const root = new THREE.Group();
    const add = (geo, mat, x, y, z, rz) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.z = rz || 0;
      root.add(m);
      return m;
    };
    const P = NADE.parts;
    if (!P.steel) {
      P.steel = NADE.material('Worn', '#8e918c', { roughness: 0.45 });
      P.dark = NADE.material('Metal', '#3a3d38');
      const speckle = (g, w, h, base) => {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 1800; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,230,0.07)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(160,160,140,0.25)'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 1); }
      };
      P.olive = NADE.material('Paint', '#ffffff', { roughness: 0.65, map: NADE.label((g, w, h) => {
        speckle(g, w, h, '#4e5a2c');
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h * 0.5 - 1, w, 2);          // seam
        g.fillStyle = '#d9b23a'; g.font = 'bold 22px monospace'; g.textAlign = 'center';
        g.fillText('FRAG, DELAY, M67', w * 0.25, h * 0.6);
        g.fillText('LS-56-641', w * 0.25, h * 0.71);
      }) });
      P.can = NADE.material('Paint', '#ffffff', { roughness: 0.55, map: NADE.label((g, w, h) => {
        speckle(g, w, h, '#4d5146');
        g.fillStyle = '#2470c0'; g.fillRect(0, h * 0.44, w, h * 0.13);               // blue band
        [0.22, 0.74].forEach(row => { for (let i = 0; i < 6; i++) {
          const x = (i + 0.5) * w / 6;
          g.fillStyle = '#20221e'; g.beginPath(); g.ellipse(x, h * row, 17, 26, 0, 0, 7); g.fill();
          g.strokeStyle = '#8b8f80'; g.lineWidth = 3; g.stroke();
        } });
        g.fillStyle = '#dcdccf'; g.font = 'bold 18px monospace'; g.textAlign = 'center';
        g.fillText('LOT 27-B   FLASH', w * 0.25, h * 0.5);
        g.fillText('TRAINING USE IN GAME', w * 0.72, h * 0.5);
      }) });
    }
    if (type === 'frag') {
      const ball = new THREE.SphereGeometry(0.037, 28, 20);
      ball.scale(1, 0.96, 1);
      add(ball, P.olive, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.014, 0.016, 0.012, 16), P.olive, 0, 0.038, 0);
      add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.024, 16), P.steel, 0, 0.054, 0);
      add(new THREE.BoxGeometry(0.03, 0.012, 0.018), P.steel, -0.004, 0.068, 0);
    } else {
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.082, 24), P.can, 0, 0, 0);
      [-0.049, 0.049].forEach(y => add(new THREE.CylinderGeometry(0.0255, 0.0255, 0.018, 6), P.dark, 0, y, 0));
      add(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 14), P.steel, 0, 0.068, 0);
    }
    // the safety lever curving down one side
    const lever = new THREE.Group();
    const top = type === 'frag' ? 0.072 : 0.08;
    [[-0.01, top, 0.025, -0.2], [-0.027, top - 0.016, 0.028, -1.0], [-0.04, top - 0.046, 0.04, -1.38], [-0.043, top - 0.084, 0.038, -1.6]].forEach(([x, y, len, a]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.0035, 0.016), type === 'frag' ? P.dark : P.steel);
      m.position.set(type === 'frag' ? x : x * 0.72, y, 0);
      m.rotation.z = -a;
      lever.add(m);
    });
    root.add(NADE.merge(lever));
    NADE.merge(root);
    const pin = NADE.pin();
    pin.position.set(0.006, type === 'frag' ? 0.062 : 0.074, 0.011);
    pin.name = 'pin';
    root.add(pin);
    root.userData.lever = lever;
    return root;
  },

  // ---------- holding ----------
  hands: function (game) { return { off: game.leftEl, main: game.rightEl }; },
  other: hand => hand === 'off' ? 'main' : 'off',
  handAt: (game, hand) => NADE.hands(game)[hand].object3D.getWorldPosition(new THREE.Vector3()),

  setup: function (game) {
    game.grenades = [];
    game.held = { off: null, main: null };
    game.pulled = { off: null, main: null };    // a pin dangling from a hand
    game.trails = { off: [], main: [] };
    game.stock = { frag: 2, flash: 2 };
    // two of each ride on your vest
    const body = game.body;
    body.nades = [['frag', 1], ['flash', -1]].map(([type, side]) => {
      const pouch = new THREE.Group();
      const props = [0, 1].map(k => {
        const m = NADE.model(type);
        m.position.set(side * k * (type === 'frag' ? 0.076 : 0.053), -k * 0.008, -k * 0.022);
        m.scale.setScalar(0.92);
        pouch.add(m);
        return m;
      });
      body.torso.add(pouch);
      return { type: type, side: side, group: pouch, props: props };
    });
    // white-out sphere around your head for flashbangs
    game.whiteout = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }));
    game.whiteout.renderOrder = 999;
    game.whiteout.visible = false;
    game.el.object3D.add(game.whiteout);
    game.flashLeft = 0;
  },

  place: function (game, side, mirror) {
    // frags high on the chest opposite the medical pouch, flashbangs beside the magazines
    const m = mirror ? -1 : 1;
    game.body.nades.forEach(n => { n.group.scale.x = m; n.group.position.set(n.side * m * (n.type === 'frag' ? 0.073 : 0.113), n.type === 'frag' ? -0.222 : -0.36, n.type === 'frag' ? 0.187 : 0.165); });
  },

  put: function (game, hand, nade) {
    game.held[hand] = nade;
    const el = NADE.hands(game)[hand];
    el.object3D.add(nade.mesh);
    if (nade.type === 'c4' || nade.type === 'melee' || nade.type === 'flare' || PACKS.is(nade.type)) {
      if (nade.type === 'c4') C4.pose(nade.mesh, hand); else if (nade.type === 'melee') MELEE.pose(nade.mesh); else if (nade.type === 'flare') HELI.pose(nade.mesh); else PACKS.pose(nade.mesh, hand, nade.type);
      game.trails[hand].length = 0;
      if (game.myHands && hand === 'off') [0, 1, 2, 3].forEach(i => game.myHands[1].curl(i, 0.7));
      NADE.wrap(game, hand, true);
      return;
    }
    nade.mesh.rotation.set(-0.5, hand === 'main' ? Math.PI : 0, 0);
    // against the palm: out from it by half the grenade's width
    const round = nade.type === 'frag' ? 0.033 : 0.026;
    nade.mesh.position.set(0, -(0.014 + round), -0.028).applyEuler(new THREE.Euler(hand === 'main' ? -0.4 : -0.7, 0, 0));
    game.trails[hand].length = 0;
    if (game.myHands && hand === 'off') [0, 1, 2, 3].forEach(i => game.myHands[1].curl(i, 0.95));
    NADE.wrap(game, hand, true);
  },

  // the gun hand normally lives on the gun; show it around the grenade instead
  wrap: function (game, hand, on) {
    if (hand !== 'main' || !game.myHands) return;
    if (on) [0, 1, 2, 3].forEach(i => game.myHands[0].curl(i, 0.95));
    game.seatGunHand();
  },

  clear: function (game, hand) {
    game.held[hand] = null;
    if (hand === 'main') NADE.wrap(game, hand, false);
    else if (game.myHands && !game.twoHand) game.leftPose();
  },

  // the grenade in your other hand, if this hand is right next to it
  swap: function (game, hand) {
    const from = NADE.other(hand), held = game.held[from];
    NADE.clear(game, from);
    NADE.put(game, hand, held);
    SFX.touch(game, 500);
    return true;
  },

  take: function (game, hand, type) {
    if (game.spectating || game.out || game.held[hand] || game.menuOpen || (hand === 'off' && (game.twoHand || game.holding || game.boltBy))) return false;
    if (game.inArena && game.stock[type] <= 0) return false;
    if (game.inArena) game.stock[type]--;
    NADE.put(game, hand, { type: type, mesh: NADE.model(type), armed: false });
    SFX.touch(game, 420);
    return true;
  },

  // trigger on the free hand, next to the ring: pull the pin. Returns true if it used the trigger.
  trigger: function (game, hand) {
    const holder = NADE.other(hand), nade = game.held[holder];
    if (!nade || nade.armed || game.held[hand]) return false;
    const pin = nade.mesh.getObjectByName('pin');
    const at = NADE.handAt(game, hand);
    if (pin.getWorldPosition(new THREE.Vector3()).distanceTo(at) > 0.17) return false;
    nade.armed = true;
    nade.mesh.remove(pin);
    const el = NADE.hands(game)[hand];
    el.object3D.add(pin);
    pin.position.set(-0.02, -0.01, -0.06);
    pin.rotation.set(0, 0, -0.4);
    game.pulled[hand] = { pin: pin, left: 1.1 };
    if (game.myHands) { const h = game.myHands[hand === 'off' ? 1 : 0]; h.curl(0, 1.2); h.thumb(0.6); }
    SFX.ping(game);
    NADE.buzz(game, holder, 0.6, 60);
    return true;
  },

  buzz: function (game, hand, strength, ms) {
    game.pulse(hand, strength, ms);
  },

  // ---------- throwing ----------
  // hand velocity over the last tenth of a second, measured inside the rig so walking does not count
  velocity: function (game, hand) {
    const t = game.trails[hand];
    if (t.length < 2) return new THREE.Vector3();
    const last = t[t.length - 1];
    let best = new THREE.Vector3();
    for (let i = 0; i < t.length - 1; i++) {
      const dt = (last.t - t[i].t) / 1000;
      if (dt < 0.03) break;
      const v = last.p.clone().sub(t[i].p).divideScalar(dt);
      if (v.length() > best.length()) best = v;      // the quickest part of the swing
    }
    return best.applyQuaternion(game.rig.object3D.quaternion);
  },

  release: function (game, hand) {
    const nade = game.held[hand];
    if (!nade) return false;
    if (nade.type === 'c4') return C4.release(game, hand);
    if (PACKS.is(nade.type)) return PACKS.release(game, hand);
    if (nade.type === 'melee') return MELEE.release(game, hand);
    if (nade.type === 'flare') return HELI.release(game, hand);
    const pos = nade.mesh.getWorldPosition(new THREE.Vector3());
    const quat = nade.mesh.getWorldQuaternion(new THREE.Quaternion());
    const vel = NADE.velocity(game, hand);
    const speed = vel.length();
    if (speed > 0.8) vel.multiplyScalar(THROW_POWER[game.save.throwPower].gain);    // slow hands just drop it
    vel.clampLength(0, THROW_LIMIT);
    NADE.clear(game, hand);
    nade.mesh.parent.remove(nade.mesh);
    nade.mesh.position.copy(pos);
    nade.mesh.quaternion.copy(quat);
    game.el.object3D.add(nade.mesh);
    // start from the head if your hand is through a wall
    const head = game.el.camera.getWorldPosition(new THREE.Vector3());
    const out = pos.clone().sub(head);
    const ray = new THREE.Ray(head, out.clone().normalize()), hit = new THREE.Vector3();
    if (NADE.boxes(game).some(b => ray.intersectBox(b, hit) && hit.distanceTo(head) < out.length()) || !NADE.open(game, pos.x, pos.z)) nade.mesh.position.copy(head).y -= 0.25;
    if (nade.armed) nade.mesh.userData.lever.visible = false;
    Object.assign(nade, {
      vel: vel, arena: game.inArena, fuse: nade.armed ? (nade.type === 'frag' ? 3.5 : 2.3) : 2.5,
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, -1).normalize().multiplyScalar(3 + speed * 2.5)
    });
    game.grenades.push(nade);
    SFX.touch(game, 250, 0.4);
    return true;
  },

  // solid boxes that a grenade bounces off
  boxes: function (game) {
    const me = game.rig.object3D.position;
    if (game.woods) return [];             // the snow map is tested against its real shapes instead
    if (me.y > -100) {
      if (!game.arenaBoxes) game.arenaBoxes = game.walls.map(w => new THREE.Box3().setFromObject(w.object3D));
      return game.arenaBoxes;
    }
    if (!game.bunkerBoxes) {
      const Y = LOBBY.y, box = (x0, x1, y0, y1, z0, z1) => new THREE.Box3(new THREE.Vector3(x0, Y + y0, z0), new THREE.Vector3(x1, Y + y1, z1));
      game.bunkerBoxes = [box(-6, 6, 0, 1.06, -5.22, -4.78), box(-1.1, 1.1, 0, 0.93, 9.82, 11.08), box(-11.85, -10.97, 0, 0.98, 6.9, 11.3)];
    }
    return game.bunkerBoxes;
  },

  // is this spot inside the bunker (rooms and doorways)? Outdoors is always open.
  open: function (game, x, z) {
    if (game.rig.object3D.position.y > -100) return true;
    return [[-7.9, 7.9, -102.9, 4.9], [-8.2, -7.8, -0.9, 1.9], [7.8, 8.2, -0.9, 1.9], [-14.9, -8.1, -5.9, 4.9], [8.1, 14.9, -5.9, 4.9]]
      .some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);
  },

  physics: function (game, n, dt) {
    const p = n.mesh.position, R = 0.038, indoors = p.y < -100;
    const boxes = NADE.boxes(game);
    const steps = Math.max(1, Math.ceil(n.vel.length() * dt / 0.05));    // small steps: nothing passes through
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      n.vel.y -= 9.8 * h;
      ['x', 'y', 'z'].forEach(axis => {
        const before = p[axis];
        p[axis] += n.vel[axis] * h;
        let hit = boxes.some(b => p.x > b.min.x - R && p.x < b.max.x + R && p.y > b.min.y - R && p.y < b.max.y + R && p.z > b.min.z - R && p.z < b.max.z + R);
        if (indoors) {
          if (axis !== 'y' && !NADE.open(game, p.x, p.z)) hit = true;
          if (axis === 'y' && (p.y < LOBBY.y + R || p.y > LOBBY.y + 4 - R)) hit = true;
        } else if (game.woods) {
          if (axis === 'y' && p.y < WOODS.height(p.x, p.z) + R) hit = true;
          const moved = p[axis] - before;
          if (!hit && moved) {
            const from = p.clone(), dir = new THREE.Vector3();
            from[axis] = before;
            dir[axis] = Math.sign(moved);
            hit = WOODS.ray(from, dir, Math.abs(moved) + R) < Math.abs(moved) + R;
          }
        } else if (axis === 'y' && before >= R - 0.01 && p.y < R && Math.abs(p.x) < 15.2 && Math.abs(p.z) >= 1.8 && Math.abs(p.z) <= 52.2) hit = true;
        if (!hit) return;
        p[axis] = before;
        const speed = Math.abs(n.vel[axis]);
        if (speed > 1.2) SFX.touch(game, axis === 'y' ? 300 : 380, Math.min(0.5, speed / 20));
        n.vel[axis] *= -(axis === 'y' ? 0.38 : 0.45);
        if (axis === 'y') {
          if (speed < 1) n.vel.y = 0;
          n.vel.x *= 0.82;
          n.vel.z *= 0.82;
          n.rolling = true;
        }
      });
    }
    if (n.rolling && Math.abs(n.vel.y) < 0.3) {       // roll and slow down on the floor
      const drag = Math.exp(-dt * 1.6);
      n.vel.x *= drag;
      n.vel.z *= drag;
      n.spin.set(n.vel.z, 0, -n.vel.x).multiplyScalar(1 / R);
    }
    const turn = n.spin.length() * dt;
    if (turn > 0.0001) n.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(n.spin.clone().normalize(), turn));
  },

  burst: function (game, n) {
    const at = n.mesh.position.clone(), frag = n.type === 'frag';
    const head = game.el.camera.getWorldPosition(new THREE.Vector3());
    const distance = head.distanceTo(at);
    SFX.boom(game, distance, !frag);
    if (frag && game.woods) DESTRUCT.blast(at, 3);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8),
      new THREE.MeshBasicMaterial({ color: frag ? '#ffa030' : '#ffffff', transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    ball.position.copy(at);
    game.el.object3D.add(ball);
    game.grenades.push({ type: 'fire', mesh: ball, fuse: 0.18 });
    for (let i = 0; i < (frag ? 12 : 5); i++) {
      const p = game.fx.smoke[game.fx.nextPuff];
      game.fx.nextPuff = (game.fx.nextPuff + 1) % game.fx.smoke.length;
      p.sprite.position.copy(at);
      p.vel.set(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(3);
      p.age = 0; p.life = 1.6; p.size = 0.35; p.alpha = 0.6;
      p.sprite.visible = true;
    }
    // a flashbang blinds and deafens you if you can see it
    if (!frag) {
      const to = at.clone().sub(head);
      const ray = new THREE.Ray(head, to.clone().normalize()), hit = new THREE.Vector3();
      const hidden = NADE.boxes(game).some(b => ray.intersectBox(b, hit) && hit.distanceTo(head) < distance - 0.1);
      const facing = game.el.camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize());
      const strength = hidden ? 0 : Math.max(0, 1 - distance / 18) * (facing > 0.2 ? 1 : 0.4);
      if (strength > 0.05) {
        game.flashPeak = (game.save.softFlash ? 0.45 : 0.97) * Math.min(1, strength * 1.5);
        game.flashTime = game.flashLeft = 0.8 + strength * 2.2;
        SFX.deafen(game, strength);
      }
    }
    if (!n.arena || !game.playing) return;
    BOTS.noise(at.x, at.z, frag ? 110 : 60, game.me);
    game.bots.filter(b => b.team !== 'blue' && b.alive).forEach(b => {
      const d = b.el.object3D.position.clone().add(new THREE.Vector3(0, 1, 0)).distanceTo(at);
      if (frag && d < 7 && game.playing && b.alive) {
        const point = b.el.object3D.position.clone().add(new THREE.Vector3(0, 0.9, 0));
        game.damage(b, game.me, 150 - d * 18, false, { point: point, dir: point.clone().sub(at).normalize(), blast: true });
      } else if (!frag && d < 12 && b.ai) { b.ai.react = b.ai.next = performance.now() + 4500; b.ai.sees = false; b.ai.aware.clear(); }
    });
  },

  tick: function (game, time, delta) {
    if (!game.grenades) return;
    const dt = Math.min(delta, 50) / 1000;
    ['off', 'main'].forEach(hand => {
      const trail = game.trails[hand];
      trail.push({ t: time, p: game.rig.object3D.worldToLocal(NADE.handAt(game, hand)) });
      while (trail.length > 2 && time - trail[0].t > 140) trail.shift();
      const dangling = game.pulled[hand];
      if (dangling && (dangling.left -= dt) <= 0) {
        NADE.hands(game)[hand].object3D.remove(dangling.pin);
        game.pulled[hand] = null;
      }
    });
    game.grenades = game.grenades.filter(n => {
      n.fuse -= dt;
      if (n.type === 'fire') {
        n.mesh.scale.multiplyScalar(1 + dt * 14);
        n.mesh.material.opacity = Math.max(0, n.fuse * 4);
      } else NADE.physics(game, n, dt);
      if (n.fuse > 0 && n.mesh.position.y > (n.mesh.position.y < -100 ? -260 : -28)) return true;
      game.el.object3D.remove(n.mesh);
      if (n.type !== 'fire') {
        if (n.armed) NADE.burst(game, n);
        else if (n.arena && game.playing) game.stock[n.type]++;      // never armed, so you keep it
      }
      return false;
    });
    game.body.nades.forEach(n => {
      const left = game.inArena ? game.stock[n.type] : 2;
      n.props.forEach((m, k) => { m.visible = k < left; });
    });
    game.whiteout.visible = game.flashLeft > 0;
    if (game.flashLeft > 0) {
      game.flashLeft -= dt;
      game.el.camera.getWorldPosition(game.whiteout.position);
      game.whiteout.material.opacity = game.flashPeak * Math.min(1, game.flashLeft / (game.flashTime * 0.7));
    }
  }
};
