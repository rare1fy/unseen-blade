// Procedural Pixel-Art Sky Cards Atlas & 3D Layered Horizon Ring (WebGL1 / ES2015 compatible)
// Generates a single 512x512 crisp pixel-art sprite atlas (NearestFilter, hard pixel edges, zero smooth blur):
//   - Cumulonimbus Cloud Mountains A & B (composed from overlapping circular cauliflower domes + flat base,
//     5 indigo-violet color-script steps, narrow 4x4 Bayer seams, top rim highlight, 2-step warm fire-lit underside)
//   - Matching Internal Lightning Core sprites (separate additive layer flashing inside cloud mountains!)
//   - Low Stratus Horizon Cloud Shelf, Punch-Through Billow Puff, Dithered Mist Ribbon
//   - Slanted Pixel Rain Curtain (semi-transparent diagonal pixel rain streaks hanging beneath distant clouds)
//   - Far Layered Pixel Mountain Silhouettes (two receding cool-indigo ridge tiers)
// Used on the far horizon across ALL quality tiers (High / Mid / Low), and expands into the full mid/near
// cloud deck + camera-sweeping punch-through cards on Low tier (replacing old blocky voxel slabs completely!).
import * as THREE from 'three';

const ATLAS_W = 512;
const ATLAS_H = 512;

// 4x4 Bayer matrix (0..15)
const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function bayerAt(x: number, y: number): number {
  return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

function quantBayer(val: number, steps: number, x: number, y: number): number {
  const s = Math.max(0, Math.min(steps - 0.0001, val * steps));
  const idx = Math.floor(s);
  const f = s - idx;
  // Solid pixel-art color cores, crisp Bayer transition strictly along narrow seam [0.40..0.60]
  const t = Math.max(0, Math.min(1, (f - 0.40) / 0.20));
  const seam = t * t * (3 - 2 * t);
  return idx + (bayerAt(x, y) < seam ? 1 : 0);
}

interface PuffLobe {
  cx: number;
  cy: number;
  r: number;
  depth: number; // 0 = back lobe, 1 = front lobe
}

// Color-script sRGB palette (slightly violet-rich so post-ACES + Dunhuang grade lands on rich indigo-lavender #2a2f52..#7a7ea3!)
const CLOUD_PAL: ReadonlyArray<readonly [number, number, number]> = [
  [44, 42, 92],   // 0: deep indigo shadow (#2a2f52 post-ACES)
  [64, 60, 122],  // 1: storm slate shadow
  [88, 84, 154],  // 2: mid slate-violet (#474c78)
  [124, 118, 188],// 3: lit dusty lavender (#7a7ea3)
  [168, 160, 218],// 4: bright anvil crest
];
const WARM_PAL: ReadonlyArray<readonly [number, number, number]> = [
  [92, 62, 100],  // cool plum transition
  [132, 78, 78],  // muted rose-ember
  [168, 102, 74], // restrained fire-lit underside (#b9714e post-ACES)
];
const RIM_COL: readonly [number, number, number] = [212, 146, 122]; // dusk rose-gold top rim
const BOLT_PAL: ReadonlyArray<readonly [number, number, number]> = [
  [120, 112, 214],
  [172, 164, 240],
  [218, 212, 255],
  [248, 244, 255],
];

function setPx(buf: Uint8ClampedArray, x: number, y: number, r: number, g: number, b: number, a: number) {
  if (x < 0 || x >= ATLAS_W || y < 0 || y >= ATLAS_H) return;
  const o = (y * ATLAS_W + x) * 4;
  buf[o] = r;
  buf[o + 1] = g;
  buf[o + 2] = b;
  buf[o + 3] = a;
}

/**
 * Paint one hand-crafted pixel-art cumulonimbus sprite + its matching internal lightning-core sprite!
 * Silhouette is built from a curated cluster of overlapping circular cauliflower lobes snapped to the pixel grid.
 */
function paintCloudAndCore(
  buf: Uint8ClampedArray,
  ox: number, oy: number, w: number, h: number,
  coreOy: number, // -1 if no core sprite
  lobes: PuffLobe[],
  baseY: number,
  withWarmBottom: boolean,
  withTopRim: boolean,
) {
  // Precompute coverage mask so we can detect crisp 1px top/bottom silhouette edges!
  const mask = new Uint8Array(w * h);
  const shade = new Float32Array(w * h);
  const coreMap = new Float32Array(w * h);

  // Light coming from upper-left (-0.55, -0.72) in canvas space (+y is down)
  const lx = -0.58, ly = -0.72;

  for (let py = 0; py < h; py++) {
    if (py > baseY) continue; // Razor-flat cumulonimbus condensation base!
    for (let px = 0; px < w; px++) {
      let bestHit = -1;
      let bestShade = 0;
      let totalFill = 0;
      let minDistCenter = 999;

      for (let i = 0; i < lobes.length; i++) {
        const L = lobes[i];
        const dx = px - L.cx;
        const dy = py - L.cy;
        const d2 = dx * dx + dy * dy;
        const r2 = L.r * L.r;
        if (d2 <= r2) {
          const d = Math.sqrt(d2) / L.r;
          totalFill += (1 - d);
          // 3D hemisphere normal on this circular cauliflower puff
          const nx = dx / L.r;
          const ny = dy / L.r;
          const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
          let ndl = nx * lx + ny * ly + nz * 0.42;
          // Height gradient: tops brighter, flat cloud base darker
          const hNorm = Math.max(0, Math.min(1, (baseY - py) / Math.max(1, baseY - 10)));
          ndl = ndl * 0.55 + hNorm * 0.58 + L.depth * 0.08;
          // Slight hanging mammatus shadow right near baseY
          if (baseY - py < 10) ndl -= (1 - (baseY - py) / 10) * 0.34;
          const priority = L.depth + (1 - d) * 0.45;
          if (priority > bestHit) {
            bestHit = priority;
            bestShade = Math.max(0, Math.min(1, ndl));
          }
          // Distance to interior spine for internal lightning core
          if (d < minDistCenter) minDistCenter = d;
        }
      }

      // Small hanging mammatus scallops along the flat base line
      if (bestHit < 0 && baseY - py <= 4) continue;
      if (bestHit >= 0) {
        const idx = py * w + px;
        mask[idx] = 1;
        shade[idx] = bestShade;
        // Internal lightning core sits deep inside the overlapping cauliflower lobes (inset from outer edge!)
        const hNorm = Math.max(0, Math.min(1, (baseY - py) / Math.max(1, baseY - 10)));
        const inCore = Math.max(0, Math.min(1, (totalFill - 0.55) * 0.72)) * (0.35 + 0.65 * Math.sin(hNorm * Math.PI));
        coreMap[idx] = inCore;
      }
    }
  }

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const idx = py * w + px;
      if (!mask[idx]) continue;

      // Detect crisp 1px silhouette top edge & bottom edge
      const topOpen = py <= 1 || !mask[(py - 1) * w + px] || (py > 2 && !mask[(py - 2) * w + px]);
      const botDist = baseY - py;

      const q = Math.min(4, Math.max(0, quantBayer(shade[idx], 4, px, py)));
      let [r, g, b] = CLOUD_PAL[q];

      // Subtle Bayer-dithered warm plum-amber fire bounce along the flat underside (never a harsh yellow bar!)
      if (withWarmBottom && botDist <= 10) {
        const ripple = 0.72 + 0.28 * Math.sin(px * 0.085 + 0.6);
        const wK = Math.max(0, (1 - botDist / 10) * ripple);
        const qw = quantBayer(wK, 3, px, py);
        if (qw >= 1) {
          const wp = WARM_PAL[Math.min(2, qw - 1)];
          r = wp[0]; g = wp[1]; b = wp[2];
        }
      }

      // Crisp 1-2px luminous dusk rim highlight along upper-left cauliflower crests
      if (withTopRim && topOpen && shade[idx] > 0.58 && botDist > 16) {
        const rimMix = shade[idx] > 0.76 ? 0.85 : 0.45;
        r = Math.round(r + (RIM_COL[0] - r) * rimMix);
        g = Math.round(g + (RIM_COL[1] - g) * rimMix);
        b = Math.round(b + (RIM_COL[2] - b) * rimMix);
      }

      setPx(buf, ox + px, oy + py, r, g, b, 255);

      // Matching internal lightning core sprite (rendered additively on flash!)
      if (coreOy >= 0) {
        const cv = coreMap[idx];
        // Carve crisp 4px dark border around silhouette so light unmistakably radiates FROM INSIDE!
        const nearEdge =
          px < 5 || px >= w - 5 || py < 5 || py >= h - 4 ||
          !mask[py * w + (px - 4)] || !mask[py * w + (px + 4)] ||
          !mask[(py - 4) * w + px] || (py + 4 < h && !mask[(py + 4) * w + px]);
        if (!nearEdge && cv > 0.16) {
          const qb = Math.min(3, Math.max(0, quantBayer((cv - 0.14) * 1.35, 3, px, py)));
          const bc = BOLT_PAL[qb];
          const alpha = qb >= 2 ? 255 : qb >= 1 ? 210 : (bayerAt(px, py) < 0.6 ? 165 : 0);
          if (alpha > 0) setPx(buf, ox + px, coreOy + py, bc[0], bc[1], bc[2], alpha);
        }
      }
    }
  }
}

