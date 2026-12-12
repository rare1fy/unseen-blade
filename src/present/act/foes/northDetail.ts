import type { V } from '../../bestiary/kit';
import { B, cbox2, MX, SIDES, sculptPauldron } from './fine_kit';
import { helm, relief, warDress, yoke } from './generalDetail';
import { physician, poisonMaster } from './healerDetail';

const INK = 0x25232b, GOLD = 0xd39a4b, LIGHT = 0xefd092, BRONZE = 0x94612c;
const BLOOD = 0x80272b, SILVER = 0xafb9ce, IVORY = 0xede5ce;
const STEEL = 0x474957, DEEP = 0x292d39, COPPER = 0x93694d;

// 帽檐上每一圈有自己的宽度，疏竹筋只取八个方向。
export function rainHat(v: V, master: boolean, elite = false) {
  const brim = master ? 15.5 : elite ? 13 : 11.5;
  const base = master ? 0x262934 : 0x263932, rim = master ? 0x11161d : 0x172421;
  const ribs = master ? 0x414851 : 0x4b6051;
  const radii = master ? [brim,14,12,10,8,6,4,3,2] : [brim,brim-1,8,6,4,2];
  v.part('hat');
  for (const [i, r] of radii.entries()) {
    for (let x = -Math.ceil(r); x < r; x++) for (let z = -Math.ceil(r); z < r; z++) {
      const a = Math.abs(x + 0.5), b = Math.abs(z + 0.5), d = Math.hypot(a, b);
      // 后脑上方保留承托笠顶的内圈，与发冠、外层笠面都有面接触。
      if (d > r || (i < radii.length - 1 && d > 5 && d < radii[i + 1] - 3)) continue;
      const rib = a === 0.5 || b === 0.5 || a === b;
      v.set(x, 50 + i, z, i === 0 ? rim : rib ? ribs : base);
    }
  }
  const end = 50 + radii.length;
  B(v, 'hat', -1, end, -1, 0, end, 0, elite ? GOLD : 0x34544c);
  if (master || elite) for (const [,s] of SIDES) {
    for (const [x,z,y] of master ? [[13,4,41],[10,-10,39],[7,11,42],[14,-3,44]] : [[9,3,42],[8,-7,44]]) {
      const [a,b] = MX(s,x,x+1);
      B(v,'hat',a,y,z,b,49,z,0x254342).box(a,y,z,b,y+1,z,0x172429);
      B(v,'hat',a,48,z,b,49,z,elite ? BRONZE : 0x385a55);
    }
  }
}

export function herbBasket(v: V) {
  const straw = 0xaa8552, dark = 0x65442f;
  cbox2(v, 'chest', -5, 26, -12, 4, 29, -6, dark, 2);
  cbox2(v, 'chest', -6, 29, -13, 5, 38, -6, straw, 2);
  for (const y of [29,33,37]) cbox2(v, 'chest', -6,y,-13,5,y,-6,dark,2);
  for (const x of [-4,2]) B(v,'chest',x,29,-13,x+1,38,-13,0x86623e);
  cbox2(v, 'chest', -7,38,-14,6,39,-6,0xc49c63,2);
  cbox2(v, 'chest', -5,39,-13,4,39,-7,0x412f23,1);
  // 筐中药草和捆好的纸卷，左右两端留出空隙。
  for (const [x,z,h,c] of [[-4,-11,43,0x486c44],[-2,-10,45,0x668651],[0,-12,42,0x74975a],[2,-10,44,IVORY]]) {
    B(v,'chest',x,40,z,x+1,h,z+1,c);
    if (x===2) B(v,'chest',x,42,z,x+1,42,z+1,0x905642);
  }
}

export function jar(v: V, elite: boolean) {
  // 药罐留出颈和束口，外壁保留两条大铜箍。
  const bronze = elite ? 0xb88848 : 0x7f6845, glaze = 0x364d44;
  for (const [w,y0,y1,z0,z1,c] of [
    [5,25,26,-14,-6,bronze],[6,27,28,-15,-6,glaze],[7,29,36,-16,-6,glaze],
    [7,29,29,-16,-6,bronze],[7,36,36,-16,-6,bronze],[6,37,38,-15,-6,glaze],
    [4,39,41,-14,-8,0x273a31],[5,41,42,-15,-7,bronze],
  ]) cbox2(v,'chest',-w,y0,z0,w-1,y1,z1,c,2);
  cbox2(v,'chest',-4,42,-14,3,43,-8,0x2ec862,1,1);
  cbox2(v,'chest',-2,44,-12,1,elite?46:45,-9,0x70e78a,1,1);
  B(v,'chest',-2,31,-16,1,34,-16,0x257641).box(-1,31,-16,0,34,-16,0x48c478,0.65);
}

