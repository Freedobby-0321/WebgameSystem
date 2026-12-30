/**
 * 장면을 다 그린 뒤의 화면 처리: 빛 번짐 · 색 보정 · 가장자리 어둡게 · 부스터 방사 흐림.
 * "효과 낮음"에서는 빛 번짐과 계단 현상 줄이기를 끄고 색 보정만 한다(색은 두 설정이 같아 보인다).
 */
import * as THREE from './three.module.min.js';

const vertex = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });

export function makePost(renderer) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const stage = new THREE.Scene();
  stage.add(quad);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const main = target();
  const levels = [4, 8, 16].map((d) => ({ d, a: target(), b: target() }));
  const bright = pass(`uniform sampler2D map; uniform float cut; varying vec2 u;
    void main(){ vec3 c = min(texture2D(map,u).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(cut, cut + 0.6, l), 1.0); }`,
  { map: { value: null }, cut: { value: 1.2 } });
  const blur = pass(`uniform sampler2D map; uniform vec2 by; varying vec2 u;
    void main(){ float w[5]; w[0]=0.227; w[1]=0.195; w[2]=0.122; w[3]=0.054; w[4]=0.016;
      vec3 c = texture2D(map,u).rgb * w[0];
      for (int i=1;i<5;i++) { vec2 o = by * float(i) * 1.4; c += (texture2D(map,u+o).rgb + texture2D(map,u-o).rgb) * w[i]; }
      gl_FragColor = vec4(c, 1.0); }`, { map: { value: null }, by: { value: new THREE.Vector2() } });
  const last = pass(`
    uniform sampler2D map, g0, g1, g2; uniform float strength, rush, sat; uniform vec3 gain; varying vec2 u;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    void main(){
      vec2 d = u - vec2(0.5, 0.54);
      vec3 c = texture2D(map,u).rgb;
      if (rush > 0.01) {   // 가운데(내 카트)는 또렷하게 두고 가장자리만 끌린다
        float k = smoothstep(0.24, 0.66, length(d)) * rush; vec3 s = vec3(0.0);
        for (int i=0;i<8;i++) s += texture2D(map, u - d * float(i) * 0.006 * k).rgb;
        c = s / 8.0;
      }
      if (strength > 0.0) c += (texture2D(g0,u).rgb*0.55 + texture2D(g1,u).rgb*0.75 + texture2D(g2,u).rgb*0.9) * strength;
      c = aces(c * gain);
      c = mix(vec3(dot(c, vec3(0.2126,0.7152,0.0722))), c, sat);
      c *= 1.0 - dot(d,d) * 0.45;
      gl_FragColor = vec4(pow(max(c, 0.0), vec3(1.0/2.2)), 1.0);
    }`, { map: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null }, strength: { value: 0 }, rush: { value: 0 }, sat: { value: 1.15 }, gain: { value: new THREE.Vector3(1, 1, 1) } });
  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(stage, flat); };
  const size = new THREE.Vector2();
  let sized = '';
  let high = true;
  let bloom = 0.4;
  return {
    /** 트랙의 시간대에 맞춘 값. */
    grade(mood) {
      bloom = mood.bloom;
      bright.uniforms.cut.value = mood.cut;
      last.uniforms.sat.value = mood.sat;
      last.uniforms.gain.value.fromArray(mood.gain);
    },
    quality(on) {
      high = on;
      const samples = on ? 2 : 0;
      if (main.samples !== samples) { main.samples = samples; main.dispose(); sized = ''; }
    },
    render(scene, camera, rush) {
      renderer.getDrawingBufferSize(size);
      if (sized !== size.x + 'x' + size.y) {
        sized = size.x + 'x' + size.y;
        main.setSize(size.x, size.y);
        for (const l of levels) for (const t of [l.a, l.b]) t.setSize(Math.max(1, size.x / l.d | 0), Math.max(1, size.y / l.d | 0));
      }
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      if (high) {
        let source = main.texture;
        levels.forEach((l, i) => {
          if (!i) { bright.uniforms.map.value = source; draw(bright, l.a); source = l.a.texture; }
          blur.uniforms.map.value = source; blur.uniforms.by.value.set(1 / l.b.width, 0); draw(blur, l.b);
          blur.uniforms.map.value = l.b.texture; blur.uniforms.by.value.set(0, 1 / l.a.height); draw(blur, l.a);
          source = l.a.texture;
          last.uniforms['g' + i].value = l.a.texture;
        });
      }
      last.uniforms.strength.value = high ? bloom : 0;
      last.uniforms.rush.value = high ? rush : 0;
      last.uniforms.map.value = main.texture;
      draw(last, null);
    },
  };
}
