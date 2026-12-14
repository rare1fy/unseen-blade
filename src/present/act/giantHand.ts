// 12-05 美术专项 T6：崔玄的巨手与落子桥段（序章必败战结尾 + 模型展示 + 终局复用零件）
// 「弹指落子，定生死」：十三米高的纯体素巨手（宽钟袖与鎏金回纹袖口、手腕、厚重掌骨与指节、修长指骨与指甲，
// 虎口与五指层次清晰；配色冷暗银靛带一点古金），食指与中指夹着一米八的体素黑棋子从画面上方的黑里落下：
// 悬停 → 微微一抬 → 砸落 → 砸到底的一顿 → 松指慢慢收回。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { toon } from '../look/toon';
import {
  HEARD, HEARDU, HEARD_BEAT,
  heardBegin, heardPing, heardSnuff, heardSnuffOutside, heardUpdate, heardKeepVisible, heardEnd,
} from '../look/heardWorld';
import { brazierFlames } from './prologue';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { preferences } from '../../platform/preferences';
import { PLAY } from '../scenes/props';
import { fxSmoke, fxSparks } from '../fx/fx';
import { recordCells, cellsGeometry, type VCell } from './voxCut';
import type { Blocks } from './blocks';
import type { BattleActor } from '../bestiary/battle';
import { poseStoneCaller, poseStoneBrace } from './stoneActing';
import { bladeSpan } from './ninjaAct';

const PREF = 'ub.giantHand';
/** Switch (kept on this device): true = new Giant Hand setpiece before prologueFall (default), false = legacy disarm fall only */
export const giantHandOn = () => preferences.get(PREF) !== '0';
export function setGiantHand(on: boolean) { preferences.set(PREF, on ? '1' : '0'); }

/** Giant hand voxel size (m): 2 × 7 cm scene voxel = 14 cm/cell — crisp monumental voxel scale */
export const HAND_VOX = 0.14;

// Cui Xuan monumental palette: deep cold ink-indigo silk, sculpted moonlit-slate scholar skin, ivory nails, antique gold
const PAL = {
  SKIN:    0x9ea8b8,   // cold moonlit aristocratic ivory-slate skin (clearly separates from dark indigo sleeve)
  SKIN_M:  0xaab4c4,   // subtle dorsal tendon sheen
  SKIN_L:  0xbcc6d6,   // smooth sculpted knuckle catchlight (no harsh banding)
  SKIN_D:  0x6f798c,   // palm hollow & underside shadow
  SKIN_DD: 0x4f586a,   // deep palmar joint crease (underside only)
  NAIL:    0xf0f5fc,   // crisp pale scholar fingernail
  NAIL_B:  0x6c768a,   // subtle nail-bed rim
  INK:     0x131722,   // deep ink cuff & dark border
  INK_L:   0x202638,   // dark indigo shadow cloth
  ROBE:    0x232a3c,   // Cui Xuan dark cold indigo-slate robe
  ROBE_L:  0x364058,   // subtle raised sculptural drapery fold
  ROBE_H:  0x4a5570,   // crisp outer fold rim
  ROBE_D:  0x181d2b,   // deep fold recess
  ROBE_T:  0x0e111a,   // upper sleeve dissolving into black void
  VOID_IN: 0x07090f,   // cavernous dark interior of the bell sleeve
  GOLD:    0xc89a44,   // antique tarnished gold trim
  GOLD_L:  0xe8ca78,   // bright gold clasp / fretwork accent
  GOLD_D:  0x7e5e26,   // recessed antique bronze-gold
  JADE:    0x8faea6,   // ancient jade cuff bead (echoes Cui Xuan's chest bi-disc)
  STONE_D: 0x10131c,   // obsidian Go stone base
  STONE_M: 0x1b2130,   // Go stone body
  STONE_L: 0x303a4e,   // Go stone upper bevel
  STONE_H: 0x4b5872,   // Go stone specular crown
};

export interface HandMaterialBag {
  mat: THREE.MeshToonMaterial;
  uniforms: {
    uHandHeard: { value: number };
    uFadeY0: { value: number };
    uFadeY1: { value: number };
    uRidgeGain: { value: number };
  };
}

/**
 * WebGL1-safe voxel material for the Giant Hand & Go Stones.
 * - Normal lighting mode (`uHandHeard = 0`): clean toon + convex voxel edge bevel, alpha = 1.0 (model showcase & Ch.5).
 * - Heard World mode (`uHandHeard = 1`): ominous dark cold indigo-slate base + razor-sharp bright silver-ice & pale-gold
 *   convex voxel ridges ("暗底上有亮的棱线"), smooth upper-sleeve blackness fade, alpha = 0.91 (exempt from heard mask).
 */
export function createHandMaterial(): HandMaterialBag {
  const src = toon(0xffffff, { vertexColors: true, rim: 0.45, self: 0.08 });
  const mat = src.clone();
  const uniforms = {
    uHandHeard: { value: 0 },
    uFadeY0: { value: 10.6 },
    uFadeY1: { value: 15.2 },
    uRidgeGain: { value: 1.0 },
  };
  mat.customProgramCacheKey = () => 'giant-hand-vox-v2';
  mat.onBeforeCompile = (sh, r) => {
    src.onBeforeCompile(sh, r);
    sh.uniforms.uHandHeard = uniforms.uHandHeard;
    sh.uniforms.uFadeY0 = uniforms.uFadeY0;
    sh.uniforms.uFadeY1 = uniforms.uFadeY1;
    sh.uniforms.uRidgeGain = uniforms.uRidgeGain;
    sh.vertexShader =
      'attribute vec2 aVox; attribute vec2 aSize; attribute vec4 aOpen;\n' +
      'varying vec2 vVox; varying vec2 vSize; varying vec4 vOpen; varying vec3 vWN; varying vec3 vWP; varying vec3 vRawCol;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vVox = aVox; vSize = aSize; vOpen = aOpen;
        vWN = normalize(mat3(modelMatrix) * objectNormal);
        vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRawCol = color.rgb;`);
    sh.fragmentShader =
      'varying vec2 vVox; varying vec2 vSize; varying vec4 vOpen; varying vec3 vWN; varying vec3 vWP; varying vec3 vRawCol;\n' +
      'uniform float uHandHeard, uFadeY0, uFadeY1, uRidgeGain;\n' +
      sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float hd = 1.0;
          if (vOpen.x > 0.5) hd = min(hd, vVox.x);
          if (vOpen.y > 0.5) hd = min(hd, vSize.x - vVox.x);
          if (vOpen.z > 0.5) hd = min(hd, vVox.y);
          if (vOpen.w > 0.5) hd = min(hd, vSize.y - vVox.y);
          vec3 wn = normalize(vWN);
          float ft = wn.y > 0.5 ? 1.08 : wn.y < -0.5 ? 0.64 : wn.z > 0.5 ? 1.00 : wn.x < -0.5 ? 0.92 : wn.x > 0.5 ? 0.84 : 0.74;
          float bv = 1.0 + 0.22 * (1.0 - smoothstep(0.03, 0.14, hd));
          diffuseColor.rgb *= ft * bv;
        }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uHandHeard > 0.5) {
          float hd = 1.0;
          if (vOpen.x > 0.5) hd = min(hd, vVox.x);
          if (vOpen.y > 0.5) hd = min(hd, vSize.x - vVox.x);
          if (vOpen.z > 0.5) hd = min(hd, vVox.y);
          if (vOpen.w > 0.5) hd = min(hd, vSize.y - vVox.y);
          vec3 wn = normalize(vWN);
          float ft = wn.y > 0.5 ? 1.14 : wn.y < -0.5 ? 0.48 : wn.z > 0.5 ? 1.02 : wn.x < -0.5 ? 0.88 : wn.x > 0.5 ? 0.76 : 0.62;
          float isGold = smoothstep(0.10, 0.22, vRawCol.r - vRawCol.b) * smoothstep(0.28, 0.45, vRawCol.r);
          float isNail = smoothstep(0.68, 0.82, min(vRawCol.r, min(vRawCol.g, vRawCol.b)));
          float ridge = 1.0 - smoothstep(0.04, 0.15, hd);
          // Dark ominous sculptural base
          vec3 darkBase = vRawCol * vec3(0.36, 0.41, 0.52) * ft;
          darkBase = mix(darkBase, vRawCol * vec3(0.78, 0.68, 0.36) * ft, isGold);
          darkBase = mix(darkBase, vRawCol * vec3(0.72, 0.82, 0.98) * ft, isNail);
          // Crisp luminous cold-silver / pale-gold convex voxel edge highlights
          vec3 ridgeCol = mix(vec3(0.58, 0.76, 1.02), vec3(1.00, 0.84, 0.42), isGold);
          ridgeCol = mix(ridgeCol, vec3(0.95, 0.99, 1.08), isNail);
          if (vWP.y > uFadeY1) discard;
          float topFade = 1.0 - smoothstep(uFadeY0, uFadeY1, vWP.y);
          vec3 heardCol = (darkBase + ridgeCol * ridge * (1.05 * uRidgeGain)) * topFade;
          gl_FragColor = vec4(heardCol, 0.91);
        }`);
  };
  return { mat, uniforms };
}

