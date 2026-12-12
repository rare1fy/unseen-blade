// 据点五人（docs/STORY.md §6，外貌卡 7–11）：杜五、鬼针孙媪、冯铁臂、卢昭、韩越，和杜五的灰驴。
// act-22 起用细格子：一格 3.5 厘米（场景格的一半，场景一格 = 人 2×2×2 格），人约 54～59 格高。骨骼名字、父子关系和关节位置都是
// 7 厘米版的 × 2（米数一样），所以待机动作（POSE_HOOKS）照旧；部件也和原来一一对应（一个部件一个网格、一次 draw call）。
// 细格子的用法照细白发女（heroineFine.ts）：小臂、手、小腿比 × 2 再细一格，手小；刀、针、飘带、布尾一格薄；脸干净，女性平脸不出鼻子、
// 鼻下不压阴影，男性鼻子凸一格。多出来的精度只给认人的细节：杜五的发束、汗巾和缺两指的左手；孙媪的低髻、白翳左眼、银针和药葫芦；
// 冯铁臂右腕断口上绑着套筒焊死的方锤、围裙、伤疤；卢昭的黑氅、绯红深衣、步摇（克制）；韩越的四尺汉剑、暗红抹额、血斑、削平的散发。
// 待机（POSE_HOOKS）：杜五坐不住（搓手、挠头、东张西望、换脚、点脚尖）；孙媪不动，只微微晃，隔一阵举针看；冯铁臂一锤一锤慢慢
// 打（锤落迸火星）；卢昭端着看竹简，隔一阵抬眼；韩越坐在石阶最下一级（座高 0.35 米），拄着插在地上的剑，隔一阵举葫芦喝一口。
// 美术铁律：横平竖直的大块，2～3 档颜色，不撒随机点，不走斜线台阶（只在角上、下巴、尖上切一格）。
import * as THREE from 'three';
import { duwuDetail, sunaoDetail, fengDetail, luzhaoDetail, hanyueDetail, merchantDetail, donkeyDetail } from './peopleDetail';
import { CELL, rbox } from '../bestiary/kit';
import { ROSTER, type ModelDef } from '../bestiary/models';
import { POSE_HOOKS } from '../bestiary/poseHooks';
import { rot, mov, type Bone } from '../actors/rig';
import { ACTIVE_TALK, matchesActiveSpeaker } from '../look/actorFace';
import { VoxChar, type Col } from '../look/voxkit';
import { fxSparks } from '../fx/fx';
import { sculptHead, armBracer, sculptLimb, sculptBootLegs, sculptSkirtHalves, sculptDrapedCape, MX, SIDES } from './foes/fine_kit';

// ------------------------------------------------------------------ shared bits
type V = VoxChar;
/** a fine figure: cells half a scene cell (3.5 cm), so a scene block is exactly 2×2×2 of them */
const fine = () => new VoxChar(CELL / 2);
/** a box in one part */
const B = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null) => v.part(part).box(x0, y0, z0, x1, y1, z1, c);
/** a box with its four vertical edges cut one cell in (and its top ring too, when top): a softer mass */
const R = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, top = false) => { v.part(part); rbox(v, x0, y0, z0, x1, y1, z1, c, 1, top); };
/** a box with vertical corners chamfered by r cells (clean rounded sculptural form, zero stair-steps) */
function C2(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, r = 2) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - z0, z1 - z);
    if (ex + ez < r) continue;
    for (let y = y0; y <= y1; y++) v.set(x, y, z, c);
  }
}
/** a box on the left limb (part + 'L') and its mirror (cell x ↔ −1 − x) on the right (part + 'R') */
const LR = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null) => {
  B(v, part + 'L', x0, y0, z0, x1, y1, z1, c); B(v, part + 'R', -1 - x1, y0, z0, -1 - x0, y1, z1, c);
};
/** a box and its mirror, both in one part */
const S = (v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null) => {
  B(v, part, x0, y0, z0, x1, y1, z1, c); B(v, part, -1 - x1, y0, z0, -1 - x0, y1, z1, c);
};
/** a band one cell proud round the column x0..x1 × z0..z1, rows y0..y1, its outer corners cut and the column's own (chamfered) corners
 *  filled: a belt, a headband, a ridge round a sleeve */
function ring(v: V, part: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, c: Col) {
  v.part(part);
  for (let y = y0; y <= y1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) {
    const ox = x < x0 || x > x1, oz = z < z0 || z > z1;
    if (ox && oz) continue;
    if (ox || oz || ((x === x0 || x === x1) && (z === z0 || z === z1))) v.set(x, y, z, c);
  }
}
/** a slab facing ±z with its four corners cut k cells square: a round thing seen face on (the wok) */
function slab(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, k: number) {
  B(v, part, x0, y0, z0, x1, y1, z1, c);
  for (const [xa, xb] of [[x0, x0 + k - 1], [x1 - k + 1, x1]]) for (const [ya, yb] of [[y0, y0 + k - 1], [y1 - k + 1, y1]]) B(v, part, xa, ya, z0, xb, yb, z1, null);
}
/** the cast's biped joints in fine cells: each one the 7 cm model's × 2 (so the poses move the same metres). back: the torso's depth */
interface Rig { hip: number; spine: number; chest: number; neck: number; head: number; hat: number; ax: number; az?: number; sh: number; elbow: number; wrist: number; grip: number; lx: number; knee: number; back: number }
function rig(v: V, r: Rig) {
  const az = r.az ?? 0;
  v.bone('hips', 'root', 0, r.hip, 0).bone('spine', 'hips', 0, r.spine, 0).bone('chest', 'spine', 0, r.chest, 0)
    .bone('neck', 'chest', 0, r.neck, 0).bone('head', 'neck', 0, r.head, 0).bone('jaw', 'head', 0, r.head + 4, 2).bone('hat', 'head', 0, r.hat, 0)
    .bone('cape', 'chest', 0, r.neck - 2, -r.back);
  for (const [s, L] of [[1, 'L'], [-1, 'R']] as const) {
    const x = s * r.ax;
    v.bone('sh' + L, 'chest', x, r.sh, az).bone('arm' + L, 'sh' + L, x, r.sh, az).bone('fore' + L, 'arm' + L, x, r.elbow, az).bone('hand' + L, 'fore' + L, x, r.wrist, az);
  }
  v.bone('weapon', 'handR', -r.ax, r.grip, az).bone('offhand', 'handL', r.ax, r.grip, az);
  for (const [s, L] of [[1, 'L'], [-1, 'R']] as const) v.bone('leg' + L, 'hips', s * r.lx, r.hip, 0).bone('shin' + L, 'leg' + L, s * r.lx, r.knee, 0).bone('foot' + L, 'shin' + L, s * r.lx, 4, 0);
}
/** move every cell of the parts `from` into part `into` (a part that never moves on its own needn't be its own mesh) */
function fuse(v: V, into: string, ...from: string[]) { for (const c of v.cells.values()) if (from.includes(c.part)) c.part = into; }
/** the usual merge for a figure that stands still: neck into chest, jaw / hat into head, the hands into the forearms (keepOffhand preserves toggleable hideout props!) */
function fuseStill(v: V, keepOffhand = false) {
  fuse(v, 'chest', 'spine', 'neck');
  fuse(v, 'head', 'jaw', 'hat');
  fuse(v, 'foreL', ...(keepOffhand ? ['handL'] : ['handL', 'offhand']));
  fuse(v, 'foreR', 'handR');
}
/** the slim cast's hands: small (3 wide, 4 tall, 3 deep), a thumb forward on the inner side, the outer side a shade darker */
function hands(v: V, y0: number, skin: Col, shade: Col) {
  LR(v, 'hand', 6, y0, -2, 8, y0 + 3, 0, skin); LR(v, 'hand', 8, y0, -2, 8, y0 + 2, 0, shade); LR(v, 'hand', 6, y0 + 2, 1, 6, y0 + 3, 1, skin);
}

// motion helpers
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** a window over a cycle position x: rises over [a, a + e], holds, falls over [b − e, b] */
const win = (x: number, a: number, b: number, e = 0.4) => ss(a, a + e, x) * (1 - ss(b - e, b, x));

// ================================================================== 杜五（赶车伙夫）
// 照立绘 duwu.png 重构：二十二岁，圆润微暖的脸，斜八字眉、亮眼、下巴正中一小撮深棕胡茬、露耳；层叠灰褐布包头巾，头顶露出束起的深棕发髻，
// 左耳后垂布结与双带；暖土橙补丁交领短褐配深棕宽领缘与米白内领、左肩厚叠米白汗巾；背后编织棕竹背篓（口内嵌黑铁炒锅），腰插剁骨菜刀、
// 右胯挂麻绳；左手缺两指；双腿保留分节骨骼（走路/蹲下自然弯折）。
function buildDuwu(): V {
  const v = fine();
  const C = {
    SKIN: 0xe69f66, SKIN_D: 0xbf7a48, JK: 0xa8642e, JK_D: 0x703e1d, JK_L: 0xc27a3e, LAPEL: 0x7e4624,
    PATCH: 0x864728, PATCH_D: 0x5c2e18, TROU: 0x5c5042, TROU_L: 0x7a6c5a, STRAW: 0xc8a45c, STRAW_D: 0x8e7038,
    WRAP: 0x9b8a7e, WRAP_D: 0x6f5f55, WRAP_L: 0xb8a89a, HAIR: 0x3b2a22, HAIR_L: 0x5c4234, STUB: 0x4b382e, MOUTH: 0x7a422e,
    LINEN: 0xede2cf, TOWEL: 0xebe2d2, TOWEL_D: 0xbdb09c, BASKET: 0x9e6334, BASKET_D: 0x6b3e1c, BASKET_L: 0xc28046,
    WOK: 0x2a2a30, WOK_L: 0x4e4e58, ROPE: 0xa48050, ROPE_D: 0x725232, BLADE: 0xaeb4bc, HAFT: 0x5c3e26, EYE: 0x241816,
  };
  rig(v, { hip: 20, spine: 24, chest: 30, neck: 36, head: 40, hat: 54, ax: 8, sh: 36, elbow: 28, wrist: 20, grip: 18, lx: 4, knee: 10, back: 4 });
  // ---------------------------------------------------------------- legs: chamfered rolled trousers, bare shins, contoured straw sandals + flared chamfered short jacket skirt with hip overlap
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 2, 5), [sa, sb] = MX(s, 3, 5);
    C2(v, 'leg' + L, a, 10, -2, b, 19, 1, C.TROU, 1);
    C2(v, 'shin' + L, a, 8, -2, b, 9, 1, C.TROU_L, 1);
    B(v, 'shin' + L, sa, 4, -2, sb, 7, 0, C.SKIN);
    C2(v, 'foot' + L, a, 0, -2, b, 0, 4, C.STRAW_D, 1);
    C2(v, 'foot' + L, a, 1, -2, b, 1, 4, C.SKIN, 1);
    C2(v, 'foot' + L, a, 2, -2, b, 2, 2, C.SKIN, 1);
    B(v, 'foot' + L, sa, 3, -2, sb, 3, 0, C.SKIN);
    B(v, 'foot' + L, a, 1, -2, b, 2, -2, C.STRAW); B(v, 'foot' + L, a, 1, 0, b, 2, 0, C.STRAW);
  }
  sculptSkirtHalves(v, {
    hip: 20, yBot: 14, xOutTop: 6, xOutBot: 7, z0: -4, z1: 3,
    base: C.JK, dark: C.JK_D, light: C.JK_L, trim: C.JK_D, hipOverlap: true,
  });
  C2(v, 'hips', -6, 20, -4, 5, 23, 3, C.JK, 2);
  B(v, 'legR', -6, 16, 3, -4, 18, 3, C.PATCH);
  C2(v, 'spine', -6, 24, -4, 5, 29, 3, C.JK, 2); v.paint(c => (c.y <= 25 ? C.ROPE : null), 'spine');
  B(v, 'spine', -4, 24, 4, -3, 25, 4, C.ROPE_D); B(v, 'hips', -4, 20, 4, -4, 23, 4, C.ROPE); B(v, 'hips', -3, 21, 4, -3, 23, 4, C.ROPE);
  C2(v, 'chest', -7, 30, -4, 6, 35, 3, C.JK, 2); C2(v, 'chest', -5, 36, -3, 4, 36, 2, C.JK_L, 2);
  B(v, 'neck', -2, 36, -2, 1, 39, 1, C.SKIN); B(v, 'neck', -2, 36, -2, 1, 36, 1, C.SKIN_D);
  // Crisp pale-cream inner collar & rich brown crossed lapel matching duwu.png
  B(v, 'chest', -2, 34, 3, 1, 36, 3, C.LINEN); B(v, 'chest', -2, 36, 2, 1, 36, 2, C.LINEN);
  B(v, 'chest', -3, 32, 3, -2, 35, 3, C.LAPEL); B(v, 'chest', 1, 30, 3, 3, 35, 3, C.LAPEL);
  B(v, 'spine', -1, 26, 3, 1, 29, 3, C.LAPEL); B(v, 'chest', -1, 30, 3, 0, 33, 3, C.LAPEL);
  // Crisp square shoulder patch on right shoulder (portrait)
  B(v, 'chest', -7, 33, 0, -5, 35, 3, C.PATCH); B(v, 'chest', -7, 33, 3, -5, 33, 3, C.PATCH_D);
  // ---------------------------------------------------------------- arms: chamfered sloped rolled sleeves with crisp patches, bare forearms, 3-fingered left hand
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 6, 9);
    sculptLimb(v, 'arm' + L, a, 28, -2, b, 35, 1, C.JK, { colL: C.JK_L, colD: C.JK_D, taperSide: s, r: 1 });
  }
  B(v, 'armR', -10, 31, -1, -10, 33, 1, C.PATCH); B(v, 'armL', 7, 29, 1, 9, 31, 1, C.PATCH); B(v, 'armL', 7, 29, 1, 9, 29, 1, C.PATCH_D);
  LR(v, 'fore', 6, 26, -2, 9, 27, 1, C.JK_L); LR(v, 'fore', 6, 20, -2, 8, 25, 0, C.SKIN);
  hands(v, 16, C.SKIN, C.SKIN_D);
  B(v, 'handL', 6, 16, -2, 8, 17, -2, null);
  // Prominent thick folded off-white sweat towel draped over left shoulder (duwu.png signature!)
  C2(v, 'chest', 2, 35, -5, 6, 37, 4, C.TOWEL, 1);
  B(v, 'chest', 2, 26, 4, 6, 36, 4, C.TOWEL); B(v, 'chest', 5, 27, 4, 6, 35, 4, C.TOWEL_D);
  B(v, 'chest', 2, 26, 4, 6, 26, 4, C.TOWEL_D); B(v, 'chest', 2, 31, -5, 6, 35, -5, C.TOWEL_D);
  // ---------------------------------------------------------------- woven brown wicker back-basket (duwu.png!) with black iron wok nested on its back
  C2(v, 'chest', -7, 22, -10, 7, 36, -5, C.BASKET, 2);
  // Horizontal woven reed bands & thick woven top rim visible behind his left shoulder
  for (const y of [24, 28, 32]) B(v, 'chest', -7, y, -10, 7, y, -5, C.BASKET_D);
  C2(v, 'chest', -8, 35, -11, 8, 37, -5, C.BASKET_L, 2);
  B(v, 'chest', -6, 36, -9, 6, 37, -6, C.BASKET_D);
  // Black iron wok strapped snugly across the back face of the wicker basket
  slab(v, 'chest', -6, 23, -12, 5, 34, -11, C.WOK, 2); slab(v, 'chest', -3, 26, -13, 2, 31, -13, C.WOK_L, 1);
  // Rope coil at right hip & cleaver tucked into the belt in front
  B(v, 'hips', -8, 13, -10, -7, 20, -3, C.ROPE); B(v, 'hips', -8, 15, -8, -7, 18, -5, null);
  for (const y of [13, 20]) for (const z of [-10, -3]) B(v, 'hips', -8, y, z, -7, y, z, null);
  B(v, 'hips', -8, 13, -9, -7, 13, -4, C.ROPE_D);
  B(v, 'hips', 0, 15, 4, 3, 20, 4, C.BLADE); B(v, 'hips', 0, 15, 4, 3, 15, 4, 0xeef2f8); B(v, 'hips', 1, 21, 4, 2, 23, 4, C.HAFT); B(v, 'spine', 1, 24, 4, 2, 26, 4, C.HAFT);
  // ---------------------------------------------------------------- head: Liu-Bai-spec sculpted youthful tapered face + 3D ears, layered taupe headwrap, neat dark-brown topknot bun & left-ear tails
  sculptHead(v, { y0: 40, y1: 52, w: 6, F: 5, zBack: -5, skin: C.SKIN, skinD: C.SKIN_D, style: 'youth', earY: 43 });
  v.paint(({ y, z }) => z <= -3 && y >= 43 ? C.HAIR : undefined, 'head');
  S(v, 'head', 4, 46, 2, 5, 49, 4, C.HAIR);
  // Layered warm grey-taupe cloth headwrap (clean horizontal folds)
  C2(v, 'head', -7, 50, -6, 6, 53, 6, C.WRAP, 2);
  C2(v, 'head', -6, 54, -6, 5, 55, 5, C.WRAP_L, 2);
  B(v, 'head', -5, 51, 6, 4, 51, 6, C.WRAP_D); B(v, 'head', -5, 53, 6, 4, 53, 6, C.WRAP_L);
  // Topknot bun peeking out the top, bound with a cloth ring
  C2(v, 'head', -3, 56, -4, 2, 56, 1, C.WRAP_D, 1);
  C2(v, 'head', -3, 57, -4, 2, 60, 1, C.HAIR, 1);
  B(v, 'head', -1, 59, 0, 1, 60, 1, C.HAIR_L);
  // Cloth knot + twin hanging tails behind his left ear (duwu.png!)
  C2(v, 'head', 5, 48, -6, 7, 51, -3, C.WRAP, 1);
  B(v, 'head', 6, 42, -6, 7, 48, -5, C.WRAP_D); B(v, 'head', 7, 44, -4, 8, 48, -3, C.WRAP);
  // Worried/kind tilted brows, bright dark eyes, 1-cell nose, warm smile & tiny chin goatee tuft
  B(v, 'head', -4, 47, 5, -3, 47, 5, C.HAIR); B(v, 'head', -2, 48, 5, -1, 48, 5, C.HAIR);
  B(v, 'head', 1, 48, 5, 2, 48, 5, C.HAIR); B(v, 'head', 3, 47, 5, 4, 47, 5, C.HAIR);
  S(v, 'head', 1, 45, 5, 4, 46, 5, C.LINEN); S(v, 'head', 2, 45, 5, 3, 46, 5, C.EYE);
  B(v, 'head', -1, 44, 6, 0, 44, 6, C.SKIN); B(v, 'head', -1, 43, 5, 0, 43, 5, C.SKIN_D);
  B(v, 'head', -2, 42, 5, 1, 42, 5, C.MOUTH);
  B(v, 'head', -1, 40, 4, 0, 40, 4, C.STUB);
  duwuDetail(v);
  fuseStill(v);
  return v;
}

