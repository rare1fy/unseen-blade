// Full-resolution pixel numerals for the UI layer: numbers stay crisp on top of the 3× art buffer (COMMON: text is drawn at full
// resolution after the frame). A tiny 4×5 font (digits + - / x %), drawn into canvas planes in an orthographic overlay scene.
import * as THREE from 'three';
import { CAPS, OPT } from '../engine/perfOpts';
import { TextBatch } from './textBatch';
import { makeCanvas, recycleCanvas } from '../../platform/index';
import { BODY_FONT, bodyText, bodyW } from './bodyFont';
import { drawPix, drawPixBold, pixW, PIX_H } from '../v2/pix';

/** Runtime toggle for unified ChangBanDianSong-16 combat HUD typography (default true; switchable via `__dh.hudFont(bool)`). */
export const HUD_FONT = { unified: false };

const F: Record<string, string[]> = {
  '0': ['.##.', '#..#', '#..#', '#..#', '.##.'], '1': ['.##.', '###.', '.##.', '.##.', '####'], '2': ['###.', '...#', '.##.', '#...', '####'],
  '3': ['###.', '...#', '.##.', '...#', '###.'], '4': ['#..#', '#..#', '####', '...#', '...#'], '5': ['####', '#...', '###.', '...#', '###.'],
  '6': ['.##.', '#...', '###.', '#..#', '.##.'], '7': ['####', '...#', '..#.', '.#..', '.#..'], '8': ['.##.', '#..#', '.##.', '#..#', '.##.'],
  '9': ['.##.', '#..#', '.###', '...#', '.##.'], '+': ['....', '.#..', '###.', '.#..', '....'], '-': ['....', '....', '###.', '....', '....'],
  '/': ['...#', '..#.', '.#..', '#...', '....'], 'x': ['....', '#.#.', '.#..', '#.#.', '....'], '%': ['#..#', '..#.', '.#..', '#..#', '....'], ' ': ['..', '..', '..', '..', '..'],
};
const glyph = (ch: string) => F[ch] || F[' '];
export function textCells(t: string) { let w = 0; for (const ch of t) w += glyph(ch)[0].length + 1; return { w: Math.max(0, w - 1), h: 5 }; }

/** pix: the game's 12 px pixel font (Chinese too), outlined one font pixel all round; the value is device px per font pixel (an
 *  integer, so the pixels stay square) — act-34 (用户：「下面的技能说明文字太小了，应该用像素带描边的文字」) */
export interface TextSpec { text: string; x: number; y: number; cell?: number; bodyPx?: number; pix?: number; bold?: boolean; botCol?: string; slant?: number; color?: string; outline?: string; align?: 'left' | 'center' | 'right'; alpha?: number; scale?: number; visible?: boolean }

class Label {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; tex: THREE.CanvasTexture | null = null; key = ''; w = 1; h = 1;
  constructor(scene: THREE.Scene) {
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat); this.mesh.renderOrder = 50; scene.add(this.mesh);
  }
  set(s: TextSpec, dpr: number) {
    const cell = s.cell ?? 3, col = s.color ?? '#fff6e2', ol = s.outline ?? '#140c10', key = `${s.text}|${cell}|${s.bodyPx}|${s.pix}|${s.bold ? 1 : 0}|${s.botCol ?? ''}|${s.slant ?? 0}|${BODY_FONT.version}|${col}|${ol}|${dpr}`;
    if (key !== this.key) {
      this.key = key; const m = textCells(s.text), k = Math.max(1, Math.round(cell * dpr)), pk = Math.max(1, Math.round(s.pix ?? 1));
      const slantPad = s.pix && s.bold && s.slant ? Math.ceil(Math.abs(s.slant) * PIX_H * 0.55) * pk : 0;
      const pad = s.pix ? (s.bold ? pk * 2 : pk) : s.bodyPx ? Math.ceil(2 * dpr) : k;
      const W = s.pix ? pixW(s.text) * pk + pad * 2 + slantPad * 2 : s.bodyPx ? Math.ceil(bodyW(s.text, s.bodyPx * dpr)) + pad * 2 : m.w * k + pad * 2;
      const H = s.pix ? PIX_H * pk + pad * 2 : s.bodyPx ? Math.ceil(s.bodyPx * dpr * 1.35) + pad * 2 : m.h * k + pad * 2;
      const c = makeCanvas(Math.max(1, W), Math.max(1, H)), g = c.getContext('2d') as CanvasRenderingContext2D;
      g.imageSmoothingEnabled = false;
      const draw = (fill: string, grow: number) => { g.fillStyle = fill; let cx = pad; for (const ch of s.text) { const gl = glyph(ch); gl.forEach((row, r) => [...row].forEach((b, i) => { if (b === '#') g.fillRect(cx + i * k - grow, pad + r * k - grow, k + grow * 2, k + grow * 2); })); cx += (gl[0].length + 1) * k; } };
      if (s.pix && s.bold) drawPixBold(g, s.text, W / 2, H / 2, pk, { topCol: col, botCol: s.botCol ?? col, outline: ol, shadowCol: '#090507', shadowDepth: 1, eightWay: false, slant: s.slant ?? 0 });
      else if (s.pix) drawPix(g, s.text, pad, pad, { scale: pk, color: col, outline: ol, align: 'left' });
      else if (s.bodyPx) bodyText(g, s.text, pad, pad, s.bodyPx * dpr, col, 'left', ol);
      else { draw(ol, Math.max(1, Math.round(k * 0.5))); draw(col, 0); }
      g.fillStyle = 'rgba(0,0,0,0.22)'; // a 1-device-px lower shade on each cell gives the digits weight
      if (this.tex) { const oldImg = (this.tex as { image?: unknown }).image; (this.tex as { image?: unknown }).image = null; this.tex.dispose(); if (oldImg) recycleCanvas(oldImg); }
      this.tex = new THREE.CanvasTexture(c as HTMLCanvasElement); this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.magFilter = THREE.NearestFilter; this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false;
      this.mat.map = this.tex; this.mat.needsUpdate = true; this.w = W / dpr; this.h = H / dpr;
    }
    const sc = s.scale ?? 1, w = this.w * sc, h = this.h * sc, ax = s.align === 'left' ? 0 : s.align === 'right' ? -w : -w / 2;
    this.mesh.scale.set(w, h, 1); this.mesh.position.set(Math.round(s.x + ax) + w / 2, -(Math.round(s.y - h / 2) + h / 2), 0);
    this.mat.opacity = s.alpha ?? 1; this.mesh.visible = s.visible !== false && (s.alpha ?? 1) > 0.01 && !!s.text;
  }
}

