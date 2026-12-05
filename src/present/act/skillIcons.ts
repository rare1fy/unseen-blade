// act-29 / act-151 / act-199 / act-205: High-precision fine-voxel (48×48–52×52 grid) 3D skill & boon diorama icons.
// Visual hierarchy:
//   · Base & Manual Moves (`ART`): Frameless open-silhouette 3D forged-steel weapons, boots & wind/slash arcs.
//   · School Boons (`BOON_ART`): Narrow-rimmed 50×50 carved mineral/bronze/jade seal medallions with a deep 38×38 dark-lacquer
//     inner stage and high-relief 3D miniature sculptures (voxToon cel-shaded, zero Lego-block abstraction).
import { attachOverlay3D, customIcon3D, type Model3D } from '../ui3d/models3d';
import { box, type Set3 } from '../ui3d/models3dArt';
import type { BoonId } from './boons';
import { btnIcon3D } from './icons3d';
import { ITEM_PROPS } from './itemModels';
import { LINK_COLORS, type BaseIcon, type LinkIcon } from './skillInfo';

type Art = (set: Set3) => void;
type Turn = 0 | 1 | 2 | 3;

const C = {
  edge: 0xf4f8ff, steelL: 0xd4dfe9, steel: 0x9aa7b5, steelD: 0x56606e,
  ironL: 0x626876, iron: 0x3c414d, ironD: 0x20232c,
  goldL: 0xfae094, gold: 0xd8a64e, goldD: 0x8c6220,
  leatherL: 0x7c503c, leather: 0x482622, leatherD: 0x261312,
  stringL: 0xe85a62, string: 0xb22c38, stringD: 0x6e1620,
  linen: 0xe2d6be, blood: 0x9c1824, bloodL: 0xe4323c,
  skin: 0xd4a482, strawL: 0xecd082, straw: 0xc8a450, strawD: 0x8e6e2e,
  slateL: 0x6e7280, slate: 0x484b56, slateD: 0x2a2c35,
  earth: 0x84624a, sand: 0xbfa074,
  ghostL: 0xe6f2ff, ghost: 0x92b4dc, ghostD: 0x3b5070,
  // 4-Archetype mineral signatures
  crimson: 0xdc2c34, crimsonL: 0xff7870,
  amber: 0xf2ad2c, amberL: 0xfff296,
  cyan: 0x44cef6, cyanL: 0xbcf8ff,
  violet: 0x8c62f0, violetL: 0xd8c0ff,
  jade: 0x38cf82, jadeL: 0xa4ffd0,
  lava: 0xf86824, lavaL: 0xffd468, hotW: 0xfffbe0,
};

const { boot } = ITEM_PROPS;

const at = (set: Set3, ox: number, oy: number, oz = 0, turn: Turn = 0): Set3 => {
  const dx = [1, 0, -1, 0][turn], dy = [0, 1, 0, -1][turn];
  return (x, y, z, col, glow) => set(ox + x * dx + y * dy, oy + y * dx - x * dy, oz + z, col, glow);
};

const darken = (col: number, k = 0.55) => {
  const r = Math.round(((col >> 16) & 255) * k);
  const g = Math.round(((col >> 8) & 255) * k);
  const b = Math.round((col & 255) * k);
  return (r << 16) | (g << 8) | b;
};

function discY(set: Set3, cx: number, y: number, cz: number, rx: number, rz: number, col: number, g = 0) {
  const ix = Math.ceil(rx), iz = Math.ceil(rz);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dz = -iz; dz <= iz; dz++) {
      if ((dx * dx) / Math.max(0.25, rx * rx) + (dz * dz) / Math.max(0.25, rz * rz) <= 1.02) {
        set(Math.round(cx + dx), y, Math.round(cz + dz), col, g);
      }
    }
  }
}

function discZ(set: Set3, cx: number, cy: number, z0: number, z1: number, rx: number, ry: number, col: number | null, g = 0) {
  const ix = Math.ceil(rx), iy = Math.ceil(ry);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dy = -iy; dy <= iy; dy++) {
      if ((dx * dx) / Math.max(0.25, rx * rx) + (dy * dy) / Math.max(0.25, ry * ry) <= 1.02) {
        for (let z = z0; z <= z1; z++) set(Math.round(cx + dx), Math.round(cy + dy), z, col, g);
      }
    }
  }
}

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

function ellipsoid(set: Set3, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, col: number, g = 0) {
  const ix = Math.ceil(rx), iy = Math.ceil(ry), iz = Math.ceil(rz);
  for (let dx = -ix; dx <= ix; dx++) {
    for (let dy = -iy; dy <= iy; dy++) {
      for (let dz = -iz; dz <= iz; dz++) {
        if ((dx * dx) / Math.max(0.25, rx * rx) + (dy * dy) / Math.max(0.25, ry * ry) + (dz * dz) / Math.max(0.25, rz * rz) <= 1.02) {
          set(Math.round(cx + dx), Math.round(cy + dy), Math.round(cz + dz), col, g);
        }
      }
    }
  }
}

/** High-precision Han ring-pommel sabre (`环首刀`) tailored for 48–52 cell compositions:
 *  crisp 4-cell bevelled blade, fuller groove, curved chisel tip, bronze guard, wrapped crimson hilt & round hollow ring-pommel. */
function fineSabre(
  set: Set3, ox = 0, oy = 0, bLen = 22,
  opts: { edgeDir?: 1 | -1; tint?: 'steel' | 'gold' | 'crimson'; tassel?: boolean } = {},
) {
  const dir = opts.edgeDir ?? 1;
  const tint = opts.tint ?? 'steel';
  const cSpine = tint === 'gold' ? C.goldD : tint === 'crimson' ? 0x5c141c : C.steelD;
  const cBody = tint === 'gold' ? C.gold : tint === 'crimson' ? C.crimson : C.steel;
  const cBevel = tint === 'gold' ? C.goldL : tint === 'crimson' ? C.crimsonL : C.steelL;
  const cEdge = tint === 'gold' ? C.amberL : tint === 'crimson' ? 0xffc0b8 : C.edge;
  const gl = tint === 'steel' ? 0 : 0.35;

  const tipH = Math.max(4, Math.round(bLen * 0.24));
  const bodyTop = oy + bLen - tipH;
  for (let y = oy + 1; y <= bodyTop; y++) {
    box(set, ox - dir, y, -1, ox - dir, y, 1, cSpine, gl * 0.5);
    box(set, ox, y, -1, ox + dir, y, 1, cBody, gl);
    box(set, ox + dir * 2, y, -1, ox + dir * 2, y, 1, cBevel, gl);
    set(ox + dir * 3, y, 0, cEdge, gl ? 0.65 : 0);
    if (y >= oy + 3 && y <= bodyTop - 2) set(ox, y, 2, cSpine);
  }
  // Curved Han chisel-point taper toward spine
  for (let i = 0; i < tipH; i++) {
    const y = bodyTop + 1 + i;
    const p = (i + 1) / tipH;
    const reach = p < 0.38 ? 3 : p < 0.72 ? 2 : p < 0.92 ? 1 : 0;
    for (let k = -1; k <= reach; k++) {
      box(set, ox + dir * k, y, -1, ox + dir * k, y, 1, k >= reach - 1 ? cEdge : cBevel, gl);
    }
  }
  // Dark forged iron collar + cross-guard (`寒铁刀镡`, matching Liu Bai's 寒山旧刀; gold-tinted aura blades keep gilded fittings)
  const cGuard = tint === 'gold' ? C.gold : 0x464c5a;
  const cGuardL = tint === 'gold' ? C.goldL : 0x6c7486;
  const cGripA = tint === 'gold' ? C.leather : 0x181922;
  const cGripB = tint === 'gold' ? C.string : 0x2c2f3f;
  const cGripHi = tint === 'gold' ? C.stringL : 0x464c5a;
  box(set, ox - 2, oy + 1, -2, ox + 2, oy + 2, 2, cGuard);
  box(set, ox - 4, oy - 1, -2, ox + 4, oy, 2, cGuard);
  box(set, ox - 3, oy, 2, ox + 3, oy, 2, cGuardL);
  // Cord-wrapped grip (`墨绳缠柄`)
  const gLen = Math.max(5, Math.round(bLen * 0.28));
  const gy0 = oy - 1 - gLen;
  for (let y = gy0; y <= oy - 2; y++) {
    const c = (y - gy0) % 2 === 0 ? cGripB : cGripA;
    box(set, ox - 1, y, -1, ox + 1, y, 1, c);
    if ((y - gy0) % 2 === 0) box(set, ox - 1, y, 2, ox + 1, y, 2, cGripHi);
  }
  // Round hollow ring-pommel (`寒铁环首`)
  const rCy = gy0 - 3;
  ringZ(set, ox, rCy, -1, 1, 3.4, 3.4, 1.5, 1.5, cGuard);
  ringZ(set, ox, rCy, 2, 2, 3.1, 3.1, 1.6, 1.6, cGuardL);
  if (opts.tassel) {
    box(set, ox - dir * 2, rCy - 6, 0, ox - dir, rCy - 3, 1, 0xdc4a3e);
    box(set, ox - dir * 3, rCy - 8, -1, ox - dir * 2, rCy - 5, 0, 0xbc322b);
  }
}

