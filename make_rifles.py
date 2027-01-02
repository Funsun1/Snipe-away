"""Builds every gun model.  Run:  python make_rifles.py [name ...]   (needs numpy, pillow and scipy)

Axes: x = forward (toward the muzzle), y = up, z = right. Units are metres, real-world size.
The origin matches the game's gun entity, so the models load at scale 1.

Sizes come from the makers' data: Glock 19 185 mm long, 128 mm tall, 25.5 mm slide; Luger P08 222 mm with
a 100 mm barrel and a 55 degree grip; Desert Eagle 273 mm long, 159 mm tall; M4A1 838 mm; SVD 1225 mm
with a 620 mm barrel. Luger, Desert Eagle and M4A1 outlines are traced from side-on photographs.
"""
import io, json, math, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

BORE = 0.035      # height of the barrel line on the long guns
SCOPE = 0.096     # height of the scope line
EYE = 0.014       # how far behind the origin the eyepiece ends
PI = math.pi

# name: (colour, roughness, colour texture, bump texture, colour texture repeats per metre)
MATERIALS = {
    'Metal':     ('#43474d', 0.50, 'wear', 'grain', 9),      # parkerised / anodised
    'Brushed':   ('#a8acb0', 0.33, 'brush', None, 7),        # bare steel
    'Worn':      ('#62666c', 0.42, 'wear', None, 9),
    'Blued':     ('#3a3f49', 0.32, 'wear', None, 8),         # polished blued steel
    'Barrel':    ('#40444b', 0.38, 'brush', None, 7),        # glows when hot (rear half)
    'BarrelTip': ('#40444b', 0.38, 'brush', None, 7),        # glows a bit less
    'Polymer':   ('#55603f', 0.82, 'matte', 'grain', 11),    # rifle furniture, skins recolour it
    'Tan':       ('#8d7850', 0.76, 'matte', 'grain', 11),
    'Wood':      ('#7d4826', 0.46, 'wood', None, 5),
    'Black':     ('#14171d', 0.66, 'matte', None, 9),
    'Rubber':    ('#1a1d24', 0.90, 'matte', 'grain', 11),
    'Glass':     ('#2c5878', 0.08, None, None, 1),
    'Brass':     ('#b99445', 0.35, 'brush', None, 9),
    'Frame':     ('#23272f', 0.78, 'matte', 'grain', 11),    # pistol frames and black polymer
    'Stipple':   ('#21252c', 0.86, 'matte', 'stipple', 11),  # moulded grip texture
    'Checker':   ('#25252a', 0.60, 'matte', 'checker', 11),  # cut checkering
    'Dot':       ('#8dff8a', 0.40, None, None, 1),           # glowing sight dots
}


# ---------- textures ----------
def png(a, mode='L', size=None):
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), mode)
    if size:
        img = img.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    img.convert('RGB').save(out, 'PNG', optimize=True)
    return out.getvalue()


def soft(rng, n, cells):                          # smooth blotches that tile
    small = rng.uniform(0, 255, (cells, cells)).astype(np.uint8)
    img = Image.fromarray(np.tile(small, (3, 3)), 'L').resize((n * 3, n * 3), Image.BICUBIC)
    return np.asarray(img, float)[n:n * 2, n:n * 2] / 255 - 0.5


def texture(kind):
    rng = np.random.default_rng(sum(map(ord, kind)))
    n = 256
    if kind in ('grain', 'stipple', 'checker'):   # bump maps
        y, x = np.mgrid[0:n, 0:n] / n
        if kind == 'grain':
            h = ndimage.gaussian_filter(rng.normal(0, 1, (n, n)), 0.9, mode='wrap') * 1.5
        elif kind == 'stipple':
            k = 16
            u, v = (x * k + 0.5 * (np.floor(y * k) % 2)) % 1 - 0.5, (y * k) % 1 - 0.5
            h = np.clip(0.42 - np.hypot(u, v), 0, 0.2) * 34
        else:
            k = 14
            a, b = np.abs(((x + y) * k) % 1 - 0.5), np.abs(((x - y) * k) % 1 - 0.5)
            h = np.minimum(a, b) * 26
        gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)), (np.roll(h, -1, 0) - np.roll(h, 1, 0))
        nrm = np.dstack([-gx, gy, np.full_like(h, 2.2)])
        nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
        return png(nrm * 127.5 + 127.5, 'RGB')
    if kind == 'wood':
        y, x = np.mgrid[0:n, 0:n] / n
        wave = np.sin((y * 11 + 0.45 * np.sin(x * 2 * PI) + 0.15 * np.sin(x * 6 * PI) + 0.7 * soft(rng, n, 5)) * 2 * PI)
        streak = ndimage.gaussian_filter1d(rng.normal(0, 1, (n, n)), 14, axis=1, mode='wrap') * 60
        a = 204 + 15 * wave + streak * 1.2 + 34 * soft(rng, n, 4)
    elif kind == 'brush':
        fine = ndimage.gaussian_filter1d(rng.normal(0, 1, (n, n)), 22, axis=1, mode='wrap') * 62
        a = 220 + fine + 34 * soft(rng, n, 5) + 14 * soft(rng, n, 19)
    elif kind == 'wear':
        a = 212 + rng.normal(0, 6, (n, n)) + 46 * soft(rng, n, 4) + 26 * soft(rng, n, 15)
    else:
        a = 222 + rng.normal(0, 7, (n, n)) + 26 * soft(rng, n, 4) + 14 * soft(rng, n, 15)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'L')
    draw = ImageDraw.Draw(img)                    # scratches and nicks
    for _ in range({'wear': 70, 'brush': 50, 'wood': 14}.get(kind, 16)):
        x, y = rng.integers(0, n, 2)
        ang, length = rng.uniform(-0.6, 0.6), rng.uniform(3, 20)
        draw.line([(x, y), (x + length * math.cos(ang), y + length * math.sin(ang))], fill=int(rng.choice([255, 250, 188])))
    out = io.BytesIO()
    img.filter(ImageFilter.GaussianBlur(0.4)).convert('RGB').save(out, 'PNG', optimize=True)
    return out.getvalue()


# ---------- outlines ----------
def area(p):
    return 0.5 * sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))


def rounded(pts, r, steps=4, bevel=0.0, solid=1):
    """Round every corner of an outline. A point may carry its own radius: (x, y, r).
    Corners that the edge bevel will eat into are at least as round as the bevel, or left sharp."""
    out, k = [], len(pts)
    way = (1 if area([p[:2] for p in pts]) > 0 else -1) * solid
    for i in range(k):
        a, b, c = (np.array(pts[j % k][:2], float) for j in (i - 1, i, i + 1))
        want = pts[i][2] if len(pts[i]) > 2 else r
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        half = math.acos(max(-1, min(1, u @ v))) / 2
        if want <= 0 or half > 1.53 or half < 0.02:
            out.append(b)
            continue
        outside = way * (-u[0] * v[1] + u[1] * v[0]) > 0
        if outside and bevel:
            want = max(want, bevel * 1.12) if want > bevel * 0.45 else 0
        cut = min(want / math.tan(half), lu * 0.48, lv * 0.48)
        rad = cut * math.tan(half)
        if rad < 1e-6 or (outside and rad < bevel * 1.04):
            out.append(b)
            continue
        mid = (u + v) / np.linalg.norm(u + v)
        centre = b + mid * rad / math.sin(half)
        p0, p1 = b + u * cut - centre, b + v * cut - centre
        a0, a1 = math.atan2(p0[1], p0[0]), math.atan2(p1[1], p1[0])
        d = (a1 - a0 + PI) % (2 * PI) - PI
        n = max(1, min(steps, int(math.ceil(abs(d) / 0.35))))
        out += [centre + rad * np.array([math.cos(a0 + d * t / n), math.sin(a0 + d * t / n)]) for t in range(n + 1)]
    clean = [p for i, p in enumerate(out) if np.linalg.norm(p - out[i - 1]) > 2e-5]
    return clean


def inset(pts, d):
    """Pull an anticlockwise outline inwards (holes, clockwise, grow)."""
    out, k = [], len(pts)
    for i in range(k):
        d0, d1 = pts[i] - pts[i - 1], pts[(i + 1) % k] - pts[i]
        n0 = np.array([-d0[1], d0[0]]) / np.linalg.norm(d0)
        n1 = np.array([-d1[1], d1[0]]) / np.linalg.norm(d1)
        out.append(pts[i] + d * (n0 + n1) / max(1 + n0 @ n1, 0.35))
    return out


def triangulate(outline, holes=()):
    """Ear clipping. Returns index triples into outline + holes joined together."""
    pts = [tuple(p) for p in outline]
    loop = list(range(len(pts)))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    walls = [[tuple(p) for p in h] for h in holes]
    rings = []
    for w in walls:
        rings.append(list(range(len(pts), len(pts) + len(w))))
        pts += w
    for ring in sorted(rings, key=lambda r: -max(pts[i][0] for i in r)):      # join the rightmost hole first
        h = max(ring, key=lambda i: pts[i][0])
        def clear(i):                              # can a bridge run from the hole to this corner?
            for a, b in list(zip(loop, loop[1:] + loop[:1])) + list(zip(ring, ring[1:] + ring[:1])):
                if i in (a, b) or h in (a, b) or pts[a] == pts[i] or pts[b] == pts[i]:
                    continue
                if cross(pts[h], pts[i], pts[a]) * cross(pts[h], pts[i], pts[b]) < 0 and cross(pts[a], pts[b], pts[h]) * cross(pts[a], pts[b], pts[i]) < 0:
                    return False
            for w in walls:                        # nor may it cut through another hole
                for a, b in zip(w, w[1:] + w[:1]):
                    if {a, b} & {pts[h], pts[i]}:
                        continue
                    if cross(pts[h], pts[i], a) * cross(pts[h], pts[i], b) < 0 and cross(a, b, pts[h]) * cross(a, b, pts[i]) < 0:
                        return False
            return True
        best = min((i for i in loop if clear(i)), key=lambda i: math.dist(pts[i], pts[h]))
        at, s = loop.index(best), ring.index(h)
        loop = loop[:at + 1] + ring[s:] + ring[:s + 1] + loop[at:]
    tris, guard = [], 0
    while len(loop) > 3 and guard < 6000:
        guard += 1
        done, pick = False, None
        for i in range(len(loop)):
            a, b, c = loop[i - 1], loop[i], loop[(i + 1) % len(loop)]
            turn = cross(pts[a], pts[b], pts[c])
            if turn <= 1e-13:
                if abs(turn) <= 1e-13:
                    pick = i if pick is None else pick
                continue
            if any(cross(pts[a], pts[b], pts[q]) > -1e-14 and cross(pts[b], pts[c], pts[q]) > -1e-14 and cross(pts[c], pts[a], pts[q]) > -1e-14
                   for q in loop if pts[q] not in (pts[a], pts[b], pts[c])):
                continue
            tris.append((a, b, c))
            loop.pop(i)
            done = True
            break
        if not done:
            loop.pop(pick if pick is not None else 0)
    if len(loop) == 3:
        tris.append(tuple(loop))
    return tris


