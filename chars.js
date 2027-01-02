// The supplied characters and equipment: the monk the bots are, the soldier you are, and the helmets,
// vests and gloves in the armor room. Each character is one textured mesh already fitted to the game's
// own skeleton (rig.js), so walking, aiming and falling work as they did.
const CHARS = (function () {
  const VER = '?v=46';
  const NAMES = ['torso', 'head', 'upperR', 'foreR', 'upperL', 'foreL', 'rifle', 'thighR', 'shinR', 'thighL', 'shinL', 'footR', 'footL'];
  const WHITE = [852 / 1024, 1 - 852 / 1024];        // an empty square of each picture, for plain colours
  const data = {}, waiting = {}, materials = {}, cache = new Map();

  function read(buffer) {
    const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
    let o = 4 + n;
    return head.lods.map(m => {
      const v = new Float32Array(buffer.slice(o, o + m.v * 44));
      o += m.v * 44;
      const index = new Uint16Array(buffer.slice(o, o + m.t * 6));
      o += m.t * 6;
      const part = new Uint8Array(buffer, o, m.t), flag = new Uint8Array(buffer, o + m.t, m.t);
      o += m.t * 2;
      o += (4 - o % 4) % 4;
      return { v: v, index: index, part: part, flag: flag, tris: m.t };
    });
  }

  function load(kind) {
    fetch(kind + '.bin' + VER).then(r => r.arrayBuffer()).then(b => {
      data[kind] = read(b);
      (waiting[kind] || []).forEach(fn => fn());
      delete waiting[kind];
    }).catch(e => console.warn('character not loaded', kind, e));
  }
  const ready = kind => !!data[kind];
  const when = (kind, fn) => { if (data[kind]) fn(); else (waiting[kind] = waiting[kind] || []).push(fn); };

  function material(kind) {
    if (!materials[kind]) {
      const map = new THREE.TextureLoader().load(kind + '.jpg' + VER);
      map.colorSpace = THREE.SRGBColorSpace;
      materials[kind] = new THREE.MeshPhongMaterial({ map: map, vertexColors: true, side: THREE.DoubleSide, shininess: 8, specular: '#1c1c1c' });
    }
    return materials[kind];
  }

  // the triangles that pass keep(part, flag, x, y, z), as plain lists of corners
  function pick(kind, lod, keep, shift, team) {
    const d = data[kind][lod], out = { position: [], normal: [], color: [], uv: [], fab: [], skinIndex: [], skinWeight: [] };
    const blue = team === 'blue' ? new THREE.Color('#3b5470') : null;
    for (let t = 0; t < d.tris; t++) {
      let x = 0, y = 0, z = 0;
      for (let c = 0; c < 3; c++) { const k = d.index[t * 3 + c] * 11; x += d.v[k] / 3; y += d.v[k + 1] / 3; z += d.v[k + 2] / 3; }
      if (!keep(d.part[t], d.flag[t], x, y, z)) continue;
      const sash = blue && d.flag[t] === 3;
      for (let c = 0; c < 3; c++) {
        const k = d.index[t * 3 + c] * 11;
        out.position.push(d.v[k] + (shift ? shift[0] : 0), d.v[k + 1] + (shift ? shift[1] : 0), d.v[k + 2] + (shift ? shift[2] : 0));
        out.normal.push(d.v[k + 3], d.v[k + 4], d.v[k + 5]);
        if (sash) { out.uv.push(WHITE[0], WHITE[1]); out.color.push(blue.r, blue.g, blue.b); }
        else { out.uv.push(d.v[k + 6], d.v[k + 7]); out.color.push(1, 1, 1); }
        out.fab.push(0);
        out.skinIndex.push(d.v[k + 8], d.v[k + 9], 0, 0);
        out.skinWeight.push(d.v[k + 10], 1 - d.v[k + 10], 0, 0);
      }
    }
    return out;
  }
  function geometry(lists, skinned) {
    const g = new THREE.BufferGeometry();
    [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['fab', 1]].forEach(([n, size]) => g.setAttribute(n, new THREE.Float32BufferAttribute(lists[n], size)));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(lists.skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(lists.skinWeight, 4));
    }
    return g;
  }

  // the rifle the bots carry, painted onto the monk's picture
  function rifle(n) {
    const s = new Sculpt(null, 0.5);
    botRifle(s, n % 2 === 0);
    const g = s.geometry(), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, WHITE[0], WHITE[1]);
    return g;
  }

  // a whole bot, ready to be skinned. args as RIG.make has them: [number, team, heavy, colour]
  function skinned(args, lod) {
    const [n, team, heavy] = args, key = ['bot', team, !!heavy, n % 2, lod].join();
    if (cache.has(key)) return cache.get(key);
    const lists = pick('monk', lod, (part, flag) => heavy || flag !== 4, null, team);
    const gun = rifle(n), count = gun.getAttribute('position').count;
    ['position', 'normal', 'color', 'uv', 'fab'].forEach(k => { const a = gun.getAttribute(k).array; for (let i = 0; i < a.length; i++) lists[k].push(a[i]); });
    for (let i = 0; i < count; i++) { lists.skinIndex.push(6, 6, 0, 0); lists.skinWeight.push(1, 0, 0, 0); }
    gun.dispose();
    const g = geometry(lists, true);
    cache.set(key, g);
    return g;
  }

  // the same bot cut into the pieces a falling body needs
  function parts(args) {
    const [n, team, heavy] = args, key = ['parts', team, !!heavy, n % 2].join();
    if (cache.has(key)) return cache.get(key);
    const out = {};
    NAMES.slice(0, 11).forEach((name, i) => {
      out[name] = i === 6 ? rifle(n) : geometry(pick('monk', 0, (part, flag) => part === i && (heavy || flag !== 4), null, team));
    });
    cache.set(key, out);
    return out;
  }

  // the soldier standing at ease (mannequin and display stands). hands false: yours are added instead
  function standing(hands) {
    const key = 'stand' + hands;
    if (!cache.has(key)) cache.set(key, geometry(pick('soldier', 0, (part, flag, x, y) => hands || !(flag === 2 && y < 0.95 && Math.abs(x) > 0.2))));
    return cache.get(key);
  }
  // your own body as you see it: no head, no arms (your hands are separate). Legs hang from hip and knee
  function torso() {
    if (!cache.has('torso')) cache.set('torso', geometry(pick('soldier', 0, (part, flag, x, y) =>
      flag !== 1 && flag !== 2 && (part === 0 || ((part === 2 || part === 4) && Math.abs(x) < 0.25)) && !(y > 1.5 && Math.abs(x) < 0.13), [0, -1.55, 0])));
    return cache.get('torso');
  }
  function leg(side) {
    const key = 'leg' + side;
    if (!cache.has(key)) {
      const thigh = side < 0 ? 7 : 9;
      cache.set(key, {
        thigh: geometry(pick('soldier', 0, part => part === thigh, [-side * 0.095, -0.95, 0])),
        shin: geometry(pick('soldier', 0, part => part === thigh + 1, [-side * 0.095, -0.51, 0]))
      });
    }
    return cache.get(key);
  }

  load('monk');
  load('soldier');
  return { ready, when, material, skinned, parts, standing, torso, leg };
})();

