// act-36 / act-136 / act-199: Steam 主机级 3D 选牌与据点交互系统（Ghost of Tsushima × Black Myth: Wukong）
//   · 遗卷刀谱（v3_01）：左侧 3 行纯招名索引（386×86） + 右侧大画幅实时 3D 演武场（MoveStage）；
//   · 流派秘传（v3_02）：3 块哑光玄墨矿彩竖碑（蓝→紫→金），渐进披露——非聚焦碑 274×408 大留白，仅聚焦碑 388×474 展开翠玉数值跃迁框；
//   · 孙婆婆悟性牌阵（v3_05）与冯铁臂古窑锻坊（v3_06）：顶底通栏 1px 铜金细线主机栏 + 无底框四角准星 3D 器物大展台。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { clock } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TIER_NAMES, type Archetype, type Boon, type BoonPick } from './boons';
import {
  cardBoard, glyphIcon3D, weaponUiModel,
  paintFace, paintKeepsakeFace, paintWeaponStandFace, paintShopTagFace, paintWorkRowFace, paintManualRowFace, paintSteleFace, paintArcanaFace, paintArcanaLockOverlay, paintLanternFace,
  boardLayout, scrollLayout, steleLayout, keepsakeLayout, weaponLayout, shopLayout, workRowLayout, manualRowLayout, boonSlabLayout, arcanaLayout, lanternLayout,
  CARD_H, SKILL_H, TIER_HEX, TIER_TXT, richLine, type CardStyle,
} from './cardBoard';
import { UiPlatePool, type DetailSpec, type WorkbenchSpec, type GraspBarSpec, type TabRect, type TermHit, type RichLineOpts } from './uiPlate';
import { extractGlossaryTerms, pickChipTerms, type TermId } from './glossary';
import type { WeaponId } from './weapons';
import { BODY_FONT, bodyText, bodyW, onBodyFontChange } from '../ui3d/bodyFont';
import { language, msg, t as localize } from './i18n';
import { fillVals } from './cards';
import { itemModel, itemForCard } from './itemModels';
import { trimIconTemplates, type Model3D } from '../ui3d/models3d';
import { makeCanvas, G } from '../../platform/index';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { backShield, btnShield, type MiniShield } from './btnBadge';
import { entryOfCard, layoutPresses, paintSeps, pressShields, paintName, paintEffect, paintNum, type SkillEntry, type PressItem } from './skillFace';
import { skillIcon3D, skillUpgradeIcon3D } from './skillIcons';
import type { MarkTarget } from './skillInfo';
import { PAD, padName, uiBackLabel, uiInspectLabel, uiConsoleFooter } from './pad';
import { uiScale, uiFitScale, uiTextScale, uiTexDpr, uiSafeInsets, freeCanvasTex } from './uiScale';
import { MoveStage } from './moveStage';
import type { ModelDef } from '../bestiary/models';

export type CardBoon = Boon & {
  tag?: string;
  locked?: boolean;
  altBadge?: string;
  ksInfo?: { shortName: string; stars: number; unlocked: boolean; equipped: boolean };
  wepInfo?: { id: WeaponId; name: string; lv: number; unlocked: boolean; equipped: boolean };
  shopInfo?: { name: string; effect: string; price: number; poor: boolean; disabled?: boolean; note?: string };
  workInfo?: { name: string; lv: number; maxLv: number; cost: number | null; have?: number; cur: 'iron' | 'herb'; canAfford: boolean; unlocked?: boolean; equipped?: boolean; theme: 'forge' | 'medic'; weaponId?: WeaponId };
  steleInfo?: { name: string; yin: boolean; lv: number; effect: string; cost: number | null; have: number; cur: 'iron' | 'herb'; altName: string; altBadge: string };
  arcanaInfo?: { short: string; grasp: number; rank: number; active: boolean; unlockCost: number; have?: number; canUnlock: boolean; awakening?: boolean };
  lanternInfo?: { name: string; unlocked: boolean; active: boolean; trial?: boolean; lanternAt: number; col: string; badgeText?: string; badgeIcon?: 'fire' | 'iron' | 'herb' | 'star' | 'lock'; badgeCol?: string };
};

export interface CardOpenOpts {
  leave?: boolean;
  consoleTopBar?: boolean;
  subBar?: { label: string; desc: string; onTrigger: () => void };
  layout?: 'auto' | 'grid2' | 'keepsake' | 'weapons' | 'workbench' | 'shop' | 'arcana' | 'lantern';
  instant?: boolean;
  initialFocus?: number;
  header?: { title: string; sub?: string; col?: string; accent?: string; seal?: string; align?: 'center' | 'left' };
  wallet?: { coins?: number; iron?: number; herb?: number; focus?: 'coins' | 'iron' | 'herb' };
  tabs?: { items: Array<{ id: string; label: string; badge?: boolean }>; active: number; onSwitch: (idx: number) => void };
  graspBar?: Omit<GraspBarSpec, 'x' | 'y' | 'btnHot' | 'visible'> & { onExpand: () => void };
  oilTrack?: { oil: number; milestones: number[]; onAddOil: () => void };
  footer?: string;
  archHave?: Partial<Record<Archetype, number>>;
  onAlt?: (idx: number) => void;
  onSub?: (idx: number) => void;
  onInspect?: () => void;
  keepsakeDetail?: (idx: number) => Omit<DetailSpec, 'x' | 'y' | 'w'>;
  detail?: (idx: number) => Omit<DetailSpec, 'x' | 'y' | 'w'>;
  workbench?: (idx: number) => Omit<WorkbenchSpec, 'x' | 'y' | 'w' | 'h'>;
}

const styleOf = (b: Boon, layout?: CardOpenOpts['layout']): CardStyle => {
  if (layout === 'keepsake') return 'keepsake';
  if (layout === 'weapons') return 'weapon';
  if (layout === 'shop') return 'shop';
  if (layout === 'workbench') return 'workRow';
  if (layout === 'arcana') return 'arcana';
  if (layout === 'lantern') return 'lantern';
  const s = b.school as string;
  if (s === 'fg') return 'forge';
  if (s === 'md') return 'medic';
  if (s === 'mr') return 'mirror';
  if (s === 'ms') return b.id.startsWith('meal_') || b.id === 'leave' ? 'meal' : 'manual';
  return 'boon';
};

const tagOf = (b: CardBoon, tier: number, st: CardStyle) => {
  if (language === 'en' && (b.id === 'again' || b.id === 'retry')) return '';
  return b.tag ?? (st === 'boon' ? TIER_NAMES[tier] ?? '' : st === 'manual' ? '刀谱' : '');
};

export const descOf = (b: Boon, tier: number): string[] => b.desc.map(l => fillVals(l, b, tier));
const hexOf = (c: string) => parseInt(c.replace('#', ''), 16) || 0xd8d2c6;

const ROW = { nameY: 0.05, nameH: 0.22, pressY: 0.46, press: 0.32, effY: 0.72, eff: 0.19, num: 0.145 };
const EN_ROW = { ...ROW, pressY: 0.40, press: 0.25, effY: 0.65, eff: 0.16, num: 0.135 };

export interface CardFlight { at(t: MarkTarget): { x: number; y: number; size: number }; start(e: SkillEntry): void; land(e: SkillEntry): void }

type AnyLayout =
  | ReturnType<typeof boardLayout>
  | ReturnType<typeof scrollLayout>
  | ReturnType<typeof steleLayout>
  | ReturnType<typeof keepsakeLayout>
  | ReturnType<typeof weaponLayout>
  | ReturnType<typeof shopLayout>
  | ReturnType<typeof workRowLayout>
  | ReturnType<typeof manualRowLayout>
  | ReturnType<typeof boonSlabLayout>
  | ReturnType<typeof arcanaLayout>
  | ReturnType<typeof lanternLayout>;

interface TierMote {
  mesh: THREE.Mesh;
  phase: number;
  speed: number;
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  rise: boolean;
}

interface Card {
  b: CardBoon; tier: number; st: CardStyle; locked: boolean; e: SkillEntry | null;
  root: THREE.Group; board: THREE.Mesh; face: THREE.Mesh; lockOverlay: THREE.Mesh | null; rim: THREE.Mesh;
  sheen: THREE.Mesh | null; motes: TierMote[];
  badge: Model3D | null; picture: Model3D | null; presses: MiniShield[]; items: PressItem[]; L: AnyLayout;
  x: number; y: number; w: number; h: number; targetX: number; targetW: number; targetH: number;
  lift: number; t0: number; landT: number; landed: boolean; unfurled: boolean; faceKey: string; focusT: number;
  termHits: TermHit[];
}

/** Proportional scale factor relative to 1280×720 Boon Slab design dimensions (`1.0` on 720p, `~0.58~0.65` on phones). */
function slabScale(focused: boolean, wCss: number, hCss: number): number {
  const refW = focused ? 388 : 274;
  const refH = focused ? 474 : 408;
  return Math.max(0.46, Math.min(2.8, Math.min(wCss / refW, hCss / refH)));
}

/** Non-linear mobile text scale for slabs: equals `1.0` at 720p PC, gently curves to `~0.76~0.80` on phones so text never shrinks tiny. */
function slabTextScale(s: number): number {
  return s < 0.92 ? Math.pow(s, 0.56) : s;
}

/** Compute exact pixel row metrics for Boon Slab's centered `Name + [凡/珍/绝] Chop + Octagonal HUD Skill Shield`! */
function boonNameRowMetrics(e: SkillEntry, focused: boolean, wCss: number, hCss: number) {
  const s = slabScale(focused, wCss, hCss);
  const ts = slabTextScale(s);
  const rawName = localize(e.name);
  const spName = language === 'zh' && [...rawName].length === 2 ? `${rawName[0]}  ${rawName[1]}` : rawName;
  let namePx = Math.max(16, Math.round((focused ? 32 : 27) * ts));
  const chopSz = Math.max(14, Math.round((focused ? 26 : 23) * ts));
  const gap1 = Math.max(5, Math.round((focused ? 14 : 11) * s));
  const hasShield = !!e.slotBtn;
  const shieldSz = hasShield ? Math.max(17, Math.round((focused ? 36 : 31) * ts)) : 0;
  const gap2 = hasShield ? Math.max(5, Math.round((focused ? 13 : 10) * s)) : 0;
  const maxRowW = wCss - Math.max(14, Math.round(20 * s));
  while (namePx > 12 && Math.ceil(bodyW(spName, namePx)) + gap1 + chopSz + (hasShield ? gap2 + shieldSz : 0) > maxRowW) {
    namePx--;
  }
  const nameW = Math.ceil(bodyW(spName, namePx));
  const totalW = nameW + gap1 + chopSz + (hasShield ? gap2 + shieldSz : 0);
  const rowCy = hCss * (focused ? 0.514 : 0.544);
  const startX = (wCss - totalW) / 2;
  const chopX = startX + nameW + gap1;
  const shieldCx = chopX + chopSz + gap2 + shieldSz / 2;
  return { spName, namePx, nameW, chopSz, shieldSz, rowCy, startX, chopX, shieldCx, s };
}

export class CardPick3D {
  on = false; focus = 0; private openedAt = 0; private instantOpen = false;
  flight: CardFlight | null = null;
  onOpen: (() => void) | null = null;
  onClose: (() => void) | null = null;
  onInspect: (() => void) | null = null;
  private get settling() { return !this.instantOpen && clock.rtime - this.openedAt < 0.30; }
  private cards: Card[] = [];
  private done: ((i: number) => void) | null = null;
  private leaving = -1; private leaveT = 0; private flyStarted = false;
  private gridCols = 1;
  private isHorizontalRow = false;
  isManualDojo = false;
  isBoonSlabs = false;
  private useConsoleTopBar = false;
  private hiddenByPause = false;
  private layoutMode: NonNullable<CardOpenOpts['layout']> = 'auto';

  private plates: UiPlatePool;
  private dojoStage: MoveStage | null = null;
  private miniCtx: { def: ModelDef; weaponId: WeaponId; weaponLv: number } | null = null;
  private back: MiniShield | null = null; private backK = 0; private backHot = 0; private backDown = false; private backAt = { x: 0, y: 0, r: 0 }; private canLeave = false;
  private topBackRect: { x: number; y: number; w: number; h: number } | null = null;
  private header: CardOpenOpts['header'] | null = null;
  private wallet: CardOpenOpts['wallet'] | null = null;
  private tabsOpt: CardOpenOpts['tabs'] | null = null;
  private tabRects: TabRect[] = [];
  private graspBarOpt: CardOpenOpts['graspBar'] | null = null;
  private graspBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private graspBtnHot = false;
  private oilTrackOpt: CardOpenOpts['oilTrack'] | null = null;
  private oilBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private oilBtnHot = false;
  private subBarOpt: CardOpenOpts['subBar'] | null = null;
  private subBarRect: { x: number; y: number; w: number; h: number } | null = null;
  private subBarHot = false;
  private subBarMesh: THREE.Mesh | null = null;
  private subBarTex: THREE.CanvasTexture | null = null;
  private subBarKey = '';
  private footer: string | null = null;
  private footerRects: Array<{ raw: string; x: number; y: number; w: number; h: number }> = [];
  private onInspectOpt: (() => void) | null = null;
  private onAltOpt: CardOpenOpts['onAlt'] | null = null;
  private onSubOpt: CardOpenOpts['onSub'] | null = null;
  private detailOpt: CardOpenOpts['detail'] | null = null;
  private detailBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private detailBtnHot = false;
  private tipMode: null | { kind: 'single'; termId: TermId; anchor: TermHit; pinned: boolean } | { kind: 'sheet' } = null;
  private curTermHits: TermHit[] = [];
  private workbenchOpt: CardOpenOpts['workbench'] | null = null;
  private workbenchBox = { x: 0, y: 0, w: 0, h: 0 };
  private arcGridX = 0;
  private workbenchBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private workbenchBtnHot = false;
  private workbenchSubBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private workbenchSubBtnHot = false;
  private workbenchPreview: { key: string; model: Model3D; root: THREE.Group; embers: TierMote[]; back?: THREE.Mesh } | null = null;
  private weaponYaw = 0;
  private weaponDrag: { x: number } | null = null;
  private inspectBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private inspectBtnHot = false;
  private focusBox = { x: 0, y: 0, w: 0, h: 0, init: false };
  private lastOpenOpts: CardOpenOpts = {};

  constructor(private L: UiLayer) {
    this.plates = new UiPlatePool(L);
    onBodyFontChange(() => { for (const c of this.cards) c.faceKey = ''; });
  }

  setMiniContext(def: ModelDef, weaponId: WeaponId, weaponLv: number) {
    this.miniCtx = { def, weaponId, weaponLv };
    this.dojoStage?.setContext(def, weaponId, weaponLv);
  }

  clearSubBar() {
    this.subBarOpt = null;
    this.subBarHot = false;
    this.subBarRect = null;
    if (this.subBarMesh) this.subBarMesh.visible = false;
  }

  /** Temporarily hide CardPick3D while PauseMenu (`Tab / 刀客`) peeks over an active pick screen. */
  setHidden(hidden: boolean) {
    this.hiddenByPause = hidden;
    if (!this.on) return;
    for (const c of this.cards) c.root.visible = !hidden;
    if (this.workbenchPreview) this.workbenchPreview.root.visible = !hidden;
    if (hidden) {
      this.plates.hidePrefix('cards.');
      if (this.back) this.back.visible = false;
      this.dojoStage?.hide(true);
    } else if (this.isManualDojo && this.dojoStage) {
      this.dojoStage.setEntry(this.cards[this.focus]?.e ?? null, false);
    }
  }

  renderMiniWorld(renderer: THREE.WebGLRenderer) {
    if (this.on && !this.hiddenByPause && this.isManualDojo && this.leaving < 0) {
      this.dojoStage?.renderMiniWorld(renderer);
    }
  }

  open(boons: BoonPick[], o: CardOpenOpts = {}): Promise<number> {
    if (this.done) {
      const prev = this.done;
      this.done = null;
      prev(-2);
    }
    this.lastOpenOpts = o;
    return new Promise(res => {
      this.done = res;
      this.buildCards(boons, o);
    });
  }

  private disposeWorkbenchPreview() {
    if (!this.workbenchPreview) return;
    if (this.workbenchPreview.back) {
      this.workbenchPreview.back.geometry.dispose();
      (this.workbenchPreview.back.material as THREE.Material).dispose();
    }
    for (const em of this.workbenchPreview.embers) {
      em.mesh.geometry.dispose();
      (em.mesh.material as THREE.Material).dispose();
    }
    this.workbenchPreview.model.dispose();
    this.workbenchPreview.root.parent?.remove(this.workbenchPreview.root);
    this.workbenchPreview = null;
  }

