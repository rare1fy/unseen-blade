// Steam-grade stylized voxel/fresco water system:
//   - Organic domain-warped liquid wave normals (zero repetitive diagonal stripes) + subtle sealed vertex wave breathing
//   - True 2D shoreline distance field (128x128 chamfer SDF from stage terrain meshes + bounded-plane UV edge fallback)
//     -> Beer-Lambert shallow jade/malachite to deep lapis absorption + animated scalloped shore foam + gentle bank lap ripples
//   - Dual-layer cellular underwater caustics (brighter in shallow sunlit water, cool jade-silver at night)
//   - Real Three.js cast shadow preservation (bridges & walls cast shadows across caustics!) + shimmering fire/lantern point-light trails
//   - Sky-synced Fresnel reflection + soft-shouldered sparkle glints + animated concentric raindrop rings
//   - Dedicated modes: 'water' (canals/ponds/pits), 'flood' (Xiapi icy canals), 'river' (Yangtze currents), 'puddle' (wet stones), 'poison' (bubbling emerald mire)
// 100% WebGL1-safe & mobile fast-path safe (uWaterFast skips extra caustic/rain octaves on phones/WeChat).
import * as THREE from 'three';
import { CRAFTU } from './craft';

export type WaterKind = 'water' | 'flood' | 'river' | 'puddle' | 'poison';

const KIND_ID: Record<WaterKind, number> = {
  water: 0,
  flood: 1,
  river: 2,
  puddle: 3,
  poison: 4,
};

// Default 1x1 white fallback shore texture (dist = 1.0 = deep water when no shore map is bound yet)
const FALLBACK_SHORE = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();

/** Shared per-frame water environment uniforms updated from post.ts / show.ts. */
export const WATERU = {
  uWaterSkyCol: { value: new THREE.Color(0x567a8a) },
  uWaterDayK: { value: 0.45 },
  // Normalized stage key. Zero leaves locked screens on their authored glints.
  uWaterSun: { value: new THREE.Vector3() },
  uWaterRain: { value: 0.0 },
  uWaterFast: { value: 0.0 },
};

export function syncWaterUniforms(fogCol: THREE.Color, dayK: number, fast: boolean) {
  // Keep sky reflection tint in true linear HDR space (never add milky linear offsets that wash out water depth!)
  const s = WATERU.uWaterSkyCol.value;
  s.copy(fogCol);
  const boost = 0.72 + 0.38 * dayK;
  s.setRGB(
    Math.min(0.42, s.r * boost + 0.012 + 0.025 * dayK),
    Math.min(0.50, s.g * boost + 0.024 + 0.035 * dayK),
    Math.min(0.62, s.b * boost + 0.042 + 0.040 * dayK),
  );
  WATERU.uWaterDayK.value = dayK;
  WATERU.uWaterFast.value = fast ? 1 : 0;
}

export function setWaterWeather(weather: string | undefined) {
  WATERU.uWaterRain.value = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.72 : weather === 'snow' ? 0.18 : 0.0;
}

export interface WaterOpts {
  kind?: WaterKind;
  width?: number;
  depth?: number;
  /** World-space horizontal flow velocity (x, z) */
  flow?: [number, number];
  /** Override base opacity */
  opacity?: number;
}

export interface WaterMeshMeta {
  kind: WaterKind;
  width: number;
  depth: number;
  flow?: [number, number];
  shoreTex: { value: THREE.Texture };
  shoreRect: { value: THREE.Vector4 };
}

/** Tracks materials whose water shader (`onBeforeCompile` + live `THREE.Vector4`/`THREE.Texture` uniforms) is attached in this runtime.
 *  Materials deserialized from `.bin` stage packs via `MaterialLoader.parse(mat.toJSON())` carry plain-JSON `userData.waterMeta`
 *  without `onBeforeCompile` or `Vector4.prototype.set`, so they will NOT be in this WeakSet and must be re-attached on load. */
const LIVE_WATER_MATS = new WeakSet<THREE.Material>();

function isLiveWaterMat(mat: THREE.Material | undefined, meta: WaterMeshMeta | undefined): boolean {
  return !!mat && !!meta && LIVE_WATER_MATS.has(mat)
    && meta.shoreRect?.value instanceof THREE.Vector4
    && meta.shoreTex?.value instanceof THREE.Texture;
}

