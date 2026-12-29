import * as THREE from 'three';

// The scene is drawn in linear HDR. Its alpha channel carries metres from the camera: 0 = open sky, 1 = always in focus.
const RT = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
const LEVELS = 6;

export function createPost(renderer) {
  const main = new THREE.WebGLRenderTarget(1, 1, { ...RT, depthBuffer: true, samples: 4 }), rays = new THREE.WebGLRenderTarget(1, 1, RT);
  const down = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, RT)), up = down.slice(1).map(() => new THREE.WebGLRenderTarget(1, 1, RT));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const pass = (uniforms, body) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 v; ${body}` });

  const shrink = pass({ t: null, px: new THREE.Vector2() }, `uniform sampler2D t; uniform vec2 px; void main(){
    vec4 c = texture2D(t,v)*.5; c += (texture2D(t,v+px)+texture2D(t,v-px)+texture2D(t,v+px*vec2(1,-1))+texture2D(t,v+px*vec2(-1,1)))*.125; if(!(c.r+c.g+c.b<1e6)) c = vec4(0.,0.,0.,1.); gl_FragColor = min(c,vec4(vec3(40.),9e3)); }`);
  const grow = pass({ t: null, base: null, px: new THREE.Vector2() }, `uniform sampler2D t,base; uniform vec2 px; void main(){ vec3 c = vec3(0.);
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c += texture2D(t,v+px*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y)))/16.;
    gl_FragColor = vec4(mix(texture2D(base,v).rgb,c,.62),1.); }`);
  // Light shafts: walk toward the sun and count how much bright, unblocked sky is on the way.
  const shafts = pass({ t: null, sun: new THREE.Vector2(), aspect: 1 }, `uniform sampler2D t; uniform vec2 sun; uniform float aspect; void main(){
    vec2 s = (v-sun)*.92/36., q = v-s*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.0058)))); float w = 1.; vec4 sum = vec4(0.);
    for(int i=0;i<36;i++){ q -= s; if(q.x>0. && q.x<1. && q.y>0. && q.y<1.){ vec4 c = texture2D(t,q); float l = max(max(c.r,c.g),c.b); sum.rgb += c.rgb*min(max(l-1.6,0.),6.)/max(l,.01)*(1.-min(c.a,1.))*w; } sum.a += w; w *= .965; }
    gl_FragColor = vec4(sum.rgb/sum.a*exp(-length((v-sun)*vec2(aspect,1.))*1.1),1.); }`);
  // Focus, speed blur, shafts and bloom are added in linear light; ACES runs once, last.
  const finish = pass({ t: null, soft: null, bloom: null, rays: null, rayPower: 0, speed: 0, focus: new THREE.Vector2(0.5, 0.5), flood: new THREE.Vector4(), veil: new THREE.Vector4(), far: null }, `uniform vec4 flood,veil; uniform sampler2D t,soft,bloom,rays,far; uniform float rayPower,speed; uniform vec2 focus; void main(){
    vec4 c = texture2D(t,v); if(!(c.r+c.g+c.b<1e6)) c = vec4(0.,0.,0.,1.); vec2 r = v-focus; float k = speed*smoothstep(.16,.75,length(r));
    if(k>.02){ vec3 s = c.rgb; for(int i=1;i<7;i++) s += texture2D(t,v-r*k*.09*float(i)/6.).rgb; c.rgb = s/7.; }
    c.rgb = mix(c.rgb,texture2D(soft,v).rgb,smoothstep(1.5,2.5,c.a)*smoothstep(12.,5.,c.a)*.85);
    c.rgb = mix(c.rgb,texture2D(bloom,v).rgb,.085)+texture2D(rays,v).rgb*rayPower; c.rgb = mix(c.rgb,flood.rgb,flood.a); // a match cut happens while one colour fills the frame
    if(veil.a>0.){ vec2 q = 1.6/vec2(textureSize(far,0)); vec3 b = vec3(0.); for(int i=0;i<9;i++) b += texture2D(far,v+q*(vec2(i%3,i/3)-1.)).rgb/9.; c.rgb = mix(c.rgb,b,smoothstep(0.,.5,veil.a)); }
    gl_FragColor = vec4(c.rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = mix(gl_FragColor.rgb,veil.rgb,veil.a*.86);
    gl_FragColor.rgb += (fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.0058))))-.5)/255.; }`);

  const blit = (mat, to) => { quad.material = mat; renderer.setRenderTarget(to); renderer.render(quad, cam); };
  const sun = new THREE.Vector3(), at = new THREE.Vector3();
  return {
    size(w, h) { main.setSize(w, h); down.forEach((r, i) => r.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)))); up.forEach((r, i) => r.setSize(down[i].width, down[i].height)); rays.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); shafts.uniforms.aspect.value = w / h; },
    render(scene, view, { toSun, power, speed, subject, flood, veil }) {
      renderer.setRenderTarget(main); renderer.render(scene, view);
      let from = main;
      for (const r of down) { shrink.uniforms.t.value = from.texture; shrink.uniforms.px.value.set(1 / from.width, 1 / from.height); blit(shrink, r); from = r; }
      for (let i = LEVELS - 2; i >= 0; i--) { grow.uniforms.t.value = from.texture; grow.uniforms.base.value = down[i].texture; grow.uniforms.px.value.set(1 / from.width, 1 / from.height); blit(grow, up[i]); from = up[i]; }
      sun.copy(view.position).addScaledVector(toSun, 1000).project(view);
      const off = Math.max(Math.abs(sun.x), Math.abs(sun.y)), strength = sun.z < 1 ? power * Math.min(1, Math.max(0, (1.35 - off) / 0.4)) : 0;
      if (strength > 0) { shafts.uniforms.t.value = down[1].texture; shafts.uniforms.sun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5); blit(shafts, rays); }
      at.copy(subject).project(view);
      const u = finish.uniforms; u.t.value = main.texture; u.flood.value.set(...(flood ?? [0, 0, 0, 0])); u.veil.value.set(...veil); u.far.value = up[3].texture; u.soft.value = down[1].texture; u.bloom.value = from.texture; u.rays.value = rays.texture; u.rayPower.value = strength; u.speed.value = speed; u.focus.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
      blit(finish, null);
    },
  };
}
