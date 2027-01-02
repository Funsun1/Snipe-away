// The bunker, laid out to the floor plan: 30 m wide. Presets area where you start, the 100 m range in
// front of you, weapon modification to your left, armor to your right, and the entrance stairs behind.
// You face -z when you arrive. All positions are metres; heights are above the bunker floor (LOBBY.y).

// places you can walk: [x0, x1, z0, z1]
const WALK = [[-7.6, 7.6, -1.95, 4.6], [-8.5, -7.5, -0.7, 1.7], [7.5, 8.5, -0.7, 1.7], [-14.5, -8.4, -5.5, 4.6], [8.4, 14.5, -5.5, 4.6]];
const DESKS = [-5.9, -3.2, 3.2, 5.9];
const FURNITURE = [...DESKS.map(x => [x - 0.85, x + 0.85, 0.7, 1.7]),
  [-14.5, -13.9, -5.5, 1.0],                       // parts bench
  [-12.5, -10.3, -1.9, 0.9], [10.3, 12.5, -1.9, 0.9],     // the two middle tables
  [13.8, 14.5, -4.0, 0.4]];                        // armor mannequins
const openAt = (x, z) => WALK.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) && !FURNITURE.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);
const RANGE_END = -103;                            // the back wall: targets stand 100 m from the firing line

