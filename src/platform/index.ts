// Platform layer: pxui's platform (browser / WeChat / Douyin, picked at runtime) plus the few extras the game needs.
// Game code never touches window/document directly; anything platform-specific goes through here.
import { createPlatform, type PxPlatform } from 'pxui/platform/index.js';
import { landscapeOnPortrait } from './rotate';
import { mobileMemorySaverEnabled } from './edition';

/** The global object: GameGlobal in mini-games, globalThis elsewhere (also the worker sandbox). */
export const G: any = typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis;

/** a real page (browser DOM): the mini-games' adapter fakes a `document` (canvas / image creation only), so `typeof document` can't tell
 *  (11-18 微信小游戏: the DOM tuning panel crashed the boot there) */
export const HAS_DOM = typeof window !== 'undefined' && typeof HTMLElement !== 'undefined' && typeof GameGlobal === 'undefined';

export type VibeLevel = 'light' | 'medium' | 'heavy';

export interface Platform extends PxPlatform {
  /** Short haptic pulse for heavy hits / crits. No-op where unsupported. */
  vibrate(level: VibeLevel): void;
}

const MAX_CANVAS_POOL = 32;
const FREE_CANVASES: any[] = [];
export const canvasPoolStats = { created: 0, reused: 0, pooled: 0 };
try { G.__ubCanvasStats = canvasPoolStats; } catch { /* frozen global */ }

/** Mark a long-lived slot canvas (reused in-place by its owner) so Texture.dispose() never claims it into FREE_CANVASES. */
export function markPersistentCanvas<T>(c: T): T {
  if (c && typeof c === 'object') (c as { __ubPersistent?: boolean }).__ubPersistent = true;
  return c;
}

/** Shrink an offscreen canvas to 1×1 on mobile (freeing Metal IOSurface immediately) and return it to the bounded reuse pool.
 *  On Steam/PC (`!mobileMemorySaverEnabled()`), skip the 1×1 resize so Skia/GPU backing surfaces are reused without reallocation jitter. */
export function recycleCanvas(c: any, force = false): void {
  if (!c || typeof c !== 'object' || c === G.canvas) return;
  if (c.__ubPersistent && !force) return;
  if (force && c.__ubPersistent) c.__ubPersistent = false;
  if (c.__ubInPool) return;
  const shrink = mobileMemorySaverEnabled();
  if (shrink) {
    try {
      if (typeof c.width === 'number' && typeof c.height === 'number' && (c.width > 1 || c.height > 1)) {
        c.width = 1;
        c.height = 1;
      }
    } catch { /* immutable image */ }
  }
  if (!c.__ubOffscreen || c.__ubPersistent) return;
  const cap = shrink ? MAX_CANVAS_POOL : MAX_CANVAS_POOL * 2;
  if (FREE_CANVASES.length < cap) {
    c.__ubInPool = true;
    FREE_CANVASES.push(c);
    canvasPoolStats.pooled = FREE_CANVASES.length;
  }
}

export function trimCanvasPool(keep = 4): void {
  while (FREE_CANVASES.length > keep) {
    const c = FREE_CANVASES.pop();
    if (c) c.__ubInPool = false;
  }
  canvasPoolStats.pooled = FREE_CANVASES.length;
}

function nativeMiniHost(cap?: string): any {
  const g = globalThis as any;
  const cands = [
    typeof wx !== 'undefined' ? wx : null,
    typeof tt !== 'undefined' ? tt : null,
    G?.wx,
    G?.tap,
    G?.tj,
    g?.tap,
    g?.tj,
  ];
  for (const h of cands) {
    if (h && (!cap || typeof h[cap] === 'function')) return h;
  }
  return null;
}

export function triggerMiniGC(): void {
  try {
    nativeMiniHost('triggerGC')?.triggerGC?.();
  } catch { /* unsupported runtime */ }
}

const memListeners = new Set<(level: number) => void>();
let memHooked = false;
export function onMiniMemoryWarning(fn: (level: number) => void): () => void {
  memListeners.add(fn);
  if (!memHooked) {
    memHooked = true;
    try {
      const api = nativeMiniHost('onMemoryWarning');
      api?.onMemoryWarning?.((res?: { level?: number }) => {
        const lv = res?.level ?? 10;
        trimCanvasPool(2);
        for (const cb of memListeners) {
          try { cb(lv); } catch { /* isolate handler */ }
        }
        triggerMiniGC();
      });
    } catch { /* browser */ }
  }
  return () => { memListeners.delete(fn); };
}

