// Soldiers (bots and mannequins) and your own first-person body.
// Each body part is lofted from elliptical rings, so armor built from the same rings
// (a little bigger) wraps tightly with no gaps. Colours are per vertex: very few draw calls.

const KIT = {
  webbing: '#3f3a2a', buckle: '#17181a', stitch: '#b6ad8e', velcro: '#2b2a22',
  metal: '#8d9398', boot: '#332a20', sole: '#151311', glove: '#1e1f21', lens: '#0d1216'
};

// rings: [y, half width, half depth, z offset]
const TORSO = [[0.90, 0.150, 0.105, 0], [0.98, 0.158, 0.108, 0], [1.05, 0.142, 0.096, 0.004], [1.14, 0.146, 0.104, 0.008],
  [1.26, 0.166, 0.122, 0.012], [1.36, 0.182, 0.120, 0.006], [1.45, 0.186, 0.100, -0.004], [1.52, 0.130, 0.078, -0.012], [1.56, 0.062, 0.058, -0.01]];

function ringAt(rings, y) {
  let i = 0;
  while (i < rings.length - 2 && y > rings[i + 1][0]) i++;
  const a = rings[i], b = rings[i + 1], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  return [y, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

class Sculpt {
  constructor(origin) {
    this.pos = [];
    this.col = [];
    this.o = origin || [0, 0, 0];
  }

  tri(a, b, c, color, shade) {
    const k = new THREE.Color(color);
    [a, b, c].forEach(p => {
      this.pos.push(p[0] - this.o[0], p[1] - this.o[1], p[2] - this.o[2]);
      const s = shade || 1;
      this.col.push(k.r * s, k.g * s, k.b * s);
    });
  }

  // a skin over elliptical rings; arc = [from, to] in radians, 0 = front (+z), PI/2 = +x
  loft(rings, color, opts) {
    const o = opts || {}, seg = o.seg || 14, from = o.arc ? o.arc[0] : 0, to = o.arc ? o.arc[1] : Math.PI * 2;
    const grow = o.grow || 0, cx = o.x || 0;
    const point = (r, a) => [cx + Math.sin(a) * (r[1] + grow), r[0], (r[3] || 0) + Math.cos(a) * (r[2] + grow)];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a0 = from + (to - from) * j / seg, a1 = from + (to - from) * (j + 1) / seg;
        const p = point(rings[i], a0), q = point(rings[i], a1), r = point(rings[i + 1], a1), s = point(rings[i + 1], a0);
        const shade = o.folds ? 1 + 0.09 * Math.sin(rings[i][0] * 97 + a0 * 3) : 1;   // fabric creases
        this.tri(p, q, r, color, shade);
        this.tri(p, r, s, color, shade);
      }
    }
    if (o.cap) [rings[0], rings[rings.length - 1]].forEach((ring, end) => {
      const mid = [cx, ring[0], ring[3] || 0];
      for (let j = 0; j < seg; j++) {
        const a0 = from + (to - from) * j / seg, a1 = from + (to - from) * (j + 1) / seg;
        if (end) this.tri(mid, point(ring, a0), point(ring, a1), color);
        else this.tri(mid, point(ring, a1), point(ring, a0), color);
      }
    });
  }

  // a band of torso between two heights, slightly proud of the cloth
  band(y0, y1, grow, color, arc, seg) {
    const rings = [ringAt(TORSO, y0)];
    TORSO.forEach(r => { if (r[0] > y0 && r[0] < y1) rings.push(r); });
    rings.push(ringAt(TORSO, y1));
    this.loft(rings, color, { arc: arc, grow: grow, seg: seg || (arc ? 8 : 16) });
    const edge = new THREE.Color(color).multiplyScalar(0.7);
    [y0, y1 - 0.006].forEach(y => this.loft([ringAt(TORSO, y), ringAt(TORSO, y + 0.006)], edge, { arc: arc, grow: grow + 0.002, seg: seg || (arc ? 8 : 16) }));
  }

  geo(geometry, x, y, z, color, rx, ry, rz) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const v = k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
      this.tri(v(0), v(1), v(2), color);
    }
  }

  box(x, y, z, w, h, d, color, rx, ry, rz) { this.geo(new THREE.BoxGeometry(w, h, d), x, y, z, color, rx, ry, rz); }

  ball(x, y, z, rx, ry, rz, color, seg) {
    const g = new THREE.SphereGeometry(1, seg || 10, Math.max(5, (seg || 10) - 3));
    g.scale(rx, ry, rz);
    this.geo(g, x, y, z, color);
  }

  // a tapered limb from point a to point b
  limb(a, b, r0, r1, color, seg) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg || 10, 3);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    this.geo(g, m.x, m.y, m.z, color);
  }

  // a flat strap following a list of points
  strap(points, width, color) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const p = [a[0] - width / 2, a[1], a[2]], q = [a[0] + width / 2, a[1], a[2]];
      const r = [b[0] + width / 2, b[1], b[2]], s = [b[0] - width / 2, b[1], b[2]];
      this.tri(p, q, r, color);
      this.tri(p, r, s, color);
    }
  }

  // something fixed to the torso at a height and angle, already turned to face outwards
  on(angle, y, out, fn) {
    const r = ringAt(TORSO, y);
    const x = Math.sin(angle) * (r[1] + out), z = r[3] + Math.cos(angle) * (r[2] + out);
    const yaw = Math.atan2(Math.sin(angle) / (r[1] + out), Math.cos(angle) / (r[2] + out));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    fn({
      box: (dx, dy, dz, w, h, d, color) => { const p = at(dx, dy, dz); this.box(p[0], p[1], p[2], w, h, d, color, 0, yaw); },
      rod: (a, b, rad, color) => this.limb(at(...a), at(...b), rad, rad, color, 7),
      at: at
    });
  }

  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, LOOK.camo(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
}

