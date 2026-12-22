// 出た数字の全体表（H キーで開閉）。1〜75 を 15 列 × 5 行に並べる。出た数字はドラム・履歴と同じチップ（drum.js の paintDisc）、まだの数字は空き枠。文字は数字と「/」だけ。
import { paintDisc } from './drum.js';
import { mkCanvas, rng } from './lib.js';

const PX = 192;                        // チップの絵の大きさ
const chips = new Map();               // 数字 → 描いたチップ（1 回だけ描く）
function chip(n) {
  if (!chips.has(n)) {
    const cv = mkCanvas(PX, PX);
    paintDisc(cv.getContext('2d'), PX / 2, PX / 2, PX / 2 - 1, n - 1, rng(31 + n));
    chips.set(n, cv);
  }
  return chips.get(n);
}

export function buildTable(hud) {
  const el = document.createElement('div');
  el.id = 'table'; el.hidden = true;
  const grid = document.createElement('div');
  grid.className = 'grid';
  const cells = [];
  for (let n = 1; n <= 75; n++) {
    const c = document.createElement('span');
    c.dataset.n = n; c.textContent = n;
    grid.appendChild(c); cells.push(c);
  }
  const count = document.createElement('div');
  count.id = 'table-count';
  el.append(grid, count);
  hud.appendChild(el);

  return {
    isOpen: () => !el.hidden,
    open() { el.hidden = false; },
    close() { el.hidden = true; },
    toggle() { el.hidden = !el.hidden; },
    // drawn：出た数字の配列
    update(drawn) {
      const on = new Set(drawn);
      for (const c of cells) {
        const n = +c.dataset.n, out = on.has(n);
        c.classList.toggle('on', out);
        if (out && !c.firstElementChild) c.appendChild(chip(n));
        else if (!out && c.firstElementChild) c.firstElementChild.remove();
      }
      count.textContent = `${drawn.length} / 75`;
    },
  };
}
