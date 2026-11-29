// act-203: Pure 2D flat cel-shaded wuxia pixel icon atlas (`src/assets/ui/icon_atlas.png` — 8 cols × 8 rows, 72×72 per cell = 576×576).
// Aligned 1:1 with character portrait art style (16 flat cel colors per cell, 1px #08070c dark ink outline, NearestFilter zero blur).
// Zero 3D backing blocks and zero 3D yaw wobble — icons stay crisp 2D graphics everywhere (Web inline + WeChat `assets/ui/icon_atlas.png`).
import * as THREE from 'three';
import atlasUrl from '../../assets/ui/icon_atlas.png?inline';
import { loadImage } from '../../platform/index';
import { Model3D } from '../ui3d/models3d';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;
export const ATLAS_CELL_PX = 72;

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
  'btn:dash': 48,
  'btn:jump': 49,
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
  ks_duwu: 50,
  ks_sunao: 51,
  ks_fengtiebi: 52,
  ks_luzhao: 53,
  cake: 54,
  purse: 55,
  wine: 56,
  scroll: 57,
  whetstone: 58,
  brazier: 59,
  signpost: 60,
  jadeSeal: 61,
  decorLamp: 62,
  moodDusk: 62,
  decorChime: 62,
  coinString: 63,
};

export function resolveAtlasCell(keyOrId: string | null | undefined): number | null {
  if (!keyOrId) return null;
  return BOON_ATLAS_CELL[keyOrId] ?? MOVE_ATLAS_CELL[keyOrId] ?? RELIC_ATLAS_CELL[keyOrId] ?? null;
}

let sharedTex: THREE.Texture | null = null;
let sharedImg: any = null;
export let ATLAS_VERSION = 0;

function ensureAtlasLoaded(): THREE.Texture {
  if (sharedTex) return sharedTex;
  const tx = new THREE.Texture();
  tx.magFilter = THREE.NearestFilter;
  tx.minFilter = THREE.NearestFilter;
  tx.generateMipmaps = false;
  tx.colorSpace = THREE.SRGBColorSpace;
  sharedTex = tx;
  const canImg = (typeof wx !== 'undefined' && wx && typeof wx.createImage === 'function') || typeof Image !== 'undefined';
  if (canImg) {
    loadImage(atlasUrl, im => {
      sharedImg = im;
      tx.image = im;
      tx.needsUpdate = true;
      ATLAS_VERSION++;
    }, e => console.warn('[icon_atlas]', e));
  }
  return tx;
}

/** Draw a crisp nearest-neighbor 2D icon directly onto any 2D UI panel canvas (`刀客·秘传`, `孙婆婆·悟性牌阵`, `古窑锻坊·铁炉`). */
export function drawAtlasIcon2D(
  g: CanvasRenderingContext2D,
  keyOrId: string | null | undefined,
  cx: number,
  cy: number,
  sizePx: number,
): boolean {
  ensureAtlasLoaded();
  const cell = resolveAtlasCell(keyOrId);
  if (cell == null || !sharedImg) return false;
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  const cellW = Math.floor((sharedImg.width || ATLAS_COLS * ATLAS_CELL_PX) / ATLAS_COLS);
  const cellH = Math.floor((sharedImg.height || ATLAS_ROWS * ATLAS_CELL_PX) / ATLAS_ROWS);
  const sx = col * cellW;
  const sy = row * cellH;
  const sz = Math.max(8, Math.round(sizePx));
  const dx = Math.round(cx - sz / 2);
  const dy = Math.round(cy - sz / 2);
  const prevSmooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(sharedImg, sx, sy, cellW, cellH, dx, dy, sz, sz);
  g.imageSmoothingEnabled = prevSmooth;
  return true;
}

const cellGeoCache = new Map<string, THREE.BufferGeometry>();
function getCellGeo(cell: number, span = 1.0): THREE.BufferGeometry {
  const key = `${cell}:${span.toFixed(3)}`;
  const hit = cellGeoCache.get(key);
  if (hit) return hit;
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  const padU = 0.25 / (ATLAS_COLS * ATLAS_CELL_PX);
  const padV = 0.25 / (ATLAS_ROWS * ATLAS_CELL_PX);
  const u0 = col / ATLAS_COLS + padU;
  const u1 = (col + 1) / ATLAS_COLS - padU;
  const v1 = 1 - row / ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;
  const geo = new THREE.PlaneGeometry(span, span);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  cellGeoCache.set(key, geo);
  return geo;
}

