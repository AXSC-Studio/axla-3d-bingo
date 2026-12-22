// Run: node tests/disc-physics.test.mjs
// m1 受け入れテスト：2D 円盤の物理 js/disc-physics.js（DOM・three 非依存）。
// 座標：ドラムの中心が原点、y 上向き、重力は -y。単位は drumRadius = 1 のとき R。
// API 契約：createDiscWorld({drumRadius, discRadius, count, seed}) →
//   { discs:[{id,x,y,vx,vy,angle,out}], drumAngle, step(dt), setDrumSpin(w /*rad/s*/), eject(id)->boolean, outCount }
//   step(dt) は内部で固定刻み 1/120 s に分割（dt が 1/120 の整数倍でなくても端数は持ち越す）。
//   eject(id)：ドラム下部の出口から id の円盤を 1 枚だけ出す。成功開始で true。out 済み・進行中は false。
//   out の円盤は物理から外れ、座標はドラムの外（hypot > drumRadius + discRadius）、y < 0 で止まる。
//   出口は普段は閉じている（円盤は漏れない）。
import { createDiscWorld } from '../js/disc-physics.js';

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
  if (!ok) failed++;
}
const f = (x, d = 4) => Number(x).toPrecision(d);
const R = 1, r = 0.08, DT = 1 / 120;
const mk = (o = {}) => createDiscWorld({ drumRadius: R, discRadius: r, count: 75, seed: 1, ...o });
const inside = w => w.discs.filter(d => !d.out);
function run(w, sec, each) { const n = Math.round(sec / DT); for (let i = 0; i < n; i++) { w.step(DT); if (each) each(w, i); } }
function maxOutside(w) { let m = -1e9; for (const d of inside(w)) m = Math.max(m, Math.hypot(d.x, d.y) + r - R); return m; }
function maxOverlap(w) {
  const a = inside(w); let m = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) m = Math.max(m, 2 * r - Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y));
  return m;
}
const maxSpeed = w => Math.max(...inside(w).map(d => Math.hypot(d.vx, d.vy)));
const meanY = w => inside(w).reduce((s, d) => s + d.y, 0) / inside(w).length;
const finite = w => w.discs.every(d => [d.x, d.y, d.vx, d.vy, d.angle].every(Number.isFinite));

// 1. 構造：75 枚、id は 0..74、全員ドラム内、最初から out なし
{
  const w = mk();
  check('1 構造：75 枚・id 0..74・out なし・drumAngle/outCount がある',
    w.discs.length === 75 && w.discs.every((d, i) => d.id === i && !d.out) && typeof w.drumAngle === 'number' && w.outCount === 0);
  check('1b 初期配置が全員ドラム内（はみ出し ≤ 0）', maxOutside(w) <= 0, 'maxOutside=' + f(maxOutside(w)));
}

// 2. 漏れない：回転あり（0.6 rad/s）10 秒、全ステップではみ出し ≤ 0.02R
{
  const w = mk(); w.setDrumSpin(0.6); let m = -1e9;
  run(w, 10, ww => { m = Math.max(m, maxOutside(ww)); });
  check('2 漏れない：10 秒・回転あり、はみ出し最大 ≤ 0.02R', m <= 0.02 * R, 'max=' + f(m));
  check('2b 全値が有限（NaN なし）', finite(w));
}

// 3. 重なりが小さい：回転中の最大 ≤ 0.25r、静まった後（回転 0、さらに 5 秒）の最大 ≤ 0.1r
{
  const w = mk(); w.setDrumSpin(0.6); let m = 0;
  run(w, 6, (ww, i) => { if (i > 120) m = Math.max(m, maxOverlap(ww)); });
  check('3 重なり：回転中（1 秒後〜6 秒）最大 ≤ 0.25r', m <= 0.25 * r, 'max/r=' + f(m / r));
  w.setDrumSpin(0); run(w, 5);
  check('3b 重なり：静止後 ≤ 0.1r', maxOverlap(w) <= 0.1 * r, 'max/r=' + f(maxOverlap(w) / r));
}

