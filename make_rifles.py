"""Builds every gun model (three big rifles, the Scout and three pistols).  Run:  python make_rifles.py  (needs numpy + pillow)

Axes: x = forward (toward the muzzle), y = up, z = right. Units are metres in your hands.
The origin matches the game's gun entity, so the models load at scale 1.
"""
import io, json, math, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BORE = 0.035      # height of the barrel line
SCOPE = 0.096     # height of the scope line
EYE = 0.014       # how far behind the origin the eyepiece ends

# name: (colour, roughness, texture)
MATERIALS = {
    'Metal':     ('#34373b', 0.45, 'wear'),    # dark gunmetal
    'Brushed':   ('#8b9095', 0.35, 'brush'),
    'Worn':      ('#55595d', 0.50, 'wear'),
    'Barrel':    ('#2e3135', 0.42, 'brush'),   # glows when hot (rear half)
    'BarrelTip': ('#2e3135', 0.42, 'brush'),   # glows a bit less
    'Polymer':   ('#4b5238', 0.85, 'matte'),   # rifle furniture, skins recolour it
    'Tan':       ('#8a7552', 0.75, 'matte'),
    'Wood':      ('#8a4f28', 0.60, 'wood'),
    'Black':     ('#17181a', 0.75, 'matte'),
    'Glass':     ('#2c5878', 0.10, None),
    'Brass':     ('#b99445', 0.35, 'brush'),
    'Frame':     ('#25262a', 0.80, 'matte'),   # pistol frames and grips
    'Dot':       ('#8dff8a', 0.40, None),      # glowing sight dots
}


def texture(kind):
    rng = np.random.default_rng(sum(map(ord, kind)))
    n = 256

    def soft(cells):                              # smooth blotches that tile
        small = rng.uniform(0, 255, (cells, cells)).astype(np.uint8)
        big = np.tile(small, (3, 3))
        img = Image.fromarray(big, 'L').resize((n * 3, n * 3), Image.BICUBIC)
        return np.asarray(img, float)[n:n * 2, n:n * 2] / 255 - 0.5
    if kind == 'wood':
        y, x = np.mgrid[0:n, 0:n] / n
        wave = np.sin((y * 9 + 0.35 * np.sin(x * 2 * math.pi) + 0.15 * np.sin(x * 6 * math.pi) + 0.5 * soft(6)) * 2 * math.pi)
        a = 205 + 34 * wave + rng.normal(0, 9, (n, n)) + 50 * soft(5)
    elif kind == 'brush':
        a = 218 + rng.normal(0, 13, (n, 1)) + rng.normal(0, 6, (n, n)) + 55 * soft(5) + 25 * soft(19)
    else:
        a = 220 + rng.normal(0, 11, (n, n)) + 45 * soft(4) + 28 * soft(15)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'L')
    draw = ImageDraw.Draw(img)                    # scratches and nicks
    for _ in range(90 if kind != 'matte' else 55):
        x, y = rng.integers(0, n, 2)
        ang, length = rng.uniform(-0.5, 0.5), rng.uniform(3, 26)
        draw.line([(x, y), (x + length * math.cos(ang), y + length * math.sin(ang))], fill=int(rng.choice([255, 255, 150])))
    img = img.filter(ImageFilter.GaussianBlur(0.35))
    out = io.BytesIO()
    img.convert('RGB').save(out, 'PNG', optimize=True)
    return out.getvalue()


