import { language, t as localize, wrapWords } from './i18n';
// 界面的题材风格（act-08 用户：「现在的UI欠缺了题材的风格化」「都做给我看看样式」）。三套，游戏里随时切换对比：
//   漆器（lacquer）：汉代漆器——黑漆底、朱红、描金；技能钮是八角漆盘，中间朱漆、一圈金色分段纹、金字；血量是黑漆长匣里一道朱红。
//   竹简（bamboo）：竹简木牌——竹片拼的方牌、麻绳捆两道、正中一方朱砂印（阴文刻字）；血量是一排竹简，掉血一片片暗下去、沉下去。
//   铁器（iron）：兵戈铁器——黑铁八角盾、一圈铜钉、铜色刻字；血量是一排札甲片（红甲绳），掉血一片片变黑掉落。
// 全是 UI 层里的 3D 实物（有厚度的盘 / 牌 / 甲片），正面是逐像素画出来的贴图（横平竖直，不撒随机点）。
// 切换：U 键、调参面板的按钮、网址 ui=lacquer / bamboo / iron；记在浏览器里。
import * as THREE from 'three';
import { OPT } from '../engine/perfOpts';
import type { UiLayer } from '../ui3d/layer';
import { text, textW, PIX_H } from '../v2/overlay';
import { UiSparks } from '../ui3d/vox';
import { cue } from '../../audio/cues';
import { BODY_FONT, bodyText, bodyW, onBodyFontChange } from '../ui3d/bodyFont';
import { makeCanvas } from '../../platform/index';
import { uiSafeInsets, uiTexDpr, freeCanvasTex } from './uiScale';

export type SkinId = 'lacquer' | 'bamboo' | 'iron';
export const SKINS: SkinId[] = ['lacquer', 'bamboo', 'iron'];
export const SKIN_NAME: Record<SkinId, string> = { lacquer: '汉代漆器', bamboo: '竹简木牌', iron: '兵戈铁器' };
function initialSkin(): SkinId {
  if (!__DEBUG_UI__) return 'iron';   // (11-18: the packages have no skin switch — the iron one)
  let id = ''; try { id = localStorage.getItem('act.ui2') ?? ''; } catch { /* storage blocked */ }
  const q = typeof location !== 'undefined' ? /[?&#]ui=([a-z]+)/.exec(location.href)?.[1] : undefined;
  const pick = (q ?? id) as SkinId; return SKINS.includes(pick) ? pick : 'iron';   // act-09 用户选了铁器
}
export const SKIN = { id: initialSkin() };
export function setSkin(id: SkinId) { SKIN.id = id; try { localStorage.setItem('act.ui2', id); } catch { /* storage blocked */ } }

/** per-skin colours (CSS for the painted faces, hex for the meshes) */
export const PALETTE: Record<SkinId, { body: number; side: number; bar: number; barBack: number; barLag: number; title: string; sub: string; foeFill: number; foeBack: number; foeLag: number; card: { bg: string; frame: string; panel: string; name: string; desc: string; side: number } }> = {
  lacquer: { body: 0x1c1315, side: 0x5a1612, bar: 0xc0362a, barBack: 0x0e090a, barLag: 0xf0d79a, title: '#f0c860', sub: '#f2e2c0', foeFill: 0xc0362a, foeBack: 0x120a0b, foeLag: 0xe8c878,
    card: { bg: '#1c1315', frame: '#c8962e', panel: '#5a1612', name: '#f0c860', desc: '#efe0c2', side: 0x1c1315 } },
  bamboo: { body: 0xb89a5a, side: 0x6e5630, bar: 0x8a9a3a, barBack: 0x3a2a16, barLag: 0xe8dcb0, title: '#2a1a0c', sub: '#3e2c16', foeFill: 0xb02a22, foeBack: 0x3a2a16, foeLag: 0xe8dcb0,
    card: { bg: '#c8ad6c', frame: '#6e5630', panel: '#b42a22', name: '#2a1a0c', desc: '#3a2814', side: 0x8a6e3e } },
  iron: { body: 0x3a3d46, side: 0x23252b, bar: 0xb83228, barBack: 0x15161a, barLag: 0xd8c8a0, title: '#e0a858', sub: '#d8d2c4', foeFill: 0xb83228, foeBack: 0x15161a, foeLag: 0xd8c8a0,
    card: { bg: '#34373f', frame: '#b07a3a', panel: '#24262c', name: '#e8b060', desc: '#dcd6c8', side: 0x24262c } },
};

// ---------------------------------------------------------------- painting
/** an art-pixel canvas: N × M art pixels, each S device pixels */
function art(N: number, M: number, S: number) {
  const c = makeCanvas(N * S, M * S) as HTMLCanvasElement; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  const P = (x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(x * S, y * S, w * S, h * S); };
  return { c, g, P, S };
}
function tex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; }
/** octagon distance from the centre (matches the octagonal discs) */
const oct = (dx: number, dy: number) => Math.max(Math.abs(dx), Math.abs(dy), (Math.abs(dx) + Math.abs(dy)) * 0.7071);
/** a big pixel glyph centred at (cx, cy) art px */
function glyph(a: ReturnType<typeof art>, ch: string, cx: number, cy: number, scale: number, col: string, outline: string | null) {
  const s = scale * a.S, w = textW(ch, s); text(a.g, ch, cx * a.S - w / 2, cy * a.S - (PIX_H * s) / 2, s, col, 'left', outline);
}

