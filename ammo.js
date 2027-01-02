// Rounds you can see in the magazines, and in the chamber.

// Each cartridge in millimetres, from dimension drawings: rim diameter and thickness, extraction groove, case body,
// shoulder (bottlenecks only), neck / mouth, case length, overall length and bullet diameter.
const SHELLS = {
  '9x19':  { rim: 9.96, thick: 1.27, groove: 8.79, groveEnd: 2.98, base: 9.93, mouth: 9.65, caseLen: 19.15, oal: 29.69, bullet: 9.01 },
  '50AE':  { rim: 12.9, thick: 1.5, groove: 11.2, groveEnd: 3.94, base: 13.79, mouth: 13.5, caseLen: 32.64, oal: 40.5, bullet: 12.7 },
  '556':   { rim: 9.6, thick: 1.14, groove: 8.43, groveEnd: 3.13, base: 9.58, shoulder: [36.52, 9.0], neck: [39.55, 6.43], mouth: 6.43, caseLen: 44.7, oal: 57.4, bullet: 5.7 },
  '762R':  { rim: 14.48, thick: 1.63, base: 12.42, shoulder: [39.45, 11.73], neck: [43.4, 8.6], mouth: 8.6, caseLen: 53.7, oal: 77.16, bullet: 7.92 },
  '338':   { rim: 14.93, thick: 1.5, groove: 13.2, groveEnd: 3.9, base: 14.91, shoulder: [54.9, 13.8], neck: [60.6, 9.41], mouth: 9.41, caseLen: 69.2, oal: 93.5, bullet: 8.61 },
  '50BMG': { rim: 20.4, thick: 2.1, groove: 17.3, groveEnd: 5.3, base: 20.4, shoulder: [76.4, 18.1], neck: [84, 14.2], mouth: 14.2, caseLen: 99.3, oal: 138, bullet: 12.96 },
  '308':   { rim: 12, thick: 1.37, groove: 10.4, groveEnd: 3.4, base: 11.94, shoulder: [39.6, 11.53], neck: [43.7, 8.74], mouth: 8.74, caseLen: 51.2, oal: 71, bullet: 7.82 },
  '38':    { rim: 11.2, thick: 1.47, base: 9.6, mouth: 9.6, caseLen: 29.3, oal: 39.4, bullet: 9.07 },
  '12ga':  { rim: 22.4, thick: 1.6, base: 20.6, mouth: 20.2, caseLen: 60, oal: 60, bullet: 18 },
  '68':    { rim: 12, thick: 1.37, groove: 10.4, groveEnd: 3.4, base: 11.94, shoulder: [39.6, 11.5], neck: [43.5, 7.9], mouth: 7.9, caseLen: 51, oal: 71, bullet: 7.04 }
};
const SHELL_OF = ['338', '762R', '50BMG', '68', '9x19', '9x19', '50AE', '556', '556', '50AE', '38', '12ga'];
// cartridge length and radius per gun (metres), same order as RIFLES
const CARTRIDGE = SHELL_OF.map(k => [SHELLS[k].oal / 1000, Math.max(SHELLS[k].base, SHELLS[k].rim) / 2000]);

