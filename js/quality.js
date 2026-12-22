// 描画の細かさ。第一原理：キャンバスの内部の幅が、画面に出る物理ピクセル数（CSS の幅 × devicePixelRatio）より小さいと、必ず引き伸ばされてぼやける。
// だから ss（1920 を 1 とした倍率）は、まず窓に合わせる（fitSs）。重いときは、土台の解像度より先に重い効果（level 0〜3）を軽くし、それでも重いときだけ ss を下げる。
// 余裕が出たら、ss を先に戻し、効果はあとから戻す。
export const WARMUP_FRAMES = 30;       // 起動直後の、シェーダーのコンパイルなどで遅い数フレームは、重さの証拠にしない
export const CAP = 5120;               // キャンバスの内部の幅の上限（px）。GPU のメモリで決めた
const MAX_LEVEL = 3;
const DOWN_FPS = 30, UP_FPS = 55;
const SS_DOWN_FPS = 20;         // 解像度（ss）を下げる境目。30〜20 fps の「少し重い」では効果だけを軽くし、ぼやけさせない。20 fps 未満の本当に重いときだけ ss を下げる      // 下げる・戻す境目。戻す境目を高くして、往復しないようにする

// 窓（CSS px）と dpr から、内部の幅が表示される物理ピクセルに等しくなる ss。表示は 16:9 を窓に収めた大きさ
export function fitSs({ winW, winH, dpr, cap = CAP }) {
  return Math.min(Math.min(winW, winH * 16 / 9) * dpr, cap) / 1920;
}

// 重い（fps < 30）とき：効果を 1 段軽くする。軽くしきっても 20 fps 未満のときだけ ss を 0.1 下げる（下限は min(fit, 1)）。変わらなければ同じ q を返す
export function nextQuality(q, fps, fit) {
  if (fps >= DOWN_FPS) return q;
  if (q.level < MAX_LEVEL) return { ss: q.ss, level: q.level + 1 };
  if (fps >= SS_DOWN_FPS) return q;
  const floor = Math.min(fit, 1);
  return q.ss > floor ? { ss: Math.max(floor, +(q.ss - 0.1).toFixed(3)), level: q.level } : q;
}

// 余裕（fps ≥ 55）があるとき：ss を fit まで 0.1 ずつ戻し、そのあと効果を 1 段ずつ戻す。変わらなければ同じ q を返す
export function upQuality(q, fps, fit) {
  if (fps < UP_FPS) return q;
  if (q.ss < fit) return { ss: Math.min(fit, +(q.ss + 0.1).toFixed(3)), level: q.level };
  return q.level > 0 ? { ss: q.ss, level: q.level - 1 } : q;
}
