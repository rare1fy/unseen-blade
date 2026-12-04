// act-41 / act-205: High-precision fine-voxel (42×42–52×52 grid) 3D miniature props & relics.
// Every prop uses true lathed cylindrical/concave geometry, multi-tone material bevels, and voxToon cel-shading
// (glow = 0 on 92%+ solid surfaces so rim highlights & dark crease outlines stay razor-sharp; pinpoint glow on embers/gems only).
// Built once per key and shared across cards, 3×3 grids, overview slots, HUD buttons, and header emblem sockets.
import { customIcon3D, type Model3D } from '../ui3d/models3d';
import type { Set3 } from '../ui3d/models3dArt';

const C = {
  EDGE: 0xf2f7fd, STEEL_L: 0xd4dee8, STEEL: 0x9aa6b4, STEEL_D: 0x5c6674,
  IRON_L: 0x5c606c, IRON: 0x3b3f4a, IRON_D: 0x20232b,
  BRONZE_L: 0xe6ba64, BRONZE: 0xb8863c, BRONZE_D: 0x745020,
  GOLD_L: 0xfff09c, GOLD: 0xe6bc4c, GOLD_D: 0x9c7422,
  RED_L: 0xe25244, RED: 0xb22e24, RED_D: 0x6e1814,
  BLOOD_L: 0xd92b2b, BLOOD: 0x881318, BLOOD_D: 0x48090d,
  WOOD_L: 0xa6764a, WOOD: 0x7a5230, WOOD_D: 0x4c301b,
  LACQ_L: 0x4e2824, LACQ: 0x261516, LACQ_D: 0x140b0d,
  CLAY_L: 0xc87c4a, CLAY: 0x9e5a32, CLAY_D: 0x68381d,
  MED_L: 0x78241c, MED: 0x461310, MED_D: 0x260908,
  CLOTH_L: 0x74849e, CLOTH: 0x455268, CLOTH_D: 0x283142,
  SOLE: 0xe2d6bc, SOLE_D: 0xa89c82,
  STRAW_L: 0xe8cd84, STRAW: 0xc8a658, STRAW_D: 0x927436,
  LINEN_L: 0xefe6d2, LINEN: 0xd6cab0, LINEN_D: 0xa4987e,
  BAM_E: 0xe4cc8e, BAM: 0xc4a258, BAM_D: 0x8e7034,
  BONE_L: 0xf6efe0, BONE: 0xded4be, BONE_D: 0xa69b84, MARROW: 0x681c18,
  BREAD_L: 0xe8b262, BREAD: 0xc88c3e, BREAD_D: 0x8e5c22, MEAT: 0x7c2e20, SESAME: 0xfff2ce,
  JADE_L: 0x9af6c4, JADE: 0x44bc7c, JADE_D: 0x1e6442, JADE_INK: 0x103826,
  CYAN_L: 0xb6f6ff, CYAN: 0x4cccf2, CYAN_D: 0x22789c,
  VIOLET_L: 0xd4b6ff, VIOLET: 0x845ce0, VIOLET_D: 0x3c2670,
  YELLOW_L: 0xf8da70, YELLOW: 0xdca82e, YELLOW_D: 0x9c7218,
  HOT_W: 0xfff8c8, HOT_L: 0xffce64, HOT: 0xff7e28, EMBER: 0xc83218,
  STEAM: 0xe8eef6, CORD: 0x342419, CHAR: 0x2b201a,
};

type Art = (set: Set3) => void;

function box(set: Set3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | null, g = 0) {
  const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
  const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
  const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
  for (let x = ax0; x <= ax1; x++) {
    for (let y = ay0; y <= ay1; y++) {
      for (let z = az0; z <= az1; z++) set(x, y, z, c, g);
    }
  }
}

/** Smooth horizontal elliptical disc at height `y` (gives bowls, gourds, cauldrons & hats real cylindrical roundness). */
function discY(set: Set3, cx: number, y: number, cz: number, rx: number, rz: number, col: number, colFront?: number, g = 0) {
  const ix = Math.ceil(rx), iz = Math.ceil(rz);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dz = -iz; dz <= iz; dz++) {
      const d = (dx * dx) / Math.max(0.25, rx * rx) + (dz * dz) / Math.max(0.25, rz * rz);
      if (d <= 1.02) {
        const c = colFront != null && dz >= rz - 1.15 && Math.abs(dx) <= rx * 0.72 ? colFront : col;
        set(Math.round(cx + dx), y, Math.round(cz + dz), c, g);
      }
    }
  }
}

/** Hollow horizontal elliptical ring at height `y` (creates genuine concave interiors for bowls, cups, cauldrons, tubes). */
function ringY(
  set: Set3, cx: number, y: number, cz: number,
  rxOut: number, rzOut: number, rxIn: number, rzIn: number,
  col: number, colFront?: number, colInner?: number,
) {
  const ix = Math.ceil(rxOut), iz = Math.ceil(rzOut);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dz = -iz; dz <= iz; dz++) {
      const dOut = (dx * dx) / Math.max(0.25, rxOut * rxOut) + (dz * dz) / Math.max(0.25, rzOut * rzOut);
      if (dOut > 1.02) continue;
      const dIn = rxIn > 0 && rzIn > 0
        ? (dx * dx) / Math.max(0.25, rxIn * rxIn) + (dz * dz) / Math.max(0.25, rzIn * rzIn)
        : 99;
      if (dIn <= 1.0) {
        if (colInner != null) set(Math.round(cx + dx), y, Math.round(cz + dz), colInner);
      } else {
        const c = colFront != null && dz >= rzOut - 1.2 && Math.abs(dx) <= rxOut * 0.7 ? colFront : col;
        set(Math.round(cx + dx), y, Math.round(cz + dz), c);
      }
    }
  }
}

/** Smooth 3D ellipsoid centered at (cx, cy, cz). */
function ellipsoid(set: Set3, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, col: number, g = 0) {
  const ix = Math.ceil(rx), iy = Math.ceil(ry), iz = Math.ceil(rz);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dy = -iy; dy <= iy; dy++) {
      for (let dz = -iz; dz <= iz; dz++) {
        const d = (dx * dx) / Math.max(0.25, rx * rx) + (dy * dy) / Math.max(0.25, ry * ry) + (dz * dz) / Math.max(0.25, rz * rz);
        if (d <= 1.02) set(Math.round(cx + dx), Math.round(cy + dy), Math.round(cz + dz), col, g);
      }
    }
  }
}

/** Smooth XY-plane disc extruded along Z (`z0..z1`). */
function discZ(set: Set3, cx: number, cy: number, z0: number, z1: number, rx: number, ry: number, col: number | null, g = 0) {
  const ix = Math.ceil(rx), iy = Math.ceil(ry);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dy = -iy; dy <= iy; dy++) {
      const d = (dx * dx) / Math.max(0.25, rx * rx) + (dy * dy) / Math.max(0.25, ry * ry);
      if (d <= 1.02) {
        for (let z = z0; z <= z1; z++) set(Math.round(cx + dx), Math.round(cy + dy), z, col, g);
      }
    }
  }
}

/** Smooth XY-plane hollow ring extruded along Z (`z0..z1`). */
function ringZ(
  set: Set3, cx: number, cy: number, z0: number, z1: number,
  rxOut: number, ryOut: number, rxIn: number, ryIn: number,
  col: number, g = 0,
) {
  const ix = Math.ceil(rxOut), iy = Math.ceil(ryOut);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dy = -iy; dy <= iy; dy++) {
      const dOut = (dx * dx) / Math.max(0.25, rxOut * rxOut) + (dy * dy) / Math.max(0.25, ryOut * ryOut);
      const dIn = (dx * dx) / Math.max(0.25, rxIn * rxIn) + (dy * dy) / Math.max(0.25, ryIn * ryIn);
      if (dOut <= 1.02 && dIn >= 1.0) {
        for (let z = z0; z <= z1; z++) set(Math.round(cx + dx), Math.round(cy + dy), z, col, g);
      }
    }
  }
}

// ---------------------------------------------------------------- Shared Martial Props (fine-voxel 42–50 cell precision)

/** Fine-voxel Han ring-pommel sabre (环首刀), upright, cutting edge on +X, dark spine on -X.
 *  `len` controls blade length (`26` standalone = ~48 cells total; `14..20` when nested inside a 50×50 seal). */
function sabre(set: Set3, ox = 0, oy = 0, len = 26) {
  const bLen = Math.max(10, Math.round(len * 1.45));
  const tipH = Math.min(6, Math.max(4, Math.round(bLen * 0.22)));
  const bodyTop = oy + bLen - tipH;

  // 1. Multi-tone forged cold-steel blade (dark spine -1, steel core 0..1 with fuller groove, bright bevel +2, razor edge +3)
  box(set, ox - 1, oy + 1, -1, ox - 1, bodyTop + 2, 1, C.STEEL_D);
  box(set, ox, oy + 1, -1, ox + 1, bodyTop + 1, 1, C.STEEL);
  box(set, ox + 2, oy + 1, -1, ox + 2, bodyTop, 1, C.STEEL_L);
  box(set, ox + 3, oy + 2, 0, ox + 3, bodyTop - 1, 0, C.EDGE);
  // Subtle blood-fuller groove (血槽) along front & back of blade flat
  if (bLen >= 16) {
    box(set, ox, oy + 4, 1, ox, bodyTop - 2, 1, C.IRON_L);
    box(set, ox + 1, oy + 3, 2, ox + 2, bodyTop - 2, 2, C.STEEL_L);
  }
  // Curved Han chisel-point taper (斜弧刀尖, smooth multi-row taper toward spine)
  for (let i = 0; i < tipH; i++) {
    const y = bodyTop + 1 + i;
    const prog = (i + 1) / tipH;
    const maxX = prog < 0.4 ? ox + 3 : prog < 0.72 ? ox + 2 : prog < 0.92 ? ox + 1 : ox;
    box(set, ox - 1, y, -1, maxX, y, 1, maxX >= ox + 2 ? C.STEEL_L : C.EDGE);
    set(maxX, y, 0, C.EDGE);
    if (i < tipH - 1) set(maxX, y, 1, C.EDGE);
  }

  // 2. Sculpted dark forged iron `吞口` blade-collar + beveled cross-guard (matching Liu Bai's 寒山旧刀)
  box(set, ox - 2, oy + 1, -2, ox + 3, oy + 2, 2, 0x464c5a);
  box(set, ox - 1, oy + 1, 2, ox + 2, oy + 2, 2, 0x6c7486);
  box(set, ox - 4, oy - 2, -2, ox + 5, oy, 2, 0x2a2e38);
  box(set, ox - 5, oy - 1, -2, ox + 6, oy, 2, 0x464c5a);
  box(set, ox - 4, oy, 2, ox + 5, oy, 2, 0x6c7486);

  // 3. Dark-slate cord-wrapped martial hilt (墨绳缠柄, matching heroineFine.ts GR_D / GR_L)
  const gripLen = Math.max(6, Math.round(bLen * 0.34));
  const gy0 = oy - 2 - gripLen;
  box(set, ox - 1, gy0, -1, ox + 2, oy - 3, 1, 0x181922);
  for (let y = gy0 + 1; y <= oy - 3; y++) {
    const band = (y - gy0) % 2 === 0;
    box(set, ox - 1, y, -1, ox + 2, y, 1, band ? 0x2c2f3f : 0x181922);
    if (band) box(set, ox - 1, y, 2, ox + 2, y, 2, 0x464c5a);
  }

  // 4. Authentic hollow dark forged iron Han ring-pommel (寒铁环首) + flowing crimson silk tassel
  const rCy = gy0 - 4;
  ringZ(set, ox + 0.5, rCy, -1, 1, 4.2, 4.2, 1.9, 1.9, 0x464c5a);
  ringZ(set, ox + 0.5, rCy + 0.4, 2, 2, 3.8, 3.8, 2.1, 2.1, 0x6c7486);
  // Crimson silk tassel streaming from pommel base
  box(set, ox, rCy - 5, 0, ox + 1, rCy - 4, 1, 0x6c7486);
  box(set, ox - 2, rCy - 9, 0, ox, rCy - 6, 1, 0xdc4a3e);
  box(set, ox - 3, rCy - 11, -1, ox - 1, rCy - 8, 0, 0xbc322b);
}

