// 28i · 破庙 · 石雷 转阶段（9 秒分镜轨，按实时时钟剪辑，四段连续运镜，全自动只看，零硬切）：
//   ① 雷劈殿 (0.0 – 2.2s)：不切，从战斗俯视镜头拉高拉远至斜俯大全景；三道雷劈大殿屋脊，雷闪照亮整座庙，大殿正中裂开两半先慢后快往外倒、瓦梁滑落扬尘；
//   ② 地裂   (2.2 – 4.2s)：大全景缓推；裂缝沿院子/岩柱边界跑一圈、变宽发黑往上喷土，接缝方砖翻落裂缝，东西回廊歪倒塌落，刘白与石雷晃动踉跄；
//   ③ 顶起   (4.2 – 6.6s)：院子自 3.75s 已破土拔升，镜头顺势压低至院外仰拍；分层岩柱拱出、泥土与地基石顺柱身坠落；刘白脚下边缘断开，踩两块下落碎石连跳回院，石雷立于院中举戟召雷；
//   ④ 穿云   (6.6 – 9.0s)：院子持续升空，下方燃烧残庙越来越小、火光可见，暴雨加剧冲出云层；镜头贴岩柱爬升越过院沿，无缝落回二阶段俯视战斗机位。
import * as THREE from 'three';
import { V3, scene as worldScene, camera as worldCamera, lightFocus, prewarmSubtree } from '../engine/world';
import { FLOOR } from '../asm/roomShape';
import type { Solid } from './solids';
import type { BattleActor } from '../bestiary/battle';
import { CineShotPlayer, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS, registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { setActorCelOverride } from '../look/actorFace';
import { GRADE } from '../look/post';
import type {
  SetpieceQteChain,
  SetpieceQteHudState,
  SetpieceQteInputSnap,
  SetpieceQteMode,
} from './setpieceQte';
import { LightningRibbonBatch, VoxelBoxBatch, buildJaggedBoltSegs, type LightningSystem } from './elementFx';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import {
  buildContinuousTempleChaseWorld,
  buildRealDeckFractureSlab,
  P2_TEMPLE_OFFSET_Y,
  P2_TEMPLE_OFFSET_Z,
  P2_TEMPLE_CLIFF_LAYOUT,
  TEMPLE_DECK_FRACTURE_SLABS,
  type ContinuousTempleWorld,
} from './templeChaseStages';
import {
  buildAmbientTempleFragment,
} from './templeV3Props';
import { VoxWorld } from '../look/voxkit';
import { toon } from '../look/toon';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { fxChips, fxSmoke } from '../fx/fx';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  type CinePose,
  type CineTrack,
} from './cineActing';
import { followShadow } from '../scenes/stage';
import { shake } from '../engine/clock';
import { cue, bindSetpieceAudioClock, syncSetpieceAudioEpoch } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { TUNE } from './tune';
import { profile, save as saveProfile } from './profile';
import { resetWalk } from './heroWalk';
import {
  WorldFootLockController,
  approachAngle,
  evalTrapezoidRun,
  getCourtyardNavObstacles,
  planShiftPath,
  pushOutOfObstacles,
  sampleShiftPath,
  wrapAngle,
  type ShiftPath,
} from './templeShiftMotion';
import type { TempleHost } from './templeSetpiece';

export const TEMPLE_SHIFT_SEEN_KEY = 'temple_shift';

export function hasSeenTempleShift(): boolean {
  return (profile().seen?.[TEMPLE_SHIFT_SEEN_KEY] ?? 0) > 0;
}

function markTempleShiftSeen(): void {
  const p = profile();
  if (!p.seen) p.seen = {};
  p.seen[TEMPLE_SHIFT_SEEN_KEY] = (p.seen[TEMPLE_SHIFT_SEEN_KEY] ?? 0) + 1;
  saveProfile();
}

export type TempleBranchChoice = 'left' | 'right';

export interface TempleRiseSyncState {
  shiftT: number;
  riseDist: number;
  heroY?: number;
  midYOverride?: number;
  brakeOvershootY: number;
  hallSplit: boolean;
  /** 28i: Beat ① 大殿劈裂倒塌确定性进度 (0 = 完好，1 = 落定至残局终位) */
  hallCollapseT?: number;
  /** 28i: Beat ② 两侧回廊歪倒塌落确定性进度 (0 = 完好，1 = 落定至残局终位) */
  cloisterCollapseT?: number;
  /** 28i: Beat ② 沿院子/岩柱边界跑圈地裂进度 (0..1) */
  crackProgress?: number;
  /** 28i: Beat ①/② 雷闪照亮整庙的光照强度 (0..1) */
  lightningFlashAmp?: number;
  /** 28i: 连续氛围过渡：moodBlendA -> moodBlendB 按 moodBlendK 混色 */
  moodKeyA?: 'base' | 'omen' | 'cloud' | 'p2';
  moodKeyB?: 'base' | 'omen' | 'cloud' | 'p2';
  moodBlendK?: number;
  /** 28j: 穿云阶段平滑雾浓度增量（0 = 无增量，绝不整屏切灰白） */
  fogDensityBoost?: number;
  /** 28j: 显式控制何时隐藏下方地面层（穿云完成前始终保持可见） */
  hideGround?: boolean;
  /** 28j: 云絮穿行进度 (0 = 云在镜头上方压来，0.5 = 擦镜而过，1 = 落到镜头下方) */
  cloudPassT?: number;
  /** 28j: 庭院石灯平滑亮度（杜绝 1 帧突跳） */
  lanternIntensity?: number;
  /** 28l: 下方燃烧破庙打到岩柱与院子底面的暖色火光反照强度 (0..1) */
  fireUpAmp?: number;
  /** 28l: 雷闪时打在岩柱侧面的冷色侧光强度 (0..1) */
  boltSideAmp?: number;
  /** 28l: 当前转阶段机位所在侧 (-1 西侧, +1 东侧) */
  shiftSide?: -1 | 1;
  /** 28i: 残局倒塌木头簇火开关（大殿倒塌后点起，让升空时下方残庙火光清晰可见） */
  woodFireOn?: boolean;
  perimeterTrace: boolean;
  fractureRimOn: boolean;
  stokeCrater: boolean;
  punchAmt: number;
  breakout: number;
  skyMood: number;
  stars: number;
  fireGlow: number;
  duskRim: number;
  cloudMode: 'p1' | 'hold' | 'p2';
  cloudY: number;
  cloudOpacity?: number;
  rushAmt: number;
  stormRim: number;
  groundReflectAmt: number;
  coldRimOn: boolean;
  holdGlow: number;
  dt: number;
}

/** 28i: 转阶段总时长 9.0 秒（四段连续全自动，零硬切）。 */
export const T2_SHIFT_DUR = 9.0;
/** 28i: 转阶段硬保底时长（从 4.5s 上调至 10.5s，超过则强制收尾并告警，绝不卡死）。 */
export const T2_SHIFT_WATCHDOG_SEC = 10.5;
// Preserve the authored contact frames. Tighten the two establishing moves
// and the empty sky, but give the feet time to plant before the second jump.
// Speed eases to 1 around takeoff rather than accelerating the whole skeleton.
export function templePlaybackRate(t: number) {
  const ramp = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t-a)/(b-a))); return u*u*(3-2*u);
  };
  return 1 + .66 * ramp(.38, 1.25) * (1-ramp(3.34,4.32))
    + .54 * ramp(6.58,7.1) * (1-ramp(8.02,8.74));
}
const T_BEAT1_END = 2.2;
const T_BEAT2_END = 4.2;
const T_BEAT3_END = 6.6;
const T_HALL_SPLIT = 0.48;
const T_LIFTOFF = 3.85;
const T_CLIFF_ARRIVE = 8.55;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 刘白藏锋立姿（纯前向 FK，刀在鞘内，零手臂 IK）。 */
const HERO_POISE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.08, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.06, -0.22, 0], spine: [0.08, 0.28, 0], chest: [0.06, 0.24, 0], head: [-0.10, -0.22, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.92, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.13, hipZ: 0.04, footLZ: 0.28, footRZ: -0.26, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.08, -0.26, 0], spine: [0.12, 0.34, 0], chest: [0.08, 0.28, 0], head: [-0.14, -0.26, 0],
          armR: [0.18, 0.30, -0.12], foreR: [-0.98, 0, 0],
          armL: [-0.06, 0.22, 0.12], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.28, 2.42, -1.20],
      },
    },
  ],
};

/** 石雷单手高举铜头戟召雷立姿（大轮廓动作，纯前向 FK，零手臂 IK）。 */
const SHILEI_SUMMON_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [0.02, -0.14, 0], spine: [-0.08, -0.10, 0], chest: [-0.08, -0.08, 0], head: [-0.16, 0.10, 0],
          legL: [-0.22, 0, 0.14], shinL: [0.26, 0, 0], legR: [0.18, 0, -0.14], shinR: [0.22, 0, 0],
          armR: [-2.48, 0.10, -0.16], foreR: [-0.18, 0, 0],
          armL: [-0.42, 0.16, 0.36], foreL: [-0.46, 0, 0],
        },
      },
    },
    {
      t: 0.55,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.06, 0.08, 0], spine: [-0.14, 0.06, 0], chest: [-0.10, 0.04, 0], head: [-0.22, -0.06, 0],
          legL: [-0.20, 0, 0.14], shinL: [0.24, 0, 0], legR: [0.16, 0, -0.14], shinR: [0.20, 0, 0],
          armR: [-2.70, 0.06, -0.14], foreR: [-0.14, 0, 0],
          armL: [-0.60, 0.18, 0.44], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.04, -0.06, 0], spine: [-0.08, -0.04, 0], chest: [-0.06, -0.04, 0], head: [-0.14, 0.06, 0],
          legL: [-0.24, 0, 0.14], shinL: [0.28, 0, 0], legR: [0.20, 0, -0.14], shinR: [0.24, 0, 0],
          armR: [-2.56, 0.08, -0.16], foreR: [-0.16, 0, 0],
          armL: [-0.46, 0.16, 0.38], foreL: [-0.44, 0, 0],
        },
      },
    },
  ],
};

interface SeamRest {
  l0: number; l1: number; l2: number;
  r0: number; r1: number; r2: number;
}

function captureRestSeams(a: BattleActor | null): SeamRest | null {
  if (!a) return null;
  a.root.updateMatrixWorld(true);
  const dist = (p?: THREE.Object3D, c?: THREE.Object3D) => {
    if (!p || !c) return 0;
    const wp = new THREE.Vector3(), wc = new THREE.Vector3();
    p.getWorldPosition(wp); c.getWorldPosition(wc);
    return wp.distanceTo(wc);
  };
  const b = a.bones;
  return {
    l0: dist(b.chest, b.armL), l1: dist(b.armL, b.foreL), l2: dist(b.foreL, b.handL),
    r0: dist(b.chest, b.armR), r1: dist(b.armR, b.foreR), r2: dist(b.foreR, b.handR),
  };
}

function measureMaxSeamErrCm(a: BattleActor | null, rest: SeamRest | null): number {
  if (!a || !rest) return 0;
  const cur = captureRestSeams(a);
  if (!cur) return 0;
  const m = Math.max(
    Math.abs(cur.l0 - rest.l0), Math.abs(cur.l1 - rest.l1), Math.abs(cur.l2 - rest.l2),
    Math.abs(cur.r0 - rest.r0), Math.abs(cur.r1 - rest.r1), Math.abs(cur.r2 - rest.r2),
  );
  return +(m * 100).toFixed(2);
}

/** 28i: 刘白地震踉跄稳身姿（纯前向 FK，双膝吸震、左右晃肩、扶鞘稳重心）。 */
const HERO_STAGGER_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.10, -0.18, -0.08], spine: [0.14, 0.20, -0.10], chest: [0.08, 0.16, -0.06], head: [-0.14, -0.16, 0.08],
          legL: [-0.36, 0, 0.16], shinL: [0.48, 0, 0], legR: [0.24, 0, -0.18], shinR: [0.36, 0, 0],
          armR: [0.22, 0.24, -0.22], foreR: [-0.94, 0, 0],
          armL: [-0.34, 0.16, 0.56], foreL: [-0.46, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.35,
      pose: {
        bodyPos: [-0.08, -0.14, 0.06],
        rot: {
          hips: [0.18, 0.16, 0.14], spine: [0.22, -0.18, 0.16], chest: [0.12, -0.14, 0.10], head: [-0.18, 0.18, -0.12],
          legL: [0.26, 0, 0.22], shinL: [0.42, 0, 0], legR: [-0.46, 0, -0.24], shinR: [0.68, 0, 0],
          armR: [0.28, 0.18, -0.34], foreR: [-0.84, 0, 0],
          armL: [-0.52, 0.10, 0.82], foreL: [-0.38, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.70,
      pose: {
        bodyPos: [0.06, -0.16, -0.04],
        rot: {
          hips: [0.22, -0.22, -0.14], spine: [0.24, 0.22, -0.14], chest: [0.14, 0.16, -0.08], head: [-0.20, -0.12, 0.10],
          legL: [-0.52, 0, 0.26], shinL: [0.76, 0, 0], legR: [0.22, 0, -0.20], shinR: [0.44, 0, 0],
          armR: [0.24, 0.26, -0.28], foreR: [-0.96, 0, 0],
          armL: [-0.42, 0.18, 0.74], foreL: [-0.52, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.12, 0],
        rot: {
          hips: [0.16, -0.12, -0.06], spine: [0.20, 0.14, -0.06], chest: [0.10, 0.10, -0.04], head: [-0.16, -0.08, 0.04],
          legL: [-0.42, 0, 0.20], shinL: [0.62, 0, 0], legR: [0.18, 0, -0.18], shinR: [0.40, 0, 0],
          armR: [0.20, 0.28, -0.20], foreR: [-0.94, 0, 0],
          armL: [-0.36, 0.16, 0.62], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** 方案 1：石雷第②段挥戟引下连环追身落雷逼退刘白（高举蓄雷 → 猛劈指向刘白，纯前向 FK 零手臂 IK）。 */
const SHILEI_HERD_CAST_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [-0.04, -0.18, 0], spine: [-0.12, 0.16, 0], chest: [-0.10, 0.14, 0], head: [-0.18, -0.08, 0],
          legL: [-0.22, 0, 0.16], shinL: [0.28, 0, 0], legR: [0.18, 0, -0.16], shinR: [0.24, 0, 0],
          armR: [-2.72, 0.08, -0.14], foreR: [-0.16, 0, 0],
          armL: [-0.52, 0.16, 0.42], foreL: [-0.44, 0, 0],
        },
      },
    },
    {
      t: 0.48,
      pose: {
        bodyPos: [0, 0.01, 0],
        rot: {
          hips: [-0.08, -0.24, 0], spine: [-0.16, 0.22, 0], chest: [-0.14, 0.20, 0], head: [-0.22, -0.12, 0],
          legL: [-0.20, 0, 0.18], shinL: [0.24, 0, 0], legR: [0.20, 0, -0.18], shinR: [0.26, 0, 0],
          armR: [-2.88, 0.04, -0.10], foreR: [-0.12, 0, 0],
          armL: [-0.68, 0.18, 0.54], foreL: [-0.36, 0, 0],
        },
      },
    },
    {
      t: 0.80,
      pose: {
        bodyPos: [0, -0.08, 0.05],
        rot: {
          hips: [0.12, 0.18, 0], spine: [0.16, -0.24, 0], chest: [0.14, -0.22, 0], head: [-0.08, 0.14, 0],
          legL: [-0.34, 0, 0.20], shinL: [0.46, 0, 0], legR: [0.26, 0, -0.20], shinR: [0.38, 0, 0],
          armR: [-1.18, -0.14, -0.22], foreR: [-0.26, 0, 0],
          armL: [-0.30, 0.12, 0.62], foreL: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.05, 0.02],
        rot: {
          hips: [0.06, 0.10, 0], spine: [0.08, -0.12, 0], chest: [0.08, -0.12, 0], head: [-0.12, 0.08, 0],
          legL: [-0.28, 0, 0.18], shinL: [0.36, 0, 0], legR: [0.22, 0, -0.18], shinR: [0.30, 0, 0],
          armR: [-1.42, -0.08, -0.20], foreR: [-0.22, 0, 0],
          armL: [-0.42, 0.14, 0.48], foreL: [-0.46, 0, 0],
        },
      },
    },
  ],
};

/** 28i: 石雷地震晃稳 + 高举铜头戟召雷姿（纯前向 FK）。 */
const SHILEI_STAGGER_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.08, 0],
        rot: {
          hips: [0.08, -0.16, -0.10], spine: [0.06, -0.12, -0.08], chest: [0.04, -0.10, -0.06], head: [-0.12, 0.14, 0.06],
          legL: [-0.34, 0, 0.22], shinL: [0.46, 0, 0], legR: [0.26, 0, -0.22], shinR: [0.38, 0, 0],
          armR: [-2.18, 0.14, -0.24], foreR: [-0.32, 0, 0],
          armL: [-0.52, 0.18, 0.62], foreL: [-0.44, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        bodyPos: [0.07, -0.13, 0.04],
        rot: {
          hips: [0.12, 0.14, 0.12], spine: [0.08, 0.12, 0.10], chest: [0.06, 0.08, 0.08], head: [-0.14, -0.10, -0.08],
          legL: [0.22, 0, 0.24], shinL: [0.36, 0, 0], legR: [-0.38, 0, -0.24], shinR: [0.54, 0, 0],
          armR: [-2.36, 0.08, -0.18], foreR: [-0.26, 0, 0],
          armL: [-0.66, 0.16, 0.72], foreL: [-0.38, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.03, 0],
        rot: {
          hips: [-0.04, -0.08, 0], spine: [-0.10, -0.06, 0], chest: [-0.08, -0.04, 0], head: [-0.18, 0.06, 0],
          legL: [-0.24, 0, 0.16], shinL: [0.28, 0, 0], legR: [0.18, 0, -0.16], shinR: [0.24, 0, 0],
          armR: [-2.68, 0.06, -0.14], foreR: [-0.14, 0, 0],
          armL: [-0.56, 0.18, 0.44], foreL: [-0.42, 0, 0],
        },
      },
    },
  ],
};

