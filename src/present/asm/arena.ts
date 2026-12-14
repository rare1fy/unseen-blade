// 2x 舞台的场地（act-19，用户：「战斗舞台太小了」「通道看起来也不像是通道」「希望场景中有各种可破坏的场景物件」）：
// 战斗区两侧和后方一圈矮墙（残村夯土墙带瓦檐、麦田编篱、破庙青砖墙），前方（镜头这边）不围；
// 出口是墙上的门洞（石础 + 方门柱 + 门楣小檐），这一间要走的门洞空着（木栅由 act/gates.ts 挡着、清场后倒下），
// 其余路口的门洞关着两扇木门；场地中间放 2～4 件不会坏的掩体大件（水井、石碾、柴车、石堆、香鼎、石碑、水槽），
// 和一批可破坏物件（陶罐、木箱、草垛、火油坛、立柱；逻辑在 act/breakLogic.ts，模型在 act/breakables.ts）。
// 规划（arenaPlan）是纯数据、按种子确定：拼场景时用它建墙门掩体的体素，战斗时用它建碰撞和物件，两边一致。
import { M, PLAY, hash, SZ } from '../scenes/props';
import type { Ctx } from '../scenes/stage';
import type { Layout, Rect } from './types';
import { exitInfo, type ExitId } from './exits';
import { FloorGrid, type ShapePlan } from './roomShape';
import { buildShape } from './shapeBuild';
import { exitCrown, southScreen, type District } from './chapterArchitecture';
import { coverGranaryDou, coverGranaryCabinet, coverGranaryWinnowBox, coverGranaryBarrow } from './hanmo/hj_granary_set';

export type WallStyle = 'earth' | 'wattle' | 'brick' | 'rail' | 'stockade' | 'plaster' | 'palace' | 'sandbag';
export type CoverKind = 'well' | 'mill' | 'cart' | 'berm' | 'stones' | 'ding' | 'stele' | 'trough' | 'bollard' | 'chains' | 'barrels' | 'rockery' | 'screen' | 'basin' | 'vaultChest'
  // 11-18 第二关「洛阳」(palace) / 第三关「下邳」(sandbag): drawn by their own arena_*.ts ('mooring' = 下邳's mooring stone; 'bollard' is 乌林's iron post)
  | 'camel' | 'streetCamel' | 'bellrack' | 'charpile' | 'beast' | 'mintPress' | 'columnBase' | 'columnStub' | 'boat' | 'mooring' | 'bags' | 'raft'
  // 12-06 回字粮仓（4D）室内不重样矮掩体
  | 'granaryDou' | 'granaryCabinet' | 'granaryWinnow' | 'granaryBarrow';
export type PropKind = 'pot' | 'crate' | 'hay' | 'oil' | 'pillar' | 'fence' | 'rack' | 'banner' | 'basket' | 'sack' | 'lamp'
  // 12-05 一闪切景 (act/breakables.ts): rows of tall slender things along the walls a drawn blade cuts clean through
  | 'bamboo' | 'plum' | 'stoneLamp' | 'flag' | 'snag';
/** a box in a wall run's own frame: p along the run, q across it (cells) */
export type RunBox = (p0: number, y0: number, q0: number, p1: number, y1: number, q1: number, col: number) => void;
/** a box in a cover piece's own frame, centred on its cell (cells; x = its long side) */
export type CoverBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => void;
/** 11-18 (一局五关): a wall style of a later region, from its own file (asm/<region>/arena_*.ts registers it here), so the places of
 *  each region get their own walls, gate posts, cover and small breakables without this file growing a branch per region */
export interface ArenaStyle {
  /** one straight stretch: segs = [p0, p1, top] runs of equal height (a broken stretch is lower), b0..b1 = the wall's band across */
  wall(bx: RunBox, segs: Array<[number, number, number]>, b0: number, b1: number, H: number): void;
  /** the gate posts: body, dark, light */ post: [number, number, number];
  covers: CoverKind[]; size: Partial<Record<CoverKind, [number, number]>>; cover: Partial<Record<CoverKind, (bx: CoverBox) => void>>;
  /** the heap a cover piece crumbles to: body, dark, light */ rubble: [number, number, number];
  /** the small breakables in the clusters; banners = 黄巾 banners on the floor (no for the other regions) */ smalls: PropKind[]; banners: boolean;
}
export const ARENA_STYLES: Partial<Record<WallStyle, ArenaStyle>> = {};
/** locale id → its wall style (filled by the regions' style files) */
export const LOCALE_STYLE: Record<string, WallStyle> = {};
/** a gap in the wall: centre (x, z), along 'x' (the back wall) or 'z' (a side wall), opening width w; open = this room's way out */
export interface Gate { id: ExitId | 'path'; x: number; z: number; along: 'x' | 'z'; w: number; open: boolean; out: [number, number] }
export interface Cover { kind: CoverKind; x: number; z: number; hx: number; hz: number; rot: 0 | 1 }
export interface ArenaPlan { style: WallStyle; gates: Gate[]; covers: Cover[]; props: Array<{ kind: PropKind; x: number; z: number; rot?: 0 | 1; model?: 'palaceColumn' | 'bambooSnow' }>;
  /** Prop placement can use a different seed from the fixed architecture. */
  propSeed?: number;
  /** the wall's inner face sits this far outside PLAY (m) and it is this thick / tall */ wall: { gap: number; thick: number; h: number };
  /** 11-18 屋子形态: the room's shape (asm/roomShape.ts) — its walls follow the floor's outline, its pits and bridges; absent = the
   *  act-19 rectangle (the title screens) */
  shape?: ShapePlan;
  /** act-189: leave the camera-side (+z) wall open (used only by low eye-level title screens) */
  openFront?: boolean;
  /** 残村：两条奖励路线共用一座北门，伏兵也走这里。 */
  villageGate?: boolean;
  /** optional wall height override (m) for scenic non-combat scenes like the low-angle Title Screen */
  wallH?: number;
  /** whether Yellow Turban gate banners may hang on warm earth/wattle gates (false for non-HJ regions like nr1) */
  banners?: boolean }

export const WALL = { gap: 0.1, thick: 0.49, h: 1.19 };
/** Plan A: camera-side south perimeter wall height (2.38 m = 34 cells) — taller than Liu Bai (1.82 m), clearly unjumpable, while warm-gold/vermilion silhouette outlines keep south-edge combat crystal clear */
export const SOUTH_WALL_H = 2.38;
/** Perimeter & interior combat wall height (3.50 m = 50 cells) — well above Liu Bai's double-jump feet apex (~3.05 m) so no arena wall ever reads as jumpable */
export const WALL_TALL = 3.50;
const STYLE_WALL_H: Partial<Record<WallStyle, number>> = { wattle: 2.94, sandbag: 3.08, rail: 2.80 };
export const wallHOf = (st: WallStyle) => STYLE_WALL_H[st] ?? WALL_TALL;
export const styleOf = (locale: string): WallStyle => ARENA_LOOK[locale]?.style ?? LOCALE_STYLE[locale] ?? (locale === 'hj_field' ? 'wattle' : locale === 'hj_temple' ? 'brick' : 'earth');
const COVERS: Partial<Record<WallStyle, CoverKind[]>> = { earth: ['well', 'mill', 'cart', 'stones'], wattle: ['cart', 'trough', 'mill', 'stones'], brick: ['ding', 'stele', 'stones', 'well'],
  rail: ['bollard', 'chains', 'barrels'], stockade: ['barrels', 'chains', 'cart', 'stones'], plaster: ['rockery', 'screen', 'basin'] };
const COVER_SIZE: Partial<Record<CoverKind, [number, number]>> = { well: [0.75, 0.75], mill: [0.8, 0.8], cart: [1.15, 0.65], berm: [1.15, 0.45], stones: [0.7, 0.6], ding: [0.6, 0.6], stele: [0.75, 0.4], trough: [1.0, 0.45],
  bollard: [0.55, 0.55], chains: [0.9, 0.7], barrels: [0.85, 0.6], rockery: [0.9, 0.75], screen: [1.1, 0.3], basin: [0.7, 0.7], vaultChest: [0.95, 0.6],
  granaryDou: [0.63, 0.63], granaryCabinet: [0.84, 0.49], granaryWinnow: [0.70, 0.56], granaryBarrow: [0.98, 0.56] };
/** wp/regB (第四关 · 锁江、第五关 · 许都雪): a place outside 地域一 registers the look of its battle floor here — the wall style, the
 *  cover, the small breakables and how many of the 黄巾 banners / lantern posts / oil jars / pillars it has (the banner is a yellow
 *  黄巾 one: the 曹军 and the 崔府 have none). Every place registered here is built on the 2x stage (bigStage) */
export interface ArenaLook { style: WallStyle; covers?: CoverKind[]; smalls?: PropKind[]; banners?: number; lamps?: number; oil?: number; pillars?: number; fences?: number; racks?: number }
export const ARENA_LOOK: Record<string, ArenaLook> = {};
/** the room is built on the 2x stage with walls, gates, cover and breakables (地域一's places and every one in ARENA_LOOK) */
export const bigStage = (locale: string) => locale.startsWith('hj_') || locale in ARENA_LOOK || locale in LOCALE_STYLE;
const coversOf = (st: WallStyle) => ARENA_STYLES[st]?.covers ?? COVERS[st] ?? COVERS.earth!;
const sizeOf = (k: CoverKind): [number, number] => COVER_SIZE[k] ?? Object.values(ARENA_STYLES).find(s => s?.size[k])?.size[k] ?? [0.7, 0.6];

interface WallAnchor { x: number; z: number; along: 'x' | 'z'; nx: number; nz: number }
const PROP_R0: Record<PropKind, number> = { pot: 0.32, crate: 0.4, hay: 0.55, oil: 0.38, pillar: 0.3, fence: 0.85, rack: 0.5, banner: 0.25, basket: 0.34, sack: 0.34, lamp: 0.25,
  bamboo: 0.3, plum: 0.3, stoneLamp: 0.3, flag: 0.25, snag: 0.28 };
/** 12-05 一闪切景 (用户：「体素最大的杀手锏就是破坏感」): what a blade can cut through in this place, stood in rows along the walls
 *  (n in a row, 0.95 m apart) or singly — so a dash along a wall takes a whole row at one stroke. Placed after everything else from
 *  its own draws, so the rest of the plan is what it was. Never near the camera-side wall (tall things there would stand in the picture). */
