// R5 thick 3D models for the UI layer (and the world): skill icons, relics, the shared relic pedestal and the pattern badges.
// Every model is a Model3D (a THREE.Group): centred on its bounding box, x right, y up, front = +z (toward the UI camera), sized so
// max(width, height) = 1 unit — scale it to pixels with `m.scale.setScalar(L.px(sizePx))`. The meshes hang on `m.pivot`, so idle /
// spin animation (m.idle) never fights the caller's own transform. Each instance owns its materials: setDim() greys it out (cooldown,
// unusable), setGlow() drives its emissive cells (they bloom on the UI layer). Geometry is built once per model, reference-counted,
// and unused non-HUD templates can be safely trimmed on mobile / mini-games to prevent VBO memory accumulation.
import * as THREE from 'three';
import { VoxChar, voxToon } from '../look/voxkit';
import { octPrism, flat } from './vox';
import { SKILL_ART, RELIC_ART, BADGE_ART, type Set3 } from './models3dArt';
import { makeCanvas, markPersistentCanvas, onMiniMemoryWarning } from '../../platform/index';
import { mobileMemorySaverEnabled } from '../../platform/edition';

// ---------------------------------------------------------------- names
const SKILL_KEY: Record<string, string> = {
  奥术弹: 'arcane', 冰锥: 'ice', 冰环: 'iceRing', 闪电链: 'bolt', 陨石: 'meteor',
  劈砍: 'axe', 顺劈斩: 'cleave', 顺劈: 'cleave', 盾墙: 'shield', 铁壁: 'wall', 狂血: 'blood', 血战: 'bloodWar',
  袖箭: 'dart', 背刺: 'backstab', 影步: 'step', 毒雾: 'fog', 影舞: 'dance',
  m3_same: 'ice', m3_straight: 'bolt', m3_array: 'meteor', w3_same: 'cleave', w3_straight: 'shield', w3_array: 'blood',
  r3_same: 'backstab', r3_straight: 'step', r3_array: 'fog', mage_basic: 'arcane', warrior_basic: 'axe', rogue_basic: 'dart',
};
export const UPGRADE: Record<string, string> = { ice: 'iceRing', shield: 'wall', blood: 'bloodWar', fog: 'dance', 冰锥: '冰环', 盾墙: '铁壁', 狂血: '血战', 毒雾: '影舞' };
const RELIC_KEY: Record<string, string> = { 贪婪之手: 'hand', greedy_hand: 'hand', 铁壁护符: 'charm', iron_charm: 'charm', 战场急救: 'kit', field_aid: 'kit' };
const BADGE_KEY: Record<string, string> = { 散骰: 'single', loose: 'single', any: 'single', 同点: 'pair', same: 'pair', 连环: 'straight', 顺子: 'straight', array: 'array', 阵列: 'array' };
export const SKILL_ICONS = Object.keys(SKILL_ART), RELIC_MODELS = Object.keys(RELIC_ART), BADGES = Object.keys(BADGE_ART);
const keyOf = (map: Record<string, string>, art: Record<string, unknown>, name: string) => (art[name] ? name : map[name]) ?? null;

// ---------------------------------------------------------------- voxel templates (built once, ref-counted & LRU-trimmable)
export interface IconTpl {
  key: string;
  solid: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  size: [number, number, number];
  center: [number, number, number];
  normK: number;
  rawSolid: THREE.BufferGeometry | null;
  rawGlow: THREE.BufferGeometry | null;
  refCount: number;
}
const tpls = new Map<string, IconTpl>();
const PINNED_TPL_RE = /^c:(ub:|item:(sabre|dart|boot)$|skill:ult$|skill:upgrade_crest$)/;

