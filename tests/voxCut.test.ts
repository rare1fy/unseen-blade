// 12-05 破坏系统：体素沿平面切开（act/voxCut.ts）
import { describe, it, expect } from 'vitest';
import { cutCells, recordCells, type VCell } from '../src/present/act/voxCut';

const S = 0.07;
const column = (): VCell[] => { const c: VCell[] = []; for (let x = -2; x < 2; x++) for (let y = 0; y < 12; y++) for (let z = -2; z < 2; z++) c.push({ x, y, z, c: 0x808080 }); return c; };
const norm = (v: [number, number, number]): [number, number, number] => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

describe('voxCut', () => {
  it('splits a column along a tilted plane into two sound geometries', () => {
    const cells = column(), n = norm([0.36, 0.93, 0]), h = 6 * S * n[1];
    const { lo, hi } = cutCells(cells, S, n, h, { core: () => 0xffffff });
    expect(lo && hi).toBeTruthy();
    // every cell is whole on one side or cut by the plane (then it counts on both)
    expect(lo!.cells.length + hi!.cells.length + lo!.edge.length).toBe(cells.length);
    expect(lo!.edge).toBe(hi!.edge);
    for (const side of [lo!, hi!]) {
      const P = side.geo.attributes.position, N = side.geo.attributes.normal, I = side.geo.index!;
      expect(I.count % 3).toBe(0);
      for (let i = 0; i < I.count; i++) expect(I.getX(i)).toBeLessThan(P.count);
      for (let i = 0; i < N.count; i++) expect(Math.hypot(N.getX(i), N.getY(i), N.getZ(i))).toBeCloseTo(1, 4);
      for (const name of ['color', 'aVox', 'aOpen', 'aSize']) expect(side.geo.attributes[name].count).toBe(P.count);
    }
    // nothing of the standing part is above the plane, nothing of the cut-off part below it
    const f = (g: typeof lo, i: number) => { const P = g!.geo.attributes.position; return n[0] * P.getX(i) + n[1] * P.getY(i) + n[2] * P.getZ(i) - h; };
    for (let i = 0; i < lo!.geo.attributes.position.count; i++) expect(f(lo, i)).toBeLessThan(1e-4);
    for (let i = 0; i < hi!.geo.attributes.position.count; i++) expect(f(hi, i)).toBeGreaterThan(-1e-4);
    // the cut face is there on both, in the core colour, lying in the plane
    const caps = (g: typeof lo) => { const P = g!.geo.attributes.position, C = g!.geo.attributes.color; let k = 0; for (let i = 0; i < P.count; i++) if (Math.abs(f(g, i)) < 1e-5 && C.getX(i) > 0.85) k++; return k; };
    expect(caps(lo)).toBeGreaterThan(8); expect(caps(hi)).toBeGreaterThan(8);
  });
  it('gives nothing on a side the plane does not reach', () => {
    const { lo, hi } = cutCells(column(), S, [0, 1, 0], 5, {});
    expect(hi).toBeNull(); expect(lo!.cells.length).toBe(4 * 4 * 12);
  });
  it('records the cells a builder writes', () => {
    const cells = recordCells(w => { w.box(0, 0, 0, 1, 2, 1, 0x112233); w.box(0, 1, 0, 0, 1, 0, null); }, S);
    expect(cells.length).toBe(2 * 3 * 2 - 1);
    expect(cells.every(c => c.c === 0x112233)).toBe(true);
  });
});
