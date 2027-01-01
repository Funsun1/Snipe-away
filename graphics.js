// The look of the world: weathered textures, rounded and worn edges, contact shading,
// baked sun shadows, flashlight lighting and military props. Loaded after the game script,
// so it upgrades the existing map builder without changing what is in the map.

const LOOK = {
  flash: { flPos: { value: new THREE.Vector3() }, flDir: { value: new THREE.Vector3(0, 0, -1) }, flOn: { value: 0 } },
  cache: {},

  // ---------- textures (made once, tile cleanly) ----------
  noise: function (seed) {
    const table = new Float32Array(65536);
    let s = seed * 9301 + 49297;
    for (let i = 0; i < table.length; i++) { s = (s * 9301 + 49297) % 233280; table[i] = s / 233280; }
    // value noise on a lattice that repeats every `period` cells
    return (x, y, period) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const at = (a, b) => table[((((b % period) + period) % period) * 251 + (((a % period) + period) % period)) & 65535];
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
  },

  texture: function (kind) {
    if (LOOK.cache[kind]) return LOOK.cache[kind];
    const N = kind === 'concrete' || kind === 'roof' ? 512 : 256;
    const cv = canvasTexture(N, N);
    const n = LOOK.noise(kind.length * 31 + kind.charCodeAt(0));
    const fbm = (u, v, base, octaves) => {
      let sum = 0, amp = 0.5, f = base;
      for (let o = 0; o < octaves; o++) { sum += n(u * f + o * 17, v * f + o * 5, f) * amp; amp *= 0.5; f *= 2; }
      return sum;
    };
    const height = new Float32Array(N * N), color = new Float32Array(N * N * 3);
    const clamp = x => Math.max(0, Math.min(1, x));
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, i = y * N + x;
        const grain = n(x, y, N) - 0.5;
        const blotch = fbm(u, v, 4, 4) - 0.47;
        let r = 0.85, g = 0.85, b = 0.85, h = 0;
        if (kind === 'concrete') {
          const stain = clamp((fbm(u + 0.3, v, 3, 5) - 0.54) * 4);
          const pit = n(u * 128, v * 128, 128) > 0.86 ? 1 : 0;
          const seam = y < 3 || x < 3 ? 1 : 0;
          const crack = Math.abs(fbm(u, v, 5, 5) - 0.5) < 0.006 && fbm(u + 0.5, v + 0.2, 2, 3) > 0.6 ? 0.6 : 0;
          const a = 0.86 + blotch * 0.34 + grain * 0.1 - pit * 0.13 - seam * 0.3 - crack * 0.38;
          r = a - stain * 0.13; g = a - stain * 0.16; b = a - stain * 0.2;
          h = blotch * 0.5 - pit * 0.6 - seam - crack + grain * 0.15;
        } else if (kind === 'metal' || kind === 'corrugated') {
          const scratch = n(u * 6, v * 180, 6) > 0.72 && fbm(u, v, 8, 3) > 0.5 ? 1 : 0;
          const chip = clamp((fbm(u, v, 10, 5) - (kind === 'corrugated' ? 0.7 : 0.64)) * 9);
          const rust = clamp((fbm(u + 0.7, v * 0.5, 4, 5) - 0.6) * 4);
          const rib = kind === 'corrugated' ? Math.sin(u * Math.PI * 12) : 0;
          const a = 0.86 + blotch * 0.2 + grain * 0.06 + scratch * 0.12 - chip * 0.34 + rib * 0.1;
          r = a * (1 - rust * 0.14); g = a * (1 - rust * 0.36); b = a * (1 - rust * 0.55);
          h = rib * 1.4 - chip * 0.5 + grain * 0.1;
        } else if (kind === 'wood') {
          const plank = Math.floor(v * 6), gap = (v * 6) % 1 < 0.035 ? 1 : 0;
          const wave = Math.sin((v * 90 + fbm(u, v, 3, 4) * 22 + plank * 2.4));
          const a = 0.84 + wave * 0.08 + grain * 0.1 + (n(plank, 3, 6) - 0.5) * 0.22 - gap * 0.45 + blotch * 0.2;
          r = a; g = a * 0.98; b = a * 0.94;
          h = wave * 0.2 - gap;
        } else if (kind === 'brick') {
          const row = Math.floor(v * 16), bx = u * 6 + (row % 2) * 0.5;
          const mortar = (v * 16) % 1 < 0.12 || bx % 1 < 0.04 ? 1 : 0;
          const tone = (n(Math.floor(bx) % 6, row, 16) - 0.5) * 0.3;
          const a = mortar ? 0.97 + grain * 0.14 : 0.8 + tone + blotch * 0.25 + grain * 0.16;
          r = a; g = mortar ? a * 1.04 : a * 0.97; b = mortar ? a * 1.08 : a * 0.93;
          h = (mortar ? -1 : 0.2) + grain * 0.5;
        } else if (kind === 'roof') {           // tar and gravel membrane
          const stone = n(u * 170, v * 170, 170);
          const patch = clamp((fbm(u, v + 0.4, 3, 4) - 0.56) * 3);
          const a = 0.86 + (stone - 0.5) * 0.3 + blotch * 0.18 - patch * 0.1;
          r = a; g = a * 0.99; b = a * 0.97;
          h = (stone - 0.5) * (1 - patch);
        } else {                                // woven fabric and canvas
          const weave = ((x % 4 < 2) !== (y % 4 < 2)) ? 0.05 : -0.05;
          const a = 0.86 + weave + blotch * 0.35 + grain * 0.08;
          r = g = b = a;
          h = weave * 4;
        }
        color[i * 3] = r; color[i * 3 + 1] = g; color[i * 3 + 2] = b;
        height[i] = h;
      }
    }
    // light the bumps from the upper left, baked into the picture, so it costs nothing to draw
    const img = cv.g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const emboss = 1 + Math.max(-0.22, Math.min(0.22, (height[i] - height[((y + N - 1) % N) * N + (x + N - 1) % N]) * 0.16));
        for (let k = 0; k < 3; k++) d[i * 4 + k] = clamp(color[i * 3 + k] * emboss) * 255;
        d[i * 4 + 3] = 255;
      }
    }
    cv.g.putImageData(img, 0, 0);
    cv.tex.wrapS = cv.tex.wrapT = THREE.RepeatWrapping;
    cv.tex.anisotropy = 8;
    return (LOOK.cache[kind] = cv.tex);
  },

  // which surface a painted colour belongs to
  kindOf: function (hex, fallback) {
    const c = String(hex).toLowerCase();
    if (['#7a5546', '#6f625a', '#80594a', '#7d4536'].includes(c)) return 'brick';
    if (['#8a6a41', '#5e4529', '#9a7a50', '#6b5336', '#4a3526'].includes(c)) return 'wood';
    if (['#57534e', '#6a655c'].includes(c)) return 'roof';
    if (['#59624a', '#4a4d46', '#8b8074', '#a79d8f', '#8a857c', '#5b5853', '#77736b', '#8d8880', '#2b2c30'].includes(c)) return 'concrete';
    if (['#776c4c', '#665d42', '#817655'].includes(c)) return 'fabric';
    return fallback;
  },

  // ---------- geometry ----------
  // a box with its edges and corners cut off. Vertices on the cut faces are flagged for wear.
  chamfer: function (w, h, d, r) {
    const a = w / 2, b = h / 2, c = d / 2;
    r = Math.min(r, a * 0.45, b * 0.45, c * 0.45);
    const pos = [], nor = [], uv = [], edge = [];
    // corner (sx,sy,sz) has one point on each of the three faces it touches
    const P = (sx, sy, sz, axis) => new THREE.Vector3(
      sx * (axis === 0 ? a : a - r), sy * (axis === 1 ? b : b - r), sz * (axis === 2 ? c : c - r));
    const tri = (p, q, s, worn) => {
      const normal = q.clone().sub(p).cross(s.clone().sub(p));
      if (normal.dot(p.clone().add(q).add(s)) < 0) { const t = q; q = s; s = t; normal.negate(); }
      normal.normalize();
      const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
      [p, q, s].forEach(v => {
        pos.push(v.x, v.y, v.z);
        nor.push(normal.x, normal.y, normal.z);
        uv.push(ax >= ay && ax >= az ? v.z * 6 : v.x * 6, ay > ax && ay >= az ? v.z * 14 : v.y * 14);
        edge.push(worn ? 1 : 0);
      });
    };
    const quad = (p, q, s, t, worn) => { tri(p, q, s, worn); tri(p, s, t, worn); };
    [-1, 1].forEach(k => {
      quad(P(k, -1, -1, 0), P(k, 1, -1, 0), P(k, 1, 1, 0), P(k, -1, 1, 0));
      quad(P(-1, k, -1, 1), P(1, k, -1, 1), P(1, k, 1, 1), P(-1, k, 1, 1));
      quad(P(-1, -1, k, 2), P(1, -1, k, 2), P(1, 1, k, 2), P(-1, 1, k, 2));
    });
    [-1, 1].forEach(s => [-1, 1].forEach(t => {
      quad(P(-1, s, t, 1), P(1, s, t, 1), P(1, s, t, 2), P(-1, s, t, 2), true);   // edges along x
      quad(P(s, -1, t, 0), P(s, 1, t, 0), P(s, 1, t, 2), P(s, -1, t, 2), true);   // along y
      quad(P(s, t, -1, 0), P(s, t, 1, 0), P(s, t, 1, 1), P(s, t, -1, 1), true);   // along z
    }));
    [-1, 1].forEach(x => [-1, 1].forEach(y => [-1, 1].forEach(z => tri(P(x, y, z, 0), P(x, y, z, 1), P(x, y, z, 2), true))));
    const g = new THREE.BufferGeometry();
    g.toNonIndexed = function () { return new THREE.BufferGeometry().copy(this); };    // it already is
    [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['edge', edge, 1]].forEach(([name, data, size]) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, size)));
    return g;
  },

  // ---------- flashlight that really lights the walls ----------
  lit: function (material) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, LOOK.flash);
      shader.vertexShader = 'varying vec3 flWorld;\n' + shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nflWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'uniform vec3 flPos;\nuniform vec3 flDir;\nuniform float flOn;\nvarying vec3 flWorld;\n' +
        shader.fragmentShader.replace('#include <opaque_fragment>',
          'if (flOn > 0.5) {\n  vec3 fd = flWorld - flPos;\n  float fl = length(fd);\n  float cone = smoothstep(0.93, 0.99, dot(fd / max(fl, 0.001), flDir));\n' +
          '  outgoingLight += (diffuseColor.rgb + 0.015) * vec3(1.0, 0.93, 0.78) * cone * 1.8 / (1.0 + fl * fl * 0.012);\n}\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => 'flashlit';
    return material;
  }
};

