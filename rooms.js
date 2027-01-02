// The weapon modification room and the armor room: the holding stand, the live screens,
// the gear you wear, the mannequin you dress, and saved outfits. Built from bunker.js.

// what you can wear. weight in kg; head/body: share of a hit it stops; dur: how much it can stop before it is spent
const GEAR = {
  helmet: [{ name: 'No helmet', weight: 0, head: 0, dur: 0 },
    { name: 'Bump helmet', weight: 0.7, head: 0.15, dur: 25, price: 0, level: 1 },
    { name: 'Combat helmet', weight: 1.4, head: 0.35, dur: 50, price: 150, level: 2 },
    { name: 'M1 helmet', weight: 1.3, head: 0.3, dur: 45, price: 100, level: 1, model: 'm1' },
    { name: 'K6-3 helmet', weight: 2.7, head: 0.5, dur: 70, price: 250, level: 3, model: 'k6' },
    { name: 'Tactical headset', weight: 1.5, head: 0.4, dur: 55, price: 200, level: 2, model: 'tac' }],
  vest: [{ name: 'Chest rig', weight: 1.5, body: 0, dur: 0 },
    { name: 'Plate carrier', weight: 7, body: 0.4, dur: 60, model: 'vest' },           // the same 40% as ARMOR.blocks, which loads after this file
    { name: 'Body armor', weight: 9, body: 0.5, dur: 80, price: 300, level: 3, model: 'armor' },
    { name: 'Light chest rig', weight: 1.2, body: 0, dur: 0, price: 0, level: 1, model: 'rig' }],
  pack: [{ name: 'No pack', weight: 0, extra: 0 },
    { name: 'Assault pack', weight: 3, extra: 1, price: 100, level: 1 }],      // one more of each grenade per round

  // vests 2 and up are kept in save.vest; save.armor still says whether you have plates on
  worn: (save, slot) => slot === 'vest' ? (save.vest > 1 && GEAR.vest[save.vest] ? save.vest : save.armor ? 1 : 0) : Math.min(GEAR[slot].length - 1, save[slot] || 0),
  piece: (save, slot) => GEAR[slot][GEAR.worn(save, slot)],
  weight: save => ['helmet', 'vest', 'pack'].reduce((sum, s) => sum + GEAR.piece(save, s).weight, 0),
  mobility: save => 1 - Math.max(0, GEAR.weight(save) - 1.5) * 0.01,
  owns: function (save, slot, v) {
    if (!v) return true;
    if (slot === 'vest' && v === 1) return !!(save.armorOwned || (save.armor && !(save.vest > 1)));
    return !GEAR[slot][v].price || (save.gear || []).includes(slot + v);
  },
  // how much each piece can still stop this round
  wear: function (game) {
    return game.worn || (game.worn = { helmet: GEAR.piece(game.save, 'helmet').dur, vest: GEAR.piece(game.save, 'vest').dur });
  },
  absorb: function (game, amount, head) {
    const slot = head ? 'helmet' : 'vest', piece = GEAR.piece(game.save, slot), left = GEAR.wear(game);
    const stop = Math.min(left[slot], amount * ((head ? piece.head : piece.body) || 0));
    left[slot] -= stop;
    return amount - stop;
  },
  grenades: function (game) { const n = 2 + GEAR.piece(game.save, 'pack').extra; return { frag: n, flash: n }; },

  // put a piece on, buying it first if need be
  equip: function (game, slot, v) {
    const sv = game.save, piece = GEAR[slot][v];
    if (!GEAR.owns(sv, slot, v)) {
      if (slot === 'vest' && v === 1) { sv.vest = 0; sv.armor = false; game.buyArmor(); if (!sv.armor) return false; }
      else {
        if (game.level() < piece.level || sv.coins < piece.price) { game.deny(); return false; }
        sv.coins -= piece.price;
        (sv.gear = sv.gear || []).push(slot + v);
      }
    }
    if (slot === 'vest') {
      if (GEAR.worn(sv, 'vest') === 1) sv.armorOwned = true;
      sv.vest = v;
      sv.armor = GEAR.vest[v].body > 0;
    } else sv[slot] = v;
    GEAR.changed(game);
    return true;
  },
  changed: function (game) {
    game.worn = null;
    game.store();
    game.applyLook();
    if (game.body && game.body.legs.length) FPBODY.dress(game);
    game.dropVisual('primary');                 // your rifle rides further out over a pack
    game.refresh();
    SFX.touch(game, 620);
  },
  savePreset: function (game, n) {
    const sv = game.save;
    (sv.presets = sv.presets || {})[n] = { helmet: GEAR.worn(sv, 'helmet'), vest: GEAR.worn(sv, 'vest'), pack: GEAR.worn(sv, 'pack'),
      sleeve: sv.sleeve, tone: sv.tone, glove: sv.glove, fingerless: sv.fingerless };
    game.store();
    game.click(1100);
  },
  loadPreset: function (game, n) {
    const sv = game.save, p = (sv.presets || {})[n];
    if (!p) { game.deny(); return; }
    if (GEAR.worn(sv, 'vest') === 1) sv.armorOwned = true;
    ['helmet', 'pack'].forEach(slot => { if (GEAR.owns(sv, slot, p[slot])) sv[slot] = p[slot]; });
    if (GEAR.vest[p.vest] && GEAR.owns(sv, 'vest', p.vest)) { sv.vest = p.vest; sv.armor = GEAR.vest[p.vest].body > 0; }
    ['sleeve', 'tone', 'glove', 'fingerless'].forEach(k => { sv[k] = p[k]; });
    EXTRAS.look(game);
    GEAR.changed(game);
  }
};

// a backpack on the back of the standing body (used on you and on the mannequin)
function gearPack(s, v) {
  if (!v) return;
  s.cloth = 1;
  s.slab(0, 1.27, -0.2, 0.25, 0.34, 0.13, '#4b5138', 0, 0, 0, 0.03);
  s.slab(0, 1.21, -0.275, 0.18, 0.17, 0.045, '#444a33', 0, 0, 0, 0.015);
  s.slab(0, 1.4, -0.275, 0.16, 0.07, 0.03, '#565d41', 0, 0, 0, 0.01);
  [-0.135, 0.135].forEach(x => s.slab(x, 1.2, -0.2, 0.035, 0.15, 0.08, '#3f442f', 0, 0, 0, 0.012));
  s.cloth = 0;
}

