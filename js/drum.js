// ルーレット台（厚紙のドラム）と数字入りの円盤 75 枚。物理は disc-physics.js、ここは紙で作って描くだけ。
// 置き場所は popup の near 層。ドラムの前面は開いていて、円盤が見える。
import { THREE, mkCanvas, rng } from './lib.js';
import { cut } from './cut.js';
import { createDiscWorld } from './disc-physics.js';
import { put } from './put.js';

const TAU = Math.PI * 2;
const RED = '#c8283a', RED_D = '#8c1121';
const SERIF = '"Playfair Display"';

const R = 2.76;               // ドラムの内側の半径（世界の長さ）
const WALL = 0.48;            // 壁の幅
const RO = R + WALL;          // 外周
const DEPTH = 0.7;            // 壁の奥行き（厚紙を重ねた厚み）
const COUNT = 75, GRID = 9, CELL = 256;
const DISC_Z = -0.34;         // 円盤の面の高さ（壁の奥行きの真ん中あたり）

const circle = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };
function star(c, x, y, r, inner = 0.3, n = 4) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = (Math.PI * i) / n - Math.PI / 2, q = i % 2 ? r * inner : r; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); }
  c.closePath();
}
function specks(c, W, H, n, seed, light = 'rgba(255,235,230,.16)', dark = 'rgba(40,0,8,.22)') {
  const r = rng(seed);
  for (let i = 0; i < n; i++) { c.fillStyle = r() < 0.5 ? light : dark; c.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r()); }
}

/* ---------- 壁（赤い厚紙の輪。金の箔の縁とびょう） ---------- */
function ring() {
  const D = RO * 200, k = 100;
  const shape = c => { c.beginPath(); c.arc(D / 2, D / 2, RO * k, 0, TAU); c.arc(D / 2, D / 2, R * k, 0, TAU, true); };
  return cut({
    w: RO * 2, h: RO * 2, thick: DEPTH, anchor: 'center', res: 1.15, edge: '#e8dabb',
    draw: c => {
      shape(c);
      const g = c.createRadialGradient(D / 2, D / 2, R * k, D / 2, D / 2, RO * k);
      g.addColorStop(0, '#d8394a'); g.addColorStop(0.5, RED); g.addColorStop(1, RED_D);
      c.fillStyle = g; c.fill('evenodd');
      c.save(); shape(c); c.clip('evenodd'); specks(c, D, D, 5000, 77); c.restore();
      // 内側の縁に落ちる影
      c.save(); shape(c); c.clip('evenodd');
      c.strokeStyle = 'rgba(40,0,8,.35)'; c.lineWidth = 16; circle(c, D / 2, D / 2, R * k + 4); c.stroke();
      c.restore();
    },
    foil: c => {
      c.fillStyle = c.strokeStyle = '#000';
      c.lineWidth = 5; circle(c, D / 2, D / 2, (RO - 0.07) * k); c.stroke();
      c.lineWidth = 2.4; circle(c, D / 2, D / 2, (RO - 0.15) * k); c.stroke();
      c.lineWidth = 4; circle(c, D / 2, D / 2, (R + 0.07) * k); c.stroke();
      const rm = (R + RO) / 2 * k;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        circle(c, D / 2 + Math.cos(a) * rm, D / 2 + Math.sin(a) * rm, 6.5); c.fill();
        const b = a + TAU / 48;
        star(c, D / 2 + Math.cos(b) * rm, D / 2 + Math.sin(b) * rm, 9, 0.28); c.fill();
      }
    },
  });
}

/* ---------- 背板（深い緑の紙に金の細い模様。ドラムと一緒に回る） ---------- */
function backDisk() {
  const r0 = RO - 0.1, D = r0 * 200, k = 100;
  return cut({
    w: r0 * 2, h: r0 * 2, thick: 0.06, anchor: 'center', res: 1, edge: '#e8dabb',
    draw: c => {
      circle(c, D / 2, D / 2, r0 * k);
      const g = c.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, r0 * k);
      g.addColorStop(0, '#1f6a45'); g.addColorStop(0.6, '#14452f'); g.addColorStop(1, '#0c2a1b');
      c.fillStyle = g; c.fill();
      c.save(); circle(c, D / 2, D / 2, r0 * k); c.clip();
      c.strokeStyle = 'rgba(160,215,180,.10)'; c.lineWidth = 6;
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; c.beginPath(); c.moveTo(D / 2, D / 2); c.lineTo(D / 2 + Math.cos(a) * r0 * k, D / 2 + Math.sin(a) * r0 * k); c.stroke(); }
      specks(c, D, D, 4500, 78, 'rgba(220,245,225,.12)', 'rgba(0,12,6,.22)');
      c.restore();
    },
    foil: c => {
      c.fillStyle = c.strokeStyle = '#000';
      for (const [rr, w] of [[0.9, 3], [1.5, 2], [2.1, 3]]) { c.lineWidth = w; circle(c, D / 2, D / 2, rr * k); c.stroke(); }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.26; star(c, D / 2 + Math.cos(a) * 1.5 * k, D / 2 + Math.sin(a) * 1.5 * k, 14, 0.3); c.fill(); }
      star(c, D / 2, D / 2, 34, 0.35, 8); c.fill();
    },
  });
}