function collar(v: V, cloth: number, binding: number, right: boolean) {
  const s = right ? 1 : -1;
  for (const [x0,x1,y0,y1] of [[3,5,36,37],[1,3,33,35],[-1,1,30,32]]) {
    const [a,b] = MX(s,x0,x1);
    B(v,'chest',a,y0,5,b,y1,6,cloth);
    const x = s > 0 ? b : a;
    B(v,'chest',x,y0,6,x,y1,6,binding);
  }
  const [a,b] = MX(s,-2,0);
  B(v,'spine',a,24,5,b,29,5,cloth);
}

function sleeves(v: V, cloth: number, shadow: number, seam: number, width: number) {
  for (const [L,s] of SIDES) {
    const [a,b] = MX(s,9,width);
    cbox2(v,'arm'+L,a,30,-4,b,34,4,cloth,2);
    cbox2(v,'arm'+L,a,30,-4,b,30,4,shadow,2);
    cbox2(v,'arm'+L,a,31,-4,b,31,4,seam,2);
    const [x0,x1] = MX(s,11,12);
    B(v,'arm'+L,x0,32,4,x1,34,4,shadow);
  }
}

function beard(v: V, long: boolean) {
  // 银须从颌下向前弯，腾出领口，分成两束。眼口平面不叠体素。
  const pale = 0xe4e5df, mid = 0xc2c5c6, dark = 0x95999e;
  B(v,'head',-3,38,4,2,39,6,mid);
  B(v,'head',-3,36,6,2,38,7,mid);
  B(v,'head',-2,34,7,1,36,8,pale);
  B(v,'head',-2,long?30:33,8,-1,34,8,mid);
  B(v,'head',0,long?31:34,8,0,35,8,pale);
  for (const [,s] of SIDES) {
    const [a,b] = MX(s,4,5);
    B(v,'head',a,42,1,b,47,2,mid);
    B(v,'head',a,42,2,b,44,2,dark);
    B(v,'head',a,46,-5,b,long?49:47,-2,mid);
  }
  if (long) B(v,'head',1,32,8,1,34,8,dark);
}

function visor(v: V, cloth: number, light: number) {
  // 绕到耳后的系结，鼻梁下方收口，保留眼睛上方的空隙。
  for (const [,s] of SIDES) {
    const [a,b] = MX(s,4,5);
    B(v,'head',a,40,5,b,41,6,null);
    B(v,'head',a,42,0,b,43,4,cloth);
    B(v,'head',a,43,-4,b,43,1,light);
  }
  B(v,'head',-4,43,6,3,44,6,cloth).box(-2,42,6,1,42,6,light);
  B(v,'head',-3,40,6,2,40,6,cloth);
}

