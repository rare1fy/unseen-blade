import type * as THREE from 'three';
import { HAS_DOM, recycleCanvas } from '../../platform/index';
import { wxMenuButtonRect, wxWindowSafeArea } from '../../platform/gameClub';

/**
 * Canonical viewport-proportional UI scale relative to the 1280×720 design reference.
 *
 * Uses `min(h / 720, w / 1280)` so narrow/split-screen windows never overflow horizontally,
 * 720p stays 1.0×, and high-res PC displays (1080p 1.5×, 2K 2.0×, 4K 2.8×) scale proportionally.
 */
export function uiScale(w: number, h: number, min = 0.72, max = 2.8): number {
  const raw = Math.min(h / 720, w / 1280);
  return Math.max(min, Math.min(max, raw));
}

/**
 * True height-fitting UI scale for full-screen console menus, cards, lists, and showcases:
 * matches 1.0× at 1280×720 and scales down proportionally to `0.50×` on 360~412px-tall mobile landscape
 * screens so boxes, headers, 3D showcases, and multi-row stat tables NEVER collide or overlap!
 */
export function uiFitScale(w: number, h: number, min = 0.50, max = 2.8): number {
  return uiScale(w, h, min, max);
}

/**
 * Mobile-legible UI typography scale (`act-208`):
 * - Matches `1.0×` at `1280×720` and scales linearly (`1.5×` at 1080p, `2.0×` at 2K) on PC/Steam so desktop layouts stay 100% untouched.
 * - On compact landscape phones (`844×390`..`932×430`, where linear `h / 720` drops to `0.54~0.60`), applies a gentle `raw^0.52` curve
 *   (`~0.73~0.77×`, +28%~34% over linear) so menu, card, inspector, and status text remain crisp on ~6.8 cm handheld screens.
 */
export function uiTextScale(w: number, h: number, min = 0.72, max = 2.8): number {
  const raw = Math.min(h / 720, w / 1280);
  const curved = raw < 1 ? Math.pow(Math.max(0.25, raw), 0.52) : raw;
  return Math.max(min, Math.min(max, curved));
}

/**
 * Memory-safe UI CanvasTexture DPR:
 * - Steam / PC Desktop (`min(w, h) >= 540` & real DOM): crisp `2×` (or `3×`) supersampling, capped to `<= 2560px` max side.
 * - Mobile / WeChat Mini-Game (`min(w, h) < 540` or `!HAS_DOM`): capped to `<= 2.0` AND `<= 1360px` max side so a phone
 *   never allocates 12 MB RGBA offscreen IOSurfaces that trigger iOS Jetsam / Android OOM!
 */
export function uiTexDpr(L: { w: number; h: number; dpr?: number }, wCss = 0, hCss = 0): number {
  const isMob = !HAS_DOM || Math.min(L.w, L.h) < 540;
  const raw = L.dpr || 1;
  let d = isMob ? Math.min(2, Math.max(1.5, raw)) : Math.max(2, Math.min(3, Math.round(raw)));
  const maxSide = Math.max(wCss, hCss);
  const capPx = isMob ? 1360 : 2560;
  if (maxSide > 0 && maxSide * d > capPx) {
    d = Math.max(1, capPx / maxSide);
  }
  return Math.round(d * 20) / 20;
}

/**
 * Dispose a Three.js Texture AND immediately shrink its backing 2D Canvas to `1×1` so Safari / Android /
 * WeChat `wx.createCanvas()` native IOSurface memory is freed synchronously instead of waiting for full GC!
 */
export function freeCanvasTex(tex: THREE.Texture | null | undefined, forcePersistent = false) {
  if (!tex) return;
  const img = (tex as { image?: any }).image;
  (tex as { image?: any }).image = null;
  tex.dispose();
  if (img) recycleCanvas(img, forcePersistent);
}

export interface UiSafe {
  /** Left safe X inset (iPhone Dynamic Island / punch-hole camera in landscape) */
  left: number;
  /** Right safe X inset */
  right: number;
  /** Top safe Y inset */
  top: number;
  /** Bottom safe Y inset (home indicator bar) */
  bottom: number;
  /** Right inset required in the top bar zone (`y <= capsuleBottom`) to clear WeChat's `··· | ⊙` capsule! */
  topRight: number;
  /** Bottom Y of the WeChat top-right capsule (`0` when no capsule exists) */
  capsuleBottom: number;
  /** Capsule bounding rect in CSS px when present (for layout / debug inspection) */
  capsule: { left: number; top: number; width: number; height: number } | null;
  /** Usable horizontal span `W - left - right` */
  safeW: number;
  /** Usable vertical span `H - top - bottom` */
  safeH: number;
  /** True on compact mobile landscape viewports (`H < 500`) */
  compact: boolean;
}

let domSafeProbe: HTMLDivElement | null = null;
let domSafeCache = { w: 0, h: 0, l: 0, r: 0, t: 0, b: 0 };

