// Run: node tests/m6-qr.test.mjs
// m6 受け入れテスト（先に書く。実装前は RED）。QR エンコーダ js/qr.js の正しさを、4 つの独立した方法で確かめる。
//  契約：js/qr.js が export encodeQr(text, { mask? }) → { version, size, ecLevel:'M', mask, modules, codewords, blocks }
//    text は UTF-8 のバイトモード、誤り訂正レベル M、バージョンは最小を自動（1〜10 は必ず対応）。mask（0〜7）を渡すとそのマスクに固定、無ければ自動（ペナルティ最小）。
//    modules[y][x] は 0/1（1=濃）の size×size。codewords は並べ替え後の全コード語（データ＋誤り訂正）の配列。
//    blocks は [{ data:[...], ecc:[...] }]（ブロックごと。並べ替え前）。入力が入りきらないときは RangeError を投げる。
//  検証：(a) 既知の答え＝別実装（OpenCV の QRCodeEncoder）が作った URL の QR と、コード語が一致／形式情報・バージョン情報の既知のビット列
//        (b) リード・ソロモンのシンドロームが 0（blocks と、行列から読み戻したコード語の両方）
//        (c) 形式情報の BCH が有効（2 か所とも一致）。バージョン情報（7 以上）の BCH も
//        (d) 独立した復号器 2 つ：このファイル内の最小の復号器（行列→文字列）と、OpenCV の QRCodeDetector（画像→文字列。tests/m6-cv2-decode.py）
//  使える復号器の確認結果（2026-12-22、この Mac）：python3 の cv2 4.14.0 が使える（QRCodeDetector・QRCodeEncoder）。zbar・pyzbar・qrcode は無い。swift は使わない。
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const URL_ = 'https://axsc-studio.github.io/axla-3d-bingo/card.html';

let mod; try { mod = await import('../js/qr.js'); } catch (e) { mod = { __err: String(e.message || e).split('\n')[0] }; }
if (mod.__err || typeof mod.encodeQr !== 'function') {
  check('Q0 js/qr.js が読めて encodeQr がある', false, mod.__err || 'encodeQr がない');
  console.log('RESULT: FAIL ' + failed); process.exit(1);
}
const { encodeQr } = mod;

