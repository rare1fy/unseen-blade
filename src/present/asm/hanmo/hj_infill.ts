// 黄巾残村两处地点（残村、麦田）的「实地」（11-18 屋子形态）：
// 建筑结构原则（真村落逻辑、无围墙套小房、无双墙死巷、镜头边缘大建筑延伸出镜）：
//  1) 大块实地：直接以真实尺度的白灰木构正堂/酒肆替换 shapeBuild 的泥墙围框，屋面直接临街并向场地外缘延伸出镜（镜头只见局部，确立宏大比例）；
//  2) 窄条隔墙（1格宽 #）：清除双墙夹沟，统一砌成单道完整建筑体（草顶偏棚、低矮夯土麦场墙、火烧断垣或实心门墩），彻底消灭空心鞋盒与死巷；
//  3) 十字街按四象限区分功能与高低层次：西北大户粮仓正堂（高大青灰瓦顶+内凹木檐货棚）→ 东北村口酒肆哨所（敞开木廊+挂旗酒坛）→
//     西南低矮晒谷囤场（矮夯土墙+成排金麦捆，与大屋形成强烈高低反差）→ 东南火烧残院（半塌焦黑民居+断垣余烬）。
import type { Ctx } from '../../scenes/stage';
import { M } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { loc } from '../../scenes/k_village';
import { oak } from '../../scenes/flora';
import { LEAF_BY } from '../season';
import type { Locale, Place, Rect, SeasonId } from '../types';
import type { PlatformRect, RampRect, ShapePlan } from '../roomShape';
import { HV, jar, frame, roof, earth, zhiling, stain, smoke } from './hj_village_kit';
import { banner } from './hj_village_props';
import { HC, cropOf, wheatBed, frame as fframe, thatch } from './hj_field_kit';
import { ridgeBeaconTower, ridgeNwCampInfill } from './hj_ridge_set';
import { millHouseInfill } from './hj_mill_set';
import { LANDMARKS as FIELD_LANDMARKS } from './hj_field_lm';
import { HC as TC, hanRoof, column as tColumn, tileHeap, beamDown, banner as tBanner, fireBowl, stele as tStele, up as tUp } from './hj_temple_kit';

const night = (p: Place) => p.lamp > 0.3;
type InfillArg = Parameters<NonNullable<Locale['infill']>>[1];
type Sides = { n: boolean; s: boolean; w: boolean; e: boolean };

/** Detect whether another `#` solid rect directly touches each edge of `q` (prevents stepped roof collisions). */
function adjSolid(q: Rect, solids?: Rect[]): Sides {
  const eps = 0.25;
  const out: Sides = { n: false, s: false, w: false, e: false };
  if (!solids) return out;
  for (const o of solids) {
    if (o === q) continue;
    const ox = o.x0 < q.x1 - 0.1 && o.x1 > q.x0 + 0.1;
    const oz = o.z0 < q.z1 - 0.1 && o.z1 > q.z0 + 0.1;
    if (ox && Math.abs(o.z1 - q.z0) < eps) out.n = true;
    if (ox && Math.abs(o.z0 - q.z1) < eps) out.s = true;
    if (oz && Math.abs(o.x1 - q.x0) < eps) out.w = true;
    if (oz && Math.abs(o.x0 - q.x1) < eps) out.e = true;
  }
  return out;
}

/** Detect whether an exit gate sits right beside an edge of `q` (prevents roofs/extensions overwriting open gateFrames). */
function adjExit(q: Rect, exits?: Array<{ side: 'left' | 'right' | 'back'; x: number; z: number }>): Sides {
  const out: Sides = { n: false, s: false, w: false, e: false };
  if (!exits) return out;
  const pad = 2.6;
  for (const ex of exits) {
    if (ex.side === 'back' && Math.abs(q.z0 - ex.z) < 2.2) {
      if (ex.x < q.x0 && q.x0 - ex.x < pad) out.w = true;
      if (ex.x > q.x1 && ex.x - q.x1 < pad) out.e = true;
    } else if (ex.side === 'left' && Math.abs(q.x0 - ex.x) < 2.2) {
      if (ex.z < q.z0 && q.z0 - ex.z < pad) out.n = true;
      if (ex.z > q.z1 && ex.z - q.z1 < pad) out.s = true;
    } else if (ex.side === 'right' && Math.abs(q.x1 - ex.x) < 2.2) {
      if (ex.z < q.z0 && q.z0 - ex.z < pad) out.n = true;
      if (ex.z > q.z1 && ex.z - q.z1 < pad) out.s = true;
    }
  }
  return out;
}

/** Detect which edge(s) of `q` directly border a water/ditch pit in `shape.pits`. */
function adjPit(q: Rect, pits?: Array<Rect & { kind: string }>): Sides {
  const eps = 0.25;
  const out: Sides = { n: false, s: false, w: false, e: false };
  if (!pits) return out;
  for (const p of pits) {
    const ox = p.x0 < q.x1 - 0.1 && p.x1 > q.x0 + 0.1;
    const oz = p.z0 < q.z1 - 0.1 && p.z1 > q.z0 + 0.1;
    if (ox && Math.abs(p.z1 - q.z0) < eps) out.n = true;
    if (ox && Math.abs(p.z0 - q.z1) < eps) out.s = true;
    if (oz && Math.abs(p.x1 - q.x0) < eps) out.w = true;
    if (oz && Math.abs(p.x0 - q.x1) < eps) out.e = true;
  }
  return out;
}

/** Camera-side south zone check: any block touching or within 4.2 m of the south edge must stay strictly low (y <= 15). */
const isSouthEdge = (q: Rect, front: boolean, box?: Rect) => !front || (!!box && q.z1 >= box.z1 - 4.2);

/** warm aged lime-plaster, weathered buff sandstone & neutral charcoal-clay tile palette (matching 02-environments.png & 04-combat-ui.png) */
export const PL = {
  wall: 0xc8b99c, wallS: 0xb5a689, wallD: 0x97886d,
  stone: 0x9c8e78, stoneD: 0x7e725e, stoneL: 0xb4a68e,
  cap: 0xb6a78c, capD: 0x8e7f67, capL: 0xcabca2,
  tile: 0x4b4849, tileD: 0x343233, tileL: 0x625f60, tileR: 0x3e3c3d,
};

let curExits: Array<{ side: string; x: number; z: number }> | undefined;

/** Clear shapeBuild's perimeter mud/brick walls inside a # rect PLUS any 1-2 cell overhanging coping/pilaster rim left floating at y = 33..74 */
function clearShapeWalls(w: Ctx['w'], q: Rect, wc: number, dc: number, _adj?: Sides, _ex?: Sides) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  w.box(X0, 0, Z0, X0 + wc - 1, 74, Z0 + dc - 1, null);
  const nearExit = (wx: number, wz: number) => !!curExits?.some(e => Math.hypot((wx + 0.5) * CELL - e.x, (wz + 0.5) * CELL - e.z) < 2.2);
  // strip orphaned 1-2 cell wall-coping overhang around the entire perimeter + corners (never touches gate lintels or supported walls/buildings!)
  const trimRim = (wx: number, wz: number) => {
    if (nearExit(wx, wz)) return;
    if (w.has(wx, 20, wz) || w.has(wx, 28, wz) || w.has(wx, 32, wz) || w.has(wx, 44, wz)) return;
    for (let y = 33; y <= 74; y++) w.set(wx, y, wz, null);
  };
  for (const off of [1, 2]) {
    for (let x = -2; x <= wc + 1; x++) { trimRim(X0 + x, Z0 - off); trimRim(X0 + x, Z0 + dc - 1 + off); }
    for (let z = -2; z <= dc + 1; z++) { trimRim(X0 - off, Z0 + z); trimRim(X0 + wc - 1 + off, Z0 + z); }
  }
}

/** Warm neutral charcoal-clay Han tile roof (zero cool slate-blue cast, 100% supported tiers, never floating) */
export function hallTileRoof(B: ReturnType<typeof frame>, x0: number, x1: number, z0: number, z1: number, y: number, tiers: 2 | 3 = 3, th = 4) {
  const D = z1 - z0 + 1, ins = tiers >= 3 ? [0, 0.2, 0.34] : [0, 0.28];
  // 四面收山，边垄与出挑檐角连成一体。沿用原来每层的承重点和脊高，供上层望楼落脚。
  const hip = Math.min(6, Math.floor((x1 - x0) / 12));
  let top = y, left = x0, right = x1;
  for (let i = 0; i < tiers; i++) {
    const k = Math.round(D * ins[i]), a = z0 + k, b = z1 - k, ya = y + i * th, yb = ya + th - 1;
    left = x0 + i * hip; right = x1 - i * hip;
    B(left, ya, a, right, yb, b, PL.tile);
    for (const z of [a, b]) {
      B(left, ya, z, right, ya, z, PL.tileD);
      for (const x of [left, right - 3]) {
        const end = z === a ? a + 4 : b - 4;
        B(x, yb, z, x + 3, yb + 1, end, PL.tileR);
        B(x, yb + 2, z, x + 3, yb + 2, z, PL.tileL);
      }
    }
    for (const x of [left, right - 1]) B(x, ya, a, x + 1, yb, b, PL.tileD);
    for (let x = left + 4; x <= right - 4; x += 4) {
      B(x, yb, a, x, yb, b, PL.tileL);
      B(x, ya + 1, a, x, ya + 1, a, PL.tileL);
      B(x, ya + 1, b, x, ya + 1, b, PL.tileL);
    }
    top = yb;
  }
  const zc = Math.round((z0 + z1) / 2);
  B(left, top + 1, zc - 2, right, top + 3, zc + 2, PL.tileR);
  B(left, top + 3, zc - 1, right, top + 3, zc + 1, PL.tileL);
  for (const e of [left, right - 3]) B(e, top + 1, zc - 2, e + 3, top + 5, zc + 2, PL.tileR);
  return top + 5;
}

/** upright bound golden wheat sheaves (matching 04-combat-ui.png) */
function sheafRow(B: ReturnType<typeof frame>, x0: number, x1: number, zc: number, y0 = 0) {
  for (let x = x0; x + 8 <= x1; x += 10) {
    const h = 11 + ((Math.abs(x) * 3) % 3);
    B(x, y0, zc - 4, x + 7, y0 + h, zc + 4, HV.straw);
    B(x, y0, zc - 4, x + 7, y0 + 1, zc + 4, HV.strawD);
    B(x, y0 + h, zc - 4, x + 7, y0 + h, zc + 4, HV.strawL);
    B(x + 1, y0 + h + 1, zc - 3, x + 6, y0 + h + 1, zc + 3, HV.strawL);
    B(x, y0 + 4, zc - 4, x + 7, y0 + 4, zc + 4, HV.rope);
    B(x, y0 + h - 3, zc - 4, x + 7, y0 + h - 3, zc + 4, HV.rope);
  }
}

/** 市楼外翼下层的鼓棚，向南开三间。鼓面朝街，柱脚内收，台阶不越过原屋基。 */
function marketStage(B: ReturnType<typeof frame>, cx: number, z: number) {
  const F: ReturnType<typeof frame> = (x0, y0, z0, x1, y1, z1, col, glow) =>
    B(cx + x0, y0, z + z0, cx + x1, y1, z + z1, col, glow);
  F(-34, 1, -17, 34, 4, -2, PL.stoneD);
  F(-34, 5, -17, 34, 5, -2, HV.woodL);
  F(-12, 1, -1, 12, 2, 0, PL.stone);
  F(-34, 6, -17, 34, 32, -17, HV.dark);
  for (let x = -32; x <= 32; x += 4) F(x, 7, -16, x, 29, -16, HV.woodD);
  for (const x of [-32, -15, 15, 32]) {
    F(x - 2, 6, -5, x + 2, 8, -1, PL.stoneL);
    F(x - 1, 9, -4, x + 1, 28, -2, HV.red);
    F(x - 2, 26, -5, x + 2, 28, -1, HV.woodL);
    F(x - 1, 29, -17, x + 1, 30, 0, HV.post);
  }
  F(-34, 28, -4, 34, 31, 0, HV.redD);
  F(-34, 31, -17, 34, 34, 0, HV.woodD);
  F(-34, 32, 0, 34, 32, 0, HV.ochre);
  // 两侧黄帷留出中间的鼓架，鼓皮退入朱漆鼓圈一格。
  for (const s of [-1, 1]) {
    F(s * 30, 14, -4, s * 17, 27, -3, HV.yellowD);
    F(s * 27, 11, -2, s * 22, 27, -2, HV.yellow);
    F(s * 27, 11, -2, s * 22, 12, -2, HV.hemp);
    F(s * 11, 6, -12, s * 9, 20, -7, HV.woodL);
    F(s * 11, 16, -11, s * 7, 18, -8, HV.iron);
  }
  F(-12, 6, -14, 12, 7, -5, HV.woodD);
  F(-8, 12, -14, 8, 22, -5, HV.redD);
  F(-5, 9, -14, 5, 25, -5, HV.red);
  F(-6, 13, -5, 6, 21, -5, HV.hemp);
  F(-4, 11, -5, 4, 23, -5, HV.hemp);
  for (const s of [-1, 1]) {
    F(s * 7, 12, -4, s * 8, 22, -4, HV.red);
    F(-5, 17 + s * 7, -4, 5, 17 + s * 8, -4, HV.red);
  }
  for (const x of [-7, 7]) for (const y of [14, 20]) F(x, y, -5, x, y, -4, HV.ochre);
}

type PorchKind = 'cargo' | 'tavern' | 'stage';

