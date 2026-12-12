import { OPT } from '../engine/perfOpts';
import { msg } from '../act/i18n';
import { isSteamEdition, PC_VIDEO } from '../../platform/edition';
// 11-18 微信帧率: the quality tier. 极致 = Steam/PC flagship (4K soft shadows, full 4x MSAA, 16-tap AO, uncapped VSync);
// 高 = desktop baseline; 中 / 低 cut what a phone pays for most.
import type { Platform } from '../../platform/index';

export type Tier = 'ultra' | 'high' | 'mid' | 'low';
export type Choice = 'auto' | Tier;
export const TIER_CN: Record<Choice, string> = { auto: '自动', ultra: '极致', high: '高', mid: '中', low: '低' };

/** what each tier draws; fps = 0 means uncapped native VSync (Steam/PC high-refresh displays) */
export const TIERS: Record<Tier, { uiDpr: number; worldMsaa: boolean; shadowMap: number; shadowEvery: number; fps: number; pointLights: number }> = {
  /** Steam / PC Ultra: 4096 soft shadow map, full 4x MSAA even at high DPI, 24 point lights, uncapped native high-refresh VSync */
  ultra: { uiDpr: 3, worldMsaa: true, shadowMap: 4096, shadowEvery: 1, fps: 0, pointLights: 24 },
  /** the UI layer at up to 3 device px per CSS px (native on every phone), MSAA on the 1× world, the shadow map 2048 (1024 on phones) */
  high: { uiDpr: 3, worldMsaa: true, shadowMap: 2048, shadowEvery: 1, fps: 60, pointLights: 18 },
  /** 1.5× interface, baked scenery and a 512 shadow map refreshed every other frame for moving objects. */
  mid: { uiDpr: 1.5, worldMsaa: false, shadowMap: 512, shadowEvery: 2, fps: 60, pointLights: 2 },
  /** 1× interface, contact shadows. Keeps 60 fps target so action combat stays responsive even on low quality. */
  low: { uiDpr: 1, worldMsaa: false, shadowMap: 512, shadowEvery: 2, fps: 60, pointLights: 1 },
};

export const QUALITY = {
  choice: 'auto' as Choice,
  /** the tier in force */
  tier: 'high' as Tier,
  /** what 自动 picked (the device), and steps it took down since (low frame rate) */
  auto: 'high' as Tier, drops: 0, reducedWorld: false,
  /** a phone-sized touch screen or a mini-game (high keeps a phone's shadow at 1024, as before; only these drop a tier by themselves) */
  phone: false,
};
export const tierNow = () => TIERS[QUALITY.tier];

