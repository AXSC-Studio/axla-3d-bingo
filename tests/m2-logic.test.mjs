// Run: node tests/m2-logic.test.mjs
// m2 受け入れテスト（先に書く。実装前は RED）。DOM・three 非依存の純ロジック 4 モジュール。
// 契約：
//  js/order.js    export randomBelow(n, grv?) -> 0..n-1（棄却法。limit=floor(2^32/n)*n 以上は捨てて引き直す。grv は crypto.getRandomValues 互換、既定は globalThis.crypto）
//                 export shuffle75(grv?) -> 1..75 の順列（Fisher-Yates、i=74..1、j=randomBelow(i+1)）。Math.random は使わない。
//  js/save.js     export KEY='crush-bingo-paper-v1'; load(storage)->{order,n}|null（壊れ・不正・例外は null）; save(storage,order,n); clear(storage)
//                 保存形式 JSON {"v":1,"order":[75 個の順列],"n":出た個数 0..75}。save/clear は storage が例外を投げても投げ返さない。
//  js/game.js     export createGame({storage, grv}) -> { order(配列のコピー), drawn(order.slice(0,n)), busy, done, draw(), finish(), reset(), remaining(), history(k=10) }
//                 draw(): 抽選できれば出た数字を返し busy=true にして即保存。busy か done なら null（何も変えない）。finish(): busy=false。
//                 生成時に storage を読み、有効なら復元（busy=false）。無効なら新しい順番で新規開始。done = drawn.length===75。
//                 reset(): 新しい順番・drawn=[]・busy=false にして保存。remaining(): 未出の数字（昇順）。history(k): 直近 k 個、古い→新しい。
//                 down(t): 押し始め（既に active なら無視＝キーリピートで始点が動かない）。update(t): 進み具合 (t-t0)/ms を 0..1 で返す。1 以上で onFire を 1 回だけ呼び、
//                 その呼び出しは 1 を返し、以後 active=false・update は 0。up(): 中止（active=false）。
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const imp = async p => { try { return await import(p); } catch (e) { return { __err: String(e.message || e).split('\n')[0] }; } };
const [order, save, game] = await Promise.all(['../js/order.js', '../js/save.js', '../js/game.js'].map(imp));
const need = (m, name) => { if (m.__err) { check(name + ' が読める', false, m.__err); return false; } return true; };
const memStore = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; };
const isPerm = a => Array.isArray(a) && a.length === 75 && [...a].sort((x, y) => x - y).every((v, i) => v === i + 1);
const KEY = 'crush-bingo-paper-v1';
const ID = Array.from({ length: 75 }, (_, i) => i + 1);

// ---- order.js ----
if (need(order, 'js/order.js')) {
  const { randomBelow, shuffle75 } = order;
  const fake = seq => { let i = 0; const f = a => { a[0] = seq[i++]; return a; }; f.calls = () => i; return f; };
  check('1 shuffle75 は 1..75 の順列（20 回）', Array.from({ length: 20 }, () => shuffle75()).every(isPerm));
  check('2 順番は毎回変わる（2 回の結果が一致しない）', shuffle75().join() !== shuffle75().join());
  const lim = Math.floor(2 ** 32 / 75) * 75;
  const g1 = fake([4294967295, lim, 74]);
  check('3 棄却法：limit 以上（0xFFFFFFFF と limit ちょうど）は捨てて引き直す（呼び出し 3 回、結果 74）', randomBelow(75, g1) === 74 && g1.calls() === 3, 'calls=' + g1.calls());
  const g2 = fake([lim - 1]);
  check('4 limit−1 は採用（呼び出し 1 回、結果 (limit−1)%75）', randomBelow(75, g2) === (lim - 1) % 75 && g2.calls() === 1);
  // 偏りなし：先頭の数字 75000 回、χ² (74 自由度) < 112（p≈0.005）
  const cnt = new Array(76).fill(0); for (let i = 0; i < 75000; i++) cnt[shuffle75()[0]]++;
  const chi = cnt.slice(1).reduce((s, c) => s + (c - 1000) ** 2 / 1000, 0);
  check('5 一様性：先頭の数字 75000 回の χ² < 112', chi < 112, 'chi2=' + chi.toFixed(1));
  const cnt2 = new Array(76).fill(0); for (let i = 0; i < 30000; i++) cnt2[shuffle75()[74]]++;
  check('6 一様性：末尾の数字 30000 回の各数字が 400±100（偏りなし）', cnt2.slice(1).every(c => c > 300 && c < 500));
  const { readFileSync } = await import('node:fs');
  check('7 order.js に Math.random を使わない', !/Math\.random/.test(readFileSync(new URL('../js/order.js', import.meta.url), 'utf8')));
}

