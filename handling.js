// How your hands work the guns: finger curl, magazines, slides and bolts, and the chamber.
// These methods are mixed into the game component in index.html.

const TRAVEL = 0.06;           // how far a slide, bolt or charging handle comes back
const SEAT = 0.015;            // within this of fully home, the catch snaps over
const WELL = 0.1;              // how far a magazine slides between the mouth of the well and seated

const HANDLING = {
  handlingSetup: function () {
    this.analog = { off: { grip: 0, trigger: 0, thumb: 0 }, main: { grip: 0, trigger: 0, thumb: 0 } };
    this.finger = { off: [0, 0, 0], main: [0, 0, 0] };     // smoothed index, other fingers, thumb
    this.loose = [];               // magazines you have dropped
    this.holding = null;           // the magazine in your free hand
    this.boltBy = null;            // which button is holding the slide or bolt
    this.pull = 0;
    this.pullSpeed = 0;
    this.extracted = false;
    this.locked = false;           // slide held open on an empty magazine
    this.handGoal = null;

    const listen = (el, hand) => {
      ['grip', 'trigger'].forEach(name => {
        el.addEventListener(name + 'changed', e => { this.analog[hand][name] = e.detail.value; });
        // pinches and older browsers only report on and off
        el.addEventListener(name + 'down', () => { this.analog[hand][name] = Math.max(this.analog[hand][name], 0.6); });
        el.addEventListener(name + 'up', () => { this.analog[hand][name] = 0; });
      });
      ['thumbstick', 'xbutton', 'ybutton', 'abutton', 'bbutton', 'surface'].forEach(name => {
        el.addEventListener(name + 'touchstart', () => { this.analog[hand].thumb = 1; });
        el.addEventListener(name + 'touchend', () => { this.analog[hand].thumb = 0; });
      });
    };
    listen(this.leftEl, 'off');
    listen(this.rightEl, 'main');

    // the open ejection port: lit steel with the bolt face behind and the chamber mouth ahead, so nothing hides the round.
    // built 1 high and 1 long (x is the thickness), then sized to the cartridge
    const port = new THREE.Group();
    const part = (color, w, h, l, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color: color, roughness: 0.45, metalness: 0.15, emissive: color, emissiveIntensity: 0.18 }));
      m.position.set(0, y, z);
      port.add(m);
    };
    part('#80868e', 0.0008, 1, 1, 0, 0);                                                   // inside of the receiver
    [-1, 1].forEach(k => { part('#b4bac1', 0.0016, 0.08, 1.08, k * 0.54, 0); part('#b4bac1', 0.0016, 1.16, 0.04, 0, k * 0.52); });
    part('#d0d4d9', 0.0022, 0.74, 0.1, 0, 0.44);                                           // bolt face
    part('#5a6068', 0.0022, 0.74, 0.06, 0, -0.46);                                         // chamber mouth
    port.visible = false;
    document.getElementById('viz').object3D.add(port);
    this.chamberHole = port;
  },

  // ---------- magazines ----------
  capacity: function (i) {
    const part = magPart(this, i);
    return (part && part.rounds) || RIFLES[i].mag;
  },

  // after changing magazine size at the bench
  remag: function () {
    if (this.body) this.body.gun = -1;               // redo the spares in your pouches
    if (!this.gunOut || !this.magIn) return;
    this.ammo = this.capacity(this.save.rifle) + (this.chambered ? 1 : 0);
    this.status();
  },

  makeMag: function (rounds, gun) {
    const i = gun === undefined ? this.save.rifle : gun, mesh = magazineOf(this, i);
    if (!mesh) return null;
    if (SPECIAL.is(i)) return { mesh: mesh, gun: i, rounds: RIFLES[i].tube ? 1 : rounds, speed: new THREE.Vector3(), resting: false };
    const part = magPart(this, i);
    if (part) mesh.scale.y = part.stretch;
    ROUNDS.show(ROUNDS.add(mesh.children[0].children[0], i), rounds, this.capacity(i), part ? part.stretch : 1);
    ROUNDS.label(mesh.children[0].children[0], i, rounds, this.capacity(i), part ? part.stretch : 1);
    return { mesh: mesh, gun: i, rounds: rounds, speed: new THREE.Vector3(), resting: false };
  },

  wellPoint: function () {
    if (!this.gunOut) return new THREE.Vector3(0, -9999, 0);      // nothing to reach for
    return document.getElementById('magwell').object3D.getWorldPosition(new THREE.Vector3());
  },

  holdMag: function (mag, by, away) {
    const slot = document.getElementById('handmag').object3D;
    slot.visible = true;
    slot.add(mag.mesh);
    mag.mesh.position.copy(mag.grab || this.magBase(mag));
    mag.mesh.rotation.set(0, 0, 0);
    mag.last = null;
    mag.by = by;
    mag.armed = away;            // a magazine you just pulled out must leave the gun before it can go back
    this.holding = mag;
    if (away) SFX.touch(this, 420, 0.45); else SFX.touch(this, 320, 0.5);
  },

  // let go of the magazine in your hand: it falls
  dropMag: function (mag, speed) {
    this.el.object3D.attach(mag.mesh);
    mag.speed.copy(speed || new THREE.Vector3());
    mag.resting = false;
    this.loose.push(mag);
    while (this.loose.length > 12) this.el.object3D.remove(this.loose.shift().mesh);
  },

  clearLoose: function () {
    this.loose.forEach(m => this.el.object3D.remove(m.mesh));
    this.loose = [];
    if (this.holding) {
      if (this.myHands && this.myHands[1].group.parent === this.holding.mesh) this.freeHand();
      this.holding.mesh.parent.remove(this.holding.mesh);
      this.holding = null;
    }
  },

  takeOut: function () { return false; },      // magazines only ever leave by being drawn out, below

  // ---------- putting a magazine in, and drawing it out ----------
  // Nothing here moves by itself. The magazine is where your controller puts it; the well only stops it
  // going sideways or through the gun, and it is home when you have pushed it all the way.
  seatedMag: function () {
    const model = this.fx.models[this.fx.rifle];
    return model && model.mag;
  },

  wellAxis: function () { return new THREE.Vector3(0, -1, RIFLES[this.save.rifle].lean || 0).normalize(); },

  // the middle of the magazine when it is seated (gun space), and its height
  magSeat: function () {
    const part = magPart(this, this.save.rifle), key = this.save.rifle + '/' + (part ? part.stretch : 1), model = this.seatedMag();
    this.seats = this.seats || {};
    if (!this.seats[key]) {
      if (!model) return null;
      const was = model.position.clone();
      model.position.set(0, 0, 0);
      const box = GRIP.bounds(model, this.gun.object3D);
      model.position.copy(was);
      model.updateWorldMatrix(true, true);
      this.seats[key] = { c: box.getCenter(new THREE.Vector3()), h: box.max.y - box.min.y };
    }
    return this.seats[key];
  },

  // where the magazine goes in your hand: placed so the hand on it is exactly where your controller is
  magBase: function (mag) {
    const slot = document.getElementById('handmag').object3D;
    GRIP.hand = this.myHands[1].group;
    const hold = GRIP.magazine(mag, this.myHands[1].side, GRIP.bodyHeight(mag));
    const base = slot.position.clone().negate().applyQuaternion(slot.quaternion.clone().invert());
    return hold ? base.sub(hold.position) : base;
  },

  // how much of the magazine still shows below the gun when it is fully home
  exposed: function () {
    const seat = this.magSeat(), key = this.save.rifle + '/' + seat.h.toFixed(3);
    this.shows = this.shows || {};
    if (this.shows[key] === undefined) {
      const bottom = seat.c.y - seat.h / 2;
      let y = bottom;
      while (y < seat.c.y + seat.h / 2 && !GRIP.slice(this, +y.toFixed(3), +seat.c.z.toFixed(3), 0, 0.012)) y += 0.006;
      this.shows[key] = Math.max(0, y - bottom);
    }
    return this.shows[key];
  },

  // where your controller is holding the magazine, in the gun's space
  freePose: function (mag) {
    const slot = document.getElementById('handmag').object3D, gun = this.gun.object3D;
    slot.updateWorldMatrix(true, false);
    gun.updateWorldMatrix(true, false);
    const p = gun.worldToLocal(slot.localToWorld(mag.grab ? mag.grab.clone() : this.magBase(mag)));
    const q = gun.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(slot.getWorldQuaternion(new THREE.Quaternion()));
    return { p: p, q: q };
  },

  // how a magazine held like that compares with the well
  fit: function (pose) {
    const seat = this.magSeat(), a = this.wellAxis(), rel = pose.p.clone().sub(seat.c), along = rel.dot(a);
    // 'up' is the way the magazine goes in: on the pistols that is at the angle of the grip, not straight up
    const up = a.clone().negate().applyQuaternion(pose.q), fore = new THREE.Vector3(0, 0, -1).applyQuaternion(pose.q);
    // the same for the end that goes in first
    const top = rel.clone().addScaledVector(up, seat.h / 2).addScaledVector(a, seat.h / 2), depth = top.dot(a);
    return { along: along, aside: rel.addScaledVector(a, -along).length(), depth: depth, off: top.addScaledVector(a, -depth).length(),
      tilt: up.angleTo(a.clone().negate()), yaw: Math.abs(Math.atan2(fore.x, -fore.z)) };
  },

  startSlide: function (by) {
    const model = this.seatedMag(), seat = this.magSeat();
    if (!model || !seat) return false;
    const mag = this.makeMag(this.ammo - (this.chambered ? 1 : 0));
    if (!mag) return false;
    // your grip is remembered where the magazine is, so taking hold moves nothing
    const slot = document.getElementById('handmag').object3D, gun = this.gun.object3D;
    slot.updateWorldMatrix(true, false);
    mag.grab = slot.worldToLocal(gun.localToWorld(seat.c.clone())).clampLength(0, 0.14);
    mag.by = by;
    gun.add(mag.mesh);
    mag.mesh.position.copy(seat.c);
    mag.mesh.quaternion.set(0, 0, 0, 1);
    model.visible = false;
    this.slide = { by: by, gun: this.save.rifle, mag: mag, d: 0, off: this.fit(this.freePose(mag)).along, rounds: mag.rounds, step: 0, jam: false };
    this.pulse('off', 0.3, 20);
    return true;
  },

  enterSlide: function () {          // the end of the magazine in your hand is inside the mouth of the well
    const mag = this.holding, d = WELL - 0.008;
    mag.grab = this.magBase(mag);          // fixed for as long as it is in the well
    this.holding = null;
    this.gun.object3D.attach(mag.mesh);
    this.slide = { by: mag.by, gun: this.save.rifle, mag: mag, d: d, off: this.fit(this.freePose(mag)).along - d, rounds: mag.rounds, step: d, jam: false };
    this.gunSound('up', 0.3, 300);
    this.pulse('off', 0.35, 25);
    this.pulse('main', 0.2, 20);
  },

  // take the sliding magazine off the gun again; your hand leaves it first
  clearSlide: function () {
    const s = this.slide;
    this.slide = null;
    if (this.myHands && this.myHands[1].group.parent === s.mag.mesh) this.freeHand();
    if (s.mag.mesh.parent) s.mag.mesh.parent.remove(s.mag.mesh);
  },

  slideTick: function () {
    const s = this.slide;
    if (!s) return;
    const model = this.seatedMag();
    if (!this.gunOut || s.gun !== this.save.rifle || !model) { this.endSlide(); return; }
    const seat = this.magSeat(), pose = this.freePose(s.mag), at = this.fit(pose);
    const aligned = at.tilt < 0.75 && at.yaw < 1.05 && at.aside < 0.115;
    let d = THREE.MathUtils.clamp(at.along - s.off, 0, WELL + 0.02);
    const was = s.d;
    if (Math.abs(d - was) < 0.0025 && d > SEAT) d = was;        // hand tremor does not move it
    if (!aligned && d < was) {                 // crooked: it binds and will not go further in
      d = was;
      if (!s.jam) { s.jam = true; SFX.touch(this, 180, 0.35); this.pulse('off', 0.5, 25); }
    } else if (aligned && s.jam) {             // straight again: carry on from where it stopped, without a jump
      s.jam = false;
      s.off = at.along - was;
      d = was;
    }
    s.d = d;
    // held by the well once it is in; free in your hand at the mouth
    const held = THREE.MathUtils.clamp((WELL - d) / 0.03, 0, 1);
    s.mag.mesh.position.copy(pose.p).lerp(seat.c.clone().addScaledVector(this.wellAxis(), d), held);
    s.mag.mesh.quaternion.copy(pose.q).slerp(new THREE.Quaternion(), held);
    model.visible = false;
    if (Math.abs(d - s.step) > 0.018) {       // it drags a little as it moves
      s.step = d;
      SFX.touch(this, 260, 0.15);
      this.pulse('off', 0.18, 12);
    }
    if (this.magIn && d > SEAT + 0.008) {            // past the catch: it no longer feeds the gun
      this.magIn = false;
      this.ammo = this.chambered ? 1 : 0;
      this.gunSound('out', 0.7, 420);
      this.pulse('off', 0.55, 45);
      this.pulse('main', 0.3, 30);
      this.status();
    }
    if (!this.magIn && was > SEAT && d <= SEAT) {     // pushed home, and the catch snaps over
      const rounds = s.rounds;
      this.clearSlide();
      model.position.set(0, 0, 0);
      model.visible = true;
      this.magIn = true;
      this.ammo = rounds + (this.chambered ? 1 : 0);
      this.fx.emit('magin');
      this.gunSound('in', 0.85, 500);
      this.pulse('off', 1.0, 70);
      this.pulse('main', 0.75, 60);
      setTimeout(() => this.pulse('off', 0.6, 35), 130);      // a second tap: it is locked in
      this.status();
      return;
    }
    if (d >= WELL + 0.015) {                  // right out: it is free in your hand
      this.slide = null;
      this.fx.magOut();
      const mag = s.mag;
      this.holdMag(mag, s.by, true);
      delete mag.grab;                        // free again: it settles into your hand
      mag.armed = true;                       // you can push it straight back in
      mag.last = null;
      this.pulse('off', 0.35, 30);
    }
  },

  // you let go part way: if the catch still holds it stays in, otherwise it falls from where it is
  endSlide: function () {
    const s = this.slide, was = this.fx.models[s.gun];
    if (this.magIn && s.gun === this.save.rifle) {           // never left the catch
      this.clearSlide();
      if (was && was.mag) { was.mag.position.set(0, 0, 0); was.mag.visible = true; }
      return;
    }
    this.slide = null;
    if (this.myHands && this.myHands[1].group.parent === s.mag.mesh) this.freeHand();
    if (s.gun === this.save.rifle) this.fx.magOut();
    this.dropMag(s.mag, this.handSpeed);
  },

  eject: function () {                   // release button: the magazine drops out
    if (this.slide) { this.endSlide(); return; }
    if (RIFLES[this.save.rifle].tube) return;
    if (RIFLES[this.save.rifle].cylinder) { SPECIAL.openCylinder(this); return; }
    if (this.spectating || !this.gunOut || !this.magIn) return;
    const mag = this.makeMag(this.ammo - (this.chambered ? 1 : 0));
    this.magIn = false;
    this.ammo = this.chambered ? 1 : 0;
    this.fx.magOut();
    if (mag) {
      const well = document.getElementById('magwell').object3D;
      this.el.object3D.add(mag.mesh);
      well.getWorldPosition(mag.mesh.position);
      well.getWorldQuaternion(mag.mesh.quaternion);
      mag.mesh.position.y -= 0.07;
      this.dropMag(mag, new THREE.Vector3(0, -0.6, 0));
    }
    this.gunSound('out', 0.6, 300);
    this.status();
  },

  // ---------- what the free hand can take hold of ----------
  looseNear: function () {
    const at = this.handPos();
    return this.loose.find(m => HITBOX.mag(m, at) < 0.05);
  },

  pouchNear: function () {
    const hip = this.el.camera.getWorldPosition(new THREE.Vector3());
    hip.y = Math.max(hip.y - 0.7, this.floorY + 0.15);   // still reachable crouched or prone
    return FPBODY.near(this, this.body.mags, 0.28) || this.handPos().distanceTo(hip) < 0.32 * FPBODY.pouchScale(this);
  },

  boltPoint: function () {
    if (!this.gunOut) return new THREE.Vector3(0, -9999, 0);
    const p = new THREE.Vector3().fromArray(this.knob);
    p.z += this.pull;
    return this.gun.object3D.localToWorld(p);
  },

  // width and depth of the magazine that fits this gun
  magSize: function () {
    const i = this.save.rifle, cache = this.magSizes || (this.magSizes = {});
    if (!cache[i]) {
      const mag = magazineOf(this, i);
      if (!mag) return [0.04, 0.07];
      cache[i] = [mag.userData.size[0], mag.userData.size[2]];
    }
    return cache[i];
  },

  // how far your free hand is from the outside of the magazine in the gun
  magReach: function () {
    if (!this.gunOut || !this.magIn || SPECIAL.is(this.save.rifle)) return Infinity;
    const seat = this.magSeat();
    if (!seat) return Infinity;
    const p = this.gun.object3D.worldToLocal(this.handPos()).sub(seat.c);
    const size = this.magSize();
    return Math.hypot(Math.max(0, Math.abs(p.x) - size[0] / 2), Math.max(0, Math.abs(p.y) - seat.h / 2), Math.max(0, Math.abs(p.z) - size[1] / 2));
  },

  // magazines and the action; `by` is 'trigger' or 'grip'
  act: function (by) {
    if (this.holding || this.slide || this.boltBy || this.twoHand || this.bipodBy) return false;
    const hand = this.handPos();
    const loose = this.looseNear();
    if (loose) {
      delete loose.grab;
      this.loose.splice(this.loose.indexOf(loose), 1);
      this.holdMag(loose, by, true);
      return true;
    }
    const toWell = this.magIn && !SPECIAL.is(this.save.rifle) ? Math.min(hand.distanceTo(this.wellPoint()), this.magReach()) : Infinity;
    const toBolt = SPECIAL.is(this.save.rifle) ? Infinity : hand.distanceTo(this.boltPoint());
    // only the trigger can pull out the magazine, and only with your hand right on it
    // the trigger takes the magazine; on a long gun the grip button does too, with your hand right on it
    const onMag = (by === 'trigger' ? toWell < 0.12 : !RIFLES[this.save.rifle].pistol && toWell < 0.055) && toWell < toBolt;
    if (!onMag && toBolt < 0.14) { this.grabBolt(by); return true; }
    if (onMag) return this.startSlide(by);
    if (this.pouchNear()) {
      // spares for the gun in your hand; with empty hands, for your primary
      const i = this.gunOut ? this.save.rifle : this.loadout.primary === null ? this.loadout.sidearm : this.loadout.primary;
      const mag = i === null ? null : this.makeMag(this.capacity(i), i);
      if (mag) this.holdMag(mag, by, true);
      return !!mag;
    }
    return false;
  },

  grabBolt: function (by) {
    this.boltBy = by;
    this.pullStart = this.gun.object3D.worldToLocal(this.handPos()).z - this.pull;
    this.pullSpeed = 0;
    const r = RIFLES[this.save.rifle];
    if (r.bolt) this.gunSound('up', 0.55, 520);      // the handle lifts first
    else SFX.touch(this, 520, 0.4);
    this.setHand(this.gun.object3D, new THREE.Vector3(), new THREE.Quaternion());      // handTick puts it on the handle
    this.handBlend = 0.08;
  },

  // where the grabbed handle really is right now (gun coords): it rides the moving part of the model, lift and all
  handleAt: function () {
    const k = new THREE.Vector3().fromArray(this.knob), m = this.fx.models[this.fx.rifle];
    const part = m && (m.handle || m.linkB || m.bolt);          // M4 charging handle, Luger toggle, everyone else's bolt or slide
    if (!part || !part.userData.rest) { k.z += this.pull; return k; }
    const viz = this.fx.viz, gun = this.gun.object3D;
    part.updateWorldMatrix(true, false);
    viz.updateWorldMatrix(true, false);
    gun.updateWorldMatrix(true, false);
    const on = part.parent.worldToLocal(viz.localToWorld(k)).sub(part.userData.rest);      // the grabbed spot, as part of the part
    return gun.worldToLocal(part.localToWorld(on));
  },

  // trigger on the free hand: light, then magazines and the action
  offTrigger: function () {
    if (this.replay) { this.camSkip(); return; }
    if (this.spectating && !this.menuOpen) { this.ffaNext(1); return; }
    if (this.menuOpen) { if (!this.gunOut) { this.swapHands(); this.mainDown(); } return; }      // either hand can point when both are empty
    if (this.press('off')) return;
    if (this.mainHandAction('off')) return;
    if (this.held.off || this.carried || this.tool || this.carry) return;
    if (BIPOD.grab(this, 'trigger')) return;
    if (THERMAL.touched(this)) { THERMAL.cycle(this); return; }      // the mode button on the thermal sight
    const side = ATTACH.on(this, 'side');
    if (side && this.gunOut) {
      const at = this.gun.object3D.localToWorld(new THREE.Vector3().fromArray(ATTACH.mount(this.save.rifle, 'side')));
      // while your hand is on the forend it works the light like a pressure switch
      if (this.twoHand || this.handPos().distanceTo(at) < 0.09) { ATTACH.toggle(this); return; }
    }
    if (this.act('trigger') || this.gunOut || this.held.main) return;
    this.swapHands();              // nothing there to grab: point and press with this hand
    this.fire();
  },

  offTriggerUp: function () {
    if (this.held.off) return;
    this.release('trigger');
  },

  release: function (by) {
    if (this.holding && this.holding.by === by) {
      const mag = this.holding;
      this.holding = null;
      this.dropMag(mag, this.handSpeed);
    }
    if (this.slide && this.slide.by === by) this.endSlide();
    if (this.boltBy === by) this.releaseBolt();
    if (this.bipodBy === by) BIPOD.letGo(this);
  },

  releaseBolt: function () {
    this.boltBy = null;
    this.locked = false;            // letting go of a locked slide sends it home
    SFX.touch(this, 480, 0.35);
    if (this.myHands && !this.twoHand) this.freeHand();
  },

  letGo: function () {                  // grip released (also used to reset everything)
    this.release('grip');
    this.twoHand = false;
    if (this.myHands && !this.boltBy) this.freeHand();
  },

  resetHands: function () {
    this.clearLoose();
    if (this.slide) { const m = this.seatedMag(); if (m) { m.position.set(0, 0, 0); m.visible = this.magIn; } this.clearSlide(); }
    this.boltBy = null;
    this.twoHand = false;
    this.autoHeld = false;
    this.letGo();
  },

  // ---------- the slide, bolt or charging handle ----------
  openAction: function () {             // it has come right back: whatever is in the chamber comes out
    this.extracted = true;
    if (this.chambered) {
      this.chambered = false;
      this.ammo--;
      this.fx.eject();
    } else if (this.fx.spent) this.fx.chamber();
    this.fx.spent = false;
    this.gunSound('back', 0.65, 750);
    NADE.buzz(this, 'off', 0.4, 30);
    this.status();
  },

  closeAction: function (speed) {
    this.extracted = false;
    if (!this.chambered && this.magIn && this.ammo > 0) this.chambered = true;    // strips the next round
    this.fx.emit('bolt');
    this.gunSound('home', Math.min(0.85, 0.4 + speed * 0.5), 900);      // eased home is quieter
    // the gun jolts as hard as the parts slam home
    this.bump = Math.min(0.012, 0.003 + speed * 0.006);
    this.status();
  },

  reloadTick: function (delta) {
    const dt = Math.min(delta, 50) / 1000, r = RIFLES[this.save.rifle];
    const hand = this.handPos();
    this.handSpeed = this.handSpeed || new THREE.Vector3();
    if (this.lastHand && dt > 0) {
      const v = hand.clone().sub(this.lastHand).divideScalar(dt);
      if (v.length() < 6) this.handSpeed.lerp(v, 0.4);          // ignore teleports
    }
    this.lastHand = hand;

    const before = this.pull;
    if (this.boltBy) {
      // follows your hand at your speed; a touch of smoothing hides controller jitter
      const want = THREE.MathUtils.clamp(this.gun.object3D.worldToLocal(hand.clone()).z - this.pullStart, 0, TRAVEL + 0.005);
      this.pull = want;
    } else if (r.pump && this.twoHand && SPECIAL.pumping(this, hand)) {
      this.pullSpeed = 0;
    } else if (this.locked) {
      this.pull = Math.min(TRAVEL, this.pull + dt * 2);
      this.pullSpeed = 0;
    } else if (this.pull > 0) {
      this.pullSpeed += (r.bolt ? 5 : 28) * dt;                 // recoil spring; a bolt is eased home
      this.pull = Math.max(0, this.pull - this.pullSpeed * dt);
    }
    if (this.pull >= TRAVEL - 0.008 && !this.extracted) this.openAction();
    if (this.extracted && this.pull <= 0.006) this.closeAction(dt > 0 ? Math.max(0, before - this.pull) / dt : 0);

    const bolt = document.getElementById('bolt').object3D;
    bolt.position.set(this.knob[0], this.knob[1], this.knob[2] + this.pull);
    this.fx.pull = r.pistol ? this.pull * 0.7 : this.pull;      // pistol slides travel less than your hand
    // a charging handle only comes back with your hand, never by itself
    this.fx.hand = this.boltBy ? this.pull : Math.max(0, this.fx.hand - dt * 0.9);

    // the chamber shows exactly what the game thinks is in it
    const open = this.pull > 0.012 && !!r.chamber;
    const [len, radius] = CARTRIDGE[this.save.rifle];
    this.chamberHole.visible = open && this.gunOut;
    this.round.visible = open && this.chambered && this.gunOut;
    if (open) {
      this.chamberHole.position.fromArray(r.chamber);
      this.chamberHole.position[r.openTop ? 'y' : 'x'] += 0.0006;
      this.chamberHole.rotation.z = r.openTop ? Math.PI / 2 : 0;
      this.chamberHole.scale.set(1, radius * 2.5, len * 1.15);
      this.round.position.fromArray(r.chamber);
      this.round.position[r.openTop ? 'y' : 'x'] += radius * 0.7;      // you look into the Luger from above
    }

    // the gun moves a little with your pull, and jolts when the action closes
    this.bump = (this.bump || 0) * Math.exp(-dt * 16);
    this.viz = this.viz || document.getElementById('viz').object3D;
    this.viz.position.z = this.pull * 0.12 - this.bump;

    // your other controller holds a magazine the way your gun hand holds the gun, so the two line up naturally
    const slot = document.getElementById('handmag').object3D;
    slot.quaternion.copy(this.leftEl.object3D.quaternion).invert().multiply(this.offAim
      ? this.offAim.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(this.save.gunAngle)))
      : this.leftEl.object3D.quaternion.clone().multiply(OLD_ANGLE));

    const mag = this.holding;
    if (mag) mag.mesh.quaternion.identity();
    if (mag && this.gunOut) {
      const far = hand.distanceTo(this.wellPoint());
      if (far > 0.17) mag.armed = true;
      mag.mesh.position.lerp(mag.grab || this.magBase(mag), Math.min(1, dt * 15));
      if (mag.armed && !this.magIn && !this.slide && !SPECIAL.is(this.save.rifle) && far < 0.3 && this.magSeat()) {
        const pose = this.freePose(mag), at = this.fit(pose);
        const straight = at.tilt < 0.65 && at.yaw < 1.0 && at.off < 0.055, inside = at.depth < WELL - 0.006 && at.depth > -0.06;
        if (mag.gun !== this.save.rifle) { if (!mag.told && inside && at.off < 0.06) { mag.told = true; this.pulse('off', 0.3, 40); } }
        else if (straight && inside && mag.last !== null && mag.last >= WELL - 0.006) this.enterSlide();
        // close to the mouth, the magazine turns part of the way to line itself up. It is never moved for you
        const help = mag.gun === this.save.rifle ? 0.65 * THREE.MathUtils.clamp((0.14 - at.off) / 0.09, 0, 1) : 0;
        if (help > 0) {
          const inHand = slot.getWorldQuaternion(new THREE.Quaternion()), onGun = this.gun.object3D.getWorldQuaternion(new THREE.Quaternion());
          mag.mesh.quaternion.copy(inHand.clone().invert().multiply(inHand.clone().slerp(onGun, help)));
        }
        mag.last = at.off < 0.085 ? at.depth : null;
        // crooked or the wrong magazine: it stops against the mouth of the well instead of passing into the gun
        if (this.holding && inside && at.off < 0.06 && !(straight && mag.gun === this.save.rifle)) {
          const stop = pose.p.addScaledVector(this.wellAxis(), Math.min(WELL - 0.006 - at.depth, 0.07));
          slot.updateWorldMatrix(true, false);
          mag.mesh.position.copy(slot.worldToLocal(this.gun.object3D.localToWorld(stop)));
          mag.last = WELL;
          if (!mag.bumped) { mag.bumped = true; SFX.touch(this, 220, 0.35); this.pulse('off', 0.45, 20); }
        } else mag.bumped = false;
      }
    }
    this.slideTick();
    SPECIAL.tick(this, dt);

    this.loose.forEach(m => {
      if (m.resting) return;
      m.speed.y -= 9.8 * dt;
      const p = m.mesh.position, step = m.speed.clone().multiplyScalar(dt), far = step.length();
      if (far > 1e-5 && this.wallRay(p, step.clone().divideScalar(far), far + 0.03) < far + 0.03) {     // it hits something: drop straight down
        m.speed.x = m.speed.z = 0;
        step.x = step.z = 0;
      }
      p.add(step);
      const ground = this.woods && this.inArena ? WOODS.floor(p.x, p.z, p.y - 0.4) : this.floorY;       // floors, decks and tables count
      const floor = ground + m.mesh.userData.size[0] / 2;
      if (m.mesh.position.y <= floor) {
        m.mesh.position.y = floor;
        m.resting = true;
        const yaw = new THREE.Euler().setFromQuaternion(m.mesh.quaternion, 'YXZ').y;
        m.mesh.rotation.set(0, yaw, Math.PI / 2, 'YXZ');       // lies flat
        SFX.touch(this, 900, 0.3);
      }
    });
  },

  // ---------- where your free hand is drawn ----------
  setHand: function (parent, position, quaternion) {
    const group = this.myHands[1].group;
    if (group.parent !== parent) {
      parent.attach(group);                 // stays where it is, then glides over
      group.scale.set(1, 1, 1);
      this.handBlend = 0.09;
    }
    this.handGoal = { position: position, quaternion: quaternion };
  },

  // the left hand cups the underside of the rifle, well below the scope
  holdForend: function () {
    const r = RIFLES[this.save.rifle];
    const at = new THREE.Vector3().fromArray(r.support || [0.003, -0.03, -0.3]);
    let turn = r.supportRot || [0.45, -0.65, Math.PI];      // wrist low and back, palm under the forend
    if (!r.pistol && VERTICAL_GRIPS.includes((ATTACH.on(this, 'grip') || {}).id)) {      // hold the foregrip instead
      const mount = ATTACH.mount(this.save.rifle, 'grip');
      at.set(-0.032, mount[1] - 0.05, mount[2] + 0.015);
      turn = [0, -0.25, 1.57];
    }
    const m = this.mirror();
    at.x *= m;
    at.z -= gripTweak(this.save, this.save.rifle).support * (r.pistol ? 0.006 : 0.025);      // your support hand further out or closer in
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1] * m, turn[2] * m, 'YXZ'));
    const fore = !r.pistol && !VERTICAL_GRIPS.includes((ATTACH.on(this, 'grip') || {}).id) && GRIP.forend(this, at.z);
    if (fore) {                       // lower the hand until the whole palm is outside the real forend
      const palm = [[0, -0.014, 0.02], [0, -0.012, -0.01], [0, -0.012, -0.035], [0.025, -0.012, -0.02], [-0.025, -0.012, -0.02]].map(v => new THREE.Vector3(...v));
      for (let i = 0; i < 20 && palm.some(v => GRIP.distance(v.clone().applyQuaternion(q).add(at).applyMatrix4(fore.to), fore) < 0.002); i++) at.y -= 0.003;
    }
    this.foreZ = at.z;
    this.setHand(this.gun.object3D, at, q);
    this.fx.cancelInspect();
  },

  freeHand: function () {
    this.setHand(this.leftEl.object3D, new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.7, 0, 0)));
  },

  handTick: function (delta) {
    const dt = Math.min(delta, 50) / 1000;
    const m = this.mirror(), r = RIFLES[this.save.rifle];
    const group = this.myHands[1].group;
    if (this.boltBy && this.gunOut) {             // your hand stays on the bolt, slide or charging handle
      const at = this.handleAt();
      if (r.rack) {
        at.x += r.rack[0] * m; at.y += r.rack[1]; at.z += r.rack[2];
        this.handGoal = { position: at, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -1.57 * m, 0)) };
      } else {                                    // a side handle: palm against it, first two fingers hooked round the knob
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2));
        const hook = new THREE.Vector3(-this.myHands[1].side * 0.02, -0.024, -0.036).applyQuaternion(q);
        this.handGoal = { position: at.sub(hook), quaternion: q };
      }
    }
    // a magazine: your hand stays on the outside of it, carrying it, pushing it home or drawing it out
    const mag = this.holding || (this.slide && this.slide.mag);
    if (mag && !this.boltBy) {
      // on the body of the magazine; while it goes into the gun your hand stays below the mouth of the well
      let want = GRIP.bodyHeight(mag);
      if (this.slide) {
        const high = mag.mesh.userData.size[1] * mag.mesh.scale.y;
        want = THREE.MathUtils.clamp(this.exposed() + this.slide.d - 0.04 - high / 2, -high / 2 - 0.018, want);
      }
      if (group.parent !== mag.mesh || this.magY === undefined) this.magY = want;
      else this.magY += (want - this.magY) * Math.min(1, dt * 18);
      GRIP.hand = group;
      const hold = GRIP.magazine(mag, this.myHands[1].side, this.magY);
      if (hold) {
        hold.position.y /= mag.mesh.scale.y;
        this.setHand(mag.mesh, hold.position, hold.quaternion);
        group.scale.set(1 / mag.mesh.scale.y, 1, 1);         // (the hand is turned on its side on the magazine)
      }
    } else if (group.parent && group.parent.userData.size) this.freeHand();
    const goal = this.handGoal;
    if (goal) {
      const left = this.handBlend || 0, k = left > dt ? dt / left : 1;       // exactly on it once the glide is over
      this.handBlend = left - dt;
      group.position.lerp(goal.position, k);
      group.quaternion.slerp(goal.quaternion, k);
      if (group.parent === this.leftEl.object3D && group.position.length() < 0.004) {
        group.position.copy(goal.position);
        group.quaternion.copy(goal.quaternion);
        this.handGoal = null;
      }
    }
    this.fingerTick(dt);
  },

  // fingers bend as far and as fast as you squeeze
  fingerTick: function (dt) {
    const ease = 1 - Math.exp(-dt * 25);
    ['main', 'off'].forEach((side, n) => {
      const a = this.analog[side], f = this.finger[side], hand = this.myHands[n];
      [a.trigger, a.grip, a.thumb].forEach((want, i) => { f[i] += (want - f[i]) * ease; });
      const [index, grip, thumb] = f;
      let one, rest, top = thumb * 0.8;
      const shaped = this.wrapFor(side, n);         // fitted to the shape of what is in this hand
      if (this.held && this.held[side]) { one = rest = 0.65 + 0.4 * grip; }            // round a grenade
      else if (side === 'main' && this.mainOn) {                                      // on this gun's grip
        const fit = GRIPS[this.save.rifle];
        one = fit.trigger + 0.9 * index;
        rest = fit.wrap + 0.2 * grip + gripTweak(this.save, this.save.rifle).wrap * 0.08;
      }
      else if (side === 'off' && (this.holding || this.slide || this.tool || this.carried || this.bipodBy)) { rest = 0.75 + 0.35 * Math.max(grip, index); one = rest; }
      else if (side === 'off' && this.boltBy) {
        rest = RIFLES[this.save.rifle].rack ? 0.55 + 0.7 * Math.max(grip, index) : 1.25;
        one = rest;
        top = 0.6;
      }
      else if (side === 'off' && this.twoHand) {
        rest = GRIPS[this.save.rifle].support + 0.3 * grip + gripTweak(this.save, this.save.rifle).wrap * 0.08;
        one = rest + 0.25 * index;
        top = 0;
      }
      else { one = 0.12 + Math.max(1.2 * index, 0.25 * grip); rest = 0.15 + 1.25 * grip; }
      // with hand tracking, each finger does what your own finger is doing (round a gun only the trigger finger is free)
      const real = this.save.handTracking && this.realCurl && this.realCurl[side];
      const wrapped = (side === 'main' && this.mainOn) || (side === 'off' && (this.twoHand || this.boltBy || this.holding || this.slide || this.tool || this.carried || this.bipodBy)) || (this.held && this.held[side]);
      hand.curl(0, real && !(this.held && this.held[side]) ? real[0] : one);
      [1, 2, 3].forEach(i => hand.curl(i, real && !wrapped ? real[i] : rest));
      hand.thumb(real && !wrapped ? real[4] : top);
      const along = side === 'main' ? this.mainOn && !this.held.main : this.twoHand && RIFLES[this.save.rifle].pistol;
      hand.lean(along ? 0.08 : 0.6);          // on a pistol grip the thumb lies along the frame, clear of the sights
      if (shaped) {
        const now = this.shown = this.shown || {}, loose = 0.06 * (1 - Math.max(grip, this.analog[side].trigger));   // opens a touch when you squeeze less
        Object.keys(shaped.fingers).forEach(i => {
          const key = side + i, want = shaped.fingers[i].map(a => Math.max(0, a - loose));
          now[key] = (now[key] || want).map((a, k) => a + (want[k] - a) * ease);
          hand.joints(+i, now[key]);
        });
        if (shaped.thumb) { hand.thumb(shaped.thumb.bend); hand.lean(shaped.thumb.lean); }
      } else [0, 1, 2, 3].forEach(i => { if (this.shown) delete this.shown[side + i]; });
    });
  },

  // what is in this hand, and the finger angles that wrap it. Worked out once for each new hold.
  wrapFor: function (side, n) {
    const hand = this.myHands[n], data = hand.data && hand.data(), group = hand.group;
    if (!data || (this.save.handTracking && this.realCurl && this.realCurl[side])) return null;
    let key = null, shape = null, list = [0, 1, 2, 3], thumb = true, M = null;
    const held = this.held && this.held[side], gear = this.gearHeld && this.gearHeld.hand === side && this.gearHeld.mesh;
    const stim = this.body && this.body.held && this.body.heldBy === side && this.body.held;
    const rest = () => { const g = this.handGoal && n === 1 ? this.handGoal : group; return new THREE.Matrix4().compose(g.position, g.quaternion, new THREE.Vector3(1, 1, 1)); };
    const object = held ? held.mesh : gear || stim;
    if (object) {
      key = 'object/' + object.uuid; M = rest;
      shape = () => {
        if (!held) return GRIP.object(object);
        // a grenade is its body, not its ring and lever
        const round = held.type === 'frag' ? 0.033 : 0.025, p = object.position;
        return { to: new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z), h: new THREE.Vector3(round, held.type === 'frag' ? round : 0.05, round), r: round };
      };
    }
    else if (side === 'main' && this.mainOn && this.gunOut) {
      key = 'grip/' + this.save.rifle + '/' + group.position.toArray().map(v => v.toFixed(3));
      shape = () => GRIP.pistolGrip(this); list = [1, 2, 3]; thumb = false;      // trigger finger and thumb keep their own places
      M = rest;
    } else if (side === 'off' && (this.holding || this.slide) && !this.boltBy) {
      const mag = this.holding || this.slide.mag, size = mag.mesh.userData.size, tall = mag.mesh.scale.y;
      const y = Math.round((this.magY || 0) * 100) / 100;
      key = 'mag/' + mag.gun + '/' + size[1] * tall + '/' + y;
      const hold = () => GRIP.magazine(mag, hand.side, y);
      M = () => { const a = hold(); return new THREE.Matrix4().compose(a.position, a.quaternion, new THREE.Vector3(1, 1, 1)); };
      shape = () => { const a = hold(); return a && a.shape; };
    } else if (side === 'off' && this.twoHand && this.handGoal && !RIFLES[this.save.rifle].pistol && !VERTICAL_GRIPS.includes((ATTACH.on(this, 'grip') || {}).id)) {
      const z = RIFLES[this.save.rifle].pump ? this.foreZ : this.handGoal.position.z;
      key = 'fore/' + this.save.rifle + '/' + z.toFixed(3);
      shape = () => GRIP.forend(this, z); thumb = false; M = rest;
    }
    if (!key) return null;
    key += '/' + hand.side;
    this.wraps = this.wraps || {};
    if (this.wraps[key] === undefined) {
      const s = shape();
      if (!s) return null;                          // the model is still loading
      const m = M(), at = { head: data.head, side: data.side };
      this.wraps[key] = { fingers: GRIP.wrap(at, m, s, list), thumb: thumb ? GRIP.thumbWrap(at, m, s) : null };
    }
    return this.wraps[key];
  },

  // ammunition shows on the magazine itself (ammo.js); this only keeps the gun's parts in step
  status: function () {
    document.getElementById('gunmag').object3D.visible = this.gunOut && this.magIn && !RIFLES[this.save.rifle].furniture;
    this.wrist();
  }
};
