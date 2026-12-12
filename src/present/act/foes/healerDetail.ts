import type { V } from '../../bestiary/kit';
import { B, cbox2, MX, SIDES } from './fine_kit';

const PAPER = 0xeee5c9, FLAX = 0xc5b899, FOLD = 0x998a72;
const SAGE = 0x4e7560, PINE = 0x314e44, LEAF = 0x76937a;
const INK = 0x171921, LACQUER = 0x232731, MOSS = 0x24483d, MOSS_D = 0x172e2b;
const LEATHER = 0x69432e, BARK = 0x442e25, BRASS = 0xb38450;

// 两节原袍骨围住双腿，内层留空。医袍落地收圆，毒袍右侧撩起露出靴口，左侧有长衩。
function robe(v: V, physician: boolean) {
  const seam = v.bonesAbs.get('robe2')!.p.y;
  for (let y = 19; y >= 3; y--) {
    const w = y >= 15 ? 9 : y >= 10 ? 10 : physician ? 10 : 11;
    const d = y >= 15 ? 5 : y >= 10 ? 6 : 7;
    v.part(y >= seam ? 'robe1' : 'robe2');
    for (let x = -w; x < w; x++) for (let z = -d; z <= d; z++) {
      const a = x < 0 ? -1 - x : x, b = Math.abs(z);
      const ex = w - 1 - a, ez = d - b;
      if (ex + ez < 3 || (ex >= 2 && ez >= 2 && ex + ez >= 6)) continue;
      const front = z > 0, outer = ex <= 1, valley = a === 4 || (outer && z === -2);
      let hem: number, cloth: number;
      if (physician) {
        hem = outer || (front && a < 2) ? 6 : 5;
        cloth = valley ? PINE : a < 2 && front ? PAPER : a === 5 ? LEAF : SAGE;
        if (y === hem + 1) cloth = a < 2 && front ? FLAX : 0x879c7e;
        if (y === hem) cloth = PINE;
      } else {
        hem = front ? (x < -6 ? 8 : x < -2 ? 10 : x < 2 ? 7 : x < 6 ? 4 : 6)
          : (x < -4 ? 7 : x < 1 ? 4 : x < 5 ? 6 : 3);
        const overlap = front && x >= (y >= 15 ? -5 : y >= 10 ? -3 : 0);
        cloth = outer || valley ? INK : overlap ? MOSS : MOSS_D;
        if (y === hem + 1) cloth = overlap ? 0x376659 : 0x2b3940;
        if (y === hem) cloth = INK;
      }
      if (y < hem || v.get(x,y,z)) continue;
      v.set(x,y,z,cloth);
      if (z === d && y > hem && (physician ? a === 2 || a === 3 : x === 2 || x === 3))
        v.set(x,y,z + 1, physician ? (a === 2 ? LEAF : SAGE) : 0x315a4c);
      if (z === -d && y > hem && (x === -3 || x === -2)) v.set(x,y,z - 1,physician ? PINE : INK);
    }
  }
}

function torso(v: V, physician: boolean) {
  const cloth = physician ? SAGE : MOSS, deep = physician ? PINE : MOSS_D;
  const w = physician ? 8 : 9, waist = physician ? 6 : 7;
  const layer = (part: string, width: number, y0: number, y1: number, d: number, c: number) =>
    cbox2(v, part, -width, y0, -d, width - 1, y1, d, c, 2);
  layer('hips', 8, 20, 21, 5, cloth);
  layer('hips', waist + 1, 22, 23, 5, physician ? LEATHER : INK);
  layer('spine', waist, 24, 27, 4, cloth);
  layer('spine', w - 1, 28, 29, 5, cloth);
  layer('chest', w, 30, 34, 5, cloth);
  layer('chest', w - 1, 35, 35, 5, cloth);
  layer('chest', w - 2, 36, 36, 4, cloth);
  layer('chest', w - 3, 37, 37, 4, deep);
  layer('neck', physician ? 3 : 4, 38, 39, 3, physician ? 0xb47e54 : LACQUER);
  B(v,'neck',-2,38,-2,1,39,2,physician ? 0xb47e54 : INK);
  // 右衽交领：内领在喉部露出，外领接到腰后；肩带与衣褶错开深度。
  const inner = physician ? PAPER : INK, binding = physician ? LEAF : 0x476b54;
  B(v,'chest',-4,35,5,3,37,5,inner).box(-2,33,5,1,35,5,inner)
    .box(-5,34,5,-4,36,5,binding).box(-3,32,5,-2,34,5,binding);
  B(v,'chest',3,35,5,4,37,5,binding).box(1,33,6,3,35,6,binding)
    .box(-1,31,6,1,33,6,binding).box(-3,30,6,-1,31,6,binding);
  B(v,'spine',-4,28,5,-2,29,6,binding).box(-5,26,4,-3,27,5,binding)
    .box(-5,24,4,-4,25,5,deep).box(1,24,4,2,28,5,deep);
  B(v,'hips',-6,22,5,5,23,5,physician ? BARK : 0x483634)
    .box(-2,22,6,0,23,6,BRASS).box(-1,22,7,-1,23,7,deep);
}

