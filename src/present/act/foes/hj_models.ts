// 黄巾残村（地域一）的敌人模型：黄巾刀手、黄巾力士、符水道士、流民（两种）、黄巾弓手、猎犬、黄巾渠帅，各有精英版（_e：金边、发光的黄巾尾，
// enemy.ts 再放大 15%）。汉末装束：黄巾裹头（头顶一块大黄方，俯视镜头下一眼认出是黄巾）、交领短褐、绑腿、草鞋；不用和服、武士刀。
// act-22（用户：「都换成细格子吧，3.5这个的表现力好很多」）：全部按 3.5 厘米细格子重建（VoxChar(CELL / 2)，照 heroineFine.ts 的做法）。
// 骨骼名字、父子关系和关节位置（米）和 7 厘米版一模一样（格子坐标 × 2），所以动作代码一行不改；部件也一一对应（一个部件一次绘制）。
// 细格子用来交代身份：黄巾的结和两条尾、腰带结、绑腿系绳、草鞋襻、札甲一道道横带、渠帅的戟和护心镜、胡子、道士的水葫芦、弓手的箭囊带；
// 小臂、手、小腿比单纯 × 2 细（手要小），而且小臂 / 小腿的外侧面不和上臂 / 大腿共面（弯肘屈膝绕 x 轴转，共面会闪面）；刀身 / 弓臂 /
// 布尾一格薄。只用横平竖直的大块，2～3 档颜色，不撒随机点、不走斜线台阶（唯一的单格倒角在刀尖、下巴、各个方块的竖棱）。男人鼻子凸出一格。
// 注册进 bestiary ROSTER，enemy.ts import 本模块。
import { VoxChar, type Col } from '../../look/voxkit';
import { sculptShiLei } from '../shiLeiStudy';
import { CELL, type V } from '../../bestiary/kit';
import { ROSTER, type ModelDef } from '../../bestiary/models';
import { dressSouth } from './southDetail';
import { sculptHead, armBracer, sculptLimb, sculptPauldron, sculptBootLegs, sculptSkirtHalves, sculptDrapedCape, sculptHand, layeredBelt } from './fine_kit';

const Y = 0xe4b230, Y_L = 0xf7d86c, Y_D = 0x9c6c16, GLOW = 0xffd84a, GLOW_D = 0xf0b030, GOLD = 0xe4b440, GOLD_D = 0xa67a1e;
const SKIN = 0xd2966e, SKIN_D = 0x9e6848, HAIR = 0x221814, EYE = 0x140e0a, MOUTH = 0x4e2a1c, LINEN = 0xb8ae96, LINEN_D = 0x7a6e5a;
const STRAW = 0xd2ad64, STRAW_D = 0x927034, INNER = 0xebe2ce;

/** one fine cell = 3.5 cm (half a scene cell: a scene block is exactly 2 × 2 × 2 of these) */
const fine = () => new VoxChar(CELL / 2);
const B = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null, g = 0) => v.part(part).box(x0, y0, z0, x1, y1, z1, c, g);
/** a box with its four vertical edges cut away (a one-cell chamfer down each corner column) */
function cbox(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, g = 0) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (!((x === x0 || x === x1) && (z === z0 || z === z1))) for (let y = y0; y <= y1; y++) v.set(x, y, z, c, g);
  return v;
}
/** a flat plate in the x-y plane at depth z, its four corner cells cut (a one-cell chamfer) */
function plate(v: V, part: string, x0: number, y0: number, x1: number, y1: number, z: number, c: Col) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!((x === x0 || x === x1) && (y === y0 || y === y1))) v.set(x, y, z, c);
  return v;
}
const SIDES = [['L', 1], ['R', -1]] as const;
/** a left-side x range, mirrored for the right side (cell x ↔ −1 − x) */
const MX = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-1 - b, -1 - a]);
// ------------------------------------------------------------------ the biped skeleton (the 7 cm joints × 2, in fine cells)
interface Skel {
  hip: number; spine: number; chest: number; neck: number; head: number; jaw: [number, number]; hat: number; cape: [number, number];
  sh: [number, number, number]; fore: number; hand: number; weapon: [number, number, number]; offhand: [number, number, number]; leg: number; knee: number;
}
function skel(v: V, k: Skel) {
  const [sx, sy, sz] = k.sh;
  v.bone('hips', 'root', 0, k.hip, 0).bone('spine', 'hips', 0, k.spine, 0).bone('chest', 'spine', 0, k.chest, 0)
    .bone('neck', 'chest', 0, k.neck, 0).bone('head', 'neck', 0, k.head, 0).bone('jaw', 'head', 0, k.jaw[0], k.jaw[1]).bone('hat', 'head', 0, k.hat, 0)
    .bone('cape', 'chest', 0, k.cape[0], k.cape[1]);
  for (const [L, s] of SIDES) {
    v.bone('sh' + L, 'chest', s * sx, sy, sz).bone('arm' + L, 'sh' + L, s * sx, sy, sz).bone('fore' + L, 'arm' + L, s * sx, k.fore, sz).bone('hand' + L, 'fore' + L, s * sx, k.hand, sz)
      .bone('leg' + L, 'hips', s * k.leg, k.hip, 0).bone('shin' + L, 'leg' + L, s * k.leg, k.knee, 0).bone('foot' + L, 'shin' + L, s * k.leg, 4, 0);
  }
  v.bone('weapon', 'handR', ...k.weapon).bone('offhand', 'handL', ...k.offhand);
}

// ------------------------------------------------------------------ shared pieces
/** legs in straw sandals: a two-row sole running past the toes, the bare foot on it (the heel inside the leg wrap), a straw strap over
 *  the instep; the shin slimmer than the thigh, wrapped in linen with darker ties (or bare). The shin keeps one cell clear of the thigh's
 *  outer side (both sides when the leg is wide enough): a knee bend turns it about x, and faces sharing a plane would z-fight */
function sandalLegs(v: V, o: { x0: number; x1: number; z0: number; z1: number; knee: number; hip: number; trou: Col; wrap: boolean; toe: number; skin?: Col }) {
  const sk = o.skin ?? SKIN, zs = o.z1 - 1;
  for (const [L, s] of SIDES) {
    const wide = o.x1 - o.x0 >= 5, [a, b] = MX(s, o.x0, o.x1), [sa, sb] = MX(s, o.x0 + (wide ? 1 : 0), o.x1 - 1), f = 'foot' + L;
    cbox2(v, f, a, 0, o.z0, b, 0, o.toe, STRAW_D, 1);
    cbox2(v, f, a, 1, o.z0, b, 1, o.toe, STRAW, 1);
    cbox2(v, f, sa, 2, o.z0, sb, 3, o.toe - 1, sk, 1);
    if (o.wrap) cbox2(v, f, sa, 2, o.z0, sb, 3, o.z0 + 2, LINEN, 1);
    B(v, f, sa, 2, zs, sb, 3, zs, STRAW_D);
    cbox2(v, 'shin' + L, sa, 4, o.z0, sb, o.knee - 1, zs, o.wrap ? LINEN : sk, 1);
    if (o.wrap) {
      cbox2(v, 'shin' + L, sa, o.knee - 1, o.z0, sb, o.knee - 1, zs, LINEN_D, 1);
      for (let y = 4; y < o.knee - 1; y += 2) {
        cbox2(v, 'shin' + L, sa, y, o.z0, sb, y, zs, LINEN_D, 1);
        const cx = ((y >> 1) & 1) ? sa : sb;
        B(v, 'shin' + L, cx, y + 1, zs, cx, y + 1, zs, LINEN_D);
      }
    }
    cbox2(v, 'leg' + L, a, o.knee, o.z0, b, o.hip - 1, o.z1, o.trou, (b - a >= 5 && o.z1 - o.z0 >= 5) ? 2 : 1);
  }
}
/** a man's face on the front plane z = F: 2-row eyes, a frown (the brow on the eyes, its outer half a row thicker), a nose one cell
 *  proud, a mouth (rows given absolute) */
function face(v: V, o: { F: number; eyes: [number, number]; eyeY: number; brows: [number, number]; browY: number; nose: [number, number]; noseY: [number, number]; mouth?: [number, number, number]; noseC?: Col }) {
  const bm = Math.ceil((o.brows[0] + o.brows[1]) / 2);
  v.part('head').symBox(o.eyes[0], o.eyeY, o.F, o.eyes[1], o.eyeY + 1, o.F, EYE).symBox(o.brows[0], o.browY, o.F, o.brows[1], o.browY, o.F, HAIR)
    .symBox(bm, o.browY + 1, o.F, o.brows[1], o.browY + 1, o.F, HAIR)
    .box(o.nose[0], o.noseY[0], o.F + 1, o.nose[1], o.noseY[1], o.F + 1, o.noseC ?? SKIN_D);
  if (o.mouth) v.box(o.mouth[0], o.mouth[2], o.F, o.mouth[1], o.mouth[2], o.F, MOUTH);
}
/** hair at the back and the sides of the head, above row y (the face plane and the brow stay skin) */
function hair(v: V, o: { y: number; back: number; side: number; front: number; c?: Col; skin?: Col }) {
  v.paint(q => (q.y >= o.y && (q.z <= o.back || ((q.x <= -o.side - 1 || q.x >= o.side) && q.z <= o.front)) && q.c === (o.skin ?? SKIN) ? (o.c ?? HAIR) : null), 'head');
}
/**
 * 黄巾: a band of yellow cloth one cell proud all round the head (its lower row darker), the flat cap over the crown (its top row one cell
 * in — the big yellow square the top-down camera reads), a knot at the back, two tails on joints hanging from under the knot a cell
 * behind the hair, one cell thin (elite: glowing). Head footprint x0..x1 × z0..z1, band rows yb..yt; the tail joints sit where the 7 cm ones did (x ∓2, z0 − 5).
 */
