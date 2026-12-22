// 手前の床に置いた数字立て（台）に、直近 10 個の小さな紙の円盤を差し込んで並べる。左が古く、右が新しい。
// 10 個に満たないときは、使う溝を中央に寄せる（溝は 10 個のまま台に残る）。新しい円盤は上から落ちて刺さり、取り消しでは上へ抜けて消える。
import { THREE, easeOutBack, easeInOut, clamp } from './lib.js';
import { discMesh, setDiscNumber, discDigitBox, CHIP } from './drum.js';
import { groundAt, pxPerUnit, circleRect, boundsOf, toScreen } from './billboard.js';
import { buildStand, standCorners, seatHeight, GREEN } from './stand.js';

const MAX = 10;
const AT = { x: 640, y: 704 };              // 台の手前の下の縁の中央（画面の点。1280×720 上。床に置く）
const RADIUS_PX = 38, PITCH_PX = 82;        // 円盤の半径と、溝の間隔（画面の px）
const HEIGHT_PX = 34, DEPTH_PX = 56;        // 台の手前の面の高さと奥行き
const SEAT = 0.04;                          // 円盤の下端が溝の縁より下に出る割合（円盤の高さに対して）。実際には手前の面が、これに約 16% を足して隠す（円盤の 7 割より上は必ず見える）
const DK = 1.2, DY = 0.17;                // 数字の大きさの倍率と、上へずらす量（溝の縁に隠れないように。無地の円の中に収まる）
const FALL = 0.55, DROP = 0.5, PULL = 0.5;  // 落ちてくる高さ（円盤の高さに対して）・落ちる秒数・抜ける秒数
const TILT = 0.007;                         // 傾き（ラジアン）。数字で決まり、最大でも約 2 度

