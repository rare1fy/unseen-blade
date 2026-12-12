// 战斗镜头从南向北看。南面保留门闩和实心下槛，把人物上半身所在的高度让给窗格。
// 北面走得通的门才有地域门冠，封门沿用原有平直封扇，分院活动门保持原来的转轴和净空。
import type { RunBox } from './arena';
import type { RoomMap } from './roomMaps';

const timber = {
  // 柱身、阴面、刨面、箍件、压顶。每个地域的前栏与出口使用同一批料。
  hj:  [0x775033, 0x493221, 0xa17743, 0xd4a554, 0xc09a5a],
  ly:  [0x803425, 0x382729, 0xad5634, 0xc58a4a, 0x585256],
  xp:  [0x56575b, 0x313742, 0x7a7976, 0x9c9278, 0xb0c3cd],
  wl:  [0x64382b, 0x302326, 0x99503a, 0xbe9560, 0x875039],
  cx:  [0x993127, 0x352730, 0xc14834, 0xd19a50, 0xe2ebef],
  nr1: [0x825431, 0x473427, 0xac7d4d, 0xd2ae6e, 0xbb9060],
  nr2: [0x4b5749, 0x283432, 0x7a876c, 0x9c8750, 0x86a387],
  nr3: [0x583833, 0x282933, 0x855546, 0xb2764b, 0x727782],
  nr4: [0x4b4648, 0x282832, 0x787580, 0xb89967, 0xdbe4ef],
} as const;

export type District = keyof typeof timber;

export function districtOf(m?: RoomMap): District | undefined {
  if (!m || m.prologueOnly || m.kind === 'boss' || m.indoor) return;
  const k = m.locale.split('_', 1)[0];
  if (Object.prototype.hasOwnProperty.call(timber, k)) return k as District;
}

/** 原南界墙带内造一排通透的栏窗。门的坐标原点在门槛中央，两扇共用一根门闩。 */
export function southScreen(box: RunBox, place: District, a: number, b: number, mid: number, top: number, door = false) {
  const [post, shade, light, binding, cap] = timber[place];
  const heavy = place === 'nr3' || place === 'xp';
  const sill = heavy ? 10 : 8;
  const bar = (x: number, end: number, y: number, h: number, depth: number, c: number) =>
    box(x, y, mid - depth, end, h, mid + depth, c);
  bar(a, b, 0, 2, 3, shade);
  bar(a, b, 3, sill, 2, post);
  bar(a, b, sill + 1, sill + 2, 3, light);
  bar(a, b, top - 2, top - 1, 2, shade);
  bar(a, b, top, top, 2, cap);

  // 排柱以门扇中心或墙段两端为准。窄幅转角只落一根通柱，不把末根柱挤到墙外。
  const width = b - a + 1;
  if (width < 8) { bar(a, b, sill + 3, top - 3, 2, post); return; }
  const bays = door ? 2 : Math.max(1, Math.round(width / (heavy ? 20 : 24)));
  for (let i = 0; i <= bays; i++) {
    const x = a + 1 + Math.round((width - 3) * i / bays);
    bar(x - 1, x + 1, 3, top - 1, 2, post);
    bar(x - 1, x + 1, top - 5, top - 4, 2, binding);
    if (i === bays) continue;
    const next = a + 1 + Math.round((width - 3) * (i + 1) / bays);
    const centre = Math.floor((x + next) / 2);
    if (next - x < 10) continue;
    if (place === 'cx' || place === 'nr4') {
      // 雪檐下的短挂落不延伸到视线中央。
      bar(x + 4, next - 4, top - 7, top - 7, 1, post);
      for (const v of [x + 4, next - 4]) bar(v, v, top - 6, top - 3, 1, post);
    } else if (place === 'wl' || place === 'nr1') {
      bar(x + 2, next - 2, sill + 6, sill + 6, 0, binding);
    } else {
      bar(centre, heavy ? centre + 1 : centre, sill + 3, top - 3, 1, heavy ? shade : light);
    }
  }
  if (door) {
    bar(a + 2, b - 2, sill, sill + 1, 3, shade);
    for (const x of [a + 5, b - 5]) bar(x - 1, x + 1, sill - 1, sill + 2, 3, binding);
  }
}

