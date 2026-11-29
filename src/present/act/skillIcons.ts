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
  // Stepped Crimson Diamond Blood-Jade Seal (z: -4..0)
  for (let y = -11; y <= 11; y++) {
    const hw = Math.max(1, 12 - Math.abs(y));
    box(set, -hw, y, -4, hw, y, -2, 0x4e0f16);
    if (hw >= 3) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x1b070c);
    // Crisp crimson beveled rim
    box(set, -hw, y, -1, -hw + 1, y, 0, C.crimson, 0.32);
    box(set, hw - 1, y, -1, hw, y, 0, 0x8f1a24);
  }
  // Lit ruby cardinal studs at N/S/E/W points
  box(set, -1, 10, 0, 1, 12, 1, C.crimsonLight, 0.72);
  box(set, -1, -12, 0, 1, -10, 1, C.crimson, 0.5);
  box(set, -12, -1, 0, -10, 1, 1, C.crimsonLight, 0.65);
  box(set, 10, -1, 0, 12, 1, 1, C.crimson, 0.5);
}

function poiseSeal(set: Set3) {
  // Heavy Octagonal Radiant-Gold Heavy Crest (z: -4..0)
  for (let y = -11; y <= 11; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 6 ? 11 : Math.max(5, 17 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x5c3a0e);
    if (ay <= 9) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x1a130b);
    box(set, -hw, y, -1, -hw + 1, y, 0, C.amber, 0.34);
    box(set, hw - 1, y, -1, hw, y, 0, 0x9a6418);
  }
  box(set, -6, 10, -1, 6, 11, 0, C.amberLight, 0.55);
  box(set, -6, -11, -1, 6, -10, 0, 0x845214);
  // 4 forged corner gold studs
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    box(set, sx * 8 - 1, sy * 8 - 1, 0, sx * 8 + 1, sy * 8 + 1, 1, C.amberLight, 0.7);
  }
}

function shadowSeal(set: Set3) {
  // Tall Hexagonal Shadow-Violet & Cyan Star Talisman (z: -4..0)
  for (let y = -12; y <= 12; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 7 ? 10 : Math.max(3, 17 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x2c1b52);
    if (ay <= 10) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x0e0c22);
    box(set, -hw, y, -1, -hw + 1, y, 0, C.violet, 0.38);
    box(set, hw - 1, y, -1, hw, y, 0, 0x56389c);
  }
  box(set, -4, 11, -1, 4, 12, 0, C.cyan, 0.65);
  box(set, -4, -12, -1, 4, -11, 0, C.violet, 0.45);
  // Glowing cyan side notches
  for (const sx of [-1, 1]) box(set, sx * 10 - 1, -2, 0, sx * 10 + 1, 2, 1, C.cyanLight, 0.75);
}

function galeSeal(set: Set3) {
  // Winged Emerald-Jade Wind Crest Seal (z: -4..0)
  for (let y = -10; y <= 10; y++) {
    const ay = Math.abs(y);
    const hw = ay <= 5 ? 10 : Math.max(4, 15 - ay);
    box(set, -hw, y, -4, hw, y, -2, 0x154d36);
    if (ay <= 8) box(set, -hw + 2, y, -2, hw - 2, y, -1, 0x091a15);
    box(set, -hw, y, -1, -hw + 1, y, 0, C.jade, 0.36);
    box(set, hw - 1, y, -1, hw, y, 0, 0x247c56);
  }
  // Protruding jade wind-wings on top-left & top-right
  for (const sx of [-1, 1]) {
    box(set, sx * 10, 4, -2, sx * 13, 8, 0, C.jade, 0.5);
    box(set, sx * 11, 8, -1, sx * 14, 10, 1, C.jadeLight, 0.72);
    box(set, sx * 9, -8, -2, sx * 11, -6, 0, C.jade, 0.4);
  }
  box(set, -4, 9, -1, 4, 10, 0, C.jadeLight, 0.55);
  box(set, -4, -10, -1, 4, -9, 0, 0x1c6648);
}

