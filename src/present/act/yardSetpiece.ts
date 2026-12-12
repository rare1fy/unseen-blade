// 北一首领场 · 捉夫囚营 · 厉锋（nr1_boss_yard / nr1_yard）首领场动态演出与望楼倒塌/滚木火障系统：
//   1. 远：囚营立于黄土塬塬边，北/东低木栅望见塬下蜿蜒官道、36 名铁索民夫长队与零星火把、天边双崖隘口与金橙黄昏天际；
//   2. 大（不做巨像）：场内西侧立四层原木望楼（带顶棚与吊挂铜锣），北栅东侧码成小山的粗大滚木垛（单木比人粗），北栅西侧设两座囚笼关押民夫；
//   3. 变：厉锋 60% 血破铁阵进二阶段触发约 3.9s 转场演出（可跳过，期间主角无敌）：
//      - 滚木垛拦木崩断，地面亮出橙金长条预警道，5 根巨木相继翻滚冲出；
//      - 北线两根巨木直接撞碎两座囚笼与半边北木栅，6 名体素民夫趁乱翻过倒塌栅栏沿塬边小道逃离消失（纯表现不参战）；
//      - 另 3 根巨木滚停在场中燃起真像素橙金 Blaze 火焰，成为二阶段固定、清晰、可跳越的矮火障；
//      - 地面亮出斜向落点预警，四层望楼被铁索猛扯倒塌（topple）横砸场中，把演武坪斜隔成两半、只留两头绕行！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { BattleActor } from '../bestiary/battle';
import { resetPose } from '../actors/rig';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { YARD_TOWER_POS, YARD_PILE_POS } from '../asm/north/nr1_yard_vista';
import { Blaze } from './title';
import type { Solids, Solid } from './solids';
import { fxChips, fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';

const Y_VOX = 0.14; // 14cm bold raw-timber voxel scale (2x scene voxel: crisp logs, timber joints, bronze gong)
const TOWER_X = YARD_TOWER_POS[0];
const TOWER_Z = YARD_TOWER_POS[1];
const PILE_X = YARD_PILE_POS[0];
const PILE_Z = YARD_PILE_POS[1];
const TOWER_FALL_YAW = -0.34; // leans & crashes diagonally East-Southeast across center of arena!

// Bright weathered raw-timber & forged iron palette (pops 1-2 stops brighter than darkened ash-ochre yard floor!)
const WD = {
  deep:   0x382a1c, // deep timber shadow / notched joints
  dark:   0x5a432b, // weathered bark / lower posts
  bark:   0x7a5c3c, // primary raw log timber
  mid:    0x98744c, // sunlit weathered pine beams
  light:  0xb99262, // bright plank tops & deck rails
  cutEnd: 0xd8b882, // pale fresh-cut log cross-section rings!
  thatch: 0x866d46, // roof timber planks
  thatchL:0xa88b5a, // roof ridge boards
  iron:   0x5d6772, // cool grey forged iron bands & chains
  ironHi: 0x8793a0, // iron specular edge
  gong:   0xd8ad46, // warm burnished bronze alarm gong
  gongHi: 0xf4cf6c, // gong boss highlight
  char:   0x231d19, // scorched drag track / charred bark
  ember:  0xff8e24, // glowing coal seam on burning logs
  emberHi:0xffdc68, // bright orange-gold ember heart
  cloth:  0x342f2c, // captive conscript tunic
  clothL: 0x4d453e,
  hat:    0xa68e66, // straw hat
  skin:   0x9c7f62,
};

const WOOD_CHIPS = [WD.mid, WD.light, WD.cutEnd, WD.dark];
const FIRE_CHIPS = [WD.char, WD.ember, WD.emberHi, WD.mid];

export interface YardHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY: () => number;
  placeHeroSafe: (x: number, z: number) => void;
  ensureFoesSafe: () => void;
  hurtHero: (dmg: number, from: THREE.Vector3) => void;
  setHeroInv: (s: number) => void;
}

export interface YardCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface RollingLog {
  mesh: THREE.Group;
  warn: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  rollAxis: THREE.Vector3;
  yaw: number;
  startT: number;
  endT: number;
  smashesCages?: boolean;
  burns?: boolean;
  blaze?: Blaze;
  solid?: Solid;
  started: boolean;
  stopped: boolean;
  hx: number;
  hz: number;
}

interface FleeingConscript {
  actor: BattleActor;
  mesh: THREE.Object3D;
  cageIdx: number;
  start: THREE.Vector3;
  gatePt: THREE.Vector3;
  endPt: THREE.Vector3;
  delay: number;
  dur: number;
  freed: boolean;
  gone: boolean;
  idleYaw: number;
  seed: number;
}

function smooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function finishVox(w: VoxWorld, glowI = 1.4, cast = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowI })) {
    m.castShadow = cast;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Build the standing low foundation stump of the 4-story watchtower (stays behind when upper structure topples!). */
function buildTowerStump(): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  // Heavy rammed-earth & timber footing pad + 4 splintered base post stubs
  w.box(-10, 0, -10, 10, 2, 10, WD.deep);
  w.box(-9, 2, -9, 9, 3, 9, WD.dark);
  for (const sx of [-7, 7]) {
    for (const sz of [-7, 7]) {
      w.box(sx - 2, 0, sz - 2, sx + 2, 5, sz + 2, WD.bark);
      w.box(sx - 1, 5, sz - 1, sx + 1, 6, sz + 1, WD.cutEnd);
      // Forged iron corner anchor bands
      w.box(sx - 2, 3, sz - 2, sx + 2, 3, sz + 2, WD.iron);
    }
  }
  const g = finishVox(w, 1.0, true);
  g.position.set(TOWER_X, 0, TOWER_Z);
  g.rotation.y = TOWER_FALL_YAW;
  g.name = 'yardTowerStump';
  return g;
}

