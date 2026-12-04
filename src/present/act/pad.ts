// 手柄（act-30 之后，用户：「帮我把手柄的按键映射和手柄支持做了吧」；设计见 docs/DESIGN.md「手柄、改键、暂停菜单」）：
//   键位表（键盘 + 手柄，能逐键改、撞键对调、记在本机）、正在用哪个手柄、手柄型号（Xbox / PlayStation / Switch）和按钮叫法、
//   像素画的按钮图形、手柄震动、菜单用的方向 / 确认 / 返回（按住方向会连跳）。
// 手柄按钮编号用浏览器的「标准排布」：0 下、1 右、2 左、3 上、4 LB、5 RB、6 LT、7 RT、8 Select、9 Start、10 / 11 摇杆按下、12～15 十字键、16 Home。
import * as THREE from 'three';
import type { BtnName } from './input';
import { clock } from '../engine/clock';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { language, t as localize } from './i18n';
import { makeCanvas } from '../../platform/index';
import { isSteamEdition } from '../../platform/edition';

export type PadFamily = 'xbox' | 'ps' | 'ns';
export type Device = 'key' | 'touch' | 'pad';
export type UiMode = 'auto' | 'desktop' | 'touch';
export type ActionName = BtnName | 'interact';
export type ControlPreset = 'kbm' | 'kbd';
export const ACTIONS: BtnName[] = ['attack', 'dash', 'jump', 'special', 'ult'];
export const ALL_ACTIONS: ActionName[] = ['attack', 'dash', 'jump', 'special', 'ult', 'interact'];
/** what each action is called on screen (the words under the buttons, act-28) */
export const ACTION_WORD: Record<ActionName, string> = { attack: '攻击', dash: '闪避', jump: '跳跃', special: '远程', ult: '不见刀', interact: '交互' };

