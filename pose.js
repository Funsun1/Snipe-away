// How the gun sits in your hands. This is the one place that decides where the gun is each frame:
// it points where your controller points, its grip stays in your palm, heavier guns settle
// slower, each gun kicks its own way, and long guns can rest on a virtual shoulder stock.
// Only the gun and your hands move. Your view is never pushed or shaken.

// one line per gun, in the same order as RIFLES.
// back: kick toward you (m). rise: muzzle climb (radians). side, twist: random jump. snap: how fast it
// comes back (higher is quicker). buzz: controller strength and length (ms). lag: how long it takes to catch your hand when held in one hand (s).
const FEEL = [
  { back: 0.055, rise: 0.105, side: 0.012, twist: 0.020, snap: 11, buzz: [1.0, 110], lag: 0.060 },   // AWM, 6.5 kg
  { back: 0.034, rise: 0.062, side: 0.016, twist: 0.022, snap: 15, buzz: [0.85, 85], lag: 0.040 },   // SVD, 4.3 kg
  { back: 0.090, rise: 0.150, side: 0.022, twist: 0.040, snap: 8,  buzz: [1.0, 160], lag: 0.095 },   // Barrett, 13 kg
  { back: 0.028, rise: 0.052, side: 0.015, twist: 0.017, snap: 22, buzz: [0.75, 50], lag: 0.032 },    // MCX Spear, a harder hit than the M4
  { back: 0.022, rise: 0.115, side: 0.018, twist: 0.028, snap: 24, buzz: [0.6, 45], lag: 0.006 },   // Glock 19, quick and snappy
  { back: 0.018, rise: 0.150, side: 0.010, twist: 0.016, snap: 18, buzz: [0.5, 60], lag: 0.007 },   // Luger, light toggle flick
  { back: 0.052, rise: 0.300, side: 0.040, twist: 0.075, snap: 13, buzz: [1.0, 130], lag: 0.022 },   // Desert Eagle, a big heave
  { back: 0.016, rise: 0.060, side: 0.013, twist: 0.012, snap: 30, buzz: [0.55, 35], lag: 0.022 },   // M4A1, short fast taps
  { back: 0.018, rise: 0.022, side: 0.024, twist: 0.018, snap: 22, buzz: [0.8, 55], lag: 0.075 },   // M249, 7.5 kg: shakes more than it climbs
  { back: 0.045, rise: 0.23, side: 0.03, twist: 0.05, snap: 15, buzz: [1.0, 110], lag: 0.012 },  // Glock .50
  { back: 0.035, rise: 0.22, side: 0.02, twist: 0.035, snap: 17, buzz: [0.9, 90], lag: 0.012 },   // .38 Revolver
  { back: 0.075, rise: 0.16, side: 0.025, twist: 0.035, snap: 10, buzz: [1.0, 150], lag: 0.055 }   // 12 gauge
];

// How each gun is held, same order as RIFLES. wrap: how far the three lower fingers close round the grip.
// trigger: how bent the trigger finger rests. tilt: wrist angle (radians). support: how far the other hand's fingers close.
const GRIPS = [
  { wrap: 1.08, trigger: 0.28, tilt: 0.05, support: 0.5 },   // AWM, deep thumbhole-style grip
  { wrap: 1.12, trigger: 0.3,  tilt: 0.08, support: 0.5 },   // SVD skeleton stock
  { wrap: 1.05, trigger: 0.28, tilt: 0.03, support: 0.38 },  // Barrett M82, wide forend
  { wrap: 1.18, trigger: 0.3,  tilt: -0.02, support: 0.45 },  // MCX Spear
  { wrap: 1.2,  trigger: 0.34, tilt: 0,    support: 0.9 },   // Glock: high, tight, support hand wrapped over
  { wrap: 1.15, trigger: 0.36, tilt: 0.14, support: 0.85 },  // Luger: steep grip, wrist follows it
  { wrap: 1.0,  trigger: 0.26, tilt: 0.04, support: 0.72 },  // Desert Eagle: a big grip, fingers reach less far round
  { wrap: 1.22, trigger: 0.3,  tilt: -0.04, support: 0.42 }, // M4A1: upright grip, open hand under the rail
  { wrap: 1.1,  trigger: 0.3,  tilt: 0.06, support: 0.45 },  // M249
  { wrap: 1.14, trigger: 0.32, tilt: 0, support: 0.85 },  // Glock .50
  { wrap: 1.1, trigger: 0.3, tilt: 0.08, support: 0.85 },   // .38 Revolver
  { wrap: 1.05, trigger: 0.28, tilt: 0.02, support: 0.6 }   // 12 gauge pump
];
// your own adjustments, saved per gun: steps either side of the standard hold
const gripTweak = (save, i) => Object.assign({ up: 0, depth: 0, wrist: 0, support: 0, wrap: 0, gun: 0 }, (save.grip || {})[i]);