/** 3D burnished-gold 4-step upward pyramid (`▲`) mounted cleanly at top-right of Boon Upgrade seals (matching v3_02!) */
function upgradeCrest(set: Set3) {
  const ox = 10, oy = 9;
  box(set, ox - 3, oy - 2, 1, ox + 3, oy - 2, 2, 0xb87c1e, 0.55);
  box(set, ox - 3, oy - 1, 1, ox + 3, oy - 1, 3, 0xe8b442, 0.80);
  box(set, ox - 2, oy,     1, ox + 2, oy,     3, 0xf6cf5c, 0.88);
  box(set, ox - 1, oy + 1, 1, ox + 1, oy + 1, 3, 0xffe684, 0.94);
  box(set, ox,     oy + 2, 2, ox,     oy + 2, 3, 0xfff8c8, 1.0);
}

const BOON_ART: Record<BoonId, Art> = {
  // —— 血刃 (Crimson Diamond Blood-Jade Seal + Glowing Blood/Fang Sigils)
  extra: set => {
    bloodSeal(set);
    // Twin glowing parallel crimson-white aura slash fangs (//)
    for (let k = -5; k <= 5; k++) {
      box(set, k - 3, k - 1, 1, k - 1, k + 1, 3, C.crimsonLight, 0.82);
      box(set, k + 2, k - 2, 1, k + 4, k, 3, 0xffe0c0, 0.92);
    }
    box(set, -5, 5, 2, -3, 7, 3, 0xffffff, 0.9);
    box(set, 5, 4, 2, 7, 6, 3, 0xffffff, 0.9);
  },
  bleed: set => {
    bloodSeal(set);
    // Large faceted glowing crimson blood-drop crystal + 2 orbiting blood sparks
    box(set, -1, 5, 1, 1, 7, 3, 0xffb8b0, 0.9);
    box(set, -2, 2, 1, 2, 5, 3, C.crimsonLight, 0.8);
    box(set, -4, -3, 1, 4, 2, 3, C.crimson, 0.72);
    box(set, -3, -6, 1, 3, -3, 3, C.crimsonLight, 0.78);
    box(set, -1, -7, 1, 1, -6, 3, C.crimson, 0.65);
    box(set, -1, -1, 3, 1, 2, 4, 0xffd0c4, 0.95);
    box(set, -7, -4, 2, -5, -2, 3, C.crimsonLight, 0.85);
    box(set, 5, 3, 2, 7, 5, 3, C.crimsonLight, 0.85);
  },
  behead: set => {
    bloodSeal(set);
    // Glowing crimson execution reticle ring + piercing golden-red vertical chop bolt
    box(set, -6, 5, 1, 6, 6, 2, C.crimsonLight, 0.72);
    box(set, -6, -6, 1, 6, -5, 2, C.crimsonLight, 0.72);
    box(set, -6, -5, 1, -5, 5, 2, C.crimson, 0.65);
    box(set, 5, -5, 1, 6, 5, 2, C.crimson, 0.65);
    // Vertical glowing execution strike bolt
    box(set, -1, -8, 2, 1, 8, 4, 0xffe088, 0.92);
    box(set, -4, 1, 2, 4, 2, 3, C.crimsonLight, 0.85);
    box(set, 0, -2, 4, 0, 3, 4, 0xffffff, 1);
  },
  drink: set => {
    bloodSeal(set);
    // Embossed golden ritual chalice brimming with glowing ruby essence + rising blood orb
    box(set, -5, 1, 1, 5, 4, 3, C.goldLight, 0.55);
    box(set, -4, 2, 2, 4, 4, 3, C.crimsonLight, 0.88);
    box(set, -3, -2, 1, 3, 1, 3, C.gold, 0.45);
    box(set, -1, -6, 1, 1, -2, 3, C.goldLight, 0.5);
    box(set, -4, -7, 1, 4, -6, 3, C.gold, 0.45);
    box(set, -2, 6, 2, 2, 8, 4, 0xff8880, 0.95);
    box(set, 0, 7, 4, 0, 7, 4, 0xffffff, 1);
  },
  // —— 破势 (Octagonal Radiant-Gold Heavy Crest + Glowing Shock/Crescent Sigils)
  bladeWind: set => {
    poiseSeal(set);
    // Giant sweeping golden crescent moon-wave (☽)
    box(set, -3, 6, 1, 3, 8, 3, C.amberLight, 0.92);
    box(set, 1, 4, 1, 6, 6, 3, C.amberLight, 0.9);
    box(set, 3, -4, 1, 7, 4, 3, C.amber, 0.82);
    box(set, 1, -6, 1, 6, -4, 3, C.amberLight, 0.9);
    box(set, -3, -8, 1, 3, -6, 3, C.amberLight, 0.92);
    box(set, 4, -3, 3, 6, 3, 4, 0xffffff, 0.95);
    // Trailing wind-sparks behind crescent
    box(set, -7, 2, 1, -3, 3, 2, C.amber, 0.65);
    box(set, -8, -1, 1, -2, 0, 2, C.amberLight, 0.78);
    box(set, -7, -4, 1, -3, -3, 2, C.amber, 0.65);
  },
  spin: set => {
    poiseSeal(set);
    // Luminous 360° golden vortex ring + 4 radial outward blade-fins
    box(set, -5, 5, 1, 5, 7, 3, C.amberLight, 0.88);
    box(set, -5, -7, 1, 5, -5, 3, C.amberLight, 0.88);
    box(set, -7, -5, 1, -5, 5, 3, C.amber, 0.8);
    box(set, 5, -5, 1, 7, 5, 3, C.amber, 0.8);
    // 4 spinning fins + radiant core
    box(set, 4, 5, 2, 8, 7, 3, 0xffffff, 0.9);
    box(set, -8, -7, 2, -4, -5, 3, 0xffffff, 0.9);
    box(set, -7, 4, 2, -5, 8, 3, C.amberLight, 0.85);
    box(set, 5, -8, 2, 7, -4, 3, C.amberLight, 0.85);
    box(set, -2, -2, 2, 2, 2, 4, 0xfff8c8, 0.95);
  },
  twinDraw: set => {
    poiseSeal(set);
    // Twin blazing forward dash-chevrons (>>) piercing across the gold crest
    for (const ox of [-4, 3]) {
      box(set, ox - 2, 4, 1, ox, 6, 3, C.amberLight, 0.88);
      box(set, ox, 2, 1, ox + 2, 4, 3, C.amberLight, 0.92);
      box(set, ox + 1, -1, 2, ox + 4, 1, 4, 0xffffff, 0.96);
      box(set, ox, -4, 1, ox + 2, -2, 3, C.amber, 0.85);
      box(set, ox - 2, -6, 1, ox, -4, 3, C.amber, 0.78);
    }
  },
  burst: set => {
    poiseSeal(set);
    // Explosive 8-point radiant shockwave sunburst star
    box(set, -1, -8, 1, 1, 8, 3, C.amberLight, 0.9);
    box(set, -8, -1, 1, 8, 1, 3, C.amberLight, 0.9);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      box(set, sx * 4 - 1, sy * 4 - 1, 1, sx * 4 + 1, sy * 4 + 1, 3, C.amber, 0.8);
      box(set, sx * 6, sy * 6, 2, sx * 7, sy * 7, 3, C.amberLight, 0.85);
    }
    box(set, -3, -3, 2, 3, 3, 4, 0xfff6b8, 0.96);
    box(set, -1, -1, 4, 1, 1, 4, 0xffffff, 1);
  },
  // —— 影镖 (Hexagonal Shadow-Violet & Cyan Star Talisman + Glowing Star/Phantom Sigils)
  decoy: set => {
    shadowSeal(set);
    // Glowing hollow phantom mask + twin violet-cyan echo rings
    box(set, -6, -4, 1, -3, 4, 2, C.violet, 0.65);
    box(set, 3, -4, 1, 6, 4, 2, C.violet, 0.65);
    box(set, -3, 4, 2, 3, 7, 3, C.cyanLight, 0.85);
    box(set, -4, -3, 2, 4, 4, 3, C.violetLight, 0.78);
    box(set, -2, -6, 2, 2, -3, 3, C.violet, 0.7);
    // Hollow glowing cyan eyes inside phantom mask
    box(set, -3, 0, 3, -1, 2, 4, 0x0c0a18);
    box(set, 1, 0, 3, 3, 2, 4, 0x0c0a18);
    box(set, -2, 1, 4, -2, 1, 4, C.cyanLight, 1);
    box(set, 2, 1, 4, 2, 1, 4, C.cyanLight, 1);
  },
  darts3: set => {
    shadowSeal(set);
    // Three luminous cyan-silver 4-point star-spurs fanning upward in a trident
    for (const [cx, cy] of [[-5, -2], [0, 4], [5, -2]]) {
      box(set, cx, cy - 3, 1, cx, cy + 3, 3, C.cyanLight, 0.9);
      box(set, cx - 3, cy, 1, cx + 3, cy, 3, C.cyan, 0.82);
      box(set, cx - 1, cy - 1, 2, cx + 1, cy + 1, 4, 0xffffff, 0.96);
    }
    // Connecting fan energy arc below
    box(set, -5, -7, 1, 5, -6, 2, C.violetLight, 0.7);
  },
  boomerang: set => {
    shadowSeal(set);
    // Luminous cyan opposing double return-loop arcs (↺) with bright arrowheads
    box(set, -5, 5, 1, 4, 7, 3, C.cyanLight, 0.9);
    box(set, 4, 2, 1, 6, 6, 3, C.cyan, 0.82);
    box(set, 3, 5, 2, 7, 6, 4, 0xffffff, 0.95);
    box(set, -4, -7, 1, 5, -5, 3, C.violetLight, 0.88);
    box(set, -6, -6, 1, -4, -2, 3, C.cyan, 0.82);
    box(set, -7, -6, 2, -3, -5, 4, 0xffffff, 0.95);
    box(set, -2, -1, 2, 2, 1, 3, C.cyanLight, 0.85);
  },
  pin: set => {
    shadowSeal(set);
    // Glowing vertical cyan binding needle piercing straight through a locked diamond ring
    box(set, -5, -1, 1, 5, 1, 2, C.violetLight, 0.78);
    box(set, -3, -3, 1, 3, 3, 2, C.cyan, 0.65);
    box(set, -1, -1, 2, 1, 1, 2, 0x0c0a18);
    box(set, -1, -8, 2, 1, 8, 4, C.cyanLight, 0.95);
    box(set, -3, 5, 2, 3, 6, 3, 0xffffff, 0.95);
    box(set, -2, -6, 2, 2, -5, 3, C.cyan, 0.85);
  },
  // —— 凌空 (Winged Emerald-Jade Wind Crest + Piercing/Wind/Lava Sigils)
  pierce: set => {
    galeSeal(set);
    // Long blazing emerald-white piercing lance beam shooting through two rings
    box(set, -8, -1, 2, 8, 1, 4, C.jadeLight, 0.92);
    box(set, 5, -3, 2, 8, 3, 4, 0xffffff, 0.96);
    box(set, -4, -5, 1, -2, 5, 3, C.jade, 0.78);
    box(set, 2, -5, 1, 4, 5, 3, C.jade, 0.78);
    box(set, -6, 0, 4, 7, 0, 4, 0xffffff, 1);
  },
  passCut: set => {
    galeSeal(set);
    // Swift emerald-cyan lightning-wind Z-slash cutting across the winged crest
    box(set, -6, 5, 1, 6, 7, 3, C.jadeLight, 0.88);
    for (let k = -4; k <= 4; k++) {
      box(set, k - 1, k - 1, 2, k + 1, k + 1, 4, C.cyanLight, 0.92);
    }
    box(set, -6, -7, 1, 6, -5, 3, C.jadeLight, 0.88);
    box(set, -1, -1, 4, 1, 1, 4, 0xffffff, 1);
  },
  rift: set => {
    galeSeal(set);
    // Jagged molten amber-lava earth fissure erupting upward through the jade crest
    box(set, -7, -7, 1, 7, -5, 3, C.lava, 0.75);
    box(set, -2, -6, 2, 2, -2, 4, C.lavaLight, 0.92);
    box(set, -4, -2, 2, 0, 2, 4, C.lava, 0.88);
    box(set, -1, 1, 2, 3, 5, 4, C.lavaLight, 0.94);
    box(set, 1, 4, 2, 4, 8, 4, 0xfff8b8, 0.98);
    box(set, -6, 2, 2, -4, 4, 3, C.lavaLight, 0.8);
    box(set, 5, -2, 2, 7, 0, 3, C.lavaLight, 0.8);
  },
  vault: set => {
    galeSeal(set);
    // High arching emerald wind-leap (∩) + downward golden-emerald strike flare at apex
    box(set, -7, -6, 1, -5, 2, 3, C.jade, 0.82);
    box(set, 5, -6, 1, 7, 2, 3, C.jade, 0.82);
    box(set, -6, 2, 1, -3, 5, 3, C.jadeLight, 0.88);
    box(set, 3, 2, 1, 6, 5, 3, C.jadeLight, 0.88);
    box(set, -4, 5, 2, 4, 7, 4, 0xffffff, 0.95);
    // Downward strike flare under the leap arch
    box(set, -1, -6, 2, 1, 3, 4, C.amberLight, 0.92);
    box(set, -3, -4, 2, 3, -3, 3, C.jadeLight, 0.85);
  },
};