class Rifle:
    def __init__(self):
        self.parts = {}                      # (node, material) -> list of triangles

    def tri(self, node, mat, a, b, c):
        self.parts.setdefault((node, mat), []).append((a, b, c))

    def hull(self, node, mat, near, far):
        """Join two matching outlines and cap both ends."""
        near, far = [np.array(p, float) for p in near], [np.array(p, float) for p in far]
        centre = (sum(near) + sum(far)) / (len(near) + len(far))

        def face(a, b, c):                   # wind every face outward
            if np.dot(np.cross(b - a, c - a), (a + b + c) / 3 - centre) < 0:
                b, c = c, b
            self.tri(node, mat, a, b, c)
        k = len(near)
        for i in range(k):
            j = (i + 1) % k
            face(near[i], near[j], far[j])
            face(near[i], far[j], far[i])
        for ring in (near, far):
            for i in range(1, k - 1):
                face(ring[0], ring[i], ring[i + 1])

    def box(self, node, mat, x0, x1, y0, y1, w, z=0.0):
        self.side(node, mat, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], w, z)

    def side(self, node, mat, outline, w, z=0.0):
        """Extrude a convex side profile [(x, y), ...] to width w, with bevelled edges."""
        pts = [np.array(p, float) for p in outline]
        k = len(pts)
        area = sum(pts[i][0] * pts[(i + 1) % k][1] - pts[(i + 1) % k][0] * pts[i][1] for i in range(k))
        if area < 0:
            pts.reverse()
        span = np.ptp(np.array(pts), axis=0)
        bev = min(0.0045, w * 0.22, span.min() * 0.2)
        if min(w, span.min()) < 0.007:                  # too thin to bevel
            self.hull(node, mat, [(x, y, z - w / 2) for x, y in pts], [(x, y, z + w / 2) for x, y in pts])
            return
        inner = []
        for i in range(k):                              # pull each corner inwards
            d0 = pts[i] - pts[i - 1]
            d1 = pts[(i + 1) % k] - pts[i]
            n0 = np.array([-d0[1], d0[0]]) / np.linalg.norm(d0)
            n1 = np.array([-d1[1], d1[0]]) / np.linalg.norm(d1)
            inner.append(pts[i] + bev * (n0 + n1) / max(1 + n0 @ n1, 0.4))
        layers = [(inner, -w / 2), (pts, -w / 2 + bev), (pts, w / 2 - bev), (inner, w / 2)]
        rings = [[np.array((p[0], p[1], z + dz)) for p in shape] for shape, dz in layers]
        for a, b in zip(rings, rings[1:]):
            for i in range(k):
                j = (i + 1) % k
                self.tri(node, mat, a[i], a[j], b[j])
                self.tri(node, mat, a[i], b[j], b[i])
        for i in range(1, k - 1):
            self.tri(node, mat, rings[0][0], rings[0][i + 1], rings[0][i])
            self.tri(node, mat, rings[3][0], rings[3][i], rings[3][i + 1])

    def rod(self, node, mat, p0, p1, r0, r1=None, seg=14):
        p0, p1 = np.array(p0, float), np.array(p1, float)
        r1 = r0 if r1 is None else r1
        d = (p1 - p0) / np.linalg.norm(p1 - p0)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        ring = lambda p, r: [p + r * (math.cos(t) * u + math.sin(t) * v) for t in np.arange(seg) * 2 * math.pi / seg]
        self.hull(node, mat, ring(p0, r0), ring(p1, r1))

    def tube_x(self, node, mat, x0, x1, y, r0, r1=None, seg=14):
        self.rod(node, mat, (x0, y, 0), (x1, y, 0), r0, r1, seg)

    # ----- shared parts -----
    def scope(self, front, body_mat='Black'):
        s, y = 'scope', SCOPE
        self.tube_x(s, body_mat, -EYE, 0.035, y, 0.027, 0.027, 16)       # eyepiece (lens sits on its end)
        self.tube_x(s, 'Metal', 0.002, 0.012, y, 0.0285, 0.0285, 16)     # focus ring
        self.tube_x(s, body_mat, 0.035, 0.06, y, 0.027, 0.017, 16)
        self.tube_x(s, body_mat, 0.06, front - 0.075, y, 0.017, 0.017, 16)
        self.tube_x(s, body_mat, front - 0.075, front - 0.035, y, 0.017, 0.029, 16)
        self.tube_x(s, body_mat, front - 0.035, front, y, 0.029, 0.029, 16)
        self.tube_x(s, 'Glass', front - 0.001, front + 0.001, y, 0.025, 0.025, 16)
        mid = (0.06 + front - 0.075) / 2
        self.box(s, body_mat, mid - 0.022, mid + 0.022, y - 0.019, y + 0.019, 0.038)
        self.rod(s, 'Metal', (mid, y + 0.017, 0), (mid, y + 0.042, 0), 0.012)   # elevation knob
        self.rod(s, 'Metal', (mid, y, 0.017), (mid, y, 0.04), 0.012)            # windage knob
        for x in (0.075, front - 0.095):                                        # rings and mounts
            self.tube_x(s, 'Metal', x - 0.008, x + 0.008, y, 0.0205, 0.0205, 16)
            self.box(s, 'Metal', x - 0.008, x + 0.008, 0.057, y - 0.016, 0.018)

    def lips(self, x0, x1, top, half):
        """The feed lips and follower at the open top of a magazine."""
        for z in (-half, half):
            self.side('magazine', 'Brushed', [(x0, top), (x1 - 0.008, top), (x1 - 0.014, top + 0.0045), (x0 + 0.002, top + 0.0045)], 0.0025, z)
        self.box('magazine', 'Frame', x0 + 0.002, x1 - 0.002, top - 0.001, top + 0.0012, half * 1.6)

    def rail(self, x0, x1):
        self.box('body', 'Metal', x0, x1, 0.052, 0.06, 0.022)
        x = x0 + 0.004
        while x < x1 - 0.008:
            self.box('body', 'Metal', x, x + 0.007, 0.06, 0.064, 0.026)
            x += 0.014

    def trigger(self, mat='Metal'):
        guard = [(0.018, -0.008), (0.024, -0.036), (0.038, -0.047), (0.06, -0.05), (0.086, -0.047), (0.101, -0.035), (0.104, -0.008)]
        for (x0, y0), (x1, y1) in zip(guard, guard[1:]):
            self.rod('body', mat, (x0, y0, 0), (x1, y1, 0), 0.0036, seg=8)
        curve = [(0.056, 0.002), (0.05, -0.012), (0.048, -0.022), (0.051, -0.031)]
        for (x0, y0), (x1, y1) in zip(curve, curve[1:]):
            self.rod('body', 'Brushed', (x0, y0, 0), (x1, y1, 0), 0.0032, seg=8)

    def detail(self, muzzle, screws, loops):
        self.tube_x('barrel', 'Black', muzzle - 0.002, muzzle + 0.0006, BORE, 0.0055)
        for x, y, half in screws:                          # screw heads on both sides
            for s in (-1, 1):
                self.rod('body', 'Brushed', (x, y, s * half), (x, y, s * (half + 0.0018)), 0.0048)
                self.rod('body', 'Black', (x, y, s * (half + 0.0018)), (x, y, s * (half + 0.0022)), 0.0022, seg=6)
        for x, y in loops:                                 # sling loops under the gun
            ring = [(x - 0.012, y), (x - 0.009, y - 0.014), (x + 0.009, y - 0.014), (x + 0.012, y)]
            for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
                self.rod('stock', 'Metal', (x0, y0, 0), (x1, y1, 0), 0.0028, seg=8)

    def bolt(self):
        self.tube_x('bolt', 'Brushed', -0.045, 0.045, 0.045, 0.011)
        self.rod('bolt', 'Brushed', (-0.02, 0.045, 0.008), (-0.026, 0.03, 0.058), 0.006)
        self.rod('bolt', 'Black', (-0.026, 0.031, 0.054), (-0.028, 0.025, 0.074), 0.012, 0.01)

    def bipod(self, x, y):
        self.box('bipod', 'Metal', x - 0.025, x + 0.025, y - 0.018, y + 0.004, 0.044)
        for s in (-1, 1):                     # legs folded forward, along the barrel
            hip, foot = (x, y - 0.012, s * 0.026), (x + 0.2, y - 0.034, s * 0.033)
            self.rod('bipod', 'Metal', hip, foot, 0.007)
            self.rod('bipod', 'Black', foot, (x + 0.222, y - 0.036, s * 0.034), 0.01)


def awm():
    g = Rifle()
    p = 'Polymer'
    # thumbhole stock: comb, lower strut, butt
    g.side('stock', p, [(-0.07, 0.035), (-0.07, 0.005), (-0.27, -0.005), (-0.27, 0.052), (-0.11, 0.052)], 0.04)
    g.side('stock', p, [(-0.045, -0.105), (-0.07, -0.078), (-0.27, -0.072), (-0.27, -0.102)], 0.034)
    g.side('stock', p, [(-0.27, 0.052), (-0.31, 0.048), (-0.31, -0.108), (-0.27, -0.102)], 0.042)
    g.box('stock', 'Black', -0.33, -0.31, -0.11, 0.05, 0.044)                      # butt pad
    g.box('stock', 'Black', -0.24, -0.13, 0.052, 0.064, 0.032)                     # cheek rest
    g.side('stock', p, [(0.012, 0.0), (-0.036, 0.0), (-0.072, -0.115), (-0.028, -0.12)], 0.034)   # grip
    g.side('stock', p, [(-0.07, 0.035), (0.012, 0.012), (0.012, -0.005), (-0.07, 0.005)], 0.036)
    # chassis and forend
    g.side('body', p, [(-0.07, 0.035), (0.23, 0.035), (0.23, -0.022), (0.02, -0.022), (-0.07, 0.005)], 0.046)
    g.side('body', p, [(0.23, 0.028), (0.47, 0.028), (0.45, -0.012), (0.23, -0.022)], 0.05)
    for x in (0.28, 0.33, 0.38):
        for z in (-0.0253, 0.0253):
            g.box('body', 'Black', x, x + 0.028, 0.0, 0.012, 0.002, z)            # vents
    g.tube_x('body', 'Metal', -0.07, 0.19, 0.038, 0.017)                           # receiver
    g.box('body', 'Black', 0.06, 0.115, 0.032, 0.048, 0.002, 0.0172)               # ejection port
    g.rail(-0.005, 0.19)
    g.trigger()
    g.side('magazine', 'Metal', [(0.112, -0.015), (0.178, -0.015), (0.176, -0.085), (0.116, -0.085)], 0.03)
    g.box('magazine', 'Black', 0.11, 0.182, -0.094, -0.085, 0.036)
    g.lips(0.114, 0.176, -0.016, 0.0105)
    for x in (0.128, 0.146, 0.162):
        both(g, 'magazine', 'Worn', x, x + 0.005, -0.08, -0.028, 0.0153)
    g.tube_x('barrel', 'Barrel', 0.19, 0.47, BORE, 0.0135, 0.012)
    g.tube_x('barrel', 'BarrelTip', 0.47, 0.77, BORE, 0.012, 0.0105)
    g.tube_x('barrel', 'Metal', 0.77, 0.84, BORE, 0.018)                           # muzzle brake
    for x in (0.786, 0.808):
        for z in (-0.0178, 0.0178):
            g.box('barrel', 'Black', x, x + 0.012, BORE - 0.007, BORE + 0.007, 0.002, z)
    g.bolt()
    g.scope(0.31)
    g.bipod(0.41, -0.008)
    g.detail(0.84, [(-0.04, 0.016, 0.023), (0.13, 0.008, 0.023), (0.21, 0.008, 0.023)], [(-0.24, -0.1), (0.43, -0.012)])
    for x, y in ((-0.045, -0.085), (-0.032, -0.06), (-0.02, -0.036)):      # grip texture
        for z in (-0.0175, 0.0175):
            g.box('stock', 'Black', x - 0.012, x + 0.012, y, y + 0.012, 0.0015, z)
    return g, 0.84


