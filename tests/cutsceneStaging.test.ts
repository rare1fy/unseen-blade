import { describe, expect, it } from 'vitest';
import showSrc from '../src/present/act/show.ts?raw';
import cutscenesSrc from '../src/present/act/cutscenes.ts?raw';
import prologueSrc from '../src/present/act/prologue.ts?raw';
import audioSrc from '../src/audio/audio.ts?raw';
import { V3 } from '../src/present/engine/world';
import { PLAY } from '../src/present/scenes/props';
import { FloorGrid, FLOOR } from '../src/present/asm/roomShape';
import { ROOM_MAPS, MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { arenaPlan } from '../src/present/asm/arena';
import { LAYOUTS } from '../src/present/asm/layouts';
import { stageLayout } from '../src/present/asm/assemble';
import { withExits, type ExitId } from '../src/present/asm/exits';
import { Solids } from '../src/present/act/solids';
import {
  flatFloorV3,
  isFlatClear,
  segmentWalkable,
  findOpenSpot,
  findFieldEncounterStage,
  resolveClearCutCam,
  type OccBox,
} from '../src/present/act/cutsceneStage';

function buildMapEnv(id: string) {
  const m = MAP_BY_ID[id];
  mapStage(m);
  const sp = mapShape(m);
  const grid = new FloorGrid(sp);
  const exIds: ExitId[] = (sp.fixed?.exits.length ?? 0) >= 2 ? ['left', 'right'] : ['back'];
  const layout = withExits(stageLayout(LAYOUTS.axis), exIds, sp.fixed);
  const plan = arenaPlan(layout, exIds, m.seed, m.locale, m.kind, sp);
  const solids = new Solids();
  for (const c of plan.covers) {
    solids.add({ kind: 'cover', shape: 'box', x: c.x, z: c.z, hx: c.hx, hz: c.hz, maxY: 2.2 });
  }
  for (const p of plan.props) {
    if (p.kind === 'fence' || p.kind === 'rack') {
      solids.add({ kind: 'prop', shape: 'box', x: p.x, z: p.z, hx: p.rot ? 0.2 : 0.7, hz: p.rot ? 0.7 : 0.2, maxY: 1.2 });
    } else {
      const maxY = p.kind === 'pillar' ? 2.95 : p.kind === 'banner' ? 2.55 : p.kind === 'lamp' ? 2.05 : 0.9;
      solids.add({ kind: 'prop', shape: 'circle', x: p.x, z: p.z, r: 0.42, maxY });
    }
  }
  return { m, sp, grid, plan, solids, box: { ...PLAY } };
}

describe('cutscene staging, occlusion & WeChat BGM invariants (act-264)', () => {
  it('never spreads 2-tuple nearestFloor() into V3(...) in any cutscene/runtime file', () => {
    for (const [label, src] of [
      ['show.ts', showSrc],
      ['cutscenes.ts', cutscenesSrc],
      ['prologue.ts', prologueSrc],
    ] as const) {
      const bad = src
        .split(/\r?\n/)
        .map((line, i) => ({ line: line.replace(/\/\/.*$/, ''), num: i + 1 }))
        .filter(({ line }) => /V3\(\s*\.\.\.[^)]*nearestFloor\s*\(/.test(line));
      expect(bad, label).toEqual([]);
    }
  });

  it('WeChat playMusic keeps outgoing BGM playing during fetch/decode & prefetches BGM subpackages', () => {
    expect(audioSrc).toContain('prefetchMusicSubpacks');
    expect(audioSrc).toContain('fadeOutMusicSource');
    // Must never hard-stop old music synchronously before warm(name) on normal WeChat transitions
    expect(audioSrc).not.toContain('release the old ~44 MB stereo BGM AudioBuffer BEFORE decoding');
  });

  it('flatFloorV3 always produces y = 0 on strictly flat ground floor', () => {
    const { grid, box } = buildMapEnv('crossroads');
    for (const [x, z] of [[0, 0], [-6, -4], [5, 3], [0, -8], [-9, 5]]) {
      const v = flatFloorV3(grid, x, z, box);
      expect(v.y).toBe(0);
      expect(grid.at(v.x, v.z)).toBe(FLOOR);
      expect(grid.elevAt(grid.ix(v.x), grid.iz(v.z))).toBe(0);
    }
  });

  it('stages Feng Tiebi on strictly flat ground with obstacle-free walks across EVERY Region 1 fight map', () => {
    const r1Maps = ROOM_MAPS.filter(m => !m.prologueOnly && m.kind === 'fight' && m.locale.startsWith('hj_'));
    expect(r1Maps.length).toBeGreaterThanOrEqual(8);
    for (const m of r1Maps) {
      const { grid, solids, box } = buildMapEnv(m.id);
      for (const hint of [{ x: 0, z: 2 }, { x: -4.5, z: -1.5 }, { x: 4.5, z: 3.0 }]) {
        const st = findFieldEncounterStage({ grid, solids, box, heroHint: hint, which: 'fengtiebi' });
        expect(st.heroSpot.y, `${m.id} hero y`).toBe(0);
        expect(st.stopPos.y, `${m.id} stop y`).toBe(0);
        expect(st.startPos.y, `${m.id} start y`).toBe(0);
        expect(st.exitPos.y, `${m.id} exit y`).toBe(0);
        expect(st.propPos?.y, `${m.id} anvil y`).toBe(0);
        for (const [label, pt] of [
          ['heroSpot', st.heroSpot],
          ['stopPos', st.stopPos],
          ['startPos', st.startPos],
          ['exitPos', st.exitPos],
          ['anvilPos', st.propPos!],
        ] as const) {
          expect(grid.at(pt.x, pt.z), `${m.id} ${label} floor`).toBe(FLOOR);
          expect(grid.elevAt(grid.ix(pt.x), grid.iz(pt.z)), `${m.id} ${label} elev=0`).toBe(0);
        }
        expect(segmentWalkable(grid, solids, st.startPos, st.stopPos, 0.42, box, 0.72, 0.08), `${m.id} start->stop walkable`).toBe(true);
        expect(segmentWalkable(grid, solids, st.stopPos, st.exitPos, 0.42, box, 0.72, 0.08), `${m.id} stop->exit walkable`).toBe(true);
      }
    }
  });

  it('stages Han Yue temple wall-vault & courtyard stroll cleanly on hj_boss_temple', () => {
    const { grid, solids, plan, box } = buildMapEnv('hj_boss_temple');
    for (const hint of [{ x: 0, z: 1 }, { x: -3.5, z: 2.5 }, { x: 3.5, z: 0 }]) {
      const st = findFieldEncounterStage({
        grid, solids, box, heroHint: hint, which: 'huanyue',
        northGates: plan.gates, wallGap: plan.wall.gap, wallY: 3.71,
      });
      expect(st.heroSpot.y).toBe(0);
      expect(st.stopPos.y).toBe(0);
      expect(st.landPos?.y).toBe(0);
      expect(st.exitPos.y).toBe(0);
      expect(st.wallPos?.y).toBeGreaterThanOrEqual(3.0);
      expect(segmentWalkable(grid, solids, st.landPos!, st.stopPos, 0.45, box, 0.75, 0.08)).toBe(true);
      expect(segmentWalkable(grid, solids, st.stopPos, st.exitPos, 0.45, box, 0.75, 0.08)).toBe(true);
    }
  });

  it('stages Lu Zhao on strictly flat ground with obstacle-free walks across EVERY Region 2 fight map', () => {
    const r2Maps = ROOM_MAPS.filter(m => !m.prologueOnly && m.kind === 'fight' && m.locale.startsWith('ly_'));
    expect(r2Maps.length).toBeGreaterThanOrEqual(7);
    for (const m of r2Maps) {
      const { grid, solids, box } = buildMapEnv(m.id);
      for (const hint of [{ x: 0, z: 2 }, { x: -4, z: 0 }, { x: 4, z: 2 }]) {
        const st = findFieldEncounterStage({ grid, solids, box, heroHint: hint, which: 'luzhao' });
        expect(st.heroSpot.y, `${m.id} hero y`).toBe(0);
        expect(st.stopPos.y, `${m.id} stop y`).toBe(0);
        expect(st.startPos.y, `${m.id} emerge y`).toBe(0);
        expect(st.exitPos.y, `${m.id} exit y`).toBe(0);
        expect(st.propPos?.y, `${m.id} cart y`).toBe(0);
        expect(segmentWalkable(grid, solids, st.startPos, st.stopPos, 0.42, box, 0.72, 0.08), `${m.id} emerge->stop`).toBe(true);
        expect(segmentWalkable(grid, solids, st.stopPos, st.exitPos, 0.42, box, 0.72, 0.08), `${m.id} stop->exit`).toBe(true);
      }
    }
  });

  it('stages Road Du Wu cleanly in the open foreground courtyard on yard_1 & yard_2 (never behind 裹伤调息 signpost)', () => {
    for (const id of ['yard_1', 'yard_2'] as const) {
      const { sp, grid, solids, box } = buildMapEnv(id);
      const c = sp.fixed?.stations ?? [0, 0];
      const dp = findOpenSpot(grid, solids, box, c[0] - 2.15, c[1] + 2.35, 0.62, 1.35);
      const hp = findOpenSpot(grid, solids, box, dp.x + 1.85, dp.z + 0.45, 0.58, 1.15);
      expect(dp.y).toBe(0);
      expect(hp.y).toBe(0);
      expect(isFlatClear(grid, solids, dp.x, dp.z, 0.55, box, 1.0, 0.15)).toBe(true);
      expect(isFlatClear(grid, solids, hp.x, hp.z, 0.55, box, 1.0, 0.15)).toBe(true);
      // Giant wooden station signs sit at z = c[1] - 1.78 / -1.03; Du Wu & Hero must stand strictly SOUTH of them!
      expect(dp.z).toBeGreaterThan(c[1] + 0.8);
      expect(hp.z).toBeGreaterThan(c[1] + 0.8);
    }
  });

  it('resolveClearCutCam automatically orbits away from signposts, tall pillars, and static voxel roofs', () => {
    const box = { x0: -12, x1: 12, z0: -10, z1: 10 };
    const look = V3(0, 1.0, 0);
    const desired = V3(0, 2.2, 4.5);

    const clean = resolveClearCutCam(desired, look, { grid: null, solids: null, bounds: box });
    expect(clean.distanceTo(desired)).toBeLessThan(1e-4);

    const signBoxes: OccBox[] = [{ x: 0, z: 2.1, hx: 0.96, hz: 0.42, maxY: 2.35 }];
    const avoidedSign = resolveClearCutCam(desired, look, {
      grid: null, solids: null, extraBoxes: signBoxes, subjects: [V3(0, 1.05, 0)], bounds: box,
    });
    expect(avoidedSign.distanceTo(desired)).toBeGreaterThan(0.8);
    let hitsSign = false;
    for (let i = 1; i <= 12; i++) {
      const u = i / 13;
      const px = avoidedSign.x + (look.x - avoidedSign.x) * u;
      const pz = avoidedSign.z + (look.z - avoidedSign.z) * u;
      if (Math.abs(px) < 0.96 && Math.abs(pz - 2.1) < 0.42) hitsSign = true;
    }
    expect(hitsSign).toBe(false);

    const occHeightAt = (wx: number, wz: number) => (Math.abs(wx) < 1.6 && wz > 1.2 && wz < 4.8 ? 3.8 : 0);
    const avoidedHouse = resolveClearCutCam(desired, look, {
      grid: null, solids: null, occHeightAt, subjects: [V3(0, 1.05, 0)], bounds: box,
    });
    expect(avoidedHouse.distanceTo(desired)).toBeGreaterThan(1.0);
    expect(occHeightAt(avoidedHouse.x, avoidedHouse.z)).toBeLessThan(avoidedHouse.y - 0.2);

    const solids = new Solids();
    solids.add({ kind: 'prop', shape: 'circle', x: 0, z: 2.2, r: 0.55, maxY: 3.0 });
    const avoidedPillar = resolveClearCutCam(desired, look, {
      grid: null, solids, subjects: [V3(0, 1.05, 0)], bounds: box,
    });
    expect(avoidedPillar.distanceTo(desired)).toBeGreaterThan(0.8);
  });
});
