import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { audio } from '../src/audio/audio';
import * as time from '../src/present/engine/clock';
import * as wipe from '../src/present/scenes/transWipe';
import { newPerks } from '../src/present/act/boons';
import { profile, resetProfileCache, save } from '../src/present/act/profile';
import { ActShow, PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN } from '../src/present/act/show';
import { TUNE } from '../src/present/act/tune';

const defaults = { ...TUNE };
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  resetProfileCache();
  vi.spyOn(audio, 'stopSting').mockImplementation(() => {});
  vi.spyOn(time, 'after').mockImplementation((_, fn) => { fn(); });
  vi.spyOn(wipe, 'wipeTransit').mockImplementation(async swap => { await swap(); });
});
afterEach(() => {
  Object.assign(TUNE, defaults);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetProfileCache();
});

// Keep the real exit, profile serialization, continue and refund paths. Omit 3D room assembly.
function game(step: 1 | 2 | 3 = 1) {
  const room = [PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN][step - 1];
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    ...room, phase: 'doors', prologue: step, coins: 18, coinsFx: { clear() {} },
    hero: { hp: 79, maxHp: 100, qi: TUNE.qiStart, vel: new Vector3() },
    hud: { intent: 0 }, intent: 0, intentVal: 0, perks: newPerks(), baseFoe: {},
    doors: room.nextRooms.map(() => ({ ex: { dir: [0, -1] } })),
    ahead: [], dropAhead() {}, hideWorldPlates() {}, dropPreCompound() {},
    tut: { reset() {}, stop() {} }, queuePro() {}, buildRoom() {},
  });
  return show;
}

function resources(show: ActShow) {
  return [show.hero.qi, show['intentVal'], show.intent, show.hud.intent];
}

describe('序章过门与冷启动继续', () => {
  it.each([[1, 0], [1, 1], [2, 0], [2, 1], [3, 0]] as const)('第 %i 间门 %i 保留真气、返还的零头和奖励方向', async (step, door) => {
    const direct = game(step);
    direct.hero.qi = 2.625;
    direct['ultDamage'] = { landed: 3, blocked: 5 };
    direct['settleUltDamage']();
    direct['leave'](door);
    expect(resources(direct)).toEqual([2.625, 1.875, 1, 1]);
    resetProfileCache();
    const resumed = game();
    await resumed.continueGame();
    expect(resumed['prologue']).toBe(step + 1);
    expect(resumed['plan']?.reward).toEqual(direct['plan']?.reward);
    expect(resources(resumed)).toEqual(resources(direct));
  });

  it('保留听声停步位置，过门后清除，旧档不要求有坐标', () => {
    const show = game();
    show['proAt0'] = { x: -3.1, z: 1.65 };
    for (const stage of ['revealed', 'landed', 'ambushed'] as const) {
      show['savePrologueStep'](stage);
      resetProfileCache();
      expect(profile().proListen).toEqual(show['proAt0']);
    }
    show['leave'](0);
    resetProfileCache();
    expect(profile().proListen).toBeUndefined();
  });

  it('旧档缺少真气和杀意时沿用开场值，未选分路时仍走通用奖励池', async () => {
    profile().proStage = 'bridge';
    profile().proKit = { hp: 61, coins: 20, perks: newPerks() };
    save();
    resetProfileCache();
    const resumed = game();
    await resumed.continueGame();
    expect(resources(resumed)).toEqual([TUNE.qiStart, 0, 0, 0]);
    expect(resumed['plan']?.reward).toEqual({ k: 'boon' });
  });

  it('入房保底不被低真气覆盖，杀意未满一格也保留', async () => {
    const direct = game(2);
    direct.hero.qi = 0.125;
    direct['intentVal'] = 0.625;
    direct['leave'](1);
    resetProfileCache();
    const resumed = game();
    await resumed.continueGame();
    expect(resources(resumed)).toEqual([TUNE.qiStart, 0.625, 0, 0]);
  });
});