// ================================================================== 鬼针孙媪（暴室医婆）
// 照立绘 sunao.png 重构：六十二岁，瘦削高颧窄颌，女性平脸不出鼻子；严厉皱眉、右眼锐黑、左眼惨白盲翳、嘴角下撇；银白发丝后梳饱满低髻、
// 横插暖色骨簪；深暗枣红交领长衣配暖褐领缘，两节可动喇叭裙摆，腰悬药葫芦皮囊，右指银针、左执刮骨小刀。
function buildSunao(): V {
  const v = fine();
  const C = {
    SKIN: 0xd99b6c, SKIN_D: 0xad744c, WRINKLE: 0xba7d54, ROBE: 0x452228, ROBE_D: 0x2c151a, ROBE_L: 0x733c44, JACKET: 0x582c32, BINDING: 0x9b6644,
    HAIR: 0xc2b6bc, HAIR_D: 0x8d8088, HAIR_L: 0xe0d6d8, BONE: 0xdfa97a, BONE_D: 0xa6744e, BELT: 0x4a3020, BELT_L: 0x6a4a30,
    GOURD: 0xba7e36, GOURD_D: 0x855322, CORD: 0x742624, EYE: 0x281818, EYE_W: 0xebd4c0, BLIND: 0xe6dcd0, MOUTH: 0x6e4036,
    NEEDLE: 0xeef2f8, KNIFE: 0xa0a6b0, SHOE: 0x2a2224,
  };
  rig(v, { hip: 18, spine: 22, chest: 28, neck: 34, head: 37, hat: 50, ax: 8, sh: 34, elbow: 26, wrist: 18, grip: 16, lx: 4, knee: 10, back: 4 });
  v.bone('robe1', 'hips', 0, 19, 0).bone('robe2', 'robe1', 0, 10, 0);
  // ---------------------------------------------------------------- articulated 2-tier A-line flared plum-burgundy skirt with vertical drapery pleats
  C2(v, 'robe2', -8, 0, -6, 7, 1, 5, C.ROBE_D, 2); C2(v, 'robe2', -8, 2, -6, 7, 5, 5, C.ROBE, 2); C2(v, 'robe2', -7, 6, -5, 6, 9, 4, C.ROBE, 2);
  C2(v, 'robe1', -6, 10, -5, 5, 19, 4, C.JACKET, 2); C2(v, 'robe1', -6, 10, -5, 5, 10, 4, C.ROBE_D, 2);
  for (const x of [-4, 0, 3]) { B(v, 'robe2', x, 2, 5, x, 5, 5, C.ROBE_D); B(v, 'robe2', x, 6, 4, x, 9, 4, C.ROBE_D); B(v, 'robe1', x, 11, 4, x, 19, 4, C.ROBE_D); }
  C2(v, 'hips', -6, 20, -5, 5, 21, 4, C.JACKET, 2);
  B(v, 'robe1', -3, 11, 4, -2, 19, 4, C.ROBE_L); B(v, 'hips', -3, 20, 4, -2, 21, 4, C.ROBE_L);
  S(v, 'robe2', 2, 0, 5, 4, 1, 5, C.SHOE);
  C2(v, 'spine', -5, 22, -4, 4, 27, 3, C.JACKET, 1);
  C2(v, 'spine', -6, 22, -4, 5, 23, 4, C.BELT, 1);
  C2(v, 'chest', -7, 28, -4, 6, 33, 3, C.JACKET, 2); C2(v, 'chest', -5, 34, -3, 4, 34, 2, C.ROBE_L, 2);
  B(v, 'neck', -2, 34, -2, 1, 36, 2, C.SKIN); B(v, 'neck', -2, 34, -2, 1, 34, 2, C.SKIN_D);
  // Clean warm russet-brown crossed V-lapel trim over deep plum-burgundy robe (sunao.png!)
  B(v, 'chest', -1, 33, 3, 0, 34, 3, C.SKIN);
  B(v, 'chest', -3, 32, 3, -2, 34, 3, C.BINDING); B(v, 'chest', 1, 32, 3, 2, 34, 3, C.BINDING);
  B(v, 'chest', -2, 30, 3, -1, 31, 3, C.BINDING); B(v, 'chest', 0, 28, 3, 1, 31, 3, C.BINDING);
  B(v, 'spine', 1, 24, 3, 2, 27, 3, C.BINDING); B(v, 'chest', -3, 29, 3, -2, 29, 3, C.ROBE_D);
  // ---------------------------------------------------------------- leather pouch & medicine gourds on red cords
  B(v, 'hips', -8, 12, -6, -7, 19, -3, C.BELT_L); B(v, 'hips', -8, 18, -6, -7, 19, -3, C.BELT); B(v, 'hips', -7, 20, -4, -7, 21, -4, C.BELT);
  const gourd = (x: number, w: number, y: number, small: boolean) => {
    const x1 = x + w - 1, m0 = x + (w > 2 ? 1 : 0), m1 = x1 - (w > 2 ? 1 : 0);
    B(v, 'hips', x, y, 5, x1, y + (small ? 2 : 3), small ? 6 : 7, C.GOURD); B(v, 'hips', x, y, 5, x1, y, small ? 6 : 7, C.GOURD_D);
    B(v, 'hips', m0, y + (small ? 2 : 3), small ? 6 : 7, m1, y + (small ? 2 : 3), small ? 6 : 7, 0xd4964c);
    const t = y + (small ? 3 : 4);
    B(v, 'hips', m0, t, 5, m1, t, 6, C.GOURD_D); if (!small) B(v, 'hips', m0, t + 1, 5, m1, t + 2, 6, C.GOURD);
    B(v, 'hips', m0, t + (small ? 1 : 3), 5, m0, 23, 5, C.CORD);
  };
  gourd(-6, 4, 15, false); gourd(-1, 2, 17, true); gourd(3, 4, 14, false);
  // ---------------------------------------------------------------- chamfered sloped narrow sleeves with russet cuff trim, small bony hands, silver needles & bone knife
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 6, 9);
    sculptLimb(v, 'arm' + L, a, 26, -2, b, 33, 1, C.JACKET, { colL: C.ROBE_L, colD: C.ROBE_D, taperSide: s, r: 1 });
  }
  LR(v, 'fore', 6, 18, -2, 8, 25, 0, C.JACKET); LR(v, 'fore', 6, 18, -2, 8, 19, 0, C.BINDING); LR(v, 'fore', 6, 18, -2, 8, 18, 0, C.ROBE_D);
  hands(v, 14, C.SKIN, C.SKIN_D);
  B(v, 'weapon', -8, 14, 1, -8, 14, 4, C.NEEDLE); B(v, 'weapon', -8, 16, 1, -8, 16, 6, C.NEEDLE);
  B(v, 'offhand', 7, 15, 1, 7, 16, 1, C.BELT); B(v, 'offhand', 7, 15, 2, 7, 16, 5, C.KNIFE); B(v, 'offhand', 7, 16, 5, 7, 16, 5, null);
  // ---------------------------------------------------------------- strictly flat female face (ZERO nose!), Liu-Bai-spec sculpted gaunt high-cheekbone elder head + 3D ears, swept silver hair & low bun + bone pin
  sculptHead(v, { y0: 37, y1: 49, w: 5, F: 5, zBack: -5, skin: C.SKIN, skinD: C.SKIN_D, style: 'elder', earY: 41 });
  // Swept silver-white streaked hair (smooth rounded crown + clean silver highlight bands)
  C2(v, 'head', -6, 46, -6, 5, 50, 4, C.HAIR, 2);
  C2(v, 'head', -5, 51, -6, 4, 52, 3, C.HAIR_L, 2);
  B(v, 'head', -6, 45, -5, -5, 49, 4, C.HAIR); B(v, 'head', 4, 45, -5, 5, 49, 4, C.HAIR);
  B(v, 'head', -4, 48, 5, 3, 49, 5, C.HAIR); B(v, 'head', -2, 49, 5, 1, 49, 5, C.HAIR_L);
  S(v, 'head', 5, 48, -4, 5, 48, 2, C.HAIR_L); S(v, 'head', 5, 46, -5, 5, 46, -1, C.HAIR_D);
  // Full round low nape bun + horizontal warm bone hairpin extending cleanly past the bun
  C2(v, 'head', -5, 40, -6, 4, 45, -3, C.HAIR_D, 2);
  C2(v, 'head', -4, 39, -9, 3, 45, -5, C.HAIR, 2);
  B(v, 'head', -3, 44, -8, 2, 44, -6, C.HAIR_L); B(v, 'head', -3, 40, -9, 2, 40, -8, C.HAIR_D);
  B(v, 'head', -7, 42, -7, 7, 42, -7, C.BONE); B(v, 'head', -7, 42, -7, -6, 42, -7, C.BONE_D);
  // Stern angled brows, dark right eye, milky-white blind left eye, subtle frown (ZERO nose!)
  B(v, 'head', -4, 45, 5, -2, 45, 5, C.HAIR_D); B(v, 'head', 1, 45, 5, 3, 45, 5, C.HAIR_D);
  B(v, 'head', -4, 43, 5, -2, 43, 5, C.EYE_W); B(v, 'head', -3, 43, 5, -3, 43, 5, C.EYE);
  B(v, 'head', 1, 43, 5, 3, 43, 5, C.BLIND);
  S(v, 'head', 3, 41, 5, 4, 41, 5, C.WRINKLE);
  B(v, 'head', -2, 39, 5, 1, 39, 5, C.MOUTH);
  sunaoDetail(v);
  splitShoes(v);
  fuseStill(v); fuse(v, 'foreR', 'weapon');
  return v;
}

