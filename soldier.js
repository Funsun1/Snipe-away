// Soldiers (bots and mannequins) and your own first-person body.
// Everything is sculpted in code: smooth cloth with real creases, chamfered gear on top. Colours and
// wear are baked per vertex and one small cloth texture is shared, so a whole soldier is one draw call.
// A soldier faces +z with its feet at y = 0, so +x is the wearer's LEFT side.

const KIT = {
  webbing: '#3b3a33', buckle: '#232427', stitch: '#6b675a', velcro: '#2c2c2c', metal: '#8d9298',
  boot: '#2b2825', sole: '#1b1a18', glove: '#2d2e31', lens: '#0b0e12', mag: '#45484d', plastic: '#303236', cup: '#6f685b'
};

// the torso: [height, half width, half depth, z offset]
const TORSO = [[0.86, 0.155, 0.112, 0], [0.95, 0.161, 0.112, 0], [1.04, 0.149, 0.102, 0.003], [1.14, 0.149, 0.107, 0.008], [1.26, 0.168, 0.122, 0.012],
  [1.36, 0.184, 0.122, 0.008], [1.435, 0.184, 0.108, -0.002], [1.49, 0.15, 0.09, -0.012], [1.535, 0.092, 0.073, -0.013], [1.58, 0.066, 0.064, -0.008]];

const mixed = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

// a smooth ring at any height (no kinks between the rows above)
function ringAt(rings, y) {
  let i = 0;
  while (i < rings.length - 2 && y > rings[i + 1][0]) i++;
  const a = rings[Math.max(0, i - 1)], b = rings[i], c = rings[i + 1], d = rings[Math.min(rings.length - 1, i + 2)];
  const t = Math.max(0, Math.min(1, (y - b[0]) / (c[0] - b[0])));
  return [y].concat([1, 2, 3].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
}

// smooth random bumps, the same every time
function noise3(x, y, z) {
  const h = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
  const row = (b, c) => mixed(h(i, b, c), h(i + 1, b, c), u);
  return mixed(mixed(row(j, k), row(j + 1, k), v), mixed(row(j, k + 1), row(j + 1, k + 1), v), w) * 2 - 1;
}

// creases in cloth. a = angle round the limb, y = distance along it, zones = [where, how wide, how strong] near the joints
function crease(a, y, seed, zones) {
  let m = 0.2;
  zones.forEach(([c, w, s]) => { const t = (y - c) / w; m += s * Math.exp(-t * t); });
  const warp = noise3(Math.sin(a) * 1.5 + seed, y * 6, Math.cos(a) * 1.5), fine = noise3(Math.sin(a) * 3 + seed * 2, y * 17, Math.cos(a) * 3);
  const wave = 0.5 + 0.5 * Math.sin(y * 64 + warp * 6.5 + Math.sin(a + seed * 3) * 3.2);
  return (Math.pow(wave, 1.6) - 0.35) * m * (1 + warp * 0.6) + fine * 0.35 * (m + 0.3) + warp * 0.35;
}

// shared by all clothes and gear: cloth parts get a weave, hard parts a soft shine
const FABRIC = {
  texture: function () {
    if (FABRIC.tex) return FABRIC.tex;
    const cv = canvasTexture(128, 128), g = cv.g;
    g.fillStyle = '#ececec';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) for (let x = 0; x < 128; x += 4) {        // twill
      const v = (x + y) % 8 ? 255 : 150;
      g.fillStyle = `rgba(${v},${v},${v},0.34)`;
      g.fillRect(x, y, 3, 3);
    }
    for (let i = 0; i < 900; i++) { const v = Math.random() < 0.5 ? 90 : 255; g.fillStyle = `rgba(${v},${v},${v},0.16)`; g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1); }
    cv.tex.wrapS = cv.tex.wrapT = THREE.RepeatWrapping;
    return (FABRIC.tex = cv.tex);
  },
  material: function () {
    const m = new THREE.MeshPhongMaterial({ vertexColors: true, map: FABRIC.texture(), side: THREE.DoubleSide, shininess: 34, specular: '#4a4e54' });
    m.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float fab;\nvarying float vFab;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFab = fab;');
      shader.fragmentShader = 'varying float vFab;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), texture2D(map, vMapUv).rgb, vFab);')
        .replace('#include <specularmap_fragment>', 'float specularStrength = 1.0 - vFab * 0.93;');
    };
    m.customProgramCacheKey = () => 'fabric';
    return m;
  }
};

class Sculpt {
  constructor(origin, detail) {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.fab = [];
    this.o = origin || [0, 0, 0];
    this.cloth = 0;                   // 1 while adding cloth, 0 for hard parts
    this.detail = detail || 1;
  }

  face(p, n, colors) {                // three corners, turned so the front faces the normal
    const [a, b, c] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const m = n[0];
    const order = nx * m[0] + ny * m[1] + nz * m[2] < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const i of order) {
      this.pos.push(p[i][0] - this.o[0], p[i][1] - this.o[1], p[i][2] - this.o[2]);
      this.nor.push(n[i][0], n[i][1], n[i][2]);
      this.col.push(colors[i][0], colors[i][1], colors[i][2]);
      this.fab.push(this.cloth);
    }
  }

  tri(a, b, c, color, shade) {
    const k = new THREE.Color(color).multiplyScalar(shade || 1), t = [k.r, k.g, k.b];
    const n = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize().toArray();
    this.face([a, b, c], [n, n, n], [t, t, t]);
  }

  // a smooth skin over a grid of points: fn(u, v) -> [x, y, z, optional shade], u and v from 0 to 1.
  // wrap: u goes all the way round. from: a point inside it (or a function of a grid point) so it faces outwards.
  skin(fn, nu, nv, color, opts) {
    const o = opts || {};
    nu = Math.max(3, Math.round(nu * (o.fixed ? 1 : this.detail)));
    nv = Math.max(1, Math.round(nv * (o.fixed ? 1 : this.detail)));
    const P = [], N = [], C = [], base = new THREE.Color(color), W = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv), k = p[3] === undefined ? 1 : p[3];
      P.push(p);
      C.push([base.r * k, base.g * k, base.b * k]);
    }
    let sum = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const at = (a, b) => P[Math.max(0, Math.min(nv, b)) * W + (o.wrap ? (a + nu) % nu : Math.max(0, Math.min(nu, a)))];
      const l = at(i - 1, j), r = at(i + 1, j), d = at(i, j - 1), u = at(i, j + 1);
      const a = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], b = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const len = Math.hypot(n[0], n[1], n[2]);
      if (len > 1e-10) { n[0] /= len; n[1] /= len; n[2] /= len; } else n.pole = true;
      N.push(n);
    }
    for (let j = 0; j <= nv; j++) {
      let c = null;
      if (!o.from) { c = [0, 0, 0]; for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) c[k] += P[j * W + i][k] / nu; }
      for (let i = 0; i <= nu; i++) {
        const p = P[j * W + i], n = N[j * W + i], f = c || (typeof o.from === 'function' ? o.from(p) : o.from);
        if (n.pole) { n.out = [p[0] - f[0], p[1] - f[1], p[2] - f[2]]; continue; }
        sum += n[0] * (p[0] - f[0]) + n[1] * (p[1] - f[1]) + n[2] * (p[2] - f[2]);
      }
    }
    N.forEach((n, i) => {
      if (n.pole) {                                       // the tip of a ball or the middle of a cap: borrow a neighbour's
        const d = N[i + W] && !N[i + W].pole ? N[i + W] : N[i - W] && !N[i - W].pole ? N[i - W] : null, l = Math.hypot(...n.out);
        if (l > 1e-6) for (let k = 0; k < 3; k++) n[k] = n.out[k] / l;
        else if (d) for (let k = 0; k < 3; k++) n[k] = d[k];
      }
    });
    if (sum < 0) N.forEach(n => { if (!n.pole || Math.hypot(...n.out) <= 1e-6) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; } });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * W + i, b = a + 1, c = b + W, d = a + W;
      const pick = (L, list) => list.map(k => L[k]);
      const same = (x, y) => Math.abs(P[x][0] - P[y][0]) + Math.abs(P[x][1] - P[y][1]) + Math.abs(P[x][2] - P[y][2]) < 1e-7;
      if (!same(a, b)) this.face(pick(P, [a, b, c]), pick(N, [a, b, c]), pick(C, [a, b, c]));
      if (!same(c, d)) this.face(pick(P, [a, c, d]), pick(N, [a, c, d]), pick(C, [a, c, d]));
    }
  }

  // cloth or gear round the body: rings of [height, half width, half depth, z offset]; x = centre line
  // opts: arc [from, to] (0 = front, PI/2 = +x), grow, seed + zones (creases), depth of creases, rows, seg, square
  loft(rings, color, opts) {
    const o = opts || {}, from = o.arc ? o.arc[0] : 0, to = o.arc ? o.arc[1] : Math.PI * 2, cx = o.x || 0, grow = o.grow || 0;
    const y0 = rings[0][0], y1 = rings[rings.length - 1][0], pw = 2 / (o.square || 2.25);
    const at = (a, y) => {
      const r = ringAt(rings, y), s = Math.sin(a), c = Math.cos(a);
      const d = o.zones ? crease(a, y, o.seed || 1, o.zones) : 0, g = grow + d * (o.fold || 0.006);
      return [cx + Math.sign(s) * Math.pow(Math.abs(s), pw) * (r[1] + g), y, r[3] + Math.sign(c) * Math.pow(Math.abs(c), pw) * (r[2] + g), (o.zones ? Math.max(0.45, 0.9 + d * 0.42) : 1) * (o.shade ? o.shade(a, y) : 1)];
    };
    const ref = p => [cx, p[1], ringAt(rings, p[1])[3]];
    this.skin((u, v) => at(from + (to - from) * u, mixed(y0, y1, v)), o.seg || 24, o.rows || Math.max(2, (y1 - y0) * 60), color, { wrap: !o.arc, from: ref });
    if (o.cap) [y0, y1].forEach(y => this.skin((u, v) => { const p = at(from + (to - from) * u, y), r = ringAt(rings, y); return [mixed(cx, p[0], v), y, mixed(r[3], p[2], v)]; }, o.seg || 24, 1, color, { from: [cx, (y0 + y1) / 2, 0] }));
  }

  // a band of webbing with real thickness, round the torso or any other rings
  band(y0, y1, grow, color, arc, seg, rings, x) {
    const R = rings || TORSO, t = 0.0035;
    const from = arc ? arc[0] : 0, to = arc ? arc[1] : Math.PI * 2, cx = x || 0, pw = 2 / 2.25;
    const row = [[y0, -0.006], [y0, 0], [y0 + 0.003, t], [y1 - 0.003, t], [y1, 0], [y1, -0.006]];
    this.skin((u, v) => {
      const a = from + (to - from) * u, [y, g] = row[Math.round(v * 5)], r = ringAt(R, y), s = Math.sin(a), c = Math.cos(a);
      return [cx + Math.sign(s) * Math.pow(Math.abs(s), pw) * (r[1] + grow + g), y, r[3] + Math.sign(c) * Math.pow(Math.abs(c), pw) * (r[2] + grow + g), v === 0 || v === 1 ? 0.55 : 1];
    }, Math.round((seg || (arc ? 8 : 22)) * this.detail), 5, color, { fixed: true, from: p => [cx, p[1], ringAt(R, p[1])[3]] });
  }

  // a tube along a smooth path: sleeves, fingers, cables. radii can be one number or a list along the path
  tube(points, radii, color, opts) {
    const o = opts || {}, curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'catmullrom', o.tight || 0.5);
    const nv = Math.max(2, Math.round((o.rows || points.length * 4) * this.detail)), R = Array.isArray(radii) ? radii : [radii, radii];
    const frames = [], up = new THREE.Vector3(...(o.up || [0, 0, 1]));
    for (let j = 0; j <= nv; j++) {
      const t = j / nv, dir = curve.getTangentAt(t), side = new THREE.Vector3().crossVectors(up, dir);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0).cross(dir);
      side.normalize();
      frames.push({ p: curve.getPointAt(t), side: side, out: new THREE.Vector3().crossVectors(dir, side).normalize() });
    }
    const len = curve.getLength();
    const radius = t => { const k = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(k)); return mixed(R[i], R[i + 1], smooth(k - i)); };
    const at = (u, j) => {
      const f = frames[j], t = j / nv, a = u * Math.PI * 2, d = o.zones ? crease(a, t * len, o.seed || 1, o.zones) : 0;
      const r = radius(t) + d * (o.fold || 0.006), c = Math.cos(a) * r, s = Math.sin(a) * r * (o.flat || 1);
      return [f.p.x + f.side.x * c + f.out.x * s, f.p.y + f.side.y * c + f.out.y * s, f.p.z + f.side.z * c + f.out.z * s, o.zones ? Math.max(0.45, 0.9 + d * 0.42) : 1];
    };
    const seg = Math.max(5, Math.round((o.seg || 8) * (o.zones ? this.detail : 1)));
    this.skin((u, v) => at(u, Math.round(v * nv)), seg, nv, color, { wrap: true, fixed: true });
    if (o.cap !== false) [0, nv].forEach(j => { const m = frames[j].p, other = frames[j ? j - 1 : 1].p; this.skin((u, v) => { const p = at(u, j); return [mixed(m.x, p[0], v), mixed(m.y, p[1], v), mixed(m.z, p[2], v)]; }, seg, 1, color, { fixed: true, from: [other.x, other.y, other.z] }); });
  }

  geo(geometry, x, y, z, color, rx, ry, rz) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    const p = g.attributes.position, n = g.attributes.normal, e = g.attributes.edge, k = new THREE.Color(color);
    for (let i = 0; i < p.count; i += 3) {
      const at = (b, j) => [b.getX(i + j), b.getY(i + j), b.getZ(i + j)];
      const shade = e && e.getX(i) ? 1.25 : 1, c = [k.r * shade, k.g * shade, k.b * shade];        // worn edges catch the light
      this.face([at(p, 0), at(p, 1), at(p, 2)], [at(n, 0), at(n, 1), at(n, 2)], [c, c, c]);
    }
  }

  box(x, y, z, w, h, d, color, rx, ry, rz) { this.geo(new THREE.BoxGeometry(w, h, d), x, y, z, color, rx, ry, rz); }
  slab(x, y, z, w, h, d, color, rx, ry, rz, r) { this.geo(this.detail < 0.8 && Math.min(w, h, d) < 0.03 ? new THREE.BoxGeometry(w, h, d) : LOOK.chamfer(w, h, d, r || 0.005), x, y, z, color, rx, ry, rz); }

  ball(x, y, z, rx, ry, rz, color, seg) {
    const n = Math.max(6, Math.round((seg || 12) * this.detail));
    this.skin((u, v) => { const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, c = Math.cos(b); return [x + Math.sin(a) * c * rx, y + Math.sin(b) * ry, z + Math.cos(a) * c * rz]; }, n, Math.ceil(n * 0.6), color, { wrap: true, fixed: true, from: [x, y, z] });
  }

  // a straight tapered rod from a to b
  limb(a, b, r0, r1, color, seg) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg || 10, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    this.geo(g, m.x, m.y, m.z, color);
  }

  // work in a frame that sits at a point and is turned to face outwards: fn gets { box, slab, rod, at }
  frame(x, y, z, yaw, pitch, fn) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch || 0, yaw || 0, 0, 'YXZ'));
    const at = (dx, dy, dz) => { const v = new THREE.Vector3(dx, dy, dz).applyQuaternion(q); return [x + v.x, y + v.y, z + v.z]; };
    const put = name => (dx, dy, dz, w, h, d, color, tilt, r) => { const p = at(dx, dy, dz); this[name](p[0], p[1], p[2], w, h, d, color, pitch || 0, yaw || 0, tilt || 0, r); };
    fn({ box: put('box'), slab: put('slab'), rod: (a, b, rad, color, seg) => this.limb(at(...a), at(...b), rad, rad, color, seg || 7), at: at });
  }

  // the same, fixed to the torso at an angle and height
  on(angle, y, out, fn) {
    const r = ringAt(TORSO, y), pw = 2 / 2.25, s = Math.sin(angle), c = Math.cos(angle);
    const x = Math.sign(s) * Math.pow(Math.abs(s), pw) * (r[1] + out), z = r[3] + Math.sign(c) * Math.pow(Math.abs(c), pw) * (r[2] + out);
    this.frame(x, y, z, Math.atan2(s / r[1], c / r[2]), 0, fn);
  }

  geometry() {
    const g = new THREE.BufferGeometry(), uv = [], p = this.pos, n = this.nor;
    for (let i = 0; i < p.length; i += 9) {             // cloth weave runs along whichever way the surface faces
      const ax = Math.abs(n[i]), ay = Math.abs(n[i + 1]), az = Math.abs(n[i + 2]);
      for (let k = 0; k < 9; k += 3) uv.push((ax > ay && ax > az ? p[i + k + 2] + this.o[2] : p[i + k] + this.o[0]) * 16, (ay > ax && ay > az ? p[i + k + 2] + this.o[2] : p[i + k + 1] + this.o[1]) * 16);
    }
    [['position', p, 3], ['normal', n, 3], ['color', this.col, 3], ['uv', uv, 2], ['fab', this.fab, 1]].forEach(([name, data, size]) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, size)));
    return g;
  }

  mesh() { return new THREE.Mesh(this.geometry(), FABRIC.shared || (FABRIC.shared = FABRIC.material())); }

  join(part) {                       // add another sculpt (kept in its own place)
    for (let i = 0; i < part.pos.length; i += 3) for (let k = 0; k < 3; k++) this.pos.push(part.pos[i + k] + part.o[k] - this.o[k]);
    part.nor.forEach(v => this.nor.push(v));
    part.col.forEach(v => this.col.push(v));
    part.fab.forEach(v => this.fab.push(v));
  }
}

