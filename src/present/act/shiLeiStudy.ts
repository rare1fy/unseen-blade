import type { VoxChar } from '../look/voxkit';
import { cbox2, MX, SIDES } from './foes/fine_kit';

// 石雷。上宽下收的胸腔、偏向一侧的盘巾与有缺口的外袍是三处大轮廓。
// 风化的姜黄、乌紫、赭红，最亮的黄留在眉骨上方与胸前雷符。
const silk=0xe3a024, sun=0xffcf4b, crest=0xffdf77, fold=0xb26a1d, ochre=0x894017;
const ash=0x4a3432, dark=0x281e26, ink=0x1a161e, umber=0x663820, hide=0x79432b;
const gold=0xb7732d, brass=0xe1a34c, red=0xa3241d, ox=0x671d1b;
const beard=0xb23118, ember=0xd64b21, rust=0x842318, soot=0x50191a;
const skin=0xdf8053, skinD=0xa54930;

// Each section follows the local half-width at the ribs, waist or thigh.
// The three bands produce different front, flank and back planes.
function section(v:VoxChar,part:string,y0:number,y1:number,w:number,d:number,c:number,edge:number) {
  cbox2(v,part,-w,y0,-d,w-1,y1,d-1,c,Math.floor(d*.58));
  const cut=Math.ceil(d*.55);
  v.part(part).symBox(w-2,y0,-d+cut,w-1,y1,d-cut-1,edge);
}

function robe(v:VoxChar) {
  section(v,'hips',20,22,13,7,fold,ochre);
  section(v,'hips',23,25,12,7,silk,fold);
  section(v,'spine',26,30,11,7,ash,ink);
  section(v,'spine',31,32,11,7,silk,ochre);
  section(v,'spine',33,35,13,8,silk,fold);
  section(v,'chest',36,38,15,9,silk,fold);
  section(v,'chest',39,42,17,9,silk,fold);
  section(v,'chest',43,44,17,8,sun,silk);
  section(v,'chest',45,45,14,7,sun,silk);
  section(v,'chest',46,46,10,6,fold,ochre);
  section(v,'neck',47,49,5,4,skinD,skinD);
  // 大襟压在内领上，留出赤须下的暗面。胸腔实有弧度，左右两边都返到背后。
  v.part('chest').box(-9,41,7,8,44,9,dark).box(-8,43,8,7,46,8,ash)
    .box(-6,41,9,5,44,9,umber).box(-5,39,9,3,42,9,dark)
    .box(-12,42,8,-9,44,9,fold).box(-11,44,7,-8,46,8,sun)
    .box(-9,40,9,-6,43,9,ochre).box(-8,39,9,-4,41,9,hide)
    .box(-6,37,9,-2,39,9,ash).box(-3,36,9,2,38,9,dark)
    .box(6,43,9,9,46,9,fold).box(5,41,9,8,44,10,sun)
    .box(3,39,9,6,42,10,sun).box(0,37,10,4,39,10,sun)
    .box(-3,36,10,1,37,10,sun).box(-12,37,8,-10,40,8,fold);
  v.part('spine').box(-5,34,8,1,35,9,sun).box(-7,32,7,-3,33,8,sun)
    .box(-9,31,6,-5,32,7,silk).box(-9,33,7,-7,34,7,fold)
    .box(3,31,6,6,32,7,fold).box(7,33,7,9,34,7,fold);
  // 朱漆雷符悬在左胸，窄铜片和环扣把它系到领口。
  v.part('chest').box(6,34,9,12,43,10,ox).box(7,35,10,11,42,10,red)
    .box(8,43,10,10,44,10,gold).box(8,44,10,10,44,10,crest)
    .box(9,40,11,10,42,11,crest).box(8,39,11,9,40,11,sun)
    .box(9,37,11,10,38,11,sun).box(8,35,11,9,36,11,sun)
    .box(7,34,10,11,34,10,gold);
  // 背负的环首旁留出一整块暗色披肩，干净地衬出两条长黄巾。
  v.part('chest').box(-13,40,-9,12,44,-8,ochre).box(-10,43,-8,9,46,-7,ash)
    .box(-7,45,-7,6,47,-6,dark).box(-10,39,-10,8,43,-9,hide)
    .box(-9,37,-10,6,39,-9,umber).box(-8,36,-10,4,36,-9,ash)
    .box(-14,42,-8,-9,45,-6,ash).box(8,40,-9,11,46,-7,ash)
    .box(10,34,-11,12,49,-9,umber).box(10,44,-11,12,46,-10,brass)
    .box(11,47,-11,13,51,-10,hide).box(12,51,-11,15,52,-10,gold)
    .box(10,52,-11,11,56,-10,gold).box(16,52,-11,17,56,-10,gold)
    .box(11,56,-11,16,57,-10,brass).box(12,57,-11,15,57,-10,crest);
  for(const y of [50,46,42,38]){
    v.box(15,y,-12,17,y,-12,ox).box(15,y+1,-12,15,y+3,-12,red)
      .box(17,y+1,-12,17,y+3,-12,beard).set(16,y+3,-12,red);
  }
  // 宽革带压住衣褶。卷起的外襟在腰旁打结，两个下垂的红带头错开。
  section(v,'spine',26,30,12,8,dark,ink);
  section(v,'spine',27,29,12,8,umber,dark);
  v.part('spine').box(-4,26,8,3,30,8,gold).box(-3,27,8,2,29,8,dark)
    .box(-3,30,9,2,30,9,brass).box(-1,27,9,0,29,9,brass)
    .box(-2,28,9,1,28,9,brass).symBox(7,27,8,7,29,8,gold)
    .box(-11,26,6,-8,29,8,ox).box(-13,27,5,-10,29,7,red)
    .box(-11,26,8,-9,29,9,red).box(-11,28,9,-9,28,9,ember);
  v.part('hips').box(-11,21,7,-8,25,8,ox).box(-10,21,9,-8,25,9,red)
    .box(-6,20,7,-4,25,7,fold).box(-3,20,7,2,25,7,dark)
    .box(-4,20,8,1,25,8,ochre).box(-2,20,8,1,25,8,fold)
    .box(3,20,7,5,25,7,sun).box(6,20,7,8,23,7,silk)
    .box(-6,21,-8,5,25,-7,ochre).box(-4,20,-8,3,23,-8,fold);
}