// ---------- upgrade the map builder ----------
const plainAdd = Batch.prototype.add;
Batch.prototype.add = function (geo, x, y, z, color, ry, rx, rz) {
  const p = geo.parameters || {};
  const single = geo.type === 'BoxGeometry' && p.widthSegments === 1 && p.heightSegments === 1 && p.depthSegments === 1;
  // round off free-standing boxes; walls, floors and thin details stay as they are
  if (single && Math.min(p.width, p.height, p.depth) >= 0.07 && Math.max(p.width, p.height, p.depth) <= 4) geo = LOOK.chamfer(p.width, p.height, p.depth, 0.035);
  else if (geo.type === 'CylinderGeometry' && p.radiusTop >= 0.08 && p.radialSegments < 18) geo = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 18);

  if (!geo.index && geo.type !== 'BufferGeometry') { const done = geo; geo.toNonIndexed = () => done.clone(); }   // no console noise
  const start = this.pos.length;
  const flags = geo.attributes.edge ? (geo.index ? null : geo.attributes.edge.array) : null;
  const colour = new THREE.Color(color), hsl = {};
  colour.getHSL(hsl);
  colour.setHSL(hsl.h, hsl.s * 0.68, hsl.l);            // muted, military colours
  plainAdd.call(this, geo, x, y, z, colour, ry, rx, rz);

  const count = (this.pos.length - start) / 3;
  let lo = Infinity, hi = -Infinity;
  for (let i = start + 1; i < this.pos.length; i += 3) { lo = Math.min(lo, this.pos[i]); hi = Math.max(hi, this.pos[i]); }
  const grounded = hi - lo > 0.25 && hi - lo < 4 && Math.max(p.width || 0, p.depth || 0) <= 5;
  for (let i = 0; i < count; i++) {
    let k = 1;
    if (flags && flags[i]) k = 1.22;                       // paint worn off the edges
    if (grounded) k *= 0.68 + 0.32 * Math.min(1, (this.pos[start + i * 3 + 1] - lo) / Math.min(0.55, hi - lo));   // darker where it meets the floor
    for (let c = 0; c < 3; c++) this.col[start + i * 3 + c] *= k;
  }
  if (!this.runs) this.runs = [];
  this.runs.push({ from: start / 3, count: count, hex: color });
};

