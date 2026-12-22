// 紙と金の箔の材質。繊維の凹凸は短い線を数千本描いて作る（画像ファイルは使わない）
import { THREE, rng, mkCanvas } from './lib.js';

const SIZE = 512;          // 繊維の地図の一辺（px）
const TILE = 3.4;          // 地図1枚が覆う世界の長さ
const FOIL_ROUGH = 0.38;
const FOIL_METAL = 0.72;
const FOIL_GLINT = 0.62;   // 角度で動く光の帯の強さ
const FOIL_DIM = 0.72;     // 帯が外れた所の箔の地の明るさ（1＝素の金）
const FOIL_LIFT = 0.2;     // 暗い向きでも茶色に沈まないように、地の金を少しだけ自分で光らせる

// --- 繊維の地図（rgb=法線、a=紙の色むら。0.5 が素の色） ---
let fiber = null;
export function fiberMap() {
  if (fiber) return fiber;
  const R = rng(4127), c = mkCanvas(SIZE, SIZE);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIZE, SIZE);
  g.lineCap = 'round';
  const stroke = (count, minLen, varLen, width, alpha) => {
    for (let i = 0; i < count; i++) {
      const x = R() * SIZE, y = R() * SIZE, a = R() * Math.PI * 2, len = minLen + R() * varLen;
      const dx = Math.cos(a) * len, dy = Math.sin(a) * len, bend = (R() - 0.5) * 0.7;
      const v = R() < 0.55 ? 255 : 0;
      g.strokeStyle = `rgba(${v},${v},${v},${alpha * (0.6 + R() * 0.8)})`;
      g.lineWidth = width * (0.7 + R() * 0.6);
      // 端をまたぐ線は反対側にも描いて、継ぎ目を消す
      const ox = x + dx < 0 || x < 2 ? SIZE : x + dx > SIZE || x > SIZE - 2 ? -SIZE : 0;
      const oy = y + dy < 0 || y < 2 ? SIZE : y + dy > SIZE || y > SIZE - 2 ? -SIZE : 0;
      for (const sx of ox ? [0, ox] : [0]) for (const sy of oy ? [0, oy] : [0]) {
        g.beginPath(); g.moveTo(x + sx, y + sy);
        g.quadraticCurveTo(x + sx + dx / 2 - dy * bend, y + sy + dy / 2 + dx * bend, x + sx + dx, y + sy + dy);
        g.stroke();
      }
    }
  };
  stroke(3200, 4, 9, 1.1, 0.22);
  stroke(900, 12, 24, 1.3, 0.16);
  const px = g.getImageData(0, 0, SIZE, SIZE).data;

  // 高さ = 線 + 細かい粒
  const N = SIZE * SIZE, h = new Float32Array(N);
  for (let i = 0; i < N; i++) h[i] = (px[i * 4] - 128) / 128 + (R() - 0.5) * 0.3;
  // 色むら = 大きくゆるい濃淡（周期の整数倍なので繰り返せる）
  const TAU = Math.PI * 2, sinT = new Float32Array(SIZE * 2);
  for (let i = 0; i < SIZE * 2; i++) sinT[i] = Math.sin((i / SIZE) * TAU);
  const wave = (k) => sinT[((k % SIZE) + SIZE) % SIZE];

  const data = new Uint8Array(N * 4), mask = SIZE - 1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const l = y * SIZE + ((x - 1) & mask), r = y * SIZE + ((x + 1) & mask);
      const u = ((y - 1) & mask) * SIZE + x, d = ((y + 1) & mask) * SIZE + x;
      const nx = -(h[r] - h[l]) * 0.9, ny = -(h[d] - h[u]) * 0.9;
      const s = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const mottle = wave(3 * x + 2 * y + 90) * wave(2 * y - x + 200) * 0.6 + wave(7 * x - 5 * y) * 0.25 + wave(11 * y + 4 * x) * 0.2;
      const tone = h[i] * 0.3 + (h[l] + h[r] + h[u] + h[d]) * 0.08;
      data[i * 4] = (nx * s * 0.5 + 0.5) * 255;
      data[i * 4 + 1] = (ny * s * 0.5 + 0.5) * 255;
      data[i * 4 + 2] = (s * 0.5 + 0.5) * 255;
      data[i * 4 + 3] = Math.max(0, Math.min(255, 128 + tone * 34 + mottle * 9));
    }
  }
  fiber = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  fiber.wrapS = fiber.wrapT = THREE.RepeatWrapping;
  fiber.magFilter = THREE.LinearFilter;
  fiber.minFilter = THREE.LinearMipmapLinearFilter;
  fiber.generateMipmaps = true;
  fiber.anisotropy = 8;
  fiber.needsUpdate = true;
  c.width = c.height = 1;
  return fiber;
}

