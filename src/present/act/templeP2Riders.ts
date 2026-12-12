// 28o · 破庙二阶段小怪跟着院子一起升上来（藏身倒梁/碎块/石灯后 → 随院子同升 → 逐波撑地起身看石雷冲出 → 石雷死后跪地投降）
// 独立模块，供 templeSetpiece.ts 与 show.ts 清晰协作，不改动一阶段玩法与转阶段主流程物理。
import * as THREE from 'three';
import { plantStance, articulateArms, StageContinuity } from './foes/stageRig';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { BattleActor } from '../bestiary/battle';
import { resetPose, rot, mov } from '../actors/rig';
import { EDEFS, type EKind } from './enemy';
import { TEMPLE_LANTERN_POS } from './templePlay';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type RiderRisePhase = 'push_up' | 'look_boss' | 'charge_out';

export interface TempleP2CoverSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
  kind: 'beam_rubble' | 'lantern_rubble';
}

export interface TempleP2RiderSlotSpec {
  slotId: number;
  kind: EKind;
  elite: boolean;
  waveHint: number; // 1..3 = periodic hj_mob waves, 4 = 33% Gate 2 elite escort
  coverId: string;
  coverPos: readonly [number, number];
  hidePos: readonly [number, number];
  runOutPos: readonly [number, number];
  crouchStyle: 'head_cover' | 'brace_cover';
}

export interface TempleP2RiderClaim {
  slotId: number;
  kind: EKind;
  elite: boolean;
  waveIdx: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  coverId: string;
  coverPos: [number, number];
  distToCover: number;
  runOutPos: [number, number];
}

export interface TempleP2RiderTrackRecord {
  slotId: number;
  uid: number;
  kind: EKind;
  elite: boolean;
  waveIdx: number;
  coverId: string;
  coverPos: [number, number];
  distToCover: number;
  startPos: [number, number, number];
  startGroundY: number;
  startGroundErr: number;
  maxGroundErr: number;
  done: boolean;
  samples: Array<{ t: number; x: number; y: number; z: number; phase: RiderRisePhase }>;
}

/**
 * 28o: 二阶段院子上的 6 处藏身掩体（4 处倒塌断梁碎块 + 南侧两座原有石灯旁的低碎砖堆），
 * 全部严格落在 P2_TEMPLE_CLIFF_LAYOUT 永久院面内，高度 <= 0.92m 绝不遮挡第③/④段刘白与石雷视线。
 */
export const TEMPLE_P2_COVERS: ReadonlyArray<TempleP2CoverSpec> = [
  { id: 'lantern_sw', label: '西南石灯碎砖', x: TEMPLE_LANTERN_POS[2][0], z: TEMPLE_LANTERN_POS[2][1], yaw: 0.2, kind: 'lantern_rubble' },
  { id: 'lantern_se', label: '东南石灯碎砖', x: TEMPLE_LANTERN_POS[3][0], z: TEMPLE_LANTERN_POS[3][1], yaw: -0.2, kind: 'lantern_rubble' },
  { id: 'beam_w',     label: '西沿倒梁碎块', x: -11.35, z: -4.40, yaw:  1.42, kind: 'beam_rubble' },
  { id: 'beam_e',     label: '东沿倒梁碎块', x:  11.35, z: -4.40, yaw: -1.42, kind: 'beam_rubble' },
  { id: 'beam_nw',    label: '西北倒梁碎块', x:  -7.55, z: -9.35, yaw:  0.24, kind: 'beam_rubble' },
  { id: 'beam_ne',    label: '东北倒梁碎块', x:   7.55, z: -9.35, yaw: -0.24, kind: 'beam_rubble' },
];

/**
 * 28o: 随破庙院子一起升上云端的 8 名黄巾伏兵（严格对齐石雷二阶段全部波次：
 *   - 第 1–3 波定时召唤：各 2 名流民 hj_mob（共 6 名），优先从南石灯 → 东西侧倒梁 → 北侧倒梁依次起身；
 *   - 33% 血二阶段锁血护法波：1 名精英黄巾刀兵 hj_blade* + 1 名黄巾道士 hj_taoist，从西北/东北倒梁后起身）。
 * 每名伏兵藏身点均严格落在永久台面内（y=0），且距对应掩体中心 0.80–1.12m（严格 < 1.5m）。
 */
