// 背景の絵（SPEC 4-1〜4-3、4-6）: 奥の壁 W、back の B、mid の M、front の F。
// 段階で描く: 切り抜き → 厚み → 光 → 影 → 箔 → 質感。乱数は組み立ての時だけ使う。
// 絵の座標は「論理座標」（世界の長さ 1 = 100、左上が原点）。
import { THREE, rng, smooth, mkCanvas } from './lib.js';
import { cut, board } from './cut.js';
import { put, zOf } from './put.js';
import { glow } from './glow.js';
import { blob, strip } from './shade.js';
import { fitText } from './text.js';

const PI = Math.PI, TAU = PI * 2;
const BACK = '#0c2a1b';                 // 奥の壁の縁
const BACK_SNOW = '#d3e2db', BACK_GOLD = '#c4923a';   // 寝た紙の裏は、その紙の地の色（黒い影絵にしない）
const GOLD = '#e7bc5a', GOLD_L = '#fbe7b0', GOLD_D = '#9a6c25';
const RED = '#d42a36', RED_M = '#a3141f';
const SNOW = '#eef3ee', SNOW_S = '#a9c4ba';
const WARM = '#ffd27a';
const SERIF = '"Playfair Display"';

/* ================= 描く小道具 ================= */
const lin = (c, x0, y0, x1, y1, stops) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};
const rad = (c, x, y, r0, r1, stops) => {
  const g = c.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};
const circle = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, TAU); return p; };
const poly = pts => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
};
const starPath = (x, y, r, inner = 0.45, n = 5, rot = 0) => poly(Array.from({ length: n * 2 }, (_, i) => {
  const a = rot - PI / 2 + (i * PI) / n, q = i % 2 ? r * inner : r;
  return [x + Math.cos(a) * q, y + Math.sin(a) * q];
}));
const rr = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
const fill = (c, path, style) => { c.fillStyle = style; c.fill(path); };
const line = (c, path, style, width) => { c.strokeStyle = style; c.lineWidth = width; c.lineJoin = c.lineCap = 'round'; c.stroke(path); };
const clipped = (c, path, fn) => { c.save(); c.clip(path); fn(); c.restore(); };
// 内側の縁の光と影。(dx, dy) へずらした線のうち、形の中に入る分だけが残る
const rim = (c, path, style, width, dx = 0, dy = 0) => clipped(c, path, () => { c.translate(dx, dy); line(c, path, style, width); });
const speck = (c, r, n, x, y, w, h, color, r0 = 0.5, r1 = 1.4) => {
  c.fillStyle = color;
  for (let i = 0; i < n; i++) { c.beginPath(); c.arc(x + r() * w, y + r() * h, r0 + r() * (r1 - r0), 0, TAU); c.fill(); }
};
const spark = (c, x, y, r, style, inner = 0.16) => fill(c, starPath(x, y, r, inner, 4), style);
// 5角の星を面ごとに明暗をつけて描く（折り紙の星）
const facetStar = (c, x, y, r, inner = 0.46, light = '#fff0bd', dark = '#c8953a') => {
  const pt = i => { const a = -PI / 2 + (i * PI) / 5, q = i % 2 ? r * inner : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; };
  for (let i = 0; i < 10; i++) fill(c, poly([[x, y], pt(i), pt((i + 1) % 10)]), i % 2 ? dark : light);
};
const smoothPath = (pts, close = false) => {
  const p = new Path2D();
  p.moveTo(...pts[0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] || pts[i], b = pts[i], d = pts[i + 1], e = pts[i + 2] || d;
    p.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
  }
  if (close) p.closePath();
  return p;
};

/* ---------- 紙にする ---------- */
// paint(c, W, H, gold): gold=true の時は箔にする所だけを黒で描く
function sheet(w, h, paint, { thick = 0.035, foil = false, anchor = 'bottom', res = 1.3, edge = '#efe6cf', back = BACK, foilColor } = {}) {
  return cut({
    w, h, thick, anchor, res, edge, back, foilColor,
    draw: (c, W, H) => paint(c, W, H, false),
    foil: foil ? (c, W, H) => { c.fillStyle = c.strokeStyle = '#000'; paint(c, W, H, true); } : undefined,
  });
}
const at = (obj, x = 0, y = 0, z = 0) => { obj.position.set(x, y, z); return obj; };
const groupOf = (...list) => { const g = new THREE.Group(); g.add(...list); return g; };

/* ---------- 灯りのにじみ（加算の板） ---------- */
let haloTex = null;
function halo(w, h, color, opacity) {
  if (!haloTex) {
    const c = mkCanvas(128, 128), g = c.getContext('2d');
    g.fillStyle = rad(g, 64, 64, 0, 64, [[0, '#ffffff'], [0.25, '#8a8a8a'], [0.6, '#242424'], [1, '#000000']]);
    g.fillRect(0, 0, 128, 128);
    haloTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    color, alphaMap: haloTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  m.name = 'halo';
  return m;
}
// 格子の窓明かり（4枚の小さな灯り。すき間が桟になる）
function paneLight(parent, x, y, z, w, h, n, phi, gain = 1.75) {
  const gap = 0.016, pw = (w - gap) / 2, ph = (h - gap) / 2;
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    glow(parent, { x: x + (i * (pw + gap)) / 2, y: y + (j * (ph + gap)) / 2, z, w: +pw.toFixed(4), h: +ph.toFixed(4), color: j > 0 ? '#ffc45c' : '#ffa540', n, phi, gain });
  }
}

/* ================= 奥の壁（W01〜W03、W05〜W08 は1枚の board） ================= */
const X = x => (x + 7.5) * 100, Y = y => (8.4 - y) * 100;
const MOON_WALL = [4.35, 4.75];

// 遠い村の家と窓の位置（印刷と灯りで同じ値を使う）
function villagePlan() {
  const r = rng(6), houses = [], windows = [];
  let x = -7.0, i = 0;
  while (x < 6.7) {
    const w = 0.5 + r() * 0.34, h = 0.3 + r() * 0.36, base = 0.62 + r() * 0.2;
    houses.push({ x, w, h, base, roof: 0.22 + r() * 0.16, church: i === 4 || i === 15 });
    x += w + 0.04 + r() * 0.14; i++;
  }
  for (let k = 0; windows.length < 30; k++) {
    const H = houses[(k * 7) % houses.length];
    const col = Math.floor(k / houses.length);
    windows.push({ x: H.x + H.w * (0.28 + 0.44 * (col % 2)) + (r() - 0.5) * 0.05, y: H.base + H.h * (0.5 + r() * 0.28) });
  }
  return { houses, windows };
}

function ridge(c, pts, fillStyle, rimColor) {
  const p = poly([[0, 840], ...pts.map(([x, y]) => [X(x), Y(y)]), [1500, 840]]);
  fill(c, p, fillStyle);
  rim(c, p, rimColor, 9, 0, 2);
}

const WALL = {
  W01(c) {
    fill(c, rr(0, 0, 1500, 840, 0), lin(c, 0, 0, 0, 840, [[0, '#060f0a'], [0.3, '#0a2116'], [0.55, '#113a24'], [0.72, '#1f6b45'], [0.86, '#2b7f55'], [1, '#1f6b45']]));
    const [mx, my] = MOON_WALL;
    c.fillStyle = rad(c, X(mx), Y(my), 60, 420, [[0, 'rgba(246,240,192,.50)'], [0.4, 'rgba(180,230,180,.22)'], [1, 'rgba(120,200,150,0)']]);
    c.fillRect(0, 0, 1500, 840);
    for (let i = 0; i < 4; i++) line(c, circle(X(mx), Y(my), 262 + i * 46), `rgba(251,231,176,${0.16 - i * 0.032})`, 2);
    // 地平の村の暖かい明かり
    c.save(); c.translate(750, Y(0.85)); c.scale(1, 0.2);
    c.fillStyle = rad(c, 0, 0, 0, 820, [[0, 'rgba(255,188,96,.42)'], [0.6, 'rgba(255,170,90,.18)'], [1, 'rgba(255,170,90,0)']]);
    c.fillRect(-850, -850, 1700, 1700); c.restore();
    const r = rng(11);
    speck(c, r, 2600, 0, 0, 1500, 840, 'rgba(150,230,190,.09)', 0.6, 1.8);
    speck(c, r, 1800, 0, 0, 1500, 840, 'rgba(0,10,5,.16)', 0.8, 2.6);
  },
  W02(c) {
    const r = rng(12);
    const bands = [
      { y: 5.95, amp: 0.42, k: 1.15, ph: 0.6, h: 150, a: 0.30, col: '56,195,123' },
      { y: 5.05, amp: 0.34, k: 1.7, ph: 2.4, h: 118, a: 0.18, col: '96,214,170' },
    ];
    for (const B of bands) {
      const yAt = x => Y(B.y + B.amp * Math.sin((x / 1500) * TAU * B.k + B.ph) + 0.12 * Math.sin((x / 1500) * TAU * 3.3 + B.ph));
      for (let x = 0; x < 1500; x += 5) {
        const base = yAt(x), tall = B.h * (0.65 + 0.7 * r()), k = 0.55 + 0.45 * Math.sin(x * 0.031 + B.ph * 3) ** 2;
        c.fillStyle = lin(c, 0, base - tall, 0, base + 22, [[0, `rgba(${B.col},0)`], [0.72, `rgba(${B.col},${(B.a * k).toFixed(3)})`], [1, `rgba(${B.col},0)`]]);
        c.fillRect(x, base - tall, 6, tall + 22);
      }
      const edge = smoothPath(Array.from({ length: 31 }, (_, i) => [i * 50, yAt(i * 50)]));
      line(c, edge, `rgba(214,238,218,${(B.a * 0.8).toFixed(3)})`, 3);
      line(c, edge, `rgba(${B.col},${(B.a * 0.45).toFixed(3)})`, 16);
    }
  },
  W03(c) {
    const r = rng(41);
    for (let i = 0; i < 220; i++) {
      const x = X(-7.2 + r() * 14.4), y = Y(2 + r() * 6), s = 1 + r() * r() * 2.6;
      if (i % 9 === 0) {
        fill(c, circle(x, y, s * 4), rad(c, x, y, 0, s * 4, [[0, 'rgba(251,231,176,.35)'], [1, 'rgba(251,231,176,0)']]));
        spark(c, x, y, s * 3.6, '#fdeec0', 0.14);
      } else fill(c, circle(x, y, s), i % 4 === 0 ? '#ffffee' : '#fbe7b0');
    }
  },
  W05(c) {
    ridge(c, [[-7.5, 2.0], [-6.4, 2.75], [-5.5, 2.1], [-4.4, 2.55], [-3.3, 1.8], [-2.1, 2.3], [-0.9, 1.6], [0.5, 2.15], [1.7, 1.75], [3.0, 2.85], [4.1, 2.0], [5.3, 2.5], [6.4, 1.9], [7.5, 2.4]],
      lin(c, 0, Y(2.9), 0, Y(0), [[0, '#174a31'], [0.5, '#0f3020'], [1, '#0f3020']]), 'rgba(169,196,186,.75)');
    for (const [px, py] of [[-6.4, 2.75], [-4.4, 2.55], [3.0, 2.85], [5.3, 2.5], [-2.1, 2.3], [0.5, 2.15]]) {
      const x = X(px), y = Y(py);
      fill(c, poly([[x, y], [x + 46, y + 34], [x + 26, y + 30], [x + 14, y + 46], [x - 2, y + 30], [x - 22, y + 44], [x - 44, y + 32]]), 'rgba(205,226,214,.72)');
      fill(c, poly([[x, y], [x + 46, y + 34], [x + 26, y + 30], [x + 14, y + 46], [x + 2, y + 28]]), 'rgba(90,140,122,.55)');
    }
    ridge(c, [[-7.5, 1.45], [-5.8, 1.85], [-4.2, 1.3], [-2.6, 1.72], [-1.0, 1.2], [1.0, 1.55], [2.6, 1.25], [4.6, 1.8], [6.2, 1.3], [7.5, 1.6]], '#0c2819', 'rgba(120,180,150,.55)');
  },
  W06(c) {
    const { houses, windows } = villagePlan();
    const r = rng(61);
    for (const H of houses) {
      const x = X(H.x), w = H.w * 100, top = Y(H.base + H.h), bot = Y(0), roof = H.roof * 100;
      fill(c, rr(x, top, w, bot - top, 0), lin(c, x, 0, x + w, 0, [[0, '#12351f'], [1, '#081d12']]));
      if (H.church) {
        fill(c, poly([[x + w * 0.3, top], [x + w * 0.3, top - 62], [x + w * 0.5, top - 112], [x + w * 0.7, top - 62], [x + w * 0.7, top]]), '#0a2417');
        fill(c, poly([[x + w * 0.24, top - 56], [x + w * 0.5, top - 118], [x + w * 0.76, top - 56], [x + w * 0.5, top - 82]]), SNOW);
        spark(c, x + w * 0.5, top - 130, 12, GOLD_L, 0.2);
      }
      const gable = poly([[x - 6, top + 2], [x + w / 2, top - roof], [x + w + 6, top + 2]]);
      fill(c, gable, '#0a2417');
      fill(c, poly([[x - 8, top + 4], [x + w / 2, top - roof - 3], [x + w + 8, top + 4], [x + w - 2, top + 2], [x + w / 2, top - roof + 12], [x + 2, top + 2]]), SNOW);
      fill(c, poly([[x + w / 2, top - roof - 3], [x + w + 8, top + 4], [x + w - 2, top + 2], [x + w / 2, top - roof + 12]]), SNOW_S);
    }
    for (let i = 0; i < 22; i++) {
      const x = X(-7.1 + r() * 14), base = Y(0.45 + r() * 0.25), h = 34 + r() * 40;
      fill(c, poly([[x, base - h], [x + h * 0.3, base], [x - h * 0.3, base]]), '#0d3b27');
      fill(c, poly([[x, base - h], [x + h * 0.11, base - h * 0.64], [x, base - h * 0.7], [x - h * 0.11, base - h * 0.64]]), '#cfe0d6');
    }
    for (const q of windows) {
      const x = X(q.x), y = Y(q.y);
      fill(c, circle(x, y, 22), rad(c, x, y, 0, 22, [[0, 'rgba(255,190,90,.6)'], [1, 'rgba(255,190,90,0)']]));
      fill(c, rr(x - 4.5, y - 6, 9, 12, 2), WARM);
    }
  },
  W07(c) {
    const r = rng(7);
    c.save(); c.globalAlpha = 0.6;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const x = X(side * (2.6 + r() * 4.3)), y = Y(4.4 + r() * 3.4), s = 10 + r() * 12, a0 = r() * 1;
      const p = new Path2D();
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k * PI) / 3, cs = Math.cos(a), sn = Math.sin(a);
        p.moveTo(x, y); p.lineTo(x + cs * s, y + sn * s);
        for (const t of [0.52, 0.76]) for (const d of [-0.75, 0.75]) {
          p.moveTo(x + cs * s * t, y + sn * s * t);
          p.lineTo(x + cs * s * t + Math.cos(a + d) * s * 0.28, y + sn * s * t + Math.sin(a + d) * s * 0.28);
        }
      }
      line(c, p, SNOW_S, 2.2);
      fill(c, circle(x, y, 2.6), SNOW_S);
    }
    c.restore();
  },
  W08(c, gold) {
    const col = gold ? '#000' : GOLD;
    c.save();
    const keep = new Path2D(); keep.rect(0, 0, 1500, 760); keep.rect(0, 760, 130, 80); keep.rect(1370, 760, 130, 80);
    c.clip(keep);
    line(c, rr(24, 24, 1452, 792, 16), col, 9);
    line(c, rr(40, 40, 1420, 760, 10), col, 3);
    for (let x = 58; x < 1450; x += 24) { fill(c, circle(x, 32.5, 2.2), col); fill(c, circle(x, 807.5, 2.2), col); }
    for (let y = 58; y < 790; y += 24) { fill(c, circle(32.5, y, 2.2), col); fill(c, circle(1467.5, y, 2.2), col); }
    for (const [x, y, sx, sy] of [[40, 40, 1, 1], [1460, 40, -1, 1], [40, 800, 1, -1], [1460, 800, -1, -1]]) {
      for (const R of [36, 52]) { const p = new Path2D(); p.arc(x, y, R, Math.atan2(sy, 0), Math.atan2(0, sx), sx * sy > 0); line(c, p, col, 3); }
      fill(c, starPath(x + sx * 18, y + sy * 18, 14, 0.42), col);
    }
    c.restore();
  },
};