// 医者左臂束袖托药，右臂宽袖向腕后垂下。殷毒一侧裹臂，另一侧垂长披片。
function sleeves(v: V, physician: boolean) {
  for (const [l,s] of SIDES) {
    const left = s > 0;
    const arm = 'arm'+l, fore = 'fore'+l;
    const sleeve = (part: string, i: number, j: number, y0: number, y1: number, z0: number, z1: number, col: number, r = 1) => {
      const [a,b] = MX(s,i,j);
      cbox2(v,part,a,y0,z0,b,y1,z1,col,r);
    };
    const inner = physician ? 8 : 9, loose = physician ? !left : left;
    const c = physician ? PAPER : loose ? MOSS : 0x242d30;
    const shadow = physician ? FLAX : loose ? MOSS_D : INK;
    const edge = physician ? SAGE : 0x386354;
    sleeve(arm,inner,13,29,33,-3,3,c,2);
    sleeve(arm,inner - 1,12,34,34,-3,3,c,2);
    sleeve(arm,inner - 1,11,35,35,-3,2,shadow);
    sleeve(arm,inner - 2,9,36,36,-2,2,physician ? SAGE : INK);
    sleeve(arm,inner,13,29,30,-3,3,shadow,2);
    sleeve(arm,10,11,31,33,3,3,shadow,0);
    if (loose) {
      sleeve(fore,9,14,24,28,-4,3,c,2);
      sleeve(fore,9,15,22,23,-5,3,shadow,2);
      sleeve(fore,9,15,22,22,-5,3,edge,2);
      sleeve(fore,11,14,19,21,-5,-2,shadow);
      sleeve(fore,12,14,18,19,-5,-3,edge);
      sleeve(fore,12,13,24,27,3,3,shadow,0);
      sleeve(fore,10,13,21,21,-2,2,physician ? FOLD : INK);
    } else {
      sleeve(fore,9,13,26,28,-3,2,c);
      sleeve(fore,9,13,26,26,-3,2,edge);
      sleeve(fore,10,13,21,25,-2,2,physician ? FLAX : INK);
      sleeve(fore,10,13,24,24,-2,2,physician ? SAGE : 0x3d5043);
      sleeve(fore,10,13,21,21,-2,2,physician ? FOLD : LEATHER);
    }
  }
}

