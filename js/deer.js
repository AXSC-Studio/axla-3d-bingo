// 鹿 1 頭（ホリデーカードの art-santa.js にある、手前の 1 頭を写したもの）。手綱・そり・荷物は付けない。左手前のプレゼントのそばに立ち、ごく小さく呼吸する。抽選の演出中はその場で駆け足をする。
// 座標の約束はサンタと同じ（絵は 1 = 世界 0.01、下が正）。紙は cut.js の厚紙（santa.js の sheet・part）。
import { THREE } from './lib.js';
import { put } from './put.js';
import { P, fill, line, oval, dot, poly, lin, rad, clipped, speckle, furPath, sheet, part, GOLD, GOLD_L, INK } from './santa.js';

const TONE = { body: ['#c78a4e', '#a86a38', '#7c4a24'], belly: ['#fbeacb', '#dcc095'], leg: ['#7a4c2a', '#4a2c16'], ear: '#f0a58c', rim: GOLD_L };
const FEET_Y = 1.0, MID_X = 3.0;       // 蹄の高さと、体の中心の x（絵の座標を世界に直したもの）
const BREATH_A = 0.014, BREATH_T = 3.4; // 呼吸：縦の伸び縮み（比）と周期（秒）
const STRIDE = 2.3;                      // 抽選中の駆け足：1 秒の歩数（左右ひと組で 1）
const HOP = 0.3, KICK = 0.5, SHAKE = 0.22;   // 跳ねる高さ（世界の長さ）・脚の振り（rad）・頭の振り（rad）
const JOY = 2.2, JOY_HOP = 0.95, JOY_REAR = 0.2, JOY_KICK = 0.9;   // 大喜び（紙吹雪の間）：1 秒の跳ねる回数・高さ・上体の起こし（rad）・前脚の振り上げ（rad）
const NECK = [3.55, 0.3];                // 頭を振る軸（首の上）

// 脚 4 本。付け根が軸。[付け根 x,y, 膝 x,y, ひづめ x,y, 太さ]
function legs(carrier, id, lv, list, x, y) {
  const g = part(carrier, id, lv, x, y);
  return list.map(([hx, hy, kx, ky, fx, fy, w], i) => {
    const hip = new THREE.Group();
    hip.userData.at = [hx / 100, -hy / 100];
    hip.position.set(hx / 100 - x, -hy / 100 - y, i * 0.003);
    g.add(hip);
    const thigh = `M ${hx} ${hy} Q ${(hx + kx) / 2} ${(hy + ky) / 2 + 2} ${kx} ${ky}`, shin = `M ${kx} ${ky} L ${fx} ${fy}`;
    const a = Math.atan2(fy - ky, fx - kx), cs = Math.cos(a), sn = Math.sin(a);
    const hoof = poly([[fx - sn * 5.6, fy + cs * 5.6], [fx + sn * 5.6, fy - cs * 5.6],
      [fx + cs * 11 + sn * 7.4, fy + sn * 11 - cs * 7.4], [fx + cs * 11 - sn * 7.4, fy + sn * 11 + cs * 7.4]]);
    const xs = [hx, kx, fx], ys = [hy, ky, fy];
    sheet(hip, [Math.min(...xs) - 20, Math.min(...ys) - 20, Math.max(...xs) + 20, Math.max(...ys) + 20], c => {
      line(c, thigh, TONE.leg[0], w * 1.5);
      line(c, shin, TONE.leg[0], w);
      dot(c, kx, ky, w * 0.62, TONE.leg[0]);
      line(c, shin, TONE.leg[1], w * 0.36);
      c.save(); c.translate(-1, -2.6); line(c, thigh, 'rgba(255,214,160,.4)', 2.6); c.restore();
      fill(c, hoof, INK);
      line(c, `M ${fx - sn * 5} ${fy + cs * 5} L ${fx + sn * 5} ${fy - cs * 5}`, '#f1dcb8', 2.6);
    }, { thick: 0.035, edge: '#e3c59a', res: 2.2 });
    return hip;
  });
}

