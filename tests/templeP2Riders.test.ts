import { describe, it, expect } from 'vitest';
import {
  TEMPLE_P2_COVERS,
  TEMPLE_P2_RIDER_SLOTS,
  TempleP2RiderSystem,
} from '../src/present/act/templeP2Riders';
import { P2_TEMPLE_CLIFF_LAYOUT } from '../src/present/act/templeChaseStages';

function onP2DryFloor(x: number, z: number): boolean {
  return P2_TEMPLE_CLIFF_LAYOUT.dryRects.some(
    r => x >= r.x0 + 0.15 && x <= r.x1 - 0.15 && z >= r.z0 + 0.15 && z <= r.z1 - 0.15,
  );
}

describe('28o temple Phase 2 rising riders', () => {
  it('places all 8 riders on solid permanent P2 floor, clear of solids, and within 1.5m of their cover prop', () => {
    const coverById = new Map(TEMPLE_P2_COVERS.map(c => [c.id, c]));
    expect(TEMPLE_P2_RIDER_SLOTS.length).toBe(8);
    for (const s of TEMPLE_P2_RIDER_SLOTS) {
      expect(coverById.has(s.coverId)).toBe(true);
      const [hx, hz] = s.hidePos;
      const [rx, rz] = s.runOutPos;
      expect(onP2DryFloor(hx, hz)).toBe(true);
      expect(onP2DryFloor(rx, rz)).toBe(true);
      const dist = Math.hypot(hx - s.coverPos[0], hz - s.coverPos[1]);
      expect(dist).toBeLessThan(1.5);
      expect(dist).toBeGreaterThan(0.5);
      for (const sol of P2_TEMPLE_CLIFF_LAYOUT.solids) {
        const inside = Math.abs(hx - sol.x) < sol.hx + 0.25 && Math.abs(hz - sol.z) < sol.hz + 0.25;
        expect(inside).toBe(false);
      }
    }
  });

  it('claims 3 hj_mob waves + Gate 2 escort cleanly, refuses extra air spawns, and surrenders survivors on boss death', () => {
    const sys = new TempleP2RiderSystem();
    sys.activateForShift();
    expect(sys.auditSnapshot().hiding).toBe(8);

    // 3 periodic waves of 2 hj_mob
    for (let i = 0; i < 6; i++) {
      const c = sys.claimRider('hj_mob', false);
      expect(c).not.toBeNull();
      expect(c!.y).toBe(0);
      expect(c!.distToCover).toBeLessThan(1.5);
    }
    // No 7th hj_mob from thin air!
    expect(sys.claimRider('hj_mob', false)).toBeNull();
    // Gate 2 elite escort still reserved!
    expect(sys.auditSnapshot().hiding).toBe(2);

    // Boss death surrenders remaining 2 hiding riders cleanly
    const heads = sys.onBossDefeated();
    expect(heads.length).toBe(2);
    expect(sys.auditSnapshot().surrendered).toBe(2);
    expect(sys.auditSnapshot().hiding).toBe(0);
    // No new claims after boss death
    expect(sys.claimRider('hj_blade', true)).toBeNull();
    sys.dispose();
  });
});