const shade = (color, k) => '#' + new THREE.Color(color).multiplyScalar(k).getHexString();

// ---------- clothes and gear ----------
// how far forward the front of the plate carrier is, x metres from the middle
const plateZ = (x, y) => 0.158 - 1.7 * x * x - Math.max(0, y - 1.3) * 0.12;
const backZ = (x, y) => -0.15 + 1.5 * x * x + Math.max(0, y - 1.34) * 0.2;

// one plate bag: front (side 1) or back (side -1)
function plateBag(s, side, color) {
  const face = side > 0 ? plateZ : backZ;
  const half = v => 0.148 - 0.043 * smooth(Math.max(0, Math.min(1, (v - 0.68) / 0.32)));           // narrows to the shoulders
  s.cloth = 1;
  s.skin((u, v) => {
    const y = mixed(1.098, 1.462, v), w = half(v), x = (u * 2 - 1) * w, edge = Math.min(1, Math.min(u, 1 - u) * 14, Math.min(v, 1 - v) * 16);
    const puff = 0.0035 * noise3(x * 22, y * 20, side * 3);
    return [x, y, face(x, y) - side * (1 - smooth(edge)) * 0.02 + puff, 0.78 + 0.22 * edge + puff * 20];
  }, 22, 22, color, { from: [0, 1.28, 0] });
  // its rolled edge runs back to your body
  const outline = [];
  for (let i = 0; i <= 10; i++) outline.push([half(i / 10), mixed(1.098, 1.462, i / 10)]);
  for (let i = 1; i <= 6; i++) outline.push([half(1) * (1 - i / 3), 1.462]);
  for (let i = 9; i >= 0; i--) outline.push([-half(i / 10), mixed(1.098, 1.462, i / 10)]);
  for (let i = 1; i <= 6; i++) outline.push([-half(0) * (1 - i / 3), 1.098]);
  s.skin((u, v) => { const p = outline[Math.round(u * (outline.length - 1))]; return [p[0] * (1 + 0.02 * Math.sin(v * 3.14)), p[1], face(p[0], p[1]) - side * (0.02 + v * 0.05), 0.72 - v * 0.25]; }, outline.length - 1, 2, color, { fixed: true, from: [0, 1.28, 0] });
  s.cloth = 0;
}

// a rifle magazine pouch: canvas body, elastic cord, and the magazine standing in it
function magPouch(p, color, w, h, full) {
  p.slab(0, 0, 0, w, h, 0.032, color);
  p.box(0, h * 0.28, 0.0175, w * 1.02, 0.014, 0.003, KIT.webbing);
  p.box(0, -h * 0.12, 0.0175, w * 1.02, 0.014, 0.003, KIT.webbing);
  p.box(0, h * 0.08, 0.018, 0.012, h * 0.62, 0.003, shade(color, 0.7));
  [-1, 1].forEach(k => p.box(k * w * 0.47, 0, 0.0165, 0.003, h * 0.94, 0.002, KIT.stitch));
  if (!full) return;
  p.slab(0, h * 0.5 + 0.018, -0.001, w * 0.82, 0.07, 0.022, KIT.mag, 0, 0.003);
  [-0.25, 0, 0.25].forEach(k => p.box(w * k, h * 0.5 + 0.014, 0.0105, 0.004, 0.056, 0.002, shade(KIT.mag, 0.7)));
  p.box(0, h * 0.5 + 0.054, -0.001, w * 0.7, 0.004, 0.018, '#55585c');
}

// small subdued flag, stitched on
function flagPatch(p, w, h, low) {
  p.box(0, 0, 0, w + 0.008, h + 0.008, 0.003, KIT.velcro);
  for (let i = 0; i < 13; i += low ? 2 : 1) p.box(0, h / 2 - (i + 0.5) * h / 13, 0.002, w, h / 13 * 0.98, 0.0016, i % 2 ? '#3f3f3a' : '#8b8a80');
  p.box(-w * 0.3, h * 0.23, 0.0032, w * 0.4, h * 0.54, 0.0016, '#26272a');
  if (!low) for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) p.box(-w * 0.3 + (c - 2.5) * w * 0.062, h * 0.23 + (r - 2) * h * 0.1, 0.0042, w * 0.022, h * 0.045, 0.0006, '#8b8a82');
}

