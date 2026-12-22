// 表紙 C と机の小物 D（持ち主: 表紙）。閉じた状態は動画の最初の絵で、ループの継ぎ目。
// 座標は SPEC 3-2 の「表紙の外」: 中央が原点、x 右、y は閉じた時の奥側、単位は世界の長さ。
// どの部品も「切り抜き → 厚み → 光 → 影 → 箔 → 質感」の順で描く。乱数は組み立ての時だけ使う。
import { THREE, rng, mkCanvas, smooth } from './lib.js';
import { cut, board } from './cut.js';
import { paperMaterial, colorTexture } from './paper.js';
import { put } from './put.js';
import { glow } from './glow.js';
import { fitText } from './text.js';

const TAU = Math.PI * 2;
const GOLD = '#e7bc5a', CREAM = '#fbe7b0';
const RED = '#d42a36', RED_D = '#9c1524', WINE = '#7e0f1c';
const SNOW = '#eef3ee', SNOW_SH = '#a9c4ba';
const TREE_X = 5.3, TREE_K = 0.86;     // もみの木の置き場所と大きさ（組み立ての座標は x=±4.6、根元 y=-0.2）
const LIFT = 0.18;                     // 雪の丘、もみ、贈り物を上へ寄せる量（丘が題字の H に接しないように）
const HILL_H = 0.68;                   // 雪の丘の高さ（前の 0.85 倍）

/* ================= 描くための小道具 ================= */
function disc(c, x, y, r, fill) {
  c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU);
  if (fill) c.fillStyle = fill;
  c.fill();
}
function ell(c, x, y, rx, ry, fill, rot = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU);
  if (fill) c.fillStyle = fill;
  c.fill();
}
function poly(c, pts, fill) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) c.fillStyle = fill;
  c.fill();
}
function starPath(c, x, y, r, inner = 0.46, n = 5, rot = 0) {
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / n, q = i % 2 ? r * inner : r;
    const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q;
    if (i) c.lineTo(px, py); else c.moveTo(px, py);
  }
  c.closePath();
}
function star(c, x, y, r, fill, inner, n, rot) {
  c.beginPath(); starPath(c, x, y, r, inner, n, rot);
  if (fill) c.fillStyle = fill;
  c.fill();
}
function lin(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([s, col]) => g.addColorStop(s, col));
  return g;
}
function rad(c, x, y, r0, r1, stops, x0 = x, y0 = y) {
  const g = c.createRadialGradient(x0, y0, r0, x, y, r1);
  stops.forEach(([s, col]) => g.addColorStop(s, col));
  return g;
}
function halo(c, x, y, r, rgb, a) {
  c.fillStyle = rad(c, x, y, 0, r, [[0, `rgba(${rgb},${a})`], [1, `rgba(${rgb},0)`]]);
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
// 紙の表の細かい点と短い繊維（描いた形の内側だけに乗る）
function speckle(c, W, H, n, seed, light = 'rgba(255,255,255,.09)', dark = 'rgba(0,0,0,.10)') {
  const r = rng(seed);
  c.save(); c.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < n; i++) {
    c.fillStyle = r() < 0.5 ? light : dark;
    c.fillRect(r() * W, r() * H, 0.8 + r() * 2.6, 0.6 + r() * 1.1);
  }
  c.restore();
}
/* ================= 置き方 ================= */
// 紙1枚。[x0,y0] は下の左、w,h は大きさ（表紙の座標）。g の原点 (gx,gy) からの相対で置く
function sheet(g, w, h, draw, { cx = 0, cy = 0, z = 0, thick = 0.035, res = 1.5, edge = '#eadfc4', foil, rot = 0, foilColor } = {}) {
  const m = cut({ w, h, thick, res, edge, anchor: 'center', draw, foil, foilColor });
  m.position.set(cx - (g.userData.ox || 0), cy - (g.userData.oy || 0), z);
  m.rotation.z = rot;
  g.add(m);
  return m;
}

function shinyBall(g, x, y, z, r, color, { metal = 0.25, roughness = 0.24, cap = true } = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshStandardMaterial({ color, roughness, metalness: metal }));
  m.position.set(x - (g.userData.ox || 0), y - (g.userData.oy || 0), z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  if (cap) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.34, r * 0.34, 12), goldMat());
    c.position.set(m.position.x, m.position.y + r * 0.98, z);
    c.castShadow = true;
    g.add(c);
  }
  return m;
}

let goldShared = null;
function goldMat() {
  return (goldShared ||= new THREE.MeshStandardMaterial({ color: '#f0c56a', metalness: 0.9, roughness: 0.3, emissive: '#5a3d12', emissiveIntensity: 0.35 }));
}

/* ================= 表紙の地紙（C01） ================= */
const BX = x => 750 + x * 100, BY = y => 420 - y * 100;

// 電球80個の位置（下辺の中央は社名のために空ける）
const BULBS = (() => {
  const at = [];
  for (let i = 0; i < 30; i++) at.push([-6.8 + (13.6 * i) / 29, 3.55]);                 // 上 30
  for (let i = 1; i <= 14; i++) at.push([6.8, 3.55 - (7.1 * i) / 15]);                  // 右 14
  for (let i = 10; i >= 0; i--) at.push([2.8 + 0.4 * i, -3.55]);                        // 下の右 11
  for (let i = 0; i <= 10; i++) at.push([-2.8 - 0.4 * i, -3.55]);                       // 下の左 11
  for (let i = 1; i <= 14; i++) at.push([-6.8, -3.55 + (7.1 * i) / 15]);                // 左 14
  return at;
})();

function flakeLines(c, x, y, r, rot = 0, barbs = true) {
  c.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = rot + (k * Math.PI) / 3, ux = Math.cos(a), uy = Math.sin(a);
    c.moveTo(x, y); c.lineTo(x + ux * r, y + uy * r);
    if (barbs) for (const [t, len] of [[0.5, 0.34], [0.74, 0.24]]) {
      for (const s of [-1, 1]) {
        const b = a + s * 0.85;
        c.moveTo(x + ux * r * t, y + uy * r * t);
        c.lineTo(x + ux * r * t + Math.cos(b) * r * len, y + uy * r * t + Math.sin(b) * r * len);
      }
    }
  }
  c.stroke();
}

function sprigLines(c, x, y, len, ang, seed) {
  const r = rng(seed);
  c.save(); c.translate(x, y); c.rotate(ang); c.lineCap = 'round';
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.08, len, -len * 0.02); c.stroke();
  for (let t = 0.1; t < 0.96; t += 0.085) {
    const px = len * t, py = -len * 0.06 * Math.sin(Math.PI * t), l = len * 0.2 * (1 - t * 0.55) * (0.85 + r() * 0.3);
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(px, py); c.lineTo(px + l * 0.8, py + s * l * 0.75); c.stroke(); }
  }
  c.restore();
}

function baseDecor(c, foil) {
  const ink = a => (foil ? '#000' : `rgba(231,188,90,${a})`);
  c.lineCap = 'round';
  // 下の2つの角の、もみの小枝と実
  for (const m of [1, -1]) {
    const X = BX(m * 6.45), Y = BY(-3.22);
    c.strokeStyle = ink(0.95); c.lineWidth = 3.4;
    sprigLines(c, X, Y, 118, m > 0 ? Math.PI + 0.08 : -0.08, 61);
    sprigLines(c, X, Y, 92, m > 0 ? -Math.PI / 2 - 0.12 : -Math.PI / 2 + 0.12, 62);
    c.fillStyle = foil ? '#000' : GOLD;
    for (const [dx, dy] of [[0, 0], [-13, -9], [-2, -17]]) disc(c, X + dx * m, Y + dy, 6.5);
  }
  // 内枠の内側の縫い目
  c.save();
  c.strokeStyle = foil ? '#000' : 'rgba(251,231,176,.5)'; c.lineWidth = 2; c.setLineDash([7, 7]);
  c.beginPath();
  c.moveTo(BX(-2.65), BY(-3.33)); c.lineTo(BX(-6.6), BY(-3.33)); c.lineTo(BX(-6.6), BY(3.33)); c.lineTo(BX(6.6), BY(3.33));
  c.lineTo(BX(6.6), BY(-3.33)); c.lineTo(BX(2.65), BY(-3.33));
  c.stroke();
  c.restore();
}