// ---------------------------------------------------------------- the model object
export class Model3D extends THREE.Group {
  readonly pivot = new THREE.Group();
  size: [number, number, number] = [1, 1, 1];
  readonly lit: Array<{ m: THREE.MeshToonMaterial; base: THREE.Color }> = [];
  readonly glows: Array<{ m: THREE.MeshBasicMaterial; base: THREE.Color }> = [];
  /** Normalization transform `(pos - center) * normK` of the primary template, used to attach shared overlays like `▲` upgrade crests */
  tplNorm: { center: [number, number, number]; normK: number } | null = null;
  private tplRefs: IconTpl[] = [];
  private disposed = false;
  addLit(...ms: THREE.Material[]) { for (const m of ms) this.lit.push({ m: m as THREE.MeshToonMaterial, base: (m as THREE.MeshToonMaterial).color.clone() }); }
  addTplRef(t: IconTpl) { t.refCount++; this.tplRefs.push(t); }
  private dim = 0; private glowK = 1; private sealed = false;
  constructor(readonly kind: string) { super(); this.add(this.pivot); this.name = kind; }
  setDim(k: number) { this.dim = Math.max(0, Math.min(1, k)); this.apply(); return this; }
  setGlow(k: number) { this.glowK = Math.max(0, k); this.apply(); return this; }
  /** Deeply desaturates and darkens a locked 3D relic into a cold ash-iron silhouette. */
  setSealed(on: boolean) { if (this.sealed !== on) { this.sealed = on; this.apply(); } return this; }
  setOpacity(o: number) {
    const transparent = o < 0.999;
    for (const parts of [this.lit, this.glows]) for (const { m } of parts) {
      m.opacity = o;
      if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
    }
  }
  private apply() {
    if (this.sealed) {
      for (const l of this.lit) {
        const lum = l.base.r * 0.299 + l.base.g * 0.587 + l.base.b * 0.114;
        const v = 0.08 + lum * 0.16;
        l.m.color.setRGB(v * 0.92, v * 0.96, v * 1.14);
      }
      for (const g of this.glows) {
        const lum = g.base.r * 0.299 + g.base.g * 0.587 + g.base.b * 0.114;
        const v = 0.05 + lum * 0.10;
        g.m.color.setRGB(v * 0.88, v * 0.94, v * 1.12);
      }
      return;
    }
    const lk = 1 - 0.62 * this.dim, gk = this.glowK * (1 - 0.85 * this.dim);
    for (const l of this.lit) l.m.color.copy(l.base).multiply(TMP.setRGB(lk, lk, lk * (1 + 0.08 * this.dim)));
    for (const g of this.glows) g.m.color.copy(g.base).multiplyScalar(gk);
  }
  idle(time: number, amp = 0.02, yaw = 0.22) {
    const ph = (this.id * 0.618) % 6.28;
    this.pivot.position.y = Math.sin(time * Math.PI + ph) * amp; this.pivot.rotation.y = Math.sin(time * 0.6 + ph) * yaw;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const l of this.lit) l.m.dispose();
    for (const g of this.glows) g.m.dispose();
    for (const t of this.tplRefs) t.refCount = Math.max(0, t.refCount - 1);
    this.tplRefs.length = 0;
    this.parent?.remove(this);
  }
}
const TMP = new THREE.Color();

const SOLID = voxToon({ rim: 0.3, self: 0.05, edge: 0.2 });
const GLOW_K = 1.25;

function template(key: string, art: (set: Set3) => void, keepRaw = false): IconTpl {
  const hit = tpls.get(key);
  if (hit) {
    // Refresh LRU order
    tpls.delete(key);
    tpls.set(key, hit);
    return hit;
  }
  const v = new VoxChar(1); art((x, y, z, c, g = 0) => v.set(x, y, z, c, g));
  const { root } = v.build({ jitter: 0, glow: GLOW_K, rim: 0.3, self: 0.05, edge: 0.2 });
  const solid: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) (/_glow$/.test(m.name) ? glow : solid).push(m.geometry); });
  const rawSolid = keepRaw && solid[0] ? solid[0].clone() : null;
  const rawGlow = keepRaw && glow[0] ? glow[0].clone() : null;
  const bb = new THREE.Box3(); for (const g of [...solid, ...glow]) { g.computeBoundingBox(); bb.union(g.boundingBox!); }
  const c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3()), k = 1 / Math.max(s.x, s.y, 1e-6);
  for (const g of [...solid, ...glow]) { g.translate(-c.x, -c.y, -c.z); g.scale(k, k, k); g.computeBoundingSphere(); }
  const t: IconTpl = {
    key,
    solid: solid[0] ?? null,
    glow: glow[0] ?? null,
    size: [s.x * k, s.y * k, s.z * k],
    center: [c.x, c.y, c.z],
    normK: k,
    rawSolid,
    rawGlow,
    refCount: 0,
  };
  tpls.set(key, t); return t;
}

