// Settings menu, left/right handedness, height calibration, crouch and prone, hand tracking.

const STICK = [{ name: 'Low', dead: 0.3, turn: 1.4 }, { name: 'Medium', dead: 0.15, turn: 2 }, { name: 'High', dead: 0.08, turn: 2.8 }];
const STANCES = ['Standing', 'Crouched', 'Prone'];
const tipBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.698);

const SETTINGS = {
  defaults: { lefty: false, height: 0, lift: 0, crouchButton: true, handTracking: false, throwPower: 1, softFlash: false, tapGrip: false, stick: 1, snap: 30,
    stock: true, steady: 2, shoulderY: 1, shoulderX: 1, stockLen: 1, gunAngle: 0, haptics: 2, buzzLength: 1, thermal: 0, semi: false,
    vol: { mine: 1, others: 1, mech: 1, reload: 1, steps: 1, flyby: 1, ambience: 1, echo: 1, ui: 1 } },

  // ---------- menu ----------
  build: function (game) {
    game.menu = make(game.el, 'entity', { visible: false });
    make(game.menu, 'plane', { width: 1.75, height: 2.08, color: '#14171a', material: 'shader: flat', position: '0 -0.11 -0.01' });
    game.menuStats = game.button(game.menu, 0, 0.62, 0, 1.6, 0.46, '', null, true, 44);
    const version = panel(0.6, 0.11, { clear: true, size: 17 });
    version.mesh.position.set(0.55, -1.085, 0.002);
    game.menu.object3D.add(version.mesh);
    version.setAttribute('value', 'SNIPE AWAY - BETA v' + GAME_VERSION);
    const sv = game.save, onoff = v => v ? 'On' : 'Off';
    const pages = {
      GAME: [
        [() => 'Turning: ' + (sv.smooth ? 'Smooth' : 'Snap'), () => { sv.smooth = !sv.smooth; }],
        [() => 'Move speed: ' + (sv.fast ? 'Fast' : 'Normal'), () => { sv.fast = !sv.fast; }],
        [() => 'Stick feel: ' + STICK[sv.stick].name, () => { sv.stick = (sv.stick + 1) % STICK.length; }],
        [() => 'Snap angle: ' + sv.snap, () => { sv.snap = sv.snap === 45 ? 15 : sv.snap + 15; }],
        [() => 'Sound: ' + onoff(sv.sound), () => { sv.sound = !sv.sound; }],
        [() => 'Vibration: ' + ['Off', 'Soft', 'Full'][sv.haptics], () => { sv.haptics = (sv.haptics + 1) % 3; game.pulse('main', 0.7, 60); }],
        [() => 'FPS readout: ' + onoff(!sv.hideFps), () => { sv.hideFps = !sv.hideFps; }],
        [() => 'Wrist screen: ' + onoff(!sv.hideWrist), () => { sv.hideWrist = !sv.hideWrist; }],
        [() => 'Back to bunker', () => { game.toggleMenu(); game.leave(); }]
      ],
      HANDS: [
        [() => 'Dominant: ' + (sv.lefty ? 'Left' : 'Right'), () => { sv.lefty = !sv.lefty; SETTINGS.hands(game); }],
        [() => 'Carry guns: ' + (sv.tapGrip ? 'Tap grip' : 'Hold grip'), () => { sv.tapGrip = !sv.tapGrip; game.sticky = game.gunOut; }],
        [() => 'Gun angle: ' + (sv.gunAngle > 0 ? '+' : '') + sv.gunAngle + ' deg', () => { sv.gunAngle = GUN_ANGLES[(GUN_ANGLES.indexOf(sv.gunAngle) + 1) % GUN_ANGLES.length]; }],
        [() => 'Throw strength: ' + THROW_POWER[sv.throwPower].name, () => { sv.throwPower = (sv.throwPower + 1) % THROW_POWER.length; }],
        [() => 'Flash: ' + (sv.softFlash ? 'Reduced' : 'Full'), () => { sv.softFlash = !sv.softFlash; }],
        [() => 'Buzz length: ' + ['Short', 'Normal', 'Long'][sv.buzzLength], () => { sv.buzzLength = (sv.buzzLength + 1) % 3; game.pulse('main', 0.7, 60); }],
        [() => 'Hand tracking (beta): ' + onoff(sv.handTracking), () => { sv.handTracking = !sv.handTracking; }]
      ],
      STOCK: [
        [() => 'Virtual stock: ' + onoff(sv.stock), () => { sv.stock = !sv.stock; }],
        [() => 'Stabilising: ' + STEADY_NAMES[sv.steady], () => { sv.steady = (sv.steady + 1) % STEADY_NAMES.length; }],
        [() => 'Shoulder height: ' + SHOULDER_Y[sv.shoulderY], () => { sv.shoulderY = (sv.shoulderY + 1) % 3; }],
        [() => 'Shoulder width: ' + SHOULDER_X[sv.shoulderX], () => { sv.shoulderX = (sv.shoulderX + 1) % 3; }],
        [() => 'Stock length: ' + STOCK_LENGTH[sv.stockLen], () => { sv.stockLen = (sv.stockLen + 1) % 3; }],
        [() => 'Two-hand assist: ' + OFFHAND[sv.offhand].name, () => { sv.offhand = (sv.offhand + 1) % OFFHAND.length; }]
      ],
      BODY: [
        [() => 'Height: ' + (sv.height ? sv.height.toFixed(2) + ' m' : 'As measured'), () => {}],
        [() => 'Recalibrate (stand up)', () => { SETTINGS.calibrate(game, sv.height || 0); }],
        [() => 'Shorter', () => { SETTINGS.calibrate(game, Math.max(1.2, (sv.height || SETTINGS.eye(game)) - 0.05)); }],
        [() => 'Taller', () => { SETTINGS.calibrate(game, Math.min(2.1, (sv.height || SETTINGS.eye(game)) + 0.05)); }],
        [() => 'Crouch button: ' + onoff(sv.crouchButton), () => { sv.crouchButton = !sv.crouchButton; game.stance = 0; }],
        [() => 'Use my real height', () => { sv.height = 0; sv.lift = 0; SETTINGS.settle(game); }]
      ]
    };
    // a slider per kind of sound: each press steps it up, then round to off
    const STEPS = [0, 0.25, 0.5, 0.75, 1, 1.25];
    pages.SOUND = MIXER.map(([key, label]) => {
      const level = () => { const v = (sv.vol || {})[key]; return v === undefined ? 1 : v; };
      return [() => label + ': ' + Math.round(level() * 100) + '%', () => { sv.vol = Object.assign({}, sv.vol, { [key]: STEPS[(STEPS.indexOf(level()) + 1) % STEPS.length] }); }];
    });
    // how this gun sits in your hands: each press moves one step, wrapping round
    const grip = (key, label, reach) => [
      () => { const v = gripTweak(sv, sv.rifle)[key]; return label + ': ' + (v > 0 ? '+' : '') + v; },
      () => {
        const now = gripTweak(sv, sv.rifle);
        now[key] = now[key] >= reach ? -reach : now[key] + 1;
        sv.grip = Object.assign({}, sv.grip, { [sv.rifle]: now });
        game.seatGunHand();
        if (game.twoHand) game.holdForend();
      }];
    pages.GRIP = [
      grip('up', 'Hand up / down', 3), grip('depth', 'Hand back / fwd', 3), grip('wrist', 'Wrist angle', 3), grip('wrap', 'Finger wrap', 2),
      grip('support', 'Support hand fwd', 3), grip('gun', 'Gun fwd / back', 3),
      [() => 'Reset ' + RIFLES[sv.rifle].name, () => { sv.grip = Object.assign({}, sv.grip, { [sv.rifle]: {} }); game.seatGunHand(); if (game.twoHand) game.holdForend(); }]
    ];
    game.menuPage = 'GAME';
    const slots = [];
    const refresh = () => {
      tabs.forEach(t => t.setAttribute('value', (t.page === game.menuPage ? '> ' + t.page + ' <' : t.page)));
      slots.forEach((slot, k) => {
        const item = pages[game.menuPage][k];
        slot.setAttribute('value', item ? item[0]() : '');
        slot.mesh.visible = !!item;
      });
    };
    const tabs = Object.keys(pages).map((name, i) => {
      const b = game.button(game.menu, (i - 2.5) * 0.286, 0.22, 0, 0.275, 0.18, name, () => { game.menuPage = name; refresh(); }, true);
      b.page = name;
      return b;
    });
    for (let k = 0; k < 9; k++) {
      slots.push(game.button(game.menu, k % 2 ? 0.42 : -0.42, -0.08 - 0.26 * Math.floor(k / 2), 0, 0.8, 0.22, '', () => {
        const item = pages[game.menuPage][k];
        if (!item) return;
        item[1]();
        game.store();
        refresh();
      }, true));
    }
    game.refreshMenu = refresh;
    refresh();
  },

  // ---------- handedness: the gun always lives on the "main" controller entity ----------
  hands: function (game) {
    const lefty = game.save.lefty, m = lefty ? -1 : 1, body = game.body;
    if (game.gunHand !== (lefty ? 'left' : 'right')) game.swapHands();
    (lefty ? game.handR : game.handL).group.add(game.wristScreen);      // the screen on one wrist, your watch on the other
    game.seatGunHand();
    if (game.twoHand) game.holdForend();
    if (!body) return;
    (lefty ? game.handL : game.handR).group.add(body.watch);
    body.mags.position.set(0.198 * m, -0.6, 0.02);                      // magazines on your free-hand hip
    body.med.position.set(-0.19 * m, -0.5, 0.25);                       // medicine on the belt, holster side
    body.med.rotation.set(-0.14, -0.3 * m, 0, 'YXZ');
    NADE.place(game, 1, lefty);
    body.heavy = body.gun = null;                                        // sew everything again, mirrored
  },

  // ---------- height and stance ----------
  eye: function (game) {          // real headset height above your floor
    return game.el.camera.el.object3D.position.y;
  },

  calibrate: function (game, height) {
    const real = SETTINGS.eye(game);
    if (real < 0.9) { game.deny(); return; }
    game.save.height = height || +real.toFixed(2);
    game.save.lift = game.save.height - real;
    game.stance = 0;
    SETTINGS.settle(game);
  },

  // rig height = floor + calibration - how far you are crouched
  settle: function (game) {
    game.rig.object3D.position.y = game.floorY + game.save.lift - game.drop;
  },

  cycleStance: function (game) {
    if (!game.save.crouchButton || game.menuOpen) return;
    game.stance = (game.stance + 1) % 3;
    SFX.touch(game, 260, 0.3);
  },

  tick: function (game, time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const standing = game.save.height || Math.max(1.2, SETTINGS.eye(game));
    // never push your eyes under the floor, even if you also crouch for real
    const target = [0, standing * 0.47, standing - 0.42][game.stance];
    const most = Math.max(0, SETTINGS.eye(game) + game.save.lift - 0.25);
    const goal = Math.min(target, most);
    const step = Math.min(Math.abs(goal - game.drop), dt * 1.8);     // smooth, no jumps
    if (step > 0.0001) game.drop += Math.sign(goal - game.drop) * step;
    SETTINGS.settle(game);
    if (game.save.handTracking) SETTINGS.track(game);
  },

  // ---------- hand tracking (beta): your real hands drive the same two controller entities ----------
  setupTracking: function (game) {
    game.tracked = ['left', 'right'].map(side => {
      const el = make(game.rig, 'entity', { 'hand-tracking-controls': `hand: ${side}; modelStyle: dots; modelOpacity: 0.35` });
      const state = { side: side, el: el, here: false };
      const role = () => side === game.gunHand ? 'main' : 'off';
      el.addEventListener('pinchstarted', () => {
        if (!game.save.handTracking) return;
        if (role() === 'main') { if (!(game.gunOut && !game.grabbable('main').length) && game.gripDown('main')) state.gripping = true; else game.mainDown(); }
        else if (!game.mainHandAction('off')) { state.gripping = true; if (!game.gripDown('off')) game.act('grip'); }
      });
      el.addEventListener('pinchended', () => {
        if (!game.save.handTracking) return;
        game.autoHeld = false;
        if (state.gripping) { state.gripping = false; game.gripUp(role()); }
      });
      return state;
    });
  },

  track: function (game) {
    game.tracked.forEach(t => {
      const hand = t.el.components['hand-tracking-controls'];
      if (!hand || !hand.hasPoses || !hand.wristObject3D) return;
      // A-Frame reports the wrist in headset space, which is the same as inside the rig
      const role = game.roleEl(t.side);
      role.object3D.position.copy(hand.wristObject3D.position);
      SETTINGS.readFingers(game, role === game.leftEl ? 'off' : 'main', hand.jointPoses);
      // tip it back so a straight wrist aims the gun straight
      role.object3D.quaternion.copy(hand.wristObject3D.quaternion).multiply(tipBack);
    });
  },

  // how far each of your real fingers is bent, from the headset's 25 hand joints
  readFingers: function (game, role, poses) {
    if (!poses) return;
    const at = j => new THREE.Vector3(poses[j * 16 + 12], poses[j * 16 + 13], poses[j * 16 + 14]);
    const total = joints => {
      let sum = 0;
      for (let k = 2; k < joints.length; k++) {
        sum += at(joints[k - 1]).sub(at(joints[k - 2])).angleTo(at(joints[k]).sub(at(joints[k - 1])));
      }
      return sum;
    };
    const curl = [[5, 6, 7, 8, 9], [10, 11, 12, 13, 14], [15, 16, 17, 18, 19], [20, 21, 22, 23, 24]].map(f => THREE.MathUtils.clamp(total(f) / 2.7, 0, 1.4));
    curl.push(THREE.MathUtils.clamp((total([1, 2, 3, 4]) - 0.4) / 1.35, 0, 1));     // thumb
    (game.realCurl = game.realCurl || {})[role] = curl;
  }
};
