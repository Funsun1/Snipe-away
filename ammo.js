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
      if (!o.isMesh || o.name === 'rounds') return;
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
    ROUNDS.show(mesh, game.ammo - (game.chambered ? 1 : 0));
  }
};