  private buildCards(boons: BoonPick[], o: CardOpenOpts) {
    const keepDone = this.done;
    this.close();
    this.done = keepDone;
    this.hiddenByPause = false;
    this.canLeave = !!o.leave;
    this.instantOpen = !!o.instant;
    this.backK = o.instant ? 1 : 0;
    this.header = o.header ?? null;
    this.wallet = o.wallet ?? null;
    this.tabsOpt = o.tabs ?? null;
    this.tabRects = [];
    this.topBackRect = null;
    this.graspBarOpt = o.graspBar ?? null;
    this.graspBtnRect = null; this.graspBtnHot = false;
    this.oilTrackOpt = o.oilTrack ?? null;
    this.oilBtnRect = null; this.oilBtnHot = false;
    this.subBarOpt = o.subBar ?? null;
    this.subBarRect = null; this.subBarHot = false; this.subBarKey = '';
    this.footer = o.footer ?? null;
    this.footerRects = [];
    this.onInspectOpt = o.onInspect ?? null;
    this.onAltOpt = o.onAlt ?? null;
    this.onSubOpt = o.onSub ?? null;
    this.detailOpt = o.detail ?? o.keepsakeDetail ?? null;
    this.detailBtnRect = null; this.detailBtnHot = false;
    this.workbenchOpt = o.workbench ?? null;
    this.workbenchBtnRect = null; this.workbenchBtnHot = false;
    this.workbenchSubBtnRect = null; this.workbenchSubBtnHot = false;
    this.weaponYaw = 0; this.weaponDrag = null;
    this.inspectBtnRect = null; this.inspectBtnHot = false;

    const L = this.L;
    const safe = uiSafeInsets(L.w, L.h);
    const hasSafe = safe.compact || safe.left > 0 || safe.right > 0 || safe.topRight > 0;
    const mode = o.layout ?? 'auto';
    this.layoutMode = mode;
    const isKeepsake = mode === 'keepsake';
    const isWeapons = mode === 'weapons';
    const isWorkbench = mode === 'workbench';
    const isShop = mode === 'shop';
    const isArcana = mode === 'arcana';
    const isLantern = mode === 'lantern';
    const isSpecial = isKeepsake || isWeapons || isWorkbench || isShop || isArcana || isLantern;
    const entries = isSpecial ? boons.map(() => null) : boons.map(({ boon, tier, fromTier }) => entryOfCard(boon, tier, o.archHave, fromTier));
    const skill = entries.some(e => !!e);
    const isManualDojo = !isSpecial && boons.length > 0 && boons.every(({ boon }) => styleOf(boon) === 'manual');
    const isMirrorGrid = !isSpecial && boons.length === 4 && boons.every(({ boon }) => styleOf(boon) === 'mirror');
    const isEventSlabs = !isSpecial && !isManualDojo && !isMirrorGrid && !skill && mode !== 'grid2' && boons.length >= 1 && boons.length <= 3;
    const isBoonSlabs = (!isSpecial && !isManualDojo && skill && boons.length <= 3 && boons.every(({ boon }) => styleOf(boon) === 'boon')) || isEventSlabs;
    const isGrid2 = !isSpecial && !isManualDojo && !isBoonSlabs && !isMirrorGrid && !skill && (mode === 'grid2' || boons.length >= 4);

    this.isManualDojo = isManualDojo;
    this.isBoonSlabs = isBoonSlabs;
    this.useConsoleTopBar = isWorkbench || isArcana || isShop || !!o.consoleTopBar;
    this.isHorizontalRow = isBoonSlabs || isWeapons || isShop || isLantern;
    const kk = uiFitScale(L.w, L.h, 0.52, 2.8), n = boons.length;
    const effFootPreview = o.footer !== undefined
      ? o.footer
      : (PAD.device === 'touch' && !isManualDojo && !isBoonSlabs ? '' : '1');

    const headerH = this.useConsoleTopBar
      ? Math.max(Math.round(L.h * 0.075), safe.capsuleBottom + 6, safe.top + 32)
      : this.header ? (this.header.sub ? 76 : 52) * kk + safe.top * 0.5 : safe.top;
    const oilH = this.oilTrackOpt ? (L.h < 460 ? 44 : 52) * kk : 0;
    const tabsH = !this.useConsoleTopBar && this.tabsOpt ? (L.h < 460 ? 46 : 56) * kk : 0;
    const crownPad = isMirrorGrid ? 30 * kk : isShop ? 8 * kk : isLantern ? 16 * kk : 0;
    const topPad = (this.useConsoleTopBar || this.header || this.wallet ? Math.max(headerH, 48 * kk) : 14 * kk + safe.top) + oilH + tabsH + crownPad + 12 * kk;
    const detailH = ((isKeepsake || isWeapons || isLantern) && this.detailOpt ? (isLantern ? 88 : 122) * kk : 0) + (this.subBarOpt ? 44 * kk : 0);
    const footH = effFootPreview ? Math.round(L.h * (safe.compact ? 0.072 : 0.084)) + safe.bottom : Math.max(8, safe.bottom + 6);
    const botPad = detailH + footH + 8 * kk;
    const room = Math.max(150 * kk, L.h - topPad - botPad);
    const centerY = topPad + room * 0.5;
    const safeSpanW = L.w - safe.left - safe.right;
    const safeCenterX = safe.left + safeSpanW * 0.5;

    let w: number, h: number, gap: number, gapY = 0, Hh: number;
    let cols = 1;
    let wbLeftX = safeCenterX;
    let arcGridLeftX = safeCenterX;

    if (isManualDojo) {
      // v3_01: Left 3-row pure move index (386×86 at x=74..460, y=186..444) + Right 3D Dojo (684×466 at x=502..1186, y=144..610)
      cols = 1;
      if (!hasSafe) {
        w = L.w * 0.302;
        h = L.h * 0.1194;
        gap = 0;
        Hh = h / Math.max(1, w);
        wbLeftX = L.w * 0.2086;
        if (!this.dojoStage) this.dojoStage = new MoveStage(L, 47);
        this.dojoStage.mode = 'manualDojo';
        if (this.miniCtx) this.dojoStage.setContext(this.miniCtx.def, this.miniCtx.weaponId, this.miniCtx.weaponLv);
        this.dojoStage.layout(L.w * 0.6594, L.h * 0.5236, L.w * 0.5344, L.h * 0.6472);
      } else {
        const xMin = Math.max(L.w * 0.055, safe.left + 12);
        const xMax = Math.min(L.w * 0.945, L.w - safe.right - 12);
        const availW = Math.max(260, xMax - xMin);
        w = availW * 0.348;
        h = Math.max(44, L.h * 0.122);
        gap = 0;
        Hh = h / Math.max(1, w);
        wbLeftX = xMin + w * 0.5;
        const dojoW = availW * 0.614;
        const dojoCx = xMax - dojoW * 0.5;
        const yTop = Math.max(L.h * 0.18, safe.capsuleBottom + 10);
        const yBot = L.h - footH - 8;
        const dojoH = Math.max(160, yBot - yTop);
        const dojoCy = (yTop + yBot) * 0.5;
        if (!this.dojoStage) this.dojoStage = new MoveStage(L, 47);
        this.dojoStage.mode = 'manualDojo';
        if (this.miniCtx) this.dojoStage.setContext(this.miniCtx.def, this.miniCtx.weaponId, this.miniCtx.weaponLv);
        this.dojoStage.layout(dojoCx, dojoCy, dojoW, dojoH);
      }
    } else if (isBoonSlabs) {
      // v3_02: Dynamic 3-slab progressive disclosure (unfocused 274×408, focused 388×474 on 720p; wider/taller on compact mobile!)
      cols = Math.max(1, n);
      w = safeSpanW * (safe.compact ? 0.246 : 0.2141);
      h = L.h * (safe.compact ? (this.subBarOpt ? 0.565 : 0.615) : 0.5667);
      gap = safeSpanW * (safe.compact ? 0.013 : 0.0125);
      Hh = 1.0; // Board built at unit height 1.0 and scaled non-uniformly by (c.w, c.h, c.w) for crisp dynamic resizing!
    } else if (isKeepsake) {
      cols = Math.min(4, Math.max(1, n));
      const rows = Math.ceil(n / cols);
      gap = Math.max(14 * kk, Math.min(28 * kk, safeSpanW * 0.02));
      gapY = Math.max(12 * kk, Math.min(24 * kk, L.h * 0.025));
      w = Math.min((safeSpanW - 110 * kk - (cols - 1) * gap) / cols, 178 * kk);
      h = Math.min((room - (rows - 1) * gapY) / rows, w * 1.12);
      Hh = Math.max(0.86, Math.min(1.16, h / Math.max(1, w)));
      h = w * Hh;
    } else if (isArcana) {
      // v3_05: Exact 148×158 3×3 grid at x=92..582 (cx=337), y=108..620 (cy=364) + Right Altar 550×524 at x=642..1192 (cx=917), y=98..622 (cy=360)
      cols = 3;
      if (!hasSafe) {
        w = L.w * 0.1156;
        h = L.h * 0.2194;
        gap = L.w * 0.0180;
        gapY = L.h * 0.0264;
        Hh = h / Math.max(1, w);
        arcGridLeftX = L.w * 0.2633;
        this.arcGridX = arcGridLeftX;
        this.workbenchBox = { x: L.w * 0.7164, y: L.h * 0.5000, w: L.w * 0.4297, h: L.h * 0.7278 };
      } else {
        const xMin = Math.max(16, safe.left + 12);
        const xMax = L.w - Math.max(16, safe.right + 12);
        const bandW = Math.max(320, xMax - xMin);
        const yTop = headerH + 10;
        const yBot = L.h - footH - 8;
        const bandH = Math.max(180, yBot - yTop);
        const bandCy = (yTop + yBot) * 0.5;
        gap = bandW * 0.016;
        gapY = bandH * 0.028;
        const gridW = bandW * 0.425;
        w = (gridW - 2 * gap) / 3;
        h = (bandH * 0.94 - 2 * gapY) / 3;
        Hh = h / Math.max(1, w);
        arcGridLeftX = xMin + bandW * 0.015 + gridW * 0.5;
        this.arcGridX = arcGridLeftX;
        const altW = bandW * 0.485;
        this.workbenchBox = { x: xMax - altW * 0.5, y: bandCy, w: altW, h: bandH * 0.96 };
      }
    } else if (isWeapons) {
      cols = Math.max(1, n);
      gap = Math.max(14 * kk, Math.min(34 * kk, safeSpanW * 0.025));
      w = Math.min((safeSpanW - 92 * kk - (n - 1) * gap) / n, 224 * kk);
      h = Math.min(room * 0.94, w * 1.44);
      Hh = Math.max(1.18, Math.min(1.52, h / Math.max(1, w)));
      h = w * Hh;
    } else if (isShop) {
      cols = Math.max(1, n);
      gap = Math.max(14 * kk, Math.min(34 * kk, safeSpanW * 0.024));
      w = Math.min((safeSpanW - 88 * kk - (n - 1) * gap) / n, 232 * kk);
      h = Math.min(room * 0.92, w * 1.50);
      Hh = Math.max(1.22, Math.min(1.58, h / Math.max(1, w)));
      h = w * Hh;
    } else if (isLantern) {
      cols = Math.max(1, n);
      gap = Math.max(10 * kk, Math.min(26 * kk, safeSpanW * 0.02));
      w = Math.min((safeSpanW - 76 * kk - (n - 1) * gap) / n, 186 * kk);
      h = Math.min(room * 0.88, w * 1.46);
      Hh = Math.max(1.16, Math.min(1.52, h / Math.max(1, w)));
      h = w * Hh;
    } else if (isWorkbench) {
      // v3_06: Exact 388×68.5 4-row index at x=16..404 (cx=210), y=88..362 + Right Blade Showcase 828×548 at x=432..1260 (cx=846), y=72..620 (cy=346)
      cols = 1;
      if (!hasSafe) {
        w = L.w * 0.3031;
        h = L.h * 0.0951;
        gap = 0;
        Hh = h / Math.max(1, w);
        wbLeftX = L.w * 0.1641;
        this.workbenchBox = { x: L.w * 0.6609, y: L.h * 0.4806, w: L.w * 0.6469, h: L.h * 0.7611 };
      } else {
        const xMin = Math.max(14, safe.left + 10);
        const xMax = L.w - Math.max(14, safe.right + 10);
        const bandW = Math.max(320, xMax - xMin);
        const yTop = headerH + 8;
        const yBot = L.h - footH - 6;
        const bandH = Math.max(180, yBot - yTop);
        const bandCy = (yTop + yBot) * 0.5;
        w = bandW * 0.312;
        h = Math.min(bandH * 0.175, (bandH * 0.86) / Math.max(4, n));
        gap = 0;
        Hh = h / Math.max(1, w);
        wbLeftX = xMin + w * 0.5;
        const wbW = bandW * 0.656;
        this.workbenchBox = { x: xMax - wbW * 0.5, y: bandCy, w: wbW, h: bandH * 0.96 };
      }
    } else if (isMirrorGrid) {
      cols = 2;
      gap = Math.max(20 * kk, Math.min(44 * kk, safeSpanW * 0.032));
      gapY = Math.max(36 * kk, Math.min(62 * kk, L.h * 0.072));
      w = Math.min((safeSpanW - 96 * kk - gap) / 2, 468 * kk);
      h = Math.min((room - gapY) / 2, w * 0.42);
      Hh = Math.max(0.35, Math.min(0.46, h / Math.max(1, w)));
      h = w * Hh;
    } else if (isGrid2) {
      cols = 2;
      const rows = Math.ceil(n / 2);
      gap = Math.max(16 * kk, Math.min(34 * kk, safeSpanW * 0.024));
      gapY = Math.max(10 * kk, Math.min(22 * kk, L.h * (rows >= 4 ? 0.016 : 0.026)));
      w = Math.min((safeSpanW - 92 * kk - gap) / 2, 476 * kk);
      const maxH = Math.max(40 * kk, (room - (rows - 1) * gapY) / rows);
      h = Math.min(w * 0.285, maxH);
      Hh = Math.max(0.22, Math.min(0.31, h / Math.max(1, w)));
      h = w * Hh;
      if (h > maxH) {
        h = maxH;
        w = Math.min(w, h / Hh);
      }
    } else if (skill) {
      cols = 1;
      w = Math.min(safeSpanW * 0.74, 650 * kk, safeSpanW - 36 * kk);
      gap = Math.max(10 * kk, Math.min(24 * kk, L.h * 0.028));
      h = Math.min(w * SKILL_H, (room - (n - 1) * gap) / n);
      Hh = Math.max(0.18, Math.min(SKILL_H, h / Math.max(1, w)));
      h = w * Hh;
    } else {
      cols = 1;
      w = Math.min(safeSpanW * 0.70, 620 * kk);
      h = w * 0.255;
      gap = Math.max(10 * kk, h * 0.16);
      Hh = 0.255;
      if (n * h + (n - 1) * gap > room) {
        gap = 8 * kk;
        h = (room - (n - 1) * gap) / n;
        w = Math.min(safeSpanW * 0.74, h / CARD_H);
        Hh = Math.max(0.2, Math.min(0.27, h / Math.max(1, w)));
        h = w * Hh;
      }
    }

    this.gridCols = cols;
    const lay: AnyLayout = isKeepsake
      ? keepsakeLayout(Hh)
      : isArcana
        ? arcanaLayout(Hh)
        : isWeapons
          ? weaponLayout(Hh)
          : isShop
            ? shopLayout(Hh)
            : isLantern
              ? lanternLayout(Hh)
              : isWorkbench
                ? workRowLayout(Hh)
                : isManualDojo
                  ? manualRowLayout(Hh)
                  : isBoonSlabs
                    ? boonSlabLayout(1.0, false)
                    : isMirrorGrid
                      ? steleLayout(Hh)
                      : boardLayout(Hh);

    const rows = Math.ceil(n / cols);
    const needsInitialFocus = isManualDojo || isWorkbench || isArcana || isKeepsake || isWeapons || isLantern || n <= 1;
    const defaultInitFocus = o.initialFocus != null
      ? Math.max(0, Math.min(n - 1, o.initialFocus))
      : needsInitialFocus
        ? 0
        : -1;

    this.cards = boons.map(({ boon, tier }, i) => {
      const b = boon as CardBoon;
      const st: CardStyle = isManualDojo ? 'manualRow' : styleOf(b, mode);
      const e = entries[i];
      const locked = !!b.locked;
      const root = new THREE.Group();
      root.userData.noTilt = true;
      const accent = e?.accentHex ?? (st === 'mirror' || st === 'keepsake' || st === 'weapon' || st === 'shop' || st === 'arcana' || st === 'lantern' ? hexOf(b.col) : undefined);
      const { mesh: board } = cardBoard(st, tier, isBoonSlabs ? 1.0 : Hh, !!e, accent, locked, {
        yin: b.steleInfo?.yin,
        theme: b.workInfo?.theme,
        active: b.arcanaInfo?.active ?? b.lanternInfo?.active,
        awakening: b.arcanaInfo?.awakening,
        upgrade: !!e?.upgrade,
        boonSlab: isBoonSlabs,
      });
      board.renderOrder = 30;
      root.add(board);

      const F = lay.FACE;
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
      );
      face.position.set((F.x0 + F.x1) / 2, F.cy, isBoonSlabs || st === 'manualRow' || st === 'workRow' ? 0.024 : st === 'mirror' || st === 'keepsake' || st === 'weapon' || st === 'shop' || st === 'arcana' || st === 'lantern' ? 0.044 : 0.038);
      face.scale.set(F.x1 - F.x0, F.h, 1);
      face.renderOrder = 31;
      root.add(face);

      let lockOverlay: THREE.Mesh | null = null;
      if (isArcana && locked) {
        lockOverlay = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
        );
        // Same Z plane as face (0.044) so perspective camera causes ZERO horizontal/vertical parallax; depthTest:false + renderOrder 35 keeps it in front of the 3D relic!
        lockOverlay.position.set((F.x0 + F.x1) / 2, F.cy, 0.044);
        lockOverlay.scale.set(F.x1 - F.x0, F.h, 1);
        lockOverlay.renderOrder = 35;
        root.add(lockOverlay);
      }

      let badge: Model3D | null = null, picture: Model3D | null = null, presses: MiniShield[] = [], items: PressItem[] = [];
      if (e) {
        picture = e.upgrade ? skillUpgradeIcon3D(e.icon) : skillIcon3D(e.icon);
        picture.position.set(lay.SOCKET.x, lay.SOCKET.y, 0.052);
        picture.scale.setScalar(lay.SOCKET.size * 0.94);
        picture.traverse(o2 => { o2.renderOrder = 32; });
        root.add(picture);
        if (isBoonSlabs && e.slotBtn) {
          const sh = btnShield(e.slotBtn);
          sh.setRenderOrder(33);
          root.add(sh);
          presses = [sh];
        } else if (!isBoonSlabs && !isManualDojo && e.steps) {
          const row = language === 'en' ? EN_ROW : ROW;
          const fw = F.x1 - F.x0, s = F.h * row.press, lp = layoutPresses(e.steps, s, e.lit);
          items = lp.items;
          const x0 = F.x0 + fw * 0.004, cy = F.h / 2 - F.h * row.pressY;
          presses = pressShields(items, s, root, x0, cy, 0.05, 33);
        }
      } else if ((isWeapons && b.wepInfo) || (isWorkbench && b.workInfo?.weaponId)) {
        const wid = b.wepInfo?.id ?? b.workInfo!.weaponId!;
        const wUnl = b.wepInfo ? b.wepInfo.unlocked : (b.workInfo?.unlocked !== false);
        badge = weaponUiModel(wid, !wUnl);
        badge.position.set(lay.SOCKET.x, lay.SOCKET.y, isWorkbench ? 0.06 : 0.12);
        badge.scale.setScalar(lay.SOCKET.size * (isWorkbench ? 1.08 : 0.94));
        badge.traverse(o2 => { o2.renderOrder = 32; });
        root.add(badge);
      } else {
        const real = itemForCard(b.id);
        badge = (real ? itemModel(real) : null) ?? glyphIcon3D(b.id, b.glyph, locked ? 0x626674 : hexOf(b.col));
        badge.position.set(lay.SOCKET.x, lay.SOCKET.y, isArcana || isLantern ? 0.095 : 0.075);
        badge.scale.setScalar(lay.SOCKET.size * (isKeepsake || isShop || isLantern ? 0.86 : isArcana ? 0.88 : 0.78));
        badge.traverse(o2 => { o2.renderOrder = 32; });
        root.add(badge);
      }

      const ti = Math.max(0, Math.min(2, tier));
      const rimCol = st === 'boon' && !locked ? TIER_HEX[ti] : st === 'manual' ? 0xffd878 : 0xfff6dc;
      const rim = new THREE.Mesh(
        new THREE.PlaneGeometry(isBoonSlabs ? 1.03 : 1.06, (isBoonSlabs ? 1.03 : Hh + 0.05)),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(rimCol), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      rim.position.z = -0.03;
      rim.renderOrder = 29;
      root.add(rim);

      // Subtle mineral-pigment 3D voxel motes floating around the Relic Seal across all 3 tiers (Blue / Purple / Gold, matching v3_02!)
      const motes: TierMote[] = [];
      if (isBoonSlabs && !locked) {
        const count = ti >= 2 ? 7 : ti === 1 ? 5 : 3;
        const moteCols = ti >= 2
          ? [0xf6d468, 0xfff2b0, 0xdf9e38, 0xf26858]
          : ti === 1
            ? [0xd292ff, 0xeed0ff, 0x9c5ee8]
            : [0x6cb8ff, 0xb8e4ff, 0x4888d8];
        for (let mIdx = 0; mIdx < count; mIdx++) {
          const sz = ti >= 2 ? 0.0135 : ti === 1 ? 0.0115 : 0.0095;
          const mm = new THREE.Mesh(
            new THREE.BoxGeometry(sz, sz, sz),
            new THREE.MeshBasicMaterial({ color: moteCols[mIdx % moteCols.length], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
          );
          mm.renderOrder = 34;
          root.add(mm);
          const ang = (mIdx / count) * Math.PI * 2 + 0.35;
          motes.push({
            mesh: mm,
            phase: mIdx * 1.4 + i * 0.9,
            speed: 0.72 + (mIdx % 3) * 0.18,
            baseX: Math.cos(ang) * (ti === 0 ? 0.22 : 0.25),
            baseY: 0.22 + Math.sin(ang) * 0.14,
            ampX: 0.022,
            ampY: 0.028,
            rise: ti >= 2 && mIdx % 2 === 0,
          });
        }
      }
      L.scene.add(root);

      let cx: number, cy: number, cw = w, ch = h;
      if (isBoonSlabs) {
        const subLift = this.subBarOpt ? L.h * 0.026 : 0;
        const wIdle = safeSpanW * (safe.compact ? 0.246 : 0.2141);
        const hIdle = L.h * (safe.compact ? (this.subBarOpt ? 0.565 : 0.615) : (this.subBarOpt ? 0.535 : 0.5667));
        const wFoc = safeSpanW * (safe.compact ? 0.348 : 0.3031);
        const hFoc = L.h * (safe.compact ? (this.subBarOpt ? 0.650 : 0.715) : (this.subBarOpt ? 0.620 : 0.6583));
        const wEq = (wIdle * 2 + wFoc) / 3, hEq = (hIdle + hFoc) * 0.5;
        const widths = defaultInitFocus < 0
          ? boons.map(() => wEq)
          : boons.map((_, idx) => (idx === defaultInitFocus ? wFoc : wIdle));
        const tot = widths.reduce((a, bw, idx) => a + bw + (idx ? gap : 0), 0);
        let xCursor = safeCenterX - tot / 2;
        for (let k = 0; k < i; k++) xCursor += widths[k] + gap;
        cw = widths[i];
        ch = defaultInitFocus < 0 ? hEq : (i === defaultInitFocus ? hFoc : hIdle);
        cx = xCursor + cw / 2;
        cy = (!hasSafe ? L.h * 0.486 : L.h * (safe.compact ? 0.514 : 0.502)) - subLift;
      } else if (isManualDojo) {
        cx = wbLeftX;
        cy = (!hasSafe ? L.h * 0.4375 : L.h * 0.485) + (i - (n - 1) / 2) * h;
      } else if (isWeapons || isShop || isLantern) {
        cx = safeCenterX + (i - (n - 1) / 2) * (w + gap);
        cy = centerY;
      } else if (isArcana) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        cx = arcGridLeftX + (col - (cols - 1) / 2) * (w + gap);
        cy = (!hasSafe ? L.h * 0.5056 : this.workbenchBox.y) + (row - (rows - 1) / 2) * (h + gapY);
      } else if (isWorkbench) {
        cx = wbLeftX;
        cy = (!hasSafe ? L.h * 0.1222 : headerH + 10) + (i + 0.5) * h;
      } else if (cols > 1) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const rowCount = row === rows - 1 ? n - row * cols : cols;
        cx = safeCenterX + (col - (rowCount - 1) / 2) * (w + gap);
        cy = centerY + (row - (rows - 1) / 2) * (h + gapY) + (isMirrorGrid ? 10 * kk : 0);
      } else {
        cx = safeCenterX;
        cy = centerY + (i - (n - 1) / 2) * (h + gap);
      }

      const t0 = o.instant ? clock.rtime - 2 : clock.rtime + 0.02 + i * (isLantern ? 0.02 : cols > 1 || isWorkbench || isManualDojo ? 0.035 : 0.06);
      return {
        b, tier, st, locked, e, root, board, face, lockOverlay, rim, sheen: null, motes, badge, picture, presses, items, L: lay,
        x: cx, y: cy, w: cw, h: ch, targetX: cx, targetW: cw, targetH: ch,
        lift: i === defaultInitFocus ? 1 : 0, t0, landT: o.instant ? 1 : 0, landed: !!o.instant, unfurled: !!o.instant, faceKey: '', focusT: 0,
        termHits: [],
      };
    });