/** High-precision willow-leaf throwing dart (`柳叶镖`) sized cleanly for multi-dart fan / orbit compositions (`~27` cells). */
function fineDart(set: Set3, ox = 0, oy = 0, bLen = 16, cyanTint = false) {
  const cMid = cyanTint ? C.cyan : C.steel;
  const cHi = cyanTint ? C.cyanL : C.steelL;
  for (let i = 1; i <= bLen; i++) {
    const u = i / bLen;
    const hw = u < 0.2 ? 1 : u < 0.62 ? 2.5 : u < 0.82 ? 1.5 : 0.5;
    const xL = Math.round(ox - hw), xR = Math.round(ox + hw);
    box(set, xL, oy + i, -1, xR, oy + i, 1, cMid, cyanTint ? 0.3 : 0);
    set(xL, oy + i, 0, C.edge, cyanTint ? 0.6 : 0);
    set(xR, oy + i, 0, cHi, cyanTint ? 0.4 : 0);
    if (hw >= 1.5) box(set, ox, oy + i, -2, ox, oy + i, 2, C.edge, cyanTint ? 0.55 : 0);
  }
  box(set, ox - 1, oy - 1, -1, ox + 1, oy, 1, C.gold);
  ringZ(set, ox, oy - 3, -1, 1, 2.3, 2.3, 0.9, 0.9, C.goldL);
  box(set, ox - 2, oy - 8, 0, ox - 1, oy - 5, 1, C.stringL);
  box(set, ox + 1, oy - 7, -1, ox + 2, oy - 5, 0, C.string);
}

/** Smooth curved crescent slash arc (`弯月刀光`) around `(cx, cy)` from angle `a0` to `a1` (radians). */
function slashArcBand(
  set: Set3, cx: number, cy: number, z: number,
  rx: number, ry: number, thick: number, a0: number, a1: number,
  colOuter: number, colInner: number, glowOuter = 0.65,
) {
  const steps = Math.max(36, Math.round(Math.abs(a1 - a0) * Math.max(rx, ry) * 2.2));
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = a0 + (a1 - a0) * u;
    const taper = Math.sin(u * Math.PI);
    const w = Math.max(1, Math.round(thick * (0.28 + 0.72 * taper)));
    for (let rOff = 0; rOff < w; rOff++) {
      const px = Math.round(cx + Math.cos(a) * (rx - rOff));
      const py = Math.round(cy + Math.sin(a) * (ry - rOff));
      const isOuter = rOff <= 1;
      box(set, px, py, z - (isOuter ? 0 : 1), px, py, z + (isOuter ? 1 : 0), isOuter ? colOuter : colInner, isOuter ? glowOuter : 0);
    }
  }
}

/** Detailed lacquered Han scabbard with bronze throat, suspension slide & chape (`黑漆铜装刀鞘`). */
function fineScabbard(set: Set3, mouthY: number, exposedBlade: number) {
  box(set, -3, mouthY - 24, -2, 3, mouthY, 2, C.leather);
  box(set, -2, mouthY - 22, 2, 2, mouthY - 2, 2, C.leatherL);
  for (const by of [mouthY - 24, mouthY - 12, mouthY - 2]) {
    box(set, -4, by, -3, 4, by + 2, 3, C.gold);
    box(set, -3, by + 1, 3, 3, by + 2, 3, C.goldL);
  }
  // Crimson sageo cord on side
  box(set, -7, mouthY - 16, 1, -4, mouthY - 10, 2, C.stringL);
  if (exposedBlade > 0) {
    box(set, -2, mouthY + 1, -1, -1, mouthY + exposedBlade, 1, C.steelD);
    box(set, 0, mouthY + 1, -1, 1, mouthY + exposedBlade, 1, C.steelL);
    box(set, 2, mouthY + 1, 0, 2, mouthY + exposedBlade, 1, C.edge);
  }
  const gy = mouthY + exposedBlade + 1;
  box(set, -6, gy, -3, 6, gy + 2, 3, C.goldL);
  for (let y = gy + 3; y <= gy + 9; y++) {
    box(set, -1, y, -1, 1, y, 1, y % 2 === 0 ? C.stringL : C.leather);
  }
  ringZ(set, 0, gy + 13, -1, 1, 3.6, 3.6, 1.6, 1.6, C.gold);
}

// ---------------------------------------------------------------- Four 50×50 Narrow-Rimmed Archetype Seal Medallions
// Outer diameter ~48–50 fine cells, thin 3-cell carved bezel, deep 38×38 dark-lacquer stage (`z = -3..-2`) so sculpted 3D reliefs pop!

/** 血刃 · 赤玉海棠菱印 (`bloodSeal`, 50×50 fine cells) */
function bloodSeal(set: Set3) {
  for (let y = -24; y <= 24; y++) {
    const ay = Math.abs(y);
    // Scalloped lozenge-octagon with broad interior (`hw = 24` at waist, `14` at top/bottom, `38×38` stage!)
    const hw = ay <= 8 ? 23 : Math.max(8, Math.round(23 - (ay - 8) * 0.92));
    box(set, -hw, y, -5, hw, y, -3, 0x3e0b13);
    if (hw >= 4 && ay <= 21) {
      box(set, -hw + 3, y, -3, hw - 3, y, -2, 0x13060a);
    }
    const rim = Math.min(3, hw);
    box(set, -hw, y, -2, -hw + rim - 1, y, 0, 0xc82430);
    box(set, hw - rim + 1, y, -2, hw, y, 0, 0x7a121c);
    if (ay >= 22) box(set, -hw, y, -2, hw, y, 0, y > 0 ? 0xe0343e : 0x6c1018);
  }
  // Inner hairline gold-crimson fillet + 4 faceted blood-ruby cardinal studs
  ringZ(set, 0, 0, -2, -1, 18.5, 18.5, 17.2, 17.2, 0x62141e);
  for (const [sx, sy] of [[0, 22], [0, -22], [-22, 0], [22, 0]]) {
    discZ(set, sx, sy, 0, 1, 2.2, 2.2, sy >= 0 && sx <= 0 ? C.crimsonL : C.crimson, 0.45);
  }
}

/** 破势 · 鎏金八角重盾印 (`poiseSeal`, 48×48 fine cells) */
function poiseSeal(set: Set3) {
  for (let y = -23; y <= 23; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 12 ? 23 : 23 - (ay - 12);
    box(set, -hw, y, -5, hw, y, -3, 0x4c300c);
    if (ay <= 20 && hw >= 4) {
      box(set, -hw + 3, y, -3, hw - 3, y, -2, 0x15100a);
    }
    if (ay >= 21) {
      box(set, -hw, y, -2, hw, y, 0, y > 0 ? 0xf0c252 : 0x7c4e14);
    } else {
      box(set, -hw, y, -2, -hw + 2, y, 0, 0xe0aa3a);
      box(set, hw - 2, y, -2, hw, y, 0, 0x865618);
    }
  }
  // 8 forged bronze corner rivets on the octagonal bevels
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      discZ(set, sx * 19, sy * 12, 0, 1, 1.6, 1.6, C.amberL, 0.4);
      discZ(set, sx * 12, sy * 19, 0, 1, 1.6, 1.6, C.amberL, 0.4);
    }
  }
}

/** 影镖 · 玄紫六棱星芒符 (`shadowSeal`, 50×50 fine cells) */
function shadowSeal(set: Set3) {
  for (let y = -24; y <= 24; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 13 ? 21 : Math.max(7, Math.round(21 - (ay - 13) * 1.25));
    box(set, -hw, y, -5, hw, y, -3, 0x221542);
    if (ay <= 21 && hw >= 4) {
      box(set, -hw + 3, y, -3, hw - 3, y, -2, 0x0b0a18);
    }
    if (ay >= 22) {
      box(set, -hw, y, -2, hw, y, 0, y > 0 ? C.cyan : 0x56389e);
    } else {
      box(set, -hw, y, -2, -hw + 2, y, 0, 0x8860e6);
      box(set, hw - 2, y, -2, hw, y, 0, 0x4c2e90);
    }
  }
  for (const sx of [-1, 1]) {
    box(set, sx * 20 - 1, -4, 0, sx * 20 + 1, 4, 1, C.cyanL, 0.55);
  }
}

