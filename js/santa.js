// ひよこサンタ（ホリデーカードの art-santa.js から、ヒナ本体だけを写したもの）。そり・トナカイ・手綱・荷物・マフラーは外してある。
// 座標の約束: 絵は「1 = 世界 0.01」、原点は台（carrier）の中心＝ヒナの頭の中心、下が正。
// 顔の部品は型紙の単位 u（= 頭の幅の 1/100 = 2.1）で描く。紙の部品は全部 cut.js の厚紙（canvas に描いて切り抜く）。
import { THREE, rng } from './lib.js';
import { cut } from './cut.js';
import { put } from './put.js';
import { cheerAt, DURATION as CHEER_T } from './cheer.js';

const BACK = '#1b5840';             // 紙の裏（実際の裏は cut.js の色紙 backpaper.js）
const BODY_K = 0.80, HEAD_K = 1.0;
const CHICK_K = 0.71;               // ヒナ全体（衣装と帽子を含む）の大きさ
const TAU = Math.PI * 2;
const U = 2.1;                       // 型紙の1u（絵の座標）。頭の幅 100u = 世界 2.1
const K = U / 2;                     // SPEC の顔の位置（u=0.02）からの拡大率

const YELLOW = '#ffd326', FUR = '#fbf7ee';
const RED = '#d42a36', RED_D = '#9c1524', INK = '#17120f';
const GOLD = '#e7bc5a', GOLD_L = '#fbe7b0', CREAM_EDGE = '#f3e7d0';

/* ---------- 描くための小道具 ---------- */
const P = d => (d instanceof Path2D ? d : new Path2D(d));
const fill = (c, d, color) => { c.fillStyle = color; c.fill(P(d)); };
const line = (c, d, color, width) => { c.strokeStyle = color; c.lineWidth = width; c.stroke(P(d)); };
function oval(x, y, rx, ry = rx, rot = 0) { const p = new Path2D(); p.ellipse(x, y, rx, ry, rot, 0, TAU); return p; }
const dot = (c, x, y, rx, color, ry = rx, rot = 0) => fill(c, oval(x, y, rx, ry, rot), color);
function poly(pts) { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; }
function starPath(x, y, r, inner = 0.45, n = 5, rot = 0) {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / n, q = i % 2 ? r * inner : r;
    p.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  p.closePath();
  return p;
}
function lin(c, x0, y0, x1, y1, stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
}
function rad(c, x0, y0, r0, x1, y1, r1, stops) {
  const g = c.createRadialGradient(x0, y0, r0, x1, y1, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
}
function clipped(c, d, fn) { c.save(); c.clip(P(d)); fn(); c.restore(); }
// 紙の地の粒と短い繊維（形の中だけ）
function speckle(c, d, [x0, y0, x1, y1], seed, { n, light = 'rgba(255,245,220,.16)', dark = 'rgba(70,20,10,.12)', len = 2.4, w = 0.7 } = {}) {
  const R = rng(seed), count = n ?? Math.round((x1 - x0) * (y1 - y0) * 0.05);
  clipped(c, d, () => {
    c.lineCap = 'round'; c.lineWidth = w;
    for (let i = 0; i < count; i++) {
      const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), a = R() * TAU, l = len * (0.3 + R());
      c.strokeStyle = R() < 0.5 ? light : dark;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
    }
  });
}
// 縫い目（点線）
function stitch(c, d, color, width = 1.4, dash = [5, 4]) {
  c.save(); c.setLineDash(dash); line(c, d, color, width); c.restore();
}
// 布のしわ: 暗い筋の横に明るい筋を添える
function crease(c, d, dark, light, width = 4, off = 3.5) {
  c.save(); c.lineCap = 'round';
  c.filter = 'blur(2.5px)';
  line(c, d, dark, width);
  c.translate(-off * 0.7, -off);
  line(c, d, light, width * 0.7);
  c.restore();
}
// 形の中に、ずらした影を落とす（下の紙に印刷する接する影）
function castOn(c, clip, shape, dx, dy, color, blur = 6) {
  clipped(c, clip, () => {
    c.save(); c.translate(dx, dy);
    c.filter = `blur(${blur}px)`;
    fill(c, shape, color);
    c.restore();
  });
}

/* ---------- ふわふわの白いファー ---------- */
// bumps: [x, y, r] の丸の連なり。縁に短い毛の房を足して切り抜く
function furPath(bumps, seed, tuft = 0.72) {
  const R = rng(seed), p = new Path2D();
  for (const [x, y, r] of bumps) {
    p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
    const n = Math.round((r * TAU) / 7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + R() * 0.3, l = r + (2 + R() * 3.4) * tuft, half = 2.4 / r;
      const lean = a + (R() - 0.5) * 0.3;
      p.moveTo(x + Math.cos(a - half) * r * 0.9, y + Math.sin(a - half) * r * 0.9);
      p.lineTo(x + Math.cos(lean) * l, y + Math.sin(lean) * l);
      p.lineTo(x + Math.cos(a + half) * r * 0.9, y + Math.sin(a + half) * r * 0.9);
      p.closePath();
    }
  }
  return p;
}
function furPaint(c, bumps, path, seed, { shade = 1 } = {}) {
  const R = rng(seed);
  fill(c, path, FUR);
  clipped(c, path, () => {
    // 一つ一つの房の丸み: 下が青みのある生成り、上が白
    for (const [x, y, r] of bumps) {
      c.fillStyle = rad(c, x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.05, [
        [0, 'rgba(255,255,255,.9)'], [0.55, 'rgba(251,247,238,0)'], [1, `rgba(170,156,134,${0.34 * shade})`]]);
      c.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
    }
    // 毛羽立ち
    c.lineCap = 'round';
    for (const [x, y, r] of bumps) {
      const n = Math.round(r * r * 0.22);
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, q = Math.sqrt(R()) * r * 1.15;
        const sx = x + Math.cos(a) * q, sy = y + Math.sin(a) * q;
        const d = a + (R() - 0.5) * 1.6, l = 2.5 + R() * 4.5;
        c.lineWidth = 0.7 + R() * 0.5;
        c.strokeStyle = R() < 0.55 ? 'rgba(255,255,255,.85)' : `rgba(155,138,112,${0.34 * shade})`;
        c.beginPath(); c.moveTo(sx, sy);
        c.quadraticCurveTo(sx + Math.cos(d) * l * 0.5 + 1, sy + Math.sin(d) * l * 0.5, sx + Math.cos(d + 0.4) * l, sy + Math.sin(d + 0.4) * l);
        c.stroke();
      }
    }
  });
}
// 弧に沿った丸の列
const arcBumps = (cx, cy, rad_, a0, a1, n, r, jitter = 0, seed = 5) => {
  const R = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / (n - (a1 - a0 >= TAU - 1e-6 ? 0 : 1));
    return [cx + Math.cos(a) * rad_, cy + Math.sin(a) * rad_, r * (1 + (R() - 0.5) * jitter)];
  });
};

