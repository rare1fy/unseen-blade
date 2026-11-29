// act-199: 刀客（刀法 / 秘传）左侧极简主机单行索引列（严格对齐 v3_04-bladesman-moves.png）
//   · 彻底摒弃厚铁槽块与双行小字说明：每行仅 54px 高、0 间距，1px 暗铜底边细线，聚焦行左侧 4px 亮金竖条 + 暖墨金底晕；
//   · 左侧直接悬浮无底框 3D 兵刃/秘印图标，右侧仅显招式/秘传名 + 极简挂载微点（◆◆）/ 新派生·变招 / 方篆品阶印。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { bodyText, bodyW } from '../ui3d/bodyFont';
import { makeCanvas } from '../../platform/index';
import type { Model3D } from '../ui3d/models3d';
import type { MiniShield } from './btnBadge';
import { layoutPresses, paintSeps, pressShields, paintName, paintEffect, paintNum, type SkillEntry, type PressItem } from './skillFace';
import { language, t } from './i18n';
import { skillIcon3D } from './skillIcons';
import { glyphIcon3D, TIER_TXT } from './cardBoard';
import { itemModel, itemForCard } from './itemModels';
import { uiScale } from './uiScale';
export type { SkillEntry } from './skillFace';

export interface Section { title: string; list: SkillEntry[]; empty?: string }

const tex = (c: HTMLCanvasElement, linear = false) => {
  const tx = new THREE.CanvasTexture(c);
  tx.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tx.minFilter = THREE.LinearFilter;
  tx.generateMipmaps = false;
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
};

function drawFacetedDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, hi: string) {
  for (let dy = -r; dy <= r; dy++) {
    const sp = r - Math.abs(dy);
    g.fillStyle = '#07060a';
    g.fillRect(cx - sp - 1, cy + dy, (sp + 1) * 2 + 1, 1);
  }
  for (let dy = -r; dy <= r; dy++) {
    const sp = r - Math.abs(dy);
    g.fillStyle = dy < 0 ? hi : col;
    g.fillRect(cx - sp, cy + dy, sp * 2 + 1, 1);
  }
}

interface Item {
  e: SkillEntry | null;
  title: string;
  sectionIdx: number;
  root: THREE.Group;
  face: THREE.Mesh;
  picture: Model3D | null;
  presses: MiniShield[];
  items: PressItem[];
  x: number;
  y: number;
  w: number;
  h: number;
  inK: number;
  selK: number;
  faceKey: string;
  t: number;
  delay: number;
}

export class SkillList {
  on = false;
  private items: Item[] = [];
  sel = 0;
  private seen = -1;
  private scroll = 0;
  private scrollT = 0;
  private t = 0;
  private openT = 0;
  private compactMode = true;
  private lay = { x: 0, top: 0, bottom: 0, w: 0, h: 0, gap: 0, headH: 0 };

  constructor(private L: UiLayer) {}

  open(sections: Section[]) {
    this.close();
    this.on = true;
    this.t = 0;
    this.openT = 0;
    this.scroll = this.scrollT = 0;
    this.seen = -1;
    let n = 0;
    sections.forEach((s, sIdx) => {
      this.items.push(this.make(null, s.title, n++, sIdx));
      if (!s.list.length && s.empty) this.items.push(this.make(null, '\u0000' + s.empty, n++, sIdx));
      for (const e of s.list) this.items.push(this.make(e, '', n++, sIdx));
    });
    this.sel = Math.max(0, this.items.findIndex(i => !!i.e));
  }

