// 细格子主角刘白（3.5 厘米精细体素，约 58~60 格高）：按影之刃零酷装三视图（89_codex_fine_voxel_3view_master）重塑
// 脱笠·白发（FINE_WHITE）与戴笠·沧桑暗竹斗笠（FINE_HAT）两套造型，以及三套典藏行头（雪夜白蓑 / 玄铁短氅 / 朱缨赤客）。
// 骨骼命名与关节布局与 ninjaAct.ts / weapons.ts / actorFace.ts 完全兼容：
// - 干净平脸 + 柔顺鹅蛋收颌 + 赤红遮眼布 + 精细阶梯银白发丝与鬓发 + 居中高马尾（脱笠高扎 / 戴笠后檐垂落）+ 飘逸双赤带
// - 溜肩残锋断环扣短披风（自然斜披双肩、后幅挂载 clA1 物理披风链）+ 暗墨交领短袍 + 赤红腰带、铁扣与前垂红带
// - 流畅 A 字开衩战裙 + 暗墨内裤 + 暗褐皮质护腕 + 高筒米白交错绑腿 + 棕褐短靴 + 环首刀
// - 戴笠版配低檐层叠暗褐竹体素笠、磕旧铁顶与剑斩缺口，笠壳严格包覆完整发冠实现零穿帽，脱笠回血仍完整自然。
import { VoxChar, type Col } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import type { ModelDef } from '../bestiary/models';

const C = {
  // 银白发丝（暖银白四阶，立体刻画发束沟槽）
  HAIR: 0xe8e4e0, HAIR_L: 0xf6f3ee, HAIR_D: 0xbab4ae,
  // 赤红遮眼布、发带、双赤带、腰带与垂带
  RED: 0xb22c28, RED_D: 0x7a1c1c,
  // 暗墨交领战袍与 A 字开衩下摆
  ROBE: 0x3b3a40, ROBE_L: 0x525058, ROBE_D: 0x25242a,
  // 残锋短披风（偏暖烟灰炭褐，与内袍拉开层次）
  CAPE: 0x514c4b, CAPE_L: 0x686260, CAPE_D: 0x353133,
  // 深墨内衬、米白绑腿、腰带与暗褐护腕
  INNER: 0x28272c, WRAP: 0xded6c8, WRAP_D: 0xb0a696,
  SASH: 0xb22c28, SASH_L: 0xd04036,
  BRAC: 0x3e3533, BRAC_L: 0x564b48, BRAC_D: 0x262020,
  // 干净平脸肤色、暗墨紧身裤、棕褐短靴与旧铁扣件
  SKIN: 0xf0ccb0, SKIN_D: 0xd0a486,
  TROU: 0x222126,
  BOOT: 0x5a3e2c, BOOT_L: 0x74533d, BOOT_D: 0x3a261b,
  EDGE: 0xf2f6fc, STEEL: 0x949eae, IRON: 0x78726c,
} as const;

type Pal = { -readonly [K in keyof typeof C]: number };

const RED_L = 0xd24238;
const METAL_L = 0xa89e94;
const METAL_D = 0x3c3836;
const BAMBOO = {
  MAIN: 0x6f5a46,
  DARK: 0x4b3b2e,
  DEEP: 0x32271e,
  LITE: 0x8c735a,
  IRON: 0x524e50,
} as const;

/** v.box for one part */
const B = (v: VoxChar, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col | null) =>
  v.part(part).box(x0, y0, z0, x1, y1, z1, c);

/** chamfered box (r cells cut on the 4 vertical corners — clean rounded planes, zero bumpy stair-steps) */
function CBox(v: VoxChar, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Col, r = 1) {
  v.part(part);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = Math.min(x - x0, x1 - x), ez = Math.min(z - z0, z1 - z);
    if (ex + ez < r) continue;
    for (let y = y0; y <= y1; y++) v.set(x, y, z, c);
  }
  return v;
}

/** 3.5 cm skeleton: compatible with ninjaAct.ts, weapons.ts & actorFace.ts; clA1 drives the short tattered rear capelet */
function skeleton(v: VoxChar, mode: 'tie' | 'hat') {
  v.bone('hips', 'root', 0, 22, 0).bone('spine', 'hips', 0, 26, 0).bone('chest', 'spine', 0, 32, 0)
    .bone('neck', 'chest', 0, 38, 0).bone('head', 'neck', 0, 41, 0).bone('jaw', 'head', 0, 45, 2).bone('hat', 'head', 0, 55, 0)
    .bone('cape', 'chest', 0, 36, -4)
    .bone('clA1', 'chest', 0, 35, -4.5)
    .bone('shL', 'chest', 8, 38, 0).bone('armL', 'shL', 8, 38, 0).bone('foreL', 'armL', 8, 30, 0).bone('handL', 'foreL', 8, 22, 0)
    .bone('shR', 'chest', -8, 38, 0).bone('armR', 'shR', -8, 38, 0).bone('foreR', 'armR', -8, 30, 0).bone('handR', 'foreR', -8, 22, 0)
    .bone('weapon', 'handR', -7, 19, 1).bone('offhand', 'handL', 8, 20, 0)
    .bone('legL', 'hips', 4, 22, 0).bone('shinL', 'legL', 4, 12, 0).bone('footL', 'shinL', 4, 4, 0)
    .bone('legR', 'hips', -4, 22, 0).bone('shinR', 'legR', -4, 12, 0).bone('footR', 'shinR', -4, 4, 0)
    .bone('hrA1', 'head', 0, mode === 'tie' ? 54.5 : 48.0, -9.5)
    .bone('hrA2', 'hrA1', 0, mode === 'tie' ? 45 : 39, -10.5)
    .bone('hrA3', 'hrA2', 0, mode === 'tie' ? 36 : 32, -10.5)
    .bone('blade', 'weapon', -7, 19, 6)
    .bone('swTassel', 'weapon', -7.5, 17, -5.5)
    .bone('sashT', 'hips', 1, 25, 4)
    .bone('hipSlv1', 'hips', -5, 25, -5.5).bone('hipSlv2', 'hipSlv1', -5, 21, -5.5).bone('hipSlv3', 'hipSlv2', -5, 17, -5.5)
    .bone('hairL', 'head', 5.5, 49, 4.5).bone('hairR', 'head', -6.5, 49, 4.5);

  if (mode === 'tie') {
    v.bone('bfA1', 'head', 3.5, 52, -9.5).bone('bfA2', 'bfA1', 3.5, 42, -9.5).bone('bfA3', 'bfA2', 3.5, 33, -9.5)
      .bone('bfB1', 'head', -4.5, 52, -9.5).bone('bfB2', 'bfB1', -4.5, 42, -9.5);
  } else {
    v.bone('bfA1', 'head', 3.5, 48, -9.5).bone('bfA2', 'bfA1', 3.5, 39, -9.5).bone('bfA3', 'bfA2', 3.5, 31, -9.5)
      .bone('bfB1', 'head', -4.5, 48, -9.5).bone('bfB2', 'bfB1', -4.5, 39, -9.5);
  }
}

