// QTE 两种：拼刀（角力推条 + 敌方发力波）、连环接刀（双刃对撞变速节奏接招）。
// 氛围与代入感优先：保留 0.42s 预兆前摇、宽容判定窗与撞心微慢放；砍箭 QTE 与绝·一刀弹窗 QTE 已移除，回归流畅直操。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { FX, anim, slowmo, hitstop, shake } from '../engine/clock';
import { Action, rot } from '../actors/rig';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { fxSparks } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { dustBlocks } from '../kyoto/ninja_fx';
import { drawPixBold, popPix } from '../v2/pix';
import { GRADE } from '../look/post';
import { slashArc } from './slashArc';
import { voxDustPlume } from './pixGroundFx';
import { actKey, actPad, isTouchLayout } from './pad';
import { msg, t as localize } from './i18n';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { uiSafeInsets } from './uiScale';
import { southFloorEdge } from './camBounds';
import { PLAY } from '../scenes/props';
import { OUT, type FloorGrid } from '../asm/roomShape';
import { isBoss, dropTeles, setFoeState, markCalm, hiddenFoe, type Foe } from './enemy';
import { movesOf } from './animCatalog';
import { TUNE } from './tune';
import { profileStorage } from '../../platform/crazygames';
import { makeCanvas } from '../../platform/index';
import type { Solid } from './solids';
import type { Hero } from './hero';
import type { Input, Btn } from './input';
import type { ActHud } from './hud';

export type QteKind = 'clash' | 'chain';
const CLASH_HOLD_KEY = 'ub.clashHold';
let clashHoldCached: boolean | null = null;
/** B6 无障碍选项：开启后拼刀 QTE 按住攻击/跳键即可按稳定角力节奏推条，免连点伤手 */
export function getClashHold(): boolean {
  if (clashHoldCached === null) {
    try { clashHoldCached = profileStorage.getItem(CLASH_HOLD_KEY) === '1'; } catch { clashHoldCached = false; }
  }
  return clashHoldCached;
}
export function setClashHold(on: boolean): boolean {
  clashHoldCached = !!on;
  try { profileStorage.setItem(CLASH_HOLD_KEY, clashHoldCached ? '1' : '0'); } catch { /* private mode */ }
  return clashHoldCached;
}
/** what the duel needs from the show (show.ts builds it; its fields are private, the closures reach them) */
export interface DuelHost {
  L: UiLayer; hud: () => ActHud; inp: Input;
  hero(): Hero | undefined; foes(): Foe[]; grid(): FloorGrid | null;
  /** a fight is on and nothing else owns the moment (not the prologue, not the cards…); forced = __dh.qte (the yard too) */
  canRun(forced?: boolean): boolean;
  /** whether 操作提示 is enabled (controls first-time QTE teaching slow-motion) */
  tutEnabled?(): boolean;
  /** a line in the game's log (the bot's result.json) */
  log(s: string): void;
  /** the floor's obstacles (cover, props, posts): the camera picks the side with nothing tall between it and the two */
  solids(): Solid[];
  /** the lowest the banner at the top reaches right now (px; 0 = none up): the UI keeps under it */
  bannerY(): number;
  clamp(p: THREE.Vector3, r: number): void;
  hitFoe(f: Foe, dmg: number, from: THREE.Vector3, o: { knock: number; heavy: boolean; kind: string; stagger?: number }): void;
  /** the heavy cut's hit-stop, push and sound (show.ts feel('rel')) */
  feel(dir: THREE.Vector3): void;
  hurtHero(dmg: number, from: THREE.Vector3, f?: Foe): void;
  addIntent(): void;
  camKick(dir: THREE.Vector3, m: number): void; camPunch(m: number): void;
  splitScreen?(k: number): void;
  vibrate(level: 'light' | 'medium' | 'heavy'): void;
}

// ---------------------------------------------------------------- which blows & rhythm patterns
const CLASH_ATK = new Set(['cut', 'slam', 'sweep', 'lunge', 'thrust', 'sweepH', 'bash', 'cutS', 'chop', 'stab', 'whirl', 'slamC', 'snip', 'reap']);
type Move = [name: string, at: number, data?: Record<string, unknown>];
// B6: 三类 QTE 按场景分流 —— 连环接刀专留给快刀/终局首领（封寒 / 崔玄 / 谢渊）二阶段招牌杀招，普/精英近战主拼刀，箭阵主听弦断箭
const CHAIN_BOSS: Record<string, { atk: string; p2?: boolean; combo?: number; moves: Move[] }> = {
  xp_boss: { atk: 'snip', p2: true, moves: [['snip', 0.6], ['snip', 0.6], ['snip', 0.6]] },
  cx_boss: { atk: 'cut', combo: 2, moves: [['attack', 0.5, { atk: 'cut', dist: 0.4 }], ['attack', 0.5, { atk: 'cut', dist: 0.4 }], ['attack', 0.5, { atk: 'cut', dist: 0.4 }]] },
  nr4_boss: { atk: 'cut', p2: true, moves: [['attack', 0.52, { atk: 'cut', dist: 0.4 }], ['attack', 0.48, { atk: 'cut', dist: 0.4 }], ['attack', 0.56, { atk: 'cut', dist: 0.4 }]] },
};
const RANGED_ATK = /^(shoot|lob|pull|burst|cast|fan|sow|blow|thunder|axeThrow|iron|ride|ram)$/;
const NOT_MELEE = /^(cast|lob|hjLob|aimXbow|paw|charge|blow|sow|needleFan|hjThunder|appear|drink|rip|kick|axeThrow|ram|ramRun)$/;
function meleeMoves(f: Foe): Move[] {
  const id = (f.a as unknown as { def?: { id: string } }).def?.id ?? f.kind;
  const list = movesOf(id).filter(m => !NOT_MELEE.test(m.name) && !(m.atk && RANGED_ATK.test(m.atk)));
  return list.length ? list.map(m => [m.name, m.at, m.atk ? { atk: m.atk, dist: 0.4 } : { dist: 0.4 }] as Move) : [['attack', 0.5, { atk: 'cut', dist: 0.4 }]];
}

type TempoCurve = 'lin' | 'rush' | 'delay';
interface PatternStep { gap: number; curve: TempoCurve; heavy?: boolean }
/** Varied cinematic rhythm patterns for Chain Parry (readable cadence with dramatic pause beats — atmosphere first, never frantic!) */
const CHAIN_PATTERNS_3: PatternStep[][] = [
  [{ gap: 0.90, curve: 'lin' }, { gap: 0.72, curve: 'rush' }, { gap: 1.08, curve: 'delay', heavy: true }],
  [{ gap: 1.02, curve: 'delay', heavy: true }, { gap: 0.72, curve: 'rush' }, { gap: 0.70, curve: 'rush' }],
  [{ gap: 0.80, curve: 'rush' }, { gap: 1.04, curve: 'delay', heavy: true }, { gap: 0.74, curve: 'rush' }],
];
const CHAIN_PATTERNS_4: PatternStep[][] = [
  [{ gap: 0.84, curve: 'lin' }, { gap: 0.70, curve: 'rush' }, { gap: 1.08, curve: 'delay', heavy: true }, { gap: 0.74, curve: 'rush' }],
  [{ gap: 1.00, curve: 'delay', heavy: true }, { gap: 0.72, curve: 'rush' }, { gap: 0.70, curve: 'rush' }, { gap: 1.04, curve: 'delay', heavy: true }],
];

/** Map linear beat progress `k` (0..1) through the beat's tempo curve so delay-beats have dramatic poise without jarring whip-snaps */
function tempoProgress(k: number, curve: TempoCurve): number {
  const u = Math.max(0, Math.min(1, k));
  if (curve === 'rush') return Math.pow(u, 0.90);
  if (curve === 'delay') {
    // Smooth windup to 0.48, dramatic hesitation poise around 0.48..0.58, then readable swing over the remaining 40%
    if (u < 0.34) return (u / 0.34) * 0.48;
    if (u < 0.60) return 0.48 + ((u - 0.34) / 0.26) * 0.10;
    const w = (u - 0.60) / 0.40;
    return 0.58 + 0.42 * (w * (0.35 + 0.65 * w));
  }
  return u;
}

const TELE_DUR_MELEE = 0.42;
const CLASH_WIN_LINE = 0.08;
const HOLD_K = 0.52;

const easeIn = (k: number) => { const c = 0.9, u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

// ---------------------------------------------------------------- pure pixel-art ortho QTE HUD (L.text.scene, NearestFilter, zero UiPass blur)
interface PixPlane {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  w: number;
  h: number;
}

/** Draw a crisp integer-pixel sculpted gem diamond (jade / ruby / obsidian-gold tally notch). */
function drawPixDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, rim: string, hi?: string, dark?: string) {
  cx = Math.round(cx); cy = Math.round(cy); r = Math.max(2, Math.round(r));
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    const span = (r + 1) - Math.abs(dy);
    g.fillStyle = '#0c070a';
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -r; dy <= r; dy++) {
    const span = r - Math.abs(dy);
    g.fillStyle = rim;
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -(r - 1); dy <= r - 1; dy++) {
    const span = (r - 1) - Math.abs(dy);
    g.fillStyle = hi && dy <= -Math.floor(r * 0.22) ? hi : (dark && dy >= Math.floor(r * 0.35) ? dark : fill);
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  if (r >= 6 && hi) {
    // Crisp top-left pixel specular facet
    g.fillStyle = '#fffaf0';
    g.fillRect(cx - 2, cy - Math.floor(r * 0.45), 2, 2);
  }
}

