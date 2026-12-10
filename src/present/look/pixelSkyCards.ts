// Procedural Smooth Natural Sky Cloud Cards Atlas & 3D Layered Low-Tier Cloud System (WebGL1 / ES2015 compatible)
// Generates smooth, soft-feathered volumetric-look cloud atlases (THREE.LinearFilter, generateMipmaps: true,
// ZERO color quantization, ZERO Bayer dithering, ZERO hard pixel cutouts, ZERO 12-fps stepping):
//   - Soft billowing cumulonimbus cloud banks A & B (multi-octave smooth noise + directional moonlight shading + soft warm underside)
//   - Matching soft additive internal lightning lantern-glow cores
//   - Soft feathered stratus horizon shelf, punch-through billow puffs, and translucent atmospheric mist ribbons
//   - Soft smooth top-down Phase-2 cloud sea banks + soft glowing wildfire rifts
// Rendered exclusively on Low tier / WebGL1 fallback right after SKY_FS (depthTest: true, depthWrite: false) so
// High / Mid / Low tiers read as the exact same natural sky at different levels of clarity!
import * as THREE from 'three';

const ATLAS_W = 512;
const ATLAS_H = 512;

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function vnoise2(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}

function smoothFbm(x: number, y: number): number {
  const n0 = vnoise2(x, y);
  const n1 = vnoise2(x * 2.08 + 13.7, y * 2.08 + 5.3);
  const n2 = vnoise2(x * 4.25 + 29.1, y * 4.25 + 17.4);
  const b0 = 1 - Math.abs(n0 * 2 - 1);
  const b1 = 1 - Math.abs(n1 * 2 - 1);
  return (n0 * 0.52 + n1 * 0.32 + n2 * 0.16) * 0.48 + (b0 * 0.58 + b1 * 0.30 + n2 * 0.12) * 0.52;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface PuffLobe {
  cx: number;
  cy: number;
  r: number;
  depth: number;
}

function setPx(buf: Uint8ClampedArray, x: number, y: number, r: number, g: number, b: number, a: number) {
  if (x < 0 || x >= ATLAS_W || y < 0 || y >= ATLAS_H) return;
  const o = (y * ATLAS_W + x) * 4;
  buf[o] = Math.max(0, Math.min(255, Math.round(r)));
  buf[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
  buf[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
  buf[o + 3] = Math.max(0, Math.min(255, Math.round(a)));
}

/**
 * Paint one smooth, soft-feathered volumetric-look cumulonimbus bank + its matching internal lantern-glow sprite.
 * Uses continuous FBM billowing erosion, smooth directional moonlight shading, and feathered alpha (ZERO quantization or dithering!).
 */
function paintNaturalCloudAndCore(
  buf: Uint8ClampedArray,
  ox: number, oy: number, w: number, h: number,
  coreOy: number,
  lobes: PuffLobe[],
  baseY: number,
  seed: number,
  withWarmBottom: boolean,
) {
  const lx = -0.52, ly = -0.78;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      let field = 0;
      let litSum = 0;
      let wSum = 0;
      for (let i = 0; i < lobes.length; i++) {
        const L = lobes[i];
        const dx = (px - L.cx) / L.r;
        const dy = (py - L.cy) / L.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.55) {
          const wL = Math.exp(-d2 * 2.15);
          field += wL * (0.78 + 0.32 * L.depth);
          const nz = Math.sqrt(Math.max(0.04, 1 - Math.min(0.96, d2 * 0.65)));
          const ndl = clamp01(dx * lx + dy * ly + nz * 0.56);
          litSum += wL * (ndl * 0.65 + L.depth * 0.35);
          wSum += wL;
        }
      }
      if (field < 0.04) continue;

      const fbm = smoothFbm(px * 0.042 + seed, py * 0.042 + seed * 0.7);
      const botFade = 1 - smoothstep(baseY - 18, baseY + 6, py);
      const edgePad =
        smoothstep(2, 18, px) * smoothstep(2, 18, w - 1 - px) *
        smoothstep(2, 16, py) * smoothstep(2, 14, h - 1 - py);

      const shaped = field * botFade * edgePad - (1 - fbm) * 0.42;
      const alpha = smoothstep(0.06, 0.72, shaped);
      if (alpha <= 0.004) continue;

      const hNorm = clamp01((baseY - py) / Math.max(1, baseY - 12));
      const directLit = wSum > 0 ? litSum / wSum : 0.4;
      const shade = clamp01(directLit * 0.52 + hNorm * 0.46 + (fbm - 0.5) * 0.24);
      const silverEdge = Math.pow(clamp01(1 - alpha * 0.75), 1.6) * smoothstep(0.38, 0.92, hNorm) * 0.42;

      // Neutral cool moonlit cloud shading (tinted cleanly in real-time by skyMood per stage!)
      let r = mix(36, 182, shade) + silverEdge * 72;
      let g = mix(54, 212, shade) + silverEdge * 84;
      let b = mix(82, 238, shade) + silverEdge * 92;

      // Subtle warm fire bounce on thin lower undersides when enabled
      if (withWarmBottom) {
        const warmK = smoothstep(baseY - 22, baseY - 2, py) * (1 - smoothstep(0.32, 0.88, alpha)) * (0.55 + 0.45 * fbm);
        r = mix(r, 232, warmK * 0.65);
        g = mix(g, 118, warmK * 0.58);
        b = mix(b, 56, warmK * 0.50);
      }

      setPx(buf, ox + px, oy + py, r, g, b, alpha * 238);

      // Matching soft radial internal lightning glow tucked deep inside the cloud interior
      if (coreOy >= 0) {
        const coreD = smoothstep(0.45, 1.35, field * botFade) * Math.sin(clamp01(hNorm) * Math.PI);
        const coreGlow = clamp01(coreD * (0.62 + 0.55 * fbm));
        if (coreGlow > 0.02) {
          const gr = mix(115, 220, coreGlow);
          const gg = mix(165, 238, coreGlow);
          const gb = mix(245, 255, coreGlow);
          setPx(buf, ox + px, coreOy + py, gr, gg, gb, coreGlow * 215);
        }
      }
    }
  }
}

