// The start-up screen, fades, and the 5v5 round: both teams wait in their boxes, a countdown runs,
// you pick one primary and one sidearm from the rack, and the round starts by itself.

const PREP_FIRST = 20, PREP_NEXT = 15;      // seconds in the box before the first and later rounds
// where everyone waits, measured from the middle of their own box (x, toward the front)
const BOX_SPOTS = { blue: [[-3.7, 2.3], [-2.5, 1.5], [-3.5, -0.4], [-1.9, -1.4]], red: [[-3.4, 2.2], [-1.7, 1.4], [0, 2.4], [1.7, 1.4], [3.4, 2.2]] };

// ---------- start-up screen on the flat page ----------
const LOADING = {
  begin: performance.now(),
  tick: function (game) {
    const box = document.getElementById('loading');
    if (!box || LOADING.done) return;
    const ready = game.models ? game.models.filter(m => m.getObject3D('mesh')).length : 0, all = RIFLES.length;
    const waited = performance.now() - LOADING.begin;
    const bar = document.getElementById('loadingbar');
    if (bar) bar.style.transform = 'scaleX(' + Math.min(1, 0.12 + 0.88 * Math.min(ready / all, waited / 1400)) + ')';
    if ((ready < all && waited < 12000) || waited < 1600) return;
    LOADING.done = true;
    box.style.opacity = 0;
    setTimeout(() => box.remove(), 700);
  }
};

// ---------- fades inside the headset ----------
const VEIL = {
  setup: function (game) {
    const skin = (color, order) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), new THREE.MeshBasicMaterial({ color: color, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.renderOrder = order;
      m.visible = false;
      document.getElementById('head').object3D.add(m);
      return m;
    };
    game.veil = { black: skin('#000000', 996), red: skin('#7a0c08', 995), level: 0, goal: 0, speed: 2.5, title: null, hold: 0 };
    // the title, for when you put the headset on
    const cv = canvasTexture(1024, 384);
    const draw = () => {
      const g = cv.g;
      g.clearRect(0, 0, 1024, 384);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f1f0ea';
      g.font = 'bold 150px ' + HEAD;
      g.fillText('SNIPE AWAY', 512, 205);
      g.font = 'bold 44px ' + HEAD;
      g.fillStyle = '#c4934a';
      if ('letterSpacing' in g) g.letterSpacing = '18px';
      g.fillText('BETA', 521, 78);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
      cv.tex.needsUpdate = true;
    };
    draw();
    redraws.push(draw);
    const title = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.5625), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    title.renderOrder = 998;
    title.visible = false;
    game.el.object3D.add(title);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.006), new THREE.MeshBasicMaterial({ color: '#c4934a', transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    line.renderOrder = 998;
    line.position.y = -0.21;
    title.add(line);
    game.veil.title = title;
    game.veil.line = line;
    game.el.addEventListener('enter-vr', () => { if (!game.veil.seen) { game.veil.seen = true; VEIL.intro(game); } });
  },

  intro: function (game) {
    Object.assign(game.veil, { level: 1, goal: 0, hold: 2.2, showing: 2.2, speed: 1.4 });
  },

  // go black at once, then fade back in (used for every jump between places)
  cut: function (game) { if (game.veil && !game.veil.hold) Object.assign(game.veil, { level: 1, goal: 0, speed: 2.8 }); },

  tick: function (game, delta) {
    const v = game.veil, dt = Math.min(delta, 50) / 1000;
    if (!v) return;
    if (v.hold > 0) v.hold = Math.max(0, v.hold - dt);
    else v.level += Math.sign(v.goal - v.level) * Math.min(Math.abs(v.goal - v.level), dt * v.speed);
    v.black.visible = v.level > 0.004;
    v.black.material.opacity = v.level;
    game.hurt = Math.max(0, (game.hurt || 0) - dt * 1.1);
    v.red.visible = game.hurt > 0.01;
    v.red.material.opacity = game.hurt * 0.4;
    if (v.showing === undefined) return;
    const gone = v.showing <= 0, t = v.title;
    v.showing = Math.max(0, v.showing - dt);
    t.visible = v.line.visible = !(gone && v.level < 0.02);
    if (!t.visible) { v.showing = undefined; return; }
    const shown = 2.2 - v.showing;
    t.material.opacity = Math.min(1, shown * 3) * Math.min(1, v.level * 1.6);
    v.line.material.opacity = t.material.opacity;
    v.line.scale.x = 0.04 + 0.96 * Math.min(1, shown / 1.9);
    if (shown < 0.5 || !v.placed) {             // settle in front of wherever you are looking, then stay put
      v.placed = true;
      const head = game.el.camera.getWorldPosition(new THREE.Vector3()), look = game.el.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      t.position.copy(head).addScaledVector(look, 1.9);
      t.rotation.set(0, Math.atan2(-look.x, -look.z), 0);
    }
  },

  parts: game => game.veil ? [game.veil.black, game.veil.red, game.veil.title] : []
};

