// Run: node tests/m7a-sound.test.mjs
// m7a 受け入れテスト（先に書く。実装前は RED）。効果音を大きく：マスターを 0.8〜1.0 に上げ、出力の手前にコンプレッサー（リミッター）を入れる。cue 同士の相対比は変えない。
// 契約：js/sound.js が export const MASTER_GAIN（0.8〜1.0。ファイルの先頭、最初の関数より前）。経路は 各音 → master(GainNode, 値=MASTER_GAIN) → DynamicsCompressor → destination。
//       destination に直接つながる GainNode があれば値 ≤ 1。ミュートで master は 0、解除で MASTER_GAIN に戻る。
let failed = 0;
const check = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!ok) failed++; };
let S; try { S = await import('../js/sound.js'); } catch (e) { S = { __err: String(e.message || e).split('\n')[0] }; }
if (S.__err || typeof S.createSound !== 'function') { check('N0 js/sound.js が読める', false, S.__err); console.log('RESULT: FAIL ' + failed); process.exit(1); }

const makeCtx = () => {
  const ctx = { state: 'suspended', currentTime: 10, sampleRate: 44100, nodes: [], gainVals: [] };
  const param = (owner, def) => { const p = { value: def }; for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) p[m] = (...a) => { if (typeof a[0] === 'number' && m !== 'cancelScheduledValues') { if (m === 'setValueAtTime') p.value = a[0]; if (owner.kind === 'gain') ctx.gainVals.push({ node: owner, v: a[0] }); } return p; }; return p; };
  const node = kind => { const n = { kind, connected: [] };
    for (const k of ['frequency', 'Q', 'detune', 'playbackRate']) n[k] = param(n, 1);
    n.gain = param(n, 1); n.threshold = param(n, -24); n.knee = param(n, 30); n.ratio = param(n, 12); n.attack = param(n, 0.003); n.release = param(n, 0.25);
    n.connect = d => { n.connected.push(d); return d; }; n.disconnect = () => {}; n.start = () => {}; n.stop = () => {}; ctx.nodes.push(n); return n; };
  ctx.destination = { kind: 'destination' };
  for (const [fn, kind] of [['createGain', 'gain'], ['createOscillator', 'osc'], ['createBufferSource', 'src'], ['createBiquadFilter', 'filter'], ['createDynamicsCompressor', 'comp'], ['createWaveShaper', 'shaper']]) ctx[fn] = () => node(kind);
  ctx.createBuffer = (ch, len, rate) => ({ length: len, sampleRate: rate, getChannelData: () => new Float32Array(len) });
  ctx.resume = () => { ctx.state = 'running'; return Promise.resolve(); };
  return ctx;
};
const mk = () => { const made = []; class AC { constructor() { const c = makeCtx(); made.push(c); return c; } } const s = S.createSound({ AudioContextClass: AC }); s.unlock(); return { c: made[0], s }; };

// S1 定数
check('S1a MASTER_GAIN を export し、0.8〜1.0', typeof S.MASTER_GAIN === 'number' && S.MASTER_GAIN >= 0.8 && S.MASTER_GAIN <= 1.0, String(S.MASTER_GAIN));
{
  const src = (await import('node:fs')).readFileSync(new URL('../js/sound.js', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
  const iConst = code.search(/\bMASTER_GAIN\b/), iFn = code.search(/\bfunction\b|=>/);
  check('S1b 音量の定数（MASTER_GAIN）はファイルの先頭、最初の関数・アロー関数より前にある', iConst >= 0 && iConst < iFn, `const@${iConst} fn@${iFn}`);
  check('S1c 古い 0.25 のマスター値が残っていない（0.25 という数が、master に使われていない）', !/master[^;\n]*0\.25|0\.25[^;\n]*master/.test(code));
}

// S2 経路：master(gain) → compressor → destination
{
  const { c } = mk();
  const comps = c.nodes.filter(n => n.kind === 'comp');
  check('S2a unlock 後に DynamicsCompressor が 1 個ある', comps.length === 1, comps.length + ' 個');
  const comp = comps[0];
  check('S2b compressor は destination に直接つながる', !!comp && comp.connected.includes(c.destination));
  const masters = c.nodes.filter(n => n.kind === 'gain' && comp && n.connected.includes(comp));
  check('S2c compressor の入力に GainNode（master）が 1 個、値は MASTER_GAIN', masters.length === 1 && Math.abs(masters[0].gain.value - S.MASTER_GAIN) < 1e-9, masters.length + ' 個 value=' + (masters[0] && masters[0].gain.value));
  check('S2d リミッター的な設定：threshold ≤ -6 dB、ratio ≥ 8、attack ≤ 0.01 秒', !!comp && comp.threshold.value <= -6 && comp.ratio.value >= 8 && comp.attack.value <= 0.01, comp && `th=${comp.threshold.value} ra=${comp.ratio.value} at=${comp.attack.value}`);
  check('S2e destination に直接つながる GainNode の値はすべて ≤ 1', c.nodes.filter(n => n.kind === 'gain' && n.connected.includes(c.destination)).every(n => n.gain.value <= 1 + 1e-9));
  // S3 ミュート
  const m = masters[0];
}
{
  const { c, s } = mk();
  const comp = c.nodes.find(n => n.kind === 'comp'), m = comp && c.nodes.find(n => n.kind === 'gain' && n.connected.includes(comp));
  s.setMuted(true); const muted = m && m.gain.value;
  s.setMuted(false); const back = m && m.gain.value;
  check('S3 ミュートで master=0、解除で MASTER_GAIN に戻る', !!m && muted === 0 && Math.abs(back - S.MASTER_GAIN) < 1e-9, `muted=${muted} back=${back}`);
}

// S4 cue の相対比（land を 1 として）を変えない。基準：rise 1.25、hold 0.25、undo 0.375、reset 0.375（旧実装の各音の最大ゲイン 1.0 / 0.2 / 0.3 / 0.3 を land 0.8 で割った値）。許容 ±5%
{
  const peaks = {};
  for (const cue of ['rise', 'hold', 'land', 'undo', 'reset']) {
    const { c, s } = mk(); const before = c.gainVals.length;
    cue === 'rise' ? s.rise(2.9) : s[cue]();
    const voice = c.gainVals.slice(before).filter(g => !c.nodes.some(n => n.kind === 'gain' && g.node === n && n.connected.some(d => d.kind === 'comp' || d === c.destination)));
    peaks[cue] = Math.max(...voice.map(g => g.v), 0);
  }
  const base = { rise: 1.25, hold: 0.25, undo: 0.375, reset: 0.375 };
  const r = k => peaks[k] / peaks.land;
  check('S4 cue の相対比が旧実装のまま（rise 1.25・hold 0.25・undo 0.375・reset 0.375、±5%）', peaks.land > 0 && Object.entries(base).every(([k, v]) => Math.abs(r(k) / v - 1) <= 0.05), Object.keys(base).map(k => k + '=' + r(k).toFixed(3)).join(' '));
  check('S4b 各音のゲインは ≤ 1（割れの元を作らない）', Object.values(peaks).every(v => v <= 1 + 1e-9), JSON.stringify(peaks));
}
console.log('RESULT: ' + (failed ? 'FAIL ' + failed : 'PASS'));
process.exit(failed ? 1 : 0);
