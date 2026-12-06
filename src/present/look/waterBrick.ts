// Translucent glossy bevelled LEGO brick-water surface comparison variant (W2).
// Features:
//   - Sculpted 3D bevelled square polycarbonate tiles with narrow seams and deep vertical skirts (zero gaps when stepping)
//   - Quantized half-voxel (3.5 cm) vertical wave stepping driven by W1's 5 wave trains + 16-slot WaterRipplePool
//   - Mid-river peak-to-trough 2–3 scene cells (14–21 cm), strictly capped below bridge deck underside (-0.14 m)
//   - Glossy sky/moon Fresnel reflections + tile-by-tile wave-crest specular glints + bevel rim refraction
//   - Translucent shore tiles revealing submerged Step 2 voxel earth shelf -> deep opaque dark mid-river
//   - White/pale foam bricks: shore-lapping rows, bridge-piling/rock V-wakes, and sparse downstream-drifting white tiles
//   - Single InstancedMesh draw call when CAPS.instancing is true; single merged BufferGeometry fallback otherwise
//   - Tier-adaptive tile size (Mid/Low use larger tiles while preserving stepping, glints, reflection, and all foam)
//   - 100% WebGL1 (GLSL ES 1.00) compatible
import * as THREE from 'three';
import { CRAFTU } from './craft';
import { WATERU } from './water';
import { QUALITY } from './quality';
import { CAPS } from '../engine/perfOpts';
import type { NaturalRiverData } from '../asm/riverBank';
import {
  DEFAULT_NATURAL_PRESET,
  NATURAL_PRESETS,
  NATURAL_PRESET_LIST,
  RIPPLE_POOL_CAP,
  WaterRipplePool,
  resolveNaturalPreset,
  type NaturalWaterPreset,
} from './waterNaturalLogic';
import {
  BRICK_BASE_Y,
  BRICK_MAX_UP_Y,
  BRICK_MIN_DOWN_Y,
  BRICK_STEP_Y,
  BRICK_WAVE_HALF_AMP,
  brickTileSizeForTier,
  planBrickTiles,
  type BrickTileInstance,
} from './waterBrickLogic';
import { registerActiveWaterHandle, type NaturalWaterHandle } from './waterNatural';

const MAX_OBS = 12;
const MAX_RIPPLES = RIPPLE_POOL_CAP; // 16

/** Sample shoreTex CPU-side at world (wx, wz) for per-tile shore distance without vertex texture fetches. */
function sampleShoreDistCpu(data: NaturalRiverData, wx: number, wz: number): number {
  const img = data.shoreTex.image as unknown as { data: Uint8Array; width: number; height: number };
  const r = data.shoreRect;
  const u = Math.max(0, Math.min(0.9999, (wx - r.x) * r.z));
  const v = Math.max(0, Math.min(0.9999, (wz - r.y) * r.w));
  const ix = Math.min(img.width - 1, Math.floor(u * img.width));
  const iz = Math.min(img.height - 1, Math.floor(v * img.height));
  const k = (iz * img.width + ix) * 4;
  return (img.data[k] / 255) * 3.0;
}

interface UnitTileBuffers {
  pos: number[];
  nrm: number[];
  part: number[]; // 0 = flat top, 0.5 = bevel chamfer, 1.0 = vertical translucent skirt
  idx: number[];
}

/**
 * Build crisp 10-triangle LEGO water tile prism (top face + 4 deep vertical sidewalls down to y = -0.34).
 * Flush polycarbonate spacing (ho = 0.493 -> hairline 1.4% seam) eliminates ugly dark grout slits while
 * preserving razor-sharp 3D stepped vertical crystal sidewalls and analytical bevel highlights in FS.
 */
