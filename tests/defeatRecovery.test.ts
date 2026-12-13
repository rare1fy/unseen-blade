import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { audio } from '../src/audio/audio';
import * as cues from '../src/audio/cues';
import * as time from '../src/present/engine/clock';
import * as fx from '../src/present/fx/fx';
import { ActShow } from '../src/present/act/show';
import { chapterRoom } from '../src/present/act/campaign';
import { runMods } from '../src/present/act/meta';
import { newGame, profile, resetProfileCache, save } from '../src/present/act/profile';
import { loadRunSave, RUN_SAVE_KEY } from '../src/present/act/runSave';
import { beginStoryPreview, endStoryPreview } from '../src/present/act/storyPreview';

vi.mock('../src/present/scenes/transWipe', () => ({
  WIPE: { look: 'bamboo' }, wipeTransit: async (swap: () => void) => swap(),
}));

const store = new Map<string, string>();
let openChoices: () => void;
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.spyOn(time, 'after').mockImplementation((_, fn) => { openChoices = fn; });
  vi.spyOn(time, 'slowmo').mockImplementation(() => {});
  vi.spyOn(cues, 'cue').mockImplementation(() => {});
  vi.spyOn(audio, 'stopMusic').mockImplementation(() => {});
  vi.spyOn(audio, 'playMusic').mockResolvedValue(undefined);
  vi.spyOn(fx, 'fxFlare').mockImplementation(() => {});
  vi.spyOn(fx, 'fxRing').mockImplementation(() => {});
  resetProfileCache();
  Object.assign(profile(), { proStage: 'done', iron: 31, herb: 21, godMode: true, northCleared: [0] });
  save();
});
afterEach(() => {
  endStoryPreview();
  resetProfileCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Run the actual death callback and title continue logic. Only rendering, ads and menus are replaced.
function game() {
  const plan = chapterRoom('north', 1, 1);
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'fight', deadSeq: 0, room: 1, region: 1, route: 'north', runMode: 'chapter',
    startRegion: 0, chaseDepth: 1, plan, nextRooms: [], locale: plan.locale,
    kills: 22, eliteKills: 2, bosses: 1, bossKilled: true, usedRevive: false,
    clearedFloorIron: 100, clearedFloorHerb: 120, clearedFirstIron: 0, clearedFirstHerb: 0,
    firstChapterClearBonus: { iron: 31, herb: 21 },
    hero: { hp: 80, maxHp: 100, revive: vi.fn(), pos: new Vector3() }, foes: [],
    hud: { flask: { heal: vi.fn() } }, banner: { show: vi.fn() }, perks: { moves: {}, owned: {} },
    mods: runMods(profile()), baseFoe: {}, rewardBag: [], northBuffs: [], claimedChests: [],
    visited: ['fight', 'fight'], maps: [], shapes: [], usedPoolBosses: [], genBlessings: [],
    cancelQte: vi.fn(), cards: { open: vi.fn(async () => 0) }, watchAd: vi.fn(async () => true),
    finishRoomFightLog: vi.fn(), campNextHint: vi.fn(), syncCollectorVisuals: vi.fn(),
    dropPreCompound: vi.fn(), enterYard: vi.fn(), resumeRun: vi.fn(),
  });
  return show;
}

function reboot() {
  resetProfileCache();
  const next = game();
  next.continueGame();
  return next;
}

const settled = {
  runs: 1, deaths: 1, wins: 0, godModeDeaths: 1, northRuns: 1, northBestRegion: 1, northBestRoom: 1,
  iron: 106, herb: 111, northCleared: [0],
};

it('倒地即存追击保底，旧房间尚未来得及删除也只结算一次，首斩不重领', () => {
  const show = game();
  show['saveRunCheckpoint'](false, true);
  const stale = store.get(RUN_SAVE_KEY)!;
  show['dead']();
  show['flushRunSave']();
  expect(show['cards'].open).not.toHaveBeenCalled();
  expect(loadRunSave()).toBeNull();
  expect(profile()).toMatchObject({ iron: 31, herb: 21, deaths: 0 });
  store.set(RUN_SAVE_KEY, stale);
  const recovered = reboot();
  expect(recovered.enterYard).toHaveBeenCalledOnce();
  expect(recovered['resumeRun']).not.toHaveBeenCalled();
  expect(recovered['banked']).toEqual({ iron: 75, herb: 90 });
  expect(loadRunSave()).toBeNull();
  expect(profile()).toMatchObject(settled);
  reboot();
  expect(profile().pendingDefeat).toBeUndefined();
  expect(profile()).toMatchObject(settled);
});

