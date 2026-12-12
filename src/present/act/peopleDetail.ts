import type { VoxChar as V } from '../look/voxkit';
import { cbox2, MX, SIDES } from './foes/fine_kit';

// 在各自的手、脚、衣片仍分开时雕刻，再由据点原有的 fuseStill 合并静止部位。
// 脸的正面留给 actorFace，头发只沿额角、发顶与后脑塑形。
function extremities(v: V, palm: number, shade: number, sole: number, vamp: number) {
  for (const [k, c] of v.cells) {
    const { x, y, z, part } = c;
    if (part === 'handL' || part === 'handR') {
      const h = y - palm;
      if (h === 0 && z === -2) v.cells.delete(k);
      else if (h === 0 || (z === -2 && h < 3)) c.c = shade;
    } else if (part === 'footL' || part === 'footR') {
      if (y === 0) c.c = sole;
      else if (z >= 3 && y >= 2) c.c = vamp;
    }
  }
}

// 脚边散开、腰间收束。褶脊与衣摆同骨，行走时两段衣料各自转动。
function robe(v: V, court: boolean) {
  const base = court ? 0x76233b : 0x592b35, side = court ? 0x50172d : 0x42202a;
  const light = court ? 0x9b3450 : 0x783e46, dark = court ? 0x301422 : 0x2b1921;
  for (const [k, c] of v.cells) {
    if (c.part === 'robe1' || c.part === 'robe2') v.cells.delete(k);
    if (court && (c.part === 'hips' || c.part === 'spine') && Math.abs(c.x + 0.5) > 6) v.cells.delete(k);
  }
  const top = court ? 21 : 19, width = court ? 10 : 8;
  for (let y = 0; y <= top; ++y) {
    const part = y < 10 ? 'robe2' : 'robe1';
    const w = y < 4 ? width : y < 8 ? width - 1 : y < 13 ? 7 : 6;
    const front = y < 5 ? 5 : y < 12 || !court ? 4 : 3;
    const back = court ? -4 : y < 6 ? -6 : -5;
    const hem = y <= 1;
    const col = hem ? dark : court && y === 3 ? 0xb48155 : y < 7 ? side : base;
    cbox2(v, part, -w, y, back, w - 1, y, front, col, w >= 9 ? 3 : 2);
    if (!hem && (!court || y !== 3)) {
      // 一宽一窄的两道前褶，让下摆在转身时有真实厚度。
      const x = y <= 7 ? -5 : -4;
      v.part(part).box(x, y, front, x + 1, y, front + 1, light)
        .box(1, y, front, 2, y, front, side);
      if (court || y <= 12) v.set(3, y, front + 1, base);
      if (!court) v.symBox(2, y, back - 1, 3, y, back, side);
    }
  }
  v.part('robe2').symBox(2, 0, 5, 4, 0, 7, 0x251b21).symBox(2, 1, 5, 4, 1, 6, 0x412732);
}

export function duwuDetail(v: V) {
  extremities(v, 16, 0xbf7849, 0x75522c, 0xc0924b);
  // 灰头巾从后脑收到耳侧，露一撮乱髻。大块的折面和白汗巾都在俯视角可见。
  v.part('head').box(-4, 51, -7, 4, 52, -6, 0x806557)
    .box(5, 49, -7, 7, 50, -6, 0xc3aa95).box(6, 46, -6, 7, 48, -5, 0x987666)
    .symBox(5, 46, 1, 5, 49, 3, 0x412820)
    .box(-3, 58, -5, 0, 59, -4, 0x614334).box(-2, 60, -3, 0, 60, 0, 0x765340);
  v.part('chest').box(-5, 31, 4, -4, 34, 4, 0x704329).box(-4, 27, 4, -3, 30, 4, 0x804529)
    .box(2, 28, 5, 3, 35, 5, 0xffefd7).box(4, 26, 5, 5, 30, 5, 0xd6bfa1)
    .box(2, 37, -3, 4, 37, 3, 0xffeed2);
  // 掏空篓口，收底、加两道竖篾。铁锅的亮边只留在上方。
  for (const [k, c] of v.cells) {
    if (c.part !== 'chest') continue;
    if (c.y >= 34 && c.y <= 37 && c.z >= -9 && c.z <= -7 && Math.abs(c.x) <= 5) v.cells.delete(k);
    else if (c.y < 27 && c.z <= -5 && Math.abs(c.x) === 7) v.cells.delete(k);
  }
  v.part('chest').box(-5, 33, -9, 5, 33, -7, 0x563523)
    .symBox(5, 26, -11, 5, 36, -10, 0x88502b)
    .box(-4, 34, -12, 3, 34, -12, 0x635e5e).box(-3, 27, -13, 2, 30, -13, 0x39383c);
  for (const [l, s] of SIDES) {
    const [a,b] = MX(s, 6, 9), [i,j] = MX(s, 2, 5);
    cbox2(v, 'arm'+l, a, 28, -3, b, 29, 2, 0x84451f, 1);
    cbox2(v, 'fore'+l, a, 26, -3, b, 27, 2, 0xd58b48, 1);
    cbox2(v, 'shin'+l, i, 8, -2, j, 9, 2, 0x85725b, 1);
    v.part('foot'+l).box(i, 2, 1, j, 2, 1, 0x987340);
  }
}