    this.on = true;
    this.focus = defaultInitFocus;
    this.focusBox.init = false;
    this.leaving = -1;
    this.flyStarted = false;
    if (this.isManualDojo && this.dojoStage) {
      this.dojoStage.setEntry(this.cards[this.focus]?.e ?? null, false);
    }
    if (!o.instant) cue('scroll', 0.8);
    this.openedAt = clock.rtime;
    this.onOpen?.();
  }

  close() {
    const wasOn = this.on;
    for (const c of this.cards) {
      c.root.parent?.remove(c.root);
      c.board.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      c.face.geometry.dispose();
      const fm = c.face.material as THREE.MeshBasicMaterial;
      freeCanvasTex(fm.map); fm.map = null; fm.dispose();
      if (c.lockOverlay) {
        c.lockOverlay.geometry.dispose();
        const lm = c.lockOverlay.material as THREE.MeshBasicMaterial;
        freeCanvasTex(lm.map); lm.map = null; lm.dispose();
      }
      c.rim.geometry.dispose(); (c.rim.material as THREE.Material).dispose();
      if (c.sheen) { c.sheen.geometry.dispose(); (c.sheen.material as THREE.Material).dispose(); }
      for (const mt of c.motes) { mt.mesh.geometry.dispose(); (mt.mesh.material as THREE.Material).dispose(); }
      c.badge?.dispose(); c.picture?.dispose();
      for (const p of c.presses) p.dispose();
    }
    this.disposeWorkbenchPreview();
    this.dojoStage?.hide();
    this.cards = []; this.on = false;
    this.isManualDojo = false; this.isBoonSlabs = false; this.useConsoleTopBar = false; this.hiddenByPause = false;
    this.header = null; this.wallet = null; this.tabsOpt = null; this.tabRects = []; this.topBackRect = null;
    this.graspBarOpt = null; this.graspBtnRect = null; this.graspBtnHot = false;
    this.oilTrackOpt = null; this.oilBtnRect = null; this.oilBtnHot = false;
    this.subBarOpt = null; this.subBarRect = null; this.subBarHot = false; this.subBarKey = '';
    if (this.subBarMesh) this.subBarMesh.visible = false;
    freeCanvasTex(this.subBarTex); this.subBarTex = null;
    this.footer = null; this.onAltOpt = null; this.onSubOpt = null;
    this.detailOpt = null; this.detailBtnRect = null; this.detailBtnHot = false;
    this.workbenchOpt = null; this.workbenchBtnRect = null; this.workbenchBtnHot = false;
    this.workbenchSubBtnRect = null; this.workbenchSubBtnHot = false;
    this.weaponYaw = 0; this.weaponDrag = null;
    this.inspectBtnRect = null; this.inspectBtnHot = false;
    this.tipMode = null; this.curTermHits = [];
    this.plates.hidePrefix('cards.');
    this.L.text.hide('act.cards.title'); this.L.text.hide('act.cards.sub');
    this.L.text.hide('act.cards.wallet'); this.L.text.hide('act.cards.back');
    this.L.text.hide('act.cards.footer');
    if (this.back) this.back.visible = false;
    this.backDown = false; this.backHot = 0;
    if (wasOn && (typeof GameGlobal !== 'undefined' || G.__ubTapMiniGame)) trimIconTemplates(14);
    if (wasOn) this.onClose?.();
  }

  private activeTipTermId(): TermId | null {
    return this.tipMode?.kind === 'single' ? this.tipMode.termId : null;
  }

  focusedGlossaryTerms(): TermId[] {
    const c = this.cards[this.focus];
    if (!c) {
      if (this.focus < 0 && this.cards.length) {
        const texts: Array<string | undefined | null> = [];
        for (const card of this.cards) {
          if (card.e) texts.push(card.e.effect, card.e.num, card.e.upgrade?.diff, card.e.resNote);
          else texts.push(...descOf(card.b, card.tier));
        }
        return extractGlossaryTerms(texts);
      }
      return [];
    }
    const texts: Array<string | undefined | null> = [];
    if (c.e) {
      texts.push(c.e.effect, c.e.num, c.e.upgrade?.diff, c.e.resNote);
    }
    if ((this.layoutMode === 'workbench' || this.layoutMode === 'arcana') && this.workbenchOpt) {
      const wb = this.workbenchOpt(this.focus);
      texts.push(wb.sub, wb.trait, wb.note);
    }
    if ((this.layoutMode === 'keepsake' || this.layoutMode === 'weapons' || this.layoutMode === 'lantern') && this.detailOpt) {
      const det = this.detailOpt(this.focus);
      texts.push(det.line1, det.line2);
    }
    if (!c.e && !this.workbenchOpt && !this.detailOpt) {
      texts.push(...descOf(c.b, c.tier));
    }
    return extractGlossaryTerms(texts);
  }

  toggleGlossary(): boolean {
    if (!this.on || this.hiddenByPause || this.leaving >= 0 || this.settling) return false;
    if (this.tipMode?.kind === 'sheet') {
      this.tipMode = null;
      this.plates.hide('cards.glossary');
      cue('deselect', 0.35);
      return true;
    }
    const terms = this.focusedGlossaryTerms();
    if (!terms.length) return false;
    this.tipMode = { kind: 'sheet' };
    cue('click', 0.35);
    return true;
  }

  dismissGlossary(): boolean {
    if (!this.tipMode) return false;
    this.tipMode = null;
    this.plates.hide('cards.glossary');
    cue('deselect', 0.3);
    return true;
  }

  leave() {
    if (!this.on || this.leaving >= 0 || this.settling) return false;
    if (this.dismissGlossary()) return true;
    if (!this.canLeave) return false;
    cue('deselect', 0.5);
    const d = this.done; this.done = null;
    this.close();
    d?.(-1);
    return true;
  }

  cancelSilent() {
    const d = this.done; this.done = null;
    this.close();
    d?.(-2);
  }

  hit(x: number, y: number) {
    return this.cards.findIndex(c => Math.abs(x - c.x) < c.w / 2 && Math.abs(y - c.y) < c.h / 2);
  }

  pointer(type: string, x: number, y: number) {
    if (!this.on || this.hiddenByPause || this.leaving >= 0) return this.on;
    if (type === 'up' || type === 'cancel') {
      if (this.weaponDrag) { this.weaponDrag = null; return true; }
    }
    if (type === 'move' && this.weaponDrag) {
      this.weaponYaw += (x - this.weaponDrag.x) * 0.014;
      this.weaponDrag.x = x;
      return true;
    }
    if (this.settling) return true;
    // Interactive glossary term chips: tap to inspect/pin, hover to preview, tap outside to dismiss (strictly consumes tap so cards are never mis-picked!)
    if (this.curTermHits.length || this.tipMode) {
      const pad = PAD.device === 'touch' ? 7 : 3;
      const hitTerm = this.curTermHits.find(h => x >= h.x - pad && x <= h.x + h.w + pad && y >= h.y - pad && y <= h.y + h.h + pad);
      if (type === 'move' && this.tipMode?.kind !== 'sheet') {
        if (hitTerm) {
          if (!this.tipMode || this.tipMode.kind !== 'single' || this.tipMode.termId !== hitTerm.termId) {
            this.tipMode = { kind: 'single', termId: hitTerm.termId, anchor: hitTerm, pinned: false };
          }
        } else if (this.tipMode?.kind === 'single' && !this.tipMode.pinned) {
          this.tipMode = null;
        }
      }
      if (type === 'down') {
        if (hitTerm) {
          if (this.tipMode?.kind === 'single' && this.tipMode.pinned && this.tipMode.termId === hitTerm.termId) {
            this.tipMode = null;
            this.plates.hide('cards.glossary');
            cue('deselect', 0.3);
          } else {
            this.tipMode = { kind: 'single', termId: hitTerm.termId, anchor: hitTerm, pinned: true };
            cue('click', 0.35);
          }
          return true;
        }
        if (this.tipMode && (this.tipMode.kind === 'sheet' || this.tipMode.pinned)) {
          this.dismissGlossary();
          return true;
        }
      }
    }
    if (this.canLeave) {
      const tb = this.topBackRect;
      const onBack = this.useConsoleTopBar && tb
        ? (x >= tb.x && x <= tb.x + tb.w && y >= tb.y && y <= tb.y + tb.h)
        : (Math.hypot(x - this.backAt.x, y - this.backAt.y) < this.backAt.r * 1.3
          || (x >= this.backAt.x - this.backAt.r && x <= this.backAt.x + this.backAt.r * 3.8 && Math.abs(y - this.backAt.y) < this.backAt.r * 1.15));
      if (type === 'move') this.backHot = onBack ? 1 : 0;
      if (type === 'down' && onBack) { this.backDown = true; return true; }
      if (type === 'up' && this.backDown) { this.backDown = false; if (onBack) this.leave(); return true; }
    }
    if (this.tabsOpt && this.tabRects.length) {
      const ti = this.tabRects.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
      if (type === 'down' && ti >= 0 && ti !== this.tabsOpt.active) {
        cue('click', 0.4);
        this.tabsOpt.onSwitch(ti);
        return true;
      }
    }
    if (this.graspBarOpt && this.graspBtnRect) {
      const r = this.graspBtnRect;
      const onG = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onG && !this.graspBtnHot) cue('click', 0.2); this.graspBtnHot = onG; }
      if (type === 'down' && onG) { this.graspBarOpt.onExpand(); return true; }
    } else {
      this.graspBtnHot = false;
    }
    if (this.oilTrackOpt && this.oilBtnRect) {
      const r = this.oilBtnRect;
      const onO = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onO && !this.oilBtnHot) cue('click', 0.2); this.oilBtnHot = onO; }
      if (type === 'down' && onO) { this.oilTrackOpt.onAddOil(); return true; }
    } else {
      this.oilBtnHot = false;
    }
    if (this.subBarOpt && this.subBarRect) {
      const r = this.subBarRect;
      const onSb = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onSb && !this.subBarHot) cue('click', 0.2); this.subBarHot = onSb; }
      if (type === 'down' && onSb) { cue('select', 0.5); this.subBarOpt.onTrigger(); return true; }
    } else {
      this.subBarHot = false;
    }
    if (this.workbenchBtnRect) {
      const r = this.workbenchBtnRect;
      const onWb = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onWb && !this.workbenchBtnHot) cue('click', 0.2); this.workbenchBtnHot = onWb; }
      if (type === 'down' && onWb) { this.pick(); return true; }
    } else {
      this.workbenchBtnHot = false;
    }
    if (this.workbenchSubBtnRect && this.onSubOpt) {
      const r = this.workbenchSubBtnRect;
      const onSub = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onSub && !this.workbenchSubBtnHot) cue('click', 0.2); this.workbenchSubBtnHot = onSub; }
      if (type === 'down' && onSub) { this.onSubOpt(this.focus); return true; }
    } else {
      this.workbenchSubBtnHot = false;
    }
    if (type === 'down' && this.layoutMode === 'workbench' && !!this.cards[this.focus]?.b.workInfo?.weaponId && this.workbenchBox.w > 40) {
      const bx0 = this.workbenchBox.x - this.workbenchBox.w / 2;
      const by0 = this.workbenchBox.y - this.workbenchBox.h / 2;
      const bw = this.workbenchBox.w;
      const bh = this.workbenchBox.h * 0.60;
      if (x >= bx0 && x <= bx0 + bw && y >= by0 && y <= by0 + bh) {
        this.weaponDrag = { x };
        return true;
      }
    }
    if (this.inspectBtnRect) {
      const r = this.inspectBtnRect;
      const onI = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onI && !this.inspectBtnHot) cue('click', 0.2); this.inspectBtnHot = onI; }
      if (type === 'down' && onI) {
        const fn = this.onInspectOpt ?? this.onInspect;
        if (fn) { cue('click', 0.35); fn(); return true; }
      }
    } else {
      this.inspectBtnHot = false;
    }
    if (this.detailBtnRect) {
      const r = this.detailBtnRect;
      const onDet = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (type === 'move') { if (onDet && !this.detailBtnHot) cue('click', 0.2); this.detailBtnHot = onDet; }
      if (type === 'down' && onDet) { this.pick(); return true; }
    } else {
      this.detailBtnHot = false;
    }
    if (type === 'down' && this.footerRects.length) {
      const fr = this.footerRects.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
      if (fr) {
        if (/Tab|View|刀客/i.test(fr.raw)) {
          const fn = this.onInspectOpt ?? this.onInspect;
          if (fn) { cue('click', 0.35); fn(); return true; }
        } else if (/Esc|\bB\b|返回/i.test(fr.raw) && this.canLeave) {
          this.leave();
          return true;
        } else if (/F\s*\/\s*X|升阶|精进/i.test(fr.raw) && this.onSubOpt) {
          this.onSubOpt(this.focus);
          return true;
        } else if (/Q\s*\/\s*E|切换铁炉|切换名刀|切换页签/i.test(fr.raw) && this.tabsOpt && this.tabsOpt.items.length > 1) {
          cue('click', 0.4);
          this.tabsOpt.onSwitch((this.tabsOpt.active + 1) % this.tabsOpt.items.length);
          return true;
        } else if (/术语|Glossary/i.test(fr.raw)) {
          this.toggleGlossary();
          return true;
        } else if (/Enter|\bA\b|确认|研习|佩带|锻造/i.test(fr.raw)) {
          this.pick();
          return true;
        }
      }
    }
    const i = this.hit(x, y);
    if (type === 'move' && i >= 0 && i !== this.focus && this.layoutMode !== 'arcana') {
      this.focus = i;
      cue('click', 0.25);
    }
    if (type === 'down' && i >= 0) {
      const wasFocused = this.focus === i;
      this.focus = i;
      const c = this.cards[i];
      if (this.onAltOpt && c.b.altBadge && x > c.x + c.w * 0.16 && y < c.y - c.h * 0.02) {
        this.onAltOpt(i);
        return true;
      }
      // On progressive-disclosure screens (Boon Slabs, Manual Dojo, Workbench), clicking an unfocused item focuses & unfolds it first!
      if ((this.layoutMode === 'workbench' || this.isManualDojo || this.isBoonSlabs) && !wasFocused) {
        cue('click', 0.3);
        return true;
      }
      if (this.layoutMode === 'arcana') {
        cue('click', 0.3);
        return true;
      }
      if (this.layoutMode === 'lantern' && c.b.lanternInfo && !c.b.lanternInfo.unlocked && !wasFocused) {
        cue('click', 0.3);
        return true;
      }
      this.pick();
    }
    return true;
  }

  key(k: 'left' | 'right' | 'up' | 'down' | 'ok' | 'alt' | 'sub' | 'expand' | 'tabPrev' | 'tabNext') {
    if (!this.on || this.hiddenByPause || this.leaving >= 0 || this.settling) return;
    const n = this.cards.length;
    if (!n) return;
    if (k === 'sub') {
      if (this.subBarOpt) { cue('select', 0.5); this.subBarOpt.onTrigger(); return; }
      const fi = Math.max(0, this.focus);
      if (this.onSubOpt) this.onSubOpt(fi);
      else if (this.onAltOpt) this.onAltOpt(fi);
      return;
    }
    if (k === 'expand') {
      if (this.graspBarOpt) this.graspBarOpt.onExpand();
      return;
    }
    if (k === 'alt') {
      const fi = Math.max(0, this.focus);
      if (this.onAltOpt) this.onAltOpt(fi);
      else if (this.tabsOpt && this.tabsOpt.items.length > 1) {
        const next = (this.tabsOpt.active + 1) % this.tabsOpt.items.length;
        cue('click', 0.4);
        this.tabsOpt.onSwitch(next);
      } else if (this.onSubOpt) this.onSubOpt(fi);
      return;
    }
    if (k === 'tabPrev' || k === 'tabNext') {
      if (this.tabsOpt && this.tabsOpt.items.length > 1) {
        const len = this.tabsOpt.items.length;
        const next = (this.tabsOpt.active + (k === 'tabNext' ? 1 : len - 1)) % len;
        cue('click', 0.4);
        this.tabsOpt.onSwitch(next);
      }
      return;
    }
    if (k === 'ok') {
      if (this.dismissGlossary()) return;
      if (this.focus < 0) {
        this.focus = 0;
        cue('click', 0.25);
        return;
      }
      this.pick();
      return;
    }
    if (this.focus < 0) {
      this.focus = k === 'left' ? n - 1 : 0;
      if (this.tipMode?.kind === 'single') this.tipMode = null;
      cue('click', 0.25);
      return;
    }
    const cols = this.gridCols;
    if (cols <= 1 || this.isHorizontalRow) {
      if (k === 'left' || k === 'up') this.focus = (this.focus + n - 1) % n;
      else this.focus = (this.focus + 1) % n;
    } else {
      if (k === 'left') this.focus = (this.focus + n - 1) % n;
      else if (k === 'right') this.focus = (this.focus + 1) % n;
      else if (k === 'up') {
        const up = this.focus - cols;
        this.focus = up >= 0 ? up : Math.min(n - 1, this.focus + Math.floor((n - 1) / cols) * cols);
      } else if (k === 'down') {
        const dn = this.focus + cols;
        this.focus = dn < n ? dn : this.focus % cols;
      }
    }
    if (this.tipMode?.kind === 'single') this.tipMode = null;
    else if (this.tipMode?.kind === 'sheet' && !this.focusedGlossaryTerms().length) this.tipMode = null;
    cue('click', 0.25);
  }

  private pick() {
    if (this.focus < 0 || this.focus >= this.cards.length) return;
    const c = this.cards[this.focus];
    const snappy = this.layoutMode === 'keepsake' || this.layoutMode === 'weapons' || this.layoutMode === 'workbench' || this.layoutMode === 'shop' || this.layoutMode === 'arcana' || this.layoutMode === 'lantern' || !!this.onAltOpt || (this.isBoonSlabs && !c?.e);
    if (snappy) {
      const i = this.focus, d = this.done;
      if (c?.locked && this.layoutMode !== 'arcana' && this.layoutMode !== 'lantern') {
        cue('deny', 0.45);
        return;
      }
      this.done = null;
      if (this.layoutMode !== 'arcana') cue('select', 0.6);
      this.close();
      d?.(i);
      return;
    }
    this.leaving = this.focus;
    this.leaveT = 0;
    cue('relic', 0.8);
    cue('reveal', 1);
  }

  private paint(c: Card, focused: boolean) {
    const F = c.L.FACE;
    const fw = c.L.shape === 'boonSlab' ? c.targetW : c.w * (F.x1 - F.x0);
    const fh = c.L.shape === 'boonSlab' ? c.targetH : c.w * F.h;
    const dpr = uiTexDpr(this.L, fw, fh);
    const focusDep = c.L.shape === 'boonSlab' || c.L.shape === 'manualRow' || c.L.shape === 'workRow' || c.L.shape === 'shop' ? (focused ? 1 : 0) : 0;
    const tipTerm = c.L.shape === 'boonSlab' ? this.activeTipTermId() : null;
    const key = `${Math.round(fw)}x${Math.round(fh)}@${dpr}|${language}|${focusDep}|${tipTerm ?? ''}|${c.b.altBadge ?? ''}|${c.locked ? 1 : 0}|${c.b.workInfo?.equipped ? 1 : 0}|${c.b.workInfo?.lv ?? 0}|${c.b.arcanaInfo?.active ? 1 : 0}|${c.b.arcanaInfo?.canUnlock ? 1 : 0}|${c.b.lanternInfo?.active ? 1 : 0}|${c.b.lanternInfo?.trial ? 1 : 0}|${c.b.lanternInfo?.badgeText ?? ''}|${c.b.lanternInfo?.badgeCol ?? ''}`;
    if (key === c.faceKey) return;
    c.faceKey = key;
    c.termHits = [];
    const m = c.face.material as THREE.MeshBasicMaterial;
    freeCanvasTex(m.map);
    if (c.lockOverlay) {
      const lm = c.lockOverlay.material as THREE.MeshBasicMaterial;
      freeCanvasTex(lm.map);
      lm.map = c.L.shape === 'arcana' && c.b.arcanaInfo && c.locked
        ? paintArcanaLockOverlay(c.b.arcanaInfo.canUnlock, fw, fh, dpr)
        : null;
      lm.needsUpdate = true;
    }
    if (c.L.shape === 'boonSlab' && c.e) {
      m.map = paintBoonSlabFace(c.e, focused, fw, fh, dpr, tipTerm, c.termHits);
    } else if (c.L.shape === 'boonSlab') {
      m.map = paintEventSlabFace(c, focused, fw, fh, dpr, tipTerm, c.termHits);
    } else if (c.L.shape === 'manualRow' && c.e) {
      m.map = paintManualRowFace({
        name: c.e.name,
        tagText: c.e.badge?.text ?? '',
        isNew: c.e.badge?.text === '新派生',
        focused,
      }, fw, fh, dpr);
    } else if (c.L.shape === 'keepsake' && c.b.ksInfo) {
      m.map = paintKeepsakeFace({
        name: c.b.ksInfo.shortName,
        stars: c.b.ksInfo.stars,
        unlocked: c.b.ksInfo.unlocked,
        equipped: c.b.ksInfo.equipped,
        col: c.b.col,
      }, fw, fh, dpr);
    } else if (c.L.shape === 'arcana' && c.b.arcanaInfo) {
      m.map = paintArcanaFace(c.b.arcanaInfo, fw, fh, dpr);
    } else if (c.L.shape === 'lantern' && c.b.lanternInfo) {
      m.map = paintLanternFace(c.b.lanternInfo, fw, fh, dpr);
    } else if (c.L.shape === 'weapon' && c.b.wepInfo) {
      m.map = paintWeaponStandFace({
        name: c.b.wepInfo.name,
        lv: c.b.wepInfo.lv,
        unlocked: c.b.wepInfo.unlocked,
        equipped: c.b.wepInfo.equipped,
        col: c.b.col,
      }, fw, fh, dpr);
    } else if (c.L.shape === 'shop' && c.b.shopInfo) {
      m.map = paintShopTagFace({ ...c.b.shopInfo, focused }, fw, fh, dpr);
    } else if (c.L.shape === 'workRow' && c.b.workInfo) {
      m.map = paintWorkRowFace({ ...c.b.workInfo, focused }, fw, fh, dpr);
    } else if (c.L.shape === 'stele' && c.b.steleInfo) {
      m.map = paintSteleFace(c.b.steleInfo, fw, fh, dpr);
    } else if (c.e) {
      m.map = paintSkillFace(c.e, fw, fh, dpr);
    } else {
      m.map = paintFace({
        name: c.b.name,
        tag: tagOf(c.b, c.tier, c.st),
        desc: descOf(c.b, c.tier),
        tier: c.tier,
        style: c.st,
        locked: c.locked,
        altBadge: c.b.altBadge,
      }, fw, fh, dpr);
    }
    m.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.on || this.hiddenByPause) return;
    const L = this.L, t = clock.rtime, chosen = this.leaving >= 0 ? this.cards[this.leaving] : null, flies = !!(chosen?.e && this.flight);
    const T = flies ? 0.95 : 0.72;
    if (this.leaving >= 0) {
      this.leaveT += dt;
      if (flies && !this.flyStarted && this.leaveT > 0.3) { this.flyStarted = true; this.flight!.start(chosen!.e!); }
      if (this.leaveT > T) {
        const i = this.leaving, d = this.done, e = chosen?.e;
        this.done = null;
        this.close();
        if (flies && e) this.flight!.land(e);
        d?.(i);
        return;
      }
    }

    const showChrome = this.leaving < 0;
    const kk = uiFitScale(L.w, L.h, 0.52, 2.8);
    const safe = uiSafeInsets(L.w, L.h);
    const hasSafe = safe.compact || safe.left > 0 || safe.right > 0 || safe.topRight > 0;
    const safeSpanW = L.w - safe.left - safe.right;
    const safeCenterX = safe.left + safeSpanW * 0.5;

    // 1. Top Console Bar (v3_05 悟性牌阵 & v3_06 古窑锻坊) vs Unboxed Header (v3_01 遗卷刀谱 & v3_02 流派秘传)
    if (this.useConsoleTopBar) {
      if (this.back) this.back.visible = false;
      this.plates.hide('cards.back');
      this.plates.hide('cards.header');
      this.plates.hide('cards.wallet');
      this.plates.hide('cards.tabs');
      this.plates.hide('cards.grasp');
      this.plates.hide('cards.inspect');
      this.inspectBtnRect = null;
      const topRes = this.plates.setConsoleTopBar('cards.topBar', {
        title: this.header?.title ?? '',
        backHot: !!this.backHot,
        tabs: this.tabsOpt?.items,
        activeTab: this.tabsOpt?.active,
        grasp: this.graspBarOpt ? {
          used: this.graspBarOpt.used,
          cap: this.graspBarOpt.cap,
          nextCost: this.graspBarOpt.nextCost,
          have: this.graspBarOpt.have,
          canExpand: this.graspBarOpt.canExpand,
          btnHot: this.graspBtnHot,
        } : undefined,
        wallet: this.wallet ?? undefined,
        visible: showChrome,
      });
      this.topBackRect = topRes.backRect;
      this.tabRects = topRes.tabRects;
      this.graspBtnRect = topRes.graspBtnRect;
    } else {
      this.plates.hide('cards.topBar');
      this.topBackRect = null;
      if (this.canLeave) {
        if (!this.back) {
          this.back = backShield();
          this.back.userData.noTilt = true;
          this.back.traverse(o => { o.renderOrder = 34; });
          L.scene.add(this.back);
        }
        this.backK = this.leaving >= 0 ? Math.max(0, this.backK - dt * 6) : Math.min(1, this.backK + dt * 5);
        const r = Math.max(20 * kk, Math.min(40 * kk, L.h * 0.056));
        this.backAt = {
          x: Math.max(r + 20 * kk, L.w * 0.048, safe.left + r + 10),
          y: Math.max(r + 14 * kk, 40 * kk, safe.top + r + 8),
          r,
        };
        const bb = this.back;
        bb.visible = this.backK > 0.02;
        const bz = 0.6 + this.backHot * 0.2;
        L.at(this.backAt.x, this.backAt.y, bz, bb.position);
        bb.scale.setScalar(L.px(r * 2, bz) * (this.backDown ? 0.88 : 1) * (1 + 0.07 * this.backHot) * (0.6 + 0.4 * this.backK));
        bb.rotation.set(0, 0.12 + Math.sin(t * 0.7) * 0.03, Math.sin(t * 1.3) * 0.02);
        bb.setOpacity(this.backK);
        bb.setRim(this.backHot ? 0xffe498 : 0x9aa4b4, this.backHot ? 0.65 : 0.25);
        const bLbl = PAD.device === 'key' ? '返回 Esc' : PAD.device === 'pad' ? msg`返回 ${padName(1)}` : '返回';
        this.plates.setTag('cards.back', {
          text: bLbl,
          x: this.backAt.x + r + 48 * kk,
          y: this.backAt.y,
          color: this.backHot ? '#fff8d4' : '#f2e8d2',
          accent: this.backHot ? '#ffd87a' : '#8a7a5c',
          visible: this.backK > 0.3 && showChrome,
          order: 52,
        });
      } else {
        if (this.back) this.back.visible = false;
        this.plates.hide('cards.back');
      }

      const c0 = this.cards[0];
      if (this.header && showChrome && c0) {
        const align = this.header.align ?? (this.isManualDojo ? 'left' : 'center');
        const hx = align === 'left' ? Math.max(L.w * 0.059, safe.left + 16) : safeCenterX;
        const hy = this.isManualDojo
          ? Math.max(L.h * 0.125, safe.top + 30 * kk)
          : this.isBoonSlabs
            ? Math.max(L.h * 0.075, safe.top + 24 * kk)
            : Math.max((this.header.sub ? 44 : 36) * kk, safe.top + 24 * kk);
        this.plates.setHeader('cards.header', {
          title: this.header.title,
          sub: this.header.sub,
          color: this.header.col ?? '#f5ede0',
          accent: this.header.accent ?? '#b88e4a',
          seal: this.header.seal,
          align,
          x: hx,
          y: hy,
          visible: true,
        });
      } else {
        this.plates.hide('cards.header');
      }

      if (this.wallet && showChrome) {
        this.plates.setWallet('cards.wallet', {
          ...this.wallet,
          x: L.w - Math.max(26 * kk, safe.topRight + 10),
          y: Math.max(34 * kk, safe.top + 20),
          visible: true,
        });
      } else {
        this.plates.hide('cards.wallet');
      }

      // Touch-only clickable `[刀客]` inspect tag on ManualDojo / BoonSlabs (placed safely left of WeChat capsule!)
      if (showChrome && PAD.device === 'touch' && (this.isManualDojo || this.isBoonSlabs) && (this.onInspectOpt || this.onInspect)) {
        this.plates.setTag('cards.inspect', {
          text: uiInspectLabel(),
          icon: 'scroll',
          x: L.w - Math.max(54 * kk, safe.topRight + 42),
          y: Math.max(24, safe.top + 20),
          color: this.inspectBtnHot ? '#fff8d4' : '#efe4cc',
          accent: this.inspectBtnHot ? '#f2cc74' : '#9c8252',
          visible: true,
          order: 52,
        });
        this.inspectBtnRect = this.plates.getRect('cards.inspect');
      } else {
        this.inspectBtnRect = null;
        this.plates.hide('cards.inspect');
      }

      const oilY = Math.max((this.header?.sub ? 96 : 82) * kk, safe.top + 56 * kk);
      if (this.oilTrackOpt && showChrome) {
        const oRes = this.plates.setOilTrack('cards.oil', {
          oil: this.oilTrackOpt.oil,
          milestones: this.oilTrackOpt.milestones,
          btnHot: this.oilBtnHot,
          x: safeCenterX,
          y: oilY,
          visible: true,
        });
        this.oilBtnRect = oRes.btnRect;
      } else {
        this.oilBtnRect = null;
        this.plates.hide('cards.oil');
      }

      if (this.tabsOpt && showChrome) {
        const tabY = this.oilTrackOpt ? oilY + (L.h < 460 ? 44 : 54) * kk : Math.max((this.header?.sub ? 106 : 86) * kk, safe.top + 60 * kk);
        this.tabRects = this.plates.setTabs('cards.tabs', this.tabsOpt.items, this.tabsOpt.active, safeCenterX, tabY);
      } else {
        this.tabRects = [];
        this.plates.hide('cards.tabs');
      }

      if (this.graspBarOpt && showChrome) {
        const gRes = this.plates.setGraspBar('cards.grasp', {
          ...this.graspBarOpt,
          btnHot: this.graspBtnHot,
          x: safeCenterX,
          y: Math.max((this.header?.sub ? 102 : 82) * kk, safe.top + 58 * kk),
          visible: true,
        });
        this.graspBtnRect = gRes.btnRect;
      } else {
        this.graspBtnRect = null;
        this.plates.hide('cards.grasp');
      }
    }

    // 2. Manual Dojo Right 3D Mini-World (v3_01)
    if (this.isManualDojo && this.dojoStage) {
      const selEntry = showChrome ? (this.cards[this.focus]?.e ?? null) : null;
      if (!hasSafe) {
        this.dojoStage.layout(L.w * 0.6594, L.h * 0.5236, L.w * 0.5344, L.h * 0.6472);
      } else {
        const xMin = Math.max(L.w * 0.055, safe.left + 12);
        const xMax = Math.min(L.w * 0.945, L.w - safe.right - 12);
        const availW = Math.max(260, xMax - xMin);
        const dojoW = availW * 0.614;
        const dojoCx = xMax - dojoW * 0.5;
        const yTop = Math.max(L.h * 0.18, safe.capsuleBottom + 10);
        const yBot = L.h - (Math.round(L.h * 0.072) + safe.bottom) - 8;
        this.dojoStage.layout(dojoCx, (yTop + yBot) * 0.5, dojoW, Math.max(150, yBot - yTop));
      }
      this.dojoStage.setEntry(selEntry, false);
      this.dojoStage.setActiveTerm(this.activeTipTermId());
      this.dojoStage.update(dt, showChrome ? 1 : 0);
    }

    // 3. Dynamic Boon Slab Target Widths & Positions (v3_02: unfocused 274×408, focused 388×474 on 720p; expanded on compact phones)
    if (this.isBoonSlabs && this.cards.length) {
      const subLift = this.subBarOpt ? L.h * 0.026 : 0;
      const wIdle = safeSpanW * (safe.compact ? 0.246 : 0.2141);
      const hIdle = L.h * (safe.compact ? (this.subBarOpt ? 0.565 : 0.615) : (this.subBarOpt ? 0.535 : 0.5667));
      const wFoc = safeSpanW * (safe.compact ? 0.348 : 0.3031);
      const hFoc = L.h * (safe.compact ? (this.subBarOpt ? 0.650 : 0.715) : (this.subBarOpt ? 0.620 : 0.6583));
      const gap = safeSpanW * (safe.compact ? 0.013 : 0.0125);
      const wEq = (wIdle * 2 + wFoc) / 3, hEq = (hIdle + hFoc) * 0.5;
      const neutral = this.focus < 0;
      const widths = neutral
        ? this.cards.map(() => wEq)
        : this.cards.map((_, idx) => (idx === this.focus ? wFoc : wIdle));
      const tot = widths.reduce((a, bw, idx) => a + bw + (idx ? gap : 0), 0);
      let xCur = safeCenterX - tot / 2;
      const kLerp = Math.min(1, dt * 16);
      this.cards.forEach((c, idx) => {
        c.targetW = widths[idx];
        c.targetH = neutral ? hEq : (idx === this.focus ? hFoc : hIdle);
        c.targetX = xCur + c.targetW / 2;
        xCur += c.targetW + gap;
        c.x += (c.targetX - c.x) * kLerp;
        c.w += (c.targetW - c.w) * kLerp;
        c.h += (c.targetH - c.h) * kLerp;
        c.y = (!hasSafe ? L.h * 0.486 : L.h * (safe.compact ? 0.514 : 0.502)) - subLift;
      });
    }

    // 4. Bottom detail panel for Keepsake / Lantern showcases
    if ((this.layoutMode === 'keepsake' || this.layoutMode === 'weapons' || this.layoutMode === 'lantern') && this.detailOpt && showChrome && this.cards[this.focus]) {
      const det = this.detailOpt(this.focus);
      const detW = Math.min(safeSpanW - 60 * kk, this.layoutMode === 'lantern' ? 760 * kk : 820 * kk);
      const detY = L.h - Math.max((this.layoutMode === 'lantern' ? 80 : 94) * kk, safe.bottom + 54 * kk);
      this.detailBtnRect = this.plates.setDetail('cards.detail', {
        ...det,
        actionHot: this.detailBtnHot,
        activeTermId: this.activeTipTermId(),
        x: safeCenterX,
        y: detY,
        w: detW,
        visible: true,
      });
    } else {
      this.detailBtnRect = null;
      this.plates.hide('cards.detail');
    }

    // 5. Right-side Console Detail Panel (`altar` / `forge` pure 2D) & 3D Sabre Showcase (`weapon` ONLY!)
    if ((this.layoutMode === 'workbench' || this.layoutMode === 'arcana') && this.workbenchOpt && showChrome && this.cards[this.focus]) {
      const fc = this.cards[this.focus];
      const wb = this.workbenchOpt(this.focus);
      const iconKey = itemForCard(fc.b.id) ?? fc.b.id;
      const res = this.plates.setWorkbench('cards.workbench', {
        ...wb,
        iconKey,
        btnHot: this.workbenchBtnHot,
        subBtnHot: this.workbenchSubBtnHot,
        activeTermId: this.activeTipTermId(),
        x: this.workbenchBox.x,
        y: this.workbenchBox.y,
        w: this.workbenchBox.w,
        h: this.workbenchBox.h,
        visible: true,
      });
      this.workbenchBtnRect = res.btnRect;
      this.workbenchSubBtnRect = res.subBtnRect;
      const isHeroBlade = wb.layoutStyle === 'weapon' && !!fc.b.workInfo?.weaponId;
      if (!isHeroBlade) {
        // Compact Detail Panel (`altar` / `forge`): mount real 3D voxel item inside top-left header emblem socket (NO half-screen surveillance bay!)
        const emSlot = res.emblem;
        const pKey = `emb|${fc.b.id}|${iconKey}`;
        if (!emSlot) {
          this.disposeWorkbenchPreview();
        } else {
          if (!this.workbenchPreview || this.workbenchPreview.key !== pKey) {
            this.disposeWorkbenchPreview();
            const root = new THREE.Group();
            root.userData.noTilt = true;
            const back = new THREE.Mesh(
              new THREE.PlaneGeometry(1, 1),
              new THREE.MeshBasicMaterial({ color: 0x06070b, transparent: true, opacity: 0.94, depthWrite: false }),
            );
            back.renderOrder = 31;
            root.add(back);
            const real = itemForCard(fc.b.id);
            const model = (real ? itemModel(real) : null) ?? glyphIcon3D(fc.b.id, fc.b.glyph, fc.locked ? 0x626674 : hexOf(fc.b.col));
            model.traverse(o2 => { o2.renderOrder = 33; });
            root.add(model);
            L.scene.add(root);
            this.workbenchPreview = { key: pKey, model, root, embers: [], back };
          }
          const pv = this.workbenchPreview!;
          L.at(emSlot.x, emSlot.y, 0.12, pv.root.position);
          const u = L.px(1, 0.12);
          if (pv.back) pv.back.scale.set(emSlot.size * u, emSlot.size * u, 1);
          pv.model.position.set(0, 0, 0.24);
          pv.model.scale.setScalar(emSlot.size * 0.76 * u);
          pv.root.rotation.set(0, 0, 0);
          pv.model.rotation.set(0.24, -0.24, 0);
          pv.model.idle(t, fc.locked ? 0 : 0.012, fc.locked ? 0 : 0.18);
          pv.model.setGlow(wb.btnEnabled || fc.b.arcanaInfo?.active ? 1.18 : 0.94);
          pv.model.setDim(0);
          pv.model.setSealed(fc.locked);
          pv.root.visible = true;
        }
      } else {
        const pKey = `${fc.b.id}|${fc.b.workInfo?.weaponId ?? ''}|${fc.b.workInfo?.unlocked === false ? 0 : 1}`;
        if (!this.workbenchPreview || this.workbenchPreview.key !== pKey) {
          this.disposeWorkbenchPreview();
          this.weaponYaw = 0;
          this.weaponDrag = null;
          const root = new THREE.Group();
          root.userData.noTilt = true;
          const model = weaponUiModel(fc.b.workInfo!.weaponId!, fc.b.workInfo!.unlocked === false);
          model.traverse(o2 => { o2.renderOrder = 33; });
          root.add(model);

          // Atmospheric 3D voxel forge embers floating gently around the Sabre showcase
          const embers: TierMote[] = [];
          const emCols = [0xff8832, 0xffd068, 0xff5a26];
          for (let k = 0; k < 9; k++) {
            const sz = k % 3 === 0 ? 0.011 : 0.0075;
            const em = new THREE.Mesh(
              new THREE.BoxGeometry(sz, sz, sz),
              new THREE.MeshBasicMaterial({ color: emCols[k % emCols.length], transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }),
            );
            em.renderOrder = 32;
            root.add(em);
            embers.push({
              mesh: em,
              phase: k * 1.17,
              speed: 0.68 + (k % 4) * 0.14,
              baseX: ((k * 0.27) % 0.84) - 0.42,
              baseY: ((k * 0.19) % 0.34) - 0.17,
              ampX: 0.025 + (k % 3) * 0.01,
              ampY: 0.08 + (k % 2) * 0.04,
              rise: true,
            });
          }

          L.scene.add(root);
          this.workbenchPreview = { key: pKey, model, root, embers };
        }
        const pv = this.workbenchPreview;
        if (pv) {
          const sc = res.showcase;
          L.at(sc.x, sc.y, 0.25, pv.root.position);
          const u = L.px(1, 0.25);
          const mScale = Math.min(sc.w * 0.62, sc.h * 1.38) * u;
          pv.model.scale.setScalar(mScale);
          pv.model.position.set(-sc.w * 0.012 * u, sc.h * 0.055 * u, 0.28);
          pv.root.rotation.set(0, this.weaponYaw, 0);
          pv.model.idle(t, 0.010, 0.06);
          pv.model.setGlow(wb.btnEnabled ? 1.18 : 0.96);
          const spanW = sc.w * u * 0.86, spanH = sc.h * u * 0.82;
          for (const em of pv.embers) {
            const cyc = (t * em.speed * 0.45 + em.phase) % 1;
            const fadeK = Math.sin(cyc * Math.PI);
            em.mesh.position.set(
              (em.baseX + Math.sin(t * em.speed + em.phase) * em.ampX) * spanW,
              (-0.42 + cyc * 0.84) * spanH,
              0.12,
            );
            em.mesh.scale.setScalar(sc.w * u * 0.85);
            (em.mesh.material as THREE.MeshBasicMaterial).opacity = fadeK * 0.68;
          }
          pv.root.visible = true;
        }
      }
    } else {
      this.workbenchBtnRect = null;
      this.workbenchSubBtnRect = null;
      this.plates.hide('cards.workbench');
      if (this.workbenchPreview) this.workbenchPreview.root.visible = false;
    }

    // 5.5 Optional Deluxe Sub-Action Bar (e.g. Du Wu's `[ F · 再温一壶老酒 ]` strip above the footer)
    if (this.subBarOpt && showChrome && this.cards.length) {
      if (!this.subBarMesh) {
        this.subBarMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
        );
        this.subBarMesh.userData.noTilt = true;
        this.subBarMesh.renderOrder = 52;
        L.scene.add(this.subBarMesh);
      }
      const tk = uiTextScale(L.w, L.h);
      const barW = Math.min(safeSpanW * 0.88, Math.round(740 * tk));
      const barH = Math.max(32, Math.round(36 * tk));
      const footReserve = (this.footer !== '' && PAD.device !== 'touch') ? Math.round(L.h * (safe.compact ? 0.072 : 0.084)) + safe.bottom * 0.45 : Math.max(10, safe.bottom + 8);
      const barCy = L.h - footReserve - barH * 0.5 - Math.round(8 * kk);
      const dprSb = uiTexDpr(L, barW, barH);
      const sbKey = `sb2|${Math.round(barW)}x${Math.round(barH)}@${dprSb}|${this.subBarOpt.label}|${this.subBarOpt.desc}|${this.subBarHot ? 1 : 0}|${language}|${BODY_FONT.version}`;
      if (sbKey !== this.subBarKey) {
        this.subBarKey = sbKey;
        const cw = Math.max(16, Math.round(barW * dprSb)), ch = Math.max(12, Math.round(barH * dprSb));
        const c = makeCanvas(cw, ch) as HTMLCanvasElement;
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = true;
        const b = Math.max(1, Math.round(dprSb));
        g.fillStyle = this.subBarHot ? 'rgba(54, 38, 18, 0.94)' : 'rgba(12, 13, 19, 0.90)';
        g.fillRect(0, 0, cw, ch);
        g.strokeStyle = this.subBarHot ? '#ffe494' : 'rgba(206, 162, 84, 0.68)';
        g.lineWidth = b;
        g.strokeRect(b, b, cw - b * 2, ch - b * 2);
        const btnStr = `[ ${localize(this.subBarOpt.label)} ]`;
        const descStr = localize(this.subBarOpt.desc);
        let fpx = Math.max(Math.round(13.5 * dprSb), Math.round(15.5 * tk * dprSb));
        const gapSb = Math.round(16 * kk * dprSb);
        while (fpx > Math.round(11 * dprSb) && bodyW(btnStr, fpx) + gapSb + bodyW(descStr, fpx) > cw - Math.round(24 * dprSb)) fpx--;
        const tot = Math.ceil(bodyW(btnStr, fpx) + gapSb + bodyW(descStr, fpx));
        const x0 = Math.max(Math.round(12 * dprSb), Math.round((cw - tot) / 2));
        const ty = Math.round(ch * 0.5 - fpx * 0.55);
        bodyText(g, btnStr, x0, ty, fpx, this.subBarHot ? '#fff8e2' : '#f4cf76', 'left', '#07060a');
        bodyText(g, descStr, x0 + Math.ceil(bodyW(btnStr, fpx)) + gapSb, ty, fpx, '#ded4c2', 'left', '#07060a');
        freeCanvasTex(this.subBarTex);
        const tx = new THREE.CanvasTexture(c);
        tx.minFilter = THREE.LinearFilter;
        tx.magFilter = THREE.LinearFilter;
        tx.generateMipmaps = false;
        tx.colorSpace = THREE.SRGBColorSpace;
        this.subBarTex = tx;
        const sm = this.subBarMesh.material as THREE.MeshBasicMaterial;
        sm.map = tx;
        sm.needsUpdate = true;
      }
      L.at(safeCenterX, barCy, 6, this.subBarMesh.position);
      this.subBarMesh.scale.set(L.px(barW, 6), L.px(barH, 6), 1);
      this.subBarMesh.visible = true;
      this.subBarRect = { x: safeCenterX - barW / 2, y: barCy - barH / 2, w: barW, h: barH };
    } else {
      if (this.subBarMesh) this.subBarMesh.visible = false;
      this.subBarRect = null;
    }

    // 6. Full-Width Console Footer Bar
    const cLast = this.cards[this.cards.length - 1];
    if (showChrome && cLast) {
      const hasBoonEntries = this.cards.some(c => !!c.e);
      const defaultFoot = this.isManualDojo
        ? uiConsoleFooter('manual')
        : (this.isBoonSlabs && hasBoonEntries)
          ? uiConsoleFooter('boon')
          : PAD.device === 'touch'
            ? ''
            : PAD.device === 'pad'
              ? (this.canLeave ? msg`十字键 选择 | ${padName(0)} 确认 | ${padName(1)} 返回` : msg`十字键 选择 | ${padName(0)} 确认`)
              : (this.canLeave ? '方向键 选择 | Enter 确认 | Esc 返回' : '方向键 选择 | Enter 确认');
      let footTxt = this.footer !== null ? (this.footer ? localize(this.footer) : '') : defaultFoot;
      if (footTxt && PAD.device !== 'touch' && this.focusedGlossaryTerms().length > 0 && !/术语|Glossary/i.test(footTxt)) {
        const gHint = PAD.device === 'pad' ? `${padName(11)} ${localize('术语')}` : `H ${localize('术语')}`;
        footTxt = `${footTxt} | ${gHint}`;
      }
      if (footTxt) {
        const footY = L.h - Math.max(safe.compact ? 17 : 28 * kk, safe.bottom + 14);
        this.footerRects = this.plates.setFooter('cards.footer', footTxt, safeCenterX, footY, true);
      } else {
        this.footerRects = [];
        this.plates.hide('cards.footer');
      }
    } else {
      this.footerRects = [];
      this.plates.hide('cards.footer');
    }

    // 7. Card Transforms & Progressive Disclosure Updates
    const backEase = (k: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };
    for (const [i, c] of this.cards.entries()) {
      const focused = i === this.focus && this.leaving < 0;
      this.paint(c, focused);
      const isBoonSlab = c.L.shape === 'boonSlab';
      const isManRow = c.L.shape === 'manualRow';
      const isWork = c.L.shape === 'workRow';
      const isFlatRow = isManRow || isWork;
      const isArc = c.L.shape === 'arcana';
      const isKs = c.L.shape === 'keepsake';
      const isWep = c.L.shape === 'weapon';
      const isShop = c.L.shape === 'shop';
      const isLan = c.L.shape === 'lantern';
      const isStele = c.L.shape === 'stele';
      const isUpright = isBoonSlab || isStele || isKs || isWep || isShop || isArc || isLan;

      const r = this.instantOpen ? 1 : Math.min(1, Math.max(0, (t - c.t0) / 0.32));
      const e = backEase(r);
      if (r >= 1 && !c.landed) { c.landed = true; c.landT = 0; cue(c.st === 'boon' && c.tier >= 2 ? 'relic' : 'clack', c.st === 'boon' && c.tier >= 2 ? 0.45 : 0.50); }
      if (c.landed) c.landT = Math.min(1, c.landT + dt * 2.2);
      const want = focused ? 1 : 0;
      c.lift += (want - c.lift) * Math.min(1, dt * 14);

      let x = isBoonSlab || isArc || isFlatRow || isUpright || this.gridCols > 1 ? c.x : c.x + (1 - e) * L.w * 0.48;
      let y = isBoonSlab
        ? c.y + (1 - e) * L.h * 0.12
        : isArc || isFlatRow
          ? c.y
          : isShop || isLan
            ? c.y - (1 - e) * L.h * 0.14 - 6 * c.lift
            : isUpright || this.gridCols > 1
              ? c.y + (1 - e) * L.h * 0.18 - 5 * c.lift
              : c.y;
      let sc = isBoonSlab || isFlatRow || isArc ? 1 : 1 + 0.045 * c.lift;
      let rz = isShop || isLan ? Math.sin(t * 1.35 + i * 1.2) * (0.015 - 0.01 * c.lift) : 0;
      let rx = isBoonSlab || isFlatRow || isArc ? 0 : 0.04 * (1 - c.lift);
      let ry = 0;
      let z = isBoonSlab ? L.px(12) * c.lift : isFlatRow || isArc ? 0 : L.px(18) * c.lift;
      let alpha = r > 0 ? 1 : 0;
      let scale = L.px(c.w);

      if (isBoonSlab) {
        const aspect = c.h / Math.max(1, c.w);
        c.board.scale.set(1, aspect, 1);
        c.face.scale.set(0.996, aspect * 0.996, 1);
        c.rim.scale.set(1.015, aspect + 0.02, 1);
        if (c.picture) {
          const sPic = slabScale(focused, c.targetW, c.targetH);
          const picDiam = (focused ? 150 : 130) * sPic;
          const picScale = picDiam / Math.max(1, c.w);
          const picCy = c.h * (focused ? 0.308 : 0.314);
          const picLocalY = (c.h / 2 - picCy) / Math.max(1, c.w);
          c.picture.scale.setScalar(picScale);
          c.picture.position.set(0, picLocalY, 0.055 + c.picture.size[2] * picScale * 0.5);
        } else if (c.badge) {
          const sPic = slabScale(focused, c.targetW, c.targetH);
          const picDiam = (focused ? 140 : 122) * sPic;
          const picScale = picDiam / Math.max(1, c.w);
          const picCy = c.h * (focused ? 0.304 : 0.312);
          const picLocalY = (c.h / 2 - picCy) / Math.max(1, c.w);
          c.badge.scale.setScalar(picScale);
          c.badge.position.set(0, picLocalY, 0.062 + c.badge.size[2] * picScale * 0.5);
        }
        if (c.presses[0] && c.e) {
          const m = boonNameRowMetrics(c.e, focused, c.targetW, c.targetH);
          const shLocalX = (m.shieldCx - c.targetW / 2) / Math.max(1, c.targetW);
          const shLocalY = (c.targetH / 2 - m.rowCy) / Math.max(1, c.targetW);
          const shScale = m.shieldSz / Math.max(1, c.targetW);
          c.presses[0].scale.setScalar(shScale);
          c.presses[0].position.set(shLocalX, shLocalY, 0.052);
        }
      }

      const arcActive = isArc && !!c.b.arcanaInfo?.active;
      const lanActive = isLan && !!c.b.lanternInfo?.active;
      const isBoonTier = c.st === 'boon' && !c.locked;
      let warm = c.locked ? 0.01 : (arcActive || lanActive) ? 0.14 : isBoonSlab ? (c.tier >= 2 ? 0.10 : 0.05) * c.lift : 0.04 + 0.12 * c.lift;
      const idleRim = isBoonSlab
        ? (c.tier >= 2 ? 0.10 : c.tier === 1 ? 0.05 : 0)
        : isBoonTier && c.tier >= 2 ? 0.20 : 0;
      let rimA = (idleRim + c.lift * (isBoonSlab ? 0.14 : isFlatRow ? 0 : 0.22)) * Math.min(1, r * 1.5);

      if (this.leaving >= 0) {
        const k = Math.min(1, this.leaveT / T);
        if (i === this.leaving) {
          const pk = Math.min(1, this.leaveT / 0.16), punch = pk < 1 ? Math.sin(pk * Math.PI) * 0.08 : 0;
          sc = (1 + 0.03) * (1 + punch);
          warm = 0.25;
          rimA = Math.max(0, 0.24 - k * 0.4);
          const go = Math.max(0, (this.leaveT - 0.3) / (T - 0.3));
          if (flies && c.picture) {
            const at = this.flight!.at(c.e!.target), g = go < 0.5 ? 2 * go * go : 1 - (-2 * go + 2) ** 2 / 2;
            const endScale = at.size * 0.66 / Math.max(0.05, c.picture.scale.x);
            scale = L.px(c.w) * sc + (L.px(endScale) - L.px(c.w) * sc) * g; sc = 1;
            const sx = c.picture.position.x * scale / L.px(1), sy = c.picture.position.y * scale / L.px(1);
            x = x + (at.x - sx - x) * g; y = y + (at.y + sy - y) * g;
            z *= 1 - g; rx *= 1 - g; ry *= 1 - g;
            alpha = Math.max(0, 1 - go / 0.4); rimA *= alpha;
            c.picture.setGlow(1 + 0.6 * Math.sin(Math.min(1, go) * Math.PI));
          } else {
            const g2 = go * go;
            x += (L.w * 0.12 - x) * g2; y += (L.h * 0.08 - y) * g2;
            sc *= 1 - 0.8 * g2; alpha = 1 - g2 * 0.6;
          }
        } else {
          const kf = flies ? Math.min(1, this.leaveT / 0.4) : k, g = kf * kf;
          y += g * L.h * 0.8; rz = (i < this.leaving ? -1 : 1) * 0.3 * g; rimA = 0; warm = 0;
          if (flies) {
            alpha = 1 - kf; fade(c.board, alpha);
            for (const p of c.presses) p.setOpacity(alpha);
            if (c.picture) { c.picture.visible = alpha > 0.01; c.picture.setOpacity(alpha); }
          }
        }
      }

      const bm = c.board.material as THREE.MeshLambertMaterial;
      bm.emissiveIntensity = warm;
      if (flies && i === this.leaving) fade(c.board, alpha);
      (c.rim.material as THREE.MeshBasicMaterial).opacity = rimA;

      const vfxVis = alpha * (this.leaving >= 0 ? Math.max(0, 1 - this.leaveT * 3.2) : Math.min(1, r * 1.4));
      for (const mt of c.motes) {
        const mm = mt.mesh.material as THREE.MeshBasicMaterial;
        if (vfxVis <= 0.02) { mt.mesh.visible = false; continue; }
        mt.mesh.visible = true;
        const ph = t * mt.speed + mt.phase;
        mt.mesh.position.set(
          mt.baseX + Math.cos(ph) * mt.ampX,
          mt.baseY + Math.sin(ph * 1.3) * mt.ampY,
          0.06,
        );
        mm.opacity = vfxVis * (0.35 + 0.25 * Math.sin(ph * 2.0) + 0.20 * c.lift);
      }

      const fm = c.face.material as THREE.MeshBasicMaterial;
      fm.opacity = alpha;
      fm.color.setScalar(c.locked && !isFlatRow && !isArc ? 0.78 + 0.14 * c.lift : 1);
      if (c.lockOverlay) {
        (c.lockOverlay.material as THREE.MeshBasicMaterial).opacity = alpha;
      }

      const dim = this.leaving >= 0 && i !== this.leaving ? 0.4 : c.locked && !isWork ? 0.42 - 0.12 * c.lift : arcActive ? 0 : isArc ? 0.06 * (1 - c.lift) : 0.12 * (1 - c.lift);
      if (c.badge) {
        const isWepRow = c.st === 'weapon' || (c.st === 'workRow' && !!c.b.workInfo?.weaponId);
        const arcSealed = isArc && c.locked;
        if (!isWepRow) c.badge.rotation.set(0.24, -0.22, 0);
        c.badge.idle(t, arcSealed ? 0 : isFlatRow ? 0.01 : 0.022, arcSealed ? 0 : isFlatRow ? 0.16 : 0.3 + 0.2 * c.lift);
        c.badge.position.z = isFlatRow ? 0.08 : 0.08 + 0.04 * c.lift;
        c.badge.setGlow(c.locked ? 0.7 : 1 + 0.22 * c.lift);
        c.badge.setDim(dim);
        c.badge.setSealed(arcSealed);
      }
      if (c.picture) {
        const p = c.picture;
        p.rotation.set(isBoonSlab ? 0.22 : 0.18, isBoonSlab ? -0.20 : -0.16, 0);
        p.idle(t, isFlatRow ? 0.012 : 0.02, 0.16 + 0.12 * c.lift);
        p.position.z = (isBoonSlab ? 0.068 : 0.052) + p.size[2] * p.scale.x / 2 + 0.015 * c.lift;
        p.setDim(dim);
        if (!(flies && i === this.leaving)) p.setGlow(1 + 0.24 * c.lift);
      }
      if (c.presses.length) {
        c.focusT = focused && r >= 1 ? c.focusT + dt : 0;
        const beat = 0.38, cyc = c.presses.length * beat + 0.9, u = c.focusT > 0 ? c.focusT % cyc : -1;
        c.presses.forEach((p, j) => {
          const local = u - j * beat, on = local >= 0 && local < beat * 0.85 ? Math.sin(Math.min(1, local / (beat * 0.85)) * Math.PI) : 0;
          if (!isBoonSlab) p.position.z = 0.05 - 0.012 * on;
          p.icon.setGlow(1 + 0.8 * on);
          (p.mesh.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.28 * on;
          p.icon.setDim(dim);
          p.visible = alpha > 0.02;
          if (flies && i === this.leaving) p.setOpacity(alpha);
        });
      }
      L.at(x, y, z, c.root.position);
      c.root.scale.setScalar(scale * sc);
      c.root.rotation.set(rx, ry, rz);
      c.root.visible = r > 0;
    }

    // 8. Ivory-white 4-corner L-brackets on tile/card grids (Arcana 3×3, Keepsakes, Shop, Lanterns — hidden on BoonSlabs & Console Rows which wear bespoke focused frames!)
    const fc = this.cards[this.focus];
    const useBracketCursor = !this.isBoonSlabs && !this.isManualDojo && this.layoutMode !== 'workbench';
    if (showChrome && useBracketCursor && fc && (this.instantOpen || clock.rtime - fc.t0 > 0.22)) {
      const tx = fc.x, ty = fc.y, tw = fc.w, th = fc.h;
      if (!this.focusBox.init) {
        this.focusBox = { x: tx, y: ty, w: tw, h: th, init: true };
      } else {
        const k = Math.min(1, dt * 24);
        this.focusBox.x += (tx - this.focusBox.x) * k;
        this.focusBox.y += (ty - this.focusBox.y) * k;
        this.focusBox.w += (tw - this.focusBox.w) * k;
        this.focusBox.h += (th - this.focusBox.h) * k;
      }
      const breathe = Math.round(Math.sin(t * 3.8) * 1.0);
      this.plates.setFocusFrame('cards.focus', this.focusBox.x, this.focusBox.y, this.focusBox.w, this.focusBox.h, true, breathe);
    } else {
      this.plates.hide('cards.focus');
    }

    // 9. Collect CSS-space clickable glossary term chip rects + render active glossary tooltip/sheet
    const allHits: TermHit[] = [];
    if (showChrome) {
      allHits.push(...this.plates.termHitsOf('cards.detail'));
      allHits.push(...this.plates.termHitsOf('cards.workbench'));
      if (this.isManualDojo && this.dojoStage) allHits.push(...this.dojoStage.termHits);
      for (const c of this.cards) {
        if (c.L.shape !== 'boonSlab' || !c.termHits.length || !c.root.visible) continue;
        const sx = c.w / Math.max(1, c.targetW), sy = c.h / Math.max(1, c.targetH);
        const left0 = c.x - c.w / 2, top0 = c.y - c.h / 2;
        for (const h of c.termHits) {
          allHits.push({ termId: h.termId, x: left0 + h.x * sx, y: top0 + h.y * sy, w: h.w * sx, h: h.h * sy });
        }
      }
    }
    this.curTermHits = allHits;
    if (showChrome && this.tipMode) {
      if (this.tipMode.kind === 'single') {
        this.plates.setGlossaryTip('cards.glossary', { terms: [this.tipMode.termId], anchor: this.tipMode.anchor, visible: true });
      } else {
        const terms = this.focusedGlossaryTerms();
        if (terms.length) this.plates.setGlossaryTip('cards.glossary', { terms, visible: true });
        else this.plates.hide('cards.glossary');
      }
    } else {
      this.plates.hide('cards.glossary');
    }
  }
}

