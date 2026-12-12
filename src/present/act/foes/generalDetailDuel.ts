import type { V } from '../../bestiary/kit';
import { B, cbox2, MX, SIDES } from './fine_kit';
import { relief } from './generalDetail';

// 两将沿用上轮的手、脸、武器与全部骨点。重雕的甲衣仍跟随原骨段。
// 以骨架正面为 +z，盔翎向 -z 弯。角色右手位于 -x，外袍主要向 +x 扬起。
const carbon = 0x221e29, iron = 0x393341, edge = 0x5d4e57;
const gilt = 0xdba249, sun = 0xf1c97b, brass = 0x956130;
const blood = 0x90202b, scarlet = 0xc92a34, claret = 0x551721;
const white = 0xf1f1eb, frost = 0xdde5ef, silver = 0xb8c8dc, slate = 0x788aa6;
const blue = 0x28497c, ink = 0x1b2a47, sky = 0x4a75a4;

function strip(v: V, isLu: boolean) {
  const replace = new Set(['clA1','clA2','spine','chest','hips','armL','armR','legL','legR',
    ...(isLu ? ['plL1','plL2','plL3','plR1','plR2','plR3'] : ['hat','zpA1','zpA2'])]);
  for (const [k,c] of v.cells) if (replace.has(c.part)) v.cells.delete(k);
}

// 肩上至膝后是一整片跟随两节披风骨的布。折褶贯穿两节，逐行限制深度跳变量。
// 吕布的外氅是弧形风兜，赵云的素袍开衩，留出两腿和后腰的负形。
function wind(v: V, lu: boolean) {
  const depth = new Map<number, number>();
  for (let y = 36; y >= 3; y--) {
    const h = 36 - y;
    // 握持侧腰际留足活动空隙，低于手背才向外放量。
    const left = Math.min(10 + Math.max(0, 18 - y), lu ? 9 + Math.floor(h * 0.37) : 7 + Math.floor(h * 0.28));
    const right = lu ? 9 + Math.min(16, Math.floor(h * 0.61)) : 7 + Math.min(14, Math.floor(h * 0.56));
    const rear = -8 - Math.floor(h * h / 108);
    const part = y >= 22 ? 'clA1' : 'clA2';
    v.part(part);
    for (let x = -left; x < right; x++) {
      const a = x < 0 ? -1 - x : x, side = x < 0 ? left : right;
      const u = a / side, margin = side - a - 1;
      const high = u < 0.17 || (u > 0.52 && u < 0.72);
      const low = u >= 0.31 && u < 0.45;
      let z = rear + (h < 3 ? 0 : high ? -1 : low || margin < 2 ? 1 : 0);
      const prior = depth.get(x);
      if (prior !== undefined) z = Math.max(prior - 1, Math.min(prior + 1, z));
      depth.set(x,z);
      const hem = lu ? 4 + (x < 0 ? Math.floor(a * a / 42) : Math.floor(a * a / 48))
        : (x < 0 ? 6 : 4) + Math.floor((a - 9) ** 2 / 10);
      if (y < hem || (!lu && y < 18 && a < 1 + Math.floor((18 - y) * 0.45))) continue;
      const rim = y === hem || margin === 0;
      const lip = y === hem + 1 || margin === 1;
      const outside = lu ? rim ? claret : lip ? brass : low ? 0x731e2b : high ? 0xac2936 : blood
        : rim ? ink : lip ? sky : low ? slate : high ? white : silver;
      const inside = lu ? rim ? claret : lip ? 0xb07235 : low ? 0x952630 : 0x6b1926
        : rim ? ink : lip ? sky : u > 0.62 ? frost : u > 0.45 ? silver : blue;
      v.set(x,y,z,outside).set(x,y,z+1,inside);
      if (y === 36 && a < (lu ? 8 : 6) && !v.get(x,y,-6)) v.set(x,y,-6,inside);
    }
  }
}