def svd():
    g = Rifle()
    w = 'Wood'
    # open skeleton stock in wood
    g.side('stock', w, [(-0.07, 0.044), (-0.07, 0.016), (-0.31, 0.004), (-0.31, 0.044)], 0.032)
    g.side('stock', w, [(-0.062, -0.104), (-0.082, -0.08), (-0.31, -0.08), (-0.31, -0.112)], 0.028)
    g.side('stock', w, [(-0.31, 0.044), (-0.34, 0.042), (-0.34, -0.116), (-0.31, -0.112)], 0.034)
    g.box('stock', 'Black', -0.355, -0.34, -0.118, 0.044, 0.036)
    g.side('stock', w, [(-0.23, 0.04), (-0.13, 0.044), (-0.13, 0.062), (-0.23, 0.058)], 0.034)    # cheek pad
    g.side('stock', w, [(0.012, 0.0), (-0.036, 0.0), (-0.072, -0.112), (-0.032, -0.118)], 0.03)
    g.side('stock', w, [(-0.07, 0.044), (0.012, 0.01), (0.012, -0.004), (-0.07, 0.016)], 0.03)
    # stamped receiver and dust cover
    g.box('body', 'Metal', -0.07, 0.235, -0.012, 0.042, 0.036)
    g.side('body', 'Worn', [(-0.07, 0.042), (0.15, 0.042), (0.14, 0.056), (-0.055, 0.056)], 0.032)
    g.box('body', 'Black', 0.055, 0.13, 0.026, 0.042, 0.002, 0.0182)
    g.box('body', 'Metal', -0.01, 0.18, 0.056, 0.062, 0.02)                        # scope rail
    for x in (0.0, 0.07, 0.2):
        g.rod('body', 'Brushed', (x, 0.01, -0.02), (x, 0.01, 0.02), 0.004, seg=8)  # pins
    g.trigger()
    # wooden handguard with its slots
    for y0, y1 in ((-0.012, 0.028), (0.032, 0.058)):
        g.side('body', w, [(0.235, y0), (0.455, y0 + 0.004), (0.455, y1 - 0.004), (0.235, y1)], 0.044)
    for i in range(5):
        for z in (-0.0222, 0.0222):
            g.box('body', 'Black', 0.258 + i * 0.038, 0.278 + i * 0.038, 0.005, 0.017, 0.002, z)
    g.box('body', 'Metal', 0.455, 0.478, -0.012, 0.058, 0.04)
    # curved box magazine
    g.side('magazine', 'Metal', [(0.112, -0.005), (0.182, -0.005), (0.19, -0.055), (0.122, -0.06)], 0.028)
    g.side('magazine', 'Metal', [(0.122, -0.06), (0.19, -0.055), (0.208, -0.1), (0.144, -0.115)], 0.028)
    for z in (-0.0145, 0.0145):
        g.side('magazine', 'Worn', [(0.135, -0.015), (0.145, -0.015), (0.17, -0.098), (0.16, -0.1)], 0.002, z)
    g.side('magazine', 'Black', [(0.14, -0.113), (0.211, -0.098), (0.214, -0.108), (0.144, -0.125)], 0.033)     # baseplate
    g.lips(0.114, 0.178, -0.006, 0.01)
    g.tube_x('barrel', 'Barrel', 0.235, 0.5, BORE, 0.011, 0.01)
    g.tube_x('barrel', 'BarrelTip', 0.5, 0.755, BORE, 0.01, 0.009)
    g.tube_x('barrel', 'Metal', 0.455, 0.6, 0.058, 0.007)                          # gas tube
    g.box('barrel', 'Metal', 0.59, 0.615, 0.028, 0.067, 0.022)                     # gas block
    g.box('barrel', 'Metal', 0.715, 0.735, 0.03, 0.062, 0.012)                     # front sight
    g.box('barrel', 'Black', 0.721, 0.729, 0.062, 0.076, 0.004)
    g.tube_x('barrel', 'Metal', 0.755, 0.83, BORE, 0.0135)                         # slotted flash hider
    for x0 in (0.768,):
        for z in (-0.0133, 0.0133):
            g.box('barrel', 'Black', x0, x0 + 0.048, BORE - 0.004, BORE + 0.004, 0.002, z)
    g.tube_x('bolt', 'Brushed', 0.03, 0.06, 0.036, 0.007)
    g.rod('bolt', 'Brushed', (0.035, 0.036, 0.012), (0.03, 0.034, 0.044), 0.006)
    g.scope(0.25)
    g.detail(0.83, [(0.245, 0.044, 0.022), (0.44, 0.044, 0.022)], [(-0.27, -0.108), (0.466, -0.012)])
    for i in range(4):                                                    # dust cover ribs
        g.box('body', 'Metal', -0.035 + i * 0.022, -0.027 + i * 0.022, 0.055, 0.058, 0.026)
    # rounded corners inside the skeleton stock
    for tri in ([(-0.07, 0.016), (-0.11, 0.015), (-0.068, -0.02)], [(-0.31, 0.004), (-0.27, 0.005), (-0.31, -0.03)],
                [(-0.31, -0.08), (-0.27, -0.08), (-0.31, -0.05)], [(-0.08, -0.08), (-0.115, -0.08), (-0.07, -0.052)]):
        g.side('stock', w, tri, 0.026)
    return g, 0.83


