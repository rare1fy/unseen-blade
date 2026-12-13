import { batchUi } from '../engine/rigidBatch';
import { language, t as localize } from './i18n';
// 动作原型的 3D 界面（UI 层里的实物，CLAUDE.md：UI 一律 3D 实物，不加暗色遮罩）。外观按题材风格（skin.ts：漆器 / 竹简 / 铁器）换：
//   左下：摇杆——只在左下一块区域按下才出（默认按哪儿出在哪儿，之后底座不动；面板里可改成固定在左下）；
//   右下：四颗技能钮（斩 / 冲 / 跳 / 影），刻着字；冷却时钮面被一层暗色盖住、从上往下退，转好时亮一下；蓄力时从下往上灌金；
//         完美闪避后的「反击」等着时，斩钮一直亮；
//   左上：血量（漆匣朱条 / 一排竹简 / 一排札甲片）+ 数字；
//   敌人头上：小血条；头目：屏幕上方一条长血条 + 名字。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { worldToUi } from '../ui3d/layer';
import { setGrid } from '../ui3d/pixelGrid';
import { UiSparks } from '../ui3d/vox';
import { cue } from '../../audio/cues';
import type { Input, BtnName } from './input';
import { bossGateFloor, isBoss, POISE_BREAK_DUR, poiseCap, type Foe } from './enemy';
import { V3 } from '../engine/world';
import { TUNE } from './tune';
import { SKIN, PALETTE, SkinBtn, SkinStick, SkinHp, type SkinId } from './skin';
import { IronBtn, IronStick, IronHp, type HintKey, HP_LAG, HP_LAG_HOLD, closeLag } from './ironUi';
import type { SetpieceQteHudState } from './setpieceQte';
import { textCells, pixTextW, HUD_FONT } from '../ui3d/pixfont';
import { layoutCombatPops, PIX_H } from '../v2/pix';
import { liftLabel, type LabelBox, type LabelFrame } from './combatLabels';
import { ACTION_WORD, BIND, PAD, actKey, glyphTex, glyphArt, GLYPH_H, keyCapTex, isTouchLayout } from './pad';
import type { MarkTarget } from './skillInfo';
import { uiScale, uiTextScale, uiSafeInsets } from './uiScale';
import { UiPlatePool } from './uiPlate';
import { makeCanvas } from '../../platform/index';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type AnyBtn = SkinBtn | IronBtn; type AnyHp = SkinHp | IronHp;
/** 11-18 (用户：「选了强化后根本看不到自己选的强化是啥，在哪儿」): one mark per 刀谱 / 秘传 taken, on the button it changes — a 刀谱 a jade
 *  tablet, a 秘传 a stud of its tier's metal (iron / bronze / gold); a passive one sits by the health bar. A new mark lands with a ring
 *  of light round its button (once, soft — act-35 「闪光太严重了」) */
export interface Mark { id: string; target: MarkTarget; kind: 'manual' | 'boon'; tier: number; col: number }

interface Bar {
  gate?: THREE.Mesh;
  g: THREE.Group; back: THREE.Mesh; lag: THREE.Mesh; fill: THREE.Mesh; shown: number; lagV: number; hold: number;
  /** act-135: distinct forged-gold elite overhead HP bar ornaments (outer gold bezel, top sheen, left diamond emblem, right stud) */
  elite: boolean; rim?: THREE.Mesh; sheen?: THREE.Mesh; gemBg?: THREE.Mesh; gem?: THREE.Mesh; stud?: THREE.Mesh;
  /** crisp white enemy poise bar tucked directly under HP bar for armored/boss foes (d.poise > 0) */
  pBack: THREE.Mesh; pLag: THREE.Mesh; pFill: THREE.Mesh; pShown: number; pLagV: number; pHold: number;
}
const POISE_COL = 0xf2f6fc, POISE_BRK_A = 0xffffff, POISE_BRK_B = 0xffe088;
const ELITE_RIM = 0xe8b642, ELITE_BACK = 0x161114, ELITE_FILL = 0xea5624, ELITE_SHEEN = 0xffc864, ELITE_GEM = 0xffe27a;
const box = (c: number, o = 1) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: false }));
/** act-19 (user: 「敌人的血条怎么也是3d的，都穿帮了，能看到垫后面的白色」): flat cards in one plane, stacked by draw order only */
const flat = (c: number) => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: c, depthWrite: false, depthTest: false }));
/** Crisp pixel-art directional triangle arrow pointing toward +x (rotated inward toward the player on screen edges). */
let ARC_TEX: THREE.Texture | null = null;
let ARC_HOT_TEX: THREE.Texture | null = null;
function paintTriArrow(hot: boolean) {
  const c = makeCanvas(32, 32) as HTMLCanvasElement; const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  // Crisp symmetric pixel triangle (notched base at x=4..8, sharp tip at x=29, half-height up to 12.5px)
  const outline = hot ? '#260a06' : '#180808';
  const fill = hot ? '#ffbe38' : '#ee3a2c';
  const hi = hot ? '#fff8d0' : '#ff9a82';
  const shade = hot ? '#d47418' : '#a41c18';
  const inside = (x: number, y: number, pad = 0) => {
    const dy = Math.abs(y - 15.5);
    const tipX = 29 + pad;
    const baseX = 4 - pad;
    if (x > tipX || x < baseX) return false;
    const u = (tipX - x) / Math.max(1, tipX - baseX); // 0 at tip, 1 at base
    const halfH = (12.5 + pad * 1.15) * u;
    if (dy > halfH) return false;
    // Slight inward chevron notch at the back so direction is unmistakable at any rotation
    const notch = Math.max(0, 4.2 - dy * 0.45);
    return x >= baseX + notch - pad * 0.5;
  };
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (inside(x, y, 0)) {
      const dy = y - 15.5;
      const isCore = hot && x >= 13 && x <= 23 && Math.abs(dy) <= (24 - x) * 0.36;
      g.fillStyle = isCore ? '#ffffff' : dy < -2 ? hi : dy > 3 ? shade : fill;
      g.fillRect(x, y, 1, 1);
    } else if (inside(x, y, 2)) {
      g.fillStyle = outline;
      g.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  return t;
}
function arcTex() { return ARC_TEX ?? (ARC_TEX = paintTriArrow(false)); }
/** High-danger off-screen arrow (foe winding up / lunging): bright gold-white pulsing pixel triangle. */
function arcHotTex() { return ARC_HOT_TEX ?? (ARC_HOT_TEX = paintTriArrow(true)); }

/** themed horizontal dock rail behind the 4 compact console/PC skill medallions (unit width = 1, height = 1 in local coords) */
function makeDockRail(skin: SkinId = 'iron'): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Color();
  const body = skin === 'lacquer' ? 0x1c0b0e : skin === 'bamboo' ? 0x624822 : 0x1e2026;
  const inner = skin === 'lacquer' ? 0x120608 : skin === 'bamboo' ? 0x3b2a14 : 0x15161c;
  const lip = skin === 'lacquer' ? 0xd8a238 : skin === 'bamboo' ? 0xdcc482 : 0x626876;
  const bot = skin === 'lacquer' ? 0x7c1c18 : skin === 'bamboo' ? 0x483218 : 0x353944;
  const cap = skin === 'lacquer' ? 0x8e1e18 : skin === 'bamboo' ? 0x76582c : 0x765126;
  const capHi = skin === 'lacquer' ? 0xf2c860 : skin === 'bamboo' ? 0xe8d08e : 0xb88442;
  const riv = skin === 'lacquer' ? 0xffe07a : skin === 'bamboo' ? 0xb82c24 : 0xc8924a;
  const specs: Array<[number, number, number, number, number, number, number]> = [
    [1.0, 0.72, 0.14, 0, 0, 0, body],
    [0.92, 0.50, 0.16, 0, 0, 0.02, inner],
    [0.98, 0.075, 0.17, 0, 0.34, 0.02, lip],
    [0.96, 0.055, 0.16, 0, -0.34, 0.01, bot],
    [0.045, 0.86, 0.20, -0.50, 0, 0.03, cap],
    [0.045, 0.08, 0.21, -0.50, 0.39, 0.035, capHi],
    [0.022, 0.12, 0.23, -0.46, 0, 0.04, riv],
    [0.045, 0.86, 0.20, 0.50, 0, 0.03, cap],
    [0.045, 0.08, 0.21, 0.50, 0.39, 0.035, capHi],
    [0.022, 0.12, 0.23, 0.46, 0, 0.04, riv],
  ];
  const geos: THREE.BufferGeometry[] = [];
  for (const [w, h, d, x, y, z, hex] of specs) {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    const n = b.attributes.position.count, cs = new Float32Array(n * 3);
    col.setHex(hex);
    for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; }
    b.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    geos.push(b);
  }
  const merged = mergeGeometries(geos)!;
  for (const b of geos) b.dispose();
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  g.add(mesh);
  g.userData.noTilt = true;
  g.rotation.set(-0.14, 0, 0);
  return g;
}