/* ---------- 紙を1枚置く ---------- */
// box = [x0, y0, x1, y1]（絵の座標）。g.userData.at は g の位置（世界、台の座標）
function sheet(g, [x0, y0, x1, y1], draw, { z = 0, thick = 0.03, foil, edge = CREAM_EDGE, res = 1.6, cast = true, receive = true } = {}) {
  const wrap = fn => c => { c.translate(-x0, -y0); c.lineCap = c.lineJoin = 'round'; fn(c); };
  const m = cut({ w: (x1 - x0) / 100, h: (y1 - y0) / 100, thick, res, edge, back: BACK, draw: wrap(draw), foil: foil && wrap(foil) });
  const [gx, gy] = g.userData.at || [0, 0];
  m.position.set((x0 + x1) / 200 - gx, -y1 / 100 - gy, z);
  if (m.children[0]) { m.children[0].castShadow = cast; m.children[0].receiveShadow = receive; }
  g.add(m);
  return m;
}
// 部品表の id の Group を面に置く。(x, y) は Group の位置（世界）
function part(parent, id, lv, x = 0, y = 0) {
  const g = new THREE.Group();
  g.userData.at = [x, y];
  return put(parent, g, { id, x, y, lv });
}

/* =================== 顔まわりの形（型紙の u） =================== */
const HEAD_RX = 50, HEAD_RY = 48;
function headPath(grow = 0) {
  const p = new Path2D(), rx = HEAD_RX + grow, ry = HEAD_RY + grow;
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * TAU, cs = Math.cos(a), sn = Math.sin(a);
    const e = sn > 0 ? 2 / 2.3 : 1;      // 下半分は少し角張った丸
    p.lineTo(Math.sign(cs) * Math.abs(cs) ** e * rx, Math.sign(sn) * Math.abs(sn) ** e * ry);
  }
  p.closePath();
  return p;
}

// 型紙の u で書いた道を、絵の座標（px）へ
const PU = d => { const p = new Path2D(); p.addPath(new Path2D(d), new DOMMatrix().scale(U, U)); return p; };
// 元のキャラの写真と同じ卵形のフード。上が少し尖り、肩へ布が流れる
const HOOD = PU('M 0 -80 C 24 -79 67 -55 69 -4 C 70 24 62 36 65 50 C 69 66 58 74 42 74 L -42 74 C -58 74 -69 66 -65 50 C -62 36 -70 24 -69 -4 C -67 -55 -24 -79 0 -80 Z');
// 顔の開口（頭の上を少し隠す）と、その外の前の縁
const OPEN_U = 'M 0 -40 C 32 -40 55 -23 55 8 C 55 37 34 54 0 54 C -34 54 -55 37 -55 8 C -55 -23 -32 -40 0 -40 Z';
const RIM_U = 'M 0 -51 C 40 -51 65 -30 65 8 C 65 43 42 65 0 65 C -42 65 -65 43 -65 8 C -65 -30 -40 -51 0 -51 Z';
// サンタ帽。フードの頭頂にかぶせ、先は左の外へ大きく垂れる
const HAT = PU('M 50 -55 C 48 -76 30 -93 4 -93 C -30 -95 -66 -90 -84 -68 C -94 -58 -97 -50 -93 -43 L -80 -43 C -78 -52 -68 -62 -56 -60 C -52 -56 -49 -54 -48 -52 C -20 -62 20 -62 50 -55 Z');
// 帽子の白いふち（フードの頭頂の弧）
const BAND = Array.from({ length: 15 }, (_, i) => {
  const u = i / 14, x = -108 + 216 * u, k = 1 - (x / 108) ** 2;
  return [x, -114 - 24 * k + (i % 2 ? 1.5 : -1.5), 14.5 + 2 * k + (i % 3) * 0.8];
});