/** Build the 4-story (~7.4m tall) raw-timber Watchtower (望楼) with tiered balconies, canopy roof & hanging bronze gong! */
function buildTowerUpper(): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  // 4 towering square corner log pillars (y = 0 .. 44 => ~6.2m shaft + roof up to y = 53 => ~7.4m!)
  for (const sx of [-7, 7]) {
    for (const sz of [-7, 7]) {
      bx(sx - 1, 0, sz - 1, sx + 1, 43, sz + 1, WD.bark);
      bx(sx - 1, 0, sz + 1, sx + 1, 43, sz + 1, WD.mid); // bright camera-facing highlight edge
      // Cool grey forged iron collar straps at every story!
      for (const y of [10, 21, 32, 41]) {
        bx(sx - 2, y, sz - 2, sx + 2, y + 1, sz + 2, WD.iron);
      }
    }
  }

  // Story 1 & Story 2 horizontal structural tie-beams + orthogonal step-braces + climbing ladder!
  for (const sy of [11, 22]) {
    bx(-8, sy, -8, 8, sy + 1, -6, WD.mid);
    bx(-8, sy,  6, 8, sy + 1,  8, WD.light);
    bx(-8, sy, -8, -6, sy + 1, 8, WD.mid);
    bx( 6, sy, -8,  8, sy + 1, 8, WD.light);
    // Mid-floor plank walkway
    bx(-6, sy + 1, -6, 6, sy + 1, 6, WD.dark);
    // Orthogonal brace struts (pure horizontal/vertical!)
    bx(-5, sy - 4, 6, -3, sy - 1, 7, WD.mid);
    bx( 3, sy - 4, 6,  5, sy - 1, 7, WD.mid);
  }

  // Exterior notched wooden ladder ascending front-right flank (y = 1..33)
  bx(2, 1, 8, 2, 33, 8, WD.light);
  bx(5, 1, 8, 5, 33, 8, WD.light);
  for (let ly = 3; ly <= 31; ly += 4) bx(2, ly, 8, 5, ly, 8, WD.cutEnd);

  // Story 3 Cantilevered Watch Deck & Timber Parapet (y = 32..38, wider silhouette!)
  bx(-10, 32, -10, 10, 33, 10, WD.mid);
  bx(-10, 33, -10, 10, 33, 10, WD.light);
  // Battlement timber parapet rail on all 4 sides
  bx(-10, 34, -10, 10, 37, -9, WD.bark);
  bx(-10, 34,  9,  10, 37, 10, WD.mid);
  bx(-10, 34, -10, -9, 37, 10, WD.bark);
  bx(  9, 34, -10, 10, 37, 10, WD.mid);
  bx(-10, 37, -10, 10, 37, 10, WD.cutEnd); // bright top rail!
  // Open center floor hollow inside parapet
  w.box(-8, 34, -8, 8, 37, 8, null);

  // Story 4 Belfry Hanging Bronze Alarm Gong (吊着的铜锣, y = 37..42, right in center-front!)
  bx(-5, 42, 0, 5, 43, 1, WD.light); // horizontal gong crossbeam
  bx(-1, 40, 0, 1, 42, 1, WD.ironHi); // iron hanging chain
  bx(-3, 35, 0, 3, 40, 1, WD.gong);   // big bright burnished bronze gong disc!
  bx(-2, 36, -1, 2, 39, 2, WD.gongHi);
  bx(-1, 37, -1, 1, 38, 2, WD.emberHi, 0.55); // catches sunset gleam!

  // Story 4 Tiered Timber Canopy Roof (顶棚, y = 44..53, unmistakable watchtower silhouette in top-down 35°!)
  bx(-12, 44, -12, 12, 45, 12, WD.dark);
  bx(-12, 45, -12, 12, 45, 12, WD.light);
  bx(-10, 46, -10, 10, 47, 10, WD.thatch);
  bx(-10, 47, -10, 10, 47, 10, WD.thatchL);
  bx(-7,  48, -7,   7, 49,  7, WD.thatch);
  bx(-7,  49, -7,   7, 49,  7, WD.thatchL);
  bx(-4,  50, -4,   4, 51,  4, WD.mid);
  bx(-4,  51, -4,   4, 51,  4, WD.cutEnd);
  // Roof ridge finial post + iron signal ring
  bx(-1, 52, -1, 1, 54, 1, WD.ironHi);

  const g = finishVox(w, 1.3, true);
  g.name = 'yardTowerUpper';
  return g;
}

/** Build ONE massive raw timber log thicker than a person (~1.26m diameter × 4.0m long, axis along local X). */
function buildGiantLog(lenCells = 28, charred = false): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  const hx = Math.floor(lenCells / 2);
  const bCol = charred ? WD.char : WD.bark;
  const mCol = charred ? WD.dark : WD.mid;
  const lCol = charred ? WD.bark : WD.light;
  // Stepped orthogonal octagonal-look thick round log cross-section (9x9 cells => ~1.26m diameter!)
  w.box(-hx, -4, -2, hx, 4, 2, bCol);
  w.box(-hx, -2, -4, hx, 2, 4, mCol);
  w.box(-hx, -3, -3, hx, 3, 3, lCol);
  // Pale creamy cut-timber cross-section end caps on both ends so every log reads immediately as raw timber!
  for (const s of [-1, 1]) {
    const ex = s * hx;
    w.box(ex, -3, -2, ex, 3, 2, WD.cutEnd);
    w.box(ex, -2, -3, ex, 2, 3, WD.cutEnd);
    w.box(ex, -1, -1, ex, 1, 1, WD.mid);
  }
  // Cool grey iron binding straps around log
  for (const ix of [-Math.floor(hx * 0.55), Math.floor(hx * 0.55)]) {
    w.box(ix, -4, -3, ix, 4, 3, WD.iron);
    w.box(ix, -3, -4, ix, 3, 4, WD.ironHi);
  }
  if (charred) {
    // Glowing orange-gold burning ember cracks along top of log!
    w.box(-hx + 3, 4, -1, hx - 3, 4, 1, WD.ember, 1);
    w.box(-Math.floor(hx * 0.4), 4, 0, Math.floor(hx * 0.4), 4, 0, WD.emberHi, 1);
  }
  const g = finishVox(w, 1.5, true);
  return g;
}

