// 12-05 首领场样板（铸钱场 ly_mint）远景：垫高 9 米的铸钱高台之外，三层燃烧洛阳（纯体素大块面，零光滑火焰/半透明雾，仅 3 次绘制）。
//   近层（台下 6～20 m）：高台深灰石砌崖壁 + 熔铜溢流瀑 + 塌毁宫墙与焦黑屋架
//   中层（22～52 m）：成片里坊与官署屋顶、三四处成片的大火（暗红底→橙中段→金黄小方块逐格上跳、8～12 帧节拍闪、顶上深灰体素烟柱斜升、旁屋檐染橙光）
//   远层（55～100 m）：汉代宫阙、双阙城门楼、城墙剪影，背后一线暗红火天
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
    const mS = shadeFaces ? 0.96 : 1.0;
    const mN = shadeFaces ? 0.68 : 1.0;
    const mE = shadeFaces ? 0.84 : 1.0;
    const mW = shadeFaces ? 0.78 : 1.0;
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, topHex, mTop);
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, mS);
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, mN);
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, mE);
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
  riseH: number; driftX: number; speed: number; phase: number;
  c0: number; c1: number;
  kind: 'base' | 'mid' | 'tip' | 'cinder' | 'smoke';
}

/** Animated pure-voxel block-fire & slanting dark-gray voxel smoke batch (1 draw call, WebGL1-safe, 8–12 frame stepped beat, fog:false so fire stays pure orange-gold!). */
class VoxelCityFire {
  readonly mesh: THREE.Mesh;
  private readonly posAttr: THREE.Float32BufferAttribute;
  private readonly colAttr: THREE.Float32BufferAttribute;
  private readonly cubes: FireCube[];
  private t = 0;
  private lastBeat = -1;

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
    // fog: false prevents cool night fog from shifting distant fiery orange into salmon-pink!
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
    this.mesh.name = 'mintCityFire';
    this.mesh.frustumCulled = false;
    this.write(0);
  }

  update(dt: number) {
    this.t += dt;
    // Crisp 10-frame stepped beat at 60fps (6 Hz -> right in the 8–12 frame voxel fire rhythm!)
    const beat = Math.floor(this.t * 6.0);
    if (beat !== this.lastBeat) {
      this.lastBeat = beat;
      this.write(beat / 6.0);
    }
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
      let xOff = 0, yOff = 0, hMul = 1, wMul = 1, bright = 0;
      if (q.kind === 'smoke') {
        // Chunky dark-gray voxel smoke blocks stepping upward and drifting diagonally with the wind
        const u = ((time * q.speed * 0.24 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 8) / 8;
        yOff = stepU * q.riseH;
        xOff = Math.floor(stepU * 6) * (q.driftX / 6);
        wMul = 0.85 + stepU * 0.45;
        hMul = 0.90 + stepU * 0.25;
        bright = stepU > 0.5 ? 1 : 0;
      } else if (q.kind === 'cinder') {
        // Small bright golden ember cubes hopping upward sparsely above the flames
        const u = ((time * q.speed * 0.45 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 8) / 8;
        yOff = stepU * q.riseH;
        xOff = Math.floor(stepU * 4) * (q.driftX / 4);
        wMul = stepU > 0.72 ? 0.6 : 1.0;
        hMul = wMul;
        bright = stepU < 0.55 ? 1 : 0;
      } else {
        // Quantized upward voxel flame blocks (4 discrete vertical steps per cycle)
        const u = ((time * q.speed * 0.55 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 4) / 4;
        if (q.kind === 'base') {
          yOff = 0;
          hMul = 0.85 + 0.30 * (stepU < 0.5 ? stepU * 2 : (1 - stepU) * 2);
          wMul = 1.0;
          bright = stepU < 0.5 ? 1 : 0;
        } else if (q.kind === 'mid') {
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 2) * (q.driftX * 0.25);
          hMul = 0.95 - stepU * 0.22;
          wMul = 0.96 - stepU * 0.25;
          bright = stepU > 0.25 ? 1 : 0;
        } else {
          // Top golden tips: visibly smaller & hopping higher on each beat!
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 3) * (q.driftX * 0.35);
          hMul = 0.92 - stepU * 0.35;
          wMul = 0.88 - stepU * 0.35;
          bright = stepU < 0.75 ? 1 : 0;
        }
      }
      const hx = q.sx * 0.5 * wMul, hz = q.sz * 0.5 * wMul;
      const x0 = q.x + xOff - hx, x1 = q.x + xOff + hx, z0 = q.z - hz, z1 = q.z + hz;
      const y0 = q.y + yOff, y1 = y0 + q.sy * hMul;
      tmpC.setHex(bright > 0.5 ? q.c1 : q.c0);
      const r = tmpC.r, g = tmpC.g, b = tmpC.b;
      const sideM = q.kind === 'smoke' ? 0.80 : 0.88;
      const topM = q.kind === 'smoke' ? 1.15 : 1.08;
      putFace(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, Math.min(1.15, r * topM), Math.min(1.15, g * topM), Math.min(1.15, b * topM));
      putFace(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, r, g, b);
      putFace(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, r * sideM, g * sideM, b * sideM);
      putFace(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, r * sideM, g * sideM, b * sideM);
      putFace(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, r * sideM, g * sideM, b * sideM);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

/** Build the 9m elevated mint cliff retaining wall, molten overflow cascades, and 3-layer burning Luoyang vista north of PLAY.z0. */
export function buildMintVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.5;   // cliff lip just outside north balustrade (~ -19.12m)
  const valleyY = -9.6;          // burning city floor (~9.6m below the elevated casting dais!)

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

  /** Add ONE focused, layered voxel fire cluster:
   *  - dark red-orange base blocks (0xc84e06 / 0xdc5c08)
   *  - mid bright orange hopping blocks (0xf07c08 / 0xff900c)
   *  - smaller sparse golden top blocks & rising cinders (0xffbc20 / 0xffda44)
   *  - slanting dark-gray voxel smoke column rising eastward above the blaze! */
  const addBlazeCluster = (cx: number, cy: number, cz: number, scale: number, sIdx: number, subFlames = 3) => {
    // Glowing ember foundation right under the blaze
    addG(cx - 2.4 * scale, cy - 0.05, cz - 1.8 * scale, cx + 2.4 * scale, cy + 0.25, cz + 1.8 * scale, 0xc84c06, 0xee7808);
    for (let k = 0; k < subFlames; k++) {
      const r0 = hash(seed, sIdx * 17 + k, 31);
      const r1 = hash(seed, sIdx * 23 + k, 47);
      const ox = k === 0 ? 0 : (k === 1 ? -1.45 : 1.45) * scale + (r0 - 0.5) * 0.5 * scale;
      const oz = k === 0 ? 0 : (r1 - 0.5) * 1.3 * scale;
      const sc = k === 0 ? scale : scale * (0.76 + r0 * 0.14);
      const fx = cx + ox, fz = cz + oz;
      const u = 0.72 * sc; // crisp block size (much smaller & crisper than bloated v1 cubes!)
      // 1) Base tier: wide dark red-orange cubes
      fireCubes.push(
        { x: fx, y: cy, z: fz, sx: u * 1.65, sy: u * 0.95, sz: u * 1.55, riseH: 0, driftX: 0, speed: 1.4 + r0 * 0.6, phase: r1, c0: 0xc24a06, c1: 0xd85c08, kind: 'base' },
        { x: fx + u * 0.65, y: cy, z: fz + u * 0.35, sx: u * 1.15, sy: u * 0.80, sz: u * 1.15, riseH: 0, driftX: 0, speed: 1.5 + r1 * 0.5, phase: r0 + 0.3, c0: 0xb64206, c1: 0xd25608, kind: 'base' },
      );
      // 2) Mid tier: medium bright fiery orange cubes stepping upward
      fireCubes.push(
        { x: fx - u * 0.25, y: cy + u * 0.75, z: fz, sx: u * 1.05, sy: u * 1.05, sz: u * 1.05, riseH: u * 1.35, driftX: u * 0.5, speed: 1.6 + r0 * 0.5, phase: r0, c0: 0xec7808, c1: 0xff8c0c, kind: 'mid' },
        { x: fx + u * 0.42, y: cy + u * 0.62, z: fz - u * 0.22, sx: u * 0.86, sy: u * 0.92, sz: u * 0.86, riseH: u * 1.45, driftX: u * 0.6, speed: 1.8 + r1 * 0.5, phase: r1 + 0.45, c0: 0xe67008, c1: 0xf8880a, kind: 'mid' },
      );
      // 3) Top tier: smaller, sparser bright golden-yellow hopping tongues
      fireCubes.push(
        { x: fx + u * 0.10, y: cy + u * 1.75, z: fz, sx: u * 0.64, sy: u * 0.74, sz: u * 0.64, riseH: u * 1.65, driftX: u * 0.8, speed: 1.9 + r0 * 0.5, phase: r0 * 0.7 + 0.2, c0: 0xffb218, c1: 0xffd038, kind: 'tip' },
        { x: fx - u * 0.32, y: cy + u * 1.55, z: fz + u * 0.2, sx: u * 0.48, sy: u * 0.56, sz: u * 0.48, riseH: u * 1.9, driftX: u * 0.9, speed: 2.1 + r1 * 0.4, phase: r1 * 0.9 + 0.6, c0: 0xffbc20, c1: 0xffdc48, kind: 'tip' },
      );
      // 4) Sparse rising golden sparks above the tip
      fireCubes.push(
        { x: fx + u * 0.25, y: cy + u * 2.5, z: fz, sx: u * 0.34, sy: u * 0.34, sz: u * 0.34, riseH: u * 3.4, driftX: u * 1.6, speed: 1.25 + r0 * 0.4, phase: r1 + k * 0.33, c0: 0xffbe22, c1: 0xffe25a, kind: 'cinder' },
      );
    }
    // 5) Slanted dark-gray voxel smoke column rising diagonally above each blaze (5 staggered chunky blocks!)
    const smokeBaseY = cy + 2.4 * scale;
    const smokeSteps = 5;
    for (let s = 0; s < smokeSteps; s++) {
      const frac = s / smokeSteps;
      const sx = 1.15 * scale * (0.95 + frac * 0.45);
      const sy = 1.05 * scale * (0.95 + frac * 0.30);
      fireCubes.push({
        x: cx + (0.6 + frac * 3.6) * scale,
        y: smokeBaseY + frac * 5.8 * scale,
        z: cz - frac * 0.6 * scale,
        sx, sy, sz: sx * 0.92,
        riseH: 2.6 * scale,
        driftX: 1.45 * scale,
        speed: 0.95 + (s % 2) * 0.15,
        phase: frac + hash(seed, sIdx, 91 + s) * 0.18,
        c0: s < 2 ? 0x202228 : 0x2a2d34,
        c1: s < 2 ? 0x282b32 : 0x353942,
        kind: 'smoke',
      });
    }
  };

  // ================================================================== 0. Valley Floor + Elevated Dais Cliff Wall (y = 0 -> -9.6m)
  // Dark cool-charcoal scorched Luoyang basin (cool dark slate so the 4 fiery blazes & molten spouts command the eye!)
  addS(-95, valleyY - 1.2, -118, 95, valleyY, zEdge + 1.2, 0x16181e, 0x1d2028);

  // Massive stepped dark-slate ashlar cliff retaining wall supporting the elevated casting dais
  addS(-44, valleyY, zEdge - 1.4, 44, -0.14, zEdge + 0.4, 0x2a2f36, 0x3a4048);
  addS(-44, valleyY, zEdge - 2.4, 44, -4.8, zEdge - 1.4, 0x22262c, 0x323740);
  for (let bx = -36; bx <= 36; bx += 5.4) {
    addS(bx - 0.8, valleyY, zEdge - 2.8, bx + 0.8, -0.3, zEdge - 1.2, 0x323840, 0x444c56);
    addS(bx - 1.1, valleyY, zEdge - 3.3, bx + 1.1, -5.2, zEdge - 2.6, 0x252a30, 0x363d46);
  }
  // Two blazing molten copper overflow spouts spilling down the cliff into glowing catch-pools below (pure orange-gold!)
  for (const sx of [-9.4, 7.6]) {
    addS(sx - 0.9, -1.1, zEdge - 2.2, sx + 0.9, -0.45, zEdge + 0.2, 0x2c3138, 0x424a54);
    addG(sx - 0.46, valleyY + 0.1, zEdge - 2.35, sx + 0.46, -0.65, zEdge - 1.75, 0xee7a08, 0xff9812);
    addG(sx - 0.22, valleyY + 0.2, zEdge - 2.45, sx + 0.22, -0.75, zEdge - 1.95, 0xffc224, 0xffdc54);
    addG(sx - 2.4, valleyY + 0.05, zEdge - 4.8, sx + 2.4, valleyY + 0.22, zEdge - 1.8, 0xc44c06, 0xe87408);
    addG(sx - 1.2, valleyY + 0.22, zEdge - 3.9, sx + 1.2, valleyY + 0.34, zEdge - 2.2, 0xf68c0c, 0xffc628);
  }

  // Four major focused conflagration centers (fewer, bigger, grouped — NOT evenly peppered everywhere!)
  const BLAZES: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-16.8, valleyY + 3.8, -31.5, 1.25, 1],  // Cluster 1: Near-west collapsed palace hall blaze
    [-4.8,  valleyY + 4.4, -47.5, 1.65, 2],  // Cluster 2: Central-west roaring ward firestorm
    [14.2,  valleyY + 4.6, -40.5, 1.55, 3],  // Cluster 3: East official quarter conflagration
    [28.5,  valleyY + 4.2, -55.0, 1.45, 4],  // Cluster 4: Far-east outer ward blaze
  ];

  // Helper: does a building at (cx, cz) catch strong orange firelight from any of the 4 main blazes?
  const blazeLight = (cx: number, cz: number): { hit: boolean; dx: number; dz: number; k: number } => {
    let bestD = 999, bdx = 0, bdz = 0;
    for (const [bx, , bz, sc] of BLAZES) {
      const d = Math.hypot(cx - bx, cz - bz) / sc;
      if (d < bestD) { bestD = d; bdx = bx - cx; bdz = bz - cz; }
    }
    return { hit: bestD < 13.5, dx: bdx, dz: bdz, k: Math.max(0, 1 - bestD / 13.5) };
  };

  // ================================================================== 1. LAYER 1: NEAR BURNT PALACE RUINS (6–20m north, z = -23..-38)
  const addRuinedHall = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    const y0 = valleyY;
    const fl = blazeLight(cx, cz);
    // Cool charcoal stone plinth & darkened burnt walls (fire-facing roofs get crisp orange rim lighting!)
    addS(cx - hw - 0.5, y0, cz - hd - 0.5, cx + hw + 0.5, y0 + 1.1, cz + hd + 0.5, 0x30343c, 0x424750);
    const wy = y0 + 1.1;
    const wallLow = fl.hit ? 0x5c2e20 : 0x3c2c2a;
    const wallHi  = fl.hit ? 0x4c3a32 : 0x2c2e34;
    addS(cx - hw, wy, cz - hd, cx + hw, wy + h * 0.54, cz - hd + 0.8, wallLow, 0x262428);
    addS(cx - hw, wy + h * 0.54, cz - hd, cx + hw * 0.35, wy + h, cz - hd + 0.8, wallHi, 0x24262c);
    addS(cx - hw, wy, cz - hd, cx - hw + 0.8, wy + h * 0.82, cz + hd, wallLow, 0x24262c);
    addS(cx + hw - 0.8, wy, cz - hd, cx + hw, wy + h * 0.45, cz + hd * 0.5, wallHi, 0x24262c);
    const rx1 = cx + hw * 0.22;
    for (let px = cx - hw + 0.6; px <= rx1; px += Math.max(2.4, hw * 0.45)) {
      addS(px - 0.28, wy, cz + hd - 0.6, px + 0.28, wy + h * 0.92, cz + hd, 0x202024);
    }
    // Stepped charcoal Han roof tiles
    addS(cx - hw - 0.6, wy + h, cz - hd - 0.6, rx1 + 0.6, wy + h + 0.85, cz + hd + 0.6, 0x252830, 0x343942);
    addS(cx - hw + 0.5, wy + h + 0.85, cz - hd + 0.6, rx1 - 0.4, wy + h + 1.65, cz + hd - 0.6, 0x1e2128, 0x2c303a);
    // Firelight orange rim on roof edges facing a nearby blaze!
    if (fl.hit) {
      const rimC = fl.k > 0.45 ? 0xdc6812 : 0x9c4210;
      addG(cx - hw - 0.65, wy + h + 0.62, cz + hd + 0.25, rx1 + 0.65, wy + h + 0.90, cz + hd + 0.68, rimC, rimC);
      if (fl.dx > 0) addG(rx1 + 0.25, wy + h + 0.1, cz - hd - 0.55, rx1 + 0.68, wy + h + 0.92, cz + hd + 0.62, rimC, rimC);
      else addG(cx - hw - 0.68, wy + h + 0.1, cz - hd - 0.55, cx - hw - 0.25, wy + h + 0.92, cz + hd + 0.62, rimC, rimC);
    }
    // Exposed charred ridge & rafter beams
    addS(rx1, wy + h + 0.3, cz - 0.35, cx + hw - 0.4, wy + h + 0.8, cz + 0.35, 0x1e1e22);
    addS(rx1, wy + h - 0.2, cz - hd * 0.55, cx + hw * 0.72, wy + h + 0.25, cz - hd * 0.55 + 0.45, 0x242428);
    addS(rx1, wy + h - 0.2, cz + hd * 0.45, cx + hw * 0.65, wy + h + 0.25, cz + hd * 0.45 + 0.45, 0x242428);
  };

  addRuinedHall(-17.5, -28.0, 6.2, 3.8, 4.4);
  addRuinedHall(16.8, -28.5, 6.6, 4.0, 4.8);
  addRuinedHall(-1.2, -33.2, 7.2, 3.6, 4.1);
  addRuinedHall(-31.5, -31.5, 6.8, 4.2, 5.2);
  addRuinedHall(32.5, -31.5, 6.8, 4.2, 5.0);

  // Broken palace avenue walls in the near foreground pit (dark cool ash/brick)
  for (const [x0, x1, z, h] of [
    [-11.5, -4.5, -25.2, 2.7],
    [4.2, 11.2, -25.6, 3.0],
    [-25.5, -19.5, -23.8, 3.4],
    [20.0, 26.5, -24.0, 3.2],
  ] as const) {
    addS(x0, valleyY, z - 0.5, x1, valleyY + h * 0.55, z + 0.5, 0x462822, 0x2e2424);
    addS(x0 + 0.8, valleyY + h * 0.55, z - 0.5, x1 - 1.2, valleyY + h, z + 0.5, 0x36343a, 0x26282e);
  }

  // ================================================================== 2. LAYER 2: MID-GROUND BURNING LUOYANG WARDS (22–52m north, z = -39..-66)
  // Dark slate-charcoal Han city roofs; ONLY roofs adjacent to the 4 major blazes catch crisp fiery-orange roof rims!
  const wardY = valleyY - 0.4;
  for (let row = 0; row < 4; row++) {
    const cz = -41.5 - row * 6.8;
    const cols = row < 2 ? [-44, -32, -20, -9, 2, 13, 24, 35, 46] : [-52, -38, -24, -11, 2, 15, 28, 41, 54];
    for (let ci = 0; ci < cols.length; ci++) {
      const cx = cols[ci] + (hash(seed, row * 17 + ci, 7) - 0.5) * 2.4;
      const hw = 3.6 + hash(seed, row * 19 + ci, 11) * 2.1;
      const hd = 2.4 + hash(seed, row * 23 + ci, 13) * 1.1;
      const h = 3.4 + hash(seed, row * 29 + ci, 19) * 2.6 + (Math.abs(cx) < 18 ? 0.5 : 0);
      const fl = blazeLight(cx, cz);
      const wallC = fl.hit ? 0x3c2620 : (ci % 2 === 0 ? 0x262830 : 0x20222a);
      const roofC = 0x1b1e25;
      const roofTop = fl.hit ? 0x322a28 : 0x262a32;
      addS(cx - hw, wardY, cz - hd, cx + hw, wardY + h, cz + hd, wallC, 0x1e2026);
      addS(cx - hw - 0.5, wardY + h, cz - hd - 0.5, cx + hw + 0.5, wardY + h + 0.85, cz + hd + 0.5, roofC, roofTop);
      addS(cx - hw * 0.65, wardY + h + 0.85, cz - hd * 0.6, cx + hw * 0.65, wardY + h + 1.65, cz + hd * 0.6, roofC, fl.hit ? 0x3c2e28 : 0x2c3038);
      // Orange firelight catching roof eaves & ridges around the 4 major blazes!
      if (fl.hit) {
        const rimCol = fl.k > 0.5 ? 0xe67210 : 0xa8460c;
        // Front (+Z) eave & top ridge catch orange glow
        addG(cx - hw - 0.55, wardY + h + 0.64, cz + hd + 0.12, cx + hw + 0.55, wardY + h + 0.90, cz + hd + 0.55, rimCol, rimCol);
        addG(cx - hw * 0.66, wardY + h + 1.50, cz + hd * 0.35, cx + hw * 0.66, wardY + h + 1.72, cz + hd * 0.64, rimCol, rimCol);
        // Side eave facing the nearest fire
        if (fl.dx > 0.5) {
          addG(cx + hw + 0.12, wardY + h + 0.55, cz - hd - 0.5, cx + hw + 0.55, wardY + h + 0.90, cz + hd + 0.55, rimCol, rimCol);
        } else if (fl.dx < -0.5) {
          addG(cx - hw - 0.55, wardY + h + 0.55, cz - hd - 0.5, cx - hw - 0.12, wardY + h + 0.90, cz + hd + 0.55, rimCol, rimCol);
        }
      }
    }
  }

  // Spawn the 4 focused, dramatic conflagration clusters + slanting dark-gray voxel smoke columns!
  for (const [bx, by, bz, sc, idx] of BLAZES) {
    addBlazeCluster(bx, by, bz, sc, idx, 3);
  }
  // Subtle fiery amber street-glow pools strictly under the 4 blazes (grounds the fires into the city!)
  for (const [bx, , bz, sc] of BLAZES) {
    addG(bx - 5.2 * sc, valleyY + 0.04, bz - 3.6 * sc, bx + 5.2 * sc, valleyY + 0.18, bz + 3.6 * sc, 0x8a3208, 0xb8480a);
  }

  // ================================================================== 3. LAYER 3: FAR PALACE & GATE-TOWER SILHOUETTES (58–98m north, z = -74..-98)
  // Crisp black Han imperial skyline silhouetted cleanly BELOW the top of the frame against the glowing dark-crimson sky!
  const farY = valleyY - 1.2;
  const silMain = 0x100f14, silTop = 0x18171e, silRim = 0x3c1c10;
  const addSilhouetteTower = (cx: number, cz: number, hw: number, hd: number, baseH: number, tiers: Array<[number, number]>) => {
    let y = farY;
    addS(cx - hw - 1.5, y, cz - hd - 1.2, cx + hw + 1.5, y + baseH, cz + hd + 1.2, silMain, silRim);
    y += baseH;
    let w = hw, d = hd;
    for (let i = 0; i < tiers.length; i++) {
      const [wallH, roofH] = tiers[i];
      addS(cx - w, y, cz - d, cx + w, y + wallH, cz + d, silMain, silTop);
      if (i === 0) addS(cx - w * 0.72, y + 0.3, cz + d, cx + w * 0.72, y + wallH * 0.4, cz + d + 0.25, silRim, silRim);
      y += wallH;
      addS(cx - w - 2.8, y, cz - d - 1.8, cx + w + 2.8, y + roofH * 0.52, cz + d + 1.8, silMain, silTop);
      addS(cx - w - 1.0, y + roofH * 0.52, cz - d - 0.7, cx + w + 1.0, y + roofH, cz + d + 0.7, silMain, silTop);
      y += roofH;
      w = Math.max(2.6, w * 0.72);
      d = Math.max(2.0, d * 0.75);
    }
    addS(cx - w - 0.8, y, cz - 0.5, cx + w + 0.8, y + 0.7, cz + 0.5, silMain, silTop);
    addS(cx - w - 0.8, y + 0.7, cz - 0.5, cx - w + 0.6, y + 1.7, cz + 0.5, silMain, silTop);
    addS(cx + w - 0.6, y + 0.7, cz - 0.5, cx + w + 0.8, y + 1.7, cz + 0.5, silMain, silTop);
  };

  addSilhouetteTower(0, -84, 13.5, 5.2, 4.6, [[3.4, 1.9], [2.8, 1.8], [2.2, 1.6]]);
  addSilhouetteTower(-33, -78, 6.8, 4.4, 4.2, [[3.4, 1.8], [2.6, 1.6]]);
  addSilhouetteTower(33, -78, 6.8, 4.4, 4.2, [[3.4, 1.8], [2.6, 1.6]]);
  addS(-95, farY, -90, 95, farY + 6.4, -86, silMain, silTop);
  for (let mx = -88; mx <= 88; mx += 3.8) {
    addS(mx - 0.9, farY + 6.4, -89.6, mx + 0.9, farY + 7.6, -86.4, silMain, silTop);
  }
  addSilhouetteTower(-58, -84, 6.2, 4.2, 4.0, [[3.2, 1.7], [2.4, 1.5]]);
  addSilhouetteTower(58, -84, 6.2, 4.2, 4.0, [[3.2, 1.7], [2.4, 1.5]]);

  // Restrained distant orange-amber horizon rim behind the mid wards (backlights silhouettes cleanly)
  addG(-88, farY + 0.2, -74.2, 88, farY + 2.8, -72.6, 0x9c3c08, 0xc8520a);

  // ================================================================== Build & Attach (ONLY 3 lightweight meshes!)
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }));
  staticMesh.name = 'mintVistaCity';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const glowGeo = packBoxes(glowBoxes, false);
  const glowMesh = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
  glowMesh.name = 'mintVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);

  const cityFire = new VoxelCityFire(fireCubes);
  c.add(cityFire.mesh);
  onUpdate((dt) => cityFire.update(dt));
}
