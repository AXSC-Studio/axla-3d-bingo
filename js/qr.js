// QR コードのエンコーダ（自作・外部ライブラリなし）。バイトモード・誤り訂正レベル M・バージョン 1〜10 を自動。
// encodeQr(text, { mask? }) → { version, size, ecLevel, mask, modules[y][x]（1＝濃）, codewords, blocks }
// mask（0〜7）を渡すとそのマスクに固定。無ければペナルティ最小のマスク。入りきらなければ RangeError。

// バージョン → [ブロック当たりの誤り訂正語, 組1のブロック数, 組1のデータ語, 組2のブロック数, 組2のデータ語]（レベル M）
const TABLE = [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];

// GF(256)（既約多項式 0x11d）
const EXP = new Array(512), LOG = new Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

// リード・ソロモン：data の誤り訂正語（degree 個）
function rsEcc(data, degree) {
  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= mul(gen[j], EXP[i]); }
    gen = next;
  }
  const rem = new Array(degree).fill(0);
  for (const d of data) {
    const f = d ^ rem.shift(); rem.push(0);
    for (let i = 0; i < degree; i++) rem[i] ^= mul(gen[i + 1], f);
  }
  return rem;
}

// BCH：値 v に生成多項式 g で検査ビットを付けた剰余
const bchRem = (v, g) => {
  const gl = g.toString(2).length;
  let r = v << (gl - 1);
  for (let i = r.toString(2).length - gl; i >= 0; i--) if ((r >> (i + gl - 1)) & 1) r ^= g << i;
  return r;
};

const MASKS = [(y, x) => (y + x) % 2 === 0, y => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (y, x) => (y * x) % 2 + (y * x) % 3 === 0,
  (y, x) => ((y * x) % 2 + (y * x) % 3) % 2 === 0, (y, x) => ((y + x) % 2 + (y * x) % 3) % 2 === 0];

const alignPositions = v => {
  if (v === 1) return [];
  const n = 17 + 4 * v, count = Math.floor(v / 7) + 2, step = Math.ceil((n - 13) / (count * 2 - 2)) * 2;
  const a = [6];
  for (let p = n - 7; a.length < count; p -= step) a.splice(1, 0, p);
  return a;
};

// 本体の並べ替え：データ語（バイト列）→ { blocks, codewords }
function buildCodewords(version, data) {
  const [ec, g1, d1, g2, d2] = TABLE[version];
  const blocks = [];
  let p = 0;
  for (let b = 0; b < g1 + g2; b++) {
    const len = b < g1 ? d1 : d2, d = data.slice(p, p + len);
    p += len; blocks.push({ data: d, ecc: rsEcc(d, ec) });
  }
  const codewords = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.data.length) codewords.push(b.data[i]);
  for (let i = 0; i < ec; i++) for (const b of blocks) codewords.push(b.ecc[i]);
  return { blocks, codewords };
}

// 機能パターンだけを描いた行列と、その場所の印
function baseMatrix(version) {
  const n = 17 + 4 * version;
  const m = Array.from({ length: n }, () => new Array(n).fill(0)), fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, v) => { m[y][x] = v ? 1 : 0; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < n && y >= 0 && y < n) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); }
    }
  };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const ap = alignPositions(version);
  for (const cy of ap) for (const cx of ap) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // 形式情報の場所（値は後で入れる）と暗モジュール
  for (let i = 0; i < 9; i++) { fn[8][i] = fn[i][8] = true; }
  for (let i = 0; i < 8; i++) { fn[8][n - 1 - i] = fn[n - 1 - i][8] = true; }
  set(8, n - 8, true);
  if (version >= 7) for (let i = 0; i < 18; i++) { fn[Math.floor(i / 3)][n - 11 + (i % 3)] = fn[n - 11 + (i % 3)][Math.floor(i / 3)] = true; }
  return { m, fn, n };
}