// ================================================================== 冯铁臂（独腕老匠）
// 照立绘 fengtiebi.png 重构：五十岁，魁梧如铁塔；灰白头发后梳成高丸子发髻、深棕布带缠扎并垂双带于脑后；浓黑粗眉、左颊斜疤、满口修整灰白络腮胡；
// 穿土褐粗麻短袖交领工衣（领口露米白中衣、双袖卷起系米白布圈与深棕绳结），外罩深棕厚牛皮铁匠围裙（宽皮肩带+方形金属扣）；
// 保留右小臂熟铁套筒焊死方锤与左手火钳夹红热刀坯，保证 FENG_STRIKE 砸砧火星完全一致。
/** where his strike lands, in his own frame (metres: x to his left, up, forward): the anvil is built under it (hideout.ts) */
export const FENG_STRIKE = { x: -0.49, y: 0.7, z: 0.665 };
function buildFeng(): V {
  const v = fine();
  const C = {
    SKIN: 0xd9925c, SKIN_D: 0xad6e40, SCAR: 0x9e5e3c,
    HAIR: 0xa89f9a, HAIR_L: 0xc8c0ba, HAIR_D: 0x78706c,
    BEARD: 0x9e9792, BEARD_L: 0xc4bdb8, BEARD_D: 0x6f6864, BROW: 0x241a18, TIE: 0x543624, TIE_D: 0x382216,
    TUNIC: 0xb08358, TUNIC_D: 0x825c3a, TUNIC_L: 0xc99c70, LINEN: 0xdfcdb2, LINEN_D: 0xb59f80,
    APRON: 0x452d28, APRON_D: 0x2c1b18, APRON_L: 0x5e4038, CLASP: 0x8a6446, CLASP_D: 0x261816,
    TROU: 0x5c4c3c, TROU_D: 0x403428, SHOE: 0x26201c, IRON: 0x42444c, IRON_L: 0x6c707c, IRON_D: 0x282a30,
    HOT: 0xff7a30, HOT_L: 0xffb058, EYE: 0x1a1210,
  };
  rig(v, { hip: 22, spine: 26, chest: 34, neck: 42, head: 44, hat: 58, ax: 13, az: 1, sh: 42, elbow: 32, wrist: 24, grip: 22, lx: 5, knee: 12, back: 6 });
  // ---------------------------------------------------------------- coarse hemp trousers & contoured heavy smith boots
  sculptBootLegs(v, {
    x0: 2, x1: 7, z0: -2, z1: 3, knee: 12, hip: 22, toe: 5,
    trou: C.TROU, boot: C.SHOE, bootD: 0x161210, bootL: C.TROU_D,
  });
  // ---------------------------------------------------------------- warm tan coarse-hemp short-sleeved Han work tunic + crisp pale inner collar (fengtiebi.png!)
  C2(v, 'hips', -8, 22, -6, 7, 25, 5, C.TROU, 2);
  C2(v, 'spine', -8, 26, -6, 7, 33, 5, C.TUNIC, 2);
  C2(v, 'chest', -12, 34, -6, 11, 41, 5, C.TUNIC, 2);
  C2(v, 'chest', -10, 42, -5, 9, 42, 4, C.TUNIC_L, 2);
  B(v, 'neck', -4, 42, -4, 3, 43, 3, C.SKIN); B(v, 'neck', -4, 42, -4, 3, 42, 3, C.SKIN_D);
  // Pale-cream crossed inner collar at his throat
  B(v, 'chest', -4, 39, 5, 3, 41, 5, C.LINEN); B(v, 'chest', -3, 40, 5, 2, 41, 5, C.SKIN);
  B(v, 'chest', -4, 41, 4, 3, 41, 4, C.LINEN); B(v, 'chest', -2, 38, 5, 1, 39, 5, C.LINEN);
  B(v, 'chest', -1, 39, 5, 0, 39, 5, C.LINEN_D);
  // ---------------------------------------------------------------- deep dark-chocolate leather blacksmith apron with wide straps & square clasps (fengtiebi.png!)
  B(v, 'chest', -7, 34, 6, 6, 38, 6, C.APRON); B(v, 'chest', -7, 38, 6, 6, 38, 6, C.APRON_L);
  for (const x of [-7, 5]) {
    B(v, 'chest', x, 39, 6, x + 1, 42, 6, C.APRON);
    B(v, 'chest', x, 43, -7, x + 1, 43, 6, C.APRON);
    B(v, 'chest', x, 30, -7, x + 1, 42, -7, C.APRON);
    // Square metal/leather clasp at each bib corner
    B(v, 'chest', x, 37, 7, x + 1, 38, 7, C.CLASP); B(v, 'chest', x, 37, 7, x, 37, 7, C.CLASP_D);
  }
  B(v, 'spine', -8, 26, 6, 7, 33, 6, C.APRON);
  B(v, 'hips', -8, 22, 6, 7, 25, 6, C.APRON); B(v, 'hips', -8, 10, 4, 7, 21, 6, C.APRON); B(v, 'hips', -8, 10, 6, 7, 10, 6, C.APRON_L);
  B(v, 'spine', -8, 30, -7, 7, 31, -7, C.APRON); B(v, 'spine', -9, 30, -6, -9, 31, 5, C.APRON); B(v, 'spine', 8, 30, -6, 8, 31, 5, C.APRON);
  B(v, 'spine', -2, 29, -8, 1, 32, -8, C.APRON_D); B(v, 'spine', -2, 24, -8, -1, 28, -8, C.APRON_D); B(v, 'spine', 0, 25, -8, 1, 28, -8, C.APRON_D);
  // ---------------------------------------------------------------- chamfered hulking arms: tan short sleeves with pale rolled cuffs & brown ties; iron hammer prosthetic on right!
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 10, 15);
    sculptLimb(v, 'arm' + L, a, 34, -2, b, 41, 3, C.TUNIC, { colL: C.TUNIC_L, colD: C.TUNIC_D, taperSide: s });
    C2(v, 'arm' + L, a, 32, -2, b, 33, 3, C.LINEN, 1);
  }
  LR(v, 'arm', 15, 32, 0, 16, 33, 1, C.TIE); LR(v, 'arm', 15, 30, 0, 16, 31, 1, C.TIE_D);
  // Left bare muscular chamfered forearm + hand holding blacksmith tongs
  sculptLimb(v, 'foreL', 10, 24, -2, 14, 31, 2, C.SKIN, { colD: C.SKIN_D, r: 1 });
  B(v, 'handL', 11, 20, -2, 14, 23, 1, C.SKIN); B(v, 'handL', 11, 20, 1, 14, 21, 1, C.SKIN_D);
  // Right iron prosthetic sleeve + welded square forging hammer (exact strike coords preserved!)
  B(v, 'foreR', -16, 24, -2, -11, 31, 3, C.IRON);
  ring(v, 'foreR', -16, -11, -2, 3, 25, 25, C.IRON_L); ring(v, 'foreR', -16, -11, -2, 3, 30, 30, 0x7c808e);
  R(v, 'foreR', -18, 17, -4, -9, 22, 5, C.IRON_D);
  B(v, 'foreR', -17, 16, -3, -10, 16, 4, 0x828694); B(v, 'foreR', -17, 23, -3, -10, 23, 4, C.IRON_L);
  B(v, 'armR', -16, 34, 4, -11, 35, 4, C.APRON); B(v, 'armR', -16, 34, -3, -11, 35, -3, C.APRON); B(v, 'armR', -17, 34, -2, -17, 35, 3, C.APRON);
  // Tongs holding glowing red-hot blade blank (exact coords for FENG_STRIKE!)
  B(v, 'offhand', 12, 20, 2, 12, 20, 19, C.IRON); B(v, 'offhand', 12, 22, 2, 12, 22, 19, C.IRON); B(v, 'offhand', 12, 20, 14, 12, 22, 15, C.IRON_L);
  B(v, 'offhand', 12, 22, 9, 12, 22, 19, C.IRON_L);
  v.part('offhand').box(-14, 21, 18, 12, 21, 19, C.HOT, 1).box(-14, 21, 18, -5, 21, 19, C.HOT_L, 1);
  // ---------------------------------------------------------------- head: Liu-Bai-spec sculpted sturdy craftsman jaw + 3D ears, silver-grey swept hair + high tied topknot bun with brown hanging tails, bold dark brows, left cheek scar & full silver-grey beard!
  sculptHead(v, { y0: 44, y1: 57, w: 6, F: 5, zBack: -6, skin: C.SKIN, skinD: C.SKIN_D, style: 'burly', earY: 48 });
  // Swept-back silver-grey hair & prominent high rounded topknot bun bound with dark-brown cloth + two hanging back tails (fengtiebi.png!)
  v.paint(c => (c.y >= 55 ? C.HAIR : (c.z <= -3 && c.y >= 47) || ((c.x <= -5 || c.x >= 4) && c.y >= 51) ? C.HAIR_D : null), 'head');
  C2(v, 'head', -5, 58, -5, 4, 58, 4, C.HAIR_L, 2);
  C2(v, 'head', -3, 59, -4, 2, 60, 1, C.TIE, 1);
  C2(v, 'head', -3, 61, -4, 2, 63, 1, C.HAIR, 1); B(v, 'head', -2, 63, -3, 1, 63, 0, C.HAIR_L);
  // Two dark-brown hanging cloth tails fluttering down the back of his head
  B(v, 'head', -2, 51, -7, -1, 58, -6, C.TIE); B(v, 'head', 0, 49, -7, 1, 58, -6, C.TIE_D);
  // Neat full silver-grey moustache & sculpted full beard
  v.paint(c => ((c.x <= -5 || c.x >= 4) && c.y <= 48 && c.z >= -1) || (c.y <= 46 && c.z >= 2) ? C.BEARD : null, 'head');
  B(v, 'head', -5, 44, 6, 4, 46, 6, C.BEARD); B(v, 'head', -4, 46, 6, 3, 46, 6, C.BEARD_L);
  B(v, 'head', -4, 42, 4, 3, 43, 6, C.BEARD); B(v, 'head', -3, 41, 5, 2, 41, 6, C.BEARD_D);
  // Craftsman nose, steady dark eyes, bold dark eyebrows & subtle diagonal scar on left cheek
  B(v, 'head', -1, 47, 6, 0, 49, 6, C.SKIN); B(v, 'head', -1, 47, 6, 0, 47, 6, C.SKIN_D);
  B(v, 'head', -4, 50, 5, -3, 51, 5, C.EYE); B(v, 'head', 2, 50, 5, 3, 51, 5, C.EYE);
  B(v, 'head', -5, 52, 6, -2, 52, 6, C.BROW); B(v, 'head', 1, 52, 6, 4, 52, 6, C.BROW);
  B(v, 'head', 3, 48, 5, 3, 48, 5, 0xc27c50); B(v, 'head', 4, 47, 5, 4, 47, 5, 0xc27c50);
  fengDetail(v);
  fuseStill(v, true);
  return v;
}

// ================================================================== 卢昭（世家孤女）
// 照立绘 luzhao.png 重构：二十岁，清丽鹅蛋脸（女性平脸不出鼻子），右眼下暗红泪痣、精致小口；墨紫黑发中分带两侧极细1格垂鬓，后梳高云髻/堕马髻，
// 髻上斜插素金发簪，耳垂缀细长淡色耳坠；墨紫黑披氅裹双肩并在左胸以古金圆环扣住，内露深酒红交领曲裾深衣配素净米白内领；手展竹简舆图。
function buildLuzhao(): V {
  const v = fine();
  const C = {
    SKIN: 0xf6dac4, SKIN_D: 0xdcb49c, SKIN_MID: 0xebd0ba, SCAR: 0xdeb0a6,
    ROBE: 0x6b1e30, ROBE_D: 0x481220, ROBE_L: 0x8c2c42, LINEN: 0xf0e0c6, LINEN_D: 0xcab698,
    GOLD: 0xd8a66e, GOLD_D: 0x8c5e38, CLOAK: 0x2e1a28, CLOAK_L: 0x4a2c40, CLOAK_D: 0x1c1018,
    HAIR: 0x281624, HAIR_L: 0x3b2234, HAIR_D: 0x180e16, PIN: 0xe6be94, PIN_L: 0xf6dcc0,
    MOLE: 0x8a2832, LIP: 0x9e3842, EYE: 0x261820, BAMBOO: 0xc8a874, BAMBOO_D: 0x987a4e, CORD: 0x5c3824, IVORY: 0xf6f0e4,
  };
  rig(v, { hip: 22, spine: 26, chest: 30, neck: 36, head: 40, hat: 54, ax: 8, sh: 36, elbow: 28, wrist: 20, grip: 18, lx: 4, knee: 12, back: 4 });
  v.bone('clA1', 'chest', 0, 34, -7).bone('clA2', 'clA1', 0, 16, -9)
    .bone('robe1', 'hips', 0, 22, 0).bone('robe2', 'robe1', 0, 10, 0)
    .bone('scroll', 'chest', 0, 22, 4);
  // ---------------------------------------------------------------- articulated 2-tier A-line flared deep wine-crimson 曲裾 robe with vertical silk folds
  C2(v, 'robe2', -10, 0, -6, 9, 2, 5, C.ROBE_D, 3); C2(v, 'robe2', -10, 3, -6, 9, 5, 5, C.ROBE, 3); C2(v, 'robe2', -10, 4, -6, 9, 4, 5, C.GOLD_D, 3);
  C2(v, 'robe2', -8, 6, -5, 7, 9, 4, C.ROBE, 2);
  C2(v, 'robe1', -6, 10, -4, 5, 21, 3, C.ROBE, 2); C2(v, 'robe1', -6, 16, -4, 5, 17, 3, C.ROBE_D, 2); C2(v, 'robe1', -6, 18, -4, 5, 18, 3, C.GOLD_D, 2);
  for (const x of [-4, 0, 3]) { B(v, 'robe2', x, 6, 4, x, 9, 4, C.ROBE_D); B(v, 'robe1', x, 10, 3, x, 15, 3, C.ROBE_D); }
  C2(v, 'hips', -6, 22, -4, 5, 25, 3, C.ROBE, 2);
  C2(v, 'spine', -5, 26, -4, 4, 29, 3, C.ROBE, 1); v.paint(c => (c.y <= 27 ? C.ROBE_D : null), 'spine');
  C2(v, 'chest', -7, 30, -4, 6, 35, 3, C.ROBE, 2); C2(v, 'chest', -5, 36, -3, 4, 36, 2, C.CLOAK_L, 2);
  // Crisp clean cream-ivory crossed inner collar at throat (luzhao.png! Replaces harsh bright yellow bar)
  B(v, 'chest', -3, 34, 3, 2, 35, 3, C.LINEN); B(v, 'chest', -2, 35, 3, 1, 35, 3, C.SKIN);
  B(v, 'chest', -2, 33, 3, 1, 34, 3, C.LINEN); B(v, 'chest', 1, 31, 3, 2, 33, 3, C.LINEN); B(v, 'chest', 0, 32, 3, 0, 33, 3, C.LINEN_D);
  // Slender shaded swan neck matching Liu Bai proportions (+ subtle lore throat scar & tucked y=40 core without back-poke)
  C2(v, 'neck', -2, 36, -2, 1, 39, 1, C.SKIN_MID, 1);
  C2(v, 'neck', -2, 36, -2, 1, 36, 1, C.SKIN_D, 1);
  C2(v, 'neck', -2, 39, -2, 1, 39, 1, C.SKIN_D, 1);
  B(v, 'neck', -1, 38, 1, 0, 38, 1, C.SCAR);
  // ---------------------------------------------------------------- deep plum-black draped cloak clasped across the upper chest with antique-gold circular ring brooch (luzhao.png!)
  v.paint(c => ((c.x <= -5 || c.x >= 4) && c.y >= 32) || c.y >= 35 ? (c.y === 35 ? C.CLOAK_L : C.CLOAK) : null, 'chest');
  // Draped cloak fold crossing front chest to left-front circular ring brooch
  B(v, 'chest', -7, 29, 4, 3, 31, 4, C.CLOAK); B(v, 'chest', -7, 31, 4, 2, 31, 4, C.CLOAK_L);
  B(v, 'chest', 2, 29, 4, 4, 31, 4, C.GOLD); B(v, 'chest', 3, 30, 4, 3, 30, 4, C.CLOAK_D);
  S(v, 'hips', -11, 2, -5, -11, 15, 1, C.CLOAK); S(v, 'hips', -11, 16, -4, -11, 25, 1, C.CLOAK); S(v, 'spine', -11, 26, -4, -11, 29, 1, C.CLOAK);
  S(v, 'spine', -10, 26, -4, -7, 29, -3, C.CLOAK); S(v, 'hips', -10, 12, 1, -10, 21, 1, C.CLOAK_L);
  C2(v, 'chest', -5, 36, -5, 4, 38, -3, C.CLOAK_L, 1); B(v, 'chest', -4, 36, -5, 3, 36, -3, C.CLOAK);
  sculptDrapedCape(v, {
    partTop: 'clA1', partBot: 'clA2', yTop: 35, yMid: 15, yBot: 2,
    wTop: 9, wBot: 11, zBack: -5, col: C.CLOAK, colD: C.CLOAK_D, colL: C.CLOAK_L, trim: C.CLOAK_L,
  });
  // ---------------------------------------------------------------- chamfered sloped wide plum-black sleeves, wine-crimson inner cuff, small hands & bamboo map
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 6, 9);
    sculptLimb(v, 'arm' + L, a, 28, -2, b, 35, 1, C.CLOAK, { colL: C.CLOAK_L, colD: C.CLOAK_D, taperSide: s, r: 1 });
    sculptLimb(v, 'fore' + L, a, 22, -2, b, 27, 1, C.CLOAK, { r: 1 });
  }
  LR(v, 'fore', 6, 20, -2, 8, 21, 0, C.ROBE);
  hands(v, 16, C.SKIN, C.SKIN_D);
  B(v, 'foreL', 8, 17, 1, 8, 19, 1, C.IVORY); B(v, 'foreL', 8, 16, 1, 8, 16, 1, C.GOLD); B(v, 'foreL', 8, 20, 1, 8, 20, 1, C.GOLD_D);
  for (let x = -9; x <= 8; x++) B(v, 'scroll', x, 22, 4, x, 22, 13, ((x + 9) >> 1) & 1 ? C.BAMBOO_D : C.BAMBOO);
  B(v, 'scroll', -9, 22, 7, 8, 22, 7, C.CORD); B(v, 'scroll', -9, 22, 12, 8, 22, 12, C.CORD);
  S(v, 'scroll', -11, 22, 4, -10, 23, 13, C.BAMBOO_D);
  // ---------------------------------------------------------------- Liu-Bai-grade youthful porcelain oval/melon-seed head (8 -> 8 -> 6 -> 4 -> 2 smooth jawline, natural center-parted Han bangs framing the forehead, dainty skin ears + refined gold/ivory drop earrings, sleek wisps, high-back chignon + hairpin)
  // 1) Back & crown plum-black hair mass (silky low-contrast highlights, rounded dome)
  C2(v, 'head', -4, 41, -5, 3, 41, -3, C.HAIR_D, 1);
  for (const y of [42, 43, 44]) C2(v, 'head', -5, y, -6, 4, y, -3, C.HAIR, 2);
  C2(v, 'head', -5, 45, -6, 4, 48, 4, C.HAIR, 2);
  C2(v, 'head', -6, 49, -6, 5, 51, 5, C.HAIR, 2);
  C2(v, 'head', -5, 52, -5, 4, 52, 4, C.HAIR, 2);
  C2(v, 'head', -4, 53, -4, 3, 53, 3, C.HAIR, 2);
  // Subtle curved silk sheen along swept-back crown (no blocky forehead highlight bars)
  B(v, 'head', -3, 52, 3, 2, 52, 4, C.HAIR_L);
  B(v, 'head', -1, 50, 5, 0, 51, 5, C.HAIR_D);

  // 2) Exact Liu-Bai-approved melon-seed porcelain face & jaw (8 -> 8 -> 6 -> 4 -> 2, flush z=5 front plane) + solid hidden cranial base over swan neck
  B(v, 'head', -1, 40, -1, 0, 40, 1, C.SKIN_D);
  B(v, 'head', -2, 41, -3, 1, 41, 0, C.SKIN_D);
  B(v, 'head', -1, 40, 2, 0, 40, 4, C.SKIN);
  B(v, 'head', -2, 41, 0, 1, 41, 5, C.SKIN);
  B(v, 'head', -3, 42, -2, 2, 42, 5, C.SKIN);
  B(v, 'head', -4, 43, -2, 3, 44, 5, C.SKIN);
  B(v, 'head', -4, 45, -2, 3, 47, 5, C.SKIN);
  // Natural Han curved hairline (luzhao.png: eliminates overly tall bald forehead! y=48 is 6-wide skin framed by curved temple bangs at x=-4/3; y=49 keeps a soft 4-wide center-parted arch)
  B(v, 'head', -3, 48, -2, 2, 48, 5, C.SKIN);
  B(v, 'head', -4, 48, 5, -4, 48, 5, C.HAIR);
  B(v, 'head', 3, 48, 5, 3, 48, 5, C.HAIR);
  B(v, 'head', -2, 49, 4, 1, 49, 5, C.SKIN);

  // 3) Slender 1-cell face-framing plum-black wisps tucked close along temples & cheeks (luzhao.png)
  B(v, 'head', -5, 41, 4, -5, 48, 4, C.HAIR);
  B(v, 'head', -5, 41, 4, -5, 42, 4, C.HAIR_D);
  B(v, 'head', 4, 41, 4, 4, 48, 4, C.HAIR);
  B(v, 'head', 4, 41, 4, 4, 42, 4, C.HAIR_D);

  // 4) Dainty tucked skin ears (z=-1) + crisp delicate antique-gold & pearl-ivory drop earring (compact, refined, never bulky)
  for (const ex of [-5, 4] as const) {
    B(v, 'head', ex, 43, -1, ex, 44, -1, C.SKIN);
    B(v, 'head', ex, 42, -1, ex, 42, -1, 0xd8a238);
    B(v, 'head', ex, 41, -1, ex, 41, -1, C.IVORY);
  }

  // 5) High-back sweeping double-tier chignon (云髻/堕马髻) + pale-gold hairpin angled out at upper back (luzhao.png)
  C2(v, 'head', -4, 46, -9, 4, 52, -6, C.HAIR, 2); B(v, 'head', -2, 52, -8, 2, 52, -7, C.HAIR_L);
  C2(v, 'head', -3, 53, -8, 3, 56, -5, C.HAIR, 1); B(v, 'head', -1, 55, -7, 1, 56, -6, C.HAIR_L);
  B(v, 'head', 3, 53, -8, 9, 53, -8, C.PIN); B(v, 'head', 8, 53, -8, 9, 54, -8, C.PIN_L);
  // Base voxel facial guides (replaced at runtime by crisp 4× pixel-art face + petite 3D micro-nose)
  B(v, 'head', -3, 47, 5, -2, 47, 5, C.HAIR_L); B(v, 'head', 1, 47, 5, 2, 47, 5, C.HAIR_L);
  B(v, 'head', -3, 45, 5, -3, 46, 5, C.EYE); B(v, 'head', 2, 45, 5, 2, 46, 5, C.EYE);
  B(v, 'head', -1, 42, 5, 0, 42, 5, C.LIP);
  luzhaoDetail(v);
  fuseStill(v);
  splitShoes(v);
  return v;
}

