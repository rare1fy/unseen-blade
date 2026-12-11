// 28i · 破庙 · 石雷 转阶段（9.0 秒一镜到底四段连续运镜，全自动只看，零硬切）：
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
import { LightningRibbonBatch, buildJaggedBoltSegs, type LightningSystem } from './elementFx';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import {
  buildContinuousTempleChaseWorld,
  P2_TEMPLE_OFFSET_Y,
  P2_TEMPLE_OFFSET_Z,
  P2_TEMPLE_CLIFF_LAYOUT,
  type ContinuousTempleWorld,
} from './templeChaseStages';
import {
  buildSpiralDebrisPlatform,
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

interface SteppingChunkSpec {
  mesh: THREE.Group;
  x: number;
  z: number;
  y0: number;
  releaseT: number;
  kickT: number;
  vy0: number;
  g: number;
  kickVy: number;
  vxPost: number;
  vzPost: number;
  rotVel: [number, number, number];
  kickBurstDone: boolean;
  lastY: number;
  lastVy: number;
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

function evalSteppingChunk(sc: SteppingChunkSpec, t: number): { visible: boolean; x: number; y: number; z: number; vy: number; rx: number; ry: number; rz: number } {
  if (t < sc.releaseT) {
    return { visible: false, x: sc.x, y: sc.y0, z: sc.z, vy: 0, rx: 0, ry: 0, rz: 0 };
  }
  const age = t - sc.releaseT;
  let y = sc.y0 + sc.vy0 * age - 0.5 * sc.g * age * age;
  let vy = sc.vy0 - sc.g * age;
  let x = sc.x;
  let z = sc.z;
  let rx = 0.05 * age;
  let ry = 0.08 * age;
  let rz = -0.06 * age;
  if (t > sc.kickT) {
    const ka = t - sc.kickT;
    y += sc.kickVy * ka;
    vy += sc.kickVy;
    x += sc.vxPost * ka;
    z += sc.vzPost * ka;
    rx += sc.rotVel[0] * ka;
    ry += sc.rotVel[1] * ka;
    rz += sc.rotVel[2] * ka;
  }
  const visible = y > -44.0;
  return { visible, x, y, z, vy, rx, ry, rz };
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
  readonly group = new THREE.Group();
  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  chosenBranch: TempleBranchChoice = 'left';

  private chaseWorld: ContinuousTempleWorld | null = null;
  private ascentGroup = new THREE.Group();
  // 28c: 零稳稳悬空浮台！只有崩裂下落的3块踩脚碎石 + 沿岩柱/台沿重力下坠的建筑与土石碎块（全程 vy < 0 加速下坠直至出画）
  private steppingChunks: SteppingChunkSpec[] = [];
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
    this.group.add(this.shiftBoltHalo.mesh, this.shiftBoltCore.mesh, this.shiftRainBatch.mesh);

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

    // 28k: 2 块比刘白更大的崩裂下落大石块（紧邻院子边缘崩裂处，vy < -1.6 严格重力下坠，落脚高度与起跳平滑衔接零瞬移）
    const stepDefs: ReadonlyArray<{
      kind: 'slab' | 'pavilion' | 'roof';
      x: number; z: number; y0: number;
      releaseT: number; kickT: number; vy0: number; g: number;
      kickVy: number; vxPost: number; vzPost: number;
      rotVel: [number, number, number]; scale: number;
    }> = [
      { kind: 'slab',     x: 13.0, z: 4.4, y0: 1.45, releaseT: 4.28, kickT: 4.96, vy0: -1.6, g: 6.8, kickVy: -6.4, vxPost: 1.6, vzPost: 1.2, rotVel: [ 0.65,  0.40,  0.85], scale: 1.38 },
      { kind: 'pavilion', x:  9.8, z: 3.0, y0: 2.05, releaseT: 5.04, kickT: 5.84, vy0: -1.6, g: 6.8, kickVy: -6.8, vxPost: 1.4, vzPost: 1.0, rotVel: [-0.60,  0.48,  0.90], scale: 1.32 },
    ];
    for (let i = 0; i < stepDefs.length; i++) {
      const sd = stepDefs[i];
      const mesh = buildSpiralDebrisPlatform(sd.kind, 20 + i);
      mesh.scale.setScalar(sd.scale);
      mesh.visible = false;
      this.ascentGroup.add(mesh);
      this.steppingChunks.push({
        mesh,
        x: sd.x, z: sd.z, y0: sd.y0,
        releaseT: sd.releaseT, kickT: sd.kickT,
        vy0: sd.vy0, g: sd.g, kickVy: sd.kickVy,
        vxPost: sd.vxPost, vzPost: sd.vzPost,
        rotVel: sd.rotVel, kickBurstDone: false,
        lastY: sd.y0, lastVy: 0,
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

  /**
   * 28l: 按刘白与石雷的真实落点动态求解第④段院外侧俯机位：
   *   - 画面上半部：刘白与石雷都在画框内、互不遮挡、不被汉阙/钟亭/石灯挡住，剪影清晰；
   *   - 画面下半部：越过院子边缘看到陡峭岩柱侧面一路落入深处，以及下方持续缩小的燃烧破庙火海。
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
          if (this.segmentHitsProp(cx, cy, cz, tx, ty, tz, p.x, p.z, p.hx + 0.14, p.hz + 0.14, p.maxY + 0.12)) {
            hit = true;
            break;
          }
        }
        if (hit) blocked++;
      }
      return blocked;
    };

    const fovRad = (58 * Math.PI) / 180;
    const tanHalfV = Math.tan(fovRad * 0.5);
    const tanHalfH = tanHalfV * (16 / 9);

    let bestScore = -1e9;
    let bestCam: [number, number, number] = [s * 21.8, 7.6, 5.2];

    // 28l: 在院子同侧外沿的高侧俯机位网格搜索：
    // 高于汉阙/钟亭顶（y≈7.4..10.6m）且位于院侧外沿（ax=20.5..23.5, cz=2.8..7.6），
    // 确保：(1) 刘白与石雷全程无遮挡稳居画面上半部；(2) 避开南侧拐角厚岩檐，视线直落竖直岩柱与下方燃烧破庙主殿火海！
    for (const ax of [20.2, 21.6, 23.0]) {
      for (const cz of [2.4, 4.0, 5.6, 7.2, 8.8]) {
        const cx = s * ax;
        const cy = 7.8;
        const dH = Math.hypot(hlx - cx, hlz - cz);
        const dB = Math.hypot(bfx - cx, bfz - cz);
        if (dH < 10.5 || dB < 12.5 || dH > 24.0 || dB > 29.5) continue;

        const cB3: [number, number, number] = [lerp(s * 16.2, cx, 0.72), 5.3, lerp(11.2, cz + 1.4, 0.72)];
        const cK1: [number, number, number] = [cx, cy - 0.3, cz + 0.5];
        const cK2: [number, number, number] = [cx + s * 1.1, cy + 2.0, cz - 0.4];
        const cK3: [number, number, number] = [cx - s * 2.8, cy + 3.8, cz + 3.8];

        let hBlock = 0;
        let bBlock = 0;
        for (const pt of [cB3, cK1, cK2, cK3]) {
          hBlock += countBlocked(pt[0], pt[1], pt[2], hlx, hlz);
          bBlock += countBlocked(pt[0], pt[1], pt[2], bfx, bfz);
        }

        const azH = Math.atan2(hlx - cx, hlz - cz);
        const azB = Math.atan2(bfx - cx, bfz - cz);
        const azSep = Math.abs(wrapAngle(azB - azH));

        let score = 0;
        score -= (hBlock * 140 + bBlock * 140);
        if (azSep < 0.12) score -= (0.12 - azSep) * 320;
        else if (azSep <= 0.62) score += 34 - Math.abs(azSep - 0.30) * 32;
        else score -= (azSep - 0.62) * 90;
        score -= Math.abs(dH - 15.0) * 2.0;
        score -= Math.abs(dB - 22.0) * 1.2;
        score += (ax - 19.5) * 4.0;
        score -= Math.abs(cz - 5.2) * 3.5;

        if (score > bestScore) {
          bestScore = score;
          bestCam = [cx, cy, cz];
        }
      }
    }

    // 给定高侧俯机位，解析计算瞄点：
    //   - 令刘白与石雷头顶落在 ndcY ≈ +0.66..+0.72（上半区清晰可辨、顶边留足暗夜雨空呼吸感，0 遮挡）；
    //   - 相机向下大俯角（-32° .. -44°），让画面下 60% 敞开给陡直岩柱与下方燃烧破庙 2 秒内从 ~40% 缩至 <10%！
    const computeLook = (cam: [number, number, number], pitchExtra: number, abyssBias: number): [number, number, number] => {
      const [cx, cy, cz] = cam;
      const dH = Math.hypot(hlx - cx, hlz - cz);
      const dB = Math.hypot(bfx - cx, bfz - cz);
      const azH = Math.atan2(hlx - cx, hlz - cz);
      const azB = Math.atan2(bfx - cx, bfz - cz);
      const azMid = wrapAngle(azH + wrapAngle(azB - azH) * 0.5);
      const azSpread = Math.abs(wrapAngle(azB - azH)) * 0.5;
      // 水平朝向往北侧燃烧大殿与开阔深渊偏转，同时保证两人都稳在 |ndcX| <= 0.62 内（不贴画面边）
      const maxOffsetFromCenter = Math.max(0.06, Math.atan(0.60 * tanHalfH) - azSpread);
      const shiftAz = -s * Math.min(maxOffsetFromCenter, abyssBias);
      const azLook = wrapAngle(azMid + shiftAz);

      const elHTop = Math.atan2(2.05 - cy, dH);
      const elBTop = Math.atan2(2.22 - cy, dB);
      const maxHeadEl = Math.max(elHTop, elBTop);
      // 头顶位于 +0.68 * tanHalfV (~20.5° above camera axis) -> pitch = maxHeadEl - 0.358 + pitchExtra
      const targetPitch = Math.max(-0.76, Math.min(-0.34, maxHeadEl - 0.36 + pitchExtra));

      const distLook = 26.0;
      const cosP = Math.cos(targetPitch);
      return [
        cx + Math.sin(azLook) * cosP * distLook,
        cy + Math.sin(targetPitch) * distLook,
        cz + Math.cos(azLook) * cosP * distLook,
      ];
    };

    const [bx, by, bz] = bestCam;
    const b3EndBase: [number, number, number] = [lerp(s * 16.2, bx, 0.72), 5.3, lerp(11.2, bz + 1.4, 0.72)];
    const k1Base: [number, number, number] = [bx, by - 0.3, bz + 0.5];
    const k2Base: [number, number, number] = [bx + s * 1.1, by + 2.0, bz - 0.4];
    const k3Base: [number, number, number] = [bx - s * 2.8, by + 3.8, bz + 3.8];

    return {
      b3EndBase,
      b3EndLook: computeLook(b3EndBase, 0.04, 0.22),
      k1Base,
      k1Look: computeLook(k1Base, -0.02, 0.30),
      k2Base,
      k2Look: computeLook(k2Base, -0.05, 0.34),
      k3Base,
      k3Look: computeLook(k3Base, 0.02, 0.20),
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
      // ① 雷劈殿 (0.0 – 2.2s): 迅速平滑升高拉远成斜俯大全景，整座大殿（两半屋顶、屋脊、三道雷落点）完整落在上三分之一，院内刘白与石雷清晰可见！
      {
        t: 0.50,
        base: [s * 1.0, 18.4, 26.8],
        look: [0.0, 3.8, -7.8],
        fov: 52,
        lens: { aperture: 0, halation: 0.20, anamorphic: 0.07, grain: 0.05, vignette: 0.12, letterbox: 0.06 },
      },
      {
        t: T_BEAT1_END,
        base: [s * 2.0, 18.8, 26.6],
        look: [0.0, 3.0, -6.4],
        fov: 52,
        lens: { aperture: 0, halation: 0.18, anamorphic: 0.06, grain: 0.05, vignette: 0.12, letterbox: 0.06 },
      },
      // ② 地裂 (2.2 – 4.2s): 大全景缓缓推近并从 3.05s 起平滑沉降至院外废墟地面（1.15s 长缓弧，对准刘白奔赴的边缘！）
      {
        t: 3.05,
        base: [s * 6.8, 14.0, 21.8],
        look: [s * 2.4, 0.8, -1.8],
        fov: 50,
        lens: { aperture: 0, halation: 0.16, anamorphic: 0.06, grain: 0.05, vignette: 0.11, letterbox: 0.06 },
      },
      {
        t: 3.55,
        base: [s * 13.4, 5.8, 16.0],
        look: [s * 8.2, 1.65, 2.6],
        fov: 53,
        lens: { aperture: 0, halation: 0.15, anamorphic: 0.05, grain: 0.05, vignette: 0.10, letterbox: 0.06 },
      },
      {
        t: 3.92,
        base: [s * 14.2, 3.2, 13.2],
        look: [s * 9.2, 1.90, 3.2],
        fov: 53.5,
        lens: { aperture: 0, halation: 0.145, anamorphic: 0.05, grain: 0.05, vignette: 0.09, letterbox: 0.055 },
      },
      // ③ 顶起 (4.2 – 6.6s): 前半段地面低机位仰拍（废墟地面全程可见，刘白踩碎石两连跳、石雷举戟召雷均入画），
      // 5.4s 起顺势沿岩柱外侧平滑爬升，避免院沿长时间遮死石雷并丝滑衔接到第④段院外侧俯机位！
      {
        t: T_BEAT2_END,
        base: [s * 14.4, gCamY(T_BEAT2_END), 11.8],
        look: [s * 9.2, gLookY(T_BEAT2_END, 2.1), 3.2],
        fov: 54,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 4.60,
        base: [s * 14.4, gCamY(4.60), 11.8],
        look: [s * 9.6, gLookY(4.60, 2.5), 3.3],
        fov: 54,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 5.00,
        base: [s * 14.4, gCamY(5.00), 11.8],
        look: [s * 8.6, gLookY(5.00, 3.2), 2.8],
        fov: 54,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 5.40,
        base: [s * 14.8, Math.max(-0.55, gCamY(5.40) + 0.9), 12.0],
        look: [lerp(s * 8.0, bfx, 0.25), 0.15, lerp(2.8, bfz, 0.22)],
        fov: 55,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 5.85,
        base: [s * 15.4, 0.35, 12.2],
        look: [lerp(hlx, bfx, 0.38), -0.85, lerp(hlz, bfz, 0.35)],
        fov: 55,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 6.25,
        base: [lerp(s * 15.6, b4.b3EndBase[0], 0.55), 2.15, lerp(12.2, b4.b3EndBase[2], 0.55)],
        look: [lerp(hlx, bfx, 0.42), -1.85, lerp(hlz, bfz, 0.40)],
        fov: 56,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: T_BEAT3_END,
        base: b4.b3EndBase,
        look: b4.b3EndLook,
        fov: 57,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.05, vignette: 0.08, letterbox: 0.05 },
      },
      // ④ 穿云 (6.6 – 9.0s): 28l 双主角 + 越升越高高侧俯机位——
      // 上半部刘白与石雷在院内对峙、双剪影全程无遮挡清晰可读；下半部岩柱直落深渊、下方燃烧破庙 2 秒内清晰缩小，
      // 真实体积云从镜头与地面之间擦过并在脚下合上，最后平滑落成二阶段俯视战斗机位！
      {
        t: 7.05,
        base: b4.k1Base,
        look: b4.k1Look,
        fov: 58,
        lens: { aperture: 0, halation: 0.14, anamorphic: 0.05, grain: 0.04, vignette: 0.08, letterbox: 0.05 },
      },
      {
        t: 7.65,
        base: b4.k2Base,
        look: b4.k2Look,
        fov: 58,
        lens: { aperture: 0, halation: 0.13, anamorphic: 0.04, grain: 0.04, vignette: 0.07, letterbox: 0.04 },
      },
      {
        t: 8.22,
        base: b4.k3Base,
        look: b4.k3Look,
        fov: 55,
        lens: { aperture: 0, halation: 0.10, anamorphic: 0.03, grain: 0.03, vignette: 0.05, letterbox: 0.03 },
      },
      {
        t: 8.60,
        base: [hlx + s * 4.2, 11.4, hlz + 11.6],
        look: [lerp(hlx, bfx, 0.25), 0.3, lerp(hlz, bfz, 0.25) - 0.8],
        fov: 46,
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

  start(_qteMode: SetpieceQteMode = null) {
    if (this.active || this.shifted) return;
    this.ensureWorldBuilt();
    this.active = true;
    this.shiftT = 0;
    const now0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.shiftWallStartMs = now0;
    this.lastStepWallMs = now0;
    this.shiftWallElapsedSec = 0;
    this.watchdogTriggered = false;
    this.canUserSkip = hasSeenTempleShift();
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
      if (d0 > 0.14) {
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
    this.heroRimPos.set(s * 10.4, 0, 3.6);

    // 计算安全的第③段落地点（直接作为二阶段站位，第④段零额外平移！）与石雷稳立位
    const staticObs = getCourtyardNavObstacles();
    const [hlx, hlz] = pushOutOfObstacles(s * 6.8, 3.4, staticObs, 0.35);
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
      const bossGoalRawZ = Math.max(-2.2, Math.min(2.0, this.bossStartPos.z * 0.30 + 0.6));
      const bossObs = [...staticObs, { x: hlx, z: hlz, r: 5.0 }];
      const [bfx, bfz] = pushOutOfObstacles(bossGoalRawX, bossGoalRawZ, bossObs, 0.38);
      this.bossFinalPos.set(bfx, 0, bfz);
      this.bossWalkPath = planShiftPath(this.bossStartPos.x, this.bossStartPos.z, bfx, bfz, staticObs);
      this.bossWalkStartT = 2.45;
      const walkDur = Math.max(0.75, Math.min(1.65, this.bossWalkPath.totalLen / 3.1));
      this.bossWalkEndT = this.bossWalkStartT + walkDur;
    }

    // 规划刘白从真实战位跑到边缘起跳点的无障碍路径，自动计算自然起跑时机（不早于 1.68s，确保 Beat ① 原地稳身挡雷光）
    const heroNavObs = [...staticObs, { x: this.bossFinalPos.x, z: this.bossFinalPos.z, r: 1.35 }];
    this.heroRunPath = planShiftPath(
      this.heroStartPos.x,
      this.heroStartPos.z,
      this.heroRimPos.x,
      this.heroRimPos.z,
      heroNavObs,
    );
    this.heroRunEndT = 3.90;
    const idealRunDur = Math.max(0.65, Math.min(2.22, this.heroRunPath.totalLen / 5.2));
    this.heroRunStartT = this.heroRunPath.totalLen > 0.35 ? Math.max(1.68, this.heroRunEndT - idealRunDur) : this.heroRunEndT;

    this.lastHeroPos.set(this.heroStartPos.x, this.heroStartY, this.heroStartPos.z);
    this.lastBossPos.copy(this.bossStartPos);
    this.heroLandDustDone = false;

    for (const sc of this.steppingChunks) {
      sc.kickBurstDone = false;
      sc.mesh.visible = false;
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

  /** 按 shiftSide 镜像评估踩脚碎石的世界坐标与下坠速度（保证左右起跳侧均守物理）。 */
  private evalSideChunk(sc: SteppingChunkSpec, t: number) {
    const st = evalSteppingChunk(sc, t);
    const s = this.shiftSide;
    return {
      ...st,
      x: st.x * s,
      rz: st.rz * s,
    };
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

  /** 28c/28i/28j: 步进所有崩裂踩脚碎石与岩柱/台沿碎块（全部严格受重力加速下落至废墟地面或黑裂缝深处消失，0 悬空静止！）。 */
  private stepGravityChunks(t: number, allowFx: boolean, riseDist: number) {
    let stationaryCount = 0;
    const groundY = -riseDist;
    const pitCutY = Math.min(-44.0, groundY - 4.0);
    for (const sc of this.steppingChunks) {
      const st = this.evalSideChunk(sc, t);
      const vis = st.visible && st.y > groundY - 3.6;
      sc.mesh.visible = vis;
      sc.lastY = st.y;
      sc.lastVy = st.vy;
      if (vis) {
        sc.mesh.position.set(st.x, st.y, st.z);
        sc.mesh.rotation.set(st.rx, st.ry, st.rz);
        if (Math.abs(st.vy) < 0.5) stationaryCount++;
      }
      if (allowFx && !sc.kickBurstDone && t >= sc.kickT) {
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
      : t < 7.45
        ? smooth((t - T_LIFTOFF) / 1.35)
        : 1.0 - smooth((t - 7.45) / (8.34 - 7.45));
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
    let heroPoseKind: 'poise' | 'brace' | 'run' | 'leap' = 'poise';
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

    let bossPoseKind: 'summon' | 'stagger' | 'walk' = 'summon';
    let bossPoseU = clamp01(t / T2_SHIFT_DUR);
    let bossWalkSpeed = 0;
    let bossWalkFwdX = 0;
    let bossWalkFwdZ = 1;
    let bossHipDrop = 0.06;
    let bossSwayRoll = 0;
    let bossTargetYaw = this.bossCurYaw;
    let bossMaxTurnRate = 3.8;

    // 统一计算石雷位置（若在安全区则全程原地不动；若需入中腹则在 Beat ② 实步走入，绝不漂移滑步）
    if (this.bossWalkPath.totalLen > 0.35 && t >= this.bossWalkStartT && t <= this.bossWalkEndT) {
      const wr = evalTrapezoidRun(t, this.bossWalkStartT, this.bossWalkEndT, this.bossWalkPath.totalLen, 0.20, 0.20);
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

    // 统一计算刘白在 0.00..9.00s 的物理位移（原地挡雷 → 实步跑向边缘 → 下蹲起跳踩两块下落碎石 → 落地缓冲 → 原地对峙入二阶段）
    const hallYawFrom = (x: number, z: number) => Math.atan2(0 - x, -14.2 - z);
    const runStartSample = sampleShiftPath(this.heroRunPath, 0);
    const runStartYaw = Math.atan2(runStartSample.tx, runStartSample.tz);
    const c1 = this.evalSideChunk(this.steppingChunks[0], t);
    const c2 = this.evalSideChunk(this.steppingChunks[1], t);
    const c1Land = this.evalSideChunk(this.steppingChunks[0], 4.48);
    const c1Kick = this.evalSideChunk(this.steppingChunks[0], 4.96);
    const c2Land = this.evalSideChunk(this.steppingChunks[1], 5.42);
    const c2Kick = this.evalSideChunk(this.steppingChunks[1], 5.84);
    const rimX = this.heroRimPos.x;
    const rimZ = this.heroRimPos.z;
    const landX = this.heroLandPos.x;
    const landZ = this.heroLandPos.z;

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
        heroHipDrop = 0.14 + 0.07 * flashS;
        heroSwayPitch = 0.04 * flashS;
        heroSwayRoll = t >= T_BEAT1_END ? Math.sin(t * 11) * 0.07 : 0;
      }
    } else if (t < this.heroRunEndT) {
      // 真实步幅跑向边缘起跳点（零滑步、朝向严格对准跑动方向）
      const run = evalTrapezoidRun(t, this.heroRunStartT, this.heroRunEndT, this.heroRunPath.totalLen, 0.16, 0.14);
      const sp = sampleShiftPath(this.heroRunPath, run.dist);
      this.lastHeroPos.set(sp.x, 0, sp.z);
      heroRunSpeed = run.speed;
      heroRunFwdX = sp.tx;
      heroRunFwdZ = sp.tz;
      heroTargetYaw = Math.atan2(sp.tx, sp.tz);
      heroMaxTurnRate = 11.0;
      heroPoseKind = 'run';
      heroPoseU = run.u;
    } else if (t < 4.04) {
      // 3.90..4.04s：边缘起跳前深屈膝蓄力，双脚锁死地面，朝向第一块下落碎石
      const cu = clamp01((t - this.heroRunEndT) / (4.04 - this.heroRunEndT));
      this.lastHeroPos.set(rimX, 0, rimZ);
      heroTargetYaw = Math.atan2(c1Land.x - rimX, c1Land.z - rimZ);
      heroMaxTurnRate = 8.5;
      heroPoseKind = 'poise';
      heroPoseU = 0.6 + 0.4 * cu;
      heroHipDrop = lerp(0.12, 0.26, cu);
    } else if (t < 4.48) {
      // 4.04..4.48s：起跳跃向第一块正在下落的大石块（抛物线弧线 + 脚先着地）
      const lu = clamp01((t - 4.04) / 0.44);
      const arc = 4 * 1.05 * lu * (1 - lu);
      this.lastHeroPos.set(lerp(rimX, c1Land.x, lu), lerp(0.0, c1Land.y, lu) + arc, lerp(rimZ, c1Land.z, lu));
      heroTargetYaw = Math.atan2(c1Land.x - rimX, c1Land.z - rimZ);
      heroMaxTurnRate = 9.0;
      heroPoseKind = 'leap';
      heroPoseU = lu;
      heroAirborne = true;
    } else if (t < 4.96) {
      // 4.48..4.96s：踏在正在下坠的大石块 #1 上屈膝缓冲并转身蓄力（石块 vx=vz=0, vy<-2.9 -> 零水平滑步）
      const cu = clamp01((t - 4.48) / 0.48);
      this.lastHeroPos.set(c1.x, c1.y, c1.z);
      heroTargetYaw = Math.atan2(c2Land.x - c1.x, c2Land.z - c1.z);
      heroMaxTurnRate = 6.5;
      heroPoseKind = 'poise';
      heroPoseU = 0.7;
      heroHipDrop = cu < 0.35 ? lerp(0.08, 0.26, cu / 0.35) : lerp(0.26, 0.22, (cu - 0.35) / 0.65);
    } else if (t < 5.42) {
      // 4.96..5.42s：第一跃（高弧度腾空跃向下落石块 #2）
      const lu = clamp01((t - 4.96) / 0.46);
      const arc = 4 * 1.85 * lu * (1 - lu);
      this.lastHeroPos.set(lerp(c1Kick.x, c2Land.x, lu), lerp(c1Kick.y, c2Land.y, lu) + arc, lerp(c1Kick.z, c2Land.z, lu));
      heroTargetYaw = Math.atan2(c2Land.x - c1Kick.x, c2Land.z - c1Kick.z);
      heroMaxTurnRate = 9.0;
      heroPoseKind = 'leap';
      heroPoseU = lu;
      heroAirborne = true;
    } else if (t < 5.84) {
      // 5.42..5.84s：稳踏下落石块 #2 屈膝缓冲并蓄力对准院子落点
      const cu = clamp01((t - 5.42) / 0.42);
      this.lastHeroPos.set(c2.x, c2.y, c2.z);
      heroTargetYaw = Math.atan2(landX - c2.x, landZ - c2.z);
      heroMaxTurnRate = 6.5;
      heroPoseKind = 'poise';
      heroPoseU = 0.75;
      heroHipDrop = cu < 0.35 ? lerp(0.08, 0.26, cu / 0.35) : lerp(0.26, 0.22, (cu - 0.35) / 0.65);
    } else if (t < 6.32) {
      // 5.84..6.32s：第二跃（高跃过崖沿落回正在上升的院子，脚先着地）
      const lu = clamp01((t - 5.84) / 0.48);
      const arc = 4 * 2.05 * lu * (1 - lu);
      this.lastHeroPos.set(lerp(c2Kick.x, landX, lu), lerp(c2Kick.y, 0.0, lu) + arc, lerp(c2Kick.z, landZ, lu));
      heroTargetYaw = Math.atan2(landX - c2Kick.x, landZ - c2Kick.z);
      heroMaxTurnRate = 9.0;
      heroPoseKind = 'leap';
      heroPoseU = lu;
      heroAirborne = true;
    } else {
      // 6.32..9.00s：落在 heroLandPos 屈膝吸震起尘，随后原地对峙石雷直至无缝进入二阶段（零滑步、零平移！）
      this.lastHeroPos.set(landX, 0, landZ);
      if (!this.heroLandDustDone && this.frozenShiftT == null) {
        this.heroLandDustDone = true;
        fxSmoke(V3(landX, 0.16, landZ), 0x766c5e, 5, { r: 0.65, spd: 1.8, up: 0.5, s: 0.42, life: 0.62 });
        fxChips(V3(landX, 0.12, landZ), [HC.slab, HC.stoneD, 0x4c3a2b], 6, { speed: 3.2, up: 1.5, size: 0.08 });
      }
      const landAge = t - 6.32;
      heroTargetYaw = Math.atan2(this.lastBossPos.x - landX, this.lastBossPos.z - landZ);
      heroMaxTurnRate = 4.5;
      heroPoseKind = 'poise';
      heroPoseU = smooth(landAge / 0.85);
      // 6.32..6.72s 真实深屈膝缓冲，随后回升至待战立姿
      heroHipDrop = landAge < 0.14
        ? lerp(0.10, 0.27, landAge / 0.14)
        : landAge < 0.48
          ? lerp(0.27, 0.10, smooth((landAge - 0.14) / 0.34))
          : 0.10;
    }

    // 石雷朝向与上身动作（非走动时原地稳身/召雷）
    if (bossPoseKind !== 'walk') {
      const wantWalkPreTurn = this.bossWalkPath.totalLen > 0.35 && t >= this.bossWalkStartT - 0.28 && t < this.bossWalkStartT;
      if (wantWalkPreTurn) {
        const bp0s = sampleShiftPath(this.bossWalkPath, 0);
        bossTargetYaw = Math.atan2(bp0s.tx, bp0s.tz);
        bossMaxTurnRate = 6.0;
      } else {
        bossTargetYaw = Math.atan2(this.lastHeroPos.x - this.lastBossPos.x, this.lastHeroPos.z - this.lastBossPos.z);
        bossMaxTurnRate = 3.2;
      }
      if (t >= T_BEAT1_END && t < 3.45) {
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

    // 大殿劈裂进度 (Beat ①: 0.48..2.12s) & 回廊塌落进度 (Beat ②: 2.65..3.78s) & 边界地裂进度 (Beat ②: 2.20..3.65s)
    const hallCollapseT = clamp01((t - T_HALL_SPLIT) / (2.12 - T_HALL_SPLIT));
    const crackProgress = clamp01((t - T_BEAT1_END) / (3.65 - T_BEAT1_END));
    const cloisterCollapseT = clamp01((t - 2.65) / (3.78 - 2.65));

    this.shiftBoltHalo.reset();
    this.shiftBoltCore.reset();
    this.shiftRainBatch.reset();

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
      const f1 = flashPulse(4.45, 0.34);
      const f2 = flashPulse(5.38, 0.34);
      const f3 = flashPulse(6.26, 0.34);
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

      if (!this.firedJumpFlash1 && t >= 4.45) {
        this.firedJumpFlash1 = true;
        this.volClouds.flashAt(s * 5.0, 22.0, -24.0, 0.45, 36.0, 0.36);
        cue('spThunderFar', 0.72, 0);
      }
      if (!this.firedJumpFlash2 && t >= 5.38) {
        this.firedJumpFlash2 = true;
        this.volClouds.flashAt(s * 2.0, 20.0, -24.0, 0.48, 36.0, 0.36);
        cue('spThunderMid', 0.78, 1);
      }
      if (!this.firedJumpFlash3 && t >= 6.26) {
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

    this.shiftBoltHalo.commit();
    this.shiftBoltCore.commit();
    this.shiftRainBatch.commit();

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
        if (heroPoseKind === 'leap') {
          sampleCineTrack(ha, HERO_LEAP_POSE, clamp01(heroPoseU), this.heroWork);
        } else if (heroPoseKind === 'brace') {
          sampleCineTrack(ha, HERO_BRACE_TRACK, clamp01(heroPoseU), this.heroWork);
        } else {
          sampleCineTrack(ha, HERO_POISE_TRACK, clamp01(heroPoseU), this.heroWork);
        }
        // 朝向已由 approachAngle 精确限速控制，不交给 CineActorController 内部 yaw 混合（杜绝跑→停切轨时回弹 32°！）
        this.heroWork.yaw = Number.NaN;
        applyBreathOverlay(this.heroWork, t, { amp: heroAirborne ? 0.25 : 0.55, sway: 0 });
        const poseTag = heroPoseKind === 'leap' ? 'shift_leap' : heroPoseKind === 'brace' ? 'shift_brace' : 'shift_poise';
        this.heroCtrl.apply(ha, poseTag, this.heroWork, t, {
          blendDur: t < 0.20 ? 0.15 : 0.10,
          exitWeight,
          instant: this.frozenShiftT !== null,
          clothEnv: { wind: V3(1.8, -3.2, 2.8), updraft: t >= T_BEAT2_END && t < T_CLIFF_ARRIVE ? 3.8 : 0.9, airborne: heroAirborne, gustAmp: 2.2 },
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
            pivotTriggerDist: t > 6.45 ? 0.18 : 0.34,
            weight: exitWeight,
            neutralFeet: t >= 6.80,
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
      } else {
        if (bossPoseKind === 'stagger') {
          sampleCineTrack(ba, SHILEI_STAGGER_TRACK, clamp01(bossPoseU), this.bossWork);
        } else {
          sampleCineTrack(ba, SHILEI_SUMMON_TRACK, clamp01(bossPoseU), this.bossWork);
        }
        this.bossWork.yaw = Number.NaN;
        applyBreathOverlay(this.bossWork, t + 0.3, { amp: 0.45, sway: 0 });
        this.bossCtrl.apply(ba, bossPoseKind === 'stagger' ? 'shift_boss_stagger' : 'shift_summon', this.bossWork, t, {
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
      if (qteInput?.skipHeld && this.canUserSkip && this.shiftT >= 0.25) {
        this.skip();
        return true;
      }
      if (this.shiftWallStartMs > 0) {
        this.shiftWallElapsedSec = (nowMs - this.shiftWallStartMs) / 1000;
      }
      if (this.shiftWallElapsedSec >= T2_SHIFT_WATCHDOG_SEC) {
        console.warn(
          `[TempleT2Runner] Shift exceeded ${T2_SHIFT_WATCHDOG_SEC}s watchdog (shiftT=${this.shiftT.toFixed(2)}s, wall=${this.shiftWallElapsedSec.toFixed(2)}s); forcing finishClean.`,
        );
        this.watchdogTriggered = true;
        this.finishClean(false);
        return true;
      }
      const prevT = this.shiftT;
      if (baseDt > 0) {
        const nextT = this.shiftWallStartMs > 0
          ? Math.max(prevT + baseDt, Math.min(T2_SHIFT_DUR, this.shiftWallElapsedSec))
          : prevT + baseDt;
        simDt = Math.max(baseDt, nextT - prevT);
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
    if (!skipped) {
      markTempleShiftSeen();
    }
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
        // 第②段：地裂剧烈晃动（配合人物踉跄）
        const u2 = (ct - T_BEAT1_END) / (T_BEAT2_END - T_BEAT1_END);
        const vib = 0.14 * (0.55 + 0.45 * Math.sin(u2 * Math.PI));
        cam.base.x += Math.sin(ct * 44) * vib;
        cam.base.y += Math.cos(ct * 51) * vib * 0.85;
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
      ...this.steppingChunks.filter(c => c.mesh.visible).map(c => ({ y: +c.lastY.toFixed(2), vy: +c.lastVy.toFixed(2) })),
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
    this.steppingChunks = [];
    this.gravityDebris = [];
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