function drawBase(c, W, H) {
  const r = rng(1224);
  // 地の深緑（中央が明るい）
  c.fillStyle = '#0c2a1b'; c.fillRect(0, 0, W, H);
  c.fillStyle = rad(c, BX(0), BY(0.4), 60, 860, [[0, '#17503a'], [0.45, '#0f3a27'], [0.8, '#0b2718'], [1, '#07190f']]);
  c.fillRect(0, 0, W, H);
  // 包み紙の地模様: 斜めの細い縞と、互い違いの小さな雪の結晶
  c.save();
  c.lineWidth = 9; c.strokeStyle = 'rgba(120,220,160,.035)';
  for (let x = -H; x < W + H; x += 34) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + H, H); c.stroke(); }
  c.lineWidth = 1.6; c.strokeStyle = 'rgba(169,214,188,.17)';
  for (let j = 0, y = 30; y < H; y += 66, j++) {
    for (let x = 30 + (j % 2) * 44; x < W; x += 88) {
      flakeLines(c, x, y, j % 2 ? 11 : 8, j * 0.3, j % 2 === 1);
      disc(c, x + 44, y + 33, 1.8, 'rgba(231,188,90,.34)');
    }
  }
  c.restore();
  for (let i = 0; i < 5200; i++) {
    c.fillStyle = r() < 0.5 ? 'rgba(220,255,235,.06)' : 'rgba(0,8,3,.14)';
    c.fillRect(r() * W, r() * H, 1 + r() * 3, 0.8 + r() * 1.3);
  }
  // 窓のまわりの温かい明かりと、リース・もみ・題字が地に落とす影（光は左奥から）
  const cast = (path, blur, a, dx = 9, dy = 13) => {
    c.save();
    c.shadowColor = `rgba(0,6,2,${a})`; c.shadowBlur = blur; c.shadowOffsetX = 3000 * c.getTransform().a + dx; c.shadowOffsetY = dy;
    c.translate(-3000, 0); c.beginPath(); path(); c.fillStyle = '#000'; c.fill('evenodd'); c.restore();
  };
  for (const x of [-TREE_X, TREE_X]) cast(() => { c.moveTo(BX(x), BY(2.64 + LIFT)); c.lineTo(BX(x + 0.84), BY(0.02 + LIFT)); c.lineTo(BX(x - 0.84), BY(0.02 + LIFT)); c.closePath(); }, 30, 0.6, 14, 14);
  // 電球のコードと、地に落ちる灯り
  c.save();
  c.strokeStyle = 'rgba(2,14,8,.9)'; c.lineWidth = 3;
  for (let i = 0; i < BULBS.length; i++) {
    const a = BULBS[i], b = BULBS[(i + 1) % BULBS.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (d > 1) continue;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const nx = (-dy / d) * 0.07, ny = (dx / d) * 0.07;
    c.beginPath(); c.moveTo(BX(a[0]), BY(a[1])); c.quadraticCurveTo(BX(mx + nx), BY(my + ny), BX(b[0]), BY(b[1])); c.stroke();
  }
  c.restore();
  for (const [x, y] of BULBS) {
    halo(c, BX(x), BY(y), 36, '255,190,96', 0.36);
    disc(c, BX(x), BY(y), 9.5, '#8a6426');
  }
  baseDecor(c, false);
}

/* ================= 金の枠（C02、C03） ================= */
function outerFrame(c, W, H) {
  const t = 12;
  c.fillStyle = GOLD;
  c.beginPath(); c.rect(0, 0, W, H); c.rect(t, t, W - t * 2, H - t * 2); c.fill('evenodd');
  for (const [x, y] of [[0, 0], [W - 40, 0], [0, H - 40], [W - 40, H - 40]]) {
    c.fillRect(x, y, 40, 40);
    c.fillStyle = '#0c2a1b'; c.fillRect(x + 6, y + 6, 28, 28);
    star(c, x + 20, y + 21, 13, CREAM);
    c.fillStyle = GOLD;
  }
  c.strokeStyle = 'rgba(92,58,10,.8)'; c.lineWidth = 1.6;
  c.strokeRect(t / 2, t / 2, W - t, H - t);
  c.strokeStyle = 'rgba(255,246,212,.9)'; c.lineWidth = 1.4;
  c.strokeRect(1.2, 1.2, W - 2.4, H - 2.4);
  // 縄の刻み
  c.strokeStyle = 'rgba(92,58,10,.5)'; c.lineWidth = 2;
  for (let x = 46; x < W - 46; x += 11) for (const y of [0, H - t]) { c.beginPath(); c.moveTo(x, y + t - 2); c.lineTo(x + 7, y + 2); c.stroke(); }
  for (let y = 46; y < H - 46; y += 11) for (const x of [0, W - t]) { c.beginPath(); c.moveTo(x + 2, y + 7); c.lineTo(x + t - 2, y); c.stroke(); }
}
function innerFrame(c, W, H) {
  // 下の中央（社名）は開ける
  const gap = 246, mid = W / 2;
  c.fillStyle = GOLD;
  c.fillRect(0, 0, W, 5); c.fillRect(0, 0, 5, H); c.fillRect(W - 5, 0, 5, H);
  c.fillRect(0, H - 5, mid - gap, 5); c.fillRect(mid + gap, H - 5, mid - gap, 5);
  for (const x of [mid - gap, mid + gap]) poly(c, [[x - 9, H - 3], [x, H - 10], [x + 9, H - 3], [x, H]], GOLD);
}

