import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  setEditionOverride,
  isSteamEdition,
  isPremiumEdition,
  adsEnabled,
  realTimeGardenEnabled,
  mobileMemorySaverEnabled,
  setFpsCap,
  PC_VIDEO,
} from '../src/platform/edition';
import { adsAvailable, showRewardedAd } from '../src/platform/ads';
import { isCloudSaveEnabled } from '../src/platform/cloudSave';
import { recycleCanvas } from '../src/platform/index';
import { fresh, godModeDr, hydrateSteamCloud, resetProfileCache } from '../src/present/act/profile';
import { RUN_SAVE_KEY, saveRunState, clearRunSave } from '../src/present/act/runSave';
import { mapSteamLanguage } from '../src/platform/steam';
import {
  isCollectorUnlocked,
  canBuyCollector,
  buyCollector,
  isSandboxBossUnlocked,
  activeOutfitId,
  activeBladeFx,
} from '../src/present/act/collectors';
import {
  ensureGarden,
  seedStepsFor,
  plotStatus,
  harvestPlot,
  waterPlotWithHerb,
  buyRareSeedWithHerb,
  gardenAbundanceActive,
  GARDEN_WATER_HERB_COST,
  GARDEN_RARE_SEED_HERB_COST,
  PLOT_COUNT,
} from '../src/present/act/garden';
import { thirstWeapon } from '../src/present/act/weapons';
import { runReward } from '../src/present/act/meta';
import {
  BIND,
  STEAM_DEFAULT_BINDS,
  resetBinds,
  applyControlPreset,
  toggleControlPreset,
  currentControlPreset,
  detectNonPadDevice,
  isTouchLayout,
  setUiMode,
  PAD,
  familyOf,
} from '../src/present/act/pad';
import { Input } from '../src/present/act/input';
import { effectiveFpsCap, QUALITY, setQuality } from '../src/present/look/quality';
import { OPT, applySteamPerfProfile } from '../src/present/engine/perfOpts';
import { CELL } from '../src/present/bestiary/kit';
import { VoxWorld } from '../src/present/look/voxkit';
import { finishBuild, loadInFrames } from '../src/present/engine/buildSteps';
import { shadowBake, type ShadowLayout } from '../src/present/engine/shadowTiles';
import {
  STAGE_PACK_MAGIC_V3,
  unpackStage,
  type BakedOccGrid,
} from '../src/present/scenes/packedStage';
import { bakeOccGridData, type Ctx } from '../src/present/scenes/stage';
import { Cards } from '../src/present/scenes/cards';

function makeStubCtx(): Ctx {
  const noop = () => {};
  const cutRows = new Map<number, VoxWorld>();
  return {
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
    add: noop,
    onPhase: noop,
  };
}

function packV3SingleTerrain(mesh: THREE.Mesh, layout: ShadowLayout, occ: BakedOccGrid): Uint8Array {
  const g = mesh.geometry;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const pushAligned = (raw: Uint8Array) => {
    const pad = (4 - (size & 3)) & 3;
    if (pad) { chunks.push(new Uint8Array(pad)); size += pad; }
    const start = size;
    chunks.push(raw);
    size += raw.byteLength;
    return { start, bytes: raw.byteLength };
  };
  const rawAttr = (name: string, arr: Float32Array | Uint16Array | Uint32Array | Int32Array, itemSize: number) => {
    const span = pushAligned(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    return { name, type: arr.constructor.name, itemSize, count: arr.length, start: span.start, bytes: span.bytes };
  };
  const rawAttrs = Object.entries(g.attributes).map(([k, v]) => {
    const ba = v as THREE.BufferAttribute;
    return rawAttr(k, ba.array as Float32Array, ba.itemSize);
  });
  rawAttrs.push(rawAttr('index', g.index!.array as Uint16Array | Uint32Array, 1));
  const tiles = {
    tiles: layout.tiles,
    groups: layout.groups!,
    order: rawAttr('order', layout.order!, 1),
    groupOf: rawAttr('groupOf', layout.groupOf!, 1),
    partner: rawAttr('partner', layout.partner, 1),
  };
  const occSpan = pushAligned(occ.grid);
  mesh.updateMatrix();
  const metaBuf = new TextEncoder().encode(JSON.stringify({
    version: 3,
    ops: [],
    meshes: [{
      tiles,
      material: 'terrain',
      glow: 1.35,
      cut: false,
      shadow: true,
      receive: true,
      order: 0,
      name: '',
      matrix: mesh.matrix.toArray(),
      rawAttrs,
    }],
    occGrid: { n: occ.n, x0: occ.x0, z0: occ.z0, invX: occ.invX, invZ: occ.invZ, start: occSpan.start, length: occSpan.bytes },
  }));
  const metaPad = (4 - ((8 + metaBuf.length) & 3)) & 3;
  const total = 8 + metaBuf.length + metaPad + size;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, STAGE_PACK_MAGIC_V3, true);
  dv.setUint32(4, metaBuf.length, true);
  out.set(metaBuf, 8);
  let pos = 8 + metaBuf.length + metaPad;
  for (const c of chunks) { out.set(c, pos); pos += c.byteLength; }
  return out;
}

