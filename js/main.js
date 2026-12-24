// 組み立て。開いたカードの静止の姿勢（time.js の POSE）で一度組み、描く。
// ?manual=1 のときは自走せず、時間は window.__bingo.tick(dt) だけで進む（テスト用）。
import { POSE, HINGE_Y } from './time.js';
import { createStage } from './stage.js';
import { createPopup } from './popup.js';
import { buildCover, buildDesk } from './art-cover.js';
import { buildScenery } from './art-scenery.js';
import { buildDrum } from './drum.js';
import { buildSanta } from './santa.js';
import { buildDeer } from './deer.js';
import { buildConfetti } from './confetti.js';
import { buildTopDisc } from './topdisc.js';
import { buildHistory } from './history.js';
import { createUi } from './ui.js';
import { createSound } from './sound.js';
import { THREE, CARD } from './lib.js';
import { boundsOf } from './billboard.js';
import { buildQrView } from './qrview.js';
import { getRound, newRound } from './round.js';
import { updateGlows } from './glow.js';
import { buildSnow } from './snow.js';
import { fitSs, nextQuality, upQuality, WARMUP_FRAMES } from './quality.js';

const LOAD_TUNE_MS = 6000;               // 起動中の画質の調整に使う時間の上限
const DEER_AT ={ x: -6.25, y: 0.2, k: 0.98 };   // 鹿の置き場：左手前のプレゼント（F17）のすぐ左
const query = new URLSearchParams(location.search);
const err = document.getElementById('err');

export function showError(msg) {
  err.hidden = false;
  err.querySelector('p').textContent = msg;
  console.error(msg);
}

