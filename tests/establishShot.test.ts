import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { MAP_CELL } from '../src/present/asm/roomMaps';
import type { EstablishKnot, FixedPlan, ShapePlan } from '../src/present/asm/roomShape';
import { CINE_LENS } from '../src/present/look/cineLens';
import { cineUiHeld, resetCineUi } from '../src/present/act/cineUiHold';
import {
  ESTABLISH_SKIP_AFTER,
  EstablishShotController,
  buildEstablishKnots,
  establishFocusBoxToWorld,
  establishGridToWorld,
  establishSeenKey,
  type EstablishSeenStore,
} from '../src/present/act/establishShot';

function makeMemoryStore(): EstablishSeenStore {
  const seen = new Set<string>();
  return {
    has: (k) => seen.has(k),
    mark: (k) => { seen.add(k); },
    clear: (k) => { seen.delete(k); },
    clearAll: () => {
      const arr = [...seen];
      seen.clear();
      return arr;
    },
  };
}

const BOX = { x0: -18.62, x1: 18.62, z0: -21.56, z1: 21.56 };

const SAMPLE_ESTABLISH: EstablishKnot[] = [
  {
    t: 0.0,
    base: [3.5, 25.0, 4.2],
    look: [10.0, 7.5, 3.0],
    fov: 32,
    hold: true,
    lens: {
      focusBox: { min: [2, 0, 0], max: [18, 21, 10.5], margin: 0.08 },
      aperture: 0.35,
      bgScale: 0.12,
      halation: 0.28,
      grain: 0.12,
      vignette: 0.14,
      letterbox: 1.0,
    },
  },
  {
    t: 0.5,
    base: [3.5, 25.0, 4.2],
    look: [10.0, 7.5, 3.0],
    fov: 32,
    hold: true,
    lens: { aperture: 0.35, letterbox: 1.0 },
  },
  {
    t: 2.4,
    base: 'normal',
    look: 'normal',
    fov: 'normal',
    hold: true,
    lens: { aperture: 0, halation: 0, grain: 0, vignette: 0, letterbox: 0 },
  },
];

function makeShape(id: string, establish?: EstablishKnot[]): Pick<ShapePlan, 'box' | 'fixed'> {
  const fixed: Partial<FixedPlan> = { id, ...(establish ? { establish } : {}) };
  return { box: BOX, fixed: fixed as FixedPlan };
}

