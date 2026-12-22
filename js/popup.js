// 飛び出すカードの骨組み：台紙・表紙・奥の壁・立ち上がる4層・支えの棒（SPEC 3-3、3-4）
// set(s) は pose(t) だけで形が決まる（状態を持ち越さない）。
import { THREE, smooth, rng, mkCanvas, CARD } from './lib.js';
import { LAYERS } from './time.js';

// 切り抜き部品（cut.js）があれば板はそれで作る。無ければ素の箱で代用する
let cutM = null;
try { cutM = await import('./cut.js'); } catch (e) { console.warn('cut.js が読めないので素の板で代用', String(e)); }

const HINGE_Y = 0.62;   // 表紙の付け根の高さ（閉じたときの内側の面）
const COVER_T = 0.08;   // 表紙の板の厚み
const SKIN = 0.012;     // 絵の基準面を板から少し浮かせる量（ちらつき防止）
const QUARTER = Math.PI / 2;
const EDGE = '#eeeceb', COVER = '#0c2a1b';

// 支えの棒。相手は1つ後ろの面（back の相手は表紙の内側、mid の相手は back）。near と front には付けない
const STRUTS = { back: { x: 4.6, s: 1.5 }, mid: { x: 5.0, s: 1.2 } };

const matte = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...extra });

// XY 面・+z 向きの厚紙。原点は表の面の中央、厚みは -z 側
function plank({ w, h, thick, face, edge, foil, res }) {
  if (cutM?.board) {
    try { return cutM.board({ w, h, thick, face, edge, anchor: 'center', foil, res }); }
    catch (e) { console.warn('cut.board が失敗したので素の板で代用', String(e)); }
  }
  const side = matte(edge);
  let front;
  if (typeof face === 'function') {
    const c = mkCanvas(w * 100, h * 100);
    face(c.getContext('2d'), c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    front = matte('#ffffff', { map });
  } else front = matte(face);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, thick), [side, side, side, side, front, side]);
  mesh.position.z = -thick / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

// 舞台の床（開くと層の足元に見える）。深緑の厚紙に、金の二重枠・縫い目・雪の模様を印刷する。
// 1 単位 = 100px、y = (z + 3.5) × 100。画面に見えるのは z ≒ -0.9〜3.7（y ≒ 260〜720）。
// 雪の原（重ね紙）と立体の小物は art-scenery.js が床の上に貼る。gold = true は箔にする所だけを描く。
function starPath(ctx, x, y, r, inner = 0.42, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2, q = i % 2 ? r * inner : r;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}

function flake(ctx, x, y, r, width) {
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 3, c = Math.cos(a), s = Math.sin(a);
    ctx.moveTo(x, y); ctx.lineTo(x + c * r, y + s * r);
    for (const d of [-1, 1]) {
      const b = a + d * 0.85;
      ctx.moveTo(x + c * r * 0.56, y + s * r * 0.56);
      ctx.lineTo(x + c * r * 0.56 + Math.cos(b) * r * 0.32, y + s * r * 0.56 + Math.sin(b) * r * 0.32);
    }
  }
  ctx.stroke();
}