/* ---------- 羽根（壁に付いた厚紙の板。円盤を持ち上げる） ---------- */
function vane(len) {
  return cut({
    w: 0.14, h: len, thick: DEPTH - 0.04, anchor: 'bottom', res: 1.6, edge: '#e8dabb',
    draw: (c, W, H) => {
      c.fillStyle = RED; c.beginPath(); c.roundRect(0, 0, W, H, W / 2); c.fill();
      c.fillStyle = RED_D; c.fillRect(W * 0.62, W / 2, W * 0.38, H);
    },
    foil: (c, W) => { c.fillStyle = '#000'; c.beginPath(); c.arc(W / 2, W / 2, W * 0.28, 0, TAU); c.fill(); },
  });
}

/* ---------- 台（ドラムの後ろの脚つきの台）と、出た円盤を受ける小さな盆 ---------- */
function stand(wid, hei, cy) {
  return cut({
    w: wid, h: hei, thick: 0.4, anchor: 'bottom', res: 1.2, edge: '#e8dabb',
    draw: (c, W, H) => {
      const top = 0, foot = H;
      c.beginPath();
      c.moveTo(W * 0.5 - 2.3 * 100, top); c.lineTo(W * 0.5 + 2.3 * 100, top);
      c.lineTo(W - 20, foot - 26); c.lineTo(W - 20, foot); c.lineTo(W - 150, foot); c.lineTo(W - 190, foot - 70);
      c.lineTo(190, foot - 70); c.lineTo(150, foot); c.lineTo(20, foot); c.lineTo(20, foot - 26);
      c.closePath();
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#a3141f'); g.addColorStop(1, '#6a0b16');
      c.fillStyle = g; c.fill();
      c.save(); c.clip(); specks(c, W, H, 2500, 79, 'rgba(220,245,225,.14)', 'rgba(0,12,6,.25)'); c.restore();
      // ドラムの丸い場所はくり抜く（円盤の前に台が出ないように）
      c.globalCompositeOperation = 'destination-out';
      circle(c, W / 2, H - cy * 100, (RO + 0.05) * 100); c.fill();
      c.globalCompositeOperation = 'source-over';
    },
    foil: (c, W, H) => {
      c.fillStyle = c.strokeStyle = '#000'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(60, H - 8); c.lineTo(W - 60, H - 8); c.stroke();
      c.beginPath(); c.moveTo(210, H - 60); c.lineTo(W - 210, H - 60); c.stroke();
    },
  });
}
function tray() {
  return cut({
    w: 1.5, h: 0.14, thick: 0.5, anchor: 'bottom', res: 1.6, edge: '#e8dabb',
    draw: (c, W, H) => {
      c.beginPath(); c.roundRect(0, 0, W, H, [10, 10, 4, 4]);
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d8394a'); g.addColorStop(1, RED_D);
      c.fillStyle = g; c.fill();
    },
    foil: (c, W, H) => { c.strokeStyle = '#000'; c.lineWidth = 3; c.beginPath(); c.roundRect(6, 5, W - 12, H - 10, [6, 6, 2, 2]); c.stroke(); },
  });
}