// ---- save.js ----
if (need(save, 'js/save.js')) {
  check('8 KEY は crush-bingo-paper-v1', save.KEY === KEY);
  const st = memStore(); save.save(st, ID, 5);
  check('9 save→load で往復（order と n）', JSON.stringify(save.load(st)) === JSON.stringify({ order: ID, n: 5 }) && JSON.parse(st._m[KEY]).v === 1);
  const rev = [...ID].reverse(), dup = [...ID]; dup[1] = 1; const short = ID.slice(0, 74);
  const bad = ['{bad', 'null', '[]', '"x"', '{}', JSON.stringify({ v: 1, order: dup, n: 3 }), JSON.stringify({ v: 1, order: short, n: 3 }), JSON.stringify({ v: 1, order: ID, n: 76 }),
    JSON.stringify({ v: 1, order: ID, n: -1 }), JSON.stringify({ v: 1, order: ID, n: 1.5 }), JSON.stringify({ v: 1, order: ID.map(String), n: 2 }), JSON.stringify({ v: 2, order: ID, n: 2 })];
  check('10 壊れた保存 12 種はすべて load が null（例外なし）', bad.every(b => { try { return save.load(memStore({ [KEY]: b })) === null; } catch { return false; } }));
  check('11 逆順の有効な順番 n=75 は有効', save.load(memStore({ [KEY]: JSON.stringify({ v: 1, order: rev, n: 75 }) }))?.n === 75);
  const boom = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  let ok = true; try { save.save(boom, ID, 1); save.clear(boom); ok = save.load(boom) === null; } catch { ok = false; }
  check('12 storage が例外を投げても save/clear/load は投げない（load は null）', ok);
}

// ---- game.js ----
if (need(game, 'js/game.js')) {
  const mk = (st = memStore()) => game.createGame({ storage: st });
  let st = memStore(), g = mk(st);
  check('13 新規：drawn=[]、busy=false、done=false、order は順列、remaining は 75 個', g.drawn.length === 0 && !g.busy && !g.done && isPerm(g.order) && g.remaining().length === 75);
  const first = g.draw();
  check('14 draw は order[0] を返し busy=true、drawn=[order[0]]', first === g.order[0] && g.busy && g.drawn.join() === String(first));
  check('15 busy 中の draw 10 連打は null で何も変えない（drawn は 1 個のまま）', Array.from({ length: 10 }, () => g.draw()).every(v => v === null) && g.drawn.length === 1);
  check('16 draw 直後に保存済み（JSON の n=1、order 一致）', JSON.parse(st._m[KEY]).n === 1 && JSON.parse(st._m[KEY]).order.join() === g.order.join());
  g.finish();
  check('17 finish で busy=false、次の draw は order[1]', !g.busy && g.draw() === g.order[1]);
  g.finish();
  check('18 続きから：同じ storage で作り直すと order・drawn が復元され busy=false', (() => { const h = mk(st); return h.order.join() === g.order.join() && h.drawn.join() === g.drawn.join() && !h.busy && h.remaining().length === 73 && !h.remaining().includes(h.drawn[0]); })());
  // 75 回
  const seen = new Set(g.drawn); let cur;
  while (!g.done) { cur = g.draw(); g.finish(); if (cur === null || seen.has(cur)) break; seen.add(cur); }
  check('19 75 回で止まる：75 個すべて異なる、done=true、76 回目の draw は null、drawn は 75 のまま', g.done && g.drawn.length === 75 && isPerm(g.drawn) && g.draw() === null && g.drawn.length === 75 && g.remaining().length === 0);
  check('20 done の状態も保存・復元（n=75、復元後も done、draw は null）', (() => { const h = mk(st); return h.done && h.draw() === null; })());
  // 壊れた保存
  const g3 = mk(memStore({ [KEY]: '{bad' }));
  check('21 壊れた保存は無視して新規開始（drawn=[]、順列）', g3.drawn.length === 0 && isPerm(g3.order));
  // reset
  const oldOrder = g.order.join(); g.reset();
  check('22 reset：drawn=[]、busy=false、done=false、新しい順列（元と違う）、保存も n=0', g.drawn.length === 0 && !g.busy && !g.done && isPerm(g.order) && g.order.join() !== oldOrder && JSON.parse(st._m[KEY]).n === 0);
  // history
  const hg = mk(memStore({ [KEY]: JSON.stringify({ v: 1, order: ID, n: 12 }) }));
  check('23 history(10)：12 個出ているとき 3..12 の 10 個（古い→新しい）', hg.history(10).join() === '3,4,5,6,7,8,9,10,11,12' && hg.history().length === 10);
  check('24 history：3 個なら 3 個', mk(memStore({ [KEY]: JSON.stringify({ v: 1, order: ID, n: 3 }) })).history(10).join() === '1,2,3');
  const dr = game.createGame({ storage: memStore(), grv: (a) => { a[0] = 0; return a; } });
  check('25 grv を差し替えられる（createGame に渡した乱数で順番を作る）：順列が得られる', isPerm(dr.order));
}

console.log(failed ? `\nFAILED ${failed}` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