function buildWall(backWall) {
  const wall = board({
    w: 15, h: 8.4, thick: 0.03, edge: BACK, res: 1.36, rough: 0.9,
    face: c => { for (const draw of Object.values(WALL)) { c.save(); draw(c, false); c.restore(); } },
    foil: c => { c.fillStyle = c.strokeStyle = '#000'; c.save(); WALL.W08(c, true); c.restore(); },
  });
  wall.userData.ids = Object.keys(WALL);
  put(backWall, wall, { id: 'W01', lv: 0, scope: 'wall' });

  // W04 大きな十字の星9個（別の紙。全面が箔）
  const stars = [[-6.15, 7.62, 0.26], [-3.4, 7.74, 0.17], [0.7, 7.7, 0.2], [4.4, 7.66, 0.15], [6.6, 4.9, 0.22], [-6.6, 4.15, 0.16], [5.3, 5.2, 0.19], [2.3, 5.25, 0.14], [-3.95, 5.35, 0.22]];
  put(backWall, sheet(14, 4.8, (c, W, H, gold) => {
    for (const [wx, wy, s] of stars) {
      const x = (wx + 7) * 100, y = (7.8 - wy) * 100, r = s * 100;
      fill(c, starPath(x, y, r, 0.2, 4), gold ? '#000' : GOLD);
      if (!gold) { fill(c, starPath(x, y, r * 0.62, 0.3, 4), GOLD_L); fill(c, circle(x, y, r * 0.13), '#fff8dc'); }
    }
  }, { thick: 0.012, foil: true, edge: GOLD_D }), { id: 'W04', y: 3.0, lv: 1, scope: 'wall' });

  // 遠い村の窓明かり（小さな灯り）
  villagePlan().windows.forEach((q, i) => {
    glow(backWall, { x: q.x, y: q.y, z: 0.012, w: 0.06, h: 0.085, color: '#ffbe58', n: 5 + (i % 3), phi: i * 1.7, gain: 1.55 });
  });
}

/* ================= back: 月と雪山 ================= */
const MOON_K = 0.77;
function moon(layer) {
  // 淡い黄色の、平らな紙の月（クレーターなし）。光は控えめ
  const disc = sheet(2.4, 2.4, (c) => {
    const p = circle(120, 120, 119);
    fill(c, p, rad(c, 100, 92, 10, 150, [[0, '#f7ebb8'], [1, '#f3e2a0']]));
    rim(c, p, 'rgba(255,248,214,.8)', 8, 2, 2);
  }, { thick: 0.04, edge: '#f3e2a0', res: 1.6, back: '#d9c680' });
  const g = put(layer, disc, { id: 'B01', x: 4.35, y: 3.595, lv: 0 });
  g.add(at(halo(4.2, 4.2, '#f3d98a', 0.14), 0, 1.2, -0.03));
  g.scale.set(MOON_K, MOON_K, 1);
  return moonFlight(g);
}

// 月の上を、そりに乗ったサンタの影が 10 秒に 1 回横切る。月の円の中だけに描く（外へはみ出さない）
const FLIGHT_EVERY = 10, FLIGHT_LEN = 4.2;
function moonFlight(parent) {
  const S = 256, cv = mkCanvas(S, S), c = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 2.36), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  mesh.position.set(0, 1.2, 0.045);
  mesh.visible = false;
  parent.add(mesh);
  const dot = (x, y, rx, ry = rx, a = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, Math.PI * 2); c.fill(); };
  const path = (pts, width) => { c.lineWidth = width; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  // 右向きのトナカイ。swing：脚の振り（-1〜1）
  const deer = (x, y, swing) => {
    dot(x, y, 17, 8);
    path([[x + 10, y - 2], [x + 20, y - 15]], 7);
    dot(x + 23, y - 17, 7, 5, 0.3);
    path([[x + 19, y - 21], [x + 15, y - 32], [x + 9, y - 34]], 2.4);
    path([[x + 16, y - 28], [x + 22, y - 34]], 2.4);
    path([[x + 10, y + 4], [x + 17 + swing * 8, y + 13], [x + 16 + swing * 13, y + 22]], 3.4);
    path([[x - 11, y + 4], [x - 17 - swing * 8, y + 13], [x - 17 - swing * 13, y + 22]], 3.4);
    path([[x - 16, y - 3], [x - 21, y - 8]], 3);
  };
  return t => {
    const u = (t % FLIGHT_EVERY) / FLIGHT_LEN;
    mesh.visible = u < 1;
    if (u >= 1) return;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 3, 0, Math.PI * 2); c.clip();
    c.fillStyle = c.strokeStyle = 'rgba(58,36,14,.86)';
    c.lineCap = c.lineJoin = 'round';
    c.translate(-90 + u * (S + 210), S * 0.52 - 30 * Math.sin(Math.PI * u) + 3 * Math.sin(t * 9));
    c.rotate(-0.06);
    // そり（左）と、乗っているサンタ、後ろの袋
    c.beginPath(); c.moveTo(-86, -12); c.quadraticCurveTo(-76, 16, -48, 16); c.lineTo(-24, 16); c.quadraticCurveTo(-8, 12, -10, -8); c.quadraticCurveTo(-24, 4, -46, 0); c.quadraticCurveTo(-70, -2, -86, -12); c.fill();
    path([[-82, 24], [-20, 26], [-6, 20], [-6, 12]], 3);
    path([[-66, 14], [-68, 24]], 3); path([[-32, 16], [-32, 25]], 3);
    dot(-68, -16, 14, 13);                                  // 袋
    dot(-41, -9, 11, 13); dot(-37, -26, 7.5);               // 体と頭
    c.beginPath(); c.moveTo(-45, -29); c.quadraticCurveTo(-48, -45, -62, -37); c.quadraticCurveTo(-48, -36, -31, -30); c.fill();   // 帽子
    dot(-63, -36, 4);
    path([[-36, -12], [-20, -8]], 5);                       // 手綱を持つ腕
    path([[-20, -8], [18, 0], [62, -4]], 1.6);              // 手綱
    const sw = Math.sin(t * 11);
    deer(20, 2, sw);
    deer(68, -6, -sw);
    c.restore();
    tex.needsUpdate = true;
  };
}

// 雪山。peaks = 頂上（論理座標）。outline の上に雪の紙を重ねる
function mountain(layer, id, x, w, h, lv, outline, peaks, seed) {
  const W0 = w * 100, H0 = h * 100;
  const rock = sheet(w, h, (c) => {
    const p = poly(outline);
    fill(c, p, lin(c, 0, 0, 0, H0, [[0, '#1d5238'], [0.55, '#0f3020'], [1, '#14402b']]));
    clipped(c, p, () => {
      const r = rng(seed);
      for (const [px, py] of peaks) {
        fill(c, poly([[px, py], [px + 95, H0], [px + 16, H0], [px + 26, py + 90]]), 'rgba(2,16,10,.55)');
        line(c, poly([[px, py + 30], [px - 34, py + 96], [px - 26, py + 140], [px - 58, H0]]), 'rgba(96,160,128,.30)', 2.4);
      }
      for (let i = 0; i < 70; i++) {
        const sx = r() * W0, sy = 40 + r() * H0;
        line(c, poly([[sx, sy], [sx + 6 + r() * 14, sy + 8 + r() * 18]]), 'rgba(130,190,160,.20)', 1.6);
      }
      speck(c, r, 420, 0, 0, W0, H0, 'rgba(190,230,208,.14)', 0.6, 1.6);
      // ふもとの雪原と小さなもみ
      fill(c, smoothPath([[0, H0 - 26], [W0 * 0.22, H0 - 40], [W0 * 0.5, H0 - 20], [W0 * 0.77, H0 - 36], [W0, H0 - 22], [W0, H0], [0, H0]], true), '#8fb0a3');
      for (let i = 0; i < 30; i++) {
        const tx = 10 + r() * (W0 - 20), th = 24 + r() * 28, ty = H0 - 10 - r() * 26;
        fill(c, poly([[tx, ty - th], [tx + th * 0.32, ty], [tx - th * 0.32, ty]]), '#0a2417');
        line(c, poly([[tx - th * 0.1, ty - th * 0.66], [tx, ty - th * 0.96]]), '#cfe0d6', 2.4);
      }
    });
    rim(c, p, 'rgba(190,228,208,.9)', 7, 1, 3);
  }, { thick: 0.035, edge: '#b9d2c5', back: '#3d6e58' });
  const caps = sheet(w, h, (c) => {
    peaks.forEach(([px, py, s = 1], i) => {
      const cap = poly([[px, py + 3], [px + 58 * s, py + 62 * s], [px + 36 * s, py + 56 * s], [px + 30 * s, py + 80 * s], [px + 8 * s, py + 58 * s], [px - 8 * s, py + 92 * s], [px - 22 * s, py + 62 * s], [px - 42 * s, py + 76 * s], [px - 48 * s, py + 60 * s]]);
      fill(c, cap, lin(c, px - 40, py, px + 40, py + 80, [[0, '#ffffff'], [0.3, SNOW], [1, '#d5e4dd']]));
      clipped(c, cap, () => {
        fill(c, poly([[px, py], [px + 70 * s, py + 90 * s], [px + 14 * s, py + 90 * s], [px + 4 * s, py + 40 * s], [px + 12 * s, py + 22 * s]]), SNOW_S);
        speck(c, rng(seed + i), 60, px - 55, py, 110, 90, 'rgba(255,255,255,.85)', 0.5, 1.3);
      });
    });
  }, { thick: 0.012, edge: '#f7fbf7', back: BACK_SNOW });
  put(layer, groupOf(rock, at(caps, 0, 0, 0.012)), { id, x, y: 0, lv });
}

function buildBack(layer) {
  const flight = moon(layer);
  mountain(layer, 'B02', -2.95, 5.3, 2.4, 1,
    [[0, 240], [0, 128], [34, 66], [58, 44], [102, 8], [150, 76], [196, 118], [250, 88], [312, 40], [366, 112], [404, 146], [456, 118], [500, 170], [530, 204], [530, 240]],
    [[102, 8, 1.05], [312, 40, 0.95], [456, 118, 0.55], [34, 66, 0.4]], 21);
  mountain(layer, 'B03', 2.9, 5.4, 2.2, 2,
    [[0, 220], [0, 188], [72, 96], [118, 132], [150, 142], [206, 92], [262, 36], [318, 104], [350, 126], [396, 70], [440, 8], [482, 40], [512, 90], [540, 128], [540, 220]],
    [[440, 8, 1.0], [262, 36, 0.95], [72, 96, 0.6]], 22);
  return flight;
}

/* ================= back: 題字の看板 ================= */
// 看板の外形（m は内側への寄せ）
function plaque(W, H, m) {
  const l = m, r = W - m, t = m, b = H - m, k = 30 - m * 0.55;
  const p = new Path2D();
  p.moveTo(l + k, t);
  p.lineTo(r - k, t);
  p.quadraticCurveTo(r - k, t + k * 0.78, r - 3, t + k * 0.78);
  p.bezierCurveTo(r + 4, H * 0.4, r + 4, H * 0.6, r - 3, b - k * 0.78);
  p.quadraticCurveTo(r - k, b - k * 0.78, r - k, b);
  p.lineTo(l + k, b);
  p.quadraticCurveTo(l + k, b - k * 0.78, l + 3, b - k * 0.78);
  p.bezierCurveTo(l - 4, H * 0.6, l - 4, H * 0.4, l + 3, t + k * 0.78);
  p.quadraticCurveTo(l + k, t + k * 0.78, l + k, t);
  p.closePath();
  return p;
}
// 看板の電球40個の位置（世界の x、層の高さ y）。上17、右3、下17、左3 の順に一周
const BULBS = (() => {
  const top = 7.512, bottom = 6.308, out = [];
  for (let i = 0; i < 17; i++) out.push([-5.84 + (11.68 * i) / 16, top]);
  for (const y of [7.21, 6.91, 6.61]) out.push([6.075, y]);
  for (let i = 16; i >= 0; i--) out.push([-5.84 + (11.68 * i) / 16, bottom]);
  for (const y of [6.61, 6.91, 7.21]) out.push([-6.075, y]);
  return out;
})();

const B05 = { x: 0, y: 6.27, w: 8.6, h: 1.25, text: 'Christmas Bingo', base: 28, cap: 92, width: 850 };