def heavy():
    g = Rifle()
    t = 'Tan'
    # stock: tube, butt and monopod
    g.box('stock', 'Metal', -0.22, -0.07, 0.0, 0.05, 0.032)
    g.side('stock', t, [(-0.21, 0.056), (-0.3, 0.056), (-0.3, -0.105), (-0.255, -0.09), (-0.21, 0.0)], 0.046)
    g.box('stock', 'Black', -0.33, -0.3, -0.11, 0.058, 0.05)
    g.box('stock', 'Black', -0.2, -0.09, 0.05, 0.064, 0.036)
    g.rod('stock', 'Metal', (-0.275, -0.09, 0), (-0.275, -0.13, 0), 0.008)
    g.side('stock', 'Black', [(0.012, 0.0), (-0.036, 0.0), (-0.07, -0.115), (-0.026, -0.12)], 0.036)
    # big upper and lower receiver
    g.box('body', t, -0.07, 0.26, -0.004, 0.052, 0.056)
    g.side('body', 'Metal', [(-0.07, -0.004), (0.2, -0.004), (0.2, -0.024), (0.02, -0.024)], 0.046)
    g.box('body', t, 0.26, 0.47, 0.012, 0.052, 0.05)                               # handguard
    for i in range(5):
        for z in (-0.0253, 0.0253):
            g.box('body', 'Black', 0.28 + i * 0.037, 0.302 + i * 0.037, 0.022, 0.042, 0.002, z)
    g.box('body', 'Black', 0.05, 0.14, 0.02, 0.044, 0.002, 0.0282)
    g.rail(-0.005, 0.46)
    for x in (-0.03, 0.18, 0.24):
        for z in (-0.0285, 0.0285):
            g.rod('body', 'Brushed', (x, 0.016, z - 0.002), (x, 0.016, z + 0.002), 0.006, seg=8)
    g.trigger()
    g.side('magazine', 'Metal', [(0.108, -0.015), (0.198, -0.015), (0.198, -0.105), (0.112, -0.11)], 0.042)
    g.box('magazine', 'Black', 0.106, 0.202, -0.122, -0.108, 0.048)
    g.lips(0.112, 0.196, -0.016, 0.016)
    # heavy fluted barrel and arrowhead muzzle brake
    g.tube_x('barrel', 'Barrel', 0.26, 0.56, BORE, 0.019, 0.017, 12)
    g.tube_x('barrel', 'BarrelTip', 0.56, 0.85, BORE, 0.017, 0.015, 12)
    for a in range(6):
        t0 = a * math.pi / 3
        y, z = BORE + 0.0172 * math.cos(t0), 0.0172 * math.sin(t0)
        g.rod('barrel', 'Worn', (0.48, y, z), (0.78, y, z), 0.0025, seg=6)
    g.tube_x('barrel', 'Metal', 0.85, 0.875, BORE, 0.02)
    g.side('barrel', 'Metal', [(0.875, BORE - 0.016), (0.875, BORE + 0.016), (0.955, BORE + 0.012), (0.955, BORE - 0.012)], 0.066)
    for z in (-0.0332, 0.0332):
        for x in (0.89, 0.922):
            g.box('barrel', 'Black', x, x + 0.018, BORE - 0.009, BORE + 0.009, 0.002, z)
    g.bolt()
    g.scope(0.33, 'Metal')
    g.bipod(0.43, 0.012)
    g.detail(0.955, [(0.0, 0.006, 0.028), (0.21, 0.036, 0.028), (0.45, 0.03, 0.025)], [(-0.24, -0.04)])
    for i in range(4):                                                    # magazine ribs
        for z in (-0.0215, 0.0215):
            g.box('magazine', 'Worn', 0.125 + i * 0.018, 0.132 + i * 0.018, -0.095, -0.03, 0.002, z)
    return g, 0.955


def slide(g, node, mat, x0, x1, y0, y1, w, chamfer=0.007):
    """A slide or receiver with rounded shoulders, extruded along the gun."""
    h = w / 2
    c = chamfer
    section = [(y0, -h + 0.002), (y0 + 0.002, -h), (y1 - c, -h), (y1 - c * 0.35, -h + c * 0.3), (y1, -h + c),
               (y1, h - c), (y1 - c * 0.35, h - c * 0.3), (y1 - c, h), (y0 + 0.002, h), (y0, h - 0.002)]
    g.hull(node, mat, [(x0, y, z) for y, z in section], [(x1, y, z) for y, z in section])


def both(g, node, mat, x0, x1, y0, y1, half, depth=0.0012):
    """The same small plate on the left and right faces."""
    for z in (-half, half):
        g.box(node, mat, x0, x1, y0, y1, depth, z)


def pin(g, x, y, half, r=0.0036, node='body', mat='Brushed'):
    for s in (-1, 1):
        g.rod(node, mat, (x, y, s * half), (x, y, s * (half + 0.0016)), r, seg=10)
        g.rod(node, 'Black', (x, y, s * (half + 0.0016)), (x, y, s * (half + 0.002)), r * 0.45, seg=6)


def serrations(g, node, x0, count, y0, y1, half, step=0.0062, lean=0.006):
    for i in range(count):
        x = x0 + i * step
        for z in (-half, half):
            g.side(node, 'Black', [(x, y0), (x + 0.0026, y0), (x + 0.0026 + lean, y1), (x + lean, y1)], 0.001, z)


def grip(g, mat, panel, rake=0.032, half=0.0165, ridges=0, texture=True):
    """Pistol grip with a curved back strap, textured side panels and the magazine inside."""
    def back(y):        # the x of the back strap at height y
        t = (0.006 - y) / 0.124
        return -0.044 - rake * t - 0.006 * math.sin(t * math.pi)

    def front(y):
        t = (0.006 - y) / 0.124
        return 0.019 - rake * 1.05 * t
    levels = [0.006, -0.008, -0.022, -0.036, -0.05, -0.064, -0.078, -0.092, -0.106, -0.118]
    for hi, lo in zip(levels, levels[1:]):
        ring = [(front(hi), hi), (back(hi), hi), (back(lo), lo), (front(lo), lo)]     # no bevel, so no stripes
        g.hull('body', mat, [(x, y, -half) for x, y in ring], [(x, y, half) for x, y in ring])
    for i in range(ridges):                                 # finger grooves
        y = -0.04 - i * 0.022
        g.rod('body', mat, (front(y) - 0.002, y, -half + 0.004), (front(y) - 0.002, y, half - 0.004), 0.005, seg=8)
    # side panels and their checkering
    g.side('body', panel, [(front(-0.022) - 0.008, -0.022), (back(-0.022) + 0.01, -0.022), (back(-0.104) + 0.009, -0.104),
                           (front(-0.104) - 0.008, -0.104)], half * 2 + 0.003)
    if texture:
        for row in range(10):
            y = -0.03 - row * 0.0072
            x0, x1 = back(y) + 0.013, front(y) - 0.011
            x = x0 + (row % 2) * 0.0036
            while x < x1:
                both(g, 'body', 'Black', x, x + 0.0036, y, y + 0.0036, half + 0.0017, 0.0008)
                x += 0.0072
    pin(g, front(-0.032) - 0.016, -0.032, half + 0.0012)
    pin(g, front(-0.095) - 0.016, -0.095, half + 0.0012)
    g.side('magazine', 'Metal', [(-0.002, -0.016), (-0.034, -0.016), (-0.034 - rake * 0.9, -0.12), (-0.003 - rake * 0.9, -0.124)], 0.021)
    g.side('magazine', 'Black', [(front(-0.118) + 0.004, -0.118), (back(-0.118) + 0.001, -0.118), (back(-0.118) - 0.002, -0.129), (front(-0.118), -0.135)], 0.036)
    g.lips(-0.031, -0.003, -0.016, 0.0072)
    both(g, 'magazine', 'Worn', -0.027 - rake * 0.45, -0.009 - rake * 0.45, -0.062, -0.058, 0.0108, 0.0008)   # catch notch


