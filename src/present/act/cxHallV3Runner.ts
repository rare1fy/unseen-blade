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
import { fxChips, fxFlare, fxRing, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import { audio } from '../../audio/audio';
import { bindSetpieceAudioClock, cue, syncSetpieceAudioEpoch } from '../../audio/cues';

type Layout = ReturnType<typeof cxHallLayout>;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ Timeline Constants (16.20s total)
export const CX_SHIFT_DUR = 16.20;
const T_QTE_PREP = 0.45;
const T_FAKE1_START = 5.00;
const T_FAKE1_END = 6.00;
const T_BREACH_IN = 6.00;
const T_BREACH_COLLAPSE = 6.12;
const T_BREACH_OUT = 9.80;
const T_FAKE2_START = 10.00;
const T_FAKE2_END = 11.00;
const T_SILENCE_IN = 11.00;
const T_QTE_RELEASE = 13.00;
const T_FLASH_START = 13.50;
const T_FLASH_WHITE_END = 13.534; // 1–2 frames crisp pure white at 30fps
const T_FLASH_END = 13.633;       // +2–3 frames black-bg white-silhouette cross-over (total <= 4f!)
const T_SHEATHE_CLICK = 14.08;
const T_ARMOR_BREAK = 14.32;
const T_FREEZE_START = 14.50;
const T_FREEZE_END = 15.50;

const TELE_FOV = 33.0;
const TELE_DIST_START = 14.08;
const TELE_DIST_END = 12.51; // 11.15% total push-in (strictly <= 15%!)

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

/** Cui Xuan: Fakeout #1 (5.00..6.00s) — sharp forward feint step & torso coil facing Liu Bai, then coldly freezes back! */
const CUI_FAKE1_STEP_TRACK: CineTrack = {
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
      t: 0.28, // Sharp forward foot shift & menacing lean!
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.08, footLZ: 0.34, footRZ: -0.28, toeR: 0.18, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0.12, 0.12, 0], spine: [0.22, -0.06, 0], chest: [0.16, -0.06, 0], head: [-0.18, 0.04, 0],
          armL: [-0.24, -0.12, 0.26], foreL: [-0.62, 0, 0],
          armR: [0.46, -0.16, -0.28], foreR: [-0.48, 0, 0],
          weapon: [0.36, 0, 0],
        },
      },
    },
    {
      t: 0.60, // Holds the menacing feint beat
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.06, footLZ: 0.30, footRZ: -0.24, toeR: 0.12, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.10, 0.10, 0], spine: [0.18, -0.05, 0], chest: [0.12, -0.05, 0], head: [-0.14, 0.04, 0],
          armL: [-0.18, -0.12, 0.22], foreL: [-0.56, 0, 0],
          armR: [0.38, -0.14, -0.24], foreR: [-0.40, 0, 0],
          weapon: [0.30, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Coldly settles back upright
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

/** Cui Xuan: Fakeout #2 (10.00..11.00s) — raises his right-hand blade halfway cleanly while facing Liu Bai, pauses, lowers it back! */
const CUI_FAKE2_RAISE_TRACK: CineTrack = {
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
      t: 0.34, // Raises right arm & Wen Clan blade halfway in a sharp single-hand arc!
      pose: {
        ground: { hipDrop: 0.08, hipZ: -0.02, footLZ: 0.18, footRZ: -0.18, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.04, 0.08, 0], spine: [-0.06, 0.04, 0], chest: [-0.06, 0.02, 0], head: [0.04, -0.10, 0],
          armL: [-0.22, 0.12, 0.24], foreL: [-0.52, 0, 0],
          armR: [-1.42, -0.14, -0.24], foreR: [-0.36, 0, 0],
          weapon: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 0.64, // Stops dead halfway!
      pose: {
        ground: { hipDrop: 0.08, hipZ: -0.02, footLZ: 0.18, footRZ: -0.18, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.04, 0.07, 0], spine: [-0.04, 0.03, 0], chest: [-0.05, 0.02, 0], head: [0.04, -0.09, 0],
          armL: [-0.18, 0.10, 0.22], foreL: [-0.50, 0, 0],
          armR: [-1.36, -0.12, -0.22], foreR: [-0.34, 0, 0],
          weapon: [-0.38, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Lowers blade coldly back to side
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
  // Bridges into CxHallSetpiece's own scene elements (blades, wall/roof collapse, lighting, snow, solids)
  onTriggerBreach: () => void;
  onSetLightingMix: (warmScale: number, coldScale: number) => void;
  onSetPointLightMul?: (mul: number) => void;
  onFinishWorld: () => void;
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
  private readonly axisDir = new THREE.Vector3();
  private readonly camSouthDir = new THREE.Vector3();
  private readonly standoffMid = new THREE.Vector3();
  private readonly yawHeroToBoss: number;
  private readonly yawBossToHero: number;

  active = false;
  shiftT = 0;
  private freezeT: number | null = null;
  private cameraCutPending = false;
  private lastCamShot = -1;
  private cutCount = 0;

  // Event triggers & state
  private breachFired = false;
  private wave1ChimeDone = false;
  private wave2ChimeDone = false;
  private fake1Fired = false;
  private fake2Fired = false;
  private silenceEntered = false;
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
  private minTeleDist = TELE_DIST_START;
  private maxTeleDist = TELE_DIST_START;
  private lastCamBase = new THREE.Vector3();
  private lastCamLook = new THREE.Vector3();
  private lastCamFov = TELE_FOV;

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

    // 6 dynamic flame clusters perched cleanly atop the 6 existing bronzeLamp pedestals in cx_vault.ts
    const lampSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
      // [x, y, z, extinguishTime]
      [L.cx - northColOff, 1.82, L.northWallZ + 1.10, 6.45],
      [L.cx + northColOff, 1.82, L.northWallZ + 1.10, 6.72],
      [L.westWallX + 0.95, 1.82, L.Z0 + 6.4 * L.C,    7.40],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 6.2 * L.C,    7.78],
      [L.westWallX + 0.95, 1.82, L.Z0 + 12.2 * L.C,   8.45],
      [L.eastWallX - 0.95, 1.82, L.Z0 + 12.6 * L.C,   8.90],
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
      outAt: T_QTE_RELEASE,
      extinguished: false,
      isLast: true,
    });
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

    // 2) Cleaved Snowflakes: 46 matched pairs of cleanly halved voxel flakes along the horizontal slash path (top half + bottom half!)
    //    plus 48 intact square flakes scattered higher/lower so the clean horizontal cleave reads IMMEDIATELY on the black flash frame!
    const flakeGeo = new THREE.BoxGeometry(1, 1, 1);
    const flakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.6), toneMapped: false, fog: false });
    this.cleavedSnowMat = flakeMat;
    const cutPairs = 46;
    const intactCount = 48;
    const totalCount = cutPairs * 2 + intactCount;
    const cim = new THREE.InstancedMesh(flakeGeo, flakeMat, totalCount);
    cim.frustumCulled = false;
    cim.visible = false;
    cim.userData.noBatch = true;
    cim.name = 'cxV3CleavedSnow';
    this.fxGroup.add(cim);
    this.cleavedSnowIM = cim;
    this.cleavedSnowData = [];
    // Matched top/bottom cut half-flakes straddling the exact slash line (y = 1.26m)
    for (let i = 0; i < cutPairs; i++) {
      const along = ((i / (cutPairs - 1)) - 0.5) * 14.4 + ((i * 37) % 9 - 4) * 0.06;
      const offZ = (((i * 23) % 7) - 3) * 0.26;
      const wx = this.standoffMid.x + this.axisDir.x * along + this.camSouthDir.x * offZ;
      const wz = this.standoffMid.z + this.axisDir.z * along + this.camSouthDir.z * offZ;
      const w = 0.095 + ((i * 17) % 5) * 0.014;
      const halfH = w * 0.42; // flat crisp rectangular half-flake!
      const shear = ((i % 3) - 1) * 0.04;
      for (const side of [1, -1] as const) {
        this.cleavedSnowData.push({
          x: wx + this.axisDir.x * (side * shear),
          y: 1.26 + side * (0.075 + ((i * 13) % 5) * 0.018),
          z: wz,
          side,
          vx: this.axisDir.x * (side * 0.42 + 0.35),
          vy: side * (1.15 + ((i * 11) % 7) * 0.14),
          sx: w,
          sy: halfH,
          sz: halfH,
          isCutHalf: true,
        });
      }
    }
    // Intact square snowflakes drifting higher & lower away from the blade path
    for (let i = 0; i < intactCount; i++) {
      const along = (((i * 41) % 97) / 97 - 0.5) * 15.2;
      const side = i % 2 === 0 ? 1 : -1;
      const offY = side * (0.68 + (((i * 29) % 23) / 23) * 2.15);
      const offZ = (((i * 19) % 11) - 5) * 0.36;
      const wx = this.standoffMid.x + this.axisDir.x * along + this.camSouthDir.x * offZ;
      const wz = this.standoffMid.z + this.axisDir.z * along + this.camSouthDir.z * offZ;
      const s = 0.068 + ((i * 7) % 4) * 0.014;
      this.cleavedSnowData.push({
        x: wx,
        y: Math.max(0.22, 1.26 + offY),
        z: wz,
        side,
        vx: (i % 3 - 1) * 0.28 + this.axisDir.x * 0.55,
        vy: side * 0.32 - 0.18,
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

  private syncHeroSheathedState(hero: BattleActor, t: number) {
    this.ensureHeroHipScabbard(hero);
    const b = hero.bones as Record<string, THREE.Object3D | undefined>;
    // Rule 4: Blade stays 100% hidden in scabbard until 13.50s flash strike, then clicks back home at 14.08s!
    const bladeDrawn = t >= T_FLASH_START && t < T_SHEATHE_CLICK;
    if (b.blade) b.blade.visible = bladeDrawn;
    if (b.weapon) b.weapon.visible = true;
    if (this.heroScabbard) {
      this.heroScabbard.visible = true;
      const hiltStub = this.heroScabbard.children[3];
      const ring = this.heroScabbard.children[4];
      if (hiltStub) hiltStub.visible = false;
      if (ring) ring.visible = false;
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
      this.shiftT = Math.max(0, Math.min(CX_SHIFT_DUR - 0.02, t));
      if (this.shiftT < T_BREACH_COLLAPSE) {
        this.breachFired = false;
      } else if (!this.breachFired) {
        this.breachFired = true;
        this.host.onTriggerBreach();
      }
      if (this.shiftT >= T_FLASH_START) {
        this.flashHit = true;
      }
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
      this.basePhase1Mood = { ...md, sky: false, bg: 0x1a120f, fog: 0x261a15, fogD: 0.009 };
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
        // CxHallSetpiece manages its own warmLights/coldLights via onSetPointLightMul; skip them here to avoid double-scaling
        if (lt.parent?.name === 'cxHallSetpiece') return;
        this.savedStaticLights.set(lt, lt.intensity);
      }
    });
  }

  private applySetpieceMoodAndCel(blendK: number, usePhase2Base: boolean, fogSurge = 0) {
    const k = clamp01(blendK);
    const fromMood = usePhase2Base ? this.basePhase2Mood : this.basePhase1Mood;
    const target = this.setpieceMoodTarget;
    if (fromMood && target) {
      const skyOn = usePhase2Base || k >= 0.45;
      const blendedTarget: Mood = fogSurge > 0.001
        ? {
          ...target,
          sky: skyOn,
          fog: new THREE.Color(target.fog).lerp(new THREE.Color(0xdbe3ee), fogSurge * 0.72).getHex(),
          bg: new THREE.Color(target.bg).lerp(new THREE.Color(0xdbe3ee), fogSurge * 0.72).getHex(),
          fogD: lerp(target.fogD, 0.24, fogSurge),
        }
        : { ...target, sky: skyOn };
      applyMood({ ...fromMood, sky: skyOn }, blendedTarget, k);
      if (fogSurge > 0.001 && worldScene.fog instanceof THREE.FogExp2) {
        worldScene.fog.density = Math.max(worldScene.fog.density, lerp(0.034, 0.24, fogSurge));
      }
    }
    // Scale all HemisphereLights by lerp(1.0, 0.5, k) on top of applyMood (matches stills_capture_script __dim(0.2, 0.5, 1.0))
    const hemiMul = lerp(1.0, 0.5, k);
    worldScene.traverse(o => {
      if ((o as THREE.HemisphereLight).isHemisphereLight) {
        (o as THREE.HemisphereLight).intensity *= hemiMul;
      }
    });
    // Scale all PointLights / SpotLights by lerp(1.0, 0.2, k)
    const ptMul = lerp(1.0, 0.2, k);
    this.lastPointMul = ptMul;
    for (const [lt, origI] of this.savedStaticLights) {
      lt.intensity = origI * ptMul;
    }
    this.host.onSetPointLightMul?.(ptMul);

    GRADE.sat = lerp(this.baseGradeSat, 0.3, k);
    GRADE.vig = lerp(this.baseGradeVig, 0.4, k);
    GRADE.exposure = lerp(this.baseGradeExposure, 1.25, k);

    if (k > 0.001) {
      setActorCelOverride({
        tint: [0.20, 0.21, 0.25],
        dir: [this.axisDir.z, 0.55, -this.axisDir.x],
        shadow: [0.5, 0.55, 0.7],
        weight: k,
      });
    } else {
      setActorCelOverride(null);
    }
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
    if (this.basePhase2Mood) {
      applyMood(this.basePhase2Mood);
    }
    GRADE.sat = this.baseGradeSat;
    GRADE.vig = this.baseGradeVig;
    GRADE.exposure = this.baseGradeExposure;
    this.moodCaptured = false;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.captureBaseMoodAndLights();
    this.shiftT = 0;
    this.freezeT = null;
    this.cameraCutPending = true;
    this.lastCamShot = -1;
    this.cutCount = 0;
    this.breachFired = false;
    this.wave1ChimeDone = false;
    this.wave2ChimeDone = false;
    this.fake1Fired = false;
    this.fake2Fired = false;
    this.silenceEntered = false;
    this.hbIdx = 0;
    this.releaseCueFired = false;
    this.flashFired = false;
    this.sheatheClickFired = false;
    this.armorBreakFired = false;
    this.heroFlinchT = -10;
    this.flashHit = false;
    this.earlyCount = 0;
    this.lastSampleT = -1;
    this.curHeroTorsoSpd = 0;
    this.curBossTorsoSpd = 0;
    this.minTeleDist = TELE_DIST_START;
    this.maxTeleDist = TELE_DIST_START;

    for (const f of this.flames) {
      f.extinguished = false;
      f.group.visible = true;
      f.group.rotation.set(0, 0, 0);
    }
    if (this.lastLanternPivot) {
      this.lastLanternPivot.visible = true;
      this.lastLanternPivot.rotation.set(0, 0, 0);
    }
    if (this.lastLanternLight) this.lastLanternLight.intensity = 5.2;
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    if (this.cleavedSnowIM) this.cleavedSnowIM.visible = false;
    if (this.fgSnowIM) this.fgSnowIM.visible = false;
    this.fxGroup.visible = true;

    this.host.onShiftStart?.();
    GRADE.setpieceHdr = true;
    GRADE.flashHold = false;
    this.host.setHeroInv(28);
    this.host.placeHeroSafe(this.standoffHero.x, this.standoffHero.z);
    this.host.setBossPos?.(this.standoffBoss.x, 0, this.standoffBoss.z, Math.PI);

    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();
    if (ha) {
      this.resetArmBonePositions(ha);
      this.heroRestSeams = captureRestSeamDists(ha);
      this.heroCtrl.reset();
      this.host.setHeroScriptPose?.(() => {});
      this.syncHeroSheathedState(ha, 0);
    }
    if (ba) {
      this.resetArmBonePositions(ba);
      this.bossRestSeams = captureRestSeamDists(ba);
      this.bossCtrl.reset();
      // Ensure Cui Xuan holds his drawn Wen Clan ring blade (Phase 2 weapon) cleanly!
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
    }

    // Audio setup: bind setpiece clock, duck BGM softly into tense ambience, open with blade chorus & low tremor
    bindSetpieceAudioClock(() => this.shiftT, true);
    audio.setSetpieceMusicGain(0.18, 0.8);
    cue('bladeChorus', 0.95);
    audio.startLoop('cx_rumble', 'ub_sp_rumble_loop_', { gain: 0.22, rate: 0.88, fadeIn: 0.45 });

    // Start single continuous "hold Attack -> release at 13.00s" QTE with 2 psychological fakeout traps!
    if (this.qte) {
      this.qte.setDebugMode(this.qteMode);
      const onEarly = () => {
        this.earlyCount++;
        this.heroFlinchT = this.shiftT;
        cue('drySheathe', 0.88);
        cue('hurt', 0.72);
        shake(0.18 * TUNE.shake);
      };
      this.qte.start(
        [
          {
            id: 'cxhall_v3_standoff_hold',
            prepAt: T_QTE_PREP,
            at: T_QTE_RELEASE,
            btn: 'attack',
            kind: 'hold_release',
            color: 0xffdc72,
            window: 0.85,    // >= 0.45s real time!
            slowScale: 0.35, // slows world to 35% without freezing!
            fakeouts: [
              { id: 'fakeout_1', start: T_FAKE1_START, end: T_FAKE1_END, onEarlyRelease: onEarly },
              { id: 'fakeout_2', start: T_FAKE2_START, end: T_FAKE2_END, onEarlyRelease: onEarly },
            ],
            onPrep: () => {
              cue('sheathe', 0.62);
            },
            onEnter: () => {
              if (!this.releaseCueFired) {
                this.releaseCueFired = true;
                cue('bladeRing', 1.0);
                cue('spQteCue', 0.92);
              }
            },
            onHit: () => {
              this.flashHit = true;
              // Snap timeline cleanly to Flash Cross start (13.50s) so the release feels instantaneous!
              if (this.shiftT < T_FLASH_START) this.shiftT = T_FLASH_START;
            },
            onMiss: () => {
              this.flashHit = false;
              cue('hurt', 0.85);
              cue('cutHeavy', 0.75);
              shake(0.26 * TUNE.shake);
              if (this.shiftT < T_FLASH_START) this.shiftT = T_FLASH_START;
            },
          },
        ],
        {
          seenKey: 'cxhall_v3_standoff',
          slowScale: 0.35,
          hitstopDur: 0, // crisp immediate flash cross on release!
          defaultWindow: 0.85,
          firstWindow: 0.95,
          skipHoldDur: 0.72,
          skipAfter: 0.45,
          missDamage: 6,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
    }

    this.applyVisualsAt(0, 1 / 60, true);
  }

  /** Clean skip: identical Phase-2 blade layout, hero/boss landing positions, 0 damage, no poise break. */
  skip() {
    if (!this.active) return;
    if (this.qte?.active) this.qte.finish(true);
    this.finishClean(true);
  }

  private finishClean(skipped: boolean) {
    if (!this.active) return;
    this.active = false;
    this.freezeT = null;

    if (!skipped && this.qte?.active) {
      this.qte.finish(false);
    }

    // Stop all setpiece loops & restore BGM cleanly
    audio.stopLoop('cx_rumble', 0.35);
    audio.stopLoop('cx_wind', 0.45);
    audio.setSetpieceMusicGain(1.0, 0.85);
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
    this.heroCtrl.reset();
    this.bossCtrl.reset();

    // Hide temporary standoff-only props so Phase-2 arena matches original overhead layout 100%!
    this.fxGroup.visible = false;
    if (this.lastLanternPivot) this.lastLanternPivot.visible = false;
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    if (this.cleavedSnowIM) this.cleavedSnowIM.visible = false;
    if (this.fgSnowIM) this.fgSnowIM.visible = false;

    // Finalize all 26 blades, collapsed north wall, snowy Xudu, cold/warm lighting & solids
    this.host.onFinishWorld();

    // Unified deterministic landing positions (identical for allhit, allmiss, early, and skip!)
    this.host.placeHeroSafe(this.postHero.x, this.postHero.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.body.position.set(0, 0, 0);
      ha.body.rotation.set(0, 0, 0);
      ha.yaw = this.yawBossToHero; // facing back toward Cui Xuan on left!
      ha.root.rotation.y = ha.yaw;
    }
    this.host.setBossPos?.(this.postBoss.x, 0, this.postBoss.z, this.yawHeroToBoss);
    const ba = this.host.bossActor?.();
    if (ba) {
      ba.body.position.set(0, 0, 0);
      ba.body.rotation.set(0, 0, 0);
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;
    }

    this.host.ensureFoesSafe();
    this.host.onShiftEnd?.();
  }

  /** Play a deep muffled two-pulse heartbeat using WebAudio low-end tone synthesis during The Silence (11..13s). */
  private playHeartbeat(gain: number) {
    audio.tone(58, 0.11, { to: 36, gain: gain * 0.42 });
    window.setTimeout(() => {
      if (this.active && this.shiftT >= T_SILENCE_IN && this.shiftT < T_FLASH_START) {
        audio.tone(48, 0.14, { to: 30, gain: gain * 0.28 });
      }
    }, 175);
  }

  update(realDt: number, qteSnap?: SetpieceQteInputSnap): number {
    if (!this.active) return 0;
    const rdt = Math.min(0.05, Math.max(0.001, realDt));
    this.host.setHeroInv(28);

    if (this.freezeT !== null) {
      this.applyVisualsAt(this.freezeT, rdt, true);
      return 0;
    }

    syncSetpieceAudioEpoch(this.shiftT);

    // Step QTE chain on real time -> get slowmo-scaled simDt (0.35x during release window, 1.0x otherwise)
    let simDt = rdt;
    if (this.qte?.active && qteSnap) {
      const out = this.qte.step(rdt, this.shiftT, qteSnap);
      if (out.skipped) {
        this.finishClean(true);
        return 0;
      }
      simDt = out.simDt;
    }

    this.shiftT += simDt;

    // ------------------------------------------------------------------ Timeline Audio & World Beats
    if (!this.wave1ChimeDone && this.shiftT >= 2.02) {
      this.wave1ChimeDone = true;
      cue('bladeRing', 0.72);
      shake(0.10 * TUNE.shake);
    }
    if (!this.wave2ChimeDone && this.shiftT >= 3.60) {
      this.wave2ChimeDone = true;
      cue('bladeRing', 0.85);
      shake(0.14 * TUNE.shake);
    }
    if (!this.fake1Fired && this.shiftT >= 5.18) {
      this.fake1Fired = true;
      // Loudest metallic ring right as Blade #8 slams 1.05m beside Liu Bai!
      cue('bladeRing', 1.0);
      cue('spBellShatter', 0.75);
      cue('draw', 0.90);
      shake(0.24 * TUNE.shake);
    }
    if (!this.breachFired && this.shiftT >= T_BREACH_COLLAPSE) {
      this.breachFired = true;
      this.host.onTriggerBreach();
      cue('spRoofCrash', 0.92);
      audio.startLoop('cx_wind', 'ub_sp_high_wind_loop_', { gain: 0.34, rate: 0.94, fadeIn: 0.65 });
    }
    if (!this.fake2Fired && this.shiftT >= 10.12) {
      this.fake2Fired = true;
      cue('swishHeavy', 0.72);
      cue('draw', 0.65);
    }
    if (!this.silenceEntered && this.shiftT >= T_SILENCE_IN) {
      this.silenceEntered = true;
      // Drain all loud ambience & music -> dead cold silence with only faint winter wind + slowing heartbeat!
      audio.stopLoop('cx_rumble', 0.45);
      audio.setSetpieceMusicGain(0.0, 0.50);
      audio.modLoop('cx_wind', { gain: 0.14, rate: 0.82, ramp: 0.65 });
    }
    // 3 slowing heartbeats inside 11.00..13.00s: 11.30s, 12.02s (+0.72s), 12.82s (+0.80s)
    const hbTimes = [11.30, 12.02, 12.82];
    if (this.hbIdx < hbTimes.length && this.shiftT >= hbTimes[this.hbIdx]) {
      this.playHeartbeat(0.85 + this.hbIdx * 0.12);
      this.hbIdx++;
    }
    if (!this.flashFired && this.shiftT >= T_FLASH_START) {
      this.flashFired = true;
      cue('spSlashGiant', 1.0);
      cue('hitIai', 0.95);
      shake(0.42 * TUNE.shake);
      // Burst steel sparks along midpoint
      fxSparks(this.standoffMid.clone().setY(1.25), 0xfff4d4, 24, 7.5, { life: 0.48 });
      fxFlare(this.standoffMid.clone().setY(1.25), 0xffffff, 2.2, 0.16);
    }
    if (!this.sheatheClickFired && this.shiftT >= T_SHEATHE_CLICK) {
      this.sheatheClickFired = true;
      cue('sheathe', 0.92);
      fxSparks(this.postHero.clone().add(V3(0, 0.95, 0)), 0xffe490, 10, 3.2, { life: 0.30 });
    }
    if (!this.armorBreakFired && this.shiftT >= T_ARMOR_BREAK) {
      this.armorBreakFired = true;
      if (this.flashHit) {
        cue('guardBreak', 1.0);
        cue('armor', 0.88);
        shake(0.28 * TUNE.shake);
        const chest = this.postBoss.clone().setY(1.25);
        fxChips(chest, [0xc2b8b6, 0x2a262c, 0xcfa04c, 0xa8b4b0], 18, { speed: 4.8, up: 3.4, size: 0.09 });
        fxSparks(chest, 0xffe896, 18, 5.5, { life: 0.45 });
        fxRing(this.postBoss.clone().setY(0.10), 0xdceeff, 2.4, { life: 0.55 } as never);
      }
    }

    this.applyVisualsAt(this.shiftT, Math.max(simDt, 1 / 120), false);

    if (this.shiftT >= CX_SHIFT_DUR) {
      this.finishClean(false);
    }
    return simDt;
  }

  private applyVisualsAt(t: number, dt: number, instant: boolean) {
    // 1) Camera cut detection (Breach OTS 6.0..9.8, Tight Silence two-shot 11.0..13.5, Flash Cross 13.5..13.633 -> Post-Cross!)
    const shotId =
      t < T_BREACH_IN ? 0 :
      t < T_BREACH_OUT ? 1 :
      t < T_SILENCE_IN ? 2 :
      t < T_FLASH_START ? 3 :
      t < T_FLASH_END ? 4 : 5;
    if (this.lastCamShot !== -1 && shotId !== this.lastCamShot) {
      this.cameraCutPending = true;
      this.cutCount++;
    }
    this.lastCamShot = shotId;

    // 2) Causal lighting shift: Warm candlelight while wall intact (<6.16s) -> Bright moonlit snowy night illuminates breach immediately during 6.16..7.40s -> Cold moonlit silence -> P2 half-and-half!
    let warmScale = 1.0;
    let coldScale = 0.0;
    if (t < T_BREACH_COLLAPSE + 0.04) {
      const lean = t < 1.5 ? 0.92 + 0.08 * Math.sin(t * 14) : 1.0;
      warmScale = 1.15 * lean;
      coldScale = 0.0;
    } else if (t < T_BREACH_COLLAPSE + 1.35) {
      const u = smooth((t - (T_BREACH_COLLAPSE + 0.04)) / 1.31);
      warmScale = lerp(1.15, 0.56, u);
      coldScale = lerp(0.0, 1.15, u);
    } else if (t < T_BREACH_OUT) {
      const u = smooth((t - (T_BREACH_COLLAPSE + 1.35)) / (T_BREACH_OUT - (T_BREACH_COLLAPSE + 1.35)));
      warmScale = lerp(0.56, 0.44, u);
      coldScale = lerp(1.15, 1.08, u);
    } else if (t < T_QTE_RELEASE) {
      warmScale = 0.36;
      coldScale = 1.12;
    } else if (t < T_FREEZE_END) {
      warmScale = 0.25;
      coldScale = 1.18;
    } else {
      const u = smooth((t - T_FREEZE_END) / (CX_SHIFT_DUR - T_FREEZE_END));
      warmScale = lerp(0.25, 1.0, u);
      coldScale = lerp(1.18, 1.0, u);
    }
    this.host.onSetLightingMix(warmScale, coldScale);

    // Step 2: Blend setpiece mood/fog/lights/cel-override in over 1.0s at start, out over 1.5s at end
    const restoreStart = Math.max(1.0, CX_SHIFT_DUR - 1.5);
    const inOutro = t >= restoreStart;
    const moodBlendK = t < 1.0
      ? smooth(t / 1.0)
      : inOutro
        ? 1.0 - smooth((t - restoreStart) / 1.5)
        : 1.0;
    this.applySetpieceMoodAndCel(moodBlendK, inOutro, 0);

    const inBlackSil = t >= T_FLASH_WHITE_END && t < T_FLASH_END;

    // 3) Bronze lamp flames: lean together in unison at 0..1.5s, extinguish row-by-row at 6.4..8.9s, last lantern sways at 10..11s & snuffs at 13.00s!
    const draftLean = t < 1.5 ? smooth(t / 0.45) * (0.48 + 0.10 * Math.sin(t * 15)) : (t >= T_BREACH_COLLAPSE + 0.35 ? 0.62 : 0.14);
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      if (t >= f.outAt) {
        if (!f.extinguished) {
          f.extinguished = true;
          f.group.visible = false;
          if (f.isLast && this.lastLanternLight) this.lastLanternLight.intensity = 0;
          // Crisp tiny voxel ash/ember flecks (ZERO smooth smoke quads!)
          fxChips(f.basePos.clone().add(V3(0, 0.24, 0)), [0x4c525e, 0x767e8c, 0xffaa44], 5, { speed: 1.2, up: 2.2, size: 0.05 });
        }
        continue;
      }
      f.extinguished = false;
      f.group.visible = !inBlackSil;
      const flick = 0.88 + 0.18 * Math.sin(t * 19 + i * 2.1);
      f.flame.scale.set(1, flick, 1);
      f.core.scale.set(1, 0.9 + 0.14 * Math.cos(t * 23 + i), 1);
      f.group.rotation.z = draftLean + 0.08 * Math.sin(t * 13 + i);
      if (f.isLast && this.lastLanternLight) {
        const dying = t >= T_SILENCE_IN ? 1 - 0.45 * smooth((t - T_SILENCE_IN) / (T_QTE_RELEASE - T_SILENCE_IN)) : 1;
        this.lastLanternLight.intensity = inBlackSil ? 0 : 5.2 * dying * (0.85 + 0.25 * Math.sin(t * 16)) * this.lastPointMul;
      }
    }
    if (this.lastLanternPivot) {
      const windSway =
        t < T_BREACH_COLLAPSE ? 0.04 * Math.sin(t * 2.2) :
        t < T_FAKE2_START ? 0.24 * Math.sin(t * 4.4) :
        t < T_SILENCE_IN ? 0.42 * Math.sin((t - T_FAKE2_START) * 6.8) :
        0.16 * Math.sin(t * 2.8) * Math.max(0.25, 1 - (t - T_SILENCE_IN) / 3.0);
      this.lastLanternPivot.rotation.z = windSway;
      this.lastLanternPivot.rotation.x = 0.08 * Math.cos(t * 3.1) * (t >= T_BREACH_COLLAPSE ? 1 : 0.2);
    }

    // 4) High-contrast Flash-Cross post-processing:
    //    13.500..13.534s: crisp pure white flash (ZERO top-left grey blob!)
    //    13.534..13.633s: pitch-black snow night + pure white fighter silhouettes + single thin white slash + halved snowflakes (GRADE.impact = 3.0, ZERO red!)
    if (t >= T_FLASH_START && t < T_FLASH_WHITE_END) {
      GRADE.flashCol.setHex(0xffffff);
      GRADE.flash = 1.0;
      GRADE.flashHold = true;
      GRADE.impact = 0;
      this.setWhiteSilhouetteOverride(false);
    } else if (inBlackSil) {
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

    // 5) Single Thin White Cross Slash & Cleanly Halved Snowflakes (雪片被细白刀光齐齐切成两半!)
    if (this.crossSlashGroup) {
      const showSlash = t >= T_FLASH_WHITE_END && t < 14.08;
      this.crossSlashGroup.visible = showSlash;
      if (showSlash) {
        const age = t - T_FLASH_WHITE_END;
        const fade = inBlackSil ? 1.0 : Math.max(0.08, 1 - (age / 0.52));
        this.crossSlashGroup.scale.set(1, Math.max(0.18, fade), 1);
      }
    }
    if (this.cleavedSnowIM) {
      const showCleaved = t >= T_FLASH_WHITE_END && t < CX_SHIFT_DUR;
      this.cleavedSnowIM.visible = showCleaved;
      if (showCleaved) {
        if (this.cleavedSnowMat) {
          // HDR bright white during pitch-black flash frame so every sliced half-flake pops crisply; natural snow white after!
          if (inBlackSil) this.cleavedSnowMat.color.setRGB(2.6, 2.6, 2.6);
          else this.cleavedSnowMat.color.setHex(0xeef6ff);
        }
        const age = Math.min(1.6, Math.max(0, t - T_FLASH_WHITE_END));
        // On the flash frame itself (age ~0.04..0.10s), cut halves sit cleanly parted by a razor gap right along the white slash!
        const splitU = inBlackSil
          ? 0.08 + age * 0.95
          : (age < 0.85 ? smooth(age / 0.85) : 1.0 + (age - 0.85) * 0.08);
        for (let i = 0; i < this.cleavedSnowData.length; i++) {
          const d = this.cleavedSnowData[i];
          const py = Math.max(0.14, d.y + d.vy * splitU * (d.isCutHalf ? 0.52 : 0.35));
          const px = d.x + d.vx * splitU * (d.isCutHalf ? 0.30 : 0.25);
          this.tmpPos.set(px, py, d.z);
          if (d.isCutHalf && inBlackSil) {
            // Keep cut halves horizontally aligned on the flash frame so the clean horizontal slice reads unmistakably!
            this.tmpQuat.setFromEuler(new THREE.Euler(0, 0, d.side * 0.04));
          } else {
            this.tmpQuat.setFromEuler(new THREE.Euler(age * 1.1 + i * 0.3, age * 0.8, d.side * age * 0.6));
          }
          this.tmpScale.set(d.sx, d.sy, d.sz);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.cleavedSnowIM.setMatrixAt(i, this.tmpMat);
        }
        this.cleavedSnowIM.instanceMatrix.needsUpdate = true;
      }
    }

    // 6) Update Actors (Hero & Boss): positions, forward-kinematic poses, cloth wind, scabbard!
    this.updateActors(t, dt, instant);

    // 7) Update Camera & Foreground Parallax Snow + Shallow Telephoto DOF (CineLens)
    const camNow = this.computeCamPose(t);
    this.lastCamBase.copy(camNow.base);
    this.lastCamLook.copy(camNow.look);
    this.lastCamFov = camNow.fov;

    if (this.fgSnowIM) {
      // Causal snow inflow: foreground snow pours in as soon as the breach opens (6.45s)!
      const snowOn = t >= T_BREACH_COLLAPSE + 0.33 && !(t >= T_FLASH_START && t < T_FLASH_END);
      this.fgSnowIM.visible = snowOn;
      if (snowOn) {
        const snowFade = smooth((t - (T_BREACH_COLLAPSE + 0.33)) / 0.95);
        const fgMat = this.fgSnowIM.material as THREE.MeshBasicMaterial;
        fgMat.opacity = 0.64 * snowFade;
        const fwd = camNow.look.clone().sub(camNow.base).normalize();
        const right = fwd.clone().cross(V3(0, 1, 0)).normalize();
        const up = right.clone().cross(fwd).normalize();
        const tSnow = t >= T_FREEZE_START && t <= T_FREEZE_END
          ? T_FREEZE_START + (t - T_FREEZE_START) * 0.35
          : t;
        for (let i = 0; i < this.fgSnowData.length; i++) {
          const d = this.fgSnowData[i];
          const lx = ((((d.rx + d.vx * tSnow) % 11.5) + 17.25) % 11.5) - 5.75;
          const ly = ((((d.ry + d.vy * tSnow) % 5.6) + 8.4) % 5.6) - 2.8;
          this.tmpPos
            .copy(camNow.base)
            .addScaledVector(fwd, d.rz)
            .addScaledVector(right, lx)
            .addScaledVector(up, ly);
          this.tmpQuat.setFromEuler(new THREE.Euler(tSnow * 1.4 + i, tSnow * 1.1, i));
          this.tmpScale.setScalar(d.s);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.fgSnowIM.setMatrixAt(i, this.tmpMat);
        }
        this.fgSnowIM.instanceMatrix.needsUpdate = true;
      }
    }

    // Telephoto shallow DOF + 7.5% cinema letterbox
    const focusDist = camNow.base.distanceTo(this.standoffMid);
    const inFlash = t >= T_FLASH_START && t < T_FLASH_END;
    const isOts = t >= T_BREACH_IN && t < T_BREACH_OUT;
    const lb = t >= T_FREEZE_END ? 0.075 * (1 - smooth((t - T_FREEZE_END) / (CX_SHIFT_DUR - T_FREEZE_END))) : 0.075;
    CINE_LENS.apply({
      enabled: !inFlash,
      focusDist,
      focusRange: isOts ? 14.0 : 4.2,
      maxBlur: inFlash ? 0 : (isOts ? 2.4 : 5.2),
      bgScale: isOts ? 0.16 : 0.42,
      halation: t >= T_BREACH_COLLAPSE ? 0.12 : 0.34,
      anamorphic: t >= T_FLASH_END && t < 14.3 ? 0.35 : 0,
      letterbox: lb,
    });
  }

  private updateActors(t: number, dt: number, instant: boolean) {
    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();

    // Compute deterministic positions & yaws
    let hx = this.standoffHero.x, hy = 0, hz = this.standoffHero.z, hYaw = this.yawHeroToBoss;
    let bx = this.standoffBoss.x, by = 0, bz = this.standoffBoss.z, bYaw = this.yawBossToHero;

    if (t < 1.45) {
      // Cui Xuan starts clearly back-turned (facing North, 0..0.38s), then slowly turns toward Liu Bai over 0.38..1.45s!
      const turnU = smooth((t - 0.38) / 1.07);
      const delta = Math.atan2(Math.sin(this.yawBossToHero - Math.PI), Math.cos(this.yawBossToHero - Math.PI));
      bYaw = Math.PI + delta * turnU;
    } else if (t >= T_FAKE1_START && t < T_FAKE1_END) {
      // Fakeout #1: Cui Xuan shifts forward 0.35m along axis (still 8.57m >= 8.0m from Hero!), then steps back!
      const u = (t - T_FAKE1_START) / (T_FAKE1_END - T_FAKE1_START);
      const stepAmt = u < 0.28 ? smooth(u / 0.28) : (u < 0.62 ? 1.0 : 1.0 - smooth((u - 0.62) / 0.38));
      bx = this.standoffBoss.x - this.axisDir.x * 0.35 * stepAmt;
      bz = this.standoffBoss.z - this.axisDir.z * 0.35 * stepAmt;
    } else if (t >= T_FLASH_START && t < T_FLASH_END) {
      // <= 4 frames cross-over streak!
      const u = clamp01((t - T_FLASH_START) / (T_FLASH_END - T_FLASH_START));
      hx = lerp(this.standoffHero.x, this.postHero.x, u);
      hz = lerp(this.standoffHero.z, this.postHero.z, u);
      hy = Math.sin(u * Math.PI) * 0.28;
      bx = lerp(this.standoffBoss.x, this.postBoss.x, u);
      bz = lerp(this.standoffBoss.z, this.postBoss.z, u);
      by = 0;
    } else if (t >= T_FLASH_END) {
      hx = this.postHero.x; hz = this.postHero.z; hy = 0;
      bx = this.postBoss.x; bz = this.postBoss.z; by = 0;
      // Back-to-back after cross-over: Liu Bai faces away from Cui Xuan (East-North-East), Cui Xuan faces away from her (West-South-West)!
      hYaw = this.yawHeroToBoss;
      bYaw = this.yawBossToHero;
    }

    // Wind vector drives continuous ribbon/hair/robe motion throughout the entire standoff (ramps up after North Wall breach!)
    const windPow = t < 1.5 ? 1.6 : (t < T_BREACH_COLLAPSE ? 0.95 : (t < T_SILENCE_IN ? 3.8 : 2.3));
    const heroWind = V3(-0.75 * windPow, 0.06, 1.15 * windPow);
    const bossWind = V3(-0.65 * windPow, 0.04, 1.05 * windPow);

    if (ha) {
      this.host.placeHeroSafe(hx, hz);
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.home.set(hx, hy, hz);
      ha.root.position.set(hx, hy, hz);
      this.resetArmBonePositions(ha);
      this.syncHeroSheathedState(ha, t);

      let clipId = 'cx_cangfeng';
      let blendDur = 0.06;
      const flinchAge = t - this.heroFlinchT;
      if (t >= T_FLASH_START && t < T_FLASH_END) {
        clipId = 'cx_flash';
        blendDur = 0.015;
        sampleCineTrack(ha, HERO_FLASH_CROSS_TRACK, 0, this.heroWork);
      } else if (t >= T_FLASH_END) {
        clipId = 'cx_postflash';
        blendDur = 0.04;
        const u = clamp01((t - T_FLASH_END) / (T_FREEZE_START - T_FLASH_END));
        sampleCineTrack(ha, HERO_POSTFLASH_SHEATHE_TRACK, u, this.heroWork);
      } else if (flinchAge >= 0 && flinchAge < 0.55) {
        clipId = 'cx_flinch';
        blendDur = 0.04;
        sampleCineTrack(ha, HERO_FLINCH_TRACK, clamp01(flinchAge / 0.55), this.heroWork);
      } else {
        const holdU = clamp01((t - T_QTE_PREP) / (T_QTE_RELEASE - T_QTE_PREP));
        sampleCineTrack(ha, HERO_CANGFENG_TRACK, holdU * 0.85, this.heroWork);
      }
      this.heroWork.yaw = hYaw;
      // Subtle calm breath overlay (strictly tiny amplitude so torso displacement speed stays << 0.05 m/s!)
      if (t < T_FLASH_START || t >= T_FLASH_END) {
        applyBreathOverlay(this.heroWork, t, { period: 3.6, amp: 0.45, sway: 0 });
      }
      // CRITICAL: pass monotonic simulation time `t` (NOT `dt`!) + explicit `instant` so CineActorController cross-fades cleanly and never freezes in pre-setpiece yaw!
      this.heroCtrl.apply(ha, clipId, this.heroWork, t, {
        blendDur: instant ? 0 : blendDur,
        instant,
        clothEnv: { wind: heroWind, updraft: 0.08, gustAmp: 0.34 },
      });
      ha.yaw = hYaw;
      ha.root.rotation.y = hYaw;
      this.resetArmBonePositions(ha);
    }

    if (ba) {
      this.host.setBossPos?.(bx, by, bz, bYaw);
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.home.set(bx, by, bz);
      ba.root.position.set(bx, by, bz);
      this.resetArmBonePositions(ba);
      if (ba.bones.fan) ba.bones.fan.visible = false;
      if (ba.bones.blade) ba.bones.blade.visible = true;

      let clipId = 'cui_stand';
      let blendDur = 0.06;
      if (t >= T_FAKE1_START && t < T_FAKE1_END) {
        clipId = 'cui_fake1';
        sampleCineTrack(ba, CUI_FAKE1_STEP_TRACK, (t - T_FAKE1_START) / (T_FAKE1_END - T_FAKE1_START), this.bossWork);
      } else if (t >= T_FAKE2_START && t < T_FAKE2_END) {
        clipId = 'cui_fake2';
        sampleCineTrack(ba, CUI_FAKE2_RAISE_TRACK, (t - T_FAKE2_START) / (T_FAKE2_END - T_FAKE2_START), this.bossWork);
      } else if (t >= T_FLASH_START && t < T_FLASH_END) {
        clipId = 'cui_flash';
        blendDur = 0.015;
        sampleCineTrack(ba, CUI_FLASH_LUNGE_TRACK, 0, this.bossWork);
      } else if (t >= T_FLASH_END) {
        if (this.flashHit) {
          clipId = 'cui_kneel';
          blendDur = 0.04;
          const u = clamp01((t - T_FLASH_END) / (T_FREEZE_START - T_FLASH_END));
          sampleCineTrack(ba, CUI_BROKEN_KNEEL_TRACK, u, this.bossWork);
        } else {
          // Missed/Late release: Cui Xuan stands imperiously upright (no poise break!)
          clipId = 'cui_stand_win';
          blendDur = 0.05;
          sampleCineTrack(ba, CUI_STAND_TRACK, 0, this.bossWork);
        }
      } else {
        sampleCineTrack(ba, CUI_STAND_TRACK, 0, this.bossWork);
      }
      this.bossWork.yaw = bYaw;
      if (t < T_FLASH_START || t >= T_FLASH_END) {
        applyBreathOverlay(this.bossWork, t + 1.1, { period: 4.0, amp: 0.35, sway: 0 });
      }
      this.bossCtrl.apply(ba, clipId, this.bossWork, t, {
        blendDur: instant ? 0 : blendDur,
        instant,
        clothEnv: { wind: bossWind, updraft: 0.04, gustAmp: 0.30 },
      });
      ba.yaw = bYaw;
      ba.root.rotation.y = bYaw;
      // Animate Cui Xuan's 3-tier silk robe & jade pendants: drape & fold cleanly behind his kneeling legs during one-knee poise break!
      const b = ba.bones;
      const kneelU = (t >= T_FLASH_END && this.flashHit) ? smooth((t - 14.16) / 0.34) : 0;
      const robeWave = (0.045 + (t >= T_BREACH_COLLAPSE ? 0.065 : 0.015)) * Math.sin(t * 2.9) * (1 - 0.65 * kneelU);
      if (b.robe1) {
        if (b.robe1.rest) b.robe1.position.set(b.robe1.rest.p.x, b.robe1.rest.p.y + 0.06 * kneelU, b.robe1.rest.p.z);
        b.robe1.rotation.set(0.20 * kneelU, 0, robeWave * 0.45);
      }
      if (b.robe2) {
        if (b.robe2.rest) b.robe2.position.set(b.robe2.rest.p.x, b.robe2.rest.p.y + 0.09 * kneelU, b.robe2.rest.p.z);
        b.robe2.rotation.set(-0.34 * kneelU, 0, robeWave * 0.75 + 0.03 * Math.sin(t * 4.2 + 0.8));
      }
      if (b.robe3) {
        if (b.robe3.rest) b.robe3.position.set(b.robe3.rest.p.x, b.robe3.rest.p.y + 0.09 * kneelU, b.robe3.rest.p.z);
        b.robe3.rotation.set(-0.26 * kneelU, 0, robeWave * 1.10 + 0.04 * Math.sin(t * 5.1 + 1.5));
      }
      if (b.pendL) b.pendL.rotation.z = robeWave * 1.35;
      if (b.pendR) b.pendR.rotation.z = robeWave * 1.25 + 0.03 * Math.cos(t * 4.7);
      this.resetArmBonePositions(ba);
    }

    // Track real torso speeds for gates telemetry
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
      ba.root.updateMatrixWorld(true);
      const hc = new THREE.Vector3(), bc = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hc);
      (ba.bones.chest ?? ba.body).getWorldPosition(bc);
      if (this.lastSampleT >= 0 && t > this.lastSampleT + 1e-4) {
        const dtS = t - this.lastSampleT;
        this.curHeroTorsoSpd = +(hc.distanceTo(this.lastHeroChest) / dtS).toFixed(4);
        this.curBossTorsoSpd = +(bc.distanceTo(this.lastBossChest) / dtS).toFixed(4);
      }
      this.lastHeroChest.copy(hc);
      this.lastBossChest.copy(bc);
      this.lastSampleT = t;
    }
  }

  private computeCamPose(t: number): CxHallCamPose {
    const L = this.L;

    // Shot 0 (0..6.00s) & Shot 2 (9.80..11.00s): Existing Low Telephoto Wide Standoff (起、波、假动作 — untouched!)
    if (t < T_BREACH_IN || (t >= T_BREACH_OUT && t < T_SILENCE_IN)) {
      const u = clamp01(t / T_SILENCE_IN);
      const base = V3(
        L.cx + lerp(-0.95, -0.82, u),
        lerp(1.50, 1.43, u),
        L.Z0 + lerp(18.0, 17.25, u) * MAP_CELL,
      );
      const look = this.standoffMid.clone();
      look.y = lerp(1.42, 1.36, u);
      const dist = base.distanceTo(look);
      this.minTeleDist = Math.min(this.minTeleDist, dist);
      this.maxTeleDist = Math.max(this.maxTeleDist, dist);
      return { base, look, fov: TELE_FOV };
    }

    // Shot 1 (6.00..9.80s) — CUT #1: Over-The-Shoulder behind Liu Bai framing the ENTIRE intact North Wall (with both 5-tier blade columns) as it cracks, topples over 1.5–2.0s, sweeps moonlight in, and pours snow!
    if (t >= T_BREACH_IN && t < T_BREACH_OUT) {
      const u = smooth((t - T_BREACH_IN) / (T_BREACH_OUT - T_BREACH_IN));
      const base = V3(
        L.cx + lerp(-2.15, -1.85, u),
        lerp(2.08, 2.34, u),
        L.Z0 + lerp(16.85, 16.45, u) * MAP_CELL,
      );
      const look = V3(L.cx + lerp(0.55, 0.85, u), lerp(2.55, 2.10, u), L.northWallZ + 1.0);
      return { base, look, fov: 48 };
    }

    // Shot 3 (11.00..13.50s) — CUT #2: Tight Low Oblique Telephoto Two-Shot ("静" + 时机):
    //   Derived strictly from standoffHero & standoffBoss angular bisector so BOTH fighters sit symmetrically inside [-0.79, +0.79] NDC
    //   with height >= 38% (Liu Bai ~51%, Cui Xuan ~40%), clearly showing Liu Bai's crimson blindfold under her hat & Cui Xuan's face!
    if (t >= T_SILENCE_IN && t < T_FLASH_START) {
      const u = smooth((t - T_SILENCE_IN) / (T_FLASH_START - T_SILENCE_IN));
      const sOff = lerp(-9.8, -9.5, u);
      const dOff = lerp(9.5, 9.2, u);
      const base = this.standoffMid
        .clone()
        .addScaledVector(this.axisDir, sOff)
        .addScaledVector(this.camSouthDir, dOff);
      base.y = lerp(1.14, 1.12, u);
      const uH = this.standoffHero.clone().sub(base).setY(0);
      const dH = uH.length();
      uH.normalize();
      const uB = this.standoffBoss.clone().sub(base).setY(0);
      const dB = uB.length();
      uB.normalize();
      const bi = uH.add(uB).normalize();
      const look = base.clone().addScaledVector(bi, (dH + dB) * 0.5);
      look.y = lerp(1.12, 1.10, u);
      return { base, look, fov: lerp(21.0, 20.4, u) };
    }

    // Shot 4 (13.50..13.633s): Pitch-Black Snow Night White-Silhouette Flash Cross-Over (single thin white slash + halved snowflakes!)
    if (t >= T_FLASH_START && t < T_FLASH_END) {
      const base = V3(L.cx - 0.65, 1.32, L.Z0 + 16.2 * MAP_CELL);
      const look = this.standoffMid.clone();
      look.y = 1.30;
      return { base, look, fov: 31 };
    }

    // Shot 5 (13.633..15.50s) — Post-Cross Back-to-Back Silhouette & Cui Xuan One-Knee Kneel Freeze Frame!
    const postBase = V3(L.cx - 0.85, 1.38, L.Z0 + 17.55 * MAP_CELL);
    const postLook = V3(L.cx + 0.15, 1.24, L.Z0 + 10.85 * MAP_CELL);
    return { base: postBase, look: postLook, fov: 33.0 };
  }

  camPose(normal: CxHallCamPose): CxHallCamPose | null {
    if (!this.active) return null;
    const t = this.freezeT ?? this.shiftT;
    const p = this.computeCamPose(t);
    if (t >= T_FREEZE_END) {
      const u = smooth((t - T_FREEZE_END) / (CX_SHIFT_DUR - T_FREEZE_END));
      return {
        base: p.base.clone().lerp(normal.base, u),
        look: p.look.clone().lerp(normal.look, u),
        fov: lerp(p.fov, normal.fov, u),
      };
    }
    return p;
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
    return {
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
          id: 'cxhall_v3_standoff_hold',
          prepAt: T_QTE_PREP,
          at: T_QTE_RELEASE,
          btn: 'attack',
          kind: 'hold_release',
          window: 0.85,
          fakeouts: [
            { id: 'fakeout_1', start: T_FAKE1_START, end: T_FAKE1_END },
            { id: 'fakeout_2', start: T_FAKE2_START, end: T_FAKE2_END },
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