/** a skill button's face: N = 40 art px square (the disc / plaque face) */
export function btnFace(skin: SkinId, ch: string) {
  const N = 40, a = art(N, N, 4);
  if (skin === 'bamboo') {
    // vertical slats (5 px, two tones, a dark seam), two cords across, a cinnabar seal with the character cut out (cream)
    for (let i = 0; i < N; i++) a.P(i, 0, 1, N, i % 5 === 0 ? '#6e5630' : Math.floor(i / 5) % 2 ? '#c9ad6a' : '#b89a58');
    a.P(0, 5, N, 2, '#4a2e16'); a.P(0, 33, N, 2, '#4a2e16');
    a.P(8, 8, 24, 24, '#8e1e18'); a.P(9, 9, 22, 22, '#b42a22'); a.P(9, 9, 22, 1, '#cc3a2c');
    glyph(a, ch, 20, 20.5, 1.5, '#f6e8c8', null);
  } else if (skin === 'iron') {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const r = oct(x + 0.5 - 20, y + 0.5 - 20); if (r > 20) continue;
      a.P(x, y, 1, 1, r > 18 ? (y < 20 ? '#727884' : '#4a4e58') : r > 16.5 ? '#2a2c32' : '#3e424c');
    }
    // eight bronze rivets on the ring, a lit corner each
    for (let k = 0; k < 8; k++) { const ang = (k / 8) * Math.PI * 2 + Math.PI / 8, x = Math.round(20 + Math.cos(ang) * 14.6) - 1, y = Math.round(20 + Math.sin(ang) * 14.6) - 1; a.P(x, y, 2, 2, '#b07a3a'); a.P(x, y, 1, 1, '#e8b468'); }
    // two straight scratches
    a.P(11, 27, 6, 1, '#5a5e68'); a.P(25, 12, 5, 1, '#5a5e68');
    glyph(a, ch, 20, 20.5, 1.5, '#d8a050', '#121318');
  } else {
    // black lacquer: a gold rim, a ring of gold blocks, a cinnabar centre with a lighter upper half, a gold character
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - 20, dy = y + 0.5 - 20, r = oct(dx, dy); if (r > 20) continue;
      let col = '#1c1315';
      if (r > 18.6) col = '#c8962e';
      else if (r > 15 && r < 17.6) { const seg = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 24); col = seg % 2 ? '#1c1315' : '#a87a26'; }
      else if (r < 13.5) col = y < 18 ? '#b8302a' : '#9a241e';
      a.P(x, y, 1, 1, col);
    }
    glyph(a, ch, 20, 20.5, 1.5, '#f6d070', '#3a0a08');
  }
  return tex(a.c);
}
/** the stick's base face (48 art px) and knob face (24 art px) */
export function stickFace(skin: SkinId, knob: boolean) {
  const N = knob ? 24 : 48, c = N / 2, a = art(N, N, 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, r = oct(dx, dy) / c; if (skin !== 'bamboo' && r > 1) continue;
    let col: string;
    if (skin === 'bamboo') col = knob ? (r > 0.86 ? '#5a3e22' : r > 0.5 ? '#8a6438' : '#a07848') : (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) ? '#5a4024' : (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? '#c4a666' : '#ad8f50';
    else if (skin === 'iron') col = knob ? (r > 0.8 ? '#7a5426' : r > 0.4 ? '#b07a3a' : '#e0a858') : r > 0.92 ? '#646a76' : r > 0.84 ? '#2a2c32' : '#3a3d46';
    else col = knob ? (r > 0.8 ? '#c8962e' : y < c ? '#b8302a' : '#9a241e') : r > 0.94 ? '#c8962e' : r > 0.86 ? '#1c1315' : r > 0.8 ? '#a87a26' : '#1c1315';
    a.P(x, y, 1, 1, col);
  }
  if (!knob) {
    // four marks at the compass points (gold squares / bronze rivets / dark notches)
    const m = skin === 'lacquer' ? '#c8962e' : skin === 'iron' ? '#b07a3a' : '#5a4024';
    for (const [x, y] of [[c - 1, 6], [c - 1, N - 8], [6, c - 1], [N - 8, c - 1]]) a.P(x, y, 2, 2, m);
  }
  return tex(a.c);
}
export type BannerTier = 'region' | 'boss' | 'clear' | 'toast';

function classifyBanner(rawTitle: string, rawSub: string, rawHold: number, color?: string): BannerTier {
  if (color === '#ff8a6a') return 'boss';
  if (rawTitle === '清场' || rawTitle === '去路' || rawTitle === '败北' || rawTitle === '残息未绝' || rawTitle === '续战') return 'clear';
  if (rawTitle === '断碑古窑' || (rawHold >= 2.5 && !!rawSub && !rawTitle.startsWith('获') && !rawTitle.startsWith('长明灯'))) return 'region';
  return 'toast';
}

function regionSealGlyph(rawTitle: string): string {
  if (rawTitle.includes('古窑')) return '窑';
  if (rawTitle.includes('河内') || rawTitle.includes('麦') || rawTitle.includes('荒村')) return '壹';
  if (rawTitle.includes('洛阳')) return '贰';
  if (rawTitle.includes('虎牢') || rawTitle.includes('函谷') || rawTitle.includes('潼关') || rawTitle.includes('关')) return '叁';
  if (rawTitle.includes('下邳') || rawTitle.includes('淮') || rawTitle.includes('水')) return '肆';
  if (rawTitle.includes('许都') || rawTitle.includes('宫') || rawTitle.includes('长社')) return '伍';
  return '境';
}

function spaceCjk(s: string, wide: boolean): string {
  if (language !== 'zh') return s;
  const chs = [...s.trim()];
  if (chs.length >= 2 && chs.length <= 6 && !s.includes(' ') && !s.includes('·')) {
    return chs.join(wide ? '  ' : ' ');
  }
  return s;
}

function drawVermilionSeal(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chars: string[],
  dpr: number,
) {
  const b = Math.max(1, Math.round(1.2 * dpr));
  g.save();
  g.fillStyle = 'rgba(154, 30, 24, 0.90)';
  g.fillRect(x, y, w, h);
  g.strokeStyle = '#f26a58';
  g.lineWidth = b;
  g.strokeRect(x + b * 0.5, y + b * 0.5, w - b, h - b);
  g.fillStyle = 'rgba(20, 8, 8, 0.28)';
  g.fillRect(x + b * 2, y + b * 2, Math.max(2, Math.round(w * 0.18)), Math.max(2, Math.round(b * 1.4)));
  const fpx = chars.length > 1
    ? Math.max(Math.round(9 * dpr), Math.round(Math.min(w * 0.68, (h / chars.length) * 0.76)))
    : Math.max(Math.round(10 * dpr), Math.round(Math.min(w, h) * 0.66));
  if (chars.length === 1) {
    bodyText(g, chars[0], Math.round(x + w / 2), Math.round(y + h * 0.5 - fpx * 0.54), fpx, '#fff2e0', 'center');
  } else {
    const step = (h - b * 4) / chars.length;
    chars.forEach((ch, idx) => {
      const cy = y + b * 2 + step * (idx + 0.5);
      bodyText(g, ch, Math.round(x + w / 2), Math.round(cy - fpx * 0.54), fpx, '#fff2e0', 'center');
    });
  }
  g.restore();
}

function drawDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, hollow = false, lw = 1.2) {
  g.save();
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.lineTo(cx + r * 1.25, cy);
  g.lineTo(cx, cy + r);
  g.lineTo(cx - r * 1.25, cy);
  g.closePath();
  if (hollow) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.stroke();
  } else {
    g.fillStyle = col;
    g.fill();
  }
  g.restore();
}