export function sunaoDetail(v: V) {
  robe(v, false);
  extremities(v, 14, 0xb97650, 0x311f22, 0x512535);
  // 银发向低髻回收，旧骨簪从右侧穿出。肩窄、上背微隆。
  v.part('head').symBox(4, 48, -5, 5, 49, 0, 0xede1df)
    .symBox(3, 50, -5, 4, 51, 1, 0xd8c7c9).box(-2, 51, -4, -1, 52, 2, 0xb5a4ac)
    .box(-3, 42, -10, 2, 44, -9, 0xb79fa0).box(-2, 44, -10, 1, 44, -10, 0xd7c5c8)
    .box(7, 42, -7, 9, 42, -7, 0xe9b27d);
  cbox2(v, 'chest', -5, 28, -6, 4, 33, -3, 0x65333c, 2);
  v.part('chest').box(-3, 33, -5, 2, 34, -3, 0x804952)
    .symBox(3, 30, -6, 3, 32, -6, 0x472330)
    .box(1, 29, 4, 2, 33, 4, 0xb77b52).box(-1, 25, 4, 0, 29, 4, 0x875239);
  // 葫芦的肩与底向内收，细麻红绳保持清晰。
  for (const [k,c] of v.cells) {
    if (c.part !== 'hips' || c.z !== 7) continue;
    const y = c.x < 0 ? 15 : 14;
    if ((c.y === y || c.y === y + 3) && [-6,-3,3,6].includes(c.x)) v.cells.delete(k);
  }
  for (const [l,s] of SIDES) {
    const [a,b] = MX(s, 6, 9);
    cbox2(v, 'fore'+l, a, 20, -3, b, 23, 1, 0x6e353d, 1);
    cbox2(v, 'fore'+l, a, 19, -3, b, 19, 1, 0xa06546, 1);
  }
}

export function fengDetail(v: V) {
  extremities(v, 20, 0xa4603a, 0x19161a, 0x3b2c26);
  // 厚实的斜方肌、撑起的卷袖与收窄的腰围。保留铁臂和原打铁接触位置。
  cbox2(v, 'chest', -11, 32, -5, 10, 35, 5, 0x94603e, 3);
  cbox2(v, 'chest', -10, 30, -5, 9, 31, 5, 0xa87650, 2);
  v.part('chest').symBox(7, 36, 5, 9, 40, 5, 0xc79568)
    .symBox(7, 37, -6, 9, 41, -6, 0xc48b5c)
    .symBox(5, 37, 7, 6, 38, 7, 0xb7804c).sym(5, 37, 7, 0x392322);
  for (const [l,s] of SIDES) {
    const [a,b] = MX(s, 11, 16), [i,j] = MX(s, 12, 15);
    cbox2(v, 'arm'+l, a, 36, -3, b, 39, 4, 0xae784d, 2);
    cbox2(v, 'arm'+l, a, 32, -3, b, 33, 4, 0xdfc399, 1);
    v.part('arm'+l).box(i, 33, 4, j, 33, 4, 0xf0dab4);
  }
  v.part('handL').box(11, 22, 2, 11, 23, 2, 0xd9925c);
  // 皮围裙中央微鼓，边缘磨浅，底角自然内卷。
  for (const [k,c] of v.cells) {
    if (c.part === 'hips' && c.z >= 4 && c.y <= 12 && Math.abs(c.x + 0.5) >= 7) v.cells.delete(k);
  }
  v.part('hips').box(-6, 13, 7, 3, 25, 7, 0x53352f).box(-6, 11, 7, 3, 12, 7, 0x392421)
    .box(-6, 18, 7, -5, 24, 7, 0x674439).box(4, 13, 6, 5, 22, 6, 0x2f1a19);
  v.part('spine').box(-6, 26, 7, 3, 33, 7, 0x53352f).box(-7, 28, 7, -6, 32, 7, 0x714a38)
    .box(-3, 29, -9, 2, 31, -8, 0x644131).box(-2, 30, -9, 1, 31, -9, 0x885c3e);
  v.part('head').symBox(4, 52, -4, 5, 54, 0, 0xc8bab0)
    .symBox(3, 55, -4, 4, 57, 2, 0xb9ada4)
    .box(-2, 62, -5, 1, 63, -4, 0xd1c1b5);
}