/** Release unreferenced 3D icon templates beyond `maxIdle` so opening multiple shops/menus on mobile never accumulates >50 MB VBOs.
 *  Skipped on Steam/PC so menus & shops open instantaneously with zero voxel re-meshing. */
export function trimIconTemplates(maxIdle = 18): number {
  if (!mobileMemorySaverEnabled()) return 0;
  let idleCount = 0;
  for (const t of tpls.values()) {
    if (t.refCount <= 0 && !PINNED_TPL_RE.test(t.key)) idleCount++;
  }
  if (idleCount <= maxIdle) return 0;
  let toDrop = idleCount - maxIdle;
  let evicted = 0;
  for (const [k, t] of [...tpls.entries()]) {
    if (toDrop <= 0) break;
    if (t.refCount > 0 || PINNED_TPL_RE.test(k)) continue;
    t.solid?.dispose();
    t.glow?.dispose();
    t.rawSolid?.dispose();
    t.rawGlow?.dispose();
    tpls.delete(k);
    toDrop--;
    evicted++;
  }
  return evicted;
}

onMiniMemoryWarning(() => trimIconTemplates(0));

function own<M extends THREE.Material>(src: M): M {
  const m = src.clone() as M; m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey.bind(src);
  (m as unknown as { flatShading: boolean }).flatShading = (src as unknown as { flatShading: boolean }).flatShading;
  (m as unknown as { extensions?: unknown }).extensions = (src as unknown as { extensions?: unknown }).extensions;
  return m;
}
function instance(kind: string, t: IconTpl, into = new Model3D(kind)) {
  if (t.solid) { const mat = own(SOLID); const m = new THREE.Mesh(t.solid, mat); into.pivot.add(m); into.addLit(mat); }
  if (t.glow) { const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(GLOW_K, GLOW_K, GLOW_K), vertexColors: true, toneMapped: false }); into.pivot.add(new THREE.Mesh(t.glow, mat)); into.glows.push({ m: mat, base: mat.color.clone() }); }
  into.size = [...t.size] as [number, number, number];
  into.tplNorm = { center: t.center, normK: t.normK };
  into.addTplRef(t);
  return into;
}

/** Attach a shared overlay voxel template (e.g. `▲` upgrade crest) onto an existing Model3D in its exact voxel cell coordinate space! */
export function attachOverlay3D(target: Model3D, key: string, art: (set: Set3) => void): Model3D {
  const t = template('c:' + key, art, true);
  const norm = target.tplNorm ?? { center: [0, 0, 0] as [number, number, number], normK: 1 };
  const grp = new THREE.Group();
  grp.scale.setScalar(norm.normK);
  grp.position.set(-norm.center[0] * norm.normK, -norm.center[1] * norm.normK, -norm.center[2] * norm.normK);
  if (t.rawSolid) { const mat = own(SOLID); grp.add(new THREE.Mesh(t.rawSolid, mat)); target.addLit(mat); }
  if (t.rawGlow) { const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(GLOW_K, GLOW_K, GLOW_K), vertexColors: true, toneMapped: false }); grp.add(new THREE.Mesh(t.rawGlow, mat)); target.glows.push({ m: mat, base: mat.color.clone() }); }
  target.pivot.add(grp);
  target.addTplRef(t);
  return target;
}

// ---------------------------------------------------------------- public API
export function skillIcon3D(name: string, o: { tier3?: boolean } = {}): Model3D {
  let key = keyOf(SKILL_KEY, SKILL_ART, name) ?? 'arcane';
  if (o.tier3 && UPGRADE[key]) key = UPGRADE[key];
  return instance(key, template('s:' + key, SKILL_ART[key]));
}

export function customIcon3D(key: string, art: (set: Set3) => void): Model3D { return instance(key, template('c:' + key, art)); }

export function relicModel3D(name: string): Model3D {
  const key = keyOf(RELIC_KEY, RELIC_ART, name);
  if (key) return instance(key, template('r:' + key, RELIC_ART[key]));
  return instance('relic', template('r:?', set => { for (let y = -5; y <= 5; y++) for (let x = -3; x <= 2; x++) for (let z = -1; z <= 1; z++) set(x, y, z, Math.abs(y) === 5 || x === -3 || x === 2 ? 0xd89a22 : 0x8a52e0, Math.abs(y) < 5 && x > -3 && x < 2 && z === 1 ? 1 : 0); }));
}