// 4. 決定的：同じ seed で 5 秒後の全座標が完全一致、seed が違えば違う。dt 1/60 でも 2 × 1/120 と一致
{
  const a = mk({ seed: 7 }), b = mk({ seed: 7 }), c = mk({ seed: 8 }), d = mk({ seed: 7 }), e = mk({ seed: 7 });
  for (const w of [a, b, c]) w.setDrumSpin(0.6);
  d.setDrumSpin(0.6); e.setDrumSpin(0.6);
  run(a, 5); run(b, 5); run(c, 5);
  const same = (p, q) => p.discs.every((u, i) => u.x === q.discs[i].x && u.y === q.discs[i].y);
  check('4 決定的：同 seed で完全一致', same(a, b));
  check('4b seed が違えば結果が違う', !same(a, c));
  for (let i = 0; i < 300; i++) { d.step(1 / 60); e.step(DT); e.step(DT); }
  check('4c step(1/60) = step(1/120) を 2 回', same(d, e));
}

// 5. 静まる：回転なし、5 秒で最大速さ < 0.05 R/s
{
  const w = mk(); run(w, 5);
  check('5 静まる：回転なし 5 秒で最大速さ < 0.05R/s', maxSpeed(w) < 0.05 * R, 'v=' + f(maxSpeed(w)));
  check('5b 山が下に積もる：平均 y < -0.3R', meanY(w) < -0.3 * R, 'meanY=' + f(meanY(w)));
}

// 6. 回すと持ち上がって落ちる：回転 0.8 rad/s の 4〜8 秒の平均 y が静止時より ≥ 0.05R 高く、平均速さ > 0.05R/s
{
  const q = mk(); run(q, 8); const base = meanY(q);
  const w = mk(); w.setDrumSpin(0.8); let sy = 0, sv = 0, n = 0;
  run(w, 8, (ww, i) => { if (i >= 480) { sy += meanY(ww); sv += inside(ww).reduce((s, d) => s + Math.hypot(d.vx, d.vy), 0) / 75; n++; } });
  check('6 持ち上げ：回転時の平均 y − 静止時 ≥ 0.05R', sy / n - base >= 0.05 * R, 'diff=' + f(sy / n - base));
  check('6b 動き続ける：平均速さ > 0.05R/s', sv / n > 0.05 * R, 'v=' + f(sv / n));
  check('6c drumAngle が回る（0.8rad/s × 8s ≈ 6.4）', Math.abs(Math.abs(w.drumAngle) - 6.4) < 0.2, 'angle=' + f(w.drumAngle));
}

// 7. 出口から 1 枚だけ：回転あり、id 37 を eject → 8 秒以内に out、外へ出て y<0、他は out にならない
{
  const w = mk(); w.setDrumSpin(0.5); run(w, 3);
  const ok = w.eject(37);
  let t = 0; while (t < 8 && !w.discs[37].out) { w.step(DT); t += DT; }
  const d = w.discs[37];
  check('7 eject が true を返し、8 秒以内に out になる', ok === true && d.out === true, 't=' + f(t));
  check('7b 出た円盤はドラムの外（hypot > R + r）かつ y < 0', Math.hypot(d.x, d.y) > R + r && d.y < 0, 'hyp=' + f(Math.hypot(d.x, d.y)));
  check('7c out は 1 枚だけ（outCount === 1）', w.outCount === 1 && w.discs.filter(x => x.out).length === 1);
  const px = d.x, py = d.y; run(w, 1);
  check('7d out の円盤は物理から外れて動かない', d.x === px && d.y === py);
  let m = -1e9; run(w, 5, ww => { m = Math.max(m, maxOutside(ww)); });
  check('7e 出した後も残り 74 枚がドラム内（はみ出し ≤ 0.02R）', inside(w).length === 74 && m <= 0.02 * R, 'max=' + f(m));
  check('7f out 済みの再 eject は false', w.eject(37) === false);
  check('7g 出口は閉じている：ほかの円盤は out にならない（1 秒追加後も 1 枚）', (run(w, 1), w.outCount === 1));
}

// 8. 2 枚目も出せる（順に 3 枚）
{
  const w = mk(); w.setDrumSpin(0.5); run(w, 3);
  for (const id of [5, 60, 21]) { w.eject(id); let t = 0; while (t < 8 && !w.discs[id].out) { w.step(DT); t += DT; } }
  check('8 順に 3 枚出せる（outCount === 3、残り 72 枚がドラム内）', w.outCount === 3 && inside(w).length === 72 && maxOutside(w) <= 0.02 * R);
}

// 9. 速さ：75 枚で 10 秒分（1200 ステップ）が 1500 ms 未満
{
  const w = mk(); w.setDrumSpin(0.6); const t0 = performance.now(); run(w, 10); const ms = performance.now() - t0;
  check('9 速さ：10 秒分の計算が 1500ms 未満', ms < 1500, ms.toFixed(0) + 'ms');
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