/** 棕褐短靴（y=0..4）+ 高筒米白交错绑腿（y=5..11）+ 暗墨紧身裤（y=12..21）+ 流畅 A 字开衩战裙（y=14..21） */
function legs(v: VoxChar, P: Pal) {
  for (const s of [1, -1] as const) {
    const L = s > 0 ? 'L' : 'R';
    const X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-1 - b, -1 - a]);
    const [x0, x1] = X(2, 5);
    const [s0, s1] = X(2, 4);

    // 棕褐短靴（厚深底 y=0、靴身 y=1..3、翻边靴口 y=4）
    B(v, 'foot' + L, x0, 0, -2, x1, 0, 5, P.BOOT_D);
    B(v, 'foot' + L, x0, 1, -2, x1, 1, 5, P.BOOT);
    B(v, 'foot' + L, x0, 2, -2, x1, 3, 3, P.BOOT);
    B(v, 'foot' + L, x0, 2, 4, x1, 2, 4, P.BOOT_L);
    B(v, 'foot' + L, x0, 3, -2, x1, 3, 2, P.BOOT_L);

    B(v, 'shin' + L, x0, 4, -2, x1, 4, 1, P.BOOT_L);
    B(v, 'shin' + L, x0, 4, -2, x1, 4, -2, P.BOOT_D);

    // 高筒米白交错绑腿（y=5..11，纤瘦 3 格宽 + 清晰斜缠绑带暗纹）
    B(v, 'shin' + L, s0, 5, -2, s1, 11, 1, P.WRAP);
    B(v, 'shin' + L, s0, 5, -2, s1, 5, 1, P.WRAP_D);
    B(v, 'shin' + L, s0, 7, -2, s1, 7, 1, P.WRAP_D);
    B(v, 'shin' + L, s0, 9, -2, s1, 9, 1, P.WRAP_D);
    B(v, 'shin' + L, s0, 11, -2, s1, 11, 1, P.WRAP_D);
    const [cx0, cx1] = X(2, 2);
    const [ox0, ox1] = X(4, 4);
    B(v, 'shin' + L, cx0, 6, 1, cx1, 6, 1, P.WRAP_D);
    B(v, 'shin' + L, ox0, 8, 1, ox1, 8, 1, P.WRAP_D);
    B(v, 'shin' + L, cx0, 10, 1, cx1, 10, 1, P.WRAP_D);

    // 大腿深墨紧身裤（y=12..14 在裙摆下方利落微露 2 格！）
    B(v, 'leg' + L, s0, 12, -2, s1, 14, 1, P.TROU);
    B(v, 'leg' + L, x0, 15, -2, x1, 21, 1, P.TROU);

    // 流畅 A 字开衩暗墨战裙（从胯部 y=21 平顺收放至下摆 y=14，零突兀折角）
    const [u0, u1] = X(0, 5);
    const [m0, m1] = X(1, 5);
    const [l0, l1] = X(1, 6);
    const [fi] = X(0, 0);
    const [li] = X(1, 1);
    const [pl] = X(3, 3);
    const [out] = X(6, 6);

    // 上段（y=19..21，紧接胯部宽度 x=-6..5，绝不穿手）
    B(v, 'leg' + L, u0, 19, -3, u1, 21, 2, P.ROBE);
    B(v, 'leg' + L, fi, 19, 2, fi, 21, 2, P.ROBE_L);
    B(v, 'leg' + L, pl, 19, -3, pl, 21, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 19, 2, pl, 21, 2, P.ROBE_D);

    // 中段（y=17..18，前中轻微开衩，外侧仍保持 5 格宽避免撞手）
    B(v, 'leg' + L, m0, 17, -3, m1, 18, 2, P.ROBE);
    B(v, 'leg' + L, fi, 18, -3, fi, 18, 2, P.ROBE);
    B(v, 'leg' + L, li, 17, 2, li, 18, 2, P.ROBE_L);
    B(v, 'leg' + L, pl, 17, -3, pl, 18, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 17, 2, pl, 18, 2, P.ROBE_D);

    // 下段 A 字外展裙摆（y=14..16，仅外缘中段柔顺外放 1 格并倒去前后棱角，侧面/背面都呈顺滑 A 字！）
    B(v, 'leg' + L, m0, 15, -3, m1, 16, 2, P.ROBE);
    B(v, 'leg' + L, m0, 14, -3, m1, 14, 2, P.ROBE_D);
    B(v, 'leg' + L, out, 15, -2, out, 16, 1, P.ROBE);
    B(v, 'leg' + L, out, 14, -2, out, 14, 1, P.ROBE_D);
    B(v, 'leg' + L, li, 15, 2, li, 16, 2, P.ROBE_L);
    B(v, 'leg' + L, pl, 14, -3, pl, 16, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 14, 2, pl, 16, 2, P.ROBE_D);
  }
}

