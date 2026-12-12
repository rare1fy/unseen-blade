import type { V } from '../../bestiary/kit';
import type { ModelDef } from '../../bestiary/models';
import { MX, SIDES } from './fine_kit';

// 衣片只覆盖本骨上的格子。人物原有的飘带、表情、手持物和阶段切换件优先。
export function panel(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number) {
  v.part(part);
  for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) {
    const q=v.get(x,y,z);
    if (!q || q.part===part) v.set(x,y,z,color);
  }
}

export function mirror(v: V, part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number) {
  panel(v,part,x0,y0,z0,x1,y1,z1,color);
  panel(v,part,-1-x1,y0,z0,-1-x0,y1,z1,color);
}

const ink=0x231e24, dark=0x19171d, brass=0xcb9243, sun=0xe9bd6c;
const ox=0x6f432c, red=0x8a2925, wine=0x531d20, silver=0xabc1cf, linen=0xe3d5b8;

// 除去旧衣的直角下肋，腋窝向腰间内收，肩袖交接面留足宽度适应抬臂。
function shoulder(v: V, y: number, w: number, depth: number, cloth: number, shade: number) {
  for (const [key,c] of v.cells) {
    if (c.part!=='chest' || c.y<y || c.y>y+2 || c.z < -depth-1 || c.z>depth) continue;
    const d=Math.abs(c.x+.5);
    if (d>=w-(c.y===y?2:1) && d<w && Math.abs(c.z+.5)>depth-2) v.cells.delete(key);
    else if(c.y===y && d>=w-2) c.c=shade;
  }
  mirror(v,'chest',w-4,y+5,-2,w-2,y+6,2,cloth);
  mirror(v,'chest',w-5,y+6,-2,w-4,y+7,2,cloth);
}

// 右衽由窄里领、翻折的后领、压在下襟上的外片构成。最宽处落在锁骨下方。
function lapel(v:V, y:number, z:number, edge:number, fold:number, inner:number, lining:number) {
  mirror(v,'chest',2,y-1,-3,3,y,2,edge);
  panel(v,'chest',-3,y-1,-4,2,y,-3,fold);
  panel(v,'chest',-4,y-2,z,3,y-1,z,inner);
  panel(v,'chest',-5,y-3,z,-3,y-1,z+1,fold);
  panel(v,'chest',-3,y-4,z,-1,y-3,z+1,fold);
  panel(v,'chest',2,y-2,z,4,y-1,z+1,edge);
  panel(v,'chest',0,y-4,z,3,y-3,z+1,edge);
  panel(v,'chest',-3,y-6,z,1,y-5,z+1,edge);
  panel(v,'chest',-3,y-6,z+1,-2,y-6,z+1,lining);
}

// 三层横箍换为从腰结垂下的整幅衣料。沿每条腿及后腰各做一条宽褶，行走仍走原有的分段骨。
function drape(v:V, body:number, shade:number, crest:number, trim:number, tall:boolean) {
  const three=v.bonesAbs.has('robe3');
  const split=v.bonesAbs.get('robe2')!.p.y;
  const start=three?21:20, base=1;
  for (const [key,c] of v.cells) {
    if(c.part==='robe1'||c.part==='robe2'||c.part==='robe3') v.cells.delete(key);
  }
  for(let y=start-1;y>=base;y--){
    const part=y>=split?'robe1':three&&y<6?'robe3':'robe2';
    const width=(y>=16?8:y>=10?9:y>=6?10:y>=3?11:12)+(tall&&three&&y<10?(y<5?2:1):0);
    const depth=y>=15?6:y>=9?7:y>=4?8:9;
    const rim=y===base||y===base+1;
    for(let x=-width;x<width;x++){
      const u=Math.floor(Math.abs(x+.5));
      const chamfer=Math.max(0,u-width+4);
      const crease=u===(y<8?6:5);
      const roll=u===(y<8?4:3)||u===(y<8?3:2);
      const front=depth-1-chamfer+(roll?1:0);
      const back=-depth+chamfer-(roll?1:0);
      const c=rim?trim:y===base+2?shade:u===width-1?shade:body;
      panel(v,part,x,y,back,x,y,front,c);
      if(!rim && y>base+2){
        const lit=crease?shade:roll?crest:c;
        panel(v,part,x,y,front,x,y,front,lit);
        panel(v,part,x,y,back,x,y,back,lit);
        // 正面偏置的压襟在底缘收进内衬，背面留整片布。
        if (x===(tall?1:0)) panel(v,part,x,y,front,x,y,front,shade);
      }
    }
  }
}

// 手背与拇指留出层次，掌心和既有道具保持原位。
function hands(v:V, skin:number, shade:number) {
  for (const [side,sign] of SIDES) {
    const part='hand'+side;
    const p=v.bonesAbs.get(part)?.p;
    if(!p) continue;
    const x=Math.abs(p.x), z=Math.round(p.z);
    const [a,b]=MX(sign,x-2,x-1);
    const [c,d]=MX(sign,x,x+1);
    panel(v,part,a,p.y-3,z+1,b,p.y-1,z+1,skin);
    panel(v,part,c,p.y-4,z,d,p.y-4,z+1,shade);
  }
}

// 披风骨保留齐肩的折边，后背下缘开叉，沿外沿折回，收掉两侧板状直角。
function mantle(v:V, hue:number, inner:number) {
  let lo=Infinity,hi=-Infinity,w=0;
  for (const c of v.cells.values()) if(c.part==='cape'){
    lo=Math.min(lo,c.y); hi=Math.max(hi,c.y); w=Math.max(w,c.x+1);
  }
  if (hi-lo<9) return;
  const ribs: [number,number,number][]=[];
  for(const [key,c] of v.cells){
    if(c.part!=='cape') continue;
    const u=Math.floor(Math.abs(c.x+.5)), h=c.y-lo;
    if((u>=w-2 && h<2)||(u<1 && h<4)){v.cells.delete(key);continue;}
    if((u===w-2&&h<=3)||(u===1&&h<=4)) c.c=inner;
    if(u>=w-5&&u<w-3&&h>1&&c.y<hi-1&&!v.get(c.x,c.y,c.z-1)) ribs.push([c.x,c.y,c.z-1]);
  }
  for(const [x,y,z] of ribs) panel(v,'cape',x,y,z,x,y,z,hue);
}

