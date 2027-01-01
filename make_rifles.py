"""Builds AWM.glb, SVD.glb and Heavy50.glb.  Run:  python make_rifles.py  (needs numpy + pillow)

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
}


def texture(kind):
    rng = np.random.default_rng(sum(map(ord, kind)))
    n = 128
    if kind == 'wood':
        y, x = np.mgrid[0:n, 0:n] / n
        wave = np.sin((y * 9 + 0.35 * np.sin(x * 2 * math.pi) + 0.15 * np.sin(x * 6 * math.pi)) * 2 * math.pi)
        a = 215 + 32 * wave + rng.normal(0, 7, (n, n))
    elif kind == 'brush':
        a = 232 + rng.normal(0, 12, (n, 1)) + rng.normal(0, 4, (n, n))
    else:
        a = 235 + rng.normal(0, 7 if kind == 'matte' else 5, (n, n))
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'L')
    if kind == 'wear':                       # fine scratches
        draw = ImageDraw.Draw(img)
        for _ in range(45):
            x, y = rng.integers(0, n, 2)
            ang, length = rng.uniform(-0.4, 0.4), rng.uniform(4, 22)
            draw.line([(x, y), (x + length * math.cos(ang), y + length * math.sin(ang))], fill=255)
        img = img.filter(ImageFilter.GaussianBlur(0.4))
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


def grip_panel(g, mat, rake=0.04):
    """Angled pistol grip with its magazine inside; the floor plate shows underneath."""
    g.side('body', mat, [(0.018, 0.006), (-0.042, 0.006), (-0.042 - rake, -0.118), (0.006 - rake, -0.124)], 0.032)
    for i in range(6):                                    # stippling lines on both sides
        y = -0.03 - i * 0.014
        for z in (-0.0163, 0.0163):
            g.box('body', 'Black', -0.04 + y * rake * 7, 0.002 + y * rake * 7, y, y + 0.006, 0.001, z)
    g.side('magazine', 'Metal', [(-0.004, -0.02), (-0.032, -0.02), (-0.032 - rake * 0.9, -0.124), (-0.002 - rake * 0.9, -0.128)], 0.022)
    g.side('magazine', 'Black', [(0.01 - rake, -0.124), (-0.044 - rake, -0.119), (-0.046 - rake, -0.132), (0.01 - rake, -0.137)], 0.036)


def sights(g, front, top=0.07):
    for z in (-0.007, 0.007):
        g.box('bolt', 'Black', -0.052, -0.04, 0.058, top + 0.002, 0.005, z)
    g.box('bolt', 'Black', front - 0.012, front - 0.004, 0.058, top, 0.004)


def glock():
    g = Rifle()
    g.side('body', 'Polymer', [(-0.05, 0.022), (0.14, 0.022), (0.14, 0.002), (0.02, -0.01), (-0.04, 0.0)], 0.03)
    grip_panel(g, 'Polymer', 0.032)
    g.trigger('Polymer')
    g.box('bolt', 'Metal', -0.056, 0.14, 0.022, 0.058, 0.03)                    # square slide
    for i in range(6):
        for z in (-0.0153, 0.0153):
            g.box('bolt', 'Black', -0.048 + i * 0.007, -0.045 + i * 0.007, 0.027, 0.054, 0.001, z)
    g.box('bolt', 'Brushed', 0.028, 0.07, 0.042, 0.059, 0.018, 0.0063)          # ejection port
    sights(g, 0.14)
    g.tube_x('barrel', 'Barrel', 0.138, 0.147, 0.04, 0.0085)
    g.tube_x('barrel', 'Black', 0.146, 0.1478, 0.04, 0.0048)
    for x in (0.105, 0.118, 0.131):
        g.box('body', 'Polymer', x, x + 0.007, -0.006, 0.003, 0.024)            # rail
    return g, 0.148


def luger():
    g = Rifle()
    g.side('body', 'Metal', [(-0.05, 0.03), (0.095, 0.03), (0.095, 0.004), (0.02, -0.008), (-0.045, 0.0)], 0.028)
    grip_panel(g, 'Wood', 0.062)
    g.trigger()
    g.box('bolt', 'Metal', -0.05, 0.05, 0.03, 0.052, 0.022)                     # toggle assembly
    for x in (-0.035, 0.0):
        g.rod('bolt', 'Worn', (x, 0.052, -0.017), (x, 0.052, 0.017), 0.011)     # the toggle knobs
    g.box('body', 'Worn', 0.05, 0.095, 0.03, 0.05, 0.026)
    g.tube_x('barrel', 'Barrel', 0.095, 0.205, 0.04, 0.0095, 0.0075)
    g.tube_x('barrel', 'Metal', 0.095, 0.112, 0.04, 0.0125)
    g.tube_x('barrel', 'Black', 0.204, 0.2058, 0.04, 0.0042)
    sights(g, 0.205)
    g.box('barrel', 'Metal', 0.19, 0.202, 0.044, 0.06, 0.006)                   # front sight ramp
    return g, 0.206


def deagle():
    g = Rifle()
    g.side('body', 'Brushed', [(-0.052, 0.022), (0.17, 0.022), (0.17, 0.0), (0.02, -0.012), (-0.045, 0.0)], 0.036)
    grip_panel(g, 'Black', 0.036)
    g.trigger()
    g.box('bolt', 'Brushed', -0.058, 0.075, 0.022, 0.062, 0.036)
    for i in range(6):
        for z in (-0.0183, 0.0183):
            g.box('bolt', 'Black', -0.05 + i * 0.008, -0.046 + i * 0.008, 0.028, 0.056, 0.001, z)
    g.box('bolt', 'Black', 0.02, 0.07, 0.048, 0.063, 0.02, 0.009)
    # heavy triangular barrel with a top rail
    g.hull('barrel', 'Barrel', [(0.075, 0.022, -0.018), (0.075, 0.022, 0.018), (0.075, 0.062, 0.009), (0.075, 0.062, -0.009)],
           [(0.2, 0.022, -0.016), (0.2, 0.022, 0.016), (0.2, 0.06, 0.008), (0.2, 0.06, -0.008)])
    for i in range(6):
        g.box('barrel', 'Metal', 0.085 + i * 0.018, 0.094 + i * 0.018, 0.06, 0.065, 0.018)
    g.tube_x('barrel', 'Black', 0.199, 0.2012, 0.042, 0.0085)
    sights(g, 0.2, 0.072)
    return g, 0.201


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
            pos, nor, uv = [], [], []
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
                a, b = [(2, 1), (0, 2), (0, 1)][axis]          # box-projected texture
                for p in tri:
                    pos.append(p)
                    near = sum(n2 * a2 for n2, a2 in shared[tuple(np.round(p, 5))] if n2 @ normal > 0.8)
                    nor.append(near / (np.linalg.norm(near) or 1))
                    uv.append((p[a] * 6, p[b] * 14))
            prims.append({'attributes': {'POSITION': accessor(pos, 'VEC3'), 'NORMAL': accessor(nor, 'VEC3'),
                                         'TEXCOORD_0': accessor(uv, 'VEC2')}, 'material': material(mat)})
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
                        ('Glock', glock), ('Luger', luger), ('Deagle', deagle)):
        rifle, muzzle = build()
        write_glb(name + '.glb', rifle)
        print(name, 'triangles', sum(map(len, rifle.parts.values())), 'draw calls', len(rifle.parts), 'muzzle', muzzle)
