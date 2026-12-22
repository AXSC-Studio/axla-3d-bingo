// そりの下から流れる魔法の光（金の帯・きらめく粒・星）、拭き取りの境目の光、最後のきらめき。1280×720 の 2D キャンバス。
// 絵は時刻 t だけで決まる（同じ t なら同じ絵）。
import { rng, mkCanvas } from './lib.js';
import { sledAt, wipeAt, VIEW_W, SIZE, CROSS, FLASH_AT, DURATION } from './flight.js';

const W = 1280, H = 720, U = W / VIEW_W, TAU = Math.PI * 2;
const RATE = 0.0035, LIFE = 1.5;                       // 粒が生まれる間隔と寿命（秒）
const COLORS = ['#ffd45e', '#ffe9a3', '#ffb82e', '#ffffff'];
const clamp = v => Math.min(1, Math.max(0, v));

// そりの滑り板のあたりの画面の点。k は後ろ(-1)〜前(1)
const under = (t, k = 0) => {
  const s = sledAt(t);
  return [W / 2 + (s.x + (k * 1.5 - 0.3) * SIZE) * U, H / 2 - (s.y - 1.45 * SIZE) * U];
};

const SEEDS = (() => {
  const R = rng(1225);
  return Array.from({ length: Math.ceil(CROSS / RATE) }, () => ({ k: R() * 2 - 1, vx: R(), vy: R(), size: R(), star: R() < 0.16, color: COLORS[Math.floor(R() * 4)], phase: R() * TAU }));
})();
const BURST = (() => { const R = rng(31); return Array.from({ length: 150 }, () => ({ a: R() * TAU, v: 0.25 + R() * 0.75, size: R(), x: R(), y: R(), color: COLORS[Math.floor(R() * 4)] })); })();

// 光の丸（1 回だけ描いて使い回す）
function sprite() {
  const cv = mkCanvas(64, 64), c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,214,90,.85)'); g.addColorStop(1, 'rgba(255,170,30,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return cv;
}

function star(c, x, y, r, color, rot) {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + i * Math.PI / 4, q = i % 2 ? r * 0.22 : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fillStyle = color; c.fill();
  c.lineWidth = Math.max(1, r * 0.1); c.strokeStyle = 'rgba(214,140,10,.9)'; c.stroke();
}

export function buildMagic(hud) {
  const canvas = mkCanvas(W, H);
  canvas.id = 'magic'; canvas.hidden = true;
  hud.appendChild(canvas);
  const c = canvas.getContext('2d'), glowDot = sprite();
  const dot = (x, y, r, a) => { c.globalAlpha = a; c.drawImage(glowDot, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };

  // 金の帯：そりが通った道に沿う 3 本。古い所ほど細く・薄く・下へ
  function ribbons(t) {
    c.lineCap = 'round';
    for (const [off, width, color] of [[10, 110, '255,184,40'], [44, 52, '255,226,130'], [-22, 30, '255,255,240']]) {
      for (let i = 0; i < 40; i++) {
        const age = i * 0.03, t0 = t - age, t1 = t0 - 0.03;
        if (t1 < 0 || t0 > CROSS) continue;
        const u = age / 1.2, wave = k => off * (0.4 + k) + 26 * k * Math.sin(k * 9 - t * 7 + off), fall = k => 55 * k * k;
        const [x0, y0] = under(t0), [x1, y1] = under(t1);
        c.strokeStyle = `rgba(${color},${0.85 * (1 - u) ** 1.3})`;
        c.lineWidth = width * (1 - u * 0.7);
        c.beginPath();
        c.moveTo(x0, y0 + wave(u) + fall(u)); c.lineTo(x1, y1 + wave(u + 0.025) + fall(u + 0.025));
        c.stroke();
      }
    }
  }

  function particles(t) {
    const first = Math.max(0, Math.floor((t - LIFE) / RATE)), last = Math.min(SEEDS.length - 1, Math.floor(t / RATE));
    for (let i = first; i <= last; i++) {
      const s = SEEDS[i], born = i * RATE, age = t - born, u = age / LIFE;
      if (u >= 1) continue;
      const [x, y] = under(born, s.k);
      const px = x - age * (40 + 150 * s.vx), py = y + age * (-70 + 230 * s.vy) + age * age * 60;
      const tw = 0.65 + 0.35 * Math.sin(s.phase + t * 14), a = (1 - u) * tw;
      if (s.star) star(c, px, py, (10 + 26 * s.size) * (1 - u * 0.5) * tw, s.color, s.phase + age * 2);
      else dot(px, py, 7 + 17 * s.size * (1 - u * 0.4), a);
    }
  }

  // 拭き取りの境目：縦の光のカーテン
  function edge(t) {
    const x = wipeAt(t) * W;
    if (x < -80 || x > W + 80) return;
    const g = c.createLinearGradient(x - 70, 0, x + 70, 0);
    g.addColorStop(0, 'rgba(255,190,50,0)'); g.addColorStop(0.45, 'rgba(255,205,80,.55)'); g.addColorStop(0.5, 'rgba(255,255,240,.95)');
    g.addColorStop(0.55, 'rgba(255,205,80,.55)'); g.addColorStop(1, 'rgba(255,190,50,0)');
    c.fillStyle = g; c.fillRect(x - 70, 0, 140, H);
    for (let i = 0; i < 34; i++) {
      const s = BURST[i], tw = Math.abs(Math.sin(t * 9 + s.a * 3));
      star(c, x + (s.x - 0.5) * 110, (s.y * H + t * 90 * s.v) % H, (4 + 14 * s.size) * tw, s.color, s.a);
    }
  }

  // 最後のきらめき：全体が白く金に光り、星が中央から散る
  function flash(t) {
    const u = (t - FLASH_AT) / (DURATION - FLASH_AT);
    if (u <= 0 || u >= 1) return;
    const light = u < 0.22 ? u / 0.22 : clamp(1 - (u - 0.22) / 0.55);
    const g = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.62);
    g.addColorStop(0, `rgba(255,255,245,${0.92 * light})`); g.addColorStop(1, `rgba(255,205,90,${0.55 * light})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const s of BURST) {
      const d = 80 + 700 * s.v * (1 - (1 - u) ** 2), x = W / 2 + Math.cos(s.a) * d, y = H / 2 + Math.sin(s.a) * d * 0.62 + 130 * u * u;
      c.globalAlpha = clamp((1 - u) * 1.6);
      star(c, x, y, 5 + 22 * s.size * (1 - u * 0.6), s.color, s.a + u * 3);
      c.globalAlpha = 1;
    }
  }

  return {
    draw(t) {
      canvas.hidden = false;
      c.clearRect(0, 0, W, H);
      ribbons(t);
      if (t < CROSS) { const [x, y] = under(t); dot(x, y - 20, 300, 0.75); }   // そりの下の光だまり
      particles(t);
      if (t < CROSS) edge(t);
      flash(t);
    },
    hide() { canvas.hidden = true; },
  };
}
