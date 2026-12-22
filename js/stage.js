// 舞台：カメラ、光、木目の机、柔らかい影、後処理（SPEC 7。下地コード（原作を読んで書いた練習用）の stage.js を写して変更）
// 画面は pose(t) だけで決まる。大きさは 1920×1080 固定。
import {
  EffectComposer, RenderPass, EffectPass, Effect, BloomEffect, VignetteEffect,
  ToneMappingEffect, ToneMappingMode, BlendFunction
} from 'postprocessing';
import { THREE, lerp, smooth, rng, mkCanvas } from './lib.js';
import { layerPoint } from './time.js';
import { CAP } from './quality.js';

const FOV = 26;
const BG = 0x060f0a;
const W = 1920, H = 1080;
const SHADOW_HALF = 13;    // 主の光の影の範囲（半幅。固定）
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- 接する所が濃く、離れるほどぼける影（PCSS） ---------- */
function patchSoftShadows() {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes('stageSoftShadow')) return;
  const head = chunk.indexOf('float getShadow(');
  const from = chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )', head);
  const to = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', from);
  if (head < 0 || from < 0 || to < 0) { console.warn('柔らかい影の差し込みに失敗（通常の影を使う）'); return; }
  const fn = /* glsl */`
  vec2 stageDisk(int i, int n, float phi) {
    float a = float(i) * 2.39996323 + phi;
    return sqrt((float(i) + 0.5) / float(n)) * vec2(cos(a), sin(a));
  }
  // k は「遮る物との深度差」を「ぼけ幅（uv）」に変える係数
  float stageSoftShadow(sampler2D map, vec2 mapSize, float k, vec3 c) {
    float phi = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float texel = 1.0 / mapSize.x;
    float search = max(k * 0.06, texel * 3.0);
    float depth = 0.0, hits = 0.0;
    for (int i = 0; i < 24; i++) {
      float d = unpackRGBAToDepth(texture2D(map, c.xy + stageDisk(i, 24, phi) * search));
      if (d < c.z) { depth += d; hits += 1.0; }
    }
    if (hits < 0.5) return 1.0;
    float r = clamp((c.z - depth / hits) * k, texel * 1.2, search);
    float lit = 0.0;
    for (int i = 0; i < 48; i++)
      lit += step(c.z, unpackRGBAToDepth(texture2D(map, c.xy + stageDisk(i, 48, phi + 1.7) * r)));
    return lit / 48.0;
  }
  `;
  const body = '#if defined( SHADOWMAP_TYPE_PCF )\n shadow = stageSoftShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz );\n ';
  THREE.ShaderChunk.shadowmap_pars_fragment =
    chunk.slice(0, head) + fn + chunk.slice(head, from) + body + chunk.slice(to);
}

/* ---------- 木目の机（くるみ材の板） ---------- */
const TILE = 32;     // 絵1枚が覆う世界の長さ
const PLANKS = 6;    // 1枚の中の板の数