/** Deterministic integer hash for crisp dry-brush ink bristle edges (zero flickering noise). */
function brushHash(x: number, seed: number): number {
  let n = (x * 374761393 + seed * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Draw a ragged Chinese dry-brush obsidian ink slash stroke along a diagonal slant (pure crisp fillRect columns). */
function drawInkBrushSlash(
  g: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  yCenter: number,
  halfH: number,
  slope: number,
  seed = 7,
) {
  const mid = (x0 + x1) * 0.5;
  const span = Math.max(1, x1 - x0);
  for (let x = Math.round(x0); x <= Math.round(x1); x++) {
    const u = (x - x0) / span; // 0..1
    const env = u < 0.14 ? u / 0.14 : u > 0.86 ? (1 - u) / 0.14 : 1;
    const h1 = brushHash(x, seed);
    const h2 = brushHash(x, seed + 19);
    // Dry-brush bristle splits at tapered ends
    if (env < 0.72 && h1 > env * 1.18) continue;
    const cy = Math.round(yCenter + (x - mid) * slope);
    const hh = Math.max(1, Math.round(halfH * (0.35 + 0.65 * env) + (h2 - 0.5) * 3.0));
    g.fillStyle = '#0c080c';
    g.fillRect(x, cy - hh, 1, hh * 2 + 1);
    // Occasional dry-brush stray bristle dots above/below stroke
    if (h1 > 0.86 && env > 0.25) {
      g.fillStyle = '#181218';
      g.fillRect(x, cy - hh - 2, 1, 1);
    }
    if (h2 > 0.88 && env > 0.25) {
      g.fillStyle = '#181218';
      g.fillRect(x, cy + hh + 2, 1, 1);
    }
  }
}

/** Draw a carved Han vermilion-and-gold square seal stamp (e.g. 拼 / 接 / 箭). */
function drawSquareSeal(g: CanvasRenderingContext2D, cx: number, cy: number, half: number, ch: string, hot: boolean, crimson = false) {
  cx = Math.round(cx); cy = Math.round(cy); half = Math.round(half);
  const sz = half * 2 + 1;
  g.fillStyle = '#090406';
  g.fillRect(cx - half - 2, cy - half - 2, sz + 4, sz + 4);
  g.fillStyle = hot ? '#fff6c8' : crimson ? '#ff7c58' : '#e4b24c';
  g.fillRect(cx - half - 1, cy - half - 1, sz + 2, sz + 2);
  g.fillStyle = hot ? '#e63624' : crimson ? '#d4221a' : '#b81e18';
  g.fillRect(cx - half + 1, cy - half + 1, sz - 2, sz - 2);
  // Subtle inner carved seal line
  g.fillStyle = hot ? '#ffe484' : '#d89a42';
  g.fillRect(cx - half + 2, cy - half + 2, sz - 4, 1);
  g.fillRect(cx - half + 2, cy + half - 2, sz - 4, 1);
  g.fillRect(cx - half + 2, cy - half + 2, 1, sz - 4);
  g.fillRect(cx + half - 2, cy - half + 2, 1, sz - 4);
  drawPixBold(g, ch, cx, cy + 5, 1, {
    topCol: hot ? '#ffffff' : '#fff5d8',
    botCol: hot ? '#ffe684' : '#f2c462',
    outline: '#160606',
    shadowDepth: 1,
    eightWay: true,
  });
}

/** Draw a crisp angled pixel-art Han blade rushing diagonally toward the center collision seal. */
function drawPixDiagSword(
  g: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  len: number,
  fromLeft: boolean,
  glow: boolean,
  holdAmber = false,
) {
  // Left hero sword points down-right (+1, +0.62); right foe sword points down-left (-1, +0.62)
  const dx = fromLeft ? -1 : 1;
  const dy = -0.62;
  const edgeCol = glow ? '#ffffff' : holdAmber ? '#ffe694' : fromLeft ? '#f4f8ff' : '#ff9c88';
  const bodyCol = holdAmber ? '#e89634' : fromLeft ? '#9cb2cc' : '#d82820';
  const shadeCol = holdAmber ? '#7c3614' : fromLeft ? '#4e5e76' : '#781412';
  const guardCol = fromLeft ? '#e8ba4c' : '#a6261e';
  const bladeEnd = Math.round(len * 0.78);
  // 1. Stepped pixel ink silhouette
  g.fillStyle = '#0c070a';
  for (let i = 0; i <= len; i++) {
    const px = Math.round(tipX + dx * i);
    const py = Math.round(tipY + dy * i);
    const thick = i < 4 ? 2 : i === bladeEnd ? 5 : i > bladeEnd ? 3 : 3;
    g.fillRect(px - 1, py - thick, 3, thick * 2 + 1);
  }
  // 2. Blade body & sharp glowing cutting edge
  for (let i = 0; i < bladeEnd; i++) {
    const px = Math.round(tipX + dx * i);
    const py = Math.round(tipY + dy * i);
    g.fillStyle = edgeCol; g.fillRect(px, py - 2, 2, 2);
    g.fillStyle = bodyCol; g.fillRect(px, py, 2, 1);
    if (i > 3) { g.fillStyle = shadeCol; g.fillRect(px, py + 1, 2, 1); }
  }
  // 3. Crossguard + wrapped hilt + ring pommel
  const gx = Math.round(tipX + dx * bladeEnd);
  const gy = Math.round(tipY + dy * bladeEnd);
  g.fillStyle = guardCol;
  g.fillRect(gx - 2, gy - 4, 4, 9);
  g.fillStyle = fromLeft ? '#fff2b0' : '#ff8068';
  g.fillRect(gx - 2, gy - 4, 4, 2);
  for (let i = bladeEnd + 2; i < len - 3; i++) {
    const px = Math.round(tipX + dx * i), py = Math.round(tipY + dy * i);
    g.fillStyle = fromLeft ? '#9c241e' : '#3a2224';
    g.fillRect(px - 1, py - 1, 3, 3);
  }
  const rx = Math.round(tipX + dx * (len - 1)), ry = Math.round(tipY + dy * (len - 1));
  g.fillStyle = fromLeft ? '#e2ae42' : '#64545c';
  g.fillRect(rx - 2, ry - 2, 5, 5);
  g.fillStyle = '#120a0e';
  g.fillRect(rx - 1, ry - 1, 3, 3);
}

class DuelUi {
  private clashP: PixPlane | null = null;
  private tapP: PixPlane | null = null;
  private chainP: PixPlane | null = null;
  private teleP: PixPlane | null = null;
  private barTop: THREE.Mesh | null = null;
  private barBot: THREE.Mesh | null = null;
  private barK = 0;
  private t = 0;
  private tapFlash = 0;
  private paintT = 0;

  constructor(private L: UiLayer) {}

  private ensurePlane(cur: PixPlane | null, w: number, h: number): PixPlane {
    if (cur && cur.w === w && cur.h === h) return cur;
    if (cur) {
      cur.mesh.parent?.remove(cur.mesh);
      cur.mesh.geometry.dispose();
      cur.tex.dispose();
      cur.mat.dispose();
    }
    const canvas = makeCanvas(w, h) as HTMLCanvasElement;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.imageSmoothingEnabled = false;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = 55;
    mesh.visible = false;
    this.L.text.scene.add(mesh);
    return { canvas, ctx, tex, mesh, mat, w, h };
  }

  private placePlane(p: PixPlane, cx: number, cy: number, cssW: number, cssH: number) {
    const dpr = this.L.dpr || 1;
    p.mesh.scale.set(cssW, cssH, 1);
    p.mesh.position.set(Math.round(cx * dpr) / dpr, -Math.round(cy * dpr) / dpr, 0);
    p.mesh.visible = true;
  }

  /** Subtle cinema letterbox bars framing active QTE moments (smoothly slides in/out). */
  targetBarH() { return Math.max(12, Math.round(this.L.h * 0.042)); }
  cinemaBarH() {
    if (this.barK <= 0.005) return 0;
    const e = this.barK * this.barK * (3 - 2 * this.barK);
    return Math.max(12, Math.round(this.L.h * 0.042 * e));
  }
  setCinemaBars(on: boolean, dt: number) {
    this.barK = Math.max(0, Math.min(1, this.barK + (on ? 1 : -1) * dt * 4.8));
    if (this.barK <= 0.005) {
      if (this.barTop) this.barTop.visible = false;
      if (this.barBot) this.barBot.visible = false;
      return;
    }
    if (!this.barTop) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x070508, transparent: true, opacity: 0.90, depthTest: false, depthWrite: false, toneMapped: false });
      this.barTop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      this.barBot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      this.barTop.renderOrder = 50;
      this.barBot.renderOrder = 50;
      this.L.text.scene.add(this.barTop, this.barBot);
    }
    const bh = this.cinemaBarH();
    const cx = this.L.w * 0.5;
    this.barTop.scale.set(this.L.w + 4, bh, 1);
    this.barTop.position.set(cx, -bh * 0.5, 0);
    this.barTop.visible = true;
    this.barBot!.scale.set(this.L.w + 4, bh, 1);
    this.barBot!.position.set(cx, -(this.L.h - bh * 0.5), 0);
    this.barBot!.visible = true;
  }

  press() { this.tapFlash = 1; }

  /** Ink-Seal & Dry-Brush Slash Telegraph banner (zero cheap rectangle box!). */
  showTelegraph(cx: number, cy: number, scale: number, k: number, title: string, sub: string, accent: string, sealCh: string, dt: number) {
    this.t += dt;
    this.paintT += dt;
    this.setCinemaBars(true, dt);
    const W = 376, H = 86;
    const p = this.teleP = this.ensurePlane(this.teleP, W, H);
    if (this.paintT >= 0.025 || !p.mesh.visible) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);
      const enter = Math.min(1, k * 3.0);
      const slide = Math.round((1 - enter) * 18);
      const x0 = Math.round(12 + (1 - enter) * 36);
      const x1 = Math.round(W - 12 - (1 - enter) * 36);
      // Ragged diagonal dry-brush black ink slash across frame
      drawInkBrushSlash(g, x0, x1, 42, 26, -0.028, 11);
      // Razor accent ink-edge gleam cleanly ABOVE title & glowing progress bar BELOW sub
      const progW = Math.round((x1 - x0 - 48) * Math.min(1, k));
      g.fillStyle = accent;
      g.fillRect(x0 + 24, 15, Math.max(0, x1 - x0 - 48), 1);
      g.fillStyle = '#fff4c8';
      g.fillRect(x0 + 24, 65, Math.max(0, progW), 2);
      // Carved vermilion seal stamp on the left flank, well clear of the centered title/sub
      const sealCx = x0 + 26;
      if (enter > 0.35) {
        drawSquareSeal(g, sealCx, 42, 13, sealCh, k > 0.78, true);
      }
      const textCx = Math.round(((sealCx + 20) + (x1 - 14)) * 0.5);
      drawPixBold(g, title, textCx - slide, 38, 1, { topCol: '#fffaf0', botCol: accent, outline: '#12080a', shadowCol: '#080406', shadowDepth: 2, eightWay: true, slant: 0.22 });
      if (sub) {
        drawPixBold(g, sub, textCx, 57, 1, { topCol: '#efe5ce', botCol: '#bfb096', outline: '#0e080c', shadowDepth: 1 });
      }
      p.tex.needsUpdate = true;
    }
    this.placePlane(p, cx, cy, Math.round(W * scale), Math.round(H * scale));
    if (this.clashP) this.clashP.mesh.visible = false;
    if (this.chainP) this.chainP.mesh.visible = false;
    if (this.tapP) this.tapP.mesh.visible = false;
  }

  /** Option A Ink-Seal Clash Tug-of-War: slanted dry-brush ink slash + blazing vermilion 「拼」 seal + vertical golden blade threshold pin! */
  showClash(
    cx: number,
    cy: number,
    scale: number,
    m: number,
    herLeft: boolean,
    tension: number,
    surging: boolean,
    dt: number,
    title: string,
    showTouchRipple: boolean,
  ) {
    this.t += dt;
    this.tapFlash = Math.max(0, this.tapFlash - dt * 6.5);
    this.paintT += dt;
    this.setCinemaBars(true, dt);
    if (this.teleP) this.teleP.mesh.visible = false;
    const W = 320, H = 96;
    const p = this.clashP = this.ensurePlane(this.clashP, W, H);
    const shouldPaint = this.paintT >= 0.025 || this.tapFlash > 0.85 || surging || !p.mesh.visible;
    if (shouldPaint) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);

      // 1. Slanted calligraphic title riding along the top-left of the ink slash
      const topC = surging ? '#fff0d8' : this.tapFlash > 0.35 ? '#ffffff' : '#fff8d4';
      const botC = surging ? '#ff5840' : this.tapFlash > 0.35 ? '#ffe078' : '#e8b64c';
      const titleJx = surging ? Math.round(Math.sin(this.t * 68) * 2) : 0;
      drawPixBold(g, title, W / 2 - 24 + titleJx, 22, 1, { topCol: topC, botCol: botC, outline: '#10070a', shadowCol: '#070305', shadowDepth: 2, eightWay: true, slant: 0.24 });

      // 2. Slanted ~7° ragged dry-brush obsidian ink slash backdrop (replaces bulky flat rectangle!)
      const bx0 = 36, bx1 = W - 36, bw = bx1 - bx0;
      const midX = W * 0.5, baseY = 58, slope = -0.095;
      const joltY = this.tapFlash > 0.4 ? -1 : 0;
      const yAt = (x: number) => Math.round(baseY + (x - midX) * slope) + joltY;
      drawInkBrushSlash(g, 10, W - 10, baseY + joltY, 15, slope, 23);

      // 3. Dual slanted ink-stream fills (steel-ivory-gold vs cinnabar blood-ink) colliding at mx
      const side = herLeft ? 1 : -1;
      const frac = Math.max(0.08, Math.min(0.92, 0.5 + m * 0.42 * side));
      const tremor = Math.round(Math.sin(this.t * 58) * (1 + tension * 1.5 + (surging ? 1.8 : 0)));
      const mx = Math.max(bx0 + 16, Math.min(bx1 - 16, Math.round(bx0 + bw * frac) + tremor));

      for (let x = bx0; x <= bx1; x++) {
        const isHeroSide = herLeft ? x < mx : x >= mx;
        const distEdge = isHeroSide ? (herLeft ? x - bx0 : bx1 - x) : (herLeft ? bx1 - x : x - bx0);
        // Taper dry-brush bristles at outer ends of the energy fills
        if (distEdge < 20 && brushHash(x, 41) > distEdge / 20) continue;
        const cy0 = yAt(x);
        const hi = isHeroSide ? (this.tapFlash > 0.35 ? '#ffffff' : '#fff8dc') : (surging ? '#ffd4c0' : '#f2785c');
        const mid = isHeroSide ? '#ebd07c' : (surging ? '#ec3220' : '#c8261c');
        const lo = isHeroSide ? '#9c7834' : '#6e1010';
        g.fillStyle = hi; g.fillRect(x, cy0 - 5, 1, 3);
        g.fillStyle = mid; g.fillRect(x, cy0 - 2, 1, 5);
        g.fillStyle = lo; g.fillRect(x, cy0 + 3, 1, 3);
      }

      // 4. Vertical gilded Han blade-pin marking the victory threshold (`m = +0.28`)!
      const winFrac = 0.5 + CLASH_WIN_LINE * 0.42 * side;
      const wx = Math.round(bx0 + bw * winFrac);
      const wy = yAt(wx);
      const passedWin = m >= CLASH_WIN_LINE;
      g.fillStyle = '#0a0508';
      g.fillRect(wx - 2, wy - 20, 5, 40);
      g.fillRect(wx - 4, wy - 22, 9, 4);
      g.fillStyle = passedWin ? '#ffffff' : '#f0c458';
      g.fillRect(wx - 1, wy - 19, 3, 38);
      g.fillRect(wx - 3, wy - 21, 7, 2);
      g.fillStyle = passedWin ? '#fff8cc' : '#a87826';
      g.fillRect(wx, wy - 17, 1, 34);

      // 5. Blazing carved vermilion pixel seal stamp 「拼」 at the exact collision point + crisp pixel sparks!
      const my = yAt(mx);
      const spPhase = Math.floor(this.t * 24);
      const sparkPts: Array<[number, number, string]> = [
        [-18 - (spPhase % 5), -11 - (spPhase % 4), '#fff8cc'],
        [17 + ((spPhase + 1) % 5), -13 - ((spPhase + 2) % 4), '#ffae38'],
        [-16 - ((spPhase + 2) % 4), 12 + (spPhase % 4), '#ff6438'],
        [18 + (spPhase % 4), 10 + ((spPhase + 1) % 4), '#fff4b0'],
        [-22 - ((spPhase + 3) % 4), -2, '#ffe068'],
        [21 + ((spPhase + 2) % 4), 3, surging ? '#ff4a32' : '#ffd864'],
      ];
      for (const [ox, oy, col] of sparkPts) {
        g.fillStyle = col;
        g.fillRect(mx + ox, my + oy, 2, 2);
      }
      drawSquareSeal(g, mx, my, this.tapFlash > 0.35 ? 14 : 13, '拼', this.tapFlash > 0.35, surging);
      p.tex.needsUpdate = true;
    }
    const cssW = Math.round(W * scale), cssH = Math.round(H * scale);
    this.placePlane(p, cx, cy, cssW, cssH);

    if (showTouchRipple) {
      const TW = 48, TH = 48;
      const tp = this.tapP = this.ensurePlane(this.tapP, TW, TH);
      if (shouldPaint) {
        const g = tp.ctx;
        g.clearRect(0, 0, TW, TH);
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 10);
        const expand = this.tapFlash > 0.2 ? Math.round(this.tapFlash * 4) : Math.round(pulse * 2);
        const br = 12 + expand;
        const cx0 = TW / 2, cy0 = TH / 2;
        const cCol = this.tapFlash > 0.25 ? '#ffffff' : '#ffe27c';
        g.fillStyle = '#120a08';
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const px = cx0 + sx * br, py = cy0 + sy * br;
          g.fillRect(sx < 0 ? px - 1 : px - 6, py - 1, 7, 4);
          g.fillRect(px - 1, sy < 0 ? py - 1 : py - 6, 4, 7);
        }
        g.fillStyle = cCol;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const px = cx0 + sx * br, py = cy0 + sy * br;
          g.fillRect(sx < 0 ? px : px - 5, py, 5, 2);
          g.fillRect(px, sy < 0 ? py : py - 5, 2, 5);
        }
        drawSquareSeal(g, cx0, cy0, 6, '拼', this.tapFlash > 0.2, false);
        tp.tex.needsUpdate = true;
      }
      const trSz = Math.round(54 * scale);
      const safe = uiSafeInsets(this.L.w, this.L.h);
      const barH = this.targetBarH();
      const tx = Math.min(this.L.w - safe.right - trSz * 0.65 - 8, this.L.w * 0.85);
      const ty = Math.max(barH + safe.top + trSz * 0.65 + 8, Math.min(this.L.h - barH - safe.bottom - trSz * 0.65 - 8, this.L.h * 0.36));
      this.placePlane(tp, tx, ty, trSz, trSz);
    } else if (this.tapP) {
      this.tapP.mesh.visible = false;
    }
  }

  /** Option A Ink-Seal Chain Parry: sculpted jade/ruby tally notches + dry-brush strike ribbon + diagonal clashing pixel swords + central vermilion 「接!」 seal! */
  showChain(
    cx: number,
    cy: number,
    scale: number,
    prog: number,
    hot: boolean,
    n: number,
    res: number[],
    cur: number,
    earlyWarn: boolean,
    holdCue: boolean,
    keyHint: string,
    dt: number,
    showTouchRipple: boolean,
  ) {
    this.t += dt;
    this.tapFlash = Math.max(0, this.tapFlash - dt * 6.5);
    this.paintT += dt;
    this.setCinemaBars(true, dt);
    if (this.teleP) this.teleP.mesh.visible = false;
    const W = 300, H = 112;
    const p = this.chainP = this.ensurePlane(this.chainP, W, H);
    const shouldPaint = this.paintT >= 0.025 || hot || earlyWarn || holdCue || !p.mesh.visible;
    if (shouldPaint) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);

      // 1. Top row: sculpted pixel ruby/gold/jade diamond tally notches
      const gap = 26;
      const startX = W / 2 - ((n - 1) * gap) / 2;
      const notchY = 16;
      for (let i = 0; i < n; i++) {
        const nx = Math.round(startX + i * gap);
        const st = res[i] ?? 0;
        if (st > 0) drawPixDiamond(g, nx, notchY, 8, '#d42e24', '#e8c064', '#ff7864', '#7e1210');
        else if (st < 0) drawPixDiamond(g, nx, notchY, 7, '#342024', '#7a3430', '#582428', '#1a0c10');
        else if (i === cur) drawPixDiamond(g, nx, notchY, hot ? 9 : 8, hot ? '#ffe678' : holdCue ? '#e68c32' : '#42a874', '#fff4c4', '#ffffff', '#1e5c42');
        else drawPixDiamond(g, nx, notchY, 7, '#1d362c', '#588270', '#2c5444', '#0f1e18');
      }

      // 2. Ragged horizontal dry-brush ink strike ribbon (zero flat grey box!)
      const midX = Math.round(W / 2), midY = 58;
      drawInkBrushSlash(g, 18, W - 18, midY, 11, 0, 31);
      // Thin luminous sword-line seam through the ink brush
      g.fillStyle = hot ? '#ffe890' : holdCue ? '#e68a30' : '#b89452';
      g.fillRect(36, midY, W - 72, 1);

      // 3. Two angled diagonal pixel Han blades sweeping inward into the central vermilion seal!
      const clamped = Math.max(0, Math.min(1.04, prog));
      const travel = 96;
      const leftTipX = Math.round(midX - 108 + travel * clamped);
      const rightTipX = Math.round(midX + 108 - travel * clamped);
      const tipY = midY + 5;
      drawPixDiagSword(g, leftTipX, tipY, 44, true, hot, false);
      drawPixDiagSword(g, rightTipX, tipY, 44, false, hot, holdCue);

      // Hesitation-feint spark shimmer on the enemy blade when holding
      if (holdCue) {
        const sp = Math.floor(this.t * 20) % 3;
        g.fillStyle = '#ffe894';
        g.fillRect(rightTipX - 4, tipY - 8 - sp, 2, 2);
        g.fillRect(rightTipX + 6, tipY - 12 + sp, 2, 2);
      }

      // 4. Center sculpted vermilion-and-gold diamond seal!
      if (hot) {
        g.fillStyle = '#fff6c0';
        g.fillRect(midX - 1, midY - 22, 3, 45);
        g.fillRect(midX - 24, midY - 1, 49, 3);
        drawPixDiamond(g, midX, midY, 16, '#d6261e', '#ffe478', '#f24e38', '#86100e');
        drawPixDiamond(g, midX, midY, 13, '#b81c16', '#f2c45a', '#df382a', '#740e0c');
        drawPixBold(g, '接!', midX + 1, midY + 6, 1, { topCol: '#ffffff', botCol: '#ffe680', outline: '#160506', shadowDepth: 1, eightWay: true, slant: 0.20 });
      } else {
        drawPixDiamond(g, midX, midY, 12, holdCue ? '#8c3416' : '#6c1a16', holdCue ? '#f2a848' : '#c89a48', holdCue ? '#c85828' : '#962820', '#380a08');
        drawPixBold(g, '接', midX, midY + 5, 1, { topCol: '#f2e4c4', botCol: '#c8a870', outline: '#120608', shadowDepth: 0 });
      }

      // 5. Crisp bottom callout (also shines during first-time teaching slow-motion inside the hot window!)
      if (earlyWarn) {
        const jx = Math.round(Math.sin(this.t * 64) * 3);
        drawPixBold(g, '太早', midX + jx, 96, 1, { topCol: '#ffd8cc', botCol: '#f07864', outline: '#180608', shadowCol: '#0a0304', shadowDepth: 1, eightWay: true });
      } else if (holdCue) {
        drawPixBold(g, '蓄势...', midX, 96, 1, { topCol: '#ffe8b8', botCol: '#e89640', outline: '#140908', shadowDepth: 1 });
      } else if (keyHint && hot) {
        drawPixBold(g, keyHint, midX, 96, 1, { topCol: '#ffffff', botCol: '#ffe47c', outline: '#140806', shadowDepth: 1, eightWay: true });
      } else if (keyHint && !hot) {
        drawPixBold(g, keyHint, midX, 96, 1, { topCol: '#e4dac2', botCol: '#b6a88c', outline: '#120c10', shadowDepth: 0 });
      }
      p.tex.needsUpdate = true;
    }
    const cssW = Math.round(W * scale), cssH = Math.round(H * scale);
    this.placePlane(p, cx, cy, cssW, cssH);

    if (showTouchRipple && hot) {
      const TW = 48, TH = 48;
      const tp = this.tapP = this.ensurePlane(this.tapP, TW, TH);
      if (shouldPaint) {
        const g = tp.ctx;
        g.clearRect(0, 0, TW, TH);
        drawSquareSeal(g, TW / 2, TH / 2, 11, '接', true, true);
        tp.tex.needsUpdate = true;
      }
      const trSz = Math.round(52 * scale);
      const safe = uiSafeInsets(this.L.w, this.L.h);
      const barH = this.targetBarH();
      const tx = Math.min(this.L.w - safe.right - trSz * 0.65 - 8, this.L.w * 0.85);
      const ty = Math.max(barH + safe.top + trSz * 0.65 + 8, Math.min(this.L.h - barH - safe.bottom - trSz * 0.65 - 8, this.L.h * 0.36));
      this.placePlane(tp, tx, ty, trSz, trSz);
    } else if (this.tapP) {
      this.tapP.mesh.visible = false;
    }
  }

  hideAll() {
    if (this.clashP) this.clashP.mesh.visible = false;
    if (this.tapP) this.tapP.mesh.visible = false;
    if (this.chainP) this.chainP.mesh.visible = false;
    if (this.teleP) this.teleP.mesh.visible = false;
    if (this.barTop) this.barTop.visible = false;
    if (this.barBot) this.barBot.visible = false;
    this.barK = 0;
    this.t = 0;
    this.tapFlash = 0;
    this.paintT = 0;
    this.L.text.hide('qte.clash.title');
    this.L.text.hide('qte.clash.btn');
    this.L.text.hide('qte.chain.tip');
  }
}

