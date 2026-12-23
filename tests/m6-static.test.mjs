// Run: node tests/m6-static.test.mjs
// m6 受け入れテスト（先に書く。実装前は RED）。ファイルだけで決まる基準（ブラウザ不要）。
// 契約：js/qr.js（QR エンコーダ。DOM 非依存）、js/qrview.js（#qr パネルの組み立てと描画。table.js と同じ流儀で buildQrView(hud) を export）、js/sound.js（効果音）。
//       参加者用カードの URL は js/ のどこか 1 か所だけに書く。キーは ui.js で Q（KeyQ）と M（KeyM）。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => readFileSync(join(base, p), 'utf8');
const has = p => existsSync(join(base, p));
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const URL_ = 'https://axsc-studio.github.io/axla-3d-bingo/card.html';
const jsAll = readdirSync(join(base, 'js')).filter(f => f.endsWith('.js'));

// F1 新しいファイルがある
for (const f of ['js/qr.js', 'js/qrview.js', 'js/sound.js']) check('F1 ' + f + ' がある', has(f));
const qr = has('js/qr.js') ? strip(rd('js/qr.js')) : '', qv = has('js/qrview.js') ? strip(rd('js/qrview.js')) : '', sd = has('js/sound.js') ? strip(rd('js/sound.js')) : '';

// F2 QR エンコーダは自作（外部ライブラリなし）・純ロジック
check('F2a qr.js：import がない（どこからも取り込まない）、DOM・通信に触れない', has('js/qr.js') && !/^\s*import\b/m.test(qr) && !/\b(document|window|fetch|XMLHttpRequest|localStorage)\b/.test(qr));
check('F2b qr.js：encodeQr を export、リード・ソロモン（GF(256)：0x11d か 285）と BCH（0x537・0x1f25 か 1335・7973）を自分で持つ', /export\s+(function|const)\s+encodeQr/.test(qr) && /0x11d|285/i.test(qr) && /0x537|1335/i.test(qr) && /0x1f25|7973/i.test(qr));
check('F2c qr.js：形式情報のマスク 0x5412（21522）を使う', /0x5412|21522/i.test(qr));
check('F2d vendor/ に QR のライブラリを足していない（qr・zxing・jsqr の名前のファイルがない）', !readdirSync(join(base, 'vendor')).some(f => /qr|zxing/i.test(f)));

// F3 URL は 1 か所だけ（js/ 全体で 1 回）。末尾は /
{
  const hits = jsAll.map(f => [f, (strip(rd('js/' + f)).match(/https:\/\/axsc-studio\.github\.io\/axla-3d-bingo\/card\.html/g) || []).length]).filter(x => x[1]);
  check('F3 参加者用カードの URL が js/ に正確に 1 回だけある（' + URL_ + '）', hits.length === 1 && hits[0][1] === 1, JSON.stringify(hits));
  check('F3b URL を書く場所は qrview.js（または main.js・ui.js）で、qr.js・sound.js には書かない', hits.length === 1 && !/^(qr|sound)\.js$/.test(hits[0][0]), hits.map(h => h[0]).join());
}

