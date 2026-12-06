// 室内非出口双扇木门开合状态机（B2，纯逻辑、零 Three.js 依赖）：
// - 平时关着（closed）
// - 有人撞门进入（triggerIndoorDoorOpen / knockIn）：向屋里撞开 80°，0.22 s（opening -> open）
// - 只要这扇门还有未跨过门槛的进入中敌人，保持开着（open，clearWait 归零）
// - 最后一个跨过门槛 0.45 s 后合上，0.30 s 关严（closing -> closed），合上瞬间触发一声闷木头响
// - 下一波再来可反复撞开（关门途中也可立刻反转撞开）

export type IndoorDoorPhase = 'closed' | 'opening' | 'open' | 'closing';

export const INDOOR_DOOR_OPEN_DEG = 80;
export const INDOOR_DOOR_OPEN_RAD = (INDOOR_DOOR_OPEN_DEG * Math.PI) / 180;
export const INDOOR_DOOR_OPEN_DUR = 0.22;
export const INDOOR_DOOR_HOLD_DUR = 0.45;
export const INDOOR_DOOR_CLOSE_DUR = 0.30;

export interface IndoorDoorState {
  phase: IndoorDoorPhase;
  /** 当前阶段（opening / closing）已经过的时间（秒） */
  t: number;
  /** 归一化开度 [0, 1]，0 = 关，1 = 向屋里开到 80° */
  open01: number;
  /** open 状态下无待跨门槛敌人的持续等待时间（秒） */
  clearWait: number;
}

export interface IndoorDoorStepResult {
  /** 刚刚从 closing 完成合严进入 closed */
  justClosed: boolean;
}

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
/** 开门用快起缓停（撞开的利落感） */
const easeOutCubic = (u: number) => 1 - (1 - u) * (1 - u) * (1 - u);
/** 关门用缓起微落（门板回落合拢感） */
const easeInOutQuad = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

export function createIndoorDoorState(): IndoorDoorState {
  return { phase: 'closed', t: 0, open01: 0, clearWait: 0 };
}

/**
 * 敌人开始从该门洞冲入时调用（对应 Gates.knockIn）。
 * 返回 true 表示门从关闭或正在关闭状态被重新撞开（调用方应播撞击音和门口扬尘）。
 */
export function triggerIndoorDoorOpen(st: IndoorDoorState): boolean {
  st.clearWait = 0;
  if (st.phase === 'closed' || st.phase === 'closing') {
    st.phase = 'opening';
    // 若正在关门中途被撞开，按当前开度反推起点时间，角度连续不跳变
    const inv = 1 - Math.cbrt(Math.max(0, 1 - clamp01(st.open01)));
    st.t = inv * INDOOR_DOOR_OPEN_DUR;
    return true;
  }
  return false;
}

/** 每帧推进门板开合状态 */
export function stepIndoorDoor(
  st: IndoorDoorState,
  dt: number,
  hasPendingEntrant: boolean,
): IndoorDoorStepResult {
  if (dt <= 0) return { justClosed: false };

  if (st.phase === 'closed') {
    st.open01 = 0;
    st.t = 0;
    st.clearWait = 0;
    return { justClosed: false };
  }

  if (st.phase === 'opening') {
    st.t += dt;
    const u = clamp01(st.t / INDOOR_DOOR_OPEN_DUR);
    st.open01 = easeOutCubic(u);
    if (st.t >= INDOOR_DOOR_OPEN_DUR) {
      const rem = st.t - INDOOR_DOOR_OPEN_DUR;
      st.phase = 'open';
      st.t = 0;
      st.open01 = 1;
      st.clearWait = 0;
      if (rem > 1e-6) return stepIndoorDoor(st, rem, hasPendingEntrant);
    }
    return { justClosed: false };
  }

  if (st.phase === 'open') {
    st.open01 = 1;
    if (hasPendingEntrant) {
      st.clearWait = 0;
      return { justClosed: false };
    }
    st.clearWait += dt;
    if (st.clearWait >= INDOOR_DOOR_HOLD_DUR) {
      const rem = st.clearWait - INDOOR_DOOR_HOLD_DUR;
      st.phase = 'closing';
      st.t = 0;
      st.clearWait = 0;
      if (rem > 1e-6) return stepIndoorDoor(st, rem, hasPendingEntrant);
    }
    return { justClosed: false };
  }

  // st.phase === 'closing'
  st.t += dt;
  const u = clamp01(st.t / INDOOR_DOOR_CLOSE_DUR);
  st.open01 = 1 - easeInOutQuad(u);
  if (st.t >= INDOOR_DOOR_CLOSE_DUR) {
    st.phase = 'closed';
    st.t = 0;
    st.open01 = 0;
    st.clearWait = 0;
    return { justClosed: true };
  }
  return { justClosed: false };
}

/** 当前每扇门板相对关门位的向内偏转角（弧度，[0, 80°]） */
export function indoorDoorAngleRad(st: IndoorDoorState): number {
  return clamp01(st.open01) * INDOOR_DOOR_OPEN_RAD;
}