function sign(layer) {
  const boardPaper = sheet(12.4, 1.38, (c, W, H, gold) => {
    if (gold) { line(c, plaque(W, H, 16), '#000', 3.2); return; }
    const p = plaque(W, H, 0);
    fill(c, p, lin(c, 0, 0, 0, H, [[0, '#a8182a'], [0.42, '#8c1121'], [1, '#5c0913']]));
    clipped(c, p, () => {
      // 中央の光と、扇の光条
      c.save(); c.translate(W / 2, H * 1.9);
      for (let i = -20; i <= 20; i += 2) fill(c, poly([[0, 0], [Math.sin(i * 0.075) * 900, -Math.cos(i * 0.075) * 900], [Math.sin((i + 1) * 0.075) * 900, -Math.cos((i + 1) * 0.075) * 900]]), 'rgba(255,150,120,.085)');
      c.restore();
      c.fillStyle = rad(c, W * 0.45, H * 0.4, 0, W * 0.5, [[0, 'rgba(255,120,100,.20)'], [1, 'rgba(40,0,6,.28)']]);
      c.fillRect(0, 0, W, H);
      for (let y = 26, row = 0; y < H - 14; y += 17, row++) for (let x = 34 + (row % 2) * 13; x < W - 26; x += 26) spark(c, x, y, 4, 'rgba(255,196,150,.20)', 0.25);
      speck(c, rng(44), 900, 0, 0, W, H, 'rgba(40,0,6,.25)', 0.6, 1.6);
    });
    rim(c, p, 'rgba(255,170,140,.5)', 8, 2, 3);
    rim(c, p, 'rgba(30,0,4,.55)', 14, -4, -5);
    line(c, plaque(W, H, 16), GOLD, 3.2);
    // 文字の下の影（右下へ）
    c.save(); c.fillStyle = 'rgba(20,0,3,.62)';
    for (const T of [B05]) {
      const left = (T.x - T.w / 2 + 6.2) * 100, top = (7.6 - (T.y + T.h)) * 100;
      fitText(c, T.text, left + (T.w * 100) / 2 + 7, top + T.h * 100 - T.base + 8, T.cap, T.width, SERIF, 900);
    }
    c.restore();
    // 電球の受け皿
    for (const [x, y] of BULBS) {
      const cx = (x + 6.2) * 100, cy = (7.6 - y) * 100;
      fill(c, circle(cx + 1.5, cy + 2, 7.5), 'rgba(20,0,3,.6)');
      fill(c, circle(cx, cy, 6.6), lin(c, cx - 6, cy - 6, cx + 6, cy + 6, [[0, GOLD_L], [1, GOLD_D]]));
      fill(c, circle(cx, cy, 3.6), '#6b4314');
    }
  }, { thick: 0.07, foil: true, edge: '#d9a94a', res: 1.45, back: RED_M });
  // 金の外枠は別の紙（段差が出る）
  const frame = sheet(12.4, 1.38, (c, W, H, gold) => {
    const ring = new Path2D();
    ring.addPath(plaque(W, H, 0));
    ring.addPath(plaque(W, H, 6.4));
    c.fillStyle = gold ? '#000' : lin(c, 0, 0, 0, H, [[0, GOLD_L], [0.5, GOLD], [1, '#c4923a']]);
    c.fill(ring, 'evenodd');
  }, { thick: 0.016, foil: true, edge: '#f2d490', res: 1.45, back: BACK_GOLD });
  put(layer, groupOf(boardPaper, at(frame, 0, 0, 0.018)), { id: 'B04', y: 6.22, lv: 4 });

  // 題字: 生成りの縁を残して、面の内側を金の箔にする
  const word = (id, T, lv) => put(layer, sheet(T.w, T.h, (c, W, H, gold) => {
    const by = H - T.base;
    if (gold) {
      fitText(c, T.text, W / 2, by, T.cap, T.width, SERIF, 900);
      c.save(); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 4.4;
      fitText(c, T.text, W / 2, by, T.cap, T.width, SERIF, 900, 'stroke');
      c.restore();
      return;
    }
    c.fillStyle = c.strokeStyle = '#fff4d0'; c.lineWidth = 2.2; c.lineJoin = 'round';
    fitText(c, T.text, W / 2, by, T.cap, T.width, SERIF, 900);
    fitText(c, T.text, W / 2, by, T.cap, T.width, SERIF, 900, 'stroke');
  }, { thick: 0.035, foil: true, edge: '#c38f35', res: 2, foilColor: '#ffd978', back: BACK_GOLD }), { id, x: T.x, y: T.y, lv });
  word('B05', B05, 6);

  // B19 電球40個（流れる明滅）
  const b19 = put(layer, new THREE.Group(), { id: 'B19', lv: 6 });
  BULBS.forEach(([x, y], i) => glow(b19, { x, y, z: -0.045, r: 0.036, color: '#ffdf98', n: 15, phi: (-(i % 3) * TAU) / 3, gain: 2.3 }));
}

/* ---------- 柊 ---------- */
// 付け根 (x, y) から角度 a（0=右、上向きが負）へ伸びる、とげのある葉
function hollyPath(x, y, a, len, wid) {
  const cs = Math.cos(a), sn = Math.sin(a);
  const P = (u, v) => [x + cs * u * len - sn * v * wid, y + sn * u * len + cs * v * wid];
  const p = new Path2D();
  const top = [[0.2, 0.34], [0.44, 0.52], [0.68, 0.46], [1, 0]];
  p.moveTo(...P(0, 0));
  let prev = [0, 0];
  for (const q of top) { p.quadraticCurveTo(...P((prev[0] + q[0]) / 2 + 0.03, ((prev[1] + q[1]) / 2) * 0.55 + 0.04), ...P(...q)); prev = q; }
  for (const q of [...top.slice(0, -1).reverse(), [0, 0]]) { const n = [q[0], -q[1]]; p.quadraticCurveTo(...P((prev[0] + n[0]) / 2 + 0.03, ((prev[1] + n[1]) / 2) * 0.55 - 0.04), ...P(...n)); prev = n; }
  p.closePath();
  return { path: p, P };
}
function hollyLeaf(c, gold, x, y, a, len, wid, tone = 0) {
  const { path, P } = hollyPath(x, y, a, len, wid);
  const vein = new Path2D();
  vein.moveTo(...P(0.08, 0)); vein.lineTo(...P(0.86, 0));
  for (const u of [0.28, 0.48, 0.66]) for (const s of [-1, 1]) { vein.moveTo(...P(u, 0)); vein.lineTo(...P(u + 0.12, s * 0.28)); }
  if (gold) return line(c, vein, '#000', 1.3);
  fill(c, path, lin(c, ...P(0.3, -0.6), ...P(0.6, 0.6), [[0, tone ? '#3f9d68' : '#56b47c'], [0.5, '#2f8a57'], [1, '#1c5f3c']]));
  rim(c, path, 'rgba(198,240,205,.8)', 2.6, 0.6, 1);
  line(c, vein, GOLD, 1.3);
}
function berry(c, x, y, r) {
  fill(c, circle(x, y, r), rad(c, x - r * 0.35, y - r * 0.4, r * 0.1, r * 1.3, [[0, '#ff8a86'], [0.3, RED], [1, '#6d0812']]));
  fill(c, circle(x - r * 0.34, y - r * 0.38, r * 0.2), '#fff2ea');
}
function holly(layer, id, x, y, w, h, lv, side, thick) {
  const W0 = w * 100, H0 = h * 100, k = W0 / 110;
  const flip = c => { if (side > 0) { c.translate(W0, 0); c.scale(-1, 1); } };
  const leaves = sheet(w, h, (c, W, H, gold) => {
    c.save(); flip(c); c.scale(k, H0 / 75);
    // 赤いリボンの垂れ
    for (const s of [-1, 1]) {
      const tail = poly([[55, 40], [55 + s * 30, 66], [55 + s * 20, 64], [55 + s * 16, 74], [55 - s * 2, 46]]);
      if (!gold) { fill(c, tail, lin(c, 0, 38, 0, 75, [[0, RED], [1, '#8e0f1c']])); rim(c, tail, 'rgba(255,190,170,.6)', 2, 0.8, 0.8); }
      else line(c, poly([[55, 44], [55 + s * 22, 62]]), '#000', 1.6);
    }
    hollyLeaf(c, gold, 52, 40, PI + 0.34, 52, 36);
    hollyLeaf(c, gold, 56, 38, -0.3, 52, 36, 1);
    hollyLeaf(c, gold, 55, 40, -PI / 2 - 0.34, 40, 30, 1);
    c.restore();
  }, { thick, foil: true, edge: '#bfe0c2', res: 1.8, back: '#2f8a57' });
  const berries = sheet(w, h, (c, W, H, gold) => {
    if (gold) return;
    c.save(); flip(c); c.scale(k, H0 / 75);
    berry(c, 48, 36, 9.5); berry(c, 65, 39, 9.5); berry(c, 56, 49, 9);
    c.restore();
  }, { thick: 0.022, edge: '#f0a8a0', res: 1.8, back: RED });
  put(layer, groupOf(leaves, at(berries, 0, 0, 0.022)), { id, x, y, lv });
}

function hangingStar(layer, id, x) {
  put(layer, sheet(0.45, 1.35, (c, W, H, gold) => {
    const col = gold ? '#000' : GOLD;
    fill(c, rr(21.2, 0, 3, 100, 1.4), col);
    fill(c, circle(22.7, 34, 6), col);
    fill(c, starPath(22.7, 63, 10, 0.36, 4), col);
    if (gold) return fill(c, starPath(22.5, 112, 22.5, 0.46), '#000');
    facetStar(c, 22.5, 112, 22.5);
    fill(c, circle(20.8, 32, 2), '#fff8dd');
  }, { thick: 0.035, foil: true, edge: GOLD_D, res: 2, back: BACK_GOLD }), { id, x, y: 5.45, lv: 3 });
}

/* ================= back の縦の折り目: 左右の袖 ================= */
// 杖キャンディの柱（外端）
function candy(c, x, bottom, top, hookDir, w = 17) {
  const p = new Path2D();
  p.moveTo(x, bottom); p.lineTo(x, top + 24);
  p.arc(x + hookDir * 19, top + 24, 19, hookDir > 0 ? PI : 0, hookDir > 0 ? TAU : PI, hookDir < 0);
  p.lineTo(x + hookDir * 38, top + 42);
  line(c, p, '#fbf7ee', w);
  c.save(); c.setLineDash([13, 13]); line(c, p, RED, w - 1.5); c.lineCap = 'butt'; c.restore();
  c.save(); c.translate(-w * 0.22, -1); line(c, p, 'rgba(255,255,255,.55)', 2.4); c.restore();
  c.save(); c.translate(w * 0.28, 1); line(c, p, 'rgba(80,0,10,.25)', 3); c.restore();
}

// もみの木の形。cx を中心に、top から bottom まで。half = 下端の半幅、tiers = 段の数
function firPath(cx, top, bottom, half, tiers = 4) {
  const H = bottom - top, p = new Path2D();
  const side = s => Array.from({ length: tiers }, (_, i) => {
    const k = (i + 1) / tiers;
    return { tip: [cx + s * half * (0.34 + 0.66 * k), top + H * k], notch: [cx + s * half * (0.17 + 0.5 * k), top + H * k - H * 0.055] };
  });
  p.moveTo(cx, top);
  let prev = [cx, top];
  for (const q of side(1)) {
    p.quadraticCurveTo(prev[0] + (q.tip[0] - prev[0]) * 0.28, prev[1] + (q.tip[1] - prev[1]) * 0.78, ...q.tip);
    p.quadraticCurveTo((q.tip[0] + q.notch[0]) / 2, q.tip[1] + 2, ...q.notch);
    prev = q.notch;
  }
  p.quadraticCurveTo(cx + half * 0.3, bottom + H * 0.02, cx, bottom - H * 0.02);
  p.quadraticCurveTo(cx - half * 0.3, bottom + H * 0.02, ...side(-1)[tiers - 1].notch);
  const L = side(-1);
  for (let i = tiers - 1; i >= 0; i--) {
    const q = L[i];
    p.quadraticCurveTo((q.tip[0] + q.notch[0]) / 2, q.tip[1] + 2, ...q.tip);
    const to = i ? L[i - 1].notch : [cx, top];
    p.quadraticCurveTo(to[0] + (q.tip[0] - to[0]) * 0.28, to[1] + (q.tip[1] - to[1]) * 0.78, ...to);
  }
  p.closePath();
  return p;
}
// もみの木の面: 光、枝の段の影、葉の筋
function paintFir(c, cx, top, bottom, half, tiers, [light, base, dark], seed) {
  const p = firPath(cx, top, bottom, half, tiers), H = bottom - top, r = rng(seed);
  fill(c, p, lin(c, cx - half, top, cx + half, bottom, [[0, light], [0.45, base], [1, dark]]));
  clipped(c, p, () => {
    for (let i = 1; i <= tiers; i++) {
      const y = top + (H * i) / tiers, w = half * (0.3 + 0.7 * (i / tiers));
      const arc = smoothPath([[cx - w, y - 6], [cx - w * 0.5, y - H * 0.1], [cx, y - H * 0.075], [cx + w * 0.5, y - H * 0.1], [cx + w, y - 6]]);
      c.save(); c.translate(0, 6); line(c, arc, 'rgba(3,28,16,.34)', 10); c.restore();
      line(c, arc, 'rgba(190,240,200,.34)', 2.6);
    }
    // 切り紙の枝: とがった裾の帯を下の段から重ねる（上の枝が下の枝に影を落とす）
    const rows = Math.max(3, Math.round(H / 34));
    for (let i = rows; i >= 1; i--) {
      const y = top + (H * i) / rows - 5, w = half * (0.36 + 0.66 * (i / rows)) + 6;
      const teeth = Math.max(3, Math.round(w / 9.5)), pts = [[cx, y - H / rows - 10]];
      const down = [];
      for (let k = 0; k <= teeth * 2; k++) {
        const u = k / (teeth * 2) * 2 - 1, droop = u * u * 9 - (1 - Math.abs(u)) * 3;
        down.push([cx + u * w, y + droop + (k % 2 ? -8 - r() * 3 : 1 + r() * 3)]);
      }
      const q = poly([...pts, [cx + w * 0.55, y - 14], ...down.reverse(), [cx - w * 0.55, y - 14]]);
      c.save(); c.translate(0, 6); fill(c, q, 'rgba(2,30,15,.34)'); c.restore();
      fill(c, q, lin(c, 0, y - H / rows - 8, 0, y + 9, [[0, dark], [0.55, base], [1, light]]));
      line(c, smoothPath(down.filter((_, k) => k % 2 === 0)), 'rgba(2,40,20,.16)', 2);
      rim(c, q, 'rgba(204,246,214,.55)', 3, 0, -1.2);
      for (let k = 0; k < teeth * 2; k++) {
        const x = cx + (r() * 2 - 1) * w * 0.82, yy = y - 4 - r() * 14;
        line(c, poly([[x, yy - 7], [x + (x - cx) * 0.05, yy + 1]]), r() < 0.5 ? 'rgba(206,248,214,.34)' : 'rgba(2,34,18,.28)', 1.6);
      }
    }
    speck(c, r, H * half * 0.012, cx - half, top, half * 2, H, 'rgba(255,255,255,.55)', 0.6, 1.5);
  });
  rim(c, p, 'rgba(196,240,206,.75)', 5, 1.5, 2);
}
// 枝の先と段の上に積もる雪
function firSnow(c, cx, top, bottom, half, tiers, seed) {
  const H = bottom - top, r = rng(seed);
  const clump = (x, y, w, h) => {
    const p = smoothPath([[x - w, y + h * 0.35], [x - w * 0.55, y - h * 0.55], [x, y - h], [x + w * 0.6, y - h * 0.45], [x + w, y + h * 0.4], [x + w * 0.35, y + h * 0.1], [x + w * 0.05, y + h * 0.75], [x - w * 0.35, y + h * 0.15], [x - w, y + h * 0.35]], true);
    fill(c, p, lin(c, 0, y - h, 0, y + h * 0.75, [[0, '#ffffff'], [0.4, SNOW], [1, SNOW_S]]));
  };
  for (let i = 1; i <= tiers; i++) {
    const k = i / tiers, y = top + H * k, w = half * (0.34 + 0.66 * k);
    const size = Math.max(9, half * 0.13);
    for (const s of [-1, 1]) clump(cx + s * (w - size * 1.05), y - size * 0.55, size * 1.1, size * 0.62);
    clump(cx + (r() - 0.5) * w * 0.7, y - H * 0.1, size * 1.3, size * 0.46);
  }
  clump(cx, top + H * 0.09, half * 0.13, H * 0.05);
}