// ---------------------------------------------------------------- the bindings
export interface Binds { key: Record<ActionName, string[]>; pad: Record<ActionName, number[]> }
/** Classic F2P / pure-keyboard defaults (preserved for web/mini-games and existing binding tests). */
export const DEFAULT_BINDS: Binds = {
  key: { attack: ['j'], dash: ['k', 'shift'], jump: [' '], special: ['l', 'e'], ult: ['i'], interact: ['f'] },
  // act-149 (用户：「手柄的默认按键调整下，X攻击，A闪避，B跳跃，Y远程。」): 2=X 攻击, 0=A 闪避(+RB备用), 1=B 跳跃, 3=Y 远程, 7=RT 不见刀, 4=LB 交互
  pad: { attack: [2], dash: [0, 5], jump: [1], special: [3], ult: [7], interact: [4] },
};
/** Steam PC & Console defaults: WASD + Mouse (LMB attack/charge, RMB dart/aim, Shift dash, Space jump, R ult, F interact) with J/K/L/I spares + Hades-style RB/R1 interact on gamepad! */
export const STEAM_DEFAULT_BINDS: Binds = {
  key: { attack: ['mouse0', 'j'], dash: ['shift', 'k'], jump: [' '], special: ['mouse2', 'l'], ult: ['r', 'i'], interact: ['f', 'e'] },
  pad: { attack: [2], dash: [0, 4], jump: [1], special: [3], ult: [7], interact: [5] },
};
const KBM_KEYS: Record<ActionName, string[]> = {
  attack: ['mouse0', 'j'], dash: ['shift', 'k'], jump: [' '], special: ['mouse2', 'l'], ult: ['r', 'i'], interact: ['f', 'e'],
};
const KBD_KEYS: Record<ActionName, string[]> = {
  attack: ['j'], dash: ['k', 'shift'], jump: [' '], special: ['l', 'e'], ult: ['i', 'r'], interact: ['f'],
};
export function defaultBinds(): Binds { return isSteamEdition() ? STEAM_DEFAULT_BINDS : DEFAULT_BINDS; }
const BIND_VER = 2;
const copy = (b: Binds): Binds => ({ key: { ...mapVals(b.key, v => v.slice()) }, pad: { ...mapVals(b.pad, v => v.slice()) } });
function mapVals<T, U>(o: Record<ActionName, T>, f: (v: T) => U): Record<ActionName, U> { const r = {} as Record<ActionName, U>; for (const k of ALL_ACTIONS) r[k] = f(o[k]); return r; }
export const BIND: Binds = copy(defaultBinds());
const STORE = 'ub.bind';
/** keys that walk, pause or belong to the debug tools — never bound to an action */
export const KEY_RESERVED = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'escape', '`', 'tab', 'u', 'p', '[', ']',
  'control', 'alt', 'meta', 'os', 'capslock', 'contextmenu', 'dead', 'unidentified', 'process', ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`)]);
/** Select / Start, the d-pad, Home */
export const PAD_RESERVED = new Set([8, 9, 12, 13, 14, 15, 16]);
export function loadBinds() {
  try {
    const s = globalThis.localStorage?.getItem(STORE);
    if (!s) {
      const d = copy(defaultBinds());
      for (const a of ALL_ACTIONS) { BIND.key[a] = d.key[a]; BIND.pad[a] = d.pad[a]; }
      return;
    }
    const o = JSON.parse(s) as Partial<Binds> & { v?: number };
    const def = defaultBinds();
    for (const a of ALL_ACTIONS) {
      const k = o.key?.[a], p = o.pad?.[a];
      if (Array.isArray(k) && k.length && k.every(x => typeof x === 'string' && !KEY_RESERVED.has(x))) BIND.key[a] = k.slice();
      if (Array.isArray(p) && p.length && p.every(x => Number.isInteger(x) && x >= 0 && x < 18 && !PAD_RESERVED.has(x))) BIND.pad[a] = p.slice();
    }
    // 11-18: a record from before 不见刀 had its own button keeps the default I / R2 for it — and a spare elsewhere on the same key (the
    // old dash's RT) gives it up; a main key there keeps it and 不见刀 does without that one
    for (const kind of ['key', 'pad'] as const) {
      const T = BIND[kind] as Record<ActionName, Array<string | number>>;
      if (!Array.isArray((o[kind] as Record<string, unknown> | undefined)?.ult)) {
        for (const a of ALL_ACTIONS) if (a !== 'ult') { T[a] = T[a].filter((c, i) => i === 0 || !T.ult.includes(c)); if (T.ult.includes(T[a][0])) T.ult = T.ult.filter(c => c !== T[a][0]); }
        if (!T.ult.length) T.ult = [kind === 'key' ? def.key.ult[0] : def.pad.ult[0]].filter(c => !ALL_ACTIONS.some(a => a !== 'ult' && T[a].includes(c)));
      }
      if (!Array.isArray((o[kind] as Record<string, unknown> | undefined)?.interact)) {
        const fb = (kind === 'key' ? def.key.interact : def.pad.interact) as Array<string | number>;
        T.interact = fb.filter(c => !ALL_ACTIONS.some(a => a !== 'interact' && T[a].includes(c)));
        if (!T.interact.length) T.interact = [fb[0]];
      }
    }
    // act-149: migrate untouched pre-v2 default pad layout (B dash / A jump) to the new default (A dash / B jump) while preserving custom rebinds
    if ((o.v ?? 1) < BIND_VER && BIND.pad.attack[0] === 2 && BIND.pad.dash[0] === 1 && BIND.pad.jump[0] === 0 && BIND.pad.special[0] === 3) {
      BIND.pad.dash = [0, ...BIND.pad.dash.slice(1).filter(c => c !== 0 && c !== 1)];
      BIND.pad.jump = [1, ...BIND.pad.jump.slice(1).filter(c => c !== 0 && c !== 1)];
    }
  } catch { /* storage blocked or a bad record: the defaults stand */ }
}
function saveBinds() { try { globalThis.localStorage?.setItem(STORE, JSON.stringify({ ...BIND, v: BIND_VER })); } catch { /* storage blocked */ } }
export function resetBinds() { const d = copy(defaultBinds()); for (const a of ALL_ACTIONS) { BIND.key[a] = d.key[a]; BIND.pad[a] = d.pad[a]; } saveBinds(); }
export function currentControlPreset(): ControlPreset { return BIND.key.attack[0] === 'mouse0' ? 'kbm' : 'kbd'; }
export function applyControlPreset(preset: ControlPreset) {
  const src = preset === 'kbm' ? KBM_KEYS : KBD_KEYS;
  for (const a of ALL_ACTIONS) BIND.key[a] = src[a].slice();
  saveBinds();
}
export function toggleControlPreset(): ControlPreset {
  const next: ControlPreset = currentControlPreset() === 'kbm' ? 'kbd' : 'kbm';
  applyControlPreset(next);
  return next;
}
export function controlPresetLabel(): string {
  return currentControlPreset() === 'kbm' ? '操控方案：键鼠（左/右键+Shift）' : '操控方案：纯键盘（WASD+JKL）';
}
/** put `code` on `act`: whoever had it as its main key takes act's old one (a swap), a spare just gives it up */
export function rebind(kind: 'key' | 'pad', act: ActionName, code: string | number): 'ok' | 'same' | 'reserved' {
  if (kind === 'key' ? KEY_RESERVED.has(code as string) : PAD_RESERVED.has(code as number)) return 'reserved';
  const T = BIND[kind] as Record<ActionName, Array<string | number>>, old = T[act][0];
  if (old === code) return 'same';
  for (const o of ALL_ACTIONS) {
    if (o === act) continue;
    const i = T[o].indexOf(code); if (i < 0) continue;
    if (i === 0) T[o] = [old, ...T[o].slice(1).filter(c => c !== old)];
    else T[o] = T[o].filter(c => c !== code);
  }
  T[act] = [code, ...T[act].slice(1).filter(c => c !== code && c !== old)];
  saveBinds(); return 'ok';
}
if (typeof window !== 'undefined') loadBinds();

// ---------------------------------------------------------------- the pad in use & device detection
const UI_MODE_STORE = 'ub.uiMode';
const UI_MODES: UiMode[] = ['auto', 'desktop', 'touch'];
const UI_MODE_NAME: Record<UiMode, string> = { auto: '自动', desktop: '键鼠手柄', touch: '触屏' };

function loadUiMode(): UiMode {
  try {
    const s = globalThis.localStorage?.getItem(UI_MODE_STORE);
    if (s === 'auto' || s === 'desktop' || s === 'touch') return s;
  } catch { /* storage blocked */ }
  return 'auto';
}
export function setUiMode(m: UiMode) {
  PAD.uiMode = m;
  try { globalThis.localStorage?.setItem(UI_MODE_STORE, m); } catch { /* storage blocked */ }
}
export function cycleUiMode(): UiMode {
  const next = UI_MODES[(UI_MODES.indexOf(PAD.uiMode) + 1) % UI_MODES.length];
  setUiMode(next);
  return next;
}
export function uiModeLabel(): string { return `操作界面：${UI_MODE_NAME[PAD.uiMode]}`; }

/** best non-gamepad input device for the current host (Steam PC/Steam Deck → always 'key', mini-game / phone / tablet → 'touch', PC → 'key') */
export function detectNonPadDevice(): 'key' | 'touch' {
  if (isSteamEdition()) return 'key';
  if (typeof GameGlobal !== 'undefined') return 'touch';
  const nav = globalThis.navigator as (Navigator & { maxTouchPoints?: number }) | undefined;
  const win = typeof window !== 'undefined' ? window : undefined;
  const ua = String(nav?.userAgent ?? '');
  if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua)) return 'touch';
  const coarse = !!win?.matchMedia?.('(pointer: coarse)')?.matches;
  const fine = !!win?.matchMedia?.('(pointer: fine)')?.matches;
  if (coarse && !fine) return 'touch';
  const touchPts = nav?.maxTouchPoints ?? 0;
  if (touchPts > 0 && !fine) return 'touch';
  return 'key';
}
/** initial device on boot: connected gamepad → 'pad', else mobile/mini-game → 'touch', else desktop/console → 'key' */
export function detectInitialDevice(): Device {
  if (activePad()) return 'pad';
  return detectNonPadDevice();
}
/** whether the HUD should render mobile touch controls (virtual joystick + thumb-arc buttons) or the compact console/PC dock */
export function isTouchLayout(dev: Device = PAD.device): boolean {
  if (PAD.uiMode === 'touch') return true;
  if (PAD.uiMode === 'desktop') return false;
  if (isSteamEdition()) return false;
  return dev === 'touch';
}
/** true when a platform pointer event came from an actual finger / stylus (not a desktop mouse click) */
export function isTouchPointer(ev: { raw?: unknown } | null | undefined): boolean {
  if (typeof GameGlobal !== 'undefined') return true;
  const raw = ev?.raw as { pointerType?: string; touches?: unknown; changedTouches?: unknown } | undefined;
  if (!raw) return false;
  if (typeof raw.pointerType === 'string') return raw.pointerType === 'touch' || raw.pointerType === 'pen';
  if ('touches' in raw || 'changedTouches' in raw) return true;
  return false;
}

export const PAD = {
  /** the gamepad index in use (the last one touched), -1 = none */
  idx: -1,
  family: 'xbox' as PadFamily,
  /** the last thing the player used (the button words, the hints and the rumble follow it) */
  device: 'key' as Device,
  /** layout mode: 'auto' switches live between mobile touch & console/PC HUD; 'desktop' or 'touch' locks it */
  uiMode: 'auto' as UiMode,
};
export function familyOf(id: string): PadFamily {
  const s = id.toLowerCase();
  if (/xbox|045e|xinput|steam deck|valve|28de/.test(s)) return 'xbox';   // ("Xbox Wireless Controller" & Steam Deck both use A/B/X/Y)
  if (/054c|playstation|dualsense|dualshock|wireless controller/.test(s)) return 'ps';
  if (/057e|nintendo|pro controller|joy-con|joycon/.test(s)) return 'ns';
  return 'xbox';
}
/** Analog-friendly button state (triggers LT/RT report analog value > 0.35 cleanly across Xbox / DualSense / Steam Deck). */
export function padBtnDown(p: Gamepad | null | undefined, i: number): boolean {
  const b = p?.buttons[i];
  return !!b && (!!b.pressed || (b.value ?? 0) > 0.35);
}
const pads = (): Gamepad[] => Array.from((globalThis.navigator as Navigator | undefined)?.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
/** any input on this pad this frame (a button down, a stick pushed past its dead zone) */
const busy = (p: Gamepad) => p.buttons.some((b, i) => padBtnDown(p, i) && !!b) || Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.35 || Math.hypot(p.axes[2] ?? 0, p.axes[3] ?? 0) > 0.35;
/** Auto-hide OS mouse cursor on desktop when controller is active, and restore it when mouse/keyboard is used. */
let cursorHidden = false;
export function syncPadCursor(dev: Device = PAD.device) {
  if (typeof document === 'undefined' || typeof GameGlobal !== 'undefined') return;
  const wantHide = dev === 'pad';
  if (wantHide === cursorHidden) return;
  cursorHidden = wantHide;
  try {
    if (document.body) document.body.style.cursor = wantHide ? 'none' : '';
    const canvas = document.querySelector('canvas');
    if (canvas) canvas.style.cursor = wantHide ? 'none' : '';
  } catch { /* headless */ }
}
let pickedAt = -1;
/** the pad in use: the one with input most recently; the first connected one until someone presses something */
export function activePad(): Gamepad | null {
  const all = pads(); if (!all.length) { PAD.idx = -1; return null; }
  if (pickedAt !== clock.frame) {
    pickedAt = clock.frame;
    const cur = all.find(p => p.index === PAD.idx);
    if (!cur || !busy(cur)) { const b = all.find(busy); if (b) PAD.idx = b.index; else if (!cur) PAD.idx = all[0].index; }
  }
  const p = all.find(q => q.index === PAD.idx) ?? null;
  if (p) PAD.family = familyOf(p.id);
  return p;
}
PAD.uiMode = loadUiMode();
PAD.device = detectInitialDevice();
if (typeof window !== 'undefined') {
  if (__DEBUG_UI__ && typeof location !== 'undefined') {
    const qDev = /[?&#]dev=(key|pad|touch)(?:[&#]|$)/.exec(location.href)?.[1] as Device | undefined;
    const qFam = /[?&#]fam=(xbox|ps|ns)(?:[&#]|$)/.exec(location.href)?.[1] as PadFamily | undefined;
    if (qFam) PAD.family = qFam;
    if (qDev) { PAD.uiMode = 'auto'; PAD.device = qDev; }
  }
  window.addEventListener?.('gamepadconnected', (e: GamepadEvent) => {
    const gp = e.gamepad;
    if (!gp) return;
    PAD.idx = gp.index;
    PAD.family = familyOf(gp.id);
    PAD.device = 'pad';
  });
  window.addEventListener?.('gamepaddisconnected', () => {
    const all = pads();
    if (!all.length) {
      PAD.idx = -1;
      if (PAD.device === 'pad') PAD.device = detectNonPadDevice();
    } else if (!all.some(p => p.index === PAD.idx)) {
      PAD.idx = all[0].index;
      PAD.family = familyOf(all[0].id);
    }
  });
}

// ---------------------------------------------------------------- names
const NAMES: Record<PadFamily, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'],
  ps: ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'],
  ns: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'],
};
export const padName = (i: number, f: PadFamily = PAD.family) => NAMES[f][i] ?? `#${i}`;
const KEY_NAMES: Record<string, string> = {
  ' ': '空格', shift: 'Shift', enter: '回车', backspace: '退格', delete: 'Del', insert: 'Ins', home: 'Home', end: 'End', pageup: 'PgUp', pagedown: 'PgDn',
  mouse0: '左键', mouse1: '中键', mouse2: '右键', mouse3: '侧键1', mouse4: '侧键2',
};
export const keyName = (k: string) => KEY_NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1));
/** the main key / button of an action, as text */
export const actKey = (a: ActionName) => keyName(BIND.key[a][0]);
export const actPad = (a: ActionName) => padName(BIND.pad[a][0]);
/** the start-screen / pause key for the device in use */
export const pauseName = () => PAD.family === 'ps' ? 'Options' : PAD.family === 'ns' ? '+' : 'Menu';

