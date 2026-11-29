import { language, msg, t } from './i18n';
// 暂停菜单 & 刀客全屏主机面板（act-199 对齐 v3_03 刀客·总览 & v3_04 刀客·刀法/秘传）：
//   · 暂歇 / 键位 / 设置：铁框漆面牌匾；
//   · 刀客（page === 'build'）：顶底通栏 1px 铜金细线主机栏（[Esc] 返回 | 刀客  ·  总览 · 刀法 · 秘传  ·  铁/药/钱）；
//     - Tab 0（总览）：左侧无框直渲 3D 全彩刘白立姿转台 + 单行四维属性，右侧佩刀/随身信物/悟性心法极简三槽（配真实 3D 模型）+ 激活成势；
//     - Tab 1（刀法）& Tab 2（秘传）：左侧 368px 纯单行索引列（SkillList）+ 右侧 794px 无框四角准星 3D 演武场（MoveStage）。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { onRealUpdate } from '../engine/world';
import { PAUSE } from '../engine/clock';
import { cue } from '../../audio/cues';
import { mergeBoxes, pommel, IRON_D, IRON, LACQ, LACQ_L, BRONZE, BRONZE_D } from './title';
import { paintTitle } from './opening';
import { pixW, PIX_H } from '../v2/pix';
import { ACTIONS, ACTION_WORD, BIND, PAD, padNav, paintGlyph, glyphArt, keyName, padName, rebind, resetBinds, activePad, pauseName, GLYPH_H, paintKeyCap, keyCapWidth, KEYCAP_H, uiConsoleFooter, type Nav } from './pad';
import type { BtnName } from './input';
import { SkillList, type Section } from './skillList';
import { MoveStage, type HeroShowcaseData } from './moveStage';
import { UI_WORDS } from './skillInfo';
import { UiPlatePool, type TabRect } from './uiPlate';
import { backShield, type MiniShield } from './btnBadge';
import { uiScale, uiFitScale, uiTexDpr, uiSafeInsets, freeCanvasTex } from './uiScale';
import { SKIN } from './skin';
import { makeCanvas } from '../../platform/index';
import type { ModelDef } from '../bestiary/models';
import type { WeaponId } from './weapons';
import { weaponUiModel, glyphIcon3D } from './cardBoard';
import { itemModel, itemForCard } from './itemModels';
import { skillIcon3D, skillUpgradeIcon3D } from './skillIcons';
import type { SkillEntry } from './skillFace';
import type { Model3D } from '../ui3d/models3d';

export interface MenuSetting { id?: string; label: () => string; run: () => void; show?: () => boolean }
export interface PauseHost {
  L: UiLayer;
  settings: MenuSetting[];
  canGiveUp(): boolean;
  giveUp(): void;
  toTitle?(): void;
  onRun?(): boolean;
  closed(): void;
  buildTabs?(): { overview: Section[]; weapon: Section[]; boons: Section[] };
  heroStats?(): HeroShowcaseData;
  wallet?(): { iron?: number; herb?: number; coins?: number };
  boonCount?(): { count: number; cap: number };
  build?(): Section[];
  owned?(): Section[];
  skills?(): Section[];
  preview?(id: string): boolean;
  previewing?(): boolean;
  stopPreview?(): void;
  miniContext?(): { def: ModelDef; weaponId: WeaponId; weaponLv: number };
}
type Page = 'main' | 'keys' | 'set' | 'ask' | 'askTitle' | 'build' | 'owned' | 'skills';
interface Row { id: string; label: () => string; act?: BtnName; run?: () => void }

const TXT = { on: '#d9ccb2', sel: '#ffd88a', dim: '#8a7e70', line: '#0a0708', wait: '#ffe6b0' };

function slab(w: number, h: number) {
  const sk = SKIN.id;
  const frameD = sk === 'lacquer' ? 0x160a0c : sk === 'bamboo' ? 0x4c341a : IRON_D;
  const frameL = sk === 'lacquer' ? 0xd8a238 : sk === 'bamboo' ? 0xdcc482 : IRON;
  const panel = sk === 'lacquer' ? 0x241012 : sk === 'bamboo' ? 0x382816 : LACQ;
  const panelL = sk === 'lacquer' ? 0x5c1816 : sk === 'bamboo' ? 0x5c4424 : LACQ_L;
  const capD = sk === 'lacquer' ? 0x8e1e18 : sk === 'bamboo' ? 0x765a30 : BRONZE_D;
  const capL = sk === 'lacquer' ? 0xe8ba52 : sk === 'bamboo' ? 0xb82c24 : BRONZE;
  const d = Math.max(8, h * 0.2), cap = Math.max(6, Math.round(h * 0.2)), b: Parameters<typeof mergeBoxes>[0] = [];
  b.push({ w, h, d, x: 0, y: 0, z: 0, c: frameD });
  b.push({ w: w - 4, h: Math.max(2, h * 0.08), d: d + 1, x: 0, y: h / 2 - Math.max(1, h * 0.05), z: 0.4, c: frameL });
  b.push({ w: w - cap * 1.6, h: h - Math.max(5, h * 0.2), d: d + 1.2, x: 0, y: 0, z: 0.6, c: panel });
  b.push({ w: w - cap * 1.6, h: Math.max(2, h * 0.07), d: d + 1.3, x: 0, y: h / 2 - Math.max(4, h * 0.16), z: 0.6, c: panelL });
  for (const s of [-1, 1]) {
    b.push({ w: cap, h: h + 4, d: d + 2, x: s * (w / 2 + 0.5), y: 0, z: 0.4, c: capD });
    b.push({ w: cap, h: 2, d: d + 2.2, x: s * (w / 2 + 0.5), y: (h + 4) / 2 - 1, z: 0.4, c: capL });
    b.push({ w: Math.max(3, cap * 0.55), h: Math.max(3, cap * 0.55), d: d + 3, x: s * (w / 2 - cap * 0.55), y: 0, z: 1, c: capL });
  }
  return new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xff7a2a, emissiveIntensity: 0 }));
}

function faceTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = makeCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))) as HTMLCanvasElement;
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; draw(g);
  const tx = new THREE.CanvasTexture(c); tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false; tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

const textW = (s: string, S: number) => (pixW(s) + Math.max(0, [...t(s)].length - 1)) * S;
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, S: number, col: string, align: 'l' | 'c' | 'r' = 'l') {
  const w = textW(s, S), x0 = align === 'c' ? x - w / 2 : align === 'r' ? x - w : x;
  paintTitle(g, s, Math.round(x0), Math.round(y), S, 1, col, TXT.line, Math.max(1, Math.round(S * 0.25)));
  return w;
}