/** Attach the Steam-grade stylized water shader to any MeshStandardMaterial. WebGL1-safe. */
export function attachWater(mat: THREE.MeshStandardMaterial, opts: WaterOpts = {}): THREE.MeshStandardMaterial {
  const kind: WaterKind = opts.kind ?? 'water';
  const w = opts.width ?? 120;
  const d = opts.depth ?? 120;
  const flow: [number, number] = opts.flow ?? (kind === 'river' ? [0.42, 0.14] : kind === 'flood' ? [0.22, 0.10] : kind === 'poison' ? [0.05, 0.04] : [0.16, 0.12]);

  const uWaterSize = { value: new THREE.Vector2(w, d) };
  const uWaterFlow = { value: new THREE.Vector2(flow[0], flow[1]) };
  const uWaterKind = { value: KIND_ID[kind] };
  const uShoreTex = { value: FALLBACK_SHORE as THREE.Texture };
  const uShoreRect = { value: new THREE.Vector4(0, 0, 0, 0) }; // (x0, z0, invW, invD); invW <= 0 means no shore map

  mat.userData.waterMeta = { kind, width: w, depth: d, flow, shoreTex: uShoreTex, shoreRect: uShoreRect } satisfies WaterMeshMeta;
  LIVE_WATER_MATS.add(mat);
  if (kind === 'puddle') {
    mat.depthWrite = false;
  }

  mat.onBeforeCompile = sh => {
    sh.uniforms.uCraft = CRAFTU.uCraft;
    sh.uniforms.uPxPolish = CRAFTU.uPxPolish;
    sh.uniforms.uCraftTime = CRAFTU.uCraftTime;
    sh.uniforms.uWaterSkyCol = WATERU.uWaterSkyCol;
    sh.uniforms.uWaterSun = WATERU.uWaterSun;
    sh.uniforms.uWaterDayK = WATERU.uWaterDayK;
    sh.uniforms.uWaterRain = WATERU.uWaterRain;
    sh.uniforms.uWaterFast = WATERU.uWaterFast;
    sh.uniforms.uWaterSize = uWaterSize;
    sh.uniforms.uWaterFlow = uWaterFlow;
    sh.uniforms.uWaterKind = uWaterKind;
    sh.uniforms.uShoreTex = uShoreTex;
    sh.uniforms.uShoreRect = uShoreRect;

    sh.vertexShader = /* glsl */ `
      varying vec3 vWPos;
      varying vec2 vWaterUv;
      uniform float uCraftTime, uWaterKind;
      uniform vec2 uWaterSize;
    ` + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vWaterUv = uv;
      vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
      // Gentle physical wave undulation on open water/river (sealed to 0 at plane edges so stone embankments stay watertight!)
      float isBounded = step(uWaterSize.x, 42.0) * step(uWaterSize.y, 42.0);
      float eDistV = min(min(uv.x * uWaterSize.x, (1.0 - uv.x) * uWaterSize.x), min(uv.y * uWaterSize.y, (1.0 - uv.y) * uWaterSize.y));
      float edgeSeal = mix(1.0, smoothstep(0.05, 0.55, eDistV), isBounded);
      float amp = (uWaterKind > 2.5 && uWaterKind < 3.5) ? 0.0 : (uWaterKind > 1.5 && uWaterKind < 2.5) ? 0.032 : 0.016;
      float waveH = (sin(wp0.x * 1.45 + uCraftTime * 1.55) * cos(wp0.z * 1.25 - uCraftTime * 1.15)
                   + sin((wp0.x * 0.7 - wp0.z * 1.1) * 2.1 + uCraftTime * 2.05) * 0.45) * amp * edgeSeal;
      transformed.z += waveH; // PlaneGeometry is rotated -PI/2 around X, so local +Z is world +Y
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `);

    sh.fragmentShader = /* glsl */ `
      varying vec3 vWPos;
      varying vec2 vWaterUv;
      uniform float uCraft, uPxPolish, uCraftTime, uWaterDayK, uWaterRain, uWaterFast, uWaterKind;
      uniform vec3 uWaterSkyCol, uWaterSun;
      uniform vec2 uWaterSize, uWaterFlow;
      uniform sampler2D uShoreTex;
      uniform vec4 uShoreRect;

      float wHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      // Organic 2-octave liquid fBm (non-directional, zero zebra stripes!)
      float wFbm(vec2 p) {
        float v = wNoise(p) * 0.62;
        p = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.03 + vec2(13.7, 7.1);
        v += wNoise(p) * 0.38;
        return v;
      }
      // Crisp cellular/Voronoi underwater caustic web (WebGL1-safe 2-layer rotated interference)
      float wCaustic(vec2 p, float t) {
        vec2 p1 = p * 1.65 + vec2(t * 0.24, -t * 0.18);
        vec2 p2 = mat2(0.76, -0.65, 0.65, 0.76) * p * 2.15 + vec2(-t * 0.21, t * 0.27);
        float a = abs(wNoise(p1) * 2.0 - 1.0);
        float b = abs(wNoise(p2) * 2.0 - 1.0);
        float ridge = 1.0 - clamp(min(a, b) * 1.45 + abs(a - b) * 0.35, 0.0, 1.0);
        return pow(ridge, 3.2);
      }
      // Animated concentric raindrop ripple rings (returns ring highlight 0..1)
      float wRainRings(vec2 wp, float t) {
        vec2 g = wp * 1.05;
        vec2 cell = floor(g), f = fract(g);
        float rnd = wHash(cell);
        float phase = fract(t * (0.68 + 0.32 * rnd) + rnd * 6.2831);
        vec2 center = vec2(0.25 + 0.50 * wHash(cell + 17.3), 0.25 + 0.50 * wHash(cell + 43.1));
        float dist = length(f - center);
        float rad = phase * 0.46;
        float ring = exp(-pow((dist - rad) * 28.0, 2.0)) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
        return ring * step(0.42, rnd);
      }
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `{
      float t = uCraftTime;
      vec2 wp = vWPos.xz;
      vec2 flow = uWaterFlow;
      bool isPoison = uWaterKind > 3.5;
      bool isPuddle = uWaterKind > 2.5 && uWaterKind < 3.5;
      bool isRiver  = uWaterKind > 1.5 && uWaterKind < 2.5;
      bool isFlood  = uWaterKind > 0.5 && uWaterKind < 1.5;

      // 1. Compute physical shoreline distance (meters): exact UV edges for bounded canals + 256x256 terrain SDF for open rivers/floods & piers!
      float shoreDist = 2.4;
      float minDim = min(uWaterSize.x, uWaterSize.y);
      bool isNarrow = minDim < 2.8;
      if (uWaterSize.x < 42.0 && uWaterSize.y < 42.0) {
        float ex = min(vWaterUv.x * uWaterSize.x, (1.0 - vWaterUv.x) * uWaterSize.x);
        float ez = min(vWaterUv.y * uWaterSize.y, (1.0 - vWaterUv.y) * uWaterSize.y);
        shoreDist = min(shoreDist, min(ex, ez));
      }
      if (!isNarrow && uShoreRect.z > 0.0001) {
        vec2 suv = (wp - uShoreRect.xy) * uShoreRect.zw;
        if (suv.x > 0.01 && suv.x < 0.99 && suv.y > 0.01 && suv.y < 0.99) {
          float texDist = texture2D(uShoreTex, suv).r * 2.4;
          shoreDist = min(shoreDist, texDist);
        }
      }

      // Preserve Three.js real 3D lighting (bridge/wall cast shadows + dynamic burning-ship/lantern point-light glow!)
      vec3 baseAlb = max(diffuseColor.rgb, vec3(0.035));
      vec3 lightRatio = outgoingLight / baseAlb;
      float shadowLum = clamp(dot(lightRatio, vec3(0.299, 0.587, 0.114)), 0.22, 1.35);
      // Warm dynamic point-light reflection energy (lanterns, braziers, burning ships)
      vec3 warmLight = max(outgoingLight - diffuseColor.rgb * 0.72, vec3(0.0));
      float warmAmt = smoothstep(0.04, 0.35, warmLight.r - warmLight.b * 0.65);

      if (isPoison) {
        // ---- Toxic Emerald-Jade Alchemy Mire (北二 · 毒雾药坞) ----
        vec2 warp = vec2(wFbm(wp * 0.75 + t * 0.18), wFbm(wp * 0.75 - t * 0.14 + vec2(4.2, 9.1)));
        float swirl = wFbm(wp * 1.15 + warp * 1.4 - t * 0.22);
        float veins = pow(clamp(1.0 - abs(swirl * 2.0 - 1.0), 0.0, 1.0), 3.0);
        // Rising & bursting toxic bubble rings
        float b1 = wRainRings(wp * 1.35, t * 0.55);
        float b2 = uWaterFast > 0.5 ? 0.0 : wRainRings(wp * 2.1 + vec2(3.7, 1.9), t * 0.42 + 0.5);
        float bub = clamp(b1 + b2 * 0.75, 0.0, 1.0);
        float rimFoam = smoothstep(0.42, 0.02, shoreDist + (swirl - 0.5) * 0.16);
        vec3 deepMire = vec3(0.035, 0.14, 0.075);
        vec3 midMire  = vec3(0.09, 0.36, 0.17);
        vec3 glowMire = vec3(0.28, 0.78, 0.32);
        vec3 pCol = mix(deepMire, midMire, smoothstep(0.25, 0.78, swirl)) * (0.65 + 0.45 * shadowLum);
        pCol += glowMire * (veins * 0.42 + rimFoam * 0.45 + bub * 0.70);
        pCol += warmLight * 0.35;
        outgoingLight = min(pCol, vec3(0.95));
        diffuseColor.a = 0.94;
      } else if (isPuddle) {
        // ---- Glossy Ankle-Deep Wet Flagstone Puddle (下邳浅水洼) ----
        vec2 pN = wp * 2.6 + flow * t * 0.55;
        float r1 = wFbm(pN) - 0.5;
        float r2 = wFbm(pN * 1.45 - flow * t * 0.42 + vec2(5.1, 2.3)) - 0.5;
        float rainR = (uWaterFast < 0.5 && uWaterRain > 0.05) ? wRainRings(wp * 1.45, t) * uWaterRain : 0.0;
        vec3 wn = normalize(vec3((r1 + rainR * 0.35) * 0.18, 1.0, (r2 - rainR * 0.35) * 0.18));
        vec3 vDir = normalize(cameraPosition - vWPos);
        float fres = pow(1.0 - clamp(dot(wn, vDir), 0.0, 1.0), 2.1);
        vec3 lDir = normalize(vec3(-0.28, 0.82, 0.48));
        vec3 hDir = normalize(lDir + vDir);
        float spec = pow(max(dot(wn, hDir), 0.0), 64.0) * 0.55;
        float edgeLip = smoothstep(0.16, 0.0, shoreDist);
        vec3 pCol = mix(diffuseColor.rgb * 0.55, uWaterSkyCol * 0.92, clamp(0.25 + fres * 0.65, 0.0, 0.82));
        pCol *= (0.58 + 0.52 * shadowLum);
        pCol += vec3(0.76, 0.86, 0.94) * (spec + rainR * 0.32 + edgeLip * 0.14);
        pCol += warmLight * (0.45 + 0.8 * abs(r1));
        vec3 overP = max(pCol - vec3(0.86), vec3(0.0));
        outgoingLight = min(pCol, vec3(0.86)) + overP / (vec3(1.0) + overP * 4.0);
        diffuseColor.a = mix(0.28, 0.62, clamp(fres * 0.85 + rainR * 0.25 + edgeLip * 0.20, 0.0, 1.0));
      } else if (uCraft < 0.5 && uPxPolish > 0.5) {
        // ---- Upgraded Classic 2x Pixel-Art Water: shallow-deep bands + pixel shore foam + crisp drifting ripple dashes + bridge shadows ----
        vec2 cell = floor(wp / 0.07);
        float qt = floor(t * 4.0) / 4.0;
        float swell = wNoise(cell * 0.065 + flow * qt * 2.2) * 2.0 - 1.0;
        float depthK = smoothstep(0.05, 0.95, shoreDist);
        vec3 shallowPx = diffuseColor.rgb * vec3(1.18, 1.38, 1.30);
        vec3 deepPx    = diffuseColor.rgb * vec3(0.68, 0.80, 0.92);
        vec3 baseW = mix(shallowPx, deepPx, depthK) * (0.55 + 0.55 * shadowLum) * (swell < -0.25 ? 0.90 : swell > 0.35 ? 1.08 : 1.0);
        // Pixel-crisp scalloped shoreline foam along embankments
        float foamNoise = wNoise(cell * 0.22 + vec2(qt * 0.8, -qt * 0.5));
        float pxFoam = step(shoreDist, 0.16 + foamNoise * 0.10);
        float pxLap  = step(0.86, sin(shoreDist * 16.0 - qt * 3.0 + foamNoise * 4.0)) * step(shoreDist, 0.45) * step(0.14, shoreDist);
        // Staggered 1-voxel-tall horizontal ripple dashes on sparse rows
        float row = cell.y;
        float rHash = fract(sin(row * 78.233) * 43758.5453);
        float rowOn = step(0.66, rHash) * (1.0 - step(0.66, fract(sin((row - 1.0) * 78.233) * 43758.5453)));
        float drift = floor(t * 4.0) * (rHash > 0.83 ? 1.0 : -1.0);
        float rx = cell.x + floor(rHash * 29.0) + drift;
        float seg = floor(rx / 13.0);
        float lx = mod(rx, 13.0);
        float sHash = fract(sin(dot(vec2(seg, row), vec2(127.1, 311.7))) * 43758.5453);
        float dLen = 3.0 + floor(fract(sHash * 19.7) * 4.0);
        float dash = rowOn * step(0.54, sHash) * step(2.0, lx) * step(lx, 2.0 + dLen);
        float st = floor(t * 3.0);
        float tw = fract(sin(dot(vec2(seg + st * 0.41, row), vec2(269.5, 183.3))) * 43758.5453);
        float glint = dash * step(0.82, tw) * step(3.0, lx) * step(lx, 4.9);
        vec3 foamTint = mix(vec3(0.62, 0.74, 0.78), vec3(0.86, 0.88, 0.84), uWaterDayK);
        vec3 wCol = baseW * (1.0 + dash * 0.16) + vec3(0.04, 0.07, 0.10) * dash + vec3(0.18, 0.25, 0.32) * glint;
        wCol = mix(wCol, foamTint * (0.65 + 0.40 * shadowLum), clamp(pxFoam * 0.72 + pxLap * 0.34, 0.0, 0.78));
        wCol += warmLight * (0.45 + 0.65 * dash + 0.35 * max(swell, 0.0));
        vec3 over = max(wCol - vec3(0.84), vec3(0.0));
        outgoingLight = min(wCol, vec3(0.84)) + over / (vec3(1.0) + over * 4.5);
        diffuseColor.a = mix(0.82, 0.95, depthK);
      } else {
        // ---- Flagship Steam Stylized Water (敦煌壁画 / 国风版画 / HD-2D / 精致微缩) ----
        // 2. Domain-warped organic liquid wave height & normal (ZERO diagonal stripes!)
        float scale = isRiver ? 0.68 : isFlood ? 0.92 : 1.15;
        vec2 pA = wp * scale + flow * t * 1.15;
        vec2 pB = mat2(0.82, -0.57, 0.57, 0.82) * (wp * scale * 1.38) - flow * t * 0.82 + vec2(7.3, 3.1);
        float warpN = wNoise(wp * (scale * 0.55) + flow * t * 0.45);
        float hA = wFbm(pA + vec2(warpN * 0.85, -warpN * 0.65));
        float hB = wFbm(pB + vec2(-warpN * 0.65, warpN * 0.85));
        float wave = (hA * 0.58 + hB * 0.42);
        // Fine micro-shimmer wavelets for sparkling water texture
        float micro = wNoise(wp * 3.8 + flow * t * 2.2) - 0.5;
        // Analytical tangent perturbation from orthogonal shifted noise taps
        float nx = (wNoise(pA + vec2(0.18, 0.0)) - hA) * 1.35 + micro * 0.24;
        float nz = (wNoise(pB + vec2(0.0, 0.18)) - hB) * 1.35 - micro * 0.24;
        // Concentric raindrop ripple rings (Hideout rain, storms, light snow-melt droplets)
        float rainRip = 0.0;
        if (uWaterFast < 0.5 && uWaterRain > 0.05) {
          rainRip = (wRainRings(wp * 1.15, t) + wRainRings(wp * 1.65 + vec2(4.3, 2.7), t * 0.88 + 0.37) * 0.72) * uWaterRain;
          nx += rainRip * 0.35;
          nz -= rainRip * 0.35;
        }
        vec3 wn = normalize(vec3(nx * 0.44, 1.0, nz * 0.44));
        vec3 vDir = normalize(cameraPosition - vWPos);
        float ndv = clamp(dot(wn, vDir), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 2.9);

        // 3. True linear-space Beer-Lambert shallow-to-deep absorption (clear blue-jade shallows -> deep ink-lapis glass!)
        float fScale = clamp(minDim / 2.2, 0.30, 1.0);
        float depthT = smoothstep(0.03 * fScale, 0.85 * fScale + 0.12, shoreDist + (wave - 0.5) * 0.14 * fScale);
        vec3 baseTone = diffuseColor.rgb;
        // Linear-calibrated pigments (sRGB ~0.18/0.34/0.41 shallow teal-blue -> sRGB ~0.09/0.17/0.25 deep lapis water)
        vec3 shallowCol = mix(baseTone * vec3(0.68, 0.96, 1.12), vec3(0.022, 0.082, 0.122), 0.42);
        vec3 deepCol    = mix(baseTone * vec3(0.28, 0.42, 0.56), vec3(0.008, 0.026, 0.056), isRiver ? 0.55 : 0.42);
        vec3 bodyCol = mix(shallowCol, deepCol, depthT) * (0.84 + 0.32 * wave);

        // 4. Crisp linear-space cellular underwater caustics shimmering inside dark clear water (never chalky!)
        vec2 cUv = wp * (isRiver ? 0.55 : isNarrow ? 1.35 : 0.88) + wn.xz * 0.40;
        float caust = wCaustic(cUv, t);
        if (uWaterFast < 0.5) caust = max(caust, wCaustic(cUv * 1.42 + vec2(2.3, -1.7), -t * 0.78) * 0.65);
        float caustVis = (1.0 - depthT * 0.55) * (0.42 + 0.58 * uWaterDayK) * (isRiver ? 0.46 : 0.92);
        vec3 caustCol = mix(vec3(0.075, 0.185, 0.265), vec3(0.18, 0.30, 0.31), uWaterDayK);
        bodyCol += caustCol * caust * caustVis * 0.72;

        // 5. Apply real Three.js cast shadows (bridges, embankments, ships cast crisp dark shadows across the water!)
        bodyCol *= (0.42 + 0.68 * shadowLum);

        // 6. Sleek linear-space Fresnel sky reflection + crisp jewel-like sun/moon micro-sparkle glints
        vec3 skyRefl = mix(uWaterSkyCol * 0.72, uWaterSkyCol * 1.05, 0.35 + 0.65 * wave);
        vec3 wCol = mix(bodyCol, skyRefl, clamp(fres * (isFlood ? 0.38 : 0.34), 0.0, 0.42));
        vec3 lDir = uWaterSun.y > 0.0 ? uWaterSun : normalize(vec3(-0.30, 0.82, 0.48));
        vec3 hDir = normalize(lDir + vDir);
        float ndh = max(dot(wn, hDir), 0.0);
        float sparkle = pow(ndh, 84.0) * (0.45 + 0.55 * smoothstep(0.14, 0.44, micro)) * (0.42 + 0.58 * shadowLum);
        float broadSheen = pow(ndh, 18.0) * 0.045 * shadowLum;
        vec3 glintCol = mix(vec3(0.45, 0.62, 0.78), vec3(0.85, 0.78, 0.58), uWaterDayK);
        wCol += glintCol * (sparkle * 0.88 + broadSheen);

        // 7. Dynamic fire / lantern / burning-ship reflection shimmer dancing over the dark moving water!
        float fireRipple = 0.55 + 1.25 * smoothstep(0.36, 0.74, wave + micro * 0.45);
        wCol += warmLight * fireRipple * (0.60 + 0.60 * warmAmt);

        // 8. Delicate translucent shoreline foam lace + gentle bank lap ripple (linear-calibrated so it never turns opaque chalk!)
        float shoreN = wNoise(wp * (isNarrow ? 4.4 : 2.9) + flow * t * 0.9);
        float foamW = (0.13 + shoreN * 0.10) * fScale;
        float shoreBand = smoothstep(foamW, 0.01 * fScale, shoreDist);
        float foamLace = shoreBand * smoothstep(0.36, 0.78, shoreN + (1.0 - shoreDist / max(foamW, 0.04)) * 0.30);
        // Gentle breathing wave line lapping outward from the stone bank
        float lapMax = 0.42 * fScale;
        float lapWave = sin((shoreDist / max(fScale, 0.3)) * 18.0 - t * 2.3 + shoreN * 3.8);
        float lapLine = smoothstep(0.82, 0.96, lapWave) * smoothstep(lapMax, 0.09 * fScale, shoreDist) * smoothstep(0.03 * fScale, 0.11 * fScale, shoreDist);
        // Flowing river / flood current ribbons & subtle crest whitecaps
        float flowLine = 0.0;
        if (isRiver || isFlood) {
          vec2 fUv = vec2(dot(wp, normalize(flow + vec2(1e-4))), dot(wp, vec2(-flow.y, flow.x) / max(length(flow), 1e-4)));
          float streak = wNoise(vec2(fUv.x * 0.45 - t * 0.72, fUv.y * 2.4 + warpN * 1.4));
          flowLine = smoothstep(0.76, 0.93, streak) * (isRiver ? 0.22 : 0.12) * (0.4 + 0.6 * wave);
        }
        vec3 foamCol = mix(vec3(0.20, 0.31, 0.38), vec3(0.44, 0.48, 0.47), uWaterDayK) * (0.58 + 0.45 * shadowLum);
        float totalFoam = clamp(foamLace * 0.56 + lapLine * 0.26 + flowLine + rainRip * 0.34, 0.0, 0.68);
        wCol = mix(wCol, foamCol, totalFoam);

        // Soft highlight shoulder so water sparkles stay jewel-like without triggering bloom blowout
        vec3 over = max(wCol - vec3(0.86), vec3(0.0));
        outgoingLight = min(wCol, vec3(0.86)) + over / (vec3(1.0) + over * 4.5);
        diffuseColor.a = mix(0.76, 0.96, clamp(depthT * 0.72 + fres * 0.42 + totalFoam * 0.5, 0.0, 1.0));
      }
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `steamwater1_${kind}`;
  return mat;
}

/** Build a complete water mesh with appropriately subdivided PlaneGeometry + Steam stylized water shader. */
export function createWaterMesh(
  w: number,
  d: number,
  color: THREE.ColorRepresentation,
  opts: WaterOpts & { emissive?: THREE.ColorRepresentation; opacity?: number } = {},
): THREE.Mesh {
  const kind: WaterKind = opts.kind ?? 'water';
  // Subdivide planes enough for smooth sealed vertex wave breathing without inflating vertex counts
  const segX = kind === 'puddle' ? 1 : Math.max(1, Math.min(28, Math.round(w / 1.8)));
  const segZ = kind === 'puddle' ? 1 : Math.max(1, Math.min(28, Math.round(d / 1.8)));
  const col = new THREE.Color(color);
  const emissive = opts.emissive !== undefined ? new THREE.Color(opts.emissive) : col.clone().multiplyScalar(kind === 'poison' ? 0.45 : 0.18);
  const mat = attachWater(new THREE.MeshStandardMaterial({
    color: col,
    emissive,
    roughness: kind === 'puddle' ? 0.12 : 0.18,
    metalness: kind === 'puddle' ? 0.25 : 0.12,
    transparent: true,
    opacity: opts.opacity ?? (kind === 'puddle' ? 0.42 : kind === 'poison' ? 0.94 : 0.88),
    depthWrite: kind !== 'puddle',
  }), { ...opts, kind, width: w, depth: d });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d, segX, segZ), mat);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = kind === 'river' ? 1 : 2;
  m.receiveShadow = true;
  m.userData.waterKind = kind;
  return m;
}

/** Build ONE merged water mesh covering multiple horizontal rectangles (cuts 9-12 separate poison/water draw calls down to 1). */
export function createMergedWaterMesh(
  rects: ReadonlyArray<{ x0: number; z0: number; x1: number; z1: number }>,
  y: number,
  color: THREE.ColorRepresentation,
  opts: WaterOpts & { emissive?: THREE.ColorRepresentation; opacity?: number } = {},
): THREE.Mesh | null {
  if (!rects.length) return null;
  const kind: WaterKind = opts.kind ?? 'water';
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const r of rects) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    if (w <= 0.02 || d <= 0.02) continue;
    minX = Math.min(minX, r.x0); maxX = Math.max(maxX, r.x1);
    minZ = Math.min(minZ, r.z0); maxZ = Math.max(maxZ, r.z1);
    const sx = kind === 'puddle' ? 1 : Math.max(1, Math.min(14, Math.round(w / 1.8)));
    const sz = kind === 'puddle' ? 1 : Math.max(1, Math.min(14, Math.round(d / 1.8)));
    const base = pos.length / 3;
    for (let j = 0; j <= sz; j++) {
      const tz = j / sz, z = r.z0 + d * tz;
      for (let i = 0; i <= sx; i++) {
        const tx = i / sx, x = r.x0 + w * tx;
        // Build in local XY (x, -z, 0) with mesh.rotation.x = -PI/2 so attachWater's local-+Z wave displacement lifts world +Y!
        pos.push(x, -z, 0);
        nrm.push(0, 0, 1);
        uv.push(tx, 1 - tz);
      }
    }
    const row = sx + 1;
    for (let j = 0; j < sz; j++) {
      for (let i = 0; i < sx; i++) {
        const a = base + j * row + i;
        const b = a + 1;
        const c = a + row;
        const e = c + 1;
        idx.push(a, c, b, b, c, e);
      }
    }
  }
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const col = new THREE.Color(color);
  const emissive = opts.emissive !== undefined ? new THREE.Color(opts.emissive) : col.clone().multiplyScalar(kind === 'poison' ? 0.45 : 0.18);
  const mat = attachWater(new THREE.MeshStandardMaterial({
    color: col,
    emissive,
    roughness: kind === 'puddle' ? 0.12 : 0.18,
    metalness: kind === 'puddle' ? 0.25 : 0.12,
    transparent: true,
    opacity: opts.opacity ?? (kind === 'puddle' ? 0.42 : kind === 'poison' ? 0.94 : 0.88),
    depthWrite: kind !== 'puddle',
  }), { ...opts, kind, width: Math.max(1, maxX - minX), depth: Math.max(1, maxZ - minZ) });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = kind === 'river' ? 1 : 2;
  m.receiveShadow = true;
  m.userData.waterKind = kind;
  return m;
}

/**
 * Generate a lightweight 128x128 shoreline signed-distance DataTexture from the stage's solid terrain meshes
 * (anything rising above waterY - 0.08m: stone canal walls, bridge pilings, stepping stones, dock piers, ship hulls).
 * Runs once per stage load in < 1 ms and binds uShoreTex + uShoreRect onto all water meshes in `root`.
 */
export function bindStageWaterShoreMaps(root: THREE.Object3D, surfaces: THREE.Mesh[]) {
  const waters: Array<{ mesh: THREE.Mesh; meta: WaterMeshMeta; y: number }> = [];
  root.traverse(obj => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    let mat = m.material as THREE.MeshStandardMaterial | undefined;
    let meta = mat?.userData?.waterMeta as WaterMeshMeta | undefined;
    // Safety net: if a packed stage material carried serialized plain-JSON `waterMeta` without live uniforms, re-attach it first
    if (mat && meta && !isLiveWaterMat(mat, meta)) {
      upgradeUnpackedWaterMesh(m);
      mat = m.material as THREE.MeshStandardMaterial | undefined;
      meta = mat?.userData?.waterMeta as WaterMeshMeta | undefined;
    }
    if (meta && meta.kind !== 'puddle' && isLiveWaterMat(mat, meta)) {
      waters.push({ mesh: m, meta, y: m.position.y });
    }
  });
  if (!waters.length || !surfaces.length) return;

  // Compute world XZ bounds covering at least [-34, 34] and auto-expanding for wider valley rivers (e.g. Hideout East Waterway x=27..44)
  const N = 256;
  let x0 = -34, x1 = 34, z0 = -34, z1 = 34;
  for (const w of waters) {
    const hw = (w.meta.width || 0) * 0.5 + 2;
    const hd = (w.meta.depth || 0) * 0.5 + 2;
    x0 = Math.min(x0, Math.max(-56, Math.floor(w.mesh.position.x - hw)));
    x1 = Math.max(x1, Math.min(56, Math.ceil(w.mesh.position.x + hw)));
    z0 = Math.min(z0, Math.max(-56, Math.floor(w.mesh.position.z - hd)));
    z1 = Math.max(z1, Math.min(56, Math.ceil(w.mesh.position.z + hd)));
  }
  const span = Math.max(x1 - x0, z1 - z0);
  const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
  x0 = cx - span * 0.5; x1 = cx + span * 0.5;
  z0 = cz - span * 0.5; z1 = cz + span * 0.5;
  const invW = 1 / (x1 - x0), invD = 1 / (z1 - z0);
  const cellM = (x1 - x0) / N;

  // Use highest canal/river waterY (typically -0.56 .. -0.05) as solid embankment threshold
  let waterY = waters[0].y;
  for (let i = 1; i < waters.length; i++) waterY = Math.max(waterY, waters[i].y);
  const solidY = waterY - 0.04;

  // 1. Rasterize solid terrain vertices/quads above water surface into boolean occupancy grid
  const dist = new Float32Array(N * N);
  dist.fill(999);
  const mark = (wx: number, wz: number) => {
    const gx = Math.floor((wx - x0) * invW * N);
    const gz = Math.floor((wz - z0) * invD * N);
    if (gx >= 0 && gx < N && gz >= 0 && gz < N) dist[gz * N + gx] = 0;
  };
  const v = new THREE.Vector3();
  for (let si = 0; si < surfaces.length; si++) {
    const mesh = surfaces[si];
    if (!mesh.visible) continue;
    const pos = mesh.geometry?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    mesh.updateWorldMatrix(true, false);
    const matW = mesh.matrixWorld;
    const idx = mesh.geometry.getIndex();
    if (idx && idx.count >= 3) {
      // Sample triangle vertices + centroids & edge midpoints so wide merged floor quads fill every solid texel cleanly
      const arr = idx.array;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let i = 0; i < arr.length; i += 3) {
        a.fromBufferAttribute(pos, arr[i]).applyMatrix4(matW);
        b.fromBufferAttribute(pos, arr[i + 1]).applyMatrix4(matW);
        c.fromBufferAttribute(pos, arr[i + 2]).applyMatrix4(matW);
        const minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y);
        // Only rasterize geometry intersecting the actual waterline band [waterY - 0.16 .. waterY + 0.18]
        // so canal walls, bridge pilings, stepping stones & ship hulls get exact shore foam, while overhead bridge decks & deep riverbeds do NOT!
        if (maxY < solidY - 0.12 || minY > waterY + 0.18) continue;
        const minX = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - x0) * invW * N));
        const maxX = Math.min(N - 1, Math.floor((Math.max(a.x, b.x, c.x) - x0) * invW * N));
        const minZ = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - z0) * invD * N));
        const maxZ = Math.min(N - 1, Math.floor((Math.max(a.z, b.z, c.z) - z0) * invD * N));
        if (maxX < minX || maxZ < minZ) continue;
        // Cap huge degenerate triangles; fill bounding rect for axis-aligned voxel quads cleanly
        if ((maxX - minX) * (maxZ - minZ) <= 900) {
          for (let gz = minZ; gz <= maxZ; gz++) {
            const row = gz * N;
            for (let gx = minX; gx <= maxX; gx++) dist[row + gx] = 0;
          }
        } else {
          mark(a.x, a.z); mark(b.x, b.z); mark(c.x, c.z);
        }
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(matW);
        if (v.y >= solidY && v.y <= waterY + 1.35) mark(v.x, v.z);
      }
    }
  }

  // 2. Fast 2-pass chamfer distance transform (O(N^2), ~0.15ms)
  const ortho = cellM, diag = cellM * 1.4142;
  for (let z = 0; z < N; z++) {
    const row = z * N;
    for (let x = 0; x < N; x++) {
      let d = dist[row + x];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[row + x - 1] + ortho);
      if (z > 0) {
        d = Math.min(d, dist[row - N + x] + ortho);
        if (x > 0) d = Math.min(d, dist[row - N + x - 1] + diag);
        if (x < N - 1) d = Math.min(d, dist[row - N + x + 1] + diag);
      }
      dist[row + x] = d;
    }
  }
  for (let z = N - 1; z >= 0; z--) {
    const row = z * N;
    for (let x = N - 1; x >= 0; x--) {
      let d = dist[row + x];
      if (d === 0) continue;
      if (x < N - 1) d = Math.min(d, dist[row + x + 1] + ortho);
      if (z < N - 1) {
        d = Math.min(d, dist[row + N + x] + ortho);
        if (x > 0) d = Math.min(d, dist[row + N + x - 1] + diag);
        if (x < N - 1) d = Math.min(d, dist[row + N + x + 1] + diag);
      }
      dist[row + x] = d;
    }
  }

  // 3. Encode into 128x128 RGBA DataTexture (max range = 2.4m)
  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const b = Math.max(0, Math.min(255, Math.round((dist[i] / 2.4) * 255)));
    rgba[i * 4] = b; rgba[i * 4 + 1] = b; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  for (const w of waters) {
    if (w.meta.shoreTex) w.meta.shoreTex.value = tex;
    if (w.meta.shoreRect?.value && typeof w.meta.shoreRect.value.set === 'function') {
      w.meta.shoreRect.value.set(x0, z0, invW, invD);
    } else if (w.meta.shoreRect) {
      w.meta.shoreRect.value = new THREE.Vector4(x0, z0, invW, invD);
    }
  }
  // Attach for automatic cleanup when stage disposes
  root.userData.waterShoreTex = tex;
}

/**
 * Auto-upgrade / re-hydrate unpacked water meshes from pre-baked `.bin` stage packs so Steam/WeChat rooms
 * always get the live stylized water shader & real `THREE.Vector4`/`THREE.Texture` uniforms
 * (handles both legacy `.bin` packs without `waterMeta` and newer `.bin` packs whose `mat.toJSON()` serialized plain `waterMeta`).
 */
export function upgradeUnpackedWaterMesh(mesh: THREE.Mesh): boolean {
  const mat = mesh.material as (THREE.MeshStandardMaterial & THREE.MeshLambertMaterial) | undefined;
  if (!mat) return false;
  const savedMeta = mat.userData?.waterMeta as Partial<WaterMeshMeta> | undefined;
  if (isLiveWaterMat(mat, savedMeta as WaterMeshMeta | undefined)) return false;

  const pos = mesh.geometry?.getAttribute('position') as THREE.BufferAttribute | undefined;
  let w = typeof savedMeta?.width === 'number' && Number.isFinite(savedMeta.width) ? savedMeta.width : 0;
  let d = typeof savedMeta?.depth === 'number' && Number.isFinite(savedMeta.depth) ? savedMeta.depth : 0;
  if ((w <= 0 || d <= 0) && pos) {
    const bb = new THREE.Box3().setFromBufferAttribute(pos);
    w = Math.max(0.1, (bb.max.x - bb.min.x) * Math.abs(mesh.scale.x));
    d = Math.max(0.1, (bb.max.y - bb.min.y) * Math.abs(mesh.scale.y));
  }

  let kind: WaterKind;
  let flow: [number, number] | undefined;
  if (savedMeta && typeof savedMeta.kind === 'string' && savedMeta.kind in KIND_ID) {
    kind = savedMeta.kind as WaterKind;
    if (Array.isArray(savedMeta.flow) && savedMeta.flow.length === 2
      && typeof savedMeta.flow[0] === 'number' && typeof savedMeta.flow[1] === 'number') {
      flow = [savedMeta.flow[0], savedMeta.flow[1]];
    }
  } else {
    // Detect horizontal water planes: rotated -PI/2 around X, PlaneGeometry/flat quad at y <= 0.03, renderOrder 1 or 2
    const isFlatPlane = Math.abs(mesh.rotation.x + Math.PI / 2) < 0.08 && mesh.position.y <= 0.03 && mesh.position.y >= -0.70 && mesh.renderOrder >= 1;
    if (!isFlatPlane) return false;
    // Ignore tiny decals or opaque ground beds below -0.70m
    if (w < 0.35 || d < 0.35) return false;
    const col0 = mat.color?.clone() ?? new THREE.Color(0x2a4452);
    const isGreenPoison = col0.g > col0.r * 1.4 && col0.g > col0.b * 1.25;
    const isPuddle0 = mesh.position.y > -0.02 && mat.transparent && mat.opacity < 0.6;
    const isRiver = mesh.renderOrder === 1 && w >= 60 && d >= 60;
    const isFlood = !isRiver && w >= 60 && d >= 60;
    kind = isGreenPoison ? 'poison' : isPuddle0 ? 'puddle' : isRiver ? 'river' : isFlood ? 'flood' : 'water';
  }

  const col = mat.color?.clone() ?? new THREE.Color(0x2a4452);
  const isPuddle = kind === 'puddle';
  const isPoison = kind === 'poison';
  // Upgrade MeshLambertMaterial -> MeshStandardMaterial so full lighting + shadow + specular pipeline works cleanly
  const std = mat.isMeshStandardMaterial
    ? mat
    : new THREE.MeshStandardMaterial({
        color: col,
        emissive: mat.emissive?.clone() ?? col.clone().multiplyScalar(isPoison ? 0.45 : 0.18),
        roughness: isPuddle ? 0.12 : 0.18,
        metalness: isPuddle ? 0.25 : 0.12,
        transparent: true,
        opacity: isPuddle ? 0.42 : isPoison ? 0.94 : 0.88,
        depthWrite: !isPuddle,
      });
  attachWater(std, { kind, width: w || 120, depth: d || 120, flow });
  mesh.material = std;
  mesh.receiveShadow = true;
  return true;
}
