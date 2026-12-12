// 开始界面（唯一正式版：雪夜 · 破庙 —— 前景环首刀斜插积雪飞红绸 + 远景燃烧残殿火舌浓烟飞雪 + 原版锻铁像素「不见刀」标题 + 无框烟墨 1px 刀口细线轻菜单）
// 其余 4 套早期实验版远景开始界面已归档至 docs/archive/experimental_titles.md。
import { bladeBusy, runRoomBuild } from '../scenes/loadingBlade';
import { bootBusy, bootBlocking } from '../scenes/bootScreen';
import { loadInFrames } from '../engine/buildSteps';
import { language, t } from './i18n';
import * as THREE from 'three';
import { V3, R, onUpdate, canvasTex, camera, scene, view, precompile } from '../engine/world';
import { hitstop, shake, PAUSE } from '../engine/clock';
import { activePad, PAD, padName, syncPadCursor } from './pad';
import { isSteamEdition } from '../../platform/edition';
import { uiFitScale, uiTextScale, uiSafeInsets, uiTexDpr, freeCanvasTex } from './uiScale';
import { BODY_FONT, bodyMidY, bodyText, bodyW, onBodyFontChange } from '../ui3d/bodyFont';
import { makeCanvas } from '../../platform/index';
import { shot } from '../director';
import { applyMood, prepareStageSteps, skyMaterial, currentStage, type Ctx, type SceneDef, type Mood, type Stage } from '../scenes/stage';
import { GRADE } from '../look/post';
import { PXU } from '../look/pixel';
import { PALPHA } from '../engine/particles';
import { setStage, M, AREA, PLAY, SX, SZ } from '../scenes/props';
import { pine, deadTree, plot, tone } from '../scenes/flora';
import { assemble, mirrorLayout, stageLayout } from '../asm/assemble';
import { REGISTRY, LOCALES } from '../asm/registry';
import { withExits, type ExitId } from '../asm/exits';
import { arenaPlan } from '../asm/arena';
import type { Group, Locale, Spec } from '../asm/types';
import { HC, frame, up, column, bracket, hanRoof, beamDown, columnDown, tileHeap, fireBowl, shell, orient } from '../asm/hanmo/hj_temple_kit';
import { disc } from '../asm/hanmo/hj_village_kit';
import { HS, snowPine } from '../asm/hanshan/hs_kit';
import { SNOW, SNOW_D } from '../asm/season';
import { locM } from '../scenes/k_village';
import { VoxChar } from '../look/voxkit';
import { toon } from '../look/toon';
import { pixW, PIX_H } from '../v2/pix';
import type { Overlay } from '../v2/overlay';
import type { UiLayer } from '../ui3d/layer';
import { cue } from '../../audio/cues';
import { wipeTransit } from '../scenes/transWipe';
import { dh } from '../../debug/dh';
import { quad, place, contactShadow, stopOpening } from './opening';
import { TITLE_COUNT } from './titleFlag';
import { TitleFx } from './titleFx';

type P3 = [number, number, number];
type Box4 = [number, number, number, number];
type Vent = { x: number; y: number; z: number; w: number; d: number; h: number; n: number };

export interface TitleDef {
  id: 'snow';
  name: string;
  spec: Partial<Spec> & { locale: string };
  walls?: boolean;
  cover?: boolean;
  exits?: ExitId[];
  dress?(c: Ctx): void;
  mood(m: Mood): Mood;
  stars?: boolean;
  exposure?: number;
  bloomT?: number;
  sat?: number;
  vig?: number;
  sword: { at: [number, number]; yaw: number; tiltX: number; tiltZ: number; wind?: number };
  cam: { a: P3; b: P3; period: number; fov: number; ny: number; focusY?: number };
  ui: 'left' | 'right';
  fx: {
    snow: { n: number; box: Box4; col?: number };
    fire: Array<{ at: P3; col: number; i: number; d: number }>;
    blaze: { vents: Vent[]; smoke: P3[]; sparks: Box4; n?: number };
  };
}

// ------------------------------------------------------------------ the burning hall of 雪夜 · 破庙 (canonical clean Title Screen)
const HALL: [number, number] = [0, -17.6];
const hallM = (lx: number, y: number, lz: number): P3 => locM(M(HALL[0]), M(HALL[1]), 0, lx, y, lz);
function xyz(p: P3) { return { x: p[0], y: p[1], z: p[2] }; }
const TITLE_VENTS: Vent[] = [
  // Only the distant Main Hall burns quietly behind the north courtyard gate — zero foreground clutter or menu-side fires
  { ...xyz(hallM(0, 9, -32)), w: 1.65, d: 0.35, h: 2.25, n: 24 },
  { ...xyz(hallM(-55, 31, -32)), w: 0.90, d: 0.25, h: 1.45, n: 12 },
  { ...xyz(hallM(-36, 72, 18)), w: 1.85, d: 1.5, h: 2.75, n: 28 },
  { ...xyz(hallM(58, 9, -6)), w: 1.15, d: 0.55, h: 1.15, n: 10 },
  { ...xyz(hallM(0, 39, -17)), w: 0.72, d: 0.72, h: 1.25, n: 8 },
];
const TITLE_SMOKE: P3[] = [
  [-2.3, 6.4, -16.6], [0.2, 3.6, -19.6], [4.0, 2.2, -18.2],
];
const TITLE_FIRES: Array<{ at: P3; col: number; i: number; d: number }> = [
  { at: [0.2, 2.6, -14.6], col: 0xff7230, i: 15, d: 26 },
];

/** Canonical clean Title Screen burning hall (only the distant ruined hall burns; strips Yellow Turban banners cleanly). */
function burnTitleHall(c: Ctx) {
  const B = frame(c.w, HALL[0], HALL[1], 0);
  B(-50, 70, 4, -22, 96, 34, null);
  for (const z of [10, 20, 30]) B(-50, 72, z, -22, 73, z + 1, HC.char);
  B(-44, 70, 4, -42, 73, 32, HC.charL); B(-34, 8, 22, -24, 10, 24, HC.char);
  B(-50, 70, 15, -48, 85, 21, HC.char);
  B(-62, 30, -37, -48, 44, -34, null); B(-62, 30, -38, -48, 44, -38, HC.char); B(-64, 45, -34, -46, 46, -33, HC.char);
  B(-64, 47, -34, -46, 54, -34, HC.charL); B(-60, 55, -34, -50, 58, -34, HC.charL);
  B(-16, 44, -34, -11, 52, -34, HC.charL); B(11, 44, -34, 16, 52, -34, HC.charL);
  B(-10, 44, -33, 10, 51, -33, null); B(-10, 52, -33, 10, 52, -33, HC.char);
  B(-12, 8, -33, 12, 8, -29, HC.ember, 1); B(-6, 8, -28, 6, 8, -26, HC.ember, 1);
  B(52, 8, -8, 66, 8, -2, HC.ember, 1);
  // Strip Yellow Turban yellow banners, yellow altar cloth & 甲子 chalk cleanly
  B(-29, 12, -33, -19, 60, -33, null); B(19, 10, -33, 29, 60, -33, null); B(-12, 42, -33, 12, 61, -33, null);
  B(22, 12, -34, 50, 36, -34, HC.earth); for (let y = 13; y < 36; y += 6) B(22, y, -34, 50, y, -34, HC.earthD);
  B(-16, 13, -26, 16, 13, -8, HC.stoneD); B(-16, 8, -5, 16, 13, -5, HC.stoneD);
  B(-10, 14, -22, 10, 14, -12, HC.char); B(-6, 14, -19, 6, 14, -15, HC.ember, 1);
  // Clear static blocky voxel fire cones inside the bronze ding & front fire bowls (live pixel flames roar above)
  B(-9, 40, -26, 9, 47, -8, null); B(-6, 39, -23, 6, 39, -11, HC.ember, 1);
  for (const s of [-1, 1]) {
    B(s * 28 - 4, 10, 35, s * 28 + 4, 16, 43, null);
    B(s * 28 - 4, 9, 35, s * 28 + 4, 9, 43, HC.ember, 1);
  }
  // Title-only fresh luminous winter snow pass: lift courtyard snow drifts & wall caps to crisp pure moonlit white
  for (const cell of c.w.cells.values()) {
    if (cell.g > 0) continue;
    if (cell.c === SNOW) cell.c = 0xf6faff;
    else if (cell.c === SNOW_D) cell.c = 0xe0eaf8;
  }
}

// ------------------------------------------------------------------ the burning Hanshan Forge Manor (for 4-shot Opening CG)
export const COMPOUND_VENTS: Vent[] = [
  // Main Hall (exact canonical title-snow silhouette + bronze ding hearth)
  { ...xyz(hallM(0, 9, -32)), w: 1.7, d: 0.35, h: 2.35, n: 26 },
  { ...xyz(hallM(-55, 31, -32)), w: 0.95, d: 0.25, h: 1.55, n: 12 },
  { ...xyz(hallM(-36, 72, 18)), w: 2.0, d: 1.6, h: 3.05, n: 32 },
  { ...xyz(hallM(58, 9, -6)), w: 1.2, d: 0.6, h: 1.25, n: 12 },
  { ...xyz(hallM(0, 39, -17)), w: 0.78, d: 0.78, h: 1.35, n: 10 },
  // West Burning Forge Wing (西铸坊 — collapsed northern eaves, charred bay embers & spilled hearth cleanly clear of father)
  { x: -8.3, y: 3.0, z: -6.8, w: 2.1, d: 1.8, h: 2.85, n: 24 },
  { x: -8.0, y: 0.42, z: -7.1, w: 1.45, d: 1.25, h: 1.75, n: 16 },
  { x: -4.95, y: 0.06, z: -1.75, w: 0.68, d: 0.60, h: 0.88, n: 10 },
  // East Burning Living Wing (东厢焚廊 — collapsed blazing eaves, burning veranda & low smoldering NE beam clear of Title menu)
  { x: 8.6, y: 3.0, z: -6.2, w: 2.1, d: 1.8, h: 2.85, n: 24 },
  { x: 7.5, y: 0.95, z: -3.2, w: 1.25, d: 0.95, h: 1.75, n: 14 },
  { x: 4.95, y: 0.14, z: -9.15, w: 1.15, d: 0.50, h: 0.82, n: 10 },
  // Courtyard North Gate Braziers (west standing iron fire bowl + low smoldering east toppled coals)
  { x: -2.8, y: 0.72, z: -11.4, w: 0.42, d: 0.42, h: 1.05, n: 9 },
  { x: 3.65, y: 0.06, z: -10.65, w: 0.48, d: 0.46, h: 0.48, n: 7 },
];
export const COMPOUND_SMOKE: P3[] = [
  [-2.3, 6.4, -16.6], [0.2, 3.6, -19.6], [4.0, 2.2, -18.2],
  [-8.2, 5.1, -6.8], [-9.2, 4.9, -4.4],
  [8.6, 5.0, -6.2], [7.5, 3.2, -3.2],
];
export const COMPOUND_FIRES: Array<{ at: P3; col: number; i: number; d: number }> = [
  { at: [0.2, 2.6, -14.6], col: 0xff7230, i: 15, d: 26 },
  { at: [-6.4, 2.5, -5.2], col: 0xff6e28, i: 10, d: 18 },
  { at: [6.8, 2.5, -5.0], col: 0xff6a26, i: 10, d: 18 },
];

/** Clean 1-cell winter snow blanket on unburned top voxels inside a local box region (melts away near fire/embers). */
function capSnow(w: Ctx['w'], wx0: number, wz0: number, wx1: number, wz1: number, yMin: number, yMax: number, meltPts: Array<[number, number, number]>) {
  const X0 = M(wx0), X1 = M(wx1), Z0 = M(wz0), Z1 = M(wz1);
  for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) {
    const px = X * 0.07, pz = Z * 0.07;
    if (meltPts.some(([mx, mz, mr]) => (px - mx) ** 2 + (pz - mz) ** 2 < mr * mr)) continue;
    for (let Y = yMax; Y >= yMin; Y--) {
      const c = w.get(X, Y, Z);
      if (!c) continue;
      if (c.g > 0 || c.c === HC.char || c.c === HC.ember) break;
      if (!w.has(X, Y + 1, Z)) w.set(X, Y + 1, Z, ((X + Z) & 3) === 0 ? SNOW_D : SNOW);
      break;
    }
  }
}

const MANOR_BOWL_Z = 21;