// Where the rounds lie inside each magazine (model coords), matching make_rifles.py. The top round sits in the
// opening, under the feed lips; the others are stacked below it inside the solid body, where the walls hide them.
// rim: lowest point of the opening; drop: how much higher its other end is; line: where round centres run, top first.
const STACKS = [
  { rim: -0.011, drop: 0, line: [[0.111, -0.023], [0.111, -0.058]], double: true, inner: 0.0138, fit: 0.97 },           // AWM
  { rim: 0.012, drop: 0, line: [[0.149, 0.004], [0.156, -0.07]], double: true, inner: 0.0125, fit: 1 },                  // SVD
  { rim: 0.008, drop: 0, line: [[0.156, -0.004], [0.156, -0.075]], double: true, inner: 0.0165, fit: 0.97 },             // Barrett
  { rim: 0.024, drop: 0, line: [[0.132, 0.015], [0.134, -0.095]], double: true, inner: 0.0095, fit: 0.95 },                  // MCX Spear
  { rim: 0.0125, drop: 0.003, line: [[-0.006, 0.008], [-0.0333, -0.054]], double: true, inner: 0.0098, fit: 1 },        // Glock
  { rim: 0.0246, drop: 0.006, line: [[0.0048, 0.019], [-0.0407, -0.072]], double: false, inner: 0.006, fit: 0.94 },    // Luger
  { rim: 0.0119, drop: 0.0025, line: [[-0.0122, 0.004], [-0.0176, -0.077]], double: false, inner: 0.0092, fit: 0.88 },  // Desert Eagle
  { rim: 0.012, drop: 0, line: [[0.128, 0.005], [0.127, -0.035], [0.132, -0.085], [0.14, -0.125]], double: true, inner: 0.009, fit: 1 },  // M4A1
  // M249: the box is closed, so what you see is the belt: from the feed tray down the left side into the box [x, y, z]
  { belt: [[0.147, 0.036, -0.036], [0.147, 0.034, -0.047], [0.147, 0.027, -0.056], [0.147, 0.016, -0.059], [0.147, 0.0045, -0.059], [0.147, -0.007, -0.056], [0.147, -0.0185, -0.05], [0.147, -0.029, -0.042], [0.147, -0.038, -0.033]] },
  { rim: 0.028, drop: 0.0034, line: [[-0.0029, 0.0232], [-0.0329, -0.0463]], double: false, inner: 0.0111, fit: 0.9 },    // Glock .50
  null, null     // revolver and shotgun: loose rounds, see special.js
];

