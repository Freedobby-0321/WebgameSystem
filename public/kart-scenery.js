/** 트랙마다의 시간대(하늘·빛·안개·화면 색)와 큰 구조물. */
import * as THREE from './three.module.min.js';
import { fbm, noise } from './kart-fx.js?v=1';

/**
 * sun: 해가 있는 쪽, sunColor·sunPower: 햇빛, hemi: [하늘빛, 땅빛, 세기], sky: [위, 지평선], cloud: [그늘, 밝은 면],
 * fog: [색, 시작, 끝], hills: 먼 산 [아래, 위, 꼭대기, 안개], bloom·cut: 빛 번짐 세기와 문턱, gain·sat: 화면 색.
 * dim: 빛을 받지 않는 표지(출발선·화살표)의 밝기, ambient: 떠다니는 것.
 */
export const MOODS = {
  meadow: { time: '노을', sun: [0.45, 0.22, 0.87], sunColor: 0xff9a48, sunPower: 4.4, hemi: [0x9fb0ff, 0x8a6a30, 1.8], sky: [0x2c3f9c, 0xff9a55], cloud: [0x8a4a86, 0xffb488], glow: 0xffc070, fog: [0xf29a6c, 100, 580], hills: [0x3c6a58, 0x8a7a86, 0xfff0ee, 0xf2a98a], bloom: 0.4, cut: 1.3, gain: [1.08, 1, 0.95], sat: 1.18, dim: 0.95, ambient: 'petal' },
  beach: { time: '한낮', sun: [0.35, 0.8, 0.45], sunColor: 0xfff0d0, sunPower: 2.3, hemi: [0xbfe0ff, 0xc8a870, 1.6], sky: [0x0a6fe0, 0xbfeaff], cloud: [0x9fc0ea, 0xffffff], glow: 0xfff2cc, fog: [0xc8ecff, 150, 640], hills: [0x2f9a7a, 0x8ac0a8, 0xffffff, 0xc8ecff], bloom: 0.18, cut: 1.6, gain: [0.9, 0.92, 0.95], sat: 1.34, dim: 1, ambient: null },
  desert: { time: '황금빛 오후', sun: [-0.6, 0.4, 0.7], sunColor: 0xffc36a, sunPower: 3.3, hemi: [0xc8d4ff, 0xb07040, 1.8], sky: [0x2a72c8, 0xffd59a], cloud: [0xd09a80, 0xfff0d0], glow: 0xffd080, fog: [0xf0c48e, 110, 580], hills: [0xa85a32, 0xd89a62, 0xffe2b8, 0xf0c48e], bloom: 0.32, cut: 1.4, gain: [1.05, 1, 0.95], sat: 1.18, dim: 0.95, ambient: 'dust' },
  snow: { time: '새벽', sun: [-0.5, 0.25, 0.8], sunColor: 0xffb8c8, sunPower: 2.6, hemi: [0xa8c0ff, 0x8898c0, 2.1], sky: [0x1c2c6e, 0xf6b8c8], cloud: [0x5a5a9a, 0xffd0d8], glow: 0xffc8d8, fog: [0xc8bce0, 100, 540], hills: [0x4a5a90, 0x9aa8d0, 0xfff4fa, 0xc8bce0], aurora: 0.9, bloom: 0.42, cut: 1.2, gain: [1, 0.99, 1.06], sat: 1.12, dim: 0.9, ambient: 'snow' },
  city: { time: '밤', sun: [-0.5, 0.55, 0.65], sunColor: 0x9fb4ff, sunPower: 1.9, hemi: [0x8a9cff, 0x70309a, 2.1], sky: [0x03041a, 0x3a1670], cloud: [0x12103a, 0x5a2a8a], glow: 0x30386a, fog: [0x2a1458, 70, 440], hills: null, night: 1, bloom: 0.42, cut: 1.15, gain: [1.05, 1, 1.12], sat: 1.14, dim: 0.7, lamp: 16, ambient: null },
  volcano: { time: '붉은 황혼', sun: [0.6, 0.24, 0.6], sunColor: 0xff6a3a, sunPower: 3.2, hemi: [0x9a96e0, 0x7a3a20, 2.1], sky: [0x1a0a24, 0xff5a2a], cloud: [0x2a1420, 0xc0482a], glow: 0xff7a3a, fog: [0x8a3a30, 80, 480], hills: [0x2a1418, 0x4a2a30, 0xff7a2a, 0x8a3a30], bloom: 0.45, cut: 1.2, gain: [1, 0.99, 1], sat: 1.08, dim: 0.85, lamp: 6, ambient: 'ember' },
};

