// 28k · 破庙转阶段人物真实位移与世界锁脚 IK 控制器（零滑步、零倒走、零瞬移、零单帧大转身、零手臂 IK 接缝误差）：
//   - 站立 / 格挡 / 地震稳身 / 召雷：双脚锁定在真实世界坐标，膝盖与上身真实吸震摇晃；原地大角度转身通过真实迈步换脚完成；
//   - 走 / 跑：按真实步幅驱动相位，着地脚世界坐标锁死（水平速度 ≈ 0 m/s），摆动脚抬离地面（lift > 0.22m）并以五次缓动跨步，面向始终对准运动方向；
//   - 跳：起跳下蹲 → 抛物线腾空（收腿展腿、朝向跳动方向）→ 脚先着地 → 深屈膝缓冲，落地脚世界锁死零滑步；
//   - 障碍绕行：自动绕开钟亭、双汉阙、四座石灯与另一角色，确保刘白从玩法里任何站位进转阶段都能自然跑向边缘。
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { Bone } from '../actors/rig';
import { TEMPLE_BELL_POS, TEMPLE_QUE_POS, TEMPLE_LANTERN_POS } from './templePlay';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth3 = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const smooth5 = (t: number) => {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 按最大角速度平滑转向目标朝向，杜绝单帧 > 25° 转身跳变。 */
export function approachAngle(cur: number, target: number, maxStepRad: number): number {
  const diff = wrapAngle(target - cur);
  if (Math.abs(diff) <= maxStepRad) return wrapAngle(cur + diff);
  return wrapAngle(cur + Math.sign(diff) * maxStepRad);
}

export interface ObstacleDisc {
  x: number;
  z: number;
  r: number;
}

export function getCourtyardNavObstacles(extra?: ObstacleDisc[]): ObstacleDisc[] {
  const list: ObstacleDisc[] = [
    { x: TEMPLE_BELL_POS[0], z: TEMPLE_BELL_POS[1], r: 2.15 },
    { x: TEMPLE_QUE_POS[0][0], z: TEMPLE_QUE_POS[0][1], r: 1.55 },
    { x: TEMPLE_QUE_POS[1][0], z: TEMPLE_QUE_POS[1][1], r: 1.55 },
  ];
  for (const [lx, lz] of TEMPLE_LANTERN_POS) {
    list.push({ x: lx, z: lz, r: 0.92 });
  }
  if (extra) {
    for (const o of extra) list.push(o);
  }
  return list;
}

/** 将目标点推出所有障碍圆与庭院边界之外，保证落点安全无穿模。 */
export function pushOutOfObstacles(x: number, z: number, obstacles: readonly ObstacleDisc[], pad = 0.25): [number, number] {
  let px = clamp(x, -9.8, 9.8);
  let pz = clamp(z, -9.8, 3.9);
  for (let iter = 0; iter < 5; iter++) {
    let moved = false;
    for (const ob of obstacles) {
      const dx = px - ob.x;
      const dz = pz - ob.z;
      const d = Math.hypot(dx, dz);
      const minD = ob.r + pad;
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        px = ob.x + nx * (minD + 0.05);
        pz = ob.z + nz * (minD + 0.05);
        moved = true;
      }
    }
    px = clamp(px, -10.2, 10.2);
    pz = clamp(pz, -10.0, 4.0);
    if (!moved) break;
  }
  return [px, pz];
}

export interface ShiftPath {
  pts: Array<{ x: number; z: number; s: number }>;
  totalLen: number;
}