/** a box with its four vertical edges chamfered by r cells (clean designer-toy rounded planes, zero bumpy stair-steps) */
function cbox2(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, r = 2, g = 0) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - z0, z1 - z);
    if (ex + ez < r) continue;
    for (let y = y0; y <= y1; y++) v.set(x, y, z, c, g);
  }
  return v;
}
function turban(v: V, o: { x0: number; x1: number; z0: number; z1: number; yb: number; yt: number; tails: [number[], number[]]; glow: boolean }) {
  const { x0, x1, z0, z1, yb, yt } = o;
  cbox2(v, 'head', x0 - 1, yb, z0 - 1, x1 + 1, yt, z1 + 1, Y, 2);
  cbox2(v, 'head', x0 - 1, yb, z0 - 1, x1 + 1, yb, z1 + 1, Y_D, 2);
  cbox2(v, 'head', x0 - 1, yt, z0 - 1, x1 + 1, yt, z1 + 1, Y_L, 2);
  // Subtle front cloth fold tuck across the brow
  B(v, 'head', -3, yb + 1, z1 + 1, 2, yt - 1, z1 + 1, Y_L).box(-3, yb + 1, z1 + 1, 2, yb + 1, z1 + 1, Y_D);
  cbox2(v, 'head', x0, yt + 1, z0, x1, yt + 1, z1, Y, 2); B(v, 'head', x0 + 2, yt + 1, -1, x1 - 2, yt + 1, 0, Y_D);
  cbox2(v, 'head', x0 + 1, yt + 2, z0 + 1, x1 - 1, yt + 2, z1 - 1, Y_L, 2);
  if (o.glow) {
    // Elite headband brow ornament + gold top diadem ring (unmistakable top-down elite crown!)
    B(v, 'head', -2, yb, z1 + 2, 1, yt, z1 + 2, GOLD).box(-1, yb + 1, z1 + 2, 0, yt - 1, z1 + 2, GLOW, 1);
    cbox2(v, 'head', x0 + 2, yt + 3, z0 + 2, x1 - 2, yt + 3, z1 - 2, GOLD, 1);
  }
  // the knot: a layered block one cell proud of the band at the back
  B(v, 'head', -2, yb - 1, z0 - 2, 1, yt, z0 - 2, Y).box(-2, yt, z0 - 2, 1, yt, z0 - 2, Y_L).box(-2, yb + 1, z0 - 2, 1, yb + 1, z0 - 2, Y_D).box(-2, yb - 1, z0 - 1, 1, yb - 1, z0 - 1, Y_D);
  const zt = z0 - 1, g = o.glow ? 1 : 0, body = o.glow ? GLOW : Y, tip = o.glow ? GLOW_D : Y_D;
  const chain = (name: string, bx: number, xa: number, xb: number, lens: number[]) => {
    let y = yb, parent = 'head';
    lens.forEach((L, i) => {
      const bn = `${name}${i + 1}`, lo = y - L, hi = i === 0 ? yb - 2 : y - 1;
      v.bone(bn, parent, bx, y, z0 - 5);
      B(v, bn, xa, lo, zt, xb, hi, zt, body, g);
      if (!o.glow) B(v, bn, xa, lo + 1, zt, xa, hi, zt, Y_L, 0);
      if (i === lens.length - 1) B(v, bn, xa, lo, zt, xb, lo, zt, tip, g);
      parent = bn; y -= L;
    });
  };
  chain('scA', -2, -4, -2, o.tails[0]); chain('scB', 2, 1, 3, o.tails[1]);
}
/** the tails' lengths in fine cells (the 7 cm ones × 2): elites have longer, glowing ones */
const TAILS = (elite: boolean): [number[], number[]] => (elite ? [[8, 8, 6], [8, 8]] : [[6, 6], [6, 4]]);

