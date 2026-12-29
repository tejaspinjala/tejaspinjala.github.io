import * as THREE from 'three';
import { clamp, lerp, smooth, makeRun, air } from './run.js';
import { createPost } from './post.js';
import { makeHead } from './me.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);
const TAU = Math.PI * 2;
const HERO = -2.4; // radians the rider turns back toward you before dropping in
const LAKE = 112; // metres; the last ridge runs down into it

// Seeded so the mountain is the same mountain on every visit.
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const between = (a, b) => a + (b - a) * rnd();

/* ---------- one day, top to bottom. mix = how much of each baked shadow (dawn, noon, dusk) ---------- */
const DAY = [
  { p: 0, sky: '#2f5f9e', low: '#f6b98a', sun: '#ffc48a', power: 3.3, fill: '#7f9fd6', amb: 0.62, fog: '#dba98f', mist: 0.9, stars: 0.05, dir: 'dawn', mix: [1, 0, 0] },
  { p: 0.13, sky: '#2a68b8', low: '#a9c6e8', sun: '#ffe6c8', power: 3.1, fill: '#7da6e2', amb: 0.62, fog: '#8fb2dc', mist: 0.6, stars: 0, dir: 'dawn', mix: [1, 0, 0] },
  { p: 0.27, sky: '#1f5fb4', low: '#9cc4ec', sun: '#fff3e2', power: 2.9, fill: '#7dabe8', amb: 0.62, fog: '#86aedd', mist: 0.35, stars: 0, dir: 'noon', mix: [0, 1, 0] },
  { p: 0.46, sky: '#2b4f94', low: '#ffb27a', sun: '#ffb273', power: 3.4, fill: '#7f90d0', amb: 0.62, fog: '#dc9c86', mist: 0.4, stars: 0, dir: 'dusk', mix: [0, 0, 1] },
  { p: 0.64, sky: '#1b2358', low: '#d8737a', sun: '#ff9a7c', power: 1.7, fill: '#5a6cba', amb: 0.55, fog: '#5d4f82', mist: 0.4, stars: 0.4, dir: 'dusk', mix: [0, 0, 1] },
  { p: 0.8, sky: '#050b22', low: '#1d3064', sun: '#9fb8ff', power: 1.05, fill: '#3a4f96', amb: 0.4, fog: '#15224a', mist: 0.4, stars: 1, dir: 'dawn', mix: [1, 0, 0] },
  { p: 1, sky: '#040818', low: '#182a5a', sun: '#a9c0ff', power: 1.1, fill: '#3a4f96', amb: 0.4, fog: '#121d40', mist: 0.4, stars: 1, dir: 'dawn', mix: [1, 0, 0] },
].map((k) => ({ ...k, sky: C(k.sky), low: C(k.low), sun: C(k.sun), fill: C(k.fill), fog: C(k.fog), mix: V(...k.mix) }));

/* ---------- camera: metres behind, above and beside the rider; aim = metres ahead, tilt = metres above the snow there; yaw = swing round the rider, to face the light ---------- */
const SHOTS = [
  { p: 0, back: 12.5, up: 1.9, side: 3, aim: 60, tilt: 5.5, fov: 31, out: 1 },
  { p: 0.07, back: 13, up: 4.5, side: 2, aim: 60, tilt: 7, fov: 46 },
  { p: 0.15, back: 10, up: 1.7, side: -5, aim: 14, tilt: 1.4, fov: 44 },
  { p: 0.195, back: 11, up: 2, side: -5.5, aim: 14, tilt: 1.4, fov: 44 },
  { p: 0.22, back: 15, up: 3, side: -6, aim: 30, tilt: 3, fov: 46 },
  { p: 0.4, back: 17, up: 5, side: 7, aim: 34, tilt: 2, fov: 46 },
  { p: 0.49, back: 13, up: 1.8, side: 6, aim: 14, tilt: 2, fov: 44 },
  { p: 0.55, back: 9, up: 1.4, side: 4.5, aim: 10, tilt: 1.2, fov: 44 },
  { p: 0.78, back: 18, up: 5, side: 5, aim: 40, tilt: 3, fov: 46 },
  { p: 1, back: 17, up: 7, side: 9.5, aim: 70, tilt: 8, fov: 54, yaw: 1 },
].map((k) => ({ out: 0, yaw: 0, ...k })); // out = look straight across the valley instead of along the run
function between2(list, p) { const i = clamp(list.findIndex((k) => k.p > p) - 1, 0, list.length - 2), j = p >= 1 ? list.length - 2 : i; return [list[j], list[j + 1], smooth((p - list[j].p) / (list[j + 1].p - list[j].p))]; }

function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.rotation.set(...rot);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.redraw = (...a) => { x.clearRect(0, 0, w, h); draw(x, w, h, ...a); t.needsUpdate = true; };
  t.redraw();
  return t;
}

/* ---------- shaders ---------- */
const NOISE = `
  float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.; a*=.5; } return s; }`;
const AIR = `
  uniform vec3 uSunDir,uSun,uFog,uLow,uSky,uFill,uMix,uRider; uniform float uPower,uAmb,uMist,uCloud,uTime,uStars,uClip,uScan,uScanA,uPlan;
  // Haze that thickens with distance, plus a sea of cloud lying in the valley.
  vec3 haze(vec3 c, vec3 w){
    vec3 r = w-cameraPosition; float d = length(r); r /= d;
    float a = exp(clamp(-(cameraPosition.y-uCloud)/70.,-9.,3.)), b = exp(clamp(-(w.y-uCloud)/70.,-9.,3.)), dy = w.y-cameraPosition.y;
    float layer = abs(dy)<.5 ? a : (a-b)*70./dy;
    float f = 1.-exp(-d*(.000105+uMist*.0011*layer));
    vec3 g = mix(uFog, uSun*1.15, pow(max(dot(r,uSunDir),0.),7.)*.55*min(1.,uPower*.4));
    return mix(c,g,clamp(f,0.,.985));
  }`;

