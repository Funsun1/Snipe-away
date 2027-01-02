// The snowy spruce. The few trees close to you are the real model; every other one is two crossed pictures of that
// same model, taken once when it loads, so a forest of hundreds still runs on the headset.
const TREES = (() => {
  const NEAR = 14, REACH = 22, SCALE = 0.85, TALL = 10, WIDE = 5.4;
  let all = [], parts = [], far = [], picture, model, root, last = null, height;
  const dummy = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0), full = new THREE.Matrix4();

  const place = t => {
    dummy.position.set(t.x, height(t.x, t.z) - 0.02, t.z);
    dummy.rotation.set(0, t.turn, 0);
    dummy.scale.setScalar(t.s * SCALE);
    dummy.updateMatrix();
    return dummy.matrix;
  };

  // one picture of the whole tree from the side, on a see-through background
  const snap = (renderer, pieces) => {
    const target = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const scene = new THREE.Scene();
    pieces.forEach(p => { const m = new THREE.Mesh(p.geo, p.mat); m.matrixAutoUpdate = false; m.matrix.copy(p.local); scene.add(m); });
    const cam = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, TALL, 0, 0.1, 40);
    cam.position.set(0, 0, 20);
    const xr = renderer.xr.enabled, previous = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x56645f, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(color, alpha);
    renderer.xr.enabled = xr;
    return target.texture;
  };

  const finish = game => {
    const pieces = [];
    model.updateMatrixWorld(true);
    model.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, needles = /needle/i.test(m.name);
      const mat = new THREE.MeshBasicMaterial({ map: m.map, color: m.color.clone().multiply(new THREE.Color('#c4ccd4')), alphaTest: needles ? 0.5 : 0, side: m.side, toneMapped: false });
      pieces.push({ geo: o.geometry, mat: mat, local: o.matrixWorld.clone() });
    });
    picture = snap(game.el.renderer, pieces);
    // the close ones
    parts = pieces.map(p => {
      const mesh = new THREE.InstancedMesh(p.geo, p.mat, NEAR);
      mesh.count = 0;
      mesh.frustumCulled = false;
      root.add(mesh);
      return { mesh: mesh, local: p.local };
    });
    // all of them as pictures, in squares so what is behind you is not drawn
    const card = new THREE.PlaneGeometry(WIDE, TALL).translate(0, TALL / 2, 0), other = card.clone().rotateY(Math.PI / 2);
    const geo = new THREE.BufferGeometry();
    ['position', 'uv'].forEach(name => {
      const a = card.attributes[name], b = other.attributes[name], joined = new Float32Array(a.array.length + b.array.length);
      joined.set(a.array); joined.set(b.array, a.array.length);
      geo.setAttribute(name, new THREE.BufferAttribute(joined, a.itemSize));
    });
    const index = Array.from(card.index.array);
    geo.setIndex(index.concat(index.map(i => i + card.attributes.position.count)));
    const flat = new THREE.MeshBasicMaterial({ map: picture, alphaTest: 0.35, side: THREE.DoubleSide, toneMapped: false });
    const squares = new Map();
    all.forEach(t => {
      const k = Math.floor(t.x / 32) + ',' + Math.floor(t.z / 32);
      if (!squares.has(k)) squares.set(k, []);
      squares.get(k).push(t);
    });
    far = [];
    squares.forEach(list => {
      const mesh = new THREE.InstancedMesh(geo, flat, list.length);
      list.forEach((t, i) => { t.far = mesh; t.slot = i; mesh.setMatrixAt(i, place(t)); });
      mesh.computeBoundingSphere();
      root.add(mesh);
      far.push(mesh);
    });
    last = null;
  };

  return {
    // `ready` is called once the new trees are standing
    build: function (game, world, list, ground, ready) {
      height = ground;
      root = world;
      all = list;
      all.forEach(t => { t.turn = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % (Math.PI * 2); });
      const e = make(game.el, 'entity', { 'gltf-model': 'url(snowy-spruce-v1-lod1.glb?v=58)', visible: 'false' });
      e.addEventListener('model-loaded', ev => { model = ev.detail.model; model.removeFromParent(); this.ready = ready; });
      e.addEventListener('model-error', () => console.warn('spruce model did not load'));
    },

    // a tree that has been shot through: taken out of the forest and handed back as one that can topple
    fell: function (t) {
      if (!far.length || !t.far) return null;
      t.close = false;
      t.far.setMatrixAt(t.slot, zero);
      t.far.instanceMatrix.needsUpdate = true;
      all = all.filter(a => a !== t);
      last = null;
      const group = new THREE.Group(), inner = new THREE.Group();
      group.position.set(t.x, height(t.x, t.z), t.z);
      inner.rotation.y = t.turn;
      inner.scale.setScalar(t.s * SCALE);
      parts.forEach(p => {
        const m = new THREE.Mesh(p.mesh.geometry, p.mesh.material);
        m.matrixAutoUpdate = false;
        m.matrix.copy(p.local);
        inner.add(m);
      });
      group.add(inner);
      root.add(group);
      return group;
    },
    clear: function (group) { root.remove(group); },
    stand: function (t) {
      if (!t.far || all.includes(t)) return;
      all.push(t);
      t.close = false;
      t.far.setMatrixAt(t.slot, place(t));
      t.far.instanceMatrix.needsUpdate = true;
      last = null;
    },

    tick: function (game) {
      if (model && this.ready) { finish(game); this.ready(); this.ready = null; }
      if (!far.length) return;
      const eye = game.el.camera.getWorldPosition(new THREE.Vector3());
      if (last && Math.hypot(eye.x - last.x, eye.z - last.z) < 1.5) return;
      last = eye;
      const near = all.map(t => [Math.hypot(t.x - eye.x, t.z - eye.z), t]).filter(a => a[0] < REACH).sort((a, b) => a[0] - b[0]).slice(0, NEAR).map(a => a[1]);
      const changed = new Set();
      all.forEach(t => {
        const close = near.includes(t);
        if (close === !!t.close) return;
        t.close = close;
        t.far.setMatrixAt(t.slot, close ? zero : place(t));
        changed.add(t.far);
      });
      changed.forEach(m => { m.instanceMatrix.needsUpdate = true; });
      parts.forEach(p => {
        near.forEach((t, i) => p.mesh.setMatrixAt(i, full.multiplyMatrices(place(t), p.local)));
        p.mesh.count = near.length;
        p.mesh.instanceMatrix.needsUpdate = true;
      });
    }
  };
})();