/** Paint slanted pixel rain curtain (crisp 1px diagonal rain streaks, semi-transparent lavender-indigo). */
function paintRainCurtain(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  let s = 918273;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // Draw ~170 crisp slanted pixel rain streaks (-1px X per 4px Y)
  for (let i = 0; i < 170; i++) {
    const x0 = Math.floor(rnd() * w);
    const y0 = Math.floor(rnd() * (h - 14));
    const len = 10 + Math.floor(rnd() * 18);
    const bright = rnd() > 0.72;
    const baseA = bright ? 168 : 112;
    for (let k = 0; k < len; k++) {
      const py = y0 + k;
      if (py >= h) break;
      const px = ((x0 - Math.floor(k / 4)) % w + w) % w;
      // Soft top/bottom fade on each rain streak (still crisp pixels!)
      const edgeFade = Math.min(1, Math.min(k + 1, len - k) / 3);
      const vFade = Math.sin((py / h) * Math.PI);
      const a = Math.round(baseA * edgeFade * (0.4 + 0.6 * vFade));
      if (a > 24) {
        setPx(buf, ox + px, oy + py, bright ? 186 : 132, bright ? 182 : 134, bright ? 226 : 186, a);
      }
    }
  }
}

/** Paint dithered horizontal pixel mist ribbon (sits softly between distant cloud mountain layers). */
function paintMistRibbon(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  for (let py = 0; py < h; py++) {
    const ny = Math.abs((py / (h - 1)) * 2 - 1);
    for (let px = 0; px < w; px++) {
      const nx = Math.abs((px / (w - 1)) * 2 - 1);
      const wave = 0.5 + 0.5 * Math.sin(px * 0.08 + py * 0.04);
      const env = Math.max(0, 1 - ny * ny) * Math.max(0, 1 - nx * nx * 0.85) * (0.65 + 0.35 * wave);
      if (env > 0.12 && bayerAt(px, py) < env * 0.72) {
        setPx(buf, ox + px, oy + py, 126, 122, 184, 150);
      }
    }
  }
}

