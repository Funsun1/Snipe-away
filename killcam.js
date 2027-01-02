// The kill cam rides the round: the camera follows the way it really flew, from the muzzle to the hit, and
// ends there. Played for the shot that ends a round and for the one that gets you.
// Also here: the choice an eliminated player gets between watching and waiting in the loadout room.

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
    this.replay = null;
    this.lastDeath = this.shotPath = this.camMine = null;
    this.taped = 0;
    if (this.ghost) this.ghost.group.visible = false;
    if (this.camLabel) this.camLabel.visible = false;
    if (this.camRound) this.camRound.visible = false;
  },

  // your stand-in follows you while you live, so there is a body for a round to hit
  camRecord: function (dt) {
    const ghost = this.camGhost();
    if (!this.me.alive || this.spectating || !this.inArena) return;
    const eye = this.el.camera.getWorldPosition(new THREE.Vector3());
    const f = this.el.camera.getWorldDirection(new THREE.Vector3());
    ghost.group.position.set(eye.x, this.floorY, eye.z);
    ghost.group.rotation.y = Math.atan2(f.x, f.z);
    const low = Math.max(0, Math.min(1, (1.5 - (eye.y - this.floorY)) / 0.45));
    RIG.animate(ghost.mesh, { ground: WOODS.height, aim: this.gunOut ? 1 : 0, crouch: low, pitch: Math.asin(Math.max(-1, Math.min(1, f.y))), look: { yaw: 0, pitch: 0 } }, dt);
    RIG.commit(ghost.mesh);
  },

  // someone fell. this.shotPath is the way the round that did it really went (none for a grenade)
  camDeath: function (victim, killer, hit, body) {
    this.lastDeath = { who: victim, by: killer, hit: hit, body: body, path: this.shotPath && this.shotPath.map(p => p.clone()), speed: this.shotSpeed };
  },

  // the round itself: copper jacket, brass band, and a faint wake
  camBullet: function () {
    if (!this.camRound) {
      const g = new THREE.Group(), copper = new THREE.MeshBasicMaterial({ color: '#b87438' }), dark = new THREE.MeshBasicMaterial({ color: '#7d4a22' });
      const add = (geo, m, z) => { const o = new THREE.Mesh(geo.rotateX(-Math.PI / 2), m); o.position.z = z; g.add(o); };
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 16), copper, 0);
      add(new THREE.ConeGeometry(0.014, 0.045, 16), copper, -0.0475);
      add(new THREE.CylinderGeometry(0.0145, 0.0145, 0.007, 16), dark, 0.012);
      add(new THREE.CylinderGeometry(0.0125, 0.014, 0.008, 16), dark, 0.029);
      const wake = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.022, 0.5, 10, 1, true).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ffe6c0', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
      wake.position.z = 0.29;
      g.add(wake);
      this.el.object3D.add(g);
      this.camRound = g;
    }
    return this.camRound;
  },

  camStart: function () {
    const d = this.lastDeath;
    if (!d || !d.path || d.path.length < 2) return false;
    const at = [0];
    for (let i = 1; i < d.path.length; i++) at.push(at[i - 1] + d.path[i].distanceTo(d.path[i - 1]));
    const length = at[at.length - 1];
    if (length < 1.5) return false;
    // you are a passenger until it is over
    if (!this.spectating) { FPBODY.cancel(this); this.letGo(); }
    this.spectating = true;
    this.inArena = false;
    this.menuOpen = false;
    this.menu.object3D.visible = false;
    this.autoHeld = false;
    this.ffaShowSelf(false);
    if (this.specLabel) this.specLabel.visible = false;
    // the one who is about to be hit stands where they were until it arrives
    const mine = d.who === this.me, body = mine ? this.camGhost().group : d.who.el.object3D;
    if (d.body) RAGDOLL.remove(d.body);
    d.body = null;
    body.visible = true;
    this.replay = { d: d, at: at, length: length, body: body, t: 0, after: 0, hit: false, snap: true, mid: this.phase !== 'over',
      time: Math.max(1.8, Math.min(4.2, 1.4 + length / 45)) };
    const name = p => p === this.me ? 'YOU' : p.name.toUpperCase();
    this.camBanner(name(d.by) + '  >  ' + name(d.who), Math.round(length) + ' m   ' + Math.round(length / (d.speed || 600) * 1000) + ' ms   trigger: skip');
    if (this.veil) Object.assign(this.veil, { level: 1, goal: 0, speed: 2.4 });
    return true;
  },

  // a point (and heading) so far along the way the round went
  camPoint: function (r, s, out, dir) {
    const p = r.d.path;
    let i = 1;
    while (i < p.length - 1 && r.at[i] < s) i++;
    dir.subVectors(p[i], p[i - 1]).normalize();
    return out.copy(p[i - 1]).addScaledVector(dir, s - r.at[i - 1]);
  },

  camTick: function (dt) {
    const r = this.replay, round = this.camBullet();
    r.t += dt;
    const u = Math.min(1, r.t / r.time);
    const s = r.length * (0.4 * u + 0.6 * u * u * (3 - 2 * u));           // eases off the muzzle and into the hit
    const pos = new THREE.Vector3(), dir = new THREE.Vector3();
    this.camPoint(r, Math.min(r.length, Math.max(s, 0.9)), pos, dir);
    round.visible = !r.hit;
    round.position.copy(pos);
    round.lookAt(pos.clone().sub(dir));
    round.rotateZ(r.t * 14);
    // just behind and a little above, never the far side of a wall or under the ground
    const eye = pos.clone().addScaledVector(dir, -0.42);
    eye.y += 0.065;
    const back = eye.clone().sub(pos), len = back.length();
    back.normalize();
    const wall = WOODS.ray(pos, back, len);
    if (wall < len) eye.copy(pos).addScaledVector(back, wall * 0.7);
    eye.y = Math.max(eye.y, WOODS.height(eye.x, eye.z) + 0.12);
    const rig = this.rig.object3D, camera = this.el.camera.el.object3D;
    if (r.snap) rig.rotation.set(0, Math.atan2(dir.x, dir.z) + Math.PI - camera.rotation.y, 0);     // set once: you can still look about
    r.snap = false;
    const off = this.headOffset();
    rig.position.set(eye.x - off.x, eye.y - camera.position.y, eye.z - off.z);
    this.floorY = WOODS.height(eye.x, eye.z);
    if (u >= 1 && !r.hit) {
      r.hit = true;
      this.puff(pos);
      SFX.click(this, 160, 0.9);
      RAGDOLL.spawn(this.el.object3D, { el: { object3D: r.body } }, r.d.hit, { ground: WOODS.height, blocked: WOODS.blocked });
      r.body.visible = false;
    }
    if (r.hit && (r.after += dt) > 0.6) this.camDone();
  },

  // any trigger skips, once it has been up long enough not to be the shot you were firing
  camSkip: function () { if (this.replay && this.replay.t > 0.4) this.camDone(); },

  // over (or skipped). mid round you carry on watching; after the last kill it is back to the loadout room
  camDone: function () {
    const r = this.replay;
    this.replay = null;
    if (this.camLabel) this.camLabel.visible = false;
    if (this.camRound) this.camRound.visible = false;
    if (this.ghost) this.ghost.group.visible = false;
    this.bots.forEach(b => { b.el.object3D.visible = b.alive; });
    if (r && r.mid) { this.ffaSpectate(r.d.by); return; }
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
    if (this.replay) { if (name === 'triggerdown') this.camSkip(); return true; }
    if (this.phase !== 'live') return false;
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
