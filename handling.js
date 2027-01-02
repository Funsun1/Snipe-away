// How your hands work the guns: finger curl, magazines, slides and bolts, and the chamber.
// These methods are mixed into the game component in index.html.

const TRAVEL = 0.06;           // how far a slide, bolt or charging handle comes back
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

    // what you see inside the ejection port while the action is open
    const dark = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#050505' }));
    dark.visible = false;
    document.getElementById('viz').object3D.add(dark);
    this.chamberHole = dark;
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
    mag.mesh.position.set(0, -0.01, 0);
    mag.mesh.rotation.set(0, 0, 0);
    mag.by = by;
    mag.armed = away;            // a magazine you just pulled out must leave the gun before it can go back
    this.holding = mag;
    if (away) SFX.click(this, 420, 0.3); else this.gunSound('out', 0.6, 420);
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
      this.holding.mesh.parent.remove(this.holding.mesh);
      this.holding = null;
    }
  },

  takeOut: function (by) {               // pull the magazine out of the gun by hand
    const mag = this.makeMag(this.ammo - (this.chambered ? 1 : 0));
    if (!mag) return false;
    this.magIn = false;
    this.ammo = this.chambered ? 1 : 0;
    this.fx.magOut();
    this.holdMag(mag, by, false);
    this.status();
    return true;
  },

  // ---------- a magazine part way in or out follows your hand along the well ----------
  seatedMag: function () {
    const model = this.fx.models[this.fx.rifle];
    return model && model.mag;
  },

  wellAxis: function () { return new THREE.Vector3(0, -1, RIFLES[this.save.rifle].lean || 0).normalize(); },

  // where your free hand is compared with the well: how far down it, and how far off to the side
  alongWell: function () {
    const p = this.gun.object3D.worldToLocal(this.handPos()).sub(document.getElementById('magwell').object3D.position);
    const down = p.dot(this.wellAxis());
    return { down: down, aside: p.addScaledVector(this.wellAxis(), -down).length() };
  },

  startSlide: function (by) {
    if (!this.seatedMag()) return false;
    this.slide = { by: by, gun: this.save.rifle, d: 0, off: this.alongWell().down, rounds: this.ammo - (this.chambered ? 1 : 0), step: 0 };
    this.pulse('off', 0.3, 20);
    return true;
  },

  enterSlide: function (down) {          // the magazine in your hand meets the mouth of the well
    const mag = this.holding;
    this.holding = null;
    mag.mesh.parent.remove(mag.mesh);
    this.slide = { by: mag.by, gun: this.save.rifle, d: WELL, off: down - WELL, rounds: mag.rounds, step: WELL };
    this.gunSound('up', 0.3, 300);
    this.pulse('off', 0.35, 25);
    this.pulse('main', 0.2, 20);
  },

  slideTick: function () {
    const s = this.slide;
    if (!s) return;
    const model = this.seatedMag();
    if (!this.gunOut || s.gun !== this.save.rifle || !model) { this.endSlide(); return; }
    const at = this.alongWell();
    const d = THREE.MathUtils.clamp(at.down - s.off, 0, WELL + 0.02);     // the well only lets it move in and out
    const was = s.d;
    s.d = d;
    this.fx.magTime = -1;
    model.visible = true;
    model.position.set(-d * (RIFLES[this.save.rifle].lean || 0), -d, 0);
    if (Math.abs(d - s.step) > 0.018) {       // it drags a little as it moves
      s.step = d;
      SFX.click(this, 260, 0.08);
      this.pulse('off', 0.18, 12);
    }
    if (this.magIn && d > 0.012) {            // past the catch: it no longer feeds the gun
      this.magIn = false;
      this.ammo = this.chambered ? 1 : 0;
      this.gunSound('out', 0.7, 420);
      this.pulse('off', 0.55, 45);
      this.pulse('main', 0.3, 30);
      this.status();
    }
    if (!this.magIn && was > 0.006 && d <= 0.006) {     // home, and the catch snaps over
      this.slide = null;
      model.position.set(0, 0, 0);
      this.magIn = true;
      this.ammo = s.rounds + (this.chambered ? 1 : 0);
      this.gunSound('in', 0.85, 500);
      this.pulse('off', 0.8, 60);
      this.pulse('main', 0.65, 55);
      this.freeHand();
      this.status();
      return;
    }
    if (d >= WELL + 0.015) {                  // right out: now it is loose in your hand
      this.slide = null;
      this.fx.magOut();
      const mag = this.makeMag(s.rounds);
      if (mag) { this.holdMag(mag, s.by, true); mag.armed = false; }
      this.pulse('off', 0.35, 30);
      this.freeHand();
      return;
    }
    const where = document.getElementById('magwell').object3D.position.clone().addScaledVector(this.wellAxis(), d + 0.075);
    where.x -= 0.012 * this.mirror();
    this.setHand(this.gun.object3D, where, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, -0.65 * this.mirror(), Math.PI * this.mirror(), 'YXZ')));
  },

  // you let go part way: if the catch still holds it stays in, otherwise it falls out
  endSlide: function () {
    const s = this.slide, was = this.fx.models[s.gun];
    this.slide = null;
    if (was && was.mag) was.mag.position.set(0, 0, 0);
    if (this.magIn) return;                   // never left the catch
    if (s.gun === this.save.rifle) this.fx.magOut();
    const mag = this.makeMag(s.rounds, s.gun);
    if (mag) {
      const well = document.getElementById('magwell').object3D;
      this.el.object3D.add(mag.mesh);
      well.getWorldPosition(mag.mesh.position);
      well.getWorldQuaternion(mag.mesh.quaternion);
      mag.mesh.position.y -= 0.05 + s.d;
      this.dropMag(mag, this.handSpeed);
    }
    if (this.myHands && !this.twoHand) this.freeHand();
  },

  eject: function () {                   // release button: the magazine drops out
    if (this.slide) { this.endSlide(); return; }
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

  insert: function () {
    const mag = this.holding;
    this.holding = null;
    mag.mesh.parent.remove(mag.mesh);
    this.magIn = true;
    this.ammo = mag.rounds + (this.chambered ? 1 : 0);
    this.fx.magazine(true);
    this.gunSound('in', 0.75, 500);
    this.pulse('off', 0.8, 60);
    this.pulse('main', 0.65, 55);
    this.status();
  },

  // ---------- what the free hand can take hold of ----------
  looseNear: function () {
    const at = this.handPos();
    return this.loose.find(m => m.mesh.position.distanceTo(at) < 0.13);
  },

  pouchNear: function () {
    const hip = this.el.camera.getWorldPosition(new THREE.Vector3());
    hip.y = Math.max(hip.y - 0.7, this.rig.object3D.position.y + 0.15);   // still reachable crouched or prone
    return FPBODY.near(this, this.body.mags, 0.24) || this.handPos().distanceTo(hip) < 0.28;
  },

  boltPoint: function () {
    if (!this.gunOut) return new THREE.Vector3(0, -9999, 0);
    const p = new THREE.Vector3().fromArray(this.knob);
    p.z += this.pull;
    return this.gun.object3D.localToWorld(p);
  },

  // magazines and the action; `by` is 'trigger' or 'grip'
  act: function (by) {
    if (this.holding || this.slide || this.boltBy || this.twoHand || this.bipodBy) return false;
    const hand = this.handPos();
    const loose = this.looseNear();
    if (loose) {
      this.loose.splice(this.loose.indexOf(loose), 1);
      this.holdMag(loose, by, true);
      return true;
    }
    const toWell = this.magIn ? hand.distanceTo(this.wellPoint()) : Infinity;
    const toBolt = hand.distanceTo(this.boltPoint());
    // only the trigger can pull out the magazine, and only with your hand right on it
    const onMag = by === 'trigger' && toWell < 0.09 && toWell < toBolt;
    if (!onMag && toBolt < 0.11) { this.grabBolt(by); return true; }
    if (onMag) return this.startSlide(by) || this.takeOut(by);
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
    else SFX.click(this, 520, 0.2);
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
    SFX.click(this, 480, 0.15);
    if (this.myHands && !this.twoHand) this.freeHand();
  },

  letGo: function () {                  // grip released (also used to reset everything)
    this.release('grip');
    this.twoHand = false;
    if (this.myHands && !this.boltBy) this.freeHand();
  },

  resetHands: function () {
    this.clearLoose();
    if (this.slide) { const m = this.seatedMag(); if (m) m.position.set(0, 0, 0); this.slide = null; }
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
      this.chamberHole.scale.set(r.openTop ? radius * 2.4 : 0.001, r.openTop ? 0.001 : radius * 2.5, len * 1.1);
      this.round.position.fromArray(r.chamber);
      this.round.position[r.openTop ? 'y' : 'x'] += radius * 0.45;     // you look into the Luger from above
    }

    // the gun moves a little with your pull, and jolts when the action closes
    this.bump = (this.bump || 0) * Math.exp(-dt * 16);
    this.viz = this.viz || document.getElementById('viz').object3D;
    this.viz.position.z = this.pull * 0.12 - this.bump;

    const mag = this.holding;
    if (mag && this.gunOut) {
      const far = hand.distanceTo(this.wellPoint());
      if (far > 0.17) mag.armed = true;
      if (mag.armed && !this.magIn && !this.slide && far < 0.2) {
        const at = this.alongWell();
        if (at.down > 0.05 && at.down < 0.16 && at.aside < 0.075) {      // brought to the mouth from below
          if (mag.gun !== this.save.rifle) { if (!mag.told) { mag.told = true; this.deny('off'); } }
          else if (this.seatedMag()) this.enterSlide(at.down);
          else this.insert();
        }
      }
    }
    this.slideTick();

    this.loose.forEach(m => {
      if (m.resting) return;
      m.speed.y -= 9.8 * dt;
      m.mesh.position.addScaledVector(m.speed, dt);
      const floor = this.floorY + m.mesh.userData.size[0] / 2;
      if (m.mesh.position.y <= floor) {
        m.mesh.position.y = floor;
        m.resting = true;
        const yaw = new THREE.Euler().setFromQuaternion(m.mesh.quaternion, 'YXZ').y;
        m.mesh.rotation.set(0, yaw, Math.PI / 2, 'YXZ');       // lies flat
        SFX.click(this, 1500, 0.15);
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
    if (!r.pistol && (ATTACH.on(this, 'grip') || {}).id === 'foregrip') {      // hold the foregrip instead
      const mount = ATTACH.mount(this.save.rifle, 'grip');
      at.set(-0.032, mount[1] - 0.05, mount[2] + 0.015);
      turn = [0, -0.25, 1.57];
    }
    const m = this.mirror();
    at.x *= m;
    at.z -= gripTweak(this.save, this.save.rifle).support * (r.pistol ? 0.006 : 0.025);      // your support hand further out or closer in
    this.setHand(this.gun.object3D, at, new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1] * m, turn[2] * m, 'YXZ')));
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
    // a magazine you are carrying: your hand is wrapped round its lower end, and stays there
    const slot = document.getElementById('handmag').object3D;
    if (this.holding && !this.boltBy && !this.slide) {
      const size = this.holding.mesh.userData.size, side = this.myHands[1].side;
      this.setHand(slot, new THREE.Vector3(side * (size[0] / 2 + 0.0155), -0.01 - size[1] * 0.22, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -side * Math.PI / 2)));
    } else if (group.parent === slot) this.freeHand();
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
    });
  },

  // ammunition shows on the magazine itself (ammo.js); this only keeps the gun's parts in step
  status: function () {
    document.getElementById('gunmag').object3D.visible = this.gunOut && this.magIn && !RIFLES[this.save.rifle].furniture;
    this.wrist();
  }
};
