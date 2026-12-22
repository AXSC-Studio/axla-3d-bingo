// 数字立て：細長い厚紙の台に、円盤の厚みの溝（スロット）を並べ、円盤を差し込んで立てる。履歴の 10 個と右の大きな円盤が共用する。
// 台の原点は上面の中央（上が +y、手前が +z）。円盤の面は z=0 の面に立つ。単位は世界の長さ。
import { THREE, mkCanvas, rng } from './lib.js';
import { paperMaterial, colorTexture } from './paper.js';
import { toScreen } from './billboard.js';

const GOLD = '#e7bc5a', GOLD_L = '#f3cf7a', GOLD_D = '#9a6c25';
export const GREEN = '#14452f', RED = '#8e1b24';       // 台の厚紙の色（履歴は緑、右の円盤は赤）

// 手前の面の絵：厚紙の地に、金の細い線と、溝ごとの小さな飾り
function frontTexture(paper, w, h, slots, pitch) {
  const W = Math.min(2048, Math.round(w / h * 64)), H = Math.round(W * h / w), r = rng(5), g = mkCanvas(W, H);
  const c = g.getContext('2d');
  c.fillStyle = paper; c.fillRect(0, 0, W, H);
  for (let i = 0; i < W / 3; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.10)'; c.fillRect(r() * W, r() * H, 2 + r() * 8, 1 + r()); }
  c.strokeStyle = GOLD; c.lineWidth = Math.max(1.5, H * 0.045);
  for (const y of [0.3, 0.84]) { c.beginPath(); c.moveTo(H * 0.2, H * y); c.lineTo(W - H * 0.2, H * y); c.stroke(); }
  c.fillStyle = GOLD_L;
  for (let i = 0; i < slots; i++) {
    const x = W / 2 + (i - (slots - 1) / 2) * pitch / w * W, y = H * 0.57, s = H * 0.13;
    c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fill();
  }
  return colorTexture(g);
}

// 台の下に落ちる、やわらかい影（紙の台が床に載っている感じ）
function groundShadow(w, d) {
  const g = mkCanvas(256, 64), c = g.getContext('2d');
  c.filter = 'blur(10px)'; c.fillStyle = 'rgba(0,0,0,.85)'; c.fillRect(34, 16, 188, 32);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.25, d * 2.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(g), transparent: true, depthWrite: false, opacity: 0.7, fog: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

// name：scene.getObjectByName で拾える名前。slots 個の溝を pitch ごとに並べる。height・depth は台の高さと奥行き、slotW は溝の幅
export function buildStand({ name, paper, slots, pitch, height, depth, slotW, pad }) {
  const w = slots * pitch + 2 * pad, group = new THREE.Group();
  group.name = name;
  const side = paperMaterial({ color: paper, rough: 0.9 }), top = paperMaterial({ color: paper, rough: 0.9, tone: 0.6 });
  const front = paperMaterial({ map: frontTexture(paper, w, height, slots, pitch), rough: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, height, depth), [side, side, top, side, front, side]);
  body.position.y = -height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  // 上面の金の縁（手前と奥）と、溝（濃い緑の細い切れ込み）
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.4, metalness: 0.85 });
  const slot = new THREE.MeshStandardMaterial({ color: '#04100a', roughness: 1 });
  const trim = height * 0.13;
  for (const z of [depth / 2 - trim / 2, -depth / 2 + trim / 2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, trim * 0.7, trim), gold);
    rail.position.set(0, -trim * 0.35 + trim * 0.05, z);
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  }
  const slotX = i => (i - (slots - 1) / 2) * pitch;
  for (let i = 0; i < slots; i++) {
    const cut = new THREE.Mesh(new THREE.BoxGeometry(slotW, trim * 0.2, depth - trim * 2.4), slot);
    cut.position.set(slotX(i), trim * 0.06, 0);
    cut.receiveShadow = true;
    group.add(cut);
  }
  const shadow = groundShadow(w, depth);
  shadow.position.set(0, -height + 0.004, depth * 0.3);
  group.add(shadow);
  return { group, w, height, depth, slotX, slots };
}

// 台の外形の八つの角（台の座標）
export function standCorners(s) {
  const pts = [];
  for (const x of [-s.w / 2, s.w / 2]) for (const y of [0, -s.height]) for (const z of [-s.depth / 2, s.depth / 2]) pts.push(new THREE.Vector3(x, y, z));
  return pts.map(p => s.group.localToWorld(p));
}

// 円盤（半径 rd）の下端が、台の縁（zRef：手前 +depth/2 か奥 -depth/2 の上の縁）の画面上の位置より、円盤の高さの ratio だけ下に来る、円盤の中心の高さ（台の上面から）
export function seatHeight(camera, s, rd, ratio, zRef) {
  s.group.updateMatrixWorld(true); camera.updateMatrixWorld();
  const at = (y, z) => toScreen(camera, s.group.localToWorld(new THREE.Vector3(0, y, z)))[1];
  const edge = at(0, zRef), base = at(0, 0), per = at(1, 0) - base;    // per は 1 上がると画面で何 px 動くか（負）
  const yBottom = (edge + ratio * 2 * rd * -per - base) / per;
  return yBottom + rd;
}
