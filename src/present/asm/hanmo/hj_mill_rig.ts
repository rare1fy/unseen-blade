// 水车麦渠（hj_mill）动态场景件：大水车、水碓坊内两根碓杆、水碓渠可升降合并水面、闸板、
// 随浪头拉长的单网格干渠洪水面（避开涵桥）、白色积木浪头墙、预警期渠底由北向南变暗层。
// 铁律：纯体素积木件 + 复用 look/water.ts 水面，不改 look/water.ts，不做雾气/水雾面片。
import * as THREE from 'three';
import { CELL } from '../../bestiary/kit';
import { VoxWorld } from '../../look/voxkit';
import { attachWater, createMergedWaterMesh } from '../../look/water';
import { createNaturalWaterBody, type NaturalWaterBodyHandle } from '../../look/waterNaturalBody';
import { CRAFTU } from '../../look/craft';
import { canvasTex } from '../../engine/world';
import { usesNewRiverBank } from '../riverBankLogic';
import type { ShapePlan } from '../roomShape';
import type { Rect } from '../types';
import type { FloodVisualRig } from '../../act/floodCanalHost';
import type { FloodVisualState } from '../../act/floodCanal';
import { HC } from './hj_field_kit';

const MAP_CELL = 1.96;

function buildVoxGroup(vw: VoxWorld): THREE.Group {
  const g = new THREE.Group();
  for (const m of vw.build({ rim: 0.28, edge: 0.16, ground: false })) g.add(m);
  return g;
}

/** Build the 64-voxel (4.48 m) diameter landmark wooden waterwheel:
 *  4 thick cross spokes + stepped octagonal rim (steps >= 4 voxels) + 8 paddles + axle hub. Faces +Z (south), rotates around Z. */