describe('establishShot', () => {
  beforeEach(() => {
    resetCineUi();
    CINE_LENS.debugSet(null);
  });

  it('converts map-grid coordinates (including floats and out-of-bounds) to world space', () => {
    const [x0, y0, z0] = establishGridToWorld(BOX, [0, 0, 1.5]);
    expect(x0).toBeCloseTo(BOX.x0 + 0.5 * MAP_CELL, 6);
    expect(y0).toBe(1.5);
    expect(z0).toBeCloseTo(BOX.z0 + 0.5 * MAP_CELL, 6);

    // Out-of-bounds & fractional coords (e.g. south of south wall, east/north of map)
    const [wx, wy, wz] = establishGridToWorld(BOX, [3.5, 25.25, 4.2]);
    expect(wx).toBeCloseTo(BOX.x0 + 4.0 * MAP_CELL, 6);
    expect(wy).toBe(4.2);
    expect(wz).toBeCloseTo(BOX.z0 + 25.75 * MAP_CELL, 6);

    // Focus box converts corners & keeps min <= max
    const fb = establishFocusBoxToWorld(BOX, { min: [18, 20, 10], max: [2, 0, 0], margin: 0.1 });
    expect(fb.min[0]).toBeCloseTo(BOX.x0 + 2.5 * MAP_CELL, 6);
    expect(fb.max[0]).toBeCloseTo(BOX.x0 + 18.5 * MAP_CELL, 6);
    expect(fb.min[1]).toBe(0);
    expect(fb.max[1]).toBe(10);
    expect(fb.min[2]).toBeCloseTo(BOX.z0 + 0.5 * MAP_CELL, 6);
    expect(fb.max[2]).toBeCloseTo(BOX.z0 + 20.5 * MAP_CELL, 6);
    expect(fb.margin).toBe(0.1);
  });

  it('builds world-space CineShotKnots and enforces final knot settling on normal with zeroed lens', () => {
    const knots = buildEstablishKnots(BOX, SAMPLE_ESTABLISH);
    expect(knots).toHaveLength(3);
    expect(knots[0].base).toEqual([
      BOX.x0 + 4.0 * MAP_CELL,
      4.2,
      BOX.z0 + 25.5 * MAP_CELL,
    ]);
    expect(knots[0].lens?.focusBox?.()).toEqual(
      establishFocusBoxToWorld(BOX, { min: [2, 0, 0], max: [18, 21, 10.5], margin: 0.08 }),
    );
    const last = knots[knots.length - 1];
    expect(last.base).toBe('normal');
    expect(last.look).toBe('normal');
    expect(last.fov).toBe('normal');
    expect(last.hold).toBe(true);
    expect(last.lens?.aperture).toBe(0);
    expect(last.lens?.letterbox).toBe(0);
  });

  it('does not start on rooms without establish data', () => {
    const store = makeMemoryStore();
    const ctrl = new EstablishShotController(store);
    expect(ctrl.tryStart(makeShape('threshing'))).toBe(false);
    expect(ctrl.tryStart(makeShape('empty', []))).toBe(false);
    expect(ctrl.tryStart(null)).toBe(false);
    expect(ctrl.active).toBe(false);
    expect(cineUiHeld()).toBe(false);
    expect(store.has(establishSeenKey('threshing'))).toBe(false);
  });

  it('plays once on first visit, skips on second visit, and supports force replay & clearSeen', () => {
    const store = makeMemoryStore();
    const ctrl = new EstablishShotController(store);
    const shape = makeShape('hj_ridge', SAMPLE_ESTABLISH);
    let finished = 0;

    // First entry starts, holds UI, and marks seen
    expect(ctrl.tryStart(shape, { onFinish: () => { finished++; } })).toBe(true);
    expect(ctrl.active).toBe(true);
    expect(cineUiHeld()).toBe(true);
    expect(store.has(establishSeenKey('hj_ridge'))).toBe(true);

    // Run to completion
    const normal = { base: new THREE.Vector3(0, 14, 24), look: new THREE.Vector3(0, 0.6, 8), fov: 45 };
    const pose0 = ctrl.camPose(normal);
    expect(pose0).not.toBeNull();
    expect(pose0!.fov).toBeCloseTo(32, 3);
    ctrl.update(2.5);
    expect(ctrl.active).toBe(false);
    expect(cineUiHeld()).toBe(false);
    expect(finished).toBe(1);

    // Second visit does NOT start
    expect(ctrl.tryStart(shape)).toBe(false);
    expect(ctrl.active).toBe(false);
    expect(cineUiHeld()).toBe(false);

    // Force replay works even when seen
    expect(ctrl.tryStart(shape, { force: true })).toBe(true);
    expect(ctrl.active).toBe(true);
    expect(ctrl.stop()).toBe(true);
    expect(ctrl.active).toBe(false);
    expect(cineUiHeld()).toBe(false);

    // clearSeen lets the next normal entry play again
    ctrl.clearSeen('hj_ridge');
    expect(store.has(establishSeenKey('hj_ridge'))).toBe(false);
    expect(ctrl.tryStart(shape)).toBe(true);
    ctrl.stop();
  });

  it('honors skip only after 0.3s and pauses clock while loading curtain is busy', () => {
    const store = makeMemoryStore();
    const ctrl = new EstablishShotController(store);
    const shape = makeShape('hj_ridge', SAMPLE_ESTABLISH);
    let wasSkipped: boolean | null = null;

    expect(ctrl.tryStart(shape, { onFinish: (sk) => { wasSkipped = sk; } })).toBe(true);

    // Paused while bladeBusy -> time stays 0, skip ignored
    ctrl.update(0.5, true);
    expect(ctrl.t).toBe(0);
    expect(ctrl.requestSkip()).toBe(false);

    // Before 0.3s -> cannot skip yet
    ctrl.update(ESTABLISH_SKIP_AFTER - 0.1, false);
    expect(ctrl.canSkip()).toBe(false);
    expect(ctrl.requestSkip()).toBe(false);

    // After 0.3s -> skip fires on next update and releases UI hold
    ctrl.update(0.2, false);
    expect(ctrl.canSkip()).toBe(true);
    expect(ctrl.requestSkip()).toBe(true);
    ctrl.update(0.016, false);
    expect(ctrl.active).toBe(false);
    expect(cineUiHeld()).toBe(false);
    expect(wasSkipped).toBe(true);
  });
});
