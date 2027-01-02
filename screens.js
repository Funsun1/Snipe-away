// Monitors: real depth, bezel, bracket, buttons, power light, and the pages they show.

const SCREEN_TITLE = { match: 'MATCH STATUS', map: 'MAP INFORMATION', board: 'LEADERBOARD', status: 'PLAYER STATUS', score: 'TEAM SCORE', timer: 'ROUND CLOCK', carry: 'YOUR LOADOUT' };

const SCREENS = {
  // k < 1 builds the same monitor smaller: w and h are its real size, and the canvas keeps every pixel, so the words are sharper
  build: function (game, parent, x, y, z, w, h, turn, kind, k) {
    const small = k && k < 1;
    if (small) { w /= k; h /= k; }
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = turn;
    if (small) group.scale.setScalar(k);
    const s = new Sculpt();
    const W = w / 2, H = h / 2;
    // back shell, then a raised lip all round so the glass sits inside the frame
    s.box(0, 0, -0.065, w + 0.08, h + 0.08, 0.07, '#1d2023');
    s.box(0, 0, -0.105, w * 0.7, h * 0.65, 0.03, '#2a2e32');
    [[0, H + 0.028, w + 0.11, 0.045], [0, -H - 0.04, w + 0.11, 0.07]].forEach(([px, py, pw, ph]) => s.box(px, py, -0.004, pw, ph, 0.055, '#34393e'));
    [-1, 1].forEach(k => s.box(k * (W + 0.033), 0, -0.004, 0.044, h + 0.01, 0.055, '#34393e'));
    [-1, 1].forEach(k => [-1, 1].forEach(j => s.limb([k * (W + 0.035), j * (H + 0.03), 0.02], [k * (W + 0.035), j * (H + 0.03), 0.028], 0.009, 0.009, '#8d9398', 8)));  // screws
    for (let i = 0; i < 4; i++) s.limb([W - 0.25 - i * 0.065, -H - 0.04, 0.022], [W - 0.25 - i * 0.065, -H - 0.04, 0.036], 0.014, 0.012, '#15171a', 10);  // buttons
    for (let i = 0; i < 7; i++) s.box(-W + 0.12 + i * 0.03, -H - 0.04, 0.025, 0.012, 0.035, 0.004, '#101214');  // speaker slots
    // bracket on the wall and its arm
    s.box(0, 0.02, -0.165, 0.32, 0.24, 0.022, '#4a5056');
    s.box(0, 0.02, -0.13, 0.08, 0.08, 0.06, '#5b6167');
    [-1, 1].forEach(k => [-1, 1].forEach(j => s.limb([k * 0.12, 0.02 + j * 0.085, -0.16], [k * 0.12, 0.02 + j * 0.085, -0.148], 0.012, 0.012, '#9aa0a6', 8)));
    s.limb([W * 0.55, -H - 0.07, -0.09], [W * 0.55, -H - 0.2, -0.16], 0.008, 0.008, '#141516', 6);                     // cable
    group.add(s.mesh());

    const led = small ? new THREE.Group() : new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: '#5dff7a' }));
    led.position.set(W - 0.09, -H - 0.04, 0.026);
    group.add(led);

    const cv = canvasTexture(small ? 1280 : 1024, Math.round((small ? 1280 : 1024) * h / w));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: cv.tex, fog: false }));
    face.position.z = -0.022;
    group.add(face);

    // glare on the glass and a cool glow on the wall behind
    const glare = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: DECOR.gradient('glare'), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    glare.position.z = -0.019;
    group.add(glare);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, h * 2), new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: '#3a6f86', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.z = -0.15;
    if (!small) group.add(glow);

    parent.add(group);
    const screen = { cv: cv, kind: kind };
    game.screens.push(screen);
    redraws.push(() => game.drawScreen(screen));
  },

  // everything a page shows. While this stays the same the monitor is left alone
  state: function (game, kind) {
    const m = game.match, sv = game.save, at = game.rig.object3D.position;
    const people = kind === 'match' || kind === 'board' || kind === 'map' || kind === 'score' ? [game.me].concat(game.bots).map(p => [p.alive, p.kills, p.deaths, p.score, p.wins]) : 0;
    return JSON.stringify([m && [m.round, m.blue, m.red, m.target], game.phase, game.prepLeft, game.playing && Math.floor((performance.now() - game.roundStart) / 1000),
      game.woods, game.inArena, game.lastResult, people, game.me.hp, game.ammo, game.loadout, document.fonts && document.fonts.status,
      kind === 'status' ? sv : kind === 'carry' ? [sv.ammoType, sv.armor] : [sv.rifle, sv.xp], kind === 'map' ? [Math.round(at.x), Math.round(at.z)] : 0]);
  },

  draw: function (game, screen) {
    const cv = screen.cv, g = cv.g, m = game.match;
    const state = SCREENS.state(game, screen.kind);
    if (screen.state === state) return;
    screen.state = state;
    const W = 640, H = cv.h * 640 / cv.w;          // lay out on a 640 wide grid
    g.setTransform(cv.w / 640, 0, 0, cv.w / 640, 0, 0);
    const text = (t, x, y, size, color, font, align) => {
      g.font = (font === MONO ? '' : font === BODY ? '500 ' : 'bold ') + size + 'px ' + (font || HEAD);
      g.fillStyle = color || UI.white;
      g.textAlign = align || 'left';
      g.textBaseline = 'middle';
      g.fillText(t, x, y);
    };
    const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const secs = game.playing ? Math.floor((performance.now() - game.roundStart) / 1000) : 0;
    const clock = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
    const alive = team => game.bots.filter(b => b.alive && b.team === team).length + (team === 'blue' && game.inArena ? 1 : 0);

    rect(0, 0, W, H, UI.bg);
    for (let y = 44; y < H; y += 4) rect(0, y, W, 1, 'rgba(255,255,255,0.018)');
    rect(0, 0, W, 40, '#222920');
    rect(0, 40, W, 2, UI.olive);
    rect(14, 10, 5, 20, UI.olive);
    const woods = game.woods && (screen.kind === 'match' || screen.kind === 'board' || screen.kind === 'map');
    const result = screen.kind === 'match' && !game.playing && !m && game.lastResult;
    text(result ? 'MATCH RESULTS' : SCREEN_TITLE[screen.kind], 28, 21, 23, UI.white);
    const prep = game.phase === 'prep', live = game.playing ? 'LIVE MATCH' : prep ? 'GET READY' : m ? 'INTERMISSION' : 'STANDBY';
    rect(W - 24, 16, 9, 9, game.playing ? UI.red : prep ? UI.olive : UI.grey);
    text(live, W - 34, 21, 18, game.playing ? UI.red : UI.grey, HEAD, 'right');

    if (woods && screen.kind === 'map') {
      const pic = WOODS.groundPicture(), side = H - 62, k = pic.width / (WOODS.span * 2), cut = (WOODS.span - WOODS.EDGE) * k;
      g.drawImage(pic, cut, cut, pic.width - cut * 2, pic.width - cut * 2, 20, 52, side, side);
      const sx = x => 20 + (x + WOODS.EDGE) / (WOODS.EDGE * 2) * side, sz = z => 52 + (z + WOODS.EDGE) / (WOODS.EDGE * 2) * side;
      [['SAWMILL', 0, -6], ['LOG YARD', 26, 30], ['CAMP', -52, 48], ['CHECKPOINT', 8, 66], ['LAKE', -48, -46], ['HEIGHTS', 54, -50], ['SITE', 62, 18], ['CABINS', -64, 4]]
        .forEach(([name, x, z]) => { rect(sx(x) - 34, sz(z) - 8, 68, 16, 'rgba(12,14,16,0.7)'); text(name, sx(x), sz(z), 12, UI.white, HEAD, 'center'); });
      if (game.inArena) rect(sx(game.rig.object3D.position.x) - 4, sz(game.rig.object3D.position.z) - 4, 8, 8, '#ffb347');
      text('SNOWY', side + 44, 70, 22, UI.white, BODY);
      text('WOODLAND', side + 44, 94, 22, UI.white, BODY);
      text('FREE-FOR-ALL', side + 44, 130, 18, UI.olive);
      text('One life each round', side + 44, 156, 16, UI.grey, BODY);
      text('Last one standing wins', side + 44, 178, 16, UI.grey, BODY);
      text(FFA_ROUNDS + ' rounds win the match', side + 44, 200, 16, UI.grey, BODY);
    } else if (woods) {
      text('FREE-FOR-ALL  ROUND ' + (m ? m.round : '-'), 24, 60, 18, UI.olive);
      text((game.phase === 'prep' ? 'STARTS ' : 'TIME ') + game.timeLeft(), W - 24, 60, 22, UI.white, MONO, 'right');
      const rows = game.standings(), step = Math.min(22, (H - 130) / rows.length), size = Math.min(16, step * 0.85);
      [['ROUND', 340], ['TOTAL', 430], ['DEATHS', 530], ['WINS', 612]].forEach(([t, x]) => text(t, x, 82, 13, UI.grey, HEAD, 'right'));
      rows.forEach((p, i) => {
        const y = 100 + i * step;
        if (p === game.me) rect(16, y - step / 2, W - 32, step, '#333d2c');
        text(p.name + (p.alive === false && game.playing ? '  (out)' : ''), 28, y, size, p.alive === false && game.playing ? UI.grey : UI.white, BODY);
        [[p.score, 340], [p.kills, 430], [p.deaths, 530], [p.wins, 612]].forEach(([v, x]) => text(String(v || 0), x, y, size, UI.white, MONO, 'right'));
      });
      text(game.lastResult || 'Last one standing wins the round', 24, H - 16, 16, UI.olive, BODY);
    } else if (screen.kind === 'match') {
      [['TEAM BLUE', 'blue', W * 0.19, UI.blue], ['TEAM RED', 'red', W * 0.81, UI.red]].forEach(([name, team, x, color]) => {
        rect(x - 104, 54, 208, 146, '#1b2022');
        rect(x - 104, 54, 208, 4, color);
        text(name, x, 78, 24, color, HEAD, 'center');
        text(String(m ? m[team] : 0), x, 130, 66, UI.white, MONO, 'center');
        text(m ? alive(team) + ' ALIVE' : '— ALIVE', x, 182, 18, UI.grey, HEAD, 'center');
      });
      text(prep ? 'ROUND STARTS IN' : 'ROUND TIMER', W / 2, 74, 16, prep ? UI.olive : UI.grey, HEAD, 'center');
      text(prep ? '00:' + String(game.prepLeft).padStart(2, '0') : clock, W / 2, 112, 44, UI.white, MONO, 'center');
      text(m ? 'ROUND ' + m.round : 'NO ROUND', W / 2, 152, 20, UI.olive, HEAD, 'center');
      text(m ? 'FIRST TO ' + m.target : 'PICK A MODE', W / 2, 180, 18, UI.grey, HEAD, 'center');
      rect(20, H - 62, W - 40, 1, '#39403a');
      const mvp = [game.me].concat(game.bots).sort((a, b) => b.kills - a.kills)[0];
      const carry = ['primary', 'sidearm'].map(s => game.loadout[s]).filter(i => i !== null).map(i => RIFLES[i].name.toUpperCase()).join('  +  ');
      text(prep ? carry : game.lastResult || (game.playing ? 'ELIMINATE THE RED TEAM' : 'NO MATCH PLAYED YET'), 24, H - 38, 22, UI.white, BODY);
      if (m && mvp.kills) text('TOP: ' + mvp.name.toUpperCase() + '  ' + mvp.kills + ' K', W - 24, H - 38, 20, UI.olive, MONO, 'right');
    } else if (screen.kind === 'board') {
      text('#', 28, 62, 16, UI.grey);
      text('PLAYER', 66, 62, 16, UI.grey);
      text('TEAM', 320, 62, 16, UI.grey);
      [['K', 440], ['D', 520], ['K/D', 612]].forEach(([t, x]) => text(t, x, 62, 16, UI.grey, HEAD, 'right'));
      const rows = [game.me].concat(game.bots).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      const step = Math.min(30, (H - 84) / rows.length);
      rows.forEach((p, i) => {
        const y = 86 + i * step;
        rect(16, y - step / 2 + 1, W - 32, step - 2, p === game.me ? '#333d2c' : i % 2 ? '#181c1e' : '#1c2123');
        const color = p.team === 'blue' ? UI.blue : UI.red;
        const size = Math.min(19, step * 0.78);
        text(String(i + 1), 28, y, size, UI.grey, MONO);
        text(p.name, 66, y, size, UI.white, BODY);
        text(p.team.toUpperCase(), 320, y, size - 2, color);
        text(String(p.kills), 440, y, size, UI.white, MONO, 'right');
        text(String(p.deaths), 520, y, size, UI.white, MONO, 'right');
        text((p.kills / Math.max(1, p.deaths)).toFixed(1), 612, y, size, UI.olive, MONO, 'right');
      });
    } else if (screen.kind === 'status') {
      const sv = game.save, r = RIFLES[sv.rifle];
      const row = (label, value, y, color) => { text(label, 28, y, 18, UI.grey); text(value, 300, y, 20, color || UI.white, MONO, 'right'); };
      const hp = Math.max(0, Math.round(game.me.hp));
      row('HEALTH', hp + ' / 100', 70, hp > 50 ? '#7fce7a' : UI.red);
      rect(28, 86, 272, 10, '#2a302b');
      rect(28, 86, 272 * hp / 100, 10, hp > 50 ? '#7fce7a' : UI.red);
      row('ARMOR', sv.armor ? 'PLATE CARRIER' : 'CHEST RIG', 120);
      row('WEAPON', r.name.toUpperCase(), 150);
      row('AMMO', (game.ammo || 0) + ' / ' + r.mag, 180);
      rect(322, 56, 1, H - 76, '#39403a');
      text('PLAYER STATISTICS', 344, 68, 18, UI.olive);
      const stat = (label, value, y) => { text(label, 344, y, 18, UI.grey); text(value, 612, y, 20, UI.white, MONO, 'right'); };
      stat('LEVEL', game.level() + '  ' + RANKS[Math.min(RANKS.length - 1, game.level() - 1)], 100);
      rect(344, 116, 268, 7, '#2a302b');
      rect(344, 116, 268 * (sv.xp % 100) / 100, 7, UI.olive);
      stat('ELIMINATIONS', String(sv.totalKills), 146);
      stat('MATCH WINS', String(sv.wins), 176);
      stat('WIN STREAK', String(sv.winStreak), 206);
      stat('COINS', String(sv.coins), 236);
    } else if (screen.kind === 'score') {
      [['TEAM BLUE', 'blue', W * 0.25, UI.blue], ['TEAM RED', 'red', W * 0.75, UI.red]].forEach(([name, team, x, color]) => {
        rect(x - 140, 54, 280, H - 74, '#1b2022');
        rect(x - 140, 54, 280, 5, color);
        text(name, x, 88, 28, color, HEAD, 'center');
        text(String(m ? m[team] : 0), x, H / 2 + 22, 120, UI.white, MONO, 'center');
        text(m ? alive(team) + ' ALIVE' : '— ALIVE', x, H - 42, 24, UI.grey, HEAD, 'center');
      });
    } else if (screen.kind === 'timer') {
      text(prep ? 'ROUND STARTS IN' : 'ROUND TIMER', W / 2, 88, 26, prep ? UI.olive : UI.grey, HEAD, 'center');
      text(prep ? '00:' + String(game.prepLeft).padStart(2, '0') : clock, W / 2, H / 2 + 12, 120, UI.white, MONO, 'center');
      text(m ? 'ROUND ' + m.round + '    FIRST TO ' + m.target : 'PICK A MODE', W / 2, H - 50, 28, UI.olive, HEAD, 'center');
    } else if (screen.kind === 'carry') {
      const sv = game.save, line = (label, value, y) => { text(label, 28, y, 18, UI.grey); text(value, W - 28, y, 26, UI.white, BODY, 'right'); rect(24, y + 22, W - 48, 1, '#39403a'); };
      const gun = s => game.loadout[s] !== null && RIFLES[game.loadout[s]] ? RIFLES[game.loadout[s]].name.toUpperCase() : 'NONE';
      line('PRIMARY', gun('primary'), 86);
      line('SIDEARM', gun('sidearm'), 146);
      line('AMMO', (typeof AMMO !== 'undefined' && AMMO[sv.ammoType] ? AMMO[sv.ammoType].name : 'Standard').toUpperCase(), 206);
      line('ARMOR', sv.armor ? 'PLATE CARRIER' : 'CHEST RIG', 266);
    } else {
      // top-down view built from the real cover positions
      const scale = Math.min((H - 96) / 106, 3.4);
      const cx = 220, cz = 52 + (H - 70) / 2;
      const sx = x => cx + x * scale * 2.4, sz = z => cz + z * scale;
      g.strokeStyle = '#4b5446';
      g.lineWidth = 2;
      [1, -1].forEach(s => g.strokeRect(sx(-15), sz(s > 0 ? 2 : -52), 30 * scale * 2.4, 50 * scale));
      g.fillStyle = '#596052';
      game.solids.forEach(o => g.fillRect(sx(o.x - o.w), sz(o.z - o.d), o.w * scale * 4.8, o.d * scale * 2));
      game.bots.forEach(b => { if (b.alive && b.team === 'blue') rect(sx(b.el.object3D.position.x) - 4, sz(b.el.object3D.position.z) - 4, 8, 8, UI.blue); });
      if (game.inArena) rect(sx(game.rig.object3D.position.x) - 5, sz(game.rig.object3D.position.z) - 5, 10, 10, '#ffffff');
      const line = (label, value, y) => { text(label, 428, y, 16, UI.grey); text(value, 428, y + 22, 20, UI.white, BODY); };
      line('LOCATION', 'Twin Rooftops', 66);
      line('SIZE', '2 roofs, 30 x 50 m', 118);
      line('GAP', '4 m, no crossing', 170);
      if (H > 275) line('YOUR GRID', Math.round(game.rig.object3D.position.x || 0) + ' , ' + Math.round(game.rig.object3D.position.z || 0), 222);
      rect(428, H - 34, 10, 10, UI.blue); text('TEAMMATE', 444, H - 29, 15, UI.grey);
      rect(536, H - 34, 10, 10, '#fff'); text('YOU', 552, H - 29, 15, UI.grey);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    cv.tex.needsUpdate = true;
  }
};
