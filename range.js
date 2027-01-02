// The shooting range: cans, bottles, hanging steel, drop targets, moving boards and the paper silhouettes,
// the analysis target, their physics and sounds, and the
// shot-analysis screen over the firing line. Built from bunker.js; hits come from real rounds.

// the analysis target, in metres from the floor: drawn on the screen from the same numbers it is built from
const BODY_ZONES = [
  { name: 'Head', c: [0, 1.78, 0.13] }, { name: 'Neck', r: [-0.05, 1.62, 0.05, 1.655] },
  { name: 'Chest', r: [-0.2, 1.24, 0.2, 1.62] }, { name: 'Stomach', r: [-0.17, 1.0, 0.17, 1.24] },
  { name: 'Left arm', r: [-0.32, 0.95, -0.21, 1.6] }, { name: 'Right arm', r: [0.21, 0.95, 0.32, 1.6] },
  { name: 'Left leg', r: [-0.17, 0.2, -0.02, 1.0] }, { name: 'Right leg', r: [0.02, 0.2, 0.17, 1.0] }
];
const MAN_AT = [10, 25, 50, 75, 100];         // metres from the firing line
const TARGET_SHAPES = {
  man: BODY_ZONES,
  paper: [{ r: [-0.44, -0.55, 0.44, 0.55], pale: true }, { r: [-0.27, -0.46, 0.27, 0.19] }, { c: [0, 0.33, 0.13] }],
  can: [{ r: [-0.05, -0.08, 0.05, 0.08] }],
  bottle: [{ r: [-0.05, -0.1, 0.05, 0.1] }, { r: [-0.018, 0.1, 0.018, 0.235] }],
  plate: [{ c: [0, 0, 0.2] }],
  drop: [{ r: [-0.17, 0.2, 0.17, 0.6] }, { c: [0, 0.71, 0.11] }, { r: [-0.03, 0, 0.03, 0.2] }],
  mover: [{ r: [-0.36, 0.05, 0.36, 0.95], pale: true }, { c: [0, 0.5, 0.28] }, { c: [0, 0.5, 0.16] }]
};
const inShape = (z, x, y) => z.c ? Math.hypot(x - z.c[0], y - z.c[1]) <= z.c[2] : x >= z.r[0] && x <= z.r[2] && y >= z.r[1] && y <= z.r[3];
const quarter = (x, y, near) => Math.hypot(x, y) < near ? 'Centre' : (y > 0 ? 'Upper ' : 'Lower ') + (x > 0 ? 'right' : 'left');