function buildUnitBevelTile(): UnitTileBuffers {
  const pos: number[] = [];
  const nrm: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];

  const ho = 0.500;   // flush contact between adjacent LEGO polycarbonate tiles (zero see-through vertical crack; crisp bevel & hairline seam shaded in FS)
  const yBot = -0.34; // solid vertical skirt depth (> max step delta so stepping never opens holes)

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nx: number, ny: number, nz: number,
    partVal: number,
  ) => {
    const base = pos.length / 3;
    const pts = [p0, p1, p2, p3];
    for (const p of pts) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(nx, ny, nz);
      part.push(partVal);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Glossy flat top face (+Y normal, analytical bevel edge shaded in fragment shader)
  pushQuad(
    [-ho, 0, -ho], [-ho, 0, ho], [ho, 0, ho], [ho, 0, -ho],
    0, 1, 0, 0.0,
  );

  // 4 solid translucent vertical sidewalls (exposed whenever a tile steps above its neighbor)
  pushQuad([-ho, yBot, -ho], [-ho, 0, -ho], [ho, 0, -ho], [ho, yBot, -ho], 0, 0, -1, 1.0);
  pushQuad([-ho, 0, ho], [-ho, yBot, ho], [ho, yBot, ho], [ho, 0, ho], 0, 0, 1, 1.0);
  pushQuad([-ho, yBot, -ho], [-ho, yBot, ho], [-ho, 0, ho], [-ho, 0, -ho], -1, 0, 0, 1.0);
  pushQuad([ho, 0, -ho], [ho, 0, ho], [ho, yBot, ho], [ho, yBot, -ho], 1, 0, 0, 1.0);

  return { pos, nrm, part, idx };
}

/** Build instanced geometry (1 draw call) with per-instance `aTilePos = (wx, wz, shoreDist, tileSize)`. */
function buildInstancedBrickGeo(tiles: readonly BrickTileInstance[]): THREE.InstancedBufferGeometry {
  const unit = buildUnitBevelTile();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(unit.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(unit.nrm, 3));
  geo.setAttribute('aTilePart', new THREE.Float32BufferAttribute(unit.part, 1));
  geo.setIndex(unit.idx);

  const count = tiles.length;
  const tilePos = new Float32Array(count * 4);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const t = tiles[i];
    const k = i * 4;
    tilePos[k] = t.x;
    tilePos[k + 1] = t.z;
    tilePos[k + 2] = t.shoreDist;
    tilePos[k + 3] = t.size;
    if (t.x - t.size < minX) minX = t.x - t.size;
    if (t.x + t.size > maxX) maxX = t.x + t.size;
    if (t.z - t.size < minZ) minZ = t.z - t.size;
    if (t.z + t.size > maxZ) maxZ = t.z + t.size;
  }
  geo.setAttribute('aTilePos', new THREE.InstancedBufferAttribute(tilePos, 4));
  geo.instanceCount = count;

  // Explicit conservative world-space bounding box & sphere so frustum culling never clips the extended river
  const box = new THREE.Box3(
    new THREE.Vector3(minX, -0.8, minZ),
    new THREE.Vector3(maxX, 0.5, maxZ),
  );
  geo.boundingBox = box;
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return geo;
}

