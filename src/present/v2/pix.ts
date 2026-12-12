// Pixel Chinese text for the v2 slice: the baked Fusion Pixel 12px bitmap font (ui/font.js) drawn into canvases, used by the 2D
// overlay (cards, plates, banners) and by world sprites (damage numbers, row titles). One font pixel = `scale` device pixels, so the
// glyphs stay square and crisp; an optional 1-pixel outline is drawn in the four axis directions only (no diagonals).
import * as THREE from 'three';
import FONT_DATA from '../../../ui/font.js';
import { OPT } from '../engine/perfOpts';
import { camera, scene } from '../engine/world';
import { liftLabel, type LabelBox, type LabelFrame } from '../act/combatLabels';
import { anim, ease, lerp } from '../engine/clock';
import { canvasOf } from '../hud/paint';
import { t, language, wrapWords } from '../act/i18n';

interface FontData { size: number; chars: string; adv: string; bits: string; advOff?: number }
interface Glyph { adv: number; rows: Uint8Array }

const F = FONT_DATA as FontData, SIZE = F.size || 12;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64(s: string) {
  s = s.replace(/[^A-Za-z0-9+/]/g, ''); const n = Math.floor(s.length * 3 / 4), out = new Uint8Array(n), T = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) T[B64.charCodeAt(i)] = i;
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const a = T[s.charCodeAt(i)], b = T[s.charCodeAt(i + 1)], c = i + 2 < s.length ? T[s.charCodeAt(i + 2)] : -1, d = i + 3 < s.length ? T[s.charCodeAt(i + 3)] : -1;
    const v = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    if (o < n) out[o++] = (v >> 16) & 255; if (c >= 0 && o < n) out[o++] = (v >> 8) & 255; if (d >= 0 && o < n) out[o++] = v & 255;
  }
  return out;
}
const BITS = b64(F.bits || '');
const MAP = new Map<number, { off: number; adv: number }>();
{ let off = 0, i = 0; for (const ch of F.chars) { const adv = (parseInt(F.adv[i], 16) + (F.advOff ?? 0)) || SIZE; MAP.set(ch.codePointAt(0)!, { off, adv }); off += adv * SIZE; i++; } }
const CACHE = new Map<number, Glyph>();
export const MISSING = new Set<string>();
/** hand-drawn replacements: Fusion Pixel's 12px 双 is two bold 2-px X's that read as 「XX」 (user 11-14); this one is 又又 in 1-px strokes, the left 又 a narrow 7 with its dot, the right one a full 又 */
const OVERRIDE: Record<number, string[]> = {
  0x53cc: ['............', '####..######', '...#.......#', '...#.......#', '...#.......#', '#..#..#...#.', '.#.#...#..#.', '..#.....##..', '.#.#....##..', '#...#..#..#.', '......#....#', '............'],
};
function glyph(cp: number): Glyph {
  let g = CACHE.get(cp); if (g) return g;
  const ov = SIZE === 12 ? OVERRIDE[cp] : undefined;   // (the hand-drawn 双 is a 12 px glyph; the 16 px font draws its own)
  if (ov) { const adv = ov[0].length, rows = new Uint8Array(adv * SIZE); ov.forEach((r, y) => { for (let x = 0; x < adv; x++) if (r[x] === '#') rows[y * adv + x] = 1; }); g = { adv, rows }; CACHE.set(cp, g); return g; }
  const m = MAP.get(cp);
  if (!m) {
    const wide = cp >= 0x2e80; const adv = cp === 32 ? 6 : wide ? 12 : 6, rows = new Uint8Array(adv * SIZE);
    if (cp !== 32) { MISSING.add(String.fromCodePoint(cp)); for (let y = 2; y < SIZE - 2; y++) for (let x = 1; x < adv - 1; x++) if (y === 2 || y === SIZE - 3 || x === 1 || x === adv - 2) rows[y * adv + x] = 1; }
    g = { adv, rows };
  } else {
    const rows = new Uint8Array(m.adv * SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < m.adv; x++) { const b = m.off + y * m.adv + x; if (BITS[b >> 3] & (128 >> (b & 7))) rows[y * m.adv + x] = 1; }
    g = { adv: m.adv, rows };
  }
  CACHE.set(cp, g); return g;
}

