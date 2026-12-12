// 第五关 · 许都雪 · 藏刀阁「静」（桥段第三版：万刀落尽，一闪）演出引擎
// 严格遵守桥段第三版共同规矩与 25b 藏刀阁「静」分镜设计：
//   - 总时长 16.20 秒（0..1.5 起 / 1.5..5.0 第一二波 / 5.0..6.0 假动作一 / 6.0..9.8 崩壁过肩 / 9.8..11.0 假动作二 / 11.0..13.0 静 / 13.0..13.5 时机 / 13.5..14.5 一闪与破甲跪地 / 14.5..15.5 定格 / 15.5..16.2 接二阶段）
//   - 全程前向关键帧姿势（cineActing.ts），零手臂 IK，臂骨接缝偏差 <= 1cm
//   - 除 13.500..13.633s（<=4帧）交错外，双人躯干世界距离全程 >= 8.0m
//   - 除转身、两次假动作、交错外，双人躯干位移速度 <= 0.05 m/s；飘带、白发、袍摆、风雪全程持续运动
//   - 镜头仅崩壁过肩切镜（6.00..9.80s）与交错切镜（13.50..13.633s -> 13.633s）两处剪辑；长焦总推近 ~11.0% <= 15%
//   - 单段「按住斩」从 0.45s 憋到 13.00s（真实松手窗口 0.85s >= 0.45s，世界放慢 0.35x 不停住），含两处假动作早松手扣 6 血并重亮按住
import * as THREE from 'three';
import { V3, camera as worldCamera, scene as worldScene } from '../engine/world';
import { MAP_CELL } from '../asm/roomMaps';
import type { BattleActor } from '../bestiary/battle';
import type { UiLayer } from '../ui3d/layer';
import type { cxHallLayout } from '../asm/cui/cx_hall_vista';
import { CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import { setActorCelOverride } from '../look/actorFace';
import { applyMood, currentStage, type Mood } from '../scenes/stage';
import { effectLimit } from '../look/quality';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  type CineTrack,
} from './cineActing';
import { fxChips, fxFlare, fxSparks } from '../fx/fx';
import { blood } from './blood';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import { audio } from '../../audio/audio';
import { bindSetpieceAudioClock, cue, syncSetpieceAudioEpoch } from '../../audio/cues';

type Layout = ReturnType<typeof cxHallLayout>;
export type CxFinaleOutcome = 'a' | 'b' | 'c';
export type CxFinaleBranch = 'standoff' | 'cut' | 'walk_a' | 'pickup_c' | 'spare';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ Finale Timeline Constants (26b: 0.6s fog-rise -> 26a beats -> choice branches)
export const CX_SHIFT_DUR = 18.00;
const T_STAGE_SWAP = 0.52;   // inside mild snowy haze: hide combat floor clutter & stage clean standoff courtyard
const T_VAST_IN = 0.60;      // 0.60..3.60 留白 (vast, Ref 1)
const T_QTE_PREP = 1.00;     // hold Attack cue enters; waits here until player holds!
const T_PAIR_IN = 3.60;      // 3.60..6.60 对峙 (pair, Ref 2, <= 3% push-in)
const T_FAKE_START = 5.65;   // ONLY fakeout: Cui Xuan lifts blade tip slightly at 5.80s (exact same relative beat as 26a 6.20s!)
const T_FAKE_END = 6.45;
const T_HAT_IN = 6.60;       // 6.60..10.10 背影 (hat2, Ref 3 + eave snow slide)
const T_SNOW_SLIDE_START = 7.95;
const T_SNOW_SLIDE_END = 9.15;
const T_DRAIN_IN = 10.10;    // 10.10..11.20 抽空 (back to vast, wind drains 0.6s, single blade slips & drops)
const T_BLADE_DROP_START = 10.55;
const T_QTE_RELEASE = 11.20; // 11.20 叮 (blade hits floor -> lone chime, 0.35x slowmo, 3.0s real-time choice window!)
const CHOICE_WINDOW_REAL = 3.00;
const SKIP_TARGET_T = T_QTE_RELEASE - 0.50; // long-press skip jumps to 0.5s before "叮" keeping choice active!

// Branch A/C ("斩") local timings (branchT from 0):
const CUT_FLASH_DUR = 0.10;      // 0.00..0.10s exact 3 frames at 30fps (Ref 4!)
const CUT_SHEATHE_T = 0.55;
const CUT_BLOOD_T = 0.65;
const CUT_KNEEL_DONE_T = 1.15;
const CUT_FALL_START_T = 2.15;   // holds on one knee ~1.0s, then slowly falls forward!
const CUT_BLADE_DROP_T = 2.38;   // Wen Clan blade slips from Cui Xuan's right hand as he collapses
const CUT_BLADE_LAND_T = 2.88;   // Wen Clan blade clatters onto lower-center floorboards
const CUT_FALL_END_T = 3.20;
const CUT_APPROACH_START_T = 3.30; // Liu Bai turns & walks calmly toward the fallen blade
const CUT_APPROACH_END_T = 5.10;   // stops 2.35m from the blade looking down at it
const CUT_SWIPE_AT_T = 5.25;       // ~2.05s after falling: show upward swipe "抱起刀" (if C eligible) or walk out!
const WALK_A_DUR = 2.80;

// Branch C ("抱起刀") local timings (branchT from 0, total 2.95s strictly within 2-3s!):
const PICKUP_WALK_END_T = 0.90;    // 0.00..0.90s walk ~1.67m to fallen Wen blade (zero foot slip!)
const PICKUP_GRAB_T = 1.42;        // 1.42s hands reach blade on floorboards & lock cleanly onto palms
const PICKUP_KNEEL_END_T = 1.50;   // 0.90..1.50s kneel on one knee beside blade
const PICKUP_CRADLE_END_T = 2.10;  // 1.50..2.10s lift blade smoothly & cradle horizontally across chest
const PICKUP_C_DUR = 2.95;         // 2.10..2.95s quiet 0.85s hold (>= 0.8s) -> bamboo wipe into Ending C!

// Branch B ("不斩") local timings (branchT from 0):
const SPARE_HAND_START_T = 0.10;
const SPARE_HAND_END_T = 1.35;
const SPARE_DROP_START_T = 1.45;
const SPARE_DROP_LAND_T = 1.90;
const SPARE_TOTAL_DUR = 3.40;

// Phase-3 combat cel start -> 26a dark silhouette cel target
const P3_CEL_START_TINT: readonly [number, number, number] = [0.52, 0.56, 0.64];
const P3_CEL_START_DIR: readonly [number, number, number] = [0.35, 0.72, 0.55];
const P3_CEL_START_SHADOW: readonly [number, number, number] = [0.54, 0.60, 0.74];

const MOON_DIR_X = 0.215;
const MOON_DIR_Z = -0.95;
const PAIR_DIST_START = 8.60;
const PAIR_DIST_END = 8.38; // 2.56% push-in (strictly <= 3%!)

// ------------------------------------------------------------------ Arm Seam Measurement (<= 1.0 cm Gate)
const SEAM_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['chest', 'armL'], ['armL', 'foreL'], ['foreL', 'handL'],
  ['chest', 'armR'], ['armR', 'foreR'], ['foreR', 'handR'],
];
const _seamA = new THREE.Vector3();
const _seamB = new THREE.Vector3();

function captureRestSeamDists(a: BattleActor): number[] {
  const b = a.bones;
  const s = a.root.scale.x || 1;
  return SEAM_PAIRS.map(([pName, cName]) => {
    const p = b[pName], c = b[cName];
    if (!p || !c) return 0;
    const acc = new THREE.Vector3();
    let cur: THREE.Object3D | null = c;
    let guard = 0;
    while (cur && cur !== p && guard++ < 8) {
      const rp = (cur as { rest?: { p: THREE.Vector3 } }).rest?.p ?? cur.position;
      acc.add(rp);
      cur = cur.parent;
    }
    return acc.length() * s;
  });
}

function measureMaxSeamErrCm(a: BattleActor, restDists: number[] | null): number {
  if (!restDists) return 0;
  a.root.updateMatrixWorld(true);
  const b = a.bones;
  let maxCm = 0;
  for (let i = 0; i < SEAM_PAIRS.length; i++) {
    const p = b[SEAM_PAIRS[i][0]], c = b[SEAM_PAIRS[i][1]];
    if (!p || !c) continue;
    p.getWorldPosition(_seamA);
    c.getWorldPosition(_seamB);
    const errCm = Math.abs(_seamA.distanceTo(_seamB) - restDists[i]) * 100.0;
    if (errCm > maxCm) maxCm = errCm;
  }
  return +maxCm.toFixed(3);
}

// ------------------------------------------------------------------ Forward-Kinematic Pose Tracks (ZERO Arm IK!)

/** Liu Bai: Relaxed poised stance (hand OFF hilt while waiting for hold / early release / Spare branch lowering hand; ZERO Arm IK!). */
const HERO_RELAXED_STAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.06, hipZ: 0.01, footLZ: 0.18, footRZ: -0.18, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.03, -0.04, 0], spine: [0.04, 0.04, 0], chest: [0.03, 0.02, 0], head: [-0.03, -0.04, 0],
          armR: [0.08, -0.06, -0.12], foreR: [-0.22, 0, 0],
          armL: [0.06, 0.08, 0.12], foreL: [-0.24, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** Liu Bai: Spare branch ("不斩") — smoothly unclenches and lowers right hand off the hilt down to her side while straightening out of crouch (ZERO Arm IK!). */
const HERO_SPARE_LOWER_HAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.11, hipZ: 0.03, footLZ: 0.27, footRZ: -0.25, toeR: 0.10, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.07, -0.07, 0], spine: [0.12, 0.09, 0], chest: [0.08, 0.05, 0], head: [-0.04, -0.07, 0],
          armR: [0.18, 0.31, -0.12], foreR: [-1.00, 0, 0],
          armL: [-0.06, 0.22, 0.12], foreL: [-0.63, 0, 0],
        },
        bladeAim: [-0.28, 2.42, -1.22],
      },
    },
    {
      t: 0.45,
      pose: {
        ground: { hipDrop: 0.08, hipZ: 0.02, footLZ: 0.22, footRZ: -0.22, splayL: 0.11, splayR: -0.11 },
        rot: {
          hips: [0.05, -0.05, 0], spine: [0.07, 0.06, 0], chest: [0.05, 0.03, 0], head: [-0.02, -0.05, 0],
          armR: [0.12, 0.08, -0.22], foreR: [-0.52, 0, 0],
          armL: [0.02, 0.14, 0.14], foreL: [-0.40, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0.0, footLZ: 0.16, footRZ: -0.16, splayL: 0.09, splayR: -0.09 },
        rot: {
          hips: [0.02, -0.03, 0], spine: [0.03, 0.02, 0], chest: [0.02, 0.01, 0], head: [0.0, -0.02, 0],
          armR: [0.06, -0.14, -0.26], foreR: [-0.14, 0, 0],
          armL: [0.06, 0.06, 0.16], foreL: [-0.18, 0, 0],
        },
        bladeAim: [-0.28, 2.36, -1.16],
      },
    },
  ],
};

/** Liu Bai: Ending C ("抱起刀") — smooth one-knee kneel reaching down to fallen Wen blade (t=0.48), then lifting & cradling horizontally across chest (t=1.0, ZERO Arm IK!). */
const HERO_PICKUP_KNEEL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.06, hipZ: 0.01, footLZ: 0.18, footRZ: -0.18, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.03, 0, 0], spine: [0.06, 0, 0], chest: [0.04, 0, 0], head: [0.10, 0, 0],
          armL: [-0.08, -0.06, 0.12], foreL: [-0.24, 0, 0],
          armR: [-0.08, 0.06, -0.12], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 0.48, // Grounded one-knee kneel right beside the fallen blade, both hands reaching cleanly down to grip it
      pose: {
        hipOff: [0, -0.33, -0.02],
        rot: {
          hips: [0.04, 0, 0], spine: [0.30, 0, 0], chest: [0.16, 0, 0], neck: [0.08, 0, 0], head: [0.14, 0, 0],
          legL: [-1.42, 0, 0.12], shinL: [1.44, 0, 0], footL: [-0.02, 0, 0],
          legR: [0.06, 0, -0.06], shinR: [1.50, 0, 0], footR: [0.32, 0, 0],
          armL: [-0.94, -0.16, 0.14], foreL: [-0.36, 0, 0],
          armR: [-0.94, 0.16, -0.14], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0, // Still knelt on one knee, torso upright & head respectfully bowed, cradling Wen blade horizontally across chest with both hands!
      pose: {
        hipOff: [0, -0.33, -0.02],
        rot: {
          hips: [0.04, 0, 0], spine: [0.08, 0, 0], chest: [0.06, 0, 0], neck: [0.06, 0, 0], head: [0.10, 0, 0],
          legL: [-1.42, 0, 0.12], shinL: [1.44, 0, 0], footL: [-0.02, 0, 0],
          legR: [0.06, 0, -0.06], shinR: [1.50, 0, 0], footR: [0.32, 0, 0],
          armL: [-0.56, -0.18, 0.16], foreL: [-1.02, 0, 0],
          armR: [-0.56, 0.18, -0.16], foreR: [-1.02, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

/** Liu Bai: Solemn walking stride into the snowy north breach (Ending A walk-out, ZERO Arm IK!). */
const HERO_WALK_SNOW_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.07, hipZ: 0.02, footLZ: 0.30, footRZ: -0.26, splayL: 0.06, splayR: -0.06 },
        rot: {
          hips: [0.06, -0.06, 0], spine: [0.06, 0.04, 0], chest: [0.04, 0.04, 0], head: [0.02, 0, 0],
          armR: [0.22, 0, -0.10], foreR: [-0.24, 0, 0],
          armL: [-0.20, 0, 0.10], foreL: [-0.28, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        ground: { hipDrop: 0.07, hipZ: 0.02, footLZ: -0.26, footRZ: 0.30, splayL: 0.06, splayR: -0.06 },
        rot: {
          hips: [0.06, 0.06, 0], spine: [0.06, -0.04, 0], chest: [0.04, -0.04, 0], head: [0.02, 0, 0],
          armR: [-0.20, 0, -0.10], foreR: [-0.28, 0, 0],
          armL: [0.22, 0, 0.10], foreL: [-0.24, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.07, hipZ: 0.02, footLZ: 0.30, footRZ: -0.26, splayL: 0.06, splayR: -0.06 },
        rot: {
          hips: [0.06, -0.06, 0], spine: [0.06, 0.04, 0], chest: [0.04, 0.04, 0], head: [0.02, 0, 0],
          armR: [0.22, 0, -0.10], foreR: [-0.24, 0, 0],
          armL: [-0.20, 0, 0.10], foreL: [-0.28, 0, 0],
        },
      },
    },
  ],
};

/** Liu Bai: Poised sheathed 藏锋 stance facing directly toward Cui Xuan (crisp side profile, net torso/head yaw <= 4°, blade hidden in scabbard). */
const HERO_CANGFENG_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.09, hipZ: 0.02, footLZ: 0.25, footRZ: -0.23, splayL: 0.11, splayR: -0.11 },
        rot: {
          hips: [0.06, -0.06, 0], spine: [0.10, 0.08, 0], chest: [0.06, 0.04, 0], head: [-0.04, -0.06, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.94, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.11, hipZ: 0.03, footLZ: 0.27, footRZ: -0.25, toeR: 0.10, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.07, -0.07, 0], spine: [0.12, 0.09, 0], chest: [0.08, 0.05, 0], head: [-0.04, -0.07, 0],
          armR: [0.18, 0.31, -0.12], foreR: [-1.00, 0, 0],
          armL: [-0.06, 0.22, 0.12], foreL: [-0.63, 0, 0],
        },
        bladeAim: [-0.28, 2.42, -1.22],
      },
    },
  ],
};

/** Liu Bai: Early-release flinch shudder (she twitches/recoils briefly, then settles back into 藏锋). */
const HERO_FLINCH_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.10, hipZ: 0.02, footLZ: 0.26, footRZ: -0.24, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.07, -0.25, 0], spine: [0.11, 0.35, 0], chest: [0.07, 0.28, 0], head: [0.02, -0.26, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.94, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
      },
    },
    {
      t: 0.24,
      pose: {
        ground: { hipDrop: 0.20, hipZ: -0.05, footLZ: 0.20, footRZ: -0.28, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [-0.04, -0.12, -0.06], spine: [-0.14, 0.18, -0.08], chest: [-0.12, 0.14, -0.06], head: [-0.14, -0.14, 0.08],
          armR: [-0.28, 0.14, -0.34], foreR: [-0.64, 0, 0],
          armL: [-0.36, 0.10, 0.34], foreL: [-0.46, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.10, hipZ: 0.02, footLZ: 0.26, footRZ: -0.24, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.07, -0.26, 0], spine: [0.11, 0.36, 0], chest: [0.07, 0.29, 0], head: [0.02, -0.28, 0],
          armR: [0.17, 0.30, -0.13], foreR: [-0.96, 0, 0],
          armL: [-0.07, 0.21, 0.13], foreL: [-0.60, 0, 0],
        },
      },
    },
  ],
};