type CutSet = Array<{ kind: PropKind; n: number; rows: number; gap?: number }>;
const CUT_SETS: Array<[RegExp, CutSet]> = [
  [/^hj_/, [{ kind: 'bamboo', n: 4, rows: 2 }, { kind: 'bamboo', n: 2, rows: 1 }]],
  [/^ly_/, [{ kind: 'flag', n: 3, rows: 1, gap: 1.25 }, { kind: 'snag', n: 2, rows: 2, gap: 1.15 }, { kind: 'flag', n: 1, rows: 1 }]],
  [/^cx_(court|gallery)/, [{ kind: 'bamboo', n: 4, rows: 1 }, { kind: 'stoneLamp', n: 2, rows: 2, gap: 1.9 }, { kind: 'plum', n: 1, rows: 2 }]],
  [/^cx_vault/, [{ kind: 'stoneLamp', n: 2, rows: 1, gap: 1.9 }]],
  [/^nr2_/, [{ kind: 'bamboo', n: 3, rows: 2 }]],
  [/^nr1_/, [{ kind: 'snag', n: 2, rows: 1, gap: 1.2 }]],
  [/^xp_/, [{ kind: 'snag', n: 2, rows: 1, gap: 1.2 }]],
];
function cutRows(locale: string, kind: 'fight' | 'boss' | 'calm', take: (minGap: number, ok?: (a: WallAnchor) => boolean) => WallAnchor | null, putWall: (a: WallAnchor, k: PropKind, tang?: number, rot?: 0 | 1) => boolean, southZ: number, props: ArenaPlan['props']) {
  if (kind === 'calm') return;
  const set = CUT_SETS.find(([re]) => re.test(locale))?.[1]; if (!set) return;
  for (const s of set) for (let i = 0; i < (kind === 'boss' ? Math.min(1, s.rows) : s.rows); i++) {
    // a row reads best across the picture (along the back wall or an inner wall running east–west); down a side wall its members
    // stand one behind the other. So: a station along x first, else any that is not near the camera
    // (a station is only taken when it suits; the gap to what already stands at the wall gives way before the row does)
    let a: WallAnchor | null = null;
    for (const [g, across] of [[4.2, true], [3.0, true], [4.2, false], [3.0, false], [2.0, true], [2.0, false]] as Array<[number, boolean]>) {
      if (across && s.n === 1) continue;
      a = take(g, c => c.z < southZ && (!across || c.along === 'x')); if (a) break;
    }
    if (!a) continue;
    const gap = s.gap ?? 0.95;
    for (let k = 0; k < s.n; k++) putWall(a, s.kind, (k - (s.n - 1) / 2) * gap);
  }
  // (the 崔府 is under snow: its bamboo carries it)
  if (locale.startsWith('cx_')) for (const p of props) if (p.kind === 'bamboo') p.model = 'bambooSnow';
}

/** Scan clean, wide-facing wall-hugging anchor points (never inside narrow corridors, doorways, or pits). */
function wallAnchors(grid: FloorGrid | null, box: Rect): WallAnchor[] {
  const out: WallAnchor[] = [];
  if (grid) {
    const step = 3; // ~1.47 m between candidate wall stations
    const dirs: Array<[number, number, 'x' | 'z']> = [[-1, 0, 'z'], [1, 0, 'z'], [0, -1, 'x'], [0, 1, 'x']];
    for (let j = 0; j < grid.nz; j++) for (let i = 0; i < grid.nx; i++) {
      if (grid.kind(i, j) !== 1 || grid.elevAt(i, j) !== 0) continue; // ground FLOOR only (keep elevated terraces uncluttered)
      for (const [dx, dz, along] of dirs) {
        if ((along === 'z' ? j : i) % step !== 1) continue;
        // must back onto an actual solid wall (OUT === 0), never a water/ditch pit (PIT === 2)
        if (grid.kind(i + dx, j + dz) !== 0) continue;
        // never hug the open camera-facing front edge
        if (dz > 0 && grid.cz(j) > box.z1 - 0.9) continue;
        // wall must continue on at least one side along its tangent (solid flat wall, not a corner tooth)
        const tx = along === 'x' ? 1 : 0, tz = along === 'z' ? 1 : 0;
        if (grid.kind(i + dx + tx, j + dz + tz) !== 0 && grid.kind(i + dx - tx, j + dz - tz) !== 0) continue;
        const nx = -dx, nz = -dz;
        const ax = grid.cx(i) + nx * 0.42, az = grid.cz(j) + nz * 0.42;
        // strict narrow-corridor avoidance: open floor must extend at least ~2.6 m in front of the wall station
        if (!grid.clear(ax, az, 0.45) || !grid.clear(ax + nx * 1.45, az + nz * 1.45, 0.95)) continue;
        out.push({ x: +ax.toFixed(2), z: +az.toFixed(2), along, nx, nz });
      }
    }
    return out;
  }
  for (let z = box.z0 + 2.2; z <= box.z1 - 3.6; z += 1.8) {
    out.push({ x: +(box.x0 + 0.82).toFixed(2), z: +z.toFixed(2), along: 'z', nx: 1, nz: 0 });
    out.push({ x: +(box.x1 - 0.82).toFixed(2), z: +z.toFixed(2), along: 'z', nx: -1, nz: 0 });
  }
  for (let x = box.x0 + 2.4; x <= box.x1 - 2.4; x += 1.8) {
    out.push({ x: +x.toFixed(2), z: +(box.z0 + 0.82).toFixed(2), along: 'x', nx: 0, nz: 1 });
  }
  return out;
}

/** the plan for one room: gates from the layout's roads and this room's exits, cover and props from the seed; with a shape (11-18 屋子形态)
 *  the walls follow the shape's floor, cover and props stand only on its floor (never in the water, on a bridge or in a walled-off part) */
