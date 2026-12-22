// 灯り（電球、窓、ランタン、赤い鼻）。色を 2.2 倍してブルームの境目 1.15 を超えさせる。影は落とさない。
//   glow(parent, { x, y, z, r, color, n, phi }) → mesh    r は半径。明るさ 0.78 + 0.22·sin(2π·n·t/10 + phi)
//   追加の任意指定: w, h（四角い灯り。指定すると r は使わない）、gain（倍率。既定 2.2）
//   updateGlows(t) は main.js の tick が毎フレーム呼ぶ（t は経過秒）。流れる列は phi = -i·2π/3、n は整数。
import { THREE } from './lib.js';

const geos = new Map(), mats = new Map();

const geo = (key, make) => geos.get(key) || geos.set(key, make()).get(key);

export function glow(parent, { x = 0, y = 0, z = 0, r = 0.06, w, h, color = '#ffe6a8', n = 15, phi = 0, gain = 2.2 } = {}) {
  const key = [color, n, phi.toFixed(5), gain].join('|');
  let m = mats.get(key);
  if (!m) {
    m = { mat: new THREE.MeshBasicMaterial({ color }), base: new THREE.Color(color), n, phi, gain };
    mats.set(key, m);
  }
  const g = w && h
    ? geo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h))
    : geo(`s${r}`, () => new THREE.SphereGeometry(r, 14, 10));
  const mesh = new THREE.Mesh(g, m.mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.glow = true;
  parent.add(mesh);
  return mesh;
}

export function updateGlows(t) {
  for (const m of mats.values()) {
    const b = 0.78 + 0.22 * Math.sin((2 * Math.PI * m.n * t) / 10 + m.phi);
    m.mat.color.copy(m.base).multiplyScalar(m.gain * b);
  }
}