// 阎虎的披挂按立绘分成外甲和红色交领内衣。铜扣、黑札与红绳跟着原甲一同脱落。
function yanHu(v: V) {
  const hide=0x27212a, iron=0x39313a, lace=0x92232a, skin=0xd09062;
  const shell='armorChest';
  // 甲顶让出颈窝，锁骨上露出里衣，向外包住三角肌。
  for(const [key,c] of v.cells) {
    if (c.part===shell) {
      const u=Math.abs(c.x+.5);
      if((c.y>=40&&u<5&&c.z>=4)||(c.y<=35&&u>9))v.cells.delete(key);
      else if (c.y<40) c.c=c.y===36||c.y===39?lace:u<4?iron:hide;
    }
  }
  lapel(v,44,7,0xb73531,0x801c21,skin,red);
  mirror(v,'chest',2,40,8,4,42,8,red);
  mirror(v,shell,5,39,9,8,42,10,0x33262a);
  mirror(v,shell,5,39,11,8,39,11,brass);
  mirror(v,shell,5,42,11,8,42,11,sun);
  mirror(v,shell,6,40,11,7,41,11,brass);
  for (const [side,s] of SIDES) {
    const [a,b]=MX(s,13,18), part='armorSh'+side;
    panel(v,part,a,38,5,b,40,6,hide);
    panel(v,part,a,38,6,b,38,6,lace);
    panel(v,part,a+1,41,5,b-1,43,5,iron);
    const [l,r]=MX(s,12,16);
    panel(v,'fore'+side,l,23,2,r,26,3,0x442927);
    panel(v,'fore'+side,l,26,3,r,26,3,0x97533c);
    panel(v,'fore'+side,l+1,22,3,r-1,23,3,brass);
    panel(v,'arm'+side,l,33,4,r,35,4,skin);
    const [u,t]=MX(s,3,7);
    panel(v,'armorSkirt',u,17,10,t,23,10,iron);
    panel(v,'armorSkirt',u,20,10,t,20,10,hide);
    panel(v,'armorSkirt',u,17,10,t,17,10,lace);
  }
  // 鬓须从耳侧生到下颌，髻顶偏后，飘带在背心处分成两幅。
  mirror(v,'head',5,47,3,6,52,5,0x211719);
  mirror(v,'head',5,52,1,6,55,3,0x39292b);
  mirror(v,'jaw',3,44,7,5,46,8,0x22181a);
  panel(v,'jaw',-3,43,8,2,45,8,0x302226);
  panel(v,'jaw',-2,41,7,1,43,8,dark);
  panel(v,'hat',-3,64,-6,2,67,-4,ink);
  panel(v,'hat',-2,68,-5,1,68,-2,0x403035);
  panel(v,'hat',-4,59,-8,3,61,-5,red);
  panel(v,'hat',-4,43,-10,-2,50,-9,red);
  panel(v,'hat',1,43,-10,3,50,-9,0xb33d36);
  mantle(v,0x81292b,0x40161e);
  hands(v,skin,0x985933);
}

// 沿每层的两端收角；同一裁片可反向缝在另一边骨上。厚袖、领口、包头均按独立横截面推形。
function layer(v:V, part:string, side:number, x0:number, x1:number, y0:number, y1:number,
               z0:number, z1:number, c:number, bevel=2) {
  const [a,b]=side<0?MX(side,x0,x1):[x0,x1];
  const r=Math.min(bevel,Math.floor((z1-z0)/2));
  for(let x=a;x<=b;x++) {
    const cut=Math.max(0,r-Math.min(x-a,b-x));
    panel(v,part,x,y0,z0+cut,x,y1,z1-cut,c);
  }
}

// 锁骨两端抬起，下襟向右腰偏移。前襟、里衣和后领分别占用不同深度。
function silkRobe(v:V, elder:boolean, base:number, hi:number, lo:number, rim:number, lap:number) {
  const face=elder?0xe9e2d9:0xad3535, cord=elder?0x877782:0x532833;
  for (const [side,s] of SIDES) {
    const arm='arm'+side, fore='fore'+side;
    layer(v,'chest',s,4,9,31,35,-6,7,base);
    layer(v,'chest',s,3,10,35,37,-6,7,hi);
    layer(v,'chest',s,3,8,38,38,-5,5,hi);
    layer(v,'chest',s,2,6,38,39,-4,4,lap);
    layer(v,'chest',s,6,9,33,36,5,7,elder?hi:0x392c36,1);
    layer(v,'spine',s,4,7,26,29,-5,6,base,1);
    layer(v,'spine',s,4,5,24,28,5,6,lo,0);
    layer(v,arm,s,10,elder?17:16,32,36,-5,5,base);
    layer(v,arm,s,10,15,37,37,-4,4,hi);
    layer(v,arm,s,10,13,38,38,-2,2,hi);
    layer(v,arm,s,10,15,30,31,-4,4,lo);
    layer(v,arm,s,12,15,31,35,3,5,hi,1);
    // 袖肚在肘后下坠，前侧留出手掌与原手持物。周默袖窄，崔玄通袖宽长。
    const width=elder?20:18;
    layer(v,fore,s,10,16,28,29,-5,4,base);
    layer(v,fore,s,10,width-1,26,27,-7,5,hi);
    layer(v,fore,s,9,width,23,25,-8,6,base,3);
    layer(v,fore,s,9,width,21,22,-8,6,rim,3);
    layer(v,fore,s,12,width-2,23,26,4,6,hi,1);
    layer(v,fore,s,14,width-1,20,24,-9,-3,lo);
    layer(v,fore,s,13,width-2,elder?17:19,20,-8,-3,base);
    layer(v,fore,s,13,width-2,elder?16:18,elder?17:19,-8,-3,rim);
    layer(v,fore,s,width-3,width-2,22,25,4,6,elder?0x93838a:0x62222d,1);
    layer(v,fore,s,11,15,22,22,5,6,elder?0xcebea0:0x953336);
  }
  const inner=elder?0xd4c9c6:0xf5e1cb;
  for(let y=38;y>=24;y--) {
    const p=y>=30?'chest':'spine';
    const x=Math.max(-5,4-Math.floor((38-y)*.88));
    const front=y>=36?8:y>=31?9:y>=29?8:7;
    if(y>=33) {
      const k=Math.min(-2,-6+(38-y));
      panel(v,p,k,y,6,k+2,y,front-1,elder?lap:0x762029);
      panel(v,p,k+2,y,front-1,k+2,y,front-1,inner);
    }
    const a=x-1, b=x+2;
    for(let i=a;i<=b;i++) {
      if(elder&&i>=-2&&i<=1&&y>=28) continue; // 保留银须
      panel(v,p,i,y,5,i,y,front,i===a?inner:i===b?cord:lap);
      if(i===x&&y>=31)panel(v,p,i,y,front,i,y,front,face);
    }
  }
  if(elder) {
    // 高冠从两侧向后束起，金簪两端外露。
    layer(v,'head',1,-6,5,54,57,-8,5,0x2c2731);
    mirror(v,'head',4,56,-6,5,60,1,0x403541);
    mirror(v,'head',6,55,-1,9,56,0,brass);
    mirror(v,'head',9,55,-1,10,56,1,sun);
    mirror(v,'head',4,54,4,5,57,5,brass);
    panel(v,'head',-5,53,5,4,54,5,brass);
    panel(v,'head',-2,53,5,1,56,6,sun);
    panel(v,'head',-1,54,6,0,55,6,0x231e26);
    panel(v,'spine',-3,25,7,-2,27,8,0x738f88);
    panel(v,'spine',1,25,7,2,27,8,0x738f88);
  } else {
    // 绛色腰绦在右边挽成扁结，余带错开。
    panel(v,'hips',-7,21,6,-3,24,8,0x751c23);
    panel(v,'hips',-5,22,8,-3,23,9,0xb13a35);
    panel(v,'robe1',-7,14,5,-6,20,7,0x6c1824);
    panel(v,'robe1',-4,12,6,-3,20,8,0x982229);
    panel(v,'robe1',-4,12,8,-3,13,8,0x4d1824);
    // 黑帻向后收拢，在左耳后打结。
    layer(v,'head',1,-5,5,52,53,5,7,0x231921,1);
    layer(v,'head',1,5,8,51,54,-5,0,0x3f2c38,1);
    layer(v,'head',1,6,7,44,51,-5,-3,0x261d26,0);
    layer(v,'head',1,5,6,41,45,-6,-4,0x3c2d39,0);
    layer(v,'head',1,-3,2,57,58,-6,-1,0x292029,1);
  }
}

