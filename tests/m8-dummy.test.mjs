// Run: node tests/m8-dummy.test.mjs
// ダミーモード（Shift+D）と、そりで本物に戻る演出（ダミー中の Shift+R）。記録・確認画面・モードの保存を、DOM のまねで確かめる。
import { readFileSync } from 'node:fs';
import { sledAt, wipeAt, CROSS, DURATION, VIEW_W } from '../js/flight.js';
import { createGame } from '../js/game.js';
import { KEY } from '../js/save.js';

let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const src = f => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');

check('1 そりは画面の外（左）から入り、外（右）へ抜ける', sledAt(0).x < -VIEW_W / 2 - 3 && sledAt(CROSS).x > VIEW_W / 2 + 2);
check('2 拭き取りの境目は、左の外から右の外まで戻らずに進む', (() => { let p = -9; for (let t = 0; t <= DURATION; t += 0.05) { const w = wipeAt(t); if (w < p) return false; p = w; } return wipeAt(0) < 0 && p > 1.03; })());
check('3 演出は 4〜6 秒', CROSS >= 4 && CROSS <= 5 && DURATION <= 6);

// dummy.js を、そり・光を偽物にして読み込む
const stub = 'export const buildSleigh = () => ({ draw() {}, hide() {} }); export const buildMagic = () => ({ draw() {}, hide() {} });';
const url = s => 'data:text/javascript,' + encodeURIComponent(s);
const code = src('dummy.js').replace(/'\.\/(sleigh|magic)\.js'/g, `'${url(stub)}'`).replace("'./flight.js'", `'${new URL('../js/flight.js', import.meta.url).href}'`);
const { buildDummy } = await import(url(code));

const el = () => ({ children: [], style: {}, hidden: false, classList: { toggle() {} }, appendChild(c) { this.children.push(c); return c; }, replaceChildren() {}, addEventListener(t, f) { this['on_' + t] = f; }, getContext: () => ({ drawImage() {} }), querySelector: () => ({ width: 1, height: 1 }) });
globalThis.document = { createElement: el, getElementById: el };
const store = m => ({ getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } });
const calls = [];
const sound = Object.fromEntries(['setDummy', 'beep', 'sleigh', 'unlock'].map(k => [k, (...a) => calls.push([k, ...a])]));
const press = (d, code, shiftKey = false) => d.key({ code, shiftKey, preventDefault() {} });

const mem = {}, storage = store(mem);
const game = createGame({ storage });
game.draw(); game.finish();
let left = 0;
const hud = el();
const d = buildDummy(hud, { game, storage, sound, leave: () => left++, mute() {} });
check('4 はじめは通常モード', !d.active() && !d.asking());

const before = mem[KEY];
d.ask();
check('5 Shift+D の確認が開く。Esc で閉じて通常のまま', (() => { const open = d.asking(); d.askKey({ code: 'Escape' }); return open && !d.asking() && !d.active(); })());
const ask = hud.children[0], yes = ask.children[1].children[1];
d.ask(); yes.on_click();
check('6 「はい」でダミー。記録は変わらず、BGM を止める', d.active() && mem[KEY] === before && calls.some(c => c[0] === 'setDummy' && c[1] === true));
const again = buildDummy(el(), { game, storage, sound, leave() {}, mute() {} });
check('7 再読み込みしてもダミーのまま', again.active());

press(d, 'Space'); press(d, 'Space');
for (let i = 0; i < 80; i++) d.update(0.02);
check('8 ダミー中の抽選は本物の記録に 1 個だけ足す（二重抽選なし）', game.drawn.length === 2 && !game.busy);
press(d, 'Backspace');
check('9 Backspace で取り消し', game.drawn.length === 1);

press(d, 'KeyR');
check('10 Shift なしの R では何も起きない', !d.returning());
const kept = mem[KEY];
press(d, 'KeyR', true);
press(d, 'KeyR', true); press(d, 'Space'); press(d, 'Backspace');
check('11 Shift+R で演出。記録は消えず、演出中の操作は無視（active のままなのでリセット確認は開かない）', d.returning() && d.active() && mem[KEY] === kept && left === 1 && calls.filter(c => c[0] === 'sleigh').length === 1);
for (let i = 0; i < 400; i++) d.update(0.02);
check('12 演出のあとは通常モード（保存も通常、BGM が戻る）', !d.active() && !d.returning() && !('crush-bingo-dummy' in mem) && calls.at(-1)[0] === 'setDummy' && calls.at(-1)[1] === false && mem[KEY] === kept);

const ui = src('ui.js');
check('13 ui.js：リセット確認は askReset からだけ開き、ダミー中は開かない', (ui.match(/resetUi\.open\(/g) || []).length === 1 && /const askReset[^\n]*!dummy\.active\(\)[^\n]*resetUi\.open/.test(ui) && ui.indexOf('if (dummy.active())') < ui.indexOf("e.code === 'KeyR'"));
check('14 ui.js：Shift+D は e.code で判定。D 単独（デバッグ）とは別', /'KeyD' && e\.shiftKey/.test(ui) && /'KeyD' && plain\(e\)/.test(ui));

console.log(failed ? `\nFAILED ${failed}` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