/** Build the Phase-1 stacked mountain of giant rolling logs (滚木垛) with timber stopper stakes & iron chains! */
function buildLogMountain(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'yardLogMountain';
  // 3 stacked tiers: 3 bottom logs, 2 middle logs, 1 peak log + heavy braced stopper stakes in front!
  const offsets: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0.62, -1.25], [0, 0.62, 0.0], [0, 0.62, 1.25],
    [0, 1.72, -0.62], [0, 1.72, 0.62],
    [0, 2.82, 0.0],
  ];
  // Build all 6 logs + timber stopper rack in ONE merged VoxWorld (1 draw call!)
  const w = new VoxWorld(Y_VOX, true);
  const hx = 16; // ~4.5m wide timber mountain!
  for (const [, oy, oz] of offsets) {
    const yc = Math.round(oy / Y_VOX);
    const zc = Math.round(oz / Y_VOX);
    w.box(-hx, yc - 4, zc - 2, hx, yc + 4, zc + 2, WD.bark);
    w.box(-hx, yc - 2, zc - 4, hx, yc + 2, zc + 4, WD.mid);
    w.box(-hx, yc - 3, zc - 3, hx, yc + 3, zc + 3, WD.light);
    for (const s of [-1, 1]) {
      const ex = s * hx;
      w.box(ex, yc - 3, zc - 2, ex, yc + 3, zc + 2, WD.cutEnd);
      w.box(ex, yc - 2, zc - 3, ex, yc + 2, zc + 3, WD.cutEnd);
    }
    for (const ix of [-9, 9]) {
      w.box(ix, yc - 4, zc - 3, ix, yc + 4, zc + 3, WD.iron);
    }
  }
  // Front braced stopper stakes (拦木) & cool iron chain holding the pile back in Phase 1
  for (const sx of [-12, 0, 12]) {
    w.box(sx - 1, 0, 13, sx + 1, 18, 15, WD.dark);
    w.box(sx - 1, 17, 13, sx + 1, 19, 15, WD.cutEnd);
  }
  w.box(-14, 12, 13, 14, 13, 15, WD.ironHi); // horizontal iron restraint chain!

  const mesh = finishVox(w, 1.0, true);
  g.add(mesh);
  g.position.set(PILE_X, 0, PILE_Z);
  return g;
}

/** Build a slatted wooden Prison Cage (囚笼) with iron lock bar (1 draw call). */
function buildPrisonCage(): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  // Base sill & corner posts (~2.8m × 2.4m × 2.3m)
  w.box(-10, 0, -8, 10, 1, 8, WD.dark);
  for (const sx of [-10, 10]) {
    for (const sz of [-8, 8]) {
      w.box(sx - 1, 0, sz - 1, sx + 1, 16, sz + 1, WD.mid);
    }
  }
  // Vertical wooden cage bars all around (clear view of captive conscripts inside!)
  for (let x = -7; x <= 7; x += 3) {
    w.box(x, 1, -8, x, 15, -8, WD.bark);
    w.box(x, 1,  8, x, 15,  8, WD.light);
  }
  for (let z = -5; z <= 5; z += 3) {
    w.box(-10, 1, z, -10, 15, z, WD.bark);
    w.box( 10, 1, z,  10, 15, z, WD.light);
  }
  // Top timber frame + iron shackles & lock
  w.box(-11, 16, -9, 11, 17, 9, WD.mid);
  w.box(-9, 16, -7, 9, 17, 7, null);
  w.box(-2, 7, 8, 2, 10, 9, WD.ironHi); // heavy iron padlock plate on front!
  return finishVox(w, 1.0, true);
}

/** Build the smashable west-north wooden palisade section (x = -11.2 .. -0.6, z = -14.35). */
function buildBreakablePalisade(): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  const x0 = Math.round(-11.0 / Y_VOX);
  const x1 = Math.round(-0.8 / Y_VOX);
  // Horizontal top & bottom palisade rails + spaced vertical sharpened timber stakes (max y = 10 => ~1.4m, low enough to see road!)
  w.box(x0, 3, -1, x1, 4, 1, WD.mid);
  w.box(x0, 7, -1, x1, 8, 1, WD.light);
  for (let x = x0; x <= x1; x += 4) {
    w.box(x, 0, -1, x + 1, 9, 1, WD.bark);
    w.box(x, 9, -1, x + 1, 10, 1, WD.cutEnd);
  }
  const g = finishVox(w, 1.0, true);
  g.position.set(0, 0, -14.35);
  g.name = 'yardBreakablePalisade';
  return g;
}

/** Build smashed Phase-2 wreckage (broken cage slats, downed palisade timbers, scorched log drag tracks!). */
function buildSmashedWreckage(): THREE.Group {
  const w = new VoxWorld(Y_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / Y_VOX);
  const cz = (m: number) => Math.round(m / Y_VOX);

  // Shattered prison cage beams strewn around (-8.4, -11.4) & (-4.0, -11.4)
  for (const [kx, kz] of [[-8.4, -11.4], [-4.0, -11.4]] as const) {
    const x = cx(kx), z = cz(kz);
    bx(x - 10, 0, z - 6, x + 6, 1, z - 4, WD.bark);
    bx(x - 7, 0, z + 3, x + 9, 1, z + 5, WD.light);
    bx(x - 9, 0, z - 5, x - 7, 3, z + 4, WD.mid);
    bx(x + 4, 0, z - 7, x + 7, 2, z + 2, WD.dark);
    bx(x - 2, 0, z - 1, x + 2, 1, z + 1, WD.iron);
  }
  // Toppled palisade logs knocked north onto the cliff lip (clear visual breach!)
  bx(cx(-10.2), 0, cz(-15.0), cx(-6.8), 1, cz(-14.2), WD.bark);
  bx(cx(-6.2), 0, cz(-15.3), cx(-2.4), 1, cz(-14.5), WD.light);

  // Subtle compact scorched ember beds directly beneath each of the 3 stationary burning logs (clean orthogonal blocks, zero diagonal staircases!)
  for (const [lx, lz] of [[7.4, -1.6], [4.8, 5.6], [-5.8, 5.4]] as const) {
    const x = cx(lx), z = cz(lz);
    bx(x - 14, 0, z - 6, x + 14, 0, z + 6, WD.char);
    bx(x - 11, 0, z - 4, x + 11, 0, z + 4, WD.deep);
  }
  const g = finishVox(w, 1.0, false);
  g.position.y = 0.015;
  g.visible = false;
  g.name = 'yardSmashedWreckage';
  return g;
}

const YARD_CAPTIVE_KINDS = ['nr_captive_a', 'nr_captive_b', 'nr_captive_c'] as const;

/** 3.5cm 细体素囚笼民夫蹲伏姿态（纯 FK，微躬身抬眼张望、双腕戴铐缩在囚笼木栏后瑟缩） */
function poseYardCaptiveCrouch(a: BattleActor, t: number, seed: number) {
  const b = a.bones;
  resetPose(b);
  const trem = Math.sin(t * (4.6 + (seed % 3) * 0.6) + seed * 1.9) * 0.025;
  a.body.rotation.set(0, 0, trem * 0.45);
  if (b.hips) b.hips.position.y -= 0.27;
  if (b.spine) b.spine.rotation.set(0.22, trem * 0.45, 0);
  if (b.chest) b.chest.rotation.set(0.14, -trem * 0.35, 0);
  if (b.head) b.head.rotation.set(0.06, Math.sin(t * 1.2 + seed * 2.3) * 0.16, trem * 0.5);
  if (b.legL) b.legL.rotation.set(-1.22, 0.18, 0.10);
  if (b.shinL) b.shinL.rotation.set(1.80, 0, 0);
  if (b.footL) b.footL.rotation.set(-0.58, 0, 0);
  if (b.legR) b.legR.rotation.set(-1.22, -0.18, -0.10);
  if (b.shinR) b.shinR.rotation.set(1.80, 0, 0);
  if (b.footR) b.footR.rotation.set(-0.58, 0, 0);
  if (b.armL) b.armL.rotation.set(-0.74, -0.28, -0.14);
  if (b.foreL) b.foreL.rotation.set(-0.82, -0.22, 0);
  if (b.armR) b.armR.rotation.set(-0.74, 0.28, 0.14);
  if (b.foreR) b.foreR.rotation.set(-0.82, 0.22, 0);
}