const ROUNDS = {
  cache: {},
  mats: null,

  material: function () {
    if (!ROUNDS.mats) {
      ROUNDS.mats = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45, emissive: '#241a08' });
      ROUNDS.mats.name = 'Dot';          // so gun skins leave it alone
    }
    return ROUNDS.mats;
  },

  // one whole cartridge, turned like the real thing: primer, rim, extraction groove, brass case, copper bullet
  geometry: function (i) {
    const id = SHELL_OF[i];
    if (ROUNDS.cache[id]) return ROUNDS.cache[id];
    const s = SHELLS[id], L = s.oal, pos = [], nor = [], col = [];
    const turn = (profile, colour) => {          // profile: [[millimetres from the base, diameter], ...]
      for (let k = 1; k < profile.length; k++) {
        const g = new THREE.LatheGeometry([profile[k - 1], profile[k]].map(([y, d]) => new THREE.Vector2(d / 2000, (y - L / 2) / 1000)), 12).toNonIndexed();
        g.computeVertexNormals();
        const c = new THREE.Color(colour), p = g.attributes.position, n = g.attributes.normal;
        for (let v = 0; v < p.count; v++) { pos.push(p.getX(v), p.getY(v), p.getZ(v)); nor.push(n.getX(v), n.getY(v), n.getZ(v)); col.push(c.r, c.g, c.b); }
        g.dispose();
      }
    };
    const brass = '#c7a24c', copper = '#b66a3a';
    if (id === '12ga') {                          // brass head, red hull, crimped end
      turn([[0, 0], [0, s.rim * 0.28]], '#d8d4c8');
      turn([[0, s.rim * 0.28], [0, s.rim], [s.thick, s.rim], [s.thick, s.base], [15, s.base]], brass);
      turn([[15, s.base], [57, s.mouth], [L, s.mouth * 0.82]], '#b3262a');
      turn([[L, s.mouth * 0.82], [L - 1.5, 0]], '#7d1a1d');
    } else {
    turn([[0, 0], [0, s.rim * 0.5]], '#d8d4c8');                                  // primer face
    turn([[0, s.rim * 0.5], [0, s.rim * 0.56]], '#3a2c14');                       // its pocket
    turn([[0, s.rim * 0.56], [0, s.rim - 0.5], [0.25, s.rim], [s.thick, s.rim]], id === '68' ? '#b9bec4' : brass);     // the 6.8 has a steel base
    const body = s.groove
      ? [[s.thick, s.rim], [s.thick, s.groove], [s.groveEnd - 0.7, s.groove], [s.groveEnd, s.base]]
      : [[s.thick, s.rim], [s.thick, s.base]];                                     // rimmed: no groove
    turn(body, id === '68' ? '#8e949b' : '#a8873c');
    const from = s.groove ? s.groveEnd : s.thick;
    turn(s.shoulder ? [[from, s.base], s.shoulder, s.neck, [s.caseLen, s.mouth]] : [[from, s.base], [s.caseLen, s.mouth]], brass);
    turn([[s.caseLen, s.mouth], [s.caseLen, s.bullet]], '#6d5524');
    const nose = L - s.caseLen, b = s.bullet;
    turn([[s.caseLen, b], [s.caseLen + nose * 0.25, b * 0.98], [s.caseLen + nose * 0.52, b * 0.86], [s.caseLen + nose * 0.76, b * 0.64],
      [s.caseLen + nose * 0.93, b * 0.36], [L, s.shoulder ? 0.6 : b * (id === '50AE' ? 0.34 : 0.16)], [L, 0]], copper);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.rotateZ(-Math.PI / 2);          // point along model +x (forward)
    return (ROUNDS.cache[id] = geo);
  },

  // the rounds and follower inside a magazine node. Nothing ever sits outside the magazine.
  add: function (node, i) {
    let set = node.getObjectByName('rounds');
    if (set) { set.userData.gun = i; return set; }
    const stack = STACKS[i];
    if (!stack) return null;             // revolver and shotgun: loose rounds, no magazine to fill
    const [len, radius] = CARTRIDGE[i];
    set = new THREE.Group();
    set.name = 'rounds';
    const shells = new THREE.InstancedMesh(ROUNDS.geometry(i), ROUNDS.material(), 40);
    const plate = stack.belt ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.0045, 0.0132),       // the links
      new THREE.MeshStandardMaterial({ color: '#2c2e30', metalness: 0.6, roughness: 0.5 }), stack.belt.length) : new THREE.Mesh(new THREE.BoxGeometry(Math.min(len, 0.07) * 0.82, 0.0035, Math.min(radius * 2.2, stack.inner * 1.8)),
      new THREE.MeshStandardMaterial({ color: '#4a4d50', roughness: 0.6 }));
    plate.material.name = 'Dot';
    shells.name = plate.name = 'rounds';
    shells.frustumCulled = plate.frustumCulled = false;
    set.add(shells, plate);
    set.userData.gun = i;
    node.add(set);
    return set;
  },

  // n rounds: the top one in the opening, the rest below it. `cap` spreads them to fit the magazine.
  show: function (set, n, cap, stretch) {
    if (!set) return;
    const i = set.userData.gun, [shells, plate] = set.children;
    n = Math.max(0, Math.min(40, n));
    cap = cap || RIFLES[i].mag;
    stretch = stretch || 1;
    const key = [i, n, cap, stretch].join('/');
    if (set.userData.key === key) return;
    set.userData.key = key;
    if (STACKS[i].belt) {                // one cartridge and link per round left, until the box hides the rest
      const path = STACKS[i].belt, on = Math.min(n, path.length), m = new THREE.Matrix4(), from = path.length - on, st = stretch || 1;   // a taller box must not move the belt
      for (let k = 0; k < on; k++) {                 // a short belt is the end still hanging from the tray
        const [x, y, z] = path[k];
        shells.setMatrixAt(k, m.makeScale(1, 1 / st, 1).setPosition(x, y / st, z));
        plate.setMatrixAt(k, m.makeScale(1, 1 / st, 1).setPosition(x - 0.012, (y - 0.004) / st, z));
      }
      shells.count = plate.count = on;
      shells.instanceMatrix.needsUpdate = plate.instanceMatrix.needsUpdate = true;
      return;
    }
    const stack = STACKS[i], line = stack.line, [len, radius] = CARTRIDGE[i], d = radius * 2;
    const bottom = line[line.length - 1][1];
    const floor = stack.rim - (stack.drop + d + 0.0008);           // the solid body starts here
    const first = stack.rim - radius / stretch - 0.0004;           // the top round: level with the rim, never proud of it
    const second = floor - (radius + 0.0015) / stretch;            // the next is wholly under the floor of the opening
    const pitch = Math.min((stack.double ? d * 0.87 : d * 0.99) / stretch, Math.max(0, second - bottom) / Math.max(1, cap - 2));
    const side = stack.double ? Math.max(0, Math.min(stack.inner - radius, Math.sqrt(Math.max(0, d * d - Math.pow(pitch * stretch, 2))) / 2)) : 0;
    const along = y => {
      let k = 1;
      while (k < line.length - 1 && y < line[k][1]) k++;
      const a = line[k - 1], b = line[k];
      return a[0] + (b[0] - a[0]) * (a[1] - y) / (a[1] - b[1]);
    };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(stack.fit, 1 / stretch, 1), v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const y = k ? second - (k - 1) * pitch : first;
      m4.compose(v.set(along(y), y, k ? (k % 2 ? -side : side) : 0), q, s);
      shells.setMatrixAt(k, m4);
    }
    shells.count = n;
    shells.instanceMatrix.needsUpdate = true;
    // an empty magazine shows its follower in the opening
    plate.position.set(along(floor), floor + 0.0018, 0);
    plate.visible = n === 0;
  },

  // the one in your gun follows your real ammo count
  tick: function (game) {
    const i = game.save.rifle, model = game.models[i] && game.models[i].getObject3D('mesh');
    const mag = model && model.getObjectByName('magazine');
    if (!mag) return;
    const mesh = ROUNDS.add(mag, i);
    const left = game.slide && i === game.slide.gun ? game.slide.rounds : game.ammo - (game.chambered ? 1 : 0), part = magPart(game, i);
    ROUNDS.show(mesh, left, game.capacity(i), part ? part.stretch : 1);
    ROUNDS.label(mag, i, left, game.capacity(i), part ? part.stretch : 1);
  },

  // ---------- the count printed on the magazine ----------
  ink: {},
  print: function (text) {
    if (ROUNDS.ink[text]) return ROUNDS.ink[text];
    const cv = canvasTexture(128, 64);
    const draw = () => {
      const g = cv.g;
      g.clearRect(0, 0, 128, 64);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let size = 46;
      do g.font = 'bold ' + size + 'px ' + HEAD; while (g.measureText(text).width > 116 && --size > 20);
      g.fillStyle = 'rgba(222,222,208,0.92)';
      g.fillText(text, 64, 34);
      cv.tex.needsUpdate = true;
    };
    draw();
    redraws.push(draw);
    const m = new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, color: '#c9c9c0' });
    m.name = 'Dot';                    // so gun skins leave it alone
    return (ROUNDS.ink[text] = m);
  },

  // where it goes: low on both flat sides, and on the base. Found once per gun by feeling for the surface
  spots: {},
  plate: function (node, i, stretch) {
    const key = i + '/' + stretch;
    if (ROUNDS.spots[key]) return ROUNDS.spots[key];
    node.updateWorldMatrix(false, true);
    const inverse = node.matrixWorld.clone().invert(), tris = [], box = new THREE.Box3();
    node.traverse(o => {
      if (!o.isMesh || o.name === 'rounds' || o.name === 'count') return;
      const m = inverse.clone().multiply(o.matrixWorld), p = o.geometry.attributes.position, x = o.geometry.index;
      for (let k = 0, n = x ? x.count : p.count; k < n; k += 3) {
        const t = [0, 1, 2].map(c => new THREE.Vector3().fromBufferAttribute(p, x ? x.getX(k + c) : k + c).applyMatrix4(m));
        t.forEach(v => box.expandByPoint(v));
        tris.push(t);
      }
    });
    if (!tris.length) return null;
    const size = box.getSize(new THREE.Vector3()), y = box.min.y + 0.005;             // on the floorplate, clear of the window
    let a = Infinity, b = -Infinity;             // how deep the magazine is at that height
    tris.forEach(t => t.forEach(v => { if (Math.abs(v.y - y) < size.y * 0.16) { a = Math.min(a, v.x); b = Math.max(b, v.x); } }));
    if (!(b > a)) { a = box.min.x; b = box.max.x; }
    const mid = (a + b) / 2, w = Math.min(0.017, (b - a) * 0.5), pos = [], uv = [], hit = new THREE.Vector3();
    const stamp = (from, dir, up, width) => {
      const ray = new THREE.Ray(from, dir);
      let best = null, normal = null, lift = 0;
      tris.forEach(t => { if (ray.intersectTriangle(t[0], t[1], t[2], false, hit)) { const d = hit.distanceTo(from); if (!best || d < best.d) { best = { d: d, p: hit.clone() }; normal = t; } } });
      if (!best) return;
      const n = normal[1].clone().sub(normal[0]).cross(normal[2].clone().sub(normal[0])).normalize();
      if (n.dot(dir) > 0) n.negate();
      if (-n.dot(dir) < 0.8) n.copy(dir).negate();
      const right = up.clone().cross(n).normalize(), top = n.clone().cross(right).multiplyScalar(width / 4), side = right.multiplyScalar(width / 2), at = best.p.addScaledVector(n, 0.0006);
      if (Math.abs(up.y) > 0.5) top.y /= stretch;
      // ribs stand proud of the side: lift the print just clear of the highest one under it
      for (let s = -1; s <= 1; s += 0.25) for (const u of [-0.7, 0, 0.7]) {
        const probe = new THREE.Ray(at.clone().addScaledVector(side, s).addScaledVector(top, u).addScaledVector(n, 0.03), n.clone().negate());
        tris.forEach(t => { if (probe.intersectTriangle(t[0], t[1], t[2], false, hit)) lift = Math.max(lift, 0.03 - hit.distanceTo(probe.origin)); });
      }
      at.addScaledVector(n, Math.min(lift, 0.004) + 0.0003);
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) => at.clone().addScaledVector(side, s).addScaledVector(top, u));
      [0, 1, 2, 0, 2, 3].forEach(k => { pos.push(c[k].x, c[k].y, c[k].z); uv.push([0, 1, 1, 0][k], [0, 0, 1, 1][k]); });
    };
    const Y = new THREE.Vector3(0, 1, 0);
    stamp(new THREE.Vector3(mid, y, 1), new THREE.Vector3(0, 0, -1), Y, w);
    stamp(new THREE.Vector3(mid, y, -1), new THREE.Vector3(0, 0, 1), Y, w);
    stamp(new THREE.Vector3(mid, -1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), Math.min(w, size.z * 0.85));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return (ROUNDS.spots[key] = g);
  },

  label: function (node, i, left, cap, stretch) {
    if (!STACKS[i]) return;
    const text = Math.max(0, left) + '/' + cap;
    let mark = node.getObjectByName('count');
    if (mark && mark.userData.text === text && mark.userData.stretch === stretch) return;
    const g = ROUNDS.plate(node, i, stretch || 1);
    if (!g) return;
    if (!mark) {
      mark = new THREE.Mesh(g, ROUNDS.print(text));
      mark.name = 'count';
      mark.renderOrder = 3;
      node.add(mark);
    }
    mark.geometry = g;
    mark.material = ROUNDS.print(text);
    mark.userData = { text: text, stretch: stretch };
  }
};