/** Complete burning Hanshan Forge Compound (extending title-snow with West Burning Forge Wing, East Burning Wing & Courtyard ruins). */
function burnHanshanCompound(c: Ctx) {
  const w = c.w;
  // ── 1. Main Burning Hall (exact canonical title-snow silhouette + strip Yellow Turban talismans into Hanshan family hall) ──
  const B = frame(w, HALL[0], HALL[1], 0);
  B(-50, 70, 4, -22, 96, 34, null);
  for (const z of [10, 20, 30]) B(-50, 72, z, -22, 73, z + 1, HC.char);
  B(-44, 70, 4, -42, 73, 32, HC.charL); B(-34, 8, 22, -24, 10, 24, HC.char);
  B(-50, 70, 15, -48, 85, 21, HC.char);
  B(-62, 30, -37, -48, 44, -34, null); B(-62, 30, -38, -48, 44, -38, HC.char); B(-64, 45, -34, -46, 46, -33, HC.char);
  B(-64, 47, -34, -46, 54, -34, HC.charL); B(-60, 55, -34, -50, 58, -34, HC.charL);
  B(-16, 44, -34, -11, 52, -34, HC.charL); B(11, 44, -34, 16, 52, -34, HC.charL);
  B(-10, 44, -33, 10, 51, -33, null); B(-10, 52, -33, 10, 52, -33, HC.char);
  B(-12, 8, -33, 12, 8, -29, HC.ember, 1); B(-6, 8, -28, 6, 8, -26, HC.ember, 1);
  B(52, 8, -8, 66, 8, -2, HC.ember, 1);
  // Replace Yellow Turban yellow banners, yellow altar cloth & 甲子 chalk on main hall with scorched Han forge manor timber & embers
  B(-29, 12, -33, -19, 60, -33, null); B(19, 10, -33, 29, 60, -33, null); B(-12, 42, -33, 12, 61, -33, null);
  B(22, 12, -34, 50, 36, -34, HC.earth); for (let y = 13; y < 36; y += 6) B(22, y, -34, 50, y, -34, HC.earthD);
  B(-16, 13, -26, 16, 13, -8, HC.stoneD); B(-16, 8, -5, 16, 13, -5, HC.stoneD);
  B(-10, 14, -22, 10, 14, -12, HC.char); B(-6, 14, -19, 6, 14, -15, HC.ember, 1);
  B(-9, 40, -26, 9, 47, -8, null); B(-6, 39, -23, 6, 39, -11, HC.ember, 1);
  // The two temple braziers left less than a metre between their rims and
  // the gate wall. Seat them on the hall dais, clear of both exit lanes.
  for (const x of [-28, 28]) {
    B(x - 7, 0, 32, x + 7, 16, 46, null);
    fireBowl(up(B, 8), x, MANOR_BOWL_Z, false, 6);
    B(x - 4, 17, MANOR_BOWL_Z - 4, x + 4, 17, MANOR_BOWL_Z + 4, HC.ember, 1);
  }

  // ── 2. West Burning Forge Wing (西铸坊, centered at [-8.6, -4.6], facing +x into courtyard) ──
  {
    const F = frame(w, -8.6, -4.6, 1), UF = up(F, 4);
    // Clear existing plain earth wall segment behind forge so forge fuses cleanly with compound wall
    F(-66, 0, -34, 66, 48, 30, null);
    // Stone plinth & wide courtyard stone entry steps
    shell(F, -66, -1, -34, 66, 3, 30, HC.stone, HC.slab);
    for (let x = -62; x <= 62; x += 10) F(x, 3, -32, x, 3, 28, HC.joint);
    F(-66, 3, 28, 66, 3, 30, HC.stoneL);
    F(-18, -1, 31, 18, 1, 37, HC.stone); F(-18, 2, 31, 18, 2, 34, HC.stoneL);
    // Dark trodden forge floor with soot around the brick furnace
    F(-62, 3, -30, 62, 3, 24, HS.floor);
    F(-22, 3, -28, 12, 3, -4, HS.floorS);
    // Brick-footed rammed-earth back wall & end walls (north end partially breached & charred)
    const fWall = (x0: number, z0: number, x1: number, z1: number, topY: number) => {
      F(x0, 4, z0, x1, 13, z1, HS.brick); for (const y of [7, 10]) F(x0, y, z0, x1, y, z1, HS.brickJ); F(x0, 13, z0, x1, 13, z1, HS.brickL);
      F(x0, 14, z0, x1, topY, z1, HC.earth); for (let y = 19; y < topY; y += 6) F(x0, y, z0, x1, y, z1, HC.earthD);
    };
    fWall(-64, -34, 24, -30, 44);
    fWall(25, -34, 64, -30, 28);
    F(25, 24, -34, 58, 28, -30, HC.char);
    fWall(-66, -30, -62, 26, 44);
    fWall(62, -30, 66, 12, 24); F(62, 21, -24, 66, 24, 12, HC.char);
    // Front red Han pillars: south two standing with visible dougong brackets under beam; north two snapped & charred by fire!
    for (const x of [-58, -20]) { column(UF, x, 24, 30); bracket(UF, x, 24, 31); }
    column(UF, 18, 24, 28, { broken: true, char: true });
    column(UF, 56, 24, 16, { broken: true, char: true });
    F(-64, 42, 21, 16, 44, 27, HC.woodD); F(-64, 43, 27, 16, 43, 27, HC.redD); F(10, 42, 21, 16, 44, 27, HC.char);
    // Half-collapsed Han tiled roof (intact over south/forge bay, broken & burning on north half)
    hanRoof(F, -72, 18, -40, 32, 45, [[0, 3], [7, 3], [7, 3]], 1, { cut1: true });
    // Charred rafters & blazing ember beds on the collapsed north bay
    for (const z of [-20, -6, 10]) F(18, 44, z, 42, 45, z + 2, HC.char);
    F(20, 4, -22, 54, 4, 14, HC.char);
    F(24, 5, -18, 48, 5, 8, HC.ember, 1);
    beamDown(UF, 18, 56, 18, 0, HC.char);
    tileHeap(UF, 46, -10, 14, 10, 2);
    // Brick forging furnace (锻炉) + glowing mouth + tall brick chimney piercing the roof!
    UF(-18, 0, -29, 6, 15, -13, HS.brick);
    for (const y of [4, 8, 12]) UF(-18, y, -29, 6, y, -13, HS.brickJ);
    UF(-11, 2, -17, -1, 9, -13, null);
    UF(-11, 2, -18, -1, 9, -18, HS.fireD, 1); UF(-10, 3, -18, -2, 8, -18, HS.fireO, 1); UF(-8, 3, -18, -4, 6, -18, HS.fire, 1);
    UF(-11, 2, -17, -1, 2, -13, HS.fireO, 1);
    UF(-12, 10, -13, 0, 10, -12, HS.ironL);
    UF(-16, 16, -29, 4, 22, -18, HS.brick); UF(-12, 23, -29, 0, 64, -22, HS.brick);
    for (let y = 28; y < 62; y += 6) UF(-12, y, -29, 0, y, -22, HS.brickJ);
    UF(-13, 65, -30, 1, 65, -21, HS.brickL); UF(-12, 60, -29, 0, 64, -22, HS.sootB);
    // Box bellows (风箱) on two dressed stone piers left of the furnace
    UF(-46, 0, -24, -43, 10, -18, HS.stoneD); UF(-28, 0, -24, -25, 10, -18, HS.stoneD);
    UF(-47, 11, -25, -24, 18, -17, 0x7a6248);
    for (const a of [-41, -30]) UF(a, 11, -25, a, 18, -17, HS.iron);
    UF(-54, 14, -22, -48, 15, -21, HC.woodL); UF(-23, 13, -22, -19, 15, -20, HC.clay);
    // Anvil on oak stump + iron hammer + stone quenching trough
    disc(UF, -6, 2, 4, 0, 4, 0x5a4632); disc(UF, -6, 2, 4, 4, 4, 0xa48a5e);
    UF(-10, 5, 0, -2, 8, 4, HS.iron); UF(-12, 8, 1, -11, 8, 3, HS.ironL);
    UF(-7, 9, 2, -7, 9, 6, HC.woodL); UF(-8, 9, 1, -6, 10, 2, HS.ironD);
    UF(10, 0, 2, 26, 6, 9, HS.stone); UF(12, 4, 4, 24, 6, 7, null); UF(12, 4, 4, 24, 4, 7, HC.water);
    // Ransacked blade rack (half-empty: raiders stole the 30 blades!) + charcoal heap
    for (const a of [-56, -34]) UF(a, 0, 4, a + 1, 18, 6, HC.woodD);
    UF(-56, 6, 5, -33, 7, 5, HC.wood); UF(-56, 15, 5, -42, 16, 5, HC.char);
    for (const a of [-52, -46, -38]) { UF(a, 3, 5, a + 1, 17, 5, HS.ground); UF(a + 1, 3, 5, a + 1, 17, 5, HS.edge); }
    UF(8, 0, -28, 22, 5, -20, HS.coal); UF(11, 6, -28, 19, 8, -23, HS.coalL);
  }

  // ── 3. East Burning Living Quarters & Collapsed Wing (东厢焚廊, centered at [9.0, -4.8], facing -x into courtyard) ──
  {
    const E = frame(w, 9.0, -4.8, 3), UE = up(E, 4);
    E(-68, 0, -34, 68, 48, 30, null);
    shell(E, -66, -1, -34, 66, 3, 30, HC.stone, HC.slab);
    for (let x = -62; x <= 62; x += 10) E(x, 3, -32, x, 3, 28, HC.joint);
    E(-66, 3, 28, 66, 3, 30, HC.stoneL);
    E(-18, -1, 31, 18, 1, 37, HC.stone); E(-18, 2, 31, 18, 2, 34, HC.stoneL);
    // Rammed-earth walls (south-center bay collapsed & glowing with fire inside the breached chamber!)
    const eWall = (x0: number, z0: number, x1: number, z1: number, topY: number) => {
      E(x0, 4, z0, x1, 11, z1, HC.stoneD);
      E(x0, 12, z0, x1, topY, z1, HC.earth); for (let y = 17; y < topY; y += 6) E(x0, y, z0, x1, y, z1, HC.earthD);
    };
    eWall(-64, -34, -10, -30, 30); E(-58, 26, -34, -10, 30, -30, HC.char);
    eWall(-9, -34, 64, -30, 44);
    eWall(-66, -30, -62, 14, 24); eWall(62, -30, 66, 26, 44);
    // Glowing breached doorway & burning timber window frames in the standing wall
    E(12, 4, -29, 34, 28, -26, HC.char); E(16, 5, -28, 30, 10, -25, HC.ember, 1); E(19, 11, -28, 27, 15, -26, HC.flame, 1);
    E(42, 16, -29, 54, 28, -27, HC.char); E(44, 18, -28, 52, 24, -27, HC.ember, 1);
    // Front colonnade: north two pillars intact with visible dougong brackets under beam; south two snapped & charred!
    for (const x of [18, 56]) { column(UE, x, 24, 30); bracket(UE, x, 24, 31); }
    column(UE, -18, 24, 26, { broken: true, char: true });
    column(UE, -56, 24, 15, { broken: true, char: true });
    E(-14, 42, 21, 64, 44, 27, HC.woodD); E(-14, 43, 27, 64, 43, 27, HC.redD); E(-14, 42, 21, -8, 44, 27, HC.char);
    // Half-collapsed Han tiled roof (intact north half, jagged burning collapse on south half)
    hanRoof(E, -16, 72, -40, 32, 45, [[0, 3], [7, 3], [7, 3]], 1, { cut0: true });
    for (const z of [-20, -4, 12]) E(-44, 44, z, -16, 45, z + 2, HC.char);
    E(-56, 4, -24, -14, 4, 16, HC.char);
    E(-50, 5, -18, -18, 5, 10, HC.ember, 1);
    tileHeap(UE, -42, 4, 14, 10, 3);
    beamDown(UE, -54, -14, 20, 0, HC.char);
    // Grounded fallen column resting directly on courtyard snow outside the collapsed south plinth edge (zero floating cells!)
    columnDown(E, -58, -22, 34);
    // Overturned supply crates & split grain sacks on the east veranda steps
    UE(34, 0, 10, 44, 8, 18, HC.wood); UE(34, 4, 10, 44, 4, 18, HC.woodD);
    UE(46, 0, 14, 54, 6, 20, HC.sack); UE(48, 0, 21, 56, 2, 24, HC.grain);
  }

  // ── 4. Courtyard Gate Fire Bowls, Kicked-Over Forge Brazier, Fallen Burning Beam & Ransacked Crates ──
  {
    const C = frame(w, 0, 0, 0);
    // Flanking iron fire bowls at the north courtyard gate (west roaring with shader flame, east toppled spilling coals!)
    fireBowl(C, M(-2.8), M(-11.4), false, 7);
    C(M(-2.8) - 4, 10, M(-11.4) - 4, M(-2.8) + 4, 10, M(-11.4) + 4, HC.ember, 1);
    // East toppled brazier spilling glowing charcoal
    const ex = M(2.9), ez = M(-11.4);
    C(ex - 4, -1, ez - 4, ex + 4, 1, ez + 4, HC.stoneD); C(ex - 3, 2, ez - 3, ex + 3, 5, ez + 3, HC.stone);
    C(ex + 5, 0, ez + 3, ex + 12, 4, ez + 10, HC.iron); C(ex + 6, 1, ez + 4, ex + 11, 3, ez + 9, HC.ash);
    C(ex + 10, 0, ez + 8, ex + 16, 1, ez + 14, HC.ember, 1);

    // Kicked-over forge iron brazier & glowing charcoal/ash spilled onto the snow south of forge steps ([-5.35, -1.85], cleanly separated from father's head!)
    const bx = M(-5.35), bz = M(-1.85);
    C(bx - 5, 0, bz - 4, bx + 2, 4, bz + 3, HC.iron); C(bx - 4, 1, bz - 3, bx + 1, 3, bz + 2, HC.char);
    C(bx + 2, 0, bz - 3, bx + 13, 0, bz + 8, HC.ash);
    C(bx + 3, 0, bz - 1, bx + 10, 0, bz + 5, HC.ember, 1);

    // Fallen smoldering charred roof beam + scattered tiles tucked in NE courtyard ([4.85, -9.1], keeping right Title menu super clean!)
    const fx = M(4.85), fz = M(-9.1);
    beamDown(C, fx - 22, fx + 20, fz, 0, HC.char);
    C(fx - 9, 1, fz - 2, fx + 10, 2, fz + 2, HC.ember, 1);
    tileHeap(C, fx + 14, fz + 11, 9, 6, 2);

    // Toppled wooden forge hand-cart & splintered spokes along east courtyard edge ([5.2, -1.0])
    const cx = M(5.2), cz = M(-1.0);
    C(cx - 8, 0, cz - 5, cx + 6, 2, cz + 5, HC.woodD); C(cx - 7, 3, cz - 4, cx + 5, 4, cz + 4, HC.wood);
    C(cx - 10, 0, cz - 1, cx - 8, 5, cz + 2, HC.char); C(cx + 6, 0, cz + 2, cx + 14, 1, cz + 3, HC.woodD);
    // Cracked stone courtyard lantern beside west forge south corner ([-5.5, 0.8])
    const lx = M(-5.5), lz = M(0.8);
    C(lx - 3, 0, lz - 3, lx + 3, 1, lz + 3, HC.stoneD); C(lx - 2, 2, lz - 2, lx + 2, 8, lz + 2, HC.stone);
    C(lx - 3, 9, lz - 3, lx + 3, 10, lz + 3, HC.stoneL);
    C(lx + 4, 0, lz + 2, lx + 9, 4, lz + 7, HC.stone); C(lx + 5, 1, lz + 3, lx + 8, 3, lz + 6, HC.ember, 1);

    // Ransacked wooden weapon crate & splintered blade rack in NW courtyard ([-2.4, -8.8]) with dropped unfinished iron blades!
    const rx = M(-2.4), rz = M(-8.8);
    C(rx - 9, 0, rz - 5, rx + 5, 6, rz + 4, HC.woodD); C(rx - 8, 1, rz - 4, rx + 4, 6, rz + 3, null);
    C(rx - 7, 1, rz - 3, rx + 3, 1, rz + 2, HC.wood);
    // Dropped gleaming unfinished ring-pommel blades lying across the snow
    for (const [dx, dz, len] of [[-1.6, -7.9, 14], [1.2, -5.8, 12], [-4.0, -2.5, 13], [3.6, -2.2, 11]] as const) {
      const kx = M(dx), kz = M(dz);
      C(kx, 0, kz, kx + len, 0, kz + 1, HS.ground);
      C(kx + 2, 0, kz, kx + len, 0, kz, HS.edge);
      C(kx - 2, 0, kz - 1, kx, 0, kz + 2, HC.woodD);
    }
    // Outer winter pines placed outward clear of the 2x axis wing slots so trunks & crowns never clash with manor walls/pavilions
    for (const [px, pz, h, sd] of [
      [-18.0, -9.4, 68, 1], [-18.6, -1.6, 62, 2], [-17.8, 5.2, 58, 3],
      [18.2, -9.2, 66, 4], [18.8, -1.4, 60, 5], [18.0, 5.4, 56, 6],
    ] as const) {
      snowPine(w, M(px), 0, M(pz), h, sd);
    }
  }

  // ── 5. Fresh winter snow cap on all unburned new roofs, walls & pine boughs (melts cleanly around active fires!) ──
  const melt: Array<[number, number, number]> = [
    [-8.2, -6.8, 3.2], [-7.2, -5.6, 2.2], [-5.35, -1.85, 1.8],
    [8.6, -6.2, 3.2], [7.4, -3.2, 2.2], [4.85, -9.1, 2.0],
    [-2.8, -11.4, 1.4], [3.5, -11.0, 1.5],
  ];
  capSnow(w, -21.0, -14.5, -5.5, 7.5, 2, 72, melt);
  capSnow(w, 5.5, -14.5, 21.0, 7.5, 2, 72, melt);
}

export const TITLES: TitleDef[] = [
  {
    id: 'snow',
    name: '雪夜 · 破庙',
    spec: { locale: 'hj_temple', layout: 'axis', mirror: false, landmark: 'hj_canhall', season: 'winter', time: 'dusk', weather: 'snow', seed: 5 },
    walls: true,
    cover: false,
    exits: ['back'],
    dress: burnTitleHall,
    mood: m => ({
      ...m,
      bg: 0x0e182c, fog: 0x16243a, fogD: 0.020,
      skyTop: 0x0a1326, skyMid: 0x142440, skyHor: 0x2c4266,
      // Serene cold full moon framed cleanly in the deep winter night sky
      skyDisc: [0.095, 0.172, -1], skyDiscCol: [0.35, 0.39, 0.47],
      // True midnight hemisphere (keeps dayK ~0.08 so Dunhuang stays in moody winter-night atmosphere)
      hemiSky: 0x5c76a4, hemiGround: 0x3b4860, hemiI: 1.08,
      // Steep overhead silver moonlight keeps horizontal snow crisp white while vertical stone walls stay moody night-dark
      moon: 0xe6f1ff, moonI: 2.05, key: 0x7c98c6, keyI: 0.34, moonPos: [-7, 19, 2],
    }),
    exposure: 1.28,
    bloomT: 1.36,
    vig: 0.52,
    sword: { at: [-2.55, 6.6], yaw: 0.32, tiltX: 0.06, tiltZ: -0.13, wind: 0.55 },
    cam: { a: [-2.2, 0.82, 11.7], b: [-1.45, 0.94, 11.3], period: 68, fov: 32, ny: -0.28, focusY: 0.74 },
    ui: 'right',
    fx: {
      snow: { n: 1150, box: [-15, 15, -22, 18] },
      fire: TITLE_FIRES,
      blaze: { vents: TITLE_VENTS, smoke: TITLE_SMOKE, sparks: [-8, 8, -21, -12], n: 110 },
    },
  },
];
if (TITLES.length !== TITLE_COUNT) console.warn('[title] TITLE_COUNT out of step');