class Rifle:
    def __init__(self):
        self.parts = {}                      # (node, material) -> list of (a, b, c, tint)
        self.pivots = {}                     # node -> the point it turns about

    def tri(self, node, mat, a, b, c, tint=1.0):
        self.parts.setdefault((node, mat), []).append((a, b, c, tint))

    def skin(self, node, mat, rings, closed=True, tint=1.0):
        """Join matching rings of points into a surface."""
        k = len(rings[0])
        for r0, r1 in zip(rings, rings[1:]):
            for i in range(k if closed else k - 1):
                j = (i + 1) % k
                for a, b, c in ((r0[i], r0[j], r1[j]), (r0[i], r1[j], r1[i])):
                    if np.linalg.norm(np.cross(b - a, c - a)) > 1e-13:
                        self.tri(node, mat, a, b, c, tint)

    def _extrude(self, node, mat, outline, holes, lo, hi, bevel, place, warp, steps, tint, r, hr):
        bevel = min(bevel, (hi - lo) * 0.45)
        edge = min(bevel, 0.0035)                 # holes get a finer edge than the outside
        pts = rounded(outline, r, 4, bevel)
        if area(pts) < 0:
            pts.reverse()
        cuts = []
        for h in holes:
            h = rounded(h, hr, 4, edge, -1)
            if area(h) > 0:
                h.reverse()
            cuts.append(h)
        spots = []
        if bevel > 1e-5:
            for s in range(steps + 1):
                t = s / steps * PI / 2
                spots.append((bevel * (1 - math.sin(t)), lo + bevel * (1 - math.cos(t))))
            spots += [(d, hi - (w - lo)) for d, w in reversed(spots)]
        else:
            spots = [(0, lo), (0, hi)]
        put = lambda p, w: warp(np.array(place(p[0], p[1], w), float)) if warp else np.array(place(p[0], p[1], w), float)
        flip = np.linalg.det(np.array([place(1, 0, 0), place(0, 1, 0), place(0, 0, 1)], float) - np.array(place(0, 0, 0), float)) < 0
        loops = [pts] + cuts
        shrink = lambda k, d: inset(loops[k], d * (edge / bevel if k and bevel else 1)) if d else loops[k]
        for k in range(len(loops)):
            rings = [[put(p, w) for p in shrink(k, d)] for d, w in spots]
            self.skin(node, mat, rings[::-1] if flip else rings, tint=tint)
        for (d, w), up in ((spots[0], False), (spots[-1], True)):
            shapes = [shrink(k, d) for k in range(len(loops))]
            flat = [put(p, w) for s in shapes for p in s]
            for a, b, c in triangulate(shapes[0], shapes[1:]):
                if up == flip:
                    b, c = c, b
                self.tri(node, mat, flat[a], flat[b], flat[c], tint)

    def plate(self, node, mat, outline, w, z=0.0, bevel=0.0015, r=0.0, holes=(), hr=0.002, warp=None, steps=2, tint=1.0):
        """A side profile [(x, y), ...] with thickness w across the gun, soft edges, and optional holes."""
        self._extrude(node, mat, outline, holes, z - w / 2, z + w / 2, bevel, lambda x, y, d: (x, y, d), warp, steps, tint, r, hr)

    def bar(self, node, mat, section, x0, x1, bevel=0.001, r=0.0, holes=(), hr=0.001, warp=None, steps=1, tint=1.0):
        """A cross-section [(z, y), ...] drawn out along the gun."""
        self._extrude(node, mat, section, holes, x0, x1, bevel, lambda z, y, d: (d, y, z), warp, steps, tint, r, hr)

    def box(self, node, mat, x0, x1, y0, y1, w, z=0.0, bevel=0.0008, tint=1.0, warp=None):
        b = min(bevel, (x1 - x0) * 0.3, (y1 - y0) * 0.3, w * 0.3)
        self.plate(node, mat, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], w, z, b, tint=tint, steps=1, warp=warp)

    def both(self, node, mat, x0, x1, y0, y1, half, depth=0.001, bevel=0.0003):
        for z in (-half, half):
            self.box(node, mat, x0, x1, y0, y1, depth, z, bevel)

    def lathe(self, node, mat, profile, y=BORE, z=0.0, seg=24, flute=None, tint=1.0):
        """Turned parts along the gun: [(x, radius), ...] from back to front."""
        rings = []
        for x, r in profile:
            ring = []
            for i in range(seg):
                t = 2 * PI * i / seg
                rr = r * (flute(x, t) if flute else 1)
                ring.append(np.array([x, y + rr * math.cos(t), z + rr * math.sin(t)]))
            rings.append(ring)
        self.skin(node, mat, rings, tint=tint)

    def turned(self, node, mat, p0, p1, profile, seg=16, tint=1.0):
        """The same along any line; profile is [(distance, radius), ...]."""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        d = (p1 - p0) / np.linalg.norm(p1 - p0)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        rings = [[p0 + d * s + r * (math.cos(2 * PI * i / seg) * u + math.sin(2 * PI * i / seg) * v) for i in range(seg)] for s, r in profile]
        self.skin(node, mat, rings, tint=tint)

    def rod(self, node, mat, p0, p1, r, seg=12, soft_end=0.0006, tint=1.0):
        length = math.dist(p0, p1)
        e = min(soft_end, r * 0.5, length * 0.3)
        self.turned(node, mat, p0, p1, [(0, 0), (0, r - e), (e, r), (length - e, r), (length, r - e), (length, 0)], seg, tint)

    def path(self, node, mat, pts, r, seg=8, w=None):
        """A bent rod through points in the gun's middle plane."""
        pts = [np.array((*p, 0.0) if len(p) == 2 else p, float) for p in pts]
        rings = []
        for i, p in enumerate(pts):
            d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            side = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])
            n = np.cross(side, d)
            rings.append([p + math.cos(2 * PI * k / seg) * n * r + math.sin(2 * PI * k / seg) * side * (w or r) for k in range(seg)])
        ends = [[pts[0]] * seg] + rings + [[pts[-1]] * seg]
        self.skin(node, mat, ends)

    def loft(self, node, mat, rows, power=2.6, seg=20, cap=True, tint=1.0):
        """A rounded grip: rows of (front point, back point, half width), from top to bottom."""
        rings = []
        for front, back, half in rows:
            f, b = np.array(front, float), np.array(back, float)
            mid, arm = (f + b) / 2, (f - b) / 2
            ring = []
            for i in range(seg):
                t = 2 * PI * i / seg
                c, s = math.cos(t), math.sin(t)
                u, v = math.copysign(abs(c) ** (2 / power), c), math.copysign(abs(s) ** (2 / power), s)
                ring.append(np.array([*(mid + arm * u), half * v]))
            rings.append(ring)
        if cap:
            rings = [[sum(rings[0]) / seg] * seg] + rings + [[sum(rings[-1]) / seg] * seg]
        self.skin(node, mat, rings, tint=tint)

    # ----- shared parts -----
    def screw(self, x, y, half, r=0.0036, node='body', mat='Worn', slot=True):
        for s in (-1, 1):
            self.turned(node, mat, (x, y, s * (half - 0.001)), (x, y, s * (half + 0.001)), [(0, r), (0.0016, r), (0.002, r * 0.75), (0.002, 0)], 12)
            if slot:
                self.turned(node, 'Black', (x, y, s * half), (x, y, s * (half + 0.0011)), [(0, r * 0.45), (0.00108, r * 0.45), (0.0011, 0)], 6)

    def pin(self, x, y, half, r=0.0022, node='body', mat='Worn'):
        self.screw(x, y, half, r, node, mat, False)

    def rail(self, x0, x1, base, half=0.0106, node='body', mat='Metal', down=False):
        """Picatinny rail, 10 mm pitch. base is where it meets the gun."""
        s = -1 if down else 1
        y = lambda d: base + s * d
        self.bar(node, mat, [(-half * 0.74, y(-0.001)), (half * 0.74, y(-0.001)), (half * 0.74, y(0.0042)), (-half * 0.74, y(0.0042))], x0, x1, 0)
        sec = [(-half * 0.74, y(0.0038)), (-half, y(0.0062)), (-half * 0.82, y(0.0088)), (half * 0.82, y(0.0088)), (half, y(0.0062)), (half * 0.74, y(0.0038))]
        n = int((x1 - x0 + 0.0047) / 0.01)
        start = x0 + ((x1 - x0) - (n * 0.01 - 0.0047)) / 2
        for i in range(n):
            self.bar(node, mat, sec, start + i * 0.01, start + i * 0.01 + 0.0053, 0.0004)

    def side_rail(self, x0, x1, y, half, mat='Tan'):
        for s in (-1, 1):
            n = int((x1 - x0) / 0.01)
            self.box('body', mat, x0, x1, y - 0.0078, y + 0.0078, 0.005, s * (half - 0.0015), 0)
            for i in range(n):
                self.box('body', mat, x0 + i * 0.01, x0 + i * 0.01 + 0.0053, y - 0.0104, y + 0.0104, 0.0045, s * (half + 0.0025), 0.0008)

    def scope(self, front, objective=0.029, body='Black', turret=0.0135, tube=0.0155, mounts=None, bases=0.0605):
        """A rifle scope: rubber eyepiece (the game's lens sits just inside it), turrets, objective bell, rings."""
        s, y = 'scope', SCOPE
        self.lathe(s, body, [(-EYE + 0.006, 0.0212), (-EYE - 0.001, 0.0212), (-EYE - 0.002, 0.0245), (-EYE + 0.001, 0.0262), (0.012, 0.0262), (0.0125, 0.0252), (0.016, 0.0252),
                             (0.0165, 0.0262), (0.034, 0.0258), (0.052, tube + 0.001), (0.056, tube)], y, seg=28)
        for i in range(18):                                                   # grip ribs on the focus ring
            t = 2 * PI * i / 18
            self.rod(s, body, (0.019, y + 0.0258 * math.cos(t), 0.0258 * math.sin(t)), (0.031, y + 0.0252 * math.cos(t), 0.0252 * math.sin(t)), 0.0012, 5)
        bell = front - 0.085
        self.lathe(s, body, [(0.056, tube), (0.064, tube), (0.064, tube + 0.0018), (0.071, tube + 0.0018), (0.071, tube), (bell, tube), (bell + 0.045, objective - 0.001),
                             (bell + 0.052, objective), (front - 0.003, objective), (front, objective - 0.001), (front, objective - 0.003), (front - 0.012, objective - 0.0035)], y, seg=28)
        self.lathe(s, 'Glass', [(front - 0.012, objective - 0.0035), (front - 0.0095, objective * 0.5), (front - 0.009, 0)], y, seg=28)
        mid = (0.071 + bell) / 2
        self.lathe(s, body, [(mid - 0.021, tube), (mid - 0.017, tube + 0.0035), (mid + 0.017, tube + 0.0035), (mid + 0.021, tube)], y, seg=28)
        knurl = lambda d, t: 1
        for p0, p1 in (((mid, y + tube, 0), (mid, y + tube + 0.03, 0)), ((mid, y, tube), (mid, y, tube + 0.026)), ((mid, y, -tube), (mid, y, -tube - 0.016))):
            length = math.dist(p0, p1)
            self.turned(s, body, p0, p1, [(0, turret), (0.006, turret), (0.007, turret - 0.0015), (0.009, turret - 0.0015), (0.01, turret), (length - 0.001, turret), (length, turret - 0.001), (length, 0)], 20)
            d = (np.array(p1) - np.array(p0)) / length
            u = np.array([0, 0, 1.0]) if abs(d[1]) > 0.9 else np.array([0, 1.0, 0])
            v = np.array([1.0, 0, 0])
            for i in range(16):
                t = 2 * PI * i / 16
                a = np.array(p0) + (math.cos(t) * u + math.sin(t) * v) * turret
                self.rod(s, body, a + d * 0.011, a + d * (length - 0.0015), 0.0009, 4)
        for x in mounts or (0.083, bell - 0.012):                              # rings and bases
            self.lathe(s, 'Metal', [(x - 0.01, tube), (x - 0.01, tube + 0.0038), (x - 0.009, tube + 0.0045), (x + 0.009, tube + 0.0045), (x + 0.01, tube + 0.0038), (x + 0.01, tube)], y, seg=28)
            self.plate(s, 'Metal', [(x - 0.0095, bases), (x + 0.0095, bases), (x + 0.0095, y - tube * 0.6), (x - 0.0095, y - tube * 0.6)], 0.021, 0, 0.001)
            self.plate(s, 'Metal', [(x - 0.009, y - 0.005), (x + 0.009, y - 0.005), (x + 0.009, y + 0.005), (x - 0.009, y + 0.005)], tube * 2 + 0.018, 0, 0.0012)
            for z in (-1, 1):
                for dx in (-0.005, 0.005):
                    self.rod(s, 'Worn', (x + dx, y + 0.004, z * (tube + 0.006)), (x + dx, y + 0.0062, z * (tube + 0.006)), 0.0018, 8)
            self.rod(s, 'Worn', (x, bases + 0.005, 0.009), (x, bases + 0.005, 0.0155), 0.0045, 6)

    def guard(self, outer, hole, w=0.0115, mat='Metal', r=0.01):
        self.plate('body', mat, outer, w, 0, 0.0016, r, [hole], 0.011)

    def trigger(self, x, y, mat='Worn', h=0.026, lean=0.004):
        """A curved trigger; (x, y) is where it leaves the frame."""
        pts = [(x - 0.001, y + 0.006), (x - 0.002, y - h * 0.25), (x - 0.0035, y - h * 0.5), (x - 0.003 + lean * 0.2, y - h * 0.78), (x + lean, y - h)]
        self.path('body', mat, pts, 0.0022, 8, 0.0034)

    def lips(self, x0, x1, top, w, gap, slope=0.0, mat='Worn'):
        """Feed lips: ledges turned in from both walls, leaving a slot `gap` wide over the top cartridge."""
        width = w / 2 - gap / 2 - 0.0002
        for z in (-1, 1):
            self.plate('magazine', mat, [(x0, top), (x1 - 0.004, top + slope), (x1 - 0.012, top + slope + 0.0045), (x0 + 0.002, top + 0.0045)], width, z * (gap / 2 + width / 2), 0.0004)

    def pocket(self, mat, front, back, w, depth, corner, lean_front=0.0, lean_back=0.0, tint=1.0):
        """The open top of a magazine: a thin wall right round, `depth` deep, on top of the solid body.
        front and back are (x, y) of the rim; the lean is how far x moves back for each step down."""
        wall, over = 0.0007, corner + 0.0005
        mid = (front[0] + back[0]) / 2
        def loop(inset):
            half_x, half_z, r = (front[0] - back[0]) / 2 - inset, w / 2 - inset, max(0.0005, corner - inset)
            out = []
            for sx, sz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
                for k in range(5):
                    a = math.radians(start + k * 22.5)
                    out.append((mid + sx * (half_x - r) + r * math.cos(a), sz * (half_z - r) + r * math.sin(a)))
            return out
        def at(x, z, down):
            t = (x - back[0]) / (front[0] - back[0])
            lean = lean_back + (lean_front - lean_back) * t
            return np.array([x - lean * down, back[1] + (front[1] - back[1]) * t - down, z], float)
        def face(a, b, c, out):                       # wound so that it faces `out`
            if np.dot(np.cross(b - a, c - a), out) < 0:
                b, c = c, b
            self.tri('magazine', mat, a, b, c, tint)
        outer, inner = loop(0), loop(wall)
        for i in range(len(outer)):
            j = (i + 1) % len(outer)
            for ring, sign in ((outer, 1), (inner, -1)):
                p, q = ring[i], ring[j]
                out = np.array([(p[0] + q[0]) / 2 - mid, 0, (p[1] + q[1]) / 2]) * sign
                a, b, c, d = at(*p, 0), at(*q, 0), at(*q, depth + over), at(*p, depth + over)
                face(a, b, c, out)
                face(a, c, d, out)
            up = np.array([0.0, 1.0, 0.0])
            a, b, c, d = at(*outer[i], 0), at(*outer[j], 0), at(*inner[j], 0), at(*inner[i], 0)
            face(a, b, c, up)
            face(a, c, d, up)

    def crown(self, node, x, r, bore, mat='Barrel', y=BORE, seg=24):
        """A muzzle with a real hole in it."""
        self.lathe(node, mat, [(x - 0.004, r), (x - 0.0008, r), (x, r - 0.0008), (x, bore + 0.0012), (x - 0.001, bore)], y, seg=seg)
        self.lathe(node, 'Black', [(x - 0.001, bore), (x - 0.03, bore), (x - 0.03, 0)], y, seg=seg)

    def sling(self, x, y, node='stock'):
        self.path(node, 'Metal', [(x - 0.014, y + 0.003), (x - 0.013, y - 0.009), (x - 0.008, y - 0.013), (x + 0.008, y - 0.013), (x + 0.013, y - 0.009), (x + 0.014, y + 0.003)], 0.0019, 6)

    def bolt_handle(self, y, front, root, tip, knob=0.0095, mat='Worn', ball=True):
        """Bolt body with a handle that lifts: the 'bolt' part turns about the bolt's own line."""
        self.pivots['bolt'] = (0, y, 0)
        self.lathe('bolt', 'Brushed', [(root - 0.03, 0), (root - 0.03, 0.007), (root - 0.027, 0.0085), (root + 0.022, 0.0085), (root + 0.022, 0.0098), (front, 0.0098), (front, 0)], y)
        a, b = np.array((root, y - 0.002, 0.006)), np.array(tip)
        mid = a * 0.55 + b * 0.45 + np.array([0, 0.004, 0])
        pts = [a, a * 0.5 + mid * 0.5 + np.array([0, 0.002, 0]), mid, b]
        rings = [(0.0052, pts[0]), (0.0048, pts[1]), (0.0044, pts[2]), (0.004, pts[3])]
        for (r0, p0), (r1, p1) in zip(rings, rings[1:]):
            self.turned('bolt', mat, p0, p1, [(-0.001, 0), (-0.0008, r0), (math.dist(p0, p1) + 0.0008, r1), (math.dist(p0, p1) + 0.001, 0)], 12)
        d = (b - mid) / np.linalg.norm(b - mid)
        k = knob
        prof = [(0, 0.3 * k), (0.25 * k, 0.72 * k), (0.7 * k, 0.97 * k), (1.1 * k, k), (1.6 * k, 0.87 * k), (1.95 * k, 0.5 * k), (2.05 * k, 0)] if ball else \
               [(0, 0.5 * k), (0.15 * k, 0.8 * k), (2.6 * k, k), (2.9 * k, 0.85 * k), (3.0 * k, 0)]
        self.turned('bolt', 'Black' if ball else mat, b - d * 0.003, b + d, prof, 16)

    def bipod(self, x, y, half=0.02, leg=0.2, mat='Metal'):
        self.plate('bipod', mat, [(x - 0.022, y - 0.016), (x + 0.02, y - 0.016), (x + 0.024, y - 0.004), (x + 0.018, y + 0.004), (x - 0.02, y + 0.004)], half * 2, 0, 0.002, 0.003)
        for s in (-1, 1):                     # legs folded forward along the barrel
            hip, foot = (x + 0.004, y - 0.01, s * (half + 0.006)), (x + leg, y - 0.018, s * (half + 0.011))
            self.rod('bipod', mat, (x + 0.004, y - 0.01, s * (half - 0.004)), (x + 0.004, y - 0.01, s * (half + 0.011)), 0.0085, 14)
            self.rod('bipod', mat, hip, foot, 0.0068, 14)
            knee = [hip[i] + (foot[i] - hip[i]) * 0.55 for i in range(3)]
            self.turned('bipod', 'Black', knee, foot, [(0, 0.0068), (0, 0.0084), (0.012, 0.0084), (0.014, 0.0072), (0.014, 0.0068)], 14)
            end = (foot[0] + 0.022, foot[1] - 0.002, foot[2] + s * 0.001)
            self.turned('bipod', 'Rubber', foot, end, [(-0.002, 0.006), (0.002, 0.0098), (0.018, 0.0105), (0.021, 0.008), (0.0215, 0)], 14)


def serrate(g, node, x0, count, y0, y1, half, step=0.0036, width=0.0017, lean=0.0, mat='Black'):
    """Cut grooves: dark slots on both sides."""
    for i in range(count):
        x = x0 + i * step
        for z in (-half, half):
            g.plate(node, mat, [(x, y0), (x + width, y0), (x + width + lean, y1), (x + lean, y1)], 0.0005, z, 0)


# ---------- the guns ----------
def awm():
    """Accuracy International AWM: green thumbhole chassis, long heavy barrel, big two-port brake."""
    g = Rifle()
    p = 'Polymer'
    waist = lambda q: np.array([q[0], q[1], q[2] * (0.8 + 0.2 * min(1, abs(q[0] + 0.03) / 0.09))])      # slimmer at the grip
    g.plate('stock', p, [(-0.286, 0.046), (-0.15, 0.048, 0.02), (-0.088, 0.032, 0.02), (-0.03, 0.024), (0.05, 0.024), (0.05, -0.02), (0.022, -0.02, 0.01), (0.006, -0.046, 0.03),
                         (-0.018, -0.1, 0.012), (-0.03, -0.112, 0.01), (-0.064, -0.11, 0.012), (-0.09, -0.098, 0.02), (-0.2, -0.082, 0.03), (-0.286, -0.096)],
            0.046, 0, 0.009, 0.006, [[(-0.048, 0.004, 0.012), (-0.036, -0.012, 0.01), (-0.056, -0.058, 0.02), (-0.078, -0.074, 0.014), (-0.112, -0.07, 0.01),
                                      (-0.17, -0.058, 0.012), (-0.18, -0.02, 0.016), (-0.13, 0.008, 0.02)]], 0.01, waist, 3)
    g.plate('stock', 'Black', [(-0.293, 0.047), (-0.286, 0.047), (-0.286, -0.097), (-0.293, -0.097)], 0.045, 0, 0.001, 0.004)          # spacer
    g.plate('stock', 'Rubber', [(-0.312, 0.044, 0.008), (-0.293, 0.047), (-0.293, -0.097), (-0.31, -0.095, 0.01), (-0.316, -0.03, 0.05)], 0.044, 0, 0.005, 0.002)
    g.plate('stock', 'Frame', [(-0.235, 0.046), (-0.135, 0.046), (-0.14, 0.061, 0.008), (-0.23, 0.061, 0.008)], 0.033, 0, 0.0055, 0.002, steps=3)     # cheek piece
    for x in (-0.21, -0.16):
        g.rod('stock', 'Worn', (x, 0.034, -0.024), (x, 0.034, 0.024), 0.0042, 12)
    # forend and chassis
    fore = [(0.05, 0.024), (0.2, 0.024), (0.468, 0.022, 0.015), (0.456, -0.013, 0.015), (0.24, -0.026, 0.03), (0.2, -0.03), (0.1, -0.03), (0.05, -0.02)]
    g.plate('body', p, fore, 0.05, 0, 0.011, 0.004, warp=lambda q: np.array([q[0], q[1], q[2] * (1 - 0.14 * max(0, (q[0] - 0.2) / 0.26))]), steps=3)
    for x in (0.27, 0.31, 0.35, 0.39):
        for z in (-1, 1):
            g.plate('body', 'Black', [(x, -0.001), (x + 0.026, -0.001), (x + 0.026, 0.008), (x, 0.008)], 0.001, z * (0.0251 - 0.0035 * (x - 0.2) / 0.26), 0, 0.0042)
    g.box('body', 'Metal', 0.29, 0.43, -0.0235, -0.0195, 0.014)                                       # accessory rail
    for x, y in ((-0.02, 0.012), (0.075, -0.004), (0.215, -0.006), (0.25, 0.012)):
        g.screw(x, y, 0.0235 if x < 0.2 else 0.0248, 0.0044)
    # action: flat-sided receiver
    rec = [(-0.0165, 0.016), (0.0165, 0.016), (0.0175, 0.036), (0.0125, 0.051), (-0.0125, 0.051), (-0.0175, 0.036)]
    g.bar('body', 'Metal', rec, -0.058, 0.07, 0.0012, 0.003)
    g.bar('body', 'Metal', [(-0.0165, 0.016), (0.0165, 0.016), (0.017, 0.029), (0.004, 0.03), (0.002, 0.051), (-0.0125, 0.051), (-0.0175, 0.036)], 0.07, 0.15, 0, 0.002)   # open port
    g.bar('body', 'Metal', rec, 0.15, 0.2, 0.0012, 0.003)
    g.lathe('body', 'Black', [(-0.072, 0), (-0.072, 0.009), (-0.07, 0.0115), (-0.058, 0.0135)], 0.038)            # bolt shroud
    g.rail(-0.02, 0.19, 0.0505)
    g.guard([(0.022, -0.016), (0.112, -0.016), (0.112, -0.03), (0.096, -0.052, 0.014), (0.05, -0.056, 0.02), (0.018, -0.046, 0.016)],
            [(0.03, -0.0205), (0.1, -0.0205), (0.098, -0.034), (0.088, -0.048), (0.05, -0.052), (0.027, -0.043)], 0.014)
    g.trigger(0.052, -0.014, 'Worn', 0.03)
    g.box('body', 'Metal', -0.05, -0.036, 0.044, 0.05, 0.004, 0.0175)                                  # safety
    # double-stack box magazine, just proud of the stock
    g.plate('magazine', 'Metal', [(0.1046, -0.0297), (0.1997, -0.0297), (0.199, -0.066), (0.106, -0.07)], 0.03, 0, 0.0025, 0.002)
    g.pocket('Metal', (0.2, -0.014), (0.104, -0.014), 0.03, 0.0157, 0.0028, 0.02, -0.036)
    g.plate('magazine', 'Metal', [(0.102, -0.069), (0.203, -0.065), (0.203, -0.071, 0.003), (0.102, -0.0755, 0.003)], 0.033, 0, 0.0015)
    for x in (0.122, 0.144, 0.166):
        g.both('magazine', 'Worn', x, x + 0.008, -0.06, -0.022, 0.0151, 0.0012, 0.0005)
    g.lips(0.1055, 0.198, -0.0141, 0.03, 0.0112)
    # 27 inch barrel
    flute = lambda x, t: 1 - 0.13 * max(0, math.cos(t * 6)) ** 2 * (1 if 0.43 < x < 0.77 else 0)
    g.lathe('barrel', 'Barrel', [(0.19, 0.0165), (0.235, 0.0165), (0.25, 0.0145), (0.43, 0.0132), (0.432, 0.0132), (0.55, 0.0126)], seg=36, flute=flute)
    g.lathe('barrel', 'BarrelTip', [(0.55, 0.0126), (0.768, 0.0114), (0.772, 0.0114), (0.845, 0.011)], seg=36, flute=flute)
    brake = [(-0.0125, 0.0215), (0.0125, 0.0215), (0.0165, 0.029), (0.0165, 0.041), (0.0125, 0.0485), (-0.0125, 0.0485), (-0.0165, 0.041), (-0.0165, 0.029)]
    g.bar('device', 'Metal', brake, 0.84, 0.856, 0.0015, 0.002)
    for a in (0.868, 0.89):
        g.bar('device', 'Metal', brake, a, a + 0.01, 0.001, 0.002)
    g.bar('device', 'Metal', brake, 0.912, 0.918, 0.001, 0.002)
    g.lathe('device', 'Metal', [(0.856, 0.0085), (0.912, 0.0085)], seg=16)
    for z in (-0.0142, 0.0142):
        g.box('device', 'Metal', 0.85, 0.915, 0.031, 0.039, 0.0034, z)
    g.crown('device', 0.9185, 0.008, 0.0048, 'Metal')
    g.crown('barrel', 0.846, 0.011, 0.0048, 'BarrelTip')
    g.bolt_handle(0.038, 0.148, -0.03, (-0.036, 0.016, 0.052))
    g.scope(0.335, 0.031, mounts=(0.09, 0.212), bases=0.059)
    g.bipod(0.42, -0.018, 0.017, 0.24)
    g.sling(-0.245, -0.088)
    return g


