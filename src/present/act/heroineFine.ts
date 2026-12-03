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
  // 银白发丝（暖银白三阶，立体刻画发束沟槽）
  HAIR: 0xe8e4e0, HAIR_L: 0xf6f3ee, HAIR_D: 0xbab4ae,
  // 赤红遮眼布、发带、双赤带、腰带与垂带（沉稳朱赤，还原设定图质感）
  RED: 0xbc322b, RED_D: 0x7c1c1a,
  // 深墨冷灰交领战袍与 A 字长裙（冷黑灰，与暖烟褐短披风拉开清晰材质与明度差）
  ROBE: 0x33323a, ROBE_L: 0x4b4955, ROBE_D: 0x201f26,
  // 残锋短披风（暖烟褐灰粗布，整片锥形斜披，非肩甲/胸甲）
  CAPE: 0x6a5c52, CAPE_L: 0x857569, CAPE_D: 0x463c36,
  // 深墨内衬、米白绑腿、赤红腰布与暗褐皮带/护腕
  INNER: 0x222128, WRAP: 0xe2dacb, WRAP_D: 0xb0a594,
  SASH: 0xbc322b, SASH_L: 0xd8483c,
  BRAC: 0x4e3b2f, BRAC_L: 0x6a5242, BRAC_D: 0x2e221b,
  // 干净平脸肤色、暗褐黑紧身裤、棕褐短靴与旧铁扣件
  SKIN: 0xf0ccb0, SKIN_D: 0xd0a486,
  TROU: 0x2b2624,
  BOOT: 0x5d3f2c, BOOT_L: 0x78543d, BOOT_D: 0x39251a,
  EDGE: 0xf2f6fc, STEEL: 0x949eae, IRON: 0x8e8882,
} as const;

type Pal = { -readonly [K in keyof typeof C]: number };