export function arenaPlan(layout: Layout, exits: ExitId[], seed: number, locale: string, kind: 'fight' | 'boss' | 'calm', shape?: ShapePlan, villageGate = false): ArenaPlan {
  if (shape?.fixed) return drawnPlan(layout, exits, seed, locale, kind, shape);
  const r = (k: number) => hash(seed * 7 + 11, k, 4513), style = styleOf(locale), gates: Gate[] = [], look = ARENA_LOOK[locale];
  const grid = shape ? new FloorGrid(shape, 2) : null;
  // the side exits cut their own gate; every road that runs out through the back wall gets one (the back exit's road is open)
  for (const id of exits) if (id !== 'back') { const e = exitInfo(layout, id); gates.push({ id, x: id === 'left' ? PLAY.x0 : PLAY.x1, z: (e.lane.z0 + e.lane.z1) / 2, along: 'z', w: 2.8, open: true, out: [id === 'left' ? -1 : 1, 0] }); }
  const back = exits.includes('back') ? exitInfo(layout, 'back') : null;
  for (const p of layout.path) if (p.z0 < PLAY.z0 - 0.5 && p.z1 > PLAY.z0) {
    const cx = (p.x0 + p.x1) / 2, w = Math.min(3.0, Math.max(2.6, p.x1 - p.x0 + 0.4));
    if (gates.some(g => g.along === 'x' && Math.abs(g.x - cx) < w)) continue;
    const open = !!back && Math.abs((back.lane.x0 + back.lane.x1) / 2 - cx) < 0.5;
    gates.push({ id: open ? 'back' : 'path', x: cx, z: PLAY.z0, along: 'x', w: villageGate && open ? 5.6 : w, open, out: [0, -1] });
  }
  // the floor kept clear: the hero's way in, generous gate funnels, main paved paths, boss mark, calm stations, bridges
  const ent = shape?.enter ?? [0, PLAY.z1 - 2.5];
  const clear: Rect[] = [{ x0: ent[0] - 2.8, x1: ent[0] + 2.8, z0: ent[1] - 4.2, z1: PLAY.z1 + 1 }];
  // The three runners spread across this strip before the draw. It is also
  // the sightline from either edge of the listening area to the gate.
  if (villageGate) clear.push({ x0: PLAY.x0, x1: PLAY.x1, z0: -2.6, z1: .4 });
  for (const g of gates) clear.push(g.along === 'x'
    ? { x0: g.x - g.w / 2 - 1.4, x1: g.x + g.w / 2 + 1.4, z0: g.z, z1: g.z + 5.0 }
    : { x0: g.out[0] < 0 ? g.x : g.x - 5.0, x1: g.out[0] < 0 ? g.x + 5.0 : g.x, z0: g.z - g.w / 2 - 1.4, z1: g.z + g.w / 2 + 1.4 });
  for (const p of layout.path) clear.push({ x0: p.x0 - 0.5, x1: p.x1 + 0.5, z0: p.z0 - 0.5, z1: p.z1 + 0.5 });
  clear.push({ x0: -2.8, x1: 2.8, z0: SZ(-4.6) - 2.8, z1: SZ(-4.6) + 2.8 });
  if (kind === 'calm') clear.push({ x0: -5.5, x1: 5.5, z0: -3.4, z1: 1.6 });
  for (const b of shape?.bridges ?? []) clear.push({ x0: b.x0 - 0.8, x1: b.x1 + 0.8, z0: b.z0 - 2.4, z1: b.z1 + 2.4 });
  const inClear = (x: number, z: number, pad: number) => clear.some(c => x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
  const inFloor = (x: number, z: number, pad: number) => grid ? grid.clear(x, z, pad) : x > PLAY.x0 + pad && x < PLAY.x1 - pad && z > PLAY.z0 + pad && z < PLAY.z1 - pad;
  // cover: on a jittered 3 m grid, ≥ 6 m apart, ≥ 2.5 m in from the walls, clear of paths & gate funnels
  const covers: Cover[] = [], kinds = look?.covers ?? coversOf(style), want = kind === 'calm' ? 2 : kind === 'boss' ? 2 : 3 + (r(1) < 0.4 ? 1 : 0);
  const spots: Array<[number, number, number]> = [];
  for (let x = PLAY.x0 + 3; x < PLAY.x1 - 2.5; x += 3) for (let z = PLAY.z0 + 3; z < PLAY.z1 - 2.5; z += 3) spots.push([x + (r(x * 31 + z) - 0.5) * 1.2, z + (r(x * 37 + z * 3) - 0.5) * 1.2, r(x * 41 + z * 7)]);
  spots.sort((a, b) => a[2] - b[2]);
  for (const [x, z] of spots) {
    if (covers.length >= want) break;
    const k = kinds[covers.length % kinds.length], rot = (r(x * 13 + z) < 0.5 ? 0 : 1) as 0 | 1, [a, b] = sizeOf(k), hx = rot ? b : a, hz = rot ? a : b;
    if (!inFloor(x, z, 2.5) || inClear(x, z, Math.max(hx, hz) + 0.5) || covers.some(c => Math.hypot(c.x - x, c.z - z) < 6)) continue;
    covers.push({ kind: k, x: +x.toFixed(2), z: +z.toFixed(2), hx, hz, rot });
  }
  // props: structured clusters beside cover and snapped flush along walls (never floating in lanes or blocking doors)
  const props: ArenaPlan['props'] = [], R0 = PROP_R0;
  const free = (x: number, z: number, rr: number) => inFloor(x, z, rr + 0.3) && !inClear(x, z, rr + 0.25) && covers.every(c => Math.abs(c.x - x) > c.hx + rr + 0.35 || Math.abs(c.z - z) > c.hz + rr + 0.35) && props.every(p => Math.hypot(p.x - x, p.z - z) > R0[p.kind] + rr + 0.25);
  const put = (k: PropKind, x: number, z: number, rot?: 0 | 1) => { if ((villageGate && k === 'pillar' && Math.abs(x) < 5) || !free(x, z, R0[k])) return false; props.push({ kind: k, x: +x.toFixed(2), z: +z.toFixed(2), ...(rot != null ? { rot } : {}) }); return true; };
  const smalls: PropKind[] = look?.smalls ?? ARENA_STYLES[style]?.smalls ?? (style === 'wattle' ? ['hay', 'pot', 'sack', 'hay', 'basket'] : style === 'brick' ? ['pot', 'pot', 'crate', 'basket'] : ['hay', 'crate', 'pot', 'sack', 'basket']);
  let salt = 100;
  const cluster = (ax: number, az: number, n: number) => { const k = smalls[Math.floor(r(salt++) * smalls.length)]; for (let i = 0, t = 0; i < n && t < 12; t++) { const a = r(salt++) * Math.PI * 2, d = 0.5 + r(salt++) * 0.8; if (put(i === 0 ? k : smalls[Math.floor(r(salt++) * smalls.length)], ax + Math.cos(a) * d, az + Math.sin(a) * d)) i++; } };
  for (const c of covers) { const s = r(salt++) < 0.5 ? -1 : 1; cluster(c.x + s * (c.hx + 0.9), c.z + (r(salt++) - 0.5) * c.hz * 2, 2 + (r(salt++) < 0.5 ? 1 : 0)); }

  // wall-snapped stations (ordered by seeded shuffle, spaced evenly along walls, never inside clear corridors)
  const anchors = wallAnchors(grid, shape?.box ?? PLAY).map(a => ({ a, o: r(salt++) })).sort((p, q) => p.o - q.o).map(q => q.a);
  const usedStations: Array<[number, number]> = [];
  const takeAnchor = (minGap: number) => {
    for (const a of anchors) {
      if (inClear(a.x, a.z, 0.7)) continue;
      if (usedStations.some(([ux, uz]) => Math.hypot(ux - a.x, uz - a.z) < minGap)) continue;
      usedStations.push([a.x, a.z]);
      return a;
    }
    return null;
  };
  const putWall = (a: WallAnchor, k: PropKind, tang = 0, rot?: 0 | 1) => {
    const tx = a.along === 'x' ? 1 : 0, tz = a.along === 'z' ? 1 : 0;
    const off = Math.max(0, R0[k] - 0.24);
    return put(k, a.x + a.nx * off + tx * tang, a.z + a.nz * off + tz * tang, rot);
  };
  // structured wall-hugging narrative sets (hay pairs / crate+pot groups lined up parallel to the wall)
  const nWallSets = kind === 'calm' ? 3 : 5;
  for (let i = 0; i < nWallSets; i++) {
    const a = takeAnchor(4.2); if (!a) break;
    const lead = style === 'earth' || style === 'wattle' ? (i % 2 === 0 ? 'hay' : 'crate') : smalls[i % smalls.length];
    const side = smalls[(i + 2) % smalls.length];
    putWall(a, lead, 0);
    putWall(a, lead === 'hay' ? 'hay' : side, 1.18);
    if (r(salt++) < 0.7) putWall(a, side, -1.08);
  }
  if (kind !== 'calm') {
    const nOil = look?.oil ?? (kind === 'boss' ? 3 : 2 + (r(salt++) < 0.5 ? 1 : 0)), nPil = look?.pillars ?? (kind === 'boss' ? 2 : 1 + (r(salt++) < 0.5 ? 1 : 0));
    for (let i = 0, t = 0; i < nOil && t < 40; t++) { const x = PLAY.x0 + 3 + r(salt++) * (PLAY.x1 - PLAY.x0 - 6), z = PLAY.z0 + 3 + r(salt++) * (PLAY.z1 - PLAY.z0 - 8); if (covers.every(c => Math.hypot(c.x - x, c.z - z) > 3) && props.filter(p => p.kind === 'oil').every(p => Math.hypot(p.x - x, p.z - z) > 4) && put('oil', x, z)) i++; }
    for (let i = 0, t = 0; i < nPil && t < 40; t++) { const x = PLAY.x0 + 3.5 + r(salt++) * (PLAY.x1 - PLAY.x0 - 7), z = PLAY.z0 + 3.5 + r(salt++) * (PLAY.z1 - PLAY.z0 - 9); if (props.filter(p => p.kind === 'pillar').every(p => Math.hypot(p.x - x, p.z - z) > 6) && put('pillar', x, z)) i++; }
  }
  // wall-aligned racks, banners, lamps, and flank fences (keeping the middle combat space & roads clean)
  const nRacks = look?.racks ?? 2;
  for (let i = 0; i < nRacks; i++) { const a = takeAnchor(4.5); if (a) putWall(a, 'rack', 0, a.along === 'z' ? 1 : 0); }
  const wantBanners = look?.banners != null ? look.banners > 0 : (ARENA_STYLES[style]?.banners ?? true);
  const nBan = wantBanners ? (look?.banners ?? (kind === 'calm' ? 1 : 3)) : 0;
  for (let i = 0; i < nBan; i++) { const a = takeAnchor(4.8); if (a) putWall(a, 'banner', 0); }
  const nLamp = (look?.lamps ?? 2) + (wantBanners ? 0 : (kind === 'calm' ? 1 : 2));
  for (let i = 0; i < nLamp; i++) { const a = takeAnchor(5.2); if (a) putWall(a, 'lamp', 0); }
  const nFence = look?.fences ?? (kind === 'calm' ? 1 : 2);
  for (let i = 0; i < nFence; i++) { const a = takeAnchor(4.8); if (a) putWall(a, 'fence', 0, a.along === 'z' ? 1 : 0); }
  cutRows(locale, kind, takeAnchor, putWall, (shape?.box ?? PLAY).z1 - 5.2, props);
  return { style, gates, covers, props, propSeed: seed, wall: { ...WALL, ...(shape ? { gap: 0 } : {}) }, banners: wantBanners, ...(shape ? { shape } : {}) };
}

/** 11-18 定死的屋子 (asm/roomMaps.ts): the plan of a drawn room — every gate, cover piece and breakable where the map puts it (the
 *  kinds and the small dressing from the room's own seed, so the room is the same every time). Wall dressing snaps cleanly to wide
 *  walls and avoids entrances, internal doors, puzzle mechanisms, and narrow lanes. */
function drawnPlan(layout: Layout, exits: ExitId[], seed: number, locale: string, kind: 'fight' | 'boss' | 'calm', shape: ShapePlan): ArenaPlan {
  const fx = shape.fixed!, r = (k: number) => hash(seed * 7 + 11, k, 4513), style = styleOf(locale), look = ARENA_LOOK[locale], gates: Gate[] = [];
  const grid = new FloorGrid({ ...shape, fixed: { ...fx, closed: [] } }, 2);
  const used = new Set<string>();
  for (const id of exits) {
    const e = layout.drawn?.[id]; if (!e) continue; used.add(`${e.x},${e.z}`);
    gates.push(e.side === 'back' ? { id, x: e.x, z: PLAY.z0, along: 'x', w: 2.8, open: true, out: [0, -1] } : { id, x: e.x, z: e.z, along: 'z', w: 2.8, open: true, out: [e.side === 'left' ? -1 : 1, 0] });
  }
  for (const e of fx.exits) if (!used.has(`${e.x},${e.z}`)) gates.push(e.side === 'back' ? { id: 'path', x: e.x, z: PLAY.z0, along: 'x', w: 2.8, open: false, out: [0, -1] } : { id: 'path', x: e.x, z: e.z, along: 'z', w: 2.8, open: false, out: [e.side === 'left' ? -1 : 1, 0] });
  // cover: the map's 'o' (the place's kinds in turn) and '0' (its biggest)
  const kinds = look?.covers ?? coversOf(style), big = kinds.slice().sort((a, b) => sizeOf(b)[0] * sizeOf(b)[1] - sizeOf(a)[0] * sizeOf(a)[1])[0];
  const covers: Cover[] = fx.covers.map((c, i) => {
    const k = c.kind ?? (c.big ? big : kinds[i % kinds.length]);
    const noRot = k === 'streetCamel' || k === 'mintPress' || k === 'berm' || k === 'granaryDou' || k === 'granaryCabinet' || k === 'granaryWinnow' || k === 'granaryBarrow';
    const rot = noRot || r(i + 1) < 0.5 ? 0 : 1, [a, b] = sizeOf(k);
    return { kind: k, x: c.x, z: c.z, hx: rot ? b : a, hz: rot ? a : b, rot };
  });
  const props: ArenaPlan['props'] = [], R0 = PROP_R0;
  // strict avoidance zones: doors/hollow walls/barricades (both sides), sunk paths, bridges, puzzle marks, gate funnels, spawn runway
  const clear: Rect[] = [
    ...fx.closed.map(q => ({ x0: q.x0 - 1.85, x1: q.x1 + 1.85, z0: q.z0 - 1.85, z1: q.z1 + 1.85 })),
    ...fx.sunk.map(q => ({ x0: q.x0 - 0.8, x1: q.x1 + 0.8, z0: q.z0 - 0.8, z1: q.z1 + 0.8 })),
    ...shape.bridges.map(b => ({ x0: b.x0 - 0.8, x1: b.x1 + 0.8, z0: b.z0 - 2.0, z1: b.z1 + 2.0 })),
    ...(shape.stones ?? []).map(s => ({ x0: s.x0 - 0.9, x1: s.x1 + 0.9, z0: s.z0 - 0.9, z1: s.z1 + 0.9 })),
    ...(shape.ramps ?? []).map(rp => ({ x0: rp.x0 - 1.2, x1: rp.x1 + 1.2, z0: rp.z0 - 1.2, z1: rp.z1 + 1.2 })),
    ...fx.marks.map(m => ({ x0: m.x - 1.65, x1: m.x + 1.65, z0: m.z - 1.65, z1: m.z + 1.65 })),
    ...(fx.posts ?? []).map(p => ({ x0: p.x - 1.1, x1: p.x + 1.1, z0: p.z - 1.1, z1: p.z + 1.1 })),
    ...gates.map(g => g.along === 'x'
      ? { x0: g.x - 2.6, x1: g.x + 2.6, z0: g.z, z1: g.z + 4.4 }
      : { x0: g.out[0] < 0 ? g.x : g.x - 4.4, x1: g.out[0] < 0 ? g.x + 4.4 : g.x, z0: g.z - 2.6, z1: g.z + 2.6 }),
    { x0: shape.enter[0] - 2.4, x1: shape.enter[0] + 2.4, z0: shape.enter[1] - 4.2, z1: shape.enter[1] + 3.0 },
  ];
  if (fx.boss) clear.push({ x0: fx.boss[0] - 2.8, x1: fx.boss[0] + 2.8, z0: fx.boss[1] - 2.8, z1: fx.boss[1] + 2.8 });
  if (fx.stations) {
    const [x, z] = fx.stations;
    clear.push({ x0: x - 5.6, x1: x + 6.0, z0: z - 3.8, z1: z + 1.4 });
  }
  const free = (x: number, z: number, rr: number) => grid.clear(x, z, rr + 0.35) && !clear.some(c => x > c.x0 - rr && x < c.x1 + rr && z > c.z0 - rr && z < c.z1 + rr)
    && covers.every(c => Math.abs(c.x - x) > c.hx + rr + 0.4 || Math.abs(c.z - z) > c.hz + rr + 0.4) && props.every(p => Math.hypot(p.x - x, p.z - z) > R0[p.kind] + rr + 0.25);
  const put = (k: PropKind, x: number, z: number, rot?: 0 | 1, force = false) => { if (!force && !free(x, z, R0[k])) return false; props.push({ kind: k, x: +x.toFixed(2), z: +z.toFixed(2), ...(rot != null ? { rot } : {}) }); return true; };
  const smalls: PropKind[] = look?.smalls ?? ARENA_STYLES[style]?.smalls ?? (style === 'wattle' ? ['hay', 'pot', 'sack', 'hay', 'basket'] : style === 'brick' ? ['pot', 'pot', 'crate', 'basket'] : ['hay', 'crate', 'pot', 'sack', 'basket']);
  let salt = 100;
  // 1) authored map marks first, strictly on their cells
  for (const p of fx.props) if (p.kind !== 'small') put(p.kind, p.x, p.z, undefined, true);
  if (fx.id === 'fallen_hall') for (const p of props) if (p.kind === 'pillar') p.model = 'palaceColumn';
  for (const p of fx.props) if (p.kind === 'small') {
    const ridgeKindling = fx.id === 'hj_ridge' && p.z < -6 && p.x > 4;
    const isGranary = fx.indoor?.look === 'granary';
    const k: PropKind = isGranary ? 'sack' : ridgeKindling ? 'hay' : smalls[Math.floor(r(salt++) * smalls.length)]; put(k, p.x, p.z, undefined, true);
    for (let i = 0, t = 0; i < 2 && t < 10; t++) { const a = r(salt++) * Math.PI * 2, d = 0.58 + r(salt++) * 0.45; if (put(isGranary ? 'sack' : ridgeKindling ? (i === 0 ? 'hay' : 'crate') : smalls[Math.floor(r(salt++) * smalls.length)], p.x + Math.cos(a) * d, p.z + Math.sin(a) * d)) i++; }
  }
  const wantBanners = !fx.indoor && (look?.banners != null ? look.banners > 0 : (ARENA_STYLES[style]?.banners ?? true));
  if (!fx.indoor) {
    // 2) ordered wall-snapped dressing along wide courtyard walls (never blocking lanes, doors, or puzzles)
    const anchors = wallAnchors(grid, shape.box).map(a => ({ a, o: r(salt++) })).sort((p, q) => p.o - q.o).map(q => q.a);
    const usedStations: Array<[number, number]> = [];
    const takeAnchor = (minGap: number, ok?: (a: WallAnchor) => boolean) => {
      for (const a of anchors) {
        if (ok && !ok(a)) continue;
        if (clear.some(c => a.x > c.x0 - 0.6 && a.x < c.x1 + 0.6 && a.z > c.z0 - 0.6 && a.z < c.z1 + 0.6)) continue;
        if (usedStations.some(([ux, uz]) => Math.hypot(ux - a.x, uz - a.z) < minGap)) continue;
        usedStations.push([a.x, a.z]);
        return a;
      }
      return null;
    };
    const putWall = (a: WallAnchor, k: PropKind, tang = 0, rot?: 0 | 1) => {
      const tx = a.along === 'x' ? 1 : 0, tz = a.along === 'z' ? 1 : 0;
      const off = Math.max(0, R0[k] - 0.24);
      return put(k, a.x + a.nx * off + tx * tang, a.z + a.nz * off + tz * tang, rot);
    };
    const nRacks = look?.racks ?? 2;
    for (let i = 0; i < nRacks; i++) { const a = takeAnchor(4.6); if (a) putWall(a, 'rack', 0, a.along === 'z' ? 1 : 0); }
    const nBan = wantBanners ? (look?.banners ?? 3) : 0;
    for (let i = 0; i < nBan; i++) { const a = takeAnchor(4.8); if (a) putWall(a, 'banner', 0); }
    const nLamp = (look?.lamps ?? 2) + (wantBanners ? 0 : 2);
    for (let i = 0; i < nLamp; i++) { const a = takeAnchor(5.2); if (a) putWall(a, 'lamp', 0); }
    // grouped wall-hugging prop clusters (kept purposeful & restrained so functional architecture dominates)
    const nClusters = kind === 'calm' ? 1 : style === 'earth' || style === 'wattle' ? 3 : 2;
    for (let i = 0; i < nClusters; i++) {
      const a = takeAnchor(3.8); if (!a) break;
      const lead = style === 'earth' || style === 'wattle' ? (i % 2 === 0 ? 'hay' : 'crate') : smalls[i % smalls.length];
      const side = smalls[(i + 2) % smalls.length];
      if (putWall(a, lead, 0)) {
        putWall(a, lead === 'hay' ? 'hay' : side, 1.18);
        putWall(a, side, -1.06);
      }
    }
    cutRows(locale, kind, takeAnchor, putWall, shape.box.z1 - 5.2, props);
  }
  return { style, gates, covers, props, propSeed: seed, wall: { ...WALL, gap: 0 }, banners: wantBanners, shape };
}

// ================================================================== voxels: walls, gates, cover
type B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number) => void;
const PAL = {
  earth: { body: 0xa88a60, seam: 0x947954, top: 0xbc9e72, foot: 0x7e6848, cap: 0xb6a78c, capD: 0x8e7f67, capL: 0xcabca2, base: 0x90826e, baseD: 0x746856, baseL: 0xa69882 },
  wattle: { post: 0x4a3622, postL: 0x6e5238, rail: 0x5e4630, weave: 0x8c703e, weaveD: 0x6a5430, weaveL: 0xa8884c },
  brick: { body: 0x7f7c75, joint: 0x5c5a55, top: 0xa4a19a, foot: 0x5c5a55, cap: 0x6c6a64, capL: 0x8a8780 },
  wood: 0x6e5238, woodD: 0x4a3622, woodL: 0x8e6e4c, red: 0x8e3b2c, redD: 0x6a2b21, redL: 0xa44c36,
  stone: 0x8a8780, stoneD: 0x6c6a64, stoneL: 0xa4a19a, tile: 0x56585e, tileD: 0x3a3c42, tileL: 0x72747a,
  water: 0x2a3440, bronze: 0x5a6a50, bronzeD: 0x3e4a38, bronzeL: 0x7a8a68, straw: 0xccb06a, strawD: 0xa08850,
  // wp/regB: the ship's rail (tarred wood, iron caps), the camp stockade, the 崔府 garden wall
  rail: { post: 0x3a2a20, rail: 0x4a3626, railL: 0x6a4e36, board: 0x4e3a2a, boardD: 0x3a2a1e, cap: 0x4a4f5a },
  stockade: { log: 0x6a5038, logD: 0x54402c, logL: 0x84684a, rope: 0x9a8058 },
  plaster: { body: 0xdcd8cc, bodyD: 0xbcb8ac, foot: 0x4a4848, footD: 0x3a3838, cap: 0x34363c, capD: 0x26282c, capL: 0x4a4c54 },
  iron: 0x4a4f5a, ironD: 0x30343c, ironL: 0x6e7480, tar: 0x2a2220, rock: 0x6e7078, rockD: 0x50525a, rockL: 0x8e9098, jade: 0x7a9a88,
};