export function northPerson(v: V, id: 'huatuo' | 'zhangliao' | 'lifeng' | 'yindu' | 'tiezhen' | 'xieyuan', previous = false): V {
  if (!previous && id === 'huatuo') return physician(v);
  if (!previous && id === 'yindu') return poisonMaster(v);
  if (id === 'lifeng' || id === 'tiezhen' || id === 'zhangliao') warDress(v, id);
  switch (id) {
    case 'huatuo': {
      const sage = 0x51755c, pine = 0x2e473d, silk = 0xa2cbc7;
      beard(v,false);
      collar(v,IVORY,sage,false);
      sleeves(v,IVORY,0xb7b69a,sage,14);
      // 布巾收至后脑小结，医囊的皮带从右肩压在交领外。
      cbox2(v,'hat',-5,54,-6,4,56,3,silk,2);
      B(v,'hat',-4,53,-7,3,54,-6,0x5c8f94);
      B(v,'hat',3,50,-8,5,53,-7,0x6baba8).box(4,45,-8,5,49,-8,silk);
      B(v,'hat',-5,50,6,4,51,6,silk);
      B(v,'chest',4,30,6,5,37,6,0x66462e).box(4,34,7,5,35,7,0xa4764b);
      cbox2(v,'spine',2,24,6,6,29,8,pine,1);
      B(v,'spine',3,28,8,5,29,8,sage);
      break;
    }
    case 'zhangliao': {
      helm(v,0xb9c4d2,0x576174,GOLD,LIGHT,42);
      yoke(v,0xa11e31,BLOOD,0xc7393d);
      B(v,'head',-2,38,4,1,39,5,INK);
      for (const [L,s] of SIDES) {
        // 左右向外翻的护耳，盔身与垂下的三札护项相连。
        for (const [x0,x1,y0,y1,z0,z1,c] of [[6,8,51,54,-2,1,GOLD],[7,9,54,57,-4,0,SILVER],[9,10,57,60,-5,-3,0xe4e8f1]]) {
          const [a,b] = MX(s,x0,x1);
          B(v,'hat',a,y0,z0,b,y1,z1,c);
        }
        sculptPauldron(v,'arm'+L,s,9,15,31,37,-4,4,{base:SILVER,dark:0x69758a,light:0xe3ecf4,trim:BRONZE,lace:0xdde5ec});
        const [a,b] = MX(s,10,14);
        cbox2(v,'arm'+L,a,32,-4,b,32,4,0x718098,1);
        const [x0,x1] = MX(s,2,6);
        B(v,'leg'+L,x0,16,4,x1,18,4,0x8792a6);
        B(v,'leg'+L,x0,18,4,x1,18,4,SILVER);
      }
      B(v,'chest',-2,34,7,1,36,7,BRONZE).box(-1,35,8,0,36,8,GOLD);
      B(v,'hat',-1,55,-10,0,58,-8,BLOOD);
      break;
    }
    case 'lifeng': {
      const ochre = 0x79512d;
      helm(v,STEEL,DEEP,0x69707d,0x977660,42);
      yoke(v,ochre,0x493022,0x976943,true);
      // 边军披毡只压住左肩，背旗有磨损的叉尾。
      cbox2(v,'armL',9,35,-4,15,37,4,ochre,2);
      cbox2(v,'armL',9,33,-5,16,35,5,0x63422b,2);
      B(v,'armL',11,31,3,13,34,4,0x63422b);
      B(v,'chest',0,35,6,4,36,6,ochre).box(-2,35,6,0,36,7,BRONZE);
      // 旗座从肩后扣进胸背，避开可动披风的上缘。
      B(v,'chest',5,37,-7,6,37,-4,0x513424);
      B(v,'chest',7,48,-8,15,49,-7,BLOOD);
      B(v,'chest',10,48,-8,12,50,-7,null);
      B(v,'chest',9,54,-7,13,55,-7,LIGHT).box(11,52,-7,11,57,-7,LIGHT);
      B(v,'lfP1',-1,61,-7,0,63,-5,0xcb2b31);
      B(v,'lfP2',-1,43,-11,0,50,-10,0xad2630);
      B(v,'lfP2',-1,39,-10,0,41,-9,BLOOD);
      break;
    }
    case 'yindu': {
      visor(v,0x262838,0x3c3f50);
      sleeves(v,0x202f2b,0x101b1b,0x34503f,14);
      collar(v,0x385f48,0x1a3029,true);
      B(v,'chest',-4,36,5,-2,37,6,0x141e1b);
      for (const [x,y] of [[-5,30],[-2,32],[1,34],[4,36]]) {
        cbox2(v,'chest',x,y,6,x+2,y+2,8,0x45342c,1);
        B(v,'chest',x+1,y+1,8,x+1,y+2,8,0x846556);
      }
      B(v,'head',-4,42,-6,3,45,-5,INK);
      break;
    }
    case 'tiezhen': {
      const blue = 0x263865;
      helm(v,BRONZE,0x613e27,GOLD,LIGHT,41);
      yoke(v,blue,0x172440,0x465988);
      B(v,'head',-3,38,4,2,39,5,0x81848a);
      B(v,'head',-2,37,5,1,38,5,0xa5a5a4);
      for (const [L,s] of SIDES) {
        const [a,b] = MX(s,4,5);
        B(v,'hat',a,57,4,b,59,4,0x634329);
        // 眉弓、眼窝、肉鼻、下颚使用三层深度，侧看仍保留虎吞形体。
        relief(v,'arm'+L,s,10,39,4,[' 12  21 ', ' 222221 ', '32111223','10311301','12022021',' 221122 ','  3003  '], [0x462d24,BRONZE,GOLD,LIGHT]);
        const [x0,x1] = MX(s,16,18);
        cbox2(v,'arm'+L,x0,34,-3,x1,37,3,BRONZE,1);
        B(v,'arm'+L,x0,36,0,x1,36,2,GOLD);
        const [u,t] = MX(s,3,6);
        B(v,'shin'+L,u,6,3,t,10,3,DEEP).box(u,10,3,t,10,3,BRONZE);
      }
      B(v,'chest',-3,33,7,2,36,7,blue).box(-1,33,8,0,35,8,GOLD);
      B(v,'chest',-1,30,7,0,32,7,0x314676);
      B(v,'hips',-4,15,5,3,20,5,DEEP).box(-3,15,6,2,16,6,BRONZE);
      break;
    }
    case 'xieyuan': {
      const purple = 0x30263e, solid = 0x201827, brocade = 0x917450;
      beard(v,true);
      sleeves(v,purple,solid,brocade,16);
      collar(v,0xe7dcc8,brocade,false);
      // 朝冠上部后屈，拱梁沿后枕下垂，冠额压一圈浅色玉带。
      cbox2(v,'hat',-5,57,-9,4,61,1,solid,2);
      cbox2(v,'hat',-4,61,-7,3,62,2,purple,1);
      for (const x of [-4,-1,2,4]) {
        B(v,'hat',x,56,-8,x,60,-7,brocade);
        B(v,'hat',x,61,-6,x,62,3,brocade);
      }
      B(v,'hat',-5,50,6,4,51,6,0xb7a083).box(-1,50,7,0,51,7,IVORY);
      for (const [,s] of SIDES) {
        const [a,b] = MX(s,4,6);
        B(v,'chest',a,30,6,b,37,7,0x73573e);
        const [i,j] = MX(s,5,5);
        B(v,'chest',i,32,7,j,35,7,0xb48e62);
        B(v,'spine',a,24,5,b,29,6,0x73573e);
        B(v,'head',a,45,-1,b,48,0,0xd7d5cc);
      }
      break;
    }
  }
  return v;
}

