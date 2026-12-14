import { expect, it, vi } from 'vitest';
import { HEARD_PROPS } from '../src/present/act/heardOpening';
import { PRO_ROOM_IN, roomDefinition } from '../src/present/act/show';
import { hjVillage } from '../src/present/asm/hanmo/hj_village';
import { floatingCells } from '../src/present/asm/check';
import { SNOW } from '../src/present/asm/season';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { voxKey } from '../src/present/look/worldGrid';
import { plot } from '../src/present/scenes/flora';
import { M, setStage, stageNow } from '../src/present/scenes/props';
import type { Ctx } from '../src/present/scenes/stage';

it('序章雪村的前后排和侧屋避开槐树与旧门，有接地的墙、出檐、雪脊和两户暖窗', () => {
  const prev = stageNow(), far = hjVillage.far!;
  const w = new VoxWorld(CELL, true);
  // 实测各屋占地（含檐角）和朝院内的方向。门前通行另由 prologueEntry 扫真实网格。
  const lots = [
    [-9.4, -16.94, 32, 21, 0, 1], [-10.8, -20.84, 30, 20, 0, 1],
    [8.95, -17.74, 31, 21, 0, 1], [11.1, -21.14, 33, 19, 0, 1],
    [-14.29, -6.74, 20, 28, 1, 0], [14.38, -8.74, 21, 31, -1, 0],
  ];
  const street = vi.fn<typeof far>((ctx, f) => {
    expect(f.arena?.villageGate).toBe(true);
    const light = vi.fn();
    for (const [x, z, a, b] of lots) {
      const x0 = M(x) - a, x1 = M(x) + a, z0 = M(z) - b, z1 = M(z) + b;
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        if (!w.has(i, -1, j)) throw new Error(`缺地基 ${i},${j}`);
        for (let y = 0; y <= 90; y++) if (w.has(i, y, j)) throw new Error(`压住已有物件 ${i},${y},${j}`);
      }
      expect(plot(w).masses.some(m => m.y1 > 0 && m.x1 >= x0 && m.x0 <= x1 && m.z1 >= z0 && m.z0 <= z1)).toBe(false);
    }
    far({ ...ctx, light }, f);
    expect(light).not.toHaveBeenCalled();
  });
  try {
    hjVillage.far = street;
    expect(roomDefinition({ ...PRO_ROOM_IN, pack: undefined }).arena?.villageGate).not.toBe(true);
    const { def } = roomDefinition({ ...PRO_ROOM_IN, seed: HEARD_PROPS });
    def.build({
      w, cut: new VoxWorld(CELL), cutRow: () => new VoxWorld(CELL),
      cards: { add() {}, count: () => 0, scatter() {} } as unknown as Ctx['cards'],
      light() {}, flame() {}, water() {}, rune() {}, onPhase() {}, add() {}, cutEaves() {}, ambient() {}, shaft() {},
    });
    expect(street).toHaveBeenCalledOnce();
    const cells = new Set<number>(), ridges: number[] = [], warm: boolean[] = [];
    for (const [x, z, a, b, dx, dz] of lots) {
      const X = M(x), Z = M(z);
      let glow = false;
      for (let i = X - a; i <= X + a; i++) for (let j = Z - b; j <= Z + b; j++) {
        for (let y = 0; y <= 90; y++) {
          const cell = w.get(i, y, j);
          if (!cell) continue;
          cells.add(voxKey(i, y, j));
          if (cell.g > 0) glow = true;
        }
      }
      warm.push(glow);
      const at = (d: number, y: number) => w.get(X + d * dx, y, Z + d * dz);
      const top = (d: number) => { let y = 90; while (y >= 0 && !at(d, y)) y--; return y; };
      const wall = Array.from({ length: 43 }, (_, i) => i - 21).filter(d => at(d, 12));
      expect(wall.filter(d => d < -10).length).toBeGreaterThanOrEqual(2);
      expect(wall.filter(d => d > 10).length).toBeGreaterThanOrEqual(2);
      expect(at(0, 12)).toBeUndefined();
      const overhang = Math.max(...wall) + 2, eave = top(overhang), ridge = top(0);
      expect(eave).toBeGreaterThan(45);
      expect(ridge - eave).toBeGreaterThanOrEqual(6);
      expect(at(overhang, eave)?.c).toBe(SNOW);
      expect(at(0, ridge)?.c).toBe(SNOW);
      ridges.push(ridge);
    }
    expect(ridges[1]).toBeGreaterThan(ridges[0]);
    expect(ridges[3]).toBeGreaterThan(ridges[2]);
    expect(warm).toEqual([true, false, true, false, false, false]);
    expect(floatingCells(cells).count).toBe(0);
  } finally {
    hjVillage.far = far;
    setStage(prev.big, prev.k);
  }
}, 100000);