function sleeves(layer) {
  const make = (id, side, paint, extra, h = 5.4) => {
    const paper = sheet(1.7, h, paint, { thick: 0.05, foil: true, edge: '#e6dcc0', res: 1.4, back: side < 0 ? '#2b7a4f' : '#8a302e' });
    const g = new THREE.Group();
    g.add(at(paper, side * 0.85, 0, 0));
    extra?.(g);
    return put(layer, g, { id, x: side * 5.7, y: 0, lv: -2 });
  };
  const snowBase = (c, gold, seed) => {
    if (gold) return;
    const p = smoothPath([[0, 516], [36, 492], [78, 506], [122, 484], [170, 504], [170, 540], [0, 540]], true);
    fill(c, p, lin(c, 0, 484, 0, 540, [[0, '#ffffff'], [0.5, SNOW], [1, '#c3d8cf']]));
    rim(c, p, '#ffffff', 5, 0, 2);
    speck(c, rng(seed), 60, 0, 494, 170, 44, '#ffffff', 0.6, 1.6);
  };

  // 左の袖: もみ2本の側面。canvas の右端が折り目。手前の小さい木は別の紙
  const baubles = (c, gold, list) => {
    list.forEach(([x, y, k]) => {
      const [hi, mid, lo] = [['#ff8d88', RED, '#700814'], ['#fff3c4', GOLD, '#8a5f18'], ['#ffffff', '#fbf7ee', '#a9b8ae']][k];
      fill(c, rr(x - 3, y - 14, 6, 6, 1.5), gold ? '#000' : GOLD);
      if (gold) return line(c, smoothPath([[x - 8, y + 1], [x, y + 3.6], [x + 8, y + 1]]), '#000', 2.6);
      fill(c, circle(x, y, 9.5), rad(c, x - 3.4, y - 3.8, 1, 14, [[0, hi], [0.36, mid], [1, lo]]));
      line(c, smoothPath([[x - 8, y + 1], [x, y + 3.6], [x + 8, y + 1]]), GOLD_L, 2.4);
      fill(c, circle(x - 3.4, y - 3.8, 2.2), '#ffffff');
    });
  };
  const garland = (c, gold, a, b) => {
    const q = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 24], col = gold ? '#000' : GOLD_L;
    const p = new Path2D(); p.moveTo(...a); p.quadraticCurveTo(...q, ...b);
    line(c, p, gold ? '#000' : GOLD, 5);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, u = 1 - t;
      fill(c, circle(u * u * a[0] + 2 * u * t * q[0] + t * t * b[0], u * u * a[1] + 2 * u * t * q[1] + t * t * b[1], 4.6), col);
    }
  };
  const left = make('B20', -1, (c, W, H, gold) => {
    if (!gold) {
      paintFir(c, 92, 36, 522, 76, 5, ['#4fae76', '#2b8052', '#135034'], 201);
      firSnow(c, 92, 36, 522, 76, 5, 202);
      candy(c, 17, 540, 96, 1);
    }
    facetOrFlat(c, gold, 92, 36, 27);
    garland(c, gold, [46, 228], [138, 190]);
    baubles(c, gold, [[80, 138, 0], [108, 204, 1], [68, 262, 2], [126, 280, 0], [58, 362, 1], [146, 372, 2]]);
    snowBase(c, gold, 205);
  }, g => {
    const front = sheet(1.7, 5.4, (c, W, H, gold) => {
      if (!gold) {
        paintFir(c, 106, 286, 526, 60, 3, ['#8ad6a2', '#4cae74', '#236b47'], 203);
        firSnow(c, 106, 286, 526, 60, 3, 204);
      }
      facetOrFlat(c, gold, 106, 286, 17);
      garland(c, gold, [66, 416], [150, 388]);
      baubles(c, gold, [[92, 368, 0], [124, 432, 2], [72, 470, 1], [106, 482, 0], [146, 480, 1]]);
      snowBase(c, gold, 206);
    }, { thick: 0.02, foil: true, edge: '#d5efd8', res: 1.4, back: '#4cae74' });
    g.add(at(front, -0.85, 0, 0.022));
  });

  // 右の袖: 雪屋根の家の側面。canvas の左端が折り目。
  // 高さは 4.5（飛んでいくトナカイが屋根の上を通るように低くした）。扉より下は DROP ぶん上へ寄せて描く
  const HOUSE_H = 4.5, DROP = 540 - HOUSE_H * 100;
  const WIN = [[46, 244], [106, 244]];
  const right = make('B21', 1, (c, W, H, gold) => {
    const wallP = poly([[8, 540 - DROP], [8, 190], [74, 112], [142, 190], [142, 540 - DROP]]);
    if (!gold) {
      // 煙突
      fill(c, rr(102, 104, 24, 76, 2), lin(c, 102, 0, 126, 0, [[0, '#8e4634'], [1, '#552016']]));
      fill(c, rr(98, 98, 32, 14, 7), SNOW);
      fill(c, wallP, lin(c, 0, 110, 150, 540, [[0, '#9c3b36'], [0.5, '#7a2a2a'], [1, '#54181b']]));
      clipped(c, wallP, () => {
        const r = rng(211);
        for (let y = 118, row = 0; y < 540 - DROP; y += 17, row++) for (let x = (row % 2) * -17; x < 150; x += 34) {
          fill(c, rr(x + 1.5, y + 1.5, 31, 14, 2), `rgba(${r() < 0.5 ? '255,150,110' : '30,0,0'},${0.06 + r() * 0.14})`);
          line(c, poly([[x, y], [x + 34, y]]), 'rgba(255,220,190,.20)', 1.3);
        }
        fill(c, rr(0, 190, 150, 16, 0), 'rgba(30,0,4,.34)');
      });
      // 屋根の雪（つらら付き）
      const roof = poly([[0, 196], [0, 178], [74, 84], [150, 178], [150, 196], [134, 190], [128, 214], [121, 185], [108, 178], [101, 196], [94, 162], [74, 132], [54, 156], [48, 188], [41, 170], [30, 186], [24, 208], [18, 190]]);
      fill(c, roof, lin(c, 30, 90, 120, 200, [[0, '#ffffff'], [0.35, SNOW], [1, SNOW_S]]));
      rim(c, roof, 'rgba(90,140,125,.45)', 8, -2, -4);
      // 屋根裏の丸窓
      fill(c, circle(74, 164, 15), '#2a0b08');
      // 上の窓
      for (const [x, y] of WIN) {
        fill(c, rr(x - 22, y - 30, 44, 60, [22, 22, 3, 3]), '#2a0b08');
        fill(c, rr(x - 24, y + 30, 48, 8, 3), SNOW);
      }
      // 扉
      c.save(); c.translate(0, -DROP);
      const door = rr(34, 372, 82, 168, [41, 41, 0, 0]);
      fill(c, door, lin(c, 34, 0, 116, 0, [[0, '#2d6b4b'], [1, '#143a27']]));
      clipped(c, door, () => { for (let x = 48; x < 116; x += 16) line(c, poly([[x, 372], [x, 540]]), 'rgba(2,20,12,.5)', 2); });
      // リース
      const r = rng(213);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * TAU, x = 75 + Math.cos(a) * 33, y = 428 + Math.sin(a) * 33;
        fill(c, hollyPath(x, y, a + PI / 2 + (r() - 0.5) * 0.9, 24, 16).path, ['#2f8a57', '#3a9a63', '#4cae74'][i % 3]);
      }
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.3; berry(c, 75 + Math.cos(a) * 34, 428 + Math.sin(a) * 34, 5.4); }
      for (const s of [-1, 1]) {
        fill(c, poly([[75, 462], [75 + s * 26, 450], [75 + s * 24, 476]]), lin(c, 0, 450, 0, 478, [[0, '#ef4a52'], [1, '#9c1524']]));
        fill(c, poly([[75, 464], [75 + s * 20, 500], [75 + s * 11, 496], [75 + s * 6, 505], [75, 470]]), RED);
      }
      fill(c, circle(75, 463, 8), '#e8404a');
      c.restore();
      candy(c, 156, 540 - DROP, 40, -1, 18);
    }
    const col = gold ? '#000' : GOLD;
    for (const [x, y] of WIN) line(c, rr(x - 18, y - 26, 36, 52, [18, 18, 2, 2]), col, 5);
    c.save(); c.translate(0, -DROP);
    line(c, rr(34, 372, 82, 180, [41, 41, 0, 0]), col, 4.5);
    fill(c, circle(100, 470, 4.5), col);
    c.restore();
    line(c, circle(74, 164, 15), col, 4.5);
    line(c, poly([[74, 150], [74, 178]]), col, 2.4); line(c, poly([[60, 164], [88, 164]]), col, 2.4);
    facetOrFlat(c, gold, 74, 64, 22);
    c.save(); c.translate(0, -DROP); snowBase(c, gold, 214); c.restore();
  }, g => {
    WIN.forEach(([cx, cy], i) => {
      const x = cx / 100, y = HOUSE_H - cy / 100;
      paneLight(g, x, y, 0.006, 0.3, 0.46, 5, i * 2.3);
      g.add(at(halo(0.95, 1.0, '#ff9a34', 0.3), x, y, 0.004));
    });
  }, HOUSE_H);
  return { left, right };
}
function facetOrFlat(c, gold, x, y, r) {
  if (gold) return fill(c, starPath(x, y, r, 0.46), '#000');
  facetStar(c, x, y, r);
}

/* ================= mid: 大もみ ================= */
function bigTree(layer) {
  const tier = (id, w, h, y, lv, colors, seed) => {
    const W0 = w * 100, H0 = h * 100;
    const green = sheet(w, h, (c) => paintFir(c, W0 / 2, 0, H0 - 2, W0 / 2 - 2, 3, colors, seed), { thick: 0.05, edge: '#c4e6c8', back: colors[1] });
    const snow = sheet(w, h, (c) => firSnow(c, W0 / 2, 0, H0 - 2, W0 / 2 - 2, 3, seed + 1), { thick: 0.012, edge: '#f6fbf6', back: BACK_SNOW });
    put(layer, groupOf(green, at(snow, 0, 0, 0.013)), { id, x: -4.6, y, lv });
  };
  tier('M01', 2.6, 2.0, 0.3, 0, ['#4aa870', '#2f8a57', '#175a39'], 301);
  tier('M02', 2.1, 1.9, 1.6, 1, ['#5cbc82', '#3a9a63', '#1f6a44'], 311);
  tier('M03', 1.6, 1.7, 2.9, 2, ['#77cd94', '#4cae74', '#2a7d52'], 321);

  put(layer, sheet(0.6, 0.6, (c, W, H, gold) => {
    if (gold) return fill(c, starPath(30, 32, 30, 0.46), '#000');
    facetStar(c, 30, 32, 30, 0.46, '#fff6cc', '#dba945');
    fill(c, starPath(30, 32, 11, 0.5), '#fff8d8');
  }, { thick: 0.05, foil: true, edge: GOLD_D, res: 2.2, foilColor: '#ffe39a', back: BACK_GOLD }), { id: 'M04', x: -4.6, y: 4.4, lv: 3 });
  const starHalo = halo(1.5, 1.5, '#ffc44a', 0.34);
  starHalo.position.set(-4.6, 4.69, zOf(2, 'layer') + 0.025);
  layer.add(starHalo);

  // もみの豆電球（段ごとに斜めに巻く。下から順に流れて明滅）
  [[0.3, 2.0, 2.6], [1.6, 1.9, 2.1], [2.9, 1.7, 1.6]].forEach(([y, h, w], k) => {
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      glow(layer, { x: -4.6 + (u - 0.5) * w * 0.66, y: y + h * (0.16 + 0.2 * u) - 0.1 * Math.sin(PI * u), z: 0.25 + k * 0.004, r: 0.036, color: i % 3 === 2 ? '#ff8a5c' : '#ffdf8a', n: 10, phi: -(i + k * 3) * 0.8, gain: 3 });
    }
  });

  // M05 金モール2本（玉の連なり）
  put(layer, sheet(1.9, 3.0, (c, W, H, gold) => {
    const col = gold ? '#000' : GOLD;
    for (const [a, q, b] of [[[5, 232], [92, 290], [184, 200]], [[40, 110], [98, 158], [150, 84]]]) {
      const p = new Path2D(); p.moveTo(...a); p.quadraticCurveTo(...q, ...b);
      line(c, p, col, 4.4);
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, s = 1 - t;
        const x = s * s * a[0] + 2 * s * t * q[0] + t * t * b[0], y = s * s * a[1] + 2 * s * t * q[1] + t * t * b[1];
        if (i % 2) fill(c, circle(x, y, 5.4), col);
        else fill(c, starPath(x, y, 9.5, 0.42, 4, PI / 4), col);
        if (!gold) fill(c, circle(x - 1.6, y - 1.8, 1.6), '#fff8da');
      }
    }
  }, { thick: 0.02, foil: true, edge: GOLD_D, res: 1.8, back: BACK_GOLD }), { id: 'M05', x: -4.6, y: 0.9, lv: 4 });

  // M06 木の玉飾り12個（赤6、クリーム3、金3）
  const balls = [[0.86, -0.72, 0], [0.98, 0.3, 1], [1.32, -0.3, 2], [1.42, 0.68, 0], [1.86, -0.62, 1], [2.08, 0.2, 0], [2.42, 0.6, 2], [2.62, -0.42, 0], [2.96, 0.16, 1], [3.28, -0.36, 2], [3.56, 0.3, 0], [3.92, -0.1, 0]];
  const skin = [['#ff8d88', RED, '#700814'], ['#ffffff', '#fbf1d8', '#bfae8a'], ['#fff3c4', GOLD, '#8a5f18']];
  put(layer, sheet(1.7, 3.4, (c, W, H, gold) => {
    for (const [wy, dx, k] of balls) {
      const x = 85 + dx * 100, y = 340 - (wy - 0.7) * 100, R = 11;
      fill(c, rr(x - 4, y - R - 6, 8, 8, 2), gold ? '#000' : GOLD);
      if (gold) { line(c, smoothPath([[x - R + 1.5, y + 2], [x, y + 4.6], [x + R - 1.5, y + 2]]), '#000', 2.4); continue; }
      const [hi, mid, lo] = skin[k];
      fill(c, circle(x, y, R), rad(c, x - 4, y - 4.5, 1, R * 1.45, [[0, hi], [0.34, mid], [1, lo]]));
      line(c, smoothPath([[x - R + 1.5, y + 2], [x, y + 4.6], [x + R - 1.5, y + 2]]), GOLD_L, 2.4);
      fill(c, circle(x - 4, y - 4.5, 2.4), '#ffffff');
    }
  }, { thick: 0.035, foil: true, edge: '#f4e8c8', res: 2, back: RED }), { id: 'M06', x: -4.6, y: 0.7, lv: 6 });

  put(layer, sheet(0.8, 0.45, (c, W, H, gold) => {
    const pot = poly([[8, 17], [72, 17], [63, 45], [17, 45]]);
    if (gold) { fill(c, rr(5, 15, 70, 8, 3), '#000'); fill(c, starPath(40, 33, 8, 0.46), '#000'); return; }
    fill(c, rr(30, 0, 20, 20, 2), lin(c, 30, 0, 50, 0, [[0, '#7a5030'], [1, '#3b2313']]));
    fill(c, pot, lin(c, 8, 0, 72, 0, [[0, '#c4252f'], [0.4, RED_M], [1, '#5b0810']]));
    fill(c, rr(5, 15, 70, 8, 3), GOLD);
    fill(c, starPath(40, 33, 8, 0.46), GOLD_L);
    for (const x of [18, 28, 52, 62]) line(c, poly([[x, 25], [x + (40 - x) * 0.12, 43]]), 'rgba(255,190,160,.35)', 1.6);
  }, { thick: 0.05, foil: true, edge: '#e8c48a', res: 2, back: RED_M }), { id: 'M07', x: -4.6, y: 0, lv: 1 });
}