def sights(g, front, base, rear_base=None, x_rear=-0.046, top=0.074):
    """Three-dot iron sights. The tops of the front post and rear blades line up at `top`."""
    rear_base = base if rear_base is None else rear_base
    g.box('bolt', 'Black', x_rear - 0.007, x_rear + 0.007, rear_base - 0.001, rear_base + 0.0045, 0.024)
    for z in (-0.0078, 0.0078):
        g.box('bolt', 'Black', x_rear - 0.006, x_rear + 0.004, rear_base + 0.0045, top, 0.0068, z)
        g.box('bolt', 'Dot', x_rear - 0.0067, x_rear - 0.006, top - 0.0048, top - 0.0018, 0.0028, z)
    g.side('bolt', 'Black', [(front - 0.016, base - 0.001), (front - 0.002, base - 0.001), (front - 0.005, top), (front - 0.012, top)], 0.0048)
    g.box('bolt', 'Dot', front - 0.0127, front - 0.012, top - 0.0048, top - 0.0016, 0.0032)


def glock():
    g = Rifle()
    p = 'Frame'
    g.side('body', p, [(0.018, 0.022), (0.142, 0.022), (0.142, 0.006), (0.13, -0.007), (0.096, -0.008), (0.018, -0.008)], 0.029)
    g.side('body', p, [(-0.046, 0.022), (0.018, 0.022), (0.018, -0.008), (-0.044, 0.004)], 0.031)
    g.side('body', p, [(-0.046, 0.022), (-0.066, 0.016), (-0.058, 0.008), (-0.042, 0.004)], 0.026)    # beavertail
    grip(g, p, p, 0.032)
    g.box('body', p, 0.101, 0.107, -0.05, -0.008, 0.009)                                               # squared guard
    for i in range(12):                                                                                # front strap texture
        y = -0.03 - i * 0.0068
        x = 0.019 - 0.0336 * (0.006 - y) / 0.124
        g.box('body', 'Black', x - 0.0006, x + 0.0012, y, y + 0.0032, 0.022)
    g.trigger(p)
    g.rod('body', 'Black', (0.049, -0.01, 0), (0.046, -0.028, 0), 0.0016, seg=6)                       # trigger safety
    for x in (0.103, 0.115, 0.127):
        g.box('body', 'Black', x, x + 0.0045, -0.0088, -0.0072, 0.024)                                 # rail slots
    both(g, 'body', 'Metal', -0.006, 0.026, 0.01, 0.017, 0.0158, 0.002)                                # slide stop
    both(g, 'body', 'Black', 0.044, 0.056, 0.01, 0.015, 0.0152, 0.0016)                                # takedown tab
    pin(g, 0.012, -0.002, 0.0152)
    pin(g, 0.066, 0.004, 0.0145)
    pin(g, -0.002, -0.03, 0.017, 0.0055, mat='Black')                                                  # magazine release
    slide(g, 'bolt', 'Metal', -0.056, 0.134, 0.0225, 0.059, 0.03, 0.006)
    slide(g, 'bolt', 'Metal', 0.134, 0.142, 0.0235, 0.056, 0.027, 0.006)                              # muzzle chamfer
    serrations(g, 'bolt', -0.046, 7, 0.028, 0.052, 0.0152)
    serrations(g, 'bolt', 0.098, 4, 0.028, 0.05, 0.0152)
    g.box('bolt', 'Black', 0.022, 0.071, 0.05, 0.0593, 0.02, 0.006)                                    # ejection port
    g.box('bolt', 'Brushed', 0.025, 0.068, 0.052, 0.0597, 0.015, 0.006)                                # barrel hood
    g.box('bolt', 'Worn', 0.004, 0.02, 0.043, 0.048, 0.0016, 0.0157)                                   # extractor
    g.box('bolt', 'Black', -0.0568, -0.0558, 0.028, 0.052, 0.018)                                      # back plate
    sights(g, 0.14, 0.059)
    g.tube_x('barrel', 'Barrel', 0.136, 0.1465, 0.043, 0.0078)
    g.tube_x('barrel', 'Black', 0.1458, 0.1478, 0.043, 0.0048)
    g.tube_x('barrel', 'Worn', 0.14, 0.1445, 0.029, 0.0036)                                            # guide rod
    g.box('bolt', 'Black', -0.057, -0.0565, 0.036, 0.046, 0.008)                                       # striker plate
    g.box('bolt', 'Worn', 0.084, 0.094, 0.0386, 0.0408, 0.0008, 0.0154)                                # maker's mark
    return g, 0.148


def luger():
    g = Rifle()
    m = 'Metal'
    g.side('body', m, [(-0.046, 0.031), (0.096, 0.031), (0.11, 0.01), (0.108, -0.008), (0.018, -0.008), (-0.044, 0.004)], 0.027)
    g.side('body', m, [(-0.046, 0.031), (-0.068, 0.02), (-0.06, 0.012), (-0.042, 0.004)], 0.022)       # grip tang
    grip(g, m, 'Frame', 0.062, 0.015)
    g.trigger()
    slide(g, 'body', 'Worn', 0.044, 0.097, 0.031, 0.052, 0.025, 0.008)                                 # barrel extension
    for s in (-1, 1):                                                                                  # receiver forks
        g.box('body', m, -0.046, 0.044, 0.031, 0.043, 0.005, s * 0.0105)
    slide(g, 'bolt', 'Worn', -0.004, 0.044, 0.035, 0.052, 0.017, 0.005)                                # breech block
    g.side('bolt', m, [(-0.044, 0.035), (-0.004, 0.039), (-0.004, 0.052), (-0.04, 0.049)], 0.015)      # toggle links
    for x, y, r in ((-0.008, 0.052, 0.0115), (-0.042, 0.043, 0.008)):
        g.rod('bolt', m, (x, y, -0.015), (x, y, 0.015), r * 0.55, seg=12)
        for s in (-1, 1):                                                                              # knurled knobs
            g.rod('bolt', 'Brushed', (x, y, s * 0.012), (x, y, s * 0.019), r, seg=18)
            g.rod('bolt', 'Black', (x, y, s * 0.019), (x, y, s * 0.0196), r * 0.35, seg=10)
            for a in range(14):
                t = a * math.pi / 7
                p0 = (x + r * math.cos(t), y + r * math.sin(t), s * 0.0125)
                g.rod('bolt', 'Worn', p0, (p0[0], p0[1], s * 0.0188), 0.0011, seg=4)
    both(g, 'body', 'Worn', -0.03, 0.05, 0.006, 0.024, 0.0137, 0.0016)                                 # side plate
    both(g, 'body', 'Black', -0.052, -0.036, 0.012, 0.02, 0.0132, 0.003)                               # safety lever
    pin(g, 0.052, 0.012, 0.0138, 0.006)
    pin(g, -0.018, 0.004, 0.0138)
    pin(g, 0.084, 0.018, 0.0138, 0.003)
    g.tube_x('barrel', m, 0.097, 0.108, 0.04, 0.0128, 0.0128, 20)
    g.tube_x('barrel', 'Barrel', 0.108, 0.128, 0.04, 0.012, 0.0092, 20)
    g.tube_x('barrel', 'Barrel', 0.128, 0.205, 0.04, 0.0092, 0.0074, 20)
    g.tube_x('barrel', 'Black', 0.204, 0.2058, 0.04, 0.0042)
    g.tube_x('barrel', m, 0.188, 0.203, 0.04, 0.0092)                                                  # front sight band
    g.side('barrel', 'Black', [(0.188, 0.048), (0.203, 0.048), (0.199, 0.074), (0.192, 0.074)], 0.0048)
    g.box('barrel', 'Dot', 0.1913, 0.192, 0.0692, 0.0724, 0.0032)
    # rear notch cut into the rear toggle link
    g.box('bolt', 'Black', -0.05, -0.04, 0.048, 0.062, 0.012)
    for z in (-0.0063, 0.0063):
        g.box('bolt', 'Black', -0.05, -0.042, 0.062, 0.074, 0.0045, z)
        g.box('bolt', 'Dot', -0.0507, -0.05, 0.0692, 0.0722, 0.0026, z)
    g.rod('body', m, (-0.066, 0.012, -0.006), (-0.066, 0.012, 0.006), 0.006, seg=10)                   # lanyard loop
    both(g, 'body', 'Worn', 0.06, 0.09, 0.022, 0.028, 0.0137, 0.0008)                                  # frame step
    return g, 0.206