function doctorMantle(v:V) {
  const moss=0x555f40, lit=0x717c53, pine=0x34402e, char=0x211e25;
  // 冰壳仍是独立开关。胸前加厚的襟片落在冰壳下，挂冰贴回到各自的新表面。
  const frost=[];
  for(const [key,c] of v.cells) if(c.part==='frost'&&c.z===5) {
    frost.push(c); v.cells.delete(key);
  }
  for(const [side,s] of SIDES) {
    const arm='arm'+side, fore='fore'+side;
    layer(v,'chest',s,2,8,36,39,-5,6,moss);
    layer(v,'chest',s,3,7,39,40,-4,5,lit);
    layer(v,'chest',s,3,7,32,35,3,6,moss,1);
    layer(v,'chest',s,5,8,34,38,3,6,lit,1);
    layer(v,'spine',s,3,6,29,31,3,5,moss,1);
    layer(v,arm,s,8,12,32,38,-4,4,moss);
    layer(v,arm,s,8,12,38,39,-4,4,lit,1);
    layer(v,arm,s,9,12,32,34,2,4,pine,1);
    layer(v,fore,s,8,13,28,30,-4,4,moss);
    layer(v,fore,s,8,15,25,27,-6,5,moss);
    layer(v,fore,s,9,15,23,24,-6,5,char);
    layer(v,fore,s,11,14,25,27,4,5,lit);
    layer(v,fore,s,11,14,23,24,4,5,0x42424a);
    layer(v,'leg'+side,s,2,9,10,17,-5,6,moss);
    layer(v,'leg'+side,s,2,9,7,9,-5,6,pine);
    layer(v,'leg'+side,s,3,10,6,7,-5,6,char);
    layer(v,'leg'+side,s,4,5,10,16,5,7,lit,0);
  }
  for(let y=40;y>=27;y--) {
    const p=y>=32?'chest':'spine', x=Math.max(-4,3-Math.floor((40-y)*.78));
    const f=y>=38?6:y>=34?7:6;
    if(y>=35) {
      const l=-5+Math.floor((40-y)*.65);
      panel(v,p,l,y,4,l+2,y,f,char);
      panel(v,p,l+2,y,f,l+2,y,f,0xcfbea0);
    }
    panel(v,p,x-1,y,4,x+2,y,f,char);
    panel(v,p,x-1,y,f,x-1,y,f,y>=36?linen:0x474046);
  }
  for(const c of frost){
    let z=7;
    while(z>4 && !v.get(c.x,c.y,z)) z--;
    const cloth=v.get(c.x,c.y,z)?.c??moss;
    if(z<7)panel(v,'chest',c.x,c.y,z+1,c.x,c.y,7,cloth);
    v.part('frost').set(c.x,c.y,8,c.c,c.g);
  }
  panel(v,'hips',-2,10,6,1,17,7,char);
  panel(v,'hips',-2,11,7,1,11,7,0x86744f);
  layer(v,'hat',1,-3,2,58,61,-6,2,0x28222d);
  panel(v,'hat',-5,57,-3,5,57,-2,0x6a8f83);
  panel(v,'hat',4,57,-3,6,58,-2,0xb2d9c2);
}

// 封寒保留第二阶段冰壳的空间。最窄的高领和药囊下垂的绳结把视线引向左腰。
function fengHan(v:V) {
  const moss=0x596144, deep=0x303525, silk=0x79805b;
  shoulder(v,32,8,5,moss,deep);
  lapel(v,40,4,0x252228,0x393235,0xeddbba,ink);
  panel(v,'spine',-4,27,5,-2,31,5,0x28242b);
  panel(v,'spine',0,27,4,3,31,4,moss);
  mirror(v,'chest',5,35,4,6,38,4,silk);
  mirror(v,'head',4,47,2,5,51,3,0x191920);
  mirror(v,'head',4,50,-2,5,51,1,0x433842);
  panel(v,'head',-1,51,5,0,52,5,0x211d22);
  panel(v,'hat',-2,58,-6,1,60,-4,0x242027);
  panel(v,'hat',-4,57,-3,3,57,1,0x403742);
  panel(v,'hat',-2,60,3,1,61,3,0x39313a);
  for (const [side,s] of SIDES) {
    const [a,b]=MX(s,9,12);
    panel(v,'fore'+side,a,25,4,b,27,4,silk);
    panel(v,'fore'+side,a,24,4,b,24,4,deep);
    panel(v,'fore'+side,a,24,-5,b,27,-4,deep);
    const [l,r]=MX(s,4,6);
    panel(v,'leg'+side,l,8,6,r,16,6,moss);
    panel(v,'leg'+side,l,8,6,r,8,6,deep);
  }
  // 避开腰际的瓶子，从左胯垂下深绿绦和玉片。
  panel(v,'hips',-6,17,6,-5,21,6,deep);
  panel(v,'hips',-7,15,6,-4,17,6,0x598481);
  panel(v,'hips',-6,15,7,-5,17,7,0xb9d6bd);
  doctorMantle(v);
  mantle(v,0x465137,deep);hands(v,0xe7bda0,0xb77d64);
}