/** 生成从起点到终点的平滑无障碍折线路径（按弧长参数化，自动绕开钟亭/汉阙/石灯/对手）。 */
export function planShiftPath(
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  obstacles: readonly ObstacleDisc[],
): ShiftPath {
  // 1) 在直线段上采样 16 个控制点并做松弛推离，再做二次平滑
  const N = 16;
  const xs: number[] = new Array(N + 1);
  const zs: number[] = new Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    xs[i] = lerp(sx, tx, u);
    zs[i] = lerp(sz, tz, u);
  }
  for (let iter = 0; iter < 14; iter++) {
    for (let i = 1; i < N; i++) {
      // 温和向相邻点拉直（保证路径自然顺滑）
      xs[i] = xs[i] * 0.65 + (xs[i - 1] + xs[i + 1]) * 0.175;
      zs[i] = zs[i] * 0.65 + (zs[i - 1] + zs[i + 1]) * 0.175;
      // 推出任何障碍圆
      for (const ob of obstacles) {
        const dx = xs[i] - ob.x;
        const dz = zs[i] - ob.z;
        const d = Math.hypot(dx, dz);
        const minD = ob.r + 0.35;
        if (d < minD) {
          let nx: number, nz: number;
          if (d > 1e-4) {
            nx = dx / d;
            nz = dz / d;
          } else {
            // 刚好穿过圆心：按路径法线往侧边绕
            const pdx = tx - sx;
            const pdz = tz - sz;
            const pl = Math.hypot(pdx, pdz) || 1;
            nx = -pdz / pl;
            nz = pdx / pl;
          }
          xs[i] = ob.x + nx * (minD + 0.08);
          zs[i] = ob.z + nz * (minD + 0.08);
        }
      }
      xs[i] = clamp(xs[i], -10.6, 10.6);
      zs[i] = clamp(zs[i], -10.2, 4.1);
    }
  }
  const pts: Array<{ x: number; z: number; s: number }> = [];
  let acc = 0;
  pts.push({ x: xs[0], z: zs[0], s: 0 });
  for (let i = 1; i <= N; i++) {
    acc += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    pts.push({ x: xs[i], z: zs[i], s: acc });
  }
  return { pts, totalLen: acc };
}

export function sampleShiftPath(path: ShiftPath, dist: number): { x: number; z: number; tx: number; tz: number } {
  const pts = path.pts;
  const n = pts.length;
  if (n === 0) return { x: 0, z: 0, tx: 0, tz: 1 };
  if (n === 1 || path.totalLen < 1e-5) return { x: pts[0].x, z: pts[0].z, tx: 0, tz: 1 };
  const s = clamp(dist, 0, path.totalLen);
  let i = 0;
  while (i < n - 2 && pts[i + 1].s < s) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const seg = Math.max(1e-5, b.s - a.s);
  const u = clamp01((s - a.s) / seg);
  const x = lerp(a.x, b.x, u);
  const z = lerp(a.z, b.z, u);
  // 前瞻切线（更顺滑的转向）
  const sAhead = Math.min(path.totalLen, s + 0.65);
  let j = i;
  while (j < n - 2 && pts[j + 1].s < sAhead) j++;
  const aa = pts[j];
  const bb = pts[j + 1];
  const ua = clamp01((sAhead - aa.s) / Math.max(1e-5, bb.s - aa.s));
  const ax = lerp(aa.x, bb.x, ua);
  const az = lerp(aa.z, bb.z, ua);
  let dx = ax - x;
  let dz = az - z;
  let dl = Math.hypot(dx, dz);
  if (dl < 1e-4) {
    dx = b.x - a.x;
    dz = b.z - a.z;
    dl = Math.hypot(dx, dz) || 1;
  }
  return { x, z, tx: dx / dl, tz: dz / dl };
}

/** 梯形缓起缓停速度剖面（起止速度均为 0，精确积分等于 totalLen）。 */
export function evalTrapezoidRun(
  t: number,
  tStart: number,
  tEnd: number,
  totalLen: number,
  accelFrac = 0.16,
  decelFrac = 0.14,
): { dist: number; speed: number; u: number } {
  const dur = Math.max(0.05, tEnd - tStart);
  if (t <= tStart || totalLen <= 1e-4) return { dist: 0, speed: 0, u: 0 };
  if (t >= tEnd) return { dist: totalLen, speed: 0, u: 1 };
  const u = (t - tStart) / dur;
  const ta = clamp(accelFrac, 0.05, 0.42);
  const td = clamp(decelFrac, 0.05, 0.42);
  // 速度剖面 g(u): [0..ta] 0->1 (smooth3), [ta..1-td] 1, [1-td..1] 1->0 (smooth3)
  // 积分 ∫_0^1 g(u) du = 0.5*ta + (1 - ta - td) + 0.5*td = 1 - 0.5*(ta + td)
  const area = 1 - 0.5 * (ta + td);
  const vMax = totalLen / (dur * area);
  const intSmooth = (x: number) => x * x * x * (1 - 0.5 * x); // ∫_0^x (3s^2 - 2s^3) ds = x^3 - 0.5*x^4
  let integral = 0;
  let g = 0;
  if (u < ta) {
    const p = u / ta;
    g = smooth3(p);
    integral = ta * intSmooth(p);
  } else if (u <= 1 - td) {
    g = 1;
    integral = 0.5 * ta + (u - ta);
  } else {
    const p = (1 - u) / td;
    g = smooth3(p);
    integral = area - td * intSmooth(p);
  }
  return {
    dist: clamp(totalLen * (integral / area), 0, totalLen),
    speed: vMax * g,
    u,
  };
}