// one mesh per surface type, each with its own texture
const plainMesh = Batch.prototype.mesh;
Batch.prototype.mesh = function (material) {
  const textured = !!material.map || !!this.light;
  if (!textured || !this.runs) return plainMesh.call(this, material);     // lamps stay plain
  let own = 'concrete';
  if (material.map && material.map === LOOK.cache.metal) own = 'metal';
  if (material.map && material.map === LOOK.cache.corrugated) own = 'corrugated';
  if (!material.map) own = 'metal';
  const groups = {};
  this.runs.forEach(run => {
    const kind = LOOK.kindOf(run.hex, own);
    const g = groups[kind] || (groups[kind] = new Batch());
    for (let i = run.from * 3; i < (run.from + run.count) * 3; i++) { g.pos.push(this.pos[i]); g.nor.push(this.nor[i]); g.col.push(this.col[i]); }
  });
  const out = new THREE.Group();
  Object.keys(groups).forEach(kind => {
    const m = material.clone();
    m.map = LOOK.texture(kind);
    out.add(plainMesh.call(groups[kind], LOOK.lit(m)));
  });
  return out;
};
surface = kind => LOOK.texture(kind);

// ---------- props ----------
LOOK.sandbags = function (batch, x, y, z, length, rows, turn) {
  const tones = ['#776c4c', '#665d42', '#817655'];
  const c = Math.cos(turn || 0), s = Math.sin(turn || 0);
  const count = Math.max(1, Math.round(length / 0.46));
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < count - (row % 2); i++) {
      const along = (i - (count - 1) / 2 + (row % 2) * 0.5) * 0.46;
      const bag = new THREE.SphereGeometry(0.5, 9, 6);
      const p = bag.attributes.position;
      for (let k = 0; k < p.count; k++) {     // squarish, sagging sack shape
        const f = v => Math.sign(v) * Math.pow(Math.abs(v) * 2, 0.55) / 2;
        p.setXYZ(k, f(p.getX(k)) * 0.5, f(p.getY(k)) * 0.2, f(p.getZ(k)) * 0.3);
      }
      bag.computeVertexNormals();
      batch.add(bag, x + c * along, y + 0.095 + row * 0.165, z - s * along, tones[(i + row * 2) % 3], (turn || 0) + (Math.random() - 0.5) * 0.12, 0, (Math.random() - 0.5) * 0.06);
    }
  }
};

// olive ammunition crate with straps, latches and a stencil
LOOK.crate = function (batch, x, y, z, turn) {
  const c = Math.cos(turn), s = Math.sin(turn);
  const box = (dx, dy, dz, w, h, d, col) => batch.add(new THREE.BoxGeometry(w, h, d), x + c * dx + s * dz, y + dy, z - s * dx + c * dz, col, turn);
  box(0, 0.19, 0, 0.9, 0.36, 0.45, '#4d5637');
  box(0, 0.4, 0, 0.94, 0.08, 0.49, '#444c31');
  [-0.3, 0.3].forEach(o => { box(o, 0.23, 0, 0.07, 0.42, 0.5, '#30352a'); box(o, 0.33, 0.25, 0.08, 0.1, 0.02, '#8c9094'); });
  [-0.47, 0.47].forEach(o => box(o, 0.24, 0, 0.03, 0.04, 0.22, '#222420'));
  box(0, 0.22, 0.228, 0.34, 0.09, 0.004, '#b8ac72');
  box(-0.04, 0.22, 0.231, 0.22, 0.018, 0.004, '#2b2e22');
};

