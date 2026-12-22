// ダミーモードから戻るときのそり（ひよこサンタとトナカイ 2 頭）。そり・手綱・トナカイの紙は、下半分にホリデーカードの art-santa.js から写したもの。ひよこはビンゴの santa.js。
// 本体の 3D とは別の、背景が透けるキャンバスに描く（ダミー画面の上を横切るため）。座標の約束は santa.js と同じ（原点はひよこの頭の中心）。
import { THREE } from './lib.js';
import { glow, updateGlows } from './glow.js';
import { makeEnvironment } from './stage.js';
import { buildSanta, P, fill, line, oval, dot, poly, lin, rad, clipped, speckle, furPath, sheet, part, GOLD, GOLD_L, INK } from './santa.js';
import { VIEW_W, VIEW_H, SIZE } from './flight.js';

const RED = '#d42a36', ORANGE = '#ff8a2a', CREAM_EDGE = '#f3e7d0', TAU = Math.PI * 2;
const CHICK = 0.8;   // そりの上のひよこの大きさ（ルーレットを覆わないように）

export function buildSleigh(hud) {
  const canvas = document.createElement('canvas');
  canvas.id = 'sleigh'; canvas.hidden = true;
  hud.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setSize(1280, 720, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.7;
  const camera = new THREE.OrthographicCamera(-VIEW_W / 2, VIEW_W / 2, VIEW_H / 2, -VIEW_H / 2, 1, 60);
  camera.position.set(0, 0, 20);
  const key = new THREE.DirectionalLight(0xfff0e0, 2.4);
  key.position.set(-5, 6, 10);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.02;
  scene.add(key, new THREE.HemisphereLight(0xfff4e0, 0x4a2c20, 0.8));

  const rig = new THREE.Group();
  rig.scale.set(SIZE, SIZE, SIZE);
  scene.add(rig);
  const group = (parent, k, x = 0, y = 0) => {
    const g = new THREE.Group();
    g.scale.set(k, k, 1); g.position.set(x, y, 0);
    parent.add(g);
    return g;
  };
  buildSled(group(group(rig, 0.8, 0, 0.15), 0.8, 0, -0.2));
  const santa = buildSanta(rig, { x: 0, y: -1.414, scale: CHICK });   // 足元はそりの中のまま、ひよこだけ小さくする
  const reins = new THREE.Group();   // 手元の端は小さくした手へ、先の端はトナカイに残す
  reins.position.set(-0.19, -0.01, 0);
  reins.scale.set(1.087, 1.09, 1);
  rig.add(reins);
  buildReins(reins);
  const deerG = group(group(group(rig, 0.9, -0.18, 0.37), 0.8, 0, -0.2), 1);
  const deer = buildPair(deerG);
  let cheered = false;

  return {
    // t：演出の秒。x, y, roll：そりの位置と傾き
    draw(t, dt, x, y, roll) {
      canvas.hidden = false;
      rig.position.set(x, y, 0);
      rig.rotation.z = roll;
      santa.update(dt);
      santa.hand.set(0.45);
      if (t < 0.9) cheered = false;
      else if (!cheered) { cheered = true; santa.cheer(); }     // 画面の中ほどで、会場へ万歳する
      const run = 0.55 * Math.sin(TAU * 2.4 * t), rear = 0.55 * Math.sin(TAU * 2.4 * t + 0.9);
      deer.farLegs.forEach((leg, i) => { leg.rotation.z = i < 2 ? rear : -rear; });
      deer.nearLegs.forEach((leg, i) => { leg.rotation.z = i < 2 ? run : -run; });
      deerG.position.y = 0.16 * Math.sin(TAU * 2.4 * t);
      updateGlows(t);
      renderer.render(scene, camera);
    },
    hide() { canvas.hidden = true; },
  };
}

/* ここから下は、ホリデーカードの art-santa.js から写した紙の部品 */
function starPath(x, y, r, inner = 0.45, n = 5, rot = 0) {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / n, q = i % 2 ? r * inner : r;
    p.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  p.closePath();
  return p;
}
// 縫い目（点線）
function stitch(c, d, color, width = 1.4, dash = [5, 4]) {
  c.save(); c.setLineDash(dash); line(c, d, color, width); c.restore();
}
// 布のしわ: 暗い筋の横に明るい筋を添える
function crease(c, d, dark, light, width = 4, off = 3.5) {
  c.save(); c.lineCap = 'round';
  c.filter = 'blur(2.5px)';
  line(c, d, dark, width);
  c.translate(-off * 0.7, -off);
  line(c, d, light, width * 0.7);
  c.restore();
}
// 形の中に、ずらした影を落とす（下の紙に印刷する接する影）
function castOn(c, clip, shape, dx, dy, color, blur = 6) {
  clipped(c, clip, () => {
    c.save(); c.translate(dx, dy);
    c.filter = `blur(${blur}px)`;
    fill(c, shape, color);
    c.restore();
  });
}

/* =================== そり、袋、箱 =================== */
// 中心 (x, y) から半径 r0 → r1 へ巻く渦
function spiral(x, y, r0, r1, a0, turns, dir = 1) {
  const p = new Path2D();
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, a = a0 + dir * u * turns * TAU, r = r0 + (r1 - r0) * u;
    p.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  return p;
}
// 箔にする線は、同じ道を foil にも描けるように一覧にする
const strokes = (c, list, color) => { for (const [d, w] of list) line(c, d, color || GOLD, w); };
// 縁が波の丸（紋章の台）
function scallopPath(cx, cy, r, n, amp) {
  const p = new Path2D();
  for (let i = 0; i <= n * 12; i++) {
    const a = (i / (n * 12)) * TAU, q = r + amp * Math.abs(Math.sin((a * n) / 2));
    p.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
  }
  p.closePath();
  return p;
}

function buildSled(carrier) {
  // S01 背もたれ
  const back = P('M -222 222 C -256 200 -284 156 -280 118 C -276 88 -240 78 -224 100 C -212 118 -226 138 -242 130 C -214 146 -160 138 -100 140 C -70 142 -50 148 -42 160 L -42 222 Z');
  const backGold = [
    [spiral(-251, 112, 3, 20, 0.9, 1.5), 4.4],
    ['M -272 128 C -268 164 -250 190 -226 208', 3.2],
    [spiral(-236, 160, 2, 11, -1.2, 1.3, -1), 2.8],
  ];
  const s01 = part(carrier, 'S01', 0);
  sheet(s01, [-288, 76, -38, 224], c => {
    fill(c, back, lin(c, -280, 80, -60, 220, [[0, '#b01d2e'], [0.45, '#7e0f1c'], [1, '#520812']]));
    speckle(c, back, [-282, 80, -42, 222], 101, { n: 900, light: 'rgba(255,150,130,.18)', dark: 'rgba(30,0,5,.25)' });
    stitch(c, 'M -224 214 C -252 194 -274 154 -272 120 C -268 96 -242 88 -230 104', 'rgba(251,231,176,.75)', 1.3);
    strokes(c, backGold);
  }, { thick: 0.06, edge: '#eec9a8', res: 2, foil: c => strokes(c, backGold, '#000') });

  // S02 袋。奥の口（lv1）と、箱を包む手前の胴の2枚
  const s02 = part(carrier, 'S02', 1);
  const lip = P('M -240 92 C -252 80 -246 72 -234 76 C -224 66 -212 72 -206 74 C -196 66 -182 68 -176 76 C -166 72 -152 78 -162 92 C -180 106 -220 106 -240 92 Z');
  sheet(s02, [-254, 64, -148, 108], c => {
    fill(c, lip, lin(c, 0, 66, 0, 104, [[0, '#8a6a45'], [1, '#3e2a18']]));
    speckle(c, lip, [-252, 66, -150, 104], 102, { n: 130 });
  }, { thick: 0.04, edge: '#d8bd94', res: 2 });
  const bag = P('M -238 92 C -222 104 -184 104 -164 92 C -168 104 -168 108 -166 112 C -144 126 -132 154 -140 176 C -148 196 -180 200 -206 198 C -238 200 -264 192 -266 170 C -270 146 -252 122 -236 112 C -234 108 -234 102 -238 92 Z');
  const patch = P('M -250 140 L -224 136 L -220 162 L -246 167 Z');
  const beads = c => { for (const [x, y] of [[-218, 156], [-186, 156]]) dot(c, x, y, 4.6, '#000'); };
  sheet(s02, [-270, 90, -134, 202], c => {
    fill(c, bag, rad(c, -222, 132, 6, -202, 148, 84, [[0, '#b69266'], [0.55, '#8a6a45'], [1, '#573d24']]));
    // 麻の布目としわ
    clipped(c, bag, () => {
      c.lineWidth = 0.8;
      for (let x = -272; x < -130; x += 5) { c.strokeStyle = 'rgba(60,35,10,.22)'; c.beginPath(); c.moveTo(x, 88); c.lineTo(x + 8, 204); c.stroke(); }
      for (let y = 92; y < 204; y += 5) { c.strokeStyle = 'rgba(255,225,180,.18)'; c.beginPath(); c.moveTo(-272, y); c.lineTo(-130, y - 5); c.stroke(); }
      crease(c, 'M -226 120 C -236 136 -240 152 -236 164', 'rgba(50,26,8,.6)', 'rgba(255,222,170,.5)', 6, 4);
      crease(c, 'M -196 122 C -192 142 -196 160 -204 176', 'rgba(50,26,8,.6)', 'rgba(255,222,170,.5)', 7, 4);
      crease(c, 'M -170 124 C -156 138 -152 154 -156 170', 'rgba(50,26,8,.55)', 'rgba(255,222,170,.45)', 6, 4);
    });
    // 継ぎ当て
    castOn(c, bag, patch, 3, 4, 'rgba(30,14,0,.6)', 2);
    fill(c, patch, '#b4463a');
    for (let x = -246; x < -222; x += 6) line(c, `M ${x} 138 L ${x + 4} 165`, 'rgba(251,247,238,.35)', 1.6);
    stitch(c, patch, '#fbf1da', 1.6, [4, 3]);
    // 赤いひもと結び目
    const cord = 'M -237 111 C -220 122 -184 122 -165 111';
    line(c, cord, '#7e0f1c', 8.4);
    line(c, cord, RED, 6);
    stitch(c, cord, '#f7b0a8', 1.6, [3, 4]);
    for (const d of ['M -200 120 C -210 134 -212 146 -218 154', 'M -198 120 C -192 134 -186 140 -186 154']) line(c, d, RED, 4.4);
    for (const [x, r] of [[-211, -0.6], [-189, 0.6]]) line(c, oval(x, 121, 10, 6, r), RED, 4.4);
    dot(c, -200, 120, 5.4, '#e8434f');
    for (const [x, y] of [[-218, 156], [-186, 156]]) dot(c, x, y, 4.6, GOLD);
  }, { thick: 0.07, edge: '#e3cba3', res: 2.2, z: 0.046, foil: beads });

  for (const m of s02.children) m.position.x += 0.12;

  // S03・S04 箱
  const giftBox = (id, cx, cy, w, h, deg, body, lid, ribbon, gold, pat) => {
    const g = part(carrier, id, 2, cx / 100, -cy / 100);
    const tilt = new THREE.Group();
    tilt.userData.at = [cx / 100, -cy / 100];
    g.add(tilt);
    const x0 = cx - w / 2, x1 = cx + w / 2, top = cy - h / 2, lidH = h * 0.26;
    const bow = (c, color) => {
      for (const s of [-1, 1]) line(c, oval(cx + s * 10, top - 5, 9.5, 6, s * -0.55), color, 4.6);
      dot(c, cx, top - 1, 5.2, color);
    };
    const bands = (c, color) => {
      fill(c, poly([[cx - 4.5, top], [cx + 4.5, top], [cx + 4.5, top + h], [cx - 4.5, top + h]]), color);
      fill(c, poly([[x0 + 3, cy + 3], [x1 - 3, cy + 3], [x1 - 3, cy + 10], [x0 + 3, cy + 10]]), color);
    };
    sheet(tilt, [x0 - 8, top - 20, x1 + 8, top + h + 2], c => {
      const boxP = poly([[x0 + 3, top + lidH], [x1 - 3, top + lidH], [x1 - 3, top + h], [x0 + 3, top + h]]);
      const lidP = poly([[x0, top], [x1, top], [x1, top + lidH], [x0, top + lidH]]);
      fill(c, boxP, lin(c, x0, top, x1, top + h, [[0, body[0]], [1, body[1]]]));
      pat(c, boxP, x0, top + lidH, w, h - lidH);
      clipped(c, boxP, () => fill(c, poly([[x0, top + lidH], [x1, top + lidH], [x1, top + lidH + 7], [x0, top + lidH + 7]]), 'rgba(0,0,0,.28)'));
      fill(c, lidP, lin(c, x0, top, x1, top + lidH, [[0, lid[0]], [1, lid[1]]]));
      line(c, `M ${x0 + 2} ${top + 2} L ${x1 - 2} ${top + 2}`, 'rgba(255,255,255,.5)', 1.6);
      bands(c, ribbon);
      bow(c, ribbon);
      speckle(c, boxP, [x0, top, x1, top + h], 103, { n: 120 });
    }, { thick: 0.05, edge: CREAM_EDGE, res: 2.4, foil: gold ? c => { bands(c, '#000'); bow(c, '#000'); } : undefined });
    tilt.rotation.z = (-deg * Math.PI) / 180;
  };
  giftBox('S03', -222, 54, 56, 66, -12, ['#38a066', '#1d6a40'], ['#4cae74', '#2f8a57'], GOLD_L, true, (c, d, x, y, w, h) => {
    clipped(c, d, () => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) fill(c, starPath(x + 6 + i * 15 + (j % 2) * 7, y + 6 + j * 13, 3.2), 'rgba(251,231,176,.75)'); });
  });
  giftBox('S04', -178, 90, 56, 60, 7, ['#fbf7ee', '#d9d2c2'], ['#ffffff', '#e6dfce'], RED, false, (c, d, x, y, w, h) => {
    clipped(c, d, () => { for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) dot(c, x + 5 + i * 13 + (j % 2) * 6, y + 6 + j * 11, 2.6, '#2f8a57'); });
  });

  // S29 滑り板の支柱2本
  const posts = [
    ['M -116 213 C -122 222 -134 224 -142 232', 9], ['M -96 213 C -96 222 -106 228 -118 232', 6],
    ['M 108 213 C 116 222 130 224 146 232', 9], ['M 86 213 C 88 224 100 228 112 232', 6],
    ['M -142 232 L 146 232', 3],
  ];
  const caps = (c, color) => { for (const x of [-116, -96, 86, 108]) dot(c, x, 215, 4.4, color); };
  const s29 = part(carrier, 'S29', 10);
  sheet(s29, [-150, 208, 156, 238], c => { strokes(c, posts); caps(c, GOLD_L); },
    { thick: 0.035, edge: '#f2d589', res: 2, foil: c => { strokes(c, posts, '#000'); caps(c, '#000'); } });

  // S30 滑り板（後ろが巻く）
  const curl = spiral(-222, 219, 3, 14, -0.4, 1.22);
  const rail = 'M -214 231 C -200 236 -180 236 -150 236 L 196 236 C 228 236 252 232 258 218 C 262 206 248 202 242 209 C 238 215 243 220 249 217';
  const runnerLines = [[curl, 6.4], [rail, 8.4]];
  const s30 = part(carrier, 'S30', 11);
  sheet(s30, [-244, 196, 268, 244], c => {
    strokes(c, runnerLines);
    line(c, 'M -190 233.6 L 196 233.6 C 224 233.6 244 230 253 220', '#fff1c0', 2);
    line(c, 'M -190 238.6 L 196 238.6', '#8a5a12', 1.6);
    for (let x = -168; x <= 180; x += 29) dot(c, x, 236, 1.8, '#8a5a12');
  }, { thick: 0.05, edge: '#f2d589', res: 2, foil: c => strokes(c, runnerLines, '#000') });

  // S31 そり本体（舟形、前が巻く）
  const hull = P('M -232 160 C -220 152 -204 156 -196 164 C -168 180 -130 186 -80 186 C -10 188 60 188 118 180 C 158 174 174 158 192 150 C 212 141 232 150 231 163 C 230 175 214 178 209 170 C 206 164 213 159 217 163 C 215 190 186 230 134 231 L -150 231 C -196 231 -226 206 -232 160 Z');
  const rimLine = 'M -229 160 C -218 154 -205 158 -197 166 C -168 182 -130 189 -80 189 C -10 191 60 191 119 183 C 160 177 176 160 194 153 C 208 147 222 150 226 159';
  const goldIn = 'M -223 172 C -214 172 -204 174 -194 179 C -166 193 -126 199 -78 199 C -10 201 62 201 122 193 C 162 186 182 170 198 163';
  const hullGold = [
    [goldIn, 3], ['M -205 207 C -188 222 -170 224 -146 224 L 130 224 C 160 224 182 214 196 198', 2.2],
    [spiral(-132, 212, 2, 12, 0.6, 1.5), 3], ['M -121 219 C -104 226 -84 214 -62 213', 3],
    [spiral(112, 209, 2, 12, 2.6, 1.5, -1), 3], ['M 101 217 C 86 226 66 214 36 213', 3],
    [spiral(-182, 201, 1.5, 7.5, 1, 1.3), 2.2], [spiral(172, 196, 1.5, 7.5, 2, 1.3, -1), 2.2],
  ];
  const stars = [[-92, 212, 4.6], [76, 207, 4.6], [146, 214, 3.4], [-162, 190, 3]];
  const moonlight = (c, color) => { c.save(); c.translate(0, -4.6); line(c, rimLine, color, 2.6); c.restore(); };
  const s31 = part(carrier, 'S31', 12);
  sheet(s31, [-236, 142, 236, 233], c => {
    fill(c, hull, lin(c, -120, 150, 60, 232, [[0, '#c4222f'], [0.42, '#a3141f'], [1, '#6c0b15']]));
    speckle(c, hull, [-232, 146, 232, 231], 131, { n: 2100, light: 'rgba(255,160,140,.17)', dark: 'rgba(40,0,5,.22)' });
    clipped(c, hull, () => {
      // 胴の丸み
      c.save(); c.filter = 'blur(7px)';
      line(c, 'M -200 196 C -100 212 80 212 190 180', 'rgba(255,118,110,.42)', 12);
      line(c, 'M -210 222 C -120 240 100 240 190 212', 'rgba(40,0,6,.55)', 16);
      c.restore();
      line(c, rimLine, '#7e0f1c', 15);
    });
    moonlight(c, GOLD_L);   // 上の縁の月明かり
    strokes(c, hullGold);
    for (const [x, y, r] of stars) fill(c, starPath(x, y, r), GOLD_L);
    castOn(c, hull, oval(-21, 205, 25), 3, 5, 'rgba(30,0,4,.65)', 4);
  }, {
    thick: 0.07, edge: '#f1c9a6', res: 2.2,
    foil: c => { strokes(c, hullGold, '#000'); for (const [x, y, r] of stars) fill(c, starPath(x, y, r), '#000'); moonlight(c, '#000'); },
  });

  // S32 紋章（星）
  const s32 = part(carrier, 'S32', 13);
  // 金の波縁に、生成りの地と深緑の文字（版1.4。そりを小さくした分、紋章は大きくした）
  const badge = scallopPath(-21, 204, 27, 14, 2.8);
  sheet(s32, [-54, 171, 12, 237], c => {
    fill(c, badge, GOLD);
    dot(c, -21, 204, 23.4, '#fbf1da');
    line(c, oval(-21, 204, 21), '#a9781f', 1.6);
    fill(c, starPath(-21, 204, 17), '#0c2a1b');
  }, {
    thick: 0.035, edge: '#f2d589', res: 3.8,
    foil: c => { c.fillStyle = '#000'; c.fill(badge); c.globalCompositeOperation = 'destination-out'; dot(c, -21, 204, 23.4, '#000'); },
  });

  // S33 橙の足（そりの縁に掛ける）
  const foot = P('M 24 166 C 34 160 52 160 62 166 C 70 171 70 184 64 188 C 59 191 55 186 54 182 C 54 190 50 194 44 193 C 38 192 36 187 36 182 C 34 187 29 190 24 187 C 17 182 18 171 24 166 Z');
  const s33 = part(carrier, 'S33', 2);   // そりの中に隠れる（指の足は別の生き物に見えた）
  sheet(s33, [14, 156, 74, 197], c => {
    fill(c, foot, lin(c, 0, 160, 0, 193, [[0, '#ffa648'], [0.55, ORANGE], [1, '#d9661a']]));
    for (const d of ['M 36 171 C 35 176 35 180 36 183', 'M 53 171 C 54 176 54 180 54 183']) line(c, d, '#c2540f', 2.2);
    line(c, 'M 28 167 C 36 163 48 163 56 165', '#ffd09a', 2.4);
  }, { thick: 0.05, edge: '#ffc48a', res: 2.8 });
}

