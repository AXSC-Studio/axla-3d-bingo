// Run: node tests/m7a2-static.test.mjs
// m7a2 受け入れテスト（先に書く。実装前は RED）。ファイルと純関数だけで決まる基準（ブラウザ不要）。
//  B1〜B3 スポンサーは普通のフォント＋ロゴ画像（改変なし）／B4 QR 約 75%／B5 コインは台なし・手で持つ／B6 チップの流儀（CHIP）
//  B7 解像度（quality.js の純関数・resize・AA）／B8 紙吹雪（雪）／B9 後始末（tests/tmp・使わない物・OPERATION.md）
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => readFileSync(join(base, p), 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const jsFiles = readdirSync(join(base, 'js')).filter(f => f.endsWith('.js'));
const js = Object.fromEntries(jsFiles.map(f => [f, strip(rd('js/' + f))]));
const all = Object.values(js).join('\n');
const css = rd('style.css'), html = rd('index.html');
const rules = sel => (css.match(new RegExp('[^}]*' + sel + '[^{]*\\{[^}]*\\}', 'g')) || []).join('\n');

// ---- B1 スポンサーの文字は普通のフォント（飾りなし）----
{
  const r = rules('#sponsor');
  check('B1a #sponsor の規則がある。書体は Sarabun・太さ 700（vendor の書体）。Playfair Display は使わない', /#sponsor/.test(r) && /Sarabun/.test(r) && /700/.test(r) && !/Playfair/.test(r));
  check('B1b 飾りがない：#sponsor 系の規則に box-shadow・text-shadow・gradient・border・金/緑の色（#e7bc5a #f3cf7a #f1c869 #d19a3a #14452f #1f6a45 #0c2a1b）がない', !/box-shadow|text-shadow|gradient|border\s*:|#e7bc5a|#f3cf7a|#f1c869|#d19a3a|#14452f|#1f6a45|#0c2a1b/i.test(r), r.slice(0, 60));
  check('B1c 寸法は画面基準（cqh か cqw）。見出し「Sponsor」は控えめ、ロゴは幅指定', /cq[hw]/.test(r) && /#sponsor img\{[^}]*width:/.test(css));
}

// ---- B2 ロゴ画像：置かれていれば改変せずそのまま。無ければ文字 ----
{
  const src = all + '\n' + html;
  check('B2a ロゴは index.html に 2 枚（DONUTS・KOTA）置き、ファイルがある', ['donuts','kota'].every(n => html.includes('src="assets/sponsors/' + n + '.png"') && existsSync(join(base, 'assets', 'sponsors', n + '.png'))));
  const img = rules('#sponsor\\s+img');
  check('B2b ロゴに色変換の CSS フィルタや変形をかけない（白版の画像をそのまま出す）', !/filter|transform/.test(img));
  check('B2c js が canvas で画像を描き直さない（ロゴを ctx.drawImage で再描画・色変換しない）：スポンサー部品に drawImage・getImageData がない', !/drawImage|getImageData/.test((js['sponsor.js'] || '') + (js['main.js'] || '') + (js['qrview.js'] || '')));
  check('B2d assets/sponsors/ に使わないファイルがない', readdirSync(join(base, 'assets', 'sponsors')).filter(f => !f.startsWith('.')).sort().join() === 'donuts.png,kota.png');
}

// ---- B4 QR：いまの約 75%（12.4cqw → 8.8〜9.6cqw）。左上のまま ----
{
  const q = rules('#qr\\s*\\{'), w = +(q.match(/width:\s*([\d.]+)cqw/) || [])[1], l = +(q.match(/left:\s*([\d.]+)cqw/) || [])[1], t = +(q.match(/top:\s*([\d.]+)cqh/) || [])[1];
  check('B4a #qr の幅は 8.8〜9.6cqw（旧 12.4cqw の約 75%）', w >= 8.8 && w <= 9.6, 'width=' + w);
  check('B4b 位置は左上の余白のまま（left ≤ 3cqw・top ≤ 5cqh）', l <= 3 && t <= 5, `left=${l} top=${t}`);
  check('B4c QR の URL は js/ にちょうど 1 回（変えない）', (all.match(/https:\/\/axsc-studio\.github\.io\/axla-3d-bingo\/card\.html/g) || []).length === 1);
}

// ---- B5 コインは台なし・ひよこの外側の手で持つ ----
{
  check('B5a topdisc.js に台（stand・topdisc-stand・standRect・seatHeight・SEAT）が残っていない／main.js に topDiscStand がない', !/stand|seatHeight|\bSEAT\b/i.test(js['topdisc.js']) && !/topDiscStand|topdisc-stand/.test(all));
  check('B5b 履歴の台座（stand.js）は残り、history.js が使う（buildStand・seatHeight）', !!js['stand.js'] && /buildStand/.test(js['history.js']) && /seatHeight/.test(js['history.js']));
  check('B5c 手の部品に userData.pick = \'hand\'（画面の点から拾えるように）。main.js が __bingo.ui.coinHand と __bingo.santa.head を出す', /pick\s*=\s*['"]hand['"]|pick:\s*['"]hand['"]/.test(all) && /coinHand/.test(js['main.js']) && /\bhead\b/.test(js['main.js']));
  check('B5d 手は santa.js の腕の仕組みの上に作る：santa.js が手（コインを持つ側の腕）を持ち、topdisc.js か ui.js がそれにコインを渡す。コインの位置を手の位置から決める（手→コイン）', /pick[^;]*hand/.test(js['santa.js']) && /hand|grip|hold/i.test(js['topdisc.js'] + js['ui.js']));
}

// ---- B6 チップの流儀：縞 8〜12 本・厚み 12〜15%・全部の円盤で共用 ----
{
  const m = all.match(/export\s+const\s+CHIP\s*=\s*\{([^}]*)\}/), body = m ? m[1] : '';
  const stripes = +(body.match(/stripes\s*:\s*(\d+)/) || [])[1], thick = +(body.match(/thick\s*:\s*([\d.]+)/) || [])[1];
  check('B6a CHIP が export されている（1 回だけ）。stripes は 8〜12、thick（直径に対する厚みの比）は 0.12〜0.15', (all.match(/export\s+const\s+CHIP\b/g) || []).length === 1 && stripes >= 8 && stripes <= 12 && thick >= 0.12 && thick <= 0.15, `stripes=${stripes} thick=${thick}`);
  check('B6b 出た大きなコイン（topdisc.js）・ドラム（drum.js）・履歴（history.js）の 3 つとも CHIP を使う（流儀を共用）', ['topdisc.js', 'drum.js', 'history.js'].every(f => /\bCHIP\b/.test(js[f])));
  check('B6c 旧い「金の縁・パステルの紙」の円盤の語（PASTEL 配列）が残っていない（チップの色に置き換わった）', !/\bPASTEL\b/.test(all));
  check('B6d 艶：円盤の面の材質が roughness 0.3〜0.7 か clearcoat を使う（旧 0.82 のままではない）。紙の質感（繊維の絵）は残す', (/roughness:\s*0\.[3-6]\d*/.test(js['drum.js'] + js['topdisc.js']) || /clearcoat/.test(js['drum.js'] + js['topdisc.js'])) && !/roughness:\s*0\.82/.test(js['topdisc.js']) && /rng\(|fiber|繊維/.test(js['drum.js']));
}

// ---- B7 解像度：quality.js の純関数、resize、AA ----
{
  let Q; try { Q = await import('../js/quality.js'); } catch (e) { Q = {}; }
  check('B7a quality.js が fitSs・nextQuality・upQuality を export し、initialSs は export しない（使わなくなった物を残さない）', typeof Q.fitSs === 'function' && typeof Q.nextQuality === 'function' && typeof Q.upQuality === 'function' && !('initialSs' in Q));
  if (typeof Q.fitSs === 'function') {
    const f = (winW, winH, dpr, cap) => Q.fitSs({ winW, winH, dpr, ...(cap ? { cap } : {}) });
    const near = (a, b) => Math.abs(a - b) < 0.002;
    check('B7b fitSs：キャンバスの内部の幅 = 表示される物理ピクセル。窓 1900×1100・dpr 2 → 3800/1920 ≈ 1.979', near(f(1900, 1100, 2), 3800 / 1920));
    check('B7c fitSs：窓が縦に短ければ 16:9 の高さで決まる（1900×900・dpr 2 → 表示幅 1600 → 3200/1920 ≈ 1.667）。1280×720・dpr 1 → 0.667（1 より下も許す。引き伸ばさない）', near(f(1900, 900, 2), 3200 / 1920) && near(f(1280, 720, 1), 1280 / 1920));
    check('B7d fitSs：上限（既定 5120 px = ss 2.667）。4K 窓（3840×2160・dpr 2）でも 5120 を超えない。cap を渡せばそれが上限（4096 → 2.133）', near(f(3840, 2160, 2), 5120 / 1920) && near(f(3840, 2160, 2, 4096), 4096 / 1920));
  }
  if (typeof Q.nextQuality === 'function' && typeof Q.upQuality === 'function') {
    const n = (q, fps, fit = 2) => Q.nextQuality(q, fps, fit), u = (q, fps, fit = 2) => Q.upQuality(q, fps, fit);
    const a = n({ ss: 2, level: 0 }, 20), b = n(a, 20), c = n(b, 20), d = n(c, 12);
    check('B7e 重いとき（< 30 fps）は、まず効果を軽くする：{ss 2, level 0} → level 1 → 2 → 3（ss は 2 のまま）', a.ss === 2 && a.level === 1 && b.ss === 2 && b.level === 2 && c.ss === 2 && c.level === 3, JSON.stringify([a, b, c]));
    check('B7f 効果を軽くしきっても、20 fps 未満の本当に重いときだけ ss を 0.1 下げる（level 3・12 fps → ss 1.9。25 fps なら ss は fit のまま）。下限は min(fit, 1)：fit 2 なら 1、fit 0.667 なら 0.667', d.ss === 1.9 && d.level === 3 && n(c, 25).ss === 2 && n({ ss: 1, level: 3 }, 5).ss === 1 && n({ ss: 0.667, level: 3 }, 5, 0.667).ss === 0.667 && n({ ss: 2, level: 0 }, 45).ss === 2 && n({ ss: 2, level: 0 }, 45).level === 0);
    const e = u({ ss: 1.9, level: 3 }, 60), g = u({ ss: 2, level: 3 }, 60), h2 = u({ ss: 2, level: 0 }, 60);
    check('B7g 余裕（≥ 55 fps）なら、まず解像度を fit まで 0.1 ずつ戻し、そのあと効果を 1 段ずつ戻す（{1.9,3}→{2,3}→{2,2}）。fit を超えない。< 55 fps では動かさない', e.ss === 2 && e.level === 3 && g.ss === 2 && g.level === 2 && h2.ss === 2 && h2.level === 0 && u({ ss: 1.5, level: 2 }, 54.9).ss === 1.5);
  }
  check('B7h WARMUP_FRAMES は 30 以上のまま。main.js の fps 測定はウォームアップの後（WARMUP_FRAMES を使う）。起動直後の ss を fitSs で決める', typeof Q.WARMUP_FRAMES === 'number' && Q.WARMUP_FRAMES >= 30 && /WARMUP_FRAMES/.test(js['main.js']) && /\bfitSs\b/.test(js['main.js']));
  check('B7i 窓の大きさの変更に追従する：main.js に resize の listener があり、stage.setSize（または setSs）を呼ぶ。stage.js は 1920×1080 固定の setSize を CSS 任せにしていない', /addEventListener\(\s*['"]resize['"]/.test(js['main.js']) && /setSize|setSs/.test((js['main.js'].match(/addEventListener\(\s*['"]resize['"][\s\S]{0,400}/) || [''])[0]));
  check('B7j AA：後処理に multisampling が 4 以上、または SMAA（旧 m7a の基準を維持）', /multisampling:\s*Math\.min\(\s*([4-9]|1\d)/.test(js['stage.js']) || /SMAA/.test(js['stage.js']));
  check('B7k 土台の解像度より先に重い効果を軽くする：stage.js が level（0〜3）を受ける setLevel（または setEffects）を持ち、level で影の地図の大きさか PCSS の標本数・bloom・雪の粒のどれかを変える', /setLevel|setEffects/.test(js['stage.js']) && /level/.test(js['stage.js']) && /(mapSize|bloom\.|bloom\b[\s\S]{0,40}(enabled|intensity))/.test(js['stage.js']));
}

// ---- B8 紙吹雪（雪）----
{
  const cnt = +(js['snow.js'].match(/const COUNT\s*=\s*(\d+)/) || [])[1], vy = (js['snow.js'].match(/vy\[i\]\s*=\s*([\d.]+)\s*\+\s*r\(\)\s*\*\s*([\d.]+)/) || []);
  check('B8a 雪（snow.js）の落ちる速さが、離れた席からも動いて見える：最低速度 ≥ 0.9（世界の長さ / 秒。旧 0.28）、粒の数 100〜400', cnt >= 100 && cnt <= 400 && +vy[1] >= 0.9, `count=${cnt} vmin=${vy[1]}`);
}

// ---- B9 後始末・OPERATION.md ----
{
  const op = rd('OPERATION.md'), lines = op.split('\n').filter(l => l.trim()).length;
  check('B9a OPERATION.md は 21 行以内（空行を除く。m7b で C・B を足した）', lines <= 21, lines + ' 行');
  check('B9b OPERATION.md にロゴの置き方（assets/sponsors/・donuts・kota・svg か png か webp）と、コインをひよこの手で持つこと（手）を書く。「台に立って出る」の旧い説明を消す', /assets\/sponsors\//.test(op) && /donuts/i.test(op) || /ロゴ/.test(op) && /手/.test(op) && !/台に立って出る/.test(op));
  check('B9c tests/ に許可外のフォルダ（tests/tmp）が残っていない（m3-static S4 の RED を直す。中身は scratchpad へ）', !existsSync(join(base, 'tests', 'tmp')));
  check('B9d 古い m7a-quality.html は m7a2-quality.html に統合して消す（二重に残さない）', !existsSync(join(base, 'tests', 'm7a-quality.html')) && existsSync(join(base, 'tests', 'm7a2-quality.html')));
  const unused = [];
  for (const f of jsFiles) for (const m of js[f].matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)) {
    if (!jsFiles.some(g => g !== f && new RegExp('\\b' + m[1] + '\\b').test(js[g]))) unused.push(f + ':' + m[1]);
  }
  const OLD = new Set(['main.js:showError', 'order.js:randomBelow', 'paper.js:fiberMap', 'paper.js:foilMaterial', 'save.js:KEY', 'shade.js:showFrom', 'sound.js:risePlan', 'sound.js:landPlan', 'bgm.js:DUCK_RATIO', 'bgm.js:LOOKAHEAD', 'bgm.js:TICK_MS', 'bgm.js:TUNES', 'bgm.js:loopSeconds', 'bgm.js:notesIn', 'sound.js:fanfarePlan']);   // 最後の 7 個は m7b のテストが読む契約（テスト専用の窓口）
  const fresh = unused.filter(x => !OLD.has(x));
  check('B9e 使わない物を残さない：js/ の export は、どれも別のファイルで使われている（m7a 前からの 8 個は除く）', fresh.length === 0, fresh.join(' '));
}
console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
