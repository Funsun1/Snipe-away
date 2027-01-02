// Controller pointing, for the settings menu and every bunker screen. It is the same button list and the same
// blue line as before, now for either hand, with a hover highlight and screens that block what is behind them.

const POINT = {
  setup: function (game) {
    game.blockers = game.blockers || [];
    document.getElementById('pointer').object3D.visible = false;
    const line = () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 1).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: '#66ffff', fog: false }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, depthTest: false }));
      dot.renderOrder = 995;
      m.visible = dot.visible = false;
      m.frustumCulled = false;
      game.el.object3D.add(m, dot);
      return { line: m, dot: dot, over: null };
    };
    game.lasers = { main: line(), off: line() };
  },

  // a hand can point unless it is busy with something else
  free: function (game, hand) {
    if (game.spectating && !game.menuOpen) return false;
    if (hand === 'main') return !(game.held && game.held.main);
    if (game.menuOpen) return true;
    if (game.offBusy() || game.twoHand || game.gearHeld) return false;
    if (!game.gunOut || !game.mainOn) return true;
    // next to your own gun the off hand is working it, not pointing
    return game.leftEl.object3D.getWorldPosition(new THREE.Vector3()).distanceTo(game.gun.object3D.getWorldPosition(new THREE.Vector3())) > 0.3;
  },

  aim: function (game, hand) {
    const held = hand === 'main' && game.mainOn, o = held ? game.gun.object3D : (hand === 'main' ? game.rightEl : game.leftEl).object3D;
    o.updateWorldMatrix(true, false);
    const ray = game.ray.ray;
    ray.origin.copy(o.localToWorld(new THREE.Vector3(0, held ? 0.035 : 0, 0)));     // along the barrel when you hold a gun
    ray.direction.set(0, held ? 0 : -0.643, held ? -1 : -0.766).transformDirection(o.matrixWorld);
  },

  shown: o => { while (o) { if (!o.visible) return false; o = o.parent; } return true; },

  find: function (game, hand) {
    POINT.aim(game, hand);
    const me = game.rig.object3D.position, here = EXTRAS.room(me.x, me.z), at = new THREE.Vector3();
    const list = game.buttons.filter(b => {
      if (b.inMenu !== game.menuOpen || !POINT.shown(b.mesh)) return false;
      if (b.inMenu || !game.inLobby) return true;
      return EXTRAS.room(b.mesh.getWorldPosition(at).x, at.z) === here;     // no pressing through walls
    });
    const hit = game.ray.intersectObjects(list.map(b => b.mesh), false)[0];
    if (!hit) return null;
    if (!game.menuOpen) {                          // nor through a screen standing in front of it
      const block = game.ray.intersectObjects(game.blockers.filter(POINT.shown), false)[0];
      if (block && block.distance < hit.distance - 0.005) return null;
    }
    return { button: list.find(b => b.mesh === hit.object), distance: hit.distance, point: hit.point };
  },

  press: function (game, hand) {
    if (!POINT.free(game, hand)) return false;
    const found = POINT.find(game, hand);
    if (!found) return false;
    game.click(600);
    game.pressed(found.button.mesh);
    game.pulse(hand, 0.4, 30);
    found.button.action();
    return true;
  },

  tick: function (game, time) {
    if (!game.lasers) return;
    const hovered = [];
    ['main', 'off'].forEach(hand => {
      const l = game.lasers[hand];
      const able = (game.menuOpen || !game.inArena) && POINT.free(game, hand) && !(hand === 'main' && game.aiming);
      const found = able ? POINT.find(game, hand) : null;
      const show = able && (game.menuOpen || !!found || game.nearScreen(time));
      l.line.visible = show;
      l.dot.visible = !!found;
      if (show) {
        if (!found) POINT.aim(game, hand);
        const ray = game.ray.ray, length = found ? found.distance : 2.5;
        l.line.position.copy(ray.origin);
        l.line.lookAt(ray.origin.clone().addScaledVector(ray.direction, -1));
        l.line.scale.z = length;
        if (found) l.dot.position.copy(found.point);
      }
      const over = found ? found.button.mesh : null;
      if (over) { hovered.push(over); if (over !== l.over) game.pulse(hand, 0.15, 12); }
      l.over = over;
    });
    // highlight what is under a pointer
    (game.lit || []).forEach(m => { if (!hovered.includes(m)) { m.userData.lit = false; m.scale.multiplyScalar(1 / 1.06); if (!m.userData.down) m.material.color.set('#ffffff'); } });
    hovered.forEach(m => {
      if (!m.userData.lit) { m.userData.lit = true; m.scale.multiplyScalar(1.06); }
      if (!m.userData.down) m.material.color.set('#ffd58a');
    });
    game.lit = [...new Set(hovered)];
  }
};
