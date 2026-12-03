// QTE 三种：拼刀（高张力连点角力+敌方发力波）、连环接刀（双刃对撞变速节奏接招）、听弦断箭（子弹时间斩箭弹反）。
// act-246 深度体验重做：
//   1. 全 QTE 加入 0.36~0.42s「短暂预兆前摇」（stage='telegraph'）：镜头先推入 + 轻慢动作 + 刀尖/箭簇寒光一闪 + 顶部像素预警字，不再突兀跳脸；
//   2. 连环接刀加入多套「变速节奏谱」（快-快-停顿重劈 / 慢蓄-急双斩 / 四拍变奏）：停顿拍敌刃先缓蓄泛赤金、后段猛冲撞心，3D 动作与像素轨同步变速；
//   3. 拼刀重做为真正有压力的角力：提高敌方回推、加入两次「敌方发力反扑波」（红光震条 ×1.48 回压）+ 力条金线优势门槛（未过门槛仅震开、被压退真吃伤）；
//   4. 新增高光 QTE「听弦 · 断箭」：冷箭/齐射箭群直袭主角时切入黑泽明微墨子弹时间，侧推低机位按拍凌空劈反单箭/连箭，断木飞屑+炽金箭原路穿敌！
//   5. 全特效光度对齐普攻基准（1.20~1.52），实心体素尘土/血块/断箭唱主角，克制不光污染。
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
import { voxDustPlume, voxSnappedArrow } from './pixGroundFx';
import { actKey, actPad, isTouchLayout } from './pad';
import { msg, t as localize } from './i18n';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { PLAY } from '../scenes/props';
import { OUT, type FloorGrid } from '../asm/roomShape';
import { isBoss, dropTeles, setFoeState, markCalm, hiddenFoe, Arrow, Talisman, type Foe } from './enemy';
import { movesOf } from './animCatalog';
import { TUNE } from './tune';
import { profileStorage } from '../../platform/crazygames';
import { makeCanvas } from '../../platform/index';
import type { Solid } from './solids';
import type { Hero } from './hero';
import type { Input, Btn } from './input';
import type { ActHud } from './hud';

export type QteKind = 'clash' | 'chain' | 'arrow';
/** what the duel needs from the show (show.ts builds it; its fields are private, the closures reach them) */
export interface DuelHost {
  L: UiLayer; hud: () => ActHud; inp: Input;
  hero(): Hero | undefined; foes(): Foe[]; grid(): FloorGrid | null;
  /** live projectiles in the arena (used by Bullet-Time Arrow Deflect QTE) */
  arrows?(): Arrow[];
  /** spawn a live enemy arrow (used when __dh.qte('arrow') is forced with no arrows in flight) */
  spawnArrow?(p: THREE.Vector3, yaw: number, dmg: number, speed?: number): Arrow;
  /** reflect an arrow cleanly toward foes (boosted = high-speed piercing golden return shot) */
  deflectArrow?(a: Arrow, yaw: number, boosted?: boolean): void;
  /** a fight is on and nothing else owns the moment (not the prologue, not 不见刀's ring, not the cards…); forced = __dh.qte (the yard too) */
  canRun(forced?: boolean): boolean;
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
const CHAIN_BOSS: Record<string, { atk: string; p2?: boolean; combo?: number; moves: Move[] }> = {
  hj_boss: { atk: 'sweep', p2: true, moves: [['hjSweep', 0.56], ['hjThrust', 0.5], ['hjSweep', 0.56]] },
  ly_boss: { atk: 'sweep', p2: true, moves: [['axeSweep', 0.62, { dist: 0.4 }], ['axeSweep', 0.62, { dist: 0.4 }], ['axeChop', 0.55]] },
  xp_boss: { atk: 'snip', p2: true, moves: [['snip', 0.6], ['snip', 0.6], ['snip', 0.6]] },
  cx_boss: { atk: 'cut', combo: 2, moves: [['attack', 0.5, { atk: 'cut', dist: 0.4 }], ['attack', 0.5, { atk: 'cut', dist: 0.4 }], ['attack', 0.5, { atk: 'cut', dist: 0.4 }]] },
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
/** Varied rhythmic patterns for Chain Parry (fast-fast-delayed heavy / delayed-double rush / 4-beat syncopated boss!) */
const CHAIN_PATTERNS_3: PatternStep[][] = [
  [{ gap: 0.72, curve: 'lin' }, { gap: 0.50, curve: 'rush' }, { gap: 0.96, curve: 'delay', heavy: true }],
  [{ gap: 0.90, curve: 'delay', heavy: true }, { gap: 0.50, curve: 'rush' }, { gap: 0.48, curve: 'rush' }],
  [{ gap: 0.62, curve: 'rush' }, { gap: 0.92, curve: 'delay', heavy: true }, { gap: 0.52, curve: 'rush' }],
];
const CHAIN_PATTERNS_4: PatternStep[][] = [
  [{ gap: 0.66, curve: 'lin' }, { gap: 0.46, curve: 'rush' }, { gap: 0.98, curve: 'delay', heavy: true }, { gap: 0.50, curve: 'rush' }],
  [{ gap: 0.88, curve: 'delay', heavy: true }, { gap: 0.48, curve: 'rush' }, { gap: 0.46, curve: 'rush' }, { gap: 0.94, curve: 'delay', heavy: true }],
];

/** Map linear beat progress `k` (0..1) through the beat's tempo curve so delay-beats visibly pause & snap! */
function tempoProgress(k: number, curve: TempoCurve): number {
  const u = Math.max(0, Math.min(1, k));
  if (curve === 'rush') return Math.pow(u, 0.82);
  if (curve === 'delay') {
    // Smooth windup to 0.54, tense hesitation hold around 0.54..0.64, then fierce snap to 1.0!
    if (u < 0.36) return (u / 0.36) * 0.54;
    if (u < 0.72) return 0.54 + ((u - 0.36) / 0.36) * 0.10;
    const w = (u - 0.72) / 0.28;
    return 0.64 + 0.36 * (w * w);
  }
  return u;
}

const TELE_DUR_MELEE = 0.42;
const TELE_DUR_ARROW = 0.36;
const CLASH_WIN_LINE = 0.28;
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

/** Draw a crisp integer-pixel diamond (pure fillRect scanlines, zero anti-aliased polygon blur). */
function drawPixDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, rim: string, hi?: string) {
  cx = Math.round(cx); cy = Math.round(cy); r = Math.max(2, Math.round(r));
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    const span = (r + 1) - Math.abs(dy);
    g.fillStyle = '#0e090c';
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -r; dy <= r; dy++) {
    const span = r - Math.abs(dy);
    g.fillStyle = rim;
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
  for (let dy = -(r - 1); dy <= r - 1; dy++) {
    const span = (r - 1) - Math.abs(dy);
    g.fillStyle = hi && dy <= -Math.floor(r * 0.25) ? hi : fill;
    g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
  }
}

/** Draw a crisp pixel-art horizontal Han sword rushing toward the collision diamond (dir=+1 hero steel-gold, dir=-1 foe crimson). */
function drawPixSword(g: CanvasRenderingContext2D, tipX: number, cy: number, len: number, dir: 1 | -1, isHero: boolean, glow: boolean, holdAmber = false) {
  tipX = Math.round(tipX); cy = Math.round(cy); len = Math.max(24, Math.round(len));
  const xStart = dir === 1 ? tipX - len : tipX;
  const bladeLen = len - 11;
  const bx = dir === 1 ? xStart + 11 : tipX + 3;
  const guardX = dir === 1 ? xStart + 9 : xStart + len - 11;
  const hiltX = dir === 1 ? xStart + 3 : xStart + len - 9;
  const ringX = dir === 1 ? xStart : xStart + len - 3;

  // 1. Ink silhouette outline
  g.fillStyle = '#0e070a';
  g.fillRect(xStart - 1, cy - 3, len + 2, 7);
  g.fillRect(guardX - 1, cy - 5, 4, 11);

  // 2. Blade body + sharp pixel bevel tip
  const edgeCol = glow ? '#ffffff' : holdAmber ? '#ffe694' : isHero ? '#f4f8ff' : '#ff9886';
  const bodyCol = holdAmber ? '#e89634' : isHero ? '#9ab0ca' : '#d82820';
  const shadeCol = holdAmber ? '#8a3e16' : isHero ? '#52627a' : '#7c1210';
  const bLen = Math.max(8, bladeLen - 3);
  g.fillStyle = edgeCol; g.fillRect(bx, cy - 2, bLen, 2);
  g.fillStyle = bodyCol; g.fillRect(bx, cy, bLen, 1);
  g.fillStyle = shadeCol; g.fillRect(bx, cy + 1, bLen, 2);
  if (dir === 1) {
    g.fillStyle = edgeCol; g.fillRect(tipX - 3, cy - 2, 2, 2); g.fillRect(tipX - 1, cy - 1, 2, 2);
    g.fillStyle = bodyCol; g.fillRect(tipX - 3, cy, 2, 2);
  } else {
    g.fillStyle = edgeCol; g.fillRect(tipX + 1, cy - 2, 2, 2); g.fillRect(tipX - 1, cy - 1, 2, 2);
    g.fillStyle = bodyCol; g.fillRect(tipX + 1, cy, 2, 2);
  }

  // 3. Crossguard, wrapped hilt, and ring pommel
  g.fillStyle = isHero ? '#f2c858' : '#a8261e';
  g.fillRect(guardX, cy - 4, 2, 9);
  g.fillStyle = isHero ? '#fff2b0' : '#ff7a64';
  g.fillRect(guardX, cy - 4, 2, 2);
  g.fillStyle = isHero ? '#9c241e' : '#3a2224';
  g.fillRect(hiltX, cy - 1, 6, 3);
  g.fillStyle = isHero ? '#e2ae42' : '#584a50';
  g.fillRect(ringX, cy - 2, 3, 5);
  g.fillStyle = '#140c10';
  g.fillRect(ringX + 1, cy - 1, 1, 3);
}

/** Draw a crisp pixel-art feathered arrow flying leftward toward the center blade diamond. */
function drawPixArrow(g: CanvasRenderingContext2D, tipX: number, cy: number, len: number, glow: boolean) {
  tipX = Math.round(tipX); cy = Math.round(cy); len = Math.max(26, Math.round(len));
  // Ink outline
  g.fillStyle = '#0e070a';
  g.fillRect(tipX - 2, cy - 2, len + 4, 5);
  g.fillRect(tipX + len - 9, cy - 4, 9, 9);
  // Broad steel arrowhead pointing left
  g.fillStyle = glow ? '#ffffff' : '#e6eef8';
  g.fillRect(tipX, cy - 1, 5, 3);
  g.fillRect(tipX + 3, cy - 2, 3, 5);
  g.fillStyle = '#808ca0';
  g.fillRect(tipX + 3, cy + 1, 3, 2);
  // Wooden shaft
  g.fillStyle = '#b48852';
  g.fillRect(tipX + 6, cy - 1, len - 13, 2);
  g.fillStyle = '#6e4c28';
  g.fillRect(tipX + 6, cy + 1, len - 13, 1);
  // Crisp ivory-white pixel fletching feathers at tail
  const fx = tipX + len - 8;
  g.fillStyle = glow ? '#fff8d4' : '#f2eadc';
  g.fillRect(fx, cy - 3, 6, 2);
  g.fillRect(fx, cy + 2, 6, 2);
  g.fillStyle = '#c83424';
  g.fillRect(fx - 1, cy - 1, 2, 3);
}

class DuelUi {
  private clashP: PixPlane | null = null;
  private tapP: PixPlane | null = null;
  private chainP: PixPlane | null = null;
  private teleP: PixPlane | null = null;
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