const shade = (color, k) => '#' + new THREE.Color(color).multiplyScalar(k).getHexString();

// a pouch sitting flat on the vest: body, flap, webbing loops, buckle
function pouch(s, angle, y, w, h, d, color, extra) {
  s.on(angle, y, d / 2 + 0.018, p => {
    p.box(0, 0, 0, w, h, d, color);
    p.box(0, h / 2 - 0.012, 0.003, w + 0.004, 0.028, d + 0.006, shade(color, 0.82));
    p.box(0, h / 2 - 0.028, d / 2 + 0.008, 0.016, 0.018, 0.006, KIT.buckle);
    p.box(0, -h * 0.22, d / 2 + 0.002, w * 0.9, 0.012, 0.003, shade(color, 0.72));
    [-w * 0.32, w * 0.32].forEach(x => p.box(x, -h / 2 + 0.006, d / 2 + 0.001, 0.003, 0.012, 0.002, KIT.stitch));
    if (extra) extra(p, w, h, d);
  });
}

// everything worn on the upper body. look: { shirt, pants, vest, pouch, heavy, team, name }
function dressTorso(s, look) {
  const vest = look.vest, kit = look.pouch;
  s.loft(TORSO, look.shirt, { folds: true, cap: true, seg: 18 });
  // belt, buckle and belt pouches
  s.band(0.965, 1.015, 0.012, KIT.webbing);
  s.on(0, 0.99, 0.016, p => { p.box(0, 0, 0, 0.062, 0.042, 0.012, KIT.metal); p.box(0, 0, 0.007, 0.036, 0.022, 0.004, KIT.buckle); });
  [2.35, 3.14, -2.35].forEach(a => pouch(s, a, 0.955, 0.075, 0.08, 0.042, kit));
  s.on(-1.95, 0.96, 0.03, p => { p.rod([0, 0.05, 0], [0, -0.08, 0], 0.017, '#22252a'); p.rod([0, 0.05, 0], [0, 0.066, 0], 0.021, KIT.metal); });   // flashlight
  s.on(1.9, 0.975, 0.02, p => { p.rod([-0.012, -0.01, 0], [-0.012, -0.055, 0], 0.004, KIT.metal); p.rod([0.012, -0.01, 0], [0.012, -0.055, 0], 0.004, KIT.metal); p.rod([-0.012, -0.055, 0], [0.012, -0.055, 0], 0.004, KIT.metal); });  // carabiner

  // plate carrier (or a light chest rig when unarmored)
  const front = [-0.95, 0.95], back = [Math.PI - 0.95, Math.PI + 0.95];
  s.band(1.075, 1.215, 0.016, vest);                                   // cummerbund, right round
  if (look.heavy) {
    s.band(1.205, 1.44, 0.03, vest, front);                           // front and rear plates
    s.band(1.205, 1.44, 0.03, vest, back);
    s.band(1.44, 1.475, 0.024, shade(vest, 0.85), [-0.7, 0.7]);       // top edge of the plate
    [1.571, -1.571].forEach(a => s.band(1.085, 1.2, 0.028, shade(vest, 0.9), [a - 0.4, a + 0.4]));   // side armor
  } else {
    s.band(1.205, 1.32, 0.018, vest, front);
  }
  const out = look.heavy ? 0.034 : 0.022, top = look.heavy ? 1.39 : 1.29;
  // MOLLE rows
  for (let y = 1.095; y < top; y += 0.036) {
    const o = y < 1.2 ? 0.019 : out;
    s.loft([ringAt(TORSO, y), ringAt(TORSO, y + 0.017)], KIT.webbing, { arc: front, grow: o, seg: 10 });
    s.loft([ringAt(TORSO, y), ringAt(TORSO, y + 0.017)], KIT.webbing, { arc: back, grow: o, seg: 10 });
    [-0.6, -0.3, 0, 0.3, 0.6].forEach(a => s.on(a, y + 0.0085, o + 0.002, p => p.box(0, 0, 0, 0.003, 0.019, 0.002, shade(vest, 0.6))));
  }
  // padded shoulder straps with buckles, over the top of the shoulders
  [-1, 1].forEach(side => {
    const path = [];
    [[1.4, 1], [1.46, 1], [1.5, 1], [1.545, 0.45]].forEach(([y, k]) => { const r = ringAt(TORSO, y); path.push([side * 0.085, y, r[3] + r[2] * k * 0.9 + 0.03]); });
    path.push([side * 0.085, 1.562, -0.012]);
    [[1.545, 0.45], [1.5, 1], [1.45, 1], [1.4, 1]].forEach(([y, k]) => { const r = ringAt(TORSO, y); path.push([side * 0.085, y, r[3] - r[2] * k * 0.9 - 0.03]); });
    s.strap(path, 0.056, vest);
    s.strap(path.map(p => [p[0], p[1] + 0.004, p[2] * 1.03]), 0.02, KIT.webbing);
    s.box(side * 0.085, 1.455, ringAt(TORSO, 1.455)[2] + 0.04, 0.05, 0.022, 0.014, KIT.buckle);
    s.on(side * 1.4, 1.14, 0.022, p => { p.box(0, 0, 0, 0.05, 0.03, 0.01, KIT.buckle); p.box(0, 0, 0.007, 0.022, 0.03, 0.004, KIT.webbing); });  // waist adjusters
  });
  // admin pouch, velcro name tape and rank
  s.on(0, 1.4, out + 0.006, p => {
    p.box(0, -0.01, 0, 0.13, 0.05, 0.012, shade(vest, 0.92));
    p.box(-0.03, -0.008, 0.008, 0.058, 0.022, 0.003, KIT.velcro);
    for (let i = 0; i < 5; i++) p.box(-0.05 + i * 0.01, -0.008, 0.0102, 0.006, 0.009, 0.001, KIT.stitch);
    p.box(0.04, -0.008, 0.008, 0.028, 0.028, 0.003, KIT.velcro);
    [0.004, -0.004].forEach(dy => p.box(0.04, -0.008 + dy, 0.0102, 0.018, 0.004, 0.001, '#c9a227'));
  });
  // dog tags on a chain
  s.on(0, 1.495, 0.012, p => { p.rod([-0.035, 0.03, -0.01], [0, -0.02, 0.018], 0.0015, KIT.metal); p.rod([0.035, 0.03, -0.01], [0, -0.02, 0.018], 0.0015, KIT.metal); p.box(0, -0.032, 0.02, 0.017, 0.028, 0.002, '#c6cacd'); });
  // radio on the back left, mic clipped to the front of the shoulder
  pouch(s, 2.15, 1.25, 0.065, 0.12, 0.045, kit, p => { p.rod([0.015, 0.06, 0], [0.015, 0.25, 0], 0.004, KIT.buckle); p.rod([-0.015, 0.06, 0], [-0.015, 0.085, 0], 0.008, KIT.buckle); });
  s.on(0.62, 1.44, out + 0.018, p => { p.box(0, 0, 0, 0.038, 0.056, 0.022, '#222428'); p.box(0, 0.006, 0.013, 0.024, 0.024, 0.004, KIT.metal); p.rod([0, -0.03, 0], [0.04, -0.1, -0.03], 0.004, KIT.buckle); });
  // hydration pack with its tube
  pouch(s, Math.PI, 1.3, 0.19, 0.24, 0.05, shade(vest, 0.92));
  s.strap([[0.05, 1.42, -0.18], [0.1, 1.54, -0.08], [0.11, 1.5, 0.1], [0.07, 1.36, 0.17]], 0.012, KIT.buckle);
  // reinforced shoulder pads with team-coloured patches
  [-1, 1].forEach(side => {
    s.ball(side * 0.175, 1.44, -0.006, 0.07, 0.06, 0.078, look.shirt);
    s.box(side * 0.243, 1.43, 0, 0.008, 0.062, 0.07, look.team);
    s.box(side * 0.248, 1.43, 0, 0.002, 0.012, 0.05, '#e8e4d4');
  });
}