// ---------- the weapon rack in your box ----------
// gun, height, place along the wall
const RACK_SPOTS = [[0, 1.86, 0.2], [1, 1.5, 0.2], [7, 1.14, 0], [2, 1.86, 1.95], [3, 1.5, 1.75], [4, 1.6, -1.75], [5, 1.6, -2.25], [6, 1.6, -2.75], [8, 1.12, 1.75], [9, 2.16, 1.95]];

const RACK = {
  build: function (game, room) {
    const root = new THREE.Group(), s = new Sculpt(), X = 4.97;
    room.object3D.add(root);
    s.slab(X, 1.5, 0.72, 0.06, 1.24, 3.5, '#33363a', 0, 0, 0, 0.012);
    s.slab(X, 1.5, -2.25, 0.06, 1.24, 1.7, '#33363a', 0, 0, 0, 0.012);
    for (let y = 0.98; y < 2.1; y += 0.09) { s.box(X - 0.034, y, 0.72, 0.012, 0.02, 3.42, '#26282b'); s.box(X - 0.034, y, -2.25, 0.012, 0.02, 1.62, '#26282b'); }
    s.slab(X - 0.12, 0.9, -0.3, 0.3, 0.05, 5.7, '#5d4a33');                    // wooden ledge below
    [-3.0, -1.2, 0.7, 2.4].forEach(z => s.slab(X - 0.1, 0.45, z, 0.22, 0.86, 0.06, '#3c3f43'));
    const spots = RACK_SPOTS.map(([i, y, z]) => {
      const r = RIFLES[i];
      if (r.pistol) s.slab(X - 0.07, y - 0.012 - 0.02, z - 0.045, 0.1, 0.012, 0.02, '#7d8288');
      else [-0.33, 0.13].forEach(dz => { s.slab(X - 0.075, y - 0.045, z + dz, 0.1, 0.014, 0.02, '#7d8288'); s.slab(X - 0.125, y - 0.025, z + dz, 0.012, 0.05, 0.02, '#7d8288'); });
      const plate = panel(1.04, 0.2, {});
      plate.mesh.scale.setScalar(0.25);
      plate.mesh.position.set(X - 0.04, y - (r.pistol ? 0.15 : 0.145), z - (r.pistol ? 0.02 : 0.1));
      plate.mesh.rotation.y = -Math.PI / 2;
      plate.setAttribute('value', r.name);
      root.add(plate.mesh);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, r.pistol ? 0.2 : 0.24, r.pistol ? 0.34 : 1.2));
      box.position.set(X - 0.09, y, z - (r.pistol ? 0.03 : 0.22));
      box.visible = false;
      root.add(box);
      const spot = { i: i, y: y, z: z, holder: new THREE.Group(), plate: plate.mesh, copy: null };
      spot.holder.position.set(X - 0.085, y, z);
      root.add(spot.holder);
      // pointing at it and pulling the trigger puts it straight in its holster
      game.buttons.push({ mesh: box, action: () => { if (!spot.holder.visible) return; game.setSlot(i); game.freshGun(i); SFX.holster(game, slotOf(i), false); RACK.show(game); } });
      return spot;
    });
    root.add(s.mesh());
    [['PRIMARY', 0.72], ['SIDEARM', -2.25]].forEach(([text, z]) => {
      const p = panel(1.8, 0.32, {});
      p.mesh.scale.setScalar(0.28);
      p.mesh.position.set(X - 0.035, 2.2, z);
      p.mesh.rotation.y = -Math.PI / 2;
      p.setAttribute('value', text);
      root.add(p.mesh);
    });
    game.rack = {
      root: root, spots: spots,
      // guns within a hand's reach: [how close, which]
      near: at => game.inLobby || game.inArena ? [] : spots.filter(s => s.holder.visible).map(s => {
        const a = s.holder.localToWorld(new THREE.Vector3(0, 0, 0.05)), b = s.holder.localToWorld(new THREE.Vector3(0, 0, RIFLES[s.i].pistol ? -0.1 : -0.5));
        return [new THREE.Line3(a, b).closestPointToPoint(at, true, new THREE.Vector3()).distanceTo(at) / 0.2, s.i];
      })
    };
  },

  // everything you own hangs here, except the two you are carrying
  show: function (game) {
    if (!game.rack) return;
    game.rack.spots.forEach(s => {
      if (!s.copy && game.save.owned.includes(s.i)) {
        s.copy = game.gunCopy(s.i);
        if (s.copy) s.holder.add(s.copy);
      }
      s.plate.visible = game.save.owned.includes(s.i);
      s.holder.visible = !!s.copy && s.plate.visible && game.loadout[slotOf(s.i)] !== s.i;
    });
  }
};