// ------------------------------------------------------------------ 黄巾刀手 / 黄巾弓手
function soldier(elite: boolean, bow: boolean): V {
  const v = fine(), JK = bow ? 0x5c6838 : 0x7e5436, JK_D = bow ? 0x404a24 : 0x4c2e1c, JK_L = bow ? 0x728048 : 0xa4744e;
  const TROU = bow ? 0x4a3a2a : 0x2a3448, LEA = 0x3e322a, LEA_L = 0x5a483c, LEA_D = 0x281f1a;
  const BRZ = elite ? GOLD : 0xc8983c, BRZ_L = 0xf2d274, BRZ_D = 0x7e5c20;
  const SASH = elite ? GOLD : 0x36261e, SASH_L = elite ? BRZ_L : 0x523c2e, SASH_D = elite ? GOLD_D : 0x221712, TRIM = elite ? GOLD : JK_D;
  skel(v, { hip: 20, spine: 24, chest: 30, neck: 38, head: 40, jaw: [44, 4], hat: 54, cape: [36, -6], sh: [13, 38, 1], fore: 30, hand: 22,
    weapon: bow ? [-13, 20, 1] : [-13, 19, 1], offhand: bow ? [13, 19, 1] : [13, 20, 1], leg: 5, knee: 10 });
  sandalLegs(v, { x0: 2, x1: 7, z0: -2, z1: 3, knee: 10, hip: 20, trou: TROU, wrap: true, toe: 5 });
  // Liu-Bai-spec flared chamfered A-line jacket skirt with ball-and-socket hip overlap & vertical pleat shading
  sculptSkirtHalves(v, {
    hip: 20, yBot: 14, xOutTop: 8, xOutBot: bow ? 8 : 9, z0: -5, z1: 5,
    base: JK, dark: JK_D, light: JK_L, trim: TRIM, hipOverlap: true,
  });
  if (!bow) {
    for (const [L, s] of SIDES) {
      const [oa, ob] = MX(s, 7, 8);
      cbox2(v, 'leg' + L, oa, 15, -3, ob, 19, 3, LEA, 1);
      B(v, 'leg' + L, oa, 19, -2, ob, 19, 2, LEA_L).box(oa, 15, -2, ob, 15, 2, LEA_D);
    }
  }
  // hips & cinched waist (V-taper silhouette!): leather sash with restrained single bronze clasp & simple dark hip pouch
  cbox(v, 'hips', -8, 20, -6, 7, 21, 5, JK); cbox2(v, 'hips', -9, 22, -7, 8, 23, 6, SASH, 2);
  cbox2(v, 'hips', -9, 23, -7, 8, 23, 6, SASH_L, 2);
  if (!bow) {
    B(v, 'hips', -2, 22, 7, 1, 23, 7, BRZ).box(-1, 23, 7, 0, 23, 7, BRZ_L).box(-1, 22, 7, 0, 22, 7, LEA_D);
    B(v, 'hips', -10, 16, -2, -9, 20, 2, LEA).box(-10, 20, -2, -9, 20, 2, LEA_L).box(-10, 16, -2, -9, 16, 2, LEA_D);
  }
  B(v, 'hips', 3, 21, 7, 5, 23, 7, SASH).box(3, 21, 6, 5, 21, 6, SASH_D).box(4, 16, 6, 5, 20, 6, SASH).box(4, 17, 6, 4, 20, 6, SASH_L).box(4, 16, 6, 5, 16, 6, SASH_D);
  // V-taper waist (slimmed spine) & sculpted broad chest with sloped shoulder contour (flush at z <= 5 for Box3 safety!)
  cbox2(v, 'spine', -7, 24, -5, 6, 29, 5, JK, 2);
  cbox2(v, 'chest', -10, 30, -6, 9, 36, 5, JK, 2);
  cbox2(v, 'chest', -8, 37, -5, 7, 37, 4, JK_L, 2);
  B(v, 'neck', -2, 38, -2, 1, 39, 1, SKIN); B(v, 'neck', -2, 38, -2, 1, 38, 1, SKIN_D);
  // 交领: dark collar band round the neck on the shoulders, pale inner collar at the throat, outer lapel down to the sash
  B(v, 'chest', -4, 37, -4, 3, 37, 3, TRIM);
  B(v, 'chest', -4, 36, 4, 1, 37, 5, INNER).box(2, 30, 5, 3, 37, 5, TRIM).box(2, 37, 4, 3, 37, 5, TRIM); B(v, 'spine', 2, 24, 5, 3, 29, 5, TRIM);
  if (!bow) {
    // Clean, bold charcoal-leather sleeveless vest (裲裆) — zero noisy studs or busy yellow stripes!
    B(v, 'chest', -8, 30, 5, -5, 36, 5, LEA).box(-8, 36, 5, -5, 36, 5, LEA_L).box(-8, 30, 5, -5, 30, 5, LEA_D);
    B(v, 'chest', 4, 30, 5, 7, 36, 5, LEA).box(4, 36, 5, 7, 36, 5, LEA_L).box(4, 30, 5, 7, 30, 5, LEA_D);
    B(v, 'chest', -7, 37, -4, -5, 37, 4, LEA_L).box(4, 37, -4, 6, 37, 4, LEA_L);
    B(v, 'chest', -8, 31, -6, 7, 35, -6, LEA).box(-8, 35, -6, 7, 35, -6, LEA_L).box(-8, 31, -6, 7, 31, -6, LEA_D);
    B(v, 'chest', -8, 32, 5, 7, 33, 5, LEA_D);
    B(v, 'spine', -6, 24, 5, -5, 29, 5, LEA).box(4, 24, 5, 5, 29, 5, LEA).box(-6, 25, -5, 5, 28, -5, LEA_D);
  }
  // arms: Liu-Bai-spec chamfered organic sleeves, curved dome elite pauldrons & banded forearms
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 10, 15), [fa, fb] = MX(s, 11, 14);
    sculptLimb(v, 'arm' + L, a, 30, -2, b, 37, 3, JK, { colL: JK_L, colD: JK_D, taperSide: s });
    if (!bow) {
      const [sa, sb] = MX(s, 12, 14);
      cbox2(v, 'arm' + L, sa, 34, -2, sb, 36, 3, LEA, 1);
      if (elite) {
        sculptPauldron(v, 'arm' + L, s, 11, 17, 33, 38, -4, 4, { base: 0x3e4450, dark: 0x262a32, light: 0x5c6474, trim: GOLD, lace: GOLD_D });
      }
    } else if (elite && s < 0) {
      sculptPauldron(v, 'armR', -1, 11, 17, 34, 38, -3, 4, { base: 0x4a3828, dark: 0x2e2218, light: 0x6c543c, trim: GOLD });
    }
    sculptLimb(v, 'fore' + L, fa, 22, -2, fb, 29, 2, SKIN, { r: 1 });
    armBracer(v, 'fore' + L, fa, fb, 22, 25, -2, 2, LINEN, LINEN_D, !bow ? (elite ? 0x3e4450 : LEA) : LINEN_D);
  }
  if (elite) {
    if (!bow) {
      sculptDrapedCape(v, { partTop: 'cape', yTop: 36, yBot: 14, wTop: 8, wBot: 10, zBack: -7, col: 0x6e241e, colD: 0x4c1612, colL: 0x8e3026, trim: GOLD });
    } else {
      sculptDrapedCape(v, { partTop: 'cape', yTop: 36, yBot: 20, wTop: 6, wBot: 8, zBack: -7, col: 0x3a4424, colD: 0x262d18, trim: GOLD });
      B(v, 'head', 6, 53, -1, 7, 62, 0, 0xf2eee4).box(6, 59, -1, 7, 62, 0, GOLD).box(8, 55, -2, 8, 60, -1, 0xe8e0cc);
    }
  }
  // Liu-Bai-spec sculpted 12-wide heroic head (replaces 16-wide pancake!) + 3D ears + tapered jaw
  sculptHead(v, { y0: 40, y1: 53, w: 6, F: 5, zBack: -6, skin: SKIN, skinD: SKIN_D, style: 'heroic', earY: 44 });
  hair(v, { y: 44, back: -3, side: 5, front: 2 });
  face(v, { F: 5, eyes: [2, 3], eyeY: 44, brows: [2, 4], browY: 46, nose: [-1, 0], noseY: [43, 44], mouth: bow ? [-2, 1, 41] : undefined });
  if (!bow) {
    v.part('head').symBox(3, 43, 5, 3, 43, 5, 0xdfa67e);
    // sculpted tapered two-tone full beard fitted cleanly to tapered jaw
    const BD = 0x261a14, BD_L = 0x3a281e, BD_D = 0x160e0a;
    v.paint(q => (q.y <= 44 && q.y >= 40 && (q.x <= -5 || q.x >= 4) && q.z >= 0 ? BD : null), 'head');
    B(v, 'jaw', -4, 38, 4, 3, 39, 6, BD)
      .box(-3, 36, 5, 2, 37, 6, BD).box(-2, 35, 5, 1, 35, 6, BD_D);
  }
  turban(v, { x0: -6, x1: 5, z0: -6, z1: 5, yb: 50, yt: 53, tails: TAILS(elite), glow: elite });
  if (bow) {
    // the left fist round the bow's grip (no taller or wider than the wrist); the bow one cell thin: leather grip, staves, recurved tips, string
    const WD = elite ? 0x8a5a2a : 0x6a4a2a, WD_L = elite ? 0xa8743c : 0x84603a, GR = 0x3a2a1a, STR = 0xd8d0b8;
    B(v, 'handL', 12, 17, -1, 14, 21, 2, SKIN).box(14, 17, -1, 14, 20, 2, SKIN_D).box(13, 17, -1, 13, 20, 2, null);
    B(v, 'offhand', 13, 17, -3, 13, 20, 4, GR).box(13, 18, -22, 13, 18, -4, WD).box(13, 18, 5, 13, 18, 23, WD)
      .box(13, 18, -10, 13, 19, -4, WD).box(13, 18, 5, 13, 19, 11, WD).box(13, 19, -22, 13, 22, -21, WD_L).box(13, 19, 22, 13, 22, 23, WD_L);
    v.bone('stringA', 'offhand', 13.5, 23.5, -22).bone('stringB', 'offhand', 13.5, 23.5, 24);
    B(v, 'stringA', 13, 23, -22, 13, 23, 0, STR); B(v, 'stringB', 13, 23, 1, 13, 23, 23, STR);
    // the right hand: a small loose fist
    B(v, 'handR', -15, 17, -1, -13, 21, 2, SKIN).box(-15, 17, -1, -15, 20, 2, SKIN_D);
    // the quiver on the back: a leather tube with darker rims, two bundles of fletching; its strap straight over the left shoulder
    const QV = 0x5a3a24, QV_D = 0x3e2616, FL = 0xe0d8c8;
    const qz1 = elite ? -9 : -7, qz0 = qz1 - 3;
    B(v, 'chest', 5, 30, 6, 6, 37, 6, QV_D).box(5, 38, qz1, 6, 38, 6, QV_D); B(v, 'spine', 5, 24, 6, 6, 29, 6, QV_D);
    B(v, 'chest', 2, 24, qz0, 6, 41, qz1, QV).box(2, 24, qz0, 6, 24, qz1, QV_D).box(2, 40, qz0, 6, 41, qz1, QV_D)
      .box(2, 42, qz0 + 1, 3, 45, qz1 - 1, FL).box(5, 42, qz0 + 1, 6, 44, qz1 - 1, FL);
  } else {
    // the left hand: open, small, hanging relaxed under the wrist
    B(v, 'handL', 12, 17, -1, 14, 21, 2, SKIN).box(14, 17, -1, 14, 19, 2, SKIN_D);
    // 環首刀: sculpted antique-bronze ring pommel, two-tone leather grip, bronze-rimmed guard, 3-tone forged blade
    B(v, 'handR', -15, 17, -1, -13, 21, 2, SKIN).box(-15, 17, -1, -15, 20, 2, SKIN_D).box(-14, 18, -1, -13, 19, 2, null);
    B(v, 'weapon', -14, 18, -3, -13, 19, 3, 0x261a14).box(-14, 18, -1, -13, 19, -1, 0x483424).box(-14, 18, 2, -13, 19, 2, 0x483424);
    B(v, 'weapon', -14, 17, -8, -13, 20, -4, BRZ).box(-14, 20, -8, -13, 20, -4, BRZ_L).box(-14, 17, -8, -13, 17, -4, BRZ_D).box(-14, 18, -7, -13, 19, -5, null);
    B(v, 'weapon', -14, 16, 4, -13, 21, 4, LEA_L).box(-14, 21, 4, -13, 21, 4, BRZ_L).box(-14, 16, 4, -13, 16, 4, BRZ_D);
    if (elite) B(v, 'weapon', -14, 10, -8, -13, 16, -6, 0xd4382c).box(-14, 15, -8, -13, 16, -6, 0xee5440).box(-14, 10, -8, -13, 11, -6, GOLD);
    // the blade (its own joint, so it can be hidden while sheathed): 3-tone forged cold steel; elite gets wider heavy great-sabre!
    v.bone('blade', 'weapon', -13, 19, 6);
    const bl = elite ? 32 : 29;
    B(v, 'blade', -14, 17, 5, -14, 19, 5, BRZ).box(-14, 17, 6, -14, 17, bl, 0xf6faff).box(-14, 18, 6, -14, 18, bl, 0xc2ccd8).box(-14, 18, bl - 2, -14, 18, bl, 0xf6faff).box(-14, 19, 6, -14, 19, bl - 2, 0x545e6e);
    if (elite) B(v, 'blade', -14, 20, 6, -14, 20, bl - 5, GOLD_D).box(-14, 20, bl - 6, -14, 20, bl - 4, GOLD);
  }
  return v;
}