/* ---------- 円盤（1〜75。薄い円盤の面を 1 枚の絵（アトラス）に並べる） ---------- */
// 数字の大きさ（離れた席から読めるよう、円の直径に対して大きく）。ドラムの円盤と履歴の円盤が共用する
const digitSize = t => (t.length > 1 ? 136 : 164);
const digitFont = t => `900 ${digitSize(t)}px ${SERIF}`;
// 数字の見た目の中心を原点に合わせる位置（基線の下げ幅 y と、横のずれ x）。この書体の数字は 3・4・5・7・9 が下に垂れるので、数字ごとに実際の形を測る。g は font を指定し、textAlign が center のもの
const digitPlace = (g, t) => {
  const m = g.measureText(t);
  return { m, x: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, y: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 };
};
let measureCtx = null;
// 円盤の数字 n の外接矩形を、円盤の中心を原点・円の半径 rd を長さの単位とする座標（y 上向き）で返す
export function discDigitBox(n, dk = 1, dy = 0) {
  const t = String(n), g = measureCtx ||= mkCanvas(2, 2).getContext('2d');
  g.font = digitFont(t); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const { m, x, y } = digitPlace(g, t), k = 2 / CELL * dk;
  return { x0: (x - m.actualBoundingBoxLeft) * k, x1: (x + m.actualBoundingBoxRight) * k, y0: -(y + m.actualBoundingBoxDescent) * k + dy, y1: (m.actualBoundingBoxAscent - y) * k + dy };
}

const atlases = new Map();
const atlas = (dk, dy) => { const key = dk + '/' + dy; if (!atlases.has(key)) atlases.set(key, drawAtlas(dk, dy)); return atlases.get(key); };
// チップ（カジノのコイン）の流儀。出た大きなコイン・ドラムの円盤・履歴の円盤が共用する。stripes：縁の縞の数、thick：厚み（直径に対する比）
export const CHIP = { stripes: 10, thick: 0.13 };
const CHIPS = [   // 赤・緑・青・金・紫・象牙。ink は数字と細いリングの色（地色とのコントラスト比 4.5 以上）
  { base: '#c4202f', deep: '#8a1220', ink: '#fffdf7' },
  { base: '#0f6a35', deep: '#0a4624', ink: '#fffdf7' },
  { base: '#2455b8', deep: '#173a82', ink: '#fffdf7' },
  { base: '#e0a82a', deep: '#a87412', ink: '#3b1d06' },
  { base: '#7a3fb0', deep: '#552a80', ink: '#fffdf7' },
  { base: '#f1e7cc', deep: '#bfae83', ink: '#5a1620' },
];
const WHITE = '#fbf8f0';
const chipOf = idx => CHIPS[(idx * 5 + Math.floor(idx / 6)) % CHIPS.length];
export const SIDE_W = CHIP.stripes * 32, SIDE_H = 16;   // 側面の絵（1 枚分）の大きさ

// 円盤 1 枚の面の絵を (cx, cy) を中心に半径 rd で描く。idx は 0 始まり（数字は idx+1）。dk は数字の大きさの倍率、dy は数字を上へずらす量（半径に対する比）
// 外側から：細いリング → 白と地色の縞の帯（0.86〜0.97）→ 内側の細いリング（0.855）→ 無地の円（数字）。紙の繊維と艶は残す
export function paintDisc(g, cx, cy, rd, idx, r, dk = 1, dy = 0) {
  const k = rd / (CELL / 2 - 1), c = chipOf(idx), N = CHIP.stripes;
  g.save(); circle(g, cx, cy, rd); g.clip();
  g.fillStyle = c.deep; g.fillRect(cx - rd, cy - rd, rd * 2, rd * 2);
  g.fillStyle = c.base; circle(g, cx, cy, rd * 0.97); g.fill();
  g.fillStyle = WHITE;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = a0 + TAU / N / 2;
    g.beginPath(); g.arc(cx, cy, rd * 0.97, a0, a1); g.arc(cx, cy, rd * 0.86, a1, a0, true); g.closePath(); g.fill();
  }
  g.fillStyle = c.base; circle(g, cx, cy, rd * 0.86); g.fill();
  // 無地の円の艶（左上から）と紙の繊維
  const sh = g.createRadialGradient(cx - rd * 0.3, cy - rd * 0.38, 0, cx - rd * 0.3, cy - rd * 0.38, rd * 1.0);
  sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  circle(g, cx, cy, rd * 0.86); g.fillStyle = sh; g.fill();
  for (let i = 0; i < 200; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(40,20,10,.07)'; g.fillRect(cx - rd + r() * rd * 2, cy - rd + r() * rd * 2, (1 + r() * 7) * k, (1 + r() * 1.4) * k); }
  g.strokeStyle = c.ink; g.globalAlpha = 0.9;
  g.lineWidth = 2.4 * k; circle(g, cx, cy, rd * 0.855); g.stroke();
  g.lineWidth = 1.6 * k; circle(g, cx, cy, rd * 0.8); g.stroke();
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2 * k; circle(g, cx, cy, rd * 0.985); g.stroke();
  // 数字（Playfair Display 900）
  g.fillStyle = c.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const t = String(idx + 1);
  g.font = `900 ${digitSize(t) * k * dk}px ${SERIF}`;
  const at = digitPlace(g, t);
  g.fillText(t, cx + at.x, cy + at.y - dy * rd);
  g.restore();
}