/** recessed open timber cargo lean-to / tavern veranda tucked cleanly INSIDE a # building footprint (zero floor collision intrusion!) */
function frontPorch(
  B: ReturnType<typeof frame>,
  x0: number, x1: number, z0: number, z1: number,
  kind: PorchKind,
  lit: boolean,
  overS = 2,
) {
  if (kind === 'stage') {
    marketStage(B, Math.round((x0 + x1) / 2), z1);
    return;
  }
  const H = 28;
  // stone floor apron under the recessed porch
  B(x0, -1, z0, x1, -1, z1, PL.stoneD);
  B(x0, 0, z0, x1, 0, z1, PL.stone);
  // heavy timber veranda posts along the front street edge (z1 - 1..z1)
  const span = x1 - x0;
  const posts: number[] = [x0 + 1, x1 - 2];
  if (span > 44) posts.push(Math.round((x0 + x1) / 2));
  else if (span > 30) posts.push(Math.round(x0 + span * 0.5));
  for (const px of posts) {
    B(px - 1, 0, z1 - 2, px + 2, 2, z1, PL.stoneD);
    B(px - 1, 2, z1 - 2, px + 2, 2, z1, PL.stoneL);
    B(px, 3, z1 - 1, px + 1, H, z1, HV.post);
  }
  // front eave tie-beam & sloped warm timber awning roof
  B(x0, H - 1, z1 - 2, x1, H, z1, HV.woodD);
  const awS = Math.min(2, overS);
  B(x0, H + 1, z0, x1, H + 2, z1 + awS, HV.wood);
  B(x0, H + 2, z0, x1, H + 2, z1 + awS, HV.woodL);
  for (let x = x0 + 2; x <= x1 - 2; x += 5) B(x, H + 2, z0, x, H + 2, z1 + awS, HV.woodD);
  // interior functional storytelling under the awning
  const zBack = z0 + 2, zMid = Math.round((z0 + z1) / 2);
  if (kind === 'cargo') {
    // stacked wooden grain crates, hemp sacks, small leaning broom/handcart, and standing golden wheat sheaves (04-combat-ui.png!)
    if (span >= 28) {
      B(x0 + 4, 1, zBack, x0 + 13, 8, zBack + 7, HV.wood);
      B(x0 + 4, 8, zBack, x0 + 13, 8, zBack + 7, HV.woodL);
      B(x0 + 4, 4, zBack, x0 + 13, 4, zBack + 7, HV.woodD);
      B(x0 + 15, 1, zBack + 1, x0 + 24, 6, zBack + 7, HV.hemp);
      B(x0 + 16, 7, zBack + 2, x0 + 23, 10, zBack + 6, HV.hempD);
      if (x1 - (x0 + 28) >= 10) sheafRow(B, x0 + 28, x1 - 3, zMid, 1);
      // stone corner wheel-guard bollard (护墙石墩) right at the porch corner post
      B(x1 - 4, 1, z1 - 3, x1 - 1, 5, z1, PL.stone);
      B(x1 - 4, 5, z1 - 3, x1 - 1, 5, z1, PL.stoneL);
    } else {
      B(x0 + 3, 1, zBack, x0 + 11, 7, zBack + 6, HV.wood);
      B(x0 + 13, 1, zBack, Math.min(x1 - 3, x0 + 21), 5, zBack + 6, HV.hemp);
    }
  } else {
    // roadside tavern veranda: wooden serving counter, wine jars, wooden customer bench, protruding wine-flag pole, warm dusk lantern
    const mid = Math.round((x0 + x1) / 2);
    // wooden counter & bowls + stacked wine jars
    B(x0 + 6, 1, zBack, Math.min(mid - 6, x0 + 28), 7, zBack + 5, HV.wood);
    B(x0 + 5, 8, zBack - 1, Math.min(mid - 5, x0 + 29), 8, zBack + 6, HV.woodL);
    for (let bx = x0 + 9; bx <= Math.min(mid - 9, x0 + 24); bx += 7) B(bx, 9, zBack + 1, bx + 2, 10, zBack + 3, HV.greyL);
    // lived-in low wooden bench in front of the counter (inside the recessed veranda, zero floor collision!)
    B(x0 + 8, 1, z1 - 5, Math.min(mid - 8, x0 + 26), 1, z1 - 3, HV.woodD);
    B(x0 + 10, 1, z1 - 5, x0 + 11, 4, z1 - 3, HV.post);
    B(Math.min(mid - 10, x0 + 24), 1, z1 - 5, Math.min(mid - 9, x0 + 25), 4, z1 - 3, HV.post);
    B(x0 + 8, 5, z1 - 6, Math.min(mid - 8, x0 + 26), 5, z1 - 2, HV.woodL);
    for (let jx = mid + 6; jx <= x1 - 8; jx += 9) {
      jar(B, jx, zBack + 3, jx % 2 === 0 ? 1 : 0, true, { lid: true });
    }
    // hanging indigo tavern cloth (酒幌) anchored via timber cross-rod to the eave beam + tall projecting signboard pole + stone bollard
    B(x0 + 4, H - 1, z1, x0 + 12, H, z1 + 1, HV.woodD);
    B(x0 + 5, H - 9, z1 + 1, x0 + 11, H - 2, z1 + 1, HV.indigo);
    B(x0 + 5, H - 11, z1 + 1, x0 + 8, H - 10, z1 + 1, HV.indigoL);
    B(x0 + 1, H - 3, z1, x0 + 2, H + 12, z1 + 1, HV.post);
    B(x0 + 2, H + 10, z1, x0 + 14, H + 11, z1 + 1, HV.woodD);
    B(x0 + 7, H + 2, z1 + 1, x0 + 13, H + 9, z1 + 1, HV.indigo);
    B(x0 + 9, H + 4, z1 + 1, x0 + 11, H + 7, z1 + 1, HV.hemp);
    B(x0 + 3, 1, z1 - 3, x0 + 6, 5, z1, PL.stone);
    B(x0 + 3, 5, z1 - 3, x0 + 6, 5, z1, PL.stoneL);
    if (lit) {
      B(mid - 1, H - 6, z1 - 1, mid + 1, H - 2, z1 + 1, 0xe8a852, 1);
      B(mid - 1, H - 1, z1 - 1, mid + 1, H - 1, z1 + 1, HV.woodD);
    }
  }
}

/** 临街山墙向屋里退 13 格，露出两间相连的晒坊。框原点为街沿，全部构件落在原屋基内。 */
function dryingBay(B: ReturnType<typeof frame>, H: number, grain: boolean, lit: boolean) {
  const beam = Math.min(32, H - 4);
  B(-17, 5, -12, 17, beam, 0, null);
  B(-17, 5, -12, 17, 5, 0, HV.woodL);
  for (let z = -11; z <= 0; z += 4) B(-17, 5, z, 17, 5, z, HV.wood);
  B(-17, 6, -12, 17, beam, -12, HV.woodD);
  for (const x of [-9, 9]) {
    B(x - 6, 14, -12, x + 6, 25, -12, lit ? HV.glow : HV.dark, lit ? 1 : 0);
    for (let dx = -4; dx <= 4; dx += 4) B(x + dx, 14, -11, x + dx, 25, -11, HV.post);
    B(x - 7, 18, -11, x + 7, 19, -11, HV.post);
  }
  for (const x of [-16, 0, 16]) {
    B(x - 1, 6, -4, x + 1, 8, -1, PL.stoneD);
    B(x - 1, 9, -3, x, beam, -2, HV.post);
    B(x - 2, beam - 4, -4, x + 2, beam - 3, -1, HV.wood);
    B(x - 1, beam - 2, -12, x + 1, beam - 1, 0, HV.woodD);
  }
  // 两踏苇席披檐，沿街能看到草绳压住苇席的收边。
  B(-18, beam - 2, -2, 18, beam, 0, HV.woodD);
  B(-18, beam, -6, 18, beam + 1, 0, HV.th);
  B(-18, beam + 2, -12, 18, beam + 3, -5, HV.thL);
  for (let x = -16; x <= 16; x += 8) {
    B(x, beam, 0, x, beam + 1, -5, HV.bind);
    B(x, beam + 2, -5, x, beam + 3, -12, HV.bind);
  }
  if (grain) {
    sheafRow(B, -14, -3, -6, 6);
    B(3, 6, -10, 13, 12, -2, HV.wood);
    B(3, 10, -2, 13, 10, -2, HV.iron);
    B(4, 13, -9, 12, 14, -3, HV.strawL);
    B(6, 15, -8, 10, 16, -4, HV.straw);
  } else {
    B(-14, 6, -10, 13, 10, -3, HV.wood);
    B(-14, 11, -10, 13, 11, -2, HV.woodL);
    for (const [x, col] of [[-9, HV.indigo], [0, HV.hemp], [7, HV.ochre]]) {
      B(x - 3, 12, -9, x + 3, 14, -4, col);
      B(x, 12, -9, x, 14, -4, HV.rope);
    }
  }
  // 扎绳挂在横枋下，长短不同的布匹让内外两排木柱之间保留透空。
  for (const [x, len, col] of [[-12, 8, HV.yellow], [-6, 5, HV.yellowD], [9, grain ? 5 : 12, grain ? HV.hemp : HV.indigo]]) {
    B(x - 2, beam - 2 - len, -1, x + 2, beam - 3, -1, col);
    B(x - 2, beam - 3 - len, -1, x + 1, beam - 3 - len, -1, HV.hempD);
  }
}

interface HallOpts {
  /** extensions BEYOND the # rect in cells (negative for W/N, positive for E/S) so grand halls bleed naturally off-camera! */
  extW?: number; extE?: number; extN?: number; extS?: number;
  /** roof overhang per side (set to 0 whenever another # block or exit gate touches that edge!) */
  overW?: number; overE?: number; overN?: number; overS?: number;
  adj?: Sides; ex?: Sides; exits?: Array<{ side: string; x: number; z: number }>;
  H: number;
  roofKind?: 'tile' | 'thatch';
  tiers: 2 | 3;
  th?: number;
  porch?: { kind: PorchKind; x0: number; x1: number; depth: number };
  lit?: boolean;
  burnt?: 0 | 1;
  yellowBanner?: 'left' | 'right' | 'none';
}