// ---------- rounds (mixed into the game component) ----------
const MATCH = {
  takeFromRack: function (i, hand) {
    if (hand === 'off' && this.offBusy()) return false;
    const spot = this.rack.spots.find(s => s.i === i), o = spot.holder;
    const from = { p: o.getWorldPosition(new THREE.Vector3()), q: o.getWorldQuaternion(new THREE.Quaternion()) };
    if (this.gunOut) this.stow();
    this.setSlot(i);
    if (hand === 'off') this.swapHands();
    this.freshGun(i);
    this.wield(i);
    this.sticky = !this.holdToCarry();
    this.drawFrom = { left: 1, p: this.rightEl.object3D.worldToLocal(from.p), q: this.rightEl.object3D.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(from.q) };
    SFX.holster(this, slotOf(i), true);
    this.pulse('main', 0.55, 45);
    RACK.show(this);
    return true;
  },

  startMatch: function (target) {
    this.match = { target: target, blue: 0, red: 0, round: 0 };
    this.lastResult = null;
    this.playing = false;
    this.prep(PREP_FIRST);
  },

  // both teams in their boxes, clock running
  prep: function (seconds) {
    this.match.round++;
    this.phase = 'prep';
    this.playing = false;
    this.me.hp = 100;
    this.stock = GEAR.grenades(this);
    this.medUsed = false;
    this.stimsUsed = 0;
    FPBODY.restock(this);
    RAGDOLL.clear();
    RAGDOLL.warm(this.bots);
    const placed = { blue: 0, red: 0 };
    this.bots.forEach(b => {
      const side = b.team === 'blue' ? 1 : -1, [x, f] = BOX_SPOTS[b.team][placed[b.team]++];
      b.alive = true;
      b.hp = 100;
      b.el.object3D.position.set(x, ROOM.y, side * (ROOM.z - f));
    });
    this.goRoom();
    this.refill();
    RACK.show(this);
    this.prepEnds = performance.now() + seconds * 1000;
    this.prepLeft = seconds;
    this.lastScreens = 0;
    this.refresh();
  },

  // the countdown is over: everyone onto the roofs
  start: function () {
    if (this.playing) return;
    if (!this.match) { this.startMatch(3); return; }
    if (this.match.mode === 'ffa') { this.ffaStart(); return; }
    const now = performance.now();
    this.phase = 'live';
    this.playing = true;
    this.inArena = true;
    this.inLobby = false;
    this.me.hp = 100;
    this.roundStart = now;
    this.field = FIELDS.roofs(this);
    BOTS.clear();
    this.bots.forEach((b, i) => {
      b.alive = true;
      b.hp = 100;
      b.el.object3D.position.set(b.x, 0, b.team === 'blue' ? 19 : -19);
      b.el.object3D.rotation.y = b.team === 'blue' ? Math.PI : 0;
      BOTS.reset(b, now, i, this.save.botSkill || 'Veteran', 5000 + Math.random() * 2000);
    });
    this.teleport(0, 0, 20);
    this.refill();
    this.lastScreens = 0;
    this.refresh();
  },

  matchTick: function () {
    if (this.phase !== 'prep') return;
    const left = (this.prepEnds - performance.now()) / 1000, whole = Math.max(0, Math.ceil(left));
    if (left < 0.4 && this.veil) Object.assign(this.veil, { goal: 1, speed: 3.5 });
    if (whole !== this.prepLeft) {
      this.prepLeft = whole;
      this.lastScreens = 0;                        // the wall clocks change on the second
      RACK.show(this);                             // guns that were still loading appear as they arrive
      if (whole <= 3 && whole > 0) { SFX.click(this, 900, 0.35); this.pulse('main', 0.3, 40); this.pulse('off', 0.3, 40); }
    }
    if (left <= 0) this.start();
  }
};