// ================================================================== Voxel Sculptors (100% orthogonal blocks, zero staircases)

/** Bold ~2.0 m wide stepped-octagon obsidian Go stone with restrained antique-gold waist rim */
export function buildGoStoneCells(): VCell[] {
  return recordCells(w => {
    const putLayer = (y: number, rad: number, cut: number, col: number, rim?: number) => {
      for (let x = -rad; x <= rad; x++) {
        for (let z = -rad; z <= rad; z++) {
          if (Math.abs(x) + Math.abs(z) > cut) continue;
          const isEdge = Math.abs(x) === rad || Math.abs(z) === rad || Math.abs(x) + Math.abs(z) === cut;
          w.set(x, y, z, rim != null && isEdge ? rim : col);
        }
      }
    };
    putLayer(0, 6, 9, PAL.STONE_D);
    putLayer(1, 7, 11, PAL.STONE_M, PAL.GOLD);
    putLayer(2, 7, 11, PAL.STONE_M, PAL.STONE_L);
    putLayer(3, 7, 11, PAL.STONE_M, PAL.STONE_L);
    putLayer(4, 6, 9, PAL.STONE_L, PAL.GOLD_D);
    putLayer(5, 5, 8, PAL.STONE_L);
    w.box(-2, 5, -2, 2, 5, 2, PAL.STONE_H);
  }, HAND_VOX);
}

/**
 * Build a slender, anatomically articulated scholar finger (3 distinct phalanges + 2 prominent knuckle joints + pale fingernail)
 * in orthogonal local coordinates descending from MCP pivot (0, 0, 0).
 * Clean sculpted dorsal skin (no robot-like dark horizontal stripes!) with crisp protruding knuckles & pale fingernails.
 */
export function buildFingerCells(opts: {
  len1: number; len2: number; len3: number;
  width?: number; depth?: number;
  curl?: number;
  nailFront?: boolean;
}): VCell[] {
  return recordCells(w => {
    const wx = opts.width ?? 4;
    const wz = opts.depth ?? 4;
    const x0 = -Math.floor(wx / 2), x1 = x0 + wx - 1;
    const z0 = -Math.floor(wz / 2), z1 = z0 + wz - 1;
    const curl = opts.curl ?? 0;

    // Proximal phalanx (descending -Y)
    const y1 = -opts.len1;
    w.box(x0, y1, z0, x1, 1, z1, PAL.SKIN);
    w.box(x0, y1 + 1, z0, x1, 0, z0, PAL.SKIN_D);          // palmar underside shadow

    // PIP Knuckle bulge (clean dorsal highlight + underside palmar crease only)
    w.box(x0, y1 - 2, z0, x1, y1, z1 + 1, PAL.SKIN);
    w.box(x0, y1 - 1, z1 + 1, x1, y1, z1 + 1, PAL.SKIN_L); // crisp dorsal knuckle ridge
    w.box(x0, y1 - 2, z0, x1, y1 - 1, z0, PAL.SKIN_DD);    // palmar underside crease

    if (curl < 0.5) {
      // Extended / gently arched finger (Index & Middle pinching the stone)
      const z2a = z0 - 1, z2b = z1;
      const y2 = y1 - 2 - opts.len2;
      w.box(x0, y2, z2a, x1, y1 - 2, z2b, PAL.SKIN);
      w.box(x0, y2 + 1, z2a, x1, y1 - 3, z2a, PAL.SKIN_D);
      // DIP Knuckle bulge
      w.box(x0, y2 - 2, z2a, x1, y2, z2b + 1, PAL.SKIN);
      w.box(x0, y2 - 1, z2b + 1, x1, y2, z2b + 1, PAL.SKIN_L);
      w.box(x0, y2 - 2, z2a, x1, y2 - 1, z2a, PAL.SKIN_DD);
      // Distal fingertip (cleanly tapered scholar tip + unmistakable pale fingernail)
      const y3 = y2 - 2 - opts.len3;
      const z3a = z2a - 1, z3b = z2b - 1;
      w.box(x0, y3 + 1, z3a, x1, y2 - 2, z3b, PAL.SKIN);
      w.box(x0 + 1, y3, z3a, x1 - 1, y3, z3b, PAL.SKIN_D);
      // Sculpted pale fingernail on dorsal (+Z) face + subtle nailbed rim
      w.box(x0 + 1, y3, z3b + 1, x1 - 1, y3 + 3, z3b + 1, PAL.NAIL);
      w.box(x0 + 1, y3 + 4, z3b + 1, x1 - 1, y3 + 4, z3b + 1, PAL.NAIL_B);
      if (opts.nailFront) {
        w.box(x0 + 1, y3 - 1, z3b, x1 - 1, y3 - 1, z3b + 1, PAL.NAIL);
      }
    } else {
      // Gracefully curled finger (Ring & Pinky folding inward toward -Z)
      const yMid = y1 - 2;
      const z2 = z0 - opts.len2;
      w.box(x0, yMid - 3, z2, x1, yMid, z1, PAL.SKIN);
      w.box(x0, yMid - 3, z2, x1, yMid - 3, z1 - 1, PAL.SKIN_D);
      // DIP Knuckle turning inward
      w.box(x0, yMid - 3, z2 - 2, x1, yMid + 1, z2, PAL.SKIN_L);
      w.box(x0, yMid - 2, z2 - 2, x1, yMid - 2, z2 - 2, PAL.SKIN_DD);
      // Curled distal fingertip & visible pale nail
      const yTip = yMid + opts.len3;
      w.box(x0, yMid, z2 - 2, x1, yTip, z2, PAL.SKIN);
      w.box(x0 + 1, yTip - 2, z2 - 3, x1 - 1, yTip + 1, z2 - 3, PAL.NAIL);
      w.box(x0 + 1, yTip - 3, z2 - 3, x1 - 1, yTip - 3, z2 - 3, PAL.NAIL_B);
    }
  }, HAND_VOX);
}

/** Opposing Thumb with muscular metacarpal transition, crisp IP knuckle, and pale thumbnail */
export function buildThumbCells(): VCell[] {
  return recordCells(w => {
    // Broad base blending seamlessly into the palm's thenar mound
    w.box(-2, -6, -2, 3, 2, 2, PAL.SKIN);
    w.box(-2, -5, -2, 2, 1, -2, PAL.SKIN_D);
    // Prominent thumb IP knuckle (dorsal ridge highlight, palmar shadow)
    w.box(-2, -8, -2, 2, -6, 3, PAL.SKIN);
    w.box(-2, -7, 3, 2, -6, 3, PAL.SKIN_L);
    w.box(-2, -8, -2, 2, -7, -2, PAL.SKIN_DD);
    // Distal phalanx & crisp pale thumbnail visible from both front (+Z) and side (-X)
    w.box(-2, -14, -1, 2, -8, 2, PAL.SKIN);
    w.box(-1, -15, -1, 1, -14, 1, PAL.SKIN_D);
    w.box(-3, -14, 0, -3, -10, 2, PAL.NAIL);
    w.box(-3, -9, 0, -3, -9, 2, PAL.NAIL_B);
    w.box(-2, -14, 3, 0, -11, 3, PAL.NAIL);
    w.box(-2, -10, 3, 0, -10, 3, PAL.NAIL_B);
  }, HAND_VOX);
}

