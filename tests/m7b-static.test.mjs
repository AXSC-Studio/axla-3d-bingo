// Run: node tests/m7b-static.test.mjs
// m7b 受け入れテスト（先に書く。実装前は RED）。ファイルだけで決まる基準（ブラウザ不要）。
// 契約：js/confetti.js（InstancedMesh 1 つの描画。純関数は confetti-plan.js）、js/cheer.js、js/bgm.js、js/deer.js（鹿 1 頭）。キーは ui.js で C（KeyC）と B（KeyB）。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => readFileSync(join(base, p), 'utf8');
const has = p => existsSync(join(base, p));
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const code = p => (has(p) ? strip(rd(p)) : '');
for (const f of ['js/confetti.js', 'js/confetti-plan.js', 'js/cheer.js', 'js/bgm.js', 'js/deer.js']) check('M1 ' + f + ' がある', has(f));
const cf = code('js/confetti.js'), cp = code('js/confetti-plan.js'), bg = code('js/bgm.js'), dr = code('js/deer.js'), ui = code('js/ui.js'), mn = code('js/main.js'), sd = code('js/sound.js'), dbg = code('js/debug.js'), santa = code('js/santa.js');

// 紙吹雪：軽く（1 つの InstancedMesh）
check('M2a confetti.js：InstancedMesh を 1 つ使い、setMatrixAt と setColorAt で毎フレーム更新。紙片ごとに new Mesh しない', /InstancedMesh/.test(cf) && /setMatrixAt/.test(cf) && /setColorAt/.test(cf) && (cf.match(/new\s+THREE\.Mesh\b/g) || []).length === 0 && (cf.match(/new\s+THREE\.InstancedMesh/g) || []).length === 1);
check('M2b confetti.js：frustumCulled=false（画面全体に出す）。confetti-plan.js は three・DOM に触れない（import なし）', /frustumCulled\s*=\s*false/.test(cf) && !/^\s*import\b/m.test(cp) && !/\b(document|window|THREE)\b/.test(cp));
check('M2c confetti-plan.js：COUNT・DURATION・confettiAt を export。外部の画像・音を使わない', /export\s+const\s+COUNT/.test(cp) && /export\s+const\s+DURATION/.test(cp) && /export\s+function\s+confettiAt/.test(cp) && !/\b(fetch|Image\s*\(|new\s+Audio)\b/.test(cp));

// キー（C・B）：装飾キーつきは無視（plain）。抽選の演出中の C は無視
{
  const seg = k => { const i = ui.indexOf(k); return i < 0 ? '' : ui.slice(Math.max(0, i - 40), i + 160); };
  check('M3a ui.js：KeyC と KeyB を受け、どちらも plain(e) と !e.repeat つき', /KeyC/.test(ui) && /KeyB/.test(ui) && /plain\(e\)/.test(seg('KeyC')) && /plain\(e\)/.test(seg('KeyB')) && /e\.repeat/.test(seg('KeyC')) && /e\.repeat/.test(seg('KeyB')));
  const fn = (ui.match(/function celebrate\s*\([^)]*\)\s*\{[\s\S]*?\n  \}/) || [''])[0];
  check('M3b ui.js：function celebrate があり、抽選の演出中（run）なら何もしない。紙吹雪・万歳・ファンファーレ・BGM のダッキングを呼ぶ', /if\s*\(\s*run\b/.test(fn) && /confetti/i.test(fn) && /cheer/i.test(fn) && /sound\.fanfare\s*\(/.test(fn) && /sound\.duck\s*\(/.test(fn), fn.slice(0, 80));
  const dn = ui.search(/sound\.duck\s*\(\s*false/);
  check('M3c ui.js：抽選の rise〜hold の間 sound.duck(true)、fly に入るとき sound.duck(false)（お祝いの最中は戻さない条件つき）', (ui.match(/sound\.duck\s*\(\s*true/g) || []).length >= 2 && dn >= 0 && /celebrat|cheer\.active|celebrating/i.test(ui.slice(Math.max(0, dn - 200), dn + 50)));
  check('M3d ui.js：B キーで sound.bgmToggle()。M は今までどおり sound.toggleMute()', /sound\.bgmToggle\s*\(/.test(ui) && /sound\.toggleMute\s*\(/.test(ui));
}
check('M4 debug.js：data-act="celebrate"（お祝い）と bgm の状態を出すボタン（data-act="bgm"）がある。ui.js が actions に celebrate・bgm を渡す', /\['celebrate'/.test(dbg) && /お祝い/.test(dbg) && /\['bgm'/.test(dbg) && /celebrate\s*[:,(]/.test(ui) && /bgm\s*[:,(]/.test(ui));

// BGM：合成のみ・先読み
check('M5a bgm.js：音のファイル・外部取得を使わない（new Audio / fetch / decodeAudioData / .mp3 .wav .ogg .m4a / <audio）', has('js/bgm.js') && !/new\s+Audio\s*\(|\bfetch\s*\(|XMLHttpRequest|decodeAudioData|\.(mp3|wav|ogg|m4a|aac|mid)\b|<audio/i.test(bg));
check('M5b bgm.js：requestAnimationFrame を使わない。setTimeout か setInterval でスケジュール（先読み）。three を import しない', has('js/bgm.js') && !/requestAnimationFrame/.test(bg) && /setTimeout|setInterval/.test(bg) && !/from\s+['"]three['"]/.test(bg));
check('M5c bgm.js：音量定数（BGM_GAIN・DUCK_RATIO・LOOKAHEAD・TICK_MS）がファイルの先頭、最初の関数・アロー関数より前にある', (() => { const f = bg.search(/\bfunction\b|=>/); return has('js/bgm.js') && ['BGM_GAIN', 'DUCK_RATIO', 'LOOKAHEAD', 'TICK_MS'].every(k => { const i = bg.search(new RegExp('export\\s+const\\s+' + k + '\\b')); return i >= 0 && i < f; }); })());
check('M5d sound.js：bgm.js を使い、fanfarePlan を export。sound.js に setInterval・requestAnimationFrame を足さない', /from\s+['"]\.\/bgm\.js['"]/.test(sd) && /export\s+(const|function)\s+fanfarePlan/.test(sd) && !/setInterval|requestAnimationFrame/.test(sd));
check('M5e BGM の開始は unlock の中（起動時に AudioContext を作らない）。main.js が __bingo.sound を公開（bgm の状態をテストから読める）', /unlock[\s\S]*bgm|bgm[\s\S]*unlock/.test(sd) && !/^(const|let|var)\s+\w+\s*=\s*new\s+(\w*)AudioContext/m.test(sd + bg) && /__bingo[\s\S]*sound/.test(mn));

// 万歳
check('M6 santa.js：cheer.js の cheerAt を使い、cheer() と cheerState() を返す', /cheerAt/.test(santa) && /\bcheer\s*[(:]/.test(santa) && /cheerState/.test(santa));

// 鹿：1 頭・紙の部品・そり・手綱なし
check('M7a deer.js：export function buildDeer。put.js・paper.js・cut.js のどれかで紙の部品として作る。THREE.Mesh を素で作らない', has('js/deer.js') && /export\s+function\s+buildDeer/.test(dr) && /from\s+['"]\.\/(put|paper|cut)\.js['"]/.test(dr) && !/new\s+THREE\.Mesh\b/.test(dr));
check('M7b deer.js：そり・手綱・馬具の部品を作らない。鹿は 1 頭（buildDeer の呼び出しは deer.js の外で 1 回だけ）', has('js/deer.js') && !/sled|sleigh|\brein\b|harness|bridle|traces/i.test(dr) && readdirSync(join(base, 'js')).filter(f => f !== 'deer.js').reduce((a, f) => a + (code('js/' + f).match(/\bbuildDeer\s*\(/g) || []).length, 0) === 1);
check('M7c deer.js：ごく小さな呼吸（breath と update）。axla-holiday-card は変更していない（art-santa.js の更新日が bingo の deer.js より古い）', /breath/.test(dr) && /update/.test(dr) && (() => { try { return statSync(join(base, '..', 'axla-holiday-card', 'js', 'art-santa.js')).mtimeMs < statSync(join(base, 'js', 'deer.js')).mtimeMs; } catch { return false; } })());

// 触らない物・使わない物
check('M8a vendor/ の直下は three・postprocessing・fonts だけ（外部ライブラリを足していない）', readdirSync(join(base, 'vendor')).every(f => /three|postprocessing|fonts|LICENSE|README/i.test(f)));
check('M8b 音声ファイルがない（assets/・js/・直下）', (() => { const bad = []; const walk = d => { for (const f of readdirSync(join(base, d))) { const p = d === '.' ? f : d + '/' + f; if (/^(archive|vendor|node_modules|shots)$/.test(p)) continue; if (statSync(join(base, p)).isDirectory()) walk(p); else if (/\.(mp3|wav|ogg|m4a|aac|flac|webm|mid)$/i.test(f)) bad.push(p); } }; walk('.'); return bad.length === 0; })());
check('M8c 画面の文字を足していない：confetti・deer・cheer のコードに fillText・textContent がない', ![cf, dr, code('js/cheer.js')].some(c => /fillText|textContent|innerText/.test(c)));

// OPERATION.md
{
  const op = rd('OPERATION.md'), lines = op.trim().split('\n');
  check('M9 OPERATION.md に C（紙吹雪・万歳）と B（BGM）が書いてあり、足した行は 10 行以内（全体 21 行以内）', /\bC\b[^\n]*(紙吹雪|お祝い)/.test(op) && /\bB\b[^\n]*BGM/.test(op) && lines.length <= 21, lines.length + ' 行');
}
console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