/* ================= mid: 村 ================= */
// 窓の位置（世界の x、層の高さ y、大きさ）。M09→M12→M10→M11 の順に9枚
const HOUSES = {
  M09: { x: -2.6, w: 1.5, h: 1.35, lv: 2, win: [[-2.95, 0.62], [-2.25, 0.62]] },
  M12: { x: -0.3, w: 1.6, h: 1.1, lv: 3, win: [[-0.66, 0.52], [0.06, 0.52]] },
  M10: { x: 2.0, w: 1.1, h: 2.0, lv: 2, win: [[1.78, 0.64], [2.22, 0.64]] },
  M11: { x: 3.9, w: 2.0, h: 1.35, lv: 3, win: [[3.26, 0.6], [3.68, 0.6], [4.14, 0.6]] },
};
const WIN_W = 0.2, WIN_H = 0.23;

function planks(c, path, W, H, step, vertical, seed) {
  clipped(c, path, () => {
    const r = rng(seed);
    for (let v = 0; v < (vertical ? W : H); v += step) {
      const rect = vertical ? rr(v, 0, step - 1.5, H, 0) : rr(0, v, W, step - 1.5, 0);
      fill(c, rect, r() < 0.5 ? `rgba(255,214,170,${0.04 + r() * 0.1})` : `rgba(0,0,0,${0.05 + r() * 0.14})`);
      line(c, vertical ? poly([[v, 0], [v, H]]) : poly([[0, v], [W, v]]), 'rgba(255,226,190,.20)', 1.2);
    }
    speck(c, r, (W * H) / 90, 0, 0, W, H, 'rgba(10,0,0,.20)', 0.5, 1.3);
  });
}
// 窓の枠とくぼみ（灯りは別の紙より前の板）
function windows(c, gold, id) {
  const K = HOUSES[id], W = K.w * 100, H = K.h * 100;
  for (const [wx, wy] of K.win) {
    const x = W / 2 + (wx - K.x) * 100, y = H - wy * 100;
    const frame = rr(x - 12.5, y - 14, 25, 28, [8, 8, 2, 2]);
    if (!gold) { fill(c, frame, '#3a1606'); fill(c, rr(x - 15, y + 13, 30, 5, 2.5), SNOW); }
    line(c, frame, gold ? '#000' : GOLD, 3.4);
  }
}
function roofSnow(c, pts, depth, seed) {
  // pts = 屋根の上の線（左から右）。その下へ雪の帯とつらら
  const r = rng(seed), under = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    under.push([pts[i][0], pts[i][1] + depth]);
    if (i) for (const t of [0.72, 0.5, 0.26]) {
      const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
      under.push([x + 3, y + depth], [x, y + depth + 4 + r() * 9], [x - 3, y + depth]);
    }
  }
  const p = poly([...pts, ...under]);
  const top = Math.min(...pts.map(q => q[1])), bot = Math.max(...pts.map(q => q[1])) + depth;
  fill(c, p, lin(c, pts[0][0], top, pts[pts.length - 1][0], bot + 12, [[0, '#ffffff'], [0.4, SNOW], [1, SNOW_S]]));
}

function house(layer, id, color, body, snow) {
  const K = HOUSES[id];
  const main = sheet(K.w, K.h, body, { thick: 0.05, foil: true, edge: '#f0e2c4', res: 1.8, back: color });
  const cap = sheet(K.w, K.h, snow, { thick: 0.012, edge: '#f7fbf7', res: 1.8, back: BACK_SNOW });
  put(layer, groupOf(main, at(cap, 0, 0, 0.012)), { id, x: K.x, y: 0, lv: K.lv });
}
// 三角屋根の形（apex, 左の軒, 右の軒）と、うろこ瓦
function gable(c, apex, l, r, colors, seed) {
  const p = poly([apex, r, [r[0] - 4, r[1] + 5], [l[0] + 4, l[1] + 5], l]);
  fill(c, p, lin(c, l[0], apex[1], r[0], r[1], [[0, colors[0]], [1, colors[1]]]));
  clipped(c, p, () => {
    const R = rng(seed);
    for (let y = apex[1] + 10, row = 0; y < l[1] + 10; y += 9, row++) for (let x = l[0] + (row % 2) * 6; x < r[0]; x += 12) {
      const q = new Path2D(); q.arc(x, y - 3, 6, 0.15, PI - 0.15);
      line(c, q, R() < 0.5 ? 'rgba(255,255,255,.30)' : 'rgba(0,10,8,.32)', 1.6);
    }
  });
  rim(c, p, 'rgba(255,240,214,.65)', 4, 1, 1.5);
}
const rimLight = (c, p) => rim(c, p, 'rgba(255,228,170,.75)', 4.4, 1.2, 1.2);

function village(layer) {
  // M09 家A（三角屋根の赤い家）
  house(layer, 'M09', '#8a302e', (c, W, H, gold) => {
    const wall = rr(13, 52, 124, 83, 2);
    if (!gold) {
      fill(c, rr(100, 6, 18, 40, 1), lin(c, 100, 0, 118, 0, [[0, '#9a4a36'], [1, '#5b2014']]));
      fill(c, wall, lin(c, 13, 50, 137, 135, [[0, '#9b3833'], [0.5, '#7a2a2a'], [1, '#521619']]));
      planks(c, wall, W, H, 11, false, 401);
      fill(c, rr(13, 56, 124, 10, 0), 'rgba(30,0,4,.34)');
      rimLight(c, wall);
      gable(c, [75, 4], [1, 58], [149, 58], ['#c2d9d0', '#7f9f93'], 402);
      const door = rr(62, 90, 26, 45, [13, 13, 0, 0]);
      fill(c, door, lin(c, 62, 0, 88, 0, [[0, '#35704f'], [1, '#163b29']]));
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; fill(c, circle(75 + Math.cos(a) * 7, 103 + Math.sin(a) * 7, 3.4), i % 2 ? '#3a9a63' : '#5cbc82'); }
      berry(c, 75, 111, 3.6);
    }
    line(c, rr(62, 90, 26, 52, [13, 13, 0, 0]), gold ? '#000' : GOLD, 3);
    fill(c, circle(82, 117, 2.4), gold ? '#000' : GOLD_L);
    line(c, poly([[13, 60], [75, 14], [137, 60]]), gold ? '#000' : GOLD, 2.6);
    fill(c, starPath(75, 36, 9, 0.46), gold ? '#000' : GOLD_L);
    windows(c, gold, 'M09');
  }, c => {
    roofSnow(c, [[1, 57], [38, 30], [75, 3], [112, 30], [149, 57]], 9, 403);
    fill(c, rr(96, 2, 26, 9, 4.5), SNOW);
  });

  // M12 家D（丸太の小屋）
  house(layer, 'M12', '#3f6156', (c, W, H, gold) => {
    const wall = rr(16, 40, 128, 70, 3);
    if (!gold) {
      fill(c, wall, '#35524a');
      clipped(c, wall, () => {
        const r = rng(411);
        for (let y = 40; y < 112; y += 12) {
          fill(c, rr(14, y, 132, 11.4, 6), lin(c, 0, y, 0, y + 12, [[0, '#5d8377'], [0.45, '#3c5d53'], [1, '#1f352f']]));
          for (let i = 0; i < 6; i++) { const x = 20 + r() * 110; line(c, poly([[x, y + 5 + r() * 3], [x + 8 + r() * 14, y + 5 + r() * 3]]), 'rgba(10,30,24,.4)', 1.2); }
          for (const x of [20, 140]) { fill(c, circle(x, y + 5.7, 5.4), '#a98a63'); line(c, circle(x, y + 5.7, 2.4), '#6b4a2b', 1.2); }
        }
      });
      rimLight(c, wall);
      gable(c, [80, 3], [2, 46], [158, 46], ['#c2d9d0', '#7f9f93'], 412);
      const door = rr(67, 68, 26, 42, [5, 5, 0, 0]);
      fill(c, door, lin(c, 67, 0, 93, 0, [[0, '#8e5a34'], [1, '#4a2c16']]));
      for (const x of [75, 84]) line(c, poly([[x, 70], [x, 110]]), 'rgba(20,8,0,.5)', 1.4);
    }
    line(c, rr(67, 68, 26, 48, [5, 5, 0, 0]), gold ? '#000' : GOLD, 2.6);
    fill(c, circle(88, 90, 2.4), gold ? '#000' : GOLD_L);
    fill(c, starPath(80, 26, 8, 0.46), gold ? '#000' : GOLD_L);
    windows(c, gold, 'M12');
  }, c => roofSnow(c, [[2, 45], [41, 24], [80, 2], [119, 24], [158, 45]], 8, 413));

  // M10 家B（時計塔）
  house(layer, 'M10', '#3f6156', (c, W, H, gold) => {
    const wall = rr(17, 62, 76, 138, 2);
    if (!gold) {
      fill(c, wall, lin(c, 17, 60, 93, 200, [[0, '#4d7569'], [0.5, '#35524a'], [1, '#203630']]));
      clipped(c, wall, () => {
        const r = rng(421);
        for (let y = 66, row = 0; y < 200; y += 10, row++) for (let x = 14 + (row % 2) * 10; x < 96; x += 20) fill(c, rr(x, y, 18.4, 8.4, 2), r() < 0.5 ? `rgba(200,240,220,${0.05 + r() * 0.1})` : `rgba(0,14,10,${0.08 + r() * 0.16})`);
      });
      for (const x of [14, 86]) fill(c, rr(x, 62, 10, 138, 1), lin(c, x, 0, x + 10, 0, [[0, '#cfe0d6'], [1, '#7f9f93']]));
      rimLight(c, wall);
      gable(c, [55, 2], [5, 70], [105, 70], ['#b21c2c', '#6d0a15'], 422);
      fill(c, circle(55, 96, 22), rad(c, 50, 90, 2, 26, [[0, '#fffaf0'], [1, '#e2d9be']]));
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; line(c, poly([[55 + Math.cos(a) * 15.5, 96 + Math.sin(a) * 15.5], [55 + Math.cos(a) * 18.5, 96 + Math.sin(a) * 18.5]]), '#3a2a18', i % 3 ? 1.4 : 2.6); }
      line(c, poly([[55, 96], [55, 82]]), '#17120f', 2.8); line(c, poly([[55, 96], [65, 101]]), '#17120f', 3.2);
      fill(c, circle(55, 96, 2.8), RED);
      const door = rr(43, 162, 24, 38, [12, 12, 0, 0]);
      fill(c, door, lin(c, 43, 0, 67, 0, [[0, '#a3141f'], [1, '#560710']]));
    }
    line(c, circle(55, 96, 23.5), gold ? '#000' : GOLD, 4.2);
    line(c, rr(43, 162, 24, 44, [12, 12, 0, 0]), gold ? '#000' : GOLD, 2.8);
    line(c, poly([[17, 123], [93, 123]]), gold ? '#000' : GOLD, 3.4);
    windows(c, gold, 'M10');
  }, c => {
    roofSnow(c, [[5, 68], [30, 34], [55, 1], [80, 34], [105, 68]], 7, 423);
    fill(c, rr(12, 119, 86, 6, 3), SNOW);
  });

  // M11 家C（横長の家）
  house(layer, 'M11', '#7a5634', (c, W, H, gold) => {
    const wall = rr(10, 56, 180, 79, 2);
    if (!gold) {
      for (const [x, y] of [[42, 6], [150, 10]]) fill(c, rr(x, y, 16, 34, 1), lin(c, x, 0, x + 16, 0, [[0, '#9a4a36'], [1, '#5b2014']]));
      fill(c, wall, lin(c, 10, 50, 190, 135, [[0, '#8e6840'], [0.5, '#6b4a2b'], [1, '#452c17']]));
      planks(c, wall, W, H, 12, true, 431);
      fill(c, rr(10, 60, 180, 9, 0), 'rgba(30,12,0,.36)');
      rimLight(c, wall);
      const roof = poly([[1, 62], [28, 16], [172, 16], [199, 62]]);
      fill(c, roof, lin(c, 0, 16, 200, 62, [[0, '#c2d9d0'], [1, '#7f9f93']]));
      clipped(c, roof, () => { for (let y = 26, row = 0; y < 66; y += 9, row++) for (let x = (row % 2) * 6; x < 200; x += 12) { const q = new Path2D(); q.arc(x, y - 3, 6, 0.15, PI - 0.15); line(c, q, (x + row) % 3 ? 'rgba(0,30,22,.28)' : 'rgba(255,255,255,.35)', 1.6); } });
      // 破風の小窓
      gable(c, [100, 20], [74, 58], [126, 58], ['#9a4238', '#63201e'], 432);
      fill(c, circle(100, 44, 8), '#ffcf7a');
      line(c, poly([[100, 36], [100, 52]]), '#6b3a10', 1.8); line(c, poly([[92, 44], [108, 44]]), '#6b3a10', 1.8);
      const door = rr(154, 90, 24, 45, [12, 12, 0, 0]);
      fill(c, door, lin(c, 154, 0, 178, 0, [[0, '#35704f'], [1, '#163b29']]));
    }
    line(c, circle(100, 44, 9.4), gold ? '#000' : GOLD, 3);
    line(c, rr(154, 90, 24, 52, [12, 12, 0, 0]), gold ? '#000' : GOLD, 2.8);
    fill(c, circle(172, 115, 2.4), gold ? '#000' : GOLD_L);
    line(c, poly([[10, 62], [190, 62]]), gold ? '#000' : GOLD, 2.6);
    windows(c, gold, 'M11');
  }, c => {
    roofSnow(c, [[1, 60], [14, 38], [28, 15], [76, 14], [124, 15], [172, 15], [186, 38], [199, 60]], 8, 433);
    roofSnow(c, [[73, 57], [100, 19], [127, 57]], 6, 434);
    for (const x of [39, 147]) fill(c, rr(x, 2, 22, 8, 4), SNOW);
  });

  // 軒先の豆電球
  for (const [, K] of Object.entries(HOUSES)) {
    const n = Math.round(K.w * 6);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      glow(layer, { x: K.x + (u - 0.5) * K.w * 0.86, y: K.h * 0.6 - 0.035 * Math.abs(Math.sin(u * PI * 4)), z: zOf(K.lv, 'layer') + 0.05, r: 0.024, color: ['#ffd27a', '#ff9d6a', '#fff0c0'][i % 3], n: 15, phi: -i * 1.3, gain: 2.8 });
    }
  }

  // M13 家の灯り窓9枚。灯りは各家の面のすぐ前に置く
  const m13 = put(layer, new THREE.Group(), { id: 'M13', lv: 5 });
  let n = 0;
  for (const [id, K] of Object.entries(HOUSES)) {
    const z = zOf(K.lv, 'layer', id) - m13.position.z;
    for (const [x, y] of K.win) {
      paneLight(m13, x, y, z + 0.005, WIN_W, WIN_H, 5, n * 2.1);
      m13.add(at(halo(0.66, 0.66, '#ff962c', 0.34), x, y, z + 0.003));
      n++;
    }
  }
}