/** Fine-voxel diamond-faceted steel willow-leaf throwing dart (柳叶飞镖), upright, tip at +Y, twin silk tassels at -Y. */
function dart(set: Set3, ox = 0, oy = 0) {
  // 1. Willow-leaf blade (`y = oy + 2 .. oy + 22`) with central diamond ridge & bright razor bevels
  const widths: Array<[number, number, number]> = [
    [2, 3, 1], [4, 5, 2], [6, 8, 3], [9, 13, 3.5], [14, 16, 2.5], [17, 19, 1.5], [20, 22, 0.6],
  ];
  for (const [y0, y1, hw] of widths) {
    const xL = Math.round(ox - hw), xR = Math.round(ox + hw);
    for (let y = oy + y0; y <= oy + y1; y++) {
      box(set, xL, y, -1, xR, y, 1, C.STEEL);
      set(xL, y, 0, C.EDGE);
      set(xR, y, 0, C.STEEL_L);
      if (hw >= 2) {
        box(set, ox - 1, y, -2, ox + 1, y, 2, C.STEEL_L);
        set(ox, y, 2, C.EDGE);
      } else {
        set(ox, y, 1, C.EDGE);
      }
    }
  }
  // Fuller notch near base
  box(set, ox, oy + 7, 2, ox, oy + 12, 2, C.IRON_L);

  // 2. Bronze collar & hollow响环 (ring pommel)
  box(set, ox - 2, oy, -1, ox + 2, oy + 1, 1, C.BRONZE);
  box(set, ox - 1, oy + 1, 2, ox + 1, oy + 1, 2, C.BRONZE_L);
  ringZ(set, ox, oy - 3, -1, 1, 2.8, 2.8, 1.1, 1.1, C.BRONZE_L);

  // 3. Flowing twin crimson silk tassels (双股朱缨)
  box(set, ox - 1, oy - 6, 0, ox + 1, oy - 5, 1, C.RED_L);
  box(set, ox - 3, oy - 11, 0, ox - 1, oy - 7, 1, C.RED_L);
  box(set, ox - 4, oy - 14, -1, ox - 2, oy - 11, 0, C.RED);
  box(set, ox + 1, oy - 10, -1, ox + 3, oy - 7, 1, C.RED);
  box(set, ox + 2, oy - 13, 0, ox + 4, oy - 10, 1, C.RED_D);
}

/** Fine-voxel Han martial cloth combat boot with crossed linen leg-wraps (绑腿快靴), toe pointing +X. */
function boot(set: Set3, ox = 0, oy = 0) {
  // 1. Multi-layered stitched sole (`千层底`) + upturned cloud-toe (`翘头靴尖`)
  box(set, ox - 10, oy - 2, -4, ox + 10, oy - 1, 4, C.SOLE);
  box(set, ox - 10, oy - 2, -4, ox + 10, oy - 2, 4, C.SOLE_D);
  box(set, ox + 10, oy - 1, -3, ox + 13, oy + 1, 3, C.SOLE);
  box(set, ox + 12, oy + 1, -2, ox + 14, oy + 3, 2, C.SOLE);
  box(set, ox - 10, oy, -4, ox + 10, oy, 4, C.CHAR);

  // 2. Indigo martial vamp & reinforced heel/toe cap
  box(set, ox - 10, oy + 1, -4, ox + 9, oy + 5, 4, C.CLOTH);
  box(set, ox + 6, oy + 1, -3, ox + 12, oy + 4, 3, C.CLOTH_D);
  box(set, ox - 8, oy + 4, 4, ox + 6, oy + 5, 4, C.CLOTH_L);
  box(set, ox - 10, oy + 1, -4, ox - 6, oy + 6, 4, C.LACQ_L);

  // 3. Calf shaft + 3 layered criss-cross linen shin-wraps (`十字绑腿`) + crimson garter tie
  box(set, ox - 10, oy + 6, -4, ox - 1, oy + 19, 4, C.CLOTH);
  for (const wy of [oy + 7, oy + 11, oy + 15]) {
    box(set, ox - 11, wy, -4, ox, wy + 2, 4, C.LINEN);
    box(set, ox - 10, wy + 1, 5, ox - 1, wy + 2, 5, C.LINEN_L);
    box(set, ox - 11, wy, -4, ox, wy, 4, C.LINEN_D);
  }
  // Crimson martial garter cord + bronze cuff rim
  box(set, ox - 11, oy + 17, -4, ox, oy + 18, 5, C.RED);
  box(set, ox - 3, oy + 15, 5, ox - 1, oy + 18, 5, C.RED_L);
  box(set, ox - 11, oy + 19, -4, ox, oy + 20, 4, C.CLOTH_D);
  box(set, ox - 10, oy + 20, 4, ox - 1, oy + 20, 4, C.BRONZE_L);
}

/** Fine-voxel woven straw battle sandal (`编织草鞋`) in 3/4 side-stride profile (toe to +X, hollow arched straps!). */
function sandal(set: Set3, ox = 0, oy = 0) {
  // 1. Rounded woven straw sole pad (28 cells long × 12 cells deep, slight upward toe rocker)
  for (let dx = -13; dx <= 13; dx++) {
    const t = Math.abs(dx) / 13;
    const hz = Math.max(2, Math.round(5.6 * Math.sqrt(Math.max(0.12, 1 - t * t * 0.78))));
    const lift = dx >= 9 ? Math.floor((dx - 8) / 2) : 0;
    const col = (dx + 20) % 2 === 0 ? C.STRAW : C.STRAW_D;
    box(set, ox + dx, oy - 3 + lift, -hz, ox + dx, oy - 1 + lift, hz, col);
    box(set, ox + dx, oy - 1 + lift, -hz + 1, ox + dx, oy - 1 + lift, hz - 1, (dx + 20) % 3 === 0 ? C.STRAW_D : C.STRAW_L);
  }
  // 2. Braided toe-post + crimson silk toe-pom (`红绒鼻头`, signature traditional straw war-sandal detail!)
  box(set, ox + 9, oy, -1, ox + 10, oy + 3, 1, C.STRAW_D);
  ellipsoid(set, ox + 11, oy + 3, 0, 2.2, 2.0, 2.2, C.RED_L);
  // 3. Four arched braided hemp instep loops (`草鞋耳绊`) framing a real hollow foot cavity!
  for (const lx of [-8, -3, 2, 6]) {
    const h = lx <= -3 ? 6 : 5;
    for (const sz of [-1, 1]) {
      box(set, ox + lx, oy, sz * 5, ox + lx + 1, oy + h - 2, sz * 5, C.STRAW_D);
      box(set, ox + lx, oy + h - 2, sz * 4, ox + lx + 1, oy + h, sz * 3, C.STRAW_L);
    }
    box(set, ox + lx, oy + h, -2, ox + lx + 1, oy + h + 1, 2, C.STRAW_L);
  }
  // Top ridge cord connecting toe-post to ankle tie + heel loop
  box(set, ox - 9, oy + 5, -1, ox + 9, oy + 6, 1, C.CORD);
  box(set, ox - 13, oy, -4, ox - 11, oy + 4, 4, C.STRAW_D);
  box(set, ox - 12, oy, -3, ox - 10, oy + 3, 3, null);
  box(set, ox - 12, oy + 4, -4, ox - 8, oy + 5, 4, C.RED);
}

/** Fine-voxel square-holed Han `五铢` bronze coin. */
function coin5(set: Set3, ox: number, oy: number, oz: number, r = 5) {
  ringZ(set, ox, oy, oz, oz + 1, r, r, 1.8, 1.8, C.GOLD);
  ringZ(set, ox, oy, oz + 2, oz + 2, r - 0.6, r - 0.6, 2.0, 2.0, C.GOLD_L);
  box(set, ox - 1, oy - 1, oz, ox + 1, oy + 1, oz + 2, null);
}

/** Round toasted sesame & spiced-beef flatbread (`杜五热胡饼`, 38×38 fine cells). */
function cake(set: Set3, ox = 0, oy = 0) {
  // Golden-baked round sesame crust standing at slight tilt with thick spiced meat filling revealed in a bite/cut!
  discZ(set, ox, oy, -4, -2, 16, 15, C.BREAD_D);
  discZ(set, ox, oy, -2, 1, 17, 16, C.BREAD);
  discZ(set, ox, oy, 2, 3, 15.5, 14.5, C.BREAD_L);
  ringZ(set, ox, oy, 2, 3, 16.5, 15.5, 13.5, 12.5, C.BREAD);
  // Savoury braised beef & scallion layer peeking along a warm diagonal split across the middle
  box(set, ox - 13, oy - 3, 2, ox + 13, oy + 2, 4, C.MEAT);
  box(set, ox - 11, oy - 1, 4, ox + 11, oy + 1, 5, 0xa8402e);
  for (const [sx, sy] of [[-8, 0], [-2, 1], [4, -1], [9, 0]]) {
    box(set, ox + sx, oy + sy, 5, ox + sx + 1, oy + sy + 1, 5, C.JADE);
  }
  // Toasted white sesame seeds across upper & lower crust
  for (const [sx, sy] of [
    [-9, 8], [-4, 10], [2, 9], [8, 7], [-11, 5], [5, 5], [-1, 6],
    [-8, -7], [-2, -9], [4, -8], [9, -6], [-4, -5], [2, -5],
  ]) {
    box(set, ox + sx, oy + sy, 4, ox + sx + 1, oy + sy, 4, C.SESAME);
  }
}

/** Plump lathed brocade coin pouch (`锦囊钱袋`) cinched with red cord + spilled `五铢` coins. */
function purse(set: Set3, ox = 0, oy = 0) {
  const BR_D = 0x5c3c22, BR = 0x8c623c, BR_L = 0xb68656;
  const prof: Array<[number, number, number]> = [
    [-14, 7, BR_D], [-13, 10, BR_D], [-12, 12, BR], [-11, 13.5, BR], [-10, 14.5, BR],
    [-9, 15, BR], [-8, 15.5, BR], [-7, 15.5, BR], [-6, 15, BR], [-5, 14.5, BR],
    [-4, 13.5, BR], [-3, 12, BR], [-2, 10, BR], [-1, 8, BR_D], [0, 6.5, BR_D],
  ];
  for (const [dy, r, col] of prof) {
    discY(set, ox - 2, oy + dy, 0, r, r * 0.78, col, dy >= -11 && dy <= -3 ? BR_L : undefined);
  }
  // Cinched crimson silk drawstring + knotted tassel loops
  discY(set, ox - 2, oy + 1, 0, 7.5, 6.2, C.RED);
  discY(set, ox - 2, oy + 2, 0, 7.2, 6.0, C.RED_L);
  box(set, ox + 4, oy - 4, 4, ox + 6, oy + 2, 6, C.RED_L);
  box(set, ox + 6, oy - 7, 4, ox + 8, oy - 2, 5, C.RED);
  // Ruffled open brocade crown with gold coins peeking inside!
  for (let dy = 3; dy <= 8; dy++) {
    const r = 6.5 + (dy - 2) * 1.1;
    ringY(set, ox - 2, oy + dy, 0, r, r * 0.75, r - 2.4, (r - 2.4) * 0.75, dy >= 7 ? BR_L : BR, BR_L, dy <= 5 ? C.GOLD : undefined);
  }
  // Spilled 5-zhu bronze coins in front right
  coin5(set, ox + 11, oy - 9, 5, 5);
  coin5(set, ox + 5, oy - 12, 7, 4);
}