/** Full-scale whitewashed lime-plaster & dark-timber Han hall replacing the # block directly (no enclosing mud wall cage!) */
function hanHall(c: Ctx, q: Rect, wc: number, dc: number, o: HallOpts) {
  const w = c.w, B = frame(w, q.x0, q.z0);
  const adj = o.adj, ex = o.ex;
  const overW = o.overW ?? (adj?.w || ex?.w ? 0 : 3);
  const overE = o.overE ?? (adj?.e || ex?.e ? 0 : 3);
  const overN = o.overN ?? (adj?.n || ex?.n ? 0 : 3);
  const overS = o.overS ?? (adj?.s || ex?.s ? 0 : 3);
  const x0 = -(adj?.w || ex?.w ? 0 : (o.extW ?? 0)), x1 = wc - 1 + (adj?.e || ex?.e ? 0 : (o.extE ?? 0));
  const z0 = -(adj?.n || ex?.n ? 0 : (o.extN ?? 0)), z1 = dc - 1 + (adj?.s || ex?.s ? 0 : (o.extS ?? 0));
  const H = o.H, t = 4;

  // 1) erase shapeBuild's mud wall cage & any 1-cell overhanging coping rim so the building facade stands directly on the street!
  clearShapeWalls(w, q, wc, dc, adj, ex);
  // ground base under the full extended footprint (zero floating cells!)
  B(x0 - (overW > 0 ? 4 : 0), -1, z0 - (overN > 0 ? 4 : 0), x1 + (overE > 0 ? 4 : 0), -1, z1 + (overS > 0 ? 4 : 0), HV.earthD);

  // if there is a recessed front porch, pull that section of the front wall back by porch.depth (staying 100% inside #!)
  const porch = o.porch;
  const wallZ1 = (x: number) => (porch && x >= porch.x0 && x <= porch.x1 ? dc - 1 - porch.depth : z1);

  // 2) warm weathered sandstone plinth (y = 0..4)
  B(x0, 0, z0, x1, 3, z1, PL.stone);
  B(x0, 0, z0, x1, 0, z1, PL.stoneD);
  B(x0, 4, z0, x1, 4, z1, PL.stoneL);
  if (porch) B(porch.x0, 1, dc - porch.depth, porch.x1, 4, dc - 1, null);

  // 3) main hall whitewashed lime-plaster shell (y = 5..H)
  const mainZ1 = porch ? dc - 1 - porch.depth : z1;
  // full core back to mainZ1
  B(x0, 5, z0, x1, H, mainZ1, PL.wall);
  B(x0, 5, z0, x1, 7, mainZ1, PL.wallD);
  // hollow interior slightly only if burnt so fallen roof reveals ash & beams
  if (o.burnt === 1) {
    B(x0 + t, 5, z0 + t, x1 - t, H, mainZ1 - t, null);
    B(x0 + t, 4, z0 + t, x1 - t, 4, mainZ1 - t, HV.ash);
  }
  // if porch only covers part of the front width (e.g. NW Granary SE cargo bay), extend the non-porch front wing flush to z1!
  if (porch) {
    if (porch.x0 > x0 + 4) {
      B(x0, 5, mainZ1, porch.x0 - 1, H, z1, PL.wall);
      B(x0, 5, mainZ1, porch.x0 - 1, 7, z1, PL.wallD);
    }
    if (porch.x1 < x1 - 4) {
      B(porch.x1 + 1, 5, mainZ1, x1, H, z1, PL.wall);
      B(porch.x1 + 1, 5, mainZ1, x1, 7, z1, PL.wallD);
    }
  }

  // 4) dark-brown structural timber framing (corner columns, bay posts every ~34 cells, horizontal eave & mid beams)
  const colStep = 34;
  for (let x = x0; x <= x1; x += colStep) {
    const px = Math.min(x, x1 - 2), fz = wallZ1(px);
    B(px, 4, fz - 2, px + 2, H, fz, HV.post);
    B(px, 4, z0, px + 2, H, z0 + 2, HV.post);
  }
  // corner & porch-shoulder posts
  for (const px of [x0, x1 - 2, ...(porch ? [Math.max(x0, porch.x0 - 3), Math.min(x1 - 2, porch.x1 + 1)] : [])]) {
    const fz = wallZ1(px);
    B(px, 4, fz - 2, px + 2, H, fz, HV.post);
    B(px, 4, z0, px + 2, H, z0 + 2, HV.post);
  }
  // side street-facing timber posts along west/east gables
  for (const sx of [x0, x1 - 2]) {
    for (let z = z0 + 24; z <= z1 - 12; z += 30) B(sx, 4, z, sx + 2, H, z + 2, HV.post);
  }
  // horizontal timber eave beam & lower sill band along street faces
  B(x0, H - 2, mainZ1 - 2, x1, H, mainZ1, HV.woodD);
  if (porch) {
    if (porch.x0 > x0 + 4) B(x0, H - 2, z1 - 2, porch.x0 - 1, H, z1, HV.woodD);
    if (porch.x1 < x1 - 2) B(porch.x1 + 1, H - 2, z1 - 2, x1, H, z1, HV.woodD);
  }
  B(x0, H - 2, z0, x0 + 2, H, z1, HV.woodD);
  B(x1 - 2, H - 2, z0, x1, H, z1, HV.woodD);

  // 4b) Two-storey articulation (腰檐 + 二层木格气窗) when hall rises tall (H >= 46)
  if (H >= 46) {
    const midY = 31;
    const mW = Math.min(1, overW), mE = Math.min(1, overE), mS = Math.min(2, overS);
    B(x0 - mW, midY, mainZ1 - 1, x1 + mE, midY + 1, mainZ1 + mS, HV.woodD);
    B(x0 - mW, midY + 2, mainZ1, x1 + mE, midY + 2, mainZ1 + (overS > 0 ? 3 : 0), o.roofKind === 'thatch' ? HV.th : PL.tile);
    B(x0 - Math.min(2, overW), midY, z0, x0 + 1, midY + 2, z1, HV.woodD);
    B(x1 - 1, midY, z0, x1 + Math.min(2, overE), midY + 2, z1, HV.woodD);
    for (let ux = 14; ux <= wc - 14; ux += 26) {
      const uz = wallZ1(ux);
      zhiling(B, ux, midY + 5, Math.min(H - 4, midY + 12), uz, 3, o.lit && !o.burnt ? HV.glow : HV.dark, o.lit && !o.burnt ? 1 : 0, 5);
    }
  }

  // 5) front facade doorway & lattice windows (human-scale 1.96m doorway so hero walks cleanly beneath lintel!)
  const lit = !!o.lit && !o.burnt;
  const doorX = porch ? Math.round((porch.x0 + porch.x1) / 2) : Math.round(wc * 0.5);
  const doorZ = porch ? mainZ1 : z1;
  // heavy plank doorway
  B(doorX - 7, 5, doorZ - 3, doorX + 7, 28, doorZ, null);
  B(doorX - 7, 5, doorZ - 4, doorX + 7, 28, doorZ - 4, lit ? HV.glow : HV.dark, lit ? 1 : 0);
  for (const s of [-1, 1]) B(doorX + s * 8, 5, doorZ - 2, doorX + s * 8 + (s > 0 ? 1 : -1), 29, doorZ + (overS > 0 || porch ? 1 : 0), HV.post);
  B(doorX - 10, 29, doorZ - 2, doorX + 10, 31, doorZ + (overS > 0 || porch ? 1 : 0), HV.woodD);
  // one wooden door leaf half-closed
  B(doorX - 6, 5, doorZ - 1, doorX - 1, 28, doorZ - 1, HV.wood);
  for (const y of [10, 18, 25]) B(doorX - 6, y, doorZ - 1, doorX - 1, y, doorZ - 1, HV.woodD);
  // wooden lattice windows on visible bays (inside 0..wc-1)
  const winSpots = [Math.round(wc * 0.22), Math.round(wc * 0.52), Math.round(wc * 0.80)].filter(wx => Math.abs(wx - doorX) > 18 && wx > 10 && wx < wc - 10);
  for (const wx of winSpots) {
    const wz = wallZ1(wx);
    zhiling(B, wx, 13, 22, wz, 3, lit ? HV.glow : HV.dark, lit ? 1 : 0, 5);
  }

  // 6) monumental overhanging roof (neutral charcoal-clay tile for grand halls, warm weathered thatch for tavern/secondary halls)
  const roofZ1 = porch && porch.x0 <= 2 && porch.x1 >= wc - 3 ? mainZ1 + Math.min(3, Math.max(1, overS)) : z1 + overS;
  const rTop = o.roofKind === 'thatch'
    ? roof(B, x0 - overW, x1 + overE, z0 - overN, roofZ1, H + 1, 'thatch', { tiers: o.tiers, th: o.th ?? 4 })
    : hallTileRoof(B, x0 - overW, x1 + overE, z0 - overN, roofZ1, H + 1, o.tiers, o.th ?? 4);

  // 7) recessed porch awning & props (cargo lean-to or tavern veranda)
  if (porch) {
    frontPorch(B, porch.x0, porch.x1, dc - porch.depth, dc - 1, porch.kind, lit, Math.min(2, overS));
  }
  // 选面向街心的山墙，门廊、前后转角和出口全部让开。纵深够长的排屋再加一间染坊。
  const west = !!o.extW && !adj?.e && !ex?.e;
  const east = !!o.extE && !adj?.w && !ex?.w;
  const bayDepth = dc - (porch?.depth ?? 0);
  if (!o.burnt && !o.extS && (west || east) && wc >= 28 && H >= 34 && bayDepth >= 40) {
    const streetX = M(q.x0) + (west ? wc - 1 : 0);
    const centers = bayDepth >= 94 ? [25, bayDepth - 26] : [Math.floor(bayDepth / 2)];
    centers.forEach((z, i) => dryingBay(loc(w, streetX, M(q.z0) + z, west ? 1 : 3), H, i === 0 ? west : !west, lit));
  }

  // 8) burnt half-collapsed treatment (for SE burned cottage)
  if (o.burnt === 1) {
    const cutX = Math.round(wc * 0.48);
    // carve away the west half of the roof & upper wall to reveal charred rafters, soot, & fallen rubble!
    B(x0 - 4, H + 1, z0 - 4, cutX, rTop + 4, roofZ1 + 2, null);
    B(x0, H - 10, z0, cutX - 6, H, z1, null);
    stain(w, M(q.x0), M(q.z0), 0, cutX + 1, H + 1, z0 - 4, cutX + 4, rTop + 2, roofZ1 + 2, HV.charL);
    stain(w, M(q.x0), M(q.z0), 0, x0, 12, z0, cutX + 2, H, z1, HV.soot);
    // exposed charred rafters spanning the open ruin
    for (let rx = x0 + 6; rx <= cutX - 2; rx += 9) B(rx, H - 10, z0 + 2, rx + 1, H - 9, z1 - 2, HV.char);
    // fallen charred beam & dark tile/plaster rubble inside the collapsed bay
    B(x0 + 6, 5, Math.round(dc * 0.45), cutX - 4, 7, Math.round(dc * 0.45) + 3, HV.char);
    B(x0 + 8, 5, 8, x0 + 22, 9, 18, PL.tileD);
    B(x0 + 10, 10, 10, x0 + 18, 11, 15, HV.ashL);
    smoke(c, [q.x0 + 2.2, 2.2, q.z0 + 1.8], { rate: 1.5, col: 0x625d58 });
  }

  // 9) optional Yellow Turban vertical banner accent at a visible street corner
  if (o.yellowBanner === 'left') banner(B, 6, dc - 4, H + 12, 9, 18);
  else if (o.yellowBanner === 'right') banner(B, wc - 8, dc - 4, H + 12, 9, 18);
}

/** Unified single-structure treatment for 1-cell-thick # strips (COMPLETELY eliminates double parallel walls & dead trenches!) */
function thinWallStructure(
  w: Ctx['w'], q: Rect, B: ReturnType<typeof frame>,
  wc: number, dc: number,
  kind: 'shed' | 'lowFarm' | 'burnedRuin' | 'solidPier',
  alongX: boolean,
  p: Place,
  adj?: Sides, ex?: Sides,
) {
  // first wipe shapeBuild's double parallel walls & overhanging coping rim cleanly
  clearShapeWalls(w, q, wc, dc, adj, ex);
  B(0, -1, 0, wc - 1, -1, dc - 1, HV.earthD);

  if (kind === 'shed' && alongX) {
    // Covered granary lean-to / thatched corridor wall: full 2.38m headroom (H = 34) so characters walk comfortably beneath eave!
    const H = 34;
    B(0, 0, 0, wc - 1, 2, 7, PL.stone);
    earth(B, 0, 3, 1, wc - 1, H, 6);
    // front timber posts facing the street
    for (let x = 2; x <= wc - 4; x += 26) {
      B(x, 0, dc - 4, x + 2, 2, dc - 2, PL.stoneD);
      B(x, 3, dc - 4, x + 2, H - 1, dc - 2, HV.post);
    }
    B(wc - 4, 0, dc - 4, wc - 2, 2, dc - 2, PL.stoneD);
    B(wc - 4, 3, dc - 4, wc - 2, H - 1, dc - 2, HV.post);
    B(0, H - 1, dc - 4, wc - 1, H, dc - 2, HV.woodD);
    // continuous warm thatched shed roof spanning cleanly over the full strip (strictly clamped against neighboring blocks/exits!)
    roof(B, adj?.w || ex?.w ? 0 : -1, adj?.e || ex?.e ? wc - 1 : wc, adj?.n || ex?.n ? 0 : -1, adj?.s || ex?.s ? dc - 1 : dc, H + 1, 'thatch', { tiers: 2, th: 3 });
    // sheltered grain crates & hemp sacks tucked cleanly inside
    for (let x = 8; x + 16 < wc - 4; x += 28) {
      B(x, 0, 9, x + 9, 7, 17, HV.wood);
      B(x, 7, 9, x + 9, 7, 17, HV.woodL);
      B(x + 11, 0, 10, x + 18, 5, 17, HV.hemp);
      B(x + 12, 6, 11, x + 17, 9, 16, HV.hempD);
    }
    return;
  }

  if (kind === 'lowFarm' && alongX) {
    // Low rustic farmyard wall (only 1.4m tall!) + stacked golden wheat sheaves on its inner shoulder -> dramatic low-profile contrast!
    const H = 19;
    B(0, 0, 2, wc - 1, 2, 10, PL.stone);
    B(0, 0, 2, wc - 1, 0, 10, PL.stoneD);
    earth(B, 0, 3, 3, wc - 1, H, 9);
    // warm buff sandstone coping blocks with a natural weathered break in the middle
    const br0 = Math.round(wc * 0.42), br1 = Math.round(wc * 0.62);
    B(0, H + 1, 2, wc - 1, H + 2, 10, PL.cap);
    B(0, H + 2, 3, wc - 1, H + 2, 9, PL.capL);
    for (let x = 8; x < wc - 4; x += 12) B(x, H + 1, 2, x, H + 2, 10, PL.capD);
    B(br0, H - 4, 2, br1, H + 2, 10, null);
    B(br0, H - 5, 3, br1, H - 5, 9, HV.earthL);
    // tight row of standing golden wheat sheaves, loose masonry stones & leaning cartwheel nestled along the low wall
    sheafRow(B, 4, wc - 18, dc - 8, 0);
    // weathered stone cluster & broken cartwheel tucked at the east end of the farm wall
    B(wc - 14, 0, dc - 10, wc - 6, 4, dc - 3, PL.stoneD);
    B(wc - 12, 5, dc - 9, wc - 8, 6, dc - 5, PL.stoneL);
    B(wc - 16, 0, dc - 6, wc - 15, 9, dc - 4, HV.woodD);
    B(wc - 17, 2, dc - 6, wc - 14, 7, dc - 4, HV.wood);
    // short timber fence posts at the west & east ends
    B(1, 0, dc - 5, 3, 14, dc - 3, HV.post);
    B(wc - 4, 0, dc - 5, wc - 2, 14, dc - 3, HV.post);
    return;
  }

  if (kind === 'burnedRuin' && alongX) {
    // Half-collapsed burned rammed-earth ruin wall: ONE thick soot-stained wall stepping down into rubble & charred beams
    const z0 = 9, z1 = 18;
    B(0, 0, z0 - 1, wc - 1, 2, z1 + 1, PL.stoneD);
    for (let x = 0; x < wc; x++) {
      const seg = Math.floor(x / 18);
      const h = seg === 0 ? 28 : seg === 1 ? 20 : seg === 2 ? 12 : seg === 3 ? 22 : 16;
      B(x, 3, z0, x, h, z1, seg % 2 === 1 ? HV.soot : HV.earth);
      if (h >= 24) B(x, h + 1, z0 - 1, x, h + 2, z1 + 1, PL.capD);
      else B(x, h, z0, x, h, z1, HV.earthL);
    }
    // fallen charred beam & grey broken tiles spilling across the ruin shoulder
    B(Math.round(wc * 0.25), 0, 2, Math.round(wc * 0.62), 3, 7, HV.char);
    B(Math.round(wc * 0.45), 0, z1 + 2, Math.round(wc * 0.72), 4, dc - 2, HV.earthD);
    B(Math.round(wc * 0.50), 5, z1 + 3, Math.round(wc * 0.64), 6, dc - 4, PL.tileD);
    return;
  }

  // solidPier (or vertical/compact 1-cell divider wall): ONE unified solid rammed-earth wall/pier taller than a person (2.0..2.4m)!
  const H = p.rnd(9) < 0.35 ? 28 : 34;
  if (alongX) {
    const z0 = Math.max(2, Math.floor(dc / 2) - 5), z1 = Math.min(dc - 3, z0 + 10);
    B(0, 0, z0 - 1, wc - 1, 2, z1 + 1, PL.stone);
    earth(B, 0, 3, z0, wc - 1, H, z1);
    B(0, H + 1, z0 - 1, wc - 1, H + 2, z1 + 1, PL.cap);
    B(0, H + 2, z0, wc - 1, H + 2, z1, PL.capL);
    for (let x = 8; x < wc - 4; x += 12) B(x, H + 1, z0 - 1, x, H + 2, z1 + 1, PL.capD);
  } else {
    const x0 = Math.max(2, Math.floor(wc / 2) - 5), x1 = Math.min(wc - 3, x0 + 10);
    const lowH = dc > 32 && p.rnd(8) < 0.5 ? 26 : H;
    B(x0 - 1, 0, 0, x1 + 1, 2, dc - 1, PL.stone);
    earth(B, x0, 3, 0, x1, lowH, dc - 1);
    B(x0 - 1, lowH + 1, 0, x1 + 1, lowH + 2, dc - 1, PL.cap);
    B(x0, lowH + 2, 0, x1, lowH + 2, dc - 1, PL.capL);
    for (let z = 8; z < dc - 4; z += 12) B(x0 - 1, lowH + 1, z, x1 + 1, lowH + 2, z, PL.capD);
    // tuck a straw bundle or jar cleanly on the wider shoulder if vertical strip is long enough
    if (dc >= 32) {
      B(x1 + 2, 0, 6, Math.min(wc - 2, x1 + 9), 10, 14, HV.straw);
      B(x1 + 2, 4, 6, Math.min(wc - 2, x1 + 9), 4, 14, HV.rope);
      B(x1 + 2, 10, 6, Math.min(wc - 2, x1 + 9), 10, 14, HV.strawL);
    }
  }
}