/** 凌空 · 展翼青玉风雷印 (`galeSeal`, 50×48 fine cells) */
function galeSeal(set: Set3) {
  for (let y = -22; y <= 22; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 11 ? 21 : Math.max(8, 21 - (ay - 11));
    box(set, -hw, y, -5, hw, y, -3, 0x123e2b);
    if (ay <= 19 && hw >= 4) {
      box(set, -hw + 3, y, -3, hw - 3, y, -2, 0x091512);
    }
    if (ay >= 20) {
      box(set, -hw, y, -2, hw, y, 0, y > 0 ? 0x72ebb0 : 0x1c5c3e);
    } else {
      box(set, -hw, y, -2, -hw + 2, y, 0, 0x3ac67e);
      box(set, hw - 2, y, -2, hw, y, 0, 0x1e6c48);
    }
  }
  // Sculpted upper feathered jade wings flanking top corners
  for (const sx of [-1, 1]) {
    box(set, sx * 20, 8, -3, sx * 24, 15, 0, 0x34b472);
    box(set, sx * 21, 14, -2, sx * 26, 19, 1, C.jadeL, 0.45);
    box(set, sx * 19, -15, -3, sx * 22, -10, 0, 0x248254);
  }
}

/** 合璧 · 双色阴阳鎏金印 (`dualSeal`, 50×50 fine cells — split-mineral bezel uniting two archetypes) */
function dualSeal(set: Set3, colL: number, colR: number) {
  for (let y = -23; y <= 23; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 11 ? 23 : Math.max(9, 23 - (ay - 11));
    box(set, -hw, y, -5, 0, y, -3, darken(colL, 0.45));
    box(set, 1, y, -5, hw, y, -3, darken(colR, 0.45));
    if (ay <= 20 && hw >= 4) {
      box(set, -hw + 3, y, -3, hw - 3, y, -2, 0x100c14);
    }
    if (ay >= 21) {
      box(set, -hw, y, -2, 0, y, 0, colL);
      box(set, 1, y, -2, hw, y, 0, colR);
    } else {
      box(set, -hw, y, -2, -hw + 2, y, 0, colL);
      box(set, hw - 2, y, -2, hw, y, 0, colR);
    }
  }
  ringZ(set, 0, 0, -2, -1, 18.5, 18.5, 17.2, 17.2, C.gold);
  for (const [sx, sy] of [[0, 22], [0, -22], [-22, 0], [22, 0]]) {
    discZ(set, sx, sy, 0, 1, 2.0, 2.0, C.amberL, 0.6);
  }
}

/** Fine-voxel 3D burnished-gold upward chevron crown (`▲`升阶金冠) at top-right of Boon Upgrade seals. */
function upgradeCrest(set: Set3) {
  const ox = 19, oy = 18;
  for (let row = 0; row <= 8; row++) {
    const hw = 8 - row;
    const y = oy - 3 + row;
    const col = row >= 6 ? C.hotW : row >= 3 ? C.amberL : C.gold;
    box(set, ox - hw, y, 2, ox + hw, y, 5, col, row >= 5 ? 0.85 : 0.25);
  }
  // Cut notched chevron hollow at bottom so it reads as a sharp sculpted `▲` crest, not a triangle blob!
  for (let row = 0; row <= 3; row++) {
    const hw = 3 - row;
    box(set, ox - hw, oy - 3 + row, 2, ox + hw, oy - 3 + row, 6, 0x784c12);
  }
}

// ---------------------------------------------------------------- 16 School Boon High-Relief 3D Dioramas (`BOON_ART`)