// shirt, belt and plate carrier. look: { shirt, pants, vest, pouch, heavy, team }
function dressTorso(s, look) {
  const vest = look.vest, kit = look.pouch;
  s.cloth = 1;
  s.loft(TORSO.slice(1), look.shirt, { seed: 2.3, zones: [[1.05, 0.05, 1.1], [1.16, 0.06, 0.5], [1.46, 0.05, 0.35]], rows: 40, seg: 30, cap: true });
  // stand-up collar with its zip
  s.loft([[1.515, 0.082, 0.078, -0.012], [1.56, 0.07, 0.07, -0.01], [1.592, 0.068, 0.068, -0.008]], shade(look.shirt, 0.92), { grow: 0.006, seed: 5, zones: [[1.55, 0.05, 0.5]], fold: 0.005, rows: 6 });
  s.cloth = 0;
  s.on(0, 1.555, 0.006, p => { p.box(0, 0, 0, 0.004, 0.07, 0.003, KIT.webbing); p.box(0, 0.028, 0.002, 0.006, 0.012, 0.003, KIT.metal); });

  // trousers' waist, rigger's belt with its buckle, and what hangs off the back of it
  s.cloth = 1;
  s.loft([[0.835, 0.02, 0.06, 0], [0.85, 0.075, 0.088, 0], [0.885, 0.15, 0.108, 0], [0.925, 0.163, 0.114, 0], [0.985, 0.158, 0.109, 0]], look.pants, { grow: 0.006, seed: 7, zones: [[0.89, 0.05, 0.7]], rows: 12, seg: 30, cap: true });
  s.band(0.958, 1.006, 0.016, KIT.webbing, null, 30);
  s.cloth = 0;
  s.on(0, 0.982, 0.023, p => { p.slab(0, 0, 0, 0.07, 0.046, 0.012, KIT.plastic); p.slab(-0.02, 0, 0.005, 0.02, 0.03, 0.006, '#2b2d31'); p.slab(0.02, 0, 0.005, 0.02, 0.03, 0.006, '#2b2d31'); });
  [0.62, -0.62, 2.1, -2.1, 3.14].forEach(a => s.on(a, 0.982, 0.018, p => p.box(0, 0, 0.001, 0.016, 0.056, 0.006, shade(look.pants, 0.85))));
  s.cloth = 1;
  s.on(2.6, 0.965, 0.04, p => { p.slab(0, 0, 0, 0.1, 0.105, 0.05, kit); p.slab(0, 0.036, 0.004, 0.104, 0.04, 0.052, shade(kit, 0.85)); });
  s.on(-2.65, 0.965, 0.035, p => { p.slab(0, 0, 0, 0.08, 0.09, 0.042, kit); p.slab(0, 0.03, 0.004, 0.084, 0.034, 0.044, shade(kit, 0.85)); });

  // cummerbund, then the two plate bags
  s.band(1.098, 1.246, 0.016, vest, null, 30);
  plateBag(s, 1, vest);
  plateBag(s, -1, vest);
  for (let y = 1.11; y < 1.24; y += 0.037) [1.571, -1.571].forEach(a => s.band(y, y + 0.023, 0.018, KIT.webbing, [a - 0.62, a + 0.62], 7));
  // rows of webbing, stitched every few centimetres
  const rows = (face, side, y0, y1, half) => {
    for (let y = y0; y < y1; y += 0.0375) {
      s.skin((u, v) => { const x = (u * 2 - 1) * half, k = [[0, 0.001], [0.001, 0.0045], [0.0235, 0.0045], [0.0245, 0.001]][Math.round(v * 3)]; return [x, y + k[0], face(x, y) + side * k[1], v === 0 || v === 1 ? 0.5 : 1]; }, Math.round(8 * s.detail), 3, KIT.webbing, { fixed: true, from: [0, 1.28, 0] });
      if (s.detail > 0.8) for (let x = -half + 0.012; x < half; x += 0.037) s.box(x, y + 0.012, face(x, y) + side * 0.005, 0.0022, 0.024, 0.0018, KIT.stitch);
    }
  };
  rows(plateZ, 1, 1.268, 1.345, 0.138);
  rows(backZ, -1, 1.112, 1.43, 0.128);
  s.cloth = 0;

  // padded shoulder straps over the top, with buckles
  s.cloth = 1;
  [-1, 1].forEach(side => {
    const x = side * 0.088, path = [[x, 1.44, plateZ(x, 1.44) - 0.004], [x * 1.02, 1.49, 0.108], [x * 1.05, 1.532, 0.056], [x * 1.06, 1.545, -0.008], [x * 1.05, 1.532, -0.07], [x * 1.02, 1.49, -0.112], [x, 1.43, backZ(x, 1.43) + 0.004]];
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const sweep = (w, t, grow, color) => s.skin((u, v) => {
      const p = curve.getPointAt(v), d = curve.getTangentAt(v), out = new THREE.Vector3(0, d.z, -d.y).multiplyScalar(d.z < 0 ? -1 : 1).normalize();
      const c = [[-1, 0], [-0.9, 1], [0.9, 1], [1, 0], [0.9, -1], [-0.9, -1], [-1, 0]][Math.round(u * 6)];
      if (out.y < 0 && Math.abs(out.y) > Math.abs(out.z)) out.negate();
      return [p.x + c[0] * w / 2, p.y + out.y * (c[1] * t / 2 + grow), p.z + out.z * (c[1] * t / 2 + grow), c[1] > 0 ? 1 : 0.7];
    }, 6, Math.round(14 * s.detail), color, { fixed: true, wrap: true });
    sweep(0.062, 0.016, 0, vest);
    sweep(0.026, 0.006, 0.009, KIT.webbing);
    s.cloth = 0;
    s.slab(x, 1.448, plateZ(x, 1.448) + 0.006, 0.05, 0.026, 0.012, shade(KIT.plastic, 0.7), -0.25);
    s.cloth = 1;
  });
  // loop panel and flag high on the chest
  s.frame(0, 1.405, plateZ(0, 1.405) + 0.003, 0, -0.1, p => p.slab(0, 0, 0, 0.19, 0.082, 0.006, shade(vest, 0.8)));
  s.frame(0, 1.405, plateZ(0, 1.405) + 0.0075, 0, -0.1, p => flagPatch(p, 0.098, 0.054, s.detail < 0.8));
  // drag handle and admin panel on the back
  s.frame(0, 1.44, backZ(0, 1.44) - 0.01, Math.PI, 0, p => { p.slab(0, 0, 0, 0.1, 0.022, 0.014, KIT.webbing); });
  s.cloth = 0;

  // radio low on the back left with its antenna, and a push-to-talk on the chest strap
  s.frame(0.118, 1.24, backZ(0.118, 1.24) - 0.022, Math.PI - 0.3, 0, p => {
    p.slab(0, 0, 0, 0.062, 0.14, 0.038, KIT.plastic); p.box(0, -0.02, 0.0195, 0.05, 0.08, 0.002, kit);
    p.rod([0.016, 0.07, 0], [0.016, 0.3, -0.005], 0.0035, KIT.buckle); p.rod([-0.014, 0.07, 0], [-0.014, 0.09, 0], 0.007, KIT.buckle);
  });
  const talk = look.lefty ? -1 : 1;
  s.frame(0.092 * talk, 1.4, plateZ(0.092, 1.4) + 0.016, 0.3 * talk, -0.1, p => { p.slab(0, 0, 0, 0.034, 0.052, 0.018, KIT.plastic); p.slab(0, 0.004, 0.01, 0.02, 0.026, 0.005, '#33363b'); });
  s.tube([[0.092 * talk, 1.43, 0.15], [0.118 * talk, 1.5, 0.09], [0.09 * talk, 1.585, 0.02]], 0.0032, KIT.buckle, { seg: 5, rows: 8 });

  if (look.heavy) {                      // bought armor: side plates, throat and shoulder protection
    s.cloth = 1;
    [1.571, -1.571].forEach(a => s.on(a, 1.172, 0.03, p => { p.slab(0, 0, 0, 0.15, 0.15, 0.022, shade(vest, 0.94), 0, 0.01); [-0.04, 0, 0.04].forEach(dy => p.box(0, dy, 0.0125, 0.148, 0.02, 0.003, KIT.webbing)); }));
    s.loft([[1.47, 0.125, 0.1, 0.0], [1.52, 0.1, 0.092, -0.004], [1.56, 0.094, 0.09, -0.006]], vest, { grow: 0.012, arc: [-2.3, 2.3], rows: 5 });
    s.cloth = 0;
  }
}

// the cap of each shoulder on your own body, where the arms join
function shoulderCaps(s, look) {
  s.cloth = 1;
  [-1, 1].forEach(side => s.tube([[side * 0.13, 1.475, -0.006], [side * 0.18, 1.45, -0.006], [side * 0.205, 1.4, -0.006]], [0.055, 0.07, 0.066], look.shirt, { zones: [[0.06, 0.05, 0.5]], seed: 3 + side, seg: 14, rows: 8 }));
  s.cloth = 0;
}

// the front magazine row. Your own body carries grenades at its ends instead of the outer two
function frontPouches(s, look, count) {
  const n = count || 5;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.057;
    s.cloth = 0.6;
    s.frame(x, 1.178, plateZ(x, 1.178) + 0.017, Math.atan(3.4 * x) * 0.8, 0, p => magPouch(p, look.pouch, 0.05, 0.13, true));
    s.cloth = 0;
  }
}

// the medicine pouch: black, zipped, white cross. Built round its own middle, facing +z
function medPouch(s, x, y, z, yaw, pitch) {
  s.frame(x, y, z, yaw, pitch, p => {
    s.cloth = 1;
    p.slab(0, 0, 0, 0.088, 0.118, 0.046, '#2a2b2b', 0, 0.014);
    p.slab(0, 0.004, 0.022, 0.072, 0.096, 0.008, '#343535', 0, 0.006);
    p.box(0, -0.032, 0.0268, 0.07, 0.003, 0.001, KIT.stitch);
    s.cloth = 0;
    p.box(0, 0.014, 0.0275, 0.034, 0.011, 0.0015, '#e9e9e4');
    p.box(0, 0.014, 0.0277, 0.011, 0.034, 0.0015, '#e9e9e4');
    [-1, 1].forEach(k => p.box(k * 0.0445, 0, 0.006, 0.002, 0.1, 0.004, '#3a3b3d'));
    p.rod([0.03, 0.055, 0.02], [0.034, 0.03, 0.03], 0.0022, '#55585c', 5);
  });
}

// a hard drop-leg holster for a pistol whose barrel is `long`, `half` the width of the slide. Origin: where the trigger sits
function holsterShell(s, long, half, top, mirror) {
  const w = half + 0.006, rim = 0.03, bottom = -long - 0.012;
  // moulded shell, open at the top, following the slide
  s.skin((u, v) => {
    const a = u * Math.PI * 2, y = mixed(bottom, rim - 0.03 * (0.5 - 0.5 * Math.cos(a)), v), c = Math.cos(a), sn = Math.sin(a), k = 0.82 + 0.18 * Math.min(1, v * 2.2);
    return [Math.sign(sn) * Math.pow(Math.abs(sn), 0.45) * (w + 0.003 * v), y, top - 0.026 + Math.sign(c) * Math.pow(Math.abs(c), 0.45) * 0.036 * k, 0.9 + 0.25 * v * v];
  }, 22, 9, KIT.plastic, { wrap: true });
  s.slab(0, bottom + 0.004, top - 0.026, w * 1.5, 0.01, 0.05, KIT.plastic);
  [-1, 1].forEach(k => { s.slab(k * (w + 0.003), bottom * 0.45, top - 0.022, 0.004, long * 0.7, 0.034, shade(KIT.plastic, 1.2), 0, 0, 0, 0.0015); });
  s.limb([-w - 0.006, -0.02, top - 0.045], [w + 0.006, -0.02, top - 0.045], 0.006, 0.006, '#3a3d42', 8);     // retention screw
  s.slab((mirror || 1) * (-w - 0.004), rim - 0.008, top - 0.01, 0.006, 0.05, 0.018, '#26282c');                                   // thumb release hood
}

// drop-leg platform and straps behind the shell. inner = direction of the leg (+1 or -1 in x)
function holsterRig(s, inner, half, long) {
  s.cloth = 0;
  s.slab(inner * (half + 0.016), -0.05, 0, 0.008, 0.15, 0.085, KIT.plastic);
  s.cloth = 1;
  s.slab(inner * (half + 0.02), 0.085, 0, 0.006, 0.16, 0.04, KIT.webbing);            // up to the belt
  s.cloth = 0;
}

const THIGH = [[0.5, 0.071, 0.073, 0.002], [0.58, 0.077, 0.081, 0], [0.7, 0.085, 0.09, 0], [0.82, 0.094, 0.1, 0], [0.92, 0.098, 0.108, 0], [0.99, 0.083, 0.095, 0]];
const SHIN = [[0.118, 0.06, 0.068, 0.0], [0.17, 0.065, 0.072, -0.002], [0.28, 0.067, 0.073, -0.01], [0.38, 0.071, 0.078, -0.012], [0.47, 0.07, 0.074, -0.003], [0.55, 0.069, 0.072, 0.002]];

