import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CanvasTexture, Color, DirectionalLight, Vector3 } from 'three';
import { PRO_BRIDGE_IN, PRO_ROOM_IN, PRO_OUTER_IN, PRO_BOSS_IN, roomDefinition } from '../src/present/act/show';
import { REGIONS, NORTH_REGIONS } from '../src/present/act/regions';
import { MAP_BY_ID, ROOM_MAPS, type RoomMap } from '../src/present/asm/roomMaps';
import { LOCALES } from '../src/present/asm/registry';
import { moodFor } from '../src/present/asm/sky';
import { TIME_CN, WEATHER_CN, type Spec, type TimeId, type WeatherId } from '../src/present/asm/types';
import * as world from '../src/present/engine/world';
import { FIELD } from '../src/present/look/fieldLight';
import { WATERU } from '../src/present/look/water';
import { setStage } from '../src/present/scenes/props';
import { applyMood, type Mood } from '../src/present/scenes/stage';

// Use the game's definition and lighting paths. No geometry generation, canvas painting or GPU is needed.
const regions = [...REGIONS, ...NORTH_REGIONS];
function prepare(map: RoomMap, forceSpec: Partial<Spec> | null = null) {
  if (map.prologueOnly) return roomDefinition(PRO_BRIDGE_IN);
  const { locale, seed, kind } = map;
  const region = regions.find(r => r.locales.includes(locale) || r.bossLocale === locale);
  if (!region) throw new Error('Unregistered room locale ' + locale);
  return roomDefinition({
    isYard: false, room: 1, locale, seed, map: map.id, regionSpec: region.spec,
    plan: { type: kind === 'calm' ? 'shop' : kind, locale, reward: null, waves: [] },
    recent: [], nextRooms: [], noArena: false, viewSpec: null, forceSpec,
    yardAtmo: { time: 'dusk', weather: 'clear' },
  });
}

function checkDirection(mood: Mood) {
  applyMood(mood);
  const sun = world.scene.children.find(o => o instanceof DirectionalLight && o.castShadow) as DirectionalLight;
  const expected = new Vector3(...(mood.moonPos ?? [-6, 14, -10] as const)).normalize();
  expect(sun.position.clone().sub(sun.target.position).normalize().distanceTo(expected)).toBeLessThan(1e-6);
  expect(FIELD.uFieldSun.value.distanceTo(expected)).toBeLessThan(1e-6);
  expect(WATERU.uWaterSun.value.distanceTo(expected)).toBeLessThan(1e-6);
}

beforeAll(() => {
  // Only the alpha texture for stage mist needs a browser canvas in these tests.
  vi.spyOn(world, 'canvasTex').mockImplementation(() => new CanvasTexture({} as HTMLCanvasElement));
});
afterAll(() => { vi.restoreAllMocks(); setStage(false); });