/** Camera-safe south-edge village foreground masonry (strictly y <= 15 = 1.05 m, ZERO combat camera occlusion!). */
function southVillageBlock(
  c: Ctx, q: Rect, B: ReturnType<typeof frame>, wc: number, dc: number,
  o: { touchesW: boolean; touchesE: boolean; touchesS: boolean; burnt: boolean; adj: Sides; ex: Sides },
) {
  const w = c.w;
  clearShapeWalls(w, q, wc, dc, o.adj, o.ex);
  const extW = o.touchesW && !o.adj.w && !o.ex.w ? 28 : 0;
  const extE = o.touchesE && !o.adj.e && !o.ex.e ? 28 : 0;
  const extS = o.touchesS && !o.adj.s && !o.ex.s ? 18 : 0;
  const x0 = -extW, x1 = wc - 1 + extE, z0 = 0, z1 = dc - 1 + extS;
  B(x0, -1, z0, x1, -1, z1, HV.earthD);

  // Compact vertical 1-cell south stub wall (e.g. crossroads SW divider)
  if (wc < 36 && dc >= wc) {
    const wx0 = Math.max(1, Math.floor(wc / 2) - 5), wx1 = Math.min(wc - 2, wx0 + 9);
    B(wx0 - 1, 0, 0, wx1 + 1, 2, z1, PL.stone);
    earth(B, wx0, 3, 0, wx1, 12, z1);
    B(wx0 - 1, 13, 0, wx1 + 1, 14, z1, PL.cap);
    B(wx0, 14, 0, wx1, 14, z1, PL.capL);
    return;
  }

  if (o.burnt) {
    // Low charred burned cottage foundation & collapsed masonry ruin (y <= 15!)
    B(x0, 0, z0, x1, 2, z1, PL.stoneD);
    B(x0 + 2, 3, z0 + 2, x1 - 2, 3, z1 - 2, HV.ash);
    // Low broken soot-stained stone & rammed-earth perimeter stubs (strictly y <= 14)
    B(x0, 3, z0, Math.min(x1, Math.floor(wc * 0.42)), 11, z0 + 5, HV.soot);
    B(Math.floor(wc * 0.56), 3, z0, x1, 13, z0 + 5, HV.earth);
    B(Math.floor(wc * 0.56), 8, z0, x1, 8, z0 + 5, HV.earthS);
    B(Math.floor(wc * 0.56), 14, z0, x1, 14, z0 + 5, PL.capD);
    if (o.touchesE) B(wc - 6, 3, z0, x1, 12, z1, HV.soot);
    else if (o.touchesW) B(x0, 3, z0, 5, 12, z1, HV.soot);
    // Fallen charred timber beams & dark broken roof-tile mounds inside the burned ruin
    if (wc >= 32 && dc >= 26) {
      B(6, 4, Math.floor(dc * 0.42), Math.min(wc - 8, 42), 6, Math.floor(dc * 0.42) + 3, HV.char);
      B(Math.floor(wc * 0.36), 4, 8, Math.min(wc - 6, Math.floor(wc * 0.36) + 18), 8, Math.min(dc - 6, 22), PL.tileD);
      B(Math.floor(wc * 0.36) + 3, 9, 10, Math.min(wc - 9, Math.floor(wc * 0.36) + 15), 11, Math.min(dc - 8, 19), HV.ashL);
      smoke(c, [q.x0 + 2.0, 1.1, q.z0 + 1.4], { rate: 1.2, col: 0x625d58 });
    }
    return;
  }

  // Low weathered village yard enclosure wall (y <= 14) + stacked wheat sheaves / crates / firewood (y <= 13)
  B(x0, 0, z0, x1, 2, z0 + 6, PL.stone);
  B(x0, 0, z0, x1, 0, z0 + 6, PL.stoneD);
  earth(B, x0, 3, z0 + 1, x1, 12, z0 + 5);
  B(x0, 13, z0, x1, 14, z0 + 6, PL.cap);
  B(x0, 14, z0 + 1, x1, 14, z0 + 5, PL.capL);
  if (wc >= 36) {
    const br0 = Math.floor(wc * 0.38), br1 = Math.floor(wc * 0.56);
    B(br0, 9, z0, br1, 14, z0 + 6, null);
    B(br0, 8, z0 + 1, br1, 8, z0 + 5, HV.earthL);
  }
  if (dc >= 28 && wc >= 28) {
    sheafRow(B, 4, Math.min(wc - 4, 48), Math.min(dc - 8, 18), 0);
    if (wc >= 54) {
      B(wc - 20, 0, 10, wc - 10, 7, 18, HV.wood);
      B(wc - 20, 7, 10, wc - 10, 7, 18, HV.woodL);
      B(wc - 19, 8, 11, wc - 11, 11, 17, HV.hemp);
    }
  }
}