function limbs(v:VoxChar) {
  for(const [side,s] of SIDES){
    const band=(part:string,l:number,r:number,y:number,top:number,b:number,f:number,c:number,bevel=1)=>{
      const [a,d]=MX(s,l,r);cbox2(v,part+side,a,y,b,d,top,f,c,bevel);
    };
    // 分腿短袍。内侧露出深色裤腿，外侧叠到膝下，背后保留黄色大褶。
    band('leg',2,11,10,19,-5,5,ash,3);
    band('leg',3,10,10,12,-5,5,dark,2);
    band('leg',0,12,17,20,-7,6,fold,3);
    band('leg',0,9,17,19,4,7,dark,1);
    band('leg',1,10,14,16,4,6,ink,1);
    band('leg',2,9,14,14,5,6,hide,0);
    band('leg',7,13,16,19,-7,6,silk,3);
    band('leg',9,14,12,15,-7,5,fold,2);
    band('leg',10,15,9,12,-6,2,ochre,2);
    band('leg',11,15,9,10,-6,2,dark,1);
    band('leg',1,12,11,19,-8,-5,fold);
    band('leg',3,8,10,17,-9,-8,silk);
    band('leg',3,11,10,11,-9,-7,umber);
    band('leg',5,8,14,19,6,8,s===1?sun:fold);
    band('leg',1,5,17,20,7,8,s===1?silk:ochre,0);
    band('leg',2,6,15,16,7,8,s===1?fold:umber,0);
    band('leg',3,7,14,14,7,8,umber,0);
    band('leg',8,11,13,17,5,7,silk);
    band('leg',9,11,12,13,5,6,ochre);
    if(s<0) v.part('legR').box(-10,15,9,-8,20,9,red).box(-11,13,9,-9,16,9,red)
      .box(-11,13,9,-9,13,9,brass).box(-13,16,6,-12,21,7,ox);
    // 束口厚靴，靴头微翘，踝部内收。鞋底向两侧站开。
    band('shin',4,10,4,9,-4,4,dark,2);
    band('shin',4,11,8,9,-4,5,hide,2);
    band('shin',4,11,9,9,-4,5,gold,2);
    band('shin',6,9,5,8,4,5,ash,1);
    band('foot',4,11,0,0,-4,8,ink,2);
    band('foot',4,11,1,1,-4,8,hide,2);
    band('foot',4,11,2,2,-4,8,dark,2);
    band('foot',4,10,3,3,-4,5,ash,2);
    band('foot',6,10,3,3,6,8,umber);
    // 左边束袖，右边搭着不对称的深色肩衣，肩部内高外低。
    const mantle=s<0;
    band('arm',17,23,34,40,-4,5,silk,2);
    band('arm',16,24,36,43,-5,6,silk,3);
    band('arm',16,25,39,42,-5,6,sun,3);
    band('arm',16,23,43,44,-5,6,sun,3);
    band('arm',15,20,45,45,-3,4,sun,2);
    band('arm',17,24,34,35,-4,5,fold,2);
    band('arm',17,24,35,36,-5,6,ochre,3);
    band('arm',16,23,37,38,-5,6,fold,2);
    band('arm',19,21,38,42,6,7,sun);
    if(mantle){
      band('arm',15,26,39,42,-7,8,dark,3);
      band('arm',15,25,42,44,-6,7,ash,3);
      band('arm',15,23,45,45,-5,6,hide,3);
      band('arm',14,20,46,46,-4,5,umber,2);
      band('arm',16,26,39,39,-7,8,gold,3);
      band('arm',20,22,40,43,7,8,ink);
      band('arm',19,22,41,42,8,8,brass,0);
      v.part('chest').box(-16,43,4,-12,45,7,ash).box(-14,45,4,-10,46,6,umber);
    } else {
      band('arm',17,21,39,40,6,7,fold);
      band('arm',20,22,41,43,6,7,crest);
    }
    band('fore',17,23,30,33,-3,4,skin,2);
    band('fore',17,23,32,33,-3,4,skinD,2);
    band('fore',17,23,24,30,-3,4,ash,2);
    band('fore',17,24,29,30,-4,5,dark,2);
    band('fore',17,24,30,30,-4,5,gold,2);
    band('fore',18,23,24,25,-3,4,umber);
    band('fore',18,23,25,25,-3,4,brass);
    band('fore',19,21,26,29,4,5,hide);
    band('fore',20,21,27,28,5,5,gold,0);
  }
}

