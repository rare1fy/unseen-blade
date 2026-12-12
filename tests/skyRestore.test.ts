import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { Cards } from '../src/present/scenes/cards';
import { isPixelSkyStyle, type Ctx, type SceneDef } from '../src/present/scenes/stage';
import { resolveSkyStyle } from '../src/present/look/skyDome';
import { themeForLocale } from '../src/present/scenes/farHorizon';
import { moodFor } from '../src/present/asm/sky';
import { assemble } from '../src/present/asm/assemble';
import { REGISTRY } from '../src/present/asm/registry';
import { TITLES, titleDefinition, compoundTitleDefinition } from '../src/present/act/title';
import { OPENING_SPEC, RAIN_NIGHT } from '../src/present/act/opening';
import { hideoutScene } from '../src/present/act/hideout';
import { HIDEOUT_ATMOS, PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN, roomDefinition } from '../src/present/act/show';

function collectDecorateNames(def: SceneDef): string[] {
  const added: string[] = [];
  const noop = () => {};
  const cutRows = new Map<number, VoxWorld>();
  const ctx: Ctx = {
    w: new VoxWorld(CELL, true),
    cut: new VoxWorld(CELL, true),
    cutRow: (i: number) => { let rw = cutRows.get(i); if (!rw) { rw = new VoxWorld(CELL, true); cutRows.set(i, rw); } return rw; },
    cards: new Cards(),
    light: noop,
    flame: noop,
    water: noop,
    earthHole: noop,
    rune: noop,
    cutEaves: noop,
    ambient: noop,
    shaft: noop,
    onPhase: noop,
    add(o: THREE.Object3D) {
      o.traverse(child => {
        if (child.name) added.push(child.name);
      });
    },
  };
  def.decorate?.(ctx);
  return added;
}

describe('sky restore guard: classic sky default & locked scenes exempt from farHorizon', () => {
  it('defaults to classic sky unless explicitly opted in with mode: "pixel", and disables blocky clouds', () => {
    expect(isPixelSkyStyle(undefined)).toBe(false);
    expect(isPixelSkyStyle('classic')).toBe(false);
    expect(isPixelSkyStyle({ stars: 0.5 })).toBe(false);
    expect(isPixelSkyStyle({ mode: 'classic' })).toBe(false);
    expect(isPixelSkyStyle({ mode: 'pixel' })).toBe(true);

    const resolved = resolveSkyStyle({ bg: 0x0a0c1a, fog: 0x161c30, skyStyle: { mode: 'pixel', cloudCover: 0.9, voxClouds: 1, smokeCanopy: 0.9 } });
    expect(resolved.cloudCover).toBe(0);
    expect(resolved.voxClouds).toBe(0);
    expect(resolved.smokeCanopy).toBe(0);
  });

  it('moodFor uses default classic sky across all times, seasons, and weather', () => {
    for (const time of ['dawn', 'day', 'overcast', 'sunset', 'dusk', 'night'] as const) {
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
        for (const weather of ['clear', 'rain', 'storm', 'snow', 'mist', 'embers'] as const) {
          const m = moodFor(time, season, weather);
          expect(isPixelSkyStyle(m.skyStyle)).toBe(false);
        }
      }
    }
  });

  it('title screen (title-snow) and opening compound (compound-snow) use classic sky and have no farHorizon', () => {
    const titleDef = titleDefinition(1);
    const titleMood = TITLES[0].mood({ ...titleDef.mood, earth: [...titleDef.mood.earth] });
    expect(isPixelSkyStyle(titleDef.mood.skyStyle)).toBe(false);
    expect(isPixelSkyStyle(titleMood.skyStyle)).toBe(false);
    const titleNames = collectDecorateNames(titleDef);
    expect(titleNames.filter(n => n.startsWith('farHorizon') || n === 'farVoxelSmoke')).toEqual([]);

    const compoundDef = compoundTitleDefinition();
    expect(isPixelSkyStyle(compoundDef.mood.skyStyle)).toBe(false);
    const compoundNames = collectDecorateNames(compoundDef);
    expect(compoundNames.filter(n => n.startsWith('farHorizon') || n === 'farVoxelSmoke')).toEqual([]);
  });

  it('cold open (hs_forge) and rain opening use classic sky and have no farHorizon', () => {
    expect(isPixelSkyStyle(RAIN_NIGHT.skyStyle)).toBe(false);
    expect(themeForLocale('hs_forge', { season: 'winter', weather: 'snow', time: 'night' })).toBeNull();
    expect(themeForLocale('hj_village', { season: 'winter', weather: 'snow', time: 'night' })).toBeNull();

    const { def: openDef } = assemble({
      locale: OPENING_SPEC.locale,
      layout: OPENING_SPEC.layout ?? 'axis',
      mirror: false,
      landmark: OPENING_SPEC.landmark ?? null,
      season: OPENING_SPEC.season ?? 'summer',
      time: OPENING_SPEC.time ?? 'day',
      weather: OPENING_SPEC.weather ?? 'rain',
      seed: OPENING_SPEC.seed ?? 7,
      noFarHorizon: OPENING_SPEC.noFarHorizon,
    }, REGISTRY);
    expect(isPixelSkyStyle(openDef.mood.skyStyle)).toBe(false);
    expect(collectDecorateNames(openDef).filter(n => n.startsWith('farHorizon'))).toEqual([]);

    const { def: coldDef } = assemble({
      locale: 'hs_forge', layout: 'hs_valley', mirror: false, landmark: null,
      season: 'winter', time: 'night', weather: 'snow', seed: 7, exits: [], noFarHorizon: true,
    }, REGISTRY);
    expect(isPixelSkyStyle(coldDef.mood.skyStyle)).toBe(false);
    expect(collectDecorateNames(coldDef).filter(n => n.startsWith('farHorizon'))).toEqual([]);
  });

  it('all four prologue rooms (残村, 断桥, 崔府外廊, 崔府雪庭) use classic sky and attach no farHorizon', () => {
    for (const roomIn of [PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN]) {
      expect(roomIn.nextRooms).toHaveLength(roomIn === PRO_BOSS_IN ? 0 : 1);
      const { def } = roomDefinition(roomIn);
      expect(isPixelSkyStyle(def.mood.skyStyle)).toBe(false);
      const names = collectDecorateNames(def);
      expect(names.filter(n => n.startsWith('farHorizon') || n === 'farVoxelSmoke')).toEqual([]);
    }
  });

  it('hideout across every time and weather uses classic sky and attaches no farHorizon', () => {
    for (const atmo of HIDEOUT_ATMOS) {
      const def = hideoutScene(atmo);
      expect(isPixelSkyStyle(def.mood.skyStyle)).toBe(false);
      const names = collectDecorateNames(def);
      expect(names.filter(n => n.startsWith('farHorizon') || n === 'farVoxelSmoke')).toEqual([]);
    }
  });

  it('regular combat rooms keep farHorizon (without floating sky smoke cubes) while using classic sky by default', () => {
    const { def } = assemble({
      locale: 'hj_village', layout: 'axis', mirror: false, landmark: null,
      season: 'autumn', time: 'dusk', weather: 'clear', seed: 101,
    }, REGISTRY);
    expect(isPixelSkyStyle(def.mood.skyStyle)).toBe(false);
    const names = collectDecorateNames(def);
    expect(names.some(n => n.startsWith('farHorizon_'))).toBe(true);
    expect(names.includes('farVoxelSmoke')).toBe(false);
  });
});