// the front pouches. Your own body builds these separately so you can reach into them.
function frontPouches(s, look) {
  const out = look.heavy ? 0.014 : 0.002;
  [-0.46, 0, 0.46].forEach(a => s.on(a, 1.145, 0.045 + out, p => {
    p.box(0, 0.052, 0, 0.056, 0.05, 0.022, '#25272a');                 // magazine tops
    p.box(0, 0.08, 0, 0.05, 0.008, 0.02, '#6d6550');
    p.box(0, -0.008, 0, 0.068, 0.1, 0.036, look.pouch);
    p.box(0, 0.035, 0.02, 0.012, 0.05, 0.004, KIT.webbing);
    p.box(0, 0.012, 0.022, 0.02, 0.014, 0.006, KIT.buckle);
    p.box(0, -0.032, 0.019, 0.062, 0.011, 0.003, shade(look.pouch, 0.7));
  }));
}

// thigh, shin and boot. side -1 / +1. Returned as two sculpts so the knee can bend.
function legParts(look, side) {
  const x = side * 0.095;
  const thigh = new Sculpt([x, 0.95, 0]), shin = new Sculpt([x, 0.51, 0]);
  thigh.loft([[0.50, 0.062, 0.064, 0], [0.62, 0.068, 0.072, 0], [0.80, 0.083, 0.086, 0], [0.95, 0.090, 0.092, 0], [0.99, 0.075, 0.075, 0]], look.pants, { x: x, folds: true, cap: true });
  thigh.box(x + side * 0.078, 0.72, 0.01, 0.028, 0.15, 0.1, shade(look.pants, 0.9));            // cargo pocket
  thigh.box(x + side * 0.094, 0.785, 0.01, 0.006, 0.03, 0.104, shade(look.pants, 0.75));
  thigh.loft([[0.66, 0.072, 0.077, 0], [0.69, 0.074, 0.079, 0]], KIT.webbing, { x: x });          // leg strap
  thigh.loft([[0.9, 0.09, 0.093, 0], [0.93, 0.092, 0.095, 0]], KIT.webbing, { x: x });
  shin.loft([[0.17, 0.056, 0.058, 0], [0.24, 0.055, 0.058, 0], [0.38, 0.06, 0.066, -0.008], [0.5, 0.06, 0.064, 0], [0.54, 0.06, 0.062, 0]], look.pants, { x: x, folds: true, cap: true });
  shin.ball(x, 0.5, 0.05, 0.055, 0.075, 0.032, KIT.buckle);                                      // knee pad
  shin.ball(x, 0.5, 0.064, 0.04, 0.052, 0.024, shade(look.vest, 0.8));
  [0.54, 0.455].forEach(y => shin.loft([[y, 0.063, 0.067, 0], [y + 0.018, 0.063, 0.067, 0]], KIT.webbing, { x: x }));
  shin.loft([[0.03, 0.06, 0.085, 0.035], [0.1, 0.058, 0.07, 0.015], [0.18, 0.062, 0.066, 0], [0.205, 0.063, 0.067, 0]], KIT.boot, { x: x, cap: true });
  shin.ball(x, 0.052, 0.09, 0.056, 0.048, 0.105, KIT.boot);                                      // toe
  shin.loft([[0.0, 0.064, 0.14, 0.05], [0.028, 0.064, 0.14, 0.05]], KIT.sole, { x: x, cap: true });
  for (let i = 0; i < 4; i++) shin.box(x, 0.105 + i * 0.022, 0.083 - i * 0.004, 0.05, 0.006, 0.006, '#9a8a66');   // laces
  return { thigh: thigh, shin: shin };
}