// ------------------------------------------------------------------ 流民 (two looks: a hoe / a bamboo spear)
function mob(look: 0 | 1): V {
  const v = fine(), SH = look ? 0x8a6a48 : 0xb4a282, SH_D = look ? 0x664c32 : 0x8e7e60, TROU = 0x6a5c48, TROU_D = 0x544838, ROPE = 0x9a8058;
  skel(v, { hip: 16, spine: 20, chest: 26, neck: 32, head: 34, jaw: [38, 2], hat: 46, cape: [30, -4], sh: [10, 32, 0], fore: 24, hand: 18,
    weapon: [-9, 15, 1], offhand: [10, 16, 0], leg: 4, knee: 8 });
  // bare shins and feet in sandals, the trousers rolled up into a cuff below the knee
  sandalLegs(v, { x0: 2, x1: 5, z0: -2, z1: 1, knee: 8, hip: 16, trou: TROU, wrap: false, toe: 3 });
  for (const [L, s] of SIDES) { const [a, b] = MX(s, 1, 6); B(v, 'leg' + L, a, 8, -3, b, 9, 2, TROU_D); }
  // a long ragged shirt over the thighs, its hem darker, a whole piece torn out of each front hem (in a different place each side)
  B(v, 'legL', 0, 10, -4, 7, 15, 3, SH).box(0, 10, -4, 7, 10, 3, SH_D).box(4, 10, 3, 5, 11, 3, null);
  B(v, 'legR', -8, 10, -4, -1, 15, 3, SH).box(-8, 10, -4, -1, 10, 3, SH_D).box(-5, 10, 3, -3, 12, 3, null);
  // hips with a rope belt and its knot; slightly cinched waist, sloped shoulders on ragged shirt
  cbox2(v, 'hips', -8, 16, -4, 7, 19, 3, SH, 2); cbox2(v, 'hips', -8, 18, -4, 7, 18, 3, ROPE, 2); B(v, 'hips', 2, 15, 4, 3, 18, 4, ROPE);
  cbox2(v, 'spine', -7, 20, -4, 6, 25, 3, SH, 2); cbox2(v, 'chest', -8, 26, -4, 7, 30, 3, SH, 2); cbox2(v, 'chest', -6, 31, -3, 5, 31, 2, look ? 0xa07e58 : 0xc8b696, 2);
  B(v, 'chest', -4, 31, 2, 3, 31, 3, SH_D).box(-2, 30, 3, 1, 31, 3, SH_D);
  if (look === 0) B(v, 'chest', 2, 26, 4, 5, 29, 4, SH_D); else B(v, 'spine', -6, 21, -5, -2, 24, -5, SH_D);
  B(v, 'neck', -2, 32, -2, 1, 33, 1, SKIN); B(v, 'neck', -2, 32, -2, 1, 32, 1, SKIN_D);
  // arms: sloped shirt sleeve, bare forearm one cell slimmer, small hand
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 8, 11), [fa, fb] = MX(s, 8, 10), ox = s > 0 ? 11 : -12;
    B(v, 'arm' + L, a, 24, -2, b, 31, 1, SH).box(a, 24, -2, b, 24, 1, SH_D).box(ox, 31, -2, ox, 31, 1, null);
    B(v, 'fore' + L, fa, 18, -1, fb, 23, 1, SKIN);
  }
  B(v, 'handL', 8, 14, -1, 10, 17, 1, SKIN).box(10, 14, -1, 10, 16, 1, SKIN_D);
  B(v, 'handR', -11, 13, -1, -8, 17, 2, SKIN).box(-11, 13, -1, -11, 16, 2, SKIN_D).box(-10, 14, -1, -9, 15, 2, null);
  // Liu-Bai-spec sculpted peasant head with tapered chin, 3D ears, smooth crown & tied topknot
  sculptHead(v, { y0: 34, y1: 45, w: 5, F: 5, zBack: -5, skin: SKIN, skinD: SKIN_D, style: 'youth', earY: 37 });
  hair(v, { y: 38, back: -3, side: 4, front: 1 });
  face(v, { F: 5, eyes: [2, 3], eyeY: 38, brows: [2, 4], browY: 40, nose: [-1, 0], noseY: [36, 37], mouth: [-2, 1, 35] });
  cbox2(v, 'head', -5, 44, -5, 4, 45, 5, HAIR, 2); cbox2(v, 'head', -4, 46, -4, 3, 46, 3, HAIR, 1);
  B(v, 'head', -2, 46, -2, 1, 46, 1, LINEN_D).box(-2, 47, -2, 1, 48, 1, HAIR).box(-1, 49, -1, 0, 49, 0, HAIR);
  // yellow peasant brow band following the exact sculpted contour + knot and two short ends at the back
  cbox2(v, 'head', -6, 41, -6, 5, 42, 6, Y, 2);
  cbox2(v, 'head', -5, 41, -5, 4, 42, 5, SKIN, 2);
  hair(v, { y: 41, back: -3, side: 4, front: 1 });
  B(v, 'head', -2, 40, -7, 1, 43, -7, Y_D).box(-3, 35, -7, -2, 39, -7, Y).box(1, 36, -7, 2, 39, -7, Y);
  // the weapon through the fist: a hoe (3-tone forged iron blade) / a bamboo spear (raised nodes, cut point)
  const x0 = -10, x1 = -9, y0 = 14, y1 = 15;
  if (look === 0) {
    const IR = 0x565a64;
    B(v, 'weapon', x0, y0, -10, x1, y1, 27, 0x7a5a36).box(x0 - 1, y0 - 1, 26, x1 + 1, y1 + 1, 29, 0x383c44)
      .box(-12, 6, 29, -7, 12, 29, IR).box(-12, 7, 29, -7, 8, 29, 0xb8c2ce).box(-12, 6, 29, -7, 6, 29, 0xeef4fa);
  } else {
    const BM = 0x7a9a4a, BM_D = 0x5a7a34;
    B(v, 'weapon', x0, y0, -12, x1, y1, 33, BM);
    for (const z of [-2, 10, 22]) v.box(x0 - 1, y0 - 1, z, x1 + 1, y1 + 1, z, BM_D);
    v.box(x0, y0, 34, x1, y1, 35, 0xd8d0a0).box(x0, y0, 36, x1, y0, 37, 0xece4b8);
  }
  return v;
}

// ------------------------------------------------------------------ 黄巾力士: huge, bare-chested under an open vest, a great iron-banded club
function brute(elite: boolean): V {
  const v = fine(), VEST = 0x3e2e22, VEST_L = 0x5a4430, TROU = 0x6a3424, SK = 0xb87a52, SKD = 0x8a5638, BAND = elite ? GOLD : 0x4a4c56, WOOD = 0x6e4a2a, WOOD_D = 0x54381e;
  const WRAP = elite ? GOLD : LINEN, BD = 0x2a1a12;
  skel(v, { hip: 18, spine: 24, chest: 32, neck: 42, head: 44, jaw: [48, 4], hat: 60, cape: [40, -8], sh: [21, 42, 1], fore: 32, hand: 22,
    weapon: [-21, 19, 1], offhand: [21, 19, 1], leg: 7, knee: 10 });
  sandalLegs(v, { x0: 2, x1: 11, z0: -4, z1: 5, knee: 10, hip: 18, trou: TROU, wrap: true, toe: 7, skin: SK });
  // hips in the trousers; the broad yellow sash (six rows over hips and waist), its knot and two hanging ends at the left
  cbox(v, 'hips', -14, 18, -8, 13, 23, 7, TROU); cbox(v, 'hips', -14, 22, -8, 13, 23, 7, Y);
  B(v, 'hips', 4, 20, 8, 8, 25, 8, Y_D).box(5, 11, 8, 6, 19, 8, Y).box(5, 11, 8, 6, 11, 8, Y_D);
  // waist (sculpted V-taper) and broad chest with sloped muscular shoulders in dark open leather vest
  cbox2(v, 'spine', -13, 24, -8, 12, 31, 7, VEST, 2); cbox2(v, 'spine', -13, 24, -8, 12, 27, 7, Y, 2);
  B(v, 'spine', -4, 28, 7, 3, 31, 7, SK); B(v, 'spine', -6, 28, 7, -5, 31, 7, VEST_L).box(4, 28, 7, 5, 31, 7, VEST_L);
  cbox2(v, 'chest', -16, 32, -8, 15, 40, 7, VEST, 2); cbox2(v, 'chest', -13, 41, -7, 12, 41, 6, VEST_L, 2);
  B(v, 'chest', -6, 32, 7, 5, 41, 7, SK).box(-6, 35, 7, 5, 35, 7, SKD).box(-6, 41, 4, 5, 41, 7, 0xcf8e64);
  B(v, 'chest', -8, 32, 7, -7, 41, 8, VEST_L).box(6, 32, 7, 7, 41, 8, VEST_L);
  B(v, 'neck', -4, 42, -3, 3, 43, 2, SK); B(v, 'neck', -4, 42, -3, 3, 42, 2, SKD);
  // Liu-Bai-spec chamfered bare muscular arms, curved dome elite pauldrons & contoured hands
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 16, 25), [fa, fb] = MX(s, 17, 24);
    sculptLimb(v, 'arm' + L, a, 32, -4, b, 41, 5, SK, { colL: 0xcf8e64, colD: SKD, taperSide: s });
    if (elite) {
      sculptPauldron(v, 'arm' + L, s, 16, 27, 35, 42, -6, 6, { base: 0x363a44, dark: 0x22252c, light: 0x565c6c, trim: GOLD });
      const spx = s > 0 ? 24 : -25;
      B(v, 'arm' + L, spx, 43, -1, spx + (s > 0 ? 1 : -1), 46, 1, GOLD);
    }
    sculptLimb(v, 'fore' + L, fa, 26, -4, fb, 31, 4, SK, { r: 2 });
    cbox2(v, 'fore' + L, a, 22, -4, b, 25, 5, WRAP, 2);
    cbox2(v, 'fore' + L, a, 25, -4, b, 25, 5, elite ? GOLD_D : LINEN_D, 2);
    cbox2(v, 'fore' + L, a, 23, -4, b, 23, 5, elite ? GOLD_D : LINEN_D, 2);
  }
  if (elite) {
    sculptDrapedCape(v, { partTop: 'cape', yTop: 40, yBot: 14, wTop: 12, wBot: 14, zBack: -9, col: 0x6a221c, colD: 0x481612, trim: GOLD });
  }
  sculptHand(v, 'handL', 1, 18, 23, 16, 21, -2, 3, SKD, 0x6e4228);
  sculptHand(v, 'handR', -1, -24, -19, 16, 21, -2, 3, SKD, 0x6e4228, { x0: -22, x1: -21, y0: 18, y1: 19 });
  // Liu-Bai-spec sculpted 14-wide burly brute head + 3D ears + fierce tapered beard (eliminates 16-wide pancake!)
  sculptHead(v, { y0: 44, y1: 59, w: 7, F: 6, zBack: -7, skin: SK, skinD: SKD, style: 'burly', earY: 49 });
  hair(v, { y: 50, back: -4, side: 5, front: 2, skin: SK });
  v.paint(q => (q.y <= 50 && q.y >= 44 && (q.x <= -5 || q.x >= 4) && q.z >= 0 ? BD : null), 'head');
  face(v, { F: 6, eyes: [2, 3], eyeY: 49, brows: [2, 5], browY: 51, nose: [-1, 0], noseY: [47, 48], noseC: SKD });
  B(v, 'jaw', -5, 42, 6, 4, 43, 7, BD).box(-5, 44, 7, 4, 44, 7, BD).box(-4, 39, 6, 3, 41, 8, BD).box(-3, 37, 6, 2, 38, 7, 0x18100c);
  turban(v, { x0: -7, x1: 6, z0: -7, z1: 6, yb: 56, yt: 59, tails: TAILS(elite), glow: elite });
  // the club: a haft through the fist with an iron butt cap; a chamfered wooden head, two iron bands one cell proud, a stud in the
  // middle of each face, an iron cap
  B(v, 'weapon', -22, 18, -6, -21, 19, 11, 0x4a3420).box(-23, 17, -7, -20, 20, -7, BAND);
  const oct = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: Col) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!((x === x0 || x === x1) && (y === y0 || y === y1))) v.box(x, y, z0, x, y, z1, c);
  };
  v.part('weapon'); oct(-25, 15, -18, 22, 12, 31, WOOD); oct(-25, 15, -18, 22, 12, 12, WOOD_D);
  for (const z of [15, 26]) oct(-26, 14, -17, 23, z, z + 1, BAND);
  v.box(-23, 17, 32, -20, 20, 33, BAND);
  v.box(-22, 23, 20, -21, 23, 21, GOLD_D).box(-22, 14, 20, -21, 14, 21, GOLD_D).box(-26, 18, 20, -26, 19, 21, GOLD_D).box(-17, 18, 20, -17, 19, 21, GOLD_D);
  if (elite) {
    // Elite heavy gilded war-mace: dense iron-gold stud rings & gilded crown cap (keeps y=14..23 slam floor exact!)
    for (const z of [13, 18, 23, 29]) {
      v.box(-22, 23, z, -21, 23, z, GOLD).box(-22, 14, z, -21, 14, z, GOLD)
        .box(-26, 18, z, -26, 19, z, GOLD).box(-17, 18, z, -17, 19, z, GOLD);
    }
    oct(-25, 15, -18, 22, 31, 31, GOLD);
    v.box(-23, 17, 32, -20, 20, 33, GOLD).box(-22, 18, 33, -21, 19, 33, GLOW, 1);
  }
  return v;
}