/** Paint soft continuous atmospheric mist ribbon (ZERO Bayer dots). */
function paintSoftMistRibbon(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  for (let py = 0; py < h; py++) {
    const ny = (py / (h - 1)) * 2 - 1;
    const vy = Math.exp(-ny * ny * 3.4);
    for (let px = 0; px < w; px++) {
      const nx = (px / (w - 1)) * 2 - 1;
      const vx = Math.exp(-nx * nx * 2.6);
      const n = smoothFbm(px * 0.036 + 7.1, py * 0.055 - 2.4);
      const a = vx * vy * (0.35 + 0.65 * n) * 145;
      if (a > 2) {
        setPx(buf, ox + px, oy + py, mix(110, 175, n), mix(142, 205, n), mix(178, 232, n), a);
      }
    }
  }
}

/** Paint soft translucent distant rain veil (hazy atmospheric curtain, NOT discrete pixel lines!). */
function paintSoftRainVeil(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  for (let py = 0; py < h; py++) {
    const ty = py / (h - 1);
    const vEnv = smoothstep(0.0, 0.22, ty) * (1 - smoothstep(0.62, 1.0, ty));
    for (let px = 0; px < w; px++) {
      const tx = px / (w - 1);
      const hEnv = smoothstep(0.0, 0.20, tx) * (1 - smoothstep(0.80, 1.0, tx));
      const slantX = px + py * 0.22;
      const shaft = 0.55 + 0.45 * vnoise2(slantX * 0.032 + 3.1, py * 0.012);
      const a = vEnv * hEnv * shaft * 76;
      if (a > 1.5) {
        setPx(buf, ox + px, oy + py, 132, 148, 174, a);
      }
    }
  }
}

/** Paint soft hazy far horizon cloud-bank backdrop silhouette. */
function paintSoftHorizonBank(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  for (let px = 0; px < w; px++) {
    const u = px / (w - 1);
    const edgeX = smoothstep(0.0, 0.14, u) * (1 - smoothstep(0.86, 1.0, u));
    const ridge = 0.52 - 0.26 * smoothFbm(u * 4.5 + 1.2, 2.3);
    for (let py = 0; py < h; py++) {
      const v = py / (h - 1);
      const topSoft = smoothstep(ridge - 0.14, ridge + 0.14, v);
      const botSoft = 1 - smoothstep(0.82, 1.0, v);
      const n = smoothFbm(px * 0.03 + 9.2, py * 0.04 + 4.1);
      const a = edgeX * topSoft * botSoft * (0.52 + 0.48 * n) * 185;
      if (a > 2) {
        const lit = clamp01(1 - (v - ridge) * 1.45);
        setPx(buf, ox + px, oy + py, mix(42, 118, lit), mix(64, 152, lit), mix(94, 188, lit), a);
      }
    }
  }
}

export interface PixelSkyAtlas {
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
}

