// Natural grips: each finger closes until it meets the surface of what is really in your hand.
// A shape is a rounded box: `to` takes the space the hand sits in into the box's own space,
// `h` is half its size and `r` how rounded its edges are (a ball is all rounding).

const GRIP = {
  FINGER: 0.0082,               // half a finger's thickness

  // how far a point is outside the shape (negative: inside it)
  distance: function (p, shape) {
    const h = shape.h, r = Math.min(shape.r || 0, h.x, h.y, h.z);
    const x = Math.abs(p.x) - (h.x - r), y = Math.abs(p.y) - (h.y - r), z = Math.abs(p.z) - (h.z - r);
    return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r;
  },

  // the hand's joints at rest, mirrored for a left hand
  bones: function (data) {
    const h = data.head, s = data.side;
    return {
      at: h.joints.map(j => new THREE.Vector3(j[0] * s, j[1], j[2])),
      axis: h.axes.map(a => new THREE.Vector3(a[0], a[1] * s, a[2] * s).normalize()),
      rest: h.rest
    };
  },

  // the three joints and the tip of finger i (0 = index) with its joints bent by `a`
  finger: function (b, i, a) {
    const first = 1 + i * 3, q = new THREE.Quaternion(), out = [b.at[first].clone()];
    for (let k = 0; k < 3; k++) {
      q.multiply(new THREE.Quaternion().setFromAxisAngle(b.axis[first + k], a[k] - b.rest[first + k]));
      const step = k < 2 ? b.at[first + k + 1].clone().sub(b.at[first + k]) : b.at[first + 2].clone().sub(b.at[first + 1]).multiplyScalar(0.9);
      out.push(step.applyQuaternion(q).add(out[k]));
    }
    return out;
  },

  thumbChain: function (b, side, bend, lean) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), side * (lean - 0.25) * 0.6), out = [b.at[13].clone()];
    [0.25, 0.5, 0.6].forEach((share, k) => {
      q.multiply(new THREE.Quaternion().setFromAxisAngle(b.axis[13 + k], bend * share));
      const step = k < 2 ? b.at[14 + k].clone().sub(b.at[13 + k]) : b.at[15].clone().sub(b.at[14]).multiplyScalar(0.9);
      out.push(step.applyQuaternion(q).add(out[k]));
    });
    return out;
  },

  // does any part of the chain from segment `from` onward reach into the shape?
  hits: function (points, from, M, shape, radius) {
    const p = new THREE.Vector3();
    for (let s = from; s < points.length - 1; s++)
      for (const t of [0.35, 0.7, 1]) if (this.distance(p.lerpVectors(points[s], points[s + 1], t).applyMatrix4(M), shape) < radius) return true;
    return false;
  },

  // joint angles that wrap fingers `list` round the shape. M takes the hand's own space into the hand's parent space.
  wrap: function (data, M, shape, list) {
    const b = this.bones(data), T = new THREE.Matrix4().multiplyMatrices(shape.to, M), out = {};
    let last = [0.9, 1.0, 0.6];
    list.forEach(i => {
      const a = [0, 0.1, 0.06], limit = [1.5, 1.75, 1.15];
      let touched = false;
      for (let k = 0; k < 3; k++) {
        const start = a[k];
        for (let v = start; v <= limit[k]; v += 0.05) {
          const t = a.slice();
          t[k] = v;
          if (this.hits(this.finger(b, i, t), k, T, shape, this.FINGER)) { touched = true; break; }
          a[k] = v;
        }
      }
      // nothing there for this finger (below the end of a magazine): it follows its neighbour
      out[i] = touched ? a : last.slice();
      last = out[i];
    });
    return out;
  },

  // the thumb bend and swing that rest its tip closest on the surface
  thumbWrap: function (data, M, shape) {
    const b = this.bones(data), T = new THREE.Matrix4().multiplyMatrices(shape.to, M), p = new THREE.Vector3();
    let best = { bend: 0.4, lean: 0.6, score: Infinity };
    [0.05, 0.3, 0.6, 0.85].forEach(lean => {
      for (let bend = 0; bend <= 1.6; bend += 0.1) {
        const pts = this.thumbChain(b, data.side, bend, lean);
        if (this.hits(pts, 1, T, shape, this.FINGER)) continue;
        const score = Math.abs(this.distance(p.copy(pts[3]).applyMatrix4(T), shape) - this.FINGER);
        if (score < best.score) best = { bend: bend, lean: lean, score: score };
      }
    });
    return best;
  },

  // ---------- shapes measured from the real models ----------
  // the box round everything in `obj`, in the space of `frame`
  bounds: function (obj, frame) {
    obj.updateWorldMatrix(true, true);
    frame.updateWorldMatrix(true, false);
    const inv = frame.matrixWorld.clone().invert(), box = new THREE.Box3(), part = new THREE.Box3(), m = new THREE.Matrix4();
    obj.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.name === 'rounds' || o.name === 'count' || (o !== obj && !o.visible)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(part.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
    });
    return box;
  },

  // a held object that shares the hand's parent, as a shape
  object: function (obj, round) {
    obj.updateMatrix();
    const box = this.bounds(obj, obj), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const to = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(obj.matrix.clone().invert());
    return { to: to, h: h, r: round === undefined ? Math.min(h.x, h.y, h.z) * 0.6 : round };
  },

  // cut through the gun (not its magazine) at height y, z (gun space), along a grip leaning by `lean`,
  // and take the outline within `reach` front and back: the true width and depth of what you hold
  cache: {},
  slice: function (game, y, z, lean, reach) {
    const i = game.save.rifle, model = game.models[i] && game.models[i].getObject3D('mesh');
    const key = [i, y, z, lean].join('/');
    if (this.cache[key] !== undefined) return this.cache[key];
    if (!model) return null;
    const gun = game.gun.object3D;
    model.updateWorldMatrix(true, true);
    gun.updateWorldMatrix(true, false);
    const inv = gun.matrixWorld.clone().invert(), m = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, -lean).normalize(), fore = new THREE.Vector3(0, lean, 1).normalize(), at = new THREE.Vector3(0, y, z);
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], p = new THREE.Vector3();
    let x0 = 0, x1 = 0, w0 = Infinity, w1 = -Infinity;
    const inMag = o => { for (let n = o; n && n !== model; n = n.parent) if (n.name === 'magazine') return true; return false; };
    model.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || inMag(o)) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      const pos = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : pos.count;
      for (let t = 0; t < n; t += 3) {
        v.forEach((q, k) => q.fromBufferAttribute(pos, index ? index.getX(t + k) : t + k).applyMatrix4(m));
        const d = v.map(q => p.copy(q).sub(at).dot(up));
        for (let k = 0; k < 3; k++) {
          const j = (k + 1) % 3;
          if (d[k] > 0 === d[j] > 0) continue;
          p.lerpVectors(v[k], v[j], d[k] / (d[k] - d[j]));
          const w = p.clone().sub(at).dot(fore);
          if (Math.abs(w) > reach || Math.abs(p.x) > 0.05) continue;
          x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
          w0 = Math.min(w0, w); w1 = Math.max(w1, w);
        }
      }
    });
    return (this.cache[key] = w1 > w0 ? { half: (x1 - x0) / 2, from: w0, to: w1 } : null);
  },

  // a slice as a shape in gun space, `high` tall and leaning with the grip
  column: function (cut, y, z, lean, high) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan(-lean));
    const mid = new THREE.Vector3(0, y, z).add(new THREE.Vector3(0, lean, 1).normalize().multiplyScalar((cut.from + cut.to) / 2));
    const to = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)).invert();
    return { to: to, h: new THREE.Vector3(cut.half, high / 2, (cut.to - cut.from) / 2), r: Math.min(cut.half, (cut.to - cut.from) / 2) * 0.7 };
  },

  // ---------- magazines ----------
  // the outline of the magazine itself at height y (its own space): half width, front and back
  sections: {},
  section: function (mag, y) {
    const key = [mag.gun, mag.mesh.scale.y, y.toFixed(3)].join('/');
    if (this.sections[key]) return this.sections[key];
    const root = mag.mesh;
    root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), p = new THREE.Vector3();
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let half = 0, z0 = Infinity, z1 = -Infinity;
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.name === 'rounds' || o.name === 'count') return;
      for (let n = o; n && n !== root; n = n.parent) if (!n.visible || n.name === 'rounds' || n === this.hand) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      const pos = o.geometry.attributes.position, index = o.geometry.index, count = index ? index.count : pos.count;
      for (let t = 0; t < count; t += 3) {
        v.forEach((q, k) => q.fromBufferAttribute(pos, index ? index.getX(t + k) : t + k).applyMatrix4(m));
        for (let k = 0; k < 3; k++) {
          const a = v[k], b = v[(k + 1) % 3];
          if (a.y > y === b.y > y) continue;
          p.lerpVectors(a, b, (y - a.y) / (b.y - a.y));
          half = Math.max(half, Math.abs(p.x)); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
        }
      }
    });
    return (this.sections[key] = z1 > z0 ? { half: half, from: z0, to: z1 } : null);
  },

  // where on the magazine the palm goes: on the body, all four fingers on it (metres from its middle)
  bodyHeight: function (mag) {
    const h = mag.mesh.userData.size[1] * mag.mesh.scale.y;
    return Math.min(0.042 - h / 2, h / 2 - 0.055);       // and the thumb below the open top
  },

  // the hand on the real magazine at height y: palm on its side, turned to follow its slant or curve.
  // `side` 1 = right hand. Lengths are metres from the magazine's middle.
  magazine: function (mag, side, y) {
    const tall = mag.mesh.scale.y, h = mag.mesh.userData.size[1] * tall;
    const inside = v => THREE.MathUtils.clamp(v, 0.008 - h / 2, h / 2 - 0.012);
    const at = inside(y), low = inside(at - 0.022), high = inside(at + 0.022);
    const here = this.section(mag, at / tall), a = this.section(mag, low / tall), b = this.section(mag, high / tall);
    if (!here || !a || !b) return null;
    const slope = ((b.from + b.to) - (a.from + a.to)) / 2 / (high - low);     // how far it runs back as it goes up
    const depth = Math.max(here.to - here.from, 0.02), mid = (here.from + here.to) / 2;
    const reach = Math.min(depth, 0.075);     // on a very deep one your hand goes towards its front edge, where it can close
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan(slope));
    const position = new THREE.Vector3(side * (here.half + 0.0155), 0, THREE.MathUtils.clamp(0.035 - reach / 2, -0.02, 0.025) - (depth - reach) / 2)
      .applyQuaternion(tilt).add(new THREE.Vector3(0, y, mid + slope * (y - at)));
    const quaternion = tilt.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -side * Math.PI / 2)));
    const to = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, mid - slope * at), tilt, new THREE.Vector3(1, 1, 1)).invert();
    return { position: position, quaternion: quaternion, shape: { to: to, h: new THREE.Vector3(here.half, h / 2 * Math.hypot(1, slope), depth / 2), r: 0.004 } };
  },

  // the shape of this gun's own pistol grip
  pistolGrip: function (game) {
    const r = RIFLES[game.save.rifle], lean = r.pistol ? r.lean || 0 : 0.2;
    const cut = this.slice(game, r.hold[1] - 0.005, r.hold[2], lean, 0.045);
    if (!cut) return null;
    const half = THREE.MathUtils.clamp(cut.half, r.half * 0.85, r.half + 0.004), mid = (cut.from + cut.to) / 2;
    const deep = THREE.MathUtils.clamp((cut.to - cut.from) / 2, 0.015, 0.03);
    return this.column({ half: half, from: mid - deep, to: mid + deep }, r.hold[1] - 0.005, r.hold[2], lean, 0.1);
  },

  // the shape of the forend where your other hand goes
  forend: function (game, z) {
    const r = RIFLES[game.save.rifle], y = (r.support || [0, -0.03])[1] + 0.035;
    const cut = this.slice(game, y, z, 0, 0.012);
    if (!cut) return null;
    const half = THREE.MathUtils.clamp(cut.half, 0.012, 0.035);
    const low = y - 0.02, to = new THREE.Matrix4().makeTranslation(0, -(low + 0.035), -z);
    return { to: to, h: new THREE.Vector3(half, 0.035, 0.1), r: half * 0.6 };
  }
};