// ------------------------------------------------------------------ 符水道士: a yellow Taoist robe with a broad black collar, a peach-wood sword, talismans
function taoist(elite: boolean): V {
  const v = fine(), ROBE = 0xc89a38, ROBE_D = 0xa47a24, BLACK = 0x1e1a1c, PEACH = 0xc0705a, PEACH_D = 0x9a5040, PAPER = 0xf2d466, INK = 0xc02818, TRIM = elite ? GOLD : BLACK;
  skel(v, { hip: 20, spine: 24, chest: 30, neck: 38, head: 40, jaw: [44, 2], hat: 54, cape: [36, -6], sh: [11, 38, 1], fore: 30, hand: 22,
    weapon: [-11, 19, 1], offhand: [11, 19, 1], leg: 4, knee: 10 });
  v.bone('robe1', 'hips', 0, 21, 0).bone('robe2', 'robe1', 0, 14, 0).bone('robe3', 'robe2', 0, 6, 0)
    .bone('gourd', 'hips', 4, 21, -8).bone('pendL', 'hips', -2, 21, 6).bone('pendR', 'hips', -6, 21, 6)
    .bone('swTassel', 'weapon', -11.5, 17, -6);
  // Graceful articulated 3-tier A-line flared yellow Taoist robe (robe1 -> robe2 -> robe3)
  cbox2(v, 'robe3', -12, 0, -10, 11, 5, 9, ROBE, 3); cbox2(v, 'robe3', -12, 0, -10, 11, 2, 9, TRIM, 3); cbox2(v, 'robe3', -12, 3, -10, 11, 3, 9, ROBE_D, 3);
  cbox2(v, 'robe2', -10, 6, -8, 9, 13, 7, ROBE, 2); cbox2(v, 'robe2', -10, 6, -8, 9, 6, 7, ROBE_D, 2);
  cbox2(v, 'robe1', -8, 14, -6, 7, 20, 5, ROBE, 2); cbox2(v, 'hips', -8, 21, -6, 7, 21, 5, ROBE, 2); cbox2(v, 'hips', -9, 22, -7, 8, 23, 6, BLACK, 2);
  for (const [L, s] of SIDES) { const [a, b] = MX(s, 2, 5); B(v, 'foot' + L, a, 0, 2, b, 0, 8, INNER).box(a, 1, 2, b, 2, 8, BLACK).box(a, 1, 8, b, 2, 8, BLACK); }
  cbox2(v, 'spine', -7, 24, -6, 6, 29, 5, ROBE, 2); cbox2(v, 'chest', -8, 30, -6, 7, 36, 5, ROBE, 2); cbox2(v, 'chest', -6, 37, -5, 5, 37, 4, 0xdcb04c, 2);
  B(v, 'neck', -2, 38, -2, 1, 39, 1, SKIN); B(v, 'neck', -2, 38, -2, 1, 38, 1, SKIN_D);
  // the broad black collar: round the neck on the shoulders, the pale inner collar at the throat, the band straight down the front
  B(v, 'chest', -4, 37, -4, 3, 37, 3, TRIM).box(-4, 36, 4, 1, 37, 5, INNER).box(2, 30, 5, 4, 37, 5, TRIM).box(2, 37, 4, 4, 37, 5, TRIM);
  B(v, 'spine', 2, 24, 5, 4, 29, 5, TRIM); B(v, 'hips', 2, 21, 5, 4, 21, 5, TRIM); B(v, 'robe1', 2, 14, 5, 4, 20, 5, TRIM);
  // 符水: a water gourd tied to the sash at the back (articulated on gourd bone), a red stopper
  B(v, 'gourd', 2, 12, -11, 6, 16, -7, 0x9a6a2a).box(3, 17, -10, 5, 17, -8, 0x7a5020).box(3, 18, -10, 5, 20, -8, 0x9a6a2a).box(4, 21, -9, 4, 21, -9, 0xc8302a)
    .box(4, 21, -7, 4, 22, -7, 0xc8302a).box(2, 12, -11, 6, 12, -7, 0x7a5020);
  // two articulated talismans hanging from the sash (pendR / pendL), one cell proud of the robe
  for (const [x, pn] of [[-7, 'pendR'], [-3, 'pendL']] as const) B(v, pn, x, 12, 6, x + 2, 21, 6, PAPER, elite ? 1 : 0).box(x + 1, 13, 6, x + 1, 19, 6, INK);
  // arms: chamfered sloped Taoist sleeves + bell-flared cuffs + vertical drapery folds on robe
  for (const x of [-6, -2, 1, 5]) { B(v, 'robe3', x, 3, 9, x, 5, 9, ROBE_D); B(v, 'robe2', x, 7, 7, x, 13, 7, ROBE_D); B(v, 'robe1', x, 15, 5, x, 20, 5, ROBE_D); }
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 8, 13), [wa, wb] = MX(s, 8, 16);
    sculptLimb(v, 'arm' + L, a, 30, -2, b, 37, 3, ROBE, { colL: 0xdcb04c, colD: ROBE_D, taperSide: s });
    cbox2(v, 'fore' + L, a, 27, -3, b, 29, 4, ROBE, 1);
    cbox2(v, 'fore' + L, wa, 22, -4, wb, 26, 5, ROBE, 2);
    cbox2(v, 'fore' + L, wa, 22, -4, wb, 23, 5, TRIM, 2);
  }
  // the fists: the right round the sword's grip, the left pinching a talisman in front of it
  B(v, 'handR', -13, 17, -1, -11, 21, 2, SKIN).box(-13, 17, -1, -13, 20, 2, SKIN_D).box(-12, 18, -1, -11, 19, 2, null);
  B(v, 'handL', 10, 17, -1, 12, 21, 2, SKIN).box(12, 17, -1, 12, 20, 2, SKIN_D);
  B(v, 'offhand', 11, 13, 3, 11, 21, 5, PAPER, elite ? 1 : 0).box(11, 14, 4, 11, 19, 4, INK);
  // lean Liu-Bai-spec sculpted scholar head + 3D ears + tapered chin + moustache and long goatee
  sculptHead(v, { y0: 40, y1: 53, w: 6, F: 5, zBack: -6, skin: SKIN, skinD: SKIN_D, style: 'scholar', earY: 44 });
  hair(v, { y: 44, back: -3, side: 4, front: 1 });
  face(v, { F: 5, eyes: [2, 3], eyeY: 44, brows: [2, 4], browY: 46, nose: [-1, 0], noseY: [43, 44], mouth: [-1, 0, 41] });
  B(v, 'jaw', -2, 39, 4, 1, 39, 6, HAIR).box(-2, 40, 6, 1, 40, 6, HAIR)
    .box(-2, 34, 6, 1, 38, 6, HAIR).box(-1, 32, 6, 0, 33, 6, HAIR);
  turban(v, { x0: -6, x1: 5, z0: -6, z1: 5, yb: 50, yt: 53, tails: TAILS(elite), glow: elite });
  // a black crown on the topknot, a gold pin through it; ELITE gets towering gilded lotus Daoist crown + sweeping black-gold crane cloak!
  B(v, 'head', -2, 56, -2, 1, 60, 1, BLACK).box(-2, 61, -2, 1, 61, 1, 0x363238).box(-5, 59, 0, 4, 59, 0, GOLD).box(-5, 59, 0, -5, 59, 0, 0xf6dc7a).box(4, 59, 0, 4, 59, 0, 0xf6dc7a);
  if (elite) {
    cbox2(v, 'head', -4, 56, -4, 3, 62, 3, BLACK, 1);
    B(v, 'head', -4, 57, 3, 3, 57, 3, GOLD).box(-3, 63, -3, 2, 65, 2, GOLD).box(-2, 66, -2, 1, 67, 1, GLOW, 1);
    B(v, 'head', -7, 60, 0, 6, 60, 0, GOLD).box(-7, 60, 0, -7, 60, 0, GLOW, 1).box(6, 60, 0, 6, 60, 0, GLOW, 1);
    sculptDrapedCape(v, { partTop: 'cape', yTop: 36, yBot: 10, wTop: 8, wBot: 10, zBack: -7, col: BLACK, colD: 0x100e10, colL: 0x322c34, trim: GOLD });
  }
  // the peach-wood sword: a dark grip, a red tassel on swTassel under the pommel, a guard, the wooden blade (elite: gilded glowing ritual sword!)
  B(v, 'weapon', -12, 18, -4, -11, 19, 3, 0x3a2418).box(-12, 17, -5, -11, 20, -5, elite ? GOLD : PEACH_D);
  B(v, 'swTassel', -12, 13, -6, -11, 16, -6, 0xc8302a);
  B(v, 'weapon', -12, 16, 4, -11, 21, 4, elite ? GOLD : PEACH_D);
  B(v, 'weapon', -12, 17, 5, -12, 19, elite ? 28 : 25, elite ? GOLD_D : PEACH).box(-12, 18, 5, -12, 18, elite ? 28 : 25, elite ? GLOW : PEACH_D, elite ? 1 : 0).box(-12, 18, elite ? 29 : 26, -12, 18, elite ? 30 : 27, elite ? GOLD : PEACH);
  return v;
}

