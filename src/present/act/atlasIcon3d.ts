// act-201: High-recognizability dark-wuxia icon atlas mounted on 3D physical relief tokens (Model3D).
// Uses ONE shared 113 KB quantized PNG (`src/assets/ui/icon_atlas.png` — 8 cols × 6 rows, 96×96 per cell)
// across both single-file Web (`data:` inline) and WeChat Mini-Game (`assets/ui/icon_atlas.png` via loadImage).
import * as THREE from 'three';
import atlasUrl from '../../assets/ui/icon_atlas.png?inline';
import { loadImage } from '../../platform/index';
import { customIcon3D, Model3D } from '../ui3d/models3d';
import { box } from '../ui3d/models3dArt';

const ATLAS_COLS = 8;
const ATLAS_ROWS = 6;

export const BOON_ATLAS_CELL: Record<string, number> = {
  extra: 0,
  bleed: 1,
  behead: 2,
  drink: 3,
  bladeWind: 4,
  spin: 5,
  twinDraw: 6,
  burst: 7,
  decoy: 8,
  darts3: 9,
  boomerang: 10,
  pin: 11,
  pierce: 12,
  passCut: 13,
  rift: 14,
  vault: 15,
};

export const MOVE_ATLAS_CELL: Record<string, number> = {
  launch: 16,
  acut: 17,
  keep: 18,
  dbl: 19,
  pause: 20,
  kick: 21,
  stomp: 22,
  swoop: 23,
  cdart: 24,
  back: 25,
  reel: 26,
  chase: 27,
  stance: 28,
  parry: 29,
  dcut: 30,
  counter: 31,
  'btn:attack': 32,
  plunge: 33,
  'btn:special': 34,
  ult: 35,
  'btn:ult': 35,
};

export const RELIC_ATLAS_CELL: Record<string, number> = {
  medBowl: 36,
  needles: 37,
  windSandal: 38,
  drawn: 39,
  cauldron: 40,
  jadeLotus: 41,
  eyeSeal: 42,
  bone: 43,
  gourd: 44,
  anvil: 45,
  dartCase: 46,
  book: 47,
};

let sharedTex: THREE.Texture | null = null;
function getAtlasTex(): THREE.Texture {
  if (sharedTex) return sharedTex;
  const tx = new THREE.Texture();
  tx.magFilter = THREE.NearestFilter;
  tx.minFilter = THREE.LinearFilter;
  tx.generateMipmaps = false;
  tx.colorSpace = THREE.SRGBColorSpace;
  sharedTex = tx;
  const canImg = (typeof wx !== 'undefined' && wx && typeof wx.createImage === 'function') || typeof Image !== 'undefined';
  if (canImg) {
    loadImage(atlasUrl, im => {
      tx.image = im;
      tx.needsUpdate = true;
    }, e => console.warn('[icon_atlas]', e));
  }
  return tx;
}

const cellGeoCache = new Map<string, THREE.BufferGeometry>();
function getCellGeo(cell: number, span = 1.0): THREE.BufferGeometry {
  const key = `${cell}:${span.toFixed(3)}`;
  const hit = cellGeoCache.get(key);
  if (hit) return hit;
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  const padU = 0.5 / (ATLAS_COLS * 96);
  const padV = 0.5 / (ATLAS_ROWS * 96);
  const u0 = col / ATLAS_COLS + padU;
  const u1 = (col + 1) / ATLAS_COLS - padU;
  // Three.js UV v=1 is top of image, row=0 is top row
  const v1 = 1 - row / ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;
  const geo = new THREE.PlaneGeometry(span, span);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // PlaneGeometry vertex order: (0: top-left, 1: top-right, 2: bottom-left, 3: bottom-right)
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  cellGeoCache.set(key, geo);
  return geo;
}

const SEAL_TINT: Record<string, number> = {
  extra: 0x5c1820, bleed: 0x5c1820, behead: 0x5c1820, drink: 0x5c1820,
  bladeWind: 0x664414, spin: 0x664414, twinDraw: 0x664414, burst: 0x664414,
  decoy: 0x34225e, darts3: 0x34225e, boomerang: 0x34225e, pin: 0x34225e,
  pierce: 0x184c38, passCut: 0x184c38, rift: 0x184c38, vault: 0x184c38,
};