/* ================= 窓（C05〜C08） ================= */
/* ================= 覗くヒナ（C09〜C15）。型紙（SPEC 5-1）の 0.82 倍 ================= */
/* ================= 窓の金の輪とリース（C16〜C19） ================= */
function hollyLeaf(color, hi) {
  return (c, W, H) => {
    const m = H / 2, top = [[0.14, 0.22], [0.25, 0.3], [0.38, 0.02], [0.52, 0.2], [0.68, 0.06], [0.78, 0.3]];
    c.beginPath(); c.moveTo(0, m);
    let px = 0, py = m;
    for (const [u, v] of top) { c.quadraticCurveTo((px + u * W) / 2 + 2, Math.max(py, v * H) - 2, u * W, v * H); px = u * W; py = v * H; }
    c.quadraticCurveTo(W * 0.86, H * 0.42, W, m);
    for (const [u, v] of [...top].reverse()) c.quadraticCurveTo(u * W + 6, H - v * H - 8, u * W, H - v * H);
    c.quadraticCurveTo(W * 0.08, H * 0.6, 0, m);
    c.fillStyle = lin(c, 0, 0, 0, H, [[0, hi], [0.49, color], [0.51, '#114029'], [1, color]]); c.fill();
    c.strokeStyle = 'rgba(228,250,220,.7)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(4, m); c.quadraticCurveTo(W / 2, m - 3, W - 6, m);
    for (const u of [0.22, 0.42, 0.62]) for (const s of [-1, 1]) { c.moveTo(u * W, m - 1); c.lineTo((u + 0.13) * W, m + s * H * 0.24); }
    c.stroke();
    speckle(c, W, H, 140, 1515);
  };
}
// リボンの蝶結び。tails（たれ）→ loops（輪）→ knot（結び目）の3枚。pal = [明, 中, 暗]
function satin(c, x0, y0, x1, y1) { return lin(c, x0, y0, x1, y1, [[0, '#f4525c'], [0.35, RED], [0.7, RED_D], [1, '#c02232']]); }
function goldEdge(c, path, w = 3) { c.save(); c.strokeStyle = '#f6d78c'; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); path(); c.stroke(); c.restore(); }
function bowTails(c, W, H, knotY) {
  const mx = W / 2;
  for (const m of [-1, 1]) {
    const path = () => {
      c.moveTo(mx + m * 4, knotY);
      c.bezierCurveTo(mx + m * W * 0.14, knotY + H * 0.14, mx + m * W * 0.13, H * 0.74, mx + m * W * 0.3, H - 3);
      c.lineTo(mx + m * W * 0.2, H - H * 0.12);
      c.lineTo(mx + m * W * 0.07, H - 2);
      c.bezierCurveTo(mx + m * W * 0.01, H * 0.7, mx - m * 2, knotY + H * 0.18, mx - m * 8, knotY);
      c.closePath();
    };
    c.beginPath(); path(); c.fillStyle = satin(c, mx + m * W * 0.3, H, mx, knotY); c.fill();
    goldEdge(c, path);
  }
  speckle(c, W, H, 200, 1717);
}
function loopPath(c, W, H, knotY, m) {
  const mx = W / 2;
  c.moveTo(mx, knotY - H * 0.07);
  c.bezierCurveTo(mx + m * W * 0.16, knotY - H * 0.46, mx + m * W * 0.52, knotY - H * 0.52, mx + m * (W * 0.5 - 3), knotY - H * 0.04);
  c.bezierCurveTo(mx + m * W * 0.49, knotY + H * 0.34, mx + m * W * 0.2, knotY + H * 0.3, mx, knotY + H * 0.1);
  c.closePath();
}
function bowLoops(c, W, H, knotY) {
  const mx = W / 2;
  for (const m of [-1, 1]) {
    c.beginPath(); loopPath(c, W, H, knotY, m);
    c.fillStyle = satin(c, mx + m * W * 0.2, knotY - H * 0.4, mx + m * W * 0.4, knotY + H * 0.3); c.fill();
    // 輪の内側（奥の布）
    c.beginPath();
    c.moveTo(mx + m * W * 0.08, knotY);
    c.bezierCurveTo(mx + m * W * 0.2, knotY - H * 0.2, mx + m * W * 0.4, knotY - H * 0.25, mx + m * W * 0.4, knotY - H * 0.04);
    c.bezierCurveTo(mx + m * W * 0.36, knotY + H * 0.1, mx + m * W * 0.2, knotY + H * 0.08, mx + m * W * 0.08, knotY + H * 0.03);
    c.fillStyle = lin(c, mx, 0, mx + m * W * 0.4, 0, [[0, '#4d0710'], [1, '#8e1322']]); c.fill();
    goldEdge(c, () => loopPath(c, W, H, knotY, m));
    c.strokeStyle = 'rgba(255,150,150,.75)'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(mx + m * W * 0.14, knotY - H * 0.24); c.quadraticCurveTo(mx + m * W * 0.3, knotY - H * 0.37, mx + m * W * 0.43, knotY - H * 0.22); c.stroke();
    c.strokeStyle = 'rgba(70,0,8,.6)';
    c.beginPath(); c.moveTo(mx + m * W * 0.08, knotY + H * 0.06); c.quadraticCurveTo(mx + m * W * 0.25, knotY + H * 0.2, mx + m * W * 0.38, knotY + H * 0.16); c.stroke();
  }
  speckle(c, W, H, 260, 1818);
}
function bowKnot(c, W, H) {
  const path = () => { c.moveTo(W * 0.14, H * 0.08); c.quadraticCurveTo(W / 2, -H * 0.06, W * 0.86, H * 0.08); c.quadraticCurveTo(W * 1.02, H / 2, W * 0.86, H * 0.92); c.quadraticCurveTo(W / 2, H * 1.06, W * 0.14, H * 0.92); c.quadraticCurveTo(-W * 0.02, H / 2, W * 0.14, H * 0.08); c.closePath(); };
  c.beginPath(); path(); c.fillStyle = satin(c, 0, 0, W, H); c.fill();
  goldEdge(c, path, 2.6);
  c.strokeStyle = 'rgba(70,0,8,.6)'; c.lineWidth = 2.4;
  for (const u of [0.34, 0.66]) { c.beginPath(); c.moveTo(W * u, H * 0.14); c.quadraticCurveTo(W * (u + (0.5 - u) * 0.5), H / 2, W * u, H * 0.86); c.stroke(); }
  speckle(c, W, H, 50, 1919);
}
// g の中に蝶結びを組む。w×h は全体、(cx,cy) は中心、knot は結び目の高さ（上からの割合）
function ribbonBow(g, w, h, cx, cy, knot, z = 0) {
  const foilEdge = (fn) => (c, W, H) => fn(c, W, H);
  const make = (fn, dz, thick = 0.035) => sheet(g, w, h, foilEdge(fn), {
    cx, cy, z: z + dz, thick, edge: '#7a0f1c', res: 2,
    foil: (c, W, H) => { const k = mkCanvas(W * 2, H * 2).getContext('2d'); k.scale(2, 2); fn(k, W, H); goldOnly(c, k.canvas, W, H); },
  });
  make((c, W, H) => bowTails(c, W, H, H * knot), 0);
  make((c, W, H) => bowLoops(c, W, H, H * knot), 0.028);
  const kw = w * 0.2, kh = h * 0.3;
  sheet(g, kw, kh, bowKnot, { cx, cy: cy + h * (0.5 - knot), z: z + 0.06, thick: 0.045, edge: '#7a0f1c', res: 2.4 });
}
// 絵の中の金の縁（#f6d78c）だけを箔にする
function goldOnly(c, canvas, W, H) {
  const k = canvas.getContext('2d'), img = k.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const hit = d[i] > 200 && d[i + 1] > 180 && d[i + 2] > 90 && d[i + 2] < 190 && d[i + 3] > 128;
    d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = hit ? 255 : 0;
  }
  k.putImageData(img, 0, 0);
  c.drawImage(canvas, 0, 0, W, H);
}