/** walls (with their gaps), gate frames, closed doors and cover into the scene's voxels */
export function buildArena(c: Ctx, plan: ArenaPlan, seed: number) {
  // 11-18 屋子形态: a shaped room's walls follow its floor (shapeBuild.ts), with its pits and bridges
  if (plan.shape) { buildShape(c, plan.shape, plan, seed); return; }
  const box: B = (x0, y0, z0, x1, y1, z1, col) => { c.w.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), col); };
  const r = (k: number) => hash(seed * 3 + 5, k, 919);
  const H = M(plan.wallH ?? wallHOf(plan.style)) - 1, Hfront = M(SOUTH_WALL_H) - 1, T = M(plan.wall.thick), G = M(plan.wall.gap);
  // act-189 / Plan A: enclose ALL four sides with tall unjumpable walls — north/east/west at WALL_TALL (3.50 m), south at SOUTH_WALL_H (2.38 m) + closed entry gate (unless openFront for title screens)
  const xl0 = M(PLAY.x0) - G - T, xl1 = M(PLAY.x0) - G - 1, xr0 = M(PLAY.x1) + G, xr1 = M(PLAY.x1) + G + T - 1;
  const zb0 = M(PLAY.z0) - G - T, zb1 = M(PLAY.z0) - G - 1;
  const zf0 = M(PLAY.z1) + G, zf1 = zf0 + T - 1;
  const zSideEnd = plan.openFront ? M(PLAY.z1) + 2 : zf1;
  const holes = (along: 'x' | 'z', side: number) => plan.gates.filter(g => g.along === along && (along === 'x' || Math.sign(g.out[0]) === side)).map(g => along === 'x' ? [M(g.x - g.w / 2), M(g.x + g.w / 2)] : [M(g.z - g.w / 2), M(g.z + g.w / 2)]);
  const run = (along: 'x' | 'z', a0: number, a1: number, b0: number, b1: number, gaps: number[][], salt: number, hWall = H) => {
    // split the run at the gaps; each piece is built by the style, with a broken-down stretch now and then (lower, axis-aligned)
    const cuts = [a0, ...gaps.flat().sort((p, q) => p - q), a1]; let k = salt;
    for (let i = 0; i < cuts.length; i += 2) {
      const s0 = cuts[i] + (i ? 1 : 0), s1 = cuts[i + 1] - (i + 1 < cuts.length - 1 ? 1 : 0); if (s1 - s0 < 2) continue;
      wallPiece(box, plan.style, along, s0, s1, b0, b1, hWall, r, k++);
    }
  };
  run('z', zb0, zSideEnd, xl0, xl1, holes('z', -1), 10); run('z', zb0, zSideEnd, xr0, xr1, holes('z', 1), 40); run('x', xl0, xr1, zb0, zb1, holes('x', 0), 70);
  if (!plan.openFront) {
    const gw = 2.6, gx = 0;
    const g0 = M(gx - gw / 2), g1 = M(gx + gw / 2);
    run('x', xl0, xr1, zf0, zf1, [[g0, g1]], 100, Hfront);
    southGateFrame(box, plan.style, gx, zf0, zf1, gw);
  }
  for (const g of plan.gates) {
    gateFrame(box, plan.style, g, T, G, !plan.villageGate && plan.banners !== false, plan.wallH);
    if (plan.villageGate) villagePortal(box, g, zb0 + Math.floor((T - 1) / 2), H + 8);
  }
  void r;   // act-20: the cover pieces are breakable now — built by act/breakables.ts from coverVox()
}

