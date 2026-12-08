// 黄巾破庙（hj_boss_temple）第二版三层视差远景与壮观麦田火海（WebGL1 / ES2015 兼容）：
//   三层独立命名的 THREE.Group，供 TempleSetpiece 垂直升降跟拍按不同速率反向移动，呈现真实高度视差：
//   1. 近层 `templeVistaNear`（1.00× 速率）：环绕石台的外围大地、6.8 m 破庙悬崖护坡、断石阶、被剪断的外围高墙体、崖脚小农舍
//   2. 中层 `templeVistaMid`（0.72× 速率）：一直铺到天边（z = -22..-145m, x = ±135m）的辽阔起伏麦田海（大片金黄 + 大片焦黑 + 五道错落推进火线基床）、
//      十余处作为尺度参照的小村舍 / 小望楼 / 小风车（有的在烧、有的已塌）、中景丘陵与深色林带（分级色阶隔开，零雾面片）
//   3. 远层 `templeVistaFar`（0.36× 速率）：天边宏阔的阶梯山影剪影、远方火线红橙横带与被火海映红的低空云带
import * as THREE from 'three';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { TEMPLE_VILLAGE_SITES, riverCenterX, riverHalfWidth } from '../../act/fireSeaSim';

export interface TempleFireLineSpec {
  z: number;
  y: number;
  xMin: number;
  xMax: number;
  step: number;
  hMin: number;
  hMax: number;
  w: number;
  d: number;
  n: number;
  wavePhase: number;
  /** Advance direction along Z (+1 south toward temple, -1 north away) */
  advanceDir: 1 | -1;
}

export const TEMPLE_VALLEY_Y = -6.8;

/** Seven staggered multi-zone fire fronts across the vast wheatfield sea (different locations, widths & curved angles so 190m aerial view reads as a living wildfire map!). */
export const TEMPLE_FIRE_LINES: ReadonlyArray<TempleFireLineSpec> = [
  { z: -31.5, y: TEMPLE_VALLEY_Y + 0.34, xMin: -72, xMax:  38, step: 4.4, hMin: 2.8, hMax: 4.2, w: 3.8, d: 1.3, n: 11, wavePhase: 0.4, advanceDir: 1 },
  { z: -46.0, y: TEMPLE_VALLEY_Y + 0.24, xMin: -44, xMax:  92, step: 5.0, hMin: 3.2, hMax: 4.8, w: 4.4, d: 1.4, n: 10, wavePhase: 2.1, advanceDir: -1 },
  { z: -64.0, y: TEMPLE_VALLEY_Y + 0.14, xMin: -124, xMax:  54, step: 6.0, hMin: 3.8, hMax: 5.6, w: 5.2, d: 1.6, n: 9, wavePhase: 3.7, advanceDir: 1 },
  { z: -84.0, y: TEMPLE_VALLEY_Y + 0.06, xMin: -68, xMax: 144, step: 7.2, hMin: 4.4, hMax: 6.2, w: 5.8, d: 1.8, n: 9, wavePhase: 5.1, advanceDir: -1 },
  { z: -108.0, y: TEMPLE_VALLEY_Y + 0.00, xMin: -162, xMax: 148, step: 8.6, hMin: 4.8, hMax: 6.8, w: 6.6, d: 2.0, n: 8, wavePhase: 1.4, advanceDir: 1 },
  { z: -138.0, y: TEMPLE_VALLEY_Y - 0.06, xMin: -186, xMax: 186, step: 10.5, hMin: 5.2, hMax: 7.2, w: 7.4, d: 2.2, n: 7, wavePhase: 4.2, advanceDir: -1 },
  { z: -172.0, y: TEMPLE_VALLEY_Y - 0.12, xMin: -204, xMax: 204, step: 12.5, hMin: 5.4, hMax: 7.5, w: 8.0, d: 2.4, n: 7, wavePhase: 2.6, advanceDir: 1 },
];

export function fireLineZ(line: TempleFireLineSpec, x: number): number {
  // Organic sweeping curved & jagged orthogonal fire front (never a ruler-straight horizontal fence!)
  const tilt = (x - (line.xMin + line.xMax) * 0.5) * (line.advanceDir * 0.14);
  const bend = Math.sin(x * 0.062 + line.wavePhase) * 3.8 + Math.cos(x * 0.031 - line.wavePhase * 1.4) * 2.4;
  return line.z + Math.round((tilt + bend) / 0.85) * 0.85;
}

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();

