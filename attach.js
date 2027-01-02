// Weapon attachments: optics, muzzle devices, barrels, lasers, lights, grips, wraps, what each part does to
// the gun and what level unlocks it. They are picked on the armory screen (rooms.js).
// Parts are built pointing down -z, the same way as your rifle.

// Every part here is one of the supplied 3D models. A part with no model is not offered.
const PARTS = [
  { id: 'holo', slot: 'optic', name: 'EOTech holo', model: 'P_holo' },
  { id: 'kobra', slot: 'optic', name: 'Kobra sight', model: 'P_kobra' },
  { id: 'okp', slot: 'optic', name: 'OKP sight', model: 'P_okp' },
  { id: 'dot', slot: 'optic', name: 'Tube red dot', model: 'P_dot' },
  // a different can for each gun, by gun number
  { id: 'suppressor', slot: 'muzzle', name: 'Suppressor', quiet: true, kick: 0.8, flash: 0.18,
    models: ['S_cloth', 'S_pbs01', 'S_pbs5', 'S_mg3', 'S_ins9mm', 'S_sec9mm', 'S_black45s', 'S_socom', 'S_socom', 'S_tirant45'] },
  { id: 'laser', slot: 'side', name: 'Laser sight', laser: '#ff2a20', model: 'P_laser' },
  { id: 'light', slot: 'side', name: 'X300U light', light: true, model: 'P_light' },
  { id: 'foregrip', slot: 'grip', name: 'Fortis grip', kick: 0.85, model: 'P_fortis' },
  { id: 'afg', slot: 'grip', name: 'Angled grip', kick: 0.9, model: 'P_afg' },
  { id: 'rungol', slot: 'grip', name: 'Rungol grip', kick: 0.85, model: 'P_rungol' },
  { id: 'mag60', slot: 'mag', name: '60 round mag', rounds: 60, stretch: 1.0001, only: 7, model: 'P_mag60' }     // stretch only keeps its caches apart
];
// level that unlocks each part (1 if not listed)
const PART_LEVEL = { kobra: 2, okp: 2, suppressor: 3, mag60: 3 };
const SUPPRESSOR_LENGTH = { S_cloth: 0.24, S_pbs01: 0.2, S_pbs5: 0.22, S_mg3: 0.2, S_ins9mm: 0.17, S_sec9mm: 0.16, S_black45s: 0.19, S_socom: 0.17, S_tirant45: 0.185 };
const VERTICAL_GRIPS = ['foregrip', 'rungol'];        // your other hand wraps these; the angled one you hold as the handguard

// the part files, loaded once and copied wherever they are needed
const PARTMODELS = {
  loaded: {}, waiting: {}, count: 0,
  names: () => [].concat(...PARTS.map(p => p.models || [p.model])).filter((n, i, all) => all.indexOf(n) === i),
  load: function (game, name, then) {
    if (this.loaded[name]) { if (then) then(this.loaded[name]); return; }
    const queue = this.waiting[name];
    if (queue) { if (then) queue.push(then); return; }
    this.waiting[name] = then ? [then] : [];
    const e = document.createElement('a-entity');
    e.setAttribute('visible', 'false');
    e.addEventListener('model-loaded', ev => {
      const model = ev.detail.model;
      model.traverse(o => {
        o.userData.shared = true;
        if (o.isMesh && o.material.name === 'lamp') { o.material = new THREE.MeshBasicMaterial({ color: '#35342f' }); o.material.userData.lamp = true; }
      });
      this.loaded[name] = model;
      this.count++;
      this.waiting[name].forEach(fn => fn(model));
      delete this.waiting[name];
      // once everything is in, dress the gun you are holding again
      if (this.count === this.names().length) { ATTACH.fit(game); game.dropVisual(slotOf(game.save.rifle)); }
    });
    e.setAttribute('gltf-model', 'url(' + name + '.glb?v=46)');
    game.el.appendChild(e);
  }
};
const BARREL_EXTRA = 0.12;      // what a long barrel adds, in metres
const partOf = id => PARTS.find(p => p.id === id);