/** 28k: 刘白举左臂挡雷光、屈膝稳身姿（纯前向 FK 上身，双腿交由 WorldFootLockController 世界锁脚）。 */
const HERO_BRACE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        rot: {
          hips: [0.08, -0.14, 0], spine: [0.10, 0.16, 0], chest: [0.06, 0.12, 0], head: [-0.14, -0.10, 0.04],
          armR: [0.18, 0.26, -0.14], foreR: [-0.94, 0, 0],
          armL: [-0.88, 0.42, 0.52], foreL: [-1.18, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.5,
      pose: {
        rot: {
          hips: [0.14, -0.18, -0.04], spine: [0.16, 0.22, -0.04], chest: [0.10, 0.18, -0.02], head: [-0.18, -0.16, 0.06],
          armR: [0.22, 0.28, -0.18], foreR: [-0.98, 0, 0],
          armL: [-1.18, 0.54, 0.46], foreL: [-1.36, 0, 0],
        },
        bladeAim: [-0.28, 2.40, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        rot: {
          hips: [0.10, -0.12, 0.03], spine: [0.12, 0.14, 0.03], chest: [0.08, 0.10, 0.02], head: [-0.12, -0.08, -0.03],
          armR: [0.20, 0.26, -0.16], foreR: [-0.94, 0, 0],
          armL: [-0.72, 0.34, 0.48], foreL: [-0.96, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** 28k: 刘白跳起 → 空中收腿 → 落地前双脚先伸下准备触地的完整跳跃弧线（纯前向 FK）。 */
const HERO_LEAP_POSE: CineTrack = {
  keys: [
    {
      t: 0.0, // 起跳蹬伸
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.22, -0.08, 0], spine: [0.28, 0.06, 0], chest: [0.14, 0.04, 0], head: [-0.22, 0.02, 0],
          legL: [-0.62, 0, 0.10], shinL: [0.78, 0, 0], legR: [0.34, 0, -0.10], shinR: [0.46, 0, 0],
          armR: [0.28, 0.22, -0.22], foreR: [-0.92, 0, 0],
          armL: [-0.52, 0.16, 0.32], foreL: [-0.68, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.45, // 空中最高点收腿
      pose: {
        bodyPos: [0, 0.02, 0],
        rot: {
          hips: [0.18, 0.06, 0], spine: [0.22, -0.06, 0], chest: [0.10, -0.04, 0], head: [-0.18, 0.02, 0],
          legL: [-1.08, 0, 0.14], shinL: [1.42, 0, 0], legR: [-0.48, 0, -0.12], shinR: [1.08, 0, 0],
          armR: [0.24, 0.26, -0.18], foreR: [-0.98, 0, 0],
          armL: [-0.74, 0.14, 0.44], foreL: [-0.54, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.85, // 下落段双脚伸向地面（脚先着地）
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [0.14, -0.06, 0], spine: [0.18, 0.06, 0], chest: [0.08, 0.04, 0], head: [-0.12, 0.0, 0],
          legL: [-0.36, 0, 0.10], shinL: [0.28, 0, 0], legR: [0.14, 0, -0.10], shinR: [0.26, 0, 0],
          armR: [0.20, 0.28, -0.16], foreR: [-0.92, 0, 0],
          armL: [-0.36, 0.20, 0.34], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0, // 触地瞬间准备屈膝缓冲
      pose: {
        bodyPos: [0, -0.08, 0],
        rot: {
          hips: [0.18, -0.08, 0], spine: [0.22, 0.08, 0], chest: [0.10, 0.06, 0], head: [-0.16, 0.0, 0],
          legL: [-0.48, 0, 0.12], shinL: [0.58, 0, 0], legR: [0.22, 0, -0.12], shinR: [0.46, 0, 0],
          armR: [0.22, 0.28, -0.18], foreR: [-0.94, 0, 0],
          armL: [-0.32, 0.18, 0.38], foreL: [-0.66, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** 方案 1 合理化：刘白躲避追身落雷时的武侠低身踏掠跃（~38° 矫健前倾、斗笠破风、空中收腿剪步、落地前脚先探衔接疾冲，绝不脸着地平扑；纯前向 FK 零手臂 IK）。 */
const HERO_EVADE_DIVE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // 蹬地爆发折身掠出
      pose: {
        bodyPos: [0, -0.13, 0.04],
        rot: {
          hips: [0.30, -0.16, 0], spine: [0.24, 0.14, 0], chest: [0.12, 0.10, 0], head: [-0.26, 0.06, 0],
          legL: [-0.72, 0, 0.12], shinL: [0.88, 0, 0], legR: [0.46, 0, -0.12], shinR: [0.62, 0, 0],
          armR: [0.28, 0.28, -0.18], foreR: [-1.02, 0, 0],
          armL: [-0.72, 0.22, 0.42], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.40, // 凌空剪步折身跃（轮廓利落矫健、左臂护侧避气浪、双腿一收一展）
      pose: {
        bodyPos: [0, -0.04, 0.06],
        rot: {
          hips: [0.36, 0.14, 0], spine: [0.22, -0.16, 0], chest: [0.12, -0.12, 0], head: [-0.30, 0.02, 0],
          legL: [-1.05, 0, 0.16], shinL: [1.46, 0, 0], legR: [0.44, 0, -0.14], shinR: [1.18, 0, 0],
          armR: [0.26, 0.28, -0.18], foreR: [-1.06, 0, 0],
          armL: [-1.02, 0.18, 0.56], foreL: [-0.46, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.78, // 下落前脚先探触地准备接续冲刺
      pose: {
        bodyPos: [0, -0.07, 0.04],
        rot: {
          hips: [0.26, -0.08, 0], spine: [0.20, 0.08, 0], chest: [0.10, 0.06, 0], head: [-0.20, 0.02, 0],
          legL: [-0.46, 0, 0.10], shinL: [0.36, 0, 0], legR: [0.24, 0, -0.10], shinR: [0.44, 0, 0],
          armR: [0.22, 0.26, -0.16], foreR: [-0.96, 0, 0],
          armL: [-0.44, 0.20, 0.36], foreL: [-0.66, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0, // 低重心落地吸震即冲
      pose: {
        bodyPos: [0, -0.15, 0.02],
        rot: {
          hips: [0.24, -0.06, 0], spine: [0.22, 0.06, 0], chest: [0.10, 0.04, 0], head: [-0.18, 0, 0],
          legL: [-0.54, 0, 0.12], shinL: [0.72, 0, 0], legR: [0.26, 0, -0.12], shinR: [0.56, 0, 0],
          armR: [0.22, 0.28, -0.16], foreR: [-0.96, 0, 0],
          armL: [-0.36, 0.18, 0.40], foreL: [-0.68, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** 28c: 制作岩柱剥落土石块（横平竖直体素大块，纯重力下坠）。 */
function buildFallingRockClod(seed: number): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const hx = 3 + (seed % 3);
  const hy = 2 + ((seed >> 2) % 3);
  const hz = 3 + ((seed >> 4) % 3);
  w.box(-hx, -hy, -hz, hx, hy, hz, seed & 1 ? HC.stoneD : HC.earthD);
  w.box(-hx + 1, hy, -hz + 1, hx - 1, hy + 1, hz - 1, seed & 2 ? HC.slab : HC.stone);
  const g = new THREE.Group();
  g.name = `templeFallingRockClod_${seed}`;
  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = false;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

interface DeckFractureSlabState {
  mesh: THREE.Group;
  id: 'outer' | 'inner';
  side: -1 | 1;
  cx: number;
  cz: number;
  crackBurstDone: boolean;
  kickBurstDone: boolean;
  lastAttached: boolean;
  lastY: number;
  lastVy: number;
}

interface HerdBoltSpec {
  x: number;
  z: number;
  t: number;
  seed: number;
  fired: boolean;
  preFxFired: boolean;
}

interface GravityDebrisSpec {
  mesh: THREE.Group;
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy0: number;
  vz: number;
  g: number;
  releaseT: number;
  rot0: [number, number, number];
  rotVel: [number, number, number];
  groundHitDone?: boolean;
  lastY: number;
  lastVy: number;
}

/**
 * 28m+ 方案 A 真实台面裂离物理：
 *   - 3.85s 拔地瞬间（riseDist=0）四块碎石严丝合缝嵌在 y=0 院子台面外沿，零凭空生成、零浮在台面上方；
 *   - 达到裂离时刻 tCrack 后按真实世界重力脱离上升中的主台面（yLocal = yWorld - riseDist <= 0），绝不向上反飘；
 *   - 刘白起跳踹开后获得向下与向外冲量、顺着岩柱翻滚坠入下方废墟。
 */
function evalDeckFractureSlab(
  slab: Pick<DeckFractureSlabState, 'id' | 'side' | 'cx' | 'cz'>,
  shiftSide: -1 | 1,
  t: number,
): {
  visible: boolean;
  attached: boolean;
  crackT: number;
  kickT: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  rx: number;
  ry: number;
  rz: number;
} {
  const isHeroSide = slab.side === shiftSide;
  const crackT = isHeroSide
    ? (slab.id === 'outer' ? 4.28 : 5.05)
    : (slab.id === 'outer' ? 4.18 : 4.62);
  const kickT = isHeroSide
    ? (slab.id === 'outer' ? 4.66 : 5.52)
    : 99.0;

  if (t < T_LIFTOFF) {
    return { visible: false, attached: true, crackT, kickT, x: slab.cx, y: 0, z: slab.cz, vy: 0, rx: 0, ry: 0, rz: 0 };
  }
  if (t < crackT) {
    // 裂离前严丝合缝贴合在台面缺口处，临裂前 0.45s 出现轻微震松下沉预兆
    const preStart = Math.max(T_LIFTOFF, crackT - 0.45);
    const preU = clamp01((t - preStart) / Math.max(0.10, crackT - preStart));
    const sag = slab.id === 'inner' ? -0.04 * smooth(preU) : -0.03 * smooth(preU);
    const tremor = preU > 0.05 ? Math.sin(t * 58 + slab.side * 2) * 0.012 * preU : 0;
    return {
      visible: true,
      attached: true,
      crackT,
      kickT,
      x: slab.cx,
      y: sag + tremor,
      z: slab.cz,
      vy: 0,
      rx: 0.014 * preU,
      ry: 0,
      rz: -slab.side * 0.018 * preU,
    };
  }

  const age = t - crackT;
  const riseNow = evalAltarRiseDist(t);
  const vAltarNow = (evalAltarRiseDist(t + 0.01) - riseNow) / 0.01;
  const riseAtCrack = evalAltarRiseDist(crackT);
  const preSag = slab.id === 'inner' ? -0.04 : -0.03;
  const yWorld0 = riseAtCrack + preSag;

  const vWorld0 = isHeroSide
    ? (slab.id === 'outer' ? 0.90 : 1.80)
    : 0.20;
  const gWorld = isHeroSide
    ? (slab.id === 'outer' ? 4.2 : 5.2)
    : 7.8;

  let yWorld = yWorld0 + vWorld0 * age - 0.5 * gWorld * age * age;
  let vWorld = vWorld0 - gWorld * age;
  let x = slab.cx;
  let z = slab.cz;
  let rx = 0.045 * age;
  let ry = slab.side * 0.03 * age;
  let rz = -slab.side * (0.018 + 0.16 * age);

  if (t > kickT) {
    const ka = t - kickT;
    const kickVy = slab.id === 'outer' ? -4.5 : -5.2;
    const gPost = slab.id === 'outer' ? 10.8 : 11.5;
    const vxPost = slab.side * (slab.id === 'outer' ? 1.55 : 1.35);
    const vzPost = slab.id === 'outer' ? 0.85 : 1.20;
    yWorld += kickVy * ka - 0.5 * gPost * ka * ka;
    vWorld += kickVy - gPost * ka;
    x += vxPost * ka;
    z += vzPost * ka;
    rx += (slab.id === 'outer' ? 0.55 : -0.50) * ka;
    ry += slab.side * 0.38 * ka;
    rz += -slab.side * 0.85 * ka;
  }

  const yLocal = Math.min(0, yWorld - riseNow);
  const vyLocal = vWorld - vAltarNow;
  const visible = yLocal > -riseNow - 3.6 && yLocal > -44.0;
  return { visible, attached: false, crackT, kickT, x, y: yLocal, z, vy: vyLocal, rx, ry, rz };
}

export function evalAltarRiseDist(t: number): number {
  if (t <= T_LIFTOFF) return 0;
  if (t < T_BEAT2_END) {
    // 3.85..4.20s: 院子破土松动，刚起步离地 (0 -> 0.35m，末速度 1.30 m/s)
    const u = (t - T_LIFTOFF) / (T_BEAT2_END - T_LIFTOFF);
    return 0.35 * Math.pow(u, 1.30);
  }
  if (t < 5.00) {
    // 4.20..5.00s (Beat ③ 头 0.8 秒起步要沉): 只升 1.80m (0.35m -> 2.15m)，伴着震动与喷土，速度 1.30 -> 3.20 m/s
    const u = (t - T_BEAT2_END) / 0.80;
    return 0.35 + 1.04 * u + 0.76 * u * u;
  }
  if (t < T_BEAT3_END) {
    // 5.00..6.60s (Beat ③ 后 1.6 秒加速顶起): 稳健加速抬升 (2.15m -> 7.80m)，完整露出夯土/地基条石/多层湿岩柱且确保院沿不遮挡刘白！
    const u = (t - 5.00) / (T_BEAT3_END - 5.00);
    return 2.15 + 3.65 * u + 2.00 * u * u;
  }
  if (t < T_CLIFF_ARRIVE) {
    // 6.60..8.55s (Beat ④ 穿云): 先稳健拔升让下方燃烧残庙清晰缩小 1.55s+ (7.8m -> 66m @ 8.10s)，再加速穿出云层落定 110.0m！
    const dur = T_CLIFF_ARRIVE - T_BEAT3_END;
    const u = (t - T_BEAT3_END) / dur;
    const ue = Math.pow(u, 1.18);
    const u2 = ue * ue;
    const u3 = u2 * ue;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + ue;
    const h01 = -2 * u3 + 3 * u2;
    return h00 * 7.80 + h10 * (5.20 * dur) + h01 * 110.0;
  }
  return 110.0;
}

export class TempleT2Runner {
  private readonly weaponTip = V3();
  readonly group = new THREE.Group();
  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  chosenBranch: TempleBranchChoice = 'left';

  private chaseWorld: ContinuousTempleWorld | null = null;
  private ascentGroup = new THREE.Group();
  // 28m+ 方案 A: 4 块真实从院子东西外沿切出的嵌合碎石块（3.85s 起升时严丝合缝嵌在台面上，再裂离按真实重力下坠，留下永久缺口）
  private fractureSlabs: DeckFractureSlabState[] = [];
  private gravityDebris: GravityDebrisSpec[] = [];
  private baseSceneryRoots: Array<{ obj: THREE.Object3D; baseY: number }> = [];
  private p1ArenaSolids: Solid[] = [];
  private p2ArenaSolids: Solid[] = [];
  private p2TopologyApplied = false;
  private clifftopLockedInShift = false;
  private heroScabbard: THREE.Group | null = null;
  private maxStationaryFloatObserved = 0;
  private maxHeroSeamCmDuringShift = 0;
  private maxBossSeamCmDuringShift = 0;

  // 28b/28d: 转阶段专属粗雷（天裂 & 远雷剪影闪光）+ 冷灰暴雨丝 + 柔和远云雷光背板（零硬边，照出刘白剪影）
  private shiftBoltHalo: LightningRibbonBatch;
  private shiftBoltCore: LightningRibbonBatch;
  private shiftRainBatch: LightningRibbonBatch;
  private herdScorchBatch: VoxelBoxBatch;
  private herdBoltLight: THREE.PointLight;
  private herdBolts: HerdBoltSpec[] = [];
  private evadeDive1StartT = 99;
  private evadeDive1EndT = 99;
  private evadeDive2StartT = 99;
  private evadeDive2EndT = 99;
  private evadeLaunchDustDone = false;
  private evadeLandDustDone = false;
  private rimBrakeDustDone = false;
  private shiftRainDrops: Array<{ rx: number; ry: number; rz: number; len: number; w: number; spd: number }> = [];
  private cloudBackdropMesh: THREE.Mesh | null = null;
  private cloudBackdropTex: THREE.CanvasTexture | null = null;
  private savedShiftLights = new Map<THREE.Light, number>();
  private shiftLightsDimmed = false;
  private shiftCelApplied = false;
  private savedGrade: { sat: number; exposure: number; vig: number } | null = null;

  private cineShot = new CineShotPlayer();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();
  private heroRestSeams: SeamRest | null = null;
  private bossRestSeams: SeamRest | null = null;

  private frozenShiftT: number | null = null;
  private shiftWallStartMs = 0;
  private lastStepWallMs = 0;
  private shiftWallElapsedSec = 0;
  private watchdogTriggered = false;
  private canUserSkip = false;
  private skipHold = 0;
  private lastShotId = -1;
  private shiftSide: -1 | 1 = -1;
  private shiftCutTimes: number[] = [];
  private heroStartPos = V3(-2.6, 0, 2.2);
  private bossStartPos = V3(2.4, 0, -2.5);
  private heroStartY = 0;
  private heroStartYaw = 0;
  private bossStartYaw = 0;
  private heroCurYaw = 0;
  private bossCurYaw = 0;
  private prevPreShiftHeroPos: THREE.Vector3 | null = null;
  private prevPreShiftHeroY = 0;
  private prevPreShiftHeroYaw: number | null = null;
  private prevPreShiftBossYaw: number | null = null;
  private heroRimPos = V3(-10.4, 0, 3.6);
  private heroLandPos = V3(-6.8, 0, 3.4);
  private bossFinalPos = V3(0.0, 0, -2.0);
  private heroRunPath: ShiftPath = { pts: [], totalLen: 0 };
  private heroRunStartT = 2.2;
  private heroRunEndT = 3.92;
  private bossWalkPath: ShiftPath = { pts: [], totalLen: 0 };
  private bossWalkStartT = 2.4;
  private bossWalkEndT = 2.4;
  private heroFootLock = new WorldFootLockController();
  private bossFootLock = new WorldFootLockController();
  private heroLandDustDone = false;
  private firedStrike1 = false;
  private firedStrike2 = false;
  private firedStrike3 = false;
  private firedCrackSfx = false;
  private firedLiftoffSfx = false;
  private firedJumpFlash1 = false;
  private firedJumpFlash2 = false;
  private firedJumpFlash3 = false;
  private firedBeat4Flash1 = false;
  private firedBeat4Flash2 = false;
  private firedCloudPunchSfx = false;
  private craterSprayAcc = 0;
  private lastHeroPos = V3(-2.1, 0, 2.2);
  private lastBossPos = V3(2.4, 0, -2.5);

  constructor(
    private host: TempleHost,
    private qte: SetpieceQteChain | null,
    private lightning: LightningSystem,
    private volClouds: VolumetricCloudSystem,
    private setMoodState: (m: 'base' | 'omen' | 'cloud' | 'p2') => void,
    private hideP1TempleExtras: (hide: boolean) => void,
    private syncRiseVisuals: (s: TempleRiseSyncState) => void,
  ) {
    this.group.name = 'templeT2Runner';
    this.ascentGroup.name = 'templeShiftAscentProps';
    this.ascentGroup.visible = false;
    this.group.add(this.ascentGroup);

    this.shiftBoltHalo = new LightningRibbonBatch(520, {
      name: 'templeShiftBoltHalo',
      additive: true,
      useGlowTex: true,
      opacity: 0.78,
      renderOrder: 22,
    });
    this.shiftBoltCore = new LightningRibbonBatch(520, {
      name: 'templeShiftBoltCore',
      additive: true,
      useGlowTex: false,
      opacity: 0.98,
      renderOrder: 23,
    });
    this.shiftRainBatch = new LightningRibbonBatch(260, {
      name: 'templeShiftRain',
      additive: true,
      useGlowTex: false,
      opacity: 0.34,
      renderOrder: 20,
    });
    this.shiftBoltHalo.mesh.userData.cineHdrBoost = [1.05, 1.22, 1.85];
    this.shiftBoltCore.mesh.userData.cineHdrBoost = [1.85, 2.05, 2.55];
    this.shiftRainBatch.mesh.userData.cineHdrBoost = [0.85, 0.95, 1.15];
    registerPostDofLayer(this.shiftBoltHalo.mesh);
    registerPostDofLayer(this.shiftBoltCore.mesh);
    registerPostDofLayer(this.shiftRainBatch.mesh);
    this.herdScorchBatch = new VoxelBoxBatch(64, {
      name: 'templeHerdBoltScorches',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.herdBoltLight = new THREE.PointLight(0x9ed4ff, 0, 10.5, 2);
    this.herdBoltLight.position.set(0, 1.5, 0);
    this.group.add(this.shiftBoltHalo.mesh, this.shiftBoltCore.mesh, this.shiftRainBatch.mesh, this.herdScorchBatch.mesh, this.herdBoltLight);

    let rs = 28203;
    const rng = () => {
      rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
      return rs / 4294967296;
    };
    for (let i = 0; i < 220; i++) {
      this.shiftRainDrops.push({
        rx: (rng() - 0.5) * 34,
        ry: rng() * 18 - 4,
        rz: (rng() - 0.5) * 24,
        len: 1.5 + rng() * 1.9,
        w: 0.015 + rng() * 0.012,
        spd: 22 + rng() * 10,
      });
    }
    void this.qte;
  }

  private dimCourtyardLightsForShot1(on: boolean) {
    if (on) {
      if (this.shiftLightsDimmed) return;
      this.shiftLightsDimmed = true;
      this.savedShiftLights.clear();
      worldScene.traverse(o => {
        if (!(o as THREE.Light).isLight) return;
        const lt = o as THREE.Light;
        if ((lt as THREE.PointLight).isPointLight) {
          this.savedShiftLights.set(lt, lt.intensity);
          lt.intensity *= 0.16;
        }
      });
    } else if (this.shiftLightsDimmed) {
      this.shiftLightsDimmed = false;
      for (const [lt, base] of this.savedShiftLights) {
        lt.intensity = base;
      }
      this.savedShiftLights.clear();
    }
  }

  private clearShiftFx() {
    this.shiftBoltHalo.reset();
    this.shiftBoltHalo.commit();
    this.shiftBoltCore.reset();
    this.shiftBoltCore.commit();
    this.shiftRainBatch.reset();
    this.shiftRainBatch.commit();
    this.herdScorchBatch.reset();
    this.herdScorchBatch.commit();
    this.herdBoltLight.intensity = 0;
    if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
    this.dimCourtyardLightsForShot1(false);
    if (this.shiftCelApplied) {
      setActorCelOverride(null);
      this.shiftCelApplied = false;
    }
    if (this.savedGrade) {
      GRADE.sat = this.savedGrade.sat;
      GRADE.exposure = this.savedGrade.exposure;
      GRADE.vig = this.savedGrade.vig;
      this.savedGrade = null;
    }
  }

  setBranchOverride(b: TempleBranchChoice | null) {
    if (b) this.chosenBranch = b;
  }

  private p1RefsCaptured = false;

  /** 28f: 在一阶段提前构好云顶断崖与下落碎石几何，避免转阶段首帧同步卡顿。 */
  prewarmGeometry() {
    this.ensureGeometryBuilt();
  }

  private ensureGeometryBuilt() {
    if (this.chaseWorld) return;
    this.chaseWorld = buildContinuousTempleChaseWorld();
    this.group.add(this.chaseWorld.root);

    // 28d: 柔和远云雷光背板（多团水平展布的积雨云柔光贴图，杜绝圆形聚光球感！每次落脚随远雷照亮整片云层，挑出刘白剪影）
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas');
      cv.width = 256; cv.height = 128;
      const g2 = cv.getContext('2d');
      if (g2) {
        const lobes: ReadonlyArray<readonly [number, number, number, number, number]> = [
          [ 62, 68, 56, 32, 0.58],
          [116, 56, 68, 40, 0.72],
          [176, 66, 62, 34, 0.62],
          [214, 76, 40, 26, 0.42],
          [ 34, 78, 34, 22, 0.36],
          [138, 80, 74, 28, 0.46],
        ];
        for (const [cxL, cyL, rxL, ryL, alpha] of lobes) {
          g2.save();
          g2.translate(cxL, cyL);
          g2.scale(rxL, ryL);
          const gr = g2.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
          gr.addColorStop(0.00, `rgba(210, 224, 240, ${alpha})`);
          gr.addColorStop(0.45, `rgba(155, 172, 194, ${alpha * 0.55})`);
          gr.addColorStop(0.80, `rgba(104, 120, 140, ${alpha * 0.16})`);
          gr.addColorStop(1.00, 'rgba(60, 74, 92, 0.00)');
          g2.fillStyle = gr;
          g2.beginPath();
          g2.arc(0, 0, 1.0, 0, Math.PI * 2);
          g2.fill();
          g2.restore();
        }
      }
      this.cloudBackdropTex = new THREE.CanvasTexture(cv);
      const bm = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 24),
        new THREE.MeshBasicMaterial({
          map: this.cloudBackdropTex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        }),
      );
      bm.name = 'templeShiftCloudFlashBackdrop';
      bm.visible = false;
      bm.frustumCulled = false;
      bm.renderOrder = 18;
      registerPostDofLayer(bm);
      this.ascentGroup.add(bm);
      this.cloudBackdropMesh = bm;
    }

    // 28m+ 方案 A: 构建 4 块与主台面同体素网格、同石板花纹与夯土断面的真实台沿可裂石块（绝不凭空生成在半空！）
    for (const spec of TEMPLE_DECK_FRACTURE_SLABS) {
      const mesh = buildRealDeckFractureSlab(spec);
      mesh.visible = false;
      this.ascentGroup.add(mesh);
      this.fractureSlabs.push({
        mesh,
        id: spec.id,
        side: spec.side,
        cx: spec.cx,
        cz: spec.cz,
        crackBurstDone: false,
        kickBurstDone: false,
        lastAttached: true,
        lastY: 0,
        lastVy: 0,
      });
    }

    // 28i/28j: 42 块从粗岩柱侧面、夯土撕裂层与地基条石层崩落的泥土/断砖/地基石，全在 Beat ③–④ 顺着柱身重力加速下坠到废墟地面或掉进裂缝（0 悬空静止！）
    const debSpecs: ReadonlyArray<readonly [boolean, number, number, number, number, number, number, number, number, number]> = [
      // [isArch, archOrSeed, x0, y0, z0, vx, vy0, vz, g, releaseT]
      [true,  0,  11.4, -0.4,  2.4,  2.2, -1.6,  0.8, 20.0, 3.92],
      [true,  1, -11.6, -0.3, -1.8, -2.5, -1.8, -0.4, 21.0, 4.02],
      [true,  2,   9.6, -0.5, -9.2,  1.8, -1.4, -1.6, 22.0, 4.18],
      [true,  3, -10.8, -0.4,  4.8, -2.1, -1.5,  1.5, 20.0, 4.30],
      [true,  0,   8.2, -0.6,  5.2,  2.4, -2.0,  1.8, 22.0, 4.52],
      [true,  1,  -6.4, -0.5, -11.2,-1.6, -1.8, -1.9, 23.0, 4.78],
      [false, 11, -8.8, -2.2,  5.0, -1.8, -2.2,  1.6, 24.0, 4.24],
      [false, 17, -3.4, -3.2,  6.2, -0.8, -2.4,  2.1, 25.0, 4.44],
      [false, 23,  4.6, -2.8,  5.8,  1.6, -2.4,  1.8, 24.0, 4.68],
      [false, 31, -9.2, -4.5,  0.8, -2.2, -2.6,  0.6, 25.0, 4.98],
      [false, 37,  7.4, -4.2,  3.2,  2.1, -2.6,  1.4, 24.0, 5.26],
      [false, 43, -4.8, -3.4,  5.4, -1.4, -2.4,  1.9, 25.0, 5.56],
      [false, 53,  9.0, -2.8,  4.6,  1.9, -2.4,  1.6, 24.0, 5.88],
      [false, 61, -7.2, -4.4,  4.2, -1.7, -2.6,  1.5, 24.0, 6.18],
      [true,  2,   6.2, -0.5,  5.6,  1.6, -2.2,  1.9, 22.0, 6.52],
      [false, 71, -3.8, -3.4,  6.0, -1.2, -2.8,  2.0, 25.0, 6.85],
      [false, 79,  5.2, -4.6,  5.2,  1.5, -2.9,  1.8, 24.0, 7.15],
      [false, 83, -6.5, -5.2,  3.6, -1.8, -3.0,  1.5, 25.0, 7.45],
      [false, 89, -10.2, -1.6,  4.4, -2.0, -2.0,  1.4, 24.0, 4.12],
      [false, 97,  10.4, -1.8,  3.8,  2.2, -2.2,  1.2, 24.0, 4.38],
      [false, 103, -6.4, -2.8,  6.6, -1.4, -2.3,  2.2, 25.0, 4.86],
      [false, 109,  6.8, -2.9,  6.4,  1.5, -2.4,  2.0, 25.0, 5.14],
      [false, 113, -8.4, -5.2,  4.8, -1.9, -2.8,  1.7, 25.0, 5.44],
      [false, 127,  8.6, -5.0,  4.6,  1.8, -2.8,  1.6, 25.0, 5.76],
      // 28j 新增：紧贴岩柱西/东/南面与夯土撕裂层、地基石层持续剥落的土块与断砖（地面仰拍镜头正前方清晰可见！）
      [false, 131, -11.0, -1.2,  3.4, -1.3, -1.8,  1.2, 22.0, 4.22],
      [false, 137,  11.0, -1.2,  3.4,  1.3, -1.8,  1.2, 22.0, 4.22],
      [false, 139, -11.4, -1.5, -0.6, -1.5, -2.0,  0.5, 23.0, 4.48],
      [false, 149,  11.4, -1.5, -0.6,  1.5, -2.0,  0.5, 23.0, 4.48],
      [false, 151,  -8.6, -1.8,  4.6, -1.0, -1.9,  1.4, 22.0, 4.72],
      [false, 157,   8.6, -1.8,  4.6,  1.0, -1.9,  1.4, 22.0, 4.72],
      [false, 163, -10.8, -2.6,  2.2, -1.4, -2.1,  1.1, 23.0, 5.04],
      [false, 167,  10.8, -2.6,  2.2,  1.4, -2.1,  1.1, 23.0, 5.04],
      [true,  3,   -10.2, -1.1,  4.2, -1.5, -1.7,  1.3, 21.0, 5.18],
      [true,  0,    10.2, -1.1,  4.2,  1.5, -1.7,  1.3, 21.0, 5.18],
      [false, 173,  -5.4, -3.6,  6.2, -0.7, -2.4,  1.6, 24.0, 5.36],
      [false, 179,   5.4, -3.6,  6.2,  0.7, -2.4,  1.6, 24.0, 5.36],
      [false, 181, -11.2, -5.6,  0.4, -1.6, -2.6,  0.8, 24.0, 5.64],
      [false, 191,  11.2, -5.6,  0.4,  1.6, -2.6,  0.8, 24.0, 5.64],
      [false, 193,  -9.4, -6.8,  3.8, -1.4, -2.8,  1.2, 24.0, 5.96],
      [false, 197,   9.4, -6.8,  3.8,  1.4, -2.8,  1.2, 24.0, 5.96],
      [false, 199,  -7.6, -8.2,  4.8, -1.2, -2.9,  1.4, 24.0, 6.26],
      [false, 211,   7.6, -8.2,  4.8,  1.2, -2.9,  1.4, 24.0, 6.26],
    ];
    for (let i = 0; i < debSpecs.length; i++) {
      const [isArch, key, x0, y0, z0, vx, vy0, vz, g, releaseT] = debSpecs[i];
      const mesh = isArch ? buildAmbientTempleFragment(key) : buildFallingRockClod(key);
      if (isArch) mesh.scale.setScalar(0.72);
      mesh.visible = false;
      this.ascentGroup.add(mesh);
      this.gravityDebris.push({
        mesh,
        x0, y0, z0, vx, vy0, vz, g, releaseT,
        rot0: [0.08 * (i % 3 - 1), i * 0.7, 0.06 * (i % 2 ? 1 : -1)],
        rotVel: [(i % 2 ? 1 : -1) * 1.15, (i % 3 - 1) * 0.85, (i % 2 ? -1 : 1) * 1.35],
        groundHitDone: false,
        lastY: y0, lastVy: 0,
      });
    }
    void prewarmSubtree(this.group);
  }

  private ensureWorldBuilt() {
    this.ensureGeometryBuilt();
    if (this.p1RefsCaptured) return;
    this.p1RefsCaptured = true;
    for (const ch of this.host.root.children) {
      if (ch.name === 'templeSetpiece') continue;
      if ((ch as THREE.Light).isLight) continue;
      if (ch.name.startsWith('templeVista') || ch.name.startsWith('farHorizon') || ch.name === 'farVoxelSmoke') continue;
      this.baseSceneryRoots.push({ obj: ch, baseY: ch.position.y });
    }
    for (const s of this.host.solids.list) {
      if (s.on) this.p1ArenaSolids.push(s);
    }
  }

  private ensureHeroScabbard(hero: BattleActor) {
    if (this.heroScabbard) return;
    const hips = hero.bones.hips;
    if (!hips) return;
    const sc = new THREE.Group();
    sc.name = 'templeShiftTempScabbard';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), toon(0x1b191d));
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.07), toon(0xb88c3e));
    mouth.position.z = 0.34;
    sc.add(body, mouth);
    sc.position.set(0.24, 0.04, -0.18);
    sc.rotation.set(0.22, 0.08, 0);
    sc.userData.noBatch = true;
    hips.add(sc);
    this.heroScabbard = sc;
  }

  private restoreHeroBladeAndScabbard() {
    const ha = this.host.heroActor();
    if (ha) {
      const b = ha.bones as Record<string, THREE.Object3D | undefined>;
      if (b.blade) b.blade.visible = true;
      if (b.weapon) b.weapon.visible = true;
    }
    if (this.heroScabbard) {
      this.heroScabbard.parent?.remove(this.heroScabbard);
      this.heroScabbard.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          (o.material as THREE.Material)?.dispose();
        }
      });
      this.heroScabbard = null;
    }
  }

  private resetArmBonePositions(a: BattleActor) {
    const b = a.bones;
    for (const k of ['shL', 'armL', 'foreL', 'handL', 'shR', 'armR', 'foreR', 'handR'] as const) {
      const bn = b[k];
      if (bn?.rest) bn.position.copy(bn.rest.p);
    }
  }

  /** 28l: 3D 线段-AABB 相交测试，用来在第④段选出绝对不被汉阙/钟亭/石灯遮挡刘白与石雷的院外机位。 */
  private segmentHitsProp(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    px: number, pz: number, hx: number, hz: number, maxY: number,
  ): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let tMin = 0.02, tMax = 0.98;
    const clipAxis = (p0: number, d: number, lo: number, hi: number): boolean => {
      if (Math.abs(d) < 1e-6) return p0 >= lo && p0 <= hi;
      let t1 = (lo - p0) / d;
      let t2 = (hi - p0) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      return tMin <= tMax;
    };
    if (!clipAxis(ax, dx, px - hx, px + hx)) return false;
    if (!clipAxis(ay, dy, -0.1, maxY)) return false;
    if (!clipAxis(az, dz, pz - hz, pz + hz)) return false;
    return tMin <= tMax;
  }

  /** 28m+: 精确 16:9 针孔投影测试，确保第①/②/④段机位在任意起手站位下都同时守住人物占比、大殿完整入画与下方火海可见。 */
  private projectCamPoint(
    cam: readonly [number, number, number],
    look: readonly [number, number, number],
    fovDeg: number,
    px: number,
    py: number,
    pz: number,
  ): { ndcX: number; ndcY: number; depth: number } {
    let fx = look[0] - cam[0];
    let fy = look[1] - cam[1];
    let fz = look[2] - cam[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = -fz;
    let rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    const dx = px - cam[0];
    const dy = py - cam[1];
    const dz = pz - cam[2];
    const depth = dx * fx + dy * fy + dz * fz;
    const xCam = dx * rx + dz * rz;
    const yCam = dx * ux + dy * uy + dz * uz;
    const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
    const tanHalfH = tanHalfV * (16 / 9);
    const dSafe = Math.max(0.1, depth);
    return {
      ndcX: xCam / (dSafe * tanHalfH),
      ndcY: yCam / (dSafe * tanHalfV),
      depth,
    };
  }

  /**
   * 28m+: 按刘白与石雷的真实开场站位动态求解第①、②段近中景机位：
   *   - 彻底告别旧版远拉至 z=26.8/y=18.4（人仅 ~5%）的俯视小人感；
   *   - 拉近压低至刘白/石雷身后偏侧，看清两人的稳身/踉跄反应与动作（刘白屏高 >= 10%，目标 12–18%）；
   *   - 同步严格校核整座大殿劈裂四点（-6.8..+6.8, y=9.7, z=-14.5）完整入画，且零石灯/汉阙/钟亭遮挡。
   */
  private solveBeat12Framing(
    hsx: number, hsz: number,
    bsx: number, bsz: number,
    s: -1 | 1,
  ): {
    b1aBase: [number, number, number]; b1aLook: [number, number, number]; b1aFov: number;
    b1bBase: [number, number, number]; b1bLook: [number, number, number]; b1bFov: number;
    b2Base: [number, number, number]; b2Look: [number, number, number]; b2Fov: number;
  } {
    const props = P2_TEMPLE_CLIFF_LAYOUT.solids;
    const countBlocked = (cx: number, cy: number, cz: number, tx: number, tz: number): number => {
      let blocked = 0;
      for (const ty of [0.32, 1.0, 1.65]) {
        for (const p of props) {
          if (this.segmentHitsProp(cx, cy, cz, tx, ty, tz, p.x, p.z, p.hx + 0.14, p.hz + 0.14, p.maxY + 0.10)) {
            blocked++;
            break;
          }
        }
      }
      return blocked;
    };

    const hallTargets: ReadonlyArray<readonly [number, number, number]> = [
      [-6.8, 9.7, -14.5],
      [ 0.0, 9.7, -14.5],
      [ 6.8, 9.7, -14.5],
      [ 0.0, 4.2, -14.5],
    ];
    const midX = (hsx + bsx) * 0.5;
    const maxZ = Math.max(hsz, bsz);

    // 1) 求解第①段（0.50s）机位：优先让人 >= 11.5% 且整座大殿完整落在画框内、零遮挡
    let bestB1Score = -1e9;
    let b1aBase: [number, number, number] = [s * 1.2, 7.2, Math.max(2.0, Math.min(18.0, maxZ + 11.0))];
    let b1aLook: [number, number, number] = [0.0, 3.8, -14.5];
    let b1aFov = 54;

    const czGrid: number[] = [];
    for (const dz of [7.2, 8.8, 10.4, 12.2, 14.2, 16.4]) {
      czGrid.push(Math.max(0.8, Math.min(20.5, maxZ + dz)));
    }
    // 当双人在北端大殿脚下开转阶段（maxZ <= -11）时，补充中后景机位确保整座大殿劈裂 100% 完整入画！
    for (const absZ of [7.5, 11.0, 15.0]) {
      if (czGrid.every(v => Math.abs(v - absZ) > 1.2)) czGrid.push(absZ);
    }
    const cxGrid = [midX * 0.4, midX * 0.75, 0, s * 2.2, -s * 2.2, s * 4.5, -s * 4.5]
      .map(v => Math.max(-9.0, Math.min(9.0, v)));

    for (const fov of [52, 56]) {
      for (const cz of czGrid) {
        for (const cy of [4.6, 5.8, 7.2, 8.8, 10.6]) {
          for (const cx of cxGrid) {
            // 避免相机落入石灯/钟亭/汉阙内部
            if (props.some(p => Math.abs(cx - p.x) < p.hx + 0.55 && Math.abs(cz - p.z) < p.hz + 0.55 && cy < p.maxY + 0.8)) {
              continue;
            }
            const cam: [number, number, number] = [cx, cy, cz];
            const dH = Math.hypot(hsx - cx, hsz - cz);
            const dB = Math.hypot(bsx - cx, bsz - cz);
            if (dH < 5.0 || dB < 5.0) continue;

            // 先用中点估计瞄点，再微调 ly 使大殿屋顶与地面双人同时落在安全画框内
            const lx = Math.max(-2.6, Math.min(2.6, midX * 0.35));
            const lz = -14.5;
            for (const ly of [2.6, 3.6, 4.6, 5.6]) {
              const look: [number, number, number] = [lx, ly, lz];

              let hallOk = true;
              let hallTopMaxY = -9;
              let hallSideMaxX = 0;
              for (const [hx, hy, hz] of hallTargets) {
                const pr = this.projectCamPoint(cam, look, fov, hx, hy, hz);
                if (pr.depth < 2.0 || Math.abs(pr.ndcX) > 0.89 || Math.abs(pr.ndcY) > 0.89) {
                  hallOk = false;
                  break;
                }
                if (pr.ndcY > hallTopMaxY) hallTopMaxY = pr.ndcY;
                if (Math.abs(pr.ndcX) > hallSideMaxX) hallSideMaxX = Math.abs(pr.ndcX);
              }
              if (!hallOk) continue;

              const hFoot = this.projectCamPoint(cam, look, fov, hsx, 0.0, hsz);
              const hHead = this.projectCamPoint(cam, look, fov, hsx, 1.82, hsz);
              const bFoot = this.projectCamPoint(cam, look, fov, bsx, 0.0, bsz);
              const bHead = this.projectCamPoint(cam, look, fov, bsx, 2.18, bsz);
              if (hFoot.depth < 2.8 || bFoot.depth < 2.8) continue;
              if (Math.abs(hFoot.ndcX) > 0.86 || Math.abs(hHead.ndcX) > 0.86 || hFoot.ndcY < -0.90 || hHead.ndcY > 0.86) continue;
              if (Math.abs(bFoot.ndcX) > 0.86 || Math.abs(bHead.ndcX) > 0.86 || bFoot.ndcY < -0.90 || bHead.ndcY > 0.86) continue;

              const heroPct = (hHead.ndcY - hFoot.ndcY) * 50;
              const bossPct = (bHead.ndcY - bFoot.ndcY) * 50;
              const hBlock = countBlocked(cx, cy, cz, hsx, hsz);
              const bBlock = countBlocked(cx, cy, cz, bsx, bsz);

              let score = 0;
              score -= (hBlock * 170 + bBlock * 170);
              // 核心目标：刘白屏高 14%–18.5%（硬门槛 >= 10%），同时上下留足呼吸感不贴边
              if (heroPct < 11.5) score -= (11.5 - heroPct) * 65;
              else if (heroPct <= 18.5) score += 95 + (heroPct - 11.5) * 4.5;
              else score += 126 - (heroPct - 18.5) * 14.0;
              if (bossPct < 10.0) score -= (10.0 - bossPct) * 28;
              else score += Math.min(42, (bossPct - 10.0) * 4.5);
              // 大殿屋顶稳稳留出雷光天空余量（0.48..0.76），绝不顶边
              if (hallTopMaxY > 0.78) score -= (hallTopMaxY - 0.78) * 240;
              else if (hallTopMaxY >= 0.44) score += 26;
              if (hallSideMaxX > 0.78) score -= (hallSideMaxX - 0.78) * 140;
              // 人物脚下留出舒展呼吸感（ndcY >= -0.76，绝不紧贴底边！）
              const minFootY = Math.min(hFoot.ndcY, bFoot.ndcY);
              if (minFootY < -0.76) score -= (-0.76 - minFootY) * 260;
              // 略偏好贴近战局中低机位与对称构图
              score -= Math.abs(cx - midX * 0.35) * 2.2;
              score -= Math.abs(cy - 7.4) * 2.6;
              score -= (fov - 52) * 1.5;

              if (score > bestB1Score) {
                bestB1Score = score;
                b1aBase = cam;
                b1aLook = look;
                b1aFov = fov;
              }
            }
          }
        }
      }
    }

    // 第①段末（2.20s）：在保持大殿完整入画的前提下朝起跳侧缓缓轻推，让镜头有呼吸推进感
    let b1bBase: [number, number, number] = [b1aBase[0] + s * 0.75, Math.max(4.4, b1aBase[1] - 0.35), Math.max(0.8, b1aBase[2] - 0.45)];
    let b1bLook: [number, number, number] = [b1aLook[0] + s * 0.35, b1aLook[1] - 0.2, b1aLook[2]];
    const b1bFov = b1aFov;
    const b1bHallOk = hallTargets.every(([hx, hy, hz]) => {
      const pr = this.projectCamPoint(b1bBase, b1bLook, b1bFov, hx, hy, hz);
      return pr.depth > 2.0 && Math.abs(pr.ndcX) <= 0.90 && Math.abs(pr.ndcY) <= 0.90;
    });
    if (!b1bHallOk) {
      b1bBase = [b1aBase[0] + s * 0.35, b1aBase[1], b1aBase[2]];
      b1bLook = [b1aLook[0], b1aLook[1] - 0.15, b1aLook[2]];
    }

    // 2) 求解第②段中段（3.05s）机位：跟踪折返闪避中的刘白与稳立挥戟的石雷，并同时校核 2.65/3.05/3.45s 三处零石灯/汉阙遮挡
    const sampleHeroAt = (ts: number): [number, number] => {
      if (this.heroRunPath.totalLen > 0.35 && ts >= this.heroRunStartT) {
        const run = evalTrapezoidRun(Math.min(ts, this.heroRunEndT), this.heroRunStartT, this.heroRunEndT, this.heroRunPath.totalLen, 0.11, 0.11);
        const sp = sampleShiftPath(this.heroRunPath, run.dist);
        return [sp.x, sp.z];
      }
      return [hsx, hsz];
    };
    const [h2x, h2z] = sampleHeroAt(3.05);
    const [h2aX, h2aZ] = sampleHeroAt(2.70);
    const [h2cX, h2cZ] = sampleHeroAt(3.45);
    let b2x = bsx;
    let b2z = bsz;
    const t2Mid = 3.05;
    if (this.bossWalkPath.totalLen > 0.35 && t2Mid >= this.bossWalkStartT) {
      if (t2Mid <= this.bossWalkEndT) {
        const wr = evalTrapezoidRun(t2Mid, this.bossWalkStartT, this.bossWalkEndT, this.bossWalkPath.totalLen, 0.16, 0.16);
        const sp = sampleShiftPath(this.bossWalkPath, wr.dist);
        b2x = sp.x;
        b2z = sp.z;
      } else {
        b2x = this.bossFinalPos.x;
        b2z = this.bossFinalPos.z;
      }
    }

    const mid2X = lerp(h2x, b2x, 0.28);
    const mid2Z = lerp(h2z, b2z, 0.28);
    const max2Z = Math.max(h2z, h2aZ, b2z);
    let bestB2Score = -1e9;
    let b2Base: [number, number, number] = [s * 7.4, 7.6, Math.max(7.0, Math.min(16.5, max2Z + 10.0))];
    let b2Look: [number, number, number] = [mid2X, 1.35, mid2Z - 1.5];
    const b2Fov = 50;

    for (const fx of [0.25, 0.45, 0.65, 0.85]) {
      const cx = lerp(b1bBase[0], s * 12.6, fx);
      for (const cy of [6.8, 7.8, 8.8, 9.8]) {
        for (const dz of [7.5, 9.5, 11.5, 13.5]) {
          const cz = Math.max(7.2, Math.min(18.0, max2Z + dz));
          // 严禁第②段机位或过渡轨迹穿过汉阙铜顶（高 5.2m）/钟亭/石灯！
          const camHitsProp = props.some(p => {
            const topY = p.maxY > 3.0 ? p.maxY + 1.85 : p.maxY + 0.9;
            return (
              (Math.abs(cx - p.x) < p.hx + 1.1 && Math.abs(cz - p.z) < p.hz + 1.1 && cy < topY) ||
              this.segmentHitsProp(b1bBase[0], b1bBase[1], b1bBase[2], cx, cy, cz, p.x, p.z, p.hx + 0.85, p.hz + 0.85, topY) ||
              this.segmentHitsProp(cx, cy, cz, s * 12.8, 5.2, 14.6, p.x, p.z, p.hx + 0.85, p.hz + 0.85, topY)
            );
          });
          if (camHitsProp) continue;
          const cam: [number, number, number] = [cx, cy, cz];
          const look: [number, number, number] = [mid2X, 1.35, Math.min(mid2Z - 1.0, 1.5)];
          const hFoot = this.projectCamPoint(cam, look, b2Fov, h2x, 0.0, h2z);
          const hHead = this.projectCamPoint(cam, look, b2Fov, h2x, 1.82, h2z);
          const bFoot = this.projectCamPoint(cam, look, b2Fov, b2x, 0.0, b2z);
          const bHead = this.projectCamPoint(cam, look, b2Fov, b2x, 2.18, b2z);
          if (hFoot.depth < 3.5 || bFoot.depth < 3.5) continue;
          if (Math.abs(hFoot.ndcX) > 0.84 || Math.abs(hHead.ndcX) > 0.84 || hFoot.ndcY < -0.88 || hHead.ndcY > 0.86) continue;
          if (Math.abs(bFoot.ndcX) > 0.86 || Math.abs(bHead.ndcX) > 0.86 || bFoot.ndcY < -0.88 || bHead.ndcY > 0.86) continue;

          const heroPct = (hHead.ndcY - hFoot.ndcY) * 50;
          const bossPct = (bHead.ndcY - bFoot.ndcY) * 50;
          const hBlock = countBlocked(cx, cy, cz, h2x, h2z);
          const hBlockA = countBlocked(cx, cy, cz, h2aX, h2aZ);
          const hBlockC = countBlocked(cx, cy, cz, h2cX, h2cZ);
          const bBlock = countBlocked(cx, cy, cz, b2x, b2z);

          let score = 0;
          score -= (hBlock * 190 + hBlockA * 95 + hBlockC * 85 + bBlock * 170);
          if (heroPct < 11.5) score -= (11.5 - heroPct) * 50;
          else if (heroPct <= 20.0) score += 80 + (heroPct - 11.5) * 5.0;
          else score += 122 - (heroPct - 20.0) * 6.0;
          if (bossPct >= 9.5) score += Math.min(35, (bossPct - 9.5) * 4.0);
          // 顺滑过渡到 3.55s 的 [s*12.8, 5.2, 14.6]
          score -= Math.abs(fx - 0.55) * 18;
          score -= Math.abs(cy - 7.2) * 3.0;

          if (score > bestB2Score) {
            bestB2Score = score;
            b2Base = cam;
            b2Look = look;
          }
        }
      }
    }

    return { b1aBase, b1aLook, b1aFov, b1bBase, b1bLook, b1bFov, b2Base, b2Look, b2Fov };
  }

  /**
   * 28l / 28m+: 按刘白与石雷的真实落点动态求解第④段院外侧俯机位：
   *   - 较 28m 拉近镜头并收紧视角（ax=14.6..19.0, fov=50°），把刘白与石雷从 ~13% 放大到 ~18–22%，全程零遮挡稳居画框上半区；
   *   - 同步校验下方燃烧破庙与火海（rise=22m / 45m）在画面下半区与侧方清晰可见、持续缩小至穿云，绝不因推近把破庙火海裁丢。
   */
  private solveBeat4Overlook(
    hlx: number, hlz: number,
    bfx: number, bfz: number,
    s: -1 | 1,
  ): {
    b3EndBase: [number, number, number];
    b3EndLook: [number, number, number];
    k1Base: [number, number, number]; k1Look: [number, number, number];
    k2Base: [number, number, number]; k2Look: [number, number, number];
    k3Base: [number, number, number]; k3Look: [number, number, number];
  } {
    const props = P2_TEMPLE_CLIFF_LAYOUT.solids;
    const countBlocked = (cx: number, cy: number, cz: number, tx: number, tz: number): number => {
      let blocked = 0;
      for (const ty of [0.28, 0.98, 1.66]) {
        let hit = false;
        for (const p of props) {
          // 汉阙铜顶实测高达 5.32m（步阶石檐宽于底座），钟亭屋脊比地面碰撞箱略高；校核时按真实体素高度抬高包络，杜绝第④段铜顶遮挡石雷！
          const isQue = p.maxY >= 3.7;
          const topY = isQue ? 5.60 : (p.maxY > 3.0 ? p.maxY + 0.85 : p.maxY + 0.22);
          const pad = isQue ? 0.36 : 0.24;
          if (this.segmentHitsProp(cx, cy, cz, tx, ty, tz, p.x, p.z, p.hx + pad, p.hz + pad, topY)) {
            hit = true;
            break;
          }
        }
        if (hit) blocked++;
      }
      return blocked;
    };

    const fovMain = 51;

    // 给定高侧俯机位，解析计算瞄点：
    //   - 保持足够院外偏高（ax=18.6..22.2, cy=7.8..9.4）且严格零汉阙/石灯遮挡（h4/b4），fov=51° 兼顾双人放大（~15.5–18.5%）与宽阔俯视视野；
    //   - 明确校核 k1 (22m) 与 k2 (46m, ~7.65s) 下方燃烧破庙与火海完全不被台面遮挡且稳稳落在左下视野内持续缩小！
    const computeLook = (cam: [number, number, number], pitchExtra: number, abyssBias: number, fovDeg = fovMain): [number, number, number] => {
      const [cx, cy, cz] = cam;
      const thV = Math.tan((fovDeg * Math.PI) / 360);
      const thH = thV * (16 / 9);
      const dH = Math.hypot(hlx - cx, hlz - cz);
      const dB = Math.hypot(bfx - cx, bfz - cz);
      const azH = Math.atan2(hlx - cx, hlz - cz);
      const azB = Math.atan2(bfx - cx, bfz - cz);
      const azMid = wrapAngle(azH + wrapAngle(azB - azH) * 0.5);
      const azSpread = Math.abs(wrapAngle(azB - azH)) * 0.5;
      // 水平朝向往北侧燃烧大殿与开阔深渊偏转，同时保证两人都稳在 |ndcX| <= 0.70 内（不贴画面边）
      const maxOffsetFromCenter = Math.max(0.05, Math.atan(0.70 * thH) - azSpread);
      const shiftAz = -s * Math.min(maxOffsetFromCenter, abyssBias);
      const azLook = wrapAngle(azMid + shiftAz);

      const elHTop = Math.atan2(2.04 - cy, dH);
      const elBTop = Math.atan2(2.22 - cy, dB);
      const maxHeadEl = Math.max(elHTop, elBTop);
      // 头顶落在约 +0.62 * tanHalfV 处（杜绝 7.25..7.50s 石雷头顶触顶裁边，保证全段 h4/b4！），下半画面敞开给岩柱与燃烧破庙火海！
      const headOffsetRad = Math.atan(0.62 * thV);
      const targetPitch = Math.max(-0.80, Math.min(-0.30, maxHeadEl - headOffsetRad + pitchExtra));

      const distLook = 26.0;
      const cosP = Math.cos(targetPitch);
      return [
        cx + Math.sin(azLook) * cosP * distLook,
        cy + Math.sin(targetPitch) * distLook,
        cz + Math.cos(azLook) * cosP * distLook,
      ];
    };

    const deckBlocksSight = (cam: readonly [number, number, number], tx: number, ty: number, tz: number): boolean => {
      // 近似主台面厚石板包络（含侧翼）：若相机到下方破庙火海的射线穿过主台面，则台面会挡死火海
      return this.segmentHitsProp(cam[0], cam[1], cam[2], tx, ty, tz, 0, -3.2, 11.4, 7.8, 0.25);
    };

    let bestScore = -1e9;
    let bestCam: [number, number, number] = [s * 20.6, 8.6, 3.6];

    for (const ax of [18.6, 19.8, 21.0, 22.2]) {
      for (const cy of [7.8, 8.6, 9.4, 10.2]) {
        for (const cz of [-1.2, 0.2, 1.6, 3.0, 4.4, 5.8, 7.2, 8.6, 9.8]) {
          const cx = s * ax;
          const dH = Math.hypot(hlx - cx, hlz - cz);
          const dB = Math.hypot(bfx - cx, bfz - cz);
          if (dH < 10.2 || dB < 12.5 || dH > 23.5 || dB > 29.0) continue;

          const cB3: [number, number, number] = [lerp(s * 15.8, cx, 0.74), Math.max(5.4, cy - 2.0), lerp(11.2, cz + 1.4, 0.74)];
          const cK1: [number, number, number] = [cx, cy - 0.15, cz + 0.35];
          const cK2: [number, number, number] = [cx + s * 0.85, cy + 1.65, cz - 0.35];
          const cK3: [number, number, number] = [cx - s * 2.4, cy + 3.2, cz + 3.0];

          let hBlock = 0;
          let bBlock = 0;
          const cMid: [number, number, number] = [lerp(cB3[0], cK1[0], 0.5), lerp(cB3[1], cK1[1], 0.5), lerp(cB3[2], cK1[2], 0.5)];
          for (const pt of [cB3, cMid, cK1, cK2, cK3]) {
            hBlock += countBlocked(pt[0], pt[1], pt[2], hlx, hlz);
            bBlock += countBlocked(pt[0], pt[1], pt[2], bfx, bfz);
          }

          const lk1 = computeLook(cK1, -0.01, 0.36, fovMain);
          const lk2 = computeLook(cK2, -0.02, 0.40, fovMain);

          const h1F = this.projectCamPoint(cK1, lk1, fovMain, hlx, 0.0, hlz);
          const h1H = this.projectCamPoint(cK1, lk1, fovMain, hlx, 1.82, hlz);
          const b1F = this.projectCamPoint(cK1, lk1, fovMain, bfx, 0.0, bfz);
          const b1H = this.projectCamPoint(cK1, lk1, fovMain, bfx, 2.18, bfz);
          const h2H = this.projectCamPoint(cK2, lk2, fovMain, hlx, 1.82, hlz);
          const b2H = this.projectCamPoint(cK2, lk2, fovMain, bfx, 2.18, bfz);
          if (h1F.depth < 3.0 || b1F.depth < 3.0) continue;
          if (Math.abs(h1H.ndcX) > 0.80 || Math.abs(b1H.ndcX) > 0.80 || h1H.ndcY > 0.78 || b1H.ndcY > 0.78) continue;
          if (Math.abs(h2H.ndcX) > 0.80 || Math.abs(b2H.ndcX) > 0.80 || h2H.ndcY > 0.78 || b2H.ndcY > 0.78) continue;

          // 校验下方燃烧破庙四处火区在 k1 (rise=22m, ~7.1s) 与 k2 (rise=46m, ~7.65s) 既在左下画框内又不被院子主石台挡住！
          const firePts1: ReadonlyArray<readonly [number, number, number]> = [
            [s * 14.5, -22.0, -5.0],
            [s * 12.0, -22.0, -10.5],
            [s * 6.0,  -22.0, -14.2],
            [0.0,      -22.0, -14.5],
          ];
          const firePts2: ReadonlyArray<readonly [number, number, number]> = [
            [s * 14.5, -46.0, -5.0],
            [s * 12.0, -46.0, -10.5],
            [s * 6.0,  -46.0, -14.2],
            [0.0,      -46.0, -14.5],
          ];
          let visFire1 = 0;
          for (const [fx, fy, fz] of firePts1) {
            const p = this.projectCamPoint(cK1, lk1, fovMain, fx, fy, fz);
            if (p.depth > 4.0 && Math.abs(p.ndcX) <= 0.90 && p.ndcY >= -0.92 && p.ndcY <= 0.45 && !deckBlocksSight(cK1, fx, fy, fz)) {
              visFire1++;
            }
          }
          let visFire2 = 0;
          for (const [fx, fy, fz] of firePts2) {
            const p = this.projectCamPoint(cK2, lk2, fovMain, fx, fy, fz);
            if (p.depth > 4.0 && Math.abs(p.ndcX) <= 0.90 && p.ndcY >= -0.92 && p.ndcY <= 0.45 && !deckBlocksSight(cK2, fx, fy, fz)) {
              visFire2++;
            }
          }

          const heroPct = (h1H.ndcY - h1F.ndcY) * 50;
          const bossPct = (b1H.ndcY - b1F.ndcY) * 50;

          const azH = Math.atan2(hlx - cx, hlz - cz);
          const azB = Math.atan2(bfx - cx, bfz - cz);
          const azSep = Math.abs(wrapAngle(azB - azH));

          let score = 0;
          // 严禁汉阙/钟亭/石灯遮挡刘白或石雷（h4/b4 铁律）
          score -= (hBlock * 650 + bBlock * 650);
          // 强烈要求下方燃烧破庙与火海持续清晰可见至 7.75s+（不被台面挡死！）
          score += visFire1 * 80 + visFire2 * 95;
          if (visFire1 < 3) score -= 280;
          if (visFire2 < 3) score -= 340;
          // 在火海清晰缩小 + 双人零遮挡前提下，尽可能把刘白与石雷拉近放大（目标 15–19%）
          if (heroPct < 14.5) score -= (14.5 - heroPct) * 32;
          else if (heroPct <= 19.5) score += 72 + (heroPct - 14.5) * 8.0;
          else score += 112 - (heroPct - 19.5) * 6.0;
          if (bossPct >= 12.0) score += Math.min(36, (bossPct - 12.0) * 4.5);
          if (azSep < 0.14) score -= (0.14 - azSep) * 320;
          else if (azSep <= 0.68) score += 28 - Math.abs(azSep - 0.34) * 24;
          else score -= (azSep - 0.68) * 110;
          score -= Math.abs(cz - 3.6) * 2.5;
          score -= Math.abs(cy - 8.6) * 2.0;

          if (score > bestScore) {
            bestScore = score;
            bestCam = [cx, cy, cz];
          }
        }
      }
    }

    const [bx, by, bz] = bestCam;
    const b3EndBase: [number, number, number] = [lerp(s * 15.8, bx, 0.74), Math.max(5.4, by - 2.0), lerp(11.2, bz + 1.4, 0.74)];
    const k1Base: [number, number, number] = [bx, by - 0.15, bz + 0.35];
    const k2Base: [number, number, number] = [bx + s * 0.85, by + 1.65, bz - 0.35];
    const k3Base: [number, number, number] = [bx - s * 2.4, by + 3.2, bz + 3.0];

    return {
      b3EndBase,
      b3EndLook: computeLook(b3EndBase, 0.03, 0.24, 52),
      k1Base,
      k1Look: computeLook(k1Base, -0.01, 0.36, fovMain),
      k2Base,
      k2Look: computeLook(k2Base, -0.02, 0.40, fovMain),
      k3Base,
      k3Look: computeLook(k3Base, 0.02, 0.22, 48),
    };
  }

  private buildCineKnots(): CineShotKnot[] {
    const s = this.shiftSide;
    const gCamY = (tk: number) => -evalAltarRiseDist(tk) + 2.25;
    const gLookY = (tk: number, h: number) => -evalAltarRiseDist(tk) + h;
    const hlx = this.heroLandPos.x;
    const hlz = this.heroLandPos.z;
    const bfx = this.bossFinalPos.x;
    const bfz = this.bossFinalPos.z;
    const b12 = this.solveBeat12Framing(this.heroStartPos.x, this.heroStartPos.z, this.bossStartPos.x, this.bossStartPos.z, s);
    const b4 = this.solveBeat4Overlook(hlx, hlz, bfx, bfz, s);
    return [
      // 0.00s: 从当前一阶段俯视战斗镜头无痕起步（零硬切！）
      {
        t: 0.0,
        base: 'start',
        look: 'start',
        fov: 'start',
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.04, grain: 0.04, vignette: 0.10, letterbox: 0.02 },
      },
      // ① 雷劈殿 (0.0 – 2.2s): 拉近压低动态求解的近中景机位，看清刘白与石雷的反应（>=10%），同时整座大殿劈裂完整入画！
      {
        t: 0.50,
        base: b12.b1aBase,
        look: b12.b1aLook,
        fov: b12.b1aFov,
        lens: { aperture: 0, halation: 0.20, anamorphic: 0.07, grain: 0.05, vignette: 0.12, letterbox: 0.06 },
      },
      {
        t: T_BEAT1_END,
        base: b12.b1bBase,
        look: b12.b1bLook,
        fov: b12.b1bFov,
        lens: { aperture: 0, halation: 0.18, anamorphic: 0.06, grain: 0.05, vignette: 0.12, letterbox: 0.06 },
      },
      // ② 地裂 (2.2 – 4.2s): 紧跟刘白与石雷的近中景缓推，清晰拍到两人踉跄奔跑、地裂跑圈与回廊碎块塌落，再平滑沉降至院外废墟地面！
      {
        t: 3.05,
        base: b12.b2Base,
        look: b12.b2Look,
        fov: b12.b2Fov,
        lens: { aperture: 0, halation: 0.16, anamorphic: 0.06, grain: 0.05, vignette: 0.11, letterbox: 0.06 },
      },
      {
        t: 3.55,
        base: [s * 12.8, 5.2, 14.6],
        look: [s * 8.2, 1.65, 2.6],
        fov: 52,
        lens: { aperture: 0, halation: 0.15, anamorphic: 0.05, grain: 0.05, vignette: 0.10, letterbox: 0.06 },
      },
      {
        t: 3.92,
        base: [s * 13.9, 3.0, 12.8],
        look: [s * 9.2, 1.90, 3.2],
        fov: 53,
        lens: { aperture: 0, halation: 0.145, anamorphic: 0.05, grain: 0.05, vignette: 0.09, letterbox: 0.055 },
      },
      // ③ 顶起 (4.2 – 6.6s): 方案 A 地面低机位仰拍——清楚拍出两块原本嵌在台面外沿的大石板真实裂离下坠、露出台沿缺口，
      // 刘白顺势两连蹬跃回主台面，随后顺岩柱爬升衔接第④段院外高侧俯长焦机位！
      {
        t: T_BEAT2_END,
        base: [s * 15.6, gCamY(T_BEAT2_END) + 0.55, 11.4],
        look: [s * 10.2, gLookY(T_BEAT2_END, 1.65), 3.3],
        fov: 53,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 4.66,
        base: [s * 15.6, gCamY(4.66) + 0.55, 11.4],
        look: [s * 9.8, gLookY(4.66, 2.05), 3.3],
        fov: 53,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 5.12,
        base: [s * 15.6, gCamY(5.12), 11.4],
        look: [s * 8.6, gLookY(5.12, 2.9), 3.1],
        fov: 52,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 5.56,
        base: [s * 15.8, Math.max(-0.45, gCamY(5.56) + 0.9), 11.6],
        look: [lerp(s * 7.6, bfx, 0.26), 0.15, lerp(2.9, bfz, 0.24)],
        fov: 51,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 6.04,
        base: [s * 16.4, 1.05, 11.6],
        look: [lerp(hlx, bfx, 0.38), -0.65, lerp(hlz, bfz, 0.35)],
        fov: 50,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 6.34,
        base: [lerp(s * 16.4, b4.b3EndBase[0], 0.56), 2.85, lerp(11.4, b4.b3EndBase[2], 0.56)],
        look: [lerp(hlx, bfx, 0.42), -1.55, lerp(hlz, bfz, 0.40)],
        fov: 49,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: T_BEAT3_END,
        base: b4.b3EndBase,
        look: b4.b3EndLook,
        fov: 52,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      // ④ 穿云 (6.6 – 9.0s): 28m+ 院外偏高俯视机位（fov=51° + 严禁汉阙遮挡 h4/b4，双人放大至 ~16–18.5% 且左下燃烧破庙火海持续缩小至 7.75s+！）
      {
        t: 7.05,
        base: b4.k1Base,
        look: b4.k1Look,
        fov: 51,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.04, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 7.65,
        base: b4.k2Base,
        look: b4.k2Look,
        fov: 51,
        lens: { aperture: 0, halation: 0.13, anamorphic: 0.04, grain: 0.04, vignette: 0.07, letterbox: 0.04 },
      },
      {
        t: 8.22,
        base: b4.k3Base,
        look: b4.k3Look,
        fov: 48,
        lens: { aperture: 0, halation: 0.10, anamorphic: 0.03, grain: 0.03, vignette: 0.05, letterbox: 0.03 },
      },
      {
        t: 8.60,
        base: [hlx + s * 4.2, 11.4, hlz + 11.6],
        look: [lerp(hlx, bfx, 0.25), 0.3, lerp(hlz, bfz, 0.25) - 0.8],
        fov: 45,
        lens: { aperture: 0, halation: 0.05, anamorphic: 0.01, grain: 0.02, vignette: 0.03, letterbox: 0.01 },
      },
      {
        t: T2_SHIFT_DUR,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        lens: { aperture: 0, halation: 0, anamorphic: 0, grain: 0, vignette: 0, letterbox: 0 },
      },
    ];
  }

  /** 28k: 转阶段前每帧记录角色真实渲染高度与朝向，防止破盾触发同帧的攻击转身/落地清零导致首帧突变。 */
  recordPreShiftActors() {
    if (this.active || this.shifted) return;
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    if (ha) {
      if (!this.prevPreShiftHeroPos) this.prevPreShiftHeroPos = new THREE.Vector3();
      this.prevPreShiftHeroPos.copy(ha.root.position);
      this.prevPreShiftHeroY = Math.max(0, ha.root.position.y);
      this.prevPreShiftHeroYaw = wrapAngle(ha.root.rotation.y);
    }
    if (ba) {
      this.prevPreShiftBossYaw = wrapAngle(ba.root.rotation.y);
    }
  }

  start(_qteMode: SetpieceQteMode = null, repeat = false) {
    if (this.active || this.shifted) return;
    this.ensureWorldBuilt();
    this.active = true;
    this.shiftT = 0;
    const now0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.shiftWallStartMs = now0;
    this.lastStepWallMs = now0;
    this.shiftWallElapsedSec = 0;
    this.watchdogTriggered = false;
    this.canUserSkip = true;
    this.skipHold = 0;
    this.frozenShiftT = null;
    this.clifftopLockedInShift = false;
    this.lastShotId = 0;
    this.shiftCutTimes = [];
    this.firedStrike1 = false;
    this.firedStrike2 = false;
    this.firedStrike3 = false;
    this.firedCrackSfx = false;
    this.firedLiftoffSfx = false;
    this.firedJumpFlash1 = false;
    this.firedJumpFlash2 = false;
    this.firedJumpFlash3 = false;
    this.firedBeat4Flash1 = false;
    this.firedBeat4Flash2 = false;
    this.firedCloudPunchSfx = false;
    this.craterSprayAcc = 0;
    this.maxStationaryFloatObserved = 0;
    this.maxHeroSeamCmDuringShift = 0;
    this.maxBossSeamCmDuringShift = 0;

    // 28k: 捕获开场瞬间刘白与石雷的真实站位与朝向（零瞬移、零单帧转身！），按真实站位动态规划无障碍跑动与落点
    const hp0 = this.host.heroPos();
    const bp0 = this.host.bossPos();
    const ha0 = this.host.heroActor();
    const ba0 = this.host.bossActor();
    this.heroStartPos.set(hp0.x, 0, hp0.z);
    if (this.prevPreShiftHeroPos) {
      const dx0 = hp0.x - this.prevPreShiftHeroPos.x;
      const dz0 = hp0.z - this.prevPreShiftHeroPos.z;
      const d0 = Math.hypot(dx0, dz0);
      const yaw0 = this.prevPreShiftHeroYaw ?? (ha0 ? wrapAngle(ha0.root.rotation.y) : 0);
      const fwdDot = dx0 * Math.sin(yaw0) + dz0 * Math.cos(yaw0);
      // 若破盾切镜首帧恰好带一帧一阶段受击后退位移，锁定回上一帧位置以杜绝 t=0.02s 单帧倒退！
      if (d0 > 0.008 && fwdDot < -0.005) {
        this.heroStartPos.set(this.prevPreShiftHeroPos.x, 0, this.prevPreShiftHeroPos.z);
      } else if (d0 > 0.14) {
        this.heroStartPos.set(
          this.prevPreShiftHeroPos.x + (dx0 / d0) * 0.12,
          0,
          this.prevPreShiftHeroPos.z + (dz0 / d0) * 0.12,
        );
      }
    }
    const curHeroY = Math.max(0, hp0.y, ha0 ? ha0.root.position.y : 0);
    this.heroStartY = Math.abs(curHeroY - this.prevPreShiftHeroY) > 0.14 ? this.prevPreShiftHeroY : curHeroY;
    if (bp0) {
      this.bossStartPos.set(bp0.x, 0, bp0.z);
    } else {
      this.bossStartPos.set(2.4, 0, -2.5);
    }
    const rawHeroYaw = ha0 ? wrapAngle(ha0.root.rotation.y) : 0;
    this.heroStartYaw = this.prevPreShiftHeroYaw !== null && Math.abs(wrapAngle(rawHeroYaw - this.prevPreShiftHeroYaw)) > 0.18
      ? approachAngle(this.prevPreShiftHeroYaw, rawHeroYaw, 0.12)
      : rawHeroYaw;
    const rawBossYaw = ba0 ? wrapAngle(ba0.root.rotation.y) : Math.PI;
    this.bossStartYaw = this.prevPreShiftBossYaw !== null && Math.abs(wrapAngle(rawBossYaw - this.prevPreShiftBossYaw)) > 0.18
      ? approachAngle(this.prevPreShiftBossYaw, rawBossYaw, 0.12)
      : rawBossYaw;
    this.heroCurYaw = this.heroStartYaw;
    this.bossCurYaw = this.bossStartYaw;

    this.shiftSide = this.heroStartPos.x > 0.25 ? 1 : -1;
    const s = this.shiftSide;
    // 28m+ 方案 A：刘白跑向即将从台沿裂离的第一块外沿石板正中（x = s*11.55, z = 2.95），脚下真实裂开后再两连蹬回永久主台面！
    this.heroRimPos.set(s * 11.55, 0, 2.95);

    // 计算安全的第③段落地点（严格落在缺口 |x|=7.5 以内的永久主台面，直接作为二阶段站位，第④段零额外平移！）
    const staticObs = getCourtyardNavObstacles();
    const [hlx, hlz] = pushOutOfObstacles(s * 6.0, 2.6, staticObs, 0.35);
    this.heroLandPos.set(hlx, 0, hlz);

    // 28l: 石雷若已在第③/④段双机位无遮挡对峙区且距刘白落点 >= 4.5m，则全程原地不动；否则在 Beat ② 实步走入近崖对峙位（避免藏在钟亭/北端深处被崖沿或汉阙挡住！）
    const bossSafeAlready =
      Math.abs(this.bossStartPos.x) <= 5.6 &&
      this.bossStartPos.z >= -3.8 &&
      this.bossStartPos.z <= 2.4 &&
      Math.hypot(this.bossStartPos.x - hlx, this.bossStartPos.z - hlz) >= 4.5 &&
      staticObs.every(o => Math.hypot(this.bossStartPos.x - o.x, this.bossStartPos.z - o.z) >= o.r + 0.35);
    if (bossSafeAlready) {
      this.bossFinalPos.copy(this.bossStartPos);
      this.bossWalkPath = { pts: [{ x: this.bossStartPos.x, z: this.bossStartPos.z, s: 0 }], totalLen: 0 };
      this.bossWalkStartT = 2.4;
      this.bossWalkEndT = 2.4;
    } else {
      // 选离当前石雷较近、避开钟亭/汉阙/石灯且位于近南崖开阔区、距刘白落点 >= 5.2m 的对峙站位
      const bossGoalRawX = Math.max(-3.6, Math.min(3.6, this.bossStartPos.x * 0.35 - s * 1.1));
      const bossGoalRawZ = Math.max(-3.4, Math.min(2.0, this.bossStartPos.z * 0.35 + 0.3));
      const bossObs = [...staticObs, { x: hlx, z: hlz, r: 5.0 }];
      const [bfx, bfz] = pushOutOfObstacles(bossGoalRawX, bossGoalRawZ, bossObs, 0.38);
      this.bossFinalPos.set(bfx, 0, bfz);
      this.bossWalkPath = planShiftPath(this.bossStartPos.x, this.bossStartPos.z, bfx, bfz, staticObs);
      // 合理化：石雷在第①段大殿倒塌时即阔步压入中场，确保第②段 3 道追身雷开始前已稳立挥戟（绝不边慢跑边吐雷！）
      this.bossWalkStartT = this.bossWalkPath.totalLen > 7.5 ? 0.72 : 0.90;
      const walkDur = Math.max(0.75, Math.min(1.92, this.bossWalkPath.totalLen / 5.2));
      this.bossWalkEndT = this.bossWalkStartT + walkDur;
    }

    // 方案 1 合理化：规划「先切向院中开阔地 → 遭第 2 雷内侧封路被迫外折 → 绕汉阙南侧 → 遭第 3 雷炸缝逼上外沿块」的真因果折线（全距离 >= 5m 均生效！）
    const heroNavObs = [...staticObs, { x: this.bossFinalPos.x, z: this.bossFinalPos.z, r: 1.35 }];
    const directDist = Math.hypot(this.heroRimPos.x - this.heroStartPos.x, this.heroRimPos.z - this.heroStartPos.z);
    if (directDist >= 5.0) {
      const dxR = (this.heroRimPos.x - this.heroStartPos.x) / directDist;
      const dzR = (this.heroRimPos.z - this.heroStartPos.z) / directDist;
      const baseMidX = lerp(this.heroStartPos.x, this.heroRimPos.x, 0.44);
      const baseMidZ = lerp(this.heroStartPos.z, this.heroRimPos.z, 0.44);
      // 垂直于连线、朝院子中腹 (0, -1.0) 内切——先试图留在安全主院，绝不一开始就傻跑向崩塌边缘，也不钻到西南/东南石灯后面！
      let px = -dzR;
      let pz = dxR;
      if (px * (0 - baseMidX) + pz * (-1.0 - baseMidZ) < 0) {
        px = -px;
        pz = -pz;
      }
      const latAmp = directDist > 17.5 ? 1.45 : directDist > 13.5 ? 2.05 : 1.80;
      const [evMidX, evMidZ] = pushOutOfObstacles(
        Math.max(-9.6, Math.min(9.6, baseMidX + px * latAmp)),
        Math.max(-9.2, Math.min(2.4, baseMidZ + pz * latAmp)),
        heroNavObs,
        0.52,
      );
      const segA = planShiftPath(this.heroStartPos.x, this.heroStartPos.z, evMidX, evMidZ, heroNavObs);
      if (directDist <= 17.5) {
        // 经汉阙南侧开阔石板拐向外沿块，既保证第 2 雷内侧封路后有大幅向外折返，又绝不钻到汉阙背面被镜头遮挡！
        const [gateX, gateZ] = pushOutOfObstacles(s * 8.6, 3.55, heroNavObs, 0.35);
        const segB = planShiftPath(evMidX, evMidZ, gateX, gateZ, heroNavObs);
        const segC = planShiftPath(gateX, gateZ, this.heroRimPos.x, this.heroRimPos.z, heroNavObs);
        const combinedPts = [...segA.pts];
        for (let i = 1; i < segB.pts.length; i++) {
          combinedPts.push({ x: segB.pts[i].x, z: segB.pts[i].z, s: segA.totalLen + segB.pts[i].s });
        }
        const abLen = segA.totalLen + segB.totalLen;
        for (let i = 1; i < segC.pts.length; i++) {
          combinedPts.push({ x: segC.pts[i].x, z: segC.pts[i].z, s: abLen + segC.pts[i].s });
        }
        this.heroRunPath = { pts: combinedPts, totalLen: abLen + segC.totalLen };
      } else {
        const segB = planShiftPath(evMidX, evMidZ, this.heroRimPos.x, this.heroRimPos.z, heroNavObs);
        const combinedPts = [...segA.pts];
        for (let i = 1; i < segB.pts.length; i++) {
          combinedPts.push({ x: segB.pts[i].x, z: segB.pts[i].z, s: segA.totalLen + segB.pts[i].s });
        }
        this.heroRunPath = { pts: combinedPts, totalLen: segA.totalLen + segB.totalLen };
      }
    } else {
      this.heroRunPath = planShiftPath(
        this.heroStartPos.x,
        this.heroStartPos.z,
        this.heroRimPos.x,
        this.heroRimPos.z,
        heroNavObs,
      );
    }
    this.heroRunEndT = 3.86;
    const idealRunDur = Math.max(1.20, Math.min(2.14, this.heroRunPath.totalLen / 6.3));
    this.heroRunStartT = this.heroRunPath.totalLen > 0.35 ? Math.max(1.72, this.heroRunEndT - idealRunDur) : this.heroRunEndT;

    // 方案 1 合理化：3 道追身落雷严格落于第②段（>=2.26s，零叠第①段劈殿雷），且硬性约束每道雷必落在刘白「身后/内侧 >=1.55m」，绝不劈在正前方让主角穿雷！
    const b1T = this.heroRunPath.totalLen > 1.8 ? Math.max(2.26, this.heroRunStartT + 0.28) : 2.48;
    const b3T = 3.52;
    const b2T = lerp(b1T, b3T, 0.48);

    const sampleHeroRunAt = (ts: number) => {
      if (this.heroRunPath.totalLen <= 0.35 || ts <= this.heroRunStartT) {
        const sp0 = sampleShiftPath(this.heroRunPath, 0);
        return { x: this.heroStartPos.x, z: this.heroStartPos.z, tx: sp0.tx, tz: sp0.tz };
      }
      const r = evalTrapezoidRun(Math.min(ts, this.heroRunEndT), this.heroRunStartT, this.heroRunEndT, this.heroRunPath.totalLen, 0.11, 0.11);
      return sampleShiftPath(this.heroRunPath, r.dist);
    };

    const placeTrailingInboardBolt = (
      tStrike: number,
      trailDist: number,
      inboardDist: number,
      anchorToStartIfClose: boolean,
    ): [number, number] => {
      const atStrike = sampleHeroRunAt(tStrike);
      const fromCenter = anchorToStartIfClose && (tStrike - this.heroRunStartT <= 0.34);
      const basePt = fromCenter
        ? { x: this.heroStartPos.x, z: this.heroStartPos.z, tx: atStrike.tx, tz: atStrike.tz }
        : sampleHeroRunAt(Math.max(this.heroRunStartT, tStrike - 0.24));
      // 垂直于奔跑方向、指向石雷/院子内侧的封路法向
      let inX = this.bossFinalPos.x - basePt.x;
      let inZ = this.bossFinalPos.z - basePt.z;
      const dotF = inX * basePt.tx + inZ * basePt.tz;
      inX -= dotF * basePt.tx;
      inZ -= dotF * basePt.tz;
      const inLen = Math.hypot(inX, inZ);
      if (inLen > 1e-4) {
        inX /= inLen;
        inZ /= inLen;
      } else {
        inX = -s;
        inZ = 0;
      }
      let bx = fromCenter ? basePt.x : basePt.x - basePt.tx * trailDist + inX * inboardDist;
      let bz = fromCenter ? basePt.z : basePt.z - basePt.tz * trailDist + inZ * inboardDist;
      [bx, bz] = pushOutOfObstacles(bx, bz, staticObs, 0.20);
      // 绝对因果约束：落点不得跑在刘白前向，且命中瞬间与刘白间距 >= 1.55m（宁追身逼退，绝不迎头撞雷！）
      const relX = bx - atStrike.x;
      const relZ = bz - atStrike.z;
      const fwdDot = relX * atStrike.tx + relZ * atStrike.tz;
      const distNow = Math.hypot(relX, relZ);
      if (fwdDot > 0.15 || distNow < 1.55) {
        const fbX = atStrike.x - atStrike.tx * 1.48 + inX * Math.max(0.85, inboardDist);
        const fbZ = atStrike.z - atStrike.tz * 1.48 + inZ * Math.max(0.85, inboardDist);
        [bx, bz] = pushOutOfObstacles(fbX, fbZ, staticObs, 0.20);
      }
      return [bx, bz];
    };

    const [b1X, b1Z] = this.heroRunPath.totalLen > 1.8
      ? placeTrailingInboardBolt(b1T, 0.25, 0.45, true)
      : [this.heroRimPos.x - s * 2.4, this.heroRimPos.z - 0.8];
    const [b2X, b2Z] = this.heroRunPath.totalLen > 1.8
      ? placeTrailingInboardBolt(b2T, 0.35, 0.85, false)
      : [lerp(b1X, s * 8.4, 0.50), lerp(b1Z, 3.25, 0.50)];
    const [b3X, b3Z] = this.heroRunPath.totalLen > 1.8
      ? placeTrailingInboardBolt(b3T, 0.45, 0.78, false)
      : [s * 8.4, 3.25];

    this.herdBolts = [
      { x: b1X, z: b1Z, t: b1T, seed: 28211, fired: false, preFxFired: false },
      { x: b2X, z: b2Z, t: b2T, seed: 28247, fired: false, preFxFired: false },
      { x: b3X, z: b3Z, t: b3T, seed: 28283, fired: false, preFxFired: false },
    ];
    if (this.heroRunPath.totalLen >= 4.5 && b2T - 0.10 > this.heroRunStartT + 0.22) {
      this.evadeDive1StartT = b2T - 0.10;
      this.evadeDive1EndT = Math.min(3.34, b2T + 0.26);
    } else {
      this.evadeDive1StartT = 99;
      this.evadeDive1EndT = 99;
    }
    if (this.heroRunPath.totalLen >= 2.2) {
      this.evadeDive2StartT = 3.46;
      this.evadeDive2EndT = this.heroRunEndT;
    } else {
      this.evadeDive2StartT = 99;
      this.evadeDive2EndT = 99;
    }
    this.evadeLaunchDustDone = false;
    this.evadeLandDustDone = false;
    this.rimBrakeDustDone = false;

    this.lastHeroPos.set(this.heroStartPos.x, this.heroStartY, this.heroStartPos.z);
    this.lastBossPos.copy(this.bossStartPos);
    this.heroLandDustDone = false;

    for (const sc of this.fractureSlabs) {
      sc.crackBurstDone = false;
      sc.kickBurstDone = false;
      sc.lastAttached = true;
      sc.mesh.visible = false;
      sc.lastY = 0;
      sc.lastVy = 0;
    }
    for (const gd of this.gravityDebris) {
      gd.mesh.visible = false;
      gd.groundHitDone = false;
      gd.lastVy = 0;
    }
    // 28i: 零硬切起步，不触发 pendingCameraCut！
    this.pendingCameraCut = false;
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.heroFootLock.reset();
    this.bossFootLock.reset();
    if (ha0) {
      ha0.body.scale.set(1, 1, 1);
      this.resetArmBonePositions(ha0);
      this.heroFootLock.captureFromActor(ha0);
    }
    if (ba0) {
      ba0.body.scale.set(1, 1, 1);
      this.resetArmBonePositions(ba0);
      this.bossFootLock.captureFromActor(ba0);
    }
    this.heroRestSeams = captureRestSeams(ha0);
    this.bossRestSeams = captureRestSeams(ba0);

    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;

    this.host.onShiftStart?.();
    // A repeat still needs the arena, the riders and the safe landing.
    // The owner immediately calls skipShift without booting the camera or its audio.
    if (repeat) return;
    this.host.setHeroInv(14);
    this.host.setHeroScriptPose(() => {});
    this.hideP1TempleExtras(false);
    this.ascentGroup.visible = false;
    if (this.chaseWorld) this.chaseWorld.root.visible = false;

    syncSetpieceAudioEpoch();
    bindSetpieceAudioClock(() => this.shiftT);
    audio.startLoop('rumble', 'ub_sp_rumble_loop_', { gain: 0.22, rate: 0.95, fadeIn: 0.35, followSlow: false });
    audio.startLoop('wind_rise', 'ub_sp_wind_rise_loop_', { gain: 0.14, rate: 1.0, fadeIn: 0.45, followSlow: false });

    this.cineShot.start(this.buildCineKnots());
    this.updateVisuals(0, 0.016);
  }

  private resolveBeatIndex(t: number): 1 | 2 | 3 | 4 {
    if (t < T_BEAT1_END) return 1;
    if (t < T_BEAT2_END) return 2;
    if (t < T_BEAT3_END) return 3;
    return 4;
  }

  /** 取得当前起跳侧的两块真实台面可裂碎石（outer = 脚下外沿块，inner = 主台角缺口块）。 */
  private getHeroFractureSlab(id: 'outer' | 'inner'): DeckFractureSlabState {
    const found = this.fractureSlabs.find(sl => sl.side === this.shiftSide && sl.id === id);
    return found ?? this.fractureSlabs[0];
  }

  /** 评估真实台面裂离石块在 t 时刻的位置、旋转与下坠速度。 */
  private evalHeroSlab(id: 'outer' | 'inner', t: number) {
    return evalDeckFractureSlab(this.getHeroFractureSlab(id), this.shiftSide, t);
  }

  /** 28c: 将同一块破庙庭院石台（带崩裂岩边与下方粗岩柱）摆在 y=0 处并隐藏外围原地表，零换景无缝衔接！ */
  private showElevatedCourtyardPlatform() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.zone4CliffAltar.rotation.z = 0;
    cw.zone4CliffAltar.visible = true;
    cw.zone4CloudPeaks.visible = false;
    cw.sweepingBeam.visible = false;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
  }

  /** 28m+ 方案 A: 步进 4 块真实从台面裂离的大石板与岩柱剥落土石（裂离前严丝合缝贴合台面，裂离后严格重力下坠，0 凭空刷台、0 悬空静止！）。 */
  private stepGravityChunks(t: number, allowFx: boolean, riseDist: number) {
    let stationaryCount = 0;
    const groundY = -riseDist;
    const pitCutY = Math.min(-44.0, groundY - 4.0);
    for (const sc of this.fractureSlabs) {
      const st = evalDeckFractureSlab(sc, this.shiftSide, t);
      const vis = st.visible && st.y > groundY - 3.6;
      sc.mesh.visible = vis;
      sc.lastAttached = st.attached;
      sc.lastY = st.y;
      sc.lastVy = st.vy;
      if (vis) {
        sc.mesh.position.set(st.x, st.y, st.z);
        sc.mesh.rotation.set(st.rx, st.ry, st.rz);
        if (!st.attached && Math.abs(st.vy) < 0.5) stationaryCount++;
      }
      if (allowFx && !sc.crackBurstDone && t >= st.crackT) {
        sc.crackBurstDone = true;
        // 裂口瞬间爆出断砖与扬尘，标明该块真的从台面裂开
        const seamX = sc.side * (sc.id === 'outer' ? 10.5 : 7.5);
        const seamZ = sc.id === 'outer' ? 2.4 : 3.2;
        fxChips(V3(seamX, 0.08, seamZ), [HC.slab, HC.stoneD, 0x765a3f, 0x4c3a2b], 10, { speed: 3.8, up: 3.2, size: 0.11 });
        fxSmoke(V3(seamX, 0.12, seamZ), 0x6f685e, 5, { r: 1.0, spd: 1.6, up: 1.2, s: 0.52, life: 0.68 });
      }
      if (allowFx && !sc.kickBurstDone && t >= st.kickT) {
        sc.kickBurstDone = true;
        fxChips(V3(st.x, st.y + 0.15, st.z), [HC.slab, HC.stoneD, HC.earthD], 9, { speed: 4.2, up: 1.4, size: 0.11 });
        fxSmoke(V3(st.x, st.y + 0.1, st.z), 0x6f685e, 4, { r: 0.8, spd: 1.5, up: 0.4, s: 0.42, life: 0.55 });
      }
    }
    for (const gd of this.gravityDebris) {
      if (t < gd.releaseT) {
        gd.mesh.visible = false;
        gd.lastVy = 0;
        continue;
      }
      const age = t - gd.releaseT;
      const y = gd.y0 + gd.vy0 * age - 0.5 * gd.g * age * age;
      const vy = gd.vy0 - gd.g * age;
      gd.lastY = y;
      gd.lastVy = vy;
      const wx = gd.x0 + gd.vx * age;
      const wz = gd.z0 + gd.vz * age;
      if (allowFx && !gd.groundHitDone && y <= groundY + 0.2 && t < T_BEAT3_END + 0.4) {
        gd.groundHitDone = true;
        fxChips(V3(wx, groundY + 0.25, wz), [0x4c3a2b, 0x3b2d21, HC.slab, HC.stoneD], 4, { speed: 3.6, up: 2.8, size: 0.10 });
        fxSmoke(V3(wx, groundY + 0.30, wz), 0x5c5042, 2, { r: 0.65, spd: 1.3, up: 1.1, s: 0.48, life: 0.62 });
      }
      if (y <= pitCutY || y <= groundY - 3.6) {
        gd.mesh.visible = false;
        continue;
      }
      gd.mesh.visible = true;
      gd.mesh.position.set(wx, y, wz);
      gd.mesh.rotation.set(
        gd.rot0[0] + gd.rotVel[0] * age,
        gd.rot0[1] + gd.rotVel[1] * age,
        gd.rot0[2] + gd.rotVel[2] * age,
      );
      if (Math.abs(vy) < 0.5) stationaryCount++;
    }
    if (stationaryCount > this.maxStationaryFloatObserved) {
      this.maxStationaryFloatObserved = stationaryCount;
    }
  }

  /** 28j: 全程连续的天色、雾、云与调色函数（从一阶段暗夜暴雨无缝衔接至二阶段冷灰暴雨天，相邻帧亮度差 ≤ 8 且色相平滑渐变）。 */
  private evalShiftAtmos(t: number, riseDist: number, beat1FlashAmp: number) {
    // 1) 光照/雾氛围：从一阶段 66% 锁血已压暗的 omen (stormDarkMood) 平滑过渡到 p2 (phase2CoolMood)！
    let moodBlendK: number;
    if (t < 0.45) {
      moodBlendK = lerp(0.18, 0.48, smooth(t / 0.45));
    } else if (t < T_BEAT2_END) {
      moodBlendK = lerp(0.48, 0.72, smooth((t - 0.45) / (T_BEAT2_END - 0.45)));
    } else if (t < T_BEAT3_END) {
      moodBlendK = lerp(0.72, 0.94, smooth((t - T_BEAT2_END) / (T_BEAT3_END - T_BEAT2_END)));
    } else {
      moodBlendK = lerp(0.94, 1.0, smooth((t - T_BEAT3_END) / (T_CLIFF_ARRIVE - T_BEAT3_END)));
    }
    // 穿云阶段极柔和的雾浓微增（bell curve，峰值 +0.0024，绝不整屏变白）
    const cloudPassU = clamp01((t - 7.35) / (8.45 - 7.35));
    const fogDensityBoost = Math.pow(Math.sin(cloudPassU * Math.PI), 1.4) * 0.0024;

    // 2) 天空色温 skyMood 与火光 fireGlow 连续随高度/时间渐变：第③段保持地面火光映红暗天缓慢变冷，第④段随穿云变二阶段冷灰暴雨天
    let skyMood: number;
    let fireGlow: number;
    if (t < T_BEAT2_END) {
      const u12 = clamp01(t / T_BEAT2_END);
      skyMood = lerp(0.06, 0.16, u12);
      fireGlow = lerp(0.52, 0.62, u12);
    } else if (t < T_BEAT3_END) {
      const u3 = smooth((t - T_BEAT2_END) / (T_BEAT3_END - T_BEAT2_END));
      skyMood = lerp(0.16, 0.64, u3);
      fireGlow = lerp(0.62, 0.44, u3);
    } else {
      const u4 = smooth((t - T_BEAT3_END) / (T_CLIFF_ARRIVE - T_BEAT3_END));
      skyMood = lerp(0.64, 1.85, u4);
      fireGlow = lerp(0.44, 0.0, u4);
    }

    // 3) 云层高度 cloudY：第①–③段云底始终悬在上升院子上方，随院子抬升慢慢压近；第④段从上方压过镜头落到下方变成二阶段云海！
    let cloudY: number;
    if (t < T_BEAT2_END) {
      cloudY = lerp(26.5, 25.0, clamp01(t / T_BEAT2_END));
    } else if (t < T_BEAT3_END) {
      // 随院子抬升 0.35..10.2m，高空云底相对院子自然下压 24.7m -> 15.8m（绝不横在画面中间！）
      cloudY = 25.0 - riseDist * 0.90;
    } else {
      const u4 = smooth((t - T_BEAT3_END) / (T_CLIFF_ARRIVE - T_BEAT3_END));
      cloudY = lerp(15.82, -6.2, u4);
    }

    // 4) 28l: 穿云强度 punchAmt：第①–③段严格 0；第④段 6.85..8.52s 平滑钟形起落（峰值 0.72，让真实体积云从镜头与地面之间清晰横扫擦过并在脚下合上，零雾片！）
    let punchAmt = 0;
    if (t >= 6.85 && t < T_CLIFF_ARRIVE) {
      const pu = clamp01((t - 6.85) / (T_CLIFF_ARRIVE - 6.85));
      punchAmt = 0.72 * Math.pow(Math.sin(pu * Math.PI), 1.10);
    }
    const breakout = t < 7.82 ? 0 : smooth((t - 7.82) / (T_CLIFF_ARRIVE - 7.82));
    const rushAmt = t < 6.60 ? 0 : t < 7.95 ? lerp(0.14, 0.76, smooth((t - 6.60) / 1.35)) : lerp(0.76, 0.0, smooth((t - 7.95) / (T_CLIFF_ARRIVE - 7.95)));

    // 5) 云层 mode 平滑过渡（8.18s 切到 p2 云海在脚下合拢，确保第④段前 1.58s 下方燃烧破庙与火海完整缩小可见且随后云海合在脚下！）
    const cloudMode: 'p1' | 'p2' = t < 8.18 ? 'p1' : 'p2';
    let cloudOpacity: number;
    if (t < T_BEAT3_END) {
      cloudOpacity = lerp(0.42, 0.60, clamp01(t / T_BEAT3_END));
    } else if (t < 8.15) {
      cloudOpacity = lerp(0.60, 0.88, smooth((t - T_BEAT3_END) / (8.15 - T_BEAT3_END)));
    } else {
      cloudOpacity = lerp(0.88, 1.0, smooth((t - 8.15) / (T_CLIFF_ARRIVE - 8.15)));
    }

    // 6) 画面调色连续曲线：平缓补偿 Beat ③ 仰拍暗度，在 Beat ④ 俯视明亮火谷前自然回落，确保全程非雷闪相邻帧 |ΔLuma| ≤ 7！
    const baseSat = this.savedGrade?.sat ?? 1.0;
    const baseExp = this.savedGrade?.exposure ?? 1.0;
    const baseVig = this.savedGrade?.vig ?? 0.0;
    const stormEnv = smooth(t / 0.8) * (1.0 - smooth((t - 7.65) / (T_CLIFF_ARRIVE - 7.65)));
    const b3Lift = smooth((t - 3.35) / 0.90) * (1.0 - smooth((t - 6.35) / 0.85));
    const b4Dip  = Math.pow(Math.sin(clamp01((t - 6.92) / 0.64) * Math.PI), 1.3);
    const b4CloudBellyLift = Math.pow(Math.sin(clamp01((t - 7.50) / 0.56) * Math.PI), 1.4);
    const gradeSat = lerp(baseSat, Math.min(baseSat, 0.76), stormEnv) - 0.14 * beat1FlashAmp;
    const gradeExposure = baseExp + 0.02 * stormEnv + 0.34 * b3Lift - 0.14 * b4Dip + 0.10 * b4CloudBellyLift + 0.44 * beat1FlashAmp;
    const gradeVig = lerp(baseVig, Math.max(baseVig, 0.10), stormEnv);

    // 7) 石灯、岩柱底部火光反照、地面隐藏时机连续过渡（保持地面残庙与火海至少可见至 8.36s -> 第④段地面可见 ≥ 1.70s）
    const lanternIntensity = t < 7.60
      ? lerp(0.84, 0.76, clamp01(t / 7.60))
      : lerp(0.76, 1.0, smooth((t - 7.60) / (T_CLIFF_ARRIVE - 7.60)));
    const hideGround = t >= 8.36;
    const fireUpAmp = t < T_LIFTOFF
      ? 0
      : t < 7.85
        ? smooth((t - T_LIFTOFF) / 0.55)
        : 1.0 - smooth((t - 7.85) / (8.34 - 7.85));
    const duskRim = 0.06 * breakout;
    const stormRim = (0.18 + 0.28 * beat1FlashAmp) * (1.0 - breakout);

    return {
      moodKeyA: 'omen' as const,
      moodKeyB: 'p2' as const,
      moodBlendK,
      fogDensityBoost,
      skyMood,
      fireGlow,
      cloudY,
      punchAmt,
      breakout,
      rushAmt,
      cloudMode,
      cloudOpacity,
      cloudPassT: cloudPassU,
      gradeSat,
      gradeExposure,
      gradeVig,
      lanternIntensity,
      fireUpAmp,
      hideGround,
      duskRim,
      stormRim,
    };
  }

  private updateVisuals(t: number, dt: number) {
    // 绝对禁一闪 / 禁黑底白人 / 禁定格
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;

    if (!this.savedGrade) {
      this.savedGrade = { sat: GRADE.sat, exposure: GRADE.exposure, vig: GRADE.vig };
    }

    const s = this.shiftSide;
    const riseDist = evalAltarRiseDist(t);
    let heroPoseKind: 'poise' | 'brace' | 'run' | 'evadeDive' | 'leap' = 'poise';
    let heroPoseU = 0;
    let heroAirborne = false;
    let heroRunSpeed = 0;
    let heroRunFwdX = 0;
    let heroRunFwdZ = 1;
    let heroHipDrop = 0.09;
    let heroSwayPitch = 0;
    let heroSwayRoll = 0;
    let heroTargetYaw = this.heroCurYaw;
    let heroMaxTurnRate = 4.2;

    let bossPoseKind: 'summon' | 'stagger' | 'herdCast' | 'walk' = 'summon';
    let bossPoseU = clamp01(t / T2_SHIFT_DUR);
    let bossCastSlash = 0;
    let bossWalkSpeed = 0;
    let bossWalkFwdX = 0;
    let bossWalkFwdZ = 1;
    let bossHipDrop = 0.06;
    let bossSwayRoll = 0;
    let bossTargetYaw = this.bossCurYaw;
    let bossMaxTurnRate = 3.8;

    // 统一计算石雷位置（若在安全区则全程原地不动；否则在第①段大殿倒塌期阔步压入中场，绝不漂移滑步）
    if (this.bossWalkPath.totalLen > 0.35 && t >= this.bossWalkStartT && t <= this.bossWalkEndT) {
      const wr = evalTrapezoidRun(t, this.bossWalkStartT, this.bossWalkEndT, this.bossWalkPath.totalLen, 0.16, 0.16);
      const sp = sampleShiftPath(this.bossWalkPath, wr.dist);
      this.lastBossPos.set(sp.x, 0, sp.z);
      bossWalkSpeed = wr.speed;
      bossWalkFwdX = sp.tx;
      bossWalkFwdZ = sp.tz;
      bossTargetYaw = Math.atan2(sp.tx, sp.tz);
      bossMaxTurnRate = 9.0;
      bossPoseKind = 'walk';
      bossPoseU = wr.u;
    } else if (this.bossWalkPath.totalLen > 0.35 && t > this.bossWalkEndT) {
      this.lastBossPos.copy(this.bossFinalPos);
    } else {
      this.lastBossPos.copy(this.bossStartPos);
    }

    // 统一计算刘白在 0.00..9.00s 的物理位移（原地挡雷 → 实步跑上台沿外块 → 脚下真实裂离下坠 → 两连蹬回主台面 → 落地缓冲对峙）
    const hallYawFrom = (x: number, z: number) => Math.atan2(0 - x, -14.2 - z);
    const runStartSample = sampleShiftPath(this.heroRunPath, 0);
    const runStartYaw = Math.atan2(runStartSample.tx, runStartSample.tz);
    const c1 = this.evalHeroSlab('outer', t);
    const c2 = this.evalHeroSlab('inner', t);
    const c1Kick = this.evalHeroSlab('outer', 4.66);
    const c2Land = this.evalHeroSlab('inner', 5.10);
    const c2Kick = this.evalHeroSlab('inner', 5.52);
    const landX = this.heroLandPos.x;
    const landZ = this.heroLandPos.z;

    let heroEvadeLeanDir = 0;
    if (t < this.heroRunStartT) {
      // 原地稳住身子：起始若浮空则受控平缓落回地面（限速 <= 4.5m/s 保证单帧位移 <= 0.12m、零滑步）
      const fallY = this.heroStartY > 0.01 ? Math.max(0, this.heroStartY - 4.2 * t) : 0;
      this.lastHeroPos.set(this.heroStartPos.x, fallY, this.heroStartPos.z);
      heroAirborne = false;
      const preTurnStart = this.heroRunStartT - 0.30;
      if (this.heroRunPath.totalLen > 0.35 && t >= preTurnStart) {
        heroTargetYaw = runStartYaw;
        heroMaxTurnRate = 7.5;
      } else {
        heroTargetYaw = hallYawFrom(this.heroStartPos.x, this.heroStartPos.z);
        heroMaxTurnRate = 3.8;
      }
      if (t < 0.42) {
        heroPoseKind = 'poise';
        heroPoseU = smooth(t / 0.42) * 0.4;
        heroHipDrop = 0.09;
      } else {
        heroPoseKind = 'brace';
        heroPoseU = clamp01((t - 0.42) / Math.max(0.6, this.heroRunStartT - 0.42));
        const flashS = Math.max(
          Math.exp(-Math.pow((t - 0.56) / 0.22, 2)),
          Math.exp(-Math.pow((t - 1.06) / 0.22, 2)),
          Math.exp(-Math.pow((t - 1.56) / 0.24, 2)),
        );
        // 临起跑前 0.30s 地面电丝初起：刘白瞬间察觉危险、压低重心蓄力蹬地（绝不傻站挨劈！）
        const preDodgeCoil = clamp01((t - (this.heroRunStartT - 0.30)) / 0.28);
        heroHipDrop = 0.14 + 0.07 * flashS + 0.11 * smooth(preDodgeCoil);
        heroSwayPitch = 0.04 * flashS + 0.12 * smooth(preDodgeCoil);
        heroSwayRoll = t >= T_BEAT1_END ? Math.sin(t * 11) * 0.07 : 0;
      }
    } else if (t < this.heroRunEndT) {
      // 方案 1 合理化：爆发撤离第 1 雷 → 第 2 雷内侧封路触发武侠凌空折身跃 → 第 3 雷炸裂角缝逼迫二次急跃落外沿块！
      const run = evalTrapezoidRun(t, this.heroRunStartT, this.heroRunEndT, this.heroRunPath.totalLen, 0.11, 0.11);
      const sp = sampleShiftPath(this.heroRunPath, run.dist);
      const liveFx = this.frozenShiftT == null;
      if (liveFx && !this.evadeLaunchDustDone) {
        this.evadeLaunchDustDone = true;
        fxSmoke(V3(sp.x, 0.14, sp.z), 0x6f685e, 5, { r: 0.55, spd: 2.2, up: 0.7, s: 0.42, life: 0.55 });
        fxChips(V3(sp.x, 0.10, sp.z), [HC.slab, HC.stoneD, 0x9ec8ff], 7, { speed: 3.6, up: 2.0, size: 0.08 });
      }
      const inDive1 = t >= this.evadeDive1StartT && t < this.evadeDive1EndT;
      const inDive2 = t >= this.evadeDive2StartT && t < this.evadeDive2EndT;
      if (liveFx && !this.evadeLandDustDone && t >= this.evadeDive1EndT && this.evadeDive1EndT < 50) {
        this.evadeLandDustDone = true;
        fxSmoke(V3(sp.x, 0.14, sp.z), 0x766c5e, 5, { r: 0.65, spd: 2.4, up: 0.6, s: 0.44, life: 0.58 });
        fxChips(V3(sp.x, 0.12, sp.z), [HC.slab, HC.stoneD, 0xffe49c], 6, { speed: 3.4, up: 1.8, size: 0.08 });
      }
      if (inDive1 || inDive2) {
        const dStart = inDive1 ? this.evadeDive1StartT : this.evadeDive2StartT;
        const dEnd = inDive1 ? this.evadeDive1EndT : this.evadeDive2EndT;
        const du = clamp01((t - dStart) / Math.max(0.15, dEnd - dStart));
        const arcH = inDive1 ? 0.44 : 0.42;
        const arc = 4 * arcH * du * (1 - du);
        this.lastHeroPos.set(sp.x, arc, sp.z);
        heroTargetYaw = Math.atan2(sp.tx, sp.tz);
        heroMaxTurnRate = 11.0;
        heroPoseKind = 'evadeDive';
        heroPoseU = du;
        heroAirborne = true;
        // 按落雷爆心相对身位左右侧计算避浪微倾方向（背离雷心倾肩，左右对称、绝不反向歪倒！）
        const refBolt = this.herdBolts[inDive1 ? 1 : 2];
        if (refBolt) {
          const cross = sp.tx * (refBolt.z - sp.z) - sp.tz * (refBolt.x - sp.x);
          heroEvadeLeanDir = (cross >= 0 ? -1 : 1) * Math.sin(du * Math.PI);
        }
      } else {
        this.lastHeroPos.set(sp.x, 0, sp.z);
        heroRunSpeed = Math.max(run.speed, 4.8);
        heroRunFwdX = sp.tx;
        heroRunFwdZ = sp.tz;
        heroTargetYaw = Math.atan2(sp.tx, sp.tz);
        heroMaxTurnRate = 11.0;
        heroPoseKind = 'run';
        heroPoseU = run.u;
      }
    } else if (t < 4.66) {
      // 3.90..4.66s：落上外沿石板 #1 先深蹲急刹起尘，紧接着 4.28s 脚下石板从台沿真实裂离下沉 72cm，刘白屈膝稳身蓄力对准内角块 #2（x/z 锁定零滑步！）
      const cu = clamp01((t - this.heroRunEndT) / (4.66 - this.heroRunEndT));
      this.lastHeroPos.set(c1.x, c1.y, c1.z);
      if (this.frozenShiftT == null && !this.rimBrakeDustDone) {
        this.rimBrakeDustDone = true;
        fxSmoke(V3(c1.x, c1.y + 0.16, c1.z), 0x766c5e, 6, { r: 0.72, spd: 2.6, up: 0.65, s: 0.46, life: 0.64 });
        fxChips(V3(c1.x, c1.y + 0.12, c1.z), [HC.slab, HC.stoneD, 0x4c3a2b], 8, { speed: 3.8, up: 1.8, size: 0.09 });
      }
      heroTargetYaw = Math.atan2(c2Land.x - c1.x, c2Land.z - c1.z);
      heroMaxTurnRate = 6.8;
      heroPoseKind = 'poise';
      heroPoseU = 0.55 + 0.45 * cu;
      // 3.90..4.12s 扑落急刹深蹲 (0.30m) → 略抬头察觉脚下裂离 → 蓄力蹬跳
      heroHipDrop = cu < 0.28
        ? lerp(0.30, 0.18, smooth(cu / 0.28))
        : lerp(0.18, 0.28, smooth((cu - 0.28) / 0.72));
    } else if (t < 5.10) {
      // 4.66..5.10s：第一跃——踹开下坠中的外沿石板 #1，腾空跃向嵌在主台缺口的内角块 #2！
      const lu = clamp01((t - 4.66) / 0.44);
      const arc = 4 * 1.25 * lu * (1 - lu);
      this.lastHeroPos.set(lerp(c1Kick.x, c2Land.x, lu), lerp(c1Kick.y, c2Land.y, lu) + arc, lerp(c1Kick.z, c2Land.z, lu));
      heroTargetYaw = Math.atan2(c2Land.x - c1Kick.x, c2Land.z - c1Kick.z);
      heroMaxTurnRate = 9.0;
      heroPoseKind = 'leap';
      heroPoseU = lu;
      heroAirborne = true;
    } else if (t < 5.52) {
      // 5.10..5.52s：落脚触发内角块 #2 从缺口真实裂离下坠，屈膝缓冲并蓄力对准永久主台面（x/z 锁定零滑步！）
      const cu = clamp01((t - 5.10) / 0.42);
      this.lastHeroPos.set(c2.x, c2.y, c2.z);
      heroTargetYaw = Math.atan2(landX - c2.x, landZ - c2.z);
      heroMaxTurnRate = 6.8;
      heroPoseKind = 'poise';
      heroPoseU = 0.72;
      heroHipDrop = cu < 0.35 ? lerp(0.08, 0.26, cu / 0.35) : lerp(0.26, 0.24, (cu - 0.35) / 0.65);
    } else if (t < 6.04) {
      // 5.52..6.04s：第二跃——踹开内角块 #2 留下真实缺口，腾空跃回正在上升的永久主台面，脚先着地！
      const lu = clamp01((t - 5.52) / 0.52);
      const arc = 4 * 1.55 * lu * (1 - lu);
      this.lastHeroPos.set(lerp(c2Kick.x, landX, lu), lerp(c2Kick.y, 0.0, lu) + arc, lerp(c2Kick.z, landZ, lu));
      heroTargetYaw = Math.atan2(landX - c2Kick.x, landZ - c2Kick.z);
      heroMaxTurnRate = 9.0;
      heroPoseKind = 'leap';
      heroPoseU = lu;
      heroAirborne = true;
    } else {
      // 6.04..9.00s：落在 heroLandPos 屈膝吸震起尘，随后原地对峙石雷直至无缝进入二阶段（零滑步、零平移！）
      this.lastHeroPos.set(landX, 0, landZ);
      if (!this.heroLandDustDone && this.frozenShiftT == null) {
        this.heroLandDustDone = true;
        fxSmoke(V3(landX, 0.16, landZ), 0x766c5e, 5, { r: 0.65, spd: 1.8, up: 0.5, s: 0.42, life: 0.62 });
        fxChips(V3(landX, 0.12, landZ), [HC.slab, HC.stoneD, 0x4c3a2b], 6, { speed: 3.2, up: 1.5, size: 0.08 });
      }
      const landAge = t - 6.04;
      heroTargetYaw = Math.atan2(this.lastBossPos.x - landX, this.lastBossPos.z - landZ);
      heroMaxTurnRate = 4.5;
      heroPoseKind = 'poise';
      heroPoseU = smooth(landAge / 0.85);
      // 5.92..6.38s 真实深屈膝缓冲，随后回升至待战立姿
      heroHipDrop = landAge < 0.14
        ? lerp(0.10, 0.27, landAge / 0.14)
        : landAge < 0.48
          ? lerp(0.27, 0.10, smooth((landAge - 0.14) / 0.34))
          : 0.10;
    }

    // 方案 1：计算石雷第②段「连环追身落雷」挥戟节拍（蓄雷高举 → 雷落猛劈指向刘白）
    let activeHerdCastU = -1;
    for (const hb of this.herdBolts) {
      const rel = t - hb.t;
      if (rel >= -0.38 && rel <= 0.28) {
        let u = 0;
        if (rel < -0.04) u = lerp(0.0, 0.50, clamp01((rel + 0.38) / 0.34));
        else if (rel < 0.08) u = lerp(0.50, 0.84, clamp01((rel + 0.04) / 0.12));
        else u = lerp(0.84, 1.0, clamp01((rel - 0.08) / 0.20));
        activeHerdCastU = u;
        const slash = rel >= -0.04 && rel <= 0.24 ? Math.sin(clamp01((rel + 0.04) / 0.28) * Math.PI) : 0;
        if (slash > bossCastSlash) bossCastSlash = slash;
      }
    }

    // 石雷朝向与上身动作（非走动时原地稳身/挥戟引追身雷/召雷）
    if (bossPoseKind !== 'walk') {
      const wantWalkPreTurn = this.bossWalkPath.totalLen > 0.35 && t >= this.bossWalkStartT - 0.28 && t < this.bossWalkStartT;
      if (wantWalkPreTurn) {
        const bp0s = sampleShiftPath(this.bossWalkPath, 0);
        bossTargetYaw = Math.atan2(bp0s.tx, bp0s.tz);
        bossMaxTurnRate = 6.0;
      } else {
        bossTargetYaw = Math.atan2(this.lastHeroPos.x - this.lastBossPos.x, this.lastHeroPos.z - this.lastBossPos.z);
        bossMaxTurnRate = activeHerdCastU >= 0 ? 5.2 : 3.2;
      }
      if (activeHerdCastU >= 0) {
        bossPoseKind = 'herdCast';
        bossPoseU = activeHerdCastU;
        bossHipDrop = 0.08 + 0.05 * bossCastSlash;
        bossSwayRoll = 0;
      } else if (t >= T_BEAT1_END && t < 3.45) {
        bossPoseKind = 'stagger';
        bossPoseU = clamp01((t - T_BEAT1_END) / 1.25);
        bossHipDrop = 0.11 + 0.05 * Math.sin(bossPoseU * Math.PI);
        bossSwayRoll = Math.sin(t * 10) * 0.06 * (1 - bossPoseU * 0.5);
      } else {
        bossPoseKind = 'summon';
        bossPoseU = clamp01(t / T_CLIFF_ARRIVE);
        bossHipDrop = 0.05;
        bossSwayRoll = 0;
      }
    }

    const flashPulse = (tStart: number, dur = 0.36) => {
      const dtF = t - tStart;
      if (dtF < 0 || dtF > dur) return 0;
      const p = dtF / dur;
      return p < 0.14 ? (p / 0.14) : Math.pow(1 - (p - 0.14) / 0.86, 1.45);
    };

    const drawRain = (intensity: number, flashAmp: number) => {
      const count = Math.min(this.shiftRainDrops.length, Math.round(this.shiftRainDrops.length * clamp01(intensity)));
      const cp = worldCamera.position;
      for (let i = 0; i < count; i++) {
        const rd = this.shiftRainDrops[i];
        rd.ry -= rd.spd * (0.85 + 0.45 * intensity) * dt;
        rd.rx -= 0.34 * rd.spd * dt;
        if (rd.ry < -10) {
          rd.ry += 22;
          rd.rx = ((rd.rx + 17) % 34 + 34) % 34 - 17;
        }
        const wx = rd.rx + s * 4.0;
        const wy = rd.ry + 3.5;
        const wz = rd.rz + 2.0;
        // 28k: 跳过距镜头过近 (<3.8m) 的雨滴，杜绝单条粗白斜杠划过人物面前
        const dCam2 = (wx - cp.x) * (wx - cp.x) + (wy - cp.y) * (wy - cp.y) + (wz - cp.z) * (wz - cp.z);
        if (dCam2 < 14.5) continue;
        this.shiftRainBatch.pushSeg(
          wx, wy, wz,
          wx - 0.34 * rd.len, wy - rd.len, wz + 0.05 * rd.len,
          rd.w * (1.0 + 0.3 * intensity), rd.w * 0.78, 0xd8e2ee, (0.28 + 0.24 * intensity) + 0.14 * flashAmp,
        );
      }
    };

    // 大殿劈裂进度 (Beat ①: 0.48..2.12s) & 回廊塌落进度 (Beat ②: 2.65..3.78s) & 边界地裂进度 (Beat ②: 2.35..3.80s，与第 3 道落雷同步撕开角缝！)
    const hallCollapseT = clamp01((t - T_HALL_SPLIT) / (2.12 - T_HALL_SPLIT));
    const crackProgress = clamp01((t - 2.35) / (3.80 - 2.35));
    const cloisterCollapseT = clamp01((t - 2.65) / (3.78 - 2.65));

    this.shiftBoltHalo.reset();
    this.shiftBoltCore.reset();
    this.shiftRainBatch.reset();
    this.herdScorchBatch.reset();

    let tipSpark = false;
    // 方案 1 合理化：严格区分「真实电离预兆（高空先导分叉 + 地面静电丝/上行火花 + 石雷戟尖蓄电，绝不提前通地劈下！）」与「主雷瞬爆（粗厉双雷轰炸刘白刚避开的空石板 + 6 股地电 + 32 颗火星石屑 + 焦坑）」
    this.herdBoltLight.intensity = 0;
    if (t < T_BEAT2_END) {
      const liveFx = this.frozenShiftT == null;
      for (let bi = 0; bi < this.herdBolts.length; bi++) {
        const hb = this.herdBolts[bi];
        const rel = t - hb.t;
        const preDur = 0.34;
        if (rel >= -preDur && rel < 0) {
          // 预兆阶段：
          //  1) 高空云底先导雷叉下探（停在 y = 21m -> 12.5m 高空，绝不提前劈到地面，杜绝「人站雷里不动 / 往雷里扑」假象！）
          //  2) 落点石板贴地静电乱窜 + 3 股短上行感应电丝 + 升起电火花（清晰预告「0.3s 后此处落雷！」）
          //  3) 石雷铜头戟尖紧致聚电弧（仅高举峰值 0.20s 出现单股细引雷丝，告别满屏穿线蛛网！）
          const pu = clamp01((rel + preDur) / preDur);
          const preAmp = (0.38 + 0.56 * pu) * (0.76 + 0.24 * Math.sin(t * 95 + bi * 3));
          const leaderTipY = lerp(21.0, 12.5, pu);
          for (const sideOff of [-0.75, 0.70]) {
            const leadSegs = buildJaggedBoltSegs(
              V3(hb.x + sideOff * 1.4, 34.0, hb.z - 1.6),
              V3(hb.x + sideOff * 0.45, leaderTipY, hb.z - 0.4),
              hb.seed + (sideOff > 0 ? 19 : 7),
              2,
            );
            for (const seg of leadSegs) {
              const cw = 0.042 * (seg.tier === 0 ? 1.0 : 0.58) * (0.72 + 0.42 * pu);
              this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 4.2, cw * 3.6, 0x7cb8ff, 0.54 * preAmp);
              this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.80, 0xf2faff, 1.35 * preAmp);
            }
          }
          // 地面 5 股紧凑贴地静电裂丝 + 3 股短上行感应电丝（真实物理上行先导，零 UI 圈！）
          const forkAngs = [0.28, 1.54, 2.76, 4.02, 5.28];
          for (let k = 0; k < 5; k++) {
            const ang = forkAngs[k] + bi * 0.92 + pu * 0.55;
            const r = 0.35 + 0.62 * pu;
            const mx = hb.x + Math.cos(ang + 0.34) * (r * 0.52);
            const mz = hb.z + Math.sin(ang + 0.34) * (r * 0.52);
            const ex = hb.x + Math.cos(ang - 0.16) * r;
            const ez = hb.z + Math.sin(ang - 0.16) * r;
            this.shiftBoltHalo.pushSeg(hb.x, 0.14, hb.z, mx, 0.10, mz, 0.19, 0.14, 0x8cc6ff, 0.56 * preAmp);
            this.shiftBoltCore.pushSeg(hb.x, 0.14, hb.z, mx, 0.10, mz, 0.042, 0.032, 0xffffff, 1.48 * preAmp);
            this.shiftBoltHalo.pushSeg(mx, 0.10, mz, ex, 0.04, ez, 0.14, 0.07, 0x8cc6ff, 0.44 * preAmp);
            this.shiftBoltCore.pushSeg(mx, 0.10, mz, ex, 0.04, ez, 0.032, 0.016, 0xffffff, 1.25 * preAmp);
          }
          for (let uIdx = 0; uIdx < 3; uIdx++) {
            const ua = uIdx * 2.1 + bi * 1.3 + t * 5.0;
            const sr = 0.18 + 0.24 * pu;
            const sx0 = hb.x + Math.cos(ua) * sr;
            const sz0 = hb.z + Math.sin(ua) * sr;
            const sh = 0.42 + 0.72 * pu;
            const sx1 = sx0 + Math.cos(ua + 0.7) * 0.18;
            const sz1 = sz0 + Math.sin(ua + 0.7) * 0.18;
            this.shiftBoltHalo.pushSeg(sx0, 0.05, sz0, sx1, sh, sz1, 0.14, 0.06, 0x9cd0ff, 0.50 * preAmp);
            this.shiftBoltCore.pushSeg(sx0, 0.05, sz0, sx1, sh, sz1, 0.030, 0.014, 0xffffff, 1.35 * preAmp);
          }
          this.herdBoltLight.position.set(hb.x, 0.90, hb.z);
          this.herdBoltLight.intensity = Math.max(this.herdBoltLight.intensity, 2.2 * preAmp);
          if (liveFx && !hb.preFxFired && rel >= -(preDur - 0.04)) {
            hb.preFxFired = true;
            fxChips(V3(hb.x, 0.14, hb.z), [0xffffff, 0x9ed4ff, 0xffe49c], 12, { speed: 3.4, up: 5.6, size: 0.08 });
            tipSpark = true;
          }
        } else if (rel >= 0 && rel <= (bi === 2 ? 0.28 : 0.32)) {
          // 落雷爆裂瞬间：粗厉双束主天雷（主雷 + 0.05s 孪生补雷）+ 6 股 2.3m 狂裂地电 + 局部电光照亮躲雷剪影 + 32 颗飞石火星 + 爆烟！
          const sDur = bi === 2 ? 0.28 : 0.32;
          const sAmp = flashPulse(hb.t, sDur);
          const twinAmp = rel >= 0.05 ? flashPulse(hb.t + 0.05, sDur - 0.05) : 0;
          if (sAmp > 0.06) {
            const camP = worldCamera.position;
            const segs = buildJaggedBoltSegs(V3(hb.x - s * 1.1, 35.0, hb.z - 1.5), V3(hb.x, 0.06, hb.z), hb.seed, 2);
            for (const seg of segs) {
              if (seg.tier > 0) {
                const mx = 0.5 * (seg.ax + seg.bx) - camP.x;
                const my = 0.5 * (seg.ay + seg.by) - camP.y;
                const mz = 0.5 * (seg.az + seg.bz) - camP.z;
                if (mx * mx + my * my + mz * mz < 25.0) continue;
              }
              const tw = seg.tier === 0 ? 1.0 : seg.tier === 1 ? 0.36 : 0.22;
              const cw = 0.165 * tw * (0.72 + 0.36 * sAmp);
              this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 3.8, cw * 3.3, 0x88c0ff, 0.76 * sAmp);
              this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.86, 0xffffff, 2.20 * sAmp);
            }
            if (twinAmp > 0.08) {
              const segs2 = buildJaggedBoltSegs(V3(hb.x + s * 0.85, 34.0, hb.z + 0.65), V3(hb.x + s * 0.14, 0.06, hb.z - 0.10), hb.seed + 53, 0);
              for (const seg of segs2) {
                const cw = 0.095 * twinAmp;
                this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 3.6, cw * 3.2, 0xa8d4ff, 0.68 * twinAmp);
                this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.85, 0xffffff, 1.95 * twinAmp);
              }
            }
            const splashAngs = [0.18, 1.24, 2.32, 3.42, 4.48, 5.56];
            for (let k = 0; k < 6; k++) {
              const ang = splashAngs[k] + bi * 1.05;
              const rad = (k & 1) ? 2.15 : 1.65;
              const mx = hb.x + Math.cos(ang + 0.34) * (rad * 0.50);
              const mz = hb.z + Math.sin(ang + 0.34) * (rad * 0.50);
              const fx1 = hb.x + Math.cos(ang - 0.18) * rad;
              const fz1 = hb.z + Math.sin(ang - 0.18) * rad;
              this.shiftBoltHalo.pushSeg(hb.x, 0.22, hb.z, mx, 0.15, mz, 0.26 * sAmp, 0.18 * sAmp, 0x9ed0ff, 0.72 * sAmp);
              this.shiftBoltCore.pushSeg(hb.x, 0.22, hb.z, mx, 0.15, mz, 0.068 * sAmp, 0.046 * sAmp, 0xffffff, 1.95 * sAmp);
              this.shiftBoltHalo.pushSeg(mx, 0.15, mz, fx1, 0.05, fz1, 0.18 * sAmp, 0.08 * sAmp, 0x9ed0ff, 0.58 * sAmp);
              this.shiftBoltCore.pushSeg(mx, 0.15, mz, fx1, 0.05, fz1, 0.046 * sAmp, 0.020 * sAmp, 0xffffff, 1.62 * sAmp);
            }
            this.herdBoltLight.position.set(hb.x, 1.45, hb.z);
            this.herdBoltLight.intensity = Math.max(this.herdBoltLight.intensity, 4.0 * sAmp);
          }
          if (liveFx && !hb.fired) {
            hb.fired = true;
            fxChips(V3(hb.x, 0.26, hb.z), [0xffffff, 0x9ed4ff, 0xffe49c, HC.slab, HC.char, HC.stoneD], 32, { speed: 8.6, up: 7.4, size: 0.13 });
            fxSmoke(V3(hb.x, 0.30, hb.z), 0x4b4540, 9, { r: 1.15, spd: 3.4, up: 3.2, s: 0.66, life: 0.86 });
            cue('spThunderNear', 0.96, bi);
            cue('boom', 0.82);
            cue('wallSlam', 0.84);
            shake(0.54 * TUNE.shake);
          }
        }
        // 雷击后在石板上留下贴地焦黑炸坑（直到 3.85s 院子离地，静帧也能清晰读出 3 道追身雷轰痕！）
        if (t >= hb.t && t < T_LIFTOFF) {
          this.herdScorchBatch.pushBounds(hb.x - 0.82, 0.006, hb.z - 0.82, hb.x + 0.82, 0.036, hb.z + 0.82, 0x161311, 0x221d19, 0x0c0a09);
          this.herdScorchBatch.pushBounds(hb.x - 1.18, 0.005, hb.z - 0.42, hb.x + 1.18, 0.026, hb.z + 0.42, 0x201b17, 0x2a241f, 0x12100e);
          this.herdScorchBatch.pushBounds(hb.x - 0.42, 0.005, hb.z - 1.18, hb.x + 0.42, 0.026, hb.z + 1.18, 0x201b17, 0x2a241f, 0x12100e);
          this.herdScorchBatch.pushBounds(hb.x - 0.46, 0.012, hb.z - 0.46, hb.x + 0.46, 0.044, hb.z + 0.46, 0x0d0b0a, 0x141110, 0x070605);
        }
      }
    }

    if (t < T_BEAT1_END) {
      // ── ① 雷劈殿 (0.0 – 2.2s)：三道雷劈大殿屋脊（0.48s / 0.98s / 1.48s），雷闪照亮整庙，大殿正中裂开先慢后快往外倒、瓦梁滑落扬尘！ ──
      const f1 = flashPulse(0.48, 0.36);
      const f2 = flashPulse(0.98, 0.36);
      const f3 = flashPulse(1.48, 0.38);
      const flashAmp = Math.max(f1, f2, f3);
      const atmos = this.evalShiftAtmos(t, riseDist, flashAmp);

      // 不再压暗点光也不拉黑暗角：全程连续调色，仅三道雷闪瞬时照亮整座大殿与裂口！
      this.dimCourtyardLightsForShot1(false);
      GRADE.sat = atmos.gradeSat;
      GRADE.exposure = atmos.gradeExposure;
      GRADE.vig = atmos.gradeVig;

      this.hideP1TempleExtras(false);
      if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
      this.ascentGroup.visible = false;
      if (this.chaseWorld) this.chaseWorld.root.visible = false;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = true;
        rec.obj.position.y = rec.baseY;
      }

      if (this.shiftCelApplied) {
        setActorCelOverride(null);
        this.shiftCelApplied = false;
      }

      if (!this.firedStrike1 && t >= 0.48) {
        this.firedStrike1 = true;
        this.volClouds.flashAt(0.0, 22.0, -24.0, 1.15, 42.0, 0.36);
        fxChips(V3(0.0, 8.8, -14.4), [HC.tile, HC.tileL, HC.char, 0xffe49c], 14, { speed: 6.8, up: 4.2, size: 0.13 });
        cue('spThunderNear', 0.94, 0);
        cue('boom', 0.90);
        shake(0.45 * TUNE.shake);
      }
      if (!this.firedStrike2 && t >= 0.98) {
        this.firedStrike2 = true;
        this.volClouds.flashAt(-3.5, 22.0, -24.0, 1.15, 42.0, 0.36);
        fxChips(V3(-2.0, 7.6, -14.4), [HC.tile, HC.woodD, HC.char, 0xffe49c], 14, { speed: 6.4, up: 3.8, size: 0.13 });
        cue('spThunderNear', 0.96, 1);
        cue('wallSlam', 0.80);
        shake(0.50 * TUNE.shake);
      }
      if (!this.firedStrike3 && t >= 1.48) {
        this.firedStrike3 = true;
        this.volClouds.flashAt(3.5, 22.0, -24.0, 1.25, 44.0, 0.38);
        fxChips(V3(2.0, 6.2, -14.4), [HC.tile, HC.woodD, HC.char, 0xffe49c], 16, { speed: 6.8, up: 4.0, size: 0.14 });
        cue('spThunderNear', 1.0, 2);
        cue('boom', 0.96);
        shake(0.58 * TUNE.shake);
      }

      const pushHallBolt = (amp: number, tx: number, ty: number, seedBase: number) => {
        if (amp <= 0.06) return;
        const segs = buildJaggedBoltSegs(V3(tx - 0.6, 38.0, -15.0), V3(tx, ty, -14.4), seedBase, 3);
        for (const seg of segs) {
          const tw = seg.tier === 0 ? 1.15 : seg.tier === 1 ? 0.82 : seg.tier === 2 ? 0.56 : 0.34;
          const cw = 0.14 * tw * (0.72 + 0.38 * amp);
          this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 4.2, cw * 3.6, 0x8cb0ff, 0.85 * amp);
          this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.88, 0xffffff, 2.25 * amp);
        }
      };
      pushHallBolt(f1,  0.0, 8.8, 28101);
      pushHallBolt(f2, -2.2, 7.6, 28127);
      pushHallBolt(f3,  2.2, 6.2, 28151);
      drawRain(0.35, flashAmp);

      this.syncRiseVisuals({
        shiftT: t,
        riseDist: 0,
        heroY: 0,
        midYOverride: 0,
        brakeOvershootY: 0,
        hallSplit: t >= T_HALL_SPLIT,
        hallCollapseT,
        cloisterCollapseT: 0,
        crackProgress: 0,
        lightningFlashAmp: flashAmp,
        moodKeyA: atmos.moodKeyA,
        moodKeyB: atmos.moodKeyB,
        moodBlendK: atmos.moodBlendK,
        fogDensityBoost: atmos.fogDensityBoost,
        hideGround: atmos.hideGround,
        cloudPassT: atmos.cloudPassT,
        lanternIntensity: atmos.lanternIntensity,
        woodFireOn: t >= 1.15,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: false,
        punchAmt: atmos.punchAmt,
        breakout: atmos.breakout,
        skyMood: atmos.skyMood + 0.12 * flashAmp,
        stars: 0,
        fireGlow: atmos.fireGlow,
        duskRim: atmos.duskRim,
        cloudMode: atmos.cloudMode,
        cloudY: atmos.cloudY,
        cloudOpacity: atmos.cloudOpacity,
        rushAmt: atmos.rushAmt,
        stormRim: atmos.stormRim,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
    } else if (t < T_BEAT2_END) {
      // ── ② 地裂 (2.2 – 4.2s)：裂缝沿院子/岩柱边界跑一圈、变宽发黑喷土，方砖翻落，两侧回廊歪倒，双人踉跄；3.85s 起院子破土松动！ ──
      const u2 = clamp01((t - T_BEAT1_END) / (T_BEAT2_END - T_BEAT1_END));
      const atmos = this.evalShiftAtmos(t, riseDist, 0);

      this.dimCourtyardLightsForShot1(false);
      GRADE.sat = atmos.gradeSat;
      GRADE.exposure = atmos.gradeExposure;
      GRADE.vig = atmos.gradeVig;

      this.hideP1TempleExtras(false);
      if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
      this.ascentGroup.visible = t >= T_LIFTOFF;

      if (t >= T_LIFTOFF) {
        this.showElevatedCourtyardPlatform();
        this.stepGravityChunks(t, this.frozenShiftT == null, riseDist);
      } else {
        if (this.chaseWorld) this.chaseWorld.root.visible = false;
        for (const rec of this.baseSceneryRoots) {
          rec.obj.visible = true;
          rec.obj.position.y = rec.baseY;
        }
      }

      if (this.shiftCelApplied) {
        setActorCelOverride(null);
        this.shiftCelApplied = false;
      }

      if (!this.firedCrackSfx && t >= T_BEAT1_END) {
        this.firedCrackSfx = true;
        cue('wallSlam', 0.88);
        cue('spThunderMid', 0.78, 0);
        shake(0.42 * TUNE.shake);
      }
      if (!this.firedLiftoffSfx && t >= T_LIFTOFF) {
        this.firedLiftoffSfx = true;
        cue('boom', 0.96);
        cue('spThunderNear', 0.88, 1);
        shake(0.54 * TUNE.shake);
      }

      drawRain(0.45 + 0.18 * u2, 0);

      this.syncRiseVisuals({
        shiftT: t,
        riseDist,
        heroY: 0,
        midYOverride: -riseDist,
        brakeOvershootY: 0,
        hallSplit: true,
        hallCollapseT: 1.0,
        cloisterCollapseT,
        crackProgress,
        lightningFlashAmp: 0,
        moodKeyA: atmos.moodKeyA,
        moodKeyB: atmos.moodKeyB,
        moodBlendK: atmos.moodBlendK,
        fogDensityBoost: atmos.fogDensityBoost,
        hideGround: atmos.hideGround,
        cloudPassT: atmos.cloudPassT,
        lanternIntensity: atmos.lanternIntensity,
        fireUpAmp: atmos.fireUpAmp,
        boltSideAmp: 0,
        shiftSide: s,
        woodFireOn: true,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: t >= T_LIFTOFF,
        punchAmt: atmos.punchAmt,
        breakout: atmos.breakout,
        skyMood: atmos.skyMood,
        stars: 0,
        fireGlow: atmos.fireGlow,
        duskRim: atmos.duskRim,
        cloudMode: atmos.cloudMode,
        cloudY: atmos.cloudY,
        cloudOpacity: atmos.cloudOpacity,
        rushAmt: atmos.rushAmt,
        stormRim: atmos.stormRim,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
    } else if (t < T_BEAT3_END) {
      // ── ③ 顶起 (4.2 – 6.6s)：地面低机位仰拍——头 0.8s 沉重拔土震动喷土，随后加速顶起；分层湿岩柱与夯土层清晰拱出，泥石断砖顺柱身落回地面/裂缝，刘白两跳剪影回院！ ──
      const u3 = clamp01((t - T_BEAT2_END) / (T_BEAT3_END - T_BEAT2_END));
      const f1 = flashPulse(4.66, 0.34);
      const f2 = flashPulse(5.52, 0.34);
      const f3 = flashPulse(6.08, 0.34);
      const boltAmp = Math.max(f1, f2, f3);
      const atmos = this.evalShiftAtmos(t, riseDist, 0);

      GRADE.sat = atmos.gradeSat;
      GRADE.exposure = atmos.gradeExposure;
      GRADE.vig = atmos.gradeVig;

      this.dimCourtyardLightsForShot1(false);
      this.hideP1TempleExtras(false);
      this.showElevatedCourtyardPlatform();
      this.ascentGroup.visible = true;
      // 28j: 彻底禁用会 1 帧冒出的白色横云背板
      if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
      this.stepGravityChunks(t, this.frozenShiftT == null, riseDist);

      // 头 0.9 秒重起步伴随地缝持续向上喷土与尘雾（位于废墟地面 y = -riseDist）
      if (this.frozenShiftT == null && t < 5.15) {
        this.craterSprayAcc += dt;
        if (this.craterSprayAcc >= 0.09) {
          this.craterSprayAcc = 0;
          const gy = -riseDist + 0.25;
          const sx = s * (11.2 + Math.sin(t * 23) * 1.4);
          const sz = 2.0 + Math.cos(t * 19) * 4.5;
          fxChips(V3(sx, gy, sz), [0x4c3a2b, 0x3b2d21, HC.slab, HC.stoneD], 6, { speed: 4.6, up: 5.4, size: 0.12 });
          fxSmoke(V3(sx, gy + 0.2, sz), 0x5c5042, 3, { r: 1.0, spd: 1.8, up: 2.2, s: 0.62, life: 0.85 });
        }
      }

      if (this.shiftCelApplied) {
        setActorCelOverride(null);
        this.shiftCelApplied = false;
      }

      if (!this.firedJumpFlash1 && t >= 4.66) {
        this.firedJumpFlash1 = true;
        this.volClouds.flashAt(s * 5.0, 22.0, -24.0, 0.45, 36.0, 0.36);
        cue('spThunderFar', 0.72, 0);
      }
      if (!this.firedJumpFlash2 && t >= 5.52) {
        this.firedJumpFlash2 = true;
        this.volClouds.flashAt(s * 2.0, 20.0, -24.0, 0.48, 36.0, 0.36);
        cue('spThunderMid', 0.78, 1);
      }
      if (!this.firedJumpFlash3 && t >= 6.08) {
        this.firedJumpFlash3 = true;
        this.volClouds.flashAt(-s * 2.5, 18.0, -24.0, 0.45, 36.0, 0.36);
        cue('spThunderFar', 0.68, 2);
      }

      const pushDistantBolt = (amp: number, bx: number, seedBase: number) => {
        if (amp <= 0.10) return;
        const segs = buildJaggedBoltSegs(V3(bx - 1.2, 26.0, -28.0), V3(bx + 1.4, 2.0, -28.0), seedBase, 2);
        for (const seg of segs) {
          const tw = seg.tier === 0 ? 0.90 : seg.tier === 1 ? 0.62 : 0.38;
          const cw = 0.08 * tw * (0.65 + 0.35 * amp);
          this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 4.2, cw * 3.8, 0x98b4dc, 0.42 * amp);
          this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.85, 0xe8f2ff, 1.05 * amp);
        }
      };
      pushDistantBolt(f1, s * 12.0, 28401);
      pushDistantBolt(f2, s * 7.5, 28417);
      pushDistantBolt(f3, s * 1.5, 28431);
      drawRain(0.65 + 0.15 * u3, 0);

      this.syncRiseVisuals({
        shiftT: t,
        riseDist,
        heroY: 0,
        midYOverride: -riseDist,
        brakeOvershootY: 0,
        hallSplit: true,
        hallCollapseT: 1.0,
        cloisterCollapseT: 1.0,
        crackProgress: 1.0,
        lightningFlashAmp: 0,
        moodKeyA: atmos.moodKeyA,
        moodKeyB: atmos.moodKeyB,
        moodBlendK: atmos.moodBlendK,
        fogDensityBoost: atmos.fogDensityBoost,
        hideGround: atmos.hideGround,
        cloudPassT: atmos.cloudPassT,
        lanternIntensity: atmos.lanternIntensity,
        fireUpAmp: atmos.fireUpAmp,
        boltSideAmp: boltAmp,
        shiftSide: s,
        woodFireOn: true,
        perimeterTrace: false,
        fractureRimOn: false,
        stokeCrater: true,
        punchAmt: atmos.punchAmt,
        breakout: atmos.breakout,
        skyMood: atmos.skyMood,
        stars: 0,
        fireGlow: atmos.fireGlow,
        duskRim: atmos.duskRim,
        cloudMode: atmos.cloudMode,
        cloudY: atmos.cloudY,
        cloudOpacity: atmos.cloudOpacity,
        rushAmt: atmos.rushAmt,
        stormRim: atmos.stormRim + 0.08 * boltAmp,
        groundReflectAmt: 0,
        coldRimOn: false,
        holdGlow: 0,
        dt,
      });
    } else {
      // ── ④ 穿云 (6.6 – 9.0s)：镜头在院子边缘外侧略高处侧俯——上半部刘白与石雷清晰对峙，下半部岩柱直落深渊、下方燃烧破庙 2 秒内迅速缩小，真实体积云横擦而过并在脚下合上！ ──
      const u4 = clamp01((t - T_BEAT3_END) / (T2_SHIFT_DUR - T_BEAT3_END));
      const rainGain = u4 < 0.65 ? lerp(0.80, 1.0, u4 / 0.65) : lerp(1.0, 0.25, (u4 - 0.65) / 0.35);
      const b4f1 = flashPulse(7.32, 0.30);
      const b4f2 = flashPulse(7.92, 0.28);
      const b4BoltAmp = Math.max(b4f1, b4f2);
      const atmos = this.evalShiftAtmos(t, riseDist, 0);

      if (!this.firedBeat4Flash1 && t >= 7.32) {
        this.firedBeat4Flash1 = true;
        this.volClouds.flashAt(s * 14.0, 10.0, -22.0, 0.58, 42.0, 0.32);
        cue('spThunderFar', 0.72, 1);
      }
      if (!this.firedCloudPunchSfx && t >= 7.45) {
        this.firedCloudPunchSfx = true;
        this.volClouds.flashAt(0.0, 8.0, -24.0, 0.45, 38.0, 0.36);
        cue('spThunderFar', 0.74, 2);
      }
      if (!this.firedBeat4Flash2 && t >= 7.92) {
        this.firedBeat4Flash2 = true;
        this.volClouds.flashAt(s * 18.0, 6.0, -18.0, 0.54, 40.0, 0.30);
      }

      this.dimCourtyardLightsForShot1(false);
      this.hideP1TempleExtras(false);
      this.stepGravityChunks(t, false, riseDist);

      if (t >= T_CLIFF_ARRIVE) {
        this.clearShiftFx();
        if (!this.clifftopLockedInShift) {
          this.clifftopLockedInShift = true;
          this.lockPermanentPhase2Arena();
        }
      } else {
        this.showElevatedCourtyardPlatform();
        this.ascentGroup.visible = true;
        if (this.cloudBackdropMesh) this.cloudBackdropMesh.visible = false;
        GRADE.sat = atmos.gradeSat;
        GRADE.exposure = atmos.gradeExposure;
        GRADE.vig = atmos.gradeVig;

        if (this.shiftCelApplied) {
          setActorCelOverride(null);
          this.shiftCelApplied = false;
        }

        const pushB4Bolt = (amp: number, bx: number, seedBase: number) => {
          if (amp <= 0.12) return;
          const segs = buildJaggedBoltSegs(V3(bx, 24.0, -26.0), V3(bx - s * 2.5, -6.0, -24.0), seedBase, 2);
          for (const seg of segs) {
            const tw = seg.tier === 0 ? 0.88 : seg.tier === 1 ? 0.60 : 0.36;
            const cw = 0.08 * tw * (0.65 + 0.35 * amp);
            this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 4.2, cw * 3.8, 0x9ec0ee, 0.44 * amp);
            this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.85, 0xedf5ff, 1.15 * amp);
          }
        };
        pushB4Bolt(b4f1, s * 16.0, 28701);
        pushB4Bolt(b4f2, s * 10.0, 28729);
        drawRain(rainGain, b4BoltAmp * 0.6);

        this.syncRiseVisuals({
          shiftT: t,
          riseDist,
          heroY: 0,
          midYOverride: -riseDist,
          brakeOvershootY: 0,
          hallSplit: true,
          hallCollapseT: 1.0,
          cloisterCollapseT: 1.0,
          crackProgress: 1.0,
          lightningFlashAmp: 0,
          moodKeyA: atmos.moodKeyA,
          moodKeyB: atmos.moodKeyB,
          moodBlendK: atmos.moodBlendK,
          fogDensityBoost: atmos.fogDensityBoost,
          hideGround: atmos.hideGround,
          cloudPassT: atmos.cloudPassT,
          lanternIntensity: atmos.lanternIntensity,
          fireUpAmp: atmos.fireUpAmp,
          boltSideAmp: b4BoltAmp,
          shiftSide: s,
          woodFireOn: true,
          perimeterTrace: false,
          fractureRimOn: false,
          stokeCrater: true,
          punchAmt: atmos.punchAmt,
          breakout: atmos.breakout,
          skyMood: atmos.skyMood,
          stars: 0,
          fireGlow: atmos.fireGlow,
          duskRim: atmos.duskRim,
          cloudMode: atmos.cloudMode,
          cloudY: atmos.cloudY,
          cloudOpacity: atmos.cloudOpacity,
          rushAmt: atmos.rushAmt,
          stormRim: atmos.stormRim,
          groundReflectAmt: 0,
          coldRimOn: false,
          holdGlow: 0,
          dt,
        });
      }
    }

    this.shiftRainBatch.commit();
    this.herdScorchBatch.commit();

    // 28k: 同步角色真实步幅/跳跃/世界锁脚（零滑步、零倒走、零单帧大转身、零手臂 IK 接缝误差、刀在鞘里）
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    const turnDt = this.frozenShiftT !== null ? 0.5 : Math.min(0.033, Math.max(0.001, dt));
    if (t <= 0.001 && this.frozenShiftT === null) {
      this.heroCurYaw = this.heroStartYaw;
      this.bossCurYaw = this.bossStartYaw;
    } else if (this.frozenShiftT !== null) {
      this.heroCurYaw = heroTargetYaw;
      this.bossCurYaw = bossTargetYaw;
    } else {
    // 严守单帧转身 <= 25°（首帧限制 <= 6°，其余帧限制 <= 10.3°）
      const frameCap = t <= 0.03 ? 0.10 : 0.18;
      const maxH = Math.min(frameCap, heroMaxTurnRate * turnDt);
      const maxB = Math.min(frameCap, bossMaxTurnRate * turnDt);
      this.heroCurYaw = approachAngle(this.heroCurYaw, heroTargetYaw, maxH);
      this.bossCurYaw = approachAngle(this.bossCurYaw, bossTargetYaw, maxB);
    }

    const hp = this.host.heroPos();
    hp.copy(this.lastHeroPos);
    if (ha) {
      // 若上一帧在空中而本帧刚落地，直接锁死上一帧空中记录的真实双脚世界坐标（绝不重读被 idle 覆盖的骨骼！）
      if (!heroAirborne && this.heroFootLock.isAirborne()) {
        this.heroFootLock.lockLandedFromAirborne(ha);
      }
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.home.copy(this.lastHeroPos);
      ha.root.position.copy(this.lastHeroPos);
      ha.yaw = this.heroCurYaw;
      ha.root.rotation.y = ha.yaw;
      this.resetArmBonePositions(ha);

      // 28k: 拉长退场淡出窗口 (7.60..9.00s 线性缓释)，确保退场交还双脚移速 < 0.22 m/s 零滑步！
      const exitWeight = t < 7.60 ? 1.0 : clamp01(1.0 - (t - 7.60) / (T2_SHIFT_DUR - 7.60));
      if (heroPoseKind === 'run') {
        this.heroFootLock.applyWorldStride(ha, turnDt, {
          speed: heroRunSpeed,
          forwardX: heroRunFwdX,
          forwardZ: heroRunFwdZ,
          sprintAmt: clamp01((heroRunSpeed - 2.0) / 3.2),
          isBoss: false,
        });
        this.heroCtrl.cloth.update(ha, t, {
          wind: V3(1.8, -2.4, 2.2),
          updraft: 0.9,
          airborne: false,
          gustAmp: 1.8,
        });
      } else {
        if (heroPoseKind === 'evadeDive') {
          sampleCineTrack(ha, HERO_EVADE_DIVE_TRACK, clamp01(heroPoseU), this.heroWork);
          if (Math.abs(heroEvadeLeanDir) > 0.01) {
            const lean = 0.12 * heroEvadeLeanDir;
            const r = this.heroWork.rot;
            if (r.hips) r.hips[2] += lean;
            if (r.spine) r.spine[2] += lean * 0.7;
            if (r.head) r.head[2] -= lean * 0.9;
          }
        } else if (heroPoseKind === 'leap') {
          sampleCineTrack(ha, HERO_LEAP_POSE, clamp01(heroPoseU), this.heroWork);
        } else if (heroPoseKind === 'brace') {
          sampleCineTrack(ha, HERO_BRACE_TRACK, clamp01(heroPoseU), this.heroWork);
        } else {
          sampleCineTrack(ha, HERO_POISE_TRACK, clamp01(heroPoseU), this.heroWork);
        }
        // 朝向已由 approachAngle 精确限速控制，不交给 CineActorController 内部 yaw 混合（杜绝跑→停切轨时回弹 32°！）
        this.heroWork.yaw = Number.NaN;
        applyBreathOverlay(this.heroWork, t, { amp: heroAirborne ? 0.25 : 0.55, sway: 0 });
        const poseTag = heroPoseKind === 'evadeDive'
          ? 'shift_evade_dive'
          : heroPoseKind === 'leap'
            ? 'shift_leap'
            : heroPoseKind === 'brace'
              ? 'shift_brace'
              : 'shift_poise';
        this.heroCtrl.apply(ha, poseTag, this.heroWork, t, {
          blendDur: heroPoseKind === 'evadeDive' ? 0.06 : t < 0.20 ? 0.15 : 0.10,
          exitWeight,
          instant: this.frozenShiftT !== null,
          clothEnv: {
            wind: heroPoseKind === 'evadeDive' ? V3(s * 5.5, -2.2, 4.2) : V3(1.8, -3.2, 2.8),
            updraft: heroPoseKind === 'evadeDive' ? 2.6 : (t >= T_BEAT2_END && t < T_CLIFF_ARRIVE ? 3.8 : 0.9),
            airborne: heroAirborne,
            gustAmp: heroPoseKind === 'evadeDive' ? 4.2 : 2.2,
          },
        });
        // 强制保持限速后的朝向，杜绝 CineActorController 首帧 blendFrom.yaw 结束时突然弹跳！
        ha.yaw = this.heroCurYaw;
        ha.root.rotation.y = this.heroCurYaw;
        if (heroAirborne) {
          this.heroFootLock.markAirborne(ha);
        } else if (exitWeight > 0.001) {
          this.heroFootLock.applyPlantedStance(ha, turnDt, {
            hipDrop: heroHipDrop,
            swayPitch: heroSwayPitch,
            swayRoll: heroSwayRoll,
            pivotTriggerDist: t > 6.45 ? 0.14 : 0.34,
            weight: exitWeight,
            neutralFeet: t >= 6.60,
          });
        }
      }
      // 刀一直在鞘里
      this.ensureHeroScabbard(ha);
      const hb = ha.bones as Record<string, THREE.Object3D | undefined>;
      if (hb.blade) hb.blade.visible = false;
      if (hb.weapon) hb.weapon.visible = false;
    }

    const bp = this.host.bossPos();
    if (bp) bp.copy(this.lastBossPos);
    const bossFoe = this.host.bossFoe?.();
    if (bossFoe) bossFoe.yaw = this.bossCurYaw;
    if (ba) {
      if (ba.act) { ba.act.cancel(); ba.act = null; }
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.root.visible = true;
      ba.home.copy(this.lastBossPos);
      ba.root.position.copy(this.lastBossPos);
      ba.yaw = this.bossCurYaw;
      ba.root.rotation.y = ba.yaw;
      this.resetArmBonePositions(ba);

      const exitWeight = t < 7.60 ? 1.0 : clamp01(1.0 - (t - 7.60) / (T2_SHIFT_DUR - 7.60));
      if (bossPoseKind === 'walk') {
        this.bossFootLock.applyWorldStride(ba, turnDt, {
          speed: bossWalkSpeed,
          forwardX: bossWalkFwdX,
          forwardZ: bossWalkFwdZ,
          sprintAmt: clamp01((bossWalkSpeed - 1.6) / 2.2),
          isBoss: true,
        });
        // 极北远距进场若恰逢第 1 雷前摇，上身叠加高举铜头戟→下劈动作（绝不垂手漫步却天降雷电！）
        if (activeHerdCastU >= 0) {
          sampleCineTrack(ba, SHILEI_HERD_CAST_TRACK, clamp01(activeHerdCastU), this.bossWork);
          const bb = ba.bones as Record<string, THREE.Object3D | undefined>;
          for (const k of ['chest', 'armR', 'foreR', 'armL', 'foreL'] as const) {
            const rot = this.bossWork.rot[k];
            const bn = bb[k];
            if (bn && rot) bn.rotation.set(rot[0], rot[1], rot[2]);
          }
        }
      } else {
        if (bossPoseKind === 'herdCast') {
          sampleCineTrack(ba, SHILEI_HERD_CAST_TRACK, clamp01(bossPoseU), this.bossWork);
        } else if (bossPoseKind === 'stagger') {
          sampleCineTrack(ba, SHILEI_STAGGER_TRACK, clamp01(bossPoseU), this.bossWork);
        } else {
          sampleCineTrack(ba, SHILEI_SUMMON_TRACK, clamp01(bossPoseU), this.bossWork);
        }
        this.bossWork.yaw = Number.NaN;
        applyBreathOverlay(this.bossWork, t + 0.3, { amp: 0.45, sway: 0 });
        const bossTag = bossPoseKind === 'herdCast'
          ? 'shift_boss_herd'
          : bossPoseKind === 'stagger'
            ? 'shift_boss_stagger'
            : 'shift_summon';
        this.bossCtrl.apply(ba, bossTag, this.bossWork, t, {
          blendDur: t < 0.20 ? 0.15 : 0.10,
          exitWeight,
          instant: this.frozenShiftT !== null,
        });
        ba.yaw = this.bossCurYaw;
        ba.root.rotation.y = this.bossCurYaw;
        if (exitWeight > 0.001) {
          this.bossFootLock.applyPlantedStance(ba, turnDt, {
            hipDrop: bossHipDrop,
            swayRoll: bossSwayRoll,
            pivotTriggerDist: t >= 6.80 ? 0.16 : 0.30,
            weight: exitWeight,
            neutralFeet: t >= 6.80,
          });
        }
      }
    }

    if (ba && bossPoseKind !== 'walk') {
      // Break the repeated overhead pose. When the courtyard tears free he
      // catches his balance, tests the air with the empty hand, then draws
      // breath, throws the chest open and locks back on Liu Bai.
      const b = ba.bones;
      const pulse = (start: number, crest: number, end: number) =>
        smooth((t - start) / (crest - start)) * smooth((end - t) / (end - crest));
      const reel = pulse(3.65, 4.22, 5.28);
      const balance = pulse(4.08, 4.69, 5.88);
      const inhale = pulse(5.23, 6.04, 6.65);
      const shout = pulse(6.02, 6.63, 7.91);
      const stare = pulse(6.95, 7.57, 8.58);
      const cast = activeHerdCastU >= 0 ? Math.sin(activeHerdCastU * Math.PI) : 0;
      b.chest.rotation.x += 0.24 * reel - 0.13 * inhale + 0.10 * stare;
      b.chest.rotation.z += 0.10 * balance;
      b.neck.rotation.x = 0.23 * reel - 0.18 * inhale - 0.11 * shout + 0.13 * stare;
      b.jaw.rotation.x = 0.31 * shout + 0.15 * bossCastSlash + 0.085 * reel;
      b.armL.rotation.z += 0.59 * balance + 0.30 * shout;
      b.foreL.rotation.x += -0.52 * reel - 0.70 * inhale + 0.23 * shout;
      b.armR.rotation.x += 0.71 * reel + 0.45 * balance + 0.69 * stare;
      b.handR.rotation.x = -0.16 * cast + 0.22 * bossCastSlash - 0.23 * balance;
      b.handL.rotation.z = 0.28 * balance - 0.24 * shout;
    }
    // Wait for the actual pose. A fixed point in front of the root made the
    // discharge hang in empty air when the shoulder turned or the staff fell.
    if (ba?.bones.weapon && t < T_BEAT2_END) {
      const tip = ba.bones.weapon.localToWorld(this.weaponTip.set(0, 0, (ba.def.tip ?? 54) * ba.cx));
      const { x: halberdX, y: tipY, z: halberdZ } = tip;
      if (tipSpark) fxChips(tip.clone(), [0xffffff, 0xffe49c, 0x9ed4ff], 10, { speed: 3.0, up: 3.6, size: 0.08 });
      for (let bi = 0; bi < this.herdBolts.length; bi++) {
        const hb = this.herdBolts[bi], rel = t - hb.t;
        if (rel < -0.34 || rel >= 0) continue;
        const pu = clamp01((rel + 0.34) / 0.34);
        const preAmp = (0.38 + 0.56 * pu) * (0.76 + 0.24 * Math.sin(t * 95 + bi * 3));
        // 石雷铜头戟尖聚电冠（4 股紧致戟尖电弧 + 仅高举峰值 0.20s 单股细通天引雷丝）
        for (let k = 0; k < 4; k++) {
          const ka = k * 1.57 + t * 14 + bi;
          const kx = halberdX + Math.cos(ka) * (0.48 + 0.35 * pu);
          const ky = tipY + Math.sin(ka * 1.7) * 0.45 + 0.25 * pu;
          const kz = halberdZ + Math.sin(ka) * (0.48 + 0.35 * pu);
          this.shiftBoltHalo.pushSeg(halberdX, tipY, halberdZ, kx, ky, kz, 0.16, 0.08, 0xa8d4ff, 0.56 * preAmp);
          this.shiftBoltCore.pushSeg(halberdX, tipY, halberdZ, kx, ky, kz, 0.036, 0.018, 0xffffff, 1.42 * preAmp);
        }
        if (rel >= -0.24 && rel <= -0.04) {
          const tapAmp = Math.sin(clamp01((rel + 0.24) / 0.20) * Math.PI) * preAmp;
          const hSegs = buildJaggedBoltSegs(V3(halberdX, tipY, halberdZ), V3(halberdX + s * 0.4, 28.0, halberdZ - 0.8), hb.seed + 31, 1);
          for (const seg of hSegs) {
            const cw = 0.038 * (seg.tier === 0 ? 1.0 : 0.55);
            this.shiftBoltHalo.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw * 3.8, cw * 3.2, 0xa8d0ff, 0.46 * tapAmp);
            this.shiftBoltCore.pushSeg(seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz, cw, cw * 0.80, 0xf6fbff, 1.25 * tapAmp);
          }
        }
      }
    }
    this.shiftBoltHalo.commit();
    this.shiftBoltCore.commit();
    followShadow(this.lastHeroPos.x, this.lastHeroPos.z);
    lightFocus.set(this.lastHeroPos.x, this.lastHeroPos.y, this.lastHeroPos.z);

    // 记录转阶段播放期间的最大接缝误差（排除转阶段结束后正常战斗动作的影响）
    if (ha && ba && t < T_CLIFF_ARRIVE) {
      const hs = measureMaxSeamErrCm(ha, this.heroRestSeams);
      const bs = measureMaxSeamErrCm(ba, this.bossRestSeams);
      if (hs > this.maxHeroSeamCmDuringShift) this.maxHeroSeamCmDuringShift = hs;
      if (bs > this.maxBossSeamCmDuringShift) this.maxBossSeamCmDuringShift = bs;
    }
  }

  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.hideP1TempleExtras(true);
    this.ascentGroup.visible = false;

    for (const s of this.p1ArenaSolids) s.on = false;
    if (!this.p2TopologyApplied) {
      this.p2TopologyApplied = true;
      for (const sp of P2_TEMPLE_CLIFF_LAYOUT.solids) {
        this.p2ArenaSolids.push(this.host.solids.add({
          kind: 'cover', shape: 'box',
          x: sp.x, z: sp.z, hx: sp.hx, hz: sp.hz, maxY: sp.maxY, baseY: 0, slam: true,
        }));
      }
    } else {
      for (const s of this.p2ArenaSolids) s.on = true;
    }

    this.host.grid.setPit(this.host.sp.box, 'ditch');
    for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
      this.host.grid.set(r, FLOOR);
    }

    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.zone4CliffAltar.rotation.z = 0;
    cw.zone4CliffAltar.visible = true;
    cw.zone4CloudPeaks.visible = false; // 28a: 隐藏外围漂浮尖峰，保持干净云海暴雨视野
    cw.sweepingBeam.visible = false;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
    cw.altarLight.intensity = 0.0;
    this.volClouds.clearBolts();

    this.syncRiseVisuals({
      shiftT: T2_SHIFT_DUR,
      riseDist: 110.0,
      heroY: 0,
      midYOverride: -110.0,
      brakeOvershootY: 0,
      hallSplit: true,
      perimeterTrace: false,
      fractureRimOn: false,
      stokeCrater: false,
      punchAmt: 0,
      breakout: 0,
      skyMood: 1.85,
      stars: 0,
      fireGlow: 0.0,
      duskRim: 0.06,
      cloudMode: 'p2',
      cloudY: -6.2,
      rushAmt: 0,
      stormRim: 0,
      groundReflectAmt: 0,
      coldRimOn: false,
      holdGlow: 0,
      dt: 0.001,
    });
    this.setMoodState('p2');
    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
  }

  /** 28c: 降落回地面时保留同一块破庙庭院（含崩裂岩边）与当前已崩塌的周围残垣，绝不把外圈与大殿恢复成完好如初！ */
  restoreGroundForDescent() {
    this.ascentGroup.visible = false;
    if (this.shifted || this.p2TopologyApplied) {
      this.ensureWorldBuilt();
      const cw = this.chaseWorld!;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = false;
        rec.obj.position.y = rec.baseY;
        if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
      }
      cw.root.visible = true;
      cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
      cw.zone1Ascent.visible = false;
      cw.zone2Branches.visible = false;
      cw.zone3CloudSteps.visible = false;
      cw.zone4CliffAltar.visible = true;
      cw.zone4CloudPeaks.visible = false;
      cw.sweepingBeam.visible = false;
      for (const s of this.p1ArenaSolids) s.on = false;
      for (const s of this.p2ArenaSolids) s.on = true;
    } else {
      if (this.chaseWorld) this.chaseWorld.root.visible = false;
      for (const s of this.p2ArenaSolids) s.on = false;
      for (const s of this.p1ArenaSolids) s.on = true;
      for (const rec of this.baseSceneryRoots) {
        rec.obj.visible = true;
        rec.obj.position.y = rec.baseY;
        if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
      }
    }
    this.host.grid.set(this.host.sp.box, FLOOR);
    this.host.refreshNav();
  }

  /** 28c: 返回庭院地板切换状态（供 gates.json 核验降落后未恢复原样）。 */
  getArenaContinuityInfo() {
    const baseVisible = this.baseSceneryRoots.filter(r => r.obj.visible).length;
    return {
      zone4AltarVisible: !!(this.chaseWorld?.root.visible && this.chaseWorld?.zone4CliffAltar.visible),
      baseSceneryTotal: this.baseSceneryRoots.length,
      baseSceneryVisible: baseVisible,
      maxStationaryFloatObserved: this.maxStationaryFloatObserved,
    };
  }

  step(realDt: number, qteInput?: SetpieceQteInputSnap): boolean {
    if (!this.active) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const baseDt = Math.min(0.05, Math.max(0, realDt));
    let simDt = baseDt;

    if (this.frozenShiftT != null) {
      this.shiftT = this.frozenShiftT;
      simDt = 0;
    } else {
      this.skipHold = qteInput?.skipHeld ? this.skipHold + baseDt : 0;
      if (this.canUserSkip && this.skipHold >= .32) {
        this.skip();
        return true;
      }
      if (this.shiftWallStartMs > 0) {
        this.shiftWallElapsedSec = (nowMs - this.shiftWallStartMs) / 1000;
      }
      if (this.shiftWallElapsedSec >= T2_SHIFT_WATCHDOG_SEC && this.shiftT > 8.55) {
        console.warn(
          `[TempleT2Runner] Shift exceeded ${T2_SHIFT_WATCHDOG_SEC}s watchdog (shiftT=${this.shiftT.toFixed(2)}s, wall=${this.shiftWallElapsedSec.toFixed(2)}s); forcing finishClean.`,
        );
        this.watchdogTriggered = true;
        this.finishClean(false);
        return true;
      }
      const prevT = this.shiftT;
      if (baseDt > 0) {
        // No catch-up teleports after an expensive frame. All poses, debris,
        // cloud reveals and camera curves advance on the same bounded clock.
        const elapsed = this.lastStepWallMs > 0 ? (nowMs - this.lastStepWallMs) / 1000 : baseDt;
        const motionDt = Math.min(.082, Math.max(baseDt, elapsed));
        const nextT = Math.min(T2_SHIFT_DUR, prevT + motionDt * templePlaybackRate(prevT));
        simDt = nextT - prevT;
        this.shiftT = nextT;
      }
    }

    if (this.frozenShiftT == null && this.shiftT >= T2_SHIFT_DUR) {
      this.finishClean(false);
      return true;
    }

    this.lastStepWallMs = nowMs;
    this.host.setHeroInv(10);
    this.cineShot.setTime(this.shiftT);
    this.updateVisuals(this.shiftT, Math.max(0.001, simDt));
    return false;
  }

  private finishClean(skipped: boolean) {
    audio.stopLoop('rumble', 0.12);
    audio.stopLoop('wind_rise', 0.12);
    audio.startLoop('high_wind', 'ub_sp_high_wind_loop_', { gain: 0.12, rate: 1.0, fadeIn: 0.8, followSlow: false });
    bindSetpieceAudioClock(null);
    this.clearShiftFx();
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    this.host.setHeroScriptPose(null);
    this.heroCtrl.reset();
    this.bossCtrl.reset();

    this.lockPermanentPhase2Arena();
    this.host.refreshNav();
    // 28k: 正常播完时二阶段站位严格等于第③段落地点，绝不瞬移或单帧转身！跳过时放到安全对峙位
    const hx = skipped ? P2_TEMPLE_CLIFF_LAYOUT.heroStand[0] : this.heroLandPos.x;
    const hz = skipped ? P2_TEMPLE_CLIFF_LAYOUT.heroStand[1] : this.heroLandPos.z;
    const bx = skipped ? P2_TEMPLE_CLIFF_LAYOUT.bossStand[0] : this.bossFinalPos.x;
    const bz = skipped ? P2_TEMPLE_CLIFF_LAYOUT.bossStand[1] : this.bossFinalPos.z;
    const hYaw = skipped ? Math.atan2(bx - hx, bz - hz) : this.heroCurYaw;
    const bYaw = skipped ? Math.atan2(hx - bx, hz - bz) : this.bossCurYaw;
    this.lastHeroPos.set(hx, 0, hz);
    this.lastBossPos.set(bx, 0, bz);
    this.host.placeHeroSafe(hx, hz);
    const ha = this.host.heroActor();
    if (ha) {
      ha.body.position.set(0, 0, 0);
      ha.body.rotation.set(0, 0, 0);
      ha.yaw = hYaw;
      ha.root.rotation.y = hYaw;
      resetWalk(ha);
    }
    const bp = this.host.bossPos();
    if (bp) bp.set(bx, 0, bz);
    const bossFoe = this.host.bossFoe?.();
    if (bossFoe) {
      bossFoe.yaw = bYaw;
      bossFoe.vel.set(0, 0, 0);
    }
    const ba = this.host.bossActor();
    if (ba) {
      ba.body.position.set(0, 0, 0);
      ba.body.rotation.set(0, 0, 0);
      ba.home.set(bx, 0, bz);
      ba.root.position.set(bx, 0, bz);
      ba.yaw = bYaw;
      ba.root.rotation.y = bYaw;
      ba.setRunning(false);
    }

    this.active = false;
    this.shifted = true;
    this.frozenShiftT = null;
    if (!hasSeenTempleShift()) markTempleShiftSeen();
    this.pendingCameraCut = skipped;
    this.host.onShiftEnd?.();
    this.host.setHeroInv(0);
  }

  skip() {
    if (!this.active) return;
    this.finishClean(true);
  }

  freezeAt(t: number | null, _qteMode: SetpieceQteMode) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.active) {
        this.shifted = false;
        this.start(null);
      }
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.18) this.pendingCameraCut = true;
      this.shiftT = Math.max(0, Math.min(T2_SHIFT_DUR - 0.02, t));
      this.cineShot.setTime(this.shiftT);
      this.updateVisuals(this.shiftT, 0.001);
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  camPose(normal: CineShotPose): CineShotPose | null {
    if (!this.active) return null;
    let normalForShot = normal;
    if (this.shiftT >= T_BEAT3_END) {
      const ex = this.heroLandPos.x;
      const ez = this.heroLandPos.z;
      const dy = normal.base.y - normal.look.y;
      const dz = normal.base.z - normal.look.z;
      const ly = normal.look.y;
      normalForShot = {
        base: V3(ex, ly + dy, ez - 0.8 + dz),
        look: V3(ex, ly, ez - 0.8),
        fov: normal.fov,
      };
    }
    return this.cineShot.camPose(normalForShot, (cam, ct) => {
      if (ct >= T_HALL_SPLIT && ct < T_BEAT1_END) {
        // 第①段：三道劈雷震动
        const vib = 0.08 * (1 - 0.35 * ((ct - T_HALL_SPLIT) / (T_BEAT1_END - T_HALL_SPLIT)));
        cam.base.x += Math.sin(ct * 56) * vib;
        cam.base.y += Math.cos(ct * 63) * vib;
      } else if (ct >= T_BEAT1_END && ct < T_BEAT2_END) {
        // 第②段：地裂剧烈晃动 + 3 道追身落雷命中瞬间强冲击波镜头顿震（零硬切，真实爆炸力！）
        const u2 = (ct - T_BEAT1_END) / (T_BEAT2_END - T_BEAT1_END);
        let vib = 0.14 * (0.55 + 0.45 * Math.sin(u2 * Math.PI));
        for (const hb of this.herdBolts) {
          const rel = ct - hb.t;
          if (rel >= 0 && rel < 0.28) {
            vib += 0.28 * Math.exp(-rel * 13.0);
          }
        }
        cam.base.x += Math.sin(ct * 54) * vib;
        cam.base.y += Math.cos(ct * 62) * vib * 0.90;
        cam.look.y += Math.sin(ct * 48) * vib * 0.45;
      } else if (ct >= T_BEAT2_END && ct < T_CLIFF_ARRIVE) {
        // 第③段头 0.8s 沉重破土强震，随后岩柱隆隆爬升微震
        const heavyLift = ct < 5.05 ? lerp(0.11, 0.04, clamp01((ct - T_BEAT2_END) / 0.85)) : 0.04;
        const damp = ct < T_BEAT3_END ? heavyLift : 0.04 * (1.0 - smooth((ct - T_BEAT3_END) / (T_CLIFF_ARRIVE - T_BEAT3_END)));
        cam.base.x += Math.sin(ct * 46) * damp;
        cam.base.y += Math.cos(ct * 53) * damp * 0.85;
      }
    });
  }

  /** 28a: 转阶段只看不按，永不弹出提示按钮。 */
  qteHudState(): SetpieceQteHudState | null {
    return null;
  }

  measureState() {
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    let heroBossTorsoDist = 0;
    let heroMaxSeamCm = 0;
    let bossMaxSeamCm = 0;
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      heroMaxSeamCm = measureMaxSeamErrCm(ha, this.heroRestSeams);
      bossMaxSeamCm = measureMaxSeamErrCm(ba, this.bossRestSeams);
      const hc = new THREE.Vector3(), bc = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hc);
      (ba.bones.chest ?? ba.body).getWorldPosition(bc);
      heroBossTorsoDist = +hc.distanceTo(bc).toFixed(3);
    }
    const activeFalling = [
      ...this.fractureSlabs.filter(c => c.mesh.visible && !c.lastAttached).map(c => ({ y: +c.lastY.toFixed(2), vy: +c.lastVy.toFixed(2) })),
      ...this.gravityDebris.filter(c => c.mesh.visible).map(c => ({ y: +c.lastY.toFixed(2), vy: +c.lastVy.toFixed(2) })),
    ];
    const stationaryFloatingNow = activeFalling.filter(c => Math.abs(c.vy) < 0.5).length;
    const riseNow = evalAltarRiseDist(this.shiftT);
    const groundYNow = -riseNow;
    worldCamera.updateMatrixWorld(true);
    const projPt = (x: number, y: number, z: number) => {
      const v = V3(x, y, z).project(worldCamera);
      return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3), inView: v.z >= -1 && v.z <= 1 && Math.abs(v.x) <= 0.98 && Math.abs(v.y) <= 0.96 };
    };
    const s = this.shiftSide;
    const hallPts = [
      projPt(-6.8, 9.7, -14.5),
      projPt( 0.0, 9.7, -14.5),
      projPt( 6.8, 9.7, -14.5),
      projPt( 0.0, 4.2, -14.5),
    ];
    const groundPts = [
      projPt(s * 12.6, groundYNow + 0.4,   5.6),
      projPt(s * 15.0, groundYNow + 0.8,  -3.2),
      projPt(s * 15.0, groundYNow + 0.8,  -8.4),
      projPt( 0.0,     groundYNow + 0.7, -14.2),
      projPt(s * 6.0,  groundYNow + 1.0, -14.0),
      projPt(-s * 6.0, groundYNow + 1.0, -14.0),
      projPt(-s * 14.0, groundYNow + 0.5, -18.0),
      projPt( 0.0,     groundYNow - 6.0, -32.0),
      projPt(-s * 18.0, groundYNow - 6.5, -36.0),
      projPt(-s * 34.0, groundYNow - 6.8, -52.0),
      projPt(-s * 50.0, groundYNow - 6.8, -68.0),
      projPt(s * 24.0, groundYNow - 6.0, -28.0),
      projPt(s * 34.0, groundYNow - 6.8, -32.0),
      projPt(s * 8.6,  groundYNow + 0.5,  13.0),
    ];
    const groundVisibleNow = this.shiftT < 8.32 && groundPts.some(p => p.inView);
    const hallFullyInFrameNow = hallPts.every(p => p.inView);
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      shiftTotalSec: T2_SHIFT_DUR,
      shiftCutCount: this.shiftCutTimes.length,
      shiftCutTimes: this.shiftCutTimes.slice(),
      shiftBeat: this.resolveBeatIndex(this.shiftT),
      shiftSide: this.shiftSide < 0 ? 'west' : 'east',
      canUserSkip: this.canUserSkip,
      seenTempleShift: hasSeenTempleShift(),
      shiftWallSec: +this.shiftWallElapsedSec.toFixed(2),
      watchdogTriggered: this.watchdogTriggered,
      platformY: +riseNow.toFixed(2),
      camHeightAboveGround: +(worldCamera.position.y - groundYNow).toFixed(2),
      groundVisibleNow,
      hallFullyInFrameNow,
      hallTopNdcY: Math.max(...hallPts.map(p => p.y)),
      activeZone: this.shiftT < T_BEAT2_END ? 1 : this.shiftT < T_CLIFF_ARRIVE ? 2 : 4,
      branch: 'v3_physics_pillar',
      heroPos: [+this.lastHeroPos.x.toFixed(3), +this.lastHeroPos.y.toFixed(3), +this.lastHeroPos.z.toFixed(3)],
      bossPos: [+this.lastBossPos.x.toFixed(3), +this.lastBossPos.y.toFixed(3), +this.lastBossPos.z.toFixed(3)],
      heroBossTorsoDist,
      heroMaxSeamCm: this.active ? heroMaxSeamCm : this.maxHeroSeamCmDuringShift,
      bossMaxSeamCm: this.active ? bossMaxSeamCm : this.maxBossSeamCmDuringShift,
      stationaryFloatingNow,
      maxStationaryFloatObserved: this.maxStationaryFloatObserved,
      activeFallingCount: activeFalling.length,
      qtePrompts: [] as Array<{ id: string; at: number }>,
    };
  }

  dispose() {
    this.clearShiftFx();
    unregisterPostDofLayer(this.shiftBoltHalo.mesh);
    unregisterPostDofLayer(this.shiftBoltCore.mesh);
    unregisterPostDofLayer(this.shiftRainBatch.mesh);
    if (this.cloudBackdropMesh) unregisterPostDofLayer(this.cloudBackdropMesh);
    this.shiftBoltHalo.dispose();
    this.shiftBoltCore.dispose();
    this.shiftRainBatch.dispose();
    this.herdScorchBatch.dispose();
    this.cloudBackdropTex?.dispose();
    this.cloudBackdropTex = null;
    this.cloudBackdropMesh = null;
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.ascentGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.fractureSlabs = [];
    this.gravityDebris = [];
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