// ------------------------------------------------------------------ 猎犬: a lean hound with a yellow cloth tied at the throat
function hound(elite: boolean): V {
  const v = fine(), F = 0x5a4c3e, FD2 = 0x483c30, FL = 0x9a8a70, FD = 0x2a2018, CL = elite ? GLOW : Y, CL_D = elite ? GLOW_D : Y_D, g = elite ? 1 : 0;
  v.bone('hips', 'root', 0, 18, -10).bone('chest', 'hips', 0, 18, 4).bone('neck', 'chest', 0, 24, 12).bone('head', 'neck', 0, 26, 16).bone('jaw', 'head', 0, 24, 24)
    .bone('legFL', 'chest', 4, 16, 8).bone('legFR', 'chest', -4, 16, 8).bone('legBL', 'hips', 4, 16, -14).bone('legBR', 'hips', -4, 16, -14).bone('tail', 'hips', 0, 22, -22).bone('tail2', 'tail', 0, 26, -24);
  // a lean body: the deep chest (its back's long edges chamfered, a pale brisket underneath at the front), a tucked-up loin; a darker
  // saddle along the back
  const back = (part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    cbox(v, part, x0, y0, z0, x1, y1 - 1, z1, F); cbox(v, part, x0 + 1, y1, z0, x1 - 1, y1, z1, F);
    v.paint(q => (q.y >= y1 - 1 ? FD2 : null), part);
  };
  back('chest', -6, 14, -4, 5, 25, 13); B(v, 'chest', -3, 14, 5, 2, 17, 13, FL);
  back('hips', -4, 16, -22, 3, 23, -3); B(v, 'hips', -3, 16, -20, 2, 16, -6, FL);
  // the neck reaching forward to the head, the cloth tied round it (a knot and a short end hanging at the throat; elite: glowing,
  // gold at the ends)
  cbox(v, 'neck', -4, 20, 10, 3, 29, 19, F);
  B(v, 'neck', -5, 22, 9, 4, 25, 20, CL, g).box(-5, 22, 9, 4, 22, 20, CL_D, g).box(-2, 17, 20, 1, 21, 20, CL, g).box(-2, 17, 20, 1, 17, 20, CL_D, g);
  if (elite) {
    // Elite war-hound: spiked iron neck collar & armored saddle plates + blazing golden dorsal mane!
    B(v, 'neck', -5, 23, 20, -5, 24, 20, GOLD).box(4, 23, 20, 4, 24, 20, GOLD);
    B(v, 'chest', -7, 21, -2, 6, 26, 11, 0x343842).box(-7, 21, -2, 6, 21, 11, GOLD);
    B(v, 'chest', -2, 26, -3, 1, 28, 12, GLOW, 1);
    B(v, 'hips', -1, 24, -20, 0, 25, -4, GLOW, 1);
  }
  // the head: skull, a long pale muzzle with a dark nose and a bare tooth row, amber eyes, pricked ears with dark tips; the lower jaw
  back('head', -4, 26, 14, 3, 33, 25);
  B(v, 'head', -2, 25, 26, 1, 29, 33, FL).box(-2, 28, 32, 1, 29, 33, FD).box(-2, 25, 32, 1, 25, 33, 0xe8e0d0).box(-2, 30, 26, 1, 30, 28, F);
  v.part('head').symBox(2, 30, 25, 2, 31, 25, elite ? GLOW : 0xd8a040, elite ? 1 : 0).symBox(2, 34, 16, 3, 39, 18, F).symBox(2, 38, 16, 3, 39, 18, elite ? GOLD : FD);
  B(v, 'jaw', -2, 22, 22, 1, 24, 32, FL).box(-2, 22, 22, 1, 22, 32, F);
  // legs: a muscled upper leg, a thin lower leg, a dark paw a cell wider and longer
  for (const [n, s, z] of [['legFL', 1, 4], ['legFR', -1, 4], ['legBL', 1, -18], ['legBR', -1, -18]] as Array<[string, number, number]>) {
    const [a, b] = MX(s, 2, 4), [la, lb] = MX(s, 2, 3);
    B(v, n, a, 10, z - 1, b, 17, z + 3, F).box(la, 2, z, lb, 9, z + 2, F).box(a, 0, z, b, 1, z + 4, FD);
  }
  // the tail: up from the croup, then curled forward over the back, its tip pale
  B(v, 'tail', -1, 20, -25, 0, 27, -23, F);
  B(v, 'tail2', -1, 28, -25, 0, 30, -16, F).box(-1, 28, -18, 0, 30, -16, FL);
  return v;
}

