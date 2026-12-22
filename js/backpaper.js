// 紙の裏に貼る色紙（深緑に金の小紋と繊維）。寝た紙の裏が無地の影絵に見えないようにする。
// cut.js が back を持つ紙の裏に使う。模様の座標は形の局所座標（世界の長さ）で、どの部品でも同じ細かさ。
import { THREE, rng, mkCanvas } from './lib.js';
import { paperMaterial, colorTexture } from './paper.js';

export const BACK_TILE = 1.6;   // 地図1枚が覆う世界の長さ
const SIZE = 512, TAU = Math.PI * 2;

function star(c, x, y, r, inner, n, rot = 0) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / n, q = i % 2 ? r * inner : r;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
}

let mat = null;
export function backMaterial() {
  if (mat) return mat;
  const cv = mkCanvas(SIZE, SIZE), c = cv.getContext('2d'), R = rng(8811);
  c.fillStyle = '#1b5840';
  c.fillRect(0, 0, SIZE, SIZE);
  // 端をまたぐ模様は反対側にも描く
  const wrap = (x, y, fn) => {
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) fn(x + dx, y + dy);
  };
  // 斜めの格子（金の細い線）
  c.strokeStyle = 'rgba(231,188,90,.34)';
  c.lineWidth = 2.4;
  for (let k = -4; k <= 8; k++) {
    c.beginPath(); c.moveTo(k * 128, 0); c.lineTo(k * 128 + SIZE, SIZE); c.stroke();
    c.beginPath(); c.moveTo(k * 128, 0); c.lineTo(k * 128 - SIZE, SIZE); c.stroke();
  }
  // 交点の小さな星と、升目の中の雪ともみ
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const x = i * 64, y = j * 64, m = (i + j) % 2;
      if (m) continue;
      wrap(x, y, (px, py) => {
        if (i % 2 === 0) {
          c.fillStyle = '#e9c66f';
          star(c, px, py, 10, 0.3, 4);
          c.fillStyle = 'rgba(251,231,176,.8)';
          c.beginPath(); c.arc(px, py, 2.4, 0, TAU); c.fill();
        } else {
          c.fillStyle = 'rgba(214,236,222,.55)';
          star(c, px, py, 8, 0.36, 6);
        }
      });
    }
  }
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      wrap(i * 128 + 64, j * 128, (x, y) => {
        c.fillStyle = (i + j) % 2 ? 'rgba(120,205,150,.55)' : 'rgba(231,188,90,.62)';
        for (let k = 0; k < 3; k++) {
          const w = 8 + k * 4, t = y - 14 + k * 8;
          c.beginPath(); c.moveTo(x, t - 5); c.lineTo(x + w, t + 8); c.lineTo(x - w, t + 8); c.closePath(); c.fill();
        }
        c.fillRect(x - 2, y + 10, 4, 6);
      });
    }
  }
  // 紙の繊維
  for (let i = 0; i < 5200; i++) {
    const x = R() * SIZE, y = R() * SIZE, a = R() * TAU, l = 2 + R() * 7;
    c.strokeStyle = R() < 0.5 ? 'rgba(225,250,232,.20)' : 'rgba(0,16,9,.26)';
    c.lineWidth = 0.8 + R();
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  const map = colorTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  mat = paperMaterial({ map, rough: 0.9, grain: 0.6, tone: 0.5 });
  // 表紙の影の中でも地の色が読めるように、少しだけ自分で光らせる
  mat.emissiveMap = map;
  mat.emissive = new THREE.Color('#ffffff');
  mat.emissiveIntensity = 0.12;
  return mat;
}
