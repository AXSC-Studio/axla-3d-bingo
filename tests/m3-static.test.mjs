// Run: node tests/m3-static.test.mjs
// m3 受け入れテスト（先に書く。実装前は RED）。ファイルだけで決まる基準（DOM・three 不要）。
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => readFileSync(join(base, p), 'utf8');
const jsFiles = () => readdirSync(join(base, 'js')).filter(f => f.endsWith('.js'));
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };

// S1 OPERATION.md：日本語、非空行 10 行以内、操作（Space・クリック・Shift+R・F）を含む
if (!existsSync(join(base, 'OPERATION.md'))) check('S1 OPERATION.md がある', false, '無い');
else {
  const t = rd('OPERATION.md'), lines = t.split('\n').filter(l => l.trim());
  check('S1a OPERATION.md は非空行 3〜21 行（m7b で C・B を足した）', lines.length >= 3 && lines.length <= 21, lines.length + ' 行');
  check('S1b 日本語で書かれている（かな 30 字以上）', (t.match(/[ぁ-んァ-ン]/g) || []).length >= 30);
  check('S1c Space・Shift+R・F・クリックに触れている', /Space|スペース/.test(t) && /Shift\s*\+\s*R/i.test(t) && /\bF\b/.test(t) && /クリック/.test(t));
}

const CARD_URL = 'https://axsc-studio.github.io/axla-3d-bingo/card.html';
// S2 外部ホストなし：index.html・style.css・js/*.js のコメント以外に http(s):// を書かない
{
  const files = ['index.html', 'style.css', ...jsFiles().map(f => 'js/' + f)];
  const bad = [];
  for (const f of files) {
    const t = rd(f).replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').split(CARD_URL).join('');   // M6：QR に載せる参加者用カードの URL だけは許可
    t.split('\n').forEach((l, i) => {
      const code = f.endsWith('.js') ? l.replace(/\/\/.*$/, '') : l;
      if (/https?:\/\/|@import\s+url\(\s*['"]?https?/.test(code)) bad.push(`${f}:${i + 1}`);
    });
  }
  check('S2 外部ホストへの URL がない', bad.length === 0, bad.join(' '));
}

// S3 使わないファイルがない：js/*.js は main.js から import でたどれる
{
  const seen = new Set(), todo = ['main.js'];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    if (!existsSync(join(base, 'js', f))) continue;
    for (const m of rd('js/' + f).matchAll(/from\s+'\.\/([\w-]+\.js)'/g)) todo.push(m[1]);
  }
  const dead = jsFiles().filter(f => !seen.has(f));
  check('S3 js/ に main.js から届かないファイルがない', dead.length === 0, dead.join(' '));
}

// S4 tests/ に残すのは許可した物だけ
{
  const ok = new Set(['disc-physics.test.mjs', 'physics.test.mjs', 'card-test.html', 'bricks-lab.html', 'm1-render.html', 'm2-flow.html', 'm2-logic.test.mjs',
    'm3-static.test.mjs', 'm3-proj.html', 'm3-err.html', 'm3-stable.json', 'perf.html',
    'm4-static.test.mjs', 'm4-logic.test.mjs', 'm4-flow.html', 'm4-late.html']);
  const extra = readdirSync(join(base, 'tests')).filter(f => !ok.has(f) && !/^m([4-6]|7a2?|7b|8)-[\w.-]+$/.test(f));   // m4-*、m5-*、m6-*、m7a-*、m7a2-*、m7b-*、m8-* は許可
  check('S4 tests/ に許可外のファイルがない', extra.length === 0, extra.join(' '));
}

// S5 安定領域が変わっていない（m3-stable.json の SHA-256 と一致）。M6：card.html と tests/card-test.html は M6 完了時点の内容に固定。
//    src/physics.js・tests/physics.test.mjs・tests/bricks-lab.html は削除予定なので「存在すれば不変」。README.md も存在すれば不変。
//    固定し直す：node tests/m3-static.test.mjs --pin（M6 の最後に 1 回だけ。card.html・card-test.html・README.md と、存在する物のハッシュを書き直す）
{
  const FILES = ['card.html', 'tests/card-test.html', 'README.md', 'src/physics.js', 'tests/physics.test.mjs', 'tests/bricks-lab.html'];
  const sha = f => createHash('sha256').update(readFileSync(join(base, f))).digest('hex');
  if (process.argv.includes('--pin')) {
    const o = {}; for (const f of FILES) if (existsSync(join(base, f))) o[f] = sha(f);
    writeFileSync(join(base, 'tests/m3-stable.json'), JSON.stringify(o, null, 1) + '\n'); console.log('pinned: ' + Object.keys(o).join(' '));
  }
  const ref = JSON.parse(rd('tests/m3-stable.json')), bad = [];
  for (const [f, h] of Object.entries(ref)) if (existsSync(join(base, f)) && sha(f) !== h) bad.push(f);
  check('S5 安定領域が変わっていない（card.html・tests/card-test.html は必須。他は存在すれば）', bad.length === 0 && ['card.html', 'tests/card-test.html'].every(f => f in ref), bad.join(' '));
}

// S6 他社商標 の文字を出さない
{
  const all = ['index.html', 'style.css', ...jsFiles().map(f => 'js/' + f)].map(rd).join('\n');
  check('S6 他社商標 の文字がない', !/Sim[C]ity/i.test(all));
}

// S7 抽選の乱数と保存の既定（m3 で壊していない）
check('S7 order.js は Math.random 不使用／保存キーは crush-bingo-paper-v1', !/Math\.random/.test(rd('js/order.js')) && /crush-bingo-paper-v1/.test(rd('js/save.js')));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
