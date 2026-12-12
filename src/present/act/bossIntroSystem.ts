// Task 4 · 统一首领专属登场框架与逐帧运动审计系统（供其余八位首领复用，零共享模板套路）
// - 每位首领在 bossIntros/*.ts 拥有完全独立的场景道具、进屋第一帧在场守望者、纯 FK 专属姿态、真实地形来路与零硬切机位；
// - 本模块仅负责统一生命周期（进屋挂载 → 战前守望 → 第一波清完无缝接管 → 首次完整演 / 重进不挂载 → 逐帧审计 → 离场清理）。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import type { BattleActor } from '../bestiary/battle';
import type { FloorGrid } from '../asm/roomShape';
import type { Solids } from './solids';
import type { EKind } from './enemy';
import { motionOf } from './ninjaAct';
import { articulateArms, StageContinuity } from './foes/stageRig';
import { resetWalk } from './heroWalk';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const smooth = (u: number) => {
  const k = clamp(u, 0, 1);
  return k * k * (3 - 2 * k);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const approachAngle = (cur: number, target: number, maxStep: number) => {
  const d = wrapAngle(target - cur);
  return wrapAngle(cur + clamp(d, -maxStep, maxStep));
};
export const rot = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => {
  if (o) o.rotation.set(x, y, z);
};
export const mov = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => {
  if (o) o.position.set(o.position.x + x, o.position.y + y, o.position.z + z);
};

export function buildVoxGroup(w: VoxWorld, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

export function disposeThreeGroup(g: THREE.Object3D | null | undefined) {
  if (!g) return;
  g.traverse(o => {
    if (o instanceof THREE.Mesh) {
      o.geometry?.dispose();
      const mat = o.material;
      if (Array.isArray(mat)) mat.forEach(m => m.dispose());
      else mat?.dispose();
    }
  });
  g.parent?.remove(g);
}

export interface BossIntroCamPose {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

export interface BossIntroAuditFrame {
  t: number;
  phase: string;
  hr: [number, number, number];
  hy: number;
  br: [number, number, number];
  by: number;
  hIn: boolean;
  bIn: boolean;
  hPct: number;
  bPct: number;
}

export interface BossIntroMountCtx {
  root: THREE.Object3D;
  solids: Solids;
  grid: FloorGrid | null;
  roomId: string;
  bossKind: EKind;
}

export interface BossIntroStartCtx {
  heroPos: THREE.Vector3;
  heroActor: BattleActor;
  bossPos: THREE.Vector3;
  bossActor: BattleActor;
  repeat: boolean;
  willTalk: boolean;
  onBanner: () => void;
  onFinish: () => void;
}

export interface BossIntroChoreo {
  readonly bossKind: EKind;
  readonly roomId: string;
  readonly firstDur: number;
  readonly repeatDur: number;
  /** 某些首领（如崔玄）在首次登场中段先演战前对话，对话结束后再放起身收尾 */
  readonly talkHoldAt?: number;
  mount(ctx: BossIntroMountCtx): void;
  updateWatcher(dt: number, heroPos: THREE.Vector3 | null, hiddenForShift: boolean): void;
  start(ctx: BossIntroStartCtx): void;
  step(dt: number, t: number, dur: number): string;
  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null;
  /** 仅当 talkHoldAt 触发后，外部对话播完调用 */
  onTalkFinished?(): void;
  finishImmediate(): void;
  dispose(): void;
}

/** 规划主角安全站位（保证绝不倒走、不与首领落位重叠） */
export function planHeroSafeStop(
  heroPos: THREE.Vector3,
  avoidCenter: readonly [number, number],
  opts: {
    repeat: boolean;
    minClearDist?: number;
    safeZ?: number;
    clampX?: readonly [number, number];
    walkSpeed?: number;
  },
): { start: THREE.Vector3; stop: THREE.Vector3; walkDur: number } {
  const start = heroPos.clone().setY(0);
  const minDist = opts.minClearDist ?? 3.4;
  const dist = Math.hypot(start.x - avoidCenter[0], start.z - avoidCenter[1]);
  const [xMin, xMax] = opts.clampX ?? [-4.5, 4.5];
  if (dist < minDist) {
    const safeZ = opts.safeZ ?? (avoidCenter[1] + minDist + 1.2);
    const stop = V3(clamp(start.x, xMin, xMax), 0, safeZ);
    const runDist = start.distanceTo(stop);
    const spd = opts.walkSpeed ?? (opts.repeat ? 4.8 : 3.6);
    const walkDur = clamp(runDist / spd, 0.35, opts.repeat ? 0.55 : 1.05);
    return { start, stop, walkDur };
  }
  return { start, stop: start.clone(), walkDur: 0 };
}

/** 驱动主角前向稳步走到 stop（零滑步、零倒走、零单帧大转身），停稳后再平滑转向 lookTarget */
export function stepHeroForwardTo(
  heroPos: THREE.Vector3,
  heroActor: BattleActor,
  start: THREE.Vector3,
  stop: THREE.Vector3,
  t: number,
  walkDur: number,
  dt: number,
  lookTarget: THREE.Vector3,
) {
  const m = motionOf(heroActor);
  if (walkDur > 0 && t < walkDur) {
    const u = clamp(t / walkDur, 0, 1);
    const ease = u < 0.80 ? (u / 0.80) * 0.88 : 0.88 + 0.12 * (1 - Math.pow(1 - (u - 0.80) / 0.20, 2));
    const prevX = heroPos.x, prevZ = heroPos.z;
    heroPos.set(lerp(start.x, stop.x, ease), 0, lerp(start.z, stop.z, ease));
    const moved = Math.hypot(heroPos.x - prevX, heroPos.z - prevZ);
    const wantYaw = Math.atan2(stop.x - start.x, stop.z - start.z);
    heroActor.yaw = approachAngle(heroActor.yaw, wantYaw, dt * 7.0);
    m.run = u < 0.82 ? 0.32 : 0.32 * (1 - (u - 0.82) / 0.18);
    if (moved > 1e-5) m.phase += (moved / 0.96) * Math.PI * 2;
    heroActor.home.copy(heroPos);
    heroActor.off.set(0, 0, 0);
    heroActor.update(dt);
  } else {
    heroPos.copy(stop);
    m.run = 0;
    const lookYaw = Math.atan2(lookTarget.x - heroPos.x, lookTarget.z - heroPos.z);
    heroActor.yaw = approachAngle(heroActor.yaw, lookYaw, dt * 6.0);
    heroActor.home.copy(heroPos);
    heroActor.off.set(0, 0, 0);
    heroActor.update(dt);
  }
}

export function initHeroForIntro(
  heroActor: BattleActor,
  start: THREE.Vector3,
  stop: THREE.Vector3,
  walkDur: number,
  lookTarget: readonly [number, number],
) {
  resetWalk(heroActor);
  heroActor.yaw = walkDur > 0
    ? Math.atan2(stop.x - start.x, stop.z - start.z)
    : Math.atan2(lookTarget[0] - start.x, lookTarget[1] - start.z);
  heroActor.home.copy(start);
  heroActor.off.set(0, 0, 0);
}

type ChoreoFactory = () => BossIntroChoreo;
const REGISTRY = new Map<EKind, ChoreoFactory>();

export function registerBossIntro(kind: EKind, factory: ChoreoFactory) {
  REGISTRY.set(kind, factory);
}

export function hasCustomBossIntro(kind: EKind): boolean {
  return REGISTRY.has(kind);
}

export class BossIntroSystem {
  private readonly continuity = new StageContinuity();
  active = false;
  waitingTalk = false;
  t = 0;
  dur = 4.0;
  repeat = false;
  bossKind: EKind | null = null;
  readonly auditFrames: BossIntroAuditFrame[] = [];

  private choreo: BossIntroChoreo | null = null;
  private heroPos: THREE.Vector3 | null = null;
  private heroActor: BattleActor | null = null;
  private bossPos: THREE.Vector3 | null = null;
  private bossActor: BattleActor | null = null;
  private onBannerCb: (() => void) | null = null;
  private onFinishCb: (() => void) | null = null;
  private onMidTalkCb: (() => void) | null = null;
  private midTalkFired = false;
  private bannerFired = false;

  mountRoom(ctx: BossIntroMountCtx): boolean {
    this.dispose();
    const factory = REGISTRY.get(ctx.bossKind);
    if (!factory) return false;
    const ch = factory();
    if (ch.roomId && ch.roomId !== ctx.roomId) return false;
    ch.mount(ctx);
    this.choreo = ch;
    this.bossKind = ctx.bossKind;
    return true;
  }

  get mountedKind(): EKind | null {
    return this.choreo?.bossKind ?? null;
  }

  updateWatcher(dt: number, heroPos: THREE.Vector3 | null, hiddenForShift = false) {
    if (!this.choreo || this.active) return;
    this.choreo.updateWatcher(dt, heroPos, hiddenForShift);
  }

  start(opts: {
    bossKind: EKind;
    heroPos: THREE.Vector3;
    heroActor: BattleActor;
    bossPos: THREE.Vector3;
    bossActor: BattleActor;
    repeat: boolean;
    willTalk: boolean;
    onBanner: () => void;
    onMidTalk?: () => void;
    onFinish: () => void;
  }): boolean {
    if (!this.choreo || this.choreo.bossKind !== opts.bossKind) return false;
    this.heroPos = opts.heroPos;
    this.heroActor = opts.heroActor;
    this.bossPos = opts.bossPos;
    this.bossActor = opts.bossActor;
    this.continuity.reset();
    this.repeat = opts.repeat;
    this.dur = opts.repeat ? this.choreo.repeatDur : this.choreo.firstDur;
    this.t = 0;
    this.active = true;
    this.waitingTalk = false;
    this.midTalkFired = false;
    this.bannerFired = false;
    this.auditFrames.length = 0;
    this.onBannerCb = opts.onBanner;
    this.onFinishCb = opts.onFinish;
    this.onMidTalkCb = opts.onMidTalk ?? null;

    this.choreo.start({
      heroPos: opts.heroPos,
      heroActor: opts.heroActor,
      bossPos: opts.bossPos,
      bossActor: opts.bossActor,
      repeat: opts.repeat,
      willTalk: opts.willTalk,
      onBanner: () => {
        if (this.bannerFired) return;
        this.bannerFired = true;
        this.onBannerCb?.();
      },
      onFinish: () => this.finishImmediate(),
    });
    return true;
  }

  resumeAfterTalk() {
    if (!this.waitingTalk) return;
    this.waitingTalk = false;
    this.choreo?.onTalkFinished?.();
  }

  private sampleScreen(a: BattleActor, worldH: number): { inFrame: boolean; pct: number } {
    worldCamera.updateMatrixWorld(true);
    const base = a.root.position;
    const f = base.clone().project(worldCamera);
    const h = base.clone().add(V3(0, worldH, 0)).project(worldCamera);
    const inFrame = Math.abs(f.x) <= 0.96 && Math.abs(h.x) <= 0.96 && f.y >= -0.98 && h.y <= 0.98 && f.z >= -1 && f.z <= 1;
    const pct = Math.max(0, (h.y - f.y) * 50);
    return { inFrame, pct: +pct.toFixed(1) };
  }

  step(dt: number, skipPressed: boolean): boolean {
    if (!this.active || !this.choreo || !this.heroPos || !this.heroActor || !this.bossPos || !this.bossActor) return false;

    if (this.waitingTalk) {
      // 对话期间保持当前静态坐姿/姿态微呼吸，不推进时间轴
      this.choreo.step(dt, this.t, this.dur);
      return true;
    }

    this.t += dt;
    if (skipPressed && this.t > 0.65) {
      this.finishImmediate();
      return false;
    }

    // 中段触发战前对话（如崔玄坐着斟茶说完 ch5_before 再喝茶起身）
    if (!this.repeat && this.onMidTalkCb && !this.midTalkFired && this.choreo.talkHoldAt !== undefined && this.t >= this.choreo.talkHoldAt) {
      this.midTalkFired = true;
      this.waitingTalk = true;
      this.choreo.step(dt, this.t, this.dur);
      this.onMidTalkCb();
      return true;
    }

    const phase = this.choreo.step(dt, this.t, this.dur);
    articulateArms(this.bossActor);
    this.continuity.apply(this.bossActor, dt);

    const hScr = this.sampleScreen(this.heroActor, 1.82);
    const bScr = this.sampleScreen(this.bossActor, 2.25);
    this.auditFrames.push({
      t: +this.t.toFixed(3),
      phase,
      hr: [+this.heroPos.x.toFixed(3), +this.heroPos.y.toFixed(3), +this.heroPos.z.toFixed(3)],
      hy: +this.heroActor.yaw.toFixed(3),
      br: [+this.bossPos.x.toFixed(3), +this.bossPos.y.toFixed(3), +this.bossPos.z.toFixed(3)],
      by: +this.bossActor.yaw.toFixed(3),
      hIn: hScr.inFrame,
      bIn: bScr.inFrame,
      hPct: hScr.pct,
      bPct: bScr.pct,
    });

    if (this.t >= this.dur) {
      this.finishImmediate();
      return false;
    }
    return true;
  }

  camPose(normal: BossIntroCamPose): BossIntroCamPose | null {
    if (!this.active || !this.choreo) return null;
    return this.choreo.camPose(normal, this.t, this.dur);
  }

  finishImmediate() {
    if (!this.active) return;
    this.active = false;
    this.waitingTalk = false;
    this.choreo?.finishImmediate();
    if (!this.bannerFired) {
      this.bannerFired = true;
      this.onBannerCb?.();
    }
    const done = this.onFinishCb;
    this.onFinishCb = null;
    done?.();
  }

  audit() {
    return {
      bossKind: this.bossKind,
      active: this.active,
      t: +this.t.toFixed(3),
      dur: this.dur,
      repeat: this.repeat,
      frames: this.auditFrames,
    };
  }

  dispose() {
    this.continuity.reset();
    this.active = false;
    this.waitingTalk = false;
    this.choreo?.dispose();
    this.choreo = null;
    this.bossKind = null;
    this.heroPos = null;
    this.heroActor = null;
    this.bossPos = null;
    this.bossActor = null;
    this.onBannerCb = null;
    this.onFinishCb = null;
    this.onMidTalkCb = null;
    this.auditFrames.length = 0;
  }
}