function buildWaterwheel(): THREE.Group {
  const vw = new VoxWorld(CELL);
  const R = 30; // outer rim radius = 30 voxels; paddles extend to ±32 => diameter = 64 voxels (4.48 m)
  const T = 3;  // wheel thickness in Z (-3..+3 => 7 voxels = 0.49 m)

  // 1) Central iron-bound wooden hub & axle stub
  vw.box(-5, -5, -T - 2, 5, 5, T + 2, HC.post);
  vw.box(-4, -4, -T - 3, 4, 4, T + 3, HC.iron);
  vw.box(-2, -2, -T - 4, 2, 2, T + 4, HC.ironL);

  // 2) Four thick cross spokes (十字四根粗辐: 4 voxels wide, double-ringed timber)
  vw.box(-R + 2, -2, -2, R - 2, 1, 2, HC.wood);
  vw.box(-R + 2, -1, -3, R - 2, 0, 3, HC.woodD);
  vw.box(-2, -R + 2, -2, 1, R - 2, 2, HC.wood);
  vw.box(-1, -R + 2, -3, 0, R - 2, 3, HC.woodD);

  // 3) Stepped octagonal rim (一圈方框轮辋，四角各切两级 ≥ 4 格退台，读成八角，零单格斜梯)
  const rimThick = 4;
  // Horizontal top & bottom straight arcs (length 32 voxels, x = -16..15)
  vw.box(-16, R - rimThick, -T, 15, R, T, HC.woodD);
  vw.box(-16, R - 1, -T, 15, R, T, HC.woodL);
  vw.box(-16, -R, -T, 15, -R + rimThick, T, HC.woodD);
  vw.box(-16, -R, -T, 15, -R + 1, T, HC.wood);
  // Vertical left & right straight arcs (length 32 voxels, y = -16..15)
  vw.box(-R, -16, -T, -R + rimThick, 15, T, HC.woodD);
  vw.box(R - rimThick, -16, -T, R, 15, T, HC.woodD);
  vw.box(-R, -16, -T, -R + 1, 15, T, HC.woodL);
  vw.box(R - 1, -16, -T, R, 15, T, HC.woodL);

  // Four corners: two wide stepped blocks (>= 6 voxels each!) bridging straight arcs into an octagon
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      // Corner step A (closer to top/bottom: |x|=14..23, |y|=21..27)
      const ax0 = sx > 0 ? 14 : -23, ax1 = sx > 0 ? 23 : -14;
      const ay0 = sy > 0 ? 21 : -27, ay1 = sy > 0 ? 27 : -21;
      vw.box(ax0, ay0, -T, ax1, ay1, T, HC.wood);
      // Corner step B (closer to left/right: |x|=21..27, |y|=14..23)
      const bx0 = sx > 0 ? 21 : -27, bx1 = sx > 0 ? 27 : -21;
      const by0 = sy > 0 ? 14 : -23, by1 = sy > 0 ? 23 : -14;
      vw.box(bx0, by0, -T, bx1, by1, T, HC.woodD);
      // Corner iron tie-band at the elbow
      const ix0 = sx > 0 ? 19 : -23, ix1 = sx > 0 ? 23 : -19;
      const iy0 = sy > 0 ? 19 : -23, iy1 = sy > 0 ? 23 : -19;
      vw.box(ix0, iy0, -T - 1, ix1, iy1, T + 1, HC.iron);
    }
  }

  // 4) Eight wide paddles (八块桨板): 4 cardinal + 4 corner positions, protruding out to ±32 voxels
  const padZ = T + 2;
  // N / S paddles
  vw.box(-5, R - 2, -padZ, 4, R + 2, padZ, HC.plank);
  vw.box(-5, R + 1, -padZ, 4, R + 2, padZ, HC.woodL);
  vw.box(-5, -R - 2, -padZ, 4, -R + 2, padZ, HC.plank);
  vw.box(-5, -R - 2, -padZ, 4, -R - 1, padZ, HC.woodL);
  // E / W paddles
  vw.box(R - 2, -5, -padZ, R + 2, 4, padZ, HC.plank);
  vw.box(R + 1, -5, -padZ, R + 2, 4, padZ, HC.woodL);
  vw.box(-R - 2, -5, -padZ, -R + 2, 4, padZ, HC.plank);
  vw.box(-R - 2, -5, -padZ, -R - 1, 4, padZ, HC.woodL);
  // 4 Diagonal paddles (axis-aligned wide paddle troughs at the 45° corners)
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const px0 = sx > 0 ? 22 : -29, px1 = sx > 0 ? 29 : -22;
      const py0 = sy > 0 ? 22 : -29, py1 = sy > 0 ? 29 : -22;
      vw.box(px0, py0, -padZ, px1, py1, padZ, HC.plank);
      const lx0 = sx > 0 ? 26 : -29, lx1 = sx > 0 ? 29 : -26;
      const ly0 = sy > 0 ? 26 : -29, ly1 = sy > 0 ? 29 : -26;
      vw.box(lx0, ly0, -padZ, lx1, ly1, padZ, HC.woodL);
    }
  }

  return buildVoxGroup(vw);
}

/** Build one rocking trip-hammer beam (碓杆) pivoting around local origin (X axis pitch). */
function buildTripHammer(): THREE.Group {
  const vw = new VoxWorld(CELL);
  // Long lever beam running along Z (-14..+12) + heavy stone pestle head at south/north end
  vw.box(-2, -2, -14, 1, 1, 12, HC.wood);
  vw.box(-2, 1, -14, 1, 1, 12, HC.woodL);
  // Iron collar at pivot
  vw.box(-3, -2, -2, 2, 2, 1, HC.iron);
  // Heavy vertical pestle head at +Z end (strikes into stone mortar below)
  vw.box(-2, -11, 9, 1, 1, 12, HC.woodD);
  vw.box(-3, -13, 8, 2, -9, 13, HC.stone);
  return buildVoxGroup(vw);
}

/** Build the heavy wooden sluice gate board (闸板) spanning the 2-cell (56-voxel) canal width. */
function buildSluiceGateBoard(widthM: number): THREE.Group {
  const vw = new VoxWorld(CELL);
  const hw = Math.round(widthM / CELL / 2); // 28 voxels
  // Thick timber board (y = 0..21 => 1.54 m tall, z = -2..1 => 4 voxels thick)
  vw.box(-hw + 1, 0, -2, hw - 2, 21, 1, HC.wood);
  // Vertical plank grooves
  for (let x = -hw + 6; x < hw - 4; x += 6) {
    vw.box(x, 0, -2, x, 21, 1, HC.woodD);
  }
  // Top sunlit timber cap + two horizontal iron reinforcement bands + iron lifting eye
  vw.box(-hw + 1, 21, -2, hw - 2, 22, 1, HC.woodL);
  for (const y of [5, 14]) {
    vw.box(-hw + 1, y, -3, hw - 2, y + 1, 2, HC.iron);
  }
  vw.box(-3, 23, -1, 2, 26, 0, HC.ironL);
  return buildVoxGroup(vw);
}

