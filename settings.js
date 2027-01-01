// Settings menu, left/right handedness, height calibration, crouch and prone, hand tracking.

const STICK = [{ name: 'Low', dead: 0.3, turn: 1.4 }, { name: 'Medium', dead: 0.15, turn: 2 }, { name: 'High', dead: 0.08, turn: 2.8 }];
const STANCES = ['Standing', 'Crouched', 'Prone'];
const tipBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.698);

const SETTINGS = {
  defaults: { lefty: false, height: 0, lift: 0, crouchButton: true, handTracking: false, throwPower: 1, softFlash: false, stick: 1, snap: 30,
    stock: true, steady: 2, shoulderY: 1, shoulderX: 1, stockLen: 1, gunAngle: 0 },

  // ---------- menu ----------
  build: function (game) {
    game.menu = make(game.el, 'entity', { visible: false });
    make(game.menu, 'plane', { width: 1.75, height: 1.95, color: '#14171a', material: 'shader: flat', position: '0 -0.05 -0.01' });
    game.menuStats = game.button(game.menu, 0, 0.62, 0, 1.6, 0.46, '', null, true, 44);
    const sv = game.save, onoff = v => v ? 'On' : 'Off';
    const pages = {
      GAME: [
        [() => 'Turning: ' + (sv.smooth ? 'Smooth' : 'Snap'), () => { sv.smooth = !sv.smooth; }],
        [() => 'Move speed: ' + (sv.fast ? 'Fast' : 'Normal'), () => { sv.fast = !sv.fast; }],
        [() => 'Stick feel: ' + STICK[sv.stick].name, () => { sv.stick = (sv.stick + 1) % STICK.length; }],
        [() => 'Snap angle: ' + sv.snap, () => { sv.snap = sv.snap === 45 ? 15 : sv.snap + 15; }],
        [() => 'Sound: ' + onoff(sv.sound), () => { sv.sound = !sv.sound; }],
        [() => 'Back to bunker', () => { game.toggleMenu(); game.leave(); }]
      ],
      HANDS: [
        [() => 'Dominant: ' + (sv.lefty ? 'Left' : 'Right'), () => { sv.lefty = !sv.lefty; SETTINGS.hands(game); }],
        [() => 'Gun angle: ' + (sv.gunAngle > 0 ? '+' : '') + sv.gunAngle + ' deg', () => { sv.gunAngle = GUN_ANGLES[(GUN_ANGLES.indexOf(sv.gunAngle) + 1) % GUN_ANGLES.length]; }],
        [() => 'Throw strength: ' + THROW_POWER[sv.throwPower].name, () => { sv.throwPower = (sv.throwPower + 1) % THROW_POWER.length; }],
        [() => 'Flash: ' + (sv.softFlash ? 'Reduced' : 'Full'), () => { sv.softFlash = !sv.softFlash; }],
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
      const b = game.button(game.menu, (i - 1.5) * 0.42, 0.22, 0, 0.4, 0.18, name, () => { game.menuPage = name; refresh(); }, true);
      b.page = name;
      return b;
    });
    for (let k = 0; k < 6; k++) {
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
    const lefty = game.save.lefty, m = lefty ? -1 : 1;
    const want = [[game.rightEl, lefty ? 'left' : 'right'], [game.leftEl, lefty ? 'right' : 'left']];
    want.forEach(([el, hand]) => {
      const now = el.getAttribute('meta-touch-controls');
      if (now && now.hand === hand) return;
      el.removeAttribute('meta-touch-controls');
      el.setAttribute('meta-touch-controls', { hand: hand, model: false });
    });
    game.myHands.forEach(h => { h.group.scale.x = m; });
    game.wristScreen.scale.x = m;                           // so the writing is not backwards
    game.arms.forEach((arm, i) => { arm.side = (i ? 1 : -1) * m; });
    game.seatGunHand();
    if (game.twoHand) game.holdForend();
    if (game.body) {
      game.body.mags.position.x = 0.235 * m;               // magazines on your free-hand side
      game.body.med.position.x = -0.235 * m;
      NADE.place(game, 1, lefty);
    }
  },

  // ---------- height and stance ----------
  eye: function (game) {          // real headset height above your floor
    return game.el.camera.el.object3D.position.y;
  },

  calibrate: function (game, height) {
    const real = SETTINGS.eye(game);
    if (real < 0.9) { game.say('Stand up straight, then recalibrate'); return; }
    game.save.height = height || +real.toFixed(2);
    game.save.lift = game.save.height - real;
    game.stance = 0;
    SETTINGS.settle(game);
    game.say('Height set to ' + game.save.height.toFixed(2) + ' m');
  },

  // rig height = floor + calibration - how far you are crouched
  settle: function (game) {
    game.rig.object3D.position.y = game.floorY + game.save.lift - game.drop;
  },

  cycleStance: function (game) {
    if (!game.save.crouchButton || game.menuOpen) return;
    game.stance = (game.stance + 1) % 3;
    game.say(STANCES[game.stance]);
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
      const role = () => (side === 'left') === game.save.lefty ? 'main' : 'off';
      el.addEventListener('pinchstarted', () => {
        if (!game.save.handTracking) return;
        if (role() === 'main') { if (!NADE.grip(game, 'main')) game.mainDown(); }
        else if (!game.mainHandAction('off')) { state.gripping = true; game.offGrip(); }
      });
      el.addEventListener('pinchended', () => {
        if (!game.save.handTracking) return;
        if (role() === 'main') NADE.release(game, 'main');
        else if (state.gripping) { state.gripping = false; game.offRelease(); }
      });
      return state;
    });
  },

  track: function (game) {
    game.tracked.forEach(t => {
      const hand = t.el.components['hand-tracking-controls'];
      if (!hand || !hand.hasPoses || !hand.wristObject3D) return;
      // A-Frame reports the wrist in headset space, which is the same as inside the rig
      const role = (t.side === 'left') === game.save.lefty ? game.rightEl : game.leftEl;
      role.object3D.position.copy(hand.wristObject3D.position);
      // tip it back so a straight wrist aims the gun straight
      role.object3D.quaternion.copy(hand.wristObject3D.quaternion).multiply(tipBack);
    });
  }
};
