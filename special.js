// The .38 revolver (swing-out cylinder, speedloader) and the 12 gauge pump shotgun (shells fed one at a time).
const SPECIAL = {
  is: i => !!(RIFLES[i].cylinder || RIFLES[i].tube),

  // what comes out of your pouch: a speedloader of six, or one shell
  ammo: function (i) {
    const holder = new THREE.Group(), turned = new THREE.Group(), copy = new THREE.Group();
    copy.name = 'loader';
    const round = (x, y, z, forward) => {
      const m = new THREE.Mesh(ROUNDS.geometry(i), ROUNDS.material());     // the cartridge points along +x
      m.position.set(x, y, z);
      if (!forward) m.rotation.z = Math.PI / 2;
      copy.add(m);
    };
    if (RIFLES[i].cylinder) {
      for (let k = 0; k < 6; k++) round(0, 0.0125 * Math.cos(k * Math.PI / 3), 0.0125 * Math.sin(k * Math.PI / 3), true);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 16), new THREE.MeshStandardMaterial({ color: '#222426', roughness: 0.6 }));
      disc.material.name = 'Dot';
      disc.rotation.z = Math.PI / 2;
      disc.position.x = -0.022;
      copy.add(disc);
      holder.userData.size = [0.038, 0.038, 0.048];
      turned.rotation.y = Math.PI / 2;
    } else {
      round(0, 0, 0, false);
      holder.userData.size = [0.022, 0.062, 0.022];
    }
    turned.add(copy);
    holder.add(turned);
    return holder;
  },

  // the speedloader or shell reaches the gun
  load: function (game) {
    const mag = game.holding, i = game.save.rifle, r = RIFLES[i];
    if (!mag || !game.gunOut || mag.gun !== i || !SPECIAL.is(i)) return;
    const inGun = game.ammo - (game.chambered ? 1 : 0);
    if (r.cylinder ? game.magIn : inGun >= r.mag) return;
    if (game.handPos().distanceTo(game.wellPoint()) > 0.085) return;
    if (game.myHands && game.myHands[1].group.parent === mag.mesh) game.freeHand();
    if (mag.mesh.parent) mag.mesh.parent.remove(mag.mesh);
    game.holding = null;
    if (r.cylinder) {
      game.magIn = true;
      game.ammo = mag.rounds;
      game.chambered = game.ammo > 0;
    } else game.ammo++;
    game.gunSound('in', 0.85, 500);
    game.pulse('off', 0.8, 45);
    game.pulse('main', 0.5, 35);
    game.status();
  },

  openCylinder: function (game) {
    if (game.spectating || !game.gunOut || !game.magIn) return;
    const live = game.ammo, cap = RIFLES[game.save.rifle].mag;
    for (let k = live; k < cap; k++) game.fx.eject();       // the fired cases fall out
    game.magIn = false;
    game.ammo = 0;
    game.chambered = false;
    game.gunSound('out', 0.7, 300);
    game.pulse('main', 0.4, 30);
    game.status();
  },

  // pump: while your front hand holds the forend, pull it back and push it home
  pumping: function (game, hand) {
    const z = game.gun.object3D.worldToLocal(hand.clone()).z;
    const need = !game.chambered || game.fx.spent || game.extracted;
    if (game.pumpZero === null || game.pumpZero === undefined || z < game.pumpZero || (!need && game.pull <= 0)) game.pumpZero = z;
    const d = z - game.pumpZero - 0.015;
    if (d <= 0 && game.pull <= 0) return false;
    game.pull = Math.max(0, Math.min(TRAVEL + 0.005, d));
    return true;
  },

  fired: function (game) {
    const s = SPECIAL.state;
    s.turn += Math.PI / 3;
    s.dropped = true;
  },

  state: { open: 0, turn: 0, spin: 0, dropped: false },

  // moving parts: pump, cylinder, hammer and trigger
  tick: function (game, dt) {
    SPECIAL.load(game);
    const i = game.save.rifle, r = RIFLES[i], m = game.fx.models[i];
    if (!m) return;
    const pull = game.analog.main.trigger, s = SPECIAL.state;
    if (m.trigger) m.trigger.rotation.z = -0.3 * pull;
    if (r.pump) {
      if (m.pump) m.pump.position.x = m.pump.userData.rest.x - game.pull * 1.4;
      if (game.twoHand && game.handGoal && game.foreZ !== undefined) game.handGoal.position.z = game.foreZ + game.pull * 1.4;
    }
    if (!r.cylinder) return;
    s.open += ((game.magIn || !game.gunOut ? 0 : 1) - s.open) * Math.min(1, dt * 14);
    s.spin += (s.turn - s.spin) * Math.min(1, dt * 25);
    if (pull < 0.3) s.dropped = false;
    if (m.cylinder) {
      const rest = m.cylinder.userData.rest;
      m.cylinder.position.set(rest.x, rest.y - 0.014 * s.open, rest.z - 0.027 * s.open);
      m.cylinder.rotation.x = s.spin;
    }
    if (m.hammer) m.hammer.rotation.z = s.dropped ? 0 : 0.6 * pull;
  }
};
