// The final kill cam. While a round runs, the last few seconds of everyone's movement are kept. When the round
// is decided they are played back from behind the winning shooter's sights, then everyone goes to the loadout room.
// Also here: the choice an eliminated player gets between watching and waiting in the loadout room.

const CAM_KEEP = 4.6;          // seconds remembered
const CAM_LEAD = 3.4;          // seconds shown before the final shot
const CAM_TAIL = 1.7;          // and after it
const CAM_BOARD = 5;           // seconds the winner's board stays up afterwards

const KILLCAM = {
  // your own stand-in: nobody sees it live, but a replay needs a body where you were
  camGhost: function () {
    if (!this.ghost) {
      const group = new THREE.Group(), mesh = RIG.make(2, 'blue', false, '#3d5a80');
      group.add(mesh);
      group.visible = false;
      this.el.object3D.add(group);
      this.ghost = { group: group, mesh: mesh };
    }
    return this.ghost;
  },

  camReset: function () {
    this.tape = [];
    this.tapeShots = [];
    this.tapeDeaths = [];
    this.replay = null;
    this.taped = 0;
    if (this.ghost) this.ghost.group.visible = false;
    if (this.camLabel) this.camLabel.visible = false;
  },

  camActors: function () { return this.bots.map(b => b.el.object3D).concat(this.camGhost().group); },

  // thirty times a second: where everyone is and how their bodies are bent
  camRecord: function (dt) {
    const now = performance.now(), ghost = this.camGhost();
    if (this.me.alive && !this.spectating && this.inArena) {
      const eye = this.el.camera.getWorldPosition(new THREE.Vector3());
      const f = this.el.camera.getWorldDirection(new THREE.Vector3());
      ghost.group.position.set(eye.x, this.floorY, eye.z);
      ghost.group.rotation.y = Math.atan2(f.x, f.z);
      const low = Math.max(0, Math.min(1, (1.5 - (eye.y - this.floorY)) / 0.45));
      RIG.animate(ghost.mesh, { ground: WOODS.height, aim: this.gunOut ? 1 : 0, crouch: low, pitch: Math.asin(Math.max(-1, Math.min(1, f.y))), look: { yaw: 0, pitch: 0 } }, dt);
    }
    if (now - this.taped < 32) return;
    this.taped = now;
    const grab = (group, alive) => {
      const rig = group.children[0].userData.rig, M = new Float32Array(rig.M.length * 16), J = new Float32Array(47);
      rig.M.forEach((m, i) => M.set(m.elements, i * 16));
      rig.J.forEach((j, i) => J.set([j.x, j.y, j.z], i * 3));
      return { alive: alive, x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, M: M, J: J, gun: rig.gun.map(v => v.clone()) };
    };
    this.tape.push({ t: now, who: this.bots.map(b => grab(b.el.object3D, b.alive)).concat(grab(ghost.group, this.me.alive && !this.spectating)) });
    while (this.tape.length && now - this.tape[0].t > CAM_KEEP * 1000) this.tape.shift();
    this.tapeShots = this.tapeShots.filter(s => now - s.t < CAM_KEEP * 1000);
  },

  camShot: function (from, to) { if (this.tapeShots && this.playing) this.tapeShots.push({ t: performance.now(), from: from.clone(), to: to.clone() }); },

  camIndex: function (p) { return p === this.me ? this.bots.length : this.bots.indexOf(p); },

  // someone fell. remembered so the replay can drop them again at the right moment
  camDeath: function (victim, killer, hit, body) {
    if (!this.tapeDeaths) return;
    this.tapeDeaths.push({ t: performance.now(), who: this.camIndex(victim), by: this.camIndex(killer), hit: hit, body: body });
  },

  // one pose from the tape onto a body
  camPose: function (group, a, b, k) {
    const mesh = group.children[0], rig = mesh.userData.rig;
    group.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    group.rotation.y = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * k;
    rig.M.forEach((m, i) => { for (let e = 0; e < 16; e++) m.elements[e] = a.M[i * 16 + e] + (b.M[i * 16 + e] - a.M[i * 16 + e]) * k; });
    rig.J.forEach((j, i) => j.set(a.J[i * 3] + (b.J[i * 3] - a.J[i * 3]) * k, a.J[i * 3 + 1] + (b.J[i * 3 + 1] - a.J[i * 3 + 1]) * k, a.J[i * 3 + 2] + (b.J[i * 3 + 2] - a.J[i * 3 + 2]) * k));
    rig.gun.forEach((v, i) => v.lerpVectors(a.gun[i], b.gun[i], k));
  },

  camStart: function () {
    const last = this.tapeDeaths[this.tapeDeaths.length - 1];
    if (!last || this.tape.length < 12) return false;
    const T = last.t, from = Math.max(this.tape[0].t, T - CAM_LEAD * 1000);
    const deaths = this.tapeDeaths.filter(d => d.t >= from);
    deaths.forEach(d => { if (d.body) RAGDOLL.remove(d.body); d.body = null; d.done = false; });
    this.tapeShots.forEach(s => { s.done = false; });
    // from the shooter's eyes, if they were still standing; otherwise from over the fallen one's shoulder
    const final = this.tape[this.tape.length - 1].who;
    const shooter = last.by >= 0 && last.by !== last.who && final[last.by].alive ? last.by : -1;
    const K = final[shooter >= 0 ? shooter : last.who], V = final[last.who];
    this.replay = { t: from, from: from, T: T, deaths: deaths, last: last, shooter: shooter, near: false, snap: true, eye: new THREE.Vector3(),
      yaw: shooter >= 0 ? Math.atan2(V.x - K.x, V.z - K.z) : K.yaw, range: Math.hypot(V.x - K.x, V.z - K.z) };
    // you are a passenger from here until the next round
    if (!this.spectating) { FPBODY.cancel(this); this.letGo(); }
    this.spectating = true;
    this.inArena = false;
    this.menuOpen = false;
    this.menu.object3D.visible = false;
    this.autoHeld = false;
    this.ffaShowSelf(false);
    if (this.specLabel) this.specLabel.visible = false;
    const name = i => i === this.bots.length ? 'YOU' : this.bots[i].name.toUpperCase();
    this.camBanner('FINAL KILL', shooter >= 0 ? name(shooter) + '  eliminated  ' + name(last.who) : name(last.who) + '  ELIMINATED');
    if (this.veil) Object.assign(this.veil, { level: 1, goal: 0, speed: 2.4 });
    return true;
  },

  camTick: function (dt) {
    const r = this.replay;
    const slow = r.t > r.T - 550 && r.t < r.T + 350;
    r.t += dt * 1000 * (slow ? 0.35 : 1);
    const tape = this.tape, at = Math.min(r.t, tape[tape.length - 1].t);
    let i = 1;
    while (i < tape.length - 1 && tape[i].t < at) i++;
    const a = tape[i - 1], b = tape[i], k = Math.max(0, Math.min(1, (at - a.t) / Math.max(1, b.t - a.t)));
    const groups = this.camActors();
    const down = new Set(r.deaths.filter(d => d.done).map(d => d.who));
    groups.forEach((g, n) => {
      g.visible = b.who[n].alive || r.deaths.some(d => d.who === n && !d.done);
      if (down.has(n)) g.visible = false;
      if (!g.visible) return;
      // the frames after a death were taped without them: hold their last living pose
      let j = i;
      while (j > 1 && !tape[j].who[n].alive) j--;
      this.camPose(g, j === i ? a.who[n] : tape[j - 1].who[n], tape[j].who[n], j === i ? k : 1);
      if (n === r.shooter && !r.near) g.children[0].userData.rig.M[RIG.B.head].makeScale(0, 0, 0);      // not looking out through their own helmet
      RIG.commit(g.children[0]);
    });
    r.deaths.forEach(d => {
      if (d.done || r.t < d.t) return;
      d.done = true;
      const g = groups[d.who];
      RAGDOLL.spawn(this.el.object3D, { el: { object3D: g } }, d.hit, { ground: WOODS.height, blocked: WOODS.blocked });
      g.visible = false;
    });
    this.tapeShots.forEach(s => {
      if (s.done || r.t < s.t || s.t < r.from) return;
      s.done = true;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([s.from.clone().lerp(s.to, 0.06), s.to]), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.85 }));
      this.el.object3D.add(line);
      (this.botTracers = this.botTracers || []).push({ line: line, life: 0.14 });
      SFX.click(this, 240, 0.5);
    });
    this.camView(dt);
    // a long shot: cut in closer along the same line just before it lands
    if (!r.near && r.shooter >= 0 && r.range > 22 && r.t > r.T - 320) {
      r.near = true;
      r.snap = true;
      if (this.veil) Object.assign(this.veil, { level: 0.9, goal: 0, speed: 4 });
    }
    if (r.t >= r.T + CAM_TAIL * 1000) this.camDone();
  },

  camView: function (dt) {
    const r = this.replay, groups = this.camActors(), goal = new THREE.Vector3();
    const ahead = new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw));
    const joint = (n, j) => groups[n].children[0].userData.rig.J[j].clone().applyMatrix4(new THREE.Matrix4().makeRotationY(groups[n].rotation.y)).add(groups[n].position);
    const victim = joint(r.last.who, 6);
    if (r.shooter >= 0) {
      goal.copy(joint(r.shooter, 6)).addScaledVector(ahead, -0.14).y += 0.03;
      if (r.near) {                                 // still on the shooter's line, a few steps short of the target
        const line = victim.clone().sub(goal), len = line.length();
        goal.addScaledVector(line.normalize(), Math.max(0, len - 5));
        goal.y = Math.max(goal.y, WOODS.height(goal.x, goal.z) + 1.4);
      }
    } else goal.copy(victim).addScaledVector(ahead, -3).y += 0.5;
    if (r.t > r.T && r.shooter < 0) goal.copy(r.eye);        // stay put while they fall
    if (r.snap) r.eye.copy(goal); else r.eye.lerp(goal, Math.min(1, dt * 12));
    const rig = this.rig.object3D, camera = this.el.camera.el.object3D;
    if (r.snap) rig.rotation.set(0, r.yaw + Math.PI - camera.rotation.y, 0);     // once per cut, so nothing swings under you
    r.snap = false;
    const off = this.headOffset();
    rig.position.set(r.eye.x - off.x, r.eye.y - camera.position.y, r.eye.z - off.z);
    this.floorY = WOODS.height(r.eye.x, r.eye.z);
  },

  // replay over (or skipped): back to the loadout room, winner's board up
  camDone: function () {
    this.replay = null;
    if (this.camLabel) this.camLabel.visible = false;
    if (this.ghost) this.ghost.group.visible = false;
    this.bots.forEach(b => { b.el.object3D.visible = b.alive; });
    RAGDOLL.clear();
    this.spectating = false;
    this.out = { choice: null, over: true };
    this.goRoom();
    this.ffaShowSelf(true);
    RACK.show(this);
    if (this.veil) Object.assign(this.veil, { level: 1, goal: 0, speed: 2.4 });
    this.ffaResults(this.winner);
    this.overUntil = performance.now() + CAM_BOARD * 1000;
  },

  camBanner: function (title, line) {
    if (!this.camLabel) {
      const cv = canvasTexture(768, 128);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.09), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(0, 0.27, -0.95);
      m.renderOrder = 990;
      document.getElementById('head').object3D.add(m);
      this.camLabel = m;
      this.camCanvas = cv;
    }
    const g = this.camCanvas.g;
    g.clearRect(0, 0, 768, 128);
    g.fillStyle = 'rgba(12,14,16,0.72)';
    g.fillRect(0, 0, 768, 128);
    g.fillStyle = '#c4934a';
    g.fillRect(0, 0, 768, 6);
    g.textAlign = 'center';
    g.font = 'bold 40px ' + HEAD;
    g.fillText(title, 384, 52);
    g.fillStyle = '#f1f0ea';
    g.font = '32px ' + MONO;
    g.fillText(line, 384, 102);
    this.camCanvas.tex.needsUpdate = true;
    this.camLabel.visible = true;
  },

  // ---------- once you are out ----------
  // The left controller's trigger swaps between the two. Returns true if the press is used up here.
  outTrigger: function (side, name) {
    if (!this.woods || !this.out || this.menuOpen) return false;
    if (this.replay || this.phase !== 'live') return !!this.replay;                   // nothing fires during a replay
    if (side === 'left') { if (name === 'triggerdown') this.outChoose(this.out.choice === 'watch' ? 'box' : 'watch'); return true; }
    if (!this.spectating) return false;                                               // in the room your other hand works the buttons
    if (name === 'triggerdown') this.ffaNext(1);
    return true;
  },

  outChoose: function (choice) {
    this.out.choice = choice;
    this.labelText = '';
    this.click(900);
    FPBODY.cancel(this);
    this.letGo();
    this.autoHeld = false;
    if (choice === 'box') {
      this.spectating = false;
      this.goRoom();
      this.ffaShowSelf(true);
      RACK.show(this);
      this.refill();
      if (this.veil) Object.assign(this.veil, { level: 1, goal: 0, speed: 2.8 });
    } else {
      this.spectating = true;
      this.inArena = false;
      this.inLobby = false;
      this.ffaShowSelf(false);
      this.watch(this.watching && this.watching.alive ? this.watching : this.bots.find(b => b.alive));
    }
    this.refresh();
  },

  // the little two-way switch at the bottom of your view
  outLabel: function () {
    const shown = this.out && this.phase === 'live' && !this.menuOpen;
    if (this.specLabel) this.specLabel.visible = !!shown;
    if (!shown) return;
    if (!this.specLabel) {
      const cv = canvasTexture(640, 150);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.094), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(0, -0.28, -0.85);
      m.renderOrder = 990;
      document.getElementById('head').object3D.add(m);
      this.specLabel = m;
      this.specCanvas = cv;
    }
    const choice = this.out.choice, b = this.watching;
    const line = choice === 'box' ? 'Waiting for the next round  |  ' + this.alivePlayers().length + ' alive'
      : b ? (choice ? 'Watching ' : 'Eliminated by ') + b.name + '  |  ' + this.alivePlayers().length + ' alive' + (choice ? '  |  right trigger: next' : '') : '';
    const text = choice + line;
    if (text === this.labelText) return;
    this.labelText = text;
    const g = this.specCanvas.g;
    g.clearRect(0, 0, 640, 150);
    g.fillStyle = 'rgba(12,14,16,0.72)';
    g.fillRect(0, 0, 640, 150);
    g.textAlign = 'center';
    [['watch', 'SPECTATE', 20], ['box', 'LOADOUT ROOM', 325]].forEach(([id, label, x]) => {
      g.fillStyle = choice === id ? '#c4934a' : 'rgba(255,255,255,0.1)';
      g.fillRect(x, 14, 295, 54);
      g.fillStyle = choice === id ? '#101214' : '#aab0b6';
      g.font = 'bold 28px ' + HEAD;
      g.fillText(label, x + 147, 51);
    });
    g.fillStyle = '#f1f0ea';
    g.font = '21px ' + MONO;
    g.fillText(line, 320, 101);
    g.fillStyle = '#aab0b6';
    g.fillText('left trigger: choose', 320, 132);
    this.specCanvas.tex.needsUpdate = true;
  }
};