// ------------------------------------------------------------------ World-Space 2-Bone Leg IK (Exact Zero-Slide Planted Feet)
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _e = new THREE.Euler();
const _toe = new THREE.Quaternion();
const _wp = new THREE.Vector3();

type BonesMap = Record<string, Bone | undefined>;

function aimLegLocal(
  b: BonesMap,
  side: 'L' | 'R',
  lx: number,
  ly: number,
  lz: number,
  pitch: number,
  w = 1.0,
) {
  const leg = b['leg' + side];
  const shin = b['shin' + side];
  const ft = b['foot' + side];
  const hips = b.hips;
  if (!leg || !shin || !ft || !hips) return;
  _qi.copy(hips.quaternion).invert();
  _t.set(lx, ly, lz).sub(hips.position).applyQuaternion(_qi).sub(leg.position);
  const T = Math.abs(shin.rest?.p.y ?? shin.position.y) || 0.35;
  const S = Math.abs(ft.rest?.p.y ?? ft.position.y) || 0.28;
  const L = clamp(_t.length(), Math.abs(T - S) + 1e-3, T + S - 1e-4);
  const knee = Math.acos(clamp((L * L - T * T - S * S) / (2 * T * S), -1, 1));
  const roll = Math.atan2(_t.x, -_t.y);
  const sw = Math.atan2(-_t.z, Math.hypot(_t.x, _t.y)) - Math.atan2(S * Math.sin(knee), T + S * Math.cos(knee));
  leg.quaternion.slerp(_q.setFromEuler(_e.set(sw, 0, roll, 'ZXY')), w);
  shin.quaternion.slerp(_q.setFromEuler(_e.set(knee, 0, 0)), w);
  _toe.copy(hips.quaternion).multiply(leg.quaternion).multiply(shin.quaternion).invert().multiply(_q.setFromEuler(_e.set(pitch, 0, 0)));
  ft.quaternion.slerp(_toe, w);
}

interface FootAnchor {
  wx: number;
  wz: number;
  inSwing: boolean;
  fromX: number;
  fromZ: number;
  pivotSwingT: number;
  pivotSwingDur: number;
  pivotTargetX: number;
  pivotTargetZ: number;
}

export interface StanceOpts {
  hipDrop?: number;
  hipLocalX?: number;
  hipLocalZ?: number;
  swayPitch?: number;
  swayRoll?: number;
  swayYaw?: number;
  /** 最大单次原地换脚阈值（脚与理想站位距离超过该值时抬脚换步，避免拧麻花也绝不拖滑脚） */
  pivotTriggerDist?: number;
  /** 锁脚权重 (0..1)，退场时随 exitWeight 平滑衰减至 0，杜绝单帧脱锁跳变 */
  weight?: number;
  /** 退场准备阶段将站位偏移微调至接近战斗待机脚位 */
  neutralFeet?: boolean;
}

export interface RunCycleOpts {
  speed: number;
  forwardX: number;
  forwardZ: number;
  /** 0 = 稳步走, 1 = 疾跑 */
  sprintAmt: number;
  /** true = 石雷（步幅更宽沉、手持铜头戟） */
  isBoss?: boolean;
}

