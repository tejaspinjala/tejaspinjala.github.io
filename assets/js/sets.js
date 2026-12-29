import * as THREE from 'three';
import { clamp, lerp, smooth } from './run.js';
import { makeMe } from './me.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), C = (c) => new THREE.Color(c), TAU = Math.PI * 2;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function paint(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } return t; }
// alpha 0 marks open sky for the light shafts, as on the mountain
const dome = (body) => { const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }', fragmentShader: `varying vec3 d; float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); } void main(){ vec3 r = normalize(d); ${body} }` })); m.frustumCulled = false; m.renderOrder = -1; return m; };
// Hold a list of keyframes and blend smoothly between them.
function track(keys) { return (t) => { let i = keys.findIndex((k) => k.t > t); if (i === 0) i = 1; if (i < 0) i = keys.length - 1; const a = keys[i - 1], b = keys[i], k = (b.ease ?? smooth)(clamp((t - a.t) / (b.t - a.t))), mix = (p, q) => (Array.isArray(p) ? p.map((v, j) => mix(v, q[j])) : lerp(p, q, k)); return Object.fromEntries(Object.keys(a).filter((n) => n !== 't' && n !== 'ease').map((n) => [n, mix(a[n], b[n])])); }; }
const quick = (x) => x * x, out = (x) => 1 - (1 - x) ** 2;