// ================================================================== pooled scene effects
function pointMat(size: number, additive: boolean, opacity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, uSize: { value: size }, uArtH: PXU.uArtH, uOp: { value: opacity } },
    fog: true, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `uniform float uSize, uArtH; attribute vec3 color; varying vec3 vC;
      #include <fog_pars_vertex>
      void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; vC = color;
        gl_PointSize = clamp(uSize * projectionMatrix[1][1] * uArtH * 0.5 / max(0.1, -mvPosition.z), 1.0, 3.0);
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uOp; varying vec3 vC;
      #include <fog_pars_fragment>
      void main(){ gl_FragColor = vec4(vC, uOp);
        #include <fog_fragment>
      }`,
  });
}

export class Snow {
  readonly pts: THREE.Points; private n: number; private p: Float32Array; private ph: Float32Array; private v: Float32Array; private pos: THREE.BufferAttribute;
  constructor(n: number, private box: Box4, col = 0xe8eef8) {
    this.n = n; this.p = new Float32Array(n * 3); this.ph = new Float32Array(n); this.v = new Float32Array(n);
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(this.p, 3); this.pos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos);
    const c = new Float32Array(n * 3), cc = new THREE.Color(col);
    for (let i = 0; i < n; i++) { const k = 0.8 + 0.2 * Math.random(); c[i * 3] = cc.r * k; c[i * 3 + 1] = cc.g * k; c[i * 3 + 2] = cc.b * k; this.spawn(i, R(0, 9)); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.pts = new THREE.Points(g, pointMat(0.055, false, 0.9)); this.pts.frustumCulled = false; this.pts.renderOrder = 6;
  }
  private spawn(i: number, y: number) { const b = this.box; this.p[i * 3] = R(b[0], b[1]); this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = R(b[2], b[3]); this.ph[i] = R(0, 6.28); this.v[i] = R(0.55, 0.95); }
  update(dt: number, t: number, gust = 0) {
    const P = this.p;
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3; P[i3 + 1] -= this.v[i] * dt; P[i3] += (0.35 + 0.55 * gust + 0.25 * Math.sin(t * 0.6 + this.ph[i])) * dt; P[i3 + 2] += 0.12 * Math.sin(t * 0.8 + this.ph[i] * 1.7) * dt;
      if (P[i3 + 1] < 0) this.spawn(i, R(8, 9.5)); else if (P[i3] > this.box[1]) P[i3] = this.box[0];
    }
    this.pos.needsUpdate = true;
  }
  dispose() { this.pts.parent?.remove(this.pts); this.pts.geometry.dispose(); (this.pts.material as THREE.Material).dispose(); }
}

class Embers {
  readonly pts: THREE.Points; private n: number; private p: Float32Array; private c: Float32Array; private sz: Float32Array; private life: Float32Array; private age: Float32Array; private ph: Float32Array;
  private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute;
  constructor(n: number, private box: Box4, private rise?: { at: Array<[number, number, number, number, number]>; wind: number }, private venom = false) {
    this.n = n; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.sz = new Float32Array(n); this.life = new Float32Array(n); this.age = new Float32Array(n); this.ph = new Float32Array(n);
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(this.p, 3); this.pos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos);
    this.col = new THREE.BufferAttribute(this.c, 3); this.col.setUsage(THREE.DynamicDrawUsage); g.setAttribute('color', this.col);
    for (let i = 0; i < n; i++) { this.sz[i] = R(0.068, 0.13); this.spawn(i); this.age[i] = R(0, this.life[i]); }
    g.setAttribute('aSize', new THREE.BufferAttribute(this.sz, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsLib.fog, uArtH: PXU.uArtH },
      fog: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uArtH; attribute vec3 color; attribute float aSize; varying vec3 vC;
        #include <fog_pars_vertex>
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; vC = color;
          // Bold integer pixel-art sparks (2px..5px chunky square embers matching the coarser pixel flames!)
          gl_PointSize = floor(clamp(aSize * projectionMatrix[1][1] * uArtH * 0.56 / max(0.1, -mvPosition.z), 2.0, 5.2));
          #include <fog_vertex>
        }`,
      fragmentShader: `varying vec3 vC;
        #include <fog_pars_fragment>
        void main(){
          vec2 q = abs(gl_PointCoord * 2.0 - 1.0);
          float m = max(q.x, q.y);
          float core = step(m, 0.72);
          float rim = step(m, 1.0) * 0.45;
          vec3 rgb = vC * max(core, rim);
          #ifdef USE_FOG
            float fogDepth = vFogDepth;
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDepth * fogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, fogDepth );
            #endif
            rgb *= (1.0 - fogFactor * 0.50);
          #endif
          gl_FragColor = vec4(rgb, max(core, rim));
        }`,
    });
    this.pts = new THREE.Points(g, mat); this.pts.frustumCulled = false; this.pts.renderOrder = 7;
  }
  private spawn(i: number) {
    const b = this.box; this.age[i] = 0; this.ph[i] = R(0, 6.28);
    if (this.rise) { const v = this.rise.at[Math.floor(Math.random() * this.rise.at.length)]; this.p[i * 3] = v[0] + R(-0.55, 0.55) * v[3]; this.p[i * 3 + 1] = v[1] + R(0, 0.55); this.p[i * 3 + 2] = v[2] + R(-0.55, 0.55) * v[4]; this.life[i] = R(2.2, 5.2); return; }
    this.p[i * 3] = R(b[0], b[1]); this.p[i * 3 + 1] = R(0.1, 2.5); this.p[i * 3 + 2] = R(b[2], b[3]); this.life[i] = R(3, 7);
  }
  update(dt: number, t: number) {
    const P = this.p, C = this.c, w = this.rise?.wind ?? 0;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt; if (this.age[i] > this.life[i]) this.spawn(i);
      const i3 = i * 3, k = this.age[i] / this.life[i], ph = this.ph[i];
      if (this.rise) {
        const swirl = Math.sin(t * 2.2 + ph * 3.0) * 0.42 + Math.cos(t * 1.1 + ph) * 0.25;
        P[i3] += (0.35 + 1.85 * w * (0.3 + k) + swirl) * dt;
        P[i3 + 1] += (1.75 * (1 - 0.72 * k) + 0.35 + 0.32 * Math.sin(t * 2.6 + ph * 2.1)) * dt;
        P[i3 + 2] += (0.28 * Math.sin(t * 1.35 + ph * 1.7)) * dt;
      } else {
        P[i3] += (0.25 + 0.3 * Math.sin(t * 0.9 + ph)) * dt; P[i3 + 1] += (0.45 + 0.25 * Math.sin(t * 1.3 + ph * 2)) * dt; P[i3 + 2] += 0.15 * Math.sin(t * 0.7 + ph) * dt;
      }
      const fl = (0.66 + 0.34 * Math.sin(t * 11 + ph * 7)) * Math.min(1, k * 7) * (1 - k) * (1 - k * 0.55);
      const hot = (1 - k) * (1 - k);
      if (this.venom) {
        C[i3] = (0.14 + 0.36 * hot) * fl;
        C[i3 + 1] = (1.65 + 0.55 * hot) * fl;
        C[i3 + 2] = (0.58 + 0.42 * hot) * fl;
      } else {
        C[i3] = (2.10 + 0.40 * hot) * fl;
        C[i3 + 1] = (0.72 + 0.80 * hot) * fl;
        C[i3 + 2] = (0.12 + 0.28 * hot) * fl;
      }
    }
    this.pos.needsUpdate = true; this.col.needsUpdate = true;
  }
  dispose() { this.pts.parent?.remove(this.pts); this.pts.geometry.dispose(); (this.pts.material as THREE.Material).dispose(); }
}

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  return 0.64 * vnoise(p) + 0.36 * vnoise(p * 2.11 + vec2(13.7, 7.9));
}
float bayer4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  float x = c.x, y = c.y;
  float r0 = x < 0.5 ? 0.0 : x < 1.5 ? 8.0 : x < 2.5 ? 2.0 : 10.0;
  float r1 = x < 0.5 ? 12.0 : x < 1.5 ? 4.0 : x < 2.5 ? 14.0 : 6.0;
  float r2 = x < 0.5 ? 3.0 : x < 1.5 ? 11.0 : x < 2.5 ? 1.0 : 9.0;
  float r3 = x < 0.5 ? 15.0 : x < 1.5 ? 7.0 : x < 2.5 ? 13.0 : 5.0;
  float v = y < 0.5 ? r0 : y < 1.5 ? r1 : y < 2.5 ? r2 : r3;
  return (v + 0.5) / 16.0;
}
`;

// HD-2D Pixel-Art Fire Shader (Octopath / Eastward / Metal Slug aesthetic):
// Fine world-scale pixel grid (~5.5cm pixels matching the voxel buildings!), 12fps stepped animation cadence,
// 100% hard-edged opaque pixel silhouettes with 4 discrete hand-picked fire bands + detached upper 1-pixel embers,
// split into 2 depth-ordered temperature passes (Pass 0: Crimson+Orange outer flames; Pass 1: Amber+White-Gold inner heart)
// so overlapping flames fuse seamlessly into one unified hand-pixelled inferno without seam lines or blurry gradients!
function flamePlumeMat(corePass: boolean, palette: 'fire' | 'venom' | 'title' = 'fire') {
  const palId = palette === 'venom' ? 1 : palette === 'title' ? 2 : 0;
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, uTime: { value: 0 }, uWind: { value: 0.55 }, uPass: { value: corePass ? 1 : 0 }, uVenom: { value: palId } },
    fog: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime, uWind;
      attribute vec3 aBase;
      attribute vec4 aDims;
      attribute vec2 aSeed;
      varying vec2 vUv, vGrid;
      varying float vSeed, vSpeed, vFreq, vLean;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vSeed = aSeed.x;
        vSpeed = aDims.z;
        vFreq = aDims.w;
        // Stepped 12fps pixel-sprite pulse so flame silhouettes breathe at crisp retro animation cadence
        float qt = floor(uTime * 12.0) / 12.0;
        float t = qt * aDims.z + aSeed.x * 19.3;
        float pulse = 0.92 + 0.09 * sin(t * 3.4) + 0.05 * sin(t * 7.6 + aSeed.x * 9.7);
        float w = aDims.x * (0.96 + 0.06 * sin(t * 4.5 + 1.4));
        float h = aDims.y * pulse;
        // Chunkier bold art-pixel density (~9.5cm per pixel — punchy retro pixel art locking cleanly with Han voxel masonry!)
        vGrid = clamp(floor(vec2(w, h) * 10.5 + 0.5), vec2(8.0, 10.0), vec2(26.0, 32.0));
        vec3 baseW = (modelMatrix * vec4(aBase, 1.0)).xyz;
        float gust = uWind * (0.80 + 0.25 * sin(qt * 1.4 + baseW.x * 0.22 + baseW.z * 0.17));
        vLean = gust * 0.44 + aSeed.y * 0.16;
        // Strictly upright axis-aligned billboard (ZERO vertex shear so every pixel stays a crisp horizontal/vertical square!)
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 upAxis = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.34));
        vec3 worldPos = baseW + camRight * (position.x * w * 1.12) + upAxis * (position.y * h);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uWind, uPass, uVenom;
      varying vec2 vUv, vGrid;
      varying float vSeed, vSpeed, vFreq, vLean;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main() {
        // Snap UV to discrete upright art-pixel coordinates (true horizontal/vertical pixel-art stepped edges!)
        vec2 cell = floor(vUv * vGrid);
        vec2 pUv = (cell + 0.5) / vGrid;
        float u = pUv.x * 2.0 - 1.0;
        float y = pUv.y;
        // 12fps stepped pixel-art frame timing
        float qt = floor(uTime * 12.0) / 12.0;
        float t = qt * vSpeed + vSeed * 23.1;
        // Domain-warped organic licking flame silhouette + wind lean evaluated INSIDE the pixel grid!
        float windBend = vLean * y * y;
        float uw = u - windBend;
        vec2 p1 = vec2(uw * vFreq * 1.35 + vSeed * 7.3, y * 1.85 - t * 1.55);
        float w1 = fbm2(p1);
        vec2 p2 = vec2(uw * vFreq * 2.75 + (w1 - 0.5) * 1.70 - vSeed * 4.1, y * 3.05 - t * 2.65 + (w1 - 0.5) * 1.0);
        float w2 = fbm2(p2);
        float curl = (w1 - 0.5) * 0.72 * pow(y, 0.68) + (w2 - 0.5) * 0.34 * pow(y, 1.08);
        float wx = uw - curl;
        // Cupped organic pixel base -> dancing forked pixel tongues
        float baseCup = smoothstep(0.0, 0.20, y - 0.08 * wx * wx);
        float halfW = mix(0.72, 0.14, pow(y, 0.84));
        float distX = abs(wx) / max(0.08, halfW);
        float crest = 0.66 + 0.44 * w1 + 0.26 * w2;
        float heightEnv = clamp(1.0 - y / max(0.32, crest), 0.0, 1.0);
        float baseEnv = max(0.0, 1.0 - distX * distX) * baseCup * pow(heightEnv, 0.76);
        float turb = w1 * 0.50 + w2 * 0.50;
        float guard = (1.0 - smoothstep(0.76, 0.94, abs(u))) * (1.0 - smoothstep(0.82, 0.97, y));
        float carve = (turb - 0.45) * (0.60 + 0.76 * y) * smoothstep(0.03, 0.20, y);
        float field = (baseEnv * 1.12 + carve * (1.0 - smoothstep(0.55, 1.15, distX))) * guard;
        // Signature pixel-art detail: chunky detached 1-pixel dancing flame flecks snapping off above the crest!
        float fleckNoise = hash21(cell + floor(vec2(vSeed * 19.0, -qt * 10.0 * vSpeed)));
        float fleckZone = step(0.46, y) * step(y, 0.93) * step(distX, 1.12) * step(0.08, field) * step(field, 0.27);
        float isFleck = fleckZone * step(0.86, fleckNoise);
        // Tight molten core heat near the bottom center
        float heart = max(0.0, 1.0 - distX * 1.28) * (1.0 - smoothstep(0.06, 0.48, y)) * 0.30;
        float temp = field + heart;
        // 4 strictly discrete, high-contrast hand-crafted pixel-art fire colors
        // uVenom: 0 = default fire, 1 = poison venom, 2 = classic title cream-core / dark-red edge (matches origin/main under clamped ACES)
        vec3 colRed    = vec3(0.86, 0.13, 0.03);
        vec3 colOrange = vec3(1.26, 0.38, 0.04);
        vec3 colGold   = vec3(1.56, 0.86, 0.14);
        vec3 colWhite  = vec3(1.88, 1.48, 0.46);
        if (uVenom > 1.5) {
          colRed    = vec3(0.86, 0.13, 0.105);
          colOrange = vec3(1.26, 0.40, 0.36);
          colGold   = vec3(1.56, 0.94, 0.72);
          colWhite  = vec3(1.88, 1.50, 0.74);
        } else if (uVenom > 0.5) {
          colRed    = vec3(0.03, 0.52, 0.21);
          colOrange = vec3(0.06, 1.04, 0.42);
          colGold   = vec3(0.18, 1.48, 0.64);
          colWhite  = vec3(0.56, 1.88, 0.98);
        }
        vec3 col;
        if (uPass < 0.5) {
          // Pass 0 (back): all outer Crimson + Blaze Orange pixels (plus detached red/orange tip flecks)
          if (field < 0.26 && isFleck < 0.5) discard;
          col = (field >= 0.47) ? colOrange : colRed;
          if (isFleck > 0.5) col = (fleckNoise > 0.93) ? colOrange : colRed;
        } else {
          // Pass 1 (front): all unified inner Solar Gold + White-Gold heart pixels (merges overlapping plumes cleanly!)
          if (temp < 0.68) discard;
          col = (temp >= 0.98) ? colWhite : colGold;
        }
        #ifdef USE_FOG
          float fogDepth = vFogDepth;
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDepth * fogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, fogDepth );
          #endif
          col = mix( col, fogColor, fogFactor * 0.28 );
        #endif
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function fireHaloMat(venom = false) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, uTime: { value: 0 }, uVenom: { value: venom ? 1 : 0 } },
    fog: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      attribute vec3 aBase;
      attribute vec4 aDims;
      varying vec2 vUv;
      varying float vInt, vSeed;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vInt = aDims.z;
        vSeed = aDims.w;
        float qt = floor(uTime * 12.0) / 12.0;
        float pulse = 0.92 + 0.08 * sin(qt * 5.2 + aDims.w * 15.0) + 0.05 * sin(qt * 11.7 + aDims.w * 7.0);
        vec3 baseW = (modelMatrix * vec4(aBase, 1.0)).xyz;
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = baseW + camRight * (position.x * aDims.x * pulse) + camUp * (position.y * aDims.y * pulse);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uVenom;
      varying vec2 vUv;
      varying float vInt, vSeed;
      #include <fog_pars_fragment>
      void main() {
        // Subtle HD-2D stepped concentric pixel-light aura (chunkier 14x14 grid matching the coarser pixel flames!)
        vec2 pUv = (floor(vUv * 14.0) + 0.5) / 14.0;
        vec2 q = pUv * 2.0 - 1.0;
        float r = length(q);
        if (r > 1.0) discard;
        float g0 = pow(1.0 - r, 2.2);
        // Quantized glow steps (gentle outer rim + crisp stepped warm halo, zero blurry Photoshop smudge)
        float glow = floor(g0 * 4.0 + 0.35) / 4.0;
        if (glow < 0.02) discard;
        vec3 c0 = mix(vec3(0.95, 0.24, 0.03), vec3(0.04, 0.72, 0.28), uVenom);
        vec3 c1 = mix(vec3(1.22, 0.60, 0.10), vec3(0.14, 1.18, 0.50), uVenom);
        vec3 col = mix(c0, c1, step(0.48, glow));
        float att = 1.0;
        #ifdef USE_FOG
          float fogDepth = vFogDepth;
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDepth * fogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, fogDepth );
          #endif
          att = 1.0 - fogFactor * 0.55;
        #endif
        gl_FragColor = vec4(col * glow * vInt * att, glow * vInt * att);
      }`,
  });
}

export function smokePlumeMat(venom = false) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, uTime: { value: 0 }, uVenom: { value: venom ? 1 : 0 } },
    fog: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 aPosS;
      attribute vec4 aCol;
      attribute vec2 aSeed;
      varying vec2 vUv;
      varying vec4 vCol;
      varying vec2 vSeed;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vCol = aCol;
        vSeed = aSeed;
        // Keep smoke quad strictly upright (ZERO tilted/rotated pixel artifacts! Cloud swirl rotates inside the quantized pixel grid!)
        vec3 baseW = (modelMatrix * vec4(aPosS.xyz, 1.0)).xyz;
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = baseW + camRight * (position.x * aPosS.w) + camUp * (position.y * aPosS.w * 0.86);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime, uVenom;
      varying vec2 vUv;
      varying vec4 vCol;
      varying vec2 vSeed;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main() {
        // Crisp 11x11 chunky upright pixel-art billowing smoke puff (solid clustered cloud core + Bayer dithering on fringes!)
        vec2 cell = floor(vUv * 11.0);
        vec2 pUv = (cell + 0.5) / 11.0;
        vec2 q = pUv * 2.0 - 1.0;
        float r = length(q);
        if (r > 0.96) discard;
        float qt = floor(uTime * 10.0) / 10.0;
        float c = cos(vSeed.y), s = sin(vSeed.y);
        vec2 rq = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
        float n = fbm2(rq * 2.1 + vec2(vSeed.x * 11.7 + qt * 0.14, vSeed.x * 5.3 - qt * 0.26));
        float density = clamp(1.0 - r - (0.50 - n) * 0.62, 0.0, 1.0) * vCol.a * 2.25;
        // Solid crisp pixel cloud body in center; delicate 4x4 Bayer dithering on dissolving fringes
        float th = bayer4(cell);
        if (density < 0.22 + th * 0.34) discard;
        float stepA = density > 0.52 ? 0.44 : 0.24;
        // Discrete pixel-art smoke tones: subtle ember-lit underbelly + cool dark charcoal ash cloud
        float underLit = vCol.r * smoothstep(0.25, -0.58, q.y) * (0.65 + 0.35 * n);
        vec3 darkAsh = vec3(0.068, 0.075, 0.105);
        vec3 midAsh  = vec3(0.135, 0.145, 0.185);
        vec3 belly   = mix(vec3(0.74, 0.24, 0.06), vec3(0.06, 0.62, 0.28), uVenom);
        vec3 col = (n > 0.50 || q.y > 0.25) ? midAsh : darkAsh;
        if (underLit > 0.36) col = belly;
        else if (underLit > 0.18) col = mix(darkAsh, belly, 0.45);
        gl_FragColor = vec4(col, stepA);
        #include <fog_fragment>
      }`,
  });
}

