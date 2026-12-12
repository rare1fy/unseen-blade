import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { audio } from '../src/audio/audio';
import { profile, resetProfileCache, save } from '../src/present/act/profile';
import { clearRunSave, RUN_SAVE_KEY } from '../src/present/act/runSave';
import { ActShow } from '../src/present/act/show';
import { beginStoryPreview, endStoryPreview, previewProfile } from '../src/present/act/storyPreview';
import { TUNE } from '../src/present/act/tune';

vi.mock('../src/present/scenes/transWipe', () => ({
  WIPE: { look: 'bamboo' }, wipeTransit: async (swap: () => void | Promise<void>) => { await swap(); },
}));

const storage = new Map<string, string>();
const tune = { heroHp: TUNE.heroHp, dartCharges: TUNE.dartCharges };
beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { fn(0); return 1; });
  vi.spyOn(audio, 'playMusic').mockResolvedValue(undefined);
  resetProfileCache();
  profile().iron = 37;
  save();
  storage.set(RUN_SAVE_KEY, 'suspended real run');
});
afterEach(() => {
  endStoryPreview();
  resetProfileCache();
  Object.assign(TUNE, tune);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Exercise the real director entry points and enterYard. Replace scene construction,
// rendering and dialogue, including an attempted checkpoint deletion during the scene.
function director() {
  const real = profile(), snapshot = [...storage];
  const cleanup = vi.fn(), startRun = vi.fn();
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'yard', room: -1, yardVisit: 0, route: 'north', runMode: 'gauntlet', nextRooms: [],
    hero: { pos: new Vector3(), a: { place: vi.fn() } }, cam: new Vector3(),
    cards: { on: false }, hud: {}, demo: { stop: vi.fn() }, startRun,
    syncHideoutNpcs: vi.fn(), refreshHideoutProps: vi.fn(), syncCollectorVisuals: vi.fn(),
    clearHideoutTrails: vi.fn(), unscaleFoes: vi.fn(), resetCombo: vi.fn(), syncMarks: vi.fn(),
    talk: vi.fn(), stageBossAfterScene: () => ({ cleanup }), stageCh5ThroatScene: vi.fn(),
    buildRoom: (yard: boolean) => {
      show['phase'] = yard ? 'yard' : 'doors';
      if (yard) return;
      expect(previewProfile).not.toBeNull();
      expect(show['runMode']).toBe('chapter');
      expect(show['skipRoomIntro']).toBe(true);
      profile().iron++;
      save();
      clearRunSave();
    },
    ending: async () => {
      profile().seen.ending_a = 1;
      profile().wins++;
      save();
      clearRunSave();
      await show.enterYard();
    },
  });
  const checkReturn = () => {
    expect(show['phase']).toBe('yard');
    expect(previewProfile).toBeNull();
    expect(profile()).toBe(real);
    expect(real.iron).toBe(37);
    expect(real.wins).toBe(0);
    expect(real.seen.ending_a).toBeUndefined();
    expect([...storage]).toEqual(snapshot);
    expect(startRun).not.toHaveBeenCalled();
  };
  return { show, real, cleanup, checkReturn };
}

describe('story rehearsal and the live run', () => {
  it('a direct ending preview does not count as a real victory', async () => {
    const { show, checkReturn } = director();
    await show['debugEnding']('a');
    expect(show['route']).toBe('south');
    checkReturn();
  });

  it('a south post-boss preview returns to the playable yard', async () => {
    const { show, cleanup, checkReturn } = director();
    await show['debugBossAfter'](1);
    expect(cleanup).toHaveBeenCalledOnce();
    expect(show['route']).toBe('south');
    checkReturn();
  });

  it.each([0, 1, 2, 3] as const)('north boss %i needs no onward door after the preview', async ri => {
    const { show, cleanup, checkReturn } = director();
    await show['playNorthBossAfterNode'](ri);
    expect(cleanup).toHaveBeenCalledOnce();
    checkReturn();
  });

  it('a queued story jump takes precedence over returning to the yard', async () => {
    const { show } = director();
    show['pendingStoryJump'] = vi.fn();
    await show['playNorthBossAfterNode'](0);
    expect(previewProfile).not.toBeNull();
    expect(show['phase']).not.toBe('yard');
  });

  it('walking through the unlocked rehearsal gate restores the real locked yard and keeps the checkpoint', async () => {
    const { show, real, checkReturn } = director();
    show['previewNorthGate'](true);
    expect(profile().seen.north_unlocked).toBe(1);
    expect(real.seen.north_unlocked).toBeUndefined();
    await show['playDepartHatCeremony']({ route: 'north', region: 0, mode: 'chapter' });
    checkReturn();
  });

  it('previewing a locked gate keeps other rehearsal changes and the real story flags', async () => {
    profile().seen.duwu_dead = 1;
    save();
    const { show, real, checkReturn } = director();
    beginStoryPreview(real);
    profile().seen.north_clue_1 = 1;
    show['previewNorthGate'](false);
    expect(profile().seen.duwu_dead).toBeUndefined();
    expect(profile().seen.north_clue_1).toBe(1);
    expect(real.seen.duwu_dead).toBe(1);
    await show['playDepartHatCeremony']({ route: 'south' });
    checkReturn();
  });
});
