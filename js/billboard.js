// 画面（1280×720 上の点）と世界の座標の換算。カメラは固定なので、組み立て時に一度だけ使う。
import { THREE } from './lib.js';

const v = new THREE.Vector3(), fwd = new THREE.Vector3();

// 画面の点 (sx, sy) を通る視線が、高さ y の水平面に当たる世界の点と、カメラの正面方向の距離
export function groundAt(camera, sx, sy, y) {
  camera.updateMatrixWorld();
  camera.getWorldDirection(fwd);
  const dir = new THREE.Vector3(sx / 1280 * 2 - 1, 1 - sy / 720 * 2, 0.5).unproject(camera).sub(camera.position).normalize();
  const point = camera.position.clone().addScaledVector(dir, (y - camera.position.y) / dir.y);
  return { point, dist: point.clone().sub(camera.position).dot(fwd) };
}

// カメラの正面方向に dist 離れた所で、世界の長さ 1 が画面の何 px か
export const pxPerUnit = (camera, dist) => 720 / (2 * dist * Math.tan(camera.fov * Math.PI / 360));

// 世界の点 → 画面（1280×720 上）
export function toScreen(camera, p) {
  v.copy(p).project(camera);
  return [(v.x + 1) / 2 * 1280, (1 - v.y) / 2 * 720];
}

// 世界の点の並びの、画面上の外接矩形
export function boundsOf(camera, pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    const [x, y] = toScreen(camera, p);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// 世界の XY 面に立つ円（中心 c、半径 r）の、画面上の外接矩形
export function circleRect(camera, c, r) {
  const pts = [];
  for (let i = 0; i < 24; i++) pts.push(new THREE.Vector3(c.x + r * Math.cos(i * Math.PI / 12), c.y + r * Math.sin(i * Math.PI / 12), c.z));
  return boundsOf(camera, pts);
}