// ================================================================== 韩越（红衣剑客）
// 照立绘 huanyue.png 重构：二十四岁，剑眉朗目俊朗青年；乌黑长发高束丸子发髻、墨黑布抹额缠额束发并在脑后垂双黑带（tlA1）；
// 穿深绯红交领汉风劲装（米白内领、暗革斜挎剑带配青铜方扣、左肩后探出黑柄铜格汉剑鞘与剑柄），黑革护腕长靴；
// 仍保留石阶坐姿中右手所拄汉剑（weapon）与左手酒葫芦（offhand），待机喝一口动作完全贴合。
function buildHuanyue(): V {
  const v = fine();
  const C = {
    SKIN: 0xf0c69e, SKIN_D: 0xc29672,
    ROBE: 0x9c1e24, ROBE_D: 0x681218, ROBE_L: 0xba2c32, LINEN: 0xede0c4, LINEN_D: 0xc2b092,
    TROU: 0x2c2428, STRAP: 0x442a2c, STRAP_D: 0x2c1a1c, BELT: 0x382426, BUCKLE: 0xb8864c, BUCKLE_L: 0xd8a866,
    BOOT: 0x1e1b20, BRACER: 0x36282a,
    HAIR: 0x1e181e, HAIR_L: 0x382e36, BAND: 0x342a32, BAND_L: 0x4e404a, BAND_D: 0x221b20,
    EYE: 0x1e1416, MOUTH: 0x7c4a3c,
    BRONZE: 0xb8864c, EDGE: 0xe2e6ee, GUARD: 0x9c6e38, GRIP: 0x2a2024, TASSEL: 0x1a161c, GOURD: 0xc8963e, GOURD_D: 0x946426, CORD: 0x8a2a20,
  };
  rig(v, { hip: 22, spine: 26, chest: 32, neck: 38, head: 42, hat: 56, ax: 8, sh: 38, elbow: 30, wrist: 22, grip: 20, lx: 4, knee: 12, back: 4 });
  v.bone('tlA1', 'head', 0, 49, -8);
  // ---------------------------------------------------------------- dark martial trousers, flared chamfered crimson coat hem with hip overlap & contoured black boots
  sculptBootLegs(v, {
    x0: 2, x1: 5, z0: -2, z1: 2, knee: 12, hip: 22, toe: 5,
    trou: C.TROU, boot: C.BOOT, bootD: 0x100e12, bootL: 0x36323a,
  });
  sculptSkirtHalves(v, {
    hip: 22, yBot: 14, xOutTop: 6, xOutBot: 7, z0: -4, z1: 3,
    base: C.ROBE, dark: C.ROBE_D, light: C.ROBE_L, trim: C.ROBE_D, hipOverlap: true,
  });
  // ---------------------------------------------------------------- rich crimson-red Han martial robe + pale cream inner collar + leather baldric strap & bronze buckle (huanyue.png!)
  C2(v, 'hips', -6, 22, -4, 5, 25, 3, C.ROBE, 2);
  C2(v, 'spine', -5, 26, -4, 4, 31, 3, C.ROBE, 1); v.paint(c => (c.y <= 28 ? C.BELT : null), 'spine');
  B(v, 'spine', -2, 26, 4, 1, 28, 4, C.BUCKLE); B(v, 'spine', -1, 27, 4, 0, 27, 4, C.STRAP_D);
  B(v, 'hips', 2, 19, 4, 3, 25, 4, C.ROBE_L); B(v, 'hips', 2, 19, 4, 3, 19, 4, C.ROBE_D);
  C2(v, 'chest', -7, 32, -4, 6, 37, 3, C.ROBE, 2); C2(v, 'chest', -5, 38, -3, 4, 38, 2, C.ROBE_L, 2);
  B(v, 'neck', -2, 38, -2, 1, 41, 1, C.SKIN); B(v, 'neck', -2, 38, -2, 1, 38, 1, C.SKIN_D);
  // Crisp pale-cream crossed inner collar & shaded crimson outer lapel
  B(v, 'chest', -2, 35, 3, 1, 38, 3, C.LINEN); B(v, 'chest', -2, 38, 2, 1, 38, 2, C.LINEN);
  B(v, 'chest', -1, 37, 3, 0, 38, 3, C.SKIN); B(v, 'chest', 1, 34, 3, 2, 37, 3, C.LINEN_D);
  B(v, 'chest', -3, 32, 3, -2, 37, 3, C.ROBE_D); B(v, 'chest', 2, 32, 3, 2, 36, 3, C.ROBE_D);
  // Diagonal dark-brown leather baldric strap with antique-bronze rectangular buckle across chest (huanyue.png!)
  B(v, 'chest', 4, 36, 4, 5, 38, 4, C.STRAP); B(v, 'chest', 2, 34, 4, 4, 36, 4, C.STRAP);
  B(v, 'chest', 0, 32, 4, 2, 34, 4, C.STRAP); B(v, 'spine', -2, 29, 4, 0, 31, 4, C.STRAP);
  B(v, 'chest', 2, 34, 4, 4, 36, 4, C.BUCKLE); B(v, 'chest', 3, 35, 4, 3, 35, 4, C.STRAP_D);
  // Back Han sword scabbard & bronze-guarded hilt rising behind his left shoulder (huanyue.png!)
  B(v, 'chest', 2, 32, -5, 4, 39, -5, C.STRAP_D);
  B(v, 'chest', 4, 38, -6, 6, 40, -5, C.STRAP_D);
  B(v, 'chest', 3, 40, -6, 7, 41, -5, C.GUARD);
  B(v, 'chest', 5, 42, -6, 6, 46, -5, C.GRIP);
  B(v, 'chest', 5, 47, -6, 6, 48, -5, C.BUCKLE_L);
  // ---------------------------------------------------------------- chamfered sloped crimson sleeves, banded Liu-Bai-spec dark leather bracers, small hands
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 6, 9);
    sculptLimb(v, 'arm' + L, a, 30, -2, b, 37, 1, C.ROBE, { colL: C.ROBE_L, colD: C.ROBE_D, taperSide: s, r: 1 });
  }
  LR(v, 'fore', 6, 22, -2, 8, 29, 0, C.ROBE);
  armBracer(v, 'foreL', 6, 8, 22, 27, -2, 0, C.BRACER, C.BELT, C.BUCKLE);
  armBracer(v, 'foreR', -9, -7, 22, 27, -2, 0, C.BRACER, C.BELT, C.BUCKLE);
  hands(v, 18, C.SKIN, C.SKIN_D);
  // ---------------------------------------------------------------- handsome Liu-Bai-spec sculpted young swordsman head + 3D ears: high tied black topknot bun, charcoal-ink headband & dark hanging tails (huanyue.png!)
  sculptHead(v, { y0: 42, y1: 54, w: 6, F: 5, zBack: -6, skin: C.SKIN, skinD: C.SKIN_D, style: 'heroic', earY: 46 });
  // Black swept hair + high sculpted topknot bun bound with charcoal-ink cloth
  C2(v, 'head', -5, 55, -5, 4, 55, 4, C.HAIR, 2);
  v.paint(c => (c.y >= 52 || (c.z <= -3 && c.y >= 44) || ((c.x <= -5 || c.x >= 4) && c.y >= 47) ? C.HAIR : null), 'head');
  ring(v, 'head', -6, 5, -6, 5, 51, 52, C.BAND);
  B(v, 'head', -5, 52, 6, 4, 52, 6, C.BAND_L);
  // High topknot bun wrapped with charcoal cloth band
  C2(v, 'head', -3, 56, -4, 2, 57, 1, C.BAND, 1);
  C2(v, 'head', -3, 58, -4, 2, 60, 1, C.HAIR, 1); B(v, 'head', -1, 60, -2, 1, 60, 0, C.HAIR_L);
  // Back headband knot + twin dark charcoal hanging tails on tlA1
  B(v, 'head', -2, 49, -7, 1, 52, -7, C.BAND_D);
  B(v, 'tlA1', -2, 40, -8, -1, 50, -8, C.BAND); B(v, 'tlA1', 0, 38, -8, 1, 50, -8, C.BAND_D);
  // Sharp confident black sword-brows, focused heroic eyes, crisp 1-cell nose & composed half-smile
  B(v, 'head', -4, 49, 5, -2, 49, 5, C.HAIR); B(v, 'head', 1, 49, 5, 3, 49, 5, C.HAIR);
  B(v, 'head', -3, 46, 5, -3, 47, 5, C.EYE); B(v, 'head', 2, 46, 5, 2, 47, 5, C.EYE);
  B(v, 'head', -1, 45, 6, 0, 46, 6, C.SKIN); B(v, 'head', -1, 45, 6, 0, 45, 6, C.SKIN_D);
  B(v, 'head', -2, 43, 5, 1, 43, 5, C.MOUTH);
  // ---------------------------------------------------------------- grounded 四尺 Han sword in right hand + wine gourd in left hand
  B(v, 'weapon', -8, 19, -5, -8, 21, -4, C.BUCKLE); B(v, 'weapon', -8, 20, -3, -8, 20, 3, C.GRIP);
  B(v, 'weapon', -9, 18, 4, -6, 22, 4, C.GUARD);
  B(v, 'weapon', -8, 19, 5, -8, 21, 27, C.BRONZE); B(v, 'weapon', -8, 19, 5, -8, 19, 27, 0xf2f6fc); B(v, 'weapon', -8, 21, 5, -8, 21, 27, C.EDGE);
  B(v, 'weapon', -8, 20, 28, -8, 20, 29, 0xf2f6fc);
  B(v, 'weapon', -10, 20, -5, -9, 20, -5, C.TASSEL); B(v, 'weapon', -10, 20, -4, -10, 20, 1, C.TASSEL);
  B(v, 'offhand', 7, 17, -1, 7, 17, -1, C.CORD);
  B(v, 'offhand', 7, 14, -2, 8, 16, -1, C.GOURD); B(v, 'offhand', 7, 13, -2, 8, 13, -1, C.GOURD_D);
  B(v, 'offhand', 6, 9, -3, 9, 12, 0, C.GOURD); B(v, 'offhand', 7, 12, -2, 8, 12, 0, 0xe2b254); B(v, 'offhand', 6, 9, -3, 9, 9, 0, C.GOURD_D);
  hanyueDetail(v);
  fuseStill(v, true);
  return v;
}

