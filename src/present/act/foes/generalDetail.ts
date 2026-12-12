import type { V } from '../../bestiary/kit';
import { B, cbox2, MX, SIDES, sculptHand } from './fine_kit';

// 只服务于北道与六将的同尺寸骨架。中心面留给 actorFace 的眉、眼、鼻和口型。
export function finishHands(v: V, skin: number, shadow: number, rim: number, leather: number) {
  for (const [side, s] of SIDES) {
    const w = Math.abs(v.bonesAbs.get('hand' + side)!.p.x);
    const [a, b] = MX(s, w - 1, w + 2);
    const hand = 'hand' + side, fore = 'fore' + side;
    sculptHand(v, hand, s, a, b, 17, 20, -1, 2, skin, shadow);
    const [u, t] = MX(s, w - 2, w - 1);
    B(v, hand, u, 19, 0, t, 20, 2, skin);
    const [f, g] = MX(s, w, w + 1);
    B(v, hand, f, 17, 2, g, 17, 2, shadow);
    // 腕口缩一圈，用收紧的护腕接住虎口。
    for (const x of [a, b]) for (const z of [-2, 2]) B(v, fore, x, 21, z, x, 25, z, null);
    cbox2(v, fore, a, 21, -2, b, 21, 2, leather, 1);
    cbox2(v, fore, a, 22, -2, b, 22, 2, rim, 1);
    B(v, fore, f, 23, 2, g, 26, 2, leather).box(f, 26, 2, g, 26, 2, rim);
  }
}

// 上下两片袍子各自跟随原有骨骼。内腔给双腿和靴子，底摆的暗面向内折一格。
export function longRobe(v: V, hem: number, width: number, cloth: number, shade: number, silk: number, border: number) {
  const joint = v.bonesAbs.get('robe2')!.p.y;
  for (let y = 19; y >= hem; y--) {
    const w = y >= 15 ? 9 : y >= 10 ? 10 : y >= 7 ? Math.min(11, width) : width;
    const d = y >= 14 ? 5 : y >= 9 ? 6 : 7;
    const p = y < joint ? 'robe2' : 'robe1';
    v.part(p);
    for (let x = -w; x < w; x++) for (let z = -d; z <= d; z++) {
      const a = x < 0 ? -1 - x : x, b = Math.abs(z);
      const ex = w - 1 - a, ez = d - b;
      if (ex + ez < 3 || (ex >= 2 && ez >= 2 && ex + ez >= 6)) continue;
      const line = a === 3 || (ex === 2 && ez < 2);
      const col = y === hem ? shade : y === hem + 1 ? border :
        z > 0 && a < 2 ? silk : line ? shade : cloth;
      if (!v.get(x, y, z)) v.set(x, y, z, col);
      if (z === d && a > 3 && a < 6 && y >= hem + 2) v.set(x, y, z + 1, cloth);
    }
  }
}

// 盔额的谷、额心和护耳是三个不同深度，侧后面有分段垂下的护颈。
export function helm(v: V, body: number, dark: number, edge: number, crest: number, cheek: number) {
  for (const [s, x] of [[1, 6], [-1, -7]] as const) {
    const inner = x - s;
    // 与护颈搭到 z=-4，完整包进耳后鬓角，避免把六格头发单独留在头骨外。
    B(v, 'hat', x, cheek + 1, -4, inner, 49, 2, body);
    B(v, 'hat', x, cheek, 0, inner, 48, 3, dark);
    B(v, 'hat', x, cheek + 1, 1, x, 46, 3, body);
    B(v, 'hat', inner, 45, 4, inner, 48, 4, edge);
    B(v, 'hat', x, 48, -5, x, 49, 1, edge);
  }
  cbox2(v, 'hat', -6, 44, -7, 5, 48, -4, body, 1);
  B(v, 'hat', -5, 44, -7, 4, 44, -7, dark);
  B(v, 'hat', -5, 46, -7, 4, 46, -7, dark);
  B(v, 'hat', -4, 49, 6, 3, 50, 7, edge);
  B(v, 'hat', -2, 50, 6, 1, 52, 7, body);
  B(v, 'hat', -1, 49, 7, 0, 51, 7, crest);
  B(v, 'hat', -1, 53, 6, 0, 55, 6, edge);
}