// 周默黑纱帻、绛红交领；崔玄银丝长须、白里领、腰悬双珮。两人的轮廓分别做成
// 收紧的窄肩官服和宽袖长袍，后背另缝深色领片与垂绦。
function court(v:V, elder:boolean) {
  const fabric=elder?0xc2b8b6:0x30262e, shade=elder?0x96878b:0x201720;
  const light=elder?0xd7ccca:0x483641, trim=elder?0x54444a:0x771c24;
  const collar=elder?0xefe7d9:0x9c282e;
  drape(v,fabric,shade,light,trim,elder);
  shoulder(v,30,10,6,light,shade);
  lapel(v,38,6,collar,elder?0xdad0c8:wine,0xeed6b4,trim);
  panel(v,'spine',-4,24,6,-2,29,6,collar);
  panel(v,'spine',-1,24,5,3,29,5,fabric);
  panel(v,'chest',-6,34,-7,5,36,-6,shade);
  panel(v,'chest',-4,36,-7,3,37,-5,collar);
  panel(v,'chest',-3,32,-7,2,33,-7,shade);
  panel(v,'hips',-3,21,-8,2,23,-7,trim);
  panel(v,'robe1',-3,14,-8,-2,20,-7,trim);
  panel(v,'robe1',1,16,-8,2,20,-7,trim);
  for(const [side,s] of SIDES) {
    const [a,b]=MX(s,10,15), fore='fore'+side;
    panel(v,'arm'+side,a+1,30,3,b-1,36,3,light);
    panel(v,'arm'+side,a,33,-3,b,36,-3,shade);
    panel(v,fore,a,23,5,b,26,5,light);
    panel(v,fore,a+1,23,6,b-2,26,6,fabric);
    panel(v,fore,a+1,21,5,b-2,22,6,trim);
    const [e,f]=MX(s,16,elder?18:17);
    panel(v,fore,e,21,-3,f,24,3,fabric);
    panel(v,fore,e,21,-3,f,22,3,trim);
  }
  if (elder) {
    // 须尖收窄，玉璧移出长须末端并露出孔眼。
    panel(v,'chest',-2,30,7,1,34,7,collar);
    panel(v,'spine',-1,26,6,0,29,7,0x44363b);
    panel(v,'spine',-2,25,8,1,27,8,0x849e97);
    panel(v,'spine',-1,24,8,0,28,8,0xbed0c4);
    panel(v,'spine',-1,26,8,0,26,8,shade);
    mirror(v,'head',4,43,2,5,47,3,0xb3afb0);
    mirror(v,'jaw',2,36,6,3,40,6,0x625961);
    panel(v,'jaw',-2,32,7,1,37,7,0x372e36);
    panel(v,'jaw',-1,31,7,0,35,7,0xc3bfc1);
    panel(v,'head',-1,56,-8,0,63,-7,brass);
    mirror(v,'head',3,58,-7,3,62,2,0x343039);
  } else {
    panel(v,'head',-5,50,7,4,51,7,0x453039);
    panel(v,'head',-3,55,-7,2,57,-5,0x443139);
    panel(v,'head',-3,54,-8,1,55,-8,0x241922);
    panel(v,'head',-3,47,-8,-2,53,-8,0x241922);
    panel(v,'head',0,43,-8,1,53,-8,0x382633);
    panel(v,'jaw',-1,34,6,0,38,6,ink);
    panel(v,'hips',-6,21,6,-4,23,7,0xa63832);
    panel(v,'robe1',-5,11,7,-4,20,7,red);
    panel(v,'robe1',-5,11,7,-4,12,7,wine);
  }
  silkRobe(v,elder,fabric,light,shade,trim,collar);
  hands(v,elder?0xe6be96:0xdc9e72,elder?0xbd906c:0xb47a52);
}

// 同色一侧肩搭巾。肩口、后折和前襟在锁骨上方相接，弯腰时上下两片各跟胸腰。
function stole(v:V, high:number, z:number, s:number, top:number, mid:number, low:number, width=7) {
  const [a,b]=MX(s,3,width), [l,r]=MX(s,3,width-1);
  panel(v,'chest',a,high-1,-z,b,high,z,mid);
  panel(v,'chest',l,high,-z+1,r,high,z-1,top);
  panel(v,'chest',a,high-5,z,b,high-1,z+1,mid);
  panel(v,'chest',a,high-5,z+1,b,high-5,z+1,low);
  panel(v,'chest',l,high-7,z,r,high-6,z,low);
  panel(v,'chest',a,high-4,-z-1,b,high-1,-z,mid);
  panel(v,'chest',l,high-6,-z-1,r,high-5,-z,low);
}