/** An offscreen 2D canvas for procedural textures: pooled across mini-game / browser so wx.createCanvas() never leaks IOSurfaces! */
export function makeCanvas(w: number, h: number): any {
  const W = Math.max(1, Math.ceil(w));
  const H = Math.max(1, Math.ceil(h));
  let c: any = FREE_CANVASES.pop();
  if (c) {
    c.__ubInPool = false;
    canvasPoolStats.reused++;
    canvasPoolStats.pooled = FREE_CANVASES.length;
    c.width = W;
    c.height = H;
    try {
      const g = c.getContext?.('2d');
      if (g) {
        g.setTransform?.(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.shadowBlur = 0;
        g.clearRect(0, 0, W, H);
      }
    } catch { /* fresh context */ }
    return c;
  }
  const mini = nativeMiniHost('createCanvas');
  if (mini && G.canvas) c = mini.createCanvas();   // the first mini-game canvas is the screen; later ones are offscreen
  else if (typeof document !== 'undefined' && document.createElement) c = document.createElement('canvas');
  else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(W, H);
  else throw new Error('no 2D canvas available');
  c.width = W; c.height = H;
  c.__ubOffscreen = true;
  canvasPoolStats.created++;
  return c;
}

/** 11-18 微信小游戏: an image from a URL / package path — wx.createImage (tt) in a mini-game, an <img> in a browser. (THREE.TextureLoader
 *  goes through document.createElementNS('img'), which in the WeChat devtools is the real, read-only document of the simulator page) */
export function loadImage(url: string, done: (img: any) => void, fail?: (e: unknown) => void) {
  const mini = nativeMiniHost('createImage');
  const im: any = mini ? mini.createImage() : new Image();
  im.onload = () => done(im); im.onerror = (e: unknown) => fail?.(e); im.src = url;
}

/** haptics switch (settings) */
export const VIBE = { on: true };
/** the game's say before the phone's: a pad in use rumbles instead (act/pad.ts padRumble; true = handled) */
export const RUMBLE: { fn: ((level: VibeLevel) => boolean) | null } = { fn: null };
/** what this device can do: 'api' = navigator.vibrate (Android browsers), 'ios' = no vibrate API but Safari 18's switch haptic,
 *  'none' = neither (the mini-game platforms have their own) */
export function vibeSupport(): 'api' | 'ios' | 'ios-old' | 'none' | 'mini' {
  // (11-18: a mini-game vibrates through wx / tt / tap.vibrateShort — the settings line said 「这个浏览器不支持」 there)
  if (nativeMiniHost('vibrateShort')) return 'mini';
  const nav: any = G.navigator; if (nav && typeof nav.vibrate === 'function') return 'api';
  const ua = String(nav?.userAgent ?? ''), ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints ?? 0) > 1);
  if (!ios || typeof document === 'undefined') return 'none';
  return iosMajor() >= 18 ? 'ios' : 'ios-old';
}
/** the iOS major version from Safari's user agent ("… iPhone OS 17_5 …" / "Version/18.1"), 0 when unknown */
export function iosMajor(): number {
  const ua = String((G.navigator as { userAgent?: string } | undefined)?.userAgent ?? ''), m = /OS (\d+)_/.exec(ua) ?? /Version\/(\d+)/.exec(ua);
  return m ? +m[1] : 0;
}
// iOS has no Vibration API (Safari, and Chrome / WeChat on iOS, which are Safari underneath). Since iOS 18, toggling an
// <input type="checkbox" switch> plays the system's light haptic tick — a hidden one is clicked through its label.
let iosLabel: HTMLLabelElement | null = null;
function iosTick() {
  if (!iosLabel) {
    const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); l.setAttribute('aria-hidden', 'true');
    Object.assign(l.style, { position: 'fixed', left: '-100px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
    l.append(i); document.body.append(l); iosLabel = l;
  }
  iosLabel.click();
}
let lastVibe = 0;
// Safari plays the switch haptic only inside a touch (a user gesture), and the game's blows land between touches: a haptic the frame
// asked for is tried at once and, if the next finger down / up comes within 0.15 s, played again there (act-18)
let iosWant = 0, iosWanted = 0;
function iosFlush() { if (iosWant && performance.now() - iosWanted < 150) { iosTick(); } iosWant = 0; }
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'pointerup', 'touchend'] as const) window.addEventListener(ev, iosFlush, { capture: true, passive: true });
export function initPlatform(): Platform {
  const p = createPlatform() as Platform;
  landscapeOnPortrait(p);
  const mini = p.name === 'wx' || p.name === 'tt' ? nativeMiniHost('vibrateShort') : null;
  p.vibrate = (level: VibeLevel) => {
    if (!VIBE.on) return;
    try {
      if (RUMBLE.fn?.(level)) return;
      if (mini && mini.vibrateShort) { mini.vibrateShort({ type: level }); return; }
      // a burst of hits would blur into one buzz: at least 40 ms apart
      const now = p.now(); if (now - lastVibe < 40) return; lastVibe = now;
      const nav: any = G.navigator;
      // act-15 用户「我浏览器玩没有震动诶」: 10 ms was too short to feel on many Android phones
      if (nav && typeof nav.vibrate === 'function') { nav.vibrate(level === 'heavy' ? 60 : level === 'medium' ? 30 : 15); return; }
      if (vibeSupport() === 'ios') { iosTick(); if (level === 'heavy') setTimeout(iosTick, 70); iosWant = 1; iosWanted = performance.now(); }
    } catch { /* haptics are best-effort */ }
  };
  return p;
}