/** Build the chunky stepped voxel white wave-front wall (比埂高出 7 格 = y 0..11 => 0.77 m total height!).
 *  Uses a chevron surge silhouette (center leads sides by 6 voxels), teal-to-foam color ramp matching DynamicCanalWater,
 *  and castShadow = false so it reads as a connected rushing sheet of water rather than a rigid brick bar. */
function buildWaveWall(widthM: number): THREE.Group {
  const vw = new VoxWorld(CELL);
  const hw = Math.round(widthM / CELL / 2) - 1; // 27 voxels
  // 1) Broad trailing teal-aqua surge apron seamlessly overlapping the water surface behind (z = -16..-4, y = 2..4)
  vw.box(-hw, 2, -16, hw, 3, -5, 0x387484);
  vw.box(-hw + 3, 3, -14, hw - 3, 4, -5, 0x62a4b6);
  vw.box(-10, 4, -12, 10, 4, -5, 0x9ed2e0);
  // 2) Lower deep-aqua wave body — chevron stepped forward in the middle (center z = +6, shoulders z = +2, flanks z = -1)
  vw.box(-hw, 0, -6, hw, 5, -1, 0x3b7c8e);
  vw.box(-hw + 5, 0, -5, hw - 5, 6, 3, 0x5698aa);
  vw.box(-13, 0, -3, 13, 7, 6, 0x76b6c6);
  // 3) Mid curling seafoam roller (4-voxel stepped orthogonal tiers, rising highest at the surging center)
  vw.box(-hw + 1, 5, -4, hw - 1, 7, 0, 0xb8dfe9);
  vw.box(-hw + 6, 6, -3, hw - 6, 8, 4, 0xd8eff5);
  vw.box(-12, 7, -1, 12, 9, 7, 0xecf8fb);
  // 4) High broken white crest swells along the chevron lip (y = 9..11 => 7 voxels above 4-voxel levee!)
  vw.box(-9, 9, 2, 9, 11, 7, 0xf8fdfe);
  vw.box(-hw + 7, 8, 0, -11, 10, 4, 0xf0f9fc);
  vw.box(11, 8, 0, hw - 7, 10, 4, 0xf0f9fc);
  // 5) Trailing white foam ribbons pulled back along the surge
  vw.box(-16, 4, -13, -10, 5, -6, 0xdcf0f6);
  vw.box(10, 4, -13, 16, 5, -6, 0xdcf0f6);
  const g = buildVoxGroup(vw);
  g.traverse(obj => {
    if (obj instanceof THREE.Mesh) obj.castShadow = false;
  });
  return g;
}

/** Single-draw-call dynamic floodwater surface mesh covering all dry canal segments (clipped cleanly around culverts 'H')
 *  using look/water.ts's stylized water shader! */
class DynamicCanalWater {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private uv: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private uvAttr: THREE.BufferAttribute;
  private readonly yLevel = 3 * CELL; // +0.21 m (3 voxels above ground, 1 voxel below 4-voxel levee top!)

