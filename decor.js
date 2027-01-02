// Set dressing and lighting. Everything is merged per area, and nothing casts real-time
// lights: light pools and glows are soft textures, so it stays cheap on the Quest.

const DECOR = {
  cache: {},

  // soft round glow, glass glare, or a fading light beam
  gradient: function (kind) {
    if (DECOR.cache[kind]) return DECOR.cache[kind];
    const cv = canvasTexture(128, 128), g = cv.g;
    let fill;
    if (kind === 'soft') {
      fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      fill.addColorStop(0, 'rgba(255,255,255,1)');
      fill.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
    } else if (kind === 'glare') {
      fill = g.createLinearGradient(0, 0, 128, 128);
      [[0, 0], [0.22, 0.9], [0.34, 0.1], [0.5, 0], [1, 0.25]].forEach(([at, a]) => fill.addColorStop(at, `rgba(200,225,255,${a})`));
    } else {
      fill = g.createLinearGradient(0, 0, 0, 128);
      fill.addColorStop(0, 'rgba(255,255,255,0.9)');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
    }
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
    return (DECOR.cache[kind] = cv.tex);
  },

  // many glows in one draw call: list of [x, y, z, width, height, color, rx, ry]
  pools: function (list, opacity) {
    const pos = [], uv = [], col = [];
    list.forEach(([x, y, z, w, h, color, rx, ry]) => {
      const geo = new THREE.PlaneGeometry(w, h).toNonIndexed();
      geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
      const c = new THREE.Color(color);
      pos.push(...geo.attributes.position.array);
      uv.push(...geo.attributes.uv.array);
      for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), vertexColors: true, transparent: true,
      opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  },

  // reflections on gun metal, from a small painted "room" used as an environment map
  shine: function (material) {
    const renderer = document.querySelector('a-scene').renderer;
    if (!renderer) return;
    if (!DECOR.env) {
      const cv = canvasTexture(256, 128), g = cv.g;
      const sky = g.createLinearGradient(0, 0, 0, 128);
      [[0, '#d9dde0'], [0.45, '#6f7478'], [0.55, '#46433d'], [1, '#1d1b18']].forEach(([a, c]) => sky.addColorStop(a, c));
      g.fillStyle = sky;
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#ffffff';
      [20, 110, 190].forEach(x => g.fillRect(x, 14, 34, 9));      // ceiling tubes
      g.fillStyle = '#ffc27a';
      g.fillRect(225, 55, 12, 10);
      cv.tex.mapping = THREE.EquirectangularReflectionMapping;
      const maker = new THREE.PMREMGenerator(renderer);
      DECOR.env = maker.fromEquirectangular(cv.tex).texture;
      maker.dispose();
    }
    const metal = { Metal: 0.6, Brushed: 0.8, Worn: 0.55, Blued: 0.75, Barrel: 0.65, BarrelTip: 0.65, Brass: 0.85, Glass: 0.4 }[material.name];
    material.envMap = DECOR.env;
    material.metalness = metal || 0;
    material.envMapIntensity = metal ? 1.4 : 0.25;
    material.needsUpdate = true;
  },

  // a printed sheet or plate drawn on a canvas
  picture: function (parent, x, y, z, turn, w, h, draw) {
    const cv = canvasTexture(Math.round(w * 420), Math.round(h * 420));
    const paint = () => { cv.g.clearRect(0, 0, cv.w, cv.h); draw(cv.g, cv.w, cv.h); cv.tex.needsUpdate = true; };
    redraws.push(paint);
    paint();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: cv.tex }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    parent.add(mesh);
  },

  bunker: function (game) {
    const Y = LOBBY.y, group = new THREE.Group();
    game.el.object3D.add(group);
    const s = new Sculpt();
    const glows = [];
    const box = (x, y, z, w, h, d, c, rx, ry, rz) => s.box(x, Y + y, z, w, h, d, c, rx, ry, rz);
    const rod = (a, b, r, c) => s.limb([a[0], Y + a[1], a[2]], [b[0], Y + b[1], b[2]], r, r, c, 8);
    const pool = (x, y, z, w, h, c, rx, ry) => glows.push([x, Y + y, z, w, h, c, rx, ry]);

    // p(dx, dy, out) gives a point on a wall; face = the way the wall looks (0, PI/2, PI, -PI/2)
    const wall = (x, z, face) => {
      const nx = Math.round(Math.sin(face)), nz = Math.round(Math.cos(face));
      const at = (dx, y, out) => [x + dx * nz + out * nx, y, z - dx * nx + out * nz];
      return {
        at: at, face: face,
        box: (dx, y, out, w, h, d, c) => { const p = at(dx, y, out + d / 2); box(p[0], p[1], p[2], w, h, d, c, 0, face); },
        rod: (a, b, r, c) => rod(at(...a), at(...b), r, c)
      };
    };
    const sheet = (w, dx, y, out, wd, ht, draw) => { const p = w.at(dx, y, out); DECOR.picture(group, p[0], Y + p[1], p[2], w.face, wd, ht, draw); };
    const words = (g, t, x, y, size, color, font) => { g.font = 'bold ' + size + 'px ' + (font || HEAD); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };

    const extinguisher = w => {
      w.box(0, 0.45, 0, 0.18, 0.5, 0.02, '#4a5056');
      w.rod([0, 0.42, 0.11], [0, 0.92, 0.11], 0.085, '#a5261e');
      w.rod([0, 0.92, 0.11], [0, 0.97, 0.11], 0.05, '#a5261e');
      w.rod([0, 0.97, 0.11], [0, 1.03, 0.11], 0.025, '#1b1c1e');
      w.box(0.03, 1.035, 0.09, 0.11, 0.022, 0.03, '#1b1c1e');
      w.rod([-0.02, 1.0, 0.12], [-0.11, 0.9, 0.14], 0.012, '#141516');
      w.rod([-0.11, 0.9, 0.14], [-0.1, 0.62, 0.17], 0.012, '#141516');
      w.box(0, 0.66, 0.19, 0.09, 0.11, 0.008, '#e8e2cf');
      sheet(w, 0, 1.35, 0.012, 0.22, 0.22, (g, W, H) => { g.fillStyle = '#a5261e'; g.fillRect(0, 0, W, H); words(g, 'FIRE', W / 2, H * 0.35, H * 0.27, '#fff'); words(g, 'POINT', W / 2, H * 0.66, H * 0.22, '#fff'); });
    };
    const warning = (w, dx, y, top, bottom) => sheet(w, dx, y, 0.012, 0.46, 0.34, (g, W, H) => {
      g.fillStyle = '#d9a520'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#161616'; g.lineWidth = 8; g.strokeRect(6, 6, W - 12, H - 12);
      g.fillStyle = '#161616'; g.beginPath(); g.moveTo(W / 2, 16); g.lineTo(W / 2 + 30, 66); g.lineTo(W / 2 - 30, 66); g.fill();
      words(g, '!', W / 2, 49, 30, '#d9a520');
      words(g, top, W / 2, H * 0.62, Math.min(30, 330 / top.length), '#161616');
      words(g, bottom, W / 2, H * 0.83, Math.min(22, 300 / bottom.length), '#161616', BODY);
    });
    const exit = (w, dx, y) => {
      w.box(dx, y, 0, 0.5, 0.2, 0.05, '#d6d9d2');
      sheet(w, dx, y, 0.056, 0.46, 0.17, (g, W, H) => { g.fillStyle = '#0f7a43'; g.fillRect(0, 0, W, H); words(g, 'EXIT  →', W / 2, H * 0.54, H * 0.6, '#eafff0'); });
      const p = w.at(dx, y, 0.07);
      pool(p[0], p[1], p[2], 1.0, 0.6, '#1c7a48', 0, w.face);
    };
    const cabinet = w => {
      w.box(0, 1.55, 0, 0.62, 0.82, 0.18, '#6d756c');
      w.box(0, 1.55, 0.18, 0.56, 0.76, 0.012, '#7c857b');
      w.box(0.22, 1.55, 0.192, 0.03, 0.12, 0.022, '#22252a');
      [1.82, 1.28].forEach(y => w.box(-0.26, y, 0.192, 0.025, 0.07, 0.015, '#4a5056'));
      [-0.18, 0, 0.18].forEach((dx, i) => {                  // conduits up to the ceiling
        w.rod([dx, 1.96, 0.07], [dx, 3.98, 0.07], 0.022, '#9aa0a6');
        [2.4, 3.1, 3.7].forEach(y => w.box(dx, y, 0.04, 0.075, 0.035, 0.05, '#55595d'));
      });
      [['#b23a30', 0.2], ['#c9a227', 0.24], ['#2d5fa8', 0.28]].forEach(([c, out], i) => {      // loose wiring
        w.rod([-0.2 + i * 0.06, 1.14, 0.1], [-0.32 + i * 0.03, 0.75, out * 0.4], 0.007, c);
        w.rod([-0.32 + i * 0.03, 0.75, out * 0.4], [-0.5, 0.1, 0.03], 0.007, c);
      });
      warning(w, 0, 2.3, 'HIGH VOLTAGE', 'Authorised personnel');
    };
    const clock = w => {
      const p = w.at(0, 2.95, 0.03), face = new THREE.Group();
      face.position.set(p[0], Y + p[1], p[2]);
      face.rotation.y = w.face;
      group.add(face);
      w.rod([0, 2.95, 0], [0, 2.95, 0.028], 0.21, '#222528');
      face.add(new THREE.Mesh(new THREE.CircleGeometry(0.185, 24), new THREE.MeshBasicMaterial({ color: '#e9e6da' })));
      face.children[0].position.z = 0.003;
      [0.1, 0.15].forEach(len => {
        const pivot = new THREE.Group();
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.014, len, 0.004), new THREE.MeshBasicMaterial({ color: '#1c1d20' }));
        hand.position.set(0, len / 2, 0.009);
        pivot.add(hand);
        face.add(pivot);
        game.clockHands.push({ pivot: pivot, minute: len > 0.12 });
      });
    };
    const switches = (w, dx) => {
      w.box(dx, 1.25, 0, 0.14, 0.2, 0.025, '#c9c6ba');
      [-0.032, 0.032].forEach(o => w.box(dx + o, 1.25, 0.025, 0.035, 0.07, 0.015, '#33363a'));
      w.rod([dx, 1.35, 0.012], [dx, 3.98, 0.012], 0.012, '#8d9398');
    };
    const radio = (w, dx, y) => {
      w.box(dx, y - 0.14, 0, 0.34, 0.025, 0.16, '#3f4240');
      [-0.13, 0.13].forEach(o => w.rod([dx + o, y - 0.15, 0.14], [dx + o, y - 0.28, 0.005], 0.01, '#55595d'));
      w.box(dx, y, 0.02, 0.28, 0.24, 0.1, '#3d4630');
      for (let i = 0; i < 5; i++) w.box(dx - 0.06, y - 0.07 + i * 0.025, 0.12, 0.11, 0.008, 0.005, '#15171a');
      w.box(dx + 0.07, y + 0.055, 0.12, 0.08, 0.045, 0.006, '#7fd0a0');
      [0.045, 0.095].forEach(o => w.rod([dx + o, y - 0.05, 0.12], [dx + o, y - 0.05, 0.145], 0.018, '#15171a'));
      w.rod([dx + 0.1, y + 0.12, 0.06], [dx + 0.1, y + 0.4, 0.06], 0.006, '#15171a');
    };
    const camera = (x, z, yaw) => {
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      box(x, 3.93, z, 0.12, 0.05, 0.12, '#55595d');
      rod([x, 3.92, z], [x, 3.62, z], 0.018, '#55595d');
      box(x + dx * 0.08, 3.57, z + dz * 0.08, 0.13, 0.11, 0.26, '#c9c9c2', 0.3, yaw);
      rod([x + dx * 0.19, 3.535, z + dz * 0.19], [x + dx * 0.24, 3.52, z + dz * 0.24], 0.038, '#15171a');
      box(x + dx * 0.2, 3.585, z + dz * 0.2, 0.02, 0.02, 0.02, '#ff3b30');
    };
    const tubes = (x, z, turn) => {              // twin fluorescent tubes in a steel tray
      const len = 1.5;
      box(x, 3.93, z, turn ? 0.3 : len + 0.08, 0.07, turn ? len + 0.08 : 0.3, '#b9bcbd');
      [-0.07, 0.07].forEach(o => {
        const a = turn ? [x + o, 3.875, z - len / 2] : [x - len / 2, 3.875, z + o];
        const b = turn ? [x + o, 3.875, z + len / 2] : [x + len / 2, 3.875, z + o];
        rod(a, b, 0.024, '#ffffff');
      });
      pool(x, 3.86, z, turn ? 1.1 : 2.3, turn ? 2.3 : 1.1, '#6d7780', Math.PI / 2);
    };
    const hanging = (x, z, y) => {               // lamp on a chain with a wire guard
      rod([x, 3.98, z], [x, y + 0.14, z], 0.008, '#222');
      s.limb([x, Y + y + 0.16, z], [x, Y + y, z], 0.06, 0.2, '#3d4630', 14);
      s.ball(x, Y + y, z, 0.07, 0.05, 0.07, '#fff2cc', 10);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        rod([x + Math.cos(a) * 0.19, y, z + Math.sin(a) * 0.19], [x, y - 0.12, z], 0.006, '#6f7478');
      }
      pool(x, 1.08, z, 2.4, 2.4, '#5a4522', -Math.PI / 2);
      pool(x, y - 0.03, z, 0.7, 0.7, '#8a6a30', Math.PI / 2);
    };
    const sconce = w => {                        // warm caged utility light
      w.box(0, 2.35, 0, 0.16, 0.24, 0.04, '#4a5056');
      w.box(0, 2.35, 0.04, 0.09, 0.14, 0.05, '#ffd9a0');
      [-0.055, 0, 0.055].forEach(o => w.rod([o, 2.26, 0.1], [o, 2.44, 0.1], 0.006, '#2a2d30'));
      w.rod([0, 2.47, 0.02], [0, 3.98, 0.02], 0.01, '#55595d');
      const p = w.at(0, 2.25, 0.015);
      pool(p[0], p[1], p[2], 1.6, 2.0, '#6b4a1e', 0, w.face);
    };
    const framed = (w, dx, y, title, kind) => {
      w.box(dx, y, 0, 1.18, 0.86, 0.035, '#33271c');
      sheet(w, dx, y, 0.04, 1.08, 0.76, (g, W, H) => {
        const plan = kind === 'plan';
        g.fillStyle = plan ? '#1d3b57' : '#d8cfae'; g.fillRect(0, 0, W, H);
        const ink = plan ? '#bcd6ea' : '#4a4636';
        g.strokeStyle = plan ? 'rgba(188,214,234,0.18)' : 'rgba(74,70,54,0.2)'; g.lineWidth = 1;
        for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
        for (let v = 0; v < H; v += 32) { g.beginPath(); g.moveTo(0, v); g.lineTo(W, v); g.stroke(); }
        g.strokeStyle = ink; g.lineWidth = 3;
        const rects = plan ? [[60, 90, 130, 110], [190, 90, 130, 110], [320, 90, 80, 110], [190, 200, 130, 90]]
          : [[70, 70, 150, 220], [250, 70, 150, 220]];
        rects.forEach(r => g.strokeRect(...r));
        if (!plan) { g.fillStyle = '#6b6650'; for (let i = 0; i < 26; i++) g.fillRect(80 + (i * 47) % 120 + (i % 2) * 180, 85 + (i * 71) % 190, 22, 12); }
        words(g, title, W / 2, 34, 30, ink);
        words(g, 'SCALE 1:200   REV C', W / 2, H - 20, 16, ink, MONO);
      });
    };

    // ---- armory ----
    exit(wall(1.5, 5.0, Math.PI), 0, 3.05);
    const armL = wall(-6, -3.9, Math.PI / 2), armR = wall(6, 3.95, -Math.PI / 2);
    warning(armL, 0, 2.2, 'EAR PROTECTION', 'Required past this point');
    radio(armR, 0, 2.3);
    // ---- planning room (x -3.9..3.9, z 5.3..12.9) ----
    framed(wall(-3.9, 6.6, Math.PI / 2), 0, 2.0, 'ROOFTOP SURVEY', 'map');
    framed(wall(3.9, 6.6, -Math.PI / 2), 0, 2.0, 'BUNKER FLOOR PLAN', 'plan');
    framed(wall(3.9, 11.3, -Math.PI / 2), 0, 2.0, 'CITY SECTOR 7', 'map');
    extinguisher(wall(3.91, 12.5, -Math.PI / 2));
    clock(wall(2.6, 5.3, 0));
    switches(wall(0, 5.3, 0), 0.4);
    radio(wall(-3.9, 12.3, Math.PI / 2), 0, 1.5);
    sconce(wall(-2.9, 5.3, 0));
    hanging(0, 10.45, 2.75);
    exit(wall(-3.9, 8.8, Math.PI / 2), 0, 2.72);
    exit(wall(3.9, 8.8, -Math.PI / 2), 0, 2.72);
    camera(-3.7, 5.5, 0.75);
    camera(3.7, 12.7, -2.4);
    // ---- workshop (x -11.9..-4.1) ----
    cabinet(wall(-8.6, 5.3, 0));
    extinguisher(wall(-4.6, 12.9, Math.PI));
    clock(wall(-5.9, 12.9, Math.PI));
    warning(wall(-10.6, 12.9, Math.PI), 0, 2.0, 'EYE PROTECTION', 'Wear goggles at the bench');
    switches(wall(-4.1, 10.1, -Math.PI / 2), 0);
    sconce(wall(-10.9, 5.3, 0));
    sconce(wall(-6.4, 5.3, 0));
    hanging(-10.7, 9.1, 2.9);
    tubes(-6.3, 9.1, true);
    camera(-4.3, 5.5, -0.75);
    // ---- equipment (x 4.1..11.9) ----
    cabinet(wall(10.6, 5.3, 0));
    extinguisher(wall(4.5, 5.3, 0));
    warning(wall(10.6, 12.9, Math.PI), 0, 2.0, 'LIVE GRENADES', 'Keep pins in indoors');
    radio(wall(5.4, 12.9, Math.PI), 0, 1.5);
    switches(wall(4.1, 10.1, Math.PI / 2), 0);
    sconce(wall(11.1, 12.9, Math.PI));
    tubes(8, 11.2, false);
    tubes(8, 7.2, false);
    camera(4.3, 12.7, 2.4);
    // ---- weapon display (x -3.9..3.9, z 13.1..20.9) ----
    warning(wall(-2.6, 20.9, Math.PI), 0, 1.9, 'CLEAR WEAPONS', 'No live rounds');
    extinguisher(wall(-3.91, 13.6, Math.PI / 2));
    framed(wall(2.6, 20.9, Math.PI), 0, 1.75, 'ARSENAL INDEX', 'plan');
    exit(wall(0, 13.1, 0), 0, 2.72);
    camera(3.7, 13.3, -0.75);
    [-2.6, 2.6].forEach(x => [15, 17.5, 20].forEach(z => {
      s.limb([x, Y + 3.99, z], [x, Y + 3.96, z], 0.16, 0.16, '#3a3d40', 14);
      s.limb([x, Y + 3.96, z], [x, Y + 3.955, z], 0.11, 0.11, '#fff6e0', 14);
      pool(x, 0.015, z, 2.0, 2.0, '#4a4234', -Math.PI / 2);
    }));
    // painted steel lower panels in the two working rooms
    [[-11.9, 9.1, Math.PI / 2, 7.4, '#5c6350'], [11.9, 9.1, -Math.PI / 2, 0, ''], [-8, 5.3, 0, 7.4, '#5c6350'], [-8, 12.9, Math.PI, 7.4, '#5c6350']].forEach(([x, z, face, len, c]) => {
      if (!len) return;
      const w = wall(x, z, face);
      w.box(0, 0.55, 0, len, 1.1, 0.012, c);
      for (let d = -len / 2 + 0.1; d < len / 2; d += 0.62) {
        w.box(d, 0.55, 0.012, 0.035, 1.1, 0.01, '#484e3f');
        [0.12, 0.98].forEach(y => w.rod([d + 0.08, y, 0.012], [d + 0.08, y, 0.024], 0.012, '#8d9398'));
      }
      w.box(0, 1.12, 0, len, 0.05, 0.04, '#6f7478');
    });

    // these shine on their own, whatever the room lights are doing
    const mesh = s.mesh();
    mesh.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#1c1a17' });
    group.add(mesh, DECOR.pools(glows, 0.55));
    return group;
  },

  roof: function (game) {
    const group = new THREE.Group();
    (game.roofsRoot || game.el.object3D).add(group);
    const s = new Sculpt();
    const glows = [], beams = [], lamps = [];
    const flat = (x, z, r, color) => glows.push([x, 0.04, z, r * 2, r * 2, color, -Math.PI / 2]);
    [1, -1].forEach(side => {
      // floodlight masts at the corners, aimed inward
      [[-14.6, 6], [14.6, 6], [-14.6, 38], [14.6, 38]].forEach(([x, d]) => {
        const z = side * d, inward = -Math.sign(x);
        s.limb([x, 0, z], [x, 5.2, z], 0.09, 0.06, '#33363a', 8);
        s.box(x, 0.1, z, 0.45, 0.2, 0.45, '#55554f');
        s.box(x, 5.2, z, 0.12, 0.08, 1.0, '#33363a');
        [-0.35, 0.35].forEach(o => {
          s.box(x + inward * 0.1, 5.35, z + o, 0.22, 0.26, 0.4, '#222528', 0, 0, -inward * 0.45);
          lamps.push([x + inward * 0.22, 5.29, z + o, 0.03, 0.2, 0.32, -inward * 0.45]);
        });
        beams.push([x + inward * 0.2, 5.3, z, x + inward * 3.4, 0, z]);
        flat(x + inward * 3.2, z, 3.4, '#6a6248');
      });
      // stairwell door light and rooftop utility lights
      const sx = side * 10.5;
      s.box(10.5, 2.9, side * 23.2, 0.5, 0.12, 0.3, '#222528');
      flat(10.5, side * 22.4, 2.0, '#7a5a2c');
      [[-13.8, 4], [13.8, 4], [-13.8, 32]].forEach(([x, d]) => flat(x, side * d, 2.2, '#6e522a'));
      // aviation warning lights on short masts
      [[-14.4, 51], [14.4, 51], [0, 51.5]].forEach(([x, d]) => {
        s.limb([x, 0, side * d], [x, 2.6, side * d], 0.04, 0.03, '#44474a', 6);
        game.beacons.push([x, 2.66, side * d]);
      });
    });
    group.add(s.mesh());

    const lit = new Batch();
    lamps.forEach(([x, y, z, w, h, d, tilt]) => lit.add(new THREE.BoxGeometry(w, h, d), x, y, z, '#fff4d4', 0, 0, tilt));
    group.add(lit.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    const red = new Batch();
    game.beacons.forEach(([x, y, z]) => red.add(new THREE.SphereGeometry(0.11, 8, 6), x, y, z, '#ff2a1e'));
    game.beaconMesh = red.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    group.add(game.beaconMesh);
    game.beaconGlow = DECOR.pools(game.beacons.map(([x, y, z]) => [x, y, z, 1.3, 1.3, '#ff2a1e', 0, z > 0 ? Math.PI : 0]), 0.6);
    group.add(game.beaconGlow);

    // faint light shafts under the floodlights
    const cones = beams.map(([x0, y0, z0, x1, y1, z1]) => {
      const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
      const geo = new THREE.CylinderGeometry(0.22, 1.6, d.length(), 16, 1, true);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()));
      const mid = a.add(b).multiplyScalar(0.5);
      return geo.translate(mid.x, mid.y, mid.z).toNonIndexed();
    });
    const geo = new THREE.BufferGeometry();
    ['position', 'uv'].forEach(name => geo.setAttribute(name, new THREE.Float32BufferAttribute([].concat(...cones.map(c => Array.from(c.attributes[name].array))), name === 'uv' ? 2 : 3)));
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: DECOR.gradient('beam'), color: '#8a8264', transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false })));
    // billboards get their own lamps
    [[-34, -20, 1], [34, 20, -1]].forEach(([x, z, face]) => {
      [-4, 0, 4].forEach(o => glows.push([x + face * 0.75, 11.4, z + o, 4.4, 3.4, '#6a5a3a', 0, face * Math.PI / 2]));
    });
    group.add(DECOR.pools(glows, 0.6));
    return group;
  },

  setup: function (game) {
    game.clockHands = [];
    game.beacons = [];
    game.bunkerDecor = new THREE.Group();      // the bunker dresses itself now (bunker.js)
    DECOR.roof(game);
  },

  tick: function (game, time) {
    if (!game.bunkerDecor) return;
    game.bunkerDecor.visible = game.inLobby;
    const on = time % 1600 < 800;                      // aviation lights blink slowly
    game.beaconMesh.visible = game.beaconGlow.visible = on;
    if (time - (game.lastClock || 0) > 5000) {
      game.lastClock = time;
      const d = new Date();
      game.clockHands.forEach(h => { h.pivot.rotation.z = -(h.minute ? d.getMinutes() / 60 : (d.getHours() % 12 + d.getMinutes() / 60) / 12) * Math.PI * 2; });
    }
  }
};