// 同一兵种的精英在轮廓上加一层冠服，普通兵保留各自的职业特征。
type Troop = 'jailer' | 'lasso' | 'potter' | 'blowdart' | 'baipi' | 'halberd' | 'chess_w' | 'chess_b';
export function northTroop(v: V, role: Troop, elite: boolean): V {
  switch (role) {
    case 'jailer': {
      // 公差帽分成压低的前檐和后片，首领加两侧展翅。
      cbox2(v,'hat',-5,55,-7,4,56,1,0x33303a,2);
      cbox2(v,'hat',-7,48,4,6,49,7,0x222029,1);
      B(v,'hat',-1,49,7,0,51,7,elite?GOLD:COPPER);
      if (elite) {
        B(v,'hat',-10,52,-5,9,53,-4,DEEP);
        B(v,'hat',-6,54,-4,5,54,-4,GOLD);
        yoke(v,0x633137,0x42232b,0x983539,true);
      } else collar(v,0x303242,0x9e3530,false);
      B(v,'hips',-7,18,4,-4,21,6,0x503329).box(-6,20,6,-5,20,6,COPPER);
      B(v,'head',-4,42,-6,3,44,-4,INK);
      break;
    }
    case 'lasso': {
      const felt = 0x8d704d, hide = 0x5d3c2c, wool = 0xb39b76;
      cbox2(v,'hat',-8,49,-8,7,50,7,wool,3);
      cbox2(v,'hat',-4,56,-4,3,57,3,felt,2);
      for (const [L,s] of SIDES) {
        const [a,b] = MX(s,5,7);
        cbox2(v,'hat',a,43,-3,b,49,1,hide,1);
        B(v,'hat',a,43,0,b,44,0,wool);
        const [i,j] = MX(s,10,14);
        cbox2(v,'arm'+L,i,32,-4,j,35,4,felt,2);
      }
      collar(v,0x412e24,wool,true);
      if (elite) {
        yoke(v,hide,0x3e2a21,wool);
        cbox2(v,'armR',-17,33,-4,-10,36,4,wool,2);
        B(v,'hat',-2,58,-2,1,59,1,BLOOD);
      }
      // 腰侧的盘绳在外缘留空心，背面两道横扎。
      v.part('hips').box(6,15,3,7,21,4,0xa67e48).box(8,15,2,9,21,3,0x805637)
        .box(7,15,3,8,16,4,0xc59d61).box(7,20,3,8,21,4,hide);
      break;
    }
    case 'potter': {
      visor(v,0x293139,0x475453);
      // 背篓承重的宽肩带和护肩，绿色集中在罐口。
      const strap = elite ? 0xa37b42 : 0x705139;
      for (const [,s] of SIDES) {
        const [a,b] = MX(s,4,5);
        B(v,'chest',a,30,5,b,37,6,strap).box(a,37,-5,b,38,5,strap);
        B(v,'chest',a,32,6,b,33,6,0x9b9170);
        B(v,'spine',a,25,5,b,29,5,strap);
      }
      cbox2(v,'hat',-5,54,-6,4,55,3,0x314838,2);
      B(v,'hat',-6,50,6,5,51,6,0x57735a);
      if (elite) {
        sleeves(v,0x34483a,0x1d2b26,BRONZE,16);
        cbox2(v,'hat',-3,56,-5,2,58,-1,0x405740,1);
      }
      break;
    }
    case 'blowdart': {
      visor(v,0x1e2729,0x303c3b);
      collar(v,0x1b2528,0x406452,true);
      yoke(v,0x294338,0x122325,0x436250,true);
      B(v,'head',-4,46,-6,3,49,-4,0x1b2424);
      cbox2(v,'chest',-5,26,-9,3,35,-6,0x233a30,2);
      B(v,'chest',-3,31,-9,1,32,-9,0x604731);
      if (elite) {
        B(v,'hat',-2,56,-3,1,57,2,0x668956);
        cbox2(v,'armL',9,34,-4,15,37,4,0x416355,2);
      }
      break;
    }
    case 'baipi': {
      helm(v,STEEL,DEEP,BRONZE,elite?LIGHT:GOLD,43);
      // 纵向红缨的前卫用窄肩和利落的双侧护胫。
      for (const [L,s] of SIDES) {
        const [a,b] = MX(s,3,6);
        B(v,'shin'+L,a,6,3,b,10,3,0x545c6a).box(a,9,3,b,9,3,BRONZE);
        const [i,j] = MX(s,3,4);
        B(v,'chest',i,30,6,j,36,6,BLOOD);
      }
      cbox2(v,'hat',-2,57,-5,1,60,1,BLOOD,1);
      if (elite) {
        B(v,'hat',-2,59,-8,1,62,-3,0xad2629).box(-1,54,-9,0,59,-7,BLOOD);
        yoke(v,BLOOD,0x521d1b,0xba3d34,true);
      }
      break;
    }
    case 'halberd': {
      helm(v,DEEP,0x181a22,BRONZE,GOLD,41);
      cbox2(v,'hat',-5,56,-6,4,58,4,STEEL,2);
      B(v,'hat',-1,56,-5,0,58,4,BRONZE);
      for (const [L,s] of SIDES) {
        sculptPauldron(v,'arm'+L,s,9,elite?18:16,30,38,-4,4,{base:DEEP,dark:INK,light:STEEL,trim:BRONZE,lace:elite?GOLD:STEEL});
        const [a,b] = MX(s,3,6);
        B(v,'chest',a,31,6,b,35,6,DEEP).box(a,35,6,b,35,6,BRONZE);
        if (elite) {
          const [i,j] = MX(s,4,6);
          B(v,'hat',i,56,-1,j,60,1,GOLD);
        }
      }
      B(v,'hips',-3,13,5,2,20,5,DEEP).box(-3,13,5,2,14,5,BRONZE);
      break;
    }
    case 'chess_w': {
      const ice = 0xd6e3e9, blue = 0x6485a0;
      sleeves(v,ice,blue,IVORY,elite?16:14);
      collar(v,IVORY,blue,false);
      cbox2(v,'hat',-4,58,-4,3,60,3,ice,1);
      B(v,'hat',-1,52,6,0,57,6,blue);
      for (const [,s] of SIDES) {
        const [a,b] = MX(s,5,6);
        B(v,'hat',a,41,-4,b,51,-3,ice).box(a,41,-4,b,42,-3,blue);
      }
      if (elite) {
        B(v,'hat',-9,55,-1,8,55,0,GOLD);
        cbox2(v,'hat',-3,61,-2,2,63,1,IVORY,1);
        yoke(v,ice,blue,IVORY);
      }
      break;
    }
    case 'chess_b': {
      // 握拳处按既有手掌向内收指，与下方掌缘相接。
      B(v,'handR',-10,17,0,-10,18,1,0xdfaa7c);
      // 黑棋的覆面独占整个正脸，眼孔保留原发光格。
      B(v,'head',-1,42,7,0,48,7,0x4b4652).box(-1,47,7,0,48,7,BRONZE);
      B(v,'head',-3,40,5,2,42,6,INK).box(-2,41,7,1,41,7,0x393547);
      for (const [L,s] of SIDES) {
        const [a,b] = MX(s,4,6);
        B(v,'hat',a,43,-2,b,51,3,INK);
        B(v,'hat',a,55,0,b,elite?62:59,3,0x504658);
        const [u,t] = MX(s,10,15);
        cbox2(v,'arm'+L,u,32,-4,t,36,4,INK,2);
        cbox2(v,'arm'+L,u,32,-4,t,32,4,BRONZE,2);
      }
      yoke(v,0x382e44,INK,elite?GOLD:0x52445e);
      if (elite) B(v,'hat',-2,57,-4,1,60,4,GOLD);
      break;
    }
  }
  return v;
}
