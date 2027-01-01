// How your hands work the guns: finger curl, magazines, slides and bolts, and the chamber.
// These methods are mixed into the game component in index.html.

const TRAVEL = 0.06;           // how far a slide, bolt or charging handle comes back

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
    const chosen = this.save.mods[i], part = chosen && chosen.mag && partOf(chosen.mag);
    return (part && part.rounds) || RIFLES[i].mag;
  },

  // after changing magazine size at the bench
  remag: function () {
    if (this.body) this.body.gun = -1;               // redo the spares in your pouches
    if (!this.magIn) return;
    this.ammo = this.capacity(this.save.rifle) + (this.chambered ? 1 : 0);
    this.status();
  },

  makeMag: function (rounds) {
    const i = this.save.rifle, mesh = magazineOf(this, i);
    if (!mesh) return null;
    const part = ATTACH.on(this, 'mag');
    if (part) mesh.scale.y = part.stretch;
    ROUNDS.show(ROUNDS.add(mesh.children[0].children[0], i), rounds);
    return { mesh: mesh, gun: i, rounds: rounds, speed: new THREE.Vector3(), resting: false };
  },

  wellPoint: function () {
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

  eject: function () {                   // release button: the magazine drops out
    if (!this.magIn) return;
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
    NADE.buzz(this, 'off', 0.5, 40);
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
    const p = new THREE.Vector3().fromArray(this.knob);
    p.z += this.pull;
    return this.gun.object3D.localToWorld(p);
  },

  // magazines and the action; `by` is 'trigger' or 'grip'
  act: function (by) {
    if (this.holding || this.boltBy || this.twoHand) return false;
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
    if (onMag) return this.takeOut(by);
    if (this.pouchNear()) {
      const mag = this.makeMag(this.capacity(this.save.rifle));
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
    if (r.rack) this.setHand(this.gun.object3D, new THREE.Vector3(), new THREE.Quaternion());
  },

  grab: function () {                   // grip button on the free hand
    if (ATTACH.grab(this)) return;
    if (this.holding || this.boltBy) return;
    const r = RIFLES[this.save.rifle];
    const support = this.gun.object3D.localToWorld(r.pistol ? new THREE.Vector3().fromArray(r.hold) : new THREE.Vector3(0, r.support[1] + 0.03, r.support[2] - 0.05));
    const toSupport = this.handPos().distanceTo(support);
    if (toSupport < (r.pistol ? 0.13 : [0.14, 0.18, 0.23][this.save.offhand]) && !this.looseNear() && (!r.pistol || toSupport < this.handPos().distanceTo(this.boltPoint()))) {
      this.twoHand = true;   // steadying the front of the gun
      this.gripStart = this.offhandDir();   // remember where you grabbed, so nothing snaps
      this.gripLocal = this.gun.object3D.worldToLocal(this.handPos());
      this.holdForend();
    } else FPBODY.grabStim(this);      // grip = stims only; mags and bolt are the trigger
  },

  // trigger on the free hand: light, then magazines and the action
  offTrigger: function () {
    if (this.menuOpen) return;
    if (this.mainHandAction('off')) return;
    if (this.held.off || this.carried || this.tool) return;
    const side = ATTACH.on(this, 'side');
    if (side) {
      const at = this.gun.object3D.localToWorld(new THREE.Vector3().fromArray(ATTACH.mount(this.save.rifle, 'side')));
      // while your hand is on the forend it works the light like a pressure switch
      if (this.twoHand || this.handPos().distanceTo(at) < 0.09) { ATTACH.toggle(this); return; }
    }
    this.act('trigger');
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
    if (this.boltBy === by) this.releaseBolt();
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
    if (this.bench) ATTACH.release(this);
    FPBODY.release(this);
    if (this.myHands && !this.boltBy) this.freeHand();
  },

  resetHands: function () {
    this.clearLoose();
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
      this.pull += (want - this.pull) * (1 - Math.exp(-dt * 40));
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
    this.chamberHole.visible = open;
    this.round.visible = open && this.chambered;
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
    if (mag) {
      const far = hand.distanceTo(this.wellPoint());
      if (far > 0.17) mag.armed = true;
      if (mag.armed && !this.magIn && far < 0.13) {
        if (mag.gun === this.save.rifle) this.insert();
        else if (!mag.told) { mag.told = true; this.say('That magazine does not fit this gun'); }
      }
    }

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
      group.scale.set(this.save.lefty ? -1 : 1, 1, 1);
    }
    this.handGoal = { position: position, quaternion: quaternion };
  },

  // the left hand cups the underside of the rifle, well below the scope
  holdForend: function () {
    const r = RIFLES[this.save.rifle];
    const at = new THREE.Vector3().fromArray(r.support || [0.003, -0.03, -0.3]);
    let turn = r.supportRot || [0, -1.2, Math.PI];
    if (!r.pistol && ATTACH.on(this, 'grip')) {      // hold the foregrip instead
      const mount = ATTACH.mount(this.save.rifle, 'grip');
      at.set(-0.032, mount[1] - 0.05, mount[2] + 0.015);
      turn = [0, -0.25, 1.57];
    }
    const m = this.save.lefty ? -1 : 1;
    at.x *= m;
    this.setHand(this.gun.object3D, at, new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1] * m, turn[2] * m, 'YXZ')));
    this.fx.cancelInspect();
  },

  freeHand: function () {
    this.setHand(this.leftEl.object3D, new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.7, 0, 0)));
  },

  handTick: function (delta) {
    const dt = Math.min(delta, 50) / 1000;
    const m = this.save.lefty ? -1 : 1, r = RIFLES[this.save.rifle];
    const group = this.myHands[1].group;
    if (this.boltBy && r.rack) {                 // your hand stays on the slide or charging handle
      const k = this.knob;
      this.handGoal = { position: new THREE.Vector3((k[0] + r.rack[0]) * m, k[1] + r.rack[1], k[2] + r.rack[2] + this.pull),
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -1.57 * m, 0)) };
    }
    const goal = this.handGoal;
    if (goal) {
      const k = 1 - Math.exp(-dt * 22);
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
      else if (side === 'main') { one = 0.3 + 0.9 * index; rest = 1.15 + 0.25 * grip; }   // on the pistol grip
      else if (this.holding) { rest = 0.75 + 0.35 * Math.max(grip, index); one = rest; }
      else if (this.boltBy) { rest = 0.55 + 0.7 * Math.max(grip, index); one = rest; }
      else if (this.twoHand) { rest = 0.45 + 0.45 * grip; one = rest + 0.25 * index; top = 0; }
      else { one = 0.12 + Math.max(1.2 * index, 0.25 * grip); rest = 0.15 + 1.25 * grip; }
      hand.curl(0, one);
      [1, 2, 3].forEach(i => hand.curl(i, rest));
      hand.thumb(top);
      const along = side === 'main' ? !this.held.main : this.twoHand && RIFLES[this.save.rifle].pistol;
      hand.lean(along ? 0.08 : 0.6);          // on a pistol grip the thumb lies along the frame, clear of the sights
    });
  },

  // ---------- messages ----------
  status: function () {
    const i = this.save.rifle, r = RIFLES[i];
    document.getElementById('gunmag').object3D.visible = this.magIn && !r.furniture;
    let tip = '';
    const state = this.chambered ? 'LOADED' : !this.magIn || !this.ammo ? 'EMPTY' : 'NOT READY';
    if (!this.magIn) tip = 'Free hand trigger at your hip pouch for a mag';
    else if (this.locked) tip = 'Empty, slide locked open. B = drop mag';
    else if (!this.ammo) tip = 'Empty! B = drop mag';
    else if (!this.chambered) tip = 'Free hand: hold trigger on the ' + (r.pistol ? 'slide' : r.rack ? 'charging handle' : 'bolt') + ', pull back';
    this.say(r.name + (r.pistol || r.irons ? '  ' : ' ' + r.zoom + 'x  ') + this.ammo + '/' + this.capacity(i) + '  ' + state + '\n' + tip);
    this.wrist();
  }
};