/**
 * act-205: 4-Tier Frameless Ink-Wash & Gold-Hairline Stage Banners (`v4_05`):
 *   - `region`: Feathered sumi-ink cloud + top/bottom antique-gold filigree hairlines + spaced title + vermilion seal chop
 *   - `boss`:   Curved dark-crimson & sumi-ink sword-slash brush stroke + `[首领]` chop + bold Boss name + ember sparks
 *   - `clear`:  Sleek feathered obsidian band + top/bottom `1px` cold-steel / gold blade-gleam hairlines (`清场` / `去路` / `败北`)
 *   - `toast`:  Ultra-lightweight top-center feathered ink mist + `◇` gold hairlines flanking `流派成势` / `第X波` / loot toasts
 * Returns `{ t, W, H }` where `W, H` are logical 720p CSS pixels and `t` is a linear-filtered `CanvasTexture`.
 */
export function bannerFace(
  skin: SkinId,
  title: string,
  sub: string,
  titleCol?: string,
  tier: BannerTier = 'toast',
  dpr = 2,
) {
  void skin;
  const locTitle = localize(title);
  const locSub = sub ? localize(sub) : '';
  const dispTitle = tier === 'region' || tier === 'boss'
    ? spaceCjk(locTitle, true)
    : tier === 'clear'
      ? spaceCjk(locTitle, false)
      : locTitle;

  const titlePx = tier === 'boss'
    ? (language === 'en' ? 40 : 46)
    : tier === 'region'
      ? (language === 'en' ? 36 : 42)
      : tier === 'clear'
        ? (language === 'en' ? 26 : 30)
        : (language === 'en' ? 20 : 22);
  const subPxBase = tier === 'boss'
    ? (language === 'en' ? 16 : 17.5)
    : tier === 'region'
      ? (language === 'en' ? 15.5 : 17)
      : tier === 'clear'
        ? (language === 'en' ? 14 : 15)
        : (language === 'en' ? 13.5 : 14.5);

  const maxLine = tier === 'boss' ? 540 : tier === 'region' ? 500 : tier === 'clear' ? 420 : 440;
  const mSub = (line: string, px: number) => bodyW(line, px * 2) / 2;
  let subLines = locSub ? [locSub] : [];
  if (locSub && language === 'en') {
    subLines = wrapWords(locSub, maxLine, line => mSub(line, subPxBase));
  } else if (locSub && mSub(locSub, subPxBase) > maxLine) {
    const chars = [...locSub], mid = Math.ceil(chars.length / 2);
    subLines = [chars.slice(0, mid).join(''), chars.slice(mid).join('')];
  }
  const subPx = subLines.length
    ? Math.max(11, Math.min(subPxBase, subPxBase * maxLine / Math.max(...subLines.map(l => mSub(l, subPxBase)))))
    : subPxBase;
  const tw = Math.ceil(bodyW(dispTitle, titlePx * 2) / 2);
  const sw = subLines.length ? Math.ceil(Math.max(...subLines.map(l => mSub(l, subPx)))) : 0;
  const subLineH = Math.ceil(subPx * 1.36);

  const W = tier === 'boss'
    ? Math.max(740, Math.max(tw + 180, sw + 180))
    : tier === 'region'
      ? Math.max(560, Math.max(tw + 190, sw + 170))
      : tier === 'clear'
        ? Math.max(380, Math.max(tw + 150, sw + 130))
        : Math.max(420, Math.max(tw + 180, sw + 110));
  const H = tier === 'boss'
    ? 196 + Math.max(0, subLines.length - 1) * subLineH
    : tier === 'region'
      ? (subLines.length ? 168 + (subLines.length - 1) * subLineH : 138)
      : tier === 'clear'
        ? (subLines.length ? 92 + (subLines.length - 1) * subLineH : 68)
        : (subLines.length ? 68 + (subLines.length - 1) * subLineH : 46);

  const sd = Math.max(1.5, Math.min(3, dpr));
  const cw = Math.max(32, Math.round(W * sd)), ch = Math.max(24, Math.round(H * sd));
  const c = makeCanvas(cw, ch) as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  const cx = cw * 0.5;
  const lw = Math.max(1, Math.round(sd));

  if (tier === 'region') {
    // 1. Multi-lobe organic feathered sumi-ink cloud wash (strictly bounded inside canvas so alpha hits 0 well before edges!)
    for (const [ox, oy, rx, ry, al] of [
      [0, 0.50, 0.42, 0.36, 0.86],
      [-0.17, 0.47, 0.25, 0.31, 0.50],
      [0.18, 0.52, 0.26, 0.32, 0.50],
      [-0.08, 0.40, 0.20, 0.24, 0.32],
      [0.09, 0.59, 0.22, 0.24, 0.32],
    ]) {
      g.save();
      g.translate(cx + ox * cw, oy * ch);
      g.scale(1, (ry * ch) / Math.max(1, rx * cw));
      const r = rx * cw;
      const rg = g.createRadialGradient(0, 0, r * 0.06, 0, 0, r);
      rg.addColorStop(0, `rgba(7, 7, 11, ${al})`);
      rg.addColorStop(0.52, `rgba(9, 8, 13, ${al * 0.56})`);
      rg.addColorStop(1, 'rgba(7, 7, 11, 0)');
      g.fillStyle = rg;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }

    // 2. Top antique-gold hairline + central filigree diamond knot
    const topY = Math.round(28 * sd);
    const span = cw * 0.34;
    const lg = g.createLinearGradient(cx - span, 0, cx + span, 0);
    lg.addColorStop(0, 'rgba(218, 174, 96, 0)');
    lg.addColorStop(0.28, 'rgba(218, 174, 96, 0.68)');
    lg.addColorStop(0.5, 'rgba(248, 218, 148, 0.92)');
    lg.addColorStop(0.72, 'rgba(218, 174, 96, 0.68)');
    lg.addColorStop(1, 'rgba(218, 174, 96, 0)');
    const knotGap = Math.round(13 * sd);
    g.fillStyle = lg;
    g.fillRect(cx - span, topY, span - knotGap, lw);
    g.fillRect(cx + knotGap, topY, span - knotGap, lw);
    drawDiamond(g, cx, topY + lw * 0.5, 4.4 * sd, '#f0cc7c', true, lw);
    drawDiamond(g, cx - 5.4 * sd, topY + lw * 0.5, 2.1 * sd, '#d8aa58', true, Math.max(1, lw * 0.8));
    drawDiamond(g, cx + 5.4 * sd, topY + lw * 0.5, 2.1 * sd, '#d8aa58', true, Math.max(1, lw * 0.8));

    // 3. Majestic spaced calligraphic title + carved vermilion seal chop `[壹..伍 / 境]`
    const tPx = Math.round(titlePx * sd);
    const tY = Math.round((subLines.length ? 42 : 46) * sd);
    const titleW = Math.ceil(bodyW(dispTitle, tPx));
    bodyText(g, dispTitle, cx, tY, tPx, '#f7f0e2', 'center', '#050408');
    if (language === 'zh') {
      const chopSz = Math.round(22 * sd);
      const chopX = Math.min(cw - chopSz - Math.round(18 * sd), Math.round(cx + titleW * 0.5 + 10 * sd));
      const chopY = Math.round(tY + tPx * 0.12);
      drawVermilionSeal(g, chopX, chopY, chopSz, chopSz, [regionSealGlyph(title)], sd);
    }

    // 4. Subtitle + whisper-thin bottom gold hairline
    const sPx = Math.round(subPx * sd);
    const subStart = tY + tPx + Math.round(10 * sd);
    subLines.forEach((line, idx) => {
      bodyText(g, line, cx, subStart + idx * Math.round(subLineH * sd), sPx, titleCol ?? '#e8cf96', 'center', '#050408');
    });
    const botY = ch - Math.round(26 * sd);
    const lgBot = g.createLinearGradient(cx - span * 0.72, 0, cx + span * 0.72, 0);
    lgBot.addColorStop(0, 'rgba(218, 174, 96, 0)');
    lgBot.addColorStop(0.5, 'rgba(218, 174, 96, 0.42)');
    lgBot.addColorStop(1, 'rgba(218, 174, 96, 0)');
    g.fillStyle = lgBot;
    g.fillRect(cx - span * 0.72, botY, span * 1.44, lw);
  } else if (tier === 'boss') {
    // 1. Painterly multi-bristle dark-crimson & sumi-ink calligraphic brush sweep (`v4_05` Panel 2!)
    g.save();
    const steps = 68;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const arc = Math.sin(u * Math.PI);
      const px = cw * (0.05 + 0.90 * u);
      const py = ch * (0.28 + 0.34 * arc - 0.14 * u);
      const env = Math.pow(arc, 0.65);
      const rw = (14 + 26 * env) * sd;
      const rh = (5 + 24 * env) * sd;
      const isBlood = (i % 5 === 0) || u < 0.22 || u > 0.74;
      const rCol = isBlood ? '96, 12, 12' : '12, 6, 8';
      const al = (isBlood ? 0.34 : 0.44) * env;
      const dg = g.createRadialGradient(0, 0, rw * 0.1, 0, 0, rw);
      dg.addColorStop(0, `rgba(${rCol}, ${al})`);
      dg.addColorStop(0.65, `rgba(${rCol}, ${al * 0.55})`);
      dg.addColorStop(1, `rgba(${rCol}, 0)`);
      g.save();
      g.translate(px, py);
      const tangent = (0.34 * Math.PI * Math.cos(u * Math.PI) - 0.14) * (ch / cw);
      g.rotate(Math.atan(tangent));
      g.scale(1, rh / Math.max(1, rw));
      g.fillStyle = dg;
      g.fillRect(-rw, -rw, rw * 2, rw * 2);
      g.restore();
    }
    // Splintered dry-brush (`飞白`) crimson-ink bristle tails at left entry & right sweep-up!
    for (const [bOff, colStr, wMul] of [
      [-0.08, 'rgba(136, 18, 16, 0.56)', 2.4],
      [-0.035, 'rgba(18, 7, 9, 0.72)', 3.2],
      [0.035, 'rgba(154, 22, 18, 0.52)', 2.6],
      [0.085, 'rgba(92, 12, 12, 0.42)', 1.7],
      [0.125, 'rgba(168, 28, 20, 0.34)', 1.2],
    ] as Array<[number, string, number]>) {
      const sg = g.createLinearGradient(cw * 0.04, 0, cw * 0.96, 0);
      sg.addColorStop(0, 'rgba(80, 10, 10, 0)');
      sg.addColorStop(0.14, colStr);
      sg.addColorStop(0.84, colStr);
      sg.addColorStop(1, 'rgba(120, 16, 14, 0)');
      g.strokeStyle = sg;
      g.lineWidth = Math.max(1, wMul * sd);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cw * 0.05, ch * (0.28 + bOff * 0.7));
      g.quadraticCurveTo(cx, ch * (0.80 + bOff), cw * 0.96, ch * (0.12 + bOff * 0.85));
      g.stroke();
    }

    // Subtle molten-gold hairline accent along the belly of the slash
    const edgeGrad = g.createLinearGradient(cw * 0.20, 0, cw * 0.80, 0);
    edgeGrad.addColorStop(0, 'rgba(220, 90, 56, 0)');
    edgeGrad.addColorStop(0.5, 'rgba(246, 192, 112, 0.65)');
    edgeGrad.addColorStop(1, 'rgba(220, 90, 56, 0)');
    g.strokeStyle = edgeGrad;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(cw * 0.20, ch * 0.48);
    g.quadraticCurveTo(cx, ch * 0.81, cw * 0.80, ch * 0.38);
    g.stroke();

    // Scattered warm ember flecks drifting off the slash
    for (const [ex, ey, er, ea] of [
      [-0.28, 0.46, 2.8, 0.88], [-0.20, 0.64, 2.1, 0.76], [-0.13, 0.38, 1.7, 0.68],
      [0.14, 0.40, 1.9, 0.70], [0.22, 0.60, 3.0, 0.90], [0.31, 0.38, 2.2, 0.78], [0.38, 0.26, 1.8, 0.66],
    ]) {
      const px = cx + ex * cw, py = ey * ch, pr = er * sd;
      const eg = g.createRadialGradient(px, py, 0, px, py, pr * 2.3);
      eg.addColorStop(0, `rgba(255, 236, 164, ${ea})`);
      eg.addColorStop(0.5, `rgba(246, 138, 48, ${ea * 0.68})`);
      eg.addColorStop(1, 'rgba(244, 90, 32, 0)');
      g.fillStyle = eg;
      g.beginPath();
      g.arc(px, py, pr * 2.3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // 2. `[首领]` vertical two-char vermilion seal chop + bold Boss name + subtitle
    const tPx = Math.round(titlePx * sd);
    const tY = Math.round(56 * sd);
    const titleW = Math.ceil(bodyW(dispTitle, tPx));
    if (language === 'zh') {
      const sealW = Math.round(22 * sd), sealH = Math.round(42 * sd);
      const totalW = sealW + Math.round(12 * sd) + titleW;
      const startX = Math.round(cx - totalW * 0.5);
      drawVermilionSeal(g, startX, Math.round(tY + (tPx - sealH) * 0.5 + 2 * sd), sealW, sealH, ['首', '领'], sd);
      bodyText(g, dispTitle, startX + sealW + Math.round(12 * sd), tY, tPx, '#fbf4e8', 'left', '#070406');
    } else {
      bodyText(g, dispTitle, cx, tY, tPx, '#fbf4e8', 'center', '#070406');
    }
    const sPx = Math.round(subPx * sd);
    const subStart = tY + tPx + Math.round(8 * sd);
    subLines.forEach((line, idx) => {
      bodyText(g, line, cx, subStart + idx * Math.round(subLineH * sd), sPx, '#f0dbb4', 'center', '#070406');
    });
  } else if (tier === 'clear') {
    // Sleek feathered obsidian-ink mist + crisp top/bottom `1px` blade-gleam hairlines (`v4_05` Panel 3!)
    const isDefeat = title === '败北';
    const rg = g.createRadialGradient(cx, ch * 0.5, cw * 0.04, cx, ch * 0.5, cw * 0.47);
    rg.addColorStop(0, isDefeat ? 'rgba(34, 10, 12, 0.86)' : 'rgba(10, 12, 18, 0.84)');
    rg.addColorStop(0.62, isDefeat ? 'rgba(26, 9, 11, 0.52)' : 'rgba(10, 12, 18, 0.48)');
    rg.addColorStop(1, 'rgba(10, 11, 16, 0)');
    g.save();
    g.translate(cx, ch * 0.5);
    g.scale(1, (ch * 0.90) / Math.max(1, cw * 0.94));
    g.fillStyle = rg;
    g.fillRect(-cw * 0.47, -cw * 0.47, cw * 0.94, cw * 0.94);
    g.restore();

    const padY = Math.round(8 * sd);
    const lineRgb = isDefeat ? '236, 102, 84' : '238, 214, 156';
    const glealGrad = g.createLinearGradient(cw * 0.06, 0, cw * 0.94, 0);
    glealGrad.addColorStop(0, `rgba(${lineRgb}, 0)`);
    glealGrad.addColorStop(0.32, `rgba(${lineRgb}, 0.65)`);
    glealGrad.addColorStop(0.50, isDefeat ? 'rgba(255, 168, 148, 0.96)' : 'rgba(255, 248, 224, 0.98)');
    glealGrad.addColorStop(0.68, `rgba(${lineRgb}, 0.65)`);
    glealGrad.addColorStop(1, `rgba(${lineRgb}, 0)`);
    g.fillStyle = glealGrad;
    g.fillRect(cw * 0.06, padY, cw * 0.88, lw);
    g.fillRect(cw * 0.12, ch - padY - lw, cw * 0.76, lw);
    drawDiamond(g, cx, padY + lw * 0.5, 2.8 * sd, isDefeat ? '#ff9682' : '#fff4d4');

    const tPx = Math.round(titlePx * sd);
    const tY = subLines.length ? Math.round(15 * sd) : Math.round((ch - tPx) * 0.5 - sd);
    bodyText(
      g,
      dispTitle,
      cx,
      tY,
      tPx,
      isDefeat ? '#ff8e7e' : (titleCol ?? '#f7efe0'),
      'center',
      '#06060a',
    );
    if (subLines.length) {
      const sPx = Math.round(subPx * sd);
      const subStart = tY + tPx + Math.round(5 * sd);
      subLines.forEach((line, idx) => {
        bodyText(g, line, cx, subStart + idx * Math.round(subLineH * sd), sPx, '#dfd4be', 'center', '#06060a');
      });
    }
  } else {
    // `toast`: Ultra-clean top-center feathered ink mist + `◇` antique-gold hairlines flanking title (`v4_05` Panel 4!)
    const rg = g.createRadialGradient(cx, ch * 0.5, cw * 0.04, cx, ch * 0.5, cw * 0.48);
    rg.addColorStop(0, 'rgba(8, 9, 14, 0.76)');
    rg.addColorStop(0.62, 'rgba(8, 9, 14, 0.42)');
    rg.addColorStop(1, 'rgba(8, 9, 14, 0)');
    g.save();
    g.translate(cx, ch * 0.5);
    g.scale(1, ch / Math.max(1, cw * 0.92));
    g.fillStyle = rg;
    g.fillRect(-cw * 0.5, -cw * 0.5, cw, cw);
    g.restore();

    const tPx = Math.round(titlePx * sd);
    const tY = subLines.length ? Math.round(9 * sd) : Math.round((ch - tPx) * 0.5 - sd);
    const titleW = Math.ceil(bodyW(dispTitle, tPx));
    const lineCy = Math.round(tY + tPx * 0.54);
    const innerX = titleW * 0.5 + Math.round(16 * sd);
    const wingW = Math.max(Math.round(32 * sd), Math.min(Math.round(96 * sd), cw * 0.46 - innerX));
    if (wingW > Math.round(16 * sd)) {
      const lgL = g.createLinearGradient(cx - innerX - wingW, 0, cx - innerX, 0);
      lgL.addColorStop(0, 'rgba(218, 174, 96, 0)');
      lgL.addColorStop(1, 'rgba(232, 190, 112, 0.85)');
      g.fillStyle = lgL;
      g.fillRect(cx - innerX - wingW, lineCy, wingW - Math.round(6 * sd), lw);
      drawDiamond(g, cx - innerX + Math.round(2 * sd), lineCy + lw * 0.5, 3.0 * sd, '#ecc272', true, lw);

      const lgR = g.createLinearGradient(cx + innerX, 0, cx + innerX + wingW, 0);
      lgR.addColorStop(0, 'rgba(232, 190, 112, 0.85)');
      lgR.addColorStop(1, 'rgba(218, 174, 96, 0)');
      g.fillStyle = lgR;
      g.fillRect(cx + innerX + Math.round(6 * sd), lineCy, wingW - Math.round(6 * sd), lw);
      drawDiamond(g, cx + innerX - Math.round(2 * sd), lineCy + lw * 0.5, 3.0 * sd, '#ecc272', true, lw);
    }

    bodyText(g, dispTitle, cx, tY, tPx, titleCol ?? '#f5dfb0', 'center', '#06060a');
    if (subLines.length) {
      const sPx = Math.round(subPx * sd);
      const subStart = tY + tPx + Math.round(5 * sd);
      subLines.forEach((line, idx) => {
        bodyText(g, line, cx, subStart + idx * Math.round(subLineH * sd), sPx, '#dcd3c2', 'center', '#06060a');
      });
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return { t, W, H };
}

// ---------------------------------------------------------------- shapes
const lam = (t: THREE.Texture | null, color = 0xffffff, emissive = 0.5) => new THREE.MeshLambertMaterial({ color, map: t ?? null, emissive: t ? 0xffffff : 0x000000, emissiveMap: t ?? null, emissiveIntensity: t ? emissive : 0 });
/** a disc (octagonal) or a square plaque of unit width, its face toward the camera at z = d / 2 */
function slab(skin: SkinId, d: number, faceTex: THREE.Texture, round = skin !== 'bamboo', rope = true) {
  const g = new THREE.Group(), pal = PALETTE[skin];
  const bodyGeo = round ? new THREE.CylinderGeometry(0.5, 0.5, d, 8, 1, false, (5 * Math.PI) / 8).rotateX(Math.PI / 2) : new THREE.BoxGeometry(0.98, 0.98, d);
  const body = new THREE.Mesh(bodyGeo, lam(null, pal.side)); g.add(body);
  const faceMat = lam(faceTex, 0xffffff, 0.5);
  const face = new THREE.Mesh(round ? new THREE.CircleGeometry(0.5, 8, Math.PI / 8) : new THREE.PlaneGeometry(0.98, 0.98), faceMat); face.position.z = d / 2 + 0.002; g.add(face);
  if (skin === 'iron' && round) { const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, d * 0.6, 8, 1, false, (5 * Math.PI) / 8).rotateX(Math.PI / 2), lam(null, 0x1c1d22)); rim.position.z = -d * 0.25; g.add(rim); }
  if (skin === 'bamboo' && rope) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), lam(null, 0x4a2e16)); r.position.set(0, 0.62, -0.02); g.add(r); }
  return { g, faceMat, face };
}
function disposeTree(o: THREE.Object3D) {
  o.traverse(x => { const m = x as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) { const mm = mt as THREE.MeshLambertMaterial; freeCanvasTex(mm.map); mm.map = null; mm.emissiveMap = null; mm.dispose(); } });
  o.parent?.remove(o);
}

