// 共通の小道具（全部品が使う）
import * as THREE from 'three';
export { THREE };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const easeInOut = t => (t = clamp(t)) < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutBack = (t, s = 1.5) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  return c;
}
// 紙の寸法（世界座標）。机は y=0、手前が +z、奥の壁（表紙の付け根）は z=-3.5
export const CARD = { W: 15, D: 8.4, BACK_Z: -3.5, BASE_TOP: 0.12 };