// 肩披的弧面从后颈延至锁骨，低于下颌。收出侧面颈窝，避免整块平顶。
export function yoke(v: V, col: number, dark: number, light: number, oneSide = false) {
  B(v, 'chest', -5, 37, -5, 4, 38, -3, col);
  for (const [, s] of SIDES) {
    if (oneSide && s < 0) continue;
    const [a, b] = MX(s, 3, 7), [i, j] = MX(s, 2, 5), [u, t] = MX(s, 5, 7);
    cbox2(v, 'chest', a, 36, -5, b, 37, 6, col, 1);
    cbox2(v, 'chest', i, 38, -4, j, 38, 4, light, 1);
    B(v, 'chest', i, 36, 5, j, 37, 6, col);
    B(v, 'chest', u, 34, 5, t, 35, 6, col).box(u, 34, 6, t, 34, 6, dark);
  }
}

export function relief(v: V, part: string, s: number, x: number, y: number, z: number, lines: string[], colors: number[]) {
  // 基座和花纹分别出一格，纹样按对称局部坐标刻入曲面。
  v.part(part);
  for (const [row, line] of lines.entries()) for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') continue;
    const a = s > 0 ? x + i : -1 - x - i;
    const k = Number(line[i]);
    if (!v.get(a, y - row, z - 1)) v.set(a, y - row, z - 1, colors[0]);
    v.set(a, y - row, z, colors[k]);
    if (k >= 2) v.set(a, y - row, z + 1, colors[k]);
  }
}

// 护膝随膝下骨，垂甲随左右腿。只在原关节两端分别收放，靴底仍落在 y=0。
type ArmourName = 'lifeng' | 'tiezhen' | 'zhangliao' | 'xiahoudun' | 'lubu' | 'zhaoyun';
const harness = {
  // 主铁、背光、受光、缘条、腰布、扣眼
  lifeng:    [0x494c57, 0x282a34, 0x6e717a, 0xb68748, 0x87272b, 0xe1ae57],
  tiezhen:   [0x373944, 0x1b1e28, 0x555664, 0xb98238, 0x243663, 0xe5b151],
  zhangliao: [0xaab7cc, 0x526079, 0xdde5ee, 0xb1823b, 0xb12632, 0xe7b14d],
  xiahoudun: [0x31323b, 0x181820, 0x4c505e, 0xa53236, 0x73232a, 0xc2934c],
  lubu:      [0x35303e, 0x171521, 0x514858, 0xaa7b32, 0x952128, 0xe7b04a],
  zhaoyun:   [0xc3ccde, 0x61718c, 0xe9eef6, 0x8d9cb8, 0x243556, 0xe0e6ed],
} as const;