/* ================= 表紙のもみ、雪の丘（C20〜C24） ================= */
function tier(topY, botY, half, color, hi, seed) {
  // 200×330 の中の1段。下の端は枝先の波と、積もった雪
  return (c, W) => {
    const mx = W / 2, r = rng(seed), n = 7;
    const edge = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = mx - half + 2 * half * u, sag = Math.sin(Math.PI * u) * 14;
      edge.push([x, botY - 12 + sag + (i % 2 ? 0 : 7)]);
    }
    const path = () => {
      c.moveTo(mx, topY);
      c.bezierCurveTo(mx + half * 0.22, topY + (botY - topY) * 0.42, mx + half * 0.5, botY - (botY - topY) * 0.26, mx + half, botY - 5);
      for (let i = n - 1; i >= 0; i--) {
        const [x, y] = edge[i], [px] = edge[i + 1];
        c.quadraticCurveTo((x + px) / 2 + 3, y - 15, x, y);
      }
      c.bezierCurveTo(mx - half * 0.5, botY - (botY - topY) * 0.26, mx - half * 0.22, topY + (botY - topY) * 0.42, mx, topY);
      c.closePath();
    };
    c.beginPath(); path(); c.fillStyle = lin(c, mx - half, topY, mx + half, botY, [[0, hi], [0.55, color], [1, '#12432b']]); c.fill();
    c.save(); c.beginPath(); path(); c.clip();
    // 針葉
    c.lineCap = 'round';
    for (let i = 0; i < 260; i++) {
      const y = topY + r() * (botY - topY), w = half * ((y - topY) / (botY - topY)), x = mx + (r() * 2 - 1) * w;
      c.strokeStyle = r() < 0.55 ? 'rgba(150,226,166,.34)' : 'rgba(3,24,12,.5)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (x < mx ? -7 : 7), y + 9); c.stroke();
    }
    // 上の段が落とす影
    c.fillStyle = lin(c, 0, topY, 0, topY + 46, [[0, 'rgba(0,14,6,.75)'], [1, 'rgba(0,14,6,0)']]); c.fillRect(0, topY, W, 46);
    c.restore();
    // 枝先の雪
    for (let i = 0; i <= n; i++) {
      const [x, y] = edge[i];
      const s = i === 0 || i === n ? 0.7 : 1;
      c.fillStyle = SNOW;
      c.beginPath(); c.moveTo(x - 13 * s, y - 7); c.bezierCurveTo(x - 7, y - 17 * s, x + 9, y - 16 * s, x + 14 * s, y - 6);
      c.bezierCurveTo(x + 8, y - 8, x + 6, y - 1, x + 1, y - 2); c.bezierCurveTo(x - 4, y - 8, x - 8, y - 2, x - 13 * s, y - 7); c.fill();
      c.strokeStyle = SNOW_SH; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 10 * s, y - 7); c.quadraticCurveTo(x, y - 4, x + 11 * s, y - 7); c.stroke();
    }
  };
}
function trunk(c, W, H) {
  c.fillStyle = lin(c, 0, 0, W, 0, [[0, '#7a4f2c'], [0.5, '#5d3720'], [1, '#3a2012']]); c.fillRect(W * 0.3, 0, W * 0.4, H * 0.45);
  c.beginPath(); c.moveTo(1, H * 0.36); c.lineTo(W - 1, H * 0.36); c.lineTo(W * 0.82, H - 1); c.lineTo(W * 0.18, H - 1); c.closePath();
  c.fillStyle = lin(c, 0, 0, W, 0, [[0, '#e2333f'], [0.5, '#a3141f'], [1, WINE]]); c.fill();
  c.fillStyle = GOLD; c.fillRect(2, H * 0.36, W - 4, H * 0.16);
}
function garland(g, x0, rows) {
  const geo = new THREE.SphereGeometry(0.026, 10, 8);
  for (const [y, half, sag] of rows) {
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, x = x0 - half + 2 * half * u, m = new THREE.Mesh(geo, goldMat());
      m.position.set(x - g.userData.ox, y + half * 0.3 * (u - 0.5) - sag * Math.sin(Math.PI * u) - g.userData.oy, 0.052);
      m.castShadow = true;
      g.add(m);
    }
  }
}
function snowHills(c, W, H) {      // 1300×80。左右の、木とトナカイが乗る雪。外側（木の下）が高い
  for (const s of [-1, 1]) {
    const X = u => W / 2 + s * (420 + u);      // u は外向きが正
    const path = () => {
      c.moveTo(X(-228), H - 4);
      c.bezierCurveTo(X(-212), 34, X(-140), 30, X(-70), 36);
      c.bezierCurveTo(X(0), 44, X(40), 5, X(112), 6);
      c.bezierCurveTo(X(176), 8, X(218), 34, X(228), H - 4);
      c.quadraticCurveTo(X(0), H + 3, X(-228), H - 4);
      c.closePath();
    };
    c.beginPath(); path(); c.fillStyle = lin(c, 0, 8, 0, H, [[0, '#ffffff'], [0.35, SNOW], [1, SNOW_SH]]); c.fill();
    c.strokeStyle = 'rgba(128,166,153,.6)'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(X(-184), 62); c.quadraticCurveTo(X(-112), 50, X(-40), 62);
    c.moveTo(X(42), 46); c.quadraticCurveTo(X(108), 34, X(188), 58);
    c.stroke();
  }
  speckle(c, W, H, 1200, 2424, 'rgba(255,255,255,.6)', 'rgba(120,160,148,.18)');
}
function giftCard(c, W, H, body, dots, band) {
  c.fillStyle = lin(c, 0, 0, W, 0, [[0, body[0]], [1, body[1]]]); c.fillRect(2, H * 0.2, W - 4, H * 0.8 - 1);
  c.fillStyle = body[0]; c.fillRect(0, H * 0.12, W, H * 0.2);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(2, H * 0.32, W - 4, H * 0.07);
  for (let y = H * 0.48; y < H - 3; y += 9) for (let x = 7 + ((y / 9) % 2) * 4; x < W - 5; x += 10) disc(c, x, y, 1.8, dots);
  c.fillStyle = band; c.fillRect(W * 0.43, H * 0.12, W * 0.14, H * 0.87);
  for (const m of [-1, 1]) ell(c, W / 2 + m * W * 0.15, H * 0.09, W * 0.15, H * 0.08, band, m * 0.35);
  disc(c, W / 2, H * 0.11, W * 0.07, band);
}

/* ================= 題字と社名（C25〜C28） ================= */
/* ================= 角の飾り（C29〜C33） ================= */
function diagonalRibbon(c, W, H) {   // 250×210。左下から右上へ
  const path = () => { c.moveTo(0, 180); c.lineTo(225, 0); c.lineTo(W, 0); c.lineTo(W, 36); c.lineTo(37, H); c.lineTo(0, H); c.closePath(); };
  c.beginPath(); path(); c.fillStyle = lin(c, 80, 40, 170, 170, [[0, '#8e1220'], [0.2, RED], [0.42, '#f4525c'], [0.6, RED], [1, '#8e1220']]); c.fill();
  c.save(); c.beginPath(); path(); c.clip();
  c.strokeStyle = 'rgba(90,0,10,.45)'; c.lineWidth = 1.4;
  for (let k = -120; k < 140; k += 7) { c.beginPath(); c.moveTo(-10, 196 + k); c.lineTo(260, -20 + k); c.stroke(); }
  c.restore();
  speckle(c, W, H, 500, 2929);
}
function ribbonLines(c) {
  c.lineWidth = 5;
  for (const [a, b] of [[[0, 186], [232, 0]], [[31, 210], [W29, 37]]]) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
}
const W29 = 250;
function bellCup(c, W, H) {
  const mx = W / 2;
  const path = () => {
    c.moveTo(mx - 5, 4); c.quadraticCurveTo(mx, -1, mx + 5, 4);
    c.bezierCurveTo(mx + W * 0.3, H * 0.12, mx + W * 0.24, H * 0.55, W - 3, H * 0.74);
    c.quadraticCurveTo(W - 1, H * 0.82, W - 8, H * 0.82);
    c.lineTo(8, H * 0.82); c.quadraticCurveTo(1, H * 0.82, 3, H * 0.74);
    c.bezierCurveTo(mx - W * 0.24, H * 0.55, mx - W * 0.3, H * 0.12, mx - 5, 4); c.closePath();
  };
  disc(c, mx, H * 0.86, H * 0.12, '#b98a30');
  c.beginPath(); path(); c.fillStyle = lin(c, 0, 0, W, 0, [[0, '#a97a22'], [0.3, '#ffe9ac'], [0.55, GOLD], [1, '#8a6016']]); c.fill();
  c.fillStyle = '#7a520f'; c.fillRect(7, H * 0.66, W - 14, 2.4); c.fillRect(mx - W * 0.2, H * 0.3, W * 0.4, 2);
  c.fillStyle = 'rgba(255,248,214,.85)'; ell(c, mx - W * 0.14, H * 0.46, 3, H * 0.18, null, 0.2);
}
function snowflake(c, W) {
  const R = W / 2;
  c.strokeStyle = '#eeeceb'; c.lineCap = 'round'; c.lineWidth = Math.max(2.6, W * 0.07);
  flakeLines(c, R, R, R - 3, -Math.PI / 2);
  c.fillStyle = '#eeeceb'; star(c, R, R, R * 0.3, '#eeeceb', 0.86, 6);
  for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 3; disc(c, R + Math.cos(a) * (R - 3.5), R + Math.sin(a) * (R - 3.5), W * 0.045); }
}
function goldStar(n, inner) {
  return (c, W) => {
    const R = W / 2;
    star(c, R, R + (n === 5 ? R * 0.05 : 0), R - 0.5, GOLD, inner, n);
    c.save(); c.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (k * TAU) / n;
      poly(c, [[R, R], [R + Math.cos(a) * R, R + Math.sin(a) * R], [R + Math.cos(a + Math.PI / n) * R * inner, R + Math.sin(a + Math.PI / n) * R * inner]], 'rgba(120,76,10,.34)');
    }
    c.restore();
  };
}

/* ================= トナカイ（C34、C35） =================
 * 中の舞台のトナカイ（art-santa.js の手前の1頭）と同じ型紙と色を写した、立ち姿。
 * 座標は向こうの絵と同じ（1 = 世界 0.01、下が正、右向き）。右側の1頭は絵を左右に返す */