function fade(board: THREE.Object3D, a: number) {
  board.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mt = m.material as THREE.MeshLambertMaterial;
    mt.transparent = a < 0.999; mt.opacity = a; mt.depthWrite = a >= 0.999;
  });
  board.visible = a > 0.01;
}

/** Draw Han `回`-fretwork corner ornament (matching v3_02 focused & legendary slabs!). */
function drawHanCornerFret(g: CanvasRenderingContext2D, x: number, y: number, sx: number, sy: number, sz: number, b: number, col: string) {
  g.fillStyle = col;
  const x0 = sx > 0 ? x : x - sz;
  const y0 = sy > 0 ? y : y - sz;
  // Outer L
  g.fillRect(x0, sy > 0 ? y : y - b, sz, b);
  g.fillRect(sx > 0 ? x : x - b, y0, b, sz);
  // Inner spiral hook
  const p = Math.round(sz * 0.34);
  const inner = Math.round(sz * 0.44);
  const ix = sx > 0 ? x + p : x - p - inner;
  const iy = sy > 0 ? y + p : y - p - inner;
  g.fillRect(ix, iy, inner, b);
  g.fillRect(ix, iy + inner - b, inner, b);
  g.fillRect(ix, iy, b, inner);
  g.fillRect(ix + inner - b, iy, b, inner);
}

