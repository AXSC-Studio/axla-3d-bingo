// 切り抜きの紙。描いた絵の不透明な所の輪郭をたどり（穴も）、点を間引いて厚みをつける
import { THREE, mkCanvas } from './lib.js';
import { paperMaterial, paintGold, foilMaskTexture, colorTexture } from './paper.js';
import { backMaterial, BACK_TILE } from './backpaper.js';

const PX = 1.8;        // 論理座標1あたりの画素（res=1。世界の長さ1 = 180px）。窓の物理ピクセルが 3800 ほどの Retina でも、紙の絵が荒れないように（旧 1.5）
const MAX = 2048;      // 絵の一辺の上限
// 小さい部品ほど画素を増やす（画面が 2 倍の細かさでも縁と模様が荒れない）。長い辺が BOOST_FROM 画素に満たない絵だけ、(BOOST_FROM / 辺)^BOOST_POW 倍にする。
// 大きい絵は変えない（テクスチャ全体のメモリを増やしすぎないため）
const BOOST_FROM = 800, BOOST_POW = 0.58;
const TOL = 0.5;       // 点の間引きで許すずれ（px）
const MIN_AREA = 8;    // これより小さい輪は捨てる（px²）
const BLEED = 6;       // 縁の外へ色を延ばす幅（px）。縁の黒いにじみを防ぐ

/* ---------- 輪郭（marching squares） ---------- */
// next[辺] = 次の辺。向きは「内側が左」（上向き座標で、外周は反時計回り、穴は時計回り）
let next = new Int32Array(0);

function contours(a, gw, gh) {
  const need = gw * gh * 2;
  if (next.length < need) next = new Int32Array(need).fill(-1);
  const starts = [];
  const link = (from, to) => { next[from] = to; starts.push(from); };
  for (let y = 0; y < gh - 1; y++) {
    const row = y * gw;
    let left = (a[row] >> 7) | ((a[row + gw] >> 7) << 3);
    for (let x = 0; x < gw - 1; x++) {
      const i = row + x, tr = a[i + 1] >> 7, br = a[i + gw + 1] >> 7;
      const c = left | (tr << 1) | (br << 2);
      left = tr | (br << 3);
      if (c === 0 || c === 15) continue;
      const T = i * 2, L = i * 2 + 1, R = i * 2 + 3, B = (i + gw) * 2;
      switch (c) {
        case 1: link(L, T); break;
        case 2: link(T, R); break;
        case 3: link(L, R); break;
        case 4: link(R, B); break;
        case 6: link(T, B); break;
        case 7: link(L, B); break;
        case 8: link(B, L); break;
        case 9: link(B, T); break;
        case 11: link(B, R); break;
        case 12: link(R, L); break;
        case 13: link(R, T); break;
        case 14: link(T, L); break;
        default: { // 対角の2点だけ内側。中央の平均でつながり方を決める
          const mid = a[i] + a[i + 1] + a[i + gw] + a[i + gw + 1] >= 510;
          if (c === 5) { if (mid) { link(R, T); link(L, B); } else { link(L, T); link(R, B); } }
          else if (mid) { link(T, L); link(B, R); } else { link(T, R); link(B, L); }
        }
      }
    }
  }
  const loops = [];
  for (let s = 0; s < starts.length; s++) {
    let e = starts[s];
    if (next[e] < 0) continue;
    const p = [];
    while (next[e] >= 0) {
      const base = e >> 1, x = base % gw, y = (base - x) / gw;
      const v0 = a[base], v1 = a[base + (e & 1 ? gw : 1)];
      const t = (127.5 - v0) / (v1 - v0);   // 画素の中間まで補間してなめらかに
      if (e & 1) p.push(x - 0.5, y - 0.5 + t); else p.push(x - 0.5 + t, y - 0.5);
      const n = next[e]; next[e] = -1; e = n;
    }
    loops.push(p);
  }
  return loops;
}