const BOON_ART: Record<BoonId, Art> = {
  // —— 血刃 (Crimson Blood-Jade Seal + Blades & Blood Vessels) ——

  // 1. 嗜血 (`bloodlust`): Twin staggered fine Han ring-pommel sabres (silver front + crimson shadow echo) + sweeping blood-crescent!
  bloodlust: set => {
    bloodSeal(set);
    fineSabre(at(set, 6, -4, 0), 0, 0, 21, { tint: 'crimson' });
    fineSabre(at(set, -6, -2, 3), 0, 0, 22, { tint: 'steel', tassel: true });
    slashArcBand(set, 0, 4, 5, 16, 13, 3, 0.35, 2.55, C.crimsonL, C.blood, 0.78);
  },

  // 2. 见红 (`bleed`): Close-up razor steel sabre tip thrusting up-left + 3 plump 3D teardrop blood rubies dripping off the edge!
  bleed: set => {
    bloodSeal(set);
    fineSabre(at(set, -8, -4, 3), 0, 0, 23, { tint: 'steel' });
    // Crimson blood streak clinging along the razor edge
    box(set, -4, 8, 4, -3, 18, 5, C.bloodL, 0.55);
    // Large primary sculpted 3D blood teardrop on right + two smaller falling droplets!
    ellipsoid(set, 8, -4, 3, 6.2, 6.8, 5.2, C.blood);
    ellipsoid(set, 8, -3, 4, 4.8, 5.2, 4.2, C.crimson);
    for (let dy = 3; dy <= 10; dy++) {
      const r = Math.max(0.7, 4.8 * (1 - (dy - 2) / 9));
      discY(set, 8, dy, 3.5, r, r * 0.85, dy >= 8 ? C.crimsonL : C.crimson);
    }
    ellipsoid(set, 6, -2, 7, 1.8, 2.2, 1.5, 0xffb8b0, 0.9);
    // Secondary droplet above-left & tiny droplet below
    ellipsoid(set, 2, 11, 4, 2.4, 3.0, 2.2, C.crimsonL, 0.5);
    box(set, 2, 14, 4, 2, 16, 4, C.crimsonL);
    ellipsoid(set, 13, -13, 3, 2.0, 2.4, 2.0, C.crimson);
  },

  // 3. 斩首 (`behead`): Authentic Han Yellow-Turban iron war-helmet cloven cleanly into left & right halves by a vertical sabre!
  behead: set => {
    bloodSeal(set);
    // Left & right cloven halves of domed iron helmet + yellow turban cloth headband + lamellar cheek-guards
    for (const side of [-1, 1] as const) {
      const cx = side * 3;
      for (let y = -10; y <= 8; y++) {
        const u = Math.max(0, (y + 4) / 13);
        const r = Math.round(13 * Math.sqrt(Math.max(0.08, 1 - u * u * 0.85)));
        for (let dx = 2; dx <= r; dx++) {
          const x = cx + side * dx;
          const zMax = Math.max(1, Math.round(Math.sqrt(Math.max(1, r * r - dx * dx)) * 0.55));
          const isTurban = y >= 0 && y <= 4;
          const isBrow = y === -1;
          const col = isTurban ? (dx <= 6 ? C.strawL : C.straw) : isBrow ? C.gold : C.ironL;
          box(set, x, y, 0, x, y, zMax + 1, col);
          // Hollow dark interior visible near the cut!
          if (dx <= 4 && y >= -7 && y <= -2) box(set, x, y, 2, x, y, zMax + 1, C.leatherD);
        }
      }
      // Laced lamellar cheek-guards (`顿项`) hanging down outer sides
      box(set, side * 11, -14, 0, side * 16, -4, 3, C.iron);
      box(set, side * 12, -10, 3, side * 15, -9, 4, C.string);
    }
    // Fluttering yellow turban knot & tail on right
    box(set, 15, -8, 1, 19, 3, 3, C.straw);
    box(set, 18, -13, 0, 21, -4, 2, C.strawD);
    // Heavy gleaming cold-steel sabre blade driven straight down through the split (`x = -2..2, y = -19..20`)!
    box(set, -2, -18, 2, -1, 18, 5, C.steel);
    box(set, 0, -19, 2, 1, 18, 5, C.steelL);
    box(set, 1, -20, 4, 2, 18, 6, C.edge);
    box(set, -6, 18, 1, 6, 20, 6, C.goldL);
    // Crimson cleave sparks along the split
    for (const [sx, sy] of [[-4, 10], [4, 9], [-5, -12], [5, -13]]) {
      discZ(set, sx, sy, 4, 6, 1.6, 1.6, C.crimsonL, 0.85);
    }
  },

  // 4. 饮血 (`drink`): Museum-grade 3-legged Han bronze `爵` wine vessel with spout, tail & twin posts brimming with ruby blood!
  drink: set => {
    bloodSeal(set);
    // Three slender splayed triangular bronze legs (`爵三足`)
    for (const [lxTop, lxBot, lz] of [[-6, -11, 3], [6, 11, 3], [0, 0, -5]] as const) {
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const x = Math.round(lxTop + (lxBot - lxTop) * u);
        const y = -5 - i;
        box(set, x - 1, y, lz - 1, x + 1, y, lz + 1, i >= 9 ? C.goldD : C.gold);
      }
    }
    // Lathed bronze `爵` cup body (`y = -5..5`) with carved band & crimson blood pool inside
    for (let y = -5; y <= 5; y++) {
      const r = y < 0 ? 7.5 + (y + 5) * 0.4 : 9.2 + y * 0.5;
      discY(set, 0, y, 1, r, r * 0.72, y === 0 || y === 1 ? C.goldD : C.gold);
      if (y >= 3) discY(set, 0, y, 1, r - 2.2, (r - 2.2) * 0.72, y === 5 ? C.crimson : C.blood, y === 5 ? 0.55 : 0);
    }
    // Long curved pouring spout (`流`, right `x = 8..18`) & pointed tail (`尾`, left `x = -16..-8`)
    for (let x = 8; x <= 18; x++) {
      const lift = Math.round((x - 8) * 0.35);
      const hw = Math.max(1, 4 - Math.floor((x - 8) / 4));
      box(set, x, 3 + lift, 1 - hw, x, 5 + lift, 1 + hw, C.goldL);
      box(set, x, 5 + lift, 1 - hw + 1, x, 5 + lift, 1 + hw - 1, C.crimson, 0.45);
    }
    for (let x = -16; x <= -8; x++) {
      const lift = Math.round((-8 - x) * 0.42);
      const hw = Math.max(1, 4 - Math.floor((-8 - x) / 3));
      box(set, x, 3 + lift, 1 - hw, x, 5 + lift, 1 + hw, C.gold);
    }
    // Side loop handle (`鋬`) + twin mushroom-capped rim pillars (`双柱`, signature `爵` silhouette!)
    ringZ(set, -9, -1, 0, 2, 3.2, 4.0, 1.4, 2.0, C.goldD);
    for (const px of [-3, 4]) {
      box(set, px, 5, 1, px + 1, 10, 2, C.goldL);
      discY(set, px + 0.5, 11, 1.5, 2.6, 2.6, C.amberL);
    }
    // Levitating ruby vitality pearl & rising blood droplets above cup!
    ellipsoid(set, 1, 15, 3, 3.8, 4.2, 3.8, C.crimson, 0.75);
    ellipsoid(set, 0, 16, 5, 1.8, 1.8, 1.8, 0xffc0b8, 1.0);
  },

  // —— 破势 (Octagonal Forged-Gold Crest + Blade-Waves & Shattered Shield) ——

  // 5. 趁虚 (`exploit`): Horizontal fine Han sabre on left launching a grand 34-cell razor crescent moon blade-wave on right!
  exploit: set => {
    poiseSeal(set);
    fineSabre(at(set, -7, 0, 3, 1), 0, 0, 16, { tint: 'steel' });
    // Sweeping 3-layer crescent moon blade-wave (`弯月刀芒`, `x = 1..18, y = -17..17`)
    for (let y = -17; y <= 17; y++) {
      const u = y / 17;
      const curve = 1 - u * u;
      const xOuter = Math.round(4 + curve * 13);
      const thick = Math.max(1, Math.round(curve * 6.5));
      const xInner = xOuter - thick;
      box(set, xInner, y, 1, xOuter - 2, y, 3, C.goldL);
      box(set, xOuter - 2, y, 2, xOuter, y, 4, C.edge);
      if (Math.abs(y) <= 13) box(set, xOuter, y, 3, xOuter + 1, y, 5, C.amberL, 0.85);
    }
    // Crisp horizontal wind slipstreams
    for (const [wy, x0, x1] of [[9, -8, 6], [-9, -8, 6], [0, -2, 10]] as const) {
      box(set, x0, wy, 4, x1, wy + 1, 5, C.amberL, 0.7);
    }
  },

  // 6. 重锋 (`heavyEdge`): Central gilded octagonal guard-hub + 4 curved steel sabre blades in clockwise pinwheel vortex!
  heavyEdge: set => {
    poiseSeal(set);
    // Outer wind-vortex ring behind blades
    ringZ(set, 0, 0, 0, 1, 16.5, 16.5, 14.5, 14.5, C.goldD);
    // 4 curved single-edged steel sabre blades rotating around center (`turn = 0, 1, 2, 3`)
    for (const turn of [0, 1, 2, 3] as Turn[]) {
      const p = at(set, 0, 0, 3, turn);
      for (let r = 5; r <= 18; r++) {
        const sweepX = Math.round(((r - 5) * (r - 5)) / 24);
        const w = r <= 14 ? 4 : Math.max(1, 19 - r);
        box(p, sweepX - 1, r, -1, sweepX, r, 1, C.steelD);
        box(p, sweepX + 1, r, -1, sweepX + w - 1, r, 2, C.steelL);
        box(p, sweepX + w, r, 0, sweepX + w, r, 2, r >= 13 ? C.amberL : C.edge, r >= 13 ? 0.75 : 0);
      }
    }
    // Ornate central gilded-bronze hub + glowing amber boss
    discZ(set, 0, 0, 2, 5, 5.2, 5.2, C.gold);
    ringZ(set, 0, 0, 4, 5, 5.2, 5.2, 3.0, 3.0, C.goldL);
    discZ(set, 0, 0, 5, 6, 2.4, 2.4, C.amberL, 0.9);
  },

  // 7. 蓄锐 (`focusQi`): Gleaming cold-steel sabre in front + burnished-gold phantom echo sabre right behind + twin slash arc!
  focusQi: set => {
    poiseSeal(set);
    // Golden echo phantom sabre (`z = 1`) + front cold-steel sabre (`z = 4`)
    fineSabre(at(set, 6, -3, 1), 0, 0, 21, { tint: 'gold' });
    fineSabre(at(set, -5, -1, 4), 0, 0, 22, { tint: 'steel', tassel: true });
    // Twin concentric golden iai-slash trails linking real blade & echo blade!
    slashArcBand(set, 0, 3, 2, 16, 14, 2, 0.25, 2.35, C.amberL, C.gold, 0.8);
    slashArcBand(set, -2, 5, 5, 13, 11, 2, 0.45, 2.15, C.edge, C.steelL, 0.55);
  },

  // 8. 碎甲 (`sunder`): Curved riveted dark-iron Heater/Tower Shield violently shattered down the middle with golden shockwave!
  sunder: set => {
    poiseSeal(set);
    // Left & right shattered halves of a curved heater shield (`x = -17..-4` and `x = 4..17`), heaved apart!
    for (const side of [-1, 1] as const) {
      for (let y = -15; y <= 14; y++) {
        // Tapered heater-shield bottom curve (`y < -2` narrows smoothly toward bottom point!)
        const maxSpan = y >= -2 ? 16 : Math.max(5, Math.round(16 - (-2 - y) * 0.82));
        const jag = ((Math.abs(y * 7) % 3) === 0 ? 5 : 4); // Jagged split inner edge!
        if (maxSpan <= jag) continue;
        for (let dx = jag; dx <= maxSpan; dx++) {
          const x = side * dx;
          const archZ = Math.round((1 - dx / 18) * 2); // Curved convex 3D shield face + tilted outward break!
          const isRim = dx >= maxSpan - 2 || y >= 12 || (y < -2 && dx >= maxSpan - 2);
          box(set, x, y, 1 + archZ, x, y, 3 + archZ, isRim ? C.steel : C.iron);
          // Horizontal iron reinforcement bands across shield face
          if (!isRim && (y === 4 || y === -5)) set(x, y, 4 + archZ, C.ironL);
        }
      }
      // Split half of central bronze shield boss (`盾脐`) + corner rivets
      discZ(set, side * 6, 1, 4, 6, 2.6, 3.4, C.gold);
      discZ(set, side * 13, 10, 3, 4, 1.4, 1.4, C.goldL);
    }
    // Blazing golden-white shockwave starburst & flying iron shield shards erupting from the central breach!
    box(set, -1, -15, 3, 1, 15, 6, C.amberL, 0.9);
    for (const [sx, sy, sw, sh] of [[-7, 7, 3, 2], [6, 8, 3, 2], [-6, -8, 3, 2], [6, -7, 3, 2]] as const) {
      box(set, sx, sy, 4, sx + sw - 1, sy + sh - 1, 6, C.steelL);
    }
    discZ(set, 0, 1, 5, 7, 4.2, 4.2, C.hotW, 1.0);
    box(set, -9, 0, 5, 9, 2, 6, C.amberL, 0.9);
  },

  // —— 影脉 (Hexagonal Night-Violet Seal + Acupoint Rune, Shadow Mark & Echoes) ——

  // 9. 影印 (`shadowMark`): High-detail 3D bust of Liu Bai — lathed conical bamboo hat, flowing white hair, crimson blindfold & cyan ghost rim!
  shadowMark: set => {
    shadowSeal(set);
    // 1. Lathed circular conical woven bamboo hat (`斗笠`, `y = 5..15`, wide brim `r = 18` tapering to apex `r = 2`!)
    for (let i = 0; i <= 10; i++) {
      const r = Math.max(1.8, 18.5 - i * 1.68);
      const col = i === 0 ? C.strawD : i % 2 === 0 ? C.straw : C.strawL;
      discY(set, 0, 5 + i, 2, r, r * 0.72, col);
    }
    // 2. Sculpted pale-jade phantom head (`y = -5..5`) + iconic crimson blindfold ribbon & fluttering tail!
    ellipsoid(set, 0, 0, 2, 6.2, 6.2, 5.5, C.ghostL);
    // Crimson blindfold band (`朱红蒙眼布`) wrapping across brow + trailing knot on right
    box(set, -7, 0, 6, 7, 3, 8, C.crimsonL, 0.55);
    box(set, -7, 0, 2, 7, 3, 6, C.crimson);
    box(set, 7, -6, 2, 11, 2, 5, C.crimson);
    box(set, 10, -11, 1, 14, -3, 4, C.crimsonL, 0.45);
    // 3. Flowing white side-locks (`白发垂鬓`) framing both cheeks + back hair
    for (const sx of [-1, 1]) {
      box(set, sx * 7 - 1, -11, 3, sx * 5 + 1, 4, 6, C.edge);
    }
    // 4. Crossed dark-indigo `交领` martial robe shoulders (`y = -17..-6`) + ghostly cyan phantom rim!
    for (let y = -17; y <= -6; y++) {
      const hw = Math.min(14, 8 + Math.round((-5 - y) * 0.7));
      box(set, -hw, y, 0, hw, y, 4, C.ghostD);
      box(set, -hw, y, 3, -hw + 2, y, 5, C.cyan, 0.55);
      box(set, hw - 2, y, 3, hw, y, 5, C.cyan, 0.55);
    }
    // White inner V-collar lapel
    for (let i = 0; i <= 6; i++) {
      const w = Math.max(1, 5 - Math.floor(i * 0.7));
      box(set, -w, -6 - i, 4, w, -6 - i, 5, C.edge);
    }
  },

  // 10. 追影 (`shadowEcho`): Three diamond-faceted steel willow-leaf darts fanning cleanly upward with crimson tassels & cyan wake!
  shadowEcho: set => {
    shadowSeal(set);
    // Outer left & right fanned darts + tall front-center lead dart
    fineDart(at(set, -11, -3, 2), 0, 0, 15);
    fineDart(at(set, 11, -3, 2), 0, 0, 15);
    fineDart(at(set, 0, 0, 4), 0, 0, 17, true);
    // Sweeping cyan launch arc across the base
    slashArcBand(set, 0, -9, 2, 14, 6, 2, 3.4, 6.0, C.cyanL, C.violet, 0.75);
  },

  // 11. 回息 (`quickBreath`): Smooth circular cyan-violet wind-orbit ring + two sleek willow-leaf darts curving head-to-tail!
  quickBreath: set => {
    shadowSeal(set);
    // Smooth elliptical return-orbit wind track (`rx = 16, ry = 13`)
    slashArcBand(set, 0, 0, 2, 16, 13, 3, -0.3, 2.8, C.cyanL, C.cyan, 0.75);
    slashArcBand(set, 0, 0, 2, 16, 13, 3, 2.84, 5.95, C.violetL, C.violet, 0.75);
    // Outbound willow-leaf dart flying right along top of loop (`y = +10`) + returning dart flying left along bottom (`y = -10`)!
    fineDart(at(set, -3, 10, 4, 1), 0, 0, 15);
    fineDart(at(set, 3, -10, 4, 3), 0, 0, 15, true);
  },

  // 12. 截脉 (`pin`): Cracked slate ground slab with glowing cyan binding rune + large shadow willow-dart plunged straight down!
  pin: set => {
    shadowSeal(set);
    // Bevelled slate stone floor at bottom + glowing circular cyan-violet binding rune (`点穴阵`)
    discY(set, 0, -14, 2, 15, 7, C.slateD);
    discY(set, 0, -12, 2, 14, 6.5, C.slate);
    ringZ(set, 0, -11, 3, 5, 13, 4.5, 9.5, 2.5, C.cyanL, 0.85);
    discZ(set, 0, -11, 4, 5, 4, 2, C.violetL, 0.7);
    // Large vertical shadow willow-leaf dart plunged point-down into the rune center (`turn = 2`)!
    fineDart(at(set, 0, 8, 5, 2), 0, 0, 18, true);
    // 4 cyan shadow-pinning spikes rising around impact point
    for (const [px, h] of [[-9, -5], [-5, -3], [5, -3], [9, -5]] as const) {
      box(set, px, -11, 4, px + 1, h, 5, C.cyanL, 0.75);
    }
  },

  // —— 化劲 (Winged Carved-Jade Seal + Ward Qi, Swift Wind, Momentum & Counter Edge) ——

  // 13. 护体 (`wardQi`): Laced Han iron lamellar cuirass (`札甲护心镜`) fortified with emerald jade aura!
  wardQi: set => {
    galeSeal(set);
    // Detailed laced Han iron lamellar breastplate (`x = -11..9, y = -14..13`)
    for (let r = 0; r < 5; r++) {
      const y0 = -13 + r * 5;
      const rowW = r === 4 ? 12 : r === 2 ? 9 : 10;
      for (let plate = -rowW; plate <= rowW - 3; plate += 4) {
        box(set, plate - 1, y0, 0, plate + 1, y0 + 4, 3, C.iron);
        box(set, plate - 1, y0 + 3, 3, plate + 1, y0 + 4, 3, C.steel);
        set(plate + 2, y0 + 2, 3, C.string);
      }
    }
    // Curved shoulder pauldrons + gilded chest mirror (`护心镜`)
    box(set, -14, 7, 0, -10, 13, 3, C.ironL);
    box(set, 8, 7, 0, 12, 13, 3, C.ironL);
    ringZ(set, -1, 2, 3, 4, 5.2, 5.2, 2.2, 2.2, C.goldL);
    // Long gleaming sabre & jade qi ward shimmer
    fineSabre(at(set, -6, 1, 5, 1), 0, 0, 21, { tint: 'steel' });
    box(set, 4, 0, 5, 19, 2, 7, C.jadeL, 0.9);
    box(set, 12, 6, 4, 15, 9, 6, C.ironL);
    box(set, 13, -6, 4, 16, -3, 6, C.steel);
  },

  // 14. 乘风 (`swiftWind`): Linen-wrapped martial boot sprinting right + horizontal Han sabre & sweeping emerald gale ribbons!
  swiftWind: set => {
    galeSeal(set);
    boot(at(set, -3, -14, 2));
    fineSabre(at(set, -4, 7, 4, 1), 0, 0, 19, { tint: 'steel' });
    slashArcBand(set, 0, 2, 5, 16, 11, 2, -0.4, 2.4, C.jadeL, C.jade, 0.8);
    box(set, -16, -5, 3, 14, -4, 4, C.cyanL, 0.7);
  },

  // 15. 愈战 (`momentum`): Two angled craggy boulder slabs heaving apart + rising battle momentum surge!
  momentum: set => {
    galeSeal(set);
    // Left & right fractured craggy cliff slabs heaving outward (`V`-shaped chasm in the middle, ZERO "face" symmetry!)
    for (let y = -18; y <= 2; y++) {
      const prog = (y + 18) / 20;
      const gapL = -2 - Math.round(prog * 5);
      const gapR = 2 + Math.round(prog * 6);
      const outL = -18 + Math.round(prog * 2);
      const outR = 18 - Math.round(prog * 2);
      if (outL < gapL) {
        box(set, outL, y, 0, gapL, y, 4, y >= -1 ? C.earth : y % 5 === 0 ? C.slateD : C.slate);
        box(set, gapL - 1, y, 2, gapL, y, 5, C.lava, 0.45);
      }
      if (gapR < outR) {
        box(set, gapR, y, 0, outR, y, 4, y >= 0 ? C.earth : y % 5 === 0 ? C.slateD : C.slateL);
        box(set, gapR, y, 2, gapR + 1, y, 5, C.lava, 0.45);
      }
    }
    // Roaring multi-tongued molten magma geyser erupting out of the V-chasm (`y = -17..18`)!
    const lavaJets: Array<[number, number, number]> = [[0, 18, 4.8], [-4, 11, 3.2], [5, 13, 3.4]];
    for (const [jx, topY, r0] of lavaJets) {
      for (let y = -17; y <= topY; y++) {
        const u = Math.max(0, (y + 17) / (topY + 17));
        const r = Math.max(0.8, r0 * (1 - u * 0.78));
        const sway = Math.round(Math.sin(y * 0.3) * 1.2);
        const col = u > 0.75 ? C.hotW : u > 0.4 ? C.lavaL : C.lava;
        discY(set, jx + sway, y, 3, r, r * 0.8, col, u > 0.35 ? 0.92 : 0.65);
      }
    }
    // 3 jagged stone boulders blown into the air!
    box(set, -12, 7, 2, -8, 11, 5, C.slateL);
    box(set, 9, 9, 2, 13, 13, 5, C.slate);
    box(set, -6, 14, 3, -3, 17, 5, C.earth);
  },

  // 16. 借力 (`counterEdge`): Spiked enemy iron helmet below + martial boot vaulting high above it + downward emerald-silver counter slash!
  counterEdge: set => {
    galeSeal(set);
    // Enemy spiked iron war-helmet at bottom (`y = -18..-5`)
    for (let y = -17; y <= -7; y++) {
      const u = (y + 17) / 11;
      const r = Math.round(11 * Math.sqrt(Math.max(0.15, 1 - u * u * 0.8)));
      discY(set, -2, y, 2, r, r * 0.8, y === -14 ? C.gold : C.iron);
    }
    box(set, -3, -7, 1, -1, -4, 3, C.goldL); // Helmet top spike
    box(set, -8, -17, 4, 4, -15, 5, C.leatherD); // Dark visor slit
    // Emerald step-off shock ring + martial combat boot vaulting cleanly above helmet!
    ringZ(set, -2, -3, 2, 4, 9, 2.8, 5, 1.2, C.jadeL, 0.8);
    boot(at(set, -2, 1, 4));
    // Sweeping downward emerald-silver sabre slash curving down the right side (`x = 7..18`)!
    slashArcBand(set, 2, -1, 5, 15, 16, 3, -1.05, 0.95, C.jadeL, C.edge, 0.85);
  },

  // —— B5 扩容：血刃新增 5 印 ——
  bloodMist: set => {
    bloodSeal(set);
    for (const [cx, cy, r] of [[0, 1, 8.5], [-10, 7, 5.5], [10, 6, 5.5], [-9, -8, 5], [9, -9, 5.5]] as const) {
      ellipsoid(set, cx, cy, 1, r, r * 0.85, 3, cx === 0 ? C.crimson : C.blood, cx === 0 ? 0.45 : 0.2);
    }
    ringZ(set, 0, 1, 4, 5, 14, 14, 11.5, 11.5, C.crimsonL, 0.8);
    discZ(set, 0, 1, 5, 6, 3.8, 3.8, C.hotW, 0.85);
  },
  scarVow: set => {
    bloodSeal(set);
    fineSabre(at(set, 0, -5, 4), 0, 0, 22, { tint: 'crimson', tassel: true });
    for (const [sy, w] of [[-12, 13], [-4, 10], [5, 14], [12, 9]] as const) {
      box(set, -w, sy, 2, w, sy + 1, 3, C.crimsonL, 0.72);
    }
  },
  clotBurst: set => {
    bloodSeal(set);
    discZ(set, 0, 0, 1, 4, 7.5, 7.5, C.blood, 0.35);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const px = Math.round(Math.cos(a) * 13), py = Math.round(Math.sin(a) * 13);
      discZ(set, px, py, 3, 5, 2.8, 2.8, i % 2 ? C.crimsonL : C.crimson, 0.75);
    }
    ringZ(set, 0, 0, 4, 5, 10.5, 10.5, 8.2, 8.2, C.amberL, 0.75);
  },
  crimsonStep: set => {
    bloodSeal(set);
    boot(at(set, -5, -10, 3));
    slashArcBand(set, 1, 2, 4, 16, 13, 3, -0.6, 2.2, C.crimsonL, C.crimson, 0.85);
    for (const [dx, dy] of [[8, -11], [12, -5], [14, 3]] as const) {
      discZ(set, dx, dy, 3, 5, 2.2, 2.2, C.crimsonL, 0.7);
    }
  },
  arteryCut: set => {
    bloodSeal(set);
    fineSabre(at(set, -7, -6, 4), 0, 0, 21, { tint: 'steel' });
    fineSabre(at(set, 7, -4, 3), 0, 0, 20, { tint: 'crimson' });
    box(set, -15, -1, 5, 15, 2, 6, C.crimsonL, 0.9);
  },

  // —— B5 扩容：破势新增 5 印 ——
  quakeBreak: set => {
    poiseSeal(set);
    box(set, -16, -15, 0, -3, -5, 4, C.slate);
    box(set, 3, -15, 0, 16, -5, 4, C.slateL);
    ringZ(set, 0, -2, 3, 5, 16, 6.5, 12.5, 4, C.amberL, 0.88);
    fineSabre(at(set, 0, 8, 5, 2), 0, 0, 20, { tint: 'gold' });
  },
  ironStance: set => {
    poiseSeal(set);
    fineScabbard(at(set, -4, 0, 2), -2, 6);
    for (let y = -12; y <= 10; y += 5) {
      box(set, 4, y, 2, 16, y + 3, 4, y % 2 === 0 ? C.ironL : C.gold);
    }
    ringZ(set, 0, -10, 3, 4, 15, 4, 11, 2, C.amberL, 0.7);
  },
  guardCrack: set => {
    poiseSeal(set);
    box(set, -13, -12, 1, -2, 12, 4, C.iron);
    box(set, 2, -12, 1, 13, 12, 4, C.ironL);
    ringZ(set, 0, 0, 4, 6, 12.5, 12.5, 9.5, 9.5, C.jadeL, 0.85);
    box(set, -1, -14, 5, 1, 14, 6, C.amberL, 0.9);
  },
  counterBell: set => {
    poiseSeal(set);
    for (let y = -12; y <= 10; y++) {
      const u = (y + 12) / 22;
      const r = Math.round(12 - u * 5.5);
      discY(set, 0, y, 2, r, r * 0.75, y % 4 === 0 ? C.goldL : C.gold);
    }
    box(set, -3, 10, 1, 3, 15, 3, C.goldL);
    ringZ(set, 0, -12, 4, 5, 16, 5, 13, 3, C.amberL, 0.9);
  },
  firstCrack: set => {
    poiseSeal(set);
    fineSabre(at(set, -4, -3, 4, 1), 0, 0, 22, { tint: 'gold' });
    discZ(set, 11, 2, 4, 6, 5.5, 5.5, C.hotW, 0.95);
    box(set, 4, 1, 5, 18, 3, 6, C.amberL, 0.9);
    box(set, 10, -6, 5, 12, 10, 6, C.amberL, 0.9);
  },

  // —— B5 扩容：影脉新增 5 印 ——
  dartChain: set => {
    shadowSeal(set);
    fineDart(at(set, -10, 8, 4, 1), 0, 0, 13, true);
    fineDart(at(set, 2, -2, 4, 1), 0, 0, 13);
    fineDart(at(set, 9, -11, 4, 3), 0, 0, 13, true);
    box(set, -9, 6, 3, 4, 0, 4, C.cyanL, 0.8);
    box(set, 1, -2, 3, 10, -10, 4, C.violetL, 0.8);
  },
  needlePop: set => {
    shadowSeal(set);
    fineDart(at(set, 0, 7, 5, 2), 0, 0, 17, true);
    ringZ(set, 0, -6, 3, 5, 15, 8, 11, 5, C.violetL, 0.88);
    for (const [px, py] of [[-11, -3], [11, -3], [-8, -13], [8, -13]] as const) {
      discZ(set, px, py, 4, 6, 2.2, 2.2, C.cyanL, 0.85);
    }
  },
  darkSnare: set => {
    shadowSeal(set);
    ringZ(set, 0, 0, 2, 4, 16, 16, 12.5, 12.5, C.violet, 0.65);
    ringZ(set, 0, 0, 4, 5, 9.5, 9.5, 6.5, 6.5, C.cyanL, 0.85);
    for (const [sx, sy] of [[-12, 12], [12, 12], [-12, -12], [12, -12]] as const) {
      box(set, sx - 2, sy - 2, 3, sx + 2, sy + 2, 5, C.ironL);
    }
  },
  phantomStep: set => {
    shadowSeal(set);
    // Twin ghosted silhouettes flanking a crescent violet blade
    ellipsoid(set, -7, 8, 2, 4.5, 4.5, 3, C.ghostL, 0.55);
    box(set, -11, -9, 1, -3, 4, 3, C.ghost, 0.35);
    ellipsoid(set, 6, 8, 4, 4.5, 4.5, 3, C.violetL, 0.75);
    box(set, 2, -9, 3, 10, 4, 5, C.violet, 0.5);
    slashArcBand(set, 0, 0, 5, 16, 13, 2, -0.5, 1.9, C.cyanL, C.violetL, 0.88);
  },
  backStab: set => {
    shadowSeal(set);
    fineSabre(at(set, -5, -7, 4), 0, 0, 21, { tint: 'steel' });
    slashArcBand(set, 3, 1, 5, 14, 14, 3, -1.4, 1.2, C.violetL, C.cyan, 0.88);
    discZ(set, 8, 7, 5, 6, 3.0, 3.0, C.hotW, 0.9);
  },

  // —— B5 扩容：化劲新增 5 印 ——
  windShield: set => {
    galeSeal(set);
    ringZ(set, 0, 0, 3, 5, 15, 15, 11, 11, C.jadeL, 0.85);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      box(set, Math.round(Math.cos(a) * 9) - 2, Math.round(Math.sin(a) * 9) - 2, 4, Math.round(Math.cos(a) * 14) + 2, Math.round(Math.sin(a) * 14) + 2, 5, C.cyanL, 0.8);
    }
  },
  galeStep: set => {
    galeSeal(set);
    boot(at(set, -6, -9, 2));
    slashArcBand(set, 2, 3, 4, 16, 10, 3, -0.5, 2.2, C.jadeL, C.cyan, 0.88);
    fineSabre(at(set, -2, -2, 5, 1), 0, 0, 18, { tint: 'steel' });
  },
  tempestCombo: set => {
    galeSeal(set);
    slashArcBand(set, 0, 0, 3, 17, 17, 3, 0.1, 2.7, C.jadeL, C.jade, 0.88);
    slashArcBand(set, 0, 0, 3, 17, 17, 3, 3.2, 5.8, C.cyanL, C.jade, 0.85);
    ringZ(set, 0, 0, 5, 6, 8, 8, 5, 5, C.hotW, 0.85);
  },
  cloudRecover: set => {
    galeSeal(set);
    for (const [cx, cy, r] of [[-7, -7, 6], [0, -5, 7], [8, -7, 6]] as const) {
      ellipsoid(set, cx, cy, 2, r, r * 0.65, 3, C.ghostL, 0.5);
    }
    fineDart(at(set, 0, 2, 4), 0, 0, 15, true);
  },
  qiOverflow: set => {
    galeSeal(set);
    fineSabre(at(set, -8, -5, 3), 0, 0, 21, { tint: 'steel' });
    slashArcBand(set, 3, 1, 5, 15, 16, 4, -1.1, 1.1, C.hotW, C.jadeL, 0.92);
  },

  // —— B5 扩容：8 枚跨流派合璧印 ——
  crimsonShade: set => {
    dualSeal(set, C.crimsonL, C.violetL);
    fineSabre(at(set, -5, -5, 4), 0, 0, 20, { tint: 'crimson' });
    fineDart(at(set, 8, 2, 5, 1), 0, 0, 14, true);
    ringZ(set, 0, 0, 3, 4, 13, 13, 10.5, 10.5, C.violetL, 0.8);
  },
  shatterBleed: set => {
    dualSeal(set, C.amberL, C.crimsonL);
    box(set, -12, -10, 1, -2, 10, 4, C.gold);
    box(set, 2, -10, 1, 12, 10, 4, C.goldD);
    slashArcBand(set, 0, 0, 5, 15, 15, 3, -0.9, 1.5, C.crimsonL, C.amberL, 0.9);
  },
  galeBleed: set => {
    dualSeal(set, C.jadeL, C.crimsonL);
    slashArcBand(set, 0, 0, 4, 16, 13, 3, 0.2, 2.9, C.jadeL, C.jade, 0.85);
    slashArcBand(set, 0, 0, 4, 16, 13, 3, 3.3, 6.0, C.crimsonL, C.crimson, 0.85);
    discZ(set, 0, 0, 5, 6, 4, 4, C.hotW, 0.85);
  },
  shadowBreak: set => {
    dualSeal(set, C.violetL, C.amberL);
    fineDart(at(set, 0, 8, 5, 2), 0, 0, 18, true);
    ringZ(set, 0, -7, 3, 5, 14, 5.5, 10.5, 3, C.amberL, 0.9);
  },
  steelWind: set => {
    dualSeal(set, C.jadeL, C.amberL);
    boot(at(set, -6, -9, 3));
    fineSabre(at(set, 2, -2, 5, 1), 0, 0, 19, { tint: 'gold' });
    slashArcBand(set, 1, 2, 4, 16, 13, 3, -0.7, 1.8, C.jadeL, C.amberL, 0.85);
  },
  mistDart: set => {
    dualSeal(set, C.jadeL, C.cyanL);
    fineDart(at(set, -4, 7, 4, 1), 0, 0, 14, true);
    fineDart(at(set, 2, -5, 4, 1), 0, 0, 14);
    slashArcBand(set, -2, 0, 3, 16, 11, 3, 2.2, 5.2, C.jadeL, C.cyan, 0.82);
  },
  bloodWard: set => {
    dualSeal(set, C.crimsonL, C.jadeL);
    ringZ(set, 0, 0, 3, 5, 14.5, 14.5, 11, 11, C.jadeL, 0.85);
    discZ(set, 0, 0, 4, 6, 6.5, 6.5, C.crimsonL, 0.8);
  },
  thunderMark: set => {
    dualSeal(set, C.amberL, C.violetL);
    ringZ(set, 0, 0, 3, 5, 14, 14, 10.5, 10.5, C.violetL, 0.85);
    box(set, -12, -2, 5, 12, 2, 6, C.amberL, 0.9);
    box(set, -2, -12, 5, 2, 12, 6, C.amberL, 0.9);
  },
};

