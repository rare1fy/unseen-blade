// 出口（浪人篇 docs/ronin/DESIGN.md §3.3）：一张场景可以要几条「去路」。每条去路是一条通道矩形，从战斗区边缘一直通到舞台外；
// 通道并进构图的走道（layout.path），所以地点照走道的画法铺路，所有道具组都按走道检查给它让开；压到通道的插槽这一张不用。
//   left / right：侧路，在敌人站位后面一点的高度横穿两翼，通向舞台外；
//   back：构图自己的参道 / 小径的后端（通向地标那一侧），不另开通道。
// 路牌（道標）和走过去的路线点由 exitInfo 给出，选路时（present/ronin/route.ts）用。
import { PLAY, SX, SZ } from '../scenes/props';
import type { Layout, Rect } from './types';
import type { FixedPlan } from './roomShape';
import { drawnExits } from './roomMaps';

export type ExitId = 'left' | 'right' | 'back';
/** the side road's band (z), behind the enemy line — 2.2 m wide, its centre through SZ on the 2x stage (act-19) */
const side = () => { const c = SZ(-4.6); return { z0: c - 1.1, z1: c + 1.1, out: SX(13.5) }; };

export interface ExitInfo {
  id: ExitId;
  /** the road, from the battle floor's edge to beyond the stage */
  lane: Rect;
  /** where the hero walks: from the battle floor along the road out of the stage (m, x / z) */
  walk: Array<[number, number]>;
  /** the signpost: its foot (m) and the direction it faces (yaw, radians; 0 = +z, toward the camera) */
  sign: { x: number; z: number; yaw: number };
  /** which way the road leaves (unit x / z) */
  dir: [number, number];
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
/** the back exit: the end of the layout's path that reaches deepest */
function backOf(l: Layout): ExitInfo {
  const p = l.path.slice().sort((a, b) => a.z0 - b.z0)[0], cx = (p.x0 + p.x1) / 2, z = Math.min(p.z0, PLAY.z0 - 1.2);
  return { id: 'back', lane: { x0: p.x0, x1: p.x1, z0: p.z0, z1: PLAY.z0 }, walk: [[cx, PLAY.z0 + 0.6], [cx, z + 0.4], [cx, z - 2.2]], sign: { x: cx + (p.x1 - p.x0) / 2 + 1.6, z: PLAY.z0 - 0.6, yaw: 0 }, dir: [0, -1] };
}
/** 11-18 定死的屋子: a way out at a drawn map's E — a road 2.8 m wide from the floor's edge out past the stage */
function drawnOf(id: ExitId, e: { side: ExitId; x: number; z: number }): ExitInfo {
  if (e.side === 'back') {
    const z = PLAY.z0;
    return { id, lane: { x0: e.x - 1.4, x1: e.x + 1.4, z0: z - 12, z1: z }, walk: [[e.x, z + 0.6], [e.x, z - 0.8], [e.x, z - 3.4]], sign: { x: e.x + 3.0, z: z - 0.6, yaw: 0 }, dir: [0, -1] };
  }
  const s = e.side === 'left' ? -1 : 1, edge = e.x;
  const lane = s < 0 ? { x0: edge - 12, x1: edge, z0: e.z - 1.4, z1: e.z + 1.4 } : { x0: edge, x1: edge + 12, z0: e.z - 1.4, z1: e.z + 1.4 };
  return { id, lane, walk: [[edge - s * 0.8, e.z], [edge + s * 1.2, e.z], [edge + s * 9, e.z]], sign: { x: edge + s * 1.9, z: e.z - 1.9, yaw: 0 }, dir: [s, 0] };
}
export function exitInfo(l: Layout, id: ExitId): ExitInfo {
  const dr = l.drawn?.[id]; if (dr) return drawnOf(id, dr);
  if (id === 'back') return backOf(l);
  const SIDE = side(), s = id === 'left' ? -1 : 1, edge = s < 0 ? PLAY.x0 : PLAY.x1, zc = (SIDE.z0 + SIDE.z1) / 2;
  const lane = s < 0 ? { x0: -SIDE.out, x1: edge, z0: SIDE.z0, z1: SIDE.z1 } : { x0: edge, x1: SIDE.out, z0: SIDE.z0, z1: SIDE.z1 };
  return { id, lane, walk: [[edge - s * 0.8, zc + 1.2], [edge + s * 1.2, zc], [s * (SIDE.out - 1.0), zc]], sign: { x: edge + s * 1.9, z: SIDE.z0 - 0.5, yaw: 0 }, dir: [s, 0] };
}
/** a layout with these exits cut in: side roads join the path (paved by the locale, kept free by the walk check), slots they cross go */
export function withExits(l: Layout, ids: ExitId[], fixed?: FixedPlan): Layout {
  // 11-18 定死的屋子: the ways out are the map's own (its E marks), every one a road of its own
  if (fixed) { const drawn = drawnExits(fixed, ids), d: Layout = { ...l, drawn }; return withLanes(d, ids.filter(i => drawn[i]).map(i => exitInfo(d, i).lane)); }
  return withLanes(l, ids.filter(i => i !== 'back').map(i => exitInfo(l, i).lane));
}
function withLanes(l: Layout, lanes: Rect[]): Layout {
  if (!lanes.length) return l;
  const lm = l.landmark && lanes.some(r => overlaps(r, {
    x0: l.landmark!.x - l.landmark!.w / 2 - 0.8,
    x1: l.landmark!.x + l.landmark!.w / 2 + 0.8,
    z0: l.landmark!.z - l.landmark!.d / 2 - 0.8,
    z1: l.landmark!.z + l.landmark!.d / 2 + 0.8,
  })) ? null : l.landmark;
  return { ...l, landmark: lm, path: [...l.path, ...lanes], slots: l.slots.filter(s => !lanes.some(r => overlaps(r, { x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - s.d / 2, z1: s.z + s.d / 2 }))) };
}