/** 收腰胯部 + 赤红腰带、铁带扣与前垂红带 + 暗墨交领内袍 + 溜肩残锋断环扣短披风（胸肩 + 后摆 clA1） */
function torsoAndMantle(v: VoxChar, P: Pal) {
  const redL = P.RED === C.RED ? RED_L : P.SASH_L;

  // 胯部暗墨战袍（y=22..25，上窄下缓放，与 A 字裙自然顺接）
  B(v, 'hips', -5, 24, -3, 4, 25, 3, P.ROBE);
  B(v, 'hips', -6, 22, -3, 5, 23, 3, P.ROBE);
  B(v, 'hips', -5, 22, -4, 4, 25, -4, P.ROBE_D);
  B(v, 'hips', -1, 22, 3, 0, 25, 3, P.ROBE_D);

  // 纤细腰段 + 360° 环绕赤红腰带（y=26..28）
  B(v, 'spine', -5, 26, -3, 4, 31, 3, P.ROBE);
  B(v, 'spine', -5, 26, -4, 4, 28, 3, P.SASH);
  B(v, 'spine', -5, 28, -4, 4, 28, 3, P.SASH_L);
  B(v, 'spine', -5, 26, -4, 4, 26, 3, P.RED_D);
  // 前腰带微微立体突出（z=4）+ 居中偏右矩形旧铁带扣
  B(v, 'spine', -4, 26, 4, 3, 28, 4, P.SASH);
  B(v, 'spine', -4, 28, 4, 3, 28, 4, P.SASH_L);
  B(v, 'spine', -4, 26, 4, 3, 26, 4, P.RED_D);
  B(v, 'spine', -1, 26, 4, 2, 28, 4, P.IRON);
  B(v, 'spine', -1, 28, 4, 2, 28, 4, METAL_L);
  B(v, 'spine', 0, 27, 4, 1, 27, 4, METAL_D);

  // 前垂赤红腰带飘带（sashT：从带扣下方直垂至裙摆 y=14..25，利落修长）
  B(v, 'sashT', 0, 16, 4, 2, 25, 4, P.SASH);
  B(v, 'sashT', 1, 17, 4, 1, 25, 4, P.SASH_L);
  B(v, 'sashT', 0, 16, 4, 0, 25, 4, P.RED_D);
  B(v, 'sashT', 1, 14, 4, 2, 15, 4, P.SASH);
  B(v, 'sashT', 1, 14, 4, 1, 14, 4, P.RED_D);

  // 上胸暗墨交领战袍（底胎 y=32..37，自然柔顺溜肩）
  B(v, 'chest', -6, 32, -3, 5, 36, 3, P.ROBE);
  B(v, 'chest', -5, 37, -3, 4, 37, 2, P.ROBE_L);
  // 交领斜襟 + 领口暗墨内衬与极细赤红内领边
  B(v, 'chest', -2, 35, 3, 1, 37, 3, P.INNER);
  B(v, 'chest', -2, 37, 2, 1, 37, 2, P.INNER);
  B(v, 'chest', -1, 36, 3, 0, 36, 3, P.RED_D);
  B(v, 'chest', -2, 32, 3, -1, 34, 3, P.ROBE_L);
  B(v, 'spine', -2, 29, 3, -1, 31, 3, P.ROBE_L);
  B(v, 'chest', 1, 32, 3, 2, 35, 3, P.ROBE_D);

  // 残锋断环扣短披风 —— 柔顺溜肩领口 + 前胸斜披不对称残锋下摆
  // 1) 环颈领肩（贴颈不臃肿，自然向两侧溜下）
  B(v, 'chest', -5, 37, -3, 4, 37, 2, P.CAPE);
  B(v, 'chest', -4, 37, -3, 3, 37, -2, P.CAPE_L);
  B(v, 'chest', -3, 38, -3, 2, 38, -2, P.CAPE_D);
  B(v, 'chest', -4, 37, 2, -2, 37, 3, P.CAPE_L);
  B(v, 'chest', 1, 37, 2, 3, 37, 3, P.CAPE_L);
  // 2) 前胸斜披残锋短披风（左肩高、右肋低，锯齿残锋边 + 右侧断环扣）
  B(v, 'chest', -6, 35, 3, 5, 36, 3, P.CAPE);
  B(v, 'chest', -6, 34, 3, 2, 35, 3, P.CAPE);
  B(v, 'chest', -6, 33, 3, -1, 34, 3, P.CAPE);
  B(v, 'chest', -5, 32, 3, -3, 32, 3, P.CAPE_D);
  // 前胸 1 格立体折褶（z=4）
  B(v, 'chest', -5, 35, 4, 4, 36, 4, P.CAPE);
  B(v, 'chest', -5, 36, 4, -2, 36, 4, P.CAPE_L);
  B(v, 'chest', 2, 36, 4, 4, 36, 4, P.CAPE_L);
  B(v, 'chest', -5, 34, 4, 1, 34, 4, P.CAPE);
  B(v, 'chest', -4, 33, 4, -1, 33, 4, P.CAPE_D);
  B(v, 'chest', 2, 35, 4, 3, 35, 4, P.CAPE_D);
  // 胸口旧铁断环扣（x=1..2, y=35..36, z=4）
  B(v, 'chest', 1, 35, 4, 2, 36, 4, P.IRON);
  v.part('chest').set(1, 36, 4, METAL_L).set(2, 35, 4, METAL_D);
  // 前中细微 V 领露一抹深墨内领 + 赤红暗边
  B(v, 'chest', -1, 36, 4, 0, 36, 4, null);
  v.part('chest').set(-1, 37, 3, P.INNER).set(0, 37, 3, P.INNER);
  v.part('chest').set(-1, 36, 3, redL).set(0, 36, 3, P.RED_D);

  // 3) 后背残锋短披风主幅（clA1：自然展开呈柔顺三角形残锋短披，下摆错落锯齿 V 尖垂至腰带上方）
  B(v, 'chest', -6, 35, -4, 5, 36, -3, P.CAPE);
  B(v, 'chest', -5, 36, -4, 4, 36, -4, P.CAPE_L);
  B(v, 'clA1', -6, 33, -5, 5, 35, -4, P.CAPE);
  B(v, 'clA1', -7, 30, -6, 6, 33, -5, P.CAPE);
  B(v, 'clA1', -8, 30, -5, 7, 31, -5, P.CAPE_D);
  B(v, 'clA1', -7, 29, -6, 6, 29, -5, P.CAPE);
  B(v, 'clA1', -7, 29, -6, -6, 29, -6, P.CAPE_D);
  B(v, 'clA1', 5, 29, -6, 6, 29, -6, P.CAPE_D);
  B(v, 'clA1', -5, 28, -6, 4, 28, -5, P.CAPE_D);
  B(v, 'clA1', -3, 27, -6, 2, 27, -6, P.CAPE_D);
  B(v, 'clA1', -1, 26, -6, 0, 26, -6, P.CAPE_D);
  // 披风自然纵褶
  B(v, 'clA1', -4, 30, -6, -4, 34, -6, P.CAPE_L);
  B(v, 'clA1', 3, 30, -6, 3, 34, -6, P.CAPE_L);
  B(v, 'clA1', -1, 28, -6, 0, 34, -6, P.CAPE_D);

  // 纤细 2 格颈部（y=38..39）
  B(v, 'neck', -2, 38, -2, 1, 39, 1, P.SKIN);
  B(v, 'neck', -2, 38, -2, 1, 38, 1, P.SKIN_D);
}