/** 共用门柱、础石和额枋，按地域换掉旧门顶。所有檐角都收在原封檐的 61 × 13 格范围内。 */
export function exitCrown(bx: RunBox, place: District, half: number, h: number) {
  const [post, shade, light, binding, cap] = timber[place];
  const layer = (a: number, b: number, y: number, top: number, depth: number, c: number) =>
    bx(a, h + y, -depth, b, h + top, depth, c);
  const beam = (w: number, y: number, top: number, depth: number, c: number) => layer(-w, w, y, top, depth, c);
  const posts = [-half - 2, half + 2];
  const edge = half + 10;
  const tile = 0x353843;
  // 抱头梁出跳，柱中心至左右各悬挑五格。坐斗托檐，不让斗拱盖住门口。
  for (const x of posts) {
    layer(x - 2, x + 2, -5, -4, 3, binding);
    layer(x - 3, x + 3, -1, 0, 4, post);
    layer(x - 5, x + 5, 1, 1, 5, light);
  }
  beam(half + 4, 1, 1, 3, shade);
  switch (place) {
    case 'hj': {
      // 黄巾村的秸秆披顶，草束错落，横木压脊。中央留出原有黄巾布的悬挂面。
      beam(edge, 2, 2, 6, 0x836039);
      beam(edge - 1, 3, 4, 5, 0xae8247);
      beam(edge - 2, 5, 5, 3, cap);
      beam(edge - 3, 6, 6, 1, 0xddba76);
      for (const x of [-22, -8, 8, 22]) {
        layer(x - 1, x, 3, 4, 6, post);
        layer(x - 1, x, 5, 5, 4, post);
        layer(x - 1, x, 6, 7, 2, light);
      }
      break;
    }
    case 'ly': {
      // 洛阳西披失火，东坡保留封山与铜鸱尾。断椽沿烧缺处逐层露出。
      beam(edge, 2, 2, 5, 0x372c29);
      layer(-15, edge - 1, 3, 3, 6, tile);
      layer(-11, edge - 2, 4, 5, 4, cap);
      layer(-5, edge - 4, 6, 6, 2, shade);
      layer(-2, edge - 5, 7, 7, 1, 0x786462);
      layer(edge - 7, edge - 4, 7, 8, 1, binding);
      layer(edge - 4, edge - 3, 9, 9, 1, binding);
      for (const x of [-26, -22, -18, -14]) layer(x, x + 1, 3, x === -22 ? 4 : 3, 6, x === -22 ? 0x352927 : 0x694335);
      beam(6, -5, 1, 3, binding);
      beam(5, -4, 0, 3, shade);
      break;
    }
    case 'xp': {
      // 下邳冰封水门，垛口有雪冠，闸槽中保留短齿。
      beam(edge, 2, 3, 5, shade);
      beam(edge - 1, 4, 4, 4, cap);
      for (const x of [-24, -12, 0, 12, 24]) {
        layer(x - 3, x + 3, 5, 7, 3, post);
        layer(x - 4, x + 4, 8, 8, 4, cap);
      }
      for (const x of [-14, -7, 0, 7, 14]) {
        layer(x - 1, x + 1, -6, -2, 1, shade);
        layer(x, x, -7, -7, 1, light);
      }
      break;
    }
    case 'wl': {
      // 乌林船厂的双桅横桁。缆绳从两端下垂，中央穿过方滑车。
      beam(edge, 2, 3, 2, post);
      beam(edge - 1, 4, 4, 2, light);
      for (const x of posts) {
        layer(x - 2, x + 2, 2, 7, 3, post);
        layer(x - 2, x + 2, 3, 5, 3, binding);
        layer(x - 1, x + 1, 8, 8, 2, light);
      }
      for (let i = 0; i < 4; i++) {
        const x = i * 4 + 2, y = i - 7;
        for (const sign of [-1, 1]) layer(sign * (x + 2) - 2, sign * (x + 2) + 2, y, y, 1, binding);
      }
      for (const x of [-18, 18]) layer(x, x, -4, -3, 1, binding);
      beam(2, -9, -3, 2, shade);
      beam(1, -8, -5, 2, 0xa16a38);
      break;
    }
    case 'cx': {
      // 崔府四角起翘，雪覆瓦垄。两只朱漆纱灯挂在耳枋下。
      beam(edge, 2, 2, 6, tile);
      beam(edge - 3, 3, 4, 5, cap);
      beam(edge - 5, 5, 5, 3, 0xa6b4c7);
      beam(edge - 6, 6, 6, 1, cap);
      for (const sign of [-1, 1]) {
        const x = sign * (edge - 2), lamp = sign * (half - 6);
        layer(x - 2, x + 2, 3, 4, 6, tile);
        layer(x - 1, x + 1, 5, 5, 6, cap);
        layer(x - sign * 5 - 1, x - sign * 5 + 1, 6, 7, 1, tile);
        layer(x - sign * 4, x - sign * 4, 8, 8, 1, cap);
        layer(lamp, lamp, -5, -3, 0, shade);
        layer(lamp - 2, lamp + 2, -6, -6, 2, binding);
        layer(lamp - 2, lamp + 2, -11, -7, 2, 0xbd3a23);
        layer(lamp - 1, lamp + 1, -10, -8, 2, 0xffb65b);
        layer(lamp - 1, lamp + 1, -12, -12, 1, shade);
      }
      break;
    }
    case 'nr1': {
      // 官驿门用双层穿枋和缚桩，斜挑的木牙露在天际线上。
      beam(edge, 2, 3, 2, post);
      for (const x of posts) {
        const sign = Math.sign(x);
        layer(x - 2, x + 2, 2, 7, 3, shade);
        layer(x - 2, x + 2, 2, 4, 3, binding);
        layer(x - 1, x + 1, 8, 8, 1, light);
        for (let i = 0; i < 3; i++) {
          const end = x + sign * (3 + 2 * i);
          layer(end - 1, end + 1, 4 + i, 5 + i, 1, post);
        }
      }
      beam(10, -5, 0, 3, shade);
      beam(9, -4, -1, 3, light);
      for (const x of [-7, 7]) layer(x, x, -5, 0, 3, 0x493421);
      break;
    }
    case 'nr2': {
      // 药坞两座出烟口穿透青瓦坡，铜压角下留一道透气缝。
      beam(edge, 2, 2, 5, shade);
      beam(edge - 2, 3, 3, 4, 0x557462);
      beam(edge - 4, 4, 4, 2, cap);
      for (const x of [-15, 15]) {
        layer(x - 5, x + 5, 4, 5, 3, post);
        for (const dx of [-3, 3]) layer(x + dx - 1, x + dx + 1, 6, 7, 2, binding);
        layer(x - 5, x + 5, 8, 8, 4, shade);
        layer(x - 3, x + 3, 9, 9, 2, cap);
      }
      break;
    }
    case 'nr3': {
      // 铁营的铆板、护楞和外露铁牙。中央护板向下收窄，背后露出炉火色风孔。
      beam(edge, 2, 4, 4, shade);
      beam(edge - 1, 5, 5, 4, cap);
      for (const x of [-24, -16, -8, 8, 16, 24]) {
        layer(x - 1, x + 1, 2, 6, 5, 0x44464f);
        layer(x, x, 3, 4, 5, binding);
      }
      beam(8, -5, 7, 4, 0x37353a);
      beam(5, -8, -6, 3, shade);
      beam(6, 8, 8, 4, cap);
      for (const x of [-4, 0, 4]) layer(x, x + 1, -4, 4, 4, 0xb9582d);
      break;
    }
    case 'nr4': {
      // 函谷双阙，下层通梁，中间空出一道天光。左右石璧互为黑白。
      beam(edge, 2, 2, 5, tile);
      beam(edge - 1, 3, 3, 4, cap);
      for (const x of posts) {
        layer(x - 4, x + 4, 4, 6, 3, post);
        layer(x - 6, x + 6, 7, 7, 5, shade);
        layer(x - 5, x + 5, 8, 8, 4, cap);
        layer(x - 3, x + 3, 9, 9, 1, 0xadb5c3);
        const mid = Math.sign(x) * 10;
        layer(mid - 4, mid + 4, -6, 0, 3, binding);
        layer(mid - 3, mid + 3, -5, -1, 3, x < 0 ? shade : cap);
      }
      break;
    }
  }
}