const RED_L = 0xdc4a3e;
const METAL_L = 0xc8c2ba;
const METAL_D = 0x383432;
const BAMBOO = {
  MAIN: 0x5c4a3c,
  DARK: 0x3d3027,
  DEEP: 0x281f19,
  LITE: 0x8e6f52,
  IRON: 0x5a5658,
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

/** 棕褐铁头短靴（y=0..4）+ 高筒米白交错绑腿（y=5..9）+ 束口暗褐短裤（y=10..12）+ 流畅 A 字斜襟战裙（y=13..21） */
function legs(v: VoxChar, P: Pal) {
  for (const s of [1, -1] as const) {
    const L = s > 0 ? 'L' : 'R';
    const X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-1 - b, -1 - a]);
    const [x0, x1] = X(2, 5);
    const [s0, s1] = X(2, 4);

    // 棕褐短靴（厚深底 y=0、靴身 y=1..3、旧铁包头 z=4..5、翻边靴口 y=4）
    B(v, 'foot' + L, x0, 0, -2, x1, 0, 5, P.BOOT_D);
    B(v, 'foot' + L, x0, 1, -2, x1, 1, 3, P.BOOT);
    B(v, 'foot' + L, x0, 1, 4, x1, 1, 5, P.IRON);
    B(v, 'foot' + L, x0, 2, -2, x1, 3, 2, P.BOOT);
    B(v, 'foot' + L, x0, 2, 3, x1, 2, 4, METAL_D);
    const [tc0, tc1] = X(3, 4);
    B(v, 'foot' + L, tc0, 2, 4, tc1, 2, 4, METAL_L);
    B(v, 'foot' + L, x0, 3, -2, x1, 3, 2, P.BOOT_L);

    B(v, 'shin' + L, x0, 4, -2, x1, 4, 1, P.BOOT_L);
    B(v, 'shin' + L, x0, 4, -2, x1, 4, -2, P.BOOT_D);

    // 高筒米白交错绑腿（y=5..9，纤瘦 3 格宽 + 清晰斜缠绑带暗纹）
    B(v, 'shin' + L, s0, 5, -2, s1, 9, 1, P.WRAP);
    B(v, 'shin' + L, s0, 5, -2, s1, 5, 1, P.WRAP_D);
    B(v, 'shin' + L, s0, 7, -2, s1, 7, 1, P.WRAP_D);
    B(v, 'shin' + L, s0, 9, -2, s1, 9, 1, P.WRAP_D);
    const [cx0, cx1] = X(2, 2);
    const [ox0, ox1] = X(4, 4);
    B(v, 'shin' + L, cx0, 6, 1, cx1, 6, 1, P.WRAP_D);
    B(v, 'shin' + L, ox0, 8, 1, ox1, 8, 1, P.WRAP_D);

    // 束口暗褐黑武裤（y=10..12 微露于 A 字裙摆之下，y=10 做一圈束腿收口）
    B(v, 'shin' + L, x0, 10, -2, x1, 11, 1, P.TROU);
    B(v, 'shin' + L, s0, 10, -2, s1, 10, 1, P.ROBE_D);
    B(v, 'leg' + L, x0, 12, -2, x1, 21, 1, P.TROU);

    // 流畅 A 字外展暗墨长裙（球窝内插结构：y=20..22 内收 1 格藏进 hips 外裙壳内，抬腿/待机前后摆动绝不裂开露顶面！）
    const [u0, u1] = X(0, 5);
    const [in0, in1] = X(0, 4);
    const [m0, m1] = X(0, 6);
    const [w0] = X(0, 7);
    const [o6] = X(6, 6);
    const [o7] = X(7, 7);
    const [pl] = X(3, 3);

    // 顶段球窝内插（y=20..22，前后收至 z=-2..2、外侧收至 5 格宽，藏于 hips y=20..25 罩裙内部，杜绝任何角度裂出横缝）
    B(v, 'leg' + L, in0, 20, -2, in1, 22, 2, P.ROBE);
    B(v, 'leg' + L, pl, 20, -2, pl, 22, -2, P.ROBE_D);
    B(v, 'leg' + L, pl, 20, 2, pl, 22, 2, P.ROBE_D);

    // 上段（y=18..19，紧接 hips 下摆自然顺出，零突兀阶梯）
    B(v, 'leg' + L, u0, 18, -3, u1, 19, 3, P.ROBE);
    B(v, 'leg' + L, u0, 19, -3, u1, 19, -3, P.ROBE_D);
    B(v, 'leg' + L, u0, 19, 3, u1, 19, 3, P.ROBE);
    B(v, 'leg' + L, pl, 18, -3, pl, 19, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 18, 3, pl, 19, 3, P.ROBE_D);

    // 中段（y=16..17，顺滑外展至 x=-7..6，前后倒角圆润）
    B(v, 'leg' + L, u0, 16, -3, u1, 17, 3, P.ROBE);
    B(v, 'leg' + L, o6, 16, -2, o6, 17, 2, P.ROBE);
    B(v, 'leg' + L, pl, 16, -3, pl, 17, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 16, 3, pl, 17, 3, P.ROBE_D);

    // 下段（y=13..15，流畅 A 字外展至 x=-8..7，底部 1 格暗影滚边）
    B(v, 'leg' + L, m0, 14, -3, m1, 15, 3, P.ROBE);
    B(v, 'leg' + L, m0, 13, -3, m1, 13, 3, P.ROBE_D);
    B(v, 'leg' + L, o7, 14, -2, o7, 15, 2, P.ROBE);
    B(v, 'leg' + L, o7, 13, -2, o7, 13, 2, P.ROBE_D);
    B(v, 'leg' + L, pl, 13, -3, pl, 15, -3, P.ROBE_D);
    B(v, 'leg' + L, pl, 13, 3, pl, 15, 3, P.ROBE_D);
    // 消除四角尖棱使裙摆侧面也呈顺滑锥面
    B(v, 'leg' + L, o6, 13, -3, o6, 15, -3, null);
    B(v, 'leg' + L, o6, 13, 3, o6, 15, 3, null);
    // 右侧裙片前襟刻画设定图标志性的斜襟叠缝（由中腰斜落向左下摆）
    if (s < 0) {
      for (let i = 0; i <= 5; i++) {
        const yy = 19 - i;
        const xx = Math.max(w0, -2 - Math.floor(i * 0.65));
        v.part('legR').set(xx, yy, 3, P.ROBE_D);
        if (xx - 1 >= w0) v.part('legR').set(xx - 1, yy, 3, P.ROBE_L);
      }
    }
  }
}