// Natural warm-muted base toning only (distance atmospheric perspective & foot mist are computed continuously per-pixel in TEMPLE_VISTA_FS!)
function gradeTier(hex: number, _t: number, _far = false): number {
  return hex;
}

const TEMPLE_VISTA_VS = `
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

// WebGL1 (GLSL ES 1.00) Voxel Vista with Continuous Atmospheric Perspective + Soft Valley Foot Mist
// Voxels stay crisp brick blocks; air between camera and distant hills/villages fades smoothly & continuously!
const TEMPLE_VISTA_FS = `
precision highp float;

uniform vec3 uCamPos;
uniform vec3 uHazeCol;
uniform vec3 uFootMistCol;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform float uValleyY;
uniform float uHazeStart;
uniform float uHazeDensity;
uniform float uFootMistAmt;

varying vec3 vCol;
varying vec3 vNrm;
varying vec3 vWorld;

void main() {
  vec3 n = normalize(vNrm);
  float ndl = max(0.0, dot(n, normalize(uKeyDir)));
  float hemi = n.y * 0.5 + 0.5;
  vec3 lit = vCol * (mix(uAmbGround, uAmbSky, hemi) + uKeyCol * ndl);

  float camDist = length(vWorld - uCamPos);
  // Crisp solid backlit brick silhouettes in near/midground; far horizon dissolves smoothly into night air (ZERO half-fogged grey cutout blocks!)
  float distHaze = 1.0 - exp(-max(0.0, camDist - uHazeStart) * uHazeDensity);
  distHaze = clamp(distHaze, 0.0, 0.98);

  // Soft valley / mountain-foot mist veil (melts hard bases of distant hamlets into glowing valley air, tapering cleanly out before far horizon!)
  float heightAboveValley = max(0.0, vWorld.y - uValleyY);
  float footFactor = exp(-heightAboveValley * 0.165) * smoothstep(38.0, 118.0, camDist) * (1.0 - smoothstep(130.0, 210.0, camDist)) * uFootMistAmt;
  footFactor = clamp(footFactor, 0.0, 0.72);

  vec3 col = mix(lit, uHazeCol, distHaze);
  col = mix(col, uFootMistCol, footFactor);

  gl_FragColor = vec4(col, 1.0);
}
`;

export interface TempleVistaAtmos {
  hazeCol: [number, number, number];
  footMistCol: [number, number, number];
  valleyY: number;
  hazeDensity: number;
  footMistAmt: number;
  keyCol: [number, number, number];
  ambSky: [number, number, number];
  ambGround: [number, number, number];
}

function makeTempleVistaMat(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: TEMPLE_VISTA_VS,
    fragmentShader: TEMPLE_VISTA_FS,
    fog: false,
    toneMapped: false,
    uniforms: {
      uCamPos: { value: new THREE.Vector3(0, 6, 16) },
      uHazeCol: { value: new THREE.Vector3(0.072, 0.036, 0.014) },
      uFootMistCol: { value: new THREE.Vector3(0.235, 0.096, 0.018) },
      uKeyDir: { value: new THREE.Vector3(-0.36, 0.62, -0.70) },
      uKeyCol: { value: new THREE.Vector3(0.54, 0.36, 0.20) },
      uAmbSky: { value: new THREE.Vector3(0.068, 0.074, 0.092) },
      uAmbGround: { value: new THREE.Vector3(0.24, 0.095, 0.020) },
      uValleyY: { value: TEMPLE_VALLEY_Y },
      uHazeStart: { value: 26.0 },
      uHazeDensity: { value: 0.0082 },
      uFootMistAmt: { value: 0.68 },
    },
  });
  mat.userData.isTempleVistaAtmos = true;
  return mat;
}

/** Update continuous atmospheric perspective & valley foot-mist uniforms on all templeVista* groups. */
export function updateTempleVistaAtmos(
  groups: ReadonlyArray<THREE.Object3D | null>,
  camPos: THREE.Vector3,
  atmos: TempleVistaAtmos,
) {
  for (const g of groups) {
    if (!g) continue;
    g.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = o.material as THREE.ShaderMaterial | undefined;
      if (!mat?.userData?.isTempleVistaAtmos) return;
      const u = mat.uniforms;
      (u.uCamPos.value as THREE.Vector3).copy(camPos);
      (u.uHazeCol.value as THREE.Vector3).set(atmos.hazeCol[0], atmos.hazeCol[1], atmos.hazeCol[2]);
      (u.uFootMistCol.value as THREE.Vector3).set(atmos.footMistCol[0], atmos.footMistCol[1], atmos.footMistCol[2]);
      (u.uKeyCol.value as THREE.Vector3).set(atmos.keyCol[0], atmos.keyCol[1], atmos.keyCol[2]);
      (u.uAmbSky.value as THREE.Vector3).set(atmos.ambSky[0], atmos.ambSky[1], atmos.ambSky[2]);
      (u.uAmbGround.value as THREE.Vector3).set(atmos.ambGround[0], atmos.ambGround[1], atmos.ambGround[2]);
      u.uValleyY.value = atmos.valleyY;
      u.uHazeDensity.value = atmos.hazeDensity;
      u.uFootMistAmt.value = atmos.footMistAmt;
    });
  }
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
    const mTop = shadeFaces ? 1.10 : 1.0;
    const mS = shadeFaces ? 0.94 : 1.0;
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

function buildLayerGroup(name: string, staticBoxes: BoxRec[], glowBoxes: BoxRec[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (staticBoxes.length) {
    const m = new THREE.Mesh(
      packBoxes(staticBoxes, true),
      makeTempleVistaMat(),
    );
    m.name = `${name}_land`;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    g.add(m);
  }
  if (glowBoxes.length) {
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
    // True HDR pinpoint brightness (>2.0 linear) so village windows, watchtower lanterns & bridge lamps render crisp bokeh discs & warm halation!
    glowMat.color.setRGB(2.85, 2.05, 1.05);
    const m = new THREE.Mesh(
      packBoxes(glowBoxes, false),
      glowMat,
    );
    m.name = `${name}_glow`;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}

/** Build the 3-tier parallax grand vista for `hj_boss_temple` (Near bluff + Mid riverside landmarks + Far mountains). */
export function buildTempleVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.56;
  const valleyY = TEMPLE_VALLEY_Y;

  // Cut out the engine's default ground plane across the entire outer valley so nothing clips through!
  c.earthHole?.(-240, -260, 240, PLAY.z1 + 88);

  const nearS: BoxRec[] = [], nearG: BoxRec[] = [];
  const midS: BoxRec[] = [], midG: BoxRec[] = [];
  const farS: BoxRec[] = [], farG: BoxRec[] = [];

  const pushTo = (arr: BoxRec[]) => (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    arr.push({
      x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1),
      x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1),
      col, topCol,
    });
  };
  const addNS = pushTo(nearS), addNG = pushTo(nearG);
  const addMS = pushTo(midS),  addMG = pushTo(midG);
  const addFS = pushTo(farS),  addFG = pushTo(farG);

  // ================================================================== LAYER 1: NEAR GROUND (1.0× descent speed!)
  // 1a. Outer earth apron surrounding W, E, S sides of the stone terrace (clean rectangular socket for the rising pillar!)
  const px0 = PLAY.x0 - 0.72, px1 = PLAY.x1 + 0.72;
  const pz1 = PLAY.z1 + 0.86;
  // West, East, and South compact stepped hilltop bluff around the temple terrace (replaces giant flat brown slab so golden wheatfields & wildfire lines wrap organically around the hill!)
  const hillW = px0 - 9.2, hillE = px1 + 9.2, hillS = pz1 + 7.2;
  addNS(hillW, valleyY, zEdge - 0.2, px0, -0.08, hillS, 0x564738, 0x675645);
  addNS(px1,   valleyY, zEdge - 0.2, hillE, -0.08, hillS, 0x564738, 0x675645);
  addNS(px0,   valleyY, pz1,         px1, -0.08, hillS, 0x564738, 0x675645);
  // Natural stepped earthen/rocky hillside terraces tapering down into the wheatfield valley on West, East & South flanks
  addNS(hillW - 4.2, valleyY, zEdge + 0.8, hillW, -2.5, hillS + 2.4, 0x4b3d30, 0x5b4a3a);
  addNS(hillW - 8.4, valleyY, zEdge + 2.2, hillW - 4.2, -4.8, hillS + 4.8, 0x3e3227, 0x4d3e30);
  addNS(hillE, valleyY, zEdge + 0.8, hillE + 4.2, -2.5, hillS + 2.4, 0x4b3d30, 0x5b4a3a);
  addNS(hillE + 4.2, valleyY, zEdge + 2.2, hillE + 8.4, -4.8, hillS + 4.8, 0x3e3227, 0x4d3e30);
  addNS(hillW - 2.0, valleyY, hillS, hillE + 2.0, -2.6, hillS + 4.4, 0x4b3d30, 0x5b4a3a);
  addNS(hillW - 5.5, valleyY, hillS + 4.4, hillE + 5.5, -4.9, hillS + 8.8, 0x3e3227, 0x4d3e30);
  // Broken cliff socket collar right around the stone terrace perimeter (visible sheared earth crater as terrace rises!)
  addNS(px0 - 1.8, -4.5, zEdge - 0.4, px0, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  addNS(px1, -4.5, zEdge - 0.4, px1 + 1.8, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  addNS(px0, -4.5, pz1, px1, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  // Sheared outer temple courtyard precinct walls & South Mountain Gate (山门) sitting on nearLayer outside the stone socket!
  // Kept below y=2.9m at z=pz1+2.2 so Phase-1 battle cam looks cleanly over them, while Liftoff (z=44) shows the south wall & gate torn away below the rising rock cliff!
  addNS(px1 + 1.4, -0.08, -14.0, px1 + 3.0, 2.35, -3.5, 0x625a4e, 0x7a7164);
  addNS(px1 + 1.2, 2.35, -14.2, px1 + 3.2, 2.75, -3.3, 0x4a5568, 0x64728a);
  addNS(px1 + 1.4, -0.08, 2.5, px1 + 3.0, 1.85, 12.2, 0x5c5346, 0x72695b);
  addNS(px0 - 3.0, -0.08, -12.0, px0 - 1.4, 2.25, 11.5, 0x5e5548, 0x766c5e);
  addNS(px0 - 3.2, 2.25, -12.2, px0 - 1.2, 2.65, 11.7, 0x4a5568, 0x64728a);
  // Sheared South Precinct Wall (west & east wings) + tile coping
  addNS(-15.5, -0.08, pz1 + 1.3, -4.6, 2.10, pz1 + 2.7, 0x8f826f, 0xa89b86);
  addNS(-15.7,  2.10, pz1 + 1.1, -4.4, 2.52, pz1 + 2.9, 0x4a5568, 0x64728a);
  addNS(  4.6, -0.08, pz1 + 1.3, 15.5, 1.95, pz1 + 2.7, 0x8a7d6a, 0xa29580);
  addNS(  4.4,  1.95, pz1 + 1.1, 15.7, 2.38, pz1 + 2.9, 0x4a5568, 0x64728a);
  // Sheared South Mountain Gate (山门) flanking twin Han gate piers & broken eave caps
  for (const gx of [-4.2, 4.2]) {
    addNS(gx - 1.25, -0.08, pz1 + 0.9, gx + 1.25, 2.65, pz1 + 3.2, 0x9c8e78, 0xb5a78f);
    addNS(gx - 1.45,  2.65, pz1 + 0.7, gx + 1.45, 3.05, pz1 + 3.4, 0x6b4a35, 0x855d42);
    addNS(gx - 1.65,  3.05, pz1 + 0.5, gx + 1.65, 3.48, pz1 + 3.6, 0x4a5568, 0x68758c);
  }
  // Broken timber lintel beam sheared across the west gate pier
  addNS(-4.8, 2.45, pz1 + 1.5, -0.8, 2.85, pz1 + 2.5, 0x6b4a35, 0x855d42);
  // Glowing cracked fissure glow right inside the torn socket lip (restrained amber-ember)
  addNG(px0 - 0.8, -0.12, zEdge - 0.2, px0 + 0.2, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);
  addNG(px1 - 0.2, -0.12, zEdge - 0.2, px1 + 0.8, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);
  addNG(px0 - 0.2, -0.12, pz1 - 0.2, px1 + 0.2, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);

  // 1b. Heavy weathered Han stone & rammed-earth bluff cliff wall dropping 6.8m down to the wheatfield valley (compact hilltop span, zero 120m flat ruler-wall!)
  addNS(hillW, valleyY, zEdge - 1.6, hillE, -0.10, zEdge + 0.35, 0x5c5346, 0x766c5c);
  addNS(hillW - 3.6, valleyY, zEdge - 3.1, hillE + 3.6, -3.3, zEdge - 1.6, 0x4b4338, 0x615749);
  for (let bx = -20; bx <= 20; bx += 6.0) {
    addNS(bx - 0.85, valleyY, zEdge - 3.5, bx + 0.85, -0.35, zEdge - 1.5, 0x685f52, 0x7e7464);
    addNS(bx - 1.15, valleyY, zEdge - 4.2, bx + 1.15, -3.7,  zEdge - 3.2, 0x4e463a, 0x62594b);
  }
  // Broken rear temple stone staircase descending into the valley
  for (let step = 0; step < 6; step++) {
    const sy1 = -0.5 - step * 1.05;
    const sz0 = zEdge - 1.6 - step * 1.15;
    addNS(-3.2, valleyY, sz0, 3.2, sy1, sz0 + 1.35, 0x655f55, 0x7c7569);
  }

  // 1c. Upper sheared compound walls (sit flush on top of the static knee-high terrace stubs in Phase 1, then drop cleanly with nearLayer!)
  // West & East outer backing brick walls (y = 0.77..2.15m)
  addNS(PLAY.x0 + 0.05, 0.77, PLAY.z0 + 2.2, PLAY.x0 + 0.62, 2.08, PLAY.z1 - 4.0, 0x625a4e, 0x7a7164);
  addNS(PLAY.x1 - 0.62, 0.77, PLAY.z0 + 2.2, PLAY.x1 - 0.05, 2.08, PLAY.z1 - 4.0, 0x625a4e, 0x7a7164);
  // Tile coping strips along the sheared upper walls
  addNS(PLAY.x0 - 0.08, 2.08, PLAY.z0 + 2.2, PLAY.x0 + 0.74, 2.26, PLAY.z1 - 4.0, 0x3b3a3e, 0x4e4d52);
  addNS(PLAY.x1 - 0.74, 2.08, PLAY.z0 + 2.2, PLAY.x1 + 0.08, 2.26, PLAY.z1 - 4.0, 0x3b3a3e, 0x4e4d52);

  // 1d. Small peasant cottages (lit lantern windows / burning / collapsed) for monumental scale!
  const addSmallCottage = (
    destS: typeof addNS, destG: typeof addNG,
    cx: number, y0: number, cz: number, hw: number, hd: number, h: number,
    state: 'lit' | 'burning' | 'collapsed', haze: number,
  ) => {
    const wallC = gradeTier(state === 'lit' ? 0x625240 : 0x2e231d, haze);
    const roofC = gradeTier(state === 'lit' ? 0x424858 : 0x221b19, haze);
    const rimC  = gradeTier(0x88421c, haze);
    if (state === 'collapsed') {
      destS(cx - hw, y0, cz - hd, cx + hw * 0.4, y0 + h * 0.52, cz - hd + 0.5, wallC, roofC);
      destS(cx - hw, y0, cz - hd, cx - hw + 0.5, y0 + h * 0.42, cz + hd * 0.5, wallC, roofC);
      destS(cx - hw * 0.3, y0, cz - hd * 0.4, cx + hw, y0 + h * 0.30, cz + hd, roofC, wallC);
      destG(cx - hw * 0.2, y0 + 0.08, cz - hd * 0.2, cx + hw * 0.6, y0 + 0.34, cz + hd * 0.4, 0xc2452e, 0xf08a3c);
      return;
    }
    destS(cx - hw, y0, cz - hd, cx + hw, y0 + h, cz + hd, wallC, wallC);
    destS(cx - hw - 0.3, y0 + h, cz - hd - 0.3, cx + hw + 0.3, y0 + h + 0.42, cz + hd + 0.3, roofC, state === 'burning' ? rimC : roofC);
    destS(cx - hw * 0.55, y0 + h + 0.42, cz - hd * 0.55, cx + hw * 0.55, y0 + h + 0.76, cz + hd * 0.55, roofC, roofC);
    if (state === 'burning') {
      destG(cx - hw * 0.5, y0 + h + 0.32, cz - hd * 0.3, cx + hw * 0.4, y0 + h + 0.88, cz + hd * 0.3, 0xe87830, 0xffd27a);
      destG(cx - hw * 0.3, y0 + 0.25, cz + hd - 0.05, cx + hw * 0.3, y0 + h * 0.62, cz + hd + 0.14, 0xc8482c, 0xf08a3c);
    } else {
      // Warm cozy lantern-lit cottage windows & doorway (human scale reference in the dark valley!)
      destG(cx - hw * 0.55, y0 + h * 0.32, cz + hd - 0.04, cx - hw * 0.18, y0 + h * 0.68, cz + hd + 0.12, 0xe69838, 0xffdc80);
      destG(cx + hw * 0.18, y0 + h * 0.32, cz + hd - 0.04, cx + hw * 0.55, y0 + h * 0.68, cz + hd + 0.12, 0xe69838, 0xffdc80);
      destG(cx - hw * 0.18, y0 + 0.12, cz + hd - 0.04, cx + hw * 0.18, y0 + h * 0.52, cz + hd + 0.10, 0xd47e2c, 0xf5b856);
    }
  };
  const addSmallTree = (
    destS: typeof addNS,
    tx: number, y0: number, tz: number, h: number, seedN: number,
  ) => {
    const trunkC = 0x3b281c;
    const leafDark = (seedN & 1) ? 0x1b2d20 : 0x223626;
    const leafTop  = (seedN & 1) ? 0x2a4430 : 0x314e36;
    const trunkH = h * 0.34;
    const r1 = h * 0.30;
    const r2 = h * 0.21;
    const r3 = h * 0.12;
    destS(tx - 0.22, y0, tz - 0.22, tx + 0.22, y0 + trunkH, tz + 0.22, trunkC, trunkC);
    destS(tx - r1, y0 + trunkH, tz - r1, tx + r1, y0 + trunkH + h * 0.28, tz + r1, leafDark, leafTop);
    destS(tx - r2, y0 + trunkH + h * 0.28, tz - r2, tx + r2, y0 + trunkH + h * 0.52, tz + r2, leafDark, leafTop);
    destS(tx - r3, y0 + trunkH + h * 0.52, tz - r3, tx + r3, y0 + h, tz + r3, leafTop, leafTop);
  };
  addSmallCottage(addNS, addNG, -28.0, valleyY + 0.15, -24.5, 1.9, 1.3, 1.5, 'burning', 0);
  addSmallCottage(addNS, addNG,  29.0, valleyY + 0.15, -25.2, 2.0, 1.3, 1.5, 'collapsed', 0);
  addSmallCottage(addNS, addNG, -36.5, valleyY + 0.15, -27.5, 1.8, 1.2, 1.4, 'lit', 0.04);
  // West valley flank cottages & trees revealed below the compact hilltop bluff in height shots
  addSmallCottage(addNS, addNG, -38.5, valleyY + 0.15, -10.5, 1.8, 1.2, 1.4, 'lit', 0.02);
  addSmallCottage(addNS, addNG, -48.0, valleyY + 0.15,  -4.0, 1.9, 1.3, 1.5, 'burning', 0.04);
  addSmallCottage(addNS, addNG, -56.0, valleyY + 0.15, -14.5, 1.8, 1.2, 1.4, 'lit', 0.06);
  // Temple bluff & courtyard perimeter cypress/pine trees (crisp real-scale trees visible during liftoff & height shots!)
  const nearTrees: ReadonlyArray<readonly [number, number, number, number]> = [
    [-19.5, -0.08, -11.5, 4.4], [-22.4, -0.08, -8.2, 3.8], [-17.4, -0.08, -12.0, 4.1],
    [-16.2, -0.08,  -6.0, 3.7], [-21.0, -0.08, -3.5, 4.2], [-18.5, -0.08,  1.2, 3.9],
    [-25.8, -2.50, -10.0, 4.0], [-26.4, -2.50, -4.2, 3.8], [-30.2, -4.80, -7.8, 3.9],
    [ 19.2, -0.08, -11.2, 4.3], [ 22.2, -0.08, -7.8, 3.9], [-24.5, valleyY + 0.15, -20.5, 3.8],
    [-18.8, valleyY + 0.15, -23.0, 4.2], [-14.2, valleyY + 0.15, -26.5, 3.6], [ -9.5, valleyY + 0.15, -24.0, 4.0],
    [ 16.5, valleyY + 0.15, -23.5, 3.9], [ 21.8, valleyY + 0.15, -21.0, 4.2],
    [-34.5, valleyY + 0.15, -13.0, 3.9], [-42.5, valleyY + 0.15,  -6.5, 4.1], [-51.0, valleyY + 0.15, -11.0, 3.7],
    [-35.0, valleyY + 0.15,   2.5, 3.8], [-46.5, valleyY + 0.15,   5.0, 4.0],
  ];
  for (let ti = 0; ti < nearTrees.length; ti++) {
    const [tx, ty, tz, th] = nearTrees[ti];
    addSmallTree(addNS, tx, ty, tz, th, ti);
  }
  // Crisp pinpoint lantern & floating ember dots behind the hall & along the valley edge (distinct single-point HDR highlights for octagonal bokeh!)
  const bluffLanterns: ReadonlyArray<readonly [number, number, number]> = [
    [-16.5, valleyY + 2.6, -24.0],
    [ -9.2, valleyY + 3.4, -29.5],
    [ -2.4, valleyY + 2.2, -33.0],
    [  5.8, valleyY + 3.0, -28.5],
    [ 13.4, valleyY + 2.4, -32.0],
    [ 20.5, valleyY + 2.8, -26.5],
    [-21.0, valleyY + 2.2, -36.0],
    [  0.8, valleyY + 1.8, -42.5],
    [ 10.5, valleyY + 2.2, -45.0],
    [-13.0, valleyY + 2.0, -48.0],
    // Elevated distant watchtower / lantern & ember spark pinpoints visible through the hall doorway & eaves for crisp octagonal bokeh orbs!
    [ -4.5,  1.2, -34.0],
    [ -1.2,  2.1, -38.5],
    [  2.4,  1.4, -36.0],
    [  6.2,  2.6, -42.0],
    [  9.8,  1.8, -35.0],
    [ -8.2,  2.4, -44.0],
    [ 14.5,  3.1, -46.0],
    [  0.4,  3.6, -52.0],
  ];
  for (const [lx, ly, lz] of bluffLanterns) {
    addNG(lx - 0.20, ly - 0.20, lz - 0.20, lx + 0.20, ly + 0.20, lz + 0.20, 0xffd058, 0xfff4a8);
  }

  // ================================================================== LAYER 2: MID SCALE LANDMARKS (Living Fire Sea terrain lives in LivingFireSea DataTexture shader!)
  // Subtle recessed dark-umber safety bed far below the LivingFireSea plane (zero z-fighting, zero floorboard strips!)
  addMS(-300, valleyY - 3.6, -390, 340, valleyY - 1.4, 110, 0x322420, 0x3c2c26);

  // Timber bridges spanning the winding river at the two main dirt-road crossings (scale reference!)
  for (const bz of [-52.0, -112.0]) {
    const rx = riverCenterX(bz);
    const rw = riverHalfWidth(bz) + 2.8;
    addMS(rx - rw, valleyY - 0.1, bz - 2.2, rx + rw, valleyY + 0.65, bz + 2.2, 0x624632, 0x7c5b42);
    // Bridge parapets & warm lantern posts on bridge ends
    addMS(rx - rw, valleyY + 0.65, bz - 2.3, rx + rw, valleyY + 1.25, bz - 1.8, 0x4e3728, 0x684b36);
    addMS(rx - rw, valleyY + 0.65, bz + 1.8, rx + rw, valleyY + 1.25, bz + 2.3, 0x4e3728, 0x684b36);
    addMG(rx - rw - 0.4, valleyY + 1.2, bz - 2.2, rx - rw + 0.4, valleyY + 2.0, bz - 1.5, 0xe89638, 0xffda7a);
    addMG(rx + rw - 0.4, valleyY + 1.2, bz + 1.5, rx + rw + 0.4, valleyY + 2.0, bz + 2.2, 0xe89638, 0xffda7a);
  }

  // Riverside & roadside village landmarks (lit intact cottages, actively burning cottages, collapsed ruins, watchtowers, windmills!)
  const addWatchtower = (cx: number, cz: number, h: number, state: 'lit' | 'burning' | 'collapsed', haze: number) => {
    const y0 = valleyY + 0.22;
    const body = gradeTier(state !== 'lit' ? 0x2a211d : 0x4c3d30, haze);
    const roof = gradeTier(0x2c2b34, haze);
    if (state === 'collapsed') {
      addMS(cx - 1.2, y0, cz - 1.2, cx + 1.2, y0 + h * 0.42, cz + 1.2, body, body);
      addMS(cx + 1.4, y0, cz - 1.0, cx + 1.4 + h * 0.55, y0 + 1.5, cz + 1.0, body, roof);
      addMG(cx + 0.6, y0 + 0.2, cz - 0.6, cx + 2.8, y0 + 0.9, cz + 0.6, 0xc2452e, 0xf08a3c);
      return;
    }
    addMS(cx - 1.1, y0, cz - 1.1, cx + 1.1, y0 + h, cz + 1.1, body, body);
    addMS(cx - 1.8, y0 + h, cz - 1.8, cx + 1.8, y0 + h + 0.9, cz + 1.8, body, roof);
    addMS(cx - 1.2, y0 + h + 0.9, cz - 1.2, cx + 1.2, y0 + h + 1.7, cz + 1.2, roof, roof);
    if (state === 'burning') {
      addMG(cx - 1.3, y0 + h + 0.5, cz - 1.3, cx + 1.3, y0 + h + 1.9, cz + 1.3, 0xe87830, 0xffd27a);
    } else {
      // Warm watchtower signal lantern
      addMG(cx - 0.45, y0 + h - 0.4, cz + 1.0, cx + 0.45, y0 + h + 0.3, cz + 1.4, 0xe69838, 0xffdc80);
    }
  };
  const addWindmill = (cx: number, cz: number, state: 'lit' | 'burning' | 'collapsed', haze: number) => {
    const y0 = valleyY + 0.22;
    const burning = state === 'burning';
    const base = gradeTier(burning ? 0x2a211d : 0x5c4a38, haze);
    const sail = gradeTier(burning ? 0x42281c : 0xc0a470, haze);
    addMS(cx - 1.2, y0, cz - 1.2, cx + 1.2, y0 + 4.4, cz + 1.2, base, base);
    addMS(cx - 0.9, y0 + 4.4, cz - 0.9, cx + 0.9, y0 + 5.6, cz + 0.9, base, base);
    addMS(cx - 0.28, y0 + 2.2, cz + 1.2, cx + 0.28, y0 + 7.4, cz + 1.5, sail, sail);
    addMS(cx - 2.6, y0 + 4.5, cz + 1.2, cx + 2.6, y0 + 5.1, cz + 1.5, sail, sail);
    if (burning) {
      addMG(cx - 0.9, y0 + 4.6, cz + 0.8, cx + 1.2, y0 + 6.4, cz + 1.6, 0xee7c24, 0xffd460);
    } else {
      addMG(cx - 0.35, y0 + 1.6, cz + 1.15, cx + 0.35, y0 + 2.5, cz + 1.35, 0xe69838, 0xffdc80);
    }
  };

  for (const v of TEMPLE_VILLAGE_SITES) {
    if (v.kind === 'cottage') addSmallCottage(addMS, addMG, v.x, valleyY + 0.22, v.z, v.hw, v.hd, v.h, v.state, v.haze);
    else if (v.kind === 'watchtower') addWatchtower(v.x, v.z, v.h, v.state, v.haze);
    else addWindmill(v.x, v.z, v.state, v.haze);
  }
  // Real-scale village & roadside tree groves across the valley (scale cues beside houses & wheatfield bunds!)
  const midTrees: ReadonlyArray<readonly [number, number, number]> = [
    [-21.5, -29.0, 3.8], [-27.2, -29.5, 4.1], [-33.5, -26.0, 3.6], [-39.0, -33.5, 4.2],
    [-45.5, -31.0, 3.9], [-52.0, -38.0, 4.3], [-58.5, -32.0, 3.7], [-31.0, -45.5, 4.0],
    [-38.5, -48.0, 4.2], [-49.5, -49.0, 3.8], [-65.0, -44.0, 4.1], [-75.0, -52.0, 4.3],
    [-81.0, -58.0, 3.9], [-61.5, -62.0, 4.0], [-22.0, -56.0, 3.8], [-14.0, -46.0, 4.1],
    [ -6.5, -38.0, 3.7], [  5.5, -36.0, 3.9], [ 18.5, -30.0, 4.0], [ 25.0, -31.5, 3.7],
    [ 33.5, -25.0, 4.1], [ 41.0, -30.5, 3.8], [ 28.5, -44.0, 4.2], [ 36.5, -49.0, 3.9],
  ];
  for (let ti = 0; ti < midTrees.length; ti++) {
    const [tx, tz, th] = midTrees[ti];
    addSmallTree(addMS, tx, valleyY + 0.22, tz, th, ti + 3);
  }

  // 4) Far-edge horizon hills at z = -205..-216m intentionally omitted: beyond the fire-sea horizon they previously
  //    appeared behind the translucent volumetric smoke plumes as half-fogged grey flat-topped rectangular cutouts.
  //    The valley fire sea now dissolves smoothly into the night air without hard horizontal shelves!
  void seed; void hash;

  // ================================================================== LAYER 3: FAR HORIZON (Owned cleanly by PixelSkyCardRing pixel-art mountains, rain & cloud cards!)
  void addFS; void addFG; void farS; void farG;

  // ================================================================== Attach Parallax Groups (4 draw calls total!)
  c.add(buildLayerGroup('templeVistaNear', nearS, nearG));
  c.add(buildLayerGroup('templeVistaMid',  midS,  midG));
  c.add(buildLayerGroup('templeVistaFar',  [],    []));
}
