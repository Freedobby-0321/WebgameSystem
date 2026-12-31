/** 카트 레이싱 화면의 프로시저널 노이즈 · 하늘 · 산 · 나뭇잎 · 입자. 그림 파일 없이 코드로 만든다. */
import * as THREE from './three.module.min.js';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const mix = (a, b, t) => a + (b - a) * t;
/** period를 주면 가장자리가 이어지는(타일) 값 노이즈. */
export function noise(x, y, period = 0) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  const w = (v) => (period ? ((v % period) + period) % period : v);
  const xf = x - xi; const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
  return mix(mix(hash(w(xi), w(yi)), hash(w(xi + 1), w(yi)), u), mix(hash(w(xi), w(yi + 1)), hash(w(xi + 1), w(yi + 1)), u), v);
}
export function fbm(x, y, octaves = 4, period = 0) {
  let sum = 0; let amp = 0.5; let f = 1;
  for (let i = 0; i < octaves; i += 1) { sum += noise(x * f, y * f, period * f) * amp; f *= 2; amp *= 0.5; }
  return sum;
}

function paint(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const linear = (t) => { t.colorSpace = THREE.NoColorSpace; return t; };
const gray = (size, value) => linear(paint(size, (g) => {
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const v = Math.max(0, Math.min(255, value(x / size, y / size) * 255));
    img.data.set([v, v, v, 255], (y * size + x) * 4);
  }
  g.putImageData(img, 0, 0);
}));
/** 아스팔트: 고운 자갈 알갱이 + 얼룩. 색에 곱해서 쓴다. */
export const asphaltMap = () => gray(256, (u, v) => {
  const grain = noise(u * 128, v * 128, 128);
  const blotch = fbm(u * 6, v * 6, 4, 6);
  return 0.86 + blotch * 0.24 + (grain - 0.5) * 0.22 + (grain > 0.88 ? 0.1 : 0);
});
/** 풀밭: 짧은 풀잎 획 + 큰 얼룩. */
/** 모래·눈·포장 바닥: 아스팔트보다 옅은 알갱이와 얼룩. */
export const sandMap = () => gray(256, (u, v) => 0.9 + fbm(u * 5, v * 5, 4, 5) * 0.16 + (noise(u * 96, v * 96, 96) - 0.5) * 0.1);
export const grassMap = () => linear(paint(256, (g, size) => {
  g.fillStyle = '#eeeeee'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 4200; i += 1) {
    const x = hash(i, 1) * size; const y = hash(i, 2) * size; const v = 196 + hash(i, 3) * 59;
    g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.4;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + (hash(i, 4) - 0.5) * 5, y + oy - 3 - hash(i, 5) * 6); g.stroke();
    }
  }
}));

export function makeSky(sunDir) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, // 물체 뒤에 그려 보이는 화소만 계산한다
    uniforms: { high: { value: new THREE.Color(0x1f7fe0) }, low: { value: new THREE.Color(0xcfeeff) }, sunDir: { value: sunDir }, time: { value: 0 }, cloudDark: { value: new THREE.Color(0.66,0.74,0.88) }, cloudLit: { value: new THREE.Color(1,0.98,0.95) }, sunColor: { value: new THREE.Color(1.0,0.85,0.55) }, night: { value: 0 }, aurora: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 high, low, sunDir, cloudDark, cloudLit, sunColor; uniform float night, aurora; uniform float time; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0, a=0.533; for(int i=0;i<4;i++){ s+=n(p)*a; p=p*2.03+17.0; a*=0.5; } return s; }
      void main(){
        vec3 v = normalize(d);
        vec3 c = mix(low, high, pow(clamp(v.y*2.0, 0.0, 1.0), 0.75));
        float s = max(dot(v, normalize(sunDir)), 0.0);
        c += sunColor * (pow(s, 900.0)*9.0 + pow(s, 40.0)*0.6 + pow(s, 5.0)*0.28);
        if (night > 0.0 && v.y > 0.02) { vec2 q = v.xz/(v.y+0.4)*220.0; float st = h(floor(q)); c += vec3(step(0.992, st) * smoothstep(0.5, 0.1, length(fract(q)-0.5)) * 2.5) * night; }
        if (v.y > 0.0) {
          vec2 p = v.xz / (v.y + 0.12) * 1.35 + time * 0.006;
          float k = fbm(p);
          float cover = smoothstep(0.50, 0.74, k) * smoothstep(0.0, 0.12, v.y);
          float lit = clamp((k - fbm(p + normalize(sunDir).xz * 0.12)) * 4.0 + 0.6, 0.0, 1.0);
          c = mix(c, mix(cloudDark, cloudLit, lit), cover);
        }
        if (aurora > 0.0 && v.y > 0.05) {
          float x = atan(v.x, v.z) * 3.0;
          float wave = 0.3 + 0.09 * sin(x * 1.3 + time * 0.25) + 0.06 * n(vec2(x * 2.0, time * 0.12));
          float band = smoothstep(0.0, 0.03, v.y - wave) * smoothstep(0.34, 0.0, v.y - wave);
          c += mix(vec3(0.1,0.95,0.6), vec3(0.45,0.3,1.0), clamp((v.y - wave) * 4.0, 0.0, 1.0)) * band * (0.35 + 0.65 * n(vec2(x * 9.0 + time * 0.3, 1.0))) * aurora;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), material);
  mesh.frustumCulled = false; mesh.renderOrder = 10;
  return mesh;
}

