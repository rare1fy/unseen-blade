import type { VoxChar as V } from '../look/voxkit';
import { cbox2, MX, SIDES } from './foes/fine_kit';

// 寒山坞。四次变发和原始黑发共用几何；两种发色由当下的演出阶段传入。
export function childDetail(v: V, hair: number, lock: number) {
  const linen = 0xd6be99, light = 0xf1dcbc, fold = 0xa88665, tie = 0x795340;
  // 双髻外侧留一圈松发。齐眉刘海不压眼睛，耳后的红绳沿原骨骼晃动。
  v.part('head').symBox(4, 36, 3, 5, 39, 4, hair).symBox(4, 34, 3, 4, 36, 4, lock)
    .symBox(3, 39, -7, 4, 40, -6, lock).symBox(2, 41, -6, 3, 42, -5, lock)
    .symBox(3, 44, -4, 5, 45, -3, lock).symBox(3, 44, 1, 5, 45, 1, lock)
    .symBox(5, 42, 2, 6, 43, 2, 0xb62625).symBox(5, 43, 2, 6, 43, 2, 0xdc4833);
  v.part('bfA1').box(7, 39, -1, 7, 41, -1, 0xb62625);
  v.part('bfB1').box(-8, 40, -1, -8, 41, -1, 0xac2222);
  // 侧面与背面是伏在父亲身边时的主轮廓。发根用宽绺托起双髻，耳前留两束垂发。
  v.part('head').symBox(4, 37, -6, 5, 41, -3, hair)
    .symBox(5, 38, -4, 6, 40, 0, lock).symBox(5, 32, 1, 5, 37, 3, hair)
    .symBox(5, 31, 2, 5, 34, 2, lock).symBox(4, 32, -6, 5, 36, -3, hair)
    .symBox(3, 30, -6, 4, 32, -4, lock).symBox(5, 40, -3, 6, 42, -3, hair)
    .symBox(6, 42, -3, 7, 43, -1, 0x8e1c24).symBox(7, 42, -2, 7, 42, -1, 0xe24b35);
  v.part('bfA1').box(7, 38, -2, 7, 39, -1, 0x9a1b21);
  v.part('bfB1').box(-8, 38, -2, -8, 39, -1, 0x9a1b21);
  v.part('bfA2').box(7, 34, -2, 7, 37, -1, 0xcf3128).set(7, 33, -2, 0x97151a);
  v.part('bfB2').box(-8, 35, -2, -8, 37, -1, 0xc62e27).set(-8, 34, -1, 0x97151a);
  // 短褐的里襟与外襟分层。肩线不抬高，以便蹲伏时露出下巴。
  v.part('chest').box(-3, 26, 3, -2, 27, 3, fold).box(-2, 25, 3, 0, 26, 3, light)
    .box(1, 24, 3, 2, 27, 3, linen).box(0, 23, 3, 1, 24, 3, fold)
    .box(-3, 26, -4, 2, 27, -4, light).symBox(2, 23, -4, 3, 25, -4, linen);
  v.part('spine').box(-1, 21, 3, 0, 22, 3, linen).box(-4, 19, 3, 0, 19, 3, tie)
    .box(1, 19, 4, 3, 20, 4, 0x986145).box(-3, 19, -4, 2, 19, -4, tie);
  v.part('hips').box(1, 16, 4, 2, 18, 4, 0x976447).box(-3, 16, -4, -2, 18, -4, fold);
  for (const [l, s] of SIDES) {
    const [a, b] = MX(s, 5, 8), [i, j] = MX(s, 1, 4);
    cbox2(v, 'fore' + l, a, 18, -2, b, 21, 1, linen, 1);
    cbox2(v, 'fore' + l, a, 17, -2, b, 17, 1, fold, 1);
    v.part('hand' + l).box(s > 0 ? 6 : -7, 15, 1, s > 0 ? 6 : -7, 16, 1, 0xe6bea0);
    cbox2(v, 'shin' + l, i, 5, -2, j, 8, 2, 0x9e8d70, 1);
    cbox2(v, 'shin' + l, i, 4, -2, j, 4, 1, 0x715a46, 1);
  }
  // 肘部补片与袖口收边，右腕的一根旧红线和阿爹手上的是同色。
  v.part('armR').box(-9, 23, -1, -9, 25, 0, 0x967555).box(-9, 25, -1, -9, 25, 0, 0xb59168);
  v.part('armL').box(6, 26, -2, 7, 27, -2, light);
  cbox2(v, 'foreR', -9, 18, -2, -6, 18, 1, 0x912625, 1);
  v.part('foreR').box(-9, 18, -1, -9, 18, 0, 0xc24634);
  v.part('spine').box(-5, 19, -4, -3, 20, -4, 0x856749)
    .box(-5, 20, -4, -3, 20, -4, 0xa98258).box(-4, 19, -5, -3, 20, -5, 0x63432f);
  v.part('hips').box(-4, 16, -5, -3, 18, -4, 0x826346);
  for (const [k,c] of v.cells) {
    if (c.part.startsWith('leg') && c.y <= 11 && Math.abs(c.x + 0.5) > 4 && (c.z === -3 || c.z === 2)) v.cells.delete(k);
    if (c.part.startsWith('foot') && c.z === 3 && Math.abs(c.x + 0.5) > 3) v.cells.delete(k);
  }
}