/** 3.5cm 细体素逃生民夫前奔跃栅姿态（纯 FK 真跑姿） */
function poseYardCaptiveSprint(a: BattleActor, phase: number) {
  const b = a.bones;
  resetPose(b);
  const s = Math.sin(phase);
  a.body.rotation.set(0, 0, s * 0.06);
  if (b.hips) b.hips.position.y += Math.abs(Math.cos(phase)) * 0.06 - 0.06;
  if (b.spine) b.spine.rotation.set(0.30, -s * 0.12, 0);
  if (b.chest) b.chest.rotation.set(0.16, s * 0.10, 0);
  if (b.head) b.head.rotation.set(-0.14, 0, 0);
  if (b.legL) b.legL.rotation.set(s * 0.84 - 0.16, 0.06, 0.04);
  if (b.shinL) b.shinL.rotation.set(Math.max(0, -s) * 0.96 + 0.24, 0, 0);
  if (b.footL) b.footL.rotation.set(-0.14, 0, 0);
  if (b.legR) b.legR.rotation.set(-s * 0.84 - 0.16, -0.06, -0.04);
  if (b.shinR) b.shinR.rotation.set(Math.max(0, s) * 0.96 + 0.24, 0, 0);
  if (b.footR) b.footR.rotation.set(-0.14, 0, 0);
  if (b.armL) b.armL.rotation.set(-0.76 + s * 0.26, -0.24, -0.12);
  if (b.foreL) b.foreL.rotation.set(-0.84, -0.18, 0);
  if (b.armR) b.armR.rotation.set(-0.76 - s * 0.26, 0.24, 0.12);
  if (b.foreR) b.foreR.rotation.set(-0.84, 0.18, 0);
}

/** Build a bright glowing orange-gold orthogonal warning strip (matches Li Feng's rolling-log fire lanes!). */
function buildWarnStrip(width: number, length: number, col = 0xff8c24): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.visible = false;
  m.renderOrder = 5;
  m.userData.noBatch = true;
  return m;
}

export class YardSetpiece {
  private group = new THREE.Group();
  private towerStump: THREE.Group;
  private towerPivot = new THREE.Group();
  private towerUpper: THREE.Group;
  private towerWarn: THREE.Mesh;
  private logMountain: THREE.Group;
  private cages: THREE.Group[] = [];
  private palisade: THREE.Group;
  private smashedWreckage: THREE.Group;
  private rollingLogs: RollingLog[] = [];
  private conscripts: FleeingConscript[] = [];
  private fireLights: THREE.PointLight[] = [];

  private towerSolidP1: Solid | null = null;
  private pileSolidP1: Solid | null = null;
  private cageSolidsP1: Solid[] = [];
  private fallenTowerSolids: Solid[] = [];

  private introT = 0;
  private readonly introDur = 3.10;
  private _introActive = true;

  private shiftT = 0;
  private readonly shiftDur = 3.95;
  private _shiftActive = false;
  private _shifted = false;
  private pileReleased = false;
  private cagesSmashed = false;
  private towerFallStarted = false;
  private towerLanded = false;
  private timeAcc = 0;
  private fireBurnCd = 0;