def deagle():
    g = Rifle()
    b = 'Brushed'
    g.side('body', b, [(0.018, 0.022), (0.168, 0.022), (0.168, 0.004), (0.15, -0.004), (0.104, -0.012), (0.018, -0.01)], 0.035)
    g.side('body', b, [(-0.048, 0.022), (0.018, 0.022), (0.018, -0.01), (-0.045, 0.004)], 0.036)
    g.side('body', b, [(-0.048, 0.022), (-0.07, 0.016), (-0.062, 0.006), (-0.044, 0.002)], 0.028)
    grip(g, b, 'Frame', 0.036, 0.018)
    for s in (-1, 1):                                                                                  # slash across the grip panels
        g.side('body', 'Black', [(-0.05, -0.084), (-0.05, -0.096), (0.002, -0.052), (0.002, -0.04)], 0.0008, s * 0.0205)
    g.box('body', 'Metal', 0.104, 0.182, 0.0, 0.0055, 0.018)                                           # lower rail
    for i in range(6):
        g.box('body', 'Metal', 0.108 + i * 0.012, 0.115 + i * 0.012, -0.004, 0.0005, 0.022)
    g.trigger()
    g.box('body', b, 0.102, 0.108, -0.05, -0.01, 0.008)                                                # squared guard
    pin(g, 0.03, 0.004, 0.0176, 0.005)
    pin(g, 0.09, 0.006, 0.0176, 0.0042)
    pin(g, -0.018, 0.012, 0.0181, 0.0042)
    pin(g, 0.0, -0.028, 0.0195, 0.006, mat='Black')
    both(g, 'body', 'Black', 0.002, 0.036, 0.009, 0.015, 0.0185, 0.002)                                # slide stop
    slide(g, 'bolt', b, -0.058, 0.074, 0.0225, 0.063, 0.037, 0.008)
    serrations(g, 'bolt', -0.05, 7, 0.029, 0.055, 0.0187, 0.007)
    both(g, 'bolt', 'Black', -0.04, -0.018, 0.049, 0.056, 0.0198, 0.003)                               # safety levers
    g.rod('bolt', 'Black', (-0.029, 0.0525, -0.022), (-0.029, 0.0525, 0.022), 0.0042, seg=10)
    g.box('bolt', 'Black', 0.016, 0.07, 0.05, 0.0634, 0.022, 0.0085)                                   # ejection port
    g.box('bolt', 'Worn', 0.022, 0.064, 0.052, 0.0637, 0.016, 0.0085)
    g.side('bolt', 'Black', [(-0.058, 0.04), (-0.07, 0.05), (-0.072, 0.064), (-0.064, 0.064), (-0.058, 0.052)], 0.01)   # hammer
    # heavy triangular barrel: flat lower sides, slim top rail
    low, shoulder, top = 0.022, 0.044, 0.062
    section = [(low, -0.0175), (shoulder, -0.0175), (top, -0.0085), (top, 0.0085), (shoulder, 0.0175), (low, 0.0175)]
    g.hull('barrel', 'Barrel', [(0.074, y, z) for y, z in section], [(0.19, y, z) for y, z in section])
    tip = [(y * 0.9 + 0.0042, z * 0.86) for y, z in section]
    g.hull('barrel', 'Barrel', [(0.19, y, z) for y, z in section], [(0.2, y, z) for y, z in tip])
    for i in range(8):
        g.box('barrel', 'Metal', 0.082 + i * 0.013, 0.089 + i * 0.013, 0.0618, 0.066, 0.017)
    both(g, 'barrel', 'Black', 0.092, 0.17, 0.03, 0.034, 0.0176)                                       # flute
    g.tube_x('barrel', 'Black', 0.1995, 0.2012, 0.042, 0.0088)
    g.tube_x('barrel', 'Worn', 0.194, 0.1985, 0.029, 0.0045)
    for i in range(4):                                                                                 # compensator cuts
        both(g, 'barrel', 'Black', 0.171 + i * 0.0068, 0.1738 + i * 0.0068, 0.041, 0.058, 0.0142, 0.004)
    g.box('bolt', 'Dot', -0.027, -0.023, 0.0505, 0.054, 0.0006, 0.0236)                                # safety dot
    sights(g, 0.19, 0.065, 0.063, top=0.077)
    return g, 0.201


def scout():
    """A light bolt rifle with a detachable box magazine."""
    g = Rifle()
    p = 'Polymer'
    g.side('stock', p, [(-0.07, 0.036), (-0.07, 0.004), (-0.24, -0.03), (-0.28, -0.03), (-0.28, 0.046), (-0.12, 0.048)], 0.036)
    g.side('stock', p, [(-0.24, -0.03), (-0.28, -0.03), (-0.28, -0.094), (-0.262, -0.094)], 0.034)
    g.box('stock', 'Black', -0.298, -0.28, -0.098, 0.048, 0.04)
    g.side('stock', p, [(-0.22, 0.046), (-0.12, 0.048), (-0.125, 0.064), (-0.21, 0.062)], 0.03)
    g.side('stock', p, [(0.012, 0.0), (-0.036, 0.0), (-0.07, -0.1), (-0.032, -0.106)], 0.032)
    for x, y in ((-0.044, -0.078), (-0.034, -0.056), (-0.024, -0.034)):
        both(g, 'stock', 'Black', x - 0.012, x + 0.01, y, y + 0.01, 0.0165)
    g.side('stock', p, [(-0.07, 0.036), (0.012, 0.012), (0.012, -0.005), (-0.07, 0.004)], 0.032)
    g.side('body', p, [(-0.07, 0.035), (0.2, 0.035), (0.2, -0.016), (0.02, -0.018), (-0.07, 0.004)], 0.04)
    slide(g, 'body', p, 0.2, 0.36, -0.012, 0.034, 0.042, 0.014)
    for i in range(6):                                                                                 # forend grooves
        both(g, 'body', 'Black', 0.215 + i * 0.022, 0.228 + i * 0.022, 0.004, 0.016, 0.0212)
    g.tube_x('body', 'Metal', -0.066, 0.2, 0.038, 0.0158, 0.0158, 18)
    g.box('body', 'Black', 0.06, 0.112, 0.034, 0.048, 0.002, 0.016)
    g.rail(-0.005, 0.19)
    g.trigger()
    g.side('magazine', 'Metal', [(0.112, -0.012), (0.168, -0.012), (0.166, -0.062), (0.116, -0.064)], 0.026)
    g.box('magazine', 'Black', 0.11, 0.172, -0.072, -0.062, 0.032)
    g.lips(0.115, 0.164, -0.013, 0.009)
    for i in range(3):
        both(g, 'magazine', 'Worn', 0.124 + i * 0.012, 0.128 + i * 0.012, -0.056, -0.022, 0.0132)
    g.tube_x('barrel', 'Barrel', 0.2, 0.44, BORE, 0.0125, 0.0105, 18)
    g.tube_x('barrel', 'BarrelTip', 0.44, 0.65, BORE, 0.0105, 0.009, 18)
    for a in range(6):
        t = a * math.pi / 3 + 0.4
        y, z = BORE + 0.0108 * math.cos(t), 0.0108 * math.sin(t)
        g.rod('barrel', 'Worn', (0.24, y, z), (0.43, y, z), 0.0018, seg=6)
    g.tube_x('barrel', 'Metal', 0.65, 0.69, BORE, 0.0128, 0.0128, 18)
    for x in (0.658, 0.67):
        both(g, 'barrel', 'Black', x, x + 0.007, BORE - 0.005, BORE + 0.005, 0.0127)
    g.bolt()
    g.scope(0.24)
    g.detail(0.69, [(-0.04, 0.016, 0.02), (0.13, 0.008, 0.02), (0.19, 0.008, 0.02)], [(-0.25, -0.06), (0.33, -0.012)])
    return g, 0.69


