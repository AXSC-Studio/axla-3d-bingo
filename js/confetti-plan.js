// 紙吹雪の計画（純関数。three にも DOM にも触れない）。confettiAt(i, t) は紙片 i の、t 秒後の姿。同じ (i, t) は同じ結果。
// 座標は画面の正規化：x は -1（左端）〜1（右端）、y は 1（上端）〜-1（下端）。左右の黒い余白も含む全画面。
export const COUNT = 700;
export const DURATION = 7;         // 秒。これを過ぎたら 1 枚も生きていない

const PALETTE = [                  // 赤・金・緑・白・パステル
  '#d42a36', '#c4202e', '#f3c13a', '#e7a82a', '#2f9e5b', '#1f7a45', '#ffffff', '#fdf3df',
  '#e8a9bd', '#a9dcc0', '#a6c8e6', '#c8b6e6',
];

// 紙片ごとの決まった値（乱数は固定の種から）
function build() {
  let s = 20261223;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return Array.from({ length: COUNT }, (_, i) => ({
    x0: -1.08 + r() * 2.16,
    y0: 0.92 + r() * 1.25,                      // 上端のすぐ内側〜外から降り始める
    v: 0.24 + r() * 0.3,                        // 落ちる速さ（画面の半分の高さ / 秒）
    ax: 0.03 + r() * 0.07, wx: 1.6 + r() * 2.2, px: r() * 6.283,   // 横のゆれ：振れ幅・速さ・位相
    drift: (r() - 0.5) * 0.12,                  // 横へ流れる
    rot0: r() * 6.283, wr: (3 + r() * 6) * (r() < 0.5 ? -1 : 1),   // 回る速さ（rad/s）
    flipW: 3 + r() * 5, flipP: r() * 6.283,     // ひらひら裏返る速さ・位相
    size: 0.016 + r() * 0.014,
    color: PALETTE[i % PALETTE.length],
    shape: i % 5 < 3 ? 'rect' : 'circle',       // 長方形 6 : 円 4
  }));
}
const PIECES = build();

export function confettiAt(i, t) {
  const p = PIECES[i];
  const x = p.x0 + p.drift * t + p.ax * Math.sin(p.wx * t + p.px);
  const y = p.y0 - p.v * t - 0.008 * Math.sin(p.wx * 1.7 * t + p.px);
  return { alive: t >= 0 && t < DURATION, x, y, rot: p.rot0 + p.wr * t, size: p.size, color: p.color, shape: p.shape, flip: Math.cos(p.flipW * t + p.flipP) };
}
