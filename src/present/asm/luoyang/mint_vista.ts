// 12-05 首领场样板（铸钱场 ly_mint）远景：垫高 9 米的铸钱高台之外，三层燃烧洛阳（纯体素大块面，零光滑火焰/半透明雾，仅 2 次绘制）。
//   近层（台下 6～20 m）：高台石砌崖壁 + 熔铜溢流瀑 + 塌毁宫墙与焦黑屋架
//   中层（22～52 m）：成片里坊与官署屋顶、跳跃的体素方块火海（VoxelCityFire，按步进格跳动）
//   远层（55～100 m）：汉代宫阙、双阙城门楼、城墙与邙山剪影，背后一线暗红火天
import * as THREE from 'three';
import { onUpdate } from '../../engine/world';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
  emissive?: boolean;
}

const tmpC = new THREE.Color();

/** Pack an array of axis-aligned voxel boxes into one lightweight BufferGeometry (strictly crisp face normals & vertex colors). */
function packBoxes(boxes: BoxRec[], shadeFaces: boolean): THREE.BufferGeometry {
  // 6 faces × 4 verts = 24 verts, 36 indices per box (skip bottom face -Y since camera never sees underneath)
  const faceCount = boxes.length * 5;
  const vCount = faceCount * 4;
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(faceCount * 6) : new Uint16Array(faceCount * 6);
  let vi = 0, ii = 0;

  const pushFace = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    nx: number, ny: number, nz: number, hex: number, mul: number,
  ) => {
    tmpC.setHex(hex);
    const r = Math.min(1, tmpC.r * mul), g = Math.min(1, tmpC.g * mul), b = Math.min(1, tmpC.b * mul);
    const base = vi;
    const pts = [p0, p1, p2, p3];
    for (let k = 0; k < 4; k++) {
      const o = vi * 3;
      pos[o] = pts[k][0]; pos[o + 1] = pts[k][1]; pos[o + 2] = pts[k][2];
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
      col[o] = r; col[o + 1] = g; col[o + 2] = b;
      vi++;
    }
    idx[ii++] = base; idx[ii++] = base + 1; idx[ii++] = base + 2;
    idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 3;
  };

  for (const b of boxes) {
    const { x0, y0, z0, x1, y1, z1 } = b;
    const topHex = b.topCol ?? b.col;
    const mTop = shadeFaces ? 1.08 : 1.0;
    const mS = shadeFaces ? 0.96 : 1.0;   // +Z facing camera (catches fire bounce from city / furnace)
    const mN = shadeFaces ? 0.68 : 1.0;   // -Z away
    const mE = shadeFaces ? 0.84 : 1.0;   // +X
    const mW = shadeFaces ? 0.78 : 1.0;   // -X
    // +Y top
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, topHex, mTop);
    // +Z south (facing camera)
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, mS);
    // -Z north
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, mN);
    // +X east
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, mE);
    // -X west
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.col, mW);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

interface FireCube {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  hopAmp: number; speed: number; phase: number;
  c0: number; c1: number;
  kind: 'base' | 'core' | 'tip' | 'cinder';
}

/** Animated pure-voxel block-fire batch (1 draw call, WebGL1-safe, discrete hopping cubes — zero smooth flames or fog). */
class VoxelCityFire {
  readonly mesh: THREE.Mesh;
  private readonly posAttr: THREE.Float32BufferAttribute;
  private readonly colAttr: THREE.Float32BufferAttribute;
  private readonly cubes: FireCube[];
  private t = 0;