/* ================= 表紙を組む ================= */
export function buildCover(popup) {
  const parent = popup.coverOuter;
  // 部品の Group。(x, y) は部品表の下辺の中央
  const part = (id, x, y, lv) => {
    const g = new THREE.Group();
    g.userData = { ox: x, oy: y };
    put(parent, g, { id, x, y, lv, scope: 'cover' });
    return g;
  };

  // C01 地紙
  const base = board({
    w: 15, h: 8.4, thick: 0.01, edge: '#0c2a1b', res: 1.4, face: drawBase,
    foil: c => baseDecor(c, true),
  });
  put(parent, base, { id: 'C01', x: 0, y: -4.2, lv: 0, scope: 'cover' });

  // C02、C03 金の枠
  let g = part('C02', 0, -3.9, 1);
  sheet(g, 14.4, 7.8, outerFrame, {
    cy: 0, thick: 0.014, res: 1, edge: '#b98c3e', foilColor: '#d6a84a',
    foil: (c, W, H) => { c.lineWidth = 7; c.strokeRect(6, 6, W - 12, H - 12); for (const [x, y] of [[0, 0], [W - 40, 0], [0, H - 40], [W - 40, H - 40]]) star(c, x + 20, y + 21, 13, '#000'); },
  });
  g = part('C03', 0, -3.68, 1);
  sheet(g, 13.95, 7.36, innerFrame, { cy: 0, thick: 0.012, res: 1, edge: '#b98c3e', foilColor: '#d6a84a', foil: (c, W, H) => innerFrameFoil(c, W, H) });

  // C04 電球80個（金の口金 + 灯り）
  g = part('C04', 0, -3.55, 2);
  const rimGeo = new THREE.TorusGeometry(0.066, 0.017, 8, 20);
  BULBS.forEach(([x, y], i) => {
    const rim = new THREE.Mesh(rimGeo, goldMat());
    rim.position.set(x, y + 3.55, 0.004);
    g.add(rim);
    glow(g, { x, y: y + 3.55, z: 0.016, r: 0.056, color: '#ffdc8c', n: 15, phi: (-(i % 3) * TAU) / 3, gain: 2.1 });
  });

  // C20、C21 もみの木（3段を重ねる）
  for (const [id, x] of [['C20', -4.6], ['C21', 4.6]]) {
    g = part(id, x, -0.2, 3);
    const s = id === 'C20' ? 0 : 7;
    const cy = -0.2 + 1.65;
    sheet(g, 0.62, 0.5, trunk, { cx: x, cy: 0.06, thick: 0.04, res: 2.2, edge: '#3a2012' });
    const tiers = id === 'C20'
      ? [[152, 298, 98, '#1d5a38', '#2f8a57'], [82, 220, 80, '#267a4b', '#3a9a63'], [14, 138, 58, '#2f8a57', '#4cae74']]
      : [[190, 304, 88, '#14505a', '#2b8079'], [134, 252, 78, '#1b6466', '#379488'], [72, 190, 62, '#247a74', '#4cab98'], [10, 122, 42, '#2f8c80', '#6cc4ac']];
    tiers.forEach(([top, bot, half, dark, hi], i) => {
      sheet(g, 2.0, 3.3, tier(top, bot, half, dark, hi, 2001 + s + i), { cx: x, cy, z: 0.008 + i * 0.012, thick: 0.035, edge: '#9fd2ad' });
    });
    garland(g, x, [[0.72, 0.68, 0.14], [1.52, 0.5, 0.1], [2.24, 0.3, 0.07]]);
    g.scale.set(TREE_K, TREE_K, 1);
    g.position.x = Math.sign(x) * TREE_X;
    g.position.y += LIFT;
  }
  // 木の上の飾りは、片側ずつ木の根元を原点にして、木と一緒に縮めて移す
  const onTree = (holder, x) => {
    const sub = new THREE.Group();
    sub.userData = { ox: x, oy: -0.2 };
    sub.position.set(Math.sign(x) * TREE_X - holder.userData.ox, -0.2 + LIFT - holder.userData.oy, 0);
    sub.scale.set(TREE_K, TREE_K, 1);
    holder.add(sub);
    return sub;
  };

  // C22 木の星
  g = part('C22', 0, 2.9, 5);
  for (const x of [-4.6, 4.6]) {
    sheet(onTree(g, x), 0.56, 0.56, goldStar(5, 0.48), {
      cx: x, cy: 3.175, thick: 0.05, res: 2.6, edge: '#a9822f',
      foil: (c, W) => star(c, W / 2, W / 2 + 1.4, W / 2 - 4, '#000', 0.48),
    });
  }

  // C23 木の玉16個
  g = part('C23', 0, 0.1, 4);
  const spots = [[-0.62, 0.48, 'r'], [0.1, 0.34, 'g'], [0.66, 0.56, 'w'], [-0.34, 1.02, 'w'], [0.36, 1.14, 'r'], [-0.42, 1.74, 'g'], [0.22, 1.86, 'w'], [-0.06, 2.44, 'r']];
  for (const x of [-4.6, 4.6]) {
    const side = onTree(g, x);
    for (const [dx, y, k] of spots) {
      const m = x > 0 ? -1 : 1;
      shinyBall(side, x + dx * m, y, 0.055, 0.092, k === 'r' ? '#c4182a' : k === 'g' ? '#f0c56a' : '#f4efe2', { metal: k === 'g' ? 0.85 : 0.18, roughness: k === 'g' ? 0.28 : 0.22 });
    }
  }

  // C24 雪の丘と、木の下の小さな贈り物
  g = part('C24', 0, -0.45, 4);
  // 絵は 1300×80 の座標のまま、紙の高さだけ縮める
  sheet(g, 13.0, HILL_H, (c, W, H) => { c.scale(1, H / 80); snowHills(c, W, 80); }, { cy: -0.52 + HILL_H / 2, thick: 0.05, res: 1.2, edge: SNOW_SH, z: 0.01 });
  for (const [x, y, w, h, body, dots, band, rot] of [
    [-5.98, -0.3, 0.52, 0.5, ['#e2333f', WINE], '#ffe2b0', CREAM, 0.06],
    [-4.76, -0.4, 0.42, 0.4, ['#2f8a57', '#14432b'], '#eef3ee', GOLD, -0.08],
    [5.96, -0.32, 0.46, 0.44, ['#f4efe2', '#c9c2b2'], RED, RED, -0.06],
    [4.78, -0.42, 0.4, 0.38, ['#e2333f', WINE], '#ffe2b0', GOLD, 0.09],
  ]) sheet(g, w, h, (c, W, H) => giftCard(c, W, H, body, dots, band), { cx: x, cy: y + 0.06 + LIFT, z: 0.085, rot, thick: 0.06, res: 2.4, edge: '#e9dfc8' });

  // C29 斜めリボン、C30 蝶結び
  g = part('C29', -5.95, 1.7, 6);
  sheet(g, 2.5, 2.1, diagonalRibbon, { cx: -5.95, cy: 2.75, thick: 0.05, res: 1.8, edge: '#7a0f1c', foil: c => ribbonLines(c) });
  g.position.set(-6.1, 2.03, g.position.z);    // 左の木の星に掛からないように、少し小さくして角へ寄せる
  g.scale.set(0.85, 0.85, 1);
  g = part('C30', -5.9, 2.2, 8);
  ribbonBow(g, 1.46, 1.1, -5.9, 2.72, 0.38);
  g.position.set(-6.14, 2.56, g.position.z);
  g.scale.set(0.85, 0.85, 1);

  // C31 柊と鈴
  g = part('C31', 6.15, 2.4, 6);
  {
    const cx = 6.12, cy = 3.08;
    for (const [dx, dy, a, w, h, col, hi, z] of [
      [-0.36, 0.12, 2.75, 0.8, 0.42, '#1d5a38', '#2f8a57', 0],
      [0.34, 0.2, 0.55, 0.78, 0.42, '#267a4b', '#4cae74', 0.008],
      [0.05, 0.3, 1.66, 0.62, 0.34, '#1d5a38', '#3a9a63', 0.016],
      [0.3, -0.14, -0.35, 0.66, 0.36, '#1d5a38', '#2f8a57', 0.004],
      [-0.32, -0.18, -2.5, 0.6, 0.34, '#267a4b', '#4cae74', 0.012],
    ]) sheet(g, w * 1.14, h * 1.14, hollyLeaf(col, hi), { cx: cx + dx * 1.1, cy: cy + dy * 1.1, z, rot: a, thick: 0.04, res: 2.2, edge: '#0e3a24' });
    for (const [x, y, a] of [[cx - 0.2, cy - 0.34, -0.3], [cx + 0.2, cy - 0.42, 0.24]]) {
      sheet(g, 0.06, 0.34, (c, W, H) => { c.fillStyle = RED; c.fillRect(0, 0, W, H); }, { cx: (x + cx) / 2, cy: cy - 0.16, z: 0.03, rot: a * 1.5, thick: 0.02, edge: RED_D });
      sheet(g, 0.44, 0.48, bellCup, { cx: x, cy: y, z: 0.045, rot: a, thick: 0.08, res: 2.6, edge: '#8a6420', foil: (c, W, H) => { c.fillRect(W * 0.22, H * 0.1, W * 0.2, H * 0.6); c.fillRect(W * 0.55, H * 0.2, W * 0.12, H * 0.5); c.fillRect(8, H * 0.7, W - 16, H * 0.1); } });
    }
    for (const [dx, dy, r] of [[-0.11, 0.03, 0.1], [0.1, 0.07, 0.092], [0.01, -0.12, 0.086]]) shinyBall(g, cx + dx, cy + dy, 0.12, r, '#c4182a', { cap: false });
  }

  // C32 金の星の散らし14個
  g = part('C32', 0, -1.9, 2);
  [[-2.4, 3.05, 0.22, 4], [2.35, 3.05, 0.3, 5], [-4.1, 2.65, 0.34, 5], [4.1, 2.75, 0.2, 4],
    [-1.98, -0.28, 0.2, 4], [1.98, -0.26, 0.26, 5], [-6.35, -1.45, 0.22, 5], [6.35, -1.3, 0.24, 4],
    [-6.3, 1.45, 0.24, 4], [6.3, 0.72, 0.3, 5], [-5.6, -1.2, 0.34, 5], [5.7, -1.12, 0.22, 4],
    [6.15, -1.75, 0.18, 5], [-6.4, 0.02, 0.16, 4]].forEach(([x, y, s, n], i) => {
    const inner = n === 4 ? 0.24 : 0.48;
    sheet(g, s, s, goldStar(n, inner), {
      cx: x, cy: y, rot: ((i * 37) % 11) * 0.05 - 0.25, thick: 0.035, res: 3, edge: '#a9822f',
      foil: (c, W) => star(c, W / 2, W / 2 + (n === 5 ? W * 0.025 : 0), W / 2 - 1.5, '#000', inner, n),
    });
  });

  // C33 雪の結晶8個
  g = part('C33', 0, -3.3, 2);
  [[-6.4, 0.72, 0.42], [-6.2, -1.95, 0.5], [-5.45, -2.72, 0.36], [6.2, 1.55, 0.54], [6.4, 0.12, 0.3],[6.05, -2.4, 0.62], [-3.25, -2.62, 0.4], [3.35, -2.7, 0.36]].forEach(([x, y, s], i) => {
    sheet(g, s, s, snowflake, {
      cx: x, cy: y, rot: i * 0.23, thick: 0.03, res: 2.8, edge: SNOW_SH,
      foil: (c, W) => star(c, W / 2, W / 2, W * 0.12, '#000', 0.5, 6),
    });
  });

  return { set() {} };   // 覗くヒナはまばたきしない（目は軸を持たない型紙の部品）
}