// 七年前的石雷尚未裹黄巾。赤须、赭褐披肩与旧铜饰辨人，另一人只露双眼。
export function cloakDetail(v: V, big: boolean) {
  const dark = big ? 0x351c20 : 0x171822;
  const main = big ? 0x67342a : 0x30303c, hi = big ? 0x925338 : 0x494956;
  const neck = big ? 48 : 40, depth = big ? 6 : 5, waist = big ? 30 : 26;
  for (const [k,c] of v.cells) {
    if (c.part === 'head' || c.part === 'cape' || c.part === 'chest' || c.part === 'spine' || c.part.startsWith('arm')) {
      if (c.c === 0x2a2624) c.c = main;
      else if (c.c === 0x1c1a19) c.c = dark;
      else if (c.c === 0x3a3532) c.c = hi;
    }
    if (c.part === 'jaw' && big) c.c = 0xb83c22;
    if (c.part.startsWith('foot') && c.z >= 4 && Math.abs(c.x + 0.5) >= (big ? 8 : 7)) v.cells.delete(k);
  }
  // 风帽的眉檐、后缝和向下翻的领子。折面与帽身连为一块。
  v.part('head').symBox(4, neck + 9, 6, 5, neck + 12, 6, hi)
    .box(-3, neck + 13, 7, 2, neck + 13, 7, main)
    .symBox(3, neck + 6, -7, 4, neck + 11, -6, dark)
    .box(-2, neck + 13, -7, 1, neck + 14, -6, hi);
  v.part('chest').symBox(4, neck - 2, depth, 8, neck, depth + 1, hi)
    .symBox(3, neck - 5, depth, 5, neck - 3, depth + 1, main)
    .symBox(3, neck - 6, depth + 1, 5, neck - 6, depth + 1, dark)
    .symBox(5, neck - 3, -depth - 2, 8, neck - 1, -depth - 1, hi);
  v.part('spine').symBox(4, waist, depth + 1, 6, waist + 4, depth + 1, dark);
  // 披风的边缝和下边缘沿同一片布弯折，不新增关节。
  for (const c of v.cells.values()) {
    if (c.part !== 'cape') continue;
    const u = Math.abs(c.x + 0.5);
    if (c.y < (big ? 12 : 11)) c.c = big ? 0x442325 : 0x29202c;
    else if (u >= (big ? 10 : 8)) c.c = dark;
    else if (u >= (big ? 8 : 6)) c.c = main;
  }
  if (big) {
    v.part('jaw').box(-5, 48, 5, 4, 50, 6, 0xb83c22).box(-4, 46, 7, 3, 49, 8, 0xb83c22)
      .box(-3, 44, 7, 2, 45, 8, 0x9b3021).box(-2, 43, 7, 1, 43, 8, 0x7c2414)
      .symBox(3, 47, 8, 3, 49, 8, 0xd6532c);
    v.part('chest').box(6, 39, 7, 9, 42, 7, 0xb7753b).box(7, 40, 7, 8, 41, 7, 0x482a22)
      .box(6, 42, 7, 9, 42, 7, 0xe0ae5c);
    for (const [l,s] of SIDES) {
      const [a,b] = MX(s, 13, 20), [i,j] = MX(s, 2, 8);
      cbox2(v, 'arm'+l, a, 41, -4, b, 44, 4, 0x4f2b25, 2);
      cbox2(v, 'arm'+l, a, 41, -4, b, 41, 4, 0x965633, 2);
      v.part('leg'+l).box(i, 18, 5, j, 24, 5, 0x4b4544).box(i, 18, 5, j, 18, 5, 0x29252b)
        .box(i, 22, 5, j, 22, 5, 0x6e5a48);
    }
  } else {
    // 撤离时镜头主要拍到背影。缝在旧披风上的暗赭领片、短铜扣与下摆黑边顺着大块布面走。
    v.part('chest').box(-8, 34, -7, 7, 36, -7, 0x582b2a)
      .box(-6, 36, -7, 5, 37, -7, 0x73342d).box(-2, 34, -8, 1, 36, -8, 0x392226)
      .box(-1, 35, -8, 0, 36, -8, 0xa37642);
    v.part('cape').symBox(6, 11, -8, 7, 19, -8, 0x452528)
      .symBox(6, 20, -7, 7, 33, -7, 0x582b2a)
      .box(-10, 9, -8, 9, 10, -8, 0x602b29).box(-9, 10, -8, 8, 10, -8, 0x73342d);
    for (const [l,s] of SIDES) {
      const [a,b] = MX(s, 11, 14);
      v.part('arm'+l).box(a, 34, -3, b, 34, -3, 0x612c2a).box(a, 35, -3, b, 35, -3, 0x38313a);
    }
    v.part('head').box(-3, 43, 5, 2, 44, 5, 0x3e3336).box(-2, 42, 5, 2, 42, 5, 0x1f1923);
    v.part('chest').box(-7, 34, 6, -5, 36, 6, 0x857059).set(-6, 35, 6, 0x282128);
  }
}

