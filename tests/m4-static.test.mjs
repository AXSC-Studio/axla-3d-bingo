// Run: node tests/m4-static.test.mjs
// m4 受け入れテスト（先に書く。実装前は RED）。ファイルだけで決まる基準（DOM・three 不要）。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => readFileSync(join(base, p), 'utf8');
const jsFiles = () => readdirSync(join(base, 'js')).filter(f => f.endsWith('.js'));
const noComments = t => t.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };

// C1 カメラは真正面：POSE の方位 0、仰角は浅い（6°〜18°）、画角は遠近が弱い（≤ 30°）、揺れ・回り込みの式がない
{
  let pose = null;
  try { pose = (await import('../js/time.js')).POSE; } catch (e) { check('C0 js/time.js が読める', false, String(e.message).split('\n')[0]); }
  if (pose) {
    const c = pose.camera, deg = c.el * 180 / Math.PI;
    check('C1 カメラの方位 az === 0（真正面。左右の角度なし）', c.az === 0, 'az=' + c.az);
    check('C2 見下ろし（仰角）は浅い：6°〜18°', deg >= 6 && deg <= 18, 'el=' + deg.toFixed(2) + '°');
  }
  const st = noComments(rd('js/stage.js')), fov = +(st.match(/const FOV\s*=\s*(\d+(?:\.\d+)?)/) || [])[1];
  check('C3 画角 FOV ≤ 30°（遠近が弱い。今は 26）', fov > 0 && fov <= 30, 'FOV=' + fov);
  const tm = noComments(rd('js/time.js'));
  check('C4 カメラの揺れ（az / el に Math.sin を足す式）が time.js にない', !/az:\s*\([^)]*Math\.sin/.test(tm) && !/el:\s*\([^)]*Math\.sin/.test(tm) && !/camera:\s*\{[^}]*Math\.sin/s.test(tm));
  check('C5 stage.js のカメラに時間で動く式がない（place の中で camera.position に Math.sin(t…) を使わない／orbit は残さない）', !/orbit\s*\(/.test(st) && !/addAz|addEl/.test(st));
}

// P1 札（plate）は消す：js/plate.js がなく、js/ に plate の名前が残らない（コメント除く）。旧 3D の src/physics.js はユーザー承認のうえ削除済み
{
  const left = jsFiles().filter(f => /plate/i.test(f) || /plate/i.test(noComments(rd('js/' + f))));
  check('P1 札（plate）が js/ に残っていない（ファイル名・コードとも）', left.length === 0, left.join(' '));
  check('P2 旧 3D の src/physics.js は削除済み（承認済み）', !existsSync(join(base, 'src/physics.js')));
}

// Q 画質
{
  const m = noComments(rd('js/main.js'));
  check('Q1 main.js は js/quality.js の fitSs・nextQuality を使う', /from\s+'\.\/quality\.js'/.test(m) && /fitSs/.test(m) && /nextQuality/.test(m));
  check('Q2 main.js に古い式（Math.min(1, Math.max(0.5, fit)) と 28 fps の判定）が残っていない', !/Math\.min\(1,\s*Math\.max\(0\.5/.test(m) && !/<\s*28\b/.test(m) && !/fps\s*>=\s*28/.test(m));
  check('Q3 main.js は ?ss= を固定として扱い、自動調整しない', /get\('ss'\)/.test(m) && /fixedSs/.test(m));
}

// L 読み込みの残り：成功したらエラー表示を必ず消す
{
  const m = noComments(rd('js/main.js')), i = m.indexOf('window.__ready = true');
  check('L1 main.js：__ready = true の直後（前後 400 字）で #err を隠す（err.hidden = true）', i > 0 && /err\.hidden\s*=\s*true/.test(m.slice(Math.max(0, i - 400), i + 400)));
}

// O OPERATION.md
{
  const t = rd('OPERATION.md'), lines = t.split('\n').filter(l => l.trim());
  check('O1 OPERATION.md は非空行 21 行以内（m7b で C・B を足した）', lines.length >= 3 && lines.length <= 21, lines.length + ' 行');
  check('O2 新しい操作に触れている：H、Backspace（またはバックスペース）、D、右上（の円盤）', /\bH\b/.test(t) && /Backspace|バックスペース/i.test(t) && /\bD\b/.test(t) && /右上|右の余白|手/.test(t));
  check('O3 古い「札」の説明が残っていない', !/札/.test(t));
}

// T 文字：B-I-N-G-O の列の文字を出さない（「Christmas Bingo」の帯と「BINGO!」は除く）
{
  const files = ['index.html', 'style.css', ...jsFiles().map(f => 'js/' + f)];
  const bad = files.filter(f => /['"`]B['"`]\s*,\s*['"`]I['"`]\s*,\s*['"`]N['"`]\s*,\s*['"`]G['"`]\s*,\s*['"`]O['"`]/.test(rd(f)) || /['"`]BINGO['"`]\.split|\[\s*['"`]BINGO['"`]\s*\]/.test(rd(f)));
  check('T1 B-I-N-G-O の列の文字（配列・split）がコードにない', bad.length === 0, bad.join(' '));
}

// D 使わない物がない（m3 の S3 と同じ考え方を、m4 の新しい部品にも：export したのに誰も import しない関数がない）
{
  const exported = [];
  for (const f of jsFiles()) for (const mm of rd('js/' + f).matchAll(/^export\s+(?:async\s+)?(?:function|const|class)\s+(\w+)/gm)) exported.push([f, mm[1]]);
  const all = jsFiles().map(f => [f, noComments(rd('js/' + f))]);
  const unused = exported.filter(([f, name]) => !all.some(([g, src]) => g !== f && new RegExp('\\b' + name + '\\b').test(src))).map(([f, n]) => f + ':' + n);
  // これまで m3 から残っている物は許す（m4 で新しく増やさない）：lib.js の汎用ヘルパなど。m4 の新ファイルと game/ui/history/quality の export は全部使われていること
  const mine = unused.filter(s => /^(quality|game|history|ui|topdisc|table|debug|undo)/.test(s));
  check('D1 m4 で触る・足すモジュールに、誰も使わない export がない', mine.length === 0, mine.join(' '));
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