  constructor(cubes: FireCube[]) {
    this.cubes = cubes;
    const faceCount = cubes.length * 5;
    const vCount = faceCount * 4;
    const pos = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const idx = vCount > 65535 ? new Uint32Array(faceCount * 6) : new Uint16Array(faceCount * 6);
    for (let q = 0; q < faceCount; q++) {
      const b = q * 4, o = q * 6;
      idx[o] = b; idx[o + 1] = b + 1; idx[o + 2] = b + 2;
      idx[o + 3] = b; idx[o + 4] = b + 2; idx[o + 5] = b + 3;
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.Float32BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }));
    this.mesh.name = 'mintCityFire';
    this.mesh.frustumCulled = false;
    this.write(0);
  }

  update(dt: number) {
    this.t += dt;
    this.write(this.t);
  }

  private write(time: number) {
    const P = this.posAttr.array as Float32Array;
    const C = this.colAttr.array as Float32Array;
    let vi = 0;
    const putFace = (
      x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
      x2: number, y2: number, z2: number, x3: number, y3: number, z3: number,
      r: number, g: number, b: number,
    ) => {
      const o = vi * 3;
      P[o] = x0; P[o + 1] = y0; P[o + 2] = z0;
      P[o + 3] = x1; P[o + 4] = y1; P[o + 5] = z1;
      P[o + 6] = x2; P[o + 7] = y2; P[o + 8] = z2;
      P[o + 9] = x3; P[o + 10] = y3; P[o + 11] = z3;
      for (let k = 0; k < 4; k++) {
        C[o + k * 3] = r; C[o + k * 3 + 1] = g; C[o + k * 3 + 2] = b;
      }
      vi += 4;
    };

    for (let i = 0; i < this.cubes.length; i++) {
      const q = this.cubes[i];
      // Quantized voxel beat (discrete 8–10 fps fire-block hop!)
      const beat = Math.floor((time * q.speed + q.phase) * 4.0) * 0.25;
      let yOff = 0, hMul = 1, wMul = 1, bright = 0;
      if (q.kind === 'cinder') {
        const u = ((time * q.speed * 0.42 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 10) / 10;
        yOff = stepU * q.hopAmp;
        wMul = stepU > 0.8 ? 0.55 : 1.0;
        hMul = wMul;
        bright = 1 - stepU * 0.4;
      } else {
        const w = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);
        const stepW = Math.floor(w * 3.99) / 3; // 4 crisp discrete voxel heights
        yOff = q.kind === 'base' ? 0 : stepW * q.hopAmp;
        hMul = q.kind === 'base' ? 0.85 + 0.35 * stepW : 0.78 + 0.48 * stepW;
        wMul = q.kind === 'tip' ? 0.82 + 0.28 * (1 - stepW) : 1.0;
        bright = stepW;
      }
      const hx = q.sx * 0.5 * wMul, hz = q.sz * 0.5 * wMul;
      const x0 = q.x - hx, x1 = q.x + hx, z0 = q.z - hz, z1 = q.z + hz;
      const y0 = q.y + yOff, y1 = y0 + q.sy * hMul;
      tmpC.setHex(bright > 0.55 ? q.c1 : q.c0);
      const r = tmpC.r, g = tmpC.g, b = tmpC.b;
      const dr = r * 0.86, dg = g * 0.84, db = b * 0.82;
      // Top (+Y) brightest, sides slightly stepped for clean 3D block volume
      putFace(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, Math.min(1, r * 1.08), Math.min(1, g * 1.08), Math.min(1, b * 1.08));
      putFace(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, r, g, b);
      putFace(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, dr, dg, db);
      putFace(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, dr, dg, db);
      putFace(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, dr, dg, db);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

/** Build the 9m elevated mint cliff retaining wall, molten overflow cascades, and 3-layer burning Luoyang vista north of PLAY.z0. */
export function buildMintVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.5;   // cliff lip just outside north balustrade (~ -19.12m)
  const valleyY = -9.6;          // burning city floor (~9.6m below the elevated casting dais!)

  // Carve the flat earth plane north of the dais cliff so the entire burning capital valley below is visible
  c.earthHole?.(-70, -70, 70, zEdge);

  const staticBoxes: BoxRec[] = [];
  const glowBoxes: BoxRec[] = [];
  const fireCubes: FireCube[] = [];
  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addG = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    glowBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol, emissive: true });
  };
  const addFire = (x: number, y: number, z: number, scale: number, sIdx: number) => {
    const r0 = hash(seed, sIdx, 31), r1 = hash(seed, sIdx, 47);
    const w = 0.9 * scale, h = 1.05 * scale;
    // Stepped 3-block voxel flame + 1 rising voxel cinder
    fireCubes.push(
      { x, y, z, sx: w * 1.15, sy: h * 0.62, sz: w * 1.15, hopAmp: 0.25 * scale, speed: 2.2 + r0 * 1.1, phase: r1, c0: 0xb8240e, c1: 0xdc3c14, kind: 'base' },
      { x: x + (r0 - 0.5) * 0.25 * scale, y: y + h * 0.45, z: z + (r1 - 0.5) * 0.25 * scale, sx: w * 0.78, sy: h * 0.85, sz: w * 0.78, hopAmp: 0.65 * scale, speed: 2.6 + r1 * 1.4, phase: r0 * 0.8, c0: 0xef5e16, c1: 0xff8a24, kind: 'core' },
      { x: x - (r0 - 0.5) * 0.2 * scale, y: y + h * 1.15, z: z, sx: w * 0.48, sy: h * 0.65, sz: w * 0.48, hopAmp: 0.95 * scale, speed: 3.1 + r0 * 1.3, phase: (r0 + r1) * 0.6, c0: 0xff9828, c1: 0xffd258, kind: 'tip' },
      { x: x + (r1 - 0.5) * 0.6 * scale, y: y + h * 1.65, z: z + (r0 - 0.5) * 0.5 * scale, sx: 0.26 * scale, sy: 0.26 * scale, sz: 0.26 * scale, hopAmp: 2.8 * scale, speed: 1.5 + r0 * 0.9, phase: r1 * 1.3, c0: 0xff8e26, c1: 0xffd462, kind: 'cinder' },
    );
  };

  // ================================================================== 0. Valley Floor + Elevated Dais Cliff Wall (y = 0 -> -9.6m)
  // Dark scorched Luoyang valley basin extending north under all three vista layers (no void gaps)
  addS(-95, valleyY - 1.2, -118, 95, valleyY, zEdge + 1.2, 0x1e1614, 0x261b18);
  // Glowing ember-lit street veins across the valley floor (reads as firelight bouncing across burnt streets)
  for (const [x0, z0, x1, z1, col] of [
    [-34, -56, 34, -36, 0x4a1c10],
    [-22, -35, 22, -22, 0x3b1810],
    [-60, -64, -26, -42, 0x3e1910],
    [26, -64, 60, -42, 0x3e1910],
  ] as const) {
    addS(x0, valleyY + 0.02, z0, x1, valleyY + 0.14, z1, col, col);
  }

  // Massive stepped ashlar cliff retaining wall supporting the elevated casting dais (z = zEdge - 2.2 .. zEdge + 0.4)
  addS(-44, valleyY, zEdge - 1.4, 44, -0.14, zEdge + 0.4, 0x342f2d, 0x48423e);
  addS(-44, valleyY, zEdge - 2.4, 44, -4.8, zEdge - 1.4, 0x2a2523, 0x3e3835);
  // Rhythmic vertical stone buttress piers along the north cliff face (pure vertical rhythm, gives immediate sense of 9m drop!)
  for (let bx = -36; bx <= 36; bx += 5.4) {
    addS(bx - 0.8, valleyY, zEdge - 2.8, bx + 0.8, -0.3, zEdge - 1.2, 0x423c38, 0x564e48);
    addS(bx - 1.1, valleyY, zEdge - 3.3, bx + 1.1, -5.2, zEdge - 2.6, 0x302b29, 0x443d39);
  }
  // Two blazing molten copper overflow spouts spilling down the cliff into glowing slag catch-pools below!
  for (const sx of [-9.4, 7.6]) {
    // Stone spout lip projecting out of cliff face
    addS(sx - 0.9, -1.1, zEdge - 2.2, sx + 0.9, -0.45, zEdge + 0.2, 0x3a3432, 0x524b46);
    // Vertical glowing voxel lava cascade + hotter inner core
    addG(sx - 0.48, valleyY + 0.1, zEdge - 2.35, sx + 0.48, -0.65, zEdge - 1.75, 0xe85a18, 0xff9a2e);
    addG(sx - 0.24, valleyY + 0.2, zEdge - 2.45, sx + 0.24, -0.75, zEdge - 1.95, 0xffb63e, 0xffd066);
    // Glowing slag catch pool at the base of the cliff
    addG(sx - 2.6, valleyY + 0.05, zEdge - 5.2, sx + 2.6, valleyY + 0.24, zEdge - 1.8, 0x9c2812, 0xd84c18);
    addG(sx - 1.4, valleyY + 0.24, zEdge - 4.2, sx + 1.4, valleyY + 0.36, zEdge - 2.2, 0xf27e22, 0xffaa36);
    addFire(sx, valleyY + 0.35, zEdge - 3.0, 0.95, Math.round(sx * 10) + 11);
  }

  // ================================================================== 1. LAYER 1: NEAR BURNT PALACE RUINS (6–20m north, z = -23..-38)
  // Collapsed Han palace walls, exposed charred roof trusses, snapped crimson columns & glowing ember courts
  const addRuinedHall = (cx: number, cz: number, hw: number, hd: number, h: number, sIdx: number, burning: boolean) => {
    const y0 = valleyY;
    // Stone plinth
    addS(cx - hw - 0.5, y0, cz - hd - 0.5, cx + hw + 0.5, y0 + 1.1, cz + hd + 0.5, 0x453e3a, 0x5a524c);
    const wy = y0 + 1.1;
    // Peeling vermilion walls (lower red band + rammed earth + charred black upper rim)
    addS(cx - hw, wy, cz - hd, cx + hw, wy + h * 0.52, cz - hd + 0.8, 0x6c261c, 0x4a1d16);
    addS(cx - hw, wy + h * 0.52, cz - hd, cx + hw * 0.35, wy + h, cz - hd + 0.8, 0x5c4a3a, 0x26201e);
    // Side walls (stepped collapse!)
    addS(cx - hw, wy, cz - hd, cx - hw + 0.8, wy + h * 0.82, cz + hd, 0x5e241b, 0x2c2420);
    addS(cx + hw - 0.8, wy, cz - hd, cx + hw, wy + h * 0.45, cz + hd * 0.5, 0x564638, 0x2c2420);
    // Charred timber roof skeleton (posts + ridge beam + rafters on intact half)
    const rx1 = cx + hw * 0.22;
    for (let px = cx - hw + 0.6; px <= rx1; px += Math.max(2.4, hw * 0.45)) {
      addS(px - 0.28, wy, cz + hd - 0.6, px + 0.28, wy + h * 0.92, cz + hd, 0x221c1a);
    }
    // Half-collapsed Han charcoal tile roof (stepped horizontal tiers)
    addS(cx - hw - 0.6, wy + h, cz - hd - 0.6, rx1 + 0.6, wy + h + 0.85, cz + hd + 0.6, 0x2d2e34, 0x3d3e46);
    addS(cx - hw + 0.5, wy + h + 0.85, cz - hd + 0.6, rx1 - 0.4, wy + h + 1.65, cz + hd - 0.6, 0x24252a, 0x35363e);
    // Exposed charred ridge & rafter beams sticking out of the collapsed end
    addS(rx1, wy + h + 0.3, cz - 0.35, cx + hw - 0.4, wy + h + 0.8, cz + 0.35, 0x221b18);
    addS(rx1, wy + h - 0.2, cz - hd * 0.55, cx + hw * 0.72, wy + h + 0.25, cz - hd * 0.55 + 0.45, 0x261f1c);
    addS(rx1, wy + h - 0.2, cz + hd * 0.45, cx + hw * 0.65, wy + h + 0.25, cz + hd * 0.45 + 0.45, 0x261f1c);
    // Glowing gutted interior ember bed + voxel block fires
    if (burning) {
      addG(cx - hw * 0.55, wy + 0.05, cz - hd * 0.45, cx + hw * 0.65, wy + 0.32, cz + hd * 0.45, 0x9e2810, 0xd84616);
      addFire(cx + hw * 0.25, wy + 0.3, cz, 1.15, sIdx);
      addFire(cx - hw * 0.3, wy + h + 1.4, cz - 0.2, 0.95, sIdx + 101);
    }
  };

  // Near ruined halls & broken courtyard walls below the cliff (carefully spaced so mid fire sea shines between them!)
  addRuinedHall(-17.5, -27.5, 6.2, 3.8, 4.6, 1, true);
  addRuinedHall(16.8, -28.0, 6.6, 4.0, 5.0, 2, true);
  addRuinedHall(-1.2, -32.8, 7.2, 3.6, 4.2, 3, true);
  addRuinedHall(-31.5, -31.0, 6.8, 4.2, 5.4, 4, true);
  addRuinedHall(32.5, -31.5, 6.8, 4.2, 5.2, 5, true);

  // Broken palace avenue walls & fallen red pillars in the near foreground pit (z = -23.5..-28)
  for (const [x0, x1, z, h] of [
    [-11.5, -4.5, -25.2, 2.8],
    [4.2, 11.2, -25.6, 3.1],
    [-25.5, -19.5, -23.8, 3.6],
    [20.0, 26.5, -24.0, 3.4],
  ] as const) {
    addS(x0, valleyY, z - 0.5, x1, valleyY + h * 0.55, z + 0.5, 0x6a281d, 0x441c15);
    addS(x0 + 0.8, valleyY + h * 0.55, z - 0.5, x1 - 1.2, valleyY + h, z + 0.5, 0x544537, 0x26201e);
  }
  // Scattered near voxel fires along the collapsed avenue
  for (const [fx, fz, sc, idx] of [
    [-8.2, -26.5, 1.05, 12], [0.5, -26.8, 1.25, 13], [8.8, -26.2, 1.1, 14],
    [-22.0, -25.5, 1.15, 15], [22.8, -26.0, 1.2, 16],
  ] as const) {
    addG(fx - 1.5, valleyY + 0.04, fz - 1.2, fx + 1.5, valleyY + 0.22, fz + 1.2, 0x8e2410, 0xc83c14);
    addFire(fx, valleyY + 0.22, fz, sc, idx);
  }

  // ================================================================== 2. LAYER 2: MID-GROUND BURNING LUOYANG WARDS (22–52m north, z = -39..-66)
  // Dense grid of burnt Han city blocks engulfed in crisp hopping voxel fires!
  const wardY = valleyY - 0.4;
  let fSeq = 30;
  for (let row = 0; row < 4; row++) {
    const cz = -41.5 - row * 6.8;
    const cols = row < 2 ? [-44, -32, -20, -9, 2, 13, 24, 35, 46] : [-52, -38, -24, -11, 2, 15, 28, 41, 54];
    for (let ci = 0; ci < cols.length; ci++) {
      const cx = cols[ci] + (hash(seed, row * 17 + ci, 7) - 0.5) * 2.4;
      const hw = 3.6 + hash(seed, row * 19 + ci, 11) * 2.1;
      const hd = 2.4 + hash(seed, row * 23 + ci, 13) * 1.1;
      const h = 3.6 + hash(seed, row * 29 + ci, 19) * 3.2 + (Math.abs(cx) < 18 ? 0.8 : 0);
      const isPalace = Math.abs(cx) < 22 && row >= 2;
      const wallC = isPalace ? 0x481e18 : (ci % 2 === 0 ? 0x362a24 : 0x2e2420);
      const roofC = 0x222024;
      const roofTop = 0x322d30;
      // Blocky Han ward house / hall body
      addS(cx - hw, wardY, cz - hd, cx + hw, wardY + h, cz + hd, wallC, 0x28201e);
      // Stepped double-tier hip roof
      addS(cx - hw - 0.5, wardY + h, cz - hd - 0.5, cx + hw + 0.5, wardY + h + 0.95, cz + hd + 0.5, roofC, roofTop);
      addS(cx - hw * 0.65, wardY + h + 0.95, cz - hd * 0.6, cx + hw * 0.65, wardY + h + 1.85, cz + hd * 0.6, roofC, 0x3b3334);
      // Glowing fire-lit courtyard / burning roof blaze (~65% of mid wards are actively burning!)
      const blaze = hash(seed, row * 31 + ci, 53);
      if (blaze < 0.72) {
        const sc = 1.15 + blaze * 1.1;
        // Glowing ember patch on roof or street front
        addG(cx - hw * 0.55, wardY + h + 0.9, cz - hd * 0.35, cx + hw * 0.55, wardY + h + 1.15, cz + hd * 0.45, 0xb83010, 0xe85a18);
        addFire(cx + (blaze - 0.35) * hw * 0.8, wardY + h + 1.15, cz + 0.3, sc, fSeq++);
        if (blaze < 0.34) {
          // Second big ground/street fire in front of the burning compound
          addG(cx - 1.8, wardY + 0.05, cz + hd + 0.3, cx + 1.8, wardY + 0.28, cz + hd + 2.4, 0x9a240e, 0xd84a16);
          addFire(cx, wardY + 0.28, cz + hd + 1.2, sc * 1.15, fSeq++);
        }
      }
    }
  }

  // ================================================================== 3. LAYER 3: FAR PALACE & GATE-TOWER SILHOUETTES (55–100m north, z = -72..-106)
  // Dark charcoal-black silhouettes rising grandly against the narrow crimson sky horizon!
  const farY = valleyY - 1.0;
  const silMain = 0x161216, silTop = 0x221a1e, silRim = 0x341714;
  const addSilhouetteTower = (cx: number, cz: number, hw: number, hd: number, tiers: Array<[number, number]>) => {
    let y = farY;
    // Tall dark masonry bastion plinth
    addS(cx - hw - 1.2, y, cz - hd - 1.2, cx + hw + 1.2, y + 6.5, cz + hd + 1.2, silMain, silRim);
    y += 6.5;
    let w = hw, d = hd;
    for (let i = 0; i < tiers.length; i++) {
      const [wallH, roofH] = tiers[i];
      addS(cx - w, y, cz - d, cx + w, y + wallH, cz + d, silMain, silTop);
      // Faint warm fire reflection on lower front face only so silhouette still reads black & monumental
      if (i === 0) addS(cx - w * 0.72, y + 0.4, cz + d, cx + w * 0.72, y + wallH * 0.45, cz + d + 0.25, silRim, silRim);
      y += wallH;
      // Wide overhanging Han roof eave + stepped upper tier
      addS(cx - w - 2.2, y, cz - d - 1.6, cx + w + 2.2, y + roofH * 0.55, cz + d + 1.6, silMain, silTop);
      addS(cx - w - 0.8, y + roofH * 0.55, cz - d - 0.6, cx + w + 0.8, y + roofH, cz + d + 0.6, silMain, silTop);
      y += roofH;
      w = Math.max(2.6, w * 0.74);
      d = Math.max(2.2, d * 0.76);
    }
    // Roof ridge & chiwei end-finials (pure orthogonal blocks!)
    addS(cx - w - 0.6, y, cz - 0.6, cx + w + 0.6, y + 0.9, cz + 0.6, silMain, silTop);
    addS(cx - w - 0.6, y + 0.9, cz - 0.6, cx - w + 0.8, y + 2.1, cz + 0.6, silMain, silTop);
    addS(cx + w - 0.8, y + 0.9, cz - 0.6, cx + w + 0.6, y + 2.1, cz + 0.6, silMain, silTop);
  };

  // Grand central Imperial Palace Hall (南宫正殿) — massive 3-tier silhouette dead-center on the horizon
  addSilhouetteTower(0, -82, 14.5, 6.2, [[5.4, 2.8], [4.4, 2.6], [3.6, 2.4]]);
  // Twin Han Que Gate-Towers (双阙城门楼) flanking left & right
  addSilhouetteTower(-31, -76, 8.2, 5.0, [[5.2, 2.6], [4.2, 2.4], [3.2, 2.2]]);
  addSilhouetteTower(31, -76, 8.2, 5.0, [[5.2, 2.6], [4.2, 2.4], [3.2, 2.2]]);
  // Outer city wall curtain & corner watchtowers spanning the whole horizon
  addS(-92, farY, -88, 92, farY + 9.2, -84, silMain, silTop);
  // Battlement merlons along the distant city wall (pure boxy teeth)
  for (let mx = -84; mx <= 84; mx += 4.2) {
    addS(mx - 1.1, farY + 9.2, -87.6, mx + 1.1, farY + 10.6, -84.4, silMain, silTop);
  }
  addSilhouetteTower(-58, -83, 7.6, 4.8, [[5.0, 2.5], [3.8, 2.2]]);
  addSilhouetteTower(58, -83, 7.6, 4.8, [[5.0, 2.5], [3.8, 2.2]]);

  // Distant fiery horizon glow strip just behind the mid wards (gives the silhouettes razor-sharp backlighting!)
  addG(-88, farY + 0.2, -73.5, 88, farY + 4.4, -71.5, 0x7c2010, 0x9c2e14);
  addG(-68, farY + 0.2, -72.0, 68, farY + 2.2, -70.8, 0xb83814, 0xd84e18);

  // ================================================================== Build & Attach (ONLY 3 lightweight meshes: static city, static glow, animated voxel fire)
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }));
  staticMesh.name = 'mintVistaCity';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const glowGeo = packBoxes(glowBoxes, false);
  const glowMesh = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }));
  glowMesh.name = 'mintVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);

  const cityFire = new VoxelCityFire(fireCubes);
  c.add(cityFire.mesh);
  // onUpdate inside prepareStageSteps is automatically captured into stageUpdates and cleaned up on stage.dispose()!
  onUpdate((dt) => cityFire.update(dt));
}