type FamilyPalette = {
  JK: number; JK_L: number; JK_D: number; SKIN: number; SKIN_D: number; HAIR: number; BAND: number;
  APRON: number; APRON_D: number; APRON_L: number; TROU: number; TROU_D: number; WRAP: number; SHOE: number; SOLE: number;
};

// 横向关节跟随肩宽与站距。保留原纵向关节与演出用的倒地、后仰动作。
export function familyShape(id: string) {
  switch (id) {
    case 'wen_elder': return { ax: 9.5, lx: 3.5, cw: 7, hw: 7, d: 4, scale: .88 };
    case 'wen_smith': return { ax: 10, lx: 4, cw: 8, hw: 6, d: 4, scale: .95 };
    case 'wen_guard': return { ax: 14, lx: 5.5, cw: 11, hw: 8, d: 5, scale: 1.06 };
    default: return { ax: 12.5, lx: 4.5, cw: 10, hw: 9, d: 5, scale: 1 };
  }
}

export function familyDetail(v: V, id: string, p: FamilyPalette) {
  const elder = id === 'wen_elder', young = id === 'wen_smith', guard = id === 'wen_guard';
  const { cw, hw, ax, lx, d } = familyShape(id);
  const broad = guard || id === 'wen_father', waist = elder ? 6 : hw;
  for (const [k,c] of v.cells) {
    if (c.part === 'head' && ((elder && c.y >= 54) || (young && c.y >= 55))) v.cells.delete(k);
    if (elder && c.part === 'head' && c.z === 5 && c.y >= 46 && c.y <= 47) v.cells.delete(k);
  }

  // 胸廓、腰、胯分段收放。肩线向外落，领口和前后襟均留出厚度。
  const body = (part: string, w: number, y0: number, y1: number, z: number, c: number) =>
    cbox2(v, part, -w, y0, -z, w - 1, y1, z - 1, c);
  body('hips', hw, 22, 25, d, p.JK);
  body('spine', waist, 26, 29, d, p.JK);
  body('spine', Math.ceil((waist + cw) / 2), 30, 31, d, p.JK);
  body('chest', cw, 32, elder ? 35 : 36, d, p.JK);
  body('chest', cw - 1, elder ? 36 : 37, 38, d, p.JK);
  body('chest', cw - (guard ? 2 : 3), 39, 39, d - 1, p.JK_L);
  const sash = guard ? 0x852d26 : young ? 0xa07e55 : elder ? 0x503236 : p.APRON_D;
  body('spine', waist + 1, 26, 27, d + 1, sash);
  v.part('spine').box(-2, 26, -d - 2, 1, 28, -d - 1, guard ? 0x6d221d : p.APRON_L);
  v.part('chest').symBox(2, 37, d - 1, 3, 39, d - 1, 0xd4bd9c)
    .box(-2, 36, d - 1, 1, 38, d - 1, p.JK_D)
    .box(-3, 36, d, -2, 38, d, p.JK_L).box(1, 35, d, 2, 38, d, p.JK_L)
    .box(-1, 33, d, 0, 36, d, p.JK_L);

  for (const [l, s] of SIDES) {
    const limb = (part: string, i: number, j: number, y0: number, y1: number, z0: number, z1: number, c: number, r = 1) => {
      const [a, b] = MX(s, i, j);
      cbox2(v, part + l, a, y0, z0, b, y1, z1, c, r);
    };
    // 布鞋的鞋头、鞋面与脚踝分开，绑腿或高靴露出膝下收窄的轮廓。
    const x = Math.floor(lx), i = x - 2, j = x + (broad ? 2 : 1);
    limb('foot', i, j, 0, 0, -3, 5, guard ? p.APRON_D : p.SOLE);
    limb('foot', i, j, 1, 2, -3, 5, p.SHOE);
    limb('foot', i, j, 3, 3, -3, 2, p.SHOE);
    limb('foot', i + 1, j - 1, 2, 2, 4, 5, guard ? p.APRON_L : p.TROU_D, 0);
    limb('shin', i, j, 4, 9, -2, 2, guard ? p.APRON : p.WRAP);
    limb('shin', i, j, 5, 5, -2, 2, p.TROU_D);
    limb('shin', i, j, 8, 8, -2, 2, guard ? p.APRON_L : p.TROU);
    limb('shin', i - 1, j + 1, 10, 11, -3, 3, guard ? 0x573a30 : p.TROU_D, 2);
    limb('leg', i - 1, j + 1, 12, 15, -3, 2, p.TROU);
    limb('leg', Math.max(0, i - 2), j + 1, 16, 21, -4, 3, p.TROU);
    if (elder) {
      // 两片袍摆分别跟随双腿和小腿，压边在脚腕上方收住。
      limb('leg', 0, 7, 12, 21, -4, 4, p.JK);
      limb('leg', 3, 4, 12, 20, 5, 5, p.JK_L, 0);
      limb('shin', 0, 8, 6, 11, -5, 4, p.JK);
      limb('shin', 3, 4, 6, 11, 5, 5, p.JK_L, 0);
      limb('shin', 0, 8, 4, 5, -5, 5, p.JK_D);
      limb('shin', 1, 6, 5, 5, 5, 5, 0xa56e57, 0);
    } else if (guard) {
      limb('leg', 1, 9, 16, 21, -5, 4, p.JK_D, 2);
      limb('leg', 2, 7, 15, 21, 4, 5, 0x343039);
      limb('leg', 2, 7, 15, 15, 4, 5, 0x875338, 0);
      limb('leg', 3, 6, 19, 19, 5, 5, 0x645146, 0);
      limb('shin', i + 1, j - 1, 5, 10, 2, 3, 0x373339, 0);
    } else if (young) {
      limb('leg', 0, 6, 19, 21, -4, 3, p.JK);
      limb('leg', 1, 5, 19, 19, 4, 4, p.JK_D, 0);
      limb('leg', 5, 6, 14, 17, 2, 3, p.TROU_D, 0);
    } else {
      limb('leg', 0, 8, 17, 21, -5, 3, p.JK);
      limb('leg', 0, 6, 14, 21, 4, 5, p.APRON, 0);
      limb('leg', 0, 5, 13, 13, 4, 5, p.APRON_L, 0);
      limb('leg', 5, 5, 14, 21, 5, 5, p.APRON_L, 0);
    }

    // 各自的肩头、袖口和前臂。上臂根部接住胸侧，外侧为圆角袖山。
    const a = Math.floor(ax), w = broad ? 3 : 2, top = elder ? 35 : guard ? 37 : 36;
    limb('arm', cw, a + w, 32, top, -3, 2, p.JK);
    limb('arm', cw - 1, a + w - 1, top + 1, elder ? 36 : 38, -3, 2, p.JK_L);
    if (elder) limb('arm', cw - 1, a - 1, 37, 37, -2, 1, p.JK_L);
    if (guard) {
      limb('arm', cw, 17, 34, 36, -4, 3, 0x373842, 2);
      limb('arm', cw, 17, 34, 34, -4, 3, 0x875338, 2);
      limb('arm', cw - 1, 16, 37, 38, -4, 3, 0x51515a, 2);
      limb('arm', cw - 2, 14, 39, 39, -3, 2, 0x625a58);
      limb('fore', a - 2, a + 2, 25, 30, -3, 2, 0x472f29);
      limb('fore', a - 2, a + 2, 26, 26, -3, 2, 0x99603b);
      limb('fore', a - 2, a + 2, 31, 31, -2, 2, p.JK_D);
    } else if (elder) {
      limb('fore', 8, 12, 25, 31, -3, 3, p.JK);
      limb('fore', 8, 12, 25, 26, -3, 3, p.JK_D);
      limb('fore', 9, 11, 26, 26, 3, 3, 0xa56e57, 0);
      limb('arm', 9, 10, 33, 36, 3, 3, p.JK_L, 0);
    } else {
      limb('arm', cw, a + w, 32, 33, -3, 3, p.JK_L);
      limb('fore', a - 2, a + w - 1, 30, 31, -2, 2, p.SKIN);
      limb('fore', a - 2, a + w - 1, 31, 31, -2, 2, p.SKIN_D);
      limb('fore', a - 2, a + w - 1, 28, 29, -2, 2, p.SKIN);
      limb('fore', a - 1, a + 1, 25, 27, -2, 1, p.SKIN);
      limb('fore', a - 1, a + 1, 25, 25, -2, 1, young && s < 0 ? p.APRON : p.SKIN_D);
    }
    // 掌根、向内扣的拇指、长短错开的指节。护院收拳，妇老与学徒手掌偏窄。
    const low = guard ? 21 : 20, u = a - (broad ? 2 : 1);
    limb('hand', u, a + 1, 22, 24, -2, 1, p.SKIN);
    limb('hand', u - 1, u, 22, 23, 1, 2, p.SKIN, 0);
    limb('hand', u, a + 1, low + 1, 22, -2, 1, p.SKIN_D);
    limb('hand', u, a, low, 22, -1, 0, p.SKIN, 0);
    limb('hand', u, u, low + 1, 22, 1, 1, p.SKIN, 0);
    limb('hand', a, a, low, 22, 1, 1, p.SKIN, 0);
    limb('hand', a + 1, a + 1, low + 1, 22, -1, 0, p.SKIN, 0);
  }
  if (elder) {
    // 低银髻、骨簪、枣红长袖和并拢的裙褶。侧襟、袖端用同一条褪色包边。
    v.part('chest').box(-6, 32, 3, -6, 37, 3, 0x946153).box(-6, 35, 4, -5, 36, 4, 0xa77958);
    v.part('spine').box(-6, 28, 3, -6, 31, 3, 0x946153);
    v.part('foreR').box(-12, 26, 3, -10, 26, 3, 0x996550);
    cbox2(v, 'head', -5, 46, -6, 4, 51, -2, p.HAIR, 2);
    cbox2(v, 'head', -4, 43, -9, 3, 49, -4, 0x908789, 2);
    v.part('head').box(-3, 47, -9, 2, 48, -9, 0xb7a7a2)
      .box(-6, 46, -7, 6, 46, -7, 0xcda87b).symBox(4, 49, -3, 4, 51, 2, 0xa59793);
    v.part('chest').box(-4, 32, 4, -3, 35, 4, p.JK_L)
      .box(-2, 32, 4, 0, 33, 4, p.JK_D).box(1, 36, 5, 2, 37, 5, 0xc09565);
    v.part('spine').box(-5, 26, 5, -3, 28, 5, 0x9a6855).box(-2, 29, 4, -1, 31, 4, p.JK_L);
    v.part('hips').box(-5, 22, 4, -4, 25, 4, p.JK_L).box(-3, 23, 4, -3, 25, 4, p.JK_D);
  } else if (young) {
    // 学徒的青灰短褐和洗旧头巾，右肩垫有补布。
    v.part('chest').box(3, 33, 4, 5, 35, 4, 0x434857).box(3, 35, 4, 5, 35, 4, 0x81909b);
    v.part('armL').box(8, 32, 3, 11, 32, 3, 0x989c9e);
    cbox2(v, 'head', -6, 50, -6, 5, 52, 5, 0x45566b, 2);
    cbox2(v, 'head', -5, 53, -5, 4, 54, 4, 0x657990, 2);
    v.part('head').box(-4, 50, 5, 3, 50, 5, 0x324252).box(3, 48, -6, 5, 51, -5, 0x556575)
      .box(4, 45, -6, 5, 47, -6, 0x405268);
    v.part('armR').box(-12, 35, 2, -9, 36, 2, 0x384558);
    v.part('chest').box(-6, 34, 4, -5, 38, 4, p.APRON).box(-5, 32, 4, -3, 34, 4, p.APRON)
      .box(-5, 36, 5, -4, 37, 5, 0xb08650).box(-5, 32, -5, -4, 38, -4, p.APRON);
    v.part('spine').box(-3, 30, 4, 0, 31, 4, p.APRON).box(0, 28, 4, 3, 29, 4, p.APRON)
      .box(2, 26, 5, 4, 27, 5, 0xd3b87c).box(-3, 28, -5, -2, 31, -4, p.APRON);
    v.part('hips').box(2, 22, 4, 5, 25, 5, p.APRON).box(2, 24, 6, 5, 25, 6, p.APRON_L)
      .box(3, 24, 7, 4, 24, 7, 0xb58955);
  } else if (guard) {
    // 抹额、双肩护片、护腕与分片下摆，共同形成较宽的警戒轮廓。
    v.part('chest').symBox(5, 34, 6, 6, 35, 6, 0x774332);
    v.part('armL').box(12, 35, 3, 15, 36, 3, 0x722822).box(13, 36, 3, 14, 36, 3, 0x9c5336);
    cbox2(v, 'head', -6, 50, -6, 5, 51, 5, 0x8d2d26, 2);
    v.part('head').box(-2, 50, -7, 1, 51, -6, 0x5c231f).box(0, 44, -7, 1, 49, -7, 0x742622);
    v.part('chest').box(-8, 32, 5, 7, 35, 5, 0x302c33).symBox(4, 36, 5, 6, 38, 5, 0x503b34)
      .symBox(4, 36, 6, 5, 37, 6, 0xab794b).box(-7, 33, -6, 6, 37, -6, 0x302931)
      .symBox(4, 33, -7, 5, 38, -6, 0x503b34);
    for (const [part,y] of [['chest', 32], ['spine', 29]] as const) {
      v.part(part).box(-7, y, 5, 6, y + 2, 5, 0x332f36)
        .symBox(1, y, 6, 6, y + 1, 6, 0x50484a).symBox(3, y, 6, 3, y + 1, 6, 0x302a2b);
    }
    v.part('spine').box(-2, 26, 6, 1, 27, 6, 0xc18a54).box(-1, 26, 7, 0, 27, 7, 0x4d352a);
    v.part('hips').box(-7, 22, 5, -5, 25, 5, 0x862e26);
  } else {
    // 阿爹保留黑髻与短须。前有旧皮围裙、黄铜扣，背后两根深褐背带在腰间相遇。
    // 仰卧后镜头能看到鬓角和握住女儿的手。鬓发用两段灰褐，保留动态面部原有净空。
    v.part('head').symBox(4, 46, 1, 4, 49, 2, 0x3e3331)
      .symBox(4, 48, 1, 4, 49, 1, 0x73605a).symBox(4, 43, 2, 4, 45, 2, 0x392e2c)
      .box(-3, 54, -3, 2, 54, 0, 0x593131).box(-2, 55, -3, 0, 55, -3, 0x463434);
    cbox2(v, 'foreR', -15, 26, -2, -12, 26, 1, 0x912625, 1);
    v.part('foreR').box(-15, 26, -1, -15, 26, 0, 0xc24634)
      .box(-15, 29, -2, -12, 29, -2, 0x9e704f);
    v.part('handR').box(-14, 23, -2, -12, 23, -2, 0xcc996e)
      .box(-14, 21, -1, -14, 22, 0, 0x986647);
    v.part('head').symBox(4, 47, -3, 4, 49, 1, 0x272126)
      .box(-2, 56, -3, 1, 57, -2, 0x373137).box(-1, 53, -6, 1, 54, -5, p.BAND)
      .box(-1, 48, -6, -1, 52, -6, 0x413530);
    v.part('chest').symBox(3, 32, -6, 4, 38, -5, p.APRON).symBox(3, 39, -4, 4, 39, 4, p.APRON)
      .symBox(3, 36, 5, 4, 38, 5, p.APRON).box(-5, 32, 5, 4, 35, 5, p.APRON)
      .box(-5, 35, 5, 4, 35, 5, p.APRON_L).symBox(3, 35, 6, 4, 36, 6, 0xb07d4f)
      .sym(3, 35, 6, 0x3e2924);
    v.part('spine').symBox(2, 28, -6, 3, 31, -5, p.APRON)
      .box(-6, 28, 5, 5, 31, 5, p.APRON).box(-7, 26, 6, 6, 27, 6, p.APRON_L)
      .box(-5, 26, 7, -3, 27, 7, 0x95653e).box(-4, 26, 8, -4, 27, 8, p.APRON_D);
    v.part('hips').box(-7, 22, 5, 6, 25, 5, p.APRON).box(1, 23, 6, 5, 25, 6, p.APRON_L)
      .box(1, 25, 7, 5, 25, 7, 0x7f5338);
    v.part('chest').box(-4, 32, 5, -4, 34, 5, 0x6c4933).sym(3, 36, 6, 0xd49a56);
    v.part('spine').box(-5, 28, 5, -5, 31, 5, 0x6c4933).box(3, 28, 5, 5, 29, 5, 0x4e382b);
  }
}
