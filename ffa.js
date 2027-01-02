// Free-for-all in the snowy woodland: everyone for themselves, one life a round, and you watch once you are out.
// The opponents are bots. Nothing here connects to other people.

const FFA_NAMES = ['Viper', 'Ghost', 'Nova', 'Rex', 'Kane', 'Ace', 'Blaze', 'Cruz', 'Dash', 'Wolf', 'Moss', 'Ivan'];
const FFA_ROUNDS = 3;          // round wins that take the match
const FFA_RESULTS = 9;         // seconds the winner stays on screen
const FFA_COATS = ['#4a4d3c', '#57534a', '#3f4750', '#5a4a3a', '#6a6e70', '#434b3c'];
const FFA_BOX = { y: 16, z: 118 };
let ROOF_BOX = null;

const FFA = {
  // ---------- getting in and out of the woodland ----------
  startFFA: function () {
    if (this.match) return;
    if (this.veil) Object.assign(this.veil, { level: 1, goal: 1 });
    // one frame of black before the map is built, so the pause never looks like a freeze
    if (this.entering) return;
    this.entering = true;
    setTimeout(() => {
      this.entering = false;
      this.enterWoods();
      this.match = { mode: 'ffa', round: 0, target: FFA_ROUNDS };
      this.lastResult = null;
      this.playing = false;
      [this.me].concat(this.bots).forEach(p => Object.assign(p, { kills: 0, deaths: 0, wins: 0, score: 0 }));
      if (this.veil) this.veil.goal = 0;
      this.ffaPrep(PREP_FIRST);
    }, WOODS.ready() ? 0 : 120);
  },

  enterWoods: function () {
    WOODS.ensure(this);
    if (!this.ffaBots) this.ffaBots = FFA_NAMES.map((name, i) => {
      const el = make(this.el, 'entity', {});
      el.object3D.add(RIG.make(20 + i, 'red', i % 5 === 3, FFA_COATS[i % FFA_COATS.length]));
      return { el: el, name: name, team: 'ffa', alive: false, kills: 0, deaths: 0, wins: 0, score: 0, hp: 100 };
    });
    this.teamBots = this.bots;
    this.teamBots.forEach(b => { b.el.object3D.visible = false; });
    this.bots = this.ffaBots;
    this.roofStuff = { walls: this.walls, solids: this.solids };
    this.walls = [];
    this.solids = [];
    this.woods = true;
    this.roofsRoot.visible = false;
    WOODS.show(true);
    // move your waiting room out over the southern edge of the woodland
    ROOF_BOX = ROOF_BOX || { y: ROOM.y, z: ROOM.z };
    Object.assign(ROOM, FFA_BOX);
    this.boxRoom.object3D.position.set(0, ROOM.y, ROOM.z);
    this.redRoom.object3D.visible = false;
    const scene = this.el, fog = scene.object3D.fog;
    this.oldLook = { fog: [fog.color.getHex(), fog.near, fog.far], lights: [] };
    fog.color.set('#7d8695'); fog.near = 14; fog.far = 140;
    scene.object3D.traverse(o => {
      if (!o.isHemisphereLight && !o.isDirectionalLight) return;
      this.oldLook.lights.push([o, o.color.getHex(), o.intensity, o.groundColor && o.groundColor.getHex()]);
      if (o.isHemisphereLight) { o.color.set('#c6d2e4'); o.groundColor.set('#6a6e74'); o.intensity = 2.4; }
      else { o.color.set('#dbe4f2'); o.intensity = 1.5; }
    });
  },

  exitWoods: function () {
    if (!this.woods) return;
    C4.reset(this);
    DESTRUCT.reset();
    this.ffaShowSelf(true);
    this.spectating = false;
    this.out = null;
    this.camReset();
    RAGDOLL.clear();
    if (this.resultBoard) this.resultBoard.visible = false;
    this.bots.forEach(b => { b.el.object3D.visible = false; b.alive = false; });
    this.bots = this.teamBots;
    this.bots.forEach(b => { b.el.object3D.visible = true; b.alive = true; });
    this.walls = this.roofStuff.walls;
    this.solids = this.roofStuff.solids;
    this.woods = false;
    this.roofsRoot.visible = true;
    WOODS.show(false);
    Object.assign(ROOM, ROOF_BOX);
    this.boxRoom.object3D.position.set(0, ROOM.y, ROOM.z);
    this.redRoom.object3D.visible = true;
    const fog = this.el.object3D.fog, look = this.oldLook;
    fog.color.setHex(look.fog[0]); fog.near = look.fog[1]; fog.far = look.fog[2];
    look.lights.forEach(([o, c, i, g]) => { o.color.setHex(c); o.intensity = i; if (o.groundColor) o.groundColor.setHex(g); });
    this.floorY = 0;
    Object.assign(this.me, { kills: 0, deaths: 0, streak: 0 });
    if (this.specLabel) this.specLabel.visible = false;
  },

  // ---------- rounds ----------
  ffaPrep: function (seconds) {
    const m = this.match;
    m.round++;
    this.phase = 'prep';
    this.playing = false;
    this.spectating = false;
    this.out = null;
    this.camReset();
    this.ffaShowSelf(true);
    if (this.specLabel) this.specLabel.visible = false;
    if (this.resultBoard) this.resultBoard.visible = false;
    RAGDOLL.clear();
    RAGDOLL.warm(this.bots);
    this.me.hp = 100;
    this.me.alive = true;
    this.stock = GEAR.grenades(this);
    this.medUsed = false;
    this.stimsUsed = 0;
    FPBODY.restock(this);
    this.bots.forEach(b => { b.alive = false; b.el.object3D.visible = false; });
    this.goRoom();
    this.refill();
    RACK.show(this);
    this.prepEnds = performance.now() + seconds * 1000;
    this.prepLeft = seconds;
    this.lastScreens = 0;
    this.refresh();
  },

  // spread everyone out: as far from each other as possible, and never in each other's view
  ffaSpawns: function (count) {
    const spots = WOODS.SPAWNS.slice(), chosen = [spots.splice(Math.floor(Math.random() * spots.length), 1)[0]];
    const eye = p => ({ x: p[0], y: WOODS.height(p[0], p[1]) + 1.6, z: p[1] });
    while (chosen.length < count && spots.length) {
      let best = 0, score = -Infinity;
      spots.forEach((s, i) => {
        let v = 999;
        chosen.forEach(c => {
          const d = Math.hypot(s[0] - c[0], s[1] - c[1]);
          v = Math.min(v, d - (d < 70 && WOODS.sees(eye(s), eye(c)) ? 60 : 0));
        });
        v += Math.random() * 6;
        if (v > score) { score = v; best = i; }
      });
      chosen.push(spots.splice(best, 1)[0]);
    }
    return chosen.sort(() => Math.random() - 0.5);
  },

  ffaStart: function () {
    const now = performance.now();
    const spots = this.ffaSpawns(this.bots.length + 1);
    this.phase = 'live';
    this.playing = true;
    this.inArena = true;
    this.inLobby = false;
    this.roundStart = now;
    Object.assign(this.me, { hp: 100, alive: true, score: 0 });
    this.field = FIELDS.woods(this);
    this.camReset();
    this.out = null;
    BOTS.clear();
    this.bots.forEach((b, i) => {
      const [x, z] = spots[i + 1];
      Object.assign(b, { alive: true, hp: 100, score: 0, x: x, z: z, firedAt: 0 });
      BOTS.reset(b, now, i, this.save.botSkill || 'Veteran', 3000);
      const o = b.el.object3D;
      o.visible = true;
      o.position.set(x, WOODS.height(x, z), z);
      o.rotation.set(0, Math.atan2(-x, -z), 0);
    });
    const [x, z] = spots[0];
    this.teleport(x, WOODS.height(x, z), z);
    this.rig.object3D.rotation.y = Math.atan2(x, z);     // facing into the map
    const head = this.headOffset();
    this.rig.object3D.position.x = x - head.x;
    this.rig.object3D.position.z = z - head.z;
    this.refill();
    this.lastScreens = 0;
    this.refresh();
  },

  alivePlayers: function () {
    return (this.me.alive && !this.spectating ? [this.me] : []).concat(this.bots.filter(b => b.alive));
  },

  ffaEliminate: function (victim, killer, hit) {
    if (!this.playing || victim.alive === false) return;
    victim.alive = false;
    victim.deaths++;
    if (killer !== victim) { killer.kills++; killer.score++; }
    if (killer === this.me) {
      this.me.streak++;
      this.save.coins += KILL_COINS;
      this.save.xp += 25;
      this.save.totalKills++;
      this.store();
    }
    if (victim === this.me) {
      this.me.streak = 0;
      const p = this.camGhost().group.position;
      this.camDeath(victim, killer, hit || this.hitFrom(killer, p), null);
      this.ffaSpectate(killer);
      this.camMine = performance.now() + 250;
    }
    else {
      hit = hit || this.hitFrom(killer, victim.el.object3D.position);
      this.camDeath(victim, killer, hit, this.fell(victim, killer, hit));
      victim.el.object3D.visible = false;
      if (this.spectating && this.watching === victim) this.watchNext = performance.now() + 1500;
    }
    const left = this.alivePlayers();
    if (left.length <= 1) this.ffaEnd(left[0] || killer);
    else this.refresh();
  },

  ffaEnd: function (winner) {
    this.playing = false;
    this.phase = 'over';
    winner.wins++;
    this.lastResult = (winner === this.me ? 'YOU WIN THE ROUND' : winner.name.toUpperCase() + ' WINS THE ROUND') + ' - last one standing';
    if (winner === this.me) { this.save.coins += WIN_COINS; this.save.xp += 50; }
    // a moment to see it happen, then the replay
    this.camAt = performance.now() + 350;
    this.camMine = 0;
    this.overUntil = Infinity;
    this.winner = winner;
    if (winner.wins >= FFA_ROUNDS) {
      if (winner === this.me) { this.save.wins++; this.save.winStreak++; this.save.coins += 200; }
      else this.save.winStreak = 0;
      this.lastResult = (winner === this.me ? 'VICTORY - ' : 'DEFEAT - ' + winner.name.toUpperCase() + ' ') + 'took ' + FFA_ROUNDS + ' rounds';
      this.matchOver = true;
    }
    this.store();
    if (this.spectating && winner !== this.me) this.watch(winner);
    this.lastScreens = 0;
    this.refresh();
  },

  // the winner, held up in front of you until the next round
  ffaResults: function (winner) {
    if (!this.resultBoard) {
      const cv = canvasTexture(1024, 640);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.6), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(0, 0.02, -1.5);
      m.renderOrder = 991;
      document.getElementById('head').object3D.add(m);
      this.resultBoard = m;
      this.resultCanvas = cv;
    }
    const g = this.resultCanvas.g, mine = winner === this.me, done = this.matchOver;
    g.clearRect(0, 0, 1024, 640);
    g.fillStyle = 'rgba(12,14,16,0.86)';
    g.fillRect(0, 0, 1024, 640);
    g.fillStyle = '#c4934a';
    g.fillRect(0, 0, 1024, 8);
    g.textAlign = 'center';
    g.font = 'bold 34px ' + HEAD;
    g.fillText(done ? 'MATCH WINNER' : 'ROUND ' + this.match.round + ' WINNER', 512, 78);
    g.fillStyle = '#f1f0ea';
    g.font = 'bold 110px ' + HEAD;
    g.fillText(mine ? 'YOU' : winner.name.toUpperCase(), 512, 190);
    g.fillStyle = '#aab0b6';
    g.font = '28px ' + MONO;
    g.fillText('LAST ONE STANDING', 512, 244);
    g.font = '30px ' + MONO;
    g.textAlign = 'left';
    ['PLAYER', 'WINS', 'KILLS'].forEach((t, i) => g.fillText(t, [230, 590, 720][i], 318));
    this.standings().slice(0, 5).forEach((p, i) => {
      g.fillStyle = p === winner ? '#f1f0ea' : '#aab0b6';
      [p === this.me ? 'You' : p.name, String(p.wins), String(p.kills)].forEach((t, k) => g.fillText(t, [230, 590, 720][k], 362 + i * 42));
    });
    g.textAlign = 'center';
    g.fillStyle = '#c4934a';
    g.fillText(done ? 'Returning to the bunker' : 'Next round: back to your loadout', 512, 604);
    this.resultCanvas.tex.needsUpdate = true;
    this.resultBoard.visible = true;
  },

  // a blow from the killer's direction, for deaths that did not say where they struck
  hitFrom: function (killer, p) {
    const from = killer === this.me ? this.el.camera.getWorldPosition(new THREE.Vector3()) : killer.el.object3D.position;
    const dir = new THREE.Vector3(p.x - from.x, 0, p.z - from.z).normalize();
    return { point: new THREE.Vector3(p.x, p.y + 1.3, p.z), dir: dir };
  },

  // a body drops where it stood
  fell: function (victim, killer, hit) {
    const p = victim.el.object3D.position;
    hit = hit || this.hitFrom(killer, p);
    const world = this.woods ? { ground: WOODS.height, blocked: WOODS.blocked }
      : { ground: () => 0, blocked: (x, z, r) => this.solids.some(o => Math.abs(x - o.x) < o.w - 0.25 + r && Math.abs(z - o.z) < o.d - 0.25 + r) };
    return RAGDOLL.spawn(this.el.object3D, victim, hit, world, victim.ai && victim.ai.vel);
  },

  // ---------- spectating ----------
  ffaSpectate: function (first) {
    FPBODY.cancel(this);
    this.letGo();
    this.spectating = true;
    this.inArena = false;
    this.inLobby = false;
    this.autoHeld = false;
    this.menuOpen = false;
    this.menu.object3D.visible = false;
    this.out = { choice: null };
    this.labelText = '';
    this.ffaShowSelf(false);
    this.watch(first && first.alive && first !== this.me ? first : this.bots.find(b => b.alive));
    this.refresh();
  },

  watch: function (bot) {
    this.watching = bot || null;
    this.watchNext = 0;
    if (!bot) return;
    this.watchSnap = true;
    this.labelText = '';
    if (this.veil) Object.assign(this.veil, { level: 1, goal: 0, speed: 2.8 });
  },

  ffaNext: function (step) {
    const list = this.bots.filter(b => b.alive);
    if (!list.length) return;
    const i = list.indexOf(this.watching);
    this.watch(list[(i + step + list.length) % list.length]);
  },

  // your body, hands and guns are gone from the match while you watch
  ffaShowSelf: function (on) {
    if (!this.leftEl) return;
    this.leftEl.object3D.visible = on;
    this.rightEl.object3D.visible = on;
    if (this.body) { this.body.root.visible = on; this.body.pads.forEach(p => { p.visible = on; }); }
    this.el.object3D.children.forEach(o => { if (o.userData.arm) o.visible = on; });
  },

  ffaCamera: function (dt) {
    if (this.watchNext && performance.now() > this.watchNext) this.ffaNext(1);
    const b = this.watching;
    if (!b) return;
    const at = b.el.object3D.position, yaw = b.el.object3D.rotation.y;
    const head = { x: at.x, y: at.y + 1.75, z: at.z };
    let back = 3.4;
    const dir = { x: -Math.sin(yaw), y: 0.22, z: -Math.cos(yaw) }, l = Math.hypot(1, 0.22);
    dir.x /= l; dir.y /= l; dir.z /= l;
    const hit = WOODS.ray(head, dir, back);
    if (hit < back) back = Math.max(0.6, hit - 0.35);
    const goal = { x: head.x + dir.x * back, y: head.y + dir.y * back, z: head.z + dir.z * back };
    const rig = this.rig.object3D, camera = this.el.camera.el.object3D;
    if (this.watchSnap) {                          // face the way they face, once per switch, so nothing swings under you
      rig.rotation.set(0, yaw + Math.PI - camera.rotation.y, 0);
    }
    const off = this.headOffset();
    const x = goal.x - off.x, y = goal.y - camera.position.y, z = goal.z - off.z;
    if (this.watchSnap) { rig.position.set(x, y, z); this.watchSnap = false; }
    else {
      const k = Math.min(1, dt * 4);
      rig.position.x += (x - rig.position.x) * k;
      rig.position.y += (y - rig.position.y) * k;
      rig.position.z += (z - rig.position.z) * k;
    }
    this.floorY = WOODS.height(at.x, at.z);
  },

  // ---------- the other fighters ----------
  botShot: function (b, foe, distance, shot) {
    const from = RIG.muzzle(b.el.object3D.children[0], new THREE.Vector3());
    const at = foe === this.me ? this.el.camera.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3().copy(foe.el.object3D.position).setY(foe.el.object3D.position.y + foe.el.object3D.children[0].userData.rig.J[6].y - 0.04);
    const drop = { head: 0, arm: 0.35, torso: 0.38, leg: 1.1 }[shot.part];
    const to = at.clone().setY(at.y - drop);
    if (!shot.hit) to.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(2.2));
    const dir = to.clone().sub(from).normalize();
    this.shotPath = [from, to];          // their rounds land at once, so this line is the whole flight
    this.shotSpeed = 700;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from.clone().lerp(to, 0.08), to]), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8 }));
    this.el.object3D.add(line);
    (this.botTracers = this.botTracers || []).push({ line: line, life: 0.09 });
    // heard from where they stand, and if it passes close you hear it go by
    const theirs = b.el.object3D.children[0].userData.soldier[0] % 2 ? 7 : 1;       // carbine or long rifle, as they are holding
    if (this.save.sound && SFX.ctx) {
      const ears = this.el.camera.getWorldPosition(new THREE.Vector3()).distanceTo(from);
      if (ears < 160) SFX.remote(this, theirs, from);
      if (!(shot.hit && foe === this.me)) SFX.flyby(this, from, shot.hit ? to : to.clone().addScaledVector(dir, 25));
    }
    if (!shot.hit) {                  // a near miss still tells them where it came from
      if (foe !== this.me) BOTS.attacked(foe, from, performance.now());
      this.shotPath = null;
      return;
    }
    this.damage(foe, b, shot.damage, shot.part === 'head', { point: to, dir: dir });
    this.shotPath = null;
  },

  tracerTick: function (dt) {
    this.botTracers = (this.botTracers || []).filter(t => {
      t.life -= dt;
      if (t.life > 0) return true;
      this.el.object3D.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      return false;
    });
  },

  ffaTick: function (time, delta) {
    const dt = Math.min(delta, 50) / 1000, now = performance.now();
    WOODS.tick(this, dt);
    if (this.replay) { this.camTick(dt); return; }
    if (this.camMine && now > this.camMine) { this.camMine = 0; if (this.playing && this.camStart()) return; }
    if (this.spectating) this.ffaCamera(dt);
    this.outLabel();
    if (this.phase === 'over' && this.camAt && now > this.camAt) {
      this.camAt = 0;
      if (!this.camStart()) this.camDone();
      return;
    }
    if (this.phase === 'over' && now > this.overUntil) {
      if (this.matchOver) { this.matchOver = false; const result = this.lastResult; this.leave(); this.lastResult = result; this.refresh(); }
      else this.ffaPrep(PREP_NEXT);
      return;
    }
    if (this.playing) { BOTS.tick(this, this.field, dt); this.camRecord(dt); }
  },

  // ---------- what the screens say ----------
  standings: function () {
    return [this.me].concat(this.bots).sort((a, b) => b.wins - a.wins || b.score - a.score || b.kills - a.kills);
  },

  // the countdown while you wait, then how long the round has run (there is no time limit)
  timeLeft: function () {
    const s = this.phase === 'prep' ? this.prepLeft : this.playing ? Math.floor((performance.now() - this.roundStart) / 1000) : 0;
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
};