// 残村门楼。前后两排柱脚承纵梁，门外一进穿堂。雪压瓦脊与深檐可从斜后方读出厚度。
function villagePortal(box: B, gate: Gate, z: number, h: number) {
  const c = M(gate.x), half = M(gate.w / 2);
  const post = 0x58372a, beam = 0x342524, timber = 0x865639;
  for (const s of [-1, 1]) {
    const x = c + s * (half + 4);
    box(x - 3, 0, z - 25, x + 3, 5, z - 19, PAL.stoneD);
    box(x - 2, 6, z - 24, x + 2, h, z - 20, post);
    for (const y of [6, h - 7, h - 3]) box(x - 3, y, z - 25, x + 3, y + 1, z - 19, beam);
    box(x - 3, h - 4, z - 31, x + 3, h - 2, z + 8, beam);
    box(x - 2, h - 1, z - 33, x + 2, h, z + 10, timber);
    for (const dz of [-22, 0]) {
      box(x - 6, h, z + dz - 3, x + 6, h + 2, z + dz + 3, post);
      box(x - 8, h + 3, z + dz - 4, x + 8, h + 4, z + dz + 4, timber);
    }
    // 灯臂从两侧墩柱向内院伸出，门扇贴墙时从下方经过。
    const mount = c + s * (half + 12);
    box(mount - 2, 0, z - 1, mount + 2, h + 2, z + 3, post);
    box(mount - 1, h - 3, z, mount + 1, h - 2, z + 17, timber);
  }
  box(c - half - 6, h - 2, z - 24, c + half + 6, h + 1, z - 20, beam);
  const e = half + 17;
  for (let i = 0; i < 6; i++) {
    const y = h + 4 + i * 2, a = z - 34 + 4 * i, b = z + 12 - 4 * i;
    box(c - e, y, a, c + e, y + 1, b, i === 0 ? beam : 0x394252);
    box(c - e, y + 2, a, c + e, y + 2, b, 0xb5c7d8);
  }
  box(c - e - 1, h + 17, z - 13, c + e + 1, h + 19, z - 9, 0x364355);
  box(c - e, h + 20, z - 13, c + e, h + 20, z - 9, 0xd8e3ef);
}

// 门楼统一沿局部 X 跨门，Y=0 落地。外门以一格为心，过院门以两格之间的铰线为心。
// 净空沿用原门洞。大出挑只在柱顶，南入口双阙之间始终开顶，近镜头不设横梁。
type GateKind = 'south' | 'exit' | 'court';
function gateTimber(st: WallStyle, red: boolean) {
  if (st === 'plaster') return [0xc23026, 0x8e1e18, 0xdc4436];
  if (red || st === 'brick') return [PAL.red, PAL.redD, PAL.redL];
  return ARENA_STYLES[st]?.post ?? (st === 'rail' || st === 'stockade'
    ? [PAL.stockade.log, PAL.rail.post, PAL.stockade.logL] : [PAL.wood, PAL.woodD, PAL.woodL]);
}

export function gateHouse(bx: RunBox, st: WallStyle, half: number, h: number, kind: GateKind, red = false, district?: District) {
  const court = kind === 'court', south = kind === 'south', shift = court ? -1 : 0;
  const village = st === 'earth' || st === 'wattle', camp = st === 'stockade' || st === 'rail';
  const snow = st === 'plaster', [wood, dark, lit] = gateTimber(st, red);
  const stone = village ? PAL.earth.base : PAL.stone, base = village ? PAL.earth.baseD : PAL.stoneD;
  const stoneL = village ? PAL.earth.baseL : PAL.stoneL, metal = snow ? 0xd6a452 : camp ? PAL.stockade.rope : PAL.iron;
  const wing = half + (court ? 7 : 10), eave = court ? 5 : 6;
  const span = (a: number, bottom: number, depth: number, top: number, col: number) =>
    bx(-a, bottom, -depth, a + shift, top, depth + shift, col);
  for (const sign of [-1, 1]) {
    const x = sign * (half + 2) + (sign > 0 ? shift : 0);
    const pier = (width: number, bottom: number, depth: number, top: number, col: number) =>
      bx(x - width, bottom, -depth, x + width, top, depth + shift, col);
    // 须弥座分三层收进，柱身比基础退一格，铁箍和承斗横木都从两侧看得见。
    pier(2, 0, 3, 2, base);
    pier(2, 3, 3, 4, stone);
    pier(2, 5, 3, 5, stoneL);
    const shaft = court ? 1 : 2, depth = court ? 2 : 3;
    pier(shaft, 6, depth, h - 6, wood);
    pier(shaft, 7, depth, 8, dark);
    pier(shaft, h - 6, depth, h - 5, metal);
    pier(2, h - 4, 3, h - 3, dark);
    // 过院门伸向外墙一格，让出开门后两侧的净空。
    const bracket = court ? x + sign : x;
    bx(bracket - 4, h - 2, -3, bracket + 4, h - 1, 3 + shift, wood);
    pier(2, h - 1, court ? 3 : eave - 1, h, lit);
    if (south) {
      // 门阙各自收顶。营门用束木桩，村门与宅门用小披檐，均不高过旧柱帽。
      pier(4, h + 1, 4, h + 1, camp ? PAL.ironD : village ? PAL.earth.capD : PAL.tileD);
      pier(camp ? 2 : 3, h + 2, 3, h + 2, camp ? wood : village ? PAL.earth.cap : PAL.tile);
      pier(2, h + 3, 1, h + 3, snow ? 0xe0e7f0 : camp ? lit : village ? PAL.earth.capL : PAL.tileL);
    }
  }
  if (south) return;
  if (!court) {
    span(half + 4, h - 2, 2, h - 1, dark);
    span(half + 5, h, 2, h, wood);
    if (district) return exitCrown(bx, district, half, h);
  }
  if (camp || (village && !court)) {
    // 辕门高低双牙、粗绳缚顶。村口保留黄巾旗的悬挂面和双梁透空轮廓。
    if (court) span(half + 4, h + 1, 2, h + 1, wood);
    span(wing, h + 2, 3, h + 3, dark);
    span(wing - 1, h + 4, 3, h + 4, lit);
    for (const sign of [-1, 1]) {
      const x = sign * (half + 2) + (sign > 0 ? shift : 0);
      bx(x - 2, h, -2, x + 2, h + 6, 2 + shift, wood);
      bx(x - 2, h + 2, -4, x + 2, h + 3, 4 + shift, metal);
      bx(x - 1, h + 7, -1, x + 1, h + 7, 1 + shift, camp ? PAL.iron : lit);
      if (camp) {
        const horn = x + sign * 4;
        bx(horn - 1, h + 4, -2, horn + 1, h + 5, 2 + shift, wood);
        bx(horn - 1, h + 6, -1, horn + 1, h + 6, 1 + shift, lit);
      }
    }
    if (camp) {
      span(5, court ? h + 1 : h - 2, 3, h + 4, PAL.rail.post);
      span(4, court ? h + 2 : h - 1, 3, h + 3, PAL.redD);
      span(1, court ? h + 2 : h, 3, h + 2, PAL.stockade.rope);
    }
    return;
  }
  span(half + 4, h + 1, 3, h + 1, dark);
  if (village) {
    // 村内过院门是低矮直脊。两排厚木封山露在夯土色短檐之外。
    span(wing - 1, h + 2, eave, h + 2, PAL.woodD);
    span(wing - 2, h + 3, eave - 1, h + 3, PAL.earth.capD);
    span(wing - 2, h + 4, 2, h + 4, PAL.earth.cap);
    span(wing - 2, h + 5, 1, h + 5, PAL.earth.capL);
    for (const x of [-wing + 2, wing - 2 + shift]) {
      bx(x - 1, h + 2, -eave, x + 1, h + 3, eave + shift, dark);
      bx(x - 1, h + 4, -3, x + 1, h + 4, 3 + shift, wood);
    }
    return;
  }
  // 寺门和府门用深出檐、收山和一条高脊。两端鸱尾与檐角独立起翘。
  const tile = snow ? PAL.plaster.cap : PAL.tile;
  const peak = snow ? 0xe0e7f0 : PAL.tileL;
  const ridge = h + (court ? 5 : 7);
  span(wing, h + 2, eave, h + 2, snow ? PAL.plaster.capD : PAL.tileD);
  span(wing - 2, h + 3, eave - 1, ridge - 2, tile);
  span(wing - 4, ridge - 1, 3, ridge - 1, snow ? 0xbac7d4 : tile);
  span(wing - 5, ridge, 1, ridge, peak);
  for (const sign of [-1, 1]) {
    const x = sign < 0 ? -wing : wing + shift;
    const tip = x - sign, end = x - sign * 5;
    bx(tip - 1, h + 3, -eave, tip + 1, h + 3, eave + shift, tile);
    bx(end - 1, ridge, -1, end + 1, ridge + 1, 1 + shift, snow ? PAL.plaster.cap : tile);
    bx(end + sign, ridge + 2, -1, end + sign, ridge + 2, 1 + shift, peak);
  }
  if (!court && (snow || st === 'palace')) {
    span(5, h - 2, 3, h + 1, 0xaf803c);
    span(4, h - 1, 3, h, PAL.plaster.capD);
  }
}

/** A single leaf in its hinge's frame. Keep the mouldings on the leaf so they swing with it. */
export function gateLeaf(bx: RunBox, st: WallStyle, width: number, top: number, red: boolean, hinged: boolean) {
  const snow = st === 'plaster', camp = st === 'stockade' || st === 'rail';
  const [wood, dark, lit] = gateTimber(st, red);
  const far = width - 1, face = hinged ? 0 : 1, strap = red || snow ? dark : PAL.ironD;
  if (width < 2) { if (width === 1) bx(0, 1, -1, 0, top, face, wood); return; }
  bx(0, 1, -1, far, top, face, snow ? 0xb82c22 : wood);
  for (let a = 5; a < far - 1; a += 7) bx(a, 2, -1, a, top - 1, face, dark);
  for (const x of [0, far - 1]) bx(x, 1, -1, x + 1, top, face, dark);
  for (const y of [5, top - 5]) {
    bx(0, y, -2, far, y + 1, face + 1, strap);
    for (let a = 1; a < far; a += 8) bx(a, y, -2, a + 1, y + 1, face + 1, snow ? 0xd6a452 : PAL.ironL);
  }
  bx(0, top - 1, -1, far, top, face, lit);
  if (width < 8) return;
  const x = far - 4, y = Math.min(17, Math.floor(top / 2));
  if (camp && !red) {
    // 营门的横撑与绳扎随半扇转动，不能跨缝。
    bx(0, y, -2, far, y + 2, face + 1, PAL.rail.post);
    bx(x, y, -2, x + 1, y + 2, face + 1, PAL.stockade.rope);
    return;
  }
  // 铺首衔环。左右门各有一枚，洞口两侧都能认出。
  const brass = snow ? 0xe8c060 : red ? 0xb08a48 : 0x9c8052;
  bx(x - 2, y - 1, -1, x + 2, y + 3, face, strap);
  bx(x - 1, y + 1, -2, x + 1, y + 2, face + 1, brass);
  for (const a of [x - 1, x + 1]) bx(a, y - 2, -2, a, y, face + 1, brass);
  bx(x - 1, y - 3, -2, x + 1, y - 3, face + 1, brass);
}