let upBadgeTex: THREE.DataTexture | null = null;
let upBadgeGeo: THREE.BufferGeometry | null = null;
function getUpgradeBadgeAssets() {
  if (!upBadgeTex) {
    const rgba = new Uint8Array(16 * 16 * 4);
    // Crisp 2D pixel burnished-gold rank-up chevron (`▲`) with 1px #08070c outline (zero offscreen canvas!)
    const rows = [
      '.......##.......',
      '......#oo#......',
      '.....#oooo#.....',
      '....#oo++oo#....',
      '...#oo++++oo#...',
      '..#oo++##++oo#..',
      '.#oo++#..#++oo#.',
      '#oo++#....#++oo#',
      '#ooo#..##..#ooo#',
      '.###..#oo#..###.',
      '.....#oooo#.....',
      '....#oo++oo#....',
      '...#oooooooo#...',
      '....########....',
    ];
    rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) {
        const ch = r[x];
        if (ch === '.') continue;
        // Flip Y so row 0 sits at top of the UV plane
        const py = 15 - (y + 1);
        const idx = (py * 16 + x) * 4;
        if (ch === '#') { rgba[idx] = 8; rgba[idx + 1] = 7; rgba[idx + 2] = 12; rgba[idx + 3] = 255; }
        else if (ch === '+') { rgba[idx] = 255; rgba[idx + 1] = 248; rgba[idx + 2] = 196; rgba[idx + 3] = 255; }
        else { rgba[idx] = 240; rgba[idx + 1] = 190; rgba[idx + 2] = 72; rgba[idx + 3] = 255; }
      }
    });
    const tx = new THREE.DataTexture(rgba, 16, 16, THREE.RGBAFormat);
    tx.magFilter = THREE.NearestFilter;
    tx.minFilter = THREE.NearestFilter;
    tx.generateMipmaps = false;
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.needsUpdate = true;
    upBadgeTex = tx;
  }
  if (!upBadgeGeo) upBadgeGeo = new THREE.PlaneGeometry(0.32, 0.32);
  return { tex: upBadgeTex, geo: upBadgeGeo };
}

export class AtlasIcon2D extends Model3D {
  private faceMat: THREE.MeshBasicMaterial;
  private upMat: THREE.MeshBasicMaterial | null = null;
  private curDim = 0;
  private curGlow = 1;
  private curOpacity = 1;

  constructor(kind: string, cell: number, upgrade = false) {
    super(kind);
    this.userData.noTilt = true;
    this.userData.flat2D = true;

    const tex = ensureAtlasLoaded();
    const geo = getCellGeo(cell, 1.0);

    this.faceMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.06,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const face = new THREE.Mesh(geo, this.faceMat);
    face.position.set(0, 0, 0.06);
    this.pivot.add(face);

    if (upgrade) {
      const { tex: uTex, geo: uGeo } = getUpgradeBadgeAssets();
      this.upMat = new THREE.MeshBasicMaterial({
        map: uTex,
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.06,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const upMesh = new THREE.Mesh(uGeo, this.upMat);
      upMesh.position.set(0.35, 0.35, 0.075);
      this.pivot.add(upMesh);
    }

    this.size = [1, 1, 0.06];
  }

  private syncFace() {
    const lk = 1 - 0.58 * this.curDim;
    const boost = 0.96 + 0.04 * Math.min(1.4, this.curGlow);
    const v = Math.max(0.24, Math.min(1.04, lk * boost));
    this.faceMat.color.setRGB(v, v, v * (1 + 0.05 * this.curDim));
    this.faceMat.opacity = this.curOpacity;
    if (this.upMat) {
      this.upMat.color.setScalar(v);
      this.upMat.opacity = this.curOpacity;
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

  override idle(_time: number, _amp = 0, _yaw = 0): void {
    // 2D icons never wobble or rotate in 3D — keep pixel grid 100% orthogonal & razor-sharp!
    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
  }

  override dispose(): void {
    this.faceMat.dispose();
    this.upMat?.dispose();
    super.dispose();
  }
}

export function boonAtlasIcon3D(id: string, upgrade = false): Model3D | null {
  const cell = BOON_ATLAS_CELL[id];
  if (cell == null) return null;
  return new AtlasIcon2D(`boon:${id}${upgrade ? ':up' : ''}`, cell, upgrade);
}

export function moveAtlasIcon3D(id: string): Model3D | null {
  const cell = MOVE_ATLAS_CELL[id];
  if (cell == null) return null;
  return new AtlasIcon2D(`move:${id}`, cell, false);
}

export function relicAtlasIcon3D(key: string): Model3D | null {
  const cell = RELIC_ATLAS_CELL[key];
  if (cell == null) return null;
  return new AtlasIcon2D(`relic:${key}`, cell, false);
}
