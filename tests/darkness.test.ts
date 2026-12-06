import { describe, expect, it } from 'vitest';
import { MAP_BY_ID, mapShape, mapStage, MAP_CELL } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';
import { DARK_REACH, DarknessGrid } from '../src/present/act/darkness';

describe('indoor darkness grid (hj_granary)', () => {
  const setup = () => {
    const m = MAP_BY_ID['hj_granary'];
    mapStage(m);
    const sp = mapShape(m);
    const g = new FloorGrid(sp);
    const dg = new DarknessGrid(sp, g);
    return { m, sp, g, dg };
  };

  it('uses DARK_REACH = 7.5 m and matches hand-calculated hj_granary lighting across all 5 rules', () => {
    expect(DARK_REACH).toBe(7.5);
    const { m, sp, dg } = setup();
    const lamps = sp.fixed!.indoor!.lamps;
    expect(lamps).toHaveLength(4);

    // 1) 四盏全亮时，整圈走道（第 2–4 行与第 9–11 行的第 1–13 列，第 5–8 行的第 1–4 列与第 10–13 列）没有一个黑格，最远走道格离灯 ~7.07 m
    let maxAisleDist = 0;
    const isAisle = (c: number, r: number) =>
      ((r >= 2 && r <= 4) || (r >= 9 && r <= 11)) && c >= 1 && c <= 13
      || (r >= 5 && r <= 8 && ((c >= 1 && c <= 4) || (c >= 10 && c <= 13)));

    for (let r = 0; r < m.rows.length; r++) {
      for (let c = 0; c < m.rows[r].length; c++) {
        if (!isAisle(c, r)) continue;
        expect(dg.isCellDark(c, r), `aisle cell (${c},${r}) must be lit when all 4 lamps are on`).toBe(false);
        const cx = sp.box.x0 + (c + 0.5) * MAP_CELL;
        const cz = sp.box.z0 + (r + 0.5) * MAP_CELL;
        const nearest = Math.min(...lamps.map(l => Math.hypot(cx - l.x, cz - l.z)));
        if (nearest > maxAisleDist) maxAisleDist = nearest;
      }
    }
    expect(maxAisleDist).toBeCloseTo(7.07, 1);

    // 2) 她的出生格（第 7 列第 12 行，离最近灯 ~8.3 m）与第 13 行所有地面格是黑格
    expect(dg.isCellDark(7, 12)).toBe(true);
    expect(dg.heroInDark(sp.enter[0], sp.enter[1])).toBe(true);
    const spawnNearest = Math.min(...lamps.map(l => Math.hypot(sp.enter[0] - l.x, sp.enter[1] - l.z)));
    expect(spawnNearest).toBeCloseTo(8.32, 1);
    for (let c = 0; c < m.rows[13].length; c++) {
      if (m.rows[13][c] !== '#') {
        expect(dg.isCellDark(c, 13), `row 13 floor cell (${c},13) must be dark`).toBe(true);
      }
    }

    // 3) 第 0 行除北门那一格（第 9 列第 0 行）外都是黑格
    expect(dg.isCellDark(9, 0)).toBe(false);
    for (let c = 0; c < m.rows[0].length; c++) {
      if (m.rows[0][c] === '#') continue;
      if (c === 9) expect(dg.isCellDark(c, 0)).toBe(false);
      else expect(dg.isCellDark(c, 0), `row 0 non-door cell (${c},0) must be dark`).toBe(true);
    }

    // Caching: re-calling setLamps with unchanged state does not recompute
    const prevRef = dg.darkCells();
    expect(dg.setLamps(lamps.map(l => ({ x: l.x, z: l.z, lit: true })))).toBe(false);
    expect(dg.darkCells()).toBe(prevRef);

    // 4) 灭掉西南那盏灯（索引 2: col 4, row 9）后，第 1–6 列 × 第 8–11 行可走格全是黑格，第 7 列第 9、10 行仍是亮格
    const swOut = lamps.map((l, idx) => ({ x: l.x, z: l.z, lit: idx !== 2 }));
    expect(dg.setLamps(swOut)).toBe(true);
    for (let r = 8; r <= 11; r++) {
      for (let c = 1; c <= 6; c++) {
        const ch = m.rows[r][c];
        if (ch === '#' || ch === '~') continue;
        expect(dg.isCellDark(c, r), `SW cell (${c},${r}) must be dark after SW lamp extinguished`).toBe(true);
      }
    }
    expect(dg.isCellDark(7, 9)).toBe(false);
    expect(dg.isCellDark(7, 10)).toBe(false);

    // 5) 北门那一格即使四盏全灭也始终是亮格
    expect(dg.isCellDark(9, 0)).toBe(false);
    dg.setLamps(lamps.map(l => ({ x: l.x, z: l.z, lit: false })));
    expect(dg.isCellDark(9, 0)).toBe(false);

    // updateFoes writes f.mem.inDark accurately
    const foeA = { pos: { x: sp.enter[0], z: sp.enter[1] }, mem: {} as Record<string, any> };
    const northDoorX = sp.box.x0 + 9.5 * MAP_CELL;
    const northDoorZ = sp.box.z0 + 0.5 * MAP_CELL;
    const foeB = { pos: { x: northDoorX, z: northDoorZ }, mem: {} as Record<string, any> };
    dg.updateFoes([foeA, foeB]);
    expect(foeA.mem.inDark).toBe(true);
    expect(foeB.mem.inDark).toBe(false);
  });
});