/** 对称溜肩利落双臂：斜披残锋肩披（绝不做方砖护肩！）+ 暗墨劲袖 + 小臂深褐护腕 + 纤手 */
function arms(v: VoxChar, P: Pal) {
  // 左臂（+x）：内衬暗墨修身袖（x=6..8），肩披逐阶顺滑斜落
  B(v, 'armL', 6, 30, -2, 8, 35, 1, P.ROBE);
  // 溜肩斜披短披风（y=36 仅贴肩颈 x=6..7；y=35 外斜至 x=8；y=33..34 外斜至 x=9 并带残锋暗边）
  B(v, 'armL', 6, 36, -2, 7, 36, 1, P.CAPE_L);
  B(v, 'armL', 6, 35, -3, 8, 35, 2, P.CAPE);
  B(v, 'armL', 8, 35, -2, 8, 35, 1, P.CAPE_L);
  B(v, 'armL', 6, 33, -3, 9, 34, 2, P.CAPE);
  B(v, 'armL', 9, 34, -3, 9, 34, -3, null);
  B(v, 'armL', 9, 34, 2, 9, 34, 2, null);
  B(v, 'armL', 7, 32, -2, 9, 32, 1, P.CAPE_D);
  B(v, 'armL', 9, 31, -1, 9, 31, 0, P.CAPE_D);
  // 左小臂：暗墨袖口 + 暗褐皮质绑带护腕
  B(v, 'foreL', 6, 28, -2, 8, 29, 0, P.ROBE);
  B(v, 'foreL', 6, 22, -2, 8, 27, 0, P.BRAC);
  B(v, 'foreL', 6, 27, -2, 8, 27, 0, P.BRAC_L);
  B(v, 'foreL', 6, 24, -2, 8, 24, 0, P.BRAC_D);
  B(v, 'foreL', 6, 22, -2, 8, 22, 0, P.BRAC_D);
  B(v, 'foreL', 6, 25, 0, 8, 25, 0, P.RED_D);
  // 左护手掌
  B(v, 'handL', 6, 17, -2, 8, 21, 0, P.SKIN);
  B(v, 'handL', 8, 18, -2, 8, 20, 0, P.SKIN_D);
  B(v, 'handL', 6, 19, 1, 6, 20, 1, P.SKIN);

  // 右臂（-x，持刀手）：对称溜肩斜披短披风
  B(v, 'armR', -9, 30, -2, -7, 35, 1, P.ROBE);
  B(v, 'armR', -8, 36, -2, -7, 36, 1, P.CAPE_L);
  B(v, 'armR', -9, 35, -3, -7, 35, 2, P.CAPE);
  B(v, 'armR', -9, 35, -2, -9, 35, 1, P.CAPE_L);
  B(v, 'armR', -10, 33, -3, -7, 34, 2, P.CAPE);
  B(v, 'armR', -10, 34, -3, -10, 34, -3, null);
  B(v, 'armR', -10, 34, 2, -10, 34, 2, null);
  B(v, 'armR', -10, 32, -2, -8, 32, 1, P.CAPE_D);
  B(v, 'armR', -10, 31, -1, -10, 31, 0, P.CAPE_D);
  // 右小臂：暗墨袖口 + 暗褐皮质绑带护腕
  B(v, 'foreR', -9, 28, -2, -7, 29, 0, P.ROBE);
  B(v, 'foreR', -9, 22, -2, -7, 27, 0, P.BRAC);
  B(v, 'foreR', -9, 27, -2, -7, 27, 0, P.BRAC_L);
  B(v, 'foreR', -9, 24, -2, -7, 24, 0, P.BRAC_D);
  B(v, 'foreR', -9, 22, -2, -7, 22, 0, P.BRAC_D);
  B(v, 'foreR', -9, 25, 0, -7, 25, 0, P.RED_D);
  // 右持刀手
  B(v, 'handR', -9, 16, -2, -7, 21, 1, P.SKIN);
  B(v, 'handR', -9, 17, -2, -9, 20, 1, P.SKIN_D);
}