def m4a1():
    g = Rifle()
    m, p, t = 'Metal', 'Frame', 'Tan'
    # lower receiver, magazine well, grip
    g.side('body', m, [(-0.052, 0.026), (0.182, 0.026), (0.182, -0.008), (0.02, -0.012), (-0.052, 0.004)], 0.028)
    g.side('body', m, [(0.108, -0.006), (0.18, -0.006), (0.183, -0.036), (0.106, -0.038)], 0.031)
    g.side('body', p, [(0.014, -0.006), (-0.03, -0.002), (-0.066, -0.106), (-0.026, -0.114)], 0.028)
    g.side('body', p, [(-0.03, -0.002), (-0.05, 0.008), (-0.042, -0.026)], 0.024)                      # beavertail
    for i in range(9):                                                                                 # grip texture
        y = -0.022 - i * 0.0092
        both(g, 'body', 'Black', -0.046 + y * 0.33, -0.012 + y * 0.35, y, y + 0.004, 0.0143, 0.0008)
    g.trigger()
    # upper receiver and top rail
    g.side('body', m, [(-0.055, 0.026), (0.19, 0.026), (0.19, 0.052), (-0.04, 0.052), (-0.055, 0.046)], 0.034)
    g.rail(-0.042, 0.188)
    g.box('body', 'Black', 0.064, 0.122, 0.028, 0.046, 0.002, 0.0172)                                  # ejection port
    g.side('body', m, [(0.064, 0.027), (0.122, 0.027), (0.116, 0.018), (0.07, 0.018)], 0.004, 0.0195)  # open dust cover
    g.side('body', m, [(0.03, 0.03), (0.062, 0.03), (0.056, 0.046), (0.04, 0.046)], 0.008, 0.019)      # brass deflector
    g.rod('body', m, (0.002, 0.036, 0.012), (-0.022, 0.044, 0.028), 0.0065)                            # forward assist
    g.rod('body', 'Brushed', (-0.022, 0.044, 0.028), (-0.025, 0.045, 0.03), 0.0075)
    both(g, 'body', 'Black', 0.008, 0.026, 0.004, 0.012, 0.0148, 0.003)                                # selector
    both(g, 'body', m, 0.084, 0.098, -0.002, 0.014, 0.0148, 0.003)                                     # bolt catch / release
    for x, y in ((-0.03, 0.012), (0.174, 0.012), (0.046, 0.006), (0.066, 0.006)):
        pin(g, x, y, 0.0144, 0.0034)
    # charging handle and the bolt carrier seen through the port
    g.box('bolt', 'Black', -0.056, -0.044, 0.054, 0.064, 0.048)
    g.box('bolt', 'Black', -0.062, -0.052, 0.054, 0.064, 0.018, -0.022)
    g.box('bolt', m, -0.046, 0.02, 0.05, 0.056, 0.012)
    g.box('bolt', 'Brushed', 0.067, 0.119, 0.031, 0.043, 0.0016, 0.0184)
    g.box('bolt', 'Worn', 0.084, 0.102, 0.034, 0.04, 0.001, 0.0195)
    # buffer tube and adjustable stock
    g.tube_x('body', m, -0.215, -0.052, 0.035, 0.0145)
    g.tube_x('body', 'Black', -0.062, -0.052, 0.035, 0.02)                                             # castle nut
    for i in range(6):
        g.box('body', 'Black', -0.2 + i * 0.02, -0.192 + i * 0.02, 0.018, 0.022, 0.006)                # position notches
    g.side('stock', p, [(-0.262, 0.056), (-0.15, 0.054), (-0.142, 0.02), (-0.262, 0.016)], 0.034)
    g.side('stock', p, [(-0.262, 0.018), (-0.23, 0.018), (-0.25, -0.072), (-0.272, -0.078)], 0.024)
    g.side('stock', p, [(-0.178, 0.018), (-0.158, 0.018), (-0.246, -0.068), (-0.25, -0.046)], 0.022)
    g.side('stock', p, [(-0.262, 0.058), (-0.282, 0.056), (-0.284, -0.084), (-0.262, -0.076)], 0.038)
    g.box('stock', 'Black', -0.292, -0.282, -0.084, 0.056, 0.036)                                      # rubber pad
    for i in range(9):
        g.box('stock', 'Black', -0.2935, -0.292, -0.078 + i * 0.015, -0.072 + i * 0.015, 0.03)
    # handguard: railed, slotted, flat dark earth
    oct_ = [(0.012, -0.015), (0.012, 0.015), (0.024, 0.025), (0.046, 0.025), (0.058, 0.015), (0.058, -0.015), (0.046, -0.025), (0.024, -0.025)]
    g.hull('body', t, [(0.194, y, z) for y, z in oct_], [(0.44, y, z) for y, z in oct_])
    g.tube_x('body', m, 0.188, 0.196, 0.035, 0.026)                                                    # delta ring
    g.rail(0.196, 0.438)
    x = 0.202
    while x < 0.43:
        g.box('body', t, x, x + 0.007, 0.006, 0.012, 0.022)                                            # bottom rail
        for z in (-0.027, 0.027):
            g.box('body', t, x, x + 0.007, 0.027, 0.043, 0.004, z)                                     # side rails
        for z in (-0.0255, 0.0255):
            g.box('body', 'Black', x + 0.002, x + 0.009, 0.047, 0.052, 0.001, z * 0.88)                # vent holes
        x += 0.014
    # barrel and flash hider
    g.tube_x('barrel', 'Barrel', 0.19, 0.46, BORE, 0.0095, 0.009)
    g.tube_x('barrel', m, 0.444, 0.47, BORE, 0.0118)                                                   # gas block
    g.tube_x('barrel', 'BarrelTip', 0.47, 0.51, BORE, 0.0085)
    g.tube_x('barrel', m, 0.51, 0.55, BORE, 0.0115)
    for a in range(5):
        a0 = a * math.pi * 2 / 5
        y, z = BORE + 0.0108 * math.cos(a0), 0.0108 * math.sin(a0)
        g.rod('barrel', 'Black', (0.52, y, z), (0.545, y, z), 0.0024, seg=6)
    g.tube_x('barrel', 'Black', 0.549, 0.5505, BORE, 0.005)
    # curved 30 round magazine
    g.side('magazine', 'Frame', [(0.112, -0.012), (0.174, -0.012), (0.178, -0.07), (0.116, -0.07)], 0.022)
    g.side('magazine', 'Frame', [(0.116, -0.07), (0.178, -0.07), (0.194, -0.122), (0.132, -0.128)], 0.022)
    g.side('magazine', 'Frame', [(0.132, -0.128), (0.194, -0.122), (0.214, -0.158), (0.157, -0.173)], 0.022)
    g.side('magazine', 'Black', [(0.153, -0.17), (0.215, -0.154), (0.221, -0.167), (0.16, -0.186)], 0.028)     # baseplate
    for dx in (0.014, 0.03, 0.046):                                                                    # stiffening ribs
        for z in (-0.0112, 0.0112):
            g.side('magazine', 'Black', [(0.114 + dx, -0.04), (0.118 + dx, -0.04), (0.124 + dx, -0.075), (0.12 + dx, -0.075)], 0.0012, z)
            g.side('magazine', 'Black', [(0.12 + dx, -0.075), (0.124 + dx, -0.075), (0.15 + dx, -0.14), (0.146 + dx, -0.14)], 0.0012, z)
    g.lips(0.115, 0.17, -0.012, 0.0085)
    # fold-down iron sights (the part the game calls 'scope'; hidden when an optic is fitted)
    line = 0.104
    g.box('scope', 'Black', -0.04, -0.014, 0.063, 0.072, 0.022)
    g.box('scope', 'Black', -0.032, -0.022, 0.074, line - 0.0085, 0.012)
    ring = [(line + 0.0082 * math.sin(k * math.pi / 8), 0.0082 * math.cos(k * math.pi / 8)) for k in range(17)]
    for (y0, z0), (y1, z1) in zip(ring, ring[1:]):
        g.rod('scope', 'Black', (-0.027, y0, z0), (-0.027, y1, z1), 0.0017, seg=8)
    g.box('scope', 'Black', 0.398, 0.426, 0.063, 0.074, 0.028)
    g.box('scope', 'Black', 0.408, 0.416, 0.074, line - 0.005, 0.0045)
    g.box('scope', 'Dot', 0.4105, 0.4135, line - 0.005, line, 0.0026)
    for s in (-1, 1):                                                                                  # protective ears
        g.side('scope', 'Black', [(0.4, 0.072), (0.424, 0.072), (0.416, line + 0.006), (0.408, line + 0.006)], 0.004, s * 0.012)
    g.detail(0.55, [], [(-0.24, -0.06), (0.36, 0.012)])
    return g, 0.55


