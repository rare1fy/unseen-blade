import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR } from '../src/present/asm/roomShape';
import { RoomPieces } from '../src/present/act/puzzles';
import { cue } from '../src/audio/cues';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

function makePieces(id: string) {
  const m = MAP_BY_ID[id];
  mapStage(m);
  const sp = mapShape(m);
  const grid = new FloorGrid(sp);
  return new RoomPieces(new THREE.Group(), sp, grid, 'earth', m.seed);
}

describe('ambushWall piece (hj_alley)', () => {
  it('orientates all three ambush walls toward the alley (including north wall 2 facing south)', () => {
    const rp = makePieces('hj_alley');
    const walls = rp.ambushPieces();
    expect(walls).toHaveLength(3);

    // Wall 0 (south alley east wall): alley is to the west (-x)
    expect(walls[0].ambushIdx).toBe(0);
    expect(walls[0].run).toBe('x');
    expect(walls[0].alleyDir).toEqual([-1, 0]);
    expect(walls[0].sides[0]).toBeGreaterThanOrEqual(0);
    expect(walls[0].sides[1]).toBe(-1);

    // Wall 1 (cross alley north wall): alley is to the south (+z), facing camera
    expect(walls[1].ambushIdx).toBe(1);
    expect(walls[1].run).toBe('z');
    expect(walls[1].alleyDir).toEqual([0, 1]);
    expect(walls[1].sides[0]).toBe(-1);
    expect(walls[1].sides[1]).toBeGreaterThanOrEqual(0);

    // Wall 2 (north alley east wall): alley is to the west (-x)
    expect(walls[2].ambushIdx).toBe(2);
    expect(walls[2].run).toBe('x');
    expect(walls[2].alleyDir).toEqual([-1, 0]);
    expect(walls[2].sides[0]).toBeGreaterThanOrEqual(0);
    expect(walls[2].sides[1]).toBe(-1);

    // Lean-to rubble stays <= 0.35 m tall so open alcoves never block movement or camera
    for (const w of walls) {
      expect(w.ambushVis).toBeTruthy();
      const rb = w.ambushVis!.rubble;
      rb.visible = true;
      w.g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rb);
      expect(box.max.y).toBeLessThanOrEqual(0.35 + 1e-4);
      rb.visible = false;
    }
    rp.dispose();
  });

  it('keeps inert ambush walls solid on 3 strikes (dull clack, 0 hits, never opens)', () => {
    const rp = makePieces('hj_alley');
    const w0 = rp.ambushPieces()[0];
    rp.setAmbushInert(0, true);
    const cx = (w0.rect.x0 + w0.rect.x1) / 2;
    const cz = (w0.rect.z0 + w0.rect.z1) / 2;
    const cueMock = vi.mocked(cue);
    cueMock.mockClear();

    for (let i = 0; i < 3; i++) {
      rp.strike({ k: 'circle', x: cx - 0.8, z: cz, r: 1.5 });
    }
    expect(w0.hits).toBe(0);
    expect(w0.open).toBe(false);
    expect(w0.t).toBeLessThan(0);
    expect(cueMock).toHaveBeenCalledWith('clack', expect.any(Number));
    rp.dispose();
  });

  it('breaks occupied ambush wall on 3rd strike, turns alcove to FLOOR, and emits ambush broken event', () => {
    const rp = makePieces('hj_alley');
    const w1 = rp.ambushPieces()[1];
    const cx = (w1.rect.x0 + w1.rect.x1) / 2;
    const cz = (w1.rect.z0 + w1.rect.z1) / 2;

    rp.strike({ k: 'circle', x: cx, z: cz + 0.9, r: 1.5 });
    expect(w1.hits).toBe(1);
    expect(w1.t).toBeLessThan(0);
    rp.strike({ k: 'circle', x: cx, z: cz + 0.9, r: 1.5 });
    expect(w1.hits).toBe(2);
    expect(w1.t).toBeLessThan(0);
    rp.strike({ k: 'circle', x: cx, z: cz + 0.9, r: 1.5 });
    expect(w1.hits).toBe(3);
    expect(w1.t).toBe(0);
    expect(rp.grid.at(cx, cz)).toBe(FLOOR);

    const evs = rp.update(0.05, new THREE.Vector3(cx, 0, cz + 1.5), false);
    expect(evs.some(e => e.k === 'ambush' && e.ambushIdx === 1 && e.outcome === 'broken')).toBe(true);

    // Step animation to completion -> wall + eave hidden, rubble visible, open = true
    for (let i = 0; i < 12; i++) rp.update(0.05, new THREE.Vector3(cx, 0, cz + 1.5), false);
    expect(w1.open).toBe(true);
    expect(w1.ambushVis!.wallPivot.visible).toBe(false);
    expect(w1.ambushVis!.eaveGroup.visible).toBe(false);
    expect(w1.ambushVis!.rubble.visible).toBe(true);
    rp.dispose();
  });

  it('leaves legacy crossroads hollow wall completely unchanged (draft cue, reward hidden, 3 hits to break)', () => {
    const rp = makePieces('crossroads');
    const hollow = rp.pieces.find(p => p.kind === 'hollow')!;
    expect(hollow).toBeTruthy();
    expect(hollow.ambushIdx).toBeUndefined();
    expect(hollow.ambushVis).toBeUndefined();
    expect(rp.ambushPieces()).toHaveLength(0);

    // Secret reward behind crossroads hollow wall is still hidden
    const hiddenRewards = rp.rewards.filter(r => rp.isRewardHidden(r));
    expect(hiddenRewards.length).toBeGreaterThan(0);

    // Draft cue fires within 4.6 m
    const cx = (hollow.rect.x0 + hollow.rect.x1) / 2;
    const cz = (hollow.rect.z0 + hollow.rect.z1) / 2;
    const cueMock = vi.mocked(cue);
    cueMock.mockClear();
    rp.update(2.0, new THREE.Vector3(cx + 2.0, 0, cz), true);
    expect(cueMock).toHaveBeenCalledWith('snowWind', expect.any(Number));
    rp.dispose();
  });
});
