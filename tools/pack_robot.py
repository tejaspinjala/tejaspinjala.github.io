"""Packs the robot-to-tank model for the web: geometry, joints and timing in assets/world/robot.dat, textures as webp.
Run: python3 tools/pack_robot.py <folder holding model/export and model/poses.json>"""
import gzip, json, os, struct, sys
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'world')
raw = open(f'{SRC}/model/export/robot.glb', 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; g = json.loads(raw[20:20 + n]); body = raw[20 + n + 8:]
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5123: '<u2', 5125: '<u4'}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    return np.frombuffer(body, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
rig = json.load(open(f'{SRC}/model/poses.json')); meshes, blob = {}, b''
for node in g['nodes']:
    p = g['meshes'][node['mesh']]['primitives'][0]; P, N, U, I = acc(p['attributes']['POSITION']), acc(p['attributes']['NORMAL']), acc(p['attributes']['TEXCOORD_0']), acc(p['indices']).reshape(-1); assert len(P) < 65536
    lo, size = P.min(0), np.ptp(P, 0); ulo, us = U.min(0), np.ptp(U, 0)
    meshes[node['name']] = dict(verts=len(P), count=len(I), at=len(blob), lo=lo.round(5).tolist(), size=size.round(5).tolist(), ulo=ulo.round(6).tolist(), us=us.round(6).tolist())
    q = np.round((P - lo) / size * 65535).astype('<u2'); blob += np.c_[q, np.zeros(len(q), '<u2')].tobytes() + np.c_[np.round(N * 127), np.zeros(len(N))].astype('i1').tobytes() + np.round((U - ulo) / us * 65535).astype('<u2').tobytes() + np.r_[I, [0] * (len(I) % 2)].astype('<u2').tobytes()
parts = {k: dict(parent=s['parent'], off=[round(c - p, 5) for c, p in zip(s['center'], s['pivot'])], atlas=s['atlas'], mesh=k if k in meshes else ('WheelL' if k.startswith('Wheel') else 'SprocketL'), robot=rig['poses']['Robot'][k], tank=rig['poses']['Vehicle'][k],
              go=[rig['timeline']['ToVehicle'].get(k, {}).get(t, d) for t, d in (('t0', 0), ('t1', 2.6))], back=[rig['timeline']['ToRobot'].get(k, {}).get(t, d) for t, d in (('t0', 0), ('t1', 2.6))]) for k, s in rig['segments'].items()}
head = json.dumps(dict(meshes=meshes, parts=parts, time=rig['timeline']['Duration'])).encode(); head += b' ' * (-(len(head) + 4) % 8)
open(f'{OUT}/robot.dat', 'wb').write(gzip.compress(struct.pack('<I', len(head)) + head + blob, 9, mtime=0))
for a in ('upper', 'lower', 'vehicle'):
    im = lambda k: Image.open(f'{SRC}/model/export/textures/{a}_{k}.png')
    im('Color').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/robot-{a}.webp', quality=80); im('Normal').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/robot-{a}-n.webp', quality=86)
    Image.merge('RGB', [im(k).convert('L').resize((1024, 1024), Image.LANCZOS) for k in ('EmissiveMask', 'Roughness', 'Metalness')]).save(f'{OUT}/robot-{a}-m.webp', quality=80)
print(len(parts), 'parts', sum(m['count'] for m in meshes.values()) // 3, 'triangles in', len(meshes), 'meshes')