export function luzhaoDetail(v: V) {
  robe(v, true);
  extremities(v, 16, 0xdbad96, 0x301724, 0x5c2738);
  // 黑氅两翼从肩头翻到身侧，下半幅跟随原本的两段布料，转身不再露出笔直的侧板。
  for (let y = 3; y <= 33; ++y) {
    const t = (35 - y) / 33, w = Math.round(9 + t * 2), z = t > 0.55 ? -6 : -5;
    const p = y > 15 ? 'clA1' : 'clA2';
    v.part(p).symBox(w - 1, y, z + 1, w - 1, y, y >= 28 ? -3 : -2, 0x331c30)
      .symBox(w - 2, y, z + 1, w - 2, y, z + 1, 0x4c2b43);
    if (y < 30) v.symBox(w, y, -3, w, y, -2, 0x633048);
  }
  v.part('chest').box(-6, 32, 4, -3, 34, 4, 0x48283e).box(-6, 31, 5, 0, 31, 5, 0x633451)
    .box(-5, 29, 5, -2, 30, 5, 0x391b32).box(2, 29, 5, 4, 31, 5, 0xd69e60)
    .set(3, 30, 5, 0x371d2d).set(2, 31, 5, 0xffda96);
  for (const [l,s] of SIDES) {
    const [a,b] = MX(s, 6, 10);
    cbox2(v, 'fore'+l, a, 22, -3, b, 25, 2, 0x361c31, 1);
    cbox2(v, 'fore'+l, a, 21, -3, b, 21, 2, 0x922c47, 1);
  }
  // 高髻分两绺收拢，象牙簪右端下坠一颗珠子。额角与眼睛错开。
  v.part('head').symBox(4, 48, -4, 5, 50, 2, 0x452740)
    .symBox(3, 51, -4, 4, 52, 1, 0x53304a).box(-2, 51, -10, 2, 52, -9, 0x3f2239)
    .box(-2, 55, -8, 1, 55, -8, 0x54314c).box(8, 50, -8, 8, 52, -8, 0xc19665)
    .box(8, 49, -8, 8, 50, -8, 0xf5ddbd);
}

export function hanyueDetail(v: V) {
  extremities(v, 18, 0xc18865, 0x130f18, 0x39313a);
  // 轻捷的宽肩窄腰。背带收在腰间，一边垂下深红衣片。
  v.part('chest').symBox(4, 33, -4, 5, 36, -4, 0xba2731)
    .box(-4, 33, 4, -3, 36, 4, 0xc83136).box(-1, 34, 4, 0, 35, 4, 0xf1dbb8)
    .box(-4, 29, -5, -2, 31, -5, 0x522d29).box(-1, 31, -5, 2, 33, -5, 0x42232a)
    .box(-4, 26, -5, 3, 28, -5, 0x291b21);
  v.part('hips').box(-5, 22, 4, -3, 25, 4, 0x771320).box(-2, 23, -5, 0, 25, -5, 0x541e25);
  for (const [l,s] of SIDES) {
    const [a,b] = MX(s, 6, 10), [i,j] = MX(s, 3, 5);
    cbox2(v, 'arm'+l, a, 32, -3, b, 35, 2, 0xb32430, 2);
    cbox2(v, 'arm'+l, a, 30, -3, b, 31, 2, 0x77151e, 2);
    v.part('leg'+l).box(i, 14, -5, j, 19, -5, 0x7b1824).box(i, 14, -5, j, 14, -5, 0x46121b);
    v.part('shin'+l).box(i, 9, 2, j, 10, 2, 0x533534);
  }
  v.part('legR').box(-5, 14, 4, -3, 19, 4, 0xb3232c).box(-5, 14, 4, -3, 14, 4, 0x67131a);
  v.part('head').box(-4, 53, -4, -3, 55, 3, 0x352936).box(-2, 58, -5, 2, 59, -4, 0x3f313f)
    .box(-1, 60, -3, 1, 60, 0, 0x4f3c48).box(-4, 52, 6, 3, 52, 6, 0x4f3942)
    .symBox(5, 47, -1, 5, 50, 2, 0x261c28);
}

