// Melee weapons. Pick one on the wall left of the weapon room door; it rides over your gun-side shoulder.
// Grip it to draw. Long ones take a second hand further up the handle. What hits is the real head or blade,
// swept between frames against the bots' animated limbs. No text appears on a hit.
const MELEE = (() => {
  // speed: how fast the striking end must move (m/s). lag: how heavy it feels. second: where the other hand goes (m up the handle)
  const LIST = [
    { id: 'M_axe', name: 'FIRE AXE', damage: 80, speed: 1.8, lag: 0.07, second: 0.3, stun: 900, push: 0.18, sound: 130,
      points: [[0, -0.119, -0.65], [0, 0.144, -0.636], [0, -0.106, -0.7], [0, 0.012, -0.629]] },
    { id: 'M_pickaxe', name: 'PICKAXE', damage: 75, speed: 1.8, lag: 0.08, second: 0.32, stun: 900, push: 0.16, sound: 150,
      points: [[-0.025, -0.279, -0.67], [0, 0.256, -0.676], [0, 0.029, -0.74], [0, -0.14, -0.69]] },
    { id: 'M_iceaxe', name: 'ICE AXE', damage: 55, speed: 1.5, lag: 0.035, second: 0, stun: 600, push: 0.08, sound: 190,
      points: [[0, -0.269, -0.333], [0, -0.06, -0.327], [0, -0.085, -0.48], [0, -0.164, -0.4]] },
    { id: 'M_sledge', name: 'SLEDGEHAMMER', damage: 95, speed: 1.6, lag: 0.11, second: 0.32, stun: 1400, push: 0.35, sound: 80,
      points: [[0, -0.106, -0.712], [0, 0.106, -0.714], [0, 0, -0.74], [0, 0, -0.688]] },
    { id: 'M_knife', name: 'COMBAT KNIFE', damage: 50, speed: 1.0, lag: 0, second: 0, stun: 350, push: 0.03, sound: 320,
      points: [[0, 0, -0.076], [0, 0, -0.151], [0, 0, -0.225]] },
    { id: 'M_folder', name: 'FOLDING KNIFE', damage: 40, speed: 0.9, lag: 0, second: 0, stun: 300, push: 0.02, sound: 340,
      points: [[0, 0, -0.07], [0, 0, -0.112], [0, 0, -0.155]] },
    { id: 'M_utility', name: 'UTILITY KNIFE', damage: 36, speed: 0.9, lag: 0, second: 0, stun: 300, push: 0.02, sound: 360,
      points: [[0, 0, -0.064], [0, 0, -0.107], [0, 0, -0.15]] },
    { id: 'M_screwdriver', name: 'SCREWDRIVER', damage: 30, speed: 1.0, lag: 0, second: 0, stun: 300, push: 0.02, sound: 420,
      points: [[0, 0, -0.09], [0, 0, -0.132], [0, 0, -0.175]] },
    { id: 'M_drill', name: 'POWER DRILL', damage: 9, speed: 0, lag: 0.02, second: 0, stun: 200, push: 0.01, sound: 240, drill: true,
      points: [[0.017, -0.16, -0.14], [0.017, -0.2, -0.14], [0.017, -0.238, -0.14]] }
  ];
  const spec = id => LIST.find(w => w.id === id) || LIST[4];
  // bones of the animated soldier: [joint, joint, thickness, is it the head]
  const BONES = [[0, 2, 0.13], [1, 3, 0.13], [0, 3, 0.12], [2, 3, 0.12], [6, 6, 0.125, true],
    [2, 7, 0.065], [7, 8, 0.055], [3, 9, 0.065], [9, 10, 0.055], [0, 11, 0.09], [11, 12, 0.07], [1, 13, 0.09], [13, 14, 0.07]];
  const STAND = [[-0.095, 0.95, 0], [0.095, 0.95, 0], [-0.21, 1.43, 0], [0.21, 1.43, 0], [0, 1.25, 0.13], [0, 1.25, -0.12], [0, 1.7, 0],
    [-0.27, 1.17, 0], [-0.12, 1.19, 0.09], [0.23, 1.17, 0.13], [0, 1.24, 0.3], [-0.095, 0.51, 0], [-0.095, 0.09, 0], [0.095, 0.51, 0], [0.095, 0.09, 0]];
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  const models = {}, waiting = {}, cards = [], drops = [];
  let belt, shown, blood, two = null, prev = null, last = null, next = 0, drillAt = 0;
  const cool = new Map();
  let stuck = null;        // the weapon left in somebody, if there is one (you only own the one)
  const STICKS = ['M_axe', 'M_pickaxe', 'M_iceaxe', 'M_knife', 'M_folder', 'M_utility', 'M_screwdriver'];

  const model = (id, into) => { if (models[id]) into.add(models[id].clone(true)); else waiting[id].push(into); return into; };
  const load = (game, id) => {
    waiting[id] = [];
    const e = make(game.el, 'entity', { 'gltf-model': 'url(' + id + '.glb?v=52)', visible: 'false' });
    e.addEventListener('model-loaded', ev => {
      const m = ev.detail.model;
      m.removeFromParent();
      m.traverse(o => { if (o.isMesh) { o.material.metalness = 0.15; DECOR.shine(o.material); o.userData.shared = true; } });
      models[id] = m;
      waiting[id].splice(0).forEach(into => into.add(m.clone(true)));
    });
  };

  const chosen = game => spec(game.save.melee).id;
  const holder = game => ['off', 'main'].find(h => game.held[h] && game.held[h].type === 'melee');
  const pose = mesh => { mesh.position.set(0, 0, 0); mesh.quaternion.identity(); };

  const paint = game => cards.forEach(c => c.button.setAttribute('value', (chosen(game) === c.id ? '\u2713 ' : '') + c.name));

  const buildWall = game => {
    const root = new THREE.Group();               // the west wing side of the doorway wall, left of the door
    root.position.set(-8.14, LOBBY.y, -3.3);
    root.rotation.y = -Math.PI / 2;
    game.wing.add(root);
    const title = panel(2.4, 0.26, {});
    title.mesh.position.set(0, 2.72, 0.02);
    title.setAttribute('value', 'MELEE WEAPONS - pick one');
    root.add(title.mesh);
    LIST.forEach((w, k) => {
      const x = (k % 3 - 1) * 1.28, y = 2.0 - Math.floor(k / 3) * 0.66;
      const button = game.button({ object3D: root }, x, y - 0.02, 0.02, 1.16, 0.15, w.name, () => {
        game.save.melee = w.id;
        game.store();
        reset(game);
        paint(game);
      });
      cards.push({ id: w.id, name: w.name, button: button });
      const g = model(w.id, new THREE.Group()), long = Math.max(...w.points.map(p => -p[2]));
      g.position.set(x - long / 2 + 0.05, y + 0.34, 0.1);
      g.rotation.y = -Math.PI / 2;                // lies along the wall, handle to the left
      root.add(g);
    });
    paint(game);
  };

  // a frame that rides on one bone of a body, from its joints as they are this instant
  const bone = (J, i, j, t) => {
    const along = (i === j ? J[i].clone().sub(J[2].clone().add(J[3]).multiplyScalar(0.5)) : J[j].clone().sub(J[i])).normalize();
    const side = J[3].clone().sub(J[2]);
    side.addScaledVector(along, -side.dot(along)).normalize();
    const m = new THREE.Matrix4().makeBasis(side, along, side.clone().cross(along));
    return m.setPosition(i === j ? J[i] : J[i].clone().lerp(J[j], t));
  };
  const jointsOf = mesh => (mesh.userData.rig ? mesh.userData.rig.J : STAND.map(p => new THREE.Vector3(...p))).map(p => p.clone().applyMatrix4(mesh.matrixWorld));
  const unstick = () => { if (stuck) { stuck.mesh.removeFromParent(); stuck = null; } };

  const stick = (game, hand, bot, hit, tip, dir) => {
    const held = game.held[hand], mesh = held.mesh;
    mesh.updateWorldMatrix(true, false);
    game.el.object3D.attach(mesh);                          // keep it where it is in the world
    NADE.clear(game, hand);
    mesh.position.add(hit.at.clone().sub(tip).addScaledVector(dir, 0.035));      // the point that struck sinks a little way in
    mesh.updateMatrix();
    const J = jointsOf(bot.el.object3D.children[0]), [i, j] = hit.bone;
    const line = new THREE.Line3(J[i], J[j]), t = i === j ? 0 : line.closestPointToPointParameter(hit.at, true);
    stuck = { round: game.roundStart, id: held.id, mesh: mesh, bot: bot, body: null, i: i, j: j, t: t, local: bone(J, i, j, t).invert().multiply(mesh.matrix) };
    two = null; prev = null; last = null;
    if (game.myHands && hand === 'off') game.leftPose();
    follow(game);
  };

  // it moves with whoever it is in: the living rig first, then the falling body, until that body is cleared away
  const follow = game => {
    if (!stuck) return;
    if (game.roundStart !== stuck.round || (!game.playing && !stuck.body)) return unstick();
    let J = null;
    if (!stuck.body && stuck.bot.alive && game.bots.includes(stuck.bot)) {
      const mesh = stuck.bot.el.object3D.children[0];
      if (!stuck.bot.el.object3D.visible) return unstick();
      mesh.updateWorldMatrix(true, false);
      J = jointsOf(mesh);
      stuck.last = J[stuck.i];
    } else {
      if (!stuck.body) {                                     // they have just gone down: find the body that is them
        let near = 1.5;
        RAGDOLL.bodies.forEach(b => { const d = b.p[stuck.i].distanceTo(stuck.last || b.p[stuck.i]); if (d < near) { near = d; stuck.body = b; } });
        if (!stuck.body) return unstick();
      }
      if (!RAGDOLL.bodies.includes(stuck.body)) return unstick();
      J = stuck.body.p;
    }
    bone(J, stuck.i, stuck.j, stuck.t).multiply(stuck.local).decompose(stuck.mesh.position, stuck.mesh.quaternion, stuck.mesh.scale);
  };

  // pull it back out with your hand
  const pull = (game, hand) => {
    const id = stuck.id;
    unstick();
    take(game, hand, id);
    bleed(NADE.handAt(game, hand), V().set(0, 1, 0));
    return true;
  };

  const take = (game, hand, which) => {
    const id = which || chosen(game), mesh = model(id, new THREE.Group());
    NADE.put(game, hand, { type: 'melee', id: id, armed: false, mesh: mesh });
    two = null; prev = null; last = null;
    SFX.touch(game, 380);
    game.pulse(hand, 0.4, 30);
    return true;
  };
  const release = (game, hand) => {                // letting go puts it back over your shoulder
    const mesh = game.held[hand].mesh;
    NADE.clear(game, hand);
    mesh.removeFromParent();
    two = null; prev = null;
    SFX.touch(game, 240);
    return true;
  };
  const reset = game => { const h = game.held && holder(game); if (h) release(game, h); unstick(); shown = null; };

  // ---------- blood ----------
  const bleed = (at, dir) => {
    for (let k = 0; k < 12; k++) {
      const d = drops[next = (next + 1) % drops.length];
      d.p.copy(at);
      d.v.copy(dir).multiplyScalar(0.6 + Math.random() * 1.4).add(V().set(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5));
      d.life = 0.35 + Math.random() * 0.35;
    }
  };
  const bloodTick = dt => {
    const m = new THREE.Matrix4();
    let n = 0;
    drops.forEach(d => {
      if (d.life <= 0) return;
      d.life -= dt;
      d.v.y -= 9.8 * dt;
      d.p.addScaledVector(d.v, dt);
      blood.setMatrixAt(n++, m.makeScale(1, 1, 1).setPosition(d.p));
    });
    blood.count = n;
    blood.visible = n > 0;
    if (n) blood.instanceMatrix.needsUpdate = true;
  };

  // closest approach of the swept point (a to b) and a bone (c to d)
  const near = (a, b, c, d) => {
    let best = Infinity, at = null;
    const bone = new THREE.Line3(c, d), q = V(), p = V();
    for (let k = 0; k <= 6; k++) {
      p.lerpVectors(a, b, k / 6);
      if (c.distanceToSquared(d) < 1e-6) q.copy(c); else bone.closestPointToPoint(p, true, q);
      const dist = p.distanceTo(q);
      if (dist < best) { best = dist; at = p.clone(); }
    }
    return { d: best, at: at };
  };

  const impact = (game, w, at, dir, hand) => {
    SFX.touch(game, w.sound, 0.9);
    SFX.touch(game, w.sound * 2.3, 0.45);
    game.pulse(hand, 0.9, 70);
    if (two) game.pulse(two, 0.6, 60);
    bleed(at, dir);
  };

  const strike = (game, w, hand, a, b, dir, now) => {
    for (const bot of game.bots) {
      if (!bot.alive || bot.team === 'blue' || !bot.el.object3D.visible) continue;
      const o = bot.el.object3D, mesh = o.children[0];
      if (!mesh || o.position.distanceToSquared(b) > 6.5 || now < (cool.get(bot) || 0)) continue;
      mesh.updateWorldMatrix(true, false);
      const J = (mesh.userData.rig ? mesh.userData.rig.J : STAND.map(p => new THREE.Vector3(...p))).map(p => p.clone().applyMatrix4(mesh.matrixWorld));
      let hit = null;
      for (const [i, j, r, head] of BONES) {
        const n = near(a, b, J[i], J[j]);
        if (n.d < r && (!hit || n.d - r < hit.gap)) hit = { gap: n.d - r, at: n.at, head: !!head, bone: [i, j] };
      }
      if (!hit) continue;
      cool.set(bot, now + (w.drill ? 150 : 450));
      impact(game, w, hit.at, dir, hand);
      // stagger: a shove along the swing, and it loses its aim for a moment
      const flat = V().set(dir.x, 0, dir.z).normalize().multiplyScalar(w.push);
      const x = o.position.x + flat.x, z = o.position.z + flat.z;
      if (!game.woods || !WOODS.blocked(x, z, 0.3)) { o.position.x = x; o.position.z = z; }
      if (bot.ai) { bot.ai.flinch = true; bot.ai.react = bot.ai.next = now + w.stun; bot.ai.sees = false; }
      const armour = bot.armored && !hit.head && !w.drill ? 0.75 : 1;
      // a point or an edge swung hard enough stays in (hammers and the drill do not)
      if (STICKS.includes(w.id) && a.distanceTo(b) / Math.max(0.001, game.meleeDt) > w.speed * 1.5 && !stuck) stick(game, hand, bot, hit, b, dir);
      game.damage(bot, game.me, w.damage * (hit.head ? 2 : 1) * armour, hit.head, { point: hit.at.clone(), dir: dir.clone() });
      return true;
    }
    return false;
  };

  // a body that is still falling can be knocked about
  const shove = (game, w, hand, at, dir, now) => {
    for (const body of RAGDOLL.bodies) {
      if (body.baked || now < (cool.get(body) || 0)) continue;
      const i = body.p.findIndex(p => p.distanceTo(at) < 0.16);
      if (i < 0) continue;
      body.v[i].addScaledVector(dir, 1.5 + w.push * 8);
      body.still = 0;
      cool.set(body, now + 350);
      impact(game, w, at, dir, hand);
      return;
    }
  };

  const swing = (game, dt, hand) => {
    const held = game.held[hand], w = spec(held.id), mesh = held.mesh, el = NADE.hands(game)[hand].object3D, now = performance.now();
    el.updateWorldMatrix(true, false);
    const handQ = el.getWorldQuaternion(Q()), want = handQ.clone();
    if (two) {                                     // the shaft points from one hand to the other
      const a = el.getWorldPosition(V()), b = NADE.hands(game)[two].object3D.getWorldPosition(V()), along = b.sub(a);
      if (along.length() > 0.07) want.premultiply(Q().setFromUnitVectors(V().set(0, 0, -1).applyQuaternion(handQ), along.normalize()));
    }
    const lag = w.lag * (two ? 0.3 : 1);
    if (!last) last = want.clone();
    else if (lag) last.slerp(want, 1 - Math.exp(-dt / lag));
    else last.copy(want);
    mesh.quaternion.copy(handQ.invert().multiply(last));
    mesh.updateWorldMatrix(true, false);

    const pts = w.points.map(p => mesh.localToWorld(new THREE.Vector3(...p)));
    const was = prev;
    prev = pts;
    const pull = game.analog[hand].trigger;
    if (w.drill && pull > 0.5) {
      game.pulse(hand, 0.35, 30);
      if (now > drillAt) { drillAt = now + 110; SFX.touch(game, 240 + Math.random() * 40, 0.25); }
    }
    if (!was) return;
    for (let k = 0; k < pts.length; k++) {
      const move = pts[k].clone().sub(was[k]), speed = move.length() / dt;
      if (speed > 14 || (w.drill ? pull < 0.5 : speed < w.speed)) continue;      // a snap turn is not a swing
      const dir = w.drill ? V().set(0, -1, 0).applyQuaternion(last) : move.normalize();
      if (game.playing && strike(game, w, hand, was[k], pts[k], dir, now)) return;
      shove(game, w, hand, pts[k], dir, now);
    }
  };

  return {
    list: LIST, release, pose, reset,

    setup: function (game) {
      LIST.forEach(w => load(game, w.id));
      belt = new THREE.Group();
      game.body.torso.add(belt);
      blood = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.018, 0.018), new THREE.MeshBasicMaterial({ color: '#6e0d0d' }), 60);
      blood.frustumCulled = false;
      blood.visible = false;
      game.el.object3D.add(blood);
      for (let k = 0; k < 60; k++) drops.push({ p: V(), v: V(), life: 0 });
      buildWall(game);
    },

    // grip: draw it from your shoulder, or take hold further up the handle
    grab: function (game, hand, add, far) {
      if (!belt || game.out || game.spectating || game.held[hand]) return;
      if (stuck) {                          // only one of it: it is not on your shoulder while it is in someone
        const grip = stuck.mesh.getWorldPosition(V()), reach = Math.min(far(grip, 0.22), far(stuck.mesh.localToWorld(V().set(0, 0, -0.1)), 0.18));
        add(reach, () => pull(game, hand));
        return;
      }
      const other = NADE.other(hand), h = game.held[other];
      if (h && h.type === 'melee') {
        const w = spec(h.id);
        if (w.second) add(far(h.mesh.localToWorld(V().set(0, 0, -w.second)), 0.2), () => {
          two = hand;
          if (game.myHands && hand === 'off') [0, 1, 2, 3].forEach(i => game.myHands[1].curl(i, 0.9));
          SFX.touch(game, 300);
          return true;
        });
        add(far(h.mesh.getWorldPosition(V()), 0.1), () => { two = null; prev = null; return NADE.swap(game, hand); });
        return;
      }
      if (hand === 'off' && game.offBusy()) return;
      if (!holder(game)) add(far(belt.getWorldPosition(V()), 0.2), () => take(game, hand));
    },

    gripUp: function (game, hand) {
      if (two !== hand) return false;
      two = null;
      if (game.myHands && hand === 'off' && !game.twoHand) game.leftPose();
      return true;
    },

    tick: function (game, delta) {
      if (!belt) return;
      const dt = Math.max(0.001, Math.min(delta, 50) / 1000), hand = holder(game);
      bloodTick(dt);
      game.meleeDt = dt;
      follow(game);
      if (hand && (game.out || game.spectating)) { release(game, hand); return; }
      const id = chosen(game), m = game.save.lefty ? -1 : 1, long = spec(id).points[0][2] < -0.3;
      if (shown !== id) {
        shown = id;
        while (belt.children.length) belt.remove(belt.children[0]);
        model(id, belt);
      }
      belt.position.set(-0.22 * m, -0.08, 0.15);                 // handle up by your gun-side shoulder, head down your back
      belt.rotation.set(-Math.PI / 2, 0, long ? 0.25 * m : 0);
      belt.visible = !hand && !game.out && !stuck;
      if (hand) swing(game, dt, hand); else { prev = null; last = null; two = null; }
    }
  };
})();