  press() { this.tapFlash = 1; }

  /** Brief crisp pixel-art telegraph banner during QTE lead-in (0.36~0.42s before live input window). */
  showTelegraph(cx: number, cy: number, scale: number, k: number, title: string, sub: string, accent: string, dt: number) {
    this.t += dt;
    this.paintT += dt;
    const W = 256, H = 72;
    const p = this.teleP = this.ensurePlane(this.teleP, W, H);
    if (this.paintT >= 0.025 || !p.mesh.visible) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);
      const slide = Math.round((1 - Math.min(1, k * 2.6)) * 14);
      const rw = Math.round((W - 24) * Math.min(1, k * 3.0));
      const rx = Math.round((W - rw) / 2);
      g.fillStyle = 'rgba(12, 9, 14, 0.86)';
      g.fillRect(rx, 6, rw, 54);
      g.fillStyle = accent;
      g.fillRect(rx, 6, rw, 2);
      g.fillRect(rx, 58, rw, 2);
      const progW = Math.round(rw * Math.min(1, k));
      g.fillStyle = '#fff4c4';
      g.fillRect(rx, 56, progW, 2);
      drawPixBold(g, title, W / 2 - slide, 24, 1, { topCol: '#fffaf0', botCol: accent, outline: '#12080a', shadowCol: '#090406', shadowDepth: 2, eightWay: true, slant: 0.20 });
      if (sub) {
        drawPixBold(g, sub, W / 2, 44, 1, { topCol: '#e4dac8', botCol: '#b0a490', outline: '#0e080c', shadowDepth: 0 });
      }
      p.tex.needsUpdate = true;
    }
    this.placePlane(p, cx, cy, Math.round(W * scale), Math.round(H * scale));
    if (this.clashP) this.clashP.mesh.visible = false;
    if (this.chainP) this.chainP.mesh.visible = false;
    if (this.tapP) this.tapP.mesh.visible = false;
  }

  /** Pure pixel-art forged-iron Clash Tug-of-War bar with win-threshold notch & enemy surge alert. */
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
    if (this.teleP) this.teleP.mesh.visible = false;
    const W = 256, H = 74;
    const p = this.clashP = this.ensurePlane(this.clashP, W, H);
    const shouldPaint = this.paintT >= 0.025 || this.tapFlash > 0.85 || surging || !p.mesh.visible;
    if (shouldPaint) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);

      // 1. Title directly above bar — turns fiery crimson-gold during Enemy Surge!
      const topC = surging ? '#fff0d8' : this.tapFlash > 0.35 ? '#ffffff' : '#fff8cc';
      const botC = surging ? '#ff5c42' : this.tapFlash > 0.35 ? '#ffe078' : '#e8b648';
      const titleJx = surging ? Math.round(Math.sin(this.t * 68) * 2) : 0;
      drawPixBold(g, title, W / 2 + titleJx, 18, 1, { topCol: topC, botCol: botC, outline: '#12080a', shadowCol: '#090406', shadowDepth: 1, eightWay: true, slant: 0.22 });

      // 2. Forged obsidian-iron clash bar trough
      const bx = 22, by = 41, bw = W - 44, bh = 16;
      const joltY = this.tapFlash > 0.4 ? -1 : 0;
      g.fillStyle = '#0c090e';
      g.fillRect(bx - 4, by - 3 + joltY, bw + 8, bh + 6);
      g.fillStyle = surging ? '#b83226' : '#4c5260';
      g.fillRect(bx - 2, by - 2 + joltY, bw + 4, bh + 4);
      g.fillStyle = surging ? '#ff7c64' : '#788092';
      g.fillRect(bx - 2, by - 2 + joltY, bw + 4, 2);
      for (const ex of [bx - 7, bx + bw + 1]) {
        g.fillStyle = '#0c090e'; g.fillRect(ex - 1, by - 5 + joltY, 8, bh + 10);
        g.fillStyle = '#404552'; g.fillRect(ex, by - 4 + joltY, 6, bh + 8);
        g.fillStyle = '#808898'; g.fillRect(ex, by - 4 + joltY, 6, 2);
        g.fillStyle = '#e2b24e'; g.fillRect(ex + 2, by + 2 + joltY, 2, 2); g.fillRect(ex + 2, by + bh - 4 + joltY, 2, 2);
      }
      g.fillStyle = '#120e16';
      g.fillRect(bx, by + joltY, bw, bh);

      // 3. Left (steel-gold) vs Right (cinnabar-crimson) dual fill colliding at markerX
      const side = herLeft ? 1 : -1;
      const frac = Math.max(0.06, Math.min(0.94, 0.5 + m * 0.44 * side));
      const tremor = Math.round(Math.sin(this.t * 58) * (1 + tension * 1.6 + (surging ? 1.5 : 0)));
      const mx = Math.max(bx + 8, Math.min(bx + bw - 8, Math.round(bx + bw * frac) + tremor));
      const leftW = Math.max(0, mx - bx);
      const rightW = Math.max(0, bx + bw - mx);

      const paintHalf = (x: number, w: number, isHero: boolean) => {
        if (w <= 0) return;
        const hi = isHero ? (this.tapFlash > 0.35 ? '#ffffff' : '#fff2b0') : (surging ? '#ffd0b8' : '#ff8a72');
        const mid = isHero ? '#e6b446' : (surging ? '#f23624' : '#dc2c22');
        const lo = isHero ? '#9a681c' : '#801412';
        g.fillStyle = hi; g.fillRect(x, by + 2 + joltY, w, 3);
        g.fillStyle = mid; g.fillRect(x, by + 5 + joltY, w, 6);
        g.fillStyle = lo; g.fillRect(x, by + 11 + joltY, w, 3);
        g.fillStyle = 'rgba(12, 8, 12, 0.24)';
        for (let sx = x + 10; sx < x + w - 4; sx += 12) g.fillRect(sx, by + 2 + joltY, 1, 12);
      };
      paintHalf(bx, leftW, herLeft);
      paintHalf(mx, rightW, !herLeft);

      // 3.5 Golden Victory Threshold Notch (`m = +0.28`): player clearly sees how far they must push to win!
      const winFrac = 0.5 + CLASH_WIN_LINE * 0.44 * side;
      const wx = Math.round(bx + bw * winFrac);
      const passedWin = m >= CLASH_WIN_LINE;
      g.fillStyle = '#0c090e';
      g.fillRect(wx - 2, by - 5 + joltY, 5, bh + 10);
      g.fillStyle = passedWin ? '#fff8cc' : '#e6b84c';
      g.fillRect(wx - 1, by - 4 + joltY, 3, bh + 8);

      // 4. Center pixel collision diamond + flying sparks
      const dR = this.tapFlash > 0.35 ? 10 : 8;
      const dY = by + Math.floor(bh / 2) + joltY;
      drawPixDiamond(g, mx, dY, dR, surging ? '#ff7c48' : '#ffd858', '#fff8d4', '#ffffff');
      const spPhase = Math.floor(this.t * 20);
      const spOffsets: Array<[number, number, string]> = [
        [-7 - (spPhase % 4), -11 - (spPhase % 3), '#fff8c8'],
        [6 + ((spPhase + 1) % 4), -10 - ((spPhase + 2) % 3), '#ffae38'],
        [-5 - ((spPhase + 2) % 3), 10 + (spPhase % 3), '#ff6c38'],
        [7 + (spPhase % 3), 9 + ((spPhase + 1) % 3), '#fff4b0'],
      ];
      for (const [ox, oy, col] of spOffsets) {
        g.fillStyle = col;
        g.fillRect(mx + ox, dY + oy, 2, 2);
      }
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
        const ir = 5 + (this.tapFlash > 0.2 ? 2 : 0);
        g.fillStyle = 'rgba(255, 224, 122, 0.22)';
        g.fillRect(cx0 - ir, cy0 - ir, ir * 2, ir * 2);
        g.fillStyle = cCol;
        g.fillRect(cx0 - ir, cy0 - ir, ir * 2, 2);
        g.fillRect(cx0 - ir, cy0 + ir - 2, ir * 2, 2);
        g.fillRect(cx0 - ir, cy0 - ir, 2, ir * 2);
        g.fillRect(cx0 + ir - 2, cy0 - ir, 2, ir * 2);
        tp.tex.needsUpdate = true;
      }
      const trSz = Math.round(54 * scale);
      this.placePlane(tp, Math.min(this.L.w - 64 * scale, this.L.w * 0.85), Math.max(84 * scale, this.L.h * 0.34), trSz, trSz);
    } else if (this.tapP) {
      this.tapP.mesh.visible = false;
    }
  }

  /** Pure pixel-art Dual-Blade Collision Track for Chain Parry (with delay-feint amber shimmer) OR Arrow Deflect track! */
  showTrack(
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
    isArrow: boolean,
    keyHint: string,
    dt: number,
    showTouchRipple: boolean,
  ) {
    this.t += dt;
    this.tapFlash = Math.max(0, this.tapFlash - dt * 6.5);
    this.paintT += dt;
    if (this.teleP) this.teleP.mesh.visible = false;
    const W = 256, H = 96;
    const p = this.chainP = this.ensurePlane(this.chainP, W, H);
    const shouldPaint = this.paintT >= 0.025 || hot || earlyWarn || holdCue || !p.mesh.visible;
    if (shouldPaint) {
      this.paintT = 0;
      const g = p.ctx;
      g.clearRect(0, 0, W, H);

      // 1. Top row: N crisp pixel diamond notches
      const gap = 22;
      const startX = W / 2 - ((n - 1) * gap) / 2;
      const notchY = 14;
      for (let i = 0; i < n; i++) {
        const nx = Math.round(startX + i * gap);
        const st = res[i] ?? 0;
        if (st > 0) drawPixDiamond(g, nx, notchY, 7, '#e8b642', '#fff4b8', '#ffffff');
        else if (st < 0) drawPixDiamond(g, nx, notchY, 6, '#8a1e1a', '#d85044');
        else if (i === cur) drawPixDiamond(g, nx, notchY, hot ? 8 : 7, hot ? '#ffffff' : holdCue ? '#f2a43c' : '#ffe694', '#ffffff', '#ffffff');
        else drawPixDiamond(g, nx, notchY, 6, '#343846', '#6c7488');
      }

      // 2. Horizontal forged-iron Collision Track
      const tx = 18, ty = 34, tw = W - 36, th = 16;
      const midX = Math.round(W / 2), midY = ty + Math.floor(th / 2);
      g.fillStyle = '#0c090e'; g.fillRect(tx - 3, ty - 2, tw + 6, th + 4);
      g.fillStyle = hot ? '#c8a654' : holdCue ? '#c47834' : '#4a505e'; g.fillRect(tx - 1, ty - 1, tw + 2, th + 2);
      g.fillStyle = '#14111a'; g.fillRect(tx, ty, tw, th);
      g.fillStyle = 'rgba(255, 224, 132, 0.35)';
      g.fillRect(midX, ty, 1, th);

      const clamped = Math.max(0, Math.min(1.04, prog));
      const travel = (tw / 2) - 10;
      if (isArrow) {
        // Left: Hero's waiting steel blade poised at center; Right: Pixel feathered arrow gliding steadily into the diamond!
        drawPixSword(g, midX - 6, midY, 54, 1, true, hot);
        const arrowTip = Math.round(tx + tw - 8 - travel * clamped);
        drawPixArrow(g, arrowTip, midY, 44, hot);
      } else {
        const swordLen = 58;
        const leftTip = Math.round(tx + 10 + travel * clamped);
        const rightTip = Math.round(tx + tw - 10 - travel * clamped);
        drawPixSword(g, leftTip, midY, swordLen, 1, true, hot);
        drawPixSword(g, rightTip, midY, swordLen, -1, false, hot, holdCue);
      }

      // Center collision diamond
      if (hot) {
        g.fillStyle = '#fff8c0';
        g.fillRect(midX - 1, midY - 12, 3, 25);
        g.fillRect(midX - 12, midY - 1, 25, 3);
        g.fillStyle = '#ffffff';
        g.fillRect(midX, midY - 9, 1, 19);
        g.fillRect(midX - 9, midY, 19, 1);
        drawPixDiamond(g, midX, midY, 8, '#ffe668', '#ffffff', '#ffffff');
      } else {
        drawPixDiamond(g, midX, midY, 5, holdCue ? '#8a4c22' : '#6a5834', holdCue ? '#f2a848' : '#d8b260', '#fff0b0');
      }

      // 3. Bottom single-word callout
      if (earlyWarn) {
        const jx = Math.round(Math.sin(this.t * 64) * 3);
        drawPixBold(g, '太早', midX + jx, 73, 1, { topCol: '#ffd8cc', botCol: '#f07864', outline: '#180608', shadowCol: '#0a0304', shadowDepth: 1, eightWay: true });
      } else if (hot) {
        drawPixBold(g, isArrow ? '斩!' : '接!', midX, 74, 1, { topCol: '#ffffff', botCol: '#ffd858', outline: '#180806', shadowCol: '#8a2214', shadowDepth: 2, eightWay: true, slant: 0.24 });
      } else if (holdCue) {
        drawPixBold(g, '蓄势...', midX, 73, 1, { topCol: '#ffe8b8', botCol: '#e89640', outline: '#140908', shadowDepth: 1 });
      } else if (keyHint) {
        drawPixBold(g, keyHint, midX, 73, 1, { topCol: '#e4dac2', botCol: '#b6a88c', outline: '#120c10', shadowDepth: 0 });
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
        const cx0 = TW / 2, cy0 = TH / 2, br = 14;
        g.fillStyle = '#fff8c8';
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const px = cx0 + sx * br, py = cy0 + sy * br;
          g.fillRect(sx < 0 ? px : px - 5, py, 5, 2);
          g.fillRect(px, sy < 0 ? py : py - 5, 2, 5);
        }
        drawPixDiamond(g, cx0, cy0, 6, '#ffe468', '#ffffff', '#ffffff');
        tp.tex.needsUpdate = true;
      }
      const trSz = Math.round(52 * scale);
      this.placePlane(tp, Math.min(this.L.w - 64 * scale, this.L.w * 0.85), Math.max(84 * scale, this.L.h * 0.34), trSz, trSz);
    } else if (this.tapP) {
      this.tapP.mesh.visible = false;
    }
  }

  hideAll() {
    if (this.clashP) this.clashP.mesh.visible = false;
    if (this.tapP) this.tapP.mesh.visible = false;
    if (this.chainP) this.chainP.mesh.visible = false;
    if (this.teleP) this.teleP.mesh.visible = false;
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
  arrow?: Arrow;
  arrowStartPos?: THREE.Vector3;
}

