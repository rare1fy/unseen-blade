// 11-18 (用户：「所有道具我要求都是真实的模型，不要用立体简笔画糊弄我」): 以实物摆出出招的瞬间。
// 模型共用一份体素几何。卡面、暂停页和战斗各自保留材质，翻面时调光不会串到别处。
import { customIcon3D, type Model3D } from '../ui3d/models3d';
import { box, type Set3 } from '../ui3d/models3dArt';
import type { BoonId } from './boons';
import { btnIcon3D } from './icons3d';
import { ITEM_PROPS } from './itemModels';
import { LINK_COLORS, type BaseIcon, type LinkIcon } from './skillInfo';

type Art = (set: Set3) => void;
type Turn = 0 | 1 | 2 | 3;
const C = {
  edge: 0xe5eced, steel: 0xa3afb6, iron: 0x596472, gold: 0xd5a55d, goldLight: 0xf0cf8e,
  leather: 0x4a2523, leatherLight: 0x79503d, string: 0xaa3045, stringLight: 0xe2606a,
  linen: 0xd6c3a2, blood: 0xb62834, skin: 0xb47d55, straw: 0xcfaa52,
  slate: 0x55505a, earth: 0x8d6952, sand: 0xc49a66, ghost: 0x88a8d4, ghostDark: 0x4f678b,
  // act-151: Strong 4-Archetype visual signatures (血刃 Crimson · 破势 Radiant Gold · 影镖 Cyan/Violet · 凌空 Emerald/Flame)
  crimson: 0xe63638, crimsonLight: 0xff7068,
  amber: 0xffb830, amberLight: 0xfff088,
  cyan: 0x48d8ff, cyanLight: 0xb8f6ff,
  violet: 0x9c72ff, violetLight: 0xd4beff,
  jade: 0x44e090, jadeLight: 0xa6ffca,
  lava: 0xff6e28, lavaLight: 0xffd068,
};
const { sabre, dart, boot, sandal } = ITEM_PROPS;