/** Sculpted Palm + Bony Wrist + Inner Gold-Clasped Cuff (1 merged voxel mesh, 100% orthogonal) */
export function buildPalmWristCells(): VCell[] {
  return recordCells(w => {
    // Main palm mass (smooth dorsal plane, stepped orthogonal chamfers)
    w.box(-11, 0, -4, 12, 16, 4, PAL.SKIN);
    w.box(-10, -1, -3, 11, -1, 3, PAL.SKIN);
    w.box(-13, 3, -3, -11, 15, 4, PAL.SKIN);         // strong thumb-side thenar pad (鱼际)
    w.box(-14, 6, -2, -13, 13, 3, PAL.SKIN_M);
    w.box(12, 2, -3, 13, 14, 3, PAL.SKIN);           // pinky-side hypothenar ridge

    // Recessed palm underside hollow (-Z)
    w.box(-7, 2, -4, 8, 13, -4, PAL.SKIN_D);
    w.box(-4, 4, -4, 5, 11, -4, PAL.SKIN_DD);

    // Subtle dorsal tendon hints near knuckles (short & restrained, never boxy radiator bars!)
    for (const tx of [-8, -2, 4, 10]) {
      w.box(tx, 2, 5, tx + 1, 8, 5, PAL.SKIN_M);
    }
    // 4 bold MCP knuckle bosses across the bottom edge with clean inter-knuckle valleys
    for (const kx of [-9, -3, 3, 9]) {
      w.box(kx, -2, 3, kx + 2, 2, 6, PAL.SKIN_L);
      w.box(kx, -2, 5, kx + 2, -2, 6, PAL.SKIN_D);
    }
    for (const gx of [-5, 1, 7]) {
      w.box(gx, -1, 2, gx, 2, 4, PAL.SKIN_D);
    }

    // Tapered aristocratic wrist (y = 17..24)
    w.box(-8, 17, -4, 9, 23, 3, PAL.SKIN);
    w.box(-7, 17, -4, 8, 23, -4, PAL.SKIN_D);
    w.box(9, 18, -2, 10, 21, 1, PAL.SKIN_M);         // ulnar wrist bone bump

    // Tight dark indigo inner wrist-guard & antique gold + jade clasp (y = 24..30)
    w.box(-9, 24, -5, 10, 30, 4, PAL.INK);
    w.box(-9, 24, -5, 10, 24, 4, PAL.GOLD);          // crisp gold wrist edge
    w.box(-9, 28, -5, 10, 28, 4, PAL.GOLD_D);
    w.box(-2, 25, 4, 3, 27, 5, PAL.GOLD_L);          // front gold clasp
    w.box(-1, 25, 5, 2, 27, 5, PAL.JADE);            // ancient jade inlay
  }, HAND_VOX);
}

/**
 * Monumental Bell-Flared Han Official Sleeve (宽袖口, ~7.6 m tall above wrist):
 * - Single clean unified horizontal cuff rim with double antique-gold Han key-fret border (ZERO stacked double-borders or diagonal stairs!)
 * - Real 3D sculptural drapery ribs on dark cold indigo silk
 * - Cavernous dark interior around the wrist
 */
export function buildSleeveCells(): VCell[] {
  return recordCells(w => {
    for (let y = 0; y <= 54; y++) {
      // Wide cavernous Han bell mouth (y = 0..17), cleanly stepping inward in 3 bold architectural tiers up into the blackness
      const step = y < 18 ? 0 : y < 31 ? 1 : y < 43 ? 2 : 3;
      const xMin = -17 + step * 2;
      const xMax = 21 - step * 2;
      const zShift = -step * 2;
      const zMin = -13 + step + zShift;
      const zMax = 9 - step + zShift;
      const thick = 2;

      for (let x = xMin; x <= xMax; x++) {
        for (let z = zMin; z <= zMax; z++) {
          const dxL = x - xMin, dxR = xMax - x, dzB = z - zMin, dzF = zMax - z;
          if (dxL + dzB < 3 || dxR + dzB < 3 || dxL + dzF < 3 || dxR + dzF < 3) continue;

          const isFront = z === zMax, isBack = z === zMin;
          const isLeft = x === xMin, isRight = x === xMax;
          const onOuter = isFront || isBack || isLeft || isRight;
          const onShell =
            dxL < thick || dxR < thick || dzB < thick || dzF < thick ||
            dxL + dzB < 5 || dxR + dzB < 5 || dxL + dzF < 5 || dxR + dzF < 5;

          if (!onShell) {
            if (y === 9) w.set(x, y, z, PAL.VOID_IN);
            continue;
          }

          let c = PAL.ROBE;
          if (y === 0) {
            c = PAL.GOLD; // crisp lower antique-gold cuff edge
          } else if (y === 1) {
            c = PAL.INK;
          } else if (y === 2) {
            // Orthogonal Han key-fret embroidery band (回纹)
            const pat = ((Math.abs(x) + Math.abs(z)) >> 1) & 1;
            c = pat === 0 ? PAL.GOLD_L : PAL.INK;
          } else if (y === 3) {
            c = PAL.INK;
          } else if (y === 4) {
            c = PAL.GOLD_D;
          } else if (y === 5) {
            c = PAL.ROBE_H; // thin cold silver piping
          } else if (y >= 42) {
            c = PAL.ROBE_T;
          } else {
            const foldX = Math.abs(x + 2) % 9;
            const foldZ = Math.abs(z + 1) % 7;
            if (isFront || isBack) {
              c = foldX <= 1 ? PAL.ROBE_L : foldX === 5 ? PAL.ROBE_D : PAL.ROBE;
            } else {
              c = foldZ <= 1 ? PAL.ROBE_L : foldZ === 4 ? PAL.ROBE_D : PAL.ROBE;
            }
            if (y < 9 && !onOuter) c = PAL.VOID_IN;
          }
          w.set(x, y, z, c);

          // 3D physical vertical drapery ribs above the gold cuff border
          if (y >= 6 && y < 44 && isFront && (x === -9 || x === -8 || x === 1 || x === 2 || x === 11 || x === 12)) {
            w.set(x, y, zMax + 1, y >= 38 ? PAL.ROBE_T : PAL.ROBE_L);
          }
          if (y >= 6 && y < 44 && isRight && (z === -4 || z === -3 || z === 4 || z === 5)) {
            w.set(xMax + 1, y, z, y >= 38 ? PAL.ROBE_T : PAL.ROBE_L);
          }
        }
      }
    }
  }, HAND_VOX);
}

/** Articulated Giant Hand rig (8 crisp draw calls total: sleeve, palm, 5 fingers, pinched stone) */
export class GiantHandRig {
  readonly root = new THREE.Group();
  readonly armPivot = new THREE.Group();
  readonly wristPivot = new THREE.Group();
  readonly sleevePivot = new THREE.Group();
  readonly indexPivot = new THREE.Group();
  readonly middlePivot = new THREE.Group();
  readonly thumbPivot = new THREE.Group();
  readonly ringPivot = new THREE.Group();
  readonly pinkyPivot = new THREE.Group();
  readonly stoneSlot = new THREE.Group();
  readonly matBag: HandMaterialBag;
  readonly stoneGeo: THREE.BufferGeometry;
  readonly indexCells: VCell[];
  readonly middleCells: VCell[];
  private geos: THREE.BufferGeometry[] = [];
  private pinchMesh: THREE.Mesh;

  constructor(heardMode = true) {
    this.matBag = createHandMaterial();
    this.setHeardMode(heardMode);

    const palmGeo = cellsGeometry(buildPalmWristCells(), HAND_VOX)!;
    const sleeveGeo = cellsGeometry(buildSleeveCells(), HAND_VOX)!;
    this.indexCells = buildFingerCells({ len1: 10, len2: 8, len3: 5, width: 4, depth: 4, curl: 0, nailFront: true });
    this.middleCells = buildFingerCells({ len1: 10, len2: 8, len3: 5, width: 4, depth: 4, curl: 0, nailFront: true });
    const idxGeo = cellsGeometry(this.indexCells, HAND_VOX)!;
    const midGeo = cellsGeometry(this.middleCells, HAND_VOX)!;
    const thumbGeo = cellsGeometry(buildThumbCells(), HAND_VOX)!;
    const ringGeo = cellsGeometry(buildFingerCells({ len1: 9, len2: 7, len3: 5, width: 4, depth: 4, curl: 1 }), HAND_VOX)!;
    const pinkyGeo = cellsGeometry(buildFingerCells({ len1: 7, len2: 6, len3: 4, width: 3, depth: 3, curl: 1 }), HAND_VOX)!;
    this.stoneGeo = cellsGeometry(buildGoStoneCells(), HAND_VOX)!;
    this.geos.push(palmGeo, sleeveGeo, idxGeo, midGeo, thumbGeo, ringGeo, pinkyGeo, this.stoneGeo);

    const mk = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, this.matBag.mat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      return m;
    };

    const S = HAND_VOX;

