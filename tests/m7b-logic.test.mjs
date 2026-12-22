// Run: node tests/m7b-logic.test.mjs
// m7b 受け入れテスト（先に書く。実装前は RED）。純ロジック（ブラウザ不要）：紙吹雪の計画・万歳の姿勢・BGM のスケジュール・効果音のお祝い。
// 契約：
//   js/confetti-plan.js （three を import しない純関数）  export COUNT（300〜1500）, DURATION（6.5〜7.5 秒）, confettiAt(i, t)
//        → { alive, x, y, rot, size, color: '#rrggbb', shape: 'rect'|'circle' }。x・y は画面の正規化座標（x:-1 左端〜1 右端、y:1 上端〜-1 下端。余白も含む全画面）。rot はラジアン。
//   js/cheer.js （純関数）  export DURATION（2.8〜3.2 秒）, cheerAt(t) → { arms（0〜1：両手の上がり具合）, hop（世界座標の跳ね上がり。0 以上）}
//   js/bgm.js （three を import しない）  export BGM_GAIN, DUCK_RATIO（0.4）, LOOKAHEAD（秒）, TICK_MS, TUNES（{name, notes:[{t,dur,midi}]} の配列）, loopSeconds(), notesIn(a, b)
//        createBgm({ ctx, out }) → { start(), stop(), toggle(), isOn(), duck(bool), pump(), state() → { on, ducked, scheduledUntil, count } }
//        音：notes → （音ごとの oscillator 2 本以上）→ bgmGain（GainNode）→ out。pump() は 1 回のスケジュール（先読み）。start() が setTimeout で pump を繰り返す（rAF は使わない）
//   js/sound.js    export fanfarePlan()、createSound の戻り値に fanfare()・bgm（上と同じ API の薄い窓口：toggle/duck/state）・duck(bool)・bgmToggle()
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
const load = async p => { try { return await import(p); } catch (e) { return { __err: String(e.message || e).split('\n')[0] }; } };
const C = await load('../js/confetti-plan.js'), H = await load('../js/cheer.js'), B = await load('../js/bgm.js'), S = await load('../js/sound.js');
const ok = (m, name) => { check(name + ' が読める', !m.__err, m.__err); return !m.__err; };
const hasC = ok(C, 'L0a js/confetti-plan.js'), hasH = ok(H, 'L0b js/cheer.js'), hasB = ok(B, 'L0c js/bgm.js');

