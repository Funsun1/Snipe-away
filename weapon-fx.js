// Weapon effects and animations: muzzle flash, smoke, barrel heat, casings, recoil, reload, inspect.
// Loaded before the game script in index.html.

// turn any effect off here
const FX_ON = { flash: true, smoke: true, heat: true, casings: true };
const CASING_LIFE = 6;      // seconds before a casing disappears

// one entry per rifle, in the same order as RIFLES. cycle: how long a self-loading action takes, and how far it goes
const WEAPON_FX = [
  { flash: 1.0, smoke: 5,  heat: 0.16, cool: 0.05, casing: 1.55, cycle: [0.3, 0] },   // Bolt Action (AWM)
  { flash: 0.8, smoke: 4,  heat: 0.11, cool: 0.06, casing: 1.28, cycle: [0.11, 0.055] },  // Semi Auto (SVD)
  { flash: 1.7, smoke: 10, heat: 0.28, cool: 0.04, casing: 2.3, cycle: [0.12, 0.05] },   // Barrett M82, semi-auto
  { flash: 0.9, smoke: 3, heat: 0.05, cool: 0.07, casing: 1.15, cycle: [0.072, 0.055] },   // MCX Spear
  { flash: 0.45, smoke: 2, heat: 0.06, cool: 0.08, casing: 0.5, cycle: [0.075, 0.042] },   // Glock
  { flash: 0.45, smoke: 2, heat: 0.07, cool: 0.08, casing: 0.5, cycle: [0.09, 0.036] },   // Luger
  { flash: 0.9,  smoke: 6, heat: 0.15, cool: 0.06, casing: 0.7, cycle: [0.11, 0.042] },   // Desert Eagle
  { flash: 0.75, smoke: 2, heat: 0.035, cool: 0.08, casing: 0.95, cycle: [0.062, 0.055] },  // M4A1
  { flash: 0.95, smoke: 3, heat: 0.04, cool: 0.05, casing: 0.95, cycle: [0.072, 0.06] },  // M249
  { flash: 0.9, smoke: 5, heat: 0.13, cool: 0.06, casing: 0.7, cycle: [0.09, 0.045] },  // Glock .50
  { flash: 0.9, smoke: 6, heat: 0.1, cool: 0.06, casing: 0.75, cycle: [0.1, 0] },    // .38 Revolver
  { flash: 1.5, smoke: 9, heat: 0.12, cool: 0.05, casing: 1.9, cycle: [0.1, 0] }     // 12 gauge
];

function softTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function WeaponFX(game, viz, scene) {
  this.game = game;
  this.viz = viz;                    // holds the models and scope, so recoil moves them together
  this.models = [];
  this.heat = WEAPON_FX.map(() => 0);
  this.glow = WEAPON_FX.map(() => 0);          // what you see; follows heat smoothly
  this.rifle = 0;
  this.inspectTime = -1;
  this.cycleTime = -1;
  this.magTime = -1;
  this.magGoingIn = true;
  this.lingering = 0;
  this.puffWait = 0;
  this.spent = false;
  this.pull = 0;
  this.hand = 0;                     // how far your hand has drawn a charging handle
  this.muzzle = new THREE.Vector3(0, 0.035, -0.8);

  // muzzle flash: three crossed glowing cards
  const flashMat = new THREE.MeshBasicMaterial({ map: softTexture('rgba(255,244,200,1)', 'rgba(255,120,20,0)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  this.flash = new THREE.Group();
  [[0.1, 0.1, 0, 0], [0.07, 0.2, Math.PI / 2, 0], [0.2, 0.07, 0, Math.PI / 2]].forEach(([w, h, rx, ry]) => {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flashMat);
    card.rotation.set(rx, ry, 0);
    this.flash.add(card);
  });
  this.flash.visible = false;
  this.flashLeft = 0;
  viz.add(this.flash);

  // smoke: a fixed pool of soft sprites
  const puffTex = softTexture('rgba(205,205,200,0.9)', 'rgba(205,205,200,0)');
  this.smoke = [];
  for (let i = 0; i < 24; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false }));
    s.visible = false;
    scene.add(s);
    this.smoke.push({ sprite: s, vel: new THREE.Vector3(), age: 0, life: 0, size: 0, alpha: 0 });
  }
  this.nextPuff = 0;

  // casings: one instanced mesh, simple bounce with no physics engine
  const brass = new THREE.MeshStandardMaterial({ color: '#c49a45', roughness: 0.35, metalness: 0.4 });
  const shell = new THREE.CylinderGeometry(0.006, 0.007, 0.055, 8);
  shell.rotateX(Math.PI / 2);
  this.casingMesh = new THREE.InstancedMesh(shell, brass, 16);
  this.casingMesh.frustumCulled = false;
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  this.casings = [];
  for (let i = 0; i < 16; i++) {
    this.casingMesh.setMatrixAt(i, none);
    this.casings.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: 0, life: 0, size: 1, floor: 0, bounces: 0 });
  }
  this.nextCasing = 0;
  scene.add(this.casingMesh);
}

