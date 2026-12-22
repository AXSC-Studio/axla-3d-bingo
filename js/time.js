// ホリデーカードの time.js（原作の動きの式）から、開いた静止の姿勢（t=5.5 秒、330 コマ目）だけを取り出したもの。
// 開閉・そり・トナカイのループは使わない。POSE は一度だけ計算する定数。
export const BASE_TOP = 0.12, HINGE_Y = 0.62, BACK_Z = -3.5;
const RAD = Math.PI / 180, Q = Math.PI / 2;
const sat = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const u = sat((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const ease = u => (u = sat(u)) < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
const spring = d => (d <= 0 || d >= 1.2 ? 0 : Math.sin(14.4 * d) * Math.exp(-4.5 * d) * (1 - smooth(0.8, 1.2, d)));
const pOf = t => (t < 0.8 ? 0 : t < 3.2 ? (t - 0.8) / 2.4 : t < 8 ? 1 : t < 9.6 ? 1 - (t - 8) / 1.6 : 0);
const atP = q => 0.8 + 2.4 * q;

export const LAYERS = [
  { name: 'back', z: -3.1, follow: 0.90, a: 0.20, b: 0.50, bounce: 0.8, lift: 0.28 },
  { name: 'mid', z: -2.4, follow: 0.78, a: 0.27, b: 0.59, bounce: 1.0, lift: 0.21 },
  { name: 'near', z: -1.7, follow: 0.66, a: 0.34, b: 0.69, bounce: 1.0, lift: 0.14 },
  { name: 'front', z: -0.34, follow: 0.54, a: 0.42, b: 0.79, bounce: 1.1, lift: 0.07 },
];

function angles(t) {
  const p = pOf(t);
  const theta = (ease(p / 0.55) + 0.035 * spring(t - atP(0.55))) * Q;
  let prev = theta;
  const layers = LAYERS.map(L => {
    let phi = lerp(L.follow * Math.min(theta, Q), Q, ease((p - L.a) / (L.b - L.a))) - 0.075 * L.bounce * Math.abs(spring(t - atP(L.b))) * Q;
    phi = Math.max(0, Math.min(phi, prev));
    prev = phi;
    const rise = sat(phi / Q);
    return { phi, rise, y: BASE_TOP + (1 - rise) * L.lift, sz: lerp(0.12, 1, smooth(0.1, 0.8, rise)) };
  });
  return { p, theta, layers };
}

// 層 i の面の座標（x、面に沿った高さ s、表向き ze）→ 世界
export function layerPoint(a, i, x, s, ze = 0) {
  const L = a.layers[i], z = ze * L.sz;
  return [x, L.y + s * Math.sin(L.phi) - z * Math.cos(L.phi), LAYERS[i].z + s * Math.cos(L.phi) + z * Math.sin(L.phi)];
}

// カメラは真正面（左右の角度 0）で固定。見下ろしは浅い
const OPEN = { el: 11, dist: 23.75, target: [0, 3.93, 0.053] };

function pose(t) {
  const a = angles(t);
  const zoom = 1 - 0.012 * smooth(3.4, 5.0, t) * (1 - smooth(7.0, 8.0, t));
  return {
    t, ...a,
    sleeve: 20 * RAD * smooth(0.75, 1, a.layers[0].rise),
    camera: {
      k: 1,
      az: 0,
      el: OPEN.el * RAD,
      dist: OPEN.dist * zoom,
      target: OPEN.target,
    },
    lights: { k: 1, key: 3.9, env: 0.5, inner: 5.5, rise: 0, santa: 1.6 },
  };
}

export const POSE = pose(330 / 60);
