// 効果音。Web Audio で合成する（音のファイル・外部取得なし）。ブラウザの自動再生の制限のため、AudioContext は最初のキー・クリック（unlock）で作る。
// 予約は cue ごとに一度で済ませる（毎フレームは何もしない）。
// 音量はここで決める。マスターを最大近くまで上げ、出力の手前のコンプレッサー（リミッターのつもり）で割れを抑える。各音の相対比は変えない。
import { createBgm } from './bgm.js';
export const MASTER_GAIN = 0.9;
const LIMITER = { threshold: -10, knee: 6, ratio: 20, attack: 0.002, release: 0.2 };   // 単位：dB・dB・比・秒・秒

// ドラムロールの計画：短いノイズのバーストが次第に速く・大きくなる。t は開始からの秒、gain は 0〜1
export function risePlan(duration) {
  const k = duration / 2.9, plan = [];
  for (let t = 0; t < duration;) {
    const u = t / duration, gap = k * (0.30 - 0.245 * u);
    plan.push({ t, gain: 0.12 + 0.88 * u, dur: Math.min(0.1, gap * 0.7) });
    t += gap;
  }
  return plan;
}

// 「ポン」：明るい 2 音（2 つ目が高い）。t は着地の瞬間からの秒
export const landPlan = () => [
  { t: 0, freq: 880, dur: 0.18, gain: 0.8 },
  { t: 0.09, freq: 1318, dur: 0.32, gain: 0.8 },
];

// お祝いのファンファーレ：上へ駆け上がる明るい和音の分散。最後の音が一番高い。t は始めからの秒、全体で 2.5 秒以内
export const fanfarePlan = () => [
  { t: 0, freq: 523.25, dur: 0.22, gain: 0.7 },
  { t: 0.12, freq: 659.25, dur: 0.22, gain: 0.7 },
  { t: 0.24, freq: 783.99, dur: 0.22, gain: 0.7 },
  { t: 0.36, freq: 1046.5, dur: 0.3, gain: 0.8 },
  { t: 0.62, freq: 783.99, dur: 0.16, gain: 0.7 },
  { t: 0.78, freq: 1046.5, dur: 0.5, gain: 0.8 },
  { t: 1.1, freq: 1318.5, dur: 1.2, gain: 0.9 },
];