/** width of a line in font pixels */
export function pixW(text: string) { let w = 0; for (const ch of t(text)) w += glyph(ch.codePointAt(0)!).adv; return w; }
export const PIX_H = SIZE;

/** wrap text into lines no wider than maxW font pixels (CJK breaks anywhere, \n forces a break) */
export function pixWrap(text: string, maxW: number): string[] {
  if (language === 'en') return t(text).split('\n').flatMap(line => wrapWords(line, maxW, pixW));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '', w = 0;
    for (const ch of para) { const a = glyph(ch.codePointAt(0)!).adv; if (w + a > maxW && line) { out.push(line); line = ''; w = 0; if (ch === ' ') continue; } line += ch; w += a; }
    out.push(line);
  }
  return out;
}

export interface PixStyle { scale: number; color: string; outline?: string | null; align?: 'left' | 'center' | 'right' }
/** draw one line at (x, y) = top-left (or centre / right per align) in device px */
export function drawPix(g: CanvasRenderingContext2D, text: string, x: number, y: number, st: PixStyle) {
  text = t(text);
  const s = Math.max(1, Math.round(st.scale)), w = pixW(text) * s;
  let cx = st.align === 'center' ? x - w / 2 : st.align === 'right' ? x - w : x; cx = Math.round(cx); y = Math.round(y);
  const pass = (col: string, dx: number, dy: number) => {
    g.fillStyle = col; let px = cx;
    for (const ch of text) {
      const gl = glyph(ch.codePointAt(0)!);
      for (let r = 0; r < SIZE; r++) { let run = -1; for (let c = 0; c <= gl.adv; c++) { const on = c < gl.adv && gl.rows[r * gl.adv + c]; if (on && run < 0) run = c; else if (!on && run >= 0) { g.fillRect(px + run * s + dx, y + r * s + dy, (c - run) * s, s); run = -1; } } }
      px += gl.adv * s;
    }
  };
  if (st.outline) for (const [dx, dy] of [[-s, 0], [s, 0], [0, -s], [0, s]]) pass(st.outline, dx, dy);
  pass(st.color, 0, 0);
  return w;
}

// ---------------------------------------------------------------- world sprites (damage numbers, titles)
type SpriteStyle = { color?: string; outline?: string; h?: number; bg?: string };
const glyphTextures = new Map<string, THREE.CanvasTexture>();
// Evict even if a live number still holds its texture: the sprite releases its own reference when it fades.
const users = new WeakMap<THREE.Texture, number>();
const retained = new WeakSet<THREE.Texture>();
function paintSprite(text: string, o: SpriteStyle) {
  const pad = o.bg ? 4 : 1, w = pixW(text) + pad * 2, h = SIZE + pad * 2, { c, g } = canvasOf(w, h);
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(1, 0, w - 2, h); g.fillRect(0, 1, w, h - 2); }
  drawPix(g, text, pad, pad, { scale: 1, color: o.color ?? '#fff6d8', outline: o.bg ? null : o.outline ?? '#1a0e16' });
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  return tex;
}
export function pixSprite(text: string, o: SpriteStyle = {}) {
  // Repeated damage values have identical canvas pixels. Height only changes the mesh.
  const key = JSON.stringify([text, o.color, o.outline, o.bg]);
  let tex = OPT.dirtyUploads ? glyphTextures.get(key) : undefined;
  if (!tex) {
    tex = paintSprite(text, o);
    if (OPT.dirtyUploads) {
      glyphTextures.set(key, tex); retained.add(tex);
      if (glyphTextures.size > 64) {
        const oldest = glyphTextures.keys().next().value!, prev = glyphTextures.get(oldest)!;
        glyphTextures.delete(oldest); retained.delete(prev);
        if (!users.get(prev)) prev.dispose();
      }
    }
  }
  users.set(tex, (users.get(tex) ?? 0) + 1);
  const { width: w, height: h } = tex.image as HTMLCanvasElement;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const sp = new THREE.Sprite(mat), H = o.h ?? 0.55; sp.scale.set(H * w / h, H, 1); sp.renderOrder = 20; sp.userData.base = sp.scale.clone();
  scene.add(sp); return sp;
}
const ACTIVE_POPS = new Set<THREE.Sprite>();
const popView = new THREE.Vector3();
/** Shift only the billboard pivot, leaving combat positions, animation and shot anchors intact. */
export function layoutCombatPops(occupied: LabelBox[], frame: LabelFrame, dt: number, enabled: boolean) {
  const { width, height } = frame;
  for (const s of ACTIVE_POPS) {
    if (!enabled || !s.visible || s.material.opacity < 0.12) {
      if (!enabled) { s.center.set(0.5, 0.5); s.userData.lift = 0; }
      continue;
    }
    const p = popView.copy(s.position).applyMatrix4(camera.matrixWorldInverse);
    if (p.z >= -camera.near) continue;
    const px = -0.5 * height * camera.projectionMatrix.elements[5] / p.z;
    p.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
    const h = s.scale.y * px, w = s.scale.x * px;
    const x = (1 + p.x) * width * 0.5;
    const box = { x, y: (1 - p.y) * height * 0.5, halfW: w / 2, halfH: h / 2 };
    const lift = liftLabel(box, occupied, s.userData.lift ?? 0, dt, Math.min(height * 0.20, 3.2 * px), 5, frame);
    s.center.set(0.5 - (box.x - x) / Math.max(1, w), 0.5 - lift / Math.max(1, h));
    s.userData.lift = lift;
  }
}
export function setPopsVisible(vis: boolean) { for (const s of ACTIVE_POPS) s.visible = vis; }
export function dropSprite(s: THREE.Sprite) {
  ACTIVE_POPS.delete(s);
  scene.remove(s); const tex = s.material.map;
  if (tex) { const n = Math.max(0, (users.get(tex) ?? 1) - 1); users.set(tex, n); if (!n && !retained.has(tex)) tex.dispose(); }
  s.material.dispose();
}
export type PopTier = 'dot' | 'normal' | 'heavy' | 'crit' | 'highlight' | 'warn';
export type PopSlash = 'gold' | 'white' | 'blood' | 'frost' | 'none';