afterEach(() => {
  setEditionOverride(null);
  setUiMode('auto');
  resetBinds();
  setFpsCap('vsync');
  QUALITY.phone = false;
  setQuality('high', false);
});

describe('Steam buy-to-play edition switches & de-adification', () => {
  it('disables rewarded ads, mini-game cloud, wall-clock garden, and mobile memory savers', async () => {
    setEditionOverride('steam');
    expect(isSteamEdition()).toBe(true);
    expect(isPremiumEdition()).toBe(true);
    expect(adsEnabled()).toBe(false);
    expect(realTimeGardenEnabled()).toBe(false);
    expect(mobileMemorySaverEnabled()).toBe(false);
    expect(adsAvailable()).toBe(false);
    expect(isCloudSaveEnabled()).toBe(false);
    const res = await showRewardedAd({ placement: 'revive', title: 'test', rewardText: 'test' });
    expect(res.watched).toBe(false);
  });

  it('unlocks collectors via gameplay milestones & iron/herb purchases (never ad trials)', () => {
    setEditionOverride('steam');
    const p = fresh();
    p.iron = 100;
    p.herb = 100;
    // Trial Stele locked before any boss defeated, unlocked after any boss defeated
    expect(isCollectorUnlocked(p, 'archive_sandbox', false, true)).toBe(false);
    expect(isSandboxBossUnlocked(p, 'hj_boss')).toBe(false);
    p.seen['ch1_boss_after'] = 1;
    expect(isCollectorUnlocked(p, 'archive_sandbox', false, true)).toBe(true);
    expect(isSandboxBossUnlocked(p, 'hj_boss')).toBe(true);
    expect(isSandboxBossUnlocked(p, 'ly_boss')).toBe(false);

    // Core outfit unlocks via milestone (any boss -> outfit_white)
    expect(isCollectorUnlocked(p, 'outfit_white', false, true)).toBe(true);
    expect(isCollectorUnlocked(p, 'filter_ink', false, true)).toBe(false);
    p.seen['ch2_boss_after'] = 1;
    expect(isCollectorUnlocked(p, 'filter_ink', false, true)).toBe(true);

    // Cosmetics & skins purchased permanently with iron/herb
    expect(isCollectorUnlocked(p, 'skin_lacquer', false, true)).toBe(false);
    expect(canBuyCollector(p, 'skin_lacquer')).toBe(true);
    expect(buyCollector(p, 'skin_lacquer')).toBe(true);
    expect(isCollectorUnlocked(p, 'skin_lacquer', false, true)).toBe(true);
    expect(p.iron).toBe(75);

    // F2P ad-trial fields are ignored on Steam
    p.ads = { total: 0, progress: {}, unlocks: {}, trialOutfit: 'outfit_crimson', trialBladeFx: 'fx_gold' };
    expect(activeOutfitId(p, false)).not.toBe('outfit_crimson');
    expect(activeBladeFx(p, false)).toBe('default');
  });

  it('runs garden purely on combat rooms with herb irrigation, herb rare seeds, and 6-plot Abundance', () => {
    setEditionOverride('steam');
    const p = fresh();
    p.herb = 30;
    const { state, dailyGift } = ensureGarden(p);
    expect(dailyGift).toEqual([]);
    expect(seedStepsFor('angelica')).toBe(3);
    expect(seedStepsFor('xuanzhi')).toBe(8);

    // Wall-clock time alone never matures plots on Steam
    const plot = { seed: 'angelica' as const, plantedAt: Date.now() - 24 * 3600 * 1000, rooms: 0 };
    expect(plotStatus(plot).done).toBe(false);
    expect(plotStatus(plot).stepsDone).toBe(0);

    // Herb irrigation advances growth by +2 rooms immediately
    state.plots[0] = plot;
    expect(waterPlotWithHerb(p, 0)).not.toBeNull();
    expect(p.herb).toBe(30 - GARDEN_WATER_HERB_COST);
    expect(state.plots[0]!.rooms).toBe(2);

    // Rare seed purchase with herbs
    const got = buyRareSeedWithHerb(p);
    expect(got === 'frostlotus' || got === 'xuanzhi').toBe(true);
    expect(p.herb).toBe(30 - GARDEN_WATER_HERB_COST - GARDEN_RARE_SEED_HERB_COST);

    // 6-plot Abundance: +50% harvest & guaranteed seed return
    state.unlocked = PLOT_COUNT;
    expect(gardenAbundanceActive(p)).toBe(true);
    state.plots[0] = { seed: 'angelica', plantedAt: Date.now(), rooms: 3 };
    const h = harvestPlot(p, 0, Date.now(), false);
    expect(h).not.toBeNull();
    expect(h!.abundant).toBe(true);
    expect(h!.herb).toBe(9); // base 6 * 1.5 = 9
    expect(h!.bonusSeed).toBe('angelica');
  });

  it('supports Dark Thirst rotating weapon bonus, 1.25x premium base reward, and God Mode DR scaling', () => {
    setEditionOverride('steam');
    const p = fresh();
    p.seen['ch1_boss_after'] = 1; // unlocks 惊雷陌刀 ('thunder') alongside default 'hanshan'
    p.runs = 3;
    const tw = thirstWeapon(p);
    expect(tw === 'hanshan' || tw === 'thunder').toBe(true);

    const base = runReward({ rooms: 6, elites: 1, boss: true, won: false, kills: 24 });
    const prem = runReward({ rooms: 6, elites: 1, boss: true, won: false, kills: 24 }, { premium: true });
    const both = runReward({ rooms: 6, elites: 1, boss: true, won: false, kills: 24 }, { premium: true, thirst: true });
    expect(prem.iron).toBeGreaterThan(base.iron);
    expect(both.iron).toBeGreaterThan(prem.iron);

    // God Mode: 0% when off, 20% at 0 deaths, +2%/death, capped at 80%
    expect(godModeDr(p)).toBe(0);
    p.godMode = true;
    p.godModeDeaths = 0;
    expect(godModeDr(p)).toBeCloseTo(0.20, 4);
    p.godModeDeaths = 5;
    expect(godModeDr(p)).toBeCloseTo(0.30, 4);
    p.godModeDeaths = 100;
    expect(godModeDr(p)).toBeCloseTo(0.80, 4);
  });
});