/* =================== ヒナの顔と頭 =================== */
function buildHead(carrier) {
  // S07 フードの外側（卵形の赤い布）
  const s07 = part(carrier, 'S07', 3);
  sheet(s07, [-152, -172, 152, 159], c => {
    fill(c, HOOD, rad(c, -56, -96, 10, -6, -20, 196, [[0, '#ee4b55'], [0.42, RED], [0.82, '#b01c2a'], [1, '#8a1020']]));
    speckle(c, HOOD, [-150, -170, 150, 156], 11, { n: 2900, light: 'rgba(255,190,170,.24)', dark: 'rgba(80,0,10,.22)' });
    // 頭の丸みと、肩へ流れる布のしわ
    crease(c, 'M -96 -108 C -124 -76 -134 -36 -130 6', 'rgba(90,0,12,.5)', 'rgba(255,150,140,.55)', 9, 5);
    crease(c, 'M 112 -92 C 132 -56 138 -20 130 18', 'rgba(90,0,12,.42)', 'rgba(255,150,140,.4)', 7, 4);
    crease(c, 'M -126 70 C -112 90 -100 116 -80 134', 'rgba(90,0,12,.6)', 'rgba(255,140,130,.45)', 8);
    crease(c, 'M 126 66 C 114 88 98 114 80 132', 'rgba(90,0,12,.6)', 'rgba(255,140,130,.45)', 8);
    castOn(c, HOOD, HAT, 6, 12, 'rgba(60,0,8,.55)', 6);
    castOn(c, HOOD, PU(RIM_U), 4, 9, 'rgba(60,0,8,.5)', 9);
    stitch(c, PU('M -56 66 C -66 54 -61 34 -64 -4 C -64 -36 -46 -62 -22 -71'), 'rgba(255,205,190,.7)', 1.6, [6, 5]);
    stitch(c, PU('M 56 66 C 66 54 61 34 64 -4 C 64 -36 46 -62 22 -71'), 'rgba(255,205,190,.7)', 1.6, [6, 5]);
  }, { thick: 0.05, edge: '#f3b9ac' });

  // S15 フードの内側の影
  const open = PU(OPEN_U);
  const s15 = part(carrier, 'S15', 4);
  sheet(s15, [-120, -88, 120, 118], c => {
    const d = PU('M 0 -42 C 33 -42 57 -24 57 8 C 57 39 35 56 0 56 C -35 56 -57 39 -57 8 C -57 -24 -33 -42 0 -42 Z');
    fill(c, d, rad(c, 0, 16, 40, 0, 10, 126, [[0, '#4a0b13'], [0.7, '#30050b'], [1, '#1c0206']]));
    speckle(c, d, [-120, -88, 120, 118], 12, { n: 700, light: 'rgba(255,140,120,.12)', dark: 'rgba(0,0,0,.22)' });
    castOn(c, d, headPathPx(), 0, 5, 'rgba(10,0,2,.7)', 8);
  }, { edge: '#3a070d' });

  // S17 頭
  const head = headPath();
  const s17 = part(carrier, 'S17', 6);
  sheet(s17, [-106, -102, 106, 102], c => {
    c.scale(U, U);
    fill(c, head, YELLOW);
    clipped(c, head, () => {
      // 丸い玉の陰影: 左上やや内側が明るく、縁へ向かって深い黄
      c.fillStyle = rad(c, -10, 0, 4, -2, 2, 58, [[0, 'rgba(255,231,100,1)'], [0.42, 'rgba(255,216,50,.55)'], [0.72, 'rgba(255,206,35,0)'], [0.9, 'rgba(228,172,14,.72)'], [1, 'rgba(194,138,4,1)']]);
      c.fillRect(-60, -60, 120, 120);
      // フードが落とす影（上と両脇）
      c.fillStyle = lin(c, 0, -40, 0, -13, [[0, 'rgba(150,92,0,.92)'], [0.45, 'rgba(214,152,10,.6)'], [1, 'rgba(234,181,22,0)']]);
      c.fillRect(-60, -60, 120, 50);
      c.save(); c.filter = 'blur(3px)'; line(c, OPEN_U, 'rgba(150,90,0,.5)', 9); c.restore();
      // 接する影（眉とくちばし）。右へ1.5、下へ2.5
      c.save();
      c.filter = 'blur(1.8px)';
      c.translate(1.5, 2.5);
      for (const s of [-1, 1]) line(c, `M ${s * 31} -7.8 L ${s * 12.6} -3.6`, 'rgba(110,60,0,.3)', 3.2);
      fill(c, 'M 0 4 Q 8 7 16 12.5 Q 9 19 0 24 Q -9 19 -16 12.5 Q -8 7 0 4 Z', 'rgba(130,56,0,.4)');
      c.restore();
    });
    // 紙の繊維（顔だけがなめらかな円盤に見えないように）
    speckle(c, head, [-50, -48, 50, 48], 13, { n: 3600, light: 'rgba(255,251,205,.34)', dark: 'rgba(168,100,0,.2)', len: 2.1, w: 0.34 });
    speckle(c, head, [-50, -48, 50, 48], 14, { n: 900, light: 'rgba(255,255,230,.3)', dark: 'rgba(150,90,0,.18)', len: 0.5, w: 0.7 });
  }, { thick: 0.07, edge: '#ffe58a', res: 2.2, cast: true, receive: false });

  // S19 フードの前の縁（開口の外の一重の布と、生成りの細いふち取り）
  const rim = PU(RIM_U);
  const ring = new Path2D();
  ring.addPath(rim);
  ring.addPath(open);
  const s19 = part(carrier, 'S19', 7);
  sheet(s19, [-139, -110, 139, 139], c => {
    c.fillStyle = lin(c, -90, -100, 80, 135, [[0, '#f0525c'], [0.45, RED], [1, '#a81a28']]);
    c.fill(ring, 'evenodd');
    c.save(); c.clip(ring, 'evenodd');
    speckle(c, rim, [-139, -110, 139, 139], 19, { n: 1400, light: 'rgba(255,190,170,.24)', dark: 'rgba(80,0,10,.2)' });
    // ふちの内側の深い折り返し
    c.filter = 'blur(4px)'; line(c, open, 'rgba(70,0,8,.75)', 20); c.filter = 'none';
    c.restore();
    line(c, open, '#fbf1de', 8);
    stitch(c, open, '#c79c72', 1.6, [5, 5]);
    stitch(c, PU('M 0 -47 C 37 -47 61 -28 61 8 C 61 40 39 61 0 61 C -39 61 -61 40 -61 8 C -61 -28 -37 -47 0 -47 Z'), 'rgba(255,200,185,.6)', 1.3, [5, 4]);
    // ふちの内側を抜き直す（太い線が開口へはみ出さないように細く残す）
    c.save(); c.globalCompositeOperation = 'destination-out'; fill(c, PU('M 0 -38.4 C 31 -38.4 53.4 -22 53.4 8 C 53.4 36 33 52.4 0 52.4 C -33 52.4 -53.4 36 -53.4 8 C -53.4 -22 -31 -38.4 0 -38.4 Z'), '#000'); c.restore();
  }, { thick: 0.06, edge: '#c8323c', res: 2 });
}
// 絵の座標（px）で描く時の頭の形
function headPathPx() {
  const p = new Path2D();
  p.addPath(headPath(1), new DOMMatrix().scale(U, U));
  return p;
}