/* ---------- 点の間引き（Ramer-Douglas-Peucker、閉じた輪） ---------- */
function simplify(p, tol) {
  const n = p.length / 2;
  if (n <= 4) return p;
  let far = 1, best = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2;
    if (d > best) { best = d; far = i; }
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  const stack = [0, far, far, n], t2 = tol * tol;
  while (stack.length) {
    const e = stack.pop(), s = stack.pop();
    if (e - s < 2) continue;
    const ax = p[s * 2], ay = p[s * 2 + 1], bx = p[(e % n) * 2], by = p[(e % n) * 2 + 1];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1e-9;
    let max = t2, at = -1;
    for (let i = s + 1; i < e; i++) {
      const qx = p[i * 2] - ax, qy = p[i * 2 + 1] - ay;
      let t = (qx * dx + qy * dy) / len; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (qx - t * dx) ** 2 + (qy - t * dy) ** 2;
      if (d > max) { max = d; at = i; }
    }
    if (at >= 0) { keep[at] = 1; stack.push(s, at, at, e); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/* ---------- 外周と穴の組み分け ---------- */
function area(pts) {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
  return s / 2;
}
function inside(pts, q) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
function group(loops, minArea) {
  const outers = [], holes = [];
  for (const pts of loops) {
    if (pts.length < 3) continue;
    const s = area(pts);
    if (Math.abs(s) < minArea) continue;
    (s > 0 ? outers : holes).push({ pts, area: Math.abs(s), holes: [] });
  }
  outers.sort((a, b) => a.area - b.area);
  for (const o of outers) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const v of o.pts) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; }
    o.box = [x0, y0, x1, y1];
  }
  for (const h of holes) {
    const q = h.pts[0];
    // 小さい順なので、最初に当たった外周がいちばん内側
    const o = outers.find(o => o.area > h.area && q.x >= o.box[0] && q.x <= o.box[2] && q.y >= o.box[1] && q.y <= o.box[3] && inside(o.pts, q));
    if (o) o.holes.push(h.pts);
  }
  return outers;
}

/* ---------- 押し出し ---------- */
// shapes: [{pts, holes}]（局所座標）。uvOf で表裏の絵の座標を決める。
// 材質番号: 0=表（と裏）、1=側面、backIndex を渡すと裏だけ別にする
function extrude(shapes, thick, uvOf, backIndex) {
  let nCap = 0, nEdge = 0;
  const faces = shapes.map(s => {
    const f = THREE.ShapeUtils.triangulateShape(s.pts, s.holes);
    const all = s.holes.length ? s.pts.concat(...s.holes) : s.pts;
    nCap += all.length;
    nEdge += all.length;
    return { f, all };
  });
  const nv = nCap * 2 + nEdge * 4;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  let v = 0;
  const put = (x, y, z, nx, ny, nz, u, w) => {
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
    uv[v * 2] = u; uv[v * 2 + 1] = w;
    v++;
  };
  const front = [], back = [], side = [];
  for (const { f, all } of faces) {
    const f0 = v;
    for (const p of all) { const t = uvOf(p.x, p.y); put(p.x, p.y, 0, 0, 0, 1, t[0], t[1]); }
    const b0 = v;
    // 裏を別の色紙にする時は、模様の大きさが部品によらないように局所座標から作る
    for (const p of all) { const t = backIndex === undefined ? uvOf(p.x, p.y) : [p.x / BACK_TILE, p.y / BACK_TILE]; put(p.x, p.y, -thick, 0, 0, -1, t[0], t[1]); }
    for (let [a, b, c] of f) {
      const A = all[a], B = all[b], C = all[c];
      if ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0) { const k = b; b = c; c = k; }
      front.push(f0 + a, f0 + b, f0 + c);
      back.push(b0 + a, b0 + c, b0 + b);
    }
  }
  const SMOOTH = 0.8; // この内積より開きが小さい角は丸くつなぐ
  for (const s of shapes) {
    for (const ring of [s.pts, ...s.holes]) {
      const n = ring.length, nm = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
        nm[i * 2] = dy / l; nm[i * 2 + 1] = -dx / l;
      }
      const blend = (i, j) => {
        const x = nm[i * 2], y = nm[i * 2 + 1], ox = nm[j * 2], oy = nm[j * 2 + 1];
        if (x * ox + y * oy < SMOOTH) return [x, y];
        const l = Math.hypot(x + ox, y + oy);
        return [(x + ox) / l, (y + oy) / l];
      };
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const na = blend(i, (i + n - 1) % n), nb = blend(i, (i + 1) % n);
        const k = v;
        put(a.x, a.y, 0, na[0], na[1], 0, 0, 0);
        put(a.x, a.y, -thick, na[0], na[1], 0, 0, 1);
        put(b.x, b.y, -thick, nb[0], nb[1], 0, 1, 1);
        put(b.x, b.y, 0, nb[0], nb[1], 0, 1, 0);
        side.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    }
  }
  const total = front.length + back.length + side.length;
  const index = new (nv > 65535 ? Uint32Array : Uint16Array)(total);
  index.set(front, 0); index.set(back, front.length); index.set(side, front.length + back.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  if (backIndex === undefined) g.addGroup(0, front.length + back.length, 0);
  else { g.addGroup(0, front.length, 0); g.addGroup(front.length, back.length, backIndex); }
  g.addGroup(front.length + back.length, side.length, 1);
  return g;
}

