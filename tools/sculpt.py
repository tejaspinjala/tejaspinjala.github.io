"""Distance-field helpers shared by me.py and me_pack.py."""
import numpy as np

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
