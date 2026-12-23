// Run: node tests/m7a-static.test.mjs
// m7a 受け入れテスト（先に書く。実装前は RED）。ファイルと純関数だけで決まる基準（ブラウザ不要）。
//  - QR は常時表示（Q キー・大きい表示・URL 文字を消す）、スポンサー表示、月の差し替え
//  - 画質：quality.js の WARMUP_FRAMES・upSs（静止時に ss を上げ戻す）
//  - 台（スタンド）：履歴と右の大きな円盤が同じ部品（js/ の stand を含む名前のファイル）を使う
//  - 使わなくなった物を残さない／OPERATION.md を直す
import { readFileSync, readdirSync } from 'node:fs';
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

// ---- 2. QR 常時表示（Q キー・大きい表示の部品・URL の文字を消す）----
check('A2a ui.js に KeyQ がない（Q キーの処理を消した）', !/KeyQ/.test(js['ui.js']));
check('A2b ui.js・main.js に qr.isOpen / qr.toggle / flow.qr / qr.close の残りがない（Q 用の配線を消した）', !/\bqr\.(isOpen|toggle|open|close)\b|flow\.qr/.test(js['ui.js'] + js['main.js']));
check('A2c qrview.js に open / close / toggle / isOpen / URL の文字ラベル（.url・textContent = CARD_URL）がない', !/\b(open|close|toggle|isOpen)\s*[(:]/.test(js['qrview.js']) && !/className\s*=\s*['"]url['"]|textContent\s*=\s*CARD_URL/.test(js['qrview.js']));
check('A2d style.css に #qr の中央寄せ（translate(-50%,-50%)・74cqh）と .url の規則が残っていない', !/#qr[^{]*\{[^}]*(translate\(\s*-50%|74cqh)/.test(css) && !/#qr\s+\.url/.test(css));
check('A2e URL は js/ にちょうど 1 回（qrview.js）。画面に出す文字としては使わない（textContent / innerText / fillText に CARD_URL を渡さない）', (all.match(/https:\/\/axsc-studio\.github\.io\/axla-3d-bingo\/card\.html/g) || []).length === 1 && !/(textContent|innerText|innerHTML|fillText)[^;\n]*CARD_URL/.test(all));
check('A2f 抽選中・全体表が開いている間も QR は消えない：ui.js の start() に qr の条件がない', !/qr/.test((js['ui.js'].match(/function start\(\)[\s\S]*?\n  \}/) || [''])[0]));

// ---- 3. スポンサー ----
{
  const rule = (css.match(/#sponsor[^{]*\{[^}]*\}/g) || []).join(' ');
  check('A3a スポンサーの要素 id="sponsor"（または .id = \'sponsor\'）が js か index.html にある', /id\s*=\s*['"]?sponsor|\.id\s*=\s*['"]sponsor/.test(all + html));
  check('A3b 文字は「Sponsor」「DONUTS」「KOTA」（js か index.html に、この 3 つの語がある）', ['Sponsor', 'DONUTS', 'KOTA'].every(w => (all + html).includes(w)));
  // A3c（金縁の緑パネル・Playfair 900）は m7a2 で廃止。普通のフォントの基準は m7a2-static.test.mjs の B1
  check('A3d 寸法は画面の高さ基準（cqh か cqw。固定 px だけにしない）', /cq[hw]/.test(rule));
  check('A3e 「B-I-N-G-O」「他社商標」の文字が js・index.html にない', !/B-I-N-G-O|Sim[C]ity/i.test(all + html));
}

// ---- 4. 月 ----
{
  const i = js['art-scenery.js'].indexOf('function moon('), j = js['art-scenery.js'].indexOf('\n}\n', i);
  const fn = i >= 0 ? js['art-scenery.js'].slice(i, j) : '';
  const hexes = (fn.match(/#[0-9a-fA-F]{6}\b/g) || []).map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));
  const near = hexes.filter(([r, g, b]) => Math.hypot(r - 243, g - 226, b - 160) <= 28);
  check('A4a moon() がある', i >= 0 && fn.length > 50);
  check('A4b クレーターを描かない：crater・speck・TAU・rng を moon() が使わない', !/crater|speck\(|\brng\b|TAU/.test(fn));
  check('A4c 淡い黄色（#f3e2a0 から色の距離 28 以内）の色が moon() にある。青白い月色（#f6fbf8・#dbeae6・#a9c6cb 等）が残っていない', near.length >= 1 && !/#f6fbf8|#dbeae6|#a9c6cb|#a9c4c8|#d5e6e3/i.test(fn), 'near=' + near.length);
  check('A4d moon() は短い（クレーター廃止で 20 行以内）', fn.split('\n').length <= 20, fn.split('\n').length + ' 行');
}

// ---- 5. 画質：quality.js ----
{
  let Q; try { Q = await import('../js/quality.js'); } catch (e) { Q = {}; }
  check('A5a quality.js が WARMUP_FRAMES（≥ 30）・upQuality を export', typeof Q.WARMUP_FRAMES === 'number' && Q.WARMUP_FRAMES >= 30 && typeof Q.upQuality === 'function');
  if (typeof Q.upQuality === 'function') {
    const u = (ss, fps, level = 0) => Q.upQuality({ ss, level }, fps, 2);
    check('A5b upQuality：余裕（≥ 55 fps）なら ss を 0.1 上げる（1→1.1、1.95→2）、fit（2）が上限', u(1, 60).ss === 1.1 && u(1.95, 60).ss === 2 && u(2, 60).ss === 2);
    check('A5c upQuality：余裕がなければ（< 55 fps）上げない（45 fps・30 fps とも 1 のまま）。nextQuality は重いとき（20 fps）まず効果を軽くする', u(1, 45).ss === 1 && u(1, 30).ss === 1 && Q.nextQuality({ ss: 1, level: 0 }, 20, 2).level === 1 && Q.nextQuality({ ss: 1, level: 0 }, 20, 2).ss === 1);
    check('A5d 上げ下げが往復しない：54.9 fps では上げない（上げる閾値 55 > 下げる閾値 30）', u(1.1, 54.9).ss === 1.1);
  }
  check('A5e main.js が WARMUP_FRAMES と upQuality を使う（ss の測定はウォームアップの後。静止時に上げ戻す）', /WARMUP_FRAMES/.test(js['main.js']) && /\bupQuality\b/.test(js['main.js']));
  check('A5f stage.js：後処理に AA がある（multisampling が 4 以上、または SMAA を使う）', /multisampling:\s*Math\.min\(\s*([4-9]|1\d)/.test(js['stage.js']) || /SMAA/.test(js['stage.js']));
}

// ---- 8. 台（スタンド）----
{
  const standFiles = jsFiles.filter(f => /stand/i.test(f) && f !== 'stage.js');
  check('A8a 台の部品のファイルが js/ にある（名前に stand を含む。例 js/stand.js）', standFiles.length >= 1, standFiles.join());
  const mod = standFiles[0];
  check('A8b history.js が台の部品を import する（m7a2：右の大きなコインは台を使わず手で持つので、topdisc.js に stand の語がない）', !!mod && /import[^;]*from\s+'\.\/stand[^']*'/.test(js['history.js']) && !/stand/i.test(js['topdisc.js']));
  const s = mod ? js[mod] : '';
  check('A8c 台は金の縁（#e7bc5a #f3cf7a #f1c869 #d19a3a）と、緑（#14452f #1f6a45 #0c2a1b #1d5a3b）か赤（#8e1b24 #b0242f #6d1420 #a01e28）の厚紙の色', /#e7bc5a|#f3cf7a|#f1c869|#d19a3a/i.test(s) && /#14452f|#1f6a45|#0c2a1b|#1d5a3b|#8e1b24|#b0242f|#6d1420|#a01e28/i.test(s));
  check('A8d 影：台が影を受け（receiveShadow）、円盤が影を落とす（castShadow）', /receiveShadow\s*=\s*true/.test(s + js['history.js']) && /castShadow\s*=\s*true/.test(s + js['history.js'] + js['drum.js']));
  check('A8e 台の名前：履歴の台は name history-stand。topdisc-stand は無い（m7a2）', /history-stand/.test(js['history.js'] + s) && !/topdisc-stand/.test(all));
  check('A8f 溝（スロット）の数は履歴の MAX（10）と同じ定数から決まる（history.js に MAX、台に slots）', /\bMAX\b/.test(js['history.js']) && /slots?/i.test(s));
}

// ---- 9. 後始末・OPERATION.md ----
{
  const op = rd('OPERATION.md'), lines = op.split('\n').filter(l => l.trim()).length;
  check('A9a OPERATION.md は 21 行以内（空行を除く。m7b で C・B を足した）', lines <= 21, lines + ' 行');
  check('A9b OPERATION.md から Q キーの説明を消し、「QR は常に左上」「余白」を書く', !/Q：|Q キー|Qキー/.test(op) && /QR/.test(op) && /左上/.test(op) && /余白/.test(op));
  check('A9c OPERATION.md に履歴の台（数字立て）の説明がある', /台|数字立て/.test(op));
  const unused = [];
  for (const f of jsFiles) for (const m of js[f].matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)) {
    if (!jsFiles.some(g => g !== f && new RegExp('\\b' + m[1] + '\\b').test(js[g]))) unused.push(f + ':' + m[1]);
  }
  const OLD = new Set(['main.js:showError', 'order.js:randomBelow', 'paper.js:fiberMap', 'paper.js:foilMaterial', 'save.js:KEY', 'shade.js:showFrom', 'sound.js:risePlan', 'sound.js:landPlan', 'bgm.js:DUCK_RATIO', 'bgm.js:LOOKAHEAD', 'bgm.js:TICK_MS', 'bgm.js:TUNES', 'bgm.js:loopSeconds', 'bgm.js:notesIn', 'sound.js:fanfarePlan']);   // 最後の 7 個は m7b のテストが読む契約（テスト専用の窓口）   // m7a の前からある（m7a では触らない）
  const fresh = unused.filter(x => !OLD.has(x));
  check('A9d 使わない物を残さない：js/ の export は、どれも別のファイルで使われている（m7a 前からの 8 個は除く）', fresh.length === 0, fresh.join(' '));
}
console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