/* =================== 手綱 =================== */
// 右の翼（ヒナの大きさ）と首輪（トナカイの大きさ）をつなぐので、台の座標（100 = 世界 1、下が正）で描く
function buildReins(carrier) {
  const cords = [
    'M 67 95 C 92 122 148 104 178 66 C 198 38 212 16 222 -12',
    'M 70 104 C 100 138 166 118 196 76 C 214 50 226 28 234 -4',
  ];
  const beads = [[120, 107, 4.6], [154, 93, 5], [187, 60, 4.6]];
  const s24 = part(carrier, 'S24', 9);
  sheet(s24, [60, -20, 242, 128], c => {
    for (const d of cords) {
      line(c, d, GOLD, 4.2);
      stitch(c, d, '#8a5a12', 1.8, [2, 5]);
    }
    for (const [x, y, r] of beads) {
      dot(c, x, y + 2, r, GOLD);
      dot(c, x - 1.6, y + 0.4, 1.6, '#fff6d4');
      line(c, `M ${x - r + 1.2} ${y + 3.6} L ${x + r - 1.2} ${y + 3.6}`, '#8a5a12', 1.3);
    }
  }, { thick: 0.02, edge: '#f2d589', res: 2.4, foil: c => { for (const d of cords) line(c, d, '#000', 4.2); for (const [x, y, r] of beads) dot(c, x, y + 2, r, '#000'); } });
}

