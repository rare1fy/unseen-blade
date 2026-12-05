// 分层像素天空盒 + 3D 体素云环（任务六 · 低机位天空与远景，WebGL1 / ES2015 兼容）：
//  1. 天空穹顶：5–6 条硬台阶像素色带（带一像素棋盘抖动接缝，绝无光滑渐变），地平线一带最亮 / 最暖（或最红）；
//  2. 日 / 月：切空间像素网格对齐的像素圆月（带两级硬台阶晕圈）或方块 / 八角像素日（风沙阴天为暗方日）；
//  3. 夜景星点：稀疏固定像素星点，极慢呼吸，不闪成一片，被云层与月晕自然遮挡；
//  4. 天空像素云带 + 3D 体素云环（28 朵横平竖直叠块体素云，单 Draw Call、约 650 三角面，远近两层缓慢横飘，云底吃地平线光）；
//  5. 完全保留旧 uniform 名（uTime / uTop / uMid / uHor / uMoonDir / uMoonCol / uTint），兼容 opening.ts / title.ts / styleRig.ts / stage.ts。
import * as THREE from 'three';
import { scene, camera, V3, onUpdate } from '../engine/world';

export interface SkyStyle {
  /** Brightest / reddest / warmest strip right on the horizon (0°..4.5°) */
  horGlow?: number;
  /** Color below horizon (seals any crack under far ridges) */
  groundCol?: number;
  /** Cloud body color (sides / upper tiers) */
  cloudCol?: number;
  /** Cloud top highlight color (3D voxel cloud roofs) */
  cloudTop?: number;
  /** Cloud underside color catching the horizon glow */
  cloudLit?: number;
  /** 0 = no stars, 0.3..1.0 = sparse crisp pixel stars (night only) */
  stars?: number;
  /** 0..1: 0.25 thin wispy bars, 0.55 layered evening clouds, 0.85 heavy overcast low deck */
  cloudCover?: number;
  /** Angular radius (rad) of the pixel sun/moon disc (0 = hidden, typical 0.036..0.056) */
  discSize?: number;
  /** 'moon' = pixel circle + 2-step halo; 'sun' = bevelled pixel sun; 'haze' = dim square sun; 'none' = hidden */
  discKind?: 'moon' | 'sun' | 'haze' | 'none';
  /** 0..1: heavy dark soot smoke canopy pressing down from upper sky (Luoyang burning night) */
  smokeCanopy?: number;
  /** Azimuth (rad, 0 = North, +PI/2 = East, -PI/2 = West) where horizon glow intensifies */
  glowAz?: number;
  /** 0 = uniform 360° horizon band; 0.3..0.9 = boosted focal glow toward glowAz */
  glowFocus?: number;
  /** 0..1: visibility scale of the 3D voxel cloud ring (default 1) */
  voxClouds?: number;
  /** Cloud drift speed multiplier (default 1) */
  drift?: number;
}

export interface SkyMoodInput {
  bg: number;
  fog: number;
  skyTop?: number;
  skyMid?: number;
  skyHor?: number;
  skyDisc?: [number, number, number];
  skyDiscCol?: [number, number, number];
  skyStyle?: SkyStyle;
  earth?: number[];
}

export interface SkyRig {
  dome: THREE.Mesh;
  domeMat: THREE.ShaderMaterial;
  clouds: THREE.Mesh;
  cloudMat: THREE.ShaderMaterial;
  setVisible(on: boolean): void;
  apply(md: SkyMoodInput, to?: SkyMoodInput, k?: number): void;
}

const D_TOP = 0x0a0a1e;
const D_MID = 0x26204a;
const D_HOR = 0x5a4a78;
const D_DISC: [number, number, number] = [-0.25, 0.26, -1];
const D_DCOL: [number, number, number] = [1.05, 1.02, 1.15];

function mixHex(a: number, b: number, k: number): number {
  const t = Math.max(0, Math.min(1, k));
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

function lumaHex(c: number): number {
  return (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
}

function liftHex(c: number, mul: number, add = 0): number {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * mul + add)));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