def svd():
    """Dragunov SVD: skeleton wooden stock, milled receiver, slotted handguard, thin barrel, PSO-1 on a side mount."""
    g = Rifle()
    w = 'Wood'
    thin = lambda q: np.array([q[0], q[1], q[2] * (0.78 + 0.22 * min(1, max(0, (-0.05 - q[0]) / 0.12)))])
    g.plate('stock', w, [(-0.266, 0.02), (-0.18, 0.031, 0.05), (-0.062, 0.043), (-0.062, 0.006, 0.006), (-0.014, 0.0), (0.004, -0.02, 0.012), (-0.014, -0.066, 0.03), (-0.03, -0.098, 0.012),
                         (-0.052, -0.106, 0.012), (-0.1, -0.1, 0.04), (-0.266, -0.122)], 0.037, 0, 0.0085, 0.004,
            [[(-0.056, -0.008, 0.014), (-0.044, -0.03, 0.02), (-0.07, -0.074, 0.018), (-0.1, -0.08, 0.02), (-0.214, -0.092, 0.014), (-0.224, -0.03, 0.02), (-0.2, -0.008, 0.014), (-0.12, 0.004, 0.05)]], 0.01, thin, 3)
    g.plate('stock', 'Blued', [(-0.2735, 0.019, 0.004), (-0.266, 0.0205), (-0.266, -0.1225), (-0.276, -0.122, 0.005)], 0.036, 0, 0.0016)                                   # steel butt plate
    g.plate('stock', w, [(-0.212, 0.022), (-0.1, 0.034), (-0.108, 0.053, 0.01), (-0.2, 0.046, 0.01)], 0.031, 0, 0.006, 0.002, steps=3)                          # cheek rest
    for x in (-0.19, -0.13):
        g.box('stock', 'Blued', x, x + 0.006, 0.006, 0.026 + (x + 0.19) * 0.1, 0.038, 0, 0.0004)
    # receiver, ribbed dust cover
    g.plate('body', 'Blued', [(-0.068, 0.041), (0.235, 0.041), (0.235, -0.006), (0.205, -0.012), (0.1, -0.012), (0.095, -0.006), (-0.03, -0.006), (-0.068, 0.006)], 0.033, 0, 0.0015, 0.002)
    cover = [(-0.0155, 0.04), (0.0155, 0.04), (0.0155, 0.049), (0.011, 0.0575), (-0.011, 0.0575), (-0.0155, 0.049)]
    g.bar('body', 'Blued', cover, -0.066, 0.05, 0.002, 0.004)
    g.bar('body', 'Blued', [(-0.0155, 0.04), (0.003, 0.04), (0.003, 0.0575), (-0.011, 0.0575), (-0.0155, 0.049)], 0.05, 0.125, 0, 0.003)       # ejection cut
    g.bar('body', 'Blued', cover, 0.125, 0.152, 0.002, 0.004)
    for x in (-0.045, -0.025, -0.005, 0.015):
        g.bar('body', 'Blued', [(-0.016, 0.046), (0.016, 0.046), (0.016, 0.049), (0.0112, 0.0584), (-0.0112, 0.0584), (-0.016, 0.049)], x, x + 0.007, 0.0008, 0.004)
    g.plate('body', 'Blued', [(0.152, 0.04), (0.2, 0.04), (0.2, 0.053, 0.003), (0.152, 0.058, 0.003)], 0.026, 0, 0.0015)                        # rear sight block
    g.plate('body', 'Worn', [(0.16, 0.056), (0.215, 0.054), (0.215, 0.0565), (0.16, 0.059)], 0.012, 0, 0.0004)
    for x, y in ((-0.05, 0.022), (0.022, 0.006), (0.058, 0.004), (0.214, 0.02)):
        g.pin(x, y, 0.0165, 0.0034)
    g.plate('body', 'Blued', [(-0.02, 0.014, 0.003), (0.04, 0.02, 0.006), (0.088, 0.026, 0.004), (0.088, 0.034, 0.002), (0.03, 0.031), (-0.02, 0.026, 0.003)], 0.0022, 0.0178, 0.0006)     # AK-style safety lever
    g.plate('body', 'Blued', [(0.0, 0.006), (0.11, 0.006), (0.11, 0.024, 0.003), (0.0, 0.024, 0.003)], 0.004, -0.0185, 0.0008)                   # side mount plate
    g.guard([(0.016, -0.002), (0.096, -0.002), (0.1, -0.026, 0.01), (0.086, -0.044, 0.018), (0.046, -0.048, 0.022), (0.02, -0.038, 0.016)],
            [(0.024, -0.0075), (0.088, -0.0075), (0.0935, -0.024), (0.082, -0.04), (0.046, -0.044), (0.027, -0.0345)], 0.013, 'Blued')
    g.trigger(0.048, -0.004, 'Worn', 0.028)
    # laminated handguard with its six slots
    for top in (True, False):
        y0, y1 = (0.0315, 0.061) if top else (-0.014, 0.0285)
        slots = [[(0.252 + i * 0.036, 0.042), (0.274 + i * 0.036, 0.042), (0.274 + i * 0.036, 0.0465), (0.252 + i * 0.036, 0.0465)] for i in range(6)] if top else []
        g.plate('body', w, [(0.236, y0), (0.474, y0), (0.474, y1 - (0.006 if top else -0.003), 0.006), (0.3, y1, 0.02), (0.236, y1, 0.004)] if top else
                [(0.236, y1), (0.236, y0, 0.01), (0.3, y0 - 0.002, 0.03), (0.474, y0 + 0.01, 0.008), (0.474, y1)], 0.042, 0, 0.0042 if top else 0.009, 0.001, slots, 0.0042, None, 3)
    g.box('body', 'Blued', 0.236, 0.474, 0.03, 0.05, 0.024)                                           # what you see through the slots
    g.bar('body', 'Blued', [(-0.0195, -0.008), (0.0195, -0.008), (0.0215, 0.02), (0.019, 0.052), (-0.019, 0.052), (-0.0215, 0.02)], 0.474, 0.486, 0.0015, 0.006)
    # slab-sided ten round magazine with the pressed waffle
    mag = [(0.1055, -0.0213), (0.1893, -0.0213), (0.192, -0.044, 0.05), (0.205, -0.078), (0.118, -0.092), (0.108, -0.05, 0.05)]
    g.plate('magazine', 'Blued', mag, 0.027, 0, 0.003, 0.003)
    g.pocket('Blued', (0.188, -0.006), (0.104, -0.006), 0.027, 0.0153, 0.0033, -0.105, -0.095)
    for z in (-0.0138, 0.0138):
        for a, b, c, d in ((0.118, -0.02, 0.182, -0.07), (0.182, -0.02, 0.122, -0.076)):
            n = np.array([-(d - b), c - a]) / math.dist((a, b), (c, d)) * 0.003
            g.plate('magazine', 'Blued', [(a - n[0], b - n[1]), (c - n[0], d - n[1]), (c + n[0], d + n[1]), (a + n[0], b + n[1])], 0.0016, z, 0.0006, tint=1.2)
    g.plate('magazine', 'Blued', [(0.115, -0.09), (0.207, -0.0755), (0.209, -0.081, 0.002), (0.117, -0.096, 0.002)], 0.0305, 0, 0.0012)
    g.lips(0.1058, 0.186, -0.0061, 0.027, 0.011)
    # thin stepped barrel, gas tube, gas block, front sight, long slotted flash hider
    g.lathe('barrel', 'Barrel', [(0.235, 0.0125), (0.486, 0.0108), (0.5, 0.0098), (0.58, 0.0095)], seg=24)
    g.lathe('barrel', 'BarrelTip', [(0.58, 0.0095), (0.84, 0.0085)], seg=24)
    g.lathe('barrel', 'Blued', [(0.486, 0.0072), (0.6, 0.0072)], 0.0555, seg=18)
    g.plate('barrel', 'Blued', [(0.592, 0.022), (0.628, 0.022), (0.636, 0.045), (0.632, 0.064, 0.005), (0.592, 0.064, 0.005)], 0.021, 0, 0.003, 0.003)
    g.lathe('barrel', 'Worn', [(0.63, 0.0062), (0.642, 0.0062), (0.644, 0.005), (0.644, 0)], 0.0555, seg=14)
    g.plate('barrel', 'Blued', [(0.808, 0.0235), (0.852, 0.0235), (0.85, 0.046), (0.842, 0.0545, 0.003), (0.822, 0.0545, 0.003)], 0.02, 0, 0.003, 0.003)
    for z in (-1, 1):                                                          # front sight ears
        g.plate('barrel', 'Blued', [(0.82, 0.052), (0.843, 0.052), (0.84, 0.075, 0.006), (0.826, 0.075, 0.006)], 0.0026, z * 0.0078, 0.0005)
    g.rod('barrel', 'Blued', (0.8325, 0.052, 0), (0.8325, 0.0705, 0), 0.0012, 8)
    hider = lambda x, t: 1 - 0.34 * (1 if math.cos(5 * t) > 0.72 else 0) * (1 if 0.874 < x < 0.938 else 0)
    g.lathe('device', 'Blued', [(0.852, 0.0105), (0.856, 0.0118), (0.872, 0.0118), (0.876, 0.0118), (0.936, 0.0118), (0.94, 0.0118), (0.948, 0.0118), (0.95, 0.0108), (0.95, 0.0065), (0.949, 0.0052)], seg=40, flute=hider)
    g.lathe('device', 'Black', [(0.949, 0.0052), (0.915, 0.005), (0.915, 0)], seg=20)
    g.crown('barrel', 0.856, 0.0085, 0.0045, 'Blued')
    # bolt carrier with its charging handle
    g.box('bolt', 'Brushed', 0.045, 0.125, 0.0415, 0.0535, 0.012, 0.0085, 0.002)
    g.turned('bolt', 'Brushed', (0.112, 0.042, 0.012), (0.114, 0.041, 0.041), [(0, 0.0052), (0.012, 0.0046), (0.018, 0.0056), (0.027, 0.0062), (0.029, 0.005), (0.0292, 0)], 14)
    # PSO-1 on its side bracket
    s, y = 'scope', SCOPE
    g.lathe(s, 'Rubber', [(-EYE + 0.006, 0.0212), (-EYE - 0.001, 0.0212), (-EYE - 0.003, 0.0262), (0.0, 0.0252), (0.008, 0.0228), (0.016, 0.0246), (0.022, 0.022), (0.03, 0.0215)], y, seg=28)
    g.lathe(s, 'Metal', [(0.03, 0.0215), (0.055, 0.021), (0.06, 0.0165), (0.1, 0.0158), (0.1, 0.019), (0.112, 0.019), (0.112, 0.0158), (0.155, 0.0158), (0.175, 0.0195), (0.235, 0.0195), (0.235, 0.0165), (0.226, 0.016)], y, seg=28)
    g.lathe(s, 'Glass', [(0.226, 0.016), (0.229, 0.008), (0.2295, 0)], y, seg=24)
    g.plate(s, 'Metal', [(0.078, y - 0.014), (0.148, y - 0.014), (0.144, y + 0.013, 0.006), (0.084, y + 0.013, 0.006)], 0.032, 0, 0.005, 0.003)
    g.turned(s, 'Metal', (0.112, y + 0.012, 0), (0.112, y + 0.036, 0), [(0, 0.012), (0.004, 0.012), (0.006, 0.0165), (0.019, 0.0165), (0.021, 0.015), (0.021, 0.006), (0.024, 0.0055), (0.024, 0)], 24)
    g.turned(s, 'Metal', (0.112, y, 0.015), (0.112, y, 0.036), [(0, 0.012), (0.003, 0.0165), (0.016, 0.0165), (0.018, 0.015), (0.018, 0.006), (0.021, 0.0055), (0.021, 0)], 24)
    g.turned(s, 'Metal', (0.148, y - 0.004, -0.012), (0.148, y - 0.004, -0.034), [(0, 0.008), (0.02, 0.008), (0.022, 0.0065), (0.022, 0)], 16)          # battery housing
    g.plate(s, 'Metal', [(0.03, 0.01), (0.1, 0.01), (0.112, 0.04, 0.008), (0.125, y - 0.012), (0.092, y - 0.012), (0.072, 0.044, 0.01), (0.03, 0.026)], 0.006, -0.0222, 0.0014)
    g.plate(s, 'Metal', [(0.088, y - 0.02), (0.13, y - 0.02), (0.13, y - 0.0125), (0.088, y - 0.0125)], 0.03, -0.0105, 0.0014)
    g.rod(s, 'Worn', (0.044, 0.018, -0.024), (0.07, 0.014, -0.029), 0.0042, 10)
    g.sling(-0.235, -0.108)
    g.sling(0.46, -0.004, 'body')
    return g