function floorArt(ctx, W, H, gold) {
  const r = rng(905);
  const ink = a => (gold ? '#000' : a);
  if (!gold) {
    const g = ctx.createLinearGradient(0, 250, 0, H);
    g.addColorStop(0, '#1d5a3c'); g.addColorStop(0.45, '#14452f'); g.addColorStop(1, '#0c2a1b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 包み紙の地模様（斜めの細い線と小さな雪）
    ctx.strokeStyle = 'rgba(160,215,180,.07)'; ctx.lineWidth = 7;
    for (let x = -H; x < W; x += 34) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(190,232,206,.20)';
    for (let j = 0; j * 66 < H; j++) for (let i = 0; i * 92 < W; i++) flake(ctx, i * 92 + (j % 2) * 46 + (r() - 0.5) * 16, j * 66 + 20 + (r() - 0.5) * 14, 9 + r() * 5, 1.8);
    // 紙の繊維
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(220,245,225,.14)' : 'rgba(0,12,6,.22)';
      ctx.fillRect(r() * W, r() * H, 1 + r() * 5, 1 + r());
    }
  }
  // 二重の金枠（四隅は内へくぼむ）
  const frame = (m, width) => {
    const k = 34;
    ctx.strokeStyle = ink('#e7bc5a'); ctx.lineWidth = width; ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(m + k, m); ctx.lineTo(W - m - k, m);
    ctx.quadraticCurveTo(W - m - k, m + k, W - m, m + k); ctx.lineTo(W - m, H - m - k);
    ctx.quadraticCurveTo(W - m - k, H - m - k, W - m - k, H - m); ctx.lineTo(m + k, H - m);
    ctx.quadraticCurveTo(m + k, H - m - k, m, H - m - k); ctx.lineTo(m, m + k);
    ctx.quadraticCurveTo(m + k, m + k, m + k, m);
    ctx.stroke();
  };
  frame(24, 11); frame(44, 3.5);
  // 縫い目
  ctx.setLineDash([14, 12]); ctx.strokeStyle = gold ? 'rgba(0,0,0,0)' : 'rgba(251,231,176,.7)'; ctx.lineWidth = 3;
  ctx.strokeRect(62, 62, W - 124, H - 124);
  ctx.setLineDash([]);
  // 四隅の金の小枝
  for (const [x, y, sx, sy] of [[96, H - 96, 1, -1], [W - 96, H - 96, -1, -1]]) {
    for (const [a, len] of [[0, 190], [1, 140]]) {
      ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); if (a) ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = ink('#f2d27e'); ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.5, 14, len, 4); ctx.stroke();
      for (let i = 1; i < 9; i++) {
        const px = (len * i) / 9.4, py = 26 * (px / len) * (1 - px / len) + 1, q = 30 * (1 - i / 13);
        ctx.lineWidth = 3.4;
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + q * 0.8, py + d * q * 0.62); ctx.stroke(); }
      }
      ctx.restore();
    }
  }
  // 手前の帯：金の唐草の波と、星・雪の結晶
  ctx.strokeStyle = ink('#e7bc5a'); ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const [y0, amp, ph] of [[588, 20, 0], [604, 20, Math.PI]]) {
    ctx.beginPath();
    for (let x = 150; x <= W - 150; x += 6) ctx[x === 150 ? 'moveTo' : 'lineTo'](x, y0 + Math.sin(x / 74 + ph) * amp);
    ctx.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const x = 210 + i * 135, y = 596 + (i % 2 ? -44 : 46);
    ctx.fillStyle = ink('#f5d684');
    starPath(ctx, x, y, i % 2 ? 17 : 24); ctx.fill();
    ctx.strokeStyle = ink('#e9cf8a'); flake(ctx, x + 68, y + (i % 2 ? 58 : -60), 20, 3.2);
  }
  for (let i = 0; i < 150; i++) {
    const x = 90 + r() * (W - 180), y = 300 + r() * (H - 390), s = 3 + r() * 6;
    ctx.fillStyle = ink(r() < 0.7 ? '#e7bc5a' : '#fbe7b0');
    starPath(ctx, x, y, s, 0.2, 4); ctx.fill();
  }
}
const drawFloor = (ctx, W, H) => floorArt(ctx, W, H, false);
const foilFloor = (ctx, W, H) => { ctx.fillStyle = ctx.strokeStyle = '#000'; floorArt(ctx, W, H, true); };