const ART: Record<Exclude<BaseIcon, `btn:${string}`> | BoonId, Art> = {
  // 基础招（开放式纯钢兵刃动作剪影，对齐 v3_04）
  dcut: set => {
    // Diagonal steel blade + 3 crisp speed streaks
    for (const [x0, y0, len] of [[-16, 4, 9], [-18, 0, 11], [-15, -4, 8]]) {
      box(set, x0, y0, -2, x0 + len, y0, -1, 0x9ab0c4, 0.35);
    }
    for (let k = -6; k <= 8; k++) {
      box(set, k, k - 1, 0, k + 1, k, 2, C.edge);
      box(set, k - 1, k, -1, k, k, 1, C.steel);
    }
    box(set, -8, -8, -1, -5, -6, 2, C.goldLight);
    box(set, -10, -10, 0, -8, -8, 1, C.leather);
    box(set, -11, -11, 0, -10, -10, 1, C.stringLight);
  },
  plunge: set => {
    // Stepped dark slate pedestal + vertical steel blade plunged straight into stone (matching v3_04 劈山!)
    box(set, -10, -11, -3, 10, -8, 3, 0x464a56);
    box(set, -7, -7, -2, 7, -5, 2, 0x626878);
    sabre(at(set, 0, 3, 1, 2), 0, 0, 11);
  },
  counter: set => { sabre(at(set, -3, -4, 2), 0, 0, 16); sabre(at(set, 0, 3, -1, 3), 0, 0, 13); box(set, -5, 1, 3, 0, 5, 3, C.goldLight); },
  stance: set => {
    // Diagonal dark-lacquer scabbard with crimson tassel & gold collar (matching v3_04 藏锋·箭步斩!)
    for (let k = -8; k <= 5; k++) {
      box(set, k - 1, k - 1, -1, k + 1, k + 1, 1, k === -6 || k === 4 ? C.gold : 0x363844);
    }
    box(set, 5, 5, -1, 8, 8, 2, C.goldLight);
    box(set, 7, 1, 0, 8, 5, 1, C.stringLight);
  },
  parry: set => {
    // Crossed steel blades ⚔ with gold guards (matching v3_04 破势!)
    for (let k = -6; k <= 8; k++) {
      box(set, k, k, 1, k + 1, k + 1, 2, C.edge);
      box(set, -k - 1, k, -1, -k, k + 1, 0, C.steel);
    }
    box(set, -8, -7, 0, -5, -5, 2, C.goldLight);
    box(set, 5, -7, -1, 8, -5, 1, C.gold);
    box(set, -10, -9, 0, -8, -8, 2, C.leather);
    box(set, 8, -9, -1, 10, -8, 1, C.leather);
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
    // Sleek diagonal rising steel sabre + silver-jade upward wind arc (matching v3_01 & v3_04 挑云!)
    for (let k = -6; k <= 9; k++) {
      box(set, k, k, 0, k + 1, k + 1, 2, C.edge);
      box(set, k - 1, k + 1, -1, k, k + 1, 1, C.steel);
    }
    box(set, -8, -7, -1, -5, -5, 2, C.goldLight);
    box(set, -10, -9, 0, -8, -7, 1, C.string);
    box(set, -11, -10, 0, -10, -9, 1, C.gold);
    box(set, 2, -6, -2, 9, -4, -1, 0x7a8898);
    box(set, 7, -4, -2, 10, 2, -1, 0x9aaaba);
  },
  cdart: set => { dartsFan(at(set, -5, 2, 1, 1)); },
  keep: set => {
    // Diagonal steel sabre + swift dark-slate boot side-by-side (matching v3_01 & v3_04 游身斩!)
    for (let k = -7; k <= 6; k++) {
      box(set, k - 5, Math.round(k * 1.2), 0, k - 4, Math.round(k * 1.2) + 1, 2, C.edge);
    }
    box(set, -13, -9, -1, -10, -7, 2, C.goldLight);
    box(set, -14, -11, 0, -12, -9, 1, C.string);
    boot(at(set, 6, -9, 1));
  },
  pause: set => { sabre(at(set, 0, 4, 2, 1), 0, 0, 13); arc(set, 0, 3, LINK_COLORS.pause); arc(at(set, 0, -5, -1, 2), 0, 0, C.goldLight); },
  kick: set => { boot(at(set, -4, -5, 2)); trace(set, -12, 5, 12, LINK_COLORS.kick); },
  acut: set => {
    // Pure crisp vertical steel blade pointing upward/downward with gold guard & crimson grip (matching v3_01 断云!)
    box(set, -1, -3, 0, 1, 12, 2, C.edge);
    box(set, 0, -3, -1, 1, 11, 0, C.steel);
    box(set, -3, -5, -1, 3, -4, 2, C.goldLight);
    box(set, -1, -10, 0, 1, -6, 1, C.string);
    box(set, -2, -12, -1, 2, -11, 2, C.gold);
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
  // 能力升级 / 秘传（封闭式几何玉印徽记+发光元素铭纹，与派生技能彻底区隔）
  ...BOON_ART,
};

import { boonAtlasIcon3D, moveAtlasIcon3D } from './atlasIcon3d';

export function skillIcon3D(id: BaseIcon | BoonId): Model3D {
  const boonHit = boonAtlasIcon3D(id, false);
  if (boonHit) return boonHit;
  const moveHit = moveAtlasIcon3D(id);
  if (moveHit) return moveHit;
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
  const boonUp = boonAtlasIcon3D(id, true);
  if (boonUp) return boonUp;
  if (id.startsWith('btn:')) return skillIcon3D(id);
  const art = ART[id as Exclude<BaseIcon, `btn:${string}`> | BoonId];
  return customIcon3D('skill_up:' + id, set => { art(set); upgradeCrest(set); });
}

export const isLinkIcon = (id: BaseIcon | BoonId): id is LinkIcon => Object.prototype.hasOwnProperty.call(LINK_COLORS, id);