LOOK.jerry = function (batch, x, y, z, turn) {
  const c = Math.cos(turn), s = Math.sin(turn);
  batch.add(new THREE.BoxGeometry(0.34, 0.44, 0.16), x, y + 0.22, z, '#4f5b3a', turn);
  batch.add(new THREE.BoxGeometry(0.2, 0.08, 0.09), x - c * 0.04, y + 0.48, z + s * 0.04, '#444e32', turn);
  batch.add(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 10), x + c * 0.12, y + 0.47, z - s * 0.12, '#262a20', 0);
  [0.7, -0.7].forEach(a => batch.add(new THREE.BoxGeometry(0.34, 0.025, 0.17), x, y + 0.22, z, '#3b4429', turn, 0, a));
};

// cracks, bullet holes and scorches on a wall
LOOK.damage = function (parent, spots) {
  const cv = canvasTexture(256, 256), g = cv.g;
  g.strokeStyle = 'rgba(15,13,10,0.75)';
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    let x = 128, y = 128, a = i * 0.9 + Math.random();
    for (let k = 0; k < 6; k++) {
      g.lineWidth = Math.max(0.5, 3 - k * 0.5);
      g.beginPath(); g.moveTo(x, y);
      a += (Math.random() - 0.5) * 1.2;
      x += Math.cos(a) * 17; y += Math.sin(a) * 17;
      g.lineTo(x, y); g.stroke();
    }
  }
  const burn = g.createRadialGradient(128, 128, 3, 128, 128, 70);
  burn.addColorStop(0, 'rgba(10,8,6,0.85)');
  burn.addColorStop(0.18, 'rgba(60,52,44,0.6)');
  burn.addColorStop(1, 'rgba(30,24,18,0)');
  g.fillStyle = burn;
  g.fillRect(0, 0, 256, 256);
  const mat = new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  spots.forEach(([x, y, z, ry, size]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.position.set(x, y, z);
    m.rotation.set(0, ry, Math.random() * 6, 'YXZ');
    parent.add(m);
  });
};

// rubble, loose rounds and cables that lie flat, so nothing snags your feet
LOOK.debris = function (batch, y, spots) {
  spots.forEach(([x, z, spread, count]) => {
    for (let i = 0; i < count; i++) {
      const s = 0.02 + Math.random() * 0.055;
      batch.add(new THREE.BoxGeometry(s * 1.6, s * 0.6, s), x + (Math.random() - 0.5) * spread, y + s * 0.3, z + (Math.random() - 0.5) * spread,
        ['#77746c', '#5d594f', '#8b7f6a'][i % 3], Math.random() * 3, Math.random() * 0.4, Math.random() * 0.4);
    }
  });
};

LOOK.cable = function (batch, y, points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  batch.add(new THREE.TubeGeometry(curve, points.length * 8, 0.018, 5), 0, y + 0.02, 0, '#17181a');
};

// ---------- the rooftops: props at the edges, and sun shadows ----------
LOOK.arena = function (game, parent) {
  const batch = new Batch(), root = parent || game.el.object3D;
  const block = (x, z, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.set(x, h / 2, z);
    m.updateMatrixWorld(true);
    game.walls.push({ object3D: m });
    game.solids.push({ x: x, z: z, w: w / 2 + 0.25, d: d / 2 + 0.25 });
  };
  [1, -1].forEach(s => {
    [[-14.25, 9, 2.4], [14.25, 17, 2.4], [-14.25, 40, 3.2]].forEach(([x, d, len]) => {
      LOOK.sandbags(batch, x, 0, s * d, len, 4, Math.PI / 2);
      block(x, s * d, 0.34, 0.7, len);
    });
    [[-13.9, 25.4, 0.1], [13.9, 8.6, -0.2], [-13.9, 45.6, 0]].forEach(([x, d, t]) => {
      LOOK.crate(batch, x, 0, s * d, Math.PI / 2 + t);
      LOOK.crate(batch, x, 0.44, s * d, Math.PI / 2 - t);
      block(x, s * d, 0.55, 0.9, 1.0);
      LOOK.jerry(batch, x, 0, s * (d + 0.72), 1.5 + t);
    });
    LOOK.cable(batch, 0, [[-14.4, s * 4], [-13.2, s * 9], [-14.3, s * 17], [-13.6, s * 24]]);
    LOOK.cable(batch, 0, [[14.4, s * 12], [13.4, s * 20], [14.3, s * 29]]);
    LOOK.debris(batch, 0.02, [[-13.4, s * 16, 1.6, 40], [13.5, s * 24, 1.4, 35], [9, s * 27, 2, 25], [-9, s * 25, 2.2, 30], [2, s * 3, 3, 25]]);
  });
  root.add(batch.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: LOOK.texture('concrete') })));
  LOOK.damage(root, [[10.5, 1.5, 23.49, Math.PI, 1.1], [-9.7, 1.1, 12, Math.PI / 2, 0.7], [10.5, 1.3, -23.49, 0, 1.1], [9.28, 1.9, 34, -Math.PI / 2, 1.4], [-9.28, 1.9, -34, Math.PI / 2, 1.4]]);

  // sun shadows, worked out once: each solid's footprint stretched away from the sun
  const pos = [], col = [];
  const vert = (x, z, alpha) => {
    pos.push(Math.max(-14.8, Math.min(14.8, x)), 0.05, Math.sign(z) * Math.max(2.2, Math.min(51.8, Math.abs(z))));
    col.push(0, 0, 0, alpha);
  };
  game.walls.forEach(w => {
    const m = w.object3D, q = m.geometry.parameters, px = m.position.x, pz = m.position.z;
    const a = q.width / 2, b = q.depth / 2, sx = q.height * 1.6, sz = -q.height * 0.8;      // low evening sun
    const pts = [[-a, -b], [a, -b], [a, b], [-a, b]];
    const all = pts.map(([x, z]) => [px + x, pz + z]).concat(pts.map(([x, z]) => [px + x + sx, pz + z + sz]));
    // convex outline of the footprint and its shifted copy
    all.sort((m1, m2) => m1[0] - m2[0] || m1[1] - m2[1]);
    const turn = (o, p1, p2) => (p1[0] - o[0]) * (p2[1] - o[1]) - (p1[1] - o[1]) * (p2[0] - o[0]);
    const half = list => { const h = []; list.forEach(p => { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }); h.pop(); return h; };
    const hull = half(all).concat(half(all.slice().reverse()));
    const cx = hull.reduce((t, p) => t + p[0], 0) / hull.length, cz = hull.reduce((t, p) => t + p[1], 0) / hull.length;
    hull.forEach((p, i) => {
      const n = hull[(i + 1) % hull.length];
      vert(cx, cz, 0.42); vert(n[0], n[1], 0.42); vert(p[0], p[1], 0.42);
      const out = r => [r[0] + Math.sign(r[0] - cx) * 0.22, r[1] + Math.sign(r[1] - cz) * 0.22];   // soft edge
      const o1 = out(p), o2 = out(n);
      vert(p[0], p[1], 0.42); vert(n[0], n[1], 0.42); vert(o2[0], o2[1], 0);
      vert(p[0], p[1], 0.42); vert(o2[0], o2[1], 0); vert(o1[0], o1[1], 0);
    });
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  root.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })));
};