/** 只在一段面朝战场的长墙开间。剔掉面层两格，墙芯连续，窗棂与承檐均在原七格厚度内。 */
export function wallWindow(box: (x: number, y: number, z: number, u: number, v: number, w: number, color: number | null) => void,
  place: District, along: 'x' | 'z', out: number, centre: number, face: number, base: number) {
  const [post, shade, light, metal, cap] = timber[place];
  const frame = (a: number, b: number, y: number, top: number, depth: number, color: number | null) => {
    const x = centre + a, end = centre + b;
    const z = face + depth * out, back = face + 3 * out;
    if (along === 'x') box(x, base + y, z, end, base + top, back, color);
    else box(z, base + y, x, back, base + top, end, color);
  };
  frame(-18, 18, 9, 30, 0, null);
  frame(-18, 18, 9, 30, 2, shade);
  frame(-18, 18, 9, 10, 0, post);
  frame(-18, 18, 11, 11, 0, light);
  frame(-18, 18, 27, 28, 0, post);
  frame(-18, 18, 29, 30, 1, cap);
  for (const x of [-17, 17]) frame(x - 1, x + 1, 12, 26, 0, post);
  if (place === 'hj' || place === 'nr2') {
    // 草帘半卷，药坞的晾架从上梁垂下长短两档药束。
    frame(-15, 15, 23, 26, 1, light);
    if (place === 'nr2') {
      for (const x of [-12, -4, 4, 12]) {
        frame(x, x, 20, 23, 1, metal);
        frame(x - 2, x + 2, x < 0 ? 14 : 16, 20, 1, x === -4 || x === 12 ? 0x879452 : 0x66753d);
      }
    } else {
      for (const y of [15, 19, 22]) frame(-15, 15, y, y + 1, 1, cap);
      for (const x of [-11, 11]) frame(x, x + 1, 12, 26, 0, post);
    }
  } else if (place === 'cx' || place === 'nr4') {
    // 崔府暖纸回纹窗与函谷九宫石格。上下冒头之间保留一道暗缝。
    frame(-15, 15, 12, 26, 2, place === 'cx' ? 0xd49455 : 0x8a8c99);
    for (const x of [-10, -5, 0, 5, 10]) frame(x, x, 12, 26, 1, shade);
    for (const y of [16, 22]) frame(-15, 15, y, y, 1, shade);
    if (place === 'nr4') {
      frame(-9, -6, 17, 21, 0, cap);
      frame(6, 9, 17, 21, 0, shade);
    } else frame(-2, 2, 17, 21, 0, post);
  } else if (place === 'wl' || place === 'xp') {
    // 水寨横向舷窗，水城保留三扇高位窄孔，压一层积霜。
    frame(-15, 15, 12, 15, 1, light);
    for (const x of [-7, 7]) frame(x - 1, x + 1, 16, 26, 0, post);
    if (place === 'xp') frame(-15, 15, 16, 16, 0, cap);
    else frame(-15, 15, 23, 26, 1, post);
  } else {
    // 洛阳火损棂，官驿囚栏与铁营通风炉窗。
    if (place === 'nr3') frame(-13, 13, 14, 20, 2, 0xac502b);
    for (const x of [-12, -6, 0, 6, 12]) {
      frame(x - 1, x + 1, 12, place === 'ly' && x < 0 ? 17 : 26, 1, place === 'nr3' ? 0x525460 : light);
    }
    frame(-15, 15, 21, 22, 0, place === 'nr1' ? metal : post);
  }
}
