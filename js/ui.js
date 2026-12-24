// 抽選の流れ（入力・演出・保存の復元）。時間は tick(dt) の dt だけで進む。
// 演出：rise（回転が加速し、円盤が出口へ近づく。ひよこの手が下りて、前のコインは消える）→ hold（出口で止まって揺れる）→ fly（ひよこの手へ飛ぶ。手が上がって迎える）。
import { createGame } from './game.js';
import { buildReset, buildResume } from './reset.js';
import { smooth } from './lib.js';
import { buildTable } from './table.js';
import { buildDebug } from './debug.js';
import { buildDummy } from './dummy.js';

const BASE_SPIN = 0.35, PEAK_SPIN = 2.6;   // ドラムの回転速度（rad/s）
const SPIN_UP = 2.5;                       // 回転が加速しきるまでの秒数
const EJECT_AT = 1.2;                      // 円盤を出口へ動かし始める時刻
const RISE = 2.9, HOLD = 1.3, FLY = 0.85;  // 各段階の秒数（速さ 1x）。合計 5.05 秒
const LOWER = 0.6;                         // 手が下りる秒数（rise の最初）。前のコインはその間に小さくなって消える

export function createUi({ storage, world, drum, topdisc, history, santa, confetti, target, hud, sound, askResume, onReset }) {
  const game = createGame({ storage });
  let spin = BASE_SPIN, speed = 1;
  let celebrating = false;                 // お祝い（C）の間：紙吹雪が舞い、ひよこが万歳する。BGM は下げる
  let run = null;                          // 演出中: { id, n, k, t, t0, phase, ejected, pushed, from, screen }

  const setSpin = w => { spin = w; world.setDrumSpin(w); };
  setSpin(BASE_SPIN);

  const table = buildTable(hud);
  const quiet = () => speed !== 1;           // 演出の速さ 0.25x（デバッグ）では音を鳴らさない
  const refresh = () => table.update(game.drawn);
  const last = () => { const d = game.drawn; return d.length ? d[d.length - 1] : null; };

  // 手：コインを持っているなら上がり、持っていないなら下りている
  const settle = () => { topdisc.set(last()); santa.hand.set(last() ? 1 : 0); };

  // 保存から戻す：出た数字の円盤はドラムの外、履歴は直近 10 個、ひよこの手は最後の数字のコイン
  const restore = () => {
    world.reset();
    for (const n of game.drawn) world.setOut(n - 1);
    history.set(game.history(10));
    settle();
    refresh();
  };
  restore();

  function start() {
    if (table.isOpen() || resetUi.isOpen() || resume.isOpen() || dummy.asking() || dummy.active()) return;    // 全体表・確認が開いている間と、ダミー中は抽選しない
    const n = game.draw();
    if (n === null) return;
    topdisc.prepare(n);
    santa.wave();
    if (!quiet()) { sound.rise(RISE * speed); sound.duck(true); }
    run = { id: n - 1, n, k: speed, mute: quiet(), t: 0, t0: 0, phase: 'rise', ejected: false, pushed: false, from: null, screen: null, had: game.drawn.length > 1 };
  }

  function undo() {
    if (run) return;
    const n = game.undo();
    if (n === null) return;
    if (!quiet()) sound.undo();
    world.putBack(n - 1);
    history.undo(game.history(10));
    settle();
    refresh();
  }

  function setCount(k) {
    if (run || !game.setCount(k)) return;
    restore();
  }

  function reset() {
    run = null;
    game.reset();
    onReset?.();                             // 新しい回：QR の番号を変える（参加者が読み直すとカードが新しくなる）
    if (!quiet()) sound.reset();
    topdisc.cancel();
    if (!celebrating) sound.duck(false);
    restore();
    setSpin(BASE_SPIN);
  }

  // C：お祝い。紙吹雪が全画面に舞い、ひよこサンタが万歳して跳ねる。抽選の演出中は何もしない。お祝いの途中でもう一度で最初から
  function celebrate() {
    if (run) return;
    celebrating = true;
    confetti.start();
    santa.cheer();
    sound.fanfare();
    sound.duck(true);
  }

  const resetUi = buildReset(hud, reset);

  const muteToggle = () => { sound.toggleMute(); debug.showMute(sound.isMuted()); };
  const dummy = buildDummy(hud, { game, storage, sound, leave: () => { table.close(); restore(); }, mute: muteToggle });
  const resume = buildResume(hud, reset);
  if (askResume && game.drawn.length && !dummy.active()) resume.open(game.drawn.length);
  const askReset = () => { if (!dummy.active() && !dummy.asking() && !resume.isOpen()) resetUi.open(game.drawn.length); };   // ダミー中は開かない（誤消去を防ぐ）

  const debug = buildDebug(hud, {
    p1: start,
    p10: () => setCount(Math.min(75, game.drawn.length + 10)),
    to30: () => setCount(30),
    to75: () => setCount(75),
    undo, reset: askReset,
    speed: () => { speed = speed === 1 ? 0.25 : 1; },
    table: () => table.toggle(),
    mute: muteToggle,
    celebrate,
    bgm: () => { sound.bgmToggle(); debug.showBgm(sound.bgm.state().on); },
  });

  function update(dt) {
    confetti.update(dt);
    dummy.update(dt);
    if (celebrating && !confetti.active()) { celebrating = false; if (!run || run.phase === 'fly') sound.duck(false); }
    step(dt);
    topdisc.follow();                      // 手は揺れる・動くので、持っているコインも手についていく
  }

  function step(dt) {
    if (!run) return;
    run.t += dt / run.k;
    if (run.phase === 'rise') {
      const low = smooth(0, LOWER, run.t);
      santa.hand.set(run.had ? 1 - low : 0);
      topdisc.release(low);
      if (!run.ejected && run.t >= EJECT_AT) { world.eject(run.id, (RISE - EJECT_AT) * run.k); run.ejected = true; }
      setSpin(BASE_SPIN + (PEAK_SPIN - BASE_SPIN) * smooth(0, SPIN_UP, run.t));
      if (run.t >= RISE && world.discs[run.id].out) { run.phase = 'hold'; run.t0 = run.t; run.from = drum.exit(); if (!run.mute) sound.hold(); }
    }
    if (run.phase === 'hold') {
      const th = run.t - run.t0;
      setSpin(BASE_SPIN + (PEAK_SPIN - BASE_SPIN) * (1 - smooth(0, HOLD, th)));
      run.screen = topdisc.hold(run.from, th);
      if (th >= HOLD) { run.phase = 'fly'; run.t0 = run.t; run.screen = topdisc.fly(run.from, 0); if (!celebrating) sound.duck(false); }
    } else if (run.phase === 'fly') {
      const u = (run.t - run.t0) / FLY;
      santa.hand.set(smooth(0, 0.45, u));             // 飛び始めに手が上がり、腕がコインの通り道をふさがない。着くまでに構えて迎える
      if (u >= 0.75 && !run.pushed) { history.push(run.n); run.pushed = true; }   // 履歴の円盤は、着く少し前に上から落ち始める
      if (u >= 1) {
        santa.hand.set(1);
        topdisc.land();
        if (!run.mute) sound.land();
        setSpin(BASE_SPIN);
        run = null;
        game.finish();
        refresh();
      } else run.screen = topdisc.fly(run.from, u);
    }
  }

  // 入力：キーは window、クリックは画面（canvas）
  const plain = e => !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);
  const onKey = e => {
    sound.unlock();                        // 最初のキー・クリックで AudioContext を作る（ブラウザの自動再生の制限）
    if (resume.isOpen()) { resume.key(e); return; }     // 開いた直後の確認の間は、抽選などのキー操作をしない
    if (resetUi.isOpen()) { resetUi.key(e); return; }   // リセットの確認が開いている間は、Esc 以外のキー操作をすべて無効（入力欄の文字入力は止めない）
    if (dummy.asking()) { e.preventDefault(); dummy.askKey(e); return; }
    if (dummy.active()) { dummy.key(e); return; }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) start();
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      if (!e.repeat) undo();
    } else if (e.code === 'KeyH' && plain(e)) { if (!e.repeat) table.toggle(); }
    else if (e.code === 'KeyC' && plain(e)) { if (!e.repeat) celebrate(); }
    else if (e.code === 'KeyB' && plain(e)) { if (!e.repeat) { sound.bgmToggle(); debug.showBgm(sound.bgm.state().on); } }
    else if (e.code === 'KeyM' && plain(e)) { if (!e.repeat) muteToggle(); }
    else if (e.code === 'Escape') table.close();
    else if (e.code === 'KeyD' && plain(e)) { if (!e.repeat) debug.toggle(); }
    else if (e.code === 'KeyR' && e.shiftKey && !e.repeat) { e.preventDefault(); askReset(); }   // 開いた入力欄に R が入らないように
    else if (e.code === 'KeyD' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat && !run) { table.close(); dummy.ask(); } }
  };
  window.addEventListener('keydown', onKey);
  target.addEventListener('click', () => { sound.unlock(); start(); });

  return {
    game, update,
    celebrate: { start: celebrate, active: () => confetti.active(), t: () => confetti.t() },
    ui: {
      topDiscText: () => (topdisc.n() ? String(topdisc.n()) : ''),
      historyNumbers: () => history.numbers(),
      spin: () => spin,
      resetOpen: () => resetUi.isOpen(),
      dummy: () => ({ active: dummy.active(), asking: dummy.asking(), returning: dummy.returning() }),
      setSpeed: k => { speed = k; },
      speed: () => speed,
      phase: () => (run ? run.phase : 'idle'),
      drawScreen: () => (run && run.phase !== 'rise' ? run.screen : null),
    },
  };
}
