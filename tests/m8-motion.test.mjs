// ホスト画面の動き（駆け足の鹿・ろうそく・頂の星）と、全体表のチップがつながっていることの静的な確認。
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert';

const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('炎と星は毎フレーム更新する', () => assert.match(rd('js/main.js'), /desk\.update\(clock\);\s*scenery\.update\(clock\)/));
test('鹿は抽選の演出中（idle 以外）に駆け足をする', () => assert.match(rd('js/main.js'), /deer\.update\(dt, flow\.ui\.phase\(\) !== 'idle', santa\.cheerState\(\)\.active\)/));
test('頂の星のきらめきは 6 秒周期', () => assert.match(rd('js/art-scenery.js'), /TWINKLE_T = 6\b/));
test('全体表のチップはドラムと同じ paintDisc で描く（色を二重に持たない）', () => {
  const t = rd('js/table.js');
  assert.match(t, /import \{ paintDisc \} from '\.\/drum\.js'/);
  assert.doesNotMatch(t, /#[0-9a-f]{6}/i);
});
test('鹿は紙吹雪（C）の間、大喜びで大きく跳ねる', () => assert.match(rd('js/deer.js'), /JOY_HOP \* up/));