/** Draw a 1px square seal chop `[凡]` / `[珍]` / `[绝]` in mineral pigment. */
function drawMineralChop(g: CanvasRenderingContext2D, txt: string, x: number, cy: number, sz: number, b: number, col: string, dpr: number) {
  const y0 = Math.round(cy - sz / 2);
  g.fillStyle = 'rgba(12, 13, 20, 0.94)';
  g.fillRect(x, y0, sz, sz);
  g.fillStyle = col;
  g.fillRect(x, y0, sz, b); g.fillRect(x, y0 + sz - b, sz, b);
  g.fillRect(x, y0, b, sz); g.fillRect(x + sz - b, y0, b, sz);
  const disp = language === 'en' && txt === '绝' ? 'III' : localize(txt);
  let fpx = Math.round(sz * 0.62);
  while (fpx > 8 && bodyW(disp, fpx) > sz - b * 4) fpx--;
  bodyText(g, disp, x + Math.round(sz / 2), Math.round(cy - fpx * 0.56), fpx, col, 'center', '#07060a');
  void dpr;
}

/** Authentic dark-forged octagonal HUD iron skill shield with 8 bronze corner rivets + crisp pixel weapon/action glyph (matching v3_02!). */
function drawSlabSkillShield(g: CanvasRenderingContext2D, btn: string, cx: number, cy: number, sz: number, dpr: number) {
  const x0 = Math.round(cx - sz / 2), y0 = Math.round(cy - sz / 2);
  const cut = Math.max(3, Math.round(sz * 0.24));
  const b = Math.max(1, Math.round(dpr));
  const fillOct = (ox: number, oy: number, osz: number, ocut: number) => {
    g.fillRect(ox + ocut, oy, osz - 2 * ocut, osz);
    g.fillRect(ox, oy + ocut, osz, osz - 2 * ocut);
    for (let i = 1; i < ocut; i++) {
      g.fillRect(ox + ocut - i, oy + i, osz - 2 * (ocut - i), osz - 2 * i);
    }
  };
  g.fillStyle = '#08080c';
  fillOct(x0 - b, y0 - b, sz + b * 2, cut + b);
  g.fillStyle = '#626678';
  fillOct(x0, y0, sz, cut);
  const inP = Math.max(2, Math.round(sz * 0.13));
  g.fillStyle = '#181a24';
  fillOct(x0 + inP, y0 + inP, sz - inP * 2, Math.max(1, cut - Math.round(inP * 0.6)));
  g.fillStyle = '#9aa0b4';
  g.fillRect(x0 + cut, y0, sz - 2 * cut, b);
  // 8 warm bronze corner rivets
  const rv = Math.max(2, Math.round(2 * dpr));
  g.fillStyle = '#d8a858';
  for (const [rx, ry] of [
    [x0 + cut - rv, y0 + b], [x0 + sz - cut, y0 + b],
    [x0 + cut - rv, y0 + sz - b - rv], [x0 + sz - cut, y0 + sz - b - rv],
    [x0 + b, y0 + cut - rv], [x0 + sz - b - rv, y0 + cut - rv],
    [x0 + b, y0 + sz - cut], [x0 + sz - b - rv, y0 + sz - cut],
  ]) g.fillRect(rx, ry, rv, rv);

  // Crisp pixel action glyph inside octagonal core (diagonal blade / willow dart / dash boot / jump arrow)
  const u = Math.max(1, Math.round((sz - inP * 2) / 11));
  const R = (gx: number, gy: number, gw: number, gh: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(Math.round(cx + (gx - 5.5) * u), Math.round(cy + (gy - 5.5) * u), gw * u, gh * u);
  };
  if (btn === 'special' || btn === 'dart') {
    // Diagonal willow-leaf dart (柳叶镖)
    for (let k = 0; k < 6; k++) R(3 + k, 7 - k, 2, 1, k >= 3 ? '#eef6ff' : '#9eb8d8');
    R(8, 2, 2, 2, '#ffffff');
    R(2, 8, 2, 2, '#dc9848');
    R(1, 9, 1, 1, '#d84238');
  } else if (btn === 'dash') {
    // Swift dash boot + wind lines
    R(1, 4, 3, 1, '#84dcff'); R(2, 6, 2, 1, '#84dcff');
    R(5, 3, 3, 4, '#d8e4f2'); R(4, 7, 5, 2, '#f0f6ff'); R(4, 9, 5, 1, '#c8984c');
  } else if (btn === 'jump') {
    // Rising leap arrow
    R(5, 2, 1, 6, '#eef6ff'); R(4, 3, 3, 1, '#eef6ff'); R(3, 4, 5, 1, '#9ad8ff');
    R(3, 9, 5, 1, '#c8a464');
  } else {
    // Diagonal forged ring-pommel blade (斩 / 藏锋)
    for (let k = 0; k < 6; k++) {
      R(3 + k, 7 - k, 2, 1, '#eef4ff');
      R(3 + k, 8 - k, 1, 1, '#8c9cb4');
    }
    R(2, 7, 3, 1, '#e0ac52');
    R(2, 8, 2, 2, '#c88838');
    R(1, 9, 1, 1, '#d84238');
  }
}