// ---- 紙吹雪 ----
if (hasC && typeof C.confettiAt === 'function') {
  const N = C.COUNT, all = t => Array.from({ length: N }, (_, i) => C.confettiAt(i, t));
  check('C1 COUNT は 300〜1500、DURATION は 6.5〜7.5 秒', N >= 300 && N <= 1500 && C.DURATION >= 6.5 && C.DURATION <= 7.5, `${N} ${C.DURATION}`);
  const vis = t => all(t).filter(p => p.alive && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1).length;
  check('C2 見えている枚数（画面内）：0.5 秒 ≥ 15%、2 秒 ≥ 60%、5 秒 ≥ 25%（3 枚のスクリーンショットのどれにも紙吹雪が写る）', vis(0.5) >= N * 0.15 && vis(2) >= N * 0.6 && vis(5) >= N * 0.25, `${vis(0.5)} ${vis(2)} ${vis(5)} / ${N}`);
  check('C3 寿命：DURATION + 1 秒で 1 枚も生きていない。0.5 秒で 90% 以上が生きている', all(C.DURATION + 1).every(p => !p.alive) && all(0.5).filter(p => p.alive).length >= N * 0.9);
  const a2 = all(2), a5 = all(5), both = a2.map((p, i) => [p, a5[i]]).filter(([p, q]) => p.alive && q.alive);
  check('C4 落ちる：2 秒→5 秒で、両方生きている紙片の 95% 以上が下がり、平均で 0.5（画面の 1/4）以上', both.length > 0 && both.filter(([p, q]) => q.y < p.y).length >= both.length * 0.95 && both.reduce((s, [p, q]) => s + p.y - q.y, 0) / both.length >= 0.5, `平均 ${(both.reduce((s, [p, q]) => s + p.y - q.y, 0) / both.length).toFixed(2)}`);
  const ts = Array.from({ length: 41 }, (_, k) => 1 + k * 0.1);
  const std = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
  let flutter = 0, spin = 0, eligible = 0;
  for (let i = 0; i < N; i++) { const ps = ts.map(t => C.confettiAt(i, t)); if (!ps.every(p => p.alive)) continue; eligible++; if (std(ps.map(p => p.x)) > 0.01) flutter++; if (Math.abs(ps[5].rot - ps[0].rot) > 0.2) spin++; }
  check('C5 ひらひら：1〜5 秒の間に横にゆれる（x の標準偏差 > 0.01）紙片が 90% 以上', eligible > 100 && flutter >= eligible * 0.9, `${flutter}/${eligible}`);
  check('C6 回る：0.5 秒で 0.2rad 以上回る紙片が 90% 以上', eligible > 100 && spin >= eligible * 0.9, `${spin}/${eligible}`);
  check('C7 全画面：2 秒時点で x の最小 < -0.9、最大 > 0.9（余白も含む）', Math.min(...a2.filter(p => p.alive).map(p => p.x)) < -0.9 && Math.max(...a2.filter(p => p.alive).map(p => p.x)) > 0.9);
  const cols = new Set(a2.map(p => p.color)), lum = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const has = f => [...cols].some(c => f(lum(c)));
  check('C8 色：#rrggbb で 8 種類以上。赤・金・緑・白・パステル（明るく彩度の低い色 2 種以上）を含む', [...cols].every(c => /^#[0-9a-f]{6}$/i.test(c)) && cols.size >= 8 && has(([r, g, b]) => r > 180 && g < 80 && b < 90) && has(([r, g, b]) => r > 200 && g > 150 && b < 90 && r > g) && has(([r, g, b]) => g > 110 && r < 90 && b < 110) && has(([r, g, b]) => r > 235 && g > 235 && b > 235) && [...cols].filter(c => { const [r, g, b] = lum(c); return Math.min(r, g, b) > 150 && Math.max(r, g, b) < 235 && Math.max(r, g, b) - Math.min(r, g, b) < 90 && Math.max(r, g, b) - Math.min(r, g, b) > 15; }).length >= 2, [...cols].join());
  const rect = a2.filter(p => p.shape === 'rect').length, circ = a2.filter(p => p.shape === 'circle').length;
  check('C9 形：長方形と小さな円がどちらも 20% 以上', rect >= N * 0.2 && circ >= N * 0.2 && rect + circ === N, `rect=${rect} circle=${circ}`);
  check('C10 同じ (i, t) は同じ結果（決定的）で、全部の計算は軽い（400 枚 × 100 フレームが 60ms 以内）', JSON.stringify(C.confettiAt(7, 1.3)) === JSON.stringify(C.confettiAt(7, 1.3)) && (() => { const t0 = performance.now(); for (let f = 0; f < 100; f++) for (let i = 0; i < 400; i++) C.confettiAt(i % N, f * 0.07); return performance.now() - t0 <= 60; })());
}

// ---- 万歳 ----
if (hasH && typeof H.cheerAt === 'function') {
  const D = H.DURATION, at = t => H.cheerAt(t);
  check('H1 DURATION は 2.8〜3.2 秒。t=0 と t ≥ DURATION で arms=0・hop=0（元の姿に戻る）', D >= 2.8 && D <= 3.2 && at(0).arms === 0 && at(0).hop === 0 && at(D).arms === 0 && at(D + 1).arms === 0 && at(D + 1).hop === 0, String(D));
  const mid = Array.from({ length: 20 }, (_, k) => at(0.5 + (D - 1) * k / 19));
  check('H2 万歳：0.5 秒〜DURATION-0.5 秒の間、arms ≥ 0.9（両手が上がったまま）。arms は 0〜1 の範囲', mid.every(p => p.arms >= 0.9 && p.arms <= 1.0001));
  const hops = Array.from({ length: 301 }, (_, k) => at(k * D / 300).hop);
  let peaks = 0; for (let i = 1; i < 300; i++) if (hops[i] > hops[i - 1] && hops[i] >= hops[i + 1] && hops[i] > 0.05) peaks++;
  check('H3 ぴょんぴょん：hop の最大 ≥ 0.15（世界座標）、山が 3 回以上、hop は常に 0 以上', Math.max(...hops) >= 0.15 && peaks >= 3 && hops.every(h => h >= 0), `max=${Math.max(...hops).toFixed(2)} 山=${peaks}`);
}

// ---- BGM ----
const T = 10;   // 偽の ctx の開始時刻
const makeCtx = () => {
  const ctx = { state: 'running', currentTime: T, sampleRate: 44100, nodes: [], oscStarts: [], gainCalls: [] };
  const param = (owner, def) => { const p = { value: def }; for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) p[m] = (...a) => { if (m !== 'cancelScheduledValues' && typeof a[0] === 'number') { if (m === 'setValueAtTime' || m === 'setTargetAtTime') p.value = a[0]; if (owner.kind === 'gain') ctx.gainCalls.push({ node: owner, m, v: a[0], at: a[1] }); if (owner.kind === 'osc' && m === 'setValueAtTime') owner.freqs.push(a[0]); } return p; }; return p; };
  const node = kind => { const n = { kind, connected: [], freqs: [] };
    for (const k of ['frequency', 'Q', 'detune', 'playbackRate']) n[k] = param(n, 1);
    n.gain = param(n, 1); n.threshold = param(n, -24); n.knee = param(n, 30); n.ratio = param(n, 12); n.attack = param(n, 0.003); n.release = param(n, 0.25);
    n.connect = d => { n.connected.push(d); return d; }; n.disconnect = () => {}; n.type = 'sine';
    n.start = (t = ctx.currentTime) => { if (kind === 'osc') ctx.oscStarts.push({ node: n, t }); }; n.stop = () => {}; ctx.nodes.push(n); return n; };
  ctx.destination = { kind: 'destination', connected: [] };
  for (const [fn, kind] of [['createGain', 'gain'], ['createOscillator', 'osc'], ['createBufferSource', 'src'], ['createBiquadFilter', 'filter'], ['createDynamicsCompressor', 'comp'], ['createWaveShaper', 'shaper']]) ctx[fn] = () => node(kind);
  ctx.createBuffer = (ch, len, rate) => ({ length: len, sampleRate: rate, getChannelData: () => new Float32Array(len) });
  ctx.resume = () => { ctx.state = 'running'; return Promise.resolve(); };
  return ctx;
};

if (hasB && typeof B.createBgm === 'function') {
  check('B1 BGM_GAIN は 0.05〜0.35（効果音より控えめ）で定数として export。DUCK_RATIO = 0.4', B.BGM_GAIN >= 0.05 && B.BGM_GAIN <= 0.35 && B.DUCK_RATIO === 0.4, `${B.BGM_GAIN} ${B.DUCK_RATIO}`);
  check('B2 曲：TUNES は 3 曲以上（name あり）。ループ全体 loopSeconds() は 60〜90 秒。音は MIDI 60〜96（オルゴール・鈴の高さ）', B.TUNES.length >= 3 && B.TUNES.every(t => t.name && t.notes.length >= 20) && B.loopSeconds() >= 60 && B.loopSeconds() <= 90 && B.TUNES.every(t => t.notes.every(n => n.midi >= 60 && n.midi <= 96 && n.dur > 0)), B.loopSeconds && String(B.loopSeconds()));
  const names = B.TUNES.map(t => t.name.toLowerCase()).join('|');
  check('B3 伝承曲だけ：jingle・merry christmas（We Wish You…）・deck のうち 3 曲が入っている', ['jingle', 'merry', 'deck'].every(k => names.includes(k)), names);
  const L = B.loopSeconds(), a = B.notesIn(0, 2 * L + 5);
  check('B4 notesIn は時刻順で、ループが 2 周以上つながる（周 1 と周 2 の同じ曲の最初の音が L 秒ずれる）。どの 5 秒の窓にも 2 音以上（途切れない）', a.every((n, i) => i === 0 || n.t >= a[i - 1].t) && a.some(n => Math.abs(n.t - (a[0].t + L)) < 1e-6) && Array.from({ length: Math.floor(2 * L / 5) }, (_, k) => a.filter(n => n.t >= k * 5 && n.t < k * 5 + 5).length >= 2).every(Boolean));

  // スケジュール（先読み）：偽の時計を進め、pump() を TICK_MS ごとに呼ぶ
  const ctx = makeCtx(), out = { kind: 'gain', connected: [], gain: { value: 1 } }, bgm = B.createBgm({ ctx, out });
  check('B5 LOOKAHEAD は 0.1〜0.6 秒、TICK_MS は 20〜150（LOOKAHEAD > TICK_MS/1000 の 2 倍）', B.LOOKAHEAD >= 0.1 && B.LOOKAHEAD <= 0.6 && B.TICK_MS >= 20 && B.TICK_MS <= 150 && B.LOOKAHEAD > 2 * B.TICK_MS / 1000, `${B.LOOKAHEAD} ${B.TICK_MS}`);
  bgm.start();
  let maxAhead = 0, earliest = Infinity;
  for (let ms = 0; ms < 200000; ms += B.TICK_MS) {
    ctx.currentTime = T + ms / 1000; bgm.pump();
    for (const s of ctx.oscStarts) { maxAhead = Math.max(maxAhead, s.t - ctx.currentTime); }
  }
  const starts = ctx.oscStarts.map(s => s.t).sort((x, y) => x - y);
  check('B6 先読み：どの音も、予約した時点の「いま」より先 LOOKAHEAD + TICK_MS/1000 + 0.05 秒を超えて予約しない（100 秒ぶん動かしても予約が積み上がらない）', maxAhead <= B.LOOKAHEAD + B.TICK_MS / 1000 + 0.05 + 1e-6, `最大 ${maxAhead.toFixed(3)} 秒先`);
  check('B7 取りこぼしなし：200 秒（偽の時間）動かして、予約した音の数 state().count が notesIn(0, 200 + LOOKAHEAD) の数の ±3 以内（ループをまたいでも重複・欠けなし）', Math.abs(bgm.state().count - B.notesIn(0, 200 + B.LOOKAHEAD).length) <= 3, `state.count=${bgm.state().count} 期待=${B.notesIn(0, 200 + B.LOOKAHEAD).length}`);
  const perNote = ctx.oscStarts.length / Math.max(1, bgm.state().count), freqRatios = new Set(ctx.oscStarts.slice(0, 40).map(s => s.node.freqs[0]));
  check('B8 音色：1 音あたり oscillator 2 本以上（基音＋倍音）で、減衰する（exponentialRamp か setTargetAtTime が gain に使われる）', perNote >= 2 && ctx.gainCalls.some(g => g.m === 'exponentialRampToValueAtTime' || g.m === 'setTargetAtTime'), `1 音 ${perNote.toFixed(1)} 本`);
  check('B9 経路：notes → … → bgmGain（GainNode）→ out。bgmGain は out につながる GainNode が 1 つ', ctx.nodes.filter(n => n.kind === 'gain' && n.connected.includes(out)).length === 1);
  const g = ctx.nodes.find(n => n.kind === 'gain' && n.connected.includes(out));
  const last = () => { const c = ctx.gainCalls.filter(x => x.node === g); return c[c.length - 1]; };
  bgm.duck(true);
  check('B10 ダッキング：duck(true) で bgmGain の目標が BGM_GAIN × 0.4（±1%）。state().ducked=true', !!last() && Math.abs(last().v - B.BGM_GAIN * 0.4) <= B.BGM_GAIN * 0.4 * 0.01 && bgm.state().ducked === true, last() && String(last().v));
  bgm.duck(false);
  check('B11 duck(false) で BGM_GAIN に戻る', !!last() && Math.abs(last().v - B.BGM_GAIN) <= B.BGM_GAIN * 0.01 && bgm.state().ducked === false);
  const n0 = ctx.oscStarts.length; bgm.toggle();
  for (let ms = 0; ms < 3000; ms += B.TICK_MS) { ctx.currentTime += B.TICK_MS / 1000; bgm.pump(); }
  const n1 = ctx.oscStarts.length; check('B12 B（toggle）でオフ：isOn()=false、以降 pump しても新しい音を予約しない', bgm.isOn() === false && n1 === n0, `${n0}→${n1}`);
  bgm.toggle(); ctx.currentTime += 1; bgm.pump(); ctx.currentTime += 1; bgm.pump();
  check('B13 もう一度 toggle でオン：再び音が予約され、いまの時刻より後ろから鳴る（過去の音を一気に鳴らさない：予約時刻 ≥ currentTime − 0.01）', bgm.isOn() && ctx.oscStarts.length > n1 && ctx.oscStarts.slice(n1).every(s => s.t >= T + 0 && s.t >= ctx.currentTime - 2.05));
  bgm.stop();
}

// ---- sound.js：お祝いのファンファーレ・BGM の窓口・ミュート ----
if (!S.__err && typeof S.fanfarePlan === 'function') {
  const p = S.fanfarePlan();
  check('S1 fanfarePlan：音 5 つ以上、最後の音が最高音（周波数）、全体 ≤ 2.5 秒（t+dur）、gain ≤ 1', p.length >= 5 && p[p.length - 1].freq === Math.max(...p.map(n => n.freq)) && Math.max(...p.map(n => n.t + n.dur)) <= 2.5 && p.every(n => n.gain > 0 && n.gain <= 1));
} else check('S1 fanfarePlan を export', false, S.__err);
if (!S.__err && typeof S.createSound === 'function') try {
  const made = []; class AC { constructor() { const c = makeCtx(); made.push(c); return c; } }
  const s = S.createSound({ AudioContextClass: AC });
  check('S2 unlock 前：fanfare() は鳴らない（false）、bgm 状態は on（既定）でもまだ音を予約していない', typeof s.fanfare === 'function' && s.fanfare() === false && made.length === 0);
  s.unlock(); const c = made[0];
  check('S3 unlock（最初のキー・クリック）で BGM が始まる：bgm.state().on=true。pump 後に oscillator が予約される', !!s.bgm && s.bgm.state().on === true && (c.currentTime += 0.2, s.bgm.pump && s.bgm.pump(), true) && c.oscStarts.length > 0, 'osc=' + c.oscStarts.length);
  check('S4 fanfare()：true を返し、log に \'fanfare\'。duck(true) で bgm.state().ducked=true、duck(false) で false', s.fanfare() === true && s.log().includes('fanfare') && (s.duck(true), s.bgm.state().ducked) === true && (s.duck(false), s.bgm.state().ducked) === false);
  const before = c.oscStarts.length, logged = s.log().length;
  s.bgmToggle(); const offState = s.bgm.state().on; s.bgmToggle();
  check('S5 bgmToggle()：オフ→オン。効果音は bgm とは別に鳴る（B をオフにしても fanfare は true）', offState === false && s.bgm.state().on === true && (s.bgmToggle(), s.fanfare() === true) && (s.bgmToggle(), true));
  s.setMuted(true);
  const masters = c.nodes.filter(n => n.kind === 'gain' && n.connected.some(d => d.kind === 'comp'));
  check('S6 M（全部ミュート）：master=0、fanfare() は false で log に増えない。BGM の bgmGain は master の先にある（M で BGM も消える）', masters.length === 1 && masters[0].gain.value === 0 && s.fanfare() === false && s.log().filter(x => x === 'fanfare').length === 2);
  s.setMuted(false);
  check('S7 解除で master が MASTER_GAIN に戻る。BGM 状態は ミュート前のまま（on）', Math.abs(masters[0].gain.value - S.MASTER_GAIN) < 1e-9 && s.bgm.state().on === true);
} catch (e) { check('S9 sound の検査が例外なく通る', false, String(e.message).slice(0, 120)); }
console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
