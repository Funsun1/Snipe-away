// The extra bunker rooms, and walking around them.

const GLOVES = [{ name: 'Bare hands' }, { name: 'Black gloves', color: '#1b1c1e' },
  { name: 'Olive gloves', color: '#4d5534' }, { name: 'Tan gloves', color: '#9a805a' }];

// places you can walk in the bunker: [x0, x1, z0, z1]
const WALK = [[-5.4, 5.4, -4.3, 4.2], [1.02, 1.98, 3.9, 5.9], [-3.55, 3.55, 5.55, 12.55], [-4.7, -3.3, 8.14, 9.46],
  [-10.6, -4.45, 5.55, 12.55], [3.3, 4.7, 8.14, 9.46], [4.45, 11.2, 5.55, 12.55], [-0.68, 0.68, 12.2, 13.8], [-3.35, 3.35, 13.45, 20.4]];
const FURNITURE = [[-1.3, 1.3, 9.6, 11.3],       // the planning table
  [-3.4, -2.4, 3.7, 4.3], [2.5, 3.5, 3.7, 4.3],  // armor mannequins
  [-10.9, -10.4, 5.55, 6.7], [-10.9, -10.4, 11.4, 12.55]];   // workshop cabinets
const openAt = (x, z) => WALK.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) && !FURNITURE.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);