def rgb(h):
    """sRGB hex to the linear values glTF expects."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


def write_glb(path, rifle):
    blob = bytearray()
    views, accessors, meshes, nodes, materials, textures, images = [], [], [], [], [], [], []
    mat_ids, tex_ids = {}, {}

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

    def material(name):
        if name not in mat_ids:
            colour, rough, tex = MATERIALS[name]
            pbr = {'baseColorFactor': rgb(colour) + [1], 'metallicFactor': 0, 'roughnessFactor': rough}
            if tex:
                if tex not in tex_ids:
                    images.append({'bufferView': view(texture(tex)), 'mimeType': 'image/png'})
                    textures.append({'source': len(images) - 1, 'sampler': 0})
                    tex_ids[tex] = len(textures) - 1
                pbr['baseColorTexture'] = {'index': tex_ids[tex]}
            materials.append({'name': name, 'pbrMetallicRoughness': pbr})
            mat_ids[name] = len(materials) - 1
        return mat_ids[name]

    for node in dict.fromkeys(n for n, _ in rifle.parts):
        prims = []
        for (n, mat), tris in rifle.parts.items():
            if n != node:
                continue
            pos, nor, uv, col = [], [], [], []
            faces = []
            shared = {}
            for tri in tris:
                normal = np.cross(tri[1] - tri[0], tri[2] - tri[0])
                area = np.linalg.norm(normal)
                faces.append((normal / (area or 1), area))
                for p in tri:
                    shared.setdefault(tuple(np.round(p, 5)), []).append(faces[-1])
            for tri, (normal, _) in zip(tris, faces):
                axis = int(np.argmax(np.abs(normal)))
                edges = [tri[1] - tri[0], tri[2] - tri[1], tri[0] - tri[2]]
                longest = max(np.linalg.norm(e) for e in edges)
                thin = np.linalg.norm(np.cross(edges[0], edges[1])) / (longest * longest or 1)
                worn = thin < 0.2 and longest > 0.02 and mat not in ('Glass', 'Wood')      # the bevel strips
                a, b = [(2, 1), (0, 2), (0, 1)][axis]          # box-projected texture
                for p in tri:
                    pos.append(p)
                    near = sum(n2 * a2 for n2, a2 in shared[tuple(np.round(p, 5))] if n2 @ normal > 0.8)
                    nor.append(near / (np.linalg.norm(near) or 1))
                    uv.append((p[a] * 6, p[b] * 14))
                    grime = 0.86 + 0.14 * math.sin(p[0] * 31 + p[1] * 57) * math.sin(p[2] * 143 + p[0] * 11)
                    k = (2.1 if mat in ('Black', 'Metal', 'Barrel') else 1.35) if worn else grime
                    col.append((k, k, k))
            prims.append({'attributes': {'POSITION': accessor(pos, 'VEC3'), 'NORMAL': accessor(nor, 'VEC3'),
                                         'TEXCOORD_0': accessor(uv, 'VEC2'), 'COLOR_0': accessor(col, 'VEC3')}, 'material': material(mat)})
        meshes.append({'primitives': prims})
        nodes.append({'name': node, 'mesh': len(meshes) - 1})

    while len(blob) % 4:
        blob.append(0)
    doc = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
           'nodes': nodes, 'meshes': meshes, 'materials': materials, 'textures': textures, 'images': images,
           'samplers': [{'wrapS': 10497, 'wrapT': 10497}], 'accessors': accessors, 'bufferViews': views,
           'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))


if __name__ == '__main__':
    for name, build in (('AWM', awm), ('SVD', svd), ('Heavy50', heavy),
                        ('Glock', glock), ('Luger', luger), ('Deagle', deagle), ('Scout', scout), ('M4A1', m4a1)):
        rifle, muzzle = build()
        write_glb(name + '.glb', rifle)
        print(name, 'triangles', sum(map(len, rifle.parts.values())), 'draw calls', len(rifle.parts), 'muzzle', muzzle)