    // Anchor wristPivot so bottom of the pinched Go stone rests flush at root y = 0
    // Palm MCP knuckles sit cleanly above the Go stone so Index & Middle fingertips actively grip the stone's crown & rim (never poking below y = 0!)
    this.wristPivot.position.set(0.42, 4.30, -0.35);
    this.wristPivot.rotation.set(0.22, 0, -0.05);
    this.wristPivot.add(mk(palmGeo));

    // Massive bell sleeve mounts around the wrist (y = 26 voxels up) and rises gracefully back-upward into the void
    this.sleevePivot.position.set(0.0, 26 * S, 0.0);
    this.sleevePivot.rotation.set(-0.20, 0.04, 0.05);
    this.sleevePivot.add(mk(sleeveGeo));
    this.wristPivot.add(this.sleevePivot);

    // Thumb: emerges naturally from the lower-left thenar pad with wide open 虎口 air gap
    this.thumbPivot.position.set(-11.4 * S, 7.6 * S, 1.4 * S);
    this.thumbPivot.rotation.set(-0.20, 0.26, -0.26);
    this.thumbPivot.add(mk(thumbGeo));
    this.wristPivot.add(this.thumbPivot);

    // Index finger: descends from MCP (-7.5, 0, 2.2) pressing squarely onto top-left crown of the 2m Go stone
    this.indexPivot.position.set(-7.5 * S, -0.2 * S, 2.2 * S);
    this.indexPivot.rotation.set(-0.20, 0.08, 0.22);
    this.indexPivot.add(mk(idxGeo));
    this.wristPivot.add(this.indexPivot);

    // Middle finger: descends from MCP (-1.5, 0, 2.0) cradling the right rim of the Go stone (never poking under bottom!)
    this.middlePivot.position.set(-1.5 * S, 0.0 * S, 2.0 * S);
    this.middlePivot.rotation.set(-0.18, -0.06, -0.04);
    this.middlePivot.add(mk(midGeo));
    this.wristPivot.add(this.middlePivot);

    // Ring finger: gracefully curled inward with clear air gap to the right of Middle finger
    this.ringPivot.position.set(4.5 * S, -0.4 * S, 1.4 * S);
    this.ringPivot.rotation.set(0.20, -0.10, -0.14);
    this.ringPivot.add(mk(ringGeo));
    this.wristPivot.add(this.ringPivot);

    // Pinky finger: slightly lifted & curled (classic aristocratic scholar Go-hand posture!)
    this.pinkyPivot.position.set(10.0 * S, 0.2 * S, 0.6 * S);
    this.pinkyPivot.rotation.set(0.08, -0.16, -0.26);
    this.pinkyPivot.add(mk(pinkyGeo));
    this.wristPivot.add(this.pinkyPivot);

    this.armPivot.add(this.wristPivot);

    // Bold 2.0m obsidian-and-gold Go stone pinched right between Index & Middle fingertips at (0, 0, 0)!
    this.pinchMesh = mk(this.stoneGeo);
    this.stoneSlot.position.set(-0.08, 0, 0.12);
    this.stoneSlot.add(this.pinchMesh);
    this.armPivot.add(this.stoneSlot);

    // Heroic 3/4 turn toward south camera so thumb, open 虎口, index+middle pinch, curled ring/pinky, knuckles & gold sleeve all read!
    this.armPivot.rotation.set(0.04, -0.32, 0.0);
    this.root.add(this.armPivot);
  }

  setHeardMode(on: boolean) {
    this.matBag.uniforms.uHandHeard.value = on ? 1 : 0;
  }

  setFadeRange(y0: number, y1: number) {
    this.matBag.uniforms.uFadeY0.value = y0;
    this.matBag.uniforms.uFadeY1.value = y1;
  }

  /** 0 = tightly pinching the Go stone, 1 = opened/released after placement */
  setOpen(open: number) {
    const k = Math.max(0, Math.min(1, open));
    this.indexPivot.rotation.set(-0.18 - 0.26 * k, 0.08 + 0.06 * k, 0.14 - 0.26 * k);
    this.middlePivot.rotation.set(-0.14 + 0.14 * k, -0.06 - 0.08 * k, -0.08 + 0.20 * k);
    this.thumbPivot.rotation.set(-0.28, 0.32, -0.44 - 0.12 * k);
  }

  /** Wrist cocking pitch during anticipation lift (-) and slam impact (+) */
  setPitch(pitch: number, roll = 0) {
    this.armPivot.rotation.set(0.04 + pitch, -0.32, roll);
  }

  /** Plant the near gold rim against the cross-guard, then follow it as her
   * arms yield. Work in the stone's own voxel frame, including the offset
   * inside the pinch, so the hand and its stone never part on contact. */
  pressGuard(a: BattleActor, u: number) {
    const span = bladeSpan(a);
    const guard = span.root.lerp(span.tip, .25);
    const pivot = this.armPivot;
    if (!this.stoneGeo.boundingBox) this.stoneGeo.computeBoundingBox();
    const min = this.stoneGeo.boundingBox!.min;
    const rim = V3(0, min.y + 1.5 * HAND_VOX, min.z).add(this.stoneSlot.position);
    const approach = ease(u, .36, .61);
    this.root.rotation.y = a.yaw + .32;
    pivot.rotation.x *= 1 - approach;
    pivot.rotation.z *= 1 - approach;
    rim.applyQuaternion(pivot.quaternion).applyQuaternion(this.root.quaternion);
    const lift = this.root.position.y;
    this.root.position.lerp(guard.clone().sub(rim).setY(guard.y - rim.y + lift), approach);
    return guard;
  }

  setHasStone(has: boolean) {
    this.pinchMesh.visible = has;
  }

  /** Spawn a matching landed Go stone mesh at world (x, y, z) using the shared geometry & material (1 draw call) */
  spawnLandedStone(x: number, z: number, y = 0): THREE.Mesh {
    const m = new THREE.Mesh(this.stoneGeo, this.matBag.mat);
    m.position.set(x, y, z);
    m.rotation.y = -0.32;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    return m;
  }

  dispose() {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    this.matBag.mat.dispose();
  }
}

// ================================================================== Voxel Chessboard Grid (1 draw call)

class ChessGrid {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private geo: THREE.BufferGeometry;