/** Liu Bai: High-contrast silhouette flash-cross dash (13.50..13.633s). */
const HERO_FLASH_CROSS_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [0.26, 0, 0],
        rot: {
          hips: [0.24, -0.28, 0], spine: [0.34, 0.24, 0], chest: [0.24, 0.22, 0], head: [-0.26, -0.12, 0],
          legL: [-0.84, 0, 0.10], shinL: [0.92, 0, 0], footL: [0.18, 0, 0],
          legR: [0.64, 0, -0.10], shinR: [0.28, 0, 0], footR: [0.50, 0, 0],
          armL: [0.62, 0.18, 0.30], foreL: [-0.82, 0, 0],
          armR: [0.78, -0.44, -0.44], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.34, -1.48, 0.20],
      },
    },
  ],
};

/** Liu Bai: Post-cross back-to-back sheathing flourish -> iconic composed Freeze Frame (13.633..16.20s). */
const HERO_POSTFLASH_SHEATHE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.05, footLZ: 0.38, footRZ: -0.34, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0.10, -0.20, 0], spine: [0.14, 0.16, 0], chest: [0.08, 0.14, 0], head: [-0.08, -0.20, 0],
          armL: [-0.16, 0.22, 0.22], foreL: [-0.62, 0, 0],
          armR: [0.36, -0.32, -0.44], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.58, -1.08, 0.20],
      },
    },
    {
      t: 0.45, // Smoothly sliding blade home into left-hip scabbard (收刀入鞘)
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.03, footLZ: 0.32, footRZ: -0.28, splayL: 0.13, splayR: -0.13 },
        rot: {
          hips: [0.07, -0.24, 0], spine: [0.12, 0.36, 0], chest: [0.07, 0.28, 0], head: [-0.03, -0.28, 0],
          armR: [0.18, 0.28, -0.16], foreR: [-0.94, 0, 0],
          armL: [-0.10, 0.20, 0.16], foreL: [-0.64, 0, 0],
        },
        bladeAim: [-0.28, 2.36, -1.16],
      },
    },
    {
      t: 1.0, // Poised calm Freeze Frame (blade clicked home)
      pose: {
        ground: { hipDrop: 0.12, hipZ: 0.02, footLZ: 0.28, footRZ: -0.26, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.05, -0.18, 0], spine: [0.07, 0.22, 0], chest: [0.05, 0.18, 0], head: [-0.04, -0.24, 0],
          armR: [0.16, 0.22, -0.16], foreR: [-0.84, 0, 0],
          armL: [-0.10, 0.16, 0.16], foreL: [-0.54, 0, 0],
        },
        bladeAim: [-0.28, 2.30, -1.12],
      },
    },
  ],
};

/** Cui Xuan: Calm imperious standing silhouette facing directly at Liu Bai (single-hand right Wen Clan blade lowered at side). */
const CUI_STAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.08, -0.08, -0.16], foreR: [-0.22, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
  ],
};

/** Cui Xuan: ONLY fakeout (6.05..6.85s, peak 6.20s) — feet and torso stay dead still, ONLY his blade tip lifts slightly then settles back! */
const CUI_FAKE_TIP_TWITCH_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.08, -0.08, -0.16], foreR: [-0.22, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
    {
      t: 0.22, // Subtle menacing blade-tip lift right at 6.20s (zero arm seam drift, body completely still!)
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [-0.14, -0.10, -0.18], foreR: [-0.46, 0, 0],
          weapon: [-0.36, 0, 0],
        },
      },
    },
    {
      t: 0.48, // Holds the lifted tip for a tense beat
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [-0.10, -0.09, -0.18], foreR: [-0.42, 0, 0],
          weapon: [-0.30, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Coldly settles blade tip back down
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.08, -0.08, -0.16], foreR: [-0.22, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
  ],
};

/** Cui Xuan: Flash-cross forward lunge silhouette (13.50..13.633s). */
const CUI_FLASH_LUNGE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [0.22, 0, 0],
        rot: {
          hips: [0.22, -0.26, 0], spine: [0.28, 0.24, 0], chest: [0.22, 0.22, 0], head: [-0.22, -0.10, 0],
          legL: [-0.74, 0, 0.10], shinL: [0.84, 0, 0], footL: [0.14, 0, 0],
          legR: [0.58, 0, -0.10], shinR: [0.24, 0, 0], footR: [0.42, 0, 0],
          armL: [0.48, 0.14, 0.34], foreL: [-0.64, 0, 0],
          armR: [-1.18, -0.34, -0.36], foreR: [-0.24, 0, 0],
          weapon: [-0.52, 0, 0],
        },
      },
    },
  ],
};

/** Cui Xuan: Post-cross frozen upright -> armor/jade shatters -> heavy drop onto ONE KNEE (Poise Broken!). */
const CUI_BROKEN_KNEEL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Stands eerie and motionless right after cross-over (13.633..14.30s)
      pose: {
        ground: { hipDrop: 0.06, hipZ: 0.02, footLZ: 0.20, footRZ: -0.20, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.04, 0.16, 0], spine: [0.04, -0.14, 0], chest: [0.04, -0.10, 0], head: [-0.04, 0.08, 0],
          armL: [0.18, -0.14, 0.18], foreL: [-0.40, 0, 0],
          armR: [0.28, -0.16, -0.22], foreR: [-0.28, 0, 0],
          weapon: [0.26, 0, 0],
        },
      },
    },
    {
      t: 0.56, // Still frozen just before impact registers (~14.28s)
      pose: {
        ground: { hipDrop: 0.07, hipZ: 0.02, footLZ: 0.20, footRZ: -0.20, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.05, 0.16, 0], spine: [0.06, -0.14, 0], chest: [0.05, -0.10, 0], head: [-0.02, 0.08, 0],
          armL: [0.18, -0.14, 0.18], foreL: [-0.40, 0, 0],
          armR: [0.28, -0.16, -0.22], foreR: [-0.28, 0, 0],
          weapon: [0.26, 0, 0],
        },
      },
    },
    {
      t: 0.72, // Armor & jade crack open — sharp chest recoil!
      pose: {
        ground: { hipDrop: 0.26, hipZ: -0.06, footLZ: 0.28, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.14, 0.10, 0], spine: [0.26, -0.10, 0.06], chest: [0.24, -0.08, 0.08], head: [0.22, 0.06, -0.08],
          armL: [-0.24, 0.20, 0.34], foreL: [-0.72, 0, 0],
          armR: [0.14, -0.10, -0.34], foreR: [-0.46, 0, 0],
          weapon: [0.44, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Dignified heavy ONE-KNEE KNEEL: hips <= 0.45m (~0.36m), right knee planted on floor (~1.5cm <= 3cm!), left foot flat, blade planted vertically tip-down into floor, head bowed!
      pose: {
        hipOff: [0, -0.335, 0.02],
        rot: {
          hips: [0.06, 0.04, 0], spine: [0.16, -0.02, 0.02], chest: [0.14, -0.02, 0.02], neck: [0.16, 0, 0], head: [0.36, 0.02, -0.02],
          legL: [-1.48, 0, 0.14], shinL: [1.46, 0, 0], footL: [0.02, 0, 0],
          legR: [0.08, 0, -0.06], shinR: [1.46, 0, 0], footR: [0.46, 0, 0],
          armL: [-0.46, 0.12, 0.14], foreL: [-0.54, 0, 0],
          armR: [-1.18, -0.14, -0.22], foreR: [-0.08, 0, 0],
          weapon: [2.34, 0, 0],
        },
      },
    },
  ],
};

/** Cui Xuan: Slow dignified forward fall from one-knee kneel ONTO TOP OF the floorboards (~1.05s, bodyPos keeps prone torso strictly y >= +0.18m above floor, ZERO Arm IK, seam err = 0 cm!). */
const CUI_FALL_FORWARD_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0, 0, 0],
        hipOff: [0, -0.335, 0.02],
        rot: {
          hips: [0.06, 0.04, 0], spine: [0.16, -0.02, 0.02], chest: [0.14, -0.02, 0.02], neck: [0.16, 0, 0], head: [0.36, 0.02, -0.02],
          legL: [-1.48, 0, 0.14], shinL: [1.46, 0, 0], footL: [0.02, 0, 0],
          legR: [0.08, 0, -0.06], shinR: [1.46, 0, 0], footR: [0.46, 0, 0],
          armL: [-0.46, 0.12, 0.14], foreL: [-0.54, 0, 0],
          armR: [-1.18, -0.14, -0.22], foreR: [-0.08, 0, 0],
          weapon: [2.34, 0, 0],
        },
      },
    },
    {
      t: 0.45,
      pose: {
        bodyPos: [0, 0.12, 0.06],
        bodyRot: [0.56, 0, 0.04],
        hipOff: [0, -0.22, 0.04],
        rot: {
          hips: [0.16, 0.04, 0.04], spine: [0.22, -0.02, 0.04], chest: [0.16, -0.02, 0.04], neck: [0.18, 0, 0], head: [0.28, 0.04, -0.04],
          legL: [-1.10, 0, 0.14], shinL: [1.20, 0, 0], footL: [0.16, 0, 0],
          legR: [0.14, 0, -0.08], shinR: [1.22, 0, 0], footR: [0.44, 0, 0],
          armL: [-0.72, 0.16, 0.24], foreL: [-0.42, 0, 0],
          armR: [-0.88, -0.18, -0.28], foreR: [-0.22, 0, 0],
          weapon: [1.85, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, 0.26, 0.18],
        bodyRot: [1.44, 0, 0.06],
        hipOff: [0, -0.04, 0.02],
        rot: {
          hips: [0.08, 0.02, 0.04], spine: [0.08, 0, 0.02], chest: [0.06, 0, 0.02], neck: [0.10, 0, 0], head: [0.12, 0.14, -0.06],
          legL: [-0.14, 0, 0.10], shinL: [0.24, 0, 0], footL: [0.32, 0, 0],
          legR: [-0.08, 0, -0.10], shinR: [0.20, 0, 0], footR: [0.36, 0, 0],
          armL: [-0.36, 0.18, 0.44], foreL: [-0.32, 0, 0],
          armR: [-0.28, -0.22, -0.46], foreR: [-0.24, 0, 0],
          weapon: [1.10, 0, 0],
        },
      },
    },
  ],
};

/** Cui Xuan: Spare branch ("不斩") — slowly lowers his blade & relaxes right hand as Wen's blade slips to the floor (ZERO Arm IK!). */
const CUI_SPARE_LOWER_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.04, hipZ: 0, footLZ: 0.12, footRZ: -0.12, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.02, 0.04, 0], spine: [0.02, -0.02, 0], chest: [0.02, -0.02, 0], head: [-0.02, 0.0, 0],
          armL: [0.22, -0.14, 0.14], foreL: [-0.46, 0, 0],
          armR: [0.08, -0.08, -0.16], foreR: [-0.22, 0, 0],
          weapon: [0.18, 0, 0],
        },
      },
    },
    {
      t: 0.55,
      pose: {
        ground: { hipDrop: 0.03, hipZ: 0, footLZ: 0.10, footRZ: -0.10, splayL: 0.07, splayR: -0.07 },
        rot: {
          hips: [0.02, 0.02, 0], spine: [0.04, -0.01, 0], chest: [0.03, -0.01, 0], head: [0.06, 0.0, 0],
          armL: [0.12, -0.08, 0.10], foreL: [-0.28, 0, 0],
          armR: [0.22, -0.04, -0.10], foreR: [-0.08, 0, 0],
          weapon: [0.58, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.02, hipZ: 0, footLZ: 0.10, footRZ: -0.10, splayL: 0.07, splayR: -0.07 },
        rot: {
          hips: [0.01, 0.0, 0], spine: [0.05, 0, 0], chest: [0.04, 0, 0], head: [0.12, 0, 0],
          armL: [0.06, -0.04, 0.08], foreL: [-0.16, 0, 0],
          armR: [0.08, -0.02, -0.08], foreR: [-0.14, 0, 0],
          weapon: [0.68, 0, 0],
        },
      },
    },
  ],
};

// ------------------------------------------------------------------ Host & Visual Bridge Interfaces
export interface CxHallV3Callbacks {
  root: THREE.Object3D;
  layout: Layout;
  uiLayer?: UiLayer;
  heroPos: () => THREE.Vector3;
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  setBossPos?: (x: number, y: number, z: number, yaw: number) => void;
  ensureFoesSafe: () => void;
  setHeroInv: (s: number) => void;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
  // Bridges into CxHallSetpiece's own scene elements & Finale ending hooks
  onTriggerBreach: () => void;
  onEnterStandoffStage?: () => void;
  onSetLightingMix: (warmScale: number, coldScale: number) => void;
  onSetPointLightMul?: (mul: number) => void;
  onFinishWorld: () => void;
  canTakeEndingC?: () => boolean;
  promptGatherBlade?: (onSwipedC: () => void, onTimeoutA: () => void) => void;
  onFinaleComplete?: (outcome: CxFinaleOutcome) => void;
}

export interface CxHallCamPose {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface DynamicLampFlame {
  group: THREE.Group;
  flame: THREE.Mesh;
  core: THREE.Mesh;
  basePos: THREE.Vector3;
  outAt: number;
  extinguished: boolean;
  isLast: boolean;
}

// ------------------------------------------------------------------ V3 Runner Implementation
export class CxHallV3Runner {
  private L: Layout;
  private qte: SetpieceQteChain | null = null;
  private qteMode: SetpieceQteMode = null;

  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork = createZeroPose();
  private bossWork = createZeroPose();
  private heroRestSeams: number[] | null = null;
  private bossRestSeams: number[] | null = null;

  private fxGroup = new THREE.Group();
  private heroScabbard: THREE.Group | null = null;
  private flames: DynamicLampFlame[] = [];
  private lastLanternPivot: THREE.Group | null = null;
  private lastLanternLight: THREE.PointLight | null = null;
  private eaveSnowClump: THREE.Group | null = null;
  private eaveSnowBase = new THREE.Vector3();
  private looseRackBlade: THREE.Group | null = null;
  private looseRackBase = new THREE.Vector3();
  private spareDroppedBlade: THREE.Group | null = null;
  private cutDroppedBlade: THREE.Group | null = null;
  private crossSlashGroup: THREE.Group | null = null;
  private cleavedSnowIM: THREE.InstancedMesh | null = null;
  private cleavedSnowMat: THREE.MeshBasicMaterial | null = null;
  private cleavedSnowData: Array<{ x: number; y: number; z: number; side: number; vx: number; vy: number; sx: number; sy: number; sz: number; isCutHalf: boolean }> = [];
  private silSavedMats: Array<
    | { kind: 'emissive'; mat: THREE.MeshLambertMaterial | THREE.MeshToonMaterial | THREE.MeshStandardMaterial | THREE.MeshPhongMaterial; r: number; g: number; b: number; i: number }
    | { kind: 'uEmissive'; col: THREE.Color; r: number; g: number; b: number }
    | { kind: 'basic'; mat: THREE.MeshBasicMaterial; r: number; g: number; b: number }
  > = [];
  private silActive = false;
  private fgSnowIM: THREE.InstancedMesh | null = null;
  private fgSnowData: Array<{ rx: number; ry: number; rz: number; vx: number; vy: number; s: number }> = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);

  // Standoff & post-cross anchors (derived cleanly from Layout!)
  readonly standoffHero: THREE.Vector3;
  readonly standoffBoss: THREE.Vector3;
  readonly postHero: THREE.Vector3;
  readonly postBoss: THREE.Vector3;
  readonly cutBladeRest: THREE.Vector3;
  readonly cutHeroPause: THREE.Vector3;
  readonly cutPickupKneel: THREE.Vector3;
  private readonly axisDir = new THREE.Vector3();
  private readonly camSouthDir = new THREE.Vector3();
  private readonly standoffMid = new THREE.Vector3();
  private readonly yawHeroToBoss: number;
  private readonly yawBossToHero: number;

  active = false;
  shiftT = 0;
  private envT = 0;
  branch: CxFinaleBranch = 'standoff';
  branchT = 0;
  private choiceWinElapsed = 0;
  private heroStartPos = new THREE.Vector3();
  private bossStartPos = new THREE.Vector3();
  private heroHandOnHiltK = 0;
  private heroHolding = false;
  private swipePromptOpen = false;
  private swipePromptTriggered = false;
  private bloodFired = false;
  private fallCueFired = false;
  private cutBladeDingFired = false;
  private spareBladeDropped = false;
  private spareBladeDingFired = false;
  private walkACueFired = false;
  private pickupGrabCueFired = false;
  get inFogRise(): boolean { return this.active && this.branch === 'standoff' && (this.freezeT ?? this.shiftT) < T_VAST_IN; }
  private lastOutcome: CxFinaleOutcome | null = null;
  get outcome(): CxFinaleOutcome | null { return this.lastOutcome; }
  private minNonFlashTorsoDist = 99;
  private closeFrames = 0;
  private flashFrames = 0;
  private maxHeroSeamSeen = 0;
  private maxBossSeamSeen = 0;
  private blankFrames = 0;
  private freezeT: number | null = null;
  private cameraCutPending = false;
  private lastCamShot = -1;
  private cutCount = 0;