export class ActHud {
  flask!: AnyHp; sparks: UiSparks; stick!: SkinStick | IronStick; btns!: Record<BtnName, AnyBtn>; skin: SkinId = SKIN.id;
  /** 杀意 (0..3): shown as the ingots under the iron health bar */
  intent = 0;
  /** console/PC horizontal iron dock backing rail (hidden in mobile touch mode) */
  private dockRail: THREE.Group; private dockGeom = { x: 640, y: 658, w: 340, h: 48 };
  private ultBesideDock = false;
  /** tracks whether current button layout is touch (mobile thumb-arc + stick) or console/PC (compact dock, no stick) */
  private layoutTouch: boolean | null = null;
  /** console/PC top-right pause badge (clickable with mouse too) */
  private pauseBadge: THREE.Mesh | null = null; private pausePillRect = { x: 0, y: 0, w: 0, h: 0 };
  private bars = new Map<number, Bar>(); private eliteTags = new Set<number>(); private boss: Bar | null = null; private bossName = ''; private marks: THREE.Mesh[] = [];
  /** act-114: off-screen foes currently in high-danger state (fires spatialized dangerOff once per windup) */
  private offDanger = new Set<number>();
  /** the hero's floor position (show sets it every frame; the off-screen markers read their distance from it) */
  heroAt = new THREE.Vector3();
  private readonly combatLabels: LabelBox[] = [];
  rewardBounds: readonly LabelBox[] = [];
  labelFrame?: LabelFrame;
  get bossOn() { return !!this.boss && this.on; }
  /** copper coins + optional meta currencies (iron / herb shown only in hideout, coins-only in battle HUD) */
  coins = 0; iron = 0; herb = 0; showMeta = false; ultLabel = '不见刀'; private coinIcon: THREE.Group | null = null; /** act-29: the shown count runs up to the real one; the coin hops on each step */ private coinShown = 0; private coinHop = 0;
  /** act-118: live combo variety readout & active archetype synergy pills */
  combo = { hits: 0, bonus: 0, frac: 0 };
  synergies: Array<{ id?: 'blood' | 'poise' | 'shadow' | 'gale'; name: string; count: number; col: string }> = [];
  /** act-146: clean readable learned-moves & boons build summary (replaces cluttered orbiting dots around buttons) */
  buildInfo: { manuals: string[]; boonCount: number } = { manuals: [], boonCount: 0 };
  onOpenOwned: (() => void) | null = null;
  private hudPlates: UiPlatePool;
  private buildStripRect = { x: 0, y: 0, w: 0, h: 0 };
  private buildPid: number | null = null;
  /** act-219: story action beat (e.g. 拔刀迎敌) spotlights ONLY the real bottom-right Attack button instead of inventing a fake sword icon */
  private actionPrompt: { active: boolean; hold: boolean; frac: number; holding: boolean } | null = null;
  setActionPrompt(st: { active: boolean; hold: boolean; frac: number; holding: boolean } | null) {
    this.actionPrompt = st?.active ? st : null;
  }
  /** Setpiece high-speed QTE chain spotlight state (retracts/hides dock when idle, slides up ~0.3s before prompt, lights ONLY target button). */
  private setpieceQte: SetpieceQteHudState | null = null;
  private sqteK = 0;
  private sqteBarK = 0;
  private sqteLastBtn: BtnName | null = null;
  private sqteLastWrong = 0;
  private sqteLastHit = 0;
  get setpieceQteActive(): boolean { return !!this.setpieceQte?.active; }
  setSetpieceQte(st: SetpieceQteHudState | null) {
    if (!st || !st.active) {
      if (this.setpieceQte) {
        for (const b of Object.values(this.btns)) {
          if (b instanceof IronBtn) {
            b.qteAccent = null;
            b.qteKeepIcon = false;
            b.now = false;
            b.charge = 0;
            b.hot = false;
            b.down = false;
          }
        }
        for (const m of Object.values(this.glyphs)) {
          if (m) (m.material as THREE.MeshBasicMaterial).opacity = 1;
        }
      }
      this.setpieceQte = null;
      this.sqteBarK = 0;
      this.sqteLastBtn = null;
      this.sqteLastWrong = 0;
      this.sqteLastHit = 0;
      return;
    }
    if (!this.setpieceQte) {
      // Fresh setpiece entry: start fully retracted so non-prompt shots (Omen, Cleave) never show a lingering bar!
      this.sqteBarK = st.barShow ? 1 : 0;
      this.sqteLastBtn = st.leadBtn;
    }
    if (st.leadBtn) this.sqteLastBtn = st.leadBtn;
    if (st.wrongPulse !== this.sqteLastWrong) {
      this.sqteLastWrong = st.wrongPulse;
      if (st.targetBtn) (this.btns[st.targetBtn] as { deny?: () => void }).deny?.();
    }
    if (st.hitPulse !== this.sqteLastHit) {
      this.sqteLastHit = st.hitPulse;
      if (st.targetBtn) this.btnKick(st.targetBtn, 1.25, st.accentColor);
    }
    this.setpieceQte = st;
  }
  btnAnchors(): Record<BtnName, { x: number; y: number; size: number }> {
    const b = this.btns;
    return {
      attack: { x: b.attack.x, y: b.attack.y, size: b.attack.size },
      dash: { x: b.dash.x, y: b.dash.y, size: b.dash.size },
      special: { x: b.special.x, y: b.special.y, size: b.special.size },
      jump: { x: b.jump.x, y: b.jump.y, size: b.jump.size },
      ult: { x: b.ult.x, y: b.ult.y, size: b.ult.size },
    };
  }
  attackAnchor(): { x: number; y: number; size: number } {
    const b = this.btns.attack;
    return { x: b.x, y: b.y, size: b.size };
  }
  private walkStick = { x: 0, y: 0, size: 0 };
  private safe!: ReturnType<typeof uiSafeInsets>;
  stickHome = { x: 150, y: 600 }; stickSize = 150; k = 1; on = true; private W = 1280; private H = 720;
  /** 11-19 获得提示: the top-left of the reward column, under the portrait's purse */
  feedAt = { x: 18, y: 112 };
  /** crisp pixel button badges (gamepad glyph or keyboard keycap) drawn in the text layer */
  private glyphs: Partial<Record<BtnName, THREE.Mesh>> = {};
  private ensureBadgeMesh(key: BtnName | 'pause'): THREE.Mesh {
    let m = key === 'pause' ? this.pauseBadge : this.glyphs[key];
    if (!m) {
      m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      m.renderOrder = 66;
      this.L.text.scene.add(m);
      if (key === 'pause') this.pauseBadge = m; else this.glyphs[key] = m;
    }
    return m;
  }
  private showTexBadge(key: BtnName | 'pause', tex: THREE.Texture | null, aw: number, ah: number, cx: number, cy: number, targetH: number) {
    if (!tex) { const m = key === 'pause' ? this.pauseBadge : this.glyphs[key]; if (m) m.visible = false; return { w: 0, h: 0 }; }
    const m = this.ensureBadgeMesh(key);
    const mat = m.material as THREE.MeshBasicMaterial; if (mat.map !== tex) { mat.map = tex; mat.needsUpdate = true; }
    const dpr = this.L.dpr || 1, s = Math.max(1, Math.round(targetH / ah * dpr)) / dpr, w = aw * s, hh = ah * s;
    m.scale.set(w, hh, 1); m.position.set(Math.round(cx * dpr) / dpr, -Math.round(cy * dpr) / dpr, 0); m.visible = true;
    return { w, h: hh };
  }
  private hideBadge(key: BtnName | 'pause') {
    const m = key === 'pause' ? this.pauseBadge : this.glyphs[key];
    if (m) m.visible = false;
  }
  constructor(private L: UiLayer) {
    this.sparks = new UiSparks(L.scene, 80);
    this.hudPlates = new UiPlatePool(L);
    this.dockRail = makeDockRail(); this.dockRail.visible = false; L.scene.add(this.dockRail);
    this.build();
  }
  // ---------------------------------------------------------------- the marks of what this run has taken
  private marks2: Mark[] = []; private ringFx: Array<{ m: THREE.Mesh; t: number; target: MarkTarget }> = [];
  /** the marks of this run (show.ts sets the whole list: a new run clears it).
   *  act-146: never clutter the 4 skill buttons with orbiting dot rings that cover the Qi energy pips;
   *  instead display learned manuals & boon count cleanly in the top-left build strip (with [Tab]/click quick-inspect). */
  setMarks(list: Mark[]) {
    this.marks2 = list.map(m => ({ ...m }));
  }
  /** a card has landed on its button: a ring of light round it, once */
  markLanded(target: MarkTarget, col: number) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 8, 1, Math.PI / 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    m.userData.noTilt = true; m.renderOrder = 41; this.L.scene.add(m); this.ringFx.push({ m, t: 0, target });
    const b = target === 'hp' ? null : this.btns[target]; if (b instanceof IronBtn) b.kick(0.7, col);
  }
  /** where a target sits on the screen and how big (the card flies there) */
  targetAt(t: MarkTarget) { if (t === 'hp') { const p = this.flask.barAt(); return { x: p.x - 120 * this.k, y: p.y, size: 60 * this.k }; } const b = this.btns[t]; return { x: b.x, y: b.y, size: b.size }; }
  private markFrame(dt: number) {
    for (let i = this.ringFx.length - 1; i >= 0; i--) {
      const r = this.ringFx[i]; r.t += dt; const k = r.t / 0.55, at = this.targetAt(r.target);
      if (k >= 1) { r.m.parent?.remove(r.m); r.m.geometry.dispose(); (r.m.material as THREE.Material).dispose(); this.ringFx.splice(i, 1); continue; }
      this.L.at(at.x, at.y, 8, r.m.position); r.m.scale.setScalar(this.L.px(at.size * (1.05 + 0.45 * k))); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k) * (1 - k); r.m.visible = this.on;
    }
  }
  /** (re)build the skinned pieces for SKIN.id, keeping the health state */
  private build() {
    const L = this.L, st = this.flask ? { ...this.flask.st } : null;
    this.flask?.dispose(); this.stick?.dispose(); if (this.btns) for (const b of Object.values(this.btns)) b.dispose();
    for (const b of this.bars.values()) b.g.parent?.remove(b.g); this.bars.clear();
    for (const uid of this.eliteTags) this.L.text.hide('act.el.' + uid); this.eliteTags.clear();
    if (this.boss) { this.boss.g.parent?.remove(this.boss.g); this.boss = null; }
    this.skin = SKIN.id;
    // act-139 A2: rebuild themed horizontal dock rail & unified high-craft 3D IronHp/IronStick/IronBtn across ALL 3 skins!
    if (this.dockRail) {
      this.dockRail.parent?.remove(this.dockRail);
      this.dockRail.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    }
    this.dockRail = makeDockRail(this.skin); this.dockRail.visible = false; L.scene.add(this.dockRail);
    this.flask = new IronHp(L, this.sparks, this.skin); this.stick = new IronStick(L, this.skin);
    this.btns = {
      attack: new IronBtn(L, 'attack', this.sparks, this.skin),
      dash: new IronBtn(L, 'dash', this.sparks, this.skin),
      special: new IronBtn(L, 'special', this.sparks, this.skin),
      jump: new IronBtn(L, 'jump', this.sparks, this.skin),
      ult: new IronBtn(L, 'ult', this.sparks, this.skin),
    };
    if (st) this.flask.set(st);
    this.layout(this.W, this.H);
  }
  /** switch to the skin the skin module now holds */
  reskin() { if (SKIN.id !== this.skin) this.build(); }
  layout(W: number, H: number) {
    this.W = W; this.H = H;
    setGrid(H, this.L.dpr || 1);
    const safe = this.safe = uiSafeInsets(W, H);
    const k = uiScale(W, H, 0.62, 2.8); this.k = k;
    const fk = Math.max(0.66, 0.88 * k);
    const topOff = safe.top * 0.65;
    this.flask.place(Math.max(38, 48 * k) + safe.left, Math.max(44, 54 * k) + topOff, fk);
    this.feedAt = { x: Math.max(20, 48 * k - 16 * fk) + safe.left, y: Math.max(44, 54 * k) + topOff + 106 * fk };
    const touch = isTouchLayout();
    this.layoutTouch = touch;
    // act-188 / act-201 / act-214: cleanly spaced mobile thumb-arc with zero rim-riding labels, zero bottom-edge clipping, and upper-left Qi pips clear of thumb!
    const tk = touch ? Math.max(0.68, Math.min(k * 1.04, H / 515)) : k;
    const rInset = safe.right * 0.72, bInset = safe.bottom * 0.42;
    this.stickHome = { x: 142 * tk + safe.left * 0.68, y: H - 118 * tk - bInset }; this.stickSize = 174 * tk;
    const b = this.btns;
    this.ultBesideDock = false;
    if (touch) {
      // Mobile touch mode: Qi pips on UPPER-LEFT outer rim of Attack (clear of right thumb & nestled between Jump and Dart)
      if (b.attack instanceof IronBtn) { b.attack.badgeSide = 1; b.attack.pipArc = [-0.94, 0.36]; b.attack.pipR = 0.62; }
      if (b.special instanceof IronBtn) { b.special.pipArc = [0.58, 0.34]; b.special.pipR = 0.62; }
      b.attack.size = 146 * tk; b.dash.size = 100 * tk; b.special.size = 100 * tk; b.jump.size = 100 * tk;
      b.attack.x = W - 126 * tk - rInset; b.attack.y = H - 116 * tk - bInset;
      b.dash.x = W - 282 * tk - rInset; b.dash.y = H - 92 * tk - bInset;
      b.jump.x = W - 270 * tk - rInset; b.jump.y = H - 240 * tk - bInset;
      b.special.x = W - 126 * tk - rInset; b.special.y = H - 288 * tk - bInset;
      // Dedicated non-overlapping slot left of Dash/Jump so direct-cast 不见刀 stays cleanly reachable during live combat
      b.ult.size = 108 * tk; b.ult.x = W - 392 * tk - rInset; b.ult.y = H - 178 * tk - bInset;
      // 窄横屏上原弧线会穿过角色脚下。沿底排靠近闪避，保留原键径和摇杆空间。
      if (b.ult.x - b.ult.size / 2 < W * 0.6) {
        b.ult.x = b.dash.x - 122 * tk;
        b.ult.y = b.dash.y - 6 * tk;
      }
    } else {
      // Console / PC mode: NO virtual joystick, 4-medallion forged-iron horizontal skill dock centered at bottom; 不见刀 pops cleanly above when 杀意=3
      const cx = safe.left + (W - safe.left - safe.right) * 0.5, dockY = H - 80 * k - bInset, step = 96 * k;
      if (b.attack instanceof IronBtn) { b.attack.badgeSide = 1; b.attack.pipArc = [0, 0.38]; b.attack.pipR = 0.66; }
      if (b.special instanceof IronBtn) { b.special.pipArc = [0, 0.36]; b.special.pipR = 0.66; }
      b.attack.size = 68 * k; b.dash.size = 58 * k; b.jump.size = 58 * k; b.special.size = 58 * k; b.ult.size = 78 * k;
      b.attack.x = cx - 1.5 * step; b.attack.y = dockY - 3 * k;
      b.dash.x = cx - 0.5 * step; b.dash.y = dockY;
      b.jump.x = cx + 0.5 * step; b.jump.y = dockY;
      b.special.x = cx + 1.5 * step; b.special.y = dockY;
      // 矮窗口的控件已达最小尺寸。把满格提示放到远程键外侧，避免遮住角色和脚下预警。
      this.ultBesideDock = H < 450 && W - safe.left - safe.right >= 6.6 * step;
      b.ult.x = this.ultBesideDock ? cx + 2.65 * step : cx;
      b.ult.y = dockY - (this.ultBesideDock ? 8 : 88) * k;
      this.dockGeom = { x: cx, y: dockY + 2 * k, w: step * 3.85, h: 52 * k };
    }
    // (the laid-out places: the 不见刀 button's coming in moves the others from here, see makeWay)
    for (const n of Object.keys(b) as BtnName[]) this.home[n] = { x: b[n].x, y: b[n].y, size: b[n].size };
  }
  private pausePid: number | null = null;
  /** act-217: when a clash / chain QTE owns input, tapping anywhere on the right half (or mouse click) acts as an attack tap */
  duelTapActive = false;
  /** Current QTE cinema letterbox height (CSS px) so bottom skill dock and key labels stay strictly inside the bars */
  cinemaBarH = 0;
  /** True while a duel QTE (clash/chain/arrow) is active: hides overhead enemy HP bars & off-screen arrows so they never clash with QTE prompts */
  inDuel = false;
  /** the portrait was let go over (show.ts opens the menu) */
  onPause: (() => void) | null = null;
  /** 11-18 (用户：「暂停按钮不要了，点头像暂停。」): the portrait medallion (and the purse hung under it) is the pause button now */
  private hitBadge(x: number, y: number) {
    const f = this.flask; if (f instanceof IronHp) return f.hitBadge(x, y);
    const b = f.barAt(), x0 = b.x - f.W * this.k / 2; return x > x0 - 10 && x < x0 + 70 * this.k && y > b.y - 30 * this.k && y < b.y + 60 * this.k;
  }
  private setBadgeDown(on: boolean) { if (this.flask instanceof IronHp) this.flask.down = on; }
  private hitBuildStrip(x: number, y: number) {
    const r = this.buildStripRect;
    return r.w > 0 && x >= r.x - 6 && x <= r.x + r.w + 8 && y >= r.y - 6 && y <= r.y + r.h + 6;
  }
  /** True if (x, y) lands on a top HUD widget or an active action button (excludes the empty left-half joystick region). */
  hitsControl(x: number, y: number): boolean {
    if (!this.on) return false;
    if (this.hitBadge(x, y)) return true;
    if (this.onOpenOwned && this.hitBuildStrip(x, y)) return true;
    for (const b of Object.values(this.btns)) {
      if (b === this.btns.ult && !this.ultUp) continue;
      const hit = b === this.btns.ult
        ? (Math.abs(x - b.x) < Math.max(b.size, this.home.ult?.size ?? b.size) * 0.72 && Math.abs(y - b.y) < Math.max(b.size, this.home.ult?.size ?? b.size) * 0.72)
        : b.hit(x, y);
      if (hit) return true;
    }
    return false;
  }
  /** a finger let go (whatever screen took the touch): its button, the stick, the portrait are freed */
  lift(id: number, inp: Input, cancel = false) {
    if (this.pausePid === id) { this.setBadgeDown(false); this.pausePid = null; }
    if (this.buildPid === id) this.buildPid = null;
    for (const b of Object.values(this.btns)) if (b.pid === id) { b.down = false; b.pid = null; }
    if (cancel) return inp.cancelPointer(id);
    inp.releaseAll(id);
  }
  cancelTouches(inp: Input) {
    if (this.pausePid !== null) this.setBadgeDown(false);
    this.pausePid = this.buildPid = null;
    for (const b of Object.values(this.btns)) { b.down = false; b.pid = null; }
    inp.cancelAll();
  }
  /** touch / mouse: the portrait, the buttons, else (on touch) the bottom-left area is the stick. Returns true if used */
  pointer(type: string, id: number, x: number, y: number, inp: Input, touch = true): boolean {
    const sqteOnly = !this.on && !!this.setpieceQte?.active;
    if (!this.on && !sqteOnly) return false;
    // the portrait (or console pause pill): pressed, it sinks; let go over it, the menu opens (a slip off it cancels)
    if (!sqteOnly) {
      if (type === 'down' && this.pausePid === null && this.hitBadge(x, y)) { this.setBadgeDown(true); this.pausePid = id; return true; }
      if (this.pausePid === id && (type === 'up' || type === 'cancel')) { const fire = type === 'up' && this.hitBadge(x, y); this.setBadgeDown(false); this.pausePid = null; if (fire) this.onPause?.(); return true; }
      if (this.pausePid === id && type === 'move') { this.setBadgeDown(this.hitBadge(x, y)); return true; }
      // act-146: clicking/tapping the top-left learned-moves build strip opens the full 3D 已得 skill sheet directly
      if (type === 'down' && this.buildPid === null && this.onOpenOwned && this.hitBuildStrip(x, y)) { this.buildPid = id; return true; }
      if (this.buildPid === id && (type === 'up' || type === 'cancel')) { const fire = type === 'up' && this.hitBuildStrip(x, y); this.buildPid = null; if (fire) this.onOpenOwned?.(); return true; }
      if (this.buildPid === id && type === 'move') return true;
    }
    if (type === 'down') {
      // act-188: pick the closest matching button (with generous touch hitboxes) so thumbs never fall into dead gaps or hit a neighbor
      let best: AnyBtn | null = null, bestD = 1e9;
      for (const b of Object.values(this.btns)) {
        if (b === this.btns.ult && !this.ultUp) continue;
        if (sqteOnly && !b.root.visible) continue;
        const hit = b === this.btns.ult
          ? (Math.abs(x - b.x) < Math.max(b.size, this.home.ult?.size ?? b.size) * 0.72 && Math.abs(y - b.y) < Math.max(b.size, this.home.ult?.size ?? b.size) * 0.72)
          : b.hit(x, y);
        if (!hit) continue;
        const d = Math.hypot(x - b.x, y - b.y) / Math.max(1, b.size);
        if (d < bestD) { best = b; bestD = d; }
      }
      if (best) {
        if (best.pid !== null) return true;
        best.down = true; best.pid = id; inp.press(best.name, id, touch);
        if (best.name === 'special') inp.aimBegin(id, best.x, best.y, x, y);
        return true;
      }   // act-14 用户：「按操作的按钮不要有音效」
      // act-217: during QTE clash / chain parry, tapping anywhere on the right 65% of screen (or desktop left-click) fires attack!
      if (this.duelTapActive && (!touch || x >= this.L.w * 0.35)) {
        const ab = this.btns.attack;
        ab.down = true; ab.pid = id; inp.press('attack', id, touch);
        return true;
      }
      // the virtual joystick only responds on actual touch input or when touch layout is explicitly active (never on desktop mouse clicks)
      if (!touch && !this.layoutTouch) return false;
      if (inp.stick.id !== null) return false;
      inp.stick.r = this.stickSize * 0.42;
      if (TUNE.stickFixed >= 0.5) {
        if (Math.hypot(x - this.stickHome.x, y - this.stickHome.y) < this.stickSize * 0.95) { inp.stickDown(id, this.stickHome.x, this.stickHome.y, touch); inp.stickMove(id, x, y); return true; }
      } else if (x < this.L.w * 0.42 && y > this.L.h * 0.38) {
        const m = this.stickSize * 0.55, bx = Math.max(m, Math.min(this.L.w * 0.42, x)), by = Math.max(this.L.h * 0.38, Math.min(this.L.h - m, y));
        inp.stickDown(id, bx, by, touch); inp.stickMove(id, x, y); return true;
      }
      return false;
    }
    if (type === 'move') { if (inp.aimMove(id, x, y)) return true; inp.stickMove(id, x, y); return inp.stick.id === id; }
    if (type === 'up' || type === 'cancel') { this.lift(id, inp, type === 'cancel'); return true; }
    return false;
  }
  /** 不见刀满杀意就绪态：直接亮起绝技按钮供随时施放，不再弹出慢放收圈 QTE */
  setUltReady(ready: boolean) {
    const b = this.btns.ult;
    if (ready && !this.ultUp && b instanceof IronBtn) b.kick(1.2, 0xffd060);
    this.ultUp = ready;
    if (b instanceof IronBtn) { b.qteOn = false; b.hot = ready; }
  }
  /** 不见刀 button pops up cleanly whenever 3 bars of 杀意 are full and combat allows casting */
  private ultUp = false;
  private home: Partial<Record<BtnName, { x: number; y: number; size: number }>> = {}; private wayK = 0;
  private makeWay(dt: number) {
    const to = this.ultUp ? 1 : 0; this.wayK += (to - this.wayK) * Math.min(1, dt * 16); if (Math.abs(to - this.wayK) < 1e-3) this.wayK = to;
    const sqte = !this.on && this.setpieceQte?.active ? this.setpieceQte : null;
    const sqTarget = sqte?.targetBtn ?? null;
    const toSqte = sqTarget ? 1 : 0;
    this.sqteK += (toSqte - this.sqteK) * Math.min(1, dt * 18);
    if (Math.abs(toSqte - this.sqteK) < 1e-3) this.sqteK = toSqte;
    const e = this.wayK * this.wayK * (3 - 2 * this.wayK);
    const se = this.sqteK * this.sqteK * (3 - 2 * this.sqteK);
    const barEase = this.sqteBarK * this.sqteBarK * (3 - 2 * this.sqteBarK);
    const sqSlideY = sqte ? (1 - barEase) * 164 * this.k : 0;
    const W = this.W, H = this.H;
    for (const n of Object.keys(this.btns) as BtnName[]) {
      const h = this.home[n], b = this.btns[n]; if (!h) continue;
      if (n === 'ult') {
        b.x = h.x;
        b.y = h.y + (this.layoutTouch ? 18 : this.ultBesideDock ? 0 : 20) * this.k * (1 - e);
        b.size = h.size * (0.65 + 0.35 * e);
        continue;
      }
      if (sqte) {
        const isTarget = n === sqTarget;
        const isLead = n === (sqte.leadBtn ?? this.sqteLastBtn);
        if (sqte.freeMove) {
          b.x = h.x; b.y = h.y + sqSlideY; b.size = h.size;
        } else if (sqte.minimalPrompt) {
          if (isTarget || isLead) {
            // Cinema-minimal prompt: lone centered "斩" medallion tucked cleanly inside bottom 2.39:1 black bar!
            b.size = h.size * (0.86 + 0.14 * se);
            b.x = W * 0.5;
            b.y = H - Math.round(H * 0.064) + sqSlideY * 0.85;
          } else {
            b.x = h.x;
            b.y = H + h.size * 2;
            b.size = h.size * 0.6;
          }
        } else if (this.layoutTouch) {
          if (isTarget || isLead) {
            const grow = (1 + 0.20 * se) * (0.72 + 0.28 * barEase);
            b.size = h.size * grow;
            // Nudge enlarged touch button slightly away from extreme screen border so its gold countdown border never clips
            const pad = b.size * 0.72 + 8;
            b.x = Math.min(W - pad, h.x - 10 * this.k * se);
            b.y = Math.min(H - pad, h.y - 8 * this.k * se) + sqSlideY * 0.85;
          } else {
            b.x = h.x;
            b.y = H + h.size * 2;
            b.size = h.size * 0.6;
          }
        } else {
          if (isTarget) {
            b.x = h.x;
            b.y = h.y - 10 * this.k * se + sqSlideY;
            b.size = h.size * (1 + 0.22 * se);
          } else {
            b.x = h.x;
            b.y = h.y + 6 * this.k * se + sqSlideY;
            b.size = h.size * (1 - 0.18 * se);
          }
        }
        continue;
      }
      if (this.layoutTouch) {
        b.x = h.x; b.y = h.y - this.cinemaBarH * 0.65; b.size = h.size;
      } else {
        const barLift = this.cinemaBarH > 0 ? this.cinemaBarH + 6 : 0;
        b.x = h.x; b.y = h.y - barLift; b.size = h.size;
      }
    }
  }
  /** act-29: a game moment on a button (a cut lands, a perfect dodge) */
  btnKick(n: BtnName, k: number, col?: number) { const b = this.btns[n]; if (b instanceof IronBtn) b.kick(k, col); }
  /** act-29: the dart's aim on screen (x right, y up), or null */
  setAim(a: { x: number; y: number } | null) { const b = this.btns.special; if (b instanceof IronBtn) b.aim = a; }
  setCooldowns(c: Record<BtnName, number>) { for (const n of Object.keys(c) as BtnName[]) this.btns[n].cd = c[n]; }
  /** charges left on a button (the darts); only the iron buttons show them */
  /** the move links open now (act-18): a hint per button, or null */
  setHints(h: Partial<Record<BtnName, HintKey | null>>) { for (const n of Object.keys(this.btns) as BtnName[]) { const b = this.btns[n]; if (b instanceof IronBtn) { b.hint = h[n] ?? null; b.talk = h[n] === 'talk'; } } }
  setPips(n: BtnName, left: number, max: number) { const b = this.btns[n] as { pips?: number; pipMax?: number }; if ('pipMax' in b) { b.pips = left; b.pipMax = max; } }
  /** 11-17 气: the lamps over the cut button (a share fills the next lamp part-way); hold = a bar staked in the stance (its lamp blinks) */
  setQi(qi: number, max: number, hold: boolean) { const b = this.btns.attack as { pips?: number; pipMax?: number; pipHold?: boolean }; if ('pipMax' in b) { b.pips = qi; b.pipMax = max; b.pipHold = hold; } }
  /** 11-17 / act-214: the stance refused for want of 气 — the cut button shakes & empty Qi pips flash crimson */
  denyAttack() { (this.btns.attack as { deny?: () => void }).deny?.(); }
  /** act-214: dart throw refused while quiver is empty — the dart button shakes & empty dart pips flash crimson */
  denyDart() { (this.btns.special as { deny?: () => void }).deny?.(); }
  private newBar(elite = false, boss = false): Bar {
    // act-73 反馈 (用户：「我要的是所有血条都符合这个逻辑……垫在后面的我感觉白色效果会更好点」): the lost piece is white on every bar
    // (it was a muted copper, too close to the red to read)
    const p = PALETTE[this.skin], g = new THREE.Group();
    g.userData.noTilt = true;
    const back = flat(elite ? ELITE_BACK : p.foeBack), lag = flat(HP_LAG), fill = flat(elite ? ELITE_FILL : p.foeFill);
    const pBack = flat(elite ? ELITE_BACK : p.foeBack), pLag = flat(HP_LAG), pFill = flat(POISE_COL);
    back.renderOrder = 40; lag.renderOrder = 41; fill.renderOrder = 42;
    pBack.renderOrder = 40; pLag.renderOrder = 41; pFill.renderOrder = 42;
    pBack.visible = pLag.visible = pFill.visible = false;
    let rim: THREE.Mesh | undefined, sheen: THREE.Mesh | undefined, gemBg: THREE.Mesh | undefined, gem: THREE.Mesh | undefined, stud: THREE.Mesh | undefined;
    if (elite) {
      rim = flat(ELITE_RIM); rim.renderOrder = 39;
      sheen = flat(ELITE_SHEEN); sheen.renderOrder = 43;
      gemBg = flat(ELITE_BACK); gemBg.renderOrder = 44; gemBg.rotation.z = Math.PI / 4;
      gem = flat(ELITE_GEM); gem.renderOrder = 45; gem.rotation.z = Math.PI / 4;
      stud = flat(ELITE_RIM); stud.renderOrder = 44; stud.rotation.z = Math.PI / 4;
      g.add(rim, back, lag, fill, sheen, gemBg, gem, stud, pBack, pLag, pFill);
    } else {
      g.add(back, lag, fill, pBack, pLag, pFill);
    }
    const gate = boss ? flat(ELITE_BACK) : undefined;
    if (gate) { gate.renderOrder = 46; g.add(gate); }
    this.L.scene.add(g); batchUi(g, true);
    return { g, back, lag, fill, gate, shown: 1, lagV: 1, hold: 0, elite, rim, sheen, gemBg, gem, stud, pBack, pLag, pFill, pShown: 1, pLagV: 1, pHold: 0 };
  }
  private drawBar(b: Bar, x: number, y: number, w: number, h: number, frac: number, dt: number, poise?: { frac: number; broken: boolean; h: number } | null) {
    // the lost piece holds still a moment after each drop (a flurry piles into one piece), then closes in — the same as her own bar
    if (frac < b.shown - 1e-6) b.hold = HP_LAG_HOLD; b.hold = Math.max(0, b.hold - dt);
    const L = this.L; b.shown = frac; b.lagV = closeLag(b.lagV, frac, b.hold, dt);
    L.at(x, y, 0, b.g.position); const u = L.px(1), bk = Math.max(1, this.k);
    if (b.rim) b.rim.scale.set((w + 8 * bk) * u, (h + 8 * bk) * u, 1);
    b.back.scale.set((w + 4 * bk) * u, (h + 4 * bk) * u, 1); b.lag.scale.set(Math.max(1e-4, w * b.lagV) * u, h * u, 1); b.fill.scale.set(Math.max(1e-4, w * frac) * u, h * u, 1);
    b.lag.position.x = (-w / 2 + (w * b.lagV) / 2) * u; b.fill.position.x = (-w / 2 + (w * frac) / 2) * u;
    if (b.sheen) {
      const sh = Math.max(2 * bk, h * 0.24);
      b.sheen.visible = frac > 0.005;
      b.sheen.scale.set(Math.max(1e-4, w * frac) * u, sh * u, 1);
      b.sheen.position.set((-w / 2 + (w * frac) / 2) * u, (h / 2 - sh / 2) * u, 0);
    }
    if (b.gemBg && b.gem && b.stud) {
      const ds = (h + 5 * bk) * u, is = (h + 0.5 * bk) * u, ss = (h * 0.52) * u;
      b.gemBg.position.set((-w / 2 - 4 * bk) * u, 0, 0); b.gemBg.scale.set(ds, ds, 1);
      b.gem.position.set((-w / 2 - 4 * bk) * u, 0, 0); b.gem.scale.set(is, is, 1);
      b.stud.position.set((w / 2 + 4 * bk) * u, 0, 0); b.stud.scale.set(ss, ss, 1);
    }
    if (poise) {
      const pf = Math.max(0, Math.min(1, poise.frac));
      if (poise.broken) { b.pShown = pf; b.pLagV = pf; b.pHold = 0; }
      else {
        if (pf < b.pShown - 1e-6) b.pHold = HP_LAG_HOLD * 0.7;
        b.pHold = Math.max(0, b.pHold - dt); b.pShown = pf;
        b.pLagV = pf > b.pLagV ? pf : closeLag(b.pLagV, pf, b.pHold, dt);
      }
      const ph = poise.h, py = -(h / 2 + ph / 2 + (b.elite ? 6 : 4) * bk) * u;
      b.pBack.visible = b.pLag.visible = b.pFill.visible = true;
      b.pBack.position.set(0, py, 0); b.pBack.scale.set((w + 4 * bk) * u, (ph + 2 * bk) * u, 1);
      b.pLag.position.set((-w / 2 + (w * b.pLagV) / 2) * u, py, 0); b.pLag.scale.set(Math.max(1e-4, w * b.pLagV) * u, ph * u, 1);
      b.pFill.position.set((-w / 2 + (w * pf) / 2) * u, py, 0); b.pFill.scale.set(Math.max(1e-4, w * pf) * u, ph * u, 1);
      const pm = b.pFill.material as THREE.MeshBasicMaterial;
      pm.color.setHex(poise.broken ? ((Math.floor(performance.now() / 85) & 1) ? POISE_BRK_A : POISE_BRK_B) : POISE_COL);
    } else {
      b.pBack.visible = b.pLag.visible = b.pFill.visible = false;
    }
  }
  /** The walk accepts a drag anywhere. Keep the ring on screen without shifting the input origin. */
  showWalkStick(inp: Input) {
    if (inp.lastDevice !== 'touch') return null;
    const s = inp.stick, p = this.walkStick, safe = this.safe;
    const cx = s.id === null ? this.stickHome.x : s.ox, cy = s.id === null ? this.stickHome.y : s.oy;
    p.size = this.stickSize;
    const r = p.size * 0.58; // leave room for the raised rim in perspective
    p.x = Math.max(safe.left + r, Math.min(cx, this.W - safe.right - r));
    const top = p.x + r > this.W - safe.topRight ? Math.max(safe.top, safe.capsuleBottom) : safe.top;
    p.y = Math.max(top + r, Math.min(cy, this.H - safe.bottom - r));
    this.stick.root.visible = true;
    this.stick.update(s, this.stickHome, p.size);
    if (cx !== p.x || cy !== p.y) this.L.at(p.x, p.y, 0, this.stick.root.position);
    return p;
  }
  update(dt: number, inp: Input, foes: Foe[]) {
    const dev = inp.lastDevice, wantTouch = isTouchLayout(dev);
    if (wantTouch !== this.layoutTouch) this.layout(this.W, this.H);
    const sqte = !this.on && this.setpieceQte?.active ? this.setpieceQte : null;
    if (sqte) {
      const wantBar = sqte.barShow ? 1 : 0;
      const rate = wantBar ? 18 : 34;
      this.sqteBarK += (wantBar - this.sqteBarK) * Math.min(1, dt * rate);
      if (Math.abs(wantBar - this.sqteBarK) < 0.015) this.sqteBarK = wantBar;
    } else {
      this.sqteBarK = 0;
    }
    const barEase = this.sqteBarK * this.sqteBarK * (3 - 2 * this.sqteBarK);
    const sqteShowBtns = !!sqte && this.sqteBarK > 0.14;
    const sqteTouchBtn = sqte?.leadBtn ?? this.sqteLastBtn;
    this.stick.root.visible = (this.on && wantTouch) || (sqteShowBtns && wantTouch && !sqte?.minimalPrompt && (sqte?.freeMove || inp.stick.id !== null));
    this.dockRail.visible = (this.on || (sqteShowBtns && !sqte?.minimalPrompt)) && !wantTouch;
    if (this.dockRail.visible) {
      const dg = this.dockGeom, u = this.L.px(1, -12);
      const barLift = this.cinemaBarH > 0 ? this.cinemaBarH + 6 : 0;
      const sqSlideY = sqte ? (1 - barEase) * 164 * this.k : 0;
      this.L.at(dg.x, dg.y - barLift + sqSlideY, -12, this.dockRail.position);
      this.dockRail.scale.set(dg.w * u, dg.h * u, dg.h * u);
    }
    // 不见刀 button appears cleanly when 3 bars of 杀意 are full (direct cast, no QTE ring)
    const ultBtn = this.btns.ult;
    ultBtn.cd = 0;
    if (ultBtn instanceof IronBtn) {
      ultBtn.hot = this.ultUp;
      ultBtn.qteOn = false;
    }
    const actOnly = !this.on && !sqte && !!this.actionPrompt?.active;
    for (const n of Object.keys(this.btns) as BtnName[]) {
      const b = this.btns[n];
      const isActBtn = actOnly && b === this.btns.attack;
      const isSqteBtn = sqteShowBtns && n !== 'ult' && (sqte?.freeMove ? n !== 'special' : ((!sqte?.minimalPrompt && !wantTouch) || n === sqteTouchBtn));
      const on = isActBtn || isSqteBtn || (this.on && (b !== this.btns.ult || this.ultUp));
      b.root.visible = on;
      if (b instanceof IronBtn) {
        b.iconG.visible = on;
        if (isSqteBtn && sqte) {
          const isTgt = sqte.targetBtn === n;
          b.cd = 0;
          b.talk = false;
          b.hint = null;
          b.qteKeepIcon = true;
          b.qteAccent = isTgt ? sqte.accentColor : null;
          b.hot = isTgt;
          b.now = isTgt && sqte.flashWhite;
          b.charge = isTgt && (sqte.holdMode || sqte.mashMode) ? sqte.charge : 0;
          b.down = sqte.freeMove ? b.pid !== null : isTgt && sqte.holdMode && sqte.charge > 0.05 && !sqte.flashWhite;
        } else if (!actOnly) {
          b.qteAccent = null;
          b.qteKeepIcon = false;
        }
      }
    }
    if (actOnly && this.actionPrompt) {
      const ab = this.btns.attack;
      if (ab instanceof IronBtn) { ab.talk = false; ab.hint = null; }
      ab.hot = true;
      ab.down = this.actionPrompt.holding;
      ab.charge = this.actionPrompt.hold ? this.actionPrompt.frac : 0;
      (ab as { now?: boolean }).now = !this.actionPrompt.hold || this.actionPrompt.frac >= 0.85;
    }
    const showHpBrief = !!sqte && sqte.hpFlashT > 0;
    this.flask.root.visible = this.on || showHpBrief;
    this.makeWay(dt);
    if (this.on || sqteShowBtns) {
      if (wantTouch && this.stick.root.visible) this.stick.update(inp.stick, this.stickHome, this.stickSize);
      for (const b of Object.values(this.btns)) if (b !== this.btns.ult || (this.on && this.ultUp)) b.update(dt);
    } else if (actOnly) {
      this.btns.attack.update(dt);
    }
    this.markFrame(dt);
    // act-28 / device-adaptive HUD:
    //   Touch mode: clean action words under the thumb-arc shields + QTE-only ult pop-in + hold-stance cue
    //   Console/PC mode: 4-medallion forged-iron skill dock with crisp pixel keycaps (J/K/空格/L); 不见刀 pops above ONLY during QTE
    const dpr = this.L.dpr || 1, uni = HUD_FONT.unified;
    const pkBase = Math.max(1, Math.round(Math.max(wantTouch ? 15.5 : 14, (wantTouch ? 16.5 : 15) * this.k) * dpr / PIX_H));
    const lh = (PIX_H + (uni ? 4 : 2)) * pkBase / dpr;
    for (const n of Object.keys(this.btns) as BtnName[]) {
      const b = this.btns[n];
      const isTalk = n === 'attack' && b instanceof IronBtn && b.talk;
      const isDbl = n === 'jump' && b instanceof IronBtn && b.hint === 'dbl';
      const word = isTalk ? '交谈' : isDbl ? '二段跳' : n === 'ult' ? this.ultLabel : ACTION_WORD[n];
      const isActBtn = actOnly && n === 'attack';
      const isSqteBtn = sqteShowBtns && n !== 'ult' && (sqte?.freeMove ? n !== 'special' : ((!sqte?.minimalPrompt && !wantTouch) || n === sqteTouchBtn));
      if ((!this.on && !isActBtn && !isSqteBtn) || (n === 'ult' && (!this.on || !this.ultUp))) {
        this.hideBadge(n);
        this.L.text.hide('act.btn.' + n);
        if (n === 'attack') this.L.text.hide('act.btn.attackSub');
        continue;
      }
      // Keep English action labels cleanly within dock button spacing on narrow viewports (e.g. 932x430)
      const maxLblW = wantTouch ? b.size * 1.15 : 88 * this.k;
      const pk = (language === 'en' && pixTextW(word, pkBase, dpr) > maxLblW && pkBase > 1) ? Math.max(1, pkBase - 1) : pkBase;
      const lblCol = n === 'ult' ? '#fff4b8' : isDbl ? '#d8f8ff' : '#faf2e0';
      const lblBot = n === 'ult' ? '#e8b648' : isDbl ? '#7ad8f4' : '#d4c4a2';
      if (wantTouch) {
        // Mobile touch thumb-arc: ZERO keycaps ever; during Setpiece QTE show ZERO text under buttons!
        this.hideBadge(n);
        if (isSqteBtn) {
          this.L.text.hide('act.btn.' + n);
        } else {
          const y = Math.min(this.H - this.cinemaBarH - lh * 0.65 - 6, b.y + b.size * 0.5 + lh * 0.44 + 2 * this.k);
          this.L.text.set('act.btn.' + n, { text: word, x: b.x, y, pix: pk, bold: uni, botCol: lblBot, color: lblCol, outline: '#140c0a', align: 'center', visible: true });
        }
        if (n === 'attack') this.L.text.hide('act.btn.attackSub');
      } else {
        const isSqteTgt = isSqteBtn && sqte?.targetBtn === n;
        const badgeH = (n === 'ult' || isSqteTgt) ? Math.max(20, 23 * this.k) : Math.max(17, 20 * this.k);
        const by = b.y + b.size * 0.34;
        if (dev === 'pad') {
          const gi = BIND.pad[n][0], a = glyphArt(gi);
          this.showTexBadge(n, glyphTex(gi), a.w, GLYPH_H, b.x + b.size * 0.38, by, badgeH);
        } else {
          const kc = keyCapTex(actKey(n), n === 'ult' || isSqteTgt);
          if (kc) {
            // wider keycaps (e.g. 空格) anchor slightly right so the center skill emblem stays unobscured
            const extraX = kc.w > kc.h ? Math.min(10 * this.k, ((kc.w - kc.h) / kc.h) * badgeH * 0.32) : 0;
            this.showTexBadge(n, kc.tex, kc.w, kc.h, b.x + b.size * 0.38 + extraX, by, badgeH);
          } else this.hideBadge(n);
        }
        const gm = this.glyphs[n];
        if (gm) (gm.material as THREE.MeshBasicMaterial).opacity = isSqteBtn ? barEase : 1;
        if (isSqteBtn) {
          // Setpiece QTE: keep only the native keycap / gamepad glyph, ZERO extra text!
          this.L.text.hide('act.btn.' + n);
        } else {
          const barLift = this.cinemaBarH > 0 ? this.cinemaBarH + 6 : 0;
          const above = n === 'ult' && !this.ultBesideDock;
          const rawLy = above
            ? b.y - b.size * 0.55 - lh * 0.55
            : (this.dockGeom.y - barLift) + this.dockGeom.h * 0.5 + lh * 0.55 + 6 * this.k;
          const ly = above ? rawLy : Math.min(this.H - this.cinemaBarH - lh * 0.55 - 4, rawLy);
          this.L.text.set('act.btn.' + n, { text: word, x: b.x, y: ly, pix: pk, bold: uni, botCol: lblBot, color: lblCol, outline: '#140c0a', align: 'center', visible: true });
        }
        if (n === 'attack') this.L.text.hide('act.btn.attackSub');
      }
    }
    // No permanent top-right pause button (portrait tap + Esc/Start pause cleanly)
    this.hideBadge('pause');
    this.L.text.hide('act.pauseHint');
    this.pausePillRect = { x: 0, y: 0, w: 0, h: 0 };
    this.L.text.hide('act.lowhp');
    this.L.text.hide('act.ultReady');
    if (this.flask instanceof IronHp) this.flask.intent = this.intent;
    this.flask.update(dt); this.sparks.update(dt);
    const st = this.flask.st, bar = this.flask.barAt();
    if (this.flask instanceof IronHp) this.L.text.hide('act.hp');   // act-34: the iron bar draws its own number, tilted with it
    else this.L.text.set('act.hp', { text: `${Math.max(0, Math.round(st.hp))} / ${st.maxHp}`, x: bar.x, y: bar.y, ...(uni ? { pix: Math.max(1, Math.round(bar.h * 0.82 * dpr / PIX_H)), bold: true, botCol: '#e6cea0' } : { cell: Math.max(1, Math.round(bar.h * 0.62 / 5)) }), color: '#fff4da', outline: '#21100e', align: 'center', visible: this.on });
    // the purse: the count runs up to the real one, the coin hops on each step (act-29). 11-18 (用户：「把游戏中的货币放在头像下面，同样的
    // 透视关系」): the iron skin hangs it under the portrait, part of that piece (ironUi.ts IronHp); the other two skins keep a coin and
    // a count under their bar's left end
    { const want = this.coins, was = Math.floor(this.coinShown);
      if (want < this.coinShown) this.coinShown = want; else if (want > this.coinShown) this.coinShown = Math.min(want, this.coinShown + Math.max(12, (want - this.coinShown) * 6) * dt);
      if (Math.floor(this.coinShown) !== was) this.coinHop = 1; this.coinHop = Math.max(0, this.coinHop - dt * 6); }
    const shown = Math.floor(this.coinShown), hop = Math.sin(this.coinHop * Math.PI);
    if (this.flask instanceof IronHp) {
      this.flask.coins = shown; this.flask.iron = this.iron; this.flask.herb = this.herb; this.flask.coinHop = this.coinHop; this.flask.showMeta = this.showMeta;
      if (this.coinIcon) this.coinIcon.visible = false; this.L.text.hide('act.coins');
    } else {
      if (!this.coinIcon) {
        const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xd09040 }), d = new THREE.MeshBasicMaterial({ color: 0x5a3a18 });
        const bar = (w: number, h: number, x: number, y: number, mat: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), mat); b.position.set(x, y, 0); g.add(b); };
        bar(1, 0.36, 0, 0.32, m); bar(1, 0.36, 0, -0.32, m); bar(0.36, 0.3, -0.32, 0, m); bar(0.36, 0.3, 0.32, 0, m); bar(0.28, 0.28, 0, 0, d);
        this.L.scene.add(g); batchUi(g); this.coinIcon = g;
      }
      const coinCell = Math.max(2, Math.round(4 * this.k)), b = this.flask.barAt(), cx = b.x - this.flask.W * this.k / 2 + 12 * this.k, cy = b.y + b.h / 2 + 22 * this.k;
      this.coinIcon.visible = this.on; this.L.at(cx, cy - hop * 4 * this.k, 2, this.coinIcon.position); this.coinIcon.scale.setScalar(this.L.px(18 * this.k) * (1 + 0.25 * hop)); this.coinIcon.rotation.y = hop * 0.8;
      this.L.text.set('act.coins', { text: `${shown}  ${this.iron}  ${this.herb}`, x: cx + 16 * this.k, y: cy, ...(uni ? { pix: Math.max(1, Math.round(16 * this.k * dpr / PIX_H)), bold: true, botCol: '#e0a848' } : { cell: coinCell }), color: this.coinHop > 0 ? '#fff6c8' : '#ffe494', outline: '#21100e', align: 'left', visible: this.on });
    }
    // act-118: live combo variety readout (right edge, shown only during active combos) & active synergy badges (under portrait)
    const safe = uiSafeInsets(this.L.w, this.L.h);
    const dprH = this.L.dpr || 1, pkC = this.L.h >= 540 ? Math.max(2, Math.round(Math.max(26, 30 * this.k) * dprH / PIX_H)) : Math.max(1, Math.round(Math.max(18, 22 * this.k) * dprH / PIX_H));
    const showCombo = this.on && this.combo.hits >= 2 && this.combo.frac > 0.01;
    if (showCombo) {
      const col = this.combo.bonus >= 45 ? '#fff29c' : this.combo.bonus >= 30 ? '#ffd08a' : this.combo.bonus >= 15 ? '#b4ffe2' : '#faf2e0';
      const bot = this.combo.bonus >= 45 ? '#e8b638' : this.combo.bonus >= 30 ? '#e8823c' : this.combo.bonus >= 15 ? '#48c89c' : '#cfc09e';
      const rx = this.L.w - Math.max(24 * this.k, safe.right + 16), ry = Math.max(this.L.h * 0.30, safe.capsuleBottom + 18);
      if (uni) {
        this.L.text.set('act.combo', { text: `${this.combo.hits} ${localize('连击')}`, x: rx, y: ry, pix: pkC, bold: true, botCol: bot, slant: 0.14, color: col, outline: '#140c0a', align: 'right', visible: true });
        if (this.combo.bonus > 0) this.L.text.set('act.comboSub', { text: `${localize('变招')} +${this.combo.bonus}%`, x: rx, y: ry + (pkC >= 2 ? 32 : 24) * this.k, pix: Math.max(1, Math.round(pkC * 0.56)), bold: true, botCol: bot, color: col, outline: '#140c0a', align: 'right', visible: true });
        else this.L.text.hide('act.comboSub');
      } else {
        this.L.text.set('act.combo', { text: `${this.combo.hits} ${localize('连击')}`, x: rx, y: ry, bodyPx: Math.max(20, 24 * this.k), color: col, outline: '#140c0a', align: 'right', visible: true });
        if (this.combo.bonus > 0) this.L.text.set('act.comboSub', { text: `${localize('变招')} +${this.combo.bonus}%`, x: rx, y: ry + 26 * this.k, bodyPx: Math.max(14, 17 * this.k), color: col, outline: '#140c0a', align: 'right', visible: true });
        else this.L.text.hide('act.comboSub');
      }
    } else {
      this.L.text.hide('act.combo'); this.L.text.hide('act.comboSub');
    }
    const fk = Math.max(0.66, 0.88 * this.k), topBase = Math.max(44, 54 * this.k) + safe.top * 0.65;
    const leftX = Math.max(20, 48 * this.k - 16 * fk) + safe.left;
    let curY = topBase + 100 * fk;
    this.L.text.hide('act.syn');
    this.hudPlates.hide('hud.syn');
    // act-215: Purely graphical, text-free Build & Schools emblem strip under the coin bar (clickable to open 刀客总览)
    const ms = this.buildInfo.manuals;
    this.L.text.hide('act.buildM');
    this.L.text.hide('act.buildB');
    if (this.on) {
      this.hudPlates.setBuildPanel('hud.skills', {
        manualCount: ms.length,
        schools: this.synergies,
        x: leftX,
        y: curY,
        scale: wantTouch || this.H < 540 ? 0.94 : 0.96,
        visible: true,
      });
      const r = this.hudPlates.getRect('hud.skills');
      if (r) {
        this.buildStripRect = r;
        curY = r.y + r.h + 10 * fk;
      } else {
        this.buildStripRect = { x: 0, y: 0, w: 0, h: 0 };
      }
    } else {
      this.hudPlates.hide('hud.skills');
      this.buildStripRect = { x: 0, y: 0, w: 0, h: 0 };
    }
    this.feedAt.x = leftX;
    this.feedAt.y = Math.max(topBase + 108 * fk, curY + 4 * fk);
    // bars over the foes (the chief: the long bar at the top instead; elites: larger forged-gold framed bar + '精英' tag)
    const live = new Set<number>(), liveElites = new Set<number>();
    const occupied = this.combatLabels;
    occupied.length = 0;
    // Reserve only the visible reward ribbons. Keep the lane clear when the feed is empty.
    if (this.on) for (const reward of this.rewardBounds) occupied.push(reward);
    // Use the real per-skin bar anchor, layout scale, and safe insets. Keep the
    // narrow purse / build panel independent from the longer HP bar above it.
    const frame: LabelFrame = this.labelFrame = { width: this.L.w, height: this.L.h, corner: [
      { right: bar.x + (this.flask.W / 2 + 26) * fk, bottom: bar.y + 43 * fk },
      { right: Math.max(leftX + 128 * fk, this.buildStripRect.x + this.buildStripRect.w), bottom: this.feedAt.y },
    ] };
    const hpUi = worldToUi(this.heroAt.clone().add(V3(0, 1, 0)));
    if (this.on && !this.inDuel && hpUi.z < 1) {
      frame.hero = { x: hpUi.x, y: hpUi.y, halfW: 17 * this.k, halfH: 26 * this.k };
      occupied.push(frame.hero);
    }
    const elPk = Math.max(1, Math.round(Math.max(11, 12 * this.k) * dprH / PIX_H));
    for (const f of foes) {
      if (isBoss(f) || f.kind === 'dummy') continue;   // wp/foes: isBoss
      let b = this.bars.get(f.uid);
      // a fresh kill keeps its bar over the falling body until the white piece of the last blow has closed
      if (f.st === 'dead') { if (!b || b.lagV <= 0.002) continue; }
      else if (!b) { b = this.newBar(!!f.elite); this.bars.set(f.uid, b); }
      live.add(f.uid);
      const p = worldToUi(f.a.head().add(V3(0, f.elite ? 0.55 : 0.45, 0)));
      const vis = this.on && !this.inDuel && p.z < 1 && f.a.root.visible;
      b.g.visible = vis;
      const bw = (f.elite ? 92 : 58) * this.k, bh = (f.elite ? 12 : 8) * this.k;
      const poise = f.st !== 'dead' && f.d.poise > 0 ? { frac: f.brokenT > 0 ? f.brokenT / POISE_BREAK_DUR : f.poise / Math.max(1, poiseCap(f)), broken: f.brokenT > 0, h: Math.max(3, (f.elite ? 4.5 : 3.5) * this.k) } : null;
      if (vis && p.x > -bw && p.x < this.L.w + bw && p.y > 0 && p.y < this.L.h) {
        const above = bh / 2 + (f.elite ? 23 : 3) * this.k;
        const below = bh / 2 + (poise ? poise.h + 7 * this.k : 3 * this.k);
        const box = { x: p.x, y: p.y + (below - above) / 2, halfW: bw / 2 + (f.elite ? 13 : 3) * this.k, halfH: (above + below) / 2 };
        const lift = liftLabel(box, occupied, b.g.userData.lift ?? 0, dt, 52 * this.k, safe.top + 4, frame);
        p.x = box.x;
        p.y -= lift;
        b.g.userData.lift = lift;
      }
      this.drawBar(b, p.x, p.y, bw, bh, f.st === 'dead' ? 0 : f.hp / f.maxHp, dt, poise);
      if (f.elite && vis && f.st !== 'dead') {
        liveElites.add(f.uid); this.eliteTags.add(f.uid);
        this.L.text.set('act.el.' + f.uid, { text: localize('精英'), x: p.x, y: p.y - (bh / 2 + 12 * this.k), pix: elPk, bold: uni, botCol: '#d89c36', color: '#fff2b0', outline: '#140c0a', align: 'center', visible: true });
      }
    }
    for (const [uid, b] of this.bars) if (!live.has(uid)) { b.g.parent?.remove(b.g); this.bars.delete(uid); }
    layoutCombatPops(occupied, frame, dt, this.on && !this.inDuel);
    for (const uid of [...this.eliteTags]) if (!liveElites.has(uid)) { this.L.text.hide('act.el.' + uid); this.eliteTags.delete(uid); }
    // Off-screen foes: crisp pixel triangle arrow on the screen edge pointing INWARD toward the player (gold-white pulse when attacking)
    let nm = 0; const W = this.L.w, H = this.L.h, pad = 26 * this.k, nowMs = performance.now();
    const padL = Math.max(pad, safe.left + 20), padR = Math.max(pad, safe.right + 20);
    const padT = Math.max(pad, safe.top + 20), padB = Math.max(pad, safe.bottom + 20);
    const hx = hpUi.z < 1 ? Math.max(padL * 1.6, Math.min(W - padR * 1.6, hpUi.x)) : W / 2;
    const hy = hpUi.z < 1 ? Math.max(padT * 1.6, Math.min(H - padB * 1.6, hpUi.y)) : H / 2;
    const hotNow = new Set<number>();
    for (const f of foes) {
      if (f.st === 'dead' || f.kind === 'dummy' || nm >= 10) continue;
      const q = worldToUi(f.pos.clone().setY(1)); if (q.z < 1 && q.x > 0 && q.x < W && q.y > 0 && q.y < H) continue;
      let dx = q.x - hx, dy = q.y - hy; if (q.z >= 1) { dx = -dx; dy = -dy; }
      const sX = dx > 1e-3 ? (W - padR - hx) / dx : dx < -1e-3 ? (padL - hx) / dx : 1e9;
      const sY = dy > 1e-3 ? (H - padB - hy) / dy : dy < -1e-3 ? (padT - hy) / dy : 1e9;
      const s = Math.min(sX, sY);
      const len = Math.max(1e-3, Math.hypot(dx, dy));
      const inX = -dx / len, inY = -dy / len;
      const dist = Math.hypot(f.pos.x - this.heroAt.x, f.pos.z - this.heroAt.z), near = Math.max(0, Math.min(1, 1 - (dist - 6) / 14));
      const danger = f.st === 'windup' || (f.st === 'strike' && !!f.lunge);
      const imminent = f.st === 'windup' && (f.dur - f.t) < 0.38;
      // Subtle inward lunge pulse toward the player so approaching foes read immediately
      const nudge = (danger ? 4.5 : 2.5 * (0.4 + 0.6 * near)) * this.k * (0.5 + 0.5 * Math.sin(nowMs / (danger ? 65 : 150)));
      let x = hx + dx * s + inX * nudge, y = hy + dy * s + inY * nudge;
      if (safe.capsuleBottom > 0 && y < safe.capsuleBottom + 16 && x > W - safe.topRight - 16) {
        x = Math.min(x, W - safe.topRight - 18);
      }
      let m = this.marks[nm]; if (!m) { m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: arcTex(), transparent: true, depthWrite: false, depthTest: false })); m.renderOrder = 43; this.L.scene.add(m); this.marks.push(m); }
      if (danger && this.on) {
        hotNow.add(f.uid);
        if (!this.offDanger.has(f.uid)) {
          const pan = Math.max(-0.8, Math.min(0.8, (x - W / 2) / Math.max(1, W / 2)));
          cue('dangerOff', 0.55 + 0.45 * near, pan);
        }
      }
      const mat = m.material as THREE.MeshBasicMaterial;
      const wantTex = danger ? arcHotTex() : arcTex();
      if (mat.map !== wantTex) { mat.map = wantTex; mat.needsUpdate = true; }
      this.L.at(x, y, 0, m.position);
      const sz = danger ? (40 + 10 * near + (imminent ? 6 : 0)) : (32 + 10 * near);
      m.scale.setScalar(this.L.px(sz * this.k));
      // Three.js UI +Y is up while screen +y is down: inward vector (inX, -inY) -> atan2(-inY, inX) = atan2(dy, -dx)
      m.rotation.z = Math.atan2(dy, -dx);
      mat.opacity = danger ? (0.82 + 0.18 * Math.sin(nowMs / (imminent ? 38 : 65))) : (0.68 + 0.30 * near);
      m.visible = this.on && !this.inDuel; nm++;
    }
    this.offDanger = hotNow;
    for (let i = nm; i < this.marks.length; i++) this.marks[i].visible = false;
    const chief = foes.find(f => isBoss(f) && f.st !== 'dead');   // wp/foes: isBoss
    if (chief) {
      if (!this.boss) this.boss = this.newBar(true, true);
      const bPoise = chief.d.poise > 0 ? { frac: chief.brokenT > 0 ? chief.brokenT / POISE_BREAK_DUR : chief.poise / Math.max(1, poiseCap(chief)), broken: chief.brokenT > 0, h: Math.max(4, 6 * this.k) } : null;
      const bossCx = safe.left + (this.L.w - safe.left - safe.topRight) * 0.5;
      const bossY = Math.max(29, 42 * this.k) + safe.top * 0.6;
      const bossMaxW = Math.max(180, (this.L.w - safe.left - safe.topRight) * 0.44);
      const w = Math.min(560 * this.k, bossMaxW), h = 13 * this.k;
      this.boss.g.visible = this.on; this.drawBar(this.boss, bossCx, bossY, w, h, chief.hp / chief.maxHp, dt, bPoise);
      // 只标当前能打到的血线，破甲、跳过阶段或进入末段时与实际伤害判定同步。
      const mark = this.boss.gate, floor = bossGateFloor(chief);
      if (mark) {
        mark.visible = floor > 0;
        mark.position.x = this.L.px(w) * (floor / chief.maxHp - 0.5);
        mark.scale.set(this.L.px(Math.max(2, 4 * this.k)), this.L.px(h + 4), 1);
      }
      if (this.bossName !== chief.d.name) { this.bossName = chief.d.name; }
      const hint = chief.inv > 0 && typeof chief.mem?.barrierLabel === 'string' ? localize(chief.mem.barrierLabel) : '';
      const name = localize(chief.d.name);
      const bCol = hint ? '#fff2a0' : '#fff0c8';
      const bBot = hint ? '#e0a838' : '#d8b478';
      const bossPk = Math.max(1, Math.round(Math.max(14, 17 * this.k) * dprH / PIX_H));
      // 旧式 cell 字库只有数字。首领名和破阵提示始终用完整字库，窄屏优先保留提示。
      const full = hint ? `${name} · ${hint}` : name;
      const bLbl = hint && pixTextW(full, bossPk, dprH) > w ? hint : full;
      this.L.text.set('act.boss', {
        text: bLbl, x: bossCx, y: 18 * this.k + safe.top * 0.6,
        pix: bossPk, bold: true, botCol: bBot, scale: Math.min(1, w / pixTextW(bLbl, bossPk, dprH)),
        color: bCol, outline: '#140c0a', align: 'center', visible: this.on,
      });
    } else { if (this.boss) { this.boss.g.parent?.remove(this.boss.g); this.boss = null; } this.L.text.hide('act.boss'); }
  }
}
