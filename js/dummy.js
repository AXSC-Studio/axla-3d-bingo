// ダミーモード：「AI がささっと作った」ふうの画面を、本物の上に重ねる（3D は裏で動いたまま）。抽選の記録は本物と同じ。
// Shift+D で確認 → ダミー。ダミー中の Shift+R で、そりが横切って本物の画面に戻る（記録は消さない）。再読み込みしてもモードは残る。
import { buildSleigh } from './sleigh.js';
import { buildMagic } from './magic.js';
import { sledAt, wipeAt, DURATION } from './flight.js';

const DUMMY_KEY = 'crush-bingo-dummy';
const SPIN = 1.1;                       // ぐるぐるの秒数
const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899'];

const make = (parent, tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
};

// game：抽選の状態。leave：本物の画面の 3D を記録に合わせる。mute：M キー
export function buildDummy(hud, { game, storage, sound, leave, mute }) {
  // 確認（Shift+D）。見た目はリセットの確認と同じ
  const ask = make(hud, 'div');
  ask.id = 'todummy'; ask.hidden = true;
  make(make(ask, 'div'), 'p', '', 'ダミーモードに戻しますか？');
  const row = make(ask, 'div', 'row');
  const no = make(row, 'button', '', 'キャンセル'), yes = make(row, 'button', 'go', 'はい');
  no.type = yes.type = 'button';

  const screen = make(hud, 'div');
  screen.id = 'dummy'; screen.hidden = true;
  const side = make(screen, 'div', 'card d-side');
  const qrBox = make(side, 'canvas', 'd-qr');
  if (!hud.querySelector('#sponsor')?.hidden) {       // スポンサー欄は、本物の画面で出している会だけ
    make(side, 'div', 'd-label', 'Sponsor');
    for (const [src, alt] of [['donuts', 'DONUTS'], ['kota', 'KOTA']]) {
      const img = make(make(side, 'div', 'd-logo'), 'img');
      img.src = `assets/sponsors/${src}.png`; img.alt = alt;
    }
  }
  make(screen, 'h1', '', '🎄 Christmas Bingo 🎄');
  make(screen, 'div', 'd-moon', '🌙');
  const left = make(screen, 'div', 'card d-left');
  make(left, 'span', '', '🦌'); make(left, 'span', '', '🎁');
  const balls = make(make(screen, 'div', 'd-wheel'), 'div', 'd-balls');
  const right = make(screen, 'div', 'card d-right');
  make(right, 'span', '', '🐥');
  const big = make(right, 'b');
  const recent = make(screen, 'div', 'card d-recent');
  make(screen, 'button', 'd-draw', '🎲 抽選する（Space）').type = 'button';
  const table = make(screen, 'div', 'card d-table');
  table.hidden = true;
  const grid = make(table, 'div', 'd-grid');
  const cells = Array.from({ length: 75 }, (_, i) => make(grid, 'span', '', i + 1));
  const count = make(table, 'p');

  let on = false, spin = null, show = null, sleigh = null, magic = null;   // spin：抽選中 { pool, t, step }。show：戻る演出の秒

  const ball = n => { const s = document.createElement('span'); s.textContent = n; s.style.background = COLORS[n % COLORS.length]; return s; };
  // 残っている数字を、丸の中に渦の形で並べる
  function refresh() {
    const drawn = game.drawn, rest = game.remaining(), R = 45;
    balls.replaceChildren(...rest.map((n, i) => {
      const s = ball(n), r = R * Math.sqrt((i + 0.6) / rest.length), a = i * 2.39996;
      s.style.left = `${50 + r * Math.cos(a)}%`; s.style.top = `${50 + r * Math.sin(a)}%`;
      return s;
    }));
    big.textContent = drawn.length ? drawn[drawn.length - 1] : '？';
    recent.replaceChildren(...game.history(10).map(ball));
    cells.forEach((cell, i) => cell.classList.toggle('on', drawn.includes(i + 1)));
    count.textContent = `${drawn.length} / 75`;
  }

  const remember = v => { try { if (v) storage.setItem(DUMMY_KEY, '1'); else storage.removeItem(DUMMY_KEY); } catch { /* 保存できなくても切り替える */ } };
  // そりは作るのに少し時間がかかるので、ダミーに入ったときに用意しておく
  function prepare() {
    if (sleigh) return;
    magic = buildMagic(hud);
    sleigh = buildSleigh(hud);
    sleigh.draw(0, 0, sledAt(0).x, 0, 0); sleigh.hide();
  }

  function enter() {
    on = true;
    remember(true);
    sound.setDummy(true);
    const real = hud.querySelector('#qr canvas');
    qrBox.width = real.width; qrBox.height = real.height;
    qrBox.getContext('2d').drawImage(real, 0, 0);
    table.hidden = true;
    screen.style.maskImage = '';
    screen.hidden = false;
    refresh();
    document.getElementById('loading').hidden = true;     // 再読み込みのときも、本物の読み込み表示を見せない
    setTimeout(prepare, 50);
  }

  function draw() {
    if (spin || show !== null || !table.hidden) return;
    const n = game.draw();
    if (n === null) return;
    spin = { t: 0, step: -1, pool: [n, ...game.remaining()] };
    sound.beep();
  }

  function comeBack() {
    if (spin || show !== null) return;
    prepare();
    show = 0;
    table.hidden = true;
    remember(false);
    leave();                              // 裏の 3D を、ダミー中の抽選に合わせておく
    sound.sleigh(DURATION);
  }

  no.addEventListener('click', () => { ask.hidden = true; });
  yes.addEventListener('click', () => { ask.hidden = true; enter(); });
  screen.addEventListener('click', () => { sound.unlock(); draw(); });

  const plain = e => !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);

  function update(dt) {
    if (spin) {
      spin.t += dt;
      const step = Math.floor(spin.t / 0.07);
      if (spin.t >= SPIN) {
        game.finish(); spin = null;
        balls.style.transform = '';
        refresh();
        sound.beep(true);
      } else {
        balls.style.transform = `rotate(${spin.t * 900}deg)`;
        if (step !== spin.step) { spin.step = step; big.textContent = spin.pool[(step * 7) % spin.pool.length]; }
      }
    }
    if (show === null) return;
    show += dt;
    if (show >= DURATION) {
      show = null; on = false;
      screen.hidden = true;
      sleigh.hide(); magic.hide();
      sound.setDummy(false);
      return;
    }
    const x = wipeAt(show) * 100;
    screen.style.maskImage = `linear-gradient(90deg, transparent ${x - 3}%, #000 ${x + 3}%)`;
    magic.draw(show);
    const s = sledAt(show);
    sleigh.draw(show, dt, s.x, s.y, s.roll);
  }

  try { if (storage.getItem(DUMMY_KEY) === '1') enter(); } catch { /* 読めなければ通常モード */ }

  return {
    active: () => on,
    returning: () => show !== null,
    asking: () => !ask.hidden,
    ask() { ask.hidden = false; },
    askKey(e) { if (e.code === 'Escape') ask.hidden = true; },
    // ダミー中のキー。戻る演出の間は何も受けない
    key(e) {
      if (e.code === 'Space' || e.code === 'Backspace') e.preventDefault();
      if (e.repeat || show !== null) return;
      if (e.code === 'Space') draw();
      else if (e.code === 'Backspace') { if (!spin && game.undo() !== null) refresh(); }
      else if (e.code === 'KeyH' && plain(e)) { if (!spin) table.hidden = !table.hidden; }
      else if (e.code === 'Escape') table.hidden = true;
      else if (e.code === 'KeyM' && plain(e)) mute();
      else if (e.code === 'KeyR' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) comeBack();
    },
    update,
  };
}