/** Derive sensible pixel-sky defaults from any Mood even if skyStyle isn't authored explicitly. */
export function resolveSkyStyle(md: SkyMoodInput): Required<SkyStyle> {
  const top = md.skyTop ?? D_TOP;
  const mid = md.skyMid ?? D_MID;
  const hor = md.skyHor ?? D_HOR;
  const topL = lumaHex(top);
  const horL = lumaHex(hor);
  const hr = ((hor >> 16) & 255) / 255;
  const hb = (hor & 255) / 255;
  const isNight = topL < 0.16;
  const isWarm = hr - hb > 0.14;
  const isOvercast = !isNight && !isWarm && horL > 0.35 && horL < 0.72 && Math.abs(hr - hb) < 0.12;
  const s = md.skyStyle ?? {};

  const discKind: Required<SkyStyle>['discKind'] =
    s.discKind ?? (isOvercast ? 'haze' : isNight ? 'moon' : 'sun');
  const defaultGlow = isWarm
    ? liftHex(mixHex(hor, 0xffaa52, 0.35), 1.12, 12)
    : isNight
      ? liftHex(hor, 1.24, 14)
      : liftHex(mixHex(hor, 0xf6eed8, 0.28), 1.08, 8);
  const defaultCloudCol = isNight
    ? mixHex(mid, top, 0.45)
    : isOvercast
      ? mixHex(mid, 0x8e969e, 0.35)
      : mixHex(mid, hor, 0.32);
  const defaultCloudTop = isNight
    ? liftHex(defaultCloudCol, 1.28, 10)
    : liftHex(mixHex(defaultCloudCol, 0xfff0dc, isWarm ? 0.35 : 0.45), 1.12, 8);
  const defaultCloudLit = mixHex(defaultCloudCol, s.horGlow ?? defaultGlow, isWarm ? 0.72 : 0.56);

  return {
    horGlow: s.horGlow ?? defaultGlow,
    groundCol: s.groundCol ?? (md.earth?.[0] ?? mixHex(md.fog, md.bg, 0.5)),
    cloudCol: s.cloudCol ?? defaultCloudCol,
    cloudTop: s.cloudTop ?? defaultCloudTop,
    cloudLit: s.cloudLit ?? defaultCloudLit,
    stars: s.stars ?? (isNight && !isOvercast ? 0.75 : 0),
    cloudCover: s.cloudCover ?? (isOvercast ? 0.82 : isNight ? 0.42 : 0.48),
    discSize: s.discSize ?? (discKind === 'none' ? 0 : discKind === 'haze' ? 0.032 : isNight ? 0.034 : 0.038),
    discKind,
    smokeCanopy: s.smokeCanopy ?? 0,
    glowAz: s.glowAz ?? 0,
    glowFocus: s.glowFocus ?? (isWarm ? 0.35 : 0.12),
    voxClouds: s.voxClouds ?? 1,
    drift: s.drift ?? 1,
  };
}

const DISC_KIND_NUM: Record<Required<SkyStyle>['discKind'], number> = {
  moon: 0,
  sun: 1,
  haze: 2,
  none: 3,
};

const SKY_VS = `
varying vec3 vDir;
varying vec3 vClip;
void main() {
  vDir = normalize(position);
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vClip = vec3(clip.x, clip.y, clip.w);
  gl_Position = clip;
}
`;