/** Village `#` infill: real-scale camera-bleeding Han halls, functional quadrant differentiation, and zero double-wall dead alleys! */
export function villageInfill(c: Ctx, f: InfillArg) {
  curExits = f.shape?.fixed?.exits;
  const { rect: q, p } = f, w = c.w;
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const B = frame(w, q.x0, q.z0), wc = X1 - X0 + 1, dc = Z1 - Z0 + 1;
  const W = q.x1 - q.x0, D = q.z1 - q.z0;
  const box = f.shape?.box;
  const roomId = f.shape?.fixed?.id;
  const adj = adjSolid(q, f.shape?.solid);
  const ex = adjExit(q, f.shape?.fixed?.exits);
  const touchesW = !!box && q.x0 <= box.x0 + 0.15;
  const touchesE = !!box && q.x1 >= box.x1 - 0.15;
  const touchesN = !!box && q.z0 <= box.z0 + 0.15;
  const touchesS = !!box && q.z1 >= box.z1 - 0.15;
  const isSouth = isSouthEdge(q, f.front, box);
  const midZ = box ? (box.z0 + box.z1) / 2 : 0;

  // --- 0) hj_alley bespoke street flanks & watchtower (夹巷两排高屋 + 横巷南侧强制烧毁矮屋基 + 东北三层谯楼不压伏墙三/北出口) ---
  if (roomId === 'hj_alley' && box) {
    // 0a) 横巷南侧那一大片（列 0–8、行 14–20）：强制烧毁矮屋基（严格 <= 15 格 = 1.05 m），绝不随机到高屋
    // 拆成前后两进塌毁民居屋基（黄土碎砖地、焦黑断墙残基、倒伏焦梁、塌瓦堆、低矮门槛石），彻底消除单调大灰板
    if (isSouth && touchesW) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      const extW = !adj.w && !ex.w ? 28 : 0;
      const extS = touchesS && !adj.s && !ex.s ? 18 : 0;
      const x0 = -extW, x1 = wc - 1, z0 = 0, z1 = dc - 1 + extS;
      B(x0, -1, z0, x1, -1, z1, HV.earthD);
      // 暖色旧石台基与压实焦土底面（y = 0..2）
      B(x0, 0, z0, x1, 1, z1, PL.stoneD);
      B(x0, 2, z0, x1, 2, z1, HV.earthD);
      // 烧灼焦土与灰烬分块铺地（大块分进，绝无随机碎点）
      const midX = Math.floor(wc * 0.48), midZ2 = Math.floor(dc * 0.50);
      B(x0 + 4, 3, z0 + 4, midX - 4, 3, midZ2 - 4, HV.ash);
      B(midX + 4, 3, z0 + 4, x1 - 4, 3, midZ2 - 4, HV.earth);
      B(x0 + 4, 3, midZ2 + 4, midX - 4, 3, z1 - 6, HV.earthS);
      B(midX + 4, 3, midZ2 + 4, x1 - 4, 3, z1 - 6, HV.ash);
      // 北沿与东沿（贴着横巷与南巷）：低矮烟熏断墙残垣（严格 y <= 14 = 0.98 m）
      B(x0, 3, z0, Math.floor(wc * 0.36), 11, z0 + 5, HV.soot);
      B(Math.floor(wc * 0.44), 3, z0, Math.floor(wc * 0.78), 13, z0 + 5, HV.earth);
      B(Math.floor(wc * 0.44), 8, z0, Math.floor(wc * 0.78), 8, z0 + 5, HV.earthS);
      B(Math.floor(wc * 0.44), 14, z0, Math.floor(wc * 0.78), 14, z0 + 5, PL.capD);
      B(Math.floor(wc * 0.84), 3, z0, x1, 10, z0 + 5, HV.soot);
      // 东沿（南巷西侧）：有缺口的低矮夯土残墙 + 石基脚（y <= 13）
      B(x1 - 5, 3, z0 + 5, x1, 12, Math.floor(dc * 0.42), HV.earth);
      B(x1 - 5, 13, z0 + 5, x1, 13, Math.floor(dc * 0.42), PL.capD);
      B(x1 - 5, 3, Math.floor(dc * 0.54), x1, 10, z1, HV.soot);
      // 中间两道烧塌院内隔墙残基（y <= 11）
      B(midX - 2, 3, z0 + 5, midX + 2, 10, Math.floor(dc * 0.72), HV.soot);
      B(midX - 2, 11, z0 + 5, midX + 2, 11, Math.floor(dc * 0.42), HV.earthS);
      B(x0 + 6, 3, midZ2 - 2, x1 - 10, 9, midZ2 + 2, HV.earthD);
      B(midX + 6, 3, midZ2 - 2, x1 - 14, 11, midZ2 + 2, HV.soot);
      // 倒伏焦黑屋梁、炭化柱桩（<= 12 格）与塌落瓦砾土堆（<= 11 格）
      B(14, 4, 24, midX - 10, 6, 28, HV.char);
      B(midX + 12, 4, 18, x1 - 16, 6, 22, HV.char);
      B(midX + 18, 4, midZ2 + 16, x1 - 12, 6, midZ2 + 20, HV.char);
      for (const [px, pz, ph] of [[12, 12, 12], [midX - 8, 12, 10], [midX + 10, midZ2 - 8, 12], [x1 - 12, midZ2 + 8, 11]] as const) {
        if (px > 4 && px < wc - 8 && pz > 4 && pz < dc - 8) {
          B(px, 3, pz, px + 3, 4, pz + 3, PL.stoneD);
          B(px + 1, 5, pz + 1, px + 2, ph, pz + 2, HV.char);
          B(px + 1, ph, pz + 1, px + 2, ph, pz + 2, HV.charL);
        }
      }
      // 两处塌瓦土砾堆（y <= 10）
      B(18, 4, midZ2 + 12, 54, 8, Math.min(dc - 8, midZ2 + 36), PL.tileD);
      B(24, 9, midZ2 + 16, 46, 10, Math.min(dc - 12, midZ2 + 30), HV.earthD);
      B(midX + 20, 4, 28, Math.min(wc - 10, midX + 56), 8, Math.min(midZ2 - 6, 52), HV.earthD);
      B(midX + 26, 9, 32, Math.min(wc - 14, midX + 48), 10, Math.min(midZ2 - 10, 46), PL.tileD);
      smoke(c, [q.x0 + W * 0.62, 1.0, q.z0 + D * 0.35], { rate: 1.1, col: 0x625d58 });
      return;
    }
    // 0b) 南巷东侧一排屋（列 14–15，含伏墙一背后的房子与南端东侧屋墙）：高过人、向东出镜，不压伏墙一披檐也不挡镜头
    if (touchesE && q.z0 >= midZ + 1.0) {
      hanHall(c, q, wc, dc, {
        extE: 56, extS: touchesS ? 22 : 0, adj, ex,
        overW: 0, overE: 2, overN: 0, overS: 0,
        H: 38, roofKind: touchesS ? 'tile' : 'thatch', tiers: 2, th: 5,
        lit: false, burnt: 0, yellowBanner: 'none',
      });
      return;
    }
    // 0c) 北巷与横巷西侧一排屋（第 0 列，西出口南北两段）：真房子向西延伸出镜，巷口东面平齐，彻底告别「空地上立一道墙」
    if (touchesW && !touchesS) {
      hanHall(c, q, wc, dc, {
        extW: 58, extN: touchesN ? 48 : 0, adj, ex,
        overW: 2, overE: 0, overN: 0, overS: 0,
        H: 42, roofKind: touchesN ? 'tile' : 'thatch', tiers: 2, th: 5,
        lit: false, burnt: 0, yellowBanner: 'none',
      });
      return;
    }
    // 0d) 东北角三层巷口谯楼（列 5–15、行 0–2）：塔身退到东半部，屋檐西/南归零，绝不压伏墙三披檐、西北屋基或北出口
    if (touchesN && touchesE && W >= 7) {
      hanHall(c, q, wc, dc, {
        extE: 58, extN: 52, adj, ex,
        overW: 0, overS: 0,
        H: 46, roofKind: 'tile', tiers: 2, th: 5,
        lit: true, burnt: 0, yellowBanner: 'none',
      });
      const tB = frame(w, q.x0, q.z0);
      const tx = Math.max(56, Math.min(wc - 36, Math.floor(wc * 0.44)));
      const tz = Math.max(16, Math.min(dc - 24, Math.floor(dc * 0.44)));
      tB(tx - 15, 52, tz - 14, tx + 15, 74, tz + 14, PL.wall);
      for (const a of [-15, 13]) for (const b of [-14, 12]) tB(tx + a, 52, tz + b, tx + a + 2, 76, tz + b + 2, HV.post);
      tB(tx - 18, 75, tz - 17, tx + 18, 77, tz + 17, HV.woodD);
      tB(tx - 10, 78, tz - 10, tx + 10, 88, tz + 10, HV.dark);
      tB(tx - 4, 80, tz + 10, tx + 4, 86, tz + 12, HV.glow, 1);
      hallTileRoof(tB, tx - 21, tx + 21, tz - 20, tz + 20, 89, 2, 4);
      banner(tB, tx - 14, tz + 15, 92, 10, 20);
      return;
    }
    // 0e) 伏墙二东侧、东北屋基北侧的一行长条屋面（列 9–15、行 9）：贴齐北侧高屋、向东延伸，零南檐伸出
    if (touchesE && D < 2.6 && W >= 4.0) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      const x1 = wc - 1 + 52;
      B(0, -1, 0, x1, -1, dc - 1, HV.earthD);
      B(0, 0, 0, x1, 3, dc - 1, PL.stone);
      B(0, 4, 0, x1, 4, dc - 1, PL.stoneL);
      B(0, 5, 0, x1, 38, dc - 1, PL.wall);
      B(0, 5, 0, x1, 7, dc - 1, PL.wallD);
      for (let x = 0; x <= x1 - 2; x += 28) B(x, 4, dc - 3, x + 2, 38, dc - 1, HV.post);
      B(0, 36, dc - 3, x1, 38, dc - 1, HV.woodD);
      hallTileRoof(B, 0, x1, 0, dc - 1, 39, 2, 4);
      return;
    }
    // 0f) 北巷东侧中段两排屋（伏墙三后方 & 伏墙二后方）以及东北屋基东墙：青灰瓦顶大屋，与浅色伏墙草顶披檐拉开层次
    if (touchesE) {
      hanHall(c, q, wc, dc, {
        extE: 56, adj, ex,
        overW: 0, overE: 2, overN: 0, overS: 0,
        H: W >= 10 ? 44 : 38,
        roofKind: 'tile',
        tiers: 2, th: 5,
        lit: false, burnt: 0, yellowBanner: 'none',
      });
      return;
    }
    // 0g) 北巷东南角一格实心柱墩（列 5、行 9，紧贴伏墙二西肩）
    if (W < 2.6 && D < 2.6) {
      thinWallStructure(w, q, B, wc, dc, 'solidPier', true, p, adj, ex);
      return;
    }
  }

  // --- 0) Camera-safety iron law: EVERY south-edge block stays low (y <= 15) so nothing blocks the combat camera! ---
  if (isSouth) {
    const burnt = (roomId === 'crossroads' && touchesE) || (p.rnd(7) < 0.35 && W >= 4 && D >= 3);
    southVillageBlock(c, q, B, wc, dc, { touchesW, touchesE, touchesS, burnt, adj, ex });
    return;
  }

  // --- 1) Crossroads bespoke functional-quadrant architecture (大/中/小层次 + 材质反差 + 镜头外延伸 + 三层望楼地标) ---
  if (roomId === 'crossroads') {
    // NW Primary Anchor: Towering 2-storey Grand Ancestral Granary Hall + 3-storey Timber Watchtower Landmark!
    if (touchesW && touchesN && W >= 8 && D >= 5) {
      // Cols 0..6 border row 3 `#` wall to the south (adj.s === true), while col 7 opens onto the plaza -> tuck cargo porch on open east bay!
      hanHall(c, q, wc, dc, {
        extW: 78, extN: 70, adj, ex, overS: 0,
        H: 54, roofKind: 'tile', tiers: 3, th: 6,
        porch: { kind: 'cargo', x0: Math.max(10, wc - 32), x1: wc - 3, depth: 18 },
        lit: false, burnt: 0, yellowBanner: 'right',
      });
      // Iconic 3-storey Han timber village watchtower (三层木构谯楼/望楼, height ~6.7m = 96 voxels!) rising out of the NW hall corner
      const tx = Math.max(16, wc - 28), tz = Math.max(10, Math.min(dc - 24, Math.floor(dc * 0.34)));
      const tB = frame(w, q.x0, q.z0);
      // 2nd-storey recessed timber shaft rising cleanly from the hall roof (y = 54..74)
      tB(tx - 15, 52, tz - 15, tx + 15, 72, tz + 15, PL.wall);
      for (const a of [-15, 13]) for (const b of [-15, 13]) tB(tx + a, 52, tz + b, tx + a + 2, 74, tz + b + 2, HV.post);
      // lookout timber balcony & railing at y = 73..79
      tB(tx - 18, 73, tz - 18, tx + 18, 74, tz + 18, HV.woodD);
      for (const s of [-18, 18]) {
        tB(tx - 18, 75, tz + s, tx + 18, 78, tz + s, HV.wood);
        tB(tx + s, 75, tz - 18, tx + s, 78, tz + 18, HV.wood);
      }
      // 3rd-storey open watch pavilion posts + warm amber watch-lantern + crowning charcoal-tile hip roof (y = 75..98!)
      for (const a of [-12, 10]) for (const b of [-12, 10]) tB(tx + a, 75, tz + b, tx + a + 2, 87, tz + b + 2, HV.post);
      tB(tx - 10, 75, tz - 10, tx + 10, 86, tz + 10, HV.dark);
      tB(tx - 3, 79, tz + 11, tx + 3, 84, tz + 13, HV.glow, 1);
      hallTileRoof(tB, tx - 21, tx + 21, tz - 21, tz + 21, 88, 3, 4);
      banner(tB, tx + 15, tz + 16, 94, 10, 22);
      return;
    }
    // NE Secondary Anchor: Warm-Thatched Roadside Tavern & Yellow Turban Post (D = 3.92m -> D >= 3.5; porch opens strictly on west open plaza cols 13..15!)
    if (touchesE && touchesN && W >= 8 && D >= 3.5) {
      hanHall(c, q, wc, dc, {
        extE: 78, extN: 64, adj, ex, overS: 0,
        H: 38, roofKind: 'thatch', tiers: 2, th: 6,
        porch: { kind: 'tavern', x0: 4, x1: Math.min(wc - 6, 80), depth: 16 },
        lit: true, burnt: 0, yellowBanner: 'left',
      });
      return;
    }
    // Thin 1-cell horizontal partition walls in crossroads:
    if (D < 2.6 && W >= 4.0) {
      if (touchesW && q.z0 > midZ) {
        thinWallStructure(w, q, B, wc, dc, 'lowFarm', true, p, adj, ex);
      } else if (touchesE && q.z0 > midZ - 1.5) {
        thinWallStructure(w, q, B, wc, dc, 'burnedRuin', true, p, adj, ex);
      } else {
        thinWallStructure(w, q, B, wc, dc, 'shed', true, p, adj, ex);
      }
      return;
    }
    // Short 1-cell piers / vertical dividers
    if (W < 2.6 || D < 2.6) {
      thinWallStructure(w, q, B, wc, dc, 'solidPier', W >= D, p, adj, ex);
      return;
    }
  }

  // --- 1b) Courtyards (三进院): elevate the rear north Ancestral Shrine wall into a towering 2-storey double-eave Clan Shrine Landmark! ---
  if (roomId === 'courtyards' && touchesN && !touchesW && !touchesE && W >= 6 && D < 2.8) {
    clearShapeWalls(w, q, wc, dc, adj, ex);
    // Keep horizontal bounds strictly inside [0..wc-1] and south bound inside [..dc-1] so flanking E gateFrames & south col walls never collide!
    const z0 = -46, z1 = dc - 1;
    const oxW = ex.w || adj.w ? 0 : 2, oxE = ex.e || adj.e ? 0 : 2;
    B(-oxW, -1, z0 - 4, wc - 1 + oxE, -1, z1, HV.earthD);
    B(-oxW, 0, z0, wc - 1 + oxE, 4, z1, PL.stone);
    // 1st-storey red-pillared clan shrine facade + glowing shrine doors
    B(0, 5, z0, wc - 1, 36, z1, PL.wall);
    for (let x = 2; x <= wc - 4; x += 22) B(x, 5, z1 - 2, x + 2, 36, z1, 0x7c3428);
    B(Math.floor(wc / 2) - 10, 5, z1 - 2, Math.floor(wc / 2) + 10, 26, z1, HV.glow, 1);
    B(Math.floor(wc / 2) - 12, 27, z1 - 2, Math.floor(wc / 2) + 12, 29, z1, HV.woodD);
    // 1st-tier heavy skirt eave (腰檐) flush with flanking E gates and south walls
    hallTileRoof(B, -oxW, wc - 1 + oxE, z0 - 4, z1, 37, 2, 4);
    // 2nd-storey upper ancestral hall pavilion + crowning tall charcoal-tile hip roof (y = 45..82!)
    B(10, 45, z0 + 8, wc - 11, 66, z1 - 4, PL.wall);
    for (let x = 12; x <= wc - 14; x += 20) B(x, 45, z1 - 6, x + 2, 66, z1 - 4, 0x7c3428);
    B(Math.floor(wc / 2) - 12, 52, z1 - 5, Math.floor(wc / 2) + 12, 60, z1 - 3, HV.glow, 1);
    hallTileRoof(B, 2, wc - 3, z0 + 2, z1 - 1, 67, 3, 5);
    return;
  }

  // --- 1c) New Region 1 Bespoke Landmarks (hj_granary / hj_market / hj_alley) ---
  // Central 3-storey Grand Clan Granary in hj_granary (W = 5.88m, D = 7.84m -> W >= 5.5 && D >= 5.5!)
  if (roomId === 'hj_granary' && !touchesW && !touchesE && !touchesN && !touchesS && W >= 5.5 && D >= 5.5) {
    hanHall(c, q, wc, dc, {
      adj, ex,
      H: 48, roofKind: 'tile', tiers: 2, th: 5,
      porch: { kind: 'cargo', x0: 10, x1: wc - 11, depth: 15 },
      lit: true, burnt: 0, yellowBanner: 'right',
    });
    const tB = frame(w, q.x0, q.z0);
    const cx = Math.floor(wc * 0.5), cz = Math.floor(dc * 0.44);
    // 2nd-storey recessed granary clerestory + 3rd-storey watch cupola rising to ~6.7m!
    tB(cx - 24, 54, cz - 20, cx + 24, 72, cz + 20, PL.wall);
    for (const ax of [-24, 0, 22]) for (const az of [-20, 18]) tB(cx + ax, 54, cz + az, cx + ax + 2, 74, cz + az + 2, HV.post);
    tB(cx - 8, 60, cz + 19, cx + 8, 67, cz + 21, HV.glow, 1);
    const r2 = hallTileRoof(tB, cx - 30, cx + 30, cz - 26, cz + 26, 73, 2, 4);
    tB(cx - 12, r2 - 2, cz - 10, cx + 12, r2 + 12, cz + 10, HV.post);
    tB(cx - 10, r2 - 2, cz - 8, cx + 10, r2 + 11, cz + 8, PL.wall);
    tB(cx - 4, r2 + 2, cz + 8, cx + 4, r2 + 8, cz + 10, HV.glow, 1);
    hallTileRoof(tB, cx - 17, cx + 17, cz - 15, cz + 15, r2 + 13, 2, 4);
    banner(tB, cx + 22, cz + 18, 78, 10, 22);
    return;
  }
  // 2-storey Market Guild Hall / Opera Stage (残集墟市 · 北侧二层市楼戏台, zero roof clash with stepped south wing!)
  if (roomId === 'hj_market' && touchesN && touchesW && W >= 8) {
    hanHall(c, q, wc, dc, {
      extW: 54, extN: 52, adj, ex, overS: adj.s ? 0 : 3,
      H: 46, roofKind: 'tile', tiers: 3, th: 5,
      porch: adj.s ? undefined : { kind: 'tavern', x0: 8, x1: wc - 8, depth: 18 },
      lit: false, burnt: 0, yellowBanner: 'right',
    });
    const tB = frame(w, q.x0, q.z0);
    const cx = Math.floor(wc * 0.52), cz = Math.max(8, Math.min(dc - 22, Math.floor(dc * 0.34)));
    // 2nd-storey open market drum-stage pavilion + hanging crimson curtains
    tB(cx - 22, 56, cz - 14, cx + 22, 72, cz + 14, PL.wall);
    for (const ax of [-22, -8, 6, 20]) tB(cx + ax, 56, cz + 12, cx + ax + 2, 73, cz + 14, 0x7c3428);
    tB(cx - 18, 57, cz + 14, cx + 18, 61, cz + 15, 0x7c3428);
    hallTileRoof(tB, cx - 28, cx + 28, cz - 20, cz + 20, 73, 2, 4);
    return;
  }
  // Stepped lower NW Market wing directly south of Guild Hall (stays flush north & clears West Exit E to south!)
  if (roomId === 'hj_market' && touchesW && !touchesN && adj.n && W >= 8) {
    hanHall(c, q, wc, dc, {
      extW: 48, adj, ex, overN: 0, overS: adj.s || ex.s ? 0 : 3,
      H: 34, roofKind: 'thatch', tiers: 2, th: 5,
      porch: !adj.s && dc >= 40 ? { kind: 'stage', x0: wc - 90, x1: wc - 22, depth: 18 } : undefined,
      lit: false, burnt: 0, yellowBanner: 'none',
    });
    return;
  }
  // 3-storey Alley Watchtower Gatehouse (曲巷伏道 · 东北三层巷口谯楼)
  if (roomId === 'hj_alley' && touchesN && touchesE && W >= 7) {
    hanHall(c, q, wc, dc, {
      extE: 58, extN: 52, adj, ex,
      H: 46, roofKind: 'tile', tiers: 2, th: 5,
      porch: !adj.s ? { kind: 'cargo', x0: 4, x1: Math.min(wc - 4, 42), depth: 15 } : undefined,
      lit: true, burnt: 0, yellowBanner: 'left',
    });
    const tB = frame(w, q.x0, q.z0);
    const tx = Math.min(wc - 18, 28), tz = Math.max(10, Math.min(dc - 22, Math.floor(dc * 0.42)));
    tB(tx - 15, 52, tz - 14, tx + 15, 74, tz + 14, PL.wall);
    for (const a of [-15, 13]) for (const b of [-14, 12]) tB(tx + a, 52, tz + b, tx + a + 2, 76, tz + b + 2, HV.post);
    tB(tx - 18, 75, tz - 17, tx + 18, 77, tz + 17, HV.woodD);
    tB(tx - 10, 78, tz - 10, tx + 10, 88, tz + 10, HV.dark);
    tB(tx - 4, 80, tz + 10, tx + 4, 86, tz + 12, HV.glow, 1);
    hallTileRoof(tB, tx - 21, tx + 21, tz - 20, tz + 20, 89, 2, 4);
    banner(tB, tx - 14, tz + 15, 92, 10, 20);
    return;
  }

  // --- 2) Generic Village `#` blocks (courtyards, yard_1, random village shapes) ---
  // Narrow 1-cell strips: NEVER leave hollow double parallel walls!
  if (D < 2.6 && W >= 3.2) {
    thinWallStructure(w, q, B, wc, dc, p.rnd(1) < 0.55 ? 'shed' : 'lowFarm', true, p, adj, ex);
    return;
  }
  if (W < 2.6) {
    thinWallStructure(w, q, B, wc, dc, 'solidPier', false, p, adj, ex);
    return;
  }

  // Wide compound/building block: full-scale Han hall bleeding off any touched perimeter edge (respecting adj & exits!)
  const burnt: 0 | 1 = p.rnd(1) < 0.3 ? 1 : 0;
  const big = W >= 8 && D >= 5;
  const tallRear = touchesN || big || p.rnd(5) < 0.55;
  hanHall(c, q, wc, dc, {
    extW: touchesW ? 60 : 0,
    extE: touchesE ? 60 : 0,
    extN: touchesN ? 55 : 0,
    extS: 0,
    adj, ex,
    H: big ? 52 : (tallRear ? 46 : 38),
    roofKind: big || p.rnd(3) < 0.6 ? 'tile' : 'thatch',
    tiers: big || tallRear ? 3 : 2,
    th: big || tallRear ? 6 : 5,
    porch: !adj.s && !ex.s && W >= 6.5 && D >= 4.2 && !burnt ? { kind: 'cargo', x0: Math.max(6, wc - 42), x1: wc - 3, depth: 14 } : undefined,
    lit: night(p) && !burnt,
    burnt,
    yellowBanner: p.rnd(4) < 0.5 ? 'right' : 'none',
  });
  // occasional autumn locust tree tucked outside an outer rear corner
  if (touchesN && !f.back && wc > 55 && p.rnd(6) < 0.5) {
    const L = LEAF_BY[p.season as SeasonId];
    oak(w, touchesW ? q.x0 - 1.4 : q.x1 + 1.4, q.z0 - 1.2, 6.2, { seed: p.seed + 7, bark: 0x4e3e30, dark: 0x30261e, leaf: L[0], leafTop: L[1], low: 0.44, width: 1.0, vines: 0 });
  }
}