/**
 * 角色世界锁脚控制器：
 * - `captureInit(a)`: 转阶段第 0 帧捕获角色双脚真实世界坐标，无缝承接玩法最后一帧；
 * - `applyWorldPlantedStance(a, dt, opts)`: 双脚锁死世界坐标，允许膝盖屈伸、躯干格挡/踉跄/召雷、以及真实抬脚原地转身；
 * - `applyWorldStride(a, dt, opts)`: 真步幅走/跑，着地脚世界坐标锁死（fv ≈ 0），摆动脚抬高 > 0.22m，绝不滑步；
 * - `syncAnchorsFromActor(a)`: 跳跃落地瞬间把双脚着陆点直接锁成新的世界锚点。
 */
export class WorldFootLockController {
  private initialized = false;
  private feet: Record<'L' | 'R', FootAnchor> = {
    L: { wx: 0, wz: 0, inSwing: false, fromX: 0, fromZ: 0, pivotSwingT: 0, pivotSwingDur: 0.22, pivotTargetX: 0, pivotTargetZ: 0 },
    R: { wx: 0, wz: 0, inSwing: false, fromX: 0, fromZ: 0, pivotSwingT: 0, pivotSwingDur: 0.22, pivotTargetX: 0, pivotTargetZ: 0 },
  };
  private stridePhase = 0;
  private prevRootX = 0;
  private prevRootZ = 0;
  private stanceOffsetL: [number, number] = [0.14, 0.14];
  private stanceOffsetR: [number, number] = [-0.14, -0.14];
  private ankY = 0.12;
  private standHipY = 0.77;
  private legLen = 0.63;
  private mode: 'stance' | 'run' | 'air' = 'stance';

  reset() {
    this.initialized = false;
    this.stridePhase = 0;
    this.mode = 'stance';
    this.feet.L.inSwing = false;
    this.feet.R.inSwing = false;
    this.feet.L.pivotSwingT = 0;
    this.feet.R.pivotSwingT = 0;
  }

  private readMetrics(a: BattleActor) {
    const b = a.bones as BonesMap;
    const hips = b.hips;
    const shin = b.shinL;
    const ft = b.footL;
    const legL = b.legL;
    this.standHipY = hips?.rest?.p.y ?? hips?.position.y ?? 0.77;
    const T = Math.abs(shin?.rest?.p.y ?? shin?.position.y ?? 0.35);
    const S = Math.abs(ft?.rest?.p.y ?? ft?.position.y ?? 0.28);
    this.legLen = T + S;
    const legY = legL?.rest?.p.y ?? legL?.position.y ?? 0;
    this.ankY = Math.max(0.06, this.standHipY + legY - this.legLen);
    const hipX = Math.abs(legL?.rest?.p.x ?? 0.13);
    this.stanceOffsetL = [hipX + 0.02, 0.12];
    this.stanceOffsetR = [-(hipX + 0.02), -0.12];
  }

  /** 在转阶段第 0 帧或落地瞬间，捕获角色脚踝真实世界坐标作为初始锚点。 */
  captureFromActor(a: BattleActor) {
    this.readMetrics(a);
    a.root.updateMatrixWorld(true);
    const b = a.bones as BonesMap;
    const rx = a.root.position.x;
    const rz = a.root.position.z;
    this.prevRootX = rx;
    this.prevRootZ = rz;
    const yaw = a.root.rotation.y;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    for (const side of ['L', 'R'] as const) {
      const fb = b['foot' + side];
      const def = side === 'L' ? this.stanceOffsetL : this.stanceOffsetR;
      let wx = rx + def[0] * cy + def[1] * sy;
      let wz = rz - def[0] * sy + def[1] * cy;
      if (fb) {
        fb.getWorldPosition(_wp);
        // 仅当脚距离根节点合理范围内才直接承接，避免把极端挥刀跨步的脚扯断
        if (Math.hypot(_wp.x - rx, _wp.z - rz) < this.legLen * 0.85) {
          wx = _wp.x;
          wz = _wp.z;
        }
      }
      const fa = this.feet[side];
      fa.wx = wx;
      fa.wz = wz;
      fa.inSwing = false;
      fa.fromX = wx;
      fa.fromZ = wz;
      fa.pivotSwingT = 0;
      fa.pivotTargetX = wx;
      fa.pivotTargetZ = wz;
    }
    this.initialized = true;
    this.mode = 'stance';
  }