const WEIGHT = [6.5, 4.3, 13, 4.17, 0.67, 0.87, 2.0, 3.4, 7.7];      // kg, same order as RIFLES
const PART_WEIGHT = { holo: 0.3, kobra: 0.25, okp: 0.26, dot: 0.22, reflex: 0.05, suppressor: 0.5, brake: 0.12, comp: 0.2, laser: 0.1, glaser: 0.1,
  light: 0.15, longbar: 0.45, heavybar: 0.6, griprub: 0.05, griptape: 0.02, foregrip: 0.12, bipod: 0.35, wrap: 0.1, mag40: 0.2, mag20: -0.05, mag200: 2.9, stockp: 0.5, stockw: 0.25, thermal: 0.9, thermal2: 0.6 };

const STAND = { x: -11.4, y: 1.2, z: -0.5 };          // weapon holder: middle of the cradle
const DUMMY = { x: 11.4, z: -0.5 };                   // the mannequin you dress

const ROOMS = {
  // ---------- building ----------
  build: function (game, kit) {
    const { box, cyl, sign, button, model, flat, metal, glow, root } = kit, Y = LOBBY.y;
    ROOMS.shells(kit);

    // == weapon modification ==
    // shop wall (on your left as you walk in): rifles above, sidearms below
    game.shopText = [];
    game.custom = [];
    let n = 0, p = 0;
    RIFLES.forEach((r, i) => {
      const pistol = !!r.pistol, k = pistol ? p++ : n++;
      const x = pistol ? -13.8 + (k % 3) * 2.3 : -13.95 + (k % 4) * 1.68, y = pistol ? 1.22 : k < 4 ? 3.05 : 2.14;
      box(metal, x, y, 4.85, pistol ? 1.9 : 1.6, pistol ? 0.4 : 0.36, 0.05, '#30343a');
      sign(x, y, 4.81, Math.PI, pistol ? 1.8 : 1.5, 0.34, r.name.toUpperCase());       // its name, in place of the gun
      game.shopText[i] = button(x, y - 0.38, 4.82, Math.PI, 1.35, 0.28, '', () => game.buy(i));
    });
    game.custom[1] = button(-9.2, 1.76, 4.82, Math.PI, 1.35, 0.28, '', () => game.cycle('ammoType', AMMO.length));
    sign(-11.5, 3.74, 4.84, Math.PI, 3.4, 0.4, 'WEAPON MODIFICATION');

    // the work shelf along the outer wall
    box(metal, -14.42, 0.94, -2.0, 0.86, 0.04, 5.4, '#6c7277');
    box(metal, -14.04, 0.93, -2.0, 0.04, 0.08, 5.4, '#c9a227');
    for (let z = -4.6; z <= 0.65; z += 1.05) box(metal, -14.62, 0.8, z, 0.5, 0.05, 0.05, '#2b2e31', 0, 0, 0.5);
    box(flat, -14.86, 0.6, -2.0, 0.04, 0.6, 5.4, '#2f3336');
    for (let k = 0; k < 9; k++) box(flat, -14.6, 1.03, -4.4 + k * 0.6, 0.3, 0.13, 0.4, ['#8a3b32', '#33566f', '#8a7a3a'][k % 3]);
    ARMORY.build(game, root);
    game.custom[0] = button(-14.8, 3.2, -3.2, Math.PI / 2, 1.6, 0.34, '', () => game.cycle('skin', SKINS.length));
    sign(-14.8, 2.3, 2.1, Math.PI / 2, 2.4, 0.8, 'Point at the screen and pull the trigger\nto change parts.\nThe stand just holds your gun\nso you can look at it');

    // the holding stand: a plinth, a column, a rail and two cradles that slide to fit the gun
    box(metal, STAND.x, 0.03, STAND.z, 0.75, 0.06, 1.1, '#3f4346');
    box(metal, STAND.x, 0.47, STAND.z, 0.16, 0.82, 0.2, '#2b2e31');
    box(metal, STAND.x, 0.9, STAND.z, 0.12, 0.06, 1.25, '#6c7277');
    for (let k = -5; k <= 5; k++) box(flat, STAND.x + 0.062, 0.9, STAND.z + k * 0.11, 0.004, 0.035, 0.008, '#d8d5cc');
    const cradle = () => {
      const g = new THREE.Group(), s = new Sculpt();
      s.box(0, -0.11, 0, 0.05, 0.2, 0.03, '#53585c');
      [-1, 1].forEach(k => s.box(k * 0.034, 0.014, 0, 0.014, 0.055, 0.04, '#1b1c1e'));
      s.box(0, -0.012, 0, 0.082, 0.018, 0.045, '#1b1c1e');
      g.add(s.mesh());
      g.position.set(STAND.x, Y + STAND.y - 0.05, STAND.z);
      root.add(g);
      return g;
    };
    game.cradles = [cradle(), cradle()];

    // tool cart beside the stand: the working drill and driver, a toolbox, oil, brushes, spare screwdrivers
    const cart = 1.35;
    box(metal, STAND.x, 0.86, cart, 0.6, 0.05, 0.55, '#6c7277');
    box(metal, STAND.x, 0.42, cart, 0.56, 0.03, 0.5, '#3f4346');
    [-0.27, 0.27].forEach(a => [-0.24, 0.24].forEach(b => { box(metal, STAND.x + a, 0.45, cart + b, 0.035, 0.84, 0.035, '#53585c'); cyl(flat, STAND.x + a, 0.035, cart + b, 0.035, 0.03, '#17181a', Math.PI / 2); }));
    box(flat, STAND.x, 0.53, cart, 0.44, 0.19, 0.24, '#8c2f26');
    box(metal, STAND.x, 0.65, cart, 0.26, 0.025, 0.03, '#c9ccd0');
    [0, 1, 2, 3].forEach(k => { cyl(flat, STAND.x - 0.2 + k * 0.045, 0.9, cart + 0.17, 0.012, 0.08, ['#b23a30', '#d0a020', '#33566f', '#b23a30'][k], Math.PI / 2); cyl(metal, STAND.x - 0.2 + k * 0.045, 0.9, cart + 0.08, 0.004, 0.1, '#c9ccd0', Math.PI / 2); });
    cyl(flat, STAND.x + 0.2, 0.95, cart + 0.17, 0.035, 0.13, '#3d4430');
    ['drill', 'driver'].forEach((kind, k) => {
      const t = ATTACH.tool(kind);
      t.position.set(STAND.x + 0.12 - k * 0.2, Y + (kind === 'drill' ? 1.0 : 0.91), cart - 0.1);
      root.add(t);
    });

    // screens: the weapon in front of you, what fits it, and your record on the right-hand wall
    game.roomScreens = [
      ROOMS.panelScreen(kit, -14.8, 2.28, -3.2, Math.PI / 2, 2.0, 1.25, 'weapon'),
      ROOMS.panelScreen(kit, -11.5, 2.05, -5.8, 0, 4.2, 2.1, 'career'),
      ROOMS.panelScreen(kit, 14.8, 2.3, -1.9, -Math.PI / 2, 2.9, 1.7, 'armor')
    ];
    sign(-11.5, 3.74, -5.84, 0, 2.4, 0.36, 'SERVICE RECORD');
    game.roomScreens.forEach(s => game.blockers.push(s.mesh));
    WARDROBE.build(game, root);

    // == armor ==
    // racks along the far wall: what you can take, with a button under each
    [1.34, 2.5].forEach(y => box(metal, 11.5, y, -5.66, 6.4, 0.05, 0.42, '#3f4240'));
    [8.25, 9.9, 11.4, 12.9, 14.75].forEach(x => box(metal, x, 1.45, -5.72, 0.06, 2.9, 0.32, '#2e3032'));
    game.gearItems = [];
    GEARMODELS.game = game;
    const item = (slot, v, x) => {
      const mesh = ROOMS.gearMesh(slot, v);
      mesh.position.set(x, Y + 1.365, -5.6);
      root.add(mesh);
      game.gearItems.push({ slot: slot, v: v, mesh: mesh });
      const b = button(x, 1.1, -5.42, 0, 1.25, 0.3, '', () => GEAR.equip(game, slot, GEAR.worn(game.save, slot) === v && slot !== 'vest' ? 0 : v));
      if (slot === 'vest') game.armorText = b; else game.gearItems[game.gearItems.length - 1].label = b;
    };
    item('helmet', 1, 9.1);
    item('helmet', 2, 10.65);
    item('vest', 1, 12.15);
    item('pack', 1, 13.8);
    // the supplied helmets, vests and gloves along the top shelf
    const top = (slot, v, x) => {
      const mesh = slot === 'glove' ? GEARMODELS.mesh(game, 'glove') : ROOMS.gearMesh(slot, v);
      mesh.position.set(x, Y + 2.525, -5.62);
      root.add(mesh);
      const b = button(x, 2.22, -5.42, 0, 0.74, 0.22, '', () => {
        if (slot === 'glove') { game.save.glove = v; EXTRAS.look(game); game.store(); SFX.touch(game, 620); }
        else GEAR.equip(game, slot, GEAR.worn(game.save, slot) === v && slot !== 'vest' ? 0 : v);
      });
      if (slot === 'glove') b.setAttribute('value', 'Tactical gloves');
      else game.gearItems.push({ slot: slot, v: v, mesh: mesh, label: b });
    };
    top('helmet', 3, 8.9); top('helmet', 4, 9.7); top('helmet', 5, 10.5);
    top('vest', 2, 11.55); top('vest', 3, 12.6);
    top('glove', GLOVES.length - 1, 13.6);
    sign(11.5, 3.74, -5.84, 0, 2.4, 0.36, 'ARMOR AND EQUIPMENT');

    // the mannequin, on a lit plinth in the middle of the room
    cyl(metal, DUMMY.x, 0.03, DUMMY.z, 0.45, 0.06, '#3f4346');
    cyl(metal, DUMMY.x, 0.065, DUMMY.z, 0.4, 0.015, '#c9a227');
    game.dummy = new THREE.Group();
    game.dummy.position.set(DUMMY.x, Y + 0.075, DUMMY.z);
    game.dummy.rotation.y = -Math.PI / 2;           // facing the door
    root.add(game.dummy);

    game.gloveText = { setAttribute: () => {} };       // the wardrobe screen shows the gloves

    // the two display stands and the lockers
    game.stands = [];
    [[-5.1, false], [-4.1, true]].forEach(([z, red]) => {
      box(metal, 14.35, 0.03, z, 0.7, 0.06, 0.7, '#3f4346');
      const stand = make(game.el, 'entity', { position: `14.35 ${Y + 0.06} ${z}`, rotation: '0 -90 0' });
      stand.object3D.add(makeSoldier(1, null, red, '#8b8a82', 'stand'));
      game.stands.push(stand);
    });
    for (let i = 0; i < 4; i++) {                 // lockers along the near wall
      const x = 9.4 + i * 0.9;
      box(metal, x, 1.1, 4.6, 0.84, 2.2, 0.52, '#56606a');
      box(flat, x - 0.26, 1.2, 4.33, 0.04, 0.2, 0.02, '#d0d3d6');
      [1.75, 1.85, 1.95].forEach(y => box(flat, x + 0.1, y, 4.33, 0.4, 0.03, 0.02, '#24282c'));
    }
  },

  // what both wings share: ribbed steel cladding, a concrete floor, hanging industrial lamps and soft shadows
  shells: function (kit) {
    const { box, cyl, flat, metal, glow, root } = kit, Y = LOBBY.y;
    const steel = new Batch(), floor = new Batch();
    steel.light = metal.light;
    floor.light = metal.light;
    [-1, 1].forEach(k => {
      const mid = k * 11.5;
      box(floor, mid, 0.002, -0.5, 6.7, 0.004, 10.7, '#8d8880');
      box(steel, k * 14.872, 1.75, -0.5, 0.012, 3.1, 10.7, '#79828a');
      box(steel, mid, 1.75, -5.872, 6.75, 3.1, 0.012, '#79828a');
      box(steel, mid, 1.75, 4.872, 6.75, 3.1, 0.012, '#79828a');
      box(metal, mid, 3.86, -2.4, 6.8, 0.2, 0.24, '#54585c');           // roof beams and a duct
      box(metal, mid, 3.86, 1.5, 6.8, 0.2, 0.24, '#54585c');
      cyl(metal, k * 9.2, 3.7, -0.5, 0.16, 10.7, '#8a9096', Math.PI / 2);
      [-2.4, 1.5].forEach(z => [k * 10.2, k * 12.9].forEach(x => {       // high-bay lamps
        cyl(metal, x, 3.64, z, 0.012, 0.3, '#222528');
        cyl(metal, x, 3.46, z, 0.2, 0.1, '#2b2e31');
        glow.add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 14), x, Y + 3.4, z, '#fff3d6');
      }));
    });
    root.add(floor.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('concrete'), fog: false })));
    root.add(steel.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, map: surface('corrugated'), fog: false })));

    const soft = (color, opacity, add) => new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: color, transparent: true, opacity: opacity, depthWrite: false, fog: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const shade = soft('#000000', 0.55), gloss = soft('#ffcf96', 0.14, true);
    const lay = (mat, x, y, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.position.set(x, Y + y, z); m.rotation.x = -Math.PI / 2; root.add(m); };
    [[STAND.x, STAND.z, 1.3, 1.9], [STAND.x, 1.35, 1.0, 1.0], [DUMMY.x, DUMMY.z, 1.4, 1.4], [-14.4, -2, 1.5, 6.2], [11.5, -5.6, 7, 1.2], [10.75, 4.5, 4.2, 1.0]]
      .forEach(([x, z, w, d]) => lay(shade, x, 0.01, z, w, d));
    [-1, 1].forEach(k => [-2.4, 1.5].forEach(z => [k * 10.2, k * 12.9].forEach(x => lay(gloss, x, 0.014, z, 2.4, 2.4))));      // sheen under each lamp
  },

  gearMesh: function (slot, v) {
    const model = GEAR[slot] && GEAR[slot][v] && GEAR[slot][v].model;
    if (model && GEARMODELS.game) return GEARMODELS.mesh(GEARMODELS.game, model);
    const s = new Sculpt(), g = new THREE.Group();
    if (slot === 'helmet') {
      const color = v === 1 ? '#8a7a55' : '#3b3b39';
      [[0.125, 0.02, 0.03], [0.118, 0.055, 0.04], [0.095, 0.092, 0.04], [0.06, 0.12, 0.028]].forEach(([r, y, h]) => s.limb([0, y - h / 2, 0], [0, y + h / 2, 0], r, r * 0.82, color, 16));
      if (v === 2) { s.box(0, 0.075, 0.105, 0.05, 0.045, 0.02, '#202225'); [-0.118, 0.118].forEach(x => s.box(x, 0.04, 0, 0.012, 0.022, 0.12, '#202225')); }
    } else if (slot === 'vest') {
      s.box(0, 0.19, 0, 0.3, 0.34, 0.12, '#413f36');
      [-0.09, 0.09].forEach(x => s.box(x, 0.39, 0, 0.065, 0.08, 0.09, '#413f36'));
      [-0.09, 0, 0.09].forEach(x => s.box(x, 0.11, 0.08, 0.075, 0.13, 0.045, '#4a483d'));
      s.box(0, 0.27, 0.065, 0.2, 0.06, 0.01, '#2b2e22');
    } else {
      s.box(0, 0.18, 0, 0.26, 0.35, 0.14, '#4b5138');
      s.box(0, 0.13, 0.09, 0.19, 0.18, 0.05, '#444a33');
      s.box(0, 0.37, 0, 0.1, 0.03, 0.03, '#2c2b26');
    }
    g.add(s.mesh());
    return g;
  },

  // the mannequin wears exactly what you do
  dressDummy: function (game) {
    const sv = game.save, helmet = GEAR.worn(sv, 'helmet');
    const key = [helmet, GEAR.worn(sv, 'vest'), sv.armor, GEAR.worn(sv, 'pack'), sv.sleeve, sv.tone, sv.glove, sv.fingerless, CHARS.ready('soldier')].join();
    if (game.dummyKey === key) return;
    game.dummyKey = key;
    game.dummy.children.slice().forEach(c => { game.dummy.remove(c); if (c.userData.own) c.geometry.dispose(); });
    if (CHARS.ready('soldier')) {                 // the soldier himself, in what you have on
      const s = new Sculpt();
      gearPack(s, GEAR.worn(sv, 'pack'));
      const pack = s.mesh();
      pack.userData.own = true;
      game.dummy.add(new THREE.Mesh(CHARS.standing(false), CHARS.material('soldier')), pack);
      const vest = GEARMODELS.vests[GEAR.worn(sv, 'vest')];
      if (vest) { const m = GEARMODELS.mesh(game, vest[0]); m.position.set(0, vest[1], -0.01); game.dummy.add(m); }
      if (helmet) {
        const m = ROOMS.gearMesh('helmet', helmet);
        m.position.set(0, GEAR.helmet[helmet].model ? ({ m1: 1.56, k6: 1.6, tac: 1.54 })[GEAR.helmet[helmet].model] : 1.74, -0.005);
        game.dummy.add(m);
      }
      FPBODY.dummyHands(game);
      return;
    }
    const look = { shirt: SLEEVES[sv.sleeve], pants: '#55554a', vest: '#413f36', pouch: '#4a483d', helmet: helmet === 1 ? '#8a7a55' : '#3b3b39',
      heavy: sv.armor, team: TEAM_SHIRT.blue, noHelmet: !helmet, bump: helmet === 1, noHands: true };
    const s = new Sculpt();
    dressTorso(s, look);
    frontPouches(s, look, 3);
    head(s, look);
    arm(s, look, -1, [-0.212, 1.43, -0.008], [-0.285, 1.175, -0.03], [-0.318, 0.94, 0.035], [-0.12, -0.96, 0.25], [-0.93, 0.05, 0.3], 0.55);
    arm(s, look, 1, [0.212, 1.43, -0.008], [0.285, 1.175, -0.03], [0.318, 0.94, 0.035], [0.12, -0.96, 0.25], [0.93, 0.05, 0.3], 0.55);
    legRig(s);
    hipMags(s, look);
    gearPack(s, GEAR.worn(sv, 'pack'));
    [-1, 1].forEach(side => { const leg = legParts(look, side, s.detail); s.join(leg.thigh); s.join(leg.shin); });
    const body = s.mesh();
    body.userData.own = true;
    game.dummy.add(body);
    FPBODY.dummyHands(game);
  },

  // ---------- screens ----------
  panelScreen: function (kit, x, y, z, turn, w, h, kind) {
    const cv = canvasTexture(1024, Math.round(1024 * h / w));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: cv.tex, fog: false, toneMapped: false }));
    const rim = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.08, h + 0.08), new THREE.MeshBasicMaterial({ color: '#17191b', fog: false }));
    rim.position.z = -0.006;
    mesh.add(rim);
    mesh.position.set(x, LOBBY.y + y, z);
    mesh.rotation.y = turn;
    kit.root.add(mesh);
    return { cv: cv, mesh: mesh, kind: kind, key: '' };
  },

  // a side view of the gun as it is now, parts and all
  // Drawing it means filling every triangle, which is slow, so each build of each gun is drawn once and kept
  silhouette: function (game, g, i, x, y, w, h) {
    const key = JSON.stringify([i, game.save.mods[i] || {}, w, h]), kept = ROOMS.pictures || (ROOMS.pictures = {});
    if (!kept[key]) {
      const copy = game.gunCopy(i);
      if (!copy) return false;
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      ROOMS.shape(cv.getContext('2d'), copy, 0, 0, w, h, '#b9d8ea');
      kept[key] = cv;
    }
    g.drawImage(kept[key], x, y);
    return true;
  },

  // the outline of any model, seen from the side (or from the front), fitted into a box
  shape: function (g, copy, x, y, w, h, color, front) {
    copy.updateMatrixWorld(true);
    const tris = [], v = new THREE.Vector3(), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    copy.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position) return;
      const p = o.geometry.attributes.position, ix = o.geometry.index, count = ix ? ix.count : p.count;
      for (let t = 0; t < count; t++) {
        v.fromBufferAttribute(p, ix ? ix.getX(t) : t).applyMatrix4(o.matrixWorld);
        const a = front ? v.x : -v.z;
        tris.push(a, v.y);
        lo[0] = Math.min(lo[0], a); lo[1] = Math.min(lo[1], v.y); hi[0] = Math.max(hi[0], a); hi[1] = Math.max(hi[1], v.y);
      }
    });
    const k = Math.min(w / (hi[0] - lo[0]), h / (hi[1] - lo[1]));
    const X = a => x + w / 2 + (a - (lo[0] + hi[0]) / 2) * k, Yy = b => y + h / 2 - (b - (lo[1] + hi[1]) / 2) * k;
    g.fillStyle = color;
    g.beginPath();
    for (let t = 0; t + 5 < tris.length; t += 6) {
      const ax = X(tris[t]), ay = Yy(tris[t + 1]), bx = X(tris[t + 2]), by = Yy(tris[t + 3]), cx = X(tris[t + 4]), cy = Yy(tris[t + 5]);
      // every triangle wound the same way, so overlaps fill instead of cancelling
      g.moveTo(ax, ay);
      if ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay) > 0) { g.lineTo(bx, by); g.lineTo(cx, cy); } else { g.lineTo(cx, cy); g.lineTo(bx, by); }
      g.closePath();
      if (t % 1800 === 1794) { g.fill(); g.beginPath(); }     // many small fills are far quicker than one huge one
    }
    g.fill();
  },

  // a screen button with a picture on it
  card: function (game, holder, x, y, w, h, action) {
    const b = game.button({ object3D: holder }, x, y, 0, w, h, ' ', action);
    const cv = canvasTexture(Math.round(w * 400), Math.round(h * 400));
    b.mesh.material.map = cv.tex;
    b.paint = (key, label, icon, on, show, front) => {
      b.mesh.visible = show !== false;
      if (b.key === key) return;
      b.key = key;
      const g = cv.g, W = cv.w, H = cv.h;
      g.fillStyle = on ? '#243d2a' : '#1b2228'; g.fillRect(0, 0, W, H);
      g.strokeStyle = on ? '#9fd67a' : '#49525a'; g.lineWidth = on ? 8 : 3; g.strokeRect(4, 4, W - 8, H - 8);
      const text = (t, ty, size, color, from, wide) => {
        g.font = 'bold ' + size + 'px "Roboto Condensed", sans-serif';
        g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(t, from + wide / 2, ty, wide - 12);
      };
      const tall = H > W * 0.35, side = icon && !tall ? H * 1.3 : 0;
      if (icon) ROOMS.shape(g, icon, tall ? W * 0.15 : 12, tall ? 12 : 12, tall ? W * 0.7 : side - 20, tall ? H * 0.5 : H - 24, on ? '#d5f0c4' : '#9fc3da', front);
      label.split('\n').forEach((line, n, all) => text(line, tall && icon ? H * 0.72 + n * H * 0.18 : H * (all.length > 1 ? 0.33 + n * 0.36 : 0.52), Math.round(Math.min(34, H * (n ? 0.16 : 0.24) + 6)), n ? '#b9c2c8' : '#f1f0ea', side, W - side));
      cv.tex.needsUpdate = true;
    };
    return b;
  },

  draw: function (game, scr) {
    const sv = game.save, i = sv.rifle, r = RIFLES[i], chosen = sv.mods[i] || {};
    const fitted = Object.values(chosen).map(partOf).filter(Boolean);
    const stats = [sv.coins, sv.totalKills, sv.wins, sv.winStreak, sv.xp, sv.owned.length, game.me.kills, game.me.deaths];
    const ammoNow = scr.kind === 'weapon' ? ROOMS.loaded(game, i) : '';
    const key = JSON.stringify(scr.kind === 'career' ? stats : scr.kind === 'armor' ? [sv.armor, sv.vest, sv.helmet, sv.pack, sv.sleeve, sv.tone, sv.glove, sv.fingerless, game.worn] :
      [i, ammoNow, chosen, sv.skin, sv.ammoType, !!(game.models[i] && game.models[i].getObject3D('mesh'))]);
    if (scr.key === key) return false;
    scr.key = key;
    const g = scr.cv.g, W = scr.cv.w, H = scr.cv.h;
    const text = (t, x, y, size, color, align) => { g.font = 'bold ' + size + 'px "Roboto Condensed", sans-serif'; g.fillStyle = color || '#e8ecef'; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    const grey = '#8c969e', blue = '#5fc0f0', green = '#9fd67a';
    g.fillStyle = '#0f1418'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d2a33'; g.fillRect(0, 0, W, 76);
    const title = t => text(t, 30, 40, 40, blue);
    const rows = (list, y0, step, size, x1) => list.forEach(([a, b, c], n) => { text(a, 30, y0 + n * step, size, grey); text(b, x1 || W - 30, y0 + n * step, size, c, 'right'); });

    if (scr.kind === 'weapon') {
      const ammo = AMMO[sv.ammoType];
      const kick = ['muzzle', 'grip', 'buttstock', 'barrel', 'pgrip'].reduce((k, s) => { const p = chosen[s] && partOf(chosen[s]); return k * (p && p.kick ? p.kick : 1); }, 1);
      const speed = Math.round(r.speed * ammo.speed * ((chosen.barrel && partOf(chosen.barrel).speed) || 1)), fall = 0.5 * r.drop * Math.pow(100 / speed, 2) * 100;
      title(r.name.toUpperCase());
      ROOMS.silhouette(game, g, i, 40, 92, W - 80, 190);
      rows([['DAMAGE (body)', String(Math.round(r.damage * ammo.damage))],
        ['FIRE RATE', r.bolt ? 'Bolt action, you cycle it' : Math.round(60 / r.reload) + ' rounds a minute' + (r.auto ? '' : ' at most')],
        ['HANDLING', ROOMS.handling(i, fitted) + ' / 100'],
        ['AMMO CAPACITY', game.capacity(i) + ' rounds'],
        ['RELOAD STATUS', ROOMS.loaded(game, i)],
        ['ACCURACY', speed + ' m/s, drops ' + fall.toFixed(0) + ' cm at 100 m'],
        ['RECOIL (muzzle climb)', (FEEL[i].rise * kick * 57.3).toFixed(1) + ' degrees'],
        ['WEIGHT', (WEIGHT[i] + fitted.reduce((s, p) => s + (PART_WEIGHT[p.id] || 0), 0)).toFixed(2) + ' kg'],
        ['FITTED', fitted.length ? fitted.map(p => p.name).join(', ').slice(0, 44) : 'Nothing']], 305, 35, 27);
    } else if (scr.kind === 'career') {
      title('SERVICE RECORD');
      const big = [['LEVEL', game.level()], ['CAREER KILLS', sv.totalKills], ['WINS', sv.wins], ['WIN STREAK', sv.winStreak]];
      big.forEach(([a, b], n) => { text(String(b), 140 + n * 248, 170, 100, '#ffffff', 'center'); text(a, 140 + n * 248, 248, 30, grey, 'center'); });
      rows([['Coins', String(sv.coins)], ['Experience', String(sv.xp)], ['Weapons owned', sv.owned.length + ' of ' + RIFLES.length], ['Last match', game.me.kills + ' kills, ' + game.me.deaths + ' deaths']], 320, 46, 32);
    } else {
      const head = GEAR.piece(sv, 'helmet'), vest = GEAR.piece(sv, 'vest'), left = GEAR.wear(game);
      title('ARMOR STATUS');
      rows([['PROTECTION', 'head ' + Math.round(head.head * 100) + '%     body ' + Math.round(vest.body * 100) + '%'],
        ['MOBILITY', Math.round(GEAR.mobility(sv) * 100) + '% of full speed'],
        ['WEIGHT', GEAR.weight(sv).toFixed(1) + ' kg'],
        ['DURABILITY', 'helmet ' + Math.round(left.helmet) + '/' + head.dur + '     vest ' + Math.round(left.vest) + '/' + vest.dur],
        ['HEAD', head.name], ['TORSO', vest.name], ['BACK', GEAR.piece(sv, 'pack').name],
        ['HANDS', GLOVES[sv.glove].name + (sv.fingerless ? ', fingerless' : '')]], 118, 56, 34);
    }
    scr.cv.tex.needsUpdate = true;
    return true;
  },

  // how quick a gun is to bring up: weight (with what is fitted) and how far it lags your hand
  handling: (i, fitted) => Math.max(5, Math.round(100 - (WEIGHT[i] + fitted.reduce((s, p) => s + (PART_WEIGHT[p.id] || 0), 0)) * 7 - FEEL[i].lag * 300)),

  // what is in the gun right now
  loaded: function (game, i) {
    const live = game.gunOut && game.save.rifle === i, r = live ? game : (game.rounds || {})[i];
    if (!r) return 'Loaded';
    if (!r.magIn) return r.chambered ? 'No magazine, 1 in the chamber' : 'No magazine';
    if (r.ammo <= 0) return 'Empty';
    return r.ammo + ' rounds, ' + (r.chambered ? 'ready to fire' : 'pull the handle to chamber');
  },

  // ---------- the weapon stand ----------
  // where the gun sits: centred on the stand, level, side on to the door
  centre: r => (r.muzzle[2] + (r.butt ? r.butt[2] : 0.07)) / 2,
  hold: function (game) {
    const r = RIFLES[game.save.rifle], gun = game.gun.object3D, parent = game.rightEl.object3D;
    parent.updateWorldMatrix(true, false);
    const p = parent.worldToLocal(new THREE.Vector3(STAND.x, LOBBY.y + STAND.y, STAND.z - ROOMS.centre(r)));
    gun.position.copy(p);
    gun.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    gun.updateWorldMatrix(true, true);
  },

  // let go of your gun over the stand and it stays there
  dock: function (game) {
    if (!game.inLobby || !game.gunOut || !game.mainOn || game.docked) return false;
    const at = game.gun.object3D.localToWorld(new THREE.Vector3().fromArray(RIFLES[game.save.rifle].hold));
    const d = at.sub(new THREE.Vector3(STAND.x, LOBBY.y + STAND.y, STAND.z));
    if (Math.abs(d.x) > 0.3 || Math.abs(d.y) > 0.3 || Math.abs(d.z) > 0.65) return false;
    ROOMS.park(game);
    return true;
  },

  park: function (game) {
    game.boltBy = null;
    game.docked = true;
    game.mainOn = game.twoHand = game.autoHeld = false;
    game.carry = game.bipodRest = null;
    game.seatGunHand();
    game.freeHand();
    ROOMS.hold(game);
    SFX.touch(game, 500);
    game.pulse('main', 0.6, 50);
  },

  take: function (game, hand) {
    if (!game.docked) return false;
    game.docked = false;
    if (hand === 'off') game.swapHands();
    game.mainOn = true;
    game.sticky = !game.holdToCarry();
    game.settled = null;
    game.seatGunHand();
    game.pulse('main', 0.45, 35);
    return true;
  },

  nearGun: function (game) {
    return game.gun.object3D.localToWorld(new THREE.Vector3().fromArray(RIFLES[game.save.rifle].hold));
  },

  // ---------- taking gear off the racks and dressing the mannequin ----------
  grab: function (game, hand) {
    if (!game.inLobby || game.gearHeld || (hand === 'main' && game.gunOut && game.mainOn) || (hand === 'off' && game.offBusy())) return false;
    const at = NADE.handAt(game, hand), sv = game.save, dy = LOBBY.y + 0.075;
    let found = game.gearItems.find(it => at.distanceTo(it.mesh.position.clone().setY(it.mesh.position.y + 0.12)) < 0.22);
    if (!found) {                                   // or take something off the mannequin
      const spots = [['helmet', new THREE.Vector3(DUMMY.x, dy + 1.75, DUMMY.z)], ['vest', new THREE.Vector3(DUMMY.x - 0.13, dy + 1.27, DUMMY.z)], ['pack', new THREE.Vector3(DUMMY.x + 0.22, dy + 1.25, DUMMY.z)]];
      const spot = spots.find(([slot, p]) => GEAR.worn(sv, slot) && at.distanceTo(p) < 0.2);
      if (spot) found = { slot: spot[0], v: GEAR.worn(sv, spot[0]), off: true };
    }
    if (!found) return false;
    const mesh = ROOMS.gearMesh(found.slot, found.v);
    mesh.position.set(0, found.slot === 'helmet' ? -0.06 : -0.2, -0.05);
    const holder = (hand === 'off' ? game.leftEl : game.rightEl).object3D;
    holder.add(mesh);
    // picked up by its top edge, which rests against your palm
    const box = GRIP.bounds(mesh, holder), top = box.getCenter(new THREE.Vector3()).setY(box.max.y);
    if (!box.isEmpty()) mesh.position.add(new THREE.Vector3(0, -0.016, -0.025).sub(top));
    game.gearHeld = { hand: hand, slot: found.slot, v: found.v, mesh: mesh, off: found.off };
    if (found.off) GEAR.equip(game, found.slot, 0);
    game.pulse(hand, 0.5, 35);
    return true;
  },

  release: function (game, hand) {
    const held = game.gearHeld;
    if (!held || held.hand !== hand) return false;
    const at = NADE.handAt(game, hand), up = at.y - LOBBY.y;
    held.mesh.parent.remove(held.mesh);
    game.gearHeld = null;
    if (Math.hypot(at.x - DUMMY.x, at.z - DUMMY.z) < 0.55 && up > 0.5 && up < 2.2) GEAR.equip(game, held.slot, held.v);
    return true;
  },

  // ---------- every frame ----------
  tick: function (game, time) {
    if (!game.inLobby) {
      if (game.docked) ROOMS.take(game, 'main');
      if (game.gearHeld) ROOMS.release(game, game.gearHeld.hand);
      return;
    }
    // the cradles slide to suit whatever is (or would be) on the stand
    const r = RIFLES[game.save.rifle], c = ROOMS.centre(r), base = LOBBY.y + STAND.y;
    const want = r.pistol ? [[r.hold[2], -0.09], [r.hold[2] - 0.08, -0.012]] : [[r.support[2], r.support[1] - 0.012], [r.butt[2] - 0.06, r.butt[1] - 0.075]];
    game.cradles.forEach((g, k) => {
      g.position.z += (STAND.z - c + want[k][0] - g.position.z) * 0.15;
      g.position.y += (base + want[k][1] - g.position.y) * 0.15;
    });
    if (time - (game.roomAt || 0) < 150) return;
    game.roomAt = time;
    ARMORY.tick(game);
    WARDROBE.tick(game);
    ROOMS.dressDummy(game);
    game.gearItems.forEach(it => {
      if (!it.label) return;
      const piece = GEAR[it.slot][it.v], state = GEAR.worn(game.save, it.slot) === it.v ? 'WEARING' : GEAR.owns(game.save, it.slot, it.v) ? 'Tap to wear' : 'Lv ' + piece.level + ' - ' + piece.price + ' coins';
      const words = piece.name + '\n' + state;
      if (it.words !== words) { it.words = words; it.label.setAttribute('value', words); }
    });
    game.roomScreens.some(s => ROOMS.draw(game, s));        // one redraw at a time
  }
};