export function warDress(v: V, name: ArmourName) {
  const [base, shade, light, rim, cloth, clasp] = harness[name];
  const tiger = name === 'tiezhen', border = name === 'lifeng', silver = name === 'zhangliao';
  const general = name === 'lubu' || name === 'zhaoyun';
  const wide = tiger || name === 'lubu' || name === 'xiahoudun';
  const black = 0x201d24;
  for (const [L, s] of SIDES) {
    const leg = 'leg' + L, shin = 'shin' + L, foot = 'foot' + L;
    const [a,b] = MX(s, 2,7), [i,j] = MX(s, 3,6), [u,t] = MX(s,4,5);
    // 靴筒上松下紧。内侧留空，外侧延伸到袜口，靴尖向前上方包一层旧铁。
    cbox2(v,foot,a,0,-3,b,0,6,0x14131a,1);
    cbox2(v,foot,a,1,-3,b,1,6,black,1);
    B(v,foot,i,1,5,j,2,6,shade).box(i,2,5,j,2,5,base);
    B(v,foot,u,2,6,t,2,6,name === 'lubu' ? rim : base);
    cbox2(v,foot,i,3,-2,j,3,3,0x493532,1);
    B(v,foot,u,3,3,t,3,3,0x78533d);
    cbox2(v,shin,i,4,-3,j,6,2,black,1);
    cbox2(v,shin,a,7,-3,b,10,3,shade,2);
    cbox2(v,shin,a,9,-3,b,10,3,base,1);
    cbox2(v,shin,a,10,-3,b,10,3,rim,1);
    B(v,shin,i,6,2,j,9,3,base).box(u,6,3,t,9,3,light);
    B(v,shin,u,8,4,t,10,4,base);
    B(v,shin,i,11,2,j,11,3,shade);
    // 侧边的下摆比内侧低，膝上有清楚的裤褶和内衬断面。
    const [m,n] = MX(s,5,8), [p,q] = MX(s,7,9);
    B(v,leg,i,12,2,j,14,3,shade).box(u,13,3,t,14,3,base);
    cbox2(v,leg,m,14,-3,n,17,4,base,1);
    cbox2(v,leg,p,15,-3,q,17,3,shade,1);
    cbox2(v,leg,p,15,-3,q,15,3,rim,1);
    B(v,leg,m,15,4,n,17,4,base).box(m,15,4,n,15,4,rim);
    B(v,leg,i,17,5,j,19,5,base).box(i,19,5,j,19,5,light);
    B(v,leg,u,16,5,t,17,5,shade);
    if (tiger || name === 'lubu') B(v,leg,u,17,6,t,19,6,rim);
  }

  if (general) return;
  // 收窄腰的外轮廓，铠裙压在腰带下。立体腹甲上宽下窄，避免直桶贯穿胸腹。
  const waist = wide ? 7 : 6;
  for (const [key,c] of v.cells) {
    if (c.part === 'spine' && c.y <= 26 && Math.abs(c.x + 0.5) > waist) v.cells.delete(key);
  }
  cbox2(v,'spine',-waist,24,-5,waist-1,25,5,shade,2);
  cbox2(v,'spine',-waist-1,26,-5,waist,27,5,base,2);
  cbox2(v,'spine',-waist-1,28,-5,waist,29,6,shade,2);
  // 中央护腹分四种。边军皮绦、虎贲铜兽、银甲叶片、玄甲朱绳。
  if (border) {
    B(v,'spine',-4,25,5,3,28,6,base).box(-3,28,6,2,28,6,light);
    B(v,'spine',-1,25,6,0,29,6,shade);
    for (const [,s] of SIDES) {
      const [a,b] = MX(s, 2,5), [i,j] = MX(s, 5,6);
      B(v,'chest',a,30,6,b,34,6,base).box(a,32,6,b,32,6,shade);
      B(v,'chest',i,30,6,j,35,6,0x482b25).box(i,32,7,j,33,7,rim);
      B(v,'spine',i,26,5,j,28,5,0x54382b);
    }
    B(v,'chest',-2,30,6,1,32,6,shade).box(-1,31,7,0,33,7,base);
    B(v,'chest',-3,34,6,0,35,6,cloth);
  } else if (tiger) {
    cbox2(v,'spine',-5,25,4,4,29,7,base,1);
    relief(v,'spine',1,-4,29,8,[' 11  11 ',' 022220 ','  2002  ','  1221  ','   11   '],[shade,rim,clasp]);
    for (const [,s] of SIDES) {
      const [a,b] = MX(s, 3,7);
      cbox2(v,'chest',a,30,5,b,33,7,base,1);
      B(v,'chest',a,31,7,b,31,7,rim);
    }
    B(v,'chest',-2,30,7,1,32,7,cloth).box(-1,30,8,0,31,8,0x3f5181);
  } else if (silver) {
    B(v,'spine',-4,25,5,3,29,6,base);
    B(v,'spine',-4,27,6,3,27,6,shade);
    B(v,'spine',-2,25,7,1,26,7,light);
    for (const [,s] of SIDES) {
      const [a,b] = MX(s, 1,4), [i,j] = MX(s, 5,6);
      B(v,'chest',a,30,7,b,33,7,base).box(a,31,7,b,31,7,shade);
      B(v,'chest',i,30,6,j,35,7,0x73402a).box(i,34,7,j,35,7,rim);
      B(v,'spine',i,26,5,j,29,5,0x674531);
    }
    B(v,'chest',-1,30,7,0,33,7,light);
  } else {
    // 夏侯惇的束带埋在甲片之下，斜拔出的两侧向胸前的苍青领口聚拢。
    B(v,'spine',-5,25,5,4,29,6,base).box(-4,26,6,3,26,6,shade);
    for (const [,s] of SIDES) {
      const [a,b] = MX(s,3,6), [i,j] = MX(s,4,5);
      B(v,'spine',i,25,6,j,29,6,cloth).box(i,28,7,j,29,7,rim);
      cbox2(v,'chest',a,30,5,b,33,7,base,1);
      B(v,'chest',i,30,7,j,34,7,cloth).box(i,31,8,j,32,8,rim);
    }
    B(v,'chest',-3,30,6,2,32,7,0x193438).box(-2,32,8,1,33,8,0x2c5050);
    B(v,'spine',-2,28,7,1,29,7,0x525363);
  }
  // 宽皮封和嵌套方扣。垂带在扣侧打结，避免整条红线直落到底。
  cbox2(v,'hips',-9,21,-5,8,23,6,0x432c26,2);
  cbox2(v,'hips',-9,23,-5,8,23,6,cloth,2);
  B(v,'hips',-3,21,6,2,23,7,rim).box(-2,21,7,1,22,7,shade);
  B(v,'hips',-1,22,8,0,23,8,clasp);
  B(v,'hips',-7,21,6,-6,23,6,0x835b43).box(5,21,6,6,23,6,0x835b43);
  if (name === 'xiahoudun') {
    B(v,'hips',-2,15,6,1,19,6,base).box(-2,15,6,1,15,6,shade);
    B(v,'hips',-1,17,7,0,20,7,cloth);
  } else {
    B(v,'hips',2,15,6,3,20,6,cloth);
    B(v,'hips',2,19,7,4,21,7,cloth).box(2,19,7,3,19,7,shade);
    B(v,'hips',4,15,7,5,19,7,cloth);
    B(v,'hips',4,14,7,5,15,7,tiger ? rim : 0x651f28);
  }
}