// 同一动作骨架上分别裁短褂、包巾棉袄、草蓑和冬毯。领下的衣褶沿各自腰骨继续。
function refugee(v:V, winter:boolean, other:boolean) {
  const cap='head';
  if(winter && other) {
    // 被褥从脑后兜上来，内露黑发，两端在胸前叠压。
    const blue=0x505f6a, soft=0x71828a, blind=0x35414e;
    layer(v,cap,1,-7,6,41,45,-8,4,blue,3);
    layer(v,cap,1,-6,5,46,47,-7,4,soft);
    layer(v,cap,1,-4,3,48,48,-6,2,blue);
    mirror(v,cap,5,35,-5,6,43,3,blue);
    mirror(v,cap,5,36,3,6,42,4,soft);
    panel(v,cap,-5,43,5,4,44,5,blind);
    layer(v,'chest',1,-9,8,29,32,-5,4,blue);
    layer(v,'chest',1,-6,5,32,33,-5,5,soft);
    panel(v,'chest',-5,31,5,4,32,6,blind);
    panel(v,'chest',-3,30,5,3,31,6,soft);
    for(let y=29;y>=20;y--) {
      const x=Math.max(-6,-2-Math.floor((29-y)/2)), p=y>=26?'chest':'spine';
      panel(v,p,x,y,3,x+3,y,5,y===20?blind:blue);
      panel(v,p,x,y,5,x,y,5,soft);
    }
    for(const [side,s] of SIDES) {
      layer(v,'arm'+side,s,8,12,25,30,-4,3,blue);
      layer(v,'arm'+side,s,8,11,30,31,-3,3,soft);
      layer(v,'arm'+side,s,8,12,25,26,-4,3,blind);
      layer(v,'fore'+side,s,8,11,18,20,-2,2,0x766862,1);
    }
  } else if(winter) {
    const straw=0x90815c;
    layer(v,cap,1,-6,5,43,44,-6,5,0x783636);
    layer(v,cap,1,-5,4,45,46,-6,4,0x90413a);
    panel(v,cap,-7,41,-6,-5,44,-3,0x60272b);
    panel(v,cap,-7,36,-6,-6,41,-5,0x823335);
    for(const [side,s] of SIDES) {
      layer(v,'arm'+side,s,8,12,28,30,-4,4,straw);
      layer(v,'arm'+side,s,8,11,31,31,-3,3,0xb29e6b);
      layer(v,'arm'+side,s,8,13,27,27,-4,4,0x625037);
      layer(v,'arm'+side,s,10,11,26,29,3,4,0xa38e60,0);
      layer(v,'chest',s,3,8,29,32,-4,5,straw);
      layer(v,'chest',s,4,7,27,30,3,5,0x726040,1);
      layer(v,'chest',s,4,5,27,31,5,5,0xb29e6b,0);
    }
    panel(v,'chest',-3,30,4,2,32,5,0x6c2826);
    panel(v,'chest',-2,30,6,0,31,6,0x934538);
    panel(v,'spine',3,22,3,5,24,4,0x826250);
  } else if(other) {
    const ochre=0xcc902a;
    // 黄布包裹完整发髻，布尾搭耳后。
    layer(v,cap,1,-7,6,43,45,-7,6,ochre);
    layer(v,cap,1,-6,5,46,47,-7,5,0xe4ad42);
    layer(v,cap,1,-5,2,48,49,-5,2,0xeab64a);
    panel(v,cap,5,41,-4,7,44,0,0xf7cf69);
    panel(v,cap,6,36,-4,7,40,-2,ochre);
    panel(v,cap,-5,43,6,0,43,6,0xf0bf54);
    layer(v,'chest',1,-9,8,26,30,-4,4,0x825939);
    layer(v,'chest',1,-7,6,30,32,-4,4,0x9c7451);
    layer(v,'spine',1,-8,7,20,25,-4,4,0x825939);
    for(const [side,s] of SIDES){
      layer(v,'arm'+side,s,8,12,25,30,-3,3,0x775138);
      layer(v,'arm'+side,s,8,11,24,25,-3,3,0xb18b65);
      layer(v,'leg'+side,s,2,5,5,8,-2,2,0x8a7357,1);
    }
    panel(v,'hips',1,17,3,5,19,5,0x523928);
    panel(v,'hips',2,13,4,3,17,5,ochre);
    panel(v,'hips',2,13,5,3,14,5,0x704c32);
  } else {
    // 肩头挂旧褡裢，短衫露出半截腿，发尾在后颈垂落。
    layer(v,cap,1,-3,1,47,48,-4,1,ink,1);
    panel(v,cap,-5,35,-5,-4,42,-3,0x31231e);
    layer(v,'chest',-1,4,8,29,32,-4,4,0x856544);
    layer(v,'armR',-1,8,11,25,31,-3,2,0x977756,1);
    layer(v,'armL',1,8,11,25,26,-3,2,0xe1c89c,1);
    layer(v,'hips',1,2,7,15,19,3,6,0x6e4a31,1);
    panel(v,'hips',3,18,6,6,19,6,0x9a764d);
    panel(v,'legL',2,12,3,5,14,4,0x948464);
  }
  if(!winter||!other) {
    const color=winter?0x684c41:other?0x553623:0x7e6046;
    const edge=winter?0xb69067:other?0xb99d6e:0x967450;
    for(let y=30;y>=20;y--) {
      const p=y>=26?'chest':'spine';
      const k=other?4-Math.floor((30-y)*.85):-6+(30-y);
      panel(v,p,k,y,3,k+2,y,5,color);
      panel(v,p,k+2,y,5,k+2,y,5,edge);
    }
  }
}

function servantCloth(v:V, other:boolean) {
  if(!other) {
    // 旧青衣的头巾低缠，斜挽的深灰裹布垂过右肩。
    layer(v,'head',1,-6,5,51,52,-7,6,0x514940);
    layer(v,'head',1,-7,6,49,50,-7,6,0x2c2823);
    panel(v,'head',-8,48,-4,-7,52,-1,0x4e463f);
    panel(v,'head',-8,41,-5,-7,47,-3,0x393531);
    layer(v,'chest',-1,4,9,33,37,-5,6,0x615e52);
    layer(v,'armR',-1,10,16,32,36,-4,4,0x54544d);
    layer(v,'armR',-1,10,16,30,31,-4,4,0x847c6c);
    layer(v,'hips',1,-6,1,16,21,4,7,0x4b4640,1);
    panel(v,'hips',-5,16,7,0,17,7,0x796952);
    panel(v,'spine',-5,24,5,-4,29,6,0x4b4640);
  } else {
    // 褐衣麻巾束发，不再沿用圆筒软帽。外罩开襟短坎肩，双袖挽高。
    for(const [k,q] of v.cells) if(q.part==='head'&&q.y>=49) v.cells.delete(k);
    layer(v,'head',1,-6,5,49,52,-6,5,0x211a19);
    layer(v,'head',1,-7,6,49,50,-7,6,0xb3976e);
    layer(v,'head',1,-5,4,53,53,-5,4,0x372722);
    layer(v,'head',1,-3,2,54,55,-4,1,0x94724c,1);
    layer(v,'head',1,-3,2,56,58,-5,1,0x2b211d,1);
    layer(v,'head',1,-2,1,59,59,-4,0,0x46332a,1);
    panel(v,'head',5,47,-6,7,50,-4,0x987957);
    panel(v,'head',6,42,-6,7,47,-5,0xb49871);
    for(const [side,s] of SIDES){
      layer(v,'chest',s,3,9,30,36,-6,6,0x6a4c34);
      layer(v,'chest',s,3,7,37,38,-4,4,0x927657);
      layer(v,'spine',s,3,7,24,29,-5,6,0x634630);
      layer(v,'chest',s,3,4,30,36,6,7,0xa1825c,0);
      layer(v,'spine',s,3,4,24,29,6,7,0x90704c,0);
      layer(v,'arm'+side,s,10,16,30,32,-4,4,0xc3ac87);
      layer(v,'fore'+side,s,11,14,23,25,-3,3,0x463c31,1);
    }
    panel(v,'chest',-3,32,6,2,33,7,0x4b3728);
    panel(v,'spine',-3,26,6,2,27,7,0x4b3728);
    panel(v,'hips',1,15,5,3,22,6,0x482e23);
  }
}