export class Blaze {
  readonly g = new THREE.Group();
  private flameGeo: THREE.InstancedBufferGeometry;
  private flameBody: THREE.Mesh;
  private flameCore: THREE.Mesh;
  private halos: THREE.Mesh;
  private smoke: THREE.Mesh;
  private sparks: Embers;
  private bodyMat: THREE.ShaderMaterial;
  private coreMat: THREE.ShaderMaterial;
  private haloMat: THREE.ShaderMaterial;
  private smokeMat: THREE.ShaderMaterial;
  private S: Array<{ x: number; y: number; z: number; age: number; life: number; s: number; vx: number; seed: number; rot: number; spin: number }> = [];
  private spos: THREE.InstancedBufferAttribute;
  private scol: THREE.InstancedBufferAttribute;
  private sseed: THREE.InstancedBufferAttribute;
  constructor(vents: Vent[], private wind: number, private smokeAt: P3[], sparkBox: Box4, sparks = 170, palette: 'fire' | 'venom' | 'title' = 'fire') {
    const isVenom = palette === 'venom';
    // 1. Shared GPU-animated pixel-art fire geometry rendered in 2 depth-ordered temperature passes
    //    (Pass 0: outer Crimson+Orange pixel tongues; Pass 1: inner Solar-Gold+White-Gold pixel hearts — fuses seamlessly!)
    const plumes: Array<{ x: number; y: number; z: number; w: number; h: number; sp: number; freq: number; seed: number; lean: number }> = [];
    for (const v of vents) {
      const count = Math.max(3, Math.round(v.n * 0.28));
      for (let i = 0; i < count; i++) {
        const u = count > 1 ? (i / (count - 1) - 0.5) : 0;
        const ox = u * v.w * 0.80 + R(-0.16, 0.16) * v.w;
        const oz = R(-0.42, 0.42) * v.d;
        const edgeK = 1 - 0.26 * Math.abs(u * 2);
        const sheetH = v.h * R(0.76, 1.20) * (0.78 + 0.22 * edgeK);
        const sheetW = Math.max(0.72, Math.min(2.55, Math.max(v.w * 0.82, sheetH * R(0.68, 1.02))));
        plumes.push({
          x: v.x + ox, y: v.y - 0.08 + R(-0.04, 0.06), z: v.z + oz,
          w: sheetW, h: sheetH,
          sp: R(0.88, 1.38),
          freq: R(1.85, 2.75),
          seed: R(0, 100), lean: R(-0.32, 0.52),
        });
      }
    }
    const fQuad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const fGeo = new THREE.InstancedBufferGeometry();
    fGeo.index = fQuad.index;
    fGeo.setAttribute('position', fQuad.attributes.position);
    fGeo.setAttribute('uv', fQuad.attributes.uv);
    const fBase = new Float32Array(plumes.length * 3);
    const fDims = new Float32Array(plumes.length * 4);
    const fSeed = new Float32Array(plumes.length * 2);
    plumes.forEach((p, i) => {
      fBase.set([p.x, p.y, p.z], i * 3);
      fDims.set([p.w, p.h, p.sp, p.freq], i * 4);
      fSeed.set([p.seed, p.lean], i * 2);
    });
    fGeo.setAttribute('aBase', new THREE.InstancedBufferAttribute(fBase, 3));
    fGeo.setAttribute('aDims', new THREE.InstancedBufferAttribute(fDims, 4));
    fGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(fSeed, 2));
    fGeo.instanceCount = plumes.length;
    this.flameGeo = fGeo;

    this.bodyMat = flamePlumeMat(false, palette);
    this.bodyMat.uniforms.uWind.value = wind;
    this.flameBody = new THREE.Mesh(fGeo, this.bodyMat);
    this.flameBody.frustumCulled = false;
    this.flameBody.renderOrder = 4;
    this.g.add(this.flameBody);

    this.coreMat = flamePlumeMat(true, palette);
    this.coreMat.uniforms.uWind.value = wind;
    this.flameCore = new THREE.Mesh(fGeo, this.coreMat);
    this.flameCore.frustumCulled = false;
    this.flameCore.renderOrder = 5;
    this.g.add(this.flameCore);

    // 2. Subtle stepped HD-2D pixel-light heat halos anchored at each fire vent (1 single draw call!)
    const hQuad = new THREE.PlaneGeometry(1, 1);
    const hGeo = new THREE.InstancedBufferGeometry();
    hGeo.index = hQuad.index;
    hGeo.setAttribute('position', hQuad.attributes.position);
    hGeo.setAttribute('uv', hQuad.attributes.uv);
    const hBase = new Float32Array(vents.length * 3);
    const hDims = new Float32Array(vents.length * 4);
    vents.forEach((v, i) => {
      const span = Math.max(1.6, (v.w + v.h) * 1.15);
      hBase.set([v.x + wind * v.h * 0.12, v.y + v.h * 0.32, v.z], i * 3);
      hDims.set([span, span * 0.88, Math.min(0.22, 0.13 + v.h * 0.032), R(0, 100)], i * 4);
    });
    hGeo.setAttribute('aBase', new THREE.InstancedBufferAttribute(hBase, 3));
    hGeo.setAttribute('aDims', new THREE.InstancedBufferAttribute(hDims, 4));
    hGeo.instanceCount = vents.length;
    this.haloMat = fireHaloMat(isVenom);
    this.halos = new THREE.Mesh(hGeo, this.haloMat);
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 3;
    this.g.add(this.halos);

    // 3. Crisp pixel-art Bayer-dithered billowing smoke puffs (replaces grey cubes & blurry airbrush! 1 draw call)
    const n = smokeAt.length * 16;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = smokeAt[i % smokeAt.length];
      this.S.push({ x: x + R(-0.5, 0.5), y, z: z + R(-0.4, 0.4), age: R(0, 9), life: R(7.5, 10.5), s: R(1.35, 2.2), vx: R(0.8, 1.25), seed: R(0, 100), rot: R(0, 6.28), spin: R(-0.22, 0.22) });
    }
    const sQuad = new THREE.PlaneGeometry(1, 1);
    const sGeo = new THREE.InstancedBufferGeometry();
    sGeo.index = sQuad.index;
    sGeo.setAttribute('position', sQuad.attributes.position);
    sGeo.setAttribute('uv', sQuad.attributes.uv);
    this.spos = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.spos.setUsage(THREE.DynamicDrawUsage);
    this.scol = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.scol.setUsage(THREE.DynamicDrawUsage);
    this.sseed = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); this.sseed.setUsage(THREE.DynamicDrawUsage);
    sGeo.setAttribute('aPosS', this.spos);
    sGeo.setAttribute('aCol', this.scol);
    sGeo.setAttribute('aSeed', this.sseed);
    sGeo.instanceCount = n;
    this.smokeMat = smokePlumeMat(isVenom);
    this.smoke = new THREE.Mesh(sGeo, this.smokeMat);
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 2;
    this.g.add(this.smoke);

    // 4. Crisp pixel sparks & cinders (1 draw call)
    this.sparks = new Embers(sparks, sparkBox, { at: vents.map(v => [v.x, v.y + v.h * 0.35, v.z, v.w, v.d] as [number, number, number, number, number]), wind }, isVenom);
    this.g.add(this.sparks.pts);
  }
  level(t: number) { return 1 + 0.1 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1) + 0.06 * Math.sin(t * 4.1 + 2) + 0.03 * Math.sin(t * 9.3); }
  update(dt: number, t: number) {
    this.bodyMat.uniforms.uTime.value = t;
    this.coreMat.uniforms.uTime.value = t;
    this.haloMat.uniforms.uTime.value = t;
    this.smokeMat.uniforms.uTime.value = t;
    const w = this.wind;
    this.S.forEach((s, i) => {
      s.age += dt;
      if (s.age > s.life) {
        const [x, y, z] = this.smokeAt[i % this.smokeAt.length];
        Object.assign(s, { x: x + R(-0.6, 0.6), y, z: z + R(-0.4, 0.4), age: 0, life: R(7.5, 10.5), s: R(1.35, 2.2), vx: R(0.8, 1.25), rot: R(0, 6.28), spin: R(-0.22, 0.22) });
      }
      const k = s.age / s.life, rise = s.age * (0.95 - 0.30 * k);
      const px = s.x + s.age * s.age * 0.055 * (0.6 + w) * s.vx + s.age * 0.28;
      const py = s.y + rise;
      const pz = s.z - s.age * 0.14;
      const size = s.s * (0.58 + 2.25 * k);
      this.spos.setXYZW(i, px, py, pz, size);
      const a = Math.min(1, k * 4.8) * Math.pow(1 - k, 1.05) * 0.56;
      const lit = Math.max(0, 1 - k * 2.1);
      this.scol.setXYZW(i, lit, 0, 0, a);
      this.sseed.setXY(i, s.seed, s.rot + s.age * s.spin);
    });
    this.spos.needsUpdate = true;
    this.scol.needsUpdate = true;
    this.sseed.needsUpdate = true;
    this.sparks.update(dt, t);
  }
  dispose() {
    this.g.parent?.remove(this.g);
    this.flameGeo.dispose();
    this.bodyMat.dispose();
    this.coreMat.dispose();
    for (const m of [this.halos, this.smoke]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.sparks.dispose();
  }
}

