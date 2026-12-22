// 降る雪。紙吹雪のような小さな白い粒（Points 1 つ）。落ちた粒は上から戻るので、数は変わらない。
import { THREE, mkCanvas, rng } from './lib.js';

const COUNT = 160;
const BOX = { x0: -6.0, x1: 6.0, y0: 0.6, y1: 8.6, z0: -1.2, z1: 1.6 };   // 降る範囲（世界座標）

export function buildSnow(scene) {
  const r = rng(77);
  const pos = new Float32Array(COUNT * 3), vy = new Float32Array(COUNT), ph = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = BOX.x0 + r() * (BOX.x1 - BOX.x0);
    pos[i * 3 + 1] = BOX.y0 + r() * (BOX.y1 - BOX.y0);
    pos[i * 3 + 2] = BOX.z0 + r() * (BOX.z1 - BOX.z0);
    vy[i] = 0.95 + r() * 0.6;
    ph[i] = r() * 6.283;
  }
  // 丸い、ふちのやわらかい粒
  const c = mkCanvas(32, 32), g = c.getContext('2d'), grad = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.55, 'rgba(255,255,255,.9)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: tex, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false, color: '#f4f8f4', fog: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  scene.add(pts);

  let t = 0;
  return {
    count: () => COUNT,
    positions: () => pos,
    checksum() { let s = 0; for (let i = 0; i < pos.length; i++) s += pos[i]; return s; },
    update(dt) {
      t += dt;
      for (let i = 0; i < COUNT; i++) {
        let y = pos[i * 3 + 1] - vy[i] * dt;
        if (y < BOX.y0) y += BOX.y1 - BOX.y0;
        pos[i * 3 + 1] = y;
        pos[i * 3] += Math.sin(t * 1.3 + ph[i]) * 0.32 * dt;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
