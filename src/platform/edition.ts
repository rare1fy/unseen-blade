// Single-repo edition feature switches:
//   - Mobile / Mini-Game / Web F2P (`f2p`): rewarded ads, real-time garden clocks, aggressive RAM eviction, 60fps thermal cap.
//   - Steam / PC Console Buy-to-Play (`steam`): zero ads, pure gameplay progression & surplus-currency crafting,
//     pure room-driven garden, Hades-style God Mode (护心模式), uncapped high-refresh VSync & Ultra PC graphics,
//     offline pre-baked assets, zero mobile RAM thrash, Steam Cloud & Achievements.

export type EditionMode = 'f2p' | 'steam';
export type FpsCapChoice = 'vsync' | 60 | 120 | 144 | 240;
export type DisplayModeChoice = 'borderless' | 'fullscreen' | 'windowed';

let testOverride: EditionMode | null = null;

/** Test helper (Vitest): force 'steam' or 'f2p' mode cleanly without mutating build globals. */
export function setEditionOverride(mode: EditionMode | null) {
  testOverride = mode;
}

function queryEditionSteam(): boolean {
  try {
    if (typeof location === 'undefined') return false;
    const sp = new URLSearchParams(location.search);
    const e = sp.get('edition');
    if (e === 'steam' || e === 'pc' || e === 'console') return true;
    if (e === 'f2p' || e === 'mobile') return false;
  } catch { /* non-browser */ }
  return false;
}

/** True when running the Steam / PC buy-to-play standalone edition. */
export function isSteamEdition(): boolean {
  if (testOverride !== null) return testOverride === 'steam';
  if (typeof __STEAM__ !== 'undefined' && __STEAM__) return true;
  if (typeof window !== 'undefined' && window.__ubSteam?.isElectron) return true;
  return queryEditionSteam();
}

/** Alias expressing business/gameplay model (buy-to-play standalone, zero rewarded ads). */
export function isPremiumEdition(): boolean {
  return isSteamEdition();
}

/** Whether mobile rewarded-video ads are enabled in this edition. */
export function adsEnabled(): boolean {
  return !isPremiumEdition();
}

/** Whether Bamboo Stream Garden uses mobile wall-clock timers & daily login gifts (false on Steam). */
export function realTimeGardenEnabled(): boolean {
  return !isPremiumEdition();
}

/** Whether aggressive mobile RAM/VRAM eviction (singleMusic, pruneModelTemplates, 1x1 canvas shrink) applies. */
export function mobileMemorySaverEnabled(): boolean {
  return !isSteamEdition();
}

// ------------------------------------------------------------------ PC / Steam user settings (FPS cap & display mode)
const FPS_KEY = 'ub.fpsCap';
const FPS_ORDER: FpsCapChoice[] = ['vsync', 60, 120, 144, 240];

function readSavedFpsCap(): FpsCapChoice {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(FPS_KEY) : null;
    if (raw === 'vsync') return 'vsync';
    const n = Number(raw);
    if (n === 60 || n === 120 || n === 144 || n === 240) return n;
  } catch { /* storage blocked */ }
  return 'vsync';
}

export const PC_VIDEO = {
  fpsCap: readSavedFpsCap() as FpsCapChoice,
  displayMode: 'borderless' as DisplayModeChoice,
};

export function setFpsCap(cap: FpsCapChoice, persist = true): FpsCapChoice {
  PC_VIDEO.fpsCap = cap;
  if (persist) {
    try { localStorage.setItem(FPS_KEY, String(cap)); } catch { /* storage blocked */ }
  }
  return cap;
}

export function cycleFpsCap(): FpsCapChoice {
  const idx = FPS_ORDER.indexOf(PC_VIDEO.fpsCap);
  return setFpsCap(FPS_ORDER[(idx + 1) % FPS_ORDER.length]);
}