export function buildHistory(scene, camera) {
  const FLOOR_Y = 0.12;
  const { point, dist } = groundAt(camera, AT.x, AT.y, FLOOR_Y);
  const unit = pxPerUnit(camera, dist), RD = RADIUS_PX / unit, STEP = PITCH_PX / unit, T = RD * 2 * CHIP.thick;
  const stand = buildStand({ name: 'history-stand', paper: GREEN, slots: MAX, pitch: STEP, height: HEIGHT_PX / unit, depth: DEPTH_PX / unit, slotW: T * 1.9, pad: 14 / unit });
  const root = stand.group;
  root.position.copy(point).add(new THREE.Vector3(0, stand.height, -stand.depth / 2));
  scene.add(root);
  const mesh = discMesh(MAX + 2, RD, { dk: DK, dy: DY, t: T });   // +2 は、抜けていく途中の円盤
  mesh.userData.pick = 'history';
  root.add(mesh);
  root.updateMatrixWorld(true);
  const C0 = seatHeight(camera, stand, RD, SEAT, stand.depth / 2);   // 円盤の中心の、台の上面からの高さ

  let items = [];                     // { n, slot, x, fall, born }（左＝古い）。x は今の横位置（溝へ寄っていく）
  let leaving = [];                   // 抜けていく途中の { n, x, up }
  const start = count => Math.floor((MAX - count) / 2);          // 使う溝の先頭（中央寄せ）
  const reslot = () => items.forEach((it, i) => { it.slot = start(items.length) + i; });
  const tilt = n => ((n * 37) % 11 - 5) * TILT;
  const lift = it => {                // 持ち上がっている高さ：落ちてくる間、溝から別の溝へ動く間
    const fall = (1 - easeOutBack(it.born, 1.2)) * FALL * 2 * RD;
    return Math.max(fall, Math.min(1, Math.abs(stand.slotX(it.slot) - it.x) / (0.3 * STEP)) * (SEAT + 0.12) * 2 * RD);
  };
  const place = it => {               // 円盤の中心と傾き：差し込み口（台の上面の x, 0）を支点に傾く
    const a = tilt(it.n), up = C0 + (it.up !== undefined ? easeInOut(it.up) * 2.6 * RD : lift(it));
    return { x: it.x - Math.sin(a) * up, y: Math.cos(a) * up, a };
  };

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1);
  function draw() {
    const all = [...items, ...leaving];
    for (let i = 0; i < MAX + 2; i++) {
      const it = all[i];
      if (!it) { mesh.setMatrixAt(i, m.compose(p.set(0, 0, 0), q.identity(), sc.set(0, 0, 0))); continue; }
      setDiscNumber(mesh, i, it.n);
      const c = place(it), k = it.up !== undefined ? 1 - clamp((it.up - 0.55) / 0.45) : 1;
      mesh.setMatrixAt(i, m.compose(p.set(c.x, c.y, 0), q.setFromAxisAngle(zAxis, c.a), sc.setScalar(Math.max(k, 0.0001))));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  const spawn = (n, born) => ({ n, slot: 0, x: 0, born });
  const fromList = (list, old) => {
    const a = list.slice(-MAX);
    items = a.map(n => old.find(it => it.n === n) || spawn(n, 1));
    reslot();
    for (const it of items) if (!old.includes(it)) it.x = stand.slotX(it.slot);
    draw();
  };
  draw();

  const worldOf = (x, y) => root.localToWorld(new THREE.Vector3(x, y, 0));
  const rectOf = it => { const c = place(it); return { n: it.n, slot: it.slot, ...circleRect(camera, worldOf(c.x, c.y), RD) }; };

  return {
    // 見えている円盤の外接矩形（画面上。左＝古い）。slot は台の溝の番号（0〜9）
    rects() { root.updateMatrixWorld(true); return items.map(rectOf); },
    // 台：外形の矩形と、溝ごとの手前の縁の矩形（y は縁の上辺）
    stand() {
      root.updateMatrixWorld(true);
      const edge = toScreen(camera, root.localToWorld(new THREE.Vector3(0, 0, stand.depth / 2)))[1], low = toScreen(camera, root.localToWorld(new THREE.Vector3(0, -stand.height, stand.depth / 2)))[1];
      const slots = Array.from({ length: MAX }, (_, i) => {
        const x0 = toScreen(camera, root.localToWorld(new THREE.Vector3(stand.slotX(i) - STEP / 2, 0, stand.depth / 2)))[0], x1 = toScreen(camera, root.localToWorld(new THREE.Vector3(stand.slotX(i) + STEP / 2, 0, stand.depth / 2)))[0];
        return { x: x0, y: edge, w: x1 - x0, h: low - edge };
      });
      return { rect: boundsOf(camera, standCorners(stand)), slots };
    },
    // 見えている円盤の傾き（度。rects と同じ順）
    tilts: () => items.map(it => tilt(it.n) * 180 / Math.PI),
    // 抜けていく途中の円盤の外接矩形
    leavingRects() { root.updateMatrixWorld(true); return leaving.map(rectOf); },
    // 一番新しい円盤の数字の外接矩形の四隅（世界座標。なければ null）
    newestDigit() {
      const it = items[items.length - 1];
      if (!it) return null;
      root.updateMatrixWorld(true);
      const b = discDigitBox(it.n, DK, DY), c = place(it), cos = Math.cos(c.a), sin = Math.sin(c.a);
      return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => worldOf(c.x + (x * cos - y * sin) * RD, c.y + (x * sin + y * cos) * RD));
    },
    // 見えている数字（左＝古い）
    numbers: () => items.map(it => it.n),
    // 一度に置く（再読み込み・取り消し以外の入れ替えのとき）
    set(list) { leaving = []; fromList(list, []); },
    clear() { this.set([]); },
    // 取り消し：いちばん新しい円盤を上へ抜き、残りは今の位置のまま（古い数字が左から戻るときは上から落ちて刺さる）
    undo(list) {
      const gone = items[items.length - 1];
      if (gone && !list.includes(gone.n)) leaving.push({ n: gone.n, x: gone.x, up: 0 });
      const old = items.filter(it => it !== gone);
      fromList(list, old);
      for (const it of items) if (!old.includes(it)) it.born = 0;
    },
    // 新しい数字を右端に足す（11 個目は、いちばん古いのを上へ抜く）
    push(n) {
      const it = spawn(n, 0);
      items.push(it);
      if (items.length > MAX) { const old = items.shift(); leaving.push({ n: old.n, x: old.x, up: 0 }); }
      reslot();
      it.x = stand.slotX(it.slot);
    },
    update(dt) {
      for (const it of items) {
        it.x += (stand.slotX(it.slot) - it.x) * (1 - Math.exp(-dt / 0.09));
        if (Math.abs(stand.slotX(it.slot) - it.x) < 1e-4) it.x = stand.slotX(it.slot);
        it.born = clamp(it.born + dt / DROP);
      }
      for (const it of leaving) it.up += dt / PULL;
      leaving = leaving.filter(it => it.up < 1);
      draw();
    },
  };
}
