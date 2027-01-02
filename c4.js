// The C4 black hole device. Pure science fiction: a keypad prop that opens a swirling hole and swallows the scenery.
// Nothing here connects to other people. All of its state lives in C4.state, in one place.
const C4 = (() => {
  const RADIUS = 15.24;              // 50 feet
  const CODE = '1398';
  const COUNT = 10;                  // seconds
  // where things sit on the model (metres, base on y = 0, keypad end toward you)
  const KEYS = [];
  [0.0148, 0.0352, 0.0556, 0.076].forEach((z, r) => [-0.032, -0.0115, 0.009].forEach((x, c) => KEYS.push({ x: x, z: z, label: '123456789*0#'[r * 3 + c] })));
  const TOP = 0.1001;
  const UP = new THREE.Vector3(0, 1, 0);

  const state = { phase: 'belt', code: '', note: '', noteLeft: 0, armedAt: 0, shown: 0 };
  let device, model, belt, beltModel, screen, screenTex, ctx, flash, led, counter, counterTex, cctx;
  let tween = null, fall = null, hole = null, eaten = null;
  const ready = { off: false, main: false };
  let flashLeft = 0;

  const canvasTexture = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return [c.getContext('2d'), t];
  };
  const basic = o => new THREE.MeshBasicMaterial(Object.assign({ toneMapped: false, fog: false }, o));

  const draw = () => {
    const g = ctx;
    const red = state.note === 'DENIED' || state.phase === 'armed';
    g.fillStyle = red ? '#2a0505' : '#04140c';
    g.fillRect(0, 0, 256, 144);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = red ? '#ff5340' : '#5cffb0';
    g.font = 'bold 22px monospace';
    if (state.phase === 'armed') {
      g.fillText('CODE ' + CODE + '  ARMED', 128, 22);
      g.font = 'bold 92px monospace';
      g.fillText(String(state.shown), 128, 90);
    } else {
      g.fillText(state.note || (state.phase === 'placed' ? 'ENTER CODE' : 'PLACE DEVICE'), 128, 34);
      g.font = 'bold 56px monospace';
      g.fillText((state.code + '____').slice(0, 4).split('').join(' '), 128, 96);
    }
    screenTex.needsUpdate = true;
  };

  const drawCounter = () => {
    cctx.clearRect(0, 0, 128, 128);
    cctx.textAlign = 'center';
    cctx.textBaseline = 'middle';
    cctx.font = 'bold 88px monospace';
    cctx.lineWidth = 8;
    cctx.strokeStyle = '#1a0000';
    cctx.strokeText(String(state.shown), 64, 66);
    cctx.fillStyle = '#ff4632';
    cctx.fillText(String(state.shown), 64, 66);
    counterTex.needsUpdate = true;
  };

  const sound = (game, name, seconds, make, volume) => {
    if (!game.save.sound) return;
    SFX.init();
    SFX.play(game, SFX.render(name, seconds, make), volume);
  };
  const beep = (game, freq, volume) => sound(game, 'c4beep' + freq, 0.13,
    t => Math.sin(6.283 * freq * t) * Math.min(1, t * 300) * Math.min(1, (0.13 - t) * 60) * 0.5, volume || 0.6);

  // ---------- keypad ----------
  const press = (game, hand, k) => {
    flash.position.set(KEYS[k].x, TOP + 0.0012, KEYS[k].z);
    flashLeft = 0.18;
    game.pulse(hand, 0.5, 30);
    if (state.phase === 'armed') return;                      // one countdown at a time
    if (state.phase !== 'placed') { beep(game, 300, 0.4); draw(); return; }
    const label = KEYS[k].label;
    beep(game, 900 + k * 60, 0.45);
    state.note = '';
    if (label === '*' || label === '#') state.code = '';
    else if (state.code.length < 4) state.code += label;
    if (state.code.length === 4) {
      if (state.code === CODE) arm(game);
      else {
        state.note = 'DENIED';
        state.noteLeft = 1.4;
        game.pulse(hand, 0.8, 200);
        beep(game, 180, 0.9);
      }
    }
    draw();
  };

  // the end of the index finger
  const tip = (game, hand) => {
    const h = game.myHands && game.myHands[hand === 'off' ? 1 : 0];
    if (!h) return NADE.handAt(game, hand);
    // the jointed hand hangs inside the hand's group; until it has loaded, go by the simple one
    const skin = h.group.getObjectByProperty('isSkinnedMesh', true);
    if (!skin) { h.group.updateWorldMatrix(true, false); return h.group.localToWorld(new THREE.Vector3(-h.side * 0.03, 0, -0.125)); }
    const bones = skin.skeleton.bones;
    const a = bones[2].getWorldPosition(new THREE.Vector3()), b = bones[3].getWorldPosition(new THREE.Vector3());
    return b.add(b.clone().sub(a).multiplyScalar(0.9));
  };
  const holder = game => ['off', 'main'].find(h => game.held[h] && game.held[h].type === 'c4');
  const busy = (game, hand) => (game.held[hand]) || (hand === 'main' && game.gunOut && game.mainOn);

  const poke = game => {
    if (!device.parent || state.phase === 'hole' || state.phase === 'gone' || state.phase === 'belt') return;
    ['off', 'main'].forEach(hand => {
      if (busy(game, hand)) return;
      const p = device.worldToLocal(tip(game, hand));
      const k = KEYS.findIndex(key => Math.abs(p.x - key.x) < 0.0102 && Math.abs(p.z - key.z) < 0.0102);
      if (p.y > TOP + 0.01) ready[hand] = true;
      else if (ready[hand] && k >= 0 && p.y > TOP - 0.035 && p.y < TOP + 0.007) { ready[hand] = false; press(game, hand, k); }
    });
  };

  // ---------- taking, holding, putting down ----------
  const pose = (mesh, hand) => {
    mesh.scale.setScalar(1);
    mesh.position.set(0, -0.05, -0.07);
    mesh.rotation.set(0.45, 0, 0);
  };

  const hold = (game, hand) => {
    tween = fall = null;
    state.phase = 'held';
    state.code = state.note = '';
    NADE.put(game, hand, { type: 'c4', armed: true, mesh: device });     // armed: there is no pin to pull
    SFX.touch(game, 420);
    draw();
    return true;
  };

  const ground = (game, x, y, z) => {
    if (game.woods) return WOODS.height(x, z);
    if (y < -100) return LOBBY.y;
    return Math.abs(x) < 15.2 && Math.abs(z) >= 1.8 && Math.abs(z) <= 52.2 ? 0 : -999;
  };

  // first solid face along a line: where it is and which way it looks
  const cast = (game, from, dir, far) => {
    const ray = new THREE.Ray(from, dir), at = new THREE.Vector3();
    let best = null;
    NADE.boxes(game).forEach(b => {
      if (b.containsPoint(from) || !ray.intersectBox(b, at)) return;
      const d = at.distanceTo(from);
      if (d > far || (best && d >= best.distance)) return;
      const faces = [[Math.abs(at.x - b.min.x), -1, 0, 0], [Math.abs(at.x - b.max.x), 1, 0, 0], [Math.abs(at.y - b.min.y), 0, -1, 0],
        [Math.abs(at.y - b.max.y), 0, 1, 0], [Math.abs(at.z - b.min.z), 0, 0, -1], [Math.abs(at.z - b.max.z), 0, 0, 1]].sort((p, q) => p[0] - q[0])[0];
      best = { distance: d, point: at.clone(), normal: new THREE.Vector3(faces[1], faces[2], faces[3]) };
    });
    return best;
  };

  // which way the device lies on a surface: keypad out; on a wall the screen goes to the top
  const lie = (normal, quat) => {
    const y = normal.clone().normalize();
    let up = Math.abs(y.y) < 0.7 ? UP.clone() : new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    up.addScaledVector(y, -up.dot(y));
    if (up.lengthSq() < 0.01) up.set(0, 0, -1);
    const z = up.normalize().negate(), x = new THREE.Vector3().crossVectors(y, z);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  };

  const settle = (game, point, normal) => {
    fall = null;
    tween = { t: 0, from: device.position.clone(), q0: device.quaternion.clone(),
      to: point.clone().addScaledVector(normal, 0.003), q1: lie(normal, device.quaternion) };
  };

  const release = (game, hand) => {
    const pos = device.getWorldPosition(new THREE.Vector3()), quat = device.getWorldQuaternion(new THREE.Quaternion());
    const vel = NADE.velocity(game, hand).clampLength(0, 6);
    NADE.clear(game, hand);
    game.el.object3D.add(device);
    device.position.copy(pos);
    device.quaternion.copy(quat);
    state.phase = 'falling';
    draw();
    // not through a wall: if something is between your head and the device, it goes on that thing
    const head = game.el.camera.getWorldPosition(new THREE.Vector3()), out = pos.clone().sub(head);
    const through = cast(game, head, out.clone().normalize(), out.length());
    if (through) { settle(game, through.point, through.normal); return true; }
    // held close to a surface: stick to it
    const own = new THREE.Vector3(0, -1, 0).applyQuaternion(quat);
    const dirs = [own, new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
    let best = null;
    if (vel.length() < 1.5) dirs.forEach(d => {
      const hit = cast(game, pos, d, 0.3);
      if (hit && (!best || hit.distance < best.distance)) best = hit;
    });
    if (best) settle(game, best.point, best.normal);
    else fall = { vel: vel };
    return true;
  };

  const drop = (game, dt) => {
    const p = device.position, v = fall.vel;
    v.y -= 9.8 * dt;
    const step = v.clone().multiplyScalar(dt), len = step.length();
    const hit = len > 0 && cast(game, p, step.clone().normalize(), len + 0.02);
    if (hit && hit.normal.y > 0.5) { settle(game, hit.point, hit.normal); return; }
    if (hit) { v.x *= -0.2; v.z *= -0.2; step.x = step.z = 0; }
    p.add(step);
    if (p.y < -100 && !NADE.open(game, p.x, p.z)) { p.sub(step); v.x = v.z = 0; }
    const floor = ground(game, p.x, p.y, p.z);
    if (p.y <= floor + 0.01 && p.y > floor - 1) {
      let normal = UP;
      if (game.woods) normal = new THREE.Vector3(WOODS.height(p.x - 0.3, p.z) - WOODS.height(p.x + 0.3, p.z), 0.6, WOODS.height(p.x, p.z - 0.3) - WOODS.height(p.x, p.z + 0.3)).normalize();
      settle(game, new THREE.Vector3(p.x, floor, p.z), normal);
    } else if (p.y < (p.y < -100 ? -260 : -28)) toBelt(game);
  };

  const toBelt = game => {
    const h = holder(game);
    if (h) NADE.clear(game, h);
    if (device.parent) device.parent.remove(device);
    tween = fall = null;
    Object.assign(state, { phase: 'belt', code: '', note: '', noteLeft: 0, shown: 0 });
    counter.visible = false;
    led.visible = false;
    draw();
  };

  // ---------- what the hole will swallow ----------
  // Decides what goes. Big ground, outer walls, railings and floors always stay.
  const swallow = (game, at, area) => {
    // area: what counts as inside. The black hole's is a ball, the jets' a rectangle
    const inside = area ? area.has : p => p.distanceTo(at) <= RADIUS, reach = area ? area.reach : RADIUS;
    const woods = game.woods, root = woods ? WOODS.root() : at.y > -100 ? game.roofsRoot : null;
    const job = { items: [], queue: [], meshes: new Set(), undo: [], woods: woods };
    if (!root) return job;
    root.updateMatrixWorld(true);
    const floorAt = (x, z) => woods ? WOODS.height(x, z) : 0;
    const keep = box => {
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), floor = floorAt(c.x, c.z);
      if (!inside(c)) return true;
      if (Math.max(s.x, s.z) > (box.min.y > floor + 1.8 ? 32 : 13) || s.y > 25) return true;
      if (s.y < 0.13 && box.min.y - floor < 0.3) return true;             // floors, paint, cracks
      if (box.max.y < floor + 0.08) return true;
      if (woods) return Math.abs(c.x) > WOODS.EDGE - 1.5 || Math.abs(c.z) > WOODS.EDGE - 1.5;
      return Math.abs(c.x) > 14.3 || Math.abs(Math.abs(c.z) - 2.15) < 0.4 || Math.abs(Math.abs(c.z) - 51.85) < 0.4 || c.y < -0.3;
    };
    root.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position) return;
      if (o.isInstancedMesh) {
        const m = new THREE.Matrix4(), p = new THREE.Vector3();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
          if (!inside(p)) continue;
          job.items.push({ kind: 'inst', mesh: o, i: i, m: m.clone(), c: p.clone() });
        }
        return;
      }
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const ball = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
      if (ball.center.distanceTo(at) > reach + ball.radius) return;
      if (!o.geometry.index) job.queue.push(o);                          // a merged mesh: split into its objects later
      else {
        const box = new THREE.Box3().setFromObject(o);
        if (!keep(box)) job.items.push({ kind: 'mesh', mesh: o, c: box.getCenter(new THREE.Vector3()), p: o.position.clone(), s: o.scale.clone(), q: o.quaternion.clone() });
      }
    });

    // one merged mesh at a time, so the countdown never stutters
    job.split = () => {
      const o = job.queue.pop();
      if (!o) return;
      const attr = o.geometry.attributes.position, a = attr.array, n = attr.count;
      const parent = new Int32Array(n), first = new Map();
      const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
      for (let i = 0; i < n; i++) parent[i] = i;
      for (let i = 0; i < n; i++) {
        if (i % 3) parent[find(i)] = find(i - i % 3);
        const key = (Math.round(a[i * 3] * 500) + 100000) * 40000000000 + (Math.round(a[i * 3 + 1] * 500) + 100000) * 200000 + Math.round(a[i * 3 + 2] * 500) + 100000;
        const other = first.get(key);
        if (other === undefined) first.set(key, i); else parent[find(i)] = find(other);
      }
      const groups = new Map(), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const r = find(i);
        let g = groups.get(r);
        if (!g) groups.set(r, g = { verts: [], box: new THREE.Box3() });
        g.verts.push(i);
        g.box.expandByPoint(v.fromArray(a, i * 3).applyMatrix4(o.matrixWorld));
      }
      const inverse = o.matrixWorld.clone().invert();
      groups.forEach(g => {
        if (keep(g.box)) return;
        const home = new Float32Array(g.verts.length * 3);
        g.verts.forEach((i, k) => home.set(a.subarray(i * 3, i * 3 + 3), k * 3));
        const c = g.box.getCenter(new THREE.Vector3());
        job.items.push({ kind: 'part', mesh: o, verts: g.verts, home: home, c: c, local: c.clone().applyMatrix4(inverse), inverse: inverse });
        job.meshes.add(o);
      });
    };
    return job;
  };

  // walls you and the bots can no longer bump into
  const unblock = (game, at, job, area) => {
    if (job.woods) { job.undo.push(WOODS.consume(at, area ? area.reach : RADIUS, area && area.has)); game.arenaBoxes = null; return; }
    if (at.y < -100) return;
    const walls = game.walls, solids = game.solids, gone = new Set();
    walls.forEach((w, i) => {
      const box = new THREE.Box3().setFromObject(w.object3D), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      if ((area ? area.has(c) : c.distanceTo(at) <= RADIUS) && Math.max(s.x, s.z) <= 13 && Math.abs(c.x) <= 14.3) gone.add(i);
    });
    game.walls = walls.filter((w, i) => !gone.has(i));
    game.solids = solids.filter((s, i) => !gone.has(i));
    game.arenaBoxes = null;
    job.undo.push(() => {
      const home = game.woods ? game.roofStuff : game;       // the roofs may be put away while you are in the woods
      home.walls = walls;
      home.solids = solids;
      game.arenaBoxes = null;
    });
  };

  const DUMMY = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();

  // p: 0 = untouched, 1 = gone into the middle
  const pull = (item, middle, p) => {
    const e = p * p, size = Math.max(0.001, 1 - p * p * p), swirl = e * 5;
    const o = item.mesh;
    if (item.kind === 'inst') {
      item.m.decompose(P, Q, S);
      V.copy(item.c).sub(middle).multiplyScalar(1 - e).applyAxisAngle(UP, swirl).add(middle);
      Q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, swirl));
      S.multiplyScalar(p >= 1 ? 0 : size);
      S.y *= 1 + Math.sin(p * 3.14) * 0.8;                       // stretched as it goes
      DUMMY.compose(V.applyMatrix4(o.matrixWorld.clone().invert()), Q, S);
      o.setMatrixAt(item.i, DUMMY);
      o.instanceMatrix.needsUpdate = true;
    } else if (item.kind === 'mesh') {
      V.copy(item.c).sub(middle).multiplyScalar(1 - e).applyAxisAngle(UP, swirl).add(middle);
      o.position.copy(item.p).sub(item.c).multiplyScalar(size).add(V);
      o.scale.copy(item.s).multiplyScalar(size);
      if (p >= 1) o.visible = false;
    } else {
      const local = V.copy(middle).applyMatrix4(item.inverse), lx = local.x, ly = local.y, lz = local.z;
      const cx = lx + (item.local.x - lx) * (1 - e), cy = ly + (item.local.y - ly) * (1 - e), cz = lz + (item.local.z - lz) * (1 - e);
      const turn = swirl, cos = Math.cos(turn), sin = Math.sin(turn), k = p >= 1 ? 0 : size;
      const ox = cx - lx, oz = cz - lz, x = lx + ox * cos + oz * sin, z = lz - ox * sin + oz * cos;
      const a = o.geometry.attributes.position.array, home = item.home;
      const stretch = 1 + Math.sin(p * 3.14) * 0.8;
      for (let j = 0; j < item.verts.length; j++) {
        const i = item.verts[j] * 3, dx = home[j * 3] - item.local.x, dy = home[j * 3 + 1] - item.local.y, dz = home[j * 3 + 2] - item.local.z;
        a[i] = x + (dx * cos + dz * sin) * k;
        a[i + 1] = cy + dy * k * stretch;
        a[i + 2] = z + (-dx * sin + dz * cos) * k;
      }
    }
  };

  const restore = () => {
    if (!eaten) return;
    eaten.items.forEach(item => {
      const o = item.mesh;
      if (item.kind === 'inst') { o.setMatrixAt(item.i, item.m); o.instanceMatrix.needsUpdate = true; }
      else if (item.kind === 'mesh') { o.position.copy(item.p); o.scale.copy(item.s); o.quaternion.copy(item.q); o.visible = true; }
      else {
        const a = o.geometry.attributes.position.array;
        item.verts.forEach((i, j) => a.set(item.home.subarray(j * 3, j * 3 + 3), i * 3));
      }
    });
    eaten.meshes.forEach(o => { o.geometry.attributes.position.needsUpdate = true; o.frustumCulled = true; });
    eaten.undo.forEach(f => f());
    eaten = null;
  };

  // ---------- the black hole ----------
  const NOISE_UV = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const shader = (fragment, extra, uniforms) => new THREE.ShaderMaterial(Object.assign({
    uniforms: Object.assign({ time: { value: 0 }, amount: { value: 1 } }, uniforms), vertexShader: NOISE_UV,
    fragmentShader: 'uniform float time; uniform float amount; varying vec2 vUv;' + fragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  }, extra));

  const cloud = (count, make, color, size, additive) => {
    const seed = new Float32Array(count * 4), pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) seed.set(make(), i * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, amount: { value: 1 }, tint: { value: new THREE.Color(color) }, size: { value: size } },
      // seed: how far out, which way, how high, how fast. It all runs on the graphics chip.
      vertexShader: `uniform float time; uniform float size; attribute vec4 seed; varying float fade;
        void main() {
          float p = fract(time * seed.w + seed.y);
          float r = seed.x * (1.0 - p * p);
          float a = seed.y * 31.4 + p * p * 9.0;
          vec3 at = vec3(cos(a) * r, seed.z * (1.0 - p * p), sin(a) * r);
          vec4 mv = modelViewMatrix * vec4(at, 1.0);
          fade = smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.85, 1.0, p));
          gl_PointSize = min(64.0, size * 700.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float amount; uniform vec3 tint; varying float fade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(tint, (1.0 - smoothstep(0.2, 0.5, d)) * fade * amount);
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    }));
    points.frustumCulled = false;
    return points;
  };

  const open = (game, at) => {
    const group = new THREE.Group(), middle = at.clone().add(new THREE.Vector3(0, 1.7, 0));
    group.position.copy(middle);
    const core = new THREE.Mesh(new THREE.SphereGeometry(1.15, 32, 20), basic({ color: '#000000' }));
    const rim = new THREE.Mesh(new THREE.SphereGeometry(1.34, 32, 20), new THREE.ShaderMaterial({
      uniforms: { amount: { value: 1 } },
      vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float amount; varying vec3 n; varying vec3 v;
        void main() {
          float f = 1.0 - abs(dot(normalize(n), normalize(v)));
          vec3 c = mix(vec3(0.15, 0.35, 1.0), vec3(0.65, 0.15, 1.0), f);
          gl_FragColor = vec4(c, smoothstep(0.25, 0.75, f) * (1.0 - smoothstep(0.9, 1.0, f)) * amount);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    // the warped-looking halo, always facing you
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8.4), shader(`
      void main() {
        vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
        if (r > 1.0) discard;
        float twist = a * 3.0 + 9.0 * (1.0 - r) * 2.0 - time * 4.0;
        float arms = pow(0.5 + 0.5 * sin(twist + sin(a * 7.0 + time) * 0.6), 3.0);
        float ripple = 0.5 + 0.5 * sin(r * 46.0 + time * 9.0 + sin(a * 5.0) * 1.5);
        float edge = smoothstep(1.0, 0.45, r) * smoothstep(0.24, 0.34, r);
        vec3 glow = mix(vec3(0.16, 0.3, 1.0), vec3(0.6, 0.12, 0.95), 0.5 + 0.5 * sin(a * 2.0 + time * 1.7));
        vec3 c = glow * (arms * 1.1 + ripple * 0.18) * smoothstep(0.9, 0.3, r) * 1.4;
        gl_FragColor = vec4(c, edge * (0.35 + 0.45 * arms) * amount);
      }`));
    const disc = new THREE.Mesh(new THREE.RingGeometry(1.25, 3.4, 64, 1), shader(`
      varying vec2 q;
      void main() {
        float r = length(q), a = atan(q.y, q.x), t = (r - 1.25) / 2.15;
        float streak = 0.5 + 0.5 * sin(a * 5.0 + r * 7.0 - time * 7.0 + sin(a * 3.0 + r * 2.0) * 1.8);
        vec3 c = mix(vec3(0.75, 0.6, 1.0), mix(vec3(0.55, 0.1, 0.95), vec3(0.08, 0.25, 0.9), t), smoothstep(0.0, 0.3, t));
        gl_FragColor = vec4(c, (1.0 - t) * (0.25 + 0.75 * streak * streak) * amount);
      }`, { blending: THREE.AdditiveBlending }));
    disc.material.vertexShader = 'varying vec2 q; varying vec2 vUv; void main() { q = position.xy; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    disc.rotation.set(-1.32, 0.22, 0);
    // rings of dust drawn inward over the ground, out to exactly 50 feet
    const wave = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 72), shader(`
      void main() {
        vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
        float rings = pow(0.5 + 0.5 * sin(r * 40.0 + time * 7.0 + sin(a * 9.0 - time * 2.0)), 6.0);
        float edge = smoothstep(0.975, 0.99, r) * (1.0 - smoothstep(0.995, 1.0, r));
        gl_FragColor = vec4(0.45, 0.35, 0.85, (rings * 0.22 * (1.0 - r) + edge * 0.5) * amount);
      }`));
    wave.rotation.x = -Math.PI / 2;
    wave.position.y = at.y - middle.y + 0.08;
    const rand = Math.random;
    const debris = cloud(220, () => [2 + rand() * 11, rand(), -1.6 + rand() * 3.4, 0.25 + rand() * 0.45], '#2c2420', 0.11);
    const dust = cloud(110, () => [2 + rand() * 9, rand(), -1.7 + rand() * 1.4, 0.18 + rand() * 0.3], '#8d8a9a', 0.5);
    dust.material.fragmentShader = dust.material.fragmentShader.replace('fade * amount', 'fade * amount * 0.3');
    const sparks = cloud(160, () => [1.4 + rand() * 3.5, rand(), -0.6 + rand() * 1.2, 0.4 + rand() * 0.7], '#8b6cff', 0.07, true);
    core.renderOrder = 1;
    halo.renderOrder = 2;
    group.add(core, halo, disc, rim, wave, debris, dust, sparks);
    group.scale.setScalar(0.01);
    game.el.object3D.add(group);
    sound(game, 'c4hole', 8, (t, n, f) => (Math.sin(6.283 * (34 + t * 3) * t) * 0.7 + Math.sin(6.283 * 51 * t) * 0.3 + f(220) * 3) *
      Math.min(1, t * 2) * Math.min(1, (8 - t) * 1.2) * 0.6, 1);
    hole = { group: group, middle: middle, halo: halo, core: core, wave: wave, clouds: [debris, dust, sparks], t: 0,
      fx: [halo, disc, rim, wave, debris, dust, sparks] };
  };

  const closeHole = () => {
    if (!hole) return;
    hole.group.parent.remove(hole.group);
    hole.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    hole = null;
  };

  const CONSUME_FROM = 0.8, SPREAD = 3.4, TAKES = 1.9, COLLAPSE = 6.9, END = 8.1;

  const spin = (game, dt) => {
    const t = (hole.t += dt);
    const grow = Math.min(1, t / 1.1), out = Math.max(0, (t - COLLAPSE) / (END - COLLAPSE));
    const size = (1 - Math.pow(1 - grow, 3)) * (out < 0.25 ? 1 + out * 0.9 : Math.max(0.01, 1.22 * (1 - (out - 0.25) / 0.75)));
    hole.group.scale.setScalar(Math.max(0.01, size * (1 + Math.sin(t * 11) * 0.015)));
    hole.fx.forEach(m => { m.material.uniforms.amount.value = Math.min(1, grow * 1.5) * (1 - out * out); if (m.material.uniforms.time) m.material.uniforms.time.value = t; });
    hole.group.updateMatrixWorld(true);
    hole.halo.quaternion.copy(game.el.camera.getWorldQuaternion(new THREE.Quaternion()));
    // the ground ring keeps its true size whatever the hole is doing
    hole.wave.scale.setScalar(1 / Math.max(0.01, hole.group.scale.x));
    hole.wave.position.y = -1.62 / Math.max(0.01, hole.group.scale.x);
    const dirty = new Set();
    eaten.items.forEach(item => {
      if (item.done) return;
      if (item.start === undefined) item.start = CONSUME_FROM + Math.min(1, item.c.distanceTo(hole.middle) / RADIUS) * SPREAD;
      const p = Math.min(1, (t - item.start) / TAKES);
      if (p <= 0) return;
      pull(item, hole.middle, p);
      if (item.kind === 'part') dirty.add(item.mesh);
      if (p >= 1) item.done = true;                       // swallowed once, never touched again
    });
    dirty.forEach(o => { o.geometry.attributes.position.needsUpdate = true; o.frustumCulled = false; });
    if (t < COLLAPSE && Math.floor(t * 4) !== Math.floor((t - dt) * 4)) ['off', 'main'].forEach(h => game.pulse(h, 0.35, 90));
    if (t >= END) { closeHole(); state.phase = 'gone'; }
  };

  // ---------- countdown ----------
  const arm = game => {
    Object.assign(state, { phase: 'armed', armedAt: performance.now(), shown: COUNT, code: CODE });
    restore();                       // anything from an earlier hole comes back first
    const at = device.getWorldPosition(new THREE.Vector3());
    eaten = swallow(game, at);
    beep(game, 880, 0.9);
    drawCounter();
    counter.visible = true;
    draw();
  };

  const detonate = game => {
    const at = device.getWorldPosition(new THREE.Vector3());
    while (eaten.queue.length) eaten.split();
    unblock(game, at, eaten);
    device.parent.remove(device);
    counter.visible = false;
    state.phase = 'hole';
    open(game, at);
    sound(game, 'c4snap', 0.7, (t, n, f) => n() * Math.exp(-t * 18) + Math.sin(6.283 * (220 - t * 260) * t) * Math.exp(-t * 5), 1);
  };

  const count = game => {
    const left = COUNT - (performance.now() - state.armedAt) / 1000;
    if (eaten.queue.length) eaten.split();
    if (left <= 0) { detonate(game); return; }
    const n = Math.ceil(left);
    if (n !== state.shown) {
      state.shown = n;
      beep(game, n <= 3 ? 1320 : 880, 0.9);
      drawCounter();
      draw();
    }
    led.visible = left % (n <= 3 ? 0.25 : 1) > (n <= 3 ? 0.12 : 0.5);
    const p = device.getWorldPosition(new THREE.Vector3());
    counter.position.set(p.x, p.y + 0.42, p.z);
    counter.scale.setScalar(0.22 * (1 + Math.max(0, left - n + 0.25)));
  };

  return {
    RADIUS, CODE, state,
    restore: () => restore(),

    // the jets' rectangle: long along the flight, spawn points left alone
    strike: function (game, at, dir, long, wide) {
      restore();
      const spawns = (game.woods && WOODS.SPAWNS || []).map(s => Array.isArray(s) ? { x: s[0], z: s[1] } : s);
      const area = {
        reach: Math.hypot(long, wide) / 2,
        has: p => {
          const x = p.x - at.x, z = p.z - at.z;
          return Math.abs(x * dir.x + z * dir.z) <= long / 2 && Math.abs(z * dir.x - x * dir.z) <= wide / 2 && Math.abs(p.y - at.y) < 25 &&
            !spawns.some(s => Math.hypot(p.x - s.x, p.z - s.z) < 3);
        }
      };
      const job = eaten = swallow(game, at, area);
      while (job.queue.length) job.split();
      unblock(game, at, job, area);
      let t = 0;
      return {
        count: job.items.length,
        step: dt => {
          if (t >= 1 || eaten !== job) return;
          t = Math.min(1, t + dt / 1.1);
          const dirty = new Set();
          job.items.forEach(item => {
            pull(item, item.c, t);                      // each thing crumples where it stands
            if (item.kind === 'part') dirty.add(item.mesh);
          });
          dirty.forEach(o => { o.geometry.attributes.position.needsUpdate = true; o.frustumCulled = false; });
        }
      };
    },

    setup: function (game) {
      device = new THREE.Group();
      model = new THREE.Group();
      device.add(model);
      [ctx, screenTex] = canvasTexture(256, 144);
      screen = new THREE.Mesh(new THREE.PlaneGeometry(0.099, 0.0555), basic({ map: screenTex }));
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0.001, 0.0826, -0.0699);
      flash = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), basic({ color: '#6fd8ff', transparent: true, opacity: 0.6, depthWrite: false }));
      flash.rotation.x = -Math.PI / 2;
      flash.visible = false;
      led = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), basic({ color: '#ff2a1a' }));
      led.position.set(-0.075, 0.09, -0.116);
      led.visible = false;
      device.add(screen, flash, led);
      let numbers;
      [numbers, counterTex] = canvasTexture(128, 128);
      cctx = numbers;
      counter = new THREE.Sprite(new THREE.SpriteMaterial({ map: counterTex, transparent: true, toneMapped: false, fog: false }));
      counter.visible = false;
      game.el.object3D.add(counter);

      // the small one clipped to the front of your belt
      belt = new THREE.Group();
      beltModel = new THREE.Group();
      beltModel.rotation.x = Math.PI / 2;
      beltModel.scale.setScalar(0.45);
      belt.add(beltModel);
      belt.position.set(0, -0.4, 0.2);
      game.body.torso.add(belt);

      // the one on your belt is a low-detail copy, since it is always there
      [['C4.glb', model], ['C4_belt.glb', beltModel]].forEach(([file, into]) => {
        const loader = make(game.el, 'entity', { 'gltf-model': 'url(' + file + '?v=45)', visible: 'false' });
        loader.addEventListener('model-loaded', e => {
          const loaded = e.detail.model;
          loaded.removeFromParent();
          into.add(loaded);
        });
      });
      draw();
    },

    // grip on the belt, or on a device you have put down
    grab: function (game, hand, add, far) {
      if (PACKS.kit(game) !== 'c4') return;
      if (game.out || !device) return;
      if (state.phase === 'belt') add(far(belt.getWorldPosition(new THREE.Vector3()), 0.11), () => hold(game, hand));
      else if (state.phase === 'placed' || state.phase === 'falling')
        add(far(device.localToWorld(new THREE.Vector3(0, 0.05, 0)), 0.2), () => hold(game, hand));
    },

    // trigger beside a key presses it
    trigger: function (game, hand) {
      if (!device || !device.parent || game.held[hand] || state.phase === 'hole') return false;
      const p = device.worldToLocal(tip(game, hand));
      let best = -1, near = 0.035;
      KEYS.forEach((key, k) => {
        const d = Math.hypot(p.x - key.x, p.y - TOP, p.z - key.z);
        if (d < near) { near = d; best = k; }
      });
      if (best < 0) return false;
      ready[hand] = false;
      press(game, hand, best);
      return true;
    },

    pose, release,

    // a new round or another map: the scenery comes back and the device returns to your belt
    reset: function (game) {
      PACKS.reset(game);
      if (!device) return;
      closeHole();
      restore();
      toBelt(game);
    },

    tick: function (game, delta) {
      if (!device) return;
      const dt = Math.min(delta, 50) / 1000;
      belt.visible = state.phase === 'belt' && !game.out && PACKS.kit(game) === 'c4';
      belt.position.z = game.save.armor ? 0.215 : 0.2;
      // back in the bunker: the map is put right for next time
      if (!game.match && game.rig.object3D.position.y < -100 && eaten && !eaten.woods && state.phase === 'gone') this.reset(game);
      if (state.phase === 'gone' && !game.inArena && !game.match) toBelt(game);        // practising: here is another
      if (flashLeft > 0) flashLeft -= dt;
      flash.visible = flashLeft > 0;
      if (state.noteLeft > 0 && (state.noteLeft -= dt) <= 0) { state.note = ''; state.code = ''; draw(); }
      if (fall) drop(game, dt);
      if (tween) {
        tween.t = Math.min(1, tween.t + dt / 0.28);
        const k = 1 - Math.pow(1 - tween.t, 3);
        device.position.lerpVectors(tween.from, tween.to, k);
        device.quaternion.slerpQuaternions(tween.q0, tween.q1, k);
        device.scale.set(1, 1 - Math.sin(tween.t * 3.14) * 0.12, 1);       // a little squash as it clamps on
        if (tween.t >= 1) {
          tween = null;
          device.scale.setScalar(1);
          state.phase = 'placed';
          SFX.touch(game, 260, 0.7);
          beep(game, 1500, 0.35);
          draw();
        }
      }
      poke(game);
      if (state.phase === 'armed') count(game);
      if (hole) spin(game, dt);
    }
  };
})();
