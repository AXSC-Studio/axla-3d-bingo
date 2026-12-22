// 抽選の状態。順番（order）と出た個数（n）だけが本体。抽選した瞬間に保存する。
import { shuffle75 } from './order.js';
import { load, save } from './save.js';

export function createGame({ storage, grv } = {}) {
  let order, n = 0, busy = false;
  const start = () => { order = shuffle75(grv); n = 0; busy = false; save(storage, order, n); };
  const saved = load(storage);
  if (saved) { order = saved.order; n = saved.n; } else start();

  return {
    get order() { return order.slice(); },
    get drawn() { return order.slice(0, n); },
    get busy() { return busy; },
    get done() { return n === 75; },
    draw() {
      if (busy || n === 75) return null;
      const v = order[n++];
      busy = true;
      save(storage, order, n);
      return v;
    },
    finish() { busy = false; },
    // 直前の抽選を取り消す（取り消した数字を返す。順番は変えないので、次の抽選で同じ数字が出る）
    undo() {
      if (busy || n === 0) return null;
      n--;
      save(storage, order, n);
      return order[n];
    },
    // 出た個数を k にする（デバッグ用）
    setCount(k) {
      if (busy || !Number.isInteger(k) || k < 0 || k > 75) return false;
      n = k;
      save(storage, order, n);
      return true;
    },
    reset() { start(); },
    remaining() { const s = new Set(order.slice(0, n)); return order.filter(v => !s.has(v)).sort((a, b) => a - b); },
    history(k = 10) { return order.slice(Math.max(0, n - k), n); },
  };
}