// 狱吏以裹臂布、斜皮带和厚围裙区分。刑官则把护肩下沿叠在胸甲上，腹部两片各随腰骨转动。
function jailerApron(v:V, elite:boolean) {
  const dull=0x3c424e, steel=0x596573, cold=0x8b99a9;
  const hide=0x63432d, seam=0x38241d;
  for(const [side,s] of SIDES) {
    layer(v,'chest',s,5,15,37,41,-7,8,elite?dull:0x424853,3);
    layer(v,'chest',s,6,13,41,42,-6,6,elite?steel:0x53443a);
    layer(v,'chest',s,10,14,33,39,4,9,elite?steel:0x514334,2);
    layer(v,'chest',s,6,10,35,40,8,10,elite?0x212630:seam,1);
    layer(v,'chest',s,7,9,37,39,10,11,elite?silver:0xaa8155,1);
    layer(v,'spine',s,6,12,26,31,4,9,elite?0x2a3039:seam,2);
    layer(v,'leg'+side,s,1,8,15,19,6,8,elite?dull:hide,1);
    layer(v,'leg'+side,s,1,8,14,15,6,8,elite?cold:seam,1);
    if(elite) {
      layer(v,'head',s,4,8,50,55,-5,5,dull);
      layer(v,'head',s,6,8,47,50,-4,4,steel);
      layer(v,'head',s,2,6,58,61,-5,6,steel);
      layer(v,'arm'+side,s,17,24,35,38,5,7,dull,1);
      layer(v,'arm'+side,s,18,23,38,40,5,7,steel,1);
      layer(v,'arm'+side,s,18,23,35,35,6,7,cold,1);
      for(let y=26;y<=38;y+=3) {
        const p=y>=32?'chest':'spine';
        const w=y>=35?6:y>=32?5:7;
        layer(v,p,s,0,w,y,y+2,7,10,y===38?steel:dull,1);
        layer(v,p,s,1,w-1,y,y,10,10,steel);
      }
    } else {
      layer(v,'arm'+side,s,17,24,32,33,-5,6,0x5a3829,2);
      layer(v,'fore'+side,s,17,24,26,27,-5,5,0x88755e);
      layer(v,'chest',s,0,6,32,37,7,9,hide,1);
    }
  }
  if(elite) {
    panel(v,'chest',-4,38,9,3,40,10,0x27313d);
    panel(v,'chest',-2,36,10,1,39,11,cold);
    panel(v,'chest',-1,37,11,0,38,11,ink);
    panel(v,'hips',-3,20,9,2,23,10,cold);
    panel(v,'hips',-2,21,10,1,22,10,ink);
  } else {
    for(let y=25;y<=39;y++) {
      const x=6-Math.floor((39-y)*1.2);
      const p=y>=32?'chest':'spine';
      panel(v,p,x,y,8,x+2,y,10,0x3d2b21);
      panel(v,p,x+2,y,10,x+2,y,10,0x926945);
    }
    panel(v,'chest',-1,32,10,2,35,11,0x936c49);
    panel(v,'chest',0,33,11,1,34,11,seam);
    panel(v,'spine',4,26,8,9,30,10,0x573722);
    panel(v,'spine',4,29,10,9,30,11,0x8e6847);
  }
}

function yellow(v:V,id:string,elite:boolean) {
  const sunlit=0xf2ca5f, ochre=0xc98a26, brown=0x774427;
  if(id==='hj_hound'){
    // 鼻梁以下收窄，耳根向两侧张开，胸前浅色毛延续到前腿。
    mirror(v,'head',3,27,21,4,29,24,0x785d43);
    mirror(v,'head',2,29,25,3,29,26,0xb09467);
    mirror(v,'head',2,34,18,4,36,19,0x3c2a21);
    mirror(v,'head',3,37,17,4,38,18,0x37271f);
    mirror(v,'head',2,32,24,3,32,25,0x977453);
    mirror(v,'chest',2,15,10,4,19,13,0xa38c69);
    mirror(v,'chest',4,16,6,5,20,10,0x755f49);
    mirror(v,'hips',3,18,-18,4,22,-12,0x584737);
    if(elite) {
      mirror(v,'chest',3,27,-1,4,27,10,0x555b61);
      mirror(v,'chest',6,22,0,7,25,5,0x363743);
      mirror(v,'chest',6,22,0,7,22,5,brass);
    }
    return;
  }
  if(id==='hj_mob'||id==='hj_mob_b'){
    const second=id.endsWith('_b');
    shoulder(v,26,8,4,second?0x97704c:0xc0ae90,0x70513c);
    stole(v,31,3,second?1:-1,second?0x938675:0x9e845b,second?0x675d52:0x785c41,0x4c392e,6);
    panel(v,'hips',-5,16,4,-2,18,4,0x714f36);
    panel(v,'hips',-4,14,4,-3,15,4,ox);
    if(second) panel(v,'head',-5,38,0,-5,42,2,0x39261e);
    refugee(v,false,second);
    return;
  }
  const brute=id==='hj_brute', monk=id==='hj_taoist', y=brute?56:50, z=brute?8:7;
  // 黄布由耳后绕到额前，背后留下原来的分段飘带。
  panel(v,'head',-5,y+1,z,-2,y+2,z,ochre);
  panel(v,'head',-4,y+2,z,-1,y+2,z,sunlit);
  panel(v,'head',-6,y+3,-3,-4,y+4,3,0xe8ad34);
  if(!monk && !brute){
    const top=y+(elite?7:6);
    panel(v,'head',-3,top,-4,2,top,-1,ochre);
    panel(v,'head',-2,top,-2,1,top+1,1,sunlit);
    if(elite)panel(v,'head',-2,top+1,-3,1,top+2,0,0x832a20);
  }
  if (brute){
    // 力士的额巾本就比其他人高，结向耳后压平，保持原头顶的动作净空。
    const crown=elite?62:61;
    panel(v,'head',-5,crown,-4,2,crown,-2,ochre);
    panel(v,'head',-5,crown,-2,-2,crown,1,sunlit);
    panel(v,'head',-8,58,-6,-6,60,-3,elite?red:ochre);
    panel(v,'head',-8,56,-5,-8,58,-4,elite?wine:brass);
    shoulder(v,32,16,8,0x59402b,0x2e211e);
    mirror(v,'chest',7,34,8,10,39,9,0x634531);
    mirror(v,'chest',8,38,9,10,39,9,elite?brass:0x976038);
    mirror(v,'chest',5,40,6,9,41,8,0x35271f);
    mirror(v,'chest',1,36,8,5,38,8,0xc88b61);
    mirror(v,'chest',2,33,8,4,34,8,0x9e5d3f);
    mirror(v,'jaw',2,40,8,4,43,8,0x38221a);
    panel(v,'jaw',-2,36,8,1,39,8,ink);
    panel(v,'hips',-10,18,8,-6,22,9,0x38231e);
    panel(v,'hips',-10,21,10,-6,22,10,0x7a4a2e);
    panel(v,'hips',-9,20,10,-8,21,10,brass);
    mirror(v,'chest',6,37,-9,10,40,-8,0x5b422e);
    mirror(v,'chest',7,33,-9,9,36,-8,0x2b1d17);
    if(elite)mantle(v,red,wine);
    return;
  }
  if(monk){
    drape(v,0xc89a38,0x986c2c,0xdca945,elite?brass:ink,true);
    lapel(v,38,5,ink,0x392827,linen,brass);
    stole(v,37,5,1,elite?sun:0xd19f39,elite?ink:ochre,0x67411e,6);
    mirror(v,'chest',3,32,-7,5,35,-6,0x9f6326);
    if (elite)mantle(v,0x43312b,brass);
    return;
  }
  const bow=id==='hj_archer', farm=id==='hj_sickle'||id==='hj_jar';
  const c=bow?0x647444:farm?id==='hj_jar'?0x854e3d:0x487164:0x936541;
  const side=bow||id==='hj_sickle'?-1:1;
  shoulder(v,30,10,farm?5:6,c,0x442d24);
  lapel(v,38,farm?4:5,elite?brass:bow?0x384826:0x4d342a,0x382721,linen,ox);
  stole(v,37,farm?4:5,side,elite?sunlit:farm?linen:0x977353,
    elite?0x883827:farm?0xa48662:0x62462e,elite?wine:brown);
  const [a,b]=MX(side,4,6);
  panel(v,'chest',a,34,farm?6:7,b,35,farm?6:7,elite?sun:brass);
  if(farm) {
    panel(v,'hips',-5,22,6,0,23,6,ochre);
    panel(v,'hips',-5,15,6,-4,21,6,0xc58022);
    panel(v,'hips',-5,15,6,-4,16,6,brown);
  }
  if(elite)mantle(v,bow?0x55613c:0x93332b,0x40241b);
}