// Turn the whole solid prop; it still has the original grip, edge, and back in its new pose.
const at = (set: Set3, ox: number, oy: number, oz = 0, turn: Turn = 0): Set3 => {
  const dx = [1, 0, -1, 0][turn], dy = [0, 1, 0, -1][turn];
  return (x, y, z, col, glow) => set(ox + x * dx + y * dy, oy + y * dx - x * dy, oz + z, col, glow);
};
const darken = (col: number) => ((col & 0xfefefe) >>> 1);
/** The blade's track sits behind the props, with a dark back and one lit face. */
function trace(set: Set3, x: number, y: number, length: number, col: number) {
  box(set, x, y, -4, x + length - 1, y + 1, -3, darken(col));
  box(set, x, y + 1, -2, x + length - 1, y + 1, -2, col);
}
/** A turn seen from above, broken at the front so the steel stays separate from the track. */
function arc(set: Set3, x: number, y: number, col: number) {
  trace(set, x - 7, y + 7, 15, col);
  trace(set, x - 10, y + 5, 4, col);
  trace(set, x + 7, y + 5, 4, col);
  box(set, x - 11, y - 2, -4, x - 9, y + 4, -2, col);
  box(set, x + 9, y - 2, -4, x + 11, y + 4, -2, col);
}
/** Yellow scarf, face and padded collar. For a silhouette at HUD size the scarf gets a full band. */
function head(set: Set3, x: number, y: number, oz = 0, shade = false) {
  const p = at(set, x, y, oz), cloth = shade ? C.ghost : C.straw, face = shade ? C.ghostDark : C.skin;
  box(p, -5, -5, -3, 5, -2, 2, shade ? C.ghostDark : C.leather);
  box(p, -3, -2, -3, 3, 3, 2, face);
  box(p, -4, 1, -4, 4, 4, 3, cloth);
  box(p, -3, 5, -3, 3, 5, 2, shade ? C.ghost : C.goldLight);
  box(p, -2, -1, 3, 2, 0, 3, shade ? C.ghost : C.linen);
  box(p, 4, -2, 1, 5, 2, 2, cloth);
  if (!shade) box(p, -2, 0, 4, 2, 0, 4, C.leather);
}
function scabbard(set: Set3, mouth: number, exposed: number) {
  box(set, -2, mouth - 15, -2, 2, mouth, 1, C.leather);
  box(set, -1, mouth - 14, 2, 1, mouth - 1, 2, C.leatherLight);
  for (const y of [mouth - 14, mouth - 6, mouth - 1]) box(set, -3, y, -2, 3, y + 1, 2, C.gold);
  if (exposed) box(set, -1, mouth + 1, -1, 1, mouth + exposed, 1, C.edge);
  const guard = mouth + exposed + 1;
  box(set, -4, guard, -2, 4, guard + 1, 2, C.goldLight);
  box(set, -1, guard + 2, -1, 1, guard + 6, 1, C.string);
  box(set, -2, guard + 7, -1, 2, guard + 11, 1, C.gold);
  box(set, -1, guard + 8, -1, 1, guard + 10, 1, null);
}
function ground(set: Set3, broken = false) {
  box(set, -12, -8, -5, 12, -4, 3, C.earth);
  box(set, -11, -4, -4, 11, -4, 1, C.sand);
  box(set, -12, -8, 3, 12, -7, 3, C.slate);
  if (broken) {
    box(set, 0, -8, -5, 2, -4, 1, null);
    box(set, 2, -8, 2, 5, -4, 3, null);
    box(set, 4, -5, 2, 10, -3, 4, C.sand);
  }
}
function blood(set: Set3, x: number, y: number) {
  box(set, x - 1, y, 0, x + 1, y + 2, 2, C.blood);
  box(set, x, y + 3, 0, x, y + 4, 1, C.stringLight);
}
function dartsFan(set: Set3) {
  dart(at(set, -6, -3, -1)); dart(at(set, 6, -3, -1)); dart(at(set, 0, 1, 1));
}
function armour(set: Set3, x: number, y: number, z = 0) {
  box(set, x - 3, y - 5, z - 3, x + 3, y + 5, z, C.iron);
  box(set, x - 2, y + 2, z + 1, x + 2, y + 5, z + 1, C.steel);
  box(set, x - 3, y - 1, z + 1, x + 3, y, z + 1, C.gold);
  box(set, x - 2, y - 4, z + 1, x + 2, y - 2, z + 1, C.steel);
}

// —— 能力升级（秘传）专用：立体流派符印底座 + 发光元素铭纹（与「派生技能」的纯钢兵刃动作剪影彻底拉开差距！）
// 血刃 = 菱形赤玉血印 · 破势 = 八角鎏金重盾印 · 影镖 = 六角玄紫星芒符 · 凌空 = 展翼青玉风雷印
function bloodSeal(set: Set3) {
  // Stepped Crimson Diamond Blood-Jade Seal (z: -4..0, voxToon lit for crisp 3D facets & dark edge outlines!)
  for (let y = -11; y <= 11; y++) {
    const hw = Math.max(1, 12 - Math.abs(y));
    box(set, -hw, y, -4, hw, y, -2, 0x4a1018);
    if (hw >= 3) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x1a080d);
    box(set, -hw, y, -1, -hw + 1, y, 0, 0xc82832);
    box(set, hw - 1, y, -1, hw, y, 0, 0x7c1620);
  }
  // 4 ruby cardinal studs
  box(set, -1, 10, 0, 1, 12, 1, C.crimsonLight, 0.55);
  box(set, -1, -12, 0, 1, -10, 1, C.crimson);
  box(set, -12, -1, 0, -10, 1, 1, C.crimsonLight, 0.55);
  box(set, 10, -1, 0, 12, 1, 1, C.crimson);
}