// ---------------------------------------------------------------- the button picture (pixel art, axis-aligned)
// a face button is a dark iron cap with clipped corners and a lit top row; the letter / symbol on it is the family's own
// (Xbox: coloured letters; PlayStation: the four coloured symbols; Switch: white letters). Shoulders and triggers are a wider cap.
const F5: Record<string, string[]> = {   // 5 × 5 letters for the face buttons
  A: ['.###.', '#...#', '#####', '#...#', '#...#'],
  B: ['####.', '#...#', '####.', '#...#', '####.'],
  X: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'],
};
const F3: Record<string, string[]> = {   // 3 × 5 for the shoulders / sticks
  L: ['#..', '#..', '#..', '#..', '###'], R: ['##.', '#.#', '##.', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'], S: ['.##', '#..', '.#.', '..#', '##.'], '1': ['.#.', '##.', '.#.', '.#.', '###'], '2': ['##.', '..#', '.#.', '#..', '###'], '3': ['##.', '..#', '.#.', '..#', '##.'],
  '+': ['...', '.#.', '###', '.#.', '...'], '-': ['...', '...', '###', '...', '...'],
};
const PS_SHAPE: Record<number, string[]> = {   // 5 × 5
  0: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  1: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  2: ['#####', '#...#', '#...#', '#...#', '#####'],
  3: ['..#..', '.#.#.', '.#.#.', '#...#', '#####'],
};
const XBOX_COL = ['#7ccc52', '#ec5a50', '#4c9cf0', '#f4c838'], PS_COL = ['#8cb2f4', '#f0707a', '#ec98d2', '#5cd4ac'];
/** the button pictures are GLYPH_H art pixels tall (face buttons square, shoulders / triggers wider) */
export const GLYPH_H = 9;
export interface GlyphArt { w: number; h: number; px: Array<[number, number, string]> }
/** the button as a little grid of coloured pixels (w × h art pixels) */
const MENU_ICON = ['#####', '.....', '#####', '.....', '#####']; // 5 × 5 three-line Menu / Options icon
export function glyphArt(i: number, f: PadFamily = PAD.family): GlyphArt {
  const face = i <= 3, menu = i === 9, w = face ? 9 : menu ? 11 : 13, h = GLYPH_H, px: Array<[number, number, string]> = [];
  const cap = '#221d24', rim = '#5a5058', lit = '#3c3440';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.min(x, w - 1 - x), cy = Math.min(y, h - 1 - y);
    if (cx + cy < 2) continue;                                   // clipped corners (a one-pixel bevel)
    const edge = cx === 0 || cy === 0 || cx + cy === 2;
    px.push([x, y, edge ? rim : y === 1 ? lit : cap]);
  }
  const put = (rows: string[], ox: number, oy: number, c: string) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') px.push([ox + x, oy + y, c]); }));
  if (face && f === 'ps') put(PS_SHAPE[i], 2, 2, PS_COL[i]);
  else if (face) put(F5[NAMES[f][i]] ?? F5.A, 2, 2, f === 'xbox' ? XBOX_COL[i] : '#f2ece0');
  else if (menu && f !== 'ns') put(MENU_ICON, 3, 2, '#f2ece0');
  else {
    const t = NAMES[f][i] === '−' ? '-' : NAMES[f][i];
    const chars = [...t].slice(0, 3).filter(c => F3[c]), tw = chars.length * 4 - 1;
    chars.forEach((c, k) => put(F3[c], Math.floor((w - tw) / 2) + k * 4, 2, '#f2ece0'));
  }
  return { w, h, px };
}
/** paint a button at (x, y) (top-left), s device px per art pixel */
export function paintGlyph(g: CanvasRenderingContext2D, i: number, x: number, y: number, s: number, f: PadFamily = PAD.family) {
  const a = glyphArt(i, f);
  for (const [px, py, c] of a.px) { g.fillStyle = c; g.fillRect(x + px * s, y + py * s, s, s); }
  return { w: a.w * s, h: a.h * s };
}
const texCache = new Map<string, THREE.CanvasTexture>();
/** a texture of the button (nearest-filtered pixels), cached per family / button */
export function glyphTex(i: number, f: PadFamily = PAD.family): THREE.CanvasTexture | null {
  const k = `${f}|${i}`; let t = texCache.get(k); if (t) return t;
  try {
    const a = glyphArt(i, f), c = makeCanvas(a.w, a.h) as HTMLCanvasElement;
    const g = c.getContext('2d')!; for (const [px, py, col] of a.px) { g.fillStyle = col; g.fillRect(px, py, 1, 1); }
    t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(k, t); return t;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- device-adaptive UI prompt helpers (act-201: zero PC keys on mobile!)
export function uiBackLabel(dev: Device = PAD.device): string {
  const back = localize('返回');
  if (dev === 'touch') return `◀ ${back}`;
  if (dev === 'pad') return `[${padName(1)}] ${back}`;
  return `[Esc] ${back}`;
}

export function uiPrimaryBtnLabel(verb: string, dev: Device = PAD.device): string {
  const v = localize(verb);
  if (dev === 'touch') return v;
  if (dev === 'pad') return `${padName(0)} · ${v}`;
  return `Enter · ${v}`;
}

export function uiSubBtnLabel(verb: string, dev: Device = PAD.device): string {
  const v = localize(verb);
  if (dev === 'touch') return v;
  if (dev === 'pad') return `${padName(2)} · ${v}`;
  return `F · ${v}`;
}

export function uiExpandLabel(verb: string, dev: Device = PAD.device): string {
  const v = localize(verb);
  if (dev === 'touch') return v;
  if (dev === 'pad') return `${padName(3)} · ${v}`;
  return `T · ${v}`;
}

export function uiInspectLabel(dev: Device = PAD.device): string {
  const w = localize('刀客');
  if (dev === 'touch') return w;
  if (dev === 'pad') return `${padName(8)} ${w}`;
  return `Tab ${w}`;
}

export type ConsoleFooterKind =
  | 'forgeWeapon'
  | 'forgeIron'
  | 'altar'
  | 'manual'
  | 'boon'
  | 'heroOverview'
  | 'heroMoves'
  | 'heroBoons'
  | 'lantern'
  | 'simpleLeave'
  | 'simplePick';

/**
 * Device-aware console footer legend:
 * - `'touch'`: returns `''` on screens with direct buttons/tabs (saving ~36px height on 390p phones & showing ZERO PC keys!),
 *   and concise touch-only hints on 2-tap progressive-disclosure pick screens (`manual` / `boon`).
 * - `'pad'`: pure controller button names for the active gamepad family (`A`, `B`, `X`, `LB / RB`, `View`).
 * - `'key'`: pure keyboard names (`Enter`, `F`, `Q / E`, `Tab`, `Esc`).
 */
export function uiConsoleFooter(kind: ConsoleFooterKind, dev: Device = PAD.device): string {
  if (dev === 'touch') {
    if (kind === 'manual') return localize('点选招式预览 · 再点研习');
    if (kind === 'boon') return localize('点选石牌展开 · 再点选定');
    return '';
  }
  const ok = dev === 'pad' ? padName(0) : 'Enter';
  const bk = dev === 'pad' ? padName(1) : 'Esc';
  const sub = dev === 'pad' ? padName(2) : 'F';
  const tabs = dev === 'pad' ? `${padName(4)} / ${padName(5)}` : 'Q / E';
  const insp = dev === 'pad' ? padName(8) : 'Tab';
  const dpad = dev === 'pad' ? localize('十字键') : localize('方向键');

  switch (kind) {
    case 'forgeWeapon':
      return `↑ ↓ ${localize('选择名刀')} | ${ok} ${localize('佩带')} | ${sub} ${localize('淬炼升阶')} | ${tabs} ${localize('切换铁炉')} | ${bk} ${localize('返回')}`;
    case 'forgeIron':
      return `↑ ↓ ${localize('选择项目')} | ${ok} ${localize('开炉锻造')} | ${tabs} ${localize('切换名刀')} | ${bk} ${localize('返回')}`;
    case 'altar':
      return `${dpad} ${localize('选择心法')} | ${ok} ${localize('入阵/卸下')} | ${sub} ${localize('精进升阶')} | ${bk} ${localize('返回')}`;
    case 'manual':
      return `↑ ↓ ${localize('切换招式')} | ${ok} ${localize('研习新招')} | ${insp} ${localize('刀客')}`;
    case 'boon':
      return `← → ${localize('选择')} | ${ok} ${localize('确认')} | ${insp} ${localize('刀客')}`;
    case 'heroOverview':
      return `↑ ↓ ${localize('选择一项')} | ${ok} ${localize('查看详情')} | ${tabs} ${localize('切换页签')} | ${bk} ${localize('返回')}`;
    case 'heroMoves':
      return `↑ ↓ ${localize('选择招式')} | ${tabs} ${localize('切换页签')} | ${bk} ${localize('返回')}`;
    case 'heroBoons':
      return `↑ ↓ ${localize('选择招式')} | ${tabs} ${localize('切换页签')} | ${bk} ${localize('返回')}`;
    case 'lantern':
      return `${tabs} ${localize('切页')} | ${ok} ${localize('确认')} | ${bk} ${localize('返回')}`;
    case 'simpleLeave':
      return `${dpad} ${localize('选择')} | ${ok} ${localize('确认')} | ${bk} ${localize('返回')}`;
    case 'simplePick':
      return `← → ${localize('选择')} | ${ok} ${localize('确认')}`;
  }
}

// ---------------------------------------------------------------- pixel-art keyboard keycap (matches glyphArt's dark-iron bevel)
export const KEYCAP_H = PIX_H + 7;
export function keyCapWidth(label: string): number {
  const txt = localize(label);
  return Math.max(KEYCAP_H, pixW(txt) + 10);
}
/** paint a dark-iron pixel keycap at (x, y) (top-left), s device px per font pixel */
export function paintKeyCap(g: CanvasRenderingContext2D, label: string, x: number, y: number, s: number, accent = false) {
  const txt = localize(label), w = keyCapWidth(txt), h = KEYCAP_H;
  const P = (px: number, py: number, pw: number, ph: number, col: string) => { g.fillStyle = col; g.fillRect(x + px * s, y + py * s, pw * s, ph * s); };
  const rim = accent ? '#d8b468' : '#7a7068';
  const rimBot = accent ? '#8c6b32' : '#433d46';
  const face = accent ? '#2c241c' : '#1d1a22';
  const topLip = accent ? '#4d3e2c' : '#3a3444';
  const txtCol = accent ? '#fff4cf' : '#f6eedc';
  // clipped 1px corners
  P(1, 0, w - 2, 1, rim);
  P(0, 1, w, h - 2, rim);
  P(1, h - 1, w - 2, 1, rimBot);
  // inner recessed key face + lit upper bevel + bottom key thickness
  P(1, 1, w - 2, h - 2, face);
  P(1, 1, w - 2, 1, topLip);
  P(1, h - 2, w - 2, 1, '#110f16');
  drawPix(g, txt, x + Math.floor((w - pixW(txt)) / 2) * s, y + 3 * s, { scale: s, color: txtCol, outline: null });
  return { w: w * s, h: h * s };
}
const keyCapCache = new Map<string, { tex: THREE.CanvasTexture; w: number; h: number }>();
/** a cached nearest-filtered texture for a keyboard keycap (art-pixel dims w × h) */
export function keyCapTex(label: string, accent = false): { tex: THREE.CanvasTexture; w: number; h: number } | null {
  const txt = localize(label), k = `${language}|${accent ? 1 : 0}|${txt}`;
  const hit = keyCapCache.get(k); if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const w = keyCapWidth(txt), h = KEYCAP_H;
  const c = makeCanvas(w, h) as HTMLCanvasElement;
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  paintKeyCap(g, txt, 0, 0, 1, accent);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  const out = { tex, w, h };
  keyCapCache.set(k, out);
  return out;
}

// ---------------------------------------------------------------- rumble
/** the platform's vibrate() asks here first: true = handled (the player is on a pad: the pad rumbles or, without a motor, nothing does) */
export function padRumble(level: 'light' | 'medium' | 'heavy'): boolean {
  if (PAD.device !== 'pad') return false;
  const act = (activePad() as unknown as { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } } | null)?.vibrationActuator;
  if (!act?.playEffect) return true;
  const [ms, strong, weak] = level === 'heavy' ? [190, 0.9, 0.8] : level === 'medium' ? [110, 0.45, 0.6] : [60, 0.1, 0.4];
  try { void act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); } catch { /* best-effort */ }
  return true;
}