function snowHill(layer) {
  const prof = [[-6, 0.08], [-5.6, 0.36], [-4.8, 0.5], [-3.9, 0.36], [-3.2, 0.34], [-2.6, 0.18], [-1.9, 0.33], [-1.35, 0.52], [-0.85, 0.33], [-0.3, 0.17], [0.35, 0.32], [0.95, 0.54], [1.45, 0.36], [2.0, 0.19], [2.7, 0.46], [3.3, 0.32], [4.1, 0.33], [5.1, 0.5], [5.7, 0.34], [6, 0.08]];
  const paint = (scale, shade, seed, spill) => c => {
    const pts = prof.map(([x, h]) => [(x + 6) * 100, 55 - h * 100 * scale]);
    const p = new Path2D(smoothPath(pts));
    p.lineTo(1200, 55); p.lineTo(0, 55); p.closePath();
    fill(c, p, lin(c, 0, 0, 0, 55, [[0, '#f6faf5'], [0.45, SNOW], [1, shade]]));
    clipped(c, p, () => {
      const r = rng(seed);
      for (let i = 0; i < 40; i++) {
        const x = r() * 1200, y = 20 + r() * 36;
        line(c, smoothPath([[x, y + 6], [x + 30, y], [x + 70, y + 5]]), 'rgba(120,165,150,.34)', 3.4);
      }
      if (spill) for (const K of Object.values(HOUSES)) for (const [wx] of K.win) {
        const x = (wx + 6) * 100;
        c.save(); c.translate(x, 36); c.scale(1.6, 1);
        fill(c, circle(0, 0, 22), rad(c, 0, 0, 0, 22, [[0, 'rgba(255,186,90,.55)'], [1, 'rgba(255,186,90,0)']]));
        c.restore();
      }
      speck(c, r, 500, 0, 0, 1200, 55, '#ffffff', 0.5, 1.5);
    });
    rim(c, p, 'rgba(255,255,255,.95)', 5, 0, 2);
  };
  const rear = sheet(12, 0.55, paint(1, SNOW_S, 451, true), { thick: 0.05, edge: '#f8fbf8', back: BACK_SNOW });
  const near = sheet(12, 0.55, paint(0.52, '#93b5a9', 452, false), { thick: 0.014, edge: '#ffffff', back: BACK_SNOW });
  put(layer, groupOf(rear, at(near, 0.08, 0, 0.014)), { id: 'M14', y: 0, lv: 6 });
}

function smallFirs(layer) {
  const one = (cx, top, bot, half, colors, seed) => sheet(1.2, 1.9, c => {
    fill(c, rr(cx - 5, bot - 6, 10, 190 - bot + 6, 1), '#5d3720');
    paintFir(c, cx, top, bot, half, 3, colors, seed);
    firSnow(c, cx, top, bot, half, 3, seed + 1);
  }, { thick: 0.035, edge: '#d5efd8', res: 1.7, back: colors[1] });
  const mid = one(60, 2, 172, 40, ['#4aa870', '#2f8a57', '#175a39'], 461);
  const l = at(one(31, 76, 182, 29, ['#6cc48c', '#3a9a63', '#1f6a44'], 463), 0, 0, 0.014);
  const r = at(one(89, 62, 180, 29, ['#77cd94', '#4cae74', '#2a7d52'], 465), 0, 0, 0.018);
  put(layer, groupOf(mid, l, r), { id: 'M15', x: 5.0, y: 0, lv: 4 });
}

/* ================= front: 雪の吹きだまりと社名の札 ================= */
function drift(layer, id, x, w, h, lv, seed, pts) {
  const paint = (scale, dx, shade) => c => {
    const W = w * 100, H = h * 100;
    const p = new Path2D(smoothPath(pts.map(([u, v]) => [u * W + (u > 0 && u < 1 ? dx : 0), H - v * H * scale])));
    p.lineTo(W, H); p.lineTo(0, H); p.closePath();
    fill(c, p, lin(c, 0, H - H * scale, 0, H, [[0, '#f8fbf6'], [0.42, SNOW], [1, shade]]));
    clipped(c, p, () => {
      const r = rng(seed + Math.round(scale * 10));
      for (let i = 0; i < W / 26; i++) {
        const sx = r() * W, sy = H * (0.3 + r() * 0.68);
        line(c, smoothPath([[sx, sy + 7], [sx + 26 + r() * 30, sy], [sx + 70 + r() * 40, sy + 8]]), 'rgba(116,162,148,.36)', 4);
      }
      speck(c, r, W * 0.9, 0, 0, W, H, '#ffffff', 0.5, 1.5);
      speck(c, r, W * 0.35, 0, H * 0.3, W, H * 0.7, 'rgba(120,168,154,.45)', 0.6, 1.4);
      for (let i = 0; i < W / 70; i++) spark(c, r() * W, H * (0.25 + r() * 0.6), 4.5, '#ffffff', 0.18);
    });
    rim(c, p, '#ffffff', 5, 0, 2);
  };
  const rear = sheet(w, h, paint(1, 0, SNOW_S), { thick: 0.07, edge: '#f9fcf9', back: BACK_SNOW });
  const near = sheet(w, h, paint(0.62, 14, '#8fb2a6'), { thick: 0.014, edge: '#ffffff', back: BACK_SNOW });
  put(layer, groupOf(rear, at(near, 0, 0, 0.014)), { id, x, y: 0, lv });
}

function snowman(layer) {
  const ball = (c, x, y, r, seed) => {
    const p = circle(x, y, r);
    fill(c, p, rad(c, x - r * 0.35, y - r * 0.45, r * 0.1, r * 1.55, [[0, '#ffffff'], [0.45, SNOW], [1, '#86aa9e']]));
    speck(c, rng(seed), 40, x - r * 0.7, y - r * 0.7, r * 1.4, r * 1.4, 'rgba(120,165,150,.4)', 0.4, 1);
    rim(c, p, 'rgba(70,115,102,.5)', 3.4, -1, -1.4);
  };
  const body = sheet(0.84, 1.0, c => {
    c.scale(1.4, 1.39);
    for (const s of [-1, 1]) {
      const arm = poly([[30 + s * 16, 44], [30 + s * 27, 33]]);
      line(c, arm, '#5d3720', 3.6);
      line(c, poly([[30 + s * 24, 36], [30 + s * 28, 40]]), '#5d3720', 3);
    }
    ball(c, 30, 50, 21.5, 81);
    for (const y of [43, 52, 61]) { fill(c, circle(30, y, 2.8), '#17120f'); fill(c, circle(29, y - 1, 0.9), '#ffffff'); }
  }, { thick: 0.07, edge: '#f9fcf9', res: 2.6, back: BACK_SNOW });
  const head = sheet(0.84, 1.0, c => {
    c.scale(1.4, 1.39);
    ball(c, 30, 19, 16, 82);
    for (const x of [24, 36]) { fill(c, circle(x, 15, 2.4), '#17120f'); fill(c, circle(x - 0.8, 14.2, 0.8), '#ffffff'); }
    fill(c, poly([[28, 18], [46, 21.5], [29, 23]]), lin(c, 28, 18, 30, 23, [[0, '#ffab5c'], [1, '#d9661a']]));
    for (let i = 0; i < 5; i++) fill(c, circle(23.5 + i * 3.2, 27 + Math.sin((i / 4) * PI) * 2.6, 1.1), '#17120f');
    for (const x of [21, 39]) fill(c, circle(x, 22, 2.8), 'rgba(255,127,106,.45)');
  }, { thick: 0.03, edge: '#f9fcf9', res: 2.6, back: BACK_SNOW });
  put(layer, groupOf(body, at(head, 0, 0, 0.016)), { id: 'F09', x: 6.55, y: 0, lv: 2 });

  // 帽子とマフラー（canvas の下辺が世界の高さ 0.3）
  put(layer, sheet(0.77, 0.7, (c, W, H, gold) => {
    c.scale(1.4, 1.4);
    const scarf = smoothPath([[13, 34], [27.5, 39], [43, 34], [42, 41], [27.5, 46], [13, 41], [13, 34]], true);
    if (gold) { fill(c, rr(17, 8.5, 21, 4, 1), '#000'); fill(c, starPath(36, 10.5, 4.6, 0.45), '#000'); return; }
    fill(c, rr(17, 0, 21, 15, [3, 3, 0, 0]), lin(c, 17, 0, 38, 0, [[0, '#4a423c'], [0.35, '#17120f'], [1, '#050403']]));
    fill(c, rr(17, 8.5, 21, 4, 1), RED);
    fill(c, rr(10, 13.5, 35, 4.6, 2.3), lin(c, 0, 13, 0, 18, [[0, '#4a423c'], [1, '#0c0908']]));
    fill(c, starPath(36, 10.5, 4.6, 0.45), GOLD_L);
    fill(c, scarf, lin(c, 0, 34, 0, 46, [[0, '#ee4650'], [1, '#9c1524']]));
    fill(c, poly([[36, 40], [44, 39], [47, 50], [38, 50]]), lin(c, 36, 0, 47, 0, [[0, RED], [1, '#9c1524']]));
    for (let x = 17; x < 42; x += 6) line(c, poly([[x, 36], [x - 2, 44]]), 'rgba(255,200,190,.45)', 1.3);
    for (const x of [39, 42, 45]) line(c, poly([[x, 46], [x + 0.4, 50]]), '#f5b0a8', 1.2);
  }, { thick: 0.035, foil: true, edge: '#e88a80', res: 2.8, back: '#a3141f' }), { id: 'F10', x: 6.55, y: 0.42, lv: 3 });
}

function giftPile(layer, id, x, k = 1) {
  const box = (x, y, w, h, colors, ribbon, seed, pattern) => sheet(1.1, 0.78, (c, W, H, gold) => {
    const body = rr(x, y + 7, w, h - 7, 2), lid = rr(x - 2, y, w + 4, 10, 2.5), mx = x + w / 2;
    if (!gold) {
      fill(c, body, lin(c, x, y, x + w, y + h, [[0, colors[0]], [0.45, colors[1]], [1, colors[2]]]));
      clipped(c, body, () => {
        const r = rng(seed);
        for (let v = y + 12, row = 0; v < y + h; v += 9, row++) for (let u = x + 4 + (row % 2) * 5; u < x + w; u += 10) {
          if (pattern) spark(c, u, v, 3, 'rgba(255,255,255,.42)', 0.24); else fill(c, circle(u, v, 1.5), 'rgba(255,240,200,.45)');
        }
        speck(c, r, 40, x, y, w, h, 'rgba(0,0,0,.18)', 0.4, 1);
      });
      fill(c, rr(x, y + 10, w, 4, 0), 'rgba(20,0,0,.34)');
      fill(c, lid, lin(c, 0, y, 0, y + 10, [[0, colors[0]], [1, colors[1]]]));
      rim(c, lid, 'rgba(255,255,255,.5)', 2.4, 0.6, 1);
    }
    const col = gold ? '#000' : ribbon;
    fill(c, rr(mx - 3.6, y, 7.2, h, 0), col);
    for (const s of [-1, 1]) {
      const bow = smoothPath([[mx, y + 1], [mx + s * 9, y - 9], [mx + s * 15, y - 5], [mx + s * 8, y + 1], [mx, y + 1]], true);
      line(c, bow, col, 4);
    }
    fill(c, circle(mx, y, 4), col);
  }, { thick: 0.05, foil: ribbon !== '#fbf7ee', edge: '#f2dfb8', res: 2.2, back: colors[1] });
  const a = box(3, 36, 48, 42, ['#4cae74', '#2f8a57', '#14482d'], GOLD_L, 91, false);
  const b = at(box(58, 45, 48, 33, ['#ef4a52', RED, '#7e0f1c'], '#fbf7ee', 92, true), 0, 0, 0.012);
  const d = at(box(30, 13, 40, 32, ['#ffe7a6', GOLD, '#a9741f'], RED, 93, false), 0, 0, 0.022);
  const pile = put(layer, groupOf(a, b, d), { id, x, y: 0, lv: 2 });
  pile.scale.setScalar(k);
  return pile;
}

function lantern(layer, id, x, n) {
  const frame = sheet(0.45, 0.62, (c, W, H, gold) => {
    const col = gold ? '#000' : lin(c, 6, 0, 40, 0, [[0, '#d7ad55'], [0.4, '#8a6a2e'], [1, '#553d13']]);
    const ring = new Path2D(); ring.arc(22.5, 7, 5.4, 0, TAU);
    line(c, ring, gold ? '#000' : GOLD, 2.8);
    const roof = smoothPath([[7, 23], [15, 18], [22.5, 10], [30, 18], [38, 23]]);
    roof.closePath();
    fill(c, roof, col);
    const cage = new Path2D();
    cage.addPath(rr(8, 22, 29, 32, 2));
    cage.addPath(rr(12, 25.5, 21, 25, [10, 10, 2, 2]));
    c.fillStyle = col; c.fill(cage, 'evenodd');
    fill(c, rr(21.4, 25, 2.2, 26, 0), col);
    fill(c, rr(4, 53, 37, 9, 3), col);
    if (!gold) {
      line(c, poly([[7, 23], [38, 23]]), GOLD_L, 2);
      line(c, poly([[5, 54.5], [40, 54.5]]), GOLD_L, 1.8);
      fill(c, circle(22.5, 17.5, 2.4), GOLD_L);
      fill(c, smoothPath([[9, 22], [14, 18], [22.5, 13], [31, 18], [36, 22]], true), 'rgba(238,243,238,.85)');
    }
  }, { thick: 0.05, foil: true, edge: '#f0cd80', res: 3, back: BACK_GOLD });
  const glass = sheet(0.45, 0.62, c => {
    fill(c, rr(10, 23, 25, 30, 3), rad(c, 22.5, 40, 1, 22, [[0, '#ffe9a6'], [0.45, '#e58a2a'], [1, '#7a3306']]));
  }, { thick: 0.008, edge: '#7a4a10', res: 2, back: '#a9741f' });
  const g = groupOf(frame, at(glass, 0, 0, -0.03));
  const flame = glow(g, { y: 0.235, z: -0.022, r: 0.05, color: WARM, n, phi: id === 'F15' ? 1.9 : 0, gain: 2.3 });
  flame.scale.set(0.8, 1.5, 0.3);
  g.add(at(halo(1.6, 1.4, '#ff9526', 0.46), 0, 0.27, 0.04));
  put(layer, g, { id, x, y: 0, lv: 3 });
}

