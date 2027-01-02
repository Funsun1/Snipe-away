// The bunker, laid out to the floor plan: 30 m wide. Presets area where you start, the 100 m range in
// front of you, weapon modification to your left, armor to your right, and the entrance behind.
// You face -z when you arrive. All positions are metres; heights are above the bunker floor (LOBBY.y).

// places you can walk: [x0, x1, z0, z1]
const WALK = [[-1.35, 1.35, 4.4, 7.8], [-7.6, 7.6, -1.95, 4.6], [-8.5, -7.5, -0.7, 1.7], [7.5, 8.5, -0.7, 1.7], [-14.5, -8.4, -5.5, 4.6], [8.4, 14.5, -5.5, 4.6]];
const FURNITURE = [[-7.9, -7.4, 2.3, 4.75], [7.4, 7.9, 2.3, 4.75],       // stores cabinets
  [8.9, 12.6, 4.25, 4.9],                          // lockers
  [-14.5, -13.9, -5.5, 1.0],                       // parts wall
  [-11.75, -11.05, -1.15, 0.15], [-11.75, -11.05, 1.05, 1.65],     // weapon stand and tool cart
  [11.0, 11.8, -0.9, -0.1], [13.9, 14.5, -5.5, -3.7]];             // mannequins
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
    lamps.push([-5, -101], [0, -101], [5, -101], [0, 6.6]);
    const light = (x, y, z) => {
      let pool = 0;
      for (const [lx, lz] of lamps) {
        const dx = x - lx, dz = z - lz;
        if (dx < 4.4 && dx > -4.4 && dz < 4.4 && dz > -4.4) pool = Math.max(pool, 1 - Math.sqrt(dx * dx + dz * dz) / 4.4);
      }
      const h = y - Y, v = ((z < -2.6 ? 0.55 : 0.34) + 0.9 * pool) * Math.min(1, 0.6 + h * 0.4) * (h > 3.9 ? 0.6 : 1);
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
    const screen = (x, y, z, turn, w, h, kind, k) => game.screen(root, x, Y + y, z, w, h, turn, kind, k);
    // the guns on the wall are low-detail copies; the ones you hold keep every triangle
    const model = (r, x, y, z, turn, scale) => gunModel({ appendChild: e => game.el.appendChild(e) }, { file: r.file.replace('.glb', '_wall.glb') }, `${x} ${Y + y} ${z}`, turn)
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
    [-3.6, 3.7].forEach(z => { tubeZ(-8, z, 1); tubeZ(8, z, -1); });
    tubeZ(15, 3.7, -1);
    [-6, -3.2, 3.2, 6].forEach(x => tubeX(x, 5, -1));
    for (let z = -6; z > -100; z -= 8) [-1, 1].forEach(k => tubeZ(k * 8, z, -k));
    for (let z = -6; z > -100; z -= 8) [-5, 5].forEach(x => { box(metal, x, 3.96, z, 1.6, 0.08, 0.4, '#222528'); lamp(x, 3.91, z, 1.45, 0.03, 0.3); });

    // ---- firing line ----
    box(metal, 0, 0.5, -2.5, 15.75, 1.0, 0.28, '#34373a');
    box(flat, 0, 1.03, -2.5, 15.75, 0.06, 0.5, '#55585c');
    box(metal, 0, 0.08, -2.34, 15.75, 0.16, 0.04, '#c9a227');                   // kick plate
    [-6, -3.6, -1.2, 1.2, 3.6, 6].forEach((x, i) => sign(x, 0.66, -2.35, 0, 0.5, 0.22, 'LANE ' + (i + 1)));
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
    [-7.2, -5.7, -4.2, -2.7, -1.2, 1.2, 2.7, 4.2, 5.7, 7.2].forEach(x => game.targets.push(silhouette(x, -102.5)));     // the middle lane is left for the analysis target
    [[-6.9, -17.5], [6.9, -32.5], [-6.9, -52.5]].forEach(([x, z]) => game.targets.push(silhouette(x, z)));
    [-7.2, -5.7, -4.2, -2.7, -1.2, 1.2, 2.7, 4.2, 5.7, 7.2].forEach(x => lamp(x, 2.55, -102.6, 1.1, 0.06, 0.06));     // a light over each far target
    RANGE.build(game, { root: root });

    // ---- presets area: game modes and stats screens ----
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
    // a wall of small, sharp monitors: three across, two high
    [['timer', 'score', 'board'], ['map', 'status', 'carry']].forEach((row, r) => row.forEach((kind, c) => {
      screen(2.5 + c * 1.3, 2.54 - r * 0.78, 4.8, back, 1.12, 0.665, kind, 0.7);
    }));
    game.board = button(6.85, 2.05, Z, back, 1.7, 1.5, '', null, 38);
    button(-7.86, 1.7, 3.5, Math.PI / 2, 1.4, 0.4, 'Settings', () => game.toggleMenu());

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

    // stores: closed steel cabinets with ammunition cans on top, against the side walls
    [-1, 1].forEach(k => [2.75, 3.65, 4.4].forEach((z, i) => {
      const w = i === 2 ? 0.55 : 0.85;
      box(metal, k * 7.66, 0.5, z, 0.42, 1.0, w, '#4b5348');
      box(flat, k * 7.445, 0.5, z, 0.01, 0.86, 0.012, '#23272a');
      box(flat, k * 7.44, 0.62, z + 0.07, 0.015, 0.03, 0.1, '#c9ccd0');
      [-0.2, 0.2].forEach(o => { if (Math.abs(o) < w / 2 - 0.1) { box(flat, k * 7.66, 1.09, z + o, 0.3, 0.18, 0.28, '#3d4430'); box(metal, k * 7.66, 1.2, z + o, 0.05, 0.03, 0.18, '#222528'); } });
    }));

    // ---- the entrance: a level lobby through to the steel door ----
    box(wall, 0, -0.1, 6.6, 3.2, 0.2, 3.2, '#8a847a');
    [-1.65, 1.65].forEach(x => { box(wall, x, 2, 6.6, 0.3, 4, 3.2, C); box(metal, x * 0.9, 0.16, 6.6, 0.05, 0.32, 3.2, '#4a4c4e'); });
    box(wall, 0, 4.1, 6.6, 3.6, 0.2, 3.2, '#3f4144');
    box(wall, 0, 2, 8.2, 3.6, 4, 0.2, C);
    box(metal, 0, 1.15, 8.07, 1.6, 2.3, 0.08, '#4d555c');
    box(flat, 0.55, 1.1, 8.0, 0.06, 0.18, 0.06, '#c9ccd0');
    lamp(0, 3.9, 6.6, 1.2, 0.08, 0.1);
    sign(0, 3.2, 4.86, Math.PI, 1.6, 0.36, 'ENTRANCE');

    ROOMS.build(game, { box: box, cyl: cyl, sign: sign, button: button, model: model, flat: flat, metal: metal, glow: glow, root: root });

    // merge it all into a few meshes. No outdoor haze in here, or the far targets would fade away
    const mesh = (batch, map) => root.add(batch.mesh(new THREE.MeshBasicMaterial(map ? { vertexColors: true, map: surface(map), fog: false } : { vertexColors: true, fog: false })));
    mesh(wall, 'concrete');
    mesh(metal, 'metal');
    mesh(flat);
    mesh(glow);
    BUNKER.sort(game, root);
  },

  // Each loose thing gets a switch of its own, so what is in another room can be left undrawn.
  // (The switch is a wrapper: whatever else shows and hides the thing itself carries on as before.)
  sort: function (game, root) {
    game.culls = [];
    root.updateMatrixWorld(true);
    BUNKER.weld(game, root);
    root.children.slice().forEach(o => {
      const box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3()), r = Math.max(size.x, size.z) / 2;
      if (r > 3.5) return;                                   // the shell of the building is always drawn
      const wrap = new THREE.Group();
      root.remove(o);
      wrap.add(o);
      root.add(wrap);
      game.culls.push({ wrap: wrap, o: o, off: box.getCenter(new THREE.Vector3()).sub(o.position), r: r + 0.3 });
    });
  },

  // Plain one-colour pieces that always move together (a can, a bottle, a target, the range stands)
  // are drawn as one. The originals stay, unseen, so bullets still hit exactly what they did.
  weld: function (game, root) {
    const skip = new Set(game.buttons.map(b => b.mesh).concat(game.blockers));
    const groups = [];
    root.traverse(o => { if (!o.isMesh && o.children.length > 1) groups.push(o); });
    groups.forEach(parent => {
      const parts = parent.children.filter(o => {
        const m = o.material;
        return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && !o.children.length && !skip.has(o) &&
          m && m.isMeshBasicMaterial && !m.map && !m.transparent && !m.vertexColors && m.fog === false && m.side === THREE.FrontSide;
      });
      if (parts.length < 2) return;
      const pos = [], col = [];
      parts.forEach(o => {
        o.updateMatrix();
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        g.applyMatrix4(o.matrix);
        const p = g.attributes.position.array, c = o.material.color;
        for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); col.push(c.r, c.g, c.b); }
        g.dispose();
        o.visible = false;
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const one = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      one.raycast = () => {};
      parent.add(one);
    });
  },

  // can your eye see this spot? Between rooms the only way is through the doorways at x = -8 and 8
  sees: function (eye, x, z, r) {
    const from = EXTRAS.room(eye.x, eye.z), to = EXTRAS.room(x, z);
    if (from === to) return true;
    return [from, to].every(room => {
      if (room === 'main') return true;
      const wall = room === 'weapons' ? -8 : 8, t = (wall - eye.x) / (x - eye.x);
      if (!(t > 0 && t < 1)) return true;                    // on the wall itself
      const at = eye.z + t * (z - eye.z);
      return at > -1 - r * t - 0.3 && at < 2 + r * t + 0.3;
    });
  }
};
