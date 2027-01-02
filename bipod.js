// Working bipods: hinged legs you swing down with your free hand, and feet that really rest on things.
// Built in on the AWM, TAC-50 and Scout; a bench attachment for the SVD. Methods are called from pose.js,
// handling.js, holsters.js and attach.js.

// per gun (same order as RIFLES). All in gun coords: x right, y up, -z forward.
//   hip: where the legs hinge (x is half the distance between the hinges). len: leg length.
//   fold: which way the legs lie when folded (-1 forward along the barrel, 1 back along the forend).
//   open: how far they swing to lock (radians from folded). grab: part of a folded leg you can take hold of.
const BIPODS = {
  0: { hip: [0.023, -0.028, -0.424], len: 0.255, fold: -1, open: 1.4, grab: [0.45, 1] },       // AWM
  1: { hip: [0.021, -0.024, -0.4], len: 0.235, fold: -1, open: 1.4, grab: [0.45, 1], part: true },  // SVD, clamp-on
  2: { hip: [0.027, -0.036, -0.464], len: 0.285, fold: -1, open: 1.4, grab: [0.45, 1] },       // TAC-50
  3: { hip: [0.022, -0.006, -0.385], len: 0.21, fold: 1, open: 1.74, grab: [0, 0.22] },         // Scout, in the forend
  8: { hip: [0.029, -0.018, -0.365], len: 0.21, fold: 1, open: 1.7, grab: [0.3, 1] }         // M249
};
const FOOT = 0.009;            // radius of a rubber foot
const SPLAY = 0.27;            // how far the legs spread sideways when down (radians)

