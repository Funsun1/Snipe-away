// Bunker wing, workbench parts, grenades and chamber check. Loaded before the game script.

const GLOVES = [{ name: 'Bare hands' }, { name: 'Black gloves', color: '#1b1c1e' },
  { name: 'Olive gloves', color: '#4d5534' }, { name: 'Tan gloves', color: '#9a805a' }];

// places you can walk in the bunker: [x0, x1, z0, z1]
const WALK = [[-5.4, 5.4, -4.3, 4.2], [1.15, 1.85, 3.9, 5.9], [-3.55, 3.55, 5.55, 12.55], [-4.7, -3.3, 8.35, 9.25],
  [-10.6, -4.45, 5.55, 12.55], [3.3, 4.7, 8.35, 9.25], [4.45, 11.2, 5.55, 12.55], [-0.45, 0.45, 12.2, 13.8], [-3.35, 3.35, 13.45, 20.4]];
const FURNITURE = [[-1.3, 1.3, 9.6, 11.3]];     // the planning table

// cosmetic parts. Built pointing down -z, the same way as your rifle.
const PARTS = [
  { id: 'suppressor', slot: 'muzzle', name: 'Suppressor' },
  { id: 'brake', slot: 'muzzle', name: 'Muzzle brake' },
  { id: 'foregrip', slot: 'grip', name: 'Foregrip' },
  { id: 'light', slot: 'side', name: 'Accessory box' },
  { id: 'wrap', slot: 'stock', name: 'Cheek wrap' }
];

function buildPart(id) {
  const g = new THREE.Group();
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15 });
  const black = mat('#1c1d20'), steel = mat('#5a5f64'), tan = mat('#8a7552'), glass = mat('#7fb0c8');
  const add = (geo, m, x, y, z, rx) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx || 0;
    g.add(mesh);
  };
  const tube = (r, len, m, z, y) => add(new THREE.CylinderGeometry(r, r, len, 16), m, 0, y || 0, z, Math.PI / 2);
  const box = (w, h, d, m, x, y, z, rx) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx);
  if (id === 'suppressor') {
    tube(0.021, 0.17, black, -0.085);
    [-0.012, -0.03, -0.14, -0.16].forEach(z => tube(0.0225, 0.007, steel, z));
    tube(0.007, 0.002, steel, -0.171);
  } else if (id === 'brake') {
    tube(0.017, 0.07, steel, -0.035);
    [-0.02, -0.038, -0.056].forEach(z => box(0.036, 0.012, 0.009, black, 0, 0, z));
  } else if (id === 'foregrip') {
    box(0.028, 0.012, 0.05, steel, 0, -0.006, 0);
    add(new THREE.CylinderGeometry(0.015, 0.013, 0.078, 12), black, 0, -0.05, 0);
    [-0.03, -0.045, -0.06, -0.075].forEach(y => add(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 12), steel, 0, y, 0));
  } else if (id === 'light') {
    box(0.028, 0.028, 0.065, black, 0, 0, 0);
    box(0.012, 0.012, 0.04, steel, 0, 0.018, 0);
    tube(0.01, 0.006, glass, -0.035);
  } else {
    box(0.046, 0.012, 0.1, tan, 0, 0, 0);
    [-0.04, -0.013, 0.013, 0.04].forEach(z => box(0.048, 0.014, 0.004, black, 0, 0, z));
  }
  return g;
}

// measured on each rifle model so parts sit flush: Bolt Action, Semi Auto, Heavy, Scout
const RIFLE_MOUNTS = [
  { grip: [0, -0.017, -0.37], side: [0.038, 0.014, -0.4], stock: [0, 0.07, 0.19] },
  { grip: [0, -0.01, -0.37], side: [0.036, 0.014, -0.4], stock: [0, 0.066, 0.19] },
  { grip: [0, 0.013, -0.37], side: [0.036, 0.014, -0.4], stock: [0, 0.069, 0.19] },
  { grip: [0, -0.01, -0.31], side: [0.024, 0.008, -0.31], stock: [0, 0.026, 0.19] }
];

