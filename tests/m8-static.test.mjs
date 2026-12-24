// Run: node tests/m8-static.test.mjs
// m8 受け入れテスト（先に書く。実装前は RED）。ファイルだけで決まる基準（ブラウザ不要）。
//  R 長押しの撤去／P リセットのポップアップ（js/reset.js・#reset の CSS）／O OPERATION.md／S start.command／D README.md／T 旧テストの更新
// ポップアップの DOM 契約（tests/m8-flow.html も同じ）：
//  #reset（閉じている間は hidden）＞ #reset-msg（2 行の文）・input#reset-input・button#reset-run・button#reset-cancel。js/reset.js が #hud の中に作る。
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, copyFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import net from 'node:net';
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
const nonEmpty = t => t.split('\n').filter(l => l.trim());

// ---- R 長押しの撤去 ----
{
  check('R1 js/longpress.js が無い', !existsSync(join(base, 'js', 'longpress.js')));
  check('R2 js・index.html・style.css に longpress・createLongPress・resetProgress・lp が残っていない', !/longpress|createLongPress|resetProgress|\blp\b/i.test(all + html + css));
  check('R3 輪（#ring）が index.html・style.css・js に残っていない（ring 引数・--p も）', !/#ring|id="ring"|\bring\b|--p\b/.test(html + css + (js['ui.js'] || '') + (js['main.js'] || '')));
  check('R4 ブラウザの alert・confirm・prompt を使っていない', !/\b(alert|confirm|prompt)\s*\(/.test(all + html));
  const ui = js['ui.js'] || '';
  check('R5 ui.js：KeyR は Shift 付きの 1 回押し（repeat は無視）で確認を開く。keyup の処理は無い', /KeyR/.test(ui) && /shiftKey/.test(ui) && /repeat/.test(ui) && !/keyup/.test(ui));
}

// ---- P リセットのポップアップ ----
{
  const src = js['reset.js'] || '';
  check('P1 js/reset.js がある。#reset は js が #hud に作る（index.html に直書きしない）', existsSync(join(base, 'js', 'reset.js')) && !/id="reset/.test(html));
  const ui = js['ui.js'] || '';
  check('P2 デバッグパネルの「リセット」ボタンも、確認なしの reset 直結をやめる（ui.js の buildDebug に渡す reset が、ポップアップを開く関数になっている）', /askReset|openReset|resetDialog|confirmReset|reset\.open|dialog\.open|resetUi\.open/.test(ui) && !/undo,\s*reset\s*,/.test(ui));
  check('P3 文言：「全部の記録を消します（出た数字 ○ 個）」「確認のため」「リセット」「と入力してください」', /全部の記録を消します/.test(src) && /出た数字/.test(src) && /個）/.test(src) && /確認のため/.test(src) && /と入力してください/.test(src));
  check('P4 合言葉は全角カタカナの「リセット」だけ。完全一致（=== で比べ、toLowerCase・normalize・trim・replace で寄せない）', /リセット/.test(src) && /===/.test(src) && !/toLowerCase|toUpperCase|normalize|\.trim\(|NFK|localeCompare|\.replace\(/.test(src));
  check('P5 日本語入力の確定の Enter を弾く：isComposing と keyCode 229 を見ている', /isComposing/.test(src) && /229/.test(src));
  check('P6 Esc で閉じる／id（reset-input・reset-run・reset-cancel・reset-msg）', /Escape/.test(src) && /reset-input/.test(src) && /reset-run/.test(src) && /reset-cancel/.test(src) && /reset-msg/.test(src));
  check('P7 実行ボタンは一致するまで disabled（js が disabled を切り替える）', /disabled/.test(src));
  check('P8 ui.js：開いている間はキー操作とクリックの抽選を無視する分岐（isOpen の参照が 3 か所以上）', (ui.match(/isOpen|resetOpen/g) || []).length >= 3);
  const r = rules('#reset\\b');
  check('P9 CSS：緑の紙に金の縁（#e7bc5a と #14452f か #1f6a45・box-shadow・gradient）。#table と同じ作り', /#e7bc5a/i.test(r) && /#14452f|#1f6a45/i.test(r) && /box-shadow/.test(r) && /gradient/.test(r));
  check('P10 CSS：寸法は cqw・cqh（px の font-size を使わない）。pointer-events:auto（#hud は none なので）', /cq[hw]/.test(r) && !/font-size:\s*[\d.]+px/.test(r) && /pointer-events:\s*auto/.test(r));
  check('P11 CSS：実行ボタンの disabled の見た目（#reset-run:disabled か [disabled]）がある', /#reset-run[^{]*(:disabled|\[disabled\])/.test(css));
  check('P12 「全部の記録」の文言は reset.js だけにある', jsFiles.filter(f => f !== 'reset.js').every(f => !/全部の記録/.test(js[f])));
}

// ---- O OPERATION.md ----
{
  const op = rd('OPERATION.md'), L = nonEmpty(op);
  check('O1 OPERATION.md は非空行 21 行以内', L.length <= 21, L.length + ' 行');
  check('O2 「長押し」の説明を消した', !/長押し/.test(op));
  check('O3 Shift+R を 1 回押す→確認→「リセット」と入力→実行、と書く（Shift+R・確認・リセット・入力・Esc かキャンセル）', /Shift\s*\+\s*R/i.test(op) && /確認/.test(op) && /リセット/.test(op) && /入力/.test(op) && /Esc|キャンセル/.test(op));
  check('O4 start.command（ダブルクリックで起動）の説明が 1 行ある', L.filter(l => /start\.command/.test(l)).length === 1 && /ダブルクリック/.test(op));
  check('O5 ロゴの置き方（assets/sponsors/）と手でコインを持つこと（手）は残っている（m7a2 B9b）', /assets\/sponsors\//.test(op) && /手/.test(op));
}

// ---- S start.command ----
{
  const p = join(base, 'start.command');
  check('S1 start.command がある。実行権限（owner の x）がある', existsSync(p) && (statSync(p).mode & 0o100) !== 0);
  const s = existsSync(p) ? readFileSync(p, 'utf8') : '';
  check('S2 1 行目は #!/bin/bash（sh・zsh でも可）。bash -n で構文エラーなし', /^#!\/bin\/(ba|z)?sh\b/.test(s) && (() => { try { execFileSync('bash', ['-n', p]); return true; } catch { return false; } })());
  check('S3 自分のあるフォルダへ cd（cd "$(dirname "$0")"）', /cd\s+"\$\(dirname\s+"\$0"\)"/.test(s));
  check('S4 127.0.0.1:8765 のサーバーを、控えを残させない指定（no-store）でバックグラウンド（&）起動', /http\.server/.test(s) && /\("127\.0\.0\.1", int\(sys\.argv\[1\]\)\)/.test(s) && /"Cache-Control", "no-store"/.test(s) && /\$PORT >\/dev\/null 2>&1 &/.test(s) && /PORT=8765/.test(s));
  check('S5 すでに 8765 が使われていれば、それを使う（lsof か nc で調べ、起動をスキップ）', /lsof|nc\s+-z/.test(s));
  check('S6 少し待ってから open http://127.0.0.1:8765/index.html', /sleep\s+[\d.]+/.test(s) && /open\s+"?http:\/\/127\.0\.0\.1:(8765|\$PORT|\$\{PORT\})\/index\.html"?/.test(s) && s.search(/sleep/) < s.search(/\bopen\s/));
  check('S7 終了時にサーバーを止める：trap（EXIT・INT・TERM）と kill', /trap\s+['"][^'"]*kill[^'"]*['"]\s+[A-Z ]*(EXIT|INT|TERM)/.test(s));
  check('S8 ホームやルートをまたがない：cd ~・cd /・$HOME・~/・rm・sudo・curl・pkill・killall が無い', !/\bcd\s+(~|\/|\$HOME)|\$HOME|~\/|\brm\b|\bsudo\b|\bcurl\b|\bpkill\b|\bkillall\b/.test(s.replace(/^#.*$/gm, '')));
}

// ---- S9 start.command の実行（偽の open を PATH に置く。8765 が使用中なら SKIP）----
const busy = await new Promise(r => { const c = net.connect(8765, '127.0.0.1'); c.on('connect', () => { c.destroy(); r(true); }); c.on('error', () => r(false)); });
if (busy) console.log('SKIP S9 8765 が使用中のため、起動テストは省略（8765 を止めて再実行すると走る）');
else if (!existsSync(join(base, 'start.command'))) check('S9 start.command を実行できる', false, '無い');
else {
  const d = mkdtempSync(join(tmpdir(), 'm8-start-')), bin = join(d, 'bin'), log = join(d, 'open.log');
  mkdirSync(bin); mkdirSync(join(d, 'app'));
  writeFileSync(join(d, 'app', 'index.html'), '<!doctype html><title>stub</title>ok');
  copyFileSync(join(base, 'start.command'), join(d, 'app', 'start.command')); chmodSync(join(d, 'app', 'start.command'), 0o755);
  writeFileSync(join(bin, 'open'), `#!/bin/sh\necho "$@" >> "${log}"\n`); chmodSync(join(bin, 'open'), 0o755);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const get = () => fetch('http://127.0.0.1:8765/index.html').then(r => r.text()).catch(() => null);
  const ch = spawn(join(d, 'app', 'start.command'), [], { cwd: tmpdir(), env: { ...process.env, PATH: bin + ':' + process.env.PATH }, stdio: 'ignore', detached: true });
  await sleep(3000);
  const body = await get(), opened = existsSync(log) ? readFileSync(log, 'utf8') : '';
  check('S9a 起動して 3 秒後：8765 で自分のフォルダの index.html を返す（cwd が別でも）', !!body && body.includes('stub'), String(body).slice(0, 30));
  check('S9b open が http://127.0.0.1:8765/index.html で 1 回呼ばれた', opened.trim() === 'http://127.0.0.1:8765/index.html', JSON.stringify(opened));
  try { process.kill(-ch.pid, 'SIGTERM'); } catch { try { ch.kill('SIGTERM'); } catch { /* 終わっている */ } }
  await sleep(1500);
  check('S9c 終了（TERM）するとサーバーも止まる：8765 に繋がらない', (await get()) === null);
  try { process.kill(-ch.pid, 'SIGKILL'); } catch { /* 無い */ }
}

// ---- D README.md ----
{
  const t = rd('README.md'), L = t.split('\n');
  check('D1 README.md は 80 行以内（全行）', L.length <= 80, L.length + ' 行');
  check('D2 旧 3D 町の記述が無い（町・街・壊れ・紙芝居・Step B・lab.html・3D風景・C3・index.v1.4）', !/町|街|壊れ|紙芝居|Step B|lab\.html|3D\s?風景|\bC3\b|index\.v1\.4/.test(t));
  check('D3 いまの姿：「Christmas Bingo」「紙」「ホスト」（index.html）「スマホ」（card.html）と、公開先 URL（https://axsc-studio.github.io/axla-3d-bingo/card.html）', /Christmas Bingo/.test(t) && /紙/.test(t) && /ホスト/.test(t) && /index\.html/.test(t) && /スマホ/.test(t) && /card\.html/.test(t) && t.includes('https://axsc-studio.github.io/axla-3d-bingo/card.html'));
  check('D4 操作コマンドの一覧が README にある（詳しくは OPERATION.md）', /OPERATION\.md/.test(t) && ['Space', 'Backspace', 'Esc', 'Shift+R', 'Shift+D', '`H`', '`C`', '`B`', '`M`', '`F`', '`D`'].every(k => t.includes(k)));
  const op5 = rd('OPERATION.md');   // ダミーモードの部品は OPERATION.md に書く（README.md は固定）
  const miss5 = jsFiles.filter(f => !(t.includes(f) || op5.includes('js/' + f) || (/^art-/.test(f) && /art-\*\.js/.test(t))));
  check('D5 js/ の全ファイルに触れている（ファイル名か、art-*.js のようなまとめ書き）', miss5.length === 0, miss5.join(','));
  const named = [...t.matchAll(/`([\w./*-]+\.(?:js|mjs|html|md|command|py))`/g)].map(m => m[1]).filter(x => !x.includes('*'));
  const missing = named.filter(x => ![x, 'js/' + x, 'tests/' + x].some(c => existsSync(join(base, c))));
  check('D6 README に書いたファイル名（バッククォート内）が、どれも実在する', missing.length === 0 && named.length >= 8, missing.join(',') + ' n=' + named.length);
  check('D7 テストの実行方法：`node tests/` の例と、ブラウザのテスト（tests/*.html を 8765 で開く）の説明', /node tests\//.test(t) && /tests\/[\w-]+\.html|tests\/\*\.html/.test(t) && /8765/.test(t));
  check('D8 起動は start.command か python3 -m http.server 8765 で書く', /start\.command|http\.server 8765/.test(t));
  check('D9 日本語（かな 100 字以上）で、見出しがある（# で始まる行 2 つ以上）', (t.match(/[ぁ-んァ-ン]/g) || []).length >= 100 && L.filter(l => /^#/.test(l)).length >= 2);
}

// ---- T 旧テストの更新（長押し前提のテストを新仕様に）----
{
  const names = readdirSync(join(base, 'tests')).filter(f => /\.(mjs|html)$/.test(f) && !/^m8-/.test(f));
  const bad = names.filter(f => /longpress|createLongPress|resetProgress|長押し/.test(readFileSync(join(base, 'tests', f), 'utf8')));
  check('T1 m8 以外の tests/ に、長押し（longpress・resetProgress・長押し）の記述が残っていない', bad.length === 0, bad.join(','));
  check('T2 m8-static・m8-flow・m8-shot がある', ['m8-static.test.mjs', 'm8-flow.html', 'm8-shot.html'].every(f => existsSync(join(base, 'tests', f))));
}

console.log(failed ? `\nFAILED ${failed}` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