export const TEMPLE_P2_RIDER_SLOTS: ReadonlyArray<TempleP2RiderSlotSpec> = [
  {
    slotId: 0, kind: 'hj_mob', elite: false, waveHint: 1,
    coverId: 'lantern_sw', coverPos: [TEMPLE_LANTERN_POS[2][0], TEMPLE_LANTERN_POS[2][1]],
    hidePos: [-3.15, 5.15], runOutPos: [-2.45, 3.25], crouchStyle: 'brace_cover',
  },
  {
    slotId: 1, kind: 'hj_mob', elite: false, waveHint: 1,
    coverId: 'lantern_se', coverPos: [TEMPLE_LANTERN_POS[3][0], TEMPLE_LANTERN_POS[3][1]],
    hidePos: [3.15, 5.15], runOutPos: [2.45, 3.25], crouchStyle: 'head_cover',
  },
  {
    slotId: 2, kind: 'hj_mob', elite: false, waveHint: 2,
    coverId: 'beam_w', coverPos: [-11.35, -4.40],
    hidePos: [-10.45, -4.15], runOutPos: [-8.45, -3.70], crouchStyle: 'head_cover',
  },
  {
    slotId: 3, kind: 'hj_mob', elite: false, waveHint: 2,
    coverId: 'beam_e', coverPos: [11.35, -4.40],
    hidePos: [10.45, -4.15], runOutPos: [8.45, -3.70], crouchStyle: 'brace_cover',
  },
  {
    slotId: 4, kind: 'hj_mob', elite: false, waveHint: 3,
    coverId: 'beam_nw', coverPos: [-7.55, -9.35],
    hidePos: [-6.75, -8.55], runOutPos: [-5.55, -6.95], crouchStyle: 'brace_cover',
  },
  {
    slotId: 5, kind: 'hj_mob', elite: false, waveHint: 3,
    coverId: 'beam_ne', coverPos: [7.55, -9.35],
    hidePos: [6.75, -8.55], runOutPos: [5.55, -6.95], crouchStyle: 'head_cover',
  },
  {
    slotId: 6, kind: 'hj_blade', elite: true, waveHint: 4,
    coverId: 'beam_nw', coverPos: [-7.55, -9.35],
    hidePos: [-8.25, -8.40], runOutPos: [-7.10, -6.60], crouchStyle: 'brace_cover',
  },
  {
    slotId: 7, kind: 'hj_taoist', elite: false, waveHint: 4,
    coverId: 'beam_ne', coverPos: [7.55, -9.35],
    hidePos: [8.25, -8.40], runOutPos: [7.10, -6.60], crouchStyle: 'head_cover',
  },
];

/** 构造横平竖直的体素倒梁/碎砖掩体（严格复用 HC 汉末破庙色板，高 <= 0.90m，无斜线阶梯、无碎点）。 */
function buildCoverDebrisMesh(spec: TempleP2CoverSpec): THREE.Group {
  const w = new VoxWorld(0.14, true);
  if (spec.kind === 'beam_rubble') {
    // 1) 粗壮汉代朱漆断梁（横卧于雨湿石板上，朱漆面 0x7c2e24 + 劈裂木芯 0x946b47 + 焦黑断口 HC.char，一眼辨识为倒塌大殿/回廊房梁）
    w.box(-9, 0, -2, 9, 3, 2, 0x5c3e2a);
    w.box(-8, 1, -2, 8, 4, 1, 0x7c2e24);
    w.box(-7, 4, -1, 7, 4, 1, 0x946b47);
    w.box(-9, 0, -2, -7, 4, 2, HC.char);
    w.box( 7, 0, -2,  9, 4, 2, HC.char);
    // 2) 叠在断梁旁的浅灰青断砖条石与碎瓦垛（高 <= 0.84m，与暗石板拉开明度对比、给伏兵提供真实遮蔽体量）
    w.box(-5, 0, -5,  1, 5, -2, HC.stone);
    w.box(-4, 5, -4,  0, 5, -2, 0x928978);
    w.box( 2, 0, -4,  7, 4, -1, HC.slab);
    w.box(-8, 0,  2, -3, 2,  4, HC.tileL);
    w.box( 1, 0,  2,  6, 2,  4, HC.tile);
  } else {
    // 石灯旁散落的断石块与残瓦（浅灰青石顶面清晰可辨，紧贴已有石灯基座）
    w.box(-4, 0,  3,  2, 3,  6, HC.stone);
    w.box(-3, 3,  4,  1, 4,  5, 0x928978);
    w.box( 3, 0,  2,  6, 2,  5, HC.tileL);
  }
  const g = new THREE.Group();
  g.name = `templeP2Cover_${spec.id}`;
  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  g.position.set(spec.x, 0, spec.z);
  g.rotation.y = spec.yaw;
  return g;
}