interface RibbonStrip {
  mesh: THREE.Mesh; geo: THREE.BufferGeometry; pos: THREE.BufferAttribute; pArr: Float32Array;
  anchor: THREE.Vector3; len: number; w0: number; w1: number; phase: number; droop: number;
}
/** foreground snow-planted ring-pommel sword (细体素 2.2 cm 环首刀) + two wind-blown crimson silk ribbons */
class PlantedSword {
  readonly root = new THREE.Group();
  private yaw: number;
  private ribbons: RibbonStrip[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private wave = 0;
  private w = 0.12;
  private static readonly SEGS = 18;
  constructor(cfg: TitleDef['sword']) {
    this.yaw = cfg.yaw;
    this.root.position.set(cfg.at[0], 0, cfg.at[1]);
    this.root.rotation.y = cfg.yaw;
    const S = 0.022;
    const mound = new VoxChar(S);
    mound.box(-6, 0, -5, 6, 0, 5, 0xe8f1fc).box(-3, 1, -3, 3, 1, 3, 0xf8fbff);
    const builtMound = mound.build({ jitter: 0.02, rim: 0.55, self: 0.10, edge: 0.2 });
    for (const m of builtMound.meshes) { m.castShadow = true; this.geos.push(m.geometry); }
    this.root.add(builtMound.root);
    const swordG = new THREE.Group();
    swordG.position.y = -0.08;
    swordG.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    swordG.updateMatrix();
    // Canonical 寒山旧刀 palette with crisp cold-iron catchlights so guard, corded grip & hollow Han ring-pommel separate cleanly from the night wall
    const sw = new VoxChar(S);
    sw.box(-1, 0, 0, -1, 44, 0, 0x5c687c).box(0, 0, 0, 0, 44, 0, 0xc8d4e4).box(1, 0, 0, 1, 44, 0, 0xf8fbff)
      .box(-1, 43, 0, 1, 44, 0, 0x525d70);
    // Forged dark gunmetal iron beveled guard + collar with crisp moonlit top rim
    sw.box(-4, 45, -2, 4, 45, 2, 0x282f3c).box(-4, 46, -2, 4, 46, 2, 0x465266)
      .box(-3, 47, -1, 3, 47, 1, 0x7c8ea8);
    // Dark corded hilt with readable cross-cord highlights (stays dark forged iron, never washed out)
    sw.box(-1, 48, -1, 1, 60, 1, 0x1e2330);
    for (const y of [50, 53, 56, 59]) sw.box(-1, y, -1, 1, y, 1, 0x3e485c);
    // Crimson silk knot tied cleanly at the base of the iron ring-pommel
    sw.box(-2, 60, -1, 2, 61, 1, 0xc8342c).box(-2, 60, -1, 2, 60, 1, 0x801e1a);
    // Dark forged iron hollow square Han ring-pommel (`环首`) with delicate silver rim catchlight
    sw.box(-3, 62, -1, 3, 63, 1, 0x2a3140).box(-3, 67, -1, 3, 68, 1, 0x8092ac)
      .box(-3, 63, -1, -2, 67, 1, 0x4c586e).box(2, 63, -1, 3, 67, 1, 0x4c586e);
    const builtSw = sw.build({ jitter: 0.03, rim: 0.92, self: 0.10, edge: 0.25 });
    for (const m of builtSw.meshes) { m.castShadow = true; this.geos.push(m.geometry); }
    swordG.add(builtSw.root);
    this.root.add(swordG);
    const mat = toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide, rim: 0.75, self: 0.16 });
    const make = (local: THREE.Vector3, len: number, w0: number, w1: number, phase: number, droop: number) => {
      const N = PlantedSword.SEGS, verts = (N + 1) * 2;
      const pArr = new Float32Array(verts * 3), cArr = new Float32Array(verts * 3), idx: number[] = [];
      const top = new THREE.Color(0xd8463a), bot = new THREE.Color(0xb02c24), tip = new THREE.Color(0x841e1a), c = new THREE.Color();
      for (let i = 0; i <= N; i++) {
        const k = i / N, fade = k > 0.75 ? (k - 0.75) / 0.25 : 0;
        c.copy(top).lerp(tip, fade); cArr.set([c.r, c.g, c.b], i * 6);
        c.copy(bot).lerp(tip, fade); cArr.set([c.r, c.g, c.b], i * 6 + 3);
        if (i < N) { const a = 2 * i, b = 2 * i + 1, cc = 2 * i + 2, d = 2 * i + 3; idx.push(a, b, cc, b, d, cc); }
      }
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(pArr, 3); pos.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', pos);
      geo.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
      this.root.add(mesh); this.geos.push(geo);
      this.ribbons.push({ mesh, geo, pos, pArr, anchor: local.applyMatrix4(swordG.matrix), len, w0, w1, phase, droop });
    };
    make(V3(0.045, 59.5 * S, 0.022), 1.16, 0.068, 0.036, 0, 0.92);
    make(V3(0.040, 58.5 * S, -0.005), 0.86, 0.048, 0.024, 2.35, 1.18);
    this.update(0, 1.4, 0.10);
  }
  update(dt: number, t: number, gust: number) {
    const N = PlantedSword.SEGS, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const env = 0.5 + 0.5 * Math.cos(t * 0.95 - 4.2);
    const targetW = Math.pow(Math.max(0, Math.min(1, env * 0.82 + gust * 0.18)), 1.4);
    if (dt > 0) this.w += (targetW - this.w) * Math.min(1, dt * 1.4); else this.w = targetW;
    const w = this.w;
    this.wave += dt * (1.25 + 1.15 * w);
    const camZ = V3(-sy, 0, cy), p = V3(), d = V3(), u = V3(), side = V3();
    for (const r of this.ribbons) {
      const ds = r.len / N;
      p.copy(r.anchor);
      for (let i = 0; i <= N; i++) {
        const k = i / N, arch = Math.sin(k * Math.PI);
        const w1 = Math.sin(k * 4.5 - this.wave + r.phase);
        const w2 = Math.sin(k * 8.2 - this.wave * 1.6 + r.phase * 1.9);
        const fx = 0.14 + 0.16 * k * k + w * (0.30 + 0.95 * Math.pow(k, 0.7)) + (0.18 + 0.14 * w) * w1 * Math.pow(k, 0.75);
        const fy = -r.droop * (1.20 - 0.88 * w) * (0.45 + 0.55 * k) + (0.12 + 0.26 * w) * w1 * k + (0.04 + 0.08 * w) * w2 * arch;
        const fz = 0.05 + (0.18 + 0.22 * w) * w1 * Math.pow(k, 0.85) + (0.06 + 0.08 * w) * w2 * k;
        d.set(cy * fx - sy * fz, fy, sy * fx + cy * fz).normalize();
        u.crossVectors(d, camZ);
        if (u.lengthSq() < 1e-4) u.set(0, 1, 0); else u.normalize();
        side.crossVectors(d, u).normalize();
        const twist = (0.26 + 0.24 * w) * w1 * k;
        u.multiplyScalar(Math.cos(twist)).addScaledVector(side, Math.sin(twist)).normalize();
        if (p.y < 0.03) p.y = 0.03;
        const hw = (r.w0 + (r.w1 - r.w0) * k) * 0.5;
        r.pArr[i * 6] = p.x + u.x * hw; r.pArr[i * 6 + 1] = p.y + u.y * hw; r.pArr[i * 6 + 2] = p.z + u.z * hw;
        r.pArr[i * 6 + 3] = p.x - u.x * hw; r.pArr[i * 6 + 4] = p.y - u.y * hw; r.pArr[i * 6 + 5] = p.z - u.z * hw;
        if (i < N) p.addScaledVector(d, ds);
      }
      r.pos.needsUpdate = true;
      r.geo.computeVertexNormals();
    }
  }
  dispose() { this.root.parent?.remove(this.root); for (const g of this.geos) g.dispose(); this.geos = []; this.ribbons = []; }
}

// ================================================================== menu & legacy helpers
interface Item { id: string; label: string; enabled: boolean }
export const IRON_D = 0x1a1b20, IRON = 0x34363e, LACQ = 0x2a1310, LACQ_L = 0x3e1c16, BRONZE = 0xb07a3a, BRONZE_D = 0x6a4622;
export function mergeBoxes(list: Array<{ w: number; h: number; d: number; x: number; y: number; z: number; c: number }>) {
  const gs: THREE.BufferGeometry[] = [], col = new THREE.Color(); let n = 0;
  for (const b of list) { const g = new THREE.BoxGeometry(b.w, b.h, b.d).translate(b.x, b.y, b.z).toNonIndexed(); const k = g.attributes.position.count, cs = new Float32Array(k * 3); col.setHex(b.c); for (let i = 0; i < k; i++) cs.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.deleteAttribute('uv'); gs.push(g); n += k; }
  const out = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let at = 0;
  for (const g of gs) { const k = g.attributes.position.count; P.set(g.attributes.position.array as Float32Array, at * 3); N.set(g.attributes.normal.array as Float32Array, at * 3); C.set(g.attributes.color.array as Float32Array, at * 3); at += k; g.dispose(); }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return out;
}
export function pommel() {
  const b: Parameters<typeof mergeBoxes>[0] = [];
  const s = 0.07;
  // Canonical dark forged iron hollow ring + dark-slate grip + dark iron guard + 3-tone cold steel blade
  b.push({ w: s * 4, h: s, d: s, x: -s * 6.5, y: s * 1.5, z: 0, c: 0x6c7486 }, { w: s * 4, h: s, d: s, x: -s * 6.5, y: -s * 1.5, z: 0, c: 0x2a2e38 }, { w: s, h: s * 4, d: s, x: -s * 8, y: 0, z: 0, c: 0x464c5a });
  b.push({ w: s * 4, h: s * 1.2, d: s, x: -s * 2.5, y: 0, z: 0, c: 0x181922 }, { w: s * 0.8, h: s * 2.6, d: s * 1.4, x: s * 0.2, y: 0, z: 0, c: 0x464c5a });
  b.push({ w: s * 9, h: s * 1.3, d: s * 0.5, x: s * 5.2, y: 0, z: 0, c: 0xbecad8 }, { w: s * 9, h: s * 0.45, d: s * 0.55, x: s * 5.2, y: -s * 0.45, z: 0, c: 0xf4f8ff }, { w: s, h: s * 0.9, d: s * 0.5, x: s * 10.2, y: s * 0.2, z: 0, c: 0x525c6e });
  return new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xd0e2ff, emissiveIntensity: 0.12 }));
}

function drawHollowDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) {
  g.save();
  g.strokeStyle = col;
  g.lineWidth = Math.max(1.2, r * 0.28);
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.lineTo(cx + r, cy);
  g.lineTo(cx, cy + r);
  g.lineTo(cx - r, cy);
  g.closePath();
  g.stroke();
  g.fillStyle = '#fff9e6';
  g.beginPath();
  g.arc(cx, cy, Math.max(1, r * 0.22), 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Frameless Sumi-Ink & Cold-Steel Hairline menu row (zero bulky boxes — preserves snow-night atmosphere!). */
class TitleRow {
  root = new THREE.Group();
  private face: THREE.Mesh;
  private tex: THREE.CanvasTexture | null = null;
  x = 0; y = 0; w = 320; h = 42; selK = 0; inK = 0; flash = 0;
  private key = '';
  constructor(private L: UiLayer, public item: Item) {
    this.face = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
    );
    this.face.renderOrder = 55;
    this.root.add(this.face);
    this.root.userData.noTilt = true;
    L.scene.add(this.root);
  }
  private paint(sel: boolean, subNote: string) {
    const label = t(this.item.label);
    const dpr = uiTexDpr(this.L, this.w, this.h);
    const st = !this.item.enabled ? 'off' : sel ? 'sel' : 'on';
    const nextKey = `${label}|${st}|${subNote}|${this.w.toFixed(0)}x${this.h.toFixed(0)}@${dpr}|${language}|${BODY_FONT.version}`;
    if (nextKey === this.key) return;
    this.key = nextKey;
    const cw = Math.max(16, Math.round(this.w * dpr));
    const ch = Math.max(12, Math.round(this.h * dpr));
    const c = makeCanvas(cw, ch) as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = true;

    const padL = Math.round(cw * 0.072);
    const textX = padL + Math.round(ch * 0.44);
    const lineY = ch - Math.max(2, Math.round(dpr * 2.2));
    const midY = Math.round(lineY * 0.50);

    if (st === 'sel') {
      const inkG = g.createLinearGradient(0, 0, cw, 0);
      inkG.addColorStop(0, 'rgba(5, 6, 11, 0)');
      inkG.addColorStop(0.08, 'rgba(6, 7, 13, 0.78)');
      inkG.addColorStop(0.55, 'rgba(22, 16, 12, 0.60)');
      inkG.addColorStop(0.88, 'rgba(10, 9, 12, 0.22)');
      inkG.addColorStop(1, 'rgba(5, 6, 11, 0)');
      g.fillStyle = inkG;
      g.fillRect(0, 0, cw, lineY);

      g.fillStyle = 'rgba(8, 8, 13, 0.35)';
      g.fillRect(Math.round(cw * 0.56), Math.round(ch * 0.20), Math.round(cw * 0.34), Math.max(1, Math.round(dpr * 1.6)));
      g.fillRect(Math.round(cw * 0.62), Math.round(ch * 0.68), Math.round(cw * 0.26), Math.max(1, Math.round(dpr * 1.2)));

      const lineH = Math.max(1, Math.round(dpr * 1.25));
      const bladeG = g.createLinearGradient(Math.round(cw * 0.04), 0, Math.round(cw * 0.96), 0);
      bladeG.addColorStop(0, 'rgba(216, 172, 92, 0)');
      bladeG.addColorStop(0.14, 'rgba(246, 208, 124, 0.92)');
      bladeG.addColorStop(0.45, 'rgba(255, 244, 212, 0.96)');
      bladeG.addColorStop(0.78, 'rgba(214, 170, 92, 0.56)');
      bladeG.addColorStop(1, 'rgba(214, 170, 92, 0)');
      g.fillStyle = bladeG;
      g.fillRect(Math.round(cw * 0.04), lineY, Math.round(cw * 0.92), lineH);

      drawHollowDiamond(g, padL + Math.round(ch * 0.14), midY, Math.max(4, Math.round(ch * 0.145)), '#f2cb72');
    } else if (st === 'on') {
      // Soft feathered sumi-ink backing on unfocused rows so snow/stone behind never washes out text on phones
      const idleG = g.createLinearGradient(0, 0, cw, 0);
      idleG.addColorStop(0, 'rgba(5, 6, 11, 0)');
      idleG.addColorStop(0.10, 'rgba(5, 6, 12, 0.44)');
      idleG.addColorStop(0.55, 'rgba(8, 9, 15, 0.30)');
      idleG.addColorStop(0.88, 'rgba(5, 6, 11, 0.08)');
      idleG.addColorStop(1, 'rgba(5, 6, 11, 0)');
      g.fillStyle = idleG;
      g.fillRect(0, Math.round(ch * 0.06), cw, Math.round(ch * 0.86));
    }

    let fontPx = Math.max(Math.round(16 * dpr), Math.round(ch * (st === 'sel' ? 0.56 : 0.51)));
    const maxLabelW = subNote && st === 'sel' ? cw * 0.46 : cw - textX - Math.round(10 * dpr);
    while (fontPx > Math.round(12 * dpr) && bodyW(label, fontPx) > maxLabelW) fontPx--;
    const col = st === 'off' ? 'rgba(154, 148, 140, 0.42)' : st === 'sel' ? '#fff8e8' : '#dfd8ca';
    bodyText(g, label, textX, bodyMidY(midY, fontPx), fontPx, col, 'left', st === 'off' ? undefined : '#05060a');

    if (subNote && st === 'sel') {
      let subPx = Math.max(Math.round(13.5 * dpr), Math.round(ch * 0.37));
      const subX = textX + Math.ceil(bodyW(label, fontPx)) + Math.round(12 * dpr);
      const availSubW = cw - subX - Math.round(10 * dpr);
      if (availSubW > Math.round(36 * dpr)) {
        while (subPx > Math.round(11 * dpr) && bodyW(subNote, subPx) > availSubW) subPx--;
        bodyText(g, subNote, subX, bodyMidY(midY, subPx), subPx, '#e4d6ba', 'left', '#05060a');
      }
    }

    freeCanvasTex(this.tex);
    const tx = new THREE.CanvasTexture(c);
    tx.minFilter = THREE.LinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.generateMipmaps = false;
    tx.colorSpace = THREE.SRGBColorSpace;
    this.tex = tx;
    const mt = this.face.material as THREE.MeshBasicMaterial;
    mt.map = tx;
    mt.needsUpdate = true;
  }
  update(dt: number, _t: number, sel: boolean, side: 1 | -1, subNote = '') {
    const L = this.L;
    this.paint(sel, subNote);
    this.selK += ((sel ? 1 : 0) - this.selK) * Math.min(1, dt * 14);
    this.flash = Math.max(0, this.flash - dt * 2.8);
    const e = this.inK * this.inK * (3 - 2 * this.inK);
    const off = (1 - e) * 28 * -side;
    const x = this.x + off + this.selK * 4 * -side;
    L.at(x, this.y, 4, this.root.position);
    this.face.scale.set(L.px(this.w, 4), L.px(this.h, 4), 1);
    const mt = this.face.material as THREE.MeshBasicMaterial;
    mt.opacity = e;
    this.root.visible = e > 0.01;
  }
  hit(x: number, y: number, gap: number) {
    return Math.abs(x - this.x) < this.w * 0.48 && Math.abs(y - this.y) < this.h / 2 + gap / 2;
  }
  dispose() {
    this.root.parent?.remove(this.root);
    this.face.geometry.dispose();
    (this.face.material as THREE.Material).dispose();
    freeCanvasTex(this.tex);
    this.tex = null;
  }
}

// ================================================================== the screen
export interface TitleHost {
  ov: Overlay; L: UiLayer;
  hasSave(): boolean;
  enter(kind: 'new' | 'continue'): void | Promise<void>;
  settings(): void;
  quit?(): void;
  resumeNote?(): string;
}
// ------------------------------------------------------------------ 177 AD Hanshan Manor wing/garden architecture (strips Yellow Turban rebel props from Title & Opening CG)
const REBEL_GROUP_IDS = new Set([
  'hj_wall', 'hj_banners', 'hj_camp', 'hj_streamers', 'hj_altar', 'hj_drum',
  'hj_que', 'hj_steles', 'hj_colonnade', 'hj_sidehall', 'hj_cypress', 'hj_peach',
]);
const MANOR_GROUPS: Group[] = [
  {
    id: 'hs_manor_wall', name: '寒山院墙', tags: ['wall', 'manor'], foot: { w: 4.8, d: 1.6 }, h: 2.8, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.6,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p));
      B(-32, -1, -5, 32, 2, 5, HC.stoneD);
      B(-32, 3, -4, 32, 11, 4, HS.brick);
      for (const y of [6, 9]) B(-32, y, -4, 32, y, 4, HS.brickJ);
      B(-32, 11, -4, 32, 11, 4, HS.brickL);
      B(-32, 12, -4, 32, 30, 4, HC.earth);
      for (const y of [17, 23, 29]) B(-32, y, -4, 32, y, 4, HC.earthD);
      for (const px of [-30, 0, 30]) B(px - 3, -1, -6, px + 3, 31, 6, HC.stoneD);
      B(-34, 31, -7, 34, 32, 7, HC.tile);
      B(-33, 33, -4, 33, 34, 4, HC.tileD);
      B(-33, 35, -1, 33, 35, 1, HC.tileL);
      B(-32, 36, -1, 32, 36, 1, SNOW);
    },
  },
  {
    id: 'hs_pavilion', name: '寒山雪亭', tags: ['building', 'manor'], foot: { w: 4.0, d: 3.6 }, h: 4.2, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.4,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p)), U = up(B, 4);
      shell(B, -26, -1, -22, 26, 3, 22, HC.stone, HC.slab);
      for (let x = -22; x <= 22; x += 11) B(x, 3, -20, x, 3, 20, HC.joint);
      B(-10, -1, 23, 10, 1, 27, HC.stone);
      for (const sx of [-20, 20]) for (const sz of [-16, 16]) {
        column(U, sx, sz, 26);
        bracket(U, sx, sz, 27);
      }
      // Low carved wooden garden railing on back & flanks
      B(-18, 4, -17, 18, 5, -15, HC.woodD); B(-18, 10, -17, 18, 11, -15, HC.redD);
      for (let x = -14; x <= 14; x += 7) B(x, 6, -16, x + 1, 9, -16, HC.wood);
      for (const sx of [-20, 20]) {
        B(sx - 1, 4, -14, sx + 1, 5, 14, HC.woodD); B(sx - 1, 10, -14, sx + 1, 11, 14, HC.redD);
        for (let z = -10; z <= 10; z += 7) B(sx, 6, z, sx, 9, z + 1, HC.wood);
      }
      // Ring eave beams resting cleanly atop brackets (y = 37) and supporting roof (y = 41)
      B(-24, 38, -19, 24, 40, -13, HC.woodD); B(-24, 38, 13, 24, 40, 19, HC.woodD);
      B(-23, 38, -18, -17, 40, 18, HC.woodD); B(17, 38, -18, 23, 40, 18, HC.woodD);
      hanRoof(B, -30, 30, -26, 26, 41, [[0, 3], [6, 3], [6, 3]], 1);
    },
  },
  {
    id: 'hs_pine_yard', name: '雪松石坛', tags: ['tree', 'manor'], foot: { w: 2.8, d: 2.6 }, h: 4.4, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p));
      B(-14, -1, -12, 14, 3, 12, HC.stoneD);
      B(-14, 4, -12, 14, 4, 12, HC.stoneL);
      B(-11, 4, -9, 11, 4, 9, SNOW);
      snowPine(c.w, M(p.x), 3, M(p.z), 52 + Math.floor(p.rnd(1) * 10), p.seed + 7);
      // Low stone garden bench facing inward
      B(-10, -1, 15, -7, 3, 18, HC.stoneD); B(7, -1, 15, 10, 3, 18, HC.stoneD);
      B(-12, 4, 14, 12, 5, 19, HC.stone); B(-11, 6, 15, 11, 6, 18, SNOW);
    },
  },
  {
    id: 'hs_stone_lantern', name: '庭院石灯', tags: ['stone', 'low', 'manor'], foot: { w: 1.6, d: 1.4 }, h: 1.4, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.4,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p));
      B(-4, -1, -4, 4, 1, 4, HC.stoneD);
      B(-2, 2, -2, 2, 10, 2, HC.stone);
      B(-4, 11, -4, 4, 12, 4, HC.stoneL);
      for (const sx of [-3, 3]) for (const sz of [-3, 3]) B(sx, 13, sz, sx, 16, sz, HC.stoneD);
      B(-1, 13, -1, 1, 15, 1, HC.ember, 1);
      B(-5, 17, -5, 5, 18, 5, HC.stoneD);
      B(-3, 19, -3, 3, 19, 3, HC.stone);
      B(-1, 20, -1, 1, 20, 1, SNOW);
    },
  },
];