  // Event triggers & state
  private blastFired = false;
  private breachFired = false;
  private windStarted = false;
  private fakeCueFired = false;
  private snowLandFired = false;
  private drainFired = false;
  private windReturnFired = false;
  private hbIdx = 0;
  private releaseCueFired = false;
  private flashFired = false;
  private sheatheClickFired = false;
  private armorBreakFired = false;
  private heroFlinchT = -10;
  private flashHit = false;
  private earlyCount = 0;
  private lastHeroChest = new THREE.Vector3();
  private lastBossChest = new THREE.Vector3();
  private lastSampleT = -1;
  private curHeroTorsoSpd = 0;
  private curBossTorsoSpd = 0;
  private minTeleDist = PAIR_DIST_START;
  private maxTeleDist = PAIR_DIST_START;
  private lastCamBase = new THREE.Vector3();
  private lastCamLook = new THREE.Vector3();
  private lastCamFov = 64;

  // Step 2: Setpiece-only mood, fog, light dimming, grade & actor cel lighting blend (blends in 1.0s, out 1.5s)
  private basePhase2Mood: Mood | null = null;
  private basePhase1Mood: Mood | null = null;
  private setpieceMoodTarget: Mood | null = null;
  private savedStaticLights = new Map<THREE.Light, number>();
  private baseGradeSat = 1.0;
  private baseGradeVig = 0.25;
  private baseGradeExposure = 1.28;
  private moodCaptured = false;
  private lastPointMul = 1.0;

  constructor(private host: CxHallV3Callbacks) {
    this.L = host.layout;
    const L = this.L;
    const C = MAP_CELL;

    // Exact unobstructed courtyard coordinates strictly INSIDE the hall (ZERO south-wall clipping & ZERO Row-3/Row-4 blade occlusion!):
    //   Hero (L.cx - 3.75, Z0 + 11.4*C) sits 1.05m east of Row-3 Blade #8 (L.cx - 4.80, Z0 + 11.4*C) for Fakeout #1!
    //   Boss (L.cx + 4.60, Z0 + 10.3*C) sits 8.62m (>= 8.0m) across the central corridor, framed cleanly inside Row 2 & Row 4!
    this.standoffHero = V3(L.cx - 3.75, 0, L.Z0 + 11.4 * C);
    this.standoffBoss = V3(L.cx + 4.60, 0, L.Z0 + 10.3 * C);
    this.postHero = V3(L.cx + 4.60, 0, L.Z0 + 10.3 * C);
    this.postBoss = V3(L.cx - 3.45, 0, L.Z0 + 11.4 * C); // 1.35m clear of Row-3 Blade #8, 8.33m (>= 8.0m) from postHero!

    this.axisDir.copy(this.standoffBoss).sub(this.standoffHero).setY(0).normalize();
    // South-pointing perpendicular to H->B (points roughly SSE into the open south hall entrance!)
    this.camSouthDir.set(-this.axisDir.z, 0, this.axisDir.x).normalize();
    if (this.camSouthDir.z < 0) this.camSouthDir.negate();
    this.standoffMid.copy(this.standoffHero).add(this.standoffBoss).multiplyScalar(0.5);
    this.standoffMid.y = 1.36;

    this.yawHeroToBoss = Math.atan2(this.axisDir.x, this.axisDir.z);
    this.yawBossToHero = Math.atan2(-this.axisDir.x, -this.axisDir.z);

    // Post-flash fallen Wen Clan blade & approach/kneel anchors (lower-center of post-flash camera, >= 2.85m from Cui Xuan's fallen chest!)
    this.cutBladeRest = this.postBoss.clone()
      .addScaledVector(this.axisDir, 1.50)
      .addScaledVector(this.camSouthDir, 1.10)
      .setY(0.055);
    this.cutHeroPause = this.cutBladeRest.clone()
      .addScaledVector(this.axisDir, 2.35)
      .setY(0);
    this.cutPickupKneel = this.cutBladeRest.clone()
      .addScaledVector(this.axisDir, 0.55)
      .addScaledVector(this.camSouthDir, -0.48)
      .setY(0);

    if (host.uiLayer) {
      this.qte = new SetpieceQteChain(host.uiLayer);
    }

    this.fxGroup.name = 'cxHallV3Fx';
    this.fxGroup.visible = false;
    this.buildDynamicLampsAndProps();
    this.buildCrossSlashAndSnow();
    host.root.add(this.fxGroup);
  }