const EXTRAS = {
  room: function (x, z) { return z > 13 ? 'display' : z > 5.1 ? (x < -4 ? 'workshop' : x > 4 ? 'equipment' : 'planning') : 'armory'; },

  walk: function (p, oldX, oldZ) {
    const inside = (x, z, list) => list.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);
    const ok = (x, z) => inside(x, z, WALK) && !inside(x, z, FURNITURE);
    if (ok(p.x, p.z)) return;
    if (ok(p.x, oldZ)) p.z = oldZ;
    else if (ok(oldX, p.z)) p.x = oldX;
    else { p.x = oldX; p.z = oldZ; }
  },

  // where each slot sits on a rifle, or null if this gun can't take it
  mount: function (i, slot) {
    const r = RIFLES[i];
    if (slot === 'muzzle') return [r.muzzle[0], r.muzzle[1], r.muzzle[2]];
    if (r.pistol) return slot === 'side' && r.rail ? r.rail : null;
    return RIFLE_MOUNTS[i][slot];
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
      const v = (0.5 + 0.7 * pool) * Math.min(1, 0.65 + (y - Y) * 0.4);
      return [v * 1.05, v, v * 0.93];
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
        .addEventListener('model-loaded', e => { e.target.object3D.scale.setScalar(1.6); game.lobbyGuns.push(e.target); });
      game.shopText[i] = button(x, 1.3, 5.33, 0, 1.4, 0.42, '', () => game.buy(i));
    });
    sign(7.6, 2.75, 5.32, 0, 2.2, 0.35, 'SIDEARMS');

    // ---- display room: every weapon on the wall ----
    let left = 0, right = 0;
    RIFLES.forEach(r => {
      const side = r.pistol ? 1 : -1;
      const n = r.pistol ? right++ : left++;
      const z = 15 + n * (r.pistol ? 1.8 : 1.6);
      const y = r.pistol ? 1.7 : 1.15 + (n % 2) * 0.85;
      box(metal, side * 3.88, y, z, 0.05, 0.55, 1.4, '#30343a');
      [-0.3, 0.2].forEach(o => box(flat, side * 3.82, y - 0.13, z + o, 0.1, 0.025, 0.04, '#8a6a41'));
      gunModel({ appendChild: e => game.el.appendChild(e) }, r, `${side * 3.78} ${Y + y} ${z + side * (r.pistol ? 0.07 : 0.3)}`, `0 ${side * 90} 0`)
        .addEventListener('model-loaded', e => { if (r.pistol) e.target.object3D.scale.setScalar(1.6); game.lobbyGuns.push(e.target); });
      sign(side * 3.89, y - 0.38, z, -side * Math.PI / 2, 0.6, 0.15, r.name);
    });
    box(flat, 0, 0.5, 20.4, 1.8, 1.0, 0.6, '#4a3526');
    box(metal, 0, 1.03, 20.4, 1.9, 0.06, 0.7, '#6f7478');
    sign(0, 2.9, 20.89, Math.PI, 2, 0.45, 'ROOM 05\nWEAPON DISPLAY');

    wing.add(wall.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('concrete') })));
    wing.add(metal.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('metal') })));
    wing.add(flat.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
    wing.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));

    // ---- workbench parts you can pick up ----
    game.bench = PARTS.map((part, k) => {
      const mesh = buildPart(part.id);
      const z = 7.5 + k * 0.8;
      mesh.position.set(-11.2, Y + (part.id === 'foregrip' ? 1.075 : 1.0), z);
      mesh.rotation.y = part.id === 'foregrip' || part.id === 'wrap' || part.id === 'light' ? 0 : Math.PI / 2;
      if (mesh.rotation.y) mesh.position.x -= 0.08;
      wing.add(mesh);
      sign(-10.96, 0.82, z, Math.PI / 2, 0.62, 0.14, part.name);
      return { part: part, mesh: mesh };
    });
    button(-11.83, 2.75, 8.2, Math.PI / 2, 1.5, 0.4, 'Finish', () => game.cycle('skin', SKINS.length));
    button(-11.83, 2.75, 10, Math.PI / 2, 1.5, 0.4, 'Strip gun', () => { game.save.mods[game.save.rifle] = {}; game.store(); EXTRAS.fit(game); });
    sign(-8, 3.0, 12.89, Math.PI, 3, 0.55, 'Grab a part with left grip\nand hold it to its place on your gun');
  },

  setup: function (game) {
    const Y = LOBBY.y;
    game.mods = new THREE.Group();
    document.getElementById('viz').object3D.add(game.mods);
    game.round = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.045, 10).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#d2a84a', metalness: 0.3, roughness: 0.35 }));
    game.round.visible = false;
    document.getElementById('viz').object3D.add(game.round);

    // drill prop for fitting parts
    const drill = new THREE.Group();
    const add = (geo, color, x, y, z) => {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: color }));
      m.position.set(x, y, z);
      drill.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(0.09, 0.05, 0.05), '#d0a020', 0.1, 0, 0);
    add(new THREE.BoxGeometry(0.035, 0.08, 0.035), '#222', 0.12, -0.06, 0);
    game.bit = add(new THREE.BoxGeometry(0.06, 0.012, 0.012), '#c9ccd0', 0.028, 0, 0);
    drill.visible = false;
    document.getElementById('viz').object3D.add(drill);
    game.drill = drill;
    game.drillTime = 0;

    game.grenades = [];
    game.trail = [];
    game.grenadeType = 'frag';
    game.stock = { frag: 2, flash: 2 };
    game.heldGrenade = null;
    const on = (el, name, fn) => el.addEventListener(name, fn);
    on(game.leftEl, 'xbuttondown', () => EXTRAS.take(game));
    on(game.leftEl, 'xbuttonup', () => EXTRAS.throw(game));
    on(game.leftEl, 'thumbstickdown', () => {
      game.grenadeType = game.grenadeType === 'frag' ? 'flash' : 'frag';
      EXTRAS.grenadeNote(game);
    });
    EXTRAS.look(game);
    EXTRAS.fit(game);
  },

  look: function (game) {
    game.store();
    game.applyLook();
    game.gloveText.setAttribute('value', GLOVES[game.save.glove].name);
    game.cutText.setAttribute('value', game.save.fingerless ? 'Fingerless' : 'Full fingers');
  },

  // puts the saved parts on the rifle you are holding
  fit: function (game) {
    if (!game.mods) return;
    const i = game.save.rifle, chosen = game.save.mods[i] || {};
    while (game.mods.children.length) game.mods.remove(game.mods.children[0]);
    Object.keys(chosen).forEach(slot => {
      const at = EXTRAS.mount(i, slot);
      if (!at || !PARTS.some(p => p.id === chosen[slot])) return;
      const mesh = buildPart(chosen[slot]);
      mesh.position.fromArray(at);
      if (RIFLES[i].pistol) mesh.scale.setScalar(slot === 'side' ? 0.6 : 0.65);
      mesh.userData.slot = slot;
      game.mods.add(mesh);
    });
  },

  // left grip near a part: pick it up. returns true if it did
  grab: function (game) {
    if (!game.inLobby) return false;
    const hand = game.handPos();
    const me = game.rig.object3D.position;
    let found = game.bench.find(b => hand.distanceTo(b.mesh.getWorldPosition(new THREE.Vector3())) < 0.16);
    let id = found && found.part.id;
    if (!id && me.x < -8.5) {                // at the bench you can also take parts off your gun
      const on = game.mods.children.find(m => hand.distanceTo(m.getWorldPosition(new THREE.Vector3())) < 0.09);
      if (on) {
        id = game.save.mods[game.save.rifle][on.userData.slot];
        delete game.save.mods[game.save.rifle][on.userData.slot];
        game.store();
        EXTRAS.fit(game);
      }
    }
    if (!id) return false;
    game.carried = { id: id, mesh: buildPart(id) };
    game.leftEl.object3D.add(game.carried.mesh);
    game.click(800);
    return true;
  },

  release: function (game) {
    const carried = game.carried;
    if (!carried) return;
    game.carried = null;
    game.leftEl.object3D.remove(carried.mesh);
    const part = PARTS.find(p => p.id === carried.id), i = game.save.rifle;
    const at = EXTRAS.mount(i, part.slot);
    if (!at) return;
    const spot = game.gun.object3D.localToWorld(new THREE.Vector3().fromArray(at));
    if (game.handPos().distanceTo(spot) > 0.22) return;
    (game.save.mods[i] = game.save.mods[i] || {})[part.slot] = part.id;
    game.store();
    EXTRAS.fit(game);
    game.drill.position.fromArray(at);
    game.drillTime = 0.9;
    game.noise(0.8, 600, 0.25);
  },

  grenadeNote: function (game) {
    const left = game.inArena ? ' x' + game.stock[game.grenadeType] : '';
    game.say((game.grenadeType === 'frag' ? 'Frag grenade' : 'Flashbang') + left + '\nHold X, swing, let go to throw');
  },

  take: function (game) {
    if (game.heldGrenade || game.twoHand || game.carried || game.menuOpen) return;
    const type = game.grenadeType;
    if (game.inArena && game.stock[type] <= 0) { EXTRAS.grenadeNote(game); return; }
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), new THREE.MeshLambertMaterial({ color: type === 'frag' ? '#4b5a32' : '#8a9096' })));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8), new THREE.MeshLambertMaterial({ color: '#b9a15a' }));
    cap.position.y = 0.048;
    mesh.add(cap);
    mesh.position.set(0, 0.02, -0.03);
    game.leftEl.object3D.add(mesh);
    game.heldGrenade = { type: type, mesh: mesh };
  },

  throw: function (game) {
    const held = game.heldGrenade;
    if (!held) return;
    game.heldGrenade = null;
    const pos = held.mesh.getWorldPosition(new THREE.Vector3());
    game.leftEl.object3D.remove(held.mesh);
    const vel = new THREE.Vector3();
    const first = game.trail[0], last = game.trail[game.trail.length - 1];
    if (first && last && last.t > first.t) vel.copy(last.p).sub(first.p).multiplyScalar(1600 / (last.t - first.t));
    vel.clampLength(0, 22);
    if (game.inArena) game.stock[held.type]--;
    held.mesh.position.copy(pos);
    game.el.object3D.add(held.mesh);
    game.grenades.push({ type: held.type, mesh: held.mesh, vel: vel, fuse: held.type === 'frag' ? 3 : 1.8, floor: game.rig.object3D.position.y + 0.06, arena: game.inArena });
  },

  burst: function (game, n) {
    const at = n.mesh.position.clone(), frag = n.type === 'frag';
    game.noise(frag ? 1.1 : 0.4, frag ? 500 : 5000, 1);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8),
      new THREE.MeshBasicMaterial({ color: frag ? '#ffa030' : '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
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
    if (!n.arena || !game.playing) return;
    game.bots.filter(b => b.team === 'red' && b.alive).forEach(b => {
      const d = b.el.object3D.position.clone().add(new THREE.Vector3(0, 1, 0)).distanceTo(at);
      if (frag && d < 6 && game.playing && b.alive) game.damage(b, game.me, 140 - d * 20);
      else if (!frag && d < 12) b.next = Math.max(b.next, performance.now() + 5000);
    });
  },

  tick: function (game, time, delta) {
    if (!game.grenades) return;
    const dt = Math.min(delta, 50) / 1000;
    const me = game.rig.object3D.position;

    // only draw the new rooms and wall guns while you are in the bunker
    game.wing.visible = game.inLobby;
    game.lobbyGuns.forEach(g => { g.object3D.visible = game.inLobby && me.z > 3; });

    // hand positions from the last tenth of a second, for throwing
    game.trail.push({ t: time, p: game.handPos() });
    while (game.trail.length > 2 && time - game.trail[0].t > 100) game.trail.shift();

    game.grenades = game.grenades.filter(n => {
      n.fuse -= dt;
      if (n.type === 'fire') {
        n.mesh.scale.multiplyScalar(1 + dt * 14);
        n.mesh.material.opacity = Math.max(0, n.fuse * 3.8);
      } else {
        const p = n.mesh.position;
        n.vel.y -= 9.8 * dt;
        p.addScaledVector(n.vel, dt);
        const floor = n.arena && Math.abs(p.z) < 2 ? -30 : n.floor;   // the gap between roofs
        if (p.y < floor) { p.y = floor; n.vel.y = Math.abs(n.vel.y) * 0.35; n.vel.x *= 0.65; n.vel.z *= 0.65; }
        if (n.arena && p.y < 2 && game.solids.some(o => Math.abs(p.x - o.x) < o.w - 0.2 && Math.abs(p.z - o.z) < o.d - 0.2)) {
          p.addScaledVector(n.vel, -dt);
          n.vel.x *= -0.35;
          n.vel.z *= -0.35;
        }
        n.mesh.rotation.x += n.vel.length() * dt * 3;
      }
      if (n.fuse > 0) return true;
      game.el.object3D.remove(n.mesh);
      if (n.type !== 'fire') EXTRAS.burst(game, n);
      return false;
    });

    // chamber check: a round shows in the open action while you inspect
    const pistol = RIFLES[game.save.rifle].pistol;
    game.round.position.set(pistol ? 0.014 : 0.022, pistol ? 0.056 : 0.043, pistol ? -0.045 : -0.085);
    game.round.visible = game.fx.inspectTime >= 0 && game.chambered && game.ammo > 0;

    if (game.drillTime > 0) {
      game.drillTime -= dt;
      game.bit.rotation.x += dt * 40;
    }
    game.drill.visible = game.drillTime > 0;
  }
};