// thigh, shin and boot. side -1 / +1. Returned as two sculpts so the knee can bend.
function legParts(look, side, detail) {
  const x = side * 0.095, P = look.pants;
  const thigh = new Sculpt([x, 0.95, 0], detail), shin = new Sculpt([x, 0.51, 0], detail);
  thigh.cloth = shin.cloth = 1;
  thigh.loft(THIGH, P, { x: x, seed: 11 + side, zones: [[0.94, 0.05, 1], [0.82, 0.05, 0.4], [0.54, 0.06, 1.2]], fold: 0.0105, seg: 24, rows: 34, cap: true });
  // cargo pocket with its flap and button
  [0.7].forEach(y => {
    const r = ringAt(THIGH, y);
    thigh.slab(x + side * (r[1] - 0.001), y, 0.008, 0.03, 0.165, 0.118, shade(P, 0.96), 0, 0, side * 0.05, 0.009);
    thigh.slab(x + side * (r[1] + 0.006), y + 0.07, 0.008, 0.028, 0.05, 0.126, shade(P, 0.86), 0, 0, side * 0.05, 0.006);
    thigh.box(x + side * (r[1] + 0.0145), y - 0.02, 0.008, 0.002, 0.11, 0.003, shade(P, 0.6));
    thigh.cloth = 0;
    thigh.limb([x + side * (r[1] + 0.02), y + 0.055, 0.008], [x + side * (r[1] + 0.023), y + 0.055, 0.008], 0.006, 0.006, '#23231f', 8);
    thigh.cloth = 1;
  });
  shin.loft(SHIN, P, { x: x, seed: 17 + side, zones: [[0.15, 0.07, 1.5], [0.26, 0.05, 0.6], [0.45, 0.05, 1.1]], fold: 0.0105, seg: 24, rows: 34, cap: true });

  // knee pad: moulded shell on a fabric pad, two straps
  shin.band(0.545, 0.568, 0.005, KIT.webbing, null, 16, SHIN.concat([[0.6, 0.069, 0.072, 0.002]]), x);
  shin.band(0.415, 0.438, 0.005, KIT.webbing, null, 16, SHIN, x);
  const pad = (grow, w, h, bulge, color, cloth) => {
    shin.cloth = cloth;
    shin.skin((u, v) => {
      const a = (u * 2 - 1) * w, t = v * 2 - 1, y = 0.492 + t * h, r = ringAt(SHIN, Math.min(0.55, y));
      const edge = Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 4)) * Math.max(0, 1 - Math.pow(Math.abs(t), 4)), g = grow * Math.min(1, edge * 5) + bulge * edge;
      return [x + Math.sin(a) * (r[1] + g), y, r[3] + Math.cos(a) * (r[2] + g), 0.75 + 0.35 * edge];
    }, 14, 12, color, { from: [x, 0.49, 0] });
  };
  pad(0.007, 1.05, 0.082, 0.006, KIT.webbing, 1);
  pad(0.01, 0.72, 0.066, 0.016, KIT.plastic, 0);
  shin.slab(x, 0.5, 0.0985, 0.044, 0.05, 0.012, '#3a3d42', 0, 0, 0, 0.005);
  [-0.032, 0.032].forEach(dx => shin.slab(x + dx, 0.472, 0.09, 0.008, 0.066, 0.01, '#1d1e21', 0, 0, dx * 9));

  // boot: one skin from heel to toe, a lugged sole, toe cap and laces
  shin.cloth = 0.7;
  const SIDE = [[-0.085, 0.002, 0.03], [-0.081, 0.027, 0.05], [-0.07, 0.036, 0.09], [-0.02, 0.038, 0.105], [0.03, 0.04, 0.092], [0.08, 0.045, 0.066], [0.13, 0.046, 0.054], [0.165, 0.037, 0.042], [0.179, 0.022, 0.03], [0.185, 0.002, 0.008]];
  const along = z => { let i = 0; while (i < SIDE.length - 2 && z > SIDE[i + 1][0]) i++; const a = SIDE[i], b = SIDE[i + 1], t = smooth((z - a[0]) / (b[0] - a[0])); return [mixed(a[1], b[1], t), mixed(a[2], b[2], t)]; };
  shin.skin((u, v) => {
    const z = mixed(-0.085, 0.185, v), [w, h] = along(z), a = u * Math.PI, c = Math.cos(a), sn = Math.sin(a);
    return [x + Math.sign(c) * Math.pow(Math.abs(c), 0.7) * w, 0.024 + Math.pow(Math.max(0, sn), 0.75) * h, z, z > 0.12 ? 0.8 : 1 + 0.12 * noise3(u * 7, v * 9, side)];
  }, 14, 26, KIT.boot, { from: [x, 0.03, 0.04] });
  shin.loft([[0.07, 0.044, 0.058, -0.022], [0.12, 0.046, 0.056, -0.016], [0.2, 0.052, 0.058, -0.006], [0.225, 0.055, 0.06, -0.004]], KIT.boot, { x: x, seed: 23, zones: [[0.13, 0.03, 0.9]], fold: 0.004, seg: 16, rows: 10 });
  shin.cloth = 0;
  shin.skin((u, v) => { const a = u * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), y = v < 0.5 ? 0 : 0.027, g = v < 0.5 ? 0 : 0.002; const z = 0.05 + c * 0.139, w = along(Math.max(-0.085, Math.min(0.185, z)))[0]; return [x + Math.sign(sn) * (w + 0.005 + g) * Math.pow(Math.abs(sn), 0.35), y, z + g * c, v < 0.5 ? 0.8 : 1.2]; }, 26, 1, KIT.sole, { fixed: true, wrap: true });
  shin.skin((u, v) => { const a = u * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), z = 0.05 + c * 0.14, w = along(Math.max(-0.085, Math.min(0.185, z)))[0]; return [x + Math.sign(sn) * (w + 0.006) * Math.pow(Math.abs(sn), 0.35) * v, 0.027, mixed(0.05, z, v)]; }, 26, 1, KIT.sole, { fixed: true, from: [x, -1, 0.05] });
  if (shin.detail > 0.8) for (let i = 0; i < 9; i++) [-1, 1].forEach(k => shin.box(x + k * 0.043, 0.007, -0.065 + i * 0.027, 0.014, 0.014, 0.013, '#0b0a0a'));
  for (let i = 0; i < 6; i++) {
    const t = i / 5, y = 0.098 + t * 0.075, z = 0.07 - t * 0.025;
    shin.limb([x - 0.024, y, z], [x + 0.024, y + 0.008, z], 0.0026, 0.0026, '#0c0c0c', 5);
    shin.limb([x + 0.024, y, z], [x - 0.024, y + 0.008, z], 0.0026, 0.0026, '#0c0c0c', 5);
  }
  return { thigh: thigh, shin: shin };
}

// gloved hand: palm, four curled fingers, thumb and a hard knuckle guard. dir = where the knuckles point, back = back of the hand
function gloveHand(s, at, dir, back, side, curl) {
  const f = new THREE.Vector3(...dir).normalize(), b = new THREE.Vector3(...back), w = new THREE.Vector3().crossVectors(f, b).normalize();
  b.crossVectors(w, f).normalize();
  const P = (x, y, z) => [0, 1, 2].map(i => at[i] + w.getComponent(i) * x + b.getComponent(i) * y + f.getComponent(i) * z);
  s.cloth = 0.7;
  s.tube([P(0, 0, -0.05), P(0, 0.001, -0.01), P(0, 0, 0.03), P(0, -0.004, 0.047)], [0.031, 0.041, 0.044, 0.036], KIT.glove, { flat: 0.52, up: b.toArray(), seg: 12, rows: 7 });
  [-0.031, -0.0105, 0.0105, 0.031].forEach((x, i) => {
    const l = [0.9, 1, 0.97, 0.8][i], c = curl === undefined ? 1 : curl;
    s.tube([P(x, 0.002, 0.036), P(x, 0.001 - 0.008 * c, 0.036 + 0.034 * l), P(x * 0.96, -0.012 - 0.022 * c, 0.036 + (0.052 - 0.012 * c) * l), P(x * 0.92, -0.02 - 0.034 * c, 0.036 + (0.066 - 0.05 * c) * l)], [0.0115, 0.0108, 0.0102, 0.009], KIT.glove, { seg: 7, rows: 7, up: w.toArray() });
  });
  s.tube([P(side * 0.034, -0.004, -0.012), P(side * 0.052, -0.012, 0.014), P(side * 0.05, -0.024, 0.04)], [0.0145, 0.0125, 0.0105], KIT.glove, { seg: 7, rows: 6, up: b.toArray() });
  s.cloth = 0;
  const g = P(0, 0.021, 0.03), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(w.clone().negate(), b, f)), e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  s.slab(g[0], g[1], g[2], 0.084, 0.012, 0.026, '#3b3e43', e.x, e.y, e.z, 0.005);
  [-0.031, -0.0105, 0.0105, 0.031].forEach(x => { const k = P(x, 0.029, 0.032); s.ball(k[0], k[1], k[2], 0.0088, 0.0062, 0.0105, '#4a4e54', 6); });
}

// a whole arm along shoulder, elbow, wrist, then the hand
function arm(s, look, side, shoulder, elbow, wrist, dir, back, curl, lower) {
  // lower: a second sculpt for the forearm and hand, when the arm has to come apart at the elbow
  const upper = s, fore = lower || s;
  const mid = (a, b, t) => [0, 1, 2].map(i => mixed(a[i], b[i], t));
  s.cloth = 1;
  const start = [side * 0.1, 1.452, -0.008];
  if (lower) {
    fore.cloth = 1;
    upper.tube([start, shoulder, mid(shoulder, elbow, 0.5), elbow], [0.05, 0.063, 0.057, 0.049], look.shirt, { zones: [[0.2, 0.05, 0.5]], fold: 0.009, seed: 29 + side, seg: 14, rows: 18, tight: 0.35 });
    fore.tube([elbow, mid(elbow, wrist, 0.5), mid(elbow, wrist, 0.96)], [0.05, 0.047, 0.036], look.shirt, { zones: [[0.16, 0.07, 1]], fold: 0.009, seed: 31 + side, seg: 14, rows: 18, tight: 0.35 });
  } else s.tube([start, shoulder, mid(shoulder, elbow, 0.5), elbow, mid(elbow, wrist, 0.5), mid(elbow, wrist, 0.96)], [0.05, 0.063, 0.057, 0.049, 0.047, 0.036], look.shirt, { zones: [[0.1, 0.05, 0.5], [0.36, 0.07, 1.4], [0.58, 0.07, 1]], fold: 0.009, seed: 29 + side, seg: 18, rows: 40, tight: 0.35 });
  // loop patch and team patch on the upper arm
  const u = new THREE.Vector3(...elbow).sub(new THREE.Vector3(...shoulder)).normalize(), tilt = Math.atan2(u.x, -u.y);
  const c = mid(shoulder, elbow, 0.3), d = mid(shoulder, elbow, 0.62);
  s.slab(c[0] + side * 0.061, c[1], c[2], 0.014, 0.075, 0.075, KIT.velcro, 0, 0, tilt);
  s.slab(c[0] + side * 0.0685, c[1] + 0.004, c[2], 0.006, 0.045, 0.058, look.team, 0, 0, tilt, 0.002);
  s.slab(d[0] + side * 0.054, d[1], d[2], 0.012, 0.06, 0.066, KIT.velcro, 0, 0, tilt);
  // cuff strap
  const w = mid(elbow, wrist, 0.93), v = mid(elbow, wrist, 1.02);
  fore.tube([w, v], 0.037, KIT.webbing, { seg: 12, rows: 2 });
  s.cloth = 0;
  if (!look.noHands) gloveHand(fore, [0, 1, 2].map(i => wrist[i] + dir[i] * 0.055), dir, back, side, curl);
}

