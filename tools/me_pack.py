"""Paints the head texture and packs the character: assets/world/me-head.dat, me-body.dat, me-snow.dat, me-skin.webp, me-normal.webp.
Run after me.py and me_bake.py: python3 tools/me_pack.py <work folder>"""
import gzip, json, os, re, struct, sys
import numpy as np
from PIL import Image
from scipy import ndimage
from sculpt import *
HERE = os.path.dirname(os.path.abspath(__file__)); W = sys.argv[1]; OUT = f'{HERE}/../assets/world'; src = open(f'{HERE}/me.py').read()
exec(src[src.index('WORK ='):src.index("dense('head'")].replace("os.makedirs(WORK, exist_ok=True);", ''))  # face() and skin(), without rebuilding anything
low = np.load(f'{W}/head_low.npz'); V, T = low['v'].astype(float), low['t']; R = 1024
# wrapped like a label round a bottle: most of the picture goes to the face, and the one seam is at the back
turn = np.arctan2(V[:, 2], V[:, 0] + .012) / np.pi; UV = np.c_[.5 + .5 * (1.5 * turn - .5 * turn ** 3), (V[:, 1] + .245) / .375]
for t in T:
    if np.ptp(UV[t][:, 0]) > .5: UV[t[UV[t][:, 0] < .5], 0] += 1
P = np.full((R, R, 3), np.nan)
# where the ear folds over itself, the side you can see is painted last
fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); mid = V[T].mean(1); order = np.argsort(((fn * mid * [1, 0, 1]).sum(1)) > 0, kind='stable')
for t in T[order]:
    a, b, c = UV[t] * R - .5; x0, y0 = np.floor(np.min([a, b, c], 0)).astype(int); x1, y1 = np.ceil(np.max([a, b, c], 0)).astype(int); X, Y_ = np.meshgrid(np.arange(x0, x1 + 1), np.arange(max(0, y0), min(R, y1 + 1)))
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-9: continue
    u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y_ - c[1])) / den; v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y_ - c[1])) / den; w = 1 - u - v; m = (u > -.02) & (v > -.02) & (w > -.02)
    P[Y_[m], X[m] % R] = u[m][:, None] * V[t[0]] + v[m][:, None] * V[t[1]] + w[m][:, None] * V[t[2]]
ok = ~np.isnan(P[..., 0]); q = P[ok]
def grad(p, e): g = np.stack([face(p + e * np.eye(3)[i]) - face(p - e * np.eye(3)[i]) for i in range(3)], -1); return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)
for _ in range(2): q = q - np.clip(face(q), -.003, .003)[:, None] * grad(q, 6e-4)          # from the light mesh onto the true surface
N = grad(q, 5e-4); pore = lambda p: .00010 * noise(p, 900) + .00012 * noise(p, 380); e = 4e-4; N = N - np.stack([pore(q + e * np.eye(3)[i]) - pore(q - e * np.eye(3)[i]) for i in range(3)], -1) / (2 * e) * .9; N /= np.linalg.norm(N, axis=1, keepdims=True)
occ = np.clip(.42 + face(q + N * .012) / .012 * .58, .3, 1) * np.clip(.7 + face(q + N * .035) / .035 * .3, .6, 1); C = np.clip(skin(q) * occ[:, None], 0, 1) ** (1 / 2.2)
def tex(vals, name, quality):
    im = np.zeros((R, R, 3)); im[ok] = vals; i = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True); Image.fromarray((np.clip(im[tuple(i)], 0, 1)[::-1] * 255).astype('u1')).save(f'{OUT}/{name}.webp', quality=quality)
tex(C, 'me-skin', 88); tex(N * .5 + .5, 'me-normal', 90)

head, blob = {}, b''
def save(name):
    global head, blob
    meta = json.dumps(dict(parts=head, bones=bones, joints={k: np.round(v, 5).tolist() for k, v in J.items()}, eyes=[.012, 1.674, 0])).encode(); meta += b' ' * (-(len(meta) + 4) % 8)
    open(f'{OUT}/{name}.dat', 'wb').write(gzip.compress(struct.pack('<I', len(meta)) + meta + blob, 9, mtime=0)); print(name, 'KB', os.path.getsize(f'{OUT}/{name}.dat') // 1024, 'tris', sum(h['count'] for h in head.values()) // 3); head, blob = {}, b''
def put(name, v, n, t, c=None, uv=None, i=None, w=None):
    global blob
    assert len(v) < 65536, name; lo, size = v.min(0), np.ptp(v, 0); rows = [np.c_[np.round((v - lo) / size * 65535), np.zeros(len(v))].astype('<u2'), np.c_[np.round(n * 127), np.zeros(len(n))].astype('i1')]
    if c is not None: rows.append(np.c_[np.round(np.clip(c, 0, 1) ** (1 / 2.2) * 255), np.full(len(c), 255)].astype('u1'))
    if uv is not None: rows.append(np.round(np.clip(uv / 2, 0, 1) * 65535).astype('<u2'))
    if i is not None: ww = np.round(w * 255).astype(int); ww[:, 0] += 255 - ww.sum(1); rows += [i.astype('u1'), ww.astype('u1')]
    head[name] = dict(verts=len(v), count=int(t.size), at=len(blob), lo=lo.round(5).tolist(), size=size.round(5).tolist(), has=[k for k, x in (('c', c), ('uv', uv), ('skin', i)) if x is not None]); blob += b''.join(r.tobytes() for r in rows) + np.r_[t.reshape(-1), [0] * (t.size % 2)].astype('<u2').tobytes()
def smooth(v, t):
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); key, inv = np.unique(np.round(v, 6), axis=0, return_inverse=True); inv = inv.reshape(-1); n = np.zeros((len(key), 3)); [np.add.at(n, inv[t[:, k]], f) for k in range(3)]; n = n[inv]; return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
def weld(*cols):  # Blender hands back one vertex per corner
    k, first, inv = np.unique(np.round(np.concatenate(cols, 1), 5), axis=0, return_index=True, return_inverse=True); return first, inv.reshape(-1)
f, inv = weld(V, UV); put('head', V[f], smooth(V, T)[f], inv[T], uv=np.c_[UV[f][:, 0], 1 - UV[f][:, 1]])
cap_ = np.load(f'{W}/cap_low.npz'); v = cap_['v'].astype(float); f, inv = weld(v); put('cap', v[f], smooth(v, cap_['t'])[f], inv[cap_['t']], c=np.repeat(HAIR[None], len(f), 0))
for k in ('hair', 'glasses'): d = np.load(f'{W}/{k}.npz'); v = d['v'].astype(float); put(k, v, smooth(v, d['t']), d['t'], c=d['c'])
J = {}; body = src[src.index('S_, E_, W_ ='):src.index('def trunk')]; exec(body)
for s, n in ((-1, 'L'), (1, 'R')): J.update({'arm' + n: S_(s), 'fore' + n: E_(s), 'hand' + n: W_(s), 'leg' + n: HP(s), 'shin' + n: KN(s), 'foot' + n: AN(s)})
J.update(pelvis=A([0, .96, 0]), chest=A([0, 1.13, 0]), head=A([-.012, 1.50, 0]))
bones = ['pelvis', 'chest', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']
save('me-head')
for name, parts in (('me-body', ('tee', 'armL', 'armR', 'pants', 'shoeL', 'shoeR')), ('me-snow', ('coat', 'snow', 'bootL', 'bootR', 'mittL', 'mittR'))):
    for k in parts: d = np.load(f'{W}/{k}.npz'); put(k, d['v'].astype(float), d['n'], d['t'], c=d['c'], i=d['i'], w=d['w'])
    save(name)
