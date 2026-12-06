// 室内图纯数据换算（4A / 4C / 4E）：把 RoomMap.indoor 的格子坐标换成世界坐标，
// 供拼装器（assemble.ts）、室内壳（indoorShell.ts）、黑格（darkness.ts）与美术线室内光照档共用。
import type { Rect } from './types';
import type { IndoorDef, IndoorLampPlan, IndoorOpeningPlan, IndoorPlan, IndoorVentPlan } from './roomShape';

/** 室内吊灯默认挂高（米，位于 3.5 m 剖口之下） */
export const INDOOR_LAMP_Y = 3.0;
/** 室内黑格半径（米，与美术线光池对齐） */
export const INDOOR_DARK_REACH = 7.5;
/** 屋顶气窗尺寸（米）：约 1.3 × 0.9 米 */
export const INDOOR_VENT_W = 1.3;
export const INDOOR_VENT_D = 0.9;
/** 粮面沉降深度（米，5 个 7 cm 体素格） */
export const GRAIN_SURFACE_Y = -0.35;
/** 固定月光行进方向（月亮在北边）：(-0.12, -0.80, +0.58) */
export const INDOOR_MOON_DIR: readonly [number, number, number] = [-0.12, -0.80, 0.58];
const MOON_STEP_X = -INDOOR_MOON_DIR[0] / -INDOOR_MOON_DIR[1]; // +0.15
const MOON_STEP_Z = -INDOOR_MOON_DIR[2] / -INDOOR_MOON_DIR[1]; // -0.725

/**
 * 由地面/粮面上的光斑中心 (px, pz) 与屋顶两坡参数反算北坡气窗的中心高度与矩形。
 * 屋脊东西向（ridgeAxis === 'x'）：屋脊在 zc = (box.z0 + box.z1)/2，坡度 slope = (ridge - eaves) / halfSpan。
 * 设口子比表面高 H 米，则 vz = pz - 0.725 * H、vx = px + 0.15 * H，且 y_roof(vz) = surfaceY + H。
 */
export function computeIndoorVent(
  px: number,
  pz: number,
  box: Rect,
  eaves: number,
  ridge: number,
  ridgeAxis: 'x' | 'z',
  surfaceY = GRAIN_SURFACE_Y,
): IndoorVentPlan {
  let H: number;
  if (ridgeAxis === 'x') {
    const zc = (box.z0 + box.z1) * 0.5;
    const halfSpan = Math.max(0.5, (box.z1 - box.z0) * 0.5);
    const slope = Math.max(0, (ridge - eaves) / halfSpan);
    // y_roof(vz) = ridge - slope * (zc - vz) = surfaceY + H, vz = pz - 0.725 * H
    H = (ridge - surfaceY - slope * (zc - pz)) / (1 + Math.abs(MOON_STEP_Z) * slope);
  } else {
    const xc = (box.x0 + box.x1) * 0.5;
    const halfSpan = Math.max(0.5, (box.x1 - box.x0) * 0.5);
    const slope = Math.max(0, (ridge - eaves) / halfSpan);
    H = (ridge - surfaceY - slope * Math.abs(xc - px)) / (1 + Math.abs(MOON_STEP_X) * slope);
  }
  const y = surfaceY + H;
  const vx = px + MOON_STEP_X * H;
  const vz = pz + MOON_STEP_Z * H;
  const hw = INDOOR_VENT_W * 0.5;
  const hd = INDOOR_VENT_D * 0.5;
  return {
    patch: [+px.toFixed(3), +pz.toFixed(3)],
    x0: +(vx - hw).toFixed(3),
    x1: +(vx + hw).toFixed(3),
    z0: +(vz - hd).toFixed(3),
    z1: +(vz + hd).toFixed(3),
    y: +y.toFixed(3),
  };
}

/** 把 RoomMap.indoor 换算为世界坐标的 IndoorPlan */
export function buildIndoorPlan(
  def: IndoorDef,
  box: Rect,
  mapCell: number,
  enter: [number, number],
  exits: Array<{ side: 'left' | 'right' | 'back'; x: number; z: number }>,
  lampMarks: Array<{ x: number; z: number }>,
  pitKind?: string,
): IndoorPlan {
  const eaves = def.eaves ?? 3.5;
  const ridge = def.ridge ?? 7.5;
  const ridgeAxis = def.ridgeAxis ?? 'x';
  const surfaceY = pitKind === 'grain' ? GRAIN_SURFACE_Y : 0;
  const vents: IndoorVentPlan[] = (def.vents ?? []).map(([col, row]) => {
    const px = box.x0 + col * mapCell;
    const pz = box.z0 + row * mapCell;
    return computeIndoorVent(px, pz, box, eaves, ridge, ridgeAxis, surfaceY);
  });
  const lamps: IndoorLampPlan[] = lampMarks.map(m => ({
    x: +m.x.toFixed(3),
    y: INDOOR_LAMP_Y,
    z: +m.z.toFixed(3),
    reach: INDOOR_DARK_REACH,
  }));
  const openings: IndoorOpeningPlan[] = [
    // 南门（入口，剖到 2.38 m，背着月亮无直射月光）
    {
      side: 'south',
      x0: +(enter[0] - 1.3).toFixed(3),
      x1: +(enter[0] + 1.3).toFixed(3),
      h: 2.38,
      moon: false,
    },
  ];
  for (const e of exits) {
    if (e.side === 'back') {
      openings.push({
        side: 'north',
        x0: +(e.x - 1.4).toFixed(3),
        x1: +(e.x + 1.4).toFixed(3),
        h: 2.4,
        moon: true,
      });
    } else if (e.side === 'left') {
      openings.push({
        side: 'west',
        z0: +(e.z - 1.4).toFixed(3),
        z1: +(e.z + 1.4).toFixed(3),
        h: 2.4,
        moon: false,
      });
    } else {
      openings.push({
        side: 'east',
        z0: +(e.z - 1.4).toFixed(3),
        z1: +(e.z + 1.4).toFixed(3),
        h: 2.4,
        moon: false,
      });
    }
  }
  return {
    eaves,
    ridge,
    ridgeAxis,
    ...(def.roofRows != null ? { roofRows: def.roofRows } : {}),
    vents,
    look: def.look,
    lamps,
    openings,
  };
}