  private make(e: SkillEntry | null, title: string, i: number, sectionIdx: number): Item {
    const root = new THREE.Group();
    root.userData.noTilt = true;
    root.renderOrder = 60;
    this.L.scene.add(root);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
    );
    face.renderOrder = 61;
    root.add(face);
    return {
      e, title, sectionIdx, root, face, picture: null, presses: [], items: [],
      x: 0, y: 0, w: 0, h: 0, inK: 0, selK: 0, faceKey: '', t: 0, delay: Math.min(0.04, i * 0.006),
    };
  }

  close() {
    for (const it of this.items) {
      it.root.parent?.remove(it.root);
      it.face.geometry.dispose();
      const fm = it.face.material as THREE.MeshBasicMaterial;
      fm.map?.dispose();
      fm.dispose();
      it.picture?.dispose();
      for (const p of it.presses) p.dispose();
    }
    this.items = [];
    this.on = false;
  }

  private picks() { return this.items.map((it, i) => (it.e ? i : -1)).filter(i => i >= 0); }
  get entry(): SkillEntry | null { return this.items[this.sel]?.e ?? null; }

  selectById(id: string): boolean {
    const idx = this.items.findIndex(it => it.e?.id === id);
    if (idx < 0) return false;
    this.sel = idx;
    this.seen = -1;
    return true;
  }

  move(d: number) {
    const p = this.picks();
    if (!p.length) return;
    const k = p.indexOf(this.sel);
    this.sel = p[(Math.max(0, k) + d + p.length) % p.length];
  }

  scrollBy(px: number) { this.scrollT = Math.max(0, Math.min(this.maxScroll(), this.scrollT + px)); }
  private maxScroll() {
    const last = this.items[this.items.length - 1];
    return last ? Math.max(0, last.y + last.h / 2 + this.scroll - this.lay.bottom) : 0;
  }

  hit(x: number, y: number) {
    return this.items.findIndex(it => !!it.e && it.inK > 0.6 && Math.abs(x - it.x) < it.w / 2 && Math.abs(y - it.y) < it.h / 2);
  }

  layout(x: number, top: number, bottom: number, w: number, compact = true) {
    this.compactMode = compact;
    const kk = uiScale(this.L.w, this.L.h, 0.75, 2.8);
    const h = compact ? Math.round(56 * kk) : Math.max(52 * kk, Math.min(92 * kk, w * 0.16, (bottom - top) / 3.4));
    const headH = compact ? Math.round(38 * kk) : Math.max(22 * kk, h * 0.40);
    const gap = compact ? 0 : Math.max(5 * kk, h * 0.11);
    Object.assign(this.lay, { x, top, bottom, w, h, gap, headH });
    let y = top - this.scroll;
    for (const it of this.items) {
      if (!it.e && !it.title.startsWith('\u0000') && it.sectionIdx > 0 && compact) {
        y += Math.round(24 * kk);
      }
      const isEmptyRow = !it.e && it.title.startsWith('\u0000');
      const ih = it.e ? h : isEmptyRow ? Math.round(46 * kk) : headH;
      it.w = w;
      it.h = ih;
      it.x = x;
      it.y = y + ih / 2;
      y += ih + (it.e ? gap : Math.round(6 * kk));

      if (it.e && !it.picture) {
        const s = compact ? h * 0.80 : h * 0.74;
        const sx = compact ? -w / 2 + 50 * kk : -w / 2 + h * 0.16 + s / 2;
        const realKey = it.e.customGlyph ? itemForCard(it.e.id) : null;
        const p = it.picture = (realKey ? itemModel(realKey) : null)
          ?? (it.e.customGlyph ? glyphIcon3D(`${it.e.kind}_${it.e.id}`, it.e.customGlyph, it.e.col) : skillIcon3D(it.e.icon));
        p.scale.setScalar(s * (it.e.kind === 'boon' ? 0.84 : 0.94));
        p.position.set(sx, 0, 6 + p.size[2] * p.scale.x * 0.5);
        p.traverse(o => { o.renderOrder = 63; });
        it.root.add(p);
        if (!compact && it.e.steps) {
          const ps = h * (language === 'en' ? 0.23 : 0.3), lp = layoutPresses(it.e.steps, ps, it.e.lit);
          it.items = lp.items;
          it.presses = pressShields(lp.items, ps, it.root, -w / 2 + h * 1.12, language === 'en' ? h * 0.07 : 0, 6, 63);
        }
      }
    }
  }

  update(dt: number, rel: number) {
    const L = this.L;
    this.t += dt;
    this.openT += dt;
    const s = this.items[this.sel];
    if (s && this.sel !== this.seen) {
      this.seen = this.sel;
      const yy = s.y + this.scroll - this.scrollT;
      if (yy + s.h / 2 > this.lay.bottom) this.scrollT += yy + s.h / 2 - this.lay.bottom;
      if (yy - s.h / 2 < this.lay.top) this.scrollT -= this.lay.top - (yy - s.h / 2);
      this.scrollT = Math.max(0, this.scrollT);
    }
    this.scroll += (this.scrollT - this.scroll) * Math.min(1, dt * 14);
    for (const [i, it] of this.items.entries()) {
      const focused = i === this.sel;
      it.inK = Math.min(1, Math.max(it.inK, (this.openT - it.delay) / 0.10));
      it.selK += ((focused ? 1 : 0) - it.selK) * Math.min(1, dt * 16);
      const e = it.inK * it.inK * (3 - 2 * it.inK);
      const off = -(1 - e) * 18;
      const over = Math.max(0, it.y + it.h / 2 - this.lay.bottom, this.lay.top - (it.y - it.h / 2));
      const edge = Math.max(0, 1 - over / Math.max(12, it.h * 0.85));
      const a = e * rel * edge;
      it.root.visible = a > 0.01;
      L.at(it.x + off, it.y, 0, it.root.position);
      it.root.scale.setScalar(L.px(1));
      it.root.rotation.set(0, 0, 0);
      (it.face.material as THREE.MeshBasicMaterial).opacity = a;
      it.picture?.setOpacity(a);
      for (const p of it.presses) p.setOpacity(a);
      this.paint(it, focused);
      if (it.picture) {
        it.picture.idle(this.t, 0.018, 0.14 + 0.10 * it.selK);
        it.picture.setDim(0.14 * (1 - it.selK));
        it.picture.setGlow(1 + 0.22 * it.selK);
      }
    }
  }

  private paint(it: Item, focused: boolean) {
    const dpr = Math.max(2, Math.round(this.L.dpr || 1));
    const kk = uiScale(this.L.w, this.L.h, 0.78, 2.8);
    const b = Math.max(1, Math.round(dpr));

    if (!it.e) {
      const empty = it.title.startsWith('\u0000');
      const txt = t(empty ? it.title.slice(1) : it.title);
      const key = `sec4|${txt}|${Math.round(it.w)}x${Math.round(it.h)}|${dpr}|${language}`;
      if (key === it.faceKey) return;
      it.faceKey = key;
      const W = Math.max(8, Math.round(it.w * dpr));
      const H = Math.max(8, Math.round(it.h * dpr));
      const c = makeCanvas(W, H) as HTMLCanvasElement;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      if (empty) {
        const px = Math.round(16.5 * kk * dpr);
        bodyText(g, txt, Math.round(12 * kk * dpr), Math.round((H - px * 1.15) / 2), px, '#9c9486', 'left', '#07060a');
      } else {
        const hp = Math.round(18.5 * kk * dpr);
        const padL = Math.round(4 * kk * dpr);
        const midY = Math.round(H * 0.54);
        bodyText(g, txt, padL, Math.round(midY - hp * 0.56), hp, '#ddd2be', 'left', '#07060a');
        const lineX = padL + Math.ceil(bodyW(txt, hp)) + Math.round(14 * kk * dpr);
        if (lineX < W - Math.round(8 * kk * dpr)) {
          g.fillStyle = 'rgba(136, 112, 74, 0.68)';
          g.fillRect(lineX, midY, W - lineX, b);
        }
      }
      const m = it.face.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = tex(c, true);
      m.needsUpdate = true;
      it.face.scale.set(it.w, it.h, 1);
      it.face.position.set(0, 0, 1);
      return;
    }

    const e = it.e;
    if (this.compactMode) {
      const attSig = e.attached ? e.attached.map(ab => ab.tier).join(',') : '';
      const key = `row4|${Math.round(it.w)}x${Math.round(it.h)}@${dpr}|${e.kind}:${e.id}:${e.tier}|${e.badge?.text ?? ''}|${attSig}|${focused ? 1 : 0}|${language}`;
      if (key === it.faceKey) return;
      it.faceKey = key;
      const W = Math.max(8, Math.round(it.w * dpr));
      const H = Math.max(8, Math.round(it.h * dpr));
      const c = makeCanvas(W, H) as HTMLCanvasElement;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;

      if (focused) {
        const grad = g.createLinearGradient(0, 0, W, 0);
        grad.addColorStop(0, 'rgba(66, 46, 20, 0.88)');
        grad.addColorStop(0.68, 'rgba(38, 28, 16, 0.80)');
        grad.addColorStop(1, 'rgba(18, 15, 16, 0.68)');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
        const barW = Math.max(4, Math.round(4.5 * dpr));
        const barCol = e.kind === 'boon' ? (TIER_TXT[Math.max(0, Math.min(2, e.tier))] ?? '#f0c868') : '#f0c868';
        g.fillStyle = barCol;
        g.fillRect(0, 0, barW, H);
        g.fillStyle = 'rgba(202, 162, 84, 0.78)';
        g.fillRect(barW, 0, W - barW, b);
        g.fillRect(barW, H - b, W - barW, b);
      } else {
        g.fillStyle = 'rgba(10, 11, 16, 0.56)';
        g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(96, 80, 56, 0.58)';
        g.fillRect(0, H - b, W, b);
      }

      const rawName = t(e.name);
      const spaced = language === 'zh' && [...rawName].length <= 3 && !rawName.includes('·') && !rawName.includes(' ')
        ? [...rawName].join(' ')
        : rawName;
      const textX = Math.round(112 * kk * dpr);
      const midY = Math.round(H / 2);
      let np = Math.round(21 * kk * dpr);
      const reserveR = e.kind === 'boon' ? Math.round(92 * kk * dpr) : Math.round(58 * kk * dpr);
      while (np > Math.round(15 * kk * dpr) && bodyW(spaced, np) > W - textX - reserveR) np--;
      const nameCol = focused ? '#fff8e8' : '#eee5d6';
      bodyText(g, spaced, textX, Math.round(midY - np * 0.56), np, nameCol, 'left', '#07060a');

      let curX = textX + Math.ceil(bodyW(spaced, np)) + Math.round(14 * kk * dpr);
      if (e.kind === 'base' && e.attached && e.attached.length) {
        // Faceted mineral diamonds (purple / gold / blue) indicating attached boons — ZERO text clutter!
        const r = Math.max(4, Math.round(5.2 * kk * dpr));
        for (const ab of e.attached.slice(0, 4)) {
          const ti = Math.max(0, Math.min(2, ab.tier));
          const dc = ti === 2 ? '#ecc052' : ti === 1 ? '#b878ec' : '#5ca4e6';
          const hi = ti === 2 ? '#fff0a8' : ti === 1 ? '#e8c4ff' : '#a8dcff';
          drawFacetedDiamond(g, curX + r, midY, r, dc, hi);
          curX += r * 2 + Math.round(7 * kk * dpr);
        }
      } else if (e.kind === 'manual' && e.badge) {
        const bTxt = t(e.badge.text);
        const bp = Math.round(15.5 * kk * dpr);
        const isNew = e.badge.text === '新派生';
        bodyText(g, bTxt, curX, Math.round(midY - bp * 0.56), bp, isNew ? '#88dec2' : '#ecc064', 'left', '#07060a');
      } else if (e.kind === 'boon') {
        const ti = Math.max(0, Math.min(2, e.tier));
        const chop = t(['凡', '珍', '绝'][ti]);
        const cCol = TIER_TXT[ti] ?? '#68c4ff';
        const cSc = Math.max(1, Math.round((14.5 * kk * dpr) / PIX_H));
        const sz = Math.max(Math.round(22 * kk * dpr), PIX_H * cSc + Math.round(8 * kk * dpr));
        const cy0 = Math.round(midY - sz / 2);
        g.fillStyle = 'rgba(14, 14, 20, 0.90)';
        g.fillRect(curX, cy0, sz, sz);
        g.fillStyle = cCol;
        g.fillRect(curX, cy0, sz, b); g.fillRect(curX, cy0 + sz - b, sz, b);
        g.fillRect(curX, cy0, b, sz); g.fillRect(curX + sz - b, cy0, b, sz);
        drawPix(g, chop, curX + Math.round(sz / 2), Math.round(midY - (PIX_H * cSc) / 2), {
          scale: cSc, color: cCol, outline: null, align: 'center',
        });
        if (e.archName) {
          const ap = Math.round(16 * kk * dpr);
          bodyText(g, t(e.archName), W - Math.round(12 * kk * dpr), Math.round(midY - ap * 0.56), ap, '#cfc4b2', 'right', '#07060a');
        }
      } else if (e.tag) {
        const tp = Math.round(15.5 * kk * dpr);
        bodyText(g, t(e.tag), W - Math.round(12 * kk * dpr), Math.round(midY - tp * 0.56), tp, '#c8beae', 'right', '#07060a');
      }

      const m = it.face.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = tex(c, true);
      m.needsUpdate = true;
      it.face.scale.set(it.w, it.h, 1);
      it.face.position.set(0, 0, 1);
      return;
    }

    // Legacy wide mode fallback
    const { h } = this.lay;
    const tx = -it.w / 2 + h * 1.12, fw = it.w / 2 - tx - h * 0.12, fh = it.h * 0.9;
    const key = `wide|${Math.round(fw)}x${Math.round(fh)}@${dpr}|${language}`;
    if (key === it.faceKey) return;
    it.faceKey = key;
    const W = Math.max(8, Math.round(fw * dpr)), H = Math.max(8, Math.round(fh * dpr));
    const c = makeCanvas(W, H) as HTMLCanvasElement, g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const S = Math.max(1, Math.round(H * 0.22 / PIX_H)), nameW = paintName(g, e, 0, Math.round(H * 0.05), S, dpr);
    const english = language === 'en';
    if (e.num && english) paintNum(g, e.num, 0, Math.round(H * 0.84), Math.round(H * 0.135), W - 4 * dpr);
    else if (e.num) paintNum(g, e.num, W - Math.round(2 * dpr), Math.round(H * 0.05 + (PIX_H * S - H * 0.13) / 2), Math.round(H * 0.13), W - nameW - 16 * dpr, 'right');
    paintSeps(g, it.items.map(x => ({ ...x, x: x.x * dpr, ...(x.kind === 'sep' ? { w: x.w * dpr } : {}) }) as PressItem), 0, Math.round((fh / 2 - (english ? h * 0.07 : 0)) * dpr), h * (english ? 0.23 : 0.3) * dpr);
    paintEffect(g, e.effect, 0, Math.round(H * (english ? 0.68 : 0.76)), Math.round(H * (english ? 0.15 : 0.18)), W - 4 * dpr);
    const m = it.face.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = tex(c, true);
    m.needsUpdate = true;
    it.face.scale.set(fw, fh, 1);
    it.face.position.set(tx + fw / 2, 0, 2);
  }
}
