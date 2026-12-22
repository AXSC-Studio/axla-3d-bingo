// そりが横切る演出の道すじ（時間と位置の計算だけ。DOM・three に依存しない）。長さは世界の単位、画面の中心が原点、上が正。
export const VIEW_H = 7, VIEW_W = VIEW_H * 16 / 9;   // キャンバスに写る範囲
export const SIZE = 1.4;                             // そり全体の大きさ（幅は画面の約 6 割）
const BACK_EDGE = 2.1 * SIZE, FRONT_EDGE = 3.8 * SIZE;   // そりの原点から、後ろの端・前の端まで
export const CROSS = 4.6;                            // 横切る秒数
export const FLASH_AT = 4.35;                        // 全体がきらっと光り始める時刻
export const DURATION = 5.6;                         // 演出全体の秒数

const clamp = v => Math.min(1, Math.max(0, v));

// t 秒のそりの位置と傾き
export function sledAt(t) {
  const u = clamp(t / CROSS), p = u + 0.035 * Math.sin(u * Math.PI * 2);   // 真ん中でわずかにゆっくり（よく見せる）
  const x0 = -VIEW_W / 2 - FRONT_EDGE, x1 = VIEW_W / 2 + BACK_EDGE + 0.6;
  return {
    x: x0 + (x1 - x0) * p,
    y: -0.25 + 0.65 * Math.sin(Math.PI * u) + 0.13 * Math.abs(Math.sin(t * 8.5)),
    roll: 0.09 * Math.cos(Math.PI * u) + 0.015 * Math.sin(t * 8.5),
  };
}

// ダミー画面が消える境目（画面の左端を 0、右端を 1）。そりの後ろ側についていく。終わりは 1 を超える
export const wipeAt = t => (t >= CROSS ? 1.3 : (sledAt(t).x - 0.6 * SIZE + VIEW_W / 2) / VIEW_W);