/* =================== トナカイ =================== */
const DEER = {
  near: { body: ['#c78a4e', '#a86a38', '#7c4a24'], belly: ['#fbeacb', '#dcc095'], leg: ['#7a4c2a', '#4a2c16'], ear: '#f0a58c', rim: GOLD_L },
  far: { body: ['#9a6534', '#80502a', '#5a361a'], belly: ['#d9c29c', '#b89c74'], leg: ['#55351d', '#331d0e'], ear: '#c67c66', rim: '#cdb98a' },
};
// 胴と首。腹の明るい紙を1枚重ねる
function deerBody(carrier, id, lv, tone, body, backLine, belly, box, seed) {
  const g = part(carrier, id, lv);
  sheet(g, box, c => {
    fill(c, body, lin(c, box[0], box[1], box[0] + 40, box[3], [[0, tone.body[0]], [0.45, tone.body[1]], [1, tone.body[2]]]));
    speckle(c, body, box, seed, { n: Math.round((box[2] - box[0]) * (box[3] - box[1]) * 0.07), light: 'rgba(255,226,180,.24)', dark: 'rgba(60,28,6,.22)', len: 4, w: 0.8 });
    clipped(c, body, () => {
      c.save(); c.filter = 'blur(6px)';
      line(c, body, 'rgba(70,32,8,.4)', 12);
      c.restore();
      c.save(); c.translate(0, 4.5); line(c, backLine, tone.rim, 4); c.restore();   // 背の月明かり
    });
  }, { thick: 0.05, edge: '#eed2a8', res: 2.2 });
  sheet(g, box, c => {
    clipped(c, body, () => {
      fill(c, belly, lin(c, 0, box[1] + (box[3] - box[1]) * 0.45, 0, box[3], [[0, tone.belly[0]], [1, tone.belly[1]]]));
      speckle(c, belly, box, seed + 1, { n: 160, light: 'rgba(255,255,240,.4)', dark: 'rgba(130,90,40,.2)', len: 4 });
    });
  }, { thick: 0.012, edge: '#fff1d6', res: 2.2, z: 0.012 });
}
// 脚4本。付け根が軸。[付け根x,y, 膝x,y, ひづめx,y, 太さ]
function deerLegs(carrier, id, lv, tone, list, x, y) {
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
      line(c, thigh, tone.leg[0], w * 1.5);
      line(c, shin, tone.leg[0], w);
      dot(c, kx, ky, w * 0.62, tone.leg[0]);
      line(c, shin, tone.leg[1], w * 0.36);
      c.save(); c.translate(-1, -2.6); line(c, thigh, 'rgba(255,214,160,.4)', 2.6); c.restore();
      fill(c, hoof, INK);
      line(c, `M ${fx - sn * 5} ${fy + cs * 5} L ${fx + sn * 5} ${fy - cs * 5}`, '#f1dcb8', 2.6);
    }, { thick: 0.035, edge: '#e3c59a', res: 2.2 });
    return hip;
  });
}
// 1本分の枝角: 幹1本と枝3本。(x, y) は付け根、s は左右の向き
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
  sheet(g, box, c => {
    strokes(c, list, GOLD);
    c.save(); c.translate(-1.2, -1.2); for (const [d, w] of list) line(c, d, '#fff1c0', w * 0.22); c.restore();
  }, { thick: 0.035, edge: '#f2d589', res: 2.4, foil: c => strokes(c, list, '#000') });
}
// 頭（丸）と口先の別の紙
function deerHead(carrier, id, lv, tone, cx, cy, r, far) {
  const g = part(carrier, id, lv);
  const k = r / 43;
  const head = P(`M ${cx - r} ${cy - 4 * k} C ${cx - r} ${cy - r * 1.2} ${cx + r * 0.75} ${cy - r * 1.25} ${cx + r * 0.95} ${cy - r * 0.2} C ${cx + r * 1.12} ${cy + r * 0.55} ${cx + r * 0.55} ${cy + r} ${cx - r * 0.1} ${cy + r} C ${cx - r * 0.7} ${cy + r} ${cx - r} ${cy + r * 0.55} ${cx - r} ${cy - 4 * k} Z`);
  sheet(g, [cx - r - 8, cy - r - 14, cx + r + 10, cy + r + 4], c => {
    fill(c, head, rad(c, cx - r * 0.35, cy - r * 0.4, 3, cx, cy, r * 1.3, [[0, tone.body[0]], [0.5, tone.body[1]], [1, tone.body[2]]]));
    speckle(c, head, [cx - r, cy - r, cx + r, cy + r], 142, { n: Math.round(r * r * 0.22), light: 'rgba(255,226,180,.24)', dark: 'rgba(60,28,6,.2)', len: 3.4 });
    // 額の毛
    for (const [dx, dy, a] of [[-6, -34, -0.3], [1, -36, 0.1], [8, -34, 0.5]]) line(c, `M ${cx + dx * k} ${cy + dy * k} q ${a * 14 * k} ${-12 * k} ${a * 20 * k + 3} ${-10 * k}`, tone.body[0], 4.4 * k);
  }, { thick: 0.06, edge: '#eed2a8', res: 2.4 });
  const mx = cx + r * 0.46, my = cy + r * 0.36;
  const muzzle = oval(mx, my, r * 0.68, r * 0.52, -0.14);
  sheet(g, [mx - r * 0.78, my - r * 0.66, mx + r * 0.78, my + r * 0.66], c => {
    fill(c, muzzle, rad(c, mx - 6 * k, my - 8 * k, 2, mx, my, r * 0.75, [[0, '#fff0d4'], [0.65, tone.belly[0]], [1, tone.belly[1]]]));
    speckle(c, muzzle, [mx - r * 0.7, my - r * 0.5, mx + r * 0.7, my + r * 0.5], 143, { n: 70, len: 2 });
    line(c, `M ${mx - 9 * k} ${my + 7 * k} q ${9 * k} ${11 * k} ${22 * k} ${2 * k}`, '#6a3a1c', 2.8 * k);
    fill(c, `M ${mx - 3 * k} ${my + 12 * k} q ${6 * k} ${10 * k} ${13 * k} ${-1 * k} q ${-7 * k} ${3 * k} ${-13 * k} ${1 * k} Z`, '#e8737a');
    if (far) {   // 黒い鼻
      dot(c, mx + r * 0.42, my - r * 0.2, 8.6 * k, INK, 7 * k, -0.2);
      dot(c, mx + r * 0.42 - 2.6 * k, my - r * 0.2 - 2.4 * k, 2.4 * k, '#ffffff');
    }
  }, { thick: 0.014, edge: '#fff1d6', res: 2.6, z: 0.018 });
  if (far) {   // 奥の1頭は目も頭に重ねる
    sheet(g, [cx - r * 0.5, cy - r * 0.6, cx + r * 0.75, cy + r * 0.15], c => {
      for (const [ex, ey] of [[cx - r * 0.18, cy - r * 0.22], [cx + r * 0.44, cy - r * 0.25]]) {
        dot(c, ex, ey, 5.6 * k, INK, 7 * k);
        dot(c, ex - 1.8 * k, ey - 2.6 * k, 2.2 * k, '#ffffff');
      }
    }, { thick: 0.012, edge: '#3a2c24', res: 3, z: 0.028 });
  }
}
// 葉の形の耳
function ear(c, x, y, len, ang, tone) {
  c.save();
  c.translate(x, y); c.rotate(ang);
  const out = `M 0 0 C ${len * 0.25} ${-len * 0.44} ${len * 0.75} ${-len * 0.36} ${len} 0 C ${len * 0.75} ${len * 0.3} ${len * 0.25} ${len * 0.34} 0 0 Z`;
  const inn = `M ${len * 0.18} 0 C ${len * 0.36} ${-len * 0.23} ${len * 0.66} ${-len * 0.2} ${len * 0.86} 0 C ${len * 0.66} ${len * 0.16} ${len * 0.36} ${len * 0.18} ${len * 0.18} 0 Z`;
  fill(c, out, tone.body[1]);
  line(c, out, 'rgba(60,28,6,.45)', 1.2);
  fill(c, inn, tone.ear);
  c.restore();
}

