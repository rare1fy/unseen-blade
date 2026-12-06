// 12-05 首领场样板（铸钱场 ly_mint）远景：垫高 9 米的铸钱高台之外，三层燃烧洛阳（纯体素大块面，零光滑火焰/半透明雾，仅 3 次绘制）。
//   近层（台下 6～20 m）：高台深灰石砌崖壁 + 熔铜溢流瀑 + 塌毁宫墙与焦黑屋架
//   中层（22～52 m）：成片里坊与官署屋顶、三四处成片的大火（暗红底→橙中段→金黄小方块逐格上跳、8～12 帧节拍闪、顶上深灰体素烟柱斜升、旁屋檐染橙光）
//   远层（55～100 m）：汉代宫阙、双阙城门楼、城墙剪影，背后一线暗红火天
import * as THREE from 'three';
import { onUpdate } from '../../engine/world';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';

const MINT_VISTA_VS = `
attribute vec3 color;
varying vec3 vCol;
varying vec3 vNrm;
varying vec3 vWorld;
void main() {
  vCol = color;
  vNrm = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// WebGL1 (GLSL ES 1.00) Continuous Atmospheric Perspective + Valley-Foot Fire Haze for Burning Luoyang Vista
// Keeps near/mid voxel ruins as crisp solid backlit silhouettes while melting distant city bases softly into smoky burning air!
const MINT_VISTA_FS = `
precision highp float;
uniform vec3 uCamPos;
uniform vec3 uHazeCol;
uniform vec3 uFootHazeCol;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform float uValleyY;
uniform float uHazeStart;
uniform float uHazeDensity;
uniform float uFootHazeAmt;
varying vec3 vCol;
varying vec3 vNrm;
varying vec3 vWorld;