/* ---------- 目、眉、くちばし ---------- */
function buildFace(carrier) {
  const flat = { thick: 0.035, cast: false, receive: false };
  const eyes = [['S08', -1], ['S09', 1]].map(([id, s]) => {
    const x = s * 0.4 * K;
    const g = part(carrier, id, 8, x, 0);
    const cx = x * 100;
    const bead = new THREE.Group();
    bead.userData.at = [x, 0];
    g.add(bead);
    sheet(bead, [cx - 14, -15, cx + 14, 15], c => {
      c.translate(cx, 0); c.scale(U, U);
      const d = oval(0, 0, 5.7, 6.1);
      fill(c, d, rad(c, -1.6, -1, 0.5, 0, 0, 6.2, [[0, '#3a2e28'], [0.45, '#171210'], [1, '#0a0706']]));
      dot(c, -1.6, -0.6, 1.35, '#ffffff');
    }, { ...flat, res: 4, edge: '#3a2c24' });
    // 閉じた目（にっこりの弧）。つぶっている間だけ、黒玉と入れ替える
    const shut = new THREE.Group();
    shut.userData.at = [x, 0];
    g.add(shut);
    sheet(shut, [cx - 18, -10, cx + 18, 12], c => {
      c.translate(cx, 0); c.scale(U, U);
      line(c, 'M -6 1.8 Q 0 -3.4 6 1.8', INK, 2.9);
    }, { ...flat, res: 4, edge: '#3a2c24' });
    shut.visible = false;
    return { bead, shut };
  });

  for (const [id, s] of [['S10', -1], ['S11', 1]]) {
    const g = part(carrier, id, 9);
    const x0 = s < 0 ? -72 : 20;
    sheet(g, [x0, -24, x0 + 52, 0], c => {
      c.scale(U, U);
      // 元のキャラの写真と同じ: 外が高く内が低い細い棒（約12度）。目の上へかぶる半目
      line(c, `M ${s * 31} -7.8 L ${s * 12.6} -3.6`, INK, 3.7);
      line(c, `M ${s * 29.6} -8.7 L ${s * 15} -5.4`, 'rgba(150,120,100,.45)', 0.7);
    }, { ...flat, res: 4, edge: '#33261d', z: 0.004 });
  }

  // くちばし下: 閉じたひし形の下半分
  const s12 = part(carrier, 'S12', 9);
  sheet(s12, [-30, 22, 30, 52], c => {
    c.scale(U, U);
    const d = P('M -13.6 12.4 Q 0 14.6 13.6 12.4 C 10 16 5 20.6 1.8 22.2 Q 0 23 -1.8 22.2 C -5 20.6 -10 16 -13.6 12.4 Z');
    fill(c, d, lin(c, 0, 13, 0, 23, [[0, '#d9641a'], [1, '#ee8128']]));
    speckle(c, d, [-14, 12, 14, 23], 32, { n: 90, light: 'rgba(255,220,180,.3)', dark: 'rgba(130,40,0,.2)', len: 1, w: 0.3 });
  }, { ...flat, res: 4, edge: '#ffb070' });

  // くちばし上: 元のキャラの写真と同じ幅の広いひし形
  const s13 = part(carrier, 'S13', 10);
  sheet(s13, [-36, 2, 36, 36], c => {
    c.scale(U, U);
    const d = P('M -2.8 3.6 Q 0 2.2 2.8 3.6 L 14.6 10.8 Q 16.8 12.2 14.4 13 C 9 14.8 4 15.6 0 15.8 C -4 15.6 -9 14.8 -14.4 13 Q -16.8 12.2 -14.6 10.8 Z');
    fill(c, d, lin(c, 0, 2, 0, 16, [[0, '#ffa23c'], [0.6, '#ff8a2a'], [1, '#f07818']]));
    clipped(c, d, () => {
      fill(c, 'M -10.4 9.4 Q -4 4.4 0 3.6 Q 4 4.4 10.4 9.4 Q 0 6.6 -10.4 9.4 Z', '#ffbd74');
      line(c, 'M -15 13 C -9 15 -4 16 0 16 C 4 16 9 15 15 13', '#c65a10', 1.3);
    });
    speckle(c, d, [-16, 2, 16, 17], 31, { n: 170, light: 'rgba(255,230,190,.3)', dark: 'rgba(150,50,0,.2)', len: 1, w: 0.3 });
  }, { ...flat, res: 4, edge: '#ffbe85' });

  return { eyes };
}