// 双翎起于冠后，先竖起，再分向两侧越过弧顶，末端收细回钩。
// 每段横截面留出搭接，分段位置贴原 pl1 / pl2 / pl3 的枢轴。
function phoenix(v: V) {
  // Each pair of stations is lofted in quarter-cell steps. Keep the shaft
  // continuous at both spring pivots, letting the outer barbs widen after the crest.
  const path=[
    [2.5,55,-2,1.2],[2.6,60,-3,1.15],[4.8,65,-7,1.3],
    [7.6,68.7,-11,1.5],[10.7,70,-15,1.66],[13.8,69.4,-18,1.72],
    [16.3,67.8,-21,1.86],[18.5,64.9,-23,1.95],[20,60.5,-25,2.1],
    [20.2,56,-26,1.84],[19.7,52,-27,1.58],[18.5,48,-28,1.25],
    [18.3,45,-29,.95],[19.1,41.8,-31,.72],[20.7,40,-33,.55],
  ];
  for(const [side,s] of SIDES) {
    for(let n=0;n<path.length-1;n++){
      const a=path[n], b=path[n+1];
      const part='pl'+side+(n<2?'1':n<4?'2':'3');
      const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const steps=Math.ceil(length*4);
      v.part(part);
      for(let j=0;j<=steps;j++){
        const u=j/steps, f=n+u;
        const x=a[0]+u*(b[0]-a[0]), y=a[1]+u*(b[1]-a[1]), z=a[2]+u*(b[2]-a[2]);
        const r=a[3]+u*(b[3]-a[3]);
        for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)for(let dz=-1;dz<=1;dz++){
          const h=Math.round(x)+dx,l=Math.round(y)+dy,p=Math.round(z)+dz;
          const dist=(h-x)**2+(l-y)**2+((p-z)*1.44)**2;
          if(dist>r*r && (dx||dy||dz))continue;
          const cross=(h-x)*(a[1]-b[1])/length+(l-y)*(b[0]-a[0])/length;
          const band=(f+cross*.19)%2.25;
          const c=f<.65?brass:f<1.22?gilt:f>12.15?carbon:
            band<.31?carbon:cross<-.72?claret:cross<-.15?blood:cross>.82?0xe24635:scarlet;
          v.set(s>0?h:-1-h,l,p,c);
        }
      }
    }
  }
}

// 赵云盔缨的亮面向上，淡蓝阴面朝后。束根上扬，长尾从侧面绕到肩后。
function horsehair(v: V) {
  cbox2(v,'hat',-3,57,-3,2,58,1,slate,1);
  cbox2(v,'hat',-2,59,-3,1,60,0,blue,1);
  for (const [n,x0,x1,y0,y1,z0,z1] of [
    [1,-2,1,61,63,-4,0], [1,-2,2,63,66,-7,-2],
    [1,-1,4,64,67,-11,-5], [1,2,6,61,66,-13,-9],
    [1,4,8,57,63,-14,-11], [1,5,9,52,59,-15,-12],
    [2,6,10,47,52,-16,-13], [2,8,11,42,48,-17,-14],
    [2,9,11,39,43,-18,-15], [2,10,11,36,39,-19,-17],
    [2,11,11,34,36,-19,-18],
  ]) {
    const p = 'zpA'+n;
    cbox2(v,p,x0,y0,z0,x1,y1,z1,white,x0===x1?0:1);
    B(v,p,x0,y0,z0+1,x0,y1,z1-1,silver);
    B(v,p,x0,y0,z0,x1,y1,z0,frost);
  }
  B(v,'zpA2',6,43,-15,7,47,-14,slate).box(7,40,-16,7,43,-15,silver);
}

// 吕布的锁骨铺开，胸前是有眼窝、鼻梁与两颗垂牙的金兽面。腰节向内回收。
function tigerArmour(v: V) {
  cbox2(v,'spine',-7,24,-5,6,26,5,carbon,2);
  cbox2(v,'spine',-8,27,-5,7,28,5,iron,2);
  cbox2(v,'spine',-9,29,-6,8,29,6,carbon,2);
  for (const y of [25,28]) {
    B(v,'spine',-5,y,5,4,y,6,brass).box(-3,y,6,2,y,6,gilt);
  }
  B(v,'spine',-2,25,6,1,28,7,carbon).box(-1,26,7,0,29,7,edge);
  cbox2(v,'chest',-10,30,-6,9,33,6,carbon,2);
  cbox2(v,'chest',-11,33,-6,10,36,7,iron,3);
  cbox2(v,'chest',-10,37,-6,9,37,5,blood,2);
  cbox2(v,'chest',-7,30,5,6,37,8,carbon,1);
  relief(v,'chest',1,-6,37,9,[
    '11        11','1221 11 1221',' 3222222223 ',' 1002112001 ',
    '  23122132  ','   112211   ','  22211222  ','   3    3   ',
  ],[0x1b151c,brass,gilt,sun]);
  B(v,'chest',-1,32,10,0,34,11,gilt).box(-1,32,11,0,32,11,sun);
  B(v,'chest',-6,38,-6,5,39,-4,claret);
  for (const [L,s] of SIDES) {
    const p = 'arm'+L;
    // 沿肩线由窄到宽，三个错开的甲面，前后都看得到外翻的包金边。
    for (const [x0,x1,y0,y1,r,c] of [
      [11,14,28,32,3,carbon], [11,18,31,32,4,brass],
      [11,18,32,34,5,carbon], [11,20,35,35,5,gilt],
      [11,20,36,37,5,iron], [10,19,38,38,4,brass],
      [10,17,39,40,4,blood], [11,15,41,41,3,scarlet],
    ]) {
      const [a,b] = MX(s,x0,x1);
      cbox2(v,p,a,y0,-r,b,y1,r,c,Math.min(2,Math.floor((x1-x0)/2)));
    }
    relief(v,p,s,11,38,5,['  1111  ',' 122221 ',' 20 0121',' 111  21','   2211 ','    11  '],[carbon,brass,gilt]);
    const [a,b] = MX(s,6,9);
    cbox2(v,'chest',a,36,-5,b,40,5,blood,1);
    const [u,t] = MX(s,6,7);
    B(v,'chest',u,40,-5,t,43,0,claret).box(u,43,-5,t,43,0,gilt);
    relief(v,'chest',s,6,38,7,[' 22 ','2102','2112',' 22 '],[carbon,brass,sun]);
    const [i,j] = MX(s,11,15);
    cbox2(v,'fore'+L,i,24,-3,j,27,3,iron,1);
    cbox2(v,'fore'+L,i,26,-3,j,26,3,brass,1);
  }
  // 冠下的护额和颊侧双片与胸前同形，给眉眼与口型留出完整的正面。
  B(v,'hat',-3,51,6,2,52,6,brass).box(-1,50,6,0,52,6,gilt);
  B(v,'hat',-1,52,7,0,54,7,scarlet);
  for (const [,s] of SIDES) {
    const [a,b] = MX(s,5,6);
    B(v,'hat',a,48,5,b,52,6,brass);
    B(v,'hat',a,44,5,b,48,5,carbon).box(a,44,5,b,45,5,gilt);
    const [u,t] = MX(s,3,5);
    B(v,'hat',u,51,6,t,52,6,gilt);
  }
}

