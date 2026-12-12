import type { FaceExpr } from './actorFace';

export type Principal='zhaoyun'|'lubu'|'huatuo'|'nr2_boss'|'hj_boss';
type Brush=(x:number,y:number,col:string,w?:number,h?:number)=>void;

// Face UVs cover 8 cells across. Each stroke is in quarter-cell texels.
// Faces share the blink and dialogue clock, but use individual facial planes.
export function paintPrincipal(id:Principal, px:Brush, expr:FaceExpr, blink:number, step:number) {
  const elder=id==='huatuo', mask=id==='nr2_boss', proud=id==='lubu';
  const grim=expr==='battle'||expr==='hurt', soft=expr==='soft';
  const closed=blink>=2||expr==='hurt', half=blink===1;
  const gap=expr==='talk'?[0,2,4,1][step%4]:grim?2:0;
  const ink=elder?'#432e29':mask?'#132429':proud?'#261820':'#202239';
  const shadow=elder?'#ab6b4d':mask?'#778b83':proud?'#ae6143':'#c98d6b';
  const light=elder?'#f2c995':mask?'#e1ede0':proud?'#ffca91':'#ffdbb2';
  const brow=elder?'#ebead7':ink;
  const ey=mask?10:proud?13:elder?12:11;
  px(0,0,mask?'rgba(22,36,40,.46)':'rgba(60,36,43,.25)',32,mask?5:2);
  px(1,mask?5:2,mask?'rgba(46,71,66,.28)':'rgba(62,40,51,.13)',30,2);
  if(elder) {
    px(9,2,'#b37652',13);px(12,3,light,8);px(12,5,shadow,7);
  }
  for (const right of [false,true]) {
    // Outer temple to bridge. The second eyebrow moves independently.
    const mark:Brush=(x,y,c,w=1,h=1)=>px(right?32-x-w:x,y,c,w,h);
    const raise=(!right&&step===2&&expr==='talk'?1:0)+(!grim&&right&&(proud||mask)?2:0);
    const y=ey-(right&&mask?1:0);
    mark(0,4,shadow,1,12);
    mark(1,y-3,'rgba(102,55,43,.18)',11,5);
    mark(4,y+6,light,6);
    if(proud){
      mark(0,4,ink,4,2);mark(1,6-raise,brow,5,3);
      mark(4,7-raise,brow,5,3);mark(8,8-raise,brow,4,3);
      mark(11,9-raise,brow,3,grim?4:3);
      mark(4,8-raise,'#543028',4);mark(12,12-raise,shadow,2,2);
      mark(1,19,shadow,4,2);mark(3,21,'#c78058',5,2);mark(6,22,light,4);
      mark(1,26,'rgba(81,38,32,.36)',3,4);mark(4,29,'rgba(77,35,29,.34)',3,3);
    }else if(elder){
      mark(0,9,shadow,4,3);mark(2,8,shadow,6,3);mark(7,7,shadow,7,3);
      mark(0,9,brow,3,2);mark(2,8,brow,5,2);mark(5,7,brow,5,2);
      mark(9,6,brow,4,3);mark(11,5,'#fff7df',3,2);
      mark(0,14,shadow,2);mark(1,16,shadow,3);mark(5,18,shadow,5);
      mark(5,18,light,5);mark(9,20,'#b6704d',2,1);mark(7,21,shadow,2,2);
    }else if(mask){
      mark(1,3-raise,brow,4,2);mark(4,4-raise,brow,4,2);
      mark(7,5-raise,brow,3,2);mark(10,6-raise,brow,3,grim?3:2);
      mark(1,14,'#7c8782',4,1);mark(4,15,'#87928d',4);
      if(right) {mark(2,16,'#506766',4);mark(6,17,'#506766',3);}
    }else{
      mark(0,3-raise,brow,3);mark(2,4-raise,brow,5,2);
      mark(5,5-raise,brow,5,2);mark(9,6-raise,brow,4,grim?3:2);
      mark(1,4-raise,'#5d4951',3);mark(2,17,'#dd9a77',4);
      mark(1,18,'#e7ac87',5);mark(6,18,light,3);
    }

    const lid=y+(half?1:0);
    if(closed || (soft&&elder)) {
      mark(3,y+2,ink,9,2);mark(5,y+1,ink,5);
    } else {
      const h=half?1:mask||grim?2:elder?3:proud?4:5;
      const white=mask?'#c3dbcd':elder?'#ffdfaa':'#fff0ce';
      const x=mask?8:elder?6:5;
      mark(3,lid+1,white,9,h);mark(6,lid+2,white,7,h-1);
      mark(x,lid+1,ink,4,h);
      mark(x+1,lid+h,mask?'#42eb98':proud?'#bf6339':elder?'#986146':'#6083b8',3);
      mark(3,lid,ink,8,1);mark(9,lid+1,ink,4,1);
      mark(2,lid-(elder?0:1),ink,5,elder?1:2);
      mark(4,lid+h+1,shadow,6);
      if(h>=3)mark(right?x+2:x+1,lid+2,'#fff8e7');
      if(!elder)mark(1,lid-2,ink,3);
      if(mask) mark(8,lid+2,'#69e6a4',2);
    }
    if(elder||proud) {
      const base=proud?22:20;
      mark(13,base-1,shadow,1,1);mark(12,base,shadow,2);
    }
  }
  if(mask){
    // Extra interior shadow above the hem of the veil.
    px(12,15,shadow,2,3);px(15,14,light,2,3);
    return;
  }
  const m=proud?27:24;
  px(15,m-8,light,2,3);px(15,m-4,shadow,3);
  if(elder){
    for(const right of [false,true]) {
      const tuft:Brush=(x,y,c,w=1,h=1)=>px(right?32-x-w:x,y,c,w,h);
      tuft(8,23,'#c9c8bc',7,3);tuft(11,22,'#f9edcf',4,2);
      tuft(6,25,'#e5e3d7',5,4);tuft(3,27,'#c3ced1',5,5);
      tuft(6,28,'#efeada',10,4);tuft(10,30,'#b4c3c7',2,2);
    }
    px(12,25,'#834d40',8,1+gap);px(10,24,'#9b624d',2);px(20,24,'#9b624d',2);
    px(14,26+gap,'#ffc396',4);
  }else{
    const lip=proud?'#6f342a':'#97544a', width=proud?13:10;
    px(10,m,lip,width,1+gap);px(12,m+1+gap,proud?'#cb774e':'#df9072',7);
    px(13,m+2+gap,light,5);
    if(proud) {
      px(9,m,lip,2);px(21,grim?m+1:m-1,lip,3);
      px(14,7,shadow,1,4);px(17,8,shadow,1,3);
      if(grim)px(11,m,'#ffdeb7',10,1);
    }else{
      px(9,m+(soft?-1:0),lip,2);px(19,m+(soft?-1:0),lip,2);
    }
  }
}