function shutGate(bx: RunBox, st: WallStyle, half: number, top: number, south: boolean) {
  bx(-half, 0, -1, half, 0, 1, PAL.stoneD);
  bx(0, 1, -1, 0, top, 1, PAL.woodD);
  for (const s of [-1, 1]) {
    const hinge = s * half;
    gateLeaf((a, y, b, c, t, d, col) => {
      const x0 = hinge - s * a, x1 = hinge - s * c;
      bx(Math.min(x0, x1), y, b, Math.max(x0, x1), t, d, col);
    }, st, half, top, st === 'palace', false);
  }
  if (south) {
    bx(-half + 2, 8, -3, half - 2, 10, -2, PAL.woodL);
    for (const a of [-half + 5, half - 5]) bx(a - 1, 7, -3, a + 1, 11, -2, PAL.ironD);
  }
}

export function southGateFrame(box: B, st: WallStyle, cx: number, z0: number, z1: number, w = 2.6, district?: District) {
  const half = Math.round(M(w) / 2), x = M(cx), z = Math.floor((z0 + z1) / 2);
  const bx: RunBox = (a, y, b, c, t, d, col) => box(x + a, y, z + b, x + c, t, z + d, col);
  box(x - half - 2, -1, z0 - 1, x + half + 2, -1, z1 + 1, st === 'earth' || st === 'wattle' ? PAL.earth.base : PAL.stone);
  gateHouse(bx, st, half, st === 'wattle' || st === 'rail' || st === 'sandbag' ? 35 : 38, 'south');
  if (district) southScreen(bx, district, -half, half, 0, 31, true);
  else shutGate(bx, st, half, 31, true);
}

/** one straight stretch of wall between a0..a1 (cells along the run), b0..b1 across it (shapeBuild.ts builds a shape's walls with it) */
export function wallPiece(box: B, st: WallStyle, along: 'x' | 'z', a0: number, a1: number, b0: number, b1: number, H: number, r: (k: number) => number, salt: number) {
  const bx = (p0: number, y0: number, q0: number, p1: number, y1: number, q1: number, col: number) => along === 'x' ? box(p0, y0, q0, p1, y1, q1, col) : box(q0, y0, p0, q1, y1, p1, col);
  // a subtle broken stretch: drops only 2–4 cells (never low enough to look jumpable!)
  const len = a1 - a0, brk = len > 40 && r(salt) < 0.42 ? { s: a0 + 8 + Math.floor(r(salt + 1) * (len - 40)), n: 14 + Math.floor(r(salt + 2) * 14), d: 2 + Math.floor(r(salt + 3) * 3) } : null;
  const top = (a: number) => brk && a >= brk.s && a < brk.s + brk.n ? H - brk.d : H;
  const segs: Array<[number, number, number]> = []; let s = a0;
  for (let a = a0 + 1; a <= a1 + 1; a++) if (a > a1 || top(a) !== top(s)) { segs.push([s, a - 1, top(s)]); s = a; }
  const ext = ARENA_STYLES[st]; if (ext) { ext.wall(bx, segs, b0, b1, H); return; }   // 11-18: a later region's own walls
  if (st === 'earth') {
    const P = PAL.earth;
    const c0 = b1 - b0 >= 4 ? b0 + 1 : b0, c1 = b1 - b0 >= 4 ? b1 - 1 : b1;
    for (const [p0, p1, h] of segs) {
      // warm weathered sandstone footing (harmonizes with yellow loess, zero cold blue-grey clash)
      bx(p0, 0, b0, p1, 2, b1, P.base);
      bx(p0, 0, b0, p1, 0, b1, P.baseD);
      bx(p0, 2, b0, p1, 2, b1, P.baseL);
      for (let a = p0 + 10; a < p1 - 4; a += 14) bx(a, 0, b0, a, 2, b1, P.baseD);
      // recessed rammed-earth curtain with tamped horizontal courses
      bx(p0, 3, c0, p1, h, c1, P.body);
      bx(p0, 3, c0, p1, 4, c1, P.foot);
      for (let y = 8; y < h - 1; y += 5) bx(p0, y, c0, p1, y, c1, P.seam);
      // 夯土墙分出木构开间。向内收薄墙心，楣木、墙垛和抱柱础仍在原墙带内。
      if (h >= 20) {
        bx(p0, h - 3, b0, p1, h - 2, b1, PAL.woodD);
        bx(p0, h - 1, b0, p1, h, b1, PAL.wood);
        for (let a = p0 + 6; a + 5 <= p1; a += 44) {
          bx(a - 3, 0, b0, a + 3, 4, b1, P.baseD);
          bx(a - 3, 4, b0, a + 3, 4, b1, P.baseL);
          bx(a - 2, 5, b0, a + 2, h - 8, b1, PAL.wood);
          bx(a - 3, h - 7, b0, a + 3, h - 6, b1, PAL.woodD);
          bx(a - 5, h - 5, b0, a + 5, h - 4, b1, PAL.woodL);
        }
      }
      if (h === H) {
        bx(p0, h + 1, b0 - 1, p1, h + 1, b1 + 1, P.capD);
        bx(p0, h + 2, b0, p1, h + 2, b1, P.cap);
        bx(p0, h + 3, c0, p1, h + 3, c1, P.capL);
        // 隔开间一块挑出的压顶石，打断漫长等高的轮廓。
        for (let a = p0 + 6; a + 5 <= p1; a += 44) {
          bx(a - 4, h + 2, b0 - 1, a + 4, h + 2, b1 + 1, P.cap);
          bx(a - 3, h + 3, b0, a + 3, h + 3, b1, P.capL);
        }
      } else bx(p0, h, c0, p1, h, c1, P.top);
    }
  } else if (st === 'brick') {
    const P = PAL.brick;
    const c0 = b1 - b0 >= 4 ? b0 + 1 : b0, c1 = b1 - b0 >= 4 ? b1 - 1 : b1;
    for (const [p0, p1, h] of segs) {
      bx(p0, 0, b0, p1, 2, b1, P.foot);
      bx(p0, 2, b0, p1, 2, b1, PAL.stone);
      bx(p0, 3, c0, p1, h, c1, P.body);
      for (let y = 6; y < h; y += 4) bx(p0, y, c0, p1, y, c1, P.joint);
      for (let y = 3; y < h; y += 4) for (let a = p0 + ((y / 4) % 2 ? 4 : 0); a <= p1; a += 8) {
        bx(a, y + 1, c0, a, Math.min(h, y + 3), c0, P.joint);
        bx(a, y + 1, c1, a, Math.min(h, y + 3), c1, P.joint);
      }
      if (p1 - p0 >= 28) {
        for (let a = p0 + 4; a + 4 <= p1 - 4; a += 44) {
          bx(a, 0, b0, a + 4, h, b1, P.body);
          bx(a, 0, b0, a + 4, 2, b1, P.foot);
          if (h === H) { bx(a - 1, h + 1, b0 - 1, a + 5, h + 2, b1 + 1, P.cap); bx(a, h + 3, b0, a + 4, h + 4, b1, P.capL); }
        }
      }
      if (h === H) {
        bx(p0, h + 1, b0 - 1, p1, h + 2, b1 + 1, P.cap);
        bx(p0, h + 3, c0, p1, h + 3, c1, P.capL);
        for (let a = p0 + 1; a <= p1; a += 4) bx(a, h + 1, b1 + 1, a, h + 1, b1 + 1, P.capL);
      } else bx(p0, h, c0, p1, h, c1, P.top);
    }
  } else if (st === 'wattle') {
    // Tall reinforced village wattle-and-timber stockade fence: woven panel + triple rails + sharpened upper timber stakes
    const P = PAL.wattle, mid0 = b0 + Math.floor((b1 - b0) / 2) - 1, mid1 = mid0 + 2;
    for (const [p0, p1, h] of segs) {
      const panelTop = Math.max(12, h - 7);
      bx(p0, 1, mid0, p1, panelTop, mid1 - 1, P.weave);
      for (let y = 3; y < panelTop; y += 3) bx(p0, y, mid0, p1, y, mid1 - 1, P.weaveD);
      bx(p0, 4, mid0 - 1, p1, 5, mid1, P.rail);
      if (panelTop > 18) bx(p0, Math.round(panelTop * 0.52), mid0 - 1, p1, Math.round(panelTop * 0.52) + 1, mid1, P.rail);
      bx(p0, panelTop - 1, mid0 - 1, p1, panelTop, mid1, P.rail);
      // closely-spaced defensive sharpened timber stakes crowning the fence so it reads unmistakably unjumpable
      for (let a = p0; a <= p1; a += 4) {
        const a1 = Math.min(p1, a + 1), stTop = h - ((a >> 2) % 2);
        bx(a, panelTop + 1, mid0, a1, stTop, mid1 - 1, P.post);
        bx(a, stTop + 1, mid0, a1, stTop + 1, mid1 - 1, P.postL);
      }
      for (let a = p0; a <= p1; a += 9) { const a1 = Math.min(p1, a + 2); bx(a, 0, mid0 - 1, a1, h, mid1, P.post); bx(a, h + 1, mid0 - 1, a1, h + 1, mid1, P.postL); }
      bx(p1 - 2, 0, mid0 - 1, p1, h, mid1, P.post);
    }
  } else if (st === 'rail') {
    // Tall Han Lou-chuan warship bulwark: solid tarred timber hull planking + heavy stanchions + upper battlement parapet
    const P = PAL.rail, m0 = b0 + Math.floor((b1 - b0) / 2) - 1, m1 = m0 + 2;
    for (const [p0, p1, h] of segs) {
      const hh = h - 2, plankTop = Math.max(8, hh - 8);
      bx(p0, 0, m0 - 1, p1, plankTop, m1, P.board);
      for (let y = 4; y <= plankTop; y += 5) bx(p0, y, m0 - 1, p1, y, m1, P.boardD);
      bx(p0, plankTop + 1, m0 - 2, p1, plankTop + 2, m1 + 1, P.rail);
      bx(p0, hh - 2, m0 - 2, p1, hh, m1 + 1, P.rail); bx(p0, hh, m0 - 2, p1, hh, m1 + 1, P.railL);
      for (let a = p0; a <= p1; a += 10) { const a1 = Math.min(p1, a + 2); bx(a, 0, m0 - 1, a1, hh + 2, m1, P.post); bx(a, hh + 3, m0 - 1, a1, hh + 3, m1, P.cap); }
      bx(p1 - 2, 0, m0 - 1, p1, hh + 2, m1, P.post);
    }
  } else if (st === 'stockade') {
    // 乌林营墙以一组粗桩夹三根细桩，绳缚双道横楞。组距取局部整数，负坐标和转角同样交替。
    const P = PAL.stockade;
    for (const [p0, p1, h] of segs) {
      for (let a = p0, i = 0; a <= p1; a += 5, i++) {
        const main = i % 4 === 0, end = Math.min(p1, a + (main ? 4 : 3));
        const t = main ? h + 2 : h - (i % 2 ? 3 : 1), inset = main ? 1 : 2;
        bx(a, 0, b0 + inset, end, t, b1 - inset, main ? P.logD : P.log);
        bx(a, t + 1, b0 + 2, end, t + 2, b1 - 2, main ? PAL.iron : P.logL);
      }
      for (const y of [5, h - 9]) {
        bx(p0, y, b0, p1, y + 2, b1, PAL.rail.post);
        for (let a = p0; a <= p1; a += 20) bx(a, y, b0, Math.min(a + 4, p1), y + 2, b1, P.rope);
      }
    }
  } else {
    // 崔府院墙的白墙面退入朱柱之间，每开间一扇暗色直棂漏窗。墙芯连续，漏窗不能误读成通道。
    const P = PAL.plaster, RED = 0xc23026, REDD = 0x8e1e18, SNOW = 0xe0e7f0;
    const c0 = b0 + 1, c1 = b1 - 1;
    for (const [p0, p1, h] of segs) {
      bx(p0, 0, b0, p1, 3, b1, P.foot);
      bx(p0, 4, b0, p1, 5, b1, P.footD);
      bx(p0, 6, c0, p1, h, c1, P.body);
      if (h >= 20) {
        bx(p0, 6, b0, p1, 7, b1, REDD);
        bx(p0, h - 3, b0, p1, h, b1, RED);
        bx(p0, h - 4, b0, p1, h - 4, b1, REDD);
        for (let a = p0 + 5; a + 5 <= p1; a += 56) {
          bx(a - 2, 4, b0, a + 2, 8, b1, P.foot);
          bx(a - 1, 9, b0, a + 1, h - 9, b1, RED);
          bx(a - 2, h - 8, b0, a + 2, h - 7, b1, REDD);
          bx(a - 4, h - 6, b0, a + 4, h - 5, b1, RED);
          if (a + 37 > p1 || h < 30) continue;
          const mid = a + 28, y = Math.round(h * 0.55);
          bx(mid - 7, y - 4, c0, mid + 7, y + 4, c1, P.cap);
          for (let p = mid - 6; p <= mid + 6; p += 4) bx(p, y - 4, c0, p, y + 4, c1, P.bodyD);
          bx(mid - 8, y - 5, c0, mid + 8, y - 5, c1, P.foot);
          bx(mid - 8, y + 5, c0, mid + 8, y + 5, c1, REDD);
        }
      }
      if (h === H) {
        bx(p0, h + 1, b0 - 2, p1, h + 1, b1 + 2, P.capD);
        bx(p0, h + 2, b0 - 1, p1, h + 2, b1 + 1, P.cap);
        bx(p0, h + 3, b0, p1, h + 3, b1, 0xbac7d4);
        bx(p0, h + 4, b0 + 2, p1, h + 4, b1 - 2, SNOW);
      } else bx(p0, h, b0, p1, h, b1, SNOW);
    }
  }
}