function deskTextures(size = 2048) {
  const color = mkCanvas(size, size), relief = mkCanvas(size, size);
  const g = color.getContext('2d'), h = relief.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, size, size);
  const ph = size / PLANKS, TAU = Math.PI * 2;
  for (let n = 0; n < PLANKS; n++) {
    const r = rng(7311 + n * 97), top = n * ph;
    g.save(); g.beginPath(); g.rect(0, top, size, ph); g.clip();
    const hue = 25 + r() * 4, lum = 33 + r() * 4;
    g.fillStyle = `hsl(${hue},28%,${lum}%)`; g.fillRect(0, top, size, ph);
    // ゆるい色むら（左右がつながるように端でもう一度描く）
    for (let i = 0; i < 26; i++) {
      const x = r() * size, y = top + r() * ph, rx = 140 + r() * 320, ry = 14 + r() * 48;
      const tone = r() < 0.55 ? '38,17,7' : '168,104,58';
      const a = 0.08 + r() * 0.14;
      for (const dx of [-size, 0, size]) {
        g.save(); g.translate(x + dx, y); g.scale(rx / ry, 1);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, ry);
        grad.addColorStop(0, `rgba(${tone},${a})`); grad.addColorStop(1, `rgba(${tone},0)`);
        g.fillStyle = grad; g.fillRect(-ry, -ry, ry * 2, ry * 2); g.restore();
      }
    }
    // 年輪の線。節のまわりは線がふくらむ
    const kx = r() * size, ky = top + ph * (0.3 + r() * 0.4), knot = r() < 0.6;
    const w1 = 1 + Math.floor(r() * 2), w2 = 3 + Math.floor(r() * 3), a1 = r() * TAU, a2 = r() * TAU;
    let y0 = top - ph * 0.25;
    while (y0 < top + ph * 1.25) {
      const dark = r() < 0.74, width = 0.8 + r() * r() * 6, amp = ph * (0.05 + r() * 0.035);
      const pts = [];
      for (let x = 0; x <= size; x += 14) {
        const t = x / size * TAU;
        let y = y0 + Math.sin(t * w1 + a1) * amp + Math.sin(t * w2 + a2 + y0 * 0.012) * amp * 0.28;
        if (knot) {
          const dx = (x - kx) / 150, dy = y - ky;
          y += Math.sign(dy || 1) * 30 * Math.exp(-dx * dx) * Math.exp(-Math.abs(dy) / 60);
        }
        pts.push(x, y);
      }
      const stroke = (ctx, style) => {
        ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
        for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]);
        ctx.stroke();
      };
      stroke(g, dark ? `rgba(30,12,4,${0.08 + r() * 0.13})` : `rgba(214,150,94,${0.03 + r() * 0.06})`);
      if (dark) stroke(h, 'rgba(0,0,0,0.22)');
      y0 += 5 + r() * 15;
    }
    // 弧を描く木目（板目の山形）。大きな楕円の一部を何本も重ねる。左右はつながるように3回描く
    for (let k = 0; k < 2; k++) {
      const cx = (k + r() * 0.8) * size / 2, side = r() < 0.5 ? -1 : 1;
      const cy = top + ph * (side < 0 ? 1.25 + r() * 0.4 : -0.25 - r() * 0.4);
      for (let i = 0, rad = ph * 0.35; i < 16; i++) {
        rad += 9 + r() * 20;
        const dark = r() < 0.72, width = 1.4 + r() * r() * 7, a = dark ? 0.1 + r() * 0.13 : 0.05 + r() * 0.07;
        for (const dx of [-size, 0, size]) {
          for (const [ctx, style] of [[g, dark ? `rgba(42,20,8,${a})` : `rgba(230,180,124,${a})`], [h, dark ? 'rgba(0,0,0,.14)' : null]]) {
            if (!style) continue;
            ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
            ctx.ellipse(cx + dx, cy, rad * 2.6, rad, 0, 0, TAU); ctx.stroke();
          }
        }
      }
    }
    if (knot) {
      for (let i = 7; i >= 0; i--) {
        g.strokeStyle = `rgba(34,14,5,${0.45 - i * 0.04})`; g.lineWidth = 2.2;
        g.beginPath(); g.ellipse(kx, ky, 6 + i * 7, 3 + i * 2.6, 0, 0, TAU); g.stroke();
      }
      g.fillStyle = 'rgba(28,11,4,.75)'; g.beginPath(); g.ellipse(kx, ky, 9, 5, 0, 0, TAU); g.fill();
    }
    // 導管の細かい点
    for (let i = 0; i < 2600; i++) {
      const x = r() * size, y = top + r() * ph, len = 3 + r() * 11, t = 0.8 + r();
      g.fillStyle = `rgba(24,9,3,${0.1 + r() * 0.22})`; g.fillRect(x, y, len, t);
      h.fillStyle = 'rgba(0,0,0,.3)'; h.fillRect(x, y, len, t);
    }
    // 板の切れ目
    const jx = r() * size;
    g.fillStyle = 'rgba(14,6,2,.32)'; g.fillRect(jx, top, 2, ph);
    h.fillStyle = 'rgba(0,0,0,.35)'; h.fillRect(jx, top, 2.4, ph);
    g.restore();
    g.fillStyle = 'rgba(13,5,2,.55)'; g.fillRect(0, top, size, 3);
    g.fillStyle = 'rgba(255,196,140,.13)'; g.fillRect(0, top + 3.4, size, 2);
    h.fillStyle = '#404040'; h.fillRect(0, top, size, 3.5);
  }
  return { color, relief };
}