/** 28o: 转阶段升起与待命期间的蹲伏稳身姿态（纯前向 FK，脚底贴 y=0 不浮空）。 */
export function poseTempleRiderCrouch(
  a: BattleActor,
  t: number,
  style: 'head_cover' | 'brace_cover',
  tremor: number,
  seed: number,
) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const tr = tremor * Math.sin(t * 22 + seed * 1.9);
  const breath = Math.sin(t * 3.1 + seed * 1.3) * 0.025;
  if (style === 'head_cover') {
    // 抱头深蹲：重心压低、双腿折屈贴地、双臂护在头顶，随震动发抖
    mov(b.hips, 0, -0.34 + breath * 0.4, 0.02);
    rot(b.hips, 0.14, 0, tr * 0.05);
    rot(b.spine, 0.36, 0, tr * 0.04);
    rot(b.chest, 0.24, 0, 0);
    rot(b.neck, 0.14);
    rot(b.head, 0.22 + breath, tr * 0.08, 0);
    rot(b.armL, -2.18, 0.48, 0.32);
    rot(b.foreL, -1.35, 0, 0);
    rot(b.armR, -2.12, -0.45, -0.32);
    rot(b.foreR, -1.32, 0, 0);
    rot(b.legL, -1.24, 0, 0.16);
    rot(b.shinL, 2.02, 0, 0);
    rot(b.footL, -0.68);
    rot(b.legR, -1.16, 0, -0.16);
    rot(b.shinR, 1.94, 0, 0);
    rot(b.footR, -0.68);
  } else {
    // 扶梁/扶石半跪稳身：左臂前伸抵住碎块、右手按兵低伏、偶尔抬头张望
    const peek = Math.max(0, Math.sin(t * 1.35 + seed * 2.1)) * 0.16;
    mov(b.hips, 0, -0.31 + breath * 0.3, 0.03);
    rot(b.hips, 0.12, -0.12, tr * 0.04);
    rot(b.spine, 0.30, 0.12, tr * 0.03);
    rot(b.chest, 0.18, 0.08, 0);
    rot(b.neck, -0.06 - peek * 0.4);
    rot(b.head, -0.12 - peek, 0.18 * Math.sin(t * 1.1 + seed), 0);
    rot(b.armL, -1.12, 0.20, 0.18);
    rot(b.foreL, -0.42, 0, 0);
    rot(b.armR, -0.42, -0.16, -0.18);
    rot(b.foreR, -0.82, 0, 0);
    rot(b.legL, -1.18, 0, 0.14);
    rot(b.shinL, 1.88, 0, 0);
    rot(b.footL, -0.62);
    rot(b.legR, -0.42, 0, -0.14);
    rot(b.shinR, 1.56, 0, 0);
    rot(b.footR, -0.42);
  }
  plantStance(a, 0.06, 0.08);
  articulateArms(a);
  if (b.robe1) {
    mov(b.robe1, 0, 0.08, 0);
    rot(b.robe1, 0.24);
    rot(b.robe2, -0.32);
    rot(b.robe3, -0.26);
  }
}

