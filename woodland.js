// The snowy woodland: an abandoned northern logging settlement, built the first time you play there.
// All light is baked into vertex colours and one painted ground picture, so it costs very little to draw.

const WOODS = (() => {
  const EDGE = 86, FAR = 130, CELL = 8, NAV = 1.5;

  // ---------- repeatable randomness, so the map is the same every time ----------
  let seed = 9173;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const rnd = (a, b) => a + rand() * (b - a);
  const pick = l => l[Math.floor(rand() * l.length)];
  const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const noise = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };

  // ---------- the lie of the land ----------
  const LAKE = { x: -48, z: -46, r: 23 };
  const HILL = { x: 54, z: -50, r: 32, h: 9 };
  // places that are levelled for buildings: x, z, radius
  const FLAT = [[0, -6, 30], [24, 24, 15], [-52, 48, 15], [8, 66, 12], [62, 18, 17], [-66, 3, 11], [6, -68, 8], [-14, -72, 7]];
  const height = (x, z) => {
    let h = (noise(x / 23 + 7, z / 23 + 3) - 0.5) * 3.4 + (noise(x / 9, z / 9) - 0.5) * 0.8;
    h += HILL.h * smooth(1 - Math.hypot(x - HILL.x, z - HILL.z) / HILL.r);
    h += 2.8 * smooth(1 - Math.hypot(x + 30, z - 12) / 17) + 2.4 * smooth(1 - Math.hypot(x - 36, z - 55) / 16);
    FLAT.forEach(f => { h *= smooth((Math.hypot(x - f[0], z - f[1]) - f[2]) / 10); });
    const lake = smooth((Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r) / 9);
    h = h * lake - 0.35 * (1 - lake);
    const out = Math.max(Math.abs(x), Math.abs(z)) - EDGE;       // the land climbs away past the boundary
    return out > 0 ? h + out * 0.16 * noise(x / 17, z / 17) + out * 0.05 : h;
  };

  const ROADS = [
    [[8, 100], [8, 66], [7, 44], [3, 28], [-2, 12], [-2, 7]],
    [[-2, 12], [-16, 18], [-30, 28], [-52, 44]],
    [[3, 28], [20, 13], [38, 13], [62, 18], [100, 22]],
    [[-2, 10], [-22, 4], [-22, -16], [-10, -36], [4, -50], [8, -66], [3, -100]],
    [[-22, -16], [-30, -28]],
    [[-30, 28], [-48, 14], [-66, 7]],
    [[4, -50], [26, -40], [44, -46], [52, -50]]
  ];
  const roadDistance = (x, z) => {
    let best = 99;
    ROADS.forEach(r => {
      for (let i = 1; i < r.length; i++) {
        const [ax, az] = r[i - 1], [bx, bz] = r[i], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
    });
    return best;
  };

  const SPAWNS = [[-72, 70], [-30, 72], [38, 74], [72, 62], [78, 30], [74, -16], [76, -74], [34, -74], [-6, -82], [-44, -76], [-76, -72],
    [-78, -20], [-77, 30], [-30, 46], [30, 44], [38, -18]];

  // ---------- what stops bullets and bodies ----------
  let boxes = [], grid = new Map();
  let breakable = [], treeList = [], fallen = [], gone = [], lastTri = null;
  let faces = new Map();          // the triangles of everything built, by square of ground
  const FINE = 2;
  const solid = mesh => {
    const g = mesh.geometry, p = g.attributes.position, x = g.index;
    mesh.updateMatrixWorld(true);
    for (let k = 0, n = x ? x.count : p.count; k < n; k += 3) {
      const t = [];
      t.mesh = mesh; t.v = k;
      for (let c = 0; c < 3; c++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, x ? x.getX(k + c) : k + c).applyMatrix4(mesh.matrixWorld);
        t.push(v.x, v.y, v.z);
      }
      for (let i = Math.floor(Math.min(t[0], t[3], t[6]) / FINE); i <= Math.floor(Math.max(t[0], t[3], t[6]) / FINE); i++)
        for (let j = Math.floor(Math.min(t[2], t[5], t[8]) / FINE); j <= Math.floor(Math.max(t[2], t[5], t[8]) / FINE); j++) {
          const key = i * 1000 + j;
          if (!faces.has(key)) faces.set(key, []);
          faces.get(key).push(t);
        }
    }
  };
  // ---------- walking against the real shapes ----------
  const STEP_UP = 0.4;                                  // anything lower than this you step onto
  // the part of a triangle between two heights, seen from above
  const slice = (t, low, high) => {
    let poly = [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
    for (const [edge, sign] of [[low, 1], [high, -1]]) {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[1] - edge) * sign, db = (b[1] - edge) * sign;
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, edge, a[2] + (b[2] - a[2]) * k]); }
      }
      poly = out;
      if (!poly.length) break;
    }
    return poly;
  };
  // how upright a triangle is: 1 is flat like a floor, 0 is a wall
  const level = t => {
    const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    return Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
  };
  // move a round body of radius r out of anything it overlaps between the two heights
  const clear = (x, z, low, high, r) => {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const away = (cx, cz, keep) => {
        const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
        if (d >= keep || d < 1e-5) return;
        x = cx + dx / d * keep; z = cz + dz / d * keep; moved = true;
      };
      for (let i = Math.floor((x - r) / FINE); i <= Math.floor((x + r) / FINE); i++)
        for (let j = Math.floor((z - r) / FINE); j <= Math.floor((z + r) / FINE); j++) {
          const list = faces.get(i * 1000 + j);
          if (!list) continue;
          for (let n = 0; n < list.length; n++) {
            const t = list[n];
            if (Math.max(t[1], t[4], t[7]) < low || Math.min(t[1], t[4], t[7]) > high) continue;
            if (Math.min(t[0], t[3], t[6]) > x + r || Math.max(t[0], t[3], t[6]) < x - r || Math.min(t[2], t[5], t[8]) > z + r || Math.max(t[2], t[5], t[8]) < z - r) continue;
            if (level(t) > 0.7) continue;               // floors and gentle roofs do not push you sideways
            const poly = slice(t, low, high);
            let best = Infinity, bx = 0, bz = 0;
            for (let k = 0; k < poly.length; k++) {
              const a = poly[k], b = poly[(k + 1) % poly.length], ex = b[0] - a[0], ez = b[2] - a[2];
              const s = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[2]) * ez) / (ex * ex + ez * ez || 1)));
              const px = a[0] + ex * s, pz = a[2] + ez * s, d = Math.hypot(x - px, z - pz);
              if (d < best) { best = d; bx = px; bz = pz; }
            }
            if (best < r) away(bx, bz, r);
          }
        }
      const list = grid.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL));
      if (list) list.forEach(b => { if (b.r && !b.leaf && b.y1 > low && b.y0 < high) away((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.r + r); });
      if (!moved) break;
    }
    return { x: x, z: z };
  };
  // go from one spot to another in small steps, sliding along whatever is in the way
  const walk = (from, to, feet, tall, r) => {
    const low = feet + STEP_UP, high = feet + Math.max(STEP_UP + 0.15, tall);
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.08));
    const sx = (to.x - from.x) / steps, sz = (to.z - from.z) / steps;
    let x = from.x, z = from.z;
    for (let k = 0; k < steps; k++) { const p = clear(x + sx, z + sz, low, high, r); x = p.x; z = p.z; }
    return { x: Math.max(-EDGE, Math.min(EDGE, x)), z: Math.max(-EDGE, Math.min(EDGE, z)) };
  };
  // what you are standing on: the ground, or a floor, step or deck no more than a step above your feet
  const floor = (x, z, feet) => {
    let best = height(x, z);
    const list = faces.get(Math.floor(x / FINE) * 1000 + Math.floor(z / FINE));
    if (list) for (let n = 0; n < list.length; n++) {
      const t = list[n];
      if (Math.max(t[1], t[4], t[7]) <= best || Math.min(t[1], t[4], t[7]) > feet + STEP_UP) continue;
      const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, v = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d;
      if (u < 0 || v < 0 || u + v > 1 || level(t) <= 0.7) continue;
      const y = u * t[1] + v * t[4] + (1 - u - v) * t[7];
      if (y > best && y <= feet + STEP_UP) best = y;
    }
    return best;
  };
  // ---------- what the destruction system needs ----------
  const removeFaces = (box, mesh, dead) => {
    for (let i = Math.floor(box.min.x / FINE); i <= Math.floor(box.max.x / FINE); i++)
      for (let j = Math.floor(box.min.z / FINE); j <= Math.floor(box.max.z / FINE); j++) {
        const key = i * 1000 + j, list = faces.get(key);
        if (!list) continue;
        gone.push([key, list.filter(t => t.mesh === mesh && dead.has(t.v))]);
        faces.set(key, list.filter(t => !(t.mesh === mesh && dead.has(t.v))));
      }
  };
  const trunkAt = p => treeList.find(t => !t.dead && Math.hypot(p.x - t.x, p.z - t.z) < 0.14 * t.s + 0.05 && p.y > t.trunk.y0 && p.y < t.trunk.y1);
  const trunksNear = (p, r) => treeList.filter(t => !t.dead && Math.hypot(p.x - t.x, p.z - t.z) < r && Math.abs(p.y - t.trunk.y0) < 6);
  const fell = (t, dir) => {
    t.dead = true;
    [t.trunk, t.boughs].forEach(b => { b.was = [b.y0, b.y1]; b.y0 = b.y1 = -999; });
    boxes3 = null;
    const group = TREES.fell(t);
    if (!group) return;
    const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    fallen.push({ tree: t, group: group, axis: new THREE.Vector3(flat.z, 0, -flat.x), t: 0 });
    while (fallen.length > 8) TREES.clear(fallen.shift().group);
  };
  const restore = () => {
    gone.reverse().forEach(([key, list]) => faces.set(key, (faces.get(key) || []).concat(list)));
    gone = [];
    fallen.forEach(f => TREES.clear(f.group));
    fallen = [];
    treeList.forEach(t => {
      if (t.dead) { t.dead = false; [t.trunk, t.boughs].forEach(b => { b.y0 = b.was[0]; b.y1 = b.was[1]; }); TREES.stand(t); }
      t.hp = t.max;
    });
    boxes3 = null;
  };
  // how far along the line it crosses a triangle, or Infinity
  const strikes = (o, d, t) => {
    const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
    const px = d.y * bz - d.z * by, py = d.z * bx - d.x * bz, pz = d.x * by - d.y * bx, det = ax * px + ay * py + az * pz;
    if (Math.abs(det) < 1e-9) return Infinity;
    const sx = o.x - t[0], sy = o.y - t[1], sz = o.z - t[2], u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) return Infinity;
    const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) return Infinity;
    const far = (bx * qx + by * qy + bz * qz) / det;
    return far >= 0 ? far : Infinity;
  };
  const collide = (x0, y0, z0, x1, y1, z1) => {
    const b = { x0, y0, z0, x1, y1, z1 };
    boxes.push(b);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = i * 1000 + j;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
  };
  const blocked = (x, z, r) => {
    r = r || 0.25;
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return true;
    const y = height(x, z);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const list = grid.get(i * 1000 + j);
        if (list && list.some(b => !b.leaf && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && b.y1 > y + 0.35 && b.y0 < y + 1.7
          && (!b.r || Math.hypot(x - (b.x0 + b.x1) / 2, z - (b.z0 + b.z1) / 2) < b.r + r))) return true;
      }
    return false;
  };
  // distance to the first solid thing or the ground along a line, or Infinity
  const ray = (o, d, len, sight) => {
    lastTri = null;
    let best = Infinity;
    const slab = b => {
      if (b.leaf ? !sight : !b.r) return;           // walls and the rest are tested triangle by triangle below
      if (b.r) {                                   // a round trunk
        const cx = (b.x0 + b.x1) / 2 - o.x, cz = (b.z0 + b.z1) / 2 - o.z, a = d.x * d.x + d.z * d.z;
        if (a < 1e-9) return;
        const mid = (cx * d.x + cz * d.z) / a, miss = Math.hypot(cx - d.x * mid, cz - d.z * mid);
        if (miss > b.r) return;
        const hit = mid - Math.sqrt((b.r * b.r - miss * miss) / a), y = o.y + d.y * hit;
        if (hit >= 0 && hit < Math.min(len, best) && y > b.y0 && y < b.y1) best = hit;
        return;
      }
      let lo = 0, hi = Math.min(len, best);
      for (const [p, v, a, c] of [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.y1], [o.z, d.z, b.z0, b.z1]]) {
        if (Math.abs(v) < 1e-8) { if (p < a || p > c) return; continue; }
        let t0 = (a - p) / v, t1 = (c - p) / v;
        if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
        if (t0 > lo) lo = t0;
        if (t1 < hi) hi = t1;
        if (lo > hi) return;
      }
      if (b.leaf && (lo < 1.6 || lo > len - 1.6)) return;      // boughs right beside either of you do not hide
      best = lo;
    };
    let i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL), t = 0;
    const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1;
    const dx = Math.abs(CELL / (d.x || 1e-9)), dz = Math.abs(CELL / (d.z || 1e-9));
    let nx = ((i + (d.x > 0 ? 1 : 0)) * CELL - o.x) / (d.x || 1e-9), nz = ((j + (d.z > 0 ? 1 : 0)) * CELL - o.z) / (d.z || 1e-9);
    for (let n = 0; n < 80 && t <= len && t <= best; n++) {
      const list = grid.get(i * 1000 + j);
      if (list) list.forEach(slab);
      if (nx < nz) { t = nx; nx += dx; i += si; } else { t = nz; nz += dz; j += sj; }
    }
    {                                           // the triangles, walked in smaller squares so there are few to try in each
      let i = Math.floor(o.x / FINE), j = Math.floor(o.z / FINE), t = 0;
      const dx = Math.abs(FINE / (d.x || 1e-9)), dz = Math.abs(FINE / (d.z || 1e-9));
      let nx = ((i + (d.x > 0 ? 1 : 0)) * FINE - o.x) / (d.x || 1e-9), nz = ((j + (d.z > 0 ? 1 : 0)) * FINE - o.z) / (d.z || 1e-9);
      for (let n = 0; n < 200 && t <= len && t <= best; n++) {
        const shapes = faces.get(i * 1000 + j);
        if (shapes) for (let k = 0; k < shapes.length; k++) { const hit = strikes(o, d, shapes[k]); if (hit < best && hit <= len) { best = hit; lastTri = shapes[k]; } }
        if (nx < nz) { t = nx; nx += dx; i += si; } else { t = nz; nz += dz; j += sj; }
      }
    }
    for (let s = 0.4; s < Math.min(len, best); s += 1) {
      if (o.y + d.y * s < height(o.x + d.x * s, o.z + d.z * s)) { best = s; lastTri = null; break; }
    }
    return best <= len ? best : Infinity;
  };
  const sees = (a, b) => {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, l = Math.hypot(d.x, d.y, d.z) || 1;
    d.x /= l; d.y /= l; d.z /= l;
    return ray(a, d, l - 0.3, true) === Infinity;
  };

  // ---------- route finding for the bots ----------
  const N = Math.floor(EDGE * 2 / NAV);
  let open = null;
  const toCell = v => Math.max(0, Math.min(N - 1, Math.floor((v + EDGE) / NAV)));
  const at = c => -EDGE + (c + 0.5) * NAV;
  const makeNav = () => {
    const free = new Uint8Array(N * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) free[i * N + j] = blocked(at(i), at(j), 0.3) ? 0 : 1;
    // keep only the ground you can actually walk to from the middle of the road
    open = new Uint8Array(N * N);
    const stack = [toCell(8) * N + toCell(44)];
    open[stack[0]] = 1;
    while (stack.length) {
      const c = stack.pop(), i = Math.floor(c / N), j = c % N;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => {
        const k = (i + a) * N + j + b;
        if (i + a >= 0 && i + a < N && j + b >= 0 && j + b < N && free[k] && !open[k]) { open[k] = 1; stack.push(k); }
      });
    }
  };
  const nearestOpen = (x, z) => {
    const i = toCell(x), j = toCell(z);
    for (let r = 0; r < 8; r++)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++)
        if (open[(i + a) * N + j + b]) return (i + a) * N + j + b;
    return null;
  };
  const path = (fx, fz, tx, tz) => {                 // A*, returns a list of [x, z]
    const start = nearestOpen(fx, fz), goal = nearestOpen(tx, tz);
    if (start === null || goal === null) return [];
    const came = new Int32Array(N * N).fill(-1), cost = new Float32Array(N * N).fill(1e9), heap = [[0, start]];
    cost[start] = 0;
    const gi = Math.floor(goal / N), gj = goal % N;
    const push = e => { heap.push(e); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[k] = heap[p]; k = p; } heap[k] = e; };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (!heap.length) return top;
      let k = 0;
      for (;;) {
        let c = k * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[k] = heap[c]; k = c;
      }
      heap[k] = last;
      return top;
    };
    while (heap.length) {
      const c = pop()[1];
      if (c === goal) break;
      const i = Math.floor(c / N), j = c % N;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const k = (i + a) * N + j + b;
        if (i + a < 0 || i + a >= N || j + b < 0 || j + b >= N || !open[k]) continue;
        if (a && b && (!open[(i + a) * N + j] || !open[i * N + j + b])) continue;
        const g = cost[c] + (a && b ? 1.414 : 1);
        if (g >= cost[k]) continue;
        cost[k] = g;
        came[k] = c;
        push([g + Math.hypot(i + a - gi, j + b - gj), k]);
      }
    }
    const out = [];
    for (let c = goal; c !== start && c >= 0 && came[c] >= 0; c = came[c]) out.push([at(Math.floor(c / N)), at(c % N)]);
    return out.reverse();
  };

  // ---------- drawing ----------
  const C = {};
  const colour = hex => C[hex] || (C[hex] = new THREE.Color(hex));
  const SUN = { x: -0.5, y: 0.65, z: 0.57 };
  const light = (nx, ny, nz) => 0.34 + 0.27 * Math.max(0, ny) + 0.27 * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z) - 0.1 * Math.max(0, -ny);

  class Mass {
    constructor() { this.p = []; this.c = []; this.u = []; this.s = []; this.ranges = []; this.deep = 0; }
    // everything made inside one call is one breakable piece
    part(make) {
      const from = this.p.length / 3;
      this.deep++;
      make();
      if (!--this.deep) this.ranges.push([from, this.p.length / 3]);
    }
    tri(a, b, c, hex, shade) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const k = light(nx, ny, nz), col = colour(hex);
      [a, b, c].forEach((p, i) => {
        const s = k * (shade ? shade[i] : 1);
        this.p.push(p[0], p[1], p[2]);
        this.c.push(col.r * s, col.g * s, col.b * s);
        this.s.push(SNOWY.includes(hex) ? 1 : 0);
        if (Math.abs(ny) > 0.7) this.u.push(p[0] / 2, p[2] / 2);
        else if (Math.abs(nx) > Math.abs(nz)) this.u.push(p[2] / 2, p[1] / 2);
        else this.u.push(p[0] / 2, p[1] / 2);
      });
    }
    quad(a, b, c, d, hex, shade) {
      if (!this.deep) {          // a big sheet on its own (roofing, decking) is cut into sections that break one by one
        const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        const n = Math.min(12, Math.ceil(len(a, b) / 1.6)), m = Math.min(12, Math.ceil(len(a, d) / 1.6));
        const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
        const P = (i, j) => mix(mix(a, b, i / n), mix(d, c, i / n), j / m);
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) this.part(() => this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), hex));
        return;
      }
      this.tri(a, b, c, hex, shade && [shade[0], shade[1], shade[2]]);
      this.tri(a, c, d, hex, shade && [shade[0], shade[2], shade[3]]);
    }
    // a box by its centre; darker toward its foot
    box(x, y, z, w, h, d, hex, ry, top) {
      if (!this.deep) {          // a long wall or floor is built from blocks, so that you can knock holes in it
        const count = s => s > 1.8 ? Math.min(14, Math.ceil(s / 1.25)) : 1, nx = count(w), ny = count(h), nz = count(d);
        const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
          const a = (i + 0.5) / nx * w - w / 2, b = (k + 0.5) / nz * d - d / 2;
          this.part(() => this.box(x + a * c + b * s, y - h / 2 + (j + 0.5) * h / ny, z - a * s + b * c, w / nx, h / ny, d / nz, hex, ry, top));
        }
        return;
      }
      const cs = Math.cos(ry || 0), sn = Math.sin(ry || 0);
      const P = (a, b, c) => [x + a * w / 2 * cs + c * d / 2 * sn, y + b * h / 2, z - a * w / 2 * sn + c * d / 2 * cs];
      const s = h > 0.5 ? [0.72, 0.72, 1, 1] : null;
      this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), hex, s);
      this.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), hex, s);
      this.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), hex, s);
      this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), hex, s);
      this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), top || hex);
      this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), hex);
    }
    // a round bar from a to b
    rod(a, b, r, hex, sides, end) {
      if (!this.deep) return this.part(() => this.rod(a, b, r, hex, sides, end));
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u);
      const n = sides || 7, ring = p => Array.from({ length: n }, (_, i) => {
        const t = i / n * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
        return [p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s];
      });
      const A = ring(a), B = ring(b);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.quad(A[i], A[j], B[j], B[i], hex);
        this.tri(B[i], B[j], b, end || hex);
        this.tri(A[j], A[i], a, end || hex);
      }
    }
    mesh(material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
      g.setAttribute('snow', new THREE.Float32BufferAttribute(this.s, 1));
      g.computeBoundingSphere();
      g.userData.ranges = this.ranges;
      return new THREE.Mesh(g, material);
    }
  }

  // Snow.glb is a picture (a PNG under another name) of a ball of snow. Its middle is cut out, evened up and
  // made to repeat, and then laid over everything snowy. Mid grey changes nothing, so the map still works without it.
  const SNOWY = ['#d6dde4', '#aab2ba', '#b9c3cb', '#c9d0d8'];
  let snowGrain = null;
  const loadSnow = () => {
    const N = 256, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, N, N);
    snowGrain = new THREE.CanvasTexture(c);
    snowGrain.wrapS = snowGrain.wrapT = THREE.RepeatWrapping;
    snowGrain.anisotropy = 4;
    fetch('Snow.glb').then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => createImageBitmap(b)).then(img => {
      const side = Math.round(img.width * 0.58), from = (img.width - side) / 2;
      const grey = blur => {
        const k = document.createElement('canvas');
        k.width = k.height = N;
        const x = k.getContext('2d');
        if (blur) {                       // the soft light across the ball, to be divided out
          const s = document.createElement('canvas');
          s.width = s.height = 12;
          s.getContext('2d').drawImage(img, from, from, side, side, 0, 0, 12, 12);
          x.imageSmoothingQuality = 'high';
          x.drawImage(s, 0, 0, N, N);
        } else x.drawImage(img, from, from, side, side, 0, 0, N, N);
        return x.getImageData(0, 0, N, N).data;
      };
      const sharp = grey(false), soft = grey(true), flat = new Float32Array(N * N);
      let mean = 0, spread = 0;
      for (let i = 0; i < N * N; i++) { flat[i] = sharp[i * 4] - soft[i * 4]; mean += flat[i] / (N * N); }
      for (let i = 0; i < N * N; i++) spread += (flat[i] - mean) * (flat[i] - mean) / (N * N);
      const gain = 38 / (Math.sqrt(spread) || 1), out = g.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        // blend with a copy shifted half way round, so the edges meet
        let v = 0, total = 0;
        [[0, 0], [N / 2, 0], [0, N / 2], [N / 2, N / 2]].forEach(([ox, oy]) => {
          const a = (x + ox) % N, b = (y + oy) % N, w = Math.max(0.001, Math.sin(Math.PI * (a + 0.5) / N) * Math.sin(Math.PI * (b + 0.5) / N));
          const q = w * w;
          v += (flat[b * N + a] - mean) * q;
          total += q * q;
        });
        const p = Math.max(0, Math.min(255, 128 + v / Math.sqrt(total) * gain)), i = (y * N + x) * 4;
        out.data[i] = out.data[i + 1] = out.data[i + 2] = p;
        out.data[i + 3] = 255;
      }
      g.putImageData(out, 0, 0);
      snowGrain.needsUpdate = true;
    }).catch(e => console.warn('Snow.glb could not be read', e));
  };
  // lay the grain on by where a point is in the world, at two sizes so the repeat does not show
  const snowed = (material, isGround) => {
    material.onBeforeCompile = shader => {
      shader.uniforms.snowGrain = { value: snowGrain };
      shader.vertexShader = (isGround ? '' : 'attribute float snow;\nvarying float vSnow;\n') + 'varying vec3 vSnowAt;\n' +
        shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n w = instanceMatrix * w;\n#endif\n vSnowAt = (modelMatrix * w).xyz; }' + (isGround ? '' : '\n vSnow = snow;'));
      shader.fragmentShader = 'uniform sampler2D snowGrain;\nvarying vec3 vSnowAt;\n' + (isGround ? '' : 'varying float vSnow;\n') +
        shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' +
          '{ vec2 q = vSnowAt.xz + vSnowAt.y * vec2(0.71, 0.63);\n' +
          '  float n = (texture2D(snowGrain, q / 2.6).r - 0.5) * 1.0 + (texture2D(snowGrain, q.yx / 13.0).r - 0.5) * 0.6;\n' +
          (isGround ? '  float m = smoothstep(0.2, 0.44, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));\n' : '  float m = vSnow;\n') +
          '  diffuseColor.rgb *= 1.0 + n * m; }');
    };
    material.customProgramCacheKey = () => isGround ? 'snow-ground' : 'snow-things';
    return material;
  };

  const picture = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const speckle = (g, w, h, n, tones, a, b) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = pick(tones);
      g.fillRect(rand() * w, rand() * h, rnd(a, b), rnd(a, b));
    }
  };
  const grain = kind => {
    const t = picture(256, 256, (g, w, h) => {
      g.fillStyle = '#e8e8e8';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, 3000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.18)', 'rgba(40,30,20,0.09)'], 1, 5);
      if (kind === 'plank') {
        for (let x = 0; x < w; x += 32) {
          g.fillStyle = 'rgba(0,0,0,' + rnd(0, 0.22) + ')'; g.fillRect(x, 0, 32, h);
          g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, 0, 2, h);
          for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x + rnd(4, 28), rnd(0, h), 1.5, rnd(20, 90)); }
        }
      } else if (kind === 'metal') {
        for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 0, 6, h); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 7, 0, 3, h); }
        for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(120,62,30,' + rnd(0.1, 0.35) + ')'; g.fillRect(rnd(0, w), rnd(0, h), rnd(3, 14), rnd(8, 50)); }
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };

  // the ground seen from above: snow, slush, mud, ice, tracks and baked tree shadows
  const paintGround = trees => {
    const S = 2048, k = S / (FAR * 2), px = v => (v + FAR) * k;
    return picture(S, S, g => {
      g.fillStyle = '#b4bdca';
      g.fillRect(0, 0, S, S);
      const blot = (x, z, r, col) => {
        const gr = g.createRadialGradient(px(x), px(z), 0, px(x), px(z), r * k);
        gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
        g.fillStyle = gr;
        g.fillRect(px(x) - r * k, px(z) - r * k, r * 2 * k, r * 2 * k);
      };
      for (let i = 0; i < 1400; i++) blot(rnd(-FAR, FAR), rnd(-FAR, FAR), rnd(2, 9), pick(['rgba(232,238,244,0.55)', 'rgba(146,158,174,0.35)', 'rgba(205,212,222,0.5)']));
      // bare earth and dead grass showing through
      for (let i = 0; i < 650; i++) {
        const x = rnd(-EDGE, EDGE), z = rnd(-EDGE, EDGE);
        blot(x, z, rnd(0.6, 2.8), pick(['rgba(78,66,52,0.7)', 'rgba(92,84,62,0.65)', 'rgba(58,52,44,0.6)']));
        g.strokeStyle = 'rgba(140,122,82,0.75)';
        g.lineWidth = 1;
        for (let n = 0; n < 16; n++) { const a = px(x + rnd(-1.4, 1.4)), b = px(z + rnd(-1.4, 1.4)); g.beginPath(); g.moveTo(a, b); g.lineTo(a + rnd(-3, 3), b - rnd(2, 7)); g.stroke(); }
      }
      // dirty melting snow round the works
      FLAT.forEach(f => { for (let i = 0; i < f[2] * 3; i++) blot(f[0] + rnd(-f[2], f[2]) * 0.8, f[1] + rnd(-f[2], f[2]) * 0.8, rnd(1, 4), pick(['rgba(104,98,90,0.45)', 'rgba(74,68,60,0.35)', 'rgba(140,142,146,0.4)'])); });
      const line = (pts, width, col, off) => {
        g.strokeStyle = col; g.lineWidth = width * k; g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        pts.forEach(([x, z], i) => {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
          g[i ? 'lineTo' : 'moveTo'](px(x - dz / l * (off || 0)), px(z + dx / l * (off || 0)));
        });
        g.stroke();
      };
      ROADS.forEach(r => {
        line(r, 6.4, 'rgba(150,152,156,0.75)');
        line(r, 4.4, 'rgba(104,98,92,0.9)');
        [-0.95, 0.95].forEach(o => { line(r, 0.62, '#4d463f', o); line(r, 0.16, 'rgba(190,196,204,0.5)', o + 0.42); line(r, 0.1, '#332e29', o); });
        line(r, 0.5, 'rgba(190,196,204,0.45)');
      });
      for (let i = 0; i < 2600; i++) {
        const r = pick(ROADS), n = 1 + Math.floor(rand() * (r.length - 1)), t = rand();
        blot(r[n - 1][0] + (r[n][0] - r[n - 1][0]) * t + rnd(-2.6, 2.6), r[n - 1][1] + (r[n][1] - r[n - 1][1]) * t + rnd(-2.6, 2.6), rnd(0.15, 0.7), pick(['rgba(52,46,40,0.55)', 'rgba(205,210,218,0.5)']));
      }
      // trails of footprints
      for (let w = 0; w < 46; w++) {
        let x = rnd(-70, 70), z = rnd(-70, 70), a = rnd(0, 6.28);
        for (let i = 0; i < 44; i++) {
          a += rnd(-0.22, 0.22); x += Math.cos(a) * 0.62; z += Math.sin(a) * 0.62;
          const s = i % 2 ? 0.17 : -0.17;
          g.fillStyle = 'rgba(92,102,120,0.6)';
          g.beginPath(); g.ellipse(px(x - Math.sin(a) * s), px(z + Math.cos(a) * s), 0.17 * k, 0.09 * k, a, 0, 6.29); g.fill();
        }
      }
      // the frozen lake
      g.save();
      g.beginPath();
      for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.283, r = LAKE.r + (noise(i * 0.7, 3) - 0.5) * 5; g.lineTo(px(LAKE.x + Math.cos(a) * r), px(LAKE.z + Math.sin(a) * r)); }
      g.fillStyle = '#6f8396'; g.fill(); g.clip();
      for (let i = 0; i < 90; i++) blot(LAKE.x + rnd(-22, 22), LAKE.z + rnd(-22, 22), rnd(1, 6), pick(['rgba(40,62,82,0.6)', 'rgba(205,218,228,0.55)', 'rgba(120,145,165,0.5)']));
      g.strokeStyle = 'rgba(220,232,240,0.5)'; g.lineWidth = 1.2;
      for (let i = 0; i < 50; i++) {
        let x = LAKE.x + rnd(-20, 20), z = LAKE.z + rnd(-20, 20), a = rnd(0, 6.28);
        g.beginPath(); g.moveTo(px(x), px(z));
        for (let j = 0; j < 6; j++) { a += rnd(-0.6, 0.6); x += Math.cos(a) * 1.4; z += Math.sin(a) * 1.4; g.lineTo(px(x), px(z)); }
        g.stroke();
      }
      g.restore();
      speckle(g, S, S, 26000, ['rgba(255,255,255,0.35)', 'rgba(70,84,104,0.16)', 'rgba(60,52,44,0.18)'], 1, 3);
      // shade under every tree
      trees.forEach(t => blot(t.x + 0.8 * t.s, t.z - 0.9 * t.s, 2.7 * t.s, 'rgba(38,50,70,0.5)'));
    });
  };

  // ---------- trees ----------
  const treeShape = () => {
    const m = new Mass(), top = [0, 8.4, 0];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.283, c = (i + 1) / 6 * 6.283;
      m.tri([Math.cos(a) * 1.9, 1.4, Math.sin(a) * 1.9], top, [Math.cos(c) * 1.9, 1.4, Math.sin(c) * 1.9], '#3a4844');
    }
    return m.mesh(null).geometry;
  };

  let world = null;
  const chunks = [];                               // trees in squares: close ones in full, distant ones simple
  const detail = [];                               // small things, dropped when they are far off
  let ground = null;

  const build = game => {
    seed = 9173;
    boxes = []; grid = new Map(); faces = new Map(); breakable = []; fallen = []; gone = [];
    world = new THREE.Group();
    world.visible = false;
    loadSnow();
    const flat = map => snowed(new THREE.MeshBasicMaterial({ map: map, vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
    const mats = { wood: flat(grain('plank')), metal: flat(grain('metal')), rough: flat(grain('rough')) };
    const masses = {};
    // one mesh per district and surface, so whatever is behind you is never drawn
    let district = 'sawmill';
    const M = kind => { const k = district + '|' + kind; return masses[k] || (masses[k] = new Mass()); };
    const wood = () => M('wood'), metal = () => M('metal'), rough = () => M('rough');
    const small = () => M('small');
    const SNOW = '#d6dde4';

    // a solid block standing on the ground (or lifted by y)
    const block = (kind, x, z, w, h, d, hex, y, top) => {
      const base = height(x, z) + (y || 0);
      M(kind).box(x, base + h / 2, z, w, h, d, hex, 0, top);
      collide(x - w / 2, base, z - d / 2, x + w / 2, base + h, z + d / 2);
    };
    const roof = (x, z, w, d, y, rise, alongX, hex) => {
      const m = metal(), o = 0.5, hw = w / 2 + o, hd = d / 2 + o;
      const P = (a, b, c) => alongX ? [x + a, y + b, z + c] : [x + c, y + b, z + a];
      const L = alongX ? hw : hd, S = alongX ? hd : hw;
      [-1, 1].forEach(s => {
        m.quad(P(-L, 0, s * S), P(L, 0, s * S), P(L, rise, 0), P(-L, rise, 0), hex || '#4a4038');
        const eave = rise * 0.07 + 0.06;          // the snow lies on top of the sheeting all the way down
        rough().quad(P(-L, eave, s * S * 0.93), P(L, eave, s * S * 0.93), P(L, rise + 0.06, 0), P(-L, rise + 0.06, 0), SNOW);
        wood().tri(P(s * (L - o), 0, -(S - o)), P(s * (L - o), 0, S - o), P(s * (L - o), rise * 0.94, 0), '#4b3d31');
        for (let i = -L + 0.4; i < L; i += 0.7) small().rod(P(i, 0, s * S), P(i, -rnd(0.1, 0.35), s * S), 0.02, '#c8d8e6', 4);   // icicles
      });
      collide(x - w / 2, y + rise * 0.35, z - d / 2, x + w / 2, y + rise * 0.55, z + d / 2);
    };
    // a wall along x or z with doorways [from,to] and windows [from,to,'w'] measured along it
    const wall = (alongX, x, z, len, h, holes, hex) => {
      const base = height(x, z), t = 0.25;
      const piece = (a, b, y0, y1) => {
        if (b - a < 0.05) return;
        const c = (a + b) / 2;
        const cx = alongX ? x + c : x, cz = alongX ? z : z + c, w = alongX ? b - a : t, d = alongX ? t : b - a;
        wood().box(cx, base + (y0 + y1) / 2, cz, w, y1 - y0, d, hex);
        collide(cx - w / 2, base + y0, cz - d / 2, cx + w / 2, base + y1, cz + d / 2);
      };
      let from = -len / 2;
      (holes || []).forEach(([a, b, win]) => {
        piece(from, a, 0, h);
        if (win) { piece(a, b, 0, 1.05); piece(a, b, 2.25, h); } else piece(a, b, 2.6, h);
        [a, b].forEach(e => small().box(alongX ? x + e : x, base + (win ? 1.65 : 1.3), alongX ? z : z + e, alongX ? 0.14 : 0.34, win ? 1.3 : 2.6, alongX ? 0.34 : 0.14, '#2b221c'));
        if (win) small().box(alongX ? x + (a + b) / 2 : x, base + 1.09, alongX ? z : z + (a + b) / 2, alongX ? b - a : 0.4, 0.09, alongX ? 0.4 : b - a, SNOW);
        from = b;
      });
      piece(from, len / 2, 0, h);
    };
    // a walk-in building; doors is a string of the sides with a doorway: n s e w
    const rooms = [];                                  // furnished by interiors.js
    const house = (x, z, w, d, h, doors, hex, rise, extra) => {
      const base = height(x, z), cut = {};
      const holes = (side, len) => {
        if (extra && extra[side]) return cut[side] = extra[side];
        const list = [];
        if (doors.includes(side)) list.push([-1.3, 1.3]);
        const gap = Math.max(2.8, len / 4);
        if (len > 6) { list.unshift([-gap - 0.6, -gap + 0.6, 'w']); list.push([gap - 0.6, gap + 0.6, 'w']); }
        else if (!doors.includes(side)) list.push([-0.6, 0.6, 'w']);
        return cut[side] = list;
      };
      wall(true, x, z - d / 2, w, h, holes('n', w), hex);
      wall(true, x, z + d / 2, w, h, holes('s', w), hex);
      wall(false, x - w / 2, z, d, h, holes('w', d), hex);
      wall(false, x + w / 2, z, d, h, holes('e', d), hex);
      [-1, 1].forEach(a => [-1, 1].forEach(b => wood().box(x + a * w / 2, base + h / 2, z + b * d / 2, 0.34, h, 0.34, '#33281f')));
      rough().box(x, base + 0.02, z, w, 0.05, d, '#4a4139');
      roof(x, z, w, d, base + h, rise || 1.5, w >= d);
      rooms.push({ x, z, w, d, h, base, rise: rise || 1.5, holes: cut });
    };

    // nothing gathers snow or grows grass under a roof
    const indoors = (x, z) => rooms.some(r => Math.abs(x - r.x) < r.w / 2 + 0.2 && Math.abs(z - r.z) < r.d / 2 + 0.2) || (x > 55.7 && x < 62.3 && z > 8.7 && z < 16);
    const barrel = (x, z, hex) => { const y = height(x, z); metal().rod([x, y, z], [x, y + 1, z], 0.38, hex, 9, '#5a5a5c'); if (!indoors(x, z)) rough().box(x, y + 1.02, z, 0.55, 0.05, 0.55, SNOW, 0.7); collide(x - 0.38, y, z - 0.38, x + 0.38, y + 1, z + 0.38); };
    const crate = (x, z, s) => block('wood', x, z, s, s, s, '#6b5236', 0, indoors(x, z) ? undefined : SNOW);
    const stack = (x, z, len, rows, alongX) => {       // timber stacked for hauling
      const y = height(x, z), r = 0.31;
      for (let row = 0; row < rows; row++)
        for (let i = 0; i < rows + 1 - row; i++) {
          const o = (i - (rows - row) / 2) * r * 2.05, h = y + r + row * r * 1.75, j = rnd(-0.25, 0.25), hex = pick(['#5a4330', '#4d3a2a', '#66503a']);
          const a = alongX ? [x - len / 2 + j, h, z + o] : [x + o, h, z - len / 2 + j], b = alongX ? [x + len / 2 + j, h, z + o] : [x + o, h, z + len / 2 + j];
          wood().rod(a, b, r, hex, 8, '#a8865c');
        }
      const wide = (rows + 1) * r * 2.05, high = r + (rows - 1) * r * 1.75 + r;
      if (!indoors(x, z)) rough().box(x, y + high + 0.02, z, alongX ? len : wide * 0.4, 0.07, alongX ? wide * 0.4 : len, SNOW);
      [-1, 1].forEach(a => [-1, 1].forEach(b => { const px = x + (alongX ? a * len * 0.35 : b * wide / 2), pz = z + (alongX ? b * wide / 2 : a * len * 0.35); small().rod([px, y, pz], [px, y + high, pz], 0.07, '#33281f', 5); }));
      collide(x - (alongX ? len : wide) / 2, y, z - (alongX ? wide : len) / 2, x + (alongX ? len : wide) / 2, y + high, z + (alongX ? wide : len) / 2);
    };
    const log = (x, z, len, alongX, r) => {           // a fallen trunk
      const y = height(x, z) + r * 0.8, a = alongX ? [x - len / 2, y, z] : [x, y, z - len / 2], b = alongX ? [x + len / 2, y, z] : [x, y, z + len / 2];
      wood().rod(a, b, r, '#46362a', 8, '#8d6f4c');
      rough().box(x, y + r * 0.92, z, alongX ? len * 0.85 : r, 0.08, alongX ? r : len * 0.85, SNOW);
      collide(x - (alongX ? len / 2 : r), y - r, z - (alongX ? r : len / 2), x + (alongX ? len / 2 : r), y + r, z + (alongX ? r : len / 2));
    };
    const rock = (x, z, r, tall, keep) => {
      const y = height(x, z), n = 8, rings = [[1, -0.2], [0.92, 0.35], [0.62, 0.75], [0.22, 1]], turn = rand() * 6;
      const pts = rings.map(([rr, hh], k) => Array.from({ length: n }, (_, i) => {
        const a = i / n * 6.283 + turn + k * 0.3, j = 0.75 + rand() * 0.45;
        return [x + Math.cos(a) * r * rr * j, y + hh * r * (tall || 0.9) * (k ? 0.8 + rand() * 0.35 : 1), z + Math.sin(a) * r * rr * j];
      }));
      const m = rough(), crown = [x, y + r * (tall || 0.9) * 1.08, z];
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const hex = k === 2 ? SNOW : pick(['#55585e', '#484b51', '#63666b']);
        m.tri(pts[k][j], pts[k][i], pts[k + 1][i], k === 2 ? SNOW : hex);
        m.tri(pts[k][j], pts[k + 1][i], pts[k + 1][j], k === 1 && i % 2 ? '#aab2ba' : hex);
      }
      for (let i = 0; i < n; i++) m.tri(pts[3][(i + 1) % n], pts[3][i], crown, SNOW);
      if (r > 0.6 && !keep) { collide(x - r * 0.82, y - 0.5, z - r * 0.82, x + r * 0.82, y + r * (tall || 0.9) * 0.9, z + r * 0.82); boxes[boxes.length - 1].r = r * 0.82; }
    };
    const wheel = (x, y, z, alongX) => metal().rod(alongX ? [x, y, z - 0.18] : [x - 0.18, y, z], alongX ? [x, y, z + 0.18] : [x + 0.18, y, z], 0.55, '#17181a', 10, '#3a3632');
    // an abandoned truck; dir is +1 or -1 along x (alongX) or z
    const truck = (x, z, alongX, dir, load, hex) => {
      const y = height(x, z);
      const B = (m, a, h, b, len, tall, wide, col, top) => m.box(alongX ? x + a * dir : x + b, y + h, alongX ? z + b : z + a * dir, alongX ? len : wide, tall, alongX ? wide : len, col, 0, top);
      const body = hex || '#3f4a3c';
      B(metal(), 2.3, 1.75, 0, 1.7, 1.7, 2.4, body);
      B(metal(), 3.45, 1.35, 0, 0.9, 0.9, 2.1, body, SNOW);
      B(rough(), 2.25, 2.68, 0, 1.75, 0.16, 2.45, SNOW);
      B(small(), 3.15, 2.1, 0, 0.06, 0.6, 2.1, '#1c2630');
      [-1.21, 1.21].forEach(s => B(small(), 2.4, 2.1, s, 0.9, 0.55, 0.05, '#1c2630'));
      B(metal(), -0.8, 0.95, 0, 5, 0.25, 2.3, '#4a3a2e');
      B(small(), 3.95, 0.9, 0, 0.16, 0.3, 2.4, '#2a2a2a');
      [2.9, -1.2, -2.5].forEach(a => [-1.15, 1.15].forEach(b => wheel(alongX ? x + a * dir : x + b, y + 0.55, alongX ? z + b : z + a * dir, alongX)));
      if (load) for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
        const o = (i - (3 - row) / 2) * 0.56, h = y + 1.36 + row * 0.47;
        wood().rod(alongX ? [x - 3.2 * dir, h, z + o] : [x + o, h, z - 3.2 * dir], alongX ? [x + 1.2 * dir, h, z + o] : [x + o, h, z + 1.2 * dir], 0.27, '#564130', 7, '#a8865c');
      }
      else [-1.12, 1.12].forEach(b => B(wood(), -0.8, 1.45, b, 5, 0.75, 0.1, '#55452f', SNOW));
      const mid = 0.4 * dir, w = alongX ? 7.4 : 2.5, d = alongX ? 2.5 : 7.4;
      collide((alongX ? x + mid : x) - w / 2, y, (alongX ? z : z + mid) - d / 2, (alongX ? x + mid : x) + w / 2, y + (load ? 2.5 : 1.8), (alongX ? z : z + mid) + d / 2);
    };
    const container = (x, z, alongX, hex, y) => {
      const w = alongX ? 6.1 : 2.45, d = alongX ? 2.45 : 6.1;
      block('metal', x, z, w, 2.5, d, hex, y || 0, SNOW);
    };

    // ===== A. the sawmill =====
    house(0, -6, 26, 14, 5.6, 'nsew', '#5b493a', 2.8);
    [-7, 7].forEach(x => { wall(false, x, -9.6, 6.6, 3, [], '#4e3f32'); });
    block('metal', -1.5, -6, 5.5, 0.95, 1.3, '#4d5357'); metal().rod([-1.5, 1.1, -6.1], [-1.5, 1.1, -5.9], 0.95, '#8c8f93', 16);
    block('metal', 3.5, -8.5, 1.8, 1.9, 1.6, '#6a4a32'); stack(9.5, -2.5, 4.2, 2, true); crate(-10.5, -10.5, 1.2); crate(-9.2, -10.8, 0.8); crate(11, -11, 1.3);
    barrel(-11.5, -2, '#7a3a2a'); barrel(-11.4, -3, '#3a4a5a'); block('wood', -10, -6, 0.9, 0.9, 3.2, '#5a4632');
    house(20.5, -5, 9, 8, 3.4, 'wsn', '#52463c', 1.4);
    house(-4, -27, 15, 9, 4.2, 'nsw', '#4c4138', 1.8);
    crate(-8, -28, 1.4); crate(-6.4, -28.6, 1.1); crate(0, -26, 1.5); barrel(1.5, -29.5, '#6a5a2a');
    // the boiler chimney
    { const y = height(-19, -13); for (let i = 0; i < 9; i++) metal().rod([-19, y + i * 1.7, -13], [-19, y + (i + 1) * 1.7, -13], 1.05 - i * 0.055, i % 2 ? '#6a3a2e' : '#7a4535', 12);
      metal().rod([-19, y + 15.3, -13], [-19, y + 15.8, -13], 0.66, '#1c1a19', 12); collide(-20.1, y, -14.1, -17.9, y + 15, -11.9); }
    block('wood', -17, -5, 5, 2.8, 4.5, '#55402f', 0, SNOW);
    // the gantry crane over the loading side
    [[14.5, 5], [19.5, 5], [14.5, -16], [19.5, -16]].forEach(([x, z]) => { block('metal', x, z, 0.4, 8.4, 0.4, '#3a2f2a'); small().rod([x, 0.2, z], [17, 8, z], 0.07, '#4a3a30', 4); });
    [14.5, 19.5].forEach(x => { metal().box(x, 8.6, -5.5, 0.4, 0.5, 23, '#6a4a2a'); for (let z = -16; z <= 5; z += 2.1) small().rod([x, 8.8, z], [x, 9.9, z + 1.05], 0.05, '#3a2f2a', 4); small().box(x, 9.9, -5.5, 0.1, 0.1, 22, '#3a2f2a'); });
    metal().box(17, 8.5, -2, 5.4, 0.45, 1, '#7a5a22'); small().rod([17, 8.3, -2], [17, 4.5, -2], 0.04, '#222222', 4); wood().rod([14.8, 4.3, -2], [19.2, 4.3, -2], 0.35, '#564130', 8, '#a8865c');
    // loading platform and the yard's clutter
    block('wood', -8, 5.2, 7, 0.9, 2.6, '#55432f', 0, '#8a8078'); [-10, -8, -6].forEach(x => crate(x, 5, 0.55));
    stack(-3, 13, 4, 3, true); stack(12, 9, 4.5, 2, true); container(-24, -2, false, '#6a3b2c');
    truck(9, 16, true, -1, true); truck(-14, -18, false, 1, false, '#55493a');
    [[6, 6], [6.8, 6.3], [22, 6], [-14, 8], [22.5, -14]].forEach(([x, z], i) => barrel(x, z, i % 2 ? '#5a3a2a' : '#384450'));
    for (let i = 0; i < 110; i++) { const x = rnd(-22, 24), z = rnd(-22, 14); if (Math.abs(x) > 13.5 || z > 2 || z < -14) (i % 2 ? small().box(x, height(x, z) + 0.05, z, rnd(0.1, 0.9), 0.08, rnd(0.05, 0.3), pick(['#5a4330', '#3c3a38', '#7a4a2a', '#6a6a68']), rnd(0, 3)) : rock(x, z, rnd(0.08, 0.22), 0.6, true)); }

    // ===== the log yard: medium-range lanes =====
    district = 'yard';
    [[18, 22, 7, 3], [30, 20, 6, 3], [20, 31, 6, 2], [33, 30, 7, 3], [25, 38, 5, 2]].forEach(([x, z, l, r]) => stack(x, z, l, r, true));
    stack(39, 24, 6, 3, false); stack(12, 30, 5, 2, false);
    truck(26, 26, true, 1, true, '#4a4438'); crate(14, 22, 1.1); barrel(34, 24, '#6a3a2a'); container(40, 38, true, '#2f4a52');

    // ===== B. the logging camp =====
    district = 'camp';
    house(-56, 54, 8, 6, 3, 'ne', '#5a4836'); house(-43, 52, 6, 6, 2.9, 'nw', '#4e4034'); house(-58, 40, 6, 5, 2.8, 'es', '#55442f');
    [[-46, 40], [-66, 52]].forEach(([x, z]) => { const y = height(x, z); [-1.6, 1.6].forEach(a => [-1.2, 1.2].forEach(b => small().rod([x + a, y, z + b], [x + a, y + 2 - b * 0.2, z + b], 0.07, '#3a2e24', 5))); rough().quad([x - 2, y + 2.35, z - 1.5], [x + 2, y + 2.35, z - 1.5], [x + 2, y + 1.85, z + 1.5], [x - 2, y + 1.85, z + 1.5], '#4d5a46'); crate(x, z, 0.9); });
    barrel(-50, 47, '#4a2a20'); log(-48, 46, 3.4, false, 0.28); stack(-68, 42, 4, 2, false); truck(-36, 40, false, 1, false, '#4a3a30');
    log(-52, 62, 5, true, 0.35); crate(-52, 50, 0.8);

    // ===== C. the road checkpoint =====
    district = 'check';
    house(2, 64, 4, 4.5, 2.8, 'es', '#5f5c52', 0.9, { n: [[-0.8, 0.8, 'w']], e: [[-2.0, -1.42, 'w'], [-1.3, 1.3], [1.42, 2.0, 'w']] });
    { const y = height(5.5, 61); metal().rod([4.8, y, 61], [4.8, y + 1.2, 61], 0.16, '#55585c', 8); for (let i = 0; i < 10; i++) metal().rod([4.8 + i * 0.46, y + 1.2 + i * 0.28, 61], [5.26 + i * 0.46, y + 1.48 + i * 0.28, 61], 0.08, i % 2 ? '#d8d4cc' : '#9a2f26', 6); collide(4.6, y, 60.8, 5.1, y + 1.3, 61.2); }
    [[2, 58.5, 3, 0.7], [13.5, 63, 0.7, 3], [13, 71, 3, 0.7], [3, 72, 2.4, 0.7]].forEach(([x, z, w, d]) => block('rough', x, z, w, 0.95, d, '#787a7c', 0, SNOW));
    { const x = 17, z = 58, y = height(x, z);
      [-1.4, 1.4].forEach(a => [-1.4, 1.4].forEach(b => block('wood', x + a, z + b, 0.24, 5.2, 0.24, '#3c3028')));
      [-1.4, 1.4].forEach(a => { small().rod([x + a, y, z - 1.4], [x + a, y + 5, z + 1.4], 0.06, '#3c3028', 4); small().rod([x - 1.4, y, z + a], [x + 1.4, y + 5, z + a], 0.06, '#3c3028', 4); });
      wood().box(x, y + 5.2, z, 3.6, 0.2, 3.6, '#4a3c30'); [-1.7, 1.7].forEach(a => { wood().box(x + a, y + 5.85, z, 0.12, 1.1, 3.5, '#55452f'); wood().box(x, y + 5.85, z + a, 3.5, 1.1, 0.12, '#55452f'); });
      roof(x, z, 3.4, 3.4, y + 7.3, 0.9, true); [-1.6, 1.6].forEach(a => [-1.6, 1.6].forEach(b => small().rod([x + a, y + 5.3, z + b], [x + a, y + 7.3, z + b], 0.06, '#3c3028', 4))); }
    truck(13, 50, false, -1, false, '#454c38'); barrel(0, 60, '#3a4a3a'); barrel(12, 74, '#5a3a2a'); crate(16, 68, 1.3); container(-6, 74, false, '#4a4e52');

    // ===== F. the abandoned construction site =====
    district = 'site';
    { const y = height(62, 14);
      [-6, 0, 6].forEach(a => [-5, 5].forEach(b => { block('rough', 62 + a, 14 + b, 0.55, 6.6, 0.55, '#6f7174'); for (let i = 0; i < 3; i++) small().rod([62 + a - 0.15 + i * 0.15, y + 6.6, 14 + b], [62 + a - 0.15 + i * 0.15, y + 7.4 + rand() * 0.4, 14 + b], 0.02, '#6a3a28', 4); }));
      rough().box(59, y + 3.35, 14, 6.6, 0.3, 10.6, '#77797c', 0, SNOW); collide(55.7, y + 3.2, 8.7, 62.3, y + 3.5, 19.3);
      block('rough', 65, 9, 5.5, 2.4, 0.3, '#808286', 0, SNOW); block('rough', 59, 19, 4, 1.15, 0.3, '#808286', 0, SNOW); block('rough', 68.2, 16, 0.3, 2.6, 4, '#75777a', 0, SNOW); }
    container(54, 26, true, '#6a3428'); container(54, 26, true, '#2f4552', 2.5); container(68, 28, false, '#6a5a28'); container(74, 12, false, '#3a5040'); container(52, 6, false, '#55585c');
    [[60, 27], [61.4, 27.6], [66, 22]].forEach(([x, z], i) => barrel(x, z, i % 2 ? '#6a3a2a' : '#3f4b55'));
    for (let i = 0; i < 6; i++) metal().rod([62 + (i % 3) * 0.7 + Math.floor(i / 3) * 0.35, height(63, 32) + 0.35 + Math.floor(i / 3) * 0.6, 30], [62 + (i % 3) * 0.7 + Math.floor(i / 3) * 0.35, height(63, 32) + 0.35 + Math.floor(i / 3) * 0.6, 35], 0.34, '#5f6468', 10, '#1c1d1f');
    collide(61.6, height(63, 32), 30, 64.4, height(63, 32) + 1.3, 35);
    { const y = height(73, 20); block('metal', 73, 20, 0.6, 13, 0.6, '#8a6a22'); metal().box(68, y + 13, 20, 14, 0.4, 0.4, '#8a6a22'); small().rod([63, y + 12.8, 20], [63, y + 7, 20], 0.03, '#222222', 4); }
    truck(48, 18, false, 1, false, '#6a5a2a');

    // ===== G. cabins out in the trees, and the lake shore =====
    district = 'west';
    house(-66, -2, 6, 5, 2.8, 'es', '#4f4032'); house(-64, 12, 5, 5, 2.7, 'ne', '#5a4936'); stack(-58, -2, 3, 2, false); barrel(-61, 7, '#4a3028');
    house(-27, -40, 4, 3.6, 2.4, 'es', '#55473a', 0.8);
    district = 'north';
    house(6, -68, 6, 5, 2.8, 'sw', '#4f4032'); house(-14, -72, 5, 4.5, 2.7, 'se', '#4a3c30'); log(-4, -66, 5, true, 0.34); crate(11, -66, 1);

    // ===== E. the rocky heights, with an old mast on top =====
    district = 'hill';
    for (let i = 0; i < 46; i++) {
      const a = rand() * 6.283, d = rnd(5, 27), x = HILL.x + Math.cos(a) * d, z = HILL.z + Math.sin(a) * d;
      if (roadDistance(x, z) > 2.6) rock(x, z, rnd(0.7, 2.4), rnd(0.7, 1.4));
    }
    [[63, -58, 3.6], [42, -62, 3], [68, -42, 2.8], [44, -30, 2.4]].forEach(([x, z, r]) => rock(x, z, r, 1.5));
    { const x = 58, z = -54, y = height(x, z);
      [-1, 1].forEach(a => [-1, 1].forEach(b => { metal().rod([x + a * 1.6, y, z + b * 1.6], [x + a * 0.35, y + 18, z + b * 0.35], 0.08, '#4a4440', 5); }));
      for (let h = 1.5; h < 18; h += 2.2) { const s = 1.6 - h / 18 * 1.25, s2 = 1.6 - (h + 2.2) / 18 * 1.25; [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].forEach(([a, b, c, d]) => small().rod([x + a * s, y + h, z + b * s], [x + c * s2, y + h + 2.2, z + d * s2], 0.035, '#4a4440', 4)); }
      small().rod([x, y + 18, z], [x, y + 21, z], 0.05, '#7a2a22', 4); collide(x - 1.5, y, z - 1.5, x + 1.5, y + 3, z + 1.5); }

    // ===== D. rocks round the frozen lake =====
    district = 'lake';
    for (let i = 0; i < 52; i++) {
      const a = i / 52 * 6.283 + rnd(-0.08, 0.08), d = LAKE.r + rnd(0.5, 5), x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d;
      if (roadDistance(x, z) > 2.5 && i % 7) rock(x, z, rnd(0.4, 1.7), rnd(0.6, 1.1));
    }
    [[-44, -40, 1.7], [-55, -52, 1.4], [-40, -54, 2]].forEach(([x, z, r]) => rock(x, z, r, 0.8));
    log(-50, -36, 4.5, true, 0.3); log(-38, -46, 4, false, 0.3);

    // ===== cover at every spawn, and along the open ground =====
    district = 'wilds';
    SPAWNS.forEach(([x, z], i) => {
      const l = Math.hypot(x, z) || 1, cx = x - x / l * 3.2, cz = z - z / l * 3.2;
      if (i % 3 === 0) log(cx, cz, 4, Math.abs(z) > Math.abs(x), 0.5);
      else if (i % 3 === 1) rock(cx, cz, 1.7, 1.1);
      else stack(cx, cz, 3.2, 2, Math.abs(z) > Math.abs(x));
    });
    const clearOf = (x, z, extra) => FLAT.every(f => Math.hypot(x - f[0], z - f[1]) > f[2] + extra) && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 3 &&
      SPAWNS.every(s => Math.hypot(x - s[0], z - s[1]) > 5) && roadDistance(x, z) > 4;
    for (let i = 0, n = 0; i < 900 && n < 120; i++) {
      const x = rnd(-82, 82), z = rnd(-82, 82);
      if (!clearOf(x, z, 0)) continue;
      n++;
      if (n % 5 === 0) log(x, z, rnd(3, 6), rand() < 0.5, rnd(0.25, 0.45));
      else if (n % 5 < 3) rock(x, z, rnd(0.7, 1.8), rnd(0.6, 1.1));
      else { const y = height(x, z); wood().rod([x, y - 0.2, z], [x, y + rnd(0.3, 0.7), z], rnd(0.22, 0.4), '#3f3127', 9, '#c9d0d8'); }
    }
    // dead brush and grass poking through the snow
    for (let i = 0, n = 0; i < 2600 && n < 750; i++) {
      const x = rnd(-84, 84), z = rnd(-84, 84);
      if (roadDistance(x, z) < 3 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r || (Math.abs(x) < 14 && z > -14 && z < 2)) continue;
      n++;
      const y = height(x, z), hex = pick(['#6a5a3e', '#4a3c2e', '#7a6a48']);
      district = 'brush' + (x > 0 ? 1 : 0) + (z > 0 ? 1 : 0);
      for (let k = 0; k < 7; k++) {
        const a = rand() * 6.283, h = rnd(0.25, 0.75), r = rnd(0.05, 0.4);
        if (!indoors(x, z)) small().tri([x - 0.02, y, z], [x + 0.02, y, z], [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r], hex);
      }
    }

    INTERIORS.build({ height, collide, Mass, picture, world, mats, rooms, ROADS, LAKE });

    Object.keys(masses).forEach(k => {
      const [place, kind] = k.split('|');
      const mesh = masses[k].mesh(kind === 'small' ? mats.rough : mats[kind]);
      if (kind === 'wood') mesh.userData.burns = true;     // a flame can set it alight
      world.add(mesh);
      if (!place.startsWith('brush')) { solid(mesh); breakable.push([mesh, kind]); }      // grass and dead brush never stop you, or a bullet
      if (kind === 'small') detail.push(mesh);
    });

    // ----- the forest -----
    const trees = [], outer = [];
    const STEP = 4.1;
    for (let x = -126; x <= 126; x += STEP) for (let z = -126; z <= 126; z += STEP) {
      const tx = x + rnd(-1.6, 1.6), tz = z + rnd(-1.6, 1.6), s = rnd(0.7, 1.5), inside = Math.abs(tx) < 85 && Math.abs(tz) < 85;
      const thick = noise(tx / 21 + 11, tz / 21 + 5);        // thickets and clearings
      if (!inside) { if (thick > 0.24 && rand() < 0.62 && roadDistance(tx, tz) > 4 && !(Math.abs(tx) < 16 && tz > 112)) outer.push({ x: tx, z: tz, s: s * 1.15 }); continue; }
      if (thick < 0.43 || rand() > (thick - 0.43) * 4 + 0.22) continue;
      if (!clearOf(tx, tz, -1)) continue;
      if (blocked(tx, tz, 1.1)) continue;
      const tree = { x: tx, z: tz, s: s, hp: 450 * s, max: 450 * s };
      trees.push(tree);
      const y = height(tx, tz);
      collide(tx - 0.14 * s, y, tz - 0.14 * s, tx + 0.14 * s, y + 8 * s, tz + 0.14 * s);
      boxes[boxes.length - 1].r = 0.14 * s;        // round, like the trunk
      tree.trunk = boxes[boxes.length - 1];
      // the boughs stop nothing but the view: bots cannot see through them any better than you can
      collide(tx - 0.9 * s, y + 1.3 * s, tz - 0.9 * s, tx + 0.9 * s, y + 5 * s, tz + 0.9 * s);
      boxes[boxes.length - 1].leaf = true;
      tree.boughs = boxes[boxes.length - 1];
    }
    treeList = trees;
    // plain stand-ins until the spruce model has loaded, then they are thrown away
    const plain = treeShape(), plainMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
    const standIn = new THREE.InstancedMesh(plain, plainMat, trees.length + outer.length), dummy = new THREE.Object3D();
    trees.concat(outer).forEach((t, i) => {
      dummy.position.set(t.x, height(t.x, t.z) - 0.15, t.z);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      standIn.setMatrixAt(i, dummy.matrix);
    });
    standIn.computeBoundingSphere();
    world.add(standIn);
    TREES.build(game, world, trees.concat(outer), height, () => { world.remove(standIn); plain.dispose(); });

    // ----- ground -----
    const map = paintGround(trees);
    ground = map.image;
    const groundMat = snowed(new THREE.MeshBasicMaterial({ map: map, vertexColors: true, toneMapped: false }), true);
    const PARTS = 4, STEPS = 32, W = FAR * 2 / PARTS;
    for (let a = 0; a < PARTS; a++) for (let b = 0; b < PARTS; b++) {
      const geo = new THREE.PlaneGeometry(W, W, STEPS, STEPS);
      geo.rotateX(-Math.PI / 2);
      geo.translate(-FAR + W * (a + 0.5), 0, -FAR + W * (b + 0.5));
      const p = geo.attributes.position, uv = geo.attributes.uv, col = [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = height(x, z);
        p.setY(i, y);
        uv.setXY(i, (x + FAR) / (FAR * 2), 1 - (z + FAR) / (FAR * 2));
        const nx = height(x - 1, z) - height(x + 1, z), nz = height(x, z - 1) - height(x, z + 1), l = Math.hypot(nx, 2, nz);
        const s = light(nx / l, 2 / l, nz / l) * 1.1;
        col.push(s * 0.9, s * 0.95, s * 1.04);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeBoundingSphere();
      world.add(new THREE.Mesh(geo, groundMat));
    }

    // ----- a heavy grey sky, mountains and falling snow -----
    const sky = picture(1024, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#3e4654'); gr.addColorStop(0.36, '#6d7686'); gr.addColorStop(0.5, '#7d8695'); gr.addColorStop(1, '#7d8695');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        g.fillStyle = pick(['rgba(165,174,188,0.10)', 'rgba(40,48,62,0.13)', 'rgba(120,130,146,0.12)']);
        g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h * 0.44), rnd(30, 130), rnd(5, 22), 0, 0, 6.29); g.fill();
      }
    });
    world.add(new THREE.Mesh(new THREE.SphereGeometry(330, 24, 16), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, toneMapped: false })));
    [[235, 46, '#6c7686'], [180, 30, '#545e6c']].forEach(([r, h, hex], n) => {
      const m = new Mass(), seg = 90, P = i => {
        const a = (i % seg) / seg * 6.283;
        return [Math.cos(a) * r, 8 + h * (0.25 + noise((i % seg) * 0.23 + n * 30, 2) * 0.9), Math.sin(a) * r, a];
      };
      for (let i = 0; i < seg; i++) {
        const a = P(i), b = P(i + 1);
        m.quad([a[0], -20, a[2]], [b[0], -20, b[2]], [b[0], b[1], b[2]], [a[0], a[1], a[2]], hex);
      }
      const mesh = m.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      const col = mesh.geometry.attributes.color, c = colour(hex);
      for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
      world.add(mesh);
    });
    // your waiting post above the southern edge stands on timber legs
    { const m = new Mass(), y = height(0, 118);
      [-4.8, 0, 4.8].forEach(x => [-3.6, 3.6].forEach(z => m.box(x, (y + 20) / 2, 118 + z, 0.45, 20 - y, 0.45, '#3c3028')));
      world.add(m.mesh(mats.wood)); }
    game.el.object3D.add(world);
    // what is inside the buildings is solid and breakable too
    world.children.slice().forEach(m => {
      const name = m.name.split('-');
      if (name[0] !== 'interior' || name[name.length - 1] === 'small' || !m.geometry.attributes.color) return;
      solid(m);
      breakable.push([m, name[name.length - 1]]);
    });
    DESTRUCT.build(breakable, world);
    makeNav();
  };

  let lodWait = 0;
  const tick = (game, dt) => {
    TREES.tick(game);
    DESTRUCT.tick(Math.min(0.05, dt));
    fallen.forEach(f => {
      if (f.t >= 1) return;
      f.t = Math.min(1, f.t + dt / 1.6);
      f.group.quaternion.setFromAxisAngle(f.axis, f.t * f.t * Math.PI / 2 * 0.96);
    });
    if (!world || !world.visible) return;
    const eye = game.el.camera.getWorldPosition(new THREE.Vector3());
    lodWait -= dt;
    if (lodWait > 0) return;
    lodWait = 0.25;
    INTERIORS.tick(eye);
    chunks.forEach(c => {
      if (!c.near) return;
      const close = Math.hypot(c.x - eye.x, c.z - eye.z) < (c.near.visible ? 52 : 46);
      c.near.visible = close;
      c.far.visible = !close;
    });
    detail.forEach(m => {
      const s = m.geometry.boundingSphere;
      m.visible = Math.hypot(s.center.x - eye.x, s.center.z - eye.z) - s.radius < 75;
    });
  };

  let boxes3 = null;
  // the black hole takes these walls and trunks away; the function it returns puts them back
  const consume = (at, radius, has) => {
    const gone = new Set(boxes.filter(b => {
      const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, tall = b.y1 - b.y0, y = tall > 4 ? b.y0 : b.y0 + tall / 2;
      return (has ? has({ x: x, y: y, z: z }) : Math.hypot(x - at.x, y - at.y, z - at.z) <= radius) && Math.max(b.x1 - b.x0, b.z1 - b.z0) <= 13 && Math.abs(x) < EDGE - 1.5 && Math.abs(z) < EDGE - 1.5;
    }));
    const all = boxes, lists = new Map(grid);
    boxes = all.filter(b => !gone.has(b));
    lists.forEach((list, k) => grid.set(k, list.filter(b => !gone.has(b))));
    const shapes = new Map(faces);
    shapes.forEach((list, k) => faces.set(k, list.filter(t => {
      const x = (t[0] + t[3] + t[6]) / 3, y = (t[1] + t[4] + t[7]) / 3, z = (t[2] + t[5] + t[8]) / 3;
      return !(has ? has({ x: x, y: y, z: z }) : Math.hypot(x - at.x, y - at.y, z - at.z) <= radius) || Math.abs(x) >= EDGE - 1.5 || Math.abs(z) >= EDGE - 1.5;
    })));
    boxes3 = null;
    return () => { boxes = all; lists.forEach((list, k) => grid.set(k, list)); shapes.forEach((list, k) => faces.set(k, list)); boxes3 = null; };
  };
  return {
    consume, root: () => world,
    EDGE, SPAWNS, LAKE, height, blocked, ray, sees, path, walk, floor, removeFaces, trunkAt, trunksNear, fell, restore, lastTri: () => lastTri,
    ready: () => !!world,
    ensure: game => { if (!world) build(game); },
    show: v => { if (world) world.visible = v; },
    tick: tick,
    groundPicture: () => ground,
    span: FAR,
    boxes3: () => boxes3 || (boxes3 = boxes.filter(b => !b.leaf).map(b => new THREE.Box3(new THREE.Vector3(b.x0, b.y0, b.z0), new THREE.Vector3(b.x1, b.y1, b.z1)))),
    openAt: (x, z) => { const i = toCell(x), j = toCell(z); return !!open[i * N + j]; }
  };
})();