function innerFrameFoil(c, W, H) {
  const gap = 246, mid = W / 2;
  c.fillRect(0, 0, W, 5); c.fillRect(0, 0, 5, H); c.fillRect(W - 5, 0, 5, H);
  c.fillRect(0, H - 5, mid - gap, 5); c.fillRect(mid + gap, H - 5, mid - gap, 5);
}

/* ================= 机の小物（D） =================
 * 机は y=0。紙の絵の「上」は奥（-z）。カードは |x| ≤ 7.5 なので、小物は |x| 7.7 より外に置く */
function branch(seed, dark, light) {
  return (c, W, H) => {
    const r = rng(seed), m = H / 2;
    c.lineCap = 'round';
    const twig = (x0, y0, ang, len, size) => {
      const n = Math.round(len / 5.2);
      for (let i = 0; i < n; i++) {
        const t = i / n, x = x0 + Math.cos(ang) * len * t, y = y0 + Math.sin(ang) * len * t;
        const l = size * (1 - t * 0.5) * (0.8 + r() * 0.4);
        for (const s of [-1, 1]) {
          const a = ang + s * (0.75 + r() * 0.25);
          c.strokeStyle = r() < 0.55 ? dark : r() < 0.8 ? light : '#0d2f1e'; c.lineWidth = 3;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
          if (r() < 0.1) disc(c, x + Math.cos(a) * l, y + Math.sin(a) * l, 2.6, SNOW);
        }
      }
      c.strokeStyle = '#6b4a2b'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + Math.cos(ang) * len * 0.92, y0 + Math.sin(ang) * len * 0.92); c.stroke();
    };
    twig(12, m, -0.04, W - 46, 36);
    twig(W * 0.24, m - 2, -0.55, W * 0.42, 28);
    twig(W * 0.34, m + 2, 0.5, W * 0.44, 28);
    twig(W * 0.55, m - 4, -0.42, W * 0.26, 22);
  };
}

const flat = (obj, x, y, z, ry) => { obj.rotation.set(-Math.PI / 2, 0, ry); obj.position.set(x, y, z); return obj; };
const solid = m => { m.castShadow = m.receiveShadow = true; return m; };

function canvasMat(w, h, draw, extra = {}) {
  const c = mkCanvas(w, h);
  draw(c.getContext('2d'), c.width, c.height);
  return paperMaterial({ map: colorTexture(c), rough: 0.8, grain: 0.4, tone: 0.35, ...extra });
}

function scaleGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.085, 0.03, 0.09, 0.12);
  s.quadraticCurveTo(0.06, 0.19, 0, 0.2);
  s.quadraticCurveTo(-0.06, 0.19, -0.09, 0.12);
  s.quadraticCurveTo(-0.085, 0.03, 0, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 5 });
}

// 松ぼっくり。軸は +y、長さ len、太さ R。うろこを黄金角で積む
function pinecone(seed, len, R) {
  const g = new THREE.Group(), r = rng(seed), N = 84;
  const geo = scaleGeometry();
  const mat = paperMaterial({ color: '#ffffff', rough: 0.85 });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  const tips = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 8, 6), paperMaterial({ color: SNOW }), 26);
  mesh.frustumCulled = tips.frustumCulled = false;
  const d = new THREE.Object3D(), col = new THREE.Color();
  let tip = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, a = i * 2.39996323;
    const q = R * Math.sin(Math.PI * (0.2 + 0.74 * u)) * (1 - u * 0.28);
    const size = (R / 0.3) * (1.12 - u * 0.42);
    const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const out = radial.clone().multiplyScalar(0.85).add(new THREE.Vector3(0, 0.55, 0)).normalize();
    d.position.copy(radial).multiplyScalar(q * 0.45);
    d.position.y = (u - 0.5) * len - 0.05;
    const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const nrm = new THREE.Vector3().crossVectors(side, out).normalize();
    const xAxis = new THREE.Vector3().crossVectors(out, nrm);
    d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, out, nrm));
    d.scale.setScalar(size);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    mesh.setColorAt(i, col.set(i % 3 === 0 ? '#8a5530' : i % 3 === 1 ? '#5d3720' : '#74462a').multiplyScalar(0.9 + r() * 0.35));
    if (i % 3 === 0 && tip < 26) {
      d.position.addScaledVector(out, 0.185 * size);
      d.scale.setScalar(0.8 + r() * 0.6);
      d.updateMatrix();
      tips.setMatrixAt(tip++, d.matrix);
    }
  }
  tips.count = tip;
  mesh.castShadow = mesh.receiveShadow = true;
  tips.castShadow = false;
  const core = solid(new THREE.Mesh(new THREE.SphereGeometry(R * 0.62, 16, 12), paperMaterial({ color: '#3a2012' })));
  core.scale.y = (len * 0.5) / (R * 0.62);
  g.add(core, mesh, tips);
  return g;
}