/* ---------- サンタの帽子、額の帯、ぼんぼん、鈴 ---------- */
function buildHat(carrier) {
  const s46 = part(carrier, 'S46', 8);
  sheet(s46, [-200, -199, 108, -84], c => {
    fill(c, HAT, lin(c, -20, -206, -90, -110, [[0, '#f4545c'], [0.45, RED], [1, '#a11724']]));
    speckle(c, HAT, [-198, -210, 106, -94], 46, { n: 1500, light: 'rgba(255,190,170,.24)', dark: 'rgba(80,0,10,.22)' });
    clipped(c, HAT, () => {
      // 折れて垂れる先の重なりと、てっぺんの光
      crease(c, 'M -52 -190 C -100 -186 -140 -172 -164 -140', 'rgba(90,0,12,.65)', 'rgba(255,150,140,.55)', 11, 6);
      crease(c, 'M -124 -142 C -140 -130 -156 -122 -172 -124', 'rgba(90,0,12,.6)', 'rgba(255,150,140,.45)', 6, 4);
      crease(c, 'M 40 -188 C 62 -176 78 -160 86 -144', 'rgba(90,0,12,.35)', 'rgba(255,150,140,.4)', 6, 4);
      c.save(); c.filter = 'blur(5px)';
      line(c, 'M 40 -192 C -10 -206 -90 -204 -144 -176', 'rgba(255,180,170,.65)', 8);
      c.restore();
    });
    castOn(c, HAT, furPath(BAND, 47), 0, -7, 'rgba(60,0,8,.55)', 5);
    clipped(c, HAT, () => { line(c, HAT, '#ff9a9e', 3.6); });
    stitch(c, PU('M 45 -68 C 40 -84 24 -93 3 -93 C -30 -94 -62 -90 -79 -71 C -86 -62 -89 -56 -89 -50'), 'rgba(255,205,190,.75)', 1.5, [6, 5]);
    for (const [x, y, r] of [[-60, -178, 8], [-108, -160, 6], [14, -186, 5]]) fill(c, starPath(x, y, r, 0.45, 5, 0.2), GOLD_L);
  }, {
    thick: 0.05, edge: '#f6c9bd', res: 1.8,
    foil: c => { for (const [x, y, r] of [[-60, -178, 8], [-108, -160, 6], [14, -186, 5]]) fill(c, starPath(x, y, r, 0.45, 5, 0.2), '#000'); },
  });

  // S47 帽子の白いふち（フードの頭頂）
  const band = furPath(BAND, 47);
  const s47 = part(carrier, 'S47', 8);
  sheet(s47, [-134, -163, 134, -91], c => {
    furPaint(c, BAND, band, 48);
    clipped(c, band, () => {
      c.fillStyle = lin(c, 0, -140, 0, -106, [[0, 'rgba(190,176,150,0)'], [1, 'rgba(176,160,132,.55)']]);
      c.fillRect(-134, -140, 268, 40);
      const R = rng(4747);
      for (let i = 0; i < 24; i++) dot(c, -100 + R() * 200, -150 + R() * 30, 0.9 + R(), 'rgba(255,255,255,.95)');
    });
  }, { thick: 0.07, edge: '#e9e1d0', z: 0.008, res: 2.2 });

  // S14 ぼんぼん（付け根が軸）。帽子の先から左の夜空へ下がる
  const px = -1.82, py = 1.12, cx = px * 100, cy = -py * 100 + 24;
  const pompom = part(carrier, 'S14', 9, px, py);
  const puff = [[cx, cy, 20], ...arcBumps(cx, cy, 16, 0, TAU, 12, 10, 0.2, 14)];
  const puffPath = furPath(puff, 141, 1.05);
  sheet(pompom, [cx - 34, cy - 34, cx + 34, cy + 34], c => {
    furPaint(c, puff, puffPath, 142);
    clipped(c, puffPath, () => {
      c.fillStyle = rad(c, cx - 9, cy - 11, 3, cx, cy, 31, [[0, 'rgba(255,255,255,.55)'], [0.55, 'rgba(255,255,255,0)'], [1, 'rgba(160,142,116,.5)']]);
      c.fillRect(cx - 40, cy - 40, 80, 80);
    });
  }, { thick: 0.07, edge: '#e9e1d0', res: 2.4 });

  // S48 首元の金の鈴
  const s48 = part(carrier, 'S48', 9);
  const bell = c => {
    dot(c, 0, 118, 16.2, '#000');
    fill(c, 'M -6 104 Q -6 96 0 96 Q 6 96 6 104 Z', '#000');
  };
  sheet(s48, [-20, 92, 20, 137], c => {
    fill(c, 'M -6 104 Q -6 96 0 96 Q 6 96 6 104 Z', GOLD);
    dot(c, 0, 118, 16.2, GOLD);
    line(c, 'M -15 114 Q 0 121 15 114', '#8a5a12', 2.6);
    line(c, 'M -15 111 Q 0 118 15 111', '#fff0bd', 1.6);
    dot(c, 0, 126, 3.4, '#4a2a06');
    line(c, 'M 0 126 L 0 134', '#4a2a06', 2.6);
    dot(c, -6, 109, 4.4, '#fff6d4', 3, -0.6);
  }, {
    thick: 0.05, edge: '#f2d589', res: 3,
    foil: c => { bell(c); c.globalCompositeOperation = 'destination-out'; line(c, 'M -15 114 Q 0 121 15 114', '#000', 2.6); dot(c, 0, 126, 3.4, '#000'); line(c, 'M 0 126 L 0 134', '#000', 2.6); },
  });

  return { pompom };
}

/* =================== 胴、服、ブローチ =================== */
const COAT = P('M -52 100 C -40 94 40 94 52 100 C 68 104 72 112 74 126 C 80 160 86 188 86 202 Q 86 212 74 212 L -74 212 Q -86 212 -86 202 C -86 188 -80 160 -74 126 C -72 112 -68 104 -52 100 Z');