async function boot() {
  // 書体（同梱の woff2）。読めなければ組み立てない（寸法と絵が変わるので）
  for (const font of ['900 100px "Playfair Display"', '700 100px Sarabun']) {
    if (!((await document.fonts.load(font)).length > 0)) throw new Error(`書体が読めません ${font}`);
  }

  // 描画の細かさ：窓の物理ピクセルに合わせる（quality.js）。?ss= で決めたときは、それに固定して自動調整しない
  const fixedSs = +query.get('ss') || 0, manual = query.get('manual') === '1';
  const winFit = cap => fitSs({ winW: innerWidth, winH: innerHeight, dpr: devicePixelRatio, cap });
  const canvas = document.getElementById('gl');
  const stage = createStage(canvas, { ss: fixedSs || winFit() });
  let fit = fixedSs || winFit(stage.cap), q = { ss: fit, level: 0 };
  stage.setSs(q.ss);
  canvas.addEventListener('webglcontextrestored', () => location.reload());   // GPU の描画が一度失われたら、読み直して作り直す（出た数字は保存済み）
  const ssLog = [{ at: 'initial', ss: q.ss, fit: +fit.toFixed(3) }];      // ss・level の変わり方の記録（品質の原因を数字で確かめるため）
  const setQuality = (next, at, fps) => { q = next; stage.setSs(q.ss); stage.setLevel(q.level); ssLog.push({ at, fps: +fps.toFixed(1), ss: q.ss, level: q.level }); };
  window.addEventListener('resize', () => {                  // 窓の大きさ・dpr が変わったら、内部の大きさを合わせ直す
    if (fixedSs) return;
    fit = winFit(stage.cap); q = { ss: fit, level: q.level }; stage.setSs(q.ss); ssLog.push({ at: "resize", ss: q.ss, level: q.level });
  });
  const popup = createPopup(stage.scene);
  buildCover(popup);
  const desk = buildDesk(stage.scene);
  const scenery = buildScenery(popup);
  const drum = buildDrum(popup.layers.near, stage);
  const santa = buildSanta(popup.layers.near, { x: 6.3, y: 0, scale: 1.12 });
  const deer = buildDeer(popup.layers.front, DEER_AT);
  const snow = buildSnow(stage.scene);

  const state = POSE;
  popup.set(state);
  stage.place(state);
  // ひよこの手が持つ大きなコインと、手前の床の履歴（台つき）は、カメラが決まってから置く
  const topdisc = buildTopDisc(stage.scene, stage.camera, santa.hand);
  const history = buildHistory(stage.scene, stage.camera);

  // スポンサー欄はふだん出さない。協賛のある会だけ ?sponsor=sapporo2026 を付けて開く
  document.getElementById('sponsor').hidden = query.get('sponsor') !== 'sapporo2026';
  const qr = buildQrView(document.getElementById('hud'), getRound(window.localStorage));
  const render = () => stage.render(state);
  const sound = createSound();
  const confetti = buildConfetti(stage.scene, stage.camera);
  const flow = createUi({ sound, confetti, storage: window.localStorage, world: drum.world, drum, topdisc, history, santa, target: canvas, hud: document.getElementById('hud'), askResume: !manual, onReset: () => qr.set(newRound(window.localStorage)) });
  let clock = 0;
  const tick = dt => {
    clock += dt;
    updateGlows(clock);
    desk.update(clock); scenery.update(clock);      // ろうそくの炎のゆらぎと、頂の星のきらめき
    snow.update(dt);
    drum.world.step(dt);
    santa.update(dt); deer.update(dt, flow.ui.phase() !== 'idle', santa.cheerState().active); history.update(dt / flow.ui.speed());   // 速さ 0.25x では、履歴の動きも 4 倍に速める
    flow.update(dt);
    drum.sync();
    render();
  };

  // 部品（Object3D）の外接矩形（1280x720 上）
  const box = new THREE.Box3(), v = new THREE.Vector3();
  const screenOf = obj => {
    obj.updateWorldMatrix(true, true);
    box.setFromObject(obj);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.set(x, y, z).project(stage.camera);
      const sx = (v.x + 1) / 2 * 1280, sy = (1 - v.y) / 2 * 720;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const santaScreen = () => screenOf(santa.root);
  // コインを持つ手：外接矩形と、上がっているか（raised）・コインを持っているか（holding）
  const coinHand = () => ({ ...screenOf(santa.hand.group), raised: santa.hand.lift() >= 0.5, holding: topdisc.holding() });

  // 世界座標の四隅 → 画面（1280x720 上）の外接矩形
  const rectOf = pts => {
    if (!pts) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) {
      v.copy(p).project(stage.camera);
      const sx = (v.x + 1) / 2 * 1280, sy = (1 - v.y) / 2 * 720;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  // 開いたカード（緑の背面パネルと床）の外接矩形（1280x720 上）。左右の外側が「本の外側」の余白。幅は背面パネルで決め、下は床の手前の縁まで
  const cardRect = () => {
    const x = CARD.W / 2, top = HINGE_Y + CARD.D, zFront = CARD.BACK_Z + CARD.D;
    const panel = boundsOf(stage.camera, [[-x, top, CARD.BACK_Z], [x, top, CARD.BACK_Z], [-x, CARD.BASE_TOP, CARD.BACK_Z], [x, CARD.BASE_TOP, CARD.BACK_Z]].map(a => new THREE.Vector3(...a)));
    const floor = boundsOf(stage.camera, [[-x, CARD.BASE_TOP, zFront], [x, CARD.BASE_TOP, zFront]].map(a => new THREE.Vector3(...a)));
    return { x: panel.x, y: panel.y, w: panel.w, h: floor.y + floor.h - panel.y };
  };
  // 月（紙の円盤そのもの。光のにじみは含めない）の外接矩形
  const moonRect = () => {
    popup.layers.back.updateWorldMatrix(true, true);
    box.setFromObject(popup.layers.back.getObjectByName('B01').children[0]);
    return rectOf([box.min.x, box.max.x].flatMap(x => [box.min.y, box.max.y].flatMap(y => [box.min.z, box.max.z].map(z => new THREE.Vector3(x, y, z)))));
  };

  // 投影向け：F で全画面、マウスが 3 秒動かなければカーソルを消す
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
  });
  let hideCursor = 0;
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(hideCursor);
    hideCursor = setTimeout(() => document.body.classList.add('idle'), 3000);
  };
  window.addEventListener('mousemove', wake);
  wake();

  // 初めて円盤を飛ばすときの、シェーダーとテクスチャの準備（引っかかり）を、読み込み中に済ませる
  topdisc.prepare(88); topdisc.fly(drum.exit(), 0.5); tick(0); topdisc.cancel();
  tick(0);

  // 画面の点（1280x720 上）にある一番手前の物の名前。円盤は 'history'・'topdisc'、空は null
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pick = (x, y) => {
    stage.scene.updateMatrixWorld();
    ray.setFromCamera(ndc.set(x / 1280 * 2 - 1, 1 - y / 720 * 2), stage.camera);
    const meshes = [];
    stage.scene.traverseVisible(o => { if (o.isMesh) meshes.push(o); });
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    for (let o = hit.object; o; o = o.parent) if (o.userData.pick) return o.userData.pick;
    return 'other';
  };
  window.__card = { render, stage, popup };
  window.__bingo = {
    world: drum.world, discs: drum.discs, drum: { screen: drum.screen }, tick,
    game: flow.game, snow, sound,
    qr: { layout: qr.layout },
    pick, cardRect, moon: moonRect, quality: () => ({ ...stage.quality(), ssLog }),
    ui: {
      ...flow.ui, topDisc: () => topdisc.rect(), topDiscDigitScreen: () => rectOf(topdisc.digit()), coinHand,
      historyRects: () => history.rects(), historyDigitScreen: () => rectOf(history.newestDigit()),
      historyStand: () => history.stand(), historyTilt: () => history.tilts(), historyLeaving: () => history.leavingRects(),
    },
    celebrate: flow.celebrate, confetti: { stats: confetti.stats },
    deer: { screen: () => screenOf(deer.root), breath: deer.breath, motion: deer.motion }, gifts: () => screenOf(scenery.gifts),
    santa: { cheerState: santa.cheerState, screen: santaScreen, waves: santa.waves, sway: santa.sway, head: () => screenOf(santa.head) },
  };
  // 見えているタブでは、最初の描画が走る（rAF が回り出す）まで待ってから「準備できた」とする。非表示のタブは待たない
  if (document.visibilityState === 'visible') for (let i = 0; i < 2; i++) await Promise.race([new Promise(r => requestAnimationFrame(r)), new Promise(r => setTimeout(r, 10000))]);
  // 重いときは、読み込み中のうちに決めておく（見ている最中に画面が止まらないように）。シェーダーのコンパイルなどで遅い最初の WARMUP_FRAMES フレームは数えず、
  // そのあとの 24 フレームの「中央値の間隔」が 30 fps 未満のときだけ、効果を軽くする（引っかかった 1 フレームでは下げない）。最大 12 回
  // 調整に使う時間には上限を付ける（重い PC で、開くまでが 1 分以上にならないように）。残りは動き出してからの調整に任せる
  if (!fixedSs && !manual && document.visibilityState === 'visible') {
    const until = performance.now() + LOAD_TUNE_MS;
    await new Promise(done => { let n = 0; const f = () => { tick(0.016); if (++n >= WARMUP_FRAMES || performance.now() > until - LOAD_TUNE_MS / 2) done(); else requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(done, LOAD_TUNE_MS / 2); });
    for (let round = 0; round < 12 && performance.now() < until; round++) {
      const gaps = []; let t0 = 0, over = false;
      await new Promise(done => {
        const f = now => { if (over) return; tick(0.016); if (t0) gaps.push(now - t0); t0 = now; if (gaps.length >= 24 || (gaps.length >= 8 && now > until)) { over = true; return done(); } requestAnimationFrame(f); };
        requestAnimationFrame(f);
        setTimeout(() => { over = true; done(); }, Math.max(1500, until - performance.now()));
      });
      if (gaps.length < 8) break;
      const fps = 1000 / gaps.sort((a, b) => a - b)[gaps.length >> 1];
      let next = q;
      for (let k = fps < 10 ? 4 : fps < 20 ? 2 : 1; k > 0; k--) next = nextQuality(next, fps, fit);   // とても重いときは、まとめて下げる
      if (next === q) break;
      setQuality(next, 'load', fps);
      tick(0);                          // 大きさを変えるとキャンバスは一度消えるので、その場で描き直す
    }
  }
  window.__ready = true;
  // 開いている間は画面を消さない。タブが隠れると外れるので、見えるたびに取り直す
  const keepAwake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', keepAwake);
  keepAwake();
  document.getElementById('loading').hidden = true;
  err.hidden = true;                       // 20 秒の見張りが先に出したエラー表示は、成功したら必ず消す

  if (!manual) {
    // 実測：rAF の間隔（ms）。?perf=1 のときだけ window.__perf で読める
    let last = performance.now(), gaps = [], count = 0, since = 0;
    if (query.get('perf') === '1') {
      window.__perf = {
        reset() { gaps = []; },
        stats() {
          const a = gaps.slice().sort((x, y) => y - x), n = a.length, w = a.slice(0, Math.max(1, Math.round(n * 0.01)));
          const mean = n ? a.reduce((x, y) => x + y, 0) / n : Infinity;
          return { frames: n, avgFps: 1000 / mean, p1LowFps: 1000 / (w.reduce((x, y) => x + y, 0) / w.length || Infinity), ss: q.ss, worst: a.slice(0, 6).map(Math.round) };
        },
        ss: () => q.ss,
        log: () => ssLog,
      };
    }
    let dropped = false;                 // 本番の描画中に一度でも下げたら、もう上げない（上げ下げの往復＝ちらつきを防ぐ）
    const frame = now => {
      requestAnimationFrame(frame);      // 先に予約する。描画で例外が 1 回出ても、次のコマは回り続ける
      const gap = now - last;
      last = now;
      gaps.push(gap); if (gaps.length > 20000) gaps.shift();
      // 2 秒の平均が 30 fps 未満なら効果を軽くし（軽くしきったら ss を下げ）、55 fps 以上の余裕があれば ss・効果を戻す（一度下げた後は戻さない）。非表示のタブでは測らない
      // 一度きりの引っかかり（再描画の準備など）は、重さの証拠にしない。0.25 秒を超える間隔があった窓は捨てる
      // 画質の変更は、必ず描く前に行う（大きさを変えるとキャンバスが消えるので、描いた後だと 1 コマ黒くなる）
      if (gap > 250) since = count = 0;
      else if (!fixedSs && document.visibilityState === 'visible') {
        since += gap; count++;
        if (since >= 2000) {
          const fps = count * 1000 / since, down = nextQuality(q, fps, fit), next = down !== q ? down : dropped ? q : upQuality(q, fps, fit);
          if (down !== q) dropped = true;
          if (next !== q) setQuality(next, 'live', fps);
          since = count = 0;
        }
      } else since = count = 0;
      tick(Math.min(0.25, gap / 1000));
    };
    requestAnimationFrame(frame);
  }
}

boot().catch(e => showError(`読み込みに失敗しました（vendor/ のファイルが読めない可能性）。\n${e.message || e}\n${(e.stack || "").slice(0, 600)}`));