  constructor(private host: YardHost, playIntro = true) {
    this._introActive = playIntro;
    this.group.name = 'yardSetpiece';
    host.root.add(this.group);

    // 1) 4-Story Timber Watchtower (望楼) on the west-north side
    this.towerStump = buildTowerStump();
    this.towerUpper = buildTowerUpper();
    this.towerPivot.position.set(TOWER_X, 0.42, TOWER_Z);
    this.towerPivot.rotation.y = TOWER_FALL_YAW;
    this.towerPivot.add(this.towerUpper);
    this.group.add(this.towerStump, this.towerPivot);

    // Diagonal landing warning rectangle for the watchtower topple (center at (-4.8, -2.3))
    this.towerWarn = buildWarnStrip(9.8, 3.2, 0xff761c);
    this.towerWarn.position.set(-4.6, 0.08, -2.2);
    this.towerWarn.rotation.y = TOWER_FALL_YAW;
    this.group.add(this.towerWarn);

    this.towerSolidP1 = host.solids.add({ kind: 'cover', shape: 'box', x: TOWER_X, z: TOWER_Z, hx: 1.55, hz: 1.55, maxY: 7.4, baseY: 0, slam: true });

    // 2) Rolling Log Mountain (滚木垛) by the north-east palisade
    this.logMountain = buildLogMountain();
    this.group.add(this.logMountain);
    this.pileSolidP1 = host.solids.add({ kind: 'cover', shape: 'box', x: PILE_X, z: PILE_Z, hx: 2.35, hz: 1.95, maxY: 3.4, baseY: 0, slam: true });

    // 3) 2 Wooden Prison Cages (囚笼) + Smashable West-North Palisade + 6 Captive Conscripts
    const cageSpots: ReadonlyArray<readonly [number, number]> = [[-8.4, -11.4], [-4.0, -11.4]];
    for (let i = 0; i < cageSpots.length; i++) {
      const [cx, cz] = cageSpots[i];
      const cg = buildPrisonCage();
      cg.position.set(cx, 0, cz);
      this.group.add(cg);
      this.cages.push(cg);
      this.cageSolidsP1.push(host.solids.add({ kind: 'cover', shape: 'box', x: cx, z: cz, hx: 1.45, hz: 1.15, maxY: 2.3, baseY: 0, slam: true }));
    }

    this.palisade = buildBreakablePalisade();
    this.smashedWreckage = buildSmashedWreckage();
    this.group.add(this.palisade, this.smashedWreckage);

    // 6 articulated 3.5cm fine_kit conscripts inside the 2 cages (3 per cage) who sprint out over the broken fence when cages shatter!
    const conscriptOffsets: ReadonlyArray<readonly [number, number, number, number]> = [
      [0, -0.65, -0.35, 0.05], [0, 0.05, 0.35, 0.18], [0, 0.65, -0.20, 0.30],
      [1, -0.60,  0.25, 0.08], [1, 0.10, -0.35, 0.22], [1, 0.68,  0.20, 0.34],
    ];
    for (let i = 0; i < conscriptOffsets.length; i++) {
      const [ci, ox, oz, delay] = conscriptOffsets[i];
      const [cx, cz] = cageSpots[ci];
      const actor = new BattleActor(YARD_CAPTIVE_KINDS[i % YARD_CAPTIVE_KINDS.length]);
      actor.root.name = `yardCageCaptive_${i}`;
      const start = V3(cx + ox, 0, cz + oz);
      const idleYaw = ((i % 3) - 1) * 0.26;
      actor.home.copy(start);
      actor.off.set(0, 0, 0);
      actor.yaw = idleYaw;
      actor.root.position.copy(start);
      actor.root.rotation.y = idleYaw;
      actor.setRunning(false);
      poseYardCaptiveCrouch(actor, 0, i);
      this.group.add(actor.root);
      this.conscripts.push({
        actor,
        mesh: actor.root,
        cageIdx: ci,
        start,
        gatePt: V3(cx + ox * 0.6, 0.1, -14.6),
        endPt: V3(-5.2 + (i - 2.5) * 1.1, -7.2, -24.5 - (i % 3) * 1.8),
        delay,
        dur: 1.55 + (i % 3) * 0.18,
        freed: false,
        gone: false,
        idleYaw,
        seed: i,
      });
    }

    // 4) 5 Giant Rolling Logs (2 smash west-north cages & palisade; 3 roll across yard & ignite with Blaze!)
    const logDefs: ReadonlyArray<{
      start: [number, number]; end: [number, number];
      startT: number; endT: number; smashesCages?: boolean; burns?: boolean;
    }> = [
      // North sweepers smashing cages & palisade
      { start: [PILE_X - 1.5, PILE_Z - 0.5], end: [-10.8, -12.6], startT: 0.42, endT: 1.25, smashesCages: true },
      { start: [PILE_X - 0.5, PILE_Z + 0.4], end: [ -5.8, -14.8], startT: 0.56, endT: 1.38, smashesCages: true },
      // 3 burning Phase-2 stationary fire-log barriers across east/south yard!
      { start: [PILE_X + 0.2, PILE_Z + 0.8], end: [ 7.4, -1.6], startT: 0.62, endT: 1.48, burns: true },
      { start: [PILE_X - 0.4, PILE_Z + 1.0], end: [ 4.8,  5.6], startT: 0.78, endT: 1.72, burns: true },
      { start: [PILE_X - 1.2, PILE_Z + 1.0], end: [-5.8,  5.4], startT: 0.92, endT: 1.92, burns: true },
    ];

    const sparkLim = effectLimit(42);
    for (let i = 0; i < logDefs.length; i++) {
      const d = logDefs[i];
      const mesh = buildGiantLog(26, !!d.burns);
      mesh.visible = false;
      const sV = V3(d.start[0], 0.60, d.start[1]);
      const eV = V3(d.end[0], 0.60, d.end[1]);
      const dx = eV.x - sV.x, dz = eV.z - sV.z;
      const dist = Math.hypot(dx, dz);
      // Log length (local X) sits perpendicular to travel direction!
      const travelYaw = Math.atan2(dx, dz);
      const logYaw = travelYaw;
      mesh.rotation.y = logYaw;
      mesh.position.copy(sV);

      const warn = buildWarnStrip(3.6, dist, 0xff9228);
      warn.position.set((sV.x + eV.x) * 0.5, 0.06, (sV.z + eV.z) * 0.5);
      warn.rotation.y = travelYaw;
      this.group.add(mesh, warn);

      let blaze: Blaze | undefined;
      if (d.burns) {
        blaze = new Blaze(
          [
            { x: eV.x, y: 0.92, z: eV.z, w: 3.1, d: 1.15, h: 1.85, n: 14 },
            { x: eV.x - 0.9, y: 0.85, z: eV.z, w: 1.1, d: 0.9, h: 1.35, n: 8 },
            { x: eV.x + 0.9, y: 0.85, z: eV.z, w: 1.1, d: 0.9, h: 1.35, n: 8 },
          ],
          0.35,
          [[eV.x, 2.2, eV.z]],
          [eV.x - 2.6, eV.x + 2.6, eV.z - 2.0, eV.z + 2.0],
          sparkLim,
          'fire',
        );
        blaze.g.visible = false;
        this.group.add(blaze.g);
      }

      this.rollingLogs.push({
        mesh,
        warn,
        start: sV,
        end: eV,
        rollAxis: V3(1, 0, 0),
        yaw: logYaw,
        startT: d.startT,
        endT: d.endT,
        smashesCages: d.smashesCages,
        burns: d.burns,
        blaze,
        started: false,
        stopped: false,
        hx: Math.abs(Math.cos(logYaw)) * 1.85 + Math.abs(Math.sin(logYaw)) * 0.65,
        hz: Math.abs(Math.sin(logYaw)) * 1.85 + Math.abs(Math.cos(logYaw)) * 0.65,
      });
    }

    // Only 2 warm orange-gold point lights for Phase-2 burning log barriers (off in Phase 1!)
    for (const [lx, lz] of [[6.2, 1.8], [-5.8, 5.4]] as const) {
      const pl = new THREE.PointLight(0xff8e2a, 0, 15, 1.5);
      pl.position.set(lx, 2.2, lz);
      this.group.add(pl);
      this.fireLights.push(pl);
    }

    host.refreshNav();
  }

  get active() { return this._introActive || this._shiftActive; }
  get introActive() { return this._introActive; }
  get shiftActive() { return this._shiftActive; }
  get shifted() { return this._shifted; }
  get locksInput() { return this._introActive || this._shiftActive; }

  state() {
    return {
      intro: this._introActive,
      introT: +this.introT.toFixed(2),
      shift: this._shiftActive,
      shiftT: +this.shiftT.toFixed(2),
      shifted: this._shifted,
      cagesSmashed: this.cagesSmashed,
      towerLanded: this.towerLanded,
      burningLogs: this.rollingLogs.filter(l => l.burns && l.stopped).length,
      conscriptsGone: this.conscripts.filter(c => c.gone).length,
    };
  }