def heavy():
    """A .50 BMG bolt rifle in the McMillan TAC-50 pattern: fat fluted barrel, three-port brake, tan stock."""
    g = Rifle()
    t = 'Tan'
    waist = lambda q: np.array([q[0], q[1], q[2] * (0.76 + 0.24 * min(1, abs(q[0] + 0.03) / 0.08))])
    g.plate('stock', t, [(-0.296, 0.038), (-0.2, 0.04), (-0.12, 0.036, 0.03), (-0.072, 0.014, 0.02), (-0.03, 0.02, 0.02), (0.05, 0.02), (0.05, -0.022), (0.026, -0.024, 0.01), (0.008, -0.05, 0.03), (-0.016, -0.104, 0.014),
                         (-0.03, -0.118, 0.01), (-0.066, -0.114, 0.014), (-0.082, -0.084, 0.03), (-0.1, -0.05, 0.03), (-0.2, -0.052, 0.03), (-0.228, -0.086, 0.02), (-0.296, -0.098)],
            0.054, 0, 0.012, 0.006, warp=waist, steps=3)
    g.plate('stock', 'Tan', [(-0.235, 0.036), (-0.12, 0.036), (-0.126, 0.058, 0.012), (-0.228, 0.058, 0.012)], 0.036, 0, 0.0075, 0.002, steps=3)
    for x in (-0.205, -0.15):
        g.rod('stock', 'Worn', (x, 0.03, -0.0275), (x, 0.03, 0.0275), 0.0052, 12)
    for k, x in enumerate((-0.2965, -0.3025)):
        g.plate('stock', 'Black', [(x - 0.005, 0.039), (x, 0.039), (x, -0.099), (x - 0.005, -0.099)], 0.05, 0, 0.0008, 0.002)
    g.plate('stock', 'Rubber', [(-0.33, 0.034, 0.01), (-0.3075, 0.039), (-0.3075, -0.099), (-0.328, -0.096, 0.012), (-0.335, -0.03, 0.05)], 0.05, 0, 0.007, 0.002)
    fore = [(0.05, 0.02), (0.506, 0.02, 0.018), (0.492, -0.024, 0.02), (0.25, -0.034, 0.03), (0.22, -0.036), (0.09, -0.036), (0.05, -0.022)]
    g.plate('body', t, fore, 0.06, 0, 0.014, 0.004, steps=3)
    g.box('body', 'Metal', 0.3, 0.47, -0.034, -0.0295, 0.014)
    for x, y in ((-0.018, 0.006), (0.08, -0.008), (0.235, -0.012), (0.29, 0.006)):
        g.screw(x, y, 0.0258 if x < 0 else 0.0298, 0.005)
    # round receiver with a wide port
    g.lathe('body', 'Metal', [(-0.062, 0), (-0.062, 0.016), (-0.06, 0.0185), (0.07, 0.0185), (0.07, 0)], 0.036, seg=28)
    g.bar('body', 'Metal', [(0.018, 0.028), (0.006, 0.03), (0.0, 0.0545), (-0.012, 0.051), (-0.0185, 0.036), (-0.014, 0.02), (0.014, 0.02)], 0.07, 0.19, 0, 0.003)
    g.lathe('body', 'Metal', [(0.19, 0), (0.19, 0.0185), (0.24, 0.0185), (0.242, 0.017), (0.242, 0)], 0.036, seg=28)
    g.rail(-0.03, 0.23, 0.0535)
    g.guard([(0.024, -0.018), (0.114, -0.018), (0.114, -0.034), (0.098, -0.058, 0.014), (0.052, -0.062, 0.02), (0.02, -0.05, 0.016)],
            [(0.032, -0.0235), (0.102, -0.0235), (0.1, -0.038), (0.09, -0.053), (0.052, -0.057), (0.029, -0.047)], 0.015)
    g.trigger(0.054, -0.018, 'Worn', 0.032)
    g.plate('magazine', 'Metal', [(0.1131, -0.0392), (0.2554, -0.0392), (0.254, -0.092), (0.116, -0.098)], 0.04, 0, 0.003, 0.003)
    g.pocket('Metal', (0.256, -0.018), (0.112, -0.018), 0.04, 0.0212, 0.0033, 0.027, -0.05)
    g.plate('magazine', 'Metal', [(0.11, -0.096), (0.259, -0.09), (0.259, -0.098, 0.004), (0.11, -0.105, 0.004)], 0.044, 0, 0.002)
    for x in (0.136, 0.168, 0.2, 0.232):
        g.both('magazine', 'Worn', x, x + 0.009, -0.084, -0.028, 0.0201, 0.0014, 0.0006)
    g.lips(0.1136, 0.252, -0.0181, 0.04, 0.0152)
    flute = lambda x, a: 1 - 0.15 * max(0, math.cos(a * 8)) ** 2 * (1 if 0.44 < x < 0.9 else 0)
    g.lathe('barrel', 'Barrel', [(0.24, 0.0215), (0.34, 0.0215), (0.36, 0.0195), (0.44, 0.0188), (0.442, 0.0188), (0.68, 0.0172)], seg=48, flute=flute)
    g.lathe('barrel', 'BarrelTip', [(0.68, 0.0172), (0.898, 0.016), (0.902, 0.016), (0.985, 0.0155)], seg=48, flute=flute)
    sec = lambda k: [(-0.022 * k, 0.014), (0.022 * k, 0.014), (0.031 * k, 0.026), (0.031 * k, 0.044), (0.022 * k, 0.056), (-0.022 * k, 0.056), (-0.031 * k, 0.044), (-0.031 * k, 0.026)]
    g.lathe('device', 'Metal', [(0.975, 0.0165), (0.98, 0.0205), (1.0, 0.0205), (1.0, 0)], seg=28)
    for k, x in enumerate((0.998, 1.027, 1.056)):                              # swept baffles
        g.bar('device', 'Metal', sec(1 - k * 0.06), x, x + 0.011, 0.0018, 0.003, warp=lambda q, x=x: np.array([q[0] - abs(q[2]) * 0.32, q[1], q[2]]))
    g.bar('device', 'Metal', sec(0.8), 1.082, 1.09, 0.0016, 0.003)
    g.lathe('device', 'Metal', [(1.0, 0.0125), (1.084, 0.0125)], seg=20)
    for y in (0.0175, 0.0525):
        g.box('device', 'Metal', 1.0, 1.085, y - 0.003, y + 0.003, 0.024, 0, 0.001)
    g.crown('device', 1.0905, 0.012, 0.0072, 'Metal')
    g.crown('barrel', 0.986, 0.0155, 0.0072, 'BarrelTip')
    g.bolt_handle(0.037, 0.188, -0.032, (-0.042, 0.012, 0.06), 0.0125)
    g.scope(0.37, 0.032, 'Metal', 0.0155, 0.0172, mounts=(0.094, 0.232), bases=0.062)
    g.bipod(0.46, -0.026, 0.021, 0.27)
    g.sling(-0.255, -0.09)
    return g


def scout():
    """Steyr Scout pattern: short, light, ribbed receiver in a grey-green synthetic stock with its bipod folded into the forend."""
    g = Rifle()
    p = 'Polymer'
    waist = lambda q: np.array([q[0], q[1], q[2] * (0.76 + 0.24 * min(1, abs(q[0] + 0.022) / 0.08))])
    g.plate('stock', p, [(-0.262, 0.036), (-0.13, 0.04, 0.03), (-0.072, 0.026, 0.02), (-0.03, 0.026), (0.05, 0.026), (0.05, -0.016), (0.024, -0.018, 0.01), (0.008, -0.036, 0.02), (-0.016, -0.082, 0.012),
                         (-0.028, -0.093, 0.008), (-0.058, -0.09, 0.012), (-0.072, -0.062, 0.03), (-0.094, -0.034, 0.03), (-0.19, -0.056, 0.05), (-0.262, -0.09)], 0.042, 0, 0.0105, 0.006, warp=waist, steps=3)
    for k in range(2):                                                         # length spacers
        x = -0.262 - k * 0.006
        g.plate('stock', 'Black' if k else p, [(x - 0.0055, 0.0365), (x, 0.0365), (x, -0.0905), (x - 0.0055, -0.0905)], 0.041, 0, 0.0008, 0.003)
    g.plate('stock', 'Rubber', [(-0.291, 0.032, 0.008), (-0.2735, 0.0365), (-0.2735, -0.0905), (-0.289, -0.088, 0.01), (-0.295, -0.03, 0.05)], 0.041, 0, 0.005, 0.002)
    g.plate('stock', p, [(-0.215, 0.034), (-0.12, 0.037), (-0.126, 0.055, 0.01), (-0.205, 0.053, 0.01)], 0.03, 0, 0.008, 0.002, steps=3)
    g.plate('stock', 'Black', [(-0.232, -0.046), (-0.168, -0.028), (-0.172, -0.01, 0.004), (-0.232, -0.014, 0.004)], 0.0425, 0, 0.001, 0.002)            # spare magazine well
    fore = [(0.05, 0.026), (0.402, 0.024, 0.0145), (0.394, -0.006, 0.0145), (0.22, -0.018, 0.03), (0.19, -0.022), (0.1, -0.022), (0.05, -0.016)]
    g.plate('body', p, fore, 0.046, 0, 0.0125, 0.004, warp=lambda q: np.array([q[0], q[1], q[2] * (1 - 0.18 * max(0, (q[0] - 0.19) / 0.21))]), steps=3)
    for z in (-1, 1):                                                          # bipod legs lying in the forend
        g.plate('bipod', 'Frame', [(0.215, -0.012), (0.385, 0.0), (0.392, 0.009, 0.004), (0.215, 0.004)], 0.005, z * 0.02, 0.0015, 0.002, warp=lambda q: np.array([q[0], q[1], q[2] * (1 - 0.15 * (q[0] - 0.19) / 0.21)]))
        for i in range(7):
            x = 0.235 + i * 0.02
            g.box('bipod', 'Black', x, x + 0.004, -0.008 + i * 0.0014, 0.005 + i * 0.0005, 0.001, z * (0.0226 - 0.0005 * i), 0)
    # aluminium receiver with its integral rail
    rec = [(-0.0155, 0.02), (0.0155, 0.02), (0.0165, 0.038), (0.012, 0.0505), (-0.012, 0.0505), (-0.0165, 0.038)]
    g.bar('body', 'Metal', rec, -0.06, 0.066, 0.0014, 0.004)
    g.bar('body', 'Metal', [(-0.0155, 0.02), (0.0155, 0.02), (0.016, 0.031), (0.004, 0.032), (0.002, 0.0505), (-0.012, 0.0505), (-0.0165, 0.038)], 0.066, 0.132, 0, 0.003)
    g.bar('body', 'Metal', rec, 0.132, 0.21, 0.0014, 0.004)
    for i in range(6):
        g.both('body', 'Black', 0.14 + i * 0.01, 0.1435 + i * 0.01, 0.027, 0.044, 0.0166, 0.0005, 0)
    g.rail(-0.02, 0.205, 0.05)
    g.lathe('body', 'Frame', [(-0.076, 0), (-0.076, 0.009), (-0.073, 0.012), (-0.06, 0.014)], 0.039)
    g.turned('body', 'Frame', (-0.045, 0.049, -0.006), (-0.045, 0.049, 0.006), [(0, 0), (0, 0.006), (0.012, 0.006), (0.012, 0)], 16)                  # roller safety
    g.guard([(0.02, -0.014), (0.1, -0.014), (0.1, -0.026), (0.086, -0.045, 0.014), (0.046, -0.048, 0.02), (0.016, -0.038, 0.014)],
            [(0.027, -0.0185), (0.09, -0.0185), (0.0885, -0.029), (0.079, -0.041), (0.046, -0.044), (0.0245, -0.0355)], 0.014, p)
    g.trigger(0.05, -0.014, 'Worn', 0.026)
    g.plate('magazine', 'Frame', [(0.1046, -0.0248), (0.1817, -0.0248), (0.181, -0.05), (0.106, -0.053)], 0.028, 0, 0.003, 0.002)
    g.pocket('Frame', (0.182, -0.012), (0.104, -0.012), 0.028, 0.0128, 0.0033, 0.026, -0.049)
    g.plate('magazine', 'Frame', [(0.102, -0.051), (0.185, -0.048), (0.185, -0.055, 0.003), (0.102, -0.0585, 0.003)], 0.031, 0, 0.002)
    for i in range(4):
        g.both('magazine', 'Frame', 0.118 + i * 0.014, 0.125 + i * 0.014, -0.046, -0.02, 0.0143, 0.0014, 0.0005)
    g.lips(0.1056, 0.179, -0.0121, 0.028, 0.009)
    # short thin barrel, hammer-forged spiral look at the rear
    spiral = lambda x, a: 1 - 0.05 * (0.5 + 0.5 * math.cos(3 * a + x * 260)) * (1 if 0.215 < x < 0.33 else 0)
    g.lathe('barrel', 'Barrel', [(0.2, 0.0135), (0.214, 0.0135)] + [(0.216 + i * 0.006, 0.0132 - i * 0.00008) for i in range(19)] + [(0.332, 0.0112), (0.42, 0.0096), (0.5, 0.0092)], seg=24, flute=spiral)
    g.lathe('barrel', 'BarrelTip', [(0.5, 0.0092), (0.688, 0.0082)], seg=24)
    g.lathe('device', 'Metal', [(0.664, 0.0084), (0.665, 0.0102), (0.69, 0.0102)], seg=24)
    for i in range(18):
        t = 2 * PI * i / 18
        g.rod('device', 'Metal', (0.667, BORE + 0.0102 * math.cos(t), 0.0102 * math.sin(t)), (0.688, BORE + 0.0102 * math.cos(t), 0.0102 * math.sin(t)), 0.0008, 4)
    g.crown('device', 0.692, 0.0102, 0.0042, 'Metal')
    g.crown('barrel', 0.69, 0.0082, 0.0042, 'BarrelTip')
    g.bolt_handle(0.039, 0.13, -0.034, (-0.03, 0.02, 0.05), 0.0075, 'Metal', False)
    g.scope(0.255, 0.0215, mounts=(0.082, 0.158), bases=0.0585, turret=0.0115, tube=0.0135)
    g.sling(-0.215, -0.066)
    g.sling(0.36, -0.006, 'body')
    return g


def pistol_mag(g, top, bottom, lean, x_front, depth, w, mat='Blued', floor='Frame', lip=0.006, floor_h=0.008, slope=0.003):
    """A pistol magazine leaning back with the grip; x_front is the front edge at the top."""
    sh = lean * (top - bottom)
    deep, edge = slope + 0.0108, w * 0.18          # room for one 9 mm cartridge under the rim
    g.plate('magazine', mat, [(x_front - lean * deep, top - deep), (x_front - depth - lean * deep, top - slope - deep), (x_front - depth - sh, bottom), (x_front - sh, bottom)], w, 0, edge, 0.0015, steps=3)
    g.pocket(mat, (x_front, top), (x_front - depth, top - slope), w, deep, edge, lean, lean)
    g.plate('magazine', floor, [(x_front - sh + lip, bottom + 0.001), (x_front - depth - sh - 0.002, bottom + 0.001), (x_front - depth - sh - 0.003, bottom - floor_h * 0.8, 0.002), (x_front - sh + lip, bottom - floor_h, 0.003)], w + 0.006, 0, 0.002)
    g.lips(x_front - depth + 0.002, x_front - 0.001, top - slope, w, 0.0075, slope)
    return sh


def glock():
    """Glock 19 Gen5: 185 mm long, 128 mm tall, 25.5 mm slide, no finger grooves."""
    g = Rifle()
    f = 'Frame'
    bore = 0.040
    # slide, with a real cut for the ejection port; the barrel hood behind it does not move with the slide
    sec = [(-0.01275, 0.0275), (0.01275, 0.0275), (0.01275, 0.049), (0.0098, 0.0545), (-0.0098, 0.0545), (-0.01275, 0.049)]
    g.bar('bolt', 'Metal', sec, -0.053, 0.0085, 0.0012, 0.0012)
    g.bar('bolt', 'Metal', [(-0.01275, 0.0275), (0.01275, 0.0275), (0.01275, 0.0395), (-0.004, 0.0395), (-0.0075, 0.0545), (-0.0098, 0.0545), (-0.01275, 0.049)], 0.0085, 0.0465, 0, 0.0008)
    g.bar('bolt', 'Metal', sec, 0.0465, 0.108, 0.0004, 0.0012)
    g.bar('bolt', 'Metal', sec, 0.108, 0.121, 0.0012, 0.0012, warp=lambda q: np.array([q[0], bore + (q[1] - bore) * (1 - 2.2 * max(0, q[0] - 0.109)), q[2] * (1 - 7.5 * max(0, q[0] - 0.109))]))
    serrate(g, 'bolt', -0.0485, 9, 0.0305, 0.0478, 0.01285)
    serrate(g, 'bolt', 0.087, 6, 0.0305, 0.0478, 0.01285)
    g.box('bolt', 'Black', -0.0537, -0.0528, 0.0295, 0.0525, 0.0195, 0, 0.0002)                             # back plate
    g.plate('bolt', 'Worn', [(-0.002, 0.0405), (0.0085, 0.0405), (0.0085, 0.0445), (-0.002, 0.0445)], 0.0009, 0.0127, 0.0002)           # extractor
    g.bar('body', 'Worn', [(-0.0078, 0.032), (0.0108, 0.032), (0.0108, 0.0465), (0.0078, 0.0532), (-0.0062, 0.0532), (-0.0078, 0.049)], 0.010, 0.0462, 0.0008, 0.0012)      # barrel hood
    g.lathe('barrel', 'Barrel', [(0.046, 0.0075), (0.118, 0.0075)], bore, seg=24)
    g.crown('barrel', 0.1228, 0.0075, 0.0046, 'Barrel', bore)
    g.lathe('bolt', 'Worn', [(0.1205, 0), (0.1205, 0.0045), (0.1216, 0.0045), (0.122, 0.0035), (0.122, 0)], 0.0305, seg=16)           # guide rod end
    # frame
    g.plate('body', f, [(0.113, 0.0272), (-0.05, 0.0272), (-0.0575, 0.0235, 0.004), (-0.06, 0.0165, 0.003), (-0.05, 0.013, 0.01), (-0.034, 0.002), (0.018, 0.002), (0.028, 0.0075), (0.07, 0.0085), (0.0765, 0.0125, 0.003), (0.113, 0.0125, 0.003)],
            0.0285, 0, 0.0028, 0.0015, warp=lambda q: np.array([q[0], q[1], q[2] * (0.92 if q[0] > 0.02 else 1)]), steps=3)
    for x in (0.084, 0.095):
        g.box('body', 'Black', x, x + 0.005, 0.0118, 0.0137, 0.022, 0, 0)                                       # rail slot
    g.guard([(0.014, 0.012), (0.078, 0.012), (0.0805, 0.002, 0.004), (0.0775, -0.0165, 0.004), (0.070, -0.0215, 0.006), (0.022, -0.0225, 0.012), (0.008, -0.010, 0.008)],
            [(0.0225, 0.0045), (0.0665, 0.0055), (0.0735, 0.0, 0.004), (0.0722, -0.0125, 0.005), (0.066, -0.0172, 0.006), (0.027, -0.018, 0.01), (0.017, -0.0085, 0.008)], 0.0125, f, 0.006)
    g.path('body', f, [(0.0375, 0.008), (0.0355, 0.001), (0.0335, -0.005), (0.0345, -0.0105), (0.0385, -0.0155)], 0.0027, 10, 0.0042)
    g.path('body', 'Black', [(0.0385, 0.004), (0.0372, -0.002), (0.0365, -0.006), (0.038, -0.0125)], 0.0018, 6, 0.0012)           # trigger safety blade
    # grip: no finger grooves, flared at the bottom
    rows = []
    for k in range(13):
        t = k / 12
        y = 0.012 - 0.0745 * t
        rows.append(((0.0195 - 0.0335 * t - 0.0012 * math.sin(t * PI) + 0.009 * max(0, t - 0.82), y),
                     (-0.0435 - 0.0245 * t - 0.0045 * math.sin(min(1, t * 1.15) * PI), y - 0.001), 0.0145 + 0.0005 * math.sin(t * PI) + 0.0012 * max(0, t - 0.85) * 6))
    g.loft('body', f, rows, 3.4, 24)
    for z in (-1, 1):                                                            # stippled panels
        g.plate('body', 'Stipple', [(0.003, -0.014), (-0.0395, -0.012), (-0.0625, -0.055), (-0.0135, -0.056)], 0.0022, z * 0.0146, 0.0008, 0.006)
    g.loft('body', 'Stipple', [((a[0] + 0.0006, a[1]), (a[0] - 0.006, a[1]), h * 0.62) for a, b, h in rows[3:11]], 2.2, 16)                   # front strap
    g.loft('body', 'Stipple', [((b[0] + 0.006, b[1]), (b[0] - 0.0006, b[1]), h * 0.62) for a, b, h in rows[3:11]], 2.2, 16)                   # back strap
    g.both('body', 'Worn', 0.0, 0.0235, 0.0205, 0.0245, 0.0144, 0.0016)                                       # slide stop
    g.both('body', 'Worn', 0.047, 0.055, 0.0205, 0.0245, 0.0135, 0.0014)                                      # slide lock
    for x, y in ((0.041, 0.0165), (0.0265, 0.0155), (-0.041, 0.016)):
        g.pin(x, y, 0.0139, 0.0019, mat='Black')
    g.plate('body', f, [(0.0055, -0.0125), (-0.002, -0.0125), (-0.0045, -0.021), (0.003, -0.021)], 0.0325, 0, 0.0012, 0.0015)                  # magazine catch
    # magazine
    pistol_mag(g, 0.0155, -0.0625, 0.44, 0.0155, 0.0365, 0.0215, 'Frame', f, 0.0065, 0.0045)
    # sights: white-outline style with glowing dots; the tops line up at 0.0612
    top = 0.0612
    g.plate('bolt', 'Black', [(-0.0455, 0.054), (-0.0335, 0.054), (-0.035, top, 0.0008), (-0.0435, top, 0.0008)], 0.0062, 0.0062, 0.0004)
    g.plate('bolt', 'Black', [(-0.0455, 0.054), (-0.0335, 0.054), (-0.035, top, 0.0008), (-0.0435, top, 0.0008)], 0.0062, -0.0062, 0.0004)
    g.box('bolt', 'Black', -0.0455, -0.0335, 0.054, 0.0565, 0.0186)
    g.plate('bolt', 'Black', [(0.1065, 0.054), (0.1145, 0.054), (0.1135, top), (0.1085, top)], 0.0036, 0, 0.0003)
    dot(g, 'bolt', -0.0455, top - 0.0026, 0.0062, 0.0011)
    dot(g, 'bolt', -0.0455, top - 0.0026, -0.0062, 0.0011)
    dot(g, 'bolt', 0.1082, top - 0.0022, 0, 0.0013)
    return g