/** Lathed terracotta martial wine jar (`虎骨酒坛 / 杜五浊酒坛`) with red cloth seal, braided rope & tilted red `酒` label. */
function wineJar(set: Set3, ox = 0, oy = 0) {
  const prof: Array<[number, number, number]> = [
    [-16, 8, C.CLAY_D], [-15, 9.5, C.CLAY_D], [-14, 11, C.CLAY], [-13, 12.2, C.CLAY],
    [-12, 13.2, C.CLAY], [-11, 14, C.CLAY], [-10, 14.6, C.CLAY], [-9, 15, C.CLAY],
    [-8, 15.2, C.CLAY], [-7, 15.2, C.CLAY], [-6, 15, C.CLAY], [-5, 14.6, C.CLAY],
    [-4, 14, C.CLAY], [-3, 13.2, C.CLAY], [-2, 12, C.CLAY], [-1, 10.5, C.CLAY],
    [0, 9, C.CLAY_D], [1, 7.5, C.CLAY_D], [2, 7, C.CLAY], [3, 7.5, C.CLAY],
  ];
  for (const [dy, r, col] of prof) {
    discY(set, ox, oy + dy, 0, r, r * 0.86, col, dy >= -11 && dy <= -2 ? C.CLAY_L : undefined);
  }
  // Ruffled crimson cloth seal (`红布泥封`) draped over the jar mouth + hemp tie-cord
  for (const [dy, r, col] of [[4, 9.5, C.RED_D], [5, 10.2, C.RED], [6, 9.5, C.RED], [7, 8.5, C.RED_L], [8, 6.5, C.RED_L]] as const) {
    discY(set, ox, oy + dy, 0, r, r * 0.86, col);
  }
  // Ruffled cloth corners hanging down
  for (const [dx, dz] of [[-9, 5], [8, 5], [-5, 8], [5, 8]]) {
    box(set, ox + dx - 1, oy + 2, dz, ox + dx + 1, oy + 5, dz + 1, C.RED);
  }
  ringY(set, ox, oy + 4, 0, 9.8, 8.6, 7.2, 6.2, C.STRAW_L);
  // Classic tilted diamond vermilion `酒` paper label on the front belly!
  for (let dy = -13; dy <= -3; dy++) {
    const hw = 5 - Math.abs(dy + 8);
    if (hw >= 0) {
      const z = 13;
      box(set, ox - hw, oy + dy, z, ox + hw, oy + dy, z + 1, C.RED_L);
    }
  }
  // Dark ink `酒`-style strokes in center of diamond label
  box(set, ox - 2, oy - 10, 14, ox + 2, oy - 6, 14, C.LACQ_D);
  box(set, ox - 1, oy - 9, 14, ox + 1, oy - 7, 14, C.GOLD_L);
}

/** Rolled & half-unfurled Han bamboo-slip scroll (`竹简秘卷`) on a carved wooden stand with seal clay. */
function slips(set: Set3, ox = 0, oy = 0, stand = false) {
  if (stand) {
    for (const sx of [-11, 9]) {
      box(set, ox + sx, oy - 13, -6, ox + sx + 3, oy - 8, 6, C.WOOD_D);
      box(set, ox + sx + 1, oy - 8, -4, ox + sx + 2, oy - 4, 4, C.WOOD);
    }
    box(set, ox - 12, oy - 11, -2, ox + 12, oy - 9, 2, C.WOOD);
  }
  // Thick cylindrical bamboo-slip bundle on left + flat unrolled slips extending right
  for (let x = -15; x <= 14; x++) {
    const slatCol = (x + 30) % 3 === 0 ? C.BAM_D : (x + 30) % 3 === 1 ? C.BAM : C.BAM_E;
    if (x <= -5) {
      // Rolled cylinder of bamboo slips on left
      const r = 7.5;
      for (let dy = -7; dy <= 8; dy++) {
        for (let dz = -7; dz <= 7; dz++) {
          if (dy * dy + dz * dz <= r * r) {
            const inner = dy * dy + dz * dz <= 9;
            set(ox + x, oy + dy, dz, inner ? C.WOOD_D : slatCol);
          }
        }
      }
    } else {
      // Unrolled curved bamboo slats facing viewer (`x = -4..14`)
      box(set, ox + x, oy - 7, -1, ox + x, oy + 8, 2, slatCol);
      // Brush-ink vertical calligraphy ticks on alternate slats
      if ((x + 30) % 3 !== 0) {
        for (const ty of [-4, -1, 3, 5]) set(ox + x, oy + ty, 3, C.LACQ_D);
      }
    }
  }
  // Two horizontal crimson silk binding cords (`韦编`) + square vermilion seal clay (`封泥`)
  for (const cy of [oy - 4, oy + 5]) {
    box(set, ox - 15, cy, -8, ox - 5, cy + 1, 8, C.RED);
    box(set, ox - 4, cy, -2, ox + 15, cy + 1, 3, C.RED_L);
  }
  box(set, ox + 3, oy - 1, 3, ox + 7, oy + 3, 4, C.RED);
  box(set, ox + 4, oy, 4, ox + 6, oy + 2, 5, C.GOLD_L);
}

/** Authentic thread-bound indigo martial manual (`寒山旧谱 · 线装古籍残卷`, 38×44 fine cells). */
function book(set: Set3, ox = 0, oy = 0) {
  // 1. Thick layered ivory paper page-block (`书芯`, visible along right & bottom edges!)
  box(set, ox - 13, oy - 17, -4, ox + 13, oy + 17, 3, C.LINEN);
  for (let z = -3; z <= 2; z += 2) {
    box(set, ox + 12, oy - 16, z, ox + 13, oy + 15, z, C.LINEN_D);
    box(set, ox - 12, oy - 17, z, ox + 12, oy - 16, z, C.LINEN_D);
  }
  // 2. Deep indigo cloth front & back covers (`靛蓝布函套`)
  box(set, ox - 14, oy - 17, -5, ox + 12, oy + 17, -4, C.CLOTH_D);
  box(set, ox - 14, oy - 16, 3, ox + 12, oy + 17, 4, C.CLOTH);
  box(set, ox - 11, oy - 15, 4, ox + 11, oy + 16, 4, 0x34445e);
  // 3. Traditional 4-hole white hemp spine binding (`四眼线装书脊`) along left edge
  box(set, ox - 15, oy - 17, -5, ox - 11, oy + 17, 4, C.CLOTH_D);
  box(set, ox - 11, oy - 17, 4, ox - 11, oy + 17, 5, C.LINEN_L);
  for (const sy of [-12, -4, 4, 12]) {
    box(set, ox - 15, oy + sy, -5, ox - 11, oy + sy + 1, 5, C.LINEN_L);
  }
  // 4. Vertical gilded-paper title slip (`泥金书签`) on upper-right of cover + ink characters
  box(set, ox + 2, oy - 2, 5, ox + 8, oy + 14, 5, C.GOLD_L);
  box(set, ox + 3, oy - 1, 5, ox + 7, oy + 13, 5, C.STRAW_L);
  for (const ty of [1, 5, 9, 11]) box(set, ox + 4, oy + ty, 6, ox + 6, oy + ty + 1, 6, C.LACQ_D);
  // Subtle sabre emblem embossed on lower-left cover
  box(set, ox - 6, oy - 12, 5, ox - 5, oy + 4, 5, C.BRONZE_L);
  box(set, ox - 8, oy - 8, 5, ox - 3, oy - 7, 5, C.GOLD);
  // 5. Battle-scorched notched top-right corner (`残卷焦痕`)
  box(set, ox + 9, oy + 13, -5, ox + 14, oy + 18, 5, null);
  box(set, ox + 7, oy + 12, -4, ox + 10, oy + 15, 4, C.CHAR);
  box(set, ox + 10, oy + 10, -4, ox + 12, oy + 13, 4, C.CHAR);
}

export const ITEM_PROPS = { sabre, dart, boot, sandal };

// ---------------------------------------------------------------- Complete Fine-Voxel Item & Relic Registry