/** Paint far pixel-art mountain silhouette (two layered receding cool-indigo Han mountain ranges). */
function paintFarMountains(buf: Uint8ClampedArray, ox: number, oy: number, w: number, h: number) {
  // Back misty ridge (higher, lighter, cooler) + Front ridge (darker slate-indigo)
  const ridgeY = (x: number, back: boolean) => {
    const u = x / w;
    if (back) {
      const raw =
        0.52
        - 0.24 * Math.exp(-Math.pow((u - 0.22) / 0.13, 2))
        - 0.34 * Math.exp(-Math.pow((u - 0.56) / 0.16, 2))
        - 0.22 * Math.exp(-Math.pow((u - 0.84) / 0.12, 2))
        - 0.04 * Math.sin(u * Math.PI * 14);
      return Math.round((raw * h) / 2) * 2;
    }
    const raw =
      0.66
      - 0.22 * Math.exp(-Math.pow((u - 0.12) / 0.14, 2))
      - 0.20 * Math.exp(-Math.pow((u - 0.38) / 0.15, 2))
      - 0.26 * Math.exp(-Math.pow((u - 0.72) / 0.15, 2))
      - 0.16 * Math.exp(-Math.pow((u - 0.94) / 0.10, 2))
      - 0.03 * Math.cos(u * Math.PI * 18);
    return Math.round((raw * h) / 2) * 2;
  };

  for (let px = 0; px < w; px++) {
    const yBack = ridgeY(px, true);
    const yFront = ridgeY(px, false);
    for (let py = 0; py < h; py++) {
      if (py >= yFront) {
        const dBot = (py - yFront) / Math.max(1, h - yFront);
        const q = quantBayer(dBot, 2, px, py);
        const col = q < 1 ? [54, 56, 98] : [42, 44, 82];
        // Crisp 1px pale ridge rim on upper slope
        const rim = py === yFront ? 14 : 0;
        setPx(buf, ox + px, oy + py, col[0] + rim, col[1] + rim, col[2] + rim + 6, 255);
      } else if (py >= yBack) {
        const dBot = (py - yBack) / Math.max(1, yFront - yBack);
        const q = quantBayer(dBot, 2, px, py);
        const col = q < 1 ? [82, 84, 134] : [68, 70, 118];
        const rim = py === yBack ? 18 : 0;
        setPx(buf, ox + px, oy + py, col[0] + rim, col[1] + rim, col[2] + rim + 8, 255);
      }
    }
  }
}

export interface PixelSkyAtlas {
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
}

/** Generate the 512x512 procedural pixel-art cloud / rain / mist / mountain atlas (NearestFilter, hard edges). */
export function buildPixelSkyAtlas(): PixelSkyAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(ATLAS_W, ATLAS_H);
  const buf = img.data;

  // 1) Towering Cumulonimbus Mountain A (0..255, 0..143) + Core (0..255, 144..287)
  const lobesA: PuffLobe[] = [
    // Broad flat base shelves
    { cx: 44, cy: 120, r: 28, depth: 0.2 }, { cx: 78, cy: 116, r: 34, depth: 0.4 },
    { cx: 122, cy: 114, r: 38, depth: 0.6 }, { cx: 168, cy: 116, r: 34, depth: 0.5 },
    { cx: 208, cy: 120, r: 28, depth: 0.3 }, { cx: 228, cy: 124, r: 20, depth: 0.2 },
    // Mid cauliflower turrets
    { cx: 68, cy: 90, r: 28, depth: 0.5 }, { cx: 102, cy: 80, r: 34, depth: 0.8 },
    { cx: 146, cy: 84, r: 32, depth: 0.7 }, { cx: 186, cy: 94, r: 26, depth: 0.5 },
    // Towering crown & flared anvil top
    { cx: 94, cy: 52, r: 28, depth: 0.9 }, { cx: 128, cy: 40, r: 30, depth: 1.0 },
    { cx: 160, cy: 52, r: 26, depth: 0.85 }, { cx: 112, cy: 26, r: 22, depth: 1.0 },
    { cx: 146, cy: 28, r: 22, depth: 0.95 }, { cx: 78, cy: 36, r: 20, depth: 0.75 },
    { cx: 178, cy: 38, r: 20, depth: 0.70 },
  ];
  paintCloudAndCore(buf, 0, 0, 256, 144, 144, lobesA, 134, false, true);

  // 2) Wide Twin-Peak Cumulonimbus Mountain B (256..511, 0..143) + Core (256..511, 144..287)
  const lobesB: PuffLobe[] = [
    { cx: 36, cy: 122, r: 26, depth: 0.25 }, { cx: 72, cy: 116, r: 34, depth: 0.5 },
    { cx: 114, cy: 114, r: 36, depth: 0.6 }, { cx: 158, cy: 114, r: 36, depth: 0.65 },
    { cx: 198, cy: 118, r: 32, depth: 0.45 }, { cx: 228, cy: 124, r: 22, depth: 0.2 },
    // Left sub-peak
    { cx: 76, cy: 84, r: 30, depth: 0.75 }, { cx: 92, cy: 56, r: 24, depth: 0.9 },
    { cx: 64, cy: 66, r: 20, depth: 0.65 },
    // Right taller cauliflower turret
    { cx: 148, cy: 82, r: 32, depth: 0.8 }, { cx: 180, cy: 86, r: 28, depth: 0.7 },
    { cx: 164, cy: 50, r: 28, depth: 1.0 }, { cx: 140, cy: 40, r: 22, depth: 0.9 },
    { cx: 186, cy: 44, r: 24, depth: 0.95 }, { cx: 162, cy: 28, r: 20, depth: 1.0 },
  ];
  paintCloudAndCore(buf, 256, 0, 256, 144, 144, lobesB, 134, false, true);

  // 3) Low Stratus Horizon Cloud Shelf (0..255, 288..383)
  const lobesShelf: PuffLobe[] = [
    { cx: 28, cy: 76, r: 18, depth: 0.3 }, { cx: 56, cy: 70, r: 24, depth: 0.5 },
    { cx: 90, cy: 66, r: 26, depth: 0.7 }, { cx: 126, cy: 62, r: 28, depth: 0.9 },
    { cx: 164, cy: 66, r: 26, depth: 0.8 }, { cx: 198, cy: 70, r: 24, depth: 0.5 },
    { cx: 226, cy: 76, r: 18, depth: 0.3 }, { cx: 108, cy: 48, r: 20, depth: 0.85 },
    { cx: 144, cy: 48, r: 20, depth: 0.9 }, { cx: 74, cy: 54, r: 18, depth: 0.65 },
  ];
  paintCloudAndCore(buf, 0, 288, 256, 96, -1, lobesShelf, 86, true, true);

  // 4) Compact Billowing Punch-Through Puff Card (256..383, 288..383)
  const lobesPuff: PuffLobe[] = [
    { cx: 34, cy: 62, r: 22, depth: 0.4 }, { cx: 64, cy: 58, r: 28, depth: 0.8 },
    { cx: 94, cy: 62, r: 22, depth: 0.5 }, { cx: 52, cy: 38, r: 22, depth: 0.95 },
    { cx: 78, cy: 40, r: 20, depth: 0.9 }, { cx: 64, cy: 30, r: 18, depth: 1.0 },
  ];
  paintCloudAndCore(buf, 256, 288, 128, 96, -1, lobesPuff, 80, false, true);

  // 5) Dithered Horizontal Mist Ribbon (384..511, 288..383)
  paintMistRibbon(buf, 384, 288, 128, 96);

  // 6) Slanted Pixel Rain Curtain (0..255, 384..511)
  paintRainCurtain(buf, 0, 384, 256, 128);

  // 7) Far Layered Pixel Mountain Silhouette Ridge (256..511, 384..511)
  paintFarMountains(buf, 256, 384, 256, 128);

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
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
  flashAge: number;
  flashLife: number;
}