export class Duel {
  /** the QTE running (null = none); 'tail' = a string went on after a miss, she is free again */
  mode: QteKind | null = null;
  private f: Foe | null = null; private pend: { f: Foe | null; kind: QteKind; force: boolean; arrows?: Arrow[] } | null = null;
  private stage: 'telegraph' | 'run' | 'win' | 'lose' | 'tail' | 'out' = 'run'; private t = 0; private endT = 0;
  private teleDur = TELE_DUR_MELEE;
  private ui: DuelUi; private cool = 0; private arrowCool = 0; private arrowRoomN = 0;
  // the clash
  private m = 0; private presses = 0; private dur = 2.35; private first = false; private pushKick = 0;
  private surgeIdx = 0;
  private hero0 = V3(); private foe0 = V3(); private u = V3(0, 0, 1); private contact = V3(); private sparkT = 0; private dustT = 0; private downT = 0;
  // the chain / arrow beats
  private beats: Beat[] = []; private bi = 0; private ct = 0; private win = 0.185; private earlyWarnT = 0;
  private arrowList: Arrow[] = []; private arrowTrailT = 0; private savedInk = 0;
  // the camera: the framing (base / look / fov) and how much of it is in the view (0..1, eased)
  private camK = 0; private camT = 0; private camIn = true; private camOut = 0; private side = V3(1, 0, 0); private gain = false; private lift = 0;
  private cBase = V3(); private cLook = V3(); private cFov = 33;
  /** what the duel did (__dh.qteStats()) */
  stats = {
    clash: { n: 0, win: 0, draw: 0, lose: 0, presses: 0, rate: 0 },
    chain: { n: 0, full: 0, caught: 0, missed: 0 },
    arrow: { n: 0, full: 0, caught: 0, missed: 0 },
    last: '',
  };
  constructor(private host: DuelHost) { this.ui = new DuelUi(host.L); }