export const effectLimit = (capacity: number) => Math.max(1, Math.floor(capacity * (!OPT.effectBudget || QUALITY.tier === 'high' || QUALITY.tier === 'ultra' ? 1 : QUALITY.tier === 'mid' ? 0.7 : 0.5)));
export const mobileTargets = () => OPT.mobileTargets && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra';
export const lowTargets = () => OPT.mobileTargets && QUALITY.tier === 'low';
export const isUltraQuality = () => QUALITY.tier === 'ultra';
/** Effective software FPS ceiling (0 = native uncapped VSync; phones/mini-games stay capped at tier fps to prevent thermal throttling). */
export function effectiveFpsCap(): number {
  if (__WX__ || QUALITY.phone) return tierNow().fps || 60;
  if (isSteamEdition() || QUALITY.tier === 'ultra' || !QUALITY.phone) {
    return PC_VIDEO.fpsCap === 'vsync' ? 0 : PC_VIDEO.fpsCap;
  }
  return tierNow().fps;
}
export const isTapMini = () => typeof GameGlobal !== 'undefined' && !!(GameGlobal as { __ubTapMiniGame?: boolean }).__ubTapMiniGame;
export const cheapVoxelUniform = { value: 0 };
export function refreshQuality() {
  cheapVoxelUniform.value = OPT.cheapVoxels && (QUALITY.tier === 'low' || (isTapMini() && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra')) ? 1 : 0;
  for (const f of subs) f();
}
function platformFps() {
  const g = (typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis) as any;
  if (P?.name === 'wx' || P?.name === 'tt' || g.__ubTapMiniGame) try {
    const fn = g.wx?.setPreferredFramesPerSecond
      ?? g.tap?.setPreferredFramesPerSecond
      ?? g.tj?.setPreferredFramesPerSecond
      ?? g.tt?.setPreferredFramesPerSecond
      ?? (globalThis as any).tap?.setPreferredFramesPerSecond
      ?? (globalThis as any).tj?.setPreferredFramesPerSecond;
    fn?.(tierNow().fps);
  } catch { /* older base library; gfx still paces drawing */ }
}
const subs: Array<() => void> = [];
export function onQualityChange(fn: () => void) { subs.push(fn); }
function apply() {
  const t: Tier = QUALITY.choice === 'auto' ? QUALITY.auto : QUALITY.choice;
  if (t === QUALITY.tier) return; QUALITY.tier = t; platformFps(); refreshQuality();
}

let P: Platform | null = null;
const ORDER_MOBILE: Choice[] = ['auto', 'high', 'mid', 'low'];
const ORDER_PC: Choice[] = ['auto', 'ultra', 'high', 'mid', 'low'];
/** the settings row: 自动 → (极致 →) 高 → 中 → 低 → 自动 */
export function cycleQuality() {
  const order = !QUALITY.phone ? ORDER_PC : ORDER_MOBILE;
  const idx = order.indexOf(QUALITY.choice);
  setQuality(order[(idx + 1) % order.length]);
}
export function setQuality(c: Choice, persist = true) {
  const wasReduced = QUALITY.reducedWorld, wasTier = QUALITY.tier;
  QUALITY.choice = c; QUALITY.drops = 0;
  if (persist) {
    QUALITY.reducedWorld = false;
    resetQualityMonitor();
    try { P?.storage?.set('ub.quality', c); } catch { /* storage blocked */ }
  }
  apply();
  if (wasReduced && wasTier === QUALITY.tier) refreshQuality();
}
export const qualityLabel = () => msg`画质：${QUALITY.choice === 'auto' ? msg`自动（${TIER_CN[QUALITY.tier]}）` : TIER_CN[QUALITY.choice]}`;

/** at boot, before the renderer: the saved choice and the device's tier */
export function initQuality(p: Platform) {
  P = p;
  const g = (typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis) as any;
  const mini = p.name === 'wx' || p.name === 'tt' || !!g.__ubTapMiniGame;
  let phone = mini;
  try { const n = globalThis.navigator as Navigator | undefined, s = globalThis.screen as Screen | undefined; if (n && (n.maxTouchPoints ?? 0) > 0 && s && Math.min(s.width, s.height) < 900) phone = true; } catch { /* no screen info: a computer */ }
  if (isSteamEdition()) phone = false;
  QUALITY.phone = phone; QUALITY.auto = phone ? 'mid' : isSteamEdition() ? 'ultra' : 'high';
  try { const v = p.storage?.get('ub.quality'); if (v === 'auto' || v === 'ultra' || v === 'high' || v === 'mid' || v === 'low') QUALITY.choice = v; } catch { /* storage blocked */ }
  // Mini-game (WeChat / TapTap / Douyin): start <= 4.5 GB RAM or low-benchmark cloud-test Android phones directly at 'low'
  // on Frame 0 so they skip dynamic shadow maps and expensive voxel passes from the very first frame; keep all other
  // mini-game phones capped at 'mid' (players can still choose 高 manually) to avoid full-DPR / bloom VRAM spikes.
  const host = mini ? (g.wx ?? g.tap ?? g.tj ?? (globalThis as any).tap ?? (globalThis as any).tj ?? g.tt) : undefined;
  let pinnedLow = false;
  try {
    const sys = host?.getDeviceInfo?.() ?? host?.getSystemInfoSync?.();
    const rawMem = Number(sys?.memorySize ?? 0);
    const memMb = rawMem > 0 ? (rawMem <= 32 ? rawMem * 1024 : rawMem) : 0;
    const bench = Number(sys?.benchmarkLevel ?? 0);
    if ((memMb > 0 && memMb <= 4608) || (bench > 0 && bench < 18)) {
      QUALITY.auto = 'low';
      pinnedLow = true;
    }
  } catch { /* host system info unavailable */ }
  try {
    host?.getDeviceBenchmarkInfo?.({
      success: (r?: { modelLevel?: number; benchmarkLevel?: number }) => {
        const m = r?.modelLevel;
        const b = Number(r?.benchmarkLevel ?? 0);
        if (m === 3 || (b > 0 && b < 18)) QUALITY.auto = 'low';
        else if (!pinnedLow) QUALITY.auto = 'mid';
        QUALITY.drops = 0;
        apply();
      },
    });
  } catch { /* old base library */ }
  QUALITY.drops = 0; QUALITY.reducedWorld = false;
  cool = 0; resetQualityMonitor(mini ? 3000 : 6000);
  QUALITY.tier = QUALITY.choice === 'auto' ? QUALITY.auto : QUALITY.choice; platformFps(); refreshQuality();
}

// Sustained frame-time monitor: ignore single-frame GC / scene-transition hitches (> 80 ms) and require
// two consecutive slow 2.5 s windows (< ~46.5 fps) before stepping down, so high-end phones (e.g. iPhone 16 Pro Max)
// are never falsely demoted by a transient burst while genuinely struggling devices still drop smoothly.
let elapsed = 0, frames = 0, cool = 6000, slowStreak = 0, stableStreak = 0;
export function resetQualityMonitor(cooldownMs = 1800, loading = false) {
  elapsed = 0; frames = 0; slowStreak = 0;
  // The loading blade ticks between the last frame of combat and the next stage's attach().
  if (!loading) stableStreak = 0;
  cool = Math.max(cool, cooldownMs);
}
/** A resolution change reallocates render targets. Do it under the room transition,
 * after three stable windows, and leave the device's actual tier alone. */
export function recoverWorldResolution() {
  if (!QUALITY.phone || QUALITY.choice !== 'auto' || !QUALITY.reducedWorld || stableStreak < 3) return;
  QUALITY.reducedWorld = false;
  resetQualityMonitor(5000);
  refreshQuality();
}
export function qualityFrame(ms: number) {
  if (QUALITY.choice !== 'auto' || !QUALITY.phone || ms <= 0 || ms > 80) return;
  if (cool > 0) { cool -= ms; return; }
  elapsed += ms; frames++;
  const winMs = (P?.name === 'wx' || P?.name === 'tt' || isTapMini()) ? 2500 : 3000;
  if (elapsed < winMs) return;
  const mean = elapsed / frames;
  frames = elapsed = 0;
  stableStreak = QUALITY.reducedWorld && mean <= 17.8 ? stableStreak + 1 : 0;
  const limit = QUALITY.auto === 'low' ? 25 : 21.5;
  if (mean <= limit) { slowStreak = 0; return; }
  if (++slowStreak < 2) return;
  slowStreak = 0;
  if (QUALITY.auto === 'low') {
    if (QUALITY.reducedWorld) return;
    QUALITY.reducedWorld = true; refreshQuality();
  } else { QUALITY.auto = QUALITY.auto === 'high' ? 'mid' : 'low'; apply(); }
  QUALITY.drops++; cool = 10000;
}