function portrait(v:VoxChar, previous:boolean) {
  section(v,'head',48,50,6,6,skinD,beard);
  section(v,'head',51,58,7,7,skin,skinD);
  section(v,'head',59,61,7,7,skinD,umber);
  v.part('head').box(-6,49,4,5,59,6,skin)
    .symBox(6,52,-2,7,55,1,skin).symBox(7,53,1,7,54,1,skinD)
    .symBox(5,55,-4,6,59,3,soot).box(-5,50,-7,4,59,-4,soot)
    .symBox(5,50,3,6,54,5,rust).symBox(6,49,1,6,52,4,beard);
  // 颊边和胡尖分开。颊须包至耳下，须根压在围领上，外缘为深绛色。
  if(!previous) curledBeard(v);
  else v.part('jaw').symBox(5,47,4,6,51,5,rust).symBox(4,47,7,5,50,7,beard)
    .box(-6,46,6,5,48,8,beard).box(-5,44,8,4,46,10,beard)
    .box(-4,42,9,3,44,11,rust).box(-2,40,10,1,42,11,soot)
    .symBox(3,43,10,4,45,11,ember).symBox(5,46,8,5,48,8,ember)
    .symBox(2,42,11,3,43,11,rust).box(-2,42,11,1,45,12,beard)
    .box(-1,40,12,0,43,12,ember).box(-1,39,12,0,39,12,rust);
  // 盘巾三匝向右后方收，大块叠压，打破水平叠圆盘。
  const peak=previous?71:69;
  for(let y=59;y<=peak;y++){
    const [cx,w,d]=y<63?[0,9,9]:y<66?[1,8,8]:y<peak-2?[2,7,6]:[3,5,5];
    const b=y<64?'head':'hat',z0=y<63?0:y<68?-1:-2;
    for(let x=cx-w;x<cx+w;x++)for(let z=z0-d;z<z0+d;z++){
      const u=(x+.5-cx)/w, t=(z+.5-z0)/d;
      if(u*u+t*t>1.04)continue;
      const turn=(y<64?u:-u)+t*.45;
      const seam=y<64?61:y<peak-3?65:peak-2;
      const dy=y-seam-Math.round(turn*1.4);
      if((y===59&&turn>-.35)||(y===peak&&turn<.18))continue;
      v.part(b).set(x,y,z,dy===-1?fold:dy===0?silk:dy===1?sun:dy>1?crest:silk);
    }
  }
  if(!previous)sideKnot(v);
  v.part('head').box(-3,58,-11,3,62,-8,fold).box(-2,59,-12,2,61,-10,sun)
    .box(-6,59,-11,-3,61,-9,silk).box(3,58,-10,6,60,-9,ochre);
  for(const [name,x,bottom] of [['scA',-5,34],['scB',1,39]] as const){
    for(let y=bottom;y<=58;y++){
      const n=y>=52?1:y>=44?2:3, side=name==='scA'?-1:1;
      const dx=y<44?side*2:y<52?side:0;
      v.part(name+n).box(x+dx,y,-12,x+dx+3,y,-12,y===bottom?ochre:silk)
        .set(x+dx,y,-12,y===bottom?ochre:sun);
    }
  }
}