/** 28o: 二阶段小怪从碎块后起身动画——(1) 手撑地起身 → (2) 抬头看一眼石雷领命 → (3) 冲出掩体。 */
export function poseTempleRiderRise(
  a: BattleActor,
  phase: RiderRisePhase,
  u: number,
  headLookBossYaw: number,
) {
  if (phase === 'charge_out') return; // 冲出阶段交由正常跑步步态驱动，绝不滑步！
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(u);
  if (phase === 'push_up') {
    // 0.00..0.44s: 左手撑石板蹬腿站起，重心 -0.34m -> -0.05m，兵刃随右臂提至胸侧
    const pushArc = Math.sin(clamp01(u) * Math.PI);
    mov(b.hips, 0, lerp(-0.34, -0.05, k), lerp(0.04, 0.0, k));
    rot(b.hips, lerp(0.16, 0.04, k), lerp(-0.14, 0, k), 0);
    rot(b.spine, lerp(0.42, 0.08, k), lerp(0.12, 0, k), 0);
    rot(b.chest, lerp(0.24, 0.04, k), 0, 0);
    rot(b.head, lerp(0.18, -0.08, k), 0, 0);
    // 左手向下按地撑起后回收到胸前
    rot(b.armL, lerp(-0.88, -0.32, k) - 0.30 * pushArc, 0.16, 0.22);
    rot(b.foreL, lerp(-0.22, -0.58, k), 0, 0);
    // 右手握兵顺势提起
    rot(b.armR, lerp(-0.36, -0.68, k), -0.12, -0.16);
    rot(b.foreR, lerp(-0.86, -0.62, k), 0, 0);
    rot(b.legL, lerp(-1.18, -0.22, k), 0, 0.12);
    rot(b.shinL, lerp(1.92, 0.34, k), 0, 0);
    rot(b.footL, lerp(-0.62, -0.10, k));
    rot(b.legR, lerp(-0.62, 0.14, k), 0, -0.12);
    rot(b.shinR, lerp(1.52, 0.26, k), 0, 0);
    rot(b.footR, lerp(-0.46, -0.08, k));
  } else {
    // 0.44..0.76s: 站定先转头看一眼石雷（headLookBossYaw）并举兵应诺，随即蓄势前冲
    const glance = Math.sin(clamp01(u) * Math.PI);
    const clampYaw = Math.max(-0.85, Math.min(0.85, headLookBossYaw));
    mov(b.hips, 0, -0.05 - 0.03 * glance, 0);
    rot(b.hips, 0.04, clampYaw * 0.22 * glance, 0);
    rot(b.spine, 0.06, clampYaw * 0.28 * glance, 0);
    rot(b.chest, 0.04, clampYaw * 0.22 * glance, 0);
    rot(b.neck, -0.06, clampYaw * 0.24 * glance, 0);
    rot(b.head, -0.12 * glance, clampYaw * 0.45 * glance, 0);
    // 举起兵刃呼应石雷号令
    rot(b.armR, -0.68 - 0.92 * glance, -0.12, -0.18);
    rot(b.foreR, -0.58 + 0.20 * glance, 0, 0);
    rot(b.armL, -0.34 - 0.22 * glance, 0.14, 0.26);
    rot(b.foreL, -0.62, 0, 0);
    rot(b.legL, -0.22, 0, 0.12);
    rot(b.shinL, 0.34, 0, 0);
    rot(b.footL, -0.10);
    rot(b.legR, 0.14, 0, -0.12);
    rot(b.shinR, 0.26, 0, 0);
    rot(b.footR, -0.08);
  }
  plantStance(a, 0.06, 0.08);
  articulateArms(a);
  if (b.robe1) {
    const rk = phase === 'push_up' ? (1 - k) : 0.12;
    mov(b.robe1, 0, 0.08 * rk, 0);
    rot(b.robe1, 0.22 * rk);
    rot(b.robe2, -0.28 * rk);
    rot(b.robe3, -0.22 * rk);
  }
}