// ------------------------------------------------------------------ 黄巾渠帅 · 石雷（严格对齐 chulei.png：明黄道袍、深褐交领、左胸红底黄雷符、赤红浓须、面部旋纹、三层盘结高黄巾与背后环首红链）
// 图鉴可分别取原始模型和上一版形体。实战与默认图鉴共用当前版本。
export function buildShiLei(original = false, previous = false): V {
  const v = fine(), IRON = 0x474c58, IRON_L = 0x6c7280, IRON_D = 0x30343e;
  const YR = 0xe8b62c, YR_L = 0xf8d458, YR_D = 0xb48418, COLLAR = 0x4a2a1c, COLLAR_D = 0x2e1810;
  const BELT = 0x4a2a1c, BOOT = 0x2a2020, BOOT_L = 0x3e3030, TROU = 0x2a2628;
  const SK_B = 0xe07e58, SK_BD = 0xb45436, BD = 0xb83c22, BD_D = 0x7c2414, TAL_R = 0xc82c22, TAL_Y = 0xf8d448;
  skel(v, { hip: 20, spine: 26, chest: 36, neck: 46, head: 48, jaw: [52, 4], hat: 64, cape: [44, -8], sh: [21, 46, 1], fore: 34, hand: 24,
    weapon: [-21, 21, 1], offhand: [21, 21, 1], leg: 7, knee: 10 });
  if (original) {
  // Barefoot thunder shaman (赤脚站在无头神像断颈上): skin feet & ankles below rolled dark trouser cuffs!
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 2, 10), [sa, sb] = MX(s, 3, 9), f = 'foot' + L;
    cbox2(v, f, sa, 0, -3, sb, 1, 6, SK_BD, 1);
    cbox2(v, f, sa, 2, -3, sb, 3, 5, SK_B, 1);
    B(v, f, sa, 0, 6, sb, 1, 6, SK_B);
    cbox2(v, 'shin' + L, sa, 4, -3, sb, 6, 4, SK_B, 1);
    cbox2(v, 'shin' + L, sa, 7, -3, sb, 9, 4, TROU, 1);
    B(v, 'shin' + L, sa, 7, -3, sb, 7, 4, BOOT_L);
    cbox2(v, 'leg' + L, a, 10, -4, b, 19, 5, TROU, 2);
  }
  sculptSkirtHalves(v, {
    hip: 20, yBot: 10, xOutTop: 12, xOutBot: 14, z0: -6, z1: 7,
    base: YR, dark: YR_D, light: YR_L, trim: COLLAR, hipOverlap: true,
  });
  // hips in bright yellow robe + layered dark brown waist sash, hollow 3D gold buckle & hanging cloth streamer
  cbox2(v, 'hips', -13, 20, -7, 12, 23, 6, YR, 2);
  layeredBelt(v, 'hips', -14, 13, 24, -8, 7, {
    sash: BELT, sashD: COLLAR_D, strap: COLLAR, buckle: GOLD, buckleHole: COLLAR_D,
    tailX: 4, tailY0: 14, tailC: BELT, r: 2,
  });
  cbox2(v, 'spine', -13, 26, -8, 12, 35, 7, YR, 2); cbox2(v, 'chest', -16, 36, -8, 15, 44, 7, YR, 2); cbox2(v, 'chest', -13, 45, -7, 12, 45, 6, YR_L, 2);
  // 宽阔深褐交领斜襟（高度对齐 chulei.png：黄外襟包深褐里领，自颈侧斜落至胸腹）
  for (let i = 0; i < 11; i++) {
    const yy = 45 - i;
    B(v, yy >= 36 ? 'chest' : 'spine', -7 + i, yy, 7, -4 + i, yy, 8, COLLAR);
    B(v, yy >= 36 ? 'chest' : 'spine', -8 + i, yy, 7, -8 + i, yy, 8, YR_L);
  }
  B(v, 'chest', -6, 44, 6, 5, 45, 7, COLLAR).box(-5, 44, 7, 4, 45, 7, COLLAR_D);
  B(v, 'chest', -4, 42, 7, 3, 44, 7, SK_B).box(-4, 42, 7, 3, 42, 7, SK_BD);
  // 左胸醒目红底黄雷符（chulei.png 标志特征！）
  B(v, 'chest', 5, 33, 8, 11, 41, 8, TAL_R);
  B(v, 'chest', 5, 33, 8, 11, 33, 8, COLLAR_D).box(5, 41, 8, 11, 41, 8, COLLAR_D).box(5, 33, 8, 5, 41, 8, COLLAR_D).box(11, 33, 8, 11, 41, 8, COLLAR_D);
  B(v, 'chest', 8, 39, 8, 9, 40, 8, TAL_Y).box(7, 37, 8, 8, 38, 8, TAL_Y).box(8, 35, 8, 9, 36, 8, TAL_Y).box(7, 34, 8, 8, 34, 8, TAL_Y);
  // 背后斜背铜环杖柄与赤红铁环垂链（对齐 chulei.png 左肩后方）
  B(v, 'chest', 5, 34, -9, 7, 47, -8, 0x5c3a1e).box(7, 47, -9, 10, 52, -8, 0x7c5426).box(8, 49, -9, 9, 50, -8, null);
  B(v, 'chest', 9, 37, -9, 10, 46, -9, TAL_R).box(9, 44, -9, 9, 44, -9, TAL_Y).box(9, 41, -9, 9, 41, -9, TAL_Y).box(9, 38, -9, 9, 38, -9, TAL_Y);
  B(v, 'neck', -4, 46, -2, 3, 47, 1, SK_B); B(v, 'neck', -4, 46, -2, 3, 46, 1, SK_BD);
  // arms: Liu-Bai-spec chamfered curved yellow war-robe sleeves + layered draped shoulder cap + banded bracers + contoured hands (replaces giant rectangular brick arms!)
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 16, 24), [fa, fb] = MX(s, 17, 23);
    sculptLimb(v, 'arm' + L, a, 34, -4, b, 45, 5, YR, { colL: YR_L, colD: YR_D, taperSide: s, r: 2 });
    sculptPauldron(v, 'arm' + L, s, 16, 25, 38, 45, -5, 6, { base: YR, dark: YR_D, light: YR_L, trim: COLLAR, lace: YR_D });
    sculptLimb(v, 'fore' + L, fa, 28, -4, fb, 33, 4, YR, { colD: YR_D, r: 2 });
    cbox2(v, 'fore' + L, fa, 24, -4, fb, 27, 4, COLLAR, 1);
    B(v, 'fore' + L, fa + 1, 25, -4, fb - 1, 25, 4, COLLAR_D).box(fa + 1, 27, -4, fb - 1, 27, 4, IRON_L);
  }
  sculptHand(v, 'handL', 1, 18, 23, 18, 23, -2, 3, SK_B, SK_BD);
  sculptHand(v, 'handR', -1, -24, -19, 18, 23, -2, 3, SK_B, SK_BD, { x0: -22, x1: -21, y0: 20, y1: 21 });
  // Liu-Bai-spec sculpted 14-wide burly warlord head (replaces 16-wide pancake!) + 3D ears + cheek spiral tattoo + reddish-copper full beard
  sculptHead(v, { y0: 48, y1: 63, w: 7, F: 6, zBack: -7, skin: SK_B, skinD: SK_BD, style: 'burly', earY: 53 });
  hair(v, { y: 52, back: -4, side: 5, front: 2, skin: SK_B });
  v.paint(q => (q.y <= 53 && q.y >= 48 && (q.x <= -5 || q.x >= 4) && q.z >= 0 ? BD : null), 'head');
  face(v, { F: 6, eyes: [2, 3], eyeY: 53, brows: [2, 5], browY: 55, nose: [-1, 0], noseY: [51, 53], noseC: SK_BD });
  // 脸颊黑色旋纹刺青（chulei.png 特征）
  B(v, 'head', 3, 51, 6, 4, 52, 6, EYE).box(4, 50, 6, 4, 50, 6, EYE);
  B(v, 'jaw', -5, 46, 5, 4, 47, 7, BD).box(-5, 48, 7, 4, 48, 7, BD).box(-4, 42, 7, 3, 45, 8, BD).box(-3, 39, 7, 2, 41, 8, BD_D).box(-2, 38, 7, 1, 38, 7, BD_D);
  // 高耸三层盘结黄巾冠（对齐 chulei.png 标志性塔状缠头黄巾＋后飘双黄带，紧贴精雕头型）
  turban(v, { x0: -7, x1: 6, z0: -7, z1: 6, yb: 60, yt: 63, tails: [[8, 8, 8], [8, 8, 6]], glow: false });
  cbox2(v, 'hat', -6, 64, -6, 5, 66, 5, YR, 2);
  cbox2(v, 'hat', -6, 64, -6, 5, 64, 5, YR_D, 2);
  cbox2(v, 'hat', -4, 67, -4, 3, 69, 3, YR, 2);
  cbox2(v, 'hat', -4, 67, -4, 3, 67, 3, YR_D, 2);
  cbox2(v, 'hat', -3, 70, -3, 2, 71, 2, YR_L, 1);
  } else {
    for (const [name, x] of [['scA', -2], ['scB', 2]] as const) {
      v.bone(name+'1', 'head', x, 60, -12).bone(name+'2', name+'1', x, 52, -12).bone(name+'3', name+'2', x, 44, -12);
    }
    sculptShiLei(v,previous);
    sculptHand(v, 'handL', 1, 18, 23, 18, 23, -2, 3, SK_B, SK_BD);
    sculptHand(v, 'handR', -1, -24, -19, 18, 23, -2, 3, SK_B, SK_BD, { x0: -22, x1: -21, y0: 20, y1: 21 });
    v.part('handL').box(17,20,1,18,22,3,SK_BD).box(17,20,2,17,21,3,SK_B)
      .box(19,19,4,21,20,4,SK_B).box(19,18,3,21,18,4,SK_BD).box(19,22,3,21,22,3,0xec9b65);
    v.part('handR').box(-20,22,2,-18,23,3,SK_B).box(-20,18,2,-19,18,3,SK_BD)
      .box(-23,19,4,-22,21,4,SK_B).box(-23,18,3,-22,18,4,SK_BD);
  }
  // 28a: 铜头单耳戟（深木长杆 + 红缨 + 重铜箍 + 上头直铜矛尖 + 仅单侧 -X 弯月戈刃，无对称十字尖）
  const BRZ_D = 0x865a28, BRZ = 0xc8903e, BRZ_L = 0xecc46a, BRZ_E = 0xffe6a0;
  B(v, 'weapon', -22, 20, -18, -21, 21, 43, 0x3a2418).box(-23, 19, -19, -20, 22, -19, BRZ_D);
  B(v, 'weapon', -23, 18, 34, -20, 23, 38, 0xb82a22).box(-23, 18, 34, -20, 18, 38, 0x8a1e18);
  // 重青铜戟箍
  B(v, 'weapon', -23, 19, 39, -20, 22, 45, BRZ_D).box(-23, 20, 41, -20, 21, 44, BRZ);
  // 上头直矛尖（青铜主体 + 亮铜刃口）
  B(v, 'weapon', -22, 19, 46, -21, 22, 54, BRZ).box(-22, 19, 46, -22, 19, 54, BRZ_L).box(-22, 22, 46, -22, 22, 54, BRZ_L)
    .box(-22, 20, 55, -21, 21, 59, BRZ_E);
  // 单侧 -X 弯月戈刃（横平竖直大块，上挑月钩 + 下垂胡须，+X 侧留空绝不对称）
  B(v, 'weapon', -31, 20, 41, -24, 21, 44, BRZ).box(-31, 20, 41, -24, 21, 41, BRZ_L)
    .box(-34, 20, 43, -31, 21, 47, BRZ_L).box(-34, 20, 48, -33, 21, 50, BRZ_E)
    .box(-31, 20, 39, -29, 21, 40, BRZ_D);
  return v;
}