// 新版的胸口从窄腰向两侧鼓起，最深处落在赤须下方。侧面仍有一整片明黄衣料。
// 雷符单独外提，落在本人左胸，和另一侧暗色披肩形成两处不同的轮廓。
function broadChest(v:VoxChar) {
  cbox2(v,'spine',-13,31,-7,12,32,6,silk,4);
  cbox2(v,'spine',-14,33,-8,13,34,7,silk,4);
  cbox2(v,'spine',-15,35,-8,14,35,8,silk,4);
  v.part('spine').box(-10,31,6,-7,32,7,fold).box(-7,32,7,-4,33,8,sun)
    .box(-6,34,8,-2,35,9,sun).box(-3,33,8,2,34,8,fold)
    .box(5,31,6,9,32,7,ochre).box(9,33,7,11,34,7,fold);
  for(const [,s] of SIDES){
    const [a,b]=MX(s,1,15), [l,r]=MX(s,5,16);
    cbox2(v,'chest',l,37,-7,r,42,8,silk,3);
    cbox2(v,'chest',a,36,3,b,39,9,silk,3);
    cbox2(v,'chest',a,39,4,b,43,10,sun,3);
    cbox2(v,'chest',l,43,-6,r,45,8,sun,3);
  }
  // 领窝处留赭色阴面，外襟顺着胸到腰逐段变窄，不在胸腹之间留下横向分割。
  v.part('chest').box(-8,42,7,7,45,10,ash).box(-7,40,9,6,42,10,dark)
    .box(-12,42,9,-7,44,10,umber).box(-10,40,10,-5,42,11,hide)
    .box(-7,38,9,-3,40,11,ash).box(-5,36,9,-1,38,10,umber)
    .box(-11,37,9,-7,38,9,fold).box(-14,36,6,-12,38,8,ochre)
    .box(5,42,9,9,45,10,fold).box(4,41,10,8,43,11,silk)
    .box(2,39,10,6,41,11,sun).box(-1,37,9,4,39,11,sun)
    .box(-4,36,9,1,37,10,sun).box(1,36,10,4,37,10,fold)
    .box(6,34,9,12,42,11,ox).box(7,35,11,11,41,11,red)
    .box(7,42,11,11,43,11,gold).box(8,43,11,10,44,11,crest)
    .box(9,40,12,10,41,12,crest).box(8,39,12,9,40,12,sun)
    .box(9,37,12,10,38,12,sun).box(8,35,12,9,36,12,sun)
    .box(7,34,11,11,34,11,gold);
  // 大带仍在原来的腰骨上，下摆在跨步处分成两层。
  cbox2(v,'hips',-14,20,-7,13,22,6,fold,3);
  v.part('hips').box(-13,20,5,-11,24,7,ochre)
    .box(8,20,6,11,23,7,sun).box(5,21,7,8,24,8,silk);
}

