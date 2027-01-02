// Grab shapes that follow the real models: a gun is a row of small boxes along its length, each as
// wide and tall as the gun is there; a magazine is the box round the magazine. No empty space to grab.
const HITBOX = {
  STEP: 0.06,
  // boxes round the triangles of `roots`, in the space of `frame`, one for every STEP along z
  slices: function (roots, frame) {
    const bins = new Map(), step = HITBOX.STEP, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const part = new THREE.Box3(), m = new THREE.Matrix4();
    frame.updateWorldMatrix(true, false);
    const inv = frame.matrixWorld.clone().invert();
    const visit = (o, root) => {
      if ((!root && !o.visible) || o.name === 'reticle' || o.name === 'rounds' || o.name === 'count') return;
      const mat = o.material;
      if (o.isMesh && !o.isInstancedMesh && !(mat && (mat.blending === THREE.AdditiveBlending || (mat.transparent && mat.opacity < 0.5)))) {
        const p = o.geometry.getAttribute('position'), ix = o.geometry.index, n = ix ? ix.count : p.count;
        m.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i + 2 < n; i += 3) {
          [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m));
          part.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
          if (part.max.z - part.min.z > 1.4) continue;                       // a beam, not part of the gun
          for (let k = Math.floor(part.min.z / step); k <= Math.floor(part.max.z / step); k++) {
            let box = bins.get(k);
            if (!box) bins.set(k, box = new THREE.Box3());
            box.min.x = Math.min(box.min.x, part.min.x); box.max.x = Math.max(box.max.x, part.max.x);
            box.min.y = Math.min(box.min.y, part.min.y); box.max.y = Math.max(box.max.y, part.max.y);
            box.min.z = Math.min(box.min.z, Math.max(part.min.z, k * step)); box.max.z = Math.max(box.max.z, Math.min(part.max.z, (k + 1) * step));
          }
        }
      }
      o.children.forEach(k => visit(k, false));
    };
    roots.forEach(r => { if (r) { r.updateWorldMatrix(true, true); visit(r, true); } });
    return Array.from(bins.values());
  },

  // the gun in your hands, measured once for each set of parts
  boxes: function (game) {
    const i = game.save.rifle, model = game.models[i] && game.models[i].getObject3D('mesh');
    if (!model) return null;
    const key = i + JSON.stringify((game.save.mods || {})[i] || {});
    const cache = game.hitboxes || (game.hitboxes = {});
    return cache[key] || (cache[key] = HITBOX.slices([model, game.mods], game.gun.object3D));
  },
  // metres from a point in the world to the surface boxes of the gun. front: only ahead of that z
  gun: function (game, at, front) {
    const boxes = HITBOX.boxes(game);
    if (!boxes) return Infinity;
    const p = game.gun.object3D.worldToLocal(at.clone());
    return boxes.reduce((best, box) => front !== undefined && box.max.z > front ? best : Math.min(best, box.distanceToPoint(p)), Infinity);
  },
  // and to a loose magazine
  mag: function (mag, at) {
    const mesh = mag.mesh;
    let box = mesh.userData.box;
    if (!box) {
      box = GRIP.bounds(mesh, mesh);
      if (box.isEmpty()) return mesh.position.distanceTo(at) - 0.08;
      mesh.userData.box = box;
    }
    mesh.updateWorldMatrix(true, false);
    return box.distanceToPoint(mesh.worldToLocal(at.clone()));
  }
};