/** Generate the 512x512 smooth soft-feathered natural cloud atlas (LinearFilter + mipmaps). */
export function buildPixelSkyAtlas(): PixelSkyAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(ATLAS_W, ATLAS_H);
  const buf = img.data;

  // 1) Cumulonimbus Bank A (0..255, 0..143) + Core (0..255, 144..287)
  paintNaturalCloudAndCore(buf, 0, 0, 256, 144, 144, [
    { cx: 52, cy: 112, r: 34, depth: 0.3 }, { cx: 92, cy: 108, r: 42, depth: 0.55 },
    { cx: 136, cy: 106, r: 46, depth: 0.7 }, { cx: 180, cy: 110, r: 40, depth: 0.5 },
    { cx: 212, cy: 116, r: 30, depth: 0.3 }, { cx: 82, cy: 78, r: 36, depth: 0.75 },
    { cx: 126, cy: 66, r: 40, depth: 0.95 }, { cx: 168, cy: 78, r: 34, depth: 0.72 },
    { cx: 112, cy: 42, r: 30, depth: 1.0 }, { cx: 146, cy: 46, r: 28, depth: 0.92 },
  ], 130, 1.3, false);

  // 2) Twin-Peak Cumulonimbus Bank B (256..511, 0..143) + Core (256..511, 144..287)
  paintNaturalCloudAndCore(buf, 256, 0, 256, 144, 144, [
    { cx: 46, cy: 114, r: 32, depth: 0.3 }, { cx: 86, cy: 108, r: 40, depth: 0.6 },
    { cx: 132, cy: 108, r: 42, depth: 0.65 }, { cx: 176, cy: 110, r: 42, depth: 0.6 },
    { cx: 212, cy: 116, r: 30, depth: 0.3 }, { cx: 84, cy: 72, r: 34, depth: 0.85 },
    { cx: 98, cy: 48, r: 26, depth: 0.92 }, { cx: 164, cy: 72, r: 38, depth: 0.9 },
    { cx: 158, cy: 44, r: 30, depth: 1.0 }, { cx: 188, cy: 56, r: 26, depth: 0.82 },
  ], 130, 8.7, false);

  // 3) Low Stratus Cloud Shelf (0..255, 288..383)
  paintNaturalCloudAndCore(buf, 0, 288, 256, 96, -1, [
    { cx: 42, cy: 66, r: 28, depth: 0.4 }, { cx: 84, cy: 60, r: 34, depth: 0.65 },
    { cx: 128, cy: 56, r: 38, depth: 0.88 }, { cx: 174, cy: 60, r: 34, depth: 0.72 },
    { cx: 214, cy: 66, r: 26, depth: 0.4 }, { cx: 114, cy: 44, r: 26, depth: 0.9 },
    { cx: 150, cy: 46, r: 24, depth: 0.85 },
  ], 84, 15.2, true);

  // 4) Compact Soft Punch-Through Puff (256..383, 288..383)
  paintNaturalCloudAndCore(buf, 256, 288, 128, 96, -1, [
    { cx: 40, cy: 56, r: 28, depth: 0.5 }, { cx: 66, cy: 52, r: 34, depth: 0.85 },
    { cx: 90, cy: 56, r: 26, depth: 0.55 }, { cx: 62, cy: 36, r: 26, depth: 0.95 },
  ], 82, 23.4, false);

  // 5) Soft Mist Ribbon (384..511, 288..383)
  paintSoftMistRibbon(buf, 384, 288, 128, 96);

  // 6) Soft Distant Rain Veil (0..255, 384..511)
  paintSoftRainVeil(buf, 0, 384, 256, 128);

  // 7) Soft Horizon Cloud Bank (256..511, 384..511)
  paintSoftHorizonBank(buf, 256, 384, 256, 128);

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return { canvas, tex };
}