function poiseSeal(set: Set3) {
  // Heavy Octagonal Forged-Bronze & Gold Crest (z: -4..0, voxToon lit!)
  for (let y = -11; y <= 11; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 6 ? 11 : Math.max(5, 17 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x583810);
    if (ay <= 9) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x18120c);
    box(set, -hw, y, -1, -hw + 1, y, 0, 0xd89c32);
    box(set, hw - 1, y, -1, hw, y, 0, 0x8a5816);
  }
  box(set, -6, 10, -1, 6, 11, 0, 0xecc058);
  box(set, -6, -11, -1, 6, -10, 0, 0x784a12);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    box(set, sx * 8 - 1, sy * 8 - 1, 0, sx * 8 + 1, sy * 8 + 1, 1, C.amberLight, 0.55);
  }
}

function shadowSeal(set: Set3) {
  // Tall Hexagonal Obsidian-Violet & Cyan Talisman (z: -4..0, voxToon lit!)
  for (let y = -12; y <= 12; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 7 ? 10 : Math.max(3, 17 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x2a1a4e);
    if (ay <= 10) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x0e0c1e);
    box(set, -hw, y, -1, -hw + 1, y, 0, 0x845ce0);
    box(set, hw - 1, y, -1, hw, y, 0, 0x4c308c);
  }
  box(set, -4, 11, -1, 4, 12, 0, 0x46bce4);
  box(set, -4, -12, -1, 4, -11, 0, 0x5c3ca8);
  for (const sx of [-1, 1]) box(set, sx * 10 - 1, -2, 0, sx * 10 + 1, 2, 1, C.cyanLight, 0.6);
}

function galeSeal(set: Set3) {
  // Winged Carved-Jade Wind Crest Seal (z: -4..0, voxToon lit!)
  for (let y = -10; y <= 10; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 5 ? 10 : Math.max(4, 15 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x164a34);
    if (ay <= 8) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x0a1814);
    box(set, -hw, y, -1, -hw + 1, y, 0, 0x3cc47c);
    box(set, hw - 1, y, -1, hw, y, 0, 0x206e4a);
  }
  for (const sx of [-1, 1]) {
    box(set, sx * 10, 4, -2, sx * 13, 8, 0, 0x38b874);
    box(set, sx * 11, 8, -1, sx * 14, 10, 1, C.jadeLight, 0.55);
    box(set, sx * 9, -8, -2, sx * 11, -6, 0, 0x288c58);
  }
  box(set, -4, 9, -1, 4, 10, 0, 0x76e8aa);
  box(set, -4, -10, -1, 4, -9, 0, 0x1c5c40);
}

/** 3D burnished-gold 4-step upward pyramid (`▲`) mounted cleanly at top-right of Boon Upgrade seals */
function upgradeCrest(set: Set3) {
  const ox = 10, oy = 9;
  box(set, ox - 3, oy - 2, 1, ox + 3, oy - 2, 3, 0xa86e18);
  box(set, ox - 3, oy - 1, 1, ox + 3, oy - 1, 3, 0xe2ab36);
  box(set, ox - 2, oy,     1, ox + 2, oy,     3, 0xf4ca52);
  box(set, ox - 1, oy + 1, 2, ox + 1, oy + 1, 4, 0xffe888, 0.75);
  box(set, ox,     oy + 2, 2, ox,     oy + 2, 4, 0xfff8c8, 0.95);
}

