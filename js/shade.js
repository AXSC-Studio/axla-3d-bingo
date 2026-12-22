// 接する所の濃い影（焼き込みの板）。実際の影だけでは読みにくい足元と、舞台のきわに敷く
import { THREE, mkCanvas } from './lib.js';

let blobTex = null, stripTex = null;
const flat = (map, opacity) => new THREE.MeshBasicMaterial({ color: '#0c0306', alphaMap: map, transparent: true, opacity, depthWrite: false });

// 中心が濃く外へ消える楕円
export function blob(w, h, opacity = 0.75) {
  if (!blobTex) {
    const c = mkCanvas(128, 128), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, '#fff'); r.addColorStop(0.3, '#ddd'); r.addColorStop(0.65, '#555'); r.addColorStop(1, '#000');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(blobTex, opacity));
  m.name = 'blob';
  return m;
}

// 上の辺（+y）が濃く、下へ向かって消える帯。左右の端も丸める
export function strip(w, h, opacity = 0.75) {
  if (!stripTex) {
    const W = 512, H = 64, c = mkCanvas(W, H), g = c.getContext('2d');
    const v = g.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, '#fff'); v.addColorStop(0.18, '#bbb'); v.addColorStop(0.55, '#383838'); v.addColorStop(1, '#000');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    for (const [x0, x1] of [[0, 14], [W, W - 14]]) {
      const e = g.createLinearGradient(x0, 0, x1, 0);
      e.addColorStop(0, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = e; g.fillRect(Math.min(x0, x1), 0, 14, H);
    }
    stripTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(stripTex, opacity));
  m.name = 'strip';
  return m;
}

// 開き具合に合わせて出し入れする（毎回の行列更新で読むので、呼び出し側は何もしなくてよい）
export function showFrom(obj, popup, from) {
  const update = obj.updateMatrixWorld;
  obj.updateMatrixWorld = function (force) {
    this.visible = (popup.progress ?? 1) >= from;
    update.call(this, force);
  };
  return obj;
}
