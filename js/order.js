// 抽選の順番。crypto.getRandomValues と棄却法（バイアス無し）、Fisher-Yates。乱数は crypto だけを使う。
const defaultGrv = a => globalThis.crypto.getRandomValues(a);

// 0..n-1 の一様な整数。2^32 を n で割った余りの端（limit 以上）は捨てて引き直す
export function randomBelow(n, grv = defaultGrv) {
  const limit = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  for (;;) {
    grv(a);
    if (a[0] < limit) return a[0] % n;
  }
}

// 1..75 の順列
export function shuffle75(grv = defaultGrv) {
  const a = Array.from({ length: 75 }, (_, i) => i + 1);
  for (let i = 74; i > 0; i--) {
    const j = randomBelow(i + 1, grv);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
