// Walking around the bunker (built in bunker.js), and the choices you make there.

const GLOVES = [{ name: 'Bare hands' }, { name: 'Black gloves', color: '#1b1c1e' },
  { name: 'Olive gloves', color: '#4d5534' }, { name: 'Tan gloves', color: '#9a805a' }, { name: 'Tactical gloves', color: '#3f4236' }];

const EXTRAS = {
  room: function (x, z) { return x < -8 ? 'weapons' : x > 8 ? 'armor' : 'main'; },

  walk: function (p, oldX, oldZ) {
    const inside = (x, z, list) => list.some(r => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]);
    const ok = (x, z) => inside(x, z, WALK) && !inside(x, z, FURNITURE);
    if (ok(p.x, p.z)) return;
    if (!ok(oldX, oldZ)) {          // you stepped into a wall in real life: let the stick bring you back out
      const far = (x, z) => Math.min(...WALK.map(r => Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - z, 0, z - r[3]))));
      if (far(p.x, p.z) < far(oldX, oldZ)) return;
    }
    if (ok(p.x, oldZ)) p.z = oldZ;
    else if (ok(oldX, p.z)) p.x = oldX;
    else { p.x = oldX; p.z = oldZ; }
  },

  setup: function (game) {
    EXTRAS.look(game);
  },

  look: function (game) {
    game.store();
    game.applyLook();
    game.gloveText.setAttribute('value', GLOVES[game.save.glove].name);
    game.cutText.setAttribute('value', game.save.fingerless ? 'Fingerless' : 'Full fingers');
  },

  tick: function (game) {
    // only draw the new rooms and wall guns while you are in the bunker
    game.wing.visible = game.inLobby;
    // the see-through glows, light pools and screen glare are painted over the walls a second and third time: too dear down here
    if (game.inLobby && !game.noGlow && game.frames > 30) {
      game.noGlow = true;
      [game.wing, game.bunkerDecor].forEach(g => g && g.traverse(o => {
        const m = o.material;
        if (o.isMesh && m && m.transparent && m.blending === THREE.AdditiveBlending) o.visible = false;
        else if (o.isMesh && m && m.transparent && m.map && Object.values(DECOR.cache).includes(m.map)) o.visible = false;
      }));
    }
    const fog = game.el.object3D.fog;
    if (fog) {
      if (game.inLobby && fog.near !== 400) { game.fogWas = [fog.near, fog.far]; fog.near = 400; fog.far = 900; }
      else if (!game.inLobby && fog.near === 400 && game.fogWas) { fog.near = game.fogWas[0]; fog.far = game.fogWas[1]; }
    }
    if (LOOK.outdoors) LOOK.outdoors.visible = !game.inLobby;
    // nor are the rooftops or the players standing on them drawn from down here
    if (!game.woods) {
      game.roofsRoot.visible = !game.inLobby;
      const away = game.inLobby && !game.match;
      if (away) { game.bots.forEach(b => { b.el.object3D.visible = false; }); game.botsAway = true; }
      else if (game.botsAway) { game.bots.forEach(b => { b.el.object3D.visible = true; }); game.botsAway = false; }
    }
    if (!game.inLobby) { game.lobbyGuns.forEach(g => { g.object3D.visible = false; }); return; }
    const eye = game.el.camera.getWorldPosition(EXTRAS.eye || (EXTRAS.eye = new THREE.Vector3()));
    game.lobbyGuns.forEach(g => { const p = g.object3D.position; g.object3D.visible = BUNKER.sees(eye, p.x, p.z, 1.2); });
    (game.culls || []).forEach(c => { c.wrap.visible = BUNKER.sees(eye, c.o.position.x + c.off.x, c.o.position.z + c.off.z, c.r); });
  }
};