def dot(g, node, x, y, z, r):
    """A sight dot facing the shooter."""
    g.turned(node, 'Dot', (x + 0.0004, y, z), (x - 0.0005, y, z), [(0, r), (0.0008, r), (0.0009, 0)], 12)


def luger():
    """Luger P08: 222 mm long, 100 mm tapered barrel, 55 degree grip, toggle lock that folds upward.
    Outline traced from a side-on photograph."""
    g = Rifle()
    S, bore = 0.000314, 0.040
    P = lambda px, py, r=None: (0.030 + (355 - px) * S, bore + (166 - py) * S) + ((r,) if r is not None else ())
    b = 'Blued'
    # frame with its rounded rear, side plate step and trigger guard
    g.plate('body', b, [P(238, 190, 0.002), P(236, 232, 0.003), P(272, 236), P(390, 210), P(405, 232, 0.01), P(440, 300), P(600, 330), P(590, 262, 0.01), P(606, 232, 0.02), P(655, 205, 0.004),
                        P(668, 185, 0.004), P(664, 128, 0.01), P(630, 108, 0.01), P(590, 118, 0.02), P(540, 140, 0.03), P(400, 150), P(400, 190)], 0.0235, 0, 0.0022, 0.0012, steps=3)
    g.guard([P(250, 226), P(410, 216), P(412, 262), P(380, 300, 0.012), P(345, 316, 0.018), P(305, 310, 0.016), P(276, 280, 0.014), P(274, 240, 0.01)],
            [P(296, 238), P(372, 232), P(380, 258), P(364, 290), P(338, 303), P(308, 298), P(288, 274), P(286, 250)], 0.0085, b, 0.006)
    g.path('body', 'Worn', [P(352, 226), P(366, 244), P(368, 262), P(358, 286), P(340, 302)], 0.0023, 10, 0.0036)
    g.plate('body', 'Worn', [P(308, 130), P(398, 130), P(398, 206, 0.002), P(308, 206, 0.002)], 0.0265, 0, 0.0008)                      # side plate
    for s in (-1, 1):
        g.turned('body', b, (*P(292, 200), s * 0.009), (*P(292, 200), s * 0.0148), [(0, 0.0052), (0.0045, 0.0052), (0.0055, 0.0042), (0.0055, 0)], 20)        # takedown lever
        g.plate('body', b, [P(240, 178), P(300, 178), P(300, 196), P(240, 196)], 0.003, s * 0.0122, 0.0006)
        g.turned('body', b, (*P(405, 270), s * 0.009), (*P(405, 270), s * 0.0165), [(0, 0.0058), (0.0062, 0.0058), (0.0075, 0.0045), (0.0075, 0)], 20)        # magazine button
        g.plate('body', 'Worn', [P(610, 140, 0.003), P(632, 150, 0.003), P(600, 200, 0.003), P(584, 190, 0.003)], 0.002, s * 0.0122, 0.0005)                  # safety lever
    # grip: checkered black panels on a swept-back frame
    front = [P(412, 250), P(425, 300), P(448, 350), P(482, 410), P(520, 470), P(552, 520), P(575, 556)]
    back = [P(600, 262), P(592, 300), P(600, 345), P(630, 395), P(668, 440), P(700, 482), P(712, 515)]
    fine = lambda pts, t: tuple(np.array([np.interp(t, np.linspace(0, 1, len(pts)), [q[i] for q in pts]) for i in (0, 1)]))
    rows = [(fine(front, k / 14), fine(back, k / 14), 0.0108) for k in range(15)]
    g.loft('body', b, rows, 5, 20)
    for s in (-1, 1):
        g.plate('body', 'Checker', [P(414, 232, 0.008), P(588, 228, 0.008), P(584, 290, 0.03), P(598, 350, 0.04), P(640, 410, 0.03), P(704, 474, 0.01), P(640, 484, 0.012), P(618, 542, 0.012), P(584, 552, 0.01),
                                    P(540, 490, 0.05), P(470, 385, 0.05), P(428, 300, 0.03)], 0.0068, s * 0.0125, 0.0026, 0.004, steps=3)
        g.screw(*P(652, 493), 0.0122, 0.004)
    # receiver fork and barrel (they slide together on the real gun, and stay put here)
    for s in (-1, 1):
        g.plate('body', b, [P(262, 130, 0.002), P(398, 130), P(540, 128), P(600, 122, 0.01), P(600, 140), P(540, 156), P(262, 176)], 0.0042, s * 0.0095, 0.0008)
    g.plate('body', b, [P(262, 130, 0.003), P(322, 130), P(322, 178), P(238, 190), P(238, 160, 0.003), P(258, 158)], 0.0215, 0, 0.0025, steps=3)
    m = lambda px: P(px, 0)[0]
    g.lathe('barrel', b, [(m(262), 0), (m(262), 0.0098), (m(246), 0.0098), (m(236), 0.0086), (m(200), 0.0078)], bore, seg=28)
    g.lathe('barrel', 'Barrel', [(m(200), 0.0078), (m(64), 0.0066), (m(62), 0.0066), (m(58), 0.0079), (m(22), 0.0079)], bore, seg=28)
    g.crown('barrel', m(10), 0.0078, 0.0045, 'Barrel', bore, 28)
    top = 0.0585
    g.plate('barrel', 'Barrel', [(m(58), bore + 0.006), (m(20), bore + 0.006), (m(26), bore + 0.0095, 0.002), (m(52), bore + 0.0095, 0.002)], 0.0078, 0, 0.0012)
    g.plate('barrel', 'Black', [(m(52), bore + 0.009), (m(27), bore + 0.009), (m(38), top), (m(44), top)], 0.0022, 0, 0.0003)               # inverted-V front blade
    dot(g, 'barrel', m(43.5), top - 0.0017, 0, 0.00095)
    # breech block and the two toggle links; the game bends them at the knee
    yb = bore + 0.005
    g.box('bolt', 'Worn', m(528), m(330), bore - 0.002, bore + 0.0112, 0.0128, 0, 0.0016)
    g.plate('bolt', 'Worn', [(m(440), bore + 0.011), (m(360), bore + 0.011), (m(372), bore + 0.0135), (m(430), bore + 0.0135)], 0.005, 0, 0.0005)                  # extractor
    A, K, R = (m(520), yb), (m(592), yb + 0.0012), (m(656), yb - 0.001)
    g.pivots['linkA'] = (*A, 0)
    g.pivots['linkB'] = (*R, 0)
    g.plate('linkA', b, [(A[0] + 0.003, A[1] - 0.0055, 0.003), (A[0] + 0.004, A[1] + 0.005, 0.003), (K[0] - 0.002, K[1] + 0.0066, 0.003), (K[0] - 0.003, K[1] - 0.0055, 0.003)], 0.0112, 0, 0.0016)
    g.plate('linkB', b, [(K[0] + 0.0035, K[1] - 0.006, 0.004), (K[0] + 0.0035, K[1] + 0.0062, 0.004), (R[0] - 0.003, R[1] + 0.006, 0.005), (R[0] - 0.004, R[1] - 0.006, 0.005)], 0.0155, 0, 0.0018)
    for s in (-1, 1):                                                          # knurled toggle knobs
        g.turned('linkB', b, (K[0], K[1], s * 0.0075), (K[0], K[1], s * 0.0205), [(0, 0.0055), (0.0035, 0.0058), (0.0045, 0.0098), (0.011, 0.0102), (0.0125, 0.0092), (0.0125, 0.004), (0.0118, 0.0035), (0.0118, 0)], 28)
        for i in range(28):
            t = 2 * PI * i / 28
            q = (K[0] + 0.0101 * math.cos(t), K[1] + 0.0101 * math.sin(t))
            g.rod('linkB', b, (*q, s * 0.0122), (*q, s * 0.0186), 0.0006, 4)
        g.turned('linkB', 'Worn', (*R, s * 0.006), (*R, s * 0.0084), [(0, 0.0036), (0.002, 0.0036), (0.0024, 0.003), (0.0024, 0)], 14)
    for s in (-1, 1):                                                          # rear notch on the back link
        g.plate('linkB', 'Black', [(R[0] + 0.0035, R[1] + 0.004), (R[0] - 0.0035, R[1] + 0.004), (R[0] - 0.0025, top, 0.001), (R[0] + 0.0015, top, 0.001)], 0.0042, s * 0.0036, 0.0003)
        dot(g, 'linkB', R[0] - 0.0026, top - 0.0018, s * 0.0036, 0.0008)
    g.path('body', b, [(m(652), P(0, 198)[1], -0.005), (m(662), P(0, 212)[1], -0.005), (m(662), P(0, 212)[1], 0.005), (m(652), P(0, 198)[1], 0.005)], 0.0013, 6)          # lanyard loop
    # magazine: blued tube, round wooden-style base with its button
    lean = 0.5
    t0, b0 = P(0, 196)[1], P(0, 560)[1]
    sh = lean * (t0 - b0)
    x0 = P(408, 0)[0]
    g.plate('magazine', b, [(x0 - lean * 0.0168, t0 - 0.0168), (x0 - 0.0305 - lean * 0.0168, t0 - 0.0228), (x0 - 0.0305 - sh, b0 + 0.004), (x0 - sh + 0.002, b0 - 0.002)], 0.0136, 0, 0.0022, 0.001, steps=3)
    g.pocket(b, (x0, t0), (x0 - 0.0305, t0 - 0.006), 0.0136, 0.0168, 0.0022, lean, lean)
    q0, q1 = np.array([x0 - 0.006 - 0.2 * sh, t0 - 0.2 * (t0 - b0)]), np.array([x0 - 0.006 - 0.88 * sh, t0 - 0.88 * (t0 - b0)])
    n = np.array([-(q1 - q0)[1], (q1 - q0)[0]]) / math.dist(q0, q1) * 0.0012
    for s in (-1, 1):
        g.plate('magazine', 'Black', [q0 - n, q1 - n, q1 + n, q0 + n], 0.0006, s * 0.0068, 0)                 # follower slot
        g.turned('magazine', 'Worn', (*(q0 * 0.9 + q1 * 0.1), s * 0.0066), (*(q0 * 0.9 + q1 * 0.1), s * 0.0092), [(0, 0.0036), (0.002, 0.0036), (0.0026, 0.0028), (0.0026, 0)], 16)
    fx = x0 - sh
    g.plate('magazine', 'Frame', [(fx + 0.0035, b0 - 0.001), (fx - 0.033, b0 + 0.006), (fx - 0.0385, b0 - 0.004, 0.005), (fx - 0.002, b0 - 0.012, 0.005)], 0.0215, 0, 0.004, 0.002, steps=3)
    for s in (-1, 1):
        g.turned('magazine', 'Frame', (fx - 0.018, b0 - 0.003, s * 0.009), (fx - 0.018, b0 - 0.003, s * 0.014), [(0, 0.0065), (0.004, 0.0065), (0.005, 0.005), (0.005, 0)], 20)
    g.lips(x0 - 0.029, x0 - 0.001, t0 - 0.0058, 0.0136, 0.0075, 0.0052)
    return g


