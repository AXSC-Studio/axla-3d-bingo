// BGM：Web Audio で合成するオルゴール／鈴の音（音のファイル・外部取得なし）。伝承曲（著作権のない曲）を続けて、ループする。
// 先読み方式：TICK_MS ごとに pump() が、いまから LOOKAHEAD 秒先までの音を予約する（setTimeout で繰り返す。rAF は使わない）。
export const BGM_GAIN = 0.16;     // BGM の音量（効果音より控えめ）
export const DUCK_RATIO = 0.4;    // 抽選の rise〜hold・お祝いの間は、音量をこの比に下げる
export const LOOKAHEAD = 0.3;     // 先読みの長さ（秒）
export const TICK_MS = 80;        // pump を呼ぶ間隔（ミリ秒）
const START_DELAY = 0.05;         // 始めてから最初の音までの秒
const BEAT = 0.4;                 // 1 拍の秒（150 拍/分）
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// 譜面：'音名[#]オクターブ[:拍]' を空白でつなぐ。'R:拍' は休み。MIDI 60〜96（C4〜C7）に収める
function score(name, text) {
  const notes = [];
  let beat = 0;
  for (const tok of text.trim().split(/\s+/)) {
    const [pitch, len = '1'] = tok.split(':'), b = +len;
    if (pitch !== 'R') {
      const m = /^([A-G])(#?)(\d)$/.exec(pitch);
      notes.push({ t: beat * BEAT, dur: b * BEAT, midi: 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] ? 1 : 0) });
    }
    beat += b;
  }
  return { name, notes, length: beat * BEAT };
}

export const TUNES = [
  score('Jingle Bells', `E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 E5 D5 D5 E5 D5:2 G5:2
    E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5 F5 F5 E5 E5 E5:.5 E5:.5 G5 G5 F5 D5 C5:4
    E6 E6 E6:2 E6 E6 E6:2 E6 G6 C6:1.5 D6:.5 E6:4 F6 F6 F6 F6 F6 E6 E6 E6:.5 E6:.5 G6 G6 F6 D6 C6:4 R:2`),
  score('We Wish You a Merry Christmas', `D5 G5 G5:.5 A5:.5 G5:.5 F#5:.5 E5 E5 E5 A5 A5:.5 B5:.5 A5:.5 G5:.5 F#5 D5 D5 B5 B5:.5 C6:.5 B5:.5 A5:.5 G5 E5 D5:.5 D5:.5 E5 A5 F#5 G5:2
    D6 G6 G6:.5 A6:.5 G6:.5 F#6:.5 E6 E6 E6 A6 A6:.5 B6:.5 A6:.5 G6:.5 F#6 D6 D6 B6 B6:.5 C7:.5 B6:.5 A6:.5 G6 E6 D6:.5 D6:.5 E6 A6 F#6 G6:3 R:2`),
  score('Deck the Halls', `G5:1.5 F5:.5 E5 D5 C5 D5 E5 C5 D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 C5 B4 C5:2
    D5:1.5 E5:.5 F5 D5 E5:1.5 F5:.5 G5 D5 E5:.5 F5:.5 G5 A5 B5:.5 C6:.5 D6 C6 B5 A5 G5:2
    G6:1.5 F6:.5 E6 D6 C6 D6 E6 C6 D6:.5 E6:.5 F6:.5 D6:.5 E6:1.5 D6:.5 C6 B5 C6:3 R:2`),
];

// ループ 1 周の秒（曲の長さの合計）。曲と曲の間は休みなくつなぐ
export const loopSeconds = () => TUNES.reduce((s, t) => s + t.length, 0);
const FLAT = (() => {
  let at = 0;
  return TUNES.flatMap(tune => { const list = tune.notes.map(n => ({ ...n, t: at + n.t })); at += tune.length; return list; });
})();

// 時刻 a 以上 b 未満に始まる音（ループを展開。時刻順）
export function notesIn(a, b) {
  const L = loopSeconds(), out = [];
  for (let lap = Math.floor(a / L); lap * L < b; lap++) for (const n of FLAT) { const t = lap * L + n.t; if (t >= a && t < b) out.push({ ...n, t }); }
  return out;
}

// 音色（オルゴール）：基音＋倍音（高い響きは早く消える）。すぐ立ち上がり、指数で減衰する
const PARTIALS = [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.12, 0.22]];   // [周波数の倍率, 音量の比, 減衰の長さの比]

export function createBgm({ ctx, out }) {
  const bgmGain = ctx.createGain();
  bgmGain.gain.value = 0;
  bgmGain.connect(out);
  let on = false, ducked = false, origin = 0, cursor = 0, scheduledUntil = 0, count = 0, timer = 0;

  const target = () => (on ? BGM_GAIN * (ducked ? DUCK_RATIO : 1) : 0);
  const applyGain = () => bgmGain.gain.setTargetAtTime(target(), ctx.currentTime, 0.12);

  const play = (t, n) => {
    const freq = 440 * 2 ** ((n.midi - 69) / 12), life = Math.min(2.2, Math.max(0.5, n.dur * 2.4));
    for (const [mul, vol, len] of PARTIALS) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * mul, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + life * len);
      o.connect(g); g.connect(bgmGain);
      o.start(t); o.stop(t + life * len + 0.05);
    }
  };

  // 1 回の予約：いまから LOOKAHEAD 秒先までの、まだ予約していない音
  const pump = () => {
    if (!on) return;
    const now = ctx.currentTime, until = now + LOOKAHEAD - origin;
    cursor = Math.max(cursor, now - origin);      // 長く止まった後は、過ぎた分の音を作らない（まとめて鳴るのを防ぐ）
    for (const n of notesIn(cursor, until)) { play(origin + n.t, n); count++; }
    cursor = Math.max(cursor, until);
    scheduledUntil = origin + cursor;
  };
  const loop = () => { pump(); if (on) timer = setTimeout(loop, TICK_MS); };

  const start = () => {
    if (on) return;
    on = true;
    origin = ctx.currentTime + START_DELAY; cursor = 0;     // 止めていた間の音は鳴らさず、曲の頭から
    applyGain();
    loop();
  };
  const stop = () => { on = false; clearTimeout(timer); applyGain(); };
  return {
    start, stop,
    toggle() { if (on) stop(); else start(); return on; },
    isOn: () => on,
    duck(b) { ducked = !!b; applyGain(); },
    pump,
    state: () => ({ on, ducked, scheduledUntil, count }),
  };
}