function readDomSafeArea(W: number, H: number): { l: number; r: number; t: number; b: number } {
  if (!HAS_DOM || typeof document === 'undefined' || !document.body) return { l: 0, r: 0, t: 0, b: 0 };
  if (domSafeCache.w === W && domSafeCache.h === H) return domSafeCache;
  try {
    if (!domSafeProbe) {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      document.body.appendChild(el);
      domSafeProbe = el;
    }
    const cs = window.getComputedStyle(domSafeProbe);
    const l = parseFloat(cs.paddingLeft) || 0;
    const r = parseFloat(cs.paddingRight) || 0;
    const t = parseFloat(cs.paddingTop) || 0;
    const b = parseFloat(cs.paddingBottom) || 0;
    domSafeCache = { w: W, h: H, l, r, t, b };
  } catch {
    domSafeCache = { w: W, h: H, l: 0, r: 0, t: 0, b: 0 };
  }
  return domSafeCache;
}

/**
 * Compute unified device safe-area insets + WeChat top-right capsule avoidance across Web, iOS/Android Notch, and WeChat Mini-Game.
 * Supports `?safe=1` (or `globalThis.__ubSafeTest`) in debug builds to verify notch + capsule avoidance in headless Chrome!
 */
export function uiSafeInsets(W: number, H: number): UiSafe {
  let left = 0, right = 0, top = 0, bottom = 0;
  let capsule: { left: number; top: number; width: number; height: number } | null = null;

  // 1. WeChat / Mini-Game native window safeArea + menu capsule
  const sa = wxWindowSafeArea(W, H);
  if (sa.width > 0 && sa.height > 0) {
    const sx = W / sa.width, sy = H / sa.height;
    left = Math.max(left, Math.round(sa.left * sx));
    right = Math.max(right, Math.round(Math.max(0, sa.width - sa.right) * sx));
    top = Math.max(top, Math.round(sa.top * sy));
    bottom = Math.max(bottom, Math.round(Math.max(0, sa.height - sa.bottom) * sy));
    const cap = wxMenuButtonRect();
    if (cap && cap.width > 0 && cap.height > 0) {
      capsule = {
        left: Math.round(cap.left * sx),
        top: Math.round(cap.top * sy),
        width: Math.round(cap.width * sx),
        height: Math.round(cap.height * sy),
      };
    }
  }

  // 2. Mobile browser CSS `env(safe-area-inset-*)` (when rotated to landscape, portrait top notch may map to left or top)
  if (HAS_DOM) {
    const d = readDomSafeArea(W, H);
    if (window.innerHeight > window.innerWidth) {
      // Portrait phone rotated 90° clockwise by rotate.ts: physical top -> landscape right/left, physical bottom -> opposite
      const side = Math.max(d.t, d.b, d.l, d.r);
      left = Math.max(left, Math.round(side));
      right = Math.max(right, Math.round(Math.min(side, 24)));
    } else {
      left = Math.max(left, Math.round(d.l));
      right = Math.max(right, Math.round(d.r));
      top = Math.max(top, Math.round(d.t));
      bottom = Math.max(bottom, Math.round(d.b));
    }
  }

  // 3. Optional debug override (`?safe=1` simulates an iPhone Dynamic Island `48px` left notch + WeChat `87×32` top-right capsule!)
  const gDbg = (globalThis as { __ubSafeTest?: Partial<{ left: number; right: number; top: number; bottom: number; capsule: boolean }> }).__ubSafeTest;
  const urlSafe = typeof __DEBUG_UI__ !== 'undefined' && __DEBUG_UI__ && HAS_DOM && typeof location !== 'undefined' && /[?&#]safe=1(?:[&#]|$)/.test(location.href);
  if (gDbg || urlSafe) {
    left = Math.max(left, gDbg?.left ?? 48);
    right = Math.max(right, gDbg?.right ?? 20);
    top = Math.max(top, gDbg?.top ?? 0);
    bottom = Math.max(bottom, gDbg?.bottom ?? 12);
    if (gDbg?.capsule !== false && !capsule) {
      capsule = { left: Math.max(0, W - 99), top: 8, width: 87, height: 32 };
    }
  }

  // Clamp insets to sane bounds so broken host metrics can never collapse the screen
  left = Math.min(Math.round(W * 0.14), Math.max(0, left));
  right = Math.min(Math.round(W * 0.14), Math.max(0, right));
  top = Math.min(Math.round(H * 0.12), Math.max(0, top));
  bottom = Math.min(Math.round(H * 0.12), Math.max(0, bottom));

  let topRight = right;
  let capsuleBottom = 0;
  if (capsule && capsule.left > W * 0.5 && capsule.top < H * 0.25) {
    topRight = Math.max(right, W - capsule.left + 10);
    capsuleBottom = capsule.top + capsule.height + 6;
  }

  return {
    left,
    right,
    top,
    bottom,
    topRight,
    capsuleBottom,
    capsule,
    safeW: Math.max(240, W - left - right),
    safeH: Math.max(180, H - top - bottom),
    compact: H < 500,
  };
}