/** 环首刀（保持与 weapons.ts / slashArc 完全一致的挂载坐标与刀尖长度） */
function sword(v: VoxChar, P: Pal) {
  const IR_D = 0x2a2e38, IR = 0x464c5a, IR_L = 0x6c7486, GR_D = 0x181922, GR_L = 0x2c2f3f;
  const BL_E = 0xf4f8ff, BL_M = 0xbecad8, BL_S = 0x525c6e;
  B(v, 'handR', -8, 18, -2, -7, 19, 1, null);
  B(v, 'weapon', -8, 18, -3, -8, 19, 3, GR_D);
  B(v, 'weapon', -8, 18, -1, -8, 19, -1, GR_L);
  B(v, 'weapon', -8, 18, 1, -8, 19, 1, GR_L);
  B(v, 'weapon', -8, 17, -7, -8, 17, -4, IR_D);
  B(v, 'weapon', -8, 20, -7, -8, 20, -4, IR_L);
  B(v, 'weapon', -8, 18, -7, -8, 19, -7, IR);
  B(v, 'weapon', -8, 18, -4, -8, 19, -4, IR);
  B(v, 'weapon', -8, 17, 4, -8, 17, 4, IR_D);
  B(v, 'weapon', -8, 18, 4, -8, 19, 4, IR);
  B(v, 'weapon', -8, 20, 4, -8, 20, 4, IR_L);
  B(v, 'swTassel', -8, 12, -6, -8, 12, -5, P.RED_D);
  B(v, 'swTassel', -8, 13, -6, -8, 14, -5, P.RED);
  B(v, 'swTassel', -8, 15, -6, -8, 16, -5, RED_L);
  B(v, 'blade', -9, 16, 5, -7, 16, 5, IR_D);
  B(v, 'blade', -9, 17, 5, -7, 19, 5, IR);
  B(v, 'blade', -9, 20, 5, -7, 20, 5, IR_L);
  B(v, 'blade', -8, 17, 6, -8, 17, 32, BL_E);
  B(v, 'blade', -8, 18, 6, -8, 18, 32, BL_M);
  B(v, 'blade', -8, 19, 6, -8, 19, 32, BL_S);
  B(v, 'blade', -8, 18, 33, -8, 19, 34, BL_E);
  B(v, 'blade', -8, 19, 35, -8, 19, 35, BL_E);
}

/** 干净平脸 + 柔顺清瘦鹅蛋颌 + 3 阶赤红遮眼布 + 精细阶梯银白发冠、分缝刘海与垂颊鬓发 */
function sculptedHead(v: VoxChar, P: Pal, o: { knotY?: number; crownTip?: boolean } = {}) {
  const redL = P.RED === C.RED ? RED_L : P.SASH_L;
  B(v, 'neck', -2, 40, -2, 1, 41, 1, null);

  // 干净平脸与顺滑鹅蛋下颌（零锯齿缺口：y=43..45 宽 10 格，y=42 收 8 格，y=41 收 6 格，y=40 收 4 格，z=5 平整正面）
  CBox(v, 'head', -3, 40, -3, 2, 40, 4, P.SKIN, 1);
  CBox(v, 'head', -4, 41, -4, 3, 41, 5, P.SKIN, 1);
  CBox(v, 'head', -5, 42, -5, 4, 42, 5, P.SKIN, 2);
  CBox(v, 'head', -5, 43, -5, 4, 44, 5, P.SKIN, 1);
  for (const y of [42, 43, 44]) CBox(v, 'head', -6, y, -6, 5, y, -3, P.HAIR, 2);
  B(v, 'head', -4, 41, -5, 3, 41, -4, P.HAIR_D);
  CBox(v, 'head', -6, 45, -6, 5, 50, 5, P.SKIN, 2);
  CBox(v, 'head', -6, 45, -6, 5, 50, -3, P.HAIR, 2);

  // 3 阶赤红遮眼布（y=45..48）+ 后脑绳结
  v.part('head');
  for (const y of [45, 46, 47, 48]) {
    for (let x = -6; x <= 5; x++) for (let z = -7; z <= 6; z++) {
      const ex = Math.min(x - (-6), 5 - x), ez = Math.min(z - (-7), 6 - z);
      if (ex + ez < 2) continue;
      const inX = Math.min(x - (-5), 4 - x), inZ = Math.min(z - (-6), 5 - z);
      if (x >= -5 && x <= 4 && z >= -6 && z <= 5 && (inX + inZ >= 2)) continue;
      v.set(x, y, z, y === 48 && z >= 2 ? redL : y === 45 ? P.RED_D : P.RED);
    }
  }
  const ky = (o.knotY ?? 46) - 1;
  B(v, 'head', -2, ky, -8, 1, ky + 3, -8, P.RED);
  B(v, 'head', -2, ky + 3, -8, 1, ky + 3, -8, redL);

  // 饱满圆润银白发冠（y=49..55，完整封闭，戴笠拆帽后依旧完美）
  CBox(v, 'head', -7, 49, -7, 6, 51, 6, P.HAIR, 3);
  CBox(v, 'head', -6, 52, -6, 5, 52, 5, P.HAIR, 2);
  CBox(v, 'head', -5, 53, -5, 4, 54, 4, P.HAIR, 2);
  CBox(v, 'head', -4, 55, -4, 3, 55, 3, P.HAIR_L, 2);
  if (o.crownTip) B(v, 'head', -2, 56, -2, 1, 56, 1, P.HAIR_L);

  // 精细阶梯银白发丝沟槽（前额分缝刘海 + 顶冠发束明暗 + 后脑垂发纹理）
  B(v, 'head', -3, 54, 2, -2, 54, 4, P.HAIR_L);
  B(v, 'head', 1, 54, 2, 2, 54, 4, P.HAIR_L);
  B(v, 'head', -4, 53, 4, -3, 53, 5, P.HAIR_L);
  B(v, 'head', 2, 53, 4, 3, 53, 5, P.HAIR_L);
  B(v, 'head', -1, 52, 5, 0, 52, 5, P.HAIR_D);
  // 前额阶梯分缝刘海（略微垂压赤红遮眼布上沿，层次锐利）
  B(v, 'head', -2, 49, 6, 1, 49, 6, null);
  v.part('head')
    .set(-4, 51, 6, P.HAIR_L).set(-3, 51, 6, P.HAIR).set(-2, 51, 6, P.HAIR_L)
    .set(1, 51, 6, P.HAIR_L).set(2, 51, 6, P.HAIR).set(3, 51, 6, P.HAIR_L)
    .set(-1, 50, 6, P.HAIR).set(0, 50, 6, P.HAIR)
    .set(-4, 50, 6, P.HAIR_D).set(3, 50, 6, P.HAIR_D)
    .set(-3, 49, 6, P.HAIR_L).set(2, 49, 6, P.HAIR_L)
    // 细碎刘海尖微搭红布上沿
    .set(-3, 48, 6, P.HAIR_L).set(2, 48, 6, P.HAIR_L)
    .set(-4, 48, 6, P.HAIR).set(3, 48, 6, P.HAIR)
    .set(-5, 48, 5, P.HAIR).set(4, 48, 5, P.HAIR)
    .set(-5, 47, 5, P.HAIR_D).set(4, 47, 5, P.HAIR_D);

  // 后脑发束纹理
  B(v, 'head', -5, 43, -7, 4, 51, -7, P.HAIR);
  B(v, 'head', -3, 43, -7, -3, 51, -7, P.HAIR_D);
  B(v, 'head', 0, 43, -7, 0, 51, -7, P.HAIR_D);
  B(v, 'head', 2, 43, -7, 2, 51, -7, P.HAIR_D);
  B(v, 'head', -1, 45, -7, -1, 52, -7, P.HAIR_L);

  // 纤长贴颊鬓发（hairL / hairR：贴近清瘦鹅蛋脸，零悬空外扩）
  for (const s of [-1, 1] as const) {
    const ox = s > 0 ? 5 : -6;
    const hp = s > 0 ? 'hairL' : 'hairR';
    B(v, 'head', ox, 49, 4, ox, 50, 4, P.HAIR);
    B(v, hp, ox, 40, 4, ox, 48, 4, P.HAIR);
    B(v, hp, ox, 43, 4, ox, 47, 4, P.HAIR_L);
    B(v, hp, ox, 37, 4, ox, 39, 4, P.HAIR_D);
    B(v, hp, ox, 41, 3, ox, 46, 3, P.HAIR_D);
  }
}

