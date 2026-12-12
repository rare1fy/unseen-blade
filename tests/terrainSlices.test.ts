import { OPT } from '../src/present/engine/perfOpts';
import { VoxWorld } from '../src/present/look/voxkit';
import { WorldGrid, voxCol, voxX, voxY, voxZ } from '../src/present/look/worldGrid';
import { quietBattleGlow } from '../src/present/scenes/battleGlow';

function fixture() {
  const w = new VoxWorld(0.07, true);
  // Negative coordinates, z bit 31 across adjacent tiles, holes, steps, glow and AO strips.
  w.box(-10, -2, -35, 10, -1, 37, 0xccccdd);
  w.box(-7, 0, -12, -7, 6, 30, 0x432124);
  w.box(4, 0, 2, 9, 3, 8, 0xffffff);
  w.box(-3, -3, -34, 0, 4, -30, null);
  w.box(-3, 0, 5, 5, 0, 18, 0xffcc12, 1);
  w.set(8, 4, 5, 0x00ffdd, 1).set(7, 0, -31, 0x00ccdd, 1);
  return w;
}

describe('procedural terrain', () => {
  it('returns ordered column tops and cell iterators across tile boundaries and deletions', () => {
    const w = fixture();
    w.set(3, -99, 130, 1).set(3, -98, -130, 2).set(0, 17, 31, 3).set(0, 9, 31, 4);
    const grid = w.cells as WorldGrid, top = new Map<number, number>();
    const entries = [...grid];
    for (const [k] of entries) {
      const key = voxCol(voxX(k), voxZ(k)), height = voxY(k);
      if ((top.get(key) ?? -99) < height) top.set(key, height);
    }
    expect([...grid.columnTops(-98)]).toEqual([...top]);
    expect([...grid.keys()]).toEqual(entries.map(([key]) => key));
    expect([...grid.values()]).toEqual(entries.map(([, cell]) => cell));
  });

  it('matches direct neighbour tests byte for byte for all vertex, AO, bevel and index buffers', () => {
    const previous = OPT.terrainSlices;
    try {
      for (const cullNorth of [false, true]) {
        const grid = fixture(), direct = new VoxWorld(grid.s);
        for (const [key, cell] of grid.cells) direct.cells.set(key, { ...cell });
        // A small Map bypasses the occupancy bitset and uses individual neighbour lookups.
        expect(direct.cells.size).toBeLessThan(4096);
        const options = { ground: cullNorth, cullNorth };
        OPT.terrainSlices = false;
        quietBattleGlow(direct);
        const expected = direct.build(options);
        OPT.terrainSlices = true;
        quietBattleGlow(grid);
        const actual = grid.build(options);
        try {
          expect(actual.length).toBe(expected.length);
          for (const [i, mesh] of actual.entries()) {
            const a = mesh.geometry, b = expected[i].geometry;
            expect(Object.keys(a.attributes)).toEqual(Object.keys(b.attributes));
            for (const name of Object.keys(a.attributes)) expect(a.attributes[name].array).toEqual(b.attributes[name].array);
            expect(a.index?.array).toEqual(b.index?.array);
          }
        } finally {
          for (const m of [...actual, ...expected]) m.geometry.dispose();
        }
      }
    } finally {
      OPT.terrainSlices = previous;
    }
  });
});