/** The same jar sits in the thrower's hand, in his basket, and on the flight path. */
export function clayJar(v: V, part: string, x: number, y: number, z: number) {
  cbox(v, part, x - 4, y - 3, z - 4, x + 3, y + 2, z + 3, 0x9e5335);
  cbox(v, part, x - 3, y - 4, z - 3, x + 2, y - 4, z + 2, 0x603a2d);
  cbox(v, part, x - 3, y + 3, z - 3, x + 2, y + 3, z + 2, 0xb87950);
  B(v, part, x - 2, y + 4, z - 2, x + 1, y + 4, z + 1, 0x63392c);
  B(v, part, x - 2, y + 5, z - 2, x + 1, y + 5, z + 1, 0xa89972);
}

function farmhand(sickle: boolean): V {
  const v = fine();
  const coat = sickle ? 0x415b54 : 0x774638;
  const cuff = sickle ? 0x2a3d38 : 0x4d302b;
  skel(v, { hip: 20, spine: 24, chest: 30, neck: 38, head: 40, jaw: [44, 4], hat: 54, cape: [36, -6], sh: [12, 38, 0], fore: 30, hand: 22,
    weapon: [-12, 20, 0], offhand: [12, 20, 0], leg: 5, knee: 10 });
  sandalLegs(v, { x0: 2, x1: 7, z0: -3, z1: 3, knee: 10, hip: 20, trou: 0x3c3632, wrap: true, toe: 5 });
  sculptSkirtHalves(v, {
    hip: 20, yBot: 15, xOutTop: 8, xOutBot: 9, z0: -5, z1: 5,
    base: coat, dark: cuff, trim: cuff, hipOverlap: true,
  });
  for (const [side, sign] of SIDES) {
    const [a, b] = MX(sign, 10, 15), [u, w] = MX(sign, 11, 14);
    sculptLimb(v, 'arm' + side, a, 30, -3, b, 37, 2, coat, { colD: cuff, taperSide: sign });
    sculptLimb(v, 'fore' + side, u, 22, -2, w, 29, 1, SKIN, { r: 1 });
    B(v, 'fore' + side, u, 22, -2, w, 24, 1, LINEN_D);
    B(v, 'hand' + side, u, 18, -2, w, 21, 1, SKIN_D);
  }
  cbox2(v, 'hips', -9, 20, -6, 8, 23, 5, 0x48382a, 2);
  cbox2(v, 'spine', -7, 24, -5, 6, 29, 4, coat, 2);
  cbox2(v, 'chest', -10, 30, -5, 9, 36, 4, coat, 2); cbox2(v, 'chest', -8, 37, -4, 7, 37, 3, sickle ? 0x56746b : 0x925a48, 2);
  B(v, 'chest', -5, 36, 4, 1, 37, 4, INNER).box(1, 30, 4, 3, 36, 4, cuff);
  B(v, 'neck', -2, 38, -2, 1, 39, 1, SKIN); B(v, 'neck', -2, 38, -2, 1, 38, 1, SKIN_D);
  sculptHead(v, { y0: 40, y1: 53, w: 6, F: 5, zBack: -6, skin: SKIN, skinD: SKIN_D, style: 'heroic', earY: 44 });
  hair(v, { y: 43, back: -3, side: 5, front: 2 });
  face(v, { F: 5, eyes: [2, 3], eyeY: 44, brows: [2, 4], browY: 46, nose: [-1, 0], noseY: [42, 44], mouth: [-2, 1, 41] });
  turban(v, { x0: -6, x1: 5, z0: -6, z1: 5, yb: 50, yt: 53, tails: sickle ? [[8, 6], [5, 5]] : [[5, 4], [5, 4]], glow: false });

  if (sickle) {
    // A long-handled grain sickle. The broad hook reads from above, with one bevel on its inside edge.
    B(v, 'chest', -10, 33, -5, -5, 37, 5, 0x635445).box(-10, 33, -5, -5, 33, 5, 0x3f382d);
    B(v, 'weapon', -13, 19, -8, -12, 20, 32, 0x593b2a).box(-14, 18, -1, -11, 21, 5, 0x534937);
    B(v, 'weapon', -14, 18, 29, -11, 21, 32, 0x494c4e);
    B(v, 'weapon', -12, 20, 32, 0, 20, 38, 0xbfc5c6)
      .box(1, 20, 29, 4, 20, 37, 0xbfc5c6).box(4, 20, 25, 5, 20, 32, 0xd7dedb)
      .box(-10, 20, 32, 0, 20, 32, 0xe2e6df).box(1, 20, 29, 3, 20, 30, 0xe2e6df);
  } else {
    // A wicker pannier, two spare jars visible above the rim and broad shoulder straps.
    cbox(v, 'chest', -8, 23, -16, 7, 37, -6, 0x6b5032);
    B(v, 'chest', -8, 26, -16, 7, 27, -16, 0xa58955).box(-8, 31, -16, 7, 32, -16, 0xa58955)
      .box(-8, 36, -16, 7, 37, -16, 0xad8e58);
    for (const x of [-7, 4]) B(v, 'chest', x, 30, 5, x + 2, 37, 5, 0xa1865f).box(x, 37, -6, x + 2, 37, 5, 0xa1865f);
    clayJar(v, 'chest', -4, 38, -11); clayJar(v, 'chest', 4, 37, -11);
    v.bone('jar', 'weapon', -12, 20, 6);
    clayJar(v, 'jar', -12, 20, 6);
  }
  return v;
}

const def = (base: ModelDef) => {
  const d = dressSouth(base);
  if (!ROSTER.some(x => x.id === d.id)) ROSTER.push(d);
  return d;
};
/** tip = the weapon's reach along its joint, in the model's own (fine) cells */
export const HJ_DEFS = {
  blade: def({ id: 'hj_blade', name: '黄巾刀手', group: '普通', role: '刀手', line: '', kind: 'biped', attack: 'swing', tip: 30, build: () => soldier(false, false) }),
  blade_e: def({ id: 'hj_blade_e', name: '黄巾刀手', group: '精英', role: '刀手', line: '', kind: 'biped', attack: 'swing', tip: 30, build: () => soldier(true, false) }),
  archer: def({ id: 'hj_archer', name: '黄巾弓手', group: '普通', role: '弓手', line: '', kind: 'biped', attack: 'shoot', bowL: true, build: () => soldier(false, true) }),
  archer_e: def({ id: 'hj_archer_e', name: '黄巾弓手', group: '精英', role: '弓手', line: '', kind: 'biped', attack: 'shoot', bowL: true, build: () => soldier(true, true) }),
  brute: def({ id: 'hj_brute', name: '黄巾力士', group: '普通', role: '力士', line: '', kind: 'biped', attack: 'slam', tip: 32, build: () => brute(false) }),
  brute_e: def({ id: 'hj_brute_e', name: '黄巾力士', group: '精英', role: '力士', line: '', kind: 'biped', attack: 'slam', tip: 32, build: () => brute(true) }),
  taoist: def({ id: 'hj_taoist', name: '符水道士', group: '普通', role: '道士', line: '', kind: 'biped', attack: 'cast', tip: 26, build: () => taoist(false) }),
  taoist_e: def({ id: 'hj_taoist_e', name: '符水道士', group: '精英', role: '道士', line: '', kind: 'biped', attack: 'cast', tip: 26, build: () => taoist(true) }),
  mob: def({ id: 'hj_mob', name: '流民', group: '普通', role: '流民', line: '', kind: 'biped', attack: 'swing', tip: 28, build: () => mob(0) }),
  mob_b: def({ id: 'hj_mob_b', name: '流民', group: '普通', role: '流民', line: '', kind: 'biped', attack: 'swing', tip: 34, build: () => mob(1) }),
  hound: def({ id: 'hj_hound', name: '猎犬', group: '普通', role: '野兽', line: '', kind: 'quad', attack: 'bite', build: () => hound(false) }),
  hound_e: def({ id: 'hj_hound_e', name: '猎犬', group: '精英', role: '野兽', line: '', kind: 'quad', attack: 'bite', build: () => hound(true) }),
  boss: def({ id: 'hj_boss', name: '黄巾渠帅', group: '首领', role: '渠帅', line: '', kind: 'biped', attack: 'swing', tip: 56, scale: 1.08, build: () => buildShiLei() }),
  sickle: def({ id: 'hj_sickle', name: '黄巾镰手', group: '普通', role: '镰手', line: '', kind: 'biped', attack: 'swing', tip: 37, build: () => farmhand(true) }),
  jar: def({ id: 'hj_jar', name: '黄巾掷罐手', group: '普通', role: '掷罐手', line: '', kind: 'biped', attack: 'swing', tip: 6, build: () => farmhand(false) }),
};