function doctorHead(v: V) {
  const silver = 0xc2c9c9, white = 0xe9eadf, grey = 0x909c9f;
  // 侧鬓绕至颌角，须根从下巴底面往前卷。脸部画布留在 z=6、y=39..48。
  v.part('head').symBox(4,43,1,4,48,3,silver).symBox(4,42,2,4,44,3,grey)
    .symBox(3,41,3,4,42,4,silver).symBox(3,40,3,3,41,5,white)
    .symBox(4,44,-4,5,48,-2,silver).symBox(4,47,-1,5,48,2,white)
    .box(-4,42,-6,3,45,-4,grey).box(-3,44,-6,2,47,-5,silver);
  cbox2(v,'head',-4,39,3,3,40,5,silver,1);
  cbox2(v,'head',-4,37,4,3,38,7,silver,1);
  cbox2(v,'head',-3,34,6,2,36,8,grey,1);
  B(v,'head',-3,35,7,-2,38,7,white).box(-2,32,8,-1,36,8,white)
    .box(-1,30,8,0,33,8,silver).box(0,29,8,0,32,8,white)
    .box(0,34,8,1,36,8,silver).box(1,32,8,1,34,8,white)
    .box(2,34,7,2,37,7,white).box(0,36,7,0,38,7,grey);
  // 前低后高的青布包巾，后枕分出收紧的发髻与向一侧垂下的巾尾。
  const cloth = 0x86b9bb, light = 0xb0d4cf, seam = 0x507e83;
  v.part('hat');
  for (const [y,rx,rz,c] of [[49,6.6,6.6,seam],[50,7.1,7,cloth],[51,7.1,7,cloth],
    [52,6.7,6.4,cloth],[53,6,5.8,cloth],[54,4.7,4.5,light],[55,3.6,3.2,cloth]]) {
    for (let x=-7;x<7;x++) for (let z=-8;z<=6;z++) {
      const dx=(x+.5)/rx, dz=(z+.5+(y>=53?1.5:.5))/rz;
      if(dx*dx+dz*dz>1)continue;
      v.set(x,y,z,y === 51 && z >= 4 ? light : c);
    }
  }
  cbox2(v,'hat',-3,54,-6,3,56,-1,seam,2);
  cbox2(v,'hat',-2,56,-6,3,57,-1,cloth,1);
  cbox2(v,'hat',-1,58,-5,2,58,-2,light,1);
  B(v,'hat',-4,48,-6,3,49,-5,seam).box(3,49,-7,5,52,-5,seam)
    .box(4,48,-7,6,50,-6,light).box(5,44,-7,7,48,-6,cloth)
    .box(7,43,-7,8,45,-6,seam).box(4,45,-8,5,48,-8,seam);
}

function basket(v: V) {
  const reed = 0xaa7744, edge = 0xd1a164, shade = 0x68462c;
  // 竹篓偏向右肩。口沿外翻，内侧压暗，纵向的篾条夹在两圈横箍之间。
  cbox2(v,'chest',-7,25,-12,2,28,-6,shade,2);
  cbox2(v,'chest',-8,28,-13,3,33,-6,reed,2);
  cbox2(v,'chest',-9,34,-14,4,38,-6,reed,2);
  for (const [y,w] of [[28,6],[32,6],[36,7]]) {
    cbox2(v,'chest',-w-2,y,-w-7,w-3,y,-6,shade,2);
    B(v,'chest',-w,y+1,-w-7,w-5,y+1,-w-7,edge);
  }
  for (const x of [-6,-3,0]) {
    B(v,'chest',x,29,-13,x,31,-13,0x875b34).box(x,34,-14,x,35,-14,0x875b34);
  }
  cbox2(v,'chest',-10,38,-15,5,39,-6,shade,2);
  cbox2(v,'chest',-10,39,-15,5,39,-6,edge,2);
  cbox2(v,'chest',-9,39,-14,4,39,-7,0x40311e,2);
  B(v,'chest',-7,32,-6,-5,35,-5,LEATHER).box(2,32,-6,4,35,-5,LEATHER);
  // 一束药草高出肩线，两根错开的茎分别挑出宽叶和穗尖。另一边是捆好的纸包。
  B(v,'chest',-8,40,-11,-7,45,-10,0x475e36)
    .box(-10,43,-11,-8,45,-10,0x658445).box(-11,45,-11,-10,46,-10,0x93a75e)
    .box(-8,46,-11,-7,49,-10,0x73914e).box(-8,49,-11,-8,50,-10,0xaabb74)
    .box(-7,44,-12,-5,46,-11,0x4e7844).box(-6,46,-12,-5,47,-11,0x84a053)
    .box(-6,40,-13,-4,42,-12,0x708245).box(-5,42,-14,-4,44,-13,0x9ca867)
    .box(-4,40,-10,-2,41,-9,0x4d693d).box(-3,41,-10,-2,44,-9,0x739252);
  cbox2(v,'chest',0,40,-13,3,44,-10,FLAX,1);
  cbox2(v,'chest',0,42,-13,3,42,-10,0x985639,1);
  B(v,'chest',1,44,-12,2,44,-11,PAPER);
  // 背篓肩带和青囊的斜挎带共用一枚铜环。斜挎带跨越胸、腰两个活动关节。
  B(v,'chest',-7,34,-7,-6,36,-4,LEATHER).box(-7,36,-4,-6,36,4,LEATHER)
    .box(-7,33,4,-6,35,5,LEATHER).box(-6,32,6,-5,34,6,BARK)
    .box(-6,33,7,-5,34,7,BRASS).box(-5,31,6,-3,32,6,LEATHER)
    .box(-3,30,7,-1,31,7,LEATHER);
  B(v,'spine',-1,28,6,1,29,6,LEATHER).box(1,26,5,3,27,6,LEATHER)
    .box(3,24,5,5,26,5,LEATHER);
  cbox2(v,'hips',3,19,5,7,24,8,0x264942,1);
  cbox2(v,'hips',3,23,5,7,24,8,0x65918a,1);
  B(v,'hips',4,21,8,6,23,8,0x396c67).box(5,22,9,5,23,9,BRASS)
    .box(4,25,6,6,25,7,LEATHER);
}