export function createSound({ AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext } = {}) {
  let ctx = null, master = null, fx = null, noise = null, muted = false, dummy = false, lastCue = null, bgm = null;
  const want = { on: true, ducked: false };     // BGM のオン／オフと、下げているか（AudioContext を作る前から持つ）
  const logged = [];

  // 単音（サイン波）。from から to へ周波数を滑らせてもよい
  const tone = (t, freq, dur, gain, to = freq) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(fx);
    o.start(t); o.stop(t + dur + 0.05);
  };

  // ノイズのバースト（ドラムの一打）
  const burst = (t, gain, dur) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = 'lowpass'; f.frequency.setValueAtTime(700, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(fx);
    s.start(t); s.stop(t + dur + 0.02);
  };

  // 効果音の通り道。つなぎ替えると、予約済みの音（ロール・ファンファーレ）も止まる
  const newFx = () => { if (fx) fx.disconnect(); fx = ctx.createGain(); fx.connect(master); };

  // ダミーの電子音（角ばった単純な音）
  const pip = (t, freq) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.12, t);
    g.gain.setValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(fx);
    o.start(t); o.stop(t + 0.1);
  };

  // ミュートは master を即 0 に（予約済みの rise も止める）。解除で MASTER_GAIN に戻す
  const applyMute = () => {
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(muted ? 0 : MASTER_GAIN, ctx.currentTime);
  };

  // cue を鳴らす。鳴らしたら true（未 unlock・ミュートなら false）
  const cue = (name, duration, play) => {
    if (!ctx || muted) return false;
    play(ctx.currentTime);
    logged.push(name);
    lastCue = { cue: name, duration };
    return true;
  };

  return {
    unlock() {
      if (!AudioContextClass) return;
      if (!ctx) {
        ctx = new AudioContextClass();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : MASTER_GAIN;
        const limiter = ctx.createDynamicsCompressor();
        for (const k of Object.keys(LIMITER)) limiter[k].value = LIMITER[k];
        master.connect(limiter); limiter.connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        newFx();
        bgm = createBgm({ ctx, out: master });
        bgm.duck(want.ducked);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (want.on && !dummy) bgm.start();       // 最初のキー・クリックで BGM が始まる
    },
    ctxState: () => (ctx ? ctx.state : null),
    setMuted(b) { muted = !!b; applyMute(); },
    toggleMute() { muted = !muted; applyMute(); return muted; },
    isMuted: () => muted,
    rise: duration => cue('rise', duration, t => { for (const b of risePlan(duration)) burst(t + b.t, b.gain, b.dur); }),
    hold: () => cue('hold', null, t => tone(t, 110, 0.25, 0.2)),
    land: () => cue('land', null, t => { for (const n of landPlan()) tone(t + n.t, n.freq, n.dur, n.gain); }),
    fanfare: () => cue('fanfare', 2.5, t => { for (const n of fanfarePlan()) { tone(t + n.t, n.freq, n.dur, n.gain * 0.5); tone(t + n.t, n.freq * 2, n.dur * 0.7, n.gain * 0.18); } }),
    // BGM の窓口（AudioContext を作る前でも状態を持つ）。M のミュートは master で効くので、BGM も消える
    bgm: {
      state: () => (bgm ? bgm.state() : { on: want.on, ducked: want.ducked, scheduledUntil: 0, count: 0 }),
      toggle() { want.on = !want.on; if (bgm) (want.on && !dummy ? bgm.start() : bgm.stop()); return want.on; },
      duck(b) { want.ducked = !!b; if (bgm) bgm.duck(b); },
      pump() { if (bgm) bgm.pump(); },
    },
    duck(b) { this.bgm.duck(b); },
    // ダミーモード：BGM と鳴っている効果音を止める。戻ると BGM が始まる
    setDummy(b) {
      dummy = !!b;
      if (!ctx) return;
      if (dummy) { bgm.stop(); newFx(); } else if (want.on) bgm.start();
    },
    beep: (result = false) => cue(result ? 'beep2' : 'beep', null, t => { pip(t, 880); if (result) pip(t + 0.14, 1320); }),
    // そりの演出：鈴（シャンシャン）と、上っていく魔法のきらきら。最後に和音
    sleigh: duration => cue('sleigh', duration, t => {
      for (let i = 0; i * 0.19 < duration - 0.9; i++) {
        const at = t + i * 0.19, v = 0.09 * Math.min(1, 0.3 + i / 8);
        for (const [f, d] of [[2637, 0.14], [3520, 0.11], [4699, 0.09], [6271, 0.07]]) { tone(at, f, d, v); tone(at + 0.045, f * 1.013, d * 0.7, v * 0.7); }
      }
      const scale = [1047, 1319, 1568, 2093, 2637, 3136];
      for (let i = 0; i < 40; i++) tone(t + 0.3 + i * 0.1, scale[(i * 2 + Math.floor(i / 7)) % 6], 0.35, 0.09);
      for (const [i, f] of [1047, 1319, 1568, 2093, 2637, 3136, 4186].entries()) tone(t + duration - 1.25 + i * 0.045, f, 1.1, 0.14);
    }),
    bgmToggle() { return this.bgm.toggle(); },
    undo: () => cue('undo', null, t => tone(t, 520, 0.1, 0.3, 390)),
    reset: () => cue('reset', null, t => tone(t, 440, 0.22, 0.3, 220)),
    log: () => logged.slice(),
    last: () => lastCue,
  };
}
