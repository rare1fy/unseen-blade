// 黄巾破庙（hj_boss_temple / hj_temple）北侧高台悬崖与烧着的麦田远景（V2 精修）：
//   纯体素大块面（零光滑火焰、零半透明雾面片、零 45° 斜线阶梯、零散乱飘浮黑块），仅 3 个网格（3 draw calls，WebGL1 兼容）：
//   1. 近层（台下 0～18 m）：夯土青石高台护坡崖壁（落差 6.8 m）、断石阶、烧毁的农舍残棚与焦黑田埂
//   2. 中层（18～64 m）：手调三级黄昏大气色深的秋黄麦田与烧黑焦土（fog: false 杜绝雾灰发粉），
//      三道连贯横推的体素方块火线（暗橙底→亮橙中→金黄顶，6 Hz 逐格跳动）+ 3 道连贯斜升的黑烟柱
//   3. 远层（66～104 m）：暗剪影远处农舍、焦木望楼与低矮农林轮廓，无缝衔接 farHorizon 的黄昏金橙天与远山
import * as THREE from 'three';
import { onUpdate } from '../../engine/world';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { effectLimit } from '../../look/quality';

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
const tmpFog = new THREE.Color(0xc87434); // warm golden-amber dusk atmospheric haze

/** Blend a base hex color gently toward the warm dusk horizon by factor `t` (0 = crisp near, 0.5 = far silhouette). */
function duskTone(hex: number, t: number): number {
  tmpC.setHex(hex).lerp(tmpFog, Math.max(0, Math.min(0.65, t)));
  return tmpC.getHex();
}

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
    const mN = shadeFaces ? 0.72 : 1.0;
    const mE = shadeFaces ? 0.86 : 1.0;
    const mW = shadeFaces ? 0.80 : 1.0;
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

interface FieldCube {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  riseH: number; driftX: number; speed: number; phase: number;
  c0: number; c1: number;
  kind: 'base' | 'mid' | 'tip' | 'cinder' | 'smoke';
}

/** Pure-voxel sweeping horizontal wheatfield fire lines + 3 cohesive slanting smoke columns (1 draw call, WebGL1-safe, 6 Hz beat). */
class VoxelFieldFire {
  readonly mesh: THREE.Mesh;
  private readonly posAttr: THREE.Float32BufferAttribute;
  private readonly colAttr: THREE.Float32BufferAttribute;
  private readonly cubes: FieldCube[];
  private t = 0;
  private lastBeat = -1;

  constructor(cubes: FieldCube[]) {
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
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
    this.mesh.name = 'templeFieldFire';
    this.mesh.frustumCulled = false;
    this.write(0);
  }

  update(dt: number) {
    this.t += dt;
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
        // Gentle cohesive sway & rise so smoke tiers always stay connected in one solid plume (NEVER detached floating bricks!)
        const u = ((time * q.speed * 0.24 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 4) / 4;
        yOff = stepU * q.riseH;
        xOff = Math.floor(stepU * 3) * (q.driftX / 3);
        wMul = 0.96 + stepU * 0.12;
        hMul = 0.96 + stepU * 0.08;
        bright = stepU > 0.5 ? 1 : 0;
      } else if (q.kind === 'cinder') {
        const u = ((time * q.speed * 0.50 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 8) / 8;
        yOff = stepU * q.riseH;
        xOff = Math.floor(stepU * 4) * (q.driftX / 4);
        wMul = stepU > 0.72 ? 0.6 : 1.0;
        hMul = wMul;
        bright = stepU < 0.55 ? 1 : 0;
      } else {
        const u = ((time * q.speed * 0.62 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 4) / 4;
        if (q.kind === 'base') {
          yOff = 0;
          hMul = 0.88 + 0.28 * (stepU < 0.5 ? stepU * 2 : (1 - stepU) * 2);
          wMul = 1.0;
          bright = stepU < 0.5 ? 1 : 0;
        } else if (q.kind === 'mid') {
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 2) * (q.driftX * 0.28);
          hMul = 0.96 - stepU * 0.24;
          wMul = 0.92 - stepU * 0.24;
          bright = stepU > 0.25 ? 1 : 0;
        } else {
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 3) * (q.driftX * 0.42);
          hMul = 0.86 - stepU * 0.40;
          wMul = 0.84 - stepU * 0.40;
          bright = stepU < 0.70 ? 1 : 0;
        }
      }
      const hx = q.sx * 0.5 * wMul, hz = q.sz * 0.5 * wMul;
      const x0 = q.x + xOff - hx, x1 = q.x + xOff + hx, z0 = q.z - hz, z1 = q.z + hz;
      const y0 = q.y + yOff, y1 = y0 + q.sy * hMul;
      tmpC.setHex(bright > 0.5 ? q.c1 : q.c0);
      const r = tmpC.r, g = tmpC.g, b = tmpC.b;
      const sideM = q.kind === 'smoke' ? 0.82 : 0.88;
      const topM = q.kind === 'smoke' ? 1.12 : 1.08;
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

/** Build the 6.8m elevated broken-temple bluff and endless burning autumn wheatfields with crisp 3-layer dusk depth. */
export function buildTempleVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.55; // cliff lip just outside the north terrace curb (~ -17.21m)
  const valleyY = -6.8;

  c.earthHole?.(-90, -112, 90, zEdge);

  const staticBoxes: BoxRec[] = [];
  const glowBoxes: BoxRec[] = [];
  const fireCubes: FieldCube[] = [];
  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addG = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    glowBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };

  // ================================================================== 0. Temple Bluff Retaining Cliff & Valley Floor
  // Deep scorched valley base extending seamlessly to the dusk horizon
  addS(-115, valleyY - 1.4, -118, 115, valleyY, zEdge + 1.4, 0x261e18, 0x32271e);

  // Heavy weathered stone & rammed-earth temple bluff retaining wall (y = -6.8 .. -0.14)
  addS(-44, valleyY, zEdge - 1.5, 44, -0.14, zEdge + 0.45, 0x5c5346, 0x766c5c);
  addS(-44, valleyY, zEdge - 2.9, 44, -3.4, zEdge - 1.5, 0x4b4338, 0x615749);
  for (let bx = -36; bx <= 36; bx += 6.0) {
    addS(bx - 0.85, valleyY, zEdge - 3.3, bx + 0.85, -0.35, zEdge - 1.4, 0x685f52, 0x7e7464);
    addS(bx - 1.15, valleyY, zEdge - 4.0, bx + 1.15, -3.8, zEdge - 3.1, 0x4e463a, 0x62594b);
  }
  // Broken stone rear temple staircase stepping down into the valley
  for (let step = 0; step < 6; step++) {
    const sy1 = -0.5 - step * 1.05;
    const sz0 = zEdge - 1.6 - step * 1.15;
    addS(-3.2, valleyY, sz0, 3.2, sy1, sz0 + 1.35, 0x655f55, 0x7c7569);
  }

