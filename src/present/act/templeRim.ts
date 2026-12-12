import { MathUtils, Vector3, type Object3D } from 'three';

/** 同一份位置同时生成焦木和火根。VoxWorld.box 的上界包含最后一格。 */
export const RIM_CELL = 0.28;
export const TIMBER_TOP = 2;
export const TIMBER_FIRE_Y = (TIMBER_TOP + 1) * RIM_CELL - 0.02;
export const RIM_TIMBERS = [
  { x: -11.6, z: 7.6, lenX: 1.25, lenZ: 0.42, scale: 0.74, phase: 2.1 },
  { x:  11.6, z: 7.6, lenX: 1.25, lenZ: 0.42, scale: 0.74, phase: 4.8 },
  { x:  -9.0, z: 9.6, lenX: 0.95, lenZ: 0.36, scale: 0.64, phase: 0.7 },
  { x:   9.0, z: 9.6, lenX: 0.95, lenZ: 0.36, scale: 0.64, phase: 3.4 },
] as const;

/** 地裂时先封住地底，石台离地前后让翻土和断梁从地面下连续露出。 */
export function rimOffset(shiftT: number) {
  return 1.75 * (MathUtils.smoothstep(shiftT, 3.55, 4.71) - 1);
}

export function timberIgnition(visible: boolean, offset: number) {
  return visible ? MathUtils.smoothstep(TIMBER_FIRE_Y + offset, 0.02, 0.42) : 0;
}

/** 火根跟随木构件，火舌仍竖直。批次和建筑在同一近景组，不能重复叠加升空位移。 */
export class TimberFire {
  readonly pos = new Vector3();
  active = false;
  constructor(
    readonly owner: Object3D, readonly local: Vector3,
    readonly scale: number, readonly phase: number, readonly start = 0,
  ) {}

  locate(group: Object3D): boolean {
    this.pos.copy(this.local);
    for (let obj = this.owner; obj !== group; obj = obj.parent) {
      if (!obj.visible || !obj.parent) return false;
      this.pos.multiply(obj.scale).applyQuaternion(obj.quaternion).add(obj.position);
    }
    return true;
  }
}
