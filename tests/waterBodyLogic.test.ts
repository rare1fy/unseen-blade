import { describe, it, expect } from 'vitest';
import {
  CANAL_WATER_Y,
  POND_WATER_Y,
  RIVER_WATER_Y,
  WATER_MAP_CELL,
  analyzeWaterBody,
  buildWaterFieldRGBA,
  sampleWaterField,
  sampleWaterFieldFull,
  type WaterSegment,
  type WaterSpec,
} from '../src/present/asm/waterBodyLogic';
import {
  NATURAL_WATER_Y,
  effectiveWaterKind,
  effectiveWaterLook,
  resolveWaterSpec,
  setWaterLookOverride,
  usesMixedWater,
  usesNaturalCanal,
  usesNaturalRiver,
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

describe('W4 Section 1: multi-kind water per map & confluence flow continuity', () => {
  it('decomposes mixed river + canal zones on islands with continuous confluence flow & smooth surfaceY transition', () => {
    setWaterLookOverride(null);
    const m = MAP_BY_ID['islands'];
    mapStage(m);
    const baseSp = mapShape(m);
    const spec: WaterSpec = {
      look: 'natural',
      kind: 'river',
      flow: [0, 1],
      outer: 'flood',
      bankStyle: 'ice',
      zones: [
        { cells: [1, 4, 10, 5], kind: 'canal', flow: [1, 0] },
        { cells: [15, 4, 19, 5], kind: 'canal', flow: [-1, 0] },
        { cells: [1, 11, 10, 12], kind: 'canal', flow: [1, 0] },
        { cells: [15, 11, 19, 12], kind: 'canal', flow: [-1, 0] },
      ],
    };
    const sp = { ...baseSp, fixed: { ...baseSp.fixed!, water: spec } };
    expect(usesMixedWater(sp)).toBe(true);
    expect(usesNaturalRiver(sp)).toBe(false);
    expect(usesNaturalCanal(sp)).toBe(false);

    const body = analyzeWaterBody(sp, spec)!;
    expect(body).not.toBeNull();
    expect(body.mixedKind).toBe(true);
    expect(body.outerMode).toBe('flood');

    const innerSegs = body.segments.filter(s => !s.outer);
    const canalSegs = innerSegs.filter(s => s.kind === 'canal');
    const riverSegs = innerSegs.filter(s => s.kind === 'river');
    expect(canalSegs.length).toBe(4);
    expect(riverSegs.length).toBeGreaterThanOrEqual(4);
    // All 4 perimeter water boundaries open into surrounding floodwater
    const sides = new Set(body.wallOpenings.map(o => o.side));
    expect(sides.has('N')).toBe(true);
    expect(sides.has('S')).toBe(true);
    expect(sides.has('W')).toBe(true);
    expect(sides.has('E')).toBe(true);

    // Per-point waterLevelAt returns CANAL_WATER_Y inside canals and RIVER_WATER_Y inside main river
    const cellCenter = (c: number, r: number): [number, number] => [
      sp.box.x0 + (c + 0.5) * WATER_MAP_CELL,
      sp.box.z0 + (r + 0.5) * WATER_MAP_CELL,
    ];
    const [wCanalX, wCanalZ] = cellCenter(5, 4);
    const [eCanalX, eCanalZ] = cellCenter(17, 4);
    const [riverX, riverZ] = cellCenter(12, 8);
    expect(waterLevelAt(sp, wCanalX, wCanalZ)).toBe(CANAL_WATER_Y);
    expect(waterLevelAt(sp, eCanalX, eCanalZ)).toBe(CANAL_WATER_Y);
    expect(waterLevelAt(sp, riverX, riverZ)).toBe(RIVER_WATER_Y);

    // Field sampling: brisk eastward flow in west canal, westward in east canal, southward in main river, smooth curve at confluence!
    const fBounds = { x0: sp.box.x0 - 12, x1: sp.box.x1 + 12, z0: sp.box.z0 - 12, z1: sp.box.z1 + 12 };
    const field = buildWaterFieldRGBA(body.segments, fBounds, 256, 256, 1.2, body.kind, body.waterY);

    const sWest = sampleWaterFieldFull(field, wCanalX, wCanalZ);
    expect(sWest.fx).toBeGreaterThan(0.92);
    expect(sWest.canalMix).toBeGreaterThan(0.85);
    expect(sWest.surfaceY).toBeLessThan(-0.32);

    const sEast = sampleWaterFieldFull(field, eCanalX, eCanalZ);
    expect(sEast.fx).toBeLessThan(-0.92);
    expect(sEast.canalMix).toBeGreaterThan(0.85);

    const sRiver = sampleWaterFieldFull(field, riverX, riverZ);
    expect(sRiver.fz).toBeGreaterThan(0.92);
    expect(sRiver.canalMix).toBeLessThan(0.15);
    expect(sRiver.surfaceY).toBeGreaterThan(-0.27);

    // Walk across west canal mouth into main river (cols 7 -> 12.5 along row 4.5): continuous turn with zero hard cut!
    const pathCols = [7, 8, 9, 10, 10.5, 11, 11.5, 12, 12.5];
    let prev = sampleWaterFieldFull(field, ...cellCenter(pathCols[0], 4.5));
    for (let i = 1; i < pathCols.length; i++) {
      const cur = sampleWaterFieldFull(field, ...cellCenter(pathCols[i], 4.5));
      const dot = prev.fx * cur.fx + prev.fz * cur.fz;
      expect(dot).toBeGreaterThan(0.85);
      // Surface elevation transitions monotonically without a cliff (> 0.04 m per step)
      expect(Math.abs(cur.surfaceY - prev.surfaceY)).toBeLessThan(0.04);
      prev = cur;
    }
  });

  it('encloses perimeter courtyard ponds on outer: enclose with zero wall openings while keeping batch-1 maps untouched', () => {
    setWaterLookOverride(null);
    // Batch-1 maps must keep their exact legacy routing (usesMixedWater === false)
    for (const id of ['hj_broken_bridge', 'pro_bridge']) {
      const m = MAP_BY_ID[id];
      mapStage(m);
      const sp = mapShape(m);
      expect(usesNaturalRiver(sp)).toBe(true);
      expect(usesMixedWater(sp)).toBe(false);
    }
    for (const id of ['hj_mill', 'ly_canal']) {
      const m = MAP_BY_ID[id];
      mapStage(m);
      const sp = mapShape(m);
      expect(usesNaturalCanal(sp)).toBe(true);
      expect(usesMixedWater(sp)).toBe(false);
    }

    // yard_3 enclosed ponds
    const ym = MAP_BY_ID['yard_3'];
    mapStage(ym);
    const ySp = mapShape(ym);
    const ySpec: WaterSpec = { look: 'natural', kind: 'pond', outer: 'enclose', outerFlood: true };
    const yBody = analyzeWaterBody(ySp, ySpec)!;
    expect(yBody.wallOpenings.length).toBe(0);
    const innerPonds = yBody.segments.filter(s => !s.outer);
    expect(innerPonds.length).toBe(2);
    for (const p of innerPonds) {
      expect(p.openN).toBe(false);
      expect(p.openS).toBe(false);
      expect(p.openW).toBe(false);
      expect(p.openE).toBe(false);
      expect(p.encloseE).toBe(true);
    }
  });
});

describe('W5 Batch-3: Xiapi canal & moat rooms (xp_sluice, xp_zigzag, xp_barbican, xp_bellwall)', () => {
  it('analyzes all four batch-3 canal maps with expected openings, drainage, stepping piers, and outward flow', () => {
    setWaterLookOverride(null);
    const cellCenter = (sp: ReturnType<typeof mapShape>, c: number, r: number): [number, number] => [
      sp.box.x0 + (c + 0.5) * WATER_MAP_CELL,
      sp.box.z0 + (r + 0.5) * WATER_MAP_CELL,
    ];

    // 1) xp_sluice: filled r04 east seam, independent north & south sluices, E-W middle canal, S-to-E L-bend with enclosed south rim & 1 stone pier
    const sluice = MAP_BY_ID['xp_sluice'];
    expect(sluice.rows[4]).toBe('##..j......~~~~####');
    mapStage(sluice);
    const spSluice = mapShape(sluice);
    expect(usesMixedWater(spSluice)).toBe(true);
    const bSluice = analyzeWaterBody(spSluice, resolveWaterSpec(spSluice)!)!;
    expect(bSluice.kind).toBe('canal');
    expect(bSluice.waterY).toBe(CANAL_WATER_Y);
    // The campaign layout has a four-cell northern sluice and a 2x2 southern one.
    expect(bSluice.drainRects).toHaveLength(2);
    const [north, south] = [...bSluice.drainRects].sort((a, b) => a.z0 - b.z0);
    expect(north.z1).toBeLessThan(south.z0);
    for (const [rect, cols, rows] of [[north, 4, 1], [south, 2, 2]] as const) {
      expect(rect.x1 - rect.x0).toBeCloseTo(cols * WATER_MAP_CELL, 2);
      expect(rect.z1 - rect.z0).toBeCloseTo(rows * WATER_MAP_CELL, 2);
    }
    expect(bSluice.stones.length).toBe(1);
    // South edge of r14..15 stays enclosed as a canal bank (no S wallOpening), while N/W/E open out
    expect(bSluice.wallOpenings.some(o => o.side === 'S')).toBe(false);
    expect(bSluice.wallOpenings.some(o => o.side === 'N')).toBe(true);
    expect(bSluice.wallOpenings.some(o => o.side === 'W')).toBe(true);
    expect(bSluice.wallOpenings.filter(o => o.side === 'E').length).toBe(2);

    // 2) xp_zigzag: widened r12 SE 2-row L-canal, N/W/E openings, 2 stepping piers
    const zigzag = MAP_BY_ID['xp_zigzag'];
    expect(zigzag.rows[12]).toBe('##...S..~~~~~~~');
    mapStage(zigzag);
    const spZigzag = mapShape(zigzag);
    expect(usesMixedWater(spZigzag)).toBe(true);
    const bZigzag = analyzeWaterBody(spZigzag, resolveWaterSpec(spZigzag)!)!;
    expect(bZigzag.stones.length).toBe(2);
    expect(new Set(bZigzag.wallOpenings.map(o => o.side))).toEqual(new Set(['N', 'W', 'E']));

    // 3) xp_barbican: 2-row moat (r10..11) + continuous 2-row bridge, W/E openings
    const barbican = MAP_BY_ID['xp_barbican'];
    expect(barbican.rows[10]).toBe('~~~~~~======~~~~~~');
    expect(barbican.rows[11]).toBe('~~~~~~======~~~~~~');
    mapStage(barbican);
    const spBarb = mapShape(barbican);
    expect(usesMixedWater(spBarb)).toBe(true);
    const bBarb = analyzeWaterBody(spBarb, resolveWaterSpec(spBarb)!)!;
    expect(bBarb.bridges.length).toBe(1);
    expect(bBarb.bridges[0].z1 - bBarb.bridges[0].z0).toBeCloseTo(2 * WATER_MAP_CELL, 2);
    expect(new Set(bBarb.wallOpenings.map(o => o.side))).toEqual(new Set(['W', 'E']));

    // 4) xp_bellwall: two outward wall drains flowing West (-X) and East (+X) into outer floodwater
    const bellwall = MAP_BY_ID['xp_bellwall'];
    mapStage(bellwall);
    const spBell = mapShape(bellwall);
    expect(usesMixedWater(spBell)).toBe(true);
    const bBell = analyzeWaterBody(spBell, resolveWaterSpec(spBell)!)!;
    expect(new Set(bBell.wallOpenings.map(o => o.side))).toEqual(new Set(['W', 'E']));
    const fBounds = { x0: spBell.box.x0 - 12, x1: spBell.box.x1 + 12, z0: spBell.box.z0 - 12, z1: spBell.box.z1 + 12 };
    const fBell = buildWaterFieldRGBA(bBell.segments, fBounds, 192, 192, 1.2, bBell.kind, bBell.waterY);
    const sW = sampleWaterFieldFull(fBell, ...cellCenter(spBell, 0.5, 8.5));
    const sE = sampleWaterFieldFull(fBell, ...cellCenter(spBell, 20.5, 8.5));
    expect(sW.fx).toBeLessThan(-0.75);
    expect(sE.fx).toBeGreaterThan(0.75);
  });
});
