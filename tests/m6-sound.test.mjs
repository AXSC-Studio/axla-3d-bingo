// Run: node tests/m6-sound.test.mjs
// m6 受け入れテスト（先に書く。実装前は RED）。効果音 js/sound.js（Web Audio で合成。音のファイル・外部取得なし）。DOM 非依存。偽の AudioContext で、何をいつ鳴らすかを記録して調べる。
// 契約：js/sound.js が export
//   risePlan(duration)   ドラムロールの計画：[{ t, gain, dur }]（t＝rise 開始からの秒、gain＝0〜1、dur＝バーストの長さ秒）。短いノイズのバーストが次第に速く・大きくなる。
//   landPlan()           「ポン」の計画：[{ t, freq, dur, gain }]（明るい 2 音。t は着地の瞬間からの秒）。
//   createSound({ AudioContextClass? })  → { unlock(), ctxState(), setMuted(b), toggleMute(), isMuted(), rise(duration), hold(), land(), undo(), reset(), log(), last() }
//      ctxState()：unlock 前は null、後は AudioContext の state。last()：最後に鳴らした cue の { cue, duration }（duration は rise だけ。無ければ null）。
//      AudioContextClass の既定は globalThis.AudioContext ?? webkitAudioContext。無ければ何もしない（例外を投げない）。
//      unlock()：最初のキー・クリックで呼ぶ。ここで初めて AudioContext を作り（作る前は 0 個）、suspended なら resume() を呼ぶ。
//      rise(duration)：duration 秒の間（演出の速さを掛けた実際の秒数）にドラムロールを鳴らす。hold()：静かな一拍。land()：ポン。undo()・reset()：小さな音。
//      各 cue は、鳴らしたら true、鳴らさなかったら false（未 unlock・ミュート）を返し、鳴らしたときだけ名前を log() に足す。isMuted() の既定は false（オン）。
//      音量：destination に直接つながる GainNode の値はすべて ≤ 0.25。他の GainNode の値は ≤ 1。
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
let S; try { S = await import('../js/sound.js'); } catch (e) { S = { __err: String(e.message || e).split('\n')[0] }; }
if (S.__err || typeof S.createSound !== 'function' || typeof S.risePlan !== 'function' || typeof S.landPlan !== 'function') {
  check('N0 js/sound.js が読めて createSound・risePlan・landPlan がある', false, S.__err || '足りない export'); console.log('RESULT: FAIL ' + failed); process.exit(1);
}

// ---- 偽の AudioContext：生成した全ノードを記録 ----
const makeCtx = () => {
  const ctx = { state: 'suspended', currentTime: 10, sampleRate: 44100, nodes: [], starts: [], resumes: 0, directGains: [], gainVals: [] };
  const param = (owner, def = 1) => { const p = { value: def }; for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'setValueCurveAtTime']) p[m] = (...a) => { if (owner.kind === 'gain' && m !== 'cancelScheduledValues') { const v = typeof a[0] === 'number' ? a[0] : null; if (m !== 'setValueCurveAtTime' && v !== null) ctx.gainVals.push({ node: owner, v }); } return p; }; return p; };
  const node = kind => { const n = { kind, type: '', connected: [], frequency: null, gain: null, Q: null, detune: null, playbackRate: null };
    n.frequency = param(n, 440); n.Q = param(n, 1); n.detune = param(n, 0); n.playbackRate = param(n, 1); if (kind === 'gain') n.gain = param(n, 1); if (kind === 'comp') for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = param(n, 0);
    n.connect = d => { n.connected.push(d); if (d === ctx.destination) ctx.directGains.push(n); return d; }; n.disconnect = () => {};
    n.start = (t = ctx.currentTime) => { ctx.starts.push({ kind, t, node: n }); }; n.stop = () => {}; n.addEventListener = () => {}; ctx.nodes.push(n); return n; };
  ctx.destination = { kind: 'destination' };
  for (const [fn, kind] of [['createGain', 'gain'], ['createOscillator', 'osc'], ['createBufferSource', 'src'], ['createBiquadFilter', 'filter'], ['createDynamicsCompressor', 'comp'], ['createStereoPanner', 'pan'], ['createWaveShaper', 'shaper']]) ctx[fn] = () => node(kind);
  ctx.createBuffer = (ch, len, rate) => ({ numberOfChannels: ch, length: len, sampleRate: rate, duration: len / rate, getChannelData: () => new Float32Array(len) });
  ctx.createPeriodicWave = () => ({});
  ctx.resume = () => { ctx.resumes++; ctx.state = 'running'; return Promise.resolve(); };
  ctx.close = () => Promise.resolve();
  return ctx;
};
const mk = () => { const made = []; class AC { constructor() { const c = makeCtx(); made.push(c); return c; } } return { made, s: S.createSound({ AudioContextClass: AC }) }; };

