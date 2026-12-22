// 2D 円盤の物理（DOM・three に依存しない）。ドラムの中心が原点、y は上向き、重力は -y。
// 位置ベース（PBD）：速度 → 位置 → 拘束を繰り返し解く。固定刻み 1/120 s、乱数は seed だけ（決定的）。
const DT = 1 / 120;
const ITER = 10;
const GRAVITY = 4;          // R/s²（ゆっくり落ちる、紙の円盤らしい重さ）
const DAMP = 0.5;           // 1/s。速度の減衰
const MU_WALL = 1.2, MU_PAIR = 0.05;
const VANES = 6;            // ドラムの内側の羽根の数
const VANE_LEN = 0.2;       // 羽根の長さ（R に対する比）
const EJECT_SPEED = 1.5;    // R/s

export function createDiscWorld({ drumRadius = 1, discRadius = 0.08, count = 75, seed = 1 } = {}) {
  const R = drumRadius, r = discRadius;
  let s = seed >>> 0 || 1;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // 初期配置：六方格子から count 個を seed で選ぶ（重ならず、全員ドラムの中）
  const gap = 2.1 * r, spots = [];
  for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) {
    const x = (i + (j & 1) * 0.5) * gap, y = j * gap * 0.866;
    if (Math.hypot(x, y) <= R - r - 0.01) spots.push([x, y]);
  }
  if (spots.length < count) throw new Error('ドラムが小さくて円盤が入りません');
  for (let i = spots.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [spots[i], spots[k]] = [spots[k], spots[i]]; }
  const discs = spots.slice(0, count).map(([x, y], id) => ({ id, x, y, vx: 0, vy: 0, angle: 0, out: false, ejecting: false, px: x, py: y, path: null }));

  const home = discs.map(d => [d.x, d.y]);
  const world = { discs, drumAngle: 0, outCount: 0, drumRadius: R, discRadius: r, step, setDrumSpin, eject, setOut, putBack, reset };
  let spin = 0, acc = 0;
  function setDrumSpin(w) { spin = +w || 0; }

  // 保存から戻すとき：数字 id の円盤を、もう出た状態（出口の外）にする
  function setOut(id) {
    const d = discs[id];
    if (!d || d.out) return;
    d.x = 0; d.y = -(R + 2 * r); d.vx = d.vy = 0; d.angle = 0; d.ejecting = false; d.path = null; d.out = true; world.outCount++;
  }
  // 取り消し：出た円盤をドラムの上のほうへ戻す（あとは物理で落ちて積もる）
  function putBack(id) {
    const d = discs[id];
    if (!d || !d.out) return;
    d.x = d.px = (rand() - 0.5) * 0.3; d.y = d.py = 0.45; d.vx = d.vy = 0; d.angle = 0; d.out = false; world.outCount--;
  }
  // 全部の円盤を、はじめの置き場所（ドラムの中）へ戻す
  function reset() {
    discs.forEach((d, i) => { d.x = d.px = home[i][0]; d.y = d.py = home[i][1]; d.vx = d.vy = 0; d.angle = 0; d.out = d.ejecting = false; d.path = null; });
    world.outCount = 0; acc = 0;
  }

  // duration（秒）を渡すと、出口に着くまでの時間をそれにする（演出の長さに合わせるため）
  function eject(id, duration) {
    const d = discs[id];
    if (!d || d.out || d.ejecting) return false;
    const a = [d.x, d.y], b = [0, -(R - r)], c = [0, -(R + 2 * r)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]);
    d.ejecting = true; d.vx = d.vy = 0;
    d.path = { a, b, c, t: 0, T: duration > 0 ? duration : Math.max(0.7, len / EJECT_SPEED) };
    return true;
  }

  // 羽根は壁に貼りついた線分（ドラムと一緒に回る）。円盤だけが押される
  function vaneSegments() {
    const out = [];
    for (let k = 0; k < VANES; k++) {
      const a = world.drumAngle + (k * 2 * Math.PI) / VANES, c = Math.cos(a), sn = Math.sin(a);
      out.push([c * R, sn * R, c * (R - VANE_LEN * R), sn * (R - VANE_LEN * R)]);
    }
    return out;
  }

  function substep() {
    const act = [];
    for (const d of discs) {
      if (d.out) continue;
      if (d.ejecting) {
        const p = d.path; p.t += DT;
        const u = Math.min(1, p.t / p.T), e = u * u * (3 - 2 * u);
        const split = 0.7;
        const [A, B, C] = [p.a, p.b, p.c];
        if (e < split) { const k = e / split; d.x = A[0] + (B[0] - A[0]) * k; d.y = A[1] + (B[1] - A[1]) * k; }
        else { const k = (e - split) / (1 - split); d.x = B[0] + (C[0] - B[0]) * k; d.y = B[1] + (C[1] - B[1]) * k; }
        d.angle *= 1 - 6 * DT;
        if (u >= 1) { d.x = C[0]; d.y = C[1]; d.vx = d.vy = 0; d.angle = 0; d.out = true; d.ejecting = false; d.path = null; world.outCount++; }
        continue;
      }
      d.vy -= GRAVITY * DT;
      const k = 1 - DAMP * DT;
      d.vx *= k; d.vy *= k;
      d.px = d.x; d.py = d.y;
      d.x += d.vx * DT; d.y += d.vy * DT;
      act.push(d);
    }
    world.drumAngle += spin * DT;
    const vanes = vaneSegments();
    const n = act.length, wallW = spin * DT;

    for (let it = 0; it < ITER; it++) {
      // 円盤どうし
      for (let i = 0; i < n; i++) {
        const a = act[i];
        for (let j = i + 1; j < n; j++) {
          const b = act[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          if (dx > 2 * r || dx < -2 * r || dy > 2 * r || dy < -2 * r) continue;
          const dist2 = dx * dx + dy * dy;
          if (dist2 >= 4 * r * r) continue;
          const dist = Math.sqrt(dist2) || 1e-9;
          const nx = dx / dist, ny = dy / dist, pen = 2 * r - dist, h = pen / 2;
          a.x -= nx * h; a.y -= ny * h; b.x += nx * h; b.y += ny * h;
          // 摩擦：相対の接線方向の動きを、押し合う量に応じて減らす
          const rx = (b.x - b.px) - (a.x - a.px), ry = (b.y - b.py) - (a.y - a.py);
          const tx = rx - (rx * nx + ry * ny) * nx, ty = ry - (rx * nx + ry * ny) * ny, tl = Math.hypot(tx, ty);
          if (tl > 1e-12) {
            const f = Math.min(tl, MU_PAIR * pen) / tl * 0.5;
            a.x += tx * f; a.y += ty * f; b.x -= tx * f; b.y -= ty * f;
          }
        }
      }
      // 羽根
      for (const [x0, y0, x1, y1] of vanes) {
        const ex = x1 - x0, ey = y1 - y0, el = ex * ex + ey * ey;
        for (const d of act) {
          let t = ((d.x - x0) * ex + (d.y - y0) * ey) / el; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const cx = x0 + ex * t, cy = y0 + ey * t, dx = d.x - cx, dy = d.y - cy, dist = Math.hypot(dx, dy);
          const lim = r + 0.012;
          if (dist < lim) { const k = (lim - dist) / (dist || 1e-9); d.x += dx * k; d.y += dy * k; if (!dist) d.y += lim; }
        }
      }
      // 壁（動く壁の摩擦つき）
      for (const d of act) {
        const dist = Math.hypot(d.x, d.y), pen = dist + r - R;
        if (pen <= 0) continue;
        const nx = d.x / dist, ny = d.y / dist;
        d.x -= nx * pen; d.y -= ny * pen;
        const rx = (d.x - d.px) - (-d.y * wallW), ry = (d.y - d.py) - (d.x * wallW);
        const tx = rx - (rx * nx + ry * ny) * nx, ty = ry - (rx * nx + ry * ny) * ny, tl = Math.hypot(tx, ty);
        if (tl > 1e-12) { const f = Math.min(tl, MU_WALL * pen) / tl; d.x -= tx * f; d.y -= ty * f; }
      }
    }
    // 最後にもう一度、壁の内側へ（漏れの保険）
    for (const d of act) {
      const dist = Math.hypot(d.x, d.y), lim = R - r;
      if (dist > lim) { d.x *= lim / dist; d.y *= lim / dist; }
      d.vx = (d.x - d.px) / DT; d.vy = (d.y - d.py) / DT;
      // 紙の円盤は、すべった向きへ少し回り、重みで立ち姿に戻る
      d.angle += (-d.vx * DT / r) * 0.12;
      d.angle *= 1 - 1.2 * DT;
    }
  }

  function step(dt) {
    acc += dt;
    while (acc >= DT - 1e-9) { substep(); acc -= DT; }
    if (acc < 0) acc = 0;
  }
  return world;
}