// 葫芦沿用左手骨与原先的腕部支点，白玉下腹、细腰和软木塞分层收放。
function medicine(v: V) {
  for (const [y,r,c] of [[13,1,0x979e83],[14,2,0xc2c6a9],[15,3,0xd5d8b8],[16,3,0xe7e6c8],
    [17,3,0xf0efd5],[18,2,0xd5d8b8],[19,1,LEATHER],[20,2,0xd8dabd],[21,2,PAPER],
    [22,1,0xd6d6ba],[23,1,0x82603d],[24,1,BRASS]]) {
    cbox2(v,'offhand',12-r,y,5-r,12+r,y,5+r,c,r===3?2:1);
  }
  B(v,'offhand',11,16,8,12,17,8,0xfffae6).box(13,19,5,15,19,5,LEATHER)
    .box(15,17,5,15,18,5,BRASS);
}

export function physician(v: V) {
  for (const [k,c] of v.cells) if (c.part === 'head' && c.y >= 49) v.cells.delete(k);
  robe(v,true);
  torso(v,true);
  sleeves(v,true);
  doctorHead(v);
  basket(v);
  medicine(v);
  return v;
}

// 黑漆笠的外圈压低，笠顶陡起，纱围挂在檐下。正面只开一扇窄窗，左右垂片长短错落。
function veil(v: V) {
  const silk = 0x202e32, fold = 0x151f26, moss = 0x36514c;
  const radii = [16.5,15.5,13,11,9,7,6,5,4,3,2];
  v.part('hat');
  for (const [i,r] of radii.entries()) {
    for (let x=-17;x<17;x++) for (let z=-17;z<17;z++) {
      const a = Math.abs(x+.5), b = Math.abs(z+.5), d = Math.hypot(a,b);
      if (d>r || (d>5 && d < (radii[i+1] ?? 0)-2)) continue;
      const rib = a===.5 || b===.5 || a===b;
      const c = i===0 ? 0x12141c : rib ? 0x414554 : i===1 ? 0x303342 : LACQUER;
      v.set(x,50+i,z,c);
    }
  }
  cbox2(v,'hat',-2,59,-2,1,59,1,0x796041,1);
  B(v,'hat',-1,60,-1,0,61,0,0x36564a);
  // 宽纱片有暗褶和窄镶边，留缝透出后方轮廓。落端避开两臂和手中道具。
  for (const [s,x0,x1,z0,z1,end] of [
    [-1,6,8,12,13,43],[-1,10,12,8,10,38],[-1,13,14,3,6,41],
    [-1,14,15,-3,1,39],[-1,12,13,-8,-5,35],[-1,8,11,-11,-9,37],
    [1,7,9,11,12,40],[1,11,12,7,9,36],[1,13,14,2,5,39],
    [1,14,15,-4,0,37],[1,12,13,-8,-5,38],[1,8,11,-11,-9,34],
    [-1,4,7,-14,-13,36],[-1,0,3,-15,-14,34],[1,0,3,-15,-14,37],[1,4,7,-14,-13,35],
  ]) {
    const [a,b] = MX(s,x0,x1);
    const tip = s>0 ? b : a;
    B(v,'hat',a,end,z0,b,49,z1,silk)
      .box(tip,end,z0,tip,48,z1,fold)
      .box(a,end,z0,b,end+1,z1,fold)
      .box(a,48,z0,b,49,z1,0x313c3d);
    if (z0>0 || z0 < -12) {
      const z = z0 > 0 ? z1 : z0;
      B(v,'hat',tip,end+2,z,tip,47,z,moss);
    }
  }
  B(v,'hat',-12,39,10,-11,40,10,0x9a774b).box(-12,36,10,-12,38,10,0x447866);
  B(v,'hat',8,41,12,9,42,12,0x826343).box(9,38,12,9,40,12,0x447866);
}