// the customisation screen: pick the gun, a category, then the part. Every control is a real button you
// point at. Presets remember a whole build for each gun.
const ARMORY = {
  CATS: [['Optics', ['optic']], ['Muzzle', ['muzzle']], ['Barrel', ['barrel']], ['Underbarrel', ['grip']],
    ['Magazine', ['mag']], ['Stock', ['buttstock']], ['Grip', ['pgrip']], ['Other', ['side', 'stock']]],

  build: function (game, root) {
    const holder = new THREE.Group();
    holder.position.set(-14.8, LOBBY.y + 2.2, -0.7);
    holder.rotation.y = Math.PI / 2;
    root.add(holder);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.14), new THREE.MeshBasicMaterial({ color: '#0f1418', fog: false }));
    back.position.z = -0.01;
    holder.add(back);
    game.blockers.push(back);
    const button = (x, y, w, h, action) => game.button({ object3D: holder }, x, y, 0, w, h, '', action);
    const a = game.armory = { cat: 0, items: [], cats: [], presets: [] };
    a.prev = button(-1.08, 0.88, 0.4, 0.22, () => ARMORY.gun(game, -1));
    a.name = game.button({ object3D: holder }, 0, 0.88, 0, 1.6, 0.22, '', null);
    a.next = button(1.08, 0.88, 0.4, 0.22, () => ARMORY.gun(game, 1));
    ARMORY.CATS.forEach(([label], k) => {
      a.cats.push(button(-0.975 + (k % 4) * 0.65, 0.6 - Math.floor(k / 4) * 0.25, 0.62, 0.22, () => { a.cat = k; }));
    });
    for (let k = 0; k < 8; k++) a.items.push(ROOMS.card(game, holder, -0.65 + (k % 2) * 1.3, 0.06 - Math.floor(k / 2) * 0.24, 1.26, 0.22, () => ARMORY.pick(game, k)));
    for (let n = 1; n <= 3; n++) {
      const x = -0.875 + (n - 1) * 0.875;
      button(x - 0.21, -0.92, 0.4, 0.2, () => ARMORY.save(game, n)).setAttribute('value', 'Save ' + n);
      a.presets.push(button(x + 0.21, -0.92, 0.4, 0.2, () => ARMORY.load(game, n)));
    }
  },

  // the parts on offer in the open category, for the gun in your hands
  offer: function (game) {
    const slots = ARMORY.CATS[game.armory.cat][1];
    return PARTS.filter(p => slots.includes(p.slot) && ATTACH.allowed(game.save.rifle, p));
  },

  pick: function (game, k) {
    const list = ARMORY.offer(game), mods = game.save.mods[game.save.rifle] || {};
    if (k === 7) { ARMORY.CATS[game.armory.cat][1].forEach(slot => { if (mods[slot]) ATTACH.set(game, slot, null); }); return; }
    const p = list[k];
    if (p) ATTACH.set(game, p.slot, mods[p.slot] === p.id ? null : p.id);
  },

  // the next gun you own. One resting on the stand is swapped for the new one
  gun: function (game, step) {
    const owned = game.save.owned.slice().sort((x, y) => x - y), docked = game.docked;
    game.equip(owned[(owned.indexOf(game.save.rifle) + step + owned.length) % owned.length]);
    if (docked) ROOMS.park(game);
  },

  save: function (game, n) {
    const sv = game.save, i = sv.rifle;
    const all = sv.gunPresets = sv.gunPresets || {};
    (all[i] = all[i] || {})[n] = { mods: Object.assign({}, sv.mods[i]), skin: sv.skin, ammoType: sv.ammoType };
    game.store();
    game.click(1100);
  },

  load: function (game, n) {
    const sv = game.save, i = sv.rifle, p = ((sv.gunPresets || {})[i] || {})[n];
    if (!p) { game.deny(); return; }
    sv.mods[i] = Object.assign({}, p.mods);
    sv.skin = p.skin;
    sv.ammoType = p.ammoType;
    game.store();
    game.applyLook();
    ATTACH.fit(game);
    game.remag();
    game.dropVisual(slotOf(i));
    game.refresh();
    SFX.touch(game, 300);
  },

  tick: function (game) {
    const a = game.armory, sv = game.save, i = sv.rifle, mods = sv.mods[i] || {};
    const say = (b, text, show) => { b.mesh.visible = show !== false; if (b.words !== text) { b.words = text; b.setAttribute('value', text); } };
    say(a.prev, '<');
    say(a.next, '>');
    say(a.name, RIFLES[i].name);
    ARMORY.CATS.forEach(([label, slots], k) => say(a.cats[k], (k === a.cat ? '[ ' + label + ' ]' : label) + (slots.some(s => mods[s]) ? ' \u25cf' : '')));
    const list = ARMORY.offer(game);
    const icons = ARMORY.icons || (ARMORY.icons = {});
    for (let k = 0; k < 7; k++) {
      const p = list[k];
      if (!p) { a.items[k].paint('empty' + k, k ? ' ' : 'Nothing for this gun', null, false, !k); continue; }
      const on = mods[p.slot] === p.id, open = ATTACH.unlocked(game, p);
      const words = (on ? '\u2713 ' : '') + p.name + '\n' + (on ? 'Equipped' : open ? 'Press to fit' : 'Level ' + (PART_LEVEL[p.id] || 1));
      a.items[k].paint(p.id + words, words, icons[p.id] || (icons[p.id] = ATTACH.build(p.id)), on);
    }
    const some = ARMORY.CATS[a.cat][1].some(s => mods[s]);
    a.items[7].paint('remove' + some + (list.length > 0), some ? 'Remove' : 'Nothing fitted', null, false, list.length > 0);
    a.presets.forEach((b, k) => say(b, 'Load ' + (k + 1) + (((sv.gunPresets || {})[i] || {})[k + 1] ? ' \u25cf' : '')));
  }
};