// 右肩披着烟褐色兽皮。颈侧压在胸骨上，臂侧随上臂转动，领根的深色绒毛遮住分缝。
// 毛束以整片的深浅面相叠，最亮的毛尖集中在肩峰，边缘下垂露出暗色里皮。
function furShoulder(v:VoxChar) {
  const base=0x402b2c, fur=0x67432f, top=0x926345, tip=0xb08559;
  cbox2(v,'chest',-16,41,-8,-8,45,8,base,3);
  cbox2(v,'chest',-16,45,-7,-7,47,7,fur,3);
  cbox2(v,'chest',-14,47,-6,-8,48,5,top,2);
  v.part('chest').box(-14,48,-4,-11,49,1,top)
    .box(-15,45,4,-10,46,7,top).box(-14,44,8,-11,45,8,tip)
    .box(-15,41,8,-12,44,9,fur).box(-15,39,8,-14,41,9,base)
    .box(-11,43,8,-9,45,9,fur).box(-11,42,10,-9,43,11,brass)
    .box(-15,42,-9,-12,46,-7,fur).box(-13,44,-10,-9,46,-8,top);
  const arm='armR';
  cbox2(v,arm,-27,36,-6,-18,40,7,dark,3);
  cbox2(v,arm,-29,39,-9,-17,43,9,base,4);
  cbox2(v,arm,-28,42,-8,-17,45,8,fur,4);
  cbox2(v,arm,-26,45,-7,-17,46,7,top,3);
  cbox2(v,arm,-23,46,-5,-17,47,5,top,2);
  // 前后毛束错开；俯视能辨出从颈侧向外肩舒展的方向。
  v.part(arm).box(-21,46,-3,-17,48,1,top).box(-20,48,-3,-17,48,0,tip)
    .box(-25,45,1,-21,46,5,top).box(-24,46,2,-22,46,5,tip)
    .box(-28,43,-4,-24,45,0,fur).box(-28,45,-3,-25,45,-1,top)
    .box(-30,40,-4,-28,43,2,fur).box(-30,38,-3,-29,40,-1,base)
    .box(-28,40,3,-26,43,6,fur).box(-28,37,4,-27,40,6,base)
    .box(-25,41,7,-21,44,9,fur).box(-24,44,7,-22,45,8,top)
    .box(-23,39,9,-21,42,10,fur).box(-23,37,9,-22,39,9,base)
    .box(-20,42,8,-17,46,9,top).box(-20,40,9,-18,43,10,fur)
    .box(-19,39,9,-18,40,9,base).box(-26,38,7,-25,41,8,base)
    .box(-25,43,-9,-21,45,-6,top).box(-26,40,-10,-23,43,-8,fur)
    .box(-25,38,-10,-24,40,-9,base).box(-20,41,-9,-17,46,-6,fur);
  // 右臂保留一条古铜色压边和整块领扣，便于近景读出皮毛下的肩衣。
  cbox2(v,arm,-26,35,-6,-17,36,6,umber,3);
  v.part(arm).box(-24,35,6,-19,35,7,gold).box(-21,36,7,-18,38,8,dark)
    .box(-21,37,8,-19,38,9,brass);
}

// 单幅破披用已有 cape 骨。在背后让开双黄巾和铜环，肩端宽，向外甩出三截参差的下摆。
function tornHide(v:VoxChar) {
  const outer=0x54242a, light=0x742d28, shadow=0x341d23;
  v.part('cape');
  for(let y=10;y<=44;y++) {
    const edge=y>=41?20:y>=35?21:y>=26?22:y>=17?23:24;
    const inside=y>=34?9:y>=29?8:y>=19?6:5;
    const z=y>=41?-10:y>=35?-11:y>=27?-12:y>=20?-13:y>=15?-14:-15;
    for(let u=inside;u<edge;u++) {
      const hem=u>=22?16:u>=19?13:u>=17?18:u>=14?15:u>=10?10:u>=8?13:17;
      if(y<hem) continue;
      const ridge=u>=edge-5&&u<=edge-3 || u>=10&&u<=12;
      const back=z+(u===edge-1?2:u>=edge-3?1:0)-(ridge?1:0);
      const c=y===hem||u===edge-1?shadow:ridge?light:outer;
      v.box(-1-u,y,back,-1-u,y,back+1,c);
    }
  }
}