function buildBoonBacking(rimHex: number, upgrade: boolean): Model3D {
  return customIcon3D(`atlas_seal:${rimHex.toString(16)}:${upgrade ? 1 : 0}`, set => {
    // Stepped round-octagonal dark-iron & mineral-rimmed 3D medallion disc (z = -3..-1)
    for (let y = -11; y <= 11; y++) {
      const ay = Math.abs(y);
      const hw = ay <= 4 ? 11 : ay <= 7 ? 10 : ay <= 9 ? 8 : 5;
      box(set, -hw, y, -3, hw, y, -2, 0x15161e);
      box(set, -hw, y, -1, -hw + 1, y, -1, rimHex, 0.25);
      box(set, hw - 1, y, -1, hw, y, -1, rimHex, 0.18);
    }
    box(set, -5, 11, -1, 5, 11, -1, rimHex, 0.3);
    box(set, -5, -11, -1, 5, -11, -1, 0x262836);
    if (upgrade) {
      // 3D burnished-gold 4-step upward upgrade chevron (`▲`) hovering proud at top-right!
      const ox = 9, oy = 9;
      box(set, ox - 3, oy - 2, 1, ox + 3, oy - 2, 2, 0xb87c1e, 0.55);
      box(set, ox - 3, oy - 1, 1, ox + 3, oy - 1, 3, 0xe8b442, 0.82);
      box(set, ox - 2, oy,     1, ox + 2, oy,     3, 0xf6cf5c, 0.90);
      box(set, ox - 1, oy + 1, 1, ox + 1, oy + 1, 3, 0xffe684, 0.96);
      box(set, ox,     oy + 2, 2, ox,     oy + 2, 3, 0xfff8c8, 1.0);
    }
  });
}

export class AtlasIcon3D extends Model3D {
  private faceMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private backing: Model3D | null = null;
  private curDim = 0;
  private curGlow = 1;
  private curOpacity = 1;

  constructor(
    kind: string,
    cell: number,
    mode: 'boon' | 'move' | 'relic',
    opts: { rimHex?: number; upgrade?: boolean } = {},
  ) {
    super(kind);
    const tex = getAtlasTex();
    const span = mode === 'boon' ? 0.94 : 1.02;
    const geo = getCellGeo(cell, span);

    if (mode === 'boon') {
      const b = buildBoonBacking(opts.rimHex ?? 0x4c5268, !!opts.upgrade);
      this.backing = b;
      this.pivot.add(b.pivot);
    }

    // Subtle 3D relief depth shadow layer behind the front icon plane for crisp parallax when tilting!
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0x06060a,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      toneMapped: false,
    });
    const shadow = new THREE.Mesh(geo, this.shadowMat);
    shadow.position.set(0.012, -0.014, mode === 'boon' ? 0.032 : -0.025);
    this.pivot.add(shadow);

    this.faceMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.06,
      depthWrite: false,
      toneMapped: false,
    });
    const face = new THREE.Mesh(geo, this.faceMat);
    face.position.set(0, 0, mode === 'boon' ? 0.062 : 0.028);
    this.pivot.add(face);

    this.size = [1, 1, mode === 'boon' ? 0.24 : 0.14];
  }

  private syncFace() {
    const lk = 1 - 0.58 * this.curDim;
    const boost = 0.94 + 0.08 * Math.min(1.6, this.curGlow);
    const v = Math.max(0.22, Math.min(1.12, lk * boost));
    this.faceMat.color.setRGB(v, v, v * (1 + 0.05 * this.curDim));
    this.faceMat.opacity = this.curOpacity;
    this.shadowMat.opacity = this.curOpacity * 0.78;
    if (this.backing) {
      this.backing.setDim(this.curDim);
      this.backing.setGlow(this.curGlow);
      this.backing.setOpacity(this.curOpacity);
    }
  }

  override setDim(k: number): this {
    this.curDim = Math.max(0, Math.min(1, k));
    this.syncFace();
    return super.setDim(k);
  }

  override setGlow(k: number): this {
    this.curGlow = Math.max(0, k);
    this.syncFace();
    return super.setGlow(k);
  }

  override setOpacity(o: number): void {
    this.curOpacity = Math.max(0, Math.min(1, o));
    this.syncFace();
    super.setOpacity(o);
  }

  override idle(time: number, amp = 0.018, yaw = 0.16): void {
    // Keep yaw tasteful (<= 0.18 rad) so the 3D relief face stays crisp and front-facing while showing tactile parallax!
    super.idle(time, amp, Math.min(0.18, yaw));
  }

  override dispose(): void {
    this.faceMat.dispose();
    this.shadowMat.dispose();
    this.backing?.dispose();
    super.dispose();
  }
}

export function boonAtlasIcon3D(id: string, upgrade = false): Model3D | null {
  const cell = BOON_ATLAS_CELL[id];
  if (cell == null) return null;
  return new AtlasIcon3D(`boon:${id}${upgrade ? ':up' : ''}`, cell, 'boon', {
    rimHex: SEAL_TINT[id] ?? 0x4c5268,
    upgrade,
  });
}

export function moveAtlasIcon3D(id: string): Model3D | null {
  const cell = MOVE_ATLAS_CELL[id];
  if (cell == null) return null;
  return new AtlasIcon3D(`move:${id}`, cell, 'move');
}

export function relicAtlasIcon3D(key: string): Model3D | null {
  const cell = RELIC_ATLAS_CELL[key];
  if (cell == null) return null;
  return new AtlasIcon3D(`relic:${key}`, cell, 'relic');
}
