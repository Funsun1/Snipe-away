// Deaths. A fallen soldier becomes a jointed body: fifteen points held together at their real lengths,
// pushed where the round struck, colliding with the ground and walls. Once it lies still it is baked
// into a single mesh, so old bodies cost one draw call each and no more work.

const RAGDOLL = (function () {
  // joints of the standing model (it faces +z, so its right side is -x)
  const REST = [
    [-0.095, 0.95, 0], [0.095, 0.95, 0],            // 0 1  hips
    [-0.208, 1.425, 0], [0.205, 1.425, 0.005],      // 2 3  shoulders
    [0, 1.25, 0.13], [0, 1.25, -0.12],              // 4 5  breast and back, which give the chest its depth
    [0, 1.7, 0],                                    // 6    head
    [-0.265, 1.165, 0.015], [-0.115, 1.185, 0.085], // 7 8  right elbow, wrist
    [0.225, 1.17, 0.13], [0.0, 1.235, 0.315],       // 9 10 left elbow, wrist
    [-0.095, 0.51, 0.012], [-0.095, 0.09, 0],       // 11 12 right knee, ankle
    [0.095, 0.51, 0.012], [0.095, 0.09, 0]          // 13 14 left knee, ankle
  ];
  const RADIUS = [0.115, 0.115, 0.1, 0.1, 0.04, 0.05, 0.125, 0.055, 0.05, 0.055, 0.05, 0.07, 0.085, 0.07, 0.085];
  const MASS = [4, 4, 3, 3, 2, 2, 2, 1, 0.6, 1, 0.6, 2, 1.2, 2, 1.2];
  // which points each mesh hangs between: [name, from, to, across-from, across-to]
  const BONES = [
    ['torso', [0, 1], [2, 3], 0, 1], ['head', [2, 3], [6], 2, 3],
    ['upperR', [2], [7], 2, 3], ['foreR', [7], [8], 2, 3], ['upperL', [3], [9], 2, 3], ['foreL', [9], [10], 2, 3],
    ['thighR', [0], [11], 0, 1], ['shinR', [11], [12], 0, 1], ['thighL', [1], [13], 0, 1], ['shinL', [13], [14], 0, 1]
  ];
  const len = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1], REST[a][2] - REST[b][2]);
  const LINKS = [];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) LINKS.push([a, b, len(a, b), 0]);      // the chest and hips are one solid piece
  [[6, 2], [6, 3], [2, 7], [7, 8], [3, 9], [9, 10], [0, 11], [11, 12], [1, 13], [13, 14]].forEach(([a, b]) => LINKS.push([a, b, len(a, b), 0]));
  // [a, b, least, most]: how far things may fold
  const LIMITS = [[6, 4, 0.4, 0.55], [6, 5, 0.4, 0.55], [6, 0, 0.66, 0.9], [6, 1, 0.66, 0.9],
    [2, 8, 0.2, 9], [3, 10, 0.2, 9], [7, 4, 0.2, 9], [9, 4, 0.2, 9], [8, 4, 0.13, 9], [10, 4, 0.13, 9], [8, 5, 0.22, 9], [10, 5, 0.22, 9],
    [0, 12, 0.4, 9], [1, 14, 0.4, 9], [11, 13, 0.16, 0.75], [12, 14, 0.14, 1.0], [11, 2, 0.42, 9], [13, 3, 0.42, 9]];

  const bodies = [];
  let parts = new Map();
  const V = () => new THREE.Vector3();
  const rand = (a, b) => a + Math.random() * (b - a);

  // the soldier cut into its pieces, sewn once for each kind of uniform
  function geometryFor(mesh) {
    const args = mesh.userData.soldier, key = args.join();
    if (mesh.userData.monk) return CHARS.parts(args);
    if (!parts.has(key)) parts.set(key, soldierParts(...args));
    return parts.get(key);
  }

  function basis(a, b, side, out) {
    const y = b.clone().sub(a).normalize();
    const x = side.clone().addScaledVector(y, -side.dot(y));
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(y, -y.x);
    x.normalize();
    return out.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
  }
  const middle = (list, pick) => list.reduce((sum, i) => sum.add(pick(i)), V()).multiplyScalar(1 / list.length);
  const restAt = i => new THREE.Vector3(...REST[i]);

  function place(body) {
    const at = i => body.p[i];
    const turn = new THREE.Matrix4(), back = new THREE.Matrix4();
    BONES.forEach(([name, from, to, s0, s1], k) => {
      const a = middle(from, at), b = middle(to, at), a0 = middle(from, restAt), b0 = middle(to, restAt);
      basis(a, b, at(s1).clone().sub(at(s0)), turn);
      basis(a0, b0, restAt(s1).sub(restAt(s0)), back).transpose();
      const m = body.meshes[k].matrix;
      m.makeTranslation(a.x, a.y, a.z).multiply(turn).multiply(back).multiply(new THREE.Matrix4().makeTranslation(-a0.x, -a0.y, -a0.z));
      body.meshes[k].matrixWorldNeedsUpdate = true;
    });
    // the rifle falls on its own and rolls onto its side as it goes
    const g = body.gun, a = g.p[0], b = g.p[1];
    const dir = b.clone().sub(a).normalize();
    const flat = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    const roll = new THREE.Vector3(0, 1, 0).multiplyScalar(g.roll).addScaledVector(flat, 1 - g.roll);
    basis(a, b, roll, turn);
    basis(g.rest[0], g.rest[1], new THREE.Vector3(1, 0, 0), back).transpose();
    g.mesh.matrix.makeTranslation(a.x, a.y, a.z).multiply(turn).multiply(back).multiply(new THREE.Matrix4().makeTranslation(-g.rest[0].x, -g.rest[0].y, -g.rest[0].z));
    g.mesh.matrixWorldNeedsUpdate = true;
  }

  // everything still, so sew it into one piece
  function bake(body) {
    const names = ['position', 'normal', 'color', 'uv', 'fab'], data = names.map(() => []);
    const all = body.meshes.concat(body.gun.mesh);
    all.forEach(mesh => {
      const g = mesh.geometry.clone().applyMatrix4(mesh.matrix);
      names.forEach((n, i) => { const src = g.getAttribute(n).array; for (let k = 0; k < src.length; k++) data[i].push(src[k]); });
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    names.forEach((n, i) => out.setAttribute(n, new THREE.Float32BufferAttribute(data[i], all[0].geometry.getAttribute(n).itemSize)));
    const one = new THREE.Mesh(out, all[0].material);
    all.forEach(mesh => mesh.parent.remove(mesh));
    body.scene.add(one);
    body.baked = one;
  }

  function collide(p, prev, r, world) {
    // walls first, one direction at a time, so a body can slide along them
    if (world.blocked(p.x, p.z, r) && !world.blocked(prev.x, prev.z, r)) {
      if (!world.blocked(prev.x, p.z, r)) p.x = prev.x;
      else if (!world.blocked(p.x, prev.z, r)) p.z = prev.z;
      else { p.x = prev.x; p.z = prev.z; }
    }
    const floor = world.ground(p.x, p.z) + r;
    if (p.y >= floor) return false;
    p.y = floor;
    return true;
  }

  function step(body, dt) {
    const { p, prev, v, world } = body;
    body.t += dt;
    for (let i = 0; i < p.length; i++) {
      prev[i].copy(p[i]);
      v[i].y -= 9.8 * dt;
      v[i].multiplyScalar(0.996);
      p[i].addScaledVector(v[i], dt);
    }
    // the legs give way over a moment rather than all at once; a wounded leg gives way first
    [[0, 12, 0], [1, 14, 1]].forEach(([hip, ankle, side]) => {
      const hold = body.hold[side];
      if (body.t >= hold) return;
      const want = p[ankle].y + body.stand[side] * (1 - 0.45 * body.t / hold);
      if (p[hip].y < want) p[hip].y += (want - p[hip].y) * 0.3 * (1 - body.t / hold);
    });
    const d = V(), right = V(), up = V(), front = V();
    for (let pass = 0; pass < 5; pass++) {
      const pull = (a, b, want) => {
        d.subVectors(p[b], p[a]);
        const l = d.length() || 1e-6, k = (l - want) / l / (1 / MASS[a] + 1 / MASS[b]);
        p[a].addScaledVector(d, k / MASS[a]);
        p[b].addScaledVector(d, -k / MASS[b]);
      };
      LINKS.forEach(([a, b, l]) => pull(a, b, l));
      LIMITS.forEach(([a, b, least, most]) => {
        const l = p[a].distanceTo(p[b]);
        if (l < least) pull(a, b, least); else if (l > most) pull(a, b, most);
      });
      // knees only bend one way and legs only swing so far behind
      right.subVectors(p[1], p[0]).normalize();
      up.addVectors(p[2], p[3]).sub(p[0]).sub(p[1]).normalize();
      front.crossVectors(right, up).normalize();
      [[0, 11, 12], [1, 13, 14]].forEach(([hip, knee, ankle]) => {
        d.copy(p[knee]).sub(p[hip]).multiplyScalar(2).sub(p[ankle]).add(p[hip]);
        const out = d.dot(front) / 2;
        if (out < 0.015) { p[knee].addScaledVector(front, (0.015 - out) * 0.5); p[ankle].addScaledVector(front, -(0.015 - out) * 0.25); }
        d.subVectors(p[knee], p[hip]).normalize();
        const behind = d.dot(front);
        if (behind < -0.4) p[knee].addScaledVector(front, (-0.4 - behind) * 0.15);
      });
    }
    let moving = 0;
    for (let i = 0; i < p.length; i++) {
      const down = collide(p[i], prev[i], RADIUS[i], world);
      v[i].subVectors(p[i], prev[i]).multiplyScalar(1 / dt);
      if (down) { v[i].x *= 0.8; v[i].z *= 0.8; v[i].y = Math.max(0, v[i].y) * 0.2; }
      if (v[i].lengthSq() > 49) v[i].setLength(7);
      moving = Math.max(moving, v[i].length());
    }
    const g = body.gun;
    g.p.forEach((q, i) => {
      g.prev[i].copy(q);
      g.v[i].y -= 9.8 * dt;
      q.addScaledVector(g.v[i], dt);
    });
    d.subVectors(g.p[1], g.p[0]);
    const slack = (d.length() - g.len) / d.length() / 2;
    g.p[0].addScaledVector(d, slack);
    g.p[1].addScaledVector(d, -slack);
    g.p.forEach((q, i) => {
      const down = collide(q, g.prev[i], 0.04, world);
      g.v[i].subVectors(q, g.prev[i]).multiplyScalar(1 / dt);
      if (down) { g.v[i].multiplyScalar(0.7); g.roll = Math.max(0, g.roll - dt * 3); }
      moving = Math.max(moving, g.v[i].length() * 0.5);
    });
    body.still = moving < 0.12 ? body.still + dt : 0;
  }

  return {
    // sew the pieces for everyone now, so the first death of a round does not stutter
    warm: function (bots) { bots.forEach(b => geometryFor(b.el.object3D.children[0])); },

    // bot: who fell. hit: { point, dir, blast } in the world. world: { ground(x, z), blocked(x, z, r) }
    spawn: function (scene, bot, hit, world, motion) {
      if (bodies.length >= 16) this.remove(bodies[0]);
      const o = bot.el.object3D, mesh = o.children[0], geo = geometryFor(mesh);
      o.updateMatrixWorld(true);
      const m = mesh.matrixWorld.clone();
      const body = { scene: scene, world: world, t: 0, still: 0, meshes: [], baked: null };
      const rig = mesh.userData.rig;                       // fall from exactly the pose they were in
      body.p = rig ? rig.J.map(r => r.clone().applyMatrix4(m)) : REST.map(r => new THREE.Vector3(...r).applyMatrix4(m));
      body.stand = [body.p[0].y - body.p[12].y, body.p[1].y - body.p[14].y];
      body.prev = body.p.map(q => q.clone());
      const moving = motion ? new THREE.Vector3(motion.x, 0, motion.z) : V();
      const forward = new THREE.Vector3(0, 0, 1).transformDirection(m), side = new THREE.Vector3(forward.z, 0, -forward.x);
      const dir = hit ? hit.dir.clone().normalize() : forward.clone().negate();
      const point = hit ? hit.point : body.p[4];
      // which part took it
      let near = 0;
      body.p.forEach((q, i) => { if (q.distanceTo(point) < body.p[near].distanceTo(point)) near = i; });
      const leg = near >= 11 ? (near >= 13 ? 1 : 0) : -1, arm = near >= 7 && near <= 10 ? (near >= 9 ? 1 : 0) : -1, skull = near === 6;
      const strength = hit && hit.blast ? 6 : leg >= 0 || arm >= 0 ? 4.2 : skull ? 4 : 3;
      const stagger = rand(-0.7, 0.7), lean = rand(-0.6, 0.9);
      body.v = body.p.map((q, i) => {
        const near2 = Math.exp(-q.distanceToSquared(point) / (hit && hit.blast ? 0.5 : 0.055));
        const high = Math.max(0, Math.min(1, (REST[i][1] - 0.5) / 1.2));
        const v = moving.clone().multiplyScalar(0.8)
          .addScaledVector(dir, strength * near2 + 0.5 * high)
          .addScaledVector(side, stagger * high).addScaledVector(forward, lean * high * 0.6);
        if (hit && hit.blast) v.y += 2.5 + Math.random();
        v.x += rand(-0.15, 0.15); v.z += rand(-0.15, 0.15);
        return v;
      });
      [11, 13].forEach(k => body.v[k].addScaledVector(forward, rand(0.4, 1.3)));       // the knees buckle forward
      const time = skull ? 0.1 : hit && hit.blast ? 0 : rand(0.25, 0.75);
      body.hold = [time * rand(0.6, 1), time * rand(0.6, 1)];
      if (leg >= 0) { body.hold[leg] = 0; body.hold[1 - leg] = rand(0.45, 0.8); }
      body.part = leg >= 0 ? 'leg' : arm >= 0 ? 'arm' : skull ? 'head' : 'torso';

      BONES.forEach(([name]) => {
        const piece = new THREE.Mesh(geo[name], mesh.material);
        piece.matrixAutoUpdate = false;
        piece.frustumCulled = false;
        scene.add(piece);
        body.meshes.push(piece);
      });
      const gun = new THREE.Mesh(geo.rifle, mesh.material);
      gun.matrixAutoUpdate = false;
      gun.frustumCulled = false;
      scene.add(gun);
      const rest = [new THREE.Vector3(-0.08, 1.27, -0.06), new THREE.Vector3(-0.08, 1.29, 0.6)];
      const gp = (rig ? rig.gun : rest).map(q => q.clone().applyMatrix4(m));
      body.gun = {
        mesh: gun, rest: rest, p: gp, prev: gp.map(q => q.clone()), len: gp[0].distanceTo(gp[1]), roll: 1,
        v: gp.map(() => moving.clone().add(new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1))).addScaledVector(dir, 0.8))
      };
      place(body);
      bodies.push(body);
      return body;
    },

    tick: function (dt) {
      bodies.forEach(body => {
        if (body.baked) return;
        step(body, dt / 2);
        step(body, dt / 2);
        place(body);
        if ((body.t > 1 && body.still > 0.5) || body.t > 6) bake(body);
      });
    },

    remove: function (body) {
      const i = bodies.indexOf(body);
      if (i >= 0) bodies.splice(i, 1);
      if (body.baked) { body.scene.remove(body.baked); body.baked.geometry.dispose(); }
      else body.meshes.concat(body.gun.mesh).forEach(m => body.scene.remove(m));
    },

    clear: function () { while (bodies.length) this.remove(bodies[0]); },
    bodies: bodies
  };
})();