  get on() { return this.mode != null || this.pend != null; }
  /** she is the duel's: her buttons do nothing else, she does not walk */
  get locks() { return this.pend != null || (this.mode != null && (this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'win')); }
  /** nothing else hurts her while she is held (a stray bolt, a second foe) */
  get shields() { return this.pend != null || (this.mode != null && (this.stage === 'telegraph' || this.stage === 'run')); }
  /** the foe the duel moves itself this frame (show.ts skips its AI) */
  holds(f: Foe) { return (this.pend?.f === f) || (this.f === f && this.mode != null && (this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'tail')); }
  /** true while Bullet-Time Arrow Deflect owns the projectiles so show.ts skips advancing them */
  holdsArrow(a: Arrow) { return this.mode === 'arrow' && (this.stage === 'telegraph' || this.stage === 'run') && this.arrowList.includes(a); }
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
  newRoom() { this.abort(); this.roomN = 0; this.arrowRoomN = 0; this.cool = 0; this.arrowCool = 0; }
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
      const foeOk = p.kind === 'arrow' || (!!p.f && p.f.st !== 'dead');
      if (foeOk && this.host.hero()?.alive && this.host.canRun(p.force)) {
        this.forced = p.force;
        this.begin(p.f, p.kind, p.arrows);
      }
    }
  }
  /** __dh.qte(kind): trigger clash / chain / arrow immediately for testing & demos */
  force(kind: QteKind = 'clash') {
    const h = this.host.hero(); if (!h || this.on) return false;
    if (kind === 'arrow') {
      const fwd = h.a.fwd();
      const incoming = (this.host.arrows?.() ?? []).filter(a => !a.dead && !a.friendly && !(a instanceof Talisman));
      let arrs = incoming.slice(0, 3);
      if (!arrs.length && this.host.spawnArrow) {
        const yaw = Math.atan2(-fwd.x, -fwd.z);
        const side = V3(fwd.z, 0, -fwd.x);
        const p1 = h.pos.clone().addScaledVector(fwd, 4.6).setY(1.22);
        const p2 = h.pos.clone().addScaledVector(fwd, 6.2).addScaledVector(side, 0.25).setY(1.26);
        arrs = [this.host.spawnArrow(p1, yaw, 8, 14), this.host.spawnArrow(p2, yaw, 8, 14)];
      }
      if (!arrs.length) return false;
      this.pend = { f: null, kind: 'arrow', force: true, arrows: arrs };
      return true;
    }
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
      else if (!isBoss(f) && f.combo > 0 && CLASH_ATK.has(f.atk)) go = Math.random() < 0.75;
      if (go) { this.pend = { f, kind: 'chain', force: false }; return; }
    }
  }
  /** Highlight Bullet-Time Arrow Deflect trigger: strictly rate-limited (1x/room, 15s CD) when crisp arrows streak directly at a grounded heroine. */
  private watchArrows() {
    if (this.on || this.cool > 0 || this.arrowCool > 0 || !this.host.arrows) return;
    const h = this.host.hero(); if (!h || !h.alive || !this.host.canRun()) return;
    if (h.y > 0.05 || h.dodgeWin || !/^(free|k[1-5]|charge|noto)$/.test(h.st)) return;
    const hasBoss = this.host.foes().some(f => f.st !== 'dead' && isBoss(f));
    if (this.arrowRoomN >= (hasBoss ? 2 : 1)) return;
    const danger: Array<{ a: Arrow; d: number }> = [];
    for (const a of this.host.arrows()) {
      if (a.dead || a.friendly || a instanceof Talisman) continue;
      const toH = h.pos.clone().sub(a.p).setY(0), dist = toH.length();
      if (dist < 2.4 || dist > 6.4) continue;
      const vn = a.v.clone().setY(0); if (vn.lengthSq() < 1) continue;
      vn.normalize();
      if (vn.dot(toH.multiplyScalar(1 / dist)) < 0.84) continue;
      danger.push({ a, d: dist });
    }
    if (!danger.length) return;
    danger.sort((x, y) => x.d - y.d);
    // Only trigger once the nearest arrow enters the dramatic 2.8m..5.0m killzone!
    if (danger[0].d > 5.0 || danger[0].d < 2.6) return;
    this.pend = { f: null, kind: 'arrow', force: false, arrows: danger.slice(0, 3).map(x => x.a) };
  }

  // ---------------------------------------------------------------- every frame
  private lastDown = false; private forced = false; private roomN = 0;
  private edge(A: Btn, J?: Btn) {
    const now = A.down || !!J?.down;
    const e = now && !this.lastDown;
    this.lastDown = now;
    return e;
  }
  frame(rdt: number) {
    this.cool = Math.max(0, this.cool - rdt);
    this.arrowCool = Math.max(0, this.arrowCool - rdt);
    this.flush();
    if (!this.mode) {
      this.lastDown = this.host.inp.b.attack.down || this.host.inp.b.jump.down;
      this.watchChains();
      if (!this.pend) this.watchArrows();
      this.camStep(rdt);
      return;
    }
    const h = this.host.hero(), f = this.f;
    const held = this.stage === 'telegraph' || this.stage === 'run' || this.stage === 'tail';
    const foeLost = this.mode !== 'arrow' && held && (!f || f.st === 'dead' || !this.host.foes().includes(f));
    if (!h || !h.alive || foeLost || (!this.host.canRun(this.forced) && this.stage !== 'out')) {
      this.abort(); this.camStep(rdt); return;
    }
    this.t += rdt;
    if (this.stage === 'telegraph' || this.stage === 'run') markCalm();
    if (this.mode === 'clash') this.clashFrame(rdt, h, f!);
    else if (this.mode === 'chain') this.chainFrame(rdt, h, f!);
    else this.arrowFrame(rdt, h);
    this.camStep(rdt);
  }

  private begin(f: Foe | null, kind: QteKind, arrows?: Arrow[]) {
    const h = this.host.hero()!;
    this.mode = kind; this.f = f; this.stage = 'telegraph'; this.t = 0; this.camT = 0; this.camIn = true;
    this.first = this.firstTime(kind);
    this.teleDur = kind === 'arrow' ? TELE_DUR_ARROW : TELE_DUR_MELEE;
    if (kind === 'clash' && f) f.mem.qClash = (f.mem.qClash ?? 0) + 1;
    else if (kind === 'chain' && f) f.mem.qChain = (f.mem.qChain ?? 0) + 1;
    else if (kind === 'arrow') { this.arrowRoomN++; this.arrowCool = 15; }
    if (f && !isBoss(f)) this.roomN++;
    this.seen(kind); this.lastDown = this.host.inp.b.attack.down || this.host.inp.b.jump.down;
    this.host.log('qte ' + kind + (f ? ' ' + f.kind + (f.elite ? ' elite ' : ' ') + f.atk : ' volley:' + (arrows?.length ?? 0)));
    h.forceFree(); h.parryT = 0; h.iaiBonus = false; h.clearInput(); h.inv = 30;
    if (f) {
      dropTeles(f); f.vel.set(0, 0, 0); f.lunge = null; f.attacking = true; setFoeState(f, 'stagger', 99);
      const d = h.pos.clone().sub(f.pos).setY(0); if (d.lengthSq() < 1e-4) d.set(0, 0, 1); d.normalize();
      this.u.copy(d).multiplyScalar(-1);
      this.chooseSide(h.pos.clone().add(f.pos).multiplyScalar(0.5));
    } else if (arrows?.length) {
      const a0 = arrows[0];
      const d = a0.p.clone().sub(h.pos).setY(0); if (d.lengthSq() < 1e-4) d.copy(h.a.fwd()); d.normalize();
      this.u.copy(d);
      this.chooseSide(h.pos.clone().addScaledVector(this.u, 1.8));
    }
    if (kind === 'clash') this.prepClash(h, f!);
    else if (kind === 'chain') this.prepChain(h, f!);
    else this.prepArrow(h, arrows ?? []);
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
    this.m = 0; this.presses = 0; this.pushKick = 0; this.surgeIdx = 0; this.stats.clash.n++;
    this.dur = TUNE.clashTime * (this.first ? 1.15 : 1);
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
    this.lastDown = this.host.inp.b.attack.down || this.host.inp.b.jump.down;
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
    } else if ((this.mode === 'chain' || this.mode === 'arrow') && (this.stage === 'telegraph' || this.stage === 'run')) {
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
      slowmo(0.14, 0.1);
      const ent = Math.min(1, this.t / 0.22);
      h.pos.lerp(this.hero0, ent); f.pos.copy(this.foe0);
      h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(this.u.x, this.u.z); f.yaw = Math.atan2(-this.u.x, -this.u.z); f.a.yaw = f.yaw;
      if (h.a.act?.name === 'rel') h.a.act.t = HOLD_K;
      this.contactAt(h);
      const L = this.host.L, dev = inp.lastDevice, touch = isTouchLayout() || dev === 'touch';
      const scale = Math.max(0.95, Math.min(1.42, (touch ? L.w / 720 : L.h / 560) * 1.05));
      const sub = dev === 'pad' ? msg`准备连点 ${actPad('attack')}` : dev === 'key' ? msg`准备连点 ${localize(actKey('attack'))}` : '准备连点角力';
      this.ui.showTelegraph(L.w * 0.5, Math.max(this.host.bannerY() + 48 * scale, L.h * 0.22), scale, this.t / this.teleDur, '拼刀将至', sub, '#f0bc4e', rdt);
      if (this.t >= this.teleDur) this.startClashLive(h, f);
      return;
    }
    if (this.stage === 'run') {
      slowmo(0.05, 0.1);
      if (this.edge(A, J)) this.onPress(f);
      this.pushKick = Math.max(0, this.pushKick - rdt * 6.5);
      // Two enemy surge bursts at t ≈ 0.85..1.20s and 1.60..1.94s that force genuine frantic tapping!
      const surge1 = this.t >= 0.85 && this.t <= 1.20;
      const surge2 = this.t >= 1.60 && this.t <= 1.94;
      const surging = surge1 || surge2;
      if (surge1 && this.surgeIdx < 1) {
        this.surgeIdx = 1; cue('foeHeavy', 0.72); shake(0.16 * TUNE.shake); this.host.vibrate('medium');
        this.spawnPixelGlint(this.contact, 0xffd0b8, 0xd83222);
      } else if (surge2 && this.surgeIdx < 2) {
        this.surgeIdx = 2; cue('foeHeavy', 0.85); shake(0.20 * TUNE.shake); this.host.vibrate('medium');
        this.spawnPixelGlint(this.contact, 0xffd0b8, 0xd83222);
      }
      const base = (isBoss(f) ? TUNE.clashBoss * (f.phase > 1 ? 1.12 : 1) : TUNE.clashElite) * (this.first ? 0.82 : 1);
      const surgeMul = surging ? 1.48 : 1.0;
      // Shorter 0.16s grace (telegraph already gave 0.42s preparation!) + steadily escalating pressure
      if (this.t > 0.16) this.m -= base * surgeMul * (1 + 0.28 * Math.min(1, this.t / this.dur)) * rdt;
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
      else if (this.m <= -1 || (this.t >= this.dur && this.m < -0.10)) this.clashLose(h, f);
      else if (this.t >= this.dur) this.clashDraw(h, f);
      return;
    }
    this.hum = -1; this.ui.hideAll();
    if (this.stage === 'win' && this.t >= this.endT) this.release(h, 0);
    if (this.stage === 'out' && this.camK <= 0.001 && !this.camIn) this.finish();
  }
  private onPress(f: Foe) {
    const k = this.tension(), inp = this.host.inp;
    // Authentic resistance curve: pushing deep into enemy territory takes slightly firmer taps!
    const resist = this.m > 0.45 ? 0.88 : 1.0;
    this.m = Math.min(1, this.m + TUNE.clashPush * resist);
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
    const L = this.host.L, hud = this.host.hud(), dev = this.host.inp.lastDevice;
    const touch = isTouchLayout() || dev === 'touch';
    const scale = Math.max(0.95, Math.min(1.45, (touch ? L.w / 720 : L.h / 560) * 1.05));
    const cx = L.w * 0.5;
    const cy = touch ? Math.min(L.h - 54 * scale, L.h * 0.84) : Math.min(L.h - 150 * hud.k, L.h * 0.75);
    const herLeft = worldToUi(h.pos).x <= worldToUi(f.pos).x;
    const title = surging
      ? '敌方发力 · 速连点!'
      : dev === 'pad'
        ? msg`拼刀 · 连点 ${actPad('attack')}`
        : dev === 'key'
          ? msg`拼刀 · 连点 ${localize(actKey('attack'))}`
          : '拼刀 连点';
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
    this.stage = 'lose'; this.stats.clash.lose++; this.host.log('qte clash lose ' + this.presses);
    this.stats.clash.rate = this.presses / Math.max(0.3, this.t); this.stats.last = 'clash lose';
    FX.slowmo = 0; this.hum = -1; this.ui.hideAll();
    this.releaseFoe(f, 0); setFoeState(f, 'recover', 0.55); f.attacking = false; markCalm();
    h.scriptPose = null; h.inv = 0; h.a.act = null; this.host.inp.latch(false);
    cue('parry', 0.8); fxSparks(this.contact, 0xffc890, 14, 5.5, { life: 0.30 }); shake(0.35 * TUNE.shake); this.host.vibrate('heavy');
    this.host.hurtHero(Math.max(4, Math.round(8 * TUNE.enemyDmg * (isBoss(f) ? 1.4 : 1))), f.pos.clone(), f);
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
    const slow = this.first ? 1.18 : 1;
    this.win = TUNE.chainWin * (this.first ? 1.22 : 1);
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
      slowmo(0.18, 0.1);
      const ent = Math.min(1, this.t / 0.22);
      h.pos.lerp(this.hero0, ent); h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(f.pos.x - h.pos.x, f.pos.z - h.pos.z);
      f.pos.copy(this.foe0); f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.yaw = f.yaw;
      const L = this.host.L, dev = inp.lastDevice, touch = isTouchLayout() || dev === 'touch';
      const scale = Math.max(0.95, Math.min(1.42, (touch ? L.w / 720 : L.h / 560) * 1.05));
      const sub = msg`${this.beats.length} 连变速斩 · 撞心即按`;
      this.ui.showTelegraph(L.w * 0.5, Math.max(this.host.bannerY() + 48 * scale, L.h * 0.21), scale, this.t / this.teleDur, '连斩来袭', sub, '#e85840', rdt);
      if (this.t >= this.teleDur) {
        this.stage = 'run'; this.t = 0; this.ct = 0;
        this.lastDown = A.down || J.down;
        FX.slowmo = 0;
        cue('swish', 0.6, 1.15);
      }
      return;
    }
    if (this.stage === 'run' || this.stage === 'tail') {
      this.ct += rdt;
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
        b.earlyCd = Math.max(0, b.earlyCd - rdt);

        const holdCue = b.curve === 'delay' && rawK >= 0.34 && rawK <= 0.72;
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
        if (pressed && !b.pressed && b.earlyCd <= 0) {
          if (hot) {
            b.pressed = true; b.pressAt = this.ct; b.ok = true;
            this.ui.press();
            this.host.hud().btnKick('attack', 0.42, 0xfff4c0);
          } else if (this.ct >= b.T - 0.46 && this.ct < b.T - this.win) {
            // Brief early-press penalty cooldown (0.20s) prevents mindless mashing through delay feints!
            b.earlyCd = 0.20;
            this.earlyWarnT = 0.34;
            cue('swish', 0.45);
          }
        }

        const L = this.host.L, dev = inp.lastDevice;
        const touch = isTouchLayout() || dev === 'touch';
        const scale = Math.max(0.95, Math.min(1.42, (touch ? L.w / 720 : L.h / 560) * 1.05));
        const cx = L.w * 0.5;
        const cy = Math.max(this.host.bannerY() + 52 * scale, L.h * 0.21);
        const keyHint = dev === 'pad' ? msg`按 ${actPad('attack')}` : dev === 'key' ? msg`按 ${localize(actKey('attack'))}` : '';
        this.ui.showTrack(cx, cy, scale, easedProg, hot, this.beats.length, this.beats.map(x => x.res), this.bi, this.earlyWarnT > 0, holdCue, false, keyHint, rdt, touch);

        if (b.pressed && b.ok && this.ct >= Math.max(b.T - 0.02, b.pressAt)) this.catchBeat(h, f, b);
        else if (!b.pressed && this.ct > b.T + this.win) this.missBeat(h, f, b);
      } else {
        if (this.ct >= b.T) {
          const to = h.pos.clone().sub(f.pos).setY(0), d = to.length();
          let a = Math.atan2(to.x, to.z) - f.yaw;
          while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
          cue('foeHeavy', 0.8);
          if (h.alive && d < f.d.r + 2.0 && Math.abs(a) < 1.1) {
            this.host.hurtHero(Math.max(3, Math.round(9 * TUNE.enemyDmg * (isBoss(f) ? 1.3 : 1))), f.pos.clone(), f);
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
    b.res = -1; this.stats.chain.missed++; this.stats.last = 'chain miss';
    this.host.log('qte chain miss ' + (this.bi + 1) + '/' + this.beats.length);
    this.ui.hideAll();
    h.inv = 0; h.scriptPose = null; this.stage = 'tail'; this.camIn = false; this.camT = 0; this.cool = 5; this.host.inp.latch(false);
    this.host.hurtHero(Math.max(3, Math.round(9 * TUNE.enemyDmg * (isBoss(f) ? 1.3 : 1))), f.pos.clone(), f);
    this.bi++;
    if (this.bi >= this.beats.length) {
      this.releaseFoe(f, 0); setFoeState(f, 'recover', 0.6); f.attacking = false; markCalm(); this.stage = 'out';
    }
  }
  private chainWin(h: Hero, f: Foe) {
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

  // ---------------------------------------------------------------- act-246 NEW: 子弹时间 · 听弦断箭 QTE!
  private prepArrow(h: Hero, arrows: Arrow[]) {
    this.stats.arrow.n++;
    this.earlyWarnT = 0;
    this.arrowList = arrows.slice(0, 3);
    this.arrowTrailT = 0;
    this.savedInk = GRADE.cinemaInk;
    const slow = this.first ? 1.18 : 1;
    this.win = Math.max(0.19, TUNE.chainWin * 1.05) * (this.first ? 1.2 : 1);
    const arrowGaps = [0.72, 0.52, 0.48];
    this.beats = []; let T = 0, start = 0;
    for (let i = 0; i < this.arrowList.length; i++) {
      const a = this.arrowList[i];
      // Stage each arrow neatly at a readable bullet-time distance along its line of flight!
      const toA = a.p.clone().sub(h.pos).setY(0);
      const dir = toA.lengthSq() > 1e-4 ? toA.normalize() : this.u.clone();
      const startDist = 3.2 + i * 1.35;
      a.p.copy(h.pos).addScaledVector(dir, startDist).setY(1.18 + (i % 2) * 0.08);
      a.g.position.copy(a.p);
      a.life = Math.max(a.life, 4.0);
      const dur = arrowGaps[Math.min(i, arrowGaps.length - 1)] * slow;
      T = start + dur;
      this.beats.push({
        move: ['k1', 0.5],
        start, T,
        curve: i === 0 ? 'lin' : 'rush',
        heavy: i === this.arrowList.length - 1,
        pressed: false, ok: false, pressAt: -1, res: 0,
        played: false, glinted: false, holdGlinted: false, earlyCd: 0,
        arrow: a,
        arrowStartPos: a.p.clone(),
      });
      start = T;
    }
    this.bi = 0; this.ct = 0;
    this.hero0.copy(h.pos);
    h.a.yaw = Math.atan2(this.u.x, this.u.z);
    h.a.play(new Action('noto', 0.9, 0.4));
    h.scriptPose = () => this.lean(h);
    // Crisp bullet-time entry: cool monochrome hush + arrow-tip glint!
    this.spawnPixelGlint(this.arrowList[0].p.clone(), 0xfff8e0, 0x90d0f0);
    cue('timeSlow', 0.95); cue('bladeRing', 0.72, 1.48); this.host.vibrate('light');
  }
  private arrowFrame(rdt: number, h: Hero) {
    const inp = this.host.inp, A = inp.b.attack, J = inp.b.jump;
    if (this.stage === 'telegraph') {
      slowmo(0.05, 0.12);
      GRADE.cinemaInk = Math.max(this.savedInk, 0.42 * Math.min(1, this.t / 0.20));
      h.pos.copy(this.hero0); h.vel.set(0, 0, 0); h.a.yaw = Math.atan2(this.u.x, this.u.z);
      const L = this.host.L, dev = inp.lastDevice, touch = isTouchLayout() || dev === 'touch';
      const scale = Math.max(0.95, Math.min(1.42, (touch ? L.w / 720 : L.h / 560) * 1.05));
      const sub = this.beats.length > 1 ? msg`${this.beats.length} 箭连袭 · 子弹时间劈反` : '子弹时间 · 凌空斩箭弹反';
      this.ui.showTelegraph(L.w * 0.5, Math.max(this.host.bannerY() + 48 * scale, L.h * 0.21), scale, this.t / this.teleDur, '听弦 · 断箭', sub, '#9ad8f4', rdt);
      if (this.t >= this.teleDur) {
        this.stage = 'run'; this.t = 0; this.ct = 0;
        this.lastDown = A.down || J.down;
      }
      return;
    }
    if (this.stage === 'run') {
      slowmo(0.05, 0.12);
      GRADE.cinemaInk = Math.max(this.savedInk, 0.46);
      this.ct += rdt;
      this.earlyWarnT = Math.max(0, this.earlyWarnT - rdt);
      h.pos.copy(this.hero0); h.vel.set(0, 0, 0);
      const b = this.beats[this.bi];
      const a = b.arrow;
      if (!a || a.dead) { this.arrowWin(h); return; }
      const beatSpan = Math.max(0.05, b.T - b.start);
      const rawK = Math.min(1.06, Math.max(0, (this.ct - b.start) / beatSpan));
      const prog = tempoProgress(Math.min(1, rawK), b.curve);
      const cutSpot = h.pos.clone().addScaledVector(this.u, 0.85).setY(1.18);
      // Smoothly glide each live arrow in bullet time toward the heroine's blade!
      a.p.copy(b.arrowStartPos!).lerp(cutSpot, Math.min(1.06, prog));
      a.g.position.copy(a.p);
      h.a.yaw = Math.atan2(a.p.x - h.pos.x, a.p.z - h.pos.z);
      // Drift crisp white pixel slipstream cubes behind the slow-motion arrow!
      this.arrowTrailT -= rdt;
      if (this.arrowTrailT <= 0) {
        this.arrowTrailT = 0.055;
        addBlock(a.p.clone().addScaledVector(this.u, 0.35), {
          size: [0.06, 0.06, 0.16],
          v: this.u.clone().multiplyScalar(0.8),
          col: 0xe6edf6, glow: false, life: 0.32, shrink: 0.25, drag: 3, grav: 0,
        });
      }

      b.earlyCd = Math.max(0, b.earlyCd - rdt);
      const hot = Math.abs(this.ct - b.T) <= this.win;
      if (hot && !b.glinted) {
        b.glinted = true;
        this.spawnPixelGlint(a.p.clone(), 0xfff8dc, 0x9cd8f4);
        this.host.hud().btnKick('attack', 0.55, 0xfff8cc);
        cue('bladeRing', 0.68, 1.50);
      }

      const pressed = this.edge(A, J);
      if (pressed && !b.pressed && b.earlyCd <= 0) {
        if (hot) {
          b.pressed = true; b.pressAt = this.ct; b.ok = true;
          this.ui.press();
          this.host.hud().btnKick('attack', 0.45, 0xfff4c0);
        } else if (this.ct >= b.T - 0.44 && this.ct < b.T - this.win) {
          b.earlyCd = 0.18;
          this.earlyWarnT = 0.32;
          cue('swish', 0.45);
        }
      }

      const L = this.host.L, dev = inp.lastDevice, touch = isTouchLayout() || dev === 'touch';
      const scale = Math.max(0.95, Math.min(1.42, (touch ? L.w / 720 : L.h / 560) * 1.05));
      const keyHint = dev === 'pad' ? msg`按 ${actPad('attack')}` : dev === 'key' ? msg`按 ${localize(actKey('attack'))}` : '';
      this.ui.showTrack(L.w * 0.5, Math.max(this.host.bannerY() + 52 * scale, L.h * 0.21), scale, prog, hot, this.beats.length, this.beats.map(x => x.res), this.bi, this.earlyWarnT > 0, false, true, keyHint, rdt, touch);

      if (b.pressed && b.ok && this.ct >= Math.max(b.T - 0.02, b.pressAt)) this.catchArrow(h, b);
      else if (!b.pressed && this.ct > b.T + this.win) this.missArrow(h, b);
      return;
    }
    this.ui.hideAll();
    if (this.stage === 'win' && this.t >= this.endT) { GRADE.cinemaInk = this.savedInk; this.release(h, 0.35); }
    if (this.stage === 'out' && this.camK <= 0.001 && !this.camIn) { GRADE.cinemaInk = this.savedInk; this.finish(); }
  }
  private catchArrow(h: Hero, b: Beat) {
    b.res = 1; this.stats.arrow.caught++;
    this.earlyWarnT = 0;
    const a = b.arrow!;
    const at = a.p.clone();
    const side = V3(this.u.z, 0, -this.u.x);
    const isLast = this.bi >= this.beats.length - 1;
    h.a.play(new Action(isLast ? 'rel' : (this.bi % 2 === 0 ? 'k1' : 'k2'), 0.40, 0.32));
    slashArc.clashCross(at, side, this.bi % 2 === 0 ? 0.56 : -0.56, isLast ? 'iai' : 'dcut', 0.22, isLast ? 1.12 : 0.90);
    // Crisp restrained steel-spark cubes + snapping arrow wood/feather splinters!
    for (let i = 0; i < 8; i++) {
      addBlock(at.clone(), { size: 0.09, v: V3((Math.random() - 0.5) * 5.6, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 5.6), col: i % 2 === 0 ? 0xfff6dc : 0x9ad8f4, glow: true, bright: 1.44, life: 0.28, shrink: 0.32, drag: 2.2, grav: 6.5 });
    }
    if (isLast && this.host.deflectArrow) {
      // Final arrow gets cleanly batted STRAIGHT BACK at blazing golden speed to pierce the archer!
      this.host.deflectArrow(a, h.a.yaw, true);
      voxSnappedArrow(at.clone().add(V3(0, 0.1, 0)), this.u);
      popPix(this.beats.length > 1 ? '穿杨' : '断箭', h.a.head().add(V3(0.38, 0.52, 0)), { tier: 'highlight', seal: true, life: 1.15 });
    } else {
      // Non-final volley arrows are sliced cleanly in two mid-air!
      voxSnappedArrow(at, this.u);
      if (this.host.deflectArrow) this.host.deflectArrow(a, h.a.yaw, false);
      else a.kill();
      popPix('断箭', at.clone().add(V3(0, 0.45, 0)), { tier: 'highlight', color: '#eef8ff', accent: '#6ca8d0', life: 0.85 });
    }
    cue('parry', 1.1, 1.12 + this.bi * 0.14); cue('swishHeavy', 0.85);
    shake(0.18 * TUNE.shake); this.host.camPunch(0.06); this.host.vibrate('medium');
    this.bi++;
    if (this.bi >= this.beats.length) this.arrowWin(h);
  }
  private missArrow(h: Hero, b: Beat) {
    b.res = -1; this.stats.arrow.missed++; this.stats.last = 'arrow miss';
    this.host.log('qte arrow miss ' + (this.bi + 1) + '/' + this.beats.length);
    this.ui.hideAll();
    FX.slowmo = 0; GRADE.cinemaInk = this.savedInk;
    h.inv = 0; h.scriptPose = null; this.host.inp.latch(false);
    const a = b.arrow;
    if (a && !a.dead) {
      this.host.hurtHero(a.dmg, a.p.clone());
      a.kill();
    }
    this.arrowList = [];
    this.stage = 'out'; this.camIn = false; this.camT = 0; this.cool = 3.5;
  }
  private arrowWin(h: Hero) {
    this.stage = 'win'; this.stats.arrow.full++; this.stats.last = 'arrow full';
    this.host.log('qte arrow full ' + this.beats.length);
    this.endT = this.t + 0.42;
    this.ui.hideAll();
    FX.slowmo = 0;
    // Brief stylish sheath poise as time rushes back in and the reflected golden arrow skewers the archer!
    h.a.play(new Action('noto', 0.52, 0.42));
    this.host.splitScreen?.(0.52);
    this.pulseVictoryInk();
    cue('sheathe', 0.9); this.host.vibrate('heavy');
    slowmo(0.32, 0.30);
    h.qi = Math.min(3, h.qi + 0.65);
    this.gain = true;
    this.arrowList = [];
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
    if (this.mode === 'arrow') GRADE.cinemaInk = this.savedInk;
    this.mode = null; this.f = null; this.arrowList = []; this.stage = 'run'; this.hum = -1; this.gain = false; this.ui.hideAll();
  }
  abort() {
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
  private floorOk(p: THREE.Vector3) {
    if (p.x < PLAY.x0 + 0.6 || p.x > PLAY.x1 - 0.6 || p.z < PLAY.z0 + 0.6 || p.z > PLAY.z1 + 14) return false;
    const g = this.host.grid(); if (g && p.z < PLAY.z1 - 0.5 && g.at(p.x, p.z) === OUT) return false;
    return true;
  }
  private camStep(rdt: number) {
    this.camT += rdt;
    if (this.mode && this.camIn) { this.camK = easeIn(Math.min(1, this.camT / 0.26)); this.camOut = this.camK; }
    else this.camK = Math.max(0, Math.min(1, this.camOut) * (1 - this.camT / 0.24));
    const h = this.host.hero(), f = this.f; if (!this.mode || !h) return;
    if (this.mode === 'arrow') {
      const mid = h.pos.clone().addScaledVector(this.u, 1.35);
      const D = TUNE.qteCamD * 0.88;
      this.cBase.copy(mid).addScaledVector(this.lookDir(this.side, 0.18), D).setY(TUNE.qteCamH * 0.86 + this.lift);
      this.cLook.copy(mid).setY(1.18); this.cFov = 31;
    } else if (f) {
      const mid = h.pos.clone().add(f.pos).multiplyScalar(0.5), k = this.tension();
      if (this.mode === 'clash') {
        const D = TUNE.qteCamD * (1 - 0.18 * k), ride = this.stage === 'win' ? Math.min(1, Math.max(0, this.t - (this.endT - 0.4)) / 0.4) * 0.65 : 0;
        this.cBase.copy(mid).addScaledVector(this.lookDir(this.side, 0.22), D).addScaledVector(this.u, ride).setY(TUNE.qteCamH + this.lift);
        this.cLook.copy(mid).addScaledVector(this.u, this.m * 0.32 + ride).setY(1.05); this.cFov = 33;
      } else {
        const D = TUNE.qteCamD * 1.12 * (1 - 0.05 * this.bi) * (this.stage === 'win' ? 0.84 : 1);
        this.cBase.copy(mid).addScaledVector(this.lookDir(this.side, 0.72), D).setY(TUNE.qteCamH + 0.95 + this.lift);
        this.cLook.copy(h.pos).lerp(f.pos, 0.6).setY(1.05); this.cFov = 35;
      }
    }
    this.cBase.x = Math.max(PLAY.x0 + 0.8, Math.min(PLAY.x1 - 0.8, this.cBase.x));
    this.cBase.z = Math.max(PLAY.z0 + 0.8, Math.min(PLAY.z1 + 12, this.cBase.z));
    this.cBase.y = Math.max(2.1, this.cBase.y);
    if (!this.floorOk(this.cBase)) this.cBase.y += 2.0;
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
    else if ((this.mode === 'chain' || this.mode === 'arrow') && this.stage === 'run') {
      const bt = this.beats[this.bi];
      on = !!bt && !bt.pressed && Math.abs(this.ct - bt.T) < this.win * 0.5;
    }
    b.pressed = on && !b.down; b.down = on; b.held = on ? b.held + rdt : 0;
  }
  get state() {
    const b = (this.mode === 'chain' || this.mode === 'arrow') ? this.beats[this.bi] : null;
    return {
      mode: this.mode, stage: this.stage, m: +this.m.toFixed(3), t: +this.t.toFixed(3),
      beat: this.bi, beats: this.beats.length,
      toBeat: b && !b.pressed ? +(b.T - this.ct).toFixed(3) : null,
      camK: +this.camK.toFixed(3), stats: this.stats,
    };
  }
}