/** Serene open-sky backdrop for the Title Screen (keeps the cold moon & distant hall skyline 100% unobstructed — zero flat h=224 mountain wall!). */
function titleSnowFar(c: Ctx, f: { layout: import('../asm/types').Layout; p: import('../asm/types').Place }) {
  const w = c.w, r = f.p.rnd, B = frame(w, 0, 0, 0);
  // Breached outer compound wall behind the burning hall
  const Z0 = M(SZ(-18.4)), Z1 = M(SZ(-17.8)), X0 = M(SX(-17)), X1 = M(SX(17));
  const gaps: Array<[number, number]> = [[M(SX(-6.2)), M(SX(-4.0))], [M(SX(4.6)), M(SX(7.2))]];
  for (let X = X0; X <= X1; X += 1) {
    const g = gaps.find(([a, b]) => X >= a && X <= b);
    const h = g ? 10 : 34;
    B(X, -1, Z0, X, h, Z1, HC.earthD);
    if (!g) {
      for (let y = 6; y < h; y += 6) B(X, y, Z1, X, y, Z1, 0x7a6648);
      B(X, h + 1, Z0 - 3, X, h + 2, Z1 + 3, HC.tile);
      B(X, h + 3, Z0 - 1, X, h + 4, Z1 + 1, HC.tileD);
    }
  }
  // Sparse winter pines framing far flanks only (leaving center-right night sky completely open for the moon & title!)
  const pts: Array<[number, number, number]> = [
    [SX(-14.8), SZ(-20.8), 7.2], [SX(-11.4), SZ(-22.2), 6.4], [SX(-7.8), SZ(-21.4), 5.6],
    [SX(12.2), SZ(-21.6), 6.2], [SX(15.6), SZ(-20.6), 7.0],
    [SX(-16.4), SZ(-13.5), 6.5], [SX(-17.2), SZ(-7.5), 5.8],
    [SX(16.6), SZ(-13.2), 6.2], [SX(17.4), SZ(-7.0), 5.6],
  ];
  pts.forEach(([x, z, h], i) => {
    if (i % 3 === 1) deadTree(w, x, z, h * 0.72, 0x4e4640, 0x2e2a26, { seed: 70 + i, crow: 0.15, moss: 0 });
    else pine(w, x, z, h, 0x4a3a30, 0x2c3e36, 0x3e5448, { seed: 90 + i, slim: 0.72 });
  });
  void r;
  // Grounded winter outer apron (prevents void seams) + very low distant silhouettes far below the moon's sightline
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topC?: number, lowC?: number, band = 0) => {
    plot(w).masses.push({
      x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1),
      cx: 0, cz: 0, top: topC ?? tone(side, 1.12), side, low: lowC ?? tone(side, 0.74), band,
    });
  };
  const Xf0 = Math.min(M(AREA.x0 - 10), M(SX(-21))), Xf1 = Math.max(M(AREA.x1 + 10), M(SX(21)));
  const Zf0 = Math.min(M(AREA.z0 - 12), M(SZ(-25.5))), Zf1 = Math.max(M(AREA.z1 + 6), M(SZ(14)));
  const farZ = Math.min(PLAY.z0 - 16, SZ(-25.5));
  const apronCol = 0x6c6e74;
  addMass(M(-96), -2, M(farZ - 58), M(96), -1, Zf0 - 1, apronCol, apronCol, tone(apronCol, 0.8), 0);
  addMass(M(-96), -2, Zf0, Xf0 - 1, -1, Zf1 + 80, apronCol, apronCol, tone(apronCol, 0.8), 0);
  addMass(Xf1 + 1, -2, Zf0, M(96), -1, Zf1 + 80, apronCol, apronCol, tone(apronCol, 0.8), 0);
  // Subtle low distant hills hugging the far horizon (max y = 26 -> elevation < 0.025, NEVER blocking the moon!)
  addMass(M(-88), -1, M(farZ - 26), M(-20), 26, M(farZ - 14), 0x424a58, 0x667082, 0x303642, 4);
  addMass(M(26), -1, M(farZ - 28), M(90), 24, M(farZ - 15), 0x424a58, 0x667082, 0x303642, 4);
}

function hanshanTitleRegistry(cleanTitle = true) {
  const base = REGISTRY.locales.hj_temple;
  const manorLocale: Locale = {
    ...base,
    groups: cleanTitle ? [] : [...MANOR_GROUPS, ...base.groups.filter(g => !REBEL_GROUP_IDS.has(g.id))],
    far: cleanTitle ? titleSnowFar : base.far,
    dress(c, f) {
      const origAdd = c.cards.add.bind(c.cards);
      const filteredCards = Object.create(c.cards) as typeof c.cards;
      filteredCards.add = (kind: string, x: number, z: number, o?: Parameters<typeof origAdd>[3]) => {
        if (kind === 'hjfu') return;
        if (cleanTitle && (kind === 'vpebble' || kind === 'vtuft' || kind === 'grass')) return;
        origAdd(kind, x, z, o);
      };
      base.dress?.({ ...c, cards: filteredCards }, f);
    },
  };
  return { ...REGISTRY, locales: { ...REGISTRY.locales, hj_temple: manorLocale } };
}

let running: Title | null = null;
export function titleDefinition(_index = 1): SceneDef {
  const d = TITLES[0];
  setStage(true);
  const reg = hanshanTitleRegistry(true);
  const spec: Spec = { layout: 'axis', mirror: false, landmark: null, season: 'autumn', time: 'dusk', weather: 'clear', seed: 7, ...d.spec, exits: d.exits ?? [], noFarHorizon: true };
  if (d.walls) {
    const lb = reg.layouts[spec.layout] ?? Object.values(LOCALES).flatMap(l => l.extraLayouts ?? []).find(l => l.id === spec.layout)!;
    const layout = withExits(spec.mirror ? mirrorLayout(stageLayout(lb)) : stageLayout(lb), spec.exits ?? []);
    const plan = arenaPlan(layout, (spec.exits ?? []) as ExitId[], spec.seed, spec.locale, 'calm');
    plan.props = []; if (!d.cover) plan.covers = [];
    plan.openFront = true;
    plan.banners = false;
    plan.wallH = 2.38; // scenic courtyard wall height so the distant burning hall & moon stay richly framed
    spec.arena = plan;
  }
  const { def } = assemble(spec, reg);
  return {
    ...def,
    pack: `title-${d.id}`,
    *buildSteps(c) {
      if (def.buildSteps) yield* def.buildSteps(c); else def.build(c);
      d.dress?.(c);
    },
  };
}

/** Full Burning Hanshan Forge Manor definition for the 4-shot Opening CG (decoupled so Title Screen stays serene & uncluttered). */
export function compoundTitleDefinition(): SceneDef {
  const d = TITLES[0];
  setStage(true);
  const reg = hanshanTitleRegistry(false);
  const spec: Spec = { layout: 'axis', mirror: false, landmark: null, season: 'autumn', time: 'dusk', weather: 'clear', seed: 7, ...d.spec, exits: d.exits ?? [], noFarHorizon: true };
  const lb = reg.layouts[spec.layout] ?? Object.values(LOCALES).flatMap(l => l.extraLayouts ?? []).find(l => l.id === spec.layout)!;
  const layout = withExits(spec.mirror ? mirrorLayout(stageLayout(lb)) : stageLayout(lb), spec.exits ?? []);
  const plan = arenaPlan(layout, (spec.exits ?? []) as ExitId[], spec.seed, spec.locale, 'calm');
  plan.props = []; plan.covers = [];
  plan.openFront = true;
  plan.banners = false;
  plan.wallH = 2.45;
  spec.arena = plan;
  const { def } = assemble(spec, reg);
  return {
    ...def,
    pack: 'compound-snow',
    *buildSteps(c) {
      // The shared hall emits its two bowl lights during assembly, before
      // the compound dressing below relocates the bowls. Move just those.
      const manor: Ctx = { ...c, light(p, ...args) {
        for (const x of [-28, 28]) {
          const old = hallM(x, 16, 39);
          if (p[0] === old[0] && p[1] === old[1] && p[2] === old[2]) {
            return c.light(hallM(x, 24, MANOR_BOWL_Z), ...args);
          }
        }
        c.light(p, ...args);
      } };
      if (def.buildSteps) yield* def.buildSteps(manor); else def.build(manor);
      burnHanshanCompound(c);
    },
  };
}

let titleGen = 0;
export function playTitle(_n: number, host: TitleHost) {
  stopOpening(); running?.stop();
  const gen = ++titleGen;
  const def = titleDefinition(1);
  const show = (p: import('../scenes/stage').PreparedStage) => {
    if (gen !== titleGen) { p.drop(); return; }
    running = new Title(host, p.attach());
  };
  if (__WX__ || isSteamEdition()) {
    return loadInFrames(prepareStageSteps(def, { background: true }), bootBusy() ? 40 : 16).then(show);
  }
  const prepared = runRoomBuild(prepareStageSteps(def));
  if (prepared instanceof Promise) return prepared.then(show);
  show(prepared);
}

export function titlePointer(type: string, x: number, y: number) { return running ? running.pointer(type, x, y) : false; }
export function titleBack(): boolean { return running ? running.cancelConfirm() : false; }
export const titleRunning = () => !!running;
export function titleClubAnchor(): { active: boolean; side: 'left' | 'right' } {
  return running ? running.clubAnchor() : { active: false, side: 'right' };
}
export function applyTitleSnowMood(stage: Stage): Mood {
  const d = TITLES[0], m = d.mood({ ...stage.def.mood, earth: [...stage.def.mood.earth] });
  applyMood(m);
  if (!d.stars) {
    const u = skyMaterial().uniforms, K = 0.004;
    for (const n of ['uTop', 'uMid', 'uHor', 'uMoonCol']) (u[n].value as THREE.Color).multiplyScalar(1 / K);
    (u.uTint.value as THREE.Color).setScalar(K);
  }
  return m;
}

export function stopTitle() { running?.stop(); }
onUpdate((dt, rdt) => running?.update(dt, rdt));

const T_QA: { cam: { base: THREE.Vector3; focus: THREE.Vector3; nx: number; ny: number; fov: number } | null; noGrab: boolean } = { cam: null, noGrab: false };
dh.add({
  tCam: (b: number[] | null, f?: number[], nx = 0, ny = 0, fov = 34) => { T_QA.cam = b ? { base: V3(b[0], b[1], b[2]), focus: V3(f![0], f![1], f![2]), nx, ny, fov } : null; },
  tHero: (x: number, z: number, yaw?: number) => running?.moveHero(x, z, yaw),
  tInfo: () => running && running.info(),
  tPick: (i: number) => running?.pick(i),
  tGo: () => running?.confirm(),
  tNoGrab: (on = true) => { T_QA.noGrab = on; },
  tMood: (m: Partial<Mood>, exposure?: number, bloomT?: number, sat?: number) => running?.retint(m, exposure, bloomT, sat),
  tSkip: (s: number) => running?.skip(s),
});