// 側面（厚み）の絵の 1 枚分を、y0 の行から描く。面の縁の縞と同じ向き・同じ本数（白と地色の交互）。上下の縁だけ丸みの陰
export function paintChipSide(g, y0, idx) {
  const c = chipOf(idx), N = CHIP.stripes;
  g.fillStyle = c.base; g.fillRect(0, y0, SIDE_W, SIDE_H);
  g.fillStyle = WHITE;
  for (let i = 0; i < N; i++) g.fillRect(((N - i - 0.5) / N) * SIDE_W, y0, SIDE_W / N / 2, SIDE_H);
  const sh = g.createLinearGradient(0, y0, 0, y0 + SIDE_H);
  sh.addColorStop(0, 'rgba(0,0,0,.3)'); sh.addColorStop(0.14, 'rgba(0,0,0,0)'); sh.addColorStop(0.86, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.3)');
  g.fillStyle = sh; g.fillRect(0, y0, SIDE_W, SIDE_H);
}

// 75 枚ぶんの側面を縦に並べた絵（1 枚 SIDE_H 行）
let sideAtlas = null;
function sideAtlasTexture() {
  if (sideAtlas) return sideAtlas;
  const c = mkCanvas(SIDE_W, SIDE_H * COUNT), g = c.getContext('2d');
  for (let i = 0; i < COUNT; i++) paintChipSide(g, i * SIDE_H, i);
  sideAtlas = new THREE.CanvasTexture(c);
  sideAtlas.colorSpace = THREE.SRGBColorSpace;
  sideAtlas.generateMipmaps = false;           // 行どうしがにじまないように
  sideAtlas.minFilter = THREE.LinearFilter;
  return sideAtlas;
}

function drawAtlas(dk, dy) {
  const c = mkCanvas(GRID * CELL, GRID * CELL), g = c.getContext('2d');
  const r = rng(31);
  for (let n = 0; n < GRID * GRID; n++) {
    const cx = (n % GRID) * CELL + CELL / 2, cy = Math.floor(n / GRID) * CELL + CELL / 2, rd = CELL / 2 - 1;
    if (n >= COUNT) { g.fillStyle = '#fff'; g.fillRect(cx - rd, cy - rd, rd * 2, rd * 2); continue; }
    paintDisc(g, cx, cy, rd, n, r, dk, dy);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return tex;
}

// 薄い円柱（表・裏・側面）。表の絵は円に内接する正方形の絵
export function discGeometry(rd, t, seg = CHIP.stripes * 6) {
  const pos = [], nor = [], uv = [], idx = [];
  const side = [], front = [], back = [];
  const cap = (z, nz, list, flip) => {
    const c0 = pos.length / 3;
    pos.push(0, 0, z); nor.push(0, 0, nz); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, x = Math.cos(a), y = Math.sin(a);
      pos.push(x * rd, y * rd, z); nor.push(0, 0, nz); uv.push(0.5 + (flip ? -x : x) * 0.5, 0.5 + y * 0.5);
    }
    for (let i = 0; i < seg; i++) list.push(...(nz > 0 ? [c0, c0 + 1 + i, c0 + 2 + i] : [c0, c0 + 2 + i, c0 + 1 + i]));
  };
  cap(t / 2, 1, front, false);
  cap(-t / 2, -1, back, true);
  const s0 = pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU, x = Math.cos(a), y = Math.sin(a);
    pos.push(x * rd, y * rd, t / 2, x * rd, y * rd, -t / 2); nor.push(x, y, 0, x, y, 0); uv.push(i / seg, 0, i / seg, 1);
  }
  for (let i = 0; i < seg; i++) { const a = s0 + i * 2; side.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  idx.push(...side, ...front, ...back);
  g.setIndex(idx);
  g.addGroup(0, side.length, 0); g.addGroup(side.length, front.length + back.length, 1);
  return g;
}

// アトラスの中の数字 n の升の左下（0..1）と、側面の絵の行（n-1）
function setCell(cell, idx, i, n) { cell[i * 2] = ((n - 1) % GRID) / GRID; cell[i * 2 + 1] = 1 - (Math.floor((n - 1) / GRID) + 1) / GRID; idx[i] = n - 1; }
export function setDiscNumber(mesh, i, n) {
  const a = mesh.geometry.getAttribute('aCell'), b = mesh.geometry.getAttribute('aIdx');
  setCell(a.array, b.array, i, n); a.needsUpdate = b.needsUpdate = true;
}