// Pure WebGL1 (GLSL ES 1.00) crisp pixel-art banded sky dome shader.
// Zero smooth gradients across sky bands; crisp 1-pixel Bayer dither seams only.
// Sky bands and 2D pixel cloud layers are evaluated on flat screen-horizontal elevation
// (camera pitch + screen vertical ray angle) so every horizon band stays razor-straight
// horizontally at any camera pitch/FOV without concentric dome-ceiling arcs, while the
// Sun/Moon and stars remain anchored to true 3D world directions.
// Note: opening.ts / title.ts multiply uTop/uMid/uHor/uMoonCol by 1/K and set uTint=K to suppress stars;
// we also apply uTint uniformly at the end and scale stars inversely when uTint.r < 0.1 so both mechanisms work cleanly.
const SKY_FS = `
precision highp float;
uniform float uTime;
uniform vec3 uTop, uMid, uHor, uHorGlow, uGroundCol, uCloudCol, uCloudLit, uMoonDir, uMoonCol, uTint;
uniform vec4 uSkyCfg;   // x: stars, y: cloudCover, z: discSize, w: discKind (0=moon,1=sun,2=haze,3=none)
uniform vec4 uSkyExtra; // x: smokeCanopy, y: glowAz, z: glowFocus, w: drift
uniform vec4 uSkyCam;   // x: camPitch (rad), y: camYaw (rad), z: projScaleY, w: projOffY
uniform vec2 uSkyCamX;  // x: projScaleX, y: projOffX
varying vec3 vDir;
varying vec3 vClip;

float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Evaluate one stepped rectangular pixel cloud deck along quantized (az, y).
// Returns vec3(inCloud, isBottomLit, isTopRim).
vec3 cloudDeck(float az, float y, float yBase, float maxH, float freq, float drift, float cover, float seed) {
  if (cover < 0.04 || y < yBase || y > yBase + maxH) return vec3(0.0);
  float u = (az + uTime * drift) * freq;
  float seg = floor(u);
  float fracU = fract(u);
  float r0 = h1(seg + seed);
  float r1 = h1(floor(u * 0.5) + seed * 3.1 + 17.0);
  float r2 = h1(floor(u * 2.0) + seed * 5.7 + 41.0);
  // Broad horizontal span test: higher cover -> nearly continuous low deck
  float thresh = 1.0 - clamp(cover, 0.0, 0.96);
  float present = step(thresh, r0 * 0.62 + r1 * 0.38);
  if (present < 0.5) return vec3(0.0);

  // Horizontal rectangular cloud bar with 3 discrete stepped tiers (flat bottom, blocky castle-top)
  float inset = (1.0 - clamp(cover, 0.15, 0.92)) * 0.24;
  if (fracU < inset || fracU > 1.0 - inset) return vec3(0.0);

  float hTier1 = maxH * (0.28 + 0.16 * r1);
  float hTier2 = maxH * (0.56 + 0.22 * r0);
  float hTier3 = maxH * (0.80 + 0.20 * r2);

  float edgeDist = min(fracU - inset, (1.0 - inset) - fracU) / max(0.001, 0.5 - inset);
  float h = hTier1;
  if (edgeDist > 0.24 && r0 > 0.30) h = hTier2;
  if (edgeDist > 0.54 && r2 > 0.42) h = hTier3;

  // Snap cloud height to crisp pixel steps (280 vertical grid rows per hemisphere)
  float rowH = 1.0 / 280.0;
  float topY = yBase + floor(h / rowH + 0.5) * rowH;
  if (y > topY) return vec3(0.0);

  float isBot = step(y, yBase + rowH * 2.2);
  float isTop = step(topY - rowH * 1.6, y);
  return vec3(1.0, isBot, isTop);
}

void main() {
  vec3 d = normalize(vDir);
  float azWorld = atan(d.x, -d.z); // 0 = North, +PI/2 = East, -PI/2 = West
  float elWorld = asin(clamp(d.y, -1.0, 1.0));

  // Flat screen-horizontal elevation & screen-vertical azimuth anchored to camera pitch/yaw:
  // At elFlat = 0 this matches the true 3D horizon (d.y = 0) across the entire screen width,
  // while every elevated color band and stepped cloud bar stays strictly horizontal & vertical!
  vec2 ndc = vClip.xy / max(vClip.z, 1e-5);
  float yView = (ndc.y + uSkyCam.w) / max(uSkyCam.z, 0.05);
  float xView = (ndc.x + uSkyCamX.y) / max(uSkyCamX.x, 0.05);
  float elFlat = clamp(uSkyCam.x + atan(yView), -1.5707963, 1.5707963);
  float azFlat = uSkyCam.y + atan(xView);

  // Crisp fine pixel-art angular grid (280 rows horizon->zenith, 1024 cols around 360 deg)
  // Matches the game's 2x pixel-voxel density cleanly with zero giant chunky blocks
  const float GY = 280.0;
  const float GX = 1024.0;
  float qy = floor(elFlat / 1.5707963 * GY);
  float qx = floor((azFlat / 6.2831853 + 0.5) * GX);
  float y = (qy + 0.5) / GY;
  float qAz = ((qx + 0.5) / GX - 0.5) * 6.2831853;
  float checker = mod(qx + qy, 2.0);
  float rowH = 1.0 / GY;

  // 1. Directional horizon focus (concentrates fire/sunset glow toward glowAz while wrapping full 360)
  float azDiff = abs(atan(sin(qAz - uSkyExtra.y), cos(qAz - uSkyExtra.y)));
  float focusBand = step(azDiff, 1.30) * 0.5 + step(azDiff, 0.68) * 0.5;
  float glowK = mix(1.0, 0.52 + 0.68 * focusBand, clamp(uSkyExtra.z, 0.0, 1.0));
  vec3 horGlow = mix(uHor, uHorGlow, glowK);

  // 2. Six hard-stepped horizontal color bands (clean razor-sharp horizontal steps with delicate 1-pixel Bayer seam)
  vec3 b0 = horGlow;
  vec3 b1 = uHor;
  vec3 b2 = mix(uHor, uMid, 0.48);
  vec3 b3 = uMid;
  vec3 b4 = mix(uMid, uTop, 0.56);
  vec3 b5 = uTop;

  vec3 col = uGroundCol;
  if (y >= -0.015) {
    float e0 = 0.044, e1 = 0.104, e2 = 0.188, e3 = 0.305, e4 = 0.465;
    float dth = rowH * 0.55 * (checker - 0.5);
    float yy = y + dth;
    if (yy < e0) col = b0;
    else if (yy < e1) col = b1;
    else if (yy < e2) col = b2;
    else if (yy < e3) col = b3;
    else if (yy < e4) col = b4;
    else col = b5;
  }

  // 3. Sparse crisp pixel stars (world-anchored night stars, calm breathing, never noisy twinkle)
  float starMask = 0.0;
  float starCfg = uSkyCfg.x;
  if (starCfg > 0.01 && y > 0.115 && uTint.r > 0.1) {
    float sqx = floor((azWorld / 6.2831853 + 0.5) * GX);
    float sqy = floor(elWorld / 1.5707963 * GY);
    float cellX = mod(sqx, 4.0);
    float cellY = mod(sqy, 4.0);
    if (cellX < 1.0 && cellY < 1.0) {
      vec2 sc = floor(vec2(sqx * 0.25, sqy * 0.25));
      float s = h2(sc);
      float cut = 1.0 - 0.014 * starCfg;
      if (s > cut) {
        float tier = step(1.0 - 0.004 * starCfg, s);
        float pulse = 0.85 + 0.15 * sin(uTime * 0.85 + s * 62.83);
        float altFade = step(0.15, y) * 0.45 + 0.55;
        starMask = (0.42 + 0.52 * tier) * pulse * altFade;
        vec3 starCol = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.96, 0.86), tier);
        col = mix(col, starCol, clamp(starMask, 0.0, 0.88));
      }
    }
  }

  // 4. Pixel-art Sun / Moon disc + 2-step hard halo rings
  float discR = uSkyCfg.z;
  float discKind = uSkyCfg.w;
  if (discR > 0.002 && discKind < 2.5 && y >= -0.005) {
    vec3 mDir = normalize(uMoonDir);
    float md = dot(d, mDir);
    if (md > 0.55) {
      vec3 upRef = abs(mDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 mRight = normalize(cross(upRef, mDir));
      vec3 mUp = cross(mDir, mRight);
      float tx = dot(d, mRight);
      float ty = dot(d, mUp);
      // Quantize tangent plane to crisp ~13x13 pixel-art disc grid
      float cell = discR / 6.5;
      vec2 qp = (floor(vec2(tx, ty) / cell) + 0.5) * cell;
      float rPix = length(qp);
      float rBox = max(abs(qp.x), abs(qp.y));
      float rOct = max(rBox, (abs(qp.x) + abs(qp.y)) * 0.76);
      float dist = discKind < 0.5 ? rPix : (discKind < 1.5 ? rOct : rBox);

      // Two hard stepped halo rings (zero smooth gradient!)
      float haloStrength = discKind > 1.5 ? 0.50 : 0.92;
      if (dist < discR * 2.25) {
        col = mix(col, uMoonCol * 0.68, 0.11 * haloStrength);
      }
      if (dist < discR * 1.52) {
        col = mix(col, uMoonCol * 0.84, 0.22 * haloStrength);
      }
      if (dist <= discR) {
        // Core pixel disc with subtle 1-pixel rim step
        float rim = step(discR - cell * 1.15, dist);
        vec3 core = uMoonCol * (discKind > 1.5 ? 0.90 : 1.04);
        vec3 rimC = uMoonCol * (discKind > 1.5 ? 0.74 : 0.88);
        col = mix(core, rimC, rim);
        // Subtle 2-step moon mare texture for pixel moon
        if (discKind < 0.5) {
          float mare = step(0.66, h2(floor(qp / cell * 0.5) + vec2(3.0, 7.0))) * (1.0 - rim);
          col = mix(col, col * 0.88, mare * 0.65);
        }
      }
    }
  }

  // 5. Two-tier stepped pixel clouds on the sky dome (bottom row catches horizon glow!)
  float cover = uSkyCfg.y;
  float driftMul = uSkyExtra.w;
  if (cover > 0.04 && y >= 0.03) {
    // Tier A: Far low stratus ribbon hugging above the horizon silhouettes
    vec3 cFar = cloudDeck(qAz, y, 0.068, 0.056, 4.6, 0.0020 * driftMul, cover * 0.90, 11.3);
    if (cFar.x > 0.5) {
      vec3 cc = mix(uCloudCol, uCloudLit, cFar.y * 0.82);
      cc = mix(cc, mix(uCloudCol, horGlow, 0.30), cFar.z * 0.30);
      col = cc;
    }
    // Tier B: Higher broader cloud deck (forms continuous brooding ceiling when cover >= 0.72)
    vec3 cHigh = cloudDeck(qAz, y, 0.145, 0.110, 2.9, 0.0038 * driftMul, cover, 37.9);
    if (cHigh.x > 0.5) {
      vec3 cc = mix(uCloudCol, uCloudLit, cHigh.y * 0.74);
      cc = mix(cc, mix(uCloudCol, uMoonCol * 0.60, 0.22), cHigh.z * 0.26);
      col = cc;
    }
    // Extra overcast top ceiling band (subtle dark brooding underside, zero bright curved stripe!)
    if (cover > 0.68) {
      vec3 cTop = cloudDeck(qAz, y, 0.255, 0.165, 2.2, -0.0024 * driftMul, (cover - 0.50) * 1.45, 73.1);
      if (cTop.x > 0.5) {
        vec3 baseTop = mix(uCloudCol, uTop, 0.36);
        vec3 cc = mix(baseTop, uCloudCol, cTop.y * 0.45);
        col = cc;
      }
    }
  }

  // 6. Overhanging soot smoke canopy (Luoyang burning night: heavy black smoke pressed down over red horizon)
  float smokeAmt = uSkyExtra.x;
  if (smokeAmt > 0.01 && y > 0.12) {
    vec3 smk = cloudDeck(qAz, y, 0.140, 0.25, 2.6, 0.0048 * driftMul, 0.54 + smokeAmt * 0.36, 91.7);
    if (smk.x > 0.5) {
      vec3 soot = uTop * 0.52;
      vec3 emberUnder = mix(soot, horGlow * 0.92, 0.72);
      col = mix(col, mix(soot, emberUnder, smk.y), smokeAmt * 0.92);
    }
  }

  gl_FragColor = vec4(col * uTint, 1.0);
}
`;