// ---------------------------------------------------------------- the skill button
export type BtnKey = 'attack' | 'dash' | 'special' | 'jump' | 'ult';
const GLYPH: Record<BtnKey, string> = { attack: '斩', dash: '冲', special: '镖', jump: '跳', ult: '绝' };
export class SkinBtn {
  root = new THREE.Group(); x = 0; y = 0; size = 80; down = false; pid: number | null = null; cd = 0; charge = 0; hot = false;
  private faceMat: THREE.MeshLambertMaterial; private cover: THREE.Mesh; private fill: THREE.Mesh; private pressK = 0; private flashT = 0; private wasReady = true; private tt = 0; private wasFull = false;
  private D = 0.16;
  constructor(private L: UiLayer, public name: BtnKey, private sparks: UiSparks, skin: SkinId) {
    const s = slab(skin, this.D, btnFace(skin, GLYPH[name])); this.root.add(s.g); this.faceMat = s.faceMat;
    const plane = (c: number, o: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); m.position.z = this.D / 2 + 0.006; m.visible = false; this.root.add(m); return m; };
    this.cover = plane(0x07050a, 0.6); this.fill = plane(0xffc848, 0.45);
    L.scene.add(this.root);
  }
  hit(x: number, y: number) { const r = this.size * 0.70; return Math.abs(x - this.x) < r && Math.abs(y - this.y) < r; }
  update(dt: number) {
    const L = this.L; this.tt += dt;
    this.pressK += ((this.down ? 1 : 0) - this.pressK) * Math.min(1, dt * 30);
    L.at(this.x, this.y, -this.pressK * 4, this.root.position); this.root.scale.setScalar(L.px(this.size) * (1 - 0.06 * this.pressK));
    const ready = this.cd <= 0, frac = Math.max(0, Math.min(1, this.cd)), fw = 0.84;
    this.cover.visible = !ready; this.cover.scale.set(fw, fw * frac, 1); this.cover.position.y = fw / 2 - (fw * frac) / 2;
    const ch = Math.max(0, Math.min(1, this.charge)), full = ch >= 1;
    this.fill.visible = ch > 0.01; this.fill.scale.set(fw, fw * ch, 1); this.fill.position.y = -fw / 2 + (fw * ch) / 2;
    (this.fill.material as THREE.MeshBasicMaterial).opacity = full ? 0.5 + 0.2 * Math.sin(this.tt * 14) : 0.42;
    if (full && !this.wasFull) this.sparks.burst(L.at(this.x, this.y, 3), 14, L.px(170), L.px(4), 0xffd070, { life: 0.35 });
    this.wasFull = full;
    if (ready && !this.wasReady) { this.flashT = 0.45; this.sparks.burst(L.at(this.x, this.y, 3), 12, L.px(160), L.px(4), 0xffd070, { life: 0.35 }); }
    this.wasReady = ready; this.flashT = Math.max(0, this.flashT - dt);
    const glow = this.flashT > 0 ? this.flashT * 1.6 : full || this.hot ? 0.35 + 0.2 * Math.sin(this.tt * 14) : this.down ? 0.25 : 0;
    this.faceMat.emissiveIntensity = 0.5 + glow; this.faceMat.color.setScalar(ready ? 1 : 0.62);
  }
  dispose() { disposeTree(this.root); }
}