  constructor(cx: number, cz: number, halfX: number, halfZ: number) {
    const step = 2.52; // 6 × HEARD_CELL — crisp monumental Go-board grid aligned with heard cells
    const lw = 0.08;
    const y = 0.035;
    const pos: number[] = [];
    const col: number[] = [];
    const dist: number[] = [];
    const idx: number[] = [];

    const addRect = (x0: number, z0: number, x1: number, z1: number, c: number, segLen: number) => {
      const dx = x1 - x0, dz = z1 - z0;
      const horiz = dx >= dz;
      const span = horiz ? dx : dz;
      const n = Math.max(1, Math.round(span / segLen));
      const cl = new THREE.Color(c);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const ax = horiz ? x0 + dx * t0 : x0, bx = horiz ? x0 + dx * t1 : x1;
        const az = horiz ? z0 : z0 + dz * t0, bz = horiz ? z1 : z0 + dz * t1;
        const mx = (ax + bx) * 0.5 - cx, mz = (az + bz) * 0.5 - cz;
        const d = Math.max(Math.abs(mx), Math.abs(mz));
        const b = pos.length / 3;
        pos.push(ax, y, az, bx, y, az, bx, y, bz, ax, y, bz);
        for (let k = 0; k < 4; k++) { col.push(cl.r, cl.g, cl.b); dist.push(d); }
        idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
    };

    const nx = Math.floor(halfX / step), nz = Math.floor(halfZ / step);
    const xMin = cx - nx * step, xMax = cx + nx * step;
    const zMin = cz - nz * step, zMax = cz + nz * step;
    const lineCol = 0x7f9ec8;
    const borderCol = 0xcfa04c;
    const starCol = 0xebd082;

    for (let ix = -nx; ix <= nx; ix++) {
      const x = cx + ix * step;
      const isOuter = Math.abs(ix) === nx;
      addRect(x - lw * 0.5, zMin, x + lw * 0.5, zMax, isOuter ? borderCol : lineCol, step * 0.5);
    }
    for (let iz = -nz; iz <= nz; iz++) {
      const z = cz + iz * step;
      const isOuter = Math.abs(iz) === nz;
      addRect(xMin, z - lw * 0.5, xMax, z + lw * 0.5, isOuter ? borderCol : lineCol, step * 0.5);
    }
    // Star points (天元 & 星位) — crisp orthogonal squares
    for (const sx of [-2, 0, 2]) {
      for (const sz of [-2, 0, 2]) {
        if (Math.abs(sx) > nx || Math.abs(sz) > nz) continue;
        const x = cx + sx * step, z = cz + sz * step, r = sx === 0 && sz === 0 ? 0.20 : 0.14;
        addRect(x - r, z - r, x + r, z + r, starCol, 1);
      }
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.geo.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
    this.geo.setIndex(idx);

    // Writes alpha = 1.0 so heardWorld.ts automatically snuffs grid lines wherever a Go stone blacks out the board!
    this.mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aDist;
        varying vec3 vCol;
        varying float vDist;
        void main() {
          vCol = color;
          vDist = aDist;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uReveal;
        uniform float uFlash;
        varying vec3 vCol;
        varying float vDist;
        void main() {
          if (vDist > uReveal) discard;
          float edge = step(uReveal - 0.85, vDist) * uFlash;
          vec3 c = vCol * 0.78 + vec3(0.45, 0.60, 0.85) * edge;
          gl_FragColor = vec4(c, 1.0);
        }`,
      uniforms: {
        uReveal: { value: 0 },
        uFlash: { value: 1 },
      },
      vertexColors: true,
      transparent: false,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noBatch = true;
  }

  /** Stepped beat-aligned outward reveal radius (m) */
  setReveal(r: number, flash = 1) {
    this.mat.uniforms.uReveal.value = r;
    this.mat.uniforms.uFlash.value = flash;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ================================================================== Square Voxel Drop Telegraph & Shadow (3 draw calls)

class SquareDropWarn {
  readonly group = new THREE.Group();
  private outerMesh: THREE.Mesh;
  private innerMesh: THREE.Mesh;
  private shadowMesh: THREE.Mesh;
  private outerMat: THREE.ShaderMaterial;
  private innerMat: THREE.ShaderMaterial;
  private shadowMat: THREE.ShaderMaterial;
  private geos: THREE.BufferGeometry[] = [];

  constructor() {
    const buildFrame = (r: number, w: number, y: number) => {
      const P: number[] = [], I: number[] = [];
      const add = (x0: number, z0: number, x1: number, z1: number) => {
        const b = P.length / 3;
        P.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
        I.push(b, b + 2, b + 1, b, b + 3, b + 2);
      };
      add(-r, -r, r, -r + w);
      add(-r, r - w, r, r);
      add(-r, -r + w, -r + w, r - w);
      add(r - w, -r + w, r, r - w);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setIndex(I);
      return g;
    };

    const gOut = buildFrame(1.0, 0.11, 0.055);
    const gIn = buildFrame(1.0, 0.09, 0.062);
    const gSh = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    gSh.translate(0, 0.04, 0);
    this.geos.push(gOut, gIn, gSh);

    const flatMat = (col: number, alphaTag: number) => new THREE.ShaderMaterial({
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; uniform float uAlpha; void main(){ gl_FragColor = vec4(uCol, uAlpha); }`,
      uniforms: { uCol: { value: new THREE.Color(col) }, uAlpha: { value: alphaTag } },
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      toneMapped: false,
    });

    // Heard-exempt alpha = 0.91 so warning square stays blazingly crisp even over dark/snuffed ground!
    this.outerMat = flatMat(0xe85a38, 0.91);
    this.innerMat = flatMat(0xffe084, 0.91);
    this.shadowMat = flatMat(0x090b12, 0.91);

    this.outerMesh = new THREE.Mesh(gOut, this.outerMat);
    this.innerMesh = new THREE.Mesh(gIn, this.innerMat);
    this.shadowMesh = new THREE.Mesh(gSh, this.shadowMat);
    for (const m of [this.outerMesh, this.innerMesh, this.shadowMesh]) {
      m.renderOrder = 5;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      this.group.add(m);
    }
    this.group.visible = false;
  }

  set(x: number, z: number, r: number, p: number, hot: boolean) {
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.outerMesh.scale.set(r, 1, r);
    this.outerMat.uniforms.uCol.value.setHex(hot ? 0xfff6dc : 0xf27a44);
    const stepP = Math.floor(Math.max(0, Math.min(0.999, p)) * 6) / 6;
    const inR = r * (1.0 - 0.56 * stepP);
    this.innerMesh.scale.set(inR, 1, inR);
    this.innerMat.uniforms.uCol.value.setHex(hot ? 0xffffff : 0xffdc78);
    const shR = r * (0.28 + 0.54 * stepP);
    this.shadowMesh.scale.set(shR, 1, shR);
  }

  hide() { this.group.visible = false; }

  dispose() {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.outerMat.dispose();
    this.innerMat.dispose();
    this.shadowMat.dispose();
  }
}

// ================================================================== Heard-Exempt Voxel Impact Debris (1 draw call, WebGL1-safe)

interface ImpactBit {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  s: number; life: number; maxLife: number;
  r: number; g: number; b: number;
}

class HeardDebrisBurst {
  readonly mesh: THREE.Mesh;
  private bits: ImpactBit[] = [];
  private maxBits = 36;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;

  constructor() {
    const N = this.maxBits;
    this.pos = new Float32Array(N * 24 * 3);
    this.col = new Float32Array(N * 24 * 3);
    const idx = new Uint16Array(N * 36);
    for (let k = 0; k < N; k++) {
      for (let f = 0; f < 6; f++) {
        const vb = k * 24 + f * 4, ib = k * 36 + f * 6;
        idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
        idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);

    // Alpha = 0.91 -> stays razor-sharp even inside freshly snuffed black Go-stone craters!
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 0.91); }',
      vertexColors: true,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.noBatch = true;
  }

  burst(cx: number, cz: number, n = 18, scale = 1) {
    const palette = [0x8ea6cc, 0xd8e4f6, 0x3b465e, 0xe8c874, 0x566480];
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      if (this.bits.length >= this.maxBits) this.bits.shift();
      const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 2.8 + Math.random() * 4.8;
      const big = i < 5;
      tmp.setHex(palette[i % palette.length]);
      this.bits.push({
        x: cx + Math.cos(ang) * (0.55 + Math.random() * 0.65),
        y: 0.16 + Math.random() * 0.25,
        z: cz + Math.sin(ang) * (0.55 + Math.random() * 0.65),
        vx: Math.cos(ang) * spd,
        vy: ((big ? 4.4 : 3.2) + Math.random() * 3.4) * Math.sqrt(scale),
        vz: Math.sin(ang) * spd,
        s: (big ? 0.14 + Math.random() * 0.06 : 0.07 + Math.random() * 0.05) * scale,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        r: tmp.r, g: tmp.g, b: tmp.b,
      });
    }
  }

  update(dt: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life += dt;
      if (b.life >= b.maxLife) { this.bits.splice(i, 1); continue; }
      b.vy -= 18.0 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < b.s) { b.y = b.s; b.vy = Math.abs(b.vy) * 0.34; b.vx *= 0.68; b.vz *= 0.68; }
    }
    if (!this.bits.length) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const P = this.pos, C = this.col;
    const faces: Array<[number, number, number, number, number, number, number, number, number, number, number, number, number]> = [
      // +Y top (bright)
      [-1, 1, -1, -1, 1, 1, 1, 1, 1, 1, 1, -1, 1.15],
      // -Y bottom
      [-1, -1, 1, -1, -1, -1, 1, -1, -1, 1, -1, 1, 0.55],
      // +Z front
      [-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1, 0.95],
      // -Z back
      [1, -1, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 0.70],
      // +X right
      [1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1, 0.80],
      // -X left
      [-1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1, 0.88],
    ];
    for (let k = 0; k < this.bits.length; k++) {
      const b = this.bits[k];
      const shrink = b.life > b.maxLife * 0.65 ? Math.max(0, 1 - (b.life - b.maxLife * 0.65) / (b.maxLife * 0.35)) : 1;
      const hs = b.s * shrink;
      let o = k * 24 * 3;
      for (let f = 0; f < 6; f++) {
        const fc = faces[f], sh = fc[12];
        for (let v = 0; v < 4; v++) {
          P[o] = b.x + fc[v * 3] * hs;
          P[o + 1] = b.y + fc[v * 3 + 1] * hs;
          P[o + 2] = b.z + fc[v * 3 + 2] * hs;
          C[o] = b.r * sh; C[o + 1] = b.g * sh; C[o + 2] = b.b * sh;
          o += 3;
        }
      }
    }
    this.geo.setDrawRange(0, this.bits.length * 36);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ================================================================== Prologue Giant Hand Sequence (< 10 seconds)