// ------------------------------------------------------------------ 3D Voxel Cloud Rows (single merged draw call)
// Staggered distant axis-aligned horizontal rows (no circular ring overhead!) that drift rigidly along their row axis.
const CLOUD_VS = `
attribute float aKind;      // 0 = top, 1 = side, 2 = bottom-lit
attribute float aLayer;     // 0 = front row, 0.5 = mid row, 1 = far row
attribute vec2 aDriftMeta;  // x = cloud center along drift axis, y = +halfSpan (drift X) or -halfSpan (drift Z)
uniform float uDrift;
varying float vKind;
varying float vLayer;
void main() {
  vKind = aKind;
  vLayer = aLayer;
  vec3 p = position;
  float span = abs(aDriftMeta.y);
  if (span > 1.0) {
    float spd = 1.0 - 0.30 * aLayer;
    float rawC = aDriftMeta.x + uDrift * spd;
    float wrappedC = mod(rawC + span, span * 2.0) - span;
    float delta = wrappedC - aDriftMeta.x;
    if (aDriftMeta.y > 0.0) p.x += delta;
    else p.z += delta;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const CLOUD_FS = `
precision mediump float;
uniform vec3 uCloudTop, uCloudSide, uCloudBot, uTint;
varying float vKind;
varying float vLayer;
void main() {
  vec3 c = vKind < 0.5 ? uCloudTop : (vKind < 1.5 ? uCloudSide : uCloudBot);
  // Far rows blend slightly darker/cooler toward side tone for clean depth layering
  c = mix(c, uCloudSide, vLayer * 0.24);
  gl_FragColor = vec4(c * uTint, 1.0);
}
`;

function buildVoxelCloudMesh(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const pos: number[] = [];
  const kind: number[] = [];
  const layer: number[] = [];
  const driftMeta: number[] = [];
  const idx: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    k: number,
    ly: number,
    dmX: number,
    dmY: number,
  ) => {
    const b = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    kind.push(k, k, k, k);
    layer.push(ly, ly, ly, ly);
    driftMeta.push(dmX, dmY, dmX, dmY, dmX, dmY, dmX, dmY);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };

  // Strictly world-axis-aligned slab (yaw = 0 for E-W rows, yaw = PI/2 for N-S rows):
  // Guarantees razor-horizontal cloud rows with zero circular ring arc or diagonal tilt!
  const addBox = (
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    ly: number,
    dmX: number,
    dmY: number,
  ) => {
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    const a: [number, number, number] = [x0, y0, z0];
    const b: [number, number, number] = [x1, y0, z0];
    const c: [number, number, number] = [x1, y0, z1];
    const d: [number, number, number] = [x0, y0, z1];
    const e: [number, number, number] = [x0, y1, z0];
    const f: [number, number, number] = [x1, y1, z0];
    const g: [number, number, number] = [x1, y1, z1];
    const h: [number, number, number] = [x0, y1, z1];
    // Top (k=0), Bottom-lit (k=2), 4 Vertical sides (k=1)
    pushQuad(e, h, g, f, 0, ly, dmX, dmY);
    pushQuad(a, b, c, d, 2, ly, dmX, dmY);
    pushQuad(d, c, g, h, 1, ly, dmX, dmY);
    pushQuad(b, a, e, f, 1, ly, dmX, dmY);
    pushQuad(a, d, h, e, 1, ly, dmX, dmY);
    pushQuad(c, b, f, g, 1, ly, dmX, dmY);
  };

  // Deterministic pseudo-random helper
  const rng = (i: number, salt: number) => {
    const x = Math.sin(i * 91.7 + salt * 37.3) * 43758.5453;
    return x - Math.floor(x);
  };

  // 1) Three staggered distant East-West horizontal rows across the northern sky (primary vista).
  // Every cloud in a row shares a fixed Z depth & yaw = 0, so in perspective they project strictly horizontally!
  const northRows: Array<{ z: number; count: number; xSpan: number; yMin: number; yMax: number; ly: number; phase: number }> = [
    { z: -140, count: 4, xSpan: 165, yMin: 28, yMax: 35, ly: 0.0, phase: 0.22 },
    { z: -176, count: 4, xSpan: 195, yMin: 44, yMax: 53, ly: 0.5, phase: 0.68 },
    { z: -210, count: 3, xSpan: 205, yMin: 66, yMax: 78, ly: 1.0, phase: 0.42 },
  ];

  for (let ri = 0; ri < northRows.length; ri++) {
    const row = northRows[ri];
    const stepX = (row.xSpan * 2) / row.count;
    for (let i = 0; i < row.count; i++) {
      const salt = ri * 29 + 3;
      const cx = -row.xSpan + (i + row.phase + (rng(i, salt + 1) - 0.5) * 0.34) * stepX;
      const y = row.yMin + rng(i, salt + 2) * (row.yMax - row.yMin);
      const cz = row.z + (rng(i, salt + 3) - 0.5) * 6.0;
      const hw = 14 + rng(i, salt + 4) * 14;
      const hd = 2.4 + rng(i, salt + 5) * 1.4;
      const h1 = 0.85 + rng(i, salt + 6) * 0.50;
      addBox(cx, y, cz, hw, h1, hd, row.ly, cx, row.xSpan);
      const off = (rng(i, salt + 7) - 0.5) * hw * 0.52;
      const w2 = hw * (0.45 + rng(i, salt + 8) * 0.24);
      const h2 = 0.70 + rng(i, salt + 9) * 0.42;
      addBox(cx + off, y + h1 + h2, cz, w2, h2, hd * 0.72, row.ly, cx, row.xSpan);
    }
  }

  // 2) Staggered distant North-South rows on East & West flanks (visible when panning E/W, kept clear of NE/NW corners).
  const sideBanks: Array<{ x: number; count: number; zSpan: number; yMin: number; yMax: number; ly: number; phase: number; saltBase: number }> = [
    { x: 168, count: 2, zSpan: 85, yMin: 32, yMax: 42, ly: 0.25, phase: 0.30, saltBase: 110 },
    { x: 202, count: 2, zSpan: 92, yMin: 50, yMax: 62, ly: 0.85, phase: 0.72, saltBase: 140 },
    { x: -168, count: 2, zSpan: 85, yMin: 32, yMax: 42, ly: 0.25, phase: 0.55, saltBase: 170 },
    { x: -202, count: 2, zSpan: 92, yMin: 50, yMax: 62, ly: 0.85, phase: 0.20, saltBase: 200 },
  ];

  for (const bk of sideBanks) {
    const stepZ = (bk.zSpan * 2) / bk.count;
    for (let i = 0; i < bk.count; i++) {
      const salt = bk.saltBase + i * 7;
      const cz = -bk.zSpan + (i + bk.phase + (rng(i, salt + 1) - 0.5) * 0.32) * stepZ;
      const y = bk.yMin + rng(i, salt + 2) * (bk.yMax - bk.yMin);
      const cx = bk.x + (rng(i, salt + 3) - 0.5) * 5.0;
      const hw = 13 + rng(i, salt + 4) * 12;
      const hd = 2.4 + rng(i, salt + 5) * 1.4;
      const h1 = 0.85 + rng(i, salt + 6) * 0.48;
      // Negative halfSpan in aDriftMeta.y signals drift along Z axis
      addBox(cx, y, cz, hd, h1, hw, bk.ly, cz, -bk.zSpan);
      const off = (rng(i, salt + 7) - 0.5) * hw * 0.52;
      const w2 = hw * (0.45 + rng(i, salt + 8) * 0.24);
      const h2 = 0.70 + rng(i, salt + 9) * 0.42;
      addBox(cx, y + h1 + h2, cz + off, hd * 0.72, h2, w2, bk.ly, cz, -bk.zSpan);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  geo.setAttribute('aDriftMeta', new THREE.Float32BufferAttribute(driftMeta, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VS,
    fragmentShader: CLOUD_FS,
    fog: false,
    depthWrite: true,
    toneMapped: false,
    uniforms: {
      uDrift: { value: 0 },
      uCloudTop: { value: new THREE.Color(0x8894aa) },
      uCloudSide: { value: new THREE.Color(0x525c72) },
      uCloudBot: { value: new THREE.Color(0xc88462) },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'voxelClouds';
  mesh.renderOrder = -6;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, mat };
}

let RIG: SkyRig | null = null;

export function buildPixelSkyRig(): SkyRig {
  if (RIG) return RIG;
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color(D_TOP) },
      uMid: { value: new THREE.Color(D_MID) },
      uHor: { value: new THREE.Color(D_HOR) },
      uHorGlow: { value: new THREE.Color(0x806a9e) },
      uGroundCol: { value: new THREE.Color(0x161822) },
      uCloudCol: { value: new THREE.Color(0x2e2c4a) },
      uCloudLit: { value: new THREE.Color(0x705882) },
      uMoonDir: { value: V3(...D_DISC).normalize() },
      uMoonCol: { value: new THREE.Color(...D_DCOL) },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uSkyCfg: { value: new THREE.Vector4(0.75, 0.42, 0.046, 0) },
      uSkyExtra: { value: new THREE.Vector4(0, 0, 0.15, 1) },
      uSkyCam: { value: new THREE.Vector4(0, 0, 1.8, 0) },
      uSkyCamX: { value: new THREE.Vector2(1.0, 0) },
    },
    vertexShader: SKY_VS,
    fragmentShader: SKY_FS,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(235, 36, 20), domeMat);
  dome.name = 'pixelSkyDome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  // Sync camera pitch, yaw & projection scale immediately before drawing the sky dome
  // so flat horizontal bands stay locked to the exact final camera (cutscenes, __dh.cam, shake, CAM.shift).
  const camFwd = new THREE.Vector3();
  let lastCamYaw = 0;
  dome.onBeforeRender = (_renderer, _scene, cam) => {
    const te = cam.matrixWorld.elements;
    camFwd.set(-te[8], -te[9], -te[10]).normalize();
    const pitch = Math.asin(Math.max(-1, Math.min(1, camFwd.y)));
    if (Math.hypot(camFwd.x, camFwd.z) > 1e-4) {
      lastCamYaw = Math.atan2(camFwd.x, -camFwd.z);
    }
    const pe = cam.projectionMatrix.elements;
    const projScaleX = Math.max(0.05, Math.abs(pe[0]));
    const projScaleY = Math.max(0.05, Math.abs(pe[5]));
    (domeMat.uniforms.uSkyCam.value as THREE.Vector4).set(pitch, lastCamYaw, projScaleY, pe[9]);
    (domeMat.uniforms.uSkyCamX.value as THREE.Vector2).set(projScaleX, pe[8]);
  };
  scene.add(dome);

  const { mesh: clouds, mat: cloudMat } = buildVoxelCloudMesh();
  scene.add(clouds);

  let driftRate = 1;
  onUpdate((_dt, rdt) => {
    domeMat.uniforms.uTime.value += rdt;
    // Keep dome & cloud rows centered on camera XZ so horizon height never shifts when walking large maps (e.g. hideout)
    dome.position.set(camera.position.x, 0, camera.position.z);
    clouds.position.set(camera.position.x, 0, camera.position.z);
    cloudMat.uniforms.uDrift.value += rdt * 0.42 * driftRate;
    // Skip drawing overhead 3D cloud rows during high top-down battle camera (zero topdown draw-call cost!)
    clouds.visible = dome.visible && clouds.userData.wantVisible !== false && camera.position.y < 10.5;
    // Mirror dome tint (for phase2 / lightning / rain star-suppress compatibility)
    (cloudMat.uniforms.uTint.value as THREE.Color).copy(domeMat.uniforms.uTint.value as THREE.Color);
  });

  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const mixCol = (a: number, b: number | undefined, k: number) => {
    tmpA.set(a);
    if (b != null && k > 0) tmpA.lerp(tmpB.set(b), k);
    return tmpA;
  };
  const lerpN = (a: number, b: number | undefined, k: number) => (b != null ? a + (b - a) * k : a);

  RIG = {
    dome,
    domeMat,
    clouds,
    cloudMat,
    setVisible(on: boolean) {
      dome.visible = on;
      clouds.visible = on && clouds.userData.wantVisible !== false;
    },
    apply(md: SkyMoodInput, to?: SkyMoodInput, k = 0) {
      const sA = resolveSkyStyle(md);
      const sB = to ? resolveSkyStyle(to) : undefined;
      const u = domeMat.uniforms;
      (u.uTint.value as THREE.Color).setRGB(1, 1, 1);
      (u.uTop.value as THREE.Color).copy(mixCol(md.skyTop ?? D_TOP, to ? (to.skyTop ?? D_TOP) : undefined, k));
      (u.uMid.value as THREE.Color).copy(mixCol(md.skyMid ?? D_MID, to ? (to.skyMid ?? D_MID) : undefined, k));
      (u.uHor.value as THREE.Color).copy(mixCol(md.skyHor ?? D_HOR, to ? (to.skyHor ?? D_HOR) : undefined, k));
      (u.uHorGlow.value as THREE.Color).copy(mixCol(sA.horGlow, sB?.horGlow, k));
      (u.uGroundCol.value as THREE.Color).copy(mixCol(sA.groundCol, sB?.groundCol, k));
      (u.uCloudCol.value as THREE.Color).copy(mixCol(sA.cloudCol, sB?.cloudCol, k));
      (u.uCloudLit.value as THREE.Color).copy(mixCol(sA.cloudLit, sB?.cloudLit, k));

      const v3 = (a: [number, number, number], b: [number, number, number] | undefined): [number, number, number] =>
        to && b ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] : a;
      const dDir = v3(md.skyDisc ?? D_DISC, to ? (to.skyDisc ?? D_DISC) : undefined);
      (u.uMoonDir.value as THREE.Vector3).set(dDir[0], dDir[1], dDir[2]).normalize();
      const dCol = v3(md.skyDiscCol ?? D_DCOL, to ? (to.skyDiscCol ?? D_DCOL) : undefined);
      (u.uMoonCol.value as THREE.Color).setRGB(dCol[0], dCol[1], dCol[2]);

      const stars = lerpN(sA.stars, sB?.stars, k);
      const cover = lerpN(sA.cloudCover, sB?.cloudCover, k);
      const discSize = lerpN(sA.discSize, sB?.discSize, k);
      const discKind = DISC_KIND_NUM[to && k >= 0.5 && sB ? sB.discKind : sA.discKind];
      (u.uSkyCfg.value as THREE.Vector4).set(stars, cover, discSize, discKind);

      const smokeCanopy = lerpN(sA.smokeCanopy, sB?.smokeCanopy, k);
      const glowAz = lerpN(sA.glowAz, sB?.glowAz, k);
      const glowFocus = lerpN(sA.glowFocus, sB?.glowFocus, k);
      driftRate = lerpN(sA.drift, sB?.drift, k);
      (u.uSkyExtra.value as THREE.Vector4).set(smokeCanopy, glowAz, glowFocus, driftRate);

      // Update 3D voxel cloud ring palette & visibility
      const cu = cloudMat.uniforms;
      (cu.uCloudTop.value as THREE.Color).copy(mixCol(sA.cloudTop, sB?.cloudTop, k));
      (cu.uCloudSide.value as THREE.Color).copy(mixCol(sA.cloudCol, sB?.cloudCol, k));
      (cu.uCloudBot.value as THREE.Color).copy(mixCol(sA.cloudLit, sB?.cloudLit, k));
      const voxAmt = lerpN(sA.voxClouds, sB?.voxClouds, k);
      const wantVox = voxAmt > 0.05 && cover > 0.12;
      clouds.userData.wantVisible = wantVox;
      clouds.visible = dome.visible && wantVox;
      // Scale vertical thickness slightly by cloudCover so overcast skies have thicker cloud slabs
      const yScale = 0.72 + cover * 0.58;
      clouds.scale.set(1, yScale, 1);
    },
  };
  return RIG;
}