function liang(v:V,id:string,elite:boolean) {
  const mounted=id==='ly_rider', y=mounted?17:0;
  if(id==='ly_looter'||id==='ly_looter_b'){
    const b=id==='ly_looter_b';
    stole(v,37,4,-1,b?0xb28963:0x7d8374,b?0x805733:0x445852,0x30211e,5);
    panel(v,'hips',-5,20,5,-2,24,6,ox);
    panel(v,'hips',-5,23,7,-2,24,7,0xaf7b45);
    return;
  }
  const heavy=id==='ly_shield', hood=id==='ly_torch', flank=id==='ly_xbow';
  const edging=elite?sun:heavy?0x95aba1:hood?0xd28249:flank?0x829aaa:0x9a8469;
  // 盔顶横脊与耳侧垂甲。骑兵把红缨顺到脑后，重盾手的盔侧更厚。
  mirror(v,'hat',3,53+y,-4,4,54+y,3,elite?brass:0x393b43);
  mirror(v,'hat',5,42+y,2,6,48+y,3,heavy?0x242c33:0x39444e);
  mirror(v,'hat',5,42+y,3,6,43+y,3,edging);
  if(mounted) {
    panel(v,'hat',-2,56+y,-9,1,58+y,0,red);
    panel(v,'hat',-2,49+y,-11,1,57+y,-9,wine);
    panel(v,'hat',-1,46+y,-11,0,51+y,-10,0xaf4330);
  }
  if (hood||flank) stole(v,37,7,hood?-1:1,edging,hood?0x9e3d28:0x483429,hood?wine:ink);
  else {
    mirror(v,'chest',4,33+y,7,6,36+y,8,0x38302e);
    mirror(v,'chest',4,35+y,8,6,36+y,8,edging);
    mirror(v,'chest',5,35+y,8,5,35+y,8,ink);
  }
  panel(v,'chest',-3,36+y,7,2,37+y,7,red);
  panel(v,'spine',-5,27+y,6,4,29+y,6,0x3b3e48);
  panel(v,'spine',-3,27+y,6,2,27+y,6,0x6d737a);
  if (!mounted) {
    mirror(v,'hips',2,elite?15:17,8,5,21,8,heavy?0x27373d:0x45474c);
    mirror(v,'hips',2,elite?15:17,8,5,elite?15:17,8,edging);
  }
  if(!mounted||elite)mantle(v,elite?0x524247:0x76312c,wine);
}

function marsh(v:V,id:string,elite:boolean) {
  const ice=elite?0xa6dbeb:0x76909c;
  switch(id){
    case 'xp_assassin':
      shoulder(v,30,8,4,0x343948,0x17171e);
      stole(v,36,3,-1,ice,0x394551,0x1e2129,6);
      panel(v,'head',-4,43,6,3,44,6,0x282b33);
      panel(v,'head',-2,42,6,1,42,6,0x17161c);
      panel(v,'hips',3,15,5,4,22,5,elite?ice:0x622925);
      panel(v,'hips',3,14,5,4,15,5,ink);
      if(elite) {
        layer(v,'head',1,-4,3,51,53,-6,3,0x303643);
        layer(v,'head',1,-2,1,53,55,-8,-1,0x485569,1);
        layer(v,'head',1,-2,1,54,56,-9,-4,silver,1);
        layer(v,'chest',1,-6,5,35,37,-4,4,0x222835);
        layer(v,'chest',1,-5,4,34,35,3,5,0x3f505f,1);
        layer(v,'chest',1,4,8,31,35,-4,4,0x2f3541);
        layer(v,'spine',1,3,5,24,29,2,4,0x343d49,1);
      }
      break;
    case 'xp_needle':
      shoulder(v,30,10,5,0x607589,0x30404f);
      lapel(v,38,4,0x3a4655,ink,0xced2c6,ice);
      stole(v,37,4,1,ice,0x3c4656,ink);
      mirror(v,'hat',3,54,-5,4,54,4,elite?0x546579:0x655845);
      panel(v,'hat',-2,55,-2,1,55,1,elite?silver:0x433a35);
      panel(v,'hat',-1,56,-1,0,56,0,ice);
      if(elite) {
        mirror(v,'hat',10,43,-1,10,51,0,0x8095a8);
        mirror(v,'hat',10,42,-1,10,44,1,ice);
        layer(v,'chest',1,-8,7,35,38,-5,5,0x2a3443);
        layer(v,'chest',1,-6,5,37,38,-5,5,0x768696);
        panel(v,'chest',-4,30,4,-2,36,6,0xadbcca);
        panel(v,'spine',-4,24,4,-2,29,5,0x889ab0);
        panel(v,'hips',-6,11,4,-4,21,6,0x313d51);
        panel(v,'hips',-6,11,6,-4,12,6,ice);
        for(const [side,s] of SIDES) {
          layer(v,'arm'+side,s,10,16,32,36,-4,4,0x414c60);
          layer(v,'arm'+side,s,10,16,31,32,-4,4,0x8292a6);
          layer(v,'fore'+side,s,11,15,23,26,-3,3,0x303641,1);
          layer(v,'leg'+side,s,2,9,8,9,-5,5,silver);
        }
      }
      break;
    case 'xp_frost':
      drape(v,0xc4c9c8,0x94a3ae,0xdce5e8,elite?silver:0x425970,true);
      lapel(v,38,5,0x3f5269,ink,0xadb9c5,ice);
      mirror(v,'head',2,54,3,2,59,4,ice);
      mirror(v,'chest',4,33,-7,6,36,-6,0x7c919c);
      panel(v,'chest',-4,35,-7,3,36,-6,0x42566a);
      break;
    case 'xp_diver':
      shoulder(v,30,10,6,0x99aca8,0x617770);
      // 湿发从耳后垂下，两鬓长短错开，背后海藻缠住一侧肩峰。
      panel(v,'head',-7,39,0,-6,48,2,0x22292a);
      panel(v,'head',5,36,-2,6,48,1,0x181d1e);
      panel(v,'head',4,40,1,5,47,2,0x2c3536);
      panel(v,'head',-3,46,-8,2,51,-6,0x283434);
      mirror(v,'chest',2,34,6,6,36,6,0x9eaea8);
      panel(v,'chest',-8,32,-7,-6,37,-6,0x465637);
      panel(v,'chest',-6,30,-7,-4,35,-6,0x2d3b2f);
      break;
    case 'xp_chain':
      shoulder(v,32,16,8,0x505967,0x282c33);
      mirror(v,'chest',7,35,8,10,39,9,0x443229);
      mirror(v,'chest',7,37,10,10,39,10,elite?silver:0x777266);
      mirror(v,'chest',8,38,10,9,38,10,ink);
      mirror(v,'chest',4,32,9,6,36,9,0x604836);
      panel(v,'spine',-6,25,9,-2,29,9,0x2e2723);
      panel(v,'spine',-6,28,10,-2,29,10,0x866543);
      panel(v,'jaw',-3,40,7,2,43,7,0x28201e);
      jailerApron(v,elite);
      break;
    case 'xp_conscript':
    case 'xp_conscript_b': {
      const alt=id.endsWith('_b');
      shoulder(v,26,8,4,0x7c746c,0x4c3f38);
      stole(v,31,3,alt?1:-1,alt?ice:0xb99d67,alt?0x515c67:0x90724a,alt?0x40404b:0x493720,6);
      panel(v,'hips',-4,15,4,-2,18,4,0x653727);
      refugee(v,true,alt);
      break;
    }
  }
  if(elite) mantle(v,0x414d5c,ink);
}