/** 居中银白高马尾 + 飘逸收尖双赤带（脱笠版高扎于顶冠、戴笠版从后檐下方零穿帽自然垂落） */
function ponytailAndRibbons(v: VoxChar, P: Pal, mode: 'tie' | 'hat') {
  const redL = P.RED === C.RED ? RED_L : P.SASH_L;

  if (mode === 'tie') {
    // 1) 顶冠高扎马尾根部与赤红发圈（严格位于 z=-9..-5，不覆写 head 发冠，保证脱笠/戴笠 head 体素数 100% 一致）
    B(v, 'hat', -2, 55, -7, 1, 56, -5, P.RED);
    B(v, 'hat', -2, 56, -7, 1, 56, -5, redL);
    B(v, 'hat', -3, 54, -9, 2, 55, -6, P.RED);
    B(v, 'hat', -3, 54, -9, 2, 54, -6, P.RED_D);
    B(v, 'hat', -4, 54, -9, -4, 55, -8, P.RED);
    B(v, 'hat', 3, 54, -9, 3, 55, -8, P.RED);

    // 2) 立体弧形高马尾（hrA1 -> hrA2 -> hrA3：饱满上拱 + 阶梯发束纵纹 + 飘逸多阶收尖）
    B(v, 'hrA1', -2, 57, -9, 1, 59, -6, P.HAIR);
    B(v, 'hrA1', -1, 58, -9, 0, 60, -7, P.HAIR_L);
    B(v, 'hrA1', -2, 57, -6, 1, 57, -6, P.HAIR_L);
    // 主束上段（y=46..57）
    B(v, 'hrA1', -3, 46, -11, 2, 56, -9, P.HAIR);
    B(v, 'hrA1', -2, 46, -12, 1, 56, -12, P.HAIR_L);
    B(v, 'hrA1', -3, 46, -11, -3, 55, -10, P.HAIR_D);
    B(v, 'hrA1', 2, 46, -11, 2, 55, -10, P.HAIR_D);
    B(v, 'hrA1', 0, 46, -12, 0, 56, -12, P.HAIR_D);
    // 中段（y=37..45，微收 4~5 格）
    B(v, 'hrA2', -3, 40, -11, 2, 45, -10, P.HAIR);
    B(v, 'hrA2', -2, 37, -11, 1, 39, -10, P.HAIR);
    B(v, 'hrA2', -2, 37, -12, 1, 45, -12, P.HAIR_L);
    B(v, 'hrA2', -3, 40, -11, -3, 45, -10, P.HAIR_D);
    B(v, 'hrA2', 2, 40, -11, 2, 45, -10, P.HAIR_D);
    B(v, 'hrA2', 0, 37, -12, 0, 45, -12, P.HAIR_D);
    // 尾段分缕收尖（y=29..36）
    B(v, 'hrA3', -2, 33, -11, 1, 36, -10, P.HAIR);
    B(v, 'hrA3', -1, 33, -12, 0, 36, -12, P.HAIR_L);
    B(v, 'hrA3', -1, 30, -11, 0, 32, -10, P.HAIR);
    B(v, 'hrA3', -1, 29, -11, -1, 30, -11, P.HAIR_D);

    // 3) 纤细飘逸双赤带（由发圈向颈肩微微外展，下段收细至 1 格飘尾，灵动不呆板）
    B(v, 'bfA1', 3, 46, -10, 4, 52, -9, P.RED);
    B(v, 'bfA1', 4, 43, -9, 4, 51, -9, redL);
    B(v, 'bfA2', 3, 35, -10, 4, 42, -10, P.RED);
    B(v, 'bfA2', 4, 35, -10, 4, 41, -10, P.RED_D);
    B(v, 'bfA3', 3, 29, -10, 3, 34, -10, P.RED);
    B(v, 'bfA3', 3, 27, -10, 3, 28, -10, P.RED_D);

    B(v, 'bfB1', -5, 46, -10, -4, 52, -9, P.RED);
    B(v, 'bfB1', -5, 43, -9, -5, 51, -9, redL);
    B(v, 'bfB2', -5, 34, -10, -4, 42, -10, P.RED);
    B(v, 'bfB2', -4, 30, -10, -4, 33, -10, P.RED_D);
  } else {
    // 戴笠版：马尾与双赤带严格自后檐下方（y<=48）垂落，零穿帽且保留标志性白马尾 + 纤细双红带
    // 发圈挂在 hrA1 且严格位于 z=-9（不覆盖 head 的 z=-8 蒙眼布结），保证 head 网格与 fine_white 100% 一致
    B(v, 'hrA1', -2, 47, -9, 1, 48, -9, P.RED);
    B(v, 'hrA1', -2, 48, -9, 1, 48, -9, redL);

    B(v, 'hrA1', -3, 40, -11, 2, 48, -9, P.HAIR);
    B(v, 'hrA1', -2, 40, -12, 1, 47, -12, P.HAIR_L);
    B(v, 'hrA1', -3, 40, -11, -3, 48, -10, P.HAIR_D);
    B(v, 'hrA1', 2, 40, -11, 2, 48, -10, P.HAIR_D);
    B(v, 'hrA1', 0, 40, -12, 0, 47, -12, P.HAIR_D);

    B(v, 'hrA2', -2, 33, -11, 1, 39, -10, P.HAIR);
    B(v, 'hrA2', -1, 33, -12, 0, 39, -12, P.HAIR_L);
    B(v, 'hrA2', -2, 33, -11, -2, 39, -10, P.HAIR_D);

    B(v, 'hrA3', -1, 28, -11, 0, 32, -10, P.HAIR);
    B(v, 'hrA3', -1, 27, -11, -1, 28, -11, P.HAIR_D);

    // 纤细双赤带（正面颈侧隐约透出一缕红带，背面收细飘垂）
    B(v, 'bfA1', 3, 42, -10, 4, 48, -8, P.RED);
    B(v, 'bfA1', 4, 40, -8, 4, 47, -8, redL);
    B(v, 'bfA2', 3, 33, -10, 4, 39, -10, P.RED);
    B(v, 'bfA2', 4, 33, -10, 4, 38, -10, P.RED_D);
    B(v, 'bfA3', 3, 28, -10, 3, 32, -10, P.RED);
    B(v, 'bfA3', 3, 26, -10, 3, 27, -10, P.RED_D);

    B(v, 'bfB1', -5, 42, -10, -4, 48, -8, P.RED);
    B(v, 'bfB1', -5, 40, -8, -5, 47, -8, redL);
    B(v, 'bfB2', -5, 32, -10, -4, 39, -10, P.RED);
    B(v, 'bfB2', -4, 28, -10, -4, 31, -10, P.RED_D);
  }
}