// ---------------------------------------------------------------- menus: direction / confirm / back edges, held directions repeat
export interface Nav { up: boolean; down: boolean; left: boolean; right: boolean; ok: boolean; back: boolean; start: boolean; select: boolean; x: boolean; y: boolean; lb: boolean; rb: boolean; rs: boolean; any: boolean;
  /** the B button held (the cutscene skip) */ backHeld: boolean; }
const NONE: Nav = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false, select: false, x: false, y: false, lb: false, rb: false, rs: false, any: false, backHeld: false };
class PadNav {
  private prev: boolean[] = []; private dirPrev = { up: false, down: false, left: false, right: false }; private rep = 0; private at = -1; private last: Nav = NONE;
  /** this frame's edges (polled once a frame, whoever asks first) */
  poll(rdt: number): Nav {
    if (this.at === clock.frame) return this.last; this.at = clock.frame;
    const p = activePad(); if (!p) { this.prev = []; this.last = NONE; return NONE; }
    const b = p.buttons.map((_, i) => padBtnDown(p, i)), ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
    const edge = (i: number) => !!b[i] && !this.prev[i];
    const dir = { up: !!b[12] || ay < -0.55, down: !!b[13] || ay > 0.55, left: !!b[14] || ax < -0.55, right: !!b[15] || ax > 0.55 };
    const held = (Object.keys(dir) as Array<keyof typeof dir>).find(k => dir[k] && this.dirPrev[k]);
    this.rep -= rdt; let fire: keyof typeof dir | null = null;
    for (const k of Object.keys(dir) as Array<keyof typeof dir>) if (dir[k] && !this.dirPrev[k]) { fire = k; this.rep = 0.38; }
    if (!fire && held && this.rep <= 0) { fire = held; this.rep = 0.12; }
    const n: Nav = { up: fire === 'up', down: fire === 'down', left: fire === 'left', right: fire === 'right', ok: edge(0), back: edge(1), start: edge(9), select: edge(8), x: edge(2), y: edge(3), lb: edge(4), rb: edge(5), rs: edge(11),
      any: b.some((v, i) => v && !this.prev[i]), backHeld: !!b[1] };
    if (n.any || fire) { PAD.device = 'pad'; syncPadCursor('pad'); }
    this.prev = b; this.dirPrev = dir; this.last = n; return n;
  }
  /** forget the edges: what is held now counts as already held (a menu opening under a held button) */
  sync() {
    const p = activePad(), b = p ? p.buttons.map(x => !!x.pressed) : [], ax = p?.axes[0] ?? 0, ay = p?.axes[1] ?? 0;
    this.prev = b; this.dirPrev = { up: !!b[12] || ay < -0.55, down: !!b[13] || ay > 0.55, left: !!b[14] || ax < -0.55, right: !!b[15] || ax > 0.55 };
    this.rep = 0.38; this.at = clock.frame; this.last = NONE;
  }
  /** buttons newly pressed this frame (the rebind listens for any) */
  pressed(): number[] { const p = activePad(); if (!p) return []; return p.buttons.map((x, i) => (x.pressed && !this.prevSnap[i] ? i : -1)).filter(i => i >= 0); }
  private prevSnap: boolean[] = [];
  /** snapshot for pressed(): call after reading it */
  snap() { const p = activePad(); this.prevSnap = p ? p.buttons.map(x => !!x.pressed) : []; }
}
export const padNav = new PadNav();