// F4 効果音は合成のみ
check('F4a sound.js：音のファイル・外部取得・<audio> を使わない（new Audio / fetch / XMLHttpRequest / decodeAudioData / .mp3 .wav .ogg .m4a / <audio）', has('js/sound.js') && !/new\s+Audio\s*\(|\bfetch\s*\(|XMLHttpRequest|decodeAudioData|\.(mp3|wav|ogg|m4a|aac)\b|<audio/i.test(sd));
check('F4b sound.js：Web Audio（AudioContext）を使う。起動時には作らない（new は unlock の中だけ。モジュール直下に new AudioContext がない）', /AudioContext/.test(sd) && !/^(const|let|var)\s+\w+\s*=\s*new\s+(\w*)AudioContext/m.test(sd));
check('F4c sound.js：毎フレームの予約をしない（setInterval・requestAnimationFrame を使わない）', !/setInterval|requestAnimationFrame/.test(sd));
check('F4d プロジェクトに音声ファイルがない（assets/・js/・直下。archive/・vendor/ は除く）', (() => { const bad = []; const walk = d => { for (const f of readdirSync(join(base, d))) { const p = d ? d + '/' + f : f; if (/^(archive|vendor|node_modules|shots)$/.test(p)) continue; if (statSync(join(base, p)).isDirectory()) walk(p); else if (/\.(mp3|wav|ogg|m4a|aac|flac|webm|mid)$/i.test(f)) bad.push(p); } }; walk(''); return bad.length === 0; })());
check('F4e 外部ライブラリを足していない：vendor/ の直下は three.module.js・postprocessing.js・fonts（と、いまあるもの）だけ', (() => { const ok = new Set(readdirSync(join(base, 'vendor')).filter(f => /three|postprocessing|fonts|LICENSE|README/i.test(f))); return readdirSync(join(base, 'vendor')).every(f => ok.has(f)); })());

// F5 配線（ui.js が Q・M を受ける。最初のキー・クリックで unlock。cue を呼ぶ）
{
  const ui = strip(rd('js/ui.js')), mn = strip(rd('js/main.js')), all = jsAll.map(f => strip(rd('js/' + f))).join('\n');
  check('F5a M（KeyM）を受ける（装飾キーつきは無視：plain を使う）。Q は m7a で廃止', /KeyM/.test(ui) && /plain\(e\)/.test(ui.slice(ui.indexOf('KeyM') - 120, ui.indexOf('KeyM') + 120)) && !/KeyQ/.test(ui));
  check('F5b 最初のキー押下・クリックで sound.unlock() を呼ぶ（keydown と click の両方）', (ui.match(/sound\.unlock\s*\(/g) || []).length >= 2);
  check('F5c 抽選の各段階で cue を呼ぶ：rise・hold・land・undo・reset が js/ のどこかにある', ['rise', 'hold', 'land', 'undo', 'reset'].every(c => new RegExp('sound\\.' + c + '\\s*\\(').test(ui)));
  check('F5e デバッグパネルに mute のボタン（data-act="mute"）がある', /\['mute'/.test(rd('js/debug.js')) || /mute/.test(strip(rd('js/debug.js'))));
  check('F5f 参加者用 URL は main.js か ui.js 経由で qrview に渡る／qrview が使われる（main.js から qrview.js に届く）', jsAll.includes('qrview.js') && /qrview\.js/.test(all));
}

// F6 見た目の規則（CSS）
{
  const css = rd('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (css.match(/#qr\s*\{[^}]*\}/g) || []).join(' ');
  check('F6a style.css に #qr の規則がある', rule.length > 0);
  check('F6b #qr は金の縁（#e7bc5a か #f1c869 系。白地の QR は m7a で常時表示）', /#e7bc5a|#f1c869|#d19a3a|#fff1b8|231,\s*188,\s*90/i.test(rule + (css.match(/#qr[^{]*\{[^}]*\}/g) || []).join(' ')));
  check('F6c #qr は既定で hidden（[hidden] が効く：display を !important か :not([hidden]) で使う、または display を書かない）', (!/#qr\s*\{[^}]*display\s*:/.test(rule) || /#qr\[hidden\]\s*\{[^}]*display\s*:\s*none|#qr:not\(\[hidden\]\)/.test(css)));
  check('F6d #qr の寸法は画面の高さ基準（cqh か vh か %。固定 px の大きさだけにしない）', /cqh|vh|%/.test(rule));
}

// F7 OPERATION.md：10 行以内のまま Q（QR）と M（ミュート）を足す
{
  const t = rd('OPERATION.md'), lines = t.split('\n').filter(l => l.trim());
  check('F7a OPERATION.md は非空行 21 行以内（m7b で C・B を足した）', lines.length <= 21, lines.length + ' 行');
  check('F7b QR に触れている（Q キーは m7a で廃止）', /QR/.test(t));
  check('F7c M とミュートに触れている（M キーで効果音のミュート）', /\bM\b/.test(t) && /ミュート|消音/.test(t) && /効果音|音/.test(t));
  check('F7d 既存の操作（Space・Shift+R・F・H・D・Backspace・クリック）も残っている', /Space|スペース/.test(t) && /Shift\s*\+\s*R/i.test(t) && /\bF\b/.test(t) && /\bH\b/.test(t) && /\bD\b/.test(t) && /Backspace/.test(t) && /クリック/.test(t));
}

// F8 後始末（技術的負債を残さない）
{
  const nw = ['js/qr.js', 'js/qrview.js', 'js/sound.js'].filter(has);
  const txt = nw.map(f => [f, rd(f)]);
  check('F8a 新しいファイルに console.log・debugger・TODO・FIXME が残っていない', txt.every(([, s]) => !/console\.(log|debug)|\bdebugger\b|TODO|FIXME/.test(s)), txt.filter(([, s]) => /console\.(log|debug)|\bdebugger\b|TODO|FIXME/.test(s)).map(x => x[0]).join());
  check('F8b export した物はどこかで使われている：qr.js の encodeQr は qrview.js が、sound.js の createSound は ui.js か main.js が import する', has('js/qrview.js') && /encodeQr/.test(qv) && /from\s+'\.\/qr\.js'/.test(qv) && jsAll.some(f => /sound\.js'/.test(rd('js/' + f))));
  check('F8c 触らない物が残っている（archive/・README.md・vendor/・axla-holiday-card）', has('archive') && has('README.md') && has('vendor') && existsSync(join(base, '..', 'axla-holiday-card')));
  check('F8d 一時ファイルが残っていない（プロジェクト直下・js/・tests/ に *.tmp *.log *.pgm *.orig *.bak がない）', !['', 'js', 'tests'].some(d => readdirSync(join(base, d)).some(f => /\.(tmp|log|pgm|orig|bak)$/.test(f))));
}

console.log(failed ? '\nRED/FAIL: ' + failed : '\nALL PASS');
process.exit(failed ? 1 : 0);