// ---------- the bunker ----------
LOOK.bunker = function (game, batch) {
  const Y = LOBBY.y;
  [-1, 1].forEach(s => {
    LOOK.sandbags(batch, s * 5.5, Y, -4.35, 0.95, 5, 0);
    LOOK.cable(batch, Y, [[s * 5.7, 3], [s * 5.45, 0.5], [s * 5.75, -1.5], [s * 5.55, -3.8]]);
  });
  LOOK.crate(batch, -5.55, Y, 1.2, Math.PI / 2);
  LOOK.crate(batch, -5.55, Y + 0.44, 1.2, Math.PI / 2 + 0.12);
  LOOK.crate(batch, 5.55, Y, -1.6, -Math.PI / 2 - 0.08);
  LOOK.jerry(batch, -5.65, Y, 2.0, 1.4);
  LOOK.jerry(batch, -5.65, Y, 2.35, 1.65);
  LOOK.sandbags(batch, -3.5, Y, -12, 2.2, 3, 0);
  LOOK.sandbags(batch, 3.5, Y, -22, 2.2, 3, 0);
  LOOK.debris(batch, Y, [[-5.5, -3, 0.8, 30], [5.4, 2, 0.9, 25], [0, -33, 9, 90], [-5, -16, 1.5, 35], [5, -27, 1.5, 35]]);
  LOOK.damage(game.el.object3D, [[-5.98, Y + 2.4, -1.4, Math.PI / 2, 0.9], [5.98, Y + 1.9, 1.7, -Math.PI / 2, 0.7], [-3, Y + 1.8, -34.98, 0, 1.5], [2.2, Y + 2.3, -34.98, 0, 1.1]]);
};

// ---------- camouflage and grime on uniforms and gear ----------
LOOK.camo = function (material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 camoAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncamoAt = position;');
    shader.fragmentShader = `varying vec3 camoAt;
float camoHash(vec3 p) { return fract(sin(dot(p, vec3(17.1, 31.7, 53.3))) * 4375.85); }
float camoNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(camoHash(i), camoHash(i + vec3(1,0,0)), f.x), mix(camoHash(i + vec3(0,1,0)), camoHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(camoHash(i + vec3(0,0,1)), camoHash(i + vec3(1,0,1)), f.x), mix(camoHash(i + vec3(0,1,1)), camoHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
float camoA = camoNoise(camoAt * 21.0), camoB = camoNoise(camoAt * 34.0 + 7.0);
if (camoA > 0.58) diffuseColor.rgb *= vec3(0.62, 0.62, 0.55);
if (camoB > 0.64) diffuseColor.rgb *= vec3(1.3, 1.22, 1.0);
diffuseColor.rgb *= 0.9 + 0.2 * camoNoise(camoAt * 160.0);`);
  };
  material.customProgramCacheKey = () => 'camo';
  return material;
};

// ---------- evening sky, mountains, pine forest and the base below the roofs ----------
LOOK.sun = new THREE.Vector3(-6, 2.6, 3).normalize();