// head: balaclava, ballistic glasses, high-cut helmet with rails, mount and headset
function head(s, look) {
  const cloth = '#2b2b2e';
  s.cloth = 1;
  s.loft([[1.5, 0.09, 0.088, -0.006], [1.54, 0.078, 0.078, -0.003], [1.59, 0.071, 0.075, 0.002], [1.64, 0.07, 0.078, 0.006]], '#323235', { seed: 31, zones: [[1.56, 0.06, 1.6]], fold: 0.007, rows: 14, seg: 22 });
  s.skin((u, v) => {                                     // face and skull under the cloth
    const a = u * Math.PI * 2, e = (v - 0.5) * Math.PI, c = Math.cos(e), sn = Math.sin(e), front = Math.max(0, Math.cos(a));
    const jaw = sn < 0 ? 1 + sn * 0.3 : 1, bump = (w, h, el) => Math.exp(-Math.pow(a > Math.PI ? a - Math.PI * 2 : a, 2) / w - Math.pow(e - el, 2) / h);
    const out = 0.021 * bump(0.035, 0.05, -0.17) + 0.006 * bump(0.5, 0.02, 0.17) + 0.005 * bump(0.12, 0.03, -0.62) - 0.008 * (bump(0.03, 0.02, 0.02) > 0.3 ? 0 : Math.exp(-Math.pow(Math.abs(a > Math.PI ? a - Math.PI * 2 : a) - 0.4, 2) / 0.03 - Math.pow(e - 0.03, 2) / 0.02));
    return [Math.sin(a) * c * 0.081 * jaw, 1.69 + sn * 0.118, 0.004 + Math.cos(a) * c * 0.099 * (sn < 0 ? 1 + sn * 0.1 : 1) + out * 1, 0.95 + 0.12 * noise3(u * 12, v * 9, 3) + front * 0.05];
  }, 26, 20, cloth, { wrap: true, from: [0, 1.69, 0] });
  s.cloth = 0;
  // wrap-around glasses
  s.skin((u, v) => { const a = (u * 2 - 1) * 1.08, n = Math.exp(-a * a / 0.012) * (1 - v) * 0.02, r = 1 - 0.1 * Math.abs(v - 0.5); return [Math.sin(a) * 0.088 * r, 1.688 + n + v * 0.042 * (1 - 0.35 * a * a * 0.6), 0.016 + Math.cos(a) * 0.1 * r]; }, 18, 4, KIT.lens, { from: [0, 1.7, 0] });
  s.skin((u, v) => { const a = (u * 2 - 1) * 1.12; return [Math.sin(a) * 0.09, 1.7285 - 0.009 * a * a + v * 0.007, 0.017 + Math.cos(a) * 0.101]; }, 18, 1, '#26282b', { from: [0, 1.7, 0] });

  if (look.noHelmet) return;
  // helmet shell, cut high over the ears
  const H = [0.107, 0.126, 0.124], cy = 1.716, cz = -0.006;
  const rim = a => { const c = Math.cos(a); return 1.776 - 0.022 * Math.pow(Math.max(0, c), 1.3) - 0.066 * Math.pow(Math.max(0, -c), 0.9); };
  const shell = (a, t, g) => { const low = Math.asin((rim(a) - cy) / H[1]), e = mixed(low, Math.PI / 2, t), c = Math.cos(e); return [Math.sin(a) * c * (H[0] + g), cy + Math.sin(e) * (H[1] + g), cz + Math.cos(a) * c * (H[2] + g)]; };
  s.cloth = 0.55;
  s.skin((u, v) => { const p = shell(u * Math.PI * 2, v, 0.002 * Math.max(0, Math.cos(u * Math.PI * 12)) * Math.sin(v * Math.PI)); p.push(0.9 + 0.1 * noise3(u * 20, v * 8, 1)); return p; }, 30, 12, look.helmet, { wrap: true, from: [0, 1.74, 0] });
  s.cloth = 0;
  s.skin((u, v) => { const a = u * Math.PI * 2, p = shell(a, 0, [0.0, 0.004, 0.004, -0.014][Math.round(v * 3)]); p[1] += [-0.003, -0.004, 0.006, 0.004][Math.round(v * 3)]; return p; }, 30, 3, '#101112', { fixed: true, wrap: true, from: [0, 1.72, 0] });
  if (look.bump) return;                 // a plain shell: no mount, rails or headset
  const stick = (a, t, out, fn) => { const p = shell(a, t, out), q = shell(a, t, out + 0.1); s.frame(p[0], p[1], p[2], Math.atan2(q[0] - p[0], q[2] - p[2]), -Math.asin(Math.max(-1, Math.min(1, (q[1] - p[1]) / 0.1))), fn); };
  stick(0, 0.3, 0.004, p => { p.slab(0, 0, 0, 0.05, 0.052, 0.012, KIT.plastic); p.slab(0, 0.004, 0.011, 0.03, 0.034, 0.016, '#2a2c30'); p.slab(0, -0.018, 0.014, 0.038, 0.012, 0.014, '#33363a'); p.rod([-0.018, 0.018, 0.012], [0.018, 0.018, 0.012], 0.004, '#3d4045'); });
  [-1, 1].forEach(k => {                                    // side rails with a light and bungees
    for (let i = 0; i < 5; i++) stick(k * (0.95 + i * 0.28), 0.1, 0.004, p => p.slab(0, 0, 0, 0.037, 0.024, 0.01, '#202225'));
    stick(k * 0.72, 0.2, 0.01, p => p.slab(0, 0, 0, 0.02, 0.02, 0.03, KIT.plastic));
    s.cloth = 1;
    stick(k * 1.5, 0.55, 0.003, p => p.slab(0, 0, 0, 0.1, 0.05, 0.005, KIT.velcro));
    s.cloth = 0;
  });
  s.cloth = 1;
  stick(0, 0.72, 0.003, p => p.slab(0, 0, 0, 0.06, 0.05, 0.005, KIT.velcro));
  stick(Math.PI, 0.55, 0.003, p => p.slab(0, 0, 0, 0.085, 0.05, 0.006, KIT.velcro));
  stick(Math.PI, 0.56, 0.007, p => p.box(0, 0, 0, 0.06, 0.018, 0.002, look.team));                 // team tab, back and top
  stick(0, 0.73, 0.007, p => p.box(0, 0, 0, 0.044, 0.016, 0.002, look.team));
  s.cloth = 0;
  stick(Math.PI, 0.2, 0.01, p => p.slab(0, 0, 0, 0.07, 0.04, 0.024, KIT.plastic));
  // headset cups on rail arms, boom mic, chin strap
  [-1, 1].forEach(k => {
    s.skin((u, v) => { const a = u * Math.PI * 2, r = [0, 0.75, 0.97, 1, 1, 0.9][Math.round(v * 5)], h = [0.026, 0.025, 0.018, 0.008, -0.012, -0.016][Math.round(v * 5)], c = Math.cos(a), n = Math.sin(a); return [k * (0.1 + h), 1.676 + Math.sign(n) * Math.pow(Math.abs(n), 0.75) * 0.041 * r, -0.006 + Math.sign(c) * Math.pow(Math.abs(c), 0.75) * 0.032 * r, v > 0.7 ? 0.35 : v < 0.25 ? 1.1 : 1]; }, 16, 5, KIT.cup, { fixed: true, wrap: true, from: [0, 1.676, 0] });
    s.slab(k * 0.1275, 1.676, -0.006, 0.004, 0.05, 0.02, shade(KIT.cup, 0.7), 0, 0, 0, 0.0015);
    s.tube([[k * 0.116, 1.712, -0.008], [k * 0.121, 1.74, -0.012], [k * 0.113, 1.775, -0.012]], 0.004, KIT.plastic, { seg: 5, rows: 5 });
    s.cloth = 1;
    s.tube([[k * 0.1, 1.77, 0.03], [k * 0.088, 1.7, 0.045], [k * 0.062, 1.61, 0.06], [0, 1.577, 0.083]], 0.0045, KIT.webbing, { seg: 5, rows: 9 });
    s.cloth = 0;
  });
  s.tube([[0.112, 1.655, 0.018], [0.096, 1.632, 0.075], [0.05, 1.63, 0.112]], 0.003, KIT.buckle, { seg: 5, rows: 7 });
  s.ball(0.046, 1.63, 0.113, 0.012, 0.0085, 0.0085, KIT.velcro, 7);
}

// the rifle a bot is holding is part of the same mesh, so a whole armed soldier is one draw call
function botRifle(s, sniper) {
  const dark = '#2b2d31', body = sniper ? '#55593f' : '#383a3e', x = -0.08;
  s.slab(x, 1.272, -0.005, 0.036, 0.085, 0.14, body, 0.1, 0, 0, 0.008);           // stock
  s.slab(x, 1.27, -0.083, 0.038, 0.12, 0.018, dark);
  s.slab(x, 1.296, 0.13, 0.042, 0.062, 0.2, sniper ? body : dark);                   // receiver
  s.slab(x, 1.215, 0.105, 0.03, 0.095, 0.042, body, 0.32);                           // grip
  s.slab(x, sniper ? 1.245 : 1.21, 0.185, 0.026, sniper ? 0.06 : 0.13, 0.055, KIT.mag, sniper ? 0 : -0.16);
  s.slab(x, 1.3, 0.33, 0.044, 0.05, 0.22, body, 0, 0, 0, 0.008);                     // forend
  if (!sniper) for (let i = 0; i < 7; i++) s.box(x, 1.329, 0.245 + i * 0.028, 0.024, 0.006, 0.012, dark);
  s.limb([x, 1.305, 0.43], [x, 1.305, sniper ? 0.86 : 0.6], 0.0105, 0.009, dark, 9);
  s.limb([x, 1.305, sniper ? 0.84 : 0.58], [x, 1.305, sniper ? 0.91 : 0.65], 0.014, 0.014, dark, 9);
  if (sniper) {
    s.limb([x, 1.376, 0.06], [x, 1.376, 0.3], 0.0155, 0.0155, '#101113', 12);
    s.limb([x, 1.376, 0.29], [x, 1.376, 0.36], 0.017, 0.026, '#101113', 12);
    s.limb([x, 1.376, 0.02], [x, 1.376, 0.07], 0.021, 0.018, '#101113', 12);
    [0.12, 0.25].forEach(z => s.slab(x, 1.342, z, 0.026, 0.05, 0.02, dark));
  } else {
    s.slab(x, 1.352, 0.13, 0.034, 0.046, 0.06, '#101113');                           // red dot sight
    s.slab(x, 1.342, 0.33, 0.01, 0.03, 0.012, dark);
  }
  s.cloth = 1;
  s.tube([[x - 0.02, 1.29, -0.04], [-0.19, 1.36, 0.1], [-0.13, 1.3, 0.27], [x - 0.02, 1.29, 0.4]], 0.004, KIT.webbing, { seg: 5, rows: 10 });   // sling
  s.cloth = 0;
}

// a holstered pistol for bots (yours is the real gun model)
function botPistol(s, x, y, z) {
  s.slab(x, y + 0.02, z + 0.004, 0.026, 0.05, 0.034, '#141517');
  s.slab(x, y + 0.05, z - 0.03, 0.026, 0.036, 0.1, '#1b1c1e', -0.35);
}

// a complete soldier as one mesh. pose 'stand' = at ease with empty hands
function soldierLook(team, heavy, teamColor) {
  const blue = team === 'blue', red = team === 'red';
  return {
    shirt: red ? '#523a35' : blue ? '#343d48' : '#38383a', pants: red ? '#5b5344' : blue ? '#4b4f51' : '#55554a',
    vest: red ? '#4a4136' : blue ? '#3d4246' : '#413f36', pouch: red ? '#54493c' : blue ? '#454b50' : '#4a483d',
    helmet: red ? '#4b4038' : blue ? '#3a424b' : '#3b3b39', heavy: heavy, team: teamColor
  };
}

// the drop-leg rig on the right thigh and the magazines on the left hip
function legRig(s) {
  const shell = new Sculpt(null, s.detail);
  holsterShell(shell, 0.14, 0.014, 0.03);
  holsterRig(shell, 1, 0.014, 0.14);
  shell.o = [-0.222, 0.88, 0];
  s.join(shell);
  s.cloth = 1;
  [0.76, 0.83].forEach(y => s.band(y, y + 0.026, 0.007, KIT.webbing, null, 16, THIGH, -0.095));
  s.cloth = 0;
}
function hipMags(s, look) {
  s.cloth = 0.6;
  [-1, 0, 1].forEach(k => s.frame(0.2 + 0.012 * -Math.abs(k), 0.97, 0.035 - k * 0.048, Math.PI / 2 - k * 0.12, 0, p => magPouch(p, look.pouch, 0.044, 0.11, true)));
  s.cloth = 0;
}