class Slab {
  root = new THREE.Group(); private body: THREE.Mesh | null = null; private face: THREE.Mesh; private tex: THREE.CanvasTexture | null = null;
  w = 0; h = 0; x = 0; y = 0; inK = 0; selK = 0; flash = 0; shake = 0; delay = 0; private bodyKey = ''; private faceKey = '';
  constructor(private L: UiLayer, public row: Row) {
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.root.add(this.face); this.root.userData.noTilt = true; this.root.renderOrder = 60; L.scene.add(this.root);
  }
  size(w: number, h: number) {
    this.w = w; this.h = h; const k = `${SKIN.id}|${w.toFixed(1)}x${h.toFixed(1)}`; if (k === this.bodyKey) return; this.bodyKey = k;
    if (this.body) { this.root.remove(this.body); this.body.geometry.dispose(); (this.body.material as THREE.Material).dispose(); }
    this.body = slab(w, h); this.root.add(this.body); this.faceKey = '';
  }
  paint(key: string, draw: (g: CanvasRenderingContext2D, cw: number, ch: number, k: number) => void) {
    const fw = this.w - Math.max(6, this.h * 0.2) * 1.6, fh = this.h * 0.86;
    const k = uiTexDpr(this.L, fw, fh), full = `${key}|${fw.toFixed(1)}|${fh.toFixed(1)}|${k}`;
    if (full === this.faceKey) return; this.faceKey = full;
    freeCanvasTex(this.tex); this.tex = faceTex(fw * k, fh * k, g => draw(g, fw * k, fh * k, k));
    const m = this.face.material as THREE.MeshBasicMaterial; m.map = this.tex; m.needsUpdate = true;
    this.face.scale.set(fw, fh, 1); this.face.position.z = Math.max(8, this.h * 0.2) / 2 + 2;
  }
  update(dt: number, t: number, sel: boolean, on: boolean) {
    const L = this.L;
    this.selK += ((sel ? 1 : 0) - this.selK) * Math.min(1, dt * 12); this.flash = Math.max(0, this.flash - dt * 2.5); this.shake = Math.max(0, this.shake - dt * 3);
    const e = this.inK * this.inK * (3 - 2 * this.inK), off = (1 - e) * -(this.w + 60), sx = Math.sin(this.shake * 40) * this.shake * 8;
    L.at(this.x + off + this.selK * this.w * 0.04 + sx, this.y, this.selK * 3 + this.flash * 4, this.root.position);
    this.root.scale.setScalar(L.px(1));
    this.root.rotation.set(-0.05 + Math.sin(t * 0.8 + this.y * 0.02) * 0.015, 0.14 * (1 - 0.7 * this.selK) + Math.sin(t * 0.6 + this.y * 0.03) * 0.02, 0);
    if (this.body) { const bm = this.body.material as THREE.MeshLambertMaterial; bm.emissiveIntensity = this.selK * (0.04 + 0.02 * Math.sin(t * 3)) + this.flash * 0.35; }
    (this.face.material as THREE.MeshBasicMaterial).opacity = e; this.root.visible = on && e > 0.01;
  }
  hit(x: number, y: number) { return this.inK > 0.6 && Math.abs(x - this.x) < this.w / 2 + 6 && Math.abs(y - this.y) < this.h / 2 + 4; }
  dispose() {
    this.root.parent?.remove(this.root); this.face.geometry.dispose(); (this.face.material as THREE.Material).dispose(); freeCanvasTex(this.tex); this.tex = null;
    if (this.body) { this.body.geometry.dispose(); (this.body.material as THREE.Material).dispose(); }
  }
}

class Sign {
  m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  private tex: THREE.CanvasTexture | null = null; private key = ''; w = 0; h = 0;
  constructor(private L: UiLayer) { this.m.renderOrder = 61; this.m.userData.noTilt = true; L.scene.add(this.m); this.m.visible = false; }
  set(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, k: number) => void) {
    const k = uiTexDpr(this.L, w, h), full = `${key}|${w.toFixed(0)}x${h.toFixed(0)}|${k}`; this.w = w; this.h = h;
    if (full !== this.key) { this.key = full; freeCanvasTex(this.tex); this.tex = faceTex(w * k, h * k, g => draw(g, k)); const m = this.m.material as THREE.MeshBasicMaterial; m.map = this.tex; m.needsUpdate = true; }
  }
  place(x: number, y: number, a: number) { this.L.at(x, y, 10, this.m.position); this.m.scale.set(this.L.px(this.w, 10), this.L.px(this.h, 10), 1); (this.m.material as THREE.MeshBasicMaterial).opacity = a; this.m.visible = a > 0.01; }
  dispose() { this.m.parent?.remove(this.m); this.m.geometry.dispose(); (this.m.material as THREE.Material).dispose(); freeCanvasTex(this.tex); this.tex = null; }
}

interface OverviewSlot3D {
  key: string;
  root: THREE.Group;
  back: THREE.Mesh;
  model: Model3D;
}

const DEFAULT_KS_GLYPH = ['...####...', '..#oooo#..', '.#oooooo#.', '.#oo##oo#.', '.#oo##oo#.', '.#oooooo#.', '..#oooo#..', '...####...', '....##....', '...####...'];

export class PauseMenu {
  on = false; page: Page = 'main'; private sel = 0; private rows: Row[] = []; private slabs: Slab[] = []; private t = 0; private openT = 0;
  private fromTitle = false;
  private quickClose = false;
  private head: Sign; private foot: Sign; private marker: THREE.Mesh; private markerK = 0; private fade = 0;
  private wait: { i: number; t: number; prev: boolean[] } | null = null;
  private list: SkillList; private stage: MoveStage; private listRel = 0;
  private heroTab: 0 | 1 | 2 = 0;
  private tabPlates: UiPlatePool;
  private tabRects: TabRect[] = [];
  private topBackRect: { x: number; y: number; w: number; h: number } | null = null;
  private footerRects: Array<{ raw: string; x: number; y: number; w: number; h: number }> = [];
  private heroDrag: { x: number; moved: number } | null = null;
  private overviewSlots3D: Array<OverviewSlot3D | null> = [null, null, null];
  private relicEmblem3D: OverviewSlot3D | null = null;
  private backBtn: MiniShield; private backK = 0; private backHot = 0; private backAt = { x: 0, y: 0, r: 0 };

