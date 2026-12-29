"""Sculpts me from measurements of a photo, as dense meshes for tools/me_bake.py to slim down in Blender.
Run: python3 tools/me.py <work folder>. Head: x forward, y up from the pupil line, z to my left-hand side... in metres."""
import os, sys
import numpy as np
from skimage.measure import marching_cubes
from sculpt import *
WORK = sys.argv[1]; os.makedirs(WORK, exist_ok=True); rng = np.random.default_rng(4); interp = np.interp
SKIN, HAIR, TEE, PANT, DENIM, HOOD, SNOW, BLACK, STITCH = map(hexc, ('#8c5a3c', '#0b090a', '#8f8f98', '#1b1c21', '#8b9b7c', '#2c1a20', '#c3b498', '#1c1d21', '#c9c3a0'))

def dense(name, sdf, lo, hi, vox, colour):
    lo, hi = A(lo, float), A(hi, float); n = np.ceil((hi - lo) / vox).astype(int) + 1; ax = [lo[i] + np.arange(n[i]) * vox for i in range(3)]
    D = np.concatenate([sdf(np.stack(np.meshgrid(c, ax[1], ax[2], indexing='ij'), -1)) for c in np.array_split(ax[0], max(1, n[0] // 10))])
    v, t, _, _ = marching_cubes(D.astype('f4'), 0, spacing=(vox,) * 3); v = v + lo; e = 4e-4
    N = np.stack([sdf(v + e * np.eye(3)[i]) - sdf(v - e * np.eye(3)[i]) for i in range(3)], -1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    if np.einsum('ij,ij->i', np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), N[t[:, 0]]).mean() < 0: t = t[:, ::-1]
    np.savez(f'{WORK}/{name}.npz', v=v.astype('f4'), t=t.astype('i4'), c=np.clip(colour(v), 0, 1).astype('f4')); print(name, len(v), 'verts')

# ---------- head: outline measured from the photo (1 px = 0.54 mm) ----------
Y  = A([-.125, -.119, -.115, -.105, -.091, -.074, -.055, -.035, -.010, .015, .040, .065, .090, .110, .124])
HW = A([ .006,  .019,  .027,  .042,  .0545,  .0625,  .0685,  .070,  .0715, .0715, .0725, .073, .066, .045, .010])   # half width
FR = A([ .066,  .076,  .083,  .090,  .089,  .0915, .0915, .0900, .0875, .0960, .0965, .089, .070, .042, .008])   # front of the face, without the nose
BK = A([ .050,  .036,  .024,  .000, -.024, -.052, -.074, -.090, -.100, -.106, -.107, -.102, -.086, -.058, -.012])
grid = np.linspace(-.13, .128, 400)
def curve(v):
    k = np.exp(-.5 * (np.arange(-18, 19) / 6.5) ** 2); return np.convolve(np.pad(interp(grid, Y, v), 18, 'edge'), k / k.sum(), 'valid')
HWs, FRs, BKs = curve(HW), curve(FR), curve(BK)
def face(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; az = np.abs(z); w, f, b = interp(y, grid, HWs), interp(y, grid, FRs), interp(y, grid, BKs); c = (f + b) * .5 - .012; h = np.maximum(np.where(x > c, f - c, c - b), .006)
    n = np.where(x > c, 2.35, 2.1); d = ((np.abs(z) / w) ** n + (np.abs(x - c) / h) ** n) ** (1 / n) - 1; d = d * np.minimum(w, h) * .92; d = np.maximum(d, np.maximum(y - .1235, -.1225 - y))
    m = np.stack([x, y, az], -1)
    d = su(d, ell(m, (.066, -.026, .047), (.019, .017, .019)), .022)                                  # cheekbones
    d = su(d, cap(m, (.0915, .019, .013), (.082, .0215, .047), .0085, .006), .012)                     # brow
    d = cut(d, ell(m, (.1005, .000, .033), (.0165, .0125, .0205)), .012)                              # sockets
    d = su(d, ell(m, (.0705, -.001, .0315), (.0125, .0125, .0135)), .003)                             # closed lids
    d = su(d, cap(p, (.0905, .010, 0), (.1105, -.034, 0), .0062, .0088), .011)                        # nose
    d = su(d, ell(p, (.1125, -.0405, 0), (.0105, .0098, .0112)), .007); d = su(d, ell(m, (.1000, -.0445, .0138), (.0112, .0088, .0078)), .005)
    d = cut(d, ell(m, (.1035, -.0535, .0075), (.0075, .0042, .0042)), .002)
    d = su(d, ell(p, (.0885, -.066, 0), (.0085, .012, .025)), .010)                                   # around the mouth
    bow = .0012 * np.cos(z / .0075) * ss(.016, .0, az); line = -.0740 + .0006 * ss(.012, .027, az)
    q = np.stack([x, y - line, z], -1); up = ell(q - np.stack([0 * bow, bow, 0 * bow], -1), (.0915, .0036, 0), (.0112, .0054, .0268)); low = ell(q, (.0915, -.0056, 0), (.0124, .0070, .0232))
    d = su(d, up, .0028); d = su(d, low, .0028); d = cut(d, cap(np.stack([x, y - line, az], -1), (.104, .0, 0), (.090, -.0002, .0265), .0011), .0016)
    d = cut(d, ell(p, (.103, -.0925, 0), (.0085, .0050, .018)), .008); d = su(d, ell(p, (.0835, -.1065, 0), (.0125, .0115, .0175)), .012)   # chin
    d = cut(d, cap(p, (.1035, -.0545, 0), (.1025, -.0640, 0), .0022), .003)
    q = m - A([-.004, -.016, .0715]); s, co = -np.sin(.66), np.cos(.66); e = np.stack([q[..., 0] * co + q[..., 2] * s, q[..., 1] + q[..., 0] * .18, -q[..., 0] * s + q[..., 2] * co], -1)     # ears stand off the head
    ear = ell(e, (-.013, .003, .0085), (.0225, .0345, .0058)); ear = su(ear, ell(e, (-.004, -.026, .008), (.0095, .0105, .0045)), .006); ear = cut(ear, ell(e, (-.011, .004, .0150), (.0145, .0245, .0058)), .003)
    ear = su(ear, cap(e, (-.020, -.012, .0105), (-.014, .019, .0110), .0026), .003); ear = su(ear, ell(e, (.0040, -.004, .0100), (.0040, .0065, .0035)), .003); d = su(d, ear, .005)
    nk = su(cap(p, (-.022, -.055, 0), (-.036, -.260, 0), .0570, .0660), cap(m, (-.045, -.030, .045), (.012, -.200, .018), .012, .014), .012); return su(d, nk, .014)

cont_z, cont_y = HWs[grid < -.02], grid[grid < -.02]
def skin(p):
    x, y, z = p.T; az = np.abs(z); c = np.repeat(SKIN[None], len(p), 0); c = c * (1 + .10 * noise(p, 70) + .10 * noise(p, 260) + .06 * noise(p, 18))[:, None]
    warm = np.exp(-((x - .112) ** 2 + (y + .040) ** 2 + z ** 2) / .0004) + .6 * np.exp(-((az - .046) ** 2 + (y + .036) ** 2) / .0005) * (x > .04) + np.exp(-((az - .092) ** 2) / .0003)
    c = c * (1 + warm[:, None] * A([.16, -.02, -.05])); c = c * (1 - .20 * ss(.045, .075, y) * ss(.03, .06, x))[:, None]
    line = -.0740 + .0006 * ss(.012, .027, az); u = y - line; lip = ss(.0275, .0235, az) * ss(.083, .088, x) * (ss(.0082, .0066, u - .0012 * np.cos(z / .0075) * ss(.016, 0, az)) * ss(-.0125, -.0108, u))
    lipc = np.where((u > 0)[:, None], hexc('#7d4438'), hexc('#a8685a')); c = c * (1 - .85 * lip[:, None]) + .85 * lip[:, None] * lipc; c = c * (1 - .55 * np.exp(-(u / .0011) ** 2) * ss(.028, .024, az) * (x > .08))[:, None]
    above = y - interp(az, cont_z, cont_y); jaw = ss(.034, .016, above + .010 * ss(.02, .05, az)) * ss(-.1295, -.121, y) * ss(-.012, .012, x); jaw = np.where(az > .056, np.maximum(jaw, ss(.010, .022, x) * ss(.040, .028, x) * ss(.012, -.006, y) * ss(-.09, -.07, y)), jaw)
    chin = ss(.026, .018, az) * ss(-.0885, -.0950, y) * ss(-.1305, -.121, y) * (x > .03); soul = ss(.0065, .004, az) * ss(-.0855, -.0880, y) * ss(-.099, -.094, y) * (x > .07); link = np.exp(-((az - .0305) / .0050) ** 2) * ss(-.066, -.072, y) * ss(-.105, -.098, y) * (x > .05)
    tash = ss(.0305, .0265, az) * ss(.0025, .0060, az) * np.exp(-((y + .0628 - .0042 * ss(.03, .004, az) + .004 * ss(.018, .03, az)) / .0040) ** 2) * (x > .06)
    hairs = np.clip(.80 + 1.0 * noise(p * A([1, .45, 1]), 1300) + .6 * noise(p, 420), .15, 1.2); b = np.clip(np.maximum.reduce([.95 * jaw, 1.0 * chin, .80 * soul, .62 * link, .88 * tash]) * hairs, 0, .95) * (1 - lip)
    jaw, chin = jaw * (1 - ss(-.092, -.102, y) * ss(.052, .040, x)), chin * ss(.040, .055, x); b = b * (1 - ss(-.092, -.102, y) * ss(.052, .040, x)); shade = .68 * np.maximum(jaw, np.maximum(chin, .7 * tash)); arch = .0222 + .0052 * ss(.012, .034, az) - .0085 * ss(.036, .056, az); brow = ss(.0062, .0025, np.abs(y - arch)) * ss(.0105, .0145, az) * ss(.0585, .049, az) * (x > .05); brow = brow * np.clip(.92 + .7 * noise(p * A([1, .4, 1]), 1100), .4, 1.1)
    side = ss(.050, .062, az) * ss(.004, .022, y) * ss(.030, .012, x); scalp = np.maximum(ss(.052, .066, y + .25 * np.maximum(.02 - x, 0)), side); k = np.clip(np.maximum.reduce([b, shade, .92 * brow, .93 * scalp]), 0, 1)[:, None]
    return c * (1 - k) + HAIR * 1.6 * k
dense('head', face, (-.125, -.235, -.112), (.135, .130, .112), .00165, skin)

# ---------- hair: thousands of loose waves over a dark cap, brushed forward from the crown ----------
def strands(count, thick, amp0, sides, seg, long):
    V, T, C = [], [], []
    for i in range(count):
        u = np.arccos(1 - rng.random() * 1.10); a = rng.random() * 6.283; n = A([np.sin(u) * np.cos(a), np.cos(u), np.sin(u) * np.sin(a)])
        if n[0] > .60 and n[1] < .52 + .16 * (1 - min(1, abs(n[2]) / .5)) or (n[1] < .22 and n[0] > -.1) or n[1] < .02: continue
        root = A([-.008, .024, 0]) + n * A([.101, .104, .077]); flow = A([1.0 if n[0] > -.35 else -.25, -.10, 1.15 * np.tanh(3 * (n[2] + rng.normal(0, .16)))]) + rng.normal(0, .42, 3)
        flow -= n * (flow @ n); flow /= np.linalg.norm(flow); side = np.cross(n, flow); top = ss(.10, .70, n[1])
        L = rng.uniform(.042, .070) * long * (.55 + .45 * top); lift = rng.uniform(.012, .030) * top + .004; amp = amp0 * rng.uniform(.6, 1.35); ph = rng.random() * 6.28; fr = rng.uniform(7, 11.5); r0 = thick * rng.uniform(.75, 1.25); tone = rng.uniform(.7, 1.7)
        k = np.linspace(0, 1, seg)[:, None]; path = root - n * .005 + n * (lift * np.sin(k * 2.5) ** .8 + .003) + flow * L * k - A([0, 1, 0]) * .012 * k ** 3 + side * amp * np.sin(ph + k * fr) * (.35 + k) + n * amp * .9 * np.cos(ph + k * fr) * (.2 + k)
        tan = np.gradient(path, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True); s1 = np.cross(tan, n); s1 /= np.linalg.norm(s1, axis=1, keepdims=True) + 1e-9; s2 = np.cross(tan, s1); rad = r0 * (np.sin(np.clip(k * 2.2 + .5, 0, 1.571)) * (1 - k ** 3 * .95)); base = sum(len(q) for q in V)
        ang = np.arange(sides) / sides * 6.283; V.append((path[:, None] + (s1[:, None] * np.cos(ang)[None, :, None] + .6 * s2[:, None] * np.sin(ang)[None, :, None]) * rad[:, None]).reshape(-1, 3)); C.append(np.repeat(HAIR[None] * tone, seg * sides, 0))
        for r in range(seg - 1):
            for q in range(sides): a0, b0 = base + r * sides + q, base + r * sides + (q + 1) % sides; T += [[a0, b0, a0 + sides], [b0, b0 + sides, a0 + sides]]
    return np.concatenate(V), A(T), np.concatenate(C)
sets = [strands(560, .0080, .0050, 4, 8, 1.0), strands(620, .0036, .0062, 3, 8, 1.12), strands(150, .0012, .0085, 3, 9, 1.3)]; off = np.cumsum([0] + [len(x[0]) for x in sets])
v, t, c = np.concatenate([x[0] for x in sets]), np.concatenate([x[1] + o for x, o in zip(sets, off)]), np.concatenate([x[2] for x in sets]); np.savez(f'{WORK}/hair.npz', v=v.astype('f4'), t=t.astype('i4'), c=c.astype('f4')); print('hair', len(t), 'tris')
def capp(p): x, y, z = p[..., 0], p[..., 1], p[..., 2]; d = ell(p, (-.012, .026, 0), (.1045, .1085, .0815)) + .004 * noise(p, 55) + .003 * noise(p, 120); return su(np.maximum(np.maximum(d, .052 - y - .55 * np.maximum(.045 - x, 0)), x - .072 - .25 * np.maximum(y - .06, 0)), np.full_like(d, 9.), .001)
dense('cap', capp, (-.125, -.03, -.095), (.105, .142, .095), .0026, lambda p: HAIR[None] * (1 + .6 * noise(p, 160))[:, None])

# ---------- aviators ----------
def glasses():
    V, T, C = [], [], []; gold, glass = hexc('#d8a457'), hexc('#0c0e10')
    def add(v, t, c): T.append(A(t) + sum(map(len, V))); V.append(v); C.append(np.broadcast_to(c, v.shape).copy())
    def tube(path, r, col, loop=False, sides=6):
        path = A(path, float); n = len(path); tan = (np.roll(path, -1, 0) - np.roll(path, 1, 0)) if loop else np.gradient(path, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True); s1 = np.cross(tan, A([.3, 1, .2])); s1 /= np.linalg.norm(s1, axis=1, keepdims=True); s2 = np.cross(tan, s1); ang = np.arange(sides) / sides * 6.283
        v = (path[:, None] + r * (s1[:, None] * np.cos(ang)[None, :, None] + s2[:, None] * np.sin(ang)[None, :, None])).reshape(-1, 3); t = []
        for i in range(n if loop else n - 1):
            for q in range(sides): a, b, c0, d = i * sides + q, i * sides + (q + 1) % sides, (i + 1) % n * sides + q, (i + 1) % n * sides + (q + 1) % sides; t += [[a, b, c0], [b, d, c0]]
        add(v, t, col)
    th = np.linspace(0, 6.283, 48, endpoint=False)
    for s in (-1, 1):
        dz = .0288 * np.cos(th) * (1 + .10 * np.sin(th)); dy = np.where(np.sin(th) > 0, 0.0162 * np.abs(np.sin(th)) ** .72, -.0312 * np.abs(np.sin(th)) ** .98); dz = dz - .0035 * ss(0, -.02, dy) * -1
        z, y = s * (.0362 + dz), -.0030 + dy; bend = lambda z, y: .1085 - 6.5 * (np.abs(z) - .012).clip(0) ** 2 - .05 * np.maximum(-y - .01, 0); rim = np.stack([bend(z, y), y, z], 1); tube(rim, .00085, gold, True)
        rings = [rim * (1 - k) + A([bend(A(s * .035), A(-.006)) + .0025, -.006, s * .035]) * k for k in (0, .35, .7, 1)]; vv = np.concatenate(rings); t = []
        for r in range(3):
            for i in range(48): a, b = r * 48 + i, r * 48 + (i + 1) % 48; t += [[a, b, a + 48], [b, b + 48, a + 48]]
        grad = glass[None] * (1 + 3.2 * ss(-.002, -.030, vv[:, 1]))[:, None]; add(vv, t, grad)
        tube([[bend(A(.0652), A(0.)), .0060, s * .0652], [.088, .0065, s * .0700], [.060, .0055, s * .0745], [.010, .0045, s * .0785], [-.010, .0010, s * .0800], [-.022, -.012, s * .0790]], .00095, gold)
    tube([[.1085, .0075, -.0095], [.1125, .0062, -.004], [.1125, .0062, .004], [.1085, .0075, .0095]], .0011, gold); tube([[.1075, .0128, -.0215], [.1115, .0140, -.008], [.1115, .0140, .008], [.1075, .0128, .0215]], .0011, gold)
    np.savez(f'{WORK}/glasses.npz', v=np.concatenate(V).astype('f4'), t=np.concatenate(T).astype('i4'), c=np.concatenate(C).astype('f4'))
glasses()

# ---------- body: standing at rest, facing +x, feet on y = 0 ----------
S_, E_, W_ = (lambda s: A([-.012, 1.425, s * .196])), (lambda s: A([-.012, 1.168, s * .318])), (lambda s: A([.028, .926, s * .392]))
HP, KN, AN = (lambda s: A([0, .930, s * .098])), (lambda s: A([.016, .500, s * .118])), (lambda s: A([-.012, .088, s * .128]))
sm = lambda a, b, k=.012: -su(-a, -b, k)  # a soft edge where two shapes are cut
def trunk(p):
    m = np.stack([p[..., 0], p[..., 1], np.abs(p[..., 2])], -1); d = su(ell(p, (.004, 1.30, 0), (.122, .205, .182)), ell(p, (.0, 1.05, 0), (.112, .20, .158)), .08); d = su(d, ell(m, (.052, 1.335, .082), (.072, .066, .088)), .04)
    d = su(d, cap(m, (-.016, 1.437, .05), (-.012, 1.412, .176), .056, .060), .05); return su(d, cap(p, (-.022, 1.42, 0), (-.012, 1.50, 0), .070, .062), .05)
def tee(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; drape = .0075 * np.sin(z * 40 + 5 * noise(p, 5) + y * 6) * ss(1.25, .92, y) + .007 * noise(p, 7) + .0035 * noise(p, 19) + .004 * np.sin((y + z * .6) * 46 + 5 * noise(p, 6)) * ss(1.30, 1.10, y) * ss(.95, 1.1, y)
    box_ = (np.hypot((x - .004) / .142, z / .222) - 1) * .15; d = su(trunk(p) - .013, sm(box_, y - 1.33, .10), .09) + drape
    for s in (-1, 1):
        a, b = S_(s) + A([0, -.004, 0]), S_(s) + (E_(s) - S_(s)) * .80; L = np.linalg.norm(b - a); t = (p - a) @ ((b - a) / L); d = su(d, sm(cap(p, a, b, .068, .090) + .005 * noise(p, 14) + .0045 * np.sin(t * 58 + 6 * noise(p, 9)) * ss(.02, .12, t), t - L * .985), .05)
    d = sm(d, .842 - y); neck = cap(p, (-.020, 1.44, 0), (-.004, 1.64, 0), .0735); q = (p - A([-.012, 1.494, 0])) @ A([[np.cos(.24), np.sin(.24), 0], [-np.sin(.24), np.cos(.24), 0], [0, 0, 1]]); return su(sm(sm(d, q[..., 1] - .002, .006), -neck, .006), torus(q, (0, .002, 0), .0815, .0118, sq=(.96, 1.03)), .007)
def teec(p):
    y = p[:, 1]; wash = 1 + .34 * noise(p, 11) + .28 * noise(p, 28) + .22 * noise(p, 150) + .16 * noise(p * A([1, .25, 1]), 60); seam = np.maximum(ss(.0045, .002, np.abs(y - .872)), 0); return TEE * wash[:, None] * (1 - .35 * seam[:, None])
RIG, bones = {}, ['pelvis', 'chest', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']
def wt(p, segs, sharp=5.):
    """Skin weights: closeness to each bone, so joints bend smoothly."""
    d = np.stack([np.maximum(cap(p, a, b, 0), 1e-3) for _, a, b in segs], 1); w = (1 / d) ** sharp; w /= w.sum(1, keepdims=True); o = np.argsort(-w, 1)[:, :4]; W = np.take_along_axis(w, o, 1); W /= W.sum(1, keepdims=True); I = A([bones.index(n) for n, _, _ in segs])[o]
    if I.shape[1] < 4: I, W = np.pad(I, ((0, 0), (0, 4 - I.shape[1]))), np.pad(W, ((0, 0), (0, 4 - W.shape[1])))
    return I, W
def part(name, sdf, lo, hi, vox, colour, segs, sharp=5.):
    dense(name, sdf, lo, hi, vox, colour); d = dict(np.load(f'{WORK}/{name}.npz')); d['n'] = np.stack([sdf(d['v'].astype(float) + 1.5e-3 * np.eye(3)[i]) - sdf(d['v'].astype(float) - 1.5e-3 * np.eye(3)[i]) for i in range(3)], -1); d['n'] /= np.linalg.norm(d['n'], axis=1, keepdims=True) + 1e-9
    occ = np.clip(.5 + sdf(d['v'] + d['n'] * .04) / .04 * .5, .4, 1); d['c'] = (d['c'] * occ[:, None]).astype('f4'); d['i'], d['w'] = wt(d['v'].astype(float), segs, sharp); np.savez(f'{WORK}/{name}.npz', **d)
side = lambda s: 'R' if s > 0 else 'L'
AR = lambda s: [('arm' + side(s), S_(s), E_(s)), ('fore' + side(s), E_(s), W_(s)), ('hand' + side(s), W_(s), W_(s) + (W_(s) - E_(s)) * .3)]
LG = lambda s: [('leg' + side(s), HP(s), KN(s)), ('shin' + side(s), KN(s), AN(s)), ('foot' + side(s), AN(s), AN(s) + A([.14, -.05, 0]))]
part('tee', tee, (-.2, .80, -.40), (.2, 1.56, .40), .0076, teec, [('pelvis', A([0, .90, 0]), A([0, 1.04, 0])), ('chest', A([0, 1.16, 0]), A([0, 1.46, 0])), ('chest', A([0, 1.40, -.12]), A([0, 1.40, .12])), AR(-1)[0], AR(1)[0]], 4.)
for s in (-1, 1):
    f = (W_(s) - E_(s)) / np.linalg.norm(W_(s) - E_(s)); lat = np.cross(f, A([1., 0, 0])); lat /= np.linalg.norm(lat); fw = np.cross(lat, f)
    def arm(p, s=s, f=f, lat=lat, fw=fw):
        d = su(cap(p, S_(s), E_(s), .058, .046), ell((p - (S_(s) + (E_(s) - S_(s)) * .52)) @ np.stack([(E_(s) - S_(s)) / np.linalg.norm(E_(s) - S_(s)), lat, fw], 1), (0, 0, .012), (.085, .044, .046)), .02); d = su(d, cap(p, E_(s), W_(s), .045, .0285), .022); d = su(d, ell((p - (E_(s) + f * .075)) @ np.stack([f, lat, fw], 1), (0, .004, 0), (.082, .046, .043)), .02)
        w = W_(s); d = su(d, ell((p - w - f * .045) @ np.stack([f, lat, fw], 1), (0, 0, 0), (.048, .020, .040)), .012)
        for k in range(4):
            o = w + f * .082 + fw * (.029 - .0195 * k); q1 = o + f * .030 - lat * s * -.004; d = su(d, su(cap(p, o, q1, .0100, .0092), cap(p, q1, q1 + f * .010 + lat * -s * .027, .0092, .0080), .004), .005)
        return su(d, su(cap(p, w + f * .018 + fw * .026, w + f * .052 + fw * .052 + lat * -s * .008, .0135, .0110), cap(p, w + f * .052 + fw * .052 + lat * -s * .008, w + f * .080 + fw * .046 + lat * -s * .022, .0105, .0090), .004), .010)
    def armc(p, s=s, f=f, lat=lat, fw=fw):
        c = SKIN * 1.08 * (1 + .10 * noise(p, 40) + .08 * noise(p, 160))[:, None]
        if s < 0:  # watch
            t = (p - W_(s)) @ f; band = ss(.013, .010, np.abs(t + .020)); c = c * (1 - band[:, None]) + hexc('#b9bcc2') * band[:, None]
        return c
    lo = np.min([S_(s), W_(s) + f * .15], 0) - .08; hi = np.max([S_(s), W_(s) + f * .15], 0) + .08; part('arm' + side(s), arm, lo, hi, .0062, armc, AR(s), 6.)
    def glove(p, s=s, f=f, lat=lat, fw=fw):
        w = W_(s); q = (p - w) @ np.stack([f, lat * -s, fw], 1); d = su(ell(q, (.045, 0, 0), (.066, .034, .054)), cap(q, (-.035, 0, 0), (.0, 0, 0), .038, .040), .02)
        for k in range(4): d = np.minimum(d, su(cap(q, (.075, -.012, .034 - .023 * k), (.115, -.004, .034 - .023 * k), .0145), cap(q, (.115, -.004, .034 - .023 * k), (.112, .030, .030 - .021 * k), .0135), .004))
        return su(d, cap(q, (.02, 0, .045), (.075, .020, .060), .017), .010)
    part('mitt' + side(s), glove, W_(s) - .16, W_(s) + .17, .0085, lambda p: BLACK * (1 + .5 * noise(p, 60))[:, None], [AR(s)[2]])
def pants(p):
    d = su(ell(p, (-.006, .925, 0), (.118, .105, .158)), ell(p, (-.045, .895, 0), (.095, .09, .150)), .04)
    for s in (-1, 1): d = su(d, su(cap(p, HP(s), KN(s), .098, .074), cap(p, KN(s), AN(s) + A([0, .02, 0]), .074, .060), .04), .035)
    y = p[..., 1]; d = d + .006 * np.sin(y * 74 + 7 * noise(p, 7)) * ss(.28, .10, y) + .006 * np.sin(y * 55 + 6 * noise(p, 8)) * ss(.11, .02, np.abs(y - .50)) + .008 * noise(p, 11); return sm(sm(d, .098 - y), y - .985)
part('pants', pants, (-.18, .08, -.24), (.17, 1.05, .24), .0100, lambda p: PANT * (1 + .3 * noise(p, 30) + .25 * noise(p, 130))[:, None], [('pelvis', A([0, .97, -.03]), A([0, .97, .03])), *LG(-1)[:2], *LG(1)[:2]], 5.)
for s in (-1, 1):
    def shoe(p, s=s):
        q = p - A([-.012, 0, s * .128]); d = su(cap(q, (-.045, .055, 0), (.095, .045, s * .006), .044, .038), cap(q, (-.035, .07, 0), (0, .115, 0), .048, .050), .035); d = su(d, ell(q, (.125, .042, s * .008), (.055, .036, .044)), .02); d = np.maximum(d, .012 - q[..., 1]); return np.minimum(d, box(q, (.040, .016, s * .003), (.135, .016, .047), .015))
    part('shoe' + side(s), shoe, (-.13, -.01, s * .128 - .08), (.21, .19, s * .128 + .08), .0072, lambda p: np.where((p[:, 1] < .031)[:, None], hexc('#f4f3ef'), hexc('#dcdcda') * (1 + .15 * noise(p, 60))[:, None]), [LG(s)[2]])

# ---------- snow clothes: hoodie under an open denim jacket, scarf, loose trousers, boots ----------
def mixed(name, sdf, lo, hi, vox, segs, sharp=5.):
    """Like part(), for things made of several materials: the nearest one owns the surface."""
    def colour(v):
        P = sdf(v); own = np.argmin([d for d, _ in P], 0); C = np.zeros_like(v)
        for k, (_, c) in enumerate(P):
            m = own == k
            if m.any(): C[m] = c(v[m]) if callable(c) else c
        return C
    part(name, lambda p: np.min([d for d, _ in sdf(p)], 0), lo, hi, vox, colour, segs, sharp)
def core(p):
    d = su(ell(p, (.012, .33, 0), (.118, .2, .176)), ell(p, (.0, .1, 0), (.112, .19, .15)), .07); d = su(d, ell(p, (-.004, -.02, 0), (.116, .16, .158)), .06)
    d = su(d, cap(p, (-.005, .455, -.145), (-.005, .455, .145), .066), .06)
    return su(d, cap(p, (0, .47, 0), (.02, .6, 0), .07, .062), .05)
def torso(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; c = core(p)
    folds = .0045 * np.sin(y * 62 + 6 * noise(p, 9) + z * 9) * ss(.32, .05, y) + .006 * noise(p, 16) + .0016 * noise(p, 70)
    hoodie = np.maximum(c - .004 + folds * .5, -.10 - y); hoodie = np.maximum(hoodie, y - .6)
    hoodie = su(hoodie, np.maximum(torus(p, (-.0, -.075, 0), .13, .016, sq=(.86, 1.12)), -hoodie - .03), .01); hoodie = np.maximum(hoodie, -.062 - y)
    hood = cut(ell(p, (-.075, .53, 0), (.085, .072, .135)), ell(p, (-.03, .585, 0), (.085, .07, .1)), .012)
    strings = np.min([cap(p, (.115, .46, s * .032), (.147, .29, s * .03), .0042) for s in (-1, 1)], 0)
    shell = np.maximum(c - .024 + folds, -(c - .006)); gap = .052 + .05 * ss(.1, -.02, y) + .03 * ss(.4, .52, y)
    shell = cut(shell, np.maximum(np.abs(z + .008) - gap, .01 - x), .008); shell = np.maximum(shell, -.070 - y); shell = np.maximum(shell, y - .55)
    band = np.maximum(np.maximum(c - .03, -(c - .012)), np.abs(y + .045) - .024); band = cut(band, np.maximum(np.abs(z + .008) - gap - .004, .01 - x))
    col = np.minimum(*[cap(p, (.105, .455, s * .083), (-.02, .555, s * .112), .02, .024) for s in (-1, 1)]); col = np.maximum(su(col, cap(p, (-.075, .565, -.07), (-.075, .565, .07), .023), .05), -(np.linalg.norm(p[..., [0, 2]] - A([.0, 0]), axis=-1) - .085))
    plac = np.min([np.maximum(np.abs(z + .008 - s * (gap + .014)) - .013, np.abs(c - .026) - .005) for s in (-1, 1)], 0); plac = np.maximum(plac, np.maximum(np.maximum(-.065 - y, y - .47), .02 - x))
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
UP = A([-.012, .950, 0])
def coat(p):
    P = torso(p - UP); P = [(d, (lambda q, c=c: c(q - UP)) if callable(c) else c) for d, c in P]; shell, denim = P[-1]
    for s in (-1, 1):
        L = np.linalg.norm(E_(s) - S_(s)); f = (W_(s) - E_(s)) / np.linalg.norm(W_(s) - E_(s)); t = (p - E_(s)) @ f; reach_ = np.linalg.norm(W_(s) - E_(s))
        d = su(cap(p, S_(s), E_(s), .076, .062), cap(p, E_(s), W_(s), .062, .050), .03) + .006 * np.sin(t * 90 + 5 * noise(p, 14)) * ss(.13, .0, np.abs(t)) + .006 * noise(p, 20)
        shell = su(shell, sm(d, t - reach_ + .004), .035); shell = np.minimum(shell, np.maximum(cap(p, E_(s), W_(s), .066, .055), np.abs(t - reach_ + .020) - .020))
    return P[:-1] + [(shell, denim)]
SP = [('pelvis', A([0, .97, -.03]), A([0, .97, .03]))]
mixed('coat', coat, (-.22, .84, -.50), (.21, 1.60, .50), .0098, [('pelvis', A([0, .90, 0]), A([0, 1.02, 0])), ('chest', A([0, 1.14, 0]), A([0, 1.50, 0])), ('chest', A([0, 1.40, -.12]), A([0, 1.40, .12])), *AR(-1)[:2], *AR(1)[:2]], 4.)
def baggy(p):
    d = su(ell(p, (-.006, .925, 0), (.120, .110, .154)), ell(p, (-.045, .895, 0), (.100, .10, .148)), .04); y = p[..., 1]
    for s in (-1, 1): d = su(d, su(cap(p, HP(s), KN(s), .108, .092), cap(p, KN(s), AN(s) + A([0, .10, 0]), .092, .088), .05), .035); d = su(d, box(p, (.01, .66, s * .208), (.055, .06, .020), .012), .012)
    d = d + .008 * np.sin(y * 66 + 7 * noise(p, 8)) * ss(.38, .20, y) + .006 * np.sin(y * 50 + 6 * noise(p, 9)) * ss(.13, .03, np.abs(y - .50)) + .008 * noise(p, 12); d = d + .040 * ss(.86, .95, y); return sm(sm(d, .150 - y), y - .985)
part('snow', baggy, (-.20, .13, -.27), (.19, 1.05, .27), .0115, lambda p: SNOW * (1 + .1 * noise(p, 9) + .22 * noise(p, 160))[:, None], SP + [*LG(-1)[:2], *LG(1)[:2]], 5.)
for s in (-1, 1):
    def boot(p, s=s):
        q = p - A([-.012, 0, s * .128]); b = su(cap(q, (-.05, .062, 0), (.105, .050, 0), .056, .050), cap(q, (-.045, .08, 0), (-.012, .235, 0), .062, .066), .04); b = np.maximum(b, .012 - q[..., 1]); sole = box(q, (.028, .016, 0), (.130, .016, .058), .014)
        lace = np.min([np.maximum(np.abs(b - .006) - .006, np.abs((q[..., 0] - x_) * k + (q[..., 1] - y_) * m) - .011) for x_, y_, k, m in ((.085, .075, .8, .6), (.02, .150, .55, .84))], 0)
        return [(sole, hexc('#d9d4c8')), (b, lambda v: hexc('#2a2c31') * (1 + noise(v, 40))[:, None]), (lace, hexc('#565a63'))]
    mixed('boot' + side(s), boot, (-.14, -.01, s * .128 - .09), (.18, .32, s * .128 + .09), .0085, [LG(s)[1], LG(s)[2]], 3.)