// 赵云收紧两肋，白袍压住锁骨，蓝襟在胸前交叠。鳞片沿腹部的弧面向两侧退。
function cloudArmour(v: V) {
  cbox2(v,'spine',-6,24,-4,5,27,4,slate,2);
  cbox2(v,'spine',-7,28,-5,6,29,4,silver,2);
  cbox2(v,'chest',-8,30,-5,7,33,5,silver,2);
  cbox2(v,'chest',-9,34,-6,8,36,5,frost,2);
  cbox2(v,'chest',-7,37,-4,6,37,4,white,2);
  for (const y of [24,27,30,33]) {
    const p = y < 30 ? 'spine' : 'chest', z = y < 30 ? 5 : 6;
    B(v,p,-5,y,4,4,y+2,z,silver).box(-5,y,z,4,y,z,slate);
    for (const x of [-4,-1,2]) B(v,p,x,y+1,z,x+1,y+2,z+1,frost);
  }
  for (const [L,s] of SIDES) {
    const [a,b] = MX(s,4,7), [u,t] = MX(s,3,5);
    cbox2(v,'chest',a,32,-5,b,37,6,white,1);
    B(v,'chest',u,35,5,t,37,7,blue);
    B(v,'chest',a,30,5,b,34,6,white);
    B(v,'spine',u,25,4,t,29,5,frost);
    const [i,j] = MX(s,1,3);
    B(v,'chest',i,33,6,j,35,7,blue);
    // 双肩不用平盒甲，前端云纹，外侧扇形层叠下垂。
    const p = 'arm'+L;
    for (const [x0,x1,y0,y1,r,c] of [
      [10,12,28,33,2,ink], [9,14,31,31,3,blue], [9,14,32,33,3,silver],
      [9,13,34,34,4,slate], [9,13,35,36,4,frost], [8,12,37,37,3,white],
      [8,10,38,38,2,frost],
    ]) {
      const [lo,hi] = MX(s,x0,x1);
      cbox2(v,p,lo,y0,-r,hi,y1,r,c,1);
    }
    relief(v,p,s,9,37,4,[' 11  ','1221 ','20 21',' 1221','  10 '],[slate,silver,white]);
    const [m,n] = MX(s,10,13);
    cbox2(v,'fore'+L,m,24,-2,n,26,2,slate,1);
    B(v,'fore'+L,m+1,23,2,n-1,26,2,frost);
  }
  B(v,'chest',-1,35,6,0,37,6,white);
  B(v,'chest',-1,32,7,0,34,8,ink);
  B(v,'chest',-3,30,7,-1,32,8,blue);
  B(v,'spine',-4,27,6,-3,29,6,blue).box(-5,24,5,-4,26,6,ink);
  // 银盔在眉心上方拱起，后颈小披和银颊片从侧面合围。
  cbox2(v,'hat',-7,48,-7,6,51,6,silver,3);
  cbox2(v,'hat',-6,52,-6,5,54,5,frost,2);
  cbox2(v,'hat',-5,55,-5,4,56,4,silver,2);
  cbox2(v,'hat',-3,57,-4,2,57,2,white,1);
  B(v,'hat',-1,50,5,0,54,6,white).box(-1,55,3,0,56,5,white);
  B(v,'hat',-1,48,6,0,51,7,slate).box(-1,49,7,0,50,7,white);
  B(v,'hat',-5,43,-7,4,48,-6,slate).box(-4,44,-7,3,44,-7,silver);
  for (const [,s] of SIDES) {
    const [a,b] = MX(s,5,6), [i,j] = MX(s,5,5);
    B(v,'hat',a,43,-4,b,49,3,slate);
    B(v,'hat',a,43,1,b,48,4,frost);
    B(v,'hat',i,40,3,j,44,4,silver);
    relief(v,'hat',s,1,52,6,['  11 ',' 1211','12021',' 121 ','  1  '],[slate,silver,white]);
    // 仅向后掠起的小翼，和长缨的宽形分开。
    const [u,t] = MX(s,6,7);
    B(v,'hat',u,49,-5,t,51,0,silver).box(u,51,-6,t,53,-4,frost);
  }
}