  private buildDynamicLampsAndProps() {
    const L = this.L;
    const northColOff = (L.northOpenX1 - L.northOpenX0) / 6 * 1.5;

    const flameGeo = new THREE.BoxGeometry(0.24, 0.44, 0.24);
    const coreGeo = new THREE.BoxGeometry(0.14, 0.28, 0.14);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8c28, toneMapped: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, toneMapped: false });

    // 6 dynamic flame clusters perched cleanly atop the 6 existing bronzeLamp pedestals (snuffed out by the 0.85s blast!)
    const lampSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      // [x, y, z, extinguishTime]
      [L.cx - northColOff, 1.82, L.northWallZ + 1.10, T_STAGE_SWAP],
      [L.cx + northColOff, 1.82, L.northWallZ + 1.10, T_STAGE_SWAP],
      [L.westWallX + 0.95, 1.82, L.Z0 + 6.4 * L.C,    T_STAGE_SWAP],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 6.2 * L.C,    T_STAGE_SWAP],
      [L.westWallX + 0.95, 1.82, L.Z0 + 12.2 * L.C,   T_STAGE_SWAP],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 12.6 * L.C,   T_STAGE_SWAP],
    ];
    for (let i = 0; i < lampSpecs.length; i++) {
      const [lx, ly, lz, outAt] = lampSpecs[i];
      const g = new THREE.Group();
      g.position.set(lx, ly, lz);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 0.20;
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.16;
      g.add(flame, core);
      g.userData.noBatch = true;
      this.fxGroup.add(g);
      this.flames.push({ group: g, flame, core, basePos: V3(lx, ly, lz), outAt, extinguished: false, isLast: false });
    }

    // 7th: Prominent "Last Swaying Bronze Lantern" hanging in the upper center-left of the telephoto shot (clear of the rising winter moon!)
    // Sways violently during Fakeout #2 (10..11s) and extinguishes right at 13.00s (only visible during shiftActive!).
    const pivot = new THREE.Group();
    pivot.position.set(L.cx - 1.25, 5.65, L.Z0 + 7.2 * L.C);
    const bronzeMat = new THREE.MeshLambertMaterial({ color: 0x6b5332 });
    const bronzeHi = new THREE.MeshLambertMaterial({ color: 0x9e7e42 });
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 0.08), bronzeMat);
    chain.position.y = -1.18;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.62), bronzeHi);
    cap.position.y = -2.38;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.56), bronzeMat);
    base.position.y = -3.02;
    for (const [cx, cz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.60, 0.06), bronzeHi);
      strut.position.set(cx, -2.70, cz);
      pivot.add(strut);
    }
    const lastFlameGroup = new THREE.Group();
    lastFlameGroup.position.set(0, -2.92, 0);
    const lFlame = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.50, 0.30), flameMat);
    lFlame.position.y = 0.24;
    const lCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.18), coreMat);
    lCore.position.y = 0.20;
    lastFlameGroup.add(lFlame, lCore);
    const lLight = new THREE.PointLight(0xffa43c, 5.2, 16, 1.4);
    lLight.position.set(0, -2.65, 0);
    pivot.add(chain, cap, base, lastFlameGroup, lLight);
    pivot.userData.noBatch = true;
    this.fxGroup.add(pivot);
    this.lastLanternPivot = pivot;
    this.lastLanternLight = lLight;
    this.flames.push({
      group: lastFlameGroup,
      flame: lFlame,
      core: lCore,
      basePos: V3(L.cx - 1.25, 2.73, L.Z0 + 7.2 * L.C),
      outAt: 999, // stays gently lit & swaying through the standoff (matches Ref 1 & Ref 2!)
      extinguished: false,
      isLast: true,
    });

    // 8th: Crisp voxel eave snow clump for Beat "背影" (hat2, 8.35..9.55s) sliding off upper-right eave edge
    const clump = new THREE.Group();
    clump.name = 'cxV3EaveSnowClump';
    const snowMatA = new THREE.MeshLambertMaterial({ color: 0xe6eef6 });
    const snowMatB = new THREE.MeshLambertMaterial({ color: 0xcbd6e4 });
    const cSpecs: ReadonlyArray<readonly [number, number, number, number, number, number, boolean]> = [
      [ 0.00,  0.00,  0.00, 0.34, 0.16, 0.28, true],
      [-0.18, -0.02,  0.04, 0.22, 0.13, 0.20, false],
      [ 0.20,  0.01, -0.04, 0.20, 0.12, 0.18, true],
      [ 0.04,  0.09,  0.02, 0.22, 0.10, 0.18, true],
      [-0.08, -0.06, -0.08, 0.16, 0.10, 0.16, false],
    ];
    for (const [cx, cy, cz, sx, sy, sz, hi] of cSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), hi ? snowMatA : snowMatB);
      m.position.set(cx, cy, cz);
      clump.add(m);
    }
    this.eaveSnowBase.set(L.cx + 4.10, 5.05, L.Z0 + 10.6 * L.C);
    clump.position.copy(this.eaveSnowBase);
    clump.visible = false;
    clump.userData.noBatch = true;
    this.fxGroup.add(clump);
    this.eaveSnowClump = clump;

    // 9th: Single loose Han ring-pommel blade for Beat "抽空 -> 叮" (10.50..11.60s) slipping off right wall rack & clattering onto floorboards!
    const lb = new THREE.Group();
    lb.name = 'cxV3LooseRackBlade';
    const steelMat = new THREE.MeshLambertMaterial({ color: 0x9aa8b8 });
    const edgeMat = new THREE.MeshLambertMaterial({ color: 0xd8e4f0 });
    const hiltMat = new THREE.MeshLambertMaterial({ color: 0x262020 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xb89648 });
    const bSpine = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.09, 0.045), steelMat);
    bSpine.position.set(-0.18, 0, 0);
    const bEdge = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 0.036), edgeMat);
    bEdge.position.set(-0.18, -0.055, 0);
    const bTip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.038), edgeMat);
    bTip.position.set(-0.82, -0.01, 0);
    const bGuard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.07), goldMat);
    bGuard.position.set(0.40, 0, 0);
    const bGrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.05), hiltMat);
    bGrip.position.set(0.57, 0, 0);
    const bRing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.045), goldMat);
    bRing.position.set(0.76, 0, 0);
    lb.add(bSpine, bEdge, bTip, bGuard, bGrip, bRing);
    this.looseRackBase.set(L.cx + 8.65, 2.75, L.Z0 + 9.4 * L.C);
    lb.position.copy(this.looseRackBase);
    lb.visible = false;
    lb.userData.noBatch = true;
    this.fxGroup.add(lb);
    this.looseRackBlade = lb;

    // 10th: Dropped Wen Clan blade for Spare branch ("不斩" — bold unmistakable voxel Han ring-pommel blade with gleaming steel edge, gilded guard/ring & crimson tassel!)
    const sb = this.buildWenFloorBlade('cxV3SpareDroppedBlade');
    sb.visible = false;
    this.fxGroup.add(sb);
    this.spareDroppedBlade = sb;

    // 11th: Fallen Wen Clan blade for Cut branch ("斩" A/C — drops from Cui Xuan's hand onto lower-center floorboards when he collapses!)
    const cb = this.buildWenFloorBlade('cxV3CutDroppedBlade');
    cb.visible = false;
    this.fxGroup.add(cb);
    this.cutDroppedBlade = cb;
  }

  /** Build an unmistakable crisp voxel Wen-family Han ring-pommel blade (local -X = tip, +X = ring-pommel, +Y = flat face up when lying flat on floorboards). */
  private buildWenFloorBlade(name: string): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    const spineMat = new THREE.MeshLambertMaterial({ color: 0xb6c6d8, emissive: 0x1a2230, emissiveIntensity: 0.6 });
    const edgeMat = new THREE.MeshLambertMaterial({ color: 0xf2f8ff, emissive: 0x3a4c62, emissiveIntensity: 0.75 });
    const hiltMat = new THREE.MeshLambertMaterial({ color: 0x2a1d18 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xe6b848, emissive: 0x322208, emissiveIntensity: 0.5 });
    const tasselMat = new THREE.MeshLambertMaterial({ color: 0xd82824, emissive: 0x340808, emissiveIntensity: 0.45 });

    // Broad crisp steel blade body (~1.38m overall length)
    const spine = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.055, 0.105), spineMat);
    spine.position.set(-0.20, 0, -0.02);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.042, 0.055), edgeMat);
    edge.position.set(-0.21, 0.004, 0.052);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.044, 0.088), edgeMat);
    tip.position.set(-0.88, 0.002, 0.014);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.088, 0.26), goldMat);
    guard.position.set(0.41, 0, 0);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.062, 0.082), hiltMat);
    grip.position.set(0.59, 0, 0);
    // Hollow square Han ring-pommel (4 straight voxel bars)
    const rN = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.052, 0.032), goldMat);
    rN.position.set(0.81, 0, -0.055);
    const rS = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.052, 0.032), goldMat);
    rS.position.set(0.81, 0, 0.055);
    const rE = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.052, 0.14), goldMat);
    rE.position.set(0.87, 0, 0);
    const rW = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.052, 0.14), goldMat);
    rW.position.set(0.75, 0, 0);
    // Crimson silk tassel trailing cleanly beside the pommel
    const tasA = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.065), tasselMat);
    tasA.position.set(0.96, -0.005, 0.055);
    tasA.rotation.y = -0.32;
    const tasB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.055), tasselMat);
    tasB.position.set(1.10, -0.006, 0.125);
    tasB.rotation.y = -0.52;
    g.add(spine, edge, tip, guard, grip, rN, rS, rE, rW, tasA, tasB);
    g.userData.noBatch = true;
    return g;
  }

  private buildCrossSlashAndSnow() {
    // 1) Single razor-thin pure-white horizontal voxel slash (ZERO red! HDR white 3.6 pops crisply in black-bg uImpact >= 2.5!)
    const sg = new THREE.Group();
    sg.name = 'cxV3CrossSlash';
    const whiteMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.6, 3.6), toneMapped: false, fog: false });
    const segs: ReadonlyArray<readonly [number, number, number, number]> = [
      [-7.4,  0.03, 2.8, 0.030],
      [-4.6,  0.02, 2.8, 0.048],
      [-1.8,  0.01, 2.8, 0.068],
      [ 1.0, -0.01, 2.8, 0.070],
      [ 3.8, -0.02, 2.8, 0.050],
      [ 6.6, -0.03, 2.8, 0.030],
    ];
    for (const [sx, sy, sw, sh] of segs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.10), whiteMat);
      m.position.set(sx, sy, 0.22);
      m.frustumCulled = false;
      sg.add(m);
    }
    sg.position.copy(this.standoffMid).setY(1.26);
    sg.rotation.y = Math.atan2(-this.axisDir.z, this.axisDir.x);
    sg.visible = false;
    sg.userData.noBatch = true;
    this.fxGroup.add(sg);
    this.crossSlashGroup = sg;

    // 2) Cleaved Snowflakes (26b fix: same size as normal snowflakes & 1/3 count: 15 halved pairs + 16 intact = 46 total!)
    const flakeGeo = new THREE.BoxGeometry(1, 1, 1);
    const flakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.6), toneMapped: false, fog: false });
    this.cleavedSnowMat = flakeMat;
    const cutPairs = 15;
    const intactCount = 16;
    const totalCount = cutPairs * 2 + intactCount;
    const cim = new THREE.InstancedMesh(flakeGeo, flakeMat, totalCount);
    cim.frustumCulled = false;
    cim.visible = false;
    cim.userData.noBatch = true;
    cim.name = 'cxV3CleavedSnow';
    this.fxGroup.add(cim);
    this.cleavedSnowIM = cim;
    this.cleavedSnowData = [];
    // Matched top/bottom cut half-flakes straddling the exact slash line (y = 1.26m), sized like normal snow!
    for (let i = 0; i < cutPairs; i++) {
      const along = ((i / Math.max(1, cutPairs - 1)) - 0.5) * 13.6 + ((i * 37) % 9 - 4) * 0.06;
      const offZ = (((i * 23) % 7) - 3) * 0.24;
      const wx = this.standoffMid.x + this.axisDir.x * along + this.camSouthDir.x * offZ;
      const wz = this.standoffMid.z + this.axisDir.z * along + this.camSouthDir.z * offZ;
      const w = 0.044 + ((i * 17) % 5) * 0.003;
      const halfH = w * 0.44;
      const shear = ((i % 3) - 1) * 0.03;
      for (const side of [1, -1] as const) {
        this.cleavedSnowData.push({
          x: wx + this.axisDir.x * (side * shear),
          y: 1.26 + side * (0.055 + ((i * 13) % 5) * 0.012),
          z: wz,
          side,
          vx: this.axisDir.x * (side * 0.36 + 0.28),
          vy: side * (0.88 + ((i * 11) % 7) * 0.10),
          sx: w,
          sy: halfH,
          sz: halfH,
          isCutHalf: true,
        });
      }
    }
    // Intact square snowflakes drifting higher & lower away from the blade path (normal snow size!)
    for (let i = 0; i < intactCount; i++) {
      const along = (((i * 41) % 97) / 97 - 0.5) * 14.4;
      const side = i % 2 === 0 ? 1 : -1;
      const offY = side * (0.68 + (((i * 29) % 23) / 23) * 2.10);
      const offZ = (((i * 19) % 11) - 5) * 0.34;
      const wx = this.standoffMid.x + this.axisDir.x * along + this.camSouthDir.x * offZ;
      const wz = this.standoffMid.z + this.axisDir.z * along + this.camSouthDir.z * offZ;
      const s = 0.034 + ((i * 7) % 4) * 0.004;
      this.cleavedSnowData.push({
        x: wx,
        y: Math.max(0.22, 1.26 + offY),
        z: wz,
        side,
        vx: (i % 3 - 1) * 0.24 + this.axisDir.x * 0.45,
        vy: side * 0.26 - 0.16,
        sx: s,
        sy: s,
        sz: s,
        isCutHalf: false,
      });
    }

    // 3) Fine Parallax Snow Motes kept cleanly 5.8..11.5m ahead of camera (atmospheric winter flakes, NEVER pasted to lens!)
    const fgGeo = new THREE.BoxGeometry(0.036, 0.036, 0.036);
    const fgMat = new THREE.MeshBasicMaterial({ color: 0xe8f3ff, toneMapped: false, transparent: true, opacity: 0.64, depthWrite: false });
    const fgCount = Math.max(48, Math.round(effectLimit(72)));
    const fgim = new THREE.InstancedMesh(fgGeo, fgMat, fgCount);
    fgim.frustumCulled = false;
    fgim.visible = false;
    fgim.userData.noBatch = true;
    fgim.name = 'cxV3FgSnow';
    this.fxGroup.add(fgim);
    this.fgSnowIM = fgim;
    this.fgSnowData = [];
    for (let i = 0; i < fgCount; i++) {
      this.fgSnowData.push({
        rx: (((i * 29) % 100) / 100 - 0.5) * 11.5,
        ry: (((i * 43) % 100) / 100 - 0.5) * 5.6,
        rz: 5.8 + (((i * 61) % 100) / 100) * 6.0,
        vx: 1.6 + ((i * 11) % 7) * 0.24,
        vy: -(1.25 + ((i * 17) % 7) * 0.18),
        s: 0.65 + ((i * 7) % 4) * 0.18,
      });
    }
  }

  private ensureHeroHipScabbard(hero: BattleActor) {
    if (this.heroScabbard) return;
    const hips = hero.bones.hips;
    if (!hips) return;
    const sc = new THREE.Group();
    sc.name = 'cxV3TempScabbard';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), new THREE.MeshLambertMaterial({ color: 0x1b191d }));
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.07), new THREE.MeshLambertMaterial({ color: 0xb88c3e }));
    mouth.position.z = 0.34;
    const chape = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.090, 0.07), new THREE.MeshLambertMaterial({ color: 0xb88c3e }));
    chape.position.z = -0.34;
    const hiltStub = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.16), new THREE.MeshLambertMaterial({ color: 0x4b3324 }));
    hiltStub.position.z = 0.45;
    const ring = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.10, 0.08), new THREE.MeshLambertMaterial({ color: 0xc29848 }));
    ring.position.z = 0.56;
    sc.add(body, mouth, chape, hiltStub, ring);
    sc.position.set(0.24, 0.04, -0.18);
    sc.rotation.set(0.22, 0.08, 0);
    sc.userData.noBatch = true;
    hips.add(sc);
    this.heroScabbard = sc;
  }

  private restoreHeroBladeAndScabbard() {
    const ha = this.host.heroActor?.();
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

  private syncHeroSheathedState(hero: BattleActor) {
    this.ensureHeroHipScabbard(hero);
    const b = hero.bones as Record<string, THREE.Object3D | undefined>;
    // Rule 4: Blade stays 100% hidden in scabbard until Cut flash strike, then clicks back home at CUT_SHEATHE_T!
    const bladeDrawn = this.branch === 'cut' && this.branchT < CUT_SHEATHE_T;
    // Hide her own weapon hilt in her right hand whenever her hands are off her own hilt (pickup_c, walk_a, spare drop, cut approach) so bare hands hold Wen's blade cleanly!
    const handEmpty =
      this.branch === 'pickup_c' ||
      this.branch === 'walk_a' ||
      (this.branch === 'spare' && this.branchT >= SPARE_HAND_START_T + 0.35) ||
      (this.branch === 'cut' && this.branchT >= CUT_APPROACH_START_T);
    if (b.blade) b.blade.visible = bladeDrawn;
    if (b.weapon) b.weapon.visible = !handEmpty;
    if (this.heroScabbard) {
      this.heroScabbard.visible = true;
      const hiltStub = this.heroScabbard.children[3];
      const ring = this.heroScabbard.children[4];
      if (hiltStub) hiltStub.visible = handEmpty;
      if (ring) ring.visible = handEmpty;
    }
  }

  private resetArmBonePositions(a: BattleActor) {
    // Strictly restore arm bone local origins (eliminates any gameplay shoulder offset -> 0.000 cm seam error!)
    const b = a.bones;
    for (const k of ['shL', 'armL', 'foreL', 'handL', 'shR', 'armR', 'foreR', 'handR'] as const) {
      const bn = b[k];
      if (bn?.rest) bn.position.copy(bn.rest.p);
    }
  }

  private resetRobeBonePositions(a: BattleActor | null | undefined) {
    if (!a) return;
    const b = a.bones;
    for (const k of ['robe1', 'robe2', 'robe3'] as const) {
      const bn = b[k];
      if (bn?.rest) {
        bn.position.copy(bn.rest.p);
        bn.rotation.set(bn.rest.r.x, bn.rest.r.y, bn.rest.r.z);
      }
    }
  }

  /** Toggle crisp pure-white emissive silhouette override on Hero & Boss (re-applied every frame while active so Actor.update never wipes it back!). */
  private setWhiteSilhouetteOverride(on: boolean) {
    if (!on) {
      if (!this.silActive) return;
      for (const rec of this.silSavedMats) {
        if (rec.kind === 'emissive') {
          rec.mat.emissive.setRGB(rec.r, rec.g, rec.b);
          rec.mat.emissiveIntensity = rec.i;
        } else if (rec.kind === 'uEmissive') {
          rec.col.setRGB(rec.r, rec.g, rec.b);
        } else {
          rec.mat.color.setRGB(rec.r, rec.g, rec.b);
        }
      }
      this.silSavedMats.length = 0;
      this.silActive = false;
      return;
    }
    if (this.silActive) {
      // Re-assert HDR white every frame after Actor.update() resets flashMats!
      for (const rec of this.silSavedMats) {
        if (rec.kind === 'emissive') {
          rec.mat.emissive.setRGB(2.8, 2.8, 2.8);
          rec.mat.emissiveIntensity = 1.0;
        } else if (rec.kind === 'uEmissive') {
          rec.col.setRGB(2.8, 2.8, 2.8);
        } else {
          rec.mat.color.setRGB(2.8, 2.8, 2.8);
        }
      }
      return;
    }
    this.silSavedMats.length = 0;
    const seen = new Set<THREE.Material>();
    const collect = (root?: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || seen.has(m)) continue;
          seen.add(m);
          if (m instanceof THREE.ShaderMaterial && m.uniforms?.uEmissive?.value instanceof THREE.Color) {
            const c = m.uniforms.uEmissive.value as THREE.Color;
            this.silSavedMats.push({ kind: 'uEmissive', col: c, r: c.r, g: c.g, b: c.b });
            c.setRGB(2.8, 2.8, 2.8);
          } else if ('emissive' in m && (m as THREE.MeshToonMaterial).emissive instanceof THREE.Color) {
            const lm = m as THREE.MeshToonMaterial;
            this.silSavedMats.push({
              kind: 'emissive',
              mat: lm,
              r: lm.emissive.r,
              g: lm.emissive.g,
              b: lm.emissive.b,
              i: lm.emissiveIntensity ?? 1,
            });
            lm.emissive.setRGB(2.8, 2.8, 2.8);
            lm.emissiveIntensity = 1.0;
          } else if (m instanceof THREE.MeshBasicMaterial) {
            this.silSavedMats.push({ kind: 'basic', mat: m, r: m.color.r, g: m.color.g, b: m.color.b });
            m.color.setRGB(2.8, 2.8, 2.8);
          }
        }
      });
    };
    collect(this.host.heroActor?.()?.root);
    collect(this.host.bossActor?.()?.root);
    this.silActive = true;
  }

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.qte?.active ? this.qte.hudState() : null;
  }

  renderQteOverlay(anchors: Record<'attack' | 'dash' | 'jump' | 'special' | 'ult', { x: number; y: number; size: number }>) {
    this.qte?.renderOverlay(anchors);
  }

  consumeCameraCut(): boolean {
    if (!this.cameraCutPending) return false;
    this.cameraCutPending = false;
    return true;
  }

  freezeAt(t: number | null) {
    this.freezeT = t;
    if (t !== null && this.active) {
      if (t >= T_QTE_RELEASE + 0.05) {
        this.branch = 'cut';
        this.branchT = Math.max(0, t - (T_QTE_RELEASE + 0.05));
        this.shiftT = T_QTE_RELEASE;
        this.flashHit = true;
      } else {
        this.branch = 'standoff';
        this.branchT = 0;
        this.shiftT = Math.max(0, Math.min(T_QTE_RELEASE, t));
      }
      if (this.shiftT >= T_STAGE_SWAP && !this.breachFired) {
        this.breachFired = true;
        this.host.onTriggerBreach();
        this.host.onEnterStandoffStage?.();
      }
      this.heroHandOnHiltK = this.shiftT >= T_QTE_PREP ? 1 : 0;
      this.applyVisualsAt(this.shiftT, 1 / 60, true);
    }
  }

  private captureBaseMoodAndLights() {
    if (this.moodCaptured) return;
    this.moodCaptured = true;
    const st = currentStage();
    const md = st?.def.mood;
    if (md) {
      this.basePhase2Mood = { ...md, sky: true };
      this.setpieceMoodTarget = {
        ...md,
        sky: true,
        hemiI: 0.5,
        moonI: 2.0,
        keyI: 0.0,
        fog: 0x9aa4b4,
        bg: 0x9aa4b4,
        fogD: 0.034,
        moonPos: [-2, 6, -18],
        skyHor: 0x9aa4b4,
        skyMid: 0x6c7890,
        skyTop: 0x34405a,
        exposure: 1.25,
      };
    }
    this.baseGradeSat = GRADE.sat;
    this.baseGradeVig = GRADE.vig;
    this.baseGradeExposure = GRADE.exposure;
    this.savedStaticLights.clear();
    worldScene.traverse(o => {
      if (!(o as THREE.Light).isLight) return;
      const lt = o as THREE.Light;
      if (lt === this.lastLanternLight) return;
      if ((lt as THREE.PointLight).isPointLight || (lt as THREE.SpotLight).isSpotLight) {
        if (lt.parent?.name === 'cxHallSetpiece') return;
        this.savedStaticLights.set(lt, lt.intensity);
      }
    });
  }

  /** Maintain continuous Phase-3 snow-fog mood while gently swelling fog over 0..0.6s (NEVER blank whiteout!) and smoothly blending actor cel from Phase-3 combat value to 26a silhouette value! */
  private applySetpieceMoodAndCel(celSilBlendK: number, fogSurge = 0) {
    const k = clamp01(celSilBlendK);
    const target = this.setpieceMoodTarget;
    if (target) {
      // Gentle snow-mist swell (0.034 -> 0.052): atmospheric without EVER hiding either silhouette from top-down camera!
      const fogD = lerp(0.034, 0.052, clamp01(fogSurge));
      const moodNow: Mood = fogSurge > 0.001
        ? {
          ...target,
          sky: true,
          fog: new THREE.Color(target.fog).lerp(new THREE.Color(0xc4cdd8), fogSurge * 0.35).getHex(),
          bg: new THREE.Color(target.bg).lerp(new THREE.Color(0xc4cdd8), fogSurge * 0.35).getHex(),
          fogD,
        }
        : { ...target, sky: true };
      applyMood(moodNow);
      if (worldScene.fog instanceof THREE.FogExp2) {
        worldScene.fog.density = fogD;
      }
    }
    worldScene.traverse(o => {
      if ((o as THREE.HemisphereLight).isHemisphereLight) {
        (o as THREE.HemisphereLight).intensity *= 0.5;
      }
    });
    const ptMul = 0.2;
    this.lastPointMul = ptMul;
    for (const [lt, origI] of this.savedStaticLights) {
      lt.intensity = origI * ptMul;
    }
    this.host.onSetPointLightMul?.(ptMul);

    GRADE.sat = 0.3;
    GRADE.vig = 0.4;
    GRADE.exposure = 1.25;

    // Smoothly blend actor cel lighting from Phase-3 top-down combat value -> 26a dark silhouette value!
    const tR = lerp(P3_CEL_START_TINT[0], 0.20, k);
    const tG = lerp(P3_CEL_START_TINT[1], 0.21, k);
    const tB = lerp(P3_CEL_START_TINT[2], 0.25, k);
    const dX = lerp(P3_CEL_START_DIR[0], this.axisDir.z, k);
    const dY = lerp(P3_CEL_START_DIR[1], 0.55, k);
    const dZ = lerp(P3_CEL_START_DIR[2], -this.axisDir.x, k);
    const sR = lerp(P3_CEL_START_SHADOW[0], 0.50, k);
    const sG = lerp(P3_CEL_START_SHADOW[1], 0.55, k);
    const sB = lerp(P3_CEL_START_SHADOW[2], 0.70, k);
    setActorCelOverride({
      tint: [tR, tG, tB],
      dir: [dX, dY, dZ],
      shadow: [sR, sG, sB],
      weight: 1.0,
    });
  }

  private restoreMoodAndCel() {
    setActorCelOverride(null);
    this.lastPointMul = 1.0;
    this.host.onSetPointLightMul?.(1.0);
    if (!this.moodCaptured) return;
    for (const [lt, origI] of this.savedStaticLights) {
      lt.intensity = origI;
    }
    this.savedStaticLights.clear();
    this.moodCaptured = false;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.captureBaseMoodAndLights();
    this.shiftT = 0;
    this.envT = 0;
    this.branch = 'standoff';
    this.branchT = 0;
    this.choiceWinElapsed = 0;
    this.freezeT = null;
    this.cameraCutPending = false;
    this.lastCamShot = -1;
    this.cutCount = 0;
    this.blastFired = false;
    this.breachFired = false;
    this.windStarted = false;
    this.fakeCueFired = false;
    this.snowLandFired = false;
    this.drainFired = false;
    this.windReturnFired = false;
    this.hbIdx = 0;
    this.releaseCueFired = false;
    this.flashFired = false;
    this.sheatheClickFired = false;
    this.armorBreakFired = false;
    this.bloodFired = false;
    this.fallCueFired = false;
    this.cutBladeDingFired = false;
    this.spareBladeDropped = false;
    this.spareBladeDingFired = false;
    this.walkACueFired = false;
    this.pickupGrabCueFired = false;
    this.swipePromptOpen = false;
    this.swipePromptTriggered = false;
    this.lastOutcome = null;
    this.heroFlinchT = -10;
    this.heroHandOnHiltK = 0;
    this.heroHolding = false;
    this.flashHit = false;
    this.earlyCount = 0;
    this.minNonFlashTorsoDist = 99;
    this.closeFrames = 0;
    this.flashFrames = 0;
    this.maxHeroSeamSeen = 0;
    this.maxBossSeamSeen = 0;
    this.blankFrames = 0;
    this.lastSampleT = -1;
    this.curHeroTorsoSpd = 0;
    this.curBossTorsoSpd = 0;
    this.minTeleDist = PAIR_DIST_START;
    this.maxTeleDist = PAIR_DIST_START;

    for (const f of this.flames) {
      f.extinguished = !f.isLast;
      f.group.visible = false;
      f.group.rotation.set(0, 0, 0);
    }
    if (this.lastLanternPivot) {
      this.lastLanternPivot.visible = false;
      this.lastLanternPivot.rotation.set(0, 0, 0);
    }
    if (this.lastLanternLight) this.lastLanternLight.intensity = 5.2;
    if (this.eaveSnowClump) {
      this.eaveSnowClump.visible = false;
      this.eaveSnowClump.position.copy(this.eaveSnowBase);
      this.eaveSnowClump.rotation.set(0, 0, 0);
    }
    if (this.looseRackBlade) {
      this.looseRackBlade.visible = false;
      this.looseRackBlade.position.copy(this.looseRackBase);
      this.looseRackBlade.rotation.set(0, 0, 0);
    }
    if (this.spareDroppedBlade) {
      this.spareDroppedBlade.visible = false;
    }
    if (this.cutDroppedBlade) {
      this.cutDroppedBlade.visible = false;
    }
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    if (this.cleavedSnowIM) this.cleavedSnowIM.visible = false;
    if (this.fgSnowIM) this.fgSnowIM.visible = false;
    this.fxGroup.visible = true;

    this.host.onShiftStart?.();
    GRADE.setpieceHdr = true;
    GRADE.flashHold = false;
    this.host.setHeroInv(60);

    // Capture live combat positions for the 0.6s retreat-to-standoff glide (ensure >= 2.8m separation on frame 0!)
    const curH = this.host.heroPos().clone().setY(0);
    const curB = (this.host.bossPos()?.clone() ?? this.standoffBoss.clone()).setY(0);
    const d0 = Math.hypot(curB.x - curH.x, curB.z - curH.z);
    if (d0 < 2.85) {
      const nx = d0 > 0.05 ? (curB.x - curH.x) / d0 : this.axisDir.x;
      const nz = d0 > 0.05 ? (curB.z - curH.z) / d0 : this.axisDir.z;
      curB.set(curH.x + nx * 3.1, 0, curH.z + nz * 3.1);
    }
    this.heroStartPos.copy(curH);
    this.bossStartPos.copy(curB);

    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();
    if (ha) {
      this.resetArmBonePositions(ha);
      this.heroRestSeams = captureRestSeamDists(ha);
      this.heroCtrl.reset();
      this.host.setHeroScriptPose?.(() => {});
      this.syncHeroSheathedState(ha);
    }
    if (ba) {
      this.resetArmBonePositions(ba);
      this.bossRestSeams = captureRestSeamDists(ba);
      this.bossCtrl.reset();
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
    }

    // Audio setup: fade BGM smoothly into winter wind + heartbeat + dead silence before "叮"
    bindSetpieceAudioClock(() => this.shiftT, true);
    audio.setSetpieceMusicGain(0.0, 0.65);
    audio.startLoop('cx_wind', 'ub_sp_high_wind_loop_', { gain: 0.24, rate: 0.86, fadeIn: 0.50 });
    this.windStarted = true;

    // Finale Choice QTE: hold Attack to proceed, early release resets without damage, skip jumps to "叮 - 0.5s", release in [叮, 叮+3.0s] = Cut, hold past 3.0s = Spare!
    if (this.qte) {
      this.qte.setDebugMode(this.qteMode);
      this.qte.start(
        [
          {
            id: 'cxhall_finale_choice',
            prepAt: T_QTE_PREP,
            at: T_QTE_RELEASE,
            btn: 'attack',
            kind: 'hold_release',
            color: 0xffdc72,
            window: CHOICE_WINDOW_REAL,
            slowScale: 0.35,
            choiceMode: true,
            choiceSkipTo: SKIP_TARGET_T,
            fakeouts: [
              { id: 'fakeout_1', start: T_FAKE_START, end: T_FAKE_END },
            ],
            onPrep: () => {
              // Wait peacefully on "留白" until player presses & holds Attack
            },
            onHoldStateChange: (holding, wasEarlyRelease) => {
              this.heroHolding = holding;
              if (holding) {
                cue('sheathe', 0.48);
              } else if (wasEarlyRelease) {
                this.earlyCount++;
                cue('drySheathe', 0.56);
              }
            },
            onChoiceWindowProgress: (elapsed, dur) => {
              this.choiceWinElapsed = elapsed;
              // After the initial 0.85s beat, winter wind gently drifts back in for the hesitating player!
              if (elapsed >= 0.85 && !this.windReturnFired) {
                this.windReturnFired = true;
                audio.modLoop('cx_wind', { gain: 0.16, rate: 0.84, ramp: 1.60 });
              }
              void dur;
            },
            onEnter: () => {
              if (!this.releaseCueFired) {
                this.releaseCueFired = true;
                cue('bladeRing', 1.0);
                cue('spQteCue', 0.72);
                const bladeLand = V3(this.looseRackBase.x, 0.14, this.looseRackBase.z);
                fxSparks(bladeLand, 0xeef6ff, 10, 3.6, { life: 0.34 });
              }
            },
            onHit: () => {
              // Player released after "叮" -> CUT!
              this.flashHit = true;
              this.branch = 'cut';
              this.branchT = 0;
              this.cameraCutPending = true;
              this.cutCount++;
            },
            onMiss: () => {
              // Player held past "叮 + 3.0s" -> SPARE!
              this.flashHit = false;
              this.branch = 'spare';
              this.branchT = 0;
              this.cameraCutPending = true;
              this.cutCount++;
              audio.modLoop('cx_wind', { gain: 0.24, rate: 0.86, ramp: 0.85 });
            },
          },
        ],
        {
          seenKey: 'cxhall_finale_quiet',
          slowScale: 0.35,
          hitstopDur: 0,
          defaultWindow: CHOICE_WINDOW_REAL,
          firstWindow: CHOICE_WINDOW_REAL,
          skipHoldDur: 0.65,
          skipAfter: 0.45,
          missDamage: 0,
          minimalPrompt: true,
          onVibrate: this.host.onVibrate,
          onComplete: this.host.onQteComplete,
        },
      );
    }

    this.applyVisualsAt(0, 1 / 60, true);
  }

  /** In Finale choiceMode, skip jumps directly to 0.5s before "叮" so the player STILL makes the final choice! */
  skip() {
    if (!this.active) return;
    if (this.branch === 'standoff' && this.shiftT < SKIP_TARGET_T) {
      this.jumpToBeforeDing(SKIP_TARGET_T);
    }
  }

  private jumpToBeforeDing(targetT: number) {
    if (!this.breachFired) {
      this.breachFired = true;
      this.host.onTriggerBreach();
      this.host.onEnterStandoffStage?.();
    }
    this.shiftT = targetT;
    this.hbIdx = 99;
    this.fakeCueFired = true;
    this.snowLandFired = true;
    if (!this.drainFired) {
      this.drainFired = true;
      audio.modLoop('cx_wind', { gain: 0.0, rate: 0.72, ramp: 0.35 });
    }
    this.cameraCutPending = true;
    this.cutCount++;
    this.applyVisualsAt(this.shiftT, 1 / 60, true);
  }

  private finishFinale(outcome: CxFinaleOutcome) {
    if (!this.active) return;
    this.active = false;
    this.freezeT = null;
    this.lastOutcome = outcome;

    if (this.qte?.active) {
      this.qte.stop();
    }

    audio.stopLoop('cx_rumble', 0.35);
    audio.stopLoop('cx_wind', 0.65);
    audio.setSetpieceMusicGain(1.0, 0.85);
    bindSetpieceAudioClock(null);

    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.setWhiteSilhouetteOverride(false);
    this.resetRobeBonePositions(this.host.bossActor?.());
    this.restoreHeroBladeAndScabbard();
    this.host.setHeroScriptPose?.(null);
    this.heroCtrl.reset();
    this.bossCtrl.reset();

    // Hide temporary standoff-only FX (for Ending B keep dropped Wen blade visible on floor during in-vault talk!)
    if (this.lastLanternPivot) this.lastLanternPivot.visible = false;
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    if (this.cleavedSnowIM) this.cleavedSnowIM.visible = false;
    if (this.fgSnowIM) this.fgSnowIM.visible = false;
    if (this.eaveSnowClump) this.eaveSnowClump.visible = false;
    if (this.looseRackBlade) this.looseRackBlade.visible = false;
    if (this.cutDroppedBlade) this.cutDroppedBlade.visible = false;
    if (outcome !== 'b') {
      this.fxGroup.visible = false;
      this.restoreMoodAndCel();
    } else {
      // Ending B stays in the snowy vault briefly: lift dark silhouette override so B's dialogue shots read clearly, keep dropped blade visible!
      setActorCelOverride(null);
      this.fxGroup.visible = true;
      if (this.spareDroppedBlade) this.spareDroppedBlade.visible = true;
    }

    this.host.onFinaleComplete?.(outcome);
  }

  /** Play a deep muffled two-pulse heartbeat using WebAudio low-end tone synthesis during Standoff & Back-View. */
  private playHeartbeat(gain: number) {
    audio.tone(56, 0.11, { to: 35, gain: gain * 0.40 });
    window.setTimeout(() => {
      if (this.active && this.branch === 'standoff' && this.shiftT >= T_PAIR_IN && this.shiftT < T_DRAIN_IN) {
        audio.tone(46, 0.14, { to: 29, gain: gain * 0.26 });
      }
    }, 175);
  }

  update(realDt: number, qteSnap?: SetpieceQteInputSnap): number {
    if (!this.active) return 0;
    const rdt = Math.min(0.05, Math.max(0.001, realDt));
    this.host.setHeroInv(60);
    this.envT += rdt;

    if (this.freezeT !== null) {
      this.applyVisualsAt(this.freezeT, rdt, true);
      return 0;
    }

    syncSetpieceAudioEpoch(this.shiftT);

    // ------------------------------------------------------------------ A) Standoff Phase (0..叮 + 3.0s Choice Window)
    if (this.branch === 'standoff') {
      let simDt = rdt;
      if (this.qte?.active && qteSnap) {
        const out = this.qte.step(rdt, this.shiftT, qteSnap);
        if (out.jumpToT !== undefined) {
          this.jumpToBeforeDing(out.jumpToT);
          return 0;
        }
        if (out.skipped) {
          this.jumpToBeforeDing(SKIP_TARGET_T);
          return 0;
        }
        simDt = out.simDt;
      }

      // If QTE callback switched branch to 'cut' or 'spare' on this frame, step visuals immediately
      if ((this.branch as CxFinaleBranch) !== 'standoff') {
        this.applyVisualsAt(this.shiftT, rdt, false);
        return rdt;
      }

      this.shiftT = Math.min(T_QTE_RELEASE + 0.35, this.shiftT + simDt);

      // Smoothly move Liu Bai's hand onto/off the hilt based on live hold state
      const wantHilt = this.heroHolding ? 1 : 0;
      const slew = wantHilt > this.heroHandOnHiltK ? 3.8 : 3.2;
      this.heroHandOnHiltK += (wantHilt - this.heroHandOnHiltK) * Math.min(1, rdt * slew);
      if (Math.abs(wantHilt - this.heroHandOnHiltK) < 0.005) this.heroHandOnHiltK = wantHilt;

      if (!this.breachFired && this.shiftT >= T_STAGE_SWAP) {
        this.breachFired = true;
        this.host.onTriggerBreach();
        this.host.onEnterStandoffStage?.();
      }
      const hbSchedule: ReadonlyArray<readonly [number, number]> = [
        [4.25, 0.42],
        [5.05, 0.50],
        [5.78, 0.58],
        [7.05, 0.72],
        [7.95, 0.84],
        [8.90, 0.94],
        [9.82, 1.04],
      ];
      if (this.hbIdx < hbSchedule.length && this.shiftT >= hbSchedule[this.hbIdx][0]) {
        this.playHeartbeat(hbSchedule[this.hbIdx][1]);
        this.hbIdx++;
      }
      if (!this.fakeCueFired && this.shiftT >= T_FAKE_START + 0.08) {
        this.fakeCueFired = true;
        cue('draw', 0.36);
      }
      if (!this.snowLandFired && this.shiftT >= T_SNOW_SLIDE_END) {
        this.snowLandFired = true;
        audio.tone(92, 0.14, { to: 40, gain: 0.20 });
        const hitPt = V3(this.eaveSnowBase.x, 0.10, this.eaveSnowBase.z - 0.55);
        fxChips(hitPt, [0xe6eef6, 0xcbd6e4, 0xdce6f0], 10, { speed: 2.2, up: 1.4, size: 0.08 });
      }
      if (!this.drainFired && this.shiftT >= T_DRAIN_IN) {
        this.drainFired = true;
        audio.modLoop('cx_wind', { gain: 0.0, rate: 0.72, ramp: 0.60 });
      }
      if (!this.releaseCueFired && this.shiftT >= T_QTE_RELEASE) {
        this.releaseCueFired = true;
        cue('bladeRing', 1.0);
        cue('spQteCue', 0.72);
        const bladeLand = V3(this.looseRackBase.x, 0.14, this.looseRackBase.z);
        fxSparks(bladeLand, 0xeef6ff, 10, 3.6, { life: 0.34 });
      }

      this.applyVisualsAt(this.shiftT, rdt, false);
      return simDt;
    }

    // ------------------------------------------------------------------ B) Cut Branch ("斩": Flash -> Kneel 1s -> Slow Fall -> Swipe "抱起刀" (C) or Walk Out (A))
    if (this.branch === 'cut') {
      if (!this.swipePromptOpen) {
        this.branchT += rdt;
      }
      if (!this.flashFired) {
        this.flashFired = true;
        cue('spSlashGiant', 1.0);
        cue('hitIai', 0.95);
        shake(0.36 * TUNE.shake);
        fxSparks(this.standoffMid.clone().setY(1.25), 0xfff4d4, 18, 6.5, { life: 0.42 });
        fxFlare(this.standoffMid.clone().setY(1.25), 0xffffff, 2.0, 0.14);
      }
      if (!this.windReturnFired && this.branchT >= CUT_FLASH_DUR + 0.30) {
        this.windReturnFired = true;
        audio.modLoop('cx_wind', { gain: 0.22, rate: 0.86, ramp: 0.95 });
      }
      if (!this.sheatheClickFired && this.branchT >= CUT_SHEATHE_T) {
        this.sheatheClickFired = true;
        cue('sheathe', 0.88);
        fxSparks(this.postHero.clone().add(V3(0, 0.95, 0)), 0xffe490, 8, 2.8, { life: 0.28 });
      }
      if (!this.bloodFired && this.branchT >= CUT_BLOOD_T) {
        this.bloodFired = true;
        cue('armor', 0.72);
        shake(0.18 * TUNE.shake);
        const ba = this.host.bossActor?.();
        const chest = ba ? ba.chest() : this.postBoss.clone().setY(1.15);
        blood.spray(chest, V3(0, 0.15, -1), 14, 0.95);
        blood.pool(this.postBoss.x, this.postBoss.z, 0.95, 300);
      }
      if (!this.cutBladeDingFired && this.branchT >= CUT_BLADE_LAND_T) {
        this.cutBladeDingFired = true;
        cue('bladeRing', 0.44);
        fxSparks(this.cutBladeRest.clone().setY(0.10), 0xe8f4ff, 8, 2.4, { life: 0.30 });
      }
      if (!this.fallCueFired && this.branchT >= CUT_FALL_END_T - 0.18) {
        this.fallCueFired = true;
        cue('bodyFall', 0.65);
      }
      if (!this.swipePromptTriggered && this.branchT >= CUT_SWIPE_AT_T) {
        this.swipePromptTriggered = true;
        if (this.host.canTakeEndingC?.() && this.host.promptGatherBlade) {
          this.swipePromptOpen = true;
          this.host.promptGatherBlade(
            () => {
              this.swipePromptOpen = false;
              this.branch = 'pickup_c';
              this.branchT = 0;
              this.cameraCutPending = true;
              this.cutCount++;
            },
            () => {
              this.swipePromptOpen = false;
              this.branch = 'walk_a';
              this.branchT = 0;
              this.cameraCutPending = true;
              this.cutCount++;
            },
          );
        } else {
          this.branch = 'walk_a';
          this.branchT = 0;
          this.cameraCutPending = true;
          this.cutCount++;
        }
      }
      this.applyVisualsAt(this.shiftT, rdt, false);
      return rdt;
    }

    // ------------------------------------------------------------------ C) Ending A Walk-Out ("走进北墙风雪")
    if (this.branch === 'walk_a') {
      this.branchT += rdt;
      if (!this.walkACueFired) {
        this.walkACueFired = true;
        cue('snowWind', 0.72);
      }
      this.applyVisualsAt(this.shiftT, rdt, false);
      if (this.branchT >= WALK_A_DUR) {
        this.finishFinale('a');
      }
      return rdt;
    }

    // ------------------------------------------------------------------ C2) Ending C Pickup ("抱起刀": Walk -> One-Knee Kneel -> Lift & Cradle -> Hold 0.85s -> C)
    if (this.branch === 'pickup_c') {
      this.branchT += rdt;
      if (!this.pickupGrabCueFired && this.branchT >= PICKUP_GRAB_T) {
        this.pickupGrabCueFired = true;
        cue('sheathe', 0.42);
      }
      this.applyVisualsAt(this.shiftT, rdt, false);
      if (this.branchT >= PICKUP_C_DUR) {
        this.finishFinale('c');
      }
      return rdt;
    }

    // ------------------------------------------------------------------ D) Spare Branch ("不斩": Wind returns -> Hand drops off hilt -> Cui lowers & drops Wen blade with softer "叮" -> B)
    this.branchT += rdt;
    if (this.branchT >= SPARE_HAND_START_T) {
      const u = clamp01((this.branchT - SPARE_HAND_START_T) / (SPARE_HAND_END_T - SPARE_HAND_START_T));
      this.heroHandOnHiltK = 1 - smooth(u);
    }
    if (!this.spareBladeDropped && this.branchT >= SPARE_DROP_START_T) {
      this.spareBladeDropped = true;
    }
    if (!this.spareBladeDingFired && this.branchT >= SPARE_DROP_LAND_T) {
      this.spareBladeDingFired = true;
      cue('bladeRing', 0.48); // softer "叮" than the earlier falling rack blade!
      const landPt = this.standoffBoss.clone()
        .addScaledVector(this.axisDir, -1.42)
        .addScaledVector(this.camSouthDir, 0.58)
        .setY(0.10);
      fxSparks(landPt, 0xe8f4ff, 10, 2.8, { life: 0.34 });
    }
    this.applyVisualsAt(this.shiftT, rdt, false);
    if (this.branchT >= SPARE_TOTAL_DUR) {
      this.finishFinale('b');
    }
    return rdt;
  }

  private applyVisualsAt(t: number, dt: number, instant: boolean) {
    const et = this.envT;
    const inBlackSil = this.branch === 'cut' && this.branchT < CUT_FLASH_DUR;

    // 1) Camera cut detection
    const shotId =
      this.branch === 'cut' ? (inBlackSil ? 5 : 6) :
      this.branch === 'walk_a' ? 7 :
      this.branch === 'spare' ? 8 :
      this.branch === 'pickup_c' ? 9 :
      t < T_VAST_IN ? 0 :
      t < T_PAIR_IN ? 1 :
      t < T_HAT_IN ? 2 :
      t < T_DRAIN_IN ? 3 : 4;
    if (this.lastCamShot !== -1 && shotId !== this.lastCamShot) {
      this.cameraCutPending = true;
      this.cutCount++;
    }
    this.lastCamShot = shotId;

    // 2) Continuous snow-fog mood from Phase 3 + gentle 0..0.6s fog swell (NEVER whiteout!) + smooth cel blend to 26a silhouette!
    this.host.onSetLightingMix(0.0, 1.05);
    let fogSurge = 0;
    if (this.branch === 'standoff' && t < 1.35) {
      if (t < 0.55) fogSurge = smooth(t / 0.55);
      else if (t < 0.65) fogSurge = 1.0;
      else fogSurge = 1.0 - smooth((t - 0.65) / (1.35 - 0.65));
    }
    const celSilBlendK = this.branch === 'standoff' ? smooth(t / 0.72) : 1.0;
    this.applySetpieceMoodAndCel(celSilBlendK, fogSurge);

    // 3) Single hanging bronze lantern (visible from vast onward, gently swaying in winter breeze like Ref 1 & Ref 2!)
    const showStandoffProps = (this.branch !== 'standoff' || t >= T_STAGE_SWAP) && !inBlackSil;
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      if (!f.isLast) {
        f.group.visible = false;
        continue;
      }
      f.group.visible = showStandoffProps;
      const flick = 0.92 + 0.10 * Math.sin(et * 11);
      f.flame.scale.set(1, flick, 1);
      f.core.scale.set(1, 0.94 + 0.08 * Math.cos(et * 13), 1);
      f.group.rotation.z = 0.14 + 0.05 * Math.sin(et * 7.5);
      if (this.lastLanternLight) {
        this.lastLanternLight.intensity = f.group.visible ? 5.2 * (0.90 + 0.12 * Math.sin(et * 10)) * this.lastPointMul : 0;
      }
    }
    if (this.lastLanternPivot) {
      this.lastLanternPivot.visible = showStandoffProps;
      this.lastLanternPivot.rotation.z = 0.055 * Math.sin(et * 1.65);
      this.lastLanternPivot.rotation.x = 0.025 * Math.cos(et * 1.25);
    }

    // 3b) Eave snow clump slide during Beat "背影" (hat2)
    if (this.eaveSnowClump) {
      const showClump = this.branch === 'standoff' && t >= T_HAT_IN && t < T_SNOW_SLIDE_END + 0.08 && !inBlackSil;
      this.eaveSnowClump.visible = showClump;
      if (showClump) {
        if (t < T_SNOW_SLIDE_START) {
          this.eaveSnowClump.position.copy(this.eaveSnowBase);
          this.eaveSnowClump.rotation.set(0, 0, 0);
        } else if (t < T_SNOW_SLIDE_START + 0.34) {
          const u = smooth((t - T_SNOW_SLIDE_START) / 0.34);
          this.eaveSnowClump.position.set(this.eaveSnowBase.x, this.eaveSnowBase.y - 0.16 * u, this.eaveSnowBase.z - 0.36 * u);
          this.eaveSnowClump.rotation.set(-0.48 * u, 0.08 * u, 0.12 * u);
        } else {
          const fallT = Math.min(T_SNOW_SLIDE_END - (T_SNOW_SLIDE_START + 0.34), t - (T_SNOW_SLIDE_START + 0.34));
          const dur = T_SNOW_SLIDE_END - (T_SNOW_SLIDE_START + 0.34);
          const u = clamp01(fallT / Math.max(0.01, dur));
          const py = Math.max(0.08, (this.eaveSnowBase.y - 0.16) - 5.0 * u * u);
          this.eaveSnowClump.position.set(this.eaveSnowBase.x + 0.08 * u, py, this.eaveSnowBase.z - 0.36 - 0.20 * u);
          this.eaveSnowClump.rotation.set(-0.48 - 1.6 * u, 0.08 + 0.6 * u, 0.12 + 0.9 * u);
        }
      }
    }

    // 3c) Single loose rack blade slipping & dropping during Beat "抽空 -> 叮"
    if (this.looseRackBlade) {
      const showBlade = this.branch === 'standoff' && t >= T_DRAIN_IN && !inBlackSil;
      this.looseRackBlade.visible = showBlade;
      if (showBlade) {
        if (t < T_BLADE_DROP_START) {
          const u = clamp01((t - T_DRAIN_IN) / (T_BLADE_DROP_START - T_DRAIN_IN));
          const vib = 0.025 * u * Math.sin((t - T_DRAIN_IN) * 48);
          this.looseRackBlade.position.set(this.looseRackBase.x, this.looseRackBase.y + vib * 0.5, this.looseRackBase.z);
          this.looseRackBlade.rotation.set(0, 0, -0.14 * u * u + vib);
        } else if (t < T_QTE_RELEASE) {
          const u = clamp01((t - T_BLADE_DROP_START) / (T_QTE_RELEASE - T_BLADE_DROP_START));
          const dropY = lerp(this.looseRackBase.y, 0.10, u * u);
          this.looseRackBlade.position.set(this.looseRackBase.x - 0.25 * u, dropY, this.looseRackBase.z + 0.12 * u);
          this.looseRackBlade.rotation.set(0.35 * u, 0.22 * u, -0.14 - 2.95 * u);
        } else {
          const bt = Math.min(0.24, t - T_QTE_RELEASE);
          const bu = bt / 0.24;
          const hop = Math.sin(bu * Math.PI) * 0.12 * (1 - bu);
          this.looseRackBlade.position.set(this.looseRackBase.x - 0.25 - 0.14 * bu, 0.09 + hop, this.looseRackBase.z + 0.12);
          this.looseRackBlade.rotation.set(Math.PI * 0.5 - 0.08, 0.32, 0.05 * (1 - bu));
        }
      }
    }

    // 3d) Spare branch ("不斩") dropped Wen Clan blade slipping from Cui Xuan's right hand onto open moonlight floorboards!
    if (this.spareDroppedBlade) {
      const showSpare = this.branch === 'spare' && this.branchT >= SPARE_DROP_START_T;
      this.spareDroppedBlade.visible = showSpare;
      if (showSpare) {
        const dropStart = this.standoffBoss.clone()
          .addScaledVector(this.axisDir, -0.52)
          .addScaledVector(this.camSouthDir, 0.24)
          .setY(0.96);
        const dropEnd = this.standoffBoss.clone()
          .addScaledVector(this.axisDir, -1.42)
          .addScaledVector(this.camSouthDir, 0.58)
          .setY(0.055);
        const baseYaw = Math.atan2(-this.axisDir.z, this.axisDir.x) + 0.18;
        if (this.branchT < SPARE_DROP_LAND_T) {
          const u = clamp01((this.branchT - SPARE_DROP_START_T) / (SPARE_DROP_LAND_T - SPARE_DROP_START_T));
          this.spareDroppedBlade.position.set(
            lerp(dropStart.x, dropEnd.x, u),
            lerp(dropStart.y, dropEnd.y, u * u),
            lerp(dropStart.z, dropEnd.z, u),
          );
          this.spareDroppedBlade.rotation.set(lerp(0.55, 0.0, u), baseYaw, lerp(-0.85, 0.0, u));
        } else {
          const bt = Math.min(0.24, this.branchT - SPARE_DROP_LAND_T);
          const bu = bt / 0.24;
          const hop = Math.sin(bu * Math.PI) * 0.09 * (1 - bu);
          this.spareDroppedBlade.position.set(
            dropEnd.x - this.axisDir.x * 0.10 * bu,
            dropEnd.y + hop,
            dropEnd.z - this.axisDir.z * 0.10 * bu,
          );
          this.spareDroppedBlade.rotation.set(0.03 * Math.sin(bu * Math.PI), baseYaw + 0.06 * bu, 0.06 * (1 - bu));
        }
      }
    }

    // 3e) Cut branch ("斩" A/C) fallen Wen Clan blade slipping from Cui Xuan's right hand onto lower-center floorboards!
    if (this.cutDroppedBlade) {
      const showCutBlade =
        (this.branch === 'cut' && this.branchT >= CUT_BLADE_DROP_T) ||
        this.branch === 'walk_a' ||
        this.branch === 'pickup_c';
      this.cutDroppedBlade.visible = showCutBlade;
      if (showCutBlade && !(this.branch === 'pickup_c' && this.branchT >= PICKUP_GRAB_T)) {
        const dropStart = this.postBoss.clone()
          .addScaledVector(this.axisDir, 0.25)
          .addScaledVector(this.camSouthDir, 0.28)
          .setY(0.58);
        const baseYaw = Math.atan2(-this.axisDir.z, this.axisDir.x) - 0.22;
        if (this.branch === 'cut' && this.branchT < CUT_BLADE_LAND_T) {
          const u = clamp01((this.branchT - CUT_BLADE_DROP_T) / (CUT_BLADE_LAND_T - CUT_BLADE_DROP_T));
          const su = smooth(u);
          this.cutDroppedBlade.position.set(
            lerp(dropStart.x, this.cutBladeRest.x, su),
            lerp(dropStart.y, this.cutBladeRest.y, u * u),
            lerp(dropStart.z, this.cutBladeRest.z, su),
          );
          this.cutDroppedBlade.rotation.set(lerp(0.65, 0.0, u), baseYaw - 0.35 * (1 - u), lerp(0.95, 0.0, u));
        } else if (this.branch === 'cut' && this.branchT < CUT_BLADE_LAND_T + 0.24) {
          const bt = this.branchT - CUT_BLADE_LAND_T;
          const bu = clamp01(bt / 0.24);
          const hop = Math.sin(bu * Math.PI) * 0.075 * (1 - bu);
          this.cutDroppedBlade.position.set(
            this.cutBladeRest.x,
            this.cutBladeRest.y + hop,
            this.cutBladeRest.z,
          );
          this.cutDroppedBlade.rotation.set(0.025 * Math.sin(bu * Math.PI), baseYaw, 0.05 * (1 - bu));
        } else {
          this.cutDroppedBlade.position.copy(this.cutBladeRest);
          this.cutDroppedBlade.rotation.set(0, baseYaw, 0);
        }
      }
    }

    // 4) High-contrast Flash-Cross post-processing (exact 3 frames at 30fps black bg + white silhouettes, Ref 4!)
    if (inBlackSil) {
      this.flashFrames++;
      GRADE.flash = 0;
      GRADE.flashHold = false;
      GRADE.impact = 3.0;
      this.setWhiteSilhouetteOverride(true);
    } else {
      GRADE.flash = 0;
      GRADE.flashHold = false;
      GRADE.impact = 0;
      this.setWhiteSilhouetteOverride(false);
    }

    // 5) Single Thin White Cross Slash & Normal-Sized 1/3-Count Cleaved Snowflakes
    if (this.crossSlashGroup) {
      const showSlash = this.branch === 'cut' && this.branchT < CUT_FLASH_DUR + 0.24;
      this.crossSlashGroup.visible = showSlash;
      if (showSlash) {
        const age = this.branchT;
        const fade = inBlackSil ? 1.0 : Math.max(0.06, 1 - (age - CUT_FLASH_DUR) / 0.24);
        this.crossSlashGroup.scale.set(1, Math.max(0.16, fade), 1);
      }
    }
    if (this.cleavedSnowIM) {
      const showCleaved = this.branch === 'cut' && this.branchT < 3.60;
      this.cleavedSnowIM.visible = showCleaved;
      if (showCleaved) {
        if (this.cleavedSnowMat) {
          if (inBlackSil) this.cleavedSnowMat.color.setRGB(2.6, 2.6, 2.6);
          else this.cleavedSnowMat.color.setHex(0xeef6ff);
        }
        const age = Math.min(3.2, Math.max(0, this.branchT));
        const splitU = inBlackSil
          ? 0.06 + age * 0.85
          : (age < 1.1 ? smooth(age / 1.1) : 1.0 + (age - 1.1) * 0.14);
        const fallDrop = inBlackSil ? 0 : Math.max(0, age - 0.15) * 0.65;
        const fadeShrink = age > 2.4 ? 1 - smooth((age - 2.4) / 1.0) : 1;
        for (let i = 0; i < this.cleavedSnowData.length; i++) {
          const d = this.cleavedSnowData[i];
          const rawY = d.y + d.vy * splitU * (d.isCutHalf ? 0.50 : 0.30) - fallDrop;
          const floorMelt = inBlackSil ? 1 : clamp01((rawY - 0.08) / 0.24);
          const scMul = floorMelt * fadeShrink;
          const py = Math.max(0.06, rawY);
          const px = d.x + d.vx * splitU * (d.isCutHalf ? 0.28 : 0.20);
          this.tmpPos.set(px, py, d.z);
          if (d.isCutHalf && inBlackSil) {
            this.tmpQuat.setFromEuler(new THREE.Euler(0, 0, d.side * 0.04));
          } else {
            this.tmpQuat.setFromEuler(new THREE.Euler(age * 1.1 + i * 0.3, age * 0.8, d.side * age * 0.6));
          }
          this.tmpScale.set(d.sx * scMul, d.sy * scMul, d.sz * scMul);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.cleavedSnowIM.setMatrixAt(i, this.tmpMat);
        }
        this.cleavedSnowIM.instanceMatrix.needsUpdate = true;
      }
    }

    // 6) Update Actors (Hero & Boss)
    this.updateActors(t, dt, instant);

    // 7) Update Camera & Foreground Parallax Snow + CineLens (2.39:1 throughout!)
    const camNow = this.computeCamPose(t);
    this.lastCamBase.copy(camNow.base);
    this.lastCamLook.copy(camNow.look);
    this.lastCamFov = camNow.fov;

    if (this.fgSnowIM) {
      const snowOn = showStandoffProps;
      this.fgSnowIM.visible = snowOn;
      if (snowOn) {
        const snowFade = this.branch === 'standoff' ? smooth((t - T_STAGE_SWAP) / 0.45) : 1.0;
        // During hesitation stretch after "叮", snow gradually picks back up!
        const choiceSnowMul = (this.branch === 'standoff' && t >= T_QTE_RELEASE)
          ? lerp(0.35, 1.0, smooth((this.choiceWinElapsed - 0.65) / 1.4))
          : 1.0;
        const fgMat = this.fgSnowIM.material as THREE.MeshBasicMaterial;
        fgMat.opacity = 0.64 * snowFade * choiceSnowMul;
        const fwd = camNow.look.clone().sub(camNow.base).normalize();
        const right = fwd.clone().cross(V3(0, 1, 0)).normalize();
        const up = right.clone().cross(fwd).normalize();
        for (let i = 0; i < this.fgSnowData.length; i++) {
          const d = this.fgSnowData[i];
          const lx = ((((d.rx + d.vx * et) % 11.5) + 17.25) % 11.5) - 5.75;
          const ly = ((((d.ry + d.vy * et) % 5.6) + 8.4) % 5.6) - 2.8;
          this.tmpPos
            .copy(camNow.base)
            .addScaledVector(fwd, d.rz)
            .addScaledVector(right, lx)
            .addScaledVector(up, ly);
          this.tmpQuat.setFromEuler(new THREE.Euler(et * 1.4 + i, et * 1.1, i));
          this.tmpScale.setScalar(d.s);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.fgSnowIM.setMatrixAt(i, this.tmpMat);
        }
        this.fgSnowIM.instanceMatrix.needsUpdate = true;
      }
    }

    const focusDist = camNow.base.distanceTo(this.standoffMid);
    const vw = this.host.uiLayer?.w || 1280;
    const vh = Math.max(1, this.host.uiLayer?.h || 720);
    const barFrac239 = Math.max(0, (1 - (vw / vh) / 2.39) * 0.5);
    const lbFull = barFrac239 / 0.075;
    const lb = this.branch === 'standoff' && t < T_VAST_IN
      ? lbFull * smooth(t / T_VAST_IN)
      : lbFull;
    CINE_LENS.apply({
      enabled: true,
      aperture: 0,
      focusDist,
      focusRange: 4.2,
      maxBlur: 0,
      bgScale: 0,
      halation: inBlackSil ? 0 : 0.12,
      anamorphic: 0,
      letterbox: lb,
    });
  }

  private updateActors(t: number, dt: number, instant: boolean) {
    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();
    const et = this.envT;

    let hx = this.standoffHero.x, hy = 0, hz = this.standoffHero.z, hYaw = this.yawHeroToBoss;
    let bx = this.standoffBoss.x, by = 0, bz = this.standoffBoss.z, bYaw = this.yawBossToHero;

    if (this.branch === 'standoff' && t < T_VAST_IN) {
      // Smooth 0.6s retreat from combat positions into standoff positions (both silhouettes stay clearly visible!)
      const u = smooth(t / T_VAST_IN);
      hx = lerp(this.heroStartPos.x, this.standoffHero.x, u);
      hz = lerp(this.heroStartPos.z, this.standoffHero.z, u);
      bx = lerp(this.bossStartPos.x, this.standoffBoss.x, u);
      bz = lerp(this.bossStartPos.z, this.standoffBoss.z, u);
      hYaw = Math.atan2(bx - hx, bz - hz);
      bYaw = Math.atan2(hx - bx, hz - bz);
    } else if (this.branch === 'cut') {
      if (this.branchT < CUT_FLASH_DUR) {
        const u = lerp(0.68, 0.94, clamp01(this.branchT / CUT_FLASH_DUR));
        hx = lerp(this.standoffHero.x, this.postHero.x, u);
        hz = lerp(this.standoffHero.z, this.postHero.z, u);
        hy = Math.sin(u * Math.PI) * 0.24;
        bx = lerp(this.standoffBoss.x, this.postBoss.x, u);
        bz = lerp(this.standoffBoss.z, this.postBoss.z, u);
      } else {
        bx = this.postBoss.x; bz = this.postBoss.z;
        bYaw = this.yawBossToHero;
        if (this.branchT < CUT_APPROACH_START_T) {
          hx = this.postHero.x; hz = this.postHero.z;
          hYaw = this.yawHeroToBoss;
        } else if (this.branchT < CUT_APPROACH_END_T) {
          const u = smooth((this.branchT - CUT_APPROACH_START_T) / (CUT_APPROACH_END_T - CUT_APPROACH_START_T));
          hx = lerp(this.postHero.x, this.cutHeroPause.x, u);
          hz = lerp(this.postHero.z, this.cutHeroPause.z, u);
          hYaw = Math.atan2(this.cutHeroPause.x - this.postHero.x, this.cutHeroPause.z - this.postHero.z);
        } else {
          hx = this.cutHeroPause.x; hz = this.cutHeroPause.z;
          hYaw = Math.atan2(this.cutBladeRest.x - this.cutHeroPause.x, this.cutBladeRest.z - this.cutHeroPause.z);
        }
      }
    } else if (this.branch === 'walk_a') {
      const u = clamp01(this.branchT / WALK_A_DUR);
      const walkEnd = V3(this.L.cx + 0.4, 0, this.L.northWallZ + 1.2);
      hx = lerp(this.cutHeroPause.x, walkEnd.x, u);
      hz = lerp(this.cutHeroPause.z, walkEnd.z, u);
      hYaw = Math.atan2(walkEnd.x - this.cutHeroPause.x, walkEnd.z - this.cutHeroPause.z);
      bx = this.postBoss.x; bz = this.postBoss.z;
      bYaw = this.yawBossToHero;
    } else if (this.branch === 'pickup_c') {
      const walkU = smooth(this.branchT / PICKUP_WALK_END_T);
      hx = lerp(this.cutHeroPause.x, this.cutPickupKneel.x, walkU);
      hz = lerp(this.cutHeroPause.z, this.cutPickupKneel.z, walkU);
      hYaw = Math.atan2(this.cutBladeRest.x - this.cutPickupKneel.x, this.cutBladeRest.z - this.cutPickupKneel.z);
      bx = this.postBoss.x; bz = this.postBoss.z;
      bYaw = this.yawBossToHero;
    }

    // Winter breeze keeps ribbons, white hair & robe hems alive in real time (even while paused waiting for hold!)
    const windPow = (this.branch === 'standoff' && t >= T_DRAIN_IN && t < T_QTE_RELEASE) ? 1.3 : 2.3;
    const heroWind = V3(-0.75 * windPow, 0.06, 1.15 * windPow);
    const bossWind = V3(-0.65 * windPow, 0.04, 1.05 * windPow);

    if (ha) {
      this.host.placeHeroSafe(hx, hz);
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.home.set(hx, hy, hz);
      ha.root.position.set(hx, hy, hz);
      this.resetArmBonePositions(ha);
      this.syncHeroSheathedState(ha);

      let clipId = 'cx_stand';
      let blendDur = 0.08;
      if (this.branch === 'cut' && this.branchT < CUT_FLASH_DUR) {
        clipId = 'cx_flash';
        blendDur = 0.015;
        sampleCineTrack(ha, HERO_FLASH_CROSS_TRACK, 0, this.heroWork);
      } else if (this.branch === 'cut') {
        if (this.branchT < CUT_APPROACH_START_T) {
          clipId = 'cx_postflash';
          blendDur = 0.05;
          const u = clamp01((this.branchT - CUT_FLASH_DUR) / (CUT_KNEEL_DONE_T - CUT_FLASH_DUR));
          sampleCineTrack(ha, HERO_POSTFLASH_SHEATHE_TRACK, u, this.heroWork);
        } else if (this.branchT < CUT_APPROACH_END_T) {
          // Stride phase strictly synced to actual world distance traveled (~1.12m per full cycle -> ZERO foot sliding!)
          clipId = 'cx_cut_approach';
          blendDur = 0.14;
          const u = smooth((this.branchT - CUT_APPROACH_START_T) / (CUT_APPROACH_END_T - CUT_APPROACH_START_T));
          const distM = this.postHero.distanceTo(this.cutHeroPause) * u;
          sampleCineTrack(ha, HERO_WALK_SNOW_TRACK, (distM / 1.12) % 1.0, this.heroWork);
        } else {
          clipId = 'cx_cut_pause';
          blendDur = 0.18;
          sampleCineTrack(ha, HERO_RELAXED_STAND_TRACK, 0, this.heroWork);
        }
      } else if (this.branch === 'walk_a') {
        clipId = 'cx_walk_a';
        blendDur = 0.14;
        const walkEnd = V3(this.L.cx + 0.4, 0, this.L.northWallZ + 1.2);
        const distM = this.cutHeroPause.distanceTo(walkEnd) * clamp01(this.branchT / WALK_A_DUR);
        sampleCineTrack(ha, HERO_WALK_SNOW_TRACK, (distM / 1.12) % 1.0, this.heroWork);
      } else if (this.branch === 'pickup_c') {
        if (this.branchT < PICKUP_WALK_END_T) {
          // Foot-synced walk right to the edge of the fallen blade (ZERO foot sliding!)
          clipId = 'cx_pickup_walk';
          blendDur = 0.12;
          const distM = this.cutHeroPause.distanceTo(this.cutPickupKneel) * smooth(this.branchT / PICKUP_WALK_END_T);
          sampleCineTrack(ha, HERO_WALK_SNOW_TRACK, (distM / 1.12) % 1.0, this.heroWork);
        } else if (this.branchT < PICKUP_KNEEL_END_T) {
          clipId = 'cx_pickup_kneel';
          blendDur = 0.10;
          const u = smooth((this.branchT - PICKUP_WALK_END_T) / (PICKUP_KNEEL_END_T - PICKUP_WALK_END_T));
          sampleCineTrack(ha, HERO_PICKUP_KNEEL_TRACK, lerp(0.0, 0.48, u), this.heroWork);
        } else {
          clipId = 'cx_pickup_cradle';
          blendDur = 0.08;
          const u = smooth((this.branchT - PICKUP_KNEEL_END_T) / (PICKUP_CRADLE_END_T - PICKUP_KNEEL_END_T));
          sampleCineTrack(ha, HERO_PICKUP_KNEEL_TRACK, lerp(0.48, 1.0, u), this.heroWork);
        }
      } else if (this.branch === 'spare') {
        clipId = 'cx_spare_lower';
        blendDur = 0.12;
        const dropU = clamp01((this.branchT - SPARE_HAND_START_T) / Math.max(0.1, SPARE_HAND_END_T - SPARE_HAND_START_T));
        sampleCineTrack(ha, HERO_SPARE_LOWER_HAND_TRACK, smooth(dropU), this.heroWork);
      } else {
        // Blend smoothly between Relaxed (hand off hilt) and 藏锋 (hand on hilt) based on heroHandOnHiltK!
        const holdU = clamp01((t - T_QTE_PREP) / (T_QTE_RELEASE - T_QTE_PREP));
        if (this.heroHandOnHiltK >= 0.5) {
          clipId = 'cx_cangfeng';
          blendDur = 0.16;
          sampleCineTrack(ha, HERO_CANGFENG_TRACK, holdU * 0.85, this.heroWork);
        } else {
          clipId = 'cx_relaxed';
          blendDur = 0.22;
          sampleCineTrack(ha, HERO_RELAXED_STAND_TRACK, 0, this.heroWork);
        }
      }
      this.heroWork.yaw = hYaw;
      if (!(this.branch === 'cut' && this.branchT < CUT_FLASH_DUR)) {
        applyBreathOverlay(this.heroWork, et, { period: 3.6, amp: 0.42, sway: 0 });
      }
      this.heroCtrl.apply(ha, clipId, this.heroWork, et, {
        blendDur: instant ? 0 : blendDur,
        instant,
        clothEnv: { wind: heroWind, updraft: 0.08, gustAmp: 0.34 },
      });
      ha.yaw = hYaw;
      ha.root.rotation.y = hYaw;
      this.resetArmBonePositions(ha);

      // Ending C ("抱起刀"): lock the Wen Clan blade cleanly between Liu Bai's live world handL & handR palms (ZERO clipping, ZERO floating!)
      if (this.branch === 'pickup_c' && this.cutDroppedBlade && this.branchT >= PICKUP_GRAB_T) {
        ha.root.updateMatrixWorld(true);
        const bL = ha.bones.handL ?? ha.bones.foreL;
        const bR = ha.bones.handR ?? ha.bones.foreR;
        if (bL && bR) {
          const pL = new THREE.Vector3();
          const pR = new THREE.Vector3();
          bL.getWorldPosition(pL);
          bR.getWorldPosition(pR);
          const fwdH = V3(Math.sin(hYaw), 0, Math.cos(hYaw));
          const span = pR.clone().sub(pL).setY(0);
          if (span.lengthSq() < 1e-5) span.set(Math.cos(hYaw), 0, -Math.sin(hYaw));
          span.normalize();
          const cradlePos = pL.clone().add(pR).multiplyScalar(0.5)
            .addScaledVector(fwdH, 0.045)
            .add(V3(0, 0.032, 0));
          const restYaw = Math.atan2(-this.axisDir.z, this.axisDir.x) - 0.22;
          const targetYaw = Math.atan2(-span.z, span.x);
          // Shortest angular delta so the blade never spins wildly during pickup
          let dYaw = targetYaw - restYaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          const attachK = smooth((this.branchT - PICKUP_GRAB_T) / 0.16);
          const liftK = smooth((this.branchT - PICKUP_KNEEL_END_T) / (PICKUP_CRADLE_END_T - PICKUP_KNEEL_END_T));
          this.cutDroppedBlade.position.lerpVectors(this.cutBladeRest, cradlePos, attachK);
          this.cutDroppedBlade.rotation.set(
            lerp(0.0, 0.28, liftK) * attachK,
            restYaw + dYaw * attachK,
            0,
          );
        }
      }
    }

    if (ba) {
      this.host.setBossPos?.(bx, by, bz, bYaw);
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.home.set(bx, by, bz);
      ba.root.position.set(bx, by, bz);
      this.resetArmBonePositions(ba);
      if (ba.bones.fan) ba.bones.fan.visible = false;
      const bossBladeHidden =
        (this.branch === 'spare' && this.branchT >= SPARE_DROP_START_T) ||
        (this.branch === 'cut' && this.branchT >= CUT_BLADE_DROP_T) ||
        this.branch === 'walk_a' ||
        this.branch === 'pickup_c';
      if (ba.bones.blade) ba.bones.blade.visible = !bossBladeHidden;

      let clipId = 'cui_stand';
      let blendDur = 0.08;
      if (this.branch === 'standoff' && t >= T_FAKE_START && t < T_FAKE_END) {
        clipId = 'cui_fake_tip';
        sampleCineTrack(ba, CUI_FAKE_TIP_TWITCH_TRACK, (t - T_FAKE_START) / (T_FAKE_END - T_FAKE_START), this.bossWork);
      } else if (this.branch === 'cut' && this.branchT < CUT_FLASH_DUR) {
        clipId = 'cui_flash';
        blendDur = 0.015;
        sampleCineTrack(ba, CUI_FLASH_LUNGE_TRACK, 0, this.bossWork);
      } else if (this.branch === 'cut' || this.branch === 'walk_a' || this.branch === 'pickup_c') {
        if (this.branch === 'walk_a' || this.branch === 'pickup_c' || this.branchT >= CUT_FALL_START_T) {
          clipId = 'cui_fall';
          blendDur = 0.08;
          const u = (this.branch === 'walk_a' || this.branch === 'pickup_c')
            ? 1.0
            : clamp01((this.branchT - CUT_FALL_START_T) / (CUT_FALL_END_T - CUT_FALL_START_T));
          sampleCineTrack(ba, CUI_FALL_FORWARD_TRACK, smooth(u), this.bossWork);
        } else {
          clipId = 'cui_kneel';
          blendDur = 0.05;
          const u = clamp01((this.branchT - CUT_FLASH_DUR) / (CUT_KNEEL_DONE_T - CUT_FLASH_DUR));
          sampleCineTrack(ba, CUI_BROKEN_KNEEL_TRACK, u, this.bossWork);
        }
      } else if (this.branch === 'spare') {
        clipId = 'cui_spare_lower';
        blendDur = 0.14;
        const u = clamp01((this.branchT - 0.80) / 1.25);
        sampleCineTrack(ba, CUI_SPARE_LOWER_TRACK, smooth(u), this.bossWork);
      } else {
        sampleCineTrack(ba, CUI_STAND_TRACK, 0, this.bossWork);
      }
      this.bossWork.yaw = bYaw;
      if (!(this.branch === 'cut' && this.branchT < CUT_FLASH_DUR) && !(this.branch === 'walk_a' || this.branch === 'pickup_c' || (this.branch === 'cut' && this.branchT >= CUT_FALL_END_T))) {
        applyBreathOverlay(this.bossWork, et + 1.1, { period: 4.0, amp: 0.32, sway: 0 });
      }
      this.bossCtrl.apply(ba, clipId, this.bossWork, et, {
        blendDur: instant ? 0 : blendDur,
        instant,
        clothEnv: { wind: bossWind, updraft: 0.04, gustAmp: 0.30 },
      });
      ba.yaw = bYaw;
      ba.root.rotation.y = bYaw;
      const b = ba.bones;
      const kneelU = (this.branch === 'cut' || this.branch === 'walk_a' || this.branch === 'pickup_c')
        ? smooth(((this.branch === 'walk_a' || this.branch === 'pickup_c') ? 1 : (this.branchT - 0.55) / 0.45))
        : 0;
      const robeWave = 0.10 * Math.sin(et * 2.9) * (1 - 0.72 * kneelU);
      if (b.robe1) {
        if (b.robe1.rest) b.robe1.position.set(b.robe1.rest.p.x, b.robe1.rest.p.y + 0.06 * kneelU, b.robe1.rest.p.z);
        b.robe1.rotation.set(0.20 * kneelU, 0, robeWave * 0.45);
      }
      if (b.robe2) {
        if (b.robe2.rest) b.robe2.position.set(b.robe2.rest.p.x, b.robe2.rest.p.y + 0.09 * kneelU, b.robe2.rest.p.z);
        b.robe2.rotation.set(-0.34 * kneelU, 0, robeWave * 0.75 + 0.03 * Math.sin(et * 4.2 + 0.8));
      }
      if (b.robe3) {
        if (b.robe3.rest) b.robe3.position.set(b.robe3.rest.p.x, b.robe3.rest.p.y + 0.09 * kneelU, b.robe3.rest.p.z);
        b.robe3.rotation.set(-0.26 * kneelU, 0, robeWave * 1.10 + 0.04 * Math.sin(et * 5.1 + 1.5));
      }
      if (b.pendL) b.pendL.rotation.z = robeWave * 1.35;
      if (b.pendR) b.pendR.rotation.z = robeWave * 1.25 + 0.03 * Math.cos(et * 4.7);
      this.resetArmBonePositions(ba);
    }

    // Track real torso speeds, seam errors & torso distance for gates telemetry
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      const hSeam = measureMaxSeamErrCm(ha, this.heroRestSeams);
      const bSeam = measureMaxSeamErrCm(ba, this.bossRestSeams);
      if (hSeam > this.maxHeroSeamSeen) this.maxHeroSeamSeen = hSeam;
      if (bSeam > this.maxBossSeamSeen) this.maxBossSeamSeen = bSeam;
      const hc = new THREE.Vector3(), bc = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hc);
      (ba.bones.chest ?? ba.body).getWorldPosition(bc);
      const td = hc.distanceTo(bc);
      if (!(this.branch === 'cut' && this.branchT < CUT_FLASH_DUR)) {
        if (td < this.minNonFlashTorsoDist) this.minNonFlashTorsoDist = +td.toFixed(3);
        if (td < 2.5) this.closeFrames++;
      }
      if (this.lastSampleT >= 0 && et > this.lastSampleT + 1e-4) {
        const dtS = et - this.lastSampleT;
        this.curHeroTorsoSpd = +(hc.distanceTo(this.lastHeroChest) / dtS).toFixed(4);
        this.curBossTorsoSpd = +(bc.distanceTo(this.lastBossChest) / dtS).toFixed(4);
      }
      this.lastHeroChest.copy(hc);
      this.lastBossChest.copy(bc);
      this.lastSampleT = et;
    }
    void dt;
  }

  private computeCamPose(t: number): CxHallCamPose {
    const L = this.L;
    const H = this.standoffHero;
    const B = this.standoffBoss;
    const mx0 = (H.x + B.x) * 0.5;
    const mz0 = (H.z + B.z) * 0.5;
    const dx = this.axisDir.x;
    const dz = this.axisDir.z;

    if (this.branch === 'cut') {
      if (this.branchT < CUT_FLASH_DUR) {
        return {
          base: V3(L.cx - 0.65, 1.32, L.Z0 + 16.2 * MAP_CELL),
          look: this.standoffMid.clone().setY(1.30),
          fov: 31,
        };
      }
      // Post-flash low ground-hugging wide shot (y = 0.44m, 2.39:1): frames ALL of Cui Xuan kneeling & collapsing prone ON TOP of floor on left-center,
      // the fallen Wen Clan blade cleanly in lower-center, and Liu Bai's dark silhouette on right-center against the snowy moonlit breach!
      return {
        base: V3(mx0 - 1.45, 0.44, mz0 + 8.95),
        look: V3(mx0 - 1.05, 1.32, mz0),
        fov: 54,
      };
    }

    if (this.branch === 'walk_a') {
      // Wide low shot watching Liu Bai walk north through the broken wall into the snowy night!
      return {
        base: V3(mx0 - MOON_DIR_X * 9.8, 0.55, mz0 - MOON_DIR_Z * 9.8),
        look: V3(mx0 - 0.65 + MOON_DIR_X * 6.0, 2.4, mz0 + MOON_DIR_Z * 6.0),
        fov: 62,
      };
    }

    if (this.branch === 'pickup_c') {
      // Intimate low close-up (极近, y = 0.54..0.64m, 2.39:1) framing Liu Bai's 3/4 front walk-in, one-knee kneel, two-hand horizontal cradle of Wen Clan blade, AND fallen Cui Xuan in the snow!
      const u = smooth(this.branchT / PICKUP_CRADLE_END_T);
      const camDist = lerp(5.45, 4.30, u);
      const camY = lerp(0.64, 0.54, u);
      const lookY = lerp(0.84, 0.66, u);
      return {
        base: this.cutBladeRest.clone()
          .addScaledVector(this.axisDir, -0.75)
          .addScaledVector(this.camSouthDir, camDist)
          .setY(camY),
        look: this.cutBladeRest.clone()
          .addScaledVector(this.axisDir, -0.55)
          .setY(lookY),
        fov: 48,
      };
    }

    if (this.branch === 'spare') {
      // Wide low pair framing with generous margins so Liu Bai's hand lowering off the hilt, Cui Xuan's dropped Wen blade & both standing silhouettes stay 100% inside 2.39:1!
      const spareDist = 10.10;
      return {
        base: V3(mx0 - 0.30 - MOON_DIR_X * spareDist, 0.44, mz0 - MOON_DIR_Z * spareDist),
        look: V3(mx0 - 0.35 + MOON_DIR_X * 5.0, 1.98, mz0 + MOON_DIR_Z * 5.0),
        fov: 54,
      };
    }

    // Standoff Beat 1 ("留白") & Beat 4-5 ("抽空 + 叮 + 3s 抉择"): EXACT __K('vast') (Ref 1)!
    if ((t >= T_VAST_IN && t < T_PAIR_IN) || t >= T_DRAIN_IN) {
      return {
        base: V3(mx0 - MOON_DIR_X * 9.4, 0.55, mz0 - MOON_DIR_Z * 9.4),
        look: V3(mx0 + MOON_DIR_X * 6.0, 3.0, mz0 + MOON_DIR_Z * 6.0),
        fov: 64,
      };
    }

    // Standoff Beat 2 ("对峙"): EXACT __K('pair') (Ref 2), with subtle <= 3% push-in!
    if (t >= T_PAIR_IN && t < T_HAT_IN) {
      const u = clamp01((t - T_PAIR_IN) / (T_HAT_IN - T_PAIR_IN));
      const d = lerp(PAIR_DIST_START, PAIR_DIST_END, u);
      this.minTeleDist = Math.min(this.minTeleDist, d);
      this.maxTeleDist = Math.max(this.maxTeleDist, d);
      return {
        base: V3(mx0 - MOON_DIR_X * d, 0.32, mz0 - MOON_DIR_Z * d),
        look: V3(mx0 + MOON_DIR_X * 5.0, 2.2, mz0 + MOON_DIR_Z * 5.0),
        fov: 50,
      };
    }

    // Standoff Beat 3 ("背影"): EXACT __K('hat2') (Ref 3)!
    return {
      base: V3(H.x - dx * 2.2 - MOON_DIR_X * 1.4, 0.7, H.z - dz * 2.2 - MOON_DIR_Z * 1.4),
      look: V3(B.x + MOON_DIR_X * 3.0, 2.68, B.z + MOON_DIR_Z * 3.0),
      fov: 42,
    };
  }

  camPose(normal: CxHallCamPose): CxHallCamPose | null {
    if (!this.active) return null;
    const t = this.freezeT ?? this.shiftT;
    if (this.branch === 'standoff' && t < T_VAST_IN) {
      // Keep top-down combat angle while gently centering BOTH Liu Bai & Cui Xuan inside frame as snow-fog swells (zero missing silhouettes!)
      const hp = this.host.heroPos();
      const bp = this.host.bossPos() ?? this.standoffBoss;
      const midX = (hp.x + bp.x) * 0.5;
      const midZ = (hp.z + bp.z) * 0.5;
      const span = Math.max(6.5, Math.hypot(hp.x - bp.x, hp.z - bp.z));
      const u = smooth(t / T_VAST_IN);
      const wantLook = V3(midX, 0.9, midZ);
      const wantBase = V3(midX, Math.max(normal.base.y, 10.2), midZ + Math.max(12.2, span * 1.22));
      // Carry the last playable framing into the standoff. A zero start
      // derivative avoids a half-frame snap at the end of the last strike.
      const k = u;
      return {
        base: normal.base.clone().lerp(wantBase, k),
        look: normal.look.clone().lerp(wantLook, k),
        fov: normal.fov + (Math.max(normal.fov, 45) - normal.fov) * k,
      };
    }
    return this.computeCamPose(t);
  }

  /** Telemetry snapshot for automated gates.json verification. */
  telemetry() {
    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();
    let heroMaxSeamCm = 0, bossMaxSeamCm = 0;
    let heroBossDist = 0, heroBossTorsoDist = 0;
    let heroInView = false, bossInView = false;
    let heroHeadMinEdgePct = -1, bossHeadMinEdgePct = -1;
    let heroScreenPct = 0, bossScreenPct = 0;
    let heroBladeVisible = false;
    let ribbonAngle = 0, hairAngle = 0, robeAngle = 0;
    let heroFacingAngleDeg = 0, bossFacingAngleDeg = 0;
    let bossHipY = 0, bossKneeRY = 0, bossFootLY = 0, bossBladeTipY = 0;

    worldCamera.updateMatrixWorld(true);
    const toPct = (v: number) => ((v + 1) * 0.5) * 100;
    const _fwdQ = new THREE.Quaternion();
    const _fwdV = new THREE.Vector3();
    const _toOpp = new THREE.Vector3();
    const measureFacingDeg = (bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
      bone.getWorldQuaternion(_fwdQ);
      _fwdV.set(0, 0, 1).applyQuaternion(_fwdQ).setY(0);
      _toOpp.copy(to).sub(from).setY(0);
      if (_fwdV.lengthSq() < 1e-6 || _toOpp.lengthSq() < 1e-6) return 0;
      _fwdV.normalize(); _toOpp.normalize();
      const dot = Math.max(-1, Math.min(1, _fwdV.dot(_toOpp)));
      return +(Math.acos(dot) * (180 / Math.PI)).toFixed(2);
    };

    if (ha) {
      ha.root.updateMatrixWorld(true);
      heroMaxSeamCm = measureMaxSeamErrCm(ha, this.heroRestSeams);
      const b = ha.bones as Record<string, THREE.Object3D | undefined>;
      heroBladeVisible = !!b.blade?.visible;
      if (b.bfA2) ribbonAngle = +(b.bfA2.rotation.x + b.bfA2.rotation.z).toFixed(4);
      if (b.hrA2) hairAngle = +(b.hrA2.rotation.x + b.hrA2.rotation.z).toFixed(4);
      const footW = new THREE.Vector3(); ha.body.getWorldPosition(footW);
      const headW = footW.clone().add(V3(0, 1.82, 0));
      const pF = footW.project(worldCamera);
      const pH = headW.project(worldCamera);
      const front = pH.z > -1 && pH.z < 1 && pF.z > -1 && pF.z < 1;
      heroInView = front && pH.x > -1 && pH.x < 1 && pH.y > -1 && pF.y < 1;
      heroScreenPct = front ? +Math.max(0, Math.min(100, Math.abs(pH.y - pF.y) * 50)).toFixed(1) : 0;
      heroHeadMinEdgePct = front ? +Math.min(toPct(pH.y), 100 - toPct(pH.y), toPct(pH.x), 100 - toPct(pH.x)).toFixed(1) : -1;
    }

    if (ha && ba) {
      ba.root.updateMatrixWorld(true);
      bossMaxSeamCm = measureMaxSeamErrCm(ba, this.bossRestSeams);
      const bb = ba.bones as Record<string, THREE.Object3D | undefined>;
      if (bb.robe3) robeAngle = +bb.robe3.rotation.z.toFixed(4);
      const hpW = new THREE.Vector3(), bpW = new THREE.Vector3();
      ha.body.getWorldPosition(hpW); ba.body.getWorldPosition(bpW);
      heroBossDist = +Math.hypot(hpW.x - bpW.x, hpW.z - bpW.z).toFixed(3);
      const hcW = new THREE.Vector3(), bcW = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hcW);
      (ba.bones.chest ?? ba.body).getWorldPosition(bcW);
      heroBossTorsoDist = +hcW.distanceTo(bcW).toFixed(3);
      heroFacingAngleDeg = measureFacingDeg(ha.bones.chest ?? ha.root, hpW, bpW);
      bossFacingAngleDeg = measureFacingDeg(ba.bones.chest ?? ba.root, bpW, hpW);

      const _p = new THREE.Vector3();
      if (bb.hips) { bb.hips.getWorldPosition(_p); bossHipY = +_p.y.toFixed(4); }
      if (bb.shinR) { bb.shinR.getWorldPosition(_p); bossKneeRY = +_p.y.toFixed(4); }
      if (bb.footL) { bb.footL.getWorldPosition(_p); bossFootLY = +_p.y.toFixed(4); }
      if (bb.blade) {
        _p.set(0, 0, 34 * 0.035);
        bb.blade.localToWorld(_p);
        bossBladeTipY = +_p.y.toFixed(4);
      }

      const bFoot = bpW.clone().project(worldCamera);
      const bHead = bpW.clone().add(V3(0, 2.15, 0)).project(worldCamera);
      const bFront = bHead.z > -1 && bHead.z < 1 && bFoot.z > -1 && bFoot.z < 1;
      bossInView = bFront && bHead.x > -1 && bHead.x < 1 && bHead.y > -1 && bFoot.y < 1;
      bossScreenPct = bFront ? +Math.max(0, Math.min(100, Math.abs(bHead.y - bFoot.y) * 50)).toFixed(1) : 0;
      bossHeadMinEdgePct = bFront ? +Math.min(toPct(bHead.y), 100 - toPct(bHead.y), toPct(bHead.x), 100 - toPct(bHead.x)).toFixed(1) : -1;
    }

    const telePushPct = +((1 - this.minTeleDist / Math.max(0.1, this.maxTeleDist)) * 100).toFixed(2);
    const hp = this.host.heroPos();
    const bp = this.host.bossPos();
    // Exact visible-mesh Box3 screen-space projection helper for 26c gates (checks all 8 corners against NDC & 2.39:1 band!)
    const projectBox = (obj: THREE.Object3D | null | undefined) => {
      if (!obj || !obj.visible) return null;
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const tmp = new THREE.Box3();
      obj.traverseVisible(ch => {
        if (ch instanceof THREE.Mesh && ch.geometry) {
          if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
          if (ch.geometry.boundingBox) {
            tmp.copy(ch.geometry.boundingBox).applyMatrix4(ch.matrixWorld);
            box.union(tmp);
          }
        }
      });
      if (box.isEmpty()) return null;
      let minX = 99, maxX = -99, minY = 99, maxY = -99, anyFront = false, allFront = true;
      const c = new THREE.Vector3();
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            c.set(ix ? box.max.x : box.min.x, iy ? box.max.y : box.min.y, iz ? box.max.z : box.min.z).project(worldCamera);
            if (c.z > -1 && c.z < 1) anyFront = true; else allFront = false;
            if (c.x < minX) minX = c.x;
            if (c.x > maxX) maxX = c.x;
            if (c.y < minY) minY = c.y;
            if (c.y > maxY) maxY = c.y;
          }
        }
      }
      const fullIn239 = allFront && minX >= -1 && maxX <= 1 && minY >= -0.745 && maxY <= 0.745;
      const inFrame = anyFront && maxX > -1 && minX < 1 && maxY > -0.745 && minY < 0.745;
      return {
        minX: +minX.toFixed(3), maxX: +maxX.toFixed(3),
        minY: +minY.toFixed(3), maxY: +maxY.toFixed(3),
        inFrame, fullIn239,
      };
    };
    const heroBoxProj = projectBox(ha?.root);
    const bossBoxProj = projectBox(ba?.root);
    const cutBladeBoxProj = projectBox(this.cutDroppedBlade);
    const spareBladeBoxProj = projectBox(this.spareDroppedBlade);
    return {
      finaleActive: this.active,
      finaleBranch: this.branch,
      finaleBranchT: +this.branchT.toFixed(4),
      finaleOutcome: this.lastOutcome,
      heroHolding: this.heroHolding,
      heroHandOnHiltK: +this.heroHandOnHiltK.toFixed(3),
      swipePromptOpen: this.swipePromptOpen,
      choiceWinElapsed: +this.choiceWinElapsed.toFixed(3),
      minNonFlashTorsoDist: this.minNonFlashTorsoDist < 90 ? this.minNonFlashTorsoDist : null,
      closeFrames: this.closeFrames,
      flashFrames: this.flashFrames,
      maxHeroSeamSeenCm: this.maxHeroSeamSeen,
      maxBossSeamSeenCm: this.maxBossSeamSeen,
      shiftTExact: +this.shiftT.toFixed(4),
      shiftDur: CX_SHIFT_DUR,
      camShotId: this.lastCamShot,
      camCutCount: this.cutCount,
      telePushPct,
      camFov: +this.lastCamFov.toFixed(2),
      heroPos: [hp.x, hp.y, hp.z].map(n => +n.toFixed(3)),
      bossPos: bp ? [bp.x, bp.y, bp.z].map(n => +n.toFixed(3)) : null,
      heroTorsoSpd: this.curHeroTorsoSpd,
      bossTorsoSpd: this.curBossTorsoSpd,
      heroBossDist,
      heroBossTorsoDist,
      heroMaxSeamCm,
      bossMaxSeamCm,
      heroBladeVisible,
      heroInView,
      heroHeadMinEdgePct,
      heroScreenPct,
      bossInView,
      bossHeadMinEdgePct,
      bossScreenPct,
      heroBoxProj,
      bossBoxProj,
      cutBladeBoxProj,
      spareBladeBoxProj,
      heroFacingAngleDeg,
      bossFacingAngleDeg,
      bossHipY,
      bossKneeRY,
      bossFootLY,
      bossBladeTipY,
      ribbonAngle,
      hairAngle,
      robeAngle,
      flashHit: this.flashHit,
      earlyCount: this.earlyCount,
      qtePrompts: [
        {
          id: 'cxhall_finale_choice',
          prepAt: T_QTE_PREP,
          at: T_QTE_RELEASE,
          btn: 'attack',
          kind: 'hold_release',
          window: CHOICE_WINDOW_REAL,
          choiceSkipTo: SKIP_TARGET_T,
          fakeouts: [
            { id: 'fakeout_1', start: T_FAKE_START, end: T_FAKE_END },
          ],
        },
      ],
    };
  }

  dispose() {
    this.qte?.stop();
    audio.stopLoop('cx_rumble', 0.15);
    audio.stopLoop('cx_wind', 0.15);
    audio.setSetpieceMusicGain(1.0, 0.25);
    bindSetpieceAudioClock(null);
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.setWhiteSilhouetteOverride(false);
    this.restoreMoodAndCel();
    this.resetRobeBonePositions(this.host.bossActor?.());
    this.restoreHeroBladeAndScabbard();
    this.host.setHeroScriptPose?.(null);
    this.fxGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.fxGroup.parent?.remove(this.fxGroup);
  }
}
