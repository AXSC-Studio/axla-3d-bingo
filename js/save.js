// 出た数字の保存（localStorage）。形は {"v":1,"order":[75 個の順列],"n":出た個数}。壊れた保存は無視（null）。
export const KEY = 'crush-bingo-paper-v1';

const isPerm = a => Array.isArray(a) && a.length === 75 && a.every(v => Number.isInteger(v) && v >= 1 && v <= 75) && new Set(a).size === 75;

export function load(storage) {
  try {
    const raw = storage.getItem(KEY);
    if (raw == null) return null;
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !isPerm(d.order) || !Number.isInteger(d.n) || d.n < 0 || d.n > 75) return null;
    return { order: d.order, n: d.n };
  } catch { return null; }
}

export function save(storage, order, n) {
  try { storage.setItem(KEY, JSON.stringify({ v: 1, order, n })); } catch { /* 保存できなくても抽選は続ける */ }
}

export function clear(storage) {
  try { storage.removeItem(KEY); } catch { /* 同上 */ }
}