interface LivePop { x: number; y: number; z: number; t0: number }
const LIVE_POPS: LivePop[] = [];
let popSeq = 0;

/** Crisp pixel-art renderer using the project's baked 长坂点宋 16 (ChangBanDianSong-16) 1-bit bitmap glyphs.
 *  Supports 8-neighbor ink outline, hard integer-pixel drop extrusion, and authentic 2-tone pixel-row shading
 *  (zero smooth vector gradients, zero slanted anime fonts). */
export function drawPixBold(
  g: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  scale: number,
  o: {
    topCol: string;
    botCol?: string;
    outline: string;
    shadowCol?: string;
    shadowDepth?: number;
    eightWay?: boolean;
    slant?: number;
    letterGap?: number;
  },
) {
  const loc = t(text);
  const s = Math.max(1, Math.round(scale));
  const gap = o.letterGap ?? 0;
  const totalW = (pixW(loc) + (gap ? Math.max(0, Array.from(loc).length - 1) * gap : 0)) * s;
  const x0 = Math.round(cx - totalW / 2);
  const y0 = Math.round(cy - (SIZE * s) / 2);
  const splitRow = Math.floor(SIZE * 0.48);
  const slant = o.slant ?? 0;

  const stamp = (col: string, dx: number, dy: number, rowMin = 0, rowMax = SIZE) => {
    g.fillStyle = col;
    let px = x0;
    for (const ch of loc) {
      const gl = glyph(ch.codePointAt(0)!);
      for (let r = rowMin; r < rowMax; r++) {
        // Pure integer-pixel stepped italic shear (stays 100% crisp on NearestFilter grid)
        const sx = slant ? Math.round(((SIZE - 1) * 0.5 - r) * slant) * s : 0;
        let run = -1;
        for (let c = 0; c <= gl.adv; c++) {
          const on = c < gl.adv && gl.rows[r * gl.adv + c];
          if (on && run < 0) run = c;
          else if (!on && run >= 0) {
            g.fillRect(px + run * s + dx + sx, y0 + r * s + dy, (c - run) * s, s);
            run = -1;
          }
        }
      }
      px += (gl.adv + gap) * s;
    }
  };

  // 1. Hard integer-pixel drop shadow / lacquer bevel extrusion
  const depth = o.shadowDepth ?? 1;
  if (o.shadowCol && depth > 0) {
    for (let d = depth; d >= 1; d--) {
      stamp(o.shadowCol, d * s, d * s);
      if (o.eightWay) stamp('#0a0406', (d + 1) * s, (d + 1) * s);
    }
  }
  // 2. Crisp 4-way or 8-way 1-cell ink outline
  const dirs = o.eightWay
    ? [[-s, 0], [s, 0], [0, -s], [0, s], [-s, -s], [s, -s], [-s, s], [s, s]]
    : [[-s, 0], [s, 0], [0, -s], [0, s]];
  for (const [dx, dy] of dirs) stamp(o.outline, dx, dy);
  // 3. Crisp 2-tone pixel-row fill (classic Han woodblock / retro pixel shading)
  if (o.botCol && o.botCol !== o.topCol) {
    stamp(o.topCol, 0, 0, 0, splitRow);
    stamp(o.botCol, 0, 0, splitRow, SIZE);
  } else {
    stamp(o.topCol, 0, 0);
  }
}