// 閉じた本の側面（重ねた紙）。表紙が開くと平らにたたまれる
function createStack() {
  const g = new THREE.Group(), r = rng(31);
  const cols = ['#eeeceb', '#d42a36', '#113a24', '#eeeceb', '#d42a36', '#113a24', '#eeeceb'];
  const gap = HINGE_Y - CARD.BASE_TOP, each = gap / cols.length;
  cols.forEach((col, i) => {
    const mat = matte(col), inset = 0.015 + r() * 0.07;
    for (const [w, d, x, z] of [
      [CARD.W - inset * 2, 0.3, 0, CARD.D / 2 - 0.15 - inset],
      [0.3, CARD.D - 0.3 - inset, -CARD.W / 2 + 0.15 + inset, -0.15],
      [0.3, CARD.D - 0.3 - inset, CARD.W / 2 - 0.15 - inset, -0.15],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, each * 0.86, d), mat);
      m.position.set(x, each * (i + 0.5), z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
  });
  g.position.set(0, CARD.BASE_TOP, 0.7);
  return g;
}

export function createPopup(scene) {
  const root = new THREE.Group();
  root.name = 'popup';
  scene.add(root);

  const cz = CARD.BACK_Z + CARD.D / 2;   // 台紙の中央の z
  const base = plank({ w: CARD.W, h: CARD.D, thick: CARD.BASE_TOP - 0.002, face: drawFloor, edge: EDGE, foil: foilFloor, res: 1.4 });
  base.rotation.x = -QUARTER;
  base.position.set(0, CARD.BASE_TOP, cz);
  // 背（表紙と台紙をつなぐ細い板）
  const spine = plank({ w: CARD.W, h: HINGE_Y, thick: COVER_T, face: '#0c2a1b', edge: EDGE });
  spine.position.set(0, HINGE_Y / 2, CARD.BACK_Z);
  const stack = createStack();
  const floor = new THREE.Group(); // y=0 が台紙の上面。軸は世界と同じ
  floor.name = 'floor';
  floor.position.y = CARD.BASE_TOP;
  root.add(base, spine, stack, floor);

  const pivot = new THREE.Group();
  pivot.position.set(0, HINGE_Y, CARD.BACK_Z);
  const board = plank({ w: CARD.W, h: CARD.D, thick: COVER_T, face: COVER, edge: EDGE });
  board.rotation.x = -QUARTER;
  board.position.set(0, COVER_T, CARD.D / 2);
  const coverOuter = new THREE.Group();
  coverOuter.name = 'coverOuter';
  coverOuter.rotation.x = -QUARTER;
  coverOuter.position.set(0, COVER_T + SKIN, CARD.D / 2);
  const backWall = new THREE.Group();
  backWall.name = 'backWall';
  backWall.rotation.x = QUARTER;
  backWall.position.y = -SKIN;
  pivot.add(board, coverOuter, backWall);
  root.add(pivot);

  const layers = {};
  const strutGeo = new THREE.BoxGeometry(1, 0.018, 1).translate(0, 0, 0.5);
  const strutMat = matte('#d9d4c8');
  const rigs = LAYERS.map(def => {
    const g = new THREE.Group();
    g.name = 'layer-' + def.name;
    layers[def.name] = g;
    root.add(g);
    const st = STRUTS[def.name];
    const struts = st ? [-1, 1].map(side => {
      const m = new THREE.Mesh(strutGeo, strutMat);
      m.name = 'strut-' + def.name;
      m.castShadow = m.receiveShadow = true;
      root.add(m);
      return { m, x: side * st.x };
    }) : [];
    return { def, g, struts, s: st?.s };
  });

  const target = new THREE.Vector3();
  let progress = 0;

  function set(s) {
    const { p, theta } = s;
    progress = p;
    pivot.rotation.x = -theta;
    backWall.visible = p > 0.004;

    const flat = 1 - smooth(0, 0.16, p);
    stack.visible = flat > 0.02;
    stack.scale.y = Math.max(flat, 0.02);

    rigs.forEach(({ def, g, struts, s: at }, i) => {
      const L = s.layers[i];
      g.rotation.x = QUARTER - L.phi;          // π/2＝手前に寝る、0＝直立
      g.position.set(0, L.y, def.z);
      g.scale.set(1, 1, L.sz);
      g.visible = p > 0.015;

      // 支え：層の背中と1つ後ろの面を結ぶ
      const wide = 0.2 * smooth(0.6, 0.95, L.rise);
      for (const { m, x } of struts) {
        m.visible = g.visible && wide > 0.01 && g.children.length > 0; // 絵の無い層には棒を出さない
        const ay = L.y + at * Math.sin(L.phi), az = def.z + at * Math.cos(L.phi);
        let by, bz;
        if (i === 0) {
          const r = at - (HINGE_Y - CARD.BASE_TOP);
          by = HINGE_Y + r * Math.sin(theta); bz = CARD.BACK_Z + r * Math.cos(theta);
        } else {
          const B = s.layers[i - 1];
          by = B.y + at * Math.sin(B.phi); bz = LAYERS[i - 1].z + at * Math.cos(B.phi);
        }
        m.position.set(x, by, bz);
        m.lookAt(target.set(x, ay, az));   // root は原点なので世界座標のまま渡せる
        m.scale.set(Math.max(wide, 0.001), 1, Math.max(0.001, Math.hypot(ay - by, az - bz)));
      }
    });
  }

  return {
    root, coverOuter, backWall, floor, layers, set,
    get progress() { return progress; },
    // 絵の担当向けの寸法
    dims: { hingeY: HINGE_Y, coverThick: COVER_T, coverOuterY: HINGE_Y + COVER_T + SKIN },
  };
}