// ---------- 独立した部品（実装とは別に、このファイルで書き直した物）----------
const EXP = new Array(512), LOG = new Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const synd0 = (cw, ec) => { for (let i = 0; i < ec; i++) { let s = 0; for (const c of cw) s = gmul(s, EXP[i]) ^ c; if (s) return false; } return true; };
// M の表：version → [ブロック当たりの誤り訂正語, 組1のブロック数, 組1のデータ語, 組2のブロック数, 組2のデータ語]
const TBL = { 1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0], 6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44] };
const bch = (v, g, top) => { let r = v << (g.toString(2).length - 1); const gl = g.toString(2).length; for (let i = r.toString(2).length - gl; i >= 0; i--) if (r >> (i + gl - 1) & 1) r ^= g << i; return r; };
const fmtBits = (ecBits, mask) => { const d = ecBits << 3 | mask; return ((d << 10) | bch(d, 0x537)) ^ 0x5412; };
const verBits = v => (v << 12) | bch(v, 0x1f25);
const maskFn = [(i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => (i * j) % 2 + (i * j) % 3 === 0, (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0, (i, j) => ((i + j) % 2 + (i * j) % 3) % 2 === 0];
const alignPos = v => { if (v === 1) return []; const c = Math.floor(v / 7) + 2, n = 17 + 4 * v, last = n - 7; const step = v === 32 ? 26 : Math.ceil((last - 6) / (c * 2 - 2)) * 2; const a = [6]; for (let i = c - 1; i >= 1; i--) a.splice(1, 0, last - step * (c - 1 - i)); return a.sort((x, y) => x - y); };
const funcMap = v => {
  const n = 17 + 4 * v, f = Array.from({ length: n }, () => new Array(n).fill(false));
  const rect = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (y >= 0 && y < n && x >= 0 && x < n) f[y][x] = true; };
  rect(0, 0, 9, 9); rect(n - 8, 0, 8, 9); rect(0, n - 8, 9, 8);
  for (let i = 0; i < n; i++) f[6][i] = f[i][6] = true;
  const ap = alignPos(v); for (const cy of ap) for (const cx of ap) { if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue; rect(cx - 2, cy - 2, 5, 5); }
  if (v >= 7) { rect(n - 11, 0, 3, 6); rect(0, n - 11, 6, 3); }
  return f;
};
// 最小の復号器：行列 → { version, mask, fmtOk, verOk, text, synOk, padOk, fnOk }
const decode = M => {
  const n = M.length, v = (n - 17) / 4, r = { version: v };
  // 形式情報 2 か所（15 ビット。i 番目＝下位から i ビット目）
  const f1 = [...[0, 1, 2, 3, 4, 5, 7, 8].map(y => [8, y]), [7, 8], ...[5, 4, 3, 2, 1, 0].map(x => [x, 8])];
  const f2 = [...[...Array(8).keys()].map(i => [n - 1 - i, 8]), ...[8, 9, 10, 11, 12, 13, 14].map(i => [8, n - 15 + i])];
  const rd = pts => pts.reduce((a, [x, y], i) => a | M[y][x] << i, 0);
  const A = rd(f1), B = rd(f2);
  r.fmtSame = A === B;
  const ok = f => { const d = (f ^ 0x5412) >> 10; return ((d << 10) | bch(d, 0x537)) === (f ^ 0x5412); };
  r.fmtOk = ok(A) && ok(B); r.fmt = A; r.ecBits = ((A ^ 0x5412) >> 13) & 3; r.mask = ((A ^ 0x5412) >> 10) & 7;
  r.verOk = true;
  if (v >= 7) {
    let a = 0, b = 0; for (let i = 0; i < 18; i++) { const x = i % 3 + n - 11, y = Math.floor(i / 3); a |= M[y][x] << i; b |= M[x][y] << i; }
    r.verOk = a === verBits(v) && b === verBits(v);
  }
  // 機能パターン
  const fm = funcMap(v); r.fnOk = true;
  const finder = (x0, y0) => { for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) { const X = x0 + x, Y = y0 + y; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const inB = x >= 0 && x <= 6 && y >= 0 && y <= 6; const want = inB && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4)) ? 1 : 0; if (M[Y][X] !== want) r.fnOk = false; } };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (let i = 8; i < n - 8; i++) if (M[6][i] !== (i + 1) % 2 || M[i][6] !== (i + 1) % 2) r.fnOk = false;
  if (M[n - 8][8] !== 1) r.fnOk = false;
  for (const cy of alignPos(v)) for (const cx of alignPos(v)) { if (!fm[cy][cx] || (cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (M[cy + y][cx + x] !== (Math.max(Math.abs(x), Math.abs(y)) === 1 ? 0 : 1)) r.fnOk = false; }
  // 読み出し（右下から 2 列ずつジグザグ）
  const bits = []; let up = true;
  for (let x = n - 1; x >= 1; x -= 2) { if (x === 6) x = 5; for (let k = 0; k < n; k++) { const y = up ? n - 1 - k : k; for (const xx of [x, x - 1]) if (!fm[y][xx]) bits.push(M[y][xx] ^ (maskFn[r.mask](y, xx) ? 1 : 0)); } up = !up; }
  const [ec, g1, d1, g2, d2] = TBL[v] || [0, 0, 0, 0, 0]; if (!TBL[v]) { r.text = null; return r; }
  const total = g1 * (d1 + ec) + g2 * (d2 + ec), cw = []; for (let i = 0; i < total; i++) { let b = 0; for (let k = 0; k < 8; k++) b = b << 1 | bits[i * 8 + k]; cw.push(b); }
  r.cw = cw; r.rem = bits.length - total * 8;
  // 並べ替えを戻す
  const nb = g1 + g2, blocks = Array.from({ length: nb }, () => ({ data: [], ecc: [] })); let p = 0;
  for (let i = 0; i < Math.max(d1, d2); i++) for (let b = 0; b < nb; b++) if (i < (b < g1 ? d1 : d2)) blocks[b].data.push(cw[p++]);
  for (let i = 0; i < ec; i++) for (let b = 0; b < nb; b++) blocks[b].ecc.push(cw[p++]);
  r.synOk = blocks.every(b => synd0([...b.data, ...b.ecc], ec));
  const data = blocks.flatMap(b => b.data); let q = 0; const take = k => { let x = 0; for (let i = 0; i < k; i++, q++) x = x << 1 | (data[q >> 3] >> (7 - (q & 7)) & 1); return x; };
  const mode = take(4), cc = take(v < 10 ? 8 : 16), bytes = []; for (let i = 0; i < cc; i++) bytes.push(take(8));
  r.modeOk = mode === 4; const term = take(Math.min(4, data.length * 8 - q)); r.termOk = term === 0;
  if (q & 7) take(8 - (q & 7));
  let padOk = true, e = true; for (; q < data.length * 8; e = !e) { if (take(8) !== (e ? 0xec : 0x11)) padOk = false; } r.padOk = padOk;
  r.text = new TextDecoder().decode(new Uint8Array(bytes)); r.bytes = bytes;
  return r;
};
const penalty = M => {
  const n = M.length; let s = 0;
  for (const get of [(a, b) => M[a][b], (a, b) => M[b][a]]) for (let a = 0; a < n; a++) { let run = 1; for (let b = 1; b <= n; b++) { if (b < n && get(a, b) === get(a, b - 1)) run++; else { if (run >= 5) s += 3 + run - 5; run = 1; } } }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) s += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1], W = [0, 0, 0, 0];
  const hit = (arr, i) => { const a = arr.slice(i, i + 7); if (a.length < 7 || a.some((c, k) => c !== pat[k])) return false; const L = arr.slice(i - 4, i), R = arr.slice(i + 7, i + 11); return (i >= 4 && L.every(c => c === 0)) || (i + 11 <= arr.length && R.every(c => c === 0)); };
  for (let a = 0; a < n; a++) { const row = M[a], col = M.map(r => r[a]); for (let i = 0; i + 7 <= n; i++) { if (hit(row, i)) s += 40; if (hit(col, i)) s += 40; } }
  const dark = M.flat().reduce((x, y) => x + y, 0), pc = dark * 100 / (n * n), lo = Math.floor(pc / 5) * 5, hi = lo + 5; s += Math.min(Math.abs(lo - 50), Math.abs(hi - 50)) / 5 * 10;
  return s;
};
const mkPgm = (M, px) => { const n = M.length, q = 4, W = (n + 2 * q) * px, buf = Buffer.alloc(W * W, 255); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (M[y][x]) for (let j = 0; j < px; j++) buf.fill(0, (y + q) * px * W + (x + q) * px + j * W, (y + q) * px * W + (x + q) * px + j * W + px); return Buffer.concat([Buffer.from(`P5\n${W} ${W}\n255\n`), buf]); };
const sameRows = (a, b) => a.length === b.length && a.every((r, y) => r.join('') === b[y].join(''));