// the same soldier in the pieces a falling body needs, each built where it sits on the standing model
function soldierParts(n, team, heavy, teamColor) {
  const look = soldierLook(team, heavy, teamColor), sniper = n % 2 === 0;
  const make = () => new Sculpt(null, 0.5);
  const s = {};
  ['torso', 'head', 'upperR', 'foreR', 'upperL', 'foreL', 'rifle'].forEach(k => { s[k] = make(); });
  dressTorso(s.torso, look);
  frontPouches(s.torso, look);
  medPouch(s.torso, -0.118, 1.372, plateZ(-0.118, 1.372) + 0.028, -0.32, -0.1);
  hipMags(s.torso, look);
  head(s.head, look);
  arm(s.upperR, look, -1, [-0.208, 1.425, 0], [-0.265, 1.165, 0.015], [-0.115, 1.185, 0.085], [0.75, 0.2, 0.6], [-0.5, -0.3, 0.75], 1, s.foreR);
  arm(s.upperL, look, 1, [0.205, 1.425, 0.005], [0.225, 1.17, 0.13], [0.0, 1.235, 0.315], [-0.75, 0.25, 0.55], [0.3, -0.9, 0.1], 1, s.foreL);
  botRifle(s.rifle, sniper);
  const out = {};
  Object.keys(s).forEach(k => { out[k] = s[k].geometry(); });
  // join() puts each leg piece back where it sits on the standing model
  [['R', -1], ['L', 1]].forEach(([k, side]) => {
    const leg = legParts(look, side, 0.5);
    ['thigh', 'shin'].forEach(part => {
      const whole = make();
      whole.join(leg[part]);
      if (part === 'thigh' && side === -1) { botPistol(whole, -0.222, 0.88, 0); legRig(whole); }
      out[part + k] = whole.geometry();
    });
  });
  return out;
}

function makeSoldier(n, team, heavy, teamColor, pose) {
  const look = soldierLook(team, heavy, teamColor);
  const key = [team, !!heavy, n % 2, teamColor, pose].join();
  if (!makeSoldier.cache) makeSoldier.cache = {};
  let geometry = makeSoldier.cache[key];
  if (!geometry) {
    const s = new Sculpt(null, pose ? 1 : 0.5), sniper = n % 2 === 0;
    dressTorso(s, look);
    frontPouches(s, look);
    head(s, look);
    medPouch(s, -0.118, 1.372, plateZ(-0.118, 1.372) + 0.028, -0.32, -0.1);
    if (pose) {
      arm(s, look, -1, [-0.212, 1.43, -0.008], [-0.285, 1.175, -0.03], [-0.318, 0.94, 0.035], [-0.12, -0.96, 0.25], [-0.93, 0.05, 0.3], 0.55);
      arm(s, look, 1, [0.212, 1.43, -0.008], [0.285, 1.175, -0.03], [0.318, 0.94, 0.035], [0.12, -0.96, 0.25], [0.93, 0.05, 0.3], 0.55);
    } else {
      arm(s, look, -1, [-0.208, 1.425, 0], [-0.265, 1.165, 0.015], [-0.115, 1.185, 0.085], [0.75, 0.2, 0.6], [-0.5, -0.3, 0.75], 1);
      arm(s, look, 1, [0.205, 1.425, 0.005], [0.225, 1.17, 0.13], [0.0, 1.235, 0.315], [-0.75, 0.25, 0.55], [0.3, -0.9, 0.1], 1);
      botRifle(s, sniper);
      botPistol(s, -0.222, 0.88, 0.0);
    }
    // holster on the right thigh, magazines on the left hip
    legRig(s);
    hipMags(s, look);
    [-1, 1].forEach(side => { const leg = legParts(look, side, s.detail); s.join(leg.thigh); s.join(leg.shin); });
    geometry = makeSoldier.cache[key] = s.geometry();
  }
  const mesh = new THREE.Mesh(geometry, FABRIC.shared || (FABRIC.shared = FABRIC.material()));
  mesh.userData.soldier = [n, team, !!heavy, teamColor];
  if (pose) CHARS.when('soldier', () => { mesh.geometry = CHARS.standing(true); mesh.material = CHARS.material('soldier'); });
  return mesh;
}

// ---------- your own arms and hands ----------
// a hand with jointed fingers pointing forward (-z), back of the hand up. side 1 = right, -1 = left
function buildHand(side) {
  const group = new THREE.Group(), material = FABRIC.material(), sleeve = FABRIC.material();
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
  const size = i => i === 3 ? 0.85 : i === 0 || i === 2 ? 0.97 : 1.05;
  const fingers = [0, 1, 2, 3].map(i => { const a = joint(group, side * (-0.03 + i * 0.02), 0, -0.04); return [a, joint(a, 0, 0, -0.042 * size(i))]; });   // 0 = index finger
  const thumb = joint(group, -side * 0.044, -0.004, 0.012);
  thumb.rotation.y = side * 0.6;
  let worn = [];
  const wear = (parent, draw) => {
    const s = new Sculpt();
    draw(s);
    const mesh = new THREE.Mesh(s.geometry(), material);
    parent.add(mesh);
    worn.push(mesh);
  };
  const setLook = (tone, glove, fingerless) => {
    worn.forEach(m => { m.parent.remove(m); m.geometry.dispose(); });
    worn = [];
    const gloved = !!glove, main = glove || tone, bare = !gloved || fingerless, tip = bare ? tone : glove;
    const dark = shade(main, gloved ? 0.72 : 0.9), cloth = gloved ? 0.8 : 0.12, hard = '#3f4247';
    const nail = new THREE.Color(tone).lerp(new THREE.Color('#e8b8a6'), 0.5);
    wear(group, s => {
      s.cloth = cloth;
      // palm: broad across the knuckles, fuller at the heel of the thumb
      s.tube([[0, -0.004, 0.06], [0, -0.003, 0.03], [0, 0, -0.005], [0, 0.0005, -0.034], [0, -0.001, -0.046]], [0.027, 0.036, 0.0405, 0.0405, 0.036], main, { flat: 0.44, up: [0, 1, 0], seg: 14, rows: 9 });
      s.ball(-side * 0.026, -0.008, 0.018, 0.017, 0.013, 0.03, main, 9);
      s.ball(side * 0.024, -0.008, 0.02, 0.014, 0.011, 0.03, main, 9);
      if (!gloved) [-0.03, -0.01, 0.01, 0.03].forEach(x => s.ball(x, 0.011, -0.037, 0.0095, 0.0065, 0.011, tone, 8));
      s.cloth = 0.12;
      s.tube([[0, -0.006, 0.05], [0, -0.009, 0.09], [0, -0.011, 0.16]], [0.0265, 0.0275, 0.031], tone, { flat: 0.84, up: [0, 1, 0], seg: 14, rows: 4 });      // wrist
      if (!gloved) return;
      s.cloth = 0.8;
      s.tube([[0, -0.005, 0.045], [0, -0.006, 0.062], [0, -0.0085, 0.112]], [0.0315, 0.0325, 0.0335], dark, { flat: 0.8, up: [0, 1, 0], seg: 16, rows: 4 });      // cuff
      s.cloth = 0;
      s.slab(side * 0.008, 0.021, 0.064, 0.034, 0.006, 0.022, hard, 0, 0, 0, 0.002);                                // cuff tab
      s.slab(0, 0.0175, -0.033, 0.08, 0.009, 0.021, hard, -0.1, 0, 0, 0.0035);                                     // knuckle guard
      [-0.03, -0.01, 0.01, 0.03].forEach(x => s.ball(x, 0.0215, -0.0345, 0.0082, 0.0048, 0.0098, shade(hard, 1.25), 8));
      [-0.022, 0, 0.022].forEach(x => s.slab(x, 0.0175, 0.0, 0.013, 0.003, 0.03, dark, 0, 0, 0, 0.0012));            // vents on the back
    });
    fingers.forEach(([a, b], i) => {
      const k = size(i);
      wear(a, s => {
        s.cloth = cloth;
        s.tube([[0, 0, 0.008], [0, 0, -0.016 * k], [0, 0, -0.045 * k]], [0.0103, 0.0098, 0.0094], main, { seg: 10, rows: 5, up: [0, 1, 0] });
        if (gloved) { s.cloth = 0; s.slab(0, 0.0092, -0.021 * k, 0.0125, 0.004, 0.019, hard, 0, 0, 0, 0.0014); }
      });
      wear(b, s => {
        s.cloth = bare ? 0.12 : cloth;
        s.tube([[0, 0, 0.005], [0, 0, -0.014 * k], [0, -0.0008, -0.028 * k], [0, -0.0016, -0.0365 * k]], [0.0094, 0.009, 0.0085, 0.0045], tip, { seg: 10, rows: 7, up: [0, 1, 0] });
        s.cloth = 0;
        if (bare) s.slab(0, 0.0074, -0.0285 * k, 0.0092, 0.002, 0.0115, '#' + nail.getHexString(), 0.1, 0, 0, 0.0008);
      });
    });
    wear(thumb, s => {
      s.cloth = cloth;
      s.tube([[0, 0, 0.012], [0, 0, -0.016], [0, 0, -0.036]], [0.0135, 0.0125, 0.0112], main, { seg: 10, rows: 5, up: [0, 1, 0] });
      s.cloth = bare ? 0.12 : cloth;
      s.tube([[0, 0, -0.032], [0, 0, -0.05], [0, -0.0005, -0.062]], [0.0113, 0.0108, 0.0055], tip, { seg: 10, rows: 6, up: [0, 1, 0] });
      s.cloth = 0;
      if (bare) s.slab(0, 0.0092, -0.053, 0.0115, 0.002, 0.013, '#' + nail.getHexString(), 0.1, 0, 0, 0.0008);
    });
  };
  setLook('#b9825a', '#2d2e31', false);
  // the jointed hand model takes over from these simple shapes as soon as it has loaded
  let real = null, look = ['#b9825a', '#2d2e31', false], out = 0.6, up = 0;
  const bent = [0, 0, 0, 0];
  HANDMESH.load().then(data => {
    worn.forEach(m => { m.parent.remove(m); m.geometry.dispose(); });
    worn = [];
    real = HANDMESH.make(data, side);
    group.add(real.mesh);
    real.look(...look);
    bent.forEach((a, i) => real.curl(i, a));
    real.thumb(up);
    real.lean(out);
  }).catch(error => console.warn('hand model not loaded:', error.message));
  return {
    group: group, sleeve: sleeve, side: side,
    setLook: (tone, glove, fingerless) => { look = [tone, glove, fingerless]; if (real) real.look(tone, glove, fingerless); else setLook(tone, glove, fingerless); },
    data: () => (real ? { head: real.head, side: side } : null),
    joints: (i, a) => { if (real) real.joints(i, a); },
    curl: (i, amount) => {
      bent[i] = amount;
      if (real) return real.curl(i, amount);
      fingers[i][0].rotation.x = -amount;
      fingers[i][1].rotation.x = -amount * 1.1;
    },
    thumb: amount => { up = amount; if (real) real.thumb(amount); else thumb.rotation.x = -amount; },
    lean: amount => { out = amount; if (real) real.lean(amount); else thumb.rotation.y = side * amount; }   // 0 = flat along the gun, 0.6 = relaxed
  };
}

// one piece of sleeve, 1 m long along y, scaled to fit between your joints
function sleevePiece(material, fore, seed) {
  const s = new Sculpt(), L = 0.29;
  s.cloth = 1;
  s.tube([[0, -L / 2, 0], [0, -L / 6, 0], [0, L / 6, 0], [0, L / 2, 0]], fore ? [0.049, 0.05, 0.044, 0.035] : [0.066, 0.06, 0.054, 0.05], '#ffffff',
    { zones: fore ? [[0.02, 0.06, 1.2], [0.26, 0.05, 1.1]] : [[0.27, 0.07, 1.3], [0.04, 0.05, 0.5]], fold: 0.008, seed: seed, seg: 16, rows: 20 });
  if (fore) s.tube([[0, L * 0.38, 0], [0, L * 0.47, 0]], [0.0405, 0.039], '#9a9a9a', { seg: 14, rows: 2 });
  const g = s.geometry();
  g.scale(1, 1 / L, 1);
  return new THREE.Mesh(g, material);
}

// ---------- your own body ----------
const NECK = 1.55;