/** 收腰胯部 + 叠层赤布皮带与铁扣 + 暗墨交领内袍 + 整片锥形斜披残锋布披肩（单壳通体落肩，绝不拆成肩甲/胸甲！） */
function torsoAndMantle(v: VoxChar, P: Pal) {
  // 1) 胯部暗墨战袍（y=20..25：y=23..25 实心收腰接髋，y=20..22 做 1 格中空罩裙外环覆过髋关节，保留内部 legL/legR 球窝体素绝不覆盖！）
  B(v, 'hips', -5, 24, -3, 4, 25, 3, P.ROBE);
  B(v, 'hips', -6, 23, -3, 5, 23, 3, P.ROBE);
  B(v, 'hips', -6, 23, -3, -6, 23, -3, null);
  B(v, 'hips', 5, 23, -3, 5, 23, -3, null);
  B(v, 'hips', -6, 23, 3, -6, 23, 3, null);
  B(v, 'hips', 5, 23, 3, 5, 23, 3, null);
  // 中空罩裙外环（y=20..22，仅外圈 1 格厚，内部 x=-5..4, z=-2..2 留给 legL/legR 球窝自由摆动零穿模零裂缝）
  B(v, 'hips', -5, 20, 3, 4, 22, 3, P.ROBE);
  B(v, 'hips', -5, 20, -3, 4, 22, -3, P.ROBE);
  B(v, 'hips', -6, 20, -2, -6, 22, 2, P.ROBE);
  B(v, 'hips', 5, 20, -2, 5, 22, 2, P.ROBE);
  // 胯部斜襟暗线续接（y=20..24 平顺衔接 legR 斜襟）
  v.part('hips')
    .set(0, 24, 3, P.ROBE_D).set(-1, 24, 3, P.ROBE_L)
    .set(0, 23, 3, P.ROBE_D).set(-1, 23, 3, P.ROBE_L)
    .set(-1, 22, 3, P.ROBE_D).set(-2, 22, 3, P.ROBE_L)
    .set(-1, 21, 3, P.ROBE_D).set(-2, 21, 3, P.ROBE_L)
    .set(-2, 20, 3, P.ROBE_D).set(-3, 20, 3, P.ROBE_L);

  // 2) 纤细收腰（x=-4..3，宽 8 格）+ 设定图双层腰带（上下露赤红布边 + 中央深褐皮带 + 偏右空心铁扣）
  B(v, 'spine', -4, 26, -3, 3, 31, 2, P.ROBE);
  // 上下露赤红腰布边（y=28 顶边 / y=26 底边）
  CBox(v, 'spine', -5, 28, -3, 4, 28, 3, P.SASH, 1);
  CBox(v, 'spine', -5, 26, -3, 4, 26, 3, P.SASH, 1);
  B(v, 'spine', -4, 28, 3, 3, 28, 3, P.SASH_L);
  B(v, 'spine', -4, 26, 3, 3, 26, 3, P.RED_D);
  // 中央深褐皮带（y=27 环绕腰间）
  CBox(v, 'spine', -5, 27, -3, 4, 27, 3, P.BRAC, 1);
  B(v, 'spine', -4, 27, 3, 3, 27, 3, P.BRAC_L);
  // 偏右空心方形旧铁带扣（x=0..2, y=26..28, z=4，框内透出深褐皮带）
  B(v, 'spine', 0, 26, 4, 2, 28, 4, P.IRON);
  B(v, 'spine', 0, 28, 4, 2, 28, 4, METAL_L);
  v.part('spine').set(1, 27, 4, P.BRAC_D);

  // 前垂赤红布带（sashT：从铁带扣下方直垂至裙摆底边 y=13..25）
  B(v, 'sashT', 1, 13, 4, 2, 25, 4, P.SASH);
  B(v, 'sashT', 2, 14, 4, 2, 25, 4, P.SASH_L);
  B(v, 'sashT', 1, 13, 4, 1, 13, 4, P.RED_D);

  // 3) 瘦削暗墨上身内袍底胎（y=32..37，深墨冷灰，正面右胸清晰露于斜披肩之下）
  B(v, 'chest', -5, 32, -3, 4, 37, 2, P.ROBE);
  B(v, 'chest', -4, 32, 3, 3, 36, 3, P.ROBE);
  B(v, 'chest', 1, 32, 3, 2, 35, 3, P.ROBE_L);
  // 立领暗墨交领（y=38..39 环颈立起，正面中缝留干净 V 字露颈）
  CBox(v, 'chest', -3, 38, -3, 2, 38, 2, P.ROBE_D, 1);
  B(v, 'chest', -2, 38, -2, 1, 38, 1, null);
  B(v, 'chest', -1, 38, 2, 0, 38, 2, null);
  B(v, 'chest', -3, 39, -3, 2, 39, -2, P.ROBE);
  B(v, 'chest', -3, 39, -1, -3, 39, 1, P.ROBE);
  B(v, 'chest', 2, 39, -1, 2, 39, 1, P.ROBE);

  // 4) 整片锥形斜披残锋布披肩（单壳空心布斗篷，全部建于 chest，零肩甲缝隙！顺重力自然斜披双肩）
  // 侧面与背面呈密实无缝薄布罩，双袖根部深藏于披肩空腔内、从袖口拱形下摆自然探出，待机/走路均零穿模
  const cx = -0.5;
  const cz = -0.5;
  const coneDims = (y: number): [number, number] => {
    switch (y) {
      case 38: return [5.0, 3.4];
      case 37: return [6.9, 4.0];
      case 36: return [8.4, 4.5];
      case 35: return [9.6, 4.9];
      case 34: return [10.4, 5.1];
      case 33: return [10.8, 5.2];
      case 32: return [10.7, 5.2];
      case 31: return [10.5, 5.1];
      default: return [10.2, 5.0];
    }
  };
  // 下摆高度函数：正面左胸低垂至 y=30..31 形成鲜明大斜角披覆，45° 斜切直上右锁骨断环扣；
  // 两侧臂窝（|x+0.5|>=7.5, z=-2..1）柔和上拱至 y=33..34 让双袖从下方自然垂出零穿模；背面垂落至赤带上方
  const hemYAt = (x: number, z: number): number => {
    const ax = Math.abs(x + 0.5);
    // 两侧垂臂处拱形袖口：y=33 利落收边，给待机/摆臂留足空间
    if (ax >= 7.5 && z >= -2 && z <= 1) {
      return ax >= 9.5 ? 34 : 33;
    }
    if (z > 0) {
      // 正面左翼与左胸（视角左侧 -x）：顺重力垂坠的大斜角披布 + 利落残锋齿
      if (x <= -10) return 34;
      if (x === -9) return 33;
      if (x === -8) return 32;
      if (x === -7) return 32;
      if (x === -6) return 30;
      if (x === -5) return 31;
      if (x === -4) return 30;
      if (x === -3) return 31;
      if (x === -2) return 30;
      if (x === -1) return 31;
      // 正面中右胸（x=0..+3）：干净 45° 斜切直上断环扣，大方露出暗墨内袍胸口
      if (x === 0) return 32;
      if (x === 1) return 34;
      if (x === 2) return 35;
      if (x === 3) return 36;
      // 视角右侧肩翼（x>=4）：自然沿右肩向下垂落，包住肩头
      if (x === 4) return 35;
      if (x === 5) return 34;
      if (x === 6) return 33;
      if (x === 7) return 33;
      return 34;
    }
    // 背面流畅垂落至 y=30..32（紧收于赤红腰带上方）
    if (ax >= 9.0) return 33;
    if (ax >= 7.0) return 32;
    if (ax >= 4.5) return 31;
    if (ax >= 2.5) return 32;
    return 30;
  };

  v.part('chest');
  const inside = (x: number, z: number, rx: number, rz: number) =>
    ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1.0;

  // 记录断环扣挂点正面最外层 z
  let claspZ = 3;
  for (let y = 38; y >= 30; y--) {
    const [rx, rz] = coneDims(y);
    const [prevRx, prevRz] = y < 38 ? coneDims(y + 1) : [3.2, 2.2];
    const inRx = Math.max(2.2, prevRx - 1.15);
    const inRz = Math.max(1.8, prevRz - 1.05);
    const maxX = Math.ceil(rx) + 1;
    const maxZ = Math.ceil(rz) + 1;
    for (let x = -maxX; x <= maxX; x++) {
      for (let z = -maxZ; z <= maxZ; z++) {
        if (!inside(x, z, rx, rz)) continue;
        // 密实无缝薄壳：外沿严格贴合 coneDims(y)，内壁与上一层 coneDims(y+1) 保持 >=1 格水平搭接，杜绝斜坡针孔透底，同时下方中空留给双袖
        const isEdge =
          !inside(x + 1, z, rx, rz) ||
          !inside(x - 1, z, rx, rz) ||
          !inside(x, z + 1, rx, rz) ||
          !inside(x, z - 1, rx, rz);
        const bridgesStep = !inside(x, z, inRx, inRz);
        const keep = y >= 33 ? (isEdge || bridgesStep) : isEdge;
        if (!keep) continue;
        // 颈口留空（不遮挡立领与脖颈）
        if (y >= 37 && x >= -3 && x <= 2 && z >= -2 && z <= 2) continue;
        if (y === 38 && z > 0 && x >= -2 && x <= 1) continue;
        // 按不对称斜披与残锋下摆裁剪
        const hy = hemYAt(x, z);
        if (y < hy) continue;

        if (x === 2 && y === 36 && z > claspZ) claspZ = z;

        // 干净大块布料明暗（零杂点）：正面保留断环扣斜落主折褶 + 底部暗影边；背面两条柔和纵褶
        let col: Col = P.CAPE;
        if (y === hy) {
          col = P.CAPE_D;
        } else if (z > 0) {
          const fold = (y - 36.0) - (x - 2) * 0.36;
          if (Math.abs(fold - 0.35) < 0.55) col = P.CAPE_L;
          else if (Math.abs(fold + 0.55) < 0.5) col = P.CAPE_D;
          else if (y === 37 && x >= -5 && x <= 4) col = P.CAPE_L;
        } else {
          if (y === 37) col = P.CAPE_L;
          else if (Math.abs(Math.abs(x + 0.5) - 3.5) < 0.8) col = P.CAPE_D;
          else if (Math.abs(Math.abs(x + 0.5) - 5.5) < 0.8 && y <= 35) col = P.CAPE_L;
        }
        v.set(x, y, z, col);
      }
    }
  }

  // 5) 标志性旧铁断环扣（位于右锁骨斜披汇集处 x=1..3, y=35..37，离右侧鬓发留出 1 格呼吸空间，3×3 清晰空心圆环！）
  const czRing = claspZ + 1;
  v.part('chest')
    .set(1, 37, czRing, METAL_L).set(2, 37, czRing, METAL_L).set(3, 37, czRing, METAL_L)
    .set(1, 36, czRing, METAL_L).set(3, 36, czRing, P.IRON)
    .set(1, 35, czRing, P.IRON).set(2, 35, czRing, P.IRON).set(3, 35, czRing, METAL_D);
  v.part('chest').set(2, 36, claspZ, P.CAPE_D);

  // 6) 纤细圆润颈部（y=38..39，前后倒角自然承接尖下巴；y=40 内芯柱藏于下颌后缘防侧视露缝）
  CBox(v, 'neck', -2, 38, -2, 1, 39, 1, P.SKIN, 1);
  CBox(v, 'neck', -2, 38, -2, 1, 38, 1, P.SKIN_D, 1);
  B(v, 'neck', -1, 40, -1, 0, 40, 0, P.SKIN_D);
}

