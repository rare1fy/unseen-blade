// 共用元素特效件（第二版首领高光桥段 · 九间共用，WebGL1 / ES2015 兼容）：
//   一、雷（LightningSystem）：
//     - 瞬时整道出现（1-2 帧完整显形，非从上往下生长）
//     - 汉代雷纹/回纹正交折线（横平竖直、零斜线零曲线、白芯+紫白外层、2-3 档粗细、2-3 支细枝、随机种子）
//     - 原地余像逐帧变暗变细并断开成短段 + 同通道 0.1-0.3s 内回击 2-3 次（一次比一次弱）
//     - 全场反应：主闪帧白屏 → 下一帧黑白剪影（复用 post.ts GRADE.flash / GRADE.impact，零新后处理）
//     - 雷声按落点到镜头距离延迟到达，震屏随雷声而非闪光
//     - 落点：沿砖缝一格格正交窜出 3-5m 的停顿电弧、木头炭化迸火星起火、铜铁兵器间正交跳传
//   二、火（AdvancingFireFront / BuoyantSparks / SmokePlumeField / BurningWoodSystem / SteppedFireLight）：
//     - 保留现成像素火 Blaze 做火舌，补齐火的行为：
//     - 沿可燃物按正交折线推进（顺风快逆风慢）：亮黄白前沿 → 橙 → 暗红 → 焦黑+明暗余烬
//     - 木头烧塌：先炭化变黑 → 下垂 → 断开成发光余烬块拖着火星落下
//     - 火星有浮力：加速上飘、左右摆动、飘高变暗熄灭
//     - 烟柱：下窄上宽往一侧飘、底部火光映橙红、顶上被高空风削平摊开
//     - 照亮：12 帧步进闪烁的暖火点光（严守点光上限）
import * as THREE from 'three';
import { scene as worldScene, camera as worldCamera, V3, onUpdate } from '../engine/world';
import { GRADE } from '../look/post';
import { registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { shake } from '../engine/clock';
import { cue, type Cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit, QUALITY } from '../look/quality';
import { Blaze, smokePlumeMat } from './title';

// ------------------------------------------------------------------ Deterministic PRNG
function makeRng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  if (s === 0) s = 0x9e3779b9;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const tmpCol = new THREE.Color();
const tmpVecA = new THREE.Vector3();
const tmpVecB = new THREE.Vector3();

// ------------------------------------------------------------------ Pure-WebGL1 Single-Draw-Call Dynamic Voxel Box Batch
/**
 * Dynamic axis-aligned voxel box batch (1 draw call, pure WebGL1 BufferGeometry, zero per-frame allocations).
 * Supports arbitrary per-box RGB colors, optional directional face shading, and per-frame drawRange updates.
 */
export class VoxelBoxBatch {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private count = 0;
  private readonly shade: boolean;

  constructor(
    readonly maxBoxes: number,
    opts: {
      name?: string;
      emissive?: boolean;
      transparent?: boolean;
      opacity?: number;
      depthWrite?: boolean;
      renderOrder?: number;
      shade?: boolean;
      fog?: boolean;
      toneMapped?: boolean;
    } = {},
  ) {
    this.shade = opts.shade ?? false;
    const vCount = maxBoxes * 24;
    const iCount = maxBoxes * 36;
    this.pos = new Float32Array(vCount * 3);
    this.col = new Float32Array(vCount * 3);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    for (let b = 0; b < maxBoxes; b++) {
      for (let f = 0; f < 6; f++) {
        const vb = b * 24 + f * 4;
        const ib = b * 36 + f * 6;
        idx[ib] = vb;
        idx[ib + 1] = vb + 1;
        idx[ib + 2] = vb + 2;
        idx[ib + 3] = vb;
        idx[ib + 4] = vb + 2;
        idx[ib + 5] = vb + 3;
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('color', this.colAttr);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: opts.fog ?? false,
      toneMapped: opts.toneMapped ?? !(opts.emissive ?? false),
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      depthWrite: opts.depthWrite ?? !(opts.transparent ?? false),
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = opts.name ?? 'voxelBoxBatch';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.userData.noBatch = true;
    if (opts.renderOrder != null) this.mesh.renderOrder = opts.renderOrder;
  }

  reset() {
    this.count = 0;
  }

  /** Push one axis-aligned voxel box [cx-hx..cx+hx, cy-hy..cy+hy, cz-hz..cz+hz]. */
  push(
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    hex: number,
    topHex?: number,
    botHex?: number,
  ) {
    if (this.count >= this.maxBoxes || hx <= 0 || hy <= 0 || hz <= 0) return;
    const b = this.count++;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;

    const p = this.pos;
    const c = this.col;
    let vo = b * 24 * 3;

    const writeFace = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      dx: number, dy: number, dz: number,
      ex: number, ey: number, ez: number,
      fHex: number, mul: number,
    ) => {
      tmpCol.setHex(fHex);
      const r = Math.min(1, tmpCol.r * mul);
      const g = Math.min(1, tmpCol.g * mul);
      const bl = Math.min(1, tmpCol.b * mul);
      p[vo] = ax; p[vo + 1] = ay; p[vo + 2] = az; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
      p[vo] = bx; p[vo + 1] = by; p[vo + 2] = bz; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
      p[vo] = dx; p[vo + 1] = dy; p[vo + 2] = dz; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
      p[vo] = ex; p[vo + 1] = ey; p[vo + 2] = ez; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
    };

    const s = this.shade;
    // +Y top
    writeFace(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, topHex ?? hex, s ? 1.12 : 1.0);
    // -Y bottom (important for smoke underside fire-lit glow & overhead lightning!)
    writeFace(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, botHex ?? hex, s ? 0.62 : 1.0);
    // +Z south (facing camera)
    writeFace(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, hex, s ? 0.96 : 1.0);
    // -Z north
    writeFace(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, hex, s ? 0.72 : 1.0);
    // +X east
    writeFace(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, hex, s ? 0.86 : 1.0);
    // -X west
    writeFace(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, hex, s ? 0.78 : 1.0);
  }

  /** Push a box spanning [x0..x1, y0..y1, z0..z1]. */
  pushBounds(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number, topHex?: number, botHex?: number) {
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
    this.push(cx, cy, cz, Math.abs(x1 - x0) * 0.5, Math.abs(y1 - y0) * 0.5, Math.abs(z1 - z0) * 0.5, hex, topHex, botHex);
  }

  /** Push a strictly axis-aligned segment between two orthogonal endpoints (x, y, or z axis). */
  pushOrthoSeg(ax: number, ay: number, az: number, bx: number, by: number, bz: number, halfThick: number, hex: number) {
    const cx = (ax + bx) * 0.5, cy = (ay + by) * 0.5, cz = (az + bz) * 0.5;
    const hx = Math.abs(bx - ax) * 0.5 + halfThick;
    const hy = Math.abs(by - ay) * 0.5 + halfThick;
    const hz = Math.abs(bz - az) * 0.5 + halfThick;
    this.push(cx, cy, cz, hx, hy, hz, hex);
  }

  commit() {
    this.geo.setDrawRange(0, this.count * 36);
    if (this.count > 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0;
  }

  get activeCount(): number { return this.count; }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ------------------------------------------------------------------ Pure-WebGL1 Soft-Glow Jagged Lightning Light Ribbon Batch
let _lightningGlowTex: THREE.CanvasTexture | null = null;
function getLightningGlowTex(): THREE.CanvasTexture {
  if (_lightningGlowTex) return _lightningGlowTex;
  const W = 64, H = 16;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0.00, 'rgba(90, 120, 255, 0.00)');
  grad.addColorStop(0.22, 'rgba(120, 150, 255, 0.24)');
  grad.addColorStop(0.42, 'rgba(185, 205, 255, 0.72)');
  grad.addColorStop(0.50, 'rgba(255, 255, 255, 1.00)');
  grad.addColorStop(0.58, 'rgba(185, 205, 255, 0.72)');
  grad.addColorStop(0.78, 'rgba(120, 150, 255, 0.24)');
  grad.addColorStop(1.00, 'rgba(90, 120, 255, 0.00)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _lightningGlowTex = tex;
  return tex;
}

const _ribDir = new THREE.Vector3();
const _ribToCam = new THREE.Vector3();
const _ribSide = new THREE.Vector3();

/**
 * Dynamic camera-facing light-ribbon batch (1 draw call, pure WebGL1):
 * renders lightning as real LIGHT — razor-thin blazing core + soft additive atmospheric glow halo,
 * NEVER opaque milky-white blocky pipes!
 */
export class LightningRibbonBatch {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private count = 0;

  constructor(
    readonly maxSegs: number,
    opts: {
      name?: string;
      additive?: boolean;
      useGlowTex?: boolean;
      opacity?: number;
      renderOrder?: number;
    } = {},
  ) {
    const vCount = maxSegs * 4;
    const iCount = maxSegs * 6;
    this.pos = new Float32Array(vCount * 3);
    this.col = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    for (let s = 0; s < maxSegs; s++) {
      const vb = s * 4;
      const ib = s * 6;
      uv[(vb + 0) * 2] = 0; uv[(vb + 0) * 2 + 1] = 0;
      uv[(vb + 1) * 2] = 1; uv[(vb + 1) * 2 + 1] = 0;
      uv[(vb + 2) * 2] = 1; uv[(vb + 2) * 2 + 1] = 1;
      uv[(vb + 3) * 2] = 0; uv[(vb + 3) * 2 + 1] = 1;
      idx[ib + 0] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
      idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('color', this.colAttr);
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);

    const additive = opts.additive ?? false;
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      map: opts.useGlowTex ? getLightningGlowTex() : null,
      transparent: true,
      opacity: opts.opacity ?? 1.0,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = opts.name ?? 'lightningRibbonBatch';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.userData.noBatch = true;
    if (opts.renderOrder != null) this.mesh.renderOrder = opts.renderOrder;
  }

  reset() { this.count = 0; }

  /** Push one camera-facing light ribbon segment from (ax,ay,az) to (bx,by,bz) with end half-widths wA -> wB. */
  pushSeg(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    wA: number, wB: number,
    hex: number,
    intensity = 1.0,
  ) {
    if (this.count >= this.maxSegs) return;
    _ribDir.set(bx - ax, by - ay, bz - az);
    const len = _ribDir.length();
    if (len < 1e-4) return;
    _ribDir.multiplyScalar(1 / len);

    const camP = worldCamera ? worldCamera.position : tmpVecA.set(0, 6, 16);
    _ribToCam.set(camP.x - (ax + bx) * 0.5, camP.y - (ay + by) * 0.5, camP.z - (az + bz) * 0.5);
    _ribSide.crossVectors(_ribDir, _ribToCam);
    if (_ribSide.lengthSq() < 1e-6) _ribSide.set(1, 0, 0);
    else _ribSide.normalize();

    const s = this.count++;
    const sx = _ribSide.x, sy = _ribSide.y, sz = _ribSide.z;
    // Slight end overlap along segment axis eliminates cracks at sharp lightning bends
    const ext = Math.min(len * 0.15, Math.max(wA, wB) * 0.45);
    const aX = ax - _ribDir.x * ext, aY = ay - _ribDir.y * ext, aZ = az - _ribDir.z * ext;
    const bX = bx + _ribDir.x * ext, bY = by + _ribDir.y * ext, bZ = bz + _ribDir.z * ext;

    tmpCol.setHex(hex);
    const r = tmpCol.r * intensity, g = tmpCol.g * intensity, bl = tmpCol.b * intensity;
    const p = this.pos, c = this.col;
    let vo = s * 12;
    p[vo] = aX - sx * wA; p[vo + 1] = aY - sy * wA; p[vo + 2] = aZ - sz * wA; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
    p[vo] = aX + sx * wA; p[vo + 1] = aY + sy * wA; p[vo + 2] = aZ + sz * wA; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
    p[vo] = bX + sx * wB; p[vo + 1] = bY + sy * wB; p[vo + 2] = bZ + sz * wB; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl; vo += 3;
    p[vo] = bX - sx * wB; p[vo + 1] = bY - sy * wB; p[vo + 2] = bZ - sz * wB; c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl;
  }

  commit() {
    this.geo.setDrawRange(0, this.count * 6);
    if (this.count > 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Generate a natural organic jagged 3D lightning polyline with fine tapering forks (NOT 90° plumbing pipes!). */
export function buildJaggedBoltSegs(
  from: THREE.Vector3,
  to: THREE.Vector3,
  seed: number,
  branchCount: number,
): OrthoSeg[] {
  const rng = makeRng(seed);
  const segs: OrthoSeg[] = [];
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const dist = Math.max(1.2, Math.hypot(dx, dy, dz));
  const steps = Math.max(10, Math.min(20, Math.round(dist * 1.15)));

  // Build perpendicular jitter basis orthogonal to bolt axis
  const dir = tmpVecA.set(dx / dist, dy / dist, dz / dist);
  const upRef = Math.abs(dir.y) > 0.92 ? tmpVecB.set(0, 0, 1) : tmpVecB.set(0, 1, 0);
  const perp1 = new THREE.Vector3().crossVectors(dir, upRef).normalize();
  const perp2 = new THREE.Vector3().crossVectors(dir, perp1).normalize();

  const amp = Math.min(2.1, Math.max(0.38, dist * 0.095));
  const pts: THREE.Vector3[] = [from.clone()];
  let walk1 = 0, walk2 = 0;
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const env = Math.sin(u * Math.PI);
    // Natural random-walk jitter + crisp high-frequency lightning kinks (tighter near tip!)
    walk1 = walk1 * 0.48 + (rng() - 0.5) * 1.75;
    walk2 = walk2 * 0.48 + (rng() - 0.5) * 1.15;
    const kink1 = (rng() - 0.5) * 0.95;
    const kink2 = (rng() - 0.5) * 0.60;
    const p = new THREE.Vector3(
      from.x + dx * u,
      from.y + dy * u,
      from.z + dz * u,
    );
    p.addScaledVector(perp1, (walk1 + kink1) * amp * env);
    p.addScaledVector(perp2, (walk2 + kink2) * amp * env * 0.65);
    pts.push(p);
  }
  pts.push(to.clone());

  for (let i = 0; i < pts.length - 1; i++) {
    const u = i / Math.max(1, pts.length - 1);
    const tier: 0 | 1 | 2 = u < 0.35 ? 0 : u < 0.72 ? 1 : 2;
    segs.push({
      ax: pts[i].x, ay: pts[i].y, az: pts[i].z,
      bx: pts[i + 1].x, by: pts[i + 1].y, bz: pts[i + 1].z,
      tier,
      keep: rng(),
    });
  }

  // Organic tapering forks + razor-thin secondary sub-twigs branching off mid/upper vertices
  const bCount = Math.min(branchCount, Math.max(0, pts.length - 3));
  for (let bi = 0; bi < bCount; bi++) {
    const idx = 1 + Math.floor(((bi + 0.35 + rng() * 0.45) / Math.max(1, bCount)) * (pts.length - 3));
    const start = pts[Math.min(pts.length - 2, idx)];
    const sideSign = bi % 2 === 0 ? 1 : -1;
    const bLen = Math.max(1.1, dist * (0.17 + rng() * 0.16));
    const bSteps = 3 + (rng() < 0.55 ? 1 : 0);
    let cx = start.x, cy = start.y, cz = start.z;
    const bDir = new THREE.Vector3(
      dir.x * 0.58 + perp1.x * sideSign * (0.55 + rng() * 0.35) + perp2.x * (rng() - 0.5) * 0.4,
      dir.y * 0.58 - 0.22 + (rng() - 0.5) * 0.25,
      dir.z * 0.58 + perp1.z * sideSign * (0.55 + rng() * 0.35) + perp2.z * (rng() - 0.5) * 0.4,
    ).normalize();
    for (let s = 0; s < bSteps; s++) {
      const sl = Math.max(0.28, (bLen / bSteps) * (1.0 - s * 0.16));
      const nx = cx + bDir.x * sl + (rng() - 0.5) * sl * 0.58;
      const ny = cy + bDir.y * sl + (rng() - 0.5) * sl * 0.32;
      const nz = cz + bDir.z * sl + (rng() - 0.5) * sl * 0.48;
      const k = rng() * 0.72;
      if (Math.hypot(nx - cx, ny - cy, nz - cz) >= 0.20) {
        segs.push({ ax: cx, ay: cy, az: cz, bx: nx, by: ny, bz: nz, tier: s < 2 ? 3 : 4, keep: k });
      }
      if (s === 0 && rng() < 0.72) {
        // Sub-twig fork (always long enough to render cleanly without stubby bowtie artifacts)
        const twL = Math.max(0.32, sl * (0.68 + rng() * 0.42));
        const tx = nx + (perp1.x * -sideSign * 0.6 + bDir.x * 0.5) * twL;
        const ty = ny + (bDir.y * 0.6 - 0.35) * twL;
        const tz = nz + (perp1.z * -sideSign * 0.6 + bDir.z * 0.5) * twL;
        if (Math.hypot(tx - nx, ty - ny, tz - nz) >= 0.22) {
          segs.push({ ax: nx, ay: ny, az: nz, bx: tx, by: ty, bz: tz, tier: 4, keep: k * 0.7 });
        }
      }
      cx = nx; cy = ny; cz = nz;
    }
  }
  return segs;
}

// ================================================================== PART I: LIGHTNING SYSTEM (雷)

export interface Conductor {
  id: string;
  pos: () => THREE.Vector3 | null;
  radius?: number;
  onConduct?: () => void;
}

export interface LightningStrikeOpts {
  /** Strike top point (cloud origin). */
  from: THREE.Vector3;
  /** Strike ground / impact point. */
  to: THREE.Vector3;
  /** Random seed for unique Han-fretwork orthogonal bolt pattern. */
  seed?: number;
  /** Trunk core half-width in metres (default 0.16; boss setpiece bolts ~0.24-0.36). */
  thickness?: number;
  /** Number of orthogonal side branches (default 3). */
  branches?: number;
  /** Number of restrikes on the exact same channel (default 2, i.e. 3 total flashes). */
  restrikes?: number;
  /** Full-screen flash-white frame 0 -> B&W silhouette frame 1 -> recover (default true). */
  screenFlash?: boolean;
  /** Scale of screen flash & silhouette intensity (default 1.0; use 0.25 for rapid combat spells). */
  flashStrength?: number;
  /** Play distance-delayed thunder sound & shake (default true). */
  sound?: boolean;
  /** Optional custom thunder cue name (defaults to 'thunder'). */
  soundCue?: Cue;
  /** Optional volume override for the delayed thunder cue (0..1). */
  soundVol?: number;
  /** Whether to layer a heavy 'boom' with thunder (defaults to thick >= 0.24). */
  soundHeavy?: boolean;
  /** Override sound delay in seconds (otherwise computed from camera distance). */
  soundDelay?: number;
  /** Shake multiplier when thunder arrives (default 0.45). */
  shakeAmt?: number;
  /** Spawn orthogonal creeping brick-joint ground arcs at `to` (default true). */
  groundArcs?: boolean;
  /** Number of ground arc paths (default 4). */
  groundArcCount?: number;
  /** Target reach of ground arcs in metres (default 4.2, within 3-5m). */
  groundArcReach?: number;
  /** Allow jumping onto nearby registered metallic conductors (default true). */
  conduct?: boolean;
  /** Char wood & burst sparks/ignition at strike point (default false). */
  charWood?: boolean;
  /** Optional ignition callback when charWood is true. */
  onIgnite?: (at: THREE.Vector3) => void;
  /** Optional point-light flash intensity (default 12; set 0 for far background bolts). */
  lightIntensity?: number;
  /** Optional hold duration in seconds for the B&W silhouette frame (default 0.018s; use ~0.11s for cloud-punch strobe beats). */
  silhouetteHold?: number;
  /** Optional intermediate bend waypoint (e.g. "雷认铜" deflected bolt: sky -> bendAt -> copper target). */
  bendAt?: THREE.Vector3;
  /** Optional aborted faint leader tip continuing partway toward the original ground point after bendAt. */
  abortedTo?: THREE.Vector3;
  /** Optional ground origin for ground arcs (defaults to `to` when omitted). */
  groundArcFrom?: THREE.Vector3;
}

interface OrthoSeg {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  /** 0 = upper trunk (thickest), 1 = mid trunk, 2 = lower trunk (finest), 3 = primary branch, 4 = secondary sub-twig */
  tier: 0 | 1 | 2 | 3 | 4;
  /** Deterministic dropout order for broken afterimage segments (0..1) */
  keep: number;
}

interface BoltElbow {
  x: number; y: number; z: number;
  tier: 0 | 1 | 2 | 3 | 4;
  keep: number;
}

interface ActiveBolt {
  segs: OrthoSeg[];
  elbows: BoltElbow[];
  age: number;
  maxAge: number;
  thick: number;
  /** Pulse timestamps & strengths: [time, intensity] */
  pulses: Array<{ t: number; power: number; fired: boolean }>;
  screenFlash: boolean;
  flashStrength: number;
  to: THREE.Vector3;
  lightIntensity: number;
}

interface GroundArcStep {
  ax: number; az: number;
  bx: number; bz: number;
  y: number;
  bornAt: number;
  dieAt: number;
}

interface ActiveGroundArc {
  steps: GroundArcStep[];
  age: number;
  maxAge: number;
  thick: number;
}

interface DelayedThunder {
  remain: number;
  vol: number;
  shakeAmt: number;
  heavy: boolean;
  soundCue: Cue;
}

interface CharSpot {
  x: number; y: number; z: number;
  age: number;
  maxAge: number;
  seed: number;
}

interface BoltSpark {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number;
  size: number;
  col: number;
}

/**
 * Generate a strictly orthogonal Han-dynasty cloud-thunder fretwork (汉代雷纹/回纹) bolt from `from` to `to`:
 *   - 3-tier main trunk taper (thickest exiting clouds -> medium mid -> finest near impact)
 *   - Irregular variable step lengths, fracturing tighter & sharper near the strike point (never pipe-like!)
 *   - Finer primary branches forking 1-2 short secondary sub-twigs
 *   - Bright 1-cell elbow highlights at every 90° corner
 *   - ZERO diagonals, ZERO curves!
 */
function buildOrthoBolt(
  from: THREE.Vector3,
  to: THREE.Vector3,
  seed: number,
  branchCount: number,
): { segs: OrthoSeg[]; elbows: BoltElbow[] } {
  const rng = makeRng(seed);
  const segs: OrthoSeg[] = [];
  const elbows: BoltElbow[] = [];

  const totalH = Math.max(1.8, from.y - to.y);
  let cx = from.x;
  let cy = from.y;
  let cz = from.z;

  // Variable vertical break points: bold upper drops -> mixed mid -> tighter fractured lower kinks near impact!
  const yBreaks: number[] = [];
  let prog = 0;
  while (prog < 0.94) {
    const stepFrac = prog < 0.34
      ? (0.14 + rng() * 0.14)      // upper cloud exit: bold longer drops
      : prog < 0.68
        ? (0.075 + rng() * 0.105)  // mid trunk: irregular mix of short & medium drops
        : (0.042 + rng() * 0.058); // lower third: tight rapid jagged fractures near impact!
    prog = Math.min(1.0, prog + stepFrac);
    if (prog > 0.95) prog = 1.0;
    yBreaks.push(prog);
  }
  if (yBreaks[yBreaks.length - 1] < 1.0) yBreaks.push(1.0);

  const branchAnchors: Array<{ x: number; y: number; z: number; frac: number }> = [];
  let lastDirX = rng() < 0.5 ? -1 : 1;

  for (let i = 0; i < yBreaks.length; i++) {
    const frac = yBreaks[i];
    const targetY = i === yBreaks.length - 1 ? to.y : from.y - totalH * frac;
    const tier: 0 | 1 | 2 = frac < 0.36 ? 0 : frac < 0.70 ? 1 : 2;

    // 1. Vertical drop (strictly along Y)
    const segKeep = rng();
    segs.push({ ax: cx, ay: cy, az: cz, bx: cx, by: targetY, bz: cz, tier, keep: segKeep });
    cy = targetY;

    if (i < yBreaks.length - 1) {
      elbows.push({ x: cx, y: cy, z: cz, tier, keep: segKeep });

      // 2. Irregular right-angle horizontal jog (alternates direction mostly, with occasional double-step fretwork!)
      const env = Math.sin(frac * Math.PI);
      const wantX = from.x + (to.x - from.x) * frac;
      const wantZ = from.z + (to.z - from.z) * frac;
      const baseJog = frac < 0.36
        ? Math.min(2.6, Math.max(0.85, totalH * 0.115))
        : frac < 0.70
          ? Math.min(2.0, Math.max(0.55, totalH * 0.082))
          : Math.min(1.2, Math.max(0.32, totalH * 0.048));

      // Mostly alternate ±X for sharp lightning zig-zag, with irregular lengths (short vs long)
      if (rng() < 0.76) lastDirX = -lastDirX;
      const lenK = rng() < 0.35 ? (0.38 + rng() * 0.32) : (0.75 + rng() * 0.75);
      const nx = wantX + lastDirX * baseJog * lenK * (0.45 + 0.55 * env);
      const snappedX = Math.round(nx / 0.22) * 0.22;
      if (Math.abs(snappedX - cx) > 0.16) {
        const hk = rng();
        segs.push({ ax: cx, ay: cy, az: cz, bx: snappedX, by: cy, bz: cz, tier, keep: hk });
        cx = snappedX;
        elbows.push({ x: cx, y: cy, z: cz, tier, keep: hk });
      }

      // Occasional orthogonal Z depth jog (3D Han fretwork return!)
      if (rng() < 0.38 && i > 0 && i < yBreaks.length - 2) {
        const nz = wantZ + (rng() < 0.5 ? -1 : 1) * baseJog * (0.35 + rng() * 0.45);
        const snappedZ = Math.round(nz / 0.22) * 0.22;
        if (Math.abs(snappedZ - cz) > 0.16) {
          const zk = rng();
          segs.push({ ax: cx, ay: cy, az: cz, bx: cx, by: cy, bz: snappedZ, tier, keep: zk });
          cz = snappedZ;
          elbows.push({ x: cx, y: cy, z: cz, tier, keep: zk });
        }
      }
      branchAnchors.push({ x: cx, y: cy, z: cz, frac });
    } else {
      // Final crisp right-angle snap onto exact impact (to.x, to.y, to.z)
      if (Math.abs(to.x - cx) > 0.06) {
        elbows.push({ x: cx, y: cy, z: cz, tier: 2, keep: rng() });
        segs.push({ ax: cx, ay: cy, az: cz, bx: to.x, by: cy, bz: cz, tier: 2, keep: rng() });
        cx = to.x;
      }
      if (Math.abs(to.z - cz) > 0.06) {
        elbows.push({ x: cx, y: cy, z: cz, tier: 2, keep: rng() });
        segs.push({ ax: cx, ay: cy, az: cz, bx: cx, by: cy, bz: to.z, tier: 2, keep: rng() });
        cz = to.z;
      }
    }
  }

  // 3. Finer primary orthogonal branches (tier 3) + 1–2 short secondary sub-twigs forked off each branch (tier 4)!
  const picked = new Set<number>();
  const bCount = Math.min(branchCount, branchAnchors.length);
  for (let bi = 0; bi < bCount; bi++) {
    // Prefer upper & mid elbows so branches cascade naturally downward
    let idx = Math.floor(rng() * Math.max(1, Math.floor(branchAnchors.length * 0.78)));
    for (let tries = 0; tries < 8 && picked.has(idx); tries++) idx = (idx + 1) % branchAnchors.length;
    picked.add(idx);
    const eb = branchAnchors[idx];
    let bx = eb.x, by = eb.y, bz = eb.z;
    const dirX = (bi % 2 === 0 ? 1 : -1) * (rng() < 0.2 ? -1 : 1);
    const bScale = Math.min(2.1, Math.max(0.65, totalH * 0.088));
    const bSteps = 2 + (rng() < 0.6 ? 1 : 0);

    for (let s = 0; s < bSteps; s++) {
      // Horizontal step out
      const dx = dirX * (0.45 + rng() * 0.85) * bScale * (1 - s * 0.22);
      const nx = bx + Math.round(dx / 0.22) * 0.22;
      const k1 = rng() * 0.72;
      segs.push({ ax: bx, ay: by, az: bz, bx: nx, by, bz, tier: 3, keep: k1 });
      bx = nx;
      elbows.push({ x: bx, y: by, z: bz, tier: 3, keep: k1 });

      // Vertical step down
      const dy = -(0.55 + rng() * 0.90) * bScale * (1 - s * 0.20);
      const ny = Math.max(to.y + 0.45, by + dy);
      const k2 = rng() * 0.65;
      segs.push({ ax: bx, ay: by, az: bz, bx, by: ny, bz, tier: 3, keep: k2 });
      by = ny;

      // Fork 1–2 razor-thin secondary sub-twigs (tier 4) off the branch elbows!
      if (s < 2 && rng() < 0.78) {
        const subDir = rng() < 0.5 ? dirX : -dirX;
        const sx1 = bx + Math.round((subDir * (0.35 + rng() * 0.55) * bScale * 0.65) / 0.20) * 0.20;
        const sy1 = Math.max(to.y + 0.3, by - (0.40 + rng() * 0.55) * bScale * 0.6);
        const tk = rng() * 0.55;
        segs.push({ ax: bx, ay: by, az: bz, bx: sx1, by, bz, tier: 4, keep: tk });
        elbows.push({ x: sx1, y: by, z: bz, tier: 4, keep: tk });
        segs.push({ ax: sx1, ay: by, az: bz, bx: sx1, by: sy1, bz, tier: 4, keep: tk * 0.85 });
      }

      if (s === 0 && rng() < 0.45) {
        const dz = (rng() < 0.5 ? -1 : 1) * (0.38 + rng() * 0.45) * bScale * 0.5;
        const nz = bz + Math.round(dz / 0.22) * 0.22;
        segs.push({ ax: bx, ay: by, az: bz, bx, by, bz: nz, tier: 3, keep: rng() * 0.55 });
        bz = nz;
      }
    }
  }

  return { segs, elbows };
}

/** Build a short orthogonal conductor-to-conductor jump arc between two 3D points. */
function buildConductorArc(a: THREE.Vector3, b: THREE.Vector3, seed: number): OrthoSeg[] {
  const rng = makeRng(seed);
  const segs: OrthoSeg[] = [];
  const midX = a.x + (b.x - a.x) * (0.35 + rng() * 0.3);
  const peakY = Math.max(a.y, b.y) + 0.45 + rng() * 0.75;
  const midZ = a.z + (b.z - a.z) * (0.35 + rng() * 0.3);

  const pts: Array<[number, number, number]> = [
    [a.x, a.y, a.z],
    [a.x, peakY, a.z],
    [midX, peakY, a.z],
    [midX, peakY, midZ],
    [b.x, peakY, midZ],
    [b.x, peakY, b.z],
    [b.x, b.y, b.z],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    if (Math.abs(p1[0] - p0[0]) + Math.abs(p1[1] - p0[1]) + Math.abs(p1[2] - p0[2]) < 0.05) continue;
    segs.push({ ax: p0[0], ay: p0[1], az: p0[2], bx: p1[0], by: p1[1], bz: p1[2], tier: 2, keep: rng() });
  }
  return segs;
}

/**
 * Build stepped orthogonal brick-joint ground arcs radiating 3–5m from impact point.
 * Each arc jumps 1–2 grid cells, pauses briefly, then jumps again along ±X / ±Z brick joints.
 */
function buildGroundCreepArcs(
  at: THREE.Vector3,
  seed: number,
  count: number,
  reach: number,
): ActiveGroundArc[] {
  const rng = makeRng(seed ^ 0x51a3c7);
  const arcs: ActiveGroundArc[] = [];
  const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const cell = 0.63; // ~9 voxels = half a Han courtyard flagstone

  for (let i = 0; i < count; i++) {
    let dirIdx = (i + Math.floor(rng() * 4)) % 4;
    let cx = Math.round(at.x / cell) * cell;
    let cz = Math.round(at.z / cell) * cell;
    const y = at.y + 0.06;
    const steps: GroundArcStep[] = [];
    let t = 0.014 + i * 0.008;
    let dist = 0;
    let guard = 0;

    while (dist < reach && guard < 12) {
      guard++;
      const [dx, dz] = dirs[dirIdx];
      const cells = rng() < 0.45 ? 2 : 1;
      const nx = cx + dx * cells * cell;
      const nz = cz + dz * cells * cell;
      const stepLife = 0.085 + rng() * 0.055;
      steps.push({ ax: cx, az: cz, bx: nx, bz: nz, y, bornAt: t, dieAt: t + stepLife });
      cx = nx;
      cz = nz;
      dist += cells * cell;
      // Pause briefly (22-44ms) before jumping the next orthogonal cell along brick joints!
      t += 0.022 + rng() * 0.022;
      // Turn 90° along brick seam ~60% of the time (never reverse straight back)
      if (rng() < 0.62) {
        dirIdx = (dirIdx + (rng() < 0.5 ? 1 : 3)) % 4;
      }
    }
    const maxAge = steps.length ? steps[steps.length - 1].dieAt + 0.04 : 0.25;
    arcs.push({ steps, age: 0, maxAge, thick: 0.095 });
  }
  return arcs;
}

/**
 * Unified pure-voxel LightningSystem (only 3 draw calls total: sheath + core + sparks/chars!).
 * Designed to be mounted once per arena/setpiece and reused by both setpieces and combat spells.
 */
export class LightningSystem {
  readonly group = new THREE.Group();
  private haloBatch: LightningRibbonBatch;
  private coreBatch: LightningRibbonBatch;
  private charBatch: VoxelBoxBatch;
  private flashLight: THREE.PointLight | null = null;

  private bolts: ActiveBolt[] = [];
  private groundArcs: ActiveGroundArc[] = [];
  private thunders: DelayedThunder[] = [];
  private chars: CharSpot[] = [];
  private sparks: BoltSpark[] = [];
  private conductors: Conductor[] = [];

  private flashState: { phase: 'none' | 'white' | 'sil' | 'recover'; t: number; strength: number; silHold: number; fresh: boolean } = {
    phase: 'none', t: 0, strength: 0, silHold: 0.018, fresh: false,
  };
  private ownsGrade = false;
  get owningGrade(): boolean { return this.ownsGrade; }
  private seedCounter = 1337;
  private lightDecay = 0;
  private restrikeExpT = 0;
  private restrikeBaseExp = 1.05;

  constructor(opts: { parent?: THREE.Object3D; withLight?: boolean; maxBoxes?: number } = {}) {
    this.group.name = 'elementFxLightning';
    const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
    const cap = Math.round((opts.maxBoxes ?? 720) * qRatio);

    // Soft additive electric violet-blue glow halo surrounding the razor-thin lightning core (ZERO milky pipes!)
    this.haloBatch = new LightningRibbonBatch(cap, {
      name: 'lightningHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.62,
      renderOrder: 14,
    });
    // Razor-thin blazing white-blue inner core (1-2 voxels thin, organic jagged path!)
    this.coreBatch = new LightningRibbonBatch(cap, {
      name: 'lightningCore',
      additive: true,
      useGlowTex: false,
      opacity: 0.96,
      renderOrder: 15,
    });
    // Charred wood scars + flying electric/fire sparks
    this.charBatch = new VoxelBoxBatch(Math.round(280 * qRatio), {
      name: 'lightningCharSparks',
      emissive: false,
      shade: true,
      renderOrder: 12,
      toneMapped: true,
    });

    this.haloBatch.mesh.userData.cineHdrBoost = [0.95, 1.05, 1.55];
    this.coreBatch.mesh.userData.cineHdrBoost = [1.55, 1.68, 2.15];
    registerPostDofLayer(this.haloBatch.mesh);
    registerPostDofLayer(this.coreBatch.mesh);

    this.group.add(this.haloBatch.mesh, this.coreBatch.mesh, this.charBatch.mesh);

    if (opts.withLight !== false) {
      this.flashLight = new THREE.PointLight(0xc8dcff, 0, 42, 1.30);
      this.flashLight.position.set(0, 8, -4);
      this.group.add(this.flashLight);
    }

    (opts.parent ?? worldScene).add(this.group);
  }

  registerConductor(c: Conductor) {
    this.conductors = this.conductors.filter(x => x.id !== c.id);
    this.conductors.push(c);
  }

  clearConductors() {
    this.conductors.length = 0;
  }

  /** Trigger a natural jagged lightning strike (thin bright core + soft glow halo + real local contrast lighting)! */
  strike(o: LightningStrikeOpts) {
    const seed = o.seed ?? (++this.seedCounter * 7919);
    const thick = o.thickness ?? 0.12;
    const branches = o.branches ?? 3;
    const restrikes = o.restrikes ?? 2;
    const segs = o.bendAt
      ? [
          ...buildJaggedBoltSegs(o.from, o.bendAt, seed, Math.max(1, Math.floor(branches * 0.6))),
          ...buildJaggedBoltSegs(o.bendAt, o.to, seed + 97, branches),
          ...(o.abortedTo
            ? buildJaggedBoltSegs(o.bendAt, o.abortedTo, seed + 193, 0).map(s => ({ ...s, tier: 3 as const }))
            : []),
        ]
      : buildJaggedBoltSegs(o.from, o.to, seed, branches);
    const elbows: BoltElbow[] = [];

    // Build exact restrike pulse schedule:
    // Main flash at t=0 (power 1.0), Restrike 1 at ~0.095s (power 0.74), Restrike 2 at ~0.145s (power 0.48), optional Restrike 3 at ~0.22s (power 0.32)
    const rng = makeRng(seed ^ 0x2b91);
    const pulses: Array<{ t: number; power: number; fired: boolean }> = [
      { t: 0, power: 1.0, fired: true },
    ];
    const rTimes = [0.094 + rng() * 0.008, 0.146 + rng() * 0.010, 0.215 + rng() * 0.025];
    const rPowers = [0.74, 0.48, 0.32];
    for (let i = 0; i < Math.min(3, restrikes); i++) {
      pulses.push({ t: rTimes[i], power: rPowers[i], fired: false });
    }
    const lastPulseT = pulses[pulses.length - 1].t;
    const maxAge = lastPulseT + 0.11;

    this.bolts.push({
      segs,
      elbows,
      age: 0,
      maxAge,
      thick,
      pulses,
      screenFlash: o.screenFlash ?? true,
      flashStrength: o.flashStrength ?? 1.0,
      to: o.to.clone(),
      lightIntensity: o.lightIntensity ?? 12.0,
    });

    // Immediate frame-0 flash-white -> frame-1 B&W silhouette reaction!
    if ((o.screenFlash ?? true) && (o.flashStrength ?? 1.0) > 0.05) {
      this.triggerScreenReaction(o.flashStrength ?? 1.0, o.silhouetteHold ?? 0.018);
    }

    // Immediate impact point light flash
    if (this.flashLight && (o.lightIntensity ?? 12.0) > 0) {
      this.flashLight.position.set(o.to.x, Math.min(12, o.to.y + 4.8), o.to.z);
      this.flashLight.intensity = o.lightIntensity ?? 12.0;
      this.lightDecay = 1.0;
    }

    // Impact sparks burst (crisp electric white + violet + warm impact sparks)
    this.burstSparks(o.to, o.charWood ? 22 : 14, o.charWood ? 0xff9828 : 0xd4c8ff, o.charWood ?? false);

    // Ground creeping orthogonal brick-joint arcs (3-5m reach)
    if (o.groundArcs !== false) {
      const arcCount = Math.max(2, Math.round((o.groundArcCount ?? 4) * Math.max(0.5, effectLimit(100) / 100)));
      const reach = o.groundArcReach ?? 4.2;
      const arcs = buildGroundCreepArcs(o.groundArcFrom ?? o.to, seed, arcCount, reach);
      for (const a of arcs) this.groundArcs.push(a);
    }

    // Conductor-to-conductor orthogonal jump arcs (bell, braziers, weapons!)
    if (o.conduct !== false && this.conductors.length > 0) {
      this.tryConductFrom(o.to, seed + 41);
    }

    // Wood charring & ignition
    if (o.charWood) {
      this.chars.push({ x: o.to.x, y: o.to.y, z: o.to.z, age: 0, maxAge: 9.0, seed });
      o.onIgnite?.(o.to.clone());
    }

    // Distance-delayed thunder sound & shake (shake follows SOUND, NOT flash!)
    if (o.sound !== false) {
      let delay = o.soundDelay;
      if (delay == null) {
        const dist = worldCamera ? worldCamera.position.distanceTo(o.to) : 18;
        // Close strikes (~12-18m) nearly immediate (0.04-0.12s); far strikes (60-95m) arrive 1.0-1.45s later!
        delay = Math.max(0.03, Math.min(1.45, (dist - 12) / 52));
      }
      const vol = o.soundVol ?? Math.max(0.28, Math.min(1.0, 1.05 - delay * 0.45));
      this.thunders.push({
        remain: delay,
        vol,
        shakeAmt: o.shakeAmt ?? (thick >= 0.24 ? 0.56 : 0.28),
        heavy: o.soundHeavy ?? (thick >= 0.24),
        soundCue: o.soundCue ?? 'thunder',
      });
    }
  }

  /** Spawn a short orthogonal jump arc directly between two 3D points (e.g. metal conduction or boss staff charge). */
  arcBetween(a: THREE.Vector3, b: THREE.Vector3, opts: { seed?: number; thick?: number; life?: number } = {}) {
    const seed = opts.seed ?? (++this.seedCounter * 3571);
    const segs = buildConductorArc(a, b, seed);
    const life = opts.life ?? 0.16;
    this.bolts.push({
      segs,
      elbows: [],
      age: 0,
      maxAge: life,
      thick: opts.thick ?? 0.085,
      pulses: [
        { t: 0, power: 0.95, fired: true },
        { t: life * 0.48, power: 0.62, fired: false },
      ],
      screenFlash: false,
      flashStrength: 0,
      to: b.clone(),
      lightIntensity: 0,
    });
    this.burstSparks(b, 8, 0xd8d0ff, false);
  }

  /**
   * Spawn a creeping orthogonal electric arc tracing a closed/open list of perimeter waypoints
   * (used during Phase 2 Omen to outline the courtyard stone terrace that is about to tear free!).
   */
  spawnPerimeterTrace(waypoints: Array<[number, number]>, opts: { y?: number; stepMs?: number; holdS?: number; thick?: number } = {}) {
    const y = opts.y ?? 0.08;
    const stepS = (opts.stepMs ?? 28) / 1000;
    const holdS = opts.holdS ?? 0.85;
    const steps: GroundArcStep[] = [];
    let t = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const [x0, z0] = waypoints[i];
      const [x1, z1] = waypoints[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 1.4));
      for (let k = 0; k < n; k++) {
        const u0 = k / n, u1 = (k + 1) / n;
        const ax = x0 + (x1 - x0) * u0, az = z0 + (z1 - z0) * u0;
        const bx = x0 + (x1 - x0) * u1, bz = z0 + (z1 - z0) * u1;
        steps.push({ ax, az, bx, bz, y, bornAt: t, dieAt: t + holdS });
        t += stepS;
      }
    }
    const maxAge = t + holdS + 0.05;
    this.groundArcs.push({ steps, age: 0, maxAge, thick: opts.thick ?? 0.11 });
  }

  private tryConductFrom(origin: THREE.Vector3, seed: number) {
    const hitIds = new Set<string>();
    let cur = origin;
    for (let hop = 0; hop < 2; hop++) {
      let best: { c: Conductor; p: THREE.Vector3; d: number } | null = null;
      for (const c of this.conductors) {
        if (hitIds.has(c.id)) continue;
        const p = c.pos();
        if (!p) continue;
        const d = Math.hypot(p.x - cur.x, p.z - cur.z);
        const maxR = (c.radius ?? 1.0) + (hop === 0 ? 5.2 : 7.5);
        if (d > 0.45 && d <= maxR && (!best || d < best.d)) {
          best = { c, p, d };
        }
      }
      if (!best) break;
      hitIds.add(best.c.id);
      const fromPt = cur.clone();
      fromPt.y = Math.max(0.65, fromPt.y);
      const toPt = best.p.clone();
      toPt.y = Math.max(0.85, toPt.y);
      this.arcBetween(fromPt, toPt, { seed: seed + hop * 97, thick: 0.095 - hop * 0.02, life: 0.19 });
      best.c.onConduct?.();
      cur = toPt;
    }
  }

  private burstSparks(at: THREE.Vector3, n: number, col: number, hotFire: boolean) {
    const count = Math.max(4, Math.round(n * Math.max(0.5, effectLimit(100) / 100)));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.8;
      this.sparks.push({
        x: at.x + (Math.random() - 0.5) * 0.4,
        y: at.y + 0.15 + Math.random() * 0.45,
        z: at.z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(a) * spd,
        vy: 3.2 + Math.random() * 5.5,
        vz: Math.sin(a) * spd,
        age: 0,
        life: 0.25 + Math.random() * 0.35,
        size: 0.06 + Math.random() * 0.06,
        col: hotFire ? (i % 2 === 0 ? 0xffc840 : 0xff6e18) : (i % 3 === 0 ? 0xffffff : col),
      });
    }
  }

  private triggerScreenReaction(strength: number, silHold = 0.018) {
    this.flashState = { phase: 'white', t: 0, strength, silHold, fresh: true };
    this.ownsGrade = true;
    // Frame 0: crisp HIGH-CONTRAST impact punch (brights brighter, darks stay dark — NEVER milky white fog!)
    GRADE.flashCol.setHex(0xeaf2ff);
    GRADE.flash = Math.min(0.22, 0.20 * strength);
    GRADE.impact = Math.min(0.88, 0.85 * strength);
  }

  /** Step all active bolts, afterimages, restrikes, ground arcs, delayed thunder sounds, and screen reaction! */
  update(dt: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    // 1. Frame-exact high-contrast impact flash -> stark silhouette -> recover state machine (ZERO milky white veil!)
    if (this.flashState.phase !== 'none') {
      const st = this.flashState;
      if (st.fresh) {
        st.fresh = false;
        GRADE.flashCol.setHex(0xeaf2ff);
        GRADE.flash = Math.min(0.20, 0.18 * st.strength);
        GRADE.impact = Math.min(0.92, 0.88 * st.strength);
      } else {
        st.t += safeDt;
        if (st.phase === 'white') {
          st.phase = 'sil';
          st.t = 0;
          GRADE.flash = 0;
          GRADE.impact = Math.min(1.25, 1.20 * st.strength);
        } else if (st.phase === 'sil') {
          if (st.t >= st.silHold) {
            st.phase = 'recover';
            st.t = 0;
            GRADE.impact = 0;
            GRADE.flash = 0;
            this.ownsGrade = false;
            st.phase = 'none';
          } else {
            GRADE.flash = 0;
            GRADE.impact = Math.min(1.25, 1.20 * st.strength);
          }
        } else {
          st.phase = 'none';
          GRADE.impact = 0;
          GRADE.flash = 0;
          this.ownsGrade = false;
        }
      }
    }

    // 2. Distance-delayed thunder sound + shake (shake ALWAYS fires with thunder sound!)
    for (let i = this.thunders.length - 1; i >= 0; i--) {
      const th = this.thunders[i];
      th.remain -= safeDt;
      if (th.remain <= 0) {
        cue(th.soundCue, th.vol);
        if (th.heavy) cue('boom', th.vol * 0.72);
        shake(th.shakeAmt * TUNE.shake);
        this.thunders.splice(i, 1);
      }
    }

    // 3. Decay point light & crisp non-veil restrike illumination boost (ZERO gray-white haze on restrikes!)
    if (this.flashLight && this.lightDecay > 0) {
      this.lightDecay = Math.max(0, this.lightDecay - safeDt * 7.5);
      this.flashLight.intensity *= this.lightDecay;
      if (this.lightDecay <= 0.01) this.flashLight.intensity = 0;
    }
    if (this.restrikeExpT > 0) {
      this.restrikeExpT = Math.max(0, this.restrikeExpT - safeDt);
      if (this.restrikeExpT <= 0) GRADE.exposure = this.restrikeBaseExp;
    }

    // 4. Rebuild dynamic lightning light ribbons (soft additive halo + razor-thin bright core + sparks/chars)
    this.haloBatch.reset();
    this.coreBatch.reset();
    this.charBatch.reset();

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += safeDt;
      if (b.age >= b.maxAge) {
        this.bolts.splice(i, 1);
        continue;
      }

      // Check restrike triggers & compute current channel envelope from most recent pulse
      let lastPulse = b.pulses[0];
      for (const p of b.pulses) {
        if (b.age >= p.t) {
          lastPulse = p;
          if (!p.fired) {
            p.fired = true;
            // Restrike illumination pulse: NEVER apply semi-transparent GRADE.flash veil!
            // Instead brightly illuminate the lit scene & objects directly for 1-2 frames via strong point light + exposure lift!
            if (this.flashLight && b.lightIntensity > 0) {
              this.flashLight.position.set(b.to.x, Math.min(14, b.to.y + 5.5), b.to.z);
              this.flashLight.intensity = Math.max(18.0, b.lightIntensity * 1.45) * p.power;
              this.lightDecay = 1.0;
            }
            if (b.screenFlash && this.flashState.phase === 'none') {
              if (this.restrikeExpT <= 0) this.restrikeBaseExp = GRADE.exposure;
              GRADE.exposure = this.restrikeBaseExp * (1 + 0.44 * p.power * Math.min(1, b.flashStrength));
              this.restrikeExpT = 0.032; // crisp 2-frame object illumination boost, zero white fog!
            }
          }
        }
      }

      const since = b.age - lastPulse.t;
      const isMain = lastPulse.t === 0;
      // 4-step frame-by-frame afterimage decay:
      // Main pulse holds peak across Frame 0 (white flash) & Frame 1 (B&W silhouette), then thins & breaks cleanly across Frames 2-4!
      // Restrikes peak for 1 crisp frame, then thin/break over 2 frames!
      const peakEnd = isMain ? 0.036 : 0.016;
      const step1End = isMain ? 0.054 : 0.032;
      const step2End = isMain ? 0.072 : 0.046;
      const step3End = isMain ? 0.088 : 0.056;
      let env = 0;
      let keepCut = 0;
      let coreHex = 0xffffff;
      let sheathHex = 0xa488ff;
      if (since < peakEnd) {
        env = 1.0;
        keepCut = 0.0;
        coreHex = 0xffffff;
        sheathHex = 0xb498ff;
      } else if (since < step1End) {
        env = 0.72;
        keepCut = 0.12;
        coreHex = 0xeee8ff;
        sheathHex = 0x9474ff;
      } else if (since < step2End) {
        env = 0.48;
        keepCut = 0.36;
        coreHex = 0xc8b8ff;
        sheathHex = 0x7256e8;
      } else if (since < step3End) {
        env = 0.30;
        keepCut = 0.62;
        coreHex = 0x9484f0;
        sheathHex = 0x4e3cb8;
      } else {
        continue; // brief dark pause before restrike!
      }

      const strength = env * lastPulse.power;
      const tierWidth = (tier: number) =>
        tier === 0 ? 1.05 : tier === 1 ? 0.76 : tier === 2 ? 0.52 : tier === 3 ? 0.34 : 0.18;

      for (const s of b.segs) {
        const branchBias = s.tier === 4 ? 0.28 : s.tier === 3 ? 0.16 : 0;
        if (s.keep < keepCut + branchBias) continue;
        // Keep core razor-thin (1-2 voxels/px wide) so lightning reads as crisp electric LIGHT, never thick white pipes!
        const coreHalf = Math.min(0.085, Math.max(0.018, b.thick * 0.42 * tierWidth(s.tier) * strength));
        const haloHalf = coreHalf * (since < peakEnd ? 4.4 : 3.4);

        let ax = s.ax, ay = s.ay, az = s.az, bx = s.bx, by = s.by, bz = s.bz;
        if (keepCut >= 0.44) {
          const trim = 0.22;
          ax = s.ax + (s.bx - s.ax) * trim;
          ay = s.ay + (s.by - s.ay) * trim;
          az = s.az + (s.bz - s.az) * trim;
          bx = s.bx - (s.bx - s.ax) * trim;
          by = s.by - (s.by - s.ay) * trim;
          bz = s.bz - (s.bz - s.az) * trim;
        }
        const haloPow = 0.55 * strength;
        const corePow = 1.25 * strength;
        this.haloBatch.pushSeg(ax, ay, az, bx, by, bz, haloHalf, haloHalf * 0.88, sheathHex, haloPow);
        this.coreBatch.pushSeg(ax, ay, az, bx, by, bz, coreHalf, coreHalf * 0.85, coreHex, corePow);
      }
    }

    // 5. Render creeping ground brick-joint arcs as thin luminous ribbons + soft glow
    for (let i = this.groundArcs.length - 1; i >= 0; i--) {
      const a = this.groundArcs[i];
      a.age += safeDt;
      if (a.age >= a.maxAge) {
        this.groundArcs.splice(i, 1);
        continue;
      }
      for (const st of a.steps) {
        if (a.age < st.bornAt || a.age > st.dieAt) continue;
        const u = (a.age - st.bornAt) / Math.max(0.01, st.dieAt - st.bornAt);
        const w = Math.min(0.055, a.thick * 0.45 * (1 - u * 0.62));
        const coreHex = u < 0.35 ? 0xffffff : u < 0.72 ? 0xd8e4ff : 0x8ea2f8;
        const sheathHex = u < 0.45 ? 0x7c92ff : 0x5264d8;
        this.haloBatch.pushSeg(st.ax, st.y, st.az, st.bx, st.y, st.bz, w * 3.8, w * 3.2, sheathHex, 0.55 * (1 - u * 0.4));
        this.coreBatch.pushSeg(st.ax, st.y, st.az, st.bx, st.y, st.bz, w, w * 0.85, coreHex, 1.2 * (1 - u * 0.3));
      }
    }

    // 6. Render wood char scars & impact sparks
    for (let i = this.chars.length - 1; i >= 0; i--) {
      const ch = this.chars[i];
      ch.age += safeDt;
      if (ch.age >= ch.maxAge) {
        this.chars.splice(i, 1);
        continue;
      }
      const pulse = Math.sin(Math.floor(ch.age * 10) + ch.seed) > 0.1;
      this.charBatch.push(ch.x, ch.y + 0.05, ch.z, 0.56, 0.05, 0.56, 0x1a1412, 0x201816);
      this.charBatch.push(ch.x + 0.14, ch.y + 0.11, ch.z - 0.10, 0.24, 0.04, 0.24, pulse ? 0xe8580a : 0x7c2008);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += safeDt;
      if (sp.age >= sp.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy -= 12.5 * safeDt;
      sp.x += sp.vx * safeDt;
      sp.y += sp.vy * safeDt;
      sp.z += sp.vz * safeDt;
      if (sp.y < 0.04) { sp.y = 0.04; sp.vy *= -0.35; sp.vx *= 0.6; sp.vz *= 0.6; }
      const s = sp.size * (1 - sp.age / sp.life * 0.55);
      this.coreBatch.pushSeg(sp.x, sp.y, sp.z, sp.x - sp.vx * 0.022, sp.y - sp.vy * 0.022, sp.z - sp.vz * 0.022, s * 0.45, s * 0.2, sp.col, 1.3);
    }

    this.haloBatch.commit();
    this.coreBatch.commit();
    this.charBatch.commit();
  }

  /** Clear all live bolts & restore any GRADE overrides cleanly. */
  clear() {
    this.bolts.length = 0;
    this.groundArcs.length = 0;
    this.thunders.length = 0;
    this.sparks.length = 0;
    this.chars.length = 0;
    if (this.ownsGrade) {
      GRADE.flash = 0;
      GRADE.impact = 0;
      this.ownsGrade = false;
    }
    if (this.restrikeExpT > 0) {
      this.restrikeExpT = 0;
      GRADE.exposure = this.restrikeBaseExp;
    }
    this.flashState.phase = 'none';
    if (this.flashLight) this.flashLight.intensity = 0;
    this.haloBatch.reset(); this.haloBatch.commit();
    this.coreBatch.reset(); this.coreBatch.commit();
    this.charBatch.reset(); this.charBatch.commit();
  }

  dispose() {
    this.clear();
    unregisterPostDofLayer(this.haloBatch.mesh);
    unregisterPostDofLayer(this.coreBatch.mesh);
    this.haloBatch.dispose();
    this.coreBatch.dispose();
    this.charBatch.dispose();
    this.group.parent?.remove(this.group);
  }
}

// Global bridge so Shi Lei's combat spells (`enemy.ts` Thunder) automatically use the crisp orthogonal LightningSystem!
let _activeLightning: LightningSystem | null = null;
let _fallbackLightning: LightningSystem | null = null;
let _fallbackHooked = false;

export function setActiveLightning(sys: LightningSystem | null) {
  _activeLightning = sys;
}

export function isLightningOwningGrade(): boolean {
  return !!(_activeLightning?.owningGrade || _fallbackLightning?.owningGrade);
}

export function getActiveLightning(): LightningSystem | null {
  if (_activeLightning) return _activeLightning;
  if (!_fallbackLightning) {
    _fallbackLightning = new LightningSystem({ withLight: true, maxBoxes: 420 });
    if (!_fallbackHooked) {
      _fallbackHooked = true;
      onUpdate(dt => {
        if (!_activeLightning && _fallbackLightning) _fallbackLightning.update(dt);
      });
    }
  }
  return _fallbackLightning;
}

// ================================================================== PART II: FIRE BEHAVIORS (火)

export interface FireFrontSpec {
  /** World X bounds of the combustible patch */
  xMin: number;
  xMax: number;
  /** Starting Z of the fire front */
  zStart: number;
  /** Direction of advance along Z (+1 = toward south/+Z, -1 = toward north/-Z) */
  advanceDir: 1 | -1;
  /** Maximum advance distance in metres */
  maxTravel: number;
  /** Base Y elevation of the fuel surface */
  y: number;
  /** Cell size in metres (orthogonal stepped grid!) */
  cellSize: number;
  /** Base advance speed (m/s); modulated by wind (downwind faster, upwind slower) */
  speed: number;
  /** Initial advance offset in metres (so vista fires can start mid-burn!) */
  initialProgress?: number;
  /** Optional Blaze flame tongue height along the advancing front */
  flameHeight?: number;
  seed?: number;
}

/**
 * Advancing orthogonal fire front (沿可燃物按正交折线推进的火线):
 *   - Unburned golden wheat/wood fuel ahead of the front
 *   - Bright yellow-white leading front (亮黄白前沿) stepping cell-by-cell
 *   - Orange zone -> Dark red zone -> Charred black with pulsing embers behind!
 *   - Downwind faster, upwind slower
 *   - Renders in only 2 draw calls (terrain/fuel band batch + emissive front/ember batch) + optional Blaze flame tongues!
 */
export class AdvancingFireFront {
  readonly group = new THREE.Group();
  private fuelBatch: VoxelBoxBatch;
  private glowBatch: VoxelBoxBatch;
  private blaze: Blaze | null = null;
  private blazePosAttr: THREE.InstancedBufferAttribute | null = null;
  private blazeColCount = 0;

  private cols: number;
  private rows: number;
  private colSpeed: Float32Array;
  private colFront: Float32Array;
  private colSeed: Float32Array;
  private windX: number;
  private windZ: number;
  private t = 0;
  private stepAcc = 0;

  constructor(
    readonly spec: FireFrontSpec,
    opts: {
      wind?: [number, number];
      withBlaze?: boolean;
      blazeDensity?: number;
      showUnburned?: boolean;
      maxTrailRows?: number;
    } = {},
  ) {
    this.group.name = 'advancingFireFront';
    this.windX = opts.wind?.[0] ?? 0.65;
    this.windZ = opts.wind?.[1] ?? 0.35;
    const cs = spec.cellSize;
    this.cols = Math.max(4, Math.round((spec.xMax - spec.xMin) / cs));
    this.rows = Math.max(4, Math.min(opts.maxTrailRows ?? 18, Math.round(spec.maxTravel / cs) + 4));

    const rng = makeRng(spec.seed ?? 9101);
    this.colSpeed = new Float32Array(this.cols);
    this.colFront = new Float32Array(this.cols);
    this.colSeed = new Float32Array(this.cols);

    // Downwind accelerates the front; upwind slows it down!
    const windAlign = this.windZ * spec.advanceDir; // positive = tailwind
    const windMul = Math.max(0.55, Math.min(1.65, 1.0 + windAlign * 0.65));

    for (let i = 0; i < this.cols; i++) {
      const u = i / Math.max(1, this.cols - 1);
      // Coherent wave + cross-wind bias so the orthogonal front forms natural jutting tongues (not a ruler-straight line!)
      const wave = Math.sin(u * Math.PI * 3.1 + (spec.seed ?? 0) * 0.13) * 0.32
        + Math.cos(u * Math.PI * 6.4 + 1.1) * 0.18
        + (u - 0.5) * this.windX * 0.35;
      this.colSpeed[i] = spec.speed * windMul * (0.78 + 0.44 * rng() + wave * 0.35);
      this.colFront[i] = (spec.initialProgress ?? 0) + (wave + (rng() - 0.5) * 0.5) * cs * 1.4;
      this.colSeed[i] = rng() * 100;
    }

    const totalCells = this.cols * this.rows;
    this.fuelBatch = new VoxelBoxBatch(totalCells + 16, {
      name: 'fireFrontFuel',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.glowBatch = new VoxelBoxBatch(this.cols * 5 + 32, {
      name: 'fireFrontGlow',
      emissive: true,
      shade: false,
      toneMapped: true, // keep post-ACES rich gold-orange, never neon pink!
    });
    this.group.add(this.fuelBatch.mesh, this.glowBatch.mesh);

    if (opts.withBlaze !== false) {
      const step = Math.max(1, Math.round(1 / (opts.blazeDensity ?? 0.5)));
      const vents: Array<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [];
      const fh = spec.flameHeight ?? Math.max(1.4, cs * 2.2);
      for (let i = 0; i < this.cols; i += step) {
        const wx = spec.xMin + (i + 0.5) * cs;
        const wz = spec.zStart + this.colFront[i] * spec.advanceDir;
        vents.push({ x: wx, y: spec.y + 0.18, z: wz, w: cs * step * 1.05, d: cs * 0.9, h: fh * (0.82 + 0.35 * rng()), n: 10 });
      }
      this.blazeColCount = step;
      this.blaze = new Blaze(
        vents,
        this.windX,
        [], // smoke handled by dedicated SmokePlumeField (narrow-base, flat-topped!)
        [spec.xMin, spec.xMax, Math.min(spec.zStart, spec.zStart + spec.maxTravel * spec.advanceDir), Math.max(spec.zStart, spec.zStart + spec.maxTravel * spec.advanceDir)],
        0, // sparks handled by dedicated BuoyantSparks!
      );
      // Grab the Blaze instanced aBase attribute so we can march the flame tongues right along the advancing front!
      const bodyMesh = this.blaze.g.children[0] as THREE.Mesh | undefined;
      if (bodyMesh?.geometry) {
        this.blazePosAttr = bodyMesh.geometry.getAttribute('aBase') as THREE.InstancedBufferAttribute | null;
      }
      this.group.add(this.blaze.g);
    }

    this.rebuildGrid(opts.showUnburned ?? true);
  }

  /** Return world positions along the current active bright leading edge (for spawning buoyant sparks / smoke). */
  sampleFrontPoint(rngVal: number): THREE.Vector3 {
    const i = Math.min(this.cols - 1, Math.max(0, Math.floor(rngVal * this.cols)));
    const cs = this.spec.cellSize;
    const wx = this.spec.xMin + (i + 0.5) * cs;
    const snapped = Math.floor(this.colFront[i] / cs) * cs;
    const wz = this.spec.zStart + snapped * this.spec.advanceDir;
    return V3(wx, this.spec.y + 0.35, wz);
  }

  private rebuildGrid(showUnburned: boolean) {
    this.fuelBatch.reset();
    this.glowBatch.reset();
    const cs = this.spec.cellSize;
    const dir = this.spec.advanceDir;
    const y0 = this.spec.y;
    const tick8 = Math.floor(this.t * 8);

    const wheatCols = [0xdba530, 0xcf9828, 0xe4b23c, 0xc48e22];
    const wheatSides = [0x8e6218, 0x805614, 0x986b1c, 0x764e12];

    for (let c = 0; c < this.cols; c++) {
      const wx = this.spec.xMin + (c + 0.5) * cs;
      // Orthogonal cell-by-cell front index!
      const frontRow = Math.floor(this.colFront[c] / cs);

      for (let r = 0; r < this.rows; r++) {
        const wz = this.spec.zStart + (r + 0.5) * cs * dir;
        const behind = frontRow - r; // <0 unburned, 0 leading front, 1-2 orange, 3-4 dark red, >=5 charred black
        const hSeed = Math.sin(c * 17.3 + r * 31.7 + this.colSeed[c]) * 0.5 + 0.5;

        if (behind < 0) {
          if (!showUnburned) continue;
          // Unburned continuous golden wheat ridges (flush along X so it reads as sweeping wheat rows with crisp dark furrows along Z, NOT a waffle grid!)
          const wave = Math.sin(c * 0.45 + r * 0.7) * 0.14;
          const cropH = 0.68 + wave + ((r % 3 === 1) ? 0.14 : 0) + (hSeed > 0.7 ? 0.16 : 0);
          const ci = (Math.floor(c / 3) + r) & 3;
          this.fuelBatch.pushBounds(
            wx - cs * 0.505, y0, wz - cs * 0.38,
            wx + cs * 0.505, y0 + cropH, wz + cs * 0.38,
            wheatSides[ci], wheatCols[ci],
          );
        } else if (behind === 0) {
          // 1) BRIGHT YELLOW-WHITE LEADING FRONT (亮黄白前沿)
          const fH = 0.36 + (tick8 & 1 ? 0.10 : 0) + hSeed * 0.16;
          this.glowBatch.pushBounds(
            wx - cs * 0.505, y0, wz - cs * 0.48,
            wx + cs * 0.505, y0 + fH, wz + cs * 0.48,
            0xffe468, 0xfff8c8,
          );
        } else if (behind <= 2) {
          // 2) VIVID ORANGE ZONE (橙)
          const oH = 0.24 + hSeed * 0.12;
          const col = behind === 1 ? 0xf88c18 : 0xe46210;
          const top = behind === 1 ? 0xffb42c : 0xf27c14;
          this.glowBatch.pushBounds(
            wx - cs * 0.505, y0, wz - cs * 0.48,
            wx + cs * 0.505, y0 + oH, wz + cs * 0.48,
            col, top,
          );
        } else if (behind <= 4) {
          // 3) DARK RED COAL ZONE (暗红)
          const rH = 0.16 + hSeed * 0.08;
          this.fuelBatch.pushBounds(
            wx - cs * 0.505, y0, wz - cs * 0.48,
            wx + cs * 0.505, y0 + rH, wz + cs * 0.48,
            0x6a1c08, 0x982a0a,
          );
          if (hSeed > 0.48) {
            this.glowBatch.pushBounds(
              wx - cs * 0.30, y0 + rH - 0.02, wz - cs * 0.24,
              wx + cs * 0.30, y0 + rH + 0.08, wz + cs * 0.24,
              0xb83608, 0xe45c10,
            );
          }
        } else {
          // 4) CHARRED BLACK ZONE + SPARSE PULSING EMBERS (焦黑 + 一明一暗余烬)
          const bH = 0.10 + hSeed * 0.06;
          this.fuelBatch.pushBounds(
            wx - cs * 0.505, y0, wz - cs * 0.48,
            wx + cs * 0.505, y0 + bH, wz + cs * 0.48,
            0x181311, 0x221b18,
          );
          if (hSeed > 0.72) {
            const pulse = Math.sin(tick8 * 0.7 + c * 2.1 + r * 3.7);
            if (pulse > -0.15) {
              const hot = pulse > 0.45;
              this.glowBatch.pushBounds(
                wx - cs * 0.22, y0 + bH, wz - cs * 0.22,
                wx + cs * 0.22, y0 + bH + 0.07, wz + cs * 0.22,
                hot ? 0xd84c08 : 0x7a2006,
                hot ? 0xff8c18 : 0xb0340a,
              );
            }
          }
        }
      }
    }

    this.fuelBatch.commit();
    this.glowBatch.commit();

    // March Blaze flame tongues forward along the jagged orthogonal front!
    if (this.blazePosAttr) {
      const arr = this.blazePosAttr.array as Float32Array;
      const nInst = this.blazePosAttr.count;
      const step = Math.max(1, this.blazeColCount);
      const ventsCount = Math.ceil(this.cols / step);
      const perVent = Math.max(1, Math.floor(nInst / Math.max(1, ventsCount)));
      for (let i = 0; i < nInst; i++) {
        const vi = Math.min(ventsCount - 1, Math.floor(i / perVent));
        const colIdx = Math.min(this.cols - 1, vi * step);
        const frontRow = Math.floor(this.colFront[colIdx] / cs);
        const clampedRow = Math.max(0, Math.min(this.rows - 1, frontRow));
        const targetZ = this.spec.zStart + (clampedRow + 0.5) * cs * dir;
        arr[i * 3 + 2] = targetZ;
      }
      this.blazePosAttr.needsUpdate = true;
    }
  }

  update(dt: number, showUnburned = true) {
    this.t += dt;
    const maxP = this.spec.maxTravel;
    for (let i = 0; i < this.cols; i++) {
      this.colFront[i] += this.colSpeed[i] * dt;
      // Loop smoothly if used in infinite vista mode? Clamp at maxTravel so fire_sheet shows clean progress!
      if (this.colFront[i] > maxP) this.colFront[i] = maxP;
    }
    this.blaze?.update(dt, this.t);
    this.stepAcc += dt;
    // 12 Hz discrete voxel fire update (zero smooth smear, low CPU!)
    if (this.stepAcc >= 1 / 12) {
      this.stepAcc = 0;
      this.rebuildGrid(showUnburned);
    }
  }

  dispose() {
    this.fuelBatch.dispose();
    this.glowBatch.dispose();
    this.blaze?.dispose();
    this.group.parent?.remove(this.group);
  }
}

// ------------------------------------------------------------------ Buoyant Sparks (有浮力的火星)

interface BuoyantSparkRec {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number;
  size: number;
  swayFreq: number;
  swayAmp: number;
  phase: number;
}

/**
 * Crisp voxel sparks with real upward buoyancy (accelerates upward, sways side-to-side, cools & dims high up).
 * Single draw call via VoxelBoxBatch!
 */
export class BuoyantSparks {
  readonly mesh: THREE.Mesh;
  private batch: VoxelBoxBatch;
  private pool: BuoyantSparkRec[] = [];
  private windX: number;
  private windZ: number;
  private buoyancy: number;

  constructor(
    maxSparks: number,
    opts: { wind?: [number, number]; buoyancy?: number; name?: string } = {},
  ) {
    const cap = Math.max(24, Math.round(maxSparks * Math.max(0.5, effectLimit(100) / 100)));
    this.batch = new VoxelBoxBatch(cap, {
      name: opts.name ?? 'buoyantSparks',
      emissive: true,
      shade: false,
      renderOrder: 11,
      toneMapped: true,
    });
    this.mesh = this.batch.mesh;
    this.windX = opts.wind?.[0] ?? 1.8;
    this.windZ = opts.wind?.[1] ?? 0.4;
    this.buoyancy = opts.buoyancy ?? 3.6;
  }

  emit(at: THREE.Vector3, opts: { count?: number; spread?: number; size?: number; life?: number; vy0?: number } = {}) {
    const n = opts.count ?? 1;
    const sp = opts.spread ?? 0.8;
    for (let i = 0; i < n; i++) {
      if (this.pool.length >= this.batch.maxBoxes) break;
      this.pool.push({
        x: at.x + (Math.random() - 0.5) * sp,
        y: at.y + Math.random() * 0.4,
        z: at.z + (Math.random() - 0.5) * sp,
        vx: (Math.random() - 0.5) * 0.9,
        vy: (opts.vy0 ?? 1.1) + Math.random() * 1.4,
        vz: (Math.random() - 0.5) * 0.9,
        age: 0,
        life: (opts.life ?? 2.0) * (0.75 + Math.random() * 0.55),
        size: (opts.size ?? 0.11) * (0.75 + Math.random() * 0.55),
        swayFreq: 3.5 + Math.random() * 4.5,
        swayAmp: 0.9 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Shift all live sparks vertically (for camera/world ascent parallax!). */
  offsetY(dy: number) {
    for (const s of this.pool) s.y += dy;
  }

  update(dt: number) {
    this.batch.reset();
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const s = this.pool[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.pool.splice(i, 1);
        continue;
      }
      const u = s.age / s.life;
      // Buoyancy: accelerates upward as it rises, swaying side-to-side!
      s.vy += this.buoyancy * dt;
      const sway = Math.sin(s.age * s.swayFreq + s.phase) * s.swayAmp;
      s.x += (s.vx + this.windX * (0.4 + u * 1.4) + sway) * dt;
      s.y += s.vy * dt;
      s.z += (s.vz + this.windZ * (0.4 + u)) * dt;

      // Cool from warm amber-gold core (#ffd27a) -> amber flame (#f08a3c) -> glowing ember (#c2452e) -> dark cinder
      const hex = u < 0.28 ? 0xffd27a : u < 0.58 ? 0xf08a3c : u < 0.84 ? 0xc2452e : 0x6c362a;
      const sz = s.size * (1 - u * 0.58);
      this.batch.push(s.x, s.y, s.z, sz, sz * 1.45, sz, hex);
    }
    this.batch.commit();
  }

  dispose() {
    this.batch.dispose();
    this.pool.length = 0;
  }
}

// ------------------------------------------------------------------ Wind-Sheared Voxel Smoke Plumes (下窄上宽、底部火映橙红、顶上削平)

export interface SmokeEmitterSpec {
  x: number;
  y: number;
  z: number;
  /** Base width of column (narrow!) */
  baseW: number;
  /** High-altitude wind ceiling height above emitter where the plume flattens out! */
  ceilingH: number;
  /** Horizontal wind drift velocity at mid-height */
  windX: number;
  windZ?: number;
  /** Number of voxel puffs in this plume */
  puffs: number;
}

interface SmokePuff {
  ei: number;
  age: number;
  life: number;
  seed: number;
  offX: number;
  offZ: number;
  rot: number;
  spin: number;
}

const NATURAL_SMOKE_VS = `
attribute vec4 aPosS; // xyz = world center, w = size
attribute vec4 aCol;  // x = fireUnderlit 0..1, w = alpha
attribute vec2 aSeed; // x = seed, y = rotation
uniform float uTime;
varying vec2 vUv;
varying float vLit;
varying float vAlpha;
varying float vSeed;
void main() {
  vUv = uv;
  vLit = aCol.x;
  vAlpha = aCol.w;
  vSeed = aSeed.x;
  vec2 p = position.xy;
  float ca = cos(aSeed.y);
  float sa = sin(aSeed.y);
  vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca) * aPosS.w;
  vec4 mv = modelViewMatrix * vec4(aPosS.xyz, 1.0);
  mv.xy += rp;
  gl_Position = projectionMatrix * mv;
}
`;

// Smooth volumetric-look distant wildfire smoke (ZERO Bayer dither, ZERO pixel squares, ZERO 12-fps stepping!)
const NATURAL_SMOKE_FS = `
precision highp float;
uniform float uTime;
varying vec2 vUv;
varying float vLit;
varying float vAlpha;
varying float vSeed;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 d = vUv * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  vec2 nuv = vUv * 3.2 + vec2(vSeed * 0.37 - uTime * 0.12, -uTime * 0.18 + vSeed * 0.19);
  float n = vnoise2(nuv) * 0.65 + vnoise2(nuv * 2.15 + vec2(4.7, 9.2)) * 0.35;
  float radial = pow(max(0.0, 1.0 - r2), 1.65);
  float wisp = smoothstep(0.18, 0.85, radial * (0.58 + 0.72 * n));
  float alpha = wisp * vAlpha * 0.85;
  if (alpha < 0.01) discard;

  // Lower puffs catch pure warm orange-amber firelight on underside & rim; upper puffs cool into warm charcoal-brown soot (ZERO purple/pink!)
  float bottomFace = smoothstep(0.72, 0.04, vUv.y);
  float rim = pow(clamp(1.0 - radial * 0.75, 0.0, 1.0), 1.4) * smoothstep(0.15, 0.65, wisp);
  vec3 sootCol = mix(vec3(0.022, 0.017, 0.013), vec3(0.056, 0.042, 0.032), n * (0.4 + 0.6 * vUv.y));
  vec3 emberCol = vec3(0.82, 0.29, 0.038);
  vec3 rimCol   = vec3(1.15, 0.42, 0.055);
  vec3 col = mix(sootCol, emberCol, clamp(vLit * (0.45 + 0.55 * bottomFace), 0.0, 0.90)) + rimCol * rim * vLit * 0.42;
  gl_FragColor = vec4(col, alpha);
}
`;

function naturalSmokePlumeMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: NATURAL_SMOKE_VS,
    fragmentShader: NATURAL_SMOKE_FS,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: { uTime: { value: 0 } },
  });
}

/**
 * Billowing smoke plumes (1 draw call!):
 *   - Narrow at base over the fire, widening as it climbs
 *   - Bottom lit warm ember orange-red by the fire below
 *   - Supports smooth natural atmospheric smoke (`natural: true`) or legacy pixel smoke (`natural: false`)
 */
export class SmokePlumeField {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private mat: THREE.ShaderMaterial;
  private spos: THREE.InstancedBufferAttribute;
  private scol: THREE.InstancedBufferAttribute;
  private sseed: THREE.InstancedBufferAttribute;
  private emitters: SmokeEmitterSpec[];
  private puffs: SmokePuff[] = [];
  private time = 0;

  constructor(emitters: SmokeEmitterSpec[], opts: { name?: string; natural?: boolean } = {}) {
    this.emitters = emitters;
    const qRatio = Math.max(0.52, Math.min(1.0, effectLimit(100) / 100));
    for (let ei = 0; ei < emitters.length; ei++) {
      const n = Math.max(5, Math.round(emitters[ei].puffs * qRatio));
      const rng = makeRng(ei * 977 + 31);
      for (let k = 0; k < n; k++) {
        const life = 7.2 + rng() * 3.8;
        this.puffs.push({
          ei,
          age: (k / n) * life,
          life,
          seed: rng() * 100,
          offX: (rng() - 0.5) * emitters[ei].baseW * 0.55,
          offZ: (rng() - 0.5) * emitters[ei].baseW * 0.55,
          rot: rng() * Math.PI * 2,
          spin: (rng() - 0.5) * 0.44,
        });
      }
    }
    const count = Math.max(1, this.puffs.length);
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.spos = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.spos.setUsage(THREE.DynamicDrawUsage);
    this.scol = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.scol.setUsage(THREE.DynamicDrawUsage);
    this.sseed = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    this.sseed.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPosS', this.spos);
    geo.setAttribute('aCol', this.scol);
    geo.setAttribute('aSeed', this.sseed);
    geo.instanceCount = this.puffs.length;
    this.geo = geo;

    this.mat = opts.natural ? naturalSmokePlumeMat() : smokePlumeMat(false);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = opts.name ?? 'pixelSmokePlumes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.userData.noBatch = true;
    this.rebuild();
  }

  private rebuild() {
    this.mat.uniforms.uTime.value = this.time;
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      const e = this.emitters[p.ei];
      const u = Math.max(0, Math.min(1, p.age / p.life));

      // Narrow rising stem curving downwind toward the high-altitude wind ceiling
      const riseFrac = u < 0.78 ? (u / 0.78) * (1.18 - 0.18 * (u / 0.78)) : 1.0 + (u - 0.78) * 0.10;
      const py = e.y + riseFrac * e.ceilingH;
      const driftMul = u < 0.74 ? u * u * 1.15 : 0.63 + (u - 0.74) * 2.2;
      const sway = Math.sin(p.seed + u * 5.2) * (0.28 + u * 0.75);
      const px = e.x + p.offX * (0.45 + u * 0.85) + e.windX * driftMul * 2.0 + sway;
      const pz = e.z + p.offZ * (0.45 + u * 0.85) + (e.windZ ?? -0.25) * driftMul * 1.3;

      const size = e.baseW * (1.25 + 2.85 * u);
      this.spos.setXYZW(i, px, py, pz, size);

      const alpha = Math.min(1, u * 4.8) * Math.pow(1 - u, 1.08) * 0.58;
      const lit = Math.max(0, 1 - u * 1.95);
      this.scol.setXYZW(i, lit, 0, 0, alpha);
      this.sseed.setXY(i, p.seed, p.rot + p.age * p.spin);
    }
    this.spos.needsUpdate = true;
    this.scol.needsUpdate = true;
    this.sseed.needsUpdate = true;
  }

  update(dt: number) {
    this.time += dt;
    for (const p of this.puffs) {
      p.age += dt;
      if (p.age >= p.life) p.age -= p.life;
    }
    this.rebuild();
  }

  /** Diagnostics: iterate puffs in local mesh space (x, y, z, diameter, alpha). */
  forEachPuff(fn: (x: number, y: number, z: number, size: number, alpha: number) => void) {
    const pos = this.spos.array as Float32Array;
    const col = this.scol.array as Float32Array;
    for (let i = 0; i < this.puffs.length; i++) {
      const i4 = i * 4;
      fn(pos[i4], pos[i4 + 1], pos[i4 + 2], pos[i4 + 3], col[i4 + 3]);
    }
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
    this.puffs.length = 0;
  }
}

// ------------------------------------------------------------------ Burning Wood Collapse (木头烧塌：变黑→下垂→断开成发光余烬块)

interface BurningBeamRec {
  x: number; y: number; z: number;
  hx: number; hy: number; hz: number;
  age: number;
  charDur: number;
  sagDur: number;
  snapped: boolean;
  /** Left & right halves once snapped */
  halves: Array<{
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    hx: number; hy: number; hz: number;
    done: boolean;
  }>;
  floorY: number;
}

/**
 * Wood burning collapse behavior: chars black -> sags/droops -> snaps into glowing ember chunks falling with spark trails!
 */
export class BurningWoodSystem {
  readonly mesh: THREE.Mesh;
  private batch: VoxelBoxBatch;
  private beams: BurningBeamRec[] = [];
  private sparks: BuoyantSparks;

  constructor(sparks: BuoyantSparks, maxBoxes = 96) {
    this.sparks = sparks;
    this.batch = new VoxelBoxBatch(maxBoxes, {
      name: 'burningWoodCollapse',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.mesh = this.batch.mesh;
  }

  /** Trigger a burning timber beam collapse at (x, y, z) with half-extents (hx, hy, hz). */
  spawnBeam(x: number, y: number, z: number, hx: number, hy: number, hz: number, floorY = 0) {
    this.beams.push({
      x, y, z, hx, hy, hz,
      age: 0,
      charDur: 0.30,
      sagDur: 0.35,
      snapped: false,
      halves: [],
      floorY,
    });
  }

  update(dt: number) {
    this.batch.reset();
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      if (!b.snapped) {
        const charK = Math.min(1, b.age / b.charDur);
        const sagK = Math.max(0, Math.min(1, (b.age - b.charDur) / b.sagDur));
        // Transition brown timber -> charred black with glowing fracture seam in center!
        const col = charK < 0.5 ? 0x3c281c : 0x1a1412;
        const drop = sagK * 0.42;
        // Two sagging segments dipping at center seam
        const hHalf = b.hx * 0.48;
        this.batch.push(b.x - hHalf, b.y - drop * 0.5, b.z, hHalf, b.hy, b.hz, col, 0x221a16);
        this.batch.push(b.x + hHalf, b.y - drop * 0.5, b.z, hHalf, b.hy, b.hz, col, 0x221a16);
        if (sagK > 0.1) {
          this.batch.push(b.x, b.y - drop, b.z, 0.18, b.hy * 0.85, b.hz * 0.9, 0xe8580c, 0xff9820);
          if (Math.random() < dt * 16) {
            this.sparks.emit(V3(b.x, b.y - drop, b.z), { count: 2, spread: 0.35, size: 0.09, life: 1.1 });
          }
        }
        if (sagK >= 1) {
          b.snapped = true;
          // Snap into 4 glowing ember chunks tumbling down with sparks!
          for (let k = 0; k < 4; k++) {
            const ox = (k - 1.5) * b.hx * 0.52;
            b.halves.push({
              x: b.x + ox,
              y: b.y - 0.35,
              z: b.z + (Math.random() - 0.5) * 0.25,
              vx: ox * 1.1 + (Math.random() - 0.5) * 1.4,
              vy: 0.6 + Math.random() * 1.2,
              vz: (Math.random() - 0.5) * 1.4,
              hx: b.hx * 0.26,
              hy: b.hy * 0.9,
              hz: b.hz * 0.9,
              done: false,
            });
          }
          this.sparks.emit(V3(b.x, b.y - 0.3, b.z), { count: 14, spread: 0.9, size: 0.12, life: 1.5 });
        }
      } else {
        let allDone = true;
        for (const h of b.halves) {
          if (!h.done) {
            h.vy -= 14.5 * dt;
            h.x += h.vx * dt;
            h.y += h.vy * dt;
            h.z += h.vz * dt;
            if (Math.random() < dt * 18) {
              this.sparks.emit(V3(h.x, h.y, h.z), { count: 1, spread: 0.2, size: 0.08, life: 0.9 });
            }
            if (h.y <= b.floorY + h.hy) {
              h.y = b.floorY + h.hy;
              h.done = true;
              this.sparks.emit(V3(h.x, h.y, h.z), { count: 8, spread: 0.6, size: 0.10, life: 1.1 });
            }
          }
          if (!h.done || b.age < 5.5) {
            allDone = false;
            // Charred black chunk + glowing ember face
            this.batch.push(h.x, h.y, h.z, h.hx, h.hy, h.hz, 0x1a1412, 0x261a14, 0xd84c08);
            this.batch.push(h.x, h.y + h.hy * 0.4, h.z, h.hx * 0.55, h.hy * 0.45, h.hz * 0.55, 0xe85a0c, 0xff9420);
          }
        }
        if (allDone) this.beams.splice(i, 1);
      }
    }
    this.batch.commit();
  }

  dispose() {
    this.batch.dispose();
    this.beams.length = 0;
  }
}

// ------------------------------------------------------------------ 12-fps Stepped Warm Firelight

export class SteppedFireLight {
  readonly light: THREE.PointLight;
  private t = 0;

  constructor(
    pos: THREE.Vector3,
    private baseIntensity: number,
    distance = 22,
    decay = 1.35,
  ) {
    this.light = new THREE.PointLight(0xff781c, baseIntensity, distance, decay);
    this.light.position.copy(pos);
  }

  setBaseIntensity(i: number) {
    this.baseIntensity = i;
  }

  update(dt: number) {
    this.t += dt;
    // Strict 12-fps stepped flicker (12 帧步进地闪)
    const step = Math.floor(this.t * 12);
    const wave = Math.sin(step * 1.37) * 0.55 + Math.cos(step * 2.91) * 0.45;
    this.light.intensity = Math.max(0, this.baseIntensity * (0.86 + 0.18 * wave));
    // Subtle warm hue shift between deep flame orange and golden flame
    tmpCol.setHex(wave > 0.25 ? 0xff8c24 : 0xf26814);
    this.light.color.copy(tmpCol);
  }
}

// ------------------------------------------------------------------ Molten Copper System (熔铜：黏稠慢波、浮皮顶裂、厚重低抛熔坨与亮坑合拢、粗重铜柱、自下而上橙光)

interface MoltenGlob {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  w: number; h: number; // squat wide viscous glob (width > height or heavy teardrop)
  age: number;
  life: number;
  surfaceY: number;
  hasCrust: boolean;
  landed: boolean;
}

interface MoltenCrater {
  x: number; y: number; z: number;
  radius: number;
  age: number;
  dur: number;
}

interface MoltenColumnRec {
  x: number; z: number;
  baseY: number;
  maxH: number;
  radius: number;
  age: number;
  riseDur: number;
  holdDur: number;
  slumpDur: number;
  globsFlung: number;
  seed: number;
}

interface MoltenCrustSwell {
  x: number; y: number; z: number;
  w: number; d: number;
  age: number;
  dur: number;
  seed: number;
}

const MC_COL = {
  crustDark: 0x1a110d, // cooled near-black slag crust slab
  crustMid:  0x30180e, // dark burnt-umber crust rim
  crustHot:  0x662608, // heated crust fracture edge
  deep:      0x9a3606, // heavy dark viscous burnt-orange outer skin (provides rich 3D volume & contrast!)
  base:      0xc85408, // Tier 1: deep burnt-orange molten metal (post-ACES H ~21°)
  flow:      0xf08210, // Tier 2: vivid bright molten orange (post-ACES H ~31°)
  core:      0xffc628, // Tier 3: sparse incandescent molten-gold crack core (< 10% area!)
  whiteHot:  0xffe464, // tiny peak core highlight ONLY inside freshly split craters/veins
};

/**
 * Viscous Molten Copper FX System (2 draw calls: shaded slag crust + unlit glowing molten metal, WebGL1-safe, zero per-frame GC).
 * Models heavy, slow liquid metal behavior — NEVER fine water mist or tumbling stone rubble:
 *   - Low-arc, fast-falling heavy viscous globs that smash craters into the surface and slowly heal shut;
 *   - Bulky, terraced rising molten columns that bulge at the crown, fling heavy globs, and slump back;
 *   - Floating dark slag crust plates pushed apart by glowing stepped fissure swells;
 *   - Dedicated low warm-orange under-glow PointLight illuminating islands, colossus, and fighters from below.
 */
export class MoltenCopperSystem {
  readonly group = new THREE.Group();
  readonly crustBatch: VoxelBoxBatch;
  readonly moltenBatch: VoxelBoxBatch;
  readonly underLight: THREE.PointLight | null = null;

  private globs: MoltenGlob[] = [];
  private craters: MoltenCrater[] = [];
  private columns: MoltenColumnRec[] = [];
  private swells: MoltenCrustSwell[] = [];
  private t = 0;
  private seq = 1;
  private readonly qRatio: number;

  constructor(opts: { parent?: THREE.Object3D; maxBoxes?: number; withLight?: boolean } = {}) {
    this.group.name = 'moltenCopperFx';
    this.qRatio = Math.max(0.50, Math.min(1.0, effectLimit(100) / 100));
    const maxB = Math.round((opts.maxBoxes ?? 520) * this.qRatio);

    this.crustBatch = new VoxelBoxBatch(Math.round(maxB * 0.45), {
      name: 'moltenCopperCrust',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    // Enable subtle face shading on moltenBatch too so viscous columns, globs & crater rims read as solid 3D liquid volume (not flat yellow silhouettes!)
    this.moltenBatch = new VoxelBoxBatch(maxB, {
      name: 'moltenCopperGlow',
      emissive: true,
      shade: true,
      toneMapped: false,
    });
    this.group.add(this.crustBatch.mesh, this.moltenBatch.mesh);

    if (opts.withLight !== false) {
      this.underLight = new THREE.PointLight(0xff7e14, 0, 15.5, 1.35);
      this.underLight.position.set(0, 0.25, 0);
      this.group.add(this.underLight);
    }

    (opts.parent ?? worldScene).add(this.group);
  }

  private rnd(): number {
    this.seq = (Math.imul(this.seq, 1664525) + 1013904223) >>> 0;
    return this.seq / 4294967296;
  }

  /** Position & drive the warm upward-bouncing molten copper under-glow light (lights island walls, colossus rim & lower bodies!). */
  setUnderglow(x: number, y: number, z: number, intensity: number) {
    if (!this.underLight) return;
    this.underLight.position.set(x, y, z);
    const step12 = Math.floor(this.t * 12);
    const pulse = 0.92 + 0.08 * Math.sin(step12 * 1.4);
    this.underLight.intensity = Math.max(0, intensity * pulse);
  }

  /** Spawn a heavy, low-arcing viscous molten glob splash (3-5 large multi-cell fused lumps that drop fast & crater!). */
  spawnGlobSplash(
    at: THREE.Vector3,
    opts: { count?: number; speed?: number; up?: number; scale?: number; surfaceY?: number } = {},
  ) {
    const rawN = opts.count ?? 4;
    const n = Math.max(3, Math.min(5, Math.round(rawN * Math.max(0.75, this.qRatio))));
    const spd = opts.speed ?? 2.1;
    const up = opts.up ?? 2.85;
    const sc = opts.scale ?? 1.0;
    const surfaceY = opts.surfaceY ?? at.y;

    // Immediate viscous splash crater at origin
    this.spawnCrater(at.x, surfaceY, at.z, 0.85 * sc, 0.85);

    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (this.rnd() - 0.5) * 0.45;
      const radial = spd * (0.68 + this.rnd() * 0.52);
      // Heavy multi-cell lump footprint (width > height, chunky molten metal mass!)
      const w = (0.30 + this.rnd() * 0.10) * sc;
      const h = (0.20 + this.rnd() * 0.06) * sc;
      this.globs.push({
        x: at.x + Math.cos(ang) * 0.35 * sc,
        y: at.y + 0.08,
        z: at.z + Math.sin(ang) * 0.35 * sc,
        vx: Math.cos(ang) * radial,
        vy: up * (0.78 + this.rnd() * 0.32),
        vz: Math.sin(ang) * radial,
        w,
        h,
        age: 0,
        life: 0.95,
        surfaceY,
        hasCrust: i % 2 === 0,
        landed: false,
      });
    }
    if (this.globs.length > 48) this.globs.splice(0, this.globs.length - 48);
  }

  /** Spawn a thick raised viscous crater that glows incandescent at its pit and seals shut from outside inward. */
  spawnCrater(x: number, y: number, z: number, radius = 0.85, dur = 0.95) {
    this.craters.push({ x, y, z, radius, age: 0, dur });
    if (this.craters.length > 24) this.craters.shift();
  }

  /** Spawn a broad concentric steamed-bun molten copper dome (base width >= 2.2x height) that swells up,
   *  splits & slides dark slag crust down its slopes, flings 3-5 heavy multi-cell globs at peak,
   *  and slumps back into a bright crater that seals from outside inward! */
  spawnColumn(
    x: number,
    z: number,
    opts: { baseY?: number; maxH?: number; radius?: number; riseDur?: number; holdDur?: number; slumpDur?: number } = {},
  ) {
    const maxH = opts.maxH ?? 1.25;
    // Enforce base diameter >= 2.3x maxH (steamed-bun dome silhouette, NEVER a thin totem pillar!)
    const radius = Math.max(opts.radius ?? 1.55, maxH * 1.18);
    this.columns.push({
      x,
      z,
      baseY: opts.baseY ?? -0.42,
      maxH,
      radius,
      age: 0,
      riseDur: opts.riseDur ?? 0.48,
      holdDur: opts.holdDur ?? 0.44,
      slumpDur: opts.slumpDur ?? 0.56,
      globsFlung: 0,
      seed: Math.floor(this.rnd() * 10000),
    });
  }

  /** Spawn a broad viscous crust swell where dark slag plates split apart and glowing orthogonal cracks step open! */
  spawnCrustSwell(x: number, y: number, z: number, w = 2.8, d = 2.4, dur = 1.65) {
    this.swells.push({ x, y, z, w, d, age: 0, dur, seed: Math.floor(this.rnd() * 10000) });
    if (this.swells.length > 14) this.swells.shift();
  }

  clear() {
    this.globs.length = 0;
    this.craters.length = 0;
    this.columns.length = 0;
    this.swells.length = 0;
    this.crustBatch.reset();
    this.crustBatch.commit();
    this.moltenBatch.reset();
    this.moltenBatch.commit();
    if (this.underLight) this.underLight.intensity = 0;
  }

  /** Step simulation and rebuild the 2 dynamic voxel batches (heavy multi-cell globs, outside-in sealing craters, concentric molten domes, crust swells). */
  update(dt: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.t += safeDt;

    this.crustBatch.reset();
    this.moltenBatch.reset();

    // 1) Heavy multi-cell fused viscous globs (heavy gravity g=26: low arc, fast heavy fall, NO single-cube confetti or floating tail cubes!)
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const g = this.globs[i];
      g.age += safeDt;
      if (g.age >= g.life) {
        this.globs.splice(i, 1);
        continue;
      }
      if (!g.landed) {
        g.vy -= 26.0 * safeDt;
        g.x += g.vx * safeDt;
        g.y += g.vy * safeDt;
        g.z += g.vz * safeDt;
        if (g.y <= g.surfaceY + 0.06 && g.vy < 0) {
          g.landed = true;
          g.y = g.surfaceY + 0.04;
          g.age = Math.max(g.age, g.life - 0.14);
          this.spawnCrater(g.x, g.surfaceY, g.z, g.w * 2.4, 0.85);
        }
      }
      // Cohesive multi-cell merged viscous metal mass (4 interlocking voxel blocks forming ONE chunky heavy molten lump — ZERO single cubes, ZERO floating pieces!)
      const spread = g.landed ? 1.45 : 1.0;
      const squash = g.landed ? 0.45 : 1.0;
      const hw = g.w * spread;
      const hh = g.h * squash;
      const sx = g.vx >= 0 ? 1 : -1;
      const sz = g.vz >= 0 ? 1 : -1;
      // Primary squat heavy metal body
      this.moltenBatch.push(g.x, g.y, g.z, hw, hh, hw * 0.90, MC_COL.deep, MC_COL.base, MC_COL.deep);
      // Fused side shoulder block (interlocked 60% inside core -> clearly multi-cell!)
      this.moltenBatch.push(
        g.x + sx * hw * 0.56, g.y - hh * 0.16, g.z + sz * hw * 0.28,
        hw * 0.68, hh * 0.80, hw * 0.72,
        MC_COL.base, MC_COL.flow, MC_COL.deep,
      );
      // Fused rear/lower molten belly (connected directly to main body — zero air gap!)
      this.moltenBatch.push(
        g.x - sx * hw * 0.44, g.y - hh * 0.22, g.z - sz * hw * 0.34,
        hw * 0.64, hh * 0.76, hw * 0.66,
        MC_COL.flow, MC_COL.core, MC_COL.base,
      );
      // Fused lower heavy droop block (gives heavy molten-metal weight, never looks like a cube!)
      this.moltenBatch.push(
        g.x + sx * hw * 0.10, g.y - hh * 0.55, g.z - sz * hw * 0.08,
        hw * 0.58, hh * 0.56, hw * 0.58,
        MC_COL.deep, MC_COL.base, MC_COL.deep,
      );
      // Cooled dark slag crust slab fused flush on top of the heavy lump (overlapping core so never floating!)
      if (g.hasCrust) {
        this.crustBatch.push(
          g.x + sx * hw * 0.14, g.y + hh * 0.72, g.z - sz * hw * 0.08,
          hw * 0.84, hh * 0.42, hw * 0.74,
          MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot,
        );
      }
    }

    // 2) Wide organic stepped molten craters that visibly seal shut from OUTSIDE INWARD as chunky dark slag plates creep over the glowing pit!
    for (let i = this.craters.length - 1; i >= 0; i--) {
      const c = this.craters[i];
      c.age += safeDt;
      if (c.age >= c.dur) {
        this.craters.splice(i, 1);
        continue;
      }
      const u = c.age / c.dur;
      const expandK = Math.min(1, u / 0.18);
      const r = c.radius * (0.58 + 0.42 * Math.sin(expandK * Math.PI * 0.5));
      const closeRaw = Math.max(0, Math.min(1, (u - 0.18) / 0.82));
      const closeK = closeRaw * closeRaw * (3 - 2 * closeRaw);

      // Shrinking glowing molten basin (stepped octagonal/cross shape — NEVER a giant flat square picture frame!)
      const openR = Math.max(0.06, r * (0.90 - closeK * 0.82));
      const rimH = (0.16 * (1 - closeK * 0.65)) + 0.04;

      if (closeK < 0.94) {
        // Outer recessed burnt-orange bath ring
        this.moltenBatch.push(c.x, c.y + 0.035, c.z, openR * 0.92, 0.035, openR * 0.92, MC_COL.base, MC_COL.base);
        this.moltenBatch.push(c.x, c.y + 0.035, c.z, openR * 1.08, 0.035, openR * 0.62, MC_COL.base, MC_COL.flow);
        this.moltenBatch.push(c.x, c.y + 0.035, c.z, openR * 0.62, 0.035, openR * 1.08, MC_COL.base, MC_COL.flow);
        // Mid vivid orange molten ring
        const midR = openR * 0.68;
        this.moltenBatch.push(c.x, c.y + 0.052, c.z, midR, 0.032, midR * 0.82, MC_COL.flow, MC_COL.flow);
        this.moltenBatch.push(c.x, c.y + 0.052, c.z, midR * 0.82, 0.032, midR, MC_COL.flow, MC_COL.flow);
        // Compact incandescent golden fissure core in the very center (shrinks fast as crust seals!)
        if (closeK < 0.72) {
          const coreR = openR * 0.36;
          const coreCol = u < 0.35 ? MC_COL.whiteHot : MC_COL.core;
          this.moltenBatch.push(c.x, c.y + 0.065, c.z, coreR, 0.028, coreR * 0.78, MC_COL.core, coreCol);
          this.moltenBatch.push(c.x, c.y + 0.065, c.z, coreR * 0.72, 0.028, coreR * 1.05, MC_COL.core, coreCol);
        }
      }

      // Chunky terraced dark slag crust lobes advancing INWARD from the outer edge (r) toward the shrinking molten center!
      // 8 staggered overlapping lobes (4 cardinal + 4 corner shoulders) form an organic closing ring with zero rigid square frame!
      const outerR = r * 1.08;
      const innerEdge = openR * 0.86;
      const lobeDepth = Math.max(0.24, (outerR - innerEdge) * 0.56);
      const lobeMid = outerR - lobeDepth * 0.85;
      const ch = 0.085 + 0.04 * (1 - closeK);
      const cardinals: ReadonlyArray<readonly [number, number, number, number, number]> = [
        [ 1,  0, lobeDepth, r * 0.52, 0.06],
        [-1,  0, lobeDepth, r * 0.48, -0.08],
        [ 0,  1, r * 0.54, lobeDepth, -0.05],
        [ 0, -1, r * 0.48, lobeDepth, 0.07],
      ];
      for (const [dx, dz, hx, hz, asym] of cardinals) {
        const lx = c.x + dx * (lobeMid + asym) + (dz !== 0 ? asym * 1.6 : 0);
        const lz = c.z + dz * (lobeMid - asym) + (dx !== 0 ? asym * 1.6 : 0);
        // Dark slag crust plate creeping inward
        this.crustBatch.push(lx, c.y + ch, lz, hx, ch, hz, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
        // Glowing heated viscous lip tucked right along the inward-facing edge of the advancing crust!
        const lipX = c.x + dx * (innerEdge + 0.14);
        const lipZ = c.z + dz * (innerEdge + 0.14);
        const lipHX = dx !== 0 ? 0.16 : Math.max(0.18, innerEdge * 0.72);
        const lipHZ = dz !== 0 ? 0.16 : Math.max(0.18, innerEdge * 0.72);
        this.moltenBatch.push(lipX, c.y + rimH * 0.5, lipZ, lipHX, rimH * 0.45, lipHZ, MC_COL.deep, MC_COL.base);
      }
      // 4 corner dark crust wedges filling the octagonal ring organically so the crater reads as a true rounded molten pit!
      const cornerDist = (outerR + innerEdge) * 0.46;
      const cornerSz = Math.max(0.26, (outerR - innerEdge) * 0.52 + r * 0.14);
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        this.crustBatch.push(
          c.x + sx * cornerDist, c.y + ch * 0.92, c.z + sz * cornerDist,
          cornerSz * 0.76, ch * 0.92, cornerSz * 0.76,
          MC_COL.crustMid, MC_COL.crustDark, MC_COL.crustHot,
        );
      }
    }

    // 3) Broad concentric steamed-bun molten copper domes ("馒头形" — base width >= 2.4x height, strictly monotonically shrinking tiers,
    //    heavy dark slag crust shell cracking & sliding flush down the dome slope, 4 large fused multi-cell globs flung at peak, slumping into an outside-in sealing crater!)
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const col = this.columns[i];
      col.age += safeDt;
      const totalDur = col.riseDur + col.holdDur + col.slumpDur;
      if (col.age >= totalDur) {
        this.columns.splice(i, 1);
        continue;
      }

      let hK: number;
      let widthMul = 1.0;
      let crustSlide = 0.0; // 0 = thick dark crust shell intact across dome, 1 = plates split & slid down lower slope!
      if (col.age < col.riseDur) {
        const u = col.age / col.riseDur;
        const su = u * u * (3 - 2 * u);
        hK = 0.18 + 0.82 * su;
        widthMul = 0.86 + 0.14 * su;
        crustSlide = Math.max(0, (u - 0.28) / 0.72) * 0.70;
      } else if (col.age < col.riseDur + col.holdDur) {
        const u = (col.age - col.riseDur) / col.holdDur;
        hK = 1.0 + Math.sin(u * Math.PI) * 0.05;
        widthMul = 1.0 + Math.sin(u * Math.PI) * 0.04;
        crustSlide = 0.70 + u * 0.30;
        // Fling ONE cohesive burst of 4 large multi-cell fused globs from the dome crest at peak!
        if (col.globsFlung === 0 && u >= 0.14) {
          col.globsFlung = 1;
          this.spawnGlobSplash(V3(col.x, col.baseY + col.maxH * 1.02, col.z), {
            count: 4,
            speed: 3.65,
            up: 4.35,
            scale: 1.18,
            surfaceY: col.baseY,
          });
        }
      } else {
        const u = (col.age - col.riseDur - col.holdDur) / col.slumpDur;
        const su = u * u;
        hK = Math.max(0.04, 1.0 - su);
        widthMul = 1.0 + u * 0.24;
        crustSlide = 1.0;
        // Spawn wide bright outside-in sealing crater right as the dome collapses back!
        if (col.globsFlung < 2 && u >= 0.58) {
          col.globsFlung = 2;
          this.spawnCrater(col.x, col.baseY, col.z, col.radius * 1.18, 1.45);
        }
      }

      const curH = Math.max(0.14, col.maxH * hK);
      const R = col.radius * widthMul;
      const tiers = 7;
      const tierH = curH / tiers;

      // Grounding skirt: wide cooled dark-slag ring seating dome organically into the bath
      this.crustBatch.push(col.x, col.baseY + 0.06, col.z, R * 1.10, 0.07, R * 0.88, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
      this.crustBatch.push(col.x, col.baseY + 0.06, col.z, R * 0.88, 0.07, R * 1.10, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);

      // 7 strictly monotonically shrinking concentric dome tiers (true steamed-bun dome silhouette — ZERO arms, ZERO waist, ZERO floating blocks!)
      for (let ti = 0; ti < tiers; ti++) {
        const frac = (ti + 0.35) / tiers;
        const rFrac = Math.sqrt(Math.max(0.09, 1.0 - frac * frac * 0.92));
        const rTier = R * rFrac;
        const yBot = col.baseY + ti * tierH;
        const yMid = yBot + tierH * 0.56;
        const halfH = tierH * 0.62;

        // Deep burnt-orange outer skin -> vivid orange mid -> golden glow ONLY where crust cracked open at crown!
        const sideHex = ti <= 2 ? MC_COL.deep : (ti <= 4 ? MC_COL.base : MC_COL.flow);
        const topHex = ti <= 2 ? MC_COL.base : (ti <= 4 ? MC_COL.flow : (crustSlide > 0.32 ? MC_COL.core : MC_COL.flow));

        this.moltenBatch.push(col.x, yMid, col.z, rTier * 0.92, halfH, rTier * 0.92, sideHex, topHex, MC_COL.deep);
        this.moltenBatch.push(col.x, yMid, col.z, rTier * 1.00, halfH * 0.94, rTier * 0.70, sideHex, topHex, MC_COL.deep);
        this.moltenBatch.push(col.x, yMid, col.z, rTier * 0.70, halfH * 0.94, rTier * 1.00, sideHex, topHex, MC_COL.deep);
      }

      // Thick dark slag crust shell covering the dome early -> splitting radially into 6 chunky dark plates that slide flush down the dome slope!
      // Every plate's Y is pinned directly onto the dome surface curve y(r) = baseY + curH * sqrt(1 - rNorm^2) so ZERO blocks ever float!
      const plateSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
        [ 1.0,  0.0, 0.32, 0.56], // East crust slab
        [-1.0,  0.0, 0.32, 0.56], // West crust slab
        [ 0.0,  1.0, 0.56, 0.32], // South crust slab
        [ 0.0, -1.0, 0.56, 0.32], // North crust slab
        [ 0.68, 0.68, 0.30, 0.30], // SE shoulder crust chunk
        [-0.68, 0.68, 0.30, 0.30], // SW shoulder crust chunk
      ];
      const rNorm = 0.24 + crustSlide * 0.56; // slides smoothly from crown (0.24) down slope to lower skirt (0.80)!
      const yNorm = Math.sqrt(Math.max(0.09, 1.0 - rNorm * rNorm * 0.92));
      const plateY = col.baseY + curH * yNorm + 0.025;
      const plateThick = 0.095;
      for (let pi = 0; pi < plateSpecs.length; pi++) {
        const [dx, dz, wxK, wzK] = plateSpecs[pi];
        const radial = Math.hypot(dx, dz);
        const rn = Math.min(0.86, rNorm * (pi >= 4 ? 1.04 : 1.0));
        const yn = Math.sqrt(Math.max(0.08, 1.0 - rn * rn * 0.92));
        const px = col.x + (dx / radial) * R * rn;
        const pz = col.z + (dz / radial) * R * rn;
        const py = col.baseY + curH * yn + 0.02;
        const hx = R * wxK * 0.72;
        const hz = R * wzK * 0.72;
        this.crustBatch.push(px, py, pz, hx, plateThick, hz, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
      }
      // Thick dark slag cap covering the dome top during early swell (crustSlide < 0.45): cracks into 2 parting halves as the dome pushes up!
      if (crustSlide < 0.45) {
        const splitU = crustSlide / 0.45;
        const gap = splitU * R * 0.22;
        const capW = R * 0.28 * (1 - splitU * 0.25);
        const capD = R * 0.46 * (1 - splitU * 0.20);
        const capY = col.baseY + curH + 0.03 - splitU * 0.08;
        this.crustBatch.push(col.x - capW - gap, capY, col.z, capW, 0.085, capD, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
        this.crustBatch.push(col.x + capW + gap, capY, col.z, capW, 0.085, capD, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
      }
      void plateY;
    }

    // 4) Broad viscous crust swells (dark slag crust slabs visibly heaving up & splitting apart along glowing stepped fissures!)
    for (let i = this.swells.length - 1; i >= 0; i--) {
      const sw = this.swells[i];
      sw.age += safeDt;
      if (sw.age >= sw.dur) {
        this.swells.splice(i, 1);
        continue;
      }
      const u = sw.age / sw.dur;
      const heave = Math.sin(u * Math.PI);
      const split = Math.min(1.0, u * 1.65) * 0.46; // crust plates drift apart smoothly!
      const riseY = sw.y + heave * 0.22;
      const halfW = sw.w * 0.24;
      const halfD = sw.d * 0.46;

      // Glowing stepped fissure bed exposed between the drifting dark crust plates
      const crackSteps = Math.max(2, Math.floor(Math.min(1, u * 2.1) * 5));
      for (let k = 0; k < crackSteps; k++) {
        const zOff = ((k / 4) - 0.5) * sw.d * 0.82;
        const cHex = k % 2 === 0 ? MC_COL.core : MC_COL.flow;
        this.moltenBatch.push(sw.x, riseY + 0.03, sw.z + zOff, split + 0.18, 0.09, sw.d * 0.14, cHex, MC_COL.whiteHot);
      }
      // Two thick dark slag crust plates pushed left & right by the swelling molten metal beneath!
      this.crustBatch.push(sw.x - halfW - split, riseY + 0.09, sw.z, halfW, 0.10, halfD, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
      this.crustBatch.push(sw.x + halfW + split, riseY + 0.08, sw.z, halfW, 0.10, halfD, MC_COL.crustDark, MC_COL.crustMid, MC_COL.crustHot);
      // Glowing rim seam along the inner split edge of each crust slab
      this.moltenBatch.push(sw.x - split - 0.04, riseY + 0.07, sw.z, 0.07, 0.07, halfD * 0.92, MC_COL.base, MC_COL.flow);
      this.moltenBatch.push(sw.x + split + 0.04, riseY + 0.07, sw.z, 0.07, 0.07, halfD * 0.92, MC_COL.base, MC_COL.flow);
    }

    this.crustBatch.commit();
    this.moltenBatch.commit();
  }

  dispose() {
    this.clear();
    this.crustBatch.dispose();
    this.moltenBatch.dispose();
    this.underLight?.dispose();
    this.group.parent?.remove(this.group);
  }
}

// ------------------------------------------------------------------ Forged Iron Chain Rig (铁链是实体：绷紧、发红、崩断甩击、链环成方块飞散落地)

interface FlyingIronLink {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  heat: number;
  bounced: boolean;
  settled: boolean;
}

/**
 * Dynamic axis-aligned forged iron chain rig (1 draw call, WebGL1-safe):
 * renders taut glowing mooring chains, a snapping whip chain, and flying square iron links that bounce & settle on stone!
 */
export class ForgedIronChainRig {
  readonly mesh: THREE.Mesh;
  private batch: VoxelBoxBatch;
  private chords: Array<{ a: THREE.Vector3; b: THREE.Vector3; sag: number; intact: boolean }> = [];
  private tension = 0;
  private heat = 0;
  private t = 0;

  // Whipping severed chain state (Beat 3 hazard!)
  private whipActive = false;
  private whipOrigin = new THREE.Vector3();
  private whipTip = new THREE.Vector3();
  private whipProgress = 0; // 0..1 approach toward target
  private whipShattered = false;

  // Solid flying square iron links after snapping/cleaving
  private links: FlyingIronLink[] = [];

  constructor(
    chords: Array<[THREE.Vector3, THREE.Vector3, number]>,
    opts: { parent?: THREE.Object3D; maxBoxes?: number } = {},
  ) {
    this.chords = chords.map(([a, b, sag]) => ({ a: a.clone(), b: b.clone(), sag, intact: true }));
    this.batch = new VoxelBoxBatch(opts.maxBoxes ?? 260, {
      name: 'forgedIronChainRig',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.mesh = this.batch.mesh;
    (opts.parent ?? worldScene).add(this.mesh);
    this.rebuild();
  }

  /** Set chain tension (0 = slack sag, 1 = pulled razor-taut & humming) and glowing heat (0 = cold dark iron, 1 = red-orange hot). */
  setTension(tension: number, heat: number) {
    this.tension = Math.max(0, Math.min(1, tension));
    this.heat = Math.max(0, Math.min(1, heat));
  }

  /** Snap all moored chains, launch flying iron link blocks, and start whipping one hot chain toward `target`! */
  snapAndWhip(origin: THREE.Vector3, target: THREE.Vector3) {
    for (const c of this.chords) {
      if (!c.intact) continue;
      c.intact = false;
      // Burst square forged iron links from every broken chord
      const mid = c.a.clone().lerp(c.b, 0.5);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + 0.3;
        this.links.push({
          x: mid.x + (Math.random() - 0.5) * 1.4,
          y: mid.y + 0.2,
          z: mid.z + (Math.random() - 0.5) * 1.4,
          vx: Math.cos(ang) * (2.6 + Math.random() * 2.8),
          vy: 2.8 + Math.random() * 3.4,
          vz: Math.sin(ang) * (2.6 + Math.random() * 2.8),
          hx: 0.16, hy: 0.11, hz: 0.15,
          heat: 0.85,
          bounced: false,
          settled: false,
        });
      }
    }
    this.whipActive = true;
    this.whipShattered = false;
    this.whipOrigin.copy(origin);
    this.whipTip.copy(target);
    this.whipProgress = 0;
  }

  /** Drive whip approach progress (0..1) from the setpiece timeline. */
  setWhipProgress(u: number) {
    this.whipProgress = Math.max(0, Math.min(1.2, u));
  }

  /** Cleave/shatter the whipping iron chain into tumbling square iron link blocks flying outward & bouncing onto stone! */
  shatterWhip(cutAt: THREE.Vector3) {
    if (this.whipShattered) return;
    this.whipShattered = true;
    this.whipActive = false;
    for (let k = 0; k < 14; k++) {
      const frac = k / 13;
      const px = this.whipOrigin.x + (cutAt.x - this.whipOrigin.x) * (0.25 + frac * 0.75);
      const py = this.whipOrigin.y + (cutAt.y - this.whipOrigin.y) * (0.25 + frac * 0.75);
      const pz = this.whipOrigin.z + (cutAt.z - this.whipOrigin.z) * (0.25 + frac * 0.75);
      const side = (k % 2 === 0 ? 1 : -1) * (2.4 + (k % 4) * 1.1);
      this.links.push({
        x: px, y: py, z: pz,
        vx: side + (Math.random() - 0.5) * 1.8,
        vy: 2.6 + (k % 3) * 1.4,
        vz: -1.6 + (Math.random() - 0.5) * 3.2,
        hx: k % 2 === 0 ? 0.13 : 0.09,
        hy: k % 2 === 0 ? 0.08 : 0.12,
        hz: k % 2 === 0 ? 0.10 : 0.13,
        heat: 0.68,
        bounced: false,
        settled: false,
      });
    }
  }

  hideAll() {
    for (const c of this.chords) c.intact = false;
    this.whipActive = false;
    this.whipShattered = true;
    this.links.length = 0;
    this.batch.reset();
    this.batch.commit();
  }

  private linkColor(heat: number, bright: boolean): number {
    if (heat < 0.25) return bright ? 0x4a4f5a : 0x2c3038;
    if (heat < 0.58) return bright ? 0x7c2d18 : 0x45221a;
    if (heat < 0.84) return bright ? 0xc84e12 : 0x7e2a0e;
    return bright ? 0xf28c1c : 0xc45410;
  }

  private rebuild() {
    this.batch.reset();
    // 1) Intact moored chains (orthogonal link boxes, sag tightens + high-frequency taut hum when tension -> 1!)
    for (const c of this.chords) {
      if (!c.intact) continue;
      const dist = c.a.distanceTo(c.b);
      const steps = Math.max(8, Math.round(dist / 0.26));
      const alongX = Math.abs(c.b.x - c.a.x) >= Math.abs(c.b.z - c.a.z);
      const curSag = c.sag * (1 - this.tension * 0.92);
      const vib = this.tension > 0.35 ? Math.sin(this.t * 68) * 0.045 * this.tension : 0;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = c.a.x + (c.b.x - c.a.x) * u;
        const z = c.a.z + (c.b.z - c.a.z) * u;
        const y = c.a.y + (c.b.y - c.a.y) * u - Math.sin(u * Math.PI) * curSag + Math.sin(u * Math.PI) * vib;
        const horiz = (i & 1) === 0;
        const lx = alongX ? 0.16 : (horiz ? 0.12 : 0.08);
        const lz = alongX ? (horiz ? 0.12 : 0.08) : 0.16;
        const ly = horiz ? 0.08 : 0.14;
        // Center links heat brightest under tension!
        const localHeat = this.heat * (0.55 + 0.45 * Math.sin(u * Math.PI));
        const hex = this.linkColor(localHeat, horiz);
        this.batch.push(x, y, z, lx, ly, lz, hex, this.linkColor(Math.min(0.92, localHeat + 0.12), true));
      }
    }

    // 2) Active snapping whip chain arcing toward Hero for Beat 3 (tight forged iron links, glowing red-hot toward severed tip)!
    if (this.whipActive && !this.whipShattered && this.whipProgress > 0.01) {
      const segs = 26;
      const reach = Math.min(1.04, this.whipProgress);
      for (let i = 0; i <= segs; i++) {
        const u = (i / segs) * reach;
        const wave = Math.sin(u * Math.PI * 1.5 - this.t * 14) * 0.28 * u;
        const arcY = Math.sin(u * Math.PI) * 0.55;
        const x = this.whipOrigin.x + (this.whipTip.x - this.whipOrigin.x) * u;
        const y = this.whipOrigin.y + (this.whipTip.y - this.whipOrigin.y) * u + arcY;
        const z = this.whipOrigin.z + (this.whipTip.z - this.whipOrigin.z) * u + wave;
        const horiz = (i & 1) === 0;
        const isTip = i >= segs - 3;
        const localHeat = isTip ? 0.92 : (0.38 + u * 0.44);
        const hex = this.linkColor(localHeat, horiz);
        const topHex = this.linkColor(Math.min(0.96, localHeat + 0.14), true);
        const s = isTip ? 1.12 : 0.92;
        this.batch.push(x, y, z, (horiz ? 0.14 : 0.09) * s, (horiz ? 0.09 : 0.14) * s, 0.11 * s, hex, topHex);
      }
    }

    // 3) Solid flying & landed square iron link blocks!
    for (const lk of this.links) {
      const hex = this.linkColor(lk.heat, true);
      this.batch.push(lk.x, lk.y, lk.z, lk.hx, lk.hy, lk.hz, hex, this.linkColor(Math.min(1, lk.heat + 0.12), true));
    }

    this.batch.commit();
  }

  update(dt: number) {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.t += safeDt;
    for (const lk of this.links) {
      lk.heat = Math.max(0.15, lk.heat - safeDt * 0.35);
      if (lk.settled) continue;
      lk.vy -= 18.5 * safeDt;
      lk.x += lk.vx * safeDt;
      lk.y += lk.vy * safeDt;
      lk.z += lk.vz * safeDt;
      const floorY = 0.08 + lk.hy;
      if (lk.y <= floorY && lk.vy < 0) {
        lk.y = floorY;
        if (!lk.bounced) {
          lk.bounced = true;
          lk.vy = -lk.vy * 0.34;
          lk.vx *= 0.55;
          lk.vz *= 0.55;
        } else {
          lk.settled = true;
          lk.vx = lk.vy = lk.vz = 0;
        }
      }
    }
    this.rebuild();
  }

  dispose() {
    this.batch.dispose();
    this.links.length = 0;
  }
}

// ================================================================== Water & Ice Elements (水与冰：细格台阶高度场水面、成团白沫水头、垛口连贯水柱、低漂湿砖、抛物线水花涟漪、格子冰裂与半透棱角冰块)

const wClamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wSmooth = (t: number) => {
  const c = wClamp01(t);
  return c * c * (3 - 2 * c);
};

const WATER_STEP_Y = 0.07; // Exact 7cm voxel height quantization (横平竖直、零斜面、零三角形)
const quantY = (h: number) => (h <= 0.025 ? 0 : Math.max(WATER_STEP_Y, Math.round(h / WATER_STEP_Y) * WATER_STEP_Y));

export interface FloodWaveObstacle {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export interface FloodChaseFront {
  /** World X/Z of the leading center of this advancing wave front. */
  x: number;
  z: number;
  /** Unit advance direction (dirX, dirZ): water extends BEHIND the front in (-dirX, -dirZ). */
  dirX: number;
  dirZ: number;
  /** Half-width perpendicular to travel direction (metres). */
  halfWidth: number;
  /** Trailing length behind the leading crest (metres). */
  tailLen: number;
  crestH: number;
  tailH: number;
}

export interface FloodWaveState {
  /** Leading X position of the East -> West surging flood front (moves from +18.6 toward -16.0). */
  frontX: number;
  /** Trailing eastern anchor X of the continuous sheet (default +19.5). */
  eastX: number;
  /** Wave crest height above deck (metres, e.g. 0.55..2.05). */
  crestH: number;
  /** Trailing flood depth behind the wave crest (metres, e.g. 0.18..0.44). */
  tailH: number;
  /** Center Z of the parted blade trench during Beat 4 climax split (e.g. 1.45). */
  splitZ: number;
  /** X position where the blade split originates (e.g. -2.0). */
  splitX: number;
  /** 0 = solid unsplit wave wall; 0..1 = parted open along blade line exposing dark wet stone bricks! */
  splitOpen: number;
  /** 0..1 closing sweep from far East (+X) back toward near West (-X) over ~1.5s. */
  splitCloseU?: number;
  /** Half-width (Z) of the parted corridor when splitOpen == 1 (default 1.70m per side). */
  splitHalfW: number;
  /** Overall opacity / fade 0..1. */
  opacity: number;
  /** Optional oriented chasing/converging wave fronts (additive multi-directional mode; default 1D behavior unchanged when omitted). */
  chaseFronts?: readonly FloodChaseFront[];
  /** Optional world-space sampling bounds [x0, z0, x1, z1] when chaseFronts is active. */
  chaseBounds?: readonly [number, number, number, number];
  /** Optional flanking water stream strength (0..1) keeping rushing water visible past both sides of Drum Dais in Freeze Frame. */
  flankStream?: number;
  /** Optional White Gate Tower warm lamp reflection strength (0..1.5, ramps up dramatically when tower lights snap ON in Freeze Frame!). */
  towerLightK?: number;
  /** Optional hero XZ anchor for strict camera-to-hero sightline wave suppression (prevents waves fogging lens on tight turns!). */
  camSightHero?: readonly [number, number];
}

/**
 * Centralized Baimen Real Fluid Water Appearance Parameters (单一外观配置入口 — 后续全游戏水规范定稿后只需在此一处对齐).
 * All fluid water elements (FloodWaveSheet, OvertopWaterCurtain, WaterArchCurtain) read exclusively from this config.
 */
export const BAIMEN_WATER_LOOK = {
  /** Heightfield sampling grid spacing (metres) by quality tier: High 0.21m, Mid 0.35m, Low 0.50m. */
  gridCell: { high: 0.21, mid: 0.35, low: 0.50 },
  /** Beer-Lambert depth absorption colors in TRUE LINEAR HDR (matches post.ts ACES + toSRGB + bloom pipeline -> deep ocean teal to translucent turquoise!). */
  deepColor: [0.003, 0.026, 0.058] as readonly [number, number, number],
  midColor: [0.008, 0.088, 0.155] as readonly [number, number, number],
  shallowColor: [0.024, 0.205, 0.305] as readonly [number, number, number],
  /** Subsurface translucent jewel-turquoise glow visible through thin curling breaking wave crests (linear HDR). */
  sssColor: [0.022, 0.340, 0.450] as readonly [number, number, number],
  /** Soft organic cool-white sea-foam tint (linear HDR calibrated below bloom threshold so foam stays crisp lacy surf, NEVER snowbank blowout!). */
  foamColor: [0.46, 0.54, 0.60] as readonly [number, number, number],
  /** Cold winter overcast moonlit sky Fresnel reflection color (linear HDR). */
  skyReflectColor: [0.055, 0.105, 0.158] as readonly [number, number, number],
  /** Overhead-NW winter moonlight direction & crisp sparkling specular highlight tint (linear HDR). */
  moonDir: [-0.36, 0.72, -0.59] as readonly [number, number, number],
  moonColor: [0.75, 0.88, 1.05] as readonly [number, number, number],
  /** White Gate Tower warm golden window/lantern reflection anchor & saturated linear amber-gold color. */
  towerLightPos: [-1.96, 4.2, -12.6] as readonly [number, number, number],
  towerLightColor: [1.15, 0.54, 0.10] as readonly [number, number, number],
  /** Forward horizontal curl push at steep wave head (metres) & outward curl push along Beat 4 split walls. */
  curlPush: 0.42,
  splitCurlPush: 0.58,
  /** Surface flow ripple frequency, scroll speed & fragment normal perturbation strength. */
  rippleScale: 3.15,
  rippleSpeed: 3.25,
  rippleNormalStrength: 0.72,
  /** Optical translucency & Fresnel curve. */
  fresnelPower: 3.6,
  opacityShallow: 0.56,
  opacityDeep: 0.93,
} as const;

// Shared WebGL1-safe GLSL ES 1.00 procedural noise helpers (ZERO dFdx/dFdy, ZERO texture fetches!)
const WATER_GLSL_NOISE = `
float wHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = wHash(i);
  float b = wHash(i + vec2(1.0, 0.0));
  float c = wHash(i + vec2(0.0, 1.0));
  float d = wHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float wFbm(vec2 p) {
  float v = 0.0;
  v += 0.54 * wNoise(p);
  p = p * 2.07 + vec2(13.4, -7.8);
  v += 0.30 * wNoise(p);
  p = p * 2.13 + vec2(-9.2, 11.1);
  v += 0.16 * wNoise(p);
  return v;
}
`;

const FLOOD_WATER_VS = `
attribute vec4 aWater;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vWater;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vWater = aWater;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FLOOD_WATER_FS = `
precision mediump float;
uniform float uTime;
uniform float uOpacity;
uniform float uTowerIntensity;
uniform vec3 uDeepCol;
uniform vec3 uMidCol;
uniform vec3 uShallowCol;
uniform vec3 uSssCol;
uniform vec3 uFoamCol;
uniform vec3 uSkyCol;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform vec3 uTowerPos;
uniform vec3 uTowerCol;
uniform float uRippleScale;
uniform float uRippleSpeed;
uniform float uRippleNorm;
uniform float uFresnelPow;
uniform float uOpShallow;
uniform float uOpDeep;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vWater;
${WATER_GLSL_NOISE}
void main() {
  float h = max(0.0, vWater.x);
  float foamIn = clamp(vWater.y, 0.0, 1.0);
  float flen = length(vWater.zw);
  vec2 flow = flen > 0.04 ? (vWater.zw / flen) : vec2(-1.0, 0.0);
  vec2 perp = vec2(-flow.y, flow.x);

  // Flow-aligned coordinates so directional ripples & lacy foam streaks physically travel along the flood current!
  float fu = dot(vWorldPos.xz, flow);
  float fv = dot(vWorldPos.xz, perp);
  float tS = uTime * uRippleSpeed;

  // Analytic directional multi-octave flow ripples (continuous fine turbulent wavelets, zero derivatives needed!)
  float k1 = uRippleScale;
  float ph1 = fu * k1 * 1.15 - tS * 1.45 + fv * k1 * 0.38;
  float ph2 = fu * k1 * 2.05 - tS * 2.15 - fv * k1 * 0.92 + 1.4;
  float ph3 = fu * k1 * 3.55 - tS * 2.95 + fv * k1 * 1.68 + 2.7;
  float ph4 = fv * k1 * 2.65 + sin(fu * 1.35 - tS * 0.95) * 1.4;

  float dU = cos(ph1) * 0.46 + cos(ph2) * 0.36 + cos(ph3) * 0.28;
  float dV = cos(ph1) * 0.16 - cos(ph2) * 0.28 + cos(ph3) * 0.22 + cos(ph4) * 0.30;
  float nA = wNoise(vec2(fu * 1.85 - tS * 0.72, fv * 2.15));
  float nB = wNoise(vec2(fu * 3.60 - tS * 1.25 + 4.1, fv * 3.85 - 2.3));
  dU += (nB - 0.5) * 0.72;
  dV += (nA - 0.5) * 0.72;

  vec3 baseN = normalize(vNormal);
  vec3 pertXZ = vec3(flow.x * dU + perp.x * dV, 0.0, flow.y * dU + perp.y * dV);
  vec3 N = normalize(baseN + pertXZ * uRippleNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 Lmoon = normalize(uMoonDir);

  // Beer-Lambert depth-tinted rich winter ocean-teal (deep troughs noticeably dark abyssal blue-teal, thin lips translucent turquoise!)
  float depthT = 1.0 - exp(-h * 1.55);
  vec3 bodyCol = mix(uShallowCol, uMidCol, smoothstep(0.0, 0.40, depthT));
  bodyCol = mix(bodyCol, uDeepCol, smoothstep(0.28, 1.0, depthT));

  // Crisp sculptural wave-face & ripple-crest modulation so every square meter clearly reads as flowing ribbed liquid!
  float hemi = 0.46 + 0.54 * clamp(N.y, -0.35, 1.0);
  float moonDiff = max(dot(N, Lmoon), 0.0);
  float rippleRib = 0.80 + 0.36 * clamp(dU * 0.52 + dV * 0.38, -0.55, 0.65);
  float steepDark = 0.68 + 0.32 * clamp(baseN.y, 0.0, 1.0);
  vec3 col = bodyCol * (hemi * 0.66 + moonDiff * 0.58) * rippleRib * steepDark;

  // Vivid backlit jewel-turquoise subsurface scattering through thin curling breaking wave crests!
  float ndv = max(dot(N, V), 0.0);
  float crestMask = smoothstep(0.22, 1.40, h) * (0.35 + 0.65 * (1.0 - clamp(baseN.y, 0.0, 1.0)));
  float sss = crestMask * pow(1.0 - ndv, 1.55) * (0.65 + 0.35 * nA) * 0.82;
  col += uSssCol * sss;

  // Fresnel sky reflection
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, uFresnelPow);
  col = mix(col, uSkyCol, fresnel * 0.48);

  // Sparkling silver-blue moonlight specular glints dancing across directional flow ripples
  vec3 Hmoon = normalize(Lmoon + V);
  float specMoon = pow(max(dot(N, Hmoon), 0.0), 72.0) * 1.45 + pow(max(dot(N, Hmoon), 0.0), 14.0) * 0.24;
  col += uMoonCol * specMoon * (0.42 + 0.58 * fresnel);

  // White Gate Tower warm golden lamp reflections shimmering richly across the dark-teal ripples!
  vec3 toTower = uTowerPos - vWorldPos;
  float tDist = length(toTower);
  vec3 Ltower = toTower / max(tDist, 0.1);
  float tAtten = 1.0 / (1.0 + 0.0024 * tDist * tDist);
  vec3 Htower = normalize(Ltower + V);
  float specTower = pow(max(dot(N, Htower), 0.0), 32.0) * 1.45 + pow(max(dot(N, Htower), 0.0), 7.5) * 0.38;
  col += uTowerCol * specTower * tAtten * uTowerIntensity;

  // Delicate, high-contrast LACY sea-foam surf ONLY at extreme curling crest tips & fine trailing veins (75%+ deep translucent teal ALWAYS shows through!)
  float foamFbm = wFbm(vec2(fu * 1.55 - tS * 0.62, fv * 2.10 + sin(fu * 0.8) * 0.40));
  float foamStreaks = wNoise(vec2(fu * 0.85 - tS * 0.82, fv * 4.40 + (nA - 0.5) * 1.1));
  float filigree = wNoise(vec2(fu * 3.10 - tS * 1.15, fv * 4.10 + foamFbm * 2.4));
  // Thin frothy edge along leading shoreline (never a wide white band!)
  float edgeLace = smoothstep(0.01, 0.05, h) * (1.0 - smoothstep(0.05, 0.18, h)) * smoothstep(0.46, 0.78, foamFbm) * 0.58;
  // Lacy webbed surf concentrated tightly on breaking crest lips (breaks up cleanly into delicate white veins over dark teal!)
  float webMask = smoothstep(0.42, 0.82, foamFbm * 0.56 + foamStreaks * 0.34 + filigree * 0.28);
  float lipCap = smoothstep(0.56, 0.92, foamIn) * smoothstep(0.32, 0.70, foamFbm) * 0.78;
  float lacyVeins = smoothstep(0.18, 0.72, foamIn) * webMask * 0.62;
  float trailStreaks = smoothstep(0.68, 0.92, foamStreaks * 0.62 + filigree * 0.45) * smoothstep(0.25, 1.10, h) * 0.26;
  float foamAlpha = clamp(max(max(lipCap, lacyVeins), max(edgeLace, trailStreaks)), 0.0, 0.82);

  vec3 foamLit = uFoamCol * (0.62 + 0.38 * clamp(N.y * 0.55 + 0.45, 0.0, 1.0) * (0.75 + 0.25 * moonDiff))
    + uTowerCol * (tAtten * uTowerIntensity * 0.22);
  col = mix(col, foamLit, foamAlpha);

  // Soft organic feathered shoreline alpha (eliminates any flat glass-edge or polygon silhouette!)
  float edgeMask = smoothstep(0.006, 0.062, h + (foamFbm - 0.5) * 0.022);
  float waterAlpha = mix(uOpShallow, uOpDeep, smoothstep(0.0, 0.65, depthT));
  float finalAlpha = clamp(max(waterAlpha, foamAlpha * 0.90) * edgeMask * uOpacity, 0.0, 0.95);
  if (finalAlpha < 0.01) discard;

  gl_FragColor = vec4(col, finalAlpha);
}
`;

const CURTAIN_WATER_VS = `
attribute vec3 aCurtain; // x = uAlongSpan, y = vAlongFall (0=crest, 1=deck impact), z = revealWorldX
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vCurtain;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vCurtain = aCurtain;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CURTAIN_WATER_FS = `
precision mediump float;
uniform float uTime;
uniform float uOpacity;
uniform float uActiveWestX;
uniform float uTowerIntensity;
uniform vec3 uDeepCol;
uniform vec3 uMidCol;
uniform vec3 uShallowCol;
uniform vec3 uSssCol;
uniform vec3 uFoamCol;
uniform vec3 uSkyCol;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform vec3 uTowerPos;
uniform vec3 uTowerCol;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vCurtain;
${WATER_GLSL_NOISE}
void main() {
  float spanU = vCurtain.x;
  float fallV = vCurtain.y;
  float revX = vCurtain.z;
  float rev = smoothstep(uActiveWestX - 1.5, uActiveWestX + 1.2, revX);
  if (rev < 0.02) discard;

  // High-speed plunging turbulent water ribbons & fine aerated flow streaks (rich dark-teal body, NOT pale glass!)
  float rushV = fallV * 7.2 - uTime * 5.6;
  float streakA = wFbm(vec2(spanU * 2.25, rushV * 0.68));
  float streakB = wNoise(vec2(spanU * 5.20 + (streakA - 0.5) * 0.85, rushV * 1.15));
  float streakC = wNoise(vec2(spanU * 8.40 - (streakB - 0.5) * 0.6, rushV * 1.65));
  float bodyRibbon = smoothstep(0.18, 0.82, streakA * 0.62 + streakB * 0.45);

  vec3 baseN = normalize(vNormal);
  vec3 N = normalize(baseN + vec3((streakB - 0.5) * 0.62, (streakA - 0.5) * 0.45, (streakC - 0.5) * 0.42));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 Lmoon = normalize(uMoonDir);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.05 + 0.95 * pow(1.0 - ndv, 3.0);

  vec3 bodyCol = mix(uDeepCol, uMidCol, 0.35 + 0.65 * bodyRibbon);
  bodyCol = mix(bodyCol, uShallowCol, smoothstep(0.60, 1.0, fallV) * 0.45 + streakC * 0.22);
  float moonDiff = max(dot(N, Lmoon), 0.0);
  vec3 col = bodyCol * (0.58 + 0.52 * moonDiff) * (0.76 + 0.42 * streakB) + uSssCol * pow(1.0 - ndv, 1.6) * 0.44;
  col = mix(col, uSkyCol, fresnel * 0.34);

  vec3 Hmoon = normalize(Lmoon + V);
  col += uMoonCol * pow(max(dot(N, Hmoon), 0.0), 56.0) * 1.05;
  vec3 toTower = uTowerPos - vWorldPos;
  float tDist = length(toTower);
  vec3 Ltower = toTower / max(tDist, 0.1);
  float tAtten = 1.0 / (1.0 + 0.003 * tDist * tDist);
  vec3 Htower = normalize(Ltower + V);
  col += uTowerCol * pow(max(dot(N, Htower), 0.0), 26.0) * 1.05 * tAtten * uTowerIntensity;

  // Crisp frothy white surf strictly at crest lip, turbulent plunge streaks & deck impact mist!
  float crestFoam = (1.0 - smoothstep(0.02, 0.16, fallV)) * smoothstep(0.36, 0.78, streakA) * 0.72;
  float impactFoam = smoothstep(0.72, 0.95, fallV) * smoothstep(0.32, 0.76, streakA * 0.68 + streakB * 0.52) * 0.80;
  float midStreakFoam = smoothstep(0.68, 0.94, streakB * 0.55 + streakC * 0.55) * 0.46;
  float foam = clamp(max(max(crestFoam, impactFoam), midStreakFoam), 0.0, 0.80);

  vec3 foamLit = uFoamCol * (0.70 + 0.30 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  col = mix(col, foamLit, foam);

  float endFade = smoothstep(0.0, 0.07, fallV) * (1.0 - smoothstep(0.88, 1.0, fallV));
  float alpha = clamp((0.62 + 0.28 * bodyRibbon + foam * 0.28) * endFade * rev * uOpacity, 0.0, 0.92);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

function createWaterUniforms() {
  const L = BAIMEN_WATER_LOOK;
  return {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uTowerIntensity: { value: 0.22 },
    uDeepCol: { value: new THREE.Vector3(...L.deepColor) },
    uMidCol: { value: new THREE.Vector3(...L.midColor) },
    uShallowCol: { value: new THREE.Vector3(...L.shallowColor) },
    uSssCol: { value: new THREE.Vector3(...L.sssColor) },
    uFoamCol: { value: new THREE.Vector3(...L.foamColor) },
    uSkyCol: { value: new THREE.Vector3(...L.skyReflectColor) },
    uMoonDir: { value: new THREE.Vector3(...L.moonDir) },
    uMoonCol: { value: new THREE.Vector3(...L.moonColor) },
    uTowerPos: { value: new THREE.Vector3(...L.towerLightPos) },
    uTowerCol: { value: new THREE.Vector3(...L.towerLightColor) },
    uRippleScale: { value: L.rippleScale },
    uRippleSpeed: { value: L.rippleSpeed },
    uRippleNorm: { value: L.rippleNormalStrength },
    uFresnelPow: { value: L.fresnelPower },
    uOpShallow: { value: L.opacityShallow },
    uOpDeep: { value: L.opacityDeep },
  };
}

/**
 * Single-draw-call Continuous Smooth-Normal Fluid Flood Wave (连续平滑法线真水 + 卷浪水头 + 流向波纹 + 月光与白门楼灯火反光 + 柔化泡沫 + 刀气劈水):
 *   - Unquantized smooth heightfield on fine adaptive grid: High 0.21m, Mid 0.35m, Low 0.50m (strictly <= 20,736 verts -> WebGL1 Uint16Array safe!)
 *   - Forward-curling steep breaking wave head + gentle multi-frequency swells behind + smooth central-difference analytical normals
 *   - Beat 4 blade split parts central corridor cleanly and curls both flanking water walls outward & upward with frothy aerated lips
 *   - Pure WebGL1 GLSL ES 1.00 ShaderMaterial (zero dFdx/dFdy) reading all look parameters from centralized BAIMEN_WATER_LOOK!
 */
export class FloodWaveSheet {
  readonly group = new THREE.Group();
  private readonly maxCols = 144;
  private readonly maxRows = 144;
  private readonly maxVerts = 144 * 144;
  private readonly maxIndices = 143 * 143 * 6;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private nrm: Float32Array;
  private waterData: Float32Array;
  private idxArr: Uint16Array;
  private posAttr: THREE.BufferAttribute;
  private nrmAttr: THREE.BufferAttribute;
  private waterAttr: THREE.BufferAttribute;
  private idxAttr: THREE.BufferAttribute;
  private mat: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private wetMesh: THREE.Mesh;
  private wetMat: THREE.MeshBasicMaterial;
  private zMin: number;
  private zMax: number;
  private obstacles: FloodWaveObstacle[];
  private time = 0;

  // Scratch per-vertex buffers reused every frame (zero GC!)
  private waterH: Float32Array;
  private foamAmt: Float32Array;
  private flowX: Float32Array;
  private flowZ: Float32Array;
  private curlX: Float32Array;
  private curlZ: Float32Array;

  constructor(opts: {
    zMin: number;
    zMax: number;
    nx?: number;
    nz?: number;
    obstacles?: FloodWaveObstacle[];
    name?: string;
  }) {
    this.group.name = opts.name ?? 'floodWaveSheet';
    this.zMin = opts.zMin;
    this.zMax = opts.zMax;
    this.obstacles = opts.obstacles ?? [];

    this.waterH = new Float32Array(this.maxVerts);
    this.foamAmt = new Float32Array(this.maxVerts);
    this.flowX = new Float32Array(this.maxVerts);
    this.flowZ = new Float32Array(this.maxVerts);
    this.curlX = new Float32Array(this.maxVerts);
    this.curlZ = new Float32Array(this.maxVerts);

    this.pos = new Float32Array(this.maxVerts * 3);
    this.nrm = new Float32Array(this.maxVerts * 3);
    this.waterData = new Float32Array(this.maxVerts * 4);
    this.idxArr = new Uint16Array(this.maxIndices);

    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.nrmAttr = new THREE.BufferAttribute(this.nrm, 3);
    this.nrmAttr.setUsage(THREE.DynamicDrawUsage);
    this.waterAttr = new THREE.BufferAttribute(this.waterData, 4);
    this.waterAttr.setUsage(THREE.DynamicDrawUsage);
    this.idxAttr = new THREE.BufferAttribute(this.idxArr, 1);
    this.idxAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('normal', this.nrmAttr);
    this.geo.setAttribute('aWater', this.waterAttr);
    this.geo.setIndex(this.idxAttr);
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.ShaderMaterial({
      uniforms: createWaterUniforms(),
      vertexShader: FLOOD_WATER_VS,
      fragmentShader: FLOOD_WATER_FS,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'floodWaveFluidSurface';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noBatch = true;

    // Subtle darkened wet-brick glaze revealed cleanly inside the Beat 4 blade-parted corridor
    const wetGeo = new THREE.PlaneGeometry(1, 1);
    wetGeo.rotateX(-Math.PI / 2);
    this.wetMat = new THREE.MeshBasicMaterial({
      color: 0x0d1c29,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.wetMesh = new THREE.Mesh(wetGeo, this.wetMat);
    this.wetMesh.name = 'floodWetBricks';
    this.wetMesh.position.y = 0.014;
    this.wetMesh.renderOrder = 2;
    this.wetMesh.frustumCulled = false;
    this.wetMesh.userData.noBatch = true;

    this.group.add(this.wetMesh, this.mesh);
    this.group.visible = false;
  }

  /** Active heightfield spacing strictly per quality tier (High 0.21m, Mid 0.35m, Low 0.50m). */
  private currentCellSize(): number {
    if (QUALITY.tier === 'low') return BAIMEN_WATER_LOOK.gridCell.low;
    if (QUALITY.tier === 'mid') return BAIMEN_WATER_LOOK.gridCell.mid;
    return BAIMEN_WATER_LOOK.gridCell.high;
  }

  /** Irregular curved leading edge X at world Z (organic fluid tongues, NEVER a straight line!). */
  frontXAt(z: number, baseFrontX: number): number {
    const wave =
      Math.sin(z * 0.34 + this.time * 2.4) * 0.92 +
      Math.cos(z * 0.72 - this.time * 3.1) * 0.44 +
      Math.sin(z * 1.24 + 1.4) * 0.22;
    const northLead = Math.max(0, (-z - 4.0) * 0.12);
    return baseFrontX - northLead + wave;
  }

  update(dt: number, st: FloodWaveState) {
    this.time += dt;
    if (st.opacity <= 0.01) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uOpacity.value = Math.min(1.0, st.opacity);
    u.uTowerIntensity.value = st.towerLightK ?? 0.25;

    const useChase = !!(st.chaseFronts && st.chaseFronts.length > 0);
    let cell = this.currentCellSize();
    const xMinW = useChase && st.chaseBounds ? st.chaseBounds[0] : Math.max(-16.0, st.frontX - 2.6);
    const xMaxW = useChase && st.chaseBounds ? st.chaseBounds[2] : Math.min(st.eastX, Math.max(xMinW + 4.0, st.frontX + 14.4));
    const zMinW = useChase && st.chaseBounds ? st.chaseBounds[1] : this.zMin;
    const zMaxW = useChase && st.chaseBounds ? st.chaseBounds[3] : this.zMax;

    // Guarantee vertex grid fits cleanly inside maxCols x maxRows (<= 20,736 Uint16 verts!) without truncating domain
    const spanX = Math.max(1.0, xMaxW - xMinW);
    const spanZ = Math.max(1.0, zMaxW - zMinW);
    const minCell = Math.max(spanX / (this.maxCols - 2), spanZ / (this.maxRows - 2));
    if (cell < minCell) cell = minCell;

    const ix0 = Math.floor(xMinW / cell);
    const ix1 = Math.min(ix0 + this.maxCols - 1, Math.ceil(xMaxW / cell));
    const jz0 = Math.floor(zMinW / cell);
    const jz1 = Math.min(jz0 + this.maxRows - 1, Math.ceil(zMaxW / cell));
    const cols = Math.max(2, ix1 - ix0 + 1);
    const rows = Math.max(2, jz1 - jz0 + 1);

    const splitK = wClamp01(st.splitOpen);
    const closeU = wClamp01(st.splitCloseU ?? 0);
    const closeFrontX = st.splitX + 10.6 - closeU * 12.6;
    const splitHalf = Math.max(0.65, st.splitHalfW);
    const flankK = wClamp01(st.flankStream ?? 0);
    const camP = worldCamera ? worldCamera.position : null;
    const sightHero = st.camSightHero ?? null;
    let sightDx = 0, sightDz = 0, sightLen2 = 0;
    if (camP && sightHero) {
      sightDx = sightHero[0] - camP.x;
      sightDz = sightHero[1] - camP.z;
      sightLen2 = sightDx * sightDx + sightDz * sightDz;
    }
    const curlPush = BAIMEN_WATER_LOOK.curlPush;
    const splitCurlPush = BAIMEN_WATER_LOOK.splitCurlPush;

    // 1) Evaluate continuous smooth unquantized heightfield, flow velocity, horizontal crest curl & soft foam mask
    for (let r = 0; r < rows; r++) {
      const wz = (jz0 + r) * cell;
      const leadX = this.frontXAt(wz, st.frontX);
      const dzSplit = wz - st.splitZ;
      const absDz = Math.abs(dzSplit);

      for (let c = 0; c < cols; c++) {
        const wx = (ix0 + c) * cell;
        const idx = r * cols + c;

        // Smooth horizontal radial fade around camera lens + strict camera-to-hero sightline corridor guard (ZERO wave-in-lens fog!)
        let camFade = 1.0;
        if (camP) {
          const camClr = useChase ? 2.75 : 1.85;
          const cd = Math.hypot(wx - camP.x, wz - camP.z);
          if (cd < camClr) {
            camFade = Math.min(camFade, wSmooth((cd - (camClr - 1.15)) / 1.15));
          }
          if (sightLen2 > 0.25) {
            const proj = ((wx - camP.x) * sightDx + (wz - camP.z) * sightDz) / sightLen2;
            if (proj > -0.05 && proj < 0.94) {
              const px = camP.x + sightDx * proj;
              const pz = camP.z + sightDz * proj;
              const perpD = Math.hypot(wx - px, wz - pz);
              if (perpD < 1.85) {
                camFade = Math.min(camFade, wSmooth((perpD - 0.95) / 0.90));
              }
            }
          }
        }
        if (camFade <= 0.005) {
          this.waterH[idx] = 0;
          this.foamAmt[idx] = 0;
          this.flowX[idx] = -1;
          this.flowZ[idx] = 0;
          this.curlX[idx] = 0;
          this.curlZ[idx] = 0;
          continue;
        }

        let rawH = 0;
        let foam = 0;
        let fxSum = 0;
        let fzSum = 0;
        let fWeight = 0;
        let cxOff = 0;
        let czOff = 0;

        if (useChase && st.chaseFronts) {
          let hitCount = 0;
          for (let fi = 0; fi < st.chaseFronts.length; fi++) {
            const f = st.chaseFronts[fi];
            const rx = wx - f.x;
            const rz = wz - f.z;
            const dRaw = -(rx * f.dirX + rz * f.dirZ);
            const perp = rx * (-f.dirZ) + rz * f.dirX;
            const absP = Math.abs(perp);
            if (absP > f.halfWidth + 0.6 || dRaw < -1.5 || dRaw > f.tailLen + 0.6) continue;
            const leadJit =
              Math.sin(perp * 0.38 + this.time * 2.8 + fi * 1.7) * 0.72 +
              Math.cos(perp * 0.82 - this.time * 3.1) * 0.30 +
              Math.sin(perp * 1.45 + this.time * 2.0) * 0.12;
            const d = dRaw + leadJit;
            if (d < 0 || d > f.tailLen) continue;
            const wMask = 1.0 - wSmooth((absP - Math.max(0.5, f.halfWidth - 2.4)) / 2.4);
            const tMask = 1.0 - wSmooth((d - Math.max(0.5, f.tailLen - 2.6)) / 2.6);
            const envMask = wMask * tMask;
            if (envMask <= 0.01) continue;

            // Smooth sculpted breaking wave profile (gentle enough for zero Low-tier vertical sawtooths while retaining dramatic forward curl!)
            const frontLen = 1.28 + Math.max(0, f.crestH - 1.8) * 0.28;
            const ce = d < frontLen
              ? Math.pow(Math.sin((d / frontLen) * Math.PI * 0.5), 0.68)
              : Math.exp(-Math.pow((d - frontLen) / (4.4 + Math.max(0, f.crestH - 1.8) * 0.65), 1.32));
            const swell =
              Math.sin(d * 1.45 - this.time * 4.6 + perp * 0.32) * 0.10 +
              Math.cos(perp * 0.82 - this.time * 3.0 + d * 0.50) * 0.07 +
              Math.sin((wx + wz) * 1.35 - this.time * 3.6) * 0.04;
            const fh = Math.max(0, (f.tailH + (f.crestH - f.tailH) * ce + swell * (0.45 + 0.55 * ce)) * envMask);

            if (fh > 0.008) {
              hitCount++;
              rawH = hitCount > 1 ? Math.min(3.85, Math.max(rawH, fh) + Math.min(rawH, fh) * 0.28) : Math.min(3.85, fh);
              fxSum += f.dirX * fh;
              fzSum += f.dirZ * fh;
              fWeight += fh;
              // Smooth forward breaking crest curl
              const curlBand = d < frontLen * 1.45
                ? Math.sin(wClamp01(d / (frontLen * 1.45)) * Math.PI) * ce * envMask
                : 0;
              const curlScale = Math.min(1.85, f.crestH / 1.65);
              cxOff += f.dirX * curlBand * curlPush * curlScale;
              czOff += f.dirZ * curlBand * curlPush * curlScale;

              const headFoam = (1.0 - wSmooth((d - 0.10) / (0.88 + Math.max(0, f.crestH - 2.0) * 0.18))) * (0.48 + 0.42 * ce) * envMask;
              const collisionFoam = hitCount > 1 ? Math.pow(ce, 2.0) * 0.65 : 0;
              foam = Math.max(foam, headFoam, collisionFoam);
            }
          }

          // Continuous rushing flanking streams past BOTH sides & north of Drum Dais during Beat 4 split & Freeze Frame
          if (flankK > 0.01 && wz >= -8.0 && wz <= 6.4) {
            const onLeft = wx <= -3.4 && wx >= -13.4;
            const onRight = wx >= 3.4 && wx <= 13.4;
            const onNorth = wz <= -2.9 && wx >= -13.4 && wx <= 13.4;
            if (onLeft || onRight || onNorth) {
              const edgeFade = onLeft
                ? wSmooth((-3.4 - wx) / 1.8) * (1 - wSmooth((-11.8 - wx) / 1.8))
                : onRight
                  ? wSmooth((wx - 3.4) / 1.8) * (1 - wSmooth((wx - 11.8) / 1.8))
                  : wSmooth((-2.9 - wz) / 1.6);
              const flowWave =
                0.56 +
                0.18 * Math.sin(wz * 1.00 - this.time * 4.4 + wx * 0.26) +
                0.10 * Math.cos(wx * 0.90 + this.time * 2.8) +
                0.045 * Math.sin((wx - wz) * 1.65 - this.time * 4.8);
              const fh = Math.max(0, flowWave * edgeFade * flankK);
              if (fh > rawH) rawH = fh;
              if (fh > 0.02) {
                const sFx = onNorth && !onLeft && !onRight ? -0.95 : (onLeft ? -0.25 : 0.25);
                const sFz = onNorth && !onLeft && !onRight ? 0.30 : 0.96;
                fxSum += sFx * fh;
                fzSum += sFz * fh;
                fWeight += fh;
                const bankEdge = Math.exp(-Math.pow((Math.abs(wx) - 4.1) / 0.90, 2.0)) * (onLeft || onRight ? 1 : 0);
                const northBank = onNorth ? Math.exp(-Math.pow((wz + 3.4) / 0.95, 2.0)) : 0;
                foam = Math.max(foam, Math.max(bankEdge, northBank) * 0.46 * flankK);
              }
            }
          }

          // Keep South foreground strictly low during Drum Dais Climax & Freeze Frame so BOTH duelists & plunging Boss stay 100% unveiled!
          if (wz > 2.25 && wx > -5.5 && wx < 5.5 && (splitK > 0.01 || (st.chaseBounds && st.chaseBounds[3] <= 7.5))) {
            const southU = wSmooth((wz - 2.25) / 1.5);
            rawH *= (1.0 - southU * 0.90);
          }
        } else {
          const d = wx - leadX;
          if (d >= 0) {
            const frontLen = 0.95;
            const ce = d < frontLen
              ? Math.pow(Math.sin((d / frontLen) * Math.PI * 0.5), 0.56)
              : Math.exp(-Math.pow((d - frontLen) / 4.0, 1.40));
            const swell =
              Math.sin(wx * 0.62 + this.time * 3.8 + wz * 0.28) * 0.09 +
              Math.cos(wz * 0.72 - this.time * 2.6) * 0.055;
            rawH = Math.max(0, st.tailH + (st.crestH - st.tailH) * ce + swell);
            if (wz > 1.85 && st.frontX < 3.6) {
              const southU = wSmooth((wz - 1.85) / 1.55);
              const climaxK = wSmooth((3.6 - st.frontX) / 2.2);
              rawH *= (1.0 - southU * climaxK * 0.78);
            }
            fxSum = -1; fzSum = 0; fWeight = 1;
            const curlBand = d < frontLen * 1.4 ? Math.sin(wClamp01(d / (frontLen * 1.4)) * Math.PI) * ce : 0;
            cxOff -= curlBand * curlPush;
            foam = Math.max(foam, (1.0 - wSmooth((d - 0.15) / 1.35)) * (0.60 + 0.40 * ce));
          }
        }

        // Smooth obstacle impact V-wake & windward foam collar
        if (rawH > 0.01) {
          for (let oi = 0; oi < this.obstacles.length; oi++) {
            const ob = this.obstacles[oi];
            const dx = wx - ob.x;
            const dz = wz - ob.z;
            const rNorm = Math.hypot(dx / ob.rx, dz / ob.rz);
            if (rNorm < 1.65) {
              const k = wSmooth(1.0 - (rNorm - 0.50) / 1.15);
              if (dx > -0.15) {
                rawH += k * 0.22;
                foam = Math.max(foam, k * 0.85);
              } else {
                rawH = Math.max(0.02, rawH - k * 0.12);
                foam = Math.max(foam, k * 0.42);
              }
            }
          }
        }

        // Beat 4 blade split: smoothly drop corridor around slash line to wet stone & CURL flanking walls outward & upward!
        if (splitK > 0.01 && rawH > 0.005 && wx >= st.splitX - 2.2 && wx <= st.splitX + 11.4) {
          const xStartK = wSmooth((wx - (st.splitX - 1.6)) / 0.9);
          const xCloseK = 1.0 - wSmooth((wx - closeFrontX) / 1.6);
          const localSplit = splitK * xStartK * xCloseK;
          if (localSplit > 0.01) {
            if (absDz <= splitHalf) {
              const edgeT = wSmooth((absDz - (splitHalf - 0.35)) / 0.35);
              rawH *= (1.0 - localSplit * (1.0 - edgeT * 0.12));
              if (localSplit > 0.35 && absDz < splitHalf - 0.25) foam *= (1.0 - localSplit);
            } else if (dzSplit < 0 && absDz <= splitHalf + 3.10) {
              // North flanking wave wall: smooth sculptural curl back with lacy ridge foam (never towering so high it slices White Gate Tower in half!)
              const lipU = 1.0 - (absDz - splitHalf) / 3.10;
              const curlProfile = Math.sin(lipU * Math.PI * 0.92);
              rawH = Math.min(2.35, rawH + 0.52 * curlProfile * localSplit);
              czOff -= curlProfile * splitCurlPush * 1.15 * localSplit;
              const ridgeFoam = Math.exp(-Math.pow((lipU - 0.66) / 0.25, 2.0)) * 0.74 * localSplit;
              foam = Math.max(foam, ridgeFoam);
            } else if (dzSplit > 0) {
              // South foreground rim (camera side): low curling parted lip (<= 0.34m) so both duelists stay 100% clear!
              const lipU = Math.max(0, 1.0 - (absDz - splitHalf) / 1.35);
              rawH = Math.min(rawH, 0.20 + 0.14 * lipU * localSplit);
              czOff += lipU * 0.24 * localSplit;
              foam = Math.max(foam, lipU * 0.48 * localSplit);
            }
          }
        }

        rawH *= camFade;
        this.waterH[idx] = rawH;
        this.foamAmt[idx] = rawH > 0.008 ? wClamp01(foam) : 0;
        if (fWeight > 1e-4) {
          const inv = 1.0 / fWeight;
          this.flowX[idx] = fxSum * inv;
          this.flowZ[idx] = fzSum * inv;
        } else {
          this.flowX[idx] = -1;
          this.flowZ[idx] = 0;
        }
        this.curlX[idx] = cxOff * camFade;
        this.curlZ[idx] = czOff * camFade;
      }
    }

    // 2) Populate displaced smooth vertex positions & per-vertex shader data
    const pos = this.pos;
    const wd = this.waterData;
    for (let r = 0; r < rows; r++) {
      const wz = (jz0 + r) * cell;
      for (let c = 0; c < cols; c++) {
        const wx = (ix0 + c) * cell;
        const idx = r * cols + c;
        const h = this.waterH[idx];
        const p3 = idx * 3;
        pos[p3] = wx + this.curlX[idx];
        pos[p3 + 1] = h > 0.002 ? h : -0.015;
        pos[p3 + 2] = wz + this.curlZ[idx];
        const w4 = idx * 4;
        wd[w4] = h;
        wd[w4 + 1] = this.foamAmt[idx];
        wd[w4 + 2] = this.flowX[idx];
        wd[w4 + 3] = this.flowZ[idx];
      }
    }

    // 3) Compute smooth analytical vertex normals via central differences of displaced 3D surface!
    const nrm = this.nrm;
    for (let r = 0; r < rows; r++) {
      const r0 = r > 0 ? r - 1 : r;
      const r1 = r + 1 < rows ? r + 1 : r;
      for (let c = 0; c < cols; c++) {
        const c0 = c > 0 ? c - 1 : c;
        const c1 = c + 1 < cols ? c + 1 : c;
        const idx = r * cols + c;
        const iL = (r * cols + c0) * 3;
        const iR = (r * cols + c1) * 3;
        const iU = (r0 * cols + c) * 3;
        const iD = (r1 * cols + c) * 3;
        // dP/dc (East) & dP/dr (South): cross(dP/dr, dP/dc) points +Y upward!
        const tx = pos[iR] - pos[iL], ty = pos[iR + 1] - pos[iL + 1], tz = pos[iR + 2] - pos[iL + 2];
        const bx = pos[iD] - pos[iU], by = pos[iD + 1] - pos[iU + 1], bz = pos[iD + 2] - pos[iU + 2];
        let nx = by * tz - bz * ty;
        let ny = bz * tx - bx * tz;
        let nz = bx * ty - by * tx;
        const len = Math.hypot(nx, ny, nz);
        const n3 = idx * 3;
        if (len > 1e-5) {
          nx /= len; ny /= len; nz /= len;
          if (ny < -0.35) { nx = -nx; ny = -ny; nz = -nz; }
          nrm[n3] = nx; nrm[n3 + 1] = ny; nrm[n3 + 2] = nz;
        } else {
          nrm[n3] = 0; nrm[n3 + 1] = 1; nrm[n3 + 2] = 0;
        }
      }
    }

    // 4) Emit indexed triangles strictly for active water cells (Uint16Array safe, CCW upward winding!)
    let ic = 0;
    const indices = this.idxArr;
    for (let r = 0; r < rows - 1; r++) {
      const rowOff = r * cols;
      for (let c = 0; c < cols - 1; c++) {
        const v00 = rowOff + c;
        const v01 = v00 + 1;
        const v10 = v00 + cols;
        const v11 = v10 + 1;
        if (
          this.waterH[v00] <= 0.004 &&
          this.waterH[v01] <= 0.004 &&
          this.waterH[v10] <= 0.004 &&
          this.waterH[v11] <= 0.004
        ) continue;
        if (ic + 6 > this.maxIndices) break;
        indices[ic++] = v00;
        indices[ic++] = v10;
        indices[ic++] = v11;
        indices[ic++] = v00;
        indices[ic++] = v11;
        indices[ic++] = v01;
      }
    }

    this.geo.setDrawRange(0, ic);
    if (ic > 0) {
      this.posAttr.needsUpdate = true;
      this.nrmAttr.needsUpdate = true;
      this.waterAttr.needsUpdate = true;
      this.idxAttr.needsUpdate = true;
    }
    this.mesh.visible = ic > 0;

    // 5) Subtle dark wet-brick sheen revealed cleanly inside the Beat 4 parted corridor
    if (splitK > 0.05) {
      this.wetMesh.visible = true;
      this.wetMesh.scale.set(11.5, 1, splitHalf * 2.1);
      this.wetMesh.position.set(st.splitX + 4.0, 0.014, st.splitZ);
      this.wetMat.opacity = Math.min(0.32, st.opacity * splitK * 0.30);
    } else {
      this.wetMesh.visible = false;
      this.wetMat.opacity = 0;
    }
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.wetMesh.geometry.dispose();
    this.wetMat.dispose();
    this.group.parent?.remove(this.group);
  }
}

/**
 * Continuous Curved Battlement Overtopping Water Curtains (翻过垛口的一道道连贯流淌水帘 + 底部白沫):
 *   - Smooth parabolic falling water sheets built once per span (zero per-frame geometry rebuilds, 1 draw call, WebGL1 safe!)
 *   - Shares BAIMEN_WATER_LOOK palette, moonlight & White Gate Tower lamp reflections, animated plunging water ribbons & soft deck impact foam.
 */
export class OvertopWaterCurtain {
  readonly group = new THREE.Group();
  private mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private time = 0;

  constructor(opts: { spans: ReadonlyArray<readonly [number, number]>; zEdge: number; topY?: number; name?: string }) {
    this.group.name = opts.name ?? 'overtopWaterCurtain';
    const topY = opts.topY ?? 1.55;
    const zEdge = opts.zEdge;
    const segV = QUALITY.tier === 'low' ? 6 : QUALITY.tier === 'mid' ? 8 : 10;
    const stepX = QUALITY.tier === 'low' ? 0.55 : QUALITY.tier === 'mid' ? 0.38 : 0.24;

    const pos: number[] = [];
    const nrm: number[] = [];
    const curt: number[] = [];
    const idx: number[] = [];

    for (const [x0, x1] of opts.spans) {
      const spanLen = Math.max(1.0, x1 - x0);
      const nx = Math.max(4, Math.round(spanLen / stepX));
      const baseV = pos.length / 3;
      for (let j = 0; j <= segV; j++) {
        const v = j / segV;
        // Parabolic waterfall curve: rises over battlement lip (v=0..0.15), plunges onto wall-top deck (v=0.15..0.80), fans across deck (v=0.80..1.0)
        let py: number;
        let pz: number;
        let ny: number;
        let nz: number;
        if (v < 0.78) {
          const u = v / 0.78;
          pz = zEdge - 0.55 + u * 2.55;
          py = topY * (1.0 - u * u) + Math.sin(u * Math.PI) * 0.14;
          const dydu = -2.0 * topY * u + Math.cos(u * Math.PI) * Math.PI * 0.14;
          const dzdu = 2.55;
          // Outward-facing normal toward +Z/+Y (south camera side)
          ny = dzdu;
          nz = -dydu;
        } else {
          const u = (v - 0.78) / 0.22;
          pz = zEdge + 2.00 + u * 1.05;
          py = Math.max(0.02, 0.08 * (1.0 - u));
          ny = 1.0;
          nz = 0.22;
        }
        const nl = Math.hypot(ny, nz) || 1;
        ny /= nl; nz /= nl;

        for (let i = 0; i <= nx; i++) {
          const uX = i / nx;
          const wx = x0 + uX * spanLen;
          // Subtle battlement-embrasure undulation along span so curtains spill thickest through crenel gaps!
          const emb = 0.08 * Math.sin(wx * 2.1) * (1.0 - v * 0.6);
          pos.push(wx, Math.max(0.015, py + emb), pz + 0.12 * Math.sin(wx * 1.5) * v);
          nrm.push(0, ny, nz);
          curt.push(wx * 0.45, v, wx);
        }
      }
      const stride = nx + 1;
      for (let j = 0; j < segV; j++) {
        for (let i = 0; i < nx; i++) {
          const v00 = baseV + j * stride + i;
          const v01 = v00 + 1;
          const v10 = v00 + stride;
          const v11 = v10 + 1;
          idx.push(v00, v10, v11, v00, v11, v01);
        }
      }
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    this.geo.setAttribute('aCurtain', new THREE.Float32BufferAttribute(curt, 3));
    this.geo.setIndex(idx);

    const uniforms = {
      ...createWaterUniforms(),
      uActiveWestX: { value: 25.0 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: CURTAIN_WATER_VS,
      fragmentShader: CURTAIN_WATER_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'overtopFluidCurtains';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noBatch = true;

    this.group.add(this.mesh);
    this.group.visible = false;
  }

  update(dt: number, activeWestX: number, opacity: number, towerLightK = 0.25) {
    this.time += dt;
    if (opacity <= 0.01) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uActiveWestX.value = activeWestX;
    this.mat.uniforms.uOpacity.value = Math.min(1.0, opacity);
    this.mat.uniforms.uTowerIntensity.value = towerLightK;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.group.parent?.remove(this.group);
  }
}

/**
 * Single-draw-call Smooth Arched Flood Curtain (东北角拍1滑铲穿过的弧形冲水拱帘 — 连续真水片 + 柔白水沫, WebGL1 safe).
 */
export class WaterArchCurtain {
  readonly group = new THREE.Group();
  private mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private time = 0;

  constructor(opts: { x: number; z: number; yaw?: number; spanW?: number; archH?: number; depth?: number; name?: string }) {
    this.group.name = opts.name ?? 'waterArchCurtain';
    const cx = opts.x, cz = opts.z;
    const yaw = opts.yaw ?? 0;
    // Local +Z faces along runner travel (sin(yaw), cos(yaw)); local +X spans perpendicular across lane!
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const halfW = (opts.spanW ?? 4.6) * 0.5;
    const archH = opts.archH ?? 2.38;
    const depth = opts.depth ?? 1.45;
    const segU = 22;
    const segV = 8;

    const pos: number[] = [];
    const nrm: number[] = [];
    const curt: number[] = [];
    const idx: number[] = [];

    for (let j = 0; j <= segV; j++) {
      const v = j / segV; // 0 = front entry edge, 1 = rear cascading lip
      const dz = (v - 0.5) * depth;
      const lipDrop = Math.pow(v, 1.8) * 0.28;
      for (let i = 0; i <= segU; i++) {
        const u = i / segU; // 0..1 across arch width
        const s = u * 2.0 - 1.0; // -1..+1
        const lx = s * halfW;
        // Clean arch opening in center so standing runner would hit water while low power-slide slips cleanly underneath!
        const archCurve = Math.max(0, 1.0 - Math.pow(Math.abs(s), 2.8));
        const py = Math.max(0.02, archH * archCurve - lipDrop * (0.4 + 0.6 * archCurve) + 0.05 * Math.sin(s * 6.0));
        const lz = dz + (1.0 - archCurve) * 0.20;
        const px = cx + rightX * lx + fwdX * lz;
        const pz = cz + rightZ * lx + fwdZ * lz;
        // Approximate smooth outward normal rotated to world space
        const lnx = s * 0.45;
        const lny = Math.max(0.25, archCurve);
        const lnz = -0.55;
        const wnx = rightX * lnx + fwdX * lnz;
        const wnz = rightZ * lnx + fwdZ * lnz;
        const nl = Math.hypot(wnx, lny, wnz) || 1;
        pos.push(px, py, pz);
        nrm.push(wnx / nl, lny / nl, wnz / nl);
        curt.push(u * 4.5, Math.min(1.0, Math.max(v, 1.0 - archCurve * 0.85)), 99.0);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const v00 = j * stride + i;
        const v01 = v00 + 1;
        const v10 = v00 + stride;
        const v11 = v10 + 1;
        idx.push(v00, v10, v11, v00, v11, v01);
      }
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    this.geo.setAttribute('aCurtain', new THREE.Float32BufferAttribute(curt, 3));
    this.geo.setIndex(idx);

    const uniforms = {
      ...createWaterUniforms(),
      uActiveWestX: { value: -99.0 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: CURTAIN_WATER_VS,
      fragmentShader: CURTAIN_WATER_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'neWaterArchSheet';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noBatch = true;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  update(dt: number, opacity: number, towerLightK = 0.25) {
    this.time += dt;
    if (opacity <= 0.01) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uOpacity.value = Math.min(1.0, opacity);
    this.mat.uniforms.uTowerIntensity.value = towerLightK;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.group.parent?.remove(this.group);
  }
}

/**
 * Single-draw-call slightly tilted buoyant stone brick batch (低漂歪斜湿砖，1 draw call, WebGL1 Uint16Array safe).
 * Used for wall-top bricks gently lifted (<= 0.30m), tilted slightly, drifting with the flood current, colliding, and sinking.
 */
export class DriftingBrickBatch {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private count = 0;

  constructor(readonly maxBoxes: number, name = 'driftingBricks') {
    const vCount = maxBoxes * 24;
    const iCount = maxBoxes * 36;
    this.pos = new Float32Array(vCount * 3);
    this.col = new Float32Array(vCount * 3);
    const idx = new Uint16Array(iCount);
    for (let b = 0; b < maxBoxes; b++) {
      for (let f = 0; f < 6; f++) {
        const vb = b * 24 + f * 4;
        const ib = b * 36 + f * 6;
        idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
        idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('color', this.colAttr);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: false,
      toneMapped: true,
      transparent: false,
      depthWrite: true,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noBatch = true;
  }

  reset() { this.count = 0; }

  pushTilted(
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    yaw: number, rollZ: number, pitchX: number,
    hex: number, topHex: number, botHex: number,
  ) {
    if (this.count >= this.maxBoxes) return;
    const b = this.count++;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const cr = Math.cos(rollZ), sr = Math.sin(rollZ);
    const cp = Math.cos(pitchX), sp = Math.sin(pitchX);

    // Build small rotation matrix R = Ry(yaw) * Rx(pitchX) * Rz(rollZ)
    const m00 = cyw * cr + syw * sp * sr;
    const m01 = -cyw * sr + syw * sp * cr;
    const m02 = syw * cp;
    const m10 = cp * sr;
    const m11 = cp * cr;
    const m12 = -sp;
    const m20 = -syw * cr + cyw * sp * sr;
    const m21 = syw * sr + cyw * sp * cr;
    const m22 = cyw * cp;

    const p = this.pos;
    const c = this.col;
    let vo = b * 24 * 3;

    const writeVert = (lx: number, ly: number, lz: number, r: number, g: number, bl: number) => {
      p[vo]     = cx + m00 * lx + m01 * ly + m02 * lz;
      p[vo + 1] = cy + m10 * lx + m11 * ly + m12 * lz;
      p[vo + 2] = cz + m20 * lx + m21 * ly + m22 * lz;
      c[vo] = r; c[vo + 1] = g; c[vo + 2] = bl;
      vo += 3;
    };

    const writeFace = (
      a: [number, number, number], d1: [number, number, number], d2: [number, number, number], d3: [number, number, number],
      fHex: number, mul: number,
    ) => {
      tmpCol.setHex(fHex);
      const r = Math.min(1, tmpCol.r * mul), g = Math.min(1, tmpCol.g * mul), bl = Math.min(1, tmpCol.b * mul);
      writeVert(a[0], a[1], a[2], r, g, bl);
      writeVert(d1[0], d1[1], d1[2], r, g, bl);
      writeVert(d2[0], d2[1], d2[2], r, g, bl);
      writeVert(d3[0], d3[1], d3[2], r, g, bl);
    };

    writeFace([-hx,  hy,  hz], [ hx,  hy,  hz], [ hx,  hy, -hz], [-hx,  hy, -hz], topHex, 1.08);
    writeFace([-hx, -hy, -hz], [ hx, -hy, -hz], [ hx, -hy,  hz], [-hx, -hy,  hz], botHex, 0.64);
    writeFace([-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz], hex, 0.96);
    writeFace([ hx, -hy, -hz], [-hx, -hy, -hz], [-hx,  hy, -hz], [ hx,  hy, -hz], hex, 0.72);
    writeFace([ hx, -hy,  hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [ hx,  hy,  hz], hex, 0.86);
    writeFace([-hx, -hy, -hz], [-hx, -hy,  hz], [-hx,  hy,  hz], [-hx,  hy, -hz], hex, 0.78);
  }

  commit() {
    this.geo.setDrawRange(0, this.count * 36);
    if (this.count > 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface SplashDrop {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number;
  age: number;
  life: number;
  waterY: number;
  col: number;
}

interface SplashRipple {
  x: number; y: number; z: number;
  r: number; maxR: number;
  age: number; life: number;
}

/**
 * Parabolic water droplets & spray that spawn crisp secondary ripple rings upon falling back into the water!
 * 2 draw calls total (droplets + surface ripple rings), 100% WebGL1 safe.
 */
export class WaterSplashSystem {
  readonly group = new THREE.Group();
  private dropBatch: VoxelBoxBatch;
  private rippleBatch: VoxelBoxBatch;
  private drops: SplashDrop[] = [];
  private ripples: SplashRipple[] = [];

  constructor(maxDrops = 160, maxRipples = 40) {
    this.group.name = 'waterSplashSystem';
    const qRatio = Math.max(0.55, Math.min(1.0, effectLimit(100) / 100));
    this.dropBatch = new VoxelBoxBatch(Math.max(48, Math.round(maxDrops * qRatio)), {
      name: 'waterSplashDrops',
      emissive: false,
      shade: true,
      transparent: true,
      opacity: 0.90,
      depthWrite: false,
      renderOrder: 7,
    });
    this.rippleBatch = new VoxelBoxBatch(Math.max(64, Math.round(maxRipples * 8 * qRatio)), {
      name: 'waterSplashRipples',
      emissive: true,
      shade: false,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      renderOrder: 6,
    });
    this.group.add(this.dropBatch.mesh, this.rippleBatch.mesh);
  }

  emitSplash(at: THREE.Vector3, opts: {
    count?: number;
    speed?: number;
    up?: number;
    spread?: number;
    waterY?: number;
    dirX?: number;
    dirZ?: number;
  } = {}) {
    const n = opts.count ?? 8;
    const spd = opts.speed ?? 3.2;
    const up = opts.up ?? 4.2;
    const sp = opts.spread ?? 0.5;
    const wy = opts.waterY ?? 0.02;
    const dx = opts.dirX ?? 0;
    const dz = opts.dirZ ?? 0;
    for (let i = 0; i < n; i++) {
      if (this.drops.length >= this.dropBatch.maxBoxes) break;
      const ang = Math.random() * Math.PI * 2;
      const rad = (0.35 + Math.random() * 0.65) * spd;
      this.drops.push({
        x: at.x + (Math.random() - 0.5) * sp,
        y: at.y + Math.random() * 0.25,
        z: at.z + (Math.random() - 0.5) * sp,
        vx: Math.cos(ang) * rad + dx,
        vy: up * (0.65 + Math.random() * 0.55),
        vz: Math.sin(ang) * rad + dz,
        size: 0.038 + Math.random() * 0.032,
        age: 0,
        life: 0.80 + Math.random() * 0.35,
        waterY: wy,
        col: i % 3 === 0 ? 0xffffff : (i % 3 === 1 ? 0xc8f2ff : 0x5aa8c8),
      });
    }
  }

  /** Emit a water jet (fine stream squirting through a cracked ice dam before it shatters!). */
  emitJet(from: THREE.Vector3, dir: THREE.Vector3, count = 4, waterY = 0.02) {
    for (let i = 0; i < count; i++) {
      if (this.drops.length >= this.dropBatch.maxBoxes) break;
      const spd = 4.6 + Math.random() * 2.4;
      this.drops.push({
        x: from.x + (Math.random() - 0.5) * 0.12,
        y: from.y + (Math.random() - 0.5) * 0.12,
        z: from.z + (Math.random() - 0.5) * 0.12,
        vx: dir.x * spd + (Math.random() - 0.5) * 0.8,
        vy: dir.y * spd + 0.6 + Math.random() * 0.7,
        vz: dir.z * spd + (Math.random() - 0.5) * 0.8,
        size: 0.048 + Math.random() * 0.036,
        age: 0,
        life: 0.85,
        waterY,
        col: i % 2 === 0 ? 0xecfaff : 0x8ad8f2,
      });
    }
  }

  spawnRipple(x: number, y: number, z: number, maxR = 0.65) {
    if (this.ripples.length >= 42) return;
    this.ripples.push({ x, y, z, r: 0.08, maxR, age: 0, life: 0.46 });
  }

  clear() {
    this.drops.length = 0;
    this.ripples.length = 0;
    this.dropBatch.reset(); this.dropBatch.commit();
    this.rippleBatch.reset(); this.rippleBatch.commit();
  }

  update(dt: number) {
    this.dropBatch.reset();
    const camP = worldCamera ? worldCamera.position : null;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      d.vy -= 15.5 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y <= d.waterY && d.vy < 0) {
        // Droplet falls back into the water -> spawns a crisp secondary ripple ring!
        this.spawnRipple(d.x, d.waterY + 0.03, d.z, 0.38 + d.size * 3.8);
        this.drops.splice(i, 1);
        continue;
      }
      if (d.age >= d.life) {
        this.drops.splice(i, 1);
        continue;
      }
      // Keep droplets strictly >= 1.35m from camera lens
      if (camP && Math.hypot(d.x - camP.x, d.y - camP.y, d.z - camP.z) < 1.35) continue;
      const s = d.size * (1 - (d.age / d.life) * 0.35);
      const stretchY = Math.min(2.2, 1.0 + Math.abs(d.vy) * 0.14);
      this.dropBatch.push(d.x, d.y, d.z, s, s * stretchY, s, d.col, 0xffffff, 0x3b86a8);
    }
    this.dropBatch.commit();

    this.rippleBatch.reset();
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.life) {
        this.ripples.splice(i, 1);
        continue;
      }
      const u = rp.age / rp.life;
      const rad = rp.r + (rp.maxR - rp.r) * (1 - (1 - u) * (1 - u));
      const th = Math.max(0.025, 0.065 * (1 - u));
      const hex = u < 0.45 ? 0xe4f9ff : 0x7ac8e4;
      // Crisp 8-segment octagonal ring on the water surface
      const segs = 8;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const mx = rp.x + Math.cos((a0 + a1) * 0.5) * rad;
        const mz = rp.z + Math.sin((a0 + a1) * 0.5) * rad;
        const segLen = rad * 0.38;
        const isX = Math.abs(Math.sin((a0 + a1) * 0.5)) > 0.7;
        this.rippleBatch.push(mx, rp.y, mz, isX ? segLen : th, 0.018, isX ? th : segLen, hex);
      }
    }
    this.rippleBatch.commit();
  }

  dispose() {
    this.dropBatch.dispose();
    this.rippleBatch.dispose();
    this.drops.length = 0;
    this.ripples.length = 0;
    this.group.parent?.remove(this.group);
  }
}

interface IceShardRec {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  hx: number; hy: number; hz: number;
  age: number; life: number;
  col: number; topCol: number;
  floorY: number;
}

/**
 * Ice element system:
 *   1. Grid-stepped luminous ice cracks crawling cell by cell outward (裂纹沿着格子一格格亮起来往外爬)
 *   2. Angular translucent ice shards brighter than stone (带棱角的半透亮冰块，比石头亮、半透)
 * 2 draw calls total, 100% WebGL1 safe.
 */
export class IceCrackAndShardSystem {
  readonly group = new THREE.Group();
  private crackBatch: VoxelBoxBatch;
  private shardBatch: VoxelBoxBatch;
  private crackCells: Array<{ x: number; y: number; z: number; hx: number; hy: number; hz: number; at: number }> = [];
  private shards: IceShardRec[] = [];

  constructor(maxCrackCells = 96, maxShards = 120) {
    this.group.name = 'iceCrackAndShardSystem';
    this.crackBatch = new VoxelBoxBatch(maxCrackCells, {
      name: 'iceGridCracks',
      emissive: true,
      shade: false,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      renderOrder: 8,
      toneMapped: false,
    });
    this.shardBatch = new VoxelBoxBatch(maxShards, {
      name: 'iceAngularShards',
      emissive: false,
      shade: true,
      transparent: true,
      opacity: 0.70, // Distinct translucent crystal look, noticeably brighter than stone!
      depthWrite: false,
      renderOrder: 7,
      toneMapped: true,
    });
    this.group.add(this.crackBatch.mesh, this.shardBatch.mesh);
  }

  /** Author an orthogonal branching crack pattern across an ice face so cells light up one by one from center outward! */
  seedGridCracks(center: THREE.Vector3, opts: { cellSize?: number; spreadX?: number; spreadY?: number; seed?: number } = {}) {
    this.crackCells.length = 0;
    const cs = opts.cellSize ?? 0.24;
    const sx = opts.spreadX ?? 2.0;
    const sy = opts.spreadY ?? 1.8;
    const rng = makeRng(opts.seed ?? 7319);
    // 6 branching orthogonal crack arms radiating cell-by-cell from impact center
    const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]];
    for (let a = 0; a < dirs.length; a++) {
      let cx = 0, cy = 0;
      let dx = dirs[a][0], dy = dirs[a][1];
      const steps = 6 + (a % 3) * 2;
      for (let s = 0; s < steps; s++) {
        if (s > 0 && rng() < 0.45) {
          // Orthogonal jog along grid
          if (dx !== 0 && dy !== 0) {
            if (rng() < 0.5) dy = 0; else dx = 0;
          } else if (dx !== 0) {
            dy = rng() < 0.5 ? 1 : -1; dx = 0;
          } else {
            dx = rng() < 0.5 ? 1 : -1; dy = 0;
          }
        }
        cx += dx;
        cy += dy;
        const wx = center.x + cx * cs;
        const wy = Math.max(0.18, center.y + cy * cs);
        if (Math.abs(cx * cs) > sx || Math.abs(cy * cs) > sy) break;
        const at = (s + 0.5) / (steps + 1); // 0 -> 1 crawl order
        this.crackCells.push({
          x: wx, y: wy, z: center.z + 0.08,
          hx: dx !== 0 ? cs * 0.58 : cs * 0.22,
          hy: dy !== 0 ? cs * 0.58 : cs * 0.22,
          hz: 0.14,
          at,
        });
      }
    }
  }

  /** Set crack crawl progress (0 = none, 0..1 = cell-by-cell lighting outward; <0 hides all cracks). */
  setCrackProgress(progress: number, pulseT = 0) {
    this.crackBatch.reset();
    if (progress <= 0) {
      this.crackBatch.commit();
      return;
    }
    const pulse = 0.85 + 0.15 * Math.sin(pulseT * 18);
    for (let i = 0; i < this.crackCells.length; i++) {
      const c = this.crackCells[i];
      if (progress < c.at) continue;
      const fresh = progress - c.at < 0.14;
      const hex = fresh ? 0xffffff : (pulse > 0.9 ? 0xc8f6ff : 0x7ce4ff);
      this.crackBatch.push(c.x, c.y, c.z, c.hx, c.hy, c.hz, hex, 0xffffff, 0x52c4e8);
    }
    this.crackBatch.commit();
  }

  /** Burst angular translucent crystal ice shards (brighter than stone, sharp faceted proportions). */
  burstShards(at: THREE.Vector3, opts: {
    count?: number;
    speed?: number;
    up?: number;
    spread?: number;
    size?: number;
    floorY?: number;
    dir?: THREE.Vector3;
  } = {}) {
    const n = opts.count ?? 18;
    const spd = opts.speed ?? 5.4;
    const up = opts.up ?? 4.0;
    const sp = opts.spread ?? 0.9;
    const baseS = opts.size ?? 0.14;
    const floorY = opts.floorY ?? -0.45;
    for (let i = 0; i < n; i++) {
      if (this.shards.length >= this.shardBatch.maxBoxes) break;
      const ang = Math.random() * Math.PI * 2;
      const r = (0.35 + Math.random() * 0.75) * spd;
      const k = 0.65 + Math.random() * 0.85;
      // Sharp faceted prismatic proportions capped strictly <= 0.44m full size (< 0.50m!)
      const shape = i % 3;
      const hx = Math.min(0.22, baseS * k * (shape === 0 ? 1.45 : shape === 1 ? 0.62 : 1.0));
      const hy = Math.min(0.22, baseS * k * (shape === 1 ? 1.50 : 0.72));
      const hz = Math.min(0.22, baseS * k * (shape === 2 ? 1.38 : 0.58));
      this.shards.push({
        x: at.x + (Math.random() - 0.5) * sp,
        y: at.y + (Math.random() - 0.5) * sp * 0.6,
        z: at.z + (Math.random() - 0.5) * sp,
        vx: Math.cos(ang) * r + (opts.dir?.x ?? 0),
        vy: up * (0.45 + Math.random() * 0.85) + (opts.dir?.y ?? 0),
        vz: Math.sin(ang) * r + (opts.dir?.z ?? 0),
        hx, hy, hz,
        age: 0,
        life: 1.05 + Math.random() * 0.55,
        col: i % 2 === 0 ? 0x6cd8f8 : 0x9ce8ff,
        topCol: 0xecfbff,
        floorY,
      });
    }
  }

  clear() {
    this.shards.length = 0;
    this.crackBatch.reset(); this.crackBatch.commit();
    this.shardBatch.reset(); this.shardBatch.commit();
  }

  update(dt: number, onWaterHit?: (x: number, y: number, z: number) => void) {
    this.shardBatch.reset();
    const camP = worldCamera ? worldCamera.position : null;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.shards.splice(i, 1);
        continue;
      }
      s.vy -= 15.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y <= s.floorY && s.vy < 0) {
        // Parabolic shard plunges into water -> triggers splash/ripple and vanishes cleanly (never bounces sky-high!)
        onWaterHit?.(s.x, s.floorY, s.z);
        this.shards.splice(i, 1);
        continue;
      }
      if (camP && Math.hypot(s.x - camP.x, s.y - camP.y, s.z - camP.z) < 1.35) continue;
      const u = s.age / s.life;
      const sc = u > 0.72 ? Math.max(0.1, 1 - (u - 0.72) / 0.28) : 1.0;
      this.shardBatch.push(s.x, s.y, s.z, s.hx * sc, s.hy * sc, s.hz * sc, s.col, s.topCol, 0x4ba0c2);
    }
    this.shardBatch.commit();
  }

  dispose() {
    this.crackBatch.dispose();
    this.shardBatch.dispose();
    this.crackCells.length = 0;
    this.shards.length = 0;
    this.group.parent?.remove(this.group);
  }
}

/**
 * Single-draw-call Hollywood Chase Storm & Debris Field (高速追逐风雪、水雾、断木碎屑与残旗掠镜 — 1 DC, WebGL1 safe!).
 * Streams kinetic wind-whipped snow streaks, water spray droplets & tumbling wooden splinters past the peripheral
 * camera frame (strictly clearing the central hero sightline!) so low-angle chase shots radiate visceral storm speed!
 */
export class ChaseStormDebris {
  readonly batch: DriftingBrickBatch;
  private readonly items: Array<{
    phase: number;
    side: number;
    lat: number;
    y0: number;
    speedMul: number;
    kind: 0 | 1 | 2; // 0 = bright ice/snow speed streak, 1 = dark timber splinter, 2 = crimson banner shred
    spin: number;
  }> = [];

  constructor(maxItems = 84, name = 'chaseStormDebris') {
    const cap = QUALITY.tier === 'low' ? Math.min(36, maxItems) : QUALITY.tier === 'mid' ? Math.min(58, maxItems) : maxItems;
    this.batch = new DriftingBrickBatch(cap, name);
    this.batch.mesh.visible = false;
    this.batch.mesh.renderOrder = 9;
    for (let i = 0; i < cap; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 78.233 + 2.7) * 43758.5453;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 39.425 + 4.1) * 43758.5453;
      const r3 = h3 - Math.floor(h3);
      const kind: 0 | 1 | 2 = i % 9 === 0 ? 2 : (i % 4 === 0 ? 1 : 0);
      this.items.push({
        phase: r1,
        side: (i & 1) ? 1 : -1,
        // Keep strictly in outer left/right peripheral corridors (1.25..4.8m off centerline) so center hero is NEVER obscured!
        lat: 1.25 + r2 * 3.65,
        y0: 0.35 + r3 * 3.45,
        speedMul: 0.78 + r1 * 0.55,
        kind,
        spin: (r2 - 0.5) * 9.0,
      });
    }
  }

  update(
    t: number,
    heroX: number,
    heroY: number,
    heroZ: number,
    yaw: number,
    intensity: number,
  ) {
    if (intensity <= 0.02) {
      this.batch.mesh.visible = false;
      return;
    }
    this.batch.mesh.visible = true;
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rightX = -Math.cos(yaw), rightZ = Math.sin(yaw);
    const camP = worldCamera ? worldCamera.position : null;
    const activeCount = Math.max(8, Math.round(this.items.length * Math.min(1, intensity)));

    this.batch.reset();
    for (let i = 0; i < activeCount; i++) {
      const it = this.items[i];
      // Continuously stream from +14m ahead past hero & camera to -6m behind at blistering storm speed!
      const cyc = ((it.phase + t * (1.25 * it.speedMul)) % 1.0 + 1.0) % 1.0;
      const along = 14.0 - cyc * 20.0;
      const latWave = it.side * (it.lat + Math.sin(t * 2.8 + i) * 0.35);
      const wx = heroX + fwdX * along + rightX * latWave;
      const wz = heroZ + fwdZ * along + rightZ * latWave;
      const wy = Math.max(0.18, heroY + it.y0 - cyc * 0.55 + Math.cos(t * 3.4 + i) * 0.25);

      if (camP && Math.hypot(wx - camP.x, wy - camP.y, wz - camP.z) < 2.20) continue;

      if (it.kind === 0) {
        // Fine crisp wind-whipped snow / freezing spray speed-streak (never thick white rods!)
        this.batch.pushTilted(wx, wy, wz, 0.013, 0.013, 0.28 + intensity * 0.14, yaw, 0.08, -0.06, 0x8cc2da, 0xd8f2fc, 0x4e86a2);
      } else if (it.kind === 1) {
        // Tumbling shattered watchtower timber splinter / dark tile shard!
        this.batch.pushTilted(wx, wy, wz, 0.12, 0.038, 0.24, yaw + t * it.spin, t * it.spin * 0.8, t * 3.2, 0x3b2a20, 0x6e5442, 0x1a120e);
      } else {
        // Whipping torn crimson war-banner shred!
        this.batch.pushTilted(wx, wy, wz, 0.14, 0.022, 0.22, yaw + Math.sin(t * 7 + i) * 0.6, Math.cos(t * 6 + i) * 0.7, 0.2, 0x98201c, 0xc6302a, 0x4a0e0c);
      }
    }
    this.batch.commit();
  }

  dispose() {
    this.batch.dispose();
  }
}