// head with a face, headset and helmet or cap
function head(s, f, look) {
  const skin = f.skin, dark = shade(skin, 0.8);
  s.loft([[1.52, 0.052, 0.055, -0.005], [1.6, 0.05, 0.052, -0.005]], skin, {});
  s.ball(0, 1.675, 0, 0.083, 0.105, 0.095, skin, 16);
  s.ball(0, 1.628, 0.022, 0.066, 0.052, 0.07, f.beard ? f.hair : skin, 12);                     // jaw
  [-1, 1].forEach(x => {
    s.ball(x * 0.031, 1.687, 0.085, 0.016, 0.009, 0.01, '#e9e4da', 8);                          // eyes
    s.ball(x * 0.031, 1.687, 0.0945, 0.0062, 0.0068, 0.003, f.eyes, 8);
    s.box(x * 0.031, 1.699, 0.091, 0.036, 0.006, 0.012, skin);                                   // lids
    s.box(x * 0.032, 1.71, 0.09, 0.042, 0.009, 0.012, f.hair, 0, 0, -x * 0.08);                  // brows
    s.ball(x * 0.083, 1.672, 0.0, 0.011, 0.024, 0.017, dark, 8);                                 // ears
    s.ball(x * 0.093, 1.672, 0.0, 0.021, 0.042, 0.036, KIT.buckle, 10);                          // headset cups
  });
  s.limb([0, 1.697, 0.09], [0, 1.655, 0.11], 0.007, 0.013, skin, 7);                             // nose
  s.ball(0, 1.653, 0.102, 0.017, 0.01, 0.012, skin, 8);
  s.box(0, 1.628, 0.091, 0.038, 0.006, 0.008, '#8a4f45');                                        // mouth
  s.box(0, 1.619, 0.09, 0.03, 0.006, 0.008, dark);
  s.limb([-0.095, 1.655, 0.01], [-0.055, 1.62, 0.09], 0.004, 0.004, KIT.buckle, 6);              // boom mic
  s.ball(-0.05, 1.618, 0.095, 0.012, 0.009, 0.009, KIT.buckle, 8);
  if (f.glasses) {
    [-1, 1].forEach(x => s.box(x * 0.033, 1.687, 0.104, 0.052, 0.027, 0.005, KIT.lens));
    s.box(0, 1.69, 0.105, 0.016, 0.005, 0.005, KIT.buckle);
  }
  if (f.scarf) s.loft([[1.52, 0.075, 0.08, 0], [1.575, 0.065, 0.075, 0.008]], '#6b6248', { folds: true });
  s.ball(0, 1.69, -0.018, 0.088, 0.096, 0.09, f.hair, 14);                                        // hair
  if (look.heavy || f.helmet) {
    const dome = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.53);
    dome.scale(0.108, 0.105, 0.122);
    s.geo(dome, 0, 1.718, -0.004, look.vest);
    s.loft([[1.712, 0.108, 0.122, -0.004], [1.725, 0.111, 0.125, -0.004]], shade(look.vest, 0.7), {});
    s.box(0, 1.755, 0.118, 0.04, 0.034, 0.012, KIT.buckle);                                       // mount
    [-1, 1].forEach(x => s.box(x * 0.107, 1.728, -0.005, 0.01, 0.024, 0.09, KIT.buckle));         // side rails
    [-1, 1].forEach(x => s.limb([x * 0.085, 1.70, 0.015], [x * 0.03, 1.59, 0.075], 0.004, 0.004, KIT.webbing, 5));
  } else {
    const dome = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.5);
    dome.scale(0.093, 0.072, 0.104);
    s.geo(dome, 0, 1.728, -0.008, shade(look.vest, 0.9));
    s.box(0, 1.735, 0.115, 0.1, 0.01, 0.06, shade(look.vest, 0.8), 0.1);
  }
}

