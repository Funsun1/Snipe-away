// The bots' bodies. One skinned mesh each (still one draw call), moved by code rather than by canned clips:
// feet are planted on the ground and stay put until they lift for the next step, knees and elbows are solved
// to reach, the hips ride over the planted leg, and the rifle is raised, lowered and aimed with both hands on it.

const RIG = (function () {
  // the same fifteen joints a falling body uses (the standing model faces +z, so its right side is -x)
  const REST = [
    [-0.095, 0.95, 0], [0.095, 0.95, 0],
    [-0.208, 1.425, 0], [0.205, 1.425, 0.005],
    [0, 1.25, 0.13], [0, 1.25, -0.12],
    [0, 1.7, 0],
    [-0.265, 1.165, 0.015], [-0.115, 1.185, 0.085],
    [0.225, 1.17, 0.13], [0.0, 1.235, 0.315],
    [-0.095, 0.51, 0.012], [-0.095, 0.09, 0],
    [0.095, 0.51, 0.012], [0.095, 0.09, 0]
  ];
  const BONES = ['torso', 'head', 'upperR', 'foreR', 'upperL', 'foreL', 'rifle', 'thighR', 'shinR', 'thighL', 'shinL', 'footR', 'footL'];
  const B = {};
  BONES.forEach((n, i) => { B[n] = i; });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const restAt = i => V(...REST[i]);
  const dist = (a, b) => restAt(a).distanceTo(restAt(b));
  const THIGH_L = dist(0, 11), SHIN_L = dist(11, 12);
  const ARM = [[dist(2, 7), dist(7, 8)], [dist(3, 9), dist(9, 10)]];
  const HIP_Y = 0.95, ANKLE = 0.09;
  const PIVOT = V(-0.08, 1.3, -0.06);                 // the rifle's butt, on the model as it was built
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, rate * dt);
  const geometries = new Map();
  let material = null;

  // every piece of the soldier in one buffer, each corner tied to its bone
  function build(args) {
    const key = [args[1], args[2], args[0] % 2, args[3]].join();
    if (geometries.has(key)) return geometries.get(key);
    const parts = soldierParts(...args);
    const names = ['position', 'normal', 'color', 'uv', 'fab'], data = names.map(() => []), index = [], weight = [];
    Object.keys(parts).forEach(name => {
      const g = parts[name], bone = B[name], side = name.slice(-1), p = g.getAttribute('position');
      names.forEach((n, i) => { const src = g.getAttribute(n).array; for (let k = 0; k < src.length; k++) data[i].push(src[k]); });
      for (let v = 0; v < p.count; v++) {
        const y = p.getY(v);
        let a = bone, b = bone, w = 1;
        if (name.startsWith('shin')) {              // the boot is its own joint, blended at the ankle
          const k = clamp((0.2 - y) / 0.09, 0, 1);
          a = B['foot' + side]; b = bone; w = k;
        } else if (name.startsWith('thigh') && y < 0.56) {   // share the knee, so it never opens up
          a = B['shin' + side]; w = clamp((0.56 - y) / 0.1, 0, 0.6); b = bone;
        }
        index.push(a, b, 0, 0);
        weight.push(w, 1 - w, 0, 0);
      }
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    names.forEach((n, i) => out.setAttribute(n, new THREE.Float32BufferAttribute(data[i], n === 'uv' ? 2 : n === 'fab' ? 1 : 3)));
    out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    geometries.set(key, out);
    return out;
  }

  // ---------- hit shapes: a capsule for each part of the body, wherever it is now ----------
  const SHAPES = [
    ['head', 6, 6, 0.135], ['torso', 'hips', 'chest', 0.185],
    ['arm', 2, 7, 0.07], ['arm', 7, 8, 0.06], ['arm', 3, 9, 0.07], ['arm', 9, 10, 0.06],
    ['leg', 0, 11, 0.105], ['leg', 11, 12, 0.085], ['leg', 1, 13, 0.105], ['leg', 13, 14, 0.085]
  ];
  const sa = V(), sb = V(), onRay = V(), onSeg = V();
  function raycast(raycaster, found) {
    const J = this.userData.rig.J, m = this.matrixWorld, ray = raycaster.ray;
    let best = null;
    SHAPES.forEach(([part, a, b, r]) => {
      if (a === 'hips') { sa.addVectors(J[0], J[1]).multiplyScalar(0.5); sb.addVectors(J[2], J[3]).multiplyScalar(0.5); sb.lerp(sa, 0.1); }
      else { sa.copy(J[a]); sb.copy(J[b]); }
      sa.applyMatrix4(m);
      sb.applyMatrix4(m);
      const d2 = ray.distanceSqToSegment(sa, sb, onRay, onSeg);
      if (d2 > r * r) return;
      const far = ray.origin.distanceTo(onRay) - Math.sqrt(r * r - d2);
      if (far < raycaster.near || far > raycaster.far || (best && far >= best.distance)) return;
      best = { distance: Math.max(0, far), part: part };
    });
    if (!best) return;
    found.push({ distance: best.distance, part: best.part, point: ray.at(best.distance, V()), object: this });
  }

  function make(n, team, heavy, teamColor) {
    const args = [n, team, !!heavy, teamColor];
    const monk = CHARS.ready('monk');
    if (!monk) material = material || FABRIC.material();
    const mesh = new THREE.SkinnedMesh(monk ? CHARS.skinned(args, 0) : build(args), monk ? CHARS.material('monk') : material);
    mesh.userData.monk = monk;
    if (!monk) CHARS.when('monk', () => { mesh.geometry = CHARS.skinned(args, 0); mesh.material = CHARS.material('monk'); mesh.userData.monk = true; });
    const bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    mesh.bind(new THREE.Skeleton(bones, BONES.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.5);
    mesh.raycast = raycast;
    mesh.userData.soldier = args;
    mesh.userData.rig = {
      J: REST.map(r => V(...r)), gun: [V(-0.08, 1.27, -0.06), V(-0.08, 1.29, 0.6)],
      M: BONES.map(() => new THREE.Matrix4()), feet: null, last: null, vel: V(0, 0, 0),
      aim: 0, crouch: 0, headYaw: 0, headPitch: 0, pitch: 0, lean: 0, twist: 0, hip: 0.93, flinch: 0, kick: 0, t: Math.random() * 20
    };
    commit(mesh);
    return mesh;
  }

  // hand the matrices to the graphics card
  function commit(mesh) {
    const s = mesh.userData.rig;
    mesh.updateWorldMatrix(true, false);
    mesh.skeleton.bones.forEach((b, i) => b.matrixWorld.multiplyMatrices(mesh.matrixWorld, s.M[i]));
  }

  // ---------- maths for limbs ----------
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), tmpX = V(), tmpY = V(), tmpZ = V();
  function frame(a, b, side, out) {
    tmpY.subVectors(b, a).normalize();
    tmpX.copy(side).addScaledVector(tmpY, -side.dot(tmpY));
    if (tmpX.lengthSq() < 1e-6) tmpX.set(0, 0, 1).addScaledVector(tmpY, -tmpY.z);
    tmpX.normalize();
    tmpZ.crossVectors(tmpX, tmpY);
    return out.makeBasis(tmpX, tmpY, tmpZ);
  }
  // the matrix that carries a piece lying from a0 to b0 (as built) to lie from a to b
  function carry(out, a, b, side, a0, b0, side0) {
    frame(a, b, side, m1);
    frame(a0, b0, side0, m2).transpose();
    return out.makeTranslation(a.x, a.y, a.z).multiply(m1).multiply(m2).multiply(m1.makeTranslation(-a0.x, -a0.y, -a0.z));
  }
  // two bones from root towards target, bending towards pole. writes the middle joint and the end
  function solve(root, target, l1, l2, pole, mid, end) {
    const d = V().subVectors(target, root);
    const len = clamp(d.length(), Math.abs(l1 - l2) + 0.004, l1 + l2 - 0.002);
    d.normalize();
    const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const bend = V().copy(pole).addScaledVector(d, -pole.dot(d));
    if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1);
    bend.normalize();
    mid.copy(root).addScaledVector(d, along).addScaledVector(bend, out);
    end.copy(root).addScaledVector(d, len);
  }
  // which way the middle joint sticks out from the line between the ends
  const bent = (a, b, c) => { const d = V().subVectors(c, a).normalize(), v = V().subVectors(b, a); return v.addScaledVector(d, -v.dot(d)).normalize(); };

  // ---------- feet ----------
  // Each foot is either planted (fixed to a spot in the world) or swinging to the next spot.
  function newFoot(side) { return { side: side, at: V(), from: V(), to: V(), yaw: 0, fromYaw: 0, toYaw: 0, t: 1, dur: 0.3, lift: 0, pitch: 0 }; }

  function home(side, pos, yaw, stance, vel, ahead, ground) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const x = side * (0.115 + stance * 0.035), z = stance * (side > 0 ? 0.2 : -0.17);     // left foot forward when ready
    const out = V(pos.x + x * c + z * s + vel.x * ahead, 0, pos.z - x * s + z * c + vel.z * ahead);
    out.y = ground(out.x, out.z);
    return out;
  }

  function stepFeet(st, pos, yaw, vel, speed, stance, ground, dt) {
    if (!st.feet || Math.hypot(st.feet[0].at.x - pos.x, st.feet[0].at.z - pos.z) > 1.6 || Math.hypot(st.feet[1].at.x - pos.x, st.feet[1].at.z - pos.z) > 1.6) {
      st.feet = [newFoot(-1), newFoot(1)];
      st.feet.forEach(f => { f.at.copy(home(f.side, pos, yaw, stance, V(0, 0, 0), 0, ground)); f.yaw = yaw + f.side * 0.1; });
      return;
    }
    const moving = speed > 0.18;
    // how long a foot is in the air, and how long the other one then carries you
    const swing = moving ? clamp(0.46 - speed * 0.07, 0.19, 0.42) : 0.28;
    const stride = moving ? clamp(0.42 + speed * 0.14, 0.45, 0.95) : 0.3;
    const busy = st.feet.filter(f => f.t < 1);
    st.feet.forEach(f => {
      if (f.t >= 1) return;
      f.t = Math.min(1, f.t + dt / f.dur);
      // keep aiming the swing at where the body will be when it lands
      f.to.copy(home(f.side, pos, yaw, stance, vel, moving ? (1 - f.t) * f.dur + Math.min(stride * 0.5, speed * 0.2) / Math.max(speed, 0.01) : 0, ground));
      const k = f.t * f.t * (3 - 2 * f.t);
      f.at.lerpVectors(f.from, f.to, k);
      const high = moving ? 0.07 + Math.min(0.13, speed * 0.035) : 0.045;
      f.lift = Math.sin(Math.PI * f.t) * high + Math.abs(f.to.y - f.from.y) * Math.sin(Math.PI * f.t) * 0.5;
      f.yaw = f.fromYaw + wrap(f.toYaw - f.fromYaw) * k;
      f.pitch = Math.sin(Math.PI * 2 * f.t) * (moving ? Math.min(0.55, 0.18 + speed * 0.1) : 0.12);   // toe trails, then reaches
      if (f.t >= 1) { f.lift = 0; f.pitch = 0; f.at.copy(f.to); if (speed > 0.35) st.landed = speed; }      // heard in SFX.others
    });
    // choose which foot goes next: the one furthest from where it should be
    let pick = null, worst = 0;
    st.feet.forEach(f => {
      if (f.t < 1) return;
      const want = home(f.side, pos, yaw, stance, V(0, 0, 0), 0, ground);
      let off = Math.hypot(f.at.x - want.x, f.at.z - want.z) + Math.abs(wrap(yaw + f.side * 0.1 - f.yaw)) * 0.22;
      if (moving) off = ((want.x - f.at.x) * vel.x + (want.z - f.at.z) * vel.z) / speed + Math.max(0, off - stride) + 0.001 * (f.side === st.lastStep ? -1 : 1);
      if (off > worst) { worst = off; pick = f; }
    });
    if (!pick) return;
    const other = st.feet[pick.side < 0 ? 1 : 0];
    const need = moving ? Math.max(0.06, stride * 0.28) : 0.13;
    const running = speed > 2.8;
    // walking keeps one foot down; running lets them overlap in the air
    if (worst < need || (busy.length && (!running || other.t < 0.62))) return;
    pick.t = 0;
    pick.dur = swing;
    pick.from.copy(pick.at);
    pick.fromYaw = pick.yaw;
    pick.toYaw = yaw + pick.side * 0.1;
    st.lastStep = pick.side;
  }

  // ---------- one frame ----------
  const X = V(1, 0, 0);
  // want: { ground(x,z), aim 0..1, crouch 0..1, look: {yaw, pitch} relative to the body, pitch, flinch, kick }
  function animate(mesh, want, dt) {
    const st = mesh.userData.rig, body = mesh.parent;
    const pos = body.position, yaw = body.rotation.y, ground = want.ground;
    if (mesh.userData.monk) {                      // far off, a much lighter figure
      const cam = mesh.userData.camera || (mesh.userData.camera = document.querySelector('a-scene').camera);
      if (cam) {
        const e = cam.matrixWorld.elements, d = Math.hypot(e[12] - pos.x, e[14] - pos.z), lod = d > (mesh.userData.lod ? 18 : 21) ? 1 : 0;
        if (lod !== (mesh.userData.lod || 0)) { mesh.userData.lod = lod; mesh.geometry = CHARS.skinned(mesh.userData.soldier, lod); }
      }
    }
    dt = Math.max(0.001, Math.min(0.05, dt));
    st.t += dt;
    if (!st.last || Math.hypot(pos.x - st.last.x, pos.z - st.last.z) > 1) { st.last = pos.clone(); st.vel.set(0, 0, 0); st.feet = null; }
    const k = Math.min(1, dt * 10);
    st.vel.x += ((pos.x - st.last.x) / dt - st.vel.x) * k;
    st.vel.z += ((pos.z - st.last.z) / dt - st.vel.z) * k;
    st.last.copy(pos);
    const speed = Math.hypot(st.vel.x, st.vel.z);
    st.aim = st.aim + clamp((want.aim || 0) - st.aim, -3 * dt, 4.2 * dt);
    st.crouch = st.crouch + clamp((want.crouch || 0) - st.crouch, -3.2 * dt, 2.8 * dt);
    const aim = st.aim * st.aim * (3 - 2 * st.aim), crouch = st.crouch * st.crouch * (3 - 2 * st.crouch);
    const look = want.look || { yaw: 0, pitch: 0 };
    st.headYaw = ease(st.headYaw, clamp(look.yaw, -1.25, 1.25), 6, dt);
    st.headPitch = ease(st.headPitch, clamp(look.pitch, -0.6, 0.6), 6, dt);
    st.pitch = ease(st.pitch, clamp(want.pitch || 0, -0.55, 0.55), 9, dt);

    stepFeet(st, pos, yaw, st.vel, speed, Math.max(aim * (speed < 0.5 ? 1 : 0.25), crouch), ground, dt);

    // world to the model's own space: it stands at pos, turned by yaw
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const local = p => V((p.x - pos.x) * c - (p.z - pos.z) * s, p.y - pos.y, (p.x - pos.x) * s + (p.z - pos.z) * c);
    const ankles = st.feet.map(f => local(V(f.at.x, f.at.y + ANKLE + f.lift, f.at.z)));
    const forward = (st.vel.x * s + st.vel.z * c), sideways = (st.vel.x * c - st.vel.z * s);

    // hips: down for crouching, over the planted foot, and never higher than the legs can reach
    const run = clamp((speed - 2.2) / 1.6, 0, 1);
    let hip = 0.925 - crouch * 0.36 - run * 0.055 - aim * 0.018 + Math.sin(st.t * 1.7) * 0.003;
    const planted = st.feet.map(f => f.t >= 1 ? 1 : 0);
    let sway = 0;
    st.feet.forEach((f, i) => { if (f.t < 1) sway += (ankles[1 - i].x > 0 ? 1 : -1) * Math.sin(Math.PI * f.t) * 0.028 * (1 - run * 0.7); });
    ankles.forEach((a, i) => {
      if (!planted[i]) return;
      const dx = a.x - (i ? 0.095 : -0.095) - sway, dz = a.z, flat = Math.min(0.72, Math.hypot(dx, dz));
      hip = Math.min(hip, a.y + Math.sqrt((THIGH_L + SHIN_L - 0.004) * (THIGH_L + SHIN_L - 0.004) - flat * flat));
    });
    hip = Math.max(0.46, hip);
    st.hip = hip < st.hip ? ease(st.hip, hip, 22, dt) : ease(st.hip, hip, 11, dt);

    st.flinch = Math.max(0, st.flinch - dt * 3.5);
    if (want.flinch) st.flinch = 1;
    st.kick = Math.max(0, st.kick - dt * 7);
    if (want.kick) st.kick = 1;
    st.lean = ease(st.lean, clamp(forward * 0.055, -0.08, 0.2) + crouch * 0.3 + aim * 0.07, 7, dt);
    // shoulders turn with the eyes, and against the swinging leg while walking
    const legSwing = clamp((ankles[1].z - ankles[0].z) * 0.22, -0.14, 0.14);
    st.twist = ease(st.twist, st.headYaw * 0.35 * (1 - aim) - legSwing * (1 - aim) + aim * 0.14, 8, dt);

    const J = st.J;
    J[0].set(-0.095 + sway, st.hip, -crouch * 0.06);
    J[1].set(0.095 + sway, st.hip, -crouch * 0.06);

    // the torso turns and leans about the waist
    const waist = V(sway, st.hip + 0.07, -crouch * 0.06);
    const spine = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(st.lean - st.flinch * 0.14 - st.pitch * 0.45 * aim, st.twist, clamp(-sideways * 0.025, -0.07, 0.07) - sway * 0.6, 'YXZ'));
    const torso = st.M[B.torso];
    torso.makeTranslation(waist.x, waist.y, waist.z).multiply(spine).multiply(m1.makeTranslation(0, -(HIP_Y + 0.07), 0));
    const onTorso = (x, y, z) => V(x, y, z).applyMatrix4(torso);
    J[2].copy(onTorso(...REST[2]));
    J[3].copy(onTorso(...REST[3]));
    J[4].copy(onTorso(...REST[4]));
    J[5].copy(onTorso(...REST[5]));

    // head: looks where it is interested, tucks down to the sights when aiming
    const neck = onTorso(0, 1.55, 0);
    const head = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-st.headPitch * (1 - aim) - st.pitch * aim + aim * 0.1, st.headYaw * (1 - aim), -aim * 0.17, 'YXZ'));
    st.M[B.head].makeTranslation(neck.x - aim * 0.035, neck.y - aim * 0.012, neck.z + aim * 0.02).multiply(head).multiply(m1.makeTranslation(0, -1.55, 0));
    J[6].set(...REST[6]).applyMatrix4(st.M[B.head]);

    // rifle: from low across the body up into the shoulder
    const butt = onTorso(
      -0.075 - 0.035 * aim,
      1.29 + 0.235 * aim - (1 - aim) * 0.005 * Math.sin(st.t * 2.1),
      0.015 - 0.035 * aim - st.kick * 0.03);
    const carryYaw = 0.5 * (1 - aim) + st.twist * (1 - aim), carryPitch = (0.62 - run * 0.15) * (1 - aim);     // muzzle down and across
    const gun = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
      carryPitch - st.pitch * aim - st.kick * 0.05,
      carryYaw + st.twist * 0.2 * aim - (st.twist - 0.14) * aim * 0.8, 0, 'YXZ'));
    const R = st.M[B.rifle];
    R.makeTranslation(butt.x, butt.y, butt.z).multiply(gun).multiply(m1.makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z));
    st.gun[0].set(-0.08, 1.27, -0.06).applyMatrix4(R);
    st.gun[1].set(-0.08, 1.29, 0.6).applyMatrix4(R);

    // both hands stay on it; the elbows find their own way
    [[2, 7, 8, 'upperR', 'foreR', ARM[0], V(-1, -0.65 + aim * 0.45, -0.35)], [3, 9, 10, 'upperL', 'foreL', ARM[1], V(0.75, -1, -0.1)]].forEach(([sh, el, wr, up, fore, len, pole]) => {
      const grip = V(...REST[wr]).applyMatrix4(R);
      solve(J[sh], grip, len[0], len[1], pole, J[el], J[wr]);
      carry(st.M[B[up]], J[sh], J[el], bent(J[sh], J[el], J[wr]), restAt(sh), restAt(el), bent(restAt(sh), restAt(el), restAt(wr)));
      // the hand turns with the rifle it holds
      const roll = V().setFromMatrixColumn(R, 0);
      carry(st.M[B[fore]], J[el], J[wr], roll, restAt(el), restAt(wr), X);
    });

    // legs: knees bend towards the toes
    st.feet.forEach((f, i) => {
      const hipAt = J[i], knee = J[11 + i * 2], ankle = J[12 + i * 2];
      const turn = wrap(f.yaw - yaw);
      const toe = V(Math.sin(turn), 0, Math.cos(turn));
      const pole = V(toe.x + (i ? 0.12 : -0.12), 0.15, toe.z);
      solve(hipAt, ankles[i], THIGH_L, SHIN_L, pole, knee, ankle);
      const across = V(Math.cos(turn), 0, -Math.sin(turn));
      carry(st.M[B[i ? 'thighL' : 'thighR']], hipAt, knee, across, restAt(i), restAt(11 + i * 2), X);
      carry(st.M[B[i ? 'shinL' : 'shinR']], knee, ankle, across, restAt(11 + i * 2), restAt(12 + i * 2), X);
      // the boot lies along the ground: measure the slope under heel and toe
      const h = Math.cos(f.yaw), hs = Math.sin(f.yaw);
      const slope = Math.atan2(ground(f.at.x + hs * 0.14, f.at.z + h * 0.14) - ground(f.at.x - hs * 0.07, f.at.z - h * 0.07), 0.21);
      // kneeling or stretched far behind, the heel comes up
      const heel = f.t >= 1 ? clamp((-ankle.z - 0.12) * 1.5, 0, 0.6) * (0.4 + crouch) : 0;
      const rest = restAt(12 + i * 2);
      const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-clamp(slope, -0.6, 0.6) * (f.t >= 1 ? 1 : f.t) + f.pitch + heel, turn, 0, 'YXZ'));
      st.M[B[i ? 'footL' : 'footR']].makeTranslation(ankle.x, ankle.y + heel * 0.08, ankle.z).multiply(rot).multiply(m1.makeTranslation(-rest.x, -rest.y, -rest.z));
    });
    commit(mesh);
  }

  return {
    make, animate, commit, REST, BONES, B,
    // the tip of the barrel, in the world
    muzzle: function (mesh, out) { mesh.updateWorldMatrix(true, false); return out.set(-0.08, 1.305, 0.88).applyMatrix4(mesh.userData.rig.M[B.rifle]).applyMatrix4(mesh.matrixWorld); }
  };
})();
