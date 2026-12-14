// 局外存档（act-20，用户：「要有局外内容了」「开始画面……带、继续游戏那些的」）：一份档存在本机（localStorage `ub.profile`），
// 只存局外进度——据点里的局外成长、货币、看过的剧情和对话、解锁的东西；一局之内不存（死了 / 打完回据点再存）。
// 「开始游戏」= 新档（有旧档时要确认），「继续游戏」= 读档回据点。
import { profileStorage } from '../../platform/crazygames';
import { markCloudNewGameEpoch } from '../../platform/cloudSave';
import { isSteamEdition } from '../../platform/edition';
import { steamCloudRead, steamCloudWrite, steamCloudDelete, syncSteamAchievements } from '../../platform/steam';
import type { GardenState } from './garden';
import type { RouteId } from './regionDef';
import { RUN_SAVE_KEY } from './runSave';
import { endStoryPreview, previewProfile } from './storyPreview';

export interface AdProfileState {
  /** Total rewarded ads watched across ALL placements (powers 古窑长明灯 milestones) */
  total: number;
  /** Permanently unlocked collector IDs (early direct unlock via ads) */
  unlocks: Record<string, boolean>;
  /** Per-item ad watch progress toward early unlock */
  progress: Record<string, number>;
  /** Local YYYY-MM-DD for daily cap on Bamboo Stream Garden instant-ripen / rare-seed ads */
  gardenSpeedDay?: string;
  gardenSpeedCount?: number;
  /** Single-run trials / blessings (auto-cleared when the run finishes) */
  trialOutfit?: string | null;
  trialBladeFx?: string | null;
  rentWeapon?: string | null;
  mealUpgraded?: boolean;
  divineSchool?: string | null;
}