export interface GiantHandHost {
  root: THREE.Object3D;
  lights: THREE.Object3D;
  blocks: Blocks;
  heroPos: () => THREE.Vector3;
  heroDodge: () => boolean;
  hurtHeroNonLethal: (dmg: number, from: THREE.Vector3) => void;
  clamp: (p: THREE.Vector3, r: number) => void;
  caller?: BattleActor;
  listener?: BattleActor;
  setBossVisible?: (vis: boolean) => void;
  onSeal?: () => void;
  endClarity?: () => void;
  settle?: (force: boolean) => boolean;
}

interface DropSpec {
  t0: number;
  dur: number;
  snuffR: number;
  outerR: number;
  hitR: number;
  final: boolean;
  reveal: boolean;
  fixedOffset?: [number, number];
}

// The same hand gesture passes from the real courtyard to the heard one.
// Four dodgeable attacks, then a caught stone. Only the subsequent exchange fells her.
const CALL = 1.02, PLAYABLE_VIEW = 2.82, SEAL = 7.48, LAST = 2.06;
const DROPS: DropSpec[] = [
  { t0: CALL, dur: 2.08, snuffR: 3.5, outerR: 10.2, hitR: 1.80, final: false, reveal: true, fixedOffset: [0.6, -2.8] },
  { t0: 3.10, dur: 1.46, snuffR: 3.9, outerR: 8.6, hitR: 1.80, final: false, reveal: false },
  { t0: 4.56, dur: 1.46, snuffR: 4.2, outerR: 7.0, hitR: 1.80, final: false, reveal: false },
  { t0: 6.02, dur: 1.46, snuffR: 4.5, outerR: 5.4, hitR: 1.80, final: false, reveal: false },
  { t0: SEAL, dur: LAST, snuffR: 0, outerR: 0, hitR: 0, final: true, reveal: false },
];
const TOTAL_DUR = SEAL + LAST;
const ease = THREE.MathUtils.smoothstep;

// Choose a clear approach axis for the descending hand. The rim stops on her guard, not on this floor mark.
export function sealPosition(hp: THREE.Vector3, toward: THREE.Vector3, clamp: GiantHandHost['clamp']) {
  const a = Math.atan2(toward.x - hp.x, toward.z - hp.z);
  let best = hp.clone(), score = -Infinity;
  for (const turn of [0, .52, -.52, 1.05, -1.05, 1.57, -1.57, 2.1, -2.1, 2.62, -2.62, Math.PI]) {
    const p = V3(hp.x + Math.sin(a + turn) * 2.72, 0, hp.z + Math.cos(a + turn) * 2.72);
    clamp(p, 1.24);
    const d = Math.hypot(p.x - hp.x, p.z - hp.z);
    if (d >= 2.45 && d <= 3.05) return p;
    if (d > score) { best = p; score = d; }
  }
  return best;
}

// Pick one azimuth for the whole insert. Clamping the camera position
// directly against a corner would bring the lens inside the actor.
export function insideLens(at: THREE.Vector3, yaw: number, distance: number, avoid?: THREE.Vector3) {
  let chosen = yaw, cost = Infinity;
  for (let k = 0; k < 32; k++) {
    const angle = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 16;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const x = at.x + dx * distance, z = at.z + dz * distance;
    const outside = Math.max(0, PLAY.x0 + .8 - x, x - PLAY.x1 + .8, PLAY.z0 + .8 - z, z - PLAY.z1 + .8);
    const ax = (avoid?.x ?? at.x) - at.x, az = (avoid?.z ?? at.z) - at.z;
    const d = ax * dx + az * dz;
    const blocked = d > .15 && d < distance + .4 && Math.abs(ax * dz - az * dx) < .94;
    const v = outside * 10 + (blocked ? 5 : 0) + Math.abs(angle - yaw);
    if (v < cost) { cost = v; chosen = angle; }
    if (cost === 0) break;
  }
  return chosen;
}

interface SavedLight {
  kind: 'key' | 'sky' | 'lamp';
  l: THREE.Light;
  i: number;
  d: number;
  fire: THREE.Mesh[];
}

export class GiantHandSequence {
  active = true;
  /** Only the close-up and the non-damaging seal own input. */
  locksInput = false;
  /** True once final stone hits and world goes pitch black */
  blackedOut = false;
  t = 0;

  private rcx: number;
  private rcz: number;
  private rig: GiantHandRig;
  private grid: ChessGrid;
  private warn: SquareDropWarn;
  private burstFx: HeardDebrisBurst;
  private landed: { mesh: THREE.Mesh; at: number }[] = [];
  private pebble?: THREE.Mesh;
  private impactAt = -1;
  private callerAngle = 0;
  private sealAngle = 0;
  private planted = false;
  private settleTime = 0;
  private cut = true;
  get hudVisible() { return this.t >= PLAYABLE_VIEW && !this.locksInput; }
  consumeCut() { const cut = this.cut; this.cut = false; return cut; }
  private savedLights: SavedLight[] = [];
  private bossHid = false;
  dropIdx = -1;
  private dropTarget = V3();
  private dropSlammed = false;
  private beatLast = -1;
  private camNow = { base: V3(), look: V3(), fov: 42 };
  private camInit = false;
  private doneCb: (() => void) | null = null;
  private disposed = false;

  constructor(private host: GiantHandHost, onDone?: () => void) {
    this.doneCb = onDone ?? null;
    this.rcx = (PLAY.x0 + PLAY.x1) * 0.5;
    this.rcz = (PLAY.z0 + PLAY.z1) * 0.5;
    const hx = (PLAY.x1 - PLAY.x0) * 0.5;
    const hz = (PLAY.z1 - PLAY.z0) * 0.5;

    heardBegin(this.rcx, this.rcz, true);
    HEARD.rise = 12;
    HEARDU.uHeardGlow.value = 0.65;
    const hp = host.heroPos();
    HEARDU.uHeardHero.value.set(hp.x, hp.z, 1.25);

    host.lights.updateMatrixWorld(true);
    host.lights.traverse(o => {
      const dl = o as THREE.DirectionalLight;
      const pl = o as THREE.PointLight;
      if (dl.isDirectionalLight && dl.castShadow) {
        this.savedLights.push({ kind: 'key', l: dl, i: dl.intensity, d: 0, fire: [] });
      } else if (dl.isDirectionalLight || (o as THREE.HemisphereLight).isHemisphereLight) {
        this.savedLights.push({ kind: 'sky', l: dl, i: dl.intensity, d: 0, fire: [] });
      } else if (pl.isPointLight && !pl.userData.pad && pl.distance > 0.05 && pl.intensity > 0.01) {
        this.savedLights.push({ kind: 'lamp', l: pl, i: pl.intensity, d: pl.distance, fire: brazierFlames(pl) ?? [] });
      }
    });

    this.rig = new GiantHandRig(true);
    this.rig.root.position.set(this.rcx, 18, this.rcz);
    this.rig.root.visible = false;
    this.rig.setFadeRange(10.5, 14.8);
    host.root.add(this.rig.root);
    if (host.caller) {
      this.callerAngle = insideLens(host.caller.home, host.caller.yaw + .24, 4, hp);
      this.locksInput = true;
      this.pebble = this.rig.spawnLandedStone(0, 0, 0);
      this.pebble.scale.setScalar(.104);
      this.pebble.visible = false;
      host.root.add(this.pebble);
    }

    this.grid = new ChessGrid(this.rcx, this.rcz, hx - 0.3, hz - 0.3);
    host.root.add(this.grid.mesh);

    this.warn = new SquareDropWarn();
    host.root.add(this.warn.group);

    this.burstFx = new HeardDebrisBurst();
    host.root.add(this.burstFx.mesh);

    this.grid.mesh.visible = false;
    if (host.caller) {
      audio.setSetpieceMusicGain(.56, .24);
      cue('breath', .78);
    }
    cue('snowWind', .62);
  }

  private applyDarkLevel(k: number) {
    const q = ease(k, 0, 1);
    HEARDU.uHeardSky.value = 1 - q;
    HEARDU.uHeardFar.value = q >= 0.75 ? -1 : (1 - q) * 14;
    for (const s of this.savedLights) {
      if (s.kind === 'key') s.l.intensity = s.i * (1 - q);
      else if (s.kind === 'sky') s.l.intensity = s.i * (1 + 0.65 * q);
      else if (s.kind === 'lamp') {
        const pl = s.l as THREE.PointLight;
        pl.distance = q >= 0.5 ? 0.01 : s.d;
        for (const f of s.fire) f.visible = q < 0.5;
      }
    }
  }