function sky(uni) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: uni,
    vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.0); }',
    fragmentShader: `varying vec3 vW; uniform sampler2D uName; uniform vec3 uView; uniform float uNameY,uNameA; ${NOISE}${AIR}
      void main(){ vec3 r = normalize(vW); float y = max(r.y,0.), s = max(dot(r,uSunDir),0.);
        vec3 c = mix(uLow,uSky,pow(smoothstep(-.02,.62,y),.62)); c = mix(c,uFog,exp(-y*13.)*.75);
        vec2 q = r.xz/(y+.16); float cirrus = smoothstep(.48,.95,fbm(q*vec2(.7,2.1)+uTime*.004))*smoothstep(.02,.2,y);
        c = mix(c,mix(uLow,uSun,.5)*1.12,cirrus*.42*(1.-uStars*.85));
        c += uSun*(pow(s,mix(900.,9000.,uStars))*7.+pow(s,60.)*mix(.35,.12,uStars)+pow(s,7.)*.2)*min(1.,uPower*.4);
        vec2 g = vec2(atan(r.x,r.z),asin(clamp(r.y,-1.,1.)))*150., id = floor(g); float h = h21(id); vec2 o = fract(g)-.5-(vec2(h21(id+3.),h21(id+9.))-.5)*.7;
        c += vec3(.85,.92,1.)*step(.86,h)*smoothstep(.09,.0,length(o))*(.25+1.6*pow(h21(id+5.),6.))*uStars*smoothstep(.02,.25,y);
        vec2 u = gl_FragCoord.xy/uView.xy; u.y += uNameY; float n = u.y>0. && u.y<1. ? texture2D(uName,u).a*uNameA : 0.;
        c = mix(c,vec3(1.35,1.32,1.28),n);
        gl_FragColor = vec4(c,0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = -1;
  return m;
}

// height in metres from the packed image, plus a surface map: slope x, slope z, occlusion, curvature
async function land(uni, small) {
  const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
  const [meta, img, light] = await Promise.all([fetch('assets/world/mountain.json').then((r) => r.json()), load(`assets/world/mountain${small ? '-s' : ''}.png`), load('assets/world/light.webp')]);
  const N = img.width, cx = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, N, N).data, H = new Float32Array(N * N), surf = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat, cell = meta.size / N;
  for (let i = 0; i < N * N; i++) H[i] = ((px[i * 4] << 8) | px[i * 4 + 1]) / 65535 * meta.top;
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const l = H[x ? i - 1 : i], r = H[x < N - 1 ? i + 1 : i], u = H[y ? i - N : i], d = H[y < N - 1 ? i + N : i];
    surf[i * 4] = half((r - l) / (2 * cell)); surf[i * 4 + 1] = half((d - u) / (2 * cell)); surf[i * 4 + 2] = half(px[i * 4 + 2] / 255); surf[i * 4 + 3] = half((l + r + u + d) / 4 - H[i]);
  }
  const map = new THREE.DataTexture(surf, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  Object.assign(map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  const shade = new THREE.Texture(light); Object.assign(shade, { flipY: false, anisotropy: 4, needsUpdate: true });
  const deep = new Uint16Array(N * N); for (let i = 0; i < N * N; i++) deep[i] = half(clamp(LAKE - H[i], -50, 200));
  const bed = new THREE.DataTexture(deep, N, N, THREE.RedFormat, THREE.HalfFloatType); Object.assign(bed, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
  uni.uBed = { value: bed }; uni.uSurf = { value: map }; uni.uShade = { value: shade };

  const G = small ? 341 : 512, step = (N - 1) / G, S = meta.size, geo = new THREE.BufferGeometry(), pos = new Float32Array((G + 1) ** 2 * 3), idx = new Uint32Array(G * G * 6);
  const sample = (fx, fy) => { const x = Math.min(N - 2, Math.floor(fx)), y = Math.min(N - 2, Math.floor(fy)), a = fx - x, b = fy - y, i = y * N + x; return lerp(lerp(H[i], H[i + 1], a), lerp(H[i + N], H[i + N + 1], a), b); };
  for (let y = 0, i = 0; y <= G; y++) for (let x = 0; x <= G; x++) { pos[i++] = (x * step / N - 0.5) * S; pos[i++] = sample(x * step, y * step); pos[i++] = (y * step / N - 0.5) * S; }
  for (let y = 0, i = 0; y < G; y++) for (let x = 0; x < G; x++) { const a = y * (G + 1) + x, b = a + 1, c = a + G + 1; idx.set([a, c, b, b, c, c + 1], i); i += 6; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  // Exactly the drawn triangle, so nothing floats or sinks.
  const ground = (x, z) => {
    const fx = clamp((x / S + 0.5) * N / step, 0, G - 0.001), fy = clamp((z / S + 0.5) * N / step, 0, G - 0.001), i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
    const h = (p, q) => pos[(q * (G + 1) + p) * 3 + 1], A = h(i, j), B = h(i + 1, j), D = h(i, j + 1), E = h(i + 1, j + 1);
    return a + b < 1 ? A + (B - A) * a + (D - A) * b : E + (D - E) * (1 - a) + (B - E) * (1 - b);
  };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vUv = position.xz/5120.+.5; vec3 p = position; vec2 e = min(vUv,1.-vUv); float far = step(1.2,modelMatrix[0][0]); p.y = mix(min(p.y,(82.-modelMatrix[3][1])/modelMatrix[1][1]),p.y,smoothstep(0.,mix(.015,.2,far),min(e.x,e.y))); vec4 q = modelMatrix*vec4(p,1.); vW = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
    fragmentShader: `varying vec3 vW; varying vec2 vUv; uniform sampler2D uSurf,uShade; ${NOISE}${AIR}
      void main(){ if(uClip>0. && vW.y<uClip) discard;
        vec2 uv = vUv; vec4 s = texture2D(uSurf,uv); float d = length(vW-cameraPosition); vec3 v = (cameraPosition-vW)/d;
        float big = fbm(vW.xz*.013), flat_ = 1./sqrt(1.+dot(s.xy,s.xy));
        // rock where it is too steep to hold snow, broken up so the edge never looks painted
        float snow = smoothstep(.60,.74,flat_+(big-.5)*.34+(fbm(vW.xz*.075+vW.y*.05)-.5)*.26-s.w*.012);
        float fine = exp(-d/90.), mid = exp(-d/700.);
        vec2 e = vec2(.6,0.), q = vW.xz;
        vec2 rq = q*.16+vec2(vW.y*.12), rg = vec2(0.), wg = vec2(0.); float r0 = .45;
        if(snow<.99 && d<4000.){ r0 = mix(fbm(rq),.45,smoothstep(1200.,4000.,d)); if(d<1500.) rg = vec2(fbm(rq+e*.4)-r0,fbm(rq+e.yx*.4)-r0)*smoothstep(1500.,500.,d); }
        if(d<420.){ vec2 wq = q*vec2(.55,.17)+big*3.; float w0 = vn(wq)+.5*vn(wq*2.7); wg = vec2(vn(wq+e.xy*.4)+.5*vn((wq+e.xy*.4)*2.7)-w0,vn(wq+e.yx*.4)+.5*vn((wq+e.yx*.4)*2.7)-w0); }
        vec2 g = s.xy + mix(rg*5.*(.35+mid), wg*.2*fine, snow);
        vec3 n = normalize(vec3(-g.x,1.,-g.y));
        float sh = dot(texture2D(uShade,uv).rgb,uMix), ndl = dot(n,uSunDir);
        // the rider's long shadow: how close this point's sun ray passes to a standing body
        vec3 o = uRider+vec3(0.,.95,0.)-vW; float k = dot(o,uSunDir); vec3 near_ = o-uSunDir*k; near_.y *= .42;
        if(k>0. && d<160.) sh *= 1.-.8*smoothstep(.62,.22,length(near_))*smoothstep(8.,1.5,k);
        vec3 rock = mix(vec3(.05,.048,.055),vec3(.19,.165,.15),r0*.9+.35*vn(vec2(vW.y*.09,big*4.)));
        vec3 alb = mix(rock,vec3(.93,.95,.98),snow);
        float ao = mix(1.,s.z,.85), edge = max(ndl,0.); vec3 wrap = mix(vec3(edge),max((ndl+vec3(.12,.2,.32))/vec3(1.12,1.2,1.32),0.),snow);
        vec3 c = alb*(uSun*uPower*.42*wrap*sh + uFill*uAmb*ao*(.55+.45*n.y) + uSun*.05*uPower*ao);
        c += snow*uSun*pow(max(dot(-v,uSunDir),0.),5.)*.22*sh*min(1.,uPower*.4);                       // light through the crust
        vec3 hv = normalize(v+uSunDir); vec2 cell = floor(q*26.); float gl = h21(cell);
        c += snow*uSun*step(.991,gl)*pow(max(dot(normalize(n+.55*vec3(h21(cell+1.)-.5,0.,h21(cell+2.)-.5)),hv),0.),30.)*7.*sh*exp(-d/10.); // glitter
        c = haze(c,vW);
        // a survey pulse: contour lines light up behind the ring. While the page opens, everything past it is still a plan.
        if(uScanA>0.){ float r = distance(vW.xz,uRider.xz), gap = r<140. ? 2.5 : r<900. ? 15. : 75., q = vW.y/gap, w = fwidth(q)*1.3+.001, line = (1.-smoothstep(w*.4,w,abs(fract(q)-.5)))*smoothstep(.6,.2,w);
          float ring = exp(-pow((r-uScan)/(6.+uScan*.03),2.)), wake = smoothstep(uScan*.45,uScan,r)*step(r,uScan); vec3 ink = vec3(1.7,1.02,.42);
          c = mix(c,vec3(.012,.026,.062)+ink*line*.7,uPlan*smoothstep(uScan-10.,uScan+10.,r)); c += ink*uScanA*(ring*.8+line*wake*.9); }
        gl_FragColor = vec4(c,d);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  // The range across the valley is the same mountain, bigger and further away. Its edges dip under the lake, so it never floats.
  const far = new THREE.Mesh(geo, mesh.material); far.frustumCulled = false; far.scale.setScalar(1.7); far.position.set(-150, -560, 6700); mesh.add(far);
  return { mesh, ground, run: makeRun(meta.run), sun: Object.fromEntries(Object.entries(meta.sun).map(([k, [a, e]]) => [k, V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))])), top: meta.top };
}

