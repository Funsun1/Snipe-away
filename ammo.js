// Rounds you can see in the magazines, and in the chamber.

// cartridge length and radius per gun, same order as RIFLES
const CARTRIDGE = [[0.056, 0.0052], [0.048, 0.0045], [0.08, 0.0085], [0.042, 0.0042], [0.022, 0.0036], [0.022, 0.0036], [0.026, 0.0048]];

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

  // puts one instanced column of rounds down both sides of a magazine node (model coords).
  // set mesh.count to show that many.
  add: function (node, i) {
    const old = node.getObjectByName('rounds');
    if (old) return old;
    node.updateWorldMatrix(false, true);
    const inverse = node.matrixWorld.clone().invert(), points = [], v = new THREE.Vector3();
    node.traverse(o => {
      if (!o.isMesh || o.name === 'rounds') return;
      const m = inverse.clone().multiply(o.matrixWorld), p = o.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) points.push(v.fromBufferAttribute(p, k).applyMatrix4(m).clone());
    });
    if (!points.length) return null;
    const box = new THREE.Box3().setFromPoints(points), size = box.getSize(new THREE.Vector3());
    const count = RIFLES[i].mag, [len, r] = CARTRIDGE[i];
    const top = box.max.y - r * 1.5, bottom = box.min.y + size.y * 0.13;
    const step = Math.min(r * 2.1, (top - bottom) / Math.max(1, count - 1));
    // the middle of the magazine at each height (pistol mags are raked)
    const middle = y => {
      let lo = null, hi = null;
      points.forEach(p => { if (p.y >= y) { if (!lo || p.y < lo.y) lo = p; } else if (!hi || p.y > hi.y) hi = p; });
      const near = h => { let a = Infinity, b = -Infinity; points.forEach(p => { if (Math.abs(p.y - h) < 0.006) { a = Math.min(a, p.x); b = Math.max(b, p.x); } }); return (a + b) / 2; };
      if (!lo || !hi) return near((lo || hi).y);
      const t = (y - hi.y) / (lo.y - hi.y);
      return near(hi.y) + (near(lo.y) - near(hi.y)) * t;
    };
    const side = Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3, emissive: '#2a1c08' });
    const mesh = new THREE.InstancedMesh(ROUNDS.geometry(i), mat, count * 2);
    const window = new THREE.MeshBasicMaterial({ color: '#0c0d0e' });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < count; k++) {
      // index 0 is the deepest round, so lowering the count empties it from the top
      const y = bottom + k * step + (count === 1 ? (top - bottom) : 0);
      const x = middle(y);
      [-1, 1].forEach((z, n) => {
        const stagger = (k % 2 ? 1 : -1) * r * 0.25;
        s.set(Math.min(1, size.x * 0.75 / len), 1, 1);
        m4.compose(new THREE.Vector3(x + stagger, y, z * (side + r * 0.35)), q, s);
        mesh.setMatrixAt(k * 2 + n, m4);
      });
    }
    // dark viewing slots behind the rounds
    const pieces = 6, span = (top - bottom) / pieces;
    for (let k = 0; k < pieces; k++) {
      const y = bottom + (k + 0.5) * span;
      [-1, 1].forEach(z => {
        const slot = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(len, size.x * 0.75) + 0.004, span + 0.004), window);
        slot.position.set(middle(y), y, z * (side + 0.0006));
        if (z < 0) slot.rotation.y = Math.PI;
        node.add(slot);
      });
    }
    mesh.name = 'rounds';
    mesh.frustumCulled = false;
    node.add(mesh);
    return mesh;
  },

  show: function (mesh, n) { if (mesh) mesh.count = Math.max(0, n) * 2; },

  // the one in your gun follows your real ammo count
  tick: function (game) {
    const i = game.save.rifle, model = game.models[i] && game.models[i].getObject3D('mesh');
    const mag = model && model.getObjectByName('magazine');
    if (!mag) return;
    const mesh = ROUNDS.add(mag, i);
    ROUNDS.show(mesh, Math.min(RIFLES[i].mag, game.ammo - (game.chambered ? 1 : 0)));
  }
};