function river(v:V,id:string,elite:boolean) {
  const guard=id==='wl_shield'||id==='cx_guard';
  const diver=id==='wl_diver', sage=id==='cx_zhu', swordsman=id==='cx_sword';
  const darkRed=elite?0xa3322d:0x6d2927;
  if(sage) drape(v,0x9d9a91,0x736e65,0xb8b3a2,elite?brass:0x49443c,false);
  if(guard) {
    const hue=id==='cx_guard'?0x55232a:0x30454f;
    // 两地亲卫各依军色，外片遮住胸前横纹，肩扣压在外片上。
    mirror(v,'chest',3,31,7,8,36,7,hue);
    mirror(v,'chest',5,34,8,7,36,8,elite?sun:0x837967);
    mirror(v,'chest',6,35,8,6,35,8,hue);
    panel(v,'chest',-3,35,7,2,37,7,darkRed);
    mirror(v,'spine',2,25,7,4,28,7,0x272832);
    for(const [side,s] of SIDES) {
      const [a,b]=MX(s,2,6);
      panel(v,'leg'+side,a,11,7,b,18,7,hue);
      panel(v,'leg'+side,a,12,7,b,12,7,elite?brass:0x674e3c);
    }
  } else if(diver) {
    shoulder(v,30,10,6,0xb2805a,0x805335);
    mirror(v,'chest',2,35,6,7,36,6,0xa67852);
    mirror(v,'chest',2,33,6,7,34,6,elite?brass:0x2c3d53);
    panel(v,'head',-6,39,0,-5,45,2,ink);
    panel(v,'head',4,42,-2,5,47,1,0x302a2a);
    panel(v,'hips',-6,14,6,-4,21,6,0x1b3134);
  } else if (sage||swordsman) {
    const cloth=sage?0xb4ae9d:elite?0x81232b:0xe8dbce;
    shoulder(v,30,10,6,cloth,0x63575a);
    lapel(v,38,5,elite?brass:sage?0x625953:ink,0x494042,linen,0x544341);
    panel(v,'spine',-4,24,6,-2,29,6,sage?0x5f594e:elite?brass:ink);
    mirror(v,'chest',3,32,-7,5,36,-6,cloth);
    for(const [side,s] of SIDES){
      const [a,b]=MX(s,12,15);
      panel(v,'fore'+side,a,23,6,b,26,6,cloth);
      panel(v,'fore'+side,a,22,6,b,22,6,elite?brass:0x584e4a);
    }
  } else {
    const soldier=id==='wl_spear'||id==='wl_spear_b', courtier=id.startsWith('cx_club');
    const darkFabric=id==='cx_shade', leather=id==='wl_chain'||id==='wl_xbow';
    const hue=darkFabric?0x343341:courtier?0x635442:leather?0x553421:soldier?0x742d2a:0x925037;
    const depth=leather?6:5;
    shoulder(v,30,leather?11:10,depth+1,hue,ink);
    lapel(v,38,depth,darkFabric?0x302936:leather?ox:0x483629,ink,darkFabric?0x3d3640:linen,ox);
    const sign=id==='wl_chain'||id==='wl_oil'||id.endsWith('_b')?1:-1;
    stole(v,37,depth,sign,elite?brass:darkFabric?0x4c4553:courtier?0x9b8661:0xab6543,hue,darkFabric?dark:0x3b2723);
    if(darkFabric) {
      mirror(v,'head',4,42,2,5,47,3,0x2c252f);
      panel(v,'head',-3,43,-7,2,49,-6,0x15141d);
    } else {
      const [l,r]=MX(-sign,3,6);
      panel(v,'hips',l,18,6,r,22,7,courtier?0x694f3c:ox);
      panel(v,'hips',l,21,8,r,22,8,elite?brass:0x99613b);
      if(courtier) servantCloth(v,id.endsWith('_b'));
    }
  }
  if(elite)mantle(v,id.startsWith('cx_')?0x492937:0x69252a,ink);
}

// 造型只在 build 时落到本次新建的体素表中。原 ID、缩放、关节和动作继续由角色定义负责。
export function dressSouth(d: ModelDef): ModelDef {
  if (d.id==='hj_boss') return d;
  const elite=d.id.endsWith('_e');
  const id=elite?d.id.slice(0,-2):d.id;
  return {...d, build(){
    const v=d.build();
    if(id==='ly_boss') yanHu(v);
    else if(id==='xp_boss') fengHan(v);
    else if(id==='wl_boss'||id==='cx_boss') court(v,id==='cx_boss');
    else {
      if (id.startsWith('hj_')) yellow(v,id,elite);
      else if (id.startsWith('ly_')) liang(v,id,elite);
      else if (id.startsWith('xp_')) marsh(v,id,elite);
      else river(v,id,elite);
      if (d.kind==='biped' && id!=='hj_brute' && id!=='xp_diver' && id!=='wl_diver' && id!=='xp_assassin') {
        const cold=id.startsWith('xp_');
        hands(v,cold?0xbd9783:0xd09669,cold?0x896658:0x95623f);
      }
    }
    return v;
  }};
}