// audio hook: listen with  scene.addEventListener('weapon-fx', e => e.detail.type)
WeaponFX.prototype.emit = function (type) {
  this.game.el.emit('weapon-fx', { type: type, rifle: this.rifle });
};

// remembers the moving parts of a loaded rifle
WeaponFX.prototype.setModel = function (i, model) {
  const find = name => { const o = model.getObjectByName(name); if (o && !o.userData.rest) o.userData.rest = o.position.clone(); return o; };
  const part = { barrel: [], mag: find('magazine'), bolt: find('bolt'), pump: find('pump'), cylinder: find('cylinder'), hammer: find('hammer'), trigger: find('trigger'), handle: find('handle'), linkA: find('linkA'), linkB: find('linkB') };
  model.traverse(o => {
    if (o.isMesh && (o.material.name === 'Barrel' || o.material.name === 'BarrelTip')) part.barrel.push(o.material);
  });
  this.models[i] = part;
};

WeaponFX.prototype.equip = function (i, muzzle) {
  this.rifle = i;
  this.muzzle.fromArray(muzzle);
  this.flash.position.copy(this.muzzle);
  this.flash.scale.setScalar(WEAPON_FX[i].flash);
  this.spent = false;
  this.pull = 0;
  this.magTime = -1;
  this.cycleTime = -1;
  this.lingering = 0;
  this.cancelInspect();
  const m = this.models[i];
  if (m && m.mag) { m.mag.visible = true; m.mag.position.set(0, 0, 0); }
};

WeaponFX.prototype.shot = function (semiAuto) {
  const cfg = WEAPON_FX[this.rifle];
  this.cancelInspect();
  this.emit('shot');
  this.heat[this.rifle] = Math.min(1, this.heat[this.rifle] + cfg.heat);
  const muzzle = ATTACH.on(this.game, 'muzzle');
  const quiet = !!(muzzle && muzzle.quiet);
  this.flash.scale.setScalar(cfg.flash * (muzzle ? muzzle.flash : 1));
  if (FX_ON.flash) {
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flashLeft = 0.06;
  }
  for (let i = 0; i < (quiet ? 2 : cfg.smoke); i++) this.puff(quiet ? 0.18 : 0.35 + Math.random() * 0.5, quiet ? 0.03 : 0.05, quiet ? 0.28 : 0.5, 0.9);
  this.lingering = 1.6;
  if (RIFLES[this.rifle].cylinder) SPECIAL.fired(this.game);
  else if (semiAuto) { this.cycleTime = 0; this.eject(); }
  else this.spent = true;            // stays in the chamber until you pull the bolt
};