const EXTRAS = {
  room: function (x, z) { return z > 13 ? 'display' : z > 5.1 ? (x < -4 ? 'workshop' : x > 4 ? 'equipment' : 'planning') : 'armory'; },

  walk: function (p, oldX, oldZ) {
    const inside = (x, z, list) => list.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);
    const ok = (x, z) => inside(x, z, WALK) && !inside(x, z, FURNITURE);
    if (ok(p.x, p.z)) return;
    if (!ok(oldX, oldZ)) {          // you stepped into a wall in real life: let the stick bring you back out
      const far = (x, z) => Math.min(...WALK.map(r => Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - z, 0, z - r[3]))));
      if (far(p.x, p.z) < far(oldX, oldZ)) return;
    }
    if (ok(p.x, oldZ)) p.z = oldZ;
    else if (ok(oldX, p.z)) p.x = oldX;
    else { p.x = oldX; p.z = oldZ; }
  },

  // ---------- the new rooms ----------
  build: function (game) {
    const Y = LOBBY.y, root = game.el.object3D;
    const wing = new THREE.Group();
    root.add(wing);
    game.wing = wing;
    const wall = new Batch(), metal = new Batch(), flat = new Batch(), glow = new Batch();
    const lamps = [[0, 7.5], [0, 11], [-8, 7.5], [-8, 11], [8, 7.5], [8, 11], [0, 15.5], [0, 19]];
    const light = (x, y, z) => {
      let pool = 0;
      lamps.forEach(([lx, lz]) => { pool = Math.max(pool, 1 - Math.hypot(x - lx, z - lz) / 4.6); });
      const v = (0.3 + 0.95 * pool) * Math.min(1, 0.6 + (y - Y) * 0.4);
      return [v * 1.13, v * 0.99, v * 0.82];
    };
    [wall, metal, flat].forEach(b => { b.light = light; });
    const box = (batch, x, y, z, w, h, d, c) => {
      const n = v => Math.max(1, Math.min(40, Math.round(v / 0.6)));
      batch.add(new THREE.BoxGeometry(w, h, d, n(w), n(h), n(d)), x, Y + y, z, c);
    };
    const cyl = (batch, x, y, z, r, h, c, rx, rz) => batch.add(new THREE.CylinderGeometry(r, r, h, 12), x, Y + y, z, c, 0, rx, rz);
    const sign = (x, y, z, turn, w, h, text) => {
      const p = panel(w, h);
      p.mesh.position.set(x, Y + y, z);
      p.mesh.rotation.y = turn;
      wing.add(p.mesh);
      p.setAttribute('value', text);
    };

    // floors, ceilings, walls with doorways and rounded corner posts
    [[0, 9.1, 24.4, 8.1], [0, 17.15, 8.2, 8]].forEach(([x, z, w, d]) => {
      box(wall, x, -0.1, z, w, 0.2, d, '#6d6e6a');
      box(wall, x, 4.1, z, w, 0.2, d, '#4a4c4e');
    });
    const run = (axis, at, from, to, gap) => {
      const piece = (a, b, y0, y1) => {
        const mid = (a + b) / 2, len = b - a;
        if (axis === 'x') box(wall, mid, (y0 + y1) / 2, at, len, y1 - y0, 0.18, '#94968e');
        else box(wall, at, (y0 + y1) / 2, mid, 0.18, y1 - y0, len, '#94968e');
      };
      if (!gap) { piece(from, to, 0, 4); return; }
      piece(from, gap[0], 0, 4);
      piece(gap[1], to, 0, 4);
      piece(gap[0], gap[1], 2.45, 4);
      [gap[0], gap[1]].forEach(g => {          // steel door frame
        const x = axis === 'x' ? g : at, z = axis === 'x' ? at : g;
        cyl(metal, x, 1.225, z, 0.11, 2.45, '#5b6064');
      });
      const m = (gap[0] + gap[1]) / 2, len = gap[1] - gap[0] + 0.22;
      if (axis === 'x') box(metal, m, 2.5, at, len, 0.14, 0.26, '#5b6064');
      else box(metal, at, 2.5, m, 0.26, 0.14, len, '#5b6064');
    };
    run('x', 5.2, -12, -6.1); run('x', 5.2, 6.1, 12); run('x', 5.2, -6.1, 6.1, [0.9, 2.1]);
    run('x', 13, -12, -4); run('x', 13, 4, 12); run('x', 13, -4, 4, [-0.8, 0.8]);
    run('x', 21, -4, 4);
    run('z', -12, 5.2, 13); run('z', 12, 5.2, 13);
    run('z', -4, 5.2, 13, [8, 9.6]); run('z', 4, 5.2, 13, [8, 9.6]);
    run('z', -4, 13, 21); run('z', 4, 13, 21);
    lamps.forEach(([x, z]) => {
      box(flat, x, 3.96, z, 1.6, 0.08, 0.46, '#222528');
      glow.add(new THREE.BoxGeometry(1.4, 0.03, 0.32), x, Y + 3.91, z, '#fff3d6');
    });
    [[-11.7, '#6a5246'], [11.7, '#596066']].forEach(([x, c]) => { cyl(metal, x, 3.6, 9.1, 0.09, 7.6, c, Math.PI / 2); cyl(metal, x * 0.99, 3.35, 9.1, 0.035, 7.6, '#2b2d30', Math.PI / 2); });
    [-3.6, 3.6].forEach(x => { box(metal, x, 3.82, 17, 0.45, 0.24, 7.8, '#7c8084'); });

    // ---- workshop: bench, pegboard, cabinets ----
    box(flat, -11.4, 0.93, 9.1, 0.85, 0.09, 4.4, '#8a6a41');
    [7.1, 9.1, 11.1].forEach(z => [-11.72, -11.08].forEach(x => box(metal, x, 0.45, z, 0.09, 0.9, 0.09, '#53585c')));
    box(metal, -11.45, 0.3, 9.1, 0.6, 0.05, 4.1, '#53585c');
    box(flat, -11.87, 1.9, 9.1, 0.05, 1.2, 4, '#5e5238');
    for (let i = 0; i < 12; i++) {                       // tools on the pegboard
      const z = 7.35 + i * 0.32;
      box(metal, -11.82, 1.95, z, 0.035, 0.34 + (i % 3) * 0.08, 0.035, '#b9bec2');
      box(flat, -11.81, 1.72, z, 0.05, 0.16, 0.055, i % 2 ? '#b23a30' : '#1d1e20');
    }
    [6.1, 12.1].forEach(z => {
      box(metal, -11.5, 1.05, z, 0.7, 2.1, 0.9, '#5d6a55');
      [-0.02, 0.02].forEach(o => box(flat, -11.13, 1.1, z + o * 8, 0.02, 0.22, 0.03, '#c9ccd0'));
    });
    sign(-4.12, 2.95, 8.8, -Math.PI / 2, 1.2, 0.4, 'ROOM 02\nWORKSHOP');

    // ---- planning room: table with a map, chairs ----
    box(flat, 0, 0.88, 10.45, 2.2, 0.09, 1.25, '#5a4128');
    [-0.95, 0.95].forEach(x => [9.98, 10.92].forEach(z => box(metal, x, 0.42, z, 0.09, 0.84, 0.09, '#3f4346')));
    box(flat, 0, 0.93, 10.45, 1.6, 0.01, 0.9, '#c8bd9a');
    [[-0.4, 10.3, '#3465a4'], [0.35, 10.6, '#a33b32'], [0.1, 10.25, '#3465a4'], [-0.1, 10.7, '#a33b32']].forEach(([x, z, c]) => cyl(flat, x, 0.975, z, 0.035, 0.08, c));
    [-1.55, 1.55].forEach(x => { box(flat, x, 0.48, 10.45, 0.45, 0.07, 0.45, '#2f3a26'); box(flat, x * 1.13, 0.86, 10.45, 0.07, 0.7, 0.45, '#2f3a26'); box(metal, x, 0.22, 10.45, 0.09, 0.45, 0.09, '#3f4346'); });
    sign(-2.5, 3.2, 5.31, 0, 1.2, 0.4, 'ROOM 03\nPLANNING');
    game.screen(wing, -2.35, Y + 2.1, 12.86, 2.3, 1.2, Math.PI, 'map');
    game.screen(wing, 2.35, Y + 2.1, 12.86, 2.3, 1.2, Math.PI, 'match');

    // ---- equipment room: lockers, grenade shelf, gloves, pistol counter ----
    for (let i = 0; i < 7; i++) {
      const z = 6.1 + i * 0.95;
      box(metal, 11.6, 1.1, z, 0.55, 2.2, 0.88, '#56606a');
      box(flat, 11.31, 1.25, z + 0.28, 0.02, 0.2, 0.04, '#d0d3d6');
      [1.75, 1.85, 1.95].forEach(y => box(flat, 11.31, y, z - 0.1, 0.02, 0.03, 0.4, '#24282c'));
    }
    box(metal, 8, 1.0, 12.65, 3.4, 0.06, 0.5, '#3f4240');
    [6.35, 9.65].forEach(x => box(metal, x, 0.5, 12.65, 0.08, 1.0, 0.45, '#2e3032'));
    for (let i = 0; i < 6; i++) {
      const x = 6.8 + i * 0.48;
      flat.add(new THREE.SphereGeometry(0.075, 12, 8), x, Y + 1.11, 12.65, i < 3 ? '#4b5a32' : '#8a9096');
      cyl(metal, x, 1.2, 12.65, 0.025, 0.06, '#b9a15a');
      box(metal, x + 0.04, 1.19, 12.65, 0.02, 0.09, 0.025, '#5a5f64');
    }
    sign(4.12, 2.95, 8.8, Math.PI / 2, 1.2, 0.4, 'ROOM 04\nEQUIPMENT');
    const button = (x, y, z, turn, w, h, label, action) => {
      const holder = new THREE.Group();
      holder.position.set(x, Y + y, z);
      holder.rotation.y = turn;
      wing.add(holder);
      return game.button({ object3D: holder }, 0, 0, 0, w, h, label, action);
    };
    game.gloveText = button(6.8, 2.2, 12.86, Math.PI, 1.6, 0.45, '', () => { game.save.glove = (game.save.glove + 1) % GLOVES.length; EXTRAS.look(game); });
    game.cutText = button(8.6, 2.2, 12.86, Math.PI, 1.6, 0.45, '', () => { game.save.fingerless = !game.save.fingerless; EXTRAS.look(game); });
    let shelf = 0;
    RIFLES.forEach((r, i) => {
      if (!r.pistol) return;
      const x = 6 + shelf++ * 1.6;
      box(metal, x, 1.9, 5.33, 1.35, 0.75, 0.05, '#3a3f4a');
      gunModel({ appendChild: e => game.el.appendChild(e) }, r, `${x - 0.07} ${Y + 1.95} 5.42`, '0 0 0')
        .addEventListener('model-loaded', e => { e.target.object3D.scale.setScalar(2.2); game.lobbyGuns.push(e.target); });
      game.shopText[i] = button(x, 1.3, 5.33, 0, 1.4, 0.42, '', () => game.buy(i));
    });
    sign(7.6, 2.75, 5.32, 0, 2.2, 0.35, 'SIDEARMS');

    // ---- display room: every weapon on the wall ----
    let left = 0, right = 0;
    RIFLES.forEach(r => {
      const side = r.pistol ? 1 : -1;
      const n = r.pistol ? right++ : left++;
      const z = 15 + n * (r.pistol ? 1.8 : 1.28);
      const y = r.pistol ? 1.7 : 1.15 + (n % 2) * 0.85;
      box(metal, side * 3.88, y, z, 0.05, 0.55, 1.4, '#30343a');
      [-0.3, 0.2].forEach(o => box(flat, side * 3.82, y - 0.13, z + o, 0.1, 0.025, 0.04, '#8a6a41'));
      gunModel({ appendChild: e => game.el.appendChild(e) }, r, `${side * 3.78} ${Y + y} ${z + side * (r.pistol ? 0.07 : 0.32)}`, `0 ${side * 90} 0`)
        .addEventListener('model-loaded', e => { if (r.pistol) e.target.object3D.scale.setScalar(2.2); game.lobbyGuns.push(e.target); });
      sign(side * 3.89, y - 0.38, z, -side * Math.PI / 2, 0.6, 0.15, r.name);
    });
    box(flat, 0, 0.5, 20.4, 1.8, 1.0, 0.6, '#4a3526');
    box(metal, 0, 1.03, 20.4, 1.9, 0.06, 0.7, '#6f7478');
    sign(0, 2.9, 20.89, Math.PI, 2, 0.45, 'ROOM 05\nWEAPON DISPLAY');

    wing.add(wall.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('concrete') })));
    wing.add(metal.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('metal') })));
    wing.add(flat.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
    wing.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));

    ATTACH.bench(game, wing, sign);
    button(-11.83, 2.75, 8.2, Math.PI / 2, 1.5, 0.4, 'Finish', () => game.cycle('skin', SKINS.length));
    button(-11.83, 2.75, 10, Math.PI / 2, 1.5, 0.4, 'Strip gun', () => { game.save.mods[game.save.rifle] = {}; game.store(); ATTACH.drop(game); ATTACH.fit(game); game.remag(); SFX.ratchet(game); });
    sign(-8, 3.0, 12.89, Math.PI, 3, 0.55, 'Hold your gun, put a part on it with your free hand,\nthen tighten it: tool on the screws, pull the trigger');
  },

  setup: function (game) {
    EXTRAS.look(game);
  },

  look: function (game) {
    game.store();
    game.applyLook();
    game.gloveText.setAttribute('value', GLOVES[game.save.glove].name);
    game.cutText.setAttribute('value', game.save.fingerless ? 'Fingerless' : 'Full fingers');
  },

  tick: function (game) {
    // only draw the new rooms and wall guns while you are in the bunker
    game.wing.visible = game.inLobby;
    if (LOOK.outdoors) LOOK.outdoors.visible = !game.inLobby;
    const me = game.rig.object3D.position;
    game.lobbyGuns.forEach(g => { g.object3D.visible = game.inLobby && me.z > 3; });
  }
};