function writeInfo(m, n, version, mask) {
  const d = mask;                                           // 誤り訂正 M は 00
  const fmt = ((d << 10) | bchRem(d, 0x537)) ^ 0x5412;
  const bit = i => (fmt >> i) & 1;
  for (let i = 0; i < 6; i++) m[i][8] = bit(i);
  m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8);
  for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) m[8][n - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) m[n - 15 + i][8] = bit(i);
  m[n - 8][8] = 1;
  if (version >= 7) {
    const v = (version << 12) | bchRem(version, 0x1f25);
    for (let i = 0; i < 18; i++) { const b = (v >> i) & 1, a = n - 11 + (i % 3), c = Math.floor(i / 3); m[c][a] = b; m[a][c] = b; }
  }
}

function penalty(m) {
  const n = m.length;
  let s = 0;
  const pat = [1, 0, 1, 1, 1, 0, 1];
  for (let a = 0; a < n; a++) {
    for (const get of [b => m[a][b], b => m[b][a]]) {
      let run = 1;
      for (let b = 1; b <= n; b++) {
        if (b < n && get(b) === get(b - 1)) run++; else { if (run >= 5) s += 3 + run - 5; run = 1; }
      }
      for (let i = 0; i + 7 <= n; i++) {
        let hit = true;
        for (let k = 0; k < 7 && hit; k++) if (get(i + k) !== pat[k]) hit = false;
        if (!hit) continue;
        const light = (from, to) => { for (let k = from; k < to; k++) if (get(k) !== 0) return false; return true; };
        if ((i >= 4 && light(i - 4, i)) || (i + 11 <= n && light(i + 7, i + 11))) s += 40;
      }
    }
  }
  let dark = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    dark += m[y][x];
    if (y < n - 1 && x < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) s += 3;
  }
  const pc = dark * 100 / (n * n), lo = Math.floor(pc / 5) * 5;
  return s + Math.min(Math.abs(lo - 50), Math.abs(lo + 5 - 50)) / 5 * 10;
}

export function encodeQr(text, { mask } = {}) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let version = 0;
  for (let v = 1; v <= 10 && !version; v++) {
    const t = TABLE[v], cap = t[1] * t[2] + t[3] * t[4];
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap * 8) version = v;
  }
  if (!version) throw new RangeError('QR に入りきりません');
  const t = TABLE[version], capBits = (t[1] * t[2] + t[3] * t[4]) * 8;

  const bits = [];
  const put = (v, len) => { for (let i = len - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(4, 4); put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < capBits / 8; pad ^= 0xec ^ 0x11) data.push(pad);

  const { blocks, codewords } = buildCodewords(version, data);
  const { m: base, fn, n } = baseMatrix(version);

  // データをジグザグに置く（右下から 2 列ずつ、縦のタイミング線の列は飛ばす）
  const body = base.map(r => r.slice());
  let i = 0, up = true;
  const total = codewords.length * 8;
  for (let x = n - 1; x >= 1; x -= 2) {
    if (x === 6) x = 5;
    for (let k = 0; k < n; k++) {
      const y = up ? n - 1 - k : k;
      for (const xx of [x, x - 1]) if (!fn[y][xx]) { body[y][xx] = i < total ? (codewords[i >> 3] >> (7 - (i & 7))) & 1 : 0; i++; }
    }
    up = !up;
  }

  const build = k => {
    const m = body.map(r => r.slice());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && MASKS[k](y, x)) m[y][x] ^= 1;
    writeInfo(m, n, version, k);
    return m;
  };
  let best = mask, modules;
  if (Number.isInteger(mask) && mask >= 0 && mask <= 7) modules = build(mask);
  else {
    let bp = Infinity;
    for (let k = 0; k < 8; k++) { const m = build(k), p = penalty(m); if (p < bp) { bp = p; best = k; modules = m; } }
  }
  return { version, size: n, ecLevel: 'M', mask: best, modules, codewords, blocks };
}