const BOON_ART: Record<BoonId, Art> = {
  // —— 血刃 (Crimson Diamond Blood-Jade Seal + voxToon Lit 3D Blade/Blood Sculptures)
  extra: set => {
    bloodSeal(set);
    // Twin staggered ring-pommel sabres centered cleanly inside the seal (oy=+3/+2 so pommels stay inside!)
    sabre(at(set, -4, 3, 2), 0, 0, 7);
    sabre(at(set, 3, 1, 1), 0, 0, 7);
    box(set, -5, 9, 2, 4, 10, 3, C.crimsonLight, 0.8);
  },
  bleed: set => {
    bloodSeal(set);
    // Gleaming sabre on left (centered at oy=+3) + sculpted 3D crimson blood droplet with specular core on right
    sabre(at(set, -4, 3, 2), 0, 0, 7);
    box(set, 3, 4, 1, 4, 7, 3, C.crimsonLight);
    box(set, 2, 0, 1, 5, 4, 4, C.crimson);
    box(set, 1, -5, 1, 6, 0, 4, 0xa81824);
    box(set, 2, -7, 1, 5, -5, 3, C.crimson);
    box(set, 3, -2, 4, 4, 1, 5, 0xff9890, 0.85);
  },
  behead: set => {
    bloodSeal(set);
    // Cloven Yellow-Turban iron helmet split down the middle by a heavy vertical steel-gold cleaver
    box(set, -7, -5, 1, -2, 2, 3, C.iron);
    box(set, 2, -5, 1, 7, 2, 3, C.iron);
    box(set, -7, 1, 2, -2, 3, 4, C.straw);
    box(set, 2, 1, 2, 7, 3, 4, C.straw);
    box(set, -6, -4, 3, -3, -1, 4, 0x26222c);
    box(set, 3, -4, 3, 6, -1, 4, 0x26222c);
    box(set, -1, -8, 2, 1, 8, 4, C.edge);
    box(set, 0, -6, 4, 0, 6, 5, C.amberLight, 0.9);
    box(set, -3, 7, 2, 3, 8, 4, C.gold);
  },
  drink: set => {
    bloodSeal(set);
    // Lit 3D bronze ritual jue tripod chalice brimming with glowing ruby blood + rising blood pearl
    box(set, -5, 1, 1, 5, 4, 4, C.gold);
    box(set, -7, 3, 1, -5, 5, 3, 0x9c6e2c);
    box(set, 5, 3, 1, 7, 4, 3, C.goldLight);
    box(set, -4, 3, 2, 4, 4, 4, C.crimson, 0.8);
    box(set, -4, -3, 1, 4, 1, 3, 0x9c6e2c);
    for (const lx of [-4, 0, 4]) box(set, lx, -7, 1, lx, -3, 3, 0x704c1c);
    box(set, -2, 6, 2, 2, 9, 4, C.crimson);
    box(set, -1, 7, 4, 1, 8, 5, C.crimsonLight, 0.9);
  },
  // —— 破势 (Octagonal Forged-Gold Crest + voxToon Lit 3D Blade-Wave/Shield-Break Sculptures)
  bladeWind: set => {
    poiseSeal(set);
    // Horizontal steel sabre on left launching a 3-step sculpted crescent blade wave on right
    sabre(at(set, -2, 0, 2, 1), 0, 0, 6);
    box(set, 0, 6, 1, 4, 8, 3, C.goldLight);
    box(set, 3, 3, 1, 6, 6, 4, C.edge);
    box(set, 5, -3, 2, 8, 3, 4, C.edge);
    box(set, 3, -6, 1, 6, -3, 4, C.edge);
    box(set, 0, -8, 1, 4, -6, 3, C.goldLight);
    box(set, 6, -2, 4, 8, 2, 5, C.amberLight, 0.9);
  },
  spin: set => {
    poiseSeal(set);
    // Dark bronze central hub + 4 crisp separated steel whirling sabre blades (clear dark gaps between blades!)
    box(set, -2, -2, 2, 2, 2, 4, C.gold);
    box(set, -1, -1, 4, 1, 1, 5, C.amberLight, 0.8);
    // 4 curved steel blades with clear negative space
    box(set, 0, 4, 2, 7, 6, 4, C.edge);
    box(set, 5, 6, 2, 8, 7, 4, C.amberLight, 0.7);
    box(set, -7, -6, 2, 0, -4, 4, C.edge);
    box(set, -8, -7, 2, -5, -6, 4, C.amberLight, 0.7);
    box(set, -6, 0, 2, -4, 7, 4, C.steel);
    box(set, -7, 5, 2, -6, 8, 4, C.amberLight, 0.7);
    box(set, 4, -7, 2, 6, 0, 4, C.steel);
    box(set, 6, -8, 2, 7, -5, 4, C.amberLight, 0.7);
  },
  twinDraw: set => {
    poiseSeal(set);
    // Real bright-steel sabre in front (centered at oy=+3) + golden echo twin sabre right beside it
    sabre(at(set, -3, 3, 3), 0, 0, 7);
    box(set, 3, 2, 1, 5, 9, 3, C.goldLight);
    box(set, 4, 9, 2, 5, 10, 4, C.amberLight, 0.85);
    box(set, 1, 0, 1, 7, 1, 3, C.gold);
    box(set, 3, -6, 1, 5, -1, 2, 0x9a621a);
  },
  burst: set => {
    poiseSeal(set);
    // Heavy black-iron tower shield split open down the center with golden shockwave bursting out
    box(set, -8, -6, 1, -3, 6, 3, C.iron);
    box(set, -8, 5, 2, -3, 7, 4, C.steel);
    box(set, 3, -6, 1, 8, 6, 3, C.iron);
    box(set, 3, 5, 2, 8, 7, 4, C.steel);
    box(set, -1, -8, 2, 1, 8, 4, C.amberLight, 0.9);
    box(set, -4, -1, 3, 4, 1, 5, 0xffffff, 0.95);
  },
  // —— 影镖 (Hexagonal Obsidian-Violet & Cyan Talisman + voxToon Lit 3D Hat-Decoy/Willow-Dart Sculptures)
  decoy: set => {
    shadowSeal(set);
    // Liu Bai's wide bamboo hat + white hair + crimson blindfold 3D bust
    box(set, -8, 3, 1, 8, 4, 4, C.straw);
    box(set, -5, 5, 1, 5, 6, 4, C.goldLight);
    box(set, -2, 7, 2, 2, 8, 3, C.straw);
    box(set, -3, -2, 1, 3, 2, 3, C.ghost);
    box(set, -4, 0, 3, 4, 1, 4, C.crimsonLight, 0.8);
    box(set, -5, -5, 1, -3, 2, 3, C.edge);
    box(set, 3, -5, 1, 5, 2, 3, C.edge);
    box(set, -6, -8, 1, 6, -3, 2, C.ghostDark);
  },
  darts3: set => {
    shadowSeal(set);
    // Three concrete 3D steel willow-leaf darts fanning upward (centered cleanly inside seal!)
    dart(at(set, -6, -1, 2));
    dart(at(set, 0, 1, 3));
    dart(at(set, 6, -1, 2));
    box(set, -5, -8, 1, 5, -7, 2, C.cyan, 0.7);
  },
  boomerang: set => {
    shadowSeal(set);
    // Two opposing 3D willow-leaf darts + cyan-violet return rails
    dart(at(set, -1, 4, 3, 1));
    dart(at(set, 1, -4, 3, 3));
    box(set, 5, -4, 1, 8, 4, 3, C.cyan);
    box(set, 7, -2, 3, 8, 2, 4, C.cyanLight, 0.8);
    box(set, -8, -4, 1, -5, 4, 3, C.violet);
    box(set, -8, -2, 3, -7, 2, 4, C.violetLight, 0.8);
  },
  pin: set => {
    shadowSeal(set);
    // Downward-plunging willow-leaf shadow dart pinning a glowing cyan target ring on stone
    box(set, -7, -7, 1, 7, -4, 3, C.slate);
    box(set, -5, -6, 3, 5, -5, 4, C.cyanLight, 0.85);
    dart(at(set, 0, 1, 3, 2));
  },
  // —— 凌空 (Winged Carved-Jade Crest + voxToon Lit 3D Armor-Pierce/Earth-Rift/Helm-Vault Sculptures)
  pierce: set => {
    galeSeal(set);
    // Iron lamellar breastplate pierced straight through by a gleaming steel sabre
    armour(set, 0, 0, 2);
    sabre(at(set, -2, 0, 3, 1), 0, 0, 10);
    box(set, 4, -1, 3, 9, 1, 5, C.jadeLight, 0.9);
  },
  passCut: set => {
    galeSeal(set);
    // Swift cloth boot dashing right + horizontal gleaming steel blade cutting past
    boot(at(set, -2, -6, 2));
    sabre(at(set, -1, 4, 3, 1), 0, 0, 8);
    box(set, -7, 1, 1, 7, 2, 3, C.jadeLight, 0.75);
  },
  rift: set => {
    galeSeal(set);
    // Cloven slate boulders left & right + molten lava geyser erupting from the crack
    box(set, -8, -8, 1, -3, -2, 4, C.slate);
    box(set, -8, -2, 2, -3, -1, 4, C.earth);
    box(set, 3, -8, 1, 8, -2, 4, C.slate);
    box(set, 3, -2, 2, 8, -1, 4, C.earth);
    box(set, -2, -8, 2, 2, 4, 4, C.lava);
    box(set, -1, -4, 3, 1, 8, 5, C.lavaLight, 0.9);
    box(set, -5, 3, 2, -3, 5, 3, C.earth);
    box(set, 3, 4, 2, 5, 6, 3, C.earth);
  },
  vault: set => {
    galeSeal(set);
    // Enemy iron helmet below + airborne boot vaulting above it + downward emerald-steel slash arc
    box(set, -4, -8, 1, 4, -3, 3, C.iron);
    box(set, -5, -4, 2, 5, -3, 4, C.gold);
    boot(at(set, -2, 0, 3));
    box(set, 5, -5, 2, 8, 5, 4, C.edge);
    box(set, 7, -3, 4, 8, 3, 5, C.jadeLight, 0.85);
  },
};

