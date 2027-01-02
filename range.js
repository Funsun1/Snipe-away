// The shooting range: cans, bottles, hanging steel, drop targets, moving boards and the paper silhouettes,
// with their physics, sounds, score and the stats screen. Built from bunker.js; hits come from real rounds.

const RANGE = {
  build: function (game, kit) {
    const Y = LOBBY.y, root = kit.root;
    const mat = color => new THREE.MeshBasicMaterial({ color: color, fog: false });
    const mats = { red: mat('#b8352b'), tin: mat('#c3c9ce'), dark: mat('#2a2d30'), wood: mat('#6d5235'), steel: mat('#e4e6e0'), orange: mat('#d9701f'),
      green: mat('#2f7a45'), amber: mat('#8a5a1e'), white: mat('#e9e2cf'), black: mat('#17181a') };
    const R = game.range = { mats: mats, root: root, list: [], shards: [], shots: 0, hits: 0, score: 0, start: 0, last: 0, key: '' };
    const mesh = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); (parent || root).add(o); return o; };
    const add = (kind, object, extra) => {
      const t = Object.assign({ kind: kind, o: object, pos: object.position.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), a: 0, w: 0, live: false }, extra);
      object.userData.range = t;
      R.list.push(t);
      game.targets.push(object);
      return t;
    };
    const table = (x, z, w) => {
      mesh(new THREE.BoxGeometry(w, 0.06, 0.4), mats.wood, x, Y + 0.87, z);
      [-w / 2 + 0.08, w / 2 - 0.08].forEach(k => mesh(new THREE.BoxGeometry(0.07, 0.87, 0.07), mats.dark, x + k, Y + 0.435, z));
      return { x0: x - w / 2, x1: x + w / 2, z0: z - 0.2, z1: z + 0.2, y: Y + 0.9 };
    };

    // tin cans, 10 m
    const near = table(-3.6, -12.5, 2.8);
    for (let i = 0; i < 8; i++) {
      const can = new THREE.Group();
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.15, 14), i % 2 ? mats.red : mats.green, 0, 0, 0, can);
      [-0.078, 0.078].forEach(y => mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.008, 14), mats.tin, 0, y, 0, can));
      mesh(new THREE.CylinderGeometry(0.0505, 0.0505, 0.03, 14), mats.white, 0, 0.01, 0, can);
      can.position.set(-4.8 + i * 0.34, Y + 0.982, -12.5);
      add('can', can, { table: near, r: 0.08 });
    }
    // bottles, 13 m
    const far = table(3.6, -15.5, 2.8);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Group(), glass = i % 2 ? mats.green : mats.amber;
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 12), glass, 0, 0, 0, b);
      mesh(new THREE.CylinderGeometry(0.018, 0.048, 0.07, 12), glass, 0, 0.135, 0, b);
      mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 10), glass, 0, 0.2, 0, b);
      mesh(new THREE.CylinderGeometry(0.0505, 0.0505, 0.07, 12), mats.white, 0, -0.01, 0, b);
      b.position.set(2.5 + i * 0.44, Y + 1.0, -15.5);
      add('bottle', b, { glass: glass });
    }
    // hanging steel plates, 25 m
    mesh(new THREE.BoxGeometry(3.4, 0.08, 0.08), mats.dark, -1.9, Y + 2.0, -27.5);
    [-3.6, -0.2].forEach(x => mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), mats.dark, x, Y + 1.0, -27.5));
    for (let i = 0; i < 5; i++) {
      const pivot = new THREE.Group(), size = 0.2 - i * 0.022;
      pivot.position.set(-3.2 + i * 0.65, Y + 1.96, -27.5);
      root.add(pivot);
      [-size * 0.55, size * 0.55].forEach(x => mesh(new THREE.BoxGeometry(0.008, 0.52, 0.008), mats.black, x, -0.26, 0, pivot));
      mesh(new THREE.CylinderGeometry(size, size, 0.02, 24).rotateX(Math.PI / 2), i % 2 ? mats.orange : mats.steel, 0, -0.5 - size * 0.8, 0, pivot);
      add('plate', pivot, {});
    }
    // steel targets that fall, 35 m
    mesh(new THREE.BoxGeometry(4.2, 0.9, 0.2), mats.dark, 3.2, Y + 0.45, -37.5);
    for (let i = 0; i < 5; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(1.5 + i * 0.85, Y + 0.9, -37.5);
      root.add(pivot);
      mesh(new THREE.BoxGeometry(0.06, 0.2, 0.03), mats.dark, 0, 0.1, 0, pivot);
      mesh(new THREE.BoxGeometry(0.34, 0.4, 0.025), mats.steel, 0, 0.4, 0, pivot);
      mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 20).rotateX(Math.PI / 2), mats.orange, 0, 0.71, 0, pivot);
      add('drop', pivot, {});
    }
    // boards running on rails, 45 m and 70 m
    [[-47.5, 4.5, 0.9], [-72.5, 5.5, 0.6]].forEach(([z, reach, speed], i) => {
      mesh(new THREE.BoxGeometry(reach * 2 + 1.4, 0.08, 0.12), mats.dark, 0, Y + 0.55, z);
      const b = new THREE.Group();
      mesh(new THREE.BoxGeometry(0.72, 0.9, 0.03), mats.white, 0, 0.5, 0, b);
      mesh(new THREE.CircleGeometry(0.28, 28), mats.black, 0, 0.5, 0.017, b);
      mesh(new THREE.CircleGeometry(0.16, 24), mats.orange, 0, 0.5, 0.019, b);
      mesh(new THREE.BoxGeometry(0.1, 0.12, 0.08), mats.dark, 0, 0, 0, b);
      b.position.set(0, Y + 0.62, z);
      add('mover', b, { reach: reach, speed: speed, phase: i * 2 });
    });

    // stats over the firing line, and the reset buttons
    const cv = canvasTexture(768, 360);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.94), new THREE.MeshBasicMaterial({ map: cv.tex, fog: false, toneMapped: false }));
    screen.position.set(-5, Y + 3.0, -2.3);
    root.add(screen);
    R.cv = cv;
    kit.button(-5, 2.38, -2.3, 0, 1.2, 0.26, 'Reset range', () => RANGE.reset(game));
    kit.button(0, 0.72, -2.33, 0, 0.9, 0.26, 'Reset targets', () => RANGE.reset(game));
    RANGE.draw(game);
  },

  reset: function (game) {
    const R = game.range;
    R.shards.forEach(s => R.root.remove(s.o));
    R.shards = [];
    R.list.forEach(t => {
      t.o.visible = true;
      t.o.rotation.set(0, 0, 0);
      if (t.kind !== 'mover') t.o.position.copy(t.pos);
      t.vel.set(0, 0, 0);
      t.a = t.w = 0;
      t.live = false;
    });
    game.targets.forEach(o => (o.userData.holes || []).splice(0).forEach(h => o.remove(h)));
    R.shots = R.hits = R.score = R.start = R.last = 0;
    game.click(900);
  },

  fired: function (game) {
    const R = game.range;
    if (!R) return;
    R.shots++;
    if (!R.start) R.start = performance.now();
  },

  sound: function (game, kind, at) {
    if (!game.save.sound || !SFX.ctx) return;
    const far = game.el.camera.getWorldPosition(new THREE.Vector3()).distanceTo(at);
    const tone = (hz, t) => Math.sin(6.2832 * hz * t);
    const make = { ping: [0.7, (t, n) => (tone(1900, t) + tone(2870, t) * 0.5) * Math.exp(-t * 7) * 0.4 + n() * Math.exp(-t * 90) * 0.4],
      tink: [0.25, (t, n) => tone(3100, t) * Math.exp(-t * 22) * 0.4 + tone(1250, t) * Math.exp(-t * 30) * 0.4],
      glass: [0.45, (t, n) => n() * Math.exp(-t * 14) * 0.6 + tone(4200, t) * Math.exp(-t * 18) * 0.25],
      paper: [0.12, (t, n) => n() * Math.exp(-t * 60) * 0.5] }[kind];
    SFX.play(game, SFX.render('range_' + kind, make[0], make[1]), Math.min(0.7, 8 / (8 + far)), 0.92 + Math.random() * 0.16);
  },

  // a real round has reached a target
  hit: function (game, object, bl, point) {
    const R = game.range, t = object.userData.range, dir = bl.vel.clone().normalize();
    let points = 0;
    if (!t) {                                        // a paper silhouette: leave a hole where it went through
      const at = object.worldToLocal(point.clone());
      points = Math.hypot(at.x, at.y - 0.33) < 0.13 ? 10 : Math.abs(at.x) < 0.2 && at.y < 0.17 && at.y > -0.4 ? 5 : 1;
      const holes = object.userData.holes = object.userData.holes || [];
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), R.mats.orange);
      hole.position.set(at.x, at.y, 0.014);
      object.add(hole);
      holes.push(hole);
      if (holes.length > 20) object.remove(holes.shift());
      RANGE.sound(game, 'paper', point);
    } else if (t.kind === 'can') {
      points = t.live ? 5 : 10;
      t.live = true;
      t.vel.copy(dir).multiplyScalar(2.2 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.8 + Math.random() * 1.4, 0));
      t.spin.set(Math.random() * 16 - 8, Math.random() * 6 - 3, Math.random() * 16 - 8);
      RANGE.sound(game, 'tink', point);
    } else if (t.kind === 'bottle') {
      points = 10;
      t.o.visible = false;
      for (let i = 0; i < 14; i++) {
        const o = new THREE.Mesh(new THREE.TetrahedronGeometry(0.018 + Math.random() * 0.018), t.glass);
        o.position.copy(t.pos).add(new THREE.Vector3(Math.random() * 0.08 - 0.04, Math.random() * 0.3 - 0.12, Math.random() * 0.08 - 0.04));
        R.root.add(o);
        R.shards.push({ o: o, age: 0, vel: dir.clone().multiplyScalar(1 + Math.random() * 2).add(new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2, Math.random() * 2 - 1)) });
      }
      RANGE.sound(game, 'glass', point);
    } else if (t.kind === 'plate') {
      points = 20;
      t.w += 3.4;
      t.live = true;
      RANGE.sound(game, 'ping', point);
    } else if (t.kind === 'drop') {
      points = t.live ? 0 : 25;
      t.live = true;
      RANGE.sound(game, 'ping', point);
    } else {
      points = 50;
      t.w = 5;
      RANGE.sound(game, 'paper', point);
    }
    R.hits++;
    R.score += points;
    R.last = performance.now();
    if (R.score > (game.save.rangeBest || 0)) { game.save.rangeBest = R.score; game.store(); }
  },

  draw: function (game) {
    const R = game.range;
    const time = R.start && R.last > R.start ? (R.last - R.start) / 1000 : 0;
    const rows = [['Shots fired', R.shots], ['Hits', R.hits], ['Accuracy', R.shots ? Math.round(Math.min(1, R.hits / R.shots) * 100) + '%' : '-'],
      ['Score', R.score], ['Best score', game.save.rangeBest || 0], ['Time taken', time.toFixed(1) + ' s']];
    const key = rows.join();
    if (key === R.key) return;
    R.key = key;
    const g = R.cv.g;
    g.fillStyle = '#0f1418'; g.fillRect(0, 0, 768, 360);
    g.fillStyle = '#1d2a33'; g.fillRect(0, 0, 768, 64);
    g.textBaseline = 'middle';
    g.font = 'bold 36px "Roboto Condensed", sans-serif';
    g.fillStyle = '#5fc0f0'; g.textAlign = 'left'; g.fillText('RANGE RECORD', 28, 34);
    rows.forEach(([a, b], i) => {
      g.textAlign = 'left'; g.fillStyle = '#8c969e'; g.fillText(a, 28, 92 + i * 47);
      g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText(String(b), 740, 92 + i * 47);
    });
    R.cv.tex.needsUpdate = true;
  },

  tick: function (game, time, dt) {
    const R = game.range;
    if (!R || !game.inLobby) return;
    const floor = LOBBY.y;
    R.list.forEach(t => {
      if (t.kind === 'can' && t.live) {
        const p = t.o.position, before = p.y, top = t.table;
        t.vel.y -= 9.81 * dt;
        p.addScaledVector(t.vel, dt);
        t.o.rotation.x += t.spin.x * dt; t.o.rotation.y += t.spin.y * dt; t.o.rotation.z += t.spin.z * dt;
        const onTable = p.x > top.x0 && p.x < top.x1 && p.z > top.z0 && p.z < top.z1 && before >= top.y + 0.05;
        const ground = onTable ? top.y + 0.052 : floor + 0.052;
        if (p.y < ground && t.vel.y < 0) {
          p.y = ground;
          if (t.vel.y < -0.8) RANGE.sound(game, 'tink', p);
          t.vel.y *= -0.35;
          t.vel.x *= 0.7; t.vel.z *= 0.7;
          t.spin.multiplyScalar(0.6);
          if (t.vel.length() < 0.35) { t.live = false; t.o.rotation.set(0, t.o.rotation.y, Math.PI / 2, 'YXZ'); }     // comes to rest on its side
        }
      } else if (t.kind === 'plate' && t.live) {
        t.w += (-19 * Math.sin(t.a) - 0.9 * t.w) * dt;
        t.a += t.w * dt;
        t.o.rotation.x = t.a;
        if (Math.abs(t.a) < 0.01 && Math.abs(t.w) < 0.05) { t.live = false; t.a = t.w = 0; t.o.rotation.x = 0; }
      } else if (t.kind === 'drop' && t.live && t.a > -1.55) {
        t.w -= 22 * dt;
        t.a = Math.max(-1.55, t.a + t.w * dt);
        t.o.rotation.x = t.a;
      } else if (t.kind === 'mover') {
        t.o.position.x = Math.sin(time / 1000 * t.speed + t.phase) * t.reach;
        t.w *= Math.max(0, 1 - 3 * dt);
        t.o.rotation.z = Math.sin(time / 35) * t.w * 0.03;
      }
    });
    R.shards = R.shards.filter(s => {
      s.age += dt;
      s.vel.y -= 9.81 * dt;
      s.o.position.addScaledVector(s.vel, dt);
      if (s.o.position.y < floor + 0.015) { s.o.position.y = floor + 0.015; s.vel.set(0, 0, 0); } else s.o.rotation.x += dt * 9;
      if (s.age < 4) return true;
      R.root.remove(s.o);
      s.o.geometry.dispose();
      return false;
    });
    RANGE.draw(game);
  }
};