// ---- 計画（純関数）----
{
  const p = S.risePlan(2.9);
  check('P1 rise：バーストが 12 個以上、t は増える、すべて 0 ≤ t < 2.9、gain は 0〜1、dur > 0', p.length >= 12 && p.every((b, i) => b.t >= 0 && b.t < 2.9 && b.gain > 0 && b.gain <= 1 && b.dur > 0 && (i === 0 || b.t > p[i - 1].t)), p.length + ' 個');
  const iv = p.slice(1).map((b, i) => b.t - p[i].t);
  check('P2 rise：間隔が縮む（単調に減る。最初の間隔 ≥ 最後の間隔 × 2.5）', iv.every((x, i) => i === 0 || x <= iv[i - 1] + 1e-9) && iv[0] >= iv[iv.length - 1] * 2.5, iv[0].toFixed(3) + ' → ' + iv[iv.length - 1].toFixed(3));
  check('P3 rise：音量が増える（単調に増える。最後 ≥ 最初 × 2。最後は 1 以下）', p.every((b, i) => i === 0 || b.gain >= p[i - 1].gain - 1e-9) && p[p.length - 1].gain >= p[0].gain * 2, p[0].gain.toFixed(2) + ' → ' + p[p.length - 1].gain.toFixed(2));
  check('P4 rise：バーストは短い（dur ≤ 0.12 秒）で、隣と重ならない（t+dur ≤ 次の t）', p.every((b, i) => b.dur <= 0.12 && (i === p.length - 1 || b.t + b.dur <= p[i + 1].t + 1e-9)));
  const q = S.risePlan(2.9 * 0.5);
  check('P5 rise：duration に比例して縮む（1.45 秒の計画の最後の t < 1.45）', q.length >= 12 && q[q.length - 1].t < 1.45);
  const l = S.landPlan();
  check('P6 ポン：2 音、2 つ目の方が高い（明るい）、1 音目は t=0、2 音目は 0.04〜0.2 秒後、全体 ≤ 0.6 秒、周波数 300〜3000Hz', l.length === 2 && l[1].freq > l[0].freq && l[0].t === 0 && l[1].t >= 0.04 && l[1].t <= 0.2 && l.every(n => n.freq >= 300 && n.freq <= 3000 && n.gain > 0 && n.gain <= 1 && n.t + n.dur <= 0.6), JSON.stringify(l));
}

// ---- ミュート・unlock・自動再生の制限 ----
{
  const { made, s } = mk();
  check('U1 既定はオン（isMuted() === false）', s.isMuted() === false);
  check('U2 unlock の前は AudioContext を作らない（0 個）。cue は false を返し、log は空', made.length === 0 && s.rise(2.9) === false && s.land() === false && s.log().length === 0 && made.length === 0);
  s.unlock();
  check('U3 unlock で AudioContext を 1 個作り、resume() を呼ぶ（suspended から running へ）', made.length === 1 && made[0].resumes === 1 && made[0].state === 'running');
  check('U3b ctxState()：unlock の前は null、後は AudioContext の state（running）。last() は鳴らす前は null', S.createSound({ AudioContextClass: class { constructor() { return makeCtx(); } } }).ctxState() === null && s.ctxState() === 'running' && s.last() === null);
  s.unlock(); s.unlock();
  check('U4 unlock を繰り返しても AudioContext は 1 個のまま（作り直さない）', made.length === 1);
  const before = made[0].nodes.length;
  check('U5 オンなら rise・hold・land・undo・reset がすべて true、log に順に残る', s.rise(2.9) === true && s.hold() === true && s.land() === true && s.undo() === true && s.reset() === true && s.log().join() === 'rise,hold,land,undo,reset', s.log().join());
  check('U6 鳴らすと、音のノード（OscillatorNode か BufferSource）が作られ start される', made[0].nodes.length > before && made[0].starts.length > 0);
  { const l = s.last(); check('U6b last() は最後に鳴らした cue（reset）。rise の duration が残る', l && l.cue === 'reset' && (s.rise(1.45), s.last().cue === 'rise' && s.last().duration === 1.45)); }
  s.setMuted(true);
  const n1 = made[0].nodes.length, s1 = made[0].starts.length;
  check('U7 ミュート中は isMuted() が true、cue は false を返し、log にもノードにも何も足さない', s.isMuted() === true && s.rise(2.9) === false && s.hold() === false && s.land() === false && s.undo() === false && s.reset() === false && made[0].nodes.length === n1 && made[0].starts.length === s1 && s.log().length === 6);
  check('U8 toggleMute() は切り替えて新しい状態（true=ミュート）を返す。もう一度でオン', s.toggleMute() === false && s.isMuted() === false && s.toggleMute() === true && s.toggleMute() === false);
  const { s: s2, made: m2 } = mk(); s2.unlock(); s2.setMuted(true); s2.setMuted(false);
  check('U9 ミュートしても AudioContext は保つ（作り直さない）。解除後すぐ鳴る', m2.length === 1 && s2.land() === true);
}
// AudioContext が無い環境（古いブラウザ・テスト）でも落ちない
{
  let ok = true, r;
  try { const s = S.createSound({ AudioContextClass: null }); s.unlock(); r = [s.rise(2.9), s.hold(), s.land(), s.undo(), s.reset()]; s.setMuted(true); s.toggleMute(); } catch (e) { ok = false; }
  check('U10 AudioContext が無くても例外を投げず、cue は false', ok && r.every(x => x === false));
}