/* ---------- the lake: a flat sheet the terrain cuts into a shoreline ---------- */
function lake(uni) {
  // wavelength, height, heading off the wind. Deep-water Gerstner waves, shaded from their exact slopes.
  const waves = [[31, 0.16, 0], [19, 0.1, 0.5], [11.5, 0.06, -0.4], [7, 0.035, 0.9], [4.2, 0.02, -0.8], [2.5, 0.011, 0.3]].map(([len, a, turn]) => { const k = TAU / len, f = 0.7 + turn; return `w(${[k * Math.cos(f), k * Math.sin(f), Math.sqrt(9.81 * k), a, len].map((v) => v.toFixed(5)).join()});`; }).join(' ');
  const m = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: uni,
    vertexShader: 'varying vec3 vW; void main(){ vec4 q = modelMatrix*vec4(position,1.); vW = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D uBed,uMirror; uniform vec3 uView; uniform float uMirrorA; ${NOISE}${AIR}
      vec2 slope; float foot;
      void w(float kx, float kz, float o, float a, float len){ vec2 k = vec2(kx,kz); slope -= k*a*sin(dot(k,vW.xz)-o*uTime)*(1.-smoothstep(.18*len,.5*len,foot)); }
      float web(vec2 p){ float a = abs(vn(p+uTime*.35)-.5), b = abs(vn(p*1.7-uTime*.28+4.)-.5); return pow(1.-min(a,b)*2.,9.); }
      void main(){ vec3 v = cameraPosition-vW; float d = length(v); v /= d; foot = 2.*length(fwidth(vW.xz)); slope = vec2(0.); ${waves}
        float gust = smoothstep(.3,.75,fbm(vW.xz*.006+uTime*.01)); slope *= .35+.9*gust;
        vec3 n = normalize(vec3(-slope.x,1.,-slope.y)), r = reflect(-v,n); r.y = abs(r.y)+.002;
        vec2 uv = vW.xz/5120.+.5; float inside = step(max(abs(uv.x-.5),abs(uv.y-.5)),.498), deep = mix(150.,max(texture2D(uBed,uv).r,0.),inside);
        vec3 light = uSun*uPower*.32*max(uSunDir.y,.15)*2.+uFill*uAmb;
        // Beer-Lambert: red dies first, so shallows are green and depths are blue-black
        float path = deep*(1.+1./max(v.y,.12)); vec3 through = exp(-path*vec3(.32,.085,.06));
        vec3 bed = vec3(.42,.4,.35)*(.7+.5*vn(vW.xz*.8))*light*(1.+2.2*web(vW.xz*.45)*exp(-deep*.35)*min(1.,uPower*.5));
        vec3 body = bed*through+vec3(.008,.036,.05)*light*(1.-through);
        vec3 sky = mix(uFog,mix(uLow,uSky,pow(smoothstep(-.02,.62,r.y),.62)),smoothstep(0.,.25,r.y));
        vec2 sc = gl_FragCoord.xy/uView.xy; sky = mix(sky,texture2D(uMirror,vec2(sc.x,1.-sc.y)+n.xz*vec2(.35,.5)*clamp(60./d,.08,1.)).rgb,uMirrorA);
        float f = .02+.98*pow(1.-max(dot(n,v),0.),5.), g = max(dot(r,uSunDir),0.);
        vec3 c = mix(body,sky,f)+uSun*uPower*(pow(g,1400.)*22.+pow(g,220.)*.8+pow(g,24.)*.05);
        float rim = inside*smoothstep(1.6,.0,deep+(fbm(vW.xz*.5+uTime*.03)-.5)*2.2); c = mix(c,vec3(.9,.94,.98)*light,rim*.85*smoothstep(1100.,500.,d)); // foam and slush at the edge
        gl_FragColor = vec4(haze(c,vW),d); }` }));
  m.position.y = LAKE; m.frustumCulled = false;
  return m;
}

/* ---------- firs: crossed cards, painted once ---------- */
function forest(uni, { ground, run }, count) {
  const tex = canvasTex(256, 512, (x) => {
    for (let i = 0; i < 1500; i++) {
      const t = (i / 1500) ** 0.8, y = 12 + t * 470, w = (6 + t * 108) * (0.72 + 0.28 * Math.sin(t * 58)), side = rnd() * 2 - 1, px = 128 + side * w, snowy = rnd() < 0.34 * (1 - Math.abs(side) * 0.3);
      x.strokeStyle = snowy ? `rgba(${225 + rnd() * 30},${235 + rnd() * 20},255,.95)` : `rgb(${14 + rnd() * 16},${30 + rnd() * 24},${30 + rnd() * 16})`; x.lineWidth = snowy ? 3.4 : 4.5;
      x.beginPath(); x.moveTo(128 + side * w * 0.35, y - 7 - (snowy ? 4 : 0)); x.quadraticCurveTo(px * 0.7 + 38, y - 5, px, y + 9 + rnd() * 8 - (snowy ? 4 : 0)); x.stroke();
    }
    x.fillStyle = '#17100d'; x.fillRect(123, 470, 10, 42);
  });
  const card = new THREE.PlaneGeometry(1, 2).translate(0, 0.94, 0), geo = new THREE.InstancedBufferGeometry(), b = card.clone().rotateY(Math.PI / 2), data = [];
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...card.attributes.position.array, ...b.attributes.position.array], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([...card.attributes.uv.array, ...b.attributes.uv.array], 2));
  geo.setIndex([...card.index.array, ...[...b.index.array].map((i) => i + 4)]);
  for (let i = 0, n = 0; n < count && i < count * 12; i++) {
    const d = between(850, run.length), p = run.point(d), off = (rnd() < 0.5 ? -1 : 1) * (26 + 420 * rnd() ** 1.7), x = p[0] + off, z = p[2] + between(-20, 20), y = ground(x, z);
    const steep = Math.hypot(ground(x + 6, z) - y, ground(x, z + 6) - y) / 6;
    if (y < LAKE + 3 || (d > 2850 && rnd() < 0.93) || steep > 0.85 || rnd() > smooth((d - 850) / 700) * (0.35 + 0.65 * smooth(Math.sin(x * 0.021) + Math.cos(z * 0.017) + 0.6))) continue;
    data.push(x, y - 0.3, z, between(3.6, 9.5)); n++;
  }
  geo.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(data), 4)); geo.instanceCount = data.length / 4;
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...uni, uTree: { value: tex } }, alphaToCoverage: true,
    vertexShader: `attribute vec4 aT; varying vec3 vW; varying vec2 vU; varying float vT; void main(){ vU = uv; vT = position.y*.5; float a = aT.x*3.1; mat2 r = mat2(cos(a),sin(a),-sin(a),cos(a));
      vec3 p = position*aT.w*smoothstep(1150.,800.,distance(aT.xyz,cameraPosition)); p.xz = r*p.xz; vW = p+aT.xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: `varying vec3 vW; varying vec2 vU; varying float vT; uniform sampler2D uTree,uShade; ${AIR}
      void main(){ vec4 t = texture2D(uTree,vU); float a = smoothstep(.3,.6,t.a); if(a<.05) discard; float sh = dot(texture2D(uShade,vW.xz/5120.+.5).rgb,uMix);
        vec3 c = pow(t.rgb,vec3(1.5))*(uFill*uAmb*(.7+.7*vT)+uSun*uPower*.34*sh*(.35+.65*vT)); gl_FragColor = vec4(haze(c,vW),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return m;
}

function track({ ground, run }) {
  const n = 3400, p = [], u = [], ix = [];
  for (let i = 0; i < n; i++) {
    const d = i, [x, z] = run.rider(d), [x2, z2] = run.rider(d + 0.5), l = Math.hypot(x2 - x, z2 - z) || 1, ox = (z2 - z) / l * 0.24, oz = -(x2 - x) / l * 0.24, up = air(d).y > 0 ? -5 : 0.05;
    p.push(x + ox, ground(x + ox, z + oz) + up, z + oz, x - ox, ground(x - ox, z - oz) + up, z - oz); u.push(0, d, 1, d);
    if (i) ix.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vU; varying float vD; void main(){ vU = uv; vec4 q = viewMatrix*vec4(position,1.); vD = -q.z; gl_Position = projectionMatrix*q; }',
    fragmentShader: 'varying vec2 vU; varying float vD; void main(){ float e = smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); gl_FragColor = vec4(.10,.16,.32,e*.42*smoothstep(260.,20.,vD)*smoothstep(3.,16.,vU.y)); }' }));
  m.frustumCulled = false;
  m.reveal = (d) => g.setDrawRange(0, Math.max(0, Math.floor(d)) * 6);
  return m;
}

function snowfall(uni) {
  const n = 900, p = new Float32Array(n * 3).map(rnd), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni,
    vertexShader: `uniform float uTime; uniform vec3 uView; varying float vA; void main(){ vec3 box = vec3(30.,18.,30.);
      vec3 p = position*box+vec3(sin(uTime*.5+position.y*20.)*.7+uTime*1.4,-uTime*(.7+position.x),uTime*.5);
      p = mod(p-cameraPosition,box)-box*.5; vec4 v = viewMatrix*vec4(p+cameraPosition,1.); vA = smoothstep(15.,8.,-v.z)*smoothstep(.6,2.5,-v.z)*(.25+.75*position.z);
      gl_PointSize = uView.z*(10.+16.*position.x*position.x)/-v.z; gl_Position = projectionMatrix*v; }`,
    fragmentShader: 'uniform vec3 uSun; varying float vA; void main(){ gl_FragColor = vec4(mix(vec3(1.),uSun,.3),smoothstep(.5,.05,length(gl_PointCoord-.5))*vA*.7); }' }));
  m.frustumCulled = false;
  return m;
}

function powder() {
  const n = 420, pos = new Float32Array(n * 3).fill(-9999), vel = new Float32Array(n * 3), life = new Float32Array(n), g = new THREE.BufferGeometry(); let next = 0;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('life', new THREE.BufferAttribute(life, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 900 }, uTint: { value: C('#fff') } },
    vertexShader: 'attribute float life; uniform float uH; varying float vL; void main(){ vL = life; vec4 v = viewMatrix*vec4(position,1.); gl_PointSize = uH*(.10+(1.-life)*.75)/-v.z; gl_Position = projectionMatrix*v; }',
    fragmentShader: 'varying float vL; uniform vec3 uTint; void main(){ gl_FragColor = vec4(uTint,smoothstep(.5,0.,length(gl_PointCoord-.5))*vL*.34); }' }));
  m.frustumCulled = false;
  m.puff = (at, dir, amount) => { for (let i = 0; i < amount; i++) { const k = next++ % n; life[k] = between(0.6, 1); pos.set([at.x + between(-0.3, 0.3), at.y + 0.05, at.z + between(-0.5, 0.5)], k * 3); vel.set([dir * between(0.5, 4.5) + between(-0.6, 0.6), between(0.5, 3.2), between(-1.5, 2)], k * 3); } };
  m.step = (dt) => { for (let k = 0; k < n; k++) if (life[k] > 0) { life[k] = Math.max(0, life[k] - dt * 0.9); const j = k * 3; vel[j + 1] -= 4 * dt; for (let c = 0; c < 3; c++) { vel[j + c] *= 1 - 1.4 * dt; pos[j + c] += vel[j + c] * dt; } if (!life[k]) pos[j + 1] = -9999; } g.attributes.position.needsUpdate = g.attributes.life.needsUpdate = true; };
  return m;
}

/* ---------- the rider: sculpted by tools/rider.py, posed here ---------- */
async function makeRider() {
  const root = new THREE.Group(), body = new THREE.Group(), upper = new THREE.Group(), head = new THREE.Group(), arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(0, 0.45, s * 0.175); upper.add(a); return a; });
  root.add(body); body.add(upper); upper.add(head); upper.position.set(-0.05, 0.86, 0); head.position.set(0.035, 0.7, 0);
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, envMapIntensity: 0.8 });
  const file = await fetch('assets/world/rider.dat'), raw = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(raw).getUint32(0, true);
  for (const { group, verts, tris, lo, size, at } of JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)))) {
    let o = 4 + n + at; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Uint16Array(raw, o, verts * 4), 4), 3, 0, true)); o += verts * 8;
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(raw, o, verts * 4), 4), 3, 0, true)); o += verts * 4;
    // vertex colours are stored in sRGB; three expects linear
    const c = new Uint8Array(raw, o, verts * 4), lin = new Uint16Array(verts * 4); for (let i = 0; i < c.length; i++) lin[i] = (c[i] / 255) ** (i % 4 === 3 ? 1 : 2.2) * 65535; g.setAttribute('color', new THREE.BufferAttribute(lin, 4, true)); o += verts * 4;
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, o, tris * 3), 1));
    const m = new THREE.Mesh(g, cloth); m.position.set(...lo); m.scale.set(...size); m.frustumCulled = false;
    ({ upper, body, armL: arms[0], armR: arms[1] })[group].add(m);
  }

  // the same head I bat and lift with
  const face = await makeHead(); face.scale.setScalar(1.2); face.position.set(-0.012, 0.03, 0); head.add(face);

  // board: teal topsheet with my name, tips turned up
  const L = 0.86, w = 0.155, lacquer = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08, ...o });
  const sheet = canvasTex(256, 1400, (x, W, H) => {
    x.fillStyle = '#1fa39b'; x.fillRect(0, 0, W, H); x.fillStyle = '#17817f'; for (let i = -4; i < 14; i++) { x.beginPath(); x.moveTo(0, i * 130); x.lineTo(W, i * 130 - 150); x.lineTo(W, i * 130 - 95); x.lineTo(0, i * 130 + 55); x.fill(); }
    x.save(); x.translate(W / 2, H / 2); x.rotate(-Math.PI / 2); x.fillStyle = '#f3f1ea'; x.font = '900 190px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TEJAS', 0, 12); x.restore();
  });
  const deck = new THREE.BoxGeometry(2, 0.024, 2, 8, 1, 72), dp = deck.attributes.position, edge = lacquer({ color: '#15676b' });
  for (let i = 0; i < dp.count; i++) {
    const t = dp.getZ(i), z = L * (1.5 * t - 0.5 * t ** 3), past = Math.abs(z) - (L - w), half = past > 0 ? Math.sqrt(Math.max(0, w * w - past * past)) : w * (0.93 + 0.07 * (z / (L - w)) ** 2);
    dp.setXYZ(i, dp.getX(i) * half, dp.getY(i) + 0.022 + Math.max(0, Math.abs(z) - 0.6) ** 2 * 2.2, z);
  }
  deck.computeVertexNormals(); add(body, deck, [edge, edge, lacquer({ map: sheet }), edge, edge, edge]);

  // the scarf ends stay loose, so the wind can have them
  const plaid = canvasTex(128, 512, (x) => {
    x.fillStyle = '#e9e6df'; x.fillRect(0, 0, 128, 470); x.fillStyle = 'rgba(30,33,43,.72)'; for (let y = -10; y < 470; y += 92) x.fillRect(0, y, 128, 46); x.fillRect(14, 0, 34, 470); x.fillRect(82, 0, 34, 470);
    for (let i = 0; i < 42; i++) { x.strokeStyle = i % 3 ? '#d9d6cf' : '#3a3d48'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(i * 3.1, 468); x.lineTo(i * 3.1 + Math.sin(i * 7) * 4, 498 + (i * 13) % 14); x.stroke(); }
  });
  const wool = new THREE.MeshStandardMaterial({ map: plaid, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.35 });
  const tails = [[-0.075, 0.55, 0.075, 0.66], [-0.09, 0.545, -0.02, 0.5]].map(([x, y, z, len]) => { const g = new THREE.PlaneGeometry(0.15, len, 4, 18).translate(0, -len / 2, 0), m = add(upper, g, wool, [x, y, z]); m.frustumCulled = false; return { p: g.attributes.position, g, base: g.attributes.position.array.slice(), len, off: z * 20 }; });
  root.scale.setScalar(1.12);
  return {
    root, body,
    pose(t, speed, lean, crouch, look, wave = 0) {
      upper.position.y = 0.86 - crouch * 0.1; upper.rotation.z = -crouch * 0.3 - 0.04 + Math.sin(t * 1.7) * 0.012;
      upper.rotation.y = speed * 0.4;
      arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.x = s * (-0.05 - speed * 0.5 + Math.sin(t * 1.7 + i) * 0.03) - lean * 0.4; a.rotation.z = speed * 0.15; });
      arms[1].rotation.x += wave * (-1.9 + Math.sin(t * 7) * 0.28); // at the lake: hello
      head.rotation.y = lerp(look.y, 1.05, speed); head.rotation.z = lerp(look.x, 0.05, speed);
      for (const { p, g, base, len, off } of tails) {
        for (let i = 0; i < p.count; i++) {
          const x = base[i * 3], k = -base[i * 3 + 1] / len, wave = Math.sin(t * (3 + speed * 9) + off - k * 6) * k, curl = Math.sin(x * 26 + k * 4 + t * 2) * 0.016 * (0.4 + k);
          p.setXYZ(i, x * (1 - 0.25 * k) - k * 0.13 + wave * 0.05 + curl, base[i * 3 + 1] * (1 - speed * 0.72), k * speed * 0.7 + wave * (0.03 + speed * 0.12) + k * 0.04 + curl);
        }
        p.needsUpdate = true; g.computeVertexNormals();
      }
    },
  };
}

/* ---------- */
export async function createScene(canvas, { reduced, drawName }) {
  const small = matchMedia('(max-width: 860px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(44, 1, 0.3, 12000), name = new THREE.CanvasTexture(document.createElement('canvas'));
  const uni = Object.fromEntries(Object.entries({ uSunDir: V(), uSun: C(), uFog: C(), uLow: C(), uSky: C(), uFill: C(), uMix: V(1), uRider: V(), uPower: 1, uAmb: 1, uMist: 1, uCloud: 0, uTime: 0, uStars: 0, uName: name, uView: V(1, 1, 1), uNameY: 0, uNameA: 1, uClip: 0, uScan: 0, uScanA: 0, uPlan: 0, uMirror: null, uMirrorA: 0 }).map(([k, value]) => [k, { value }]));
  const [world, rider] = await Promise.all([land(uni, small), makeRider()]), { ground, run } = world, trail = track(world), spray = powder();
  const post = createPost(renderer), water = lake(uni), mirror = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), below = new THREE.PerspectiveCamera(), low = V();
  const air_ = sky(uni), pmrem = new THREE.PMREMGenerator(renderer), dome = new THREE.Scene(); let env, envAt = -1;
  uni.uMirror.value = mirror.texture;
  // The rider is lit and reflected by the same sky that is overhead.
  const relight = () => { const a = uni.uNameA.value; uni.uNameA.value = 0; dome.add(air_); const next = pmrem.fromScene(dome, 0, 0.1, 20000, { size: 64 }); scene.add(air_); uni.uNameA.value = a; scene.environment = next.texture; env?.dispose(); env = next; };
  const reflect = () => {
    below.fov = cam.fov; below.aspect = cam.aspect; below.near = cam.near; below.far = cam.far; below.updateProjectionMatrix();
    below.position.set(eye.x, 2 * LAKE - eye.y, eye.z); below.lookAt(low.set(aim.x, 2 * LAKE - aim.y, aim.z)); below.rotateZ(lean * 0.05 * speed);
    water.visible = trail.visible = spray.visible = false; uni.uClip.value = LAKE; renderer.setRenderTarget(mirror); renderer.render(scene, below);
    water.visible = trail.visible = spray.visible = true; uni.uClip.value = 0;
  };
  const key = new THREE.DirectionalLight('#fff', 1), fill = new THREE.HemisphereLight('#fff', '#fff', 1);
  const lamp = new THREE.DirectionalLight('#ffdcb0', 0); // a little warm light from the camera at night, so the rider never turns into a cut-out
  scene.add(lamp, air_, world.mesh, water, forest(uni, world, small ? 2600 : 6500), trail, rider.root, spray, key, fill);
  if (!reduced) scene.add(snowfall(uni));

  const RIDE = Math.min(run.length - 120, 3300);
  let best = 0, tried = 0, pulse = -1, plan = 0, to = 0, p = 0, d = 4, speed = 0, lean = 0, t = 0, last = 0, raf = 0, paused = false, w = 1, h = 1, dpr = 1, slow = 0, frames = 0, scroll = 0;
  const up = V(0, 1, 0), empty = new THREE.Scene(), eye = V(), aim = V(), ptr = { x: 0, y: 0 }, look = { x: 0, y: 0 };

  // The whole page is one number, j. Each whole step is a gap between two sections:
  // 0-1 the drop-in and the first flip · 1-2 the second flip, then cricket · 2-3 the ball becomes a plate, then the lift · 3-4 the plate becomes the moon.
  const SNOW = [2.6, 2.7, 2.9], LEATHER = [0.36, 0.018, 0.024], MOON = [1.5, 1.7, 2.3], burst = (k, a, b, c) => smooth((k - a) / (b - a)) * (1 - smooth((k - b) / (c - b)));
  function stage(v) {
    if (v < 1) return { p: lerp(0, 0.215, clamp(v / 0.82)) }; // land before the page slides over
    const k = v % 1, i = Math.min(3, Math.floor(v));
    if (v >= 4) return { p: 1, moon: 0 };
    if (i === 1) return k < 0.32 ? { p: lerp(0.492, 0.546, k / 0.32), flood: [...SNOW, burst(k, 0.25, 0.32, 0.41)] } : { set: 'cricket', t: (k - 0.32) / 0.68, flood: [...SNOW, burst(k, 0.25, 0.32, 0.41)] };
    if (i === 2) return k < 0.2 ? { set: 'cricket', t: 1 + k / 0.2, flood: [...LEATHER, burst(k, 0.13, 0.2, 0.29)] } : { set: 'gym', t: (k - 0.2) / 0.8, flood: [...LEATHER, burst(k, 0.13, 0.2, 0.29)] };
    return k < 0.2 ? { set: 'gym', t: 1 + k / 0.2, flood: [...MOON, burst(k, 0.14, 0.2, 0.32)] } : { p: lerp(0.9, 1, smooth((k - 0.2) / 0.8)), moon: 1 - smooth((k - 0.22) / 0.55), flood: [...MOON, burst(k, 0.14, 0.2, 0.32)] };
  }
  const sets = {}; let hidden = false, j = 0;
  const others = () => (sets.loading ??= import('./sets.js').then(async ({ cricket, gym }) => { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; for (const [k, make] of [['cricket', cricket], ['gym', gym]]) { const s = await make(renderer); await renderer.compileAsync(s.scene, s.cam); sets[k] = s; } }).catch((e) => console.warn('Could not load the other scenes', e)));

  function paint(dt) {
    j = !dt || Math.abs(to - j) > 0.7 ? to : j + (to - j) * (1 - Math.exp(-dt * 6)); const now = stage(j);
    if (now.set) { pulse = -1; plan = uni.uScanA.value = uni.uPlan.value = 0; others(); const s = sets[now.set]; if (s) { s.update(now.t, w, h, reduced ? 0 : t); post.render(s.scene, s.cam, { toSun: up, power: 0, speed: 0, subject: s.subject, flood: now.flood }); } else post.render(empty, cam, { toSun: up, power: 0, speed: 0, subject: eye, flood: [...(now.flood ?? SNOW).slice(0, 3), 1] }); return; }
    const old = d, cut_ = Math.abs(now.p - p) > 0.08; p = now.p; d = 4 + p * RIDE; if (cut_ && dt) { speed = 0; lean = 0; }
    speed += (clamp(cut_ ? 0 : Math.abs(d - old) / Math.max(dt, 0.008) / 45) - speed) * (dt ? 1 - Math.exp(-dt * 6) : 1);
    const [a, b, f] = between2(DAY, p);
    for (const [k, n] of [['sky', 'uSky'], ['low', 'uLow'], ['sun', 'uSun'], ['fill', 'uFill'], ['fog', 'uFog']]) uni[n].value.lerpColors(a[k], b[k], f);
    // When the light swings to a new direction it dips first, so shadows never slide across the snow.
    const swing = a.dir === b.dir ? 1 : Math.abs(f * 2 - 1);
    uni.uMix.value.copy(f < 0.5 ? a.mix : b.mix).multiplyScalar(a.dir === b.dir ? 1 : smooth(swing)); uni.uSunDir.value.copy(world.sun[f < 0.5 ? a.dir : b.dir]);
    for (const [k, n] of [['power', 'uPower'], ['amb', 'uAmb'], ['mist', 'uMist'], ['stars', 'uStars']]) uni[n].value = lerp(a[k], b[k], f);

    const [x, z] = run.rider(d), [x1, z1] = run.rider(d - 1.5), [x2, z2] = run.rider(d + 1.5), jump = air(d), y = ground(x, z), go = smooth((d - 8) / 40) * (0.35 + 0.65 * speed);
    const bend = (Math.atan2(x2 - x, z2 - z) - Math.atan2(x - x1, z - z1)) * 3.2; lean += (clamp(bend, -0.6, 0.6) - lean) * (dt ? 1 - Math.exp(-dt * 8) : 1);
    rider.root.position.set(x, y + jump.y + 0.02, z);
    rider.root.rotation.set(Math.atan2(ground(x2, z2) - ground(x1, z1), Math.hypot(x2 - x1, z2 - z1)), Math.PI + Math.atan2(x2 - x1, z2 - z1) + HERO * (1 - smooth((d - 8) / 40)) + 2.5 * smooth((p - 0.965) / 0.035), 0, 'YXZ');
    rider.body.rotation.set(jump.spin, 0, lean * 0.9); rider.body.position.set(0, 0.7 - 0.7 * Math.cos(jump.spin), -0.7 * Math.sin(jump.spin));
    look.y += (clamp(0.1 + ptr.x * 0.8, -0.9, 0.9) - look.y) * Math.min(1, dt * 6); look.x += (-ptr.y * 0.3 - look.x) * Math.min(1, dt * 6);
    rider.pose(t, go, lean, 0.25 + go * 0.6 + (jump.y ? 0.35 : 0), look, smooth((p - 0.97) / 0.03) * (1 - go));
    uni.uRider.value.copy(rider.root.position);
    if (dt && !reduced) { if (!jump.y) spray.puff(rider.root.position, -Math.sign(lean) || 1, Math.round(speed * 9 * (0.3 + Math.abs(lean) * 2.2))); spray.step(dt); }
    spray.material.uniforms.uTint.value.copy(uni.uFill.value).lerp(uni.uSun.value, 0.5).multiplyScalar(0.6 + uni.uPower.value * 0.22);
    trail.reveal(d);

    const [m, n, k] = between2(SHOTS, p), s = (q) => lerp(m[q], n[q], k), portrait = clamp(1.25 - w / h, 0, 0.8);
    const q = run.point(d), o = s('out'), mix = (a, dz) => [lerp(a[0], q[0], o), a[1], lerp(a[2], q[2] + dz, o)];
    const yaw = s('yaw') * (1 - portrait * 0.4), swing_ = ([x, y, z]) => { const a = x - q[0], b = z - q[2], c = Math.cos(yaw), n = Math.sin(yaw); return [q[0] + a * c + b * n, y, q[2] - a * n + b * c]; };
    const c = swing_(mix(run.point(d - s('back')), -s('back'))), g = swing_(mix(run.point(d + s('aim')), s('aim'))), side = s('side') * (1 - portrait * 0.9), dir = Math.atan2(g[0] - q[0], g[2] - q[2]);
    eye.set(c[0] + Math.cos(dir) * side, 0, c[2] - Math.sin(dir) * side); eye.y = Math.max(ground(eye.x, eye.z) + s('up'), y + s('up') * 0.8 + 0.4) + jump.y * 0.62;
    aim.set(lerp(g[0], x, 0.35 * (1 - o)), lerp(ground(g[0], g[2]), y + jump.y * 0.95, lerp(0.7, 1, Math.max(o, Math.min(1, Math.abs(yaw) * 1.6)))) + s('tilt') - portrait * (o * 11 + 26 * smooth((p - 0.9) / 0.1)), lerp(g[2], z, 0.35));
    if (portrait) { // narrow screens: turn to keep the rider in frame
      const ax = aim.x - eye.x, az = aim.z - eye.z, far = Math.hypot(ax, az), now = Math.atan2(ax, az), want = Math.atan2(x - eye.x, z - eye.z), turn = now + Math.atan2(Math.sin(want - now), Math.cos(want - now)) * Math.min(0.9, portrait * 1.3) * (1 - o);
      aim.x = eye.x + Math.sin(turn) * far; aim.z = eye.z + Math.cos(turn) * far;
    }
    eye.x += ptr.x * 0.5 + (reduced ? 0 : Math.sin(t * 0.31) * 0.12); eye.y += -ptr.y * 0.25 + (reduced ? 0 : Math.sin(t * 0.23) * 0.06);
    // coming out of the plate, the first thing you see is the moon
    if (now.moon) { const far = aim.distanceTo(eye), look_ = aim.clone().sub(eye).normalize().lerp(uni.uSunDir.value, now.moon).normalize(); aim.copy(eye).addScaledVector(look_, far); }
    cam.position.copy(eye); cam.lookAt(aim); cam.rotateZ(-lean * 0.05 * speed); cam.fov = lerp(s('fov') + portrait * 16 + speed * 5, 7, (now.moon ?? 0) ** 3); cam.updateProjectionMatrix();
    uni.uCloud.value = Math.min(world.top * 0.36, eye.y - 190); uni.uTime.value = t;
    uni.uNameY.value = -scroll / h * 0.55; uni.uNameA.value = 1 - smooth((scroll / h - 0.25) / 0.5);
    key.position.copy(rider.root.position).addScaledVector(uni.uSunDir.value, 20); key.target = rider.root; key.color.copy(uni.uSun.value); key.intensity = uni.uPower.value * 1.15;
    lamp.position.copy(eye); lamp.target = rider.root; lamp.intensity = uni.uStars.value * 1.6;
    fill.color.copy(uni.uFill.value).lerp(uni.uLow.value, 0.35); fill.groundColor.copy(uni.uFill.value); fill.intensity = 0.35 + uni.uAmb.value * 0.85 + uni.uStars.value * 1.5;
    if (Math.floor(p * 20) !== envAt) { envAt = Math.floor(p * 20); relight(); }
    if (pulse >= 0) { pulse += dt / (plan ? 2.6 : 2); uni.uScan.value = 6 + 15000 * pulse ** 4; uni.uScanA.value = smooth((1 - pulse) / 0.25); uni.uPlan.value = plan; if (pulse >= 1) { pulse = -1; plan = uni.uScanA.value = uni.uPlan.value = 0; } }
    uni.uMirrorA.value = smooth((p - 0.74) / 0.06); water.visible = true;
    if (uni.uMirrorA.value > 0) reflect();
    post.render(scene, cam, { toSun: uni.uSunDir.value, power: 0.5 * swing, speed: reduced ? 0 : smooth(speed * 1.3), subject: rider.root.position, flood: now.flood });
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); // a first frame can be stamped before we asked for it
    last = now; t += dt; paint(dt);
    // Drop resolution rather than frames. If that doesn't help, the device is capping frames itself (battery saver), so put it back and stop.
    if (tried < 0 || document.hidden || ++frames < 20) return;
    slow += dt; if (frames < 80) return;
    const mean = slow / 60; frames = slow = 0;
    if (tried && mean > best * 0.88) { dpr = tried; tried = -1; size(); } else if (mean > 0.022 && dpr > 1) { best = mean; tried = dpr; dpr = Math.max(1, dpr * 0.8); size(); } else tried = 0;
  }
  function size() {
    w = innerWidth; h = canvas.clientHeight || innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.aspect = w / h;
    uni.uView.value.set(w * dpr, h * dpr, dpr * (h / 900) * 3); spray.material.uniforms.uH.value = h * dpr * 1.2; post.size(Math.round(w * dpr), Math.round(h * dpr)); mirror.setSize(Math.round(w * dpr / 2), Math.round(h * dpr / 2));
    drawName(name.image, w, h, Math.min(devicePixelRatio, 2)); name.dispose(); name.needsUpdate = true;
    if (!raf && !hidden) paint(0);
  }
  const run_ = () => { cancelAnimationFrame(raf); raf = 0; last = performance.now(); if (hidden) return; if (!paused && !document.hidden) raf = requestAnimationFrame(loop); else paint(0); };
  document.addEventListener('visibilitychange', run_);
  let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (innerWidth !== w || Math.abs((canvas.clientHeight || innerHeight) - h) > 90) size(); }, 120); });
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { ptr.x = e.clientX / w * 2 - 1; ptr.y = e.clientY / h * 2 - 1; }, { passive: true });
  dpr = Math.min(devicePixelRatio, small ? 1.5 : 1.75); size(); run_();
  return {
    go(v, y) { to = clamp(v, 0, 4); scroll = y; if (v > 0.25) others(); if (!raf && !hidden) paint(0); },
    jump(v, y) { to = j = clamp(v, 0, 4); scroll = y; if (!raf && !hidden) paint(0); },
    settle() { j = to; if (!raf && !hidden) paint(0); },
    // nothing to draw while a page of text covers everything
    hide(v) { if (v !== hidden) { hidden = v; run_(); } },
    pause(v) { paused = v; run_(); },
    scan(first) { if (reduced || paused) return; pulse = 0; plan = first ? 1 : 0; },
  };
}