  startShift(repeat = false) {
    if (this._shifted || this._shiftActive) return;
    this._introActive = false;
    this._shiftActive = true;
    this.shiftT = 0;
    this.pileReleased = false;
    this.cagesSmashed = false;
    this.towerFallStarted = false;
    this.towerLanded = false;
    if (repeat) return this.finishShiftImmediate(true);
    this.host.setHeroInv(this.shiftDur + 1.0);
    // Light up all 5 rolling-log warning lanes immediately!
    for (const rl of this.rollingLogs) rl.warn.visible = true;
    cue('warHorn', 0.95);
    shake(0.28 * TUNE.shake);
  }

  private releasePile(quiet = false) {
    if (this.pileReleased) return;
    this.pileReleased = true;
    this.logMountain.visible = false;
    if (this.pileSolidP1) { this.pileSolidP1.on = false; this.pileSolidP1 = null; }
    if (quiet) return;
    const p = V3(PILE_X, 1.4, PILE_Z);
    fxChips(p, WOOD_CHIPS, effectLimit(26), { speed: 7.5, up: 5.5, size: 0.18 });
    fxSparks(p, 0xffc668, 22, 8.5);
    fxSmoke(p, 0x76644c, 12, { r: 1.8, spd: 2.2, up: 2.0, s: 0.9, life: 1.1 });
    cue('boom', 0.85);
    shake(0.36 * TUNE.shake);
  }

  private smashCagesAndFence(quiet = false) {
    if (this.cagesSmashed) return;
    this.cagesSmashed = true;
    for (const cg of this.cages) cg.visible = false;
    for (const s of this.cageSolidsP1) s.on = false;
    this.cageSolidsP1.length = 0;
    this.palisade.visible = false;
    this.smashedWreckage.visible = true;
    for (const f of this.conscripts) f.freed = true;
    if (quiet) return;
    for (const pt of [V3(-4.0, 1.2, -11.4), V3(-8.4, 1.2, -11.4), V3(-6.0, 1.0, -14.2)]) {
      fxChips(pt, WOOD_CHIPS, effectLimit(22), { speed: 8.5, up: 6.2, size: 0.18 });
      fxSmoke(pt, 0x7a684e, 10, { r: 1.4, spd: 2.0, up: 2.2, s: 0.85, life: 1.0 });
    }
    cue('wallSlam', 0.95);
    shake(0.42 * TUNE.shake);
  }

  private stopLog(rl: RollingLog, quiet = false) {
    if (rl.stopped) return;
    rl.stopped = true;
    rl.warn.visible = false;
    if (rl.smashesCages) {
      // North sweepers roll off the cliff / settle into the smashed fence wreckage
      rl.mesh.visible = false;
      return;
    }
    rl.mesh.visible = true;
    rl.mesh.position.copy(rl.end);
    if (rl.burns) {
      if (rl.blaze) rl.blaze.g.visible = true;
      // Low jumpable burning log obstacle (maxY: 0.72 so player easily vaults over!)
      rl.solid = this.host.solids.add({
        kind: 'cover',
        shape: 'box',
        x: rl.end.x,
        z: rl.end.z,
        hx: rl.hx,
        hz: rl.hz,
        maxY: 0.72,
        baseY: 0,
        slam: false,
      });
      if (quiet) return;
      fxFlare(rl.end.clone().setY(1.0), 0xff9228, 3.2, 0.45);
      fxChips(rl.end.clone().setY(0.8), FIRE_CHIPS, effectLimit(14), { speed: 5.5, up: 4.5, size: 0.14 });
      fxRing(rl.end.clone().setY(0.12), 0xff9e32, 2.6, { life: 0.38 } as never);
      cue('boom', 0.55);
    }
  }

  private landWatchtower(quiet = false) {
    if (this.towerLanded) return;
    this.towerLanded = true;
    this.towerWarn.visible = false;
    this.towerPivot.rotation.z = -Math.PI * 0.488;
    this.towerPivot.position.set(TOWER_X, 1.16, TOWER_Z);
    if (this.towerSolidP1) { this.towerSolidP1.on = false; this.towerSolidP1 = null; }

    // Register 3 stepped solid cover boxes along the diagonally fallen watchtower trunk (splits arena with wide open ends!)
    const segs: ReadonlyArray<readonly [number, number, number, number]> = [
      [-7.4, -3.2, 1.35, 1.35],
      [-4.8, -2.2, 1.40, 1.35],
      [-2.0, -1.2, 1.50, 1.45],
    ];
    for (const [sx, sz, hx, hz] of segs) {
      this.fallenTowerSolids.push(this.host.solids.add({
        kind: 'cover',
        shape: 'box',
        x: sx,
        z: sz,
        hx,
        hz,
        maxY: 1.75,
        baseY: 0,
        slam: true,
      }));
      if (quiet) continue;
      fxSmoke(V3(sx, 0.7, sz), 0x7e6b52, 14, { r: 1.8, spd: 2.6, up: 2.2, s: 1.15, life: 1.3 });
      fxChips(V3(sx, 1.0, sz), WOOD_CHIPS, effectLimit(18), { speed: 7.5, up: 6.0, size: 0.20 });
    }
    if (quiet) return;
    fxRing(V3(-4.6, 0.15, -2.2), 0xffa038, 6.2, { life: 0.55 } as never);
    cue('boom', 1.0);
    cue('wallSlam', 0.95);
    shake(0.68 * TUNE.shake);
  }

  skipShift() {
    if (this._shiftActive) this.finishShiftImmediate();
  }

  private finishShiftImmediate(quiet = false) {
    this.releasePile(quiet);
    this.smashCagesAndFence(quiet);
    for (const rl of this.rollingLogs) this.stopLog(rl, quiet);
    for (const f of this.conscripts) { f.freed = true; f.gone = true; f.mesh.visible = false; }
    this.landWatchtower(quiet);
    for (const pl of this.fireLights) pl.intensity = 4.2;
    this._shiftActive = false;
    this._shifted = true;
    this.ensureHeroSafe();
    this.host.ensureFoesSafe();
    this.host.refreshNav();
  }