// the armor room's screen: everything you wear, picked by pointing. The mannequin and the stats follow
const WARDROBE = {
  build: function (game, root) {
    const holder = new THREE.Group();
    holder.position.set(14.8, LOBBY.y + 2.1, 1.4);
    holder.rotation.y = -Math.PI / 2;
    root.add(holder);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.3), new THREE.MeshBasicMaterial({ color: '#0f1418', fog: false }));
    back.position.z = -0.01;
    holder.add(back);
    game.blockers.push(back);
    const card = (x, y, w, h, action) => ROOMS.card(game, holder, x, y, w, h, action);
    const w = game.wardrobe = { icons: {} };
    w.title = game.button({ object3D: holder }, 0, 1.0, 0, 2.7, 0.18, 'EQUIPMENT', null);
    w.gear = [0, 1, 2, 3, 4, 5].map(v => ['helmet', v, -1.15 + v * 0.46, 0.68, 0.45])
      .concat([['vest', 0], ['vest', 1], ['vest', 2], ['vest', 3], ['pack', 0], ['pack', 1]].map(([slot, v], k) => [slot, v, -1.15 + k * 0.46, 0.28, 0.45]))
      .map(([slot, v, x, y, width]) => ({ slot: slot, v: v, card: card(x, y, width, 0.36, () => GEAR.equip(game, slot, v)) }));
    w.gloves = GLOVES.map((gl, n) => card(-1.12 + n * 0.56, -0.1, 0.54, 0.24, () => { game.save.glove = n; EXTRAS.look(game); game.store(); }));
    game.cutText = card(-0.9, -0.4, 0.86, 0.24, () => { game.save.fingerless = !game.save.fingerless; EXTRAS.look(game); game.store(); });
    game.custom[3] = card(0, -0.4, 0.86, 0.24, () => game.cycle('sleeve', SLEEVES.length));
    game.custom[2] = card(0.9, -0.4, 0.86, 0.24, () => game.cycle('tone', TONES.length));
    w.presets = [1, 2, 3].map(n => {
      const x = -0.92 + (n - 1) * 0.92;
      const save = card(x - 0.22, -0.78, 0.4, 0.24, () => GEAR.savePreset(game, n));
      save.paint('save' + n, 'Save ' + n);
      return card(x + 0.22, -0.78, 0.4, 0.24, () => GEAR.loadPreset(game, n));
    });
    // custom[2], custom[3] and cutText are also written by refresh(); the cards paint themselves
    [game.custom[2], game.custom[3], game.cutText].forEach(b => { b.setAttribute = () => {}; });
  },

  tick: function (game) {
    const w = game.wardrobe, sv = game.save;
    w.gear.forEach(it => {
      const piece = GEAR[it.slot][it.v], on = GEAR.worn(sv, it.slot) === it.v, owned = GEAR.owns(sv, it.slot, it.v);
      const price = it.slot === 'vest' && it.v === 1 ? ARMOR : piece;
      const words = (on ? '\u2713 ' : '') + piece.name + '\n' + (on ? 'Equipped' : owned ? 'Press to wear' : 'Lv ' + price.level + ' - ' + price.price + ' coins');
      const icon = it.v || it.slot === 'vest' ? w.icons[it.slot + it.v] || (w.icons[it.slot + it.v] = ROOMS.gearMesh(it.slot, it.v)) : null;
      it.card.paint(words + GEARMODELS.count, words, icon, on, true, true);
    });
    w.gloves.forEach((b, n) => { const on = sv.glove === n; b.paint(GLOVES[n].name + on, (on ? '\u2713 ' : '') + GLOVES[n].name, null, on); });
    game.cutText.paint('cut' + sv.fingerless, sv.fingerless ? 'Fingerless' : 'Full fingers');
    game.custom[3].paint('sleeve' + sv.sleeve, 'Sleeves ' + (sv.sleeve + 1) + ' of ' + SLEEVES.length);
    game.custom[2].paint('tone' + sv.tone, 'Skin tone ' + (sv.tone + 1) + ' of ' + TONES.length);
    w.presets.forEach((b, n) => { const has = !!(sv.presets || {})[n + 1]; b.paint('load' + n + has, 'Load ' + (n + 1) + (has ? ' \u25cf' : '')); });
  }
};