// 玉飾り（模様つき）。机に置くと口金が少し寝る
function ornament(r, kind, seed) {
  const g = new THREE.Group();
  const red = kind !== 'gold';
  const c = mkCanvas(512, 256), k = c.getContext('2d'), R = rng(seed);
  k.fillStyle = red ? '#c4182a' : '#e7bc5a'; k.fillRect(0, 0, 512, 256);
  k.fillStyle = red ? '#f6d78c' : '#fff0bd';
  k.fillRect(0, 108, 512, 6); k.fillRect(0, 142, 512, 6);
  for (let i = 0; i < 16; i++) { const x = i * 32 + 16; star(k, x, 128, 11, red ? '#f6d78c' : '#a3141f'); disc(k, x, 86, 4, red ? '#fbf7ee' : '#fff6d8'); disc(k, x, 170, 4); }
  for (let i = 0; i < 90; i++) disc(k, R() * 512, R() * 256, 1 + R() * 1.6, 'rgba(255,240,210,.55)');
  const ball = solid(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.MeshStandardMaterial({ map: colorTexture(c), roughness: red ? 0.2 : 0.26, metalness: red ? 0.35 : 0.85 })));
  const cap = solid(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.28, r * 0.28, 18), goldMat()));
  cap.position.y = r * 1.06;
  const loop = new THREE.Mesh(new THREE.TorusGeometry(r * 0.13, r * 0.03, 8, 18), goldMat());
  loop.position.y = r * 1.28;
  g.add(ball, cap, loop);
  return g;
}

function cane(flip) {
  const pts = [[0, 0.9], [0, 0.3], [0, -0.35], [0.03, -0.66], [0.16, -0.84], [0.36, -0.86], [0.47, -0.7], [0.48, -0.52]]
    .map(([x, z]) => new THREE.Vector3(x * flip, 0, -z));
  const curve = new THREE.CatmullRomCurve3(pts);
  const c = mkCanvas(512, 64), k = c.getContext('2d');
  k.fillStyle = '#fbf7ee'; k.fillRect(0, 0, 512, 64);
  for (let x = -96; x < 560; x += 52) { poly(k, [[x, 0], [x + 24, 0], [x + 56, 64], [x + 32, 64]], '#d42a36'); poly(k, [[x + 34, 0], [x + 39, 0], [x + 71, 64], [x + 66, 64]], '#d42a36'); }
  const mat = new THREE.MeshStandardMaterial({ map: colorTexture(c), roughness: 0.3, metalness: 0.05 });
  const g = new THREE.Group();
  g.add(solid(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.085, 16), mat)));
  for (const u of [0, 1]) {
    const e = solid(new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.3 })));
    e.position.copy(curve.getPoint(u));
    g.add(e);
  }
  return g;
}

function giftBox(w, h, d, base, pattern, band, seed) {
  const g = new THREE.Group();
  const paint = (c, W, H) => {
    c.fillStyle = base; c.fillRect(0, 0, W, H);
    const r = rng(seed);
    for (let y = 12, j = 0; y < H; y += 26, j++) for (let x = 12 + (j % 2) * 16; x < W; x += 32) {
      if (j % 2) star(c, x, y, 7, pattern); else disc(c, x, y, 4.4, pattern);
    }
    for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.09)'; c.fillRect(r() * W, r() * H, 2, 1); }
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, H - 8, W, 8);
  };
  const mat = canvasMat(192, 192, paint);
  const body = solid(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  body.position.y = h / 2;
  const lid = solid(new THREE.Mesh(new THREE.BoxGeometry(w * 1.07, h * 0.26, d * 1.07), mat));
  lid.position.y = h * 0.93;
  g.add(body, lid);
  const bm = paperMaterial({ color: band, rough: 0.55 });
  const top = h * 1.06;
  for (const [bw, bh, bd, x, y, z] of [
    [w * 0.15, 0.014, d * 1.09, 0, top + 0.007, 0], [w * 1.09, 0.012, d * 0.15, 0, top + 0.006, 0],
    [w * 0.15, top, 0.014, 0, top / 2, d * 0.542], [w * 0.15, top, 0.014, 0, top / 2, -d * 0.542],
    [0.014, top, d * 0.15, w * 0.542, top / 2, 0], [0.014, top, d * 0.15, -w * 0.542, top / 2, 0],
  ]) {
    const m = solid(new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bm));
    m.position.set(x, y, z);
    g.add(m);
  }
  const loopGeo = new THREE.TorusGeometry(w * 0.14, w * 0.038, 8, 28);
  for (const m of [-1, 1]) {
    const loop = solid(new THREE.Mesh(loopGeo, bm));
    loop.scale.set(1.25, 0.75, 1.6);
    loop.position.set(m * w * 0.15, top + w * 0.09, 0);
    loop.rotation.set(-0.35, 0, m * 0.42);
    g.add(loop);
  }
  const knot = solid(new THREE.Mesh(new THREE.SphereGeometry(w * 0.075, 14, 10), bm));
  knot.position.y = top + w * 0.05;
  g.add(knot);
  return g;
}

// 机の上でうねるリボン。pts は [x, z, ひねり]
function curlRibbon(pts, width, color, edge) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const N = 90, pos = [], uv = [], idx = [];
  const half = width / 2, side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = curve.getPoint(u), tan = curve.getTangent(u);
    const k = u * (pts.length - 1), a = Math.min(pts.length - 2, Math.floor(k));
    const tw = pts[a][2] + (pts[a + 1][2] - pts[a][2]) * smooth(0, 1, k - a);
    side.crossVectors(tan, up).normalize().multiplyScalar(Math.cos(tw)).addScaledVector(up, Math.sin(tw));
    const y = 0.022 + Math.abs(Math.sin(tw)) * half;
    for (const s of [-1, 1]) { pos.push(p.x + side.x * half * s, y + side.y * half * s, p.z + side.z * half * s); uv.push(u, (s + 1) / 2); }
    if (i < N) { const n = i * 2; idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = canvasMat(512, 64, (c, W, H) => {
    c.fillStyle = lin(c, 0, 0, 0, H, [[0, edge], [0.14, edge], [0.15, color], [0.5, color === RED ? '#f4525c' : '#fff0bd'], [0.85, color], [0.86, edge], [1, edge]]);
    c.fillRect(0, 0, W, H);
  }, { side: THREE.DoubleSide, rough: 0.42 });
  return solid(new THREE.Mesh(geo, mat));
}