// チップの円盤の InstancedMesh。i 番目は数字 i+1 の絵（あとから setDiscNumber で変えられる）。ドラムの円盤と履歴の円盤が共用する。厚みは直径の CHIP.thick
export function discMesh(count, rd, { dk = 1, dy = 0, t = rd * 2 * CHIP.thick } = {}) {
  const geo = discGeometry(rd, t);
  const cell = new Float32Array(count * 2), idx = new Float32Array(count);
  for (let i = 0; i < count; i++) setCell(cell, idx, i, i + 1);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  geo.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1));
  const face = new THREE.MeshStandardMaterial({ map: atlas(dk, dy), roughness: 0.48, metalness: 0 });
  face.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv / ' + GRID.toFixed(1) + ' + aCell;\n#endif');
  };
  face.customProgramCacheKey = () => 'disc-atlas';
  const side = new THREE.MeshStandardMaterial({ map: sideAtlasTexture(), roughness: 0.55, metalness: 0 });
  side.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aIdx;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv.y = (' + COUNT.toFixed(1) + ' - 1.0 - aIdx + vMapUv.y) / ' + COUNT.toFixed(1) + ';\n#endif');
  };
  side.customProgramCacheKey = () => 'disc-side-atlas';
  const mesh = new THREE.InstancedMesh(geo, [side, face], count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------- 組み立て ---------- */
export function buildDrum(near, stage) {
  const world = createDiscWorld({ drumRadius: 1, discRadius: 0.08, count: COUNT, seed: 1225 });
  const BASE = 0.3;                  // 台の高さ
  const cy = BASE + RO;              // ドラムの中心の高さ（near 層の座標）

  const root = new THREE.Group();
  root.name = 'drum';
  put(near, root, { id: 'N01', x: 0, y: 0, lv: 2 });

  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  root.add(at(stand(8.2, cy - 0.5, cy), 0, 0, 0));
  root.add(at(tray(), 0, 0, 0.3));

  const spinner = new THREE.Group();   // 壁・羽根・背板が一緒に回る
  spinner.position.set(0, cy, 0);
  spinner.add(at(ring(), 0, 0, 0));
  spinner.add(at(backDisk(), 0, 0, -DEPTH - 0.02));
  const vlen = 0.2 * R;
  for (let k = 0; k < 6; k++) {
    const a = (k * TAU) / 6, v = vane(vlen);
    v.position.set(Math.cos(a) * (R + 0.04), Math.sin(a) * (R + 0.04), -0.02);
    v.rotation.z = a + Math.PI / 2;
    spinner.add(v);
  }
  root.add(spinner);

  const discs = discMesh(COUNT, R * 0.08);
  const holder = new THREE.Group();
  holder.position.set(0, cy, 0);
  holder.add(discs);
  root.add(holder);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), s0 = new THREE.Vector3(0, 0, 0), zAxis = new THREE.Vector3(0, 0, 1);
  function sync() {
    for (const d of world.discs) {
      let z = DISC_Z + (d.id % 3) * 0.012;
      if (d.ejecting) { const u = Math.min(1, d.path.t / d.path.T); z += (0.7 - DISC_Z) * Math.min(1, u * 3.5); }
      else if (d.out) z = 0.7;
      p.set(d.x * R, d.y * R, z);
      q.setFromAxisAngle(zAxis, d.angle);
      discs.setMatrixAt(d.id, m.compose(p, q, d.out ? s0 : s));
    }
    discs.instanceMatrix.needsUpdate = true;
    spinner.rotation.z = world.drumAngle;
  }
  sync();

  // 画面（1280x720）上の外周の円
  const v3 = new THREE.Vector3();
  const toScreen = local => {
    v3.copy(local); root.localToWorld(v3); v3.project(stage.camera);
    return [(v3.x + 1) / 2 * 1280, (1 - v3.y) / 2 * 720];
  };
  const screen = () => {
    near.updateWorldMatrix(true, true);
    const c = toScreen(new THREE.Vector3(0, cy, 0)), e = toScreen(new THREE.Vector3(RO, cy, 0));
    return { cx: c[0], cy: c[1], r: Math.hypot(e[0] - c[0], e[1] - c[1]) };
  };

  // 出口の外に出た円盤の位置（世界座標）と半径
  const exit = () => {
    near.updateWorldMatrix(true, true);
    return { pos: root.localToWorld(new THREE.Vector3(0, cy - (1 + 2 * 0.08) * R, 0.7)), rd: R * 0.08 };
  };

  return { world, discs, screen, sync, exit };
}
