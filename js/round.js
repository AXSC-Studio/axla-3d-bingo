// 回の番号。抽選を最初から始めるたびに変わり、QR の URL（card.html?g=…）に載る。参加者のカードは、番号が変われば新しくなる。
const KEY = 'crush-bingo-round';

export function newRound(storage) {
  const id = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  try { storage.setItem(KEY, id); } catch { /* 保存できなくても抽選は続ける */ }
  return id;
}

export function getRound(storage) {
  try { const v = storage.getItem(KEY); if (/^[a-z0-9]{1,12}$/.test(v || '')) return v; } catch { /* 同上 */ }
  return newRound(storage);
}