// ---------- the equipment models ----------
const GEARMODELS = {
  files: { m1: 'G_m1', k6: 'G_k6', tac: 'G_tac', armor: 'G_armor', vest: 'G_vest', rig: 'G_rig', glove: 'G_glove' },
  loaded: {}, waiting: {}, count: 0,
  // a group that holds the model, now or as soon as it arrives
  mesh: function (game, name) {
    const group = new THREE.Group();
    const fill = () => { const copy = GEARMODELS.loaded[name].clone(); copy.traverse(o => { o.userData.shared = true; }); group.add(copy); };
    if (GEARMODELS.loaded[name]) fill();
    else if (GEARMODELS.waiting[name]) GEARMODELS.waiting[name].push(fill);
    else {
      GEARMODELS.waiting[name] = [fill];
      const e = document.createElement('a-entity');
      e.setAttribute('visible', 'false');
      e.addEventListener('model-loaded', ev => {
        GEARMODELS.loaded[name] = ev.detail.model;
        GEARMODELS.count++;
        GEARMODELS.waiting[name].forEach(fn => fn());
        delete GEARMODELS.waiting[name];
      });
      e.setAttribute('gltf-model', 'url(' + GEARMODELS.files[name] + '.glb?v=46)');
      game.el.appendChild(e);
    }
    return group;
  },
  // how high each vest's hem sits on a standing soldier
  vests: { 1: ['vest', 1.04], 2: ['armor', 1.05], 3: ['rig', 1.066] }
};