WeaponFX.prototype.puff = function (speed, size, alpha, life) {
  if (!FX_ON.smoke) return;
  const p = this.smoke[this.nextPuff];
  this.nextPuff = (this.nextPuff + 1) % this.smoke.length;
  this.viz.updateWorldMatrix(true, false);
  p.sprite.position.copy(this.viz.localToWorld(this.muzzle.clone()));
  p.vel.set(0, 0, -1).transformDirection(this.viz.matrixWorld).multiplyScalar(speed);
  p.vel.x += (Math.random() - 0.5) * 0.2;
  p.vel.y += 0.08 + Math.random() * 0.12;
  p.vel.z += (Math.random() - 0.5) * 0.2;
  p.age = 0;
  p.life = life + Math.random() * 0.6;
  p.size = size;
  p.alpha = alpha;
  p.sprite.visible = true;
};

WeaponFX.prototype.eject = function () {
  if (!FX_ON.casings) return;
  const c = this.casings[this.nextCasing];
  this.nextCasing = (this.nextCasing + 1) % this.casings.length;
  this.viz.updateWorldMatrix(true, false);
  c.pos.copy(this.viz.localToWorld(new THREE.Vector3(0.03, 0.045, -0.08)));
  c.vel.set(1.3 + Math.random() * 0.5, 1.2 + Math.random() * 0.5, 0.2).transformDirection(this.viz.matrixWorld).multiplyScalar(1.6);
  c.rot.setFromQuaternion(this.viz.getWorldQuaternion(new THREE.Quaternion()));
  c.spin = 12 + Math.random() * 10;
  c.life = CASING_LIFE;
  c.size = WEAPON_FX[this.rifle].casing;
  c.floor = this.game.floorY + 0.025;     // the floor you are standing on
  c.bounces = 0;
};

// the bolt has been pulled back far enough
WeaponFX.prototype.chamber = function () {
  this.emit('bolt');
  if (this.spent) { this.spent = false; this.eject(); }
};

// pulled or dropped out: the game shows the loose one instead
WeaponFX.prototype.magOut = function () {
  this.emit('magout');
  this.magTime = -1;
  const m = this.models[this.rifle];
  if (m && m.mag) m.mag.visible = false;
};

WeaponFX.prototype.inspect = function () { if (this.inspectTime < 0) this.inspectTime = 0; };

WeaponFX.prototype.cancelInspect = function () {
  this.inspectTime = -1;
  this.viz.rotation.set(0, 0, 0);
};

// model x is forward. Every action moves in its own way.
WeaponFX.prototype.moveAction = function (m, slide) {
  if (!m.bolt) return;
  const r = RIFLES[this.rifle], rest = m.bolt.userData.rest;
  if (r.bolt && !r.pump) {                        // turn the handle up first, then draw the bolt back
    m.bolt.rotation.x = -1.05 * Math.min(1, slide / 0.012);
    slide = Math.max(0, slide - 0.008) * 1.15;
  }
  if (m.linkA) slide = Math.min(slide, 0.036);
  m.bolt.position.x = rest.x - slide;
  if (m.handle) m.handle.position.x = m.handle.userData.rest.x - this.hand;
  if (m.linkA) {                                  // Luger: the two links fold upward at the knee
    const a = m.linkA.userData.rest, b = m.linkB.userData.rest, k = this.knee || (this.knee = { x: -0.033, y: 0.053 });
    const la = Math.hypot(k.x - a.x, k.y - a.y), lb = Math.hypot(k.x - b.x, k.y - b.y);
    const x = a.x - slide, d = Math.hypot(x - b.x, a.y - b.y), along = (la * la - lb * lb + d * d) / (2 * d);
    const up = Math.sqrt(Math.max(0, la * la - along * along)), ux = (b.x - x) / d, uy = (b.y - a.y) / d;
    const kx = x + ux * along - uy * -up, ky = a.y + uy * along + -ux * up;
    m.linkA.position.x = x;
    m.linkA.rotation.z = Math.atan2(ky - a.y, kx - x) - Math.atan2(k.y - a.y, k.x - a.x);
    m.linkB.rotation.z = Math.atan2(ky - b.y, kx - b.x) - Math.atan2(k.y - b.y, k.x - b.x);
  }
};

