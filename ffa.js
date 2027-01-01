// Free-for-all in the snowy woodland: everyone for themselves, one life a round, and you watch once you are out.
// The opponents are bots. Nothing here connects to other people.

const FFA_NAMES = ['Viper', 'Ghost', 'Nova', 'Rex', 'Kane', 'Ace', 'Blaze', 'Cruz', 'Dash', 'Wolf', 'Moss', 'Ivan'];
const FFA_KILLS = 5;           // this many in one round wins it
const FFA_ROUNDS = 3;          // round wins that take the match
const FFA_TIME = 300;          // seconds a round lasts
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
      el.object3D.add(makeSoldier(20 + i, 'red', i % 5 === 3, FFA_COATS[i % FFA_COATS.length]));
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
    this.ffaShowSelf(true);
    this.spectating = false;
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
    this.ffaShowSelf(true);
    if (this.specLabel) this.specLabel.visible = false;
    this.me.hp = 100;
    this.me.alive = true;
    this.stock = { frag: 2, flash: 2 };
    this.medUsed = false;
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
    this.roundEnds = now + FFA_TIME * 1000;
    Object.assign(this.me, { hp: 100, alive: true, score: 0 });
    this.bots.forEach((b, i) => {
      const [x, z] = spots[i + 1];
      Object.assign(b, { alive: true, hp: 100, score: 0, x: x, z: z, path: [], foe: null, think: now + i * 40, next: now + 4000, search: 0, fall: 0 });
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

  ffaEliminate: function (victim, killer) {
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
    if (victim === this.me) { this.me.streak = 0; this.ffaSpectate(killer); }
    else {
      victim.fall = 0.001;
      if (this.spectating && this.watching === victim) this.watchNext = performance.now() + 1500;
    }
    const left = this.alivePlayers();
    if (killer.score >= FFA_KILLS && killer.alive !== false) this.ffaEnd(killer, 'reached ' + FFA_KILLS + ' kills');
    else if (left.length <= 1) this.ffaEnd(left[0] || killer, 'last one standing');
    else this.refresh();
  },

  ffaEnd: function (winner, why) {
    this.playing = false;
    this.phase = 'over';
    winner.wins++;
    this.lastResult = (winner === this.me ? 'YOU WIN THE ROUND' : winner.name.toUpperCase() + ' WINS THE ROUND') + ' - ' + why;
    if (winner === this.me) { this.save.coins += WIN_COINS; this.save.xp += 50; }
    this.overUntil = performance.now() + 6000;
    if (winner.wins >= FFA_ROUNDS) {
      if (winner === this.me) { this.save.wins++; this.save.winStreak++; this.save.coins += 200; }
      else this.save.winStreak = 0;
      this.lastResult = (winner === this.me ? 'VICTORY - ' : 'DEFEAT - ' + winner.name.toUpperCase() + ' ') + 'took ' + FFA_ROUNDS + ' rounds';
      this.matchOver = true;
    }
    this.store();
    this.lastScreens = 0;
    this.refresh();
  },

  // ---------- spectating ----------
  ffaSpectate: function (first) {
    this.letGo();
    this.spectating = true;
    this.inArena = false;
    this.inLobby = false;
    this.autoHeld = false;
    this.menuOpen = false;
    this.menu.object3D.visible = false;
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
    this.ffaLabel();
  },

  ffaLabel: function () {
    if (!this.specLabel) {
      const cv = canvasTexture(512, 96);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.079), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      m.position.set(0, -0.28, -0.85);
      m.renderOrder = 990;
      document.getElementById('head').object3D.add(m);
      this.specLabel = m;
      this.specCanvas = cv;
    }
    this.specLabel.visible = !this.menuOpen;
    const b = this.watching;
    const text = 'WATCHING ' + b.name.toUpperCase() + '  |  ' + this.alivePlayers().length + ' ALIVE';
    if (text === this.labelText) return;
    this.labelText = text;
    const g = this.specCanvas.g;
    g.clearRect(0, 0, 512, 96);
    g.fillStyle = 'rgba(12,14,16,0.72)';
    g.fillRect(0, 0, 512, 96);
    g.textAlign = 'center';
    g.fillStyle = '#f1f0ea';
    g.font = 'bold 32px ' + MONO;
    g.fillText(text, 256, 40);
    g.fillStyle = '#aab0b6';
    g.font = '24px ' + MONO;
    g.fillText('left / right trigger: switch', 256, 76);
    this.specCanvas.tex.needsUpdate = true;
  },

  // ---------- the other fighters ----------
  botShot: function (b, foe, distance) {
    const from = new THREE.Vector3(b.el.object3D.position.x, b.el.object3D.position.y + 1.4, b.el.object3D.position.z);
    const to = foe === this.me ? this.el.camera.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.25, 0))
      : new THREE.Vector3().copy(foe.el.object3D.position).add(new THREE.Vector3(0, 1.2, 0));
    const hit = Math.random() < Math.max(0.07, Math.min(0.5, 0.52 - distance / 130));
    if (!hit) to.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(2.2));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from.clone().lerp(to, 0.08), to]), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8 }));
    this.el.object3D.add(line);
    this.botTracers.push({ line: line, life: 0.09 });
    // the crack of it, quieter with distance, so you can tell how close the fight is
    const ears = this.el.camera.getWorldPosition(new THREE.Vector3()).distanceTo(from);
    if (this.save.sound && SFX.ctx && ears < 110) {
      const buffer = SFX.render('botshot', 0.5, (t, n, f) => n() * 0.8 * Math.exp(-t * 90) + f(700) * 2.4 * Math.exp(-t * 11) + Math.sin(6.28 * 70 * t) * 0.5 * Math.exp(-t * 14));
      SFX.play(this, buffer, Math.min(0.6, 5 / (6 + ears)), Math.max(0.6, 1.1 - ears / 220));
    }
    if (!hit) return;
    const head = Math.random() < 0.08;
    if (foe !== this.me) { foe.foe = b; foe.seen = performance.now(); }
    this.damage(foe, b, head ? 100 : 36, head);
  },

  botThink: function (b, now) {
    const p = b.el.object3D.position, eye = { x: p.x, y: p.y + 1.55, z: p.z }, facing = b.el.object3D.rotation.y;
    let best = null, bd = 62;
    const look = (o, at) => {
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      if (d >= bd) return;
      let turn = Math.atan2(at.x - p.x, at.z - p.z) - facing;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(turn) > 1.35 && d > 11 && b.foe !== o) return;       // not behind their own back
      if (!WOODS.sees(eye, at)) return;
      best = o; bd = d;
    };
    this.bots.forEach(o => { if (o !== b && o.alive) { const q = o.el.object3D.position; look(o, { x: q.x, y: q.y + 1.35, z: q.z }); } });
    if (this.inArena && this.me.alive) {
      const h = this.el.camera.getWorldPosition(new THREE.Vector3());
      look(this.me, { x: h.x, y: h.y - 0.1, z: h.z });
    }
    if (best && best !== b.foe) b.next = now + 900 + Math.random() * 900 + bd * 8;     // a moment to react
    b.foe = best;
  },

  ffaTick: function (time, delta) {
    const dt = Math.min(delta, 50) / 1000, now = performance.now();
    WOODS.tick(this, dt);
    this.botTracers = (this.botTracers || []).filter(t => {
      t.life -= dt;
      if (t.life > 0) return true;
      this.el.object3D.remove(t.line);
      t.line.geometry.dispose();
      return false;
    });
    this.bots.forEach(b => {           // the fallen drop, then are cleared away
      if (!b.fall) return;
      b.fall += dt;
      const o = b.el.object3D;
      o.rotation.x = -Math.min(1.5, b.fall * 4);
      if (b.fall > 3) { o.visible = false; o.rotation.x = 0; b.fall = 0; }
    });
    if (this.spectating) this.ffaCamera(dt);
    if (this.phase === 'over' && now > this.overUntil) {
      if (this.matchOver) { this.matchOver = false; const result = this.lastResult; this.leave(); this.lastResult = result; this.refresh(); }
      else this.ffaPrep(PREP_NEXT);
      return;
    }
    if (!this.playing) return;
    if (now > this.roundEnds) {
      const left = this.alivePlayers(), all = [this.me].concat(this.bots);
      const winner = all.sort((a, b) => b.score - a.score || left.includes(b) - left.includes(a) || a.deaths - b.deaths)[0];
      this.ffaEnd(winner, 'most kills when time ran out');
      return;
    }
    const late = now - this.roundStart > 100000;      // nobody hides for the whole round
    let planned = 0;
    this.bots.forEach(b => {
      if (!this.playing || !b.alive) return;
      const o = b.el.object3D, p = o.position;
      if (now > b.think) { b.think = now + 350 + Math.random() * 200; this.botThink(b, now); }
      const foe = b.foe && (b.foe === this.me ? this.inArena : b.foe.alive) ? b.foe : null;
      let moving = false;
      if (foe) {
        const q = foe === this.me ? this.el.camera.getWorldPosition(new THREE.Vector3()) : foe.el.object3D.position;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        o.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
        if (now > b.next && WOODS.sees({ x: p.x, y: p.y + 1.55, z: p.z }, { x: q.x, y: q.y + (foe === this.me ? -0.1 : 1.35), z: q.z })) {
          b.next = now + 1300 + Math.random() * 1500;
          this.botShot(b, foe, d);
        }
      } else {
        if (!b.path.length) {
          if (planned) return;                        // one new route per frame is plenty
          planned++;
          let tx, tz;
          const hunted = late && this.alivePlayers().filter(x => x !== b);
          if (hunted && hunted.length && Math.random() < 0.7) {
            const t = hunted[Math.floor(Math.random() * hunted.length)];
            const q = t === this.me ? this.rig.object3D.position : t.el.object3D.position;
            tx = q.x; tz = q.z;
          } else {
            const spot = [[0, 10], [24, 26], [-50, 46], [6, 58], [56, 18], [-60, 4], [40, -40], [-30, -36], [4, -60], [-20, 20], [40, 40], [-4, -24]];
            const s = spot[Math.floor(Math.random() * spot.length)];
            tx = s[0] + (Math.random() - 0.5) * 16; tz = s[1] + (Math.random() - 0.5) * 16;
          }
          b.path = WOODS.path(p.x, p.z, tx, tz);
          if (!b.path.length) return;
        }
        const [tx, tz] = b.path[0], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), step = 2.5 * dt;
        if (d <= step) { p.x = tx; p.z = tz; b.path.shift(); }
        else { p.x += dx / d * step; p.z += dz / d * step; }
        if (d > 0.01) {
          let turn = Math.atan2(dx, dz) - o.rotation.y;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          o.rotation.y += turn * Math.min(1, dt * 7);
        }
        moving = true;
      }
      p.y = WOODS.height(p.x, p.z) + (moving ? Math.abs(Math.sin(time / 130 + b.el.object3D.id)) * 0.04 : 0);
    });
  },

  // ---------- what the screens say ----------
  standings: function () {
    return [this.me].concat(this.bots).sort((a, b) => b.wins - a.wins || b.score - a.score || b.kills - a.kills);
  },

  timeLeft: function () {
    const s = this.phase === 'prep' ? this.prepLeft : this.playing ? Math.max(0, Math.ceil((this.roundEnds - performance.now()) / 1000)) : 0;
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
};