// ================================================================== poses (bone angles and metres only: the same on the 7 cm and the fine figures)
type Bones = Record<string, Bone>;

/** 只将裙摆里已有的鞋尖交还脚骨，静态造型不变。 */
function splitShoes(v: V) {
  for (const c of v.cells.values()) {
    if (c.part === 'robe2' && c.y < 2 && c.z >= 5 && (c.c === 0x251b21 || c.c === 0x412732)) c.part = c.x > 0 ? 'footL' : 'footR';
  }
}

// 裙脚下的短步。脚尖从下摆里交替探出；孙媪俯身时收裙，鞋底仍在原处。
function skirtStep(b: Bones, phase: number, weight: number, gather: number, length: number) {
  const sway = Math.sin(phase) * weight;
  const lift = gather + weight * (0.012 + 0.012 * sway * sway);
  mov(b.hips, 0.018 * sway, -lift, 0);
  b.robe1.scale.y = 1 - (lift + 0.025 * weight) / length;
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const up = Math.max(0, -sign * Math.sin(phase)) ** 2 * weight;
    mov(b['foot'+side], 0, lift + 0.039 * up, sign * Math.cos(phase) * 0.14 * weight);
  }
}

// 反应有起、收，不把搓手、举针、喝酒的动作硬切到对白姿态。
const ATTENTION = new WeakMap<object, { t: number; active: boolean; start: number; w: number }>();
function attention(b: Bones, t: number, id: string) {
  const active = matchesActiveSpeaker(id, ACTIVE_TALK.who);
  let a = ATTENTION.get(b.head);
  if (!a || t < a.t || t - a.t > 0.5) {
    a = { t, active, start: t, w: +active };
    ATTENTION.set(b.head, a);
  }
  if (active && !a.active) a.start = t;
  a.active = active;
  a.w += (+active - a.w) * (1 - Math.exp((a.t - t) * (active ? 10 : 6)));
  a.t = t;
  const u = t - a.start;
  const beat = win(u, 0.09, 0.53, 0.21) - 0.35 * win(u, 0.42, 0.83, 0.19);
  return { focus: a.w, nod: a.w * (beat + (ACTIVE_TALK.typing ? 0.14 * Math.sin(u * 7) : 0)) };
}

/** asymmetric natural breath: slightly brisker inhale (42%), slower relaxed exhale (58%) */
function asymBreath(t: number, period: number) {
  const u = ((t / period) % 1 + 1) % 1;
  return u < 0.42 ? Math.sin((u / 0.42) * Math.PI * 0.5) ** 1.3 * 2 - 1 : Math.cos(((u - 0.42) / 0.58) * Math.PI);
}
interface NpcSpring { x: number; vx: number; z: number; vz: number; t: number }
const NPC_SPR = new WeakMap<object, NpcSpring>();
function stepNpcCloth(key: object, t: number, tx: number, tz: number, k = 32, d = 8.5): [number, number] {
  let s = NPC_SPR.get(key);
  if (!s || t < s.t || t - s.t > 0.5) { s = { x: tx, vx: 0, z: tz, vz: 0, t }; NPC_SPR.set(key, s); return [s.x, s.z]; }
  const dt = Math.min(0.05, t - s.t); s.t = t;
  if (dt > 0) {
    s.vx += ((tx - s.x) * k - s.vx * d) * dt; s.x += s.vx * dt;
    s.vz += ((tz - s.z) * k - s.vz * d) * dt; s.z += s.vz * dt;
  }
  return [s.x, s.z];
}

/** act-255: Grounded 2-bone analytic leg IK walk matching foe_motion.ts (56% planted stance duty cycle + smooth swing clearance + exact sagittal knee bend + zero foot-skating!) */
function ikWalkLegs(
  b: Bones,
  ph: number,
  eW: number,
  strideReach: number,
  liftH: number,
  standPose: { lLx: number; lLz: number; sLx: number; lRx: number; lRz: number; sRx: number },
): { hipDip: number; fwdL: number; lat: number } {
  const TAU = Math.PI * 2;
  const wrap01 = (x: number) => x - Math.floor(x);
  const duty = 0.56;
  const [T, S] = legLen(b);
  const L = T + S;
  const sample = (u: number) => {
    const sw = clamp01((u - duty) / (1 - duty));
    const adv = sw * sw * (3 - 2 * sw);
    const travel = strideReach * (duty * 0.5 - u + adv);
    const lift = liftH * Math.sin(Math.PI * sw) ** 2;
    return { planted: u <= duty, travel, lift };
  };
  const left = sample(wrap01(ph / TAU));
  const right = sample(wrap01(ph / TAU + 0.5));
  // Solve natural double-support hip dip from planted foot horizontal reach (never lets boots float or clip floor)
  let hipDrop = 0;
  for (const f of [left, right]) {
    if (!f.planted && (left.planted || right.planted)) continue;
    const vReach = Math.sqrt(Math.max(0.01, (L * 0.996) ** 2 - f.travel ** 2));
    hipDrop = Math.max(hipDrop, L - vReach);
  }
  const solve = (f: { travel: number; lift: number }) => {
    const dy = -(L - hipDrop - f.lift); // negative = downward from hip to ankle target
    const dz = f.travel;                // positive = forward (+Z)
    const dist = Math.min(L * 0.996, Math.max(0.08, Math.hypot(dy, dz)));
    const cosK = Math.max(-1, Math.min(1, (dist * dist - T * T - S * S) / (2 * T * S)));
    const knee = Math.acos(cosK);
    const thigh = Math.atan2(-dz, -dy) - Math.atan2(S * Math.sin(knee), T + S * Math.cos(knee));
    return { thigh, knee };
  };
  const sL = solve(left), sR = solve(right);
  const tL = standPose.lLx * (1 - eW) + sL.thigh * eW;
  const kL = standPose.sLx * (1 - eW) + sL.knee * eW;
  const tR = standPose.lRx * (1 - eW) + sR.thigh * eW;
  const kR = standPose.sRx * (1 - eW) + sR.knee * eW;
  rot(b.legL, tL, 0, standPose.lLz * (1 - eW) + 0.03 * eW);
  if (b.shinL) rot(b.shinL, kL, 0, 0);
  rot(b.legR, tR, 0, standPose.lRz * (1 - eW) - 0.03 * eW);
  if (b.shinR) rot(b.shinR, kR, 0, 0);
  rot(b.footL, -(tL + kL), 0, -b.legL.rotation.z);
  rot(b.footR, -(tR + kR), 0, -b.legR.rotation.z);
  const hipDip = -hipDrop * eW;
  // fwdL = +1 when left foot is forward (uL≈0), -1 when right foot is forward (uL≈0.5); lat = +1 when weight is over planted left foot
  return { hipDip, fwdL: Math.cos(ph), lat: Math.sin(ph) };
}

