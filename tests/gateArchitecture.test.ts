import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { RoomPieces } from '../src/present/act/puzzles';
import { MAP_BY_ID, MAP_CELL, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';
import { gateFrame, gateHouse, gateLeaf, southGateFrame, wallHOf, wallPiece, type Gate, type WallStyle } from '../src/present/asm/arena';
import { floatingCells } from '../src/present/asm/check';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { voxX, voxY, voxZ } from '../src/present/look/worldGrid';
import { M, PLAY } from '../src/present/scenes/props';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxRing: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

const styles: WallStyle[] = ['earth', 'stockade', 'plaster'];
const height = (w: VoxWorld) => {
  let top = -1;
  for (const k of w.cells.keys()) top = Math.max(top, voxY(k));
  return top;
};

describe('combat gate and wall silhouettes', () => {
  it.each([
    ['courtyards', 'earth'], ['wl_drumcamp', 'stockade'], ['cx_study', 'plaster'],
  ] as const)('%s leaves the centre clear when the door first becomes passable', (id, style) => {
    const map = MAP_BY_ID[id];
    mapStage(map);
    const sp = mapShape(map), room = new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), style, map.seed);
    try {
      const doors = room.pieces.filter(p => p.kind === 'door');
      expect(doors.length).toBeGreaterThan(0);
      for (const p of doors) room.openPiece(p);
      const hero = new THREE.Vector3(sp.enter[0], 0, sp.enter[1]);
      room.update(0.37, hero, false);
      for (const p of doors) {
        expect(p.passable).toBe(true);
        expect(p.leaves).toHaveLength(2);
        p.g.updateWorldMatrix(true, true);
        const axis = p.run === 'z' ? 'x' : 'z';
        const centre = p.g.position[axis];
        for (const leaf of p.leaves!) {
          const bounds = new THREE.Box3().setFromObject(leaf);
          expect(bounds.max[axis] < centre - 0.4 || bounds.min[axis] > centre + 0.4).toBe(true);
        }
      }
      room.update(0.5, hero, false);
      expect(doors.every(p => p.open)).toBe(true);
    } finally {
      room.dispose();
    }
  });

  it.each(styles)('%s walls stay inside the collision band at body height, even on a broken run', st => {
    for (const dir of ['x', 'z'] as const) {
      const w = new VoxWorld(CELL);
      wallPiece(w.box.bind(w), st, dir, -70, 69, -3, 3, 49, () => dir === 'x' ? 0.2 : 1, 0);
      expect(floatingCells(w.cells).count).toBe(0);
      expect(height(w)).toBeLessThanOrEqual(53);
      let outside = 0;
      for (const k of w.cells.keys()) {
        const a = dir === 'x' ? voxX(k) : voxZ(k), b = dir === 'x' ? voxZ(k) : voxX(k);
        if (a < -70 || a > 69 || (voxY(k) < 33 && Math.abs(b) > 3)) outside++;
      }
      expect(outside).toBe(0);
    }
  });

  it.each(styles)('%s entrances stay open above the lock, exits stay clear on all three sides', st => {
    const front = new VoxWorld(CELL);
    southGateFrame(front.box.bind(front), st, 0, -3, 3);
    expect(floatingCells(front.cells).count).toBe(0);
    expect(height(front)).toBeLessThanOrEqual(41);
    expect(front.has(0, 22, 0)).toBe(true);
    for (const k of front.cells.keys()) {
      if (Math.abs(voxX(k)) < 15 && voxY(k) > 31) throw Error('roof across the front entrance');
    }
    for (const out of [[0, -1], [-1, 0], [1, 0]] as Gate['out'][]) {
      const w = new VoxWorld(CELL);
      const along = out[0] ? 'z' : 'x';
      gateFrame(w.box.bind(w), st, { id: 'path', x: 0, z: 0, w: 2.8, along, out, open: true }, 7, 0);
      expect(floatingCells(w.cells).count).toBe(0);
      expect(height(w)).toBeLessThanOrEqual(M(wallHOf(st)) + 16);
      const mid = along === 'x' ? M(PLAY.z0) - 4 : out[0] < 0 ? M(PLAY.x0) - 4 : M(PLAY.x1) + 3;
      expect(along === 'x' ? w.has(0, -1, mid) : w.has(mid, -1, 0)).toBe(true);
      for (const k of w.cells.keys()) {
        const a = along === 'x' ? voxX(k) : voxZ(k);
        if (voxY(k) >= 0 && voxY(k) < 33 && Math.abs(a) < 20) throw Error('blocked exit');
      }
    }
  });

  it.each(styles)('%s courtyard preserves headroom and one cuttable mesh per moving part', st => {
    // The three adjacent D cells in each of these maps form one double door.
    const frame = new VoxWorld(CELL), leaf = new VoxWorld(CELL), half = M(3 * MAP_CELL / 2), h = 49;
    gateHouse(frame.box.bind(frame), st, half, h, 'court');
    gateLeaf(leaf.box.bind(leaf), st, half - 1, h - 3, false, true);
    expect(floatingCells(frame.cells).count).toBe(0);
    expect(height(frame)).toBeLessThanOrEqual(h + 7);
    for (const k of frame.cells.keys()) {
      if (voxX(k) >= -half + 2 && voxX(k) < half - 2 && voxY(k) <= h) throw Error('low court lintel');
      if (voxZ(k) < -5 || voxZ(k) > 4) throw Error('eave beyond original frame');
    }
    for (const k of leaf.cells.keys()) {
      if (voxX(k) < 0 || voxX(k) >= half - 1 || voxZ(k) < -2 || voxZ(k) > 1) throw Error('leaf exceeds swing envelope');
    }
    let tri = 0;
    for (const w of [frame, leaf]) {
      const meshes = w.build({ ground: false });
      expect(meshes).toHaveLength(1);
      const m = meshes[0];
      expect(m.geometry.getAttribute('aVox')).toBeDefined();
      tri += m.geometry.index!.count / 3 * (w === leaf ? 2 : 1);
      m.geometry.dispose();
    }
    expect(tri).toBeLessThan(3200);
  });
});
