// 室内图黑格系统（4E，纯逻辑，无 Three.js / DOM 依赖）：
// 规则：按地图格（1.96 m）中心算。一个可走地图格的中心离每一盏亮着的灯的水平距离都超过 DARK_REACH（7.5 m），就是黑格。
// 例外：北门那一格（side === 'back'，如回字粮仓第 9 列第 0 行，月光落进来的那块）始终算亮格。别的门不算。
// 缓存：灯的亮灭状态变化时才重算黑格表。
import { FLOOR, type FloorGrid, type ShapePlan } from '../asm/roomShape';
import { MAP_CELL } from '../asm/roomMaps';

/** 规则上的黑格判定半径（米），与美术线光池对齐 */
export const DARK_REACH = 7.5;

export interface LampLightSource {
  x: number;
  z: number;
  lit: boolean;
}

export interface DarkCell {
  col: number;
  row: number;
  x: number;
  z: number;
}

export interface DarknessSnapshot {
  darkCount: number;
  litCount: number;
  totalWalkable: number;
  heroInDark: boolean;
  foes: Array<{ uid: number; kind: string; x: number; z: number; inDark: boolean }>;
}

/** 室内黑格网格（按地图格 1.96 m 算，只在灯亮灭变化时重算） */
export class DarknessGrid {
  readonly cols: number;
  readonly rows: number;
  readonly x0: number;
  readonly z0: number;
  /** 可走地图格清单（格子中心在 FloorGrid 上为 FLOOR） */
  readonly walkable: readonly DarkCell[];
  /** 北门亮格集合（key = row * cols + col；只有 side === 'back' 的门算亮格） */
  private readonly moonCells = new Set<number>();
  private readonly walkableSet = new Set<number>();
  private darkSet = new Set<number>();
  private cachedDark: DarkCell[] = [];
  private lamps: LampLightSource[] = [];
  private sig = '';

  constructor(sp: ShapePlan, grid: FloorGrid, initialLamps?: readonly LampLightSource[]) {
    this.x0 = sp.box.x0;
    this.z0 = sp.box.z0;
    this.cols = Math.round((sp.box.x1 - sp.box.x0) / MAP_CELL);
    this.rows = Math.round((sp.box.z1 - sp.box.z0) / MAP_CELL);

    const walk: DarkCell[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = this.x0 + (c + 0.5) * MAP_CELL;
        const z = this.z0 + (r + 0.5) * MAP_CELL;
        if (grid.at(x, z) === FLOOR) {
          walk.push({ col: c, row: r, x, z });
          this.walkableSet.add(r * this.cols + c);
        }
      }
    }
    this.walkable = walk;

    // 只有北门（side === 'back'，第 0 行）落月光、恒为亮格；西/东/南门不算
    for (const ex of sp.fixed?.exits ?? []) {
      if (ex.side !== 'back') continue;
      const c = Math.max(0, Math.min(this.cols - 1, Math.floor((ex.x - this.x0) / MAP_CELL)));
      this.moonCells.add(c); // row 0 => 0 * cols + c
    }

    const src = initialLamps ?? (sp.fixed?.indoor?.lamps.map(l => ({ x: l.x, z: l.z, lit: true })) ?? []);
    this.setLamps(src);
  }

  /** 同步灯状态；仅在亮灭位或坐标变化时重算黑格表，返回是否发生了重算 */
  setLamps(lamps: readonly LampLightSource[]): boolean {
    let nextSig = '';
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      nextSig += `${i}:${l.lit ? 1 : 0}@${Math.round(l.x * 100)},${Math.round(l.z * 100)};`;
    }
    if (nextSig === this.sig) return false;
    this.sig = nextSig;
    this.lamps = lamps.map(l => ({ x: l.x, z: l.z, lit: l.lit }));
    this.recompute();
    return true;
  }

  private recompute() {
    const litLamps = this.lamps.filter(l => l.lit);
    const r2 = DARK_REACH * DARK_REACH;
    const nextDark: DarkCell[] = [];
    const nextSet = new Set<number>();
    for (const cell of this.walkable) {
      const key = cell.row * this.cols + cell.col;
      if (this.moonCells.has(key)) continue;
      let lit = false;
      for (let i = 0; i < litLamps.length; i++) {
        const dx = cell.x - litLamps[i].x;
        const dz = cell.z - litLamps[i].z;
        if (dx * dx + dz * dz <= r2 + 1e-6) {
          lit = true;
          break;
        }
      }
      if (!lit) {
        nextDark.push(cell);
        nextSet.add(key);
      }
    }
    this.cachedDark = nextDark;
    this.darkSet = nextSet;
  }

  /** 当前所有黑格（灯状态不变时返回同一缓存表） */
  darkCells(): readonly DarkCell[] {
    return this.cachedDark;
  }

  darkCount(): number {
    return this.cachedDark.length;
  }

  litCount(): number {
    return this.walkable.length - this.cachedDark.length;
  }

  /** 按地图格 (col, row) 查是否是黑格 */
  isCellDark(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    return this.darkSet.has(row * this.cols + col);
  }

  /** 世界坐标 (x, z) 所在地图格是否是黑格 */
  isDark(x: number, z: number): boolean {
    const col = Math.floor((x - this.x0) / MAP_CELL);
    const row = Math.floor((z - this.z0) / MAP_CELL);
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    const key = row * this.cols + col;
    if (this.walkableSet.has(key)) return this.darkSet.has(key);
    if (this.moonCells.has(key)) return false;
    // 不可走格（如粮窖内）退回按该格中心距亮灯 > DARK_REACH 判
    const cx = this.x0 + (col + 0.5) * MAP_CELL;
    const cz = this.z0 + (row + 0.5) * MAP_CELL;
    const r2 = DARK_REACH * DARK_REACH;
    for (const l of this.lamps) {
      if (!l.lit) continue;
      const dx = cx - l.x, dz = cz - l.z;
      if (dx * dx + dz * dz <= r2 + 1e-6) return false;
    }
    return true;
  }

  heroInDark(x: number, z: number): boolean {
    return this.isDark(x, z);
  }

  /** 每帧刷新每个敌人身上的 f.mem.inDark 标记（本轮仅供状态记录与美术线读取，AI 行为不读它） */
  updateFoes(foes: readonly { pos: { x: number; z: number }; mem: Record<string, any> }[]): void {
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i];
      f.mem.inDark = this.isDark(f.pos.x, f.pos.z);
    }
  }
}