const RANGE = {
  build: function (game, kit) {
    const Y = LOBBY.y, root = kit.root;
    const mat = color => new THREE.MeshBasicMaterial({ color: color, fog: false });
    const mats = { red: mat('#b8352b'), tin: mat('#c3c9ce'), dark: mat('#2a2d30'), wood: mat('#6d5235'), steel: mat('#e4e6e0'), orange: mat('#d9701f'),
      green: mat('#2f7a45'), amber: mat('#8a5a1e'), white: mat('#e9e2cf'), black: mat('#17181a') };
    const R = game.range = { mats: mats, root: root, list: [], shards: [], shots: 0, hits: 0, score: 0, start: 0, last: 0, key: '',
      history: [], sel: -1, view: 'shot', page: 0, dist: 0 };
    const mesh = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); (parent || root).add(o); return o; };
    const add = (kind, object, extra) => {
      const t = Object.assign({ kind: kind, o: object, pos: object.position.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), a: 0, w: 0, live: false }, extra);
      object.userData.range = t;
      R.list.push(t);
      game.targets.push(object);
      return t;
    };
    const rail = (x, z, w) => {              // a steel target stand: narrow rail on two braced posts
      mesh(new THREE.BoxGeometry(w, 0.05, 0.16), mats.dark, x, Y + 0.875, z);
      mesh(new THREE.BoxGeometry(w, 0.012, 0.17), mats.amber, x, Y + 0.855, z);
      [-w / 2 + 0.1, w / 2 - 0.1].forEach(k => {
        mesh(new THREE.BoxGeometry(0.06, 0.85, 0.06), mats.dark, x + k, Y + 0.425, z);
        mesh(new THREE.BoxGeometry(0.1, 0.03, 0.5), mats.dark, x + k, Y + 0.015, z);
      });
      return { x0: x - w / 2, x1: x + w / 2, z0: z - 0.09, z1: z + 0.09, y: Y + 0.9 };
    };
    // tin cans, 10 m
    const near = rail(-3.6, -12.5, 2.8);
    for (let i = 0; i < 8; i++) {
      const can = new THREE.Group();
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.15, 14), i % 2 ? mats.red : mats.green, 0, 0, 0, can);
      [-0.078, 0.078].forEach(y => mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.008, 14), mats.tin, 0, y, 0, can));
      mesh(new THREE.CylinderGeometry(0.0505, 0.0505, 0.03, 14), mats.white, 0, 0.01, 0, can);
      can.position.set(-4.8 + i * 0.34, Y + 0.982, -12.5);
      add('can', can, { table: near, r: 0.08 });
    }
    // bottles, 13 m
    const far = rail(3.6, -15.5, 2.8);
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
    mesh(new THREE.BoxGeometry(3.4, 0.08, 0.08), mats.dark, -2.7, Y + 2.0, -27.5);
    [-4.4, -1.0].forEach(x => mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), mats.dark, x, Y + 1.0, -27.5));
    for (let i = 0; i < 5; i++) {
      const pivot = new THREE.Group(), size = 0.2 - i * 0.022;
      pivot.position.set(-4.0 + i * 0.65, Y + 1.96, -27.5);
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

    // painted spots marking where each set of targets stands
    [[-3.6, -12.5, 3.2], [3.6, -15.5, 3.2], [-2.7, -27.5, 4], [3.2, -37.5, 4.6]].forEach(([x, z, w]) => {
      mesh(new THREE.BoxGeometry(w, 0.006, 0.08), mats.amber, x, Y + 0.012, z + 0.55);
    });

    // the analysis target: a full figure in zones on its own stand
    const man = new THREE.Group(), tones = [mats.dark, mats.black];
    BODY_ZONES.forEach((z, k) => {
      if (z.c) mesh(new THREE.CircleGeometry(z.c[2], 24), mats.orange, z.c[0], z.c[1], 0.002, man);
      else mesh(new THREE.PlaneGeometry(z.r[2] - z.r[0], z.r[3] - z.r[1]), k === 2 ? mats.orange : k === 3 ? mats.red : tones[0], (z.r[0] + z.r[2]) / 2, (z.r[1] + z.r[3]) / 2, 0, man);
    });
    mesh(new THREE.BoxGeometry(0.8, 0.05, 0.4), mats.amber, 0, 0.03, 0, man);
    mesh(new THREE.BoxGeometry(0.03, 1.0, 0.03), mats.dark, 0, 0.55, -0.04, man);
    root.add(man);
    man.userData.kind = 'man';
    R.man = man;
    game.targets.push(man);
    RANGE.place(game, 0);

    // the analysis screen over the firing line, and its buttons
    const panelGroup = new THREE.Group();
    panelGroup.position.set(0, Y + 3.1, -2.33);
    root.add(panelGroup);
    const cv = canvasTexture(1760, 640);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.6), new THREE.MeshBasicMaterial({ map: cv.tex, fog: false, toneMapped: false }));
    panelGroup.add(screen);
    game.blockers.push(screen);
    R.cv = cv;
    R.screen = screen;
    const button = (x, y, w, h, action) => game.button({ object3D: panelGroup }, x, y, 0.02, w, h, ' ', action);
    R.buttons = [['Reset target', () => RANGE.resetTargets(game)], ['Reset statistics', () => RANGE.resetStats(game)],
      ['Change target', () => { RANGE.place(game, R.dist + 1); game.click(700); }],
      ['Shot history', () => { R.view = R.view === 'history' ? 'shot' : 'history'; R.page = 0; }],
      ['Close analysis', () => { R.view = 'closed'; }]]
      .map(([label, action], k) => button((k - 2) * 0.88, -0.96, 0.84, 0.26, action));
    R.open = button(0, -0.96, 1.4, 0.26, () => { R.view = 'shot'; });
    R.rows = [0, 1, 2, 3, 4, 5].map(k => button(0, 0.42 - k * 0.17, 4.1, 0.155, () => { const h = R.history.length - 1 - (R.page * 6 + k); if (h >= 0) { R.sel = h; R.view = 'shot'; } }));
    R.older = button(0.75, -0.65, 1.3, 0.17, () => { if ((R.page + 1) * 6 < R.history.length) R.page++; });
    R.newer = button(-0.75, -0.65, 1.3, 0.17, () => { if (R.page) R.page--; });
    RANGE.draw(game);
  },

  place: function (game, n) {
    const R = game.range;
    R.dist = n % MAN_AT.length;
    const d = MAN_AT[R.dist];
    R.man.position.set(0, LOBBY.y, -2.5 - (d === 100 ? 99 : d));
    RANGE.clearMarks(R.man);
    R.man.updateMatrixWorld(true);
  },

  clearMarks: function (o) {
    (o.userData.holes || []).splice(0).forEach(h => o.remove(h));
    o.userData.marks = [];
  },

  resetTargets: function (game) {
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
    game.targets.forEach(RANGE.clearMarks);
    game.click(900);
  },

  resetStats: function (game) {
    const R = game.range;
    R.shots = R.hits = R.score = R.start = R.last = 0;
    R.history = [];
    R.sel = -1;
    R.page = 0;
    game.click(900);
  },

  fired: function (game) {
    const R = game.range;
    if (!R) return;
    R.shots++;
    if (!R.start) R.start = performance.now();
    R.last = R.last || 0;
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

  // where on the target, as x and y on its face, and what to call that place
  locate: function (object, t, point) {
    const p = object.worldToLocal(point.clone()), kind = t ? t.kind : object.userData.kind || 'paper';
    let x = p.x, y = p.y, where;
    if (kind === 'man') { const z = BODY_ZONES.find(z => inShape(z, x, y)); where = z ? z.name : null; }
    else if (kind === 'paper') where = Math.hypot(x, y - 0.33) < 0.13 ? 'Head' : Math.abs(x) < 0.27 && y < 0.19 && y > -0.46 ? (y > -0.1 ? 'Upper torso' : 'Lower torso') : 'Board, off the figure';
    else if (kind === 'plate') { y += 0.5 + object.children[2].geometry.parameters.radiusTop * 0.8; where = quarter(x, y, 0.06); }
    else if (kind === 'drop') where = y > 0.6 ? 'Top disc' : y > 0.2 ? quarter(x, y - 0.4, 0.07) : 'Stem';
    else if (kind === 'mover') where = quarter(x, y - 0.5, 0.16);
    else where = y > 0.04 ? 'Top' : y < -0.04 ? 'Bottom' : 'Middle';
    return { kind: kind, x: x, y: y, where: where };
  },

  // the numbers of one shot, all from the round itself
  measure: function (bl, point) {
    const d = point.clone().sub(bl.origin), flat = Math.hypot(d.x, d.z), f = Math.hypot(bl.dir0.x, bl.dir0.z) || 1e-6;
    return { distance: d.length(), drop: (bl.origin.y + bl.dir0.y / f * flat - point.y) * 100, time: bl.time, speed: bl.hitSpeed };
  },

  // a real round has reached a target
  hit: function (game, object, bl, point) {
    const R = game.range, t = object.userData.range, dir = bl.vel.clone().normalize();
    const at = RANGE.locate(object, t, point);
    if (at.where === null) return;                    // the stand, not the figure
    let points = 0;
    if (!t) {                                         // paper or the figure: leave a hole where it went through
      points = at.where === 'Head' || at.where === 'Neck' ? 10 : /torso|Chest|Stomach/.test(at.where) ? 5 : 1;
      const holes = object.userData.holes = object.userData.holes || [];
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.022, 8), at.kind === 'man' ? R.mats.white : R.mats.orange);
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

    // targets have no health, so damage is what this round does to an unarmoured fighter
    const record = Object.assign(RANGE.measure(bl, point), at, {
      n: (R.history.length ? R.history[R.history.length - 1].n : 0) + 1, object: object,
      weapon: RIFLES[bl.weapon].name, ammo: AMMO[bl.ammo].name,
      damage: at.where === 'Head' || at.where === 'Neck' ? 100 : at.where === 'Board, off the figure' ? 0 : Math.round(bl.damage),
      target: { man: 'Analysis target', paper: 'Paper target', can: 'Can', bottle: 'Bottle', plate: 'Steel plate', drop: 'Drop target', mover: 'Moving board' }[at.kind]
    });
    (object.userData.marks = object.userData.marks || []).push({ x: at.x, y: at.y, n: record.n });
    if (object.userData.marks.length > 20) object.userData.marks.shift();
    R.history.push(record);
    if (R.history.length > 60) R.history.shift();
    R.sel = R.history.length - 1;
    if (R.view === 'history') R.view = 'shot';
    RANGE.draw(game);
  },

  // ---------- the screen ----------
  draw: function (game) {
    const R = game.range, shot = R.history[R.sel];
    const time = R.start && R.last > R.start ? (R.last - R.start) / 1000 : 0;
    const key = [R.view, R.sel, R.history.length, shot && shot.n, R.page, R.dist, R.shots, R.hits, R.score, time.toFixed(1), shot && (shot.object.userData.marks || []).length].join();
    if (key === R.key) return;
    R.key = key;
    const closed = R.view === 'closed', history = R.view === 'history';
    const label = (b, text, show) => { b.mesh.visible = show; if (b.words !== text) { b.words = text; b.setAttribute('value', text); } };
    R.screen.visible = !closed;
    ['Reset target', 'Reset statistics', 'Change target: ' + MAN_AT[R.dist] + ' m', history ? 'Back to shot' : 'Shot history', 'Close analysis']
      .forEach((text, i) => label(R.buttons[i], text, !closed));
    label(R.open, 'Open analysis', closed);
    const list = R.history.slice().reverse().slice(R.page * 6, R.page * 6 + 6);
    R.rows.forEach((b, k) => {
      const h = list[k];
      label(b, h ? '#' + h.n + '   ' + h.damage + ' dmg   ' + h.distance.toFixed(1) + ' m   ' + Math.round(h.time * 1000) + ' ms   ' + Math.round(h.speed) + ' m/s   drop ' + h.drop.toFixed(1) + ' cm   ' + h.where : ' ', history && !!h);
    });
    label(R.older, 'Older', history && (R.page + 1) * 6 < R.history.length);
    label(R.newer, 'Newer', history && R.page > 0);
    if (closed) return;

    const g = R.cv.g, W = 1760, H = 640;
    const text = (t, x, y, size, color, align) => { g.font = 'bold ' + size + 'px "Roboto Condensed", sans-serif'; g.fillStyle = color || '#ffffff'; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    const grey = '#8c969e', blue = '#5fc0f0';
    g.fillStyle = '#0f1418'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d2a33'; g.fillRect(0, 0, W, 76);
    text(history ? 'SHOT HISTORY' : 'SHOT ANALYSIS', 30, 40, 46, blue);
    if (history) {
      text(R.history.length ? 'Point at a shot and pull the trigger to review it' : 'No hits yet', 880, 110, 34, grey, 'center');
    } else {
      // the target, with every mark on it, the shot on show in white
      g.fillStyle = '#161d22'; g.fillRect(20, 96, 480, 524);
      const kind = shot ? shot.kind : 'man', shapes = TARGET_SHAPES[kind];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      shapes.forEach(z => {
        const b = z.c ? [z.c[0] - z.c[2], z.c[1] - z.c[2], z.c[0] + z.c[2], z.c[1] + z.c[2]] : z.r;
        x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
      });
      const k = Math.min(420 / (x1 - x0), 480 / (y1 - y0));
      const X = x => 260 + (x - (x0 + x1) / 2) * k, Y = y => 358 - (y - (y0 + y1) / 2) * k;
      shapes.forEach((z, n) => {
        g.beginPath();
        if (z.c) g.arc(X(z.c[0]), Y(z.c[1]), z.c[2] * k, 0, 7); else g.rect(X(z.r[0]), Y(z.r[3]), (z.r[2] - z.r[0]) * k, (z.r[3] - z.r[1]) * k);
        g.fillStyle = z.pale ? '#3a444c' : shot && shot.kind === 'man' && z.name === shot.where ? '#8a5a22' : n % 2 ? '#55636e' : '#4a5761';
        g.fill();
        g.strokeStyle = '#9fb2bf'; g.lineWidth = 2; g.stroke();
      });
      if (shot) {
        let marks = shot.object.userData.marks || [];
        if (!marks.some(m => m.n === shot.n)) marks = [{ x: shot.x, y: shot.y, n: shot.n }];
        marks.forEach(m => {
          const on = m.n === shot.n;
          g.beginPath(); g.arc(X(m.x), Y(m.y), on ? 13 : 9, 0, 7);
          g.fillStyle = on ? '#ff3b30' : '#d9801f'; g.fill();
          if (on) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke(); }
        });
      }
      const rows = shot ? [['Weapon', shot.weapon + ' (' + shot.ammo + ')'], ['Hit location', shot.where], ['Damage', String(shot.damage)], ['Distance', shot.distance.toFixed(1) + ' m'],
        ['Time to target', Math.round(shot.time * 1000) + ' ms'], ['Velocity at impact', Math.round(shot.speed) + ' m/s'], ['Bullet drop', shot.drop.toFixed(1) + ' cm']] : [];
      if (!shot) text('Hit any target to see the shot', 830, 340, 40, grey, 'center');
      else text('Shot #' + shot.n + '  -  ' + shot.target, 540, 120, 38, blue);
      rows.forEach(([a, b], i) => { text(a, 540, 188 + i * 65, 38, grey); text(b, 1190, 188 + i * 65, i === 0 ? 38 : 46, '#ffffff', 'right'); });
    }
    if (!history) {
      g.fillStyle = '#161d22'; g.fillRect(1230, 96, 510, 524);
      text('RANGE RECORD', 1260, 132, 36, blue);
      [['Shots fired', R.shots], ['Hits', R.hits], ['Accuracy', R.shots ? Math.round(Math.min(1, R.hits / R.shots) * 100) + '%' : '-'],
        ['Score', R.score], ['Best score', game.save.rangeBest || 0], ['Time taken', time.toFixed(1) + ' s']].forEach(([a, b], i) => {
        text(a, 1260, 210 + i * 72, 38, grey); text(String(b), 1710, 210 + i * 72, 46, '#ffffff', 'right');
      });
    }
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