// 膝上黄袍外展，腿肚内收，鞋头向外偏一格，压住下盘。肘部的黄布略宽于护腕。
function weightedLimbs(v:VoxChar) {
  for(const [side,s] of SIDES) {
    const piece=(p:string,lo:number,hi:number,bottom:number,top:number,back:number,front:number,c:number,cut=2)=>{
      const [a,b]=MX(s,lo,hi);
      cbox2(v,p+side,a,bottom,back,b,top,front,c,cut);
    };
    piece('leg',2,11,10,13,-6,6,dark,3);
    piece('leg',4,10,10,12,4,7,ash,1);
    piece('leg',4,10,12,12,6,7,umber,1);
    piece('leg',10,14,15,19,-6,6,silk,2);
    piece('leg',12,15,12,16,-6,5,fold,2);
    piece('leg',12,16,9,12,-6,3,ochre,2);
    piece('leg',12,16,9,10,-6,3,dark,2);
    piece('leg',10,13,13,18,5,7,silk,1);
    piece('leg',10,13,13,14,6,7,fold,1);
    piece('shin',3,11,4,7,-5,5,dark,2);
    piece('shin',3,12,7,9,-5,6,hide,3);
    piece('shin',3,12,9,9,-5,6,gold,3);
    piece('shin',5,10,5,8,4,6,ash,1);
    piece('foot',3,12,0,0,-5,8,ink,3);
    piece('foot',3,12,1,1,-5,8,hide,3);
    piece('foot',3,12,2,3,-5,7,dark,3);
    piece('foot',5,12,0,0,5,9,ink);
    piece('foot',5,12,1,1,5,9,hide);
    piece('foot',5,12,2,2,5,9,dark);
    piece('foot',6,11,3,3,6,9,umber,1);
    piece('arm',17,25,34,36,-5,6,ochre,3);
    piece('arm',17,25,34,34,-5,6,fold,3);
    if(s>0) {
      piece('arm',16,26,37,42,-6,7,silk,3);
      piece('arm',16,25,42,44,-6,7,sun,4);
      piece('arm',16,22,45,45,-5,6,sun,3);
      piece('arm',16,19,46,46,-4,4,sun);
      piece('arm',18,23,39,43,5,8,sun,1);
      piece('arm',17,21,37,39,6,7,fold,1);
      piece('arm',22,24,37,38,5,7,fold,1);
    }
    piece('fore',16,24,31,32,-4,5,skin,3);
    piece('fore',17,24,33,33,-4,5,skinD);
    piece('fore',16,24,28,30,-5,6,dark,3);
    piece('fore',16,24,30,30,-5,6,gold,3);
    piece('fore',17,24,25,28,-4,5,ash);
    piece('fore',17,24,25,25,-4,5,umber);
    piece('fore',19,22,26,29,4,6,hide,1);
    piece('fore',20,21,27,28,6,6,brass,0);
  }
}

// 保留眉骨、耳廓、纹面与唇形。胡须在下颌两边向外蓬起，前面收成三绺。
// 赤须最深点仍在原来的 z=12 平面，转头、俯冲不会多占手前空间。
function curledBeard(v:VoxChar) {
  v.part('jaw').symBox(5,47,4,6,51,5,rust).symBox(4,47,7,5,50,7,beard)
    .symBox(6,47,2,7,50,5,rust).symBox(6,46,4,7,49,6,beard)
    .symBox(6,44,6,7,47,8,rust).symBox(7,45,6,7,47,7,ember);
  cbox2(v,'jaw',-7,46,6,6,48,9,beard,1);
  cbox2(v,'jaw',-7,44,7,6,45,10,beard,1);
  cbox2(v,'jaw',-6,42,8,5,43,11,rust,1);
  cbox2(v,'jaw',-4,40,9,3,41,11,soot,1);
  v.part('jaw').symBox(4,45,9,6,47,9,ember)
    .symBox(3,43,10,5,45,11,beard).symBox(4,43,11,5,44,11,ember)
    .symBox(5,41,9,6,43,10,rust).symBox(4,40,10,5,42,11,soot)
    .symBox(3,42,11,4,43,11,rust).symBox(2,44,10,3,45,11,rust)
    .box(-3,42,10,2,45,11,beard).box(-2,40,11,1,44,12,beard)
    .box(-2,39,11,1,40,12,rust).box(-1,38,11,0,39,12,soot)
    .box(-1,41,12,0,43,12,ember);
}

// 盘巾在头侧回折打结。顶匝缩短两格，侧结与后垂的布尾取代额前加高的体积。
function sideKnot(v:VoxChar) {
  cbox2(v,'head',6,59,-6,11,62,2,fold,2);
  cbox2(v,'head',8,60,-4,12,62,3,silk,2);
  cbox2(v,'head',8,62,-4,11,63,3,sun,1);
  cbox2(v,'hat',8,64,-4,10,64,1,crest,1);
  cbox2(v,'head',8,57,-5,11,59,1,silk,1);
  cbox2(v,'head',8,54,-5,10,56,-1,fold,1);
  v.part('head').box(8,60,2,10,62,4,silk).box(8,61,4,10,62,4,sun)
    .box(10,58,0,11,60,2,fold).box(11,60,-1,12,62,1,sun)
    .box(9,56,-2,11,58,0,sun).box(9,53,-4,10,55,-2,silk)
    .box(9,52,-4,10,53,-2,fold);
}

export function sculptShiLei(v:VoxChar, previous=false) {
  // The original hands and their contact points belong to the existing rig.
  robe(v);
  limbs(v);
  if(!previous) {
    broadChest(v);
    weightedLimbs(v);
    furShoulder(v);
    tornHide(v);
  }
  portrait(v,previous);
}