/** 28o: 石雷败亡后，院中尚未起身的黄巾伏兵选择「抱头双膝跪地投降」（立于百米绝崖之上，跪降合情合理且不跳崖穿帮）。 */
export function poseTempleRiderSurrender(a: BattleActor, t: number, seed: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const shiver = Math.sin(t * 14 + seed * 2.3) * 0.025;
  mov(b.hips, 0, -0.38, 0.04);
  rot(b.hips, 0.18, 0, shiver);
  rot(b.spine, 0.42, 0, shiver);
  rot(b.chest, 0.32, 0, 0);
  rot(b.neck, 0.22);
  rot(b.head, 0.34, shiver * 2.0, 0);
  rot(b.armL, -2.05, 0.44, 0.28);
  rot(b.foreL, -1.28, 0, 0);
  rot(b.armR, -2.02, -0.44, -0.28);
  rot(b.foreR, -1.28, 0, 0);
  rot(b.legL, -0.14, 0, 0.14);
  rot(b.shinL, 1.82, 0, 0);
  rot(b.footL, 0.42);
  rot(b.legR, -0.14, 0, -0.14);
  rot(b.shinR, 1.82, 0, 0);
  rot(b.footR, 0.42);
  if (b.robe1) {
    mov(b.robe1, 0, 0.10, 0);
    rot(b.robe1, 0.28);
    rot(b.robe2, -0.36);
    rot(b.robe3, -0.30);
  }
}

interface RiderRuntime {
  spec: TempleP2RiderSlotSpec;
  actor: BattleActor;
  pos: THREE.Vector3;
  yaw: number;
  kneel?: { target: number; motion: StageContinuity; time: number };
  state: 'hiding' | 'emerged' | 'surrendered';
}

export class TempleP2RiderSystem {
  readonly group = new THREE.Group();
  private coversGroup = new THREE.Group();
  private ridersGroup = new THREE.Group();
  private riders: RiderRuntime[] = [];
  private built = false;
  private active = false;
  private bossDefeated = false;
  private waveCounter = 0;
  private lastClaimTime = -99;
  private elapsedT = 0;
  private trackRecords: TempleP2RiderTrackRecord[] = [];
  private trackByUid = new Map<number, TempleP2RiderTrackRecord>();

  constructor() {
    this.group.name = 'templeP2RidersRoot';
    this.coversGroup.name = 'templeP2Covers';
    this.ridersGroup.name = 'templeP2HidingRiders';
    this.group.add(this.coversGroup, this.ridersGroup);
    this.group.visible = false;
  }