export interface Profile {
  v: 1;
  /** All expeditions and deaths. wins counts route finales across both routes, including northWins. */
  runs: number; wins: number; deaths: number;
  /** feat/chapter-crossroads: single-chapter clears & per-route cleared chapter indices (0..4 south, 0..3 north) */
  chapterWins?: number;
  southCleared?: number[];
  northCleared?: number[];
  /** North Route (第二入口 · 北出官道) counters & furthest progress */
  northRuns?: number; northWins?: number;
  northBestRegion?: number; northBestRoom?: number;
  /** act-188: furthest stage progress reached (region 0..4, rooms cleared in that region) — drives hideout facility unlocks */
  bestRegion?: number;
  bestRoom?: number;
  /** act-139 C2: runs cleared without using ad-revive (「孤刃独行」) */ soloWins?: number;
  /** the two currencies carried home from runs and purchased upgrade levels */
  iron: number; herb: number; perks: Record<string, number>;
  /** Stored with the wallet so the payout and removal of its receipt are one write. */
  pendingDefeat?: { route: RouteId; region: number; room: number; iron: number; herb: number; assisted: boolean };
  /** act-118: 碑铭潜能 (Hades Mirror of Night-style dual-aspect permanent talents, free to flip between 阳/阴) */
  mirror?: Record<string, { lv: number; side: 0 | 1 }>;
  /** act-149: 孙媪药炉冥想 · 悟性牌阵 (Hades 2 Altar of Ashes-style 3×3 meditation card grid with Grasp cap) */
  arcana?: { cap: number; rank: Record<string, number>; active: Record<string, boolean> };
  /** story beats and dialogue lines already seen (ids) */ seen: Record<string, number>;
  /** relationships with the people at the hideout (id → points) */ bonds: Record<string, number>;
  /** the costume worn */ wear?: string;
  /** act-139 A1: equipped voxel blade slash FX skin ('default' | 'ink' | 'ember' | 'frostmoon') */ bladeFx?: string;
  /** act-139 A2: equipped UI material skin ('iron' | 'lacquer' | 'bamboo') */ uiSkin?: 'iron' | 'lacquer' | 'bamboo';
  /** act-139 A3: cinema monochrome sumi-ink filter toggle */ inkFilter?: boolean;
  /** act-139 A4: hideout atmosphere preset ('default' | 'snow_night' | 'autumn_rain' | 'sunset') */ hideoutMood?: string;
  /** act-139 A4: enabled 3D voxel hideout decorations */ hideoutDecors?: Record<string, boolean>;
  /** act-139 D1: opt-in rewarded ad progress, lantern oil total, and single-run trials */ ads?: AdProfileState;
  /** Steam buy-to-play: permanent collector unlocks purchased with surplus iron/herb or earned via milestones */
  collectorUnlocks?: Record<string, boolean>;
  /** Steam / Console accessibility: 护心模式 (Hades God Mode — 20% base damage reduction, +2% per death up to 80%) */
  godMode?: boolean;
  godModeDeaths?: number;
  /** 杜五's provisions packed for the next run (feast / purse / wine), used up when the run starts */ meal?: string;
  /** act-125: 文家名刀 equipped weapon id & forging levels (0..3) */
  weapon?: string;
  weaponLv?: Record<string, number>;
  /** act-125: 信物匣 equipped keepsake id & unlocked map (id → combat rooms cleared for ★→★★★) */
  keepsake?: string | null;
  keepsakes?: Record<string, number>;
  /** act-125: Three Kingdoms general encounter events solved (id → clear count) */
  genCleared?: Record<string, number>;
  /** act-132: 营地竹溪药圃种田状态（6 块药畦、种子库存、单局丹药增益与每日赠种记录） */
  garden?: GardenState;
  /** act-127 prologue checkpoint so quitting mid-prologue resumes at the right beat instead of restarting from the village */
  proStage?: 'village' | 'revealed' | 'landed' | 'ambushed' | 'bridge' | 'outer' | 'boss' | 'wake' | 'done';
  proListen?: { x: number; z: number };
  proKit?: { perks: import('./boons').Perks; coins: number; hp: number; qi?: number; intentVal?: number; door?: 0 | 1 };
  /** D4: monotonically persisted Steam achievement unlock flags & clash mastery counter */
  ach?: Record<string, number>;
  clashWins?: number;
  /** last saved (ms since epoch) */ at: number;
}
const KEY = 'ub.profile';
export const fresh = (): Profile => ({ v: 1, runs: 0, wins: 0, deaths: 0, iron: 0, herb: 0, perks: {}, mirror: {}, seen: {}, bonds: {}, weapon: 'hanshan', weaponLv: {}, keepsake: null, keepsakes: {}, genCleared: {}, proStage: 'village', at: Date.now() });
let cur: Profile | null = null;
/** is there a saved profile on this device? */
export function hasSave(): boolean { try { return !!profileStorage.getItem(KEY); } catch { return false; } }
/** the current profile (loaded from the device the first time; a fresh one if there is none or it can't be read) */
export function profile(): Profile {
  if (previewProfile) return previewProfile;
  if (cur) return cur;
  try { const raw = profileStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw) as Partial<Profile> & { scraps?: number }; if (p && p.v === 1) { const { scraps, ...saved } = p; const legacyDone = !saved.proStage && ((saved.runs ?? 0) > 0 || (saved.iron ?? scraps ?? 0) > 0 || (saved.herb ?? 0) > 0 || Object.keys(saved.seen ?? {}).length > 0); cur = { ...fresh(), ...saved, iron: p.iron ?? scraps ?? 0, herb: p.herb ?? 0, proStage: saved.proStage ?? (legacyDone ? 'done' : 'done') }; return cur; } } } catch { /* blocked / broken: start fresh */ }
  cur = fresh(); return cur;
}
/** reset in-memory cache so the next profile() call reloads fresh data (e.g. after cloud-save boot hydration) */
export function resetProfileCache() { cur = null; }
/** write the current profile to the device (and mirror to Steam Cloud + sync Steam achievements on Steam desktop) */
export function save() {
  if (previewProfile) return false;
  const p = profile(); p.at = Date.now();
  const json = JSON.stringify(p);
  let stored = true;
  try { profileStorage.setItem(KEY, json); } catch { stored = false; }
  if (isSteamEdition()) {
    void steamCloudWrite('profile.json', json);
    syncSteamAchievements(p);
  }
  return stored;
}
/** Hydrate local profile & in-progress run checkpoint from Steam Cloud if the cloud snapshot is newer (called once at boot in Steam desktop). */
export async function hydrateSteamCloud(): Promise<boolean> {
  if (!isSteamEdition()) return false;
  let hydrated = false;
  let remoteProfileAt = 0;
  let profileHydrated = false;
  try {
    const raw = await steamCloudRead('profile.json');
    if (raw) {
      const remote = JSON.parse(raw) as Partial<Profile>;
      if (remote && remote.v === 1 && typeof remote.at === 'number') {
        remoteProfileAt = remote.at;
        const local = profile();
        if (remote.at > (local.at ?? 0) || (!hasSave() && (remote.runs ?? 0) > 0)) {
          profileStorage.setItem(KEY, raw);
          cur = null;
          const synced = profile();
          syncSteamAchievements(synced);
          hydrated = true;
          profileHydrated = true;
        }
      }
    }
  } catch { /* fallback to local profile */ }

  // Sync in-progress run checkpoint (`run_save.json`) so players can suspend on PC and resume on Steam Deck
  try {
    const remoteRunRaw = await steamCloudRead('run_save.json');
    const localRunRaw = profileStorage.getItem(RUN_SAVE_KEY);
    let localRunAt = 0;
    if (localRunRaw) {
      try {
        const parsed = JSON.parse(localRunRaw) as { at?: unknown };
        if (typeof parsed?.at === 'number') localRunAt = parsed.at;
      } catch { /* corrupt local run save */ }
    }
    if (remoteRunRaw) {
      const remoteRun = JSON.parse(remoteRunRaw) as { v?: unknown; at?: unknown };
      if (remoteRun && remoteRun.v === 1 && typeof remoteRun.at === 'number') {
        if (!localRunRaw || remoteRun.at > localRunAt) {
          profileStorage.setItem(RUN_SAVE_KEY, remoteRunRaw);
          hydrated = true;
        }
      }
    } else if (profileHydrated && localRunRaw && remoteProfileAt > localRunAt) {
      // Cloud profile is newer and cloud run_save was cleared (run ended on another device) -> drop stale local run save
      profileStorage.removeItem(RUN_SAVE_KEY);
      hydrated = true;
    }
  } catch { /* fallback to local run save */ }

  return hydrated;
}
/** a new game: a fresh profile, saved at once (also clears any in-progress run checkpoint) */
export function newGame() {
  endStoryPreview();
  cur = fresh();
  try { profileStorage.removeItem(RUN_SAVE_KEY); } catch { /* ignore */ }
  if (isSteamEdition()) void steamCloudDelete('run_save.json');
  markCloudNewGameEpoch();
  save();
  return cur;
}
/** Hades-style 护心模式 damage reduction ratio (0 when off; 20% base + 2% per death while enabled, capped at 80%). */
export function godModeDr(p: Profile): number {
  if (!p.godMode) return 0;
  return Math.min(0.80, 0.20 + Math.max(0, Math.floor(p.godModeDeaths ?? 0)) * 0.02);
}
/** mark a story beat / line as seen; true the first time */
export function seeOnce(id: string) { const p = profile(); const first = !p.seen[id]; p.seen[id] = (p.seen[id] ?? 0) + 1; return first; }