function lower(v: V, lu: boolean) {
  const belt = lu ? claret : ink, border = lu ? brass : blue;
  const panel = lu ? iron : frost, lining = lu ? blood : blue;
  const w = lu ? 8 : 7;
  cbox2(v,'hips',-w,20,-5,w-1,23,5,belt,2);
  cbox2(v,'hips',-w,22,-5,w-1,22,5,border,2);
  B(v,'hips',-2,20,5,1,23,6,lu ? gilt : silver);
  B(v,'hips',-1,21,7,0,22,7,lu ? claret : blue);
  B(v,'hips',-1,22,7,0,22,7,lu ? scarlet : white);
  for (const [L,s] of SIDES) {
    const p = 'leg'+L;
    const [a,b] = MX(s,2,lu ? 8 : 6), [i,j] = MX(s,3,6);
    cbox2(v,p,a,12,-3,b,20,3,lu ? carbon : slate,1);
    const [u,t] = MX(s,0,lu ? 8 : 6);
    cbox2(v,p,u,18,-4,t,20,4,lining,1);
    const [m,n] = MX(s,lu ? 3 : 4,lu ? 10 : 8);
    cbox2(v,p,m,15,-4,n,18,4,panel,1);
    cbox2(v,p,m,15,-4,n,15,4,border,1);
    B(v,p,i,16,4,j,18,5,panel);
    B(v,p,i,18,5,j,18,5,lu ? brass : silver);
    if (lu) {
      const [lo,hi] = MX(s,3,8);
      cbox2(v,p,lo,13,-4,hi,14,4,carbon,1);
      B(v,p,lo,13,4,hi,14,4,brass);
      B(v,p,i,14,5,j,16,5,iron);
      const [k,l] = MX(s,2,7);
      cbox2(v,'shin'+L,k,5,-3,l,11,3,iron,1);
      cbox2(v,'shin'+L,k,9,-3,l,10,3,brass,1);
      B(v,'shin'+L,i,7,3,j,10,4,carbon);
      const [r,h] = MX(s,4,5);
      B(v,'shin'+L,r,6,4,h,10,4,edge);
      B(v,'shin'+L,r,9,5,h,10,5,gilt);
    } else {
      // 蓝衬白裾挂在大腿外侧，跨步时双腿分开，袍摆随腿转。
      const [lo,hi] = MX(s,6,8);
      cbox2(v,p,lo,11,-3,hi,16,3,white,1);
      cbox2(v,p,lo,11,-3,hi,12,3,blue,1);
      B(v,p,lo,12,2,hi,16,2,silver);
      B(v,p,i,13,3,j,14,3,ink);
    }
  }
  if (lu) {
    B(v,'hips',-3,14,6,2,20,6,blood).box(-2,11,6,1,14,6,blood);
    B(v,'hips',-2,11,6,1,12,6,brass).box(-1,15,7,0,19,7,scarlet);
    B(v,'hips',3,17,5,4,22,6,claret).box(3,21,7,4,22,7,gilt);
  } else {
    B(v,'hips',-2,12,6,1,20,6,white).box(-2,12,6,1,13,6,silver);
    B(v,'hips',2,10,6,3,21,6,blue).box(2,10,6,3,11,6,sky);
    B(v,'hips',2,20,7,4,22,7,sky).box(3,18,7,4,19,7,ink);
  }
}

export function dressLuBu(v: V): V {
  strip(v,true);
  tigerArmour(v);
  lower(v,true);
  wind(v,true);
  phoenix(v);
  return v;
}

export function dressZhaoYun(v: V): V {
  strip(v,false);
  cloudArmour(v);
  lower(v,false);
  wind(v,false);
  horsehair(v);
  return v;
}