const lit = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
/** 1보다 밝은 색. 빛 번짐이 걸려 스스로 빛나 보인다. */
const hdr = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

/** 울퉁불퉁한 반원 바위·얼음 문. */
function roughArch(radius, tube, rough, seed) {
  const geo = new THREE.TorusGeometry(radius, tube, 10, 48, Math.PI);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const angle = Math.atan2(v.y, v.x);
    const [cx, cy] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const k = 1 + (fbm(v.x * 0.5 + seed, v.y * 0.5 + v.z * 0.7, 3) - 0.45) * rough;
    p.setXYZ(i, cx + (v.x - cx) * k, cy + (v.y - cy) * k, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 트랙의 큰 구조물. 같은 트랙은 모두에게 같은 모양이다.
 * 돌려주는 reserved에는 작은 풍경(나무·집)을 놓지 않는다. spin은 천천히 도는 것들이다.
 */
export function build({ id, group, points, limit, heightAt, random, sea }) {
  const n = points.length;
  const reserved = [];
  const spin = [];
  const along = (i) => {
    const p = points[((i % n) + n) % n];
    const q = points[(((i + 1) % n) + n) % n];
    return { p, a: Math.atan2(q[0] - p[0], q[1] - p[1]) };
  };
  const clear = (x, z) => Math.sqrt(points.reduce((min, p) => Math.min(min, (p[0] - x) ** 2 + (p[1] - z) ** 2), Infinity));
  const add = (geometry, material, [x, y, z], [sx, sy, sz] = [1, 1, 1], turn = 0, parent = group) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.y = turn;
    parent.add(m);
    return m;
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const ball = new THREE.SphereGeometry(1, 20, 14);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 12);
  const cone = new THREE.ConeGeometry(1, 1, 10);

  stands();
  arches();
  ({ meadow: balloons, beach: seaside, city: wheel })[id]?.();

  /** 출발 직선 양옆의 관중석. 다른 길에 닿는 칸은 뺀다. */
  function stands() {
    const seats = [];
    const steps = [lit(0xd9d2c4), lit(0xb9b2a8)];
    for (const side of [-1, 1]) for (let j = 2; j < 14; j += 1) {
      const { p, a } = along(j);
      for (let row = 0; row < 3; row += 1) {
        const out = limit + 3 + row * 1.6;
        const [x, z] = [p[0] - Math.cos(a) * out * side, p[1] + Math.sin(a) * out * side];
        if (clear(x, z) < limit + 2.4) continue;
        const y = heightAt(x, z);
        const step = add(box, steps[row % 2], [x, y + (row + 1) * 0.45, z], [1.6, (row + 1) * 0.9, 4.1], a);
        step.castShadow = step.receiveShadow = true;
        reserved.push({ x, z, room: 3.5 });
        for (let s = 0; s < 3; s += 1) seats.push([x + Math.sin(a) * (s - 1) * 1.3, y + (row + 1) * 0.9, z + Math.cos(a) * (s - 1) * 1.3]);
      }
    }
    if (!seats.length) return;
    const bodies = new THREE.InstancedMesh(tube, lit(0xffffff), seats.length);
    const heads = new THREE.InstancedMesh(ball, lit(0xf1c7a0), seats.length);
    const o = new THREE.Object3D();
    const color = new THREE.Color();
    seats.forEach(([x, y, z], i) => {
      const hop = random() * 0.18;
      o.position.set(x, y + 0.33 + hop, z); o.scale.set(0.24, 0.62, 0.24); o.updateMatrix(); bodies.setMatrixAt(i, o.matrix);
      o.position.y = y + 0.8 + hop; o.scale.setScalar(0.2); o.updateMatrix(); heads.setMatrixAt(i, o.matrix);
      bodies.setColorAt(i, color.setHSL(random(), 0.5, 0.52));
    });
    bodies.frustumCulled = heads.frustumCulled = false;
    group.add(bodies, heads);
  }

  /** 길 위를 지나는 문. 다리가 다른 길에 닿는 곳에는 세우지 않는다. */
  function arches() {
    const style = {
      desert: { every: 34, radius: limit + 2.2, shape: () => roughArch(limit + 2.2, 1.7, 1.1, 3), material: () => lit(0xc97a45) },
      snow: { every: 26, radius: limit + 1.6, shape: () => roughArch(limit + 1.6, 0.9, 1.3, 9), material: () => lit(0xbfe8ff, { emissive: 0x2a7aa8 }) },
      city: { every: 9, radius: limit + 1.2, shape: () => new THREE.TorusGeometry(limit + 1.2, 0.26, 8, 48, Math.PI), material: (k) => hdr(k % 2 ? 0x14d8ff : 0xff2b9a, 2.2) },
      volcano: { every: 30, radius: limit + 2, shape: () => roughArch(limit + 2, 1.5, 1.2, 17), material: () => lit(0x3a2a2e, { emissive: 0x2a0800 }), core: () => hdr(0xff5a14, 2) },
    }[id];
    if (!style) return;
    const geometry = style.shape();
    const inner = style.core ? new THREE.TorusGeometry(style.radius - 1.35, 0.14, 6, 48, Math.PI) : null;
    for (let i = 24, k = 0; i < n - 8; i += style.every, k += 1) {
      const { p, a } = along(i);
      const legs = [-1, 1].map((side) => [p[0] - Math.cos(a) * style.radius * side, p[1] + Math.sin(a) * style.radius * side]);
      if (legs.some(([x, z]) => clear(x, z) < limit)) continue;
      const at = [p[0], heightAt(p[0], p[1]), p[1]];
      const arch = add(geometry, style.material(k), at, [1, 1, 1], a);
      arch.castShadow = id !== 'city';
      if (inner) add(inner, style.core(), at, [1, 1, 1], a);
      for (const [x, z] of legs) reserved.push({ x, z, room: 3 });
    }
    if (id !== 'city') return;
    // 벽 위를 따라 달리는 빛줄
    for (const side of [-1, 1]) {
      const position = [];
      const corner = (i, up) => {
        const { p, a } = along(i);
        const [x, z] = [p[0] - Math.cos(a) * side * (limit - 0.1), p[1] + Math.sin(a) * side * (limit - 0.1)];
        return [x, heightAt(x, z) + up, z];
      };
      for (let i = 0; i < n; i += 1) {
        const [a, b, c, d] = [corner(i, 1.1), corner(i, 1.24), corner(i + 1, 1.1), corner(i + 1, 1.24)];
        position.push(...a, ...b, ...c, ...b, ...d, ...c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      const material = hdr(side < 0 ? 0x14d8ff : 0xff2b9a, 1.5);
      material.side = THREE.DoubleSide;
      add(geo, material, [0, 0, 0]);
    }
  }

  /** 초원: 열기구. */
  function balloons() {
    for (let k = 0; k < 9; k += 1) {
      const p = points[Math.floor(random() * n)];
      const balloon = new THREE.Group();
      add(ball, lit([0xff5a4a, 0x3f8ff5, 0xffc21a, 0xff6fae, 0x35b84a][k % 5]), [0, 0, 0], [5, 6, 5], 0, balloon);
      add(ball, lit(0xffffff), [0, 0, 0], [5.06, 1.5, 5.06], 0, balloon);
      add(box, lit(0x8a5a36), [0, -8.4, 0], [1.8, 1.4, 1.8], 0, balloon);
      balloon.position.set(p[0] + (random() - 0.5) * 140, 26 + random() * 30, p[1] + (random() - 0.5) * 140);
      group.add(balloon);
      spin.push({ object: balloon, bob: 1.2, base: balloon.position.y, phase: random() * 6 });
    }
  }

  /** 해변: 등대와 돛단배. */
  function seaside() {
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    const somewhere = (from, to) => {
      for (let tries = 0; tries < 400; tries += 1) {
        const x = Math.min(...xs) - 120 + random() * (Math.max(...xs) - Math.min(...xs) + 240);
        const z = Math.min(...zs) - 120 + random() * (Math.max(...zs) - Math.min(...zs) + 240);
        const near = clear(x, z);
        if (near > from && near < to) return [x, z];
      }
      return null;
    };
    const land = somewhere(limit + 14, limit + 30);
    if (land) {
      const [x, z] = land;
      const y = heightAt(x, z);
      for (let k = 0; k < 5; k += 1) add(tube, lit(k % 2 ? 0xe8453c : 0xffffff), [x, y + 3 + k * 5.4, z], [3.4 - k * 0.35, 5.4, 3.4 - k * 0.35]);
      add(ball, hdr(0xffe9a0, 2.4), [x, y + 30, z], [2, 2, 2]);
      add(cone, lit(0xe8453c), [x, y + 33.4, z], [3, 3, 3]);
      reserved.push({ x, z, room: 8 });
    }
    if (!sea) return;
    for (let k = 0; k < 7; k += 1) {
      const spot = somewhere(limit + sea.from + 10, limit + sea.from + 90);
      if (!spot) continue;
      const boat = new THREE.Group();
      add(box, lit(0xffffff), [0, 0.6, 0], [2.6, 1.2, 7], 0, boat);
      add(box, lit(0x8a5a36), [0, 5, 0], [0.25, 8, 0.25], 0, boat);
      add(cone, lit([0xff5a5f, 0xffc23a, 0x3f8ff5][k % 3]), [0, 5.4, 1.4], [0.2, 7, 2.6], 0, boat);
      boat.position.set(spot[0], sea.y, spot[1]);
      boat.rotation.y = random() * 6;
      group.add(boat);
      spin.push({ object: boat, bob: 0.25, base: sea.y, phase: random() * 6 });
    }
  }

  /** 네온 시티: 도는 대관람차. */
  function wheel() {
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    const [x, z] = [(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...zs) + 60];
    const ring = new THREE.Group();
    ring.position.set(x, 34, z);
    const rim = new THREE.TorusGeometry(30, 0.5, 8, 72);
    add(rim, hdr(0xff2b9a, 2), [0, 0, 0], [1, 1, 1], 0, ring);
    add(rim, hdr(0x14d8ff, 1.8), [0, 0, 0], [0.72, 0.72, 1], 0, ring);
    for (let k = 0; k < 12; k += 1) {
      const a = k / 12 * Math.PI * 2;
      add(box, hdr(0x7a6aff, 1.2), [0, 0, 0], [0.35, 60, 0.35], 0, ring).rotation.z = a / 2;
      add(ball, hdr(noise(k, 1) > 0.5 ? 0xffd21e : 0x8fffd0, 2.2), [Math.cos(a) * 30, Math.sin(a) * 30, 0], [1.6, 1.6, 1.6], 0, ring);
    }
    group.add(ring);
    for (const side of [-1, 1]) add(box, lit(0x4a4f8c), [x + side * 9, 16, z + 1], [1.6, 40, 1.6]).rotation.z = side * 0.48;
    spin.push({ object: ring, turn: 0.08 });
    reserved.push({ x, z, room: 34 });
  }

  return { reserved, spin };
}