/* ---------- 材質と絵 ---------- */
const edgeMats = new Map();
function edgeMaterial(edge) {
  if (edge?.isMaterial) return edge;
  let m = edgeMats.get(edge);
  if (!m) edgeMats.set(edge, m = paperMaterial({ color: edge, rough: 0.92, grain: 0.3, tone: 0.3 }));
  return m;
}

function paint(w, h, res, draw, foil) {
  const W = w * 100, H = h * 100;
  let k = PX * res;
  const long = Math.max(W, H) * k;
  if (long < BOOST_FROM) k *= (BOOST_FROM / long) ** BOOST_POW;
  k = Math.min(k, MAX / Math.max(W, H));
  const art = mkCanvas(Math.max(8, W * k), Math.max(8, H * k));
  const g = art.getContext('2d', { willReadFrequently: true });
  const run = (ctx, fn) => { ctx.save(); ctx.scale(art.width / W, art.height / H); fn(ctx, W, H); ctx.restore(); };
  run(g, draw);
  let gold = null;
  if (foil) {
    gold = mkCanvas(art.width, art.height);
    const f = gold.getContext('2d');
    f.fillStyle = f.strokeStyle = '#000';
    run(f, foil);
    // draw で描いた形の内側だけ残す
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalAlpha = 1; f.shadowColor = 'transparent'; f.filter = 'none';
    f.globalCompositeOperation = 'destination-in';
    f.drawImage(art, 0, 0);
  }
  return { art, g, gold };
}

// 透明度を読み取り、あわせて絵を全面不透明にする（縁の外へ色を延ばし、残りは縁の色）
function readAlpha(art, g, edge) {
  const cw = art.width, ch = art.height, n = cw * ch;
  const img = g.getImageData(0, 0, cw, ch), d = img.data, px = new Uint32Array(d.buffer);
  const gw = cw + 2, alpha = new Uint8Array(gw * (ch + 2));
  const done = new Uint8Array(n);
  for (let y = 0, i = 0; y < ch; y++) {
    let j = (y + 1) * gw + 1;
    for (let x = 0; x < cw; x++, i++, j++) {
      const a = d[i * 4 + 3];
      alpha[j] = a;
      if (a >= 32) { done[i] = 1; d[i * 4 + 3] = 255; }
    }
  }
  let front = [];
  for (let y = 0, i = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++, i++) {
      if (done[i] && ((x > 0 && !done[i - 1]) || (x < cw - 1 && !done[i + 1]) || (y > 0 && !done[i - cw]) || (y < ch - 1 && !done[i + cw]))) front.push(i);
    }
  }
  for (let step = 0; step < BLEED && front.length; step++) {
    const grown = [];
    const take = (j, i) => { if (!done[j]) { done[j] = 1; px[j] = px[i]; grown.push(j); } };
    for (const i of front) {
      const x = i % cw;
      if (x > 0) take(i - 1, i);
      if (x < cw - 1) take(i + 1, i);
      if (i >= cw) take(i - cw, i);
      if (i < n - cw) take(i + cw, i);
    }
    front = grown;
  }
  const c = new THREE.Color(edge?.isMaterial ? edge.color : edge).getHex(THREE.SRGBColorSpace);
  const fill = (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | (c >> 16)) >>> 0;
  for (let i = 0; i < n; i++) if (!done[i]) px[i] = fill;
  g.putImageData(img, 0, 0);
  return alpha;
}

function anchorShift(w, h, anchor) {
  // 左上を原点にした世界の長さから、局所座標へ移すずれ
  return { ox: w / 2, oy: anchor === 'center' ? h / 2 : anchor === 'top' ? 0 : h };
}

function finish(geometry, mats, info) {
  const mesh = new THREE.Mesh(geometry, mats);
  mesh.castShadow = mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  g.userData = mesh.userData = info;
  return g;
}