// 繊維の座標は形の局所座標から作る。どんな形でも大きさに関係なく同じ細かさになる
const offsets = rng(911);
function addGrain(mat, grainColor) {
  const uni = {
    uGrainOff: { value: new THREE.Vector2(offsets(), offsets()) },
    uGrainColor: { value: grainColor },
  };
  mat.userData.grain = uni;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = 'uniform vec2 uGrainOff;\nvarying vec3 vFoilW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec4 fw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        fw = instanceMatrix * fw;
        #endif
        vFoilW = (modelMatrix * fw).xyz;
      }`).replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_NORMALMAP
      {
        vec3 an = abs(normal);
        vec2 gp = (an.z >= an.x && an.z >= an.y) ? position.xy : (an.x >= an.y ? position.zy : position.xz);
        vNormalMapUv = gp * ${(1 / TILE).toFixed(6)} + uGrainOff;
      }
      #endif`);
    sh.fragmentShader = 'uniform float uGrainColor;\nvarying vec3 vFoilW;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_NORMALMAP
      float paperTone = mix(1.0, texture2D(normalMap, vNormalMapUv).a * 2.0, uGrainColor);
      diffuseColor.rgb *= paperTone;
      #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
      if (metalnessFactor > 0.02) {
        // 箔は紙の繊維を弱める（ざらざらの汚れに見えないように）
        normal = normalize(mix(normal, nonPerturbedNormal, clamp(1.3 * metalnessFactor, 0.0, 0.96)));
        // 箔のゆるいしわ。見る角度で光る場所が動く
        vec2 cr = texture2D(normalMap, vNormalMapUv * 0.17 + 0.31).xy * 2.0 - 1.0;
        normal = normalize(normal + (tbn[0] * cr.x + tbn[1] * cr.y) * metalnessFactor * 0.04);
      }
      #endif
      #ifdef USE_METALNESSMAP
      {
        // 箔の縁をわずかに盛り上げる
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        vec3 grad = sign(det) * (dFdx(metalnessFactor) * r1 + dFdy(metalnessFactor) * r2) * 0.003;
        normal = normalize(abs(det) * normal - grad);
      }
      #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        // 反射の向き（世界座標）と場所で決まる明るい帯。見る角度を変えると箔の光る所が移る
        vec3 rw = (vec4(reflect(-normalize(vViewPosition), normal), 0.0) * viewMatrix).xyz;
        float ph = rw.x * 13.0 + rw.z * 5.0 + vFoilW.x * 1.25 + vFoilW.z * 0.9 + vFoilW.y * 0.7;
        float glint = pow(0.5 + 0.5 * cos(ph), 2.0);
        float foilAmt = smoothstep(0.02, 0.65, metalnessFactor);
        // 箔の所は紙の色むらを消して、なめらかにする
        #ifdef USE_NORMALMAP
        diffuseColor.rgb /= mix(1.0, paperTone, foilAmt);
        #endif
        totalEmissiveRadiance += diffuseColor.rgb * foilAmt * ${FOIL_LIFT.toFixed(3)};
        totalEmissiveRadiance += diffuseColor.rgb * foilAmt * ${FOIL_GLINT.toFixed(3)} * glint * glint;
        diffuseColor.rgb *= mix(1.0, ${FOIL_DIM.toFixed(3)} + (1.15 - ${FOIL_DIM.toFixed(3)}) * glint, foilAmt);
      }`);
  };
  mat.customProgramCacheKey = () => 'paper-fiber';
  // clone() した材質にも繊維と箔の処理が残るようにする
  mat.clone = function () { return addGrain(new this.constructor().copy(this), grainColor); };
  return mat;
}

const isCanvas = v => !!v && typeof v.getContext === 'function';
export function colorTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// foil の不透明な所 = 箔。g=ざらつき、b=金属らしさ に詰めた地図を作る
export function foilMaskTexture(foil, rough = 0.88) {
  const out = mkCanvas(foil.width, foil.height), o = out.getContext('2d');
  const top = mkCanvas(foil.width, foil.height), t = top.getContext('2d');
  t.drawImage(foil, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = `rgb(0,${Math.round(FOIL_ROUGH * 255)},${Math.round(FOIL_METAL * 255)})`;
  t.fillRect(0, 0, top.width, top.height);
  o.fillStyle = `rgb(0,${Math.round(rough * 255)},0)`;
  o.fillRect(0, 0, out.width, out.height);
  o.drawImage(top, 0, 0);
  top.width = top.height = 1;
  const tex = new THREE.CanvasTexture(out);
  tex.anisotropy = 8;
  return tex;
}

// foil の形を金色で art の上に塗る（art の透明な所には乗らない）
export function paintGold(art, foil, color) {
  const tint = mkCanvas(art.width, art.height), t = tint.getContext('2d');
  t.drawImage(foil, 0, 0, tint.width, tint.height);
  t.globalCompositeOperation = 'source-in';
  if (color) t.fillStyle = color;
  else {
    const gr = t.createLinearGradient(0, 0, tint.width, tint.height);
    [['#f8d98c', 0], ['#fff1c4', 0.22], ['#f0c774', 0.45], ['#ffeab0', 0.68], ['#ecc06c', 0.85], ['#fbe1a0', 1]]
      .forEach(([c, s]) => gr.addColorStop(s, c));
    t.fillStyle = gr;
  }
  t.fillRect(0, 0, tint.width, tint.height);
  const a = art.getContext('2d');
  a.save();
  a.setTransform(1, 0, 0, 1, 0, 0);
  a.globalAlpha = 1; a.shadowColor = 'transparent'; a.filter = 'none';
  a.globalCompositeOperation = 'source-atop';
  a.drawImage(tint, 0, 0);
  a.restore();
  tint.width = tint.height = 1;
}

/**
 * 紙の材質。
 * map: canvas か Texture / color: 色 / rough: ざらつき
 * foilMask: canvas（不透明な所が箔。map が canvas ならそこを金色に塗る）か、作り済みの Texture（g=ざらつき、b=金属）
 * grain: 凹凸の強さ / tone: 色むらの強さ
 */
export function paperMaterial({ map = null, color = '#ffffff', foilMask = null, rough = 0.88, grain = 0.55, tone = 0.5, side = THREE.FrontSide } = {}) {
  let mr = null;
  if (foilMask) {
    if (isCanvas(foilMask)) {
      if (isCanvas(map)) paintGold(map, foilMask);
      mr = foilMaskTexture(foilMask, rough);
    } else mr = foilMask;
  }
  const tex = isCanvas(map) ? colorTexture(map) : map;
  const mat = new THREE.MeshStandardMaterial({
    color, map: tex, side,
    roughness: mr ? 1 : rough, metalness: mr ? 1 : 0,
    roughnessMap: mr, metalnessMap: mr,
    normalMap: fiberMap(), normalScale: new THREE.Vector2(grain, grain),
  });
  return addGrain(mat, tone);
}

/** 金の箔（全面が金属）。color で色を変えられる */
export function foilMaterial(color = '#f0c56a') {
  const mat = new THREE.MeshStandardMaterial({
    color, metalness: 1, roughness: FOIL_ROUGH,
    normalMap: fiberMap(), normalScale: new THREE.Vector2(0.35, 0.35),
  });
  return addGrain(mat, 0.25);
}
