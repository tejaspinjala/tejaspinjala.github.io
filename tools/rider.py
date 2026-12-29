"""Sculpts the snowboarder as distance fields and writes assets/world/rider.dat.
Run: python3 tools/rider.py   (needs numpy and scikit-image)
Axes: chest faces +x, up is +y, the board runs along z. Units are metres."""
import gzip, json, os, struct
import numpy as np
from skimage.measure import marching_cubes
rng = np.random.default_rng(11)
A = np.array

def cap(p, a, b, ra, rb=None):
    a, b = A(a, float), A(b, float); rb = ra if rb is None else rb
    d = b - a; t = np.clip(((p - a) @ d) / max(d @ d, 1e-9), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)
def ell(p, c, r):
    q = (p - A(c)) / A(r); k0 = np.linalg.norm(q, axis=-1); k1 = np.linalg.norm(q / A(r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
def box(p, c, h, r=.006):
    q = np.abs(p - A(c)) - A(h) + r
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def torus(p, c, R, r, axis=1, sq=(1, 1)):
    q = p - A(c); o = [i for i in range(3) if i != axis]
    return np.hypot(np.hypot(q[..., o[0]] / sq[0], q[..., o[1]] / sq[1]) - R, q[..., axis]) - r
def su(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def cut(a, b, k=.006): return -su(-a, b, k)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(p, f, s=0):
    q = p * f + s; i = np.floor(q).astype(int); u = q - i; u = u * u * (3 - 2 * u); out = 0
    for c in np.ndindex(2, 2, 2):
        n = (i + A(c)) @ A([127, 311, 74]); v = np.modf(np.abs(np.sin(n + s) * 43758.5453))[0]
        out = out + v * np.prod(np.where(A(c) == 1, u, 1 - u), axis=-1)
    return out - .5
hexc = lambda h: (A([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255) ** 2.2

OUT = []
def build(group, mat, sdf, lo, hi, vox):
    """sdf(p) -> list of (distance, colour or colour(p)); the nearest part owns the surface."""
    lo, hi = A(lo, float), A(hi, float); n = np.ceil((hi - lo) / vox).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * vox for i in range(3)], indexing='ij'), -1)
    f = lambda q: np.min([d for d, _ in sdf(q)], axis=0)
    D = np.concatenate([f(s) for s in np.array_split(g, max(1, n[0] // 12))])
    v, t, _, _ = marching_cubes(D, 0, spacing=(vox,) * 3); v = v + lo
    e = 1.5e-3; N = np.stack([f(v + e * np.eye(3)[i]) - f(v - e * np.eye(3)[i]) for i in range(3)], -1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    parts = sdf(v); own = np.argmin([d for d, _ in parts], axis=0); C = np.zeros_like(v)
    for k, (_, c) in enumerate(parts):
        m = own == k
        if m.any(): C[m] = c(v[m]) if callable(c) else c
    occ = np.clip(.45 + f(v + N * .045) / .045 * .55, .35, 1) * np.clip(.6 + f(v + N * .014) / .014 * .4, .5, 1)  # creases and folds stay darker
    C = C * occ[:, None]
    if np.einsum('ij,ij->i', np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), N[t[:, 0]]).mean() < 0: t = t[:, ::-1]
    OUT.append((group, mat, v, N, np.clip(C, 0, 1) ** (1 / 2.2), t)); print(group, mat, len(v), 'verts', len(t), 'tris')

SKIN, HAIR, DENIM, HOOD, PANTS, BLACK = map(hexc, ('#a87350', '#14100f', '#8b9b7c', '#2c1a20', '#c3b498', '#1c1d21'))
STITCH = hexc('#c9c3a0')

# ---------- head ----------
def skull(p):
    d = su(ell(p, (-.012, .045, 0), (.1, .1, .08)), ell(p, (.022, -.03, 0), (.074, .092, .064)), .035)
    d = su(d, ell(p, (.066, -.096, 0), (.026, .022, .026)), .03)
    d = su(d, cap(p, (.086, .04, -.03), (.086, .04, .03), .013), .02)
    d = su(d, cap(p, (.097, .024, 0), (.119, -.018, 0), .009, .0145), .012)
    for s in (-1, 1):
        d = su(d, ell(p, (.104, -.022, s * .013), (.012, .009, .009)), .008)
        d = su(d, ell(p, (.062, -.018, s * .04), (.026, .024, .022)), .02)
        ear = cut(ell(p, (-.008, .002, s * .087), (.021, .034, .011)), ell(p, (-.004, .004, s * .098), (.012, .022, .008)), .006); d = su(d, ear, .008)
    d = su(d, ell(p, (.091, -.052, 0), (.013, .0075, .024)), .008); d = su(d, ell(p, (.088, -.063, 0), (.013, .008, .02)), .006)
    return su(d, cap(p, (-.02, -.06, 0), (-.035, -.2, 0), .056, .062), .03)
def skin(p):
    x, y, z = p.T; c = np.repeat(SKIN[None], len(p), 0) * (1 + .25 * noise(p, 60)[:, None])
    stub = ss(-.022, -.045, y) * ss(-.03, .012, x) * ss(-.155, -.125, y); stub = np.maximum(stub, ss(.013, .006, np.abs(y + .037)) * ss(.03, .02, np.abs(z)) * ss(.08, .09, x))
    lips = ss(.012, .007, np.abs(y + .057)) * ss(.024, .018, np.abs(z)) * ss(.085, .092, x)
    fade = ss(.0, .05, y + .35 * np.maximum(-x, 0)) * ss(.055, .03, x) * ss(.045, .062, np.abs(z) + np.maximum(-x, 0) * .8)
    brow = ss(.008, .004, np.abs(y - .043 + .12 * np.abs(np.abs(z) - .035))) * ss(.06, .05, np.abs(z)) * ss(.01, .016, np.abs(z)) * ss(.07, .08, x)
    c = c * (1 - lips[:, None]) + lips[:, None] * hexc('#74463c')
    k = np.clip(np.maximum(stub * .8 * (1 - lips), np.maximum(fade * .85, brow * .95)), 0, 1)[:, None]
    return c * (1 - k) + HAIR * k
# loose waves: each lock grows from the scalp, lifts, then falls forward or to the side
LOCKS = []
for i in range(230):
    u = np.sqrt(rng.random()) * 1.18; a = i * 2.39996; n = A([np.sin(u) * np.cos(a) * 1.02 + .1, np.cos(u), np.sin(u) * np.sin(a)]); n /= np.linalg.norm(n)
    root = A([-.008, .052, 0]) + n * A([.098, .096, .078]); 
    if root[0] > .07 and root[1] < .085: continue
    flow = A([.75, .1, np.sign(n[2] + .15) * .55]) + rng.normal(0, .42, 3); flow -= n * (flow @ n); flow /= np.linalg.norm(flow); side = np.cross(n, flow)
    L = rng.uniform(.045, .078); w = rng.uniform(.006, .013); ph = rng.random() * 6.28; pts = []
    for k in np.linspace(0, 1, 6): pts.append(root + n * (.04 * np.sin(k * 2.5) + .008) + flow * L * k + side * w * np.sin(ph + k * 5.5))
    LOCKS.append((pts, rng.uniform(.0115, .017)))
def hair(p):
    d = ell(p, (-.012, .062, 0), (.101, .104, .079)); d = np.maximum(d, .058 - p[..., 1] - .5 * np.maximum(-p[..., 0], 0)); d = np.maximum(d, p[..., 0] - .075)
    flat = p.reshape(-1, 3); D = d.reshape(-1).copy()
    for pts, r in LOCKS:
        lo = np.min(pts, 0) - .035; hi = np.max(pts, 0) + .035; m = np.all((flat > lo) & (flat < hi), 1)
        if not m.any(): continue
        q = flat[m]; e = np.min([cap(q, pts[k], pts[k + 1], r * (1 - .1 * k), r * (.9 - .1 * k)) for k in range(5)], 0); D[m] = su(D[m], e, .010)
    return D.reshape(d.shape)
build('head', 'cloth', lambda p: [(skull(p), skin), (hair(p), lambda q: HAIR * (1 + 1.3 * np.clip(noise(q, 90)[:, None] + .2, 0, 1)))], (-.15, -.2, -.13), (.15, .215, .13), .0062)
def glasses(p):
    lens = np.min([ell(p, (.107 - abs(s) * 0, .012, s * .037), (.008, .026, .031)) for s in (-1, 1)], 0)
    return [(lens, hexc('#141c1e'))]
build('head', 'gloss', glasses, (-.02, -.03, -.1), (.13, .055, .1), .0042)

# ---------- torso: hoodie under an open denim jacket ----------
def core(p):
    d = su(ell(p, (.012, .33, 0), (.118, .2, .176)), ell(p, (.0, .1, 0), (.112, .19, .15)), .07)
    d = su(d, cap(p, (-.005, .455, -.145), (-.005, .455, .145), .066), .06)
    return su(d, cap(p, (0, .47, 0), (.02, .6, 0), .07, .062), .05)
def torso(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; c = core(p)
    folds = .0045 * np.sin(y * 62 + 6 * noise(p, 9) + z * 9) * ss(.32, .05, y) + .006 * noise(p, 16) + .0016 * noise(p, 70)
    hoodie = np.maximum(c - .004 + folds * .5, -.03 - y); hoodie = np.maximum(hoodie, y - .6)
    hoodie = su(hoodie, np.maximum(torus(p, (-.0, -.015, 0), .13, .016, sq=(.86, 1.12)), -hoodie - .03), .01); hoodie = np.maximum(hoodie, .004 - y)
    hood = cut(ell(p, (-.075, .53, 0), (.085, .072, .135)), ell(p, (-.03, .585, 0), (.085, .07, .1)), .012)
    strings = np.min([cap(p, (.115, .46, s * .032), (.147, .29, s * .03), .0042) for s in (-1, 1)], 0)
    shell = np.maximum(c - .024 + folds, -(c - .006)); gap = .052 + .05 * ss(.1, -.02, y) + .03 * ss(.4, .52, y)
    shell = cut(shell, np.maximum(np.abs(z + .008) - gap, .01 - x), .008); shell = np.maximum(shell, -.005 - y); shell = np.maximum(shell, y - .55)
    band = np.maximum(np.maximum(c - .03, -(c - .012)), np.abs(y - .02) - .024); band = cut(band, np.maximum(np.abs(z + .008) - gap - .004, .01 - x))
    col = np.minimum(*[cap(p, (.105, .455, s * .083), (-.02, .555, s * .112), .02, .024) for s in (-1, 1)]); col = np.maximum(su(col, cap(p, (-.075, .565, -.07), (-.075, .565, .07), .023), .05), -(np.linalg.norm(p[..., [0, 2]] - A([.0, 0]), axis=-1) - .085))
    plac = np.min([np.maximum(np.abs(z + .008 - s * (gap + .014)) - .013, np.abs(c - .026) - .005) for s in (-1, 1)], 0); plac = np.maximum(plac, np.maximum(np.maximum(-y, y - .47), .02 - x))
    flap = np.min([box(p, (.118, .35, s * .115), (.036, .017, .036), .008) for s in (-1, 1)], 0); flap = np.maximum(flap, np.abs(c - .028) - .006)
    jacket = np.min([su(shell, band, .005), col, plac, flap], 0)
    def denim(q):
        y, z = q[:, 1], q[:, 2]; w = 1 + .16 * noise(q, 12) + .5 * noise(q, 170) + .3 * noise(q * A([1, .3, 1]), 90)
        seam = np.maximum.reduce([ss(.0045, .0015, np.abs(y - .405 - .0 * z)), ss(.004, .0015, np.abs(y - .045)), ss(.004, .0015, np.abs(np.abs(z) - .155)) * ss(.4, .38, y)]); worn = ss(.02, .0, np.abs(y - .02)) * .3
        return DENIM * (w * (1 + worn))[:, None] * (1 - .55 * seam[:, None]) + STITCH * .45 * seam[:, None]
    wind = np.arctan2(z, x + .005); sc = np.min([torus((p - A([.012, .535 + .03 * k, 0])) @ A([[np.cos(t), np.sin(t), 0], [-np.sin(t), np.cos(t), 0], [0, 0, 1]]), (0, 0, 0), R, r_, sq=(1.05, 1.02)) for k, t, R, r_ in ((0, .32, .098, .034), (.9, .12, .085, .031), (1.5, .3, .078, .024))], 0)
    sc = sc + .006 * np.sin(wind * 3 + y * 190) + .005 * noise(p, 30); knot = su(ell(p, (.115, .485, .045), (.034, .05, .036)), cap(p, (.128, .47, .05), (.137, .27, .075), .03, .034), .02); knot = np.maximum(knot, np.abs(p @ A([.99, 0, .12]) - .137 + (.485 - y) * .02) - .02) + .003 * np.sin(z * 170)
    scarf = np.minimum(sc, knot)
    def plaid(q):
        yy, a = q[:, 1], np.arctan2(q[:, 2], q[:, 0] + .005); tail_ = (yy < .47) & (q[:, 0] > .1); u = np.where(tail_, q[:, 2] * 1.0, yy + .3 * q[:, 0]); w = np.where(tail_, yy, a * .085)
        b = lambda t, per, d, o=0: (np.modf(np.abs(t / per + 40 + o))[0] < d) * 1.; k = np.clip(.42 * b(w, .088, .5) + .42 * b(u, .058, .5) + .1, 0, .94)
        return (hexc('#e9e6df') * (1 - k[:, None]) + hexc('#23262f') * k[:, None]) * (1 + .3 * noise(q, 150))[:, None]
    return [(scarf, plaid), (hoodie, lambda q: HOOD * (1 + .5 * noise(q, 80)[:, None])), (hood, HOOD * .9), (strings, hexc('#3b2830')), (jacket, denim)]
build('upper', 'cloth', torso, (-.2, -.1, -.26), (.21, .65, .26), .0102)

# ---------- arms ----------
for s, name in ((-1, 'armL'), (1, 'armR')):
    E, H = A([.05, -.24, s * .13]), A([.21, -.345, s * .23]); f = (H - E) / np.linalg.norm(H - E); up = A([0, 1, 0]); sd = np.cross(f, up); sd /= np.linalg.norm(sd)
    def arm(p, s=s, E=E, H=H, f=f, sd=sd):
        d = su(cap(p, (-.01, -.005, -s * .03), E, .074, .06), cap(p, E, H, .06, .05), .03); t = (p - E) @ f
        d = d + .006 * np.sin(t * 95 + 5 * noise(p, 14)) * ss(.16, .0, np.abs(t)) + .006 * noise(p, 20) + .0015 * noise(p, 75)
        cuff = np.maximum(cap(p, E, H, .06, .054), np.abs(t - .165) - .018); sleeve = np.minimum(np.maximum(d, t - .17), cuff)
        w = H + f * .02; palm = ell((p - w) @ np.stack([f, up, sd], 1), (.045, -.004, 0), (.052, .026, .042)); fing = palm
        for k in range(4): b = w + f * .075 + sd * (-.03 + .02 * k); fing = su(fing, su(cap(p, b, b + f * .032 - up * .014, .0125), cap(p, b + f * .032 - up * .014, b + f * .03 - up * .042, .012, .0105), .006), .007)
        fing = su(fing, cap(p, w + f * .03 - sd * s * .04, w + f * .075 - sd * s * .052 - up * .012, .014, .011), .01); fing = su(fing, cap(p, H - f * .03, w + f * .02, .036), .015)
        return [(sleeve, lambda q: DENIM * (1 + .16 * noise(q, 12) + .5 * noise(q, 170))[:, None]), (fing, BLACK)]
    lo = np.min([A([-.09, -.09, -.09]), H - .13], 0); hi = np.max([A([.09, .09, .09]), H + .15], 0); build(name, 'cloth', arm, lo, hi, .0105)

# ---------- legs, boots, bindings ----------
def legs(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; pants = ell(p, (-.045, .86, 0), (.125, .12, .155)); boots, strap, plate = [], [], []
    for s in (-1, 1):
        K, F = A([.13, .53, s * .225]), A([-.005, .2, s * .29]); leg = su(cap(p, (-.045, .84, s * .085), K, .108, .092), cap(p, K, F, .09, .088), .05)
        leg = leg + .008 * np.sin(y * 70 + 8 * noise(p, 8, s) + x * 12) * ss(.42, .22, y) + .006 * np.sin(y * 48 - x * 40 + 6 * noise(p, 9)) * ss(.14, .03, np.abs(y - .53)) + .008 * noise(p, 13) + .0016 * noise(p, 70)
        leg = np.maximum(leg, .165 - y); pants = su(pants, leg, .04)
        pk = box(p, (.05, .62, s * .275), (.055, .06, .02), .012); pants = su(pants, pk, .012)
        q = p - A([0, 0, s * .29]); yaw = s * .22; q = np.stack([q[..., 0] * np.cos(yaw) + q[..., 2] * np.sin(yaw), q[..., 1], -q[..., 0] * np.sin(yaw) + q[..., 2] * np.cos(yaw)], -1)
        b = su(cap(q, (-.05, .115, 0), (.105, .1, 0), .054, .048), cap(q, (-.045, .13, 0), (-.02, .27, 0), .062, .066), .04); b = np.maximum(b, .062 - q[..., 1]); b = np.minimum(b, box(q, (.025, .066, 0), (.125, .016, .056), .014)); boots.append(b)
        strap += [np.maximum(np.abs(b - .007) - .006, np.abs((q[..., 0] - .085) * .8 + (q[..., 1] - .12) * .6) - .010), np.maximum(np.abs(b - .007) - .007, np.abs((q[..., 0] - .02) * .55 + (q[..., 1] - .185) * .84) - .012)]
        hb = np.maximum(np.maximum(np.abs(b - .012) - .008, q[..., 0] + .055), np.maximum(q[..., 1] - .32, .05 - q[..., 1])); plate += [box(q, (.01, .046, 0), (.125, .013, .064), .01), hb]
    def cloth(q): return PANTS * (1 + .1 * noise(q, 9) + .22 * noise(q, 160) - .35 * ss(.004, .001, np.abs(np.abs(q[:, 2]) - .245)) * ss(.56, .62, q[:, 1]))[:, None]
    return [(pants, cloth), (np.min(boots, 0), lambda q: np.where((q[:, 1] < .078)[:, None], hexc('#d9d4c8'), hexc('#2a2c31') * (1 + noise(q, 40))[:, None])), (np.min(strap, 0), hexc('#2e3036')), (np.min(plate, 0), hexc('#15171b'))]
build('body', 'cloth', legs, (-.22, .02, -.42), (.27, 1.0, .42), .0135)

# ---------- pack: int16 positions, int8 normals, uint8 colours, uint16 indices, gzipped ----------
head, blob = [], b''
for g, m, v, N, C, t in OUT:
    lo, hi = v.min(0), v.max(0); q = np.round((v - lo) / (hi - lo) * 65535).astype('<u2')
    rows = [np.c_[q, np.zeros(len(q), '<u2')].astype('<u2').tobytes(), np.c_[np.round(N * 127), np.zeros(len(N))].astype('i1').tobytes(), np.c_[np.round(C * 255), np.full(len(C), 255)].astype('u1').tobytes(), np.r_[t.reshape(-1), [0] * (t.size % 2)].astype('<u2').tobytes()]
    head.append(dict(group=g, mat=m, verts=len(v), tris=len(t), lo=lo.round(5).tolist(), size=(hi - lo).round(5).tolist(), at=len(blob))); blob += b''.join(rows)
j = json.dumps(head).encode(); j += b' ' * (-len(j) % 4)
out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'world', 'rider.dat'); open(out, 'wb').write(gzip.compress(struct.pack('<I', len(j)) + j + blob, 9, mtime=0)); print('total tris', sum(len(o[5]) for o in OUT), 'KB', os.path.getsize(out) // 1024)