interface Beat {
  move: Move;
  start: number;
  T: number;
  curve: TempoCurve;
  heavy: boolean;
  pressed: boolean;
  ok: boolean;
  pressAt: number;
  res: number;
  played: boolean;
  glinted: boolean;
  holdGlinted: boolean;
  earlyCd: number;
}

export class Duel {
  /** the QTE running (null = none); 'tail' = a string went on after a miss, she is free again */
  mode: QteKind | null = null;
  private f: Foe | null = null; private pend: { f: Foe; kind: QteKind; force: boolean } | null = null;
  private stage: 'telegraph' | 'run' | 'win' | 'lose' | 'tail' | 'out' = 'run'; private t = 0; private endT = 0;
  private teleDur = TELE_DUR_MELEE;
  private ui: DuelUi; private cool = 0;
  // the clash
  private m = 0; private presses = 0; private dur = 2.35; private first = false; private firstSlow = false; private teachSlowK = 0; private pushKick = 0;
  private holdAcc = 0;
  private surgeIdx = 0;
  private hero0 = V3(); private foe0 = V3(); private u = V3(0, 0, 1); private contact = V3(); private sparkT = 0; private dustT = 0; private downT = 0;
  // the chain beats
  private beats: Beat[] = []; private bi = 0; private ct = 0; private win = 0.185; private earlyWarnT = 0;
  // the camera: the framing (base / look / fov) and how much of it is in the view (0..1, eased)
  private camK = 0; private camT = 0; private camIn = true; private camOut = 0; private side = V3(1, 0, 0); private gain = false; private lift = 0;
  private cBase = V3(); private cLook = V3(); private cFov = 33;
  /** what the duel did (__dh.qteStats()) */
  stats = {
    clash: { n: 0, win: 0, draw: 0, lose: 0, presses: 0, rate: 0 },
    chain: { n: 0, full: 0, caught: 0, missed: 0 },
    last: '',
  };
  constructor(private host: DuelHost) { this.ui = new DuelUi(host.L); }