/** the pixel digits (4×5, outlined) on a canvas, k device px per cell — for a number that lives on a 3D piece (act-34: the HP
 *  number tilts with its bar) */
export function digitsCanvas(text: string, k: number, col = '#fff6e2', ol = '#140c10') {
  const m = textCells(text), pad = k, W = m.w * k + pad * 2, H = m.h * k + pad * 2;
  const c = makeCanvas(Math.max(1, W), Math.max(1, H)), g = c.getContext('2d') as CanvasRenderingContext2D;
  const draw = (fill: string, grow: number) => { g.fillStyle = fill; let cx = pad; for (const ch of text) { const gl = glyph(ch); gl.forEach((row, r) => [...row].forEach((b, i) => { if (b === '#') g.fillRect(cx + i * k - grow, pad + r * k - grow, k + grow * 2, k + grow * 2); })); cx += (gl[0].length + 1) * k; } };
  draw(ol, Math.max(1, Math.round(k * 0.5))); draw(col, 0);
  return { c, w: W, h: H };
}
/** ChangBanDianSong-16 pixel numerals/text on a canvas for 3D HUD bars (IronHp health & purse counters). */
export function pixDigitsCanvas(text: string, scale: number, topCol = '#fff6e0', botCol = '#e6cea0', ol = '#1a0c0e') {
  const s = Math.max(1, Math.round(scale)), pad = s * 2;
  const W = pixW(text) * s + pad * 2, H = PIX_H * s + pad * 2;
  const c = makeCanvas(Math.max(1, W), Math.max(1, H)), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  drawPixBold(g, text, W / 2, H / 2, s, { topCol, botCol, outline: ol, shadowCol: '#090406', shadowDepth: 1, eightWay: false });
  return { c, w: W, h: H };
}
/** pixel-font line width in CSS px at pk device px per font pixel */
export const pixTextW = (t: string, pk: number, dpr: number) => (pixW(t) * Math.max(1, Math.round(pk)) + Math.max(1, Math.round(pk)) * 2) / dpr;

/** Keyed text labels in CSS px (y down). set(key, spec) every frame or on change; render() after the 3D frame. */
export class UiText {
  private batch = new TextBatch();
  scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10); private labels = new Map<string, Label>(); dpr = 1;
  resize(w: number, h: number, dpr: number) { this.cam.right = w; this.cam.bottom = -h; this.cam.updateProjectionMatrix(); this.dpr = dpr; for (const l of this.labels.values()) l.key = ''; }
  set(key: string, s: TextSpec) { let l = this.labels.get(key); if (!l) { l = new Label(this.scene); this.labels.set(key, l); } l.set(s, this.dpr); }
  hide(key: string) { const l = this.labels.get(key); if (l) l.mesh.visible = false; }
  render(r: THREE.WebGLRenderer) { const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(null);
    if (OPT.uiBatch && CAPS.boneTex) this.batch.render(r, this.scene, this.cam); else r.render(this.scene, this.cam);
    r.autoClear = ac; }
}