describe('Steam PC & Console input alignment', () => {
  it('uses WASD + Mouse + F interact + Hades RB interact defaults on Steam and switches presets cleanly', () => {
    setEditionOverride('steam');
    resetBinds();
    expect(BIND.key.attack).toEqual(STEAM_DEFAULT_BINDS.key.attack);
    expect(BIND.key.special).toEqual(STEAM_DEFAULT_BINDS.key.special);
    expect(BIND.key.dash[0]).toBe('shift');
    expect(BIND.key.interact[0]).toBe('f');
    expect(BIND.key.ult[0]).toBe('r');
    expect(BIND.pad.interact[0]).toBe(5); // RB / R1
    expect(currentControlPreset()).toBe('kbm');

    expect(toggleControlPreset()).toBe('kbd');
    expect(BIND.key.attack[0]).toBe('j');
    expect(BIND.key.interact[0]).toBe('f');
    applyControlPreset('kbm');
    expect(BIND.key.attack[0]).toBe('mouse0');
    expect(BIND.key.special[0]).toBe('mouse2');

    // Steam always resolves non-pad device to desktop keyboard & hides mobile touch layout in auto mode
    expect(detectNonPadDevice()).toBe('key');
    expect(isTouchLayout('touch')).toBe(false);
    expect(familyOf('Valve Steam Deck Controller')).toBe('xbox');

    // Input tracks mouse0/mouse2 & dedicated interact edges cleanly
    const inp = new Input();
    inp.mousePress(0);
    inp.frame(1 / 60);
    expect(inp.b.attack.pressed).toBe(true);
    inp.mouseRelease(0);
    inp.frame(1 / 60);
    expect(inp.b.attack.released).toBe(true);
  });
});