  get on() { return this.mode != null || this.pend != null; }
  /** Current cinema letterbox height (CSS px) so the HUD keeps key labels cleanly inside the bars. */
  get barH() { return this.ui.cinemaBarH(); }
  private qteScale() {
    const L = this.host.L;
    return Math.max(0.70, Math.min(1.16, Math.min(L.h / 600, L.w / 980) * 1.04));
  }
  private topHudY(halfH: number, scale: number) {
    const L = this.host.L, safe = uiSafeInsets(L.w, L.h);
    const topFloor = Math.max(this.ui.targetBarH() + safe.top + 8, this.host.bannerY() + 8);
    return Math.max(topFloor + halfH * scale, L.h * 0.145);
  }
  /** she is the duel's: her buttons do nothing else, she does not walk */
  get locks() { return this.pend != null || (this.mode != null && (this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'win')); }
  /** nothing else hurts her while she is held (a stray bolt, a second foe) */
  get shields() { return this.pend != null || (this.mode != null && (this.stage === 'telegraph' || this.stage === 'run')); }
  /** the foe the duel moves itself this frame (show.ts skips its AI) */
  holds(f: Foe) { return (this.pend?.f === f) || (this.f === f && this.mode != null && (this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'tail')); }
  /** the blade-on-blade drone while blades are locked (−1 = the duel says nothing; show.ts's stance hum otherwise) */
  hum = -1;

