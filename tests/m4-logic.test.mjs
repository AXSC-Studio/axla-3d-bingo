// Run: node tests/m4-logic.test.mjs
// m4 受け入れテスト（先に書く。実装前は RED）。DOM・three 非依存の純ロジック。
// 契約：
//  js/game.js     追加 undo()：直前の抽選を取り消す。戻り値は取り消した数字（取り消せなければ null）。n を 1 減らして即保存。order は変えない。
//                 busy（演出中）か n=0 なら null で何も変えない。取り消し後の draw() は、取り消した数字をそのまま返す。
//                 追加 setCount(k)：n を k（0..75 の整数）にして即保存（デバッグ用）。busy か範囲外は false で何も変えない。成功は true。order は変えない。
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const imp = async p => { try { return await import(p); } catch (e) { return { __err: String(e.message || e).split('\n')[0] }; } };
const [gameM] = await Promise.all(['../js/game.js'].map(imp));
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; };
const KEY = 'crush-bingo-paper-v1';
const savedN = st => JSON.parse(st._m[KEY]).n;

// ---- game.undo / setCount ----
if (gameM.__err) check('js/game.js が読める', false, gameM.__err);
else {
  const st = memStore(), g = gameM.createGame({ storage: st });
  check('U1 undo / setCount が関数', typeof g.undo === 'function' && typeof g.setCount === 'function');
  if (typeof g.undo === 'function' && typeof g.setCount === 'function') {
    check('U2 n=0 の undo は null で何も変えない', g.undo() === null && g.drawn.length === 0 && savedN(st) === 0);
    const order = g.order, a = g.draw(); g.finish(); const b = g.draw(); g.finish();
    check('U3 2 回抽選 → undo は直前の数字 b を返し、drawn は [a]、保存は n=1', g.undo() === b && g.drawn.join() === String(a) && savedN(st) === 1);
    check('U4 order は変わらない', g.order.join() === order.join());
    check('U5 undo の後の draw は、取り消した数字 b をそのまま返す（順番は変わらない）', (() => { const v = g.draw(); g.finish(); return v === b && g.drawn.join() === a + ',' + b; })());
    const c = g.draw();   // busy にする
    const before = g.drawn.join();
    check('U6 busy（演出中）の undo は null で何も変えない（drawn も保存も同じ）', g.undo() === null && g.drawn.join() === before && savedN(st) === 3 && c === order[2]);
    g.finish();
    check('U7 undo 後に history と remaining が更新される（20 個 → undo で 19 個。history は 10〜19 番目、remaining は 56 個で昇順）', (() => {
      g.setCount(20); g.undo(); const h = g.history(10), rem = g.remaining();
      return h.join() === order.slice(9, 19).join() && rem.length === 56 && rem.every((v, i) => i === 0 || rem[i - 1] < v);
    })());
    check('U8 setCount(30)：drawn は order の先頭 30 個、保存は n=30、order は同じ', (() => { const r = g.setCount(30); return r === true && g.drawn.length === 30 && g.drawn.join() === order.slice(0, 30).join() && savedN(st) === 30 && g.order.join() === order.join(); })());
    check('U9 setCount(75) で done、undo で 74 に戻り done でない、setCount(0) で空', (() => { g.setCount(75); const d = g.done; const u = g.undo(); const nd = !g.done && g.drawn.length === 74; g.setCount(0); return d && u === order[74] && nd && g.drawn.length === 0; })());
    check('U10 setCount の範囲外（-1、76、1.5）は false で何も変えない／busy 中も false', (() => { g.setCount(10); const r = [-1, 76, 1.5].map(k => g.setCount(k)); g.draw(); const rb = g.setCount(20); g.finish(); return r.every(x => x === false) && rb === false && g.drawn.length === 11; })());
    check('U11 undo のあと再読み込み（同じ storage から createGame）で n が保存どおり', (() => { g.setCount(12); g.undo(); const g2 = gameM.createGame({ storage: st }); return g2.drawn.length === 11 && g2.order.join() === order.join(); })());
    check('U12 reset は引き続き働く（新しい順番、drawn=[]、保存 n=0）', (() => { g.reset(); return g.drawn.length === 0 && savedN(st) === 0; })());
  }
}

// ---- quality.js ----（m7a2：initialSs / nextSs は廃止。fitSs / nextQuality / upQuality の検査は m4-static・m7a-static にある）

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