  private ensureHeroSafe() {
    const h = this.host.heroPos();
    const g = this.host.grid;
    const hitFallen = (x: number, z: number) =>
      this.fallenTowerSolids.some(s => s.on && Math.abs(x - s.x) < (s.hx ?? 1.4) + 0.65 && Math.abs(z - s.z) < (s.hz ?? 1.4) + 0.65)
      || this.rollingLogs.some(l => l.burns && l.stopped && Math.abs(x - l.end.x) < l.hx + 0.65 && Math.abs(z - l.end.z) < l.hz + 0.65);
    if (g.at(h.x, h.z) === FLOOR && !hitFallen(h.x, h.z)) return;
    const candidates: Array<[number, number]> = [
      [0.0, 7.6], [2.5, -7.2], [-10.5, 4.5], [10.8, 3.2], [-2.5, 9.2], [8.5, -8.0],
    ];
    let best = candidates[0], bestD = Infinity;
    for (const pt of candidates) {
      if (g.at(pt[0], pt[1]) !== FLOOR || hitFallen(pt[0], pt[1])) continue;
      const d = Math.hypot(pt[0] - h.x, pt[1] - h.z);
      if (d < bestD) { bestD = d; best = pt; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
  }

  update(dt: number, skipPressed: boolean) {
    this.timeAcc += dt;

    // Keep caged 3.5cm fine_kit captives visibly alive & shivering before the rolling logs smash the cages
    if (!this.cagesSmashed) {
      for (const f of this.conscripts) {
        if (f.gone || !f.mesh.visible) continue;
        f.actor.home.copy(f.start);
        f.actor.off.set(0, 0, 0);
        f.actor.update(dt);
        poseYardCaptiveCrouch(f.actor, this.timeAcc, f.seed);
        f.actor.root.position.copy(f.start);
        f.actor.root.rotation.y = f.idleYaw;
      }
    }

    // Update Blaze flames & warm fire lights on stationary burning logs
    let blazeLvl = 0;
    for (const rl of this.rollingLogs) {
      if (rl.blaze && rl.blaze.g.visible) {
        rl.blaze.update(dt, this.timeAcc);
        blazeLvl = Math.max(blazeLvl, rl.blaze.level(this.timeAcc));
      }
    }
    if (blazeLvl > 0) {
      for (const pl of this.fireLights) pl.intensity = 4.2 * blazeLvl;
    }

    // Phase-2 burning-log low fire-hazard check (jumpable over y >= 0.65m; walking straight into flames deals -6 HP + pushback!)
    if (this._shifted && !this._shiftActive) {
      this.fireBurnCd = Math.max(0, this.fireBurnCd - dt);
      if (this.fireBurnCd <= 0 && this.host.heroY() < 0.65) {
        const hp = this.host.heroPos();
        for (const rl of this.rollingLogs) {
          if (!rl.burns || !rl.stopped) continue;
          const dx = hp.x - rl.end.x, dz = hp.z - rl.end.z;
          if (Math.abs(dx) < rl.hx + 0.42 && Math.abs(dz) < rl.hz + 0.42) {
            this.fireBurnCd = 1.15;
            this.host.hurtHero(6, rl.end.clone());
            fxEmbers(hp.clone().setY(0.8), 0xff9228, 12, { up: 3.0 });
            break;
          }
        }
      }
    }

    // 1) Intro camera (~2.65 s, skippable after 0.25 s): starts low at north palisade gazing down imperial road chain-gang, sweeps back across camp!
    if (this._introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT >= 0.25) || this.introT >= this.introDur) {
        this._introActive = false;
      }
      return;
    }

    // 2) Phase-2 Shift (~3.95 s): Rolling Log Avalanche -> Cages & Fence Smashed -> Conscripts Flee -> Watchtower Topple!
    if (this._shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(0.8);
      if (skipPressed && this.shiftT >= 0.45) {
        this.finishShiftImmediate();
        return;
      }

      // 0.35s: Release rolling log pile!
      if (!this.pileReleased && this.shiftT >= 0.35) {
        this.releasePile();
      }

      // Pulse lane warning strips
      for (const rl of this.rollingLogs) {
        if (rl.warn.visible) {
          const mat = rl.warn.material as THREE.MeshBasicMaterial;
          mat.opacity = 0.28 + 0.24 * Math.sin(this.shiftT * 24);
        }
        if (rl.stopped) continue;
        if (this.shiftT >= rl.startT && !rl.started) {
          rl.started = true;
          rl.mesh.visible = true;
          cue('wallSlam', 0.55);
        }
        if (rl.started) {
          const k = Math.max(0, Math.min(1, (this.shiftT - rl.startT) / (rl.endT - rl.startT)));
          rl.mesh.position.lerpVectors(rl.start, rl.end, k);
          // Spin rolling log around its local X axis as it barrels across the loess yard!
          rl.mesh.rotation.order = 'YXZ';
          rl.mesh.rotation.y = rl.yaw;
          rl.mesh.rotation.x = k * Math.PI * 6.5;
          if (Math.random() < dt * 18) {
            fxSmoke(rl.mesh.position.clone().setY(0.25), 0x76644c, 2, { r: 0.8, spd: 1.2, up: 0.9, s: 0.55, life: 0.55 });
          }
          if (rl.smashesCages && k >= 0.52 && !this.cagesSmashed) {
            this.smashCagesAndFence();
          }
          if (k >= 1) this.stopLog(rl);
        }
      }

      // Animate freed conscripts vaulting over broken north palisade & sprinting down the loess slope out of sight!
      if (this.cagesSmashed) {
        const tSince = this.shiftT - 0.86;
        for (const f of this.conscripts) {
          if (f.gone) continue;
          const u = (tSince - f.delay) / f.dur;
          if (u <= 0) {
            f.actor.update(dt);
            poseYardCaptiveCrouch(f.actor, this.timeAcc, f.seed);
            f.actor.root.position.copy(f.start);
            f.actor.root.rotation.y = f.idleYaw;
            continue;
          }
          if (u >= 1) {
            f.gone = true;
            f.mesh.visible = false;
            continue;
          }
          let runYaw = Math.PI;
          if (u < 0.35) {
            const p = u / 0.35;
            f.mesh.position.lerpVectors(f.start, f.gatePt, p);
            f.mesh.position.y = Math.abs(Math.sin(p * Math.PI * 4)) * 0.18;
            runYaw = Math.atan2(f.gatePt.x - f.start.x, f.gatePt.z - f.start.z);
          } else {
            const p = (u - 0.35) / 0.65;
            f.mesh.position.lerpVectors(f.gatePt, f.endPt, p);
            f.mesh.position.y += Math.abs(Math.sin(p * Math.PI * 6)) * 0.14;
            runYaw = Math.atan2(f.endPt.x - f.gatePt.x, f.endPt.z - f.gatePt.z);
          }
          f.actor.home.copy(f.mesh.position);
          f.actor.off.set(0, 0, 0);
          f.actor.yaw = runYaw;
          f.actor.update(dt);
          poseYardCaptiveSprint(f.actor, u * Math.PI * 14 + f.seed * 1.3);
          f.actor.root.position.copy(f.actor.home);
          f.actor.root.rotation.y = runYaw;
        }
      }

      // 1.45s: Show Watchtower diagonal landing warning rectangle!
      if (this.shiftT >= 1.45 && !this.towerLanded) {
        this.towerWarn.visible = true;
        const mat = this.towerWarn.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.35 + 0.28 * Math.sin(this.shiftT * 26);
      }

      // 1.72..2.58s: Watchtower creaks, leans, and TOPPLES diagonally across center of yard!
      if (this.shiftT >= 1.72 && !this.towerLanded) {
        if (!this.towerFallStarted) {
          this.towerFallStarted = true;
          fxSparks(V3(TOWER_X + 1.2, 1.5, TOWER_Z + 1.0), 0xd0dce8, 22, 8.0);
          fxChips(V3(TOWER_X, 0.8, TOWER_Z), WOOD_CHIPS, effectLimit(16), { speed: 5.5, up: 4.5, size: 0.16 });
          cue('roar', 0.85);
        }
        const k = Math.max(0, Math.min(1, (this.shiftT - 1.72) / 0.86));
        // Gravity-accelerated topple curve (slow creak -> crushing slam!)
        const fall = k * k * (0.45 + 0.55 * k);
        this.towerPivot.rotation.z = -fall * (Math.PI * 0.488);
        this.towerPivot.position.y = 0.42 + 0.74 * fall;
        if (k >= 1) this.landWatchtower();
      }

      if (this.shiftT >= this.shiftDur) {
        for (const f of this.conscripts) { f.gone = true; f.mesh.visible = false; }
        this._shiftActive = false;
        this._shifted = true;
        this.ensureHeroSafe();
        this.host.ensureFoesSafe();
        this.host.refreshNav();
      }
    }
  }