// ---------------------------------------------------------------- the stick
export class SkinStick {
  root = new THREE.Group(); private knobG = new THREE.Group(); private baseMat: THREE.MeshLambertMaterial;
  constructor(private L: UiLayer, skin: SkinId) {
    const b = slab(skin, 0.08, stickFace(skin, false), skin !== 'bamboo', false); this.baseMat = b.faceMat; this.root.add(b.g);
    const k = slab(skin, 0.16, stickFace(skin, true), true, false); k.g.scale.setScalar(0.46); this.knobG.add(k.g); this.knobG.position.z = 0.1; this.root.add(this.knobG);
    L.scene.add(this.root);
  }
  /** s = the input's stick (origin and current thumb, CSS px); home / size = where and how big it rests */
  update(s: { id: number | null; ox: number; oy: number; x: number; y: number }, home: { x: number; y: number }, size: number) {
    const L = this.L, on = s.id !== null, ox = on ? s.ox : home.x, oy = on ? s.oy : home.y;
    L.at(ox, oy, 0, this.root.position); this.root.scale.setScalar(L.px(size));
    const dx = on ? s.x - s.ox : 0, dy = on ? s.y - s.oy : 0, d = Math.hypot(dx, dy), r = size * 0.32, k = d > r ? r / d : 1;
    this.knobG.position.set((dx * k) / size, (-dy * k) / size, 0.1);
    this.baseMat.color.setScalar(on ? 1 : 0.72);
  }
  dispose() { disposeTree(this.root); }
}