describe('Steam high-refresh FPS, Ultra pipeline & UBK3 zero-inflate stages', () => {
  it('unlocks native VSync (0), Ultra tier, PC perf profile, and skips 1x1 canvas shrink', () => {
    setEditionOverride('steam');
    QUALITY.phone = false;
    setQuality('ultra', false);
    expect(effectiveFpsCap()).toBe(0);
    setFpsCap(144);
    expect(effectiveFpsCap()).toBe(144);
    expect(PC_VIDEO.fpsCap).toBe(144);

    applySteamPerfProfile();
    expect(OPT.singleMusic).toBe(false);
    expect(OPT.effectBudget).toBe(false);
    expect(OPT.mobileTargets).toBe(false);
    expect(OPT.cheapVoxels).toBe(false);
    expect(OPT.cameraTiles).toBe(false);

    const c = { width: 64, height: 64, __ubOffscreen: true };
    recycleCanvas(c);
    expect(c.width).toBe(64);
    expect(c.height).toBe(64);
  });

  it('round-trips a UBK3 GPU-ready stage pack with zero-inflate geometry and pre-baked occGrid', () => {
    const w = new VoxWorld(CELL, true);
    w.box(-140, 0, -140, 140, 0, 140, 0x4b5159);
    w.box(-40, 1, -40, 40, 16, -38, 0x7b563a);
    w.box(-10, 1, 10, 10, 10, 12, 0x8f6e4e);
    let captured: ShadowLayout | undefined;
    shadowBake.capture = (_m, l) => { captured = l; };
    const built = w.build({ glow: 1.35 });
    shadowBake.capture = undefined;

    const src = built.find(m => m.name !== 'shadowTile')!;
    expect(captured).toBeDefined();
    const occ = bakeOccGridData([src])!;
    expect(occ).not.toBeNull();
    const packed = packV3SingleTerrain(src, captured!, occ);

    const root = new THREE.Group();
    const cut = new THREE.Group();
    let decodedOcc: BakedOccGrid | null = null;
    finishBuild(unpackStage(packed, makeStubCtx(), root, cut, undefined, {
      onOccGrid: g => { decodedOcc = g; },
    }));

    expect(decodedOcc).not.toBeNull();
    expect(decodedOcc!.n).toBe(occ.n);
    expect(Array.from(decodedOcc!.grid)).toEqual(Array.from(occ.grid));

    const meshes: THREE.Mesh[] = [];
    root.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const decoded = meshes.find(m => m.userData.stageTerrain)!;
    expect(decoded.geometry.attributes.position.count).toBe(src.geometry.attributes.position.count);
    expect(decoded.geometry.index!.count).toBe(src.geometry.index!.count);

    for (const m of built) m.geometry.dispose();
    root.traverse(o => (o as THREE.Mesh).geometry?.dispose());
  });

  it('maps Steam client languages cleanly and syncs run_save.json with Steam Cloud', async () => {
    expect(mapSteamLanguage('schinese')).toBe('zh');
    expect(mapSteamLanguage('tchinese')).toBe('zh');
    expect(mapSteamLanguage('english')).toBe('en');
    expect(mapSteamLanguage('japanese')).toBe('en');
    expect(mapSteamLanguage('')).toBeNull();
    expect(mapSteamLanguage(undefined)).toBeNull();

    setEditionOverride('steam');
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
    const mem = new Map<string, string>();
    const cloud = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    (globalThis as { window?: unknown }).window = {
      __ubSteam: {
        isElectron: true,
        steamReady: true,
        appId: 480,
        language: 'english',
        unlockAchievement: async () => true,
        setRichPresence: () => {},
        clearRichPresence: () => {},
        cloudRead: async (name: string) => cloud.get(name) ?? null,
        cloudWrite: async (name: string, content: string) => { cloud.set(name, content); return true; },
        cloudDelete: async (name: string) => { cloud.delete(name); return true; },
        onOverlay: () => () => {},
        setDisplayMode: async (m: 'borderless' | 'fullscreen' | 'windowed') => m,
        getDisplayMode: async () => 'borderless' as const,
        onBeforeQuit: () => () => {},
        quit: () => {},
      },
    };
    try {
      resetProfileCache();
      // Writing & clearing a run checkpoint mirrors to Steam Cloud `run_save.json`
      saveRunState({ v: 1, at: 1000, region: 0, room: 2, locale: 'test' } as never);
      expect(cloud.has('run_save.json')).toBe(true);
      clearRunSave();
      expect(cloud.has('run_save.json')).toBe(false);

      // Hydrating adopts newer cloud profile & cloud run_save.json
      const remoteProf = { ...fresh(), runs: 4, at: 5000 };
      cloud.set('profile.json', JSON.stringify(remoteProf));
      cloud.set('run_save.json', JSON.stringify({ v: 1, at: 5500, region: 1, room: 3 }));
      expect(await hydrateSteamCloud()).toBe(true);
      expect(JSON.parse(mem.get(RUN_SAVE_KEY)!).at).toBe(5500);

      // If another device finished the run (cloud profile newer, cloud run_save deleted), stale local run_save is dropped
      cloud.set('profile.json', JSON.stringify({ ...fresh(), runs: 5, at: 9000 }));
      cloud.delete('run_save.json');
      expect(await hydrateSteamCloud()).toBe(true);
      expect(mem.has(RUN_SAVE_KEY)).toBe(false);
    } finally {
      resetProfileCache();
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = prevWindow;
      if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
      else (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  });

  it('loadInFrames accepts a dynamic budget getter for instant title-warmup boost', async () => {
    const prevRaf = (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
    (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0);
    try {
      let budget = 0;
      let calls = 0;
      const result = await loadInFrames((function* () {
        for (let i = 0; i < 4; i++) {
          calls++;
          if (i === 1) budget = 120;
          yield;
        }
        return 'ready';
      })(), () => budget);
      expect(result).toBe('ready');
      expect(calls).toBe(4);
    } finally {
      if (prevRaf === undefined) delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
      else (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = prevRaf;
    }
  });
});