/** 沧桑暗竹斗笠：低檐宽笠、层叠暗褐竹体素圆锥、同心编织暗箍、放射竹骨纹理、磕旧铁顶与前右檐剑斩缺口，严格零穿帽 */
function buildBambooHat(
  v: VoxChar,
  cols: { main: number; dark: number; deep: number; lite: number; crown: number },
) {
  const cx = -0.5, cz = -0.5;
  // 低檐压眉（外檐落至 y=49，笠顶铁帽 y=59..60），既酷又完全包覆发冠零穿帽
  const tiers: Array<{ y: number; rOut: number; rIn: number; rib?: boolean }> = [
    { y: 49, rOut: 19.0, rIn: 14.5, rib: true },
    { y: 50, rOut: 18.2, rIn: 9.8 },
    { y: 51, rOut: 16.0, rIn: 8.6, rib: true },
    { y: 52, rOut: 13.8, rIn: 7.6 },
    { y: 53, rOut: 11.8, rIn: 6.6, rib: true },
    { y: 54, rOut: 9.8, rIn: 5.4 },
    { y: 55, rOut: 8.0, rIn: 4.0, rib: true },
    { y: 56, rOut: 6.2, rIn: 0 },
    { y: 57, rOut: 4.6, rIn: 0, rib: true },
    { y: 58, rOut: 3.1, rIn: 0 },
    { y: 59, rOut: 2.0, rIn: 0 },
    { y: 60, rOut: 1.2, rIn: 0 },
  ];

  v.part('hat');
  for (const t of tiers) {
    const rad = Math.ceil(t.rOut) + 1;
    for (let x = -rad; x <= rad; x++) {
      for (let z = -rad; z <= rad; z++) {
        const dx = x - cx, dz = z - cz;
        const d = Math.hypot(dx, dz);
        if (d > t.rOut || d < t.rIn) continue;
        // 绝不覆写下方完整白发冠（确保拆帽露完整头型，且外半径远超发冠实现零穿帽）
        if (v.get(x, t.y, z)) continue;

        // 剑斩缺口：前右檐（视角左侧 x=-17..-13, z=5..9, y=49..50）切出利落斜口
        const isNotch =
          (t.y === 49 || t.y === 50) &&
          x <= -13 && x >= -18 && z >= 5 && z <= 9 &&
          d >= 15.0 && (x + z <= -6);
        if (isNotch) continue;

        // 磕旧铁顶（y=58..60）
        if (t.y >= 59) {
          const ironCol = t.y === 60 ? METAL_L : (d > 1.5 ? METAL_D : cols.crown);
          v.set(x, t.y, z, ironCol);
          continue;
        }

        // 底层外檐暗影包边（y=49）
        if (t.y === 49) {
          v.set(x, t.y, z, d > t.rOut - 1.5 ? cols.deep : cols.dark);
          continue;
        }

        // 8 条放射竹骨暗纹 + 同心竹编环箍 + 磨损高光
        const ang = Math.atan2(dz, dx);
        const spoke = Math.abs(Math.sin(ang * 4));
        const isSpoke = spoke < 0.13 && d > 3.0;
        const isOuterEdge = d > t.rOut - 1.15;
        let c = cols.main;
        if (isOuterEdge) c = t.rib ? cols.deep : cols.dark;
        else if (t.rib) c = isSpoke ? cols.deep : cols.dark;
        else if (isSpoke) c = cols.dark;
        else if ((t.y === 52 || t.y === 54 || t.y === 56) && d < t.rOut - 1.2) c = cols.lite;
        // 剑斩缺口边缘做焦旧暗边
        if (t.y === 50 && x <= -12 && x >= -18 && z >= 4 && z <= 10 && d >= 14.2) c = cols.deep;
        v.set(x, t.y, z, c);
      }
    }
  }
}