  /** North stays up during the playable interval. The two inserts frame the caller and the listener. */
  camPose(heroPos: THREE.Vector3, dt: number): { base: THREE.Vector3; look: THREE.Vector3; fov: number } {
    const t = this.t;
    let wantBase: THREE.Vector3;
    let wantLook: THREE.Vector3;
    let wantFov: number;

    if (!this.bossHid && this.host.caller) {
      const a = this.host.caller;
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), push = ease(t, 0, CALL);
      const face = a.home;
      const angle = this.callerAngle, r = 4 - .36 * push;
      wantBase = V3(face.x + Math.sin(angle) * r, 1.92 - .12 * push, face.z + Math.cos(angle) * r);
      wantLook = V3(face.x + fx * .3, 1.43 + .10 * push, face.z + fz * .3);
      wantFov = 35;
    } else if (t < PLAYABLE_VIEW) {
      // Reveal shot: low, pulled back to the south looking north-upward so the full 13.5m hand & gold sleeve dissolving into blackness fill the frame!
      const tx = this.dropIdx === 0 ? this.dropTarget.x : this.rcx;
      const tz = this.dropIdx === 0 ? this.dropTarget.z : this.rcz - 1.5;
      const cx = tx * 0.45 + heroPos.x * 0.55;
      const cz = Math.max(heroPos.z + 13.0, tz + 17.4);
      wantBase = V3(cx - 1.8, 4.95, cz);
      wantLook = V3(tx * 0.65 + heroPos.x * 0.35, 5.15, tz - 0.6);
      wantFov = 53;
      const edge = ease(heroPos.z, PLAY.z1 - 6, PLAY.z1 - 2);
      if (edge > 0) {
        wantBase.lerp(V3(heroPos.x, 16.1, heroPos.z + 2.6), edge);
        wantLook.lerp(V3(heroPos.x, 1.9, heroPos.z - 2.85), edge);
      }
    } else if (t < SEAL || !this.planted) {
      // Playable combat camera (Drops 2–4): clear overhead view so she moves/dashes freely while fingers & Go stone descend from top edge!
      wantBase = V3(heroPos.x * 0.65 + this.rcx * 0.35, 9.2, heroPos.z + 13.8);
      wantLook = V3(heroPos.x * 0.75 + this.rcx * 0.25, 1.45, heroPos.z - 1.2);
      const edge = ease(heroPos.z, PLAY.z1 - 7, PLAY.z1 - 2);
      if (edge > 0) {
        wantBase.lerp(V3(heroPos.x, 15.65, heroPos.z + 2.6), edge);
        wantLook.lerp(V3(heroPos.x, 1.35, heroPos.z - 2), edge);
      }
      wantFov = 45;
    } else {
      // Read the near rim, the guard and her yielding knees in profile.
      const angle = this.sealAngle;
      const mid = heroPos.clone().lerp(this.dropTarget, .31);
      const k = ease(t - SEAL, .43, 1.56);
      wantBase = V3(mid.x + Math.sin(angle) * 8.45, 4.6 - 2.05 * k, mid.z + Math.cos(angle) * 8.45);
      wantLook = V3(mid.x, 2.38 - 1.02 * k, mid.z);
      wantFov = 47 - 12 * k;
    }

