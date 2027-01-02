// Equipment packages. You carry ONE: 'c4' (C4 + laser pointer with two F-16s) or 'fire' (lighter + Molotovs).
// All game fiction: the "air support" is two model jets flying past and scenery shrinking away.
const PACKS = (() => {
  const LONG = 45.72, WIDE = 22.86;               // 150 ft by 75 ft, along and across the flight
  const HOLD = 1.5;                               // seconds of holding the laser on a spot to call the jets
  const LIGHT = { wick: new THREE.Vector3(0, 0.037, 0), rag: new THREE.Vector3(0.013, 0.2065, -0.003), lens: new THREE.Vector3(0, 0, -0.09) };
  const INFO = {
    c4: ['C4 LASER + DUAL F-16', 'Code 1398. Laser calls two jets.'],
    fire: ['LIGHTER + MOLOTOV', 'Trigger for flame. Light, then throw.'],
    heli: ['HELICOPTER SUPPORT + FLARE GUN', 'Snow map only. One call each round.']
  };

  const models = {}, waiting = {};
  const trig = { off: false, main: false };
  const items = {};                               // lighter, laser
  let bottles = [], flying = [], fires = [], strike = null, used = false, restoreAt = 0;
  let belt, beam, dot, label, labelText = '', cards = [], burnt = [], props = [], lasing = 0;
  const V = () => new THREE.Vector3();

  const kit = game => (game.save.kit === 'fire' || game.save.kit === 'heli' ? game.save.kit : 'c4');

  // a copy of a loaded model, as soon as it has loaded
  const model = (name, into) => {
    if (models[name]) into.add(models[name].clone(true));
    else waiting[name].push(into);
    return into;
  };
  const load = (game, name) => {
    waiting[name] = [];
    const e = make(game.el, 'entity', { 'gltf-model': 'url(' + name + '.glb?v=46)', visible: 'false' });
    e.addEventListener('model-loaded', ev => {
      const m = ev.detail.model;
      m.removeFromParent();
      models[name] = m;
      waiting[name].forEach(into => into.add(m.clone(true)));
    });
  };

  // ---------- soft round glows, used for flame, smoke, sparks and shadows ----------
  let soft;
  const glowTex = () => {
    if (soft) return soft;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return (soft = new THREE.CanvasTexture(c));
  };
  const sprite = (color, w, h, additive, opacity) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: color, transparent: true, depthWrite: false, toneMapped: false,
      opacity: opacity === undefined ? 1 : opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.scale.set(w, h, 1);
    return s;
  };

  const sound = (game, name, seconds, make_, volume) => {
    if (!game.save.sound || volume <= 0.01) return;
    SFX.init();
    SFX.play(game, SFX.render(name, seconds, make_), volume);
  };
  const near = (game, p, reach) => Math.max(0, 1 - game.el.camera.getWorldPosition(V()).distanceTo(p) / reach);

  // ---------- fire ----------
  const makeFire = (game, at, size, life) => {
    const group = new THREE.Group();
    group.position.copy(at);
    const flames = [], smoke = [], embers = [];
    for (let i = 0; i < 9; i++) flames.push(sprite(i % 3 ? '#ff7a1e' : '#ffd25a', 1, 1, true));
    for (let i = 0; i < 4; i++) smoke.push(sprite('#2b2724', 1, 1, false, 0.4));
    for (let i = 0; i < 7; i++) embers.push(sprite('#ffb347', 0.06, 0.06, true));
    const floor = sprite('#ff6a1a', size * 3.4, size * 1.5, true, 0.35);     // the glow it throws around itself
    floor.position.y = 0.2;
    group.add(floor, ...smoke, ...flames, ...embers);
    game.el.object3D.add(group);
    const f = { group: group, flames: flames, smoke: smoke, embers: embers, floor: floor, size: size, life: life, age: 0, crackle: 0 };
    fires.push(f);
    while (fires.length > 8) game.el.object3D.remove(fires.shift().group);       // never so many that the headset struggles
    return f;
  };
  const burn = (game, f, dt) => {
    f.age += dt;
    const k = Math.min(1, f.age * 1.5) * Math.min(1, (f.life - f.age) / 5), s = f.size * Math.max(0.05, k), t = f.age;
    f.flames.forEach((m, i) => {
      const p = (t * (1.1 + (i % 4) * 0.23) + i * 0.137) % 1, a = i * 2.4;
      m.position.set(Math.cos(a) * s * 0.45 * (1 - p), p * s * 1.5 + s * 0.15, Math.sin(a) * s * 0.45 * (1 - p));
      m.scale.set(s * 0.75 * (1 - p * 0.7), s * 1.15 * (1 - p * 0.6), 1);
      m.material.opacity = (1 - p) * Math.min(1, p * 6) * Math.min(1, k * 2);
    });
    f.smoke.forEach((m, i) => {
      const p = (t * 0.28 + i * 0.25) % 1;
      m.position.set(Math.sin(i * 3 + t * 0.6) * s * 0.3 + p * s * 0.7, s * 1.3 + p * s * 3.2, Math.cos(i * 2) * s * 0.3);
      m.scale.setScalar(s * (0.6 + p * 1.8));
      m.material.opacity = 0.42 * (1 - p) * Math.min(1, p * 4) * Math.min(1, k * 2);
    });
    f.embers.forEach((m, i) => {
      const p = (t * (0.5 + i * 0.07) + i * 0.31) % 1, a = i * 1.9 + p * 3;
      m.position.set(Math.cos(a) * s * (0.3 + p * 0.5), p * s * 3.5, Math.sin(a) * s * (0.3 + p * 0.5));
      m.material.opacity = (1 - p) * k;
    });
    f.floor.material.opacity = (0.28 + Math.sin(t * 17) * 0.05 + Math.sin(t * 7.3) * 0.05) * k;
    if ((f.crackle -= dt) <= 0) {
      f.crackle = 0.9;
      sound(game, 'firecrackle', 1, (x, n) => (n() * 0.12 + (Math.random() < 0.0016 ? n() * 2.5 : 0)) * Math.min(1, x * 8) * Math.min(1, (1 - x) * 8), 0.9 * near(game, f.group.position, 25) * k);
    }
    return f.age < f.life;
  };

  // ---------- what can catch ----------
  const char = (attr, list) => {
    const before = list.map(i => [attr.getX(i), attr.getY(i), attr.getZ(i)]);
    list.forEach((i, k) => attr.setXYZ(i, before[k][0] * 0.16, before[k][1] * 0.13, before[k][2] * 0.12));
    attr.needsUpdate = true;
    burnt.push(() => { list.forEach((i, k) => attr.setXYZ(i, ...before[k])); attr.needsUpdate = true; });
  };

  // the nearest thing that will burn within `reach` of a point, and set it alight
  const ignite = (game, at, reach) => {
    let lit = false;
    // practice woodwork in the bunker
    props.forEach(p => {
      if (p.burning || p.box.distanceToPoint(at) > reach) return;
      p.burning = true; lit = true;
      const c = p.box.getCenter(V()); c.y = p.box.max.y - 0.25;
      makeFire(game, c, 0.55, 18);
      p.meshes.forEach(m => { const was = m.material.color.clone(); m.material.color.multiplyScalar(0.2); burnt.push(() => m.material.color.copy(was)); });
      burnt.push(() => { p.burning = false; });
    });
    const root = game.woods && WOODS.root();
    if (!root) return lit;
    const m = new THREE.Matrix4(), p = V(), s = V();
    let trees = 0;
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
          s.setFromMatrixScale(m);
          const h = at.y - p.y, flat_ = Math.hypot(at.x - p.x, at.z - p.z);
          if (s.x < 0.01 || h < -0.5 || h > 5 * s.x || flat_ > reach + (h > 1.3 * s.x ? 0.9 : 0.3) * s.x) continue;
          // the near and far copies of a tree are both charred; one fire stands for the pair
          const key = Math.round(p.x * 4) + ',' + Math.round(p.z * 4);
          if (!o.instanceColor) {
            const white = new THREE.Color('#ffffff');
            for (let j = 0; j < o.count; j++) o.setColorAt(j, white);
            o.material.needsUpdate = true;
          }
          const was = new THREE.Color();
          o.getColorAt(i, was);
          if (was.r < 0.5) continue;
          o.setColorAt(i, new THREE.Color(0.14, 0.11, 0.1));
          o.instanceColor.needsUpdate = true;
          const mesh = o, index = i;
          burnt.push(() => { mesh.setColorAt(index, was); mesh.instanceColor.needsUpdate = true; });
          if (!(ignite.seen || (ignite.seen = new Set())).has(key) && trees < 3) {
            ignite.seen.add(key); trees++; lit = true;
            // on the side the flame touched, out at the tips of the boughs, where you can see it
            const out = new THREE.Vector3(at.x - p.x, 0, at.z - p.z).normalize().multiplyScalar(0.9 * s.x);
            makeFire(game, p.clone().add(out).setY(p.y + 1.25 * s.x), 1.2 * s.x, 30);
            makeFire(game, p.clone().add(out.multiplyScalar(0.55)).setY(p.y + 3 * s.x), 1.0 * s.x, 27);
          }
        }
        return;
      }
      if (!o.userData.burns) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const ball = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
      if (ball.center.distanceTo(at) > ball.radius + reach) return;
      const a = o.geometry.attributes.position, colors = o.geometry.attributes.color, local = o.worldToLocal(at.clone());
      const tri = new THREE.Triangle(), q = V();
      let touch = false;
      for (let i = 0; i + 2 < a.count && !touch; i += 3) {
        tri.a.fromBufferAttribute(a, i); tri.b.fromBufferAttribute(a, i + 1); tri.c.fromBufferAttribute(a, i + 2);
        touch = tri.closestPointToPoint(local, q).distanceTo(local) < reach;
      }
      if (!touch || !colors) return;
      const list = [];
      for (let i = 0; i < a.count; i++) if (q.fromBufferAttribute(a, i).distanceTo(local) < 1.8) list.push(i);
      if (!list.length || colors.getX(list[0]) < 0.02) return;
      if (fires.some(f => f.wood && f.group.position.distanceTo(at) < 1.5)) return;
      char(colors, list);
      makeFire(game, at.clone(), 0.9, 25).wood = true;
      lit = true;
    });
    return lit;
  };

  // ---------- holding things ----------
  const is = type => type === 'lighter' || type === 'molotov' || type === 'laser';
  const pose = (mesh, hand, type) => {
    mesh.scale.setScalar(1);
    mesh.position.set(0, type === 'molotov' ? -0.03 : -0.025, -0.05);
    mesh.rotation.set(type === 'laser' ? -0.55 : 0, 0, 0);
  };
  const holding = (game, type) => ['off', 'main'].find(h => game.held[h] && game.held[h].type === type);

  const take = (game, hand, type, thing) => {
    NADE.put(game, hand, { type: type, armed: true, mesh: thing.mesh, thing: thing });
    SFX.touch(game, 420);
    return true;
  };

  const release = (game, hand) => {
    const nade = game.held[hand], thing = nade.thing, mesh = nade.mesh;
    const pos = mesh.getWorldPosition(V()), quat = mesh.getWorldQuaternion(new THREE.Quaternion());
    const vel = NADE.velocity(game, hand);
    NADE.clear(game, hand);
    mesh.removeFromParent();
    if (nade.type !== 'molotov') { SFX.touch(game, 260); return true; }      // lighter and laser go back on your belt
    if (vel.length() < 0.8 && !thing.lit) return true;                       // put away unlit
    if (vel.length() > 0.8) vel.multiplyScalar(THROW_POWER[game.save.throwPower].gain);
    vel.clampLength(0, THROW_LIMIT);
    mesh.position.copy(pos); mesh.quaternion.copy(quat);
    game.el.object3D.add(mesh);
    thing.state = 'flying'; thing.vel = vel; thing.age = 0;
    flying.push(thing);
    return true;
  };

  const smash = (game, b, at) => {
    b.mesh.removeFromParent();
    b.state = 'gone';
    sound(game, 'glassbreak', 0.5, (x, n) => (n() * Math.exp(-x * 14) + Math.sin(6.283 * 3100 * x) * Math.exp(-x * 25) * 0.4), near(game, at, 40));
    if (!b.lit) return;
    b.lit = false;
    sound(game, 'firewhoosh', 1.1, (x, n) => n() * Math.min(1, x * 9) * Math.exp(-x * 3) * 0.7, near(game, at, 50));
    makeFire(game, at, 1.5, 12);
    ignite(game, at.clone().add(new THREE.Vector3(0, 0.6, 0)), 2.2);
  };

  const floorAt = (game, p) => {
    if (game.woods) return WOODS.height(p.x, p.z);
    return p.y < -100 ? LOBBY.y : 0;
  };

  // first thing along a line: distance, or Infinity
  const cast = (game, from, dir, far) => {
    let best = Infinity;
    const ray = new THREE.Ray(from, dir), hit = V();
    NADE.boxes(game).forEach(b => {
      if (!b.containsPoint(from) && ray.intersectBox(b, hit)) best = Math.min(best, hit.distanceTo(from));
    });
    if (game.woods) best = Math.min(best, WOODS.ray(from, dir, Math.min(best, far)));
    else if (dir.y < -0.001) {
      const floor = from.y < -100 ? LOBBY.y : 0, d = (floor - from.y) / dir.y, x = from.x + dir.x * d, z = from.z + dir.z * d;
      if (d > 0 && (floor < 0 || (Math.abs(x) < 15.2 && Math.abs(z) >= 1.8 && Math.abs(z) <= 52.2))) best = Math.min(best, d);
    }
    return best <= far ? best : Infinity;
  };

  const fly = (game, b, dt) => {
    b.age += dt;
    b.vel.y -= 9.8 * dt;
    const p = b.mesh.position, step = b.vel.clone().multiplyScalar(dt), len = step.length(), dir = step.clone().normalize();
    b.mesh.rotateX(-7 * dt);
    const d = len > 0 ? Math.min(cast(game, p, dir, len + 0.05), game.inLobby ? game.wallRay(p, dir, len + 0.05) : Infinity) : Infinity;
    if (d < Infinity) { smash(game, b, p.clone().addScaledVector(dir, d)); return false; }
    p.add(step);
    if (p.y <= floorAt(game, p) + 0.02) { p.y = floorAt(game, p) + 0.05; smash(game, b, p.clone()); return false; }
    if (b.age > 6) { b.mesh.removeFromParent(); b.state = 'gone'; return false; }
    if (b.lit) b.flame.position.copy(LIGHT.rag);
    return true;
  };

  // ---------- the jets ----------
  const engine = (game, volume) => sound(game, 'jetpass', 6, (x, n) => {
    const swell = Math.exp(-Math.pow((x - 2.4) / 1.1, 2));
    return (n() * 0.75 + Math.sin(6.283 * (90 + 500 * Math.max(0, 2.6 - x) / 2.6) * x) * 0.2) * swell;
  }, volume);

  const call = (game, at, dir) => {
    used = true;
    const flat_ = new THREE.Vector3(dir.x, 0, dir.z).normalize(), side = new THREE.Vector3(-flat_.z, 0, flat_.x);
    const jets = [[-11, 0], [11, -22]].map(([across, behind]) => {
      const g = new THREE.Group(), body = model('F16', new THREE.Group());
      const burner = sprite('#ffb066', 2.2, 2.2, true);
      burner.position.set(0, 0, 7.2);
      g.add(body, burner);
      g.rotation.y = Math.atan2(-flat_.x, -flat_.z);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(10, 15), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#000000', transparent: true, opacity: 0.4, depthWrite: false }));
      shadow.rotation.set(-Math.PI / 2, 0, Math.atan2(-flat_.x, -flat_.z));
      game.el.object3D.add(g, shadow);
      return { g: g, shadow: shadow, across: across, behind: behind, burner: burner };
    });
    strike = { at: at.clone(), dir: flat_, side: side, jets: jets, t: 0, hit: false, job: null };
    engine(game, 1);
    ['off', 'main'].forEach(h => game.pulse(h, 0.6, 150));
    game.banner && game.banner('AIR SUPPORT INBOUND');
  };

  const fly2 = (game, dt) => {
    const s = strike;
    s.t += dt;
    const along = -360 + s.t * 150;                 // passes overhead 2.4 s after the call
    s.jets.forEach((j, i) => {
      const p = s.at.clone().addScaledVector(s.dir, along + j.behind).addScaledVector(s.side, j.across);
      j.shadow.position.set(p.x, floorAt(game, p) + 0.15, p.z);
      p.y = s.at.y + 34 + i * 3;
      j.g.position.copy(p);
      j.g.rotation.z = along > 40 ? Math.min(0.9, (along - 40) / 120) * (i ? -1 : 1) : 0;   // they break away
      j.burner.scale.setScalar(2.2 + Math.random() * 0.5);
    });
    if (!s.hit && along > -10) {
      s.hit = true;
      s.job = C4.strike(game, s.at, s.dir, LONG, WIDE);
      for (let i = 0; i < 6; i++) {
        const p = s.at.clone().addScaledVector(s.dir, (i - 2.5) * LONG / 6.5).addScaledVector(s.side, (i % 2 ? 1 : -1) * WIDE / 5);
        p.y = floorAt(game, p);
        makeFire(game, p, 1.8, 9 + i);
      }
      sound(game, 'strikeboom', 2, (x, n) => (n() * Math.exp(-x * 4) + Math.sin(6.283 * (60 - x * 14) * x) * Math.exp(-x * 2)) * 0.9, 1);
      ['off', 'main'].forEach(h => game.pulse(h, 1, 300));
    }
    if (s.job) s.job.step(dt);
    if (s.t > 7) {
      s.jets.forEach(j => { game.el.object3D.remove(j.g, j.shadow); j.shadow.geometry.dispose(); j.shadow.material.dispose(); });
      if (!game.match) restoreAt = 20;             // practising: the scenery and the jets come back
      strike = null;
    }
  };

  // ---------- laser ----------
  const say = text => {
    label.mesh.visible = !!text;
    if (text && text !== labelText) { labelText = text; label.setAttribute('value', text); }
  };
  const laser = (game, dt) => {
    const h = holding(game, 'laser'), on = h && trig[h] && !game.menuOpen;
    beam.visible = dot.visible = !!on;
    if (!on) { say(''); lasing = 0; return; }
    const m = game.held[h].mesh;
    m.updateWorldMatrix(true, false);
    const from = m.localToWorld(LIGHT.lens.clone()), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion()));
    const d = cast(game, from, dir, 400), len = d < Infinity ? d : 400;
    beam.position.copy(from);
    beam.lookAt(from.clone().add(dir));
    beam.scale.z = len;
    const at = from.clone().addScaledVector(dir, len), head = game.el.camera.getWorldPosition(V());
    dot.position.copy(at).addScaledVector(dir, -0.03);
    dot.scale.setScalar(Math.max(0.04, head.distanceTo(at) * 0.012));      // still visible far away
    dot.visible = d < Infinity;
    const sky = !!game.woods || at.y > -100, valid = d < Infinity && d > 12 && sky;
    label.mesh.position.copy(from).addScaledVector(dir, 0.55);
    label.mesh.position.y += 0.07;
    label.mesh.quaternion.copy(game.el.camera.getWorldQuaternion(new THREE.Quaternion()));
    if (!sky) say('NO OPEN SKY HERE');
    else if (used) say(strike ? 'JETS INBOUND' : 'SUPPORT ALREADY USED');
    else if (!valid) say(d < Infinity ? 'TOO CLOSE' : 'NO TARGET');
    else {
      lasing += dt;
      say('HOLD TO CALL  ' + Math.round(d) + ' m  ' + '|'.repeat(1 + Math.floor(lasing / HOLD * 9)));
      if (lasing >= HOLD) { lasing = 0; call(game, at, dir); }
      return;
    }
    lasing = 0;
  };

  // ---------- the choice, on the weapon room wall ----------
  const choose = (game, k) => {
    if (game.match) return;
    game.save.kit = k;
    game.store();
    putAway(game);
    paint(game);
    game.click(1000);
  };
  const paint = game => cards.forEach(c => c.button.setAttribute('value', (kit(game) === c.key ? '\u2713 SELECTED: ' : '') + INFO[c.key][0] + '\n' + INFO[c.key][1]));
  const buildWall = game => {
    const root = new THREE.Group();               // the equipment cards
    root.position.set(-8.14, LOBBY.y, 3.3);         // west wing side of the doorway wall, right of the door
    root.rotation.y = -Math.PI / 2;
    game.wing.add(root);
    const yard = new THREE.Group();                 // the woodwork stays where it was, by the back wall
    yard.position.set(-11.5, LOBBY.y, -4.82);
    game.wing.add(yard);
    const title = panel(2.4, 0.26, {});
    title.mesh.position.set(0, 2.55, 0);
    title.setAttribute('value', 'SPECIAL EQUIPMENT - pick one');
    root.add(title.mesh);
    ['c4', 'fire'].forEach((key, n) => {
      const x = n ? 0.64 : -0.64;
      const button = game.button({ object3D: root }, x, 1.25, 0.02, 1.2, 0.34, '', () => choose(game, key));
      cards.push({ key: key, button: button });
      const show = (name, dx, y, z, scale, turn) => {
        const g = model(name, new THREE.Group());
        g.position.set(x + dx, y, z);
        g.scale.setScalar(scale);
        g.rotation.y = turn || 0;
        root.add(g);
      };
      if (key === 'c4') { show('C4', -0.4, 1.6, 0.14, 1.8, 0); show('Laser', 0.35, 1.7, 0.14, 2.2, Math.PI / 2); show('F16', 0, 2.15, 0.2, 0.06, Math.PI * 0.6); }
      else { show('Lighter', -0.3, 1.75, 0.14, 3.5, 0); show('Molotov', 0.3, 1.68, 0.14, 1.9, 0); }
    });
    {                                             // the third choice, under the other two
      const button = game.button({ object3D: root }, 0, 0.62, 0.02, 1.5, 0.34, '', () => choose(game, 'heli'));
      cards.push({ key: 'heli', button: button });
      const g = model('Flaregun', new THREE.Group());
      g.position.set(-0.55, 0.98, 0.14); g.rotation.y = -Math.PI / 2; g.scale.setScalar(1.4);
      root.add(g);
    }
    paint(game);
    // woodwork to practise on: a crate stack and a chair against the same wall
    const wood = [];
    const piece = (w, h, d, x, y, z, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: color, fog: false }));
      m.position.set(x, y, z);
      yard.add(m);
      wood.push(m);
    };
    piece(0.5, 0.5, 0.5, 2.25, 0.25, 0.4, '#7a5532'); piece(0.4, 0.4, 0.4, 2.22, 0.7, 0.4, '#8a6238');
    const crates = wood.splice(0);
    piece(0.42, 0.05, 0.42, -2.25, 0.45, 0.45, '#6e4a2a'); piece(0.42, 0.5, 0.05, -2.25, 0.72, 0.26, '#6e4a2a');
    [-0.18, 0.18].forEach(dx => [-0.18, 0.18].forEach(dz => piece(0.05, 0.45, 0.05, -2.25 + dx, 0.22, 0.45 + dz, '#5a3c22')));
    const chair = wood.splice(0);
    root.updateMatrixWorld(true);
    yard.updateMatrixWorld(true);
    [crates, chair].forEach(meshes => {
      const box = new THREE.Box3();
      meshes.forEach(m => box.expandByObject(m));
      props.push({ box: box, meshes: meshes, burning: false });
    });
  };

  // ---------- resets ----------
  const putAway = game => {
    ['off', 'main'].forEach(h => { if (game.held && game.held[h] && is(game.held[h].type)) { const m = game.held[h].mesh; NADE.clear(game, h); m.removeFromParent(); } });
    bottles.forEach(b => { b.mesh.removeFromParent(); b.state = 'belt'; b.lit = false; b.flame.visible = false; });
    flying = [];
  };

  const reset = game => {
    if (!belt) return;
    putAway(game);
    fires.forEach(f => game.el.object3D.remove(f.group));
    fires = [];
    burnt.splice(0).reverse().forEach(f => f());
    ignite.seen = null;
    if (strike) { strike.jets.forEach(j => game.el.object3D.remove(j.g, j.shadow)); strike = null; }
    used = false; restoreAt = 0; lasing = 0;
  };

  return {
    LONG, WIDE, is, pose, release, reset, kit,
    state: () => ({ kit: belt ? true : false, fires: fires.length, strike: !!strike, used: used, burnt: burnt.length }),

    setup: function (game) {
      ['Lighter', 'Molotov', 'Laser', 'F16', 'C4', 'Flaregun'].forEach(n => load(game, n));
      [['lighter', 'Lighter'], ['laser', 'Laser']].forEach(([k, name]) => { items[k] = { mesh: model(name, new THREE.Group()) }; });
      const flame = new THREE.Group(), core = sprite('#ffd27a', 0.018, 0.04, true), halo = sprite('#ff8a2a', 0.06, 0.07, true, 0.5);
      core.position.y = 0.014; halo.position.y = 0.012;
      flame.add(core, halo);
      flame.position.copy(LIGHT.wick);
      flame.visible = false;
      items.lighter.mesh.add(flame);
      items.lighter.flame = flame;
      bottles = [0, 1].map(() => {
        const mesh = model('Molotov', new THREE.Group()), f = new THREE.Group(), a = sprite('#ffb040', 0.07, 0.13, true), b = sprite('#ff6a1a', 0.16, 0.2, true, 0.6);
        a.position.y = 0.04; b.position.y = 0.05;
        f.add(a, b); f.position.copy(LIGHT.rag); f.visible = false;
        mesh.add(f);
        return { mesh: mesh, flame: f, lit: false, state: 'belt' };
      });
      // what rides on your belt: only the package you picked
      belt = { c4: new THREE.Group(), fire: new THREE.Group() };
      const ride = (group, name, x, y, z, s) => {
        const g = model(name, new THREE.Group());
        g.position.set(x, y, z); g.scale.setScalar(s);
        group.add(g);
        return g;
      };
      belt.laser = ride(belt.c4, 'Laser', 0.15, -0.4, 0.19, 1);
      belt.laser.rotation.x = Math.PI / 2;
      belt.lighter = ride(belt.fire, 'Lighter', -0.14, -0.4, 0.19, 1);
      belt.bottles = [0, 1].map(k => ride(belt.fire, 'Molotov', 0.12 + k * 0.08, -0.46, 0.17, 0.75));
      game.body.torso.add(belt.c4, belt.fire);
      beam = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: '#ff2a20', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending }));
      beam.frustumCulled = false;
      dot = sprite('#ff3020', 0.05, 0.05, true);
      dot.material.fog = false;
      label = panel(1.2, 0.16, {});
      label.mesh.scale.setScalar(0.28);
      beam.visible = dot.visible = label.mesh.visible = false;
      game.el.object3D.add(beam, dot, label.mesh);
      [['off', game.leftEl], ['main', game.rightEl]].forEach(([h, el]) => {
        el.addEventListener('triggerdown', () => { trig[h] = true; });
        el.addEventListener('triggerup', () => { trig[h] = false; });
      });
      buildWall(game);
    },

    // grip near your belt
    grab: function (game, hand, add, far) {
      if (!belt || game.out || game.spectating || game.held[hand] || (hand === 'main' && game.gunOut && game.mainOn) || (hand === 'off' && game.offBusy())) return;
      const at = g => g.getWorldPosition(V());
      if (kit(game) === 'c4') {
        if (!holding(game, 'laser')) add(far(at(belt.laser), 0.12), () => take(game, hand, 'laser', items.laser));
        return;
      }
      if (kit(game) === 'heli') return;
      if (!holding(game, 'lighter')) add(far(at(belt.lighter), 0.12), () => take(game, hand, 'lighter', items.lighter));
      const b = bottles.find(x => x.state === 'belt');
      if (b) add(far(at(belt.bottles[bottles.indexOf(b)]), 0.14), () => { b.state = 'held'; return take(game, hand, 'molotov', b); });
    },

    tick: function (game, delta) {
      if (!belt) return;
      const dt = Math.min(delta, 50) / 1000, mine = kit(game);
      belt.c4.visible = mine === 'c4' && !game.out;
      belt.fire.visible = mine === 'fire' && !game.out;
      belt.laser.visible = !holding(game, 'laser');
      belt.lighter.visible = !holding(game, 'lighter');
      belt.bottles.forEach((g, k) => { g.visible = bottles[k].state === 'belt'; });

      // the lighter: flame while the trigger is held
      const h = holding(game, 'lighter'), burning = !!(h && trig[h] && !game.menuOpen), lighter = items.lighter;
      const lid = lighter.mesh.getObjectByName('lid');
      if (lid) lid.rotation.z += ((burning ? 0 : -1.9) - lid.rotation.z) * Math.min(1, dt * 18);    // shut until you squeeze
      if (burning && !lighter.flame.visible) sound(game, 'flint', 0.18, (x, n) => n() * Math.exp(-x * 30) * 0.7, 0.8);
      lighter.flame.visible = burning;
      if (burning) {
        lighter.flame.scale.set(1, 0.9 + Math.random() * 0.25, 1);
        lighter.mesh.updateWorldMatrix(true, false);
        const tip = lighter.mesh.localToWorld(LIGHT.wick.clone().add(new THREE.Vector3(0, 0.018, 0)));
        bottles.forEach(b => {
          if (b.lit || b.state !== 'held') return;
          b.mesh.updateWorldMatrix(true, false);
          if (b.mesh.localToWorld(LIGHT.rag.clone()).distanceTo(tip) < 0.08) {
            b.lit = true; b.flame.visible = true;
            sound(game, 'wickcatch', 0.5, (x, n) => n() * Math.min(1, x * 20) * Math.exp(-x * 7) * 0.5, 0.9);
            ['off', 'main'].forEach(x => game.pulse(x, 0.4, 60));
          }
        });
        if ((lighter.check = (lighter.check || 0) - dt) <= 0) { lighter.check = 0.2; ignite(game, tip, 0.16); }
      }
      bottles.forEach(b => { if (b.lit) { b.flame.scale.set(1, 0.85 + Math.random() * 0.35, 1); } else b.flame.visible = false; });
      flying = flying.filter(b => fly(game, b, dt));

      laser(game, dt);
      if (strike) fly2(game, dt);
      fires = fires.filter(f => { if (burn(game, f, dt)) return true; game.el.object3D.remove(f.group); return false; });
      // back in the bunker, or practising: put the scenery right
      if (restoreAt > 0 && (restoreAt -= dt) <= 0) { used = false; C4.restore(); }
    }
  };
})();
