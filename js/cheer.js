// お祝いの万歳（純関数）。両手が上がり（arms 0〜1）、ぴょんぴょん跳ねる（hop：世界座標の上向きの高さ）。
export const DURATION = 3.0;     // 秒
const UP = 0.35, HOPS = 2.2, HOP_H = 0.24;   // 手が上がりきる秒、1 秒あたりの跳ねる回数、跳ねの高さ

const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function cheerAt(t) {
  if (t <= 0 || t >= DURATION) return { arms: 0, hop: 0 };
  const arms = Math.min(smooth(t / UP), smooth((DURATION - t) / UP));
  const hop = HOP_H * Math.abs(Math.sin(Math.PI * HOPS * t)) * Math.min(1, t / 0.25, (DURATION - t) / 0.25);
  return { arms, hop };
}