LOOK.sky = function (root) {
  const W = 1024, H = 512, cv = canvasTexture(W, H), g = cv.g;
  const grad = g.createLinearGradient(0, 0, 0, H);
  [[0, '#2f3a52'], [0.25, '#55607a'], [0.38, '#a8808a'], [0.46, '#e8a070'], [0.5, '#f6c088'], [0.56, '#8a7068'], [1, '#3a332e']].forEach(([a, c]) => grad.addColorStop(a, c));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // where the sun sits on the picture
  const u = (Math.atan2(LOOK.sun.z, LOOK.sun.x) / (Math.PI * 2) + 1) % 1;
  const sx = (1 - u) * W, sy = H * (0.5 - Math.asin(LOOK.sun.y) / Math.PI * 0.55);
  const glow = (x, y, r, inner, outer) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, inner); q.addColorStop(1, outer); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  // drawn again one picture-width either side, so there is no seam where the sky joins up
  const wrapped = draw => [-W, 0, W].forEach(o => { g.save(); g.translate(o, 0); draw(); g.restore(); });
  wrapped(() => glow(sx, sy, 240, 'rgba(255,190,110,0.75)', 'rgba(255,150,90,0)'));
  // streaked clouds, pink underneath near the sun
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * W, y = 60 + Math.pow(Math.random(), 0.8) * 180;
    const near = Math.max(0, 1 - Math.hypot(Math.min(Math.abs(x - sx), W - Math.abs(x - sx)), (y - sy) * 2) / 380);
    const r = 5 + Math.random() * 22;
    const tint = `${70 + near * 185 | 0},${68 + near * 90 | 0},${86 + near * 30 | 0}`;
    wrapped(() => {
      g.translate(x, y + Math.sin(x / W * Math.PI * 12) * 10);
      g.scale(3.2, 0.7);
      glow(0, 0, r, `rgba(${tint},0.17)`, `rgba(${tint},0)`);
    });
  }
  glow(sx, sy, 34, 'rgba(255,252,225,1)', 'rgba(255,200,120,0)');
  glow(sx, sy, 11, 'rgba(255,255,245,1)', 'rgba(255,240,200,0.6)');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.MeshBasicMaterial({ map: cv.tex, side: THREE.BackSide, fog: false, toneMapped: false }));
  root.add(sky);
};

LOOK.pine = function () {
  const pos = [], col = [];
  const put = (geo, y, color, shade) => {
    const g = geo.toNonIndexed(), p = g.attributes.position, c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i) + y, p.getZ(i));
      const k = shade ? 0.55 + 0.6 * (p.getY(i) > 0 ? 1 : 0.25) : 1;
      col.push(c.r * k, c.g * k, c.b * k);
    }
  };
  put(new THREE.CylinderGeometry(0.16, 0.28, 3, 5), 1.5, '#3a2a1e');
  for (let i = 0; i < 7; i++) {
    const r = 2.1 * (1 - i / 8), cone = new THREE.ConeGeometry(r, 2.1, 9, 1, true);
    const p = cone.attributes.position;
    for (let k = 0; k < p.count; k++) {           // ragged branch tips
      if (p.getY(k) > 0) continue;
      const j = (k % 2 ? 1.18 : 0.7) + (i % 3) * 0.05;
      p.setXYZ(k, p.getX(k) * j, p.getY(k) + (k % 2 ? -0.25 : 0.15), p.getZ(k) * j);
    }
    put(cone, 2.4 + i * 1.02, i % 2 ? '#22301f' : '#28381f', true);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
};