// ---------------------------------------------------------------- the health bar
export interface HpState { hp: number; maxHp: number }
export class SkinHp {
  root = new THREE.Group(); st: HpState = { hp: 100, maxHp: 100 }; private x = 30; private y = 40; private k = 1;
  private fill: THREE.Mesh | null = null; private lag: THREE.Mesh | null = null; private lagV = 1; private pieces: Array<{ m: THREE.Mesh; mat: THREE.MeshLambertMaterial; drop: number }> = [];
  private shakeT = 0; private flashT = 0; private healT = 0; readonly W: number;
  constructor(private L: UiLayer, private skin: SkinId, private sparks: UiSparks) {
    const pal = PALETTE[skin], box = (w: number, h: number, d: number, c: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(null, c));
    if (skin === 'lacquer') {
      this.W = 300;
      const frame = box(312, 26, 10, pal.body); frame.position.set(150, 0, 0); this.root.add(frame);
      const track = box(300, 14, 2, pal.barBack); track.position.set(150, 0, 5.2); this.root.add(track);
      this.lag = box(1, 14, 2, pal.barLag); this.lag.position.z = 5.6; this.root.add(this.lag);
      this.fill = box(1, 14, 2, pal.bar); this.fill.position.z = 6; this.root.add(this.fill);
      for (const x of [-8, 308]) { const cap = box(16, 38, 14, 0xc8962e); cap.position.set(x, 0, 2); this.root.add(cap); const inner = box(8, 26, 2, 0xb8302a); inner.position.set(x, 0, 9.2); this.root.add(inner); }
      for (let i = 1; i < 6; i++) { const stud = box(4, 4, 2, 0xc8962e); stud.position.set(i * 50, 11, 5.4); this.root.add(stud); }
    } else {
      // a row of bamboo slips bound by two cords / a row of lamellar plates on a red lace
      const n = 10, w = skin === 'bamboo' ? 18 : 22, h = skin === 'bamboo' ? 44 : 30, gap = skin === 'bamboo' ? 4 : 3;
      this.W = n * (w + gap);
      for (let i = 0; i < n; i++) {
        const mat = lam(null, skin === 'bamboo' ? 0xc9ad6a : 0x646a76), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), mat);
        m.position.set(i * (w + gap) + w / 2, 0, 0); this.root.add(m); this.pieces.push({ m, mat, drop: 0 });
      }
      if (skin === 'bamboo') for (const y of [-12, 12]) { const cord = box(this.W + 8, 3, 10, 0x4a2e16); cord.position.set(this.W / 2 - 2, y, 0.5); this.root.add(cord); }
      else { const lace = box(this.W + 4, 3, 10, 0xa8261f); lace.position.set(this.W / 2 - 1.5, 10, 0.5); this.root.add(lace); const lace2 = box(this.W + 4, 2, 10, 0x7a1814); lace2.position.set(this.W / 2 - 1.5, -11, 0.5); this.root.add(lace2); }
    }
    // a long bar: no turn toward the screen centre (that folds it away at the edge), just a slight tip back so its thickness shows
    this.root.userData.noTilt = true; this.root.rotation.set(-0.25, 0.2, 0);
    L.scene.add(this.root);
  }
  place(x: number, y: number, k: number) { this.x = x; this.y = y; this.k = k; }
  set(s: Partial<HpState>) { Object.assign(this.st, s); }
  hit(dmg: number, s?: Partial<HpState>) { if (s) this.set(s); this.shakeT = 0.3; this.flashT = 0.25; void dmg; }
  heal(s?: Partial<HpState>) { if (s) this.set(s); this.healT = 0.5; this.sparks.burst(this.L.at(this.x + this.W * this.k * 0.5, this.y, 6), 14, this.L.px(120), this.L.px(5), 0x7aff9a, { life: 0.6, up: this.L.px(140) }); cue('heal', 0.6); }
  /** where the number goes (CSS px, left-aligned) */
  textAt() { return { x: this.x + (this.W + 26) * this.k, y: this.y - 8 * this.k }; }
  barAt() { return { x: this.x + this.W * this.k / 2, y: this.y, h: (this.skin === 'bamboo' ? 44 : this.skin === 'iron' ? 30 : 14) * this.k }; }
  update(dt: number) {
    const L = this.L, f = Math.max(0, Math.min(1, this.st.hp / Math.max(1, this.st.maxHp)));
    this.shakeT = Math.max(0, this.shakeT - dt); this.flashT = Math.max(0, this.flashT - dt); this.healT = Math.max(0, this.healT - dt);
    const sx = this.shakeT > 0 ? Math.sin(this.shakeT * 90) * 4 * this.shakeT / 0.3 : 0;
    L.at(this.x + sx, this.y, 0, this.root.position); this.root.scale.setScalar(L.px(this.k));
    this.lagV = Math.max(f, this.lagV - dt * 0.6);
    if (this.fill && this.lag) {
      const W = this.W; this.fill.scale.x = Math.max(0.001, W * f); this.fill.position.x = (W * f) / 2; this.lag.scale.x = Math.max(0.001, W * this.lagV); this.lag.position.x = (W * this.lagV) / 2;
      (this.fill.material as THREE.MeshLambertMaterial).emissive.setHex(this.flashT > 0 ? 0xffffff : this.healT > 0 ? 0x2a6a2a : 0x000000); (this.fill.material as THREE.MeshLambertMaterial).emissiveIntensity = this.flashT > 0 ? this.flashT * 2 : this.healT > 0 ? 1 : 0;
    }
    const n = this.pieces.length;
    this.pieces.forEach((p, i) => {
      const v = Math.max(0, Math.min(1, f * n - i)), lost = v <= 0;
      p.drop += ((lost ? 1 : 0) - p.drop) * Math.min(1, dt * 8);
      p.m.position.y = -p.drop * 8; p.m.scale.y = lost ? 1 : 0.35 + 0.65 * v;
      const base = this.skin === 'bamboo' ? 0xc9ad6a : 0x646a76, dead = this.skin === 'bamboo' ? 0x4a3a22 : 0x2a2c32;
      p.mat.color.setHex(lost ? dead : base); p.mat.emissive.setHex(this.flashT > 0 && !lost ? 0xff4a3a : this.healT > 0 && !lost ? 0x3a8a3a : 0x000000); p.mat.emissiveIntensity = this.flashT > 0 || this.healT > 0 ? 0.6 : 0;
    });
  }
  dispose() { disposeTree(this.root); }
}