// ---- 音の中身：スケジュールと音量 ----
{
  const { made, s } = mk(); s.unlock(); const c = made[0], t0 = c.currentTime;
  c.starts.length = 0; s.rise(2.9);
  const st = c.starts.map(x => x.t).sort((a, b) => a - b);
  const plan = S.risePlan(2.9);
  check('W1 rise：ノイズ／音の start が計画の数以上あり、すべて今（currentTime）以降〜2.9 秒以内に予約', st.length >= plan.length && st.every(t => t >= t0 - 1e-9 && t <= t0 + 2.9 + 1e-9), st.length + ' 個 / 計画 ' + plan.length);
  check('W2 rise：start は一度に予約し終える（タイマーで毎フレーム足さない）。ノードは rise 1 回で 400 個未満', c.nodes.length < 400, c.nodes.length + ' 個');
  const early = st.filter(t => t < t0 + 1.45).length, late = st.filter(t => t >= t0 + 1.45).length;
  check('W3 rise：後半の方がバーストが多い（速くなっている）', late > early, `前半 ${early} / 後半 ${late}`);
  c.starts.length = 0; s.land();
  const ls = c.starts.map(x => x.t).sort((a, b) => a - b);
  check('W4 ポン：2 音以上、最初の start は今、全部 0.6 秒以内', ls.length >= 2 && Math.abs(ls[0] - t0) < 0.02 && ls.every(t => t <= t0 + 0.6), ls.map(t => (t - t0).toFixed(3)).join(' '));
  c.starts.length = 0; s.hold();
  check('W5 hold：静かな一拍（start は 0〜2 個）', c.starts.length <= 2);
  check('W6 音量（m7a で変更）：destination に直接つなぐのはコンプレッサー 1 個だけ。その手前の GainNode（master）の値は 0.8〜1.0（くわしくは m7a-sound）', c.nodes.filter(n => n.connected.includes(c.destination)).length === 1 && c.nodes.filter(n => n.connected.includes(c.destination))[0].kind === 'comp' && c.nodes.filter(n => n.kind === 'gain' && n.connected.some(d => d.kind === 'comp')).every(n => c.gainVals.filter(g => g.node === n).every(g => g.v >= 0.8 && g.v <= 1 + 1e-9)));
  check('W7 音量：すべての GainNode の値 ≤ 1（0 以上）', c.gainVals.length > 0 && c.gainVals.every(g => g.v <= 1 + 1e-9 && g.v >= 0), c.gainVals.length + ' 件');
  check('W8 oscillator と直接 destination につなぐ音がない（GainNode とコンプレッサー経由）', !c.nodes.some(n => n.kind !== 'comp' && n.connected.includes(c.destination)));
  const t = process.hrtime.bigint(); for (let i = 0; i < 20; i++) { s.rise(2.9); s.land(); } const ms = Number(process.hrtime.bigint() - t) / 1e6 / 20;
  check('W9 rise + land の予約にかかる CPU 時間 ≤ 3ms（偽 ctx 上。描画を止めない）', ms <= 3, ms.toFixed(2) + 'ms');
}

console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