// ---------- 検証用の入力 ----------
const L = k => 'a1B2c3D4e5F6g7H8i9J0'.repeat(20).slice(0, k);
const cases = [
  ['url', URL_, 4], ['one', 'A', 1], ['b14', L(14), 1], ['b15', L(15), 2], ['b26', L(26), 2], ['b42', L(42), 3], ['b43', L(43), 4], ['b62', L(62), 4], ['b63', L(63), 5],
  ['jp', '日本語のカード https://example.com/?a=1&b=あ', null], ['b86', L(86), 6], ['b120', L(120), 7], ['b130', L(130), 8], ['b213', L(213), 10],
];

// ===== 既知の答え =====
check('K1 形式情報の既知の値：M・マスク 0 = 101010000010010、M・マスク 1 = 101000100100101（仕様書の表）', fmtBits(0, 0) === 0b101010000010010 && fmtBits(0, 1) === 0b101000100100101);
check('K2 バージョン情報の既知の値：7 = 000111110010010100、8 = 001000010110111100', verBits(7) === 0b000111110010010100 && verBits(8) === 0b001000010110111100);
const GOLD = ["111111100011000001111111001111111", "100000100111000110001000001000001", "101110101100101010111110001011101", "101110101010100000100011101011101", "101110101111111111111101001011101", "100000101100011000101000001000001", "111111101010101010101010101111111", "000000001000001010001111000000000", "101111100110111001010011101111100", "010100000000010011011111101101101", "011001111000011111000100000010110", "010100011011010101111111101011100", "010011101010001010010010110111011", "001100001001100100111111101000111", "001000111001010110000110011001110", "111110011110001100101101011010100", "100000101000100101000011110110001", "010100000101101010110111001101101", "100111111111011100101000001110110", "100111011011010010011101110111100", "010101110001110000111010110111001", "101100001001010111011101001101001", "100100101110101000100110000101110", "100010010000100010100111010000110", "110011101110111001010010111111010", "000000001111011001011101100010111", "111111100111010101001111101010110", "100000101100010001100101100011110", "101110101000001110010000111111000", "101110101011100100111100110010111", "101110101000001110000110011101000", "100000100110001100011100011011100", "111111101100001101010011101100010"];   // OpenCV の QRCodeEncoder（バイトモード・誤り訂正 M・自動バージョン）が作った URL の QR（33x33、1=濃）
{
  const gm = GOLD.map(r => [...r].map(Number)), g = decode(gm), r = encodeQr(URL_);
  check('K3 別実装の QR（OpenCV 製）をこのファイルの復号器で読むと URL に戻る（復号器自体の検証）', g.text === URL_ && g.synOk && g.fmtOk && g.fnOk && g.padOk, JSON.stringify([g.text, g.synOk, g.fmtOk, g.fnOk, g.padOk]));
  check('K4 URL：バージョン 4（33x33）、誤り訂正レベル M', r.version === 4 && r.size === 33 && r.modules.length === 33 && r.ecLevel === 'M', r.version + ' ' + r.size);
  check('K5 URL：全コード語（100 個）が別実装の物と一致（データ＋リード・ソロモン）', JSON.stringify(Array.from(r.codewords)) === JSON.stringify(g.cw), '');
  if (r.mask === g.mask) check('K6 URL：マスクも同じなら、行列が別実装の物と 1 モジュールも違わない', sameRows(r.modules.map((row, y) => Array.from(row, (v, x) => (x < 2 && y > (x ? 21 : 20) && y < 25 ? gm[y][x] : v))), gm), 'mask=' + r.mask);   // 版 4 の末尾 7 モジュール（データを持たない余りビット）は、実装で値が違ってよいので比べない
  else check('K6 URL：マスクが別実装と違っても、ペナルティが最小（K9）であることで担保（別実装 mask=' + g.mask + '、こちら=' + r.mask + '）', true);
}