LOOK.landscape = function (scene) {
  const root = LOOK.outdoors = new THREE.Group();      // hidden while you are in the bunker
  scene.add(root);
  const GROUND = -30, n = LOOK.noise(7);
  const hills = (x, z) => {
    const r = Math.hypot(x, z), rise = Math.max(0, Math.min(1, (r - 95) / 130));
    return GROUND + rise * rise * (18 + n(x / 45 + 50, z / 45 + 50, 256) * 30);
  };
  // ground that climbs into hills
  const ground = new THREE.PlaneGeometry(760, 760, 90, 90).rotateX(-Math.PI / 2);
  const p = ground.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    p.setY(i, hills(x, z) - 0.02);
    const patch = n(x / 9 + 9, z / 9 + 9, 256);
    c.set(r < 48 ? '#6a6259' : patch > 0.55 ? '#4a4a30' : '#5a4a37').multiplyScalar(0.8 + n(x / 3, z / 3, 256) * 0.45);
    col.push(c.r, c.g, c.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const uv = ground.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 5, p.getZ(i) / 5);
  ground.computeVertexNormals();
  root.add(new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true, map: LOOK.texture('roof') })));

  // two layers of far mountains with snow near the peaks, fading into the haze
  [[330, 62, '#2a2a36', 3], [385, 105, '#473f55', 11]].forEach(([radius, height, tone, seed]) => {
    const pos = [], shade = [], base = new THREE.Color(tone), haze = new THREE.Color('#8d6a66');
    const m = LOOK.noise(seed), N = 160;
    const peak = i => 14 + height * Math.pow(m((i % N) / 8, seed, 20) * 0.75 + m((i % N) / 2.5, seed + 3, 64) * 0.25, 1.7);
    for (let i = 0; i < N; i++) {
      const at = k => { const a = k / N * Math.PI * 2; return [Math.cos(a) * radius, Math.sin(a) * radius]; };
      const [x0, z0] = at(i), [x1, z1] = at(i + 1), h0 = peak(i), h1 = peak(i + 1);
      const v = (x, y, z, col) => { pos.push(x, y, z); shade.push(col.r, col.g, col.b); };
      const top = h => base.clone().lerp(new THREE.Color('#b08f92'), Math.max(0, Math.min(0.45, (h - height * 0.55) / (height * 0.3))));
      const lit = 0.75 + m(i / 1.3, seed + 9, 256) * 0.55;          // ridges and gullies
      v(x0, GROUND, z0, haze); v(x1, GROUND, z1, haze); v(x1, h1 + GROUND, z1, top(h1).multiplyScalar(lit));
      v(x0, GROUND, z0, haze); v(x1, h1 + GROUND, z1, top(h1).multiplyScalar(lit)); v(x0, h0 + GROUND, z0, top(h0));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    root.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false })));
  });

  // the forest: one draw call however many trees
  const spots = [];
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (spots.length < 700) {
    const a = rnd() * Math.PI * 2, r = 50 + Math.pow(rnd(), 1.5) * 210;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (n(x / 22 + 3, z / 22 + 3, 256) < 0.4 && r < 150) continue;      // clearings
    spots.push([x, z, 0.75 + rnd() * 0.9, rnd() * 6]);
  }
  const trees = new THREE.InstancedMesh(LOOK.pine(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z, size, turn], i) => {
    m4.compose(new THREE.Vector3(x, hills(x, z) - 0.3, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(size, size * (0.9 + (i % 5) * 0.08), size));
    trees.setMatrixAt(i, m4);
  });
  trees.frustumCulled = false;
  root.add(trees);

  // the compound below: wall, watchtowers, containers, crates, rocks and a radio mast
  const b = new Batch(), glow = new Batch();
  const box = (x, y, z, w, h, d, c, ry, rx, rz) => b.add(new THREE.BoxGeometry(w, h, d), x, GROUND + y, z, c, ry, rx, rz);
  for (let k = -36; k <= 36; k += 6) {
    [-44, 44].forEach(x => { box(x, 2, k * 1.7, 0.8, 4, 10.1, '#8a857c'); box(x, 4.4, k * 1.7, 0.08, 0.9, 10.1, '#3a3a3a'); });
    [-68, 68].forEach(z => box(k * 1.2, 2, z, 7.1, 4, 0.8, '#8a857c'));
  }
  const tower = (x, z, h) => {
    box(x, h / 2, z, 5, h, 5, '#8a857c');
    box(x, h + 0.2, z, 8, 0.4, 8, '#77736b');
    [-3.8, 3.8].forEach(o => { box(x + o, h + 1, z, 0.12, 1.2, 7.8, '#2e3032'); box(x, h + 1, z + o, 7.8, 1.2, 0.12, '#2e3032'); });
    box(x, h + 2.2, z, 5.4, 3.4, 5.4, '#6f6a62');
    box(x, h + 4.2, z, 6.6, 0.5, 6.6, '#3a3936');
    [-2.72, 2.72].forEach(o => { [-1.5, 0, 1.5].forEach(w => { glow.add(new THREE.BoxGeometry(0.06, 1.1, 1.1), x + o, GROUND + h + 2.4, z + w, '#f2b866'); glow.add(new THREE.BoxGeometry(1.1, 1.1, 0.06), x + w, GROUND + h + 2.4, z + o, '#f2b866'); }); });
    box(x, h + 5.6, z, 0.12, 2.4, 0.12, '#2e3032');
  };
  tower(-34, -50, 30); tower(36, 48, 28); tower(33, -20, 22);
  const container = (x, z, turn, color, y) => {
    box(x, (y || 0) + 1.3, z, 6, 2.6, 2.4, color, turn);
    for (let o = -2.7; o <= 2.7; o += 0.45) [-1.22, 1.22].forEach(d => box(x + Math.cos(turn) * o + Math.sin(turn) * d, (y || 0) + 1.3, z - Math.sin(turn) * o + Math.cos(turn) * d, 0.14, 2.4, 0.05, color, turn));
  };
  [[-26, 8, 1.5, '#5a4a38'], [-29, 20, 1.6, '#47523c'], [26, -36, 0.1, '#6a4436'], [27, 14, 1.57, '#47523c'], [-24, -26, 0.3, '#4e5660'], [8, 62, 0, '#5a4a38'], [-10, -62, 0.05, '#47523c']].forEach(([x, z, t, c], i) => {
    container(x, z, t, c);
    if (i % 3 === 0) container(x + 0.3, z, t, '#5a4a38', 2.6);
  });
  for (let i = 0; i < 70; i++) {
    const x = (rnd() < 0.5 ? -1 : 1) * (17 + rnd() * 24), z = -62 + rnd() * 124, s = 0.6 + rnd() * 1.1;
    if (rnd() < 0.55) box(x, s / 2, z, s * 1.4, s, s, '#5a5c3e', rnd() * 3);
    else b.add(new THREE.DodecahedronGeometry(s, 0), x, GROUND + s * 0.35, z, '#6b675f', rnd() * 3, rnd(), rnd());
  }
  for (let i = 0; i < 12; i++) {                     // radio mast
    const y = i * 5, w = 2.6 - i * 0.17;
    [-1, 1].forEach(s => { box(-58 + s * w / 2, y + 2.5, 22, 0.14, 5.1, 0.14, '#5a4a44'); box(-58, y + 2.5, 22 + s * w / 2, 0.14, 5.1, 0.14, '#5a4a44'); });
    box(-58, y + 2.5, 22, w * 1.4, 0.08, 0.08, '#5a4a44', 0, 0, (i % 2 ? 1 : -1) * 0.9);
    box(-58, y + 5, 22, w, 0.08, 0.08, '#5a4a44');
  }
  glow.add(new THREE.BoxGeometry(0.4, 0.4, 0.4), -58, GROUND + 60.4, 22, '#ff3b30');
  root.add(b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: LOOK.texture('concrete') })));
  root.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));

  // evening light catching wet patches on the roofs
  const shine = new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: '#ff9a55', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  [[-7, 9, 3, 1.2], [4, 22, 4, 1.6], [-3, -14, 3.4, 1.3], [8, -31, 4.2, 1.5], [-9, 33, 3, 1.1], [1, -6, 2.4, 1]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shine);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.058, z);
    root.add(m);
  });
};

