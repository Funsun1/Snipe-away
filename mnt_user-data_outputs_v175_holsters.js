// Carrying your weapons: one primary on your back, one sidearm on your dominant hip.
// Either hand can draw, pass, holster and throw. These methods are mixed into the game component in index.html.
//
// Two ideas to know when reading the rest of the code:
//   "main" = the hand with the gun, "off" = the other one. They swap when you draw with your other hand.
//   gunOut = a gun is in your hands. When it is false nothing can fire, reload or aim.

const SLOT = { primary: 'back', sidearm: 'hip' };
const slotOf = i => RIFLES[i].pistol ? 'sidearm' : 'primary';
const magPart = (game, i) => { const c = game.save.mods[i]; return c && c.mag ? partOf(c.mag) : null; };
const HAND_EVENTS = ['gripchanged', 'triggerchanged', 'gripdown', 'gripup', 'triggerdown', 'triggerup', 'surfacetouchstart', 'surfacetouchend', 'thumbsticktouchstart', 'thumbsticktouchend']
  .concat(...['a', 'b', 'x', 'y'].map(b => ['down', 'up', 'touchstart', 'touchend'].map(e => b + 'button' + e)));

const HOLSTERS = {
  // ---------- which controller is which ----------
  holsterSetup: function () {
    this.gunHand = this.save.lefty ? 'left' : 'right';
    this.gunOut = false;
    this.mainOn = false;           // the gun hand is on the grip (false while you carry it by the forend)
    this.carry = null;             // the gun as it hangs from your other hand
    this.sticky = false;           // it was handed to you, so it stays without squeezing
    this.grips = { off: false, main: false };
    this.rounds = {};              // what is in each gun
    this.slotMesh = { primary: null, sidearm: null };
    this.flying = [];
    this.loadout = this.savedLoadout();

    const pads = { left: document.getElementById('cleft'), right: document.getElementById('cright') };
    this.pads = pads;
    Object.keys(pads).forEach(side => {
      HAND_EVENTS.forEach(name => pads[side].addEventListener(name, e => {
        if (name.startsWith('trigger') && this.outTrigger(side, name)) return;       // out of the round: see killcam.js
        this.roleEl(side).emit(name, e.detail, false);
      }));
      // sticks follow your dominant hand, whichever hand holds the gun
      pads[side].addEventListener('thumbstickmoved', e => {
        if ((side === 'left') === !!this.save.lefty) this.turn(e.detail.x);
        else this.stick = { x: e.detail.x, y: e.detail.y };
      });
      pads[side].addEventListener('thumbstickdown', () => { if ((side === 'left') !== !!this.save.lefty) SETTINGS.cycleStance(this); else if (this.aiming && THERMAL.fitted(this)) THERMAL.cycle(this); else if (this.gunOut && RIFLES[this.save.rifle].auto) this.selectFire(); else ATTACH.toggle(this); });
    });
  },

  // the fire selector: one buzz for single shots, two for automatic
  selectFire: function () {
    this.save.semi = !this.save.semi;
    this.autoHeld = false;
    this.store();
    SFX.touch(this, this.save.semi ? 600 : 800);
    this.pulse('main', 0.5, 35);
    if (!this.save.semi) setTimeout(() => this.pulse('main', 0.5, 35), 90);
    this.wrist();
  },

  roleEl: function (side) { return side === this.gunHand ? this.rightEl : this.leftEl; },
  sideOf: function (hand) { return (hand === 'main') === (this.gunHand === 'right') ? 'right' : 'left'; },
  mirror: function () { return this.gunHand === 'left' ? -1 : 1; },
  hasGun: function () { return this.gunOut && this.gun.object3D.visible; },
  pulse: function (hand, strength, ms) {
    const side = this.sideOf(hand), now = performance.now();
    strength = Math.min(1, strength * [0, 0.55, 1][this.save.haptics]);
    ms = Math.min(300, ms * [0.6, 1, 1.6][this.save.buzzLength]);
    if (!strength) return;
    const busy = (this.buzzing = this.buzzing || {})[side];
    if (busy && now < busy.until && strength < busy.strength) return;
    this.buzzing[side] = { until: now + ms, strength: strength };
    try { this.pads[side].components['tracked-controls'].controller.gamepad.hapticActuators[0].pulse(strength, ms); } catch (e) {}
  },
  // a soft double tick instead of a message when something cannot be done
  deny: function (hand) { SFX.click(this, 180, 0.25); this.pulse(hand || 'main', 0.25, 40); },

  // the other hand takes over as the gun hand; anything you hold stays in the hand it was in
  swapHands: function () {
    this.gunHand = this.gunHand === 'left' ? 'right' : 'left';
    const a = this.leftEl.object3D, b = this.rightEl.object3D;
    const p = a.position.clone(), q = a.quaternion.clone();
    a.position.copy(b.position); a.quaternion.copy(b.quaternion);
    b.position.copy(p); b.quaternion.copy(q);
    const flip = o => { const t = o.off; o.off = o.main; o.main = t; };
    [this.analog, this.finger, this.grips, this.held, this.pulled, this.trails].forEach(o => { if (o) flip(o); });
    ['off', 'main'].forEach(hand => {
      const el = NADE.hands(this)[hand].object3D;
      if (this.held[hand]) { el.add(this.held[hand].mesh); if (this.held[hand].type === 'c4') C4.pose(this.held[hand].mesh, hand); else if (this.held[hand].type === 'melee') MELEE.pose(this.held[hand].mesh); else if (this.held[hand].type === 'flare') HELI.pose(this.held[hand].mesh); else if (PACKS.is(this.held[hand].type)) PACKS.pose(this.held[hand].mesh, hand, this.held[hand].type); else this.held[hand].mesh.rotation.y = hand === 'main' ? Math.PI : 0; }
      if (this.pulled[hand]) el.add(this.pulled[hand].pin);
    });
    const me = this.body;
    if (me && me.held) { me.heldBy = NADE.other(me.heldBy); NADE.hands(this)[me.heldBy].object3D.add(me.held); }
    this.myHands.reverse();
    this.handGoal = null;
    this.settled = null;
    this.stockOn = 0;
    this.lastHand = null;
    a.updateMatrixWorld(true); b.updateMatrixWorld(true);
    this.seatGunHand();
    this.leftEl.object3D.add(this.myHands[1].group);
    this.myHands[1].group.position.set(0, 0, 0);
    this.myHands[1].group.rotation.set(-0.7, 0, 0);
  },

  offBusy: function () { return !!(this.holding || this.slide || this.boltBy || this.bipodBy || (this.gearHeld && this.gearHeld.hand === 'off') || this.carried || this.tool || this.held.off || (this.body.held && this.body.heldBy === 'off')); },

  // ---------- what you carry ----------
  savedLoadout: function () {
    const sv = this.save, owns = i => i !== undefined && i !== null && RIFLES[i] && sv.owned.includes(i);
    const first = pistol => { const i = sv.owned.find(k => RIFLES[k] && !!RIFLES[k].pistol === pistol); return i === undefined ? null : i; };
    const saved = sv.loadout || {}, out = {};
    [['primary', false], ['sidearm', true]].forEach(([slot, pistol]) => {
      const fits = i => owns(i) && !!RIFLES[i].pistol === pistol;
      out[slot] = fits(saved[slot]) ? saved[slot] : fits(sv.rifle) ? sv.rifle : first(pistol);
    });
    return out;
  },

  // put a weapon in its slot; the one that was there is handed back
  setSlot: function (i) {
    const slot = slotOf(i), before = this.loadout[slot];
    if (before === i) return slot;
    if (this.gunOut && this.save.rifle === before) this.stow(true);
    this.loadout[slot] = i;
    this.save.loadout = Object.assign({}, this.loadout);
    this.dropVisual(slot);
    this.store();
    return slot;
  },

  freshGun: function (i) {
    this.rounds[i] = { ammo: this.capacity(i), magIn: true, chambered: true, locked: false, extracted: false, spent: false };
    const m = this.fx.models[i];
    if (m && m.mag) { m.mag.visible = true; m.mag.position.set(0, 0, 0); }
    if (m && m.bolt && m.bolt.userData.rest) { m.bolt.position.copy(m.bolt.userData.rest); m.bolt.rotation.x = 0; }
    return this.rounds[i];
  },

  // full magazines for everything you carry (start of a round)
  refill: function () {
    this.worn = null;                      // armor is whole again
    Object.values(this.loadout).forEach(i => { if (i !== null) this.freshGun(i); });
    if (this.gunOut) this.loadRounds(this.save.rifle);
    ['primary', 'sidearm'].forEach(slot => this.dropVisual(slot));
  },

  keepRounds: function () {
    this.rounds[this.save.rifle] = { ammo: this.ammo, magIn: this.magIn, chambered: this.chambered, locked: this.locked, extracted: this.extracted, spent: this.fx.spent };
  },

  loadRounds: function (i) {
    const r = this.rounds[i] || this.freshGun(i);
    this.ammo = r.ammo;
    this.magIn = r.magIn;
    this.chambered = r.chambered;
    this.locked = r.locked;
    this.extracted = r.extracted;
    this.fx.spent = r.spent;
    this.pull = r.locked ? TRAVEL : 0;
    this.pullSpeed = 0;
    const m = this.fx.models[i];
    if (m && m.mag) { m.mag.visible = r.magIn; m.mag.position.set(0, 0, 0); }
  },

  // ---------- drawing and holstering ----------
  // make gun i the one in your main hand
  wield: function (i) {
    const r = RIFLES[i];
    if (this.gunOut) this.stow(true);
    this.save.rifle = i;
    this.store();
    this.models.forEach((m, k) => { m.object3D.visible = k === i; });
    this.fx.equip(i, r.muzzle);
    this.knob = r.knob || [0.04, 0.045, 0.02];
    document.getElementById('bolt').object3D.position.fromArray(this.knob);
    document.getElementById('boltball').object3D.visible = !r.knob;
    document.getElementById('magwell').object3D.position.fromArray(r.well || [0, -0.04, -0.14]);
    ATTACH.fit(this);
    OPTICS.equip(this, r);
    this.round.geometry = ROUNDS.geometry(i);
    this.boltBy = null;
    this.twoHand = false;
    this.autoHeld = false;
    this.carry = null;
    this.settled = null;
    this.stockOn = 0;
    this.gunOut = this.mainOn = true;
    document.getElementById('viz').object3D.visible = true;
    this.loadRounds(i);
    this.hideVisual(slotOf(i));
    this.seatGunHand();
    if (this.myHands) this.freeHand();
    this.refresh();
    this.status();
  },

  // take the gun out of a holster (or off the rack) with one of your hands
  draw: function (slot, hand) {
    const i = this.loadout[slot];
    if (i === null || (this.gunOut && slotOf(this.save.rifle) === slot)) return false;
    if (hand === 'off' && this.offBusy()) return false;
    if (hand === 'main' && this.held.main) return false;
    const from = this.slotPose(slot, i);
    if (this.gunOut) this.stow();
    if (hand === 'off') this.swapHands();
    this.wield(i);
    this.sticky = !this.holdToCarry();
    // it swings from the holster into your hand instead of popping there
    this.drawFrom = from ? { left: 1, p: this.rightEl.object3D.worldToLocal(from.p), q: this.rightEl.object3D.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(from.q) } : null;
    SFX.holster(this, slot, true);
    this.pulse('main', 0.55, 45);
    return true;
  },

  // put the gun in your hand back where it belongs
  stow: function (quiet) {
    if (!this.gunOut) return;
    const i = this.save.rifle, slot = slotOf(i), gun = this.gun.object3D;
    gun.updateWorldMatrix(true, false);
    const from = { p: gun.getWorldPosition(new THREE.Vector3()), q: gun.getWorldQuaternion(new THREE.Quaternion()) };
    this.boltBy = null;
    BIPOD.stow(this, i);
    this.pull = this.locked ? TRAVEL : 0;
    if (this.extracted && !this.locked) { this.extracted = false; if (!this.chambered && this.magIn && this.ammo > 0) this.chambered = true; }
    this.keepRounds();
    this.docked = false;
    this.gunOut = this.mainOn = false;
    this.carry = null;
    this.twoHand = false;
    this.autoHeld = false;
    this.aiming = false;
    this.fx.lingering = 0;
    this.fx.flash.visible = false;
    this.stockOn = 0;
    document.getElementById('viz').object3D.visible = false;
    document.getElementById('gunmag').object3D.visible = false;
    this.chamberHole.visible = this.round.visible = false;
    this.seatGunHand();
    this.freeHand();
    if (this.loadout[slot] === i) {
      this.dropVisual(slot);
      const v = this.visual(slot);
      if (v && !quiet) v.fly = { left: 1, p: from.p, q: from.q };      // it swings home on its sling
    }
    if (!quiet) { SFX.holster(this, slot, false); this.pulse('main', 0.7, 60); }
    this.wrist();
  },

  holdToCarry: function () { return !this.save.tapGrip && !this.save.handTracking; },

  // ---------- where the holsters are ----------
  slotGroup: function (slot) { return this.body[SLOT[slot]]; },

  // the gun's place in its holster, in torso space
  slotRest: function (slot, i) {
    const r = RIFLES[i], m = this.save.lefty ? -1 : 1, basis = new THREE.Matrix4(), v = (x, y, z) => new THREE.Vector3(x, y, z);
    if (slot === 'sidearm') {                        // muzzle down, grip to the rear, sights forward
      basis.makeBasis(v(-1, 0, 0), v(0, 0, 1), v(0, 1, 0));
      return { p: v(0, 0.02, 0), q: new THREE.Quaternion().setFromRotationMatrix(basis) };
    }
    const a = 0.46, s = Math.sin(a) * m, c = Math.cos(a);       // across the back, butt by your shoulder, muzzle down
    basis.makeBasis(v(0, 0, -1), v(-c, s, 0), v(s, c, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(basis);
    return { p: v(m * 0.01, -0.26, this.save.pack ? -0.34 : -0.205).sub(v(0, 0.03, -0.1).applyQuaternion(q)), q: q };
  },

  slotPose: function (slot, i) {
    const g = this.slotGroup(slot), rest = this.slotRest(slot, i);
    g.updateWorldMatrix(true, false);
    return { p: g.localToWorld(rest.p.clone()), q: g.getWorldQuaternion(new THREE.Quaternion()).multiply(rest.q) };
  },

  // how close a hand is to a holster: 0 = right on it, 1 = just out of reach
  holsterReach: function (slot, hand) {
    const at = NADE.handAt(this, hand), me = this.body;
    if (slot === 'sidearm') {
      const g = me.hip.getWorldPosition(new THREE.Vector3());
      g.y = Math.max(g.y + 0.05, this.rig.object3D.position.y + 0.2);        // still reachable when you are low
      const d = at.clone().sub(g);
      d.y *= 0.8;
      return d.length() / 0.22;
    }
    // over either shoulder, or anywhere behind you. Worked out from your head so it is always in the same place
    const head = this.el.camera.getWorldPosition(new THREE.Vector3()), d = at.sub(head);
    const f = d.x * Math.sin(me.yaw) + d.z * Math.cos(me.yaw), s = Math.abs(d.x * Math.cos(me.yaw) - d.z * Math.sin(me.yaw));
    const low = f < -0.1 ? -0.55 : -0.34;
    return f < 0.07 && s < 0.45 && d.y > low && d.y < 0.35 ? 0.55 : Infinity;
  },

  // ---------- what you see in the holsters ----------
  dropVisual: function (slot) {
    const v = this.slotMesh[slot];
    if (v) v.group.parent.remove(v.group);
    this.slotMesh[slot] = null;
  },
  hideVisual: function (slot) { if (this.slotMesh[slot]) this.slotMesh[slot].group.visible = false; },

  // a still copy of a gun as it is now: same parts fitted, same magazine, same open bolt
  gunCopy: function (i) {
    const model = this.models[i] && this.models[i].getObject3D('mesh');
    if (!model) return null;
    const now = this.save.rifle;
    this.save.rifle = i;
    ATTACH.fit(this);
    const plain = o => {
      if (!o.visible || o.name === 'reticle') return null;
      const c = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, o.material, o.instanceMatrix.count) : o.isMesh ? new THREE.Mesh(o.geometry, o.material) : new THREE.Group();
      if (o.isInstancedMesh) { c.instanceMatrix.copy(o.instanceMatrix); c.count = o.count; c.frustumCulled = false; }
      c.name = o.name;
      c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale);
      o.children.forEach(k => { const d = plain(k); if (d) c.add(d); });
      return c;
    };
    const group = new THREE.Group(), turned = new THREE.Group();
    turned.rotation.y = Math.PI / 2;
    turned.add(plain(model) || new THREE.Group());
    group.add(turned);
    if (this.mods) group.add(plain(this.mods));
    if (now !== i) { this.save.rifle = now; ATTACH.fit(this); }
    return group;
  },

  visual: function (slot) {
    const i = this.loadout[slot];
    if (i === null || !this.body) return null;
    let v = this.slotMesh[slot];
    if (v && v.i === i) { v.group.visible = true; return v; }
    const group = this.gunCopy(i);
    if (!group) return null;
    this.dropVisual(slot);
    const rest = this.slotRest(slot, i);
    group.position.copy(rest.p);
    group.quaternion.copy(rest.q);
    this.slotGroup(slot).add(group);
    return (this.slotMesh[slot] = { group: group, i: i, rest: rest, fly: null });
  },

  // the holster itself is moulded to your sidearm
  fitHolster: function () {
    const me = this.body, i = this.loadout.sidearm, m = this.save.lefty ? -1 : 1, key = i + '/' + m;
    if (me.hipFor === key) return;
    me.hipFor = key;
    [me.hip, me.back].forEach(g => g.children.slice().forEach(c => { if (c.userData.rig) { g.remove(c); c.geometry.dispose(); } }));
    me.hip.position.set(-0.222 * m, -0.66, -0.035);
    const s = new Sculpt(), r = RIFLES[i === null ? 4 : i], long = -r.muzzle[2] - 0.02, half = r.half - 0.001;
    holsterShell(s, long, half, r.eye[1] + 0.004, m);
    holsterRig(s, m, half, long);
    s.cloth = 1;
    const leg = THIGH.map(t => [t[0] - NECK + 0.66, t[1], t[2], t[3] + 0.035]);
    [-0.1, -0.035].forEach(y => s.band(y, y + 0.026, 0.011, KIT.webbing, null, 16, leg, 0.127 * m));
    const rig = s.mesh();
    rig.userData.rig = true;
    me.hip.add(rig);
    // sling plate that holds the rifle on your back
    const b = new Sculpt();
    b.slab(0, -0.26, -0.168, 0.07, 0.1, 0.014, KIT.plastic);
    b.slab(0, -0.235, -0.178, 0.05, 0.016, 0.02, '#4a4d52'); b.slab(0, -0.285, -0.178, 0.05, 0.016, 0.02, '#4a4d52');
    const plate = b.mesh();
    plate.userData.rig = true;
    me.back.add(plate);
    this.dropVisual('sidearm');
    this.dropVisual('primary');
  },

  // ---------- the grip buttons ----------
  // everything a hand could take hold of right now, nearest first
  grabbable: function (hand) {
    const at = NADE.handAt(this, hand), list = [], far = (p, r) => p.distanceTo(at) / r;
    const add = (reach, go) => { if (reach < 1) list.push({ reach: reach, go: go }); };
    const pouch = (p, r) => far(FPBODY.pouchAt(this, p), r / FPBODY.pouchScale(this));      // belt and vest: easier to find lying down
    const other = this.held[NADE.other(hand)], me = this.body;
    if (other && other.type !== 'melee') add(far(other.mesh.getWorldPosition(new THREE.Vector3()), 0.14), () => NADE.swap(this, hand));
    C4.grab(this, hand, add, far);
    PACKS.grab(this, hand, add, far);
    MELEE.grab(this, hand, add, far);
    HELI.grab(this, hand, add, far);
    me.nades.forEach(n => { if (this.out) return; if (!this.inArena || this.stock[n.type] > 0) add(pouch(n.group.getWorldPosition(new THREE.Vector3()), 0.12), () => NADE.take(this, hand, n.type)); });
    if (!this.out && !me.held) {
      me.chest.forEach((c, k) => { if (me.filled[k]) add(pouch(c.group.getWorldPosition(new THREE.Vector3()), 0.1), () => FPBODY.grabStim(this, hand, k)); });
      if (FPBODY.inKit(this) > 0) add(pouch(me.med.getWorldPosition(new THREE.Vector3()), 0.15), () => FPBODY.grabStim(this, hand));
    }
    ['primary', 'sidearm'].forEach(slot => {
      if (this.loadout[slot] === null || (this.gunOut && slotOf(this.save.rifle) === slot)) return;
      add(this.holsterReach(slot, hand), () => this.draw(slot, hand));
    });
    if (this.rack) this.rack.near(at).forEach(([reach, i]) => add(reach, () => this.takeFromRack(i, hand)));
    if (this.gunOut) {
      const r = RIFLES[this.save.rifle], gun = this.gun.object3D;
      // within 6 cm of the gun itself; a touch still leaves something smaller under your hand first choice
      const touch = d => 0.35 + d / 0.06 * 0.65;
      if (this.docked) add(touch(HITBOX.gun(this, at)), () => ROOMS.take(this, hand));
      if (hand === 'main' && this.carry) add(touch(HITBOX.gun(this, at)), () => this.regrip());
      if (hand === 'off' && !this.twoHand && this.mainOn) {
        // a rifle is steadied anywhere ahead of the trigger hand, a pistol round its grip
        const d = HITBOX.gun(this, at, r.pistol ? undefined : r.hold[2] - 0.1);
        const bolt = at.distanceTo(this.boltPoint());      // reaching for the handle never steadies the gun instead
        if (!this.looseNear() && (r.pump || r.cylinder || (r.pistol ? d < bolt : !(bolt < 0.11 && bolt < d)))) add(touch(d) / (r.pistol ? 1 : [0.85, 1, 1.25][this.save.offhand]), () => this.brace());
      }
    }
    return list.sort((a, b) => a.reach - b.reach);
  },

  brace: function () {                  // steady the front of the gun with your other hand
    this.twoHand = true;
    this.pumpZero = null;
    this.gripStart = this.offhandDir();   // remember where you grabbed, so nothing snaps
    this.gripLocal = this.gun.object3D.worldToLocal(this.handPos());
    this.holdForend();
    this.pulse('off', 0.3, 25);
    return true;
  },

  regrip: function () {                 // your gun hand comes back to a rifle you were carrying by the forend
    this.carry = null;
    this.mainOn = true;
    this.sticky = !this.holdToCarry();
    this.settled = null;
    this.gripStart = this.offhandDir();
    this.seatGunHand();
    this.pulse('main', 0.45, 35);
    return true;
  },

  gripDown: function (hand) {
    this.grips[hand] = true;
    if (this.menuOpen || this.spectating || HELI.aboard) return false;
    if (ROOMS.grab(this, hand)) return true;
    if (hand === 'main') {
      if (this.held.main || (this.body.held && this.body.heldBy === 'main')) return false;
      if (this.gunOut && this.mainOn) {
        if (!this.holdToCarry() && ROOMS.dock(this)) return true;
        const home = this.holsterReach(slotOf(this.save.rifle), 'main') < 1;
        if (this.holdToCarry()) this.sticky = false;         // from now on letting go puts it away
        else if (home) this.stow();
        return true;
      }
    } else {
      if (this.offBusy() || this.twoHand) return false;
      if (BIPOD.grab(this, 'grip')) return true;
    }
    const best = this.grabbable(hand)[0];
    return !!(best && best.go());
  },

  gripUp: function (hand) {
    this.grips[hand] = false;
    if (MELEE.gripUp(this, hand)) return;
    if (NADE.release(this, hand)) return;
    if (FPBODY.release(this, hand)) return;
    if (ROOMS.release(this, hand)) return;
    if (hand === 'main' && this.holdToCarry() && ROOMS.dock(this)) return;
    if (hand === 'main') {
      if (!this.gunOut || !this.mainOn || this.sticky) return;
      if (this.twoHand) { this.passGun(); return; }
      this.stow();
      return;
    }
    this.letGo();
    if (this.carry) this.stow();
  },

  // your gun hand lets go while the other one still holds the gun
  passGun: function () {
    if (RIFLES[this.save.rifle].pistol) {          // straight into the other hand
      this.twoHand = false;
      this.swapHands();
      this.mainOn = true;
      this.sticky = false;
      this.seatGunHand();
      return;
    }
    const gun = this.gun.object3D, off = this.leftEl.object3D;
    gun.updateWorldMatrix(true, false);
    off.updateWorldMatrix(true, false);
    this.carry = { p: off.worldToLocal(gun.getWorldPosition(new THREE.Vector3())), q: off.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(gun.getWorldQuaternion(new THREE.Quaternion())) };
    this.mainOn = false;
    this.autoHeld = false;
    this.seatGunHand();
  },

  // ---------- every frame ----------
  holsterTick: function (delta) {
    const dt = Math.min(delta, 50) / 1000;
    if (!this.body || !this.body.legs.length) return;
    this.fitHolster();
    ['primary', 'sidearm'].forEach(slot => {
      const out = this.gunOut && slotOf(this.save.rifle) === slot;
      if (out) { this.hideVisual(slot); return; }
      const v = this.visual(slot);
      if (!v || !v.fly) return;
      v.fly.left = Math.max(0, v.fly.left - dt / 0.22);
      const k = 1 - v.fly.left * v.fly.left, g = this.slotGroup(slot);
      g.updateWorldMatrix(true, false);
      v.group.position.copy(g.worldToLocal(v.fly.p.clone())).lerp(v.rest.p, k);
      v.group.quaternion.copy(g.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(v.fly.q)).slerp(v.rest.q, k);
      if (!v.fly.left) v.fly = null;
    });
    // with nothing in your hands the controls go back to your dominant hand
    const home = this.save.lefty ? 'left' : 'right';
    if (!this.gunOut && this.gunHand !== home && !this.grips.off && !this.grips.main && !this.offBusy() && !this.held.main && !this.body.held && !this.analog.off.trigger && !this.analog.main.trigger) this.swapHands();
  }
};