/** Build a smooth 256x256 procedural atlas strictly for the Low-Tier Phase-2 Top-Down Cloud Sea (LinearFilter, ZERO Bayer!). */
function buildP2SeaAtlas(): PixelSkyAtlas {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const buf = img.data;

  const setP = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    if (x < 0 || x >= S || y < 0 || y >= S) return;
    const o = (y * S + x) * 4;
    buf[o] = Math.max(0, Math.min(255, Math.round(r)));
    buf[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
    buf[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
    buf[o + 3] = Math.max(0, Math.min(255, Math.round(a)));
  };

  const paintTopCloud = (ox: number, oy: number, lobes: PuffLobe[], darkShift: number, seed: number) => {
    const lx = -0.55, ly = -0.68;
    for (let py = 0; py < 128; py++) {
      for (let px = 0; px < 128; px++) {
        let field = 0;
        let litSum = 0;
        let wSum = 0;
        for (const L of lobes) {
          const dx = (px - L.cx) / L.r;
          const dy = (py - L.cy) / L.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1.55) {
            const wL = Math.exp(-d2 * 2.25);
            field += wL * (0.76 + 0.34 * L.depth);
            const nz = Math.sqrt(Math.max(0.04, 1 - Math.min(0.96, d2 * 0.65)));
            const ndl = clamp01(dx * lx + dy * ly + nz * 0.62);
            litSum += wL * (ndl * 0.62 + L.depth * 0.38);
            wSum += wL;
          }
        }
        if (field < 0.04) continue;
        const n = smoothFbm(px * 0.055 + seed, py * 0.055 + seed * 0.6);
        const pad = smoothstep(2, 16, px) * smoothstep(2, 16, 127 - px) * smoothstep(2, 16, py) * smoothstep(2, 16, 127 - py);
        const alpha = smoothstep(0.08, 0.72, field * pad - (1 - n) * 0.38);
        if (alpha <= 0.005) continue;
        const lit = clamp01((wSum > 0 ? litSum / wSum : 0.4) - darkShift + (n - 0.5) * 0.22);
        const r = mix(24, 152, lit);
        const g = mix(46, 194, lit);
        const b = mix(76, 224, lit);
        setP(ox + px, oy + py, r, g, b, alpha * 232);
      }
    }
  };

  paintTopCloud(0, 0, [
    { cx: 36, cy: 64, r: 30, depth: 0.35 }, { cx: 64, cy: 62, r: 38, depth: 0.75 },
    { cx: 92, cy: 66, r: 30, depth: 0.40 }, { cx: 52, cy: 42, r: 30, depth: 0.82 },
    { cx: 80, cy: 46, r: 28, depth: 0.76 }, { cx: 56, cy: 84, r: 28, depth: 0.45 },
    { cx: 78, cy: 82, r: 28, depth: 0.45 },
  ], 0.0, 2.1);

  paintTopCloud(128, 0, [
    { cx: 28, cy: 66, r: 24, depth: 0.35 }, { cx: 52, cy: 60, r: 30, depth: 0.62 },
    { cx: 76, cy: 58, r: 32, depth: 0.85 }, { cx: 98, cy: 64, r: 28, depth: 0.55 },
    { cx: 64, cy: 44, r: 26, depth: 0.92 }, { cx: 86, cy: 48, r: 24, depth: 0.76 },
    { cx: 58, cy: 78, r: 26, depth: 0.45 },
  ], 0.05, 9.4);

  paintTopCloud(0, 128, [
    { cx: 38, cy: 64, r: 34, depth: 0.30 }, { cx: 66, cy: 64, r: 42, depth: 0.55 },
    { cx: 92, cy: 66, r: 32, depth: 0.35 }, { cx: 56, cy: 44, r: 32, depth: 0.62 },
    { cx: 82, cy: 46, r: 30, depth: 0.52 }, { cx: 60, cy: 84, r: 32, depth: 0.38 },
  ], 0.28, 17.8);

  // Quadrant D (128..255, 128..255): Soft glowing wildfire rift peering smoothly through dark clouds!
  for (let py = 0; py < 128; py++) {
    for (let px = 0; px < 128; px++) {
      const nx = (px - 64) / 52;
      const ny = (py - 64) / 44;
      const n = smoothFbm(px * 0.05 + 4.2, py * 0.05 - 1.9);
      const d = Math.hypot(nx, ny) + (n - 0.5) * 0.42;
      const alpha = 1 - smoothstep(0.55, 1.05, d);
      if (alpha <= 0.005) continue;
      const core = 1 - smoothstep(0.05, 0.75, d);
      const ribbon = Math.max(
        0,
        1 - Math.abs(ny - 0.20 * Math.sin(nx * 3.2 + 0.4) + 0.05) * 3.6,
      ) * core;
      const heat = clamp01(core * 0.48 + ribbon * 0.72 + (n - 0.4) * 0.22);
      const r = mix(38, 255, smoothstep(0.05, 0.85, heat));
      const g = mix(22, 168, smoothstep(0.22, 0.95, heat));
      const b = mix(28, 62, smoothstep(0.45, 1.0, heat));
      setP(128 + px, 128 + py, r, g, b, alpha * 220);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { canvas, tex };
}

interface CardInstance {
  mesh: THREE.Mesh;
  coreMesh?: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  driftSpeed: number;
  spanX: number;
  layer: number;
  lowOnly: boolean;
  punchCard?: boolean;
  baseOp: number;
  flashAge: number;
  flashLife: number;
}

function makeSpriteQuad(
  tex: THREE.Texture,
  u0: number, v0: number, u1: number, v1: number,
  w: number, h: number,
  opts: { additive?: boolean; tint?: number; opacity?: number; renderOrder?: number },
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const tv0 = 1 - v1 / ATLAS_H;
  const tv1 = 1 - v0 / ATLAS_H;
  const tu0 = u0 / ATLAS_W;
  const tu1 = u1 / ATLAS_W;
  uv.setXY(0, tu0, tv1);
  uv.setXY(1, tu1, tv1);
  uv.setXY(2, tu0, tv0);
  uv.setXY(3, tu1, tv0);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: opts.tint ?? 0xffffff,
    transparent: true,
    opacity: opts.opacity ?? 0.92,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = false;
  if (opts.renderOrder != null) m.renderOrder = opts.renderOrder;
  return m;
}

function makeFlatSeaQuad(
  tex: THREE.Texture,
  u0: number, v0: number, u1: number, v1: number,
  w: number, d: number,
  opts: { tint?: number; opacity?: number; renderOrder?: number; toneMapped?: boolean },
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const tv0 = 1 - v1 / 256;
  const tv1 = 1 - v0 / 256;
  const tu0 = u0 / 256;
  const tu1 = u1 / 256;
  uv.setXY(0, tu0, tv1);
  uv.setXY(1, tu1, tv1);
  uv.setXY(2, tu0, tv0);
  uv.setXY(3, tu1, tv0);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: opts.tint ?? 0xffffff,
    transparent: true,
    opacity: opts.opacity ?? 0.94,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: opts.toneMapped ?? true,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = false;
  if (opts.renderOrder != null) m.renderOrder = opts.renderOrder;
  return m;
}

const tmpMoodCol = new THREE.Color();

export class PixelSkyCardRing {
  readonly group = new THREE.Group();
  /** Dedicated scene used by VolumetricCloudSystem on Low tier so soft transparent cards blend cleanly OVER SKY_FS & BEHIND foreground voxels! */
  readonly lowScene = new THREE.Scene();
  readonly atlas: PixelSkyAtlas;
  private p2SeaAtlas: PixelSkyAtlas;
  private p2SeaGroup = new THREE.Group();
  private p2SeaCards: Array<{ mesh: THREE.Mesh; baseX: number; speed: number; spanX: number; isHole?: boolean }> = [];
  private baseDeckMat: THREE.MeshBasicMaterial;

  private cards: CardInstance[] = [];
  private lowCards: CardInstance[] = [];
  private punchCards: CardInstance[] = [];
  private lowFallback = false;
  private p2Mode = false;
  private lowDeckElevated = false;
  private skyMood = 0;
  private t = 0;
  private flashTimer = 2.1;
  /** 28c: peak flash opacity (default 0.90 matches 8409f94; Temple sets 0.36 to avoid white paper glare). */
  flashPeakOpacity = 0.90;

  constructor() {
    this.group.name = 'pixelSkyCardRing';
    this.lowScene.add(this.group);
    this.atlas = buildPixelSkyAtlas();
    this.p2SeaAtlas = buildP2SeaAtlas();
    const tex = this.atlas.tex;

    const addCard = (
      u0: number, v0: number, u1: number, v1: number,
      x: number, y: number, z: number, w: number, h: number,
      opts: {
        rotY?: number;
        drift?: number;
        spanX?: number;
        layer?: number;
        tint?: number;
        opacity?: number;
        withCore?: boolean;
        lowOnly?: boolean;
        punchCard?: boolean;
        renderOrder?: number;
      } = {},
    ) => {
      const baseOp = opts.opacity ?? 0.90;
      const m = makeSpriteQuad(tex, u0, v0, u1, v1, w, h, {
        tint: opts.tint ?? 0xffffff,
        opacity: baseOp,
        renderOrder: opts.renderOrder ?? -4,
      });
      m.position.set(x, y, z);
      if (opts.rotY) m.rotation.y = opts.rotY;
      this.group.add(m);

      let coreMesh: THREE.Mesh | undefined;
      if (opts.withCore) {
        coreMesh = makeSpriteQuad(tex, u0, v0 + 144, u1, v1 + 144, w, h, {
          additive: true,
          opacity: 0.0,
          renderOrder: (opts.renderOrder ?? -4) + 1,
        });
        coreMesh.position.set(x, y, z + 0.6);
        if (opts.rotY) coreMesh.rotation.y = opts.rotY;
        this.group.add(coreMesh);
      }

      const inst: CardInstance = {
        mesh: m,
        coreMesh,
        baseX: x,
        baseY: y,
        baseZ: z,
        driftSpeed: opts.drift ?? 0,
        spanX: opts.spanX ?? 580,
        layer: opts.layer ?? 0,
        lowOnly: !!opts.lowOnly,
        punchCard: !!opts.punchCard,
        baseOp,
        flashAge: 99,
        flashLife: 0.34,
      };
      m.visible = false;
      if (coreMesh) coreMesh.visible = false;
      if (opts.punchCard) {
        this.punchCards.push(inst);
      } else if (opts.lowOnly) {
        this.lowCards.push(inst);
      } else {
        this.cards.push(inst);
      }
    };

    // ── LOW-TIER PHASE-1 & HORIZON SOFT CLOUD BANKS (mirrors High/Mid volumetric composition!) ──
    for (const [cx, cy, cz, cw, ch, useB] of [
      [-195, 34, -220, 180, 94, false],
      [ -52, 42, -238, 195, 102, true],
      [  88, 38, -230, 190, 98, false],
      [ 215, 32, -215, 175, 92, true],
    ] as const) {
      addCard(useB ? 256 : 0, 0, useB ? 512 : 256, 144, cx, cy, cz, cw, ch, {
        drift: 0.65, spanX: 600, layer: 1, opacity: 0.82, withCore: true, renderOrder: -4,
      });
    }
    for (const [mx, my, mz, mw, mh] of [
      [-150, 16, -200, 175, 52],
      [  12, 14, -206, 185, 54],
      [ 168, 17, -198, 175, 52],
    ] as const) {
      addCard(384, 288, 512, 384, mx, my, mz, mw, mh, {
        drift: 0.95, spanX: 560, layer: 1, opacity: 0.42, renderOrder: -3,
      });
    }
    for (const [cx, cy, cz, cw, ch] of [
      [-132, 22, -168, 155, 62],
      [  28, 20, -176, 165, 66],
      [ 178, 22, -166, 150, 60],
    ] as const) {
      addCard(0, 288, 256, 384, cx, cy, cz, cw, ch, {
        drift: 1.45, spanX: 520, layer: 2, opacity: 0.84, renderOrder: -2,
      });
    }

    // ── LOW-TIER ELEVATED / HOLD CUMULONIMBUS MASSIFS (framing Moon on left & right, clear corridor around Moon!) ──
    const lowHoldCards: ReadonlyArray<readonly [number, number, number, number, number, boolean, boolean]> = [
      [ 115, 14, -128, 165, 96, false, true],
      [ 178,  8,  -98, 150, 88, true,  true],
      [-122,  8, -126, 154, 86, true,  true],
      [-180,  4,  -94, 144, 80, false, false],
      [ -78, -22,  16, 148, 58, false, false],
      [ -14, -24,  48, 140, 54, true,  false],
      [ 132, -22,  14, 142, 56, false, false],
    ];
    for (const [x, y, z, w, h, useB, hasCore] of lowHoldCards) {
      const isSea = y < -10;
      addCard(
        isSea ? 0 : (useB ? 256 : 0),
        isSea ? 288 : 0,
        isSea ? 256 : (useB ? 512 : 256),
        isSea ? 384 : 144,
        x, y, z, w, h,
        { drift: isSea ? 1.8 : 0.65, spanX: 520, opacity: isSea ? 0.86 : 0.84, withCore: hasCore, lowOnly: true, renderOrder: 1 },
      );
    }

    // Low-tier soft billowing cloud punch-through puffs
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      addCard(256, 288, 384, 384, side * (16 + (i % 3) * 14), 10 + i * 8, 95 + i * 12, 48, 36, {
        lowOnly: true, punchCard: true, opacity: 0.72, renderOrder: 12,
      });
    }

    // ── LOW-TIER PHASE-2 SOFT TOP-DOWN CLOUD SEA + DISTANT MOONLIT BANKS ──
    this.p2SeaGroup.name = 'lowTierP2CloudSea';
    this.p2SeaGroup.visible = false;
    this.group.add(this.p2SeaGroup);
    const seaTex = this.p2SeaAtlas.tex;

    const baseDeckGeo = new THREE.PlaneGeometry(280, 220);
    baseDeckGeo.rotateX(-Math.PI / 2);
    this.baseDeckMat = new THREE.MeshBasicMaterial({
      color: 0x11243a,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    const baseDeck = new THREE.Mesh(baseDeckGeo, this.baseDeckMat);
    baseDeck.position.set(0, -10.2, -24);
    baseDeck.frustumCulled = false;
    baseDeck.renderOrder = -1;
    this.p2SeaGroup.add(baseDeck);

    const addSeaCard = (
      quad: 0 | 1 | 2 | 3,
      x: number, y: number, z: number,
      w: number, d: number,
      speed: number, spanX: number, tint = 0xffffff,
      rotY = 0,
    ) => {
      const u0 = (quad & 1) ? 128 : 0;
      const v0 = (quad >= 2) ? 128 : 0;
      const m = makeFlatSeaQuad(seaTex, u0, v0, u0 + 128, v0 + 128, w, d, {
        tint,
        opacity: quad === 3 ? 0.85 : 0.88,
        renderOrder: quad === 3 ? 3 : quad === 2 ? 0 : 1,
        toneMapped: quad !== 3,
      });
      m.position.set(x, y, z);
      if (rotY !== 0) m.rotation.y = rotY;
      this.p2SeaGroup.add(m);
      this.p2SeaCards.push({ mesh: m, baseX: x, speed, spanX, isHole: quad === 3 });
    };

    const deepSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [-52, -32, 46, 36], [-18, -36, 44, 36], [18, -36, 44, 36], [52, -32, 46, 36],
      [-50, -12, 40, 34], [ 50, -12, 40, 34], [-48,  10, 42, 34], [48,  10, 42, 34],
      [-32, -52, 52, 38], [  4, -54, 52, 38], [38, -52, 52, 38],
    ];
    for (let i = 0; i < deepSpecs.length; i++) {
      const [x, z, w, d] = deepSpecs[i];
      addSeaCard(2, x, -7.4 + (i % 3) * 0.25, z, w, d, 0.85, 148, 0x9ec0de);
    }

    const topSpecs: ReadonlyArray<readonly [number, number, number, number, 0 | 1]> = [
      [-40, -21, 28, 18, 0], [-19, -21, 22, 16, 1], [  0, -21, 22, 16, 0], [ 20, -21, 24, 16, 1], [ 42, -21, 28, 18, 0],
      [-34, -34, 32, 22, 1], [ -4, -36, 32, 22, 0], [ 24, -34, 32, 22, 1], [ 52, -32, 32, 22, 0],
      [-24, -12, 22, 18, 0], [ 24, -12, 22, 18, 1],
      [-23,   4, 22, 20, 1], [ 23,   4, 22, 20, 0],
    ];
    for (let i = 0; i < topSpecs.length; i++) {
      const [x, z, w, d, q] = topSpecs[i];
      addSeaCard(q, x, -2.9 + (i % 4) * 0.18, z, w, d, 1.55, 128, i % 2 === 0 ? 0xd2e6f8 : 0xb8d4ec);
    }

    const holeSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [  2.0, -29.0, 13.5,  8.8,  0.14],
      [-10.4, -27.6, 11.0,  7.8, -0.58],
      [ 14.4, -27.8, 10.8,  7.6,  1.92],
      [-22.6,  -3.5,  9.6, 11.2,  1.28],
      [ 22.6,  -3.5,  9.6, 11.2, -1.18],
    ];
    for (const [hx, hz, hw, hd, hRot] of holeSpecs) {
      addSeaCard(3, hx, -2.2, hz, hw, hd, 0.0, 140, 0xffffff, hRot);
    }
  }

  /** Sync Low-tier punch-card color mood cleanly with VolumetricCloudSystem's lead-blue cloud interior (ZERO purple!). */
  setSkyMood(skyMood: number) {
    this.skyMood = skyMood;
    const p1W = clamp01(1 - skyMood);
    const clW = 1 - Math.min(1, Math.abs(skyMood - 1));
    const topW = clamp01(skyMood - 1);
    const r = 0.24 * p1W + 0.24 * clW + 0.62 * topW;
    const g = 0.18 * p1W + 0.32 * clW + 0.72 * topW;
    const b = 0.14 * p1W + 0.44 * clW + 0.86 * topW;
    tmpMoodCol.setRGB(r, g, b);
    for (const c of [...this.cards, ...this.lowCards, ...this.punchCards]) {
      (c.mesh.material as THREE.MeshBasicMaterial).color.copy(tmpMoodCol);
    }
  }

  /** Enable/disable the Low-tier punch-card fallback (horizon/hold/p2 clouds now come directly from VolumetricCloudSystem's unified GPU-baked panorama!). */
  setLowFallback(on: boolean, elevatedDeck = false, p2Mode = false) {
    this.lowFallback = on;
    this.lowDeckElevated = elevatedDeck;
    this.p2Mode = p2Mode;
    this.group.visible = on;

    // Static horizon/hold/p2 cards stay hidden because VolumetricCloudSystem bakes the EXACT High-tier CLOUD_FS into a WebGL1 panorama!
    for (const c of this.cards) {
      c.mesh.visible = false;
      if (c.coreMesh) c.coreMesh.visible = false;
    }
    for (const c of this.lowCards) {
      c.mesh.visible = false;
      if (c.coreMesh) c.coreMesh.visible = false;
    }
    this.p2SeaGroup.visible = false;
    if (!on) {
      for (const p of this.punchCards) p.mesh.visible = false;
    }
  }

  isActive(): boolean {
    return this.lowFallback && this.group.visible;
  }

  /** Trigger a localized internal lightning lantern glow on one cloud card! */
  flashCard(idx?: number) {
    const pool = [...this.cards, ...this.lowCards].filter(c => c.coreMesh && c.mesh.visible);
    if (!pool.length) return;
    const pick = pool[idx != null ? idx % pool.length : Math.floor(Math.random() * pool.length)];
    pick.flashAge = 0;
    pick.flashLife = 0.28 + Math.random() * 0.14;
  }

  /** Smooth continuous drift, localized lightning core flashes, and Low-tier punch-through sweep (ZERO 12-fps stepping!). */
  update(dt: number, yFarOffset: number, punchAmt = 0, camPos?: THREE.Vector3) {
    this.t += dt;
    this.group.position.y = yFarOffset;
    if (!this.lowFallback) return;

    this.flashTimer -= dt;
    if (this.flashTimer <= 0) {
      this.flashTimer = 2.2 + Math.random() * 2.2;
      this.flashCard();
    }

    for (const c of [...this.cards, ...this.lowCards]) {
      if (c.flashAge < c.flashLife) c.flashAge += dt;
      if (c.coreMesh) {
        const mat = c.coreMesh.material as THREE.MeshBasicMaterial;
        if (c.flashAge < c.flashLife) {
          const u = c.flashAge / c.flashLife;
          mat.opacity = u < 0.20 ? this.flashPeakOpacity : Math.pow(Math.max(0, 1 - (u - 0.20) / 0.80), 1.8) * this.flashPeakOpacity;
        } else {
          mat.opacity = 0;
        }
      }
      if (c.driftSpeed > 0.01) {
        const half = c.spanX * 0.5;
        let nx = c.baseX + this.t * c.driftSpeed;
        nx = ((((nx + half) % c.spanX) + c.spanX) % c.spanX) - half;
        c.mesh.position.x = nx;
        if (c.coreMesh) c.coreMesh.position.x = nx;
      }
    }

    if (this.p2SeaGroup.visible) {
      this.p2SeaGroup.position.y = -yFarOffset;
      const pulse = 0.88 + 0.12 * Math.sin(this.t * 3.8);
      for (const sc of this.p2SeaCards) {
        if (sc.isHole) {
          (sc.mesh.material as THREE.MeshBasicMaterial).color.setRGB(pulse * 1.15, pulse * 1.05, pulse * 0.95);
        } else if (sc.speed > 0.01) {
          const half = sc.spanX * 0.5;
          let nx = sc.baseX + this.t * sc.speed;
          nx = ((((nx + half) % sc.spanX) + sc.spanX) % sc.spanX) - half;
          sc.mesh.position.x = nx;
        }
      }
    }

    if (punchAmt > 0.04 && camPos) {
      for (let i = 0; i < this.punchCards.length; i++) {
        const p = this.punchCards[i];
        p.mesh.visible = true;
        const phase = (this.t * 2.1 + i * 0.31) % 1.0;
        const side = i % 2 === 0 ? -1 : 1;
        p.mesh.position.set(
          camPos.x + side * (12 + (i % 3) * 14),
          camPos.y - yFarOffset + (1 - phase * 2.0) * 34,
          camPos.z - 28 - (i % 4) * 18,
        );
      }
    } else {
      for (const p of this.punchCards) p.mesh.visible = false;
    }
  }

  /** Export the 512x512 atlas as PNG data URL for debugging/inspection. */
  exportAtlas2xDataUrl(): string {
    const c2 = document.createElement('canvas');
    c2.width = ATLAS_W * 2;
    c2.height = ATLAS_H * 2;
    const g = c2.getContext('2d')!;
    g.fillStyle = '#0e1a2c';
    g.fillRect(0, 0, c2.width, c2.height);
    g.drawImage(this.atlas.canvas, 0, 0, c2.width, c2.height);
    return c2.toDataURL('image/png');
  }

  dispose() {
    this.atlas.tex.dispose();
    this.p2SeaAtlas.tex.dispose();
    this.baseDeckMat.dispose();
    this.p2SeaGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    for (const c of [...this.cards, ...this.lowCards, ...this.punchCards]) {
      c.mesh.geometry.dispose();
      (c.mesh.material as THREE.Material).dispose();
      if (c.coreMesh) {
        c.coreMesh.geometry.dispose();
        (c.coreMesh.material as THREE.Material).dispose();
      }
    }
    this.group.parent?.remove(this.group);
  }
}