function buildPair(carrier) {
  const far = DEER.far, near = DEER.near;
  /* 奥の1頭 */
  const farLegs = deerLegs(carrier, 'S34', 0, far, [
    [384, 0, 370, 30, 356, 46, 11], [400, 4, 392, 36, 374, 54, 11],
    [462, 2, 484, 22, 496, 46, 11], [478, -6, 502, 6, 514, 26, 11],
  ], 4.29, -0.62);
  deerBody(carrier, 'S35', 1, far,
    P('M 362 -12 C 362 -38 390 -48 418 -42 C 440 -38 452 -44 460 -66 C 466 -80 492 -78 498 -62 C 494 -36 494 -6 478 8 C 462 24 420 26 394 20 C 372 14 362 6 362 -12 Z'),
    'M 364 -22 C 372 -42 396 -47 418 -42 C 440 -38 452 -44 460 -66',
    P('M 384 8 C 398 -6 440 -4 466 -18 C 476 -12 484 -8 480 4 C 466 22 420 26 396 20 C 386 17 380 14 384 8 Z'),
    [358, -84, 504, 28], 351);
  antlers(carrier, 'S36', 2, [...antler(478, -108, -1, 0.72), ...antler(500, -110, 1, 0.62)], [430, -156, 532, -100]);
  deerHead(carrier, 'S37', 3, far, 489, -86, 35, true);
  const s38 = part(carrier, 'S38', 4);
  sheet(s38, [444, -66, 500, -20], c => {
    const band = 'M 456 -56 C 466 -44 480 -38 492 -40';
    line(c, band, RED, 9);
    stitch(c, band, GOLD_L, 1.6, [3, 4]);
    dot(c, 470, -34, 9.6, GOLD);
    line(c, 'M 462 -34 L 478 -34', '#8a5a12', 1.8);
    dot(c, 470, -29, 2.2, '#4a2a06');
    dot(c, 467, -38, 2.4, '#fff6d4');
  }, { thick: 0.035, edge: '#f2d589', res: 2.6, foil: c => dot(c, 470, -34, 9.6, '#000') });
  // 奥の耳は首輪の紙と同じ組にする
  sheet(s38, [438, -134, 476, -86], c => ear(c, 468, -100, 30, Math.PI + 0.55, far), { thick: 0.02, edge: '#eed2a8', res: 2.6 });

  /* 手前の1頭 */
  const nearLegs = deerLegs(carrier, 'S39', 4, near, [
    [242, 40, 222, 70, 200, 88, 13], [264, 46, 252, 78, 228, 96, 13],
    [330, 44, 356, 70, 362, 98, 13], [352, 34, 382, 46, 398, 72, 13],
  ], 3.01, -1.15);
  deerBody(carrier, 'S40', 5, near,
    P('M 222 16 C 218 -20 250 -40 286 -34 C 310 -30 324 -34 336 -52 C 344 -66 372 -62 374 -44 C 372 -20 372 4 362 30 C 350 58 318 66 282 64 C 244 66 224 46 222 16 Z'),
    'M 224 0 C 232 -30 258 -40 286 -34 C 310 -30 324 -34 336 -52',
    P('M 244 46 C 262 28 312 34 338 14 C 346 0 358 -6 366 0 C 366 22 358 46 342 56 C 318 68 266 68 248 56 C 242 52 240 50 244 46 Z'),
    [214, -68, 378, 70], 401);
  antlers(carrier, 'S41', 6, [...antler(352, -80, -1, 1.02), ...antler(378, -82, 1, 0.84)], [304, -154, 420, -72]);
  deerHead(carrier, 'S42', 7, near, 368, -49, 42, false);

  // S43 耳、目、しっぽ
  const s43 = part(carrier, 'S43', 8);
  sheet(s43, [296, -100, 426, -52], c => {
    ear(c, 336, -76, 34, Math.PI + 0.34, near);
    ear(c, 392, -78, 30, -0.5, near);
  }, { thick: 0.035, edge: '#eed2a8', res: 2.6 });
  sheet(s43, [338, -74, 400, -36], c => {
    for (const [x, y, rx] of [[355, -55, 7.6], [384, -58, 7]]) {
      dot(c, x, y, rx, INK, rx * 1.22);
      dot(c, x + 2.2, y - 3.4, rx * 0.4, '#ffffff');
      dot(c, x - 2.6, y + 3.6, rx * 0.2, 'rgba(255,255,255,.9)');
    }
    line(c, 'M 349 -63 L 344 -67', INK, 2.2);
    line(c, 'M 390 -66 L 395 -70', INK, 2.2);
  }, { thick: 0.014, edge: '#3a2c24', res: 3.4, z: 0.006 });
  const tailBumps = [[229, -13, 7.5], [221, -19, 8.5], [215, -28, 7.5], [212, -37, 5.5]];
  const tailPath = furPath(tailBumps, 431, 1.1);
  sheet(s43, [192, -56, 248, 4], c => {
    fill(c, tailPath, '#f6e7c9');
    clipped(c, tailPath, () => {
      fill(c, 'M 244 -26 C 234 -12 222 -28 208 -54 L 248 -56 Z', near.body[1]);
      fill(c, 'M 240 -16 C 232 -14 220 -26 214 -44 L 224 -46 C 228 -32 234 -24 244 -22 Z', near.body[0]);
    });
    speckle(c, tailPath, [194, -52, 246, 0], 432, { n: 90, light: 'rgba(255,255,240,.5)', dark: 'rgba(110,70,30,.25)', len: 4 });
  }, { thick: 0.035, edge: '#eed2a8', res: 2.6 });

  // S44 首輪と鈴3
  const s44 = part(carrier, 'S44', 8);
  const bells = [[334, 6], [348, 15], [362, 18]];
  sheet(s44, [318, -16, 380, 32], c => {
    const band = 'M 326 -8 C 336 6 354 12 372 6';
    line(c, band, '#2f8a57', 11);
    stitch(c, band, GOLD_L, 1.8, [3, 4]);
    for (const [x, y] of bells) {
      dot(c, x, y, 7.8, GOLD);
      line(c, `M ${x - 6} ${y} L ${x + 6} ${y}`, '#8a5a12', 1.5);
      line(c, `M ${x} ${y + 2} L ${x} ${y + 7}`, '#4a2a06', 1.8);
      dot(c, x - 2.4, y - 3, 2, '#fff6d4');
    }
  }, { thick: 0.035, edge: '#f2d589', res: 2.8, foil: c => { for (const [x, y] of bells) dot(c, x, y, 7.8, '#000'); } });

  // S45 赤い鼻（光る）
  const s45 = part(carrier, 'S45', 10, 4.04, 0.33);
  sheet(s45, [390, -47, 418, -19], c => {
    fill(c, oval(404, -33, 12.4), rad(c, 400, -37, 1, 404, -33, 13, [[0, '#ff9a86'], [0.45, '#ff3b30'], [1, '#c4141a']]));
  }, { thick: 0.05, edge: '#ffb0a0', res: 3.4 });
  glow(s45, { x: 0, y: 0, z: -0.012, r: 0.08, color: '#ff3b30', n: 10, gain: 4.2 });

  return { farLegs, nearLegs };
}