it('续命撤销待结算，保留已用续命的房间断点，再次倒地不能再续命', async () => {
  const show = game();
  show['saveRunCheckpoint'](false, true);
  vi.mocked(show['cards'].open).mockResolvedValueOnce(1);
  show['dead']();
  await openChoices();
  expect(show['hero'].revive).toHaveBeenCalledWith(50, 2.2);
  const next = reboot();
  expect(next['resumeRun']).toHaveBeenCalledWith(expect.objectContaining({ usedRevive: true }));
  expect(profile()).toMatchObject({ iron: 31, herb: 21, deaths: 0 });
  expect(profile().pendingDefeat).toBeUndefined();
  next['runEntrySave'] = loadRunSave()!;
  next['usedRevive'] = next['runEntrySave'].usedRevive;
  next['dead']();
  await openChoices();
  expect(vi.mocked(next['cards'].open).mock.calls[0][0].map(c => c.boon.id)).toEqual(['dead_home', 'haul_bonus']);
  expect(profile()).toMatchObject(settled);
  reboot();
  expect(profile()).toMatchObject(settled);
});

it('独行不提供续命，观影加半只对本次结算与旧档未付首斩生效', async () => {
  const show = game();
  Object.assign(show, { runMode: 'gauntlet', clearedFirstIron: 5, clearedFirstHerb: 6 });
  show['saveRunCheckpoint'](false, true);
  vi.mocked(show['cards'].open).mockResolvedValueOnce(1);
  show['dead']();
  await openChoices();
  expect(show['watchAd']).toHaveBeenCalledWith('haul_bonus', expect.any(String), expect.any(String));
  reboot();
  expect(profile()).toMatchObject({ ...settled, iron: 151, herb: 165 });
});

it('写待结算失败时保留旧断点，写续命断点失败时保留待结算', async () => {
  const show = game();
  show['saveRunCheckpoint'](false, true);
  const write = vi.spyOn(localStorage, 'setItem');
  write.mockImplementationOnce(() => { throw Error('storage full'); });
  show['dead']();
  expect(loadRunSave()?.usedRevive).toBe(false);
  const next = reboot();
  next['runEntrySave'] = loadRunSave();
  next['dead']();
  vi.mocked(next['cards'].open).mockResolvedValueOnce(1);
  write.mockImplementationOnce(() => { throw Error('storage full'); });
  await openChoices();
  expect(next['hero'].revive).toHaveBeenCalledOnce();
  // A chest can update the wallet before the next opportunity to save the room.
  profile().iron += 5;
  save();
  expect(loadRunSave()).toBeNull();
  reboot();
  expect(profile()).toMatchObject({ ...settled, iron: settled.iron + 5 });
});

it.each(['flush', 'nextRoom', 'victory'])('续命断点首次写入失败后，%s 清除旧败北记录', async path => {
  const show = game();
  show['saveRunCheckpoint'](false, true);
  show['dead']();
  vi.mocked(show['cards'].open).mockResolvedValueOnce(1);
  vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw Error('storage full'); });
  await openChoices();
  expect(profile().pendingDefeat).toBeDefined();
  if (path === 'victory') show['bankRun'](true);
  else if (path === 'flush') show['flushRunSave']();
  else show['saveRunCheckpoint'](true);
  const next = reboot();
  expect(profile().pendingDefeat).toBeUndefined();
  expect(profile()).toMatchObject({ runs: path === 'victory' ? 1 : 0, deaths: 0 });
  if (path === 'victory') expect(next.enterYard).toHaveBeenCalledOnce();
  else expect(next['resumeRun']).toHaveBeenCalledWith(expect.objectContaining({ usedRevive: true, cleared: path === 'nextRoom' }));
});

it('败北抉择等待输入时关闭，冷启动按正常归窑结算', async () => {
  const show = game();
  let finish!: (choice: number) => void;
  vi.mocked(show['cards'].open).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  show['dead']();
  const popup = openChoices();
  show['flushRunSave']();
  reboot();
  expect(profile()).toMatchObject(settled);
  finish(0);
  await popup;
  expect(profile()).toMatchObject(settled);
});

it('新建江湖丢弃旧档待结算，旧奖励不能流入新档', () => {
  game()['dead']();
  newGame();
  resetProfileCache();
  expect(profile().pendingDefeat).toBeUndefined();
  expect(profile()).toMatchObject({ runs: 0, deaths: 0, iron: 0, herb: 0, proStage: 'village' });
});

it('试映时倒地和归窑都不覆盖真实存档', async () => {
  game()['saveRunCheckpoint'](false, true);
  const before = [...store];
  beginStoryPreview(profile());
  game()['dead']();
  await openChoices();
  endStoryPreview();
  expect([...store]).toEqual(before);
});