const BIPOD = {
  mats: null,
  has: function (game, i) {
    const b = BIPODS[i];
    return !!b && (!b.part || ((game.save.mods[i] || {}).grip === 'bipod'));
  },
  k: function (game, i) { return (game.bipodK || (game.bipodK = {}))[i] || 0; },     // 0 folded, 1 locked down

  // direction of one leg (side -1 or 1) at fold amount k
  dir: function (b, side, k) {
    const a = k * b.open, out = Math.sin(SPLAY * k) * side;
    return new THREE.Vector3(out + side * 0.012, -Math.sin(a) - 0.02 * (1 - k), Math.cos(a) * b.fold).normalize();
  },
  hip: function (b, side) { return new THREE.Vector3(side * b.hip[0], b.hip[1], b.hip[2]); },
  foot: function (b, side, k) { return BIPOD.hip(b, side).addScaledVector(BIPOD.dir(b, side, k), b.len); },

  build: function (i) {
    ATTACH.build('foregrip');                       // makes sure the shared materials exist
    const b = BIPODS[i], M = ATTACH.mats, g = new THREE.Group(), legs = [];
    const rod = (r, len, mat, z, parent) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12).rotateX(Math.PI / 2), mat);
      m.position.z = z;
      parent.add(m);
      return m;
    };
    const yoke = new THREE.Mesh(LOOK.chamfer(b.hip[0] * 2 - 0.004, 0.017, 0.044, 0.003), M.black);
    yoke.position.set(0, b.hip[1] + 0.006, b.hip[2]);
    if (b.fold < 0) g.add(yoke);                    // the Scout's hinges are inside its forend
    [-1, 1].forEach(side => {
      const leg = new THREE.Group();
      leg.position.copy(BIPOD.hip(b, side));
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.012, 14).rotateZ(Math.PI / 2), M.dark);
      leg.add(pin);
      rod(0.0064, b.len - 0.012, M.black, (b.len - 0.012) / 2, leg);
      rod(0.0082, 0.014, M.dark, b.len * 0.55, leg);
      rod(FOOT, 0.022, M.dark, b.len - 0.011, leg);
      leg.userData.side = side;
      g.add(leg);
      legs.push(leg);
    });
    g.userData.legs = legs;
    return g;
  },

  pose: function (game, i) {
    const g = game.bipodMesh, b = BIPODS[i];
    if (!g || g.userData.gun !== i) return;
    const k = BIPOD.k(game, i), z = new THREE.Vector3(0, 0, 1);
    g.userData.legs.forEach(leg => leg.quaternion.setFromUnitVectors(z, BIPOD.dir(b, leg.userData.side, k)));
  },

  // called at the end of ATTACH.fit, so holstered and racked copies get their legs too
  fit: function (game, i) {
    game.bipodMesh = null;
    const model = game.models[i] && game.models[i].getObject3D('mesh');
    const own = model && model.getObjectByName('bipod');
    if (own) own.visible = false;                  // the moving one takes its place
    if (!BIPOD.has(game, i)) return;
    const g = BIPOD.build(i);
    g.userData.gun = i;
    game.mods.add(g);
    game.bipodMesh = g;
    BIPOD.pose(game, i);
  },

  set: function (game, i, k) {
    const was = BIPOD.k(game, i);
    k = Math.max(0, Math.min(1, k));
    game.bipodK[i] = k;
    if ((k === 0 || k === 1) && was !== k) { SFX.touch(game, k ? 700 : 500); game.pulse('off', 0.6, 35); }
    BIPOD.pose(game, i);
  },

  // ---------- your free hand on a leg ----------
  grab: function (game, by) {
    const i = game.save.rifle;
    if (!game.gunOut || !game.mainOn || game.bipodBy || game.boltBy || game.holding || game.twoHand || !BIPOD.has(game, i)) return false;
    const b = BIPODS[i], k = BIPOD.k(game, i), at = game.gun.object3D.worldToLocal(game.handPos());
    const range = k > 0.5 ? [0.2, 1] : b.grab;
    let best = null;
    [-1, 1].forEach(side => {
      const hip = BIPOD.hip(b, side), line = BIPOD.dir(b, side, k).multiplyScalar(b.len);
      const t = THREE.MathUtils.clamp(at.clone().sub(hip).dot(line) / line.lengthSq(), range[0], range[1]);
      const d = hip.addScaledVector(line, t).distanceTo(at);
      if (d < 0.06 && (!best || d < best.d)) best = { d: d, side: side, t: t };
    });
    if (!best) return false;
    game.bipodBy = by;
    game.bipodHold = { gun: i, side: best.side, t: best.t, k0: k, a0: BIPOD.angle(b, at), moved: 0 };
    game.bipodMove = null;
    game.pulse('off', 0.35, 25);
    return true;
  },

  // where your hand is round the hinge: 0 along the folded leg, rising as it goes down
  angle: function (b, at) { return Math.atan2(b.hip[1] - at.y, (at.z - b.hip[2]) * b.fold); },

  letGo: function (game) {
    const h = game.bipodHold;
    game.bipodBy = null;
    game.bipodHold = null;
    if (!h) return;
    const k = BIPOD.k(game, h.gun);
    // barely moved it: treat it as a flick of the catch. Otherwise it goes to whichever stop is nearer
    const to = h.moved < 0.12 ? (h.k0 > 0.5 ? 0 : 1) : (k > 0.5 ? 1 : 0);
    if (k !== to) game.bipodMove = { gun: h.gun, to: to };
    if (game.myHands && !game.twoHand) game.freeHand();
  },

  // every frame, before your hands are placed
  tick: function (game, dt) {
    const h = game.bipodHold, move = game.bipodMove;
    if (h && (!game.gunOut || h.gun !== game.save.rifle || !game.mainOn)) { BIPOD.letGo(game); return; }
    if (h) {
      const b = BIPODS[h.gun], at = game.gun.object3D.worldToLocal(game.handPos());
      let turn = BIPOD.angle(b, at) - h.a0;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const k = THREE.MathUtils.clamp(h.k0 + turn / b.open, 0, 1);
      h.moved = Math.max(h.moved, Math.abs(k - h.k0));
      BIPOD.set(game, h.gun, k);
      // the hand stays wrapped round the leg where you took hold, and rides it
      const side = game.myHands[1].side;
      const spot = BIPOD.hip(b, h.side).addScaledVector(BIPOD.dir(b, h.side, k), b.len * h.t);
      spot.x += side * 0.021;
      game.setHand(game.gun.object3D, spot, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -side * Math.PI / 2)));
    } else if (move) {
      const now = BIPOD.k(game, move.gun), step = dt * 6;
      BIPOD.set(game, move.gun, move.to > now ? Math.min(move.to, now + step) : Math.max(move.to, now - step));
      if (BIPOD.k(game, move.gun) === move.to) game.bipodMove = null;
    }
  },

  // folded again whenever the gun is put away
  stow: function (game, i) {
    if (game.bipodHold) BIPOD.letGo(game);
    game.bipodMove = null;
    game.bipodRest = null;
    if (game.bipodK) game.bipodK[i] = 0;
    if (game.bipodMesh) BIPOD.pose(game, i);
  },

  // ---------- what the feet can stand on ----------
  // The upward-facing triangles of the scenery near a point, gathered once and reused while you stay there.
  gather: function (game, at) {
    const R = 1.6, tris = [], box = new THREE.Box3(), near = new THREE.Box3(
      new THREE.Vector3(at.x - R, at.y - 2, at.z - R), new THREE.Vector3(at.x + R, at.y + 1, at.z + R));
    const skip = new Set([game.rig.object3D, ...game.bots.map(b => b.el.object3D)]);
    if (game.body) { skip.add(game.body.root); (game.body.pads || []).forEach(p => skip.add(p)); }
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), e = new THREE.Vector3();
    const visit = o => {
      if (!o.visible || skip.has(o) || o.userData.arm) return;
      const mat = o.material;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && mat && !mat.transparent && o.geometry.attributes.position) {
        const geo = o.geometry, p = geo.attributes.position, ix = geo.index;
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (box.copy(geo.boundingBox).applyMatrix4(o.matrixWorld).intersectsBox(near)) {
          const count = ix ? ix.count : p.count;
          for (let t = 0; t + 2 < count; t += 3) {
            for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(p, ix ? ix.getX(t + c) : t + c).applyMatrix4(o.matrixWorld);
            const [a, b, c] = v;
            if (Math.max(a.x, b.x, c.x) < near.min.x || Math.min(a.x, b.x, c.x) > near.max.x || Math.max(a.z, b.z, c.z) < near.min.z ||
              Math.min(a.z, b.z, c.z) > near.max.z || Math.max(a.y, b.y, c.y) < near.min.y || Math.min(a.y, b.y, c.y) > near.max.y) continue;
            n.subVectors(b, a).cross(e.subVectors(c, a));
            const len = n.length();
            if (len < 1e-9 || (mat.side === THREE.DoubleSide ? Math.abs(n.y) : mat.side === THREE.BackSide ? -n.y : n.y) / len < 0.55) continue;
            tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
          }
        }
      }
      o.children.forEach(visit);
    };
    visit(game.el.object3D);
    return { x: at.x, y: at.y, z: at.z, woods: !!game.woods, tris: tris };
  },

  // height of the highest surface under (x, z) that is no higher than `top`, or null
  height: function (game, x, top, z) {
    let c = game.bipodGround;
    if (!c || c.woods !== !!game.woods || Math.hypot(x - c.x, z - c.z) > 0.9 || Math.abs(top - c.y) > 0.7)
      c = game.bipodGround = BIPOD.gather(game, new THREE.Vector3(x, top, z));
    const t = c.tris;
    let best = null;
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i], az = t[i + 2], bx = t[i + 3] - ax, bz = t[i + 5] - az, cx = t[i + 6] - ax, cz = t[i + 8] - az;
      const det = bx * cz - cx * bz;
      if (!det) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / det, w = (bx * (z - az) - (x - ax) * bz) / det;
      if (u < -0.001 || w < -0.001 || u + w > 1.002) continue;
      const y = t[i + 1] + u * (t[i + 4] - t[i + 1]) + w * (t[i + 7] - t[i + 1]);
      if (y <= top && (best === null || y > best)) best = y;
    }
    if (game.woods) {
      const g = WOODS.height(x, z);
      if (g <= top && (best === null || g > best)) best = g;
    }
    return best;
  },

  // ---------- resting the rifle on its feet ----------
  // Takes where your hands would put the gun (rig coords) and returns where it goes with the bipod down.
  solve: function (game, dt, q, grip, hold) {
    const i = game.save.rifle, rig = game.rig.object3D;
    let s = game.bipodRest;
    if (s && s.gun !== i) s = game.bipodRest = null;
    const down = BIPOD.has(game, i) && BIPOD.k(game, i) > 0.97 && !game.bipodHold;
    if (!down && !s) return null;
    const b = BIPODS[i];
    rig.updateWorldMatrix(true, false);
    const rigQ = rig.getWorldQuaternion(new THREE.Quaternion());
    const qW = rigQ.clone().multiply(q), gripW = rig.localToWorld(grip.clone());
    const pW = gripW.clone().sub(hold.clone().applyQuaternion(qW));
    const hand = rig.localToWorld(game.rightEl.object3D.position.clone());
    const feet = [BIPOD.foot(b, -1, 1), BIPOD.foot(b, 1, 1)];
    const mid = feet[0].clone().add(feet[1]).multiplyScalar(0.5);
    const world = (f, p, r) => f.clone().applyQuaternion(r).add(p);
    const under = at => BIPOD.height(game, at.x, at.y + 0.1, at.z);
    const flat = v => Math.hypot(v.x, v.z);
    const aimOf = (L) => ({ yaw: Math.atan2(-L.x, -L.z), pitch: Math.asin(THREE.MathUtils.clamp(L.y / (L.length() || 1), -1, 1)), flat: flat(L) });
    if (!s) s = game.bipodRest = { gun: i, on: false, w: 0, wait: 0 };
    s.wait = Math.max(0, s.wait - dt);

    if (!s.on && down && !s.wait) {
      const f = feet.map(p => world(p, pW, qW)), h = f.map(under);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(qW);
      if (h[0] !== null && h[1] !== null && Math.abs(fwd.y) < 0.6 && f.every((p, n) => p.y - h[n] - FOOT < 0.015) && Math.abs(h[0] - h[1]) < 0.09) {
        const pivot = world(mid, pW, qW);
        pivot.y = (h[0] + h[1]) / 2 + FOOT;
        const L = pivot.clone().sub(hand), a = aimOf(L);
        Object.assign(s, { on: true, pivot: pivot, hand: hand.clone(), yaw: Math.atan2(-fwd.x, -fwd.z), pitch: Math.asin(fwd.y), from: a, aim: null, rig: rig.position.clone() });
        SFX.touch(game, 380);
        game.pulse('main', 0.45, 40);
      }
    }

    if (s.on) {
      const L = s.pivot.clone().sub(hand), a = aimOf(L);
      let dyaw = a.yaw - s.from.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      const dpitch = a.pitch - s.from.pitch;
      // pick it up, swing it right round or walk off and it simply comes away
      if (!down || hand.y - s.hand.y > 0.13 || Math.abs(dpitch) > 0.45 || Math.abs(dyaw) > 0.9 || a.flat > 1 || rig.position.distanceTo(s.rig) > 0.15) {
        s.on = false;
        s.wait = 0.5;
      } else {
        // push or pull the rifle and the feet drag along the surface
        const over = a.flat - s.from.flat;
        if (Math.abs(over) > 0.02 && a.flat > 0.05) {
          const slide = (over - Math.sign(over) * 0.02) / a.flat;
          const next = s.pivot.clone();
          next.x -= L.x * slide;
          next.z -= L.z * slide;
          const h = BIPOD.height(game, next.x, s.pivot.y + 0.05, next.z);
          if (h === null || s.pivot.y - h > 0.08) { s.on = false; s.wait = 0.5; }       // off the edge
          else { next.y = h + FOOT; s.pivot.copy(next); }
        }
        const want = { yaw: s.yaw + dyaw * 0.8, pitch: s.pitch + dpitch * 0.8 };
        if (!s.aim) s.aim = want;
        else {
          const k = 1 - Math.exp(-dt / 0.07);
          s.aim.yaw += Math.atan2(Math.sin(want.yaw - s.aim.yaw), Math.cos(want.yaw - s.aim.yaw)) * k;
          s.aim.pitch += (want.pitch - s.aim.pitch) * k;
        }
        // level with whatever the two feet stand on
        const level = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.aim.pitch, s.aim.yaw, 0, 'YXZ'));
        const side = new THREE.Vector3(feet[1].x - feet[0].x, 0, 0).applyQuaternion(level);
        const hs = [-1, 1].map(n => BIPOD.height(game, s.pivot.x + side.x * n / 2, s.pivot.y + 0.07, s.pivot.z + side.z * n / 2));
        const roll = hs[0] === null || hs[1] === null ? 0 : THREE.MathUtils.clamp(Math.atan2(hs[1] - hs[0], side.length()), -0.2, 0.2);
        s.roll = s.roll === undefined ? roll : s.roll + (roll - s.roll) * Math.min(1, dt * 10);
        s.q = level.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s.roll));
        s.p = s.pivot.clone().sub(mid.clone().applyQuaternion(s.q));
      }
    }

    s.w = s.on ? Math.min(1, s.w + dt / 0.1) : Math.max(0, s.w - dt / 0.16);
    const outQ = qW.clone(), outP = pW.clone();
    if (s.q && s.w > 0) { outQ.slerp(s.q, s.w); outP.lerp(s.p, s.w); }
    // legs down but not resting yet: the feet still never pass through what is under them
    if (!s.on && down) {
      let lift = 0;
      feet.forEach(p => {
        const f = world(p, outP, outQ), h = BIPOD.height(game, f.x, f.y + 0.2, f.z);
        if (h !== null) lift = Math.max(lift, h + FOOT - f.y);
      });
      outP.y += lift;
    }
    if (!down && !s.on && !s.w) game.bipodRest = null;
    const inv = rigQ.clone().invert();
    return { q: inv.multiply(outQ), grip: rig.worldToLocal(outP.add(hold.clone().applyQuaternion(outQ))) };
  },

  resting: function (game) { return !!(game.bipodRest && game.bipodRest.on); }
};
