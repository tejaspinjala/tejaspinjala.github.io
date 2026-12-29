import * as THREE from 'three';

// Me: sculpted from a photo's measurements (tools/me.py), slimmed in Blender, posed here.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0);
const cache = {};
const unpack = async (name) => {
  const raw = await fetch(`assets/world/${name}.dat`).then((r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = new DataView(raw).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), geo = {};
  for (const [k, { verts, count, at, lo, size, has }] of Object.entries(meta.parts)) {
    let o = 4 + n + at; const g = geo[k] = new THREE.BufferGeometry(), take = (T, w) => { const a = new T(raw, o, verts * w); o += a.byteLength; return a; };
    const q = take(Uint16Array, 4), p = new Float32Array(verts * 3); for (let i = 0; i < verts; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = lo[c] + q[i * 4 + c] / 65535 * size[c]; g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(Int8Array, 4), 4), 3, 0, true));
    if (has.includes('c')) { const c = take(Uint8Array, 4), l = new Uint16Array(verts * 4); for (let i = 0; i < c.length; i++) l[i] = (c[i] / 255) ** (i % 4 === 3 ? 1 : 2.2) * 65535; g.setAttribute('color', new THREE.BufferAttribute(l, 4, true)); }
    if (has.includes('uv')) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(take(Uint16Array, 2), (v) => v / 65535 * 2), 2));
    if (has.includes('skin')) { g.setAttribute('skinIndex', new THREE.BufferAttribute(take(Uint8Array, 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(take(Uint8Array, 4), 4, true)); }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, o, count), 1));
  }
  return { geo, meta };
};
async function paints() {
  const load = (src, srgb) => new THREE.TextureLoader().loadAsync(src).then((t) => { t.wrapS = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const [map, normalMap] = await Promise.all([load('assets/world/me-skin.webp', true), load('assets/world/me-normal.webp')]);
  const skin = new THREE.MeshPhysicalMaterial({ map, normalMap, normalMapType: THREE.ObjectSpaceNormalMap, roughness: 0.56, sheen: 0.25, sheenRoughness: 0.5, sheenColor: '#c8795a' });
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), bare = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 }), hair = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, specularIntensity: 0.3, side: THREE.DoubleSide }), shades = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  return { head: skin, cap: hair, hair, glasses: shades, armL: bare, armR: bare, cloth };
}
const get = async (name) => { const [f, mats] = await Promise.all([cache[name] ??= unpack(name), cache.mats ??= paints()]); return { ...f, mats }; };

// Just the head, for the snowboarder.
export async function makeHead() {
  const { geo, mats } = await get('me-head'), g = new THREE.Group();
  for (const k of ['head', 'cap', 'hair', 'glasses']) { const m = new THREE.Mesh(geo[k], mats[k]); m.castShadow = true; m.receiveShadow = k === 'head'; m.frustumCulled = false; g.add(m); }
  return g;
}

