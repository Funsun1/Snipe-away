// Furniture and indoor light for the snow map. Nothing outside the buildings moves.
// Light is baked into vertex colours like the rest of the map, so lamps cost nothing to run.

const INTERIORS = (() => {
  const meshes = [];                                   // { mesh, far } for distance culling

  const build = A => {
    meshes.length = 0;
    const { height, collide, Mass, picture, world } = A;
    const col = {};
    const colour = h => col[h] || (col[h] = new THREE.Color(h));
    let seed = 4711;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const rnd = (a, b) => a + rand() * (b - a);
    const pick = l => l[Math.floor(rand() * l.length)];

    // ---------- indoor light ----------
    let lamps = [];                                    // lamps of the room being built
    const litAt = (x, y, z, ny) => {
      const face = 0.72 + 0.28 * Math.max(0, ny);
      let r = 0.52, g = 0.52, b = 0.57;                  // dim and a little cool, before any lamp
      lamps.forEach(l => {
        const d = Math.hypot(x - l.x, (y - l.y) * 0.7, z - l.z);
        if (d >= l.r) return;
        const f = (1 - d / l.r) * (1 - d / l.r) * l.k;
        r += f * 1.3; g += f * 0.9; b += f * 0.5;
      });
      return [Math.min(1.25, r) * face, Math.min(1.12, g) * face, Math.min(1.0, b) * face];
    };
    class Lit extends Mass {
      tri(a, b, c, hex) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const n = Math.hypot(nx, ny, nz) || 1;
        nx /= n; ny /= n; nz /= n;
        const base = colour(hex), side = 1 - 0.14 * Math.abs(nx);
        [a, b, c].forEach(p => {
          const l = this.full ? [1.1, 1.1, 1.1] : litAt(p[0], p[1], p[2], ny);
          this.p.push(p[0], p[1], p[2]);
          this.c.push(base.r * l[0] * side, base.g * l[1] * side, base.b * l[2] * side);
          this.s.push(0);
          if (Math.abs(ny) > 0.7) this.u.push(p[0] / 2, p[2] / 2);
          else if (Math.abs(nx) > Math.abs(nz)) this.u.push(p[2] / 2, p[1] / 2);
          else this.u.push(p[0] / 2, p[1] / 2);
        });
      }
    }

    // ---------- the pictures on the walls, all on one sheet ----------
    const ART = { map: [0, 0, 384, 384], plan: [384, 0, 512, 384], sign: [896, 0, 128, 160], notice: [0, 384, 384, 128], screen: [384, 384, 192, 128], paper: [576, 384, 96, 128] };
    const sheet = picture(1024, 512, g => {
      g.fillStyle = '#b9ae92'; g.fillRect(0, 0, 384, 384);
      const P = v => 192 + v * 1.9;
      g.fillStyle = '#7f9aa6'; g.beginPath(); g.arc(P(A.LAKE.x), P(A.LAKE.z), A.LAKE.r * 1.9, 0, 7); g.fill();
      g.strokeStyle = '#5a4632'; g.lineWidth = 4;
      A.ROADS.forEach(r => { g.beginPath(); r.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](P(x), P(z))); g.stroke(); });
      for (let i = 0; i < 420; i++) { g.fillStyle = 'rgba(62,84,60,0.55)'; g.fillRect(rand() * 370 + 6, rand() * 370 + 6, 5, 7); }
      g.strokeStyle = 'rgba(70,60,40,0.35)'; g.lineWidth = 1;
      for (let i = 0; i <= 384; i += 48) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 384); g.moveTo(0, i); g.lineTo(384, i); g.stroke(); }
      g.fillStyle = '#1f3f6e'; g.fillRect(384, 0, 512, 384);
      g.strokeStyle = 'rgba(214,230,255,0.8)'; g.lineWidth = 2;
      g.strokeRect(404, 20, 472, 344);
      [[440, 60, 250, 190], [440, 60, 110, 100], [550, 60, 140, 100], [440, 160, 250, 90], [720, 60, 130, 260], [440, 280, 250, 50]].forEach(r => g.strokeRect(...r));
      g.lineWidth = 1;
      for (let i = 0; i < 40; i++) { g.beginPath(); const x = 440 + rand() * 390, y = 60 + rand() * 260; g.moveTo(x, y); g.lineTo(x + (i % 2 ? 40 : 0), y + (i % 2 ? 0 : 30)); g.stroke(); }
      g.fillStyle = '#d8a51d'; g.fillRect(896, 0, 128, 160);
      g.strokeStyle = '#111'; g.lineWidth = 5; g.strokeRect(901, 5, 118, 150);
      g.fillStyle = '#111'; g.textAlign = 'center'; g.font = 'bold 24px sans-serif';
      g.fillText('CAUTION', 960, 40); g.font = 'bold 19px sans-serif'; g.fillText('HEAVY', 960, 90); g.fillText('MACHINERY', 960, 120);
      g.fillStyle = '#8a6a45'; g.fillRect(0, 384, 384, 128);
      for (let i = 0; i < 16; i++) {
        const x = 10 + (i % 8) * 46 + rnd(-4, 4), y = 394 + Math.floor(i / 8) * 58 + rnd(-3, 3);
        g.fillStyle = pick(['#e6e0cc', '#d8d2bc', '#c9d4d8', '#e0c98a']); g.fillRect(x, y, 36, 46);
        g.fillStyle = '#555'; for (let j = 0; j < 6; j++) g.fillRect(x + 4, y + 8 + j * 6, rnd(14, 28), 2);
        g.fillStyle = '#a33'; g.fillRect(x + 16, y + 2, 4, 4);
      }
      const sky = g.createLinearGradient(0, 384, 0, 512); sky.addColorStop(0, '#6d7f94'); sky.addColorStop(1, '#d5dde6');
      g.fillStyle = sky; g.fillRect(384, 384, 192, 128);
      g.fillStyle = '#4b463f'; g.beginPath(); g.moveTo(470, 440); g.lineTo(492, 440); g.lineTo(560, 512); g.lineTo(400, 512); g.fill();
      g.fillStyle = '#22332b'; for (let i = 0; i < 22; i++) { const x = 392 + i * 8.5, y = 430 + rand() * 14; g.beginPath(); g.moveTo(x, y - 24); g.lineTo(x - 7, y + 10); g.lineTo(x + 7, y + 10); g.fill(); }
      g.fillStyle = '#7df0a0'; g.font = '11px monospace'; g.textAlign = 'left'; g.fillText('GATE CAM 1', 390, 398);
      g.fillStyle = '#e4ded0'; g.fillRect(576, 384, 96, 128);
      g.fillStyle = '#666'; for (let j = 0; j < 14; j++) g.fillRect(586, 398 + j * 8, rnd(40, 76), 2);
    });

    // ---------- one district's surfaces ----------
    let D = null;
    const districts = {};
    const district = name => D = districts[name] || (districts[name] = { wood: new Lit(), rough: new Lit(), small: new Lit(), glow: Object.assign(new Lit(), { full: true }), art: { p: [], c: [], u: [] }, boxes: [] });
    const art = (key, corners, bright) => {
      const [x, y, w, h] = ART[key], uv = [[x, y + h], [x + w, y + h], [x + w, y], [x, y]].map(([a, b]) => [a / 1024, 1 - b / 512]);
      [0, 1, 2, 0, 2, 3].forEach(i => {
        const p = corners[i], l = bright ? [1.1, 1.1, 1.1] : litAt(p[0], p[1], p[2], 0);
        D.art.p.push(...p); D.art.c.push(...l); D.art.u.push(...uv[i]);
      });
    };

    // ---------- a piece of furniture: its own frame, back toward -z, turned in quarter turns ----------
    const place = (x, y, z, turn) => {
      const a = (turn || 0) * Math.PI / 2, cs = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
      const P = (u, v, w) => [x + u * cs + w * sn, y + v, z - u * sn + w * cs];
      return {
        P,
        // u, w are the centre; v is the foot
        box: (u, v, w, sx, sy, sz, hex, layer) => { const p = P(u, v + sy / 2, w); D[layer || 'rough'].box(p[0], p[1], p[2], sx, sy, sz, hex, a); },
        rod: (p, q, r, hex, sides, layer, end) => D[layer || 'rough'].rod(P(...p), P(...q), r, hex, sides || 6, end),
        solid: (u, w, sx, sz, h) => {
          const p = P(u, 0, w), wx = cs ? sx : sz, wz = cs ? sz : sx;
          collide(p[0] - wx / 2, y, p[2] - wz / 2, p[0] + wx / 2, y + h, p[2] + wz / 2);
        },
        art: (key, u, v, w, aw, ah, bright) => art(key, [P(u - aw / 2, v, w), P(u + aw / 2, v, w), P(u + aw / 2, v + ah, w), P(u - aw / 2, v + ah, w)], bright)
      };
    };

    const WOOD = '#6e5138', DARK = '#453326', IRON = '#2b2d30', STEEL = '#5b6166', GREEN = '#4c584a', CLOTH = '#56604a', LINEN = '#c9c2b0';

    // ---------- furniture ----------
    const lantern = (f, u, v, w, strength) => {
      f.box(u, v, w, 0.15, 0.04, 0.15, IRON, 'small');
      f.box(u, v + 0.04, w, 0.1, 0.16, 0.1, '#ffc46a', 'glow');
      [-0.065, 0.065].forEach(a => [-0.065, 0.065].forEach(b => f.rod([u + a, v + 0.04, w + b], [u + a, v + 0.2, w + b], 0.007, IRON, 4, 'small')));
      f.box(u, v + 0.2, w, 0.16, 0.05, 0.16, IRON, 'small');
    };
    const table = (f, len, deep, h) => {
      f.box(0, h - 0.07, 0, len, 0.07, deep, WOOD, 'wood');
      [-1, 1].forEach(a => [-1, 1].forEach(b => f.box(a * (len / 2 - 0.09), 0, b * (deep / 2 - 0.09), 0.09, h - 0.07, 0.09, DARK)));
      f.solid(0, 0, len, deep, h);
    };
    const mugs = (f, v, len, deep, n) => { for (let i = 0; i < n; i++) { const u = rnd(-len / 2 + 0.15, len / 2 - 0.15), w = rnd(-deep / 2 + 0.12, deep / 2 - 0.12); if (Math.abs(u) > 0.2) f.rod([u, v, w], [u, v + 0.1, w], 0.045, pick(['#8c918c', '#7a4a38', '#48606a']), 7, 'small'); } };
    const bench = (f, len) => {
      f.box(0, 0.42, 0, len, 0.06, 0.3, WOOD, 'wood');
      [-1, 1].forEach(a => f.box(a * (len / 2 - 0.15), 0, 0, 0.08, 0.42, 0.26, DARK));
      f.solid(0, 0, len, 0.3, 0.48);
    };
    const chair = f => {
      f.box(0, 0.42, 0, 0.44, 0.06, 0.44, WOOD, 'wood');
      [-1, 1].forEach(a => [-1, 1].forEach(b => f.box(a * 0.18, 0, b * 0.18, 0.05, 0.42, 0.05, DARK)));
      [-0.19, 0.19].forEach(u => f.box(u, 0.48, -0.19, 0.05, 0.5, 0.05, DARK));
      f.box(0, 0.78, -0.19, 0.44, 0.18, 0.04, WOOD);
    };
    const bunk = (f, len) => {
      [-1, 1].forEach(a => [-1, 1].forEach(b => f.box(a * (len / 2 - 0.04), 0, b * 0.41, 0.08, 1.85, 0.08, IRON)));
      [0.38, 1.35].forEach(v => {
        f.box(0, v, 0, len - 0.08, 0.08, 0.86, DARK);
        f.box(0, v + 0.08, 0, len - 0.16, 0.14, 0.78, LINEN);
        f.box(0.22, v + 0.2, 0.01, len - 0.62, 0.05, 0.8, pick([CLOTH, '#5c4438', '#3f4b55']));
        f.box(-len / 2 + 0.3, v + 0.22, 0, 0.34, 0.11, 0.56, '#d8d3c4');
        f.box(0, v + 0.28, -0.42, len - 0.16, 0.05, 0.03, IRON, 'small');
      });
      [0.5, 0.8, 1.1].forEach(v => f.box(len / 2 - 0.3, v, 0.44, 0.3, 0.035, 0.035, IRON, 'small'));
      f.solid(0, 0, len, 0.9, 1.85);
    };
    const lockers = (f, n) => {
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * 0.46, hex = pick(['#55605c', '#4d5860', '#5c5f58']);
        f.box(u, 0.08, 0, 0.45, 1.82, 0.45, hex);
        f.box(u, 0.12, 0.23, 0.39, 1.72, 0.012, '#68716e', 'small');
        for (let k = 0; k < 4; k++) f.box(u, 1.55 + k * 0.05, 0.24, 0.22, 0.015, 0.006, IRON, 'small');
        f.box(u + 0.13, 0.95, 0.245, 0.03, 0.12, 0.02, '#b8b8b0', 'small');
        f.box(u, 0, 0, 0.4, 0.08, 0.4, IRON, 'small');
      }
      f.solid(0, 0, n * 0.46, 0.46, 1.9);
    };
    const goods = (f, v, len, deep) => {               // tins, jars, boxes and folded things along a shelf
      for (let u = -len / 2 + 0.12; u < len / 2 - 0.1; u += rnd(0.17, 0.3)) {
        const k = rand();
        if (k < 0.4) f.rod([u, v, 0], [u, v + rnd(0.1, 0.22), 0], rnd(0.04, 0.07), pick(['#8a8f8c', '#9a4a34', '#b8943e', '#4d6a52']), 7, 'small');
        else if (k < 0.75) f.box(u, v, 0, rnd(0.11, 0.18), rnd(0.08, 0.2), deep * 0.6, pick(['#8a6f48', '#54604a', '#6a4432', '#49545e']), 'small');
        else f.box(u, v, 0, 0.16, 0.07, deep * 0.75, pick([LINEN, '#7a3a30', CLOTH]), 'small');
      }
    };
    const shelves = (f, len, high, hex) => {
      [-1, 1].forEach(a => [-0.15, 0.15].forEach(b => f.box(a * (len / 2 - 0.03), 0, b, 0.05, high, 0.05, hex || IRON)));
      for (let v = 0.15; v <= high; v += 0.48) { f.box(0, v, 0, len, 0.04, 0.36, DARK, 'wood'); if (v < high - 0.3) goods(f, v + 0.04, len, 0.32); }
      f.solid(0, 0, len, 0.36, high);
    };
    const crate = (f, u, v, w, s) => {
      f.box(u, v, w, s, s, s, '#765a3a', 'wood');
      [0.03, s - 0.09].forEach(h => f.box(u, v + h, w, s + 0.02, 0.06, s + 0.02, DARK, 'small'));
      if (!v) f.solid(u, w, s, s, s);
    };
    const sack = (f, u, v, w) => f.box(u, v, w, 0.52, 0.2, 0.34, pick(['#a8987a', '#8f866e', '#9a8a6a']));
    const stove = (f, top) => {                        // back 0.3 from the wall, pipe to the roof
      [-1, 1].forEach(a => [-1, 1].forEach(b => f.box(a * 0.26, 0, b * 0.2, 0.06, 0.16, 0.06, IRON)));
      f.box(0, 0.16, 0, 0.66, 0.62, 0.52, '#24211f');
      f.box(0, 0.78, 0, 0.74, 0.05, 0.6, IRON);
      f.box(0, 0.3, 0.265, 0.32, 0.26, 0.012, '#ff7a22', 'glow');
      for (let i = -1; i <= 1; i++) f.box(i * 0.09, 0.3, 0.277, 0.018, 0.26, 0.012, IRON, 'small');
      f.rod([0, 0.83, -0.12], [0, top, -0.12], 0.08, '#1d1c1c', 8);
      f.rod([0.12, 0.83, 0.1], [0.12, 1.0, 0.1], 0.11, '#6a6e70', 8, 'small');
      f.box(0, 0, 0.5, 0.9, 0.015, 0.4, '#55585a', 'small');
      f.solid(0, 0, 0.74, 0.6, 0.85);
    };
    const coats = (f, n) => {                          // against the wall, w = 0 is the wall face
      f.box(0, 1.72, 0.03, n * 0.4 + 0.1, 0.08, 0.04, DARK);
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * 0.4, hex = pick(['#4a4434', '#3a3f34', '#55392c', '#38404a']);
        f.box(u, 0.98, 0.11, 0.3, 0.68, 0.13, hex);
        f.box(u, 1.64, 0.09, 0.15, 0.1, 0.1, hex);
        [-0.18, 0.18].forEach(a => f.box(u + a, 1.05, 0.1, 0.07, 0.52, 0.09, hex, 'small'));
        f.box(u, 0, 0.2, 0.24, 0.24, 0.3, '#2a231d', 'small');
      }
    };
    const counter = (f, len) => {                      // kitchen run with a sink, pans and a shelf above
      f.box(0, 0, 0, len, 0.86, 0.56, '#5e4a36', 'wood');
      f.box(0, 0.86, 0.02, len + 0.04, 0.05, 0.62, '#8a857a');
      for (let u = -len / 2 + 0.35; u < len / 2 - 0.2; u += 0.6) { f.box(u, 0.12, 0.285, 0.5, 0.66, 0.012, '#6e5842', 'small'); f.box(u, 0.62, 0.3, 0.14, 0.025, 0.02, '#b0aca0', 'small'); }
      f.box(-len / 4, 0.912, 0.04, 0.44, 0.012, 0.34, '#3a3d40', 'small');
      f.rod([-len / 4, 0.91, -0.18], [-len / 4, 1.12, -0.18], 0.02, STEEL, 5, 'small'); f.rod([-len / 4, 1.12, -0.18], [-len / 4, 1.12, -0.02], 0.02, STEEL, 5, 'small');
      f.rod([len / 4, 0.91, 0], [len / 4, 1.08, 0], 0.13, '#6a6e70', 9, 'small');
      f.solid(0, 0, len, 0.6, 0.95);
    };
    const cupboard = f => {
      f.box(0, 0, 0, 0.86, 1.86, 0.44, '#66503a', 'wood');
      [-0.21, 0.21].forEach(u => { f.box(u, 0.08, 0.23, 0.38, 0.78, 0.012, '#765e46', 'small'); f.box(u, 0.96, 0.23, 0.38, 0.82, 0.012, '#765e46', 'small'); f.box(u * 0.25, 0.75, 0.245, 0.025, 0.12, 0.02, '#c0bcb0', 'small'); });
      f.box(0, 1.86, 0, 0.94, 0.05, 0.5, DARK);
      f.solid(0, 0, 0.86, 0.46, 1.9);
    };
    const panel = (f, len) => {                        // sawmill control desk with lamps and gauges
      f.box(0, 0, 0, len, 0.9, 0.6, '#3d4446');
      f.box(0, 0.9, 0.1, len + 0.04, 0.06, 0.52, '#2c3234');
      f.box(0, 0.96, -0.18, len, 0.72, 0.22, '#4a5254');
      for (let u = -len / 2 + 0.22; u < len / 2 - 0.15; u += 0.38) {
        f.box(u, 1.34, -0.06, 0.24, 0.22, 0.012, pick(['#d8d4bc', '#233a2c', '#cfd8d8']), 'glow');
        f.rod([u - 0.07, 1.1, -0.07], [u - 0.07, 1.1, -0.03], 0.035, '#a33a2a', 7, 'small');
        f.box(u + 0.07, 1.08, -0.062, 0.035, 0.035, 0.012, pick(['#ffb030', '#48e070', '#e04030']), 'glow');
        for (let k = -1; k <= 1; k++) f.rod([u + k * 0.08, 0.96, 0.16], [u + k * 0.08, 1.03, 0.16], 0.018, pick(['#c8c4b8', '#a33a2a', '#222222']), 5, 'small');
      }
      f.solid(0, 0, len, 0.62, 1.7);
    };
    const toolCabinet = f => {
      f.box(0, 0.1, 0, 0.8, 0.98, 0.46, '#8a2b22');
      for (let k = 0; k < 6; k++) { f.box(0, 0.16 + k * 0.15, 0.235, 0.72, 0.125, 0.012, '#a03a2c', 'small'); f.box(0, 0.245 + k * 0.15, 0.248, 0.5, 0.018, 0.018, '#c8c8c0', 'small'); }
      [-0.32, 0.32].forEach(u => f.rod([u, 0.05, 0.1], [u, 0.05, 0.16], 0.05, IRON, 7, 'small'));
      f.box(-0.18, 1.08, 0, 0.3, 0.16, 0.2, '#39424c', 'small');
      f.solid(0, 0, 0.8, 0.5, 1.1);
    };
    const bench2 = (f, len) => {                       // workbench with vice and hung tools
      table(f, len, 0.7, 0.9);
      f.box(0, 0.2, 0, len - 0.25, 0.04, 0.6, DARK, 'wood');
      f.box(-len / 2 + 0.2, 0.9, 0.22, 0.2, 0.14, 0.16, '#3a4550', 'small');
      f.box(0, 1.15, -0.33, len, 0.75, 0.03, '#5a4a38', 'wood');
      for (let u = -len / 2 + 0.2; u < len / 2 - 0.15; u += 0.28) { const v = rnd(1.25, 1.5); f.rod([u, v, -0.29], [u, v + 0.3, -0.29], 0.015, '#8a6a44', 5, 'small'); f.box(u, v + 0.3, -0.29, rnd(0.07, 0.17), 0.07, 0.03, '#8a8e90', 'small'); }
      for (let i = 0; i < 6; i++) f.box(rnd(-len / 2 + 0.4, len / 2 - 0.2), 0.9, rnd(-0.2, 0.2), rnd(0.06, 0.24), rnd(0.03, 0.09), rnd(0.04, 0.1), pick([STEEL, '#7a4a2a', IRON]), 'small');
    };
    const lumber = (f, len, layers) => {               // sawn boards in layers, on bearers
      [-len / 3, len / 3].forEach(u => f.box(u, 0, 0, 0.1, 0.1, 1.1, DARK));
      for (let k = 0; k < layers; k++) for (let i = 0; i < 5; i++) f.box(rnd(-0.05, 0.05), 0.1 + k * 0.105, (i - 2) * 0.21, len, 0.09, 0.19, pick(['#b08a56', '#a07c4c', '#bb9660']), 'wood');
      f.solid(0, 0, len, 1.1, 0.1 + layers * 0.105);
    };
    const pendant = (x, y, z, drop, r, k, long) => {   // a hanging lamp; also lights the room
      const f = place(x, y - drop, z, 0);
      f.rod([0, 0.18, 0], [0, drop, 0], 0.012, IRON, 4, 'small');
      if (long) { f.box(0, 0.08, 0, 1.3, 0.1, 0.24, IRON); f.box(0, 0.055, 0, 1.2, 0.025, 0.16, '#fff0d0', 'glow'); }
      else { f.box(0, 0.12, 0, 0.3, 0.07, 0.3, '#30363a'); f.box(0, 0.06, 0, 0.14, 0.07, 0.14, '#ffe2a8', 'glow'); }
      lamps.push({ x, y: y - drop, z, r, k });
    };
    const debris = (x, y, z, rx, rz, n, tones) => { for (let i = 0; i < n; i++) D.small.box(x + rnd(-rx, rx), y + 0.062 + rnd(0, 0.006), z + rnd(-rz, rz), rnd(0.03, 0.2), 0.008, rnd(0.02, 0.06), pick(tones), rnd(0, 3)); };

    // ---------- the shell of a room, lit: floor, walls around their openings, roof ----------
    const line = (R, ceilingHex) => {
      const { x, z, w, d, h, rise, base } = R;
      const grid = (a, b, c, e, hex, layer) => {       // a flat patch cut small enough to hold pools of light
        const nu = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.8)), nv = Math.max(1, Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]) / 0.8));
        const P = (s, t) => [0, 1, 2].map(k => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (e[k] * (1 - s) + c[k] * s) * t);
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) D[layer || 'wood'].quad(P(i / nu, j / nv), P((i + 1) / nu, j / nv), P((i + 1) / nu, (j + 1) / nv), P(i / nu, (j + 1) / nv), hex);
      };
      const hw = w / 2 - 0.135, hd = d / 2 - 0.135, f = base + 0.056;
      grid([x - hw, f, z + hd], [x + hw, f, z + hd], [x + hw, f, z - hd], [x - hw, f, z - hd], R.floor || '#5d4c3c');
      const alongX = w >= d, S = (alongX ? d : w) / 2 + 0.5, wallHalf = (alongX ? d : w) / 2 - 0.135, eave = h + rise * (1 - wallHalf / S) - 0.1;
      ['n', 's', 'w', 'e'].forEach(side => {
        const ax = side === 'n' || side === 's', half = (ax ? w : d) / 2 - 0.135, long = ax === alongX;
        const sign = side === 'n' || side === 'w' ? -1 : 1, off = sign * (ax ? hd : hw);
        const P = (t, v) => ax ? [x + t, base + v, z + off] : [x + off, base + v, z + t];
        const piece = (a, b, y0, y1) => {
          a = Math.max(a, -half); b = Math.min(b, half);
          if (b - a < 0.03 || y1 - y0 < 0.03) return;
          const p = sign < 0 === ax ? [P(a, y0), P(b, y0), P(b, y1), P(a, y1)] : [P(b, y0), P(a, y0), P(a, y1), P(b, y1)];
          grid(p[0], p[1], p[2], p[3], ceilingHex.wall);
        };
        let from = -half;
        R.holes[side].forEach(([a, b, win]) => {
          piece(from, a, 0.05, h);
          if (win) {
            piece(a, b, 0.05, 1.05); piece(a, b, 2.25, h);
            const F = place(...(ax ? [x + (a + b) / 2, base, z + off] : [x + off, base, z + (a + b) / 2]), ax ? 0 : 1);
            F.box(0, 1.1, 0, 0.05, 1.15, 0.07, DARK, 'small');
            F.box(0, 1.66, 0, b - a, 0.05, 0.07, DARK, 'small');
            F.box(0, 2.22, 0, b - a + 0.16, 0.09, 0.08, DARK);
            F.box(0, 1.02, 0, b - a + 0.16, 0.07, 0.14, DARK);
          } else piece(a, b, 2.6, h);
          from = b;
        });
        piece(from, half, 0.05, h);
        if (long) piece(-half, half, h, eave);
      });
      // under the roof
      const Q = (l, v, s) => alongX ? [x + l, base + v, z + s] : [x + s, base + v, z + l];
      const L = (alongX ? w : d) / 2 - 0.02;
      [-1, 1].forEach(s => {
        const a = Q(-L, eave, s * wallHalf), b = Q(L, eave, s * wallHalf), c = Q(L, h + rise - 0.11, 0), e = Q(-L, h + rise - 0.11, 0);
        grid(a, b, c, e, ceilingHex.roof);
        const G = (v, k) => Q(s * (L - 0.02), v, k), t = h + rise - 0.11;     // gable end, right up to the roof
        D.wood.tri(G(h, -wallHalf), G(h, wallHalf), G(eave, wallHalf), ceilingHex.wall);
        D.wood.tri(G(h, -wallHalf), G(eave, wallHalf), G(t, 0), ceilingHex.wall);
        D.wood.tri(G(h, -wallHalf), G(t, 0), G(eave, -wallHalf), ceilingHex.wall);
      });
      for (let l = -L + 0.9; l < L - 0.5; l += 2.6) {  // tie beams and king posts
        const p = Q(l, h - 0.06, 0);
        D.wood.box(p[0], p[1], p[2], alongX ? 0.16 : wallHalf * 2, 0.18, alongX ? wallHalf * 2 : 0.16, DARK);
        D.small.rod(Q(l, h, 0), Q(l, h + rise - 0.08, 0), 0.06, DARK, 5);
      }
    };

    // ---------- rooms ----------
    const R = (x, z) => A.rooms.find(r => r.x === x && r.z === z);
    const room = (x, z, name, tone, fill, lights) => {
      const r = R(x, z);
      if (!r) return;
      district(name);
      r.floor = tone.floor;
      lamps = [];
      const y = r.base + 0.056, top = r.h + r.rise - 0.1;
      // against wall `side`, `u` along it from the middle, `deep` out from it
      const at = (side, u, deep) => {
        const hw = r.w / 2 - 0.14, hd = r.d / 2 - 0.14;
        return side === 'n' ? place(r.x + u, y, r.z - hd + deep, 0) : side === 's' ? place(r.x + u, y, r.z + hd - deep, 2)
          : side === 'w' ? place(r.x - hw + deep, y, r.z + u, 1) : place(r.x + hw - deep, y, r.z + u, 3);
      };
      const mid = (u, w, turn) => place(r.x + u, y, r.z + w, turn || 0);
      (lights || []).forEach(([u, w, drop, long, k]) => pendant(r.x + u, r.base + r.h + (long ? 0 : 0.3), r.z + w, drop, long ? 9 : 7, k || 0.75, long));
      // fires and lanterns light the room too; give them before anything is drawn
      const glow = (side, u, deep, v, radius, k) => { const p = at(side, u, deep).P(0, v, 0); lamps.push({ x: p[0], y: p[1], z: p[2], r: radius, k }); };
      fill({ r, at, mid, glow, top, y });
      line(r, tone);
    };
    const LOG = { wall: '#6a4c34', roof: '#4a3626' }, PLANK = { wall: '#74695a', roof: '#4c443a' }, MILL = { wall: '#625a50', roof: '#46423e', floor: '#5c5a58' };
    const rug = (f, w, d, hex) => { f.box(0, 0.002, 0, w, 0.01, d, hex, 'small'); f.box(0, 0.006, 0, w - 0.22, 0.012, d - 0.22, '#7a5a44', 'small'); };
    const wallArt = (at, side, u, v, key, w, h) => { const f = at(side, u, 0.02); f.box(0, v - 0.04, -0.005, w + 0.09, h + 0.08, 0.012, DARK, 'small'); f.art(key, 0, v, 0.012, w, h); };

    // ===== north cabins: bunks, stoves, maps =====
    room(6, -68, 'north', LOG, ({ at, mid, glow, top }) => {
      glow('n', -1.75, 0.8, 0.5, 4.5, 0.7); glow('e', 1.55, 0.4, 1.1, 4.5, 0.8);
      bunk(at('n', 1.84, 0.46), 2.0);
      stove(at('n', -1.75, 0.34), top);
      lockers(at('w', -1.9, 0.24), 2);
      const t = at('e', 1.55, 0.4); table(t, 1.3, 0.7, 0.76); lantern(t, 0.3, 0.76, 0); mugs(t, 0.76, 1.3, 0.7, 3);
      wallArt(at, 'e', 1.55, 1.2, 'map', 1.15, 0.95);
      chair(mid(1.55, 1.55, 1));
      shelves(at('s', -2.15, 0.19), 1.3, 1.65, WOOD);
      coats(at('w', 1.7, 0), 2);
      rug(mid(0, 0.1), 1.9, 1.3, '#5a2e28');
    });
    room(-14, -72, 'north', LOG, ({ at, mid, glow, top }) => {
      glow('n', 1.55, 0.8, 0.5, 4.5, 0.7); glow('w', 1.25, 0.4, 1.1, 4.5, 0.85);
      bunk(at('n', -1.43, 0.46), 1.85);
      stove(at('n', 1.62, 0.34), top);
      const t = at('w', 1.3, 0.35); table(t, 1.2, 0.62, 0.76); lantern(t, -0.35, 0.76, 0); t.box(0.25, 0.76, -0.05, 0.34, 0.2, 0.18, '#39443a', 'small'); t.rod([0.38, 0.96, -0.05], [0.38, 1.25, -0.05], 0.006, IRON, 4, 'small');
      wallArt(at, 'w', 1.3, 1.25, 'map', 1.05, 0.85);
      lockers(at('s', -1.85, 0.24), 2);
      crate(at('e', -1.75, 0.3), 0, 0, 0, 0.5);
      rug(mid(0.1, 0.1), 1.6, 1.2, '#3e4a44');
    });

    // ===== west cabins: kitchens and dining =====
    room(-66, -2, 'west', PLANK, ({ at, mid, glow }) => {
      glow('n', -1.6, 0.3, 1.9, 4.5, 0.6);
      counter(at('n', -1.75, 0.3), 2.0);
      const up = at('n', -1.9, 0.14); up.box(0, 1.65, 0, 1.5, 0.04, 0.28, DARK, 'wood'); goods(up, 1.69, 1.5, 0.24);
      cupboard(at('n', 1.15, 0.24));
      const fr = at('n', 2.3, 0.33); fr.box(0, 0.04, 0, 0.72, 1.6, 0.62, '#b9b8ae'); fr.box(0, 1.1, 0.315, 0.7, 0.012, 0.006, IRON, 'small'); fr.box(0.25, 0.75, 0.33, 0.03, 0.3, 0.03, IRON, 'small'); fr.solid(0, 0, 0.72, 0.62, 1.65);
      const t = mid(-0.85, 0.15); table(t, 1.4, 0.8, 0.76); lantern(t, 0, 0.76, 0); mugs(t, 0.76, 1.4, 0.8, 4);
      chair(mid(-1.2, -0.55, 0)); chair(mid(-0.5, -0.55, 0)); chair(mid(-1.2, 0.85, 2)); chair(mid(-0.5, 0.85, 2));
      coats(at('w', 1.6, 0), 3);
      const c = at('s', -2.4, 0.35); crate(c, 0, 0, 0, 0.6); crate(c, 0.05, 0.6, 0, 0.45);
    }, [[-0.85, 0.15, 1.0]]);
    room(-64, 12, 'west', PLANK, ({ at, mid }) => {
      counter(at('s', -1.35, 0.3), 1.9);
      cupboard(at('s', 1.75, 0.24));
      const t = mid(0.35, -0.1, 1); table(t, 1.2, 0.8, 0.76); lantern(t, 0, 0.76, 0); mugs(t, 0.76, 1.2, 0.8, 3);
      chair(mid(-0.4, -0.1, 1)); chair(mid(1.1, -0.1, 3));
      shelves(at('w', -1.55, 0.19), 1.4, 1.65, WOOD);
      coats(at('w', 1.35, 0), 3);
      const c = at('e', 1.95, 0.35); crate(c, 0, 0, 0, 0.55); sack(c, 0, 0.55, 0);
    }, [[0.35, -0.1, 0.95]]);
    room(-27, -40, 'west', LOG, ({ at, mid, glow }) => {
      glow('n', -1.25, 0.3, 1.5, 4, 0.9);
      shelves(at('n', -1.25, 0.19), 1.1, 1.65, WOOD);
      const c = at('w', 1.2, 0.3); crate(c, 0, 0, 0, 0.55); lantern(c, 0, 0.55, 0);
      const s = at('n', 1.25, 0.25); sack(s, 0, 0, 0); sack(s, 0.05, 0.2, 0); s.solid(0, 0, 0.55, 0.4, 0.4);
      coats(at('w', -0.55, 0), 2);
    });

    // ===== the sawmill: main hall =====
    room(0, -6, 'sawmill', MILL, ({ at, mid, glow, y }) => {
      panel(at('s', -3.6, 0.34), 2.4); panel(at('s', -10.2, 0.34), 1.9); panel(at('n', -9.3, 0.34), 1.6);
      toolCabinet(at('n', 2.6, 0.26)); toolCabinet(at('n', 3.6, 0.26));
      bench2(at('n', -4.2, 0.38), 2.4);
      bench2(at('e', -5.4, 0.38), 2.0);
      // rails and log carriage leading into the big blade, and the roller table taking boards away
      [-0.42, 0.42].forEach(w => mid(0, 0).box(-1.5, 0.02, w, 11, 0.04, 0.07, '#6a5a4a', 'small'));
      const log = mid(-1.5, -0.62); log.rod([-2.5, 1.22, 0.62], [-0.9, 1.22, 0.62], 0.27, '#5a4330', 9, 'wood', '#b08a56');
      const rt = mid(3.9, 0); [-0.42, 0.42].forEach(w => rt.box(0, 0.68, w, 4.2, 0.12, 0.07, '#6a4a2a'));
      for (let u = -1.95; u <= 2; u += 0.42) rt.rod([u, 0.8, -0.38], [u, 0.8, 0.38], 0.07, '#8a8e92', 8);
      for (let u = -1.9; u <= 1.9; u += 1.9) [-0.4, 0.4].forEach(w => rt.box(u, 0, w, 0.08, 0.68, 0.08, IRON));
      rt.box(-0.3, 0.88, 0, 2.6, 0.08, 0.24, '#b8945e', 'wood');
      rt.solid(0, 0, 4.2, 0.95, 0.95);
      // edger: a second machine with a motor and a belt guard
      const e = mid(8.2, -4.6); e.box(0, 0, 0, 2.2, 0.85, 1.1, '#4a5a50'); e.box(0, 0.85, 0, 2.3, 0.08, 1.2, STEEL); e.box(-0.5, 0.93, -0.15, 0.7, 0.5, 0.5, '#6a4a32');
      e.rod([0.45, 1.22, -0.55], [0.45, 1.22, 0.4], 0.3, '#8a8e92', 14); e.box(0.45, 1.25, 0, 0.75, 0.38, 0.28, '#b8962a'); e.solid(0, 0, 2.3, 1.2, 1.4);
      lumber(mid(-4.6, 4.6), 3.2, 7); lumber(mid(5.2, 4.9), 2.8, 5); lumber(mid(6.6, -6.0), 2.4, 6);
      [[-10.5, 2], [6.5, 2.2]].forEach(([u, w]) => { const s = mid(u, w); sack(s, 0, 0, 0); sack(s, 0.1, 0.2, 0.05); sack(s, 0.7, 0, 0); s.solid(0.3, 0, 1.3, 0.5, 0.4); });
      // sawdust heaps beside the blade and chips everywhere
      [[-0.2, 1.15, 0.55], [1.2, -1.2, 0.4]].forEach(([u, w, s]) => { const p = mid(u, w).P(0, 0, 0); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, b = (i + 1) / 9 * 6.283; D.rough.tri([p[0] + Math.cos(b) * s, y + 0.01, p[2] + Math.sin(b) * s], [p[0] + Math.cos(a) * s, y + 0.01, p[2] + Math.sin(a) * s], [p[0], y + s * 0.5, p[2]], '#c09a62'); } });
      debris(0, y - 0.056, -6, 5, 2.5, 420, ['#b8945e', '#9a784a', '#c8a870']);
      debris(0, y - 0.056, -6, 12, 6.3, 260, ['#8a6a44', '#6a5238', '#a8885a']);
      [['s', 3.0], ['s', -8.4], ['n', 9.4], ['n', -2.2]].forEach(([side, u]) => wallArt(at, side, u, 1.75, 'sign', 0.85, 1.05));
    }, [[-7.5, -3.5, 1.5, true], [0, -3.5, 1.5, true], [7.5, -3.5, 1.5, true], [-7.5, 3, 1.5, true], [0, 3, 1.5, true], [7.5, 3, 1.5, true]]);
    room(20.5, -5, 'sawmill', MILL, ({ at, mid, y }) => {
      bench2(at('e', -1.9, 0.38), 2.2); bench2(at('e', 1.9, 0.38), 2.2);
      toolCabinet(at('e', 0, 0.26));
      shelves(at('n', -3.2, 0.19), 1.9, 2.1); shelves(at('n', 3.2, 0.19), 1.9, 2.1);
      [-3.4, 3.4].forEach((u, i) => { const f = at('s', u, 0.04); [0, 0.6].forEach(o => f.rod([o - 0.3, 1.7, -0.02], [o - 0.3, 1.7, 0.02], 0.25 - i * 0.04, '#a0a4a8', 16, 'small')); });
      lumber(mid(-2.2, 2.3), 2.2, 4);
      wallArt(at, 's', 2.6, 1.0, 'sign', 0.6, 0.75);
      debris(20.5, y - 0.056, -5, 4, 3.5, 140, ['#b8945e', '#7a6a58']);
    }, [[0, -1.8, 0.7, true], [0, 1.8, 0.7, true]]);
    room(-4, -27, 'sawmill', MILL, ({ at, mid, y }) => {
      lumber(mid(2.6, -2.2), 3.0, 8); lumber(mid(2.6, 1.9), 3.0, 5); lumber(mid(-5.4, 2.4), 2.6, 6);
      bench2(at('e', -2.4, 0.38), 2.2); toolCabinet(at('e', 0.2, 0.26)); panel(at('e', 2.4, 0.34), 1.8);
      shelves(at('n', -5.6, 0.19), 2.2, 2.1); shelves(at('n', 5.2, 0.19), 2.2, 2.1);
      wallArt(at, 'e', -0.9, 1.5, 'sign', 0.85, 1.05);
      debris(-4, y - 0.056, -27, 7, 4, 220, ['#b8945e', '#8a6a44']);
    }, [[-4, 0, 1.0, true], [3.5, 0, 1.0, true]]);

    // ===== logging camp: where the workers live =====
    room(-56, 54, 'camp', PLANK, ({ at, mid }) => {
      const t = mid(-0.4, 0.5); table(t, 3.0, 0.9, 0.76); lantern(t, -0.6, 0.76, 0); lantern(t, 0.9, 0.76, 0); mugs(t, 0.76, 3.0, 0.9, 9);
      bench(mid(-0.4, -0.25), 2.8); bench(mid(-0.4, 1.25), 2.8);
      lockers(at('s', 0, 0.24), 7);
      stove(at('w', 1.9, 0.34), 3.9);
      shelves(at('w', -1.9, 0.19), 1.8, 2.1);
      wallArt(at, 'e', 2.1, 1.25, 'notice', 1.35, 0.52);
      const c = at('s', 3.55, 0.35); crate(c, 0, 0, 0, 0.6); sack(c, 0, 0.6, 0);
      rug(mid(2.6, -0.2, 1), 2.0, 1.1, '#5a2e28');
    }, [[-1.6, 0.5, 0.95], [1.2, 0.5, 0.95]]);
    room(-43, 52, 'camp', PLANK, ({ at, mid, glow }) => {
      glow('s', 1.25, 0.8, 0.5, 4, 0.6);
      bunk(at('e', -1.85, 0.46), 1.95); bunk(at('e', 1.85, 0.46), 1.95);
      stove(at('s', 1.15, 0.34), 4.2);
      lockers(at('s', -1.8, 0.24), 4);
      const t = mid(-1.2, -0.4); table(t, 1.0, 0.8, 0.76); lantern(t, 0, 0.76, 0); mugs(t, 0.76, 1.0, 0.8, 3);
      bench(mid(-1.2, -1.05), 0.9); bench(mid(-1.2, 0.25), 0.9);
      wallArt(at, 'e', 0, 2.35, 'map', 0.6, 0.45);
      const c = at('n', 2.3, 0.3); crate(c, 0, 0, 0, 0.55);
    }, [[0, 0, 0.9]]);
    room(-58, 40, 'camp', PLANK, ({ at, mid }) => {
      shelves(at('n', -1.6, 0.19), 2.2, 2.1); shelves(at('n', 1.6, 0.19), 2.2, 2.1);
      shelves(at('w', -0.9, 0.19), 1.5, 2.1);
      const s = at('w', 1.6, 0.35); for (let k = 0; k < 3; k++) for (let i = 0; i < 2; i++) sack(s, (i - 0.5) * 0.56, k * 0.2, 0); s.solid(0, 0, 1.1, 0.4, 0.62);
      const c = mid(-0.5, -0.1); crate(c, 0, 0, 0, 0.75); crate(c, 0.05, 0.75, 0, 0.5); crate(c, 0.8, 0, 0.1, 0.55);
      const b = at('s', -2.1, 0.3); b.rod([0, 0, 0], [0, 0.9, 0], 0.32, '#3a4a5a', 11); b.rod([0, 0.9, 0], [0, 1.1, 0], 0.08, '#30363a', 7, 'small'); b.solid(0, 0, 0.65, 0.65, 0.95);
      wallArt(at, 's', 2.15, 1.25, 'notice', 1.15, 0.45);
    }, [[0.6, 0.4, 0.8]]);

    // ===== checkpoint office =====
    room(2, 64, 'check', PLANK, ({ at, mid, glow, y }) => {
      glow('w', 0, 0.9, 1.2, 3, 0.45); glow('n', 1.35, 0.6, 0.5, 3, 0.6);
      const t = at('w', 0, 0.4); table(t, 2.0, 0.75, 0.76);
      [-0.72, 0.1].forEach((u, i) => { t.box(u, 0.76, -0.2, 0.22, 0.03, 0.16, IRON, 'small'); t.box(u, 0.79, -0.23, 0.05, 0.12, 0.04, IRON, 'small'); t.box(u, 0.9, -0.22, 0.62, 0.4, 0.04, IRON); t.art(i ? 'paper' : 'screen', u, 0.93, -0.195, 0.56, 0.34, true); });
      t.box(-0.35, 0.76, 0.14, 0.46, 0.025, 0.16, '#23262a', 'small');
      t.box(0.72, 0.76, -0.12, 0.38, 0.22, 0.24, '#30352e'); for (let k = 0; k < 4; k++) t.box(0.6 + k * 0.08, 0.86, 0.005, 0.035, 0.035, 0.01, k % 2 ? '#48e070' : '#ffb030', 'glow');
      [[0.45, 0.17], [0.75, 0.2]].forEach(([u, w]) => t.art('paper', u, 0.762, w, 0.001, 0.001));
      [[0.4, 0.14], [0.68, 0.2]].forEach(([u, w]) => t.box(u, 0.762, w, 0.2, 0.006, 0.27, '#ddd8ca', 'small'));
      const c = mid(-0.6, 0.15, 3); c.box(0, 0.45, 0, 0.5, 0.09, 0.5, '#23262a'); c.box(0, 0.6, -0.23, 0.46, 0.58, 0.08, '#23262a'); c.rod([0, 0.08, 0], [0, 0.45, 0], 0.035, STEEL, 7); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; c.rod([0, 0.08, 0], [Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3], 0.025, IRON, 5, 'small'); } c.solid(0, 0, 0.5, 0.5, 0.9);
      wallArt(at, 'w', -1.4, 1.2, 'map', 0.95, 0.85);
      wallArt(at, 'w', 1.45, 1.3, 'notice', 0.9, 0.5);
      lockers(at('n', -1.4, 0.24), 2);
      const h = at('n', 1.35, 0.22); h.box(0, 0.06, 0, 0.7, 0.55, 0.28, '#5a5e60'); for (let k = 0; k < 5; k++) h.box(0, 0.14 + k * 0.08, 0.145, 0.56, 0.035, 0.012, '#ff6a20', 'glow'); h.solid(0, 0, 0.7, 0.3, 0.62);
    }, [[0, 0, 0.55, true, 0.6]]);

    // ===== construction site: the open ground floor under the slab =====
    {
      district('site');
      lamps = [];
      const y = height(59, 12);
      [[56.9, 10.2], [61.4, 13.8]].forEach(([x, z]) => lamps.push({ x, y: y + 1.9, z, r: 7, k: 0.95 }));
      const at = (x, z, turn) => place(x, y, z, turn);
      // a poured floor under the slab, stopping short of the road
      for (let x = 55.8; x < 62.2; x += 0.8) for (let z = 8.8; z < 15.9; z += 0.8) D.rough.quad([x, y + 0.02, z + 0.8], [x + 0.8, y + 0.02, z + 0.8], [x + 0.8, y + 0.02, z], [x, y + 0.02, z], '#85878a');
      // portable work lights
      [[56.9, 10.2], [61.4, 13.8]].forEach(([x, z]) => {
        const f = at(x, z, 0);
        [[-0.4, -0.3], [0.4, -0.3], [0, 0.45]].forEach(([u, w]) => f.rod([u, 0, w], [0, 0.65, 0], 0.025, '#c89a1e', 5));
        f.rod([0, 0.6, 0], [0, 1.9, 0], 0.03, '#c89a1e', 6);
        [-0.18, 0.18].forEach(u => { f.box(u, 1.88, 0, 0.3, 0.22, 0.1, IRON); f.box(u, 1.9, 0.055, 0.25, 0.17, 0.012, '#fff4d8', 'glow'); f.box(u, 1.9, -0.055, 0.25, 0.17, 0.012, '#fff4d8', 'glow'); });
        f.solid(0, 0, 0.5, 0.5, 2.1);
      });
      const hat = (f, u, v, w, hex) => { f.box(u, v, w, 0.3, 0.03, 0.34, hex, 'small'); f.box(u, v + 0.03, w, 0.23, 0.09, 0.26, hex, 'small'); f.box(u, v + 0.12, w, 0.13, 0.04, 0.16, hex, 'small'); };
      const t = at(58.6, 12.2, 0); table(t, 2.0, 1.0, 0.86);
      art('plan', [t.P(-0.75, 0.864, 0.38), t.P(0.35, 0.864, 0.38), t.P(0.35, 0.864, -0.38), t.P(-0.75, 0.864, -0.38)]);
      hat(t, 0.68, 0.86, 0.1, '#e0e0da');
      [-0.28, -0.14].forEach(w => t.rod([0.45, 0.9, w - 0.1], [0.95, 0.9, w - 0.1], 0.045, '#dcd8c8', 7, 'small'));
      // unfinished partition: studs, plates and a few boards nailed on, plans pinned to them
      const p = at(58.4, 9.75, 0);
      [0.02, 2.5].forEach(v => p.box(0, v, 0, 3.6, 0.06, 0.1, '#a8844e', 'wood'));
      for (let u = -1.8; u <= 1.8; u += 0.6) p.box(u, 0.08, 0, 0.06, 2.42, 0.1, '#a8844e', 'wood');
      p.box(-0.9, 0.08, 0.055, 1.8, 2.0, 0.02, '#8f8a80');
      p.box(-0.9, 1.0, 0.07, 1.44, 1.1, 0.01, DARK, 'small'); p.art('plan', -0.9, 1.05, 0.08, 1.36, 1.0);
      p.solid(0, 0, 3.6, 0.14, 2.55);
      // tool storage
      const s = at(56.65, 13.4, 1); shelves(s, 1.9, 2.1, '#c86a1e'); ['#e8c21e', '#e8c21e', '#e0e0da', '#e07a1e'].forEach((h, i) => hat(s, -0.65 + i * 0.43, 2.07, 0, h));
      toolCabinet(at(56.65, 15.2, 1));
      // cement bags on a pallet, a plank pile, blocks and a wheelbarrow
      const c = at(61.2, 10.6, 0); c.box(0, 0, 0, 1.2, 0.12, 0.8, '#8a6a42', 'wood'); for (let k = 0; k < 4; k++) for (let i = 0; i < 2; i++) c.box((i - 0.5) * 0.56, 0.12 + k * 0.15, rnd(-0.03, 0.03), 0.54, 0.14, 0.7, k % 2 ? '#a8a49a' : '#b4afa4'); c.solid(0, 0, 1.2, 0.8, 0.72);
      lumber(at(60.2, 14.9, 1), 2.2, 4);
      const bl = at(57.6, 15.4, 0); for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - k; i++) bl.box((i - (3 - k) / 2) * 0.42, k * 0.2, 0, 0.4, 0.19, 0.2, '#8a8c8e'); bl.solid(0, 0, 1.7, 0.25, 0.8);
      const wb = at(60.6, 12.4, 1); wb.box(0, 0.35, 0, 0.9, 0.32, 0.6, '#3a5a4a'); wb.box(0, 0.67, 0, 0.8, 0.04, 0.5, '#8a8a84'); wb.rod([0.45, 0.2, -0.12], [0.45, 0.2, 0.12], 0.2, IRON, 10); [-0.22, 0.22].forEach(w => { wb.rod([0.45, 0.22, w * 0.6], [-0.85, 0.62, w], 0.025, IRON, 5); wb.rod([-0.3, 0, w], [-0.3, 0.4, w], 0.025, IRON, 5); }); wb.solid(0, 0, 1.2, 0.65, 0.7);
      // first fix: conduit along the ceiling
      [10.5, 16.5].forEach(z => D.small.rod([55.9, y + 3.14, z], [62.1, y + 3.14, z], 0.03, '#8a8e92', 5));
    }

    // ---------- turn it all into meshes ----------
    const basic = map => new THREE.MeshBasicMaterial({ map: map || null, vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
    const mats = { wood: A.mats.wood, rough: A.mats.rough, small: A.mats.rough, glow: basic(), art: basic(sheet) };
    Object.keys(districts).forEach(name => {
      const d = districts[name];
      ['wood', 'rough', 'small', 'glow', 'art'].forEach(kind => {
        const m = d[kind];
        if (!m.p.length) return;
        let mesh;
        if (kind === 'art') {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3));
          g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(m.u, 2));
          g.computeBoundingSphere();
          mesh = new THREE.Mesh(g, mats.art);
        } else mesh = m.mesh(mats[kind]);
        mesh.name = 'interior-' + name + '-' + kind;
        world.add(mesh);
        meshes.push({ mesh, far: kind === 'small' ? 45 : 110 });    // clutter goes first, furniture stays
      });
    });
  };

  const tick = eye => meshes.forEach(({ mesh, far }) => {
    const s = mesh.geometry.boundingSphere;
    mesh.visible = Math.hypot(s.center.x - eye.x, s.center.z - eye.z) - s.radius < far;
  });

  return { build, tick };
})();