// 胴と首。腹の明るい紙を 1 枚重ねる
function body(carrier, id, lv, shape, backLine, belly, box, seed) {
  const g = part(carrier, id, lv);
  sheet(g, box, c => {
    fill(c, shape, lin(c, box[0], box[1], box[0] + 40, box[3], [[0, TONE.body[0]], [0.45, TONE.body[1]], [1, TONE.body[2]]]));
    speckle(c, shape, box, seed, { n: Math.round((box[2] - box[0]) * (box[3] - box[1]) * 0.07), light: 'rgba(255,226,180,.24)', dark: 'rgba(60,28,6,.22)', len: 4, w: 0.8 });
    clipped(c, shape, () => {
      c.save(); c.filter = 'blur(6px)';
      line(c, shape, 'rgba(70,32,8,.4)', 12);
      c.restore();
      c.save(); c.translate(0, 4.5); line(c, backLine, TONE.rim, 4); c.restore();   // 背の月明かり
    });
  }, { thick: 0.05, edge: '#eed2a8', res: 2.2 });
  sheet(g, box, c => {
    clipped(c, shape, () => {
      fill(c, belly, lin(c, 0, box[1] + (box[3] - box[1]) * 0.45, 0, box[3], [[0, TONE.belly[0]], [1, TONE.belly[1]]]));
      speckle(c, belly, box, seed + 1, { n: 160, light: 'rgba(255,255,240,.4)', dark: 'rgba(130,90,40,.2)', len: 4 });
    });
  }, { thick: 0.012, edge: '#fff1d6', res: 2.2, z: 0.012 });
}

// 枝角 1 本分：幹 1 本と枝 3 本。(x, y) は付け根、s は左右の向き
const antler = (x, y, s, k = 1) => {
  const q = (dx, dy) => `${x + s * dx * k} ${y + dy * k}`;
  return [
    [`M ${q(0, 0)} C ${q(2, -20)} ${q(10, -40)} ${q(28, -52)}`, 8 * k],
    [`M ${q(3, -18)} C ${q(14, -20)} ${q(24, -26)} ${q(28, -34)}`, 6 * k],
    [`M ${q(9, -35)} C ${q(4, -44)} ${q(3, -50)} ${q(6, -58)}`, 6 * k],
    [`M ${q(20, -47)} C ${q(28, -46)} ${q(34, -48)} ${q(40, -54)}`, 5 * k],
  ];
};
function antlers(carrier, id, lv, list, box) {
  const g = part(carrier, id, lv);
  const strokes = (c, color) => { for (const [d, w] of list) line(c, d, color, w); };
  sheet(g, box, c => {
    strokes(c, GOLD);
    c.save(); c.translate(-1.2, -1.2); for (const [d, w] of list) line(c, d, '#fff1c0', w * 0.22); c.restore();
  }, { thick: 0.035, edge: '#f2d589', res: 2.4, foil: c => strokes(c, '#000') });
  return g;
}

// 頭（丸）と口先の別の紙
function head(carrier, id, lv, cx, cy, r) {
  const g = part(carrier, id, lv), k = r / 43;
  const shape = P(`M ${cx - r} ${cy - 4 * k} C ${cx - r} ${cy - r * 1.2} ${cx + r * 0.75} ${cy - r * 1.25} ${cx + r * 0.95} ${cy - r * 0.2} C ${cx + r * 1.12} ${cy + r * 0.55} ${cx + r * 0.55} ${cy + r} ${cx - r * 0.1} ${cy + r} C ${cx - r * 0.7} ${cy + r} ${cx - r} ${cy + r * 0.55} ${cx - r} ${cy - 4 * k} Z`);
  sheet(g, [cx - r - 8, cy - r - 14, cx + r + 10, cy + r + 4], c => {
    fill(c, shape, rad(c, cx - r * 0.35, cy - r * 0.4, 3, cx, cy, r * 1.3, [[0, TONE.body[0]], [0.5, TONE.body[1]], [1, TONE.body[2]]]));
    speckle(c, shape, [cx - r, cy - r, cx + r, cy + r], 142, { n: Math.round(r * r * 0.22), light: 'rgba(255,226,180,.24)', dark: 'rgba(60,28,6,.2)', len: 3.4 });
    for (const [dx, dy, a] of [[-6, -34, -0.3], [1, -36, 0.1], [8, -34, 0.5]]) line(c, `M ${cx + dx * k} ${cy + dy * k} q ${a * 14 * k} ${-12 * k} ${a * 20 * k + 3} ${-10 * k}`, TONE.body[0], 4.4 * k);   // 額の毛
  }, { thick: 0.06, edge: '#eed2a8', res: 2.4 });
  const mx = cx + r * 0.46, my = cy + r * 0.36, muzzle = oval(mx, my, r * 0.68, r * 0.52, -0.14);
  sheet(g, [mx - r * 0.78, my - r * 0.66, mx + r * 0.78, my + r * 0.66], c => {
    fill(c, muzzle, rad(c, mx - 6 * k, my - 8 * k, 2, mx, my, r * 0.75, [[0, '#fff0d4'], [0.65, TONE.belly[0]], [1, TONE.belly[1]]]));
    speckle(c, muzzle, [mx - r * 0.7, my - r * 0.5, mx + r * 0.7, my + r * 0.5], 143, { n: 70, len: 2 });
    line(c, `M ${mx - 9 * k} ${my + 7 * k} q ${9 * k} ${11 * k} ${22 * k} ${2 * k}`, '#6a3a1c', 2.8 * k);
    fill(c, `M ${mx - 3 * k} ${my + 12 * k} q ${6 * k} ${10 * k} ${13 * k} ${-1 * k} q ${-7 * k} ${3 * k} ${-13 * k} ${1 * k} Z`, '#e8737a');
  }, { thick: 0.014, edge: '#fff1d6', res: 2.6, z: 0.018 });
  return g;
}