/** Camera-safe south-edge field foreground (strictly y <= 15 = 1.05 m: low haystacks, low grain bin plinths, rail fences — NEVER a tall watchtower!). */
function southFieldBlock(
  w: Ctx['w'], q: Rect, wc: number, dc: number,
  o: { touchesW: boolean; touchesE: boolean; adj: Sides; ex: Sides; pits: Sides },
) {
  clearShapeWalls(w, q, wc, dc, o.adj, o.ex);
  const B = frame(w, q.x0, q.z0);
  B(0, -1, 0, wc - 1, -1, dc - 1, HC.earthD);

  // Low wooden split-rail farm fence along north face (y <= 11)
  if (!o.adj.n) {
    for (let x = 2; x <= wc - 3; x += 14) B(x, 0, 1, x + 1, 11, 2, HC.post);
    B(1, 5, 1, wc - 2, 6, 2, HC.wood);
    B(1, 9, 1, wc - 2, 10, 2, HC.woodL);
  }

  // Low stepped golden haystacks & squat clay-bin plinths (strictly y <= 15!)
  if (wc >= 36 && dc >= 24) {
    const spots = wc >= 72 ? [Math.floor(wc * 0.28), Math.floor(wc * 0.70)] : [Math.floor(wc * 0.5)];
    for (const hx of spots) {
      const rx = Math.min(14, Math.floor(wc * 0.22));
      const zA = Math.min(dc - 14, 10), zB = dc - 4;
      B(hx - rx, 0, zA, hx + rx, 9, zB, 0x9e8458);
      B(hx - rx, 4, zA, hx + rx, 4, zB, HV.rope);
      B(hx - rx + 3, 10, zA + 2, hx + rx - 3, 14, zB - 2, 0xaa9062);
      B(hx - rx + 5, 15, zA + 4, hx + rx - 5, 15, zB - 4, 0xb69c6e);
    }
  } else {
    // Narrow south strip: low bound wheat sheaves & stone curb (y <= 12)
    B(0, 0, 1, wc - 1, 2, Math.min(dc - 2, 8), PL.stone);
    earth(B, 0, 3, 2, wc - 1, 10, Math.min(dc - 3, 7));
    B(0, 11, 1, wc - 1, 12, Math.min(dc - 2, 8), PL.cap);
  }
}

/** standing wheat (or millet) on a walled-off part of the field: rows with a furrow between, a ridge round the plot; a watch-shed on a
 *  big one */
export function fieldInfill(c: Ctx, f: InfillArg) {
  curExits = f.shape?.fixed?.exits;
  const { rect: q, p, shape } = f, w = c.w, se = p.season as SeasonId, X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const wc = X1 - X0 + 1, dc = Z1 - Z0 + 1;
  const W = q.x1 - q.x0, D = q.z1 - q.z0;
  const box = shape.box;
  const adj = adjSolid(q, shape.solid);
  const ex = adjExit(q, shape.fixed?.exits);
  const pits = adjPit(q, shape.pits);
  const touchesW = q.x0 <= box.x0 + 0.15, touchesE = q.x1 >= box.x1 - 0.15;
  const touchesN = q.z0 <= box.z0 + 0.15, touchesS = q.z1 >= box.z1 - 0.15;
  const isSouth = isSouthEdge(q, f.front, box);
  // soil under it all, a grass ridge one cell wide round the plot
  for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) w.set(X, -1, Z, X === X0 || X === X1 || Z === Z0 || Z === Z1 ? 0x6a7a38 : HC.soilD);

  // --- Global camera-safety cap for ALL south-edge field blocks (including threshing SE, strictly y <= 15!) ---
  if (isSouth) {
    southFieldBlock(w, q, wc, dc, { touchesW, touchesE, adj, ex, pits });
    return;
  }

  if (shape.fixed?.id === 'threshing') {
    // NE rear block behind the bell-locked loading yard: clear shapeBuild mud cage first, then grand granary + paired bins!
    if (touchesN && touchesE && W >= 7) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      FIELD_LANDMARKS.find(l => l.id === 'liangcang')!.build(c, p);
      return;
    }
    // NW farmstead threshing shed & stacked grain sacks bleeding off-camera West & North!
    if (touchesN && touchesW && W >= 5) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      const B = frame(w, q.x0, q.z0);
      const x0 = -56, x1 = wc - 2, z0 = -46, z1 = dc - 2, H = 42;
      B(x0, -1, z0, x1, -1, z1, HC.earthD);
      B(x0, 0, z0, x1, 3, z1, PL.stone);
      // solid back/west earthen barn wall + open front timber posts facing the threshing floor
      earth(B, x0, 4, z0, x1, H, z0 + 8);
      earth(B, x0, 4, z0, x0 + 8, H, z1);
      for (let x = 2; x <= x1 - 4; x += 24) {
        B(x, 4, z1 - 3, x + 2, H, z1 - 1, HV.post);
      }
      B(x0, H - 2, z1 - 3, x1, H, z1 - 1, HV.woodD);
      roof(B, x0 - 4, x1 + (adj.e || ex.e ? 0 : 3), z0 - 4, z1 + (adj.s || ex.s ? 0 : 3), H + 1, 'thatch', { tiers: 3, th: 5 });
      // sheltered grain sacks, wheat bundles & cart shafts under the open front shed
      for (let sx = 8; sx <= x1 - 16; sx += 18) {
        B(sx, 4, z1 - 16, sx + 11, 10, z1 - 7, 0xc4a264);
        B(sx + 1, 11, z1 - 15, sx + 9, 15, z1 - 8, 0xd4b678);
        B(sx + 3, 7, z1 - 16, sx + 3, 7, z1 - 7, HV.woodD);
      }
      return;
    }
    // SW low farmstead yard wall + huge stepped golden haystacks (matches rows 12-13 W=5.88m, D=3.92m -> D <= 4.5!)
    if (touchesW && q.z0 > (box.z0 + box.z1) * 0.5 && W >= 5 && D <= 4.5) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      const B = frame(w, q.x0, q.z0);
      B(0, -1, 0, wc - 1, -1, dc - 1, HC.earthD);
      // low rammed-earth farmyard wall + twin stepped golden haystacks (well north of south camera edge)
      B(0, 0, 2, wc - 1, 2, 7, PL.stone);
      earth(B, 0, 3, 3, wc - 1, 15, 6);
      B(0, 16, 2, wc - 1, 17, 7, PL.cap);
      for (const hx of [Math.floor(wc * 0.28), Math.floor(wc * 0.72)]) {
        B(hx - 13, 0, 10, hx + 13, 10, dc - 4, 0xc8a448);
        B(hx - 13, 5, 10, hx + 13, 5, dc - 4, HV.rope);
        B(hx - 10, 11, 13, hx + 10, 16, dc - 7, 0xd6b458);
        B(hx - 6, 17, 16, hx + 6, 20, dc - 10, 0xe0c26a);
      }
      return;
    }
  }

  // --- New hj_field bespoke landmarks: hj_mill (NW Flour Granary Barn) & hj_ridge (麦坡烽火营楼) ---
  if (shape.fixed?.id === 'hj_mill' || shape.fixed?.id === 'hj_ridge') {
    // hj_mill NW (12×2 水碓坊：造型放 hj_mill_set.ts)
    if (shape.fixed.id === 'hj_mill' && touchesN && touchesW && W >= 7) {
      millHouseInfill(c, q, wc, dc, () => clearShapeWalls(w, q, wc, dc, adj, ex));
      return;
    }
    // hj_ridge NE: 2B 夯土烽燧（造型放 hj_ridge_set.ts）
    if (shape.fixed.id === 'hj_ridge' && touchesN && touchesE && W >= 6) {
      ridgeBeaconTower(c, q, wc, dc, ex.s, () => clearShapeWalls(w, q, wc, dc, adj, ex));
      return;
    }
    // hj_ridge NW: 2E 黄巾草棚营（第 0 行 0–5 列、第 1 行 0–4 列、第 2 行 0–1 列）
    if (shape.fixed.id === 'hj_ridge' && touchesW && q.z0 < box.z0 + 5.5) {
      ridgeNwCampInfill(c, q, box, wc, dc, () => clearShapeWalls(w, q, wc, dc, adj, ex));
      return;
    }
    // Keep narrow 1-cell walls on hj_ridge / hj_mill clean solid earthen walls instead of hollow double mud cages!
    if (D < 2.6 || W < 2.6) {
      clearShapeWalls(w, q, wc, dc, adj, ex);
      const B = frame(w, q.x0, q.z0);
      B(0, -1, 0, wc - 1, -1, dc - 1, HC.earthD);
      if (W >= D) {
        const z0 = Math.max(1, Math.floor(dc / 2) - 5), z1 = Math.min(dc - 2, z0 + 9);
        B(0, 0, z0 - 1, wc - 1, 3, z1 + 1, PL.stone);
        earth(B, 0, 4, z0, wc - 1, 28, z1);
        B(0, 29, z0 - 1, wc - 1, 30, z1 + 1, PL.cap);
      } else {
        const x0 = Math.max(1, Math.floor(wc / 2) - 5), x1 = Math.min(wc - 2, x0 + 9);
        B(x0 - 1, 0, 0, x1 + 1, 3, dc - 1, PL.stone);
        earth(B, x0, 4, 0, x1, 28, dc - 1);
        B(x0 - 1, 29, 0, x1 + 1, 30, dc - 1, PL.cap);
      }
      return;
    }
  }

  const pal = cropOf(se, p.rnd(1) < 0.4 ? 1 : 0), rowsZ = p.rnd(2) < 0.6, T = 6, H = (se === 'autumn' ? 14 : 13);
  // a big non-south plot gets a watch-shed in the middle of its camera-side half, rows left round it
  const shed = !isSouth && W > 6 && D > 6 ? { x: M((q.x0 + q.x1) / 2), z: M(f.back ? q.z1 - D * 0.3 : (q.z0 + q.z1) / 2) } : null;
  const inShed = (X: number, Z: number) => !!shed && Math.abs(X - shed.x) < 24 && Math.abs(Z - shed.z) < 24;
  if (rowsZ) {
    for (let X = X0 + 2; X + T - 2 <= X1 - 1; X += T) {
      let z = Z0 + 2;
      while (z <= Z1 - 2) { if (inShed(X + 2, z)) { z++; continue; } let e = z; while (e + 1 <= Z1 - 2 && !inShed(X + 2, e + 1)) e++; if (e - z > 4) wheatBed(c, X, z, X + T - 2, e, H, pal, ['+z', X + T > X1 - 2 ? '+x' : '-x']); z = e + 1; }
    }
  } else {
    for (let Z = Z0 + 2; Z + T - 2 <= Z1 - 1; Z += T) {
      let x = X0 + 2;
      while (x <= X1 - 2) { if (inShed(x, Z + 2)) { x++; continue; } let e = x; while (e + 1 <= X1 - 2 && !inShed(e + 1, Z + 2)) e++; if (e - x > 4) wheatBed(c, x, Z, e, Z + T - 2, H, pal, ['+z']); x = e + 1; }
    }
  }
  if (shed) {
    // the field watch-shed on stilts (as the 瓜棚 group): four posts, a board deck, a two-slab thatch, a ladder
    const B = fframe(w, shed.x * CELL, shed.z * CELL);
    for (const a of [-12, 12]) for (const b of [-12, 12]) B(a - 1, -1, b - 1, a + 1, 40, b + 1, HC.post);
    B(-14, 22, -14, 14, 23, 14, HC.plank); for (const u of [-14, 14]) { B(u, 24, -14, u, 28, 14, HC.wood); B(-14, 28, u, 14, 28, u, HC.woodL); }
    thatch(B, -19, 19, -19, 19, 41, [[0, 4], [5, 4]]);
    for (const a of [-4, 4]) B(a, -1, 16, a, 22, 16, HC.wood); for (let y = 3; y <= 21; y += 5) B(-3, y, 16, 3, y, 16, HC.woodL);
    if (night(p)) { B(10, 32, 13, 12, 36, 15, 0xe0a050, 1); c.light([shed.x * CELL + 0.77, 2.4, shed.z * CELL + 1.0], 0xffa050, 1.6 * p.lamp, 5); }
  }
}