// measured on each model so parts sit flush, same order as RIFLES (the pistols take less, see PISTOL_OPTIC)
const RIFLE_MOUNTS = [
  { grip: [0, -0.016, -0.37], side: [0.027, 0.008, -0.39], stock: [0, 0.042, 0.2], optic: [0, 0.058, -0.09] },          // AWM
  { grip: [0, 0.0, -0.37], side: [0.027, 0.028, -0.4], stock: [0, 0.044, 0.15], optic: [0, 0.056, -0.06] },             // SVD
  { grip: [0, 0.0, -0.42], side: [0.04, 0.038, -0.52], stock: [0, 0.07, 0.17], optic: [0, 0.092, -0.12] },              // Barrett
  { grip: [0, 0.008, -0.34], side: [0.027, 0.034, -0.39], optic: [0, 0.083, -0.11], buttstock: [0, 0.028, 0.29] },       // MCX Spear
  null, null, null,
  { grip: [0, 0.007, -0.28], side: [0.031, 0.036, -0.31], stock: [0, 0.055, 0.2], optic: [0, 0.064, -0.08],
    mag: [0, -0.09, -0.134], buttstock: [0, 0.035, 0.2] },                                                              // M4A1
  { grip: [0, -0.028, -0.27], side: [0.035, 0.0, -0.31], optic: [0, 0.079, -0.08] },                                     // M249
  null,                                                                                                                // Glock .50
  null,                                                                                                                // revolver
  {}                                                                                                                   // shotgun
];
const SNAPS = ['muzzle', 'mag', 'buttstock'];      // these go on without screws
const PISTOL_OPTIC = [[0, 0.056, 0.012], [0, 0.055, -0.03], [0, 0.052, -0.11]];   // Glock slide, Luger receiver, Eagle's barrel rail