// 葉の形の耳
function ear(c, x, y, len, ang) {
  c.save();
  c.translate(x, y); c.rotate(ang);
  const out = `M 0 0 C ${len * 0.25} ${-len * 0.44} ${len * 0.75} ${-len * 0.36} ${len} 0 C ${len * 0.75} ${len * 0.3} ${len * 0.25} ${len * 0.34} 0 0 Z`;
  const inn = `M ${len * 0.18} 0 C ${len * 0.36} ${-len * 0.23} ${len * 0.66} ${-len * 0.2} ${len * 0.86} 0 C ${len * 0.66} ${len * 0.16} ${len * 0.36} ${len * 0.18} ${len * 0.18} 0 Z`;
  fill(c, out, TONE.body[1]);
  line(c, out, 'rgba(60,28,6,.45)', 1.2);
  fill(c, inn, TONE.ear);
  c.restore();
}

// layer の (x, y) に蹄を置いて立てる。k は大きさ。呼吸・駆け足・大喜びは update(dt, running, joyful) で動く
export function buildDeer(layer, { x = 0, y = 0, k = 1 } = {}) {
  const root = new THREE.Group();          // 蹄の中央が原点。呼吸の伸び縮みはここを軸にする
  root.name = 'deer';
  const carrier = new THREE.Group();       // 絵の座標系（蹄が y = -FEET_Y）
  carrier.position.set(-MID_X, FEET_Y, 0);
  root.add(carrier);

  const hips = legs(carrier, 'D01', 0, [
    [242, 40, 222, 70, 200, 88, 13], [264, 46, 252, 78, 228, 96, 13],
    [330, 44, 356, 70, 362, 98, 13], [352, 34, 382, 46, 398, 72, 13],
  ], 3.01, -1.15);
  body(carrier, 'D02', 1,
    P('M 222 16 C 218 -20 250 -40 286 -34 C 310 -30 324 -34 336 -52 C 344 -66 372 -62 374 -44 C 372 -20 372 4 362 30 C 350 58 318 66 282 64 C 244 66 224 46 222 16 Z'),
    'M 224 0 C 232 -30 258 -40 286 -34 C 310 -30 324 -34 336 -52',
    P('M 244 46 C 262 28 312 34 338 14 C 346 0 358 -6 366 0 C 366 22 358 46 342 56 C 318 68 266 68 248 56 C 242 52 240 50 244 46 Z'),
    [214, -68, 378, 70], 401);
  const horns = antlers(carrier, 'D03', 2, [...antler(352, -80, -1, 1.02), ...antler(378, -82, 1, 0.84)], [304, -154, 420, -72]);
  const face = head(carrier, 'D04', 3, 368, -49, 42);

  // 耳と目と、しっぽ
  const feat = part(carrier, 'D05', 4);
  sheet(feat, [296, -100, 426, -52], c => { ear(c, 336, -76, 34, Math.PI + 0.34); ear(c, 392, -78, 30, -0.5); }, { thick: 0.035, edge: '#eed2a8', res: 2.6 });
  sheet(feat, [338, -74, 400, -36], c => {
    for (const [ex, ey, rx] of [[355, -55, 7.6], [384, -58, 7]]) {
      dot(c, ex, ey, rx, INK, rx * 1.22);
      dot(c, ex + 2.2, ey - 3.4, rx * 0.4, '#ffffff');
      dot(c, ex - 2.6, ey + 3.6, rx * 0.2, 'rgba(255,255,255,.9)');
    }
    line(c, 'M 349 -63 L 344 -67', INK, 2.2);
    line(c, 'M 390 -66 L 395 -70', INK, 2.2);
  }, { thick: 0.014, edge: '#3a2c24', res: 3.4, z: 0.006 });
  const tail = furPath([[229, -13, 7.5], [221, -19, 8.5], [215, -28, 7.5], [212, -37, 5.5]], 431, 1.1);
  const rear = part(carrier, 'D06', 4, 2.29, 0.13);      // しっぽ（付け根が軸）
  sheet(rear, [192, -56, 248, 4], c => {
    fill(c, tail, '#f6e7c9');
    clipped(c, tail, () => {
      fill(c, 'M 244 -26 C 234 -12 222 -28 208 -54 L 248 -56 Z', TONE.body[1]);
      fill(c, 'M 240 -16 C 232 -14 220 -26 214 -44 L 224 -46 C 228 -32 234 -24 244 -22 Z', TONE.body[0]);
    });
    speckle(c, tail, [194, -52, 246, 0], 432, { n: 90, light: 'rgba(255,255,240,.5)', dark: 'rgba(110,70,30,.25)', len: 4 });
  }, { thick: 0.035, edge: '#eed2a8', res: 2.6 });

  // 枝角・頭・耳と目は、首の軸でまとめて振る
  const neck = new THREE.Group();
  neck.position.set(NECK[0], NECK[1], 0);
  carrier.add(neck);
  for (const g of [horns, face, feat]) { neck.add(g); g.position.x -= NECK[0]; g.position.y -= NECK[1]; }

  put(layer, root, { id: 'D00', x, y, lv: 3 }).scale.setScalar(k);
  let t = 0, breath = 0, run = 0, step = 0;          // run：駆け足の強さ（0＝静かな呼吸、1＝駆け足）。step：足の位相
  let joy = 0, beat = 0;                             // joy：大喜びの強さ。beat：跳ねる位相
  const update = (dt, running = false, joyful = false) => {
    t += dt;
    joy = Math.min(1, Math.max(0, joy + (joyful ? dt : -dt) / 0.25));
    beat = joy ? beat + dt * JOY * Math.PI * 2 : 0;
    const up = Math.abs(Math.sin(beat / 2)) * joy;      // 1 回の跳ねの高さ（0〜1）
    run = Math.min(1, Math.max(0, run + (running ? dt : -dt) / 0.35));   // 0.35 秒で切り替える
    step = run ? step + dt * STRIDE * Math.PI * 2 : 0;
    breath = BREATH_A * Math.sin((Math.PI * 2 * t) / BREATH_T) * (1 - run) * (1 - joy);
    root.position.y = y + HOP * Math.abs(Math.sin(step)) * run + JOY_HOP * up;          // 1 歩ごとに 1 回跳ねる。大喜びは大きく跳ねる
    root.rotation.z = 0.05 * Math.sin(step) * run + JOY_REAR * up;                     // 跳ねるたびに前を起こす
    root.scale.set(k * (1 - breath * 0.4), k * (1 + breath), k);
    hips.forEach((hip, i) => { hip.rotation.z = KICK * Math.sin(step * 2 + (i === 0 || i === 3 ? 0 : Math.PI) + i * 0.25) * run + (i < 2 ? -0.25 : JOY_KICK) * up; });   // 対角の脚が組。大喜びは前脚（2・3）を振り上げる
    neck.rotation.z = SHAKE * Math.sin(step * 1.5) * run + SHAKE * 1.3 * Math.sin(beat * 1.5) * joy;
    rear.rotation.z = 0.4 * Math.sin(step * 3) * run + 0.6 * Math.sin(beat * 3) * joy;
  };
  update(0);
  return { root, update, breath: () => breath, motion: () => ({ run, joy, hop: root.position.y - y, neck: neck.rotation.z, leg: hips[0].rotation.z }) };
}