/** Coursed grey-brick Han temple wall helper (mortar courses strictly clipped to height, zero floating cells). */
function templeBrickWall(B: ReturnType<typeof frame>, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  B(x0, y0, z0, x1, y1, z1, TC.slab);
  for (let y = y0 + 3; y < y1; y += 4) B(x0, y, z0, x1, y, z1, TC.joint);
  B(x0, y1, z0, x1, y1, z1, TC.tile);
  B(x0, y1, z0, x1, y1, z0, TC.tileD);
  B(x0, y1, z1, x1, y1, z1, TC.tileD);
}

/**
 * Ruined Taoist temple `#` infill (for Region 1 Boss map `hj_boss_temple` & shaped temple rooms):
 * - NW corner: Burnt 2-storey Taoist Bell Tower (焦黑钟楼) with hanging bronze bell & Yellow Turban banner
 * - NE corner: Half-burnt 2-storey Taoist Drum Pavilion (古道观鼓楼) with war drum & smoking eaves
 * - N wing transitions: Collapsed scripture wing (焚塌经阁) with snapped vermilion columns & tile mounds
 * - W/E flanks: Ruined grey-brick & vermilion-pillar courtyard cloisters (青砖红柱残廊), strictly clear of open exits
 * - South-edge blocks (`!front || z1 >= box.z1 - 4.2`): strictly low camera-safe (y <= 15) weathered masonry, incense pedestals & tile rubble!
 */
export function templeInfill(c: Ctx, f: InfillArg) {
  curExits = f.shape?.fixed?.exits;
  const { rect: q, p, shape } = f, w = c.w;
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const wc = X1 - X0 + 1, dc = Z1 - Z0 + 1;
  const W = q.x1 - q.x0, D = q.z1 - q.z0;
  const box = shape.box;
  const adj = adjSolid(q, shape.solid);
  const ex = adjExit(q, shape.fixed?.exits);
  const touchesW = q.x0 <= box.x0 + 0.15, touchesE = q.x1 >= box.x1 - 0.15;
  const touchesN = q.z0 <= box.z0 + 0.15, touchesS = q.z1 >= box.z1 - 0.15;
  const isSouth = isSouthEdge(q, f.front, box);
  const B = frame(w, q.x0, q.z0), U = tUp(B, 4);
  const lit = p.time !== 'day';

  clearShapeWalls(w, q, wc, dc, adj, ex);
  B(0, -1, 0, wc - 1, -1, dc - 1, TC.groundD);

  // 0) Boss temple (`hj_boss_temple`): rising stone-pillar terrace perimeter!
  //    The static terrace keeps ONLY ragged knee-to-waist broken stone/brick wall stubs (y = 0..10 => ~0.70m real voxels along collision line)
  //    so when the terrace rips free and rockets into the thunderclouds in Phase 2, all 4 sides open onto the drifting cloud sea!
  //    (Upper walls & cloister walls live in TempleSetpiece's nearLayer so they shear off cleanly downward during Liftoff!)
  if (shape.fixed?.id === 'hj_boss_temple') {
    const x0 = 0, x1 = wc - 1, z1 = dc - 1;
    // Weathered dark courtyard stone continuation (NO blank pale-grey slab — flagstone seams + dark edge coping!)
    B(x0, -1, 0, x1, -1, z1, 0x5c5448);
    for (let x = x0; x <= x1; x++) {
      for (let z = 0; z <= z1; z++) {
        const isJoint = (x % 14 === 0) || (z % 14 === 0);
        const outerEdge = (touchesW && x < 9) || (touchesE && x > x1 - 9) || (isSouth && z > z1 - 7);
        const col = isJoint ? 0x4c463c : (outerEdge ? 0x5e564a : 0x6c6355);
        B(x, 0, z, x, 0, z, col);
      }
    }

    if (isSouth) {
      // Camera-safe ragged knee-high south parapet stub (y = 1..8 => 0.56m)
      for (let x = 0; x < wc; x++) {
        const seg = Math.floor(x / 7);
        const h = 5 + ((seg * 3 + 1) % 4);
        templeBrickWall(B, x, 1, 1, x, h, Math.min(5, z1));
      }
      return;
    }

    // Ragged sheared knee-to-waist broken grey-brick & stone parapet along the outer west/east cliff edge (y = 1..10)
    const wallX0 = touchesW ? 0 : Math.max(0, wc - 7);
    const wallX1 = touchesW ? Math.min(wc - 1, 6) : wc - 1;
    for (let z = 0; z < dc; z++) {
      const seg = Math.floor(z / 8);
      const gap = (seg % 5 === 2) && (z % 8 >= 2 && z % 8 <= 5);
      const h = gap ? 3 : 6 + ((seg * 5 + (touchesW ? 1 : 3)) % 5);
      templeBrickWall(B, wallX0, 1, z, wallX1, h, z);
    }
    // Weathered stone kerb & sheared cloister column plinth stubs along the inner edge (tells the Phase-1 cloister story!)
    const innerX = touchesW ? Math.max(wallX1 + 2, wc - 5) : Math.min(wallX0 - 2, 4);
    for (let z = 4; z < dc - 4; z += 18) {
      B(innerX - 2, 1, z - 2, innerX + 2, 2, z + 2, TC.stoneD);
      B(innerX - 1, 3, z - 1, innerX + 1, 3, z + 1, HC.char);
    }
    // Corner stone anchor piers at NW/NE shoulders (kept waist-high so Phase 2 clouds & lightning shine over them!)
    if (touchesN) {
      const bx = touchesW ? Math.max(10, wc - 14) : Math.min(wc - 11, 13);
      B(bx - 5, 1, 4, bx + 5, 9, 14, TC.stoneD);
      B(bx - 4, 10, 5, bx + 4, 10, 13, TC.stoneL);
      const f = fireBowl(tUp(B, 11), bx, 9, lit, 4);
      if (lit) c.light([q.x0 + f[0] * CELL, (f[1] + 15) * CELL, q.z0 + f[2] * CELL], 0xff8a30, 1.8 * p.lamp, 8);
    }
    return;
  }

  // 1) Camera-safe South-edge temple ruins (strictly y <= 15 = 1.05 m!)
  if (isSouth) {
    const extW = touchesW && !adj.w && !ex.w ? 24 : 0;
    const extE = touchesE && !adj.e && !ex.e ? 24 : 0;
    const extS = touchesS && !adj.s && !ex.s ? 14 : 0;
    const x0 = -extW, x1 = wc - 1 + extE, z1 = dc - 1 + extS;
    B(x0, -1, 0, x1, -1, z1, TC.groundD);
    // Low weathered brick courtyard plinth wall (y = 0..12) with charcoal tile coping & stepped weathered break
    B(x0, 0, 0, x1, 2, 6, TC.stoneD);
    templeBrickWall(B, x0, 3, 1, x1, 10, 5);
    B(x0, 11, 0, x1, 12, 6, TC.tile);
    B(x0, 11, 0, x1, 11, 0, TC.tileD);
    B(x0, 12, 1, x1, 12, 5, TC.tileL);
    if (wc >= 42) {
      const br0 = Math.floor(wc * 0.36), br1 = Math.floor(wc * 0.56);
      B(br0, 7, 0, br1, 12, 6, null);
      B(br0, 6, 1, br1, 6, 5, TC.stone);
    }
    // Weathered stone incense pedestal & fallen vermilion column drum / tile rubble tucked cleanly behind wall (y <= 15)
    if (dc >= 24 && wc >= 36) {
      const px = touchesW ? Math.max(18, wc - 24) : Math.min(wc - 19, 24);
      const pz = Math.min(dc - 10, 18);
      B(px - 5, 0, pz - 5, px + 5, 3, pz + 5, TC.stoneD);
      B(px - 4, 4, pz - 4, px + 4, 9, pz + 4, TC.stone);
      B(px - 5, 10, pz - 5, px + 5, 11, pz + 5, TC.stoneL);
      B(px - 3, 12, pz - 3, px + 3, 14, pz + 3, TC.bronze);
      B(px - 2, 15, pz - 2, px + 2, 15, pz + 2, lit ? TC.ember : TC.ash, lit ? 1 : 0);
      if (wc >= 64) {
        const rx = touchesW ? Math.floor(wc * 0.32) : Math.floor(wc * 0.68);
        tileHeap(B, rx, Math.min(dc - 8, 22), 11, 7, 2);
        B(rx - 14, 0, 14, rx - 4, 4, 18, TC.redD);
      }
    }
    return;
  }

  // 2) NW Corner: Burnt 2-Storey Taoist Bell Tower (焦黑钟楼, bleeds North & West, flush South against Row 1!)
  if (touchesN && touchesW && W >= 7) {
    const x0 = -52, x1 = wc - 1, z0 = -52, z1 = dc - 1;
    B(x0 - 4, -1, z0 - 4, x1 + 2, -1, z1, TC.groundD);
    B(x0, 0, z0, x1, 4, z1, TC.stoneD);
    B(x0, 4, z0, x1, 4, z1, TC.stoneL);
    // Lower brick tower hall (y = 5..42 = 2.94m tall storey!)
    templeBrickWall(B, x0, 5, z0, x1, 42, z1);
    for (let x = 4; x <= x1 - 4; x += 26) B(x, 5, z1 - 2, x + 2, 42, z1, TC.red);
    B(x1 - 3, 5, z0, x1, 42, z1, TC.redD);
    // Scorched dark arched doorway facing the arena (y = 5..31 -> 2.17m doorway clearance!)
    const dx = Math.max(22, Math.floor(wc * 0.56));
    B(dx - 8, 5, z1 - 3, dx + 8, 31, z1, TC.char);
    B(dx - 9, 32, z1 - 2, dx + 9, 33, z1, TC.woodD);
    // 1st-tier Han tiled skirt eave (strictly z <= z1 when adj.s!)
    const oE = adj.e || ex.e ? 0 : 4, oS = adj.s || ex.s ? 0 : 4;
    hanRoof(B, x0 - 4, x1 + oE, z0 - 4, z1 + oS, 43, [[0, 3], [5, 3]], 1);
    // 2nd-storey open belfry (y = 49..71) centered over the corner silhouette
    const bx = Math.max(20, Math.min(wc - 26, Math.floor(wc * 0.42))), bz = Math.min(z1 - 18, -8);
    B(bx - 22, 49, bz - 22, bx + 22, 51, bz + 22, TC.woodD);
    for (const s of [-22, 22]) {
      B(bx - 22, 52, bz + s, bx + 22, 55, bz + s, TC.redD);
      B(bx + s, 52, bz - 22, bx + s, 55, bz + 22, TC.redD);
    }
    for (const ax of [-20, 18]) for (const az of [-20, 18]) B(bx + ax, 51, bz + az, bx + ax + 2, 71, bz + az + 2, TC.red);
    B(bx - 21, 70, bz - 2, bx + 21, 72, bz + 2, TC.woodD);
    // Hanging ancient bronze bell (古铜钟) suspended cleanly from y = 70 crossbeam
    B(bx - 1, 66, bz - 1, bx + 1, 70, bz + 1, TC.iron);
    B(bx - 5, 61, bz - 5, bx + 5, 65, bz + 5, TC.bronze);
    B(bx - 7, 54, bz - 7, bx + 7, 60, bz + 7, TC.bronzeD);
    B(bx - 7, 57, bz - 7, bx + 7, 57, bz + 7, TC.gilt);
    // Crowning burnt Han hip roof (charred outer west corner + curling smoke)
    hanRoof(B, bx - 28, bx + 28, bz - 28, bz + 28, 72, [[0, 3], [6, 3], [6, 3]], 2, { cut0: true });
    tBanner(B, x1 - 16, x1 - 6, z1, 41, 24, { fu: true });
    smoke(c, [q.x0 + (bx - 20) * CELL, 5.6, q.z0 + bz * CELL], { rate: 1.5, col: 0x5c5854 });
    if (lit) c.light([q.x0 + dx * CELL, 2.7, q.z1 + 0.9], 0xff8a3c, 2.1 * p.lamp, 8);
    return;
  }

  // 3) NE Corner: Half-Burnt 2-Storey Taoist Drum Pavilion (古道观鼓楼, bleeds North & East, flush South!)
  if (touchesN && touchesE && W >= 7) {
    const x0 = 0, x1 = wc - 1 + 52, z0 = -52, z1 = dc - 1;
    B(x0 - 2, -1, z0 - 4, x1 + 4, -1, z1, TC.groundD);
    B(x0, 0, z0, x1, 4, z1, TC.stoneD);
    B(x0, 4, z0, x1, 4, z1, TC.stoneL);
    templeBrickWall(B, x0, 5, z0, x1, 40, z1);
    for (let x = 4; x <= wc - 4; x += 26) B(x, 5, z1 - 2, x + 2, 40, z1, TC.red);
    const oW = adj.w || ex.w ? 0 : 4, oS = adj.s || ex.s ? 0 : 4;
    hanRoof(B, x0 - oW, x1 + 4, z0 - 4, z1 + oS, 41, [[0, 3], [5, 3]], 1);
    // 2nd-storey open drum pavilion (y = 47..68)
    const bx = Math.min(wc - 20, Math.max(26, Math.floor(wc * 0.58))), bz = Math.min(z1 - 18, -8);
    B(bx - 22, 47, bz - 22, bx + 22, 49, bz + 22, TC.woodD);
    for (const ax of [-20, 18]) for (const az of [-20, 18]) B(bx + ax, 49, bz + az, bx + ax + 2, 68, bz + az + 2, TC.red);
    // Great temple war drum on a timber cradle inside the open pavilion
    B(bx - 9, 50, bz - 4, bx + 9, 52, bz + 4, TC.woodD);
    B(bx - 8, 53, bz - 5, bx + 8, 62, bz + 5, TC.red);
    B(bx - 6, 54, bz + 6, bx + 6, 61, bz + 6, TC.hide);
    B(bx - 6, 54, bz - 6, bx + 6, 61, bz - 6, TC.hide);
    B(bx - 2, 56, bz + 6, bx + 2, 59, bz + 6, TC.ink);
    // Half-burnt roof on the west eave
    hanRoof(B, bx - 26, bx + 28, bz - 26, bz + 26, 69, [[0, 3], [6, 3], [6, 3]], 2, { cut0: true });
    tBanner(B, 6, 16, z1, 39, 22, { fu: true });
    smoke(c, [q.x0 + bx * CELL, 5.4, q.z0 + bz * CELL], { rate: 1.4, col: 0x625d58 });
    if (lit) c.light([q.x0 + 24 * CELL, 2.7, q.z1 + 0.9], 0xff8a3c, 2.1 * p.lamp, 8);
    return;
  }

  // 4) Collapsed Scripture Wing & Stepped North-Flank Ruins (rows 1..4 of hj_boss_temple)
  if (!touchesN && q.z0 < box.z0 + 10.5 && (touchesW || touchesE)) {
    const extW = touchesW && !adj.w && !ex.w ? 28 : 0;
    const extE = touchesE && !adj.e && !ex.e ? 28 : 0;
    const x0 = -extW, x1 = wc - 1 + extE;
    B(x0, -1, 0, x1, -1, dc - 1, TC.groundD);
    B(x0, 0, 0, x1, 2, dc - 1, TC.stoneD);
    B(x0, 3, 0, x1, 3, dc - 1, TC.stone);
    if (touchesW) B(wc - 3, 3, 0, wc - 1, 3, dc - 1, TC.stoneL);
    else B(0, 3, 0, 2, 3, dc - 1, TC.stoneL);
    // Perimeter brick backing wall + stepped broken inner wing wall (tall 2.7m intact scale!)
    if (touchesW) {
      templeBrickWall(B, x0, 4, 0, 10, 38, dc - 1);
      templeBrickWall(B, 11, 4, 0, Math.min(wc - 10, 42), 24, 6);
      tColumn(U, wc - 8, Math.floor(dc * 0.5), dc >= 44 ? 28 : 20, { broken: true, char: D < 2.5 });
      if (dc >= 44) {
        tColumn(U, wc - 8, 10, 36);
        B(x0, 41, 0, wc - 4, 42, 24, TC.woodD);
        hanRoof(B, x0, wc - 2, 0, 26, 43, [[0, 3], [5, 3]], 1, { cut1: true, ridge: false });
        fireBowl(U, wc - 18, dc - 12, lit, 5);
      } else {
        tileHeap(U, Math.floor(wc * 0.55), Math.floor(dc * 0.55), 11, 7, 2);
        beamDown(U, 12, Math.min(wc - 6, 46), Math.floor(dc * 0.45));
      }
    } else {
      templeBrickWall(B, wc - 11, 4, 0, x1, 36, dc - 1);
      templeBrickWall(B, Math.max(10, wc - 42), 4, 0, wc - 12, 22, 6);
      tColumn(U, 7, Math.floor(dc * 0.5), dc >= 44 ? 26 : 18, { broken: true, char: true });
      if (dc >= 44) {
        fireBowl(U, 18, dc - 12, lit, 5);
        tileHeap(U, Math.floor(wc * 0.55), 18, 12, 8, 2);
      } else {
        tileHeap(U, Math.floor(wc * 0.45), Math.floor(dc * 0.55), 11, 7, 2);
        beamDown(U, Math.max(6, wc - 46), wc - 12, Math.floor(dc * 0.45));
      }
    }
    return;
  }

  // 5) West & East Courtyard Brick Cloisters (青砖红柱残廊, rows 5..10, flush around open exits!)
  if ((touchesW || touchesE) && W >= 3.0 && W <= 6.2 && D >= 3.5) {
    const isMidSouth = q.z1 > box.z1 - 12.0;
    const extW = touchesW && !adj.w && !ex.w ? 24 : 0;
    const extE = touchesE && !adj.e && !ex.e ? 24 : 0;
    const x0 = -extW, x1 = wc - 1 + extE;
    B(x0, -1, 0, x1, -1, dc - 1, TC.groundD);
    B(x0, 0, 0, x1, 2, dc - 1, TC.stoneD);
    B(x0, 3, 0, x1, 3, dc - 1, TC.stone);
    if (touchesW) B(wc - 3, 3, 0, wc - 1, 3, dc - 1, TC.stoneL);
    else B(0, 3, 0, 2, 3, dc - 1, TC.stoneL);
    if (isMidSouth) {
      // Stepping down smoothly toward camera-safe south blocks (y <= 22)
      if (touchesW) {
        templeBrickWall(B, x0, 4, 0, 12, 20, dc - 1);
        tColumn(U, wc - 8, 12, 14, { broken: true });
        tileHeap(U, Math.floor(wc * 0.52), Math.floor(dc * 0.62), 11, 8, 2);
      } else {
        templeBrickWall(B, wc - 13, 4, 0, x1, 20, dc - 1);
        tColumn(U, 7, 12, 14, { broken: true, char: true });
        tileHeap(U, Math.floor(wc * 0.48), Math.floor(dc * 0.62), 11, 8, 2);
      }
      return;
    }
    // Full ruined brick cloister along west or east edge (3.0m real eave height, strictly flush on N/S when touching adj or exit!)
    const wallX0 = touchesW ? x0 : wc - 10, wallX1 = touchesW ? 9 : x1;
    const colX = touchesW ? wc - 7 : 6;
    const roofN = adj.n || ex.n ? 0 : -2, roofS = adj.s || ex.s ? dc - 1 : dc + 1;
    const breakZ = dc >= 100 ? Math.floor(dc * 0.58) : dc;
    templeBrickWall(B, wallX0, 4, 0, wallX1, 40, breakZ - 1);
    if (breakZ < dc) templeBrickWall(B, wallX0, 4, breakZ, wallX1, 22, dc - 1);
    for (let z = 12; z <= dc - 12; z += 32) {
      const broken = z >= breakZ;
      tColumn(U, colX, z, broken ? 16 : 36, broken ? { broken: true, char: true } : {});
    }
    B(colX - 2, 41, 0, colX + 2, 42, Math.min(dc - 1, breakZ + 4), TC.woodD);
    // Sloped charcoal-tile cloister roof over the intact bay (axis-aligned stepped tiers along X!)
    const rX0 = touchesW ? x0 : 2, rX1 = touchesW ? wc - 3 : x1;
    const rZ1 = Math.min(roofS, breakZ + 4);
    if (rZ1 > roofN + 12) {
      B(rX0, 43, roofN, rX1, 45, rZ1, TC.tile);
      for (let z = roofN + 2; z <= rZ1 - 1; z += 4) B(rX0, 45, z, rX1, 45, z, TC.tileL);
      const midX = touchesW ? rX0 + Math.floor((rX1 - rX0) * 0.55) : rX0 + Math.floor((rX1 - rX0) * 0.45);
      if (touchesW) B(rX0, 46, roofN, midX, 48, rZ1, TC.tileD);
      else B(midX, 46, roofN, rX1, 48, rZ1, TC.tileD);
    }
    if (breakZ < dc) {
      tileHeap(U, Math.floor(wc * 0.5), Math.min(dc - 12, breakZ + 18), 10, 9, 2);
    } else if (dc >= 52) {
      tStele(U, Math.floor(wc * 0.5), Math.floor(dc * 0.5), 'broken');
    }
    return;
  }

  // 6) Generic shaped temple block: ruined Taoist side-hall or solid coursed grey-brick wall (2.3m wall / 2.9m hall!)
  if (W < 2.6 || D < 2.6) {
    if (W >= D) {
      const z0 = Math.max(1, Math.floor(dc / 2) - 4), z1 = Math.min(dc - 2, z0 + 8);
      B(0, 0, z0 - 1, wc - 1, 2, z1 + 1, TC.stoneD);
      templeBrickWall(B, 0, 3, z0, wc - 1, 32, z1);
      B(0, 33, z0 - 1, wc - 1, 34, z1 + 1, TC.tile);
    } else {
      const x0 = Math.max(1, Math.floor(wc / 2) - 4), x1 = Math.min(wc - 2, x0 + 8);
      B(x0 - 1, 0, 0, x1 + 1, 2, dc - 1, TC.stoneD);
      templeBrickWall(B, x0, 3, 0, x1, 32, dc - 1);
      B(x0 - 1, 33, 0, x1 + 1, 34, dc - 1, TC.tile);
    }
    return;
  }
  B(0, 0, 0, wc - 1, 3, dc - 1, TC.stone);
  templeBrickWall(B, 2, 4, 2, wc - 3, 38, 8);
  tColumn(U, 10, dc - 8, 34);
  tColumn(U, wc - 11, dc - 8, 18, { broken: true, char: true });
  B(2, 39, dc - 10, Math.floor(wc * 0.62), 40, dc - 6, TC.woodD);
  hanRoof(B, adj.w || ex.w ? 0 : -2, Math.floor(wc * 0.62), adj.n || ex.n ? 0 : -2, adj.s || ex.s ? dc - 1 : dc + 1, 41, [[0, 3], [5, 3]], 1, { cut1: true });
  tileHeap(U, Math.floor(wc * 0.72), Math.floor(dc * 0.55), 10, 8, 2);
}