/** 利落细劲袖双臂（零肩甲块！上臂根部仅保留 y=33..34 深藏于披肩宽腔内，去掉 y=35..36 顶肩角防止抬臂/待机顶穿斜坡披肩；下摆以下探出深墨细袖 + 分节暗褐皮质绑带护腕 + 纤手） */
function arms(v: VoxChar, P: Pal) {
  // 左臂（+x）：上端 y=32..34 顺滑收窄深藏于披肩空腔内（以 cx=-0.5 严格对称，待机/走路零顶穿），y=30..31 自然探出完整细袖
  B(v, 'armL', 5, 33, -1, 6, 34, 0, P.ROBE_D);
  B(v, 'armL', 6, 32, -1, 7, 32, 0, P.ROBE_D);
  B(v, 'armL', 6, 30, -2, 8, 31, 0, P.ROBE);
  B(v, 'armL', 8, 30, -1, 8, 31, 0, P.ROBE_L);
  // 左小臂：暗墨袖口 + 设定图分节深褐皮质绑带护腕（横向皮带 + 亮边压条）
  B(v, 'foreL', 6, 28, -2, 8, 29, 0, P.ROBE);
  B(v, 'foreL', 6, 22, -2, 8, 27, 0, P.BRAC);
  B(v, 'foreL', 6, 27, -2, 8, 27, 0, P.BRAC_L);
  B(v, 'foreL', 6, 25, -2, 8, 25, 0, P.BRAC_L);
  B(v, 'foreL', 6, 24, -2, 8, 24, 0, P.BRAC_D);
  B(v, 'foreL', 6, 22, -2, 8, 22, 0, P.BRAC_D);
  // 左手
  B(v, 'handL', 6, 17, -2, 8, 21, 0, P.SKIN);
  B(v, 'handL', 8, 18, -2, 8, 20, 0, P.SKIN_D);
  B(v, 'handL', 6, 19, 1, 6, 20, 1, P.SKIN);

  // 右臂（-x，持刀手）：对称内收 y=32..34 上臂根部，彻底杜绝待机外展与摆臂时顶穿披肩
  B(v, 'armR', -7, 33, -1, -6, 34, 0, P.ROBE_D);
  B(v, 'armR', -8, 32, -1, -7, 32, 0, P.ROBE_D);
  B(v, 'armR', -9, 30, -2, -7, 31, 0, P.ROBE);
  B(v, 'armR', -9, 30, -1, -9, 31, 0, P.ROBE_L);
  // 右小臂：暗墨袖口 + 分节深褐皮质绑带护腕
  B(v, 'foreR', -9, 28, -2, -7, 29, 0, P.ROBE);
  B(v, 'foreR', -9, 22, -2, -7, 27, 0, P.BRAC);
  B(v, 'foreR', -9, 27, -2, -7, 27, 0, P.BRAC_L);
  B(v, 'foreR', -9, 25, -2, -7, 25, 0, P.BRAC_L);
  B(v, 'foreR', -9, 24, -2, -7, 24, 0, P.BRAC_D);
  B(v, 'foreR', -9, 22, -2, -7, 22, 0, P.BRAC_D);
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

/** 精致瓜子脸（清瘦 V 字收尖下颌）+ 3 阶赤红遮眼布 + 精细阶梯银白发冠、分缝刘海与贴颊垂鬓 */
function sculptedHead(v: VoxChar, P: Pal, o: { knotY?: number; crownTip?: boolean } = {}) {
  const redL = P.RED === C.RED ? RED_L : P.SASH_L;
  B(v, 'neck', -2, 41, -2, 1, 41, 1, null);

  // 瓜子脸精致下颌（正面由 y=44 宽 8 格逐层圆润 V 字收尖至 y=40 2 格尖下巴；后下颌斜削收薄露出清冷下颌折线与修长脖颈）
  B(v, 'head', -1, 40, 1, 0, 40, 5, P.SKIN);
  B(v, 'head', -2, 41, 0, 1, 41, 5, P.SKIN);
  B(v, 'head', -3, 42, -1, 2, 42, 4, P.SKIN);
  B(v, 'head', -2, 42, 5, 1, 42, 5, P.SKIN);
  B(v, 'head', -4, 43, -2, 3, 43, 4, P.SKIN);
  B(v, 'head', -3, 43, 5, 2, 43, 5, P.SKIN);
  B(v, 'head', -4, 44, -2, 3, 44, 5, P.SKIN);
  for (const y of [42, 43, 44]) CBox(v, 'head', -6, y, -6, 5, y, -3, P.HAIR, 2);
  B(v, 'head', -4, 41, -5, 3, 41, -4, P.HAIR_D);
  B(v, 'head', -3, 41, -3, 2, 41, -3, P.HAIR_D);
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

        // 8 条暖棕竹篾放射筋（亮竹篾跨过深暗同心箍，高度还原设定图编织质感）+ 剑斩缺口暗边
        const ang = Math.atan2(dz, dx);
        const spoke = Math.abs(Math.sin(ang * 4));
        const isSpoke = spoke < 0.14 && d > 3.2;
        const isOuterEdge = d > t.rOut - 1.15;
        let c = cols.main;
        if (isSpoke) c = t.y <= 50 ? cols.main : cols.lite;
        else if (isOuterEdge) c = t.rib ? cols.deep : cols.dark;
        else if (t.rib) c = cols.dark;
        else if ((t.y === 52 || t.y === 54) && d < t.rOut - 1.4) c = cols.main;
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