// ---------------------------------------------------------------- 18 Frameless Open-Silhouette Base & Manual Moves (`ART`)

const ART: Record<Exclude<BaseIcon, `btn:${string}`> | BoonId, Art> = {
  // —— 基础刀招 (6 frameless forged-steel action sculptures) ——

  // 冲斩 (`dcut`): Horizontal rushing Han sabre + 3 crisp tapered cyan-silver sonic wind rails
  dcut: set => {
    fineSabre(at(set, -2, 1, 3, 1), 0, 0, 24, { tint: 'steel' });
    for (const [wy, x0, x1, col, gl] of [
      [8, -22, -4, C.cyanL, 0.7],
      [1, -25, -8, C.edge, 0.85],
      [-6, -21, -5, C.cyan, 0.6],
    ] as const) {
      box(set, x0, wy, 0, x1, wy + 1, 2, col, gl);
    }
  },

  // 劈山 (`plunge`): Cracked two-tier dark-slate boulder cleft + vertical Han sabre plunged point-down with golden sparks!
  plunge: set => {
    box(set, -18, -21, -6, -2, -13, 5, C.slate);
    box(set, 2, -21, -6, 18, -13, 5, C.slate);
    box(set, -14, -13, -4, -3, -10, 4, C.slateL);
    box(set, 3, -13, -4, 14, -10, 4, C.slateL);
    fineSabre(at(set, 0, 8, 2, 2), 0, 0, 23, { tint: 'steel', tassel: true });
    // Golden impact sparks bursting from stone cleft
    for (const [sx, sy] of [[-6, -8], [6, -8], [-3, -14], [3, -14]]) {
      discZ(set, sx, sy, 4, 6, 1.8, 1.8, C.amberL, 0.9);
    }
  },

  // 破势反斩 (`counter`): Deflecting vertical Han sabre + incoming enemy blade + sweeping golden counter-slash!
  counter: set => {
    fineSabre(at(set, 6, 5, -1, 3), 0, 0, 20, { tint: 'crimson' });
    fineSabre(at(set, -4, -6, 3), 0, 0, 24, { tint: 'steel', tassel: true });
    slashArcBand(set, -1, 3, 4, 16, 14, 2, -0.4, 1.8, C.amberL, C.gold, 0.8);
    discZ(set, -2, 5, 5, 7, 3.2, 3.2, C.hotW, 1.0);
  },

  // 藏锋 (`stance`): Detailed black-lacquer bronze-fitted scabbard + gleaming half-drawn blade & golden iai star flare!
  stance: set => {
    fineScabbard(set, -2, 8);
    // Razor golden-white iai-flash cross at the scabbard mouth!
    box(set, 3, 3, 3, 14, 5, 4, C.amberL, 0.9);
    box(set, 6, -1, 3, 8, 9, 4, C.amberL, 0.9);
    discZ(set, 7, 4, 4, 6, 2.2, 2.2, C.hotW, 1.0);
  },

  // 见切 / 格挡 (`parry`): Upright cold-steel Han sabre cleanly blocking an incoming heavy blade + radiant clash starburst!
  parry: set => {
    fineSabre(at(set, 8, 6, 0, 3), 0, 0, 22, { tint: 'gold' });
    fineSabre(at(set, -4, -5, 3), 0, 0, 24, { tint: 'steel', tassel: true });
    box(set, -9, 5, 4, 5, 7, 6, C.amberL, 0.92);
    box(set, -3, -1, 4, -1, 13, 6, C.amberL, 0.92);
    discZ(set, -2, 6, 5, 7, 3.5, 3.5, C.hotW, 1.0);
  },

  // 绝 · 一刀 (`ult`): Lacquered scabbard + twin crossed golden/silver sabres + full-circle golden `一刀` moon-ring!
  ult: set => {
    slashArcBand(set, 0, 0, -1, 20, 20, 3, 0.2, 2.9, C.amberL, C.gold, 0.85);
    slashArcBand(set, 0, 0, -1, 20, 20, 3, 3.34, 6.04, C.crimsonL, C.gold, 0.8);
    fineScabbard(at(set, 0, 3, 2), -2, 0);
    fineSabre(at(set, -6, -4, 4, 3), 0, 0, 17, { tint: 'gold' });
    fineSabre(at(set, 6, 6, 5, 1), 0, 0, 17, { tint: 'steel' });
  },

  // —— 遗卷刀谱 · 12 招派生刀法 (frameless forged-steel weapon & footwork sculptures) ——

  // 追影 (`chase`): Flying lead willow-leaf dart on right + surging Han sabre connected by cyan shadow-dash wake!
  chase: set => {
    fineDart(at(set, 9, 7, 4, 1), 0, 0, 16, true);
    fineSabre(at(set, -9, -5, 3), 0, 0, 22, { tint: 'steel', tassel: true });
    slashArcBand(set, 2, 2, 1, 18, 12, 3, -0.8, 1.4, C.cyanL, LINK_COLORS.chase, 0.78);
  },

  // 退星 (`back`): Three fine willow-leaf darts shot forward while a sweeping violet-cyan backflip arc retreats!
  back: set => {
    for (const [dx, dy, dz] of [[2, 11, 3], [-5, 1, 4], [4, -9, 3]] as const) {
      fineDart(at(set, dx, dy, dz, 3), 0, 0, 15);
    }
    slashArcBand(set, 4, 0, 1, 17, 16, 3, -1.2, 1.2, C.violetL, LINK_COLORS.back, 0.75);
  },

  // 二段跳 (`dbl`): Linen-wrapped martial boot leaping skyward off two concentric cyan-jade cloud-step rings (`踏云二段阶`)!
  dbl: set => {
    // Lower first-jump wind ring + brighter upper second-jump cloud ring!
    ringZ(set, -3, -17, -2, 1, 13, 3.5, 7, 1.4, darken(LINK_COLORS.dbl, 0.85), 0.55);
    ringZ(set, 1, -9, 0, 3, 16, 4.2, 9.5, 1.8, C.cyanL, 0.85);
    boot(at(set, 2, -2, 3));
    // Upward leap wind streaks
    box(set, -12, -6, 1, -10, 10, 2, C.cyanL, 0.7);
    box(set, 14, -4, 1, 16, 9, 2, C.cyanL, 0.7);
  },

  // 挑云 (`launch`): Rising cold-steel Han sabre + spiraling emerald-cyan upward wind-dragon column!
  launch: set => {
    fineSabre(at(set, -5, -4, 3), 0, 0, 24, { tint: 'steel', tassel: true });
    // Spiraling upward wind ribbon + cloud crest on right
    for (let y = -16; y <= 18; y++) {
      const sx = 8 + Math.round(Math.sin(y * 0.24) * 4);
      const w = y >= 10 ? 5 : 3;
      box(set, sx - 1, y, 1, sx + w - 1, y, 4, y >= 8 ? C.jadeL : C.jade, y >= 8 ? 0.85 : 0.55);
    }
    // Upward chevron wind-head at top right
    for (let i = 0; i <= 5; i++) {
      const hw = 6 - i;
      box(set, 9 - hw, 15 + i, 2, 9 + hw, 15 + i, 5, C.hotW, 0.9);
    }
  },

  // 连镖 (`cdart`): Three gleaming willow-leaf darts launched in a crisp horizontal burst fan!
  cdart: set => {
    fineDart(at(set, -5, 11, 2, 1), 0, 0, 16);
    fineDart(at(set, -1, 0, 4, 1), 0, 0, 18, true);
    fineDart(at(set, -5, -11, 2, 1), 0, 0, 16);
    discZ(set, -14, 0, 2, 4, 3.5, 6, C.amberL, 0.75);
  },

  // 游身斩 (`keep`): Upright cold-steel Han sabre + swift martial boot side-by-side over a sweeping turquoise sidestep arc!
  keep: set => {
    fineSabre(at(set, -8, -4, 3), 0, 0, 23, { tint: 'steel', tassel: true });
    boot(at(set, 8, -11, 2));
    slashArcBand(set, 0, -10, 1, 19, 8, 3, 3.3, 6.1, C.jadeL, LINK_COLORS.keep, 0.75);
  },

  // 停刀变招 (`pause`): Horizontal poised Han sabre framed by twin opposing 180° golden-crimson whirlpool slash arcs!
  pause: set => {
    fineSabre(at(set, -4, 0, 4, 1), 0, 0, 21, { tint: 'steel' });
    slashArcBand(set, 0, 4, 2, 19, 13, 3, 0.3, 2.85, C.amberL, LINK_COLORS.pause, 0.8);
    slashArcBand(set, 0, -4, 2, 19, 13, 3, 3.45, 5.95, C.goldL, C.goldD, 0.7);
  },

  // 飞踢 (`kick`): Dynamic martial combat boot driving forward into a blazing amber impact shockwave ring!
  kick: set => {
    boot(at(set, -4, -6, 3));
    ringZ(set, 14, -1, 1, 5, 4.5, 11, 2.2, 6.5, C.amberL, 0.85);
    for (const [wy, x0] of [[6, -21], [0, -23], [-6, -19]] as const) {
      box(set, x0, wy, 1, -12, wy + 1, 3, LINK_COLORS.kick, 0.7);
    }
  },

  // 断云 (`acut`): Twin staggered horizontal & rising Han sabres parting two sculpted cyan-silver cloud waves (`双刃断流云`)!
  acut: set => {
    // Parted upper & lower sculpted cloud banks (`流云`, clearly separated so zero `+` cross silhouette!)
    for (const [cx, cy, r] of [[-12, 11, 6], [-5, 13, 5], [10, -11, 6], [4, -13, 5]] as const) {
      ellipsoid(set, cx, cy, 0, r, r * 0.65, 3, C.ghostL, 0.35);
    }
    // Two staggered Han sabres slicing cleanly across in opposite passes!
    fineSabre(at(set, -5, 4, 4, 1), 0, 0, 20, { tint: 'steel' });
    fineSabre(at(set, 5, -5, 2, 3), 0, 0, 19, { tint: 'gold' });
    slashArcBand(set, 0, 0, 5, 19, 12, 2, -0.35, 1.65, C.cyanL, C.cyan, 0.82);
  },

  // 掠地斩 (`swoop`): Diving martial boot + low skimming horizontal Han sabre + sweeping ground-skim blade wave!
  swoop: set => {
    boot(at(set, -8, 2, 2));
    fineSabre(at(set, -3, -10, 4, 1), 0, 0, 21, { tint: 'steel' });
    slashArcBand(set, 2, -8, 2, 20, 9, 3, 3.3, 6.15, C.jadeL, LINK_COLORS.swoop, 0.8);
  },

  // 牵丝 (`reel`): Embedded willow-leaf dart on right tethered by a taut S-curving crimson silk wire (`朱红牵丝`)!
  reel: set => {
    fineDart(at(set, 6, 5, 3, 1), 0, 0, 17);
    // Smooth S-curving taut crimson silk wire from bottom-left `(-20, -12)` up to the dart ring `(3, 5)`!
    for (let i = 0; i <= 36; i++) {
      const u = i / 36;
      const x = Math.round(-20 + 23 * u);
      const y = Math.round(-12 + 17 * u + Math.sin(u * Math.PI * 2) * 5);
      box(set, x, y, 2, x + 1, y + 1, 4, i % 3 === 0 ? C.stringL : C.string, 0.45);
    }
    discZ(set, -20, -12, 2, 4, 3.2, 3.2, C.stringL, 0.75);
  },

  // 踏头 (`stomp`): Enemy Yellow-Turban iron helmet below + martial combat boot stomping squarely onto its crown!
  stomp: set => {
    // Detailed enemy Yellow-Turban helmet at bottom (`y = -20..-7`)
    ellipsoid(set, 2, -13, 1, 10, 7, 8, C.skin);
    for (let y = -12; y <= -7; y++) {
      discY(set, 2, y, 1, 11.5 - (y + 12) * 0.5, 9, y <= -10 ? C.strawL : C.iron);
    }
    box(set, 11, -18, 0, 15, -9, 3, C.straw);
    // Radial golden impact ring + martial boot stomping down on top!
    ringZ(set, 1, -6, 2, 4, 13, 3.5, 7, 1.5, C.amberL, 0.8);
    boot(at(set, -1, -2, 3));
  },

  // —— 16 流派秘传 (`BOON_ART`) ——
  ...BOON_ART,
};

export function skillIcon3D(id: BaseIcon | BoonId): Model3D {
  switch (id) {
    case 'btn:attack': return btnIcon3D('attack');
    case 'btn:dash': return btnIcon3D('dash');
    case 'btn:jump': return btnIcon3D('jump');
    case 'btn:special': return btnIcon3D('special');
    case 'btn:ult': return customIcon3D('skill:ult', ART.ult);
    default: return customIcon3D('skill:' + id, ART[id]);
  }
}

/** 秘传升阶专用 3D 图标：复用基础流派玉印网格并挂载共享发光金绿「▲」升阶徽标（省掉 16 份重复重型玉印构建与 14 MB 显存） */
export function skillUpgradeIcon3D(id: BaseIcon | BoonId): Model3D {
  const base = skillIcon3D(id);
  if (id.startsWith('btn:')) return base;
  return attachOverlay3D(base, 'skill:upgrade_crest', upgradeCrest);
}

export const isLinkIcon = (id: BaseIcon | BoonId): id is LinkIcon => Object.prototype.hasOwnProperty.call(LINK_COLORS, id);