/** act-205: Matte Obsidian-Ink Vertical Slab Face for Provisions (杜五火塘干粮), Death Verdict & Run Summary (`!c.e`). */
function paintEventSlabFace(c: Card, focused: boolean, w: number, h: number, rawDpr: number, activeTermId?: TermId | null, outHits?: TermHit[]) {
  const dpr = Math.max(1.5, Math.min(3, rawDpr || 1));
  const devHits: TermHit[] = [];
  const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: activeTermId ?? null };
  const s = slabScale(focused, w, h);
  const ts = slabTextScale(s);
  const W = Math.max(16, Math.round(w * dpr)), H = Math.max(16, Math.round(h * dpr));
  const cv = makeCanvas(W, H) as HTMLCanvasElement;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  const b = Math.max(1, Math.round(dpr * Math.min(1.15, Math.max(0.75, s))));
  const ti = Math.max(0, Math.min(2, c.tier));
  const isMeal = c.b.id.startsWith('meal_');
  const isDead = c.b.id.startsWith('dead_') || c.b.id === 'haul_bonus' || c.b.id === 'return' || c.b.id === 'again';
  const minCol = ti === 2 ? '#f0c45a' : isMeal ? '#e8b660' : ti === 1 ? '#c88af8' : '#7eb6ec';
  const archHex = hexOf(c.b.col || (ti === 2 ? '#ffd268' : '#e0b870'));
  const arR = (archHex >> 16) & 255, arG = (archHex >> 8) & 255, arB = archHex & 255;

  // 1. Matte obsidian-ink mineral base + warm radial aura behind upper 3D item
  g.fillStyle = focused ? 'rgba(16, 16, 23, 0.95)' : 'rgba(12, 13, 19, 0.92)';
  g.fillRect(0, 0, W, H);

  const sealCy = Math.round(H * (focused ? 0.304 : 0.312));
  const auraR = Math.round(W * (focused ? 0.44 : 0.46));
  const grad = g.createRadialGradient(W / 2, sealCy, Math.round(auraR * 0.10), W / 2, sealCy, auraR);
  grad.addColorStop(0, `rgba(${arR}, ${arG}, ${arB}, ${focused ? 0.30 : 0.20})`);
  grad.addColorStop(0.58, `rgba(${arR}, ${arG}, ${arB}, ${focused ? 0.10 : 0.06})`);
  grad.addColorStop(1, 'rgba(14, 14, 20, 0)');
  g.fillStyle = grad;
  g.fillRect(0, Math.max(0, sealCy - auraR), W, Math.min(H, auraR * 2));

  // 2. Crisp 1px Hairline Frame + Han Fretwork on Focused
  let cornerClearX = 0;
  if (focused) {
    const pOut = Math.max(2, Math.round(4 * s * dpr)), pIn = Math.max(5, Math.round(9 * s * dpr));
    g.fillStyle = minCol;
    g.fillRect(pOut, pOut, W - pOut * 2, b);
    g.fillRect(pOut, H - pOut - b, W - pOut * 2, b);
    g.fillRect(pOut, pOut, b, H - pOut * 2);
    g.fillRect(W - pOut - b, pOut, b, H - pOut * 2);
    g.fillStyle = 'rgba(228, 196, 132, 0.36)';
    g.fillRect(pIn, pIn, W - pIn * 2, b);
    g.fillRect(pIn, H - pIn - b, W - pIn * 2, b);
    g.fillRect(pIn, pIn, b, H - pIn * 2);
    g.fillRect(W - pIn - b, pIn, b, H - pIn * 2);
    const fretSz = Math.max(8, Math.round(18 * s * dpr));
    drawHanCornerFret(g, pIn, pIn, 1, 1, fretSz, b, minCol);
    drawHanCornerFret(g, W - pIn, pIn, -1, 1, fretSz, b, minCol);
    drawHanCornerFret(g, pIn, H - pIn, 1, -1, fretSz, b, minCol);
    drawHanCornerFret(g, W - pIn, H - pIn, -1, -1, fretSz, b, minCol);
    cornerClearX = pIn + Math.round(fretSz * 0.78) + Math.max(Math.round(5 * dpr), Math.round(6 * s * dpr));
  } else {
    g.fillStyle = 'rgba(88, 86, 102, 0.72)';
    g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b);
    g.fillRect(0, 0, b, H); g.fillRect(W - b, 0, b, H);
    g.fillStyle = minCol;
    g.fillRect(0, 0, W, Math.max(2, b * 2));
  }

  // 3. Top Micro-Header + Right Tag Badge
  const topPadX = Math.max(cornerClearX, Math.round(10 * dpr), Math.round((focused ? 28 : 16) * s * dpr));
  const topCy = Math.max(Math.round((focused ? 19 : 15) * dpr), Math.round((focused ? 31 : 25) * s * dpr));
  const hdrPx = Math.max(Math.round(12.5 * dpr), Math.round((focused ? 16.5 : 15.5) * ts * dpr));
  const catTxt = localize(isMeal ? '伙房干粮' : isDead ? '江湖抉择' : '抉择');
  bodyText(g, catTxt, topPadX, Math.round(topCy - hdrPx * 0.56), hdrPx, focused ? '#ece2d0' : '#d6ccb8', 'left', '#07060a');

  const tagStr = localize(tagOf(c.b, c.tier, c.st));
  if (tagStr) {
    let tp = hdrPx;
    const maxTagW = W - topPadX * 2 - Math.ceil(bodyW(catTxt, hdrPx)) - Math.round(10 * dpr);
    while (tp > Math.round(10.5 * dpr) && bodyW(tagStr, tp) > maxTagW) tp--;
    if (maxTagW > Math.round(20 * dpr)) {
      bodyText(g, tagStr, W - topPadX, Math.round(topCy - tp * 0.56), tp, minCol, 'right', '#07060a');
    }
  }

  // 4. Centered Title
  const rawName = localize(c.b.name);
  const maxNameW = W - Math.round(22 * s * dpr);
  let namePx = Math.max(Math.round(16 * dpr), Math.round((focused ? 29 : 25) * ts * dpr));
  while (namePx > Math.round(12.5 * dpr) && bodyW(rawName, namePx) > maxNameW) namePx--;
  const rowCy = Math.round(H * (focused ? 0.516 : 0.544));
  bodyText(g, rawName, W / 2, Math.round(rowCy - namePx * 0.56), namePx, c.locked ? '#a8a298' : '#faf4e6', 'center', '#07060a');

  if (focused) {
    const divY = Math.round(H * 0.585);
    const divX0 = Math.round(32 * s * dpr), divW = W - divX0 * 2;
    g.fillStyle = 'rgba(214, 176, 98, 0.36)';
    g.fillRect(divX0, divY, divW, b);
  }

  // 5. Primary Description Line + Progressive Disclosure Box on Focused Slab
  const lines = descOf(c.b, c.tier).filter(Boolean);
  const l1 = lines[0] ?? '';
  const l2 = lines[1] ?? '';
  const maxEffW = W - Math.round((focused ? 28 : 20) * s * dpr);

  const drawWrappedCenter = (txt: string, topY: number, basePx: number, col: string, numC: string, boxHeight = 0) => {
    const loc = localize(txt);
    const chipAllow = pickChipTerms([loc], language === 'en', 2);
    const chipped = new Set<TermId>();
    const lOpts: RichLineOpts = { ...rOpts, chipAllow, chipped };
    let ep = basePx;
    const minEp = Math.max(Math.round(11 * dpr), Math.round(12.5 * ts * dpr));
    if (richLine(null, loc, 0, 0, ep, col, numC, !c.locked, false, 'left', lOpts) > maxEffW) {
      // 以居中的分隔点为先，避免把「连战收益 +25%」中的数值挤到下一行。
      const dot = loc.indexOf('·');
      const splitIdx = dot > 1 && dot < loc.length - 1 ? dot : loc.search(/[：:，、 ]/);
      if (splitIdx > 1 && splitIdx < loc.length - 1) {
        const p1 = loc.slice(0, splitIdx + (/[：:，]/.test(loc[splitIdx]) ? 1 : 0)).trim();
        const p2 = loc.slice(splitIdx + 1).trim();
        while (ep > minEp && (richLine(null, p1, 0, 0, ep, col, numC, !c.locked, false, 'left', lOpts) > maxEffW || richLine(null, p2, 0, 0, ep, col, numC, !c.locked, false, 'left', lOpts) > maxEffW)) ep--;
        if (boxHeight) topY += Math.round((boxHeight - ep * 2.49) / 2);
        richLine(g, p1, Math.round(W / 2), topY, ep, col, numC, !c.locked, false, 'center', lOpts);
        richLine(g, p2, Math.round(W / 2), topY + Math.round(ep * 1.34), ep, col, numC, !c.locked, false, 'center', lOpts);
        return;
      }
    }
    while (ep > minEp && richLine(null, loc, 0, 0, ep, col, numC, !c.locked, false, 'left', lOpts) > maxEffW) ep--;
    if (boxHeight) topY += Math.round((boxHeight - ep * 1.15) / 2);
    richLine(g, loc, Math.round(W / 2), topY, ep, col, numC, !c.locked, false, 'center', lOpts);
  };

  if (l1) {
    const ep = Math.max(Math.round(13 * dpr), Math.round((focused ? 18 : 16.5) * ts * dpr));
    drawWrappedCenter(l1, Math.round(H * (focused ? 0.614 : 0.642)), ep, c.locked ? '#a8a098' : '#eee6d8', '#fff4b8');
  }

  if (focused) {
    const boxX = Math.max(Math.round(10 * dpr), Math.round(24 * s * dpr)), boxW = W - boxX * 2;
    const dp = Math.max(Math.round(12.5 * dpr), Math.round(15.5 * ts * dpr));
    const boxH = Math.max(Math.round(dp * 2.88), Math.round(52 * s * dpr));
    const boxY = Math.round(H * 0.774);
    g.fillStyle = 'rgba(9, 11, 17, 0.82)';
    g.fillRect(boxX, boxY, boxW, boxH);
    g.strokeStyle = 'rgba(196, 162, 98, 0.52)';
    g.lineWidth = b;
    g.strokeRect(boxX, boxY, boxW, boxH);

    const detailTxt = l2 || (isMeal ? '本趟出征全程随身 · 归窑即散' : '点选即定');
    drawWrappedCenter(detailTxt, boxY, dp, '#e6dac4', minCol, boxH);
  }
  if (outHits) for (const h of devHits) outHits.push({ termId: h.termId, x: h.x / dpr, y: h.y / dpr, w: h.w / dpr, h: h.h / dpr });

  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** act-199 / act-201: Matte Obsidian-Ink Mineral-Pigment Boon Slab Face with Progressive Disclosure & Proportional Scaling! */