export async function makeMe({ kit = false } = {}) {
  const { geo, meta, mats } = await get('me-body'), J = Object.fromEntries(Object.entries(meta.joints).map(([k, v]) => [k, V(...v)])), root = new THREE.Group(), B = {};
  const parent = { chest: 'pelvis', head: 'chest', armL: 'chest', armR: 'chest', legL: 'pelvis', legR: 'pelvis', foreL: 'armL', foreR: 'armR', handL: 'foreL', handR: 'foreR', shinL: 'legL', shinR: 'legR', footL: 'shinL', footR: 'shinR' };
  for (const k of [...meta.bones, 'head']) { B[k] = new THREE.Bone(); B[k].name = k; }
  for (const [k, b] of Object.entries(B)) { const p = parent[k]; b.position.copy(J[k]); if (p) { b.position.sub(J[p]); B[p].add(b); } else root.add(b); }
  root.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(meta.bones.map((k) => B[k]));
  for (const k of ['tee', 'armL', 'armR', 'pants', 'shoeL', 'shoeR', ...(kit ? ['padL', 'padR', 'gloveL', 'gloveR'] : [])]) { const m = new THREE.SkinnedMesh(geo[k], mats[k] ?? mats.cloth); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m); m.bind(skeleton, new THREE.Matrix4()); }
  const face = await makeHead(); face.position.set(...meta.eyes).sub(J.head); face.scale.setScalar(1.06); B.head.add(face);

  const len = (a, b) => J[a].distanceTo(J[b]), rest = (a, b) => J[b].clone().sub(J[a]).normalize(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), M = new THREE.Matrix4();
  const world = (b) => { b.updateWorldMatrix(true, false); return b.getWorldPosition(V()); };
  // Point a bone so its rest direction runs along dir, keeping "front" as close to hint as it can.
  function aim(bone, restDir, dir, hint) {
    const basis = (d, f) => { const y = d.clone().normalize(), x = f.clone().addScaledVector(y, -f.dot(y)).normalize(), z = V().crossVectors(x, y); return new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(x, y, z)); };
    q.copy(basis(dir, hint)).multiply(basis(restDir, V(1, 0, 0)).invert()); bone.parent.getWorldQuaternion(pq); bone.quaternion.copy(pq.invert().multiply(q)); bone.updateMatrixWorld(true);
  }
  // Two-bone reach: put the end at target, with the middle joint bending toward pole.
  function reach(a, b, c, target, pole, hint) {
    const s = world(B[a]), l1 = len(a, b), l2 = len(b, c), to = target.clone().sub(s), d = Math.min(to.length(), (l1 + l2) * 0.999), dir = to.normalize(), bend = pole.clone().sub(s); bend.addScaledVector(dir, -bend.dot(dir)).normalize();
    const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), mid = s.clone().addScaledVector(dir, l1 * cos).addScaledVector(bend, l1 * Math.sqrt(Math.max(0, 1 - cos * cos))), end = s.clone().addScaledVector(dir, d);
    aim(B[a], rest(a, b), mid.clone().sub(s), hint); aim(B[b], rest(b, c), end.clone().sub(mid), hint);
  }
  return { root, B, J, reach, aim, world,
    // pose({ pelvis:[x,y,z, yaw, pitch, roll], chest:[yaw,pitch,roll], head:[...], handL/R, footL/R: {at, pole, ...} }) in the figure's own space
    pose(p) {
      const [x, y, z, yaw = 0, pitch = 0, roll = 0] = p.pelvis; B.pelvis.position.set(x, y, z); B.pelvis.rotation.set(roll, yaw, pitch, 'YZX'); B.chest.rotation.set(p.chest[2] ?? 0, p.chest[0] ?? 0, p.chest[1] ?? 0, 'YZX'); root.updateMatrixWorld(true);
      B.head.parent.getWorldQuaternion(pq); root.getWorldQuaternion(q); B.head.quaternion.copy(pq.invert()).multiply(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(p.head[2] ?? 0, p.head[0] ?? 0, p.head[1] ?? 0, 'YZX')));
      const w = (v) => root.localToWorld(V(...v)), turn = (v) => V(...v).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
      for (const s of ['L', 'R']) {
        const h = p[`hand${s}`], f = p[`foot${s}`]; if (h) { const to = w(h.at), pole = w(h.pole), front = turn(h.front ?? [1, 0, 0]); reach(`arm${s}`, `fore${s}`, `hand${s}`, to, pole, front); if (h.hold) { const f = world(B[`hand${s}`]).sub(world(B[`fore${s}`])).normalize(); reach(`arm${s}`, `fore${s}`, `hand${s}`, to.addScaledVector(f, -h.hold), pole, front); } // the palm, not the wrist, goes on the grip
          if (h.along) aim(B[`hand${s}`], rest(`fore${s}`, `hand${s}`), turn(h.along), turn(h.front ?? [1, 0, 0])); else B[`hand${s}`].quaternion.identity(); }
        if (f) { const toe = turn([Math.cos(f.yaw ?? 0), 0, -Math.sin(f.yaw ?? 0)]); reach(`leg${s}`, `shin${s}`, `foot${s}`, w(f.at), w(f.pole ?? [f.at[0] + 1.2 * Math.cos(f.yaw ?? 0), 0.7, f.at[2] - 1.2 * Math.sin(f.yaw ?? 0)]), toe); aim(B[`foot${s}`], DOWN, V(-Math.sin(f.heel ?? 0) * toe.x, -Math.cos(f.heel ?? 0), -Math.sin(f.heel ?? 0) * toe.z), toe); }
      }
    } };
}
