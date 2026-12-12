import { describe, it, expect } from 'vitest';
import {
  BANK_MAX_OFFSET_CELLS,
  BANK_MAX_OFFSET_M,
  BANK_SEG_MAX_CELLS,
  BANK_SEG_MIN_CELLS,
  NATURAL_WATER_Y,
  OLD_WATER_Y,
  RIVER_CELL,
  effectiveWaterLook,
  planBankSegments,
  setWaterLookOverride,
  waterLevelAt,
} from '../src/present/asm/riverBankLogic';
import { ROOM_MAPS, mapShape, mapStage } from '../src/present/asm/roomMaps';
import {
  NATURAL_PRESET_LIST,
  WaterRipplePool,
  bankWaveDamp,
  naturalWaveHeight,
  naturalWaveMaxWorldY,
  resolveNaturalPreset,
} from '../src/present/look/waterNaturalLogic';

describe('W1 natural river pure logic', () => {
  it('planBankSegments is deterministic, respects <=0.21 m offset, and produces macro blocks without per-voxel jitter', () => {
    const a = planBankSegments(-500, 500, 4491, [[-40, 55]]);
    const b = planBankSegments(-500, 500, 4491, [[-40, 55]]);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(20);

    // Full contiguous coverage with no gaps or overlaps
    expect(a[0].x0).toBe(-500);
    expect(a[a.length - 1].x1).toBe(500);
    for (let i = 1; i < a.length; i++) {
      expect(a[i].x0).toBe(a[i - 1].x1 + 1);
    }

    let nonZeroCount = 0;
    for (const seg of a) {
      const cells = seg.x1 - seg.x0 + 1;
      // Macro-block length: 0.6–1.8 m (9..25 cells), never 1-voxel jitter
      expect(cells).toBeGreaterThanOrEqual(BANK_SEG_MIN_CELLS);
      expect(cells).toBeLessThanOrEqual(BANK_SEG_MAX_CELLS);
      expect(seg.lenM).toBeGreaterThanOrEqual(0.6);
      expect(seg.lenM).toBeLessThanOrEqual(1.8);
      // Offset bounded to [-3, +3] cells = [-0.21, +0.21] m
      expect(Math.abs(seg.offsetCells)).toBeLessThanOrEqual(BANK_MAX_OFFSET_CELLS);
      expect(Math.abs(seg.offsetM)).toBeLessThanOrEqual(BANK_MAX_OFFSET_M + 1e-6);
      expect(Number.isInteger(seg.offsetCells)).toBe(true);
      if (seg.offsetCells !== 0) nonZeroCount++;
      // Bridge flat span stays flush
      if (seg.x0 <= 55 && seg.x1 >= -40) {
        expect(seg.offsetCells).toBe(0);
      }
    }
    expect(nonZeroCount).toBeGreaterThan(a.length * 0.6);
    // Different seed changes bank rhythm
    const c = planBankSegments(-500, 500, 9999, [[-40, 55]]);
    expect(c).not.toEqual(a);
  });

  it('water switch enables natural water on batch-1 maps (hj_broken_bridge, pro_bridge, hj_mill, ly_canal) and leaves other maps legacy', () => {
    setWaterLookOverride(null);
    const broken = ROOM_MAPS.find(m => m.id === 'hj_broken_bridge')!;
    const pro = ROOM_MAPS.find(m => m.id === 'pro_bridge')!;
    const islands = ROOM_MAPS.find(m => m.id === 'islands')!;
    const ferry = ROOM_MAPS.find(m => m.id === 'xp_ferry')!;
    const yard3 = ROOM_MAPS.find(m => m.id === 'yard_3')!;
    const sluice = ROOM_MAPS.find(m => m.id === 'xp_sluice')!;
    const zigzag = ROOM_MAPS.find(m => m.id === 'xp_zigzag')!;
    const barbican = ROOM_MAPS.find(m => m.id === 'xp_barbican')!;
    const bellwall = ROOM_MAPS.find(m => m.id === 'xp_bellwall')!;
    const dockyard = ROOM_MAPS.find(m => m.id === 'xp_dockyard')!;
    const rampart = ROOM_MAPS.find(m => m.id === 'xp_rampart')!;

    mapStage(broken);
    const spBroken = mapShape(broken);
    expect(effectiveWaterLook(spBroken)).toBe('natural');
    expect(waterLevelAt(spBroken, 0, 4)).toBe(NATURAL_WATER_Y);
    expect(NATURAL_WATER_Y).toBeLessThanOrEqual(-0.21);
    expect(NATURAL_WATER_Y).toBeGreaterThanOrEqual(-0.28);

    // pro_bridge uses the single-line water switch; deleting that line reverts cleanly to legacy water
    mapStage(pro);
    const spPro = mapShape(pro);
    expect(effectiveWaterLook(spPro)).toBe('natural');
    expect(waterLevelAt(spPro, 0, 4)).toBe(NATURAL_WATER_Y);
    const spProReverted = { ...spPro, fixed: { ...spPro.fixed!, water: undefined } };
    expect(effectiveWaterLook(spProReverted)).toBe('old');
    expect(waterLevelAt(spProReverted, 0, 4)).toBe(OLD_WATER_Y);

    // Override switches enabled rooms back to old water cleanly
    setWaterLookOverride('old');
    expect(effectiveWaterLook(spBroken)).toBe('old');
    expect(waterLevelAt(spBroken, 0, 4)).toBe(OLD_WATER_Y);
    expect(effectiveWaterLook(spPro)).toBe('old');
    setWaterLookOverride(null);

    // Batch-2 maps xp_ferry & islands use natural water and revert cleanly under 'old' override
    mapStage(ferry);
    const spFerry = mapShape(ferry);
    expect(effectiveWaterLook(spFerry)).toBe('natural');
    expect(waterLevelAt(spFerry, 10, 0)).toBe(NATURAL_WATER_Y);
    setWaterLookOverride('old');
    expect(effectiveWaterLook(spFerry)).toBe('old');
    setWaterLookOverride(null);

    mapStage(islands);
    const spIslands = mapShape(islands);
    expect(effectiveWaterLook(spIslands)).toBe('natural');
    expect(waterLevelAt(spIslands, spIslands.box.x0 + 5.5 * 1.96, spIslands.box.z0 + 4.5 * 1.96)).toBe(-0.35);
    expect(waterLevelAt(spIslands, spIslands.box.x0 + 12.5 * 1.96, spIslands.box.z0 + 8.5 * 1.96)).toBe(NATURAL_WATER_Y);
    setWaterLookOverride('old');
    expect(effectiveWaterLook(spIslands)).toBe('old');
    setWaterLookOverride(null);

    mapStage(yard3);
    const spYard3 = mapShape(yard3);
    expect(effectiveWaterLook(spYard3)).toBe('natural');
    expect(waterLevelAt(spYard3, spYard3.box.x0 + 10.5 * 1.96, spYard3.box.z0 + 1.5 * 1.96)).toBe(-0.21);
    setWaterLookOverride('old');
    expect(effectiveWaterLook(spYard3)).toBe('old');
    setWaterLookOverride(null);

    // Batch-3 maps xp_sluice, xp_zigzag, xp_barbican & xp_bellwall use natural canal water and revert cleanly under 'old' override
    for (const [m, c, r] of [[sluice, 12.5, 1.5], [zigzag, 9.5, 5.5], [barbican, 2.5, 10.5], [bellwall, 0.5, 8.5]] as const) {
      mapStage(m);
      const sp = mapShape(m);
      expect(effectiveWaterLook(sp)).toBe('natural');
      expect(waterLevelAt(sp, sp.box.x0 + c * 1.96, sp.box.z0 + r * 1.96)).toBe(-0.35);
      setWaterLookOverride('old');
      expect(effectiveWaterLook(sp)).toBe('old');
      setWaterLookOverride(null);
    }

    // Non-batch maps stay strictly legacy regardless of override
    for (const m of [dockyard, rampart]) {
      mapStage(m);
      const sp = mapShape(m);
      expect(effectiveWaterLook(sp)).toBe('old');
      expect(waterLevelAt(sp, 0, 0)).toBe(OLD_WATER_Y);
      setWaterLookOverride('natural');
      expect(effectiveWaterLook(sp)).toBe('old');
      setWaterLookOverride(null);
    }
  });

  it('natural wave height never exceeds bank top (0.0 m) or pierces bridge deck underside (-0.14 m)', () => {
    const BRIDGE_UNDERSIDE_Y = -2 * RIVER_CELL; // -0.14 m
    const BANK_TOP_Y = 0.0;

    for (const preset of NATURAL_PRESET_LIST) {
      const upper = naturalWaveMaxWorldY(preset, NATURAL_WATER_Y, true);
      expect(upper).toBeLessThan(BRIDGE_UNDERSIDE_Y);
      expect(upper).toBeLessThan(BANK_TOP_Y);

      // Sample across space, time, and quality tiers
      for (const tier of ['high', 'mid', 'low'] as const) {
        let minH = Infinity;
        let maxH = -Infinity;
        for (let t = 0; t < 6; t += 0.37) {
          for (let x = -20; x <= 20; x += 1.7) {
            for (const z of [1.5, 4.9, 8.2]) {
              const h = naturalWaveHeight(x, z, t, preset, 2.0, tier);
              minH = Math.min(minH, h);
              maxH = Math.max(maxH, h);
              expect(NATURAL_WATER_Y + h).toBeLessThan(BRIDGE_UNDERSIDE_Y);
              expect(NATURAL_WATER_Y + h).toBeLessThan(BANK_TOP_Y);
            }
          }
        }
        // Every tier must visibly undulate (High swift/windy >= 8 cm, Low calm >= 4 cm)
        const minSpan = tier === 'high' ? (preset === 'calm' ? 0.065 : 0.085) : 0.04;
        expect(maxH - minH).toBeGreaterThan(minSpan);
      }
    }
    // Near-bank damping reduces waves but never zeroes them out
    expect(bankWaveDamp(0)).toBeGreaterThan(0.3);
    expect(bankWaveDamp(0)).toBeLessThan(0.6);
    expect(bankWaveDamp(2.0)).toBeCloseTo(1.0, 4);
    expect(resolveNaturalPreset('急流')).toBe('swift');
    expect(resolveNaturalPreset('静深')).toBe('calm');
    expect(resolveNaturalPreset('风浪')).toBe('windy');
  });

  it('WaterRipplePool enforces capacity, evicts weakest/oldest when full, and recycles expired ripples', () => {
    const pool = new WaterRipplePool(12);
    // Fill to capacity
    for (let i = 0; i < 12; i++) {
      pool.add(i, 4, 0.5 + (i === 5 ? -0.35 : 0.4), i * 0.1, 2.5);
    }
    expect(pool.count).toBe(12);
    // Adding 13th keeps capacity at 12 and evicts weakest entry (i=5, strength=0.15)
    pool.add(99, 4, 1.0, 1.2, 2.5);
    expect(pool.count).toBe(12);
    const xs = pool.active(1.2).map(r => r.x);
    expect(xs).toContain(99);
    expect(xs).not.toContain(5);

    // Advance time past early entries' durations -> recycled cleanly
    const remaining = pool.active(3.0); // entries with startTime <= 0.5 expired
    expect(remaining.length).toBeLessThan(12);
    expect(remaining.every(r => 3.0 - r.startTime < r.duration)).toBe(true);

    // Advance past all entries -> pool empties completely
    expect(pool.active(10.0).length).toBe(0);
    expect(pool.count).toBe(0);
  });
});
