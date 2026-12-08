import { describe, it, expect } from 'vitest';
import {
  CANAL_WATER_Y,
  POND_WATER_Y,
  analyzeWaterBody,
  buildWaterFieldRGBA,
  sampleWaterField,
  type WaterSegment,
} from '../src/present/asm/waterBodyLogic';
import {
  NATURAL_WATER_Y,
  effectiveWaterKind,
  effectiveWaterLook,
  resolveWaterSpec,
  setWaterLookOverride,
  waterLevelAt,
} from '../src/present/asm/riverBankLogic';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';

describe('W3 Section 1: generalized natural water body & flow field logic', () => {
  it('smoothly turns flow direction around an L-bend without hard seams', () => {
    // L-shaped canal: North-to-South leg (x: [-2..2], z: [-10..0]) turning East (+X) into (x: [-2..12], z: [0..4])
    const segs: WaterSegment[] = [
      { x0: -2, x1: 2, z0: -10, z1: 0, flowDir: [0, 1], openN: true, openS: true },
      { x0: -2, x1: 12, z0: 0, z1: 4, flowDir: [1, 0], openN: true, openE: true },
    ];
    const bounds = { x0: -2, x1: 12, z0: -10, z1: 4 };
    const field = buildWaterFieldRGBA(segs, bounds, 128, 128);

    // Far upstream on N-S leg -> purely +Z
    const up = sampleWaterField(field.rgba, field.width, field.height, field.rect, 0, -7);
    expect(up.fz).toBeGreaterThan(0.95);
    expect(Math.abs(up.fx)).toBeLessThan(0.2);

    // Far downstream on E-W leg -> purely +X
    const dn = sampleWaterField(field.rgba, field.width, field.height, field.rect, 9, 2);
    expect(dn.fx).toBeGreaterThan(0.95);
    expect(Math.abs(dn.fz)).toBeLessThan(0.2);

    // Right at the L-corner (0, 0.5) -> smoothly turning diagonally (+X, +Z), no hard jump!
    const corner = sampleWaterField(field.rgba, field.width, field.height, field.rect, 0, 0.5);
    expect(corner.fx).toBeGreaterThan(0.35);
    expect(corner.fz).toBeGreaterThan(0.35);

    // Check continuity along a path around the bend: consecutive steps never jump > 25 degrees
    const pts: Array<[number, number]> = [
      [0, -6], [0, -4], [0, -2], [0, -1], [0, 0], [0.5, 1], [1.5, 1.8], [3, 2], [6, 2],
    ];
    for (let i = 1; i < pts.length; i++) {
      const a = sampleWaterField(field.rgba, field.width, field.height, field.rect, pts[i - 1][0], pts[i - 1][1]);
      const b = sampleWaterField(field.rgba, field.width, field.height, field.rect, pts[i][0], pts[i][1]);
      const dot = a.fx * b.fx + a.fz * b.fz;
      expect(dot).toBeGreaterThan(0.88);
    }

    // Center of channel has positive shore distance; outside bank drops near zero
    expect(up.shoreDist).toBeGreaterThan(1.4);
    const out = sampleWaterField(field.rgba, field.width, field.height, field.rect, -2.5, -5);
    expect(out.shoreDist).toBeLessThan(0.25);
  });

  it('supports disconnected water segments with independent flow directions', () => {
    const segs: WaterSegment[] = [
      { x0: -10, x1: -6, z0: -4, z1: 4, flowDir: [0, 1], openN: true, openS: true },
      { x0: 6, x1: 10, z0: -4, z1: 4, flowDir: [0, -1], openN: true, openS: true },
    ];
    const bounds = { x0: -10, x1: 10, z0: -4, z1: 4 };
    const field = buildWaterFieldRGBA(segs, bounds, 128, 64);

    const left = sampleWaterField(field.rgba, field.width, field.height, field.rect, -8, 0);
    const right = sampleWaterField(field.rgba, field.width, field.height, field.rect, 8, 0);
    expect(left.fz).toBeGreaterThan(0.95);
    expect(right.fz).toBeLessThan(-0.95);
  });

  it('analyzes ly_canal as a continuous N-S canal open north and closed south, including drainable wwww', () => {
    const m = MAP_BY_ID['ly_canal'];
    mapStage(m);
    const sp = mapShape(m);
    const body = analyzeWaterBody(sp, { look: 'natural', kind: 'canal', flow: [0, 1] });
    expect(body).not.toBeNull();
    expect(body!.kind).toBe('canal');
    expect(body!.waterY).toBe(CANAL_WATER_Y);
    expect(body!.drainRects.length).toBe(1);
    expect(body!.wallOpenings.length).toBe(1);
    expect(body!.wallOpenings[0].side).toBe('N');
    expect(body!.segments.some(s => s.outer)).toBe(true);
    expect(body!.stones.length).toBeGreaterThanOrEqual(1);
    expect(body!.bridges.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps hj_broken_bridge backward compatible with waterLook: natural and resolves canal/pond levels accurately', () => {
    setWaterLookOverride(null);
    const bb = MAP_BY_ID['hj_broken_bridge'];
    mapStage(bb);
    const sp = mapShape(bb);
    expect(resolveWaterSpec(sp)?.kind).toBe('river');
    expect(effectiveWaterLook(sp)).toBe('natural');
    expect(effectiveWaterKind(sp)).toBe('river');
    expect(waterLevelAt(sp)).toBe(NATURAL_WATER_Y);

    // Synthetic canal & pond specs resolve to their normative water heights
    const canalSp = { ...sp, fixed: { ...sp.fixed!, waterLook: undefined, water: { look: 'natural' as const, kind: 'canal' as const } } };
    expect(waterLevelAt(canalSp)).toBe(CANAL_WATER_Y);
    const pondSp = { ...sp, fixed: { ...sp.fixed!, waterLook: undefined, water: { look: 'natural' as const, kind: 'pond' as const } } };
    expect(waterLevelAt(pondSp)).toBe(POND_WATER_Y);
  });
});