// ろうそく。炎は紙の明るさまで（ブルームの境目 1.15 を超えない）。まわりは薄い光の板
let haloTex = null, flameGeo = null;
function glowTexture() {
  if (haloTex) return haloTex;
  const c = mkCanvas(128, 128), g = c.getContext('2d');
  halo(g, 64, 64, 64, '255,184,92', 1);
  haloTex = colorTexture(c);
  return haloTex;
}
function candle(radius, height, flames, n) {
  const g = new THREE.Group();
  const wax = canvasMat(256, 256, (c, W, H) => {
    c.fillStyle = lin(c, 0, 0, 0, H, [[0, '#ffdf9c'], [0.14, '#fbf1da'], [0.7, '#f1e4c6'], [1, '#d8c8a4']]); c.fillRect(0, 0, W, H);
    c.fillStyle = '#c4182a'; c.fillRect(0, H * 0.66, W, H * 0.12);
    c.fillStyle = '#e7bc5a'; c.fillRect(0, H * 0.645, W, H * 0.015); c.fillRect(0, H * 0.78, W, H * 0.015);
    for (let x = 16; x < W; x += 32) star(c, x, H * 0.72, 8, '#fbe7b0');
  }, { rough: 0.55 });
  const body = solid(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 36, 1), wax));
  body.position.y = height / 2 + 0.07;
  const top = height + 0.07;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.14, 10, 32), paperMaterial({ color: '#fbf1da', rough: 0.5 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = top;
  const dish = solid(new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.55, radius * 1.35, 0.07, 40), goldMat()));
  dish.position.y = 0.035;
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 6), new THREE.MeshStandardMaterial({ color: '#2a1a10' }));
  wick.position.y = top + 0.05;
  g.add(body, rim, dish, wick);
  for (const [a, len] of [[0.3, 0.3], [2.4, 0.18], [4.1, 0.42], [5.2, 0.22]]) {
    const drip = solid(new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.11, height * len, 4, 8), rim.material));
    drip.position.set(Math.cos(a) * radius * 0.96, top - (height * len) / 2 - 0.02, Math.sin(a) * radius * 0.96);
    g.add(drip);
  }
  if (!flameGeo) {
    const prof = [[0, 0], [0.055, 0.035], [0.078, 0.09], [0.062, 0.16], [0.03, 0.235], [0, 0.31]].map(([x, y]) => new THREE.Vector2(x, y));
    flameGeo = new THREE.LatheGeometry(prof, 20);
    const p = flameGeo.attributes.position, col = [], k = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.31;
      k.set(y < 0.3 ? '#fff6cf' : y < 0.62 ? '#ffd45e' : '#ff8a22');
      col.push(k.r, k.g, k.b);
    }
    flameGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const flame = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  flame.position.y = top + 0.08;
  const core = new THREE.Group();
  core.position.y = flame.position.y;
  flame.position.y = 0;
  core.scale.setScalar(1.4);
  core.add(flame);
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: glowTexture(), opacity: 0.45, ...add }));
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = top + 0.2;
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: glowTexture(), opacity: 0.24, ...add }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.012;
  g.add(core, aura, pool);
  flames.push({ flame, aura, pool, n });
  return g;
}

export function buildDesk(scene) {
  const group = (id, x, z) => {
    const g = new THREE.Group();
    g.name = id;
    g.position.set(x, 0, z);
    scene.add(g);
    return g;
  };
  // 部品の中の置き場所は、世界の (x, z) で書く
  const at = (g, obj, x, z, y = 0, ry = 0) => {
    obj.position.set(x - g.position.x, y, z - g.position.z);
    if (ry) obj.rotation.y = ry;
    g.add(obj);
    return obj;
  };
  const flames = [];

  // D01 松の枝4本（左右の奥と手前）と、ろうそく
  let g = group('D01', 0, -1.0);
  const sprays = [branch(3001, '#14432b', '#1d5a38'), branch(3002, '#1d5a38', '#2f8a57')];
  const spray = (x, z, ang, len, k, y) => {
    const m = cut({ w: len, h: len * 0.5, thick: 0.035, res: 1, edge: '#0b2a19', anchor: 'center', draw: sprays[k] });
    flat(m, x - g.position.x, y, z - g.position.z, ang);
    g.add(m);
  };
  for (const [x, z, ang, len] of [[-8.75, -2.7, 2.25, 2.7], [-8.6, 0.55, 3.5, 2.5], [8.7, -2.6, 0.9, 2.7], [8.55, 0.6, -0.5, 2.6]]) {
    spray(x, z, ang, len, 0, 0.05);
    spray(x + Math.cos(ang + 0.7) * 0.22, z - Math.sin(ang + 0.7) * 0.22, ang + 0.62, len * 0.72, 1, 0.1);
    spray(x - Math.cos(ang) * 0.1, z + Math.sin(ang) * 0.1, ang - 0.7, len * 0.6, 1, 0.14);
  }
  at(g, candle(0.25, 1.05, flames, 13), -8.35, -2.75);
  at(g, candle(0.2, 0.7, flames, 17), -8.85, -2.35);
  at(g, candle(0.24, 0.85, flames, 11), 8.55, 2.3);

  // D02 赤い玉飾り3個
  g = group('D02', -8.4, 0.9);
  [[-8.2, 0.75, 0.34, 0.5], [-8.75, 1.35, 0.3, -0.9], [-8.05, -0.85, 0.27, 1.8]].forEach(([x, z, r, tilt], i) => {
    const o = ornament(r, 'red', 3100 + i);
    o.rotation.set(0.75, tilt, 0.25);
    at(g, o, x, z, r);
  });
  // D03 金の玉飾り3個
  g = group('D03', 8.4, 0.6);
  [[8.15, 0.3, 0.3, -0.4], [8.75, 0.95, 0.25, 0.8], [8.2, -1.25, 0.24, -1.5]].forEach(([x, z, r, tilt], i) => {
    const o = ornament(r, 'gold', 3200 + i);
    o.rotation.set(0.7, tilt, -0.2);
    at(g, o, x, z, r);
  });
  // D04 松ぼっくり4個（寝かせる）
  g = group('D04', -8.6, -1.6);
  [[-8.35, -1.55, 0.9, 0.34, 0.6], [-8.95, -0.85, 0.72, 0.28, 2.5], [8.15, -2.05, 0.82, 0.31, -0.7], [9.32, 1.55, 0.68, 0.27, 1.3]].forEach(([x, z, len, R, a], i) => {
    const cone = pinecone(3300 + i, len, R);
    cone.rotation.set(Math.PI / 2 - 0.12, 0, a, 'YXZ');
    cone.rotation.set(0, a, Math.PI / 2 - 0.1);
    at(g, cone, x, z, R * 0.86);
  });
  // D05 杖キャンディ2本（寝かせる）
  g = group('D05', 8.6, -0.8);
  const c1 = at(g, cane(1), 8.75, -0.7, 0.19, 0.42);
  c1.rotation.z = 0.02;
  at(g, cane(-1), 8.55, 3.5, 0.1, -0.85);
  // D06 小さな贈り物2個と、ほどけたリボン
  g = group('D06', -8.8, 2.4);
  at(g, giftBox(0.92, 0.62, 0.92, '#267a4b', '#eef3ee', '#e7bc5a', 3401), -8.7, 2.45, 0, 0.35);
  at(g, giftBox(0.66, 0.46, 0.66, '#c4182a', '#fbe7b0', '#fbf7ee', 3402), -8.3, 3.55, 0, -0.45);
  const rib = (pts, w, col, edge) => { const m = curlRibbon(pts, w, col, edge); m.position.set(-g.position.x, 0, -g.position.z); g.add(m); };
  rib([[-9.9, 3.2, 0], [-9.1, 3.55, 0.2], [-8.9, 4.3, 1.1], [-8.2, 4.55, 0.1], [-7.95, 5.3, -0.9], [-8.6, 5.7, 0]], 0.2, RED, '#e7bc5a');
  rib([[9.7, 1.3, 0], [8.95, 1.6, 0.9], [8.1, 1.35, 0], [7.95, 2.0, -0.8], [8.05, 3.0, 0.2], [8.6, 3.35, 1.0], [9.4, 3.25, 0]], 0.17, RED, '#e7bc5a');

  // 炎のゆらぎ（常時）。t は経過秒。n はろうそくごとのずれ（3 本がそろって揺れないように）
  return {
    update(t) {
      for (const f of flames) {
        const a = TAU * t + f.n * 1.7;
        const k = 1 + 0.11 * Math.sin(a * 1.3 + f.n) + 0.07 * Math.sin(a * 3.1) + 0.04 * Math.sin(a * 6.7 + 1.3);   // 高さ
        f.flame.scale.set(1 - (k - 1) * 0.6, k, 1 - (k - 1) * 0.6);
        f.flame.rotation.z = 0.13 * Math.sin(a * 0.9) + 0.07 * Math.sin(a * 2.3 + f.n);                            // 傾き（根元が軸）
        f.aura.material.opacity = 0.45 + 0.9 * (k - 1);
        f.pool.material.opacity = 0.24 + 0.45 * (k - 1);
      }
    },
  };
}