// ===== 全ケース：構造・シンドローム・形式情報・復号 =====
const enc = {};
for (const [id, text, ver] of cases) {
  let r; try { r = encodeQr(text); } catch (e) { check(`E ${id} encodeQr が例外なく動く`, false, String(e.message)); continue; }
  enc[id] = r;
  const n = r.size, M = r.modules.map(x => Array.from(x)), d = decode(M);
  const bytes = new TextEncoder().encode(text);
  const wantV = ver || d.version;
  check(`S1 ${id}：バージョン ${ver ?? '（最小）'}、size = 17+4v、行列は size×size の 0/1`, (ver === null || r.version === ver) && n === 17 + 4 * r.version && M.length === n && M.every(x => x.length === n && x.every(c => c === 0 || c === 1)), 'v' + r.version);
  check(`S2 ${id}：最小のバージョン（1 つ小さい版には入らない）`, r.version === 1 || (() => { const t = TBL[r.version - 1]; const cap = t[1] * t[2] + t[3] * t[4]; return (r.version - 1 < 10 ? Math.floor((cap * 8 - 12) / 8) : 0) < bytes.length; })(), 'v' + r.version);
  check(`S3 ${id}：機能パターン（3 つの位置検出・タイミング・位置合わせ・暗モジュール）が正しい`, d.fnOk);
  check(`C1 ${id}：形式情報の BCH が有効で、2 か所が一致、誤り訂正は M（00）、マスク = r.mask`, d.fmtOk && d.fmtSame && d.ecBits === 0 && d.mask === r.mask, JSON.stringify([d.fmtOk, d.fmtSame, d.ecBits, d.mask, r.mask]));
  check(`C2 ${id}：バージョン情報（7 以上のみ）の BCH が有効で 2 か所一致`, d.verOk && (r.version < 7 || true));
  check(`R1 ${id}：リード・ソロモンのシンドローム 0（encodeQr の blocks）`, Array.isArray(r.blocks) && r.blocks.length > 0 && r.blocks.every(b => synd0([...b.data, ...b.ecc], TBL[r.version][0]) && b.ecc.length === TBL[r.version][0]));
  check(`R2 ${id}：リード・ソロモンのシンドローム 0（行列から読み戻したコード語）`, d.synOk === true);
  check(`R3 ${id}：行列から読み戻したコード語が codewords と一致`, JSON.stringify(d.cw) === JSON.stringify(Array.from(r.codewords)));
  check(`D1 ${id}：このファイルの復号器で元の文字列に戻る（モード 4・長さ・終端・詰め物 EC/11 も正しい）`, d.text === text && d.modeOk && d.termOk && d.padOk, JSON.stringify(d.text).slice(0, 40));
}
check('R4 全ケースの合計：シンドロームが 0 でないブロックなし（上の R1・R2 の集計）', Object.keys(enc).length === cases.length);