type Beat = 'menu' | 'confirm' | 'draw' | 'cut' | 'split' | 'done';
const TITLE = '不见刀';
function makeTitleMenu(hasSave: boolean, canQuit = false): Item[] {
  const base: Item[] = hasSave
    ? [
        { id: 'cont', label: '继续江湖', enabled: true },
        { id: 'new', label: '新的江湖', enabled: true },
        { id: 'set', label: '器用设置', enabled: true },
      ]
    : [
        { id: 'new', label: '新的江湖', enabled: true },
        { id: 'cont', label: '继续江湖', enabled: false },
        { id: 'set', label: '器用设置', enabled: true },
      ];
  if (canQuit) base.push({ id: 'quit', label: '退出游戏', enabled: true });
  return base;
}
const ASK: Item[] = [{ id: 'yes', label: '重新开始', enabled: true }, { id: 'no', label: '返回', enabled: true }];
const ASK_NOTE = '原有进度将尽数清空';

class Title {
  readonly done: Promise<void>; private resolve!: () => void;
  readonly def: TitleDef; beat: Beat = 'menu'; t = 0; private bt = 0; private alive = true;
  private stage: Stage; private sword: PlantedSword; private blob: THREE.Mesh; private heroAt = V3();
  private snow: Snow; private fires: THREE.PointLight[] = []; private blaze: Blaze; private crackle = 2;
  private mood: Mood;
  private shadowSave: { l: number; r: number; t: number; b: number } | null = null; private satSave = 1.12; private vigSave = 0.55; private baseVig = 0.86;
  private titleFx: TitleFx; private noteTex: THREE.CanvasTexture | null = null; private noteM: THREE.Mesh | null = null;
  private lay = { x: 0, y: 0, w: 1, h: 1, key: '', cx: 0, top: 0 };
  private gust = 0.4; private fireGlow = 1; private ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  private line: THREE.Mesh[] = []; private slabs: THREE.Mesh[] = []; private frame: THREE.Texture | null = null; private grab = false; private grabbed = false; private cutY = 0;
  private items: Item[]; private rows: TitleRow[] = []; private sel = 0; private menuK = 0; private gap = 8;
  private unsubFont: (() => void) | null = null;
  private choice: 'new' | 'continue' = 'new'; private padPrev = { up: false, down: false, ok: false, back: false }; private padRep = 0;
  private onKey = (e: KeyboardEvent) => this.key(e);

  constructor(private host: TitleHost, stage: Stage) {
    this.def = TITLES[0];
    this.done = new Promise(r => (this.resolve = r));
    const d = this.def;
    this.stage = stage;
    const def = stage.def;
    this.mood = d.mood({ ...def.mood, earth: [...def.mood.earth] });
    this.setMood(this.mood);
    GRADE.exposure = d.exposure ?? this.mood.exposure ?? GRADE.exposure;
    if (d.bloomT != null) GRADE.bloomThreshold = d.bloomT;
    this.satSave = GRADE.sat; GRADE.sat = d.sat ?? GRADE.sat;
    this.vigSave = GRADE.vig; this.baseVig = d.vig ?? 0.86; GRADE.vig = this.baseVig;

    const sun = scene.children.find(o => (o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow) as THREE.DirectionalLight | undefined;
    if (sun) { const c = sun.shadow.camera; this.shadowSave = { l: c.left, r: c.right, t: c.top, b: c.bottom }; Object.assign(c, { left: -24, right: 24, top: 24, bottom: -20 }); c.updateProjectionMatrix(); }

    const wind = d.sword.wind ?? 0.5;
    this.heroAt.set(d.sword.at[0], 0, d.sword.at[1]);
    this.sword = new PlantedSword(d.sword);
    this.stage.root.add(this.sword.root);
    this.blob = contactShadow();
    this.blob.position.set(this.heroAt.x, 0.02, this.heroAt.z);
    this.blob.scale.set(0.75, 1, 0.75);
    this.stage.root.add(this.blob);

    const fx = d.fx, root = this.stage.root;
    this.snow = new Snow(fx.snow.n, fx.snow.box, fx.snow.col); root.add(this.snow.pts);
    for (const f of fx.fire) { const l = new THREE.PointLight(f.col, f.i, f.d, 1.6); l.position.set(...f.at); root.add(l); this.fires.push(l); }
    // Subtle localized moon catchlight + distant hearth rim bounce on the foreground sword hilt & ring-pommel
    const swordMoonKey = new THREE.PointLight(0xd0e6ff, 1.15, 4.6, 1.6);
    swordMoonKey.position.set(this.heroAt.x - 1.15, 1.85, this.heroAt.z + 1.65);
    root.add(swordMoonKey);
    const swordWarmRim = new THREE.PointLight(0xff8a42, 0.95, 4.2, 1.6);
    swordWarmRim.position.set(this.heroAt.x + 1.15, 1.30, this.heroAt.z - 1.05);
    root.add(swordWarmRim);
    this.blaze = new Blaze(fx.blaze.vents, wind, fx.blaze.smoke, fx.blaze.sparks, fx.blaze.n, 'title'); root.add(this.blaze.g);
    PALPHA.mesh.visible = false;

    shot('title', t => this.cam(t), { cut: true });
    this.titleFx = new TitleFx(host.ov, d.id, d.ui);
    this.items = makeTitleMenu(host.hasSave(), !!host.quit);
    this.sel = 0;
    this.buildMenu();
    this.unsubFont = onBodyFontChange(() => { this.lay.key = ''; });
    if (typeof window !== 'undefined') window.addEventListener('keydown', this.onKey);
    host.ov.after.push(this.after);
  }

  private buildMenu() { for (const p of this.rows) p.dispose(); this.rows = this.items.map(it => new TitleRow(this.host.L, it)); }

  private setMood(m: Mood, to?: Mood, k = 0) {
    applyMood(m, to, k);
    if (this.def.stars) return;
    const u = skyMaterial().uniforms, K = 0.004;
    for (const n of ['uTop', 'uMid', 'uHor', 'uMoonCol']) (u[n].value as THREE.Color).multiplyScalar(1 / K);
    (u.uTint.value as THREE.Color).setScalar(K);
  }

  private cam(t: number) {
    const q = T_QA.cam, d = this.def.cam, pt = this.heroAt;
    const focus = q ? q.focus.clone() : pt.clone().add(V3(0, d.focusY ?? 1.0, 0));
    const k = 0.5 - 0.5 * Math.cos((t / d.period) * Math.PI * 2), a = V3(...d.a), b = V3(...d.b);
    const base = q ? q.base.clone() : a.lerp(b, k);
    return frameOn(base, focus, q ? q.nx : this.def.ui === 'left' ? 0.34 : -0.34, q ? q.ny : d.ny, q ? q.fov : d.fov);
  }

  update(dt: number, rdt: number) {
    if (!this.alive) return;
    if ((this.beat === 'menu' || this.beat === 'confirm') && currentStage() !== this.stage) { this.stop(); return; }
    this.t += rdt; this.bt += rdt;
    const d = this.def, frozen = this.beat === 'cut' || this.beat === 'split';
    if (this.beat !== 'split' && this.beat !== 'done') {
      this.blob.position.set(this.heroAt.x, 0.02, this.heroAt.z);
      this.aimSun(this.heroAt.x, this.heroAt.z - 4);
      this.gust = (0.5 + 0.5 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31 + 1.3)) * (0.4 + (d.sword.wind ?? 0.5));
      if (!frozen) {
        this.sword.update(dt, this.t, this.gust);
        this.snow.update(dt, this.t, this.gust);
        this.blaze.update(dt, this.t);
      }
      const lv = this.blaze.level(this.t);
      this.fireGlow = lv;
      this.fires.forEach((l, i) => { l.intensity = d.fx.fire[i].i * lv; });
      if (this.beat === 'menu') {
        this.crackle -= rdt;
        if (this.crackle <= 0) { this.crackle = 3.5 + Math.random() * 4; cue('fire', 0); }
      }
    }
    this.pad(rdt);
    if (this.beat === 'draw') {
      if (this.bt > 0.16) { this.beat = 'cut'; this.bt = 0; hitstop(0.5); shake(0.2); cue('ultSlash', 1); }
    }
    if (this.beat === 'cut') {
      if (this.bt > 0.42 && !this.grab && !this.frame) this.grab = true;
      if (this.frame) this.split();
    }
    if (this.beat === 'split') {
      if (this.enterWait) {
        this.enterWaitT += rdt;
        // Keep the glowing white slash seam crisp while the destination stage finishes loading behind the closed slabs.
        const W = this.host.ov.w, c = this.cutY;
        this.ensureLine(); const [l0, l1] = this.line;
        if (l0 && l1) { l0.visible = l1.visible = true; place(l0, 0, c - 2, W, 2); place(l1, 0, c, W, 2); for (const l of [l0, l1]) (l.material as THREE.MeshBasicMaterial).opacity = 1; }
        if (this.enterWaitT > 12) { this.enterWait = false; this.holdF = 3; }
        this.bt = 0;
      } else if (this.holdF > 0) { if (this.holdF === 3) precompile(); this.holdF--; this.bt = 0; } else this.slide();
    }
    this.layout(); this.drawOverlay(rdt); this.drawMenu(rdt);
  }

  private layout() {
    const ov = this.host.ov, W = ov.w, H = ov.h, k = ov.dpr;
    const safe = uiSafeInsets(W, H);
    const key = `${W}x${H}@${k}/${language}/${BODY_FONT.version}/${safe.left},${safe.right},${safe.top},${safe.bottom},${safe.capsuleBottom},${safe.topRight}`;
    if (key === this.lay.key) return;
    this.lay.key = key;
    const label = language === 'en' ? t(TITLE).toUpperCase() : TITLE, track = language === 'en' ? 1 : 3;
    const width = pixW(label) + track * ([...label].length - 1);
    const S = language === 'en'
      ? Math.max(1, Math.floor(Math.min(H * k / 70, W * k * 0.35 / width)))
      : Math.max(3, Math.round(Math.min(H * 0.15, W * 0.26 / 3.6) * k / PIX_H));
    const textW = width * S / k;
    const kk = uiFitScale(W, H, 0.56, 2.8);
    const isMob = H < 540;
    const rowW = isMob
      ? Math.max(288, Math.min(Math.round(W * 0.39), 368))
      : Math.max(210 * kk, Math.min(368 * kk, W * 0.30));
    const rowH = isMob
      ? Math.max(38, Math.round(H * 0.096))
      : Math.max(28, Math.round(42 * kk));
    const gap = isMob
      ? Math.max(6, Math.round(H * 0.016))
      : Math.max(4, Math.round(6 * kk));
    this.gap = gap;

    const colW = Math.max(textW, rowW);
    const padSide = Math.max(28 * kk, this.def.ui === 'left' ? safe.left + 20 : Math.max(safe.right + 20, safe.capsuleBottom > 0 && H < 500 ? safe.topRight * 0.45 : 0));
    const cx = this.def.ui === 'left'
      ? Math.max(W * 0.21, padSide + colW * 0.5)
      : Math.min(W * 0.79, W - padSide - colW * 0.5);
    const minTitleTop = Math.max(safe.top + 14, this.def.ui === 'right' && safe.capsuleBottom > 0 ? safe.capsuleBottom + 18 : 0);
    const cy = Math.max(minTitleTop + Math.round(H * 0.08), Math.round(H * 0.21));
    const box = this.titleFx.layout(label, cx, cy, S, track, k, W, H);
    Object.assign(this.lay, { cx: box.cx, w: box.w, h: box.h, x: box.x, y: box.y, top: box.bladeBottom });

    const totalMenuH = this.rows.length * rowH + Math.max(0, this.rows.length - 1) * gap;
    const maxBottom = H - Math.max(safe.bottom + (isMob ? 14 : 26), Math.round(44 * kk));
    const idealTop = Math.max(this.lay.top + Math.round(H * (isMob ? 0.055 : 0.075)), Math.round(H * (isMob ? 0.46 : 0.50)));
    const y0 = Math.min(idealTop, maxBottom - totalMenuH) + rowH * 0.5;
    this.rows.forEach((p, i) => { p.w = rowW; p.h = rowH; p.x = cx; p.y = y0 + i * (rowH + gap); });
    this.noteKey = '\0';
  }

  private noteKey = '';
  private drawOverlay(rdt: number) {
    if (this.beat === 'split' || this.beat === 'done') return;
    const L = this.lay;
    this.ptr.x += (this.ptr.tx - this.ptr.x) * Math.min(1, rdt * 6);
    this.ptr.y += (this.ptr.ty - this.ptr.y) * Math.min(1, rdt * 6);
    this.titleFx.update(rdt, this.t, {
      gust: this.gust,
      fireGlow: this.fireGlow,
      flash: 0,
      menuFade: 1 - this.menuK,
      beat: this.beat,
      beatT: this.bt,
      pointerX: this.ptr.x,
      pointerY: this.ptr.y,
    });
    const want = this.beat === 'confirm' ? t(ASK_NOTE) : '';
    if (want !== this.noteKey) {
      this.noteKey = want; const ov = this.host.ov, k = ov.dpr;
      if (this.noteM) { ov.scene.remove(this.noteM); this.noteM.geometry.dispose(); (this.noteM.material as THREE.Material).dispose(); this.noteM = null; } freeCanvasTex(this.noteTex); this.noteTex = null;
      if (want) {
        const kkN = uiFitScale(ov.w, ov.h, 0.56, 2.8);
        const tkN = uiTextScale(ov.w, ov.h);
        const fpx = Math.max(15, Math.round(17 * tkN));
        const hw = Math.max(32, Math.ceil(bodyW(want, fpx * k)) + Math.round(16 * k)), hh = Math.round((fpx + 10) * k);
        this.noteTex = canvasTex(hw, hh, g => { g.imageSmoothingEnabled = true; bodyText(g, want, hw / 2, Math.round(4 * k), fpx * k, '#e89682', 'center', '#07080d'); }) as THREE.CanvasTexture;
        this.noteM = quad(this.noteTex, 0, 1, 90); ov.scene.add(this.noteM);
        const p0 = this.rows[0];
        place(this.noteM, Math.round(L.cx - hw / k / 2), Math.round((p0 ? p0.y - p0.h / 2 : ov.h * 0.5) - hh / k - 8 * kkN), hw / k, hh / k);
      }
    }
    if (this.beat === 'cut') {
      this.ensureLine(); const W = this.host.ov.w, [core, , inner, outer] = this.line, wk = 1 - Math.pow(1 - Math.min(1, this.bt / 0.07), 3), fade = this.bt < 0.25 ? 1 : Math.max(0.6, 1 - (this.bt - 0.25) * 1.2);
      const lw = W * wk, lx = (W - lw) / 2, th = Math.max(2, Math.round(this.host.ov.h / 240));
      for (const m of [core, inner, outer]) m.visible = true;
      place(core, lx, this.cutY - th / 2, lw, th); place(inner, lx, this.cutY - th * 2, lw, th * 4); place(outer, lx, this.cutY - th * 6, lw, th * 12);
      (core.material as THREE.MeshBasicMaterial).opacity = fade; (inner.material as THREE.MeshBasicMaterial).opacity = 0.42 * fade; (outer.material as THREE.MeshBasicMaterial).opacity = 0.12 * fade;
    }
  }

  private ensureLine() {
    if (this.line.length) return;
    const mk = (c: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: c, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = 96; this.host.ov.scene.add(m); return m; };
    this.line = [mk(0xf6faff), mk(0xf6faff), mk(0xffe4b0), mk(0xffc070)];
  }

