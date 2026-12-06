import { describe, it, expect, vi } from 'vitest';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';
import {
  findFieldPropSpot,
  PROP_CLEARANCE_WANT,
  type PropObstacle,
} from '../src/present/act/cutscenePropSpot';

describe('cutscenePropSpot (H.1 open-ground placement)', () => {
  it('avoids crowded obstacles on preferred side and picks the first >= 0.25 m clear spot', () => {
    const bounds = { x0: -12, x1: 12, z0: -12, z1: 12 };
    // Block the preferred right side (+x) densely with jars & crates
    const obstacles: PropObstacle[] = [];
    for (const x of [1.2, 1.8, 2.4, 3.0]) {
      for (const z of [-1.0, 0, 1.0]) {
        obstacles.push({ kind: 'prop', shape: 'circle', x, z, hx: 0.45, hz: 0.45, r: 0.45 });
      }
    }
    const spot = findFieldPropSpot({
      anchorX: 0,
      anchorZ: 0,
      heroX: -4,
      heroZ: 2,
      preferredSide: 1,
      propR: 0.78,
      grid: null,
      bounds,
      obstacles,
    });
    expect(spot.side).toBe(-1);
    expect(spot.minClear).toBeGreaterThanOrEqual(PROP_CLEARANCE_WANT);
  });

  it('finds non-overlapping open floor spots on threshing, hj_granary, and hj_alley', () => {
    for (const id of ['threshing', 'hj_granary', 'hj_alley']) {
      const m = MAP_BY_ID[id];
      mapStage(m);
      const sp = mapShape(m);
      const grid = new FloorGrid(sp);
      const obstacles: PropObstacle[] = sp.fixed!.covers.map(c => ({
        kind: 'cover',
        shape: 'box',
        x: c.x,
        z: c.z,
        hx: 0.85,
        hz: 0.65,
        r: 0.85,
      }));
      const spot = findFieldPropSpot({
        anchorX: sp.enter[0],
        anchorZ: sp.enter[1] - 3.0,
        heroX: sp.enter[0],
        heroZ: sp.enter[1],
        preferredSide: 1,
        propR: 1.15,
        grid,
        bounds: sp.box,
        obstacles,
      });
      expect(spot.minClear, `${id} prison cart clearance`).toBeGreaterThanOrEqual(0);
    }
  });
});