def deagle():
    """Desert Eagle Mark XIX .50 AE in brushed stainless with the integral brake and rubber grip, 273 mm long.
    Outline traced from a side-on photograph."""
    g = Rifle()
    S, bore = 0.000426, 0.040
    P = lambda px, py, r=None: (0.030 + (1197 - px) * S, bore + (840 - py) * S) + ((r,) if r is not None else ())
    X = lambda px: P(px, 0)[0]
    Y = lambda py: P(0, py)[1]
    b = 'Brushed'
    # frame, dust cover, tang, squared guard
    g.plate('body', b, [P(870, 905), P(1300, 905), P(1352, 900), P(1392, 897), P(1440, 910, 0.0015), P(1434, 918, 0.001), P(1392, 918, 0.008), P(1362, 940, 0.02), P(1350, 975), P(1240, 975), P(1228, 930, 0.006),
                        P(1120, 926), P(870, 912)], 0.0315, 0, 0.0022, 0.001, steps=3)
    g.guard([P(1110, 900), P(1250, 905), P(1246, 1000), P(1196, 996, 0.006), P(1120, 996, 0.003), P(1112, 988, 0.002), P(1116, 944), P(1106, 920)],
            [P(1130, 940, 0.004), P(1208, 924, 0.01), P(1212, 965), P(1196, 984), P(1124, 986), P(1124, 960)], 0.013, b, 0.004)
    g.path('body', 'Black', [P(1194, 922), P(1204, 940), P(1206, 955), P(1198, 972), P(1184, 985)], 0.0026, 10, 0.004)
    # slide (moves): tall flat-sided block behind the fixed barrel
    sec = [(-0.016, Y(905)), (0.016, Y(905)), (0.016, Y(840)), (0.0112, Y(803)), (-0.0112, Y(803)), (-0.016, Y(840))]
    full = lambda top: [(-0.016, Y(905)), (0.016, Y(905)), (0.016, Y(840)), (0.0112, top), (-0.0112, top), (-0.016, Y(840))]
    g.bar('bolt', b, sec, X(1356), X(1186), 0.0012, 0.0015)
    g.bar('bolt', b, [(-0.016, Y(905)), (0.016, Y(905)), (0.016, Y(852)), (-0.003, Y(852)), (-0.006, Y(806)), (-0.0112, Y(806)), (-0.016, Y(840))], X(1186), X(1098), 0, 0.001)      # port side
    g.plate('bolt', b, [P(1098, 905), P(874, 905), P(874, 857), P(1098, 857)], 0.032, 0, 0.0012, 0.001)                                  # slide rails run forward under the barrel
    serrate(g, 'bolt', X(1352), 9, Y(900), Y(838), 0.0161, 0.0056, 0.0022, 0.0022)
    g.plate('bolt', b, [P(1386, 896), P(1352, 900), P(1352, 806), P(1366, 812, 0.006)], 0.028, 0, 0.003, 0.002)
    for s in (-1, 1):                                                          # big ambidextrous safety
        g.turned('bolt', 'Black', (*P(1328, 843), s * 0.0145), (*P(1328, 843), s * 0.0205), [(0, 0.0078), (0.0048, 0.0078), (0.006, 0.0066), (0.006, 0)], 24)
        g.plate('bolt', 'Black', [P(1328, 826, 0.004), P(1282, 826, 0.004), P(1274, 836, 0.003), P(1300, 852, 0.004), P(1328, 860, 0.004)], 0.0036, s * 0.0178, 0.0011)
        g.turned('bolt', 'Worn', (*P(1328, 843), s * 0.02), (*P(1328, 843), s * 0.0208), [(0, 0.0034), (0.0007, 0.0034), (0.0008, 0)], 12)
    g.plate('body', 'Black', [P(1350, 870), P(1374, 866), P(1380, 840), P(1398, 826, 0.002), P(1392, 818, 0.002), P(1362, 832)], 0.008, 0, 0.0012, 0.001)                       # hammer
    g.turned('body', 'Worn', (X(1186), bore + 0.0045, 0), (X(1110), bore + 0.0045, 0), [(0, 0), (0, 0.0095), (X(1110) - X(1186), 0.0095), (X(1110) - X(1186), 0)], 24)          # chamber behind the port
    # fixed barrel: triangular top, rail on the rib, flutes, four brake slots
    low, shoulder, peak = Y(856), Y(834), Y(815)
    tri = [(-0.0158, low), (0.0158, low), (0.0158, shoulder), (0.0078, peak), (-0.0078, peak), (-0.0158, shoulder)]
    g.bar('barrel', 'Brushed', tri, X(1098), X(866), 0.0012, 0.0016)
    for k in range(4):                                                         # ribs between the brake cuts
        g.bar('barrel', 'Brushed', tri, X(866) + 0.0025 + k * 0.0062, X(866) + 0.0060 + k * 0.0062, 0.0004, 0.0014)
    g.bar('barrel', 'Black', [(q[0] * 0.8, bore + (q[1] - bore) * 0.8) for q in tri], X(868), X(812), 0)
    g.bar('barrel', 'Brushed', tri, X(820), X(803), 0.0016, 0.0016)
    g.plate('barrel', 'Brushed', [P(874, 905), P(822, 908, 0.004), P(803, 880, 0.006), P(803, 848), P(874, 848)], 0.0316, 0, 0.0022, steps=3)                                 # muzzle block under the brake
    g.crown('barrel', X(802), 0.0112, 0.0066, 'Brushed', Y(838), 24)
    g.lathe('barrel', 'Worn', [(X(803), 0), (X(803) + 0.0008, 0.0036), (X(803) + 0.0008, 0)], Y(886), seg=12)
    n = 9
    for i in range(n):
        x = X(1082) + i * 0.01
        g.bar('barrel', 'Brushed', [(-0.0072, peak - 0.0026), (0.0072, peak - 0.0026), (0.0092, peak + 0.0012), (0.0078, peak + 0.0034), (-0.0078, peak + 0.0034), (-0.0092, peak + 0.0016)], x, x + 0.0053, 0.0004)
    for s in (-1, 1):
        g.plate('barrel', 'Worn', [P(1095, 824, 0.002), P(868, 830), P(868, 838), P(1080, 838, 0.002)], 0.0008, s * 0.0147, 0.0002, warp=lambda q: np.array([q[0], q[1], q[2] * (1 - 14 * max(0, q[1] - shoulder))]))
    g.rail(X(1088), X(850), Y(911), 0.0098, 'body', 'Metal', True)                                           # lower rail
    # rubber grip with its finger-swept front, stippled
    front = [P(1236, 930), P(1238, 960), P(1240, 1010), P(1242, 1060), P(1246, 1100), P(1236, 1146)]
    back = [P(1350, 940), P(1350, 975), P(1366, 1010), P(1390, 1050), P(1398, 1095), P(1398, 1128)]
    lerp = lambda pts, t: tuple(np.array([np.interp(t, np.linspace(0, 1, len(pts)), [q[i] for q in pts]) for i in (0, 1)]))
    rows = [(lerp(front, k / 14), lerp(back, k / 14), 0.0158 + 0.0008 * math.sin(k / 14 * PI)) for k in range(15)]
    g.loft('body', b, [(a, c, 0.0128) for a, c, h in rows], 4, 20)
    g.loft('body', 'Rubber', [((a[0] - 0.0035, a[1]), (c[0] + 0.0012 - 0.0042 * min(1, k / 3), c[1]), h) for k, (a, c, h) in enumerate(rows[1:13])], 3.2, 24)
    for k in range(8):                                                         # ridged front strap, as on the blueprint
        px, py = 1240 + 0.75 * k, 996 + k * 13
        g.box('body', 'Black', X(px) - 0.0012, X(px) + 0.0007, Y(py) - 0.0009, Y(py) + 0.0009, 0.018, 0, 0.0003)
    for s in (-1, 1):
        g.plate('body', 'Stipple', [P(1256, 950, 0.003), P(1338, 958, 0.006), P(1352, 1010, 0.02), P(1376, 1050, 0.02), P(1384, 1108, 0.006), P(1256, 1112, 0.004)], 0.0016, s * 0.0162, 0.0006)
        g.plate('body', 'Rubber', [P(1260, 990, 0.004), P(1340, 1076, 0.006), P(1330, 1092, 0.006), P(1260, 1040, 0.004)], 0.0012, s * 0.017, 0.0005)
        g.turned('body', 'Rubber', (*P(1302, 1028), s * 0.0155), (*P(1302, 1028), s * 0.0182), [(0, 0.009), (0.0023, 0.009), (0.0027, 0.0082), (0.0027, 0.006), (0.0022, 0.0058), (0.0022, 0)], 24)
        g.screw(*P(1370, 1071), 0.0164, 0.0032, mat='Worn')
        g.plate('body', 'Black', [P(1194, 912), P(1284, 908), P(1284, 920, 0.001), P(1200, 924, 0.002)], 0.002, s * 0.0166, 0.0005)                                          # slide stop
    for px, py, r in ((1121, 909, 0.0042), (1120, 930, 0.003), (1219, 980, 0.0032)):
        g.screw(*P(px, py), 0.0156 if py < 950 else 0.0066, r, mat='Black', slot=False)
    # magazine
    (xf, yf), (xb, yb) = P(1252, 900), P(1340, 906)
    g.plate('magazine', 'Metal', [(xf + 0.026 * 0.0171, yf - 0.0171), (xb - 0.139 * 0.0171, yb - 0.0171), P(1372, 1132), P(1246, 1132)], 0.0205, 0, 0.0035, 0.002, steps=3)
    g.pocket('Metal', (xf, yf), (xb, yb), 0.0205, 0.0171, 0.0038, -0.026, 0.139)
    g.plate('magazine', 'Metal', [P(1234, 1144, 0.002), P(1362, 1144, 0.002), P(1362, 1154, 0.002), P(1240, 1155, 0.002)], 0.029, 0, 0.0015)
    g.lips(X(1338), X(1254), Y(906), 0.0205, 0.0104, 0.0022)
    # sights, tops level
    top = Y(791)
    g.box('bolt', 'Black', X(1332), X(1308), Y(806), Y(798), 0.02)
    for s in (-1, 1):
        g.plate('bolt', 'Black', [P(1332, 800), P(1308, 800), (X(1312), top, 0.0006), (X(1330), top, 0.0006)], 0.0068, s * 0.0066, 0.0004)
        dot(g, 'bolt', X(1331), top - 0.0024, s * 0.0066, 0.0011)
    g.plate('barrel', 'Black', [(X(842), peak - 0.001), (X(812), peak - 0.001), (X(826), top), (X(838), top)], 0.0038, 0, 0.0004)
    dot(g, 'barrel', X(837.5), top - 0.0022, 0, 0.0012)
    return g


def m4a1():
    """M4A1 with the free-floated flat dark earth rail from the reference photo, folding sights, adjustable stock.
    Outline traced from a side-on photograph; 838 mm long."""
    g = Rifle()
    S = 0.001105
    P = lambda px, py, r=None: (0.050 + (510 - px) * S, BORE + (734 - py) * S) + ((r,) if r is not None else ())
    X = lambda px: P(px, 0)[0]
    Y = lambda py: P(0, py)[1]
    m, f = 'Metal', 'Frame'
    # lower receiver with the flared magazine well
    g.plate('body', m, [P(590, 744, 0.002), P(412, 744, 0.001), P(412, 752), P(416, 796, 0.002), P(476, 808, 0.003), P(480, 786, 0.006), P(540, 783), P(552, 778, 0.01), P(572, 764, 0.008), P(592, 758, 0.003)], 0.0225, 0, 0.0018, 0.001)
    g.plate('body', m, [P(413, 766), P(478, 772), P(476, 808, 0.003), P(414, 796, 0.003)], 0.0285, 0, 0.0032, 0.002, warp=lambda q: np.array([q[0], q[1], q[2] * (1 + 2.2 * max(0, 0.0 - q[1]))]))
    g.guard([P(478, 780), P(544, 778), P(546, 800, 0.006), P(530, 813, 0.01), P(496, 813, 0.01), P(480, 802, 0.006)],
            [P(484, 786), P(534, 785), P(537, 797), P(526, 808.5), P(499, 808.5), P(486, 799)], 0.0125, m, 0.004)
    g.trigger(0.0525, Y(784), 'Worn', 0.022)
    g.plate('body', m, [P(528, 780), P(574, 762), P(577, 790, 0.004), P(536, 796, 0.004)], 0.0205, 0, 0.0016, 0.001)
    # upper receiver, forward assist, deflector, real ejection port
    top = [(-0.0155, Y(744)), (0.0155, Y(744)), (0.0168, Y(734)), (0.0158, Y(722)), (0.0105, Y(714)), (-0.0105, Y(714)), (-0.0158, Y(722)), (-0.0168, Y(734))]
    g.bar('body', m, top, X(582), X(470), 0.001, 0.002)
    g.bar('body', m, [(-0.0155, Y(744)), (0.0155, Y(744)), (0.0162, Y(739.5)), (0.004, Y(739)), (0.004, Y(724)), (0.0155, Y(723)), (0.0105, Y(714)), (-0.0105, Y(714)), (-0.0158, Y(722)), (-0.0168, Y(734))], X(470), X(423), 0, 0.0008)
    g.bar('body', m, top, X(423), X(407), 0.001, 0.002)
    g.plate('body', m, [(X(469), Y(741)), (X(424), Y(741)), (X(425), Y(751), 0.002), (X(468), Y(751), 0.002)], 0.0016, 0.0185, 0.0005)                                  # open dust cover
    g.rod('body', 'Worn', (X(470), Y(741), 0.0178), (X(422), Y(741), 0.0178), 0.0014, 8)
    g.plate('body', m, [(X(492), Y(742)), (X(471), Y(740)), (X(472), Y(724), 0.003), (X(484), Y(724), 0.004)], 0.008, 0.0178, 0.0025, 0.002)
    g.turned('body', m, (X(498), Y(731), 0.012), (X(530), Y(727), 0.0255), [(0, 0.0075), (0.02, 0.0072), (0.022, 0.006), (0.03, 0.006), (0.0305, 0.0078), (0.036, 0.0078), (0.0368, 0.0068), (0.0368, 0)], 18)
    g.rail(X(581), X(408), Y(714.5))
    for s in (-1, 1):                                                          # controls
        g.turned('body', m, (*P(540, 766), s * 0.0105), (*P(540, 766), s * 0.0145), [(0, 0.0046), (0.0032, 0.0046), (0.004, 0.0038), (0.004, 0)], 16)
        g.plate('body', m, [P(541, 762.5), P(526, 764, 0.001), P(526, 768, 0.001), P(541, 769.5)], 0.0026, s * 0.0136, 0.0006)
    g.plate('body', m, [P(468, 748, 0.001), P(456, 748, 0.001), P(458, 766, 0.002), P(466, 766, 0.002)], 0.003, -0.0128, 0.0008)                                        # bolt catch
    g.turned('body', m, (*P(462, 764), 0.0105), (*P(462, 764), 0.0148), [(0, 0.0048), (0.0035, 0.0048), (0.0043, 0.0038), (0.0043, 0)], 16)                                 # magazine release
    g.plate('body', m, [P(478, 758, 0.002), P(454, 758, 0.002), P(454, 771, 0.003), P(470, 771, 0.003)], 0.0015, 0.0122, 0.0006)
    for px, py, r in ((418, 756, 0.0036), (572, 754, 0.0036), (497, 765, 0.0018), (520, 764, 0.0018)):
        g.pin(*P(px, py), 0.0114, r)
    # rubbery pistol grip
    front = [P(532, 784), P(540, 800), P(537, 816), P(545, 836), P(550, 856), P(556, 872)]
    back = [P(566, 776), P(573, 790), P(578, 806), P(586, 828), P(592, 850), P(596, 866)]
    lerp = lambda pts, t: tuple(np.array([np.interp(t, np.linspace(0, 1, len(pts)), [q[i] for q in pts]) for i in (0, 1)]))
    rows = [(lerp(front, k / 14), lerp(back, k / 14), 0.0118 + 0.0035 * math.sin(min(1, k / 14 * 1.4) * PI / 2)) for k in range(15)]
    g.loft('body', f, rows, 2.7, 24)
    for s in (-1, 1):
        g.plate('body', 'Stipple', [P(543, 796, 0.004), P(570, 792, 0.004), P(589, 852, 0.004), P(555, 858, 0.004), P(546, 826, 0.01)], 0.0016, s * 0.0149, 0.0007)
    # charging handle (only your hand moves it) and the bolt carrier seen through the port
    g.plate('handle', m, [(X(592), Y(716)), (X(592), Y(722)), (X(440), Y(722)), (X(440), Y(718)), (X(570), Y(716))], 0.0095, 0, 0.0006)
    g.plate('handle', m, [(X(592), Y(714.5), 0.0015), (X(592), Y(723), 0.0015), (X(581), Y(723), 0.001), (X(581), Y(714.5), 0.001)], 0.042, 0, 0.0016)
    g.plate('handle', m, [(X(594), Y(714), 0.001), (X(594), Y(723.5), 0.001), (X(576), Y(722), 0.001), (X(576), Y(716), 0.001)], 0.007, -0.0205, 0.0012)
    g.lathe('bolt', 'Brushed', [(X(540), 0), (X(540), 0.0088), (X(434), 0.0088), (X(434), 0.0075), (X(424), 0.0075), (X(424), 0)], Y(731.5), 0.0035, seg=24)
    for i in range(5):
        g.box('bolt', 'Worn', X(466) + i * 0.005, X(466) + 0.0022 + i * 0.005, Y(735), Y(728), 0.0006, 0.0124, 0)
    # buffer tube, castle nut, six-position stock
    g.lathe('body', m, [(X(752), 0), (X(752), 0.0135), (X(750), 0.0145), (X(606), 0.0145), (X(606), 0.0178), (X(600), 0.0178), (X(600), 0.0145), (X(590), 0.0145)], Y(734), seg=28)
    g.plate('body', m, [P(592, 716, 0.003), P(588, 716), P(588, 752), P(592, 754, 0.003)], 0.03, 0, 0.0008)
    D = 36                                                                     # the stock is drawn out this many pixels
    Q = lambda px, py, r=None: P(px + D, py, r)
    g.plate('stock', f, [Q(606, 717.5, 0.003), Q(752, 716, 0.004), Q(758, 724, 0.004), Q(758, 748), Q(700, 756), Q(640, 754, 0.008), Q(606, 744, 0.004)], 0.038, 0, 0.006, 0.002, steps=3)
    g.plate('stock', f, [Q(648, 748), Q(758, 746), Q(762, 800, 0.006), Q(752, 824, 0.004), Q(692, 842, 0.005), Q(686, 834, 0.004), Q(664, 786, 0.01), Q(630, 766, 0.01), Q(628, 754, 0.004)], 0.027, 0, 0.0045, 0.002,
            [[Q(700, 764, 0.005), Q(744, 762, 0.005), Q(746, 806, 0.006), Q(738, 815, 0.005), Q(700, 830, 0.006), Q(692, 800, 0.01), Q(676, 776, 0.01)]], 0.006, None, 3)
    g.plate('stock', f, [Q(646, 758, 0.003), Q(674, 760, 0.003), Q(662, 784, 0.004), Q(652, 780, 0.004)], 0.011, 0, 0.002)                                                  # release lever
    g.plate('stock', 'Rubber', [Q(757, 718, 0.005), Q(764, 720, 0.004), Q(766, 802, 0.006), Q(754, 830, 0.004), Q(749, 826), Q(757, 800)], 0.036, 0, 0.0025, 0.001)
    for i in range(8):
        g.box('stock', 'Black', X(766 + D) - 0.0004, X(764.5 + D), Y(800) + i * 0.0105, Y(800) + i * 0.0105 + 0.0035, 0.028, 0, 0.0003)
    for s in (-1, 1):
        g.plate('stock', 'Stipple', [Q(614, 730, 0.003), Q(744, 726, 0.003), Q(744, 742, 0.004), Q(650, 746, 0.004), Q(614, 742, 0.003)], 0.0014, s * 0.0191, 0.0005)
    # free-floated rail: round tube with vents, four rails, black panels
    x0, x1 = X(405), X(115)
    half, yc = 0.0195, Y(733)
    oct_ = [(half * math.cos(t), yc + half * 1.02 * math.sin(t)) for t in (PI / 8 + k * PI / 4 for k in range(8))]
    bore_hole = [(0.0145 * math.cos(-t), yc + 0.0145 * math.sin(-t)) for t in (k * PI / 7 for k in range(14))]
    g.bar('body', 'Tan', oct_, x0, x1, 0.001, 0.003, [bore_hole])
    g.rail(x0, x1, yc + 0.0188, 0.0106, 'body', 'Tan')
    g.rail(x0, x1, yc - 0.0188, 0.0106, 'body', 'Tan', True)
    g.side_rail(x0, x1, yc, 0.019)
    for i in range(23):                                                        # lightening holes along the shoulders
        x = x0 + 0.012 + i * 0.0132
        for s in (-1, 1):
            for v in (-1, 1):
                a = np.array([x, yc + v * 0.0135, s * 0.0135])
                d = np.array([0, v, s]) / math.sqrt(2)
                g.turned('body', 'Black', a - d * 0.002, a + d * 0.0006, [(0, 0.0038), (0.0024, 0.0038), (0.0026, 0)], 10)
    for s in (-1, 1):
        g.plate('body', 'Rubber', [(x0 + 0.004, yc - 0.0085), (x0 + 0.185, yc - 0.0085), (x0 + 0.185, yc + 0.0085), (x0 + 0.004, yc + 0.0085)], 0.0055, s * 0.0262, 0.0015, 0.003)
        for i in range(12):
            g.plate('body', 'Black', [(x0 + 0.01 + i * 0.0145, yc - 0.006), (x0 + 0.018 + i * 0.0145, yc - 0.006), (x0 + 0.02 + i * 0.0145, yc + 0.006), (x0 + 0.012 + i * 0.0145, yc + 0.006)], 0.0005, s * 0.0291, 0, 0.001)
    # barrel, gas block, pinned flash hider
    g.lathe('barrel', 'Barrel', [(x0 - 0.002, 0.0125), (x0 + 0.02, 0.0125), (x0 + 0.03, 0.0098), (0.47, 0.0095)], seg=24)
    g.lathe('barrel', 'BarrelTip', [(0.47, 0.0095), (0.53, 0.0093), (0.531, 0.0082), (0.55, 0.0082)], seg=24)
    g.lathe('device', m, [(0.545, 0.0082), (0.546, 0.0108), (0.552, 0.0112), (0.553, 0.0105)], seg=24)
    cage = lambda x, t: 1 - 0.36 * (1 if math.cos(6 * t) > 0.62 else 0) * (1 if 0.5625 < x < 0.5855 else 0)
    g.lathe('device', m, [(0.553, 0.0105), (0.561, 0.0112), (0.563, 0.0112), (0.585, 0.0112), (0.587, 0.0112), (0.591, 0.0112), (0.592, 0.0104), (0.592, 0.006), (0.591, 0.0046)], seg=48, flute=cage)
    g.lathe('device', 'Black', [(0.591, 0.0046), (0.565, 0.0044), (0.565, 0)], seg=20)
    g.crown('barrel', 0.552, 0.0082, 0.0044, 'BarrelTip')
    # thirty round magazine, gently curved
    (xf, yf), (xb, yb) = P(414, 752), P(474, 752)
    mag = [(xf - 0.001, yf - 0.0104), (xb - 0.0006, yb - 0.0104), P(476, 800), P(470, 860, 0.1), P(462, 905), P(404, 896), P(412, 850, 0.1), P(415, 800)]
    g.plate('magazine', f, mag, 0.0225, 0, 0.0032, 0.001, steps=3)
    g.pocket(f, (xf, yf), (xb, yb), 0.0225, 0.0104, 0.0035, 0.09, 0.05)
    for s in (-1, 1):                                                          # pressed ribs
        for k in range(4):
            a = 0.14 + k * 0.24
            pts = [(P(474, 812), P(415, 808)), (P(470, 856), P(411, 850)), (P(463, 894), P(406, 886))]
            line = [np.array(u) * (1 - a) + np.array(v) * a for u, v in pts]
            g.plate('magazine', f, [line[0] - [0.002, 0], line[1] - [0.002, 0], line[2] - [0.002, 0], line[2] + [0.002, 0], line[1] + [0.002, 0], line[0] + [0.002, 0]], 0.0018, s * 0.0112, 0.0006, tint=1.15)
    g.plate('magazine', f, [P(402, 894), P(464, 904), P(463, 916, 0.002), P(400, 905, 0.002)], 0.027, 0, 0.002)
    g.lips(X(472), X(416), Y(751.5), 0.0225, 0.0072)
    # folding iron sights, up. Hidden by the game when an optic is fitted.
    line = Y(734) + 0.0665
    base = Y(714.5) + 0.0085
    rx = X(566)
    g.plate('scope', 'Black', [(rx - 0.016, base - 0.003), (rx + 0.016, base - 0.003), (rx + 0.016, base + 0.006, 0.002), (rx - 0.016, base + 0.006, 0.002)], 0.027, 0, 0.0012)
    for s in (-1, 1):
        g.plate('scope', 'Black', [(rx - 0.006, base + 0.003), (rx + 0.008, base + 0.003), (rx + 0.005, line - 0.002), (rx + 0.003, line + 0.009, 0.003), (rx - 0.003, line + 0.009, 0.003), (rx - 0.004, line - 0.002)], 0.0025, s * 0.0118, 0.0006)
    g.turned('scope', 'Black', (rx - 0.0015, line, 0), (rx + 0.0025, line, 0), [(0, 0.0062), (0, 0.0082), (0.0006, 0.0088), (0.0034, 0.0088), (0.004, 0.0082), (0.004, 0.0062), (0, 0.0062)], 32)      # peep
    g.plate('scope', 'Black', [(rx - 0.001, base + 0.004), (rx + 0.002, base + 0.004), (rx + 0.002, line - 0.008), (rx - 0.001, line - 0.008)], 0.008, 0, 0.0004)
    g.rod('scope', 'Worn', (rx, line - 0.012, 0.011), (rx, line - 0.012, 0.0185), 0.0045, 14)
    fx = x1 - 0.022
    g.plate('scope', 'Black', [(fx - 0.018, base - 0.003), (fx + 0.018, base - 0.003), (fx + 0.018, base + 0.006, 0.002), (fx - 0.018, base + 0.006, 0.002)], 0.027, 0, 0.0012)
    for s in (-1, 1):                                                          # curved protective ears
        g.plate('scope', 'Black', [(fx - 0.007, base + 0.004), (fx + 0.008, base + 0.004), (fx + 0.005, line - 0.004), (fx + 0.004, line + 0.0085, 0.002), (fx - 0.004, line + 0.0085, 0.002), (fx - 0.005, line - 0.004)], 0.0026,
                s * 0.0112, 0.0006, warp=lambda q, s=s: np.array([q[0], q[1], q[2] - s * 0.0035 * max(0, (q[1] - line + 0.006) / 0.014)]))
    g.plate('scope', 'Black', [(fx - 0.005, base + 0.004), (fx + 0.005, base + 0.004), (fx + 0.003, line - 0.015), (fx - 0.003, line - 0.015)], 0.0075, 0, 0.0006)
    g.rod('scope', 'Black', (fx, line - 0.016, 0), (fx, line, 0), 0.00115, 10, 0.0002)                        # post
    dot(g, 'scope', fx - 0.0011, line - 0.0013, 0, 0.0008)
    return g