/** 杜五赶路，右手摆幅大，左手略收；停下后交还给搓手、蹲身。 */
function walkOver(b: Bones, self: unknown) {
  const s = self as { walkPh?: number; walkW?: number } | undefined;
  if (s?.walkPh == null) return false;
  const ph = s.walkPh, w = ss(0, 1, s.walkW ?? 1);
  if (w < 0.001) return false;
  restOf(b, WALK_BONES, w);
  const g = ikWalkLegs(b, ph, w, 1.13, 0.087, { lLx: 0, lLz: 0, sLx: 0, lRx: 0, lRz: 0, sRx: 0 });
  const sw = Math.cos(ph - 0.22) * w;
  mov(b.hips, 0.024 * g.lat * w, g.hipDip, 0);
  rot(b.hips, 0, -0.062 * g.fwdL * w, -0.018 * g.lat * w);
  rot(b.spine, 0.075 * w, 0.12 * sw, 0.02 * g.lat * w);
  rot(b.armL, 0.23 * sw, 0, 0.10 * w); rot(b.armR, -0.37 * sw, 0, -0.12 * w);
  rot(b.foreL, -0.51 * w - 0.08 * sw); rot(b.foreR, -0.25 * w - 0.19 * Math.max(0, sw));
  rot(b.head, -0.055 * w, -0.05 * sw, 0);
  return true;
}
const WALK_BONES = ['hips', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR'];
/** these bones eased back toward their rest pose (w = 1 all the way), before a cutscene pose goes on top of the idle */
function restOf(b: Bones, names: string[], w: number) {
  for (const n of names) { const x = b[n] as (Bone & { rest?: { p: THREE.Vector3; r: THREE.Euler } }) | undefined; if (!x?.rest) continue;
    x.position.lerp(x.rest.p, w); x.rotation.set(x.rotation.x + (x.rest.r.x - x.rotation.x) * w, x.rotation.y + (x.rest.r.y - x.rotation.y) * w, x.rotation.z + (x.rest.r.z - x.rotation.z) * w); }
}
/** the thigh and shin lengths (hip → knee → ankle, from the rest offsets of the shin and foot bones) */
function legLen(b: Bones): [number, number] { return [Math.abs(b.shinL?.position.y ?? 0.35) || 0.35, Math.abs(b.footL?.position.y ?? 0.21) || 0.21]; }
/** act-30: a crouch over something on the ground (a cutscene sets crouch 0..1 on the actor) */
function crouchOver(b: Bones, self: unknown) {
  const k = (self as { kneel?: number } | undefined)?.kneel; if (typeof k !== 'number' || !k) return;
  restOf(b, WALK_BONES, Math.min(1, k * 2.5));   // (his hands leave off rubbing / scratching early on the way down)
  // (act-44 用户：「下蹲一条腿直着」) a real squat on his heels: both knees bent, the right heel a little behind the left; the hips go
  // down by exactly what the bent legs give up (the soles stay on the ground the whole way down), the soles turned back flat
  const tL = -1.7 * k, sL = 2.2 * k, tR = -1.55 * k, sR = 2.44 * k;
  rot(b.legL, tL, 0, 0.12 * k); rot(b.legR, tR, 0, -0.12 * k); if (b.shinL) rot(b.shinL, sL, 0, 0); if (b.shinR) rot(b.shinR, sR, 0, 0);
  if (b.footL) rot(b.footL, -(tL + sL), 0, 0); if (b.footR) rot(b.footR, -(tR + sR), 0, 0);
  const [T, S] = legLen(b), reach = Math.max(T * Math.cos(tL) + S * Math.cos(tL + sL), T * Math.cos(tR) + S * Math.cos(tR + sR));
  mov(b.hips, 0, -(T + S - reach), -0.05 * k); if (b.spine) rot(b.spine, 0.5 * k, 0, 0); if (b.head) rot(b.head, 0.2 * k, 0, 0);
  if (b.armL) rot(b.armL, -0.9 * k, 0, 0.15); if (b.armR) rot(b.armR, -0.9 * k, 0, -0.15); if (b.foreL) rot(b.foreL, -0.5 * k, 0, 0); if (b.foreR) rot(b.foreR, -0.5 * k, 0, 0);
}
/** 杜五: grounded camp helper — calm hand warming, occasional composed glance around, realistic planted stance */
POSE_HOOKS.npc_duwu = (b: Bones, t: number, _a: unknown, _o: unknown, self: unknown) => {
  const { focus, nod } = attention(b, t, 'npc_duwu');
  const c = t % 12, br = asymBreath(t, 3.4), rub = win(c, 0.8, 4.4, 0.7) * (1 - focus);
  const scr = win(c, 6.2, 8.0, 0.45) * (1 - focus), idle = 1 - Math.max(rub, scr);
  const w = Math.sin(t * 0.55) * 0.45;
  mov(b.hips, 0.010 * w, 0, 0);
  rot(b.spine, 0.06 + br * 0.010, 0.03 * Math.sin(t * 0.4), 0); rot(b.chest, 0.02 + br * 0.014, 0, 0);
  const glance = win(c, 8.8, 10.8, 0.45) * (Math.sin(t * 0.25) > 0 ? 1 : -1);
  rot(b.head, -0.03 + rub * 0.04 + 0.155 * nod, (0.16 * Math.sin(t * 0.42) * (1 - rub) + 0.34 * glance) * (1 - focus), -0.06 * focus);
  const rr = Math.sin(t * 6.5) * 0.07 * rub;
  rot(b.armL, -0.34 * rub + 0.04 * idle, 0, 0.10 - 0.18 * rub); rot(b.foreL, -1.20 * rub - 0.24 * idle + rr, 0.45 * rub, 0);
  rot(b.armR, -0.34 * rub - 2.25 * scr + 0.04 * idle, 0, -0.10 + 0.18 * rub - 0.30 * scr); rot(b.foreR, -1.20 * rub - 1.45 * scr - 0.24 * idle - rr + Math.sin(t * 8.5) * 0.10 * scr, -0.45 * rub, 0);
  rot(b.neck, 0.06 * scr - br * 0.008, 0, 0);
  rot(b.armR, -0.34 * focus, 0, -0.13 * nod); rot(b.foreR, -0.75 * focus - 0.29 * nod, 0.25 * focus, 0);
  if (!walkOver(b, self)) crouchOver(b, self);   // act-30: cutscenes
};
/** 孙媪: still — grounded elder poise, steady breathing, occasional calm needle inspection */
POSE_HOOKS.npc_sunao = (b: Bones, t: number, _a, _o, self) => {
  const { focus, nod } = attention(b, t, 'npc_sunao');
  const state = self as { walkPh?: number; walkW?: number; kneel?: number } | undefined;
  const ph = state?.walkPh ?? 0, pace = state?.walkPh == null ? 0 : ss(0, 1, state.walkW ?? 1);
  const kneel = clamp01(state?.kneel ?? 0) * (1 - pace);
  const br = asymBreath(t, 4), look = win(t % 11, 6.4, 9.2, 0.7) * (1 - Math.max(focus, pace, kneel));
  skirtStep(b, ph, pace, kneel * 0.25, 19 * CELL / 2);
  rot(b.spine, 0.20 + br * 0.015 + 0.31 * kneel, 0.048 * pace * Math.sin(ph), -0.05 * kneel);
  rot(b.chest, 0.05 + br * 0.016, 0, 0);
  rot(b.neck, -0.16 - br * 0.008, 0, 0);
  rot(b.head, -0.05 + 0.18 * look + 0.10 * nod + 0.22 * kneel, 0.08 * Math.sin(t * 0.24) * (1 - focus) + 0.12 * look, 0.08 * focus);
  rot(b.armR, -0.30 - 0.35 * look - 0.48 * kneel, 0, -0.08); rot(b.foreR, -1.25 - 0.55 * look + 0.6 * kneel + 0.23 * focus, 0.2, 0);
  rot(b.weapon, 0.2 - 0.6 * look, 0, 0);
  rot(b.armL, -0.08 - 0.82 * kneel + 0.12 * pace * Math.cos(ph), 0, 0.1); rot(b.foreL, -0.75 + 0.37 * kneel, -0.2, 0); rot(b.offhand, 0.4, 0, 0);
  const trail = (0.09 + 0.03 * Math.sin(ph * 2)) * pace + 0.015 * Math.sin(t * 1.4);
  const side = 0.045 * Math.sin(ph) * pace - Math.sin(t * 0.7) * 0.018;
  const [rx1, rz1] = stepNpcCloth(b.robe1 ?? b, t, trail * 0.6, side * 0.6, 36, 7.2);
  const [rx2, rz2] = stepNpcCloth(b.robe2 ?? (self as object), t, rx1 * 0.75 + (0.05 * pace + 0.01 * Math.sin(t * 1.4 - 0.7)), rz1 * 0.7, 26, 6.0);
  rot(b.robe1, rx1, 0, rz1); rot(b.robe2, rx2, 0, rz2);
};
/** 冯铁臂: forging idle at the kiln anvil, OR weighted standing/walking/anvil-cipher cutscene modes (act-253 zero-snap overhaul) */
const FENG_LAST = new WeakMap<object, number>();
interface FengCutState {
  field?: boolean;
  stand?: boolean;
  walkPh?: number;
  walkW?: number;
  walkStride?: number;
  /** Smooth blacksmith anvil tap pose: w blends tap stance (0..1), lift hoists hammer (0..1), hit compresses body on blow (0..1), reb adds metallic recoil */
  tap?: { w: number; lift: number; hit: number; reb: number };
}
POSE_HOOKS.npc_fengtiebi = (b: Bones, t: number, _a, _off, self) => {
  const s = self as FengCutState | undefined;
  const br = asymBreath(t, 3.3);
  const { focus, nod } = attention(b, t, 'npc_fengtiebi');
  if (b.offhand) b.offhand.visible = !s?.field;
  const walkW = typeof s?.walkPh === 'number' ? Math.max(0, Math.min(1, s.walkW ?? 1)) : 0;
  const tapW = Math.max(0, Math.min(1, s?.tap?.w ?? 0));
  if (s?.stand || walkW > 1e-3 || tapW > 1e-3) {
    restOf(b, WALK_BONES, 1);
    const eWalk = walkW * walkW * (3 - 2 * walkW);
    const eTap = tapW * tapW * (3 - 2 * tapW);
    const lift = s?.tap?.lift ?? 0;
    const hit = s?.tap?.hit ?? 0;
    const reb = s?.tap?.reb ?? 0;
    // Grounded broad-shouldered veteran stance
    mov(b.hips, 0, -0.025 * hit * eTap, 0);
    rot(b.legL, -0.05, 0, 0.06); rot(b.shinL, 0.05, 0, 0);
    rot(b.legR, 0.05, 0, -0.06); rot(b.shinR, 0.04, 0, 0);
    rot(b.spine, 0.04 + br * 0.010 + (0.09 + 0.10 * hit - 0.06 * lift) * eTap, (-0.12 * lift + 0.07 * hit) * eTap, 0);
    rot(b.chest, 0.02 + br * 0.012 + (0.05 * hit) * eTap, (-0.08 * lift + 0.05 * hit) * eTap, 0);
    rot(b.neck, 0.02 + 0.04 * eTap, 0, 0);
    rot(b.head, -0.02 + 0.085 * nod + (0.16 + 0.06 * hit - 0.10 * lift) * eTap, (0.08 * lift - 0.04 * hit) * eTap + Math.sin(t * 0.35) * 0.03 * (1 - eTap), 0);
    // Right heavy prosthetic iron hammer: hangs low & weighty at side when standing, hoists/drops smoothly with real weight when tapping
    const tapArmR = -0.68 + (-1.95 - -0.68) * lift - reb;
    const tapForeR = -0.18 - 0.95 * lift - reb * 0.5;
    rot(b.armR, 0.04 * (1 - eTap) + tapArmR * eTap, 0, -0.09 - 0.10 * lift * eTap);
    rot(b.foreR, -0.26 * (1 - eTap) + tapForeR * eTap, 0, 0);
    // Bare left arm relaxed at his flank (or steadying lightly near anvil edge during tap)
    rot(b.armL, -0.06 * (1 - eTap) - 0.24 * eTap, 0, 0.10);
    rot(b.foreL, -0.28 * (1 - eTap) - 0.42 * eTap, 0, 0);
    if (eWalk > 1e-3) {
      const ph = s!.walkPh!;
      restOf(b, WALK_BONES, 1);
      const g = ikWalkLegs(b, ph, eWalk, s?.walkStride ?? 1.30, 0.068, { lLx: -0.05, lLz: 0.06, sLx: 0.05, lRx: 0.05, lRz: -0.06, sRx: 0.04 });
      mov(b.hips, 0.014 * g.lat * eWalk, g.hipDip, 0);
      rot(b.hips, 0, -0.045 * g.fwdL * eWalk, -0.016 * g.lat * eWalk);
      rot(b.spine, 0.03 * eWalk, 0.065 * g.fwdL * eWalk, 0);
      rot(b.chest, 0, 0.025 * g.fwdL * eWalk, 0);
      // Heavy iron hammer arm swings gently with mass; left bare arm counter-swings naturally
      rot(b.armR, 0.04 - 0.14 * g.fwdL * eWalk, 0, -0.09);
      rot(b.foreR, -0.26 - 0.06 * Math.max(0, g.fwdL) * eWalk, 0, 0);
      rot(b.armL, -0.04 + 0.24 * g.fwdL * eWalk, 0, 0.10);
      rot(b.foreL, -0.28 - 0.10 * Math.max(0, -g.fwdL) * eWalk, 0, 0);
    }
    return;
  }
  const P = 2.4, k = (t % P) / P;
  // Slow heavy hoist (0.10->0.52), taut apex beat (0.52->0.66), explosive 2-3 frame downward drop (0.66->0.76)
  const liftUp = ss(0.10, 0.50, k);
  const drop = k < 0.66 ? 0 : k < 0.76 ? ((k - 0.66) / 0.10) ** 2.1 : 1;
  const lift = liftUp * (1 - drop) * (1 - focus);
  const hit = win(k, 0.75, 0.92, 0.035) * (1 - focus);
  // Crisp anvil impact rebound + shudder right after k = 0.76
  const post = k - 0.76;
  const rebound = post > 0 && post < 0.14 ? Math.sin(post * 92) * Math.exp(-post * 26) * 0.095 * (1 - focus) : 0;
  const hipLead = ss(0.62, 0.75, k) * (1 - ss(0.84, 0.96, k)) * (1 - focus);
  const strike = -0.78, top = -2.82;
  rot(b.armR, strike + (top - strike) * lift - rebound, 0, -0.08 - 0.14 * lift);
  rot(b.foreR, -0.15 - 1.15 * lift - rebound * 0.6, 0, 0);
  rot(b.spine, 0.10 + 0.12 * hit - 0.08 * lift + br * 0.012, -0.15 * lift + 0.09 * hipLead, 0);
  rot(b.chest, 0.04 + 0.06 * hit + 0.02 * rebound, -0.10 * lift + 0.07 * hit, 0);
  const dropY = 0.042 * hit + 0.014 * hipLead;
  const [thigh, shin] = legLen(b);
  const bend = Math.acos(1 - dropY / (thigh + shin));
  mov(b.hips, -0.035 * hipLead, -dropY, 0);
  for (const side of ['L', 'R'] as const) {
    rot(b['leg' + side], -bend); rot(b['shin' + side], 2 * bend); rot(b['foot' + side], -bend);
  }
  rot(b.head, 0.18 - 0.31 * focus + 0.105 * nod + 0.08 * hit - 0.12 * lift + rebound * 0.25, 0.12 * lift - 0.06 * hit, 0); rot(b.neck, 0.05, 0, 0);
  rot(b.armL, -0.10 + 0.04 * rebound, 0, 0.04); rot(b.foreL, -0.20, 0, 0); rot(b.offhand, 0.30 + 0.05 * Math.sin(t * P) + 0.08 * rebound, 0, 0);
  // sparks off the blank as the hammer lands (once per blow)
  const act = self as { local?(x: number, y: number, z: number): THREE.Vector3; root?: THREE.Object3D } | undefined, prev = FENG_LAST.get(self as object) ?? k;
  FENG_LAST.set(self as object, k);
  if (focus < 0.1 && act?.local && act.root?.parent && prev < 0.76 && k >= 0.76) fxSparks(act.local(FENG_STRIKE.x, FENG_STRIKE.y + 0.08, FENG_STRIKE.z), 0xffb050, 9, 3.4, { life: 0.4, size: 0.06, grav: 9, spread: 0.08 });
};
/** 卢昭: reads the bamboo map at the hideout, OR composed aristocratic gliding stride without waiter-tray scroll in field cutscenes (act-253) */
POSE_HOOKS.npc_luzhao = (b: Bones, t: number, _a, _o, self) => {
  const s = self as { field?: boolean; walkPh?: number; walkW?: number; stand?: boolean } | undefined;
  const field = !!s?.field;
  if (b.scroll) b.scroll.visible = !field;
  const { focus, nod } = attention(b, t, 'npc_luzhao');
  const c = t % 11, br = asymBreath(t, 4.2), up = (field || s?.stand) ? 1 : Math.max(focus, win(c, 6.5, 9.5, 0.8));
  const walkW = typeof s?.walkPh === 'number' ? Math.max(0, Math.min(1, s.walkW ?? 1)) : 0;
  const eW = walkW * walkW * (3 - 2 * walkW);
  const ph = s?.walkPh ?? 0;
  const sn = Math.sin(ph);
  if (field || s?.stand) {
    restOf(b, WALK_BONES, 1);
    // Graceful noblewoman carriage: subtle vertical cadence under long 曲裾 silk robe (zero thigh clipping!), poised cloak-clasp left hand
    rot(b.hips, 0, -sn * 0.045 * eW, -sn * 0.014 * eW);
    rot(b.spine, 0.03 + 0.025 * eW + br * 0.010, sn * 0.055 * eW, 0);
    rot(b.chest, br * 0.012, -sn * 0.02 * eW, 0);
    rot(b.neck, 0, 0, 0);
    rot(b.head, -0.03, Math.sin(t * 0.32) * 0.035 * (1 - eW), 0.01);
    // Left hand composedly steadies her cloak clasp; right arm drapes calmly at her side with soft stride counter-sway
    rot(b.armL, -0.28, 0.08, 0.14);
    rot(b.foreL, -0.88, -0.24, 0);
    rot(b.armR, 0.04 - sn * 0.12 * eW, 0, -0.12);
    rot(b.foreR, -0.22 - 0.06 * Math.max(0, sn) * eW, 0, 0);
  } else {
    rot(b.spine, 0.03 + br * 0.01, 0, 0); rot(b.chest, br * 0.014, 0, 0);
    rot(b.neck, 0.12 * (1 - up), 0, 0); rot(b.head, 0.22 * (1 - up) - 0.03 * up, 0.38 * up * (1 - focus) * Math.sin(t * 0.44), 0.02 * up);
    rot(b.armL, -0.22, 0, 0.16); rot(b.foreL, -1.18, 0, 0); rot(b.armR, -0.22, 0, -0.16); rot(b.foreR, -1.18, 0, 0);
    rot(b.foreL, 0.17 * focus); rot(b.foreR, 0.17 * focus);
  }
  rot(b.head, 0.07 * nod, 0, -0.035 * focus);
  skirtStep(b, ph, eW, 0, 22 * CELL / 2);
  const gust = (0.08 + 0.22 * eW) + 0.035 * Math.sin(t * 1.15) + 0.02 * Math.sin(t * 2.7 + 0.9);
  const side = (0.022 * Math.sin(t * 0.85) * (1 - eW) + 0.048 * sn * eW) + 0.012 * Math.sin(t * 2.1);
  const [cx1, cz1] = stepNpcCloth(b.clA1 ?? (self as object), t, gust, side, 22, 7.0);
  const [cx2, cz2] = stepNpcCloth(b.clA2 ?? b, t, cx1 * 0.65 + 0.025 * Math.sin(t * 1.15 - 0.8), cz1 * 0.55, 16, 5.8);
  rot(b.clA1, cx1, 0, cz1); rot(b.clA2, cx2, 0, cz2);
  const rTrail = 0.018 * Math.sin(t * 1.3) * (1 - eW) + (0.095 + 0.028 * Math.sin(ph * 2)) * eW;
  const rSide = 0.010 * Math.sin(t * 0.9) * (1 - eW) + 0.036 * sn * eW;
  const [rx1, rz1] = stepNpcCloth(b.robe1 ?? b.hips, t, rTrail * 0.6, rSide * 0.6, 36, 7.0);
  const [rx2, rz2] = stepNpcCloth(b.robe2 ?? b.spine, t, rx1 * 0.78 + (0.05 * eW + 0.012 * Math.sin(t * 1.3 - 0.8) * (1 - eW)), rz1 * 0.72, 24, 5.6);
  rot(b.robe1, rx1, 0, rz1); rot(b.robe2, rx2, 0, rz2);
};
/** C0/C1 continuous martial wall-vault keyframes for Han Yue (matching Liu Bai's poseHeroWallVault standard, zero frog-squat / zero 1-frame snaps!) */
interface HyVaultKey {
  hipY: number; hipZ: number; hipRy: number;
  spX: number; spY: number; chX: number; chY: number;
  nkX: number; hdX: number; hdY: number;
  lLx: number; lLz: number; sLx: number;
  lRx: number; lRz: number; sRx: number;
  aLx: number; aLy: number; aLz: number; fLx: number;
  aRx: number; aRy: number; aRz: number; fRx: number; wpX: number;
}
function lerpHyKey(a: HyVaultKey, b: HyVaultKey, k: number): HyVaultKey {
  const L = (x: number, y: number) => x + (y - x) * k;
  return {
    hipY: L(a.hipY, b.hipY), hipZ: L(a.hipZ, b.hipZ), hipRy: L(a.hipRy, b.hipRy),
    spX: L(a.spX, b.spX), spY: L(a.spY, b.spY), chX: L(a.chX, b.chX), chY: L(a.chY, b.chY),
    nkX: L(a.nkX, b.nkX), hdX: L(a.hdX, b.hdX), hdY: L(a.hdY, b.hdY),
    lLx: L(a.lLx, b.lLx), lLz: L(a.lLz, b.lLz), sLx: L(a.sLx, b.sLx),
    lRx: L(a.lRx, b.lRx), lRz: L(a.lRz, b.lRz), sRx: L(a.sRx, b.sRx),
    aLx: L(a.aLx, b.aLx), aLy: L(a.aLy, b.aLy), aLz: L(a.aLz, b.aLz), fLx: L(a.fLx, b.fLx),
    aRx: L(a.aRx, b.aRx), aRy: L(a.aRy, b.aRy), aRz: L(a.aRz, b.aRz), fRx: L(a.fRx, b.fRx), wpX: L(a.wpX, b.wpX),
  };
}
const HY_PERCH: HyVaultKey = {
  hipY: -0.22, hipZ: -0.04, hipRy: -0.14,
  spX: 0.44, spY: -0.14, chX: 0.16, chY: -0.06, nkX: -0.16, hdX: -0.24, hdY: 0.14,
  lLx: -1.16, lLz: 0.10, sLx: 1.48, lRx: -0.68, lRz: -0.10, sRx: 1.24,
  aLx: -1.02, aLy: -0.16, aLz: 0.18, fLx: -0.34,
  aRx: 0.56, aRy: 0.22, aRz: -0.26, fRx: -0.44, wpX: -0.05,
};
const HY_COIL: HyVaultKey = {
  hipY: -0.30, hipZ: 0.02, hipRy: -0.18,
  spX: 0.56, spY: -0.20, chX: 0.20, chY: -0.08, nkX: -0.20, hdX: -0.28, hdY: 0.14,
  lLx: -1.32, lLz: 0.11, sLx: 1.72, lRx: -0.82, lRz: -0.11, sRx: 1.48,
  aLx: -0.80, aLy: -0.20, aLz: 0.24, fLx: -0.62,
  aRx: 0.68, aRy: 0.24, aRz: -0.32, fRx: -0.50, wpX: -0.12,
};
const HY_LAUNCH: HyVaultKey = {
  hipY: 0.02, hipZ: 0.04, hipRy: -0.08,
  spX: 0.22, spY: -0.10, chX: 0.08, chY: -0.04, nkX: -0.10, hdX: -0.12, hdY: 0.05,
  lLx: -0.68, lLz: 0.06, sLx: 0.96, lRx: 0.42, lRz: -0.06, sRx: 0.26,
  aLx: -0.96, aLy: -0.16, aLz: 0.34, fLx: -0.48,
  aRx: 0.78, aRy: 0.18, aRz: -0.44, fRx: -0.26, wpX: -0.24,
};
const HY_APEX: HyVaultKey = {
  hipY: 0.08, hipZ: 0.02, hipRy: 0.16,
  spX: 0.34, spY: -0.18, chX: 0.14, chY: 0.12, nkX: -0.16, hdX: -0.18, hdY: 0.06,
  // Asymmetric heroic wuxia aerial scissor tuck: right knee tucked crisp, left trailing cleanly back, Han sword swept back-out!
  lLx: 0.56, lLz: 0.08, sLx: 0.76, lRx: -1.24, lRz: -0.08, sRx: 1.68,
  aLx: -0.56, aLy: -0.32, aLz: 0.44, fLx: -0.82,
  aRx: 0.84, aRy: 0.18, aRz: -0.48, fRx: -0.24, wpX: -0.28,
};
const HY_GLIDE: HyVaultKey = {
  hipY: 0.04, hipZ: 0.01, hipRy: -0.08,
  spX: 0.32, spY: -0.12, chX: 0.12, chY: 0.06, nkX: -0.12, hdX: -0.10, hdY: 0.02,
  lLx: 0.32, lLz: 0.08, sLx: 0.72, lRx: -0.88, lRz: -0.08, sRx: 1.18,
  aLx: -0.72, aLy: -0.18, aLz: 0.34, fLx: -0.48,
  aRx: 0.76, aRy: 0.16, aRz: -0.44, fRx: -0.26, wpX: -0.20,
};
const HY_TOUCH: HyVaultKey = {
  hipY: -0.06, hipZ: 0.02, hipRy: -0.12,
  spX: 0.34, spY: -0.12, chX: 0.12, chY: -0.04, nkX: -0.10, hdX: -0.10, hdY: 0.04,
  lLx: 0.08, lLz: 0.09, sLx: 0.54, lRx: -0.58, lRz: -0.09, sRx: 0.78,
  aLx: -0.92, aLy: -0.18, aLz: 0.22, fLx: -0.28,
  aRx: 0.70, aRy: 0.16, aRz: -0.38, fRx: -0.30, wpX: -0.12,
};
const HY_IMPACT: HyVaultKey = {
  hipY: -0.30, hipZ: -0.02, hipRy: -0.20,
  spX: 0.54, spY: -0.20, chX: 0.20, chY: -0.08, nkX: -0.14, hdX: -0.06, hdY: 0.10,
  // Classic 3-point martial landing: left fingertips brace stone, Han sword swept cleanly back-outside right hip
  lLx: -0.72, lLz: 0.11, sLx: 1.56, lRx: -1.32, lRz: -0.11, sRx: 1.54,
  aLx: -1.20, aLy: -0.20, aLz: 0.16, fLx: -0.18,
  aRx: 0.74, aRy: 0.26, aRz: -0.34, fRx: -0.36, wpX: -0.14,
};
const HY_LOOK: HyVaultKey = {
  hipY: -0.27, hipZ: -0.02, hipRy: -0.16,
  spX: 0.46, spY: -0.14, chX: 0.16, chY: -0.04, nkX: -0.18, hdX: -0.26, hdY: 0.12,
  lLx: -0.66, lLz: 0.11, sLx: 1.46, lRx: -1.24, lRz: -0.11, sRx: 1.44,
  aLx: -1.12, aLy: -0.16, aLz: 0.16, fLx: -0.22,
  aRx: 0.64, aRy: 0.22, aRz: -0.28, fRx: -0.40, wpX: -0.02,
};
// Matches Han Yue's standing swordsman stance 1:1 so land -> stand -> walk has ZERO 1-frame snap!
const HY_READY: HyVaultKey = {
  hipY: 0, hipZ: 0, hipRy: -0.10,
  spX: 0.04, spY: -0.06, chX: 0.02, chY: 0.06, nkX: -0.02, hdX: -0.03, hdY: 0.04,
  lLx: -0.06, lLz: 0.06, sLx: 0.06, lRx: 0.06, lRz: -0.06, sRx: 0.04,
  aLx: -0.06, aLy: 0, aLz: 0.14, fLx: -0.34,
  aRx: 0.14, aRy: 0.06, aRz: -0.16, fRx: -0.24, wpX: 0.76,
};
/** 韩越: sits on the hideout step, OR performs Liu-Bai-grade temple wall-vault & poised weighted swordsman stride (act-253) */
POSE_HOOKS.npc_huanyue = (b: Bones, t: number, _a, _o, self) => {
  const s = self as { field?: boolean; walkPh?: number; walkW?: number; walkStride?: number; stand?: boolean; vault?: { phase: 'crest' | 'air' | 'land'; u: number } } | undefined;
  const br = asymBreath(t, 4.0);
  const { focus, nod } = attention(b, t, 'npc_huanyue');
  if (b.offhand) b.offhand.visible = !s?.field;
  if (s?.vault) {
    const { phase, u: uRaw } = s.vault;
    const k = Math.max(0, Math.min(1, uRaw));
    restOf(b, WALK_BONES, 1);
    let p: HyVaultKey;
    if (phase === 'crest') {
      if (k < 0.45) p = HY_PERCH;
      else if (k < 0.78) p = lerpHyKey(HY_PERCH, HY_COIL, ss(0.45, 0.78, k));
      else { const e = (k - 0.78) / 0.22; p = lerpHyKey(HY_COIL, HY_LAUNCH, e * e); }
    } else if (phase === 'air') {
      if (k < 0.24) p = lerpHyKey(HY_LAUNCH, HY_APEX, ss(0, 0.24, k));
      else if (k < 0.70) p = lerpHyKey(HY_APEX, HY_GLIDE, ss(0.24, 0.70, k));
      else p = lerpHyKey(HY_GLIDE, HY_TOUCH, ss(0.70, 1.0, k));
    } else {
      if (k < 0.20) { const e = 1 - Math.pow(1 - k / 0.20, 3); p = lerpHyKey(HY_TOUCH, HY_IMPACT, e); }
      else if (k < 0.44) p = lerpHyKey(HY_IMPACT, HY_LOOK, ss(0.20, 0.44, k));
      else p = lerpHyKey(HY_LOOK, HY_READY, ss(0.44, 1.0, k));
    }
    mov(b.hips, 0, p.hipY, p.hipZ); rot(b.hips, 0, p.hipRy, 0);
    rot(b.legL, p.lLx, 0, p.lLz); rot(b.shinL, p.sLx, 0, 0);
    rot(b.legR, p.lRx, 0, p.lRz); rot(b.shinR, p.sRx, 0, 0);
    rot(b.spine, p.spX, p.spY, 0); rot(b.chest, p.chX, p.chY, 0);
    rot(b.neck, p.nkX, 0, 0); rot(b.head, p.hdX, p.hdY, 0);
    rot(b.armL, p.aLx, p.aLy, p.aLz); rot(b.foreL, p.fLx, 0, 0);
    rot(b.armR, p.aRx, p.aRy, p.aRz); rot(b.foreR, p.fRx, 0, 0); rot(b.weapon, p.wpX, 0, 0);
    const tailTx = phase === 'air' ? 1.05 : phase === 'land' ? 0.56 * (1 - k * 0.5) : 0.38;
    const [rx, rz] = stepNpcCloth(b.tlA1 ?? (self as object), t, tailTx, 0.14 * Math.sin(t * 6.5), 34, 6.2);
    rot(b.tlA1, Math.max(0.08, rx), 0, rz);
    return;
  }
  const walkW = typeof s?.walkPh === 'number' ? Math.max(0, Math.min(1, s.walkW ?? 1)) : 0;
  if (s?.stand || walkW > 1e-3) {
    restOf(b, WALK_BONES, 1);
    const eW = walkW * walkW * (3 - 2 * walkW);
    const ph = s?.walkPh ?? 0;
    // act-255: Real 2-bone planted-foot IK gait (56% ground stance, smooth swing clearance, subtle weight shift & shoulder counter-twist)
    const g = ikWalkLegs(b, ph, eW, s?.walkStride ?? 1.26, 0.075, HY_READY);
    mov(b.hips, 0.015 * g.lat * eW, g.hipDip, 0);
    rot(b.hips, 0, HY_READY.hipRy * (1 - eW) - 0.052 * g.fwdL * eW, -0.018 * g.lat * eW);
    rot(b.spine, HY_READY.spX + 0.025 * eW + br * 0.012, HY_READY.spY * (1 - eW) + 0.072 * g.fwdL * eW, 0.010 * g.lat * eW);
    rot(b.chest, HY_READY.chX + br * 0.010, HY_READY.chY * (1 - eW) + 0.026 * g.fwdL * eW, 0);
    rot(b.neck, HY_READY.nkX, 0.02 * (1 - eW) - 0.03 * g.fwdL * eW, 0);
    rot(b.head, HY_READY.hdX + 0.08 * nod, HY_READY.hdY * (1 - eW) + Math.sin(t * 0.42) * 0.035 * (1 - eW), 0.01 * (1 - eW));
    // Right hand carries 4-chi Han sword naturally angled downward-back along right flank with poised restrained follow-through
    rot(b.armR, HY_READY.aRx - 0.13 * g.fwdL * eW, HY_READY.aRy, HY_READY.aRz);
    rot(b.foreR, HY_READY.fRx - 0.06 * Math.max(0, g.fwdL) * eW, 0, 0);
    rot(b.weapon, HY_READY.wpX - 0.05 * eW, 0, 0);
    // Left bare arm counter-swings naturally opposite left leg
    rot(b.armL, HY_READY.aLx + 0.25 * g.fwdL * eW, 0, HY_READY.aLz);
    rot(b.foreL, HY_READY.fLx - 0.10 * Math.max(0, -g.fwdL) * eW, 0, 0);
    const tx = (0.20 + 0.22 * eW) + 0.06 * Math.sin(t * 2.2);
    const tz = 0.08 * Math.sin(t * 1.6);
    const [rx, rz] = stepNpcCloth(b.tlA1 ?? (self as object), t, tx, tz, 28, 7.0);
    rot(b.tlA1, Math.max(0.05, rx), 0, rz);
    return;
  }
  const c = t % 8, drink = win(c, 5.0, 7.0, 0.45) * (1 - focus);
  mov(b.hips, 0, -0.35, 0);
  rot(b.legL, -1.5, 0, 0.16); rot(b.shinL, 1.38, 0, -0.1); rot(b.legR, -1.42, 0, -0.08); rot(b.shinR, 1.5, 0, 0.06);
  const sp = -0.1 + 0.1 * focus + br * 0.014, ch = 0.06 + br * 0.008;
  rot(b.spine, sp, 0, 0); rot(b.chest, ch, 0, 0);
  rot(b.neck, -0.05, 0, 0); rot(b.head, -0.1 - 0.3 * drink + 0.085 * nod, 0.25 * Math.sin(t * 0.33) * (1 - drink) * (1 - focus), 0.05);
  const aR = -0.55, fR = -1.55;
  rot(b.armR, aR, 0, -0.18); rot(b.foreR, fR, 0, 0); rot(b.weapon, Math.PI / 2 - (sp + ch + aR + fR), 0, 0);
  rot(b.armL, -0.55 - 0.75 * drink, 0, 0.1 + 0.2 * drink); rot(b.foreL, -0.75 - 1.5 * drink, 0, 0); rot(b.offhand, 0.5 * (1 - drink), 0, 0);
  const tx = 0.22 + 0.14 * drink + 0.09 * Math.sin(t * 2.1) + 0.05 * Math.sin(t * 4.9 + 0.7);
  const tz = 0.11 * Math.sin(t * 1.5) + 0.06 * Math.sin(t * 3.7);
  const [rx, rz] = stepNpcCloth(b.tlA1 ?? (self as object), t, tx, tz, 28, 7.0);
  rot(b.tlA1, Math.max(0.04, rx), 0, rz);
};

// ================================================================== 杜五's grey donkey (灰驴): scene dressing that moves (hideout.ts builds it)
// a grey donkey: pale belly, muzzle and inner ears, the dark stripe along the back crossed over the shoulders, a short upright dark mane,
// long ears with dark tips, slim legs with pale fetlocks over dark hooves, a thin tail with a dark tuft. The legs are part of the body (it
// stands); the neck, head and tail move: it dips to the hay now and then, flicks its tail.
function buildDonkey(): V {
  const v = fine(), G = 0x6e6a66, GL = 0xb4b0a8, GD = 0x4a4744, M_ = 0x34302e, HOOF = 0x2a2624, EYE = 0x161210;
  v.bone('hips', 'root', 0, 20, -4).bone('chest', 'hips', 0, 20, 4).bone('neck', 'chest', 0, 26, 12).bone('head', 'neck', 0, 34, 18).bone('tail', 'hips', 0, 26, -20);
  // act-30: each leg its own joint at the top (the cutscenes walk it; standing it never moves them)
  v.bone('legBL', 'hips', 3.5, 16, -16.5).bone('legBR', 'hips', -3.5, 16, -16.5).bone('legFL', 'chest', 3.5, 16, 7.5).bone('legFR', 'chest', -3.5, 16, 7.5);
  // the barrel in two halves (rump on the hips, the front on the chest), its long edges cut one cell, the belly pale, the stripe on top
  const barrel = (part: string, z0: number, z1: number) => {
    B(v, part, -6, 16, z0, 5, 27, z1, G);
    for (const x of [-6, 5]) for (const y of [16, 27]) B(v, part, x, y, z0, x, y, z1, null);
    v.paint(c => (c.y <= 17 ? GL : c.y === 27 ? 0x827e78 : null), part);
  };
  barrel('hips', -20, -1); for (const x of [-6, 5]) B(v, 'hips', x, 16, -20, x, 27, -20, null);
  // the neck first: where it sinks into the front barrel the barrel keeps its cells (no notch when the neck dips to the hay)
  B(v, 'neck', -4, 24, 10, 3, 35, 19, G); B(v, 'neck', -4, 24, 18, 3, 27, 19, GL);
  barrel('chest', 0, 13);
  B(v, 'hips', -1, 28, -18, 0, 28, -1, M_); B(v, 'chest', -1, 28, 0, 0, 28, 9, M_);
  v.paint(c => (c.z >= 6 && c.z <= 7 && c.y >= 22 && (c.y >= 27 || c.x <= -6 || c.x >= 5) ? M_ : null), 'chest');
  // four slim legs: a pale fetlock band over a dark hoof
  for (const [end, z0] of [['B', -18], ['F', 6]] as const) for (const x0 of [2, -5]) {
    const part = 'leg' + end + (x0 > 0 ? 'L' : 'R');
    B(v, part, x0, 4, z0, x0 + 2, 15, z0 + 2, G); B(v, part, x0, 2, z0, x0 + 2, 3, z0 + 2, GL); B(v, part, x0, 0, z0, x0 + 2, 1, z0 + 2, HOOF);
  }
  // the neck: a short upright mane along its back and top, the throat pale
  B(v, 'neck', -1, 30, 10, 0, 37, 15, M_);
  // the head: the long face, the pale muzzle a step lower in front (a mouth line, two nostrils), side eyes, long ears (pale inside, dark
  // tips), a dark forelock between them
  B(v, 'head', -4, 30, 16, 3, 39, 25, G); B(v, 'head', -4, 30, 26, 3, 35, 31, GL);
  B(v, 'head', -4, 30, 31, 3, 30, 31, GD); B(v, 'head', -3, 34, 31, -3, 34, 31, GD); B(v, 'head', 2, 34, 31, 2, 34, 31, GD);
  B(v, 'head', -4, 36, 22, -4, 37, 22, EYE); B(v, 'head', 3, 36, 22, 3, 37, 22, EYE);
  for (const x of [-4, 2]) { B(v, 'head', x, 40, 18, x + 1, 47, 19, G); B(v, 'head', x, 41, 19, x + 1, 45, 19, GL); B(v, 'head', x, 46, 18, x + 1, 47, 19, M_); }
  B(v, 'head', -2, 40, 16, 1, 41, 17, M_);
  B(v, 'tail', -1, 16, -21, 0, 27, -21, G); B(v, 'tail', -2, 10, -22, 1, 15, -21, M_);
  donkeyDetail(v);
  return v;
}
POSE_HOOKS.npc_donkey = (b: Bones, t: number, _a: unknown, _o: unknown, self: unknown) => {
  const ph = (self as { walkPh?: number } | undefined)?.walkPh;
  if (ph != null) {
    // 后蹄先落，同侧前蹄隔四分之一拍跟上。负重时背脊平稳，蹄子单独离地。
    const hoof = (leg: Bone, u: number) => {
      const angle = 0.43 * Math.sin(u);
      rot(leg, angle);
      const clearance = Math.max(0, -Math.cos(u)) ** 2 * 0.079;
      mov(leg, 0, 8 * CELL * (Math.cos(angle) - 1) + clearance, 0);
    };
    hoof(b.legBL, ph); hoof(b.legFL, ph - Math.PI / 2);
    hoof(b.legBR, ph + Math.PI); hoof(b.legFR, ph + Math.PI / 2);
    mov(b.hips, Math.sin(ph) * 0.014, 0, 0);
    rot(b.neck, 0.14 + Math.sin(ph * 2) * 0.066, 0.035 * Math.sin(ph), 0);
    rot(b.head, 0.10 - Math.sin(ph * 2 - 0.63) * 0.041);
    rot(b.tail, 0.19, 0, Math.sin(ph - 0.42) * 0.22);
    return;
  }
  for (const n of ['legFL', 'legFR', 'legBL', 'legBR']) if (b[n]) rot(b[n], 0, 0, 0);
  const c = t % 13, graze = win(c, 7, 11, 0.9), br = Math.sin(t * 1.3);
  rot(b.chest, br * 0.01, 0, 0); rot(b.neck, 0.08 + 0.75 * graze + Math.sin(t * 0.9) * 0.04 * (1 - graze), 0.1 * Math.sin(t * 0.4), 0);
  rot(b.head, 0.1 + 0.35 * graze + Math.max(0, Math.sin(t * 6)) * 0.08 * graze, 0, 0);
  const flick = win(c, 3.4, 4.4, 0.2) + win(c, 9.5, 10.3, 0.2);
  rot(b.tail, 0.15 + 0.16 * flick, 0, Math.sin(t * 2.2) * 0.16 + flick * 0.56 * Math.sin(t * 11));
};
export const HIDEOUT_DONKEY: ModelDef = { id: 'npc_donkey', name: '灰驴', group: '普通', role: '', line: '', kind: 'quad', attack: 'bite', build: buildDonkey };
if (!ROSTER.some(r => r.id === HIDEOUT_DONKEY.id)) ROSTER.push(HIDEOUT_DONKEY);

// ================================================================== 行商（乱世货郎）
// act-128: visible 3D voxel traveling merchant behind the 4 shop stalls — wide woven traveling hat, weathered smiling bearded face,
// indigo-ochre traveling coat with crimson sash & hanging coin pouch, and an iconic tall wooden peddler pack-frame loaded with
// rolled bolts of cloth, medicine gourd, scrolls, and a warm hanging paper lantern!
function buildMerchant(): V {
  const v = fine();
  const C = {
    SKIN: 0xdfa06c, SKIN_D: 0xb67b4c, BEARD: 0x3a2a22, EYE: 0x1c1412, MOUTH: 0x764030,
    COAT: 0x304258, COAT_D: 0x1e2c3c, COAT_L: 0x48607a, TRIM: 0xc28a44, LINEN: 0xe6dbc6,
    SASH: 0x9e3028, SASH_L: 0xc8463a, POUCH: 0x6e4a28, COIN: 0xe8bc58,
    TROU: 0x463d34, BOOT: 0x26201c,
    HAT: 0xba9656, HAT_D: 0x866838, HAT_L: 0xd8b874, STRAP: 0x4a301c,
    WOOD: 0x664426, WOOD_D: 0x422a16, WOOD_L: 0x8a5e36,
    BOLT_R: 0xa4342e, BOLT_G: 0x3a7058, SCROLL: 0xd4b672, GOURD: 0x9c5a26,
    LANT: 0xffd078, LANT_F: 0x3a2414,
  };
  rig(v, { hip: 20, spine: 24, chest: 30, neck: 36, head: 40, hat: 52, ax: 8, sh: 36, elbow: 28, wrist: 20, grip: 18, lx: 4, knee: 10, back: 4 });
  // contoured sturdy road boots + flared chamfered indigo traveling coat skirt with hip overlap
  sculptBootLegs(v, {
    x0: 2, x1: 5, z0: -2, z1: 2, knee: 10, hip: 20, toe: 4,
    trou: C.TROU, boot: C.BOOT, bootD: 0x161210, bootL: C.TROU,
  });
  sculptSkirtHalves(v, {
    hip: 20, yBot: 12, xOutTop: 6, xOutBot: 7, z0: -4, z1: 3,
    base: C.COAT, dark: C.COAT_D, light: C.COAT_L, trim: C.TRIM, hipOverlap: true,
  });
  C2(v, 'hips', -6, 18, -4, 5, 23, 3, C.COAT, 2);
  C2(v, 'spine', -6, 24, -4, 5, 29, 3, C.COAT, 2);
  ring(v, 'spine', -6, 5, -4, 3, 24, 25, C.SASH);
  B(v, 'spine', -2, 24, 4, 1, 25, 4, C.SASH_L);
  // hanging coin pouch at left hip
  B(v, 'hips', 5, 17, 1, 7, 21, 3, C.POUCH); B(v, 'hips', 6, 21, 2, 6, 23, 2, C.COIN); B(v, 'hips', 6, 19, 3, 6, 19, 3, C.COIN);
  // torso & crossed lapels
  C2(v, 'chest', -7, 30, -4, 6, 35, 3, C.COAT, 2); C2(v, 'chest', -5, 36, -3, 4, 36, 2, C.COAT_L, 2);
  B(v, 'neck', -2, 36, -2, 1, 39, 1, C.SKIN); B(v, 'neck', -2, 36, -2, 1, 36, 1, C.SKIN_D);
  B(v, 'chest', -2, 34, 3, 1, 36, 3, C.LINEN);
  B(v, 'chest', -3, 31, 3, -2, 35, 3, C.TRIM); B(v, 'chest', 1, 29, 3, 3, 35, 3, C.TRIM);
  B(v, 'spine', -1, 26, 3, 1, 29, 3, C.TRIM);
  // pack shoulder straps across chest
  for (const sx of [-5, 4]) B(v, 'chest', sx, 28, 3, sx, 36, 3, C.STRAP);
  // chamfered arms & sleeves with ochre cuffs
  for (const [L, s] of SIDES) {
    const [a, b] = MX(s, 6, 9);
    sculptLimb(v, 'arm' + L, a, 28, -2, b, 35, 1, C.COAT, { colL: C.COAT_L, colD: C.COAT_D, taperSide: s, r: 1 });
  }
  LR(v, 'fore', 6, 21, -2, 8, 27, 0, C.COAT); LR(v, 'fore', 6, 21, -2, 8, 22, 0, C.TRIM);
  hands(v, 17, C.SKIN, C.SKIN_D);
  // iconic tall wooden peddler pack-frame (背架货箱) on chest back: wooden frame, cloth bolts, scroll roll, gourd & warm glowing lantern!
  B(v, 'chest', -7, 22, -6, -6, 48, -5, C.WOOD); B(v, 'chest', 5, 22, -6, 6, 48, -5, C.WOOD);
  B(v, 'chest', -7, 22, -12, 6, 23, -5, C.WOOD_D); B(v, 'chest', -7, 36, -12, 6, 37, -5, C.WOOD_L);
  B(v, 'chest', -7, 47, -11, 6, 48, -5, C.WOOD_L);
  // cargo boxes & rolled cloth bolts (crimson + jade + bamboo scroll)
  C2(v, 'chest', -6, 24, -12, 5, 35, -6, C.WOOD, 1);
  B(v, 'chest', -6, 38, -11, -2, 45, -7, C.BOLT_R); B(v, 'chest', -1, 38, -11, 2, 44, -7, C.BOLT_G);
  B(v, 'chest', 3, 38, -11, 5, 46, -8, C.SCROLL);
  // hanging gourd on left side of pack
  B(v, 'chest', 6, 27, -10, 8, 31, -8, C.GOURD); B(v, 'chest', 7, 32, -9, 7, 34, -9, C.GOURD);
  // overhanging lantern pole & warm glowing paper lantern above his right shoulder
  B(v, 'chest', -7, 48, -6, -6, 56, -5, C.WOOD_D);
  B(v, 'chest', -11, 55, -6, -6, 56, -5, C.WOOD_L);
  B(v, 'chest', -11, 51, -6, -10, 54, -5, C.LANT_F);
  v.part('chest').box(-12, 48, -7, -9, 52, -4, C.LANT, 1);
  B(v, 'chest', -12, 53, -7, -9, 53, -4, C.LANT_F); B(v, 'chest', -12, 47, -7, -9, 47, -4, C.LANT_F);
  // head: Liu-Bai-spec warm sculpted shrewd smiling face + 3D ears, short trimmed beard, wide woven merchant straw/felt hat
  sculptHead(v, { y0: 40, y1: 51, w: 6, F: 5, zBack: -5, skin: C.SKIN, skinD: C.SKIN_D, style: 'heroic', earY: 44 });
  v.paint(({ y, z }) => z <= -3 && y >= 43 ? C.BEARD : undefined, 'head');
  // shrewd brows, twinkling eyes, nose, warm beard & smile
  B(v, 'head', -4, 47, 5, -1, 47, 5, C.BEARD); B(v, 'head', 1, 47, 5, 4, 47, 5, C.BEARD);
  S(v, 'head', 1, 45, 5, 3, 45, 5, C.EYE);
  B(v, 'head', -1, 44, 6, 0, 44, 6, C.SKIN); B(v, 'head', -2, 42, 5, 1, 42, 5, C.MOUTH);
  B(v, 'head', -3, 40, 4, 2, 41, 5, C.BEARD); B(v, 'head', -2, 39, 4, 1, 39, 5, C.BEARD);
  // wide-brimmed merchant conical/felt hat
  C2(v, 'head', -10, 51, -10, 9, 52, 9, C.HAT, 3);
  C2(v, 'head', -8, 53, -8, 7, 54, 7, C.HAT_L, 2);
  C2(v, 'head', -5, 55, -5, 4, 57, 4, C.HAT_D, 2);
  C2(v, 'head', -3, 58, -3, 2, 59, 2, C.HAT, 1);
  merchantDetail(v);
  fuseStill(v);
  return v;
}
POSE_HOOKS.npc_merchant = (b: Bones, t: number) => {
  const br = asymBreath(t, 3.6), c = t % 9.5;
  const wave = win(c, 1.8, 4.2, 0.65), nod = win(c, 5.4, 7.2, 0.5);
  const offer = win(c, 5.1, 7.65, 0.57);
  rot(b.spine, 0.04 + br * 0.018 + 0.12 * nod, -0.1 * offer + 0.09 * wave, 0.055 * wave);
  rot(b.chest, br * 0.014, 0, 0);
  rot(b.head, -0.02 + 0.07 * nod, Math.sin(t * 0.38) * 0.10 * (1 - wave * 0.6), 0);
  // Composed human beckoning gesture (natural pace, no cartoon frantic waving)
  rot(b.armR, -0.28 - 0.62 * wave - 0.45 * offer, 0, -0.12 - 0.16 * wave);
  rot(b.foreR, -0.55 - 0.52 * wave + Math.sin(t * 6.4) * 0.14 * wave, 0.26 * offer, 0.14 * wave);
  rot(b.armL, -0.22 - 0.25 * offer, 0, 0.12 + 0.18 * offer);
  rot(b.foreL, -0.78 + 0.08 * nod, 0, 0);
};
export const HIDEOUT_MERCHANT: ModelDef = { id: 'npc_merchant', name: '行商', group: '普通', role: '行商', line: '', kind: 'biped', attack: 'swing', tip: 16, build: buildMerchant };
if (!ROSTER.some(r => r.id === HIDEOUT_MERCHANT.id)) ROSTER.push(HIDEOUT_MERCHANT);

// ================================================================== registry
// tip: the generic weapon point in cells (BActor.weapon), 16 fine = the 8 coarse cells it was (0.56 m)
const def = (id: string, name: string, role: string, build: () => V): ModelDef => ({ id, name, group: '普通', role, line: '', kind: 'biped', attack: 'swing', tip: 16, build });
/** the five, keyed like HIDEOUT.people (hideout.ts) */
export const HIDEOUT_PEOPLE: Record<'duwu' | 'sunao' | 'fengtiebi' | 'luzhao' | 'huanyue', ModelDef> = {
  duwu: def('npc_duwu', '杜五', '帮手', buildDuwu),
  sunao: def('npc_sunao', '孙婆婆', '医者', buildSunao),
  fengtiebi: def('npc_fengtiebi', '冯铁臂', '铁匠', buildFeng),
  luzhao: def('npc_luzhao', '卢昭', '情报', buildLuzhao),
  huanyue: def('npc_huanyue', '韩越', '宿敌', buildHuanyue),
};
for (const d of Object.values(HIDEOUT_PEOPLE)) if (!ROSTER.some(r => r.id === d.id)) ROSTER.push(d);
