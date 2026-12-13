import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Mesh, Vector3 } from 'three';
import * as cues from '../src/audio/cues';
import * as fx from '../src/present/fx/fx';
import { ActShow } from '../src/present/act/show';
import { Stations, type Station } from '../src/present/act/stations';

beforeEach(() => {
  vi.spyOn(cues, 'cue').mockImplementation(() => {});
  vi.spyOn(fx, 'fxRing').mockImplementation(() => {});
  vi.spyOn(fx, 'fxSparks').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

// Keep the actual interaction, menu choices, charge and Stations.spend. Omit the 3D wares.
function room(...items: [string, number][]) {
  const stations = new Stations(new Group());
  stations.list = items.map(([id, price]) => ({
    id, label: id, price, done: false, at: new Vector3(), g: new Group(), sign: new Group(),
    edge: new Mesh(), ring: new Mesh(), track: new Mesh(), disc: new Mesh(),
  } as Station));
  const open = vi.fn(async () => -1), save = vi.fn(), banner = vi.fn();
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'doors', hero: { hp: 100, maxHp: 100 }, coins: 100, stations, log: [],
    entering: [], foes: [], bossIntroSys: {}, inp: { latch() {} }, perks: { owned: {} },
    cards: { open }, hud: { on: true, flask: { heal: vi.fn() } }, dialogue: {}, pause: {},
    banner: { show: banner, hide() {} }, hideWorldPlates() {}, feed: { push() {} }, fightLog: { healed: 0 },
    saveRunCheckpoint: save,
  });
  return { show, list: stations.list, open, save, banner };
}

describe('满血时的行商与歇脚', () => {
  it('点裹伤调息不会用掉其他两项，少一点血后仍能正常歇脚', () => {
    const { show, list, save, banner } = room(['rest_heal', 0], ['rest_meditate', 0], ['rest_sharpen', 0]);
    const tap = () => show['executeWorldInteract']({ kind: 'station', id: 'rest_heal' });
    tap();
    expect(list.map(s => s.done)).toEqual([false, false, false]);
    expect(banner).toHaveBeenCalledWith('rest_heal', '气血充盈', expect.any(Number), expect.any(String));
    expect(save).not.toHaveBeenCalled();
    expect(show.phase).toBe('doors');
    show.hero.hp = 99;
    tap();
    expect(show.hero.hp).toBe(100);
    expect(list.map(s => s.done)).toEqual([true, true, true]);
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith(true);
  });

  it('货签提示满血，仍可买虎骨酒并在只剩金疮药时退出', async () => {
    const { show, list, open, save } = room(['buy_heal', 35], ['buy_vigor', 65]);
    open.mockResolvedValueOnce(1);
    await show['shopOverviewMenu']();
    expect(open).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({ boon: expect.objectContaining({
        locked: true, shopInfo: expect.objectContaining({ disabled: true, note: '气血充盈' }),
      }) }),
      expect.objectContaining({ boon: expect.objectContaining({ locked: false }) }),
    ], expect.objectContaining({ leave: true }));
    expect(open).toHaveBeenLastCalledWith([expect.anything()], expect.objectContaining({ leave: true }));
    expect(list.map(s => s.done)).toEqual([false, true]);
    expect(show.hero).toMatchObject({ hp: 115, maxHp: 115 });
    expect(show.coins).toBe(35);
    expect(save).toHaveBeenCalledOnce();
    expect(show.phase).toBe('doors');
    expect(show['shopOpening']).toBe(false);
  });

  it('扣款前再次校验，满血不失钱，受伤后照价只买一次', async () => {
    const { show, list: [s], save } = room(['buy_heal', 35]);
    await show['useStation'](s);
    expect([show.coins, s.done]).toEqual([100, false]);
    expect(save).not.toHaveBeenCalled();
    show.hero.hp = 45;
    await show['useStation'](s);
    await show['useStation'](s);
    expect([show.hero.hp, show.coins, s.done]).toEqual([75, 65, true]);
    expect(save).toHaveBeenCalledOnce();
  });

  it('缺钱与无可精进秘传的限制仍分别生效', async () => {
    const { show, list, open, save } = room(['buy_heal', 35], ['buy_sharpen', 60]);
    show.coins = 34;
    show.hero.hp = 60;
    await show['shopOverviewMenu']();
    expect(open).toHaveBeenCalledWith([
      expect.objectContaining({ boon: expect.objectContaining({
        locked: true, shopInfo: expect.objectContaining({ poor: true, disabled: false }),
      }) }),
      expect.objectContaining({ boon: expect.objectContaining({
        locked: true, shopInfo: expect.objectContaining({ disabled: true, note: '暂无秘传' }),
      }) }),
    ], expect.objectContaining({ leave: true }));
    await show['useStation'](list[0]);
    expect([show.hero.hp, show.coins, list[0].done]).toEqual([60, 34, false]);
    show.coins = 60;
    await show['useStation'](list[1]);
    expect([show.coins, list[1].done]).toEqual([60, false]);
    expect(save).not.toHaveBeenCalled();
  });
});