function stageEdge(layer) {
  // 中央（社名の札の前、左右の雪の島の間）は切る。開閉の途中で、花綱が深緑の床を横切る1本の線に見えた
  const GAP = 2.25, inGap = px => Math.abs(px - 730) < GAP * 100;
  const bulbX = Array.from({ length: 24 }, (_, i) => -7 + (14 * i) / 23).filter(x => Math.abs(x) >= GAP);
  // 低い花綱（もみの葉の房を重ね、ゆるく波打たせる）。直線の棚に見せない
  const swag = u => 27 + 4 * Math.sin(u / 97) + 2.6 * Math.sin(u / 41 + 1.3);
  const band = sheet(14.6, 0.34, (c, W, H) => {
    const r = rng(161);
    for (let layer = 0; layer < 3; layer++) {
      for (let u = 12; u < W - 10; u += 13) {
        const x = u + r() * 8, y = swag(x) - layer * 3.4 + r() * 3, a = (r() - 0.5) * 0.9 + (r() < 0.5 ? PI : 0);
        const len = 17 + r() * 9, wid = 7 + r() * 3;   // 乱数は切る所でも引く（残る葉の並びを変えない）
        if (!inGap(x)) hollyLeaf(c, false, x, y, a, len, wid, layer === 2 ? 1 : 0);
      }
    }
    for (let u = 40; u < W - 30; u += 105 + r() * 60) {
      const y = swag(u) - 8;
      const cap = smoothPath([[u - 19, y + 4], [u - 8, y - 4], [u + 5, y - 3], [u + 19, y + 4], [u + 6, y + 3], [u - 7, y + 6], [u - 19, y + 4]], true);
      if (!inGap(u)) fill(c, cap, lin(c, 0, y - 5, 0, y + 7, [[0, '#f6fbfd'], [1, '#b7d3de']]));
    }
    for (const x of bulbX) { const cx = 730 + x * 100; fill(c, circle(cx, 25, 6.4), '#8a6a2e'); fill(c, circle(cx, 25, 3.6), '#fbe7b0'); }
  }, { thick: 0.05, edge: '#9fd2ad', res: 1.6, back: RED_M });
  // 柊の実と葉（札の前は空ける）
  const sprigs = sheet(14.6, 0.34, (c, W, H, gold) => {
    for (const wx of [-6.45, -3.75, -2.45, 2.45, 3.75, 6.45]) {
      const x = 730 + wx * 100;
      hollyLeaf(c, gold, x - 2, 22, PI + 0.12, 27, 19);
      hollyLeaf(c, gold, x + 2, 22, -0.12, 27, 19, 1);
      if (!gold) { berry(c, x - 5, 21, 5.4); berry(c, x + 5, 22, 5.4); berry(c, x, 15, 5.2); }
    }
  }, { thick: 0.016, foil: true, edge: '#cfe8c8', res: 1.4, back: '#2f8a57' });
  // 赤いリボンの結び2つ
  const bows = sheet(14.6, 0.34, (c, W, H, gold) => {
    for (const wx of [-4.55, 4.55]) {
      const x = 730 + wx * 100;
      for (const s of [-1, 1]) {
        const loop = smoothPath([[x, 13], [x + s * 18, 1], [x + s * 34, 4], [x + s * 32, 19], [x + s * 16, 21], [x, 15]], true);
        const tail = poly([[x, 14], [x + s * 22, 33], [x + s * 12, 31], [x + s * 7, 34], [x, 19]]);
        if (!gold) {
          fill(c, tail, '#a3141f');
          fill(c, loop, lin(c, 0, 1, 0, 22, [[0, '#ff6a6e'], [0.5, RED], [1, '#8a0d1a']]));
          fill(c, smoothPath([[x + s * 6, 13], [x + s * 22, 8], [x + s * 26, 13], [x + s * 14, 16]], true), '#7e0f1c');
          rim(c, loop, 'rgba(255,200,180,.65)', 2.4, 0.6, 1);
        } else line(c, smoothPath([[x + s * 7, 18], [x + s * 22, 19], [x + s * 30, 15]]), '#000', 1.8);
      }
      fill(c, rr(x - 6.5, 8, 13, 12, 4), gold ? '#000' : GOLD);
    }
  }, { thick: 0.02, foil: true, edge: '#f2a49c', res: 1.6, back: RED });
  const g = put(layer, groupOf(band, at(sprigs, 0, 0, 0.012), at(bows, 0, 0, 0.022)), { id: 'F16', y: 0, lv: 4 });
  bulbX.forEach((x, i) => glow(g, { x, y: 0.09, z: 0.045, r: 0.052, color: i % 2 ? '#ffdf98' : '#ffb347', n: 15, phi: (-(i % 3) * TAU) / 3, gain: 2.6 }));
}