WeaponFX.prototype.tick = function (delta) {
  const dt = Math.min(delta, 50) / 1000;

  // inspect (recoil is in pose.js)
  let roll = 0, yaw = 0;
  if (this.inspectTime >= 0) {
    this.inspectTime += dt / 2.4;
    if (this.inspectTime >= 1) this.inspectTime = -1;
    else {
      const t = this.inspectTime;
      const ease = Math.min(1, Math.sin(Math.PI * t) * 1.6);
      roll = ease * Math.cos(t * Math.PI * 2) * 0.7;
      yaw = ease * 0.45;
    }
  }
  this.viz.rotation.set(0, yaw, roll);

  if (this.flashLeft > 0) {
    this.flashLeft -= dt;
    if (this.flashLeft <= 0) this.flash.visible = false;
  }

  // magazine and action
  const m = this.models[this.rifle];
  if (m) {
    let slide = this.pull;
    if (this.cycleTime >= 0) {
      const [seconds, travel] = WEAPON_FX[this.rifle].cycle;
      this.cycleTime += dt / seconds;
      if (this.cycleTime >= 1) this.cycleTime = -1;
      else slide = Math.max(slide, Math.sin(Math.pow(this.cycleTime, 0.7) * Math.PI) * travel);      // snaps back, then runs home
    }
    this.moveAction(m, slide);
  }

  // barrel heat
  this.heat.forEach((h, i) => {
    this.heat[i] = Math.max(0, h - WEAPON_FX[i].cool * dt);
    this.glow[i] += (this.heat[i] - this.glow[i]) * Math.min(1, dt * 2.5);
    const model = this.models[i];
    if (!model) return;
    const g = FX_ON.heat ? this.glow[i] : 0;
    model.barrel.forEach(mat => {
      mat.emissive.set('#6a0600').lerp(new THREE.Color('#ff5a10'), Math.max(0, Math.min(1, (g - 0.5) * 2)));
      mat.emissiveIntensity = Math.max(0, g - 0.2) * (mat.name === 'Barrel' ? 1.4 : 0.8);
    });
  });

  // a hot barrel keeps smoking for a moment
  if (this.lingering > 0) {
    this.lingering -= dt;
    this.puffWait -= dt;
    if (this.puffWait <= 0) {
      this.puffWait = 0.22;
      this.puff(0.03, 0.025, 0.2, 1.0);
    }
  }
  this.smoke.forEach(p => {
    if (!p.sprite.visible) return;
    p.age += dt;
    if (p.age >= p.life) { p.sprite.visible = false; return; }
    p.vel.multiplyScalar(Math.exp(-dt * 2.5));
    p.vel.y += 0.12 * dt;
    p.sprite.position.addScaledVector(p.vel, dt);
    const t = p.age / p.life;
    p.sprite.scale.setScalar(p.size + t * 0.28);
    p.sprite.material.opacity = p.alpha * (1 - t);
  });

  // casings fall, bounce, roll and disappear
  const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3();
  this.casings.forEach((c, i) => {
    if (c.life <= 0) return;
    c.life -= dt;
    c.vel.y -= 9.8 * dt;
    c.pos.addScaledVector(c.vel, dt);
    if (c.pos.y < c.floor) {
      c.pos.y = c.floor;
      if (c.vel.y < -0.6 && c.bounces < 2) { c.bounces++; SFX.touch(this.game, 1100, 0.25); this.emit('casing'); }
      c.vel.y = c.vel.y < -0.6 ? -c.vel.y * 0.35 : 0;
      c.vel.x *= 0.7;
      c.vel.z *= 0.7;
      c.spin *= 0.7;
      c.rot.x = 0;                    // lie flat
    }
    c.rot.y += c.spin * dt;
    if (c.pos.y > c.floor) c.rot.x += c.spin * dt;
    size.setScalar(c.life > 0 ? c.size : 0);
    mat4.compose(c.pos, q.setFromEuler(c.rot), size);
    this.casingMesh.setMatrixAt(i, mat4);
    this.casingMesh.instanceMatrix.needsUpdate = true;
  });
};