function makeDesk(maxAniso) {
  const { color, relief } = deskTextures();
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(400 / TILE, 400 / TILE);
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex(color, true), bumpMap: tex(relief), bumpScale: 1.1,
    roughness: 0.56, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.38
  });
  // カードのまわりだけ明るい、卓上ランプの光だまり
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDesk;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDesk = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDesk;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float deskFar = length(vDesk.xz * vec2(0.82, 1.0));
        diffuseColor.rgb *= mix(vec3(1.34, 1.32, 1.3), vec3(0.34, 0.3, 0.28), smoothstep(5.0, 26.0, deskFar));`);
  };
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat);
  desk.rotation.set(-Math.PI / 2, 0, 0.055);
  desk.receiveShadow = true;
  desk.name = 'desk';
  return desk;
}

/* ---------- 台紙のきわの暗がり（机に接している感じ） ---------- */
function makeContact() {
  const CW = 512, CH = 384, mx = 96, my = 96;   // 絵の中の台紙は CW-2mx × CH-2my
  const c = mkCanvas(CW, CH), g = c.getContext('2d');
  const layer = (blur, alpha, grow) => {
    g.save();
    // 本体は画面外に描いて、影だけを残す
    g.shadowColor = `rgba(0,0,0,${alpha})`; g.shadowBlur = blur; g.shadowOffsetX = CW * 2;
    g.fillStyle = '#000';
    g.fillRect(mx - grow - CW * 2, my - grow, CW - (mx - grow) * 2, CH - (my - grow) * 2);
    g.restore();
  };
  layer(90, 0.8, 18); layer(34, 0.75, 6); layer(9, 0.75, 1);
  const t = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(CW / (CW - mx * 2), CH / (CH - my * 2)),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  mesh.name = 'contact';
  return mesh;
}

/* ---------- 色つきの光る板を並べた環境マップ ---------- */
export function makeEnvironment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x160d0b);
  const geo = new THREE.PlaneGeometry(1, 1);
  const panel = (color, power, pos, w, h) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide
    }));
    m.position.set(...pos); m.scale.set(w, h, 1); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(0xffe2b8, 3.2, [-7, 9, 4], 8, 5);      // 左上の大きな灯り
  panel(0xfff1d8, 1.2, [1, 12, 0], 9, 9);      // 天井
  panel(0xffb45e, 4.0, [-10, 3, -5], 1.4, 7);  // 琥珀の縦帯
  panel(0xffd9a0, 4.5, [4, 7, -9], 9, 0.9);    // 奥の横帯
  panel(0x38c37b, 1.6, [10, 4, 1], 3, 7);      // 右の緑
  panel(0xff6f7d, 1.3, [7, 2, -7], 4, 3);      // 赤
  panel(0xffcf8a, 2.6, [3, 4, 10], 7, 1.2);    // 手前の帯
  panel(0x5a3520, 1.0, [0, -6, 0], 30, 30);    // 机の照り返し
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02, 0.1, 100);
  pmrem.dispose();
  return rt.texture;
}

/* ---------- 色調（暗部を温かく、少しだけ濃く） ---------- */
class GradeEffect extends Effect {
  constructor() {
    super('StageGrade', /* glsl */`
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.97);
        c *= mix(vec3(1.03, 0.99, 0.97), vec3(1.0, 1.0, 0.985), smoothstep(0.02, 0.5, l));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.06);
        c *= vec3(0.995, 1.015, 1.07);                       // 茶に寄りすぎないように白を合わせる
        c += vec3(0.0026, 0.0034, 0.0046) * (1.0 - smoothstep(0.0, 0.4, l));   // 暗部の青が潰れないように持ち上げる
        outputColor = vec4(max(c, 0.0), inputColor.a);
      }`);
  }
}

/* ---------- ざらつき。時刻だけで決まる（積み上げない） ---------- */
class GrainEffect extends Effect {
  constructor() {
    super('HolidayGrain', /* glsl */`
      uniform float uPhase;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(vec3(rand(uv * (1.0 + uPhase))), inputColor.a);
      }`, { blendFunction: BlendFunction.OVERLAY, uniforms: new Map([['uPhase', new THREE.Uniform(0)]]) });
    this.blendMode.opacity.value = 0.05;
  }
}

export function createStage(canvas, { ss = 1 } = {}) {
  patchSoftShadows();

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance'
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;       // 色の圧縮は後処理で行う
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(ss);
  renderer.setSize(W, H, false);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 40, 80);
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.62;

  const camera = new THREE.PerspectiveCamera(FOV, W / H, 1, 400);

  scene.add(makeDesk(maxAniso));
  const contact = makeContact();
  scene.add(contact);

  // 主の光（影つき）
  const key = new THREE.DirectionalLight(0xfff0e0, 2.45);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  const sc = key.shadow.camera;
  sc.near = 8;
  sc.far = 64;
  sc.left = sc.bottom = -SHADOW_HALF;
  sc.right = sc.top = SHADOW_HALF;
  sc.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const lightSize = 0.16;   // 大きいほど、離れた影がよくぼける
  key.shadow.radius = lightSize * (sc.far - sc.near) / (2 * SHADOW_HALF);
  scene.add(key, key.target);
  // 空と机からの弱い回り込み
  const hemi = new THREE.HemisphereLight(0xa9d6c4, 0x1a120a, 0.28);
  scene.add(hemi);
  // カード内の暖かい点光源（開くにつれて灯る）
  const inner = new THREE.PointLight(0xffc284, 0, 14, 1.6);
  inner.position.set(0, 5.8, 1.4);
  scene.add(inner);
  // 開く途中だけの補助光（正面の低い所から）。起きかけの層は表が下を向くので、黒く沈まないように照らす
  const rise = new THREE.DirectionalLight(0xffe2c0, 0);
  rise.position.set(0.1, 0.02, 1);
  scene.add(rise);
  // そりの灯り（ヒナの少し前を追いかける）
  const santa = new THREE.PointLight(0xfff0d0, 0, 5);
  santa.name = 'santaLight';
  scene.add(santa);

  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: Math.min(4, renderer.capabilities.maxSamples)
  });
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new BloomEffect({
    mipmapBlur: true, radius: 0.72, intensity: 0.95, luminanceThreshold: 1.15, luminanceSmoothing: 0.3
  });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
  const vignette = new VignetteEffect({ offset: 0.26, darkness: 0.56 });
  const grain = new GrainEffect();
  composer.addPass(new EffectPass(camera, bloom, tone, new GradeEffect(), vignette, grain));
  composer.setSize(W, H, false);

  const look = V(0, 0, 0), from = V(0, 0, 0);

  // カメラと光を置くだけ（描かない）
  function place(s) {
    const c = s.camera, l = s.lights, k = l.k;
    const a = c.az, e = c.el;
    look.set(...c.target);
    camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
      .multiplyScalar(c.dist).add(look);
    camera.lookAt(look);
    camera.near = Math.max(1, c.dist * 0.2);
    camera.far = c.dist + 160;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // 奥は闇へ溶ける
    scene.fog.near = c.dist + lerp(7, 3, k);
    scene.fog.far = c.dist + lerp(46, 36, k);

    // 閉じている時は左奥から、開くと左手前から照らす
    from.set(lerp(-0.55, -0.46, k), lerp(1, 0.46, k), lerp(-0.4, 0.66, k)).normalize();
    key.target.position.set(0, lerp(0, 2.4, k), 0.4 * k + 0.7 * (1 - k));
    key.position.copy(key.target.position).addScaledVector(from, 32);
    key.intensity = l.key;
    scene.environmentIntensity = l.env;
    inner.intensity = l.inner;
    rise.intensity = l.rise;
    // 開き途中と閉じ途中は、表紙の影で紙の裏と床が黒く沈むので、上からの回り込みを強める
    hemi.intensity = 0.28 + 1.0 * smooth(0.04, 0.16, s.p) * (1 - smooth(0.34, 0.6, s.p));
    santa.position.set(...layerPoint(s, 2, 3.2, 4.2, 1.6));
    santa.intensity = l.santa;

    contact.scale.set(15 * (1 + 0.06 * k), 8.4 * (1 + 0.10 * k), 1);
    contact.position.x = lerp(0.3, 0, k);
    contact.position.z = 0.7 + lerp(0.32, 0.55, k);
    scene.updateMatrixWorld();
  }

  // place(s) の後の状態を描く
  function render(s) {
    grain.uniforms.get('uPhase').value = (((Math.round(s.t * 60) % 600) + 600) % 600) / 600;
    
    composer.render(1 / 60);
  }

  // 描画の細かさ ss（1920×1080 を 1 とした倍率）。内部の大きさだけ変える（CSS の大きさは窓で決まる）
  function setSs(v) {
    renderer.setPixelRatio(v);
    renderer.setSize(W, H, false);
    composer.setSize(W, H, false);
  }

  // 重い効果を軽くする段（0〜3）。土台の解像度より先にこれを軽くする。1：bloom を止める　2：影の地図を 1024　3：影の地図を 512
  let level = 0;
  const bloomUpdate = bloom.update;
  function setLevel(v) {
    level = v;
    const on = v < 1;
    bloom.blendMode.opacity.value = on ? 1 : 0;
    bloom.update = on ? bloomUpdate : () => {};
    const size = v >= 3 ? 512 : v >= 2 ? 1024 : 2048;
    if (key.shadow.mapSize.x !== size) {
      key.shadow.mapSize.setScalar(size);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    }
  }

  // GPU が扱える大きさと、ss・level の今の値。倍率 scale = 表示される物理ピクセル ÷ 内部の幅（1 ならぼやけない）
  const cap = Math.min(CAP, renderer.capabilities.maxTextureSize);
  const quality = () => {
    const el = renderer.domElement, r = el.getBoundingClientRect(), dpr = window.devicePixelRatio;
    return {
      ss: renderer.getPixelRatio(), dpr, level, cap,
      aa: { type: 'msaa', samples: composer.multisampling },
      canvasW: el.width, canvasH: el.height, cssW: r.width, cssH: r.height, scale: r.width * dpr / el.width,
    };
  };

  return {
    scene, camera, renderer, place, render, setSs, setLevel, quality, cap,
  };
}