# ---------- export ----------
def rgb(h):
    """sRGB hex to the linear values glTF expects."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


def smooth(tri, limit=0.72):
    """Corner normals: blended across soft edges, split at hard ones. tri is (n, 3, 3)."""
    face = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    unit = face / np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-20)
    keys = np.round(tri.reshape(-1, 3) * 2e5).astype(np.int64)
    _, inv = np.unique(keys, axis=0, return_inverse=True)
    inv = inv.ravel()
    order = np.argsort(inv, kind='stable')
    starts = np.flatnonzero(np.diff(inv[order], prepend=-1))
    out = np.zeros((len(inv), 3))
    for group in np.split(order, starts[1:]):
        f = group // 3
        close = (unit[f] @ unit[f].T) > limit
        out[group] = close.astype(float) @ face[f]
    bad = np.linalg.norm(out, axis=1) < 1e-20
    out[bad] = unit[np.flatnonzero(bad) // 3]
    return out / np.linalg.norm(out, axis=1, keepdims=True)


def shading(rifle):
    """Soft dark corners: how crowded the space just outside each surface is."""
    cell = 0.0025
    pts = []
    for tris in rifle.parts.values():
        t = np.array([[a, b, c] for a, b, c, _ in tris])
        size = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) / 2
        n = np.clip((size / (cell * cell) * 1.6).astype(int) + 1, 1, 6000)
        idx = np.repeat(np.arange(len(t)), n)
        u, v = np.random.default_rng(1).random((2, len(idx)))
        over = u + v > 1
        u[over], v[over] = 1 - u[over], 1 - v[over]
        pts.append(t[idx, 0] + u[:, None] * (t[idx, 1] - t[idx, 0]) + v[:, None] * (t[idx, 2] - t[idx, 0]))
    pts = np.concatenate(pts)
    low = pts.min(0) - 0.03
    shape = np.ceil((pts.max(0) + 0.03 - low) / cell).astype(int)
    grid = np.zeros(shape, np.float32)
    at = ((pts - low) / cell).astype(int)
    grid[at[:, 0], at[:, 1], at[:, 2]] = 1
    near, wide = ndimage.gaussian_filter(grid, 1.6), ndimage.gaussian_filter(grid, 4)

    def look(p, n):
        q1, q2 = ((p + n * 0.006 - low) / cell).T, ((p + n * 0.014 - low) / cell).T
        d = ndimage.map_coordinates(near, q1, order=1) * 1.5 + ndimage.map_coordinates(wide, q2, order=1) * 2.6
        return np.clip(1.06 - d, 0.42, 1.0)
    return look


def write_glb(path, rifle):
    blob = bytearray()
    views, accessors, meshes, nodes, materials, textures, images = [], [], [], [], [], [], []
    mat_ids, tex_ids = {}, {}
    light = shading(rifle)

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
        if target:
            v['target'] = target
        blob.extend(data)
        views.append(v)
        return len(views) - 1

    def accessor(a, kind):
        a = np.asarray(a, np.float32)
        acc = {'bufferView': view(a.tobytes(), 34962), 'componentType': 5126, 'count': len(a), 'type': kind}
        if kind == 'VEC3':
            acc['min'], acc['max'] = a.min(0).tolist(), a.max(0).tolist()
        accessors.append(acc)
        return len(accessors) - 1

    def image(kind):
        if kind not in tex_ids:
            images.append({'bufferView': view(texture(kind)), 'mimeType': 'image/png'})
            textures.append({'source': len(images) - 1, 'sampler': 0})
            tex_ids[kind] = len(textures) - 1
        return tex_ids[kind]

    def material(name):
        if name not in mat_ids:
            colour, rough, tex, bump, _ = MATERIALS[name]
            pbr = {'baseColorFactor': rgb(colour) + [1], 'metallicFactor': 0, 'roughnessFactor': rough}
            m = {'name': name, 'pbrMetallicRoughness': pbr}
            if tex:
                pbr['baseColorTexture'] = {'index': image(tex)}
            if bump:
                rate = {'grain': 42, 'stipple': 46, 'checker': 62}[bump] / MATERIALS[name][4]
                m['normalTexture'] = {'index': image(bump), 'scale': {'grain': 0.22, 'stipple': 0.9, 'checker': 0.9}[bump],
                                      'extensions': {'KHR_texture_transform': {'scale': [rate, rate]}}}
            materials.append(m)
            mat_ids[name] = len(materials) - 1
        return mat_ids[name]

    verts = 0
    for node in dict.fromkeys(n for n, _ in rifle.parts):
        pivot = np.array(rifle.pivots.get(node, (0, 0, 0)), float)
        prims = []
        for (n, mat), tris in rifle.parts.items():
            if n != node:
                continue
            tri = np.array([[a, b, c] for a, b, c, _ in tris])
            tint = np.repeat(np.array([t for *_, t in tris]), 3)
            keep = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-12
            tri, tint = tri[keep], tint[np.repeat(keep, 3)]
            nor = smooth(tri)
            pos = tri.reshape(-1, 3)
            face = np.repeat(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), 3, axis=0)
            axis = np.abs(face).argmax(1)
            u = np.where(axis == 0, pos[:, 2], pos[:, 0])
            v = np.where(axis == 1, pos[:, 2], pos[:, 1])
            uv = np.stack([u, v], 1) * MATERIALS[mat][4]
            ao = light(pos, nor)
            grime = 0.95 + 0.05 * np.sin(pos[:, 0] * 31 + pos[:, 1] * 57) * np.sin(pos[:, 2] * 143 + pos[:, 0] * 11)
            shade = np.ones_like(ao) if mat in ('Dot', 'Glass') else ao * grime * tint
            rows = np.concatenate([np.round(pos - pivot, 6), np.round(nor, 3), np.round(uv, 4), np.round(shade[:, None], 2)], 1).astype(np.float32)
            uniq, index = np.unique(rows, axis=0, return_inverse=True)
            index = index.ravel()
            verts += len(uniq)
            small = len(uniq) < 65536
            idx = index.astype(np.uint16 if small else np.uint32)
            accessors.append({'bufferView': view(idx.tobytes(), 34963), 'componentType': 5123 if small else 5125, 'count': len(idx), 'type': 'SCALAR'})
            ids = len(accessors) - 1
            prims.append({'attributes': {'POSITION': accessor(uniq[:, :3], 'VEC3'), 'NORMAL': accessor(uniq[:, 3:6] / np.maximum(np.linalg.norm(uniq[:, 3:6], axis=1, keepdims=True), 1e-6), 'VEC3'),
                                         'TEXCOORD_0': accessor(uniq[:, 6:8], 'VEC2'), 'COLOR_0': accessor(np.repeat(uniq[:, 8:9], 3, 1), 'VEC3')},
                          'indices': ids, 'material': material(mat)})
        meshes.append({'primitives': prims})
        nodes.append({'name': node, 'mesh': len(meshes) - 1, **({'translation': pivot.tolist()} if pivot.any() else {})})

    while len(blob) % 4:
        blob.append(0)
    doc = {'asset': {'version': '2.0'}, 'extensionsUsed': ['KHR_texture_transform'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
           'nodes': nodes, 'meshes': meshes, 'materials': materials, 'textures': textures, 'images': images,
           'samplers': [{'wrapS': 10497, 'wrapT': 10497}], 'accessors': accessors, 'bufferViews': views,
           'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
    return verts


GUNS = {'AWM': awm, 'SVD': svd, 'Heavy50': heavy, 'Scout': scout, 'Glock': glock, 'Luger': luger, 'Deagle': deagle, 'M4A1': m4a1}

def _tracer(ref_x, bore_py, S):
    P = lambda px, py, r=None: ((ref_x - px) * S - 0.004, BORE + (bore_py - py) * S) + ((r,) if r is not None else ())
    return P, (lambda px: P(px, 0)[0]), (lambda py: P(0, py)[1])


def m249():
    """M249 SAW, para stock, traced from a side-on photograph. The ammunition box is the 'magazine'."""
    g = Rifle()
    P, X, Y = _tracer(1235, 468, 0.000575)
    m, f = 'Metal', 'Frame'
    # barrel, muzzle device, gas tube, front sight block
    g.lathe('barrel', 'Barrel', [(X(500), 0.0115), (X(345), 0.0105), (X(340), 0.0085), (X(300), 0.0085)], seg=24)
    g.lathe('barrel', 'BarrelTip', [(X(300), 0.0085), (X(250), 0.0085)], seg=24)
    g.lathe('device', m, [(X(255), 0.0085), (X(253), 0.0108), (X(235), 0.0108), (X(232), 0.0092), (X(165), 0.0096), (X(162), 0.0085), (X(162), 0.0046)], seg=28)
    for px in (178, 196, 214):
        for s in (-1, 1):
            g.turned('device', 'Black', (X(px), BORE, s * 0.008), (X(px), BORE, s * 0.0099), [(0, 0.0036), (0.0018, 0.0036), (0.0019, 0)], 10)
    g.crown('barrel', X(250), 0.0085, 0.0045, 'BarrelTip')
    g.lathe('body', m, [(X(470), 0), (X(470), 0.0092), (X(292), 0.0092), (X(292), 0)], y=Y(522), seg=20)
    g.plate('body', m, [P(345, 445), P(398, 445), P(400, 535, 0.004), P(372, 540), P(345, 500)], 0.024, 0, 0.002)
    g.plate('body', 'Tan', [P(340, 447, 0.002), P(398, 434), P(500, 436), P(500, 462), P(398, 466), P(342, 462)], 0.031, 0, 0.002)
    # upper heat shield with its row of holes
    g.plate('body', f, [P(498, 424, 0.004), P(520, 415), P(795, 415), P(802, 424), P(802, 466), P(498, 466)], 0.040, 0, 0.005, 0.001)
    for k, px in enumerate((525, 551, 577, 603, 655, 681, 707, 740)):
        for s in (-1, 1):
            g.turned('body', 'Black', (X(px), Y(431), s * 0.0185), (X(px), Y(431), s * 0.0206), [(0, 0.0042), (0.002, 0.0042), (0.0021, 0)], 12)
    # lower handguard with pressed grooves
    g.plate('body', f, [P(505, 474, 0.004), P(850, 474), P(862, 590, 0.006), P(845, 606), P(640, 606, 0.006), P(600, 588, 0.008), P(598, 556), P(505, 552, 0.004)], 0.052, 0, 0.010, 0.002, steps=3)
    for py in (511, 531, 551):
        for s in (-1, 1):
            g.plate('body', 'Black', [P(618, py - 4, 0.002), P(790, py - 4, 0.002), P(806, py + 4), P(618, py + 4, 0.002)], 0.0012, s * 0.0262, 0.0003)
    g.plate('body', m, [P(445, 498, 0.004), P(506, 498), P(506, 568), P(448, 568, 0.004)], 0.030, 0, 0.002)
    g.turned('body', m, (X(556), Y(566), -0.018), (X(556), Y(566), 0.018), [(0, 0), (0, 0.012), (0.036, 0.012), (0.036, 0)], 20)
    # receiver, feed cover, feed tray
    g.plate('body', m, [P(838, 470), P(1062, 470), P(1062, 462), P(1330, 462), P(1362, 478, 0.004), P(1362, 585), P(1042, 586, 0.004), P(1030, 520), P(910, 520), P(906, 560), P(840, 560, 0.004)], 0.043, 0, 0.003, 0.001)
    g.plate('body', m, [P(868, 412, 0.006), P(1230, 405), P(1355, 420, 0.006), P(1360, 462), P(868, 466, 0.004)], 0.040, 0, 0.004, 0.001)
    g.plate('body', 'Worn', [P(912, 438), P(1045, 438), P(1045, 468, 0.003), P(912, 468, 0.003)], 0.047, 0, 0.002)
    g.plate('body', m, [P(905, 505, 0.003), P(1042, 505), P(1042, 524), P(905, 524, 0.003)], 0.050, 0, 0.0015)
    for px, py, r in ((1065, 565, 0.006), (1195, 570, 0.006), (1330, 567, 0.005), (888, 425, 0.004)):
        g.pin(*P(px, py), 0.0216, r)
    for px, py, w in ((1105, 506, 62), (1132, 525, 52)):        # stamped markings
        for s in (-1, 1):
            g.box('body', 'Brushed', X(px + w), X(px), Y(py + 3), Y(py - 3), 0.0004, s * 0.0217, 0.0001)
    g.turned('body', 'Brushed', (X(1115), Y(520), -0.0212), (X(1115), Y(520), -0.0222), [(0, 0.009), (0.0009, 0.009), (0.001, 0)], 20)
    g.rail(X(1232), X(916), Y(407), 0.0106, 'body', m)
    # barrel collar between the shield and the receiver: the carrying handle is pinned to it
    g.plate('body', m, [P(798, 428, 0.003), P(872, 430), P(872, 474), P(798, 472, 0.003)], 0.034, 0, 0.003)
    g.rod('body', 'Worn', (X(830), Y(432), -0.012), (X(830), Y(420), -0.023), 0.0045, 10)
    # carrying handle, swung to the left so the sights stay clear
    g.path('body', 'Worn', [(X(830), Y(420), -0.022), (X(815), Y(398), -0.032), (X(695), Y(398), -0.036), (X(668), Y(348), -0.038)], 0.0042, 10)
    g.turned('body', 'Black', (X(662), Y(338), -0.038), (X(795), Y(252), -0.044), [(0, 0), (0.002, 0.011), (0.02, 0.0135), (0.035, 0.0115), (0.05, 0.0135), (0.065, 0.0115), (0.085, 0.0135), (0.091, 0.012), (0.092, 0)], 20)
    # cocking handle on the right
    g.box('handle', m, X(1010), X(955), Y(506), Y(490), 0.008, 0.0255, 0.001)
    g.turned('handle', 'Black', (X(982), Y(498), 0.027), (X(982), Y(498), 0.050), [(0, 0.0055), (0.021, 0.0065), (0.023, 0)], 14)
    g.lathe('bolt', 'Brushed', [(X(1100), 0), (X(1100), 0.009), (X(960), 0.009), (X(960), 0)], y=Y(455), z=0.012, seg=16)
    # trigger group and grip
    g.guard([P(1058, 584), P(1165, 584), P(1160, 640, 0.006), P(1062, 642, 0.008)], [P(1070, 590), P(1148, 590), P(1146, 628), P(1072, 630)], 0.012, m, 0.004)
    g.trigger(X(1118), Y(590), 'Worn', 0.022)
    rows = [((X(a), Y(py)), (X(b), Y(py)), w) for py, a, b, w in
            ((578, 1156, 1250, 0.0150), (610, 1160, 1256, 0.0148), (645, 1172, 1274, 0.0160), (685, 1192, 1298, 0.0168), (725, 1210, 1314, 0.0164), (748, 1218, 1308, 0.0150))]
    g.loft('body', f, rows, 2.7, 24)
    for s in (-1, 1):
        for k in range(8):
            py = 640 + k * 13
            g.box('body', 'Stipple', X(1290 + k * 3), X(1190 + k * 4), Y(py + 7), Y(py), 0.0012, s * 0.0166, 0.0002)
    # rear housing, para stock rods and butt plate
    g.lathe('body', m, [(X(1548), 0), (X(1548), 0.009), (X(1502), 0.009), (X(1500), 0.022), (X(1385), 0.022), (X(1383), 0.027), (X(1360), 0.027)], y=Y(528), seg=28)
    for py in (466, 572):
        g.lathe('stock', m, [(X(1760), 0), (X(1760), 0.0085), (X(1360), 0.0085), (X(1360), 0)], y=Y(py), seg=16)
        for k in range(9):
            g.lathe('stock', 'Black', [(X(1735 - k * 7), 0.0087), (X(1732 - k * 7), 0.0087)], y=Y(py), seg=16)
    g.plate('stock', m, [P(1742, 430, 0.006), P(1778, 428), P(1786, 445), P(1782, 603, 0.006), P(1742, 604), P(1740, 560), P(1756, 548), P(1756, 488), P(1740, 478)], 0.036, 0, 0.005, 0.002)
    # folding iron sights (hidden when an optic goes on)
    line = Y(468) + 0.055
    rx, fx = X(1285), X(362)
    g.plate('scope', 'Black', [P(1240, 409), P(1345, 409), P(1335, 385, 0.004), P(1255, 385)], 0.028, 0, 0.0015)
    for s in (-1, 1):
        g.plate('scope', 'Black', [(rx - 0.009, Y(390)), (rx + 0.009, Y(390)), (rx + 0.004, line + 0.009, 0.003), (rx - 0.004, line + 0.009, 0.003)], 0.0028, s * 0.012, 0.0006)
    g.turned('scope', 'Black', (rx - 0.0015, line, 0), (rx + 0.0025, line, 0), [(0, 0.0045), (0, 0.007), (0.0006, 0.0075), (0.0034, 0.0075), (0.004, 0.007), (0.004, 0.0045), (0, 0.0045)], 28)
    g.plate('scope', 'Black', [(rx - 0.002, Y(392)), (rx + 0.002, Y(392)), (rx + 0.002, line - 0.0068), (rx - 0.002, line - 0.0068)], 0.008, 0, 0.0004)
    g.plate('scope', 'Black', [P(350, 445), P(392, 445), P(378, 410), P(362, 408)], 0.016, 0, 0.0015)
    for s in (-1, 1):
        g.plate('scope', 'Black', [(fx - 0.006, Y(412)), (fx + 0.006, Y(412)), (fx + 0.004, line + 0.008, 0.002), (fx - 0.004, line + 0.008, 0.002)], 0.0024, s * 0.0095, 0.0005)
    g.rod('scope', 'Black', (fx, Y(415), 0), (fx, line, 0), 0.0012, 10, 0.0002)
    dot(g, 'scope', fx - 0.0011, line - 0.0013, 0, 0.0008)
    # the 100 round box and its hanger
    g.plate('magazine', 'Tan', [P(915, 600, 0.006), P(1044, 598, 0.006), P(1052, 872, 0.014), P(1030, 890), P(918, 892, 0.012), P(902, 870)], 0.072, 0, 0.009, 0.002, steps=3, tint=0.72)
    g.plate('magazine', f, [P(912, 586), P(1040, 586), P(1046, 604), P(910, 604)], 0.060, 0, 0.003)
    for px in (930, 1012):
        g.plate('magazine', m, [P(px, 530), P(px + 16, 530), P(px + 16, 600), P(px, 600)], 0.030, 0, 0.001)
    for s in (-1, 1):
        for py in (626, 868):
            g.turned('magazine', 'Black', (X(977), Y(py), s * 0.0345), (X(977), Y(py), s * 0.0366), [(0, 0.004), (0.002, 0.004), (0.0021, 0)], 12)
        g.plate('magazine', 'Tan', [P(908, 736), P(1046, 736), P(1046, 746), P(908, 746)], 0.002, s * 0.0362, 0.0006, tint=0.55)
    g.pivots['handle'] = (0, 0, 0)
    return g


def spear():
    """SIG MCX Spear in coyote: M-LOK handguard, side charging handle, folding adjustable stock, 20 round magazine."""
    g = Rifle()
    P, X, Y = _tracer(716, 328, 0.00093)
    m, f, t = 'Metal', 'Frame', 'Tan'
    g.lathe('barrel', 'Barrel', [(X(140), 0.0095), (X(100), 0.0095)], seg=24)
    g.lathe('barrel', 'BarrelTip', [(X(100), 0.0095), (X(66), 0.0088)], seg=24)
    cage = lambda x, a: 1 - 0.34 * (1 if math.cos(4 * a) > 0.55 else 0) * (1 if X(48) < x < X(18) else 0)
    g.lathe('device', m, [(X(70), 0.0088), (X(68), 0.0125), (X(52), 0.0128), (X(8), 0.0115), (X(7), 0.005)], seg=40, flute=cage)
    g.lathe('device', 'Black', [(X(7), 0.005), (X(36), 0.0048), (X(36), 0)], seg=20)
    g.crown('barrel', X(66), 0.0088, 0.0048, 'BarrelTip')
    # handguard
    g.plate('body', t, [P(132, 289, 0.002), P(492, 285), P(492, 372), P(470, 384, 0.004), P(160, 383, 0.004), P(132, 350, 0.004)], 0.040, 0, 0.008, 0.002, steps=3)
    for s in (-1, 1):
        for i in range(9):                                      # M-LOK slots: level on top, raked below
            px = 145 + i * 37
            g.plate('body', 'Black', [P(px, 305, 0.003), P(px + 28, 305, 0.003), P(px + 28, 317, 0.003), P(px, 317, 0.003)], 0.0011, s * 0.0201, 0.0002)
            g.plate('body', 'Black', [P(px + 12, 343, 0.002), P(px + 27, 343, 0.002), P(px + 12, 368, 0.002), P(px - 3, 368, 0.002)], 0.0011, s * 0.0201, 0.0002)
        for px in (150, 335, 478):
            g.pin(*P(px, 331), 0.0202, 0.0035)
    # monolithic upper with its rail, lower with a flared well
    g.plate('body', t, [P(490, 285), P(762, 285), P(790, 300, 0.004), P(792, 352), P(770, 364), P(490, 364)], 0.034, 0, 0.003, 0.001)
    g.rail(X(778), X(134), Y(285), 0.0106, 'body', t)
    g.plate('body', 'Black', [P(520, 318, 0.002), P(604, 318), P(604, 337), P(520, 337, 0.002)], 0.0008, 0.0171, 0.0002)
    g.plate('body', 'Black', [P(500, 297, 0.002), P(580, 297, 0.002), P(580, 306, 0.002), P(500, 306, 0.002)], 0.0008, -0.0171, 0.0002)
    g.plate('body', t, [P(502, 362), P(730, 362), P(732, 398, 0.004), P(704, 412), P(616, 416), P(612, 400), P(506, 400, 0.004)], 0.027, 0, 0.002, 0.001)
    g.plate('body', t, [P(500, 364), P(608, 364), P(606, 402, 0.003), P(502, 402, 0.003)], 0.032, 0, 0.003, 0.002)
    for s in (-1, 1):                                            # selector, magazine release, bolt catch, pins, logo
        g.turned('body', m, (*P(662, 382), s * 0.013), (*P(662, 382), s * 0.0175), [(0, 0.005), (0.0035, 0.005), (0.0045, 0.004), (0.0045, 0)], 16)
        g.plate('body', m, [P(663, 377), P(640, 380, 0.001), P(640, 386, 0.001), P(663, 387)], 0.0028, s * 0.0168, 0.0006)
        g.turned('body', m, (*P(612, 384), s * 0.013), (*P(612, 384), s * 0.0178), [(0, 0.0056), (0.004, 0.0056), (0.005, 0.0046), (0.005, 0)], 16)
        for px, py in ((515, 352), (716, 375), (760, 345)):
            g.pin(*P(px, py), 0.0172, 0.0034)
        g.box('body', 'Black', X(748), X(700), Y(393), Y(386), 0.0004, s * 0.0137, 0.0001)
        g.box('body', 'Black', X(600), X(540), Y(378), Y(375), 0.0004, s * 0.0162, 0.0001)
    # side charging handle, left, folded flat until you take it
    g.box('handle', 'Black', X(572), X(532), Y(316), Y(300), 0.006, -0.0205, 0.001)
    g.box('handle', 'Black', X(572), X(556), Y(320), Y(296), 0.012, -0.0255, 0.002)
    g.lathe('bolt', 'Brushed', [(X(660), 0), (X(660), 0.0088), (X(520), 0.0088), (X(520), 0)], y=Y(327), z=0.009, seg=20)
    g.guard([P(608, 408), P(694, 408), P(692, 441, 0.006), P(612, 442, 0.008)], [P(617, 413), P(684, 413), P(682, 433), P(620, 434)], 0.012, t, 0.004)
    g.trigger(X(655), Y(413), 'Worn', 0.021)
    rows = [((X(a), Y(py)), (X(b), Y(py)), w) for py, a, b, w in
            ((404, 694, 740, 0.0140), (422, 692, 738, 0.0135), (445, 697, 748, 0.0150), (470, 703, 760, 0.0158), (492, 706, 764, 0.0148))]
    g.loft('body', t, rows, 2.7, 24)
    for s in (-1, 1):
        g.plate('body', 'Stipple', [P(704, 428, 0.003), P(738, 426, 0.003), P(755, 478, 0.003), P(712, 481, 0.003)], 0.0014, s * 0.0156, 0.0005)
    # folding hinge and stock
    g.plate('body', 'Black', [P(786, 296, 0.002), P(812, 296), P(814, 352), P(786, 352, 0.002)], 0.032, 0, 0.003)
    g.lathe('body', m, [(X(880), 0), (X(880), 0.0125), (X(810), 0.0125), (X(810), 0)], y=Y(318), seg=20)
    g.plate('stock', t, [P(826, 289, 0.004), P(976, 286, 0.004), P(988, 300), P(984, 420, 0.004), P(956, 424, 0.006), P(908, 384, 0.01), P(850, 366, 0.006), P(828, 345)], 0.036, 0, 0.007, 0.002,
            [[P(900, 336, 0.004), P(950, 338, 0.004), P(950, 372, 0.006), P(928, 378, 0.006)]], 0.005, None, 3)
    g.plate('stock', 'Black', [P(862, 364), P(898, 372), P(892, 390, 0.003), P(866, 380, 0.003)], 0.012, 0, 0.002)
    g.plate('stock', 'Rubber', [P(980, 288, 0.004), P(992, 292, 0.004), P(990, 418, 0.006), P(978, 424), P(982, 380)], 0.034, 0, 0.002)
    # 20 round magazine
    (xf, yf), (xb, yb) = P(506, 396), P(600, 396)
    g.plate('magazine', f, [(xf - 0.001, yf - 0.0104), (xb + 0.001, yb - 0.0104), P(604, 492, 0.004), P(508, 500, 0.004)], 0.026, 0, 0.0035, 0.001, steps=3)
    g.pocket(f, (xf, yf), (xb, yb), 0.026, 0.0104, 0.0035, 0.02, 0.01)
    for s in (-1, 1):
        for px in (522, 556):
            g.plate('magazine', f, [P(px, 418, 0.002), P(px + 24, 418, 0.002), P(px + 25, 476, 0.002), P(px + 1, 478, 0.002)], 0.0014, s * 0.0132, 0.0005, tint=1.2)
    g.plate('magazine', f, [P(505, 492), P(606, 486), P(607, 500, 0.002), P(505, 508, 0.002)], 0.030, 0, 0.002)
    g.lips(X(598), X(508), Y(395.5), 0.026, 0.0084)
    # folding iron sights
    base, line = Y(285) + 0.0085, Y(285) + 0.0425
    for px, peep in ((752, True), (160, False)):
        x = X(px)
        g.plate('scope', 'Black', [(x - 0.015, base - 0.003), (x + 0.015, base - 0.003), (x + 0.013, base + 0.007, 0.002), (x - 0.013, base + 0.007, 0.002)], 0.027, 0, 0.0012)
        for s in (-1, 1):
            g.plate('scope', 'Black', [(x - 0.006, base + 0.004), (x + 0.006, base + 0.004), (x + 0.004, line + 0.0085, 0.002), (x - 0.004, line + 0.0085, 0.002)], 0.0025, s * 0.011, 0.0006)
        if peep:
            g.turned('scope', 'Black', (x - 0.0015, line, 0), (x + 0.0025, line, 0), [(0, 0.005), (0, 0.0075), (0.0006, 0.008), (0.0034, 0.008), (0.004, 0.0075), (0.004, 0.005), (0, 0.005)], 28)
            g.plate('scope', 'Black', [(x - 0.001, base + 0.004), (x + 0.002, base + 0.004), (x + 0.002, line - 0.0074), (x - 0.001, line - 0.0074)], 0.008, 0, 0.0004)
        else:
            g.rod('scope', 'Black', (x, base + 0.003, 0), (x, line, 0), 0.00115, 10, 0.0002)
            dot(g, 'scope', x - 0.0011, line - 0.0013, 0, 0.0008)
    return g


GUNS.update({'M249': m249, 'Spear': spear})

if __name__ == '__main__':
    for name in sys.argv[1:] or GUNS:
        rifle = GUNS[name]()
        verts = write_glb(name + '.glb', rifle)
        box = np.array([p for tris in rifle.parts.values() for t in tris for p in t[:3]])
        size = (box.max(0) - box.min(0)) * 1000
        print('%-8s %6d triangles %6d points %3d draw calls   %.0f x %.0f x %.0f mm, butt/rear x %.3f, muzzle x %.3f'
              % (name, sum(map(len, rifle.parts.values())), verts, len(rifle.parts), size[0], size[1], size[2], box.min(0)[0], box.max(0)[0]))