  camPose(combat: YardCam): YardCam | null {
    if (this._introActive) {
      const k = Math.min(1, this.introT / this.introDur);
      const hp = this.host.heroPos();
      // Beat 1 (0..0.44): Low by the north palisade gazing OUT along the loess cliff imperial road & torch-lit conscript chain-gang toward the distant dusk pass!
      const pRoad0 = V3(-3.2, 2.55, -10.2);
      const lRoad0 = V3( 4.5, -2.8, -50.0);
      const pRoad1 = V3( 0.8, 3.25,  -9.6);
      const lRoad1 = V3( 5.0, -1.5, -66.0);

      // Beat 2 (0.44..0.80): Sweeps inside south wall framing full-body Liu Bai in lower-right/center, Li Feng, the 4-story Watchtower with hanging bronze gong, Rolling Log Mountain, and dusk pass!
      const camZ = Math.min(13.2, hp.z + 5.1);
      const pCamp = V3(hp.x + 4.4, 3.45, camZ);
      const lCamp = V3(-2.6, 2.35, -4.6);

      if (k < 0.44) {
        const u = smooth(k / 0.44);
        return { base: pRoad0.clone().lerp(pRoad1, u), look: lRoad0.clone().lerp(lRoad1, u), fov: 50 };
      }
      if (k < 0.78) {
        const u = smooth((k - 0.44) / 0.34);
        return { base: pRoad1.clone().lerp(pCamp, u), look: lRoad1.clone().lerp(lCamp, u), fov: 50 + 3 * u };
      }
      const u = smooth((k - 0.78) / 0.22);
      return { base: pCamp.clone().lerp(combat.base, u), look: lCamp.clone().lerp(combat.look, u), fov: 53 + (combat.fov - 53) * u };
    }

    if (this._shiftActive) {
      const t = this.shiftT;
      // Beat 1 (0..1.45s): Wide high-angle framing of rolling log pile unleashing logs, smashing cages & palisade, conscripts fleeing!
      const pLogs = V3(1.5, 11.4, 10.8);
      const lLogs = V3(-1.5, 1.0, -9.2);

      // Beat 2 (1.45..2.90s): Dramatic hero framing of the 4-story Watchtower toppling diagonally across the middle of the yard!
      const pTower = V3(4.2, 9.6, 13.8);
      const lTower = V3(-4.2, 2.0, -2.6);

      // Beat 3 (2.90..3.45s): Hold beat over the split arena: fallen watchtower + 3 roaring Blaze log barriers + breached north fence & dusk plateau!
      const pHold = V3(0.5, 12.6, 15.8);
      const lHold = V3(-0.6, 0.8, -3.5);

      if (t < 0.45) {
        const u = smooth(t / 0.45);
        return { base: combat.base.clone().lerp(pLogs, u), look: combat.look.clone().lerp(lLogs, u), fov: combat.fov + (52 - combat.fov) * u };
      }
      if (t < 1.38) {
        return { base: pLogs.clone(), look: lLogs.clone(), fov: 52 };
      }
      if (t < 1.85) {
        const u = smooth((t - 1.38) / 0.47);
        return { base: pLogs.clone().lerp(pTower, u), look: lLogs.clone().lerp(lTower, u), fov: 52 };
      }
      if (t < 2.75) {
        return { base: pTower.clone(), look: lTower.clone(), fov: 52 };
      }
      if (t < 3.45) {
        const u = smooth(Math.min(1, (t - 2.75) / 0.35));
        return { base: pTower.clone().lerp(pHold, u), look: lTower.clone().lerp(lHold, u), fov: 52 + 2 * u };
      }
      const u = smooth((t - 3.45) / (this.shiftDur - 3.45));
      return { base: pHold.clone().lerp(combat.base, u), look: lHold.clone().lerp(combat.look, u), fov: 54 + (combat.fov - 54) * u };
    }

    return null;
  }

  dispose() {
    for (const rl of this.rollingLogs) {
      rl.blaze?.dispose();
      if (rl.solid) rl.solid.on = false;
    }
    if (this.towerSolidP1) { this.towerSolidP1.on = false; this.towerSolidP1 = null; }
    if (this.pileSolidP1) { this.pileSolidP1.on = false; this.pileSolidP1 = null; }
    for (const s of this.cageSolidsP1) s.on = false;
    this.cageSolidsP1.length = 0;
    for (const s of this.fallenTowerSolids) s.on = false;
    this.fallenTowerSolids.length = 0;
    for (const f of this.conscripts) {
      f.actor.root.parent?.remove(f.actor.root);
      f.actor.dispose();
    }
    this.conscripts.length = 0;
    this.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach(mm => mm.dispose());
        else m.material?.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