    if (!this.camInit || this.cut) {
      this.camNow.base.copy(wantBase);
      this.camNow.look.copy(wantLook);
      this.camNow.fov = wantFov;
      this.camInit = true;
    } else {
      const spd = t < 1.1 ? 3.8 : t < 3.4 ? 3.2 : 5.5;
      const a = Math.min(1, dt * spd);
      this.camNow.base.lerp(wantBase, a);
      this.camNow.look.lerp(wantLook, a);
      this.camNow.fov += (wantFov - this.camNow.fov) * a;
    }
    return {
      base: this.camNow.base.clone(),
      look: this.camNow.look.clone(),
      fov: this.camNow.fov,
    };
  }

  update(dt: number) {
    if (!this.active || this.disposed) return;
    const hp = this.host.heroPos();
    const prev = this.t;
    this.t += dt;
    if (this.t >= SEAL && !this.planted) {
      if (!this.locksInput) {
        this.locksInput = true;
        this.host.onSeal?.();
        cue('breath', .92);
      }
      // Keep the player's actual dash/landing. No tracking stone during the last step.
      this.settleTime += dt;
      if (this.host.settle?.(this.settleTime >= 1.1) === false && this.settleTime < 1.1) {
        this.t = SEAL;
      } else {
        this.planted = true;
        this.dropTarget.copy(sealPosition(hp, this.host.caller?.home ?? V3(this.rcx, 0, this.rcz), this.host.clamp));
        const angle = Math.atan2(this.dropTarget.x - hp.x, this.dropTarget.z - hp.z);
        this.sealAngle = insideLens(hp.clone().lerp(this.dropTarget, .43), angle - (this.dropTarget.x < hp.x ? -1 : 1) * 1.85, 8.45);
        heardPing(hp.x, hp.z, { max: 3.32, speed: 8, line: .32, late: 1, ripple: true, isEcho: true });
        cue('land', .58);
      }
    }
    const t = this.t;
    if (!this.blackedOut) HEARDU.uHeardHero.value.set(hp.x, hp.z, 1.25);

    // Start on the human hand. Match the snap of his wrist to the first sound
    // in the yard, then let the same gesture reappear above her, out of scale.
    if (!this.bossHid && this.host.caller) {
      const a = this.host.caller;
      poseStoneCaller(a, Math.min(1, t / CALL));
      if (this.pebble) {
        this.pebble.visible = true;
        const lift = ease(t, .14, .48) - ease(t, .66, .84);
        this.pebble.position.copy(a.bonePos('handL', 0, -.183, .077));
        this.pebble.position.x += Math.sin(a.yaw) * .052 * lift;
        this.pebble.position.z += Math.cos(a.yaw) * .052 * lift;
        this.pebble.rotation.set(.52 * lift, a.yaw, 0, 'YXZ');
      }
      if (prev < .47 && t >= .47) cue('whoosh', .58);
      if (prev < .81 && t >= .81) { cue('stoneCarve', .94); audio.tone(89, .42, { to: 45, gain: .33 }); }
    }
    if (!this.bossHid && (t >= CALL || !this.host.caller)) {
      this.bossHid = true;
      this.locksInput = false;
      this.cut = true;
      if (this.pebble) this.pebble.visible = false;
      this.host.setBossVisible?.(false);
      this.grid.mesh.visible = true;
      heardSnuffOutside(this.rcx, this.rcz, 11.4);
      const source = this.host.caller?.home ?? hp;
      heardPing(source.x, source.z, { max: 13, speed: 17, line: .46, late: 1, mute: true });
      if (this.host.caller) {
        cue('bladeChorus', .89);
        audio.setSetpieceMusicGain(1, .85);
      }
      audio.tone(54, .94, { to: 28, gain: .50 });
    }
    if (prev < CALL + .68) this.applyDarkLevel((t - .76) / .85);
    if (this.bossHid && !this.blackedOut && this.impactAt < 0) {
      const b = Math.floor((t - CALL) / HEARD_BEAT);
      if (b !== this.beatLast) {
        this.beatLast = b;
        this.grid.setReveal(Math.min(16, Math.max(0, (b + 1) * 1.65)), .28);
      }
    }
    if (this.planted && this.host.listener) {
      const a = this.host.listener, u = Math.min(1, (t - SEAL) / LAST);
      const yaw = Math.atan2(this.dropTarget.x - hp.x, this.dropTarget.z - hp.z);
      const d = yaw - a.yaw;
      a.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 9);
      a.root.rotation.y = a.yaw;
      poseStoneBrace(a, u < .61 ? .58 * u / .61 : .58 + .42 * (u - .61) / .39);
    }
    // Afterimages sink back into the board. A player who stood their ground
    // must never be shown running through a stack of solid stones.
    for (const { mesh, at } of this.landed) {
      if (!mesh.visible) continue;
      const sink = Math.max(ease(t - at, .18, .85), 1 - ease(Math.hypot(hp.x - mesh.position.x, hp.z - mesh.position.z), .82, 1.65));
      mesh.scale.y = Math.min(mesh.scale.y, 1 - sink * .965);
      mesh.visible = t - at < .85;
    }

    if (!this.blackedOut) this.burstFx.update(dt);

    // Drive active drop (Drops 1..5)
    let curIdx = -1;
    for (let i = 0; i < DROPS.length; i++) {
      const d = DROPS[i];
      if ((!d.final || this.planted) && t >= d.t0 && t < d.t0 + d.dur) { curIdx = i; break; }
    }

    if (curIdx >= 0) {
      const spec = DROPS[curIdx];
      if (curIdx !== this.dropIdx) {
        this.dropIdx = curIdx;
        this.dropSlammed = false;
        this.rig.root.visible = true;
        this.rig.setHasStone(true);
        this.rig.setOpen(0);
        this.rig.setFadeRange(spec.reveal ? 11.0 : 8.0, spec.reveal ? 15.8 : 11.4);
        if (spec.final) {
          // The closing mark was fixed once, when both boots reached the ground.
          this.warn.hide();
        } else if (spec.fixedOffset) {
          this.dropTarget.set(hp.x + spec.fixedOffset[0], 0, hp.z + spec.fixedOffset[1]);
        } else {
          this.dropTarget.set(hp.x, 0, hp.z);
        }
        if (!spec.final) this.host.clamp(this.dropTarget, 1.5);
        cue('whoosh', spec.final ? 0.9 : 0.55);
      }

      const u = Math.max(0, Math.min(1, (t - spec.t0) / spec.dur));
      if (spec.final && prev < spec.t0 + .52 * spec.dur && u >= .52) cue('swingHeavy', .86);
      const tx = this.dropTarget.x, tz = this.dropTarget.z;
      const hoverY = spec.reveal ? 2.05 : 3.55;
      const liftY = hoverY + 1.00;
      const highY = 12.8;

      let handY = highY;
      let pitch = 0;
      let roll = 0;
      let open = 0;

      if (u < 0.36) {
        // 1. Descend & hover
        const k = u / 0.36;
        const e = 1 - Math.pow(1 - k, 3);
        handY = highY + (hoverY - highY) * e;
        pitch = -0.04 * (1 - e);
        if (!spec.final) this.warn.set(tx, tz, spec.hitR, u / 0.61, false);
      } else if (u < 0.52) {
        // 2. Anticipation lift (微微一抬)
        const k = (u - 0.36) / 0.16;
        const e = k * k * (3 - 2 * k);
        handY = hoverY + (liftY - hoverY) * e;
        pitch = -0.15 * e;
        roll = -0.05 * e;
        if (!spec.final) this.warn.set(tx, tz, spec.hitR, u / 0.61, k > 0.35);
      } else if (u < 0.61) {
        // 3. Heavy plunge (落)
        const k = (u - 0.52) / 0.09;
        const e = k * k * k;
        handY = liftY * (1 - e);
        pitch = -0.15 + 0.22 * e;
        roll = -0.05 * (1 - e);
        if (!spec.final) this.warn.set(tx, tz, spec.hitR, 1, true);
      } else if (u < 0.75) {
        // 4. Heavy impact hold (砸到底的一顿)
        handY = 0;
        const k = (u - 0.61) / 0.14;
        pitch = 0.07 * (1 - k);
      } else {
        // 5. Withdraw. The final stone remains pinched as the tableau fades.
        const k = (u - 0.75) / 0.25;
        const e = k * k;
        open = Math.min(1, k * 2.2);
        handY = highY * e;
        pitch = -0.06 * k;
      }

      if (!this.blackedOut) {
        // At the south parapet we look down more steeply. Bring the sleeve
        // in from upstage, keeping the targeted square and the listener clear.
        const slope = spec.final ? 0 : ease(hp.z, PLAY.z1 - 7, PLAY.z1 - 2);
        this.rig.root.position.set(tx, handY, tz - .62 * handY * slope);
        this.rig.setPitch(pitch - .55 * slope, roll);
        this.rig.setOpen(spec.final ? 0 : open);
        const contact = spec.final && this.host.listener ? this.rig.pressGuard(this.host.listener, u) : undefined;
        if (!this.dropSlammed && u >= .61) {
          this.dropSlammed = true;
          this.onSlam(spec, tx, tz, contact);
        }
      }
    } else if (t > 0.85 && !this.blackedOut) {
      this.warn.hide();
    }

    if (this.impactAt >= 0 && !this.blackedOut) {
      const age = t - this.impactAt;
      // The last island collapses inwards. Leave the guard visible for a beat.
      const radius = 7 * (1 - ease(age, .05, .54));
      if (age >= .47) this.rig.root.visible = false;
      heardSnuffOutside(hp.x, hp.z, radius);
      if (age >= .55) {
        this.blackedOut = true;
        this.grid.mesh.visible = this.burstFx.mesh.visible = false;
        for (const { mesh } of this.landed) mesh.visible = false;
        heardSnuff(this.rcx, this.rcz, 50);
        HEARDU.uHeardHero.value.set(0, 0, 0);
        HEARDU.uHeardSky.value = 0;
        HEARDU.uHeardFar.value = -1;
      }
    }
    if (HEARD.on) {
      const fade = this.impactAt < 0 ? 1 : 1 - ease(t - this.impactAt, .12, .55);
      HEARDU.uHeardAmbience.value = .18 * ease(t, .8, 1.8) * fade;
      heardUpdate(dt);
      if (fade > 0) heardKeepVisible(hp.x, hp.z, .67 * fade);
    }

    if (t >= TOTAL_DUR) {
      this.finish();
    }
  }

  private onSlam(spec: DropSpec, tx: number, tz: number, contact?: THREE.Vector3) {
    this.warn.hide();

    if (spec.final) {
      this.impactAt = this.t;
      const p = contact ?? V3(tx, .3, tz);
      fxSparks(p, 0xffe6ac, 16, 3.4);
      heardPing(p.x, p.z, { max: 4.3, speed: 18, line: .62, late: 0, mute: true });
      shake(.28);
      cue('parry', .96);
      cue('wallSlam', .82);
      audio.tone(52, .55, { to: 19, gain: .64 });
      return;
    }

    this.rig.setHasStone(false);
    const stone = this.rig.spawnLandedStone(tx, tz, 0);
    this.host.root.add(stone);
    if (Math.hypot(this.host.heroPos().x - tx, this.host.heroPos().z - tz) < 1.5) stone.scale.y = .045;
    this.landed.push({ mesh: stone, at: this.t });

    shake(0.42);
    hitstop(0.042);
    cue('wallSlam', 0.95);
    cue('boom', 0.78);
    audio.tone(48, 0.42, { to: 22, gain: 0.72 });

    this.burstFx.burst(tx, tz, 18, .69);
    this.host.blocks.debris.burst(
      V3(tx, 0.25, tz),
      [0x242a38, 0x3b4458, 0xc8d2e2, 0x8a94a6],
      { n: 24, big: 6, speed: 5.2, up: 4.0, spread: 1.15, size: 0.14, floor: 0 },
    );
    this.host.blocks.scar(tx, tz, 'slam', { r: 2.0 });
    fxSmoke(V3(tx, 0.22, tz), 0xcad6e8, 8, { r: 1.15, spd: 2.2, up: 0.9, s: 0.38, life: 0.55, alpha: 0.5 });
    fxSparks(V3(tx, 0.35, tz), 0xffe4a0, 10, 4.5);

    heardSnuff(tx, tz, spec.snuffR);
    if (spec.outerR > 0) heardSnuffOutside(this.rcx, this.rcz, spec.outerR);
    heardPing(tx, tz, { max: spec.snuffR + 1.8, speed: 22, line: 1.0, bold: true, late: 0, mute: true });

    const hp = this.host.heroPos();
    if (!this.host.heroDodge() && Math.max(Math.abs(hp.x - tx), Math.abs(hp.z - tz)) <= spec.hitR + 0.35) {
      this.host.hurtHeroNonLethal(15, V3(tx, 0, tz));
    }
  }

  finish() {
    if (!this.active) return;
    this.active = false;
    this.locksInput = false;
    const cb = this.doneCb;
    this.doneCb = null;
    this.dispose();
    cb?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.locksInput = false;
    if (this.host.caller && !this.bossHid) audio.setSetpieceMusicGain(1, .15);
    this.rig.dispose();
    this.grid.dispose();
    this.warn.dispose();
    this.burstFx.dispose();
    this.pebble?.removeFromParent();
    for (const { mesh } of this.landed) mesh.removeFromParent();
    this.landed.length = 0;
    for (const s of this.savedLights) {
      s.l.intensity = s.i;
      if (s.kind === 'lamp') {
        (s.l as THREE.PointLight).distance = s.d;
        for (const f of s.fire) f.visible = true;
      }
    }
    this.savedLights.length = 0;
    this.host.setBossVisible?.(true);
    this.host.endClarity?.();
    if (HEARD.on) heardEnd();
  }
}