/** Fallback merged non-instanced BufferGeometry (for environments where CAPS.instancing is false). */
function buildMergedBrickGeo(tiles: readonly BrickTileInstance[]): THREE.BufferGeometry {
  const unit = buildUnitBevelTile();
  const vPer = unit.pos.length / 3;
  const iPer = unit.idx.length;
  const count = tiles.length;
  const totalV = count * vPer;
  const totalI = count * iPer;

  const pos = new Float32Array(totalV * 3);
  const nrm = new Float32Array(totalV * 3);
  const part = new Float32Array(totalV);
  const tilePos = new Float32Array(totalV * 4);
  const idx = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let t = 0; t < count; t++) {
    const tile = tiles[t];
    const vBase = t * vPer;
    const iBase = t * iPer;
    for (let v = 0; v < vPer; v++) {
      const dst = vBase + v;
      pos[dst * 3] = unit.pos[v * 3];
      pos[dst * 3 + 1] = unit.pos[v * 3 + 1];
      pos[dst * 3 + 2] = unit.pos[v * 3 + 2];
      nrm[dst * 3] = unit.nrm[v * 3];
      nrm[dst * 3 + 1] = unit.nrm[v * 3 + 1];
      nrm[dst * 3 + 2] = unit.nrm[v * 3 + 2];
      part[dst] = unit.part[v];
      tilePos[dst * 4] = tile.x;
      tilePos[dst * 4 + 1] = tile.z;
      tilePos[dst * 4 + 2] = tile.shoreDist;
      tilePos[dst * 4 + 3] = tile.size;
    }
    for (let j = 0; j < iPer; j++) {
      idx[iBase + j] = vBase + unit.idx[j];
    }
    if (tile.x - tile.size < minX) minX = tile.x - tile.size;
    if (tile.x + tile.size > maxX) maxX = tile.x + tile.size;
    if (tile.z - tile.size < minZ) minZ = tile.z - tile.size;
    if (tile.z + tile.size > maxZ) maxZ = tile.z + tile.size;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('aTilePart', new THREE.BufferAttribute(part, 1));
  geo.setAttribute('aTilePos', new THREE.BufferAttribute(tilePos, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const box = new THREE.Box3(
    new THREE.Vector3(minX, -0.8, minZ),
    new THREE.Vector3(maxX, 0.5, maxZ),
  );
  geo.boundingBox = box;
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return geo;
}

function tierToNum(): number {
  return QUALITY.tier === 'ultra' || QUALITY.tier === 'high' ? 2 : QUALITY.tier === 'mid' ? 1 : 0;
}

/**
 * Create the W2 translucent glossy bevelled LEGO brick-water surface for a river room.
 * Shares W1's banks, water level, shoreline SDF, obstacles, and WaterRipplePool.
 */
export function createBrickWaterSurface(data: NaturalRiverData): NaturalWaterHandle {
  const ripples = new WaterRipplePool(MAX_RIPPLES);
  let curPreset: NaturalWaterPreset = DEFAULT_NATURAL_PRESET;
  const initP = NATURAL_PRESETS[curPreset];

  const obsArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_OBS; i++) {
    const o = data.obstacles[i];
    if (o) {
      const kindCode = o.kind === 'pile' ? 1 : o.kind === 'driftwood' ? 2 : 3;
      obsArr.push(new THREE.Vector4(o.x, o.z, o.radius, kindCode));
    } else {
      obsArr.push(new THREE.Vector4(9999, 9999, 0.01, 0));
    }
  }
  const ripArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) ripArr.push(new THREE.Vector4(0, 0, 99, 0));

  const uWaveAmp = { value: BRICK_WAVE_HALF_AMP };
  const uFlowSpeed = { value: data.span.flowSpeed * initP.flowScale };
  const uFlowScale = { value: initP.flowScale };
  const uGlintStr = { value: initP.glintStr };
  const uFoamStr = { value: initP.foamStr };
  const uTier = { value: tierToNum() };
  const uRippleCount = { value: 0 };
  const uObsCount = { value: Math.min(MAX_OBS, data.obstacles.length) };
  const uFlowDir = { value: new THREE.Vector2(data.span.flowDir[0], data.span.flowDir[1]) };
  const uShoreTex = { value: data.shoreTex };
  const uShoreRect = { value: data.shoreRect };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90, // keep base GGX matte so our crisp glossy polycarbonate reflections & tile glints shine cleanly
    metalness: 0.0,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    fog: true,
  });

  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = CRAFTU.uCraftTime;
    sh.uniforms.uWaveAmp = uWaveAmp;
    sh.uniforms.uFlowSpeed = uFlowSpeed;
    sh.uniforms.uFlowScale = uFlowScale;
    sh.uniforms.uGlintStr = uGlintStr;
    sh.uniforms.uFoamStr = uFoamStr;
    sh.uniforms.uTier = uTier;
    sh.uniforms.uShoreTex = uShoreTex;
    sh.uniforms.uShoreRect = uShoreRect;
    sh.uniforms.uFlowDir = uFlowDir;
    sh.uniforms.uObs = { value: obsArr };
    sh.uniforms.uObsCount = uObsCount;
    sh.uniforms.uRipples = { value: ripArr };
    sh.uniforms.uRippleCount = uRippleCount;
    sh.uniforms.uWaterSkyCol = WATERU.uWaterSkyCol;
    sh.uniforms.uWaterDayK = WATERU.uWaterDayK;
    sh.uniforms.uWaterRain = WATERU.uWaterRain;

    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
    attribute vec4 aTilePos;   // x = centerX, y = centerZ, z = shoreDist, w = tileSize
    attribute float aTilePart; // 0 = top, 1 = vertical skirt
    uniform float uTime, uWaveAmp, uFlowSpeed, uFlowScale, uFoamStr, uTier;
    uniform vec2 uFlowDir;
    uniform vec4 uObs[${MAX_OBS}];
    uniform int uObsCount;
    uniform vec4 uRipples[${MAX_RIPPLES}];
    uniform int uRippleCount;
    varying vec3 vWPos;
    varying vec3 vTileNrm;
    varying vec2 vTileCenter;
    varying vec2 vTileLocal;
    varying float vTileSize;
    varying float vTilePart;
    varying float vShoreDist;
    varying float vStepY;
    varying float vTileFoam;
    varying vec2 vTileVar;
    varying vec2 vWaveSlope;

    float bwVHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float bwTrain(vec2 p, vec2 dir, float wl, float spd, float wt, inout vec2 grad) {
      float k = 6.2831853 / wl;
      float ph = dot(p, dir) * k - uTime * spd * uFlowScale * k;
      float s = sin(ph);
      float c = cos(ph) * k * wt;
      grad += dir * c;
      return s * wt;
    }`);

    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `
    vec2 tCenter = aTilePos.xy;
    float tShore = aTilePos.z;
    float tSize = aTilePos.w;
    float damp = 0.42 + 0.58 * smoothstep(0.0, 1.25, max(0.0, tShore));
    vec2 grad = vec2(0.0);
    float wSum = 0.0;
    float wNorm = (uTier > 1.5) ? 1.0 : (uTier > 0.5 ? 1.282 : 1.639);
    wSum += bwTrain(tCenter, vec2(0.955,  0.296), 3.60, 1.62, 0.34 * wNorm, grad);
    wSum += bwTrain(tCenter, vec2(0.912, -0.410), 2.45, 1.42, 0.27 * wNorm, grad);
    if (uTier > 0.5) {
      wSum += bwTrain(tCenter, vec2(0.760,  0.650), 1.62, 1.24, 0.17 * wNorm, grad);
    }
    if (uTier > 1.5) {
      wSum += bwTrain(tCenter, vec2(0.680, -0.733), 1.12, 1.08, 0.13 * wNorm, grad);
      wSum += bwTrain(tCenter, vec2(0.970,  0.243), 0.76, 1.85, 0.09 * wNorm, grad);
    }
    float rawY = wSum * uWaveAmp * damp;
    vec2 waveSlope = grad * (uWaveAmp * damp);

    // W1 WaterRipplePool drives stepped LEGO tile plunge & rebound rings!
    float ripH = 0.0;
    float ripCrest = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      if (i >= uRippleCount) break;
      vec4 rp = uRipples[i];
      float age = rp.z;
      if (age < 0.0 || age > 3.2) continue;
      float d = length(tCenter - rp.xy);
      float rad = age * 2.55 + 0.22;
      float band = d - rad;
      float env = exp(-band * band * 2.15) * exp(-age * 1.05) * rp.w;
      float ring = sin(band * 5.8 - 1.2) * env;
      float crater = -exp(-d * d * 1.45) * exp(-age * 2.6) * rp.w * 0.95;
      ripH += (ring * 0.085 + crater * 0.145);
      ripCrest += abs(ring) * 1.05 + exp(-d * d * 2.4) * exp(-age * 5.2) * rp.w * 0.85;
    }

    // Crisp discrete half-voxel LEGO quantization (step = 0.035 m), strictly clamped < bridge deck underside
    float stepY = floor((rawY + ripH) / ${BRICK_STEP_Y.toFixed(4)} + 0.5) * ${BRICK_STEP_Y.toFixed(4)};
    stepY = clamp(stepY, ${BRICK_MIN_DOWN_Y.toFixed(4)}, ${BRICK_MAX_UP_Y.toFixed(4)});

    // Per-tile deterministic ID, crystal variation, and foam state evaluated ONCE per tile vertex (ZERO fragment scanline drift!)
    vec2 tileIdx = floor(tCenter / max(0.10, tSize) + 0.5);
    float tv1 = bwVHash(tileIdx) - 0.5;
    float tv2 = bwVHash(tileIdx + vec2(17.3, 41.7)) - 0.5;
    float vStepLift = clamp((stepY + 0.09) / 0.195, 0.0, 1.0);

    // Foam 3a: Intermittent shore-lapping foam tufts right along the waterline
    float shoreWave = sin(tCenter.x * 1.55 - uTime * uFlowSpeed * 1.65 + tv1 * 3.1) * 0.5 + 0.5;
    float shoreWave2 = sin(tCenter.x * 0.72 + uTime * uFlowSpeed * 0.6 + tileIdx.y * 1.3) * 0.5 + 0.5;
    float isShoreFoam = (1.0 - smoothstep(0.05, 0.25, tShore)) * step(0.54 - vStepLift * 0.22, shoreWave * 0.68 + shoreWave2 * 0.32);

    // Foam 3b: Bridge piling, driftwood & river rock V-wake white tiles trailing downstream
    float wakeFoam = 0.0;
    vec2 fDir = normalize(uFlowDir);
    vec2 fPerp = vec2(-fDir.y, fDir.x);
    for (int i = 0; i < ${MAX_OBS}; i++) {
      if (i >= uObsCount) break;
      vec4 ob = uObs[i];
      if (ob.w < 0.5) continue;
      vec2 rel = tCenter - ob.xy;
      float along = dot(rel, fDir);
      float across = abs(dot(rel, fPerp));
      float rad = ob.z;
      float kindK = (ob.w > 2.5) ? 0.72 : 1.0;
      float bow = step(length(rel + fDir * rad * 0.45), rad + tSize * 0.85) * 0.90 * kindK;
      if (along > -0.15 && along < 3.6) {
        float armHalf = rad * 0.58 + max(0.0, along) * 0.29;
        float onArm = 1.0 - smoothstep(0.06, tSize * 1.02, abs(across - armHalf));
        float lenFade = 1.0 - smoothstep(0.35, 3.5, along);
        float march = step(0.32, fract((along - uTime * uFlowSpeed * 1.2) * 1.15 + (tv1 + 0.5) * 0.35));
        wakeFoam = max(wakeFoam, onArm * lenFade * (0.48 + 0.52 * march) * kindK);
      }
      wakeFoam = max(wakeFoam, bow);
    }

    // Foam 3c: Sparse downstream-drifting mid-river white foam tiles (exact integer tile coords -> crisp solid tiles!)
    float driftStep = floor(uTime * uFlowSpeed * 1.05 / max(0.14, tSize));
    float driftCoordX = tileIdx.x - driftStep;
    float driftSeed = bwVHash(vec2(driftCoordX, tileIdx.y));
    float driftPair = bwVHash(vec2(floor(driftCoordX * 0.5), tileIdx.y));
    float isDriftWhite = (step(0.962, driftSeed) + step(0.984, driftPair) * 0.85) * smoothstep(0.30, 0.80, tShore);

    // Foam 3d: Splash ripple crest white bricks
    float ripFoam = smoothstep(0.28, 0.76, clamp(ripCrest, 0.0, 1.5));
    float foamMask = clamp(max(max(isShoreFoam * 0.92, wakeFoam * 0.98), max(isDriftWhite * 0.88, ripFoam * 1.0)) * uFoamStr, 0.0, 1.0);

    // Scale unit tile XZ by tileSize, keep skirt Y crisp in world metres, translate to tile center + stepY
    vec3 transformed = vec3(
      tCenter.x + position.x * tSize,
      position.y + stepY,
      tCenter.y + position.z * tSize
    );

    vTileCenter = tCenter;
    vTileLocal = position.xz;
    vTileSize = tSize;
    vTilePart = aTilePart;
    vShoreDist = tShore;
    vStepY = stepY;
    vTileFoam = foamMask;
    vTileVar = vec2(tv1, tv2);
    vWaveSlope = waveSlope;
    vTileNrm = normalize(normal);
    vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    uniform float uTime, uFlowSpeed, uGlintStr, uFoamStr, uTier, uWaterRain;
    uniform sampler2D uShoreTex;
    uniform vec4 uShoreRect;
    uniform vec3 uWaterSkyCol;
    uniform float uWaterDayK;
    varying vec3 vWPos;
    varying vec3 vTileNrm;
    varying vec2 vTileCenter;
    varying vec2 vTileLocal;
    varying float vTileSize;
    varying float vTilePart;
    varying float vShoreDist;
    varying float vStepY;
    varying float vTileFoam;
    varying vec2 vTileVar;
    varying vec2 vWaveSlope;`);

    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
      // Sample exact shoreline SDF at tile center so each tile is a crisp uniform LEGO brick color
      vec2 sUv = clamp((vTileCenter - uShoreRect.xy) * uShoreRect.zw, vec2(0.0), vec2(1.0));
      vec4 shoreData = texture2D(uShoreTex, sUv);
      float shoreDist = shoreData.r * 3.0;
      float shelfMask = shoreData.g;

      float dayFactor = clamp(uWaterDayK, 0.0, 1.0);
      vec3 V = normalize(cameraPosition - vWPos);
      // Light vector matched to northern sky sun/moon, angled slightly eastward so specular sparkles dance across wave crests instead of forming one flat headlight patch
      vec3 L = normalize(mix(vec3(-0.24, 0.72, -0.65), vec3(0.32, 0.78, -0.54), smoothstep(0.45, 0.90, dayFactor)));
      vec3 sunCol = (dayFactor < 0.25)
        ? vec3(0.72, 0.84, 1.00)
        : (dayFactor < 0.65)
          ? vec3(1.00, 0.80, 0.48)
          : vec3(1.00, 0.96, 0.86);

      // Preserve real Three.js cast shadows (bridges, banks, reeds, actors cast crisp shadows onto the brick river)
      vec3 baseAlb = max(diffuseColor.rgb, vec3(0.04));
      float shadowLum = clamp(dot(outgoingLight / baseAlb, vec3(0.299, 0.587, 0.114)), 0.22, 1.18);

      // Analytical LEGO bevel along the outer 12% rim of each flat tile top (0 extra bevel tris!)
      float isTop = 1.0 - smoothstep(0.25, 0.75, vTilePart);
      float isSide = smoothstep(0.25, 0.75, vTilePart);
      float ax = abs(vTileLocal.x);
      float az = abs(vTileLocal.y);
      float edgeDist = max(ax, az);
      float isBevel = smoothstep(0.41, 0.47, edgeDist) * isTop;
      float seamDark = smoothstep(0.472, 0.50, edgeDist) * isTop;
      // Analytical bevel outward slope vector (points toward whichever edge of the square tile is closest)
      vec2 bevDir = (ax > az) ? vec2(sign(vTileLocal.x), 0.0) : vec2(0.0, sign(vTileLocal.y));
      // Constant per-tile crystal variation from vertex shader (ZERO scanline flicker!)
      float tVar = vTileVar.x;
      float tVar2 = vTileVar.y;
      vec3 topFlatN = normalize(vec3(-vWaveSlope.x * 0.48 + tVar * 0.08, 1.0, -vWaveSlope.y * 0.48 + tVar2 * 0.08));
      vec3 topBevN = normalize(vec3(bevDir.x * 0.54 - vWaveSlope.x * 0.22, 0.84, bevDir.y * 0.54 - vWaveSlope.y * 0.22));
      vec3 topN = normalize(mix(topFlatN, topBevN, isBevel));
      vec3 N = normalize(mix(topN, normalize(vTileNrm), isSide));

      // 1) Deep rich translucent LEGO crystal blue-teal (synced with time-of-day, NEVER pale chalky gray-white!)
      vec3 nightShal = vec3(0.042, 0.095, 0.125);
      vec3 duskShal  = vec3(0.072, 0.185, 0.205);
      vec3 dayShal   = vec3(0.098, 0.245, 0.268);
      vec3 colShallow = (dayFactor < 0.45)
        ? mix(nightShal, duskShal, smoothstep(0.05, 0.45, dayFactor))
        : mix(duskShal, dayShal, smoothstep(0.45, 0.92, dayFactor));

      vec3 nightMid  = vec3(0.015, 0.048, 0.076);
      vec3 duskMid   = vec3(0.025, 0.088, 0.122);
      vec3 dayMid    = vec3(0.036, 0.126, 0.168);
      vec3 colMid = (dayFactor < 0.45)
        ? mix(nightMid, duskMid, smoothstep(0.05, 0.45, dayFactor))
        : mix(duskMid, dayMid, smoothstep(0.45, 0.92, dayFactor));

      vec3 nightDeep = vec3(0.007, 0.022, 0.042);
      vec3 duskDeep  = vec3(0.012, 0.042, 0.068);
      vec3 dayDeep   = vec3(0.018, 0.062, 0.096);
      vec3 colDeep = (dayFactor < 0.45)
        ? mix(nightDeep, duskDeep, smoothstep(0.05, 0.45, dayFactor))
        : mix(duskDeep, dayDeep, smoothstep(0.45, 0.92, dayFactor));

      float deepT = smoothstep(0.10, 1.05, shoreDist);
      vec3 bodyCol = mix(colShallow, colMid, smoothstep(0.0, 0.52, deepT));
      bodyCol = mix(bodyCol, colDeep, smoothstep(0.38, 1.0, deepT));

      // Quantized step-height crystal luminosity: raised wave-crest tiles glow translucent aquamarine; troughs sink deep indigo!
      float stepLift = clamp((vStepY + 0.09) / 0.195, 0.0, 1.0);
      bodyCol *= (0.72 + 0.58 * stepLift);
      bodyCol += vec3(0.018, 0.068, 0.088) * smoothstep(0.55, 1.0, stepLift) * (0.45 + 0.55 * dayFactor);
      bodyCol += vec3(0.008, 0.016, 0.020) * tVar;

      // Crisp translucent polycarbonate edge refraction: luminous internal bevel lip + hairline crystal contact seam
      float innerGlow = smoothstep(0.35, 0.445, edgeDist) * (1.0 - smoothstep(0.455, 0.49, edgeDist)) * isTop;
      bodyCol += vec3(0.028, 0.082, 0.104) * innerGlow * (0.40 + 0.60 * dayFactor);
      bodyCol *= mix(1.0, 0.62, seamDark);

      // Exposed vertical step sidewalls: sun/camera-facing riser catches translucent aqua refraction, shaded side turns deep sapphire
      float sideLit = clamp(dot(normalize(vTileNrm), normalize(vec3(0.35, 0.2, 0.90))) * 0.5 + 0.5, 0.0, 1.0);
      vec3 sideCol = mix(bodyCol * 0.58, bodyCol * 1.48 + vec3(0.035, 0.105, 0.135) * dayFactor, sideLit);
      bodyCol = mix(bodyCol, sideCol, isSide);
      bodyCol *= (0.44 + 0.64 * shadowLum);

      // 2) Authentic glossy polycarbonate sky reflection + crisp selective specular glints (ZERO chalky glare patch!)
      float NdV = max(0.04, dot(N, V));
      float fresnel = pow(1.0 - NdV, 3.8);
      vec3 skyRefl = mix(uWaterSkyCol * vec3(0.54, 0.76, 0.92), uWaterSkyCol * 1.02, 0.28 + 0.72 * stepLift);
      float reflAmt = clamp((0.05 + 0.38 * fresnel) * (isTop * 1.0 + isSide * 0.25) * (0.45 + 0.55 * shadowLum), 0.04, 0.42);
      vec3 col = mix(bodyCol, skyRefl, reflAmt);

      // Selective jewel-like specular glints: ONLY individual raised wave-crest tiles & bevel rims flash brightly (zero flat white disc!)
      vec3 H = normalize(L + V);
      float NdH = max(0.0, dot(N, H));
      float crestMask = smoothstep(0.48, 0.92, stepLift);
      float glintPick = smoothstep(0.05, 0.45, tVar + 0.35 * crestMask);
      float tileSheen = pow(NdH, 96.0) * (0.08 + 0.26 * crestMask) * isTop;
      float tileMirror = pow(NdH, 280.0) * (0.35 + 1.05 * crestMask) * glintPick * isTop;
      float bevelSpark = pow(max(0.0, dot(topBevN, H)), 72.0) * (0.38 + 0.55 * crestMask) * isBevel;
      float crestRim = smoothstep(0.034, 0.072, vStepY) * (0.08 + 0.24 * pow(NdH, 32.0)) * (isBevel + isSide * 0.65);
      vec3 glintCol = mix(vec3(0.74, 0.88, 1.0), sunCol * 1.02 + vec3(0.06, 0.05, 0.03), dayFactor);
      col += glintCol * (tileSheen * 0.42 + tileMirror * 0.95 + bevelSpark * 0.62 + crestRim * 0.42) * uGlintStr * (0.32 + 0.68 * shadowLum);

      // 3) Foam Bricks (exact constant per-tile foam mask computed in vertex shader -> crisp solid LEGO foam pieces!)
      float foamMask = vTileFoam;
      float brickFoam = step(0.38, foamMask) * 0.55 + step(0.66, foamMask) * 0.45;
      vec3 foamCol = mix(vec3(0.42, 0.76, 0.84), vec3(0.86, 0.95, 0.98), step(0.66, foamMask)) * mix(0.62, 1.02, dayFactor);
      foamCol *= mix(0.55, 1.0, shadowLum);
      foamCol *= mix(1.0, 0.78, seamDark);
      col = mix(col, foamCol, brickFoam * 0.90);

      // Subtle crystal bevel rim on white foam tiles so grid seams stay razor-crisp
      col += vec3(0.05, 0.07, 0.08) * isBevel * brickFoam;

      // Translucency: crystal-clear shallow shore (0.36..0.52 revealing submerged Step 2 voxel earth shelf!) -> deep opaque dark mid-river (0.95)
      float baseAlpha = mix(0.36, 0.95, smoothstep(0.06, 0.86, shoreDist));
      baseAlpha = clamp(baseAlpha + isBevel * 0.08 + isSide * 0.07 - shelfMask * 0.07, 0.34, 0.96);
      float finalAlpha = clamp(max(baseAlpha, brickFoam * 0.90), 0.36, 0.97);

      outgoingLight = col;
      diffuseColor.a = finalAlpha;
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'brick_river_water_v1';

  let curTileSize = brickTileSizeForTier(QUALITY.tier);
  let curTileCount = 0;
  const useInstancing = CAPS.instancing;

  const buildGeoForSize = (sz: number): THREE.BufferGeometry => {
    const tiles = planBrickTiles(data.span, (wx, wz) => sampleShoreDistCpu(data, wx, wz), sz);
    curTileCount = tiles.length;
    return useInstancing ? buildInstancedBrickGeo(tiles) : buildMergedBrickGeo(tiles);
  };

  let curGeo = buildGeoForSize(curTileSize);
  const mesh = new THREE.Mesh(curGeo, mat);
  mesh.position.set(0, BRICK_BASE_Y, 0);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // extended ±44 m river always spans camera frustum
  mesh.renderOrder = 2;
  mesh.name = 'brickRiverSurface';
  mesh.userData.naturalRiverData = data;
  mesh.userData.waterKind = 'brickRiver';

  const applyPreset = (id: NaturalWaterPreset) => {
    curPreset = id;
    const p = NATURAL_PRESETS[id];
    const ampScale = p.halfAmp / NATURAL_PRESETS.swift.halfAmp;
    uWaveAmp.value = BRICK_WAVE_HALF_AMP * ampScale;
    uFlowSpeed.value = data.span.flowSpeed * p.flowScale;
    uFlowScale.value = p.flowScale;
    uGlintStr.value = p.glintStr;
    uFoamStr.value = p.foamStr;
  };

  const syncTier = () => {
    uTier.value = tierToNum();
    const wantSize = brickTileSizeForTier(QUALITY.tier);
    if (Math.abs(wantSize - curTileSize) > 0.005) {
      const oldGeo = curGeo;
      curTileSize = wantSize;
      curGeo = buildGeoForSize(curTileSize);
      mesh.geometry = curGeo;
      oldGeo.dispose();
    }
  };

  const update = () => {
    const now = CRAFTU.uCraftTime.value;
    const maxSlots = uTier.value > 1.5 ? MAX_RIPPLES : uTier.value > 0.5 ? 6 : 4;
    const list = ripples.active(now);
    const n = Math.min(maxSlots, list.length);
    for (let i = 0; i < n; i++) {
      const r = list[i];
      ripArr[i].set(r.x, r.z, Math.max(0, now - r.startTime), r.strength);
    }
    for (let i = n; i < MAX_RIPPLES; i++) {
      ripArr[i].set(0, 0, 99, 0);
    }
    uRippleCount.value = n;
  };

  const handle: NaturalWaterHandle = {
    mesh,
    data,
    ripples,
    get preset() { return curPreset; },
    set preset(v: NaturalWaterPreset) { applyPreset(v); },
    setPreset(name: string) {
      const resolved = resolveNaturalPreset(name);
      if (!resolved) return null;
      applyPreset(resolved);
      return resolved;
    },
    addRipple(x: number, z: number, strength = 0.85) {
      ripples.add(x, z, strength, CRAFTU.uCraftTime.value);
    },
    syncTier,
    update,
    info() {
      const p = NATURAL_PRESETS[curPreset];
      return {
        preset: curPreset,
        presetCn: p.cn,
        presets: NATURAL_PRESET_LIST,
        tier: QUALITY.tier,
        activeRipples: ripples.active(CRAFTU.uCraftTime.value).length,
        obstacles: data.obstacles.map(o => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), radius: +o.radius.toFixed(2), kind: o.kind })),
        flowDir: [data.span.flowDir[0], data.span.flowDir[1]],
        flowSpeed: +(data.span.flowSpeed * p.flowScale).toFixed(2),
        level: data.span.waterY,
        tileSize: +curTileSize.toFixed(3),
        tileCount: curTileCount,
        instanced: useInstancing,
      };
    },
    dispose() {
      registerActiveWaterHandle(null, handle);
      ripples.clear();
      curGeo.dispose();
      mat.dispose();
      data.shoreTex.dispose();
    },
  };

  mesh.userData.disposeNaturalWater = () => handle.dispose();
  registerActiveWaterHandle(handle);
  applyPreset(curPreset);
  return handle;
}
