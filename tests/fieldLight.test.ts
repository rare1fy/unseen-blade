import { afterEach, describe, expect, it } from 'vitest';
import { FIELD, fieldLook, setFieldMood } from '../src/present/look/fieldLight';
import { QUALITY, qualityFrame, recoverWorldResolution, resetQualityMonitor, setQuality } from '../src/present/look/quality';
import type { Mood } from '../src/present/scenes/stage';

const original = { ...QUALITY };
const day = { locale: 'hj_farm', time: 'day', weather: 'clear' } as const;
const repeatFrames = (n: number, ms: number) => { for (let i = 0; i < n; i++) qualityFrame(ms); };
afterEach(() => {
  setFieldMood({} as Mood);
  Object.assign(QUALITY, original);
  resetQualityMonitor();
});

describe('field light', () => {
  it('keeps authored skies and indoor floors clear and cuts direct sunlight during storms', () => {
    const storm = { ...day, weather: 'storm' } as const;
    expect(fieldLook(storm, true, false)).toMatchObject({ wet: 0, shafts: 0 });
    expect(fieldLook(storm, false, false)).toMatchObject({ wet: 1, shafts: 0 });
    expect(fieldLook(day, false, true)).toMatchObject({ air: 0, shafts: 0 });
    expect(fieldLook({ ...day, locale: 'title' }, false, false)).toBeUndefined();
  });

  it('activates the sun only when a room is shown and clears it on the next locked shot', () => {
    const mood = { moonPos: [3, 4, 0], fieldLook: fieldLook(day, false, false) } as Mood;
    setFieldMood(mood);
    expect(FIELD.uFieldSun.value.x).toBeCloseTo(0.6);
    expect(FIELD.uField.value.y).toBeGreaterThan(0);
    fieldLook({ ...day, weather: 'rain' }, false, false);
    expect(FIELD.uField.value.z).toBe(0);
    setFieldMood({ ...mood, rigLocked: true });
    expect(FIELD.uField.value.toArray()).toEqual([0, 0, 0, 0]);
  });
});

describe('automatic render scale', () => {
  it('recovers at a room boundary after sustained headroom, without upgrading the device tier', () => {
    Object.assign(QUALITY, { phone: true, choice: 'auto', auto: 'low', tier: 'low', reducedWorld: false });
    repeatFrames(560, 32);
    expect(QUALITY.reducedWorld).toBe(true);
    repeatFrames(495, 17);
    recoverWorldResolution();
    expect(QUALITY.reducedWorld).toBe(true);
    repeatFrames(640, 17);
    resetQualityMonitor(1800, true);
    expect(QUALITY.reducedWorld).toBe(true);
    recoverWorldResolution();
    expect(QUALITY).toMatchObject({ tier: 'low', reducedWorld: false });
  });
  it('does not reapply a stale reduced scale after a manual choice', () => {
    Object.assign(QUALITY, { phone: true, choice: 'auto', auto: 'low', tier: 'low', reducedWorld: true });
    setQuality('low');
    repeatFrames(1000, 35);
    setQuality('auto');
    expect(QUALITY.reducedWorld).toBe(false);
  });
});