function buildBody(carrier) {
  const s16 = part(carrier, 'S16', 5);
  sheet(s16, [-88, 94, 88, 213], c => {
    fill(c, COAT, lin(c, -86, 100, 86, 212, [[0, '#e8404c'], [0.45, RED], [1, '#a91b29']]));
    speckle(c, COAT, [-86, 96, 86, 212], 16, { n: 700, light: 'rgba(255,190,170,.2)', dark: 'rgba(80,0,10,.22)' });
    clipped(c, COAT, () => {
      // 前立て
      fill(c, poly([[-13, 96], [13, 96], [16, 212], [-16, 212]]), RED_D);
      stitch(c, 'M -9 98 L -12 212', 'rgba(255,200,185,.75)', 1.2, [4, 3]);
      stitch(c, 'M 9 98 L 12 212', 'rgba(255,200,185,.75)', 1.2, [4, 3]);
      // 脇と腰のしわ
      crease(c, 'M -62 122 C -48 132 -38 144 -34 154', 'rgba(80,0,10,.6)', 'rgba(255,140,130,.45)', 6, 4);
      crease(c, 'M 62 122 C 46 134 36 144 30 156', 'rgba(80,0,10,.6)', 'rgba(255,140,130,.45)', 6, 4);
      crease(c, 'M -72 176 C -52 182 -38 180 -24 186', 'rgba(80,0,10,.5)', 'rgba(255,140,130,.4)', 5, 3);
      crease(c, 'M 72 180 C 56 186 42 182 28 190', 'rgba(80,0,10,.5)', 'rgba(255,140,130,.4)', 5, 3);
    });
    // ファーと帯が落とす影
    castOn(c, COAT, PU(RIM_U), 3, 8, 'rgba(60,0,8,.55)', 5);
    castOn(c, COAT, P('M -90 148 L 90 148 L 90 172 L -90 172 Z'), 0, 5, 'rgba(60,0,8,.5)', 3);
    stitch(c, 'M -70 128 C -76 158 -81 186 -81 204', 'rgba(255,200,185,.6)', 1.2);
    stitch(c, 'M 70 128 C 76 158 81 186 81 204', 'rgba(255,200,185,.6)', 1.2);
  }, { thick: 0.05, edge: '#f6c9bd', res: 2 });

  // S18 上着の白いすそ
  const hem = Array.from({ length: 14 }, (_, i) => [-83 + i * (166 / 13), 207 + (i % 2) * 1.5, 10.5]);
  const hemPath = furPath(hem, 18);
  const s18 = part(carrier, 'S18', 6);
  sheet(s18, [-99, 190, 99, 224], c => furPaint(c, hem, hemPath, 181), { thick: 0.05, edge: '#e9e1d0', res: 2 });

  // S20 ベルト
  const belt = P('M -80 150 Q 0 156 80 150 L 83 170 Q 0 177 -83 170 Z');
  const s20 = part(carrier, 'S20', 7);
  sheet(s20, [-86, 147, 86, 177], c => {
    fill(c, belt, lin(c, 0, 150, 0, 174, [[0, '#3a302a'], [0.4, INK], [1, '#0a0807']]));
    stitch(c, 'M -78 154.5 Q 0 160.5 78 154.5', 'rgba(231,188,90,.8)', 1.1, [3.5, 3]);
    stitch(c, 'M -79 168 Q 0 174.5 79 168', 'rgba(231,188,90,.8)', 1.1, [3.5, 3]);
    for (const x of [32, 45, 58]) dot(c, x, 164 - x * 0.02, 2.1, '#7a5c30');
    speckle(c, belt, [-83, 150, 83, 176], 20, { n: 220, light: 'rgba(255,220,180,.18)', dark: 'rgba(0,0,0,.3)' });
  }, { thick: 0.035, edge: '#6a5440', res: 2.4 });

  // S21 金ボタン2つ。首の鈴と縦に並んで鎖に見えないよう、前立ての左右に分ける
  const spots = [[-31, 134], [31, 134]];
  const s21 = part(carrier, 'S21', 7);
  sheet(s21, [-41, 124, 41, 145], c => {
    for (const [x, y] of spots) {
      dot(c, x, y, 7.6, GOLD);
      line(c, oval(x, y, 5), '#8a5a12', 1.2);
      dot(c, x - 2, y - 2.4, 2.4, '#fff6d4', 1.6, -0.6);
      for (const dx of [-1.8, 1.8]) dot(c, x + dx, y + 0.6, 1.1, '#5a3806');
    }
  }, { thick: 0.035, edge: '#f2d589', res: 3.4, foil: c => { for (const [x, y] of spots) dot(c, x, y, 7.6, '#000'); } });

  // S22 ベルトの留め具
  const frame = () => {
    const p = new Path2D();
    p.roundRect(-18, 144, 36, 34, 6);
    p.roundRect(-10, 152, 20, 18, 3);
    return p;
  };
  const prong = 'M -10 161 L 6 161';
  const s22 = part(carrier, 'S22', 8);
  sheet(s22, [-20, 142, 20, 180], c => {
    c.fillStyle = GOLD; c.fill(frame(), 'evenodd');
    line(c, prong, GOLD, 4.6);
    line(c, 'M -15 148 L 15 148', '#fff1c0', 1.8);
    line(c, 'M -15 174 L 15 174', '#8a5a12', 2);
    for (const [x, y] of [[-14, 148], [14, 148], [-14, 174], [14, 174]]) dot(c, x, y, 1.6, '#8a5a12');
  }, { thick: 0.05, edge: '#f2d589', res: 3, foil: c => { c.fillStyle = '#000'; c.fill(frame(), 'evenodd'); line(c, prong, '#000', 4.6); } });

  // S23 柊のブローチ
  const leaf = (x, y, len, wid, rot) => {
    const p = new Path2D(), pts = [[0, 0], [0.18, -0.6], [0.32, -0.34], [0.52, -0.9], [0.68, -0.44], [1, 0]];
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const map = ([u, v]) => [x + u * len * cs - v * wid * sn, y + u * len * sn + v * wid * cs];
    p.moveTo(...map(pts[0]));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      p.quadraticCurveTo(...map([(a[0] + b[0]) / 2, Math.min(a[1], b[1]) * 0.35]), ...map(b));
    }
    for (let i = pts.length - 2; i >= 0; i--) {
      const a = [pts[i + 1][0], -pts[i + 1][1]], b = [pts[i][0], -pts[i][1]];
      p.quadraticCurveTo(...map([(a[0] + b[0]) / 2, Math.max(a[1], b[1]) * 0.35]), ...map(b));
    }
    p.closePath();
    return p;
  };
  const vein = (c, color, w) => { line(c, 'M 99 -98 L 75 -106', color, w); line(c, 'M 101 -98 L 124 -109', color, w); };
  const BX0 = -12, BY0 = -23;   // 帽子のふちの右上へ
  const s23 = part(carrier, 'S23', 10);
  sheet(s23, [70 + BX0, -122 + BY0, 130 + BX0, -80 + BY0], c => {
    c.translate(BX0, BY0);
    for (const [d, col] of [[leaf(101, -99, 29, 12, Math.PI + 0.3), '#2f8a57'], [leaf(99, -99, 29, 12, -0.4), '#38a066']]) {
      fill(c, d, col);
      line(c, d, 'rgba(10,60,30,.6)', 1);
    }
    vein(c, GOLD_L, 1.4);
    for (const [x, y] of [[95, -96], [106, -97], [100, -89]]) {
      fill(c, oval(x, y, 6.6), rad(c, x - 2, y - 2.4, 0.5, x, y, 7, [[0, '#ff6a6f'], [0.5, RED], [1, '#7e0f1c']]));
      dot(c, x - 2.2, y - 2.6, 1.7, '#ffe3df');
    }
  }, { thick: 0.035, edge: '#d9f0d8', res: 3.2, foil: c => { c.translate(BX0, BY0); vein(c, '#000', 1.4); } });
}