function paintBoonSlabFace(e: SkillEntry, focused: boolean, w: number, h: number, rawDpr: number, activeTermId?: TermId | null, outHits?: TermHit[]) {
  const dpr = Math.max(1.5, Math.min(3, rawDpr || 1));
  const devHits: TermHit[] = [];
  const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: activeTermId ?? null };
  const s = slabScale(focused, w, h);
  const ts = slabTextScale(s);
  const W = Math.max(16, Math.round(w * dpr)), H = Math.max(16, Math.round(h * dpr));
  const c = makeCanvas(W, H) as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const b = Math.max(1, Math.round(dpr * Math.min(1.15, Math.max(0.75, s))));
  const ti = Math.max(0, Math.min(2, e.tier));
  const minCols = ['#66b0f2', '#c88af8', '#f0c45a'];
  const rimCols = ['#528ac4', '#ac78de', '#daa848'];
  const minCol = minCols[ti];
  const rimCol = rimCols[ti];

  // 1. Matte obsidian-ink mineral base + top mineral wash + archetype-tinted aura behind the 3D Relic Seal
  g.fillStyle = focused ? 'rgba(16, 16, 23, 0.95)' : 'rgba(12, 13, 19, 0.92)';
  g.fillRect(0, 0, W, H);

  const topBleed = g.createLinearGradient(0, 0, 0, Math.round(H * 0.28));
  topBleed.addColorStop(0, ti === 2 ? 'rgba(218, 168, 68, 0.16)' : ti === 1 ? 'rgba(168, 98, 232, 0.16)' : 'rgba(76, 142, 218, 0.15)');
  topBleed.addColorStop(1, 'rgba(14, 14, 20, 0)');
  g.fillStyle = topBleed;
  g.fillRect(0, 0, W, Math.round(H * 0.28));

  const sealCy = Math.round(H * (focused ? 0.304 : 0.312));
  const auraR = Math.round(W * (focused ? 0.44 : 0.46));
  const archHex = e.accentHex ?? (ti === 2 ? 0xffc448 : ti === 1 ? 0xb878f0 : 0x64a8f0);
  const arR = (archHex >> 16) & 255, arG = (archHex >> 8) & 255, arB = archHex & 255;
  const grad = g.createRadialGradient(W / 2, sealCy, Math.round(auraR * 0.10), W / 2, sealCy, auraR);
  grad.addColorStop(0, `rgba(${arR}, ${arG}, ${arB}, ${focused ? 0.30 : 0.24})`);
  grad.addColorStop(0.55, ti === 2 ? 'rgba(214, 148, 46, 0.12)' : ti === 1 ? 'rgba(148, 82, 214, 0.12)' : 'rgba(62, 124, 198, 0.11)');
  grad.addColorStop(1, 'rgba(14, 14, 20, 0)');
  g.fillStyle = grad;
  g.fillRect(0, Math.max(0, sealCy - auraR), W, Math.min(H, auraR * 2));

  // Subtle horizontal ink-mist wisps flanking the Relic Seal (matching v3_02!)
  for (const [ox, oy, rw, rh, al] of [
    [-0.22, 0.04, 0.34, 0.09, 0.12],
    [0.20, -0.03, 0.36, 0.09, 0.12],
    [-0.14, -0.08, 0.28, 0.07, 0.08],
    [0.15, 0.09, 0.30, 0.07, 0.09],
  ]) {
    const wx = Math.round(W / 2 + ox * W), wy = Math.round(sealCy + oy * H);
    const wr = Math.round(rw * W);
    const wg = g.createRadialGradient(wx, wy, 2, wx, wy, wr);
    wg.addColorStop(0, `rgba(${arR}, ${arG}, ${arB}, ${al})`);
    wg.addColorStop(1, 'rgba(14, 14, 20, 0)');
    g.save();
    g.translate(wx, wy);
    g.scale(1, rh / rw);
    g.fillStyle = wg;
    g.fillRect(-wr, -wr, wr * 2, wr * 2);
    g.restore();
  }
  if (e.upgrade) {
    // Warm golden halo behind the top-right 3D upgrade ▲ pyramid
    const ux = Math.round(W * 0.65), uy = Math.round(H * 0.185), ur = Math.round(W * 0.14);
    const ug = g.createRadialGradient(ux, uy, 2, ux, uy, ur);
    ug.addColorStop(0, 'rgba(255, 214, 92, 0.32)');
    ug.addColorStop(1, 'rgba(14, 14, 20, 0)');
    g.fillStyle = ug;
    g.fillRect(ux - ur, uy - ur, ur * 2, ur * 2);
  }

  // 2. Crisp 1px Mineral Hairline Frame + Han Fretwork on Focused / Legendary Gold
  let cornerClearX = 0;
  if (focused) {
    const pOut = Math.max(2, Math.round(4 * s * dpr)), pIn = Math.max(5, Math.round(9 * s * dpr));
    g.fillStyle = minCol;
    g.fillRect(pOut, pOut, W - pOut * 2, b);
    g.fillRect(pOut, H - pOut - b, W - pOut * 2, b);
    g.fillRect(pOut, pOut, b, H - pOut * 2);
    g.fillRect(W - pOut - b, pOut, b, H - pOut * 2);
    g.fillStyle = ti === 2 ? 'rgba(244, 212, 128, 0.42)' : ti === 1 ? 'rgba(220, 196, 248, 0.38)' : 'rgba(164, 208, 250, 0.38)';
    g.fillRect(pIn, pIn, W - pIn * 2, b);
    g.fillRect(pIn, H - pIn - b, W - pIn * 2, b);
    g.fillRect(pIn, pIn, b, H - pIn * 2);
    g.fillRect(W - pIn - b, pIn, b, H - pIn * 2);
    const fretSz = Math.max(8, Math.round(19 * s * dpr));
    drawHanCornerFret(g, pIn, pIn, 1, 1, fretSz, b, minCol);
    drawHanCornerFret(g, W - pIn, pIn, -1, 1, fretSz, b, minCol);
    drawHanCornerFret(g, pIn, H - pIn, 1, -1, fretSz, b, minCol);
    drawHanCornerFret(g, W - pIn, H - pIn, -1, -1, fretSz, b, minCol);
    cornerClearX = pIn + Math.round(fretSz * 0.78) + Math.max(Math.round(5 * dpr), Math.round(6 * s * dpr));
  } else {
    g.fillStyle = 'rgba(84, 86, 102, 0.76)';
    g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b);
    g.fillRect(0, 0, b, H); g.fillRect(W - b, 0, b, H);
    // Top 2px mineral-pigment bar
    g.fillStyle = rimCol;
    g.fillRect(0, 0, W, Math.max(2, b * 2));
    if (ti === 2) {
      const pIn = Math.max(3, Math.round(5 * s * dpr)), fretSz = Math.max(7, Math.round(14 * s * dpr));
      drawHanCornerFret(g, pIn, pIn, 1, 1, fretSz, b, '#d2a648');
      drawHanCornerFret(g, W - pIn, pIn, -1, 1, fretSz, b, '#d2a648');
      cornerClearX = pIn + Math.round(fretSz * 0.78) + Math.max(Math.round(4 * dpr), Math.round(5 * s * dpr));
      const r = Math.max(2, Math.round(3.5 * s * dpr));
      g.fillStyle = '#e0463c';
      for (let dy = -r; dy <= r; dy++) { const sp = r - Math.abs(dy); g.fillRect(Math.round(W / 2) - sp, b * 2 + dy, sp * 2 + 1, 1); }
    }
  }

  // 3. Top Micro-Header: `凡品 · 影镖` or `已得升阶 · [凡] → [珍]` + right active `破势 2/2 成势`
  const topPadX = Math.max(cornerClearX, Math.round(10 * dpr), Math.round((focused ? 28 : 16) * s * dpr));
  const topCy = Math.max(Math.round((focused ? 20 : 15) * dpr), Math.round((focused ? 32 : 26) * s * dpr));
  const hdrPx = Math.max(Math.round(12.5 * dpr), Math.round((focused ? 17.5 : 16.5) * ts * dpr));
  let leftEnd = topPadX;
  if (e.upgrade) {
    const lbl = localize(focused && s > 0.72 ? '已得升阶' : '升阶') + ' · ';
    bodyText(g, lbl, topPadX, Math.round(topCy - hdrPx * 0.56), hdrPx, '#eee6d8', 'left', '#07060a');
    let cx = topPadX + Math.ceil(bodyW(lbl, hdrPx));
    const cSz = Math.max(Math.round(13 * dpr), Math.round((focused ? 21 : 19) * ts * dpr));
    const fChop = ['凡', '珍', '绝'][e.upgrade.fromTier] ?? '凡';
    const tChop = ['凡', '珍', '绝'][e.upgrade.toTier] ?? '珍';
    drawMineralChop(g, fChop, cx, topCy, cSz, b, minCols[e.upgrade.fromTier] ?? minCols[0], dpr);
    cx += cSz + Math.max(Math.round(3 * dpr), Math.round(6 * s * dpr));
    bodyText(g, '→', cx, Math.round(topCy - hdrPx * 0.56), hdrPx, '#dfd5c4', 'left', '#07060a');
    cx += Math.ceil(bodyW('→', hdrPx)) + Math.max(Math.round(3 * dpr), Math.round(6 * s * dpr));
    drawMineralChop(g, tChop, cx, topCy, cSz, b, minCols[e.upgrade.toTier] ?? minCols[1], dpr);
    leftEnd = cx + cSz;
  } else {
    const tierLbl = localize(TIER_NAMES[ti] ?? '凡品');
    const archLbl = e.archName ? localize(e.archName) : '';
    const hdrTxt = archLbl ? `${tierLbl} · ${archLbl}` : tierLbl;
    bodyText(g, hdrTxt, topPadX, Math.round(topCy - hdrPx * 0.56), hdrPx, focused ? '#f2eadc' : '#e2d9c8', 'left', '#07060a');
    leftEnd = topPadX + Math.ceil(bodyW(hdrTxt, hdrPx));
  }

  const synBadge = e.upgrade
    ? (e.archName && /成势|极势/.test(e.archName) ? e.archName : '')
    : (e.badge?.hot ? e.badge.text : '');
  if (synBadge) {
    let synLoc = localize(synBadge);
    let spSyn = hdrPx;
    const maxSynW = W - topPadX - leftEnd - Math.round(8 * s * dpr);
    if ((!focused || s < 0.72) && bodyW(synLoc, spSyn) > maxSynW) {
      synLoc = synLoc.replace(/\s*\d+\/\d+\s*/, ' · ');
    }
    const minSynPx = Math.max(Math.round(10.5 * dpr), Math.round(12.5 * ts * dpr));
    while (spSyn > minSynPx && bodyW(synLoc, spSyn) > maxSynW) spSyn--;
    if (maxSynW > Math.round(24 * s * dpr)) {
      bodyText(g, synLoc, W - topPadX, Math.round(topCy - spSyn * 0.56), spSyn, '#f2d688', 'right', '#07060a');
    }
  }

  // 4. Centered Name + [凡/珍/绝] Square Chop + Authentic Forged-Iron Octagonal HUD Skill Shield!
  const m = boonNameRowMetrics(e, focused, w, h);
  const nameX = Math.round(m.startX * dpr);
  const rowCy = Math.round(m.rowCy * dpr);
  const namePx = Math.round(m.namePx * dpr);
  bodyText(g, m.spName, nameX, Math.round(rowCy - namePx * 0.56), namePx, '#faf4e6', 'left', '#07060a');
  const chopNames = ['凡', '珍', '绝'];
  drawMineralChop(g, chopNames[ti], Math.round(m.chopX * dpr), rowCy, Math.round(m.chopSz * dpr), b, minCol, dpr);
  // Note: `e.slotBtn` mounts a real 3D `MiniShield` (`c.presses[0]`) at `m.shieldCx, m.rowCy` in `L.scene`!

  // Subtle centered hairline divider with diamond on focused slab (matching v3_02!)
  if (focused) {
    const divY = Math.round(H * 0.580);
    const divX0 = Math.round(32 * s * dpr), divW = W - divX0 * 2;
    g.fillStyle = ti === 2 ? 'rgba(216, 174, 88, 0.36)' : ti === 1 ? 'rgba(176, 128, 224, 0.36)' : 'rgba(104, 158, 218, 0.36)';
    g.fillRect(divX0, divY, divW, b);
    const dr = Math.max(1, Math.round(2.5 * s * dpr));
    g.fillStyle = minCol;
    for (let dy = -dr; dy <= dr; dy++) { const sp = dr - Math.abs(dy); g.fillRect(Math.round(W / 2) - sp, divY + dy, sp * 2 + 1, 1); }
  }

  // 5. Centered Rich-Text Effect (cleanly wraps to 2 balanced lines on narrow slabs & English copy so text NEVER overflows!)
  const effStr = localize(e.effect);
  const effChipAllow = pickChipTerms([effStr], language === 'en', 2);
  const effChipped = new Set<TermId>();
  const effOpts: RichLineOpts = { ...rOpts, chipAllow: effChipAllow, chipped: effChipped };
  const maxEffW = W - Math.round((focused ? 28 : 20) * s * dpr);
  let ep = Math.max(Math.round(13 * dpr), Math.round((focused ? 18.5 : 16.5) * ts * dpr));
  const minEp = Math.max(Math.round(10 * dpr), Math.round(11.5 * ts * dpr));
  let splitAt = -1;
  if (richLine(null, effStr, 0, 0, ep, '#eee6d8', '#fff4b8', true, true, 'left', effOpts) > maxEffW) {
    const punc = Math.max(effStr.indexOf('，'), effStr.indexOf('; '), effStr.indexOf(', '));
    if (punc > 0) {
      splitAt = punc;
    } else if (language === 'en') {
      const mid = effStr.length >> 1;
      let best = -1, bestD = 1e9;
      for (let i = 1; i < effStr.length - 1; i++) {
        if (effStr[i] === ' ' && Math.abs(i - mid) < bestD) { best = i; bestD = Math.abs(i - mid); }
      }
      splitAt = best;
    }
  }
  let wrappedFocusedEff = false;
  if (splitAt > 0) {
    const keepPunc = /[，,;]/.test(effStr[splitAt]) ? 1 : 0;
    const l1 = effStr.slice(0, splitAt + keepPunc).trim();
    const l2 = effStr.slice(splitAt + keepPunc).trim();
    let ep2 = Math.max(Math.round(12.5 * dpr), Math.round((focused ? 17 : 16) * ts * dpr));
    while (ep2 > minEp && (richLine(null, l1, 0, 0, ep2, '#ebe2d2', '#fff4b8', true, true, 'left', effOpts) > maxEffW || richLine(null, l2, 0, 0, ep2, '#ebe2d2', '#fff4b8', true, true, 'left', effOpts) > maxEffW)) ep2--;
    const y1 = Math.round(H * (focused ? 0.598 : 0.630));
    richLine(g, l1, Math.round(W / 2), y1, ep2, focused ? '#f0e8da' : '#ebe2d2', '#fff4b8', true, true, 'center', effOpts);
    richLine(g, l2, Math.round(W / 2), y1 + Math.round(ep2 * 1.30), ep2, focused ? '#f0e8da' : '#ebe2d2', '#fff4b8', true, true, 'center', effOpts);
    wrappedFocusedEff = focused;
  } else {
    const effY = Math.round(H * (focused ? 0.612 : 0.646));
    while (ep > minEp && richLine(null, effStr, 0, 0, ep, '#eee6d8', '#fff4b8', true, true, 'left', effOpts) > maxEffW) ep--;
    richLine(g, effStr, Math.round(W / 2), effY, ep, '#f0e8da', '#fff4b8', true, true, 'center', effOpts);
  }

  // 6. PROGRESSIVE DISCLOSURE: Unfocused slabs leave pure obsidian negative space below! Focused slab unfolds Stat Table + Resonance!
  if (focused) {
    const rawStat = e.upgrade ? e.upgrade.diff : e.num;
    if (rawStat) {
      // Keep numeric clauses first so all 16 boons show crisp `Label | Value` or `Label | Old → New` rows!
      const allClauses = localize(rawStat).split(/\s*·\s*/).filter(Boolean);
      const numClauses = allClauses.filter(cl => /\d/.test(cl));
      const clauses = (numClauses.length ? numClauses : allClauses).slice(0, 2);
      const boxX = Math.max(Math.round(10 * dpr), Math.round(24 * s * dpr)), boxW = W - boxX * 2;
      const rowH = Math.max(Math.round(21 * dpr), Math.round((clauses.length > 1 ? 39 : 46) * s * dpr));
      const boxH = rowH * clauses.length;
      const boxY = Math.round(H * (wrappedFocusedEff ? 0.728 : 0.708));
      g.fillStyle = 'rgba(9, 11, 17, 0.82)';
      g.fillRect(boxX, boxY, boxW, boxH);
      g.fillStyle = 'rgba(148, 140, 168, 0.58)';
      g.fillRect(boxX, boxY, boxW, b);
      g.fillRect(boxX, boxY + boxH - b, boxW, b);
      g.fillRect(boxX, boxY, b, boxH);
      g.fillRect(boxX + boxW - b, boxY, b, boxH);

      const lblPx = Math.max(Math.round(12.5 * dpr), Math.round(18 * ts * dpr));
      const valPx = Math.max(Math.round(13 * dpr), Math.round(19.5 * ts * dpr));
      clauses.forEach((cl, rIdx) => {
        const ry = boxY + rIdx * rowH;
        const rMid = Math.round(ry + rowH / 2);
        if (rIdx > 0) {
          g.fillStyle = 'rgba(132, 124, 152, 0.40)';
          g.fillRect(boxX + Math.round(10 * s * dpr), ry, boxW - Math.round(20 * s * dpr), b);
        }
        const padIn = Math.max(Math.round(8 * dpr), Math.round(15 * s * dpr));
        // Universal Upgrade matcher (`Old → New`, even with trailing words like `亮圈` / `点血` / `留一个`!)
        const upMatch = cl.match(/^(.*?)\s*([+\-−]?\d+(?:\.\d+)?(?:%|秒|点|枚|倍|层|米)?)\s*→\s*([+\-−]?\d+(?:\.\d+)?(?:\s*(?:%|秒|点|枚|倍|层|米))?)\s*(.*)$/);
        if (upMatch) {
          const [, rawPre, oldV, newV, rawSuf] = upMatch;
          const suf = rawSuf.trim();
          const cleanLbl = (suf ? `${rawPre.trim()}${suf}` : rawPre.trim()) || localize('精进效用');
          const rxEnd = boxX + boxW - padIn;
          let nClean = newV.replace(/\s+/g, '');
          if (oldV.startsWith('+') && !nClean.startsWith('+') && !nClean.startsWith('-')) nClean = '+' + nClean;
          const nvW = bodyW(nClean, valPx);
          const ar = s < 0.72 ? ' → ' : '  →  ';
          const arW = bodyW(ar, lblPx);
          const ovW = bodyW(oldV, valPx);
          let lp = lblPx;
          const maxLblW = Math.max(24, (rxEnd - nvW - arW - ovW - Math.round(6 * dpr)) - (boxX + padIn));
          while (lp > Math.round(10 * dpr) && bodyW(cleanLbl, lp) > maxLblW) lp--;
          bodyText(g, cleanLbl, boxX + padIn, Math.round(rMid - lp * 0.56), lp, '#f0e9dc', 'left', '#07060a');
          bodyText(g, nClean, rxEnd, Math.round(rMid - valPx * 0.56), valPx, '#8ef2ba', 'right', '#07060a');
          bodyText(g, ar, rxEnd - nvW, Math.round(rMid - lblPx * 0.56), lblPx, '#d6ccbc', 'right', '#07060a');
          bodyText(g, oldV, rxEnd - nvW - arW, Math.round(rMid - valPx * 0.56), valPx, '#c8c0b6', 'right', '#07060a');
        } else {
          // Universal Fresh Boon matcher (`Label Value Suffix`)
          const kvMatch = cl.match(/^([^\d+\-−]*?)\s*([+\-−]?\d+(?:\.\d+)?(?:\s*(?:%|秒|点|枚|倍|层|米))?)\s*(.*)$/);
          if (kvMatch) {
            const [, rawPre, valPart, rawSuf] = kvMatch;
            const suf = rawSuf.trim();
            const cleanLbl = (suf ? `${rawPre.trim()}${suf}` : rawPre.trim()) || localize('秘传效用');
            const vStr = valPart.replace(/\s+/g, '');
            const rxEnd = boxX + boxW - padIn;
            const vW = bodyW(vStr, valPx);
            let lp = lblPx;
            while (lp > Math.round(10 * dpr) && bodyW(cleanLbl, lp) > rxEnd - vW - (boxX + padIn) - Math.round(6 * dpr)) lp--;
            bodyText(g, cleanLbl, boxX + padIn, Math.round(rMid - lp * 0.56), lp, '#f0e9dc', 'left', '#07060a');
            bodyText(g, vStr, rxEnd, Math.round(rMid - valPx * 0.56), valPx, minCol, 'right', '#07060a');
          } else {
            let rp = lblPx;
            while (rp > Math.round(10 * dpr) && richLine(null, cl, 0, 0, rp, '#eee6d8', minCol, true, false) > boxW - padIn * 2) rp--;
            richLine(g, cl, Math.round(W / 2), Math.round(rMid - rp * 0.54), rp, '#eee6d8', minCol, true, false, 'center', rOpts);
          }
        }
      });
    }

    if (e.resNote) {
      const resTxt = localize(e.resNote).replace('：', ' · ');
      let rp = Math.max(Math.round(12 * dpr), Math.round(16.5 * ts * dpr));
      while (rp > Math.round(10 * dpr) && bodyW(resTxt, rp) > W - Math.round(16 * dpr)) rp--;
      const ry = Math.round(H * 0.936);
      const rw = Math.ceil(bodyW(resTxt, rp));
      bodyText(g, resTxt, Math.round(W / 2), Math.round(ry - rp * 0.55), rp, '#f2cf72', 'center', '#07060a');
      const wing = Math.round(26 * s * dpr), wg = Math.round(12 * s * dpr);
      const lx0 = Math.round(W / 2 - rw / 2 - wg - wing), rx0 = Math.round(W / 2 + rw / 2 + wg);
      g.fillStyle = 'rgba(222, 182, 98, 0.62)';
      if (lx0 > Math.round(12 * s * dpr)) g.fillRect(lx0, ry, wing, b);
      if (rx0 + wing < W - Math.round(12 * s * dpr)) g.fillRect(rx0, ry, wing, b);
    }
  }
  if (outHits) for (const h of devHits) outHits.push({ termId: h.termId, x: h.x / dpr, y: h.y / dpr, w: h.w / dpr, h: h.h / dpr });

  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Legacy horizontal skill plaque face (used only if non-boon skill cards ever open). */