/* ---------- 公開関数 ---------- */
/**
 * 描いた形のとおりに切り抜いた紙。
 * draw(ctx, W, H): W=w*100, H=h*100 の論理座標（左上が原点）。透明な所は抜ける。
 * foil(ctx, W, H): 黒で描いた所が金の箔。
 * anchor: 'bottom'（下辺の中央が原点） | 'center' | 'top'。表は z=0、厚みは -z 側。
 * 追加の任意指定: back（裏の色）、rough、foilColor
 */
export function cut({ w, h, thick = 0.035, res = 1, edge = '#f4ead6', anchor = 'bottom', draw, foil, back, rough = 0.88, foilColor }) {
  const { art, g, gold } = paint(w, h, res, draw, foil);
  if (gold) paintGold(art, gold, foilColor);
  const alpha = readAlpha(art, g, edge);
  const cw = art.width, ch = art.height, sx = w / cw, sy = h / ch;
  const { ox, oy } = anchorShift(w, h, anchor);
  const loops = contours(alpha, cw + 2, ch + 2).map(p => {
    const s = simplify(p, TOL), out = [];
    for (let i = 0; i < s.length; i += 2) out.push(new THREE.Vector2(s[i] * sx - ox, oy - s[i + 1] * sy));
    return out;
  });
  const shapes = group(loops, MIN_AREA * sx * sy);
  if (!shapes.length) {
    console.warn('cut: 何も描かれていない', w, h);
    return Object.assign(new THREE.Group(), { userData: { w, h, thick, outers: 0, holes: 0 } });
  }
  const geo = extrude(shapes, thick, (x, y) => [(x + ox) / w, 1 - (oy - y) / h], back === undefined ? undefined : 2);
  const face = paperMaterial({ map: colorTexture(art), foilMask: gold ? foilMaskTexture(gold, rough) : null, rough });
  const mats = [face, edgeMaterial(edge)];
  if (back !== undefined) mats.push(backMaterial());
  if (gold) gold.width = gold.height = 1;
  return finish(geo, mats, {
    w, h, thick,
    outers: shapes.length,
    holes: shapes.reduce((s, o) => s + o.holes.length, 0),
    points: shapes.reduce((s, o) => s + o.pts.length + o.holes.reduce((t, r) => t + r.length, 0), 0),
  });
}

/**
 * 四角い厚紙。face は色の文字列か draw(ctx, W, H) 関数。
 * 追加の任意指定: foil、radius（角の丸み。世界の長さ）、res、back、rough、foilColor
 */
export function board({ w, h, thick = 0.05, face = '#f4ead6', edge = '#f4ead6', anchor = 'bottom', foil, radius = 0, res = 1, back, rough = 0.88, foilColor }) {
  const { ox, oy } = anchorShift(w, h, anchor);
  const x0 = -ox, x1 = w - ox, y1 = oy, y0 = oy - h;
  const pts = [];
  const r = Math.min(radius, w / 2, h / 2);
  if (r > 0) {
    [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]].forEach(([cx, cy, a0]) => {
      for (let i = 0; i <= 8; i++) {
        const a = a0 + (i / 8) * (Math.PI / 2);
        const v = new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        if (!pts.length || pts[pts.length - 1].distanceToSquared(v) > 1e-10) pts.push(v);
      }
    });
  } else pts.push(new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1));

  let mat;
  if (typeof face === 'function' || foil) {
    const draw = typeof face === 'function' ? face : (c, W, H) => { c.fillStyle = face; c.fillRect(0, 0, W, H); };
    const { art, g, gold } = paint(w, h, res, draw, foil);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = edge?.isMaterial ? '#f4ead6' : edge;
    g.fillRect(0, 0, art.width, art.height);
    g.restore();
    if (gold) paintGold(art, gold, foilColor);
    mat = paperMaterial({ map: colorTexture(art), foilMask: gold ? foilMaskTexture(gold, rough) : null, rough });
    if (gold) gold.width = gold.height = 1;
  } else mat = paperMaterial({ color: face, rough });

  const geo = extrude([{ pts, holes: [] }], thick, (x, y) => [(x - x0) / w, (y - y0) / h], back === undefined ? undefined : 2);
  const mats = [mat, edgeMaterial(edge)];
  if (back !== undefined) mats.push(backMaterial());
  return finish(geo, mats, { w, h, thick });
}
