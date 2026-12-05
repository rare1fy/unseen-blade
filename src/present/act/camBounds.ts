// T4 场景观感（12-05）：战斗镜头的注视点最南能到哪。
// 南墙 2.38 米高（act-235），镜头从南往北俯视约 34°：墙顶在画面上的位置等于墙后 3.5 米处的地面，墙的南面和墙外的地再往下排。
// 原来的下限是 PLAY.z1 − 3.2（注视点离南墙 3.2 米）——她一出生就站在南门里 3 米，画面下面四成五是南墙和墙外，夜里是一片黑。
// 现在：注视点离南墙至少 KEEP 米（默认 6.8，墙顶落到画面七成处，再往下基本被底部操作栏盖住），北边敌人来的方向多露出一截；
// 人走到这条线以南 4.4 米开外（贴着南墙、入场走廊）时线跟着人往南让，人的脚不低于画面七成。
// 南墙的位置：画好的屋子取最南的一整排地面（只有一两格宽的门洞不算），方院就是 PLAY.z1。
import { FLOOR, type FloorGrid } from '../asm/roomShape';
import { GRID } from '../scenes/props';

/** keep：注视点离南墙至少几米（调试 `__dh.camSouth(3.2)` 可以回到原来的下限对比）；hero：贴南墙时注视点至少留在人北面几米，防止南墙压进画面下三分之一 */
export const CAM_SOUTH = { keep: 7.0, hero: 6.4 };

const edge = new WeakMap<FloorGrid, number>();
/** 门洞最宽两格图（3.92 米 = 8 小格）；一排里地面少于这么多就当它是门洞，不是屋子的南沿 */
const DOOR_CELLS = 12;
/** 这间屋南墙内沿的 z（米）：最南的一整排地面的南沿；找不到返回 +∞ */
export function southFloorEdge(g: FloorGrid): number {
  let z = edge.get(g); if (z != null) return z;
  let jMax = -1;
  for (let j = g.nz - 1; j >= 0 && jMax < 0; j--) {
    let n = 0;
    for (let i = 0; i < g.nx; i++) if (g.kind(i, j) === FLOOR) n++;
    if (n >= DOOR_CELLS) jMax = j;
  }
  z = jMax < 0 ? Infinity : g.z0 + (jMax + 1) * GRID;
  edge.set(g, z); return z;
}
/** 注视点的南界 */
export function camSouthLimit(g: FloorGrid | null, playZ1: number, heroZ: number): number {
  const wall = g ? Math.min(playZ1, southFloorEdge(g)) : playZ1;
  return Math.max(wall - CAM_SOUTH.keep, Math.min(heroZ - CAM_SOUTH.hero, playZ1 - 3.2));
}
