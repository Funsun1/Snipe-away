// Destruction for the snow map. One system for everything built: each box, bar, roof section and rock is a "piece"
// with a material, strength, thickness and the pieces it touches. The numbers are game estimates, not real engineering.
const DESTRUCT = (() => {
  // resist: how hard it is to get through, against wood = 1. tough: how much damage a 1 m block takes.
  const MATS = {
    wood: { resist: 1, tough: 260, colour: '#6a5138' }, snow: { resist: 0.3, tough: 60, colour: '#d6dde4' },
    brick: { resist: 3, tough: 520, colour: '#8a4a38' }, concrete: { resist: 4, tough: 700, colour: '#8a8a86' },
    stone: { resist: 5, tough: 900, colour: '#6d6f72' }, sheet: { resist: 2.5, tough: 300, colour: '#5a5e62' },
    steel: { resist: 8, tough: 1100, colour: '#55585c' }
  };
  const INCH = 0.0254, CELL = 2, SPARE_SPAN = 2.5, MAX_SPAN = 7;
  let pieces = [], meshes = [], cells = new Map(), dirty = new Set(), queue = [], falling = [], chunks = [], marks = [], markAt = 0, chunkAt = 0, scene = null;

  const keys = box => {
    const out = [];
    for (let i = Math.floor(box.min.x / CELL); i <= Math.floor(box.max.x / CELL); i++)
      for (let j = Math.floor(box.min.z / CELL); j <= Math.floor(box.max.z / CELL); j++) out.push(i * 1000 + j);
    return out;
  };

  const material = (kind, c, i, size) => {
    const r = c[i * 3], g = c[i * 3 + 1], b = c[i * 3 + 2], thin = Math.min(size.x, size.y, size.z) < 0.09;
    if (kind === 'wood') return 'wood';
    if (kind === 'metal') return thin ? 'sheet' : 'steel';
    if (b >= r && r + g + b > 1.6) return 'snow';
    if (r > g * 1.3 && r > b * 1.35) return 'brick';
    if (r > b * 1.25) return 'wood';
    return Math.max(size.x, size.y, size.z) / (Math.min(size.x, size.y, size.z) + 0.01) < 3 ? 'stone' : 'concrete';
  };

  // split a mesh into pieces: what the builders marked, and for the rest whatever shares corners
  const split = (mesh, kind) => {
    const g = mesh.geometry, a = g.attributes.position.array, col = g.attributes.color.array, n = a.length / 3;
    const used = new Uint8Array(n), groups = [];
    (g.userData.ranges || []).forEach(([s, e]) => {
      const list = [];
      for (let i = s; i < e; i++) { list.push(i); used[i] = 1; }
      if (list.length) groups.push(list);
    });
    const parent = new Int32Array(n), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; }, at = new Map();
    for (let i = 0; i < n; i++) parent[i] = i;
    for (let i = 0; i + 2 < n; i += 3) {
      if (used[i]) continue;
      for (let k = 0; k < 3; k++) {
        const v = i + k, key = Math.round(a[v * 3] * 200) + ',' + Math.round(a[v * 3 + 1] * 200) + ',' + Math.round(a[v * 3 + 2] * 200);
        parent[find(v)] = find(i);
        if (at.has(key)) parent[find(at.get(key))] = find(i); else at.set(key, v);
      }
    }
    const loose = new Map();
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const root = find(i);
      if (!loose.has(root)) loose.set(root, []);
      loose.get(root).push(i);
    }
    loose.forEach(list => groups.push(list));
    const home = { mesh: mesh, pos: a.slice(), col: col.slice() };
    meshes.push(home);
    const v = new THREE.Vector3();
    groups.forEach(list => {
      const box = new THREE.Box3();
      list.forEach(i => box.expandByPoint(v.fromArray(a, i * 3)));
      const size = box.getSize(new THREE.Vector3()), name = material(kind, col, list[0], size);
      const volume = Math.max(0.002, size.x * size.y * size.z), hp = MATS[name].tough * THREE.MathUtils.clamp(Math.cbrt(volume), 0.15, 3);
      pieces.push({ home: home, verts: list, box: box, size: size, mat: name, max: hp, hp: hp, alive: true, near: [], fixed: false, span: Infinity, allow: 0, thick: Math.max(0.01, Math.min(size.x, size.y, size.z)) });
    });
  };

  // how far each piece is from the ground, going sideways through its neighbours. Standing on something costs nothing.
  const spans = limited => {
    const todo = [];
    pieces.forEach(p => { p.span = p.alive && p.grounded ? 0 : Infinity; if (p.span === 0) todo.push(p); });
    for (let k = 0; k < todo.length; k++) {
      const p = todo[k];
      p.near.forEach(q => {
        if (!q.alive) return;
        const above = q.box.min.y >= p.box.max.y - 0.2;
        const across = above ? 0 : Math.hypot((q.box.min.x + q.box.max.x - p.box.min.x - p.box.max.x) / 2, (q.box.min.z + q.box.max.z - p.box.min.z - p.box.max.z) / 2);
        const span = p.span + across;
        if (span >= q.span - 0.01 || (limited && span > q.allow)) return;
        q.span = span;
        todo.push(q);
      });
    }
  };

  const setup = () => {
    cells = new Map();
    pieces.forEach(p => {
      const b = p.box, x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
      const ground = Math.max(WOODS.height(x, z), WOODS.height(b.min.x, b.min.z), WOODS.height(b.max.x, b.max.z));
      p.grounded = b.min.y <= ground + 0.35;
      keys(b).forEach(k => { if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); });
    });
    pieces.forEach(p => {
      const wide = p.box.clone().expandByScalar(0.07), seen = new Set([p]);
      keys(wide).forEach(k => (cells.get(k) || []).forEach(q => {
        if (seen.has(q)) return;
        seen.add(q);
        if (wide.intersectsBox(q.box)) p.near.push(q);
      }));
    });
    spans(false);
    pieces.forEach(p => {
      p.fixed = p.span === Infinity;             // not touching anything that reaches the ground: leave it where it is
      p.allow = Math.max(MAX_SPAN, p.span + SPARE_SPAN);
    });
  };

  // ---------- debris, from a fixed pool ----------
  const pool = () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    chunks = Array.from({ length: 70 }, () => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }));
      m.visible = false;
      scene.add(m);
      return { mesh: m, vel: new THREE.Vector3(), spin: 0, age: 9 };
    });
    const hole = new THREE.CircleGeometry(0.03, 8), dark = new THREE.MeshBasicMaterial({ color: '#15110e', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    marks = Array.from({ length: 60 }, () => {
      const m = new THREE.Mesh(hole, dark);
      m.visible = false;
      scene.add(m);
      return { mesh: m, piece: null };
    });
  };
  const spray = (at, mat, count, push) => {
    for (let k = 0; k < count; k++) {
      const c = chunks[chunkAt = (chunkAt + 1) % chunks.length];
      c.mesh.position.copy(at);
      c.mesh.scale.set(0.03 + Math.random() * 0.09, 0.02 + Math.random() * 0.05, 0.04 + Math.random() * 0.14);
      c.mesh.material.color.set(MATS[mat].colour);
      c.vel.set((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3);
      if (push) c.vel.addScaledVector(push, 2);
      c.spin = 4 + Math.random() * 8;
      c.age = 0;
      c.mesh.visible = true;
    }
  };

  // ---------- breaking ----------
  const hide = p => {
    const a = p.home.mesh.geometry.attributes.position.array, i0 = p.verts[0] * 3;
    const x = a[i0], y = a[i0 + 1], z = a[i0 + 2];
    p.verts.forEach(i => { a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; });
    dirty.add(p.home);
  };
  // the piece itself, lifted out of the map so that it can fall
  const lift = p => {
    const m = p.home.mesh, src = m.geometry, geo = new THREE.BufferGeometry(), c = p.box.getCenter(new THREE.Vector3());
    ['position', 'color', 'uv', 'snow'].forEach(name => {
      const at = src.attributes[name];
      if (!at) return;
      const out = new Float32Array(p.verts.length * at.itemSize);
      p.verts.forEach((v, k) => { for (let j = 0; j < at.itemSize; j++) out[k * at.itemSize + j] = at.array[v * at.itemSize + j]; });
      geo.setAttribute(name, new THREE.BufferAttribute(out, at.itemSize));
    });
    geo.translate(-c.x, -c.y, -c.z);
    const mesh = new THREE.Mesh(geo, m.material);
    mesh.position.copy(c);
    scene.add(mesh);
    const flat = p.size.x < p.size.z ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    falling.push({ mesh: mesh, vel: 0, axis: flat, spin: (Math.random() - 0.5) * 2.5, half: p.thick / 2, rest: false });
    while (falling.length > 90) { const old = falling.shift(); scene.remove(old.mesh); old.mesh.geometry.dispose(); }
  };
  const remove = (p, falls, push) => {
    if (!p.alive) return;
    p.alive = false;
    const moving = falling.filter(f => !f.rest).length;
    const c = p.box.getCenter(new THREE.Vector3());
    if (falls && moving < 30 && Math.max(p.size.x, p.size.y, p.size.z) > 0.25) lift(p);
    else spray(c, p.mat, Math.max(p.size.x, p.size.y, p.size.z) > 0.5 ? 8 : 3, push);
    WOODS.removeFaces(p.box, p.home.mesh, new Set(p.verts));
    hide(p);
    marks.forEach(m => { if (m.piece === p) m.mesh.visible = false; });
  };
  // whatever has lost its support comes down, lowest first, a few at a time
  const settle = () => {
    spans(true);
    const lost = pieces.filter(p => p.alive && !p.fixed && p.span === Infinity && !p.queued);
    lost.sort((a, b) => a.box.min.y - b.box.min.y);
    lost.forEach(p => { p.queued = true; queue.push(p); });
  };

  const damage = (p, amount, at, push, normal) => {
    p.hp -= amount;
    if (p.hp <= 0) {
      spray(at, p.mat, 7, push);
      remove(p, Math.max(p.size.x, p.size.y, p.size.z) > 0.7, push);
      settle();
      return;
    }
    spray(at, p.mat, 2, null);
    const m = marks[markAt = (markAt + 1) % marks.length];
    m.piece = p;
    m.mesh.position.copy(at).addScaledVector(normal, 0.006);
    m.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const left = p.hp / p.max;
    m.mesh.scale.setScalar(left < 0.6 ? 2.4 : 1);
    m.mesh.visible = true;
    if (left < 0.6) {                            // cracking: the whole piece darkens as it weakens
      const c = p.home.mesh.geometry.attributes.color.array, k = 0.65 + left * 0.5;
      p.verts.forEach(i => { for (let j = 0; j < 3; j++) c[i * 3 + j] = p.home.col[i * 3 + j] * k; });
      dirty.add(p.home);
    }
  };

  const pieceAt = (at, mesh, vert) => (cells.get(Math.floor(at.x / CELL) * 1000 + Math.floor(at.z / CELL)) || [])
    .find(p => p.alive && p.home.mesh === mesh && p.box.distanceToPoint(at) < 0.08 && p.verts.includes(vert));

  return {
    // called once, when the map has been built
    build: function (list, root) {
      pieces = []; meshes = []; queue = []; falling = [];
      scene = root;
      list.forEach(([mesh, kind]) => split(mesh, kind));
      setup();
      pool();
    },

    // a round has struck the map at hit.point. True if it comes out the other side and flies on.
    bullet: function (bl, hit, dir) {
      const tree = WOODS.trunkAt(hit.point);
      if (tree) {
        tree.hp -= bl.damage;
        spray(hit.point, 'wood', 4, dir);
        if (tree.hp <= 0) WOODS.fell(tree, dir);
        return false;
      }
      const tri = WOODS.lastTri();
      if (!tri || !tri.mesh) return false;       // the ground itself
      const p = pieceAt(hit.point, tri.mesh, tri.v);
      if (!p) return false;
      const u = new THREE.Vector3(tri[3] - tri[0], tri[4] - tri[1], tri[5] - tri[2]), w = new THREE.Vector3(tri[6] - tri[0], tri[7] - tri[1], tri[8] - tri[2]);
      const normal = u.cross(w).normalize();
      if (normal.dot(dir) > 0) normal.negate();
      // 100 damage gets through 1 inch of wood; less for a slow round, a slant or a harder material
      if (!bl.full) bl.full = bl.vel.length() || 1;
      const power = bl.damage / 100 * INCH * (bl.pierce ? 2 : 1) * Math.min(1, Math.pow(bl.vel.length() / bl.full, 2));
      const path = p.thick / Math.max(0.25, Math.abs(normal.dot(dir)));
      const need = path * MATS[p.mat].resist * (0.4 + 0.6 * p.hp / p.max);
      damage(p, bl.damage, hit.point, dir, normal);
      if (power <= need) return false;
      const keep = 1 - need / power;
      bl.damage *= keep;
      bl.vel.multiplyScalar(Math.sqrt(keep));
      bl.full *= Math.sqrt(keep);
      bl.pos.copy(hit.point).addScaledVector(dir, Math.min(path, 0.6) + 0.03);
      return bl.damage > 4;
    },

    // a grenade going off
    blast: function (at, radius) {
      if (!pieces.length) return;
      let broke = false;
      pieces.forEach(p => {
        if (!p.alive) return;
        const d = p.box.distanceToPoint(at);
        if (d > radius) return;
        p.hp -= 600 * (1 - d / radius);
        if (p.hp <= 0) { remove(p, false, null); broke = true; }
      });
      WOODS.trunksNear(at, radius).forEach(t => { t.hp -= 500; if (t.hp <= 0) WOODS.fell(t, new THREE.Vector3(t.x - at.x, 0, t.z - at.z).normalize()); });
      if (broke) settle();
    },

    tick: function (dt) {
      if (!pieces.length) return;
      for (let k = 0; k < 5 && queue.length; k++) {
        const p = queue.shift();
        p.queued = false;
        remove(p, true, null);
      }
      dirty.forEach(h => { h.mesh.geometry.attributes.position.needsUpdate = true; h.mesh.geometry.attributes.color.needsUpdate = true; });
      dirty.clear();
      falling.forEach(f => {
        if (f.rest) return;
        const p = f.mesh.position;
        f.vel -= 9.8 * dt;
        p.y += f.vel * dt;
        f.mesh.rotateOnAxis(f.axis, f.spin * dt);
        const floor = WOODS.floor(p.x, p.z, p.y - 0.6) + f.half;
        if (p.y <= floor) { p.y = floor; f.rest = true; }
      });
      chunks.forEach(c => {
        if (!c.mesh.visible) return;
        c.age += dt;
        c.vel.y -= 9.8 * dt;
        const p = c.mesh.position;
        p.addScaledVector(c.vel, dt);
        const floor = WOODS.height(p.x, p.z) + 0.02;
        if (p.y < floor) { p.y = floor; c.vel.set(0, 0, 0); c.spin = 0; }
        c.mesh.rotateX(c.spin * dt);
        if (c.age > 5) c.mesh.visible = false;
      });
    },

    // a new round: everything is put back
    reset: function () {
      if (!pieces.length) return;
      meshes.forEach(h => {
        const g = h.mesh.geometry;
        g.attributes.position.array.set(h.pos);
        g.attributes.color.array.set(h.col);
        dirty.add(h);
      });
      pieces.forEach(p => { p.alive = true; p.hp = p.max; p.queued = false; });
      queue = [];
      falling.forEach(f => { scene.remove(f.mesh); f.mesh.geometry.dispose(); });
      falling = [];
      chunks.forEach(c => { c.mesh.visible = false; });
      marks.forEach(m => { m.mesh.visible = false; });
      WOODS.restore();
    }
  };
})();