// their rifle is part of the same mesh, so a whole armed soldier is one draw call
function botRifle(s) {
  const dark = '#24262a', body = '#444a34';
  s.box(-0.08, 1.265, 0.0, 0.04, 0.075, 0.16, body, 0.12);              // stock
  s.box(-0.08, 1.27, -0.085, 0.044, 0.12, 0.022, dark);                 // butt pad
  s.box(-0.08, 1.285, 0.23, 0.046, 0.062, 0.3, body);                   // receiver and forend
  s.box(-0.08, 1.2, 0.115, 0.032, 0.09, 0.045, body, 0.3);              // grip
  s.box(-0.08, 1.225, 0.275, 0.028, 0.065, 0.055, dark);                // magazine
  s.limb([-0.08, 1.305, 0.37], [-0.08, 1.305, 0.8], 0.012, 0.009, dark, 8);
  s.limb([-0.08, 1.305, 0.8], [-0.08, 1.305, 0.84], 0.014, 0.014, dark, 8);
  s.limb([-0.08, 1.375, 0.12], [-0.08, 1.375, 0.36], 0.019, 0.019, '#121315', 10);   // scope
  s.limb([-0.08, 1.375, 0.33], [-0.08, 1.375, 0.39], 0.019, 0.029, '#121315', 10);
  [0.18, 0.3].forEach(z => s.box(-0.08, 1.34, z, 0.018, 0.045, 0.022, dark));
}