const ATTACH = {
  mats: null,
  // a group holding the part's model, now or as soon as it arrives. `gun` picks the suppressor
  build: function (id, gun) {
    if (!ATTACH.mats) {
      const m = (name, color, rough) => { const x = new THREE.MeshStandardMaterial({ color: color, roughness: rough }); x.name = name; DECOR.shine(x); return x; };
      ATTACH.mats = { black: m('Metal', '#25262a', 0.55), dark: m('Metal', '#3a3d41', 0.5), steel: m('Brushed', '#8a8f94', 0.35), tan: m('Polymer', '#8a7552', 0.8) };
    }
    const part = partOf(id), g = new THREE.Group();
    g.userData.id = id;
    if (!part) return g;
    const name = part.models ? part.models[gun === undefined ? ATTACH.game.save.rifle : gun] : part.model;
    PARTMODELS.load(ATTACH.game, name, model => g.add(model.clone()));
    return g;
  },

  // the 60 round magazine takes the place of the gun's own, inside the same node
  swapMag: function (mag, name) {
    const model = name && PARTMODELS.loaded[name];
    if (model && !mag.was) {
      let src = null;
      model.traverse(o => { if (o.isMesh && !src) src = o; });
      if (mag.isMesh) {
        mag.was = { geometry: mag.geometry, material: mag.material };
        mag.geometry = src.geometry; mag.material = src.material;
      } else {
        const own = mag.children.filter(c => c.name !== 'rounds' && c.name !== 'count');
        own.forEach(c => mag.remove(c));
        const add = new THREE.Mesh(src.geometry, src.material);
        mag.add(add);
        mag.was = { own: own, add: add };
      }
    } else if (!model && mag.was) {
      if (mag.was.geometry) { mag.geometry = mag.was.geometry; mag.material = mag.was.material; }
      else { mag.remove(mag.was.add); mag.was.own.forEach(c => mag.add(c)); }
      mag.was = null;
    }
  },

  // where a slot sits on a gun, or null if that gun can't take it
  mount: function (i, slot) {
    if (slot === 'barrel') return [0, RIFLES[i].muzzle[1], RIFLES[i].muzzle[2]];
    if (slot === 'pgrip') return RIFLES[i].hold;
    const r = RIFLES[i];
    if (slot === 'muzzle') return [0, r.muzzle[1], r.muzzle[2] + (r.device || 0)];      // takes the place of the factory device
    if (!r.pistol) return RIFLE_MOUNTS[i][slot] || null;
    return slot === 'side' && r.rail ? r.rail : null;
  },

  allowed: function (i, part) {
    return !!part && !RIFLES[i].cylinder && !RIFLES[i].tube && !!ATTACH.mount(i, part.slot) && (part.only === undefined || [].concat(part.only).includes(i));
  },

  on: function (game, slot) {
    const chosen = game.save.mods[game.save.rifle];
    return chosen && chosen[slot] ? partOf(chosen[slot]) : null;
  },

  // ---------- put the saved parts on the gun and update what they do ----------
  fit: function (game) {
    if (!game.mods) return;
    const i = game.save.rifle, r = RIFLES[i], chosen = game.save.mods[i] || {};
    while (game.mods.children.length) game.mods.remove(game.mods.children[0]);
    Object.keys(chosen).forEach(slot => {
      const part = partOf(chosen[slot]);
      if (!part || !ATTACH.allowed(i, part) || slot === 'mag') return;     // a magazine is the gun's own, reshaped
      const mesh = ATTACH.build(part.id, i);
      mesh.userData.id = part.id;
      mesh.position.fromArray(ATTACH.mount(i, slot));
      if (slot === 'optic') mesh.add(OPTICS.reticle(part.id));
      if (r.pistol && slot === 'side') { mesh.scale.setScalar(0.75); mesh.rotation.z = -Math.PI / 2; }      // hangs under the rail
      mesh.userData.slot = slot;
      game.mods.add(mesh);
    });
    // an optic replaces the magnifying scope
    const sight = ATTACH.on(game, 'optic');
    const optic = sight && ATTACH.allowed(i, sight) ? sight : null;
    game.optic = optic;
    const model = game.models[i] && game.models[i].getObject3D('mesh');
    if (model) {
      // on the M4 the 'scope' part is the fold-down iron sights
      const scope = model.getObjectByName('scope'), stock = model.getObjectByName('stock'), mag = model.getObjectByName('magazine');
      const butt = ATTACH.on(game, 'buttstock'), ext = ATTACH.on(game, 'mag');
      if (scope) scope.visible = !optic;
      const device = model.getObjectByName('device');
      if (device) device.visible = !ATTACH.on(game, 'muzzle');
      if (stock) stock.visible = !(butt && ATTACH.allowed(i, butt));
      if (mag) {
        const fitted = ext && ATTACH.allowed(i, ext) ? ext : null;
        ATTACH.swapMag(mag, fitted && fitted.model);
        mag.scale.y = fitted ? fitted.stretch : 1;
      }
    }
    const eye = document.getElementById('scope').object3D;
    eye.visible = !r.pistol && !r.irons && !optic;
    if (optic) {
      const at = ATTACH.mount(i, 'optic'), k = r.pistol ? 0.85 : 1;
      eye.position.set(0, at[1] + OPTICS.WINDOWS[optic.id].y * k, at[2] + (OPTICS.WINDOWS[optic.id].eye || 0));
    } else eye.position.fromArray(r.eye);
    const muzzle = ATTACH.on(game, 'muzzle');
    const tip = muzzle ? ATTACH.mount(i, 'muzzle').slice() : r.muzzle.slice();
    const barrel = ATTACH.on(game, 'barrel'), ext = barrel && barrel.id === 'longbar' ? BARREL_EXTRA * (r.pistol ? 0.65 : 1) : 0;
    tip[2] -= ext;
    game.mods.children.forEach(m => { if (m.userData.slot === 'muzzle') m.position.z -= ext; });
    if (muzzle) tip[2] -= SUPPRESSOR_LENGTH[muzzle.models[i]];
    game.fx.muzzle.fromArray(tip);
    game.fx.flash.position.fromArray(tip);
    BIPOD.fit(game, i);
  },

  screws: function () {},      // the supplied models carry their own screws

  // ---------- choosing parts (the armory screen) ----------
  unlocked: function (game, part) { return game.level() >= (PART_LEVEL[part.id] || 1) || (game.save.partsOwned || []).includes(part.id); },

  // put a part in a slot of the gun you have equipped, or empty the slot (id = null)
  set: function (game, slot, id) {
    const i = game.save.rifle, mods = game.save.mods[i] = game.save.mods[i] || {};
    if (id) {
      const part = partOf(id);
      if (!ATTACH.allowed(i, part) || !ATTACH.unlocked(game, part)) { game.deny(); return false; }
      mods[slot] = id;
    } else delete mods[slot];
    game.store();
    ATTACH.fit(game);
    game.dropVisual(slotOf(i));
    if (slot === 'mag') game.remag();
    SFX.touch(game, 300);
    return true;
  },

  tool: function (kind) {
    const s = new Sculpt();
    if (kind === 'drill') {
      s.box(0, 0, 0.01, 0.05, 0.055, 0.11, '#d0a020');
      s.limb([0, 0, -0.045], [0, 0, -0.075], 0.017, 0.012, '#2a2c2f', 12);
      s.limb([0, -0.02, 0.03], [0, -0.09, 0.055], 0.018, 0.017, '#222', 10);
      s.box(0, -0.1, 0.06, 0.05, 0.03, 0.065, '#d0a020');
      s.box(0, -0.04, 0.0, 0.012, 0.025, 0.012, '#b23a30');
    } else {
      s.limb([0, 0, 0.02], [0, 0, 0.11], 0.015, 0.017, '#b23a30', 10);
      s.limb([0, 0, 0.11], [0, 0, 0.125], 0.017, 0.012, '#222', 10);
    }
    const group = new THREE.Group();
    const mesh = s.mesh();
    group.add(mesh);
    const bit = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.07, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.6, roughness: 0.3 }));
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.0015, 0.012), shaft.material);
    tip.position.z = -0.038;
    bit.add(shaft, tip);
    bit.position.z = kind === 'drill' ? -0.11 : -0.015;
    group.add(bit);
    group.userData.bit = bit;
    return group;
  },

  setup: function (game) {
    ATTACH.game = game;
    // parts that left the game come off saved guns and presets; everything else in the save is untouched
    const strip = mods => Object.keys(mods || {}).forEach(s => { if (!partOf(mods[s])) delete mods[s]; });
    Object.values(game.save.mods || {}).forEach(strip);
    Object.values(game.save.gunPresets || {}).forEach(set => Object.values(set).forEach(p => strip(p.mods)));
    PARTMODELS.names().forEach(n => PARTMODELS.load(game, n));
    const viz = document.getElementById('viz').object3D;
    game.mods = new THREE.Group();
    viz.add(game.mods);
    // laser beam and dot, flashlight spot: all cheap additive shapes, no real lights
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: DECOR.gradient('soft'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: '#fff0c8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.2, 1.2, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.6),
      new THREE.MeshBasicMaterial({ map: DECOR.gradient('beam'), color: '#fff0c8', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    [beam, dot, spot, cone].forEach(o => { o.visible = false; game.el.object3D.add(o); });
    game.beamFx = { beam: beam, dot: dot, spot: spot, cone: cone };
    game.devicesOn = true;
    // parts already on your guns stay yours, whatever your level
    if (!game.save.partsOwned) game.save.partsOwned = [].concat(...Object.values(game.save.mods || {}).map(m => Object.values(m)));
    ATTACH.fit(game);
  },

  toggle: function (game) {
    const side = ATTACH.on(game, 'side');
    if (!side || !game.gunOut) return;
    NADE.buzz(game, 'off', 0.4, 30);
    game.devicesOn = !game.devicesOn;
    SFX.touch(game, 700);
  },

  tick: function (game, time) {
    if (game.mods) ATTACH.devices(game, time);
  },

  devices: function (game, time) {
    const fx = game.beamFx, side = ATTACH.on(game, 'side');
    const live = side && game.devicesOn && game.hasGun() && !game.menuOpen && ATTACH.allowed(game.save.rifle, side);
    fx.beam.visible = fx.dot.visible = !!(live && side.laser);
    fx.spot.visible = fx.cone.visible = !!(live && side.light);
    LOOK.flash.flOn.value = live && side.light ? 1 : 0;
    // the lamp face itself shows whether it is switched on
    game.mods.children.forEach(m => m.traverse(c => { if (c.material && c.material.userData.lamp) c.material.color.set(live ? '#fffbe8' : '#35342f'); }));
    if (!live) return;
    const viz = document.getElementById('viz').object3D;
    viz.updateWorldMatrix(true, false);
    const mount = ATTACH.mount(game.save.rifle, 'side');
    const from = viz.localToWorld(new THREE.Vector3(mount[0] + (RIFLES[game.save.rifle].pistol ? 0 : 0.025), mount[1] + 0.004, mount[2] - 0.05));
    const q = viz.getWorldQuaternion(new THREE.Quaternion());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    if (side.light) { LOOK.flash.flPos.value.copy(from); LOOK.flash.flDir.value.copy(dir); }
    // find what it lands on; every other frame is plenty
    game.beamTurn = !game.beamTurn;
    if (game.beamTurn || !game.beamHit) {
      const things = game.walls.map(w => w.object3D);
      if (game.inLobby) game.targets.forEach(t => things.push(t));
      else game.bots.forEach(b => { if (b.alive) things.push(b.el.object3D); });
      game.ray.set(from, dir);
      game.ray.far = 60;
      const hit = game.ray.intersectObjects(things, true)[0];
      game.ray.far = Infinity;
      let length = hit ? hit.distance : 60;
      if (game.woods) length = Math.min(length, WOODS.ray(from, dir, 60));
      let normal = hit && hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
      // floor, and the bunker's walls and ceiling
      if (from.y < -100) {
        for (let d = 0.2; d < length; d += 0.2) {
          const x = from.x + dir.x * d, y = from.y + dir.y * d - LOBBY.y, z = from.z + dir.z * d;
          if (y < 0 || y > 4 || !NADE.open(game, x, z)) { length = d - 0.2; normal = y < 0 ? new THREE.Vector3(0, 1, 0) : dir.clone().negate(); break; }
        }
      } else if (dir.y < 0 && -from.y / dir.y < length) { length = -from.y / dir.y; normal = new THREE.Vector3(0, 1, 0); }
      game.beamHit = { length: length, normal: normal };
    }
    const len = game.beamHit.length, end = from.clone().addScaledVector(dir, len);
    if (side.laser) {
      fx.beam.position.copy(from);
      fx.beam.quaternion.copy(q);
      fx.beam.scale.z = len;
      fx.beam.material.color.set(side.laser);
      fx.dot.material.color.set(side.laser);
      fx.dot.position.copy(end).addScaledVector(dir, -0.02);
      fx.dot.scale.setScalar(0.035 + len * 0.004);
    } else {
      fx.cone.position.copy(from);
      fx.cone.quaternion.copy(q);
      const normal = game.beamHit.normal || dir.clone().negate();
      fx.spot.position.copy(end).addScaledVector(normal, 0.015);
      fx.spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      fx.spot.scale.setScalar(0.3 + len * 0.32);
      fx.spot.material.opacity = 0.12;        // just the hot centre; the walls light themselves
      fx.spot.visible = len < 40;
    }
  }
};