/** 노이즈로 솟은 산줄기(두 겹). 멀수록 안개 색에 섞인다. colors: [아래, 위, 눈·꼭대기, 안개] */
export function mountains(cx, cz, radius, colors, snowLine = 62) {
  const group = new THREE.Group();
  const [low, high, cap, haze] = colors.map((c) => new THREE.Color(c));
  for (const [r, height, mixHaze, seed] of [[radius * 1.02, 46, 0.22, 3], [radius * 1.35, 100, 0.5, 11]]) {
    const around = 360; const up = 8; const pos = []; const col = []; const index = [];
    for (let i = 0; i <= around; i += 1) {
      const a = i / around * Math.PI * 2; const [sx, sz] = [Math.sin(a), Math.cos(a)];
      const peak = height * (0.25 + 1.5 * Math.pow(fbm(sx * 5 + seed, sz * 5 + seed, 5), 1.6));
      for (let k = 0; k <= up; k += 1) {
        const t = k / up; const rr = r + t * peak * 0.7 + (fbm(sx * 30 + k, sz * 30 + seed, 3) - 0.5) * 14;
        pos.push(cx + sx * rr, t * peak - 4, cz + sz * rr);
        const c = low.clone().lerp(high, t);
        if (seed === 11 && t * peak > snowLine + noise(i * 0.4, k) * 16) c.copy(cap);
        c.multiplyScalar(0.82 + fbm(i * 0.12, k * 0.9 + seed, 3) * 0.38).lerp(haze, mixHaze);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < around; i += 1) for (let k = 0; k < up; k += 1) {
      const a = i * (up + 1) + k; const b = a + up + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(index);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
  }
  return group;
}

/** 울퉁불퉁한 나뭇잎 덩어리. 아래는 어둡고 위는 밝다. */
export function canopy() {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position; const col = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 3.1 + v.y * 1.7 + 9, v.z * 3.1 - v.y * 2.3 + 4, 4);
    v.multiplyScalar(0.72 + n * 0.62);
    p.setXYZ(i, v.x, v.y, v.z);
    const s = 0.72 + Math.max(0, v.y + 0.5) * 0.34 + (noise(v.x * 9, v.z * 9 + v.y * 7) - 0.5) * 0.5;
    col.push(s, s, s);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // 면마다 꺾여 보이지 않게 가운데에서 바깥을 향하는 법선을 쓴다.
  const normal = geo.attributes.normal;
  for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i).normalize(); normal.setXYZ(i, v.x, v.y, v.z); }
  return geo;
}

/** 입자 한 묶음 = 그리기 호출 1번. */
export class Particles {
  constructor(count, additive) {
    this.count = count; this.next = 0;
    this.items = Array.from({ length: count }, () => ({ life: 0 }));
    const geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['tint', 4], ['psize', 1], ['spin', 1]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage));
    const sprite = paint(128, (g, s) => {
      const img = g.createImageData(s, s);
      for (let y = 0; y < s; y += 1) for (let x = 0; x < s; x += 1) {
        const d = Math.hypot(x - s / 2, y - s / 2) / (s / 2);
        let a = Math.max(0, 1 - d);
        a = additive ? Math.pow(a, 1.7) : Math.min(1, a * 1.6) * (0.35 + fbm(x / 18, y / 18, 4) * 1.1);
        img.data.set([255, 255, 255, Math.min(255, a * 255)], (y * s + x) * 4);
      }
      g.putImageData(img, 0, 0);
    });
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: sprite }, scale: { value: 600 }, power: { value: additive ? 2.6 : 1 } },
      vertexShader: 'attribute vec4 tint; attribute float psize; attribute float spin; uniform float scale; varying vec4 c; varying float r; void main(){ c=tint; r=spin; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(psize*scale/-mv.z, 220.0); mv.xyz*=max(0.5, 1.0-psize*1.2/length(mv.xyz)); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; uniform float power; varying vec4 c; varying float r; void main(){ vec2 p=gl_PointCoord-0.5; if(dot(p,p)>0.25) discard; p=mat2(cos(r),-sin(r),sin(r),cos(r))*p+0.5; float a=texture2D(map,p).a*c.a; if(a<0.01) discard; gl_FragColor=vec4(c.rgb*power,a);\n#include <colorspace_fragment>\n}',
    }));
    this.points.frustumCulled = false;
  }
  emit(o) {
    const p = this.items[this.next]; this.next = (this.next + 1) % this.count;
    Object.assign(p, { vx: 0, vy: 0, vz: 0, grow: 0, gravity: 0, drag: 1, alpha: 1, size: 1, spin: Math.random() * 6, turn: (Math.random() - 0.5) * 2 }, o, { total: o.life, color: new THREE.Color(o.color) });
  }
  step(dt) {
    const { position, tint, psize, spin } = this.points.geometry.attributes;
    this.items.forEach((p, i) => {
      if (p.life > 0) p.life -= dt;
      if (p.life <= 0) { psize.array[i] = 0; tint.array[i * 4 + 3] = 0; return; }
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.spin += p.turn * dt;
      const k = p.life / p.total;
      position.array.set([p.x, p.y, p.z], i * 3);
      tint.array.set([p.color.r, p.color.g, p.color.b, p.alpha * Math.min(1, k * 1.8)], i * 4);
      psize.array[i] = p.size * (1 + p.grow * (1 - k));
      spin.array[i] = p.spin;
    });
    position.needsUpdate = tint.needsUpdate = psize.needsUpdate = spin.needsUpdate = true;
  }
}
