import * as THREE from 'three';
import { clamp, lerp, smooth } from './run.js';
import { makeMe } from './me.js';

// Me on the mountain: arms folded at the top, then onto the board, then the flip where I catch a bat and hit a ball.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.frustumCulled = false; return o; };
let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function paint(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } return t; }
// Hold a list of keyframes and blend smoothly between them.
function track(keys) { return (t) => { let i = keys.findIndex((k) => k.t > t); if (i === 0) i = 1; if (i < 0) i = keys.length - 1; const a = keys[i - 1], b = keys[i], k = (b.ease ?? smooth)(clamp((t - a.t) / (b.t - a.t))), mix = (p, q) => (Array.isArray(p) ? p.map((v, j) => mix(v, q[j])) : lerp(p, q, k)); return Object.fromEntries(Object.keys(a).filter((n) => n !== 't' && n !== 'ease').map((n) => [n, mix(a[n], b[n])])); }; }
const quick = (x) => x * x, out = (x) => 1 - (1 - x) ** 2;

const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : typeof a === 'object' ? Object.fromEntries(Object.keys(a).map((n) => [n, mix(a[n], b[n], k)])) : lerp(a, b, k));

/* ---------- a ball, stitched ---------- */
export function makeBall() {
  const tex = paint(1024, 512, (x, w, h) => {
    x.fillStyle = '#8e1016'; x.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '40,0,4' : '205,50,48'},${rnd() * 0.10})`; const r = 1 + rnd() * 5; x.beginPath(); x.arc(rnd() * w, rnd() * h, r, 0, TAU); x.fill(); }
    x.fillStyle = '#6d0a10'; x.fillRect(0, h / 2 - 25, w, 50); x.strokeStyle = '#efe6d2'; x.lineWidth = 4;
    for (const o of [-19, -11, -4, 4, 11, 19]) for (let i = 0; i < w; i += 13) { x.beginPath(); x.moveTo(i, h / 2 + o - 2); x.lineTo(i + 7, h / 2 + o + 2); x.stroke(); }
  });
  const ball = mesh(new THREE.SphereGeometry(0.036, 48, 32), new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 })); ball.frustumCulled = false; return ball;
}

// The jump, by how far through the air I am.
export const CATCH = 0.42, HIT = 0.86;

export async function makeRider() {
  const root = new THREE.Group(), body = new THREE.Group(), me = await makeMe('me-snow'); root.add(body); body.add(me.root);

  // board: teal topsheet with my name, tips turned up
  const L = 0.86, w = 0.155, lacquer = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08, ...o });
  const sheet = paint(256, 1400, (x, W, H) => {
    x.fillStyle = '#1fa39b'; x.fillRect(0, 0, W, H); x.fillStyle = '#17817f'; for (let i = -4; i < 14; i++) { x.beginPath(); x.moveTo(0, i * 130); x.lineTo(W, i * 130 - 150); x.lineTo(W, i * 130 - 95); x.lineTo(0, i * 130 + 55); x.fill(); }
    x.save(); x.translate(W / 2, H / 2); x.rotate(-Math.PI / 2); x.fillStyle = '#f3f1ea'; x.font = '900 190px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TEJAS', 0, 12); x.restore();
  });
  const deck = new THREE.BoxGeometry(2, 0.024, 2, 8, 1, 72), dp = deck.attributes.position, edge = lacquer({ color: '#15676b' });
  for (let i = 0; i < dp.count; i++) {
    const t = dp.getZ(i), z = L * (1.5 * t - 0.5 * t ** 3), past = Math.abs(z) - (L - w), half = past > 0 ? Math.sqrt(Math.max(0, w * w - past * past)) : w * (0.93 + 0.07 * (z / (L - w)) ** 2);
    dp.setXYZ(i, dp.getX(i) * half, dp.getY(i) + 0.022 + Math.max(0, Math.abs(z) - 0.6) ** 2 * 2.2, z);
  }
  deck.computeVertexNormals(); const board = new THREE.Group(); body.add(board); board.add(mesh(deck, [edge, edge, lacquer({ map: sheet }), edge, edge, edge]));

  for (const s of [-1, 1]) { // bindings
    const b = new THREE.Group(), black = std('#17191e', { roughness: 0.6 }); b.position.set(0, 0.04, s * 0.27); b.rotation.y = s * -0.22; board.add(b);
    const back = new THREE.CylinderGeometry(0.075, 0.066, 0.2, 14, 1, true, Math.PI * 1.08, Math.PI * 0.84); black.side = THREE.DoubleSide; b.add(mesh(new THREE.BoxGeometry(0.25, 0.018, 0.125), black, 0.02), mesh(back, black, -0.045, 0.11));
  }

  // the scarf ends stay loose, so the wind can have them
  const plaid = paint(128, 512, (x) => {
    x.fillStyle = '#e9e6df'; x.fillRect(0, 0, 128, 470); x.fillStyle = 'rgba(30,33,43,.72)'; for (let y = -10; y < 470; y += 92) x.fillRect(0, y, 128, 46); x.fillRect(14, 0, 34, 470); x.fillRect(82, 0, 34, 470);
    for (let i = 0; i < 42; i++) { x.strokeStyle = i % 3 ? '#d9d6cf' : '#3a3d48'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(i * 3.1, 468); x.lineTo(i * 3.1 + Math.sin(i * 7) * 4, 498 + (i * 13) % 14); x.stroke(); }
  });
  const wool = new THREE.MeshStandardMaterial({ map: plaid, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.35 });
  const tails = [[-0.075, 0.55, 0.075, 0.66], [-0.09, 0.545, -0.02, 0.5]].map(([x, y, z, len]) => { const g = new THREE.PlaneGeometry(0.15, len, 4, 18).translate(0, -len / 2, 0), m = mesh(g, wool, x - 0.012, y - 0.18, z); me.B.chest.add(m); m.frustumCulled = false; return { p: g.attributes.position, g, base: g.attributes.position.array.slice(), len, off: z * 20 }; });

  // bat: grip at the origin, blade running down -y, face toward +x
  const bat = new THREE.Group(), willow = paint(128, 512, (x, w, h) => { x.fillStyle = '#e3c48c'; x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(150,105,55,${0.15 + rnd() * 0.25})`; x.beginPath(); x.moveTo(i * 5 + rnd() * 3, 0); x.bezierCurveTo(i * 5 + 3, h * 0.3, i * 5 - 3, h * 0.6, i * 5 + rnd() * 4, h); x.stroke(); } x.fillStyle = '#b01822'; x.fillRect(0, 30, w, 92); x.fillStyle = '#fff'; x.save(); x.translate(w / 2, 77); x.font = '800 34px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TEJAS', 0, 0); x.restore(); });
  const shape = new THREE.Shape(); shape.moveTo(-0.054, 0); shape.lineTo(-0.054, -0.52); shape.quadraticCurveTo(-0.05, -0.565, 0, -0.568); shape.quadraticCurveTo(0.05, -0.565, 0.054, -0.52); shape.lineTo(0.054, 0); shape.quadraticCurveTo(0.03, 0.05, 0.016, 0.06); shape.lineTo(-0.016, 0.06); shape.quadraticCurveTo(-0.03, 0.05, -0.054, 0);
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelSize: 0.006, bevelThickness: 0.009, bevelSegments: 3, curveSegments: 10 }); { const p = blade.attributes.position, uv = blade.attributes.uv; for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / 0.12 + 0.5, (p.getY(i) + 0.57) / 0.63); if (p.getZ(i) < 0.004) p.setZ(i, p.getZ(i) - 0.024 * (1 - Math.abs(p.getX(i)) / 0.06) * smooth((0.02 - p.getY(i)) / 0.1)); } blade.computeVertexNormals(); }
  blade.rotateY(Math.PI / 2); bat.add(mesh(blade, std('#fff', { map: willow, roughness: 0.55 }), 0, -0.22, 0), mesh(new THREE.CylinderGeometry(0.0165, 0.0175, 0.34, 14), std('#1c2f6b', { roughness: 0.95 }), 0, -0.02, 0)); body.add(bat); bat.visible = false;

  // the stroke, in my own space: chest faces x, the ball comes from -z
  const shot = track([
    { t: 0.00, pelvis: [-0.03, 0.84, 0.02, 0.12, -0.24, 0], chest: [0.10, -0.42, 0], head: [1.25, -0.05, 0], grip: [0.36, 0.84, 0.05], dir: [-0.22, -0.93, 0.26] },
    { t: 0.20, pelvis: [-0.03, 0.845, 0.04, 0.10, -0.22, 0], chest: [0.02, -0.38, 0], head: [1.25, -0.05, 0], grip: [0.34, 0.90, 0.14], dir: [-0.10, -0.55, 0.82] },
    { t: 0.36, pelvis: [-0.02, 0.86, 0.08, -0.05, -0.18, 0], chest: [-0.28, -0.26, 0], head: [1.3, -0.05, 0], grip: [0.24, 1.20, 0.30], dir: [-0.12, 0.72, 0.68] },
    { t: 0.45, pelvis: [0.02, 0.80, -0.16, 0.15, -0.22, 0], chest: [-0.05, -0.32, 0], head: [1.25, -0.16, 0], grip: [0.34, 1.04, 0.06], dir: [-0.02, -0.25, 0.97] },
    { t: 0.50, ease: quick, pelvis: [0.05, 0.79, -0.27, 0.30, -0.24, 0], chest: [0.15, -0.30, 0], head: [1.15, -0.20, 0], grip: [0.38, 0.90, -0.36], dir: [0.03, -0.98, -0.12] },
    { t: 0.58, ease: out, pelvis: [0.05, 0.82, -0.32, 0.60, -0.14, 0], chest: [0.40, -0.12, 0], head: [0.95, 0.05, 0], grip: [0.36, 1.32, -0.72], dir: [0.05, 0.42, -0.90] },
    { t: 0.72, ease: out, pelvis: [0.03, 0.86, -0.34, 0.80, -0.06, 0], chest: [0.50, 0.04, 0], head: [0.75, 0.22, 0], grip: [0.10, 1.66, -0.62], dir: [-0.62, 0.52, 0.30] },
    { t: 1.00, pelvis: [0.03, 0.88, -0.34, 0.85, -0.04, 0], chest: [0.50, 0.06, 0], head: [0.70, 0.32, 0], grip: [0.08, 1.67, -0.60], dir: [-0.66, 0.46, 0.34] },
  ]);
  root.scale.setScalar(1.08);

  const m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), HELD = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)).setPosition(0.13, 0.875, -0.33), flat = new THREE.Quaternion();
  const feet = (y, w, x = 0) => ({ footL: { at: [x, y, -w], yaw: 0.22, heel: 0, pole: [x + 1.2, 0.6, -w * 1.9] }, footR: { at: [x, y, w], yaw: -0.22, heel: 0, pole: [x + 1.2, 0.6, w * 1.9] } });
  const hand = (at, pole, along, front = [1, 0.1, 0]) => ({ at, pole, along, front, hold: 0.05 });
  // arms folded, the lower hand reaching across to hold the board upright
  const folded = (t, look) => ({ pelvis: [0, 0.945 + Math.sin(t * 1.5) * 0.003, 0.012, 0, 0.02, 0.03], chest: [0.05, 0.03 + Math.sin(t * 1.5) * 0.012, -0.03], head: [look.y, look.x, 0],
    handR: hand([0.215, 1.20, -0.15], [0.35, 0.85, 0.62], [0.12, 0.10, -1]), handL: hand([0.235, 1.285, 0.10], [0.42, 0.90, -0.62], [-0.10, 0.12, 1]), ...feet(0.088, 0.17) });
  const riding = (t, speed, crouch, look, wave) => ({ pelvis: [-0.07 - crouch * 0.07, 0.975 - crouch * 0.17 + Math.sin(t * 1.7) * 0.004, 0, 0, -0.10 - crouch * 0.22, 0], chest: [speed * 0.45, -0.06 - crouch * 0.18, 0], head: [lerp(look.y, 1.15, speed), lerp(look.x, 0, speed), 0],
    handL: hand([0.20, 1.10 + speed * 0.06, -0.56 - speed * 0.06], [-0.35, 0.95, -0.85], [0.35, -0.55, -0.75]), handR: mix(hand([0.12, 1.02 + speed * 0.10, 0.56], [-0.45, 0.95, 0.80], [0.30, -0.60, 0.70]), hand([0.10, 1.86, 0.50 + Math.sin(t * 7) * 0.09], [-0.1, 1.2, 0.95], [0.05, 1, Math.sin(t * 7) * 0.5]), wave), ...feet(0.128, 0.27) });

  const grip = V(), up = V(), face = V(), side = V(), A = V(), bq = new THREE.Quaternion();
  return {
    root, body, bat,
    // where the ball meets the bat, in the world
    sweet: () => { root.updateMatrixWorld(true); return bat.localToWorld(V(0.05, -0.56, 0)); },
    // hop: 0 = standing with my arms folded, 1 = strapped in. jump: 0-1 through the second flip, or -1.
    pose({ t, speed, lean, crouch, look, wave = 0, hop = 1, viewer, jump = -1 }) {
      const ride = riding(t, speed, crouch, look, wave), step = smooth((hop - 0.52) / 0.36), air = Math.sin(clamp((hop - 0.56) / 0.3) * Math.PI);
      let p = ride;
      if (hop < 1) { // let go of the board, crouch, jump on
        p = mix(folded(t, look), ride, smooth((hop - 0.14) / 0.5)); const dip = Math.sin(clamp((hop - 0.36) / 0.22) * Math.PI) * 0.13 + Math.sin(clamp((hop - 0.8) / 0.2) * Math.PI) * 0.12;
        p.pelvis[1] += air * 0.34 - dip; p.pelvis[4] -= dip * 1.6; const lift = air * 0.42; for (const f of [p.footL, p.footR]) f.at[1] = lerp(0.088, 0.128, step) + lift;
      }
      const turn = viewer ? Math.atan2(-viewer.z, viewer.x) : 0; me.root.rotation.y = turn * (1 - step); me.root.position.set(Math.cos(turn), 0, -Math.sin(turn)).multiplyScalar(-0.45 * (1 - step)); // facing you, one step behind the board me.root.updateMatrix();
      const lay = smooth((hop - 0.12) / 0.36); m4.multiplyMatrices(me.root.matrix, HELD).decompose(board.position, q1, A); board.position.multiplyScalar(1 - lay); board.position.y += Math.sin(lay * Math.PI) * 0.16; board.quaternion.copy(q1).slerp(flat, lay);

      bat.visible = jump > 0.12;
      if (bat.visible) {
        // reach for it, bring it back, swing
        const s = shot(jump < 0.62 ? 0.36 : jump < HIT ? lerp(0.36, 0.5, (jump - 0.62) / (HIT - 0.62)) : lerp(0.5, 0.78, clamp((jump - HIT) / 0.13))), got = smooth((jump - CATCH) / 0.2), stretch = smooth((jump - 0.14) / 0.2);
        const g = mix([0.36, 1.50, 0.66], s.grip, got), d = mix([0.10, 0.62, 0.78], s.dir, got); up.set(...d).normalize().negate(); grip.set(...g); grip.y += 0.04;
        const on = (k) => [grip.x + up.x * k, grip.y + up.y * k, grip.z + up.z * k], L = on(0.075), R = on(-0.045), hold = 0.062;
        const swing = { ...ride, pelvis: [s.pelvis[0] - 0.02, s.pelvis[1] + 0.02, s.pelvis[2] * 0.35, ...s.pelvis.slice(3)], chest: s.chest, head: s.head };
        p = mix(ride, swing, got); p.head = mix(p.head, [-0.55, 0.25, 0], stretch * (1 - got));
        const R_ = { at: R, pole: mix([-0.2, 1.1, 1.1], [R[0] + 0.2, R[1] - 0.75, R[2] + 0.55], got), along: d, front: [1, 0.2, 0.01], hold }, L_ = { at: L, pole: [L[0] - 0.1, L[1] - 0.35, L[2] - 1.1], along: [0, 0, 0.1], front: [1, 0.2, 0], hold };
        p.handR = mix(ride.handR, R_, stretch); p.handL = mix(ride.handL, L_, got); if (stretch === 1) delete p.handR.along; if (got === 1) delete p.handL.along;
        face.set(0, 0, -1).addScaledVector(up, up.z).normalize(); side.crossVectors(face, up); bq.setFromRotationMatrix(m4.makeBasis(face, up, side)); bat.position.copy(grip); bat.quaternion.copy(bq);
        const far = 1 - clamp((jump - 0.12) / (CATCH - 0.12)); // it spins in from below and settles into the hand
        if (far > 0) { A.set(2.6, -5.2, 7.5).applyQuaternion(q1.copy(body.quaternion).invert()).multiplyScalar(far); bat.position.add(A); bat.quaternion.multiply(q1.setFromAxisAngle(A.set(0.3, 0, 1).normalize(), far * 11)); }
      }
      me.pose(p);
      for (const { p: at, g, base, len, off } of tails) {
        for (let i = 0; i < at.count; i++) {
          const x = base[i * 3], k = -base[i * 3 + 1] / len, wave = Math.sin(t * (3 + speed * 9) + off - k * 6) * k, curl = Math.sin(x * 26 + k * 4 + t * 2) * 0.016 * (0.4 + k);
          at.setXYZ(i, x * (1 - 0.25 * k) - k * 0.13 + wave * 0.05 + curl, base[i * 3 + 1] * (1 - speed * 0.72), k * speed * 0.7 + wave * (0.03 + speed * 0.12) + k * 0.04 + curl);
        }
        at.needsUpdate = true; g.computeVertexNormals();
      }
    },
  };
}
