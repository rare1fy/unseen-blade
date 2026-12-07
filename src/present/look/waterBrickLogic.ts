// Pure brick-water tile layout and quantized wave math (W2 comparison variant).
// Zero Three.js or DOM dependencies — safe to import anywhere and test directly in vitest.
import { RIVER_CELL, NATURAL_WATER_Y, type RiverSpan } from '../asm/riverBankLogic';
import { NATURAL_WAVES, NATURAL_PRESETS, DEFAULT_NATURAL_PRESET, bankWaveDamp, type NaturalWaterPreset } from './waterNaturalLogic';

/** Available integer-voxel tile widths (m): 2 cells = 0.14 m, 4 cells = 0.28 m, 6 cells = 0.42 m, 8 cells = 0.56 m. */
export const BRICK_TILE_SMALL = RIVER_CELL * 2; // 0.14 m
export const BRICK_TILE_STD = RIVER_CELL * 4;   // 0.28 m
export const BRICK_TILE_MID = RIVER_CELL * 6;   // 0.42 m
export const BRICK_TILE_LOW = RIVER_CELL * 8;   // 0.56 m

/** Vertical quantization step: half a scene voxel (0.035 m = 3.5 cm) so waves visibly march in discrete LEGO steps. */
export const BRICK_STEP_Y = RIVER_CELL * 0.5;   // 0.035 m

/** Resting tile top height (m): 0.26 m below bank top (within 0.21–0.28 m spec band), strictly below -0.14 m bridge underside even at max crest. */
export const BRICK_BASE_Y = NATURAL_WATER_Y - 0.01; // -0.26 m

/** Mid-river wave half-amplitude before quantization (m): 2 * 0.095 = 0.19 m (≈ 2.7 scene cells, within 2–3 cell spec). */
export const BRICK_WAVE_HALF_AMP = 0.095;

/** Strict upper vertical displacement cap (m) so even crest + splash ripple stays strictly below -0.14 m bridge underside. */
export const BRICK_MAX_UP_Y = BRICK_STEP_Y * 3; // +0.105 m -> max world Y = -0.155 m < -0.14 m
export const BRICK_MIN_DOWN_Y = -BRICK_STEP_Y * 5; // -0.175 m (plunge depth on splash impact)

/** Default High-tier brick tile size (tunable via setBrickTileOverride for 14 cm vs 28 cm A/B inspection). */
let highTileOverride: number | null = null;

export function setBrickTileOverride(sizeM: number | null): number | null {
  if (sizeM === null) {
    highTileOverride = null;
  } else if (Math.abs(sizeM - BRICK_TILE_SMALL) < 0.02) {
    highTileOverride = BRICK_TILE_SMALL;
  } else if (Math.abs(sizeM - BRICK_TILE_STD) < 0.02) {
    highTileOverride = BRICK_TILE_STD;
  }
  return highTileOverride;
}

export function getBrickTileOverride(): number | null {
  return highTileOverride;
}

/** Active tile width (m) for each quality tier (Mid/Low use larger tiles while still stepping & glistening). */
export function brickTileSizeForTier(tier: 'ultra' | 'high' | 'mid' | 'low'): number {
  const hi = highTileOverride ?? BRICK_TILE_STD;
  if (tier === 'ultra' || tier === 'high') return hi;
  if (tier === 'mid') return hi <= BRICK_TILE_SMALL + 0.01 ? BRICK_TILE_STD : BRICK_TILE_MID;
  return hi <= BRICK_TILE_SMALL + 0.01 ? BRICK_TILE_MID : BRICK_TILE_LOW;
}

/** Quantize continuous vertical displacement (m) to discrete half-voxel LEGO steps with strict bridge/bank clearance clamp. */
export function quantizeBrickY(rawY: number): number {
  const q = Math.round(rawY / BRICK_STEP_Y) * BRICK_STEP_Y;
  return Math.max(BRICK_MIN_DOWN_Y, Math.min(BRICK_MAX_UP_Y, q));
}

/** Pure CPU equivalent of the brick-water vertex shader vertical displacement (for unit tests & clearance proofs). */
export function brickWaveStepY(
  x: number,
  z: number,
  t: number,
  preset: NaturalWaterPreset = DEFAULT_NATURAL_PRESET,
  shoreDist = 2.0,
  tier: 'high' | 'mid' | 'low' = 'high',
): number {
  const p = NATURAL_PRESETS[preset];
  const damp = bankWaveDamp(shoreDist);
  const count = tier === 'high' ? 5 : tier === 'mid' ? 3 : 2;
  const weightNorm = tier === 'high' ? 1.0 : tier === 'mid' ? 1.0 / 0.78 : 1.0 / 0.61;
  let h = 0;
  for (let i = 0; i < count; i++) {
    const w = NATURAL_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const phase = (x * w.dx + z * w.dz) * k - t * w.speed * p.flowScale * k;
    h += Math.sin(phase) * w.ampWeight * weightNorm;
  }
  const ampScale = p.halfAmp / NATURAL_PRESETS.swift.halfAmp;
  const rawY = h * BRICK_WAVE_HALF_AMP * ampScale * damp;
  return quantizeBrickY(rawY);
}

export interface BrickTileInstance {
  x: number;
  z: number;
  shoreDist: number;
  size: number;
}

/**
 * Lay out non-overlapping square LEGO water tiles covering the full extended river span [span.x0..span.x1].
 * Visible interior & near-wall zones use `tileSize`; far horizon extensions (> 16 m beyond arena) use 0.56 m tiles.
 */
export function planBrickTiles(
  span: RiverSpan,
  sampleShore: (wx: number, wz: number) => number,
  tileSize: number,
): BrickTileInstance[] {
  const out: BrickTileInstance[] = [];
  const z0 = span.z0 - 0.24;
  const z1 = span.z1 + 0.24;
  const farSize = Math.max(tileSize, 0.84);
  const innerLo = Math.max(span.x0, Math.floor((span.innerX0 - 10.0) / farSize) * farSize);
  const innerHi = Math.min(span.x1, Math.ceil((span.innerX1 + 10.0) / farSize) * farSize);

  const emitZone = (xa: number, xb: number, sz: number) => {
    if (xb - xa < sz * 0.5) return;
    const nx = Math.max(1, Math.ceil((xb - xa) / sz));
    const nz = Math.max(1, Math.ceil((z1 - z0) / sz));
    const zStart = (z0 + z1) * 0.5 - (nz * sz) * 0.5;
    for (let j = 0; j < nz; j++) {
      const wz = zStart + (j + 0.5) * sz;
      for (let i = 0; i < nx; i++) {
        const wx = xa + (i + 0.5) * sz;
        const sd = sampleShore(wx, wz);
        out.push({ x: wx, z: wz, shoreDist: sd, size: sz });
      }
    }
  };

  if (innerLo > span.x0 + 0.5) {
    const nxL = Math.ceil((innerLo - span.x0) / farSize);
    emitZone(innerLo - nxL * farSize, innerLo, farSize);
  }
  const innerN = Math.max(1, Math.ceil((innerHi - innerLo) / tileSize));
  const innerEnd = innerLo + innerN * tileSize;
  emitZone(innerLo, innerEnd, tileSize);
  if (span.x1 > innerEnd + 0.5) emitZone(innerEnd, span.x1, farSize);
  return out;
}