/** Exterior threshold, opening and banner are aligned to the same cell band as the walls. */
export function gateFrame(box: B, st: WallStyle, g: Gate, T: number, Gp: number, banners = true, wallHOverride?: number, district?: District) {
  const along = g.along, half = Math.round(M(g.w) / 2), a = along === 'x' ? M(g.x) : M(g.z);
  const b0 = along === 'x' ? M(PLAY.z0) - Gp - T : (g.out[0] < 0 ? M(PLAY.x0) - Gp - T : M(PLAY.x1) + Gp);
  const b = b0 + Math.floor((T - 1) / 2);
  const bx: RunBox = (x, y, z, x1, y1, z1, col) => along === 'x'
    ? box(a + x, y, b + z, a + x1, y1, b + z1, col)
    : box(b + z, y, a + x, b + z1, y1, a + x1, col);
  const h = Math.max(35, M(wallHOverride ?? wallHOf(st)) + 7);
  const warm = st === 'earth' || st === 'wattle';
  bx(-half - 2, -1, b0 - b - 1, half + 2, -1, b0 + T - b, warm ? PAL.earth.base : PAL.stone);
  bx(-half - 2, -1, b0 + T - b, half + 2, -1, b0 + T - b, warm ? PAL.earth.baseL : PAL.stoneL);
  gateHouse(bx, st, half, h, 'exit', false, g.open ? district : undefined);
  if (warm && g.open && banners && (!district || district === 'hj')) {
    bx(-4, h - 11, 2, 4, h - 3, 2, 0xd4ac30);
    bx(-4, h - 4, 2, 4, h - 3, 2, 0xa4821e);
    bx(-4, h - 14, 2, -1, h - 12, 2, 0xd4ac30);
    bx(2, h - 13, 2, 4, h - 12, 2, 0xa4821e);
    bx(0, h - 10, 2, 0, h - 5, 2, 0xa4821e);
  }
  if (!g.open) shutGate(bx, st, half, h - 3, false);
}