const ART: Record<string, Art> = {
  sabre: set => sabre(set, 0, -4, 24),
  dart: set => dart(set, 0, -4),
  boot: set => boot(set, -1, -8),
  sandal: set => sandal(set, 0, -1),
  cake: set => cake(set, 0, 0),
  purse: set => purse(set, 0, 2),
  wine: set => wineJar(set, 0, 3),
  scroll: set => slips(set, 0, 2, true),
  book: set => book(set, 0, 0),

  // 离开路牌: Weathered roadside wooden direction post with mortised arrow board & red lantern tassel
  signpost: set => {
    discY(set, -4, -18, 0, 8, 6, C.IRON);
    box(set, -6, -17, -2, -2, 18, 2, C.WOOD_D);
    box(set, -5, -16, 2, -3, 17, 2, C.WOOD);
    box(set, -6, 18, -3, -2, 20, 3, C.BRONZE);
    // Pointed direction plank (`指向木牌`)
    for (let x = -14; x <= 16; x++) {
      const taper = x <= 10 ? 5 : Math.max(0, 16 - x);
      box(set, x, 6 - taper, 2, x, 6 + taper, 4, x >= 11 ? C.WOOD_L : C.WOOD);
      if (taper >= 2) set(x, 6 + taper, 4, C.WOOD_L);
    }
    box(set, -11, 5, 5, 8, 7, 5, C.WOOD_D);
    box(set, 11, 4, 2, 12, 0, 3, C.RED_L);
  },

  // —— 冯铁臂 · 古窑锻坊 铁炉器物 ——

  // 百辟刀身 (`anvil`): Heavy blacksmith horn anvil on iron-hooped oak block + white-hot sabre blank + hammer!
  anvil: set => {
    // 1. Dark-oak stump base bound with riveted iron hoop
    for (let y = -18; y <= -8; y++) {
      discY(set, -1, y, 0, 12, 9, y === -13 || y === -12 ? C.IRON : C.WOOD_D, y === -13 ? C.IRON_L : C.WOOD);
    }
    // 2. Cast-iron anvil feet, waist, hardy heel & tapered horn (`砧角`)
    box(set, -12, -7, -6, 9, -5, 6, C.IRON_D);
    box(set, -7, -4, -4, 5, 0, 4, C.IRON);
    box(set, -14, 1, -6, 9, 6, 6, C.IRON);
    box(set, -14, 5, -6, 9, 7, 6, C.STEEL_D);
    box(set, -13, 7, -5, 9, 7, 5, C.STEEL);
    // Tapered conical horn extending right (`x = 10..20`)
    for (let x = 10; x <= 20; x++) {
      const k = 1 - (x - 10) / 11;
      const hy = Math.max(1, Math.round(3 * k));
      const hz = Math.max(1, Math.round(4.5 * k));
      box(set, x, 6 - hy, -hz, x, 6 + Math.max(0, Math.round(k)), hz, x >= 15 ? C.STEEL : C.IRON_L);
    }
    // 3. White-orange glowing forged blade blank resting across anvil face + tongs grip
    box(set, -18, 8, -2, -13, 9, 1, C.IRON_L);
    box(set, -13, 8, -2, 13, 9, 2, C.HOT, 0.75);
    box(set, -10, 9, -1, 11, 10, 2, C.HOT_L, 0.95);
    box(set, -5, 10, 0, 7, 10, 2, C.HOT_W, 1.0);
    // 4. Blacksmith cross-peen hammer poised diagonally above the glowing blank + forge sparks
    box(set, -6, 13, -1, 10, 15, 1, C.WOOD_L);
    box(set, -4, 11, -3, 2, 18, 3, C.IRON_L);
    box(set, -4, 17, -3, 2, 18, 3, C.STEEL_L);
    for (const [sx, sy] of [[-9, 12], [6, 12], [10, 11], [2, 14]]) {
      box(set, sx, sy, 3, sx + 1, sy + 1, 3, C.HOT_W, 1);
    }
  },

  // 袖底镖匣 (`dartCase`): Brass-cornered walnut quiver chest with open hinged lid & 4 fanned willow-leaf darts!
  dartCase: set => {
    // 1. Walnut chest body (`x = -16..16, y = -16..-2, z = -7..7`)
    box(set, -16, -16, -7, 16, -2, 7, C.WOOD_D);
    box(set, -15, -15, 7, 15, -3, 7, C.WOOD);
    box(set, -14, -14, -6, 14, -1, 6, C.RED_D); // Crimson velvet interior lining
    // Brass corner brackets & front cloud-lock plate
    for (const sx of [-16, 13]) {
      for (const sy of [-16, -5]) {
        box(set, sx, sy, -8, sx + 3, sy + 3, 8, C.BRONZE);
        box(set, sx, sy, 8, sx + 3, sy + 3, 8, C.BRONZE_L);
      }
    }
    box(set, -4, -11, 8, 4, -5, 8, C.BRONZE_L);
    box(set, -1, -9, 9, 1, -7, 9, C.GOLD_L);
    // 2. Open hinged wooden lid raised at the back (`z = -8..-6, y = -1..15`)
    box(set, -16, -1, -9, 16, 15, -7, C.WOOD_D);
    box(set, -14, 1, -7, 14, 13, -6, C.RED);
    box(set, -16, 14, -9, 16, 15, -7, C.BRONZE);
    // 3. Four gleaming diamond-faceted steel willow-leaf darts standing in slotted rack!
    for (const [dx, dy, dz] of [[-10, 1, 0], [-3, 3, 2], [4, 3, 2], [11, 1, 0]] as const) {
      box(set, dx - 1, -3, dz - 1, dx + 1, dy + 2, dz + 1, C.BRONZE_L);
      box(set, dx - 2, dy + 3, dz - 1, dx + 2, dy + 11, dz + 1, C.STEEL);
      box(set, dx - 1, dy + 4, dz + 1, dx + 1, dy + 13, dz + 2, C.STEEL_L);
      box(set, dx, dy + 12, dz, dx, dy + 16, dz + 1, C.EDGE);
      box(set, dx - 1, -7, dz + 2, dx, -3, dz + 3, C.RED_L);
    }
  },

  // 重铸炉火 (`brazier`): Round 3-legged cast-iron forge brazier with bronze lion-ring rim & roaring 3-tier fire!
  brazier: set => {
    // 3 curved iron beast legs
    for (const [lx, lz] of [[-11, 6], [10, 6], [0, -11]] as const) {
      box(set, lx - 1, -18, lz - 1, lx + 2, -8, lz + 2, C.IRON_D);
      box(set, lx - 2, -18, lz, lx + 2, -16, lz + 3, C.BRONZE_D);
    }
    // Lathed round iron fire-basin + gilded bronze rim
    for (const [y, r, col] of [
      [-9, 11, C.IRON_D], [-8, 13, C.IRON_D], [-7, 14.5, C.IRON], [-6, 15.5, C.IRON],
      [-5, 16, C.IRON], [-4, 16.5, C.IRON_L], [-3, 17, C.BRONZE], [-2, 18, C.BRONZE_L],
    ] as const) {
      discY(set, 0, y, 0, r, r * 0.85, col);
    }
    // Side bronze drop-rings (`铺首衔环`)
    for (const sx of [-19, 19]) ringZ(set, sx, -5, -1, 1, 3, 3.5, 1.2, 1.5, C.GOLD);
    // Glowing charcoal bed inside basin
    discY(set, 0, -1, 0, 15, 12, C.EMBER, C.HOT, 0.55);
    // Multi-tongued roaring 3D forge flames (sculpted crimson → orange → white-gold tongues!)
    const tongues: Array<[number, number, number, number, number]> = [
      [0, 0, 7, 20, 1], [-7, 2, 5, 13, 0], [7, 1, 5, 14, 0], [-3, -3, 4.5, 15, 0], [4, 3, 4.5, 16, 1],
    ];
    for (const [tx, tz, r0, h, core] of tongues) {
      for (let y = 0; y <= h; y++) {
        const k = 1 - y / (h + 1);
        const r = Math.max(0.8, r0 * k);
        const sway = Math.round(Math.sin(y * 0.35 + tx) * 1.4);
        const col = y > h * 0.72 ? C.HOT_W : y > h * 0.38 ? C.HOT_L : C.HOT;
        const gl = core && y < h * 0.65 ? 0.95 : y > h * 0.75 ? 0.9 : 0.65;
        discY(set, tx + sway, y, tz, r, r * 0.8, col, undefined, gl);
      }
    }
  },

  // 青砥石 (`whetstone`): Slotted wooden trough + wet blue-slate waterstone + angled gleaming blade & sparks!
  whetstone: set => {
    // Slotted dark-walnut bench base
    box(set, -19, -12, -9, 19, -7, 9, C.WOOD_D);
    box(set, -18, -11, 9, 18, -8, 9, C.WOOD);
    // Two-tone fine blue-slate waterstone (`青浆砥石`)
    box(set, -16, -6, -7, 16, -2, 7, C.IRON);
    box(set, -16, -1, -7, 16, 1, 7, C.STEEL_D);
    box(set, -15, 1, -6, 15, 2, 6, C.STEEL);
    // Gleaming Han sabre resting diagonally across the wet stone (`2:1` clean broad blade)
    for (let i = -12; i <= 12; i++) {
      const bx = i, bz = Math.round(i * 0.25);
      box(set, bx - 2, 3, bz - 3, bx + 2, 4, bz + 2, C.STEEL_L);
      box(set, bx - 2, 4, bz + 2, bx + 1, 4, bz + 3, C.EDGE);
    }
    box(set, 12, 2, 2, 15, 6, 5, C.BRONZE_L);
    box(set, 15, 3, 3, 20, 5, 4, C.RED);
    // Flying golden sharpening sparks
    for (const [sx, sy, sz] of [[-8, 6, 5], [-4, 9, 6], [0, 7, 6], [-11, 8, 4], [4, 10, 5]]) {
      box(set, sx, sy, sz, sx + 1, sy + 1, sz + 1, C.HOT_W, 1.0);
    }
  },

  // —— 孙婆婆 · 悟性牌阵 9 枚心法器物 (100% Concrete 3D Sculpted Vessels & Relics) ——

  // 1. 沸血筋骨 (`medBowl`): Lathed glazed terracotta bowl + concave dark-crimson herbal decoction + leaf/berries + 3 steam curls!
  medBowl: set => {
    // Footed ring base (`圈足`)
    ringY(set, 0, -14, 0, 9, 9, 5, 5, C.CLAY_D);
    discY(set, 0, -13, 0, 9.5, 9.5, C.CLAY_D);
    // Rounded potter's-wheel glazed terracotta belly (`y = -12..-2`)
    const belly: Array<[number, number, number]> = [
      [-12, 11, 0], [-11, 13, 0], [-10, 14.5, 0], [-9, 15.8, 10], [-8, 16.8, 12],
      [-7, 17.5, 13.5], [-6, 18, 14.2], [-5, 18.4, 14.8], [-4, 18.8, 15.4],
      [-3, 19.2, 16], [-2, 19.8, 16.5],
    ];
    for (const [y, rOut, rIn] of belly) {
      if (rIn === 0) {
        discY(set, 0, y, 0, rOut, rOut * 0.92, y <= -11 ? C.CLAY_D : C.CLAY, C.CLAY_L);
      } else {
        const liqCol = y === -4 ? C.MED_L : y <= -5 ? C.MED : undefined;
        ringY(set, 0, y, 0, rOut, rOut * 0.92, rIn, rIn * 0.92, y >= -3 ? C.CLAY_L : C.CLAY, C.LINEN, liqCol);
      }
    }
    // Dark decorative kiln band around outer bowl waist
    ringY(set, 0, -6, 0, 18.3, 16.8, 16.5, 15.0, C.CLAY_D);
    // Glossy crimson-amber herbal surface (`y = -4`) + floating green medicinal leaf & 3 red goji berries!
    discY(set, 0, -4, 0, 15.2, 13.8, C.MED_L);
    discY(set, -2, -4, 1, 10, 8.5, C.BLOOD);
    box(set, -7, -3, -2, -1, -3, 2, C.JADE);
    box(set, -5, -3, -1, 0, -3, 1, C.JADE_L);
    for (const [bx, bz] of [[5, 3], [8, -2], [2, -5]]) {
      ellipsoid(set, bx, -3, bz, 1.8, 1.2, 1.8, C.RED_L, 0.35);
    }
    // Three graceful S-curving volumetric herbal steam ribbons rising above the bowl
    for (const [sx0, yStart, yEnd, ph] of [[-7, 0, 15, 0], [0, 1, 20, 1.6], [7, 0, 14, 3.1]] as const) {
      for (let y = yStart; y <= yEnd; y++) {
        const sx = sx0 + Math.round(Math.sin(y * 0.32 + ph) * 2.0);
        const sz = Math.round(Math.cos(y * 0.28 + ph) * 1.5);
        const r = y > yEnd - 3 ? 1.0 : 1.5;
        discY(set, sx, y, sz, r, r, C.STEAM, undefined, 0.28);
      }
    }
  },

  // 2. 听宫辨位 (`needles`): Indigo-silk-hemmed linen acupuncture scroll case + 5 gold-handled silver needles!
  needles: set => {
    // 1. Rolled cloth cylinder on left (`x = -18..-12`) bound with crimson cord
    for (let y = -15; y <= 14; y++) {
      discY(set, -15, y, 0, 4.2, 4.2, Math.abs(y) >= 13 ? C.CLOTH : C.LINEN_D, C.LINEN);
    }
    box(set, -20, -2, -5, -10, 1, 5, C.RED);
    box(set, -22, -6, 2, -19, 0, 4, C.RED_L);
    // 2. Unfurled quilted beige-linen pouch (`x = -11..18, y = -15..14`) with dark-indigo silk border
    box(set, -12, -15, -2, 18, 14, 0, C.CLOTH_D);
    box(set, -11, -13, 0, 16, 12, 1, C.LINEN);
    // Lower protective pocket flap (`护针袋折页`) + crimson stitch line
    box(set, -11, -13, 1, 16, -3, 2, C.LINEN_D);
    box(set, -11, -3, 2, 16, -2, 3, C.RED);
    // 3. Five slender silver-steel filiform needles (`五枚金柄银毫针`) of graduated heights!
    const specs: Array<[number, number]> = [[-8, 14], [-3, 17], [2, 19], [7, 17], [12, 14]];
    for (const [nx, topY] of specs) {
      // Needle shaft tucked into pocket (`y = -9 .. topY - 6`)
      box(set, nx, -2, 2, nx, topY - 6, 3, C.STEEL_L);
      box(set, nx, 0, 3, nx, topY - 6, 3, C.EDGE);
      // Coiled golden filigree handle (`盘金针柄`, `topY - 5 .. topY`) + round finial bead
      box(set, nx - 1, topY - 5, 2, nx + 1, topY - 1, 4, C.GOLD);
      for (let gy = topY - 5; gy <= topY - 1; gy += 2) {
        box(set, nx - 1, gy, 4, nx + 1, gy, 4, C.GOLD_L);
      }
      ellipsoid(set, nx, topY + 1, 3, 1.5, 1.5, 1.5, C.HOT_L, 0.35);
    }
  },

  // 3. 踏风步 (`windSandal`): Side-stride woven straw sandal flanked by layered swept-back cyan-jade wind wings!
  windSandal: set => {
    sandal(set, 2, -5);
    // Twin multi-feathered cyan-jade wind wings sweeping back & up from both sides of the ankle!
    for (const sz of [-6, 6]) {
      // Lower primary feather
      box(set, -16, -2, sz, -4, 1, sz + (sz > 0 ? 1 : -1), C.CYAN_D);
      box(set, -19, 1, sz, -6, 4, sz + (sz > 0 ? 1 : -1), C.CYAN);
      // Middle feather
      box(set, -21, 4, sz, -8, 8, sz + (sz > 0 ? 1 : -1), C.CYAN);
      box(set, -22, 6, sz + (sz > 0 ? 1 : -1), -11, 9, sz + (sz > 0 ? 1 : -1), C.CYAN_L, 0.55);
      // Upper wingtip feather
      box(set, -18, 9, sz, -9, 13, sz + (sz > 0 ? 1 : -1), C.CYAN_L, 0.75);
      box(set, -15, 13, sz, -10, 15, sz, C.STEAM, 0.85);
    }
    // Crisp wind slipstream under sole
    box(set, -18, -9, -2, 12, -8, 2, C.CYAN_L, 0.65);
  },

  // 4. 蓄势待发 (`drawn` / `杀意`): Black-lacquer bronze-mounted scabbard + half-drawn gleaming steel blade & crimson glint!
  drawn: set => {
    // 1. Ornate black-and-vermilion lacquered scabbard (`y = -23..1`) with bronze throat, slide & chape
    box(set, -4, -23, -2, 3, 1, 2, C.LACQ);
    box(set, -3, -21, 2, 2, 0, 2, C.LACQ_L);
    // Bronze chape (`珌`), suspension slide (`璲`) & mouth collar (`吞口璏`)
    box(set, -5, -23, -3, 4, -20, 3, C.BRONZE);
    box(set, -5, -11, -3, 4, -8, 3, C.BRONZE);
    box(set, -5, -2, -3, 4, 1, 3, C.BRONZE_L);
    // Braided crimson sageo cord hanging from scabbard slide
    box(set, -8, -15, 1, -5, -9, 3, C.RED_L);
    box(set, -10, -20, 0, -7, -14, 2, C.RED);
    // 2. Gleaming steel blade drawn 11 cells out of scabbard mouth (`y = 2..12`) + hilt & ring-pommel above!
    box(set, -3, 2, -1, -2, 12, 1, C.STEEL_D);
    box(set, -1, 2, -1, 1, 12, 1, C.STEEL_L);
    box(set, 2, 2, 0, 2, 12, 1, C.EDGE);
    // Bronze guard (`y = 13..15`), crimson cord grip (`y = 16..22`), hollow ring-pommel (`y = 23..29`)
    box(set, -7, 13, -3, 6, 15, 3, C.BRONZE_L);
    for (let y = 16; y <= 22; y++) {
      box(set, -2, y, -1, 1, y, 1, y % 2 === 0 ? C.RED_L : C.RED_D);
    }
    ringZ(set, -0.5, 26, -1, 1, 4.0, 4.0, 1.8, 1.8, C.GOLD);
    // Sharp crimson-gold killing-intent cross-star flare right at the unsheathing mouth!
    box(set, 3, 3, 2, 12, 5, 3, C.RED_L, 0.85);
    box(set, 5, -1, 2, 7, 9, 3, C.RED_L, 0.85);
    box(set, 4, 4, 3, 9, 4, 4, C.HOT_W, 1.0);
  },

  // 5. 周天归元 (`cauldron`): Authentic Han 3-legged bronze alchemy tripod (`三足双耳青铜丹鼎`) + jade fire + golden pill!
  cauldron: set => {
    // 1. Three curved bronze beast-legs (`兽蹄三足`)
    for (const [lx, lz, dx] of [[-11, 6, -2], [11, 6, 2], [0, -11, 0]] as const) {
      box(set, lx - 2, -20, lz - 2, lx + 2, -15, lz + 2, C.BRONZE_D);
      box(set, lx - 2 + Math.sign(dx), -21, lz - 1, lx + 2 + Math.sign(dx), -19, lz + 2, C.GOLD_D);
      box(set, Math.round(lx * 0.85) - 2, -15, Math.round(lz * 0.85) - 2, Math.round(lx * 0.85) + 2, -10, Math.round(lz * 0.85) + 2, C.BRONZE);
    }
    // 2. Round lathed bronze cauldron belly (`y = -11..4`) with hollow elixir chamber!
    const prof: Array<[number, number, number]> = [
      [-11, 11, 0], [-10, 13.5, 0], [-9, 15, 0], [-8, 16.2, 11], [-7, 17, 12.5],
      [-6, 17.5, 13.5], [-5, 17.8, 14], [-4, 17.8, 14], [-3, 17.5, 13.5],
      [-2, 16.8, 13], [-1, 15.8, 12], [0, 14.8, 11.5], [1, 15.5, 12], [2, 17, 13], [3, 18, 13.5],
    ];
    for (const [y, rOut, rIn] of prof) {
      if (rIn === 0) {
        discY(set, 0, y, 0, rOut, rOut * 0.9, y <= -10 ? C.BRONZE_D : C.BRONZE, C.BRONZE_L);
      } else {
        const band = y >= -6 && y <= -3;
        ringY(
          set, 0, y, 0, rOut, rOut * 0.9, rIn, rIn * 0.9,
          y >= 2 ? C.GOLD : band ? C.BRONZE_D : C.BRONZE,
          y >= 2 ? C.GOLD_L : band ? C.GOLD : C.BRONZE_L,
          y <= 1 ? C.JADE_D : C.JADE,
        );
      }
    }
    // Raised bronze `饕餮` studs around belly band
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2 + 0.4;
      const rx = Math.round(Math.cos(ang) * 17.8), rz = Math.round(Math.sin(ang) * 16.0);
      box(set, rx - 1, -5, rz - 1, rx + 1, -4, rz + 1, C.GOLD_L);
    }
    // 3. Twin upright hollow loop handles (`双立耳`, signature Ding silhouette!)
    for (const sx of [-16, 14]) {
      box(set, sx, 3, -3, sx + 2, 11, 3, C.GOLD);
      box(set, sx, 4, -1, sx + 2, 9, 1, null);
      box(set, sx, 10, -3, sx + 2, 11, 3, C.GOLD_L);
    }
    // 4. Swirling emerald-jade alchemy mist inside mouth + levitating golden elixir pill (`九转金丹`)!
    discY(set, 0, 3, 0, 12.5, 11, C.JADE, undefined, 0.55);
    discY(set, 0, 5, 0, 8.5, 7.5, C.JADE_L, undefined, 0.75);
    ellipsoid(set, 0, 12, 0, 4.5, 4.5, 4.5, C.GOLD_L, 0.85);
    ellipsoid(set, -1, 13, 2, 2.2, 2.2, 2.2, C.HOT_W, 1.0);
  },

  // 6. 破势养气 (`jadeLotus`): 3-tiered 12-petal blooming celadon-jade lotus cradling a crimson vitality pearl!
  jadeLotus: set => {
    // 1. Dark nephrite scalloped lotus-leaf base (`墨玉荷叶托`)
    discY(set, 0, -13, 0, 18, 15, C.JADE_INK);
    discY(set, 0, -12, 0, 19.5, 16.5, C.JADE_D);
    // 2. Outer ring of 8 wide spreading jade petals (`外层覆莲瓣`)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      for (let t = 5; t <= 18; t++) {
        const px = Math.cos(a) * t, pz = Math.sin(a) * t * 0.88;
        const py = -11 + Math.round((t - 5) * 0.42);
        const r = Math.max(1.4, 4.4 - Math.abs(t - 12) * 0.36);
        discY(set, px, py, pz, r, r, t >= 15 ? C.JADE_L : C.JADE);
      }
    }
    // 3. Middle ring of 8 upturned celadon petals (`中层仰莲瓣`, rotated 22.5° to interleave!)
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      for (let t = 4; t <= 14; t++) {
        const px = Math.cos(a) * t, pz = Math.sin(a) * t * 0.88;
        const py = -8 + Math.round((t - 4) * 0.95);
        const r = Math.max(1.2, 3.8 - Math.abs(t - 9) * 0.35);
        discY(set, px, py, pz, r, r, t >= 11 ? C.JADE_L : C.JADE);
      }
    }
    // 4. Inner crown of 4 upright pale-celadon petals cupping the center
    for (const [dx, dz] of [[-5, 3], [5, 3], [-3, -5], [3, -5]]) {
      ellipsoid(set, dx, 1, dz, 3.2, 6.5, 2.8, C.JADE_L, 0.25);
    }
    // Golden stamen bed (`金莲蓬`) + levitating crimson-ruby vitality orb (`赤玉血丹`)!
    discY(set, 0, -2, 0, 6, 6, C.GOLD);
    ellipsoid(set, 0, 5, 0, 5.2, 5.8, 5.2, C.RED_L, 0.78);
    ellipsoid(set, -1.5, 7, 2.5, 2.2, 2.2, 2.2, C.HOT_W, 1.0);
  },

  // 7. 藏锋心眼 (`eyeSeal`): 8-lobed ancient Han bronze mirror (`八出葵花古铜镜`) with sculpted golden eye & blade pupil!
  eyeSeal: set => {
    // 1. Scalloped 8-lobed antique bronze mirror body (`x/y ~ -20..20`)
    discZ(set, 0, 0, -3, 0, 18, 18, C.BRONZE_D);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      discZ(set, Math.cos(a) * 14.5, Math.sin(a) * 14.5, -2, 1, 6.2, 6.2, C.BRONZE);
    }
    ringZ(set, 0, 0, 0, 2, 17.5, 17.5, 13.5, 13.5, C.GOLD);
    // 8 raised bronze studs on lobes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      discZ(set, Math.cos(a) * 16, Math.sin(a) * 16, 2, 3, 1.6, 1.6, C.GOLD_L);
    }
    // 2. Recessed dark-obsidian mirror face
    discZ(set, 0, 0, 0, 1, 13.8, 13.8, C.LACQ_D);
    // 3. Sculpted golden almond martial eye (`丹凤心眼`, smooth curved upper & lower eyelids!)
    for (let x = -12; x <= 12; x++) {
      const k = 1 - (x * x) / 148;
      const yTop = Math.round(7.2 * k);
      const yBot = -Math.round(6.5 * k);
      box(set, x, yTop - 1, 2, x, yTop + 1, 3, C.GOLD_L);
      box(set, x, yBot - 1, 2, x, yBot + 1, 3, C.GOLD);
      if (yTop - yBot > 2) box(set, x, yBot + 1, 1, x, yTop - 1, 2, 0x1c1420);
    }
    // Golden iris ring + razor-sharp vertical silver-white blade-slit pupil (`刀锋竖瞳`)!
    ringZ(set, 0, 0, 2, 3, 5.8, 5.8, 3.2, 3.2, C.GOLD_L, 0.35);
    box(set, -1, -9, 3, 1, 9, 4, C.EDGE, 0.9);
    box(set, 0, -11, 4, 0, 11, 5, C.HOT_W, 1.0);
  },

  // 8. 摧坚断骨 (`bone`): Anatomical 3D ivory bone cleanly snapped in the middle with marrow & bronze-red splints!
  bone: set => {
    // Left half (`x = -20..-3`, angled slightly upward toward the break!)
    ellipsoid(set, -18, -3, -2, 4.5, 4.5, 4.2, C.BONE_D);
    ellipsoid(set, -19, 3, 2, 4.8, 4.8, 4.2, C.BONE);
    for (let x = -16; x <= -3; x++) {
      const cy = Math.round((x + 16) * 0.18);
      discZ(set, x, cy, -3, 3, 1.5, 4.2, x >= -6 ? C.BONE_L : C.BONE);
    }
    // Jagged fractured left marrow face
    box(set, -3, 0, -2, -2, 5, 2, C.MARROW);
    box(set, -4, 4, 0, -1, 6, 2, C.BONE_L);

    // Right half (`x = 3..20`, angled slightly downward from the break!)
    ellipsoid(set, 18, 3, -2, 4.5, 4.5, 4.2, C.BONE_D);
    ellipsoid(set, 19, -3, 2, 4.8, 4.8, 4.2, C.BONE);
    for (let x = 3; x <= 16; x++) {
      const cy = Math.round((16 - x) * 0.18);
      discZ(set, x, cy, -3, 3, 1.5, 4.2, x <= 6 ? C.BONE_L : C.BONE);
    }
    box(set, 2, 0, -2, 3, 5, 2, C.MARROW);
    box(set, 1, -2, -1, 4, 0, 2, C.BONE_L);

    // Bronze splints & crimson cord wraps flanking the fracture + glowing amber impact spark in the gap!
    for (const bx of [-10, 8]) {
      box(set, bx, -3, -4, bx + 3, 6, 4, C.RED);
      box(set, bx, 4, 4, bx + 3, 6, 5, C.RED_L);
      box(set, bx - 1, -4, 4, bx + 4, -2, 5, C.BRONZE_L);
    }
    // Flying ivory bone splinters & golden fracture spark
    box(set, -1, 8, 1, 1, 11, 3, C.BONE_L);
    box(set, 2, 7, 2, 4, 9, 3, C.BONE);
    box(set, -1, 1, 1, 1, 5, 4, C.HOT_L, 0.9);
  },

  // 9. 龟息凝神 (`gourd` / `闭息`): Lathed double-bulb calabash medicine gourd + red cord/jade bead + `药` talisman!
  gourd: set => {
    // Potter's-wheel circular cross-sections (`y = -20..18`): plump lower belly, cinched waist, upper bulb, neck
    const prof: Array<[number, number, number]> = [
      [-20, 7, C.BREAD_D], [-19, 10, C.BREAD_D], [-18, 12.2, C.BREAD], [-17, 13.6, C.BREAD],
      [-16, 14.5, C.BREAD], [-15, 15.2, C.BREAD], [-14, 15.6, C.BREAD], [-13, 15.6, C.BREAD],
      [-12, 15.2, C.BREAD], [-11, 14.5, C.BREAD], [-10, 13.5, C.BREAD], [-9, 12, C.BREAD],
      [-8, 10, C.BREAD_D], [-7, 8, C.BREAD_D], [-6, 6.2, C.BREAD_D], [-5, 5.5, C.RED],
      [-4, 5.8, C.RED_L], [-3, 7.2, C.BREAD], [-2, 9, C.BREAD], [-1, 10.4, C.BREAD],
      [0, 11.2, C.BREAD], [1, 11.6, C.BREAD], [2, 11.6, C.BREAD], [3, 11.2, C.BREAD],
      [4, 10.4, C.BREAD], [5, 9.2, C.BREAD], [6, 7.6, C.BREAD], [7, 5.8, C.BREAD_D],
      [8, 4.2, C.BREAD_D], [9, 3.8, C.BREAD], [10, 4.0, C.BREAD_L],
      // Red-cloth-wrapped wooden stopper (`红布塞`)
      [11, 4.6, C.RED], [12, 4.8, C.RED_L], [13, 4.2, C.WOOD_L], [14, 3.8, C.WOOD_L], [15, 3.2, C.WOOD],
    ];
    for (const [y, r, col] of prof) {
      const hi = col === C.BREAD && ((y >= -16 && y <= -10) || (y >= -1 && y <= 4)) ? C.BREAD_L : undefined;
      discY(set, 0, y, 0, r, r * 0.92, col, hi);
    }
    // Braided crimson waist cord + hanging celadon jade bead & silk tassel on right!
    box(set, 5, -6, 2, 12, -3, 5, C.RED_L);
    ellipsoid(set, 12, -8, 4, 2.4, 2.4, 2.4, C.JADE_L, 0.35);
    box(set, 11, -15, 3, 13, -10, 5, C.RED);
    // Tilted diamond vermilion paper talisman (`朱砂封药符`) pasted on lower belly!
    for (let dy = -18; dy <= -9; dy++) {
      const hw = 4 - Math.abs(dy + 13.5);
      if (hw >= 0) {
        const w = Math.floor(hw);
        box(set, -w, dy, 14, w, dy, 15, C.RED_L);
      }
    }
    box(set, -1, -15, 16, 1, -12, 16, C.GOLD_L);
  },

  // —— 四件随身信物 + 刀客总览未佩带紫檀信物匣 ——

  ks_duwu: set => wineJar(set, 0, 3),

  // 孙婆婆信物 · 青玉百草香囊 (`ks_sunao`): Plump embroidered celadon-silk sachet + gold lotus stitch + twin tassels!
  ks_sunao: set => {
    const prof: Array<[number, number, number]> = [
      [-12, 6, C.JADE_D], [-11, 9, C.JADE_D], [-10, 11.5, C.JADE], [-9, 13, C.JADE],
      [-8, 14, C.JADE], [-7, 14.6, C.JADE], [-6, 14.8, C.JADE], [-5, 14.6, C.JADE],
      [-4, 14, C.JADE], [-3, 13, C.JADE], [-2, 11.5, C.JADE], [-1, 9.5, C.JADE_D],
      [0, 7.5, C.JADE_D], [1, 6, C.RED], [2, 6.2, C.RED_L], [3, 7.5, C.JADE],
      [4, 8.8, C.JADE_L], [5, 9.5, C.JADE_L],
    ];
    for (const [y, r, col] of prof) {
      discY(set, -2, y, 0, r, r * 0.68, col, col === C.JADE ? C.JADE_L : undefined);
    }
    // Gold-thread embroidered herb/lotus medallion on front face
    ringZ(set, -2, -6, 10, 11, 5.5, 5.5, 2.8, 2.8, C.GOLD_L);
    discZ(set, -2, -6, 11, 11, 1.8, 1.8, C.RED_L);
    // Top silk hanging loop + sweeping right-side crimson silk cord & twin tassels
    ringZ(set, -2, 10, -1, 1, 4.5, 5.5, 2.2, 3.2, C.RED_L);
    box(set, 4, 0, 2, 12, 3, 4, C.RED_L);
    box(set, 11, -13, 2, 13, 1, 4, C.RED);
    ellipsoid(set, 12, -3, 3, 2.2, 2.2, 2.2, C.GOLD_L);
    box(set, 9, -17, 2, 15, -13, 4, C.RED_L);
  },

  // 冯铁臂信物 · 百辟铁砧坠 (`ks_fengtiebi`): Forged iron anvil talisman + crossed bronze blacksmith hammer + ember!
  ks_fengtiebi: set => {
    // Hanging crimson cord loop at top
    ringZ(set, 0, 17, -1, 1, 4.2, 4.2, 2.0, 2.0, C.RED_L);
    // Detailed miniature horn anvil (`y = -15..3`)
    box(set, -12, -15, -6, 10, -12, 6, C.IRON_D);
    box(set, -7, -11, -4, 5, -5, 4, C.IRON);
    box(set, -14, -4, -6, 10, 2, 6, C.IRON_L);
    box(set, -13, 2, -5, 10, 3, 5, C.STEEL_L);
    for (let x = 11; x <= 19; x++) {
      const r = Math.max(1, Math.round(4 * (1 - (x - 11) / 9)));
      box(set, x, 2 - r, -r, x, 2, r, C.STEEL);
    }
    // Glowing molten rune core inlaid on anvil flank + resting gilded blacksmith hammer!
    discZ(set, -2, -6, 4, 5, 4.2, 3.2, C.HOT, 0.85);
    discZ(set, -2, -6, 5, 6, 2.0, 1.8, C.HOT_W, 1.0);
    box(set, -2, 3, -1, 1, 15, 1, C.WOOD_L);
    box(set, -8, 8, -3, 7, 13, 3, C.BRONZE);
    box(set, -8, 12, -3, 7, 13, 3, C.GOLD_L);
  },

  // 卢昭信物 · 青竹占风卦筒 (`ks_luzhao`): Lathed green-bamboo divination tube + carved trigram bands + 5 tally sticks!
  ks_luzhao: set => {
    // Cylindrical bamboo tube (`y = -15..6`) with hollow mouth & bamboo node ridges
    for (let y = -15; y <= 6; y++) {
      const node = y === -13 || y === -4 || y === 5;
      const rOut = node ? 10.6 : 9.6;
      if (y <= -13) {
        discY(set, 0, y, 0, rOut, rOut, node ? C.BAM_D : C.BAM, C.BAM_E);
      } else {
        ringY(set, 0, y, 0, rOut, rOut, 6.8, 6.8, node ? C.CORD : C.BAM, node ? C.BRONZE_L : C.BAM_E, C.WOOD_D);
      }
    }
    // Carved jade `八卦` trigram bars on front of cylinder
    for (const ty of [-9, -7, -1, 1]) {
      box(set, -4, ty, 9, ty === -7 ? -1 : 4, ty, 10, C.JADE_L, 0.45);
      if (ty === -7) box(set, 1, ty, 9, 4, ty, 10, C.JADE_L, 0.45);
    }
    // 5 bamboo divination tally sticks (`卦签`) fanning out of the hollow tube with vermilion tips!
    for (const [sx, sz, h] of [[-5, -1, 16], [-2, 2, 19], [1, -2, 21], [4, 1, 18], [-1, -4, 15]] as const) {
      box(set, sx, 2, sz, sx + 1, h - 3, sz + 1, C.BAM_E);
      box(set, sx, h - 2, sz, sx + 1, h, sz + 1, C.RED_L);
    }
    // Bottom crimson silk tassel
    box(set, -1, -22, 0, 1, -16, 1, C.RED_L);
    box(set, -3, -24, -1, 3, -21, 2, C.RED);
  },

  // 刀客总览未佩带槽位专用 · 紫檀铜扣信物匣 (`keepsakeBox`): Ornate rosewood keepsake casket with bronze cloud clasp!
  keepsakeBox: set => {
    // Stepped bracket feet
    for (const sx of [-15, 11]) {
      for (const sz of [-9, 6]) box(set, sx, -14, sz, sx + 4, -11, sz + 3, C.LACQ_D);
    }
    // Rosewood chest body + bevelled lid
    box(set, -16, -11, -10, 16, 3, 10, C.LACQ);
    box(set, -15, -10, 10, 15, 2, 10, C.LACQ_L);
    box(set, -17, 3, -11, 17, 5, 11, C.BRONZE_D);
    box(set, -16, 5, -10, 16, 9, 10, C.LACQ_L);
    box(set, -14, 9, -8, 14, 11, 8, C.LACQ);
    // Gilded bronze corner mounts & front cloud hasp (`如意云扣`)
    for (const sx of [-17, 14]) {
      box(set, sx, -11, -11, sx + 3, -7, 11, C.BRONZE);
      box(set, sx, 3, -11, sx + 3, 7, 11, C.BRONZE_L);
    }
    discZ(set, 0, 3, 11, 12, 4.5, 4.5, C.BRONZE_L);
    box(set, -1, -2, 12, 1, 4, 13, C.GOLD_L);
  },

  // —— 历史秘传 / 复仇碑 / 古窑长明灯典藏微缩模型 (同步升级至精细体素标准) ——

  quick: set => {
    sabre(set, 0, -4, 22);
    for (const [x, y0, y1] of [[-7, 2, 20], [-11, 7, 16], [7, 0, 14]]) box(set, x, y0, -2, x + 1, y1, 0, C.CYAN_L, 0.5);
  },
  extra: set => { sabre(set, -5, -2, 20); sabre(set, 5, -6, 20); },
  sunder: set => {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = -14 + c * 7, y = -14 + r * 7;
        box(set, x, y, -1, x + 5, y + 5, 2, C.IRON);
        box(set, x, y + 5, 2, x + 5, y + 5, 2, C.STEEL);
        box(set, x + 5, y + 2, 0, x + 6, y + 3, 2, C.RED);
      }
    }
    for (let y = -15; y <= 15; y++) {
      const cx = Math.round(Math.sin(y * 0.25) * 2);
      box(set, cx - 1, y, -2, cx + 1, y, 3, null);
    }
  },
  behead: set => {
    ellipsoid(set, 0, 0, 0, 14, 10, 12, C.IRON);
    ringY(set, 0, 2, 0, 15, 13, 11, 9, C.YELLOW, C.YELLOW_L);
    box(set, 13, -10, 0, 17, 2, 3, C.YELLOW);
    box(set, -1, -11, -13, 1, 11, 14, null);
    box(set, 0, -14, 2, 0, 14, 5, C.EDGE);
  },
  bleed: set => {
    sabre(set, -4, -4, 20);
    ellipsoid(set, 8, 2, 2, 4, 5, 4, C.BLOOD_L);
    box(set, 7, 7, 1, 9, 11, 3, C.RED_L);
  },
  drink: set => {
    for (const [lx, lz] of [[-7, 4], [7, 4], [0, -7]] as const) box(set, lx - 1, -16, lz - 1, lx + 1, -5, lz + 1, C.BRONZE_D);
    for (let y = -5; y <= 5; y++) ringY(set, 0, y, 0, 9 + y * 0.3, 8, 6, 5, C.BRONZE, C.GOLD, C.BLOOD);
    box(set, 9, 3, -2, 16, 6, 2, C.GOLD);
    box(set, -14, 3, -2, -9, 6, 2, C.BRONZE);
    ellipsoid(set, 0, 11, 0, 3.5, 3.5, 3.5, C.RED_L, 0.8);
  },
  frenzy: set => {
    ringY(set, 0, 2, 0, 13, 10, 9, 6, C.RED, C.RED_L);
    ringY(set, 0, 3, 0, 13, 10, 9, 6, C.RED_L);
    box(set, 11, -14, 0, 15, 3, 2, C.RED);
    box(set, 15, -18, -1, 18, -2, 1, C.RED_D);
  },
  draw: set => ART.drawn(set),
  counter: set => {
    sabre(set, -2, -5, 22);
    box(set, -18, 8, -3, 14, 10, -1, C.WOOD);
    box(set, 14, 7, -3, 20, 11, -1, C.STEEL_L);
    discZ(set, 1, 9, 2, 4, 3, 3, C.HOT_W, 1);
  },
  evade: set => {
    boot(set, 2, -8);
    for (const [y, x0] of [[-4, -19], [2, -21], [8, -17]]) box(set, x0, y, -1, -9, y + 1, 1, C.CYAN_L, 0.6);
  },
  darts3: set => { dart(set, -10, -3); dart(set, 0, 2); dart(set, 10, -3); },
  bladeWind: set => {
    sabre(set, -12, -5, 20);
    for (let y = -14; y <= 14; y++) {
      const x = 6 + Math.round((1 - (y * y) / 210) * 10);
      box(set, x - 4, y, -1, x, y, 2, C.STEEL_L);
      set(x + 1, y, 0, C.EDGE, 0.7);
    }
  },
  halberd: set => {
    box(set, -1, -20, -1, 1, 16, 1, C.WOOD);
    box(set, -1, 12, -1, 1, 22, 1, C.EDGE);
    for (let y = 2; y <= 14; y++) {
      const xOut = 9 + Math.round((1 - Math.pow((y - 8) / 7, 2)) * 4);
      box(set, 5, y, -1, xOut, y, 1, xOut >= 11 ? C.GOLD_L : C.GOLD);
    }
    box(set, 2, 5, -1, 6, 7, 1, C.BRONZE);
    box(set, 2, 10, -1, 6, 12, 1, C.BRONZE);
    box(set, -5, 8, 1, 3, 11, 3, C.RED_L);
    box(set, -6, 0, 1, -3, 8, 2, C.RED);
  },
  tripleCrescent: set => {
    for (const [oy, c1, c2] of [[-12, C.VIOLET_D, C.VIOLET], [-1, C.VIOLET, C.VIOLET_L], [10, C.VIOLET_L, C.HOT_L]] as const) {
      for (let x = -15; x <= 15; x++) {
        const arcY = oy + Math.round((1 - (x * x) / 240) * 5);
        box(set, x, arcY, -1, x, arcY + 2, 1, c1);
        box(set, x, arcY + 2, 1, x, arcY + 3, 2, c2, 0.55);
      }
    }
  },
  ironGauntlet: set => {
    box(set, -9, -16, -5, 9, 2, 5, C.IRON_D);
    box(set, -8, -14, 5, 8, 0, 5, C.VIOLET_D);
    box(set, -10, 0, -6, 10, 3, 6, C.BRONZE_L);
    box(set, -10, 3, -5, 10, 12, 5, C.IRON_L);
    for (const kx of [-8, -3, 2, 7]) {
      box(set, kx, 10, -3, kx + 3, 16, 4, C.STEEL);
      box(set, kx, 10, 4, kx + 3, 13, 6, C.GOLD_L);
    }
  },
  crossDarts: set => {
    ringZ(set, 0, 0, -3, -1, 15, 15, 11, 11, C.VIOLET_D);
    dart(set, -7, -2);
    dart(set, 7, -2);
    discZ(set, 0, 4, 3, 4, 3, 3, C.CYAN_L, 0.85);
  },
  warHammer: set => {
    box(set, -2, -20, -2, 2, 6, 2, C.WOOD_D);
    box(set, -2, -20, -2, 2, -17, 2, C.BRONZE);
    box(set, -15, 4, -7, 15, 16, 7, C.IRON);
    box(set, -15, 15, -7, 15, 16, 7, C.STEEL_L);
    for (const sx of [-17, 15]) box(set, sx, 6, -5, sx + 2, 14, 5, C.GOLD);
    discZ(set, 0, 10, 7, 8, 4, 4, C.VIOLET_L, 0.55);
  },
  // 传国翠玉印 (`jadeSeal`): Carved nephrite square imperial seal + coiled golden dragon knob + vermilion ink base!
  jadeSeal: set => {
    box(set, -14, -14, -10, 14, -11, 10, C.RED_L);
    box(set, -14, -11, -10, 14, 2, 10, C.JADE);
    box(set, -13, -10, 10, 13, 1, 10, C.JADE_L);
    box(set, -14, 1, -10, 14, 2, 10, C.JADE_L);
    // Carved arched dragon-loop handle (`蟠龙印钮`) on top
    ringZ(set, 0, 6, -4, 4, 8, 7, 3.5, 3, C.GOLD);
    box(set, -6, 11, -3, 6, 13, 3, C.GOLD_L);
    discZ(set, 0, 8, 4, 5, 2.5, 2.5, C.HOT_L, 0.65);
  },
  // 贯钱串 (`coinString`): Braided red silk cord stringing 5 detailed `五铢` square-hole gold coins!
  coinString: set => {
    box(set, -1, -18, 0, 1, 18, 1, C.RED_L);
    ringZ(set, 0, 19, 0, 1, 3.5, 3.5, 1.5, 1.5, C.RED);
    for (const [cx, cy, cz] of [[0, 11, 2], [-7, 4, 3], [7, 2, 2], [-5, -6, 3], [5, -10, 2]] as const) {
      coin5(set, cx, cy, cz, 6);
    }
  },

  // —— 古窑长明灯 21 件典藏展品微缩模型（配色严格对齐 heroineFine.ts 刘白实机造型） ——
  outfitHat: set => {
    for (let i = 0; i <= 8; i++) discY(set, 0, 3 + i, 0, Math.max(2, 18 - i * 2), Math.max(2, 16 - i * 1.8), i >= 8 ? 0x5a5658 : (i % 2 ? 0x5c4a3c : 0x3d3027));
    ellipsoid(set, 0, -1, 0, 6, 5, 6, 0xe8e4e0);
    box(set, -4, -4, 3, 4, -1, 6, 0xf0ccb0);
    box(set, -7, 0, 5, 7, 2, 7, 0xbc322b);
    box(set, -11, -16, -5, 11, -5, 5, 0x33323a);
    box(set, -11, -9, -5, 11, -5, 5, 0x6a5c52);
    box(set, -9, -12, 5, 9, -10, 6, 0xbc322b);
  },
  outfitWhite: set => {
    ellipsoid(set, 0, 8, 0, 7, 7, 7, 0xe8e4e0);
    box(set, -4, 2, 4, 4, 5, 7, 0xf0ccb0);
    box(set, 5, -8, -4, 11, 10, 2, 0xf6f3ee);
    discY(set, 0, 15, -2, 3.2, 3.2, 0xbc322b);
    box(set, -8, 6, 5, 8, 8, 7, 0xbc322b);
    box(set, -11, -16, -5, 11, 1, 5, 0x33323a);
    box(set, -11, -5, -5, 11, 1, 5, 0x6a5c52);
    box(set, -9, -10, 5, 9, -8, 6, 0xbc322b);
  },
  outfitHatClassic: set => {
    for (let i = 0; i <= 8; i++) discY(set, 0, 3 + i, 0, Math.max(2, 18 - i * 2), Math.max(2, 16 - i * 1.8), i % 2 ? C.STRAW : C.STRAW_L);
    ellipsoid(set, 0, -1, 0, 6, 5, 6, C.LINEN);
    box(set, -4, -4, 3, 4, -1, 6, 0xf0ccb0);
    box(set, -7, 0, 5, 7, 2, 7, C.RED_L);
    box(set, -10, -16, -5, 10, -5, 5, C.CLOTH);
    box(set, -4, -14, 5, 4, -6, 6, C.LINEN_L);
  },
  outfitWhiteClassic: set => {
    ellipsoid(set, 0, 8, 0, 7, 7, 7, C.STEAM);
    box(set, -4, 2, 4, 4, 5, 7, 0xf0ccb0);
    box(set, 5, -8, -4, 11, 10, 2, C.BONE_L);
    box(set, -8, 6, 5, 8, 8, 7, C.RED_L);
    box(set, -10, -16, -5, 10, 1, 5, C.IRON);
    box(set, -8, -15, 5, 8, -1, 5, C.CLOTH_L);
  },
  outfitSnow: set => {
    // 雪夜白蓑 (heroineFine.ts buildSnowFine): 霜白斗笠 + 朱红笠顶 + 银白发与赤红蒙眼布 + 素雪短氅 + 朱红腰带
    for (let i = 0; i <= 8; i++) discY(set, 0, 3 + i, 0, Math.max(2, 18 - i * 2), Math.max(2, 16 - i * 1.8), i >= 8 ? 0xb8302a : (i % 2 ? 0xe6eef6 : 0xa8b8cc));
    ellipsoid(set, 0, -1, 0, 6, 5, 6, 0xe8e4e0);
    box(set, -4, -4, 3, 4, -1, 6, 0xf0ccb0);
    box(set, -7, 0, 5, 7, 2, 7, 0xc82c26);
    box(set, -11, -16, -5, 11, -5, 5, 0xdce4ee);
    box(set, -11, -9, -5, 11, -5, 5, 0xe6edf6);
    box(set, -4, -10, 5, 4, -6, 6, 0x2a3444);
    box(set, -9, -12, 5, 9, -10, 6, 0xc82c26);
  },
  outfitObsidian: set => {
    // 玄铁短氅 (heroineFine.ts buildObsidianFine): 乌铁斗笠 + 鎏金笠顶 + 银白发与赤金蒙眼布 + 玄黑短氅 + 暗金腰带
    for (let i = 0; i <= 8; i++) discY(set, 0, 3 + i, 0, Math.max(2, 18 - i * 2), Math.max(2, 16 - i * 1.8), i >= 8 ? 0xe6b860 : (i % 2 ? 0x262830 : 0x16171d));
    ellipsoid(set, 0, -1, 0, 6, 5, 6, 0xe8e4e0);
    box(set, -4, -4, 3, 4, -1, 6, 0xf0ccb0);
    box(set, -7, 0, 5, 7, 2, 7, 0xd09a40);
    box(set, -11, -16, -5, 11, -5, 5, 0x1d1e24);
    box(set, -11, -9, -5, 11, -5, 5, 0x272830);
    box(set, -9, -12, 5, 9, -10, 6, 0xb88634);
  },
  outfitCrimson: set => {
    // 朱缨赤客 (heroineFine.ts buildCrimsonFine): 银白高马尾 + 金环发带 + 鎏金蒙眼布 + 朱砂战袍暗红短氅 + 玄黑金扣腰带
    ellipsoid(set, 0, 8, 0, 7, 7, 7, 0xe8e4e0);
    box(set, -4, 2, 4, 4, 5, 7, 0xf0ccb0);
    box(set, 5, -8, -4, 11, 10, 2, 0xf6f3ee);
    discY(set, 0, 15, -2, 3.2, 3.2, 0xe6be68);
    box(set, -8, 6, 5, 8, 8, 7, 0xe6be68);
    box(set, -11, -16, -5, 11, 1, 5, 0x8e2220);
    box(set, -11, -5, -5, 11, 1, 5, 0x6c1a1c);
    box(set, -9, -10, 5, 9, -8, 6, 0x1a1820);
    box(set, -3, -10, 6, 3, -8, 6, 0xd29c46);
  },
  fxInk: set => {
    sabre(set, -6, -4, 19);
    for (let y = -13; y <= 15; y++) {
      const x = 5 + Math.round((1 - (y * y) / 230) * 10);
      box(set, x - 3, y, 1, x, y, 2, C.IRON_D);
      set(x + 1, y, 2, C.STEAM, 0.45);
    }
    for (const [sx, sy] of [[12, 10], [15, 2], [11, -8]]) discZ(set, sx, sy, 3, 3, 1.8, 1.8, C.RED_L, 0.8);
  },
  fxEmber: set => {
    sabre(set, -6, -4, 19);
    for (let y = -13; y <= 15; y++) {
      const x = 5 + Math.round((1 - (y * y) / 230) * 10);
      box(set, x - 3, y, 1, x, y, 2, C.HOT, 0.75);
      set(x + 1, y, 2, C.HOT_W, 1.0);
    }
  },
  fxFrost: set => {
    sabre(set, -6, -4, 19);
    for (let y = -13; y <= 15; y++) {
      const x = 5 + Math.round((1 - (y * y) / 230) * 10);
      box(set, x - 3, y, 1, x, y, 2, C.CYAN, 0.75);
      set(x + 1, y, 2, C.STEAM, 1.0);
    }
  },
  skinIron: set => {
    ringZ(set, 0, 0, -2, 2, 16, 16, 11, 11, C.IRON);
    discZ(set, 0, 0, -1, 1, 12, 12, C.IRON_D);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      discZ(set, Math.cos(a) * 13.5, Math.sin(a) * 13.5, 2, 3, 1.6, 1.6, C.BRONZE_L);
    }
  },
  skinLacquer: set => {
    box(set, -14, -14, -2, 14, 14, 2, C.LACQ);
    box(set, -12, -12, 2, 12, 12, 3, C.RED);
    box(set, -9, -9, 3, 9, 9, 3, C.LACQ);
    ringZ(set, 0, 0, 3, 4, 6, 6, 3, 3, C.GOLD_L);
  },
  filterInk: set => {
    discZ(set, 0, 0, -2, 2, 16, 16, C.STEAM);
    for (let x = -16; x <= 0; x++) for (let y = -16; y <= 16; y++) if (x * x + y * y <= 256) box(set, x, y, -2, x, y, 3, C.IRON_D);
    box(set, -4, -4, 3, 4, 4, 4, C.RED_L);
  },
  moodDusk: set => {
    discZ(set, 0, 5, -2, 1, 11, 11, C.HOT, 0.75);
    discZ(set, 0, 5, 1, 2, 7, 7, C.HOT_L, 0.95);
    box(set, -18, -8, 1, 18, -2, 3, C.CLAY_D);
    box(set, -15, -15, 2, 15, -7, 4, C.IRON);
  },
  moodSnow: set => {
    discZ(set, -4, 7, -1, 1, 8, 8, C.YELLOW_L, 0.85);
    discZ(set, -1, 9, -2, 2, 6.5, 6.5, null);
    box(set, -17, -15, -3, 17, -9, 3, C.STEAM);
    for (const [x, y] of [[7, 10], [12, 3], [-5, -2], [8, -4], [-12, 1]]) discZ(set, x, y, 2, 3, 1.5, 1.5, C.CYAN_L, 0.9);
  },
  moodRain: set => {
    for (const bx of [-10, 6]) {
      for (let y = -16; y <= 16; y++) discY(set, bx, y, 0, y % 8 === 0 ? 2.6 : 2.0, 2.0, C.JADE);
    }
    for (const [x, y] of [[-2, 9], [1, -3], [-15, 4], [13, 7], [2, -12]]) box(set, x, y, 2, x, y + 5, 3, C.CYAN_L, 0.8);
  },
  moodSunset: set => {
    discZ(set, 0, 4, -2, 1, 12, 12, C.RED_L, 0.7);
    discZ(set, 0, 4, 1, 2, 8, 8, C.HOT_L, 0.95);
    box(set, -18, -6, 2, 18, -3, 3, C.BREAD_L);
    box(set, -16, -13, 1, 16, -7, 2, C.VIOLET_D);
  },
  decorCat: set => {
    ellipsoid(set, 0, -7, 0, 9, 8, 7, C.BREAD);
    ellipsoid(set, -3, 5, 1, 6.5, 5.5, 6, C.BREAD_L);
    box(set, -8, 9, 0, -5, 14, 2, C.BREAD_D);
    box(set, 0, 9, 0, 3, 14, 2, C.BREAD_D);
    box(set, -6, 5, 6, -5, 6, 7, C.IRON_D);
    box(set, -1, 5, 6, 0, 6, 7, C.IRON_D);
    box(set, 8, -10, -2, 14, 3, 1, C.BREAD_D);
  },
  decorLamp: set => {
    discY(set, 0, -16, 0, 10, 10, C.STEEL_D);
    box(set, -3, -15, -3, 3, -3, 3, C.IRON_L);
    box(set, -8, -2, -8, 8, 8, 8, C.IRON);
    box(set, -5, 0, -8, 5, 6, 8, C.HOT_L, 0.95);
    for (let i = 0; i <= 5; i++) discY(set, 0, 9 + i, 0, 13 - i * 2, 13 - i * 2, C.STEEL_D);
  },
  decorChime: set => {
    box(set, -14, 14, -2, 14, 16, 2, C.WOOD);
    for (const [bx, h] of [[-10, 18], [0, 24], [10, 16]] as const) {
      box(set, bx, 14 - h, 0, bx, 14, 0, C.CORD);
      discY(set, bx, 12 - h, 0, 3.2, 3.2, C.JADE_L, undefined, 0.45);
      discY(set, bx, 10 - h, 0, 2.2, 2.2, C.GOLD_L, undefined, 0.65);
    }
  },
  decorBoat: set => {
    for (let x = -16; x <= 16; x++) {
      const hz = Math.max(2, Math.round(7 * (1 - (x * x) / 300)));
      box(set, x, -12, -hz, x, -7, hz, C.WOOD);
    }
    ellipsoid(set, 0, 0, 0, 6, 8, 6, C.RED_L, 0.65);
    ellipsoid(set, 0, 0, 2, 3.5, 5, 4, C.HOT_W, 1.0);
  },
};