/** Paint a pure pixel-stepped Han ink-brush horizontal bar behind status callouts (破势 / 见切 / 血爆 / 霜爆). */
function drawPixInkBand(g: CanvasRenderingContext2D, w: number, h: number, s: number, slashKind: PopSlash) {
  if (slashKind === 'none') return;
  const cy = Math.floor(h / 2 / s) * s;
  const inkBg = slashKind === 'blood' ? '#2c080a' : slashKind === 'frost' ? '#0a1e2a' : '#16110d';
  const rimCol = slashKind === 'blood' ? '#c82a22' : slashKind === 'frost' ? '#58c4e4' : slashKind === 'white' ? '#f6ecd0' : '#c89a44';
  const hiCol = slashKind === 'blood' ? '#ff6c5c' : slashKind === 'frost' ? '#baf2ff' : '#fff0b8';
  // Stepped tapered sumi-ink band (pure horizontal pixel rectangles, zero anime diagonal slash)
  const padL = s * 3, padR = s * 3;
  const coreY = cy - s * 5, coreH = s * 10;
  g.fillStyle = inkBg;
  g.fillRect(padL, coreY, w - padL - padR, coreH);
  g.fillRect(s * 2, coreY + s, w - s * 4, coreH - s * 2);
  g.fillRect(s, coreY + s * 2, w - s * 2, coreH - s * 4);
  // Crisp 1-cell antique-gold / cinnabar / frost accent hairline top & bottom + pixel specks
  g.fillStyle = rimCol;
  g.fillRect(padL + s, coreY, w - (padL + s) * 2, s);
  g.fillRect(padL + s, coreY + coreH - s, w - (padL + s) * 2, s);
  g.fillStyle = hiCol;
  g.fillRect(s * 2, coreY + s * 3, s, s);
  g.fillRect(w - s * 3, coreY + coreH - s * 4, s, s);
  g.fillRect(s * 4, coreY - s, s, s);
  g.fillRect(w - s * 5, coreY + coreH, s, s);
}

/** Paint a pure pixel-stepped horizontal blade gleam behind crit numbers (zero smooth diagonal vector glow). */
function drawPixBladeGleam(g: CanvasRenderingContext2D, w: number, h: number, s: number) {
  const cy = Math.floor(h / 2 / s) * s;
  // Crisp pixel-stepped slight-angle blade cut (pure fillRect steps)
  const steps = Math.max(8, Math.floor((w - s * 4) / (s * 3)));
  for (let i = 0; i < steps; i++) {
    const t0 = i / Math.max(1, steps - 1);
    const x = s * 2 + Math.round(t0 * (w - s * 6));
    const y = cy + Math.round((0.5 - t0) * 12) * s;
    const thick = (i > 1 && i < steps - 2) ? s * 2 : s;
    g.fillStyle = '#1a0a06';
    g.fillRect(x, y - s, s * 3, thick + s * 2);
    g.fillStyle = (i > 2 && i < steps - 3) ? '#fff4be' : '#d89e3c';
    g.fillRect(x, y, s * 3, thick);
  }
  // Stepped corner pixel sparks
  g.fillStyle = '#ffe892';
  g.fillRect(s * 2, s * 3, s, s);
  g.fillRect(w - s * 3, h - s * 4, s, s);
  g.fillStyle = '#d43628';
  g.fillRect(w - s * 4, s * 2, s, s);
  g.fillRect(s * 3, h - s * 3, s, s);
}