  constructor(private readonly canals: Rect[]) {
    const n = canals.length;
    this.pos = new Float32Array(n * 4 * 3);
    const nrm = new Float32Array(n * 4 * 3);
    this.uv = new Float32Array(n * 4 * 2);
    const idx: number[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const c = canals[i];
      minX = Math.min(minX, c.x0); maxX = Math.max(maxX, c.x1);
      minZ = Math.min(minZ, c.z0); maxZ = Math.max(maxZ, c.z1);
      const vb = i * 4;
      for (let k = 0; k < 4; k++) {
        nrm[(vb + k) * 3] = 0;
        nrm[(vb + k) * 3 + 1] = 0;
        nrm[(vb + k) * 3 + 2] = 1;
      }
      idx.push(vb, vb + 2, vb + 1, vb + 1, vb + 2, vb + 3);
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uv, 2);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    this.geo.setAttribute('uv', this.uvAttr);
    this.geo.setIndex(idx);

    const col = new THREE.Color(0x2e6472);
    // Keep roughness matte (0.96, metalness 0) so Three.js PBR GGX sun specular does not blow out
    // outgoingLight into a soft milky glare blob in look/water.ts's warmLight pass at diagonal angles;
    // look/water.ts still renders its own Fresnel, caustics, shadows, and crisp micro-sparkles.
    const mat = attachWater(new THREE.MeshStandardMaterial({
      color: col,
      emissive: col.clone().multiplyScalar(0.18),
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.92,
      depthWrite: true,
    }), {
      kind: 'flood',
      width: Math.max(2, maxX - minX),
      depth: Math.max(2, maxZ - minZ),
      flow: [0.0, 2.4],
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = this.yLevel;
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'millFloodCanalWater';
  }

  update(hasWater: boolean, zStart: number, zEnd: number) {
    if (!hasWater || zEnd <= zStart + 0.04) {
      this.mesh.visible = false;
      return;
    }
    let any = false;
    const padX = 0.03;
    for (let i = 0; i < this.canals.length; i++) {
      const c = this.canals[i];
      const a = Math.max(c.z0, zStart);
      const b = Math.min(c.z1, zEnd);
      const vb = i * 4;
      if (b <= a + 0.02) {
        // Collapse degenerate quad off-segment
        for (let k = 0; k < 4; k++) {
          this.pos[(vb + k) * 3] = c.x0;
          this.pos[(vb + k) * 3 + 1] = -c.z0;
          this.pos[(vb + k) * 3 + 2] = 0;
        }
        continue;
      }
      any = true;
      const x0 = c.x0 + padX, x1 = c.x1 - padX;
      // Local XY (x, -z, 0) rotated -PI/2 around X -> world (x, yLevel, z)
      // v0: (x0, -a), v1: (x1, -a), v2: (x0, -b), v3: (x1, -b)
      const p = this.pos, u = this.uv;
      p[(vb + 0) * 3] = x0; p[(vb + 0) * 3 + 1] = -a; p[(vb + 0) * 3 + 2] = 0;
      p[(vb + 1) * 3] = x1; p[(vb + 1) * 3 + 1] = -a; p[(vb + 1) * 3 + 2] = 0;
      p[(vb + 2) * 3] = x0; p[(vb + 2) * 3 + 1] = -b; p[(vb + 2) * 3 + 2] = 0;
      p[(vb + 3) * 3] = x1; p[(vb + 3) * 3 + 1] = -b; p[(vb + 3) * 3 + 2] = 0;

      const va = (a - c.z0) / Math.max(0.1, c.z1 - c.z0);
      const vbv = (b - c.z0) / Math.max(0.1, c.z1 - c.z0);
      u[(vb + 0) * 2] = 0; u[(vb + 0) * 2 + 1] = 1 - va;
      u[(vb + 1) * 2] = 1; u[(vb + 1) * 2 + 1] = 1 - va;
      u[(vb + 2) * 2] = 0; u[(vb + 2) * 2 + 1] = 1 - vbv;
      u[(vb + 3) * 2] = 1; u[(vb + 3) * 2 + 1] = 1 - vbv;
    }
    this.mesh.visible = any;
    if (any) {
      this.posAttr.needsUpdate = true;
      this.uvAttr.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Single-draw-call subtle darkening strip sweeping north-to-south along the canal bed during the 1.2 s warning phase. */
class WarnDarkenStrip {
  readonly mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private posAttr: THREE.BufferAttribute;

  constructor(private readonly canals: Rect[]) {
    const n = canals.length;
    this.pos = new Float32Array(n * 4 * 3);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const vb = i * 4;
      idx.push(vb, vb + 2, vb + 1, vb + 1, vb + 2, vb + 3);
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x261d14,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.015;
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(warnProgress: number, zStart: number, zEnd: number) {
    if (warnProgress <= 0.01) {
      this.mesh.visible = false;
      return;
    }
    const reachZ = zStart + (zEnd - zStart) * Math.min(1, warnProgress);
    let any = false;
    for (let i = 0; i < this.canals.length; i++) {
      const c = this.canals[i];
      const a = c.z0, b = Math.min(c.z1, reachZ);
      const vb = i * 4;
      if (b <= a + 0.02) {
        for (let k = 0; k < 4; k++) {
          this.pos[(vb + k) * 3] = c.x0;
          this.pos[(vb + k) * 3 + 1] = -c.z0;
          this.pos[(vb + k) * 3 + 2] = 0;
        }
        continue;
      }
      any = true;
      const p = this.pos;
      p[(vb + 0) * 3] = c.x0; p[(vb + 0) * 3 + 1] = -a; p[(vb + 0) * 3 + 2] = 0;
      p[(vb + 1) * 3] = c.x1; p[(vb + 1) * 3 + 1] = -a; p[(vb + 1) * 3 + 2] = 0;
      p[(vb + 2) * 3] = c.x0; p[(vb + 2) * 3 + 1] = -b; p[(vb + 2) * 3 + 2] = 0;
      p[(vb + 3) * 3] = c.x1; p[(vb + 3) * 3 + 1] = -b; p[(vb + 3) * 3 + 2] = 0;
    }
    this.mesh.visible = any;
    if (any) this.posAttr.needsUpdate = true;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Build a smooth translucent liquid foaming bore crest ribbon riding the advancing flood wave front (ZERO voxel blocks!). */
function createSmoothFloodBoreCrest(widthM: number): {
  mesh: THREE.Mesh;
  update(t: number, x: number, y: number, z: number, visible: boolean): void;
  dispose(): void;
} {
  const segX = 28;
  const segT = 10;
  const halfW = widthM * 0.5 - 0.04;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const cAqua = new THREE.Color(0x285662);
  const cMid = new THREE.Color(0x98c4cf);
  const cFoam = new THREE.Color(0xeef6f8);
  const tmp = new THREE.Color();

  for (let j = 0; j <= segT; j++) {
    const v = j / segT; // 0 = trailing back apron (-Z), 0.65 = curling crest apex, 1.0 = plunging foamy nose (+Z)
    // Smooth curling bore cross-section (Z forward, Y height above flood surface)
    const archH = Math.sin(Math.pow(v, 0.82) * Math.PI) * 0.44;
    const localZ = -1.25 + v * 1.62;
    const foamK = Math.pow(Math.max(0, Math.min(1, (v - 0.14) / 0.74)), 1.25);
    for (let i = 0; i <= segX; i++) {
      const u = i / segX;
      const sx = (u - 0.5) * 2; // -1..+1 across canal width
      const x = sx * halfW;
      // Smooth chevron forward curve (center surges 0.34 m ahead of bank flanks)
      const centerCurve = Math.cos(sx * Math.PI * 0.5);
      const chevronZ = centerCurve * 0.34;
      const sideH = 0.55 + 0.45 * centerCurve;
      const ripple = (Math.sin(sx * 9.5 + v * 4.2) * 0.032 + Math.cos(sx * 16.0 - v * 6.0) * 0.020) * Math.sin(v * Math.PI);
      const y = archH * sideH + ripple - (v > 0.85 ? (v - 0.85) * 0.55 : 0);
      pos.push(x, y, localZ + chevronZ);
      uv.push(u, v);
      if (foamK < 0.45) tmp.copy(cAqua).lerp(cMid, foamK / 0.45);
      else tmp.copy(cMid).lerp(cFoam, (foamK - 0.45) / 0.55);
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  const stride = segX + 1;
  for (let j = 0; j < segT; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // Crisp frothy whitewater seafoam texture (eroded bubbly foam lace, zero blurry airbrushed fog!)
  const tex = canvasTex(128, 64, g => {
    const img = g.createImageData(128, 64);
    const d = img.data;
    const hash = (x: number, y: number) => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const vn = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      return (hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * ux) * (1 - uy)
        + (hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * ux) * uy;
    };
    for (let y = 0; y < 64; y++) {
      const v = y / 63; // 0 = back apron, 1 = front plunging lip
      for (let x = 0; x < 128; x++) {
        const u = x / 127;
        const n1 = vn(u * 14.0 + 1.3, v * 7.0 + 2.1);
        const n2 = vn(u * 30.0 + 5.7, v * 15.0 + 0.9);
        const n = n1 * 0.56 + n2 * 0.44;
        const crestCore = Math.exp(-Math.pow((v - 0.72) / 0.22, 2));
        const backMask = Math.max(0, Math.min(1, (v - 0.14) / 0.28));
        const frontMask = Math.max(0, Math.min(1, (1.0 - v) / 0.10));
        // Sharp lacy foam threshold (breaks edges into organic frothy wisps instead of blurry mist!)
        const raw = (crestCore * 0.85 + 0.24) * backMask * frontMask * (0.35 + 1.05 * n);
        const alpha = Math.max(0, Math.min(1, (raw - 0.30) / 0.34));
        const k = (y * 128 + x) * 4;
        const shade = Math.round(218 + 32 * Math.min(1, crestCore + n2 * 0.3));
        d[k] = shade - 8; d[k + 1] = shade; d[k + 2] = Math.min(255, shade + 4);
        d[k + 3] = Math.round(alpha * 238);
      }
    }
    g.putImageData(img, 0, 0);
  }, { nearest: false });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'millSmoothFloodBore';

  return {
    mesh,
    update(t, x, y, z, visible) {
      mesh.visible = visible;
      if (!visible) return;
      mesh.position.set(x, y, z);
      // Subtle organic liquid surge pulse & foam texture scroll
      mesh.scale.set(1, 0.92 + 0.12 * Math.sin(t * 14.0), 1);
      tex.offset.x = (t * 0.35) % 1;
    },
    dispose() {
      mesh.parent?.remove(mesh);
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/** Mount the live animated rig for hj_mill (waterwheel, trip-hammers, headrace water, sluice gate plank, flood canal water & wave wall). */
export function createMillVisualRig(parent: THREE.Object3D, sp: ShapePlan): FloodVisualRig | null {
  const fx = sp.fixed;
  if (!fx || fx.id !== 'hj_mill' || !fx.canals?.length) return null;

  const root = new THREE.Group();
  root.name = 'hjMillVisualRig';
  parent.add(root);

  const natural = usesNewRiverBank(sp);
  const bx0 = sp.box.x0, bz0 = sp.box.z0;
  const canals = fx.canals;
  const culverts = fx.culverts ?? [];
  const zStart = Math.min(...canals.map(c => c.z0));
  const zEnd = Math.max(...canals.map(c => c.z1));
  const canalMidX = (canals[0].x0 + canals[0].x1) * 0.5;
  const canalW = canals[0].x1 - canals[0].x0;
  const wheelX = bx0 + 5.0 * MAP_CELL;
  const wheelY = 26 * CELL; // 1.82 m -> bottom paddles at -0.42 m in headrace water, top at 4.06 m!
  const wheelZ = bz0 + 2.42 * MAP_CELL;

  // 1) Headrace canal water (水碓渠, rows 2..3, L-shaped bend extending 14.5 m past west wall to col 11 east edge)
  const headWaterYFull = natural ? -5 * CELL : -3 * CELL; // -0.35 m deep stone canal (legacy -0.21 m)
  const headWaterYLow = natural ? -7.4 * CELL : -7 * CELL; // -0.518 m post-release drop
  const headWaterRect: Rect = {
    x0: bx0 - 14.5 - 12 * CELL,
    x1: bx0 + 12 * MAP_CELL - 2 * CELL,
    z0: bz0 + 2 * MAP_CELL + 2 * CELL,
    z1: bz0 + 4 * MAP_CELL - 2 * CELL,
  };
  const headBendRect: Rect = {
    x0: bx0 - 14.5 - 12 * CELL,
    x1: bx0 - 14.5 + 34 * CELL,
    z0: bz0 + 2 * MAP_CELL - 100 * CELL,
    z1: bz0 + 2 * MAP_CELL + 2 * CELL,
  };
  let headWaterLegacy: THREE.Object3D | null = null;
  let headWaterNat: NaturalWaterBodyHandle | null = null;
  if (natural) {
    headWaterNat = createNaturalWaterBody({
      kind: 'canal',
      segments: [
        {
          x0: headBendRect.x0, x1: headBendRect.x1, z0: headBendRect.z0, z1: headBendRect.z1,
          flowDir: [0, 1], openN: true, openS: true, outer: true,
        },
        {
          x0: headWaterRect.x0, x1: headWaterRect.x1, z0: headWaterRect.z0, z1: headWaterRect.z1,
          flowDir: [1, 0], openN: true,
        },
      ],
      bounds: {
        x0: Math.min(headBendRect.x0, headWaterRect.x0),
        x1: Math.max(headBendRect.x1, headWaterRect.x1),
        z0: Math.min(headBendRect.z0, headWaterRect.z0),
        z1: Math.max(headBendRect.z1, headWaterRect.z1),
      },
      waterY: headWaterYFull,
      flowSpeed: 2.35,
      preset: 'swift',
      obstacles: [
        { x: wheelX, z: wheelZ, radius: 0.42, kind: 'pile' },
        { x: wheelX, z: wheelZ + 0.56, radius: 0.34, kind: 'pile' },
      ],
      name: 'millHeadraceNaturalWater',
    });
    root.add(headWaterNat.mesh);
  } else {
    headWaterLegacy = createMergedWaterMesh([headWaterRect, headBendRect], headWaterYFull, 0x265260, {
      kind: 'water',
      emissive: 0x0a1c24,
      flow: [0.45, 0.0],
      opacity: 0.92,
    });
    if (headWaterLegacy) {
      headWaterLegacy.name = 'millHeadraceWater';
      root.add(headWaterLegacy);
    }
  }

  // 2) Landmark Big Waterwheel (大水车, cols 4-5, diameter 64 voxels = 4.48 m, faces south +Z, axle goes into north millhouse)
  const wheelGroup = buildWaterwheel();
  wheelGroup.position.set(wheelX, wheelY, wheelZ);
  root.add(wheelGroup);

  // 3) Two rocking trip-hammers inside the open south bays of the millhouse (水碓坊两根碓杆)
  const hammers: THREE.Group[] = [];
  for (const col of [6.5, 8.6]) {
    const h = buildTripHammer();
    h.position.set(bx0 + col * MAP_CELL, 14 * CELL, bz0 + 1.15 * MAP_CELL);
    root.add(h);
    hammers.push(h);
  }

  // 4) Heavy wooden sluice gate plank (闸板) at canal mouth (cols 10-11, row 3/4 border)
  const gateBoard = buildSluiceGateBoard(canalW);
  const gateBaseY = -4 * CELL; // bottom sits deep into sluice sill when closed so zero gap shows
  const gateLiftM = 18 * CELL; // lifts 18 voxels (1.26 m) cleanly up to the gantry lintel when open!
  gateBoard.position.set(canalMidX, gateBaseY, zStart - 0.06);
  root.add(gateBoard);

  // 5) Dynamic floodwater surface (clipped around culvert bridge 'H') + smooth foaming bore crest
  let canalWaterLegacy: DynamicCanalWater | null = null;
  let waveWallLegacy: THREE.Group | null = null;
  let floodWaterNat: NaturalWaterBodyHandle | null = null;
  let smoothBore: ReturnType<typeof createSmoothFloodBoreCrest> | null = null;
  const floodSurfaceY = 3 * CELL; // +0.21 m (inside 4-voxel 0.28 m levees)

  if (natural) {
    const floodSegs = canals.map((c, idx) => ({
      x0: c.x0 + 0.02,
      x1: c.x1 - 0.02,
      z0: c.z0,
      z1: c.z1,
      flowDir: [0, 1] as [number, number],
      openN: idx === 0,
      openS: idx === canals.length - 1,
    }));
    floodWaterNat = createNaturalWaterBody({
      kind: 'canal',
      segments: floodSegs,
      bounds: { x0: canals[0].x0, x1: canals[0].x1, z0: zStart, z1: zEnd },
      waterY: floodSurfaceY,
      flowSpeed: 3.35,
      preset: 'swift',
      obstacles: [],
      floodMode: true,
      innerStep: 0.18,
      name: 'millFloodNaturalWater',
    });
    floodWaterNat.setFloodState({ visible: false, zStart, zEnd: zStart, waveFrontZ: zStart, waveFrontStr: 0 });
    root.add(floodWaterNat.mesh);

    smoothBore = createSmoothFloodBoreCrest(canalW);
    root.add(smoothBore.mesh);
  } else {
    canalWaterLegacy = new DynamicCanalWater(canals);
    root.add(canalWaterLegacy.mesh);
    waveWallLegacy = buildWaveWall(canalW);
    waveWallLegacy.visible = false;
    root.add(waveWallLegacy);
  }

  // 7) Subtle canal-bed darkening strip during 0..1.2 s warning
  const warnStrip = new WarnDarkenStrip(canals);
  root.add(warnStrip.mesh);

  let wheelAngle = 0;
  let paddleRippleCd = 0;
  const baseRadPerSec = 1.25; // steady visible rotation (~5s per full turn at 100%, ~16s at 30% cooldown)

  return {
    update(vis: FloodVisualState, dt: number) {
      // Spin landmark waterwheel & rock trip-hammers in sync!
      wheelAngle += baseRadPerSec * vis.wheelSpeedMul * Math.max(0, dt);
      wheelGroup.rotation.z = -wheelAngle;
      hammers.forEach((h, i) => {
        h.rotation.x = Math.sin(wheelAngle * 2 + i * Math.PI) * 0.34;
      });

      // Headrace water level drops on release and refills linearly over 14 s
      const curHeadY = headWaterYLow + (headWaterYFull - headWaterYLow) * vis.reservoir01;
      if (headWaterNat) {
        headWaterNat.setLevel(curHeadY);
        paddleRippleCd -= Math.max(0, dt);
        if (paddleRippleCd <= 0) {
          paddleRippleCd = 0.65 / Math.max(0.3, vis.wheelSpeedMul);
          headWaterNat.addRipple(wheelX + 0.16, wheelZ + 0.04, 0.24);
        }
      } else if (headWaterLegacy) {
        headWaterLegacy.position.y = curHeadY;
      }

      // Sluice gate plank lifts smoothly
      gateBoard.position.y = gateBaseY + vis.gateLift01 * gateLiftM;

      // Dynamic canal water surface & warn darkening
      warnStrip.update(vis.warnProgress, zStart, zEnd);
      const underCulvert = culverts.some(c => vis.waveFrontZ > c.z0 + 0.15 && vis.waveFrontZ < c.z1 - 0.15);
      const showBore = vis.waveFrontVisible && !underCulvert && vis.waveFrontZ > zStart + 0.1;

      if (floodWaterNat && smoothBore) {
        const hasW = vis.hasWater && vis.waterEndZ > vis.waterStartZ + 0.04;
        const recedeFrac = vis.phase === 'recede'
          ? Math.max(0, Math.min(1, (vis.waterStartZ - zStart) / Math.max(0.1, zEnd - zStart)))
          : 0;
        const frontStr = vis.waveFrontVisible ? 1.0 : 0.0;
        floodWaterNat.setFloodState({
          visible: hasW,
          zStart: vis.waterStartZ,
          zEnd: vis.waterEndZ,
          waveFrontZ: vis.waveFrontZ,
          waveFrontStr: frontStr,
          recedeFrac,
          surfaceY: floodSurfaceY,
        });
        smoothBore.update(
          CRAFTU.uCraftTime.value,
          canalMidX,
          floodSurfaceY + 0.02,
          Math.min(zEnd - 0.18, vis.waveFrontZ),
          showBore,
        );
      } else {
        canalWaterLegacy?.update(vis.hasWater, vis.waterStartZ, vis.waterEndZ);
        if (waveWallLegacy) {
          waveWallLegacy.visible = showBore;
          if (waveWallLegacy.visible) {
            waveWallLegacy.position.set(canalMidX, 0, Math.min(zEnd - 0.2, vis.waveFrontZ));
          }
        }
      }
    },
    dispose() {
      headWaterNat?.dispose();
      floodWaterNat?.dispose();
      smoothBore?.dispose();
      canalWaterLegacy?.dispose();
      warnStrip.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      root.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          geos.add(obj.geometry);
          if (Array.isArray(obj.material)) obj.material.forEach(m => mats.add(m));
          else if (obj.material) mats.add(obj.material);
        }
      });
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      root.parent?.remove(root);
    },
  };
}