/** a real model for an item / card key, or null if there is none (the caller keeps its old picture) */
export function itemModel(key: string): Model3D | null {
  const art = ART[key];
  return art ? customIcon3D('item:' + key, art) : null;
}

/** the item for a card id (a boon id, a 刀谱 card, a provision, a hideout upgrade, arcana, stele, shop, leave, the run's last card) */
export function itemForCard(id: string): string | null {
  if (ART[id]) return id;
  if (id.startsWith('ms_')) return 'scroll';
  const m: Record<string, string> = {
    meal_feast: 'cake', meal_purse: 'purse', meal_wine: 'wine', meal_keep: 'cake', meal_ad_wine: 'wine',
    leave: 'signpost', again: 'sabre', retry: 'sabre', return: 'boot',
    dead_home: 'boot', dead_revive: 'gourd', haul_bonus: 'purse',
    div_blood: 'jadeLotus', div_poise: 'bone', div_shadow: 'eyeSeal', div_gale: 'windSandal',
    ks_duwu: 'ks_duwu', ks_sunao: 'ks_sunao', ks_fengtiebi: 'ks_fengtiebi', ks_luzhao: 'ks_luzhao',
    // 冯铁臂锻坊 (5 distinct forge relics)
    mu_blade: 'anvil', mu_haste: 'whetstone', mu_charge: 'brazier', mu_darts: 'dartCase', mu_reroll: 'brazier', mu_manual: 'book',
    // 旧药棚兼容 + 孙媪 3×3 悟性阵 (9 distinct talisman relics)
    mu_vigor: 'medBowl', mu_breath: 'gourd', mu_intent: 'drawn', mu_ear: 'needles',
    arc_vigor: 'medBowl', arc_ear: 'needles', arc_wind: 'windSandal', arc_intent: 'drawn',
    arc_center: 'cauldron', arc_leech: 'jadeLotus', arc_keen: 'eyeSeal', arc_poise: 'bone', arc_breath: 'gourd',
    // 复仇碑 4 座双面石碑 (8 distinct Yang / Yin relics)
    mr_edge: 'halberd', mr_edge_yang: 'halberd', mr_edge_yin: 'tripleCrescent',
    mr_step: 'evade', mr_step_yang: 'evade', mr_step_yin: 'ironGauntlet',
    mr_arms: 'crossDarts', mr_arms_yang: 'crossDarts', mr_arms_yin: 'warHammer',
    mr_luck: 'jadeSeal', mr_luck_yang: 'jadeSeal', mr_luck_yin: 'coinString',
    // 行商货摊 (6 distinct wares)
    shop_buy_boon: 'scroll', shop_buy_heal: 'medBowl', shop_buy_sharpen: 'whetstone',
    shop_buy_vigor: 'gourd', shop_buy_reroll: 'brazier', shop_buy_satchel: 'purse',
    // 古窑长明灯 21 件典藏展品 (行头 / 刀光 / 界面 / 时辰 / 摆件)
    col_outfit_hat: 'outfitHat', col_outfit_white: 'outfitWhite',
    col_outfit_hat_classic: 'outfitHatClassic', col_outfit_white_classic: 'outfitWhiteClassic',
    col_outfit_snow: 'outfitSnow',
    col_outfit_obsidian: 'outfitObsidian', col_outfit_crimson: 'outfitCrimson',
    col_fx_default: 'sabre', col_fx_ink: 'fxInk', col_fx_ember: 'fxEmber', col_fx_frostmoon: 'fxFrost',
    col_skin_iron: 'skinIron', col_skin_lacquer: 'skinLacquer', col_skin_bamboo: 'book', col_filter_ink: 'filterInk',
    col_mood_default: 'moodDusk', col_mood_snow_night: 'moodSnow', col_mood_autumn_rain: 'moodRain', col_mood_sunset: 'moodSunset',
    col_decor_cat: 'decorCat', col_decor_lamp: 'decorLamp', col_decor_chime: 'decorChime', col_decor_boat: 'decorBoat',
  };
  return m[id] ?? null;
}

export const ITEM_KEYS = Object.keys(ART);