/* =================== 翼と袖 =================== */
const ARM_AT = [44, 116];          // 右の腕の肩（絵の座標）。ここを軸に上がる
const ARM_K = 1.5;                 // 腕と手の大きさ（コインを持つので、少し大きく）
const ARM_F = 2.5;                 // 袖を腕の向きに伸ばす倍率（コインまで届くように。袖口と手は先へ動かす）
const ANG = 0.63;                  // 下げた腕の向き（絵の座標で、右へ 36 度下）
const RAISE = 1.38;                // 腕を上げる角度（rad）。下げた腕は右下を向き、上げるとコインへ向かう
function buildArms(carrier) {
  // 黄色い翼は指の無い丸い手の形（版1.3 の型紙。0.71倍の置き方は台の側で効く）
  const wingFill = (c, d, x0, y0, x1, y1) => {
    fill(c, d, lin(c, x0, y0, x1, y1, [[0, '#ffe45c'], [0.5, YELLOW], [1, '#e9a812']]));
    speckle(c, d, [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], 25, { n: 420, light: 'rgba(255,250,200,.22)', dark: 'rgba(160,95,0,.14)', len: 3, w: 0.55 });
  };
  // S25 左の翼（手を振る）。軸は手首 (-100, 134)。寝かせた形で描き、振り上げても黄色い頭に重ならないようにする
  const px = -1.0, py = -1.34;
  const left = P('M -94 124 C -106 116 -128 110 -140 98 C -156 80 -184 78 -196 96 C -210 116 -200 146 -174 156 C -148 166 -112 156 -96 138 Z');
  const s25 = part(carrier, 'S25', 10, px, py);
  sheet(s25, [-212, 72, -88, 170], c => {
    wingFill(c, left, -196, 86, -104, 160);
    clipped(c, left, () => {
      c.save(); c.filter = 'blur(5px)';
      line(c, left, 'rgba(190,124,4,.6)', 13);
      c.restore();
      dot(c, -176, 108, 13, 'rgba(255,252,210,.6)', 8, -0.6);
    });
  }, { thick: 0.06, edge: '#ffe98a', res: 2.4 });


  // S26・S28 袖（赤い筒。上着と分かれるように濃い縁）と、翼との間の白い袖口
  const sleeve = (g, d, box, dir, seam, tf) => sheet(g, tf ? tf.box : box, c => {
    if (tf) tf.apply(c);
    fill(c, d, lin(c, dir[0], dir[1], dir[2], dir[3], [[0, '#f4555e'], [0.55, RED], [1, '#9c1524']]));
    speckle(c, d, box, 26, { n: 130, light: 'rgba(255,190,170,.2)', dark: 'rgba(80,0,10,.22)' });
    clipped(c, d, () => line(c, d, '#7e0f1c', 6));
    stitch(c, seam, 'rgba(255,205,190,.85)', 1.6, [4, 3]);
  }, { thick: 0.04, edge: '#f6c9bd', res: 2.4, z: -0.02 });
  const cuff = (g, cx, cy, ang, seed) => {
    const ax = Math.cos(ang), ay = Math.sin(ang);
    const bumps = [-18, -6, 6, 18].map((k, i) => [cx + ax * k, cy + ay * k, 11.5 + (i % 2)]);
    const path = furPath(bumps, seed);
    sheet(g, [cx - 38, cy - 38, cx + 38, cy + 38], c => {
      furPaint(c, bumps, path, seed + 1);
      clipped(c, path, () => line(c, path, 'rgba(150,130,100,.5)', 2.4));
    }, { thick: 0.05, edge: '#e9e1d0', res: 2.4 });
  };
  const s26 = part(carrier, 'S26', 11);
  sleeve(s26, P('M -48 108 C -72 106 -98 116 -112 130 L -84 166 C -74 158 -62 156 -50 154 Z'), [-114, 104, -44, 170], [-100, 116, -58, 162], 'M -54 115 C -72 114 -90 122 -102 134');
  cuff(s26, -97, 141, 0.82, 261);
  // S28 袖（赤い筒）と、翼との間の白い袖口、S27 手（指つき）は、右の腕（肩を軸に上がる）。コインを持つのはこの手（外側＝画面の右側）
  const s28 = part(carrier, 'S28', 11);
  const ax = Math.cos(ANG), ay = Math.sin(ANG);
  const stretch = ([x, y]) => { const a = ((x - ARM_AT[0]) * ax + (y - ARM_AT[1]) * ay) * (ARM_F - 1); return [x + a * ax, y + a * ay]; };   // 肩を軸に、腕の向きだけ伸ばす
  const sbox = [[36, 104], [100, 104], [36, 182], [100, 182]].map(stretch);
  const tf = {
    box: [Math.min(...sbox.map(p => p[0])) - 4, Math.min(...sbox.map(p => p[1])) - 4, Math.max(...sbox.map(p => p[0])) + 4, Math.max(...sbox.map(p => p[1])) + 4],
    apply: c => { c.translate(ARM_AT[0], ARM_AT[1]); c.rotate(ANG); c.scale(ARM_F, 1); c.rotate(-ANG); c.translate(-ARM_AT[0], -ARM_AT[1]); },
  };
  sleeve(s28, P('M 40 108 C 62 110 84 122 96 142 L 72 178 C 60 172 48 162 40 148 Z'), [36, 104, 100, 182], [86, 122, 46, 164], 'M 46 115 C 62 118 78 128 88 142', tf);
  cuff(s28, ...stretch([79, 156]), -1.02, 281);
  const pivot = new THREE.Group();
  pivot.position.set(ARM_AT[0] / 100, -ARM_AT[1] / 100, 0);
  pivot.scale.setScalar(ARM_K);
  carrier.add(pivot);
  const adopt = g => { pivot.add(g); g.position.x -= ARM_AT[0] / 100; g.position.y += ARM_AT[1] / 100; };
  adopt(s28);
  // 手：コインの縁を握るこぶし。腕の向き（絵の座標で 36 度下）に、手のひらと、縁をまたぐ指 4 本と親指。黄色い紙（翼と同じ）。指はコインの縁の手前に重なる
  const HC = stretch([90, 164]);
  const s27 = part(carrier, 'S27', 12);
  const FK = 1.5;                      // 手全体の拡大
  const piece = (c, x, y, rot, make) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    const d = make();
    wingFill(c, d, -30, -30, 50, 30);
    clipped(c, d, () => { c.save(); c.filter = 'blur(3px)'; line(c, d, 'rgba(190,124,4,.6)', 8); c.restore(); });
    line(c, d, 'rgba(170,108,0,.8)', 1.6);
    c.restore();
  };
  const capsule = (len, w) => () => { const p = new Path2D(); p.roundRect(0, -w / 2, len, w, w / 2); return p; };
  sheet(s27, [HC[0] - 84, HC[1] - 84, HC[0] + 84, HC[1] + 84], c => {
    c.translate(HC[0], HC[1]); c.rotate(ANG); c.scale(FK, FK); c.translate(-HC[0], -HC[1]);
    piece(c, HC[0], HC[1], 0, () => oval(0, 0, 22, 21));                                     // 手のひら
    [-15, -5, 5, 15].forEach((y, i) => piece(c, HC[0] + 8, HC[1] + y, (i - 1.5) * 0.12, capsule(24 - Math.abs(i - 1.5) * 3, 11.5)));   // 縁をまたぐ指
    piece(c, HC[0] - 3, HC[1] - 17, 0.45, capsule(26, 12));                                  // 親指（指の上に重なる）
  }, { thick: 0.06, edge: '#ffe98a', res: 4 });
  s27.userData.pick = 'hand';
  const grip = new THREE.Object3D(), axis = new THREE.Object3D();      // 握る点（コインの縁）と、腕の向きを示す点
  grip.position.set((HC[0] + 26 * Math.cos(ANG)) / 100, -(HC[1] + 26 * Math.sin(ANG)) / 100, 0.04);
  axis.position.set(grip.position.x + Math.cos(ANG), grip.position.y - Math.sin(ANG), 0.04);
  s27.add(grip, axis);
  adopt(s27);

  return { wing: s25, hand: { pivot, group: s27, grip, axis } };
}