  private ensureBuilt() {
    if (this.built) return;
    this.built = true;
    for (const c of TEMPLE_P2_COVERS) {
      this.coversGroup.add(buildCoverDebrisMesh(c));
    }
    for (const sp of TEMPLE_P2_RIDER_SLOTS) {
      const def = EDEFS[sp.kind];
      const model = sp.elite && def.elite ? def.elite : def.model;
      const actor = new BattleActor(model);
      if (sp.elite) actor.root.scale.setScalar(1.18);
      // Keep BattleActor's rigid body batch. Its skeleton follows the FK poses;
      // the separately animated face and non-batchable parts retain their own flags.
      actor.root.traverse(o => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      // 面朝掩体或院心石雷，藏身更有真实感
      const yaw = Math.atan2(sp.coverPos[0] - sp.hidePos[0], sp.coverPos[1] - sp.hidePos[1]);
      const pos = V3(sp.hidePos[0], 0, sp.hidePos[1]);
      actor.place(pos, yaw);
      actor.yaw = yaw;
      actor.root.visible = true;
      // BattleActor.constructor 默认挂入 worldScene，重挂到 ridersGroup 下由系统统一管理显隐
      this.ridersGroup.add(actor.root);
      this.riders.push({ spec: sp, actor, pos, yaw, state: 'hiding' });
    }
  }

  /** 转阶段开始时激活：8 名伏兵与 4 处倒梁掩体同步落位（若开场恰好与主角/石雷重合 <1.4m，自动沿掩体另一侧微让，零穿模）。 */
  activateForShift(heroPos?: THREE.Vector3 | null, bossPos?: THREE.Vector3 | null) {
    this.ensureBuilt();
    this.active = true;
    this.bossDefeated = false;
    this.waveCounter = 0;
    this.lastClaimTime = -99;
    this.elapsedT = 0;
    this.trackRecords = [];
    this.trackByUid.clear();
    this.group.visible = true;

    for (const r of this.riders) {
      r.state = 'hiding';
      let hx = r.spec.hidePos[0];
      let hz = r.spec.hidePos[1];
      const tooClose = (p?: THREE.Vector3 | null) => p ? Math.hypot(hx - p.x, hz - p.z) < 1.35 : false;
      if (tooClose(heroPos) || tooClose(bossPos)) {
        // 沿掩体对称微让 0.75m，同时严格守住距掩体 <= 1.35m 且留在安全台面
        const dx = hx - r.spec.coverPos[0];
        const dz = hz - r.spec.coverPos[1];
        hx = r.spec.coverPos[0] - dx * 0.65;
        hz = r.spec.coverPos[1] + dz * 0.85;
      }
      r.pos.set(hx, 0, hz);
      r.yaw = Math.atan2(r.spec.coverPos[0] - hx, r.spec.coverPos[1] - hz);
      r.actor.place(r.pos, r.yaw);
      r.actor.yaw = r.yaw;
      r.actor.setRunning(false);
      r.actor.root.visible = true;
      poseTempleRiderCrouch(r.actor, 0, r.spec.crouchStyle, 0.35, r.spec.slotId);
    }
  }

  /** 每帧更新藏身伏兵蹲伏/发抖/跪降姿态（由 TempleSetpiece.step 驱动）。 */
  step(dt: number, opts: { shiftActive: boolean; shiftT: number; elevated: boolean; descended: boolean }) {
    if (!this.active) return;
    this.elapsedT += Math.max(0, dt);
    const show = opts.shiftActive || opts.elevated || opts.descended;
    this.group.visible = show;
    if (!show) return;

    const tremor = opts.shiftActive
      ? (opts.shiftT >= 2.2 && opts.shiftT < 5.3 ? 1.0 : 0.55)
      : 0.22;
    const tPose = opts.shiftActive ? opts.shiftT : this.elapsedT;

    for (const r of this.riders) {
      if (r.state === 'emerged') {
        r.actor.root.visible = false;
        continue;
      }
      r.actor.root.visible = true;
      r.actor.home.copy(r.pos);
      r.actor.root.position.copy(r.pos);
      r.actor.yaw = r.yaw;
      r.actor.root.rotation.y = r.yaw;
      if (r.state === 'surrendered') {
        const kneel = r.kneel;
        if (kneel) {
          const delta = kneel.target - r.yaw;
          r.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 5.2));
          r.actor.yaw = r.actor.root.rotation.y = r.yaw;
          kneel.time += dt;
        }
        poseTempleRiderSurrender(r.actor, tPose, r.spec.slotId);
        if (kneel && kneel.time < 0.45) kneel.motion.apply(r.actor, dt);
      } else {
        poseTempleRiderCrouch(r.actor, tPose, r.spec.crouchStyle, tremor, r.spec.slotId);
      }
    }
  }

  /**
   * 28o: 二阶段刷出增援/护法小怪时，认领一名同种藏身伏兵并无缝交接给战斗 AI。
   * 优先匹配完全一致的 (kind, elite)；若同种伏兵已全部出战，返回 null（绝不凭空从空中/场外刷怪！）。
   */
  claimRider(kind: EKind, elite = false): TempleP2RiderClaim | null {
    if (!this.active || this.bossDefeated) return null;
    // 严格区分精英护法位（hj_blade* / hj_taoist）与普通流民位（hj_mob）
    let picked = this.riders.find(r => r.state === 'hiding' && r.spec.kind === kind && r.spec.elite === elite);
    if (!picked) {
      picked = this.riders.find(r => r.state === 'hiding' && r.spec.kind === kind);
    }
    if (!picked && kind === 'hj_mob') {
      return null;
    }
    if (!picked) return null;

    if (this.elapsedT - this.lastClaimTime > 1.2) {
      this.waveCounter++;
    }
    this.lastClaimTime = this.elapsedT;
    picked.state = 'emerged';
    picked.actor.root.visible = false;

    const distToCover = Math.hypot(
      picked.pos.x - picked.spec.coverPos[0],
      picked.pos.z - picked.spec.coverPos[1],
    );
    return {
      slotId: picked.spec.slotId,
      kind: picked.spec.kind,
      elite: picked.spec.elite,
      waveIdx: this.waveCounter,
      x: picked.pos.x,
      y: 0,
      z: picked.pos.z,
      yaw: picked.yaw,
      coverId: picked.spec.coverId,
      coverPos: [picked.spec.coverPos[0], picked.spec.coverPos[1]],
      distToCover: +distToCover.toFixed(3),
      runOutPos: [picked.spec.runOutPos[0], picked.spec.runOutPos[1]],
    };
  }

  registerClaimTrack(claim: TempleP2RiderClaim, uid: number) {
    const rec: TempleP2RiderTrackRecord = {
      slotId: claim.slotId,
      uid,
      kind: claim.kind,
      elite: claim.elite,
      waveIdx: claim.waveIdx,
      coverId: claim.coverId,
      coverPos: [...claim.coverPos],
      distToCover: claim.distToCover,
      startPos: [+claim.x.toFixed(3), +claim.y.toFixed(3), +claim.z.toFixed(3)],
      startGroundY: 0,
      startGroundErr: +Math.abs(claim.y).toFixed(3),
      maxGroundErr: +Math.abs(claim.y).toFixed(3),
      done: false,
      samples: [],
    };
    this.trackRecords.push(rec);
    this.trackByUid.set(uid, rec);
  }

  recordRiderFrame(uid: number, t: number, x: number, y: number, z: number, phase: RiderRisePhase, done = false) {
    const rec = this.trackByUid.get(uid);
    if (!rec) return;
    const err = Math.abs(y);
    if (err > rec.maxGroundErr) rec.maxGroundErr = +err.toFixed(3);
    rec.samples.push({ t: +t.toFixed(3), x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), phase });
    if (done) rec.done = true;
  }

  /** 石雷战死时，所有仍藏在掩体后的黄巾兵立刻跪地抱头投降（返回前两名的头部世界坐标供台词气泡使用）。 */
  onBossDefeated(heroPos?: THREE.Vector3 | null): Array<() => THREE.Vector3> {
    this.bossDefeated = true;
    const heads: Array<() => THREE.Vector3> = [];
    for (const r of this.riders) {
      if (r.state !== 'hiding') continue;
      r.state = 'surrendered';
      const motion = new StageContinuity();
      motion.apply(r.actor, 0);
      r.kneel = { target: heroPos ? Math.atan2(heroPos.x - r.pos.x, heroPos.z - r.pos.z) : r.yaw, motion, time: 0 };
      if (heads.length < 2) {
        const a = r.actor;
        heads.push(() => a.head());
      }
    }
    return heads;
  }

  /** 审计与调试快照（供 __dh.templeRiders() 读取，逐帧核验 28o 全部指标）。 */
  auditSnapshot() {
    const hiding = this.riders.filter(r => r.state === 'hiding').length;
    const emerged = this.riders.filter(r => r.state === 'emerged').length;
    const surrendered = this.riders.filter(r => r.state === 'surrendered').length;
    return {
      active: this.active,
      totalSlots: this.riders.length,
      hiding,
      emerged,
      surrendered,
      bossDefeated: this.bossDefeated,
      riders: this.riders.map(r => ({
        slotId: r.spec.slotId,
        kind: r.spec.kind,
        elite: r.spec.elite,
        coverId: r.spec.coverId,
        state: r.state,
        pos: [+r.pos.x.toFixed(2), +r.pos.y.toFixed(2), +r.pos.z.toFixed(2)],
        distToCover: +Math.hypot(r.pos.x - r.spec.coverPos[0], r.pos.z - r.spec.coverPos[1]).toFixed(3),
      })),
      tracks: this.trackRecords.map(tr => ({
        ...tr,
        samplesCount: tr.samples.length,
      })),
    };
  }

  dispose() {
    for (const r of this.riders) {
      r.actor.dispose();
    }
    this.riders = [];
    this.coversGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
    this.built = false;
    this.active = false;
  }
}