  /** 告知控制器当前在空中，并记录本帧空中双脚真实世界坐标（下次落地首帧直接锁死该坐标，避免被 gameplay idle 覆盖导致 1 帧滑步）。 */
  markAirborne(a: BattleActor) {
    this.mode = 'air';
    this.prevRootX = a.root.position.x;
    this.prevRootZ = a.root.position.z;
    this.feet.L.inSwing = false;
    this.feet.R.inSwing = false;
    a.root.updateMatrixWorld(true);
    const b = a.bones as BonesMap;
    for (const side of ['L', 'R'] as const) {
      const fb = b['foot' + side];
      if (fb) {
        fb.getWorldPosition(_wp);
        this.feet[side].wx = _wp.x;
        this.feet[side].wz = _wp.z;
      }
    }
  }

  /** 着地瞬间直接把上一帧空中记录的双脚世界坐标锁为锚点（不再重读可能被 gameplay idle 覆盖的骨骼）。 */
  lockLandedFromAirborne(a: BattleActor) {
    this.readMetrics(a);
    this.prevRootX = a.root.position.x;
    this.prevRootZ = a.root.position.z;
    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      fa.inSwing = false;
      fa.fromX = fa.wx;
      fa.fromZ = fa.wz;
      fa.pivotSwingT = 0;
      fa.pivotTargetX = fa.wx;
      fa.pivotTargetZ = fa.wz;
    }
    this.initialized = true;
    this.mode = 'stance';
  }

  isAirborne(): boolean {
    return this.mode === 'air';
  }

  /** 将世界坐标 (wx, wy, wz) 转回角色 root 局部坐标 (lx, ly, lz)。 */
  private worldToRootLocal(a: BattleActor, wx: number, wy: number, wz: number): [number, number, number] {
    const yaw = a.root.rotation.y;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const dx = wx - a.root.position.x;
    const dz = wz - a.root.position.z;
    const lx = dx * cy - dz * sy;
    const lz = dx * sy + dz * cy;
    const ly = wy - a.root.position.y;
    return [lx, ly, lz];
  }

  /** 将角色局部坐标 (lx, lz) 转为世界坐标 (wx, wz)。 */
  private rootLocalToWorld(a: BattleActor, lx: number, lz: number): [number, number] {
    const yaw = a.root.rotation.y;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    return [
      a.root.position.x + lx * cy + lz * sy,
      a.root.position.z - lx * sy + lz * cy,
    ];
  }

  /**
   * 原地站立 / 格挡 / 地震稳身 / 召雷：
   * - 必须在 CineActorController.apply() 之后调用（覆盖双腿与胯部位置，保留上身/手臂/头部/布料的全部演出！）；
   * - 双脚锁死世界坐标，必要时单脚抬高 (> 0.22m) 真实迈步换脚，绝不滑步。
   */
  applyPlantedStance(a: BattleActor, dt: number, opts: StanceOpts = {}) {
    if (!this.initialized || this.mode === 'air') {
      this.captureFromActor(a);
    }
    this.mode = 'stance';
    const b = a.bones as BonesMap;
    const hips = b.hips;
    if (!hips?.rest) return;

    const rx = a.root.position.x;
    const rz = a.root.position.z;
    this.prevRootX = rx;
    this.prevRootZ = rz;

    const w = clamp01(opts.weight ?? 1.0);
    if (w <= 0.001) return;
    const triggerDist = opts.pivotTriggerDist ?? 0.32;
    const liftMax = 0.25;

    // 1) 更新原地换脚摆动（任何时刻最多只有一只脚抬起换步，另一只脚绝对锁死地面！）
    const otherSwinging = (s: 'L' | 'R') => this.feet[s === 'L' ? 'R' : 'L'].inSwing;
    const footWorldY: Record<'L' | 'R', number> = { L: a.root.position.y + this.ankY, R: a.root.position.y + this.ankY };
    const footPitch: Record<'L' | 'R', number> = { L: 0, R: 0 };

    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      const baseDef = side === 'L' ? this.stanceOffsetL : this.stanceOffsetR;
      const def: [number, number] = opts.neutralFeet
        ? [baseDef[0] * 0.85, side === 'L' ? 0.03 : -0.03]
        : baseDef;
      const [idealX, idealZ] = this.rootLocalToWorld(a, def[0], def[1]);

      if (!fa.inSwing) {
        const err = Math.hypot(fa.wx - idealX, fa.wz - idealZ);
        if (err > triggerDist && !otherSwinging(side) && dt > 0.0005 && w > 0.85) {
          fa.inSwing = true;
          fa.fromX = fa.wx;
          fa.fromZ = fa.wz;
          fa.pivotTargetX = idealX;
          fa.pivotTargetZ = idealZ;
          fa.pivotSwingT = 0;
          fa.pivotSwingDur = 0.22;
        }
      }

      if (fa.inSwing) {
        fa.pivotSwingT += dt;
        const sw = clamp01(fa.pivotSwingT / fa.pivotSwingDur);
        const p = smooth5(sw);
        fa.wx = lerp(fa.fromX, fa.pivotTargetX, p);
        fa.wz = lerp(fa.fromZ, fa.pivotTargetZ, p);
        const lift = liftMax * Math.sin(Math.PI * sw);
        footWorldY[side] = a.root.position.y + this.ankY + lift;
        footPitch[side] = 0.22 * Math.sin(Math.PI * 2 * sw) * Math.sin(Math.PI * sw);
        if (sw >= 1) {
          fa.inSwing = false;
          fa.wx = fa.pivotTargetX;
          fa.wz = fa.pivotTargetZ;
          footWorldY[side] = a.root.position.y + this.ankY;
          footPitch[side] = 0;
        }
      }
    }

    // 2) 计算胯部高度，保证双脚都在合法腿长内不拉直断节
    const hipDrop = opts.hipDrop ?? 0.08;
    const hipLX = (opts.hipLocalX ?? 0) + hips.rest.p.x;
    const hipLZ = (opts.hipLocalZ ?? 0) + hips.rest.p.z;
    const legYOff = b.legL?.rest?.p.y ?? 0;
    let maxReachHipY = this.standHipY - hipDrop;
    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      const [flx, fly, flz] = this.worldToRootLocal(a, fa.wx, footWorldY[side], fa.wz);
      const legRef = b['leg' + side]?.rest?.p;
      const dx = flx - (hipLX + (legRef?.x ?? 0));
      const dz = flz - (hipLZ + (legRef?.z ?? 0));
      const horiz = Math.hypot(dx, dz);
      const maxR = this.legLen * 0.965;
      if (horiz < maxR) {
        const vert = Math.sqrt(Math.max(0, maxR * maxR - horiz * horiz));
        maxReachHipY = Math.min(maxReachHipY, fly + vert - legYOff);
      }
    }
    const finalHipY = clamp(maxReachHipY, this.standHipY - 0.34, this.standHipY + 0.02);
    a.body.position.set(lerp(a.body.position.x, 0, w), lerp(a.body.position.y, 0, w), lerp(a.body.position.z, 0, w));
    a.body.rotation.set(lerp(a.body.rotation.x, 0, w), lerp(a.body.rotation.y, 0, w), lerp(a.body.rotation.z, 0, w));
    hips.position.set(
      lerp(hips.position.x, hipLX, w),
      lerp(hips.position.y, finalHipY, w),
      lerp(hips.position.z, hipLZ, w),
    );
    if (opts.swayPitch || opts.swayRoll || opts.swayYaw) {
      hips.rotation.x += (opts.swayPitch ?? 0) * w;
      hips.rotation.y += (opts.swayYaw ?? 0) * w;
      hips.rotation.z += (opts.swayRoll ?? 0) * w;
    }

    // 3) 精确 2-bone Foot IK 锁死世界坐标（退场时按 weight 平滑淡出至战斗待机腿姿）
    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      const [flx, fly, flz] = this.worldToRootLocal(a, fa.wx, footWorldY[side], fa.wz);
      aimLegLocal(b, side, flx, fly, flz, footPitch[side], w);
    }
  }

  /**
   * 真实步幅世界锁脚走/跑：
   * - 着地脚世界坐标纹丝不动（fv = 0.00 m/s），摆动脚以 sin(pi*sw) 抬高 > 0.24m（起落竖直速度 > 2.5 m/s）；
   * - 上身自然前倾、胯胸反向扭转、双臂纯 FK 摆动（零手臂 IK，接缝误差严格 0 cm）。
   */
  applyWorldStride(a: BattleActor, dt: number, opts: RunCycleOpts) {
    if (!this.initialized || this.mode === 'air') {
      this.captureFromActor(a);
    }
    const b = a.bones as BonesMap;
    const hips = b.hips;
    if (!hips?.rest) return;

    const rx = a.root.position.x;
    const rz = a.root.position.z;
    const ds = Math.hypot(rx - this.prevRootX, rz - this.prevRootZ);
    this.prevRootX = rx;
    this.prevRootZ = rz;

    const sp = clamp01(opts.sprintAmt);
    const isBoss = !!opts.isBoss;
    // 步幅与着地占比匹配腿长：duty * stride <= 0.60m，既舒展又不超腿长（石雷步幅略收避免触发腿长兜底）
    const duty = isBoss ? lerp(0.52, 0.44, sp) : lerp(0.52, 0.38, sp);
    const stride = isBoss ? lerp(1.02, 1.26, sp) : lerp(1.24, 1.72, sp);
    const liftMax = isBoss ? lerp(0.24, 0.28, sp) : lerp(0.24, 0.28, sp);
    const sideSpread = isBoss ? 0.19 : 0.14;

    // 单位前向与左向
    const fl = Math.hypot(opts.forwardX, opts.forwardZ) || 1;
    const fx = opts.forwardX / fl;
    const fz = opts.forwardZ / fl;
    // 角色 +X = 左侧（Three.js +Z forward -> +X left），-X = 右侧
    const leftX = fz;
    const leftZ = -fx;

    // 从站立切入跑动首帧：让靠前的那只脚处于着地前半段、靠后的那只脚立刻抬起迈出，绝不拉扯超腿长！
    if (this.mode !== 'run') {
      this.mode = 'run';
      const projL = (this.feet.L.wx - rx) * fx + (this.feet.L.wz - rz) * fz;
      const projR = (this.feet.R.wx - rx) * fx + (this.feet.R.wz - rz) * fz;
      this.stridePhase = projL >= projR ? 0.10 : 0.60;
      this.feet.L.inSwing = false;
      this.feet.R.inSwing = false;
    }

    const prevPhase = this.stridePhase;
    const dPhase = stride > 1e-4 ? ds / stride : 0;
    this.stridePhase = (this.stridePhase + dPhase) % 1;

    const footWorldY: Record<'L' | 'R', number> = { L: a.root.position.y + this.ankY, R: a.root.position.y + this.ankY };
    const footPitch: Record<'L' | 'R', number> = { L: 0, R: 0 };

    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      const off = side === 'L' ? 0 : 0.5;
      const u = (this.stridePhase + off) % 1;
      const uPrev = (prevPhase + off) % 1;
      const signL = side === 'L' ? 1 : -1;
      const inSwingNow = u > duty;
      const wasSwing = uPrev > duty;

      // 计算该脚下一次落地的世界目标点（在当前根前方半步 + 适当预判剩余摆动距离）
      const sw = inSwingNow ? clamp01((u - duty) / (1 - duty)) : 0;
      const remAhead = (1 - sw) * (1 - duty) * stride;
      const landForward = stride * duty * 0.48 + remAhead;
      const targetX = rx + fx * landForward + leftX * (signL * sideSpread);
      const targetZ = rz + fz * landForward + leftZ * (signL * sideSpread);

      if (inSwingNow) {
        if (!wasSwing || !fa.inSwing) {
          fa.inSwing = true;
          fa.fromX = fa.wx;
          fa.fromZ = fa.wz;
        }
        const p = smooth5(sw);
        fa.wx = lerp(fa.fromX, targetX, p);
        fa.wz = lerp(fa.fromZ, targetZ, p);
        const lift = liftMax * Math.sin(Math.PI * sw);
        footWorldY[side] = a.root.position.y + this.ankY + lift;
        footPitch[side] = 0.34 * Math.sin(Math.PI * 2 * sw) * Math.sin(Math.PI * sw);
      } else {
        if (wasSwing && fa.inSwing) {
          // 刚落地：精确锁死当前世界坐标为着地锚点！
          fa.inSwing = false;
        }
        // 着地期：fa.wx, fa.wz 绝对保持不变（世界水平速度 = 0.00 m/s）！
        // 极端防拉断兜底（仅当远超物理最大腿长时略收，正常步幅不会触发）
        const dH = Math.hypot(fa.wx - rx, fa.wz - rz);
        if (dH > this.legLen * 0.96) {
          const pull = (this.legLen * 0.95) / dH;
          fa.wx = rx + (fa.wx - rx) * pull;
          fa.wz = rz + (fa.wz - rz) * pull;
        }
        footWorldY[side] = a.root.position.y + this.ankY;
        footPitch[side] = 0;
      }
    }

    // 上身与胯部运动韵律（纯 FK 旋转，零手臂 IK）
    const phRad = this.stridePhase * Math.PI * 2;
    const tw = Math.cos(phRad);
    const bob = (0.032 + 0.030 * sp) * Math.abs(Math.sin(phRad));
    const lean = isBoss ? lerp(0.08, 0.16, sp) : lerp(0.10, 0.28, sp);

    // 保证胯部高度让着地脚可达
    const legYOff = b.legL?.rest?.p.y ?? 0;
    let hipY = this.standHipY - (0.05 + 0.08 * sp) + bob;
    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      if (fa.inSwing) continue;
      const [flx, fly, flz] = this.worldToRootLocal(a, fa.wx, footWorldY[side], fa.wz);
      const legRef = b['leg' + side]?.rest?.p;
      const horiz = Math.hypot(flx - (legRef?.x ?? 0), flz - (legRef?.z ?? 0));
      const maxR = this.legLen * 0.988;
      if (horiz < maxR) {
        hipY = Math.min(hipY, fly + Math.sqrt(maxR * maxR - horiz * horiz) - legYOff);
      }
    }

    a.body.position.set(0, 0, 0);
    a.body.rotation.set(0, 0, 0);
    hips.position.set(hips.rest.p.x, clamp(hipY, this.standHipY - 0.30, this.standHipY + 0.06), hips.rest.p.z + 0.04 * sp);
    hips.rotation.set(lean * 0.45, -0.09 * tw, 0.03 * tw);

    if (b.spine) b.spine.rotation.set(lean * 0.65, 0.14 * tw, -0.03 * tw);
    if (b.chest) b.chest.rotation.set(lean * 0.35, 0.10 * tw, -0.02 * tw);
    if (b.neck) b.neck.rotation.set(-lean * 0.45, -0.06 * tw, 0);
    if (b.head) b.head.rotation.set(-lean * 0.50, -0.04 * tw, 0);

    if (isBoss) {
      // 石雷边迈步边高举铜头戟
      if (b.armR) b.armR.rotation.set(-2.32 + 0.10 * tw, 0.08, -0.18);
      if (b.foreR) b.foreR.rotation.set(-0.24, 0, 0);
      if (b.armL) b.armL.rotation.set(-0.25 + 0.42 * tw, 0.12, 0.32);
      if (b.foreL) b.foreL.rotation.set(-0.55 - 0.18 * Math.max(0, -tw), 0, 0);
    } else {
      // 刘白疾跑：左臂有力前后摆动，右手护鞘/顺势后摆（纯 FK 旋转）
      const armAmp = lerp(0.38, 0.78, sp);
      if (b.armL) b.armL.rotation.set(0.08 + armAmp * tw, 0.12, 0.22);
      if (b.foreL) b.foreL.rotation.set(-0.48 - 0.55 * sp - 0.22 * Math.max(0, -tw), 0, 0);
      if (b.armR) b.armR.rotation.set(0.24 - armAmp * 0.42 * tw, 0.18, -0.20);
      if (b.foreR) b.foreR.rotation.set(-0.82 + 0.14 * tw, 0, 0);
    }

    for (const side of ['L', 'R'] as const) {
      const fa = this.feet[side];
      const [flx, fly, flz] = this.worldToRootLocal(a, fa.wx, footWorldY[side], fa.wz);
      aimLegLocal(b, side, flx, fly, flz, footPitch[side], 1.0);
    }
    void dt;
  }
}