/* =================== 組み立てと動き =================== */
const FEET = 1.414;                  // 頭の中心から足元（上着のすそ）までの高さ（CHICK_K 倍の後の世界の長さ）
const SWAY_T = 2.6, SWAY_A = 0.04;   // 静止時のゆっくりした揺れ（周期 s、振れ rad）
const WAVE_T = 1.5;                  // 手を振る長さ（s）
const CHEER_ARM = 0.7;                // 万歳で右の腕を、コインを掲げる角度よりさらに上げる量（rad）
const CHEER_WING = 1.65;              // 万歳で左の翼を上げる角度（rad）
const CHEER_WING_AT = [1.3, 1.9, 0.7, 0.35];   // 万歳の翼の付け根の動き：左へ・上へ・手前へ（部品の座標）、大きさの増え

// layer の (x, y) に足元を置いて立てる。scale は全体の大きさ
export function buildSanta(layer, { x = 0, y = 0, scale = 1.25 } = {}) {
  const root = new THREE.Group();            // 足元が原点。揺れと弾みはここを軸にする
  root.name = 'santa';
  const carrier = new THREE.Group();         // 頭の中心が原点（部品の座標系）
  carrier.position.y = FEET * scale;
  root.add(carrier);

  const chickG = new THREE.Group();
  chickG.scale.set(CHICK_K, CHICK_K, 1);
  carrier.add(chickG);
  const sub = k => { const g = new THREE.Group(); g.scale.set(k, k, 1); g.position.set(0, -(1 - k), 0); chickG.add(g); return g; };
  const body = sub(BODY_K), head = sub(HEAD_K);
  buildHead(head);
  buildBody(body);
  const face = buildFace(head);
  const hat = buildHat(head);
  const arms = buildArms(body);
  const handG = arms.hand;
  put(layer, root, { id: 'N20', x, y, lv: 2 });
  const baseY = root.position.y;

  let t = 0, waveT = -1, waves = 0, sway = 0, lift = 0, cheerT = -1;   // lift：右の手の上がり具合（0 下 〜 1 上）。cheerT：万歳の経過秒（-1 は万歳していない）
  let cheer = { arms: 0, hop: 0 };
  const wing0 = arms.wing.position.clone();
  const update = dt => {
    t += dt;
    sway = SWAY_A * (1 - 0.75 * lift) * Math.sin((TAU * t) / SWAY_T);   // コインを持つと、揺れは小さくなる
    let jump = 0, raise = 0, squash = 0, shut = false;
    if (waveT >= 0) {
      waveT += dt;
      const u = waveT / WAVE_T;
      if (u >= 1) waveT = -1;
      else {
        const env = Math.min(1, u * 6) * (1 - Math.max(0, (u - 0.8) / 0.2) ** 2);
        raise = env * (1.3 + 0.35 * Math.sin(TAU * 3.2 * waveT));
        jump = u < 0.85 ? 0.16 * Math.abs(Math.sin(TAU * 1.6 * waveT)) : 0;
        squash = 0.04 * Math.cos(TAU * 3.2 * waveT) * env;
        shut = env > 0.5;
      }
    }
    if (cheerT >= 0) { cheerT += dt; if (cheerT >= CHEER_T) cheerT = -1; }
    cheer = cheerT >= 0 ? cheerAt(cheerT) : { arms: 0, hop: 0 };    // 万歳：両手を上げて跳ねる。コインを持つ右手は、すでに上がっている
    root.rotation.z = sway;
    root.position.y = baseY + jump + cheer.hop;
    handG.pivot.rotation.z = RAISE * Math.max(lift, cheer.arms) + CHEER_ARM * cheer.arms;   // 万歳：腕はまっすぐ上へ近づく（持っているコインも手についていく）
    carrier.scale.set(scale * (1 - squash), scale * (1 + squash), scale);
    arms.wing.rotation.z = -Math.max(raise, cheer.arms * CHEER_WING);
    arms.wing.position.set(wing0.x - CHEER_WING_AT[0] * cheer.arms, wing0.y + CHEER_WING_AT[1] * cheer.arms, wing0.z + CHEER_WING_AT[2] * cheer.arms);   // 万歳では、翼の付け根を頭の横へ上げ、フードの前に出す
    arms.wing.scale.setScalar(1 + CHEER_WING_AT[3] * cheer.arms);
    hat.pompom.rotation.z = 0.12 * Math.sin((TAU * t) / SWAY_T + 1.3) + 0.4 * raise * Math.sin(TAU * 3.2 * t);
    face.eyes.forEach(({ bead, shut: closed }) => { bead.visible = !shut; closed.visible = shut; });
  };
  update(0);
  return {
    root, update,
    waves: () => waves,
    sway: () => sway,
    wave() { waves++; waveT = 0; },      // 抽選のたびに呼ぶ。手を振り、弾む
    cheer() { cheerT = 0; },             // お祝い：両手を上げて万歳し、ぴょんぴょん跳ねる（cheer.js）
    cheerState: () => ({ active: cheerT >= 0, ...cheer }),
    // 右の手（コインを持つ）。set(k)：上がり具合 0〜1。grip・axis：握る点と腕の向きを示す点（世界座標は getWorldPosition）。group：手の部品（pick = 'hand'）
    hand: { set: k => { lift = k; handG.pivot.rotation.z = RAISE * k; }, lift: () => lift, grip: handG.grip, axis: handG.axis, group: handG.group },
    head: head.getObjectByName("S07"),    // 頭（フード）の部品
  };
}

// ホリデーカードの鹿（deer.js）が同じ紙の作り方を使う
export { P, fill, line, oval, dot, poly, lin, rad, clipped, speckle, furPath, sheet, part, GOLD, GOLD_L, INK };