export function merchantDetail(v: V) {
  extremities(v, 17, 0xb37b50, 0x20181a, 0x513b30);
  // 蓝袍收在红腰封内，阔袖和小肚腩与杜五的紧袖区分。
  cbox2(v, 'spine', -7, 26, -4, 6, 28, 4, 0x354d62, 2);
  v.part('spine').box(-4, 26, 4, -3, 28, 4, 0x48637b).box(0, 26, 4, 1, 28, 4, 0xad7337);
  v.part('hips').box(-3, 20, 4, -1, 23, 4, 0x213044).box(5, 20, 4, 7, 21, 4, 0xa87239)
    .set(6, 19, 4, 0xe5b958);
  for (const [l,s] of SIDES) {
    const [a,b] = MX(s, 6, 10);
    cbox2(v, 'fore'+l, a, 23, -3, b, 26, 2, 0x2c4058, 2);
    cbox2(v, 'fore'+l, a, 22, -3, b, 22, 2, 0xbf803e, 2);
  }
  v.part('chest').symBox(4, 28, 4, 4, 35, 4, 0x623f26)
    .symBox(4, 31, 4, 4, 32, 4, 0xbe833e)
    .symBox(4, 23, -13, 5, 35, -12, 0x58351f)
    .box(-5, 29, -13, 4, 30, -13, 0x93633f)
    .box(-1, 28, -14, 1, 30, -13, 0xc89144).set(0, 29, -14, 0x5c3820)
    .box(-6, 43, -12, 5, 43, -11, 0x704329);
  // 货架的灯笼侧让出帽檐。宽檐向下收，中央扎一圈褪色朱带。
  for (const [k, c] of v.cells) if (c.part === 'head' && c.y >= 51) v.cells.delete(k);
  cbox2(v, 'head', -8, 51, -5, 9, 51, 8, 0x664423, 3);
  cbox2(v, 'head', -8, 52, -5, 9, 52, 8, 0xd4a659, 3);
  cbox2(v, 'head', -7, 53, -5, 6, 54, 6, 0xac783e, 3);
  cbox2(v, 'head', -5, 55, -4, 4, 57, 4, 0xc59951, 2);
  cbox2(v, 'head', -5, 55, -4, 4, 55, 4, 0x853b29, 2);
  cbox2(v, 'head', -3, 58, -3, 2, 58, 2, 0xe0b975, 1);
  v.part('head').symBox(5, 46, -1, 5, 49, 2, 0x39241e);
}

export function donkeyDetail(v: V) {
  // 保留灰驴原有四条腿和尾巴的摆动空间，收下颌、显出肩胛与圆臀。
  for (const [k,c] of v.cells) {
    const x = Math.abs(c.x + 0.5);
    if (c.part === 'head' && c.z >= 26 && x > 3 && (c.y === 30 || c.y === 35 || c.z === 31)) v.cells.delete(k);
    if (c.part === 'head' && x > 3 && c.z === 25 && c.y >= 37) v.cells.delete(k);
    if (c.part === 'hips' && c.z <= -18 && c.y >= 26 && x > 3) v.cells.delete(k);
  }
  v.part('hips').symBox(5, 19, -17, 6, 24, -10, 0x78736e);
  v.part('chest').symBox(5, 18, 3, 6, 24, 9, 0x817b76)
    .symBox(6, 22, 6, 6, 24, 7, 0x393534);
  v.part('head').symBox(3, 38, 20, 3, 38, 23, 0x58534e)
    .symBox(3, 36, 21, 3, 37, 22, 0x201c1c).sym(3, 37, 22, 0xe7dbbe)
    .symBox(3, 41, 18, 4, 44, 19, 0x776d67).symBox(3, 41, 19, 3, 44, 19, 0xcbb0a1);
}