/** act-214: 4-tier Han-wuxia pixel combat floating text rendered strictly in the project's
 *  baked 长坂点宋 16 (ChangBanDianSong-16) bold pixel Song font with NearestFilter. */
export function popPix(
  text: string,
  at: THREE.Vector3,
  o: {
    color?: string; outline?: string; h?: number; life?: number; rise?: number;
    big?: boolean; tier?: PopTier; accent?: string; dirX?: number; seal?: boolean; slash?: PopSlash;
  } = {},
) {
  const tier: PopTier = o.tier ?? (o.big ? 'crit' : 'normal');
  const now = performance.now() / 1000;
  for (let i = LIVE_POPS.length - 1; i >= 0; i--) {
    if (now - LIVE_POPS[i].t0 > 0.42) LIVE_POPS.splice(i, 1);
  }
  let near = 0;
  for (const p of LIVE_POPS) {
    if (Math.hypot(p.x - at.x, p.z - at.z) < 1.35 && Math.abs(p.y - at.y) < 1.25) near++;
  }
  const slot = near, seq = ++popSeq;
  const sideSign = o.dirX != null && Math.abs(o.dirX) > 0.12 ? (o.dirX >= 0 ? 1 : -1) : (((slot + seq) & 1) ? 1 : -1);
  const spreadX = tier === 'warn'
    ? 0
    : tier === 'highlight'
      ? (slot > 0 ? sideSign * (0.34 + Math.min(2, slot) * 0.28) : 0)
      : tier === 'dot'
        ? sideSign * (0.48 + (slot % 3) * 0.24)
        : (slot > 0 ? sideSign * (0.34 + ((slot - 1) % 3) * 0.26) : sideSign * 0.18);
  const spreadY = tier === 'warn'
    ? 0
    : tier === 'highlight'
      ? 0.56 + Math.min(2, slot) * 0.36
      : tier === 'crit'
        ? 0.28 + Math.min(3, slot) * 0.30
        : tier === 'heavy'
          ? 0.18 + Math.min(3, slot) * 0.26
          : tier === 'dot'
            ? -0.02 + (slot % 3) * 0.18
            : Math.min(4, slot) * 0.24;

  const hBase = o.h ?? (
    tier === 'highlight' ? (o.seal ? 1.24 : 1.06)
      : tier === 'crit' ? 1.08
        : tier === 'heavy' ? 0.80
          : tier === 'warn' ? 0.48
            : tier === 'dot' ? 0.44
              : 0.62
  );
  const color = o.color ?? (
    tier === 'highlight' ? '#fff4cc'
      : tier === 'crit' ? '#ffe682'
        : tier === 'heavy' ? '#ffbe52'
          : tier === 'warn' ? '#ffe6dc'
            : tier === 'dot' ? '#e8d0c0'
              : '#fff8e8'
  );
  const outline = o.outline ?? '#12080a';

  const makePixSprite = (c: HTMLCanvasElement, hWorld: number, order: number) => {
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(hWorld * c.width / c.height, hWorld, 1);
    sp.renderOrder = order;
    sp.userData.base = sp.scale.clone();
    scene.add(sp);
    return sp;
  };

  let s: THREE.Sprite;
  const tw = pixW(text);
  if (tier === 'warn') {
    // Compact crisp pixel-edged dark-lacquer micro-tag beside Liu Bai (气竭 / 空匣) in 长坂点宋 16
    const sc = 2, padX = sc * 5, padY = sc * 3;
    const w = tw * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    g.fillStyle = '#0c0406'; g.fillRect(sc, 0, w - sc * 2, hh); g.fillRect(0, sc, w, hh - sc * 2);
    g.fillStyle = o.accent ?? '#c43028'; g.fillRect(sc, sc, w - sc * 2, hh - sc * 2);
    g.fillStyle = '#22080a'; g.fillRect(sc * 2, sc * 2, w - sc * 4, hh - sc * 4);
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol: '#fff4ec', botCol: '#f2cfc2', outline: '#120406', shadowCol: '#090204', shadowDepth: 1 });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 28);
  } else if (tier === 'highlight' && o.seal) {
    // Fierce, high-impact carved Han vermilion seal chop (斩) in oversized pixel-italic 长坂点宋 16:
    // sheared dynamic cinnabar stamp, blade-cleaved diagonal cut across the chop, chipped pixel corners & ink splatter!
    const sc = 4;
    const bodySz = Math.max(tw, SIZE) * sc + sc * 7;
    const padX = sc * 7, padY = sc * 5;
    const w = bodySz + padX * 2, hh = bodySz + padY * 2;
    const { c, g } = canvasOf(w, hh);
    const x0 = padX, y0 = padY;
    // 1. Dynamic sheared pixel-stepped cinnabar seal body (leans forward with the blade's momentum!)
    const sealRows = Math.floor(bodySz / sc);
    for (let r = 0; r < sealRows; r++) {
      const sx = Math.round(((sealRows - 1) * 0.5 - r) * 0.14) * sc;
      const ry = y0 + r * sc;
      // Heavy sumi-ink outer shadow/border
      g.fillStyle = '#0e0304';
      g.fillRect(x0 + sx - sc, ry, bodySz + sc * 3, sc);
      if (r === 0 || r === sealRows - 1) {
        g.fillRect(x0 + sx, ry + (r === 0 ? -sc : sc), bodySz + sc, sc);
      }
      // Deep vermilion fill (darker lacquer toward bottom for carved weight)
      g.fillStyle = r < sealRows * 0.55 ? '#c6221a' : '#9c1612';
      g.fillRect(x0 + sx, ry, bodySz, sc);
      // Bold carved inner rim with jagged weathered chips
      if (r === 1 || r === sealRows - 2) {
        g.fillStyle = '#f5b8a4';
        g.fillRect(x0 + sx + sc, ry, bodySz - sc * 2, sc);
      } else if (r > 1 && r < sealRows - 2) {
        g.fillStyle = '#f5b8a4';
        if (r !== 4 && r !== sealRows - 6) g.fillRect(x0 + sx + sc, ry, sc, sc);
        if (r !== 6 && r !== sealRows - 4) g.fillRect(x0 + sx + bodySz - sc * 2, ry, sc, sc);
      }
    }
    // 2. Razor pixel-stepped diagonal blade-cleave flash slicing clean through the seal!
    const cutSteps = Math.max(10, Math.floor((w - sc * 2) / (sc * 2)));
    for (let i = 0; i < cutSteps; i++) {
      const t0 = i / Math.max(1, cutSteps - 1);
      const cx0 = sc + Math.round(t0 * (w - sc * 4));
      const cy0 = Math.round(hh * 0.78 - t0 * hh * 0.56);
      const cySnap = Math.floor(cy0 / sc) * sc;
      const thick = (i > 2 && i < cutSteps - 3) ? sc * 2 : sc;
      g.fillStyle = '#120304';
      g.fillRect(cx0, cySnap - sc, sc * 2, thick + sc * 2);
      g.fillStyle = (i > 3 && i < cutSteps - 4) ? '#fff8d4' : '#ff563e';
      g.fillRect(cx0, cySnap, sc * 2, thick);
    }
    // 3. Flying cinnabar & gold pixel splatter bursts along the slash trajectory
    g.fillStyle = '#ff4a36';
    g.fillRect(sc * 2, hh - sc * 5, sc * 2, sc); g.fillRect(sc * 4, hh - sc * 3, sc, sc);
    g.fillRect(w - sc * 4, sc * 3, sc * 2, sc); g.fillRect(w - sc * 3, sc * 6, sc, sc);
    g.fillStyle = '#ffe89c';
    g.fillRect(w - sc * 5, sc * 2, sc, sc); g.fillRect(sc * 3, hh - sc * 6, sc, sc);
    // 4. Oversized fierce pixel-italic 斩 bursting cleanly out of the seal with heavy 2-cell ink depth!
    drawPixBold(g, text, w / 2, hh / 2, sc, {
      topCol: '#ffffff',
      botCol: '#ffe0c4',
      outline: '#160304',
      shadowCol: '#480808',
      shadowDepth: 2,
      eightWay: true,
      slant: 0.28,
    });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 29);
  } else if (tier === 'highlight') {
    // Let neighbouring 16px ideographs keep separate ink contours even at minimum pixel density.
    const sc = 3, padX = sc * 9, padY = sc * 4;
    const letterGap = language === 'en' ? 0 : 2;
    const w = (tw + Math.max(0, Array.from(t(text)).length - 1) * letterGap) * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    const slashKind: PopSlash = o.slash ?? (o.accent === '#ff3a2c' || o.accent === '#ff2e22' ? 'blood' : o.accent === '#6cb8d4' ? 'frost' : 'gold');
    drawPixInkBand(g, w, hh, sc, slashKind);
    const topCol = slashKind === 'blood' ? '#fff4ee' : slashKind === 'frost' ? '#ffffff' : '#fffce8';
    const botCol = slashKind === 'blood' ? '#ff9684' : slashKind === 'frost' ? '#8ce8ff' : slashKind === 'white' ? '#ffe49c' : '#e8b64c';
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol, botCol, outline: '#120608', shadowCol: '#090305', shadowDepth: 1, eightWay: true, slant: 0.10, letterGap });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 27);
  } else if (tier === 'crit') {
    // Commanding pixel-italic 长坂点宋 16 gold-on-vermilion crit digits + pure pixel-stepped blade gleam
    const sc = 3, padX = sc * 10, padY = sc * 5;
    const w = tw * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    drawPixBladeGleam(g, w, hh, sc);
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol: '#fff8c4', botCol: '#f0a638', outline: '#160606', shadowCol: '#9e1c18', shadowDepth: 2, eightWay: true, slant: 0.25 });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 26);
  } else if (tier === 'heavy') {
    // Bold pixel-italic 长坂点宋 16 antique bronze-gold heavy digits + corner 1-cell pixel sparks
    const sc = 3, padX = sc * 7, padY = sc * 4;
    const w = tw * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    g.fillStyle = '#fff2b0'; g.fillRect(sc * 2, sc * 2, sc, sc); g.fillRect(w - sc * 3, sc * 3, sc, sc);
    g.fillStyle = '#d97828'; g.fillRect(w - sc * 3, hh - sc * 3, sc, sc);
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol: '#fff0b2', botCol: '#e89634', outline: '#140808', shadowCol: '#38120a', shadowDepth: 1, eightWay: true, slant: 0.22 });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 24);
  } else if (tier === 'normal') {
    // Crisp pixel-italic 长坂点宋 16 ivory-parchment damage digits with sharp 1-cell ink outline + drop weight
    const sc = 2, padX = sc * 5, padY = sc * 3;
    const w = tw * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol: '#ffffff', botCol: '#ece2cc', outline, shadowCol: '#0c0608', shadowDepth: 1, eightWay: true, slant: 0.20 });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 22);
  } else {
    // Compact pixel-italic 长坂点宋 16 dot / dart / echo digits
    const sc = 2, padX = sc * 4, padY = sc * 2;
    const w = tw * sc + padX * 2, hh = SIZE * sc + padY * 2;
    const { c, g } = canvasOf(w, hh);
    drawPixBold(g, text, w / 2, hh / 2, sc, { topCol: color, outline, shadowCol: '#0a0508', shadowDepth: 1, slant: 0.18 });
    s = makePixSprite(c as HTMLCanvasElement, hBase, 20);
  }

  const startPos = at.clone().add(new THREE.Vector3(spreadX, spreadY, 0));
  s.position.copy(startPos);
  ACTIVE_POPS.add(s);
  if (tier !== 'warn') LIVE_POPS.push({ x: at.x, y: at.y, z: at.z, t0: now });

  const b = (s.userData.base as THREE.Vector3).clone(), mat = s.material as THREE.SpriteMaterial;
  const life = o.life ?? (
    tier === 'highlight' ? 1.15
      : tier === 'crit' ? 1.06
        : tier === 'heavy' ? 0.90
          : tier === 'warn' ? 0.80
            : tier === 'dot' ? 0.62
              : 0.78
  );
  const rise = o.rise ?? (
    tier === 'highlight' ? 0.72
      : tier === 'crit' ? 0.86
        : tier === 'heavy' ? 0.80
          : tier === 'warn' ? 0.36
            : tier === 'dot' ? 0.48
              : 0.72
  );
  const driftX = tier === 'warn'
    ? 0
    : tier === 'dot'
      ? sideSign * 0.44
      : tier === 'normal'
        ? sideSign * 0.62
        : tier === 'heavy'
          ? sideSign * 0.36
          : tier === 'crit'
            ? sideSign * 0.18
            : 0;
  anim(life, k => {
    const lift = ease.outCubic(k);
    if (tier === 'normal' || tier === 'dot') {
      const arcY = rise * (1.30 * k - 0.54 * k * k);
      s.position.set(startPos.x + driftX * lift, startPos.y + arcY, startPos.z);
    } else if (tier === 'warn') {
      const jolt = k < 0.35 ? Math.sin(k * 52) * (1 - k / 0.35) * 0.14 : 0;
      s.position.set(startPos.x + jolt, startPos.y + rise * lift, startPos.z);
    } else if (tier === 'highlight' && o.seal) {
      // Heavy stamp-slam impact jolt on the first 0.22s, then settles firmly like a stamped ink chop
      const jolt = k < 0.22 ? Math.sin(k * 78) * (1 - k / 0.22) * 0.14 : 0;
      const hang = k < 0.36 ? 0 : ease.outCubic((k - 0.36) / 0.64);
      s.position.set(startPos.x + jolt, startPos.y + rise * 0.55 * hang, startPos.z);
    } else if (tier === 'crit' || tier === 'highlight') {
      const hang = k < 0.28 ? 0.10 * (k / 0.28) : 0.10 + 0.90 * ease.outCubic((k - 0.28) / 0.72);
      s.position.set(startPos.x + driftX * hang, startPos.y + rise * hang, startPos.z);
    } else {
      s.position.set(startPos.x + driftX * lift, startPos.y + rise * lift, startPos.z);
    }
    let sc = 1;
    if (tier === 'highlight' && o.seal) {
      // Explosive slam-down stamp curve (2.15 -> 0.88 -> 1.08 -> 1.0)
      sc = k < 0.08 ? lerp(2.15, 0.88, ease.outCubic(k / 0.08))
        : k < 0.17 ? lerp(0.88, 1.08, (k - 0.08) / 0.09)
          : k < 0.26 ? lerp(1.08, 1.0, (k - 0.17) / 0.09)
            : 1.0;
    } else if (tier === 'highlight') {
      sc = k < 0.10 ? lerp(0.42, 1.44, k / 0.10) : k < 0.22 ? lerp(1.44, 0.98, (k - 0.10) / 0.12) : k < 0.32 ? lerp(0.98, 1.04, (k - 0.22) / 0.10) : 1.0;
    } else if (tier === 'crit') {
      sc = k < 0.09 ? lerp(0.32, 1.52, k / 0.09) : k < 0.20 ? lerp(1.52, 0.96, (k - 0.09) / 0.11) : k < 0.30 ? lerp(0.96, 1.05, (k - 0.20) / 0.10) : 1.0;
    } else if (tier === 'heavy') {
      sc = k < 0.10 ? lerp(0.54, 1.28, k / 0.10) : lerp(1.28, 1.0, Math.min(1, (k - 0.10) / 0.16));
    } else if (tier === 'warn') {
      sc = k < 0.12 ? lerp(0.76, 1.12, k / 0.12) : lerp(1.12, 1.0, Math.min(1, (k - 0.12) / 0.14));
    } else {
      sc = k < 0.09 ? lerp(0.72, 1.14, k / 0.09) : lerp(1.14, 1.0, Math.min(1, (k - 0.09) / 0.14));
    }
    s.scale.set(b.x * sc, b.y * sc, 1);
    const fadeAt = tier === 'highlight' ? 0.74 : tier === 'crit' ? 0.72 : tier === 'warn' ? 0.66 : 0.62;
    mat.opacity = k > fadeAt ? Math.max(0, 1 - (k - fadeAt) / (1 - fadeAt)) : 1;
  }, () => dropSprite(s));
  return s;
}