const BUNKER = {
  build: function (game) {
    const Y = LOBBY.y, root = new THREE.Group();
    game.el.object3D.add(root);
    game.wing = root;                             // all of it is hidden while you are outside
    const wall = new Batch(), metal = new Batch(), flat = new Batch(), glow = new Batch();

    // ---- baked light: a warm pool under every tube ----
    const lamps = [];
    for (let z = -6; z > -100; z -= 8) [-5, 5].forEach(x => lamps.push([x, z]));
    [-5.5, 0, 5.5].forEach(x => lamps.push([x, 0], [x, 4.2]));
    [-13, -10, 10, 13].forEach(x => lamps.push([x, -4.5], [x, 0], [x, 3.8]));
    lamps.push([-5, -101], [0, -101], [5, -101]);
    const light = (x, y, z) => {
      let pool = 0;
      for (const [lx, lz] of lamps) {
        const dx = x - lx, dz = z - lz;
        if (dx < 4.4 && dx > -4.4 && dz < 4.4 && dz > -4.4) pool = Math.max(pool, 1 - Math.sqrt(dx * dx + dz * dz) / 4.4);
      }
      const h = y - Y, v = (0.34 + 0.9 * pool) * Math.min(1, 0.6 + h * 0.4) * (h > 3.9 ? 0.6 : 1);
      return [v * 1.13, v * 0.99, v * 0.82];
    };
    [wall, metal, flat].forEach(b => { b.light = light; });

    const box = (batch, x, y, z, w, h, d, c, ry, rx, rz) => {
      const n = v => Math.max(1, Math.min(170, Math.round(v / 0.65)));
      batch.add(new THREE.BoxGeometry(w, h, d, n(w), n(h), n(d)), x, Y + y, z, c, ry, rx, rz);
    };
    const cyl = (batch, x, y, z, r, h, c, rx, rz) => batch.add(new THREE.CylinderGeometry(r, r, h, 12), x, Y + y, z, c, 0, rx, rz);
    const lamp = (x, y, z, w, h, d) => glow.add(new THREE.BoxGeometry(w, h, d), x, Y + y, z, '#fff0d0');
    const sign = (x, y, z, turn, w, h, text) => {
      const p = panel(w, h);
      p.mesh.position.set(x, Y + y, z);
      p.mesh.rotation.y = turn;
      root.add(p.mesh);
      p.setAttribute('value', text);
    };
    const holder = (x, y, z, turn) => {
      const g = new THREE.Group();
      g.position.set(x, Y + y, z);
      g.rotation.y = turn;
      root.add(g);
      return { object3D: g };
    };
    const button = (x, y, z, turn, w, h, label, action, wrap) => game.button(holder(x, y, z, turn), 0, 0, 0, w, h, label, action, false, wrap);
    const screen = (x, y, z, turn, w, h, kind) => game.screen(root, x, Y + y, z, w, h, turn, kind);
    const model = (r, x, y, z, turn, scale) => gunModel({ appendChild: e => game.el.appendChild(e) }, r, `${x} ${Y + y} ${z}`, turn)
      .addEventListener('model-loaded', e => { if (scale) e.target.object3D.scale.setScalar(scale); game.lobbyGuns.push(e.target); });

    // ---- shell ----
    const floor = (x0, x1, z0, z1) => {
      box(wall, (x0 + x1) / 2, -0.1, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, '#8a847a');
      box(wall, (x0 + x1) / 2, 4.1, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, '#3f4144');
    };
    floor(-8, 8, RANGE_END, 5);
    floor(-15, -8, -6, 5);
    floor(8, 15, -6, 5);
    // tile joints
    for (let x = -14; x <= 14; x += 2) box(flat, x, 0.004, -0.5, 0.015, 0.006, Math.abs(x) < 8 ? 4 : 11, '#5c574f');
    for (let z = -4; z <= 4; z += 2) [[0, 16], [-11.5, 7], [11.5, 7]].forEach(([x, w]) => { if (z > -2.5 || x) box(flat, x, 0.005, z, w, 0.006, 0.015, '#5c574f'); });

    const C = '#8d8b85';
    // walls along z (at x) and along x (at z); every one gets a dark plinth and a pale cap
    const side = (x, z0, z1) => { box(wall, x, 2, (z0 + z1) / 2, 0.24, 4, z1 - z0, C); box(metal, x, 0.16, (z0 + z1) / 2, 0.3, 0.32, z1 - z0, '#4a4c4e'); };
    const end = (z, x0, x1) => { box(wall, (x0 + x1) / 2, 2, z, x1 - x0, 4, 0.24, C); box(metal, (x0 + x1) / 2, 0.16, z, x1 - x0, 0.32, 0.3, '#4a4c4e'); };
    [-8, 8].forEach(x => {
      side(x, RANGE_END, -1);
      side(x, 2, 5);
      box(wall, x, 3.225, 0.5, 0.24, 1.55, 3, C);                                  // over the doorway
      [-1, 2].forEach(z => box(metal, x, 1.225, z, 0.34, 2.45, 0.12, '#5b6064'));
      box(metal, x, 2.51, 0.5, 0.34, 0.12, 3.12, '#5b6064');
    });
    [-15, 15].forEach(x => side(x, -6, 5));
    end(-6, -15, -8); end(-6, 8, 15);
    end(5, -15, -1.6); end(5, 1.6, 15);
    box(wall, 0, 3.4, 5, 3.2, 1.2, 0.24, C);
    end(RANGE_END, -8, 8);

    // tube lights high on the walls, as in the plan
    const tubeZ = (x, z, face) => { box(metal, x + face * 0.14, 3.35, z, 0.06, 0.14, 1.5, '#2b2e31'); lamp(x + face * 0.19, 3.35, z, 0.05, 0.08, 1.35); };
    const tubeX = (x, z, face) => { box(metal, x, 3.35, z + face * 0.14, 1.5, 0.14, 0.06, '#2b2e31'); lamp(x, 3.35, z + face * 0.19, 1.35, 0.08, 0.05); };
    [-3.6, 3.7].forEach(z => { tubeZ(-15, z, 1); tubeZ(15, z, -1); tubeZ(-8, z, 1); tubeZ(8, z, -1); });
    tubeZ(-15, 0, 1); tubeZ(15, 0, -1);
    [-13, -10, 10, 13].forEach(x => tubeX(x, -6, 1));
    [-6, -3.2, 3.2, 6].forEach(x => tubeX(x, 5, -1));
    for (let z = -6; z > -100; z -= 8) [-1, 1].forEach(k => tubeZ(k * 8, z, -k));
    for (let z = -6; z > -100; z -= 8) [-5, 5].forEach(x => { box(metal, x, 3.96, z, 1.6, 0.08, 0.4, '#222528'); lamp(x, 3.91, z, 1.45, 0.03, 0.3); });

    // ---- firing line ----
    box(metal, 0, 0.5, -2.5, 15.75, 1.0, 0.28, '#34373a');
    box(flat, 0, 1.03, -2.5, 15.75, 0.06, 0.5, '#55585c');
    [-6.25, -3.75, -1.25, 1.25, 3.75, 6.25].forEach((x, i) => {
      box(metal, x + 0.75, 1.1, -2.62, 0.14, 0.08, 0.1, '#1d2023');               // lane monitor, off to one side
      box(metal, x + 0.75, 1.27, -2.64, 0.46, 0.3, 0.04, '#1d2023');
      glow.add(new THREE.BoxGeometry(0.4, 0.24, 0.005), x + 0.75, Y + 1.27, -2.617, '#1d4f7c');
      glow.add(new THREE.BoxGeometry(0.22, 0.012, 0.006), x + 0.72, Y + 1.31, -2.614, '#8fd0ff');
      glow.add(new THREE.BoxGeometry(0.3, 0.012, 0.006), x + 0.75, Y + 1.25, -2.614, '#8fd0ff');
    });
    for (let x = -6; x <= 6; x += 2.4) box(flat, x, 0.008, -14, 0.05, 0.006, 22.6, '#d8d5cc');     // lane lines
    [25, 50, 75, 100].forEach(d => {
      const z = -2.5 - d;
      box(flat, 0, 0.01, z + 0.6, 15.7, 0.006, 0.14, '#c9a227');
      if (d < 100) [-1, 1].forEach(k => sign(k * 7.86, 2.2, z, -k * Math.PI / 2, 1.2, 0.5, d + ' m'));
    });
    sign(0, 3.2, RANGE_END + 0.14, 0, 5, 0.8, 'SHOOTING RANGE  100 m');

    box(metal, 0, 3.75, -2.5, 15.8, 0.35, 0.3, '#54585c');                          // beam over the firing line

    // ---- targets: ten silhouettes at 100 m, three nearer ones by the walls for sidearms ----
    const paper = new THREE.MeshBasicMaterial({ color: '#e9e2cf', fog: false }), ink = new THREE.MeshBasicMaterial({ color: '#17181a', fog: false });
    const frame = new THREE.MeshBasicMaterial({ color: '#2b2d30', fog: false });
    const body = new THREE.Shape();
    [[-0.27, -0.46], [0.27, -0.46], [0.27, 0.04], [0.17, 0.17], [0.07, 0.19], [-0.07, 0.19], [-0.17, 0.17], [-0.27, 0.04]]
      .forEach(([x, y], i) => (i ? body.lineTo(x, y) : body.moveTo(x, y)));
    const silhouette = (x, z) => {
      const t = new THREE.Group();
      const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); t.add(o); };
      add(new THREE.PlaneGeometry(1.0, 1.22), frame, 0, 0, -0.01);
      add(new THREE.PlaneGeometry(0.88, 1.1), paper, 0, 0, 0);
      add(new THREE.ShapeGeometry(body), ink, 0, 0, 0.006);
      add(new THREE.CircleGeometry(0.13, 20), ink, 0, 0.33, 0.008);
      add(new THREE.BoxGeometry(0.07, 1.2, 0.05), frame, 0, -1.2, -0.05);
      t.position.set(x, Y + 1.8, z);
      root.add(t);
      return t;
    };
    game.targets = [];
    for (let i = 0; i < 10; i++) game.targets.push(silhouette(-6.75 + i * 1.5, -102.5));
    [[-6.9, -17.5], [6.9, -32.5], [-6.9, -52.5]].forEach(([x, z]) => game.targets.push(silhouette(x, z)));

    // ---- presets area: desks, game modes, stats screens ----
    DESKS.forEach((x, i) => {
      box(flat, x, 0.9, 1.2, 1.4, 0.07, 0.7, '#3a3d40');
      [-0.62, 0.62].forEach(o => [-0.27, 0.27].forEach(p => box(metal, x + o, 0.45, 1.2 + p, 0.07, 0.9, 0.07, '#222528')));
      box(metal, x, 0.35, 1.2, 1.25, 0.05, 0.55, '#2b2e31');
      if (i === 0 || i === 3) {
        box(metal, x, 1.14, 1.05, 0.44, 0.3, 0.04, '#16181a');
        glow.add(new THREE.BoxGeometry(0.38, 0.24, 0.005), x, Y + 1.14, 1.073, '#1d4f7c');
      } else box(flat, x, 0.97, 1.2, 0.7, 0.06, 0.26, '#1c1e20');
    });
    const back = Math.PI, Z = 4.86;
    button(-6.5, 2.62, Z, back, 1.35, 0.24, 'DEPLOY');
    button(-6.5, 2.23, Z, back, 1.35, 0.34, 'Quick match\n5v5 bots, first to 3', () => game.startMatch(3));
    button(-6.5, 1.83, Z, back, 1.35, 0.34, 'Classic\n5v5 bots, first to 7', () => game.startMatch(7));
    game.skillText = button(-6.5, 1.43, Z, back, 1.35, 0.34, '', () => game.cycleSkill());
    const card = snowCard(1.4, 1.05);
    card.position.set(-4.95, Y + 2.2, Z);
    card.rotation.y = back;
    root.add(card);
    game.buttons.push({ mesh: card, action: () => game.startFFA(), inMenu: false });
    button(-4.95, 1.45, Z, back, 1.4, 0.34, 'Enter snow map\nFree-for-all, 12 bots', () => game.startFFA());
    button(-2.9, 1.9, Z, back, 1.5, 1.0, 'HOW TO PLAY\nGrip over your shoulder: rifle\nGrip at your hip: pistol\nLet go to holster it\nOther hand grip: steady, stims, frags\nOther trigger: mags, slide, bolt, light\nB drops the magazine\nGrenade: grip one on your vest,\npull its pin with your other trigger, throw\nLeft stick click: crouch, prone  Right: laser/light', null, 30);
    screen(2.8, 2.15, 4.8, back, 1.9, 1.1, 'match');
    screen(4.85, 2.15, 4.8, back, 1.9, 1.1, 'map');
    game.board = button(6.85, 2.05, Z, back, 1.7, 1.5, '', null, 38);
    button(-7.86, 1.7, 3.5, Math.PI / 2, 1.4, 0.4, 'Settings', () => game.toggleMenu());
    sign(0, 3.75, -2.33, 0, 1.8, 0.32, 'PRESETS AREA');

    const clock = new THREE.Group();
    clock.position.set(7.85, Y + 2.6, 3.5);
    clock.rotation.y = -Math.PI / 2;
    clock.add(new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: '#f2efe6' })));
    game.hands = [0.17, 0.26].map(len => {
      const pivot = new THREE.Group();
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.025, len, 0.01), new THREE.MeshBasicMaterial({ color: '#222' }));
      hand.position.set(0, len / 2, 0.02);
      pivot.add(hand);
      clock.add(pivot);
      return pivot;
    });
    root.add(clock);

    // plants either side of the stairs
    [-2.05, 2.05].forEach(x => {
      cyl(flat, x, 0.22, 4.55, 0.2, 0.44, '#2e2f31');
      for (let i = 0; i < 9; i++) flat.add(new THREE.ConeGeometry(0.06, 0.55, 5), x + Math.cos(i * 0.7) * 0.11, Y + 0.68 + (i % 3) * 0.08, 4.55 + Math.sin(i * 0.7) * 0.11,
        i % 2 ? '#2f4a2a' : '#3d5c33', 0, Math.sin(i * 0.7) * 0.5, -Math.cos(i * 0.7) * 0.5);
    });

    // ---- the entrance: stairs up to a steel door ----
    for (let i = 0; i < 10; i++) box(wall, 0, (i + 1) * 0.09, 5.15 + i * 0.28, 3, (i + 1) * 0.18, 0.28, i % 2 ? '#6f6c66' : '#7b7871');
    [-1.65, 1.65].forEach(x => box(wall, x, 2.3, 6.6, 0.3, 4.6, 3.2, C));
    box(wall, 0, 4.7, 6.6, 3.6, 0.2, 3.2, '#3f4144');
    box(wall, 0, 3.2, 8.2, 3.2, 2.8, 0.2, C);
    box(metal, 0, 2.9, 8.07, 1.3, 2.2, 0.08, '#4d555c');
    box(flat, 0.45, 2.85, 8.0, 0.06, 0.18, 0.06, '#c9ccd0');
    lamp(0, 4.35, 7.6, 1.2, 0.08, 0.1);
    sign(0, 2.95, 4.86, Math.PI, 1.6, 0.36, 'ENTRANCE');

    // ---- weapon modification: rifles on the far wall, sidearms on the near one ----
    game.shopText = [];
    let n = 0;
    RIFLES.forEach((r, i) => {
      if (r.pistol) return;
      const x = -13.4 + (n % 3) * 1.9, y = n < 3 ? 2.62 : 1.62;
      n++;
      box(metal, x, y, -5.86, 1.75, 0.42, 0.04, '#30343a');
      model(r, x - 0.3, y, -5.74, '0 0 0');
      game.shopText[i] = button(x, y - 0.4, -5.84, 0, 1.3, 0.3, '', () => game.buy(i));
    });
    game.custom = [];
    game.custom[1] = button(-9.6, 1.22, -5.84, 0, 1.3, 0.3, '', () => game.cycle('ammoType', AMMO.length));
    let p = 0;
    RIFLES.forEach((r, i) => {
      if (!r.pistol) return;
      const x = -13.2 + p++ * 1.75;
      box(metal, x, 1.9, 4.85, 1.35, 0.75, 0.05, '#3a3f4a');
      model(r, x + 0.07, 1.95, 4.76, '0 180 0', 2.2);
      game.shopText[i] = button(x, 1.3, 4.84, Math.PI, 1.4, 0.42, '', () => game.buy(i));
    });
    sign(-11.45, 2.62, 4.84, Math.PI, 2.2, 0.35, 'SIDEARMS');
    sign(-11.5, 3.74, -5.84, 0, 3.4, 0.45, 'WEAPON MODIFICATION AREA');

    // the parts bench along the outer wall (built where attach.js puts it, then moved into place)
    const bench = new THREE.Group();
    bench.position.set(-3, 0, -11);
    root.add(bench);
    game.toolRack = bench;
    ATTACH.bench(game, bench, (x, y, z, turn, w, h, text) => {
      const s = panel(w, h);
      s.mesh.position.set(x, Y + y, z);
      s.mesh.rotation.y = turn;
      bench.add(s.mesh);
      s.setAttribute('value', text);
    });
    box(flat, -14.4, 0.93, -2.0, 0.85, 0.09, 5.4, '#8a6a41');
    [-4.6, -2.0, 0.6].forEach(z => [-14.72, -14.08].forEach(x => box(metal, x, 0.45, z, 0.09, 0.9, 0.09, '#53585c')));
    box(flat, -14.86, 1.85, -2.0, 0.04, 1.0, 5.2, '#4d4533');
    for (let i = 0; i < 15; i++) {
      const z = -4.4 + i * 0.34;
      box(metal, -14.81, 1.9, z, 0.035, 0.32 + (i % 3) * 0.08, 0.035, '#b9bec2');
      box(flat, -14.8, 1.68, z, 0.05, 0.16, 0.055, i % 2 ? '#b23a30' : '#1d1e20');
    }
    game.custom[0] = button(-14.82, 3.02, -3.2, Math.PI / 2, 1.5, 0.4, '', () => game.cycle('skin', SKINS.length));
    button(-14.82, 3.02, -1.4, Math.PI / 2, 1.5, 0.4, 'Strip gun', () => { game.save.mods[game.save.rifle] = {}; game.store(); ATTACH.drop(game); ATTACH.fit(game); game.remag(); SFX.ratchet(game); });
    sign(-14.82, 2.75, 1.9, Math.PI / 2, 2.6, 0.55, 'Hold your gun, put a part on it with your free hand,\nthen tighten it: tool on the screws, pull the trigger');

    // the middle table, with field-stripped guns laid out on a mat
    const table = x => {
      box(flat, x, 0.9, -0.5, 1.8, 0.1, 2.4, '#33363a');
      box(flat, x, 0.955, -0.5, 1.55, 0.012, 2.15, '#22252a');
      [-0.78, 0.78].forEach(o => [-1.05, 1.05].forEach(q => box(metal, x + o, 0.43, -0.5 + q, 0.1, 0.86, 0.1, '#222528')));
      box(metal, x, 0.3, -0.5, 1.6, 0.05, 2.2, '#2b2e31');
    };
    table(-11.4);
    [[-11.8, -1.25, 0.05], [-11.15, -0.55, -0.08], [-11.7, 0.15, 0.1]].forEach(([x, z, t]) => {
      box(metal, x, 0.99, z, 0.66, 0.05, 0.07, '#17181a', t);                     // receiver
      box(metal, x + 0.47, 0.99, z, 0.3, 0.025, 0.025, '#2b2d30', t);             // barrel
      box(flat, x - 0.38, 0.99, z + 0.02, 0.2, 0.045, 0.11, '#5a4a33', t);        // stock
      box(metal, x - 0.04, 0.99, z + 0.09, 0.07, 0.045, 0.12, '#17181a', t);      // magazine
      for (let i = 0; i < 6; i++) cyl(flat, x + 0.22 + i * 0.03, 0.975, z + 0.2, 0.008, 0.09, '#c9a14a', Math.PI / 2);
    });
    // red tool chest and crates in the corners
    box(flat, -14.4, 0.55, 3.6, 0.6, 1.1, 1.0, '#8c2f26');
    [0.3, 0.55, 0.8].forEach(y => box(flat, -14.09, y, 3.6, 0.02, 0.025, 0.8, '#c9ccd0'));
    box(flat, -9.0, 0.35, -5.4, 0.7, 0.7, 0.7, '#6a5a3c');

    // ---- armor: shelves of vests and helmets, a table of kit, mannequins ----
    table(11.4);
    const vest = (x, y, z, c) => {
      box(flat, x, y, z, 0.3, 0.34, 0.13, c);
      [-0.09, 0.09].forEach(o => box(flat, x + o, y + 0.21, z, 0.07, 0.1, 0.1, c));
      [-0.08, 0.02, 0.1].forEach(o => box(flat, x + o, y - 0.07, z + 0.085, 0.07, 0.12, 0.04, '#23261f'));
    };
    const helmet = (x, y, z, c) => {
      flat.add(new THREE.SphereGeometry(0.14, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), x, Y + y, z, c);
      box(flat, x, y, z, 0.28, 0.025, 0.28, '#23261f');
    };
    for (let i = 0; i < 8; i++) vest(10.95 + (i % 2) * 0.9, 1.14, -1.35 + Math.floor(i / 2) * 0.57, i % 3 ? '#3d4430' : '#2d3033');
    [1.75, 2.55].forEach(y => box(metal, 11.5, y - 0.24, -5.68, 6.4, 0.05, 0.4, '#3f4240'));
    [9.2, 10.35, 11.5, 12.65, 13.8].forEach((x, i) => { helmet(x, 2.4, -5.68, i % 2 ? '#3d4430' : '#2d3033'); if (i !== 2) vest(x, 1.76, -5.7, i % 2 ? '#2d3033' : '#3d4430'); });
    [8.25, 10, 13, 14.75].forEach(x => box(metal, x, 1.4, -5.68, 0.07, 2.8, 0.4, '#2e3032'));
    game.armorText = button(11.5, 1.75, -5.45, 0, 1.25, 0.34, '', () => game.buyArmor());
    sign(11.5, 3.74, -5.84, 0, 2.4, 0.45, 'ARMOR AREA');
    game.stands = [];
    [[-3.0, false], [-0.6, true]].forEach(([z, red]) => {
      box(metal, 14.35, 0.03, z, 0.7, 0.06, 0.7, '#3f4346');
      const stand = make(game.el, 'entity', { position: `14.35 ${Y + 0.06} ${z}`, rotation: '0 -90 0' });
      stand.object3D.add(makeSoldier(1, null, red, '#8b8a82', 'stand'));
      game.stands.push(stand);
    });
    for (let i = 0; i < 4; i++) {                                                  // lockers
      const z = 1.2 + i * 0.9;
      box(metal, 14.6, 1.1, z, 0.55, 2.2, 0.84, '#56606a');
      box(flat, 14.31, 1.2, z + 0.26, 0.02, 0.2, 0.04, '#d0d3d6');
      [1.75, 1.85, 1.95].forEach(y => box(flat, 14.31, y, z - 0.1, 0.02, 0.03, 0.4, '#24282c'));
    }
    game.custom[2] = button(9.9, 2.15, 4.84, Math.PI, 1.5, 0.34, '', () => game.cycle('tone', TONES.length));
    game.custom[3] = button(11.6, 2.15, 4.84, Math.PI, 1.5, 0.34, '', () => game.cycle('sleeve', SLEEVES.length));
    game.gloveText = button(9.9, 1.7, 4.84, Math.PI, 1.5, 0.34, '', () => { game.save.glove = (game.save.glove + 1) % GLOVES.length; EXTRAS.look(game); });
    game.cutText = button(11.6, 1.7, 4.84, Math.PI, 1.5, 0.34, '', () => { game.save.fingerless = !game.save.fingerless; EXTRAS.look(game); });
    sign(10.75, 2.62, 4.84, Math.PI, 2, 0.35, 'UNIFORM');

    // merge it all into a few meshes. No outdoor haze in here, or the far targets would fade away
    const mesh = (batch, map) => root.add(batch.mesh(new THREE.MeshBasicMaterial(map ? { vertexColors: true, map: surface(map), fog: false } : { vertexColors: true, fog: false })));
    mesh(wall, 'concrete');
    mesh(metal, 'metal');
    mesh(flat);
    mesh(glow);
  }
};
