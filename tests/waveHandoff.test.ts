import { describe, expect, it, vi } from 'vitest';
import { after } from '../src/present/engine/clock';
import { ActShow } from '../src/present/act/show';

vi.mock('../src/present/engine/clock', async original => ({
  ...await original<typeof import('../src/present/engine/clock')>(), after: vi.fn(), slowmo: vi.fn(),
}));

function arena() {
  vi.mocked(after).mockClear();
  return Object.assign(Object.create(ActShow.prototype), {
    wave: 0, waveGen: 8, wavePending: 0, waveDrainT: 0, stageOf: [], phase: 'fight',
    plan: { type: 'fight', map: 'nr3_pincer', waves: [['nr_halberd'], ['nr_baipi']] },
    foes: [], ambush: null, log: [], flareRidgeBeacon: vi.fn(), banner: { show: vi.fn() },
    spawnWave: vi.fn(), roomClear: vi.fn(), spawnEntry: vi.fn(), floodRoomCleared: false,
    waveQueue: [{ gen: 8, k: 'nr_halberd', idx: 0 }],
  }) as ActShow;
}

describe('战场波次交接', () => {
  it('连锁击杀的内外层只排一次下一波，第二波真正清完才能发奖', () => {
    const s = arena();
    s['resolveWaveEnd'](false);
    s['resolveWaveEnd'](false);
    expect(s['wave']).toBe(1);
    expect(s['floodRoomCleared']).toBe(false);
    expect(after).toHaveBeenCalledTimes(1);
    vi.mocked(after).mock.calls[0][1]();
    expect(s['spawnWave']).toHaveBeenCalledOnce();
    s['waveGen']++;
    s['resolveWaveEnd'](false);
    s['resolveWaveEnd'](false);
    expect(s['floodRoomCleared']).toBe(true);
    expect(after).toHaveBeenCalledTimes(2);
    vi.mocked(after).mock.calls[1][1]();
    expect(s['roomClear']).toHaveBeenCalledOnce();
  });
  it('分院开门与结算的延时回调不能越过重试或切关', () => {
    const s = arena();
    s['stageOf'] = [0, 1];
    s['stageZ'] = [1, 2];
    s['resolveWaveEnd'](false);
    s['resolveWaveEnd'](false);
    expect(after).toHaveBeenCalledTimes(1);
    s['waveGen']++;
    s['resolveWaveEnd'](false);
    s['waveGen']++;
    for (const [, run] of vi.mocked(after).mock.calls) run();
    expect(s['roomClear']).not.toHaveBeenCalled();
    expect(s['waitZone']).toBeUndefined();
  });
  it('来路暂时被挡时保留进场名额，成功换路后再出队', () => {
    const s = arena();
    s['wavePending'] = 1;
    vi.mocked(s['spawnEntry']).mockReturnValueOnce(null).mockReturnValueOnce({} as never);
    s['drainWaveQueue'](0);
    expect(s['wavePending']).toBe(1);
    s['resolveWaveEnd'](false);
    expect(after).not.toHaveBeenCalled();
    s['drainWaveQueue'](.26);
    expect(s['wavePending']).toBe(0);
    expect(s['waveQueue']).toHaveLength(0);
    expect(vi.mocked(s['spawnEntry']).mock.calls.map(c => c[1])).toEqual([0, 1]);
    expect(after).not.toHaveBeenCalled();
  });
  it('无有效增援来路也能离开空场，仍然不能跳过关底首领', () => {
    const s = arena();
    s['wavePending'] = 1;
    s['plan'] = { type: 'boss', locale: 'hj_temple', reward: null, waves: [['hj_mob'], ['hj_boss']] };
    s.region = 0; s.room = 6; s.route = 'south';
    for (let i = 0; i < 5; i++) s['drainWaveQueue'](.3);
    expect(s['waveQueue']).toHaveLength(0);
    expect(s['wave']).toBe(1);
    expect(s['floodRoomCleared']).toBe(false);
    expect(after).toHaveBeenCalledOnce();
    vi.mocked(after).mock.calls[0][1]();
    expect(s['spawnWave']).toHaveBeenCalledOnce();
    expect(s['roomClear']).not.toHaveBeenCalled();
  });
});