/* ================= 床の雪の原（重ね紙3枚）と、貼った小物 ================= */
// 床は寝かせた紙だけで作る（高さ 0.042 まで。寝た層の紙に当たらない）。x は世界の x、z は世界の z。
function floorSnow(floor) {
  const Z0 = -1.65, WID = 14.3;
  const place = (mesh, x, y, z, ry = 0) => {
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(-PI / 2, ry, 0);
    mesh.position.set(x, y, z);
    floor.add(mesh);
    return mesh;
  };

  // 絵の座標（u, v）へ
  const U = x => (x + WID / 2) * 100, Vz = z => (z - Z0) * 100;

  // 吹きだまりの島: 大まかな輪郭（世界の x, z。左奥から時計回り）を、丸い切り口の連なりにする
  const scallop = (pts, seed) => {
    const r = rng(seed), p = new Path2D();
    const P = pts.map(([x, z]) => [U(x), Vz(z)]);
    p.moveTo(...P[0]);
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      const n = Math.max(1, Math.round(len / 120)), nx = dy / len, ny = -dx / len;
      for (let k = 0; k < n; k++) {
        // ふくらみは浅く（深い丸の連なりは雲に見える）
        const bulge = (len / n) * (0.14 + 0.12 * r()), m = (k + 0.5) / n;
        p.quadraticCurveTo(a[0] + dx * m + nx * bulge, a[1] + dy * m + ny * bulge, a[0] + (dx * (k + 1)) / n, a[1] + (dy * (k + 1)) / n);
      }
    });
    p.closePath();
    return p;
  };
  // 上の紙の縁が落とす影（重ねた紙の段差が読めるように、下の紙へ印刷する）
  const dropShadow = (c, shapes) => {
    c.save(); c.translate(0, 7);
    for (const p of shapes) for (const [width, a] of [[44, 0.14], [26, 0.22], [12, 0.34]]) line(c, p, `rgba(14,52,42,${a})`, width);
    c.restore();
  };

  // 丸い切り口の雪の紙。shapes は島の形、stars は金の箔の星（どれも世界の x, z）。丸い打ち抜きは月の表面に見えたのでやめた
  const field = (shapes, far, y, [top, mid, low], seed, { more, above, stars = [] } = {}) => {
    const h = far - Z0, W = WID * 100, H = h * 100;
    const m = sheet(WID, h, (c, W_, H_, gold) => {
      const goldStars = col => {
        for (const [x, z, s] of stars) fill(c, starPath(U(x), Vz(z), s * 100, 0.42, 5, x), col || lin(c, U(x), Vz(z) - 14, U(x), Vz(z) + 14, [[0, GOLD_L], [1, '#c4923a']]));
      };
      if (gold) return goldStars('#000');
      const all = new Path2D();
      for (const p of shapes) all.addPath(p);
      fill(c, all, lin(c, 0, 0, 0, H, [[0, low], [0.35, mid], [0.9, top]]));
      clipped(c, all, () => {
        const r = rng(seed);
        // こんもりした丸み: 白い山と、その手前の青い陰
        for (let i = 0; i < 150; i++) {
          const x = r() * W, v = r() * H, s = 22 + r() * 34;
          c.save(); c.translate(x, v); c.scale(1.5, 1);
          fill(c, circle(0, s * 0.2, s), rad(c, 0, s * 0.2, 0, s, [[0, 'rgba(74,126,128,.22)'], [1, 'rgba(74,126,128,0)']]));
          fill(c, circle(0, -s * 0.2, s * 0.8), rad(c, 0, -s * 0.2, 0, s * 0.8, [[0, 'rgba(255,255,255,.62)'], [1, 'rgba(255,255,255,0)']]));
          c.restore();
        }
        for (let i = 0; i < 90; i++) {
          const x = r() * W, v = r() * H;
          line(c, smoothPath([[x, v + 8], [x + 40 + r() * 30, v], [x + 100 + r() * 60, v + 9]]), 'rgba(84,135,120,.28)', 5);
        }
        speck(c, r, 2600, 0, 0, W, H, 'rgba(255,255,255,.9)', 0.5, 1.8);
        speck(c, r, 1600, 0, 0, W, H, 'rgba(86,134,120,.38)', 0.6, 1.8);
        for (let i = 0; i < 110; i++) spark(c, r() * W, r() * H, 3.5 + r() * 5, '#ffffff', 0.18);
        if (above) dropShadow(c, above);
        if (more) more(c);
      });
      for (const p of shapes) rim(c, p, 'rgba(255,255,255,.95)', 9, 0, -3);
      goldStars();
    },{ thick: 0.012, anchor: 'center', foil: stars.length > 0, edge: '#f4faf6', back: BACK_SNOW, res: 1.4 });
    place(m, 0, y, Z0 + h / 2);
  };

  // ヒナの足あと（前の指3本と後ろの爪）と、トナカイのひづめのあと。雪のくぼみとして青緑で描く
  const chickSteps = (pts) => c => {
    for (const [x, z, a] of pts) {
      c.save(); c.translate(U(x), Vz(z)); c.rotate(a);
      for (const [dx, dy, col] of [[2, 3, 'rgba(255,255,255,.95)'], [0, 0, 'rgba(62,108,96,.72)']]) {
        const p = new Path2D();
        for (const [t, len] of [[-0.62, 13], [0, 16], [0.62, 13], [PI, 4]]) { p.moveTo(dx, dy); p.lineTo(dx + Math.cos(t) * len, dy + Math.sin(t) * len); }
        line(c, p, col, 4.2);
      }
      c.restore();
    }
  };
  const hoofSteps = (x0, z0, x1, z1, n) => c => {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u + (i % 2 ? 0.09 : -0.09);
      for (const d of [-5, 5]) {
        const p = new Path2D(); p.ellipse(U(x) + 1.5, Vz(z) + d + 2, 9, 4.6, 0, 0, TAU);
        fill(c, p, 'rgba(255,255,255,.85)');
        const q = new Path2D(); q.ellipse(U(x), Vz(z) + d, 9, 4.6, 0, 0, TAU);
        fill(c, q, 'rgba(52,100,88,.7)');
      }
    }
  };

  // 奥ほど白く、手前の紙ほど青緑へ
  // 全幅の帯にしない: 中央は台紙の深緑を大きく残し、左右の丸い島を大きさ違いで3枚重ねる
  const isleA = [
    scallop([[-6.9, -0.9], [-5.6, -1.3], [-3.7, -1.0], [-2.3, -1.25], [-1.4, -0.85], [-1.9, -0.4], [-3.0, 0.0], [-3.5, 0.45], [-4.6, 0.76], [-5.5, 0.55], [-6.4, 0.76], [-6.9, 0.2]], 621),
    scallop([[1.7, -0.85], [2.6, -1.3], [3.9, -1.0], [5.5, -1.3], [6.9, -0.85], [6.85, 0.2], [6.1, 0.68], [5.0, 0.46], [4.1, 0.68], [3.3, 0.22], [2.9, -0.2], [2.0, -0.4]], 622),
  ];
  const isleB = [
    scallop([[-6.7, -1.05], [-5.3, -1.3], [-3.8, -1.05], [-2.6, -0.95], [-2.9, -0.55], [-3.9, -0.2], [-4.5, 0.25], [-5.7, 0.05], [-6.6, 0.25], [-6.85, -0.4]], 623),
    scallop([[2.8, -0.9], [3.8, -1.2], [5.2, -1.05], [6.55, -1.25], [6.85, -0.55], [6.55, 0.22], [5.4, 0.14], [4.2, 0.26], [3.55, -0.22], [2.75, -0.5]], 624),
  ];
  const isleC = [
    scallop([[-6.4, -1.2], [-5.0, -1.35], [-3.7, -1.15], [-4.0, -0.75], [-4.9, -0.45], [-5.8, -0.55], [-6.6, -0.4], [-6.75, -0.85]], 625),
    scallop([[3.7, -1.1], [4.6, -1.35], [5.9, -1.15], [6.6, -1.0], [6.45, -0.45], [5.5, -0.55], [4.7, -0.35], [3.9, -0.7]], 626),
  ];
  field(isleA, 1.35, 0.014, ['#e4ece4', '#d6e3da', '#c3d6cc'], 611, {
    more: hoofSteps(-6.0, 0.62, -3.5, 0.3, 7), above: isleB,
    stars: [[-4.3, 0.62, 0.13], [-2.75, -0.05, 0.09], [3.75, 0.52, 0.12], [5.9, 0.52, 0.09]],
  });
  field(isleB, 0.75, 0.027, ['#f1f4ed', '#e7efe8', '#d3e2d9'], 612, {
    more: chickSteps(Array.from({ length: 8 }, (_, i) => [6.3 - i * 0.36, 0.06 - i * 0.035 + (i % 2 ? 0.08 : -0.04), PI + (i % 2 ? 0.22 : -0.22)])), above: isleC,
    stars: [[-5.3, -0.2, 0.12], [4.45, -0.02, 0.09]],
  });
  field(isleC, 0.15, 0.04, ['#fdfcf5', '#f6f7f0', '#e4ede6'], 613, {
    stars: [[-5.05, -0.75, 0.11], [5.3, -0.92, 0.12]],
  });

  // 一番下の紙が深緑の台紙へ落とす影（透ける板）
  const cw = WID * 100, ch = (2.6 - Z0) * 100, shadow = mkCanvas(cw, ch), sc = shadow.getContext('2d');
  sc.translate(0, 10);
  for (const p of isleA) for (const [width, a] of [[42, 0.2], [24, 0.3], [12, 0.45]]) line(sc, p, `rgba(0,0,0,${a})`, width);
  const tex = new THREE.CanvasTexture(shadow);
  tex.colorSpace = THREE.SRGBColorSpace;
  const cast = new THREE.Mesh(new THREE.PlaneGeometry(WID, 2.6 - Z0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  cast.name = 'strip';
  place(cast, 0, 0.0015, Z0 + (2.6 - Z0) / 2);

  // 雪の結晶の切り紙（白）と、金の星
  const flakePiece = (size, seed, x, z) => {
    const s = size * 100, c0 = s / 2;
    const m = sheet(size, size, c => {
      const p = new Path2D();
      for (let i = 0; i < 6; i++) {
        const a = (PI * i) / 3, ca = Math.cos(a), sa = Math.sin(a), R = s * 0.47;
        p.moveTo(c0, c0); p.lineTo(c0 + ca * R, c0 + sa * R);
        for (const [at_, len] of [[0.45, 0.3], [0.72, 0.2]]) for (const d of [-1, 1]) {
          p.moveTo(c0 + ca * R * at_, c0 + sa * R * at_);
          p.lineTo(c0 + ca * R * at_ + Math.cos(a + d * 0.9) * R * len, c0 + sa * R * at_ + Math.sin(a + d * 0.9) * R * len);
        }
      }
      line(c, p, '#d5e6dd', s * 0.085);
      line(c, p, '#fbfdf9', s * 0.05);
      fill(c, circle(c0, c0, s * 0.1), '#ffffff');
      fill(c, circle(c0, c0, s * 0.045), '#a9c4ba');
    }, { thick: 0.016, anchor: 'center', edge: '#e2efe7', back: BACK_SNOW, res: 2 });
    place(m, x, 0.022, z, seed);
  };
  const starPiece = (size, x, z, a) => {
    const s = size * 100;
    const m = sheet(size, size, (c, W, H, gold) => {
      const p = starPath(s / 2, s * 0.53, s * 0.49, 0.46);
      fill(c, p, gold ? '#000' : lin(c, 0, 0, s, s, [[0, '#fbe7b0'], [1, '#c4923a']]));
      if (!gold) facetStar(c, s / 2, s * 0.53, s * 0.4);
    }, { thick: 0.022, anchor: 'center', foil: true, edge: GOLD_D, back: BACK_GOLD, res: 2 });
    place(m, x, 0.03, z, a);
  };
  for (const [size, a, x, z] of [[0.62, 0.3, -5.6, 2.2], [0.4, 0.9, -3.5, 1.5], [0.66, 0.2, 4.55, 2.1], [0.36, 0.8, 6.4, 1.6]]) flakePiece(size, a, x, z);
  for (const [size, x, z, a] of [[0.34, -6.5, 1.5, 0.3], [0.26, -2.45, 1.7, -0.4], [0.28, 3.2, 1.5, -0.2], [0.36, 5.8, 2.7, 0.4]]) starPiece(size, x, z, a);

  // 柊の小枝と実（左右の手前）
  const sprig = (x, z, a, flip) => {
    const m = sheet(1.3, 0.8, (c, W, H, gold) => {
      for (const [dx, dy, ang, len, tone] of [[65, 40, PI + 0.22, 58, 0], [65, 40, -0.24, 60, 1], [65, 40, PI - 0.55, 40, 1], [65, 40, 0.62, 38, 0]]) hollyLeaf(c, gold, dx, dy, ang, len, len * 0.42, tone);
      if (!gold) for (const [bx, by] of [[58, 38], [72, 36], [66, 49]]) berry(c, bx, by, 8.5);
    }, { thick: 0.024, anchor: 'center', foil: true, edge: '#cfe8d4', back: '#2f8a57', res: 2 });
    m.scale.x = flip;
    place(m, x, 0.032, z, a);
  };
  sprig(-5.4, 1.5, 0.25, 1);
  sprig(5.6, 1.45, -0.3, 1);
}

/* ================= 床に落ちる接地の影と、灯りの照り返し ================= */
function floorMarks(floor) {
  const list = [];
  const lay = (mesh, x, z, order = 0) => {
    mesh.rotation.x = -PI / 2;
    mesh.position.set(x, 0.042 + order * 0.0012, z);
    floor.add(mesh);
    list.push({ m: mesh.material, base: mesh.material.opacity, mesh });
  };
  // 帯は上の辺（奥）が濃く、手前へ消える
  lay(strip(14.8, 0.62, 0.72), 0, -1.0 + 0.3);
  lay(strip(12.4, 0.5, 0.55), 0, -2.4 + 0.25);
  lay(strip(11.6, 0.42, 0.5), 0, -3.1 + 0.21);
  for (const [x, z, w, h, o] of [
    [-4.6, -2.25, 3.0, 0.8, 0.6], [-2.6, -2.25, 1.8, 0.6, 0.55], [-0.3, -2.22, 1.9, 0.6, 0.55], [2.0, -2.25, 1.5, 0.6, 0.55], [3.9, -2.2, 2.3, 0.6, 0.55], [5.0, -2.2, 1.5, 0.6, 0.5],
    [-5.9, -0.82, 1.0, 0.5, 0.7], [5.9, -0.82, 1.5, 0.5, 0.7], [-3.2, -0.8, 0.8, 0.4, 0.55], [3.2, -0.8, 0.8, 0.4, 0.55],
  ]) lay(blob(w, h, o), x, z, 1);
  for (const [x, z, w, h, o] of [[-3.2, -0.5, 2.0, 1.3, 0.3], [3.2, -0.5, 2.0, 1.3, 0.3], [0, -0.72, 6.0, 0.7, 0.1]]) lay(halo(w, h, '#ff9a30', o), x, z, 2);
  return p => {
    const k = smooth(0.55, 1, p);
    for (const q of list) { q.m.opacity = q.base * k; q.mesh.visible = k > 0.001; }
  };
}

/* ================= 外形の飾り（版1.3）: 頂の星、左右に引き出す紙のもみ、空の電球の綱 ================= */
const TWINKLE_T = 6, TWINKLE_LEN = 0.9;   // 頂の星のきらめき：周期と長さ（秒）
function outline(popup) {
  // 左右のもみは、表紙の板の中に差し込んだ紙。開くと外へ引き出される（閉じている時は板の中で見えない）
  const flaps = [-1, 1].map(side => {
    const colors = side < 0 ? ['#4aa870', '#2f8a57', '#175a39'] : ['#3d9a94', '#247a74', '#14505a'];
    const flap = sheet(2.0, 6.8, (c, W, H, gold) => {
      const beads = Array.from({ length: 13 }, (_, i) => [100 + Math.sin(i * 2.4) * (16 + i * 4), 150 + i * 36, i % 3]);
      if (gold) {
        fill(c, starPath(100, 40, 34, 0.46), '#000');
        for (const [x, y, k] of beads) if (k === 0) fill(c, circle(x, y, 8), '#000');
        return;
      }
      fill(c, rr(92, 620, 16, 58, 2), '#5d3720');
      for (const [top, bot, half, seed] of [[52, 250, 56, 701], [170, 390, 74, 703], [300, 522, 88, 705], [428, 652, 98, 707]]) {
        paintFir(c, 100, top, bot, half, 3, colors, seed);
        firSnow(c, 100, top, bot, half, 3, seed + 1);
      }
      facetStar(c, 100, 40, 34);
      for (const [x, y, k] of beads) {
        const [hi, mid] = [['#fff0bd', GOLD], ['#ff8d88', RED], ['#ffffff', '#dfe8e2']][k];
        fill(c, circle(x, y, 8), rad(c, x - 3, y - 3, 1, 11, [[0, hi], [1, mid]]));
      }
    }, { thick: 0.04, foil: true, edge: '#c4e6c8', back: colors[2] });
    const g = new THREE.Group();
    g.add(flap);
    const bulbs = Array.from({ length: 9 }, (_, i) => glow(g, { x: Math.sin(i * 1.9) * (0.2 + i * 0.05), y: 5.3 - i * 0.52, z: 0.05, r: 0.038, color: '#ffdf8a', n: 10, phi: -i * 0.9, gain: 3 }));
    g.position.set(side * 6.3, 0.15, -0.035);
    popup.backWall.add(g);
    return { g, side, bulbs };
  });

  // 頂の大きな星と柊。表紙が立ってから手前から起き上がる
  const crown = new THREE.Group();
  crown.add(sheet(1.9, 1.2, (c, W, H, gold) => {
    for (const s of [-1, 1]) {
      hollyLeaf(c, gold, 95 + s * 14, 92, s > 0 ? -0.18 : PI + 0.18, 76, 40, s > 0 ? 1 : 0);
      const tail = poly([[95, 90], [95 + s * 46, 118], [95 + s * 28, 114], [95 + s * 18, 120], [95 - s * 4, 98]]);
      if (!gold) fill(c, tail, lin(c, 0, 90, 0, 120, [[0, RED], [1, '#8a0d1a']]));
    }
    const p = starPath(95, 60, 58, 0.48);
    fill(c, p, gold ? '#000' : GOLD);
    if (!gold) {
      facetStar(c, 95, 60, 50, 0.48);
      for (const x of [84, 106]) berry(c, x, 102, 8);
      berry(c, 95, 96, 9);
    }
  }, { thick: 0.07, foil: true, edge: GOLD_D, res: 2, back: BACK_GOLD }));
  crown.add(at(halo(2.6, 2.4, '#ffc44a', 0.26), 0, 0.62, 0.05));
  // 約 6 秒に 1 回のきらめき：中心の丸い光と、十字・斜めの光の筋
  const flare = new THREE.Group();
  const glints = [[2.1, 2.1, 0, 0.9], [6.4, 0.3, 0, 1], [0.3, 4.2, 0, 1], [2.8, 0.18, PI / 4, 1], [2.8, 0.18, -PI / 4, 1]].map(([w, h, a, peak]) => {
    const m = halo(w, h, '#fff6d0', 0);
    m.rotation.z = a;
    flare.add(m);
    return { m, peak };
  });
  crown.add(at(flare, 0, 0.6, 0.14));
  crown.position.set(0, 7.64, 0.05);
  crown.scale.set(0.82, 0.82, 1);
  popup.backWall.add(crown);

  // 空を渡る電球の綱（題字の下をゆるく二つに垂らす）
  const cordY = x => 6.14 - 0.42 * Math.abs(Math.sin(PI * (x + 7.1) / 7.1));
  const cord = sheet(14.2, 0.6, c => {
    const p = new Path2D();
    for (let i = 0; i <= 200; i++) {
      const x = -7.1 + 14.2 * i / 200;
      p[i ? 'lineTo' : 'moveTo']((x + 7.1) * 100, (6.2 - cordY(x)) * 100 + 4);
    }
    line(c, p, '#c99a3c', 3);
    for (let i = 1; i < 30; i++) {
      const x = -7.1 + 14.2 * i / 30;
      fill(c, rr((x + 7.1) * 100 - 4, (6.2 - cordY(x)) * 100 + 4, 8, 8, 2), '#8a6a2e');
    }
  }, { thick: 0.012, edge: '#8a6a2e', res: 1.3, back: BACK_GOLD });
  cord.position.set(0, 5.6, 0.1);
  popup.backWall.add(cord);
  for (let i = 1; i < 30; i++) {
    const x = -7.1 + 14.2 * i / 30;
    glow(popup.backWall, { x, y: cordY(x) - 0.1, z: 0.12, r: 0.05, color: ['#ffdf98', '#ffb05c', '#fff3c8'][i % 3], n: 10, phi: -i * 0.7, gain: 2.6 });
  }

  const twinkle = t => {
    const u = (t % TWINKLE_T) / TWINKLE_LEN, v = u < 1 ? Math.sin(PI * u) : 0;   // 0 → 1 → 0
    flare.visible = v > 0.001;
    flare.scale.setScalar(0.35 + 0.65 * v);
    flare.rotation.z = -0.35 + 0.7 * Math.min(1, u);
    for (const { m, peak } of glints) m.material.opacity = peak * v;
  };
  const place = p => {
    const out = smooth(0.62, 0.9, p);
    for (const { g, side, bulbs } of flaps) {
      g.position.x = side * (6.3 + 1.6 * out);
      // もみが板の中にある間は、豆電球も出さない（壁の端に灯りだけが浮かないように）
      for (const b of bulbs) b.visible = 6.3 + 1.6 * out + side * b.position.x > 7.4;
    }
    // 星は看板の後ろに隠れていて、表紙が立ってから上へ滑り出る
    crown.visible = p > 0.5;
    crown.position.y = 6.5 + 1.14 * smooth(0.6, 0.9, p);
  };
  return { place, twinkle };
}

/* ================= 組み立て ================= */
export function buildScenery(popup) {
  const { back, mid, front } = popup.layers;

  buildWall(popup.backWall);

  const moonFly = buildBack(back);
  // 題字の看板の一式は奥の壁（表紙の内側）に貼る。そりが上る空を空ける（版1.3）
  const onWall = (y, z) => { const g = new THREE.Group(); g.position.set(0, y, z); popup.backWall.add(g); return g; };
  sign(onWall(0.21, 0.14));
  const corners = onWall(0.43, 0.2);
  holly(corners, 'B11', -6.5, 6.75, 1.1, 0.75, 5, -1, 0.05);
  holly(corners, 'B12', 6.5, 6.75, 1.1, 0.75, 5, 1, 0.05);
  const hang = onWall(-0.1, 0.1);
  hangingStar(hang, 'B13', -6.55);
  hangingStar(hang, 'B14', 6.55);
  const { left, right } = sleeves(back);

  bigTree(mid);
  village(mid);
  snowHill(mid);
  smallFirs(mid);

  drift(front, 'F01', -4.3, 5.4, 0.45, 0, 501, [[0, 0.4], [0.1, 0.99], [0.27, 0.78], [0.45, 0.84], [0.63, 0.52], [0.82, 0.4], [1, 0.08]]);
  drift(front, 'F02', 4.3, 5.4, 0.45, 0, 511, [[0, 0.08], [0.2, 0.36], [0.37, 0.62], [0.55, 0.52], [0.72, 0.82], [0.88, 0.99], [1, 0.5]]);
  drift(front, 'F03', 0, 4.6, 0.3, 1, 521, [[0, 0.1], [0.18, 0.78], [0.34, 0.62], [0.52, 0.96], [0.72, 0.64], [0.85, 0.82], [1, 0.1]]);
  snowman(front);
  giftPile(front, 'F13', 5.2);
  const gifts = giftPile(front, 'F17', -4.2, 1.8);   // ドラム台の左の足元（右のサンタ側の山と対）
  lantern(front, 'F14', -3.2, 10);
  lantern(front, 'F15', 3.2, 15);
  stageEdge(front);

  floorSnow(popup.floor);
  const marks = floorMarks(popup.floor);
  const extras = outline(popup);

  return {
    gifts,
    set(s) {
      left.rotation.y = s.sleeve;
      right.rotation.y = -s.sleeve;
      marks(s.p);
      extras.place(s.p);
    },
    update: t => { extras.twinkle(t); moonFly(t); },
  };
}