// ---------- posters, stencils, shelving and lamp glow inside the bunker ----------
LOOK.sign = function (parent, x, y, z, turn, w, h, paint) {
  const cv = canvasTexture(Math.round(w * 400), Math.round(h * 400));
  paint(cv.g, cv.w, cv.h);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: cv.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.position.set(x, y, z);
  m.rotation.y = turn;
  parent.add(m);
};

LOOK.poster = function (title, line) {
  return (g, w, h) => {
    g.fillStyle = '#b9ac8c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#23211c';
    g.textAlign = 'center';
    g.font = 'bold ' + w * 0.2 + 'px sans-serif';
    title.split(' ').forEach((t, i) => g.fillText(t, w / 2, h * 0.15 + i * w * 0.2));
    // a helmeted silhouette
    g.beginPath(); g.ellipse(w / 2, h * 0.56, w * 0.2, w * 0.17, 0, Math.PI, 0); g.fill();
    g.fillRect(w * 0.27, h * 0.555, w * 0.46, h * 0.025);
    g.beginPath(); g.ellipse(w / 2, h * 0.62, w * 0.13, w * 0.14, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(w * 0.14, h * 0.86); g.quadraticCurveTo(w / 2, h * 0.6, w * 0.86, h * 0.86); g.fill();
    g.font = 'bold ' + w * 0.075 + 'px sans-serif';
    g.fillText(line, w / 2, h * 0.94);
    for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(70,50,30,0.13)'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 7, 1 + Math.random() * 3); }
  };
};

LOOK.stencil = function (text) {
  return (g, w, h) => {
    g.fillStyle = '#191b18';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold ' + h * 0.85 + 'px sans-serif';
    g.fillText(text, w / 2, h / 2, w);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 300; i++) g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 1 + Math.random() * 3);
    g.fillRect(0, h * 0.47, w, h * 0.03);
  };
};

LOOK.interior = function (game) {
  const Y = LOBBY.y, root = game.el.object3D, b = new Batch(), flat = new Batch();
  b.light = (x, y) => { const v = 0.55 + 0.35 * Math.max(0, Math.min(1, (y - Y) / 3)); return [v * 1.08, v, v * 0.88]; };
  const box = (x, y, z, w, h, d, c, ry) => b.add(new THREE.BoxGeometry(w, h, d), x, Y + y, z, c, ry);
  // steel shelving full of ammo cans down the range walls
  [[-5.65, -8], [5.65, -8], [-5.65, -17], [5.65, -25]].forEach(([x, z]) => {
    [-1.1, 1.1].forEach(o => [-0.22, 0.22].forEach(d => box(x + d, 1.2, z + o, 0.05, 2.4, 0.05, '#2e3032')));
    [0.15, 0.85, 1.55, 2.25].forEach((y, row) => {
      box(x, y, z, 0.52, 0.04, 2.3, '#55504a');
      if (row < 3) for (let i = 0; i < 4; i++) box(x, y + 0.14, z - 0.85 + i * 0.56, 0.36, 0.24, 0.42, ['#4d5637', '#5a5c3e', '#6a5a3c'][(i + row) % 3]);
    });
  });
  // red tool chest in the workshop
  box(-11.4, 0.55, 6.1, 0.55, 1.0, 0.9, '#8c2f26');
  box(-11.4, 1.12, 6.1, 0.5, 0.14, 0.84, '#73261f');
  [0.3, 0.5, 0.7, 0.9].forEach(y => box(-11.11, y, 6.1, 0.02, 0.025, 0.7, '#c9ccd0'));
  // stacked crates and drums at the far end of the range
  [[-5.1, -33.6], [4.9, -33.4]].forEach(([x, z], k) => {
    box(x, 0.35, z, 1.2, 0.7, 0.9, '#7a603c', 0.1); box(x + 0.1, 1.0, z, 0.9, 0.6, 0.8, '#8a6a41', -0.15);
    [0, 1].forEach(i => b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.95, 16), x + (k ? -1.2 : 1.2), Y + 0.48, z + i * 0.75, '#4c5238'));
  });
  root.add(b.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));

  LOOK.sign(root, -5.98, Y + 2.35, 2.0, Math.PI / 2, 0.8, 1.15, LOOK.poster('STAY ALERT', 'EYES ON THE ROOFS'));
  LOOK.sign(root, 5.98, Y + 2.35, -2.0, -Math.PI / 2, 0.8, 1.15, LOOK.poster('HOLD FAST', 'CHECK YOUR CHAMBER'));
  LOOK.sign(root, -5.98, Y + 2.2, -12.5, Math.PI / 2, 2.0, 1.1, LOOK.stencil('B1'));
  LOOK.sign(root, 5.98, Y + 2.2, -14, -Math.PI / 2, 2.6, 0.8, LOOK.stencil('RANGE 02'));
  LOOK.sign(root, 0, Y + 2.9, -34.98, 0, 3.6, 0.9, LOOK.stencil('DANGER  LIVE FIRE'));

  // warm halos round the fittings, their light on the walls, and a sheen on the worn floor
  const halo = new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: '#ffc37a', transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
  const add = (w, h, x, y, z, rx, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), halo);
    m.position.set(x, Y + y, z);
    m.rotation.set(rx || 0, ry || 0, 0);
    root.add(m);
  };
  for (let z = 2; z > -34; z -= 6) [-3, 3].forEach(x => {
    add(2.8, 1.1, x, 3.9, z, Math.PI / 2);
    add(1.5, 3.4, x * 0.9, 0.025, z + 0.3, -Math.PI / 2);          // glint on the floor
    add(4.6, 2.6, x > 0 ? 5.97 : -5.97, 2.7, z, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2);
  });
};