// one magazine (or whatever the gun model calls "magazine")
function magazineOf(game, i) {
  if (SPECIAL.is(i)) return SPECIAL.ammo(i);
  const model = game.models[i] && game.models[i].getObject3D('mesh');
  const node = model && model.getObjectByName('magazine');
  if (!node) return null;
  const copy = node.clone(true);
  copy.children.slice().forEach(c => { if (c.name === 'rounds' || c.name === 'count' || (c.geometry && c.geometry.type === 'PlaneGeometry')) copy.remove(c); });
  copy.position.set(0, 0, 0);
  copy.rotation.set(0, 0, 0);
  copy.scale.set(1, 1, 1);
  copy.visible = true;
  const box = new THREE.Box3().setFromObject(copy), centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  copy.position.sub(centre);
  const turned = new THREE.Group();
  turned.add(copy);
  turned.rotation.y = Math.PI / 2;        // model forward (+x) to gun forward (-z)
  const holder = new THREE.Group();
  holder.add(turned);
  holder.userData.size = [size.z, size.y, size.x];
  return holder;
}

const STIMS = 3, STIM_HEAL = 20;
const SLOT_X = [-0.052, 0, 0.052], SLOT_Y = 1.325;    // the three injector loops on your chest rig

const FPBODY = {
  // your own hands, gloves and all, on the mannequin
  dummyHands: function (game) {
    const sv = game.save;
    [-1, 1].forEach(side => {
      const hand = buildHand(side);
      hand.setLook(TONES[sv.tone], GLOVES[sv.glove].color, sv.fingerless);
      hand.group.position.set(side * 0.325, 0.9, 0.045);
      hand.group.rotation.set(-1.4, 0, -side * 1.4);
      game.dummy.add(hand.group);
    });
  },
  setup: function (game) {
    const me = {
      root: new THREE.Group(), torso: new THREE.Group(), legs: [], yaw: 0, phase: 0, walk: 0,
      mags: new THREE.Group(), med: new THREE.Group(), last: null, heavy: null, glove: null, gun: -1, stims: [], chest: [], filled: [false, false, false]
    };
    game.body = me;
    me.root.add(me.torso, me.mags, me.med);
    game.el.object3D.add(me.root);
    me.back = new THREE.Group();                 // filled in by holsters.js
    me.hip = new THREE.Group();
    me.torso.add(me.mags, me.med, me.back, me.hip);

    const med = new Sculpt();
    medPouch(med, 0, 0, 0, 0, 0);
    med.cloth = 1;
    med.slab(0, 0.062, -0.004, 0.084, 0.02, 0.03, KIT.webbing, 0, 0, 0, 0.004);       // loops the injectors stand in
    me.med.add(med.mesh());
    ['#d94c3d', '#3d86d9', '#3fae62'].forEach((color, k) => {
      const stim = FPBODY.syringe(color);
      stim.position.set(-0.026 + k * 0.026, 0.07, -0.004);
      me.med.add(stim);
      me.stims.push(stim);
    });

    // three loops across the chest of your rig, each holding one injector upright
    SLOT_X.forEach((x, k) => {
      const slot = new THREE.Group(), s = new Sculpt();
      s.cloth = 1;
      s.slab(0, -0.012, -0.012, 0.04, 0.07, 0.008, KIT.webbing, 0, 0, 0, 0.003);
      [-0.034, 0.008].forEach(y => s.slab(0, y, 0.001, 0.034, 0.012, 0.024, '#2c2b26', 0, 0, 0, 0.003));
      const stim = FPBODY.syringe(['#d94c3d', '#3d86d9', '#3fae62'][k]);
      slot.add(s.mesh(), stim);
      me.torso.add(slot);
      me.chest.push({ group: slot, stim: stim });
    });
    FPBODY.restock(game);

    // a wristwatch on your dominant wrist, and the cloth round each elbow
    const watch = new Sculpt();
    watch.slab(0, -0.01, 0.122, 0.068, 0.048, 0.02, KIT.buckle);
    watch.slab(0, 0.019, 0.122, 0.036, 0.01, 0.036, '#3a3b40');
    watch.box(0, 0.025, 0.122, 0.026, 0.002, 0.026, '#8fd0b0');
    me.watch = watch.mesh();
    me.pads = [0, 1].map(k => {
      const pad = new Sculpt();
      pad.cloth = 1;
      pad.ball(0, 0, 0, 0.052, 0.052, 0.052, '#ffffff', 14);
      const mesh = new THREE.Mesh(pad.geometry(), game.arms[k].hand.sleeve);
      game.el.object3D.add(mesh);
      return mesh;
    });
  },

  syringe: function (color) {
    const s = new Sculpt();
    s.limb([0, -0.05, 0], [0, 0.035, 0], 0.0095, 0.0095, '#dfe3e6', 9);
    s.limb([0, -0.02, 0], [0, 0.015, 0], 0.0102, 0.0102, color, 9);
    s.limb([0, 0.035, 0], [0, 0.056, 0], 0.012, 0.012, color, 9);
    s.limb([0, -0.05, 0], [0, -0.062, 0], 0.005, 0.002, KIT.metal, 6);
    return s.mesh();
  },

  // a new round: your chest rig is filled the way you last left it, the rest is in the med kit
  restock: function (game) {
    const me = game.body;
    if (!me || !me.chest.length) return;
    C4.reset(game);
    FPBODY.cancel(game);
    const count = game.save.chestStims === undefined ? 2 : game.save.chestStims;
    me.filled = [0, 1, 2].map(k => k < count);
  },
  inKit: game => STIMS - FPBODY.spent(game) - game.body.filled.filter(Boolean).length - (game.body.held && game.body.from < 0 ? 1 : 0),
  // remember how you like it
  keep: function (game) {
    game.save.chestStims = game.body.filled.filter(Boolean).length;
    game.store();
  },

  // rebuilds the clothes when you buy armor or change gloves
  dress: function (game) {
    const me = game.body, team = TEAM_SHIRT.blue;
    const look = { shirt: SLEEVES[game.save.sleeve], pants: '#55554a', vest: '#413f36', pouch: '#4a483d', heavy: game.save.armor, team: team, lefty: game.save.lefty };
    const clear = g => g.children.slice().forEach(c => { if (c.userData.cloth) { g.remove(c); if (!c.userData.shared) c.geometry.dispose(); } });
    clear(me.torso);
    me.legs.forEach(l => me.root.remove(l.hip));
    me.legs = [];

    const soldier = CHARS.ready('soldier');
    if (!soldier && !me.waiting) { me.waiting = true; CHARS.when('soldier', () => FPBODY.dress(game)); }
    const top = new Sculpt([0, NECK, 0], 0.85);
    if (!soldier) { dressTorso(top, look); frontPouches(top, look, 3); shoulderCaps(top, look); }
    gearPack(top, GEAR.worn(game.save, 'pack'));
    const mesh = top.mesh();
    mesh.userData.cloth = true;
    me.torso.add(mesh);
    if (soldier) {
      const body = new THREE.Mesh(CHARS.torso(), CHARS.material('soldier'));
      body.userData.cloth = body.userData.shared = true;
      me.torso.add(body);
    }
    const vest = GEARMODELS.vests[GEAR.worn(game.save, 'vest')];
    if (vest) {
      const armor = GEARMODELS.mesh(game, vest[0]);
      armor.position.set(0, vest[1] - NECK, -0.01);
      armor.userData.cloth = armor.userData.shared = true;
      me.torso.add(armor);
    }

    [-1, 1].forEach(side => {
      const parts = legParts(look, side, 0.85);
      const hip = new THREE.Group(), knee = new THREE.Group();
      const mine = soldier && CHARS.leg(side), piece = name => mine ? new THREE.Mesh(mine[name], CHARS.material('soldier')) : parts[name].mesh();
      hip.add(piece('thigh'), knee);
      knee.position.y = -0.44;
      knee.add(piece('shin'));
      hip.position.x = side * 0.095;
      me.root.add(hip);
      me.legs.push({ hip: hip, knee: knee, side: side });
    });
    me.chest.forEach((c, k) => c.group.position.set(SLOT_X[k], SLOT_Y - NECK, plateZ(SLOT_X[k], SLOT_Y) + (game.save.armor ? 0.062 : 0.05)));
    me.heavy = game.save.armor;
    me.vest = GEAR.worn(game.save, 'vest');
    me.pack = GEAR.worn(game.save, 'pack');
    me.sleeve = game.save.sleeve;
  },

  // what the pouches on your hip should hold: spares for your rifle and for your sidearm
  carrying: function (game) {
    const mags = i => i === null ? '' : (game.save.mods[i] || {}).mag || '';
    const l = game.loadout;
    return [l.primary, mags(l.primary), l.sidearm].join();
  },

  // three rifle magazines on your free-hand hip and two pistol magazines beside your buckle
  magazines: function (game) {
    const me = game.body, want = FPBODY.carrying(game), l = game.loadout;
    const first = {};
    for (const slot of ['primary', 'sidearm']) {
      if (l[slot] !== null && !(first[slot] = magazineOf(game, l[slot]))) return;      // model not loaded yet; tick tries again
    }
    while (me.mags.children.length) me.mags.remove(me.mags.children[0]);
    me.spares = [];
    const s = new Sculpt(), canvas = '#4a483d', m = game.save.lefty ? -1 : 1;
    const row = (slot, count, place) => {
      if (!first[slot]) return;
      const i = l[slot], ext = magPart(game, i), stretch = ext ? ext.stretch : 1;
      const [w, h0, d] = first[slot].userData.size, h = h0 * stretch, deep = Math.min(h * 0.62, 0.12);
      for (let k = 0; k < count; k++) {
        const mesh = k ? magazineOf(game, i) : first[slot], [x, z, yaw] = place(k, w, d);
        mesh.scale.y = stretch;
        mesh.position.set(x, 0.055 - h / 2, z);
        mesh.rotation.y = yaw;
        me.mags.add(mesh);
        ROUNDS.show(ROUNDS.add(mesh.children[0].children[0], i), RIFLES[i].mag, RIFLES[i].mag, stretch);
        me.spares.push({ mesh: mesh, gun: i, first: k === 0 });
        s.cloth = 0.8;
        s.frame(x, 0.055 - h + deep / 2 - 0.006, z, yaw, 0, p => {
          const W = w + 0.012, D = d + 0.014;
          p.slab(0, 0, 0, W, deep, D, canvas);
          p.slab(0, deep / 2 - 0.005, 0, W + 0.006, 0.014, D + 0.006, KIT.webbing, 0, 0.003);
          [-0.2, 0.15].forEach(t => { p.box(m * W / 2, deep * t, 0, 0.003, 0.016, D * 0.96, KIT.webbing); });
          p.box(m * (W / 2 + 0.001), 0, 0, 0.003, deep * 0.9, 0.012, shade(canvas, 0.7));
          p.box(0, 0, D / 2 + 0.001, W * 0.5, deep * 0.9, 0.002, KIT.webbing);
        });
        s.cloth = 0;
      }
    };
    row('primary', 3, (k, w, d) => [m * (0.012 - Math.abs(k - 1) * 0.008), (1 - k) * (d + 0.02) - 0.03, -m * (1 - k) * 0.1]);
    row('sidearm', 2, (k, w, d) => [m * (-0.062 - k * 0.046), 0.108 + k * 0.012, m * (0.95 - k * 0.2)]);
    me.mags.add(s.mesh());
    me.gun = want;
  },

  // lying down (prone, or flat on the button): your belt and vest lie behind and under you
  lying: game => game.el.camera.getWorldPosition(new THREE.Vector3()).y - game.floorY < 0.85,

  // where a pouch can be reached, and how generous the reach is. Lying down the pouches come up beside your chest
  // and the reach doubles, so mags and stims are still under your hands without twisting behind you
  pouchAt: function (game, p) {
    const at = p.clone();
    if (FPBODY.lying(game)) at.lerp(game.el.camera.getWorldPosition(new THREE.Vector3()), 0.6);
    at.y = Math.max(at.y, game.floorY + (FPBODY.lying(game) ? 0.12 : 0.15));
    return at;
  },
  pouchScale: game => FPBODY.lying(game) ? 2.3 : 1,

  near: function (game, group, distance, hand) {
    const at = FPBODY.pouchAt(game, group.getWorldPosition(new THREE.Vector3()));
    return NADE.handAt(game, hand || 'off').distanceTo(at) < distance * FPBODY.pouchScale(game);
  },

  // Stims: grip one from your chest rig or med kit, hold its tip to a thigh or your other arm, pull that hand's
  // trigger. Three a round, 20 health each. Let go over an empty chest loop to store it there; let go anywhere
  // else and it goes back where it came from, so it can never be left behind.
  grabStim: function (game, hand, slot) {
    const me = game.body;
    if (me.held) return false;
    const from = slot === undefined ? -1 : slot;
    if (from < 0 ? FPBODY.inKit(game) <= 0 : !me.filled[from]) return false;
    me.from = from;
    if (from >= 0) me.filled[from] = false;
    me.held = FPBODY.syringe(['#d94c3d', '#3d86d9', '#3fae62'][from < 0 ? 0 : from]);
    // a plunger that you can watch go in
    const plunger = FPBODY.plunger();
    me.held.add(plunger);
    me.plunger = plunger;
    me.held.rotation.x = -1.2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0035, 8, 20), new THREE.MeshBasicMaterial({ color: '#57e08a', toneMapped: false, fog: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.05;
    ring.visible = false;
    me.held.add(ring);
    me.ring = ring;
    me.heldBy = hand;
    me.inject = null;
    me.ready = false;
    me.held.position.set(0, -0.026, -0.03).applyEuler(new THREE.Euler(hand === 'main' ? -0.4 : -0.7, 0, 0));
    NADE.hands(game)[hand].object3D.add(me.held);
    SFX.touch(game, 450);
    NADE.buzz(game, hand, 0.35, 40);
    return true;
  },

  plunger: function () {
    const s = new Sculpt();
    s.limb([0, 0.056, 0], [0, 0.078, 0], 0.0035, 0.0035, KIT.metal, 6);
    s.limb([0, 0.078, 0], [0, 0.083, 0], 0.011, 0.011, '#e4e6e8', 10);
    return s.mesh();
  },

  spent: game => (game.inArena ? game.stimsUsed || 0 : 0),

  cancel: function (game, used) {
    const me = game.body;
    if (!me || !me.held) return;
    if (!used && me.from >= 0) me.filled[me.from] = true;
    me.held.parent.remove(me.held);
    me.held = null;
    me.inject = null;
  },

  release: function (game, by) {
    const me = game.body;
    if (!me || !me.held || (by && me.heldBy !== by)) return false;
    // over an empty loop on your chest? then it stays there
    const at = me.held.getWorldPosition(new THREE.Vector3());
    let best = -1, near = 0.11;
    me.chest.forEach((c, k) => {
      const d = c.group.getWorldPosition(new THREE.Vector3()).distanceTo(at);
      if (!me.filled[k] && d < near) { near = d; best = k; }
    });
    const kit = me.med.getWorldPosition(new THREE.Vector3()).distanceTo(at) < 0.16;
    if (me.inject === null && (best >= 0 || kit)) {
      FPBODY.cancel(game, true);               // leaves its old place empty
      if (best >= 0) me.filled[best] = true;
      FPBODY.keep(game);
      SFX.touch(game, best >= 0 ? 600 : 400);
      NADE.buzz(game, by || me.heldBy, 0.5, 45);
    } else FPBODY.cancel(game);
    return true;
  },

  // how far the needle is from somewhere it can go: the front of either thigh, or the other arm
  reach: function (game) {
    const me = game.body;
    me.held.updateWorldMatrix(true, false);
    const tip = me.held.localToWorld(new THREE.Vector3(0, -0.062, 0));
    const near = (a, b) => new THREE.Line3(a, b).closestPointToPoint(tip, true, new THREE.Vector3()).distanceTo(tip);
    let best = Infinity;
    me.legs.forEach(leg => {
      leg.hip.updateWorldMatrix(true, false);
      best = Math.min(best, near(leg.hip.localToWorld(new THREE.Vector3(0, -0.17, 0.05)), leg.hip.localToWorld(new THREE.Vector3(0, -0.4, 0.05))) - 0.05);
    });
    // the forearm that belongs to your other hand
    const other = NADE.hands(game)[NADE.other(me.heldBy)].object3D;
    const owns = a => { let o = a.hand.group; while (o && o !== other) o = o.parent; return !!o; };
    const arm = (game.arms.find(owns) || game.arms[0]).fore;
    const at = arm.getWorldPosition(new THREE.Vector3());
    const along = new THREE.Vector3(0, arm.scale.y / 2, 0).applyQuaternion(arm.getWorldQuaternion(new THREE.Quaternion()));
    return Math.min(best, near(at.clone().add(along), at.clone().sub(along)));
  },

  // the trigger of the hand holding a stim; it does nothing else while it is there
  trigger: function (game, hand) {
    const me = game.body;
    if (!me || !me.held || me.heldBy !== hand) return false;
    if (me.inject !== null) return true;
    if (!me.ready || (game.inArena && game.me.hp >= 100)) {       // not in place, or nothing to heal
      SFX.touch(game, 220);
      NADE.buzz(game, hand, 0.2, 60);
      return true;
    }
    me.inject = 0;
    NADE.buzz(game, hand, 0.8, 70);
    SFX.init();
    if (game.save.sound && SFX.ctx) {
      const hiss = SFX.render('stim', 0.8, (t, n, f) => n() * 0.35 * Math.min(1, t * 40) * Math.exp(-t * 3.5) + Math.sin(6.28 * 160 * t) * 0.5 * Math.exp(-t * 60));
      SFX.play(game, hiss, 0.6, 1);
    }
    return true;
  },

  stimTick: function (game, dt) {
    const me = game.body;
    if (!me.held) return;
    const d = FPBODY.reach(game);
    const ready = d < 0.11;
    if (ready && !me.ready) NADE.buzz(game, me.heldBy, 0.25, 30);
    me.ready = ready;
    me.ring.visible = ready || me.inject !== null;
    if (me.inject === null) return;
    if (d > 0.2) {                       // pulled away too soon: nothing used, try again
      me.inject = null;
      me.plunger.position.y = 0;
      SFX.touch(game, 220);
      return;
    }
    me.inject += dt;
    me.plunger.position.y = -0.021 * Math.min(1, me.inject / 0.8);
    me.ring.scale.setScalar(1 + 0.9 * Math.min(1, me.inject / 0.8));
    if (me.inject < 0.85) return;
    NADE.buzz(game, me.heldBy, 0.6, 180);
    if (game.inArena) {
      game.stimsUsed = (game.stimsUsed || 0) + 1;
      game.medUsed = game.stimsUsed >= STIMS;
      game.me.hp = Math.min(100, game.me.hp + STIM_HEAL);
      game.wrist();
    }
    // two rising notes: it worked
    if (game.save.sound && SFX.ctx) SFX.play(game, SFX.render('healed', 0.45, t => Math.sin(6.28 * (t < 0.14 ? 620 : 930) * t) * 0.35 * Math.min(1, t * 60) * Math.exp(-(t < 0.14 ? t : t - 0.14) * 9)), 0.5, 1);
    FPBODY.cancel(game, game.inArena);          // practice ones go back where they were

  },

  tick: function (game, time, delta) {
    const me = game.body;
    if (!me || !game.el.camera) return;
    if (me.vest !== GEAR.worn(game.save, 'vest') || me.heavy !== game.save.armor || me.sleeve !== game.save.sleeve || me.pack !== GEAR.worn(game.save, 'pack')) FPBODY.dress(game);
    if (me.gun !== FPBODY.carrying(game)) FPBODY.magazines(game);
    if (!me.legs.length) return;
    const dt = Math.min(delta, 50) / 1000;
    const cam = game.el.camera;
    const eye = cam.getWorldPosition(new THREE.Vector3());
    const q = cam.getWorldQuaternion(new THREE.Quaternion());
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    // when you look far up or down, the top of your head tells which way you face
    const flat = look.clone().addScaledVector(up, -look.y).setY(0);
    if (flat.lengthSq() < 0.001) return;
    const heading = Math.atan2(flat.x, flat.z);
    let turn = Math.atan2(Math.sin(heading - me.yaw), Math.cos(heading - me.yaw));
    // the body lags behind small head turns, so your pouches stay where you expect them
    const slack = 0.5;
    if (Math.abs(turn) > slack) me.yaw += turn - Math.sign(turn) * slack;
    else me.yaw += turn * Math.min(1, dt * 1.5);

    const fwd = new THREE.Vector3(Math.sin(me.yaw), 0, Math.cos(me.yaw));
    const neck = new THREE.Vector3(0, -0.11, 0.09).applyQuaternion(q).add(eye);   // headset to neck pivot
    // the further you look down, the more the chest tucks back so your legs stay in sight
    const spine = neck.clone().addScaledVector(fwd, -0.035 - 0.075 * Math.max(0, -look.y));
    const floor = game.floorY;
    const height = Math.max(0.55, neck.y - floor - 0.02);
    const prone = neck.y - floor < 0.6;        // lying down, for real or with the button

    me.root.position.set(spine.x, floor, spine.z);
    me.root.rotation.y = me.yaw;
    me.torso.position.y = height;
    const breath = Math.sin(time / 640);
    me.torso.scale.set(1 + breath * 0.004, 1, 1 + breath * 0.012);
    me.torso.rotation.y = Math.max(-0.25, Math.min(0.25, turn * 0.35));
    me.torso.rotation.x = prone ? 1.35 : 0;
    me.torso.position.z = prone ? -0.18 : 0;
    if (prone) me.torso.position.y = Math.max(0.2, neck.y - floor - 0.08);

    // legs: bend the knees when you crouch, swing them when you move
    const moved = me.last ? Math.hypot(spine.x - me.last.x, spine.z - me.last.z) : 0;
    me.last = spine.clone();
    const speed = moved < 1 ? moved / Math.max(dt, 0.001) : 0;
    me.walk += (Math.min(1, speed / 1.5) - me.walk) * Math.min(1, dt * 8);
    me.phase += moved < 1 ? moved * 4.2 : 0;
    const hipHeight = Math.max(0.25, height - (NECK - 0.95));
    const bend = Math.acos(Math.min(1, hipHeight / 0.95));
    me.legs.forEach(leg => {
      const swing = Math.sin(me.phase + (leg.side > 0 ? Math.PI : 0)) * me.walk * 0.45;
      leg.hip.position.y = Math.min(0.95, hipHeight);
      leg.hip.position.z = -0.075;         // set back, so the legs stay quiet in your view
      leg.hip.scale.set(0.9, 1, 0.9);
      leg.hip.rotation.x = -bend - swing;
      leg.knee.rotation.x = bend * 2 + Math.max(0, swing) * 1.2;
      if (prone) {                                  // stretched out behind you
        leg.hip.position.set(leg.side * 0.11, 0.13, -0.8);
        leg.hip.rotation.x = 1.52;
        leg.knee.rotation.x = 0.05;
      } else leg.hip.position.x = leg.side * 0.095;
    });

    // three spares on your hip; one is missing while you hold it
    if (me.spares) me.spares.forEach(s => { s.mesh.visible = !(s.first && game.holding && game.holding.gun === s.gun); });
    const kit = FPBODY.inKit(game);
    me.stims.forEach((s, k) => { s.visible = k >= STIMS - kit; });
    me.chest.forEach((c, k) => { c.stim.visible = me.filled[k]; });
    FPBODY.stimTick(game, dt);
    const shown = !game.menuOpen;
    me.root.visible = shown;
    me.pads.forEach((pad, k) => {
      const arm = game.arms[k];
      pad.position.copy(arm.fore.position).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(arm.fore.quaternion), -arm.fore.scale.y / 2);
    });
  },

  // hidden while the scope picture is drawn
  show: function (game, visible) {
    if (game.body) { game.body.root.visible = visible; game.body.pads.forEach(p => { p.visible = visible; }); }
  }
};