// the virtual stock: where your shoulder is below and beside your eyes, and how firmly the gun seats
const STOCK = {
  height: [0.18, 0.14, 0.10], width: [0.07, 0.10, 0.14], length: [-0.05, 0, 0.05],
  pull: [0.2, 0.4, 0.6, 0.8], calm: [0, 0.035, 0.065, 0.11], plant: [0.02, 0.15, 0.3, 0.55]
};
const STEADY_NAMES = ['Off', 'Low', 'Medium', 'High'];
const SHOULDER_Y = ['Low', 'Medium', 'High'], SHOULDER_X = ['Narrow', 'Medium', 'Wide'], STOCK_LENGTH = ['Short', 'Medium', 'Long'];
const GUN_ANGLES = [0, 5, 10, 15, -15, -10, -5];
const OLD_ANGLE = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.698, 0, 0));   // hand tracking

const POSE = {
  poseSetup: function () {
    this.springs = { back: [0, 0], rise: [0, 0], side: [0, 0], twist: [0, 0] };   // value, speed
    this.stockOn = 0;             // how firmly the stock is in your shoulder, 0 to 1
    this.bodyForward = new THREE.Vector3(0, 0, -1);
    this.anchorHead = null;
    this.pocket = null;           // where the butt is planted, measured from your head
    this.settled = null;
  },

  // controller poses straight from this frame, so the gun never trails a frame behind
  xrHands: function () {
    const frame = this.el.frame, renderer = this.el.renderer;
    if (!frame || !renderer.xr.isPresenting) return null;
    const system = this.el.systems['tracked-controls-webxr'];
    const space = (system && system.referenceSpace) || renderer.xr.getReferenceSpace();
    const session = renderer.xr.getSession();
    if (!session || !space) return null;
    const main = this.gunHand, out = {};
    const quat = o => new THREE.Quaternion(o.x, o.y, o.z, o.w);
    // the game's own camera sits a few cm behind your eyes in VR (so one view can cover both), so ask the headset
    const view = frame.getViewerPose(space);
    if (view) out.head = { p: new THREE.Vector3().copy(view.transform.position), q: quat(view.transform.orientation) };
    for (const source of session.inputSources) {
      if (source.hand || !source.gripSpace) continue;
      const grip = frame.getPose(source.gripSpace, space);
      if (!grip) continue;
      const aim = source.targetRaySpace && frame.getPose(source.targetRaySpace, space);
      const t = grip.transform;
      out[source.handedness === main ? 'main' : 'off'] = { p: new THREE.Vector3(t.position.x, t.position.y, t.position.z),
        q: quat(t.orientation), aim: aim ? quat(aim.transform.orientation) : null };
    }
    return out;
  },

  poseTick: function (delta) {
    const dt = Math.max(0.001, Math.min(delta, 50) / 1000);
    const i = this.save.rifle, r = RIFLES[i], feel = FEEL[i], gun = this.gun.object3D;
    const xr = this.xrHands();
    this.offAim = xr && xr.off ? xr.off.aim : null;
    if (xr) [[xr.main, this.rightEl], [xr.off, this.leftEl]].forEach(([s, el]) => {
      if (s) { el.object3D.position.copy(s.p); el.object3D.quaternion.copy(s.q); }
    });
    const main = this.rightEl.object3D, off = this.leftEl.object3D;
    if (this.docked && this.gunOut) { this.settled = null; ROOMS.hold(this); return; }     // resting on the weapon stand
    if (this.carry) {                          // hanging from your front hand while the gun hand is free
      const q = off.quaternion.clone().multiply(this.carry.q), p = this.carry.p.clone().applyQuaternion(off.quaternion).add(off.position);
      const inv = main.quaternion.clone().invert();
      gun.quaternion.copy(inv).multiply(q);
      gun.position.copy(p).sub(main.position).applyQuaternion(inv);
      gun.updateWorldMatrix(true, true);
      this.settled = null;
      return;
    }
    const handQ = main.quaternion.clone(), handInv = handQ.clone().invert();

    // 1. it points where the controller points (your chosen trim on top)
    const pointed = !!(xr && xr.main && xr.main.aim);
    let local = pointed ? handInv.clone().multiply(xr.main.aim)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(this.save.gunAngle)))
      : OLD_ANGLE.clone();

    // 2. two hands on a long gun: your front hand steers it from where it took hold
    const braced = this.twoHand && !r.pistol;
    if (braced) {
      const apart = off.position.clone().sub(main.position).applyQuaternion(handInv);
      // with your hands nearly touching the direction between them is meaningless, so it counts for less
      const sure = THREE.MathUtils.clamp((apart.length() - 0.08) / 0.1, 0, 1);
      const swing = new THREE.Quaternion().setFromUnitVectors(this.gripStart, apart.normalize());
      this.braceSwing = { gun: i, q: new THREE.Quaternion().slerp(swing, OFFHAND[this.save.offhand].amount * sure), mix: 1 };
    } else if (this.braceSwing) {
      this.braceSwing.mix -= dt / 0.16;                      // letting go eases the gun back instead of snapping
      if (this.braceSwing.mix <= 0 || this.braceSwing.gun !== i) this.braceSwing = null;
    }
    if (this.braceSwing) local = new THREE.Quaternion().slerp(this.braceSwing.q, this.braceSwing.mix).multiply(local);
    let q = handQ.clone().multiply(local);
    const hold = pointed ? new THREE.Vector3().fromArray(r.hold) : new THREE.Vector3();
    if (pointed) hold.z += gripTweak(this.save, i).gun * 0.01;                  // your own "gun forward / back"
    let grip = main.position.clone();          // where the pistol grip goes: in your palm

    // 3. virtual shoulder stock, long guns only
    if (pointed && !r.pistol && this.save.stock && this.gunOut) {
      const seated = this.stockPose(dt, r, q, hold, braced, xr.head);
      if (seated) { q.slerp(seated.q, this.stockOn); grip.lerp(seated.grip, this.stockOn); }
    } else this.stockOn = 0;

    // 4. weight and steadiness: heavy guns trail a touch in one hand, a braced gun stops shivering
    const last = this.settled;
    if (last && last.grip.distanceTo(grip) < 0.4) {
      last.slow.slerp(q, 1 - Math.exp(-dt / 0.1));
      const speed = last.slow.angleTo(q) / 0.1;                   // how fast you really turn, ignoring shivers
      const heavy = !this.gunOut ? 0.02 : pointed ? feel.lag * (braced || this.stockOn > 0.5 ? 0.3 : 1) : 0.03;
      const calm = STOCK.calm[this.save.steady] * (this.stockOn + (braced ? 0.4 * (1 - this.stockOn) : 0)) / (1 + speed * 5);
      const k = 1 - Math.exp(-dt / Math.max(0.0001, heavy + calm));
      last.q.slerp(q, k);
      last.grip.lerp(grip, k);
    } else this.settled = { q: q.clone(), slow: q.clone(), grip: grip.clone() };
    q = this.settled.q.clone();
    grip = this.settled.grip.clone();

    // a bipod resting on something takes over from your hands; the kick still goes on top
    if (pointed && this.gunOut) {
      const rest = BIPOD.solve(this, dt, q, grip, hold);
      if (rest) { q = rest.q; grip = rest.grip; }
    }

    // 5. this gun's kick, springing back
    const s = this.springs, snap = feel.snap;
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      Object.keys(s).forEach(k => {
        const w = s[k];
        w[1] += (-snap * snap * w[0] - 1.7 * snap * w[1]) * h;
        w[0] += w[1] * h;
      });
    }
    q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rise[0], s.side[0], s.twist[0], 'YXZ')));
    const p = grip.sub(hold.applyQuaternion(q)).add(new THREE.Vector3(0, 0, s.back[0]).applyQuaternion(q));

    gun.quaternion.copy(handInv).multiply(q);
    gun.position.copy(p).sub(main.position).applyQuaternion(handInv);
    const from = this.drawFrom;                // just drawn: swing in from the holster
    if (from) {
      from.left -= dt / 0.16;
      if (from.left <= 0) this.drawFrom = null;
      else { const k = from.left * from.left; gun.position.lerp(from.p, k); gun.quaternion.slerp(from.q, k); }
    }
    gun.updateWorldMatrix(true, true);
  },

  // where the gun would sit with its butt in your shoulder; also works out how firmly it is there
  stockPose: function (dt, r, q, hold, braced, eyes) {
    const view = eyes || { p: this.el.camera.el.object3D.position, q: this.el.camera.el.object3D.quaternion };
    const head = view.p.clone();
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(view.q).setY(0).normalize();
    const main = this.rightEl.object3D.position, off = this.leftEl.object3D.position;
    const reach = (braced ? off : main).clone().sub(head).setY(0);
    const facing = reach.length() > 0.12 ? reach.normalize().add(look).normalize() : look;
    this.bodyForward.lerp(facing, 1 - Math.exp(-dt * 6)).normalize();

    // your shoulder goes where your head goes, but ignores small head moves while you are on the stock
    if (!this.anchorHead || this.stockOn < 0.5) this.anchorHead = head.clone();
    else {
      const drift = head.clone().sub(this.anchorHead), far = drift.length();
      if (far > 0.1) this.anchorHead.addScaledVector(drift, (far - 0.1) / far);
    }
    const side = this.mirror();
    const shoulder = this.anchorHead.clone()
      .addScaledVector(new THREE.Vector3().crossVectors(this.bodyForward, new THREE.Vector3(0, 1, 0)).normalize(), side * STOCK.width[this.save.shoulderX]);
    shoulder.y -= STOCK.height[this.save.shoulderY];

    const butt = new THREE.Vector3().fromArray(r.butt);
    butt.z += STOCK.length[this.save.stockLen];
    const free = main.clone().sub(hold.clone().applyQuaternion(q));          // gun origin, not braced
    const buttNow = free.add(butt.clone().applyQuaternion(q));
    const gap = buttNow.clone().sub(shoulder);
    gap.y *= 0.8;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const want = forward.dot(this.bodyForward) > 0.3 ? THREE.MathUtils.clamp((0.25 - gap.length()) / 0.1, 0, 1) : 0;
    this.stockOn += (want - this.stockOn) * Math.min(1, dt * 9);      // eases in and lets go smoothly
    if (this.stockOn < 0.01) { this.pocket = null; return null; }

    // the butt stays planted where you put it and only creeps after your hand, so it steadies the
    // gun without ever dragging the sights away from your eye; a big move lets it slide at once
    const spot = buttNow.clone().sub(this.anchorHead);
    if (!this.pocket) this.pocket = spot.clone();
    const slip = this.pocket.distanceTo(spot) / 0.035;
    const plant = STOCK.plant[this.save.steady] * (braced ? 1 : 0.35) / (1 + slip * slip);
    this.pocket.lerp(spot, 1 - Math.exp(-dt / plant));
    const pivot = this.pocket.clone().add(this.anchorHead);

    // aim along the line from your shoulder to your front hand (or your gun hand)
    const pull = STOCK.pull[this.save.steady];
    const from = (braced ? this.gripLocal.clone() : hold.clone()).sub(butt).applyQuaternion(q).normalize();
    const to = (braced ? off : main).clone().sub(pivot).normalize();
    const seated = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(q);

    // slide the butt up against the shoulder, and never through it into your body
    const along = new THREE.Vector3(0, 0, -1).applyQuaternion(seated);
    const grip = main.clone();
    const depth = grip.clone().add(butt.clone().sub(hold).applyQuaternion(seated)).sub(shoulder).dot(along);
    grip.addScaledVector(along, depth < 0 ? -depth : -Math.min(depth, 0.09) * pull);
    return { q: seated, grip: grip };
  },

  // called for every shot
  recoil: function () {
    const feel = FEEL[this.save.rifle];
    const muzzle = ATTACH.on(this, 'muzzle'), fore = ATTACH.on(this, 'grip'), butt = ATTACH.on(this, 'buttstock');
    let k = (muzzle ? muzzle.kick : 1) * (fore && fore.kick ? fore.kick : 1) * (butt && butt.kick ? butt.kick : 1);
    ['barrel', 'pgrip'].forEach(slot => { const p = ATTACH.on(this, slot); if (p && p.kick) k *= p.kick; });
    k *= this.stockOn > 0.5 ? 0.45 : this.twoHand ? 0.65 : 1;
    if (BIPOD.resting(this)) k *= 0.45;                 // the bipod soaks up much of it
    const jolt = (name, peak) => { this.springs[name][1] += peak * feel.snap * 2.4; };
    const any = () => Math.random() * 2 - 1;
    this.pulse('main', feel.buzz[0], feel.buzz[1]);
    if (this.twoHand) this.pulse('off', feel.buzz[0] * 0.6, feel.buzz[1]);     // your front hand feels it too
    jolt('back', feel.back * k);
    jolt('rise', feel.rise * k * (0.9 + Math.random() * 0.2));
    jolt('side', feel.side * k * any());
    jolt('twist', feel.twist * k * any());
  }
};