function mask(v: V) {
  const shadow = 0x1b1c27, cloth = 0x303343, rim = 0x484c5c;
  // 下眼睑以下包过鼻梁和下颌；后脑系结、颈下围巾和胸前翻领连续上色。
  cbox2(v,'head',-6,40,-5,5,43,5,shadow,2);
  cbox2(v,'head',-6,42,-5,5,44,5,cloth,2);
  B(v,'head',-4,41,5,3,43,6,cloth)
    .box(-3,40,4,2,40,6,shadow).box(-4,44,5,3,44,6,rim)
    .box(-2,43,7,1,44,7,cloth).box(-1,44,7,0,44,7,rim)
    .box(-3,42,6,-2,42,6,rim).box(1,41,6,2,41,6,shadow)
    .symBox(4,43,1,5,44,4,cloth).symBox(4,45,3,4,48,4,shadow)
    .symBox(4,45,-3,5,49,1,shadow).box(-5,42,-6,4,48,-4,shadow)
    .box(-4,42,-7,3,43,-6,rim).box(-2,41,-8,0,44,-6,cloth);
  cbox2(v,'neck',-5,38,-4,4,39,5,shadow,2);
  B(v,'neck',-3,38,5,2,39,6,cloth).box(-2,38,6,0,38,6,shadow);
  cbox2(v,'chest',-6,36,-5,5,37,5,INK,2);
  B(v,'chest',-4,36,5,3,37,6,shadow).box(-4,35,5,0,36,6,cloth)
    .box(-3,34,6,-1,35,6,shadow).box(2,36,6,3,37,6,0x32353f);
}

function vials(v: V) {
  // 药袋从左锁骨跨至右胯，四个不同深浅的木塞压在暗色皮带外。
  B(v,'chest',5,34,5,7,36,5,INK).box(3,32,6,6,35,6,INK)
    .box(0,30,6,3,33,6,INK).box(-2,30,6,0,31,6,INK);
  B(v,'spine',-3,28,5,0,29,6,INK).box(-6,25,4,-3,27,5,INK);
  for (const [x,y,z] of [[5,33,7],[2,31,7],[-1,29,7],[-4,27,6]]) {
    const part = y>=30 ? 'chest' : 'spine';
    cbox2(v,part,x-1,y,z-1,x+1,y+1,z+1,0x604939,1);
    B(v,part,x,y+2,z,x,y+2,z,BRASS).box(x,y,z+1,x,y,z+1,0x876347);
  }
  // 肩披只覆左侧，背后布幅向相反方向折回，乌黑外层勾出偏斜的轮廓。
  cbox2(v,'armL',9,33,-5,15,35,4,INK,2);
  cbox2(v,'armL',8,36,-4,13,36,3,0x282e34,1);
  cbox2(v,'armL',7,37,-4,11,37,3,0x344239,1);
  cbox2(v,'armL',10,30,-5,15,32,4,0x252932,2);
  B(v,'armL',11,30,4,13,30,4,0x53674d).box(14,29,0,15,31,2,INK);
  B(v,'chest',3,34,-6,7,36,-5,INK).box(-1,31,-6,5,34,-5,0x212530)
    .box(-4,30,-6,1,31,-5,INK).box(-3,35,-6,3,36,-5,0x39534a);
  B(v,'spine',-6,26,-5,-3,29,-4,INK).box(-4,28,-6,-1,29,-5,INK);
  B(v,'hips',-7,20,4,-4,23,6,BARK).box(-6,22,7,-5,23,7,BRASS);
  B(v,'robe1',-6,13,5,-5,19,6,0x31594e).box(-6,13,6,-5,14,6,0x98703e)
    .box(-4,16,5,-3,19,6,0x634237).box(-4,15,6,-3,16,6,0xc79253);
}

export function poisonMaster(v: V) {
  for (const [k,c] of v.cells) if (c.part === 'head' && c.y >= 50) v.cells.delete(k);
  robe(v,false);
  torso(v,false);
  sleeves(v,false);
  mask(v);
  veil(v);
  vials(v);
  return v;
}