  // ================================================================== 1. Near Foothill & Burnt Peasant Farmsteads (z = -23..-34)
  addS(-56, valleyY, -34.2, 56, valleyY + 0.48, zEdge - 3.2, 0x362b20, 0x443628);
  const addBurntShed = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    const y0 = valleyY + 0.48;
    addS(cx - hw, y0, cz - hd, cx + hw, y0 + h, cz - hd + 0.7, 0x4c3c2e, 0x3a2e24);
    addS(cx - hw, y0, cz - hd, cx - hw + 0.7, y0 + h * 0.75, cz + hd, 0x443628, 0x342920);
    addS(cx + hw - 0.7, y0, cz - hd, cx + hw, y0 + h * 0.55, cz + hd * 0.4, 0x362a20, 0x28201a);
    // Half-collapsed roof catching warm firelight along its burning north slope
    addS(cx - hw - 0.5, y0 + h, cz - hd - 0.5, cx + hw * 0.25, y0 + h + 0.85, cz + hd + 0.5, 0x342a22, 0x643c1a);
    addS(cx - hw + 0.6, y0 + h + 0.85, cz - hd + 0.5, cx + hw * 0.1, y0 + h + 1.5, cz + hd - 0.5, 0x28221d, 0x52341a);
    addG(cx - hw * 0.35, y0 + 0.05, cz - hd * 0.35, cx + hw * 0.55, y0 + 0.28, cz + hd * 0.45, 0xc85006, 0xf2820c);
  };
  addBurntShed(-22.5, -28.0, 4.8, 3.0, 3.0);
  addBurntShed(23.5, -28.8, 5.2, 3.1, 3.2);
  for (const [x0, x1, z] of [[-42, -11, -33.2], [10, 44, -33.6], [-15, 15, -24.5]] as const) {
    addS(x0, valleyY + 0.48, z - 0.38, x1, valleyY + 1.22, z + 0.38, 0x504232, 0x64533e);
  }

  // ================================================================== 2. Mid-Ground Endless Burning Autumn Wheatfields (z = -34..-82)
  // Crisp golden-amber autumn wheat terraces contrasting boldly against blackened burnt-over stubble behind each advancing fire line!
  const fieldRows: ReadonlyArray<{ z0: number; z1: number; y: number; burnt: boolean; haze: number }> = [
    { z0: -43.0, z1: -34.2, y: valleyY + 0.32, burnt: true,  haze: 0.04 }, // Near scorched band behind Fire Line 1
    { z0: -53.0, z1: -43.8, y: valleyY + 0.18, burnt: false, haze: 0.10 }, // Rich golden autumn wheat being eaten by Fire Line 1 & 2
    { z0: -64.5, z1: -53.8, y: valleyY + 0.06, burnt: true,  haze: 0.16 }, // Wide scorched swath + Fire Line 2 & 3
    { z0: -78.5, z1: -65.2, y: valleyY - 0.06, burnt: false, haze: 0.24 }, // Distant golden wheatfields stretching to the horizon!
  ];

  for (let ri = 0; ri < fieldRows.length; ri++) {
    const fr = fieldRows[ri];
    const plotW = 14.8;
    for (let xi = -5; xi <= 4; xi++) {
      const x0 = xi * plotW + 0.45;
      const x1 = (xi + 1) * plotW - 0.45;
      const r0 = hash(seed, ri * 31 + xi + 17, 13);
      const isGolden = !fr.burnt ? (r0 > 0.18) : (r0 > 0.72);
      const baseSide = isGolden ? (r0 > 0.5 ? 0x8c641c : 0x7a5618) : 0x221a15;
      const baseTop  = isGolden ? (r0 > 0.62 ? 0xc4922c : r0 > 0.32 ? 0xb08024 : 0x9c7020) : (r0 > 0.35 ? 0x2b211a : 0x1e1713);
      const cropH = isGolden ? 0.92 + r0 * 0.22 : 0.30;
      addS(x0, fr.y, fr.z0, x1, fr.y + cropH, fr.z1, duskTone(baseSide, fr.haze), duskTone(baseTop, fr.haze));

      // Golden wheat crop furrow bands on unburnt plots (reads immediately as real autumn wheatfields, not flat tiles!)
      if (isGolden && ri <= 2) {
        const furrowCol = duskTone(0x88621c, fr.haze);
        for (let fz = fr.z0 + 2.4; fz < fr.z1 - 1.5; fz += 3.0) {
          addS(x0 + 0.4, fr.y + cropH, fz, x1 - 0.4, fr.y + cropH + 0.12, fz + 0.55, furrowCol, furrowCol);
        }
      }
      // Earthen irrigation ridge dividing plots
      addS(x1, fr.y, fr.z0, x1 + 0.9, fr.y + 0.52, fr.z1, duskTone(0x463626, fr.haze), duskTone(0x5a4632, fr.haze));

      // Warm golden stacked hay-ricks on unburnt plots
      if (isGolden && Math.abs(xi) <= 3 && r0 > 0.56) {
        const hx = (x0 + x1) * 0.5 + (r0 - 0.5) * 3.0;
        const hz = (fr.z0 + fr.z1) * 0.5;
        addS(hx - 1.5, fr.y + cropH, hz - 1.2, hx + 1.5, fr.y + cropH + 1.25, hz + 1.2, duskTone(0x966c20, fr.haze), duskTone(0xcc9630, fr.haze));
        addS(hx - 1.0, fr.y + cropH + 1.25, hz - 0.85, hx + 1.0, fr.y + cropH + 1.9, hz + 0.85, duskTone(0xaa7c24, fr.haze), duskTone(0xdca83a, fr.haze));
      }
    }
    addS(-80, fr.y, fr.z1, 80, fr.y + 0.48, fr.z1 + 0.72, duskTone(0x3e3022, fr.haze), duskTone(0x52402d, fr.haze));
  }

  // ================================================================== 2b. THREE SWEEPING HORIZONTAL FIRE LINES (一道道横着推进的火线)
  const qRatio = Math.max(0.60, Math.min(1.0, effectLimit(100) / 100));

  const addFireFront = (
    zLine: number, yBase: number, xMin: number, xMax: number,
    stepX: number, scale: number, lineIdx: number,
  ) => {
    // Bold continuous glowing burnt-orange & gold fire-trench ribbon across the entire wheatfield front!
    addG(xMin, yBase + 0.12, zLine - 1.45 * scale, xMax, yBase + 0.42, zLine + 1.45 * scale, 0xc44804, 0xee7808);
    addG(xMin + 1.5, yBase + 0.42, zLine - 0.75 * scale, xMax - 1.5, yBase + 0.62, zLine + 0.75 * scale, 0xf89610, 0xffca28);

    const effStep = stepX / qRatio;
    let k = 0;
    for (let x = xMin + 1.2; x <= xMax - 1.2; x += effStep, k++) {
      const r0 = hash(seed, lineIdx * 97 + k * 13, 31);
      const r1 = hash(seed, lineIdx * 53 + k * 19, 47);
      const fx = x + (r0 - 0.5) * effStep * 0.28;
      const fz = zLine + (r1 - 0.5) * 1.15 * scale;
      // Modulate flame height smoothly along the front so the fire line surges like a living wall of flame!
      const wave = 0.85 + 0.38 * Math.sin(x * 0.16 + lineIdx * 1.9);
      const sc = scale * wave * (0.86 + r0 * 0.26);
      const u = 0.78 * sc;
      // 1) Dense wide burnt-orange base wall (overlaps neighbor -> cohesive blazing line, ZERO scattered dots!)
      fireCubes.push({
        x: fx, y: yBase + 0.35, z: fz,
        sx: u * 2.5, sy: u * 1.35, sz: u * 1.65,
        riseH: 0, driftX: 0, speed: 1.45 + r0 * 0.5, phase: r1,
        c0: 0xc85006, c1: 0xe66c08, kind: 'base',
      });
      // 2) Tall vivid orange mid flame blocks stepping upward
      fireCubes.push({
        x: fx + (r1 - 0.5) * u * 0.35, y: yBase + 0.35 + u * 1.10, z: fz,
        sx: u * 1.45, sy: u * 1.45, sz: u * 1.15,
        riseH: u * 1.75, driftX: u * 0.65, speed: 1.70 + r0 * 0.5, phase: r0,
        c0: 0xf4840c, c1: 0xffa418, kind: 'mid',
      });
      // 3) Bright golden-yellow flame tongues dancing along the crest
      fireCubes.push({
        x: fx + u * 0.12, y: yBase + 0.35 + u * 2.35, z: fz,
        sx: u * 0.72, sy: u * 0.90, sz: u * 0.68,
        riseH: u * 1.95, driftX: u * 0.95, speed: 1.95 + r1 * 0.4, phase: r0 * 0.7 + 0.2,
        c0: 0xffc01c, c1: 0xffe048, kind: 'tip',
      });
      // 4) Sparse golden cinders rising above the fire crest
      if (k % 3 === 0) {
        fireCubes.push({
          x: fx, y: yBase + 0.35 + u * 3.2, z: fz,
          sx: u * 0.34, sy: u * 0.34, sz: u * 0.34,
          riseH: u * 4.0, driftX: u * 2.0, speed: 1.3 + r0 * 0.4, phase: r1 + 0.4,
          c0: 0xffc628, c1: 0xffe868, kind: 'cinder',
        });
      }
    }
  };

  // Three long, unmistakable horizontal advancing fire walls burning across the wheatfield valley!
  addFireFront(-38.4, valleyY + 0.32, -46, 46, 2.75, 1.05, 1);
  addFireFront(-52.5, valleyY + 0.18, -60, 60, 3.45, 1.25, 2);
  addFireFront(-67.5, valleyY + 0.04, -72, 72, 4.30, 1.45, 3);
  // Distant glowing amber-orange horizon fire line along the far edge of the valley
  addG(-88, valleyY + 0.05, -79.2, 88, valleyY + 1.45, -76.4, 0xc24806, 0xf2820c);

  // ================================================================== 2c. THREE BILLOWING VERTICAL-RISING BLACK SMOKE PLUMES (横平竖直团状云柱，绝无 45° 斜线阶梯!)
  const smokeSpecs: ReadonlyArray<{ x: number; z: number; sc: number; idx: number; tiers: ReadonlyArray<readonly [number, number, number, number]> }> = [
    {
      // West mid-field wide billowing smoke column (peeks above left roof in P1!)
      x: -23.0, z: -41.5, sc: 1.05, idx: 1,
      tiers: [
        [ 0.0,  0.0, 2.4, 2.3],
        [-0.3,  1.9, 3.0, 2.4],
        [ 0.5,  3.8, 3.6, 2.5],
        [-0.2,  5.8, 4.4, 2.4],
        [ 0.8,  7.7, 5.2, 2.2],
        [ 0.2,  9.4, 3.8, 1.8],
      ],
    },
    {
      // East-center towering smoke column (peeks above right roof in P1, frames burning field in P2!)
      x: 18.5, z: -48.0, sc: 1.12, idx: 2,
      tiers: [
        [ 0.0,  0.0, 2.6, 2.4],
        [ 0.4,  2.0, 3.4, 2.5],
        [-0.3,  4.0, 4.2, 2.6],
        [ 0.6,  6.2, 5.0, 2.5],
        [ 0.0,  8.3, 5.6, 2.3],
        [ 1.2, 10.1, 4.0, 1.9],
      ],
    },
    {
      // Deep center-west distant smoke plume rising over the far fire front
      x: -5.5, z: -65.0, sc: 1.18, idx: 3,
      tiers: [
        [ 0.0,  0.0, 2.8, 2.5],
        [-0.4,  2.1, 3.8, 2.6],
        [ 0.5,  4.3, 4.8, 2.6],
        [-0.2,  6.5, 5.6, 2.4],
        [ 0.9,  8.4, 4.4, 2.0],
      ],
    },
  ];
  for (const sp of smokeSpecs) {
    const baseY = valleyY + 2.2;
    for (let ti = 0; ti < sp.tiers.length; ti++) {
      const [ox, oy, sw, sh] = sp.tiers[ti];
      fireCubes.push({
        x: sp.x + ox * sp.sc,
        y: baseY + oy * sp.sc,
        z: sp.z - ti * 0.14 * sp.sc,
        sx: sw * sp.sc, sy: sh * sp.sc, sz: sw * 0.68 * sp.sc,
        riseH: 0.72 * sp.sc,
        driftX: (ti % 2 === 0 ? 0.35 : -0.25) * sp.sc,
        speed: 0.70 + (ti % 2) * 0.12,
        phase: (ti / sp.tiers.length) + hash(seed, sp.idx * 37 + ti, 89) * 0.14,
        c0: ti < 2 ? 0x1a191e : 0x25232b,
        c1: ti < 2 ? 0x222027 : 0x302d37,
        kind: 'smoke',
      });
    }
  }

  // ================================================================== 3. Far Dusk Horizon: Crisp Dark Village & Watchtower Silhouettes (z = -81..-96)
  // Clean low dark silhouettes backlit by the golden dusk horizon (leaves farHorizon's sky & mountain ridges crystal clear!)
  const farY = valleyY - 0.5;
  const silMain = 0x2c201a, silTop = 0x3e2d22, silRim = 0x7c441c;
  const addFarHouse = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    addS(cx - hw, farY, cz - hd, cx + hw, farY + h, cz + hd, silMain, silTop);
    addS(cx - hw - 1.1, farY + h, cz - hd - 0.8, cx + hw + 1.1, farY + h + 1.1, cz + hd + 0.8, silMain, silRim);
    addS(cx - hw * 0.55, farY + h + 1.1, cz - hd * 0.5, cx + hw * 0.55, farY + h + 2.0, cz + hd * 0.5, silMain, silTop);
  };
  addFarHouse(-38, -84, 5.4, 2.8, 3.8);
  addFarHouse(-18, -86, 6.2, 3.0, 4.4);
  addFarHouse(24,  -85, 5.8, 2.8, 4.0);
  addFarHouse(46,  -83, 5.0, 2.6, 3.6);
  // Distant ruined timber watchtower silhouette on the east-center ridge
  addS(6.8, farY, -87, 11.8, farY + 7.8, -83, silMain, silTop);
  addS(5.6, farY + 7.8, -88.0, 13.0, farY + 9.0, -82.0, silMain, silRim);
  addS(7.0, farY + 9.0, -86.8, 11.6, farY + 10.0, -83.2, silMain, silTop);
  // Warm golden-amber horizon fire-glow rim behind the distant wheatfields
  addG(-96, farY + 0.1, -90.5, 96, farY + 1.9, -89.2, 0xb8520c, 0xe47e18);

  // ================================================================== Build & Attach (ONLY 3 lightweight meshes!)
  // fog: false + hand-crafted duskTone depth stepping guarantees crisp golden wheat & dark burnt fields without fog washout!
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  staticMesh.name = 'templeVistaLand';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const glowGeo = packBoxes(glowBoxes, false);
  const glowMesh = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
  glowMesh.name = 'templeVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);

  const fieldFire = new VoxelFieldFire(fireCubes);
  c.add(fieldFire.mesh);
  onUpdate((dt) => fieldFire.update(dt));
}
