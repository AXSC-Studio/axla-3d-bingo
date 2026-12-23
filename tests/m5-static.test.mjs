// Run: node tests/m5-static.test.mjs
// m5 受け入れテスト（先に書く。実装前は RED）。card.html をファイルだけで検査（ブラウザ不要）。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(base, 'card.html'), 'utf8');
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const style = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/) || [])[1] || '';
const script = (html.match(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/) || [])[1] || '';
const noCss = style.replace(/\/\*[\s\S]*?\*\//g, '');
const noJs = script.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
const body = (html.match(/<body[^>]*>([\s\S]*?)<script/) || [])[1] || '';

// A1 消す物：名前欄・5色の帯・New card・ヒント・名前の保存処理が、HTML/CSS/JS のどこにもない
check('A1a <input> がない', !/<input\b/i.test(html));
check('A1b 5色の帯（.heads / --col0〜4）がない', !/\.heads|class="heads"|--col[0-4]/.test(html));
check('A1c「New card」ボタン・fresh・armed の処理がない', !/New card|id="fresh"|\.armed|\.ghost/.test(html));
check('A1d 操作ヒント（Tap each number）がない', !/Tap each number|class="hint"|\.hint/.test(html));
check('A1e 名前の保存処理（state.name / nameEl / Your name）がない', !/state\.name|nameEl|Your name|name:\s*''/.test(noJs + body));

// A2 残す物
check('A2a 見出し h1 は「Christmas Bingo」', /<h1[^>]*>[\s\S]*?Christmas Bingo[\s\S]*?<\/h1>/.test(body));
check('A2b ライン数 #nLines と BINGO! 表示 #banner が残る', /id="nLines"/.test(body) && /id="banner"[^>]*>[\s\S]*?BINGO!/.test(body));
check('A2c 振動 navigator.vibrate が残る', /navigator\.vibrate/.test(noJs));
check('A2d localStorage キーは今のまま crush-bingo-card-v1', /crush-bingo-card-v1/.test(noJs));
check('A2e crypto 乱数（getRandomValues）で生成、Math.random は使わない', /crypto\.getRandomValues/.test(noJs) && !/Math\.random/.test(noJs));
check('A2f window.__card の公開（state, LINES, winLines, newCard, toggle, FREE）が残る', /window\.__card\s*=/.test(noJs) && ['winLines', 'newCard', 'toggle', 'FREE', 'LINES', 'state'].every(k => new RegExp('\\b' + k + '\\b').test((noJs.match(/window\.__card\s*=[\s\S]*$/) || [''])[0])));

// A3 完全に独立した 1 ファイル・通信なし
const ext = [...html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)].map(m => m[1]).filter(u => !/^(#|data:)/.test(u));
const okHosts = /^https:\/\/fonts\.(googleapis|gstatic)\.com/;
const REPO = 'https://github.com/AXSC-Studio/axla-3d-bingo';   // 作者の表示のリンク（押した時だけ開く。読み込みはしない）
check('A3a 外部の参照は Google Fonts と作者のリポジトリへのリンクのみ（<script src>・<img src>・他の CSS なし）', ext.every(u => okHosts.test(u) || u === REPO) && !/<script[^>]+src=/i.test(html), ext.filter(u => !okHosts.test(u) && u !== REPO).join(' '));
check('A3b CSS の url() は data: か # のみ（外部・相対ファイルなし）', [...noCss.matchAll(/url\(\s*['"]?([^'")]+)/g)].every(m => /^(data:|#)/.test(m[1])), '');
check('A3c 通信の API がない（fetch / XMLHttpRequest / WebSocket / sendBeacon / import。紙吹雪の計画の読み込みだけは可）', !/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|\bimport\s*\(|\bimport\s+.*from/.test(noJs.replaceAll("import('./js/confetti-plan.js')", '')));
check('A3d サイズ ≤ 80 KB（画像は data URI で小さく）', Buffer.byteLength(html) <= 80 * 1024, Buffer.byteLength(html) + ' bytes');
const uris = [...html.matchAll(/data:image\/[a-z+]+;(?:base64,|utf8,|charset)[^"')]*/gi)].map(m => m[0].length);
check('A3e 埋め込み画像（data URI）は 1 つ ≤ 30 KB', uris.every(n => n <= 30 * 1024), uris.join(','));

// A4 見た目（CSS で再現。3D・canvas なし）
check('A4a 色：緑 #0c2a1b・金 #e7bc5a・赤 #d42a36・象牙 #fbe7b0 が CSS に使われている', ['#0c2a1b', '#e7bc5a', '#d42a36', '#fbe7b0'].every(c => noCss.toLowerCase().includes(c)));
check('A4b 金の箔：linear-gradient が 2 つ以上（金の枠・金の縁・無料マス）', (noCss.match(/linear-gradient\(/g) || []).length >= 2);
check('A4c 紙の質感：feTurbulence（SVG）か radial/repeating gradient がある', /feTurbulence/.test(html) || /repeating-(linear|radial)-gradient\(/.test(noCss));
check('A4d 3D・重い物を使わない（canvas / webgl / three / preserve-3d / perspective / backdrop-filter）', !/<canvas|webgl|three|preserve-3d|perspective\s*[:(]|backdrop-filter/i.test(html));
check('A4e 書体：Google Fonts に Playfair Display(900) と Sarabun、代わりの書体（serif と sans-serif か system-ui）', /fonts\.googleapis\.com\/css2\?[^"]*Playfair\+Display[^"]*900/.test(html) && /Sarabun/.test(html) && /Playfair Display"[^;]*serif/.test(noCss) && /Sarabun"[^;]*(sans-serif|system-ui)/.test(noCss));
check('A4f 押すと印がスタンプのように付く：@keyframes（名前に stamp/mark/press）で scale が 2 回以上（縮む→戻る）', (() => { const m = [...noCss.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^}]*\})+)\s*\}/g)]; return m.some(k => (k[2].match(/scale\(/g) || []).length >= 2 && /stamp|mark|press/i.test(k[1])); })());
check('A4g prefers-reduced-motion で全アニメ（スタンプ・win・banner）を止める', /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^@]*animation:\s*none/.test(noCss) && /prefers-reduced-motion[\s\S]*\.cell[^{]*aria-pressed/.test(noCss));
check('A4h 押しやすさ：44px 以上の保証（min-width/min-height: 44px、minmax(44px、--cell: 44px 以上）', /min-(width|height):\s*44px|minmax\(\s*44px/.test(noCss) || /--cell:\s*(4[4-9]|[5-9]\d)px/.test(noCss));
check('A4i 1 画面：100dvh / 100svh / 100vh のどれかを使う（body の min-height 任せにしない）', /(100dvh|100svh|100vh)/.test(noCss));
check('A4j viewport メタに width=device-width と viewport-fit=cover がある', /name="viewport"[^>]*width=device-width/.test(html) && /viewport-fit=cover/.test(html));

// A5 画面の文字は数字のみ（「Christmas Bingo」と「BINGO!」を除く）
{
  const vis = body.replace(/<footer class="credit">[\s\S]*?<\/footer>/, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/Christmas Bingo|BINGO!/g, '').replace(/\s+/g, '');
  check('A5a HTML に見える文字が数字だけ（lines などの英字ラベルなし）', /^[0-9]*$/.test(vis), JSON.stringify(vis));
  const setText = [...noJs.matchAll(/textContent\s*=\s*['"]([^'"]+)['"]/g)].map(m => m[1]).filter(s => /[A-Za-z]/.test(s));
  check('A5b JS が英字の文言を表示しない（aria-label は可）', setText.length === 0, setText.join(','));
}

// M6 横向き：マスの大きさを vh 系の単位でも制限する（縦向きの 100dvh 以外に、vh / dvh / svh が .cell・.grid・main・:root・header・.banner の寸法に使われる）。実際の寸法は card-test.html の L1〜L5・P1 が測る
{
  const rules = [...noCss.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].filter(m => /(^|[\s,])(\.cell|\.grid|main|:root|header|\.banner)(?![\w-])/.test(m[1]));
  const vals = rules.map(m => m[2]).join(';').replace(/100(d|s|l)?vh/g, '');
  check('M6a 横向き：寸法に vh / dvh / svh を使う（100dvh だけでは不足）か、横向き・低い画面の @media がある', /\d(\.\d+)?\s*(d|s|l)?vh\b/.test(vals) || /@media[^{]*orientation:\s*landscape/.test(noCss) || /@media[^{]*max-height/.test(noCss), '');
  check('M6b 縦向きの最小タップ領域 44px が残る（.cell の min-width / min-height: 44px）', /\.cell\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px|\.cell\s*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/.test(noCss));
  check('M6c 保存データの検証：整数の検査（Number.isInteger など）が JS にある', /Number\.isInteger|isSafeInteger|% 1\s*[!=]==?\s*0/.test(noJs));
  check('M6d サイズ ≤ 80 KB のまま・保存キー crush-bingo-card-v1 のまま・Math.random なし', Buffer.byteLength(html) <= 80 * 1024 && /crush-bingo-card-v1/.test(noJs) && !/Math\.random/.test(noJs));
}

console.log(failed ? '\nRED/FAIL: ' + failed : '\nALL PASS');
process.exit(failed ? 1 : 0);