function makeSpriteQuad(
  tex: THREE.Texture,
  u0: number, v0: number, u1: number, v1: number,
  w: number, h: number,
  opts: { additive?: boolean; transparent?: boolean; alphaTest?: number; tint?: number; opacity?: number; renderOrder?: number },
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  // Flip V because Canvas y=0 is top (UV v=1)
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
    transparent: opts.transparent ?? true,
    alphaTest: opts.alphaTest ?? 0.02,
    opacity: opts.opacity ?? 1.0,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !opts.transparent && !opts.additive,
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

/**
 * 3D Layered Pixel-Art Horizon Ring (Cloud Mountains, Slanted Rain Curtains, Mist Ribbons, Far Mountains)
 * + Complete Low-Tier Fallback Cloud Deck & Punch-Through Sweeper Cards!
 */
/**
 * Build a crisp 256x256 procedural pixel-art atlas strictly for the Low-Tier Phase-2 Top-Down Cloud Sea
 * (NearestFilter, hard edges, narrow 4x4 Bayer seams — viewed from ABOVE looking down over the terrace rim!):
 *   - (0..127, 0..127): Top-down billowing cloud-top bank A (lit upper-left crests -> deep indigo shadows)
 *   - (128..255, 0..127): Top-down billowing cloud-top bank B (elongated drifting stratus puffs)
 *   - (0..127, 128..255): Deeper shadowed cloud-sea under-deck C
 *   - (128..255, 128..255): Glowing ragged fire-hole rift (amber-lit cloud rim + wildfire ribbons below!)
 */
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
    buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
  };

  // Top-down cloud-top palette (lit lavender-slate tops -> mid slate-violet -> deep storm indigo shadows)
  const TOP_PAL: ReadonlyArray<readonly [number, number, number]> = [
    [34, 32, 76],   // deep valley indigo
    [54, 52, 110],  // shadow flank
    [84, 82, 152],  // mid cloud billow
    [124, 122, 192],// lit crest
    [168, 166, 224],// bright upper-left highlight
  ];

  const paintTopCloud = (ox: number, oy: number, lobes: PuffLobe[], darkShift = 0) => {
    const lx = -0.64, ly = -0.64; // sunlit from upper-left!
    for (let py = 0; py < 128; py++) {
      for (let px = 0; px < 128; px++) {
        let bestH = -1;
        let bestShade = 0;
        for (let i = 0; i < lobes.length; i++) {
          const L = lobes[i];
          const dx = px - L.cx;
          const dy = py - L.cy;
          const d2 = dx * dx + dy * dy;
          const r2 = L.r * L.r;
          if (d2 <= r2) {
            const d = Math.sqrt(d2) / L.r;
            const nx = dx / L.r;
            const ny = dy / L.r;
            const nz = Math.sqrt(Math.max(0.06, 1 - nx * nx - ny * ny));
            const hScore = L.depth + nz * 0.55;
            if (hScore > bestH) {
              bestH = hScore;
              const ndl = nx * lx + ny * ly + nz * 0.62;
              bestShade = Math.max(0, Math.min(1, 0.20 + ndl * 0.62 + L.depth * 0.24 - darkShift));
            }
          }
        }
        if (bestH >= 0) {
          const q = Math.min(4, Math.max(0, quantBayer(bestShade, 4, px, py)));
          const [r, g, b] = TOP_PAL[q];
          setP(ox + px, oy + py, r, g, b, 255);
        }
      }
    }
  };

  // Bank A: dense billowing cumulus top cluster
  paintTopCloud(0, 0, [
    { cx: 34, cy: 64, r: 26, depth: 0.25 }, { cx: 64, cy: 62, r: 34, depth: 0.65 },
    { cx: 94, cy: 66, r: 26, depth: 0.30 }, { cx: 52, cy: 40, r: 26, depth: 0.78 },
    { cx: 80, cy: 44, r: 24, depth: 0.72 }, { cx: 48, cy: 84, r: 24, depth: 0.40 },
    { cx: 78, cy: 82, r: 24, depth: 0.42 }, { cx: 64, cy: 52, r: 22, depth: 0.95 },
    { cx: 32, cy: 48, r: 18, depth: 0.45 }, { cx: 98, cy: 52, r: 18, depth: 0.35 },
  ], 0.0);

  // Bank B: elongated east-flowing cloud ridge
  paintTopCloud(128, 0, [
    { cx: 24, cy: 66, r: 20, depth: 0.25 }, { cx: 48, cy: 60, r: 26, depth: 0.55 },
    { cx: 74, cy: 58, r: 28, depth: 0.80 }, { cx: 98, cy: 64, r: 24, depth: 0.50 },
    { cx: 112, cy: 70, r: 14, depth: 0.22 }, { cx: 62, cy: 42, r: 22, depth: 0.92 },
    { cx: 86, cy: 46, r: 20, depth: 0.76 }, { cx: 40, cy: 78, r: 20, depth: 0.35 },
    { cx: 70, cy: 78, r: 22, depth: 0.45 },
  ], 0.04);

  // Bank C: deeper shadowed under-deck clouds (richer dark indigo so bright upper clouds pop above it!)
  paintTopCloud(0, 128, [
    { cx: 36, cy: 64, r: 30, depth: 0.25 }, { cx: 66, cy: 64, r: 38, depth: 0.55 },
    { cx: 94, cy: 66, r: 28, depth: 0.30 }, { cx: 54, cy: 42, r: 28, depth: 0.65 },
    { cx: 82, cy: 44, r: 26, depth: 0.55 }, { cx: 56, cy: 86, r: 28, depth: 0.35 },
    { cx: 84, cy: 84, r: 26, depth: 0.35 },
  ], 0.30);

  // Quadrant D (128..255, 128..255): Glowing ragged fire-sea crater hole seen from above!
  for (let py = 0; py < 128; py++) {
    for (let px = 0; px < 128; px++) {
      const nx = (px - 62) / 51;
      const ny = (py - 64) / 42;
      const ang = Math.atan2(ny, nx);
      const warp =
        0.16 * Math.sin(ang * 2 + 0.9)
        + 0.11 * Math.cos(ang * 3 - 0.6)
        + 0.07 * Math.sin(ang * 5 + 1.4)
        + 0.04 * Math.cos(ang * 7 - 0.3);
      const d = Math.hypot(nx * 0.96, ny * 1.04) + warp;
      if (d > 1.12) continue;

      let r = 0, g = 0, b = 0, a = 255;
      if (d > 0.92) {
        // Outer dark storm cloud lip overhanging the torn rift
        const t = (d - 0.92) / 0.20;
        if (t > 0.72 && bayerAt(px, py) < (t - 0.72) / 0.28) continue;
        const q = quantBayer(1 - t * 0.65, 2, px, py);
        const c = q >= 1 ? [62, 52, 98] : [42, 36, 76];
        [r, g, b] = c;
      } else if (d > 0.68) {
        // Warm molten amber-rose fire-lit inner cloud wall
        const t = (0.92 - d) / 0.24;
        const q = quantBayer(t, 3, px, py);
        const pal: ReadonlyArray<readonly [number, number, number]> = [
          [134, 68, 78],
          [208, 102, 52],
          [244, 148, 56],
          [255, 192, 86],
        ];
        [r, g, b] = pal[Math.min(3, q)];
      } else {
        // Deep fire-sea pit below: dark scorched terrain crossed by winding organic wildfire rivers & hot ember pools!
        const w1 = ny - 0.22 * Math.sin(nx * 3.4 + 0.5) - 0.09 * Math.cos(nx * 6.8 - 0.8) + 0.06;
        const w2 = (ny + nx * 0.58) - 0.26 * Math.sin(nx * 2.5 - 1.1) - 0.18;
        const w3 = (ny - nx * 0.44) + 0.20 * Math.cos(nx * 3.8 + 0.7) + 0.24;
        const river1 = Math.max(0, 1 - Math.abs(w1) * 4.2);
        const river2 = Math.max(0, 1 - Math.abs(w2) * 5.0) * 0.88;
        const river3 = Math.max(0, 1 - Math.abs(w3) * 5.6) * 0.75;
        const pool = Math.max(0, 0.55 + 0.45 * Math.sin(nx * 4.1 + ny * 2.3) * Math.cos(ny * 4.7 - nx * 1.9)) * 0.46;
        const centerGlow = Math.max(0, 1 - d / 0.70);
        const heat = Math.min(1, Math.max(river1, river2, river3) * (0.85 + 0.22 * centerGlow) + pool * centerGlow);
        const qh = quantBayer(heat, 4, px, py);
        if (qh >= 4) {
          [r, g, b] = [255, 232, 134]; // blazing gold-white wildfire core
        } else if (qh === 3) {
          [r, g, b] = [255, 152, 42];  // vivid molten orange
        } else if (qh === 2) {
          [r, g, b] = [212, 74, 30];   // crimson-orange fire skirt
        } else if (qh === 1) {
          [r, g, b] = [132, 48, 30];   // smoldering ember ash
        } else {
          [r, g, b] = [62, 36, 28];    // dark scorched ground
        }
      }
      setP(128 + px, 128 + py, r, g, b, a);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { canvas, tex };
}

function makeFlatSeaQuad(
  tex: THREE.Texture,
  u0: number, v0: number, u1: number, v1: number,
  w: number, d: number,
  opts: { tint?: number; opacity?: number; renderOrder?: number; toneMapped?: boolean; depthWrite?: boolean },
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
    alphaTest: 0.45,
    opacity: opts.opacity ?? 1.0,
    depthWrite: opts.depthWrite ?? true,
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

export class PixelSkyCardRing {
  readonly group = new THREE.Group();
  readonly atlas: PixelSkyAtlas;
  private p2SeaAtlas: PixelSkyAtlas;
  private p2SeaGroup = new THREE.Group();
  private p2SeaCards: Array<{ mesh: THREE.Mesh; baseX: number; speed: number; spanX: number; isHole?: boolean }> = [];

  private cards: CardInstance[] = [];
  private lowCards: CardInstance[] = [];
  private punchCards: CardInstance[] = [];
  private lowFallback = false;
  private p2Mode = false;
  private t = 0;
  private flashTimer = 1.9;
  private stepAcc = 0;

  constructor() {
    this.group.name = 'pixelSkyCardRing';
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
        transparent?: boolean;
        alphaTest?: number;
        withCore?: boolean;
        lowOnly?: boolean;
        punchCard?: boolean;
        renderOrder?: number;
      } = {},
    ) => {
      const m = makeSpriteQuad(tex, u0, v0, u1, v1, w, h, {
        tint: opts.tint ?? 0xffffff,
        opacity: opts.opacity ?? 1.0,
        transparent: opts.transparent ?? false,
        alphaTest: opts.alphaTest ?? 0.5,
        renderOrder: opts.renderOrder ?? -4,
      });
      m.position.set(x, y, z);
      if (opts.rotY) m.rotation.y = opts.rotY;
      this.group.add(m);

      let coreMesh: THREE.Mesh | undefined;
      if (opts.withCore) {
        coreMesh = makeSpriteQuad(tex, u0, v0 + 144, u1, v1 + 144, w, h, {
          additive: true,
          transparent: true,
          alphaTest: 0.01,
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
        flashAge: 99,
        flashLife: 0.32,
      };
      if (opts.punchCard) {
        m.visible = false;
        this.punchCards.push(inst);
      } else if (opts.lowOnly) {
        m.visible = false;
        if (coreMesh) coreMesh.visible = false;
        this.lowCards.push(inst);
      } else {
        this.cards.push(inst);
      }
    };

    // ── ALWAYS-ON FAR HORIZON RING (ALL TIERS: High, Mid, Low!) ──
    // Layer 0 (farthest, z = -285..-305): Pixel-art far mountain silhouettes (lighter & cooler indigo!)
    for (const [mx, mz, mw, mh, ry] of [
      [-210, -285, 220, 92,  0.14],
      [   0, -298, 240, 102, 0.00],
      [ 210, -285, 220, 92, -0.14],
      [-310, -170, 210, 86,  0.85],
      [ 310, -170, 210, 86, -0.85],
    ] as const) {
      addCard(256, 384, 512, 512, mx, 18, mz, mw, mh, {
        rotY: ry, tint: 0xccd0f0, layer: 0, alphaTest: 0.5, renderOrder: -5,
      });
    }

    // Layer 1 (z = -258..-274): Far distant cumulonimbus cloud mountain cards (lighter & cooler, slow drift 0.6 m/s, internal flash!)
    for (const [cx, cy, cz, cw, ch, useB] of [
      [-228, 44, -264, 165, 92, false],
      [ -76, 48, -272, 178, 98, true],
      [  86, 52, -270, 182, 102, false],
      [ 238, 45, -262, 166, 92, true],
    ] as const) {
      addCard(useB ? 256 : 0, 0, useB ? 512 : 256, 144, cx, cy, cz, cw, ch, {
        drift: 0.55, spanX: 640, layer: 1, tint: 0xd0d2f0, withCore: true, renderOrder: -4,
      });
    }

    // Mist ribbons softly separating Layer 1 & Layer 2 cloud mountains!
    for (const [mx, my, mz, mw, mh] of [
      [-170, 18, -242, 160, 48],
      [   8, 16, -248, 175, 50],
      [ 185, 19, -242, 160, 48],
    ] as const) {
      addCard(384, 288, 512, 384, mx, my, mz, mw, mh, {
        drift: 0.85, spanX: 600, layer: 1, transparent: true, alphaTest: 0.01, opacity: 0.58, renderOrder: -3,
      });
    }

    // Layer 2 (z = -222..-238): Mid-far darker storm cloud mountains + hanging slanted pixel rain curtains!
    for (const [cx, cy, cz, cw, ch, useB] of [
      [-176, 36, -228, 146, 82, true],
      [ -16, 38, -234, 152, 86, false],
      [ 148, 40, -226, 156, 88, true],
    ] as const) {
      addCard(useB ? 256 : 0, 0, useB ? 512 : 256, 144, cx, cy, cz, cw, ch, {
        drift: 1.15, spanX: 560, layer: 2, tint: 0xaaacd8, withCore: true, renderOrder: -3,
      });
      // Hanging slanted pixel rain curtain directly beneath each mid-far storm cloud base!
      addCard(0, 384, 256, 512, cx, cy - ch * 0.56, cz + 3, cw * 0.86, 58, {
        drift: 1.15, spanX: 560, layer: 2, transparent: true, alphaTest: 0.01, opacity: 0.72, renderOrder: -2,
      });
    }

    // Layer 3 (z = -188..-204): Lower horizon cloud shelves catching subtle warm fire-sea bounce + distant rain!
    for (const [cx, cy, cz, cw, ch] of [
      [-132, 18, -196, 134, 46],
      [  36, 17, -202, 142, 48],
      [ 192, 19, -194, 130, 46],
    ] as const) {
      addCard(0, 288, 256, 384, cx, cy, cz, cw, ch, {
        drift: 1.75, spanX: 520, layer: 3, tint: 0x9896c6, renderOrder: -2,
      });
      addCard(0, 384, 256, 512, cx, cy - 22, cz + 2, cw * 0.76, 44, {
        drift: 1.75, spanX: 520, layer: 3, transparent: true, alphaTest: 0.01, opacity: 0.54, renderOrder: -1,
      });
    }

    // ── LOW-TIER FALLBACK PIXEL CLOUD DECK (replaces volumetric clouds & old blocky boxes on Low tier!) ──
    // All cards placed comfortably within camera.far=400 from Hero Hold cam (26, 17, 230)!
    const lowHoldCards: ReadonlyArray<readonly [number, number, number, number, number, boolean, boolean]> = [
      // Colossal upper-right Hero Hold thunderhead peak (layered cumulonimbus mountains + internal lightning core!)
      [126, 18, -112, 168, 98, false, true],
      [182, 10,  -82, 152, 88, true,  true],
      [ 72,  8, -124, 136, 78, true,  false],
      // Supporting NW/N storm peaks
      [ -96,  4, -120, 146, 80, true,  true],
      [-168,  2,  -92, 138, 76, false, false],
      // Upper-left lightning anvil lip
      [ -28, 44,  -54,  98, 48, false, true],
      // Layered pixel cloud-sea shelves framing the rock pillar & carving a ragged lower-right fire crater!
      [ -82, -24,  28, 148, 56, false, false],
      [ -20, -26,  62, 140, 52, true,  false],
      [-126, -20, -26, 144, 54, true,  false],
      [  22, -22, -48, 128, 48, false, false],
      [ 152, -24,  24, 136, 54, false, false],
      [ 112, -30,  92, 142, 50, true,  false],
      [ -52, -34, 108, 138, 50, false, false],
    ];
    for (let i = 0; i < lowHoldCards.length; i++) {
      const [x, y, z, w, h, useB, hasCore] = lowHoldCards[i];
      const isSea = y < -10;
      addCard(
        isSea ? 0 : (useB ? 256 : 0),
        isSea ? 288 : 0,
        isSea ? 256 : (useB ? 512 : 256),
        isSea ? 384 : 144,
        x, y, z, w, h,
        { drift: isSea ? 2.0 : 0.7, spanX: 520, tint: i % 2 === 0 ? 0xa6a8d4 : 0x8e90c0, withCore: hasCore, lowOnly: true, renderOrder: 1 },
      );
    }

    // Low-tier Cloud Punch-Through sweeper puff cards rushing past the camera!
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      addCard(256, 288, 384, 384, side * (16 + (i % 3) * 14), 10 + i * 8, 95 + i * 12, 44, 32, {
        lowOnly: true, punchCard: true, tint: 0xa2a0d4, renderOrder: 12,
      });
    }

    // ── LOW-TIER PHASE-2 TOP-DOWN PIXEL CLOUD SEA (drifting sunlit/shadowed cloud tops + glowing fire holes!) ──
    this.p2SeaGroup.name = 'lowTierP2CloudSea';
    this.p2SeaGroup.visible = false;
    this.group.add(this.p2SeaGroup);
    const seaTex = this.p2SeaAtlas.tex;
    // Continuous deep indigo base cloud-sea floor well below the terrace so ZERO bare blue void leaks between cloud cards!
    const baseDeckGeo = new THREE.PlaneGeometry(240, 180);
    baseDeckGeo.rotateX(-Math.PI / 2);
    const baseDeckMat = new THREE.MeshBasicMaterial({ color: 0x222048, fog: false, toneMapped: true });
    const baseDeck = new THREE.Mesh(baseDeckGeo, baseDeckMat);
    baseDeck.position.set(0, -10.4, -18);
    baseDeck.frustumCulled = false;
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
        renderOrder: quad === 3 ? 3 : quad === 2 ? 0 : 1,
        toneMapped: quad !== 3,
        depthWrite: quad !== 3,
      });
      m.position.set(x, y, z);
      if (rotY !== 0) m.rotation.y = rotY;
      this.p2SeaGroup.add(m);
      this.p2SeaCards.push({ mesh: m, baseX: x, speed, spanX, isHole: quad === 3 });
    };

    // Layer 1 (deeper under-deck clouds at y = -7.8..-7.0m, slow east drift 0.85 m/s)
    const deepSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      [-52, -32, 42, 32], [-18, -36, 40, 32], [18, -36, 40, 32], [52, -32, 42, 32],
      [-50, -12, 36, 30], [ 50, -12, 36, 30], [-48,  10, 38, 30], [48,  10, 38, 30],
      [-32, -52, 48, 34], [  4, -54, 48, 34], [38, -52, 48, 34],
      [-28,  24, 42, 28], [ 28,  24, 42, 28],
    ];
    for (let i = 0; i < deepSpecs.length; i++) {
      const [x, z, w, d] = deepSpecs[i];
      addSeaCard(2, x, -7.8 + (i % 3) * 0.22, z, w, d, 0.85, 148, 0xc2c0e8);
    }

    // Layer 2 (upper bright sunlit/shadowed billowing cloud-top banks at y = -2.8..-2.2m, steady east drift 1.85 m/s)
    // Positioned cleanly inside the Phase-2 top-down combat camera rim (N/W/E/S) framing the glowing fire rifts!
    const topSpecs: ReadonlyArray<readonly [number, number, number, number, 0 | 1]> = [
      [-40, -20, 24, 15, 0], [-19, -20, 18, 14, 1], [  0, -20, 18, 14, 0], [ 20, -20, 20, 14, 1], [ 42, -20, 24, 15, 0],
      [-34, -32, 28, 20, 1], [ -4, -34, 28, 20, 0], [ 24, -32, 28, 20, 1], [ 52, -30, 28, 20, 0],
      [-24, -12, 18, 15, 0], [ 24, -12, 18, 15, 1],
      [-23,   4, 19, 17, 1], [ 23,   4, 19, 17, 0],
      [-20,  18, 24, 16, 0], [  4,  20, 24, 16, 1], [ 24,  18, 24, 16, 0],
    ];
    for (let i = 0; i < topSpecs.length; i++) {
      const [x, z, w, d, q] = topSpecs[i];
      addSeaCard(q, x, -2.75 + (i % 4) * 0.16, z, w, d, 1.85, 128, i % 2 === 0 ? 0xf0eeff : 0xdad8fa);
    }

    // Glowing fire-sea holes placed squarely inside the unobstructed Phase-2 top-down combat cloud sea
    // (at y = -2.15m, North parapet z=-17.2 projects to z=-24.5 -> holes at z=-27.6..-29.0 & x=±22.6 sit 100% open!)
    const holeSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [  2.0, -29.0, 12.8,  8.2,  0.14],
      [-10.4, -27.6, 10.4,  7.4, -0.58],
      [ 14.4, -27.8, 10.2,  7.2,  1.92],
      [-22.6,  -3.5,  9.2, 10.6,  1.28],
      [ 22.6,  -3.5,  9.2, 10.6, -1.18],
    ];
    for (const [hx, hz, hw, hd, hRot] of holeSpecs) {
      addSeaCard(3, hx, -2.15, hz, hw, hd, 0.0, 140, 0xffffff, hRot);
    }
  }

  private lowDeckElevated = false;

  /** Enable/disable the Low-tier cloud card deck (true = Low tier, false = High/Mid volumetric tier). */
  setLowFallback(on: boolean, elevatedDeck = false, p2Mode = false) {
    // Keep High/Mid volumetric tiers 100% free of 2D cloud card occluders; only show cards on Low tier!
    for (const c of this.cards) {
      c.mesh.visible = on;
      if (c.coreMesh) c.coreMesh.visible = on;
    }
    if (this.lowFallback === on && this.lowDeckElevated === elevatedDeck && this.p2Mode === p2Mode) return;
    this.lowFallback = on;
    this.lowDeckElevated = elevatedDeck;
    this.p2Mode = p2Mode;
    const showLowHold = on && elevatedDeck && !p2Mode;
    for (const c of this.lowCards) {
      c.mesh.visible = showLowHold;
      if (c.coreMesh) c.coreMesh.visible = showLowHold;
    }
    this.p2SeaGroup.visible = on && p2Mode;
    if (!on) {
      for (const p of this.punchCards) p.mesh.visible = false;
    }
  }

  /** Trigger an internal lightning flash on a horizon/low-tier cloud card! */
  flashCard(idx?: number) {
    const pool = this.lowFallback ? [...this.cards, ...this.lowCards].filter(c => c.coreMesh) : this.cards.filter(c => c.coreMesh);
    if (!pool.length) return;
    const pick = pool[idx != null ? idx % pool.length : Math.floor(Math.random() * pool.length)];
    pick.flashAge = 0;
    pick.flashLife = 0.28 + Math.random() * 0.14;
  }

  /** Update 12-fps stepped horizontal parallax drift, lightning core flashes, and Low-tier punch-through sweep! */
  update(dt: number, yFarOffset: number, punchAmt = 0, camPos?: THREE.Vector3) {
    this.t += dt;
    this.group.position.y = yFarOffset;

    this.flashTimer -= dt;
    if (this.flashTimer <= 0) {
      this.flashTimer = 2.0 + Math.random() * 2.2;
      this.flashCard();
    }

    // 12-fps stepped drift & flash rhythm (matches volumetric clouds & Blaze!)
    this.stepAcc += dt;
    const doStep = this.stepAcc >= 1 / 12;
    if (doStep) this.stepAcc = 0;

    const all = this.lowFallback ? [...this.cards, ...this.lowCards] : this.cards;
    for (const c of all) {
      if (c.flashAge < c.flashLife) c.flashAge += dt;
      if (c.coreMesh) {
        const mat = c.coreMesh.material as THREE.MeshBasicMaterial;
        if (c.flashAge < c.flashLife) {
          const u = c.flashAge / c.flashLife;
          mat.opacity = u < 0.25 ? 0.95 : u < 0.55 ? 0.55 : Math.max(0, 1 - (u - 0.55) / 0.45) * 0.45;
        } else {
          mat.opacity = 0;
        }
      }
      if (doStep && c.driftSpeed > 0.01) {
        const half = c.spanX * 0.5;
        const stepT = Math.floor(this.t * 12) / 12;
        let nx = c.baseX + stepT * c.driftSpeed;
        nx = ((((nx + half) % c.spanX) + c.spanX) % c.spanX) - half;
        c.mesh.position.x = nx;
        if (c.coreMesh) c.coreMesh.position.x = nx;
      }
    }

    // Low-tier Phase-2 Top-Down Pixel Cloud Sea: keep locked right beneath the terrace at y = 0 world plane,
    // drift sunlit cloud-top banks eastward at 12 fps, and pulse fire-hole rifts warmly!
    if (this.p2SeaGroup.visible) {
      this.p2SeaGroup.position.y = -yFarOffset;
      if (doStep) {
        const stepT = Math.floor(this.t * 12) / 12;
        const pulse = 0.88 + 0.14 * Math.sin(stepT * 6.0);
        for (const sc of this.p2SeaCards) {
          if (sc.isHole) {
            (sc.mesh.material as THREE.MeshBasicMaterial).color.setRGB(pulse * 1.15, pulse * 1.05, pulse * 0.92);
          } else if (sc.speed > 0.01) {
            const half = sc.spanX * 0.5;
            let nx = sc.baseX + stepT * sc.speed;
            nx = ((((nx + half) % sc.spanX) + sc.spanX) % sc.spanX) - half;
            sc.mesh.position.x = nx;
          }
        }
      }
    }

    // Low-tier Cloud Punch-Through: sweep pixel billow cards rapidly downward past the lens!
    if (this.lowFallback && punchAmt > 0.04 && camPos) {
      for (let i = 0; i < this.punchCards.length; i++) {
        const p = this.punchCards[i];
        p.mesh.visible = true;
        const phase = ((this.t * 2.4 + i * 0.31) % 1.0);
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

  /** Export the 512x512 pixel-art atlas zoomed 2x nearest-neighbor (1024x1024) as PNG data URL for self-check! */
  exportAtlas2xDataUrl(): string {
    const c2 = document.createElement('canvas');
    c2.width = ATLAS_W * 2;
    c2.height = ATLAS_H * 2;
    const g = c2.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    // Subtle dark-indigo backdrop so transparent rain streaks, mist dots & lightning cores read crystal-clear!
    g.fillStyle = '#181a32';
    g.fillRect(0, 0, c2.width, c2.height);
    g.drawImage(this.atlas.canvas, 0, 0, c2.width, c2.height);
    return c2.toDataURL('image/png');
  }

  dispose() {
    this.atlas.tex.dispose();
    this.p2SeaAtlas.tex.dispose();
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