void main() {
  vec3 n = normalize(vNrm);
  float ndl = max(0.0, dot(n, normalize(uKeyDir)));
  float hemi = n.y * 0.5 + 0.5;
  vec3 lit = vCol * (mix(uAmbGround, uAmbSky, hemi) + uKeyCol * ndl);

  float camDist = length(vWorld - uCamPos);
  // Crisp dark backlit voxel silhouettes in near/midground; far palaces keep strong dark contrast against burning skyline!
  float distHaze = 1.0 - exp(-max(0.0, camDist - uHazeStart) * uHazeDensity);
  distHaze = clamp(distHaze, 0.0, 0.44);

  // Warm valley-foot fire haze strictly hugging the lower burning valley floor (melts building bases, NEVER fogs roofs grey!)
  float hAbove = max(0.0, vWorld.y - uValleyY);
  float footK = exp(-hAbove * 0.34) * smoothstep(26.0, 68.0, camDist) * uFootHazeAmt;
  footK = clamp(footK, 0.0, 0.56);

  vec3 col = mix(lit, uHazeCol, distHaze);
  col = mix(col, uFootHazeCol, footK);
  gl_FragColor = vec4(col, 1.0);
}
`;

function makeMintVistaMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: MINT_VISTA_VS,
    fragmentShader: MINT_VISTA_FS,
    fog: false,
    toneMapped: false,
    uniforms: {
      uCamPos: { value: new THREE.Vector3(0, 8, 16) },
      uHazeCol: { value: new THREE.Vector3(0.095, 0.036, 0.012) },
      uFootHazeCol: { value: new THREE.Vector3(0.26, 0.088, 0.014) },
      uKeyDir: { value: new THREE.Vector3(-0.28, 0.52, -0.80) },
      uKeyCol: { value: new THREE.Vector3(0.46, 0.26, 0.14) },
      uAmbSky: { value: new THREE.Vector3(0.085, 0.098, 0.132) },
      uAmbGround: { value: new THREE.Vector3(0.28, 0.105, 0.022) },
      uValleyY: { value: -9.6 },
      uHazeStart: { value: 44.0 },
      uHazeDensity: { value: 0.0085 },
      uFootHazeAmt: { value: 0.58 },
    },
  });
}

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
  kind: 'base' | 'mid' | 'tip' | 'cinder' | 'smoke' | 'nangong_spark' | 'link_fire';
}

/** Animated pure-voxel block-fire & slanting dark-gray voxel smoke batch (1 draw call, WebGL1-safe, 8–12 frame stepped beat, fog:false so fire stays pure orange-gold!). */
class VoxelCityFire {
  readonly mesh: THREE.Mesh;
  private readonly posAttr: THREE.Float32BufferAttribute;
  private readonly colAttr: THREE.Float32BufferAttribute;
  private readonly cubes: FireCube[];
  private t = 0;
  private lastBeat = -1;
  private collapse = 0;

  setCollapse(p: number) {
    const next = Math.max(0, Math.min(1, p));
    if (Math.abs(next - this.collapse) > 0.002) {
      this.collapse = next;
      this.write(Math.max(0, this.lastBeat) / 6.0);
    }
  }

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

    let activeQuads = 0;
    for (let i = 0; i < this.cubes.length; i++) {
      const q = this.cubes[i];
      let xOff = 0, yOff = 0, hMul = 1, wMul = 1, bright = 0;
      if (q.kind === 'smoke') {
        // Cohesive slanting dark-gray voxel smoke column: stepped blocks rising smoothly without detaching into huge floating blobs!
        const u = ((time * q.speed * 0.22 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 6) / 6;
        yOff = stepU * q.riseH;
        xOff = Math.floor(stepU * 4) * (q.driftX / 4);
        wMul = 0.92 + stepU * 0.22;
        hMul = 0.95 + stepU * 0.14;
        bright = stepU > 0.5 ? 1 : 0;
      } else if (q.kind === 'cinder') {
        // Varied-size, varied-speed golden sparks drifting downwind (+X) as they rise (never lined up in rows!)
        const u = ((time * q.speed * 0.48 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 10) / 10;
        yOff = stepU * q.riseH;
        xOff = stepU * q.driftX * 1.65 + Math.sin(q.phase * 23.0 + stepU * 6.4) * q.driftX * 0.28;
        const fade = stepU > 0.75 ? (1.0 - (stepU - 0.75) * 2.2) : 1.0;
        wMul = Math.max(0.35, fade);
        hMul = wMul;
        bright = stepU < 0.58 ? 1 : 0;
      } else if (q.kind === 'nangong_spark') {
        // Wind-slanted varied embers erupting from the collapsed Nanggong Main Hall roof (ZERO tris rendered in Phase 1!)
        if (this.collapse <= 0.02) continue;
        const u = ((time * q.speed * 0.65 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 11) / 11;
        const surge = Math.min(1, this.collapse * 1.35);
        yOff = stepU * q.riseH * surge;
        // Organic downwind slant (+X) increasing with height + cross-wind curl so sparks never stack in a vertical column!
        xOff = Math.pow(stepU, 1.18) * q.driftX * 2.15 * surge + Math.sin(q.phase * 19.0 + stepU * 5.8) * q.driftX * 0.42;
        const taper = 1.0 - stepU * 0.46;
        wMul = taper * (0.72 + 0.52 * surge);
        hMul = (0.82 + 0.42 * surge) * (1.0 - stepU * 0.34);
        bright = stepU < 0.62 ? 1 : 0;
      } else if (q.kind === 'link_fire') {
        // Bridging fires connecting all 4 burning wards into one roaring sea of fire after Nanggong collapses (ZERO tris in Phase 1!)
        if (this.collapse <= 0.05) continue;
        const grow = Math.min(1, (this.collapse - 0.05) / 0.72);
        const u = ((time * q.speed * 0.55 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 4) / 4;
        yOff = stepU * q.riseH * grow;
        xOff = Math.floor(stepU * 2) * (q.driftX * 0.3);
        wMul = grow * (0.98 - stepU * 0.28);
        hMul = grow * (0.95 - stepU * 0.24);
        bright = stepU > 0.3 ? 1 : 0;
      } else {
        // Quantized upward voxel flame blocks (4 discrete vertical steps per cycle, getting smaller & sparser at the top!)
        const u = ((time * q.speed * 0.55 + q.phase) % 1 + 1) % 1;
        const stepU = Math.floor(u * 4) / 4;
        if (q.kind === 'base') {
          yOff = 0;
          hMul = 0.88 + 0.26 * (stepU < 0.5 ? stepU * 2 : (1 - stepU) * 2);
          wMul = 1.0;
          bright = stepU < 0.5 ? 1 : 0;
        } else if (q.kind === 'mid') {
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 2) * (q.driftX * 0.28);
          hMul = 0.96 - stepU * 0.26;
          wMul = 0.94 - stepU * 0.28;
          bright = stepU > 0.25 ? 1 : 0;
        } else {
          // Top golden tips: visibly smaller & sparser as they hop higher on each beat!
          yOff = stepU * q.riseH;
          xOff = Math.floor(stepU * 3) * (q.driftX * 0.42);
          hMul = 0.90 - stepU * 0.42;
          wMul = 0.86 - stepU * 0.42;
          bright = stepU < 0.72 ? 1 : 0;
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
      activeQuads += 5;
    }
    this.mesh.geometry.setDrawRange(0, activeQuads * 6);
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

  /** Add ONE focused, towering layered voxel fire cluster:
   *  - dark red-orange base blocks (0xb43404 / 0xd24a06)
   *  - mid vivid orange hopping blocks (0xee7406 / 0xff8c0c)
   *  - smaller sparse golden top blocks & rising cinders (0xffb818 / 0xffda44)
   *  - cohesive slanting dark-gray voxel smoke column rising diagonally above the blaze! */
  const addBlazeCluster = (cx: number, cy: number, cz: number, scale: number, sIdx: number, subFlames = 4) => {
    // Glowing coal foundation strictly inside the burning roof hollow
    addG(cx - 2.6 * scale, cy - 0.1, cz - 1.9 * scale, cx + 2.6 * scale, cy + 0.32, cz + 1.9 * scale, 0xcc5c06, 0xf2840c);
    for (let k = 0; k < subFlames; k++) {
      const r0 = hash(seed, sIdx * 17 + k, 31);
      const r1 = hash(seed, sIdx * 23 + k, 47);
      const ox = k === 0 ? 0 : (k === 1 ? -1.55 : k === 2 ? 1.55 : (r0 - 0.5) * 2.2) * scale;
      const oz = k === 0 ? 0 : (k === 3 ? -0.95 : (r1 - 0.5) * 1.1) * scale;
      const sc = k === 0 ? scale * 1.12 : scale * (0.78 + r0 * 0.16);
      const fx = cx + ox, fz = cz + oz;
      const u = 0.76 * sc; // crisp block size: layered base -> mid -> smaller tip!
      // 1) Base tier: wide deep burnt-orange fire base cubes (post-grade H ~20°–24°, zero crimson-pink!)
      fireCubes.push(
        { x: fx, y: cy, z: fz, sx: u * 1.75, sy: u * 1.15, sz: u * 1.65, riseH: 0, driftX: 0, speed: 1.4 + r0 * 0.6, phase: r1, c0: 0xc85806, c1: 0xe06c08, kind: 'base' },
        { x: fx + u * 0.55, y: cy + u * 0.25, z: fz + u * 0.3, sx: u * 1.25, sy: u * 0.95, sz: u * 1.20, riseH: 0, driftX: 0, speed: 1.5 + r1 * 0.5, phase: r0 + 0.3, c0: 0xbc4c06, c1: 0xd86208, kind: 'base' },
      );
      // 2) Mid tier: medium vivid fiery orange cubes stepping upward
      fireCubes.push(
        { x: fx - u * 0.22, y: cy + u * 0.95, z: fz, sx: u * 1.15, sy: u * 1.20, sz: u * 1.10, riseH: u * 1.55, driftX: u * 0.55, speed: 1.6 + r0 * 0.5, phase: r0, c0: 0xf4880c, c1: 0xff9e14, kind: 'mid' },
        { x: fx + u * 0.38, y: cy + u * 0.85, z: fz - u * 0.22, sx: u * 0.92, sy: u * 1.05, sz: u * 0.92, riseH: u * 1.70, driftX: u * 0.65, speed: 1.8 + r1 * 0.5, phase: r1 + 0.45, c0: 0xee7e0a, c1: 0xff9612, kind: 'mid' },
      );
      // 3) Top tier: visibly smaller, sparser bright golden-yellow hopping tongues
      fireCubes.push(
        { x: fx + u * 0.12, y: cy + u * 2.15, z: fz, sx: u * 0.66, sy: u * 0.78, sz: u * 0.66, riseH: u * 1.95, driftX: u * 0.95, speed: 1.9 + r0 * 0.5, phase: r0 * 0.7 + 0.2, c0: 0xffbc1c, c1: 0xffd842, kind: 'tip' },
        { x: fx - u * 0.30, y: cy + u * 1.95, z: fz + u * 0.2, sx: u * 0.48, sy: u * 0.58, sz: u * 0.48, riseH: u * 2.20, driftX: u * 1.05, speed: 2.1 + r1 * 0.4, phase: r1 * 0.9 + 0.6, c0: 0xffc624, c1: 0xffe254, kind: 'tip' },
      );
      // 4) Varied-size, varied-speed wind-slanted rising golden embers above the flames (scattered irregularly!)
      const r2 = hash(seed, sIdx * 41 + k, 89);
      const cinderSz = u * (0.20 + r2 * 0.30);
      fireCubes.push(
        { x: fx + (r2 - 0.35) * u * 1.4, y: cy + u * (2.6 + r0 * 1.1), z: fz + (r1 - 0.5) * u * 0.9, sx: cinderSz, sy: cinderSz, sz: cinderSz, riseH: u * (3.2 + r1 * 3.0), driftX: u * (1.8 + r0 * 1.9), speed: 0.78 + r2 * 1.25, phase: (r1 * 1.7 + r0 * 0.9) % 1, c0: 0xffb820, c1: 0xffe664, kind: 'cinder' },
      );
    }
    // Volumetric fire-lit smoke plumes are rendered smoothly by MintSkySystem (`look/mintSky.ts`) — zero voxel smoke brick plates!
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
    [-18.5, valleyY + 4.4, -33.0, 1.38, 1],  // Cluster 1: Near-west collapsed palace hall blaze
    [-5.8,  valleyY + 5.2, -45.5, 1.72, 2],  // Cluster 2: Central-west roaring ward firestorm
    [12.8,  valleyY + 5.0, -37.5, 1.62, 3],  // Cluster 3: East official quarter conflagration (visible in p1_fight + vista!)
    [26.5,  valleyY + 5.2, -52.5, 1.55, 4],  // Cluster 4: Far-east outer ward blaze
  ];

  // Helper: does a building at (cx, cz) catch warm orange firelight from any of the 4 main blazes?
  const blazeLight = (cx: number, cz: number): { hit: boolean; dx: number; dz: number; k: number } => {
    let bestD = 999, bdx = 0, bdz = 0;
    for (const [bx, , bz, sc] of BLAZES) {
      const d = Math.hypot(cx - bx, cz - bz) / sc;
      if (d < bestD) { bestD = d; bdx = bx - cx; bdz = bz - cz; }
    }
    return { hit: bestD < 8.8, dx: bdx, dz: bdz, k: Math.max(0, 1 - bestD / 8.8) };
  };

  // ================================================================== 1. LAYER 1: NEAR BURNT PALACE RUINS (6–20m north, z = -23..-38)
  const addRuinedHall = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    const y0 = valleyY;
    const fl = blazeLight(cx, cz);
    // Cool charcoal stone plinth & darkened burnt walls (fire-facing roofs get natural lit orange rim on staticMesh — ZERO neon Tron bars!)
    addS(cx - hw - 0.5, y0, cz - hd - 0.5, cx + hw + 0.5, y0 + 1.1, cz + hd + 0.5, 0x30343c, 0x424750);
    const wy = y0 + 1.1;
    const wallLow = fl.hit ? 0x5c2e20 : 0x382a2a;
    const wallHi  = fl.hit ? 0x4c342a : 0x2c2e34;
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
    // Natural firelight-tinted roof eaves ONLY on the side facing a blaze (shaded Lambert, never neon flat bars!)
    if (fl.hit) {
      const rimCol = fl.k > 0.5 ? 0xa84b14 : 0x6e3112;
      if (fl.dx > 0) addS(rx1 + 0.15, wy + h + 0.05, cz - hd - 0.5, rx1 + 0.68, wy + h + 0.90, cz + hd + 0.55, rimCol, rimCol);
      else addS(cx - hw - 0.68, wy + h + 0.05, cz - hd - 0.5, cx - hw - 0.15, wy + h + 0.90, cz + hd + 0.55, rimCol, rimCol);
      if (fl.k > 0.45) addS(cx - hw - 0.5, wy + h + 0.65, cz + hd + 0.2, rx1 + 0.5, wy + h + 0.90, cz + hd + 0.62, rimCol, rimCol);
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
  // Dark slate-charcoal Han city roofs; ONLY roofs immediately adjacent to the 4 major blazes catch shaded burnt-orange firelight!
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
      const wallC = fl.hit ? 0x4c2818 : (ci % 2 === 0 ? 0x242730 : 0x1e2128);
      const roofC = 0x1a1d24;
      const roofTop = fl.hit ? (fl.k > 0.5 ? 0x5c2e16 : 0x3c261c) : 0x252932;
      addS(cx - hw, wardY, cz - hd, cx + hw, wardY + h, cz + hd, wallC, 0x1e2026);
      addS(cx - hw - 0.5, wardY + h, cz - hd - 0.5, cx + hw + 0.5, wardY + h + 0.85, cz + hd + 0.5, roofC, roofTop);
      addS(cx - hw * 0.65, wardY + h + 0.85, cz - hd * 0.6, cx + hw * 0.65, wardY + h + 1.65, cz + hd * 0.6, roofC, fl.hit ? 0x482818 : 0x2b2f38);
      // Shaded warm-orange roof eave edge strictly facing the nearest blaze (no glowing Tron stripes!)
      if (fl.hit && fl.k > 0.25) {
        const rimCol = fl.k > 0.55 ? 0xc45814 : 0x863a10;
        if (fl.dx > 0.4) {
          addS(cx + hw + 0.05, wardY + h + 0.1, cz - hd - 0.45, cx + hw + 0.56, wardY + h + 0.88, cz + hd + 0.52, rimCol, rimCol);
        } else if (fl.dx < -0.4) {
          addS(cx - hw - 0.56, wardY + h + 0.1, cz - hd - 0.45, cx - hw - 0.05, wardY + h + 0.88, cz + hd + 0.52, rimCol, rimCol);
        }
        if (fl.dz > -1.0 && fl.k > 0.48) {
          addS(cx - hw - 0.45, wardY + h + 0.52, cz + hd + 0.15, cx + hw + 0.45, wardY + h + 0.88, cz + hd + 0.54, rimCol, rimCol);
        }
      }
    }
  }

  // Spawn the 4 focused, dramatic conflagration clusters + cohesive slanting dark-gray voxel smoke columns!
  for (const [bx, by, bz, sc, idx] of BLAZES) {
    addBlazeCluster(bx, by, bz, sc, idx, 4);
  }
  // Subtle fiery amber street-glow pools strictly under the 4 blazes (grounds the fires into the city!)
  for (const [bx, , bz, sc] of BLAZES) {
    addG(bx - 4.6 * sc, valleyY + 0.04, bz - 3.2 * sc, bx + 4.6 * sc, valleyY + 0.18, bz + 3.2 * sc, 0x822c06, 0xb04208);
  }

  // ================================================================== 3. LAYER 3: FAR PALACE & GATE-TOWER SILHOUETTES (58–98m north, z = -74..-98)
  // Crisp black Han imperial skyline silhouetted cleanly BELOW the top of the frame against the glowing dark-crimson sky!
  const farY = valleyY - 1.2;
  const silMain = 0x100f14, silTop = 0x18171e, silRim = 0x3c1c10;
  const nangongRoofBoxes: BoxRec[] = [];
  const addRoofBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    nangongRoofBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addSilhouetteTower = (
    cx: number, cz: number, hw: number, hd: number, baseH: number, tiers: Array<[number, number]>,
    detachFromTier = -1, pivotY = 0,
  ) => {
    let y = farY;
    addS(cx - hw - 1.5, y, cz - hd - 1.2, cx + hw + 1.5, y + baseH, cz + hd + 1.2, silMain, silRim);
    y += baseH;
    let w = hw, d = hd;
    for (let i = 0; i < tiers.length; i++) {
      const [wallH, roofH] = tiers[i];
      const detached = detachFromTier >= 0 && i >= detachFromTier;
      const push = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
        if (detached) addRoofBox(x0 - cx, y0 - pivotY, z0 - cz, x1 - cx, y1 - pivotY, z1 - cz, col, topCol);
        else addS(x0, y0, z0, x1, y1, z1, col, topCol);
      };
      push(cx - w, y, cz - d, cx + w, y + wallH, cz + d, silMain, silTop);
      if (i === 0) push(cx - w * 0.72, y + 0.3, cz + d, cx + w * 0.72, y + wallH * 0.4, cz + d + 0.25, silRim, silRim);
      y += wallH;
      push(cx - w - 2.8, y, cz - d - 1.8, cx + w + 2.8, y + roofH * 0.52, cz + d + 1.8, silMain, silTop);
      push(cx - w - 1.0, y + roofH * 0.52, cz - d - 0.7, cx + w + 1.0, y + roofH, cz + d + 0.7, silMain, silTop);
      y += roofH;
      w = Math.max(2.6, w * 0.72);
      d = Math.max(2.0, d * 0.75);
    }
    const pushTop = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
      if (detachFromTier >= 0) addRoofBox(x0 - cx, y0 - pivotY, z0 - cz, x1 - cx, y1 - pivotY, z1 - cz, col, topCol);
      else addS(x0, y0, z0, x1, y1, z1, col, topCol);
    };
    pushTop(cx - w - 0.8, y, cz - 0.5, cx + w + 0.8, y + 0.7, cz + 0.5, silMain, silTop);
    pushTop(cx - w - 0.8, y + 0.7, cz - 0.5, cx - w + 0.6, y + 1.7, cz + 0.5, silMain, silTop);
    pushTop(cx + w - 0.6, y + 0.7, cz - 0.5, cx + w + 0.8, y + 1.7, cz + 0.5, silMain, silTop);
  };

  // Nanggong Main Hall (x = 0, z = -84): upper two roof tiers detach & collapse into flames during the Phase-2 setpiece!
  const nangongPivotY = farY + 4.6 + 3.4 + 1.9;
  addSilhouetteTower(0, -84, 13.5, 5.2, 4.6, [[3.4, 1.9], [2.8, 1.8], [2.2, 1.6]], 1, nangongPivotY);
  addSilhouetteTower(-33, -78, 6.8, 4.4, 4.2, [[3.4, 1.8], [2.6, 1.6]]);
  addSilhouetteTower(33, -78, 6.8, 4.4, 4.2, [[3.4, 1.8], [2.6, 1.6]]);
  addS(-95, farY, -90, 95, farY + 6.4, -86, silMain, silTop);
  for (let mx = -88; mx <= 88; mx += 3.8) {
    addS(mx - 0.9, farY + 6.4, -89.6, mx + 0.9, farY + 7.6, -86.4, silMain, silTop);
  }
  addSilhouetteTower(-58, -84, 6.2, 4.2, 4.0, [[3.2, 1.7], [2.4, 1.5]]);
  addSilhouetteTower(58, -84, 6.2, 4.2, 4.0, [[3.2, 1.7], [2.4, 1.5]]);

  // Post-collapse Nanggong wind-slanted embers (varied sizes, speeds & organic scatter — zero aligned rows!)
  for (let k = 0; k < 24; k++) {
    const r0 = hash(seed, k * 13 + 7, 101);
    const r1 = hash(seed, k * 19 + 3, 137);
    const r2 = hash(seed, k * 29 + 11, 173);
    const isCore = k < 7;
    const spSz = isCore ? (1.8 + r2 * 1.6) : (0.42 + r2 * r2 * 1.25);
    fireCubes.push({
      x: (r0 - 0.45) * (isCore ? 6.4 : 13.5),
      y: farY + 6.8 + (isCore ? r2 * 1.5 : r1 * 4.5),
      z: -83.0 + (r1 - 0.5) * 5.2,
      sx: spSz,
      sy: spSz * (isCore ? 1.12 : (0.85 + r0 * 0.35)),
      sz: spSz * 0.90,
      riseH: isCore ? (11.0 + r0 * 6.0) : (18.0 + r1 * 18.0),
      driftX: isCore ? (2.2 + r2 * 1.6) : (4.5 + r0 * 5.2),
      speed: isCore ? (1.1 + r0 * 0.8) : (0.68 + r2 * 1.45),
      phase: (r2 * 1.37 + r1 * 0.83) % 1,
      c0: isCore ? 0xe8640c : 0xffaa1c,
      c1: isCore ? 0xffa820 : 0xffe460,
      kind: 'nangong_spark',
    });
  }
  // Bridging fires linking the 4 separate blazes into one continuous roaring sea of fire across Luoyang!
  const LINK_SITES: ReadonlyArray<readonly [number, number, number, number]> = [
    [-12.2, valleyY + 4.8, -39.5, 1.45],
    [3.2,   valleyY + 5.0, -41.5, 1.65],
    [19.5,  valleyY + 5.0, -45.0, 1.50],
    [-25.5, valleyY + 4.6, -42.0, 1.35],
    [-1.0,  valleyY + 5.4, -56.0, 1.80],
    [9.5,   valleyY + 5.2, -54.0, 1.65],
    [-14.5, valleyY + 5.2, -55.0, 1.55],
  ];
  for (let li = 0; li < LINK_SITES.length; li++) {
    const [lx, ly, lz, lsc] = LINK_SITES[li];
    for (let k = 0; k < 4; k++) {
      const r0 = hash(seed, li * 29 + k, 211);
      const r1 = hash(seed, li * 37 + k, 223);
      const u = 0.85 * lsc;
      fireCubes.push({
        x: lx + (k - 1.5) * 1.45 * lsc,
        y: ly + (k % 2) * 0.75 * lsc,
        z: lz + (r0 - 0.5) * 2.2,
        sx: u * (k < 2 ? 1.55 : 0.95),
        sy: u * (k < 2 ? 1.35 : 0.95),
        sz: u * 1.35,
        riseH: u * (k < 2 ? 1.85 : 2.65),
        driftX: u * 0.9,
        speed: 1.55 + r1 * 0.55,
        phase: r0 + k * 0.22,
        c0: k < 2 ? 0xdc5e08 : 0xff9e18,
        c1: k < 2 ? 0xff8c12 : 0xffd844,
        kind: 'link_fire',
      });
    }
  }

  // Restrained distant orange-amber horizon rim behind the mid wards (backlights silhouettes cleanly)
  addG(-88, farY + 0.2, -74.2, 88, farY + 2.8, -72.6, 0x9c3c08, 0xc8520a);

  // ================================================================== Build & Attach (4 lightweight meshes!)
  const vistaMat = makeMintVistaMat();
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, vistaMat);
  staticMesh.name = 'mintVistaCity';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const roofGeo = packBoxes(nangongRoofBoxes, true);
  const nangongRoof = new THREE.Mesh(roofGeo, vistaMat);
  nangongRoof.name = 'mintVistaNangongRoof';
  nangongRoof.position.set(0, nangongPivotY, -84);
  nangongRoof.castShadow = false;
  nangongRoof.receiveShadow = false;
  nangongRoof.frustumCulled = false;
  c.add(nangongRoof);

  const glowGeo = packBoxes(glowBoxes, false);
  const glowMesh = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
  glowMesh.name = 'mintVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);

  const cityFire = new VoxelCityFire(fireCubes);
  c.add(cityFire.mesh);
  onUpdate((dt) => cityFire.update(dt));

  activeVista = {
    nangongRoof,
    pivotY: nangongPivotY,
    cityFire,
    vistaMat,
  };
}

let activeVista: {
  nangongRoof: THREE.Mesh;
  pivotY: number;
  cityFire: VoxelCityFire;
  vistaMat: THREE.ShaderMaterial;
} | null = null;

/** Synchronize burning-Luoyang vista continuous atmospheric perspective & valley fire haze with stage progression. */
export function updateMintVistaAtmos(camPos: THREE.Vector3, fireHeat: number, nangongSurge: number) {
  if (!activeVista) return;
  const u = activeVista.vistaMat.uniforms;
  const h = Math.max(0, Math.min(1, fireHeat));
  const s = Math.max(0, Math.min(1, nangongSurge));
  (u.uCamPos.value as THREE.Vector3).copy(camPos);
  // Cool dark charcoal air in P1 -> richer fiery ember haze as molten copper & Nanggong flare up
  (u.uHazeCol.value as THREE.Vector3).set(
    0.036 + h * 0.034 + s * 0.026,
    0.018 + h * 0.012 + s * 0.010,
    0.016 - h * 0.006,
  );
  (u.uFootHazeCol.value as THREE.Vector3).set(
    0.18 + h * 0.14 + s * 0.12,
    0.056 + h * 0.048 + s * 0.036,
    0.008 + h * 0.004,
  );
  (u.uAmbGround.value as THREE.Vector3).set(
    0.18 + h * 0.16 + s * 0.10,
    0.068 + h * 0.056 + s * 0.038,
    0.016,
  );
  u.uFootHazeAmt.value = 0.40 + h * 0.18 + s * 0.12;
}

/** Drive the Phase-2 mid-setpiece distant Luoyang Nanggong Palace roof collapse (0 = intact, 1 = roof fallen + spark pillar + linked fires). */
export function setMintVistaCollapse(progress: number) {
  if (!activeVista) return;
  const p = Math.max(0, Math.min(1, progress));
  const e = p * p * (3 - 2 * p);
  const drop = p * p * 8.6;
  activeVista.nangongRoof.position.set(e * 1.4, activeVista.pivotY - drop, -84 + e * 0.9);
  activeVista.nangongRoof.rotation.set(e * 0.22, e * 0.06, -e * 0.24);
  activeVista.nangongRoof.visible = p < 0.995;
  activeVista.cityFire.setCollapse(p);
}
