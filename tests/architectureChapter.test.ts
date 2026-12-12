import { describe, it, expect } from 'vitest';
import { chapterRoom } from '../src/present/act/campaign';
import { TUNE } from '../src/present/act/tune';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { voxX, voxY, voxZ } from '../src/present/look/worldGrid';
import { M, PLAY } from '../src/present/scenes/props';
import { gateFrame, southGateFrame, styleOf, wallHOf, wallPiece, WALL, SOUTH_WALL_H, type Gate } from '../src/present/asm/arena';
import { districtOf, southScreen, wallWindow } from '../src/present/asm/chapterArchitecture';
import { MAP_BY_ID, mapStage, ROOM_MAPS } from '../src/present/asm/roomMaps';
import { floatingCells } from '../src/present/asm/check';
import '../src/present/asm/luoyang/arena_palace';
import '../src/present/asm/xiapi/arena_sandbag';
import '../src/present/asm/wulin';
import '../src/present/asm/cui';
import '../src/present/asm/north';

const chapters = (['south', 'north'] as const).flatMap(route =>
  Array.from({ length: route === 'south' ? 5 : 4 }, (_, i) => {
    const room = (n: number) => MAP_BY_ID[chapterRoom(route, i, n).map!];
    const district = districtOf(room(0))!;
    return { district, room };
  }));

function triangles(w: VoxWorld) {
  const meshes = w.build({ ground: false });
  expect(meshes).toHaveLength(1);
  const count = meshes[0].geometry.index!.count / 3;
  meshes[0].geometry.dispose();
  return count;
}

function opening(w: VoxWorld, left: number, right: number) {
  // 距墙内缘半米，胸口高一米。按默认镜头仰角采样贯穿整条墙带的视线。
  const slope = (TUNE.camH - 1) / TUNE.camD;
  let clear = 0;
  for (let x = left; x <= right; x++) {
    let seen = true;
    for (let z = -3; z <= 3; z++) {
      const y = Math.floor(1 / CELL + (0.5 / CELL + z + 3) * slope);
      if (w.has(x, y, z)) seen = false;
    }
    if (seen) clear++;
  }
  return clear / (right - left + 1);
}

describe('九章建筑', () => {
  it('三十六场战斗与休整使用本章门构，避开首领演出、序章及封闭室内', () => {
    expect(new Set(chapters.map(c => c.district)).size).toBe(9);
    for (const { room, district } of chapters) {
      for (let i = 0; i < 6; i++) expect(districtOf(room(i)), room(i).id).toBe(district);
    }
    for (const m of ROOM_MAPS) if (m.kind === 'boss' || m.prologueOnly || m.indoor) expect(districtOf(m)).toBeUndefined();
  });

  it.each(chapters)('$district 南墙透视与门闩通透，墙带和顶梁高度保持不变', ({ room, district }) => {
    const w = new VoxWorld(CELL), gate = new VoxWorld(CELL);
    const top = M(SOUTH_WALL_H) - 1;
    southScreen(w.box.bind(w), district, -63, 63, 0, top);
    southGateFrame(gate.box.bind(gate), styleOf(room(0).locale), 0, -3, 3, 2.6, district);
    expect(floatingCells(w.cells).count).toBe(0);
    expect(floatingCells(gate.cells).count).toBe(0);
    expect(opening(w, -63, 63)).toBeGreaterThan(0.7);
    expect(opening(gate, -17, 17)).toBeGreaterThan(0.65);
    expect(gate.has(0, 22, 0)).toBe(true);
    for (let x = -63; x <= 63; x++) expect(w.has(x, top, 0)).toBe(true);
    for (const k of w.cells.keys()) {
      if (Math.abs(voxZ(k)) > 3 || Math.abs(voxX(k)) > 63 || voxY(k) > top) throw Error('南墙越界');
    }
    expect(triangles(w) + triangles(gate)).toBeLessThan(3200);
  });

  it.each(chapters)('$district 墙窗嵌在墙带之内，窗下承托连续，保留翻墙落点', ({ room, district }) => {
    const style = styleOf(room(0).locale), top = M(wallHOf(style)) - 1;
    for (const [axis, out] of [['x', -1], ['z', -1], ['z', 1]] as const) {
      const w = new VoxWorld(CELL);
      wallPiece(w.box.bind(w), style, axis, -46, 46, -3, 3, top, () => 0.2, 0);
      const roof = [...w.cells.keys()].filter(k => voxY(k) > 30);
      wallWindow(w.box.bind(w), district, axis, out, 0, -out * 3, 0);
      expect(floatingCells(w.cells)).toMatchObject({ count: 0 });
      expect([...w.cells.keys()].filter(k => voxY(k) > 30)).toEqual(roof);
      for (const k of w.cells.keys()) {
        if (voxY(k) <= 30 && Math.abs(axis === 'x' ? voxZ(k) : voxX(k)) > 3) throw Error('窗构越界');
      }
    }
  });

  it('九种门冠剪影不同，三方向保持两米八净空，封门与通路区分', () => {
    const silhouettes = new Set<string>();
    for (const { room, district } of chapters) {
      const m = room(0), st = styleOf(m.locale);
      mapStage(m);
      for (const out of [[0, -1], [-1, 0], [1, 0]] as Gate['out'][]) {
        const w = new VoxWorld(CELL), along = out[0] ? 'z' : 'x';
        const gate: Gate = { id: 'back', x: 0, z: 0, w: 2.8, along, out, open: true };
        gateFrame(w.box.bind(w), st, gate, M(WALL.thick), 0, district === 'hj', undefined, district);
        expect(floatingCells(w.cells), district).toMatchObject({ count: 0 });
        const centre = along === 'x' ? M(PLAY.z0) - 4 : out[0] < 0 ? M(PLAY.x0) - 4 : M(PLAY.x1) + 3;
        const tops = new Array(61).fill(0);
        for (const k of w.cells.keys()) {
          const a = along === 'x' ? voxX(k) : voxZ(k), b = (along === 'x' ? voxZ(k) : voxX(k)) - centre;
          const y = voxY(k);
          if (y >= 0 && y < 33 && Math.abs(a) < 20) throw Error('门洞被占用');
          if (Math.abs(a) > 30 || Math.abs(b) > 6 || y > M(wallHOf(st)) + 16) throw Error('门楼越界');
          tops[a + 30] = Math.max(tops[a + 30], y - M(wallHOf(st)));
        }
        if (along === 'x') {
          silhouettes.add(tops.join(','));
          expect(triangles(w), district).toBeLessThan(2400);
          const shut = new VoxWorld(CELL);
          gateFrame(shut.box.bind(shut), st, { ...gate, open: false }, M(WALL.thick), 0, false, undefined, district);
          expect(shut.has(0, 22, centre)).toBe(true);
        }
      }
    }
    expect(silhouettes.size).toBe(9);
  }, 15000);
});
