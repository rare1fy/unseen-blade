import { afterEach, describe, expect, it } from 'vitest';
import { Mesh, Vector3 } from 'three';
import { HOT, inside, setTeleGround, Tele } from '../src/present/act/tele';
import { nearHeroRay, OCC_ORDER } from '../src/present/look/occlude';
import { liftLabel, type LabelBox } from '../src/present/act/combatLabels';
import { mapShape, mapStage, MAP_BY_ID } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';
import { CELL } from '../src/present/bestiary/kit';
import { alleyRamp } from '../src/present/asm/hanmo/hj_infill';

describe('combat readability', () => {
  afterEach(() => setTeleGround(null));

  it('keeps both arrow decal triangles and borders above all three rendered 曲巷伏道 steps', () => {
    const map = MAP_BY_ID.hj_alley;
    mapStage(map);
    const sp = mapShape(map);
    setTeleGround(new FloorGrid(sp));
    expect(sp.ramps?.length).toBeGreaterThan(0);
    for (const r of sp.ramps!) {
      // Use the actual scene builder as oracle, never the smooth pathfinding slope.
      const faces: { x0: number; z0: number; x1: number; z1: number; h: number }[] = [];
      alleyRamp((x0, _y0, z0, x1, y1, z1) => {
        faces.push({ x0: x0 * CELL, z0: z0 * CELL, x1: (x1 + 1) * CELL, z1: (z1 + 1) * CELL, h: (y1 + 1) * CELL });
      }, r);
      const alongZ = r.dir === 'n' || r.dir === 's';
      for (const angle of [-0.31, 0, 0.31]) {
        const yaw = (alongZ ? 0 : Math.PI / 2) + angle;
        const tele = new Tele({ k: 'line', len: 6 });
        try {
          tele.set((r.x0 + r.x1) / 2 - 3 * Math.sin(yaw), (r.z0 + r.z1) / 2 - 3 * Math.cos(yaw), yaw, 0.5);
          tele.g.updateMatrixWorld(true);
          for (const mesh of [tele.g.children[0], tele.g.children[3]] as Mesh[]) {
            const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.index!;
            const v = (i: number) => new Vector3().fromBufferAttribute(pos, index.getX(i)).applyMatrix4(mesh.matrixWorld);
            const heights = new Set<number>();
            let clearance = Infinity;
            for (let j = 0; j < index.count; j += 3) {
              const a = v(j), b = v(j + 1), c = v(j + 2);
              for (let n = 0; n <= 6; n++) for (let m = 0; m <= 6 - n; m++) {
                const p = a.clone().multiplyScalar(1 - (n + m) / 6).addScaledVector(b, n / 6).addScaledVector(c, m / 6);
                let top = 0;
                for (const f of faces) if (f.x0 <= p.x && p.x < f.x1 && f.z0 <= p.z && p.z < f.z1) top = Math.max(top, f.h);
                if (top > 0) { heights.add(top); clearance = Math.min(clearance, p.y - top); }
              }
            }
            expect(heights.size).toBe(3);
            expect(clearance).toBeGreaterThan(0.01);
          }
        } finally { tele.dispose(); }
      }
    }
  });

  it('drapes the fill and border over a ramp, also after the archer changes aim', () => {
    let calls = 0;
    setTeleGround({ groundAt(x) { calls++; return 0.56 + x * 0.1; } });
    const tele = new Tele({ k: 'line', len: 5 });
    try {
      for (const yaw of [Math.PI / 2, 0]) {
        tele.set(1, 0, yaw, 0.3, 0.7);
        const last = calls;
        tele.set(1, 0, yaw, 0.5, 0.5);
        expect(calls).toBe(last);
        const children = tele.g.children as Mesh[];
        expect(children[0].geometry).toBe(children[2].geometry);
        for (const i of [0, 3]) {
          const p = children[i].geometry.getAttribute('position');
          expect(p.count).toBeGreaterThan(12);
          for (let j = 0; j < p.count; j++) {
            const x = 1 + p.getX(j) * Math.cos(yaw) + p.getZ(j) * Math.sin(yaw);
            expect(p.getY(j)).toBeCloseTo(0.56 + x * 0.1 + (i === 3 ? 0.002 : 0), 4);
          }
        }
      }
    } finally { tele.dispose(); }
  });

  it('keeps ring geometry fixed through the last beat and clears its centre on impact', () => {
    const s = { k: 'ring', r0: 1.5, r1: 4.5 } as const;
    const tele = new Tele(s);
    try {
      tele.set(0, 0, 0, 0.92, HOT / 2);
      expect(tele.hot).toBeCloseTo(0.5);
      expect(tele.g.scale.x).toBe(1);
      tele.flash();
      expect(tele.g.scale.x).toBe(1);
      expect(tele.g.children[0].visible).toBe(false);
      expect(inside(s, 0, 0, 0, 0, 1.30, 0.38)).toBe(false);
      expect(inside(s, 0, 0, 0, 0, 1.32, 0.38)).toBe(true);
      tele.update(0.18);
      expect(tele.done).toBe(true);
    } finally { tele.dispose(); }
  });

  it('offers the hero mask a foreground boss depth before drawing the hero body', () => {
    const eye = new Vector3(0, 12, 15), hero = new Vector3();
    expect(nearHeroRay(eye, hero, new Vector3(0, 0, 1.5), 0.85, 3)).toBe(true);
    expect(nearHeroRay(eye, hero, new Vector3(5, 0, 1.5), 0.85, 3)).toBe(false);
    expect(OCC_ORDER.foe).toBeLessThan(OCC_ORDER.foeBody);
    expect(OCC_ORDER.foeBody).toBeLessThan(OCC_ORDER.hero);
    expect(OCC_ORDER.hero).toBeLessThan(OCC_ORDER.body);
  });

  it('stacks nearby bars and popups, keeping distant bars anchored and respecting the top inset', () => {
    const labels: LabelBox[] = [];
    const label = (x: number, y: number) => liftLabel({ x, y, halfW: 28, halfH: 7 }, labels, 0, 1 / 60, 52, 12);
    expect(label(100, 100)).toBe(0);
    expect(label(100, 100)).toBe(16);
    expect(label(100, 100)).toBe(32);
    expect(label(180, 100)).toBe(0);
    expect(label(100, 24)).toBe(0);
    expect(label(100, 24)).toBe(5);
  });

  it.each([0.68, 1, 1.6])('separates a full stack of status labels from the portrait and HP HUD at %sx', k => {
    const labels: LabelBox[] = [];
    const frame = { width: 960 * k, height: 460 * k, corner: [{ right: 320 * k, bottom: 95 * k }, { right: 120 * k, bottom: 160 * k }] };
    for (const x of [105, 105, 250, 504, 504, 504]) {
      const b = { x: x * k, y: 124 * k, halfW: 34 * k, halfH: 17 * k };
      liftLabel(b, labels, 0, 1 / 60, 69 * k, 5, frame);
      for (const c of frame.corner) expect(b.x - b.halfW >= c.right || b.y - b.halfH >= c.bottom).toBe(true);
      for (const a of labels) if (a !== b) expect(Math.abs(a.x - b.x) >= a.halfW + b.halfW || Math.abs(a.y - b.y) >= a.halfH + b.halfH).toBe(true);
    }
  });
});
