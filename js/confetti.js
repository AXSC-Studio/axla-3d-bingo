// 紙吹雪の描画。紙片は全部 1 つの InstancedMesh（GPU のインスタンス描画）。位置・向き・色は confetti-plan.js の計画から毎フレーム決める。
// 紙片は、カメラの正面（距離 DIST）の板に、画面の正規化座標（-1〜1）で並べる。左右の黒い余白を含む全画面に出る。
import { THREE } from './lib.js';
import { COUNT, DURATION, confettiAt } from './confetti-plan.js';

const DIST = 8;            // カメラから紙片の板までの距離（世界）。近接面より遠く、紙の絵より手前
const FADE = 0.6;          // 終わりの、縮んで消える秒
const WIDE = 2.2, TALL = 0.55, DISC = 1.5;   // size に対する、長方形の幅・高さの比、円の直径の比

const VERT = `
attribute float aShape;
varying vec2 vUv; varying float vShape; varying vec3 vColor;
void main() {
  vUv = uv; vShape = aShape; vColor = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const FRAG = `
varying vec2 vUv; varying float vShape; varying vec3 vColor;
void main() {
  float a = 1.0;
  if (vShape > 0.5) a = 1.0 - smoothstep(0.44, 0.5, length(vUv - 0.5));
  if (a <= 0.0) discard;
  gl_FragColor = vec4(vColor, a);
}`;

export function buildConfetti(scene, camera) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const shapes = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) shapes[i] = confettiAt(i, 0).shape === 'circle' ? 1 : 0;
  geo.setAttribute('aShape', new THREE.InstancedBufferAttribute(shapes, 1));
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, alphaToCoverage: true });
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 50;
  mesh.visible = false;
  const base = new Map(), tmp = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const hex = confettiAt(i, 0).color;
    if (!base.has(hex)) base.set(hex, new THREE.Color(hex));
    mesh.setColorAt(i, base.get(hex));
  }
  scene.add(mesh);

  let t = -1;      // 開始からの秒（-1：止まっている）
  const mat4 = new THREE.Matrix4(), M = mat4.elements, E = camera.matrixWorld.elements;

  const draw = () => {
    camera.updateMatrixWorld();
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * DIST, halfW = halfH * camera.aspect;
    const rx = E[0], ry = E[1], rz = E[2], ux = E[4], uy = E[5], uz = E[6], bx = E[8], by = E[9], bz = E[10];
    const cx = E[12] - bx * DIST, cy = E[13] - by * DIST, cz = E[14] - bz * DIST;
    for (let i = 0; i < COUNT; i++) {
      const p = confettiAt(i, t);
      const k = p.alive && Math.abs(p.x) < 1.15 && p.y > -1.15 && p.y < 1.15 ? Math.min(1, (DURATION - t) / FADE) : 0;   // 画面の外は描かない
      const cs = Math.cos(p.rot), sn = Math.sin(p.rot), circle = p.shape === 'circle';
      const w = p.size * halfH * (circle ? DISC : WIDE) * k, f = Math.max(0.12, Math.abs(p.flip));
      const h = w * (circle ? 1 : TALL) * f;
      // 紙片の軸 a = 右 cos + 上 sin、b = -右 sin + 上 cos（列ごとに幅・高さをかける）
      M[0] = (rx * cs + ux * sn) * w; M[1] = (ry * cs + uy * sn) * w; M[2] = (rz * cs + uz * sn) * w; M[3] = 0;
      M[4] = (-rx * sn + ux * cs) * h; M[5] = (-ry * sn + uy * cs) * h; M[6] = (-rz * sn + uz * cs) * h; M[7] = 0;
      M[8] = bx; M[9] = by; M[10] = bz; M[11] = 0;
      const X = p.x * halfW, Y = p.y * halfH;
      M[12] = cx + rx * X + ux * Y; M[13] = cy + ry * X + uy * Y; M[14] = cz + rz * X + uz * Y; M[15] = 1;
      mesh.setMatrixAt(i, mat4);
      mesh.setColorAt(i, tmp.copy(base.get(p.color)).multiplyScalar(0.8 + 0.2 * Math.abs(p.flip)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  };

  return {
    start() { t = 0; mesh.visible = true; draw(); },
    update(dt) {
      if (t < 0) return;
      t += dt;
      if (t >= DURATION) { t = -1; mesh.visible = false; return; }
      draw();
    },
    active: () => t >= 0,
    t: () => t,
    // 画面（1280x720 上）での様子。alive：生きている枚数、visible：画面の中の枚数、meanY：生きている紙片の y の平均（px）、minX・maxX：x の範囲（px）
    stats() {
      if (t < 0) return { alive: 0, visible: 0, meanY: 0, minX: 0, maxX: 0, t: -1 };
      let alive = 0, visible = 0, sy = 0, minX = Infinity, maxX = -Infinity;
      for (let i = 0; i < COUNT; i++) {
        const p = confettiAt(i, t);
        if (!p.alive) continue;
        alive++; sy += (1 - p.y) * 360;
        const px = (p.x + 1) * 640; minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) visible++;
      }
      return { alive, visible, meanY: alive ? sy / alive : 0, minX, maxX, t };
    },
  };
}