// ---------------------------------------------------------------- the banner (act-205: 4-tier frameless ink-wash & gold-hairline plane)
export class SkinBanner {
  private m: THREE.Mesh | null = null;
  private bannerTex: THREE.CanvasTexture | null = null;
  private t = 99;
  private hold = 0;
  private W = 1;
  private H = 1;
  private tier: BannerTier = 'toast';
  bottomY = 0;
  private title = '';
  private sub = '';
  private color?: string;
  private fontVer = -1;
  private unlisten: () => void;

  constructor(private L: UiLayer, private skin: SkinId, private bossOn: () => boolean = () => false) {
    this.unlisten = onBodyFontChange(() => { if (this.m) this.repaint(); });
  }

  private repaint() {
    const dpr = uiTexDpr(this.L, this.W || 480, this.H || 96);
    const f = bannerFace(this.skin, this.title, this.sub, this.color, this.tier, dpr);
    this.W = f.W;
    this.H = f.H;
    this.fontVer = BODY_FONT.version;
    freeCanvasTex(this.bannerTex);
    this.bannerTex = f.t;
    if (this.m) {
      const mat = this.m.material as THREE.MeshBasicMaterial;
      mat.map = f.t;
      mat.needsUpdate = true;
    }
  }

  show(title: string, sub = '', hold = 1.2, color?: string, tier?: BannerTier) {
    this.clear();
    this.title = title;
    this.sub = sub;
    this.color = color && this.skin !== 'bamboo' ? color : undefined;
    this.tier = tier ?? classifyBanner(title, sub, hold, color);
    const dpr = uiTexDpr(this.L, 520, 120);
    const f = bannerFace(this.skin, title, sub, this.color, this.tier, dpr);
    this.W = f.W;
    this.H = f.H;
    this.fontVer = BODY_FONT.version;
    this.bannerTex = f.t;
    const mat = new THREE.MeshBasicMaterial({
      map: f.t,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    this.m.userData.noTilt = true;
    this.m.renderOrder = 25;
    this.L.scene.add(this.m);
    this.t = 0;
    this.hold = hold * (this.tier === 'region' || this.tier === 'boss' ? 0.82 : 0.72);
  }

  hide() { this.hold = 0; this.t = 99; this.clear(); }

  private clear() {
    this.bottomY = 0;
    freeCanvasTex(this.bannerTex);
    this.bannerTex = null;
    if (this.m) {
      this.m.geometry.dispose();
      (this.m.material as THREE.Material).dispose();
      this.m.parent?.remove(this.m);
      this.m = null;
    }
  }

  update(dt: number) {
    if (!this.m) return;
    if (this.fontVer !== BODY_FONT.version) this.repaint();
    this.t += dt;
    const L = this.L;
    const inDur = this.tier === 'boss' ? 0.24 : this.tier === 'region' ? 0.28 : 0.18;
    const outDur = this.tier === 'region' ? 0.34 : 0.24;
    const inT = Math.min(1, this.t / inDur);
    const out = Math.max(0, (this.t - inDur - this.hold) / outDur);
    if (out >= 1) { this.clear(); return; }

    const easeIn = 1 - Math.pow(1 - inT, 3);
    const alpha = Math.min(1, easeIn) * (1 - out * out);

    const safe = uiSafeInsets(L.w, L.h);
    const safeSpanW = Math.max(240, L.w - safe.left - safe.topRight - 16);
    const cx = safe.left + (L.w - safe.left - safe.topRight) * 0.5;
    const baseScale = Math.min(L.h / 720, safeSpanW * 0.90 / Math.max(1, this.W));
    const stretchX = this.tier === 'boss' ? (0.92 + 0.08 * easeIn) : (0.96 + 0.04 * easeIn);
    const wpx = this.W * baseScale * stretchX;
    const hpx = this.H * baseScale;

    let cy: number;
    if (this.tier === 'boss') {
      // Lower-third cinematic sweep (never collides with top Boss HP bar or mobile touch controls!)
      const maxBot = L.h - Math.max(safe.bottom + 24, safe.compact ? L.h * 0.22 : L.h * 0.12);
      cy = Math.min(maxBot - hpx * 0.5, L.h * (safe.compact ? 0.65 : 0.72));
      this.bottomY = 0;
    } else {
      const bossPad = this.bossOn() ? L.h * 0.095 : 0;
      const top = Math.max(
        safe.top + (this.bossOn() ? 58 * (L.h / 720) : 10),
        L.h * (this.tier === 'region' ? 0.068 : this.tier === 'clear' ? 0.056 : 0.038) + bossPad,
      );
      const liftY = (1 - easeIn) * (this.tier === 'region' ? 12 : 16) + out * 14;
      cy = top + hpx * 0.5 - liftY;
      this.bottomY = top + hpx;
    }

    L.at(cx, cy, 4, this.m.position);
    this.m.scale.set(L.px(wpx, 4), L.px(hpx, 4), 1);
    this.m.visible = alpha > 0.01;
    (this.m.material as THREE.MeshBasicMaterial).opacity = alpha;
  }

  dispose() { this.clear(); this.unlisten(); }
}