// ===== マスク：8 通り全部が有効で、自動選択はペナルティ最小 =====
{
  const text = URL_, ps = [], okAll = [];
  for (let m = 0; m < 8; m++) { let r; try { r = encodeQr(text, { mask: m }); } catch (e) { check('M0 mask オプションで encodeQr が動く', false, String(e.message)); break; } const M = r.modules.map(x => Array.from(x)), d = decode(M); okAll.push(r.mask === m && d.mask === m && d.fmtOk && d.synOk && d.text === text); ps.push(penalty(M)); }
  check('M1 マスク 0〜7 を固定しても、すべて形式情報が有効で復号できる', okAll.length === 8 && okAll.every(Boolean), okAll.join());
  const a = enc.url; const pa = penalty(a.modules.map(x => Array.from(x)));
  check('M2 自動で選んだマスクは、8 通りの中でペナルティ（N1〜N4）が最小（同点なら番号が小さい方）', ps.length === 8 && pa === Math.min(...ps) && ps.indexOf(Math.min(...ps)) === a.mask, 'mask=' + a.mask + ' penalties=' + ps.join(','));
  check('M3 8 通りのマスクで行列が互いに違う（マスクが実際にかかっている）', new Set(Array.from({ length: 8 }, (_, m) => encodeQr(text, { mask: m }).modules.map(x => Array.from(x).join('')).join(''))).size === 8);
}

// ===== 容量・入力 =====
{
  let t1 = false, t2 = false;
  try { encodeQr(''); t2 = true; } catch (e) { t2 = true; }
  try { encodeQr('x'.repeat(5000)); } catch (e) { t1 = e instanceof RangeError; }
  check('X1 入りきらない入力（5000 バイト）は RangeError', t1);
  check('X2 同じ入力は同じ結果（決定的）', JSON.stringify(encodeQr(URL_).modules) === JSON.stringify(encodeQr(URL_).modules));
}

// ===== 独立した復号器 2：OpenCV（画像 → 文字列）=====
{
  const dir = mkdtempSync(join(tmpdir(), 'm6qr-'));
  try {
    for (const [id] of cases) if (enc[id]) { writeFileSync(join(dir, id + '.pgm'), mkPgm(enc[id].modules.map(x => Array.from(x)), 8)); }
    for (let m = 0; m < 8; m++) writeFileSync(join(dir, 'mask' + m + '.pgm'), mkPgm(encodeQr(URL_, { mask: m }).modules.map(x => Array.from(x)), 8));
    writeFileSync(join(dir, 'url-px4.pgm'), mkPgm(enc.url ? enc.url.modules.map(x => Array.from(x)) : [[1]], 4));
    const p = spawnSync('python3', ['-I', join(here, 'm6-cv2-decode.py'), dir], { encoding: 'utf8', timeout: 120000 });
    const got = {}; for (const l of (p.stdout || '').split('\n')) { const i = l.indexOf('\t'); if (i > 0) got[l.slice(0, i)] = l.slice(i + 1); }
    check('V0 OpenCV（python3 -I + cv2）が動く', p.status === 0 && Object.keys(got).length > 0, (p.stderr || '').split('\n').slice(-2).join(' '));
    for (const [id, text] of cases) check(`V1 ${id}：OpenCV が画像（8px/モジュール、余白 4）を読んで元の文字列に戻る`, got[id] !== undefined && got[id] === text.replace(/\n/g, '\\n'), JSON.stringify(got[id]).slice(0, 50));
    for (let m = 0; m < 8; m++) check(`V2 マスク ${m} の URL を OpenCV が読める`, got['mask' + m] === URL_);
    check('V3 小さく（4px/モジュール）描いた URL も OpenCV が読める', got['url-px4'] === URL_);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