const ART: Record<Exclude<BaseIcon, `btn:${string}`> | BoonId, Art> = {
  // 基础招（开放式纯钢兵刃动作剪影，横平竖直立体块面、零锯齿单格斜梯，对齐 v3_04）
  dcut: set => {
    // Horizontal rushing steel sabre + 3 crisp wind speed rails behind
    sabre(at(set, -1, 0, 2, 1), 0, 0, 12);
    box(set, -15, 4, -1, -5, 5, 1, C.cyanLight, 0.65);
    box(set, -17, 0, -1, -6, 1, 1, 0xd8f0ff, 0.8);
    box(set, -14, -4, -1, -5, -3, 1, C.cyan, 0.55);
  },
  plunge: set => {
    // Stepped dark slate pedestal + vertical steel blade plunged straight into stone (matching v3_04 劈山!)
    box(set, -10, -11, -3, 10, -8, 3, 0x464a56);
    box(set, -7, -7, -2, 7, -5, 2, 0x626878);
    sabre(at(set, 0, 3, 1, 2), 0, 0, 11);
  },
  counter: set => { sabre(at(set, -3, -4, 2), 0, 0, 16); sabre(at(set, 0, 3, -1, 3), 0, 0, 13); box(set, -5, 1, 3, 0, 5, 3, C.goldLight); },
  stance: set => {
    // Upright dark-lacquer scabbard with blade gleaming half-drawn at the thumb-guard (matching 藏锋·箭步斩!)
    scabbard(set, -1, 4);
    box(set, 3, 3, 1, 7, 5, 3, C.amberLight, 0.85);
  },
  parry: set => {
    // Upright steel sabre blocking an incoming horizontal steel blade with a bright golden parry spark!
    sabre(at(set, -2, -2, 2), 0, 0, 13);
    sabre(at(set, 3, 4, 0, 3), 0, 0, 12);
    box(set, -3, 2, 3, 2, 6, 4, C.amberLight, 0.92);
    box(set, -1, 3, 4, 0, 5, 5, 0xffffff, 1.0);
  },
  ult: set => {
    scabbard(at(set, 0, 1, 2), -3, 0);
    sabre(at(set, -5, -4, -2, 3), 0, 0, 9); sabre(at(set, 5, 5, -1, 1), 0, 0, 9);
    trace(set, -16, 10, 9, C.gold); trace(set, 8, -10, 9, C.gold);
  },
  // 派生技能 / 刀谱（开放式纯钢兵刃+身法动作剪影，无泥土石块底座、无外框符印，对齐 v3_01 & v3_04！）
  chase: set => { dart(at(set, 10, 4, 2, 1)); sabre(at(set, -5, -4, 0), 0, 0, 14); trace(set, -3, -4, 17, LINK_COLORS.chase); },
  back: set => { for (const [x, y] of [[1, 7], [-4, 0], [3, -7]]) dart(at(set, x, y, 0, 3)); trace(set, 5, -11, 9, LINK_COLORS.back); },
  dbl: set => {
    sandal(at(set, -5, -6, -1, 1)); sandal(at(set, 4, 6, 1, 3));
    trace(set, -10, -11, 8, LINK_COLORS.dbl); trace(set, 5, -3, 9, LINK_COLORS.dbl);
  },
  launch: set => {
    // Upright rising steel sabre + twin stepped upward wind-lift columns (matching 挑云 without jagged stairs!)
    sabre(at(set, -2, -2, 2), 0, 0, 14);
    box(set, 4, -8, 0, 7, 2, 2, C.jade, 0.65);
    box(set, 5, 2, 1, 8, 9, 3, C.jadeLight, 0.88);
    box(set, 3, 6, 1, 9, 8, 3, C.jadeLight, 0.85);
  },
  cdart: set => { dartsFan(at(set, -5, 2, 1, 1)); },
  keep: set => {
    // Upright steel sabre + swift cloth boot side-by-side (matching 游身斩 without jagged stairs!)
    sabre(at(set, -5, -2, 2), 0, 0, 13);
    boot(at(set, 5, -7, 1));
    trace(set, -2, -9, 12, LINK_COLORS.keep);
  },
  pause: set => { sabre(at(set, 0, 4, 2, 1), 0, 0, 13); arc(set, 0, 3, LINK_COLORS.pause); arc(at(set, 0, -5, -1, 2), 0, 0, C.goldLight); },
  kick: set => { boot(at(set, -4, -5, 2)); trace(set, -12, 5, 12, LINK_COLORS.kick); },
  acut: set => {
    // Twin mid-air horizontal & vertical steel sabres with crisp cyan-white air-combo arcs (断云!)
    sabre(at(set, 0, -2, 2), 0, 0, 13);
    box(set, -9, 4, 0, 9, 6, 2, C.cyanLight, 0.8);
    box(set, -7, -1, 0, 7, 0, 1, C.steel);
  },
  swoop: set => {
    boot(at(set, -7, -1, 1)); sabre(at(set, -1, -6, 3, 1), 0, 0, 13);
    trace(set, -16, 9, 10, LINK_COLORS.swoop); trace(set, 2, -10, 15, LINK_COLORS.swoop);
  },
  reel: set => {
    dart(at(set, 4, 3, 1, 1));
    box(set, -14, 1, 0, 2, 3, 2, C.string);
    box(set, -15, -6, 0, -13, 3, 2, C.string);
    box(set, -15, -7, 0, -7, -5, 2, C.string);
    box(set, -8, -7, 0, -6, -2, 2, C.string);
    box(set, -13, 3, 3, -2, 3, 3, C.stringLight);
  },
  stomp: set => { head(set, 2, -5); boot(at(set, -2, 1, 2)); trace(set, -9, -13, 19, LINK_COLORS.stomp); },
  // 能力升级 / 秘传（封闭式几何玉印徽记+具象实物浮雕，与派生技能彻底区隔）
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

/** 秘传升阶专用 3D 图标：在流派玉印徽记右上角加铸发光金绿「▲」升阶徽标 */
export function skillUpgradeIcon3D(id: BaseIcon | BoonId): Model3D {
  if (id.startsWith('btn:')) return skillIcon3D(id);
  const art = ART[id as Exclude<BaseIcon, `btn:${string}`> | BoonId];
  return customIcon3D('skill_up:' + id, set => { art(set); upgradeCrest(set); });
}

export const isLinkIcon = (id: BaseIcon | BoonId): id is LinkIcon => Object.prototype.hasOwnProperty.call(LINK_COLORS, id);