describe('authored room lights', () => {
  it.each(ROOM_MAPS)('prepares $id without changing the active room and applies the correct sun', map => {
    const held = FIELD.uField.value.clone(), bearing = FIELD.uFieldSun.value.clone();
    const { spec, def, arena } = prepare(map);
    expect(arena?.shape?.fixed?.id).toBe(map.id);
    expect(spec.locale).toBe(map.locale);
    if (map.weather) expect(spec.weather).toBe(map.weather);
    if (map.time) expect(spec.time).toBe(map.time);
    expect(FIELD.uField.value.equals(held)).toBe(true);
    expect(FIELD.uFieldSun.value.equals(bearing)).toBe(true);
    if (map.prologueOnly) { expect(def.mood.rigLocked).toBe(true); return; }
    expect(def.mood.fieldLook).toBeDefined();
    checkDirection(def.mood);
    if (map.indoor) expect(def.mood.fieldLook).toMatchObject({ wet: 0, shafts: 0 });
  });

  it('blends field light and keeps reflections aligned from a sunny mill to a rainy night at the sluice', () => {
    const from = prepare(MAP_BY_ID.hj_mill).def.mood;
    const to = prepare(MAP_BY_ID.wl_sluice, { weather: 'rain' }).def.mood;
    const a = from.fieldLook!, b = to.fieldLook!;
    for (const k of [0.25, 0.5, 0.75]) {
      applyMood(from, to, k);
      const field = FIELD.uField.value;
      expect(field.y).toBeCloseTo(a.shafts * (1 - k) + b.shafts * k, 6);
      expect(field.z).toBeCloseTo(a.wet * (1 - k) + b.wet * k, 6);
      expect(field.w).toBeCloseTo(a.air * (1 - k) + b.air * k, 6);
      const sky = new Color(a.sky).lerp(new Color(b.sky), k);
      for (const channel of ['r', 'g', 'b'] as const) {
        expect(FIELD.uFieldSky.value[channel]).toBeCloseTo(sky[channel], 6);
      }
      expect(FIELD.uFieldSun.value.length()).toBeCloseTo(1, 6);
      expect(WATERU.uWaterSun.value.distanceTo(FIELD.uFieldSun.value)).toBeLessThan(1e-6);
    }
  });

  it('keeps the granary dry, the scripted temple skyline clear and the prologue free of field light', () => {
    const indoor = prepare(MAP_BY_ID.hj_granary, { weather: 'storm' });
    expect(indoor.def.mood).toMatchObject({ sky: false, fieldLook: { shafts: 0, wet: 0 } });
    const temple = prepare(MAP_BY_ID.hj_boss_temple);
    expect(temple.def.mood.fieldLook).toMatchObject({ air: 0, shafts: 0 });
    for (const input of [PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN]) {
      applyMood(temple.def.mood);
      const { def } = roomDefinition(input);
      expect(def.mood.rigLocked).toBe(true);
      applyMood(def.mood);
      expect(FIELD.uField.value.toArray()).toEqual([0, 0, 0, 0]);
      expect(WATERU.uWaterSun.value.length()).toBe(0);
    }
  });

  it('keeps seasonal bounce on settled snow, and does not cover bare winter decks in snow', () => {
    for (const weather of ['clear', 'rain', 'snow'] as const) {
      const { def } = prepare(MAP_BY_ID.hj_mill, { season: 'winter', time: 'day', weather });
      expect(def.mood.hemiGround).toBe(moodFor('day', 'winter', weather).hemiGround);
      expect(def.mood.fieldLook?.wet).toBe(0);
    }
    const deck = prepare(MAP_BY_ID.wl_sluice, { season: 'winter', weather: 'rain' });
    expect(deck.def.mood.fieldLook?.wet).toBeGreaterThan(0.5);
    expect(deck.def.mood.hemiGround).toBe(deck.def.mood.fieldLook?.bounce);
  });
});

describe('regional lighting matrix', () => {
  it.each(regions)('$id covers every time and weather combination', region => {
    const room = ROOM_MAPS.find(m => m.kind === 'fight' && !m.indoor && !m.prologueOnly && region.locales.includes(m.locale))!;
    const times = Object.keys(TIME_CN) as TimeId[], weathers = Object.keys(WEATHER_CN) as WeatherId[];
    for (const time of times) for (const weather of weathers) {
      const { def, spec } = prepare(room, { time, weather });
      const mood = def.mood, look = mood.fieldLook!;
      expect([spec.time, spec.weather]).toEqual([time, weather]);
      expect([mood.hemiGround, mood.hemiSky, mood.moon, mood.moonI, mood.hemiI, mood.keyI].every(Number.isFinite)).toBe(true);
      expect([look.air, look.wet, look.shafts].every(x => x >= 0 && x <= 1)).toBe(true);
      if (time === 'night' || ['rain', 'storm', 'snow'].includes(weather)) expect(look.shafts).toBe(0);
      if (weather === 'snow' || (spec.season === 'winter' && !LOCALES[spec.locale].noSnow)) expect(look.wet).toBe(0);
      checkDirection(mood);
    }
  });
});