/** 根据外部皮肤调色板自动派生短披风与护腕色阶，保证典藏行头配色统一 */
function resolvePalette(override?: Partial<Pal>): Pal {
  const base: Pal = { ...C, ...override };
  if (override) {
    if (override.ROBE != null && override.CAPE == null) base.CAPE = override.ROBE;
    if (override.ROBE_L != null && override.CAPE_L == null) base.CAPE_L = override.ROBE_L;
    if (override.ROBE_D != null && override.CAPE_D == null) base.CAPE_D = override.ROBE_D;
    if (override.BOOT != null && override.BOOT_D == null) base.BOOT_D = override.BOOT;
    if (override.WRAP_D != null && override.BRAC == null) base.BRAC = override.WRAP_D;
  }
  return base;
}

// ================================================================== 1. 脱笠·白发（影之刃零酷装精细体素）
export function buildWhiteFine(palOverride?: Partial<Pal>): VoxChar {
  const v = new VoxChar(CELL / 2);
  const P = resolvePalette(palOverride);
  skeleton(v, 'tie');
  legs(v, P);
  torsoAndMantle(v, P);
  arms(v, P);
  sword(v, P);
  sculptedHead(v, P, { knotY: 47, crownTip: true });
  ponytailAndRibbons(v, P, 'tie');
  return v;
}

// ================================================================== 2. 戴笠·沧桑暗竹斗笠（精细体素）
export function buildHatFine(opts?: { pal?: Partial<Pal>; straw?: [number, number, number, number]; crown?: number }): VoxChar {
  const v = new VoxChar(CELL / 2);
  const P = resolvePalette(opts?.pal);
  skeleton(v, 'hat');
  legs(v, P);
  torsoAndMantle(v, P);
  arms(v, P);
  sword(v, P);
  sculptedHead(v, P, { knotY: 47, crownTip: true });
  ponytailAndRibbons(v, P, 'hat');
  buildBambooHat(v, {
    main: opts?.straw?.[0] ?? BAMBOO.MAIN,
    dark: opts?.straw?.[1] ?? BAMBOO.DARK,
    deep: opts?.straw?.[2] ?? BAMBOO.DEEP,
    lite: opts?.straw?.[3] ?? BAMBOO.LITE,
    crown: opts?.crown ?? BAMBOO.IRON,
  });
  return v;
}

// ================================================================== 典藏行头（雪夜白蓑 / 玄铁短氅 / 朱缨赤客）
export function buildSnowFine(): VoxChar {
  return buildHatFine({
    pal: {
      ROBE: 0xdce4ee, ROBE_L: 0xf4f8ff, ROBE_D: 0x9aa8bc,
      CAPE: 0xe6edf6, CAPE_L: 0xfafdff, CAPE_D: 0xaab8cc,
      INNER: 0x2a3444, SASH: 0xc82c26, SASH_L: 0xe4463c,
      WRAP: 0xc2ccd8, WRAP_D: 0x8694a8, TROU: 0x222a38,
      BRAC: 0x323a48, BRAC_L: 0x4c586c, BRAC_D: 0x1c222c,
      BOOT: 0x282d3a, BOOT_L: 0x404a5e, BOOT_D: 0x181c24,
      RED: 0xc82c26, RED_D: 0x821818,
    },
    straw: [0xe6eef6, 0xa8b8cc, 0x76889e, 0xf8fcff],
    crown: 0xb8302a,
  });
}

export function buildObsidianFine(): VoxChar {
  return buildHatFine({
    pal: {
      ROBE: 0x1d1e24, ROBE_L: 0x383b46, ROBE_D: 0x101116,
      CAPE: 0x272830, CAPE_L: 0x424552, CAPE_D: 0x14151c,
      INNER: 0x8c6830, SASH: 0xb88634, SASH_L: 0xe4b862,
      WRAP: 0x3a3634, WRAP_D: 0x221f1e, TROU: 0x14151a,
      BRAC: 0x282422, BRAC_L: 0x463d34, BRAC_D: 0x161414,
      BOOT: 0x1a171c, BOOT_L: 0x36303a, BOOT_D: 0x0e0d12,
      RED: 0xd09a40, RED_D: 0x82581c,
    },
    straw: [0x262830, 0x16171d, 0x0e0f14, 0xc89642],
    crown: 0xe6b860,
  });
}

export function buildCrimsonFine(): VoxChar {
  return buildWhiteFine({
    ROBE: 0x8e2220, ROBE_L: 0xb83630, ROBE_D: 0x561212,
    CAPE: 0x6c1a1c, CAPE_L: 0x92282a, CAPE_D: 0x420e10,
    INNER: 0x1c1a20, SASH: 0x1a1820, SASH_L: 0xd29c46,
    WRAP: 0xd8d0c0, WRAP_D: 0x988e7e, TROU: 0x18161e,
    BRAC: 0x2c1c1e, BRAC_L: 0x4a2e30, BRAC_D: 0x180e10,
    BOOT: 0x261a1c, BOOT_L: 0x442e32, BOOT_D: 0x140e10,
    RED: 0xe6be68, RED_D: 0x9c7428,
  });
}

export const FINE_WHITE: ModelDef = { id: 'fine_white', name: '白发', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: () => buildWhiteFine() };
export const FINE_HAT: ModelDef = { id: 'fine_hat', name: '斗笠', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: () => buildHatFine() };
export const FINE_SNOW: ModelDef = { id: 'fine_snow', name: '雪夜白蓑', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: buildSnowFine };
export const FINE_OBSIDIAN: ModelDef = { id: 'fine_obsidian', name: '玄铁短氅', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: buildObsidianFine };
export const FINE_CRIMSON: ModelDef = { id: 'fine_crimson', name: '朱缨赤客', group: '职业', role: '蒙眼女刀客', line: '', kind: 'biped', attack: 'dual', tip: 38, build: buildCrimsonFine };