  private drawMenu(rdt: number) {
    if (this.beat === 'split' || this.beat === 'done') return;
    const side: 1 | -1 = this.def.ui === 'left' ? 1 : -1, live = (this.beat === 'menu' || this.beat === 'confirm') && !PAUSE.menu;
    this.menuK += ((PAUSE.menu ? 1 : 0) - this.menuK) * Math.min(1, rdt * 10);
    const resumeStr = this.host.resumeNote ? this.host.resumeNote() : '';
    this.rows.forEach((p, i) => {
      const at = 1.35 + i * 0.11;
      if (live) p.inK = Math.min(Math.min(1, Math.max(0, (this.t - at) / 0.45)), Math.max(p.inK, p.inK + rdt * 4.5));
      else if (i !== this.sel || PAUSE.menu) p.inK = Math.max(0, p.inK - rdt * 4.5);
      const sub = p.item.id === 'cont' && p.item.enabled ? resumeStr : '';
      p.update(rdt, this.t, i === this.sel, side, sub);
    });
    const lastP = this.rows[this.rows.length - 1], L = this.host.L;
    if (live && lastP && lastP.inK > 0.6 && PAD.device !== 'touch') {
      const safe = uiSafeInsets(L.w, L.h);
      const kk = uiFitScale(L.w, L.h, 0.56, 2.8);
      const hint = PAD.device === 'pad'
        ? (this.beat === 'confirm' ? `十字键 选择 · ${padName(0)} 确认 · ${padName(1)} 返回` : `十字键 选择 · ${padName(0)} 拔刀入世`)
        : (this.beat === 'confirm' ? '↑ ↓ 选择 · Enter 确认 · Esc 返回' : '↑ ↓ 选择 · Enter 拔刀入世');
      const hx = this.def.ui === 'left' ? Math.max(safe.left + 28 * kk, lastP.x - lastP.w * 0.40) : L.w - Math.max(safe.right + 28 * kk, 34 * kk);
      const hy = L.h - Math.max(safe.bottom + 14, 24 * kk);
      L.text.set('title.hint', {
        text: hint,
        x: hx,
        y: hy,
        bodyPx: Math.max(12, Math.round(14.5 * kk)),
        color: '#b8ae9c',
        outline: '#07080c',
        align: this.def.ui === 'left' ? 'left' : 'right',
        visible: true,
      });
    } else {
      L.text.hide('title.hint');
    }
  }

  private move(d: number) {
    if (this.beat !== 'menu' && this.beat !== 'confirm') return;
    const n = this.items.length; let i = this.sel;
    for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (this.items[i].enabled) break; }
    if (i !== this.sel) { this.sel = i; cue('tick', 0.4); this.titleFx.pulse(); }
  }
  pick(i: number) { if (this.items[i]?.enabled && i !== this.sel) { this.sel = i; this.titleFx.pulse(); } }
  confirm() {
    if (this.beat === 'menu' && this.t < 0.3) return;
    const it = this.items[this.sel]; if (!it) return;
    if (!it.enabled) { cue('deny', 0.4); return; }
    const p = this.rows[this.sel]; if (p) p.flash = 1;
    if (this.beat === 'menu') {
      if (it.id === 'set') { cue('select', 0.5); this.host.settings(); return; }
      if (it.id === 'quit') { cue('select', 0.5); this.host.quit?.(); return; }
      if (it.id === 'new' && this.host.hasSave()) { cue('select', 0.5); this.ask(true); return; }
      this.go(it.id === 'cont' ? 'continue' : 'new');
    } else if (this.beat === 'confirm') {
      if (it.id === 'yes') this.go('new'); else { cue('deselect', 0.5); this.ask(false); }
    }
  }
  cancelConfirm(): boolean {
    if (this.beat !== 'confirm') return false;
    cue('deselect', 0.5);
    this.ask(false);
    return true;
  }

  private ask(on: boolean) {
    this.beat = on ? 'confirm' : 'menu';
    this.items = on ? ASK.map(x => ({ ...x })) : makeTitleMenu(this.host.hasSave(), !!this.host.quit);
    this.sel = on ? 1 : 0; this.buildMenu(); for (const p of this.rows) p.inK = 0.4; this.lay.key = ''; this.t = Math.max(this.t, 3);
  }

  private downAt = -1;
  pointer(type: string, x: number, y: number) {
    if (bladeBusy() || bootBlocking()) return false;
    if (this.beat !== 'menu' && this.beat !== 'confirm') return true;
    const i = this.rows.findIndex(p => p.inK > 0.5 && p.hit(x, y, this.gap));
    if (type === 'move') {
      this.ptr.tx = (x / Math.max(1, this.host.ov.w)) * 2 - 1;
      this.ptr.ty = (y / Math.max(1, this.host.ov.h)) * 2 - 1;
      if (i >= 0 && this.items[i].enabled && i !== this.sel) { this.sel = i; cue('tick', 0.3); this.titleFx.pulse(); }
      return false;
    }
    if (type === 'down') { this.downAt = i; if (i >= 0 && this.items[i].enabled) this.sel = i; return i >= 0; }
    if (type === 'up') { const was = this.downAt; this.downAt = -1; if (i >= 0 && i === was) { this.sel = i; this.confirm(); } return i >= 0; }
    return false;
  }

  private key(e: KeyboardEvent) {
    if (bladeBusy() || bootBlocking()) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || PAUSE.menu) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowup' || k === 'w') { e.preventDefault(); PAD.device = 'key'; this.move(-1); }
    else if (k === 'arrowdown' || k === 's') { e.preventDefault(); PAD.device = 'key'; this.move(1); }
    else if (k === 'enter' || k === ' ' || k === 'j') { e.preventDefault(); PAD.device = 'key'; this.confirm(); }
    else if ((k === 'escape' || k === 'backspace') && this.beat === 'confirm') { e.preventDefault(); PAD.device = 'key'; cue('deselect', 0.5); this.ask(false); }
  }

  private pad(rdt: number) {
    if (bladeBusy() || bootBlocking()) return;
    const gp = activePad();
    if (!gp) return;
    const ay = gp.axes[1] ?? 0, up = !!gp.buttons[12]?.pressed || ay < -0.5, down = !!gp.buttons[13]?.pressed || ay > 0.5, ok = !!gp.buttons[0]?.pressed || !!gp.buttons[9]?.pressed, back = !!gp.buttons[1]?.pressed;
    if (PAUSE.menu) { this.padPrev = { up, down, ok, back }; return; }
    this.padRep -= rdt;
    if ((up && (!this.padPrev.up || this.padRep <= 0))) { PAD.device = 'pad'; syncPadCursor('pad'); this.move(-1); this.padRep = this.padPrev.up ? 0.16 : 0.4; }
    if ((down && (!this.padPrev.down || this.padRep <= 0))) { PAD.device = 'pad'; syncPadCursor('pad'); this.move(1); this.padRep = this.padPrev.down ? 0.16 : 0.4; }
    if (ok && !this.padPrev.ok) { PAD.device = 'pad'; syncPadCursor('pad'); this.confirm(); }
    if (back && !this.padPrev.back && this.beat === 'confirm') { PAD.device = 'pad'; syncPadCursor('pad'); cue('deselect', 0.5); this.ask(false); }
    this.padPrev = { up, down, ok, back };
  }

  private go(kind: 'new' | 'continue') {
    this.choice = kind;
    this.beat = 'draw'; this.bt = 0;
    this.titleFx.triggerCut();
    cue('draw', 1); cue('swishHeavy', 0.6);
    const p = this.rows[this.sel]; this.cutY = p ? p.y : this.host.ov.h * 0.5;
  }

  private after = (r: THREE.WebGLRenderer) => {
    if (!this.grab || this.frame) return;
    this.grab = false;
    if (__WX__) {
      try {
        const gl = r.getContext();
        while (gl.getError() !== gl.NO_ERROR) { /* clear prior errors */ }
        const sz = r.getDrawingBufferSize(new THREE.Vector2());
        if (sz.x < 16 || sz.y < 16) { this.grabbed = false; this.frame = new THREE.Texture(); return; }
        const t = new THREE.FramebufferTexture(sz.x, sz.y);
        t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace;
        r.setRenderTarget(null); r.copyFramebufferToTexture(new THREE.Vector2(0, 0), t);
        if (gl.getError() !== gl.NO_ERROR) {
          t.dispose(); this.grabbed = false; this.frame = new THREE.Texture();
        } else {
          this.frame = t; this.grabbed = !T_QA.noGrab;
        }
      } catch (e) { console.error('[title] frame copy failed', e); this.grabbed = false; this.frame = new THREE.Texture(); }
      return;
    }
    try {
      const src = r.domElement as HTMLCanvasElement, ov = this.host.ov, k = Math.min(2, src.width / Math.max(1, ov.w));
      const c = document.createElement('canvas'); c.width = Math.round(ov.w * k); c.height = Math.round(ov.h * k);
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(src, 0, 0, c.width, c.height);
      let lit = 0; for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) { const px = g.getImageData(Math.floor(c.width * i / 5), Math.floor(c.height * j / 5), 1, 1).data; lit = Math.max(lit, px[0], px[1], px[2]); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; this.frame = t;
      this.grabbed = lit > 6 && !T_QA.noGrab;
    } catch (e) { console.error('[title] frame grab failed', e); this.grabbed = false; this.frame = new THREE.CanvasTexture(document.createElement('canvas')); }
  };

  private holdF = 0; private enterWait = false; private enterWaitT = 0;
  private split() {
    this.beat = 'split'; this.bt = 0;
    const ov = this.host.ov, W = ov.w, H = ov.h, c = this.cutY, v = 1 - c / H;
    if (!this.grabbed) {
      this.beat = 'done';
      void wipeTransit(() => { this.hideOverlay(); this.restore(); try { return this.host.enter(this.choice); } catch (e) { console.error('[title] enter failed', e); } }).then(() => this.finish());
      return;
    }
    const makeSlab = (v0: number, v1: number) => {
      if ((this.frame as THREE.FramebufferTexture)?.isFramebufferTexture) {
        const geo = new THREE.PlaneGeometry(1, 1), uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? v1 : v0);
        const mat = new THREE.ShaderMaterial({
          uniforms: { tFrame: { value: this.frame } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'uniform sampler2D tFrame; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tFrame, vUv).rgb, 1.0); }',
          depthTest: false, depthWrite: false, toneMapped: false,
        });
        const m = new THREE.Mesh(geo, mat); m.renderOrder = 95; return m;
      }
      return quad(this.frame!, v0, v1, 95);
    };
    const up = makeSlab(v, 1), dn = makeSlab(0, v);
    place(up, 0, 0, W, c); place(dn, 0, c, W, H - c); ov.scene.add(up, dn); this.slabs = [up, dn];
    this.hideOverlay(); this.restore();
    this.enterWait = false; this.enterWaitT = 0;
    try {
      const p = this.host.enter(this.choice);
      if (p && typeof (p as PromiseLike<void>).then === 'function') {
        this.enterWait = true;
        Promise.resolve(p).catch(e => { console.error('[title] enter async failed', e); }).finally(() => {
          this.enterWait = false;
          this.holdF = 3;
        });
      } else {
        this.holdF = 3;
      }
    } catch (e) { console.error('[title] enter failed', e); this.holdF = 3; }
    cue('swishHeavy', 0.7);
  }

  private slide() {
    const ov = this.host.ov, W = ov.w, H = ov.h, c = this.cutY, k = Math.min(1, Math.max(0, (this.bt - 0.1) / 0.75)), e = k * k * (3 - 2 * k) * 0.35 + k * k * k * 0.65;
    const [up, dn] = this.slabs;
    if (up && dn) { place(up, 0, -e * (c + 8), W, c); place(dn, 0, c + e * (H - c + 8), W, H - c); }
    const edgeA = Math.max(0, 1 - this.bt / 0.6);
    this.ensureLine(); const [l0, l1] = this.line;
    if (l0 && l1) { l0.visible = l1.visible = edgeA > 0.01; place(l0, 0, c - e * (c + 8) - 2, W, 2); place(l1, 0, c + e * (H - c + 8), W, 2); for (const l of [l0, l1]) (l.material as THREE.MeshBasicMaterial).opacity = edgeA; }
    if (k >= 1) this.finish();
  }

  private hideOverlay() { this.host.L.text.hide('title.hint'); this.titleFx.setVisible(false); for (const m of [this.noteM, ...this.line]) if (m) m.visible = false; for (const p of this.rows) p.root.visible = false; }

  private aimSun(x: number, z: number) {
    const sun = scene.children.find(o => (o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow) as THREE.DirectionalLight | undefined;
    if (!sun) return; const mp = this.mood.moonPos ?? [-6, 14, -10], k = 30 / Math.hypot(...mp);
    sun.target.position.set(x, 0, z); sun.position.set(x + mp[0] * k, mp[1] * k, z + mp[2] * k); sun.target.updateMatrixWorld();
  }
  retint(m: Partial<Mood>, exposure?: number, bloomT?: number, sat?: number) { Object.assign(this.mood, m); this.setMood(this.mood); if (exposure != null) GRADE.exposure = exposure; if (bloomT != null) GRADE.bloomThreshold = bloomT; if (sat != null) GRADE.sat = sat; }
  moveHero(x: number, z: number, yaw?: number) {
    this.heroAt.set(x, 0, z);
    this.sword.root.position.copy(this.heroAt);
    if (yaw != null) this.sword.root.rotation.y = yaw;
  }
  skip(s: number) { for (let i = 0; i < Math.round(s * 30); i++) this.update(1 / 30, 1 / 30); }
  clubAnchor(): { active: boolean; side: 'left' | 'right' } {
    return {
      active: this.alive && this.beat === 'menu' && !PAUSE.menu && this.t >= 1.65,
      side: this.def.ui,
    };
  }
  info() { return { n: 1, id: this.def.id, beat: this.beat, t: +this.t.toFixed(2), sel: this.items[this.sel]?.id, items: this.items.map(i => `${i.label}${i.enabled ? '' : '(off)'}`), hero: this.heroAt.toArray().map(v => +v.toFixed(2)), cam: camera.position.toArray().map(v => +v.toFixed(2)) }; }

  private restore() {
    GRADE.flash = 0; GRADE.sat = this.satSave; GRADE.vig = this.vigSave; PALPHA.clear(); PALPHA.mesh.visible = true;
    const sun = scene.children.find(o => (o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow) as THREE.DirectionalLight | undefined;
    if (sun && this.shadowSave) { const c = sun.shadow.camera, s = this.shadowSave; Object.assign(c, { left: s.l, right: s.r, top: s.t, bottom: s.b }); c.updateProjectionMatrix(); this.shadowSave = null; }
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this.onKey);
    this.snow.dispose(); this.blaze.dispose();
    for (const l of this.fires) l.parent?.remove(l); this.fires = [];
    this.blob.parent?.remove(this.blob);
    this.sword.dispose();
    for (const p of this.rows) p.dispose(); this.rows = [];
    this.unsubFont?.(); this.unsubFont = null;
  }

  private finish() {
    if (this.beat === 'done' && !this.alive) return;
    this.beat = 'done'; this.alive = false;
    const ov = this.host.ov;
    this.titleFx.dispose();
    for (const m of [this.noteM, ...this.line, ...this.slabs]) if (m) { ov.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.noteM = null; this.line = []; this.slabs = [];
    freeCanvasTex(this.noteTex); this.noteTex = null;
    this.frame?.dispose();
    const i = ov.after.indexOf(this.after); if (i >= 0) ov.after.splice(i, 1);
    if (running === this) running = null;
    this.resolve();
  }

  stop() {
    if (!this.alive) return;
    if (this.beat === 'split') return;
    if (this.beat !== 'done') { this.hideOverlay(); this.restore(); }
    this.finish();
  }
}

export function frameOn(base: THREE.Vector3, focus: THREE.Vector3, nx: number, ny: number, fov: number) {
  const asp = view.w / Math.max(1, view.h), f = fov * (asp < 0.8 ? 1 : 0.86) * Math.PI / 180, th = Math.tan(f / 2);
  const d = focus.clone().sub(base), yawF = Math.atan2(d.x, -d.z), pitchF = Math.atan2(d.y, Math.hypot(d.x, d.z));
  const yaw = yawF - Math.atan(nx * asp * th), pitch = pitchF - Math.atan(ny * th);
  const look = base.clone().add(V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(10));
  return { base, look, fov };
}