// arms posed holding the rifle across the chest (soldier faces +z, so their right is -x)
function botArms(s, look) {
  const skin = look.face.skin;
  [[-1, [-0.25, 1.17, 0.02], [-0.09, 1.2, 0.12]], [1, [0.22, 1.18, 0.18], [-0.04, 1.23, 0.4]]].forEach(([side, elbow, hand]) => {
    const shoulder = [side * 0.205, 1.43, -0.005];
    s.limb(shoulder, elbow, 0.062, 0.046, look.shirt, 12);
    s.ball(elbow[0], elbow[1], elbow[2], 0.048, 0.048, 0.048, look.shirt);
    s.ball(elbow[0] + side * 0.012, elbow[1] - 0.008, elbow[2] - 0.022, 0.04, 0.046, 0.04, KIT.buckle);   // elbow pad
    const wrist = [0, 1, 2].map(i => elbow[i] + (hand[i] - elbow[i]) * 0.82);
    s.limb(elbow, wrist, 0.047, 0.031, look.shirt, 12);
    s.limb(wrist, hand, 0.028, 0.026, skin, 8);
    s.ball(hand[0], hand[1], hand[2], 0.04, 0.043, 0.048, KIT.glove);
    for (let i = 0; i < 4; i++) s.limb([hand[0] - 0.02, hand[1] - 0.028 + i * 0.019, hand[2] + 0.02], [hand[0] + 0.035 * -side, hand[1] - 0.028 + i * 0.019, hand[2] + 0.045], 0.009, 0.008, KIT.glove, 6);
    if (side > 0) s.box(wrist[0], wrist[1] + 0.032, wrist[2], 0.036, 0.012, 0.042, KIT.buckle);     // wristwatch
  });
}

const FACES = [
  { skin: '#c68e66', hair: '#3b2a1c', eyes: '#3d5a6e', beard: true, helmet: true },
  { skin: '#8d5a3b', hair: '#17100c', eyes: '#3a2415', glasses: true },
  { skin: '#e0b08a', hair: '#8a6a3a', eyes: '#48664a', helmet: true, scarf: true },
  { skin: '#b9825a', hair: '#2a1a10', eyes: '#4a3018', beard: true },
  { skin: '#5c3a26', hair: '#14100e', eyes: '#2c1a0e', helmet: true, glasses: true },
  { skin: '#d9a47c', hair: '#6a3a20', eyes: '#5a6e7a', scarf: true },
  { skin: '#a8704a', hair: '#1c1410', eyes: '#33200f', helmet: true, beard: true }
];
const LOADOUTS = [['#6b5f43', '#786b4a'], ['#4a5136', '#5b6244'], ['#3b3d40', '#4b4e52'], ['#7a6a4c', '#5b6244']];

// a complete soldier as one mesh
function makeSoldier(n, team, heavy, teamColor) {
  const gear = LOADOUTS[n % LOADOUTS.length];
  const look = {
    shirt: team === 'red' ? '#6e4038' : team === 'blue' ? '#3d5470' : '#55593f',
    pants: team === 'red' ? '#55483a' : '#4d5040',
    vest: gear[0], pouch: gear[1], heavy: heavy, team: teamColor, face: FACES[n % FACES.length]
  };
  const s = new Sculpt();
  dressTorso(s, look);
  frontPouches(s, look);
  botArms(s, look);
  botRifle(s);
  head(s, look.face, look);
  s.loft([[0.86, 0.155, 0.108, 0], [0.93, 0.158, 0.11, 0]], look.pants, { cap: true });
  [-1, 1].forEach(side => {
    const leg = legParts(look, side);
    [leg.thigh, leg.shin].forEach(part => {            // join the legs into the same mesh
      for (let i = 0; i < part.pos.length; i += 3) for (let k = 0; k < 3; k++) { s.pos.push(part.pos[i + k] + part.o[k]); s.col.push(part.col[i + k]); }
    });
  });
  return s.mesh();
}

