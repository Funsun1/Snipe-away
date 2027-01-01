// Rounds you can see in the magazines, and in the chamber.

// cartridge length and radius per gun, same order as RIFLES
// .338 Lapua, 7.62x54R, .50 BMG, .308, 9 mm, 9 mm, .50 AE, 5.56
const CARTRIDGE = [[0.0925, 0.0071], [0.0765, 0.006], [0.1355, 0.01], [0.0705, 0.0058], [0.0295, 0.0048], [0.0295, 0.0048], [0.041, 0.0068], [0.057, 0.0047]];

const ROUNDS = {
  cache: {},

  geometry: function (i) {
    if (ROUNDS.cache[i]) return ROUNDS.cache[i];
    const [len, r] = CARTRIDGE[i];
    const paint = (geo, color) => {
      const g = geo.toNonIndexed(), c = new THREE.Color(color), a = [];
      for (let k = 0; k < g.attributes.position.count; k++) a.push(c.r, c.g, c.b);
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
      return g;
    };
    const parts = [
      paint(new THREE.CylinderGeometry(r, r, len * 0.68, 8).translate(0, -len * 0.16, 0), '#c9a14a'),
      paint(new THREE.ConeGeometry(r * 0.85, len * 0.32, 8).translate(0, len * 0.34, 0), '#b8693c')
    ];
    const geo = new THREE.BufferGeometry();
    ['position', 'normal', 'color'].forEach(n => geo.setAttribute(n, new THREE.Float32BufferAttribute([].concat(...parts.map(p => Array.from(p.attributes[n].array))), 3)));
    geo.rotateZ(-Math.PI / 2);          // point along model +x (forward)
    return (ROUNDS.cache[i] = geo);
  },

  // the top two rounds, sitting between the feed lips of a magazine node (model coords).
  // The body of a magazine is closed, so nothing else shows. set mesh.count to show that many.
  add: function (node, i) {
    const old = node.getObjectByName('rounds');
    if (old) return old;
    node.updateWorldMatrix(false, true);
    const inverse = node.matrixWorld.clone().invert(), points = [], v = new THREE.Vector3();
    node.traverse(o => {
      if (!o.isMesh || o.name === 'rounds' || o.name === 'count') return;
      const m = inverse.clone().multiply(o.matrixWorld), p = o.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) points.push(v.fromBufferAttribute(p, k).applyMatrix4(m).clone());
    });
    if (!points.length) return null;
    const top = points.reduce((y, p) => Math.max(y, p.y), -Infinity);
    let a = Infinity, b = -Infinity;
    points.forEach(p => { if (p.y > top - 0.004) { a = Math.min(a, p.x); b = Math.max(b, p.x); } });
    const [len, r] = CARTRIDGE[i];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3, emissive: '#2a1c08' });
    const mesh = new THREE.InstancedMesh(ROUNDS.geometry(i), mat, 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(Math.min(1, (b - a) / len), 1, 1);
    // index 0 is the deeper round, staggered to one side
    [[-0.6, 0.55], [0.5, -0.45]].forEach(([dy, z], k) => {
      m4.compose(new THREE.Vector3((a + b) / 2, top + r * dy, z * r), q, s);
      mesh.setMatrixAt(k, m4);
    });
    mesh.name = 'rounds';
    mesh.frustumCulled = false;
    node.add(mesh);
    return mesh;
  },

  show: function (mesh, n) { if (mesh) mesh.count = Math.max(0, Math.min(2, n)); },

  // the one in your gun follows your real ammo count
  tick: function (game) {
    const i = game.save.rifle, model = game.models[i] && game.models[i].getObject3D('mesh');
    const mag = model && model.getObjectByName('magazine');
    if (!mag) return;
    const mesh = ROUNDS.add(mag, i);
    const left = game.slide && i === game.slide.gun ? game.slide.rounds : game.ammo - (game.chambered ? 1 : 0), part = magPart(game, i);
    ROUNDS.show(mesh, left);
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
    const size = box.getSize(new THREE.Vector3()), y = box.min.y + size.y * 0.26;
    let a = Infinity, b = -Infinity;             // how deep the magazine is at that height
    tris.forEach(t => t.forEach(v => { if (Math.abs(v.y - y) < size.y * 0.16) { a = Math.min(a, v.x); b = Math.max(b, v.x); } }));
    if (!(b > a)) { a = box.min.x; b = box.max.x; }
    const mid = (a + b) / 2, w = Math.min(0.026, (b - a) * 0.62), pos = [], uv = [], hit = new THREE.Vector3();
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
