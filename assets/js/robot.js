import * as THREE from 'three';
import { clamp } from './run.js';

// A robot that folds into a tank. Joints, poses and timing come from the game it was made for (tools/pack_robot.py).
const ease = (x) => { if (x <= 0) return 0; if (x >= 1) return 1; const s = 1.2, u = x - 1; return 1 + (s + 1) * u ** 3 + s * u * u; }; // overshoots, then settles

export async function createRobot(canvas, { still, onmode }) {
  const file = await fetch('assets/world/robot.dat'), raw = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(raw).getUint32(0, true), { meshes, parts, time } = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1, 400), spin = new THREE.Group(); scene.add(spin);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true;

  // a dark studio with strip lights: metal is only as good as what it reflects
  const room = new THREE.Scene(), strip = (w, h, x, y, z, c, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  room.background = new THREE.Color('#0a0f1e'); strip(5, 12, 11, 4, -5, '#ffd9a8', 9); strip(3, 14, -12, 3, -3, '#9ec1ff', 8); strip(14, 4, 0, 13, 0, '#ffffff', 6); strip(9, 2, -4, 1, -13, '#ffffff', 4); strip(10, 5, 3, 2, 13, '#ffb36b', 5); strip(30, 30, 0, -9, 0, '#2a3350', 1);
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(room, 0.02).texture;
  const key = new THREE.DirectionalLight('#ffe2bd', 3.2); key.position.set(16, 34, -26); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -20, right: 20, top: 28, bottom: -8, far: 90 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.05; scene.add(key);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.55 })); floor.receiveShadow = true; scene.add(floor);

  const load = (src, srgb) => new THREE.TextureLoader().loadAsync(src).then((t) => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const mats = Object.fromEntries(await Promise.all(['upper', 'lower', 'vehicle'].map(async (a) => {
    const [map, normalMap, orm] = await Promise.all([load(`assets/world/robot-${a}.webp`, true), load(`assets/world/robot-${a}-n.webp`), load(`assets/world/robot-${a}-m.webp`)]);
    return [a, new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, emissive: '#ff5a1c', emissiveMap: orm, emissiveIntensity: 0, envMapIntensity: 1.25 })];
  })));
  // the mask lives in the red channel, so read it as a number rather than a colour
  for (const m of Object.values(mats)) m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * texture2D( emissiveMap, vEmissiveMapUv ).r * 5.;'); };

  const geo = {};
  for (const [k, { verts, count, at, lo, size, ulo, us }] of Object.entries(meshes)) {
    let o = 4 + n + at; const g = geo[k] = new THREE.BufferGeometry(), uv = new Float32Array(verts * 2);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Uint16Array(raw, o, verts * 4), 4), 3, 0, true)); o += verts * 8;
    // the mesh is stored squashed into a unit box; undo that for the normals too
    const nr = new Int8Array(raw, o, verts * 4), nn = new Float32Array(verts * 3); for (let i = 0; i < verts; i++) for (let c = 0; c < 3; c++) nn[i * 3 + c] = nr[i * 4 + c] / 127 * size[c]; g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); o += verts * 4;
    const u = new Uint16Array(raw, o, verts * 2); for (let i = 0; i < uv.length; i++) uv[i] = ulo[i % 2] + u[i] / 65535 * us[i % 2]; g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); o += verts * 4;
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, o, count), 1)); g.userData = { lo, size };
  }
  const read = ([x, y, z, ...r]) => ({ p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1)) });
  const joints = Object.fromEntries(Object.entries(parts).map(([k, s]) => {
    const j = new THREE.Group(), g = geo[s.mesh], m = new THREE.Mesh(g, mats[s.atlas]), { lo, size } = g.userData; m.position.set(s.off[0] + lo[0], s.off[1] + lo[1], s.off[2] + lo[2]); m.scale.set(...size); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; j.add(m);
    const a = read(s.robot), b = read(s.tank), turn = a.q.clone().invert().multiply(b.q); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    const angle = 2 * Math.acos(clamp(turn.w, -1, 1)), sin = Math.sin(angle / 2); return [k, { j, a, b, angle, axis: sin > 1e-5 ? new THREE.Vector3(turn.x, turn.y, turn.z).divideScalar(sin) : new THREE.Vector3(1, 0, 0), go: s.go, back: s.back }];
  }));
  for (const [k, s] of Object.entries(parts)) (s.parent ? joints[s.parent].j : spin).add(joints[k].j);

  let tank = false, since = time, yaw = 0.55, vel = 0, drag = null, raf = 0, last = 0, seen = false, w = 0, h = 0, mix = 0; const q = new THREE.Quaternion();
  const pose = () => { for (const { j, a, b, angle, axis, go, back } of Object.values(joints)) { const [t0, t1] = tank ? go : back, e = ease((since - t0) / Math.max(t1 - t0, 1e-3)), k = tank ? e : 1 - e; j.position.lerpVectors(a.p, b.p, k); j.quaternion.copy(a.q).multiply(q.setFromAxisAngle(axis, angle * k)); } };
  const draw = (dt) => {
    if (since < time) { since = Math.min(time, since + dt); pose(); }
    if (!drag) { yaw += (vel + (still() ? 0 : 0.28)) * dt; vel *= Math.exp(-dt * 2.5); }
    const u = clamp(since / time), s = u * u * (3 - 2 * u); mix = tank ? s : 1 - s; spin.rotation.y = yaw;
    const wide = Math.max(1, 0.98 / (w / h)), far = (60 - mix * 6) * wide; cam.position.set(0, 13 + mix * 5, -far); cam.lookAt(0, 12.6 - mix * 7.4, 0); renderer.render(scene, cam);
  };
  const loop = (now) => { raf = 0; const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now; draw(dt); if (seen && (!still() || since < time || drag || Math.abs(vel) > 0.01)) raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const size = () => { w = canvas.clientWidth; h = canvas.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(0); };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, t: e.timeStamp }; vel = 0; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; const dx = (e.clientX - drag.x) * 0.009; yaw += dx; vel = dx / Math.max(0.008, (e.timeStamp - drag.t) / 1000) * 0.6; drag = { x: e.clientX, t: e.timeStamp }; });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; wake(); });
  canvas.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); vel = e.key === 'ArrowLeft' ? -2 : 2; wake(); } });
  // Hand things to the graphics card a piece at a time, so scrolling never stutters while it arrives.
  const breathe = () => new Promise((r) => setTimeout(r, 30)); pose();
  for (const m of Object.values(mats)) for (const t of [m.map, m.normalMap, m.roughnessMap]) { renderer.initTexture(t); await breathe(); }
  await renderer.compileAsync(scene, cam);
  const all = []; spin.traverse((m) => { if (m.isMesh) { m.visible = false; all.push(m); } });
  canvas.width = canvas.height = 2; for (let i = 0; i < all.length; i += 6) { all.slice(i, i + 6).forEach((m) => { m.visible = true; }); renderer.render(scene, cam); await breathe(); }
  new ResizeObserver(size).observe(canvas); size();
  return {
    seen(v) { seen = v; wake(); }, wake,
    // flipping halfway starts the other way from where it is
    shift() { tank = !tank; since = time - clamp(since, 0, time); onmode(tank); wake(); },
  };
}
