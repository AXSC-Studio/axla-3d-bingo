// 出た数字の大きなコイン（チップ）。ひよこサンタの外側（画面の右側）の手が、その縁を持つ。出口から手へ飛んでくる。
// 見た目はドラムの円盤と同じチップの流儀（CHIP）で、数字だけ大きく刷る。コインの位置は手の位置（握る点 grip と腕の向き axis）から決める。
import { THREE, mkCanvas, rng, lerp, easeInOut, easeOutBack } from './lib.js';
import { CHIP, discGeometry, paintDisc, paintChipSide, discDigitBox, SIDE_W, SIDE_H } from './drum.js';
import { pxPerUnit, circleRect, toScreen } from './billboard.js';

const SIZE = 0.215;                 // コインの直径（画面の高さに対する比）。20% 以上
const TEX = 768, DK = 1, DY = 0;    // 面の絵の大きさ（px）、数字の拡大倍率と上へずらす量
const GRIP = 0.86;                  // 握る点からコインの中心までの距離（コインの半径に対する比）。手は縁の少し内側に重なる

// コイン 1 枚（面と側面の絵は数字ごとに描き直す）。rd は半径（世界の長さ）
function single(rd) {
  const cv = mkCanvas(TEX, TEX), g = cv.getContext('2d'), r = rng(7);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const sc = mkCanvas(SIDE_W, SIDE_H), sg = sc.getContext('2d');
  const stex = new THREE.CanvasTexture(sc);
  stex.colorSpace = THREE.SRGBColorSpace; stex.generateMipmaps = false; stex.minFilter = THREE.LinearFilter;
  const face = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.48, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const side = new THREE.MeshPhysicalMaterial({ map: stex, roughness: 0.55, metalness: 0 });
  const mesh = new THREE.Mesh(discGeometry(rd, rd * 2 * CHIP.thick), [side, face]);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.pick = 'topdisc';
  mesh.userData.n = 0;
  mesh.userData.paint = n => {
    g.clearRect(0, 0, TEX, TEX);
    paintDisc(g, TEX / 2, TEX / 2, TEX / 2 - 1, n - 1, r, DK, DY);
    tex.needsUpdate = true;
    sg.clearRect(0, 0, SIDE_W, SIDE_H);
    paintChipSide(sg, 0, n - 1);
    stex.needsUpdate = true;
    mesh.userData.n = n;
  };
  return mesh;
}

// hand：santa.hand（grip：握る点、axis：腕の向きを示す点）
export function buildTopDisc(scene, camera, hand) {
  const fwd = new THREE.Vector3(), gp = new THREE.Vector3(), ap = new THREE.Vector3();
  hand.grip.getWorldPosition(gp);
  camera.getWorldDirection(fwd);
  const rd = SIZE * 720 / 2 / pxPerUnit(camera, gp.clone().sub(camera.position).dot(fwd));
  let rest = single(rd), fly = single(rd);         // 手の中のコイン、飛んでくるコイン
  scene.add(rest, fly);
  let restK = 0;                                // 手の中のコインの大きさ（0〜1。次の抽選が始まると小さくなって消える）

  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0), home = new THREE.Vector3();
  // 握っているときのコインの中心（世界）。握る点から腕の向きへ半径 × GRIP。面は手の指のすぐ後ろ
  const held = () => {
    hand.grip.getWorldPosition(gp); hand.axis.getWorldPosition(ap);
    home.copy(ap).sub(gp).normalize().multiplyScalar(rd * GRIP).add(gp);
    home.z -= rd * CHIP.thick + 0.35;
    return home;
  };
  const place = (m, pos, k, roll = 0) => {
    m.position.copy(pos); m.scale.setScalar(Math.max(k, 0.0001));
    m.rotation.set(0, 0, roll);
    m.visible = k > 0.001;
  };
  const apply = () => place(rest, held(), rest.userData.n ? restK : 0);

  // 飛ぶコインの画面上の中心と直径
  const flyScreen = () => {
    const [x, y] = toScreen(camera, fly.position), r = circleRect(camera, fly.position, rd * fly.scale.x);
    return { x, y, w: r.w };
  };

  return {
    // 手の中のコインの数字（null で何も持たない）
    set(n) { if (n) rest.userData.paint(n); else rest.userData.n = 0; restK = n ? 1 : 0; apply(); },
    n: () => rest.userData.n,
    holding: () => rest.userData.n > 0 && restK > 0.5,
    // 次の抽選が始まったら、持っていたコインは u（0〜1）で小さくなって消える
    release(u) { restK = 1 - u; apply(); },
    // 毎フレーム：手が動く（揺れ・上げ下げ）ので、持っているコインも手についていく
    follow() { if (restK > 0) apply(); },
    // 外接矩形と数字の外接矩形（画面上）
    rect() {
      const n = rest.userData.n;
      return n && restK > 0.001 ? { n, ...circleRect(camera, held(), rd * restK) } : null;
    },
    digit() {
      const n = rest.userData.n;
      if (!n) return null;
      const b = discDigitBox(n, DK, DY), s = rd * restK, c = held().clone();
      return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => c.clone().addScaledVector(right, x * s).addScaledVector(up, y * s));
    },
    // 飛ぶコインに数字 n を刷って用意する
    prepare(n) { fly.userData.paint(n); fly.visible = false; },
    // 出口（from: { pos, rd }）で止まって揺れる。th は止まってからの秒数。最初の少しの間に、見やすいよう 2.2 倍まで膨らむ
    hold(from, th) {
      from.k = 1 + 1.2 * easeOutBack(th / 0.3, 1.2);
      const p = from.pos.clone().addScaledVector(right, 0.1 * Math.sin(th * 38) + 0.04 * Math.sin(th * 71)).addScaledVector(up, 0.07 * Math.sin(th * 52 + 1));
      place(fly, p, from.rd * from.k / rd, 0.12 * Math.sin(th * 45));
      return flyScreen();
    },
    // 手へ飛ぶ。u は 0〜1。着く先は、そのときの手の中の位置（手は動く）
    fly(from, u) {
      const e = easeInOut(u), p = from.pos.clone().lerp(held(), e);
      p.addScaledVector(up, Math.sin(Math.PI * e) * 0.9);
      place(fly, p, lerp(from.rd * (from.k || 1) / rd, 1, e), -(1 - e) * 1.4);
      return flyScreen();
    },
    // 飛び終わり：飛んできたコインが、手の中のコインになる
    land() {
      [rest, fly] = [fly, rest];
      fly.visible = false; fly.userData.n = 0;
      restK = 1;
      apply();
    },
    // 取りやめ（リセットなど）：飛ぶコインを隠す
    cancel() { fly.visible = false; restK = rest.userData.n ? 1 : 0; apply(); },
  };
}