/* ---------- a ball, stitched ---------- */
export function makeBall() {
  const tex = paint(1024, 512, (x, w, h) => {
    x.fillStyle = '#8e1016'; x.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '40,0,4' : '205,50,48'},${rnd() * 0.10})`; const r = 1 + rnd() * 5; x.beginPath(); x.arc(rnd() * w, rnd() * h, r, 0, TAU); x.fill(); }
    x.fillStyle = '#6d0a10'; x.fillRect(0, h / 2 - 25, w, 50); x.strokeStyle = '#efe6d2'; x.lineWidth = 4;
    for (const o of [-19, -11, -4, 4, 11, 19]) for (let i = 0; i < w; i += 13) { x.beginPath(); x.moveTo(i, h / 2 + o - 2); x.lineTo(i + 7, h / 2 + o + 2); x.stroke(); }
  });
  const ball = mesh(new THREE.SphereGeometry(0.036, 48, 32), new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 })); ball.frustumCulled = false; return ball;
}

/* ---------- the ground at dusk. Pitch runs along x: I bat at 0, the bowler is at +x ---------- */
export async function cricket(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.02, 900), me = await makeMe({ kit: true }); me.root.rotation.y = -Math.PI / 2; scene.add(me.root);
  scene.add(dome(`float y = max(r.y,0.); vec3 c = mix(vec3(1.05,.50,.24),vec3(.50,.30,.42),smoothstep(0.,.16,y)); c = mix(c,vec3(.055,.10,.27),smoothstep(.10,.62,y)); float cl = vn(r.xz/(y+.12)*vec2(1.3,3.2))*.6+vn(r.xz/(y+.12)*vec2(3.,7.))*.4; c = mix(c,vec3(1.1,.48,.36),smoothstep(.52,.85,cl)*smoothstep(.03,.2,y)*.55*(1.-smoothstep(.35,.8,y))); c += vec3(1.,.55,.25)*pow(max(dot(r,normalize(vec3(.55,.05,-.83))),0.),14.)*.9; gl_FragColor = vec4(c,0.);`));
  const grass = paint(1024, 1024, (x, w, h) => { x.fillStyle = '#3f6b2c'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#4a7a33' : '#375f27'; x.fillRect(i * w / 8, 0, w / 8, h); } for (let i = 0; i < 60000; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '20,38,12' : '128,160,84'},${0.10 + rnd() * 0.2})`; x.fillRect(rnd() * w, rnd() * h, 1.4, 2 + rnd() * 4); } }, [7, 7]);
  const field = mesh(new THREE.CircleGeometry(78, 96).rotateX(-Math.PI / 2), std('#fff', { map: grass, roughness: 1 })); field.castShadow = false; scene.add(field);
  const strip = paint(2048, 384, (x, w, h) => { x.fillStyle = '#b79a6a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 26000; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '92,70,40' : '222,200,150'},${rnd() * 0.22})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 6, 1 + rnd() * 2); } x.strokeStyle = 'rgba(70,50,28,.35)'; for (let i = 0; i < 60; i++) { let a = rnd() * w, b = rnd() * h; x.beginPath(); x.moveTo(a, b); for (let k = 0; k < 5; k++) x.lineTo(a += rnd() * 40 - 12, b += rnd() * 30 - 15); x.stroke(); }
    x.fillStyle = '#f6f2e8'; const u = w / 22; x.fillRect(u * 2.22, 0, 7, h); x.fillRect(u * 0.98, 30, 7, h - 60); x.fillRect(0, 34, u * 2.2, 7); x.fillRect(0, h - 41, u * 2.2, 7); });
  const pitch = mesh(new THREE.PlaneGeometry(22, 3.05).rotateX(-Math.PI / 2), std('#fff', { map: strip, roughness: 1 }), 9.0, 0.006, 0.1); pitch.castShadow = false; scene.add(pitch);
  const wood = std('#d9b27a', { roughness: 0.5 }); for (const z of [-0.115, 0, 0.115]) scene.add(mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.711, 12), wood, -1.0, 0.355, z + 0.1)); for (const z of [-0.058, 0.058]) scene.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 8).rotateX(Math.PI / 2), wood, -1.0, 0.72, z + 0.1));
  const rope = mesh(new THREE.TorusGeometry(66, 0.09, 6, 160).rotateX(Math.PI / 2), std('#f1efe8'), 0, 0.08, 0); scene.add(rope);
  // stands, a crowd of pinpricks, and four towers of lights
  const tiers = std('#1b1f2e', { roughness: 1 }), dots = [], tint = [];
  for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, high = 7 + 3 * Math.sin(a * 2 + 1); const s = mesh(new THREE.BoxGeometry(13.5, high, 12), tiers, Math.cos(a) * 88, high / 2, Math.sin(a) * 88); s.rotation.y = -a + Math.PI / 2; s.castShadow = false; scene.add(s); }
  for (let i = 0; i < 14000; i++) { const a = rnd() * TAU, k = rnd(), high = 7 + 3 * Math.sin(a * 2 + 1), r = 81.3; dots.push(Math.cos(a) * r, 1.2 + k * (high - 1.6), Math.sin(a) * r); const c = C(['#d64b3a', '#3f63b8', '#e9d9b4', '#7c8aa8', '#ffffff', '#e0a03a'][Math.floor(rnd() * 6)]).multiplyScalar(0.25 + rnd() * 0.5); tint.push(c.r, c.g, c.b); }
  const crowd = new THREE.BufferGeometry(); crowd.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3)); crowd.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); const pts = new THREE.Points(crowd, new THREE.PointsMaterial({ size: 0.55, vertexColors: true })); pts.frustumCulled = false; scene.add(pts);
  const bulb = new THREE.MeshBasicMaterial({ color: C('#fff4da').multiplyScalar(9) }), steel = std('#30364a');
  for (const a of [0.72, 2.3, 3.9, 5.35]) { const t = new THREE.Group(); t.position.set(Math.cos(a) * 97, 0, Math.sin(a) * 97); t.lookAt(0, 0, 0); t.add(mesh(new THREE.CylinderGeometry(0.5, 0.9, 38, 8), steel, 0, 19, 0)); for (let i = 0; i < 24; i++) t.add(mesh(new THREE.CircleGeometry(0.62, 14), bulb, (i % 6 - 2.5) * 1.6, 36 + Math.floor(i / 6) * 1.6, 0.8)); t.traverse((o) => { o.castShadow = false; }); scene.add(t); }

  scene.add(new THREE.HemisphereLight('#a8b8ea', '#5d6a3a', 1.15)); const key = new THREE.DirectionalLight('#fff0d2', 3.4); key.position.set(9, 11, 9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 4, far: 30 }); key.shadow.normalBias = 0.012; key.shadow.bias = -0.0004; scene.add(key); const rim = new THREE.DirectionalLight('#ff9d5c', 3.2); rim.position.set(-4, 3, -8); scene.add(rim);
  const env = new THREE.Scene(); env.background = C('#59607e'); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env).texture; scene.environmentIntensity = 0.5;

  // bat: grip at the origin, blade running down -y, face toward +x
  const bat = new THREE.Group(), willow = paint(128, 512, (x, w, h) => { x.fillStyle = '#e3c48c'; x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(150,105,55,${0.15 + rnd() * 0.25})`; x.beginPath(); x.moveTo(i * 5 + rnd() * 3, 0); x.bezierCurveTo(i * 5 + 3, h * 0.3, i * 5 - 3, h * 0.6, i * 5 + rnd() * 4, h); x.stroke(); } x.fillStyle = '#b01822'; x.fillRect(0, 30, w, 92); x.fillStyle = '#fff'; x.save(); x.translate(w / 2, 77); x.font = '800 34px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TEJAS', 0, 0); x.restore(); });
  const shape = new THREE.Shape(); shape.moveTo(-0.054, 0); shape.lineTo(-0.054, -0.52); shape.quadraticCurveTo(-0.05, -0.565, 0, -0.568); shape.quadraticCurveTo(0.05, -0.565, 0.054, -0.52); shape.lineTo(0.054, 0); shape.quadraticCurveTo(0.03, 0.05, 0.016, 0.06); shape.lineTo(-0.016, 0.06); shape.quadraticCurveTo(-0.03, 0.05, -0.054, 0);
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelSize: 0.006, bevelThickness: 0.009, bevelSegments: 3, curveSegments: 10 }); { const p = blade.attributes.position, uv = blade.attributes.uv; for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / 0.12 + 0.5, (p.getY(i) + 0.57) / 0.63); if (p.getZ(i) < 0.004) p.setZ(i, p.getZ(i) - 0.024 * (1 - Math.abs(p.getX(i)) / 0.06) * smooth((0.02 - p.getY(i)) / 0.1)); } blade.computeVertexNormals(); }
  blade.rotateY(Math.PI / 2); bat.add(mesh(blade, std('#fff', { map: willow, roughness: 0.55 }), 0, -0.22, 0), mesh(new THREE.CylinderGeometry(0.0165, 0.0175, 0.34, 14), std('#1c2f6b', { roughness: 0.95 }), 0, -0.02, 0)); me.root.add(bat);

  // the shot, in my own space: chest faces x, the bowler is toward -z
  const shot = track([
    { t: 0.00, pelvis: [-0.03, 0.84, 0.02, 0.12, -0.24, 0], chest: [0.10, -0.42, 0], head: [1.25, -0.05, 0], fl: [0, 0.088, -0.20], fr: [0, 0.088, 0.20], fy: 0.35, heel: 0, grip: [0.36, 0.84, 0.05], dir: [-0.22, -0.93, 0.26] },
    { t: 0.20, pelvis: [-0.03, 0.845, 0.04, 0.10, -0.22, 0], chest: [0.02, -0.38, 0], head: [1.25, -0.05, 0], fl: [0, 0.088, -0.20], fr: [0, 0.088, 0.20], fy: 0.35, heel: 0, grip: [0.34, 0.90, 0.14], dir: [-0.10, -0.55, 0.82] },
    { t: 0.36, pelvis: [-0.02, 0.86, 0.08, -0.05, -0.18, 0], chest: [-0.28, -0.26, 0], head: [1.3, -0.05, 0], fl: [0.03, 0.14, -0.36], fr: [0, 0.088, 0.20], fy: 0.6, heel: 0, grip: [0.24, 1.20, 0.30], dir: [-0.12, 0.72, 0.68] },
    { t: 0.45, pelvis: [0.02, 0.80, -0.16, 0.15, -0.22, 0], chest: [-0.05, -0.32, 0], head: [1.25, -0.16, 0], fl: [0.08, 0.088, -0.66], fr: [0, 0.088, 0.20], fy: 0.9, heel: 0.1, grip: [0.34, 1.04, 0.06], dir: [-0.02, -0.25, 0.97] },
    { t: 0.50, ease: quick, pelvis: [0.05, 0.79, -0.27, 0.30, -0.24, 0], chest: [0.15, -0.30, 0], head: [1.15, -0.20, 0], fl: [0.08, 0.088, -0.66], fr: [0, 0.10, 0.20], fy: 0.9, heel: 0.3, grip: [0.38, 0.90, -0.36], dir: [0.03, -0.98, -0.12] },
    { t: 0.58, ease: out, pelvis: [0.05, 0.82, -0.32, 0.60, -0.14, 0], chest: [0.40, -0.12, 0], head: [0.95, 0.05, 0], fl: [0.08, 0.088, -0.66], fr: [0.02, 0.13, 0.16], fy: 0.9, heel: 0.7, grip: [0.36, 1.32, -0.72], dir: [0.05, 0.42, -0.90] },
    { t: 0.72, ease: out, pelvis: [0.03, 0.86, -0.34, 0.80, -0.06, 0], chest: [0.50, 0.04, 0], head: [0.75, 0.22, 0], fl: [0.08, 0.088, -0.66], fr: [0.04, 0.15, 0.10], fy: 0.9, heel: 0.9, grip: [0.10, 1.66, -0.62], dir: [-0.62, 0.52, 0.30] },
    { t: 1.00, pelvis: [0.03, 0.88, -0.34, 0.85, -0.04, 0], chest: [0.50, 0.06, 0], head: [0.70, 0.32, 0], fl: [0.08, 0.088, -0.66], fr: [0.04, 0.15, 0.10], fy: 0.9, heel: 0.9, grip: [0.08, 1.67, -0.60], dir: [-0.66, 0.46, 0.34] },
  ]);
  const ball = makeBall(); scene.add(ball); const at = V(), eye = V(), aim = V(), HIT = V(0.485, 0.42, 0.40), basis = new THREE.Matrix4();
  // the ball by time: in from the bowler with one bounce, then up and away
  const flight = (t, v) => { if (t < 0.5) { const k = clamp((t - 0.16) / 0.34), x = lerp(17.2, HIT.x, k), b = 0.70; return v.set(x, k < b ? lerp(2.25, 0.04, (k / b) ** 1.7) : 0.04 + (HIT.y - 0.04) * Math.sin(((k - b) / (1 - b)) * 1.57), lerp(-0.25, HIT.z, k)); } const k = clamp((t - 0.5) / 0.5); const f = k ** 1.35; return v.set(HIT.x + 21 * f, HIT.y + 15.5 * f - 2.2 * f * f, HIT.z - 5.5 * f); };
  return { scene, cam, ball, name: 'cricket', subject: me.root.position,
    update(t, w, h, time) {
      const s = shot(Math.min(t, 1)), d = V(...s.dir).normalize(), g = V(...s.grip), breathe = Math.sin(time * 1.6) * 0.004 * (1 - smooth(t / 0.2)), up = d.clone().negate();
      const face = V(0, 0, -1).addScaledVector(up, up.z).normalize(), side = V().crossVectors(up, face); bat.position.copy(g); bat.quaternion.setFromRotationMatrix(basis.makeBasis(face, up, side.negate().lengthSq() ? V().crossVectors(face, up) : side));
      const hand = (k) => g.clone().addScaledVector(up, k), L = hand(0.075), R = hand(-0.045); s.pelvis[1] += breathe;
      me.pose({ pelvis: s.pelvis, chest: s.chest, head: s.head, handL: { at: L.toArray(), hold: 0.062, pole: [L.x - 0.1, L.y - 0.35, L.z - 1.1], front: [1, 0.2, 0] }, handR: { at: R.toArray(), hold: 0.062, pole: [R.x + 0.2, R.y - 0.75, R.z + 0.55], front: [1, 0.2, 0] }, footL: { at: s.fl, yaw: s.fy }, footR: { at: s.fr, yaw: -0.05 + s.heel * 0.6, heel: s.heel } });
      flight(Math.min(t, 1), at); ball.position.copy(at); ball.rotation.set(0.35, t < 0.5 ? t * 30 : t * 22 + time * 0.25, 0.5 + (t < 0.5 ? 0 : t * 9)); ball.visible = t > 0.155;
      // low beside the pitch, then up after the ball
      const tall = clamp(1.2 - w / h, 0, 0.8), chase = smooth((t - 0.54) / 0.34), near = t > 1 ? smooth((t - 1) * 1.02) : 0, back = V(-0.74, -0.42, 0.52).normalize();
      eye.set(lerp(3.5, 2.7, smooth(t / 0.5)) + tall * 1.0, 0.62, lerp(3.5, 2.9, smooth(t / 0.5)) + tall * 1.4); aim.set(0.30 - tall * 0.05, 0.98, 0.10); if (t > 0.5) aim.lerp(at, smooth((t - 0.5) / 0.075) * 0.92);
      const dist = lerp(lerp(0.62, 0.34, smooth((t - 0.88) / 0.12)), 0.0385, near) * (1 + tall * 0.7 * (1 - near)), far = at.clone().addScaledVector(back, dist); eye.lerp(far, chase ** 1.5); aim.lerp(at, chase); cam.position.copy(eye); cam.lookAt(aim); cam.fov = lerp(34 + tall * 10, 38, chase); cam.near = lerp(0.05, 0.0015, near); cam.aspect = w / h; cam.updateProjectionMatrix();
      key.target.position.set(0.2, 0.8, 0.2); key.target.updateMatrixWorld();
    } };
}

/* ---------- the gym. I face x; the bar runs along z ---------- */
export async function gym(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.02, 120), me = await makeMe(); scene.add(me.root); scene.background = C('#15161c'); scene.fog = new THREE.Fog('#15161c', 9, 26);
  const rubber = paint(1024, 1024, (x, w, h) => { x.fillStyle = '#17181b'; x.fillRect(0, 0, w, h); for (let i = 0; i < 15000; i++) { x.fillStyle = ['#26282d', '#0e0f11', '#3a3d44', '#4b5a72'][Math.floor(rnd() * 4)]; x.globalAlpha = 0.7; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); } x.globalAlpha = 1; x.strokeStyle = '#08090a'; x.lineWidth = 5; x.strokeRect(0, 0, w, h); }, [10, 10]);
  const boards = paint(1024, 1024, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = ['#8a6238', '#7d5830', '#956b3f', '#84602f'][i % 4]; x.fillRect(0, i * 128, w, 128); for (let k = 0; k < 40; k++) { x.strokeStyle = `rgba(60,35,14,${0.1 + rnd() * 0.25})`; const y = i * 128 + rnd() * 128; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + rnd() * 14 - 7, w * 0.7, y + rnd() * 14 - 7, w, y); x.stroke(); } x.fillStyle = 'rgba(20,12,6,.8)'; x.fillRect(0, i * 128, w, 3); } });
  const floor = mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), std('#fff', { map: rubber, roughness: 0.92 })), deck = mesh(new THREE.BoxGeometry(2.4, 0.03, 1.15), std('#fff', { map: boards, roughness: 0.6 }), 0.1, 0.015 - 0.0301, 0); floor.position.y = -0.03; floor.castShadow = false; scene.add(floor, deck); for (const z of [-0.95, 0.95]) scene.add(mesh(new THREE.BoxGeometry(2.4, 0.03, 0.75), std('#121316', { roughness: 0.95 }), 0.1, -0.0151, z));
  const brick = paint(1024, 512, (x, w, h) => { x.fillStyle = '#2a2523'; x.fillRect(0, 0, w, h); for (let r = 0; r < 16; r++) for (let i = -1; i < 9; i++) { const k = rnd(); x.fillStyle = `rgb(${62 + k * 26},${46 + k * 16},${42 + k * 12})`; x.fillRect(i * 128 + (r % 2) * 64 + 3, r * 32 + 3, 122, 26); } }, [4, 2]);
  const wall = mesh(new THREE.PlaneGeometry(26, 7).rotateY(Math.PI / 2), std('#fff', { map: brick, roughness: 1 }), -4.6, 3.45, 0); wall.castShadow = false; scene.add(wall);
  const iron = std('#1d1f25', { roughness: 0.45, metalness: 0.7 }), chrome = std('#c9ccd2', { roughness: 0.22, metalness: 1 });
  for (const [x, z] of [[-3.0, -1.0], [-3.0, 1.0], [-4.2, -1.0], [-4.2, 1.0]]) scene.add(mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), iron, x, 1.27, z)); for (const y of [2.5, 1.3]) { scene.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 2), iron, -3.0, y, 0), mesh(new THREE.BoxGeometry(0.06, 0.06, 2), iron, -4.2, y, 0)); }
  const ink = ['#b3151d', '#1a3f9c', '#d3a017', '#1f7a3c'], cast = std('#24262c', { roughness: 0.6, metalness: 0.3 });
  for (let i = 0; i < 4; i++) { const p = mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.055, 40).rotateX(Math.PI / 2), std(ink[i], { roughness: 0.75 }), -3.6, 0.55 + (i % 2) * 0.62, i < 2 ? -1.12 : 1.12); scene.add(p); }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) { const z = 2.3 + i * 0.36, y = 0.45 + r * 0.45; for (const k of [-0.09, 0.09]) scene.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 8).rotateZ(Math.PI / 2), cast, -4.0 + k + r * -0.12, y, z)); scene.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8).rotateZ(Math.PI / 2), chrome, -4.0 + r * -0.12, y, z)); }
  for (const y of [0.36, 0.81]) scene.add(mesh(new THREE.BoxGeometry(0.4, 0.03, 3.4), iron, -4.05, y, 3.75));
  const tube = new THREE.MeshBasicMaterial({ color: C('#ffe9c9').multiplyScalar(7) }); for (const z of [-3.4, 0, 3.4]) { const l = mesh(new THREE.BoxGeometry(2.4, 0.05, 0.09), tube, -1.6, 3.5, z); l.castShadow = false; scene.add(l); }

  const face = paint(1024, 1024, (x, w) => { const c = w / 2; x.fillStyle = '#a5121b'; x.fillRect(0, 0, w, w); const ring = (r, col, lw) => { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.arc(c, c, r, 0, TAU); x.stroke(); }; for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '40,0,2' : '230,90,86'},${rnd() * 0.09})`; x.fillRect(rnd() * w, rnd() * w, 2 + rnd() * 3, 2 + rnd() * 3); } ring(486, '#7d0b13', 34); ring(404, '#7d0b13', 5); ring(214, '#7d0b13', 7); x.fillStyle = '#c9ccd2'; x.beginPath(); x.arc(c, c, 128, 0, TAU); x.fill(); ring(128, '#6d7078', 6); ring(84, '#8b8f97', 4); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; x.fillStyle = '#5b5e66'; x.beginPath(); x.arc(c + Math.cos(a) * 106, c + Math.sin(a) * 106, 9, 0, TAU); x.fill(); }
    x.fillStyle = '#f4efe6'; x.font = '900 92px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const arc = (s, r, from, dir) => { [...s].forEach((ch, i) => { const a = from + dir * (i - (s.length - 1) / 2) * 0.26; x.save(); x.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); x.rotate(a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2)); x.fillText(ch, 0, 0); x.restore(); }); }; arc('TEJAS', 312, -Math.PI / 2, 1); arc('25 KG', 312, Math.PI / 2, -1); });
  const bar = new THREE.Group(), side = std('#a5121b', { roughness: 0.72 }), front = std('#fff', { map: face, roughness: 0.62 }); scene.add(bar);
  bar.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.32, 16).rotateX(Math.PI / 2), chrome)); for (const s of [-1, 1]) { bar.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 20).rotateX(Math.PI / 2), chrome, 0, 0, s * 0.865), mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.03, 20).rotateX(Math.PI / 2), chrome, 0, 0, s * 0.665)); for (const z of [0.715, 0.775]) { const pl = mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.054, 72).rotateX(Math.PI / 2), side, 0, 0, s * z); bar.add(pl); } const f = mesh(new THREE.CircleGeometry(0.223, 72), front, 0, 0, s * 0.8035); if (s < 0) f.rotation.y = Math.PI; f.castShadow = false; bar.add(f); bar.add(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 20).rotateX(Math.PI / 2), iron, 0, 0, s * 0.826)); }

  scene.add(new THREE.HemisphereLight('#93a0c4', '#3a2a1e', 1.7)); const key = new THREE.SpotLight('#ffe2b8', 24, 14, 0.62, 0.6, 1.9); key.position.set(2.6, 3.7, 2.2); key.target.position.set(0, 0.7, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.normalBias = 0.012; key.shadow.bias = -0.0005; const rim = new THREE.SpotLight('#ff7a4a', 34, 12, 0.7, 0.7, 1.9); rim.position.set(-2.8, 2.6, -2.6); rim.target.position.set(0, 1, 0); const cool = new THREE.SpotLight('#8fb0ff', 20, 12, 0.8, 0.8, 1.9); cool.position.set(-1.8, 2.8, 3.2); cool.target.position.set(0, 0.8, 0); for (const z of [-3.2, 0.2, 3.6]) { const l = new THREE.SpotLight('#ffd2a0', 30, 9, 0.75, 0.9, 1.8); l.position.set(-2.4, 3.6, z); l.target.position.set(-4.8, 0.9, z); scene.add(l, l.target); }
  scene.add(key, key.target, rim, rim.target, cool, cool.target);
  const env = new THREE.Scene(); env.background = C('#1c1e27'); for (const [x, y, z, c, p] of [[3, 4, 2, '#ffe2b8', 9], [-3, 3, -3, '#ff7a4a', 5], [-2, 3, 4, '#86a8ff', 4]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1), new THREE.MeshBasicMaterial({ color: C(c).multiplyScalar(p), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); } scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.03).texture;

  const eye = V(), aim = V(), face_ = V();
  return { scene, cam, name: 'gym', subject: me.root.position,
    // t: 0 = nose to the plate, 0.34-0.66 the pull, then a hold; past 1 the camera goes back into the hub
    update(t, w, h, time) {
      const tall = clamp(1.2 - w / h, 0, 0.8), pull = smooth((t - 0.36) / 0.26), low = 0.225, y = lerp(low, 0.79, pull), hips = smooth((t - 0.40) / 0.22), x = lerp(0.055, 0.105, pull), brace = Math.sin(clamp((t - 0.22) / 0.12) * Math.PI) * 0.02, shake = pull > 0 && pull < 1 ? Math.sin(time * 34) * 0.0014 : 0, breath = Math.sin(time * 2.1) * 0.004 * smooth((t - 0.66) / 0.1);
      const legs = lerp(0.61, 0.955, lerp(pull, hips, 0.55)), lean = lerp(-0.98, 0.05, lerp(pull * 0.72, hips, 0.7)); bar.position.set(x, y + shake, 0); bar.rotation.z = -t * 0.6;
      me.pose({ pelvis: [lerp(-0.30, -0.005, lerp(pull, hips, 0.6)), legs - brace + breath, 0, 0, lean, 0], chest: [0, lerp(-0.16, 0.07, hips), 0], head: [lerp(0, 0.28, smooth((t - 0.7) / 0.2)), lerp(-0.32, 0.02, hips), 0], handL: { at: [x, y + 0.075 + shake, -0.262], pole: [x - 0.6, y + 0.4, -0.55], along: [0, -1, 0.02] }, handR: { at: [x, y + 0.075 + shake, 0.262], pole: [x - 0.6, y + 0.4, 0.55], along: [0, -1, -0.02] }, footL: { at: [-0.03, 0.088, -0.15], yaw: 0.28 }, footR: { at: [-0.03, 0.088, 0.15], yaw: -0.28 } });
      face_.set(bar.position.x, bar.position.y, 0.81); const pullBack = smooth(t / 0.34), round = smooth((t - 0.30) / 0.62), dive = t > 1 ? smooth(t - 1) : 0, wide = 1 + tall * 0.75;
      const a = lerp(1.571, 0.42, round), r = lerp(0.36, lerp(3.5, 2.75, round), pullBack) * lerp(1, wide, pullBack); aim.copy(face_).lerp(V(0.05, lerp(0.72, 1.12, round), lerp(0.25, 0, round)), pullBack);
      eye.set(aim.x + Math.cos(a) * r, lerp(face_.y, lerp(0.70, 1.02, round), pullBack), lerp(face_.z + r, aim.z + Math.sin(a) * r, pullBack)); if (dive) { eye.lerp(V(face_.x, face_.y, face_.z + 0.285), dive ** 1.4); aim.lerp(face_, Math.min(1, dive * 1.8)); }
      cam.position.copy(eye); cam.lookAt(aim); cam.fov = 34 + tall * 8; cam.near = 0.01; cam.aspect = w / h; cam.updateProjectionMatrix();
    } };
}