// ---------- your own body ----------
const NECK = 1.55;

// one magazine (or, for the Scout and friends, whatever the gun model calls "magazine")
function magazineOf(game, i) {
  const model = game.models[i] && game.models[i].getObject3D('mesh');
  const node = model && model.getObjectByName('magazine');
  if (!node) return null;
  const copy = node.clone(true);
  copy.children.slice().forEach(c => { if (c.name === 'rounds' || (c.geometry && c.geometry.type === 'PlaneGeometry')) copy.remove(c); });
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

const FPBODY = {
  setup: function (game) {
    const me = {
      root: new THREE.Group(), torso: new THREE.Group(), legs: [], yaw: 0, phase: 0, walk: 0,
      mags: new THREE.Group(), med: new THREE.Group(), last: null, heavy: null, glove: null, gun: -1, stims: []
    };
    game.body = me;
    me.root.add(me.torso, me.mags, me.med);
    game.el.object3D.add(me.root);
    // magazine pouches hang on your left hip, the medical pouch on your right
    me.mags.position.set(0.235, -0.55, 0.075);
    me.med.position.set(-0.235, -0.55, 0.075);
    me.torso.add(me.mags, me.med);

    const med = new Sculpt();
    med.box(0, -0.045, 0, 0.1, 0.095, 0.07, '#5b6244');
    med.box(0, -0.045, 0.037, 0.046, 0.046, 0.003, '#e9e6da');
    med.box(0, -0.045, 0.039, 0.03, 0.01, 0.002, '#b8352c');
    med.box(0, -0.045, 0.039, 0.01, 0.03, 0.002, '#b8352c');
    med.box(0, -0.095, 0, 0.104, 0.012, 0.074, KIT.webbing);
    me.med.add(med.mesh());
    ['#d94c3d', '#3d86d9', '#3fae62'].forEach((color, k) => {          // stim injectors in their loops
      const stim = FPBODY.syringe(color);
      stim.position.set(-0.028 + k * 0.028, 0.025, 0);
      me.med.add(stim);
      me.stims.push(stim);
    });

    // wristwatch on your right wrist and elbow pads
    const watch = new Sculpt();
    watch.box(0, -0.01, 0.105, 0.064, 0.044, 0.02, KIT.buckle);
    watch.box(0, 0.016, 0.105, 0.036, 0.01, 0.036, '#1c1d20');
    watch.box(0, 0.022, 0.105, 0.026, 0.002, 0.026, '#8fd0b0');
    game.myHands[0].group.add(watch.mesh());
    me.pads = [0, 1].map(() => {
      const pad = new Sculpt();
      pad.ball(0, 0, 0, 0.056, 0.056, 0.056, KIT.buckle);
      const mesh = pad.mesh();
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

  // rebuilds the clothes when you buy armor or change gloves
  dress: function (game) {
    const me = game.body, team = TEAM_SHIRT.blue;
    const look = { shirt: '#' + new THREE.Color(SLEEVES[game.save.sleeve]).multiplyScalar(0.75).getHexString(), pants: '#4d5040', vest: '#6b5f43', pouch: '#786b4a', heavy: game.save.armor, team: team };
    const clear = g => g.children.slice().forEach(c => { if (c.userData.cloth) { g.remove(c); c.geometry.dispose(); } });
    clear(me.torso);
    me.legs.forEach(l => me.root.remove(l.hip));
    me.legs = [];

    const top = new Sculpt([0, NECK, 0]);
    dressTorso(top, look);
    frontPouches(top, look);
    top.loft([[0.86, 0.15, 0.106, 0], [0.93, 0.158, 0.11, 0]], look.pants, { cap: true });
    const mesh = top.mesh();
    mesh.userData.cloth = true;
    me.torso.add(mesh);

    [-1, 1].forEach(side => {
      const parts = legParts(look, side);
      const hip = new THREE.Group(), knee = new THREE.Group();
      hip.add(parts.thigh.mesh(), knee);
      knee.position.y = -0.44;
      knee.add(parts.shin.mesh());
      hip.position.x = side * 0.095;
      me.root.add(hip);
      me.legs.push({ hip: hip, knee: knee, side: side });
    });
    me.heavy = game.save.armor;
  },

  // three spare magazines of the gun you are carrying
  magazines: function (game) {
    const me = game.body, i = game.save.rifle;
    const first = magazineOf(game, i);
    if (!first) return;               // model not loaded yet; tick tries again
    while (me.mags.children.length) me.mags.remove(me.mags.children[0]);
    me.spares = [];
    const pistol = RIFLES[i].pistol;
    const [w, h, d] = first.userData.size;
    const gap = w + 0.014, depth = d + 0.012, tall = h * 0.62;
    const pouches = new Sculpt();
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * gap * (pistol ? 1 : 0.35), z = pistol ? 0 : (k - 1) * -(d + 0.016) * 0.9;
      const mag = k ? magazineOf(game, i) : first;
      mag.position.set(x, -h / 2 + 0.07, z);
      me.mags.add(mag);
      ROUNDS.show(ROUNDS.add(mag.children[0].children[0], i), RIFLES[i].mag);
      me.spares.push(mag);
      const y = -h / 2 + 0.07 - h * 0.2;
      pouches.box(x, y, z, w + 0.01, tall, depth, '#786b4a');
      pouches.box(x, y - tall * 0.2, z + depth / 2 + 0.002, w + 0.012, 0.01, 0.003, KIT.webbing);
      pouches.box(x, y + tall / 2 - 0.006, z, w + 0.016, 0.012, depth + 0.006, KIT.webbing);
    }
    pouches.box(0, -0.005, pistol ? -depth / 2 - 0.006 : 0, pistol ? gap * 3 : 0.05, 0.03, pistol ? 0.008 : 0.012, KIT.webbing);
    me.mags.add(pouches.mesh());

    // the magazine in your hand is the same one
    const hand = document.getElementById('handmag').object3D;
    const held = hand.getObjectByName('held');
    if (held) hand.remove(held);
    const mine = magazineOf(game, i);
    mine.name = 'held';
    mine.position.set(0, -0.01, 0);
    ROUNDS.show(ROUNDS.add(mine.children[0].children[0], i), RIFLES[i].mag);
    hand.add(mine);
    me.gun = i;
  },

  near: function (game, group, distance) {
    return game.handPos().distanceTo(group.getWorldPosition(new THREE.Vector3())) < distance;
  },

  // left grip on the medical pouch takes a stim; let go at your chest or arm to use it
  grabStim: function (game) {
    const me = game.body;
    if (game.medUsed && game.inArena) return false;
    if (!FPBODY.near(game, me.med, 0.17)) return false;
    me.held = FPBODY.syringe('#d94c3d');
    me.held.rotation.x = -1.2;
    game.leftEl.object3D.add(me.held);
    me.stims[0].visible = false;
    game.click(900);
    return true;
  },

  release: function (game) {
    const me = game.body;
    if (!me || !me.held) return;
    game.leftEl.object3D.remove(me.held);
    me.held = null;
    const hand = game.handPos();
    const chest = me.torso.localToWorld(new THREE.Vector3(0, -0.27, 0.15));
    const arm = game.rightEl.object3D.getWorldPosition(new THREE.Vector3());
    const used = hand.distanceTo(chest) < 0.25 || hand.distanceTo(arm) < 0.22;
    if (used && game.inArena && !game.medUsed && game.me.hp < 100) {
      game.medUsed = true;
      game.me.hp = Math.min(100, game.me.hp + 50);
      game.click(400);
      game.say('Stim used: +50 HP');
      game.wrist();
    } else {
      me.stims[0].visible = true;
    }
  },

  tick: function (game, time, delta) {
    const me = game.body;
    if (!me || !game.el.camera) return;
    if (me.heavy !== game.save.armor) FPBODY.dress(game);
    if (me.gun !== game.save.rifle) FPBODY.magazines(game);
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
    me.torso.scale.set(1.02 + breath * 0.004, 1, 1.13 + breath * 0.012);     // chest and rig pushed out a little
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
    if (me.spares) me.spares[0].visible = !game.holding;
    if (!me.held) me.stims[0].visible = !(game.medUsed && game.inArena);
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