  // ---------------------------------------------------------------- who and when
  private firstTime(k: QteKind) { try { const o = JSON.parse(profileStorage.getItem('ub.qte') || '{}') ?? {}; return (o[k] ?? 0) < 1; } catch { return false; } }
  private seen(k: QteKind) { try { const o = JSON.parse(profileStorage.getItem('ub.qte') || '{}') ?? {}; o[k] = (o[k] ?? 0) + 1; profileStorage.setItem('ub.qte', JSON.stringify(o)); } catch { /* private mode */ } }
  private eligible(f: Foe) {
    const h = this.host.hero();
    return !!h && h.alive && f.st !== 'dead' && f.kind !== 'dummy' && (f.elite || isBoss(f)) && f.role !== 'hound' && !/rider/.test(f.kind) && f.inv <= 0 && !hiddenFoe(f) && !f.mem.hidden && f.a.root.visible && this.host.canRun();
  }
  private room(f: Foe, k: QteKind) {
    if (this.on || this.cool > 0) return false;
    const n = (f.mem.qClash ?? 0) + (f.mem.qChain ?? 0);
    if (!isBoss(f)) return n < 1 && this.roomN < 2;
    return (k === 'clash' ? f.mem.qClash ?? 0 : f.mem.qChain ?? 0) < 2 && n < 3;
  }
  /** a new room: counts reset, anything under way is dropped */
  newRoom() { this.abort(); this.roomN = 0; this.cool = 0; }
  /** 破势 / 箭步斩 / 回锋反击 / 重招撞上精英或头目的近战重招: 进拼刀 */
  offerClash(f: Foe, draw = false): boolean {
    if (this.pend?.f === f) return true;
    const why = this.mode ? 'busy' : !this.eligible(f) ? 'not eligible' : !this.room(f, 'clash') ? 'no room' : !(f.st === 'windup' || (f.st === 'strike' && f.t < Math.min(0.45, f.dur))) ? `state ${f.st}` : !CLASH_ATK.has(f.atk) ? `atk ${f.atk}` : '';
    this.stats.last = `offer ${f.kind} ${f.atk} ${draw ? 'draw' : 'parry'}${why ? ': ' + why : ''}`;
    if (why) return false;
    if (draw && f.st === 'windup' && f.t / Math.max(0.01, f.dur) < 0.35) return false;
    this.pend = { f, kind: 'clash', force: false }; return true;
  }
  flush() {
    if (this.pend && !this.mode) {
      const p = this.pend; this.pend = null;
      if (p.f.st !== 'dead' && this.host.hero()?.alive && this.host.canRun(p.force)) {
        this.forced = p.force;
        this.begin(p.f, p.kind);
      }
    }
  }
  /** __dh.qte(kind): trigger clash / chain immediately for testing & demos */
  force(kind: QteKind = 'clash') {
    const h = this.host.hero(); if (!h || this.on) return false;
    const live = this.host.foes().filter(f => f.st !== 'dead' && f.kind !== 'dummy' && !hiddenFoe(f));
    const pick = (l: Foe[]) => l.sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))[0];
    const f = pick(live.filter(f => f.elite || isBoss(f))) ?? pick(live); if (!f) return false;
    this.pend = { f, kind, force: true }; return true;
  }
  private looked = new WeakSet<object>();
  private watchChains() {
    if (this.on || this.cool > 0) return;
    const h = this.host.hero(); if (!h || !this.host.canRun()) return;
    if (h.y > 0.05 || !/^(free|k[1-5]|charge|noto)$/.test(h.st)) return;
    for (const f of this.host.foes()) {
      if (f.st !== 'windup' || f.t > 0.2 || !f.tele || this.looked.has(f.tele)) continue;
      this.looked.add(f.tele);
      if (!this.eligible(f) || !this.room(f, 'chain') || f.pos.distanceTo(h.pos) > 5.2) continue;
      const B = CHAIN_BOSS[f.kind];
      let go = false;
      if (isBoss(f) && B) { if (f.atk === B.atk && (!B.p2 || f.phase > 1) && (B.combo == null || f.combo >= B.combo)) go = (f.mem.qChain ?? 0) === 0 || Math.random() < 0.75; }
      if (go) { this.pend = { f, kind: 'chain', force: false }; return; }
    }
  }

  // ---------------------------------------------------------------- every frame
  private lastA = false; private lastJ = false; private forced = false; private roomN = 0;
  private syncDown(A: Btn, J?: Btn) {
    this.lastA = A.down;
    this.lastJ = !!J?.down;
  }
  private edge(A: Btn, J?: Btn) {
    const aDown = A.down, jDown = !!J?.down;
    const e = (aDown && !this.lastA) || (jDown && !this.lastJ);
    this.lastA = aDown;
    this.lastJ = jDown;
    return e;
  }
  frame(rdt: number) {
    this.cool = Math.max(0, this.cool - rdt);
    this.flush();
    if (!this.mode) {
      this.syncDown(this.host.inp.b.attack, this.host.inp.b.jump);
      this.watchChains();
      this.camStep(rdt);
      return;
    }
    const h = this.host.hero(), f = this.f;
    const held = this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'tail';
    const foeLost = held && (!f || f.st === 'dead' || !this.host.foes().includes(f));
    if (!h || !h.alive || foeLost || (!this.host.canRun(this.forced) && this.stage !== 'out')) {
      this.abort(); this.camStep(rdt); return;
    }
    this.t += rdt;
    if (this.stage === 'telegraph' || this.stage === 'run') markCalm();
    if (this.mode === 'clash') this.clashFrame(rdt, h, f!);
    else this.chainFrame(rdt, h, f!);
    this.camStep(rdt);
  }

  private setTeachSlow(k: number) {
    if (k > 0) {
      this.firstSlow = true;
      this.teachSlowK = k;
      audio.slowBand(k);
    } else if (this.firstSlow) {
      this.firstSlow = false;
      this.teachSlowK = 0;
      audio.slowBand(0);
    }
  }
  private begin(f: Foe, kind: QteKind) {
    const h = this.host.hero()!;
    this.mode = kind; this.f = f; this.stage = 'telegraph'; this.t = 0; this.camT = 0; this.camIn = true;
    this.first = this.firstTime(kind) && (this.host.tutEnabled?.() ?? true);
    this.teachSlowK = 0;
    this.teleDur = kind === 'chain'
      ? (this.first ? 1.00 : TELE_DUR_MELEE)
      : (this.first ? 0.95 : TELE_DUR_MELEE);
    if (kind === 'clash') f.mem.qClash = (f.mem.qClash ?? 0) + 1;
    else f.mem.qChain = (f.mem.qChain ?? 0) + 1;
    if (!isBoss(f)) this.roomN++;
    this.seen(kind); this.syncDown(this.host.inp.b.attack, this.host.inp.b.jump);
    this.host.log('qte ' + kind + ' ' + f.kind + (f.elite ? ' elite ' : ' ') + f.atk);
    h.forceFree(); h.parryT = 0; h.iaiBonus = false; h.clearInput(); h.inv = 30;
    dropTeles(f); f.vel.set(0, 0, 0); f.lunge = null; f.attacking = true; setFoeState(f, 'stagger', 99);
    const d = h.pos.clone().sub(f.pos).setY(0); if (d.lengthSq() < 1e-4) d.set(0, 0, 1); d.normalize();
    this.u.copy(d).multiplyScalar(-1);
    this.chooseSide(h.pos.clone().add(f.pos).multiplyScalar(0.5));
    if (kind === 'clash') this.prepClash(h, f);
    else this.prepChain(h, f);
  }

  /** Restrained crisp 3D pixel cross-glint (calibrated to normal-attack luminosity baseline, zero light pollution). */
  private spawnPixelGlint(pt: THREE.Vector3, colCore = 0xfff4c8, colArm = 0xe8b448) {
    addBlock(pt, { size: 0.20, col: colCore, glow: true, bright: 1.48, life: 0.24, shrink: 0.22, drag: 9, grav: 0 });
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      addBlock(pt.clone().add(V3(dx * 0.22, dy * 0.22, 0)), { size: 0.12, col: colArm, glow: true, bright: 1.38, life: 0.22, shrink: 0.28, drag: 9, grav: 0 });
      addBlock(pt.clone().add(V3(dx * 0.40, dy * 0.40, 0)), { size: 0.08, col: colCore, glow: true, bright: 1.32, life: 0.18, shrink: 0.30, drag: 9, grav: 0 });
    }
  }

  // ---------------------------------------------------------------- 拼刀（高张力角力 + 预兆 + 敌方发力波 + 金线门槛）
  private prepClash(h: Hero, f: Foe) {
    this.m = 0; this.presses = 0; this.pushKick = 0; this.holdAcc = 0; this.surgeIdx = 0; this.stats.clash.n++;
    this.dur = TUNE.clashTime * (this.first ? 1.35 : 1);
    const D = h.r + f.d.r + 0.78;
    this.foe0.copy(f.pos); this.hero0.copy(f.pos).addScaledVector(this.u, -D); this.host.clamp(this.hero0, h.r);
    { const a = new Action('rel', 1, 0.3); a.t = HOLD_K; h.a.play(a); }
    if (!f.a.act || NOT_MELEE.test(f.a.act.name)) { const mv = (CHAIN_BOSS[f.kind]?.moves ?? meleeMoves(f))[0]; f.a.play(new Action(mv[0], 1.2, mv[1], mv[2] ?? {})); }
    h.scriptPose = () => this.lean(h);
    this.contactAt(h);
    // Telegraph lead-in: crisp blade-lock clang + restrained glint + slowmo pull-in BEFORE clash bar opens!
    this.spawnPixelGlint(this.contact, 0xfff4d0, 0xe8a840);
    cue('bladeRing', 0.95, 1.12); cue('timeSlow', 0.55); this.host.vibrate('medium');
    voxDustPlume(h.pos.clone(), 5, { r: 0.45, spd: 2.0, up: 0.8, size: 0.18, life: 0.45, dir: this.u.clone().multiplyScalar(-1) });
  }
  private startClashLive(h: Hero, f: Foe) {
    this.stage = 'run'; this.t = 0;
    this.syncDown(this.host.inp.b.attack, this.host.inp.b.jump);
    this.contactAt(h);
    const crossSide = V3(this.u.z, 0, -this.u.x);
    slashArc.clashCross(this.contact, crossSide, 0.62, 'iai', 0.16, 0.88);
    slashArc.clashCross(this.contact, crossSide, -0.62, 'heavy', 0.16, 0.82);
    this.host.splitScreen?.(0.38);
    hitstop(0.07); shake(0.28 * TUNE.shake); this.host.vibrate('heavy');
    for (let i = 0; i < 9; i++) {
      addBlock(this.contact.clone(), { size: i % 3 === 0 ? 0.13 : 0.09, v: V3((Math.random() - 0.5) * 5.8, 1.5 + Math.random() * 2.8, (Math.random() - 0.5) * 5.8), col: i % 3 === 0 ? 0xfff8dc : i % 3 === 1 ? 0xebbc48 : 0xdc6a32, glow: true, bright: 1.42, life: 0.32, shrink: 0.35, drag: 2.2, grav: 7 });
    }
    fxSparks(this.contact, 0xfff0c8, 12, 6.2, { life: 0.14 });
    cue('parry', 1);
    dustBlocks(h.pos.clone(), 5, this.u.clone().multiplyScalar(-1)); dustBlocks(f.pos.clone(), 5, this.u.clone());
  }
  private contactAt(h: Hero) { this.contact.copy(h.pos).addScaledVector(this.u, h.r + 0.60).setY(1.18); }
  private lean(h: Hero) {
    const b = h.a.bones, k = this.tension(), tr = Math.sin(this.t * 53) * 0.024 * (k + this.pushKick * 0.8);
    if (this.mode === 'clash' && (this.stage === 'telegraph' || this.stage === 'run')) {
      rot(b.spine, 0.18 + 0.12 * k + this.pushKick * 0.10);
      rot(b.chest, 0.06 + 0.05 * k);
      rot(b.armR, tr - this.pushKick * 0.12, 0, tr * 0.6);
      rot(b.neck, -0.08);
    } else if (this.mode === 'chain' && (this.stage === 'telegraph' || this.stage === 'run')) {
      rot(b.spine, 0.16); rot(b.neck, -0.06); rot(b.legL, -0.18); rot(b.shinL, 0.3); rot(b.legR, 0.1); rot(b.shinR, 0.25);
    }
  }
  private tension() {
    if (this.mode === 'clash') return Math.min(1, 0.55 * Math.min(1, this.t / this.dur) + 0.45 * Math.abs(this.m));
    return Math.min(1, this.bi / Math.max(1, this.beats.length));
  }
  private clashFrame(rdt: number, h: Hero, f: Foe) {
    const inp = this.host.inp, A = inp.b.attack, J = inp.b.jump;
    if (this.stage === 'telegraph') {
      slowmo(0.14, this.first ? 0.06 : 0.1);
      if (this.first) this.setTeachSlow(0.45);
      const ent = Math.min(1, this.t / 0.22);
      h.pos.lerp(this.hero0, ent); f.pos.copy(this.foe0);
      h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(this.u.x, this.u.z); f.yaw = Math.atan2(-this.u.x, -this.u.z); f.a.yaw = f.yaw;
      if (h.a.act?.name === 'rel') h.a.act.t = HOLD_K;
      this.contactAt(h);
      const L = this.host.L, dev = inp.lastDevice;
      const scale = this.qteScale();
      const holdMode = getClashHold();
      const sub = holdMode
        ? (dev === 'pad' ? msg`准备按住 ${actPad('attack')}` : dev === 'key' ? msg`准备按住 ${localize(actKey('attack'))}` : '准备按住角力')
        : this.first
          ? (dev === 'pad' ? msg`首次拼刀 · 连续快点 ${actPad('attack')}` : dev === 'key' ? msg`首次拼刀 · 连续快点 ${localize(actKey('attack'))}` : '首次拼刀 · 连续快点攻击')
          : (dev === 'pad' ? msg`准备连点 ${actPad('attack')}` : dev === 'key' ? msg`准备连点 ${localize(actKey('attack'))}` : '准备连点角力');
      this.ui.showTelegraph(L.w * 0.5, this.topHudY(43, scale), scale, this.t / this.teleDur, '拼刀将至', sub, '#f0bc4e', '拼', rdt);
      if (this.t >= this.teleDur) this.startClashLive(h, f);
      return;
    }
    if (this.stage === 'run') {
      slowmo(0.05, 0.1);
      if (this.edge(A, J)) {
        this.onPress(f);
        this.holdAcc = 0;
      } else if (A.down || J.down) {
        // Atmosphere-first blade lock: explicit Hold mode pushes briskly (0.105s), and even without the toggle holding steadily assists (0.175s) so locking blades never feels punishing!
        const step = getClashHold() ? 0.105 : 0.175;
        this.holdAcc += rdt;
        while (this.holdAcc >= step) {
          this.holdAcc -= step;
          this.onPress(f);
        }
      } else {
        this.holdAcc = 0;
      }
      this.pushKick = Math.max(0, this.pushKick - rdt * 6.5);
      // First-time clash teaching crawl: hold pushback gentle until the player starts tapping (never bulldoze a confused first-timer!)
      const teachCrawl = this.first && this.presses < 2 && this.t < 1.35;
      this.setTeachSlow(teachCrawl ? 0.45 : 0);
      // Two dramatic enemy surge pulses (visual + audio tension spikes with gentle pushback bump so atmosphere shines without unfair bar drain!)
      const surgeShift = this.first ? 0.55 : 0;
      const surge1 = this.t >= 0.80 + surgeShift && this.t <= 1.12 + surgeShift;
      const surge2 = this.t >= 1.48 + surgeShift && this.t <= 1.78 + surgeShift;
      const surging = !teachCrawl && (surge1 || surge2);
      if (surge1 && this.surgeIdx < 1) {
        this.surgeIdx = 1; cue('foeHeavy', 0.72); shake(0.16 * TUNE.shake); this.host.vibrate('medium');
        this.spawnPixelGlint(this.contact, 0xffd0b8, 0xd83222);
      } else if (surge2 && this.surgeIdx < 2) {
        this.surgeIdx = 2; cue('foeHeavy', 0.85); shake(0.20 * TUNE.shake); this.host.vibrate('medium');
        this.spawnPixelGlint(this.contact, 0xffd0b8, 0xd83222);
      }
      const base = (isBoss(f) ? TUNE.clashBoss * (f.phase > 1 ? 1.06 : 1) : TUNE.clashElite) * (this.first ? 0.65 : 1);
      const surgeMul = surging ? 1.18 : 1.0;
      const grace = this.first ? 0.70 : 0.28;
      const crawlMul = teachCrawl ? 0.12 : 1.0;
      if (this.t > grace) this.m -= base * surgeMul * crawlMul * (1 + 0.14 * Math.min(1, this.t / this.dur)) * rdt;
      this.m = Math.max(-1, Math.min(1, this.m));
      const k = this.tension();
      const slide = this.m * 0.46 + this.pushKick * 0.12;
      h.pos.copy(this.hero0).addScaledVector(this.u, slide);
      f.pos.copy(this.foe0).addScaledVector(this.u, slide);
      h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(this.u.x, this.u.z); f.yaw = Math.atan2(-this.u.x, -this.u.z); f.a.yaw = f.yaw;
      if (h.a.act?.name === 'rel') h.a.act.t = HOLD_K; else { const a = new Action('rel', 1, 0.3); a.t = HOLD_K; h.a.play(a); }
      this.contactAt(h);
      this.sparkT -= rdt;
      if (this.sparkT <= 0) {
        this.sparkT = surging ? 0.045 : 0.08 - 0.03 * k;
        addBlock(this.contact.clone(), { size: 0.09, v: V3((Math.random() - 0.5) * 4.2, 1.4 + Math.random() * 2.2, (Math.random() - 0.5) * 4.2), col: surging ? 0xe84a32 : Math.random() < 0.5 ? 0xf2cb5c : 0xdc7634, glow: true, bright: 1.36, life: 0.22, shrink: 0.4, drag: 2.5, grav: 7 });
      }
      this.dustT -= rdt; if (this.dustT <= 0) { this.dustT = 0.34; dustBlocks(h.pos.clone(), 3, this.u.clone().multiplyScalar(-1)); }
      this.hum = 0.35 + 0.65 * k;
      this.downT = Math.max(0, this.downT - rdt);
      const btn = this.host.hud().btns.attack as { down?: boolean; pid?: number | null };
      if (this.downT <= 0 && btn.pid == null && inp.lastDevice !== 'touch') btn.down = false;
      this.drawClashUi(h, f, rdt, k, surging);
      if (this.m >= 1 || (this.t >= this.dur && this.m >= CLASH_WIN_LINE)) this.clashWin(h, f);
      else if (this.m <= -1 || (this.t >= this.dur && this.m < -0.35)) this.clashLose(h, f);
      else if (this.t >= this.dur) this.clashDraw(h, f);
      return;
    }
    this.hum = -1; this.ui.hideAll();
    if (this.stage === 'win' && this.t >= this.endT) this.release(h, 0);
    if (this.stage === 'out' && this.camK <= 0.001 && !this.camIn) this.finish();
  }
  private onPress(f: Foe) {
    const k = this.tension(), inp = this.host.inp;
    this.m = Math.min(1, this.m + TUNE.clashPush);
    this.presses++; this.stats.clash.presses++;
    this.pushKick = 1.0;
    this.ui.press();
    this.host.hud().btnKick('attack', 0.38, 0xffd890);
    const btn = this.host.hud().btns.attack as { down?: boolean };
    if (inp.lastDevice !== 'touch') { btn.down = true; this.downT = 0.05; }
    for (let i = 0; i < 3; i++) {
      addBlock(this.contact.clone(), { size: i === 0 ? 0.12 : 0.09, v: V3((Math.random() - 0.5) * 5.8, 1.8 + Math.random() * 2.6, (Math.random() - 0.5) * 5.8), col: i === 0 ? 0xfff6d4 : i === 1 ? 0xebbc48 : 0xdc6a2c, glow: true, bright: 1.42, life: 0.24, shrink: 0.35, drag: 2.0, grav: 6.5 });
    }
    dustBlocks(this.host.hero()?.pos.clone() ?? this.contact, 2, this.u.clone().multiplyScalar(-1));
    audio.any('ub_parry_', { gain: 0.20 + 0.14 * k, rate: 1.40 + 0.55 * k, jitter: 0.05, bus: 'hero', pri: 1 });
    audio.noise(0.06, { from: 5400 + 2600 * k, to: 2200, gain: 0.05 + 0.05 * k, q: 2.5 });
    shake(0.045 * TUNE.shake); this.host.vibrate('light'); void f;
  }
  private drawClashUi(h: Hero, f: Foe, rdt: number, k: number, surging: boolean) {
    const L = this.host.L, dev = this.host.inp.lastDevice;
    const touch = isTouchLayout() || dev === 'touch';
    const scale = this.qteScale();
    const cx = L.w * 0.5;
    // Upper safe band: strictly inside the top letterbox bar and clear of both full-body medium-shot combatants and bottom dock
    const cy = this.topHudY(48, scale);
    const herLeft = worldToUi(h.pos).x <= worldToUi(f.pos).x;
    const holdMode = getClashHold();
    const title = surging
      ? (holdMode ? '敌方发力 · 按住不放!' : '敌方发力 · 速连点!')
      : holdMode
        ? (dev === 'pad' ? msg`拼刀 · 按住 ${actPad('attack')}` : dev === 'key' ? msg`拼刀 · 按住 ${localize(actKey('attack'))}` : '拼刀 按住')
        : this.first && this.presses < 3
          ? (dev === 'pad' ? msg`首次拼刀 · 快连点 ${actPad('attack')}!` : dev === 'key' ? msg`首次拼刀 · 快连点 ${localize(actKey('attack'))}!` : '首次拼刀 · 疯狂连点!')
          : (dev === 'pad'
            ? msg`拼刀 · 连点 ${actPad('attack')}`
            : dev === 'key'
              ? msg`拼刀 · 连点 ${localize(actKey('attack'))}`
              : '拼刀 连点');
    this.ui.showClash(cx, cy, scale, this.m, herLeft, k, surging, rdt, title, touch);
  }
  private pulseVictoryInk() {
    const prev = GRADE.cinemaInk;
    anim(0.24, k => {
      const env = k < 0.28 ? k / 0.28 : 1 - (k - 0.28) / 0.72;
      GRADE.cinemaInk = Math.max(prev, env * 0.78);
    }, () => { GRADE.cinemaInk = prev; }, { real: true });
  }
  private clashWin(h: Hero, f: Foe) {
    this.setTeachSlow(0);
    this.stage = 'win'; this.stats.clash.win++; this.host.log('qte clash win ' + this.presses);
    this.stats.clash.rate = this.presses / Math.max(0.3, this.t); this.stats.last = 'clash win';
    this.endT = this.t + 0.44; FX.slowmo = 0; this.hum = -1; this.ui.hideAll();
    const dir = this.u.clone();
    this.releaseFoe(f, 1.85);
    f.a.play(new Action('hurt', 1.0, 0.1, { power: 1.7 })); f.vel.copy(dir).multiplyScalar(3.4);
    cue('guardBreak', 1.1); cue('swishHeavy', 1.05); this.host.vibrate('heavy');
    const act = new Action('rel', 0.5, 0.3); act.t = 0.2; h.a.play(act); h.scriptPose = null;
    const c = f.a.chest(), side = V3(dir.z, 0, -dir.x);
    slashArc.clashCross(c, side, 0.54, 'iai', 0.26, 1.18);
    slashArc.clashCross(c, side, -0.54, 'counter', 0.24, 1.06);
    for (let i = 0; i < 10; i++) {
      addBlock(c.clone(), { size: i % 3 === 0 ? 0.16 : 0.11, v: V3((Math.random() - 0.5) * 7.2, 1.8 + Math.random() * 3.4, (Math.random() - 0.5) * 7.2), col: i % 2 === 0 ? 0xf2cb5c : 0xfff6dc, glow: true, bright: 1.46, life: 0.46, shrink: 0.3, drag: 1.8, grav: 7 });
    }
    for (let i = 0; i < 12; i++) {
      addBlock(c.clone(), { size: i % 3 === 0 ? 0.16 : 0.11, v: V3((Math.random() - 0.5) * 6.5, 1.4 + Math.random() * 3.0, (Math.random() - 0.5) * 6.5), col: i % 3 === 0 ? 0xd83224 : 0x9c1414, glow: false, life: 0.65, shrink: 0.25, drag: 1.6, grav: 9.0, floor: 0, spin: 10 });
    }
    voxDustPlume(f.pos, 7, { r: 0.6, spd: 2.6, up: 1.0, size: 0.22, life: 0.52, dir });
    this.host.splitScreen?.(0.56);
    this.pulseVictoryInk();
    const dmg = Math.round(TUNE.relDmg * 1.8 + (isBoss(f) ? f.maxHp * 0.06 : f.maxHp * 0.14));
    this.host.hitFoe(f, dmg, h.pos.clone(), { knock: 2.3, heavy: true, kind: 'clash' });
    popPix((f.st as string) === 'dead' ? '斩' : '破', f.a.head().add(V3(-0.45, 0.55, 0)), { tier: 'highlight', seal: true, life: 1.25 });
    this.host.feel(dir); this.dim(f);
    if ((f.st as string) !== 'dead') { setFoeState(f, 'stagger', 1.6); f.cd = Math.max(f.cd, 1.9); }
    this.host.camKick(dir, 0.13 * TUNE.shake / 2); this.host.camPunch(0.09); slowmo(0.32, 0.28);
    this.gain = true; h.qi = Math.min(3, h.qi + 1);
  }
  /** Even stalemate when timer expires between -0.10 and +0.28: both slide back cleanly (no free execution!). */
  private clashDraw(h: Hero, f: Foe) {
    this.setTeachSlow(0);
    this.stage = 'out'; this.stats.clash.draw++; this.host.log('qte clash draw ' + this.presses);
    this.stats.clash.rate = this.presses / Math.max(0.3, this.t); this.stats.last = 'clash draw';
    FX.slowmo = 0; this.hum = -1; this.ui.hideAll();
    this.releaseFoe(f, 0.55); f.vel.copy(this.u).multiplyScalar(3.2);
    h.scriptPose = null; h.inv = 0.45; h.a.act = null; h.vel.copy(this.u).multiplyScalar(-3.2);
    this.host.inp.latch(false);
    cue('parry', 0.95); fxSparks(this.contact, 0xffe4a0, 14, 5.5, { life: 0.25 });
    voxDustPlume(h.pos, 6, { r: 0.5, spd: 2.2, up: 0.9, size: 0.20, life: 0.48 });
    popPix('震开', this.contact.clone().add(V3(0, 0.55, 0)), { tier: 'highlight', color: '#f0e6cc', accent: '#988868', life: 0.9 });
    shake(0.24 * TUNE.shake); this.host.vibrate('medium');
    this.camIn = false; this.camT = 0; this.cool = 5;
  }
  private clashLose(h: Hero, f: Foe) {
    this.setTeachSlow(0);
    this.stage = 'lose'; this.stats.clash.lose++; this.host.log('qte clash lose ' + this.presses);
    this.stats.clash.rate = this.presses / Math.max(0.3, this.t); this.stats.last = 'clash lose';
    FX.slowmo = 0; this.hum = -1; this.ui.hideAll();
    this.releaseFoe(f, 0); setFoeState(f, 'recover', 0.55); f.attacking = false; markCalm();
    h.scriptPose = null; h.inv = 0; h.a.act = null; this.host.inp.latch(false);
    cue('parry', 0.8); fxSparks(this.contact, 0xffc890, 14, 5.5, { life: 0.30 }); shake(0.35 * TUNE.shake); this.host.vibrate('heavy');
    this.host.hurtHero(Math.max(3, Math.round(5 * TUNE.enemyDmg * (isBoss(f) ? 1.25 : 1))), f.pos.clone(), f);
    this.host.camKick(this.u.clone().multiplyScalar(-1), 0.14 * TUNE.shake / 2);
    this.stage = 'out'; this.camIn = false; this.camT = 0; this.cool = 5;
  }

  // ---------------------------------------------------------------- 连环接刀（预兆 + 变速节奏谱 + 停顿重劈）
  private prepChain(h: Hero, f: Foe) {
    this.stats.chain.n++;
    this.earlyWarnT = 0;
    const B = isBoss(f) ? CHAIN_BOSS[f.kind] : undefined, moves = B?.moves ?? meleeMoves(f);
    const use4 = isBoss(f) && f.phase > 1;
    const pool = use4 ? CHAIN_PATTERNS_4 : CHAIN_PATTERNS_3;
    const pat = pool[Math.floor(Math.random() * pool.length)];
    const slow = this.first ? 1.42 : 1;
    this.win = TUNE.chainWin * (this.first ? 1.45 : 1);
    this.beats = []; let T = 0, start = 0;
    for (let i = 0; i < pat.length; i++) {
      const step = pat[i];
      const dur = step.gap * slow * (i === 0 ? 1.08 : 1);
      T = start + dur;
      this.beats.push({
        move: moves[i % moves.length],
        start, T,
        curve: step.curve,
        heavy: !!step.heavy,
        pressed: false, ok: false, pressAt: -1, res: 0,
        played: false, glinted: false, holdGlinted: false, earlyCd: 0,
      });
      start = T;
    }
    this.bi = 0; this.ct = 0;
    const D = h.r + f.d.r + 1.05;
    this.foe0.copy(f.pos); this.hero0.copy(f.pos).addScaledVector(this.u, -D); this.host.clamp(this.hero0, h.r);
    h.a.act?.cancel(); h.a.act = null; h.scriptPose = () => this.lean(h);
    // Telegraph lead-in: crisp flash on enemy blade + low chime BEFORE beat 1 starts!
    this.spawnPixelGlint(f.a.chest().add(V3(0, 0.35, 0)), 0xffe4cc, 0xdc3828);
    cue('bladeRing', 0.88, 1.05); cue('timeSlow', 0.45); this.host.vibrate('light');
  }
  private chainFrame(rdt: number, h: Hero, f: Foe) {
    const inp = this.host.inp, A = inp.b.attack, J = inp.b.jump;
    if (this.stage === 'telegraph') {
      slowmo(0.18, this.first ? 0.08 : 0.1);
      if (this.first) this.setTeachSlow(0.45);
      const ent = Math.min(1, this.t / 0.22);
      h.pos.lerp(this.hero0, ent); h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z);
      f.pos.copy(this.foe0); f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.yaw = f.yaw;
      const L = this.host.L, dev = inp.lastDevice;
      const scale = this.qteScale();
      const sub = this.first
        ? (dev === 'pad' ? msg`首次连斩 · 撞心瞬间按 ${actPad('attack')}` : dev === 'key' ? msg`首次连斩 · 撞心瞬间按 ${localize(actKey('attack'))}` : '首次连斩 · 撞心瞬间点按')
        : msg`${this.beats.length} 连变速斩 · 撞心即按`;
      this.ui.showTelegraph(L.w * 0.5, this.topHudY(43, scale), scale, this.t / this.teleDur, '连斩来袭', sub, '#e85840', '接', rdt);
      if (this.t >= this.teleDur) {
        this.stage = 'run'; this.t = 0; this.ct = 0;
        this.syncDown(A, J);
        FX.slowmo = 0;
        this.setTeachSlow(0);
        cue('swish', 0.6, 1.15);
      }
      return;
    }
    if (this.stage === 'run' || this.stage === 'tail') {
      const bPre = this.beats[this.bi];
      let beatRate = 1;
      if (this.stage === 'run' && bPre) {
        const toHit = bPre.T - this.ct;
        if (bPre.pressed && bPre.ok) {
          // Briskly snap pre-buffered parries right into the steel impact for razor-crisp responsiveness
          beatRate = 1.85;
          this.setTeachSlow(0);
        } else if (this.first && this.bi === 0 && toHit <= this.win * 1.35 && toHit >= -this.win) {
          // Dramatic bullet-time teaching slowdown right as beat 1 converges on the center seal!
          beatRate = 0.22;
          slowmo(0.14, 0.12);
          this.setTeachSlow(0.55);
        } else if (this.first && this.bi === 1 && Math.abs(toHit) <= this.win) {
          beatRate = 0.48;
          this.setTeachSlow(0.28);
        } else if (Math.abs(toHit) <= this.win) {
          // Subtle cinematic breath right inside the clash sweet-spot on every encounter (atmosphere & readable feel!)
          beatRate = 0.52;
          this.setTeachSlow(0);
        } else {
          this.setTeachSlow(0);
        }
      } else {
        this.setTeachSlow(0);
      }
      this.ct += rdt * beatRate;
      this.earlyWarnT = Math.max(0, this.earlyWarnT - rdt);
      const b = this.beats[this.bi];
      const beatSpan = Math.max(0.05, b.T - b.start);
      const rawK = Math.min(1, Math.max(0, (this.ct - b.start) / beatSpan));
      const easedProg = tempoProgress(rawK, b.curve);
      if (!b.played && this.ct >= b.start) {
        b.played = true;
        f.a.play(new Action(b.move[0], Math.max(0.2, beatSpan / b.move[1]), b.move[1], b.move[2] ?? {}));
        f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.yaw = f.yaw;
      }
      // Drive the enemy's 3D swing animation along the EXACT SAME tempo curve so hesitation feints visibly pause in 3D!
      if (f.a.act && b.played) {
        const hitT = f.a.act.dur * b.move[1];
        f.a.act.t = Math.min(f.a.act.dur * 0.999, easedProg * hitT);
      }
      if (this.stage === 'run') {
        h.pos.copy(this.hero0); h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z);
        f.pos.copy(this.foe0);
        b.earlyCd = 0;

        const holdCue = b.curve === 'delay' && rawK >= 0.34 && rawK <= 0.60;
        if (holdCue && !b.holdGlinted) {
          b.holdGlinted = true;
          this.spawnPixelGlint(f.a.chest().add(V3(0, 0.42, 0)), 0xffe4a0, 0xdc7828);
          cue('bladeRing', 0.48, 0.86);
        }
        const hot = Math.abs(this.ct - b.T) <= this.win;
        if (hot && !b.glinted) {
          b.glinted = true;
          this.spawnPixelGlint(f.a.chest().lerp(h.a.chest(), 0.42).add(V3(0, 0.34, 0)));
          this.host.hud().btnKick('attack', 0.55, 0xfff8cc);
          cue('bladeRing', 0.62, b.heavy ? 1.18 : 1.38);
        }

        const pressed = this.edge(A, J);
        if (pressed && !b.pressed) {
          // Generous acceptance: inside hot window OR smoothly pre-buffered once blade is closing in (zero early lockout!)
          if (hot || easedProg >= 0.56 || this.ct >= b.T - this.win * 1.35) {
            b.pressed = true; b.pressAt = this.ct; b.ok = true;
            this.ui.press();
            this.host.hud().btnKick('attack', 0.42, 0xfff4c0);
          } else {
            this.earlyWarnT = 0.24;
            cue('swish', 0.35);
          }
        }

        const L = this.host.L, dev = inp.lastDevice;
        const touch = isTouchLayout() || dev === 'touch';
        const scale = this.qteScale();
        const cx = L.w * 0.5;
        const cy = this.topHudY(56, scale);
        const keyHint = this.first && this.bi === 0 && hot
          ? (dev === 'pad' ? msg`此时按 ${actPad('attack')} 格挡!` : dev === 'key' ? msg`此时按 ${localize(actKey('attack'))} 格挡!` : '此时点按格挡!')
          : (dev === 'pad' ? msg`按 ${actPad('attack')}` : dev === 'key' ? msg`按 ${localize(actKey('attack'))}` : '');
        this.ui.showChain(cx, cy, scale, easedProg, hot, this.beats.length, this.beats.map(x => x.res), this.bi, this.earlyWarnT > 0, holdCue, keyHint, rdt, touch);

        if (b.pressed && b.ok && this.ct >= Math.max(b.T - 0.08, b.pressAt)) this.catchBeat(h, f, b);
        else if (!b.pressed && this.ct > b.T + this.win) this.missBeat(h, f, b);
      } else {
        if (this.ct >= b.T) {
          const to = h.pos.clone().sub(f.pos).setY(0), d = to.length();
          let a = Math.atan2(to.x, to.z) - f.yaw;
          while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
          cue('foeHeavy', 0.8);
          if (h.alive && d < f.d.r + 2.0 && Math.abs(a) < 1.1) {
            this.host.hurtHero(Math.max(2, Math.round(5 * TUNE.enemyDmg * (isBoss(f) ? 1.2 : 1))), f.pos.clone(), f);
          }
          this.bi++;
          if (this.bi >= this.beats.length) {
            this.releaseFoe(f, 0); setFoeState(f, 'recover', 0.6); f.attacking = false; markCalm();
            this.stage = 'out'; this.camIn = false; this.camT = 0; return;
          }
        }
        const want = h.pos.clone().sub(f.pos).setY(0);
        if (want.length() > f.d.r + 1.2) { f.pos.addScaledVector(want.normalize(), 2.6 * rdt); this.host.clamp(f.pos, f.d.r); }
      }
      return;
    }
    if (this.stage === 'win' && this.t >= this.endT) this.release(h, 0);
    if (this.stage === 'out' && this.camK <= 0.001 && !this.camIn) this.finish();
  }
  private catchBeat(h: Hero, f: Foe, b: Beat) {
    b.res = 1; this.stats.chain.caught++;
    this.earlyWarnT = 0;
    const inn = this.u.clone().multiplyScalar(-1), at = h.pos.clone().addScaledVector(this.u, h.r + 0.55).setY(1.15);
    const side = V3(this.u.z, 0, -this.u.x);
    h.a.play(new Action('rel', 0.42, 0.3)); const a = h.a.act; if (a) a.t = 0.08;
    cue('parry', b.heavy ? 1.15 : 1.0, 1.0 + this.bi * 0.12);
    slashArc.clashCross(at, side, this.bi % 2 === 0 ? 0.55 : -0.55, b.heavy ? 'counter' : 'iai', 0.18, b.heavy ? 0.96 : 0.85);
    for (let i = 0; i < 8; i++) {
      addBlock(at.clone(), { size: i % 3 === 0 ? 0.13 : 0.09, v: V3((Math.random() - 0.5) * 6.0, 1.6 + Math.random() * 2.6, (Math.random() - 0.5) * 6.0), col: i % 2 === 0 ? 0xfff6dc : 0xebbc48, glow: true, bright: 1.44, life: 0.32, shrink: 0.35, drag: 2.0, grav: 6.5 });
    }
    shake((b.heavy ? 0.22 : 0.15) * TUNE.shake); this.host.camKick(inn, 0.06 * TUNE.shake / 2); this.host.vibrate('medium');
    this.hero0.addScaledVector(this.u, -0.18); this.foe0.addScaledVector(this.u, -0.18);
    this.host.clamp(this.hero0, h.r); this.host.clamp(this.foe0, f.d.r);
    this.bi++;
    if (this.bi >= this.beats.length) this.chainWin(h, f);
  }
  private missBeat(h: Hero, f: Foe, b: Beat) {
    this.setTeachSlow(0);
    b.res = -1; this.stats.chain.missed++; this.stats.last = 'chain miss';
    this.host.log('qte chain miss ' + (this.bi + 1) + '/' + this.beats.length);
    this.ui.hideAll();
    h.inv = 0; h.scriptPose = null; this.stage = 'tail'; this.camIn = false; this.camT = 0; this.cool = 5; this.host.inp.latch(false);
    this.host.hurtHero(Math.max(2, Math.round(5 * TUNE.enemyDmg * (isBoss(f) ? 1.2 : 1))), f.pos.clone(), f);
    this.bi++;
    if (this.bi >= this.beats.length) {
      this.releaseFoe(f, 0); setFoeState(f, 'recover', 0.6); f.attacking = false; markCalm(); this.stage = 'out';
    }
  }
  private chainWin(h: Hero, f: Foe) {
    this.setTeachSlow(0);
    this.stage = 'win'; this.stats.chain.full++; this.host.log('qte chain full ' + this.beats.length);
    this.stats.last = 'chain full'; this.endT = this.t + 0.55;
    this.ui.hideAll();
    const dir = this.u.clone();
    this.releaseFoe(f, 1.9); f.a.play(new Action('hurt', 1.0, 0.1, { power: 1.7 }));
    const act = new Action('rel', 0.5, 0.3); act.t = 0.16; h.a.play(act);
    const c = f.a.chest(), side = V3(dir.z, 0, -dir.x);
    slashArc.clashCross(c, side, 0.52, 'iai', 0.28, 1.22);
    slashArc.clashCross(c, side, -0.52, 'counter', 0.25, 1.10);
    for (let i = 0; i < 12; i++) {
      addBlock(c.clone(), { size: i % 3 === 0 ? 0.16 : 0.11, v: V3((Math.random() - 0.5) * 7.4, 1.8 + Math.random() * 3.4, (Math.random() - 0.5) * 7.4), col: i % 2 === 0 ? 0xebbc48 : 0xfff6dc, glow: true, bright: 1.46, life: 0.48, shrink: 0.3, drag: 1.8, grav: 7 });
    }
    for (let i = 0; i < 12; i++) {
      addBlock(c.clone(), { size: i % 3 === 0 ? 0.16 : 0.11, v: V3((Math.random() - 0.5) * 6.5, 1.4 + Math.random() * 3.0, (Math.random() - 0.5) * 6.5), col: i % 3 === 0 ? 0xd83224 : 0x9c1414, glow: false, life: 0.65, shrink: 0.25, drag: 1.6, grav: 9.0, floor: 0, spin: 10 });
    }
    voxDustPlume(f.pos, 7, { r: 0.6, spd: 2.6, up: 1.0, size: 0.22, life: 0.52, dir });
    this.host.splitScreen?.(0.58);
    this.pulseVictoryInk();
    cue('guardBreak', 1.1); cue('swishHeavy', 1.05); this.host.vibrate('heavy');
    const dmg = Math.round(TUNE.relDmg * 2.1 + (isBoss(f) ? f.maxHp * 0.08 : f.maxHp * 0.16));
    this.host.hitFoe(f, dmg, h.pos.clone(), { knock: 2.4, heavy: true, kind: 'clash' });
    popPix((f.st as string) === 'dead' ? '斩' : '破', f.a.head().add(V3(-0.45, 0.55, 0)), { tier: 'highlight', seal: true, life: 1.25 });
    this.host.feel(dir); this.dim(f);
    if ((f.st as string) !== 'dead') { setFoeState(f, 'stagger', 1.6); f.poise = f.d.poise; f.cd = Math.max(f.cd, 1.9); }
    slowmo(0.45, 0.25); this.host.camPunch(0.11); this.gain = true;
  }

  private dim(f: Foe) { const a = f.a as unknown as { flash: number }; a.flash = Math.min(a.flash, 0.3); }

  // ---------------------------------------------------------------- the end
  private releaseFoe(f: Foe, stagger: number) {
    if (f.st !== 'dead' && stagger > 0) { setFoeState(f, 'stagger', stagger); f.attacking = false; f.combo = 0; f.cd = Math.max(f.cd, stagger + 0.3); }
  }
  private release(h: Hero, inv: number) {
    h.scriptPose = null; h.inv = Math.min(h.inv, inv); this.stage = 'out'; this.camIn = false; this.camT = 0; this.cool = 5; this.hum = -1;
    this.host.inp.latch(false);
    if (this.gain) { this.gain = false; this.host.addIntent(); }
  }
  private finish() {
    this.setTeachSlow(0);
    this.mode = null; this.f = null; this.stage = 'run'; this.hum = -1; this.gain = false; this.ui.hideAll();
  }
  abort() {
    this.setTeachSlow(0);
    const h = this.host.hero();
    if (h && this.mode) { h.scriptPose = null; if (h.inv > 20) h.inv = 0; }
    if (this.f && this.f.st === 'stagger' && this.f.dur > 50) { setFoeState(this.f, 'move', 0); this.f.attacking = false; }
    if (this.mode) { this.camIn = false; this.camT = 0; this.host.inp.latch(false); }
    this.pend = null; this.finish(); if (FX.slowmo > 0 && FX.slowmoScale <= 0.2) FX.slowmo = 0;
  }
  holdFoe(f: Foe, dt: number) {
    void dt; f.vel.set(0, 0, 0); f.a.yaw = f.yaw; f.a.setRunning(false, 0, f.yaw, f.vel);
    if (this.mode === 'clash' && (this.stage === 'telegraph' || this.stage === 'run')) { const a = f.a.act; if (a) a.t = Math.max(0, a.at * a.dur - 0.02); }
  }

  // ---------------------------------------------------------------- the camera (closer dramatic side framing!)
  private chooseSide(mid: THREE.Vector3) {
    const n = V3(this.u.z, 0, -this.u.x); if (n.z < 0) n.multiplyScalar(-1);
    const things: Array<{ x: number; z: number; r: number }> = [];
    for (const o of this.host.solids()) if (o.on) things.push({ x: o.x, z: o.z, r: o.shape === 'circle' ? o.r : Math.max(o.hx, o.hz) });
    for (const f of this.host.foes()) if (f !== this.f && f.st !== 'dead') things.push({ x: f.pos.x, z: f.pos.z, r: f.d.r });
    const D = TUNE.qteCamD, score = (s: THREE.Vector3) => {
      const c = this.lookDir(s, 0.22); let bad = 0;
      if (!this.floorOk(mid.clone().addScaledVector(c, D))) bad += 10;
      if (!this.floorOk(mid.clone().addScaledVector(c, D * 0.5))) bad += 10;
      for (const o of things) {
        const along = (o.x - mid.x) * c.x + (o.z - mid.z) * c.z; if (along < 0.5 || along > D * 0.7) continue;
        if (Math.hypot(o.x - (mid.x + c.x * along), o.z - (mid.z + c.z * along)) < o.r + 0.9) bad += 1;
      }
      return bad;
    };
    const m = n.clone().multiplyScalar(-1), a = score(n), b = score(m);
    this.side.copy(b < a ? m : n);
    this.lift = Math.min(a, b) > 0 && Math.min(a, b) < 10 ? 1.4 : 0;
  }
  private lookDir(side: THREE.Vector3, back: number) {
    const c = side.clone().addScaledVector(this.u, -back).setY(0).normalize();
    if (c.z < 0.35) { const sx = c.x < 0 ? -1 : 1; c.set(sx * Math.sqrt(1 - 0.35 * 0.35), 0, 0.35); }
    return c;
  }
  private southWallZ() {
    const g = this.host.grid();
    return g ? Math.min(PLAY.z1, southFloorEdge(g)) : PLAY.z1;
  }
  private floorOk(p: THREE.Vector3) {
    const sz = this.southWallZ();
    if (p.x < PLAY.x0 + 0.6 || p.x > PLAY.x1 - 0.6 || p.z < PLAY.z0 + 0.6 || p.z > sz - 0.5) return false;
    const g = this.host.grid(); if (g && g.at(p.x, p.z) === OUT) return false;
    return true;
  }
  private camStep(rdt: number) {
    this.camT += rdt;
    if (this.mode && this.camIn) { this.camK = easeIn(Math.min(1, this.camT / 0.26)); this.camOut = this.camK; }
    else this.camK = Math.max(0, Math.min(1, this.camOut) * (1 - this.camT / 0.24));
    const h = this.host.hero(), f = this.f; if (!this.mode || !h || !f) return;
    const mid = h.pos.clone().add(f.pos).multiplyScalar(0.5), k = this.tension();
    if (this.mode === 'clash') {
      const D = Math.max(8.45, TUNE.qteCamD * 1.15) * (1 - 0.05 * k);
      const ride = this.stage === 'win' ? Math.min(1, Math.max(0, this.t - (this.endT - 0.4)) / 0.4) * 0.50 : 0;
      this.cBase.copy(mid).addScaledVector(this.lookDir(this.side, 0.16), D).addScaledVector(this.u, ride).setY(Math.max(2.85, TUNE.qteCamH + 0.55) + this.lift);
      this.cLook.copy(mid).addScaledVector(this.u, this.m * 0.22 + ride).setY(1.04); this.cFov = 34;
    } else {
      const D = Math.max(8.65, TUNE.qteCamD * 1.18) * (1 - 0.03 * this.bi) * (this.stage === 'win' ? 0.90 : 1);
      this.cBase.copy(mid).addScaledVector(this.lookDir(this.side, 0.22), D).setY(Math.max(2.95, TUNE.qteCamH + 0.65) + this.lift);
      this.cLook.copy(mid).setY(1.04); this.cFov = 34;
    }
    this.cBase.x = Math.max(PLAY.x0 + 0.8, Math.min(PLAY.x1 - 0.8, this.cBase.x));
    this.cBase.z = Math.max(PLAY.z0 + 0.8, Math.min(PLAY.z1 + 12, this.cBase.z));
    this.cBase.y = Math.max(2.25, this.cBase.y);
    const sz = this.southWallZ();
    if (this.cBase.z > sz - 0.9) {
      // Swing camera sideways INSIDE the south wall so the 2.38m wall never blocks the combatants
      const dx = this.cBase.x - this.cLook.x, dz = this.cBase.z - this.cLook.z;
      const dist = Math.max(5.5, Math.hypot(dx, dz));
      const maxZ = sz - 0.95;
      const roomDz = Math.max(0.25, maxZ - this.cLook.z);
      const needDx = Math.sqrt(Math.max(1, dist * dist - roomDz * roomDz));
      const sx = dx < 0 ? -1 : 1;
      const tryA = this.cLook.x + sx * needDx, tryB = this.cLook.x - sx * needDx;
      const clampedA = Math.max(PLAY.x0 + 0.9, Math.min(PLAY.x1 - 0.9, tryA));
      const clampedB = Math.max(PLAY.x0 + 0.9, Math.min(PLAY.x1 - 0.9, tryB));
      const pickX = Math.abs(clampedA - this.cLook.x) >= Math.abs(clampedB - this.cLook.x) ? clampedA : clampedB;
      if (Math.hypot(pickX - this.cLook.x, roomDz) >= 5.2) {
        this.cBase.x = pickX;
        this.cBase.z = this.cLook.z + roomDz;
      } else {
        const over = this.cBase.z - (sz - 0.9);
        this.cBase.y = Math.max(this.cBase.y, 3.8 + over * 0.45);
      }
    } else if (!this.floorOk(this.cBase)) {
      this.cBase.y += 1.8;
    }
  }
  cam(p: { base: THREE.Vector3; look: THREE.Vector3; fov: number }) {
    if (this.camK <= 0.001) return p;
    const e = this.camIn ? this.camK : this.camK * this.camK * (3 - 2 * this.camK), c = Math.min(1, e);
    p.base.lerp(this.cBase, e); p.look.lerp(this.cLook, c); p.fov += (this.cFov - p.fov) * c;
    return p;
  }

  // ---------------------------------------------------------------- the bot (smoke tests)
  private botT = 0;
  bot(b: Btn, rdt: number) {
    this.botT += rdt;
    let on = false;
    if (this.pend || this.stage === 'telegraph') on = false;
    else if (this.mode === 'clash' && this.stage === 'run') on = Math.floor(this.botT / 0.032) % 2 === 0;
    else if (this.mode === 'chain' && this.stage === 'run') {
      const bt = this.beats[this.bi];
      on = !!bt && !bt.pressed && Math.abs(this.ct - bt.T) < this.win * 0.5;
    }
    b.pressed = on && !b.down; b.down = on; b.held = on ? b.held + rdt : 0;
  }
  get state() {
    const b = this.mode === 'chain' ? this.beats[this.bi] : null;
    return {
      mode: this.mode, stage: this.stage, m: +this.m.toFixed(3), t: +this.t.toFixed(3),
      beat: this.bi, beats: this.beats.length,
      first: this.first, teachSlow: +this.teachSlowK.toFixed(2),
      toBeat: b && !b.pressed ? +(b.T - this.ct).toFixed(3) : null,
      camK: +this.camK.toFixed(3), stats: this.stats,
    };
  }
}