type AlleyBoxFn = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null) => void;

/** 曲巷伏道 · 烧塌屋基（西北、东北两块 0.56 m 矮台）：夯土台面 + 靠墙后角烧黑短柱桩（<= 0.5 m），不挡箭不挡路 */
export function alleyPlatform(box: AlleyBoxFn, q: PlatformRect, sp: ShapePlan) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const HP = M(q.h ?? 0.56) - 1; // 7 (0.56 m)
  // 石砌台脚 + 夯土台身（带夯层横缝）
  box(X0, -1, Z0, X1, 1, Z1, PL.stoneD);
  box(X0, 2, Z0, X1, 2, Z1, PL.stone);
  box(X0, 3, Z0, X1, HP - 1, Z1, HV.earth);
  if (HP > 5) box(X0, 5, Z0, X1, 5, Z1, HV.earthS);
  // 夯土台面：外沿两格略深石土收边，中央压实夯土 + 贴墙焦灰带
  box(X0, HP, Z0, X1, HP, Z1, HV.earthS);
  box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, HV.earthL);

  const midX = (sp.box.x0 + sp.box.x1) * 0.5;
  const isWest = (q.x0 + q.x1) * 0.5 < midX;
  const placeStump = (sx0: number, sz0: number, sz: number, h: number) => {
    // 短柱桩紧贴靠墙后角：底石础 1 格 + 烧黑短木桩（总高 h <= 6 格 = 0.42 m <= 0.50 m）
    box(sx0, HP + 1, sz0, sx0 + sz - 1, HP + 1, sz0 + sz - 1, PL.stoneD);
    box(sx0, HP + 2, sz0, sx0 + sz - 1, HP + h - 1, sz0 + sz - 1, HV.char);
    box(sx0, HP + h, sz0, sx0 + sz - 1, HP + h, sz0 + sz - 1, HV.charL);
  };

  if (isWest) {
    // 西北屋基（靠西墙）：西南后角 + 西北贴墙小桩（总高 <= 0.49 m），远离北侧阶梯与 (1,8) 弓手射界
    box(X0 + 1, HP, Z1 - 15, X0 + 15, HP, Z1 - 1, HV.ash);
    placeStump(X0 + 2, Z1 - 6, 4, 7);
    placeStump(X0 + 2, Z0 + 3, 3, 5);
  } else {
    // 东北屋基（靠东北墙角）：东北后角 + 东南贴墙小桩（总高 <= 0.49 m），远离西侧阶梯与 (14,10) 弓手射界
    box(X1 - 15, HP, Z0 + 1, X1 - 1, HP, Z0 + 15, HV.ash);
    placeStump(X1 - 5, Z0 + 2, 4, 7);
    placeStump(X1 - 4, Z1 - 6, 3, 5);
  }
}

/** 曲巷伏道 · 屋基宽阶（横平竖直三阶宽石土踏步，爬升 0 -> 0.56 m） */
export function alleyRamp(box: AlleyBoxFn, q: RampRect) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const h1 = M(q.h1 ?? 0.56) - 1; // 7
  const steps = 3;
  const alongZ = q.dir === 'n' || q.dir === 's';
  const span = alongZ ? (Z1 - Z0 + 1) : (X1 - X0 + 1);
  for (let i = 0; i < steps; i++) {
    const a = Math.floor((i * span) / steps);
    const b = Math.floor(((i + 1) * span) / steps) - 1;
    const topY = Math.max(1, Math.round(((i + 1) * h1) / steps));
    const sx0 = alongZ ? X0 : (q.dir === 'e' ? X0 + a : X1 - b);
    const sx1 = alongZ ? X1 : (q.dir === 'e' ? X0 + b : X1 - a);
    const sz0 = alongZ ? (q.dir === 's' ? Z0 + a : Z1 - b) : Z0;
    const sz1 = alongZ ? (q.dir === 's' ? Z0 + b : Z1 - a) : Z1;
    box(sx0, -1, sz0, sx1, Math.max(0, topY - 1), sz1, PL.stoneD);
    box(sx0, topY, sz0, sx1, topY, sz1, PL.stone);
    // 阶沿提亮一格，清晰读出宽阶轮廓
    if (alongZ) {
      const lipZ = q.dir === 's' ? sz0 : sz1;
      box(sx0, topY, lipZ, sx1, topY, lipZ, PL.stoneL);
    } else {
      const lipX = q.dir === 'e' ? sx0 : sx1;
      box(lipX, topY, sz0, lipX, topY, sz1, PL.stoneL);
    }
  }
}