/** one piece of cover, centred on its cell, its long side along x (rot 0) or z (rot 1) */
/** a cover piece's voxels at the origin (act-20: they break now, so they are their own meshes); rubble = the heap it falls to */
export function coverVox(w: { box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | null): unknown }, kind: CoverKind, rot: 0 | 1, rubble = false) {
  const box: B = (x0, y0, z0, x1, y1, z1, col) => { w.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), col); };
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => rot ? box(z0, y0, x0, z1, y1, x1, col) : box(x0, y0, z0, x1, y1, z1, col);
  // 11-18: a later region's cover piece (its own file), and the heap in that region's rubble colours
  const ext = Object.values(ARENA_STYLES).find(s => s?.cover[kind]);
  if (ext) { if (!rubble) { ext.cover[kind]!(bx); return; } const [a, d, l] = ext.rubble; bx(-9, 0, -6, 2, 3, 6, a); bx(-9, 4, -6, 2, 4, 6, l); bx(3, 0, -5, 10, 2, 3, d); bx(-4, 4, -3, 0, 6, 2, d); bx(4, 3, -2, 8, 3, 1, l); return; }
  if (!rubble) { cover(box, { kind, x: 0, z: 0, hx: 0, hz: 0, rot }, () => 0); return; }
  // the heap: low broken blocks in the piece's own materials, flat-topped, axis-aligned
  const stoneish = kind === 'well' || kind === 'mill' || kind === 'stones' || kind === 'stele' || kind === 'trough' || kind === 'rockery' || kind === 'basin' || kind === 'screen', iron = kind === 'chains' || kind === 'bollard';
  const a = stoneish ? PAL.stone : kind === 'ding' ? PAL.bronze : iron ? PAL.iron : PAL.wood, d = stoneish ? PAL.stoneD : kind === 'ding' ? PAL.bronzeD : iron ? PAL.ironD : PAL.woodD, l = stoneish ? PAL.stoneL : kind === 'ding' ? PAL.bronzeL : iron ? PAL.ironL : PAL.woodL;
  bx(-9, 0, -6, 2, 3, 6, a); bx(-9, 4, -6, 2, 4, 6, l); bx(3, 0, -5, 10, 2, 3, d); bx(-4, 4, -3, 0, 6, 2, d); bx(4, 3, -2, 8, 3, 1, l);
  if (kind === 'cart' || kind === 'well') { bx(-12, 0, 5, -2, 1, 7, PAL.woodD); bx(6, 0, -8, 8, 1, 2, PAL.wood); }
}
function cover(box: B, cv: Cover, r: (k: number) => number) {
  const X = M(cv.x), Z = M(cv.z), rot = cv.rot;
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => rot ? box(X + z0, y0, Z + x0, X + z1, y1, Z + x1, col) : box(X + x0, y0, Z + z0, X + x1, y1, Z + z1, col);
  switch (cv.kind) {
    case 'well': {   // 井: warm weathered sandstone apron & curb, windlass frame with neutral charcoal-clay roof
      const ws = PAL.earth.base, wsD = PAL.earth.baseD, wsL = PAL.earth.baseL;
      bx(-11, 0, -11, 11, 1, 11, wsD);
      bx(-10, 2, -10, 10, 9, 10, ws); bx(-10, 9, -10, 10, 10, 10, wsL);
      for (const k of [-4, 4]) { bx(k, 2, 10, k, 9, 10, wsD); bx(k, 2, -10, k, 9, -10, wsD); bx(10, 2, k, 10, 9, k, wsD); bx(-10, 2, k, -10, 9, k, wsD); }
      bx(-7, 2, -7, 7, 10, 7, wsD); bx(-7, 2, -7, 7, 6, 7, PAL.water);
      for (const s of [-1, 1]) bx(s * 11 - 1, 0, -1, s * 11 + 1, 30, 1, PAL.woodD);
      bx(-12, 31, -1, 12, 32, 1, PAL.wood);
      bx(-14, 33, -6, 14, 34, 6, 0x363435); bx(-13, 35, -4, 13, 35, 4, 0x4b4849); bx(-11, 36, -2, 11, 36, 2, 0x625f60);
      bx(-4, 24, -3, 4, 28, 3, PAL.woodL); bx(-1, 14, -1, 1, 23, 1, PAL.woodD); bx(-3, 10, -3, 3, 14, 3, PAL.wood);
      break;
    }
    case 'mill': {   // 石碾: a round-cornered stone bed (notched), a stone roller on it held by a timber frame
      bx(-11, 0, -9, 11, 5, 9, PAL.stone); bx(-9, 0, -11, 9, 5, 11, PAL.stone); bx(-9, 6, -9, 9, 6, 9, PAL.stoneL);
      bx(-7, 7, -4, 7, 14, 4, PAL.stoneD); bx(-6, 15, -3, 6, 15, 3, PAL.stoneL); bx(-7, 7, -4, -7, 14, 4, PAL.stone); bx(7, 7, -4, 7, 14, 4, PAL.stone);
      bx(-9, 10, -1, 9, 11, 1, PAL.woodD); bx(-1, 7, -1, 1, 24, 1, PAL.woodD); bx(-1, 24, -1, 9, 25, 1, PAL.wood);
      break;
    }
    case 'granaryDou': coverGranaryDou(bx); break;
    case 'granaryCabinet': coverGranaryCabinet(bx); break;
    case 'granaryWinnow': coverGranaryWinnowBox(bx); break;
    case 'granaryBarrow': coverGranaryBarrow(bx); break;
    case 'berm': {   // 夯土矮垒（2D 麦坡断壕北岸）：2.2 m 宽、0.9 m 高夯土垒，朝壕（+z）一面插三根短木桩
      const E = PAL.earth;
      bx(-17, 0, -6, 17, 2, 6, E.foot);
      bx(-16, 3, -5, 16, 11, 5, E.body);
      for (const y of [5, 9]) bx(-16, y, -5, 16, y, 5, E.seam);
      bx(-15, 12, -4, 15, 12, 4, E.top);
      // 朝壕一面（+z）插三根短削尖木桩（2×2 粗 + 1×1 浅尖）
      for (const sx of [-11, 0, 11]) {
        bx(sx - 1, 0, 6, sx, 10, 7, PAL.woodD);
        bx(sx - 1, 11, 6, sx - 1, 12, 6, PAL.woodL);
      }
      break;
    }
    case 'cart': {   // 柴车: sturdy Han ox-cart with spoke-banded solid wheels, iron hubs, plank sideboards, bound golden straw bales & sack
      bx(-16, 9, -8, 16, 11, 8, PAL.wood); bx(-16, 12, -8, 16, 15, -7, PAL.woodD); bx(-16, 12, 7, 16, 15, 8, PAL.woodD); bx(-16, 12, -8, -15, 15, 8, PAL.woodD);
      for (let x = -14; x <= 14; x += 6) bx(x, 9, -8, x, 11, 8, PAL.woodD);
      for (const s of [-1, 1]) {
        const z = s * 9;
        bx(-7, 3, z, 7, 13, z + s, PAL.woodD); bx(-5, 1, z, 5, 15, z + s, PAL.woodD); bx(-3, 0, z, 3, 16, z + s, PAL.woodD);
        bx(-5, 4, z, 5, 12, z + s, PAL.wood); bx(-3, 2, z, 3, 14, z + s, PAL.wood);
        bx(-2, 6, z + s, 2, 10, z + s, PAL.iron); bx(-1, 7, z + s, 1, 9, z + s, PAL.ironL);
      }
      bx(16, 0, -6, 26, 2, -5, PAL.woodD); bx(16, 0, 5, 26, 2, 6, PAL.woodD); bx(16, 2, -6, 18, 9, 6, PAL.woodD);
      for (let i = 0; i < 3; i++) {
        const x = -13 + i * 8;
        bx(x, 12, -6, x + 6, 19 + (i % 2) * 2, 6, PAL.straw);
        bx(x, 19 + (i % 2) * 2, -6, x + 6, 19 + (i % 2) * 2, 6, 0xdcc484);
        bx(x, 15, -6, x + 6, 15, 6, PAL.woodD);
      }
      bx(10, 12, -5, 15, 18, 4, 0xc0b08c); bx(11, 18, -4, 14, 18, 3, 0x9e906e);
      break;
    }
    case 'stones': {   // architectural masonry rubble: dressed ashlar blocks + stacked dark broken roof tiles
      bx(-10, 0, -8, 10, 1, 8, PAL.stoneD);
      bx(-10, 2, -8, 3, 7, 7, PAL.stone); bx(-10, 7, -8, 3, 7, 7, PAL.stoneL);
      bx(4, 2, -6, 10, 5, 5, PAL.stoneD); bx(4, 5, -6, 10, 5, 5, PAL.stone);
      bx(-8, 8, -5, 1, 12, 3, PAL.stone); bx(-8, 12, -5, 1, 12, 3, PAL.stoneL);
      bx(3, 6, -4, 9, 8, 2, PAL.tileD); bx(4, 8, -3, 8, 9, 1, PAL.tile);
      bx(-9, 2, 5, -2, 3, 8, PAL.tileD);
      break;
    }
    case 'ding': {   // 香鼎: a square bronze cauldron on four legs, two upright handles, ash inside
      for (const [x, z] of [[-6, -6], [4, -6], [-6, 4], [4, 4]]) bx(x, 0, z, x + 1, 5, z + 1, PAL.bronzeD);
      bx(-8, 5, -8, 7, 16, 7, PAL.bronze); bx(-8, 16, -8, 7, 17, 7, PAL.bronzeL); bx(-6, 14, -6, 5, 17, 5, 0x5c5650);
      bx(-8, 9, -8, 7, 10, 7, PAL.bronzeD); bx(-5, 18, -8, -3, 22, -8, PAL.bronze); bx(2, 18, -8, 4, 22, -8, PAL.bronze); bx(-5, 18, 7, -3, 22, 7, PAL.bronze); bx(2, 18, 7, 4, 22, 7, PAL.bronze);
      break;
    }
    case 'stele': {  // 石碑: a slab on a stone base, a carved frame (two tones)
      bx(-11, 0, -6, 11, 5, 6, PAL.stoneD); bx(-11, 5, -6, 11, 5, 6, PAL.stone);
      bx(-8, 6, -2, 8, 36, 2, PAL.stone); bx(-8, 37, -2, 8, 38, 2, PAL.stoneL); bx(-6, 9, 3, 6, 33, 3, PAL.stoneD); bx(-5, 10, 3, 5, 32, 3, PAL.stone);
      break;
    }
    case 'trough': { // 水槽: a long stone trough with water, on two blocks
      bx(-14, 0, -6, -10, 4, 6, PAL.stoneD); bx(10, 0, -6, 14, 4, 6, PAL.stoneD); bx(-15, 4, -6, 15, 10, 6, PAL.stone); bx(-13, 6, -4, 13, 10, 4, PAL.water); bx(-15, 10, -6, 15, 10, -6, PAL.stoneL); bx(-15, 10, 6, 15, 10, 6, PAL.stoneL);
      break;
    }
    // ---- wp/regB: 乌林水寨 and 崔府
    case 'bollard': {  // 缆桩: a thick tarred mooring post on an iron-bound base, a hawser coiled round its foot
      bx(-7, 0, -7, 7, 3, 7, PAL.rail.post); bx(-7, 3, -7, 7, 3, 7, PAL.ironD);
      bx(-4, 4, -4, 4, 20, 4, PAL.tar); bx(-5, 18, -5, 5, 20, 5, PAL.iron); bx(-4, 21, -4, 4, 22, 4, PAL.ironL); bx(-5, 9, -5, 5, 10, 5, PAL.iron);
      for (const [y, k] of [[4, 0], [6, 1]] as const) { bx(-8, y, -8, 8, y + 1, -6, k ? PAL.strawD : PAL.straw); bx(-8, y, 6, 8, y + 1, 8, k ? PAL.strawD : PAL.straw); bx(-8, y, -6, -6, y + 1, 6, k ? PAL.straw : PAL.strawD); bx(6, y, -6, 8, y + 1, 6, k ? PAL.straw : PAL.strawD); }
      break;
    }
    case 'chains': {   // 铁索盘: a heap of the great chain — links laid flat in coils, two tones, a big iron ring on top
      for (let y = 0, i = 0; y < 9; y += 3, i++) { const h = 13 - i * 3, d = 10 - i * 2; bx(-h, y, -d, h, y + 2, d, i % 2 ? PAL.ironD : PAL.iron); bx(-h + 2, y + 2, -d + 2, h - 2, y + 2, d - 2, PAL.ironL); }
      bx(-4, 9, -1, -3, 15, 1, PAL.iron); bx(3, 9, -1, 4, 15, 1, PAL.iron); bx(-4, 9, -1, 4, 10, 1, PAL.iron); bx(-4, 15, -1, 4, 15, 1, PAL.ironL);
      bx(10, 0, -12, 16, 1, -9, PAL.iron); bx(14, 0, -9, 16, 1, -3, PAL.ironD);
      break;
    }
    case 'barrels': {  // 油桶: three tarred barrels on a pallet, iron hoops, one lying on top
      bx(-15, 0, -8, 15, 1, 8, PAL.wood);
      for (const x of [-9, 1]) { bx(x - 5, 2, -6, x + 5, 14, 6, PAL.rail.board); bx(x - 4, 2, -7, x + 4, 14, 7, PAL.rail.board); for (const y of [4, 11]) { bx(x - 5, y, -7, x + 5, y, 7, PAL.ironD); } bx(x - 4, 15, -6, x + 4, 15, 6, PAL.tar); }
      bx(9, 2, -5, 14, 9, 5, PAL.rail.board); bx(9, 4, -5, 14, 4, 5, PAL.ironD); bx(-6, 16, -4, 6, 21, 4, PAL.rail.boardD); bx(-6, 16, -4, -6, 21, 4, PAL.ironD); bx(6, 16, -4, 6, 21, 4, PAL.ironD);
      break;
    }
    case 'rockery': {  // 假山石: a pile of pale lake stones in big blocks, stepped and set back, one standing tall
      bx(-13, 0, -10, 6, 8, 9, PAL.rock); bx(-13, 8, -10, 6, 8, 9, PAL.rockL); bx(4, 0, -7, 13, 5, 6, PAL.rockD); bx(4, 5, -7, 13, 5, 6, PAL.rock);
      bx(-9, 9, -6, -1, 22, 3, PAL.rock); bx(-9, 22, -6, -1, 22, 3, PAL.rockL); bx(-7, 23, -4, -3, 28, 1, PAL.rockD); bx(-6, 14, 3, -4, 18, 3, PAL.rockD);
      bx(-15, 0, 9, -11, 1, 12, PAL.rockD);
      break;
    }
    case 'screen': {   // 影壁: a short spirit wall on a stone base, a whitewashed panel in a dark frame, a little tiled roof
      bx(-16, 0, -4, 16, 3, 4, PAL.stoneD); bx(-16, 3, -4, 16, 3, 4, PAL.stone);
      bx(-14, 4, -2, 14, 28, 2, PAL.plaster.body); bx(-14, 4, -2, -13, 28, 2, PAL.plaster.cap); bx(13, 4, -2, 14, 28, 2, PAL.plaster.cap); bx(-14, 4, -2, 14, 5, 2, PAL.plaster.cap);
      bx(-8, 12, 3, 8, 20, 3, PAL.plaster.bodyD); bx(-6, 14, 3, 6, 18, 3, PAL.jade);
      bx(-17, 29, -5, 17, 30, 5, PAL.plaster.capD); bx(-15, 31, -3, 15, 32, 3, PAL.plaster.cap); bx(-13, 33, -1, 13, 33, 1, PAL.plaster.capL);
      break;
    }
    case 'basin': {    // 石缸: a big square stone basin full of ice (the snowy night), on a plinth
      bx(-9, 0, -9, 9, 2, 9, PAL.stoneD); bx(-10, 3, -10, 10, 13, 10, PAL.stone); bx(-10, 13, -10, 10, 13, 10, PAL.stoneL); bx(-8, 8, -8, 8, 13, 8, 0xb8c8d8); bx(-6, 13, -6, 6, 13, 6, 0xd8e4ee);
      bx(-10, 7, -10, 10, 7, 10, PAL.stoneD);
      break;
    }
    case 'vaultChest': {
      // 藏刀阁里可劈坏的木箱，铁箍压住箱盖，和墙上的刀架用同一套木色。
      bx(-13, 0, -8, 13, 1, 8, PAL.woodD);
      bx(-12, 2, -7, 12, 12, 7, PAL.wood);
      bx(-13, 12, -8, 13, 12, 8, PAL.woodD);
      bx(-13, 13, -8, 13, 15, 8, PAL.woodL);
      for (const x of [-9, 8]) {
        bx(x, 3, -8, x + 1, 15, -8, PAL.ironD);
        bx(x, 15, -8, x + 1, 15, 8, PAL.ironD);
        bx(x, 3, 8, x + 1, 15, 8, PAL.ironD);
      }
      bx(-2, 9, 8, 2, 12, 8, PAL.bronze);
      break;
    }
  }
  void r;
}