function paintSkillFace(e: SkillEntry, w: number, h: number, dpr: number) {
  const W = Math.max(8, Math.round(w * dpr)), H = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, H), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const S = Math.max(1, Math.round(H * ROW.nameH / PIX_H)), x0 = Math.round(W * 0.004);
  const nameW = paintName(g, e, x0, Math.round(H * ROW.nameY), S, dpr);
  const row = language === 'en' ? EN_ROW : ROW;
  const isBoon = e.kind === 'boon';
  if (e.num && row === EN_ROW) paintNum(g, e.num, x0, Math.round(H * 0.84), Math.round(H * row.num), W - x0 - 4 * dpr, 'left', isBoon, isBoon ? e.tier : undefined);
  else if (e.num) paintNum(g, e.num, W - Math.round(6 * dpr), Math.round(H * ROW.nameY + (PIX_H * S - H * row.num) / 2), Math.round(H * row.num), Math.max(40, W - nameW - x0 - 20 * dpr), 'right', isBoon, isBoon ? e.tier : undefined);
  const s = row.press * h * dpr;
  if (e.steps?.length) {
    paintSeps(g, layoutPresses(e.steps, s, e.lit).items, x0, Math.round(H * row.pressY), s);
  }
  paintEffect(g, e.effect, x0, Math.round(H * row.effY), Math.round(H * row.eff), W - x0 - 4 * dpr, '#f2e8d4');
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
