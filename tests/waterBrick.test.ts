import { describe, it, expect, afterEach } from 'vitest';
import {
  NATURAL_WATER_Y,
  OLD_WATER_Y,
  RIVER_CELL,
  effectiveWaterLook,
  findNaturalRiverSpan,
  setWaterLookOverride,
  usesNewRiverBank,
  waterLevelAt,
} from '../src/present/asm/riverBankLogic';
import { ROOM_MAPS, mapShape, mapStage } from '../src/present/asm/roomMaps';
import {
  BRICK_BASE_Y,
  BRICK_MAX_UP_Y,
  BRICK_MIN_DOWN_Y,
  BRICK_STEP_Y,
  BRICK_TILE_LOW,
  BRICK_TILE_MID,
  BRICK_TILE_SMALL,
  BRICK_TILE_STD,
  brickTileSizeForTier,
  brickWaveStepY,
  planBrickTiles,
  quantizeBrickY,
  setBrickTileOverride,
} from '../src/present/look/waterBrickLogic';
import { NATURAL_PRESET_LIST } from '../src/present/look/waterNaturalLogic';

afterEach(() => {
  setWaterLookOverride(null);
  setBrickTileOverride(null);
});

describe('W2 translucent brick-water pure logic', () => {
  it('defaults hj_broken_bridge to natural, switches cleanly to brick only on pilot map, and leaves other maps legacy', () => {
    const broken = ROOM_MAPS.find(m => m.id === 'hj_broken_bridge')!;
    const pro = ROOM_MAPS.find(m => m.id === 'pro_bridge')!;
    const mill = ROOM_MAPS.find(m => m.id === 'hj_mill')!;
    const islands = ROOM_MAPS.find(m => m.id === 'islands')!;

    mapStage(broken);
    const spBroken = mapShape(broken);
    // Default MUST stay natural!
    expect(effectiveWaterLook(spBroken)).toBe('natural');
    expect(usesNewRiverBank(spBroken)).toBe(true);

    // Override switches pilot room to brick while keeping W1 banks & extended span
    setWaterLookOverride('brick');
    expect(effectiveWaterLook(spBroken)).toBe('brick');
    expect(usesNewRiverBank(spBroken)).toBe(true);
    expect(waterLevelAt(spBroken, 0, 4)).toBe(NATURAL_WATER_Y);
    expect(findNaturalRiverSpan(spBroken)).not.toBeNull();

    // Non-pilot maps stay strictly legacy even when override is 'brick'
    for (const m of [pro, mill, islands]) {
      mapStage(m);
      const sp = mapShape(m);
      expect(effectiveWaterLook(sp)).toBe('old');
      expect(usesNewRiverBank(sp)).toBe(false);
      expect(waterLevelAt(sp, 0, 0)).toBe(OLD_WATER_Y);
      expect(findNaturalRiverSpan(sp)).toBeNull();
    }

    // Resetting override restores natural default
    setWaterLookOverride(null);
    expect(effectiveWaterLook(spBroken)).toBe('natural');
  });

  it('quantizes vertical wave steps strictly to 0.035 m half-cells, spans 2-3 cells mid-river, and stays below bridge underside', () => {
    const BRIDGE_UNDERSIDE_Y = -2 * RIVER_CELL; // -0.14 m
    const BANK_TOP_Y = 0.0;

    expect(BRICK_BASE_Y + BRICK_MAX_UP_Y).toBeLessThan(BRIDGE_UNDERSIDE_Y);
    expect(BRICK_BASE_Y + BRICK_MAX_UP_Y).toBeLessThan(BANK_TOP_Y);

    // Direct quantization check
    for (const raw of [-0.5, -0.12, -0.05, 0, 0.02, 0.06, 0.09, 0.4]) {
      const q = quantizeBrickY(raw);
      expect(q).toBeGreaterThanOrEqual(BRICK_MIN_DOWN_Y - 1e-6);
      expect(q).toBeLessThanOrEqual(BRICK_MAX_UP_Y + 1e-6);
      const steps = q / BRICK_STEP_Y;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    }

    // Spatial/temporal sampling across all presets & quality tiers
    for (const preset of NATURAL_PRESET_LIST) {
      for (const tier of ['high', 'mid', 'low'] as const) {
        let minY = Infinity;
        let maxY = -Infinity;
        const distinctSteps = new Set<number>();
        for (let t = 0; t < 6; t += 0.25) {
          for (let x = -18; x <= 18; x += 1.4) {
            for (const z of [2.0, 4.9, 7.6]) {
              const y = brickWaveStepY(x, z, t, preset, 2.0, tier);
              minY = Math.min(minY, y);
              maxY = Math.max(maxY, y);
              distinctSteps.add(Math.round(y / BRICK_STEP_Y));
              expect(BRICK_BASE_Y + y).toBeLessThan(BRIDGE_UNDERSIDE_Y);
              expect(BRICK_BASE_Y + y).toBeLessThan(BANK_TOP_Y);
            }
          }
        }
        // Every tier must visibly step through multiple discrete half-voxel levels
        expect(distinctSteps.size).toBeGreaterThanOrEqual(4);
        if (preset === 'swift' && tier === 'high') {
          // Mid-river peak-to-trough spans 2-3 scene cells (0.14..0.21 m)
          expect(maxY - minY).toBeGreaterThanOrEqual(RIVER_CELL * 1.9);
          expect(maxY - minY).toBeLessThanOrEqual(RIVER_CELL * 3.1);
        }
      }
    }
  });

  it('planBrickTiles covers the entire wall-piercing river span and scales cleanly across tiers', () => {
    const broken = ROOM_MAPS.find(m => m.id === 'hj_broken_bridge')!;
    mapStage(broken);
    const sp = mapShape(broken);
    setWaterLookOverride('brick');
    const span = findNaturalRiverSpan(sp)!;
    expect(span).not.toBeNull();

    // Tier tile sizing scales larger on mid/low
    expect(brickTileSizeForTier('high')).toBe(BRICK_TILE_STD);
    expect(brickTileSizeForTier('mid')).toBe(BRICK_TILE_MID);
    expect(brickTileSizeForTier('low')).toBe(BRICK_TILE_LOW);

    setBrickTileOverride(BRICK_TILE_SMALL);
    expect(brickTileSizeForTier('high')).toBe(BRICK_TILE_SMALL);
    expect(brickTileSizeForTier('mid')).toBe(BRICK_TILE_STD);
    expect(brickTileSizeForTier('low')).toBe(BRICK_TILE_MID);

    const tilesStd = planBrickTiles(span, () => 1.5, BRICK_TILE_STD);
    const tilesSmall = planBrickTiles(span, () => 1.5, BRICK_TILE_SMALL);
    expect(tilesSmall.length).toBeGreaterThan(tilesStd.length * 2.5);

    // Covers full extended outer river width [span.x0 .. span.x1]
    const minX = Math.min(...tilesStd.map(t => t.x - t.size * 0.5));
    const maxX = Math.max(...tilesStd.map(t => t.x + t.size * 0.5));
    expect(minX).toBeLessThanOrEqual(span.x0 + 0.35);
    expect(maxX).toBeGreaterThanOrEqual(span.x1 - 0.35);
  });
});