// 翼、卷云、兽面都与各侧上臂一体运动，保留手肘的旋转余量。
export function generalFinish(v: V, id: 'zhaoyun' | 'lubu' | 'xiahoudun' | 'luxun') {
  if (id !== 'luxun') warDress(v, id);
  const hair = 0x211c22, sheen = 0x40343a, gold = 0xd4a24f, glint = 0xf1cf7e;
  if (id === 'zhaoyun') {
    const silver = 0xc2cbdc, steel = 0x838ca6, snow = 0xecebf0, indigo = 0x303552;
    helm(v, silver, steel, snow, 0xa9b2c6, 42);
    // 眉庇两侧回云，护颊下端收尖，和张辽的金色上扬耳翼分开。
    for (const [L, s] of SIDES) {
      relief(v, 'hat', s, 1, 53, 7, [' 11 ', '1201', '2112', ' 11 '], [steel, silver, snow]);
      const [a,b] = MX(s, 5, 5);
      B(v, 'hat', a, 40, 3, b, 43, 4, silver);
      relief(v, 'arm' + L, s, 9, 37, 3, [' 111 ', '11221', '12001', '11211', ' 000 '], [steel, silver, snow]);
      const [u,t] = MX(s, 4, 6);
      B(v, 'chest', u, 30, 7, t, 35, 7, snow).box(u, 30, 7, t, 30, 7, silver);
      const [i,j] = MX(s, 4, 5);
      B(v, 'leg' + L, i, 14, 4, j, 18, 4, indigo);
    }
    v.paint(c => c.c === 0xffffff ? snow : undefined, 'chest');
    B(v, 'zpA1', -1, 60, -7, 0, 62, -4, 0xc02130);
    B(v, 'zpA1', -1, 63, -5, 0, 64, -2, 0xdc3038);
    B(v, 'zpA2', -1, 42, -11, 0, 51, -11, 0x9d1b26);
    B(v, 'hips', -1, 15, 6, 0, 19, 6, silver);
  } else if (id === 'lubu') {
    const red = 0xb42631, deep = 0x731a25, bronze = 0x9e6928;
    // 发根向后梳，冠梁从发髻里长出。保留两组原有的三节翎骨。
    cbox2(v, 'head', -4, 49, -8, 3, 53, -4, hair, 1);
    cbox2(v, 'head', -3, 53, -7, 2, 55, -4, sheen, 1);
    for (const [L,s] of SIDES) {
      const [a,b] = MX(s, 4, 5);
      B(v,'head',a,46,3,b,50,4,hair).box(a,49,4,b,50,4,sheen);
      relief(v, 'arm' + L, s, 10, 37, 4, ['  11  ', ' 1221 ', '110021', '020011', ' 1221 ', ' 0000 '], [0x25202a, bronze, gold]);
      const [x0,x1] = MX(s, 6, 8);
      B(v, 'chest', x0, 36, -5, x1, 39, -1, red);
      B(v, 'chest', x0, 39, -4, x1, 39, -1, deep);
      const [u,t] = MX(s, 2, 3);
      B(v, 'hat', u, 56, 0, t, 57, 3, bronze);
      B(v, 'hat', u, 60, 2, t, 61, 2, glint);
    }
    relief(v, 'chest', 1, -4, 35, 8, ['11    11', ' 22  22 ', ' 002200 ', '  1221  ', ' 21  12 '], [0x29202b, bronze, gold]);
    B(v, 'hat', -1, 53, 6, 0, 54, 6, red);
    B(v, 'hat', -1, 55, 4, 0, 57, 4, glint);
  } else if (id === 'xiahoudun') {
    // 立绘里是毛皮压在玄青衣领上，外缘取几片有重量的长毛束。
    const pine = 0x173a3d, jade = 0x29504f, fur = 0xbca998, tuft = 0xd9c8b3;
    yoke(v, fur, 0x816f65, tuft);
    for (const [L,s] of SIDES) {
      const p = 'arm' + L;
      for (const [x0,x1,y,z,c] of [[10,14,38,3,tuft],[10,15,36,4,fur],[12,16,34,4,fur],[15,17,33,2,0x927d70]]) {
        const [a,b] = MX(s,x0,x1);
        cbox2(v,p,a,y,-z,b,y+1,z,c,1);
      }
      const [a,b] = MX(s, 11,12);
      B(v, p, a, 33, 4, b, 37, 4, tuft);
      const [i,j] = MX(s, 5,6);
      B(v, 'head',i,43,1,j,44,3,hair);
      B(v, 'head',i,48,-2,j,50,1,hair);
    }
    cbox2(v, 'hat', -3, 55, -5, 2, 57, 0, hair, 1);
    B(v, 'hat', -2, 57, 0, 1, 57, 0, sheen);
    B(v, 'chest', -4, 34, 6, 3, 37, 6, pine);
    B(v, 'chest', -2, 32, 7, 1, 35, 7, jade).box(-1, 34, 8, 0, 35, 8, gold);
    B(v, 'head', -2, 38, 4, 1, 39, 5, hair);
  } else {
    // 陆逊的中分垂鬓、发髻、镂空白玉冠和浅绿宽袖。
    const ivory = 0xeee9da, celadon = 0x98b9a6, jade = 0x507b70;
    cbox2(v, 'head', -5, 49, -6, 4, 51, 4, hair, 2);
    B(v, 'head', -3, 50, 5, 2, 51, 5, sheen);
    for (const [L,s] of SIDES) {
      const [a,b] = MX(s, 4,4);
      B(v, 'head',a,43,3,b,48,4,hair);
      const [u,t] = MX(s, 2,3);
      B(v, 'hat', u,55,2,t,58,3,ivory);
      const [i,j] = MX(s, 9,13);
      cbox2(v,'arm'+L,i,29,-4,j,32,4,celadon,2);
      cbox2(v,'arm'+L,i,29,-4,j,29,4,ivory,1);
      const [x0,x1] = MX(s, 4,5);
      B(v,'chest',x0,31,5,x1,36,6,ivory).box(x0,32,6,x1,32,6,celadon);
    }
    B(v, 'hat', -2, 58, 2, 1, 59, 3, ivory).box(-1, 57, 3, 0, 58, 3, jade);
    B(v, 'chest', -2, 32, 6, 0, 34, 6, ivory).box(-2,30,6,-1,31,6,ivory);
    B(v, 'hips', 3, 14, 7, 4, 15, 7, jade);
  }
}