  constructor(private host: PauseHost) {
    const L = host.L;
    this.head = new Sign(L); this.foot = new Sign(L);
    this.list = new SkillList(L); this.stage = new MoveStage(L);
    this.tabPlates = new UiPlatePool(L);
    this.backBtn = backShield(); this.backBtn.userData.noTilt = true; this.backBtn.traverse(o => { o.renderOrder = 62; }); this.backBtn.visible = false; L.scene.add(this.backBtn);
    this.marker = pommel(); this.marker.userData.noTilt = true; this.marker.renderOrder = 62; this.marker.visible = false; L.scene.add(this.marker);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', e => this.key(e), true);
      window.addEventListener('wheel', e => { if (this.on && this.list.on && this.heroTab !== 0) this.list.scrollBy(e.deltaY * 0.6); }, { passive: true });
    }
    onRealUpdate(rdt => this.update(rdt));
  }

  private clearOverviewSlots3D() {
    for (let i = 0; i < 3; i++) {
      const s = this.overviewSlots3D[i];
      if (!s) continue;
      s.model.dispose();
      s.back.geometry.dispose();
      (s.back.material as THREE.Material).dispose();
      s.root.parent?.remove(s.root);
      this.overviewSlots3D[i] = null;
    }
  }

  private setOverviewSlotsVisible(v: boolean) {
    for (const s of this.overviewSlots3D) if (s) s.root.visible = v;
  }

  private clearRelicEmblem3D() {
    const s = this.relicEmblem3D;
    if (!s) return;
    s.model.dispose();
    s.back.geometry.dispose();
    (s.back.material as THREE.Material).dispose();
    s.root.parent?.remove(s.root);
    this.relicEmblem3D = null;
  }

  private setRelicEmblemVisible(v: boolean) {
    if (this.relicEmblem3D) this.relicEmblem3D.root.visible = v;
  }

  private syncRelicEmblem3D(e: SkillEntry | null) {
    const rc = this.stage.relicCenter;
    if (!e || !rc || this.previewing) {
      this.setRelicEmblemVisible(false);
      return;
    }
    const L = this.host.L;
    const key = `${e.kind}:${e.id}:${e.icon}:${e.upgrade ? 1 : 0}`;
    if (!this.relicEmblem3D || this.relicEmblem3D.key !== key) {
      this.clearRelicEmblem3D();
      const root = new THREE.Group();
      root.userData.noTilt = true;
      const back = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0x07080d, transparent: true, opacity: 0.94, depthWrite: false }),
      );
      back.renderOrder = 58;
      root.add(back);
      const realKey = e.customGlyph ? itemForCard(e.id) : null;
      const model = (realKey ? itemModel(realKey) : null)
        ?? (e.customGlyph ? glyphIcon3D(`rel_${e.kind}_${e.id}`, e.customGlyph, e.col) : (e.upgrade ? skillUpgradeIcon3D(e.icon) : skillIcon3D(e.icon)));
      model.traverse(o => { o.renderOrder = 63; });
      root.add(model);
      L.scene.add(root);
      this.relicEmblem3D = { key, root, back, model };
    }
    const cur = this.relicEmblem3D;
    L.at(rc.x, rc.y, 0.12, cur.root.position);
    const u = L.px(1, 0.12);
    cur.back.scale.set(rc.size * u, rc.size * u, 1);
    cur.model.position.set(0, 0, 0.24);
    cur.model.scale.setScalar(rc.size * 0.78 * u);
    cur.model.rotation.set(0.24, -0.24, 0);
    cur.model.idle(this.t, 0.012, 0.18);
    cur.model.setGlow(1.16);
    cur.model.setDim(0);
    cur.root.visible = true;
  }

  open(page: Page = 'main', o: { fromTitle?: boolean; quickClose?: boolean; tab?: 0 | 1 | 2 } = {}) {
    const p: Page = page === 'owned' || page === 'skills' ? 'build' : page;
    this.fromTitle = !!o.fromTitle; this.quickClose = !!o.quickClose; this.heroTab = o.tab ?? 0;
    this.stage.overviewSlot = 0;
    this.on = true; PAUSE.menu = true; if (!this.fromTitle) PAUSE.on = true;
    this.openT = 0; this.wait = null; padNav.sync(); cue('scroll', 0.6);
    this.go(p, true);
  }

  close() {
    if (!this.on) return;
    this.host.stopPreview?.();
    this.on = false; this.wait = null; PAUSE.menu = false; PAUSE.on = false; cue('deselect', 0.4);
    this.list.close(); this.stage.hide();
    this.clearOverviewSlots3D();
    this.clearRelicEmblem3D();
    this.tabPlates.hidePrefix('pause.');
    this.tabRects = []; this.topBackRect = null; this.footerRects = [];
    this.host.closed();
  }

  private build(): Row[] {
    const h = this.host;
    if (this.page === 'main') return [
      { id: 'resume', label: () => '继续' },
      ...(h.buildTabs || h.build || h.owned || h.skills ? [{ id: 'build', label: () => UI_WORDS.build }] : []),
      { id: 'keys', label: () => '键位' }, { id: 'set', label: () => '设置' },
      ...(h.canGiveUp() ? [{ id: 'quit', label: () => '回据点' }] : []),
      ...(h.toTitle ? [{ id: 'title', label: () => h.onRun?.() ? '存盘回主画面' : '回主画面' }] : []),
    ];
    if (this.page === 'build') return [];
    if (this.page === 'keys') return [...ACTIONS.map(a => ({ id: 'act', act: a, label: () => ACTION_WORD[a] })), { id: 'reset', label: () => '恢复默认' }];
    if (this.page === 'set') return h.settings.filter(s => !s.show || s.show()).map((s, i) => ({ id: s.id ?? `s${i}`, label: s.label, run: s.run }));
    if (this.page === 'askTitle') return [{ id: 'yesTitle', label: () => '存盘返回' }, { id: 'no', label: () => '再想想' }];
    return [{ id: 'yes', label: () => '回据点' }, { id: 'no', label: () => '再想想' }];
  }

  private openHeroTab(tab: 0 | 1 | 2, focusId?: string, silent = false) {
    this.heroTab = tab;
    if (tab === 0 && this.host.heroStats) {
      this.list.close();
      this.stage.overviewHot = -1;
    } else {
      this.setOverviewSlotsVisible(false);
      const tabs = this.host.buildTabs?.();
      const secs = tabs
        ? (tab === 1 ? tabs.weapon : tabs.boons)
        : (this.host.build?.() ?? this.host.skills?.() ?? this.host.owned?.() ?? []);
      this.list.open(secs);
      if (focusId) this.list.selectById(focusId);
    }
    if (!silent) cue('tick', 0.35);
  }

  setHeroTab(tab: 0 | 1 | 2) {
    if (this.on && this.page === 'build') this.openHeroTab(tab);
  }

  private go(page: Page, first = false) {
    const p: Page = page === 'owned' || page === 'skills' ? 'build' : page;
    this.page = p; this.rows = this.build(); this.wait = null;
    for (const s of this.slabs) s.dispose();
    this.slabs = this.rows.map(r => new Slab(this.host.L, r));
    this.sel = p === 'ask' || p === 'askTitle' ? 1 : 0;
    this.slabs.forEach((s, i) => { s.inK = 0; s.delay = i * 0.05; });
    this.pageT = 0; if (!first) cue('tick', 0.35);
    if (p === 'build') {
      this.openHeroTab(this.heroTab, undefined, true);
    } else {
      this.list.close();
      this.stage.hide();
      this.clearOverviewSlots3D();
      this.clearRelicEmblem3D();
      this.tabPlates.hidePrefix('pause.');
      this.tabRects = []; this.topBackRect = null; this.footerRects = [];
    }
  }

  private get inBuild() { return this.page === 'build'; }
  private pageT = 0;

  private activateOverviewSlot(slot: 0 | 1 | 2) {
    if (slot === 0) {
      this.openHeroTab(1, 'lianhuan');
      cue('select', 0.45);
    } else if (slot === 1) {
      const hs = this.host.heroStats?.();
      this.openHeroTab(2, hs?.keepsakeId ? 'ks_' + hs.keepsakeId : undefined);
      cue('select', 0.45);
    } else {
      this.openHeroTab(2);
      cue('select', 0.45);
    }
  }

  private listOk() {
    if (this.heroTab === 0 && this.host.heroStats) {
      this.activateOverviewSlot(this.stage.overviewSlot);
      return;
    }
    const e = this.list.entry;
    if (!e) return;
    if (e.kind === 'manual' && this.host.preview?.(e.id)) { cue('select', 0.5); return; }
  }

  private get previewing() { return !!this.host.previewing?.(); }
  private back() {
    if (this.previewing) { this.host.stopPreview?.(); cue('deselect', 0.4); return; }
    if (this.wait) { this.wait = null; cue('deselect', 0.4); return; }
    if (this.page === 'main' || (this.page === 'set' && this.fromTitle) || (this.page === 'build' && this.quickClose)) { this.close(); return; }
    const was = this.page; cue('deselect', 0.4); this.go('main');
    this.sel = Math.max(0, this.rows.findIndex(r => r.id === (was === 'ask' ? 'quit' : was === 'askTitle' ? 'title' : was)));
  }

  private ok() {
    const r = this.rows[this.sel], s = this.slabs[this.sel]; if (!r || !s) return;
    s.flash = 1;
    switch (r.id) {
      case 'resume': this.close(); return;
      case 'keys': cue('select', 0.5); this.go('keys'); return;
      case 'set': cue('select', 0.5); this.go('set'); return;
      case 'build': case 'owned': case 'skills': cue('select', 0.5); this.heroTab = 0; this.go('build'); return;
      case 'quit': cue('select', 0.5); this.go('ask'); return;
      case 'title': cue('select', 0.5); if (this.host.onRun?.()) this.go('askTitle'); else this.leaveToTitle(); return;
      case 'yesTitle': this.leaveToTitle(); return;
      case 'back': this.back(); return;
      case 'no': this.back(); return;
      case 'yes': this.on = false; this.wait = null; PAUSE.menu = false; PAUSE.on = false; this.list.close(); this.stage.hide(); this.clearOverviewSlots3D(); this.clearRelicEmblem3D(); this.tabPlates.hidePrefix('pause.'); this.tabRects = []; this.host.closed(); this.host.giveUp(); return;
      case 'reset': resetBinds(); cue('select', 0.6); for (const x of this.slabs) x.flash = 0.6; return;
      case 'act': { const p = activePad(); this.wait = { i: this.sel, t: 5, prev: p ? p.buttons.map(b => !!b.pressed) : [] }; cue('select', 0.4); return; }
      default: if (r.run) { r.run(); if (r.id !== 'language') cue('click', 0.5); }
    }
  }

  private leaveToTitle() {
    this.on = false; this.wait = null; PAUSE.menu = false; PAUSE.on = false;
    this.list.close(); this.stage.hide(); this.clearOverviewSlots3D(); this.clearRelicEmblem3D();
    this.tabPlates.hidePrefix('pause.'); this.tabRects = [];
    this.host.closed(); this.host.toTitle?.();
  }

  private moveSel(d: number) {
    if (this.inBuild) {
      if (this.heroTab === 0 && this.host.heroStats) {
        this.stage.overviewSlot = ((this.stage.overviewSlot + d + 3) % 3) as 0 | 1 | 2;
        cue('tick', 0.3);
        return;
      }
      if (this.list.on) { this.list.move(d); cue('tick', 0.3); return; }
    }
    const n = this.rows.length; if (!n) return; this.sel = (this.sel + d + n) % n; cue('tick', 0.3);
  }

  private stepHeroTab(d: number) {
    if (!this.inBuild || !this.host.buildTabs) return;
    const next = ((this.heroTab + d + 3) % 3) as 0 | 1 | 2;
    this.openHeroTab(next);
  }

  private key(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || /^f\d+$/.test(k)) return;
    const heroTabKey = this.inBuild && !!this.host.buildTabs && ['q', 'e', 'arrowleft', 'arrowright', 'a', 'd'].includes(k);
    const nav = ['arrowup', 'w', 'arrowdown', 's', 'enter', ' ', 'j', 'escape', 'backspace'].includes(k) || (this.inBuild && (k === 'pageup' || k === 'pagedown' || k === 'tab')) || heroTabKey;
    if (!this.wait && !nav) return;
    e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
    if (e.repeat && !this.inBuild) return;
    PAD.device = 'key';
    if (this.wait) {
      if (k === 'escape') { this.wait = null; cue('deselect', 0.4); return; }
      this.bind('key', k); return;
    }
    if (k === 'arrowup' || k === 'w') this.moveSel(-1);
    else if (k === 'arrowdown' || k === 's') this.moveSel(1);
    else if (k === 'pageup' && this.list.on) this.list.scrollBy(-this.host.L.h * 0.5);
    else if (k === 'pagedown' && this.list.on) this.list.scrollBy(this.host.L.h * 0.5);
    else if (e.repeat) return;
    else if (heroTabKey) this.stepHeroTab(k === 'q' || k === 'arrowleft' || k === 'a' ? -1 : 1);
    else if (k === 'enter' || k === ' ' || k === 'j') { if (this.inBuild) this.listOk(); else this.ok(); }
    else this.back();
  }

  private bind(kind: 'key' | 'pad', code: string | number) {
    const w = this.wait, r = w ? this.rows[w.i] : null; if (!w || !r?.act) return;
    const res = rebind(kind, r.act, code), s = this.slabs[w.i];
    if (res === 'reserved') { cue('deny', 0.5); if (s) s.shake = 1; return; }
    this.wait = null; cue(res === 'ok' ? 'select' : 'click', 0.5); if (s) s.flash = 1;
    padNav.sync();
  }

  private drag: { y: number; moved: number } | null = null;
  private downBack = false;
  private downDemo = false;
  private downSlot: 0 | 1 | 2 | -1 = -1;
  private downAt = -1;

  pointer(type: string, x: number, y: number, touch = false): boolean {
    if (!this.on) return false;
    if (this.wait) return true;
    if (this.inBuild) {
      if (this.previewing) { if (type === 'up') { this.host.stopPreview?.(); cue('deselect', 0.4); } return true; }
      // 1. Top Console Bar Back & Tabs
      if (this.topBackRect) {
        const rb = this.topBackRect;
        const onTopBack = x >= rb.x && x <= rb.x + rb.w && y >= rb.y && y <= rb.y + rb.h;
        if (type === 'move') this.backHot = onTopBack ? 1 : 0;
        if (type === 'down' && onTopBack) { this.downBack = true; return true; }
        if (type === 'up' && this.downBack) { this.downBack = false; if (onTopBack) { if (touch) PAD.device = 'touch'; this.back(); } return true; }
      }
      if (type === 'down' || type === 'up') {
        const hitTab = this.tabRects.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        if (hitTab >= 0) {
          if (type === 'up') {
            if (touch) PAD.device = 'touch';
            if (hitTab !== this.heroTab) this.openHeroTab(hitTab as 0 | 1 | 2);
          }
          return true;
        }
        const hitFoot = this.footerRects.find(fr => x >= fr.x && x <= fr.x + fr.w && y >= fr.y && y <= fr.y + fr.h);
        if (hitFoot) {
          if (type === 'up') {
            if (touch) PAD.device = 'touch';
            if (/Esc|\bB\b|返回/i.test(hitFoot.raw)) this.back();
            else if (/Q\s*\/\s*E|切换页签/i.test(hitFoot.raw)) this.stepHeroTab(1);
            else if (/Enter|\bA\b|查看详情/i.test(hitFoot.raw)) this.listOk();
          }
          return true;
        }
      }
      // 2. Tab 0 (刀客·总览): 3 equipment slots + rotatable 3D Liu Bai
      if (this.heroTab === 0 && this.host.heroStats) {
        const hitSlot = this.stage.hitOverviewSlot(x, y);
        if (type === 'move') {
          this.stage.overviewHot = hitSlot;
          if (hitSlot !== -1 && hitSlot !== this.stage.overviewSlot) {
            this.stage.overviewSlot = hitSlot;
            cue('tick', 0.2);
          }
        }
        if (type === 'down' && hitSlot !== -1) {
          this.stage.overviewSlot = hitSlot;
          this.downSlot = hitSlot;
          return true;
        }
        if (type === 'up' && this.downSlot !== -1) {
          const picked = this.downSlot as 0 | 1 | 2;
          this.downSlot = -1;
          if (picked === hitSlot) {
            if (touch) PAD.device = 'touch';
            this.activateOverviewSlot(picked);
          }
          return true;
        }
        if (type === 'down' && this.stage.hitViewport(x, y)) { this.heroDrag = { x, moved: 0 }; return true; }
        if (type === 'move' && this.heroDrag) {
          const dx = x - this.heroDrag.x;
          this.heroDrag.x = x; this.heroDrag.moved += Math.abs(dx);
          this.stage.dragYaw(dx);
          return true;
        }
        if (type === 'up' && this.heroDrag) { this.heroDrag = null; return true; }
        return true;
      }
      // 3. Tab 1/2 (刀法 / 秘传): MoveStage [实景演武] button + SkillList rows
      const onDemo = this.stage.hitDemoBtn(x, y);
      if (type === 'move') this.stage.demoBtnHot = onDemo;
      if (type === 'down' && onDemo) { this.downDemo = true; return true; }
      if (type === 'up' && this.downDemo) { this.downDemo = false; if (onDemo) { if (touch) PAD.device = 'touch'; this.listOk(); } return true; }
      if (type === 'down') { this.drag = { y, moved: 0 }; }
      else if (type === 'move' && this.drag) { const d = this.drag.y - y; this.drag.moved += Math.abs(d); this.drag.y = y; this.list.scrollBy(d); }
      else if (type === 'up' && this.drag) {
        const tap = this.drag.moved < 8; this.drag = null;
        const li = this.list.hit(x, y);
        if (tap && li >= 0) {
          this.list.sel = li;
          cue('tick', 0.25);
        }
      }
      else if (type === 'move') { const li = this.list.hit(x, y); if (li >= 0 && li !== this.list.sel) { this.list.sel = li; cue('tick', 0.25); } }
      return true;
    }

    const onBack = this.backK > 0.5 && (Math.hypot(x - this.backAt.x, y - this.backAt.y) < this.backAt.r * 1.25
      || (x >= this.backAt.x - this.backAt.r && x <= this.backAt.x + this.backAt.r * 2.8 && Math.abs(y - this.backAt.y) < this.backAt.r * 1.1));
    if (type === 'move') this.backHot = onBack ? 1 : 0;
    if (type === 'down' && onBack) { this.downBack = true; return true; }
    if (type === 'up' && this.downBack) { this.downBack = false; if (onBack) { if (touch) PAD.device = 'touch'; this.back(); } return true; }
    const i = this.slabs.findIndex(s => s.hit(x, y));
    if (type === 'move' && i >= 0 && i !== this.sel) { this.sel = i; cue('tick', 0.25); }
    if (type === 'down') this.downAt = i;
    if (type === 'up') { const was = this.downAt; this.downAt = -1; if (i >= 0 && i === was) { this.sel = i; if (touch) PAD.device = 'touch'; this.ok(); } }
    return true;
  }

  renderMiniWorld(renderer: THREE.WebGLRenderer) {
    if (this.on && this.inBuild && !this.previewing) this.stage.renderMiniWorld(renderer);
  }

  private syncOverviewSlotModels(hs: HeroShowcaseData, mc: { def: ModelDef; weaponId: WeaponId; weaponLv: number } | undefined) {
    const L = this.host.L;
    const wid = mc?.weaponId ?? 'hanshan';
    const specs: Array<{ key: string; make: () => Model3D }> = [
      { key: `wep:${wid}`, make: () => weaponUiModel(wid, false) },
      {
        key: `ks:${hs.keepsakeId ?? 'none'}`,
        make: () => (hs.keepsakeId ? itemModel('ks_' + hs.keepsakeId) : itemModel('jadeSeal'))
          ?? glyphIcon3D(`ov_ks_${hs.keepsakeId ?? 'none'}`, hs.keepsakeGlyph ?? DEFAULT_KS_GLYPH, 0x5c6270),
      },
      {
        key: `arc:${hs.arcanaModelKey ?? 'medBowl'}`,
        make: () => itemModel(hs.arcanaModelKey ?? 'medBowl') ?? itemModel('medBowl')!,
      },
    ];
    for (let i = 0; i < 3; i++) {
      const sp = specs[i];
      let cur = this.overviewSlots3D[i];
      if (!cur || cur.key !== sp.key) {
        if (cur) {
          cur.model.dispose();
          cur.back.geometry.dispose();
          (cur.back.material as THREE.Material).dispose();
          cur.root.parent?.remove(cur.root);
        }
        const root = new THREE.Group();
        root.userData.noTilt = true;
        const back = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ color: 0x2c2012, transparent: true, opacity: 0, depthWrite: false }),
        );
        back.renderOrder = 58;
        root.add(back);
        const model = sp.make();
        model.traverse(o => { o.renderOrder = 63; });
        root.add(model);
        L.scene.add(root);
        cur = this.overviewSlots3D[i] = { key: sp.key, root, back, model };
      }
      const center = this.stage.slotCenters[i];
      const rect = this.stage.slotRects[i];
      if (center && rect) {
        const focused = this.stage.overviewSlot === i || this.stage.overviewHot === i;
        L.at(rect.x + rect.w / 2, rect.y + rect.h / 2, 0.1, cur.root.position);
        const u = L.px(1, 0.1);
        cur.back.scale.set(rect.w * u, rect.h * u, 1);
        const bm = cur.back.material as THREE.MeshBasicMaterial;
        bm.color.setHex(focused ? 0x2d1f11 : 0x0b0c12);
        bm.opacity = focused ? 0.82 : 0.62;

        const dx = (center.x - (rect.x + rect.w / 2)) * u;
        const dy = ((rect.y + rect.h / 2) - center.y) * u;
        cur.model.position.set(dx, dy, 0.24);
        cur.model.scale.setScalar(center.size * (i === 0 ? 1.02 : 0.88) * u);
        if (i === 0) {
          cur.model.rotation.set(0, 0, 0.18);
          cur.model.idle(this.t, 0.012, 0.16);
        } else {
          cur.model.rotation.set(0.24, -0.24, 0);
          cur.model.idle(this.t, 0.012, 0.18);
        }
        cur.model.setGlow(focused ? 1.18 : 0.92);
        cur.model.setDim(i === 1 && !hs.keepsakeId ? 0.58 : focused ? 0 : 0.10);
        cur.root.visible = !this.previewing;
      } else {
        cur.root.visible = false;
      }
    }
  }

  private update(rdt: number) {
    const L = this.host.L;
    this.fade += ((this.on ? 1 : 0) - this.fade) * Math.min(1, rdt * 10);
    if (!this.on) {
      for (const s of this.slabs) { s.inK = Math.max(0, s.inK - rdt * 5); s.update(rdt, this.t, false, s.inK > 0.01); }
      if (this.fade < 0.02 && this.slabs.length) { for (const s of this.slabs) s.dispose(); this.slabs = []; }
      this.head.place(0, 0, 0); this.foot.place(0, 0, 0); this.marker.visible = false;
      this.stage.hide(); this.setOverviewSlotsVisible(false); this.setRelicEmblemVisible(false);
      this.tabPlates.hidePrefix('pause.'); this.tabRects = []; this.topBackRect = null; this.footerRects = [];
      this.backK = Math.max(0, this.backK - rdt * 6); this.backBtn.visible = this.backK > 0.02; if (this.backBtn.visible) this.backBtn.setOpacity(this.backK);
      L.text.hide('pause.back'); return;
    }
    this.t += rdt; this.openT += rdt; this.pageT += rdt;
    if (this.wait) {
      const w = this.wait; w.t -= rdt;
      const p = activePad(), now = p ? p.buttons.map(b => !!b.pressed) : [];
      const hit = now.findIndex((v, i) => v && !w.prev[i]); w.prev = now;
      if (hit === 9) { this.wait = null; cue('deselect', 0.4); padNav.sync(); }
      else if (hit >= 0) { PAD.device = 'pad'; this.bind('pad', hit); }
      else if (w.t <= 0) { this.wait = null; cue('deselect', 0.3); }
      if (!this.wait) padNav.sync();
    } else {
      const n: Nav = padNav.poll(rdt);
      if (this.openT > 0.12) {
        if (n.up) this.moveSel(-1); else if (n.down) this.moveSel(1);
        else if (this.inBuild && this.host.buildTabs && (n.left || n.right || n.lb || n.rb)) this.stepHeroTab(n.left || n.lb ? -1 : 1);
        else if (n.right && this.page === 'set') this.ok();
        if (n.ok) { if (this.inBuild) this.listOk(); else this.ok(); }
        else if (n.back || (this.inBuild && n.select)) this.back();
        else if (n.start) { this.host.stopPreview?.(); this.close(); }
      }
    }
    if (!this.on) return;
    this.layout();

    if (this.inBuild) {
      const want = !this.previewing ? 1 : 0;
      this.listRel += (want - this.listRel) * Math.min(1, rdt * 12);
      const W = L.w, H = L.h;
      const mc = this.host.miniContext?.();
      if (mc) this.stage.setContext(mc.def, mc.weaponId, mc.weaponLv);
      const isOverview = this.heroTab === 0 && !!this.host.heroStats;
      if (this.previewing) {
        this.stage.hide(true);
        this.setOverviewSlotsVisible(false);
        this.setRelicEmblemVisible(false);
      } else if (isOverview) {
        this.setRelicEmblemVisible(false);
        const hs = this.host.heroStats!();
        this.stage.layout(W / 2, H / 2, W, H);
        this.stage.setHeroShowcase(hs);
        this.stage.update(rdt, this.listRel);
        this.syncOverviewSlotModels(hs, mc);
      } else {
        this.setOverviewSlotsVisible(false);
        const safe = uiSafeInsets(W, H);
        const hasSafe = safe.compact || safe.left > 0 || safe.right > 0 || safe.topRight > 0;
        let selEntry: SkillEntry | null = null;
        if (!hasSafe) {
          // Exact v3_04 coordinates: Left 1-line index at x=38..406 (cx=222, w=368), y=80..640; Right Dojo/Inspector at x=448..1242 (cx=845, w=794), y=78..636 (cy=357, h=558)
          this.list.layout(W * 0.1734, H * 0.1111, H * 0.8889, W * 0.2875, true);
          this.list.update(rdt, this.listRel);
          selEntry = this.list.entry;
          this.stage.mode = 'inspector';
          this.stage.relicMode = this.heroTab === 2;
          this.stage.emptyNote = this.heroTab === 2 ? '闯关斩敌可获秘传石牌 · 于孙婆婆处可参悟心法' : null;
          this.stage.setEntry(selEntry, !!selEntry && selEntry.kind === 'manual' && !!this.host.preview);
          this.stage.layout(W * 0.6602, H * 0.4958, W * 0.6203, H * 0.7750);
          this.stage.update(rdt, this.listRel);
        } else {
          const topBarH = Math.max(Math.round(H * 0.075), safe.capsuleBottom + 6, safe.top + 32);
          const footTxt = uiConsoleFooter(this.heroTab === 2 ? 'heroBoons' : 'heroMoves');
          const botM = footTxt ? Math.round(H * 0.076) + 6 : Math.max(10, safe.bottom + 8);
          const yTop = topBarH + 8;
          const yBot = H - botM;
          const xMin = Math.max(16, safe.left + 12);
          const xMax = W - Math.max(16, safe.right + 12);
          const bandW = Math.max(300, xMax - xMin);
          const listW = bandW * 0.308;
          const stageW = bandW * 0.658;
          this.list.layout(xMin + listW * 0.5, yTop, yBot, listW, true);
          this.list.update(rdt, this.listRel);
          selEntry = this.list.entry;
          this.stage.mode = 'inspector';
          this.stage.relicMode = this.heroTab === 2;
          this.stage.emptyNote = this.heroTab === 2 ? '闯关斩敌可获秘传石牌 · 于孙婆婆处可参悟心法' : null;
          this.stage.setEntry(selEntry, !!selEntry && selEntry.kind === 'manual' && !!this.host.preview);
          this.stage.layout(xMax - stageW * 0.5, (yTop + yBot) * 0.5, stageW, Math.max(160, yBot - yTop));
          this.stage.update(rdt, this.listRel);
        }
        if (this.heroTab === 2) this.syncRelicEmblem3D(selEntry);
        else this.setRelicEmblemVisible(false);
      }
    } else {
      this.stage.hide();
      this.setOverviewSlotsVisible(false);
      this.setRelicEmblemVisible(false);
    }

    this.slabs.forEach((s, i) => {
      s.inK = Math.min(1, Math.max(s.inK, (this.pageT - s.delay) / 0.28));
      this.paintRow(i);
      s.update(rdt, this.t, i === this.sel, true);
    });

    const wantBackShield = this.page !== 'main' && this.page !== 'build' ? 1 : 0;
    this.backK += (wantBackShield - this.backK) * Math.min(1, rdt * 10);
    this.backBtn.visible = this.backK > 0.02;
    if (this.backBtn.visible) {
      const p = this.backAt, press = this.downBack ? 0.88 : 1, hot = this.backHot;
      const bz = 0.6 + hot * 0.2;
      L.at(p.x, p.y, bz, this.backBtn.position); this.backBtn.scale.setScalar(L.px(p.r * 2, bz) * press * (1 + 0.07 * hot) * (0.6 + 0.4 * this.backK));
      this.backBtn.rotation.set(0, 0.12 + Math.sin(this.t * 0.7) * 0.03, Math.sin(this.t * 1.3) * 0.02);
      this.backBtn.setOpacity(this.backK); this.backBtn.setRim(hot ? 0xffe498 : 0x9aa4b4, hot ? 0.65 : 0.25);
      const dprB = L.dpr || 1, kkB = uiScale(L.w, L.h, 0.8, 2.8);
      const pkB = Math.max(1, Math.round(18 * kkB * dprB / PIX_H));
      const backLbl = PAD.device === 'key' ? '返回 Esc' : PAD.device === 'pad' ? msg`返回 ${padName(1)}` : '返回';
      L.text.set('pause.back', { text: backLbl, x: p.x + p.r + 8 * kkB, y: p.y, pix: pkB, color: hot ? '#fff8d4' : '#f2e8d2', outline: '#140c0a', align: 'left', visible: this.backK > 0.35 });
    } else {
      L.text.hide('pause.back');
    }

    const s = this.slabs[this.sel];
    this.markerK += ((s && s.inK > 0.9 ? 1 : 0) - this.markerK) * Math.min(1, rdt * 10);
    this.marker.visible = this.markerK > 0.02;
    if (s) {
      L.at(s.x + s.selK * s.w * 0.04 - (s.w / 2 + s.h * 1.05 + Math.sin(this.t * 3.2) * 3), s.y, 6, this.marker.position);
      this.marker.scale.setScalar(L.px(s.h * 0.95) * this.markerK); this.marker.rotation.set(0, 0, Math.sin(this.t * 1.7) * 0.06);
    }
  }

  private lay = { cx: 0, w: 0, h: 0, top: 0, S: 1, hS: 1, gap: 0 };
  private layout() {
    const L = this.host.L, W = L.w, H = L.h, n = this.rows.length, k = L.dpr || 1;
    const kk = uiFitScale(W, H, 0.56, 2.8);
    const safe = uiSafeInsets(W, H);

    // Console Top Bar + Footer on 刀客 (`page === 'build'`)
    if (this.page === 'build') {
      this.head.place(0, 0, 0);
      this.foot.place(0, 0, 0);
      if (!this.previewing) {
        const bc = this.host.boonCount?.();
        const boonTabLbl = bc && bc.count > 0 ? msg`秘传 ${bc.count}/${bc.cap}` : '秘传';
        const tabs = [
          { id: 'overview', label: '总览' },
          { id: 'weapon', label: '刀法' },
          { id: 'boons', label: boonTabLbl },
        ];
        const topRes = this.tabPlates.setConsoleTopBar('pause.topBar', {
          title: UI_WORDS.build,
          backHot: !!this.backHot,
          tabs,
          activeTab: this.heroTab,
          wallet: this.host.wallet?.(),
          visible: true,
        });
        this.topBackRect = topRes.backRect;
        this.tabRects = topRes.tabRects;
        const footTxt = uiConsoleFooter(this.heroTab === 0 ? 'heroOverview' : this.heroTab === 2 ? 'heroBoons' : 'heroMoves');
        if (footTxt) {
          const footY = H - Math.max(safe.compact ? 17 : 28 * kk, safe.bottom * 0.5 + 15);
          this.footerRects = this.tabPlates.setFooter('pause.footer', footTxt, safe.left + (W - safe.left - safe.right) * 0.5, footY, true);
        } else {
          this.footerRects = [];
          this.tabPlates.hide('pause.footer');
        }
      } else {
        this.tabPlates.hidePrefix('pause.');
        this.tabRects = []; this.topBackRect = null; this.footerRects = [];
      }
      return;
    }

    this.tabPlates.hidePrefix('pause.');
    this.tabRects = []; this.topBackRect = null; this.footerRects = [];

    const wide = this.page === 'keys' || this.page === 'set';
    const w = wide ? Math.max(240 * kk, Math.min(480 * kk, W * 0.36)) : Math.max(156 * kk, Math.min(290 * kk, W * 0.22));
    const headH = Math.max(24 * kk, Math.min(56 * kk, H * 0.075)), footH = Math.max(16 * kk, Math.min(30 * kk, H * 0.04));
    const avail = (H - safe.top - safe.bottom) * 0.86 - headH * 1.4 - footH * 1.6;
    const h = Math.max((language === 'en' || this.page === 'set' ? 20 : 24) * kk, Math.min((wide ? 50 : 56) * kk, avail / (Math.max(1, n) * 1.32 - 0.32))), gap = h * 0.32;
    const total = n * h + Math.max(0, n - 1) * gap;
    const top = Math.max(safe.top + headH * 1.45 + H * 0.04, (H - total) / 2 + headH * 0.4);
    const cx = Math.max(safe.left + w / 2 + h * 1.6 + 20 * kk, W * 0.27);
    const S = Math.max(1, Math.round(h * 0.45 * k / PIX_H)), hS = Math.max(1, Math.round(headH * 0.82 * k / PIX_H));
    Object.assign(this.lay, { cx, w, h, top, S, hS, gap });
    this.slabs.forEach((s, i) => { s.size(w, h); s.x = cx; s.y = top + h / 2 + i * (h + gap); });

    const name = { main: '暂歇', keys: '键位', set: '设置', ask: '回据点？', askTitle: '存盘回主画面？', build: UI_WORDS.build, owned: UI_WORDS.build, skills: UI_WORDS.build }[this.page];
    const note = this.page === 'ask' ? '视同战死：途中所获尽失，残铁与药引照带回' : this.page === 'askTitle' ? '保留本局关卡与强化进度，下次点「继续游戏」接着打' : this.page === 'keys' ? this.keysNote() : '';
    const nS = Math.max(1, Math.round(hS * 0.45)), hw = Math.max(textW(name, hS), textW(note, nS) + 8 * kk) / k + 8 * kk, hh = (PIX_H * hS + (note ? PIX_H * nS + 6 * k * kk : 0)) / k + 6 * kk;
    this.head.set(language + name + note + kk.toFixed(2), hw, hh, g => { text(g, name, 4 * k * kk, 3 * k * kk, hS, TXT.sel); if (note) text(g, note, 4 * k * kk, 3 * k * kk + PIX_H * hS + 6 * k * kk, nS, TXT.dim); });
    const ent = Math.min(1, this.pageT / 0.25), br = Math.max(22 * kk, Math.min(32 * kk, headH * 0.60)), withBack = this.page !== 'main';
    const leftEdge = cx - w / 2;
    const headY = top - hh / 2 - h * 0.45;
    const nx = leftEdge + (withBack ? br * 2 + 108 * kk : 0);
    this.head.place(nx + hw / 2, headY, ent * ent);
    this.backAt = { x: leftEdge + br, y: headY, r: br };

    const fS = Math.max(1, Math.round(footH * 0.52 * k / PIX_H)), parts = this.prompts();
    if (parts.length) {
      const gs = fS * 2, ks = fS, gw = (i: number) => glyphArt(i).w * gs;
      const width = parts.reduce((a, p) => a + (p.pad != null ? gw(p.pad) + 5 * k * kk : keyCapWidth(p.key ?? '') * ks + 6 * k * kk) + textW(p.word, fS) + 14 * k * kk, 0) / k;
      const fh = Math.max(PIX_H * fS, GLYPH_H * gs, KEYCAP_H * ks) / k + 4 * kk, keyStr = parts.map(p => `${p.pad ?? p.key}${p.word}`).join() + PAD.device + PAD.family + language + kk.toFixed(2);
      this.foot.set(keyStr, width, fh, g => {
        let x = 0; const mid = fh * k / 2;
        for (const p of parts) {
          if (p.pad != null) { paintGlyph(g, p.pad, x, Math.round(mid - GLYPH_H * gs / 2), gs); x += gw(p.pad) + 5 * k * kk; }
          else { const kw = paintKeyCap(g, p.key!, Math.round(x), Math.round(mid - KEYCAP_H * ks / 2), ks); x += kw.w + 6 * k * kk; }
          x += text(g, p.word, x, Math.round(mid - PIX_H * fS / 2), fS, TXT.on) + 14 * k * kk;
        }
      });
      const last = this.slabs[this.slabs.length - 1], fy = last ? last.y + h / 2 + footH * 1.1 : H * 0.9;
      this.foot.place(cx - w / 2 + width / 2, Math.min(H - fh, fy), ent);
    } else this.foot.place(0, 0, 0);
  }

  private keysNote() { return PAD.device === 'pad' ? msg`选中后按下新键 · ${pauseName()} 取消` : PAD.device === 'key' ? '选中后按下新键 · Esc 取消' : ''; }
  private prompts(): Array<{ pad?: number; key?: string; word: string }> {
    const okWord = this.wait ? '' : this.page === 'keys' && this.rows[this.sel]?.id === 'act' ? '改键' : this.page === 'set' && this.rows[this.sel]?.run ? '切换' : '确认';
    if (this.wait || this.inBuild) return [];
    if (PAD.device === 'pad') return [{ pad: 0, word: okWord }, { pad: 1, word: '返回' }];
    if (PAD.device === 'key') return [{ key: '回车', word: okWord }, { key: 'Esc', word: '返回' }];
    return [];
  }

  private paintRow(i: number) {
    const s = this.slabs[i], r = this.rows[i], sel = i === this.sel, S = this.lay.S, col = sel ? TXT.sel : TXT.on;
    if (r.act) {
      const waiting = this.wait?.i === i, a = r.act, kk = BIND.key[a][0], pb = BIND.pad[a][0], blink = waiting ? Math.floor(this.t * 3) % 2 : 0;
      s.paint(`${language}|${a}|${kk}|${pb}|${PAD.family}|${sel}|${waiting}|${blink}`, (g, cw, ch) => {
        const ty = Math.round((ch - PIX_H * S) / 2), pad = ch * 0.3;
        text(g, ACTION_WORD[a], pad, ty, S, col);
        if (waiting) { text(g, '请按键…', cw * 0.72, ty, S, blink ? TXT.wait : TXT.sel, 'c'); return; }
        text(g, keyName(kk), cw * 0.56, ty, S, col, 'c');
        const gs = Math.max(1, Math.round(ch * 0.6 / GLYPH_H)), gw = glyphArt(pb).w * gs;
        paintGlyph(g, pb, Math.round(cw * 0.84 - gw / 2), Math.round((ch - GLYPH_H * gs) / 2), gs);
      });
      return;
    }
    const label = t(r.label());
    s.paint(`${label}|${sel}`, (g, cw, ch) => {
      let SS = S; while (SS > 1 && textW(label, SS) > cw * 0.92) SS--;
      text(g, label, cw / 2, Math.round((ch - PIX_H * SS) / 2), SS, col, 'c');
    });
  }
}