export class Pedestal3D extends Model3D {
  readonly seat = new THREE.Object3D();
  private rune: THREE.MeshBasicMaterial; private band: THREE.MeshToonMaterial; private act = 0;
  constructor() {
    super('pedestal');
    const tilt = new THREE.Group(); tilt.rotation.x = 0.5; this.pivot.add(tilt);
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; tilt.add(m); return m; };
    const stoneD = own(flat(0x2c2838)), stone = own(flat(0x413c50)), top = own(flat(0x5e586c)); this.band = own(flat(0x9a7030, { emissive: 0x000000 })) as THREE.MeshToonMaterial;
    this.addLit(stoneD, stone, top, this.band);
    mk(new THREE.CylinderGeometry(0.47, 0.5, 0.1, 16, 1).toNonIndexed(), stoneD, -0.13);
    mk(new THREE.CylinderGeometry(0.44, 0.47, 0.12, 16, 1).toNonIndexed(), stone, -0.02);
    mk(new THREE.CylinderGeometry(0.465, 0.465, 0.035, 16, 1).toNonIndexed(), this.band, 0.055);
    mk(new THREE.CylinderGeometry(0.4, 0.43, 0.05, 16, 1).toNonIndexed(), top, 0.1);
    this.rune = new THREE.MeshBasicMaterial({ color: 0xffc860, toneMapped: false, transparent: true, opacity: 0.35 });
    const r = mk(new THREE.RingGeometry(0.26, 0.31, 32), this.rune, 0.128); r.rotation.x = -Math.PI / 2;
    this.glows.push({ m: this.rune, base: new THREE.Color(0xffc860) });
    this.seat.position.set(0, 0.15, 0.06); this.add(this.seat);
    this.size = [1, 0.5, 1];
  }
  setActive(k: number) {
    this.act = Math.max(0, Math.min(1, k));
    this.rune.opacity = 0.35 + 0.65 * this.act; this.rune.color.setHex(0xffc860).multiplyScalar(1 + 2.2 * this.act);
    this.band.emissive.setHex(0xffb040); this.band.emissiveIntensity = 0.9 * this.act;
    return this;
  }
}
export function relicPedestal3D(): Pedestal3D { return new Pedestal3D(); }

export function patternBadge3D(kind: string, o: { rim?: number } = {}): Model3D {
  const key = keyOf(BADGE_KEY, BADGE_ART, kind) ?? 'single', m = new Model3D('badge:' + key);
  const rimM = own(flat(o.rim ?? 0xc8963a)), faceM = own(flat(0x2a2634)); m.addLit(rimM, faceM);
  const rim = new THREE.Mesh(octPrism(0.5, 0.16, 0.47), rimM); rim.position.z = -0.04; m.pivot.add(rim);
  const face = new THREE.Mesh(octPrism(0.42, 0.06, 0.4), faceM); face.position.z = 0.06; m.pivot.add(face);
  const icon = instance(key, template('b:' + key, BADGE_ART[key]));
  icon.scale.setScalar(0.62); icon.position.z = 0.1 + icon.size[2] * 0.31; m.pivot.add(icon);
  m.lit.push(...icon.lit); m.glows.push(...icon.glows);
  for (const t of (icon as unknown as { tplRefs: IconTpl[] }).tplRefs) m.addTplRef(t);
  m.size = [1, 1, 0.3];
  return m;
}

let SHADOW_DISC_TEX: THREE.CanvasTexture | null = null;
let SHADOW_DISC_GEO: THREE.PlaneGeometry | null = null;
/** Shared round contact shadow (1 persistent 64×64 texture + 1 shared PlaneGeometry across the entire game). */
export function shadowDisc3D(opacity = 0.45): THREE.Mesh {
  if (!SHADOW_DISC_TEX) {
    const c = markPersistentCanvas(makeCanvas(64, 64)), g = c.getContext('2d') as CanvasRenderingContext2D;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    SHADOW_DISC_TEX = new THREE.CanvasTexture(c as HTMLCanvasElement);
  }
  SHADOW_DISC_GEO ??= new THREE.PlaneGeometry(1, 1);
  return new THREE.Mesh(SHADOW_DISC_GEO, new THREE.MeshBasicMaterial({ map: SHADOW_DISC_TEX, transparent: true, opacity, depthWrite: false }));
}
