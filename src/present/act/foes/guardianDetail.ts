import type { V } from '../../bestiary/kit';
import { modelDef, type ModelDef } from '../../bestiary/models';
import { panel, mirror } from './southDetail';
import { MX, SIDES } from './fine_kit';

const ink=0x20232b,iron=0x373844,black=0x141620,brass=0xb37b3a,gold=0xe7b357;
const red=0x9a2928,wine=0x561f2b,white=0xe0d8bf,steel=0xa8b5bc;

// 仅在指定的衣料上换色，统一保留原有发光、骨骼与其余部件。
function dye(v: V, parts: string[], colors: Map<number,number>) {
  for (const q of v.cells.values()) if (parts.includes(q.part)) q.c=colors.get(q.c)??q.c;
}

// 黑山铁煞。黑额巾、赤结和披在一侧的灰兽皮，毛边顺臂下垂。
function tuGang(v:V) {
  dye(v,['head','scA1','scA2','scA3','scB1','scB2','scB3','hips','spine'],
    new Map([[0xe4b230,ink],[0x9c6c16,black],[0xf7d86c,iron],[0xffd84a,red],[0xf0b030,wine],[0xe8ad34,iron],[0xf2ca5f,steel]]));
  panel(v,'head',-4,60,-5,3,62,3,ink);
  panel(v,'head',-6,61,-4,-3,62,2,red);
  panel(v,'head',-8,59,-3,-6,61,1,0x281a1c);
  panel(v,'head',-9,56,-2,-7,60,2,red);
  panel(v,'head',-9,50,-3,-8,57,-1,wine);
  panel(v,'chest',6,38,-6,15,42,6,0x847869);
  panel(v,'chest',7,41,-4,12,43,5,0xb5ab94);
  panel(v,'chest',8,36,7,14,41,10,0xa09178);
  panel(v,'chest',10,33,8,12,37,10,0x736352);
  panel(v,'armL',16,38,-6,24,43,6,0x756b61);
  panel(v,'armL',16,41,-4,22,44,5,0xb1a895);
  panel(v,'armL',22,36,-4,26,40,4,0x8f8476);
  panel(v,'chest',-12,34,9,-8,39,10,ink);
  panel(v,'chest',-11,35,11,-9,38,11,brass);
  panel(v,'hips',-3,13,8,2,22,9,red);
  panel(v,'hips',-3,14,10,2,15,10,wine);
  mirror(v,'jaw',2,38,8,3,41,8,0x58403a);
}

// 西凉戟将。白色长缨压在漆盔后，双肩覆绛色将袍，肩前对扣。
function fanChou(v:V) {
  dye(v,['hat'],new Map([[0xb64e3c,white],[0x8a302b,0xc4aa86],[0x55231e,0x887666],[0x555e63,ink]]));
  panel(v,'hat',-3,60,-11,2,63,-4,white);
  panel(v,'hat',-2,51,-13,1,61,-10,0xcfc3ab);
  panel(v,'hat',-1,48,-13,0,55,-12,0x927d64);
  mirror(v,'chest',4,34,8,7,37,9,red);
  mirror(v,'chest',4,35,10,6,36,10,gold);
  mirror(v,'chest',5,35,10,5,35,10,wine);
  panel(v,'chest',-3,36,8,2,38,9,wine);
  for(const [side,s] of SIDES) {
    const [a,b]=MX(s,9,16),part='sh'+side;
    panel(v,part,a,36,-5,b,39,5,red);
    panel(v,part,a+1,39,-3,b-1,40,3,0xbd4831);
    panel(v,part,a,36,5,b,36,5,wine);
    panel(v,part,a,35,5,b,35,5,brass);
  }
  panel(v,'hips',-2,12,8,1,23,9,red);
  panel(v,'hips',-2,12,9,1,13,9,brass);
  mirror(v,'cape',2,15,-12,4,32,-10,red);
}

// 陷阵铁骑。墨青鞍毯、赭色织边，马首与骑者头顶同色的巾束。
function weiXu(v:V) {
  const blue=0x284454, sky=0x587785;
  dye(v,['hat','cape'],new Map([[0x8a302b,blue],[0xb64e3c,sky],[0x55231e,0x20303d],[0xaf4330,sky]]));
  panel(v,'hat',-4,70,-4,3,72,4,blue);
  panel(v,'hat',-3,72,-2,2,73,3,sky);
  panel(v,'chest',-7,50,8,-4,54,9,blue);
  panel(v,'chest',-6,51,10,-5,53,10,gold);
  panel(v,'horseHead',-3,46,19,2,48,23,blue);
  panel(v,'horseHead',-2,48,19,1,52,21,sky);
  panel(v,'horseHead',-1,50,18,0,53,20,white);
  for (const [side,s] of SIDES) {
    const [a,b]=MX(s,10,11);
    panel(v,'horse',a,22,-17,b,34,-6,blue);
    panel(v,'horse',a,22,7,b,34,16,blue);
    panel(v,'horse',a,22,-17,b,23,-6,brass);
    panel(v,'horse',a,22,7,b,23,16,brass);
    panel(v,'horse',a,29,-15,b,32,-9,sky);
    panel(v,'horse',a,25,10,b,33,12,sky);
    const [l,r]=MX(s,9,15);
    panel(v,'sh'+side,l,53,2,r,55,9,blue);
    panel(v,'sh'+side,l+1,55,4,r-1,56,8,sky);
  }
}

// 影阁魁首。银灰领羽向后披展，左短右长的外披跟着原披风骨。
function moYa(v:V) {
  const night=0x272135, wing=0x443555, ice=0xb3cfde;
  panel(v,'head',-4,50,-6,3,52,1,night);
  panel(v,'head',-3,52,-8,2,53,-3,wing);
  panel(v,'head',-2,53,-10,1,54,-6,ink);
  panel(v,'head',-1,54,-11,0,55,-8,steel);
  mirror(v,'chest',3,34,-3,6,37,4,wing);
  mirror(v,'chest',3,36,2,5,37,5,ice);
  panel(v,'chest',-4,32,4,-1,35,5,night);
  panel(v,'chest',-3,33,6,-2,34,6,steel);
  panel(v,'armL',9,34,-5,13,37,3,night);
  panel(v,'armL',10,37,-6,12,38,2,wing);
  for(const [x,w,y,z] of [[3,5,9,-7],[6,9,12,-8],[10,12,17,-9],[13,14,20,-10]]){
    panel(v,'cape',x,y,z,w,32-(x>9?4:0),z+1,night);
    panel(v,'cape',x,y,z,w,y+2,z,wing);
    panel(v,'cape',x,y+3,z,x,27,z,0x514360);
  }
  panel(v,'cape',4,25,-8,9,30,-5,wing);
}

// 蔡中。青铜盔檐、海蓝帔领、前后双层衣甲。
function caiZhong(v:V) {
  const sea=0x23434c, pale=0x638b87, bronze=0xa18453;
  dye(v,['hat','head'],new Map([[0xa83a2c,pale],[0x8a2a22,sea],[0xc44838,steel],[0x5a5a64,0x34404a]]));
  mirror(v,'hat',6,48,-4,8,52,4,sea);
  mirror(v,'hat',6,48,-4,8,49,4,bronze);
  mirror(v,'hat',7,52,-6,9,54,0,pale);
  panel(v,'chest',-6,35,7,5,38,8,sea);
  panel(v,'chest',-4,36,9,3,37,9,pale);
  panel(v,'chest',-2,34,9,1,36,9,bronze);
  panel(v,'chest',-1,35,9,0,35,9,ink);
  for(const [side,s] of SIDES){
    const [a,b]=MX(s,2,7);
    panel(v,'leg'+side,a,9,7,b,17,8,sea);
    panel(v,'leg'+side,a,10,8,b,11,8,bronze);
    panel(v,'leg'+side,a+1,12,8,b-2,17,8,pale);
    const [l,r]=MX(s,10,15);
    panel(v,'arm'+side,l,34,4,r,37,5,sea);
    panel(v,'arm'+side,l,35,5,r,35,5,bronze);
  }
  mirror(v,'cape',1,14,-9,5,33,-8,sea);
}

// 司空校尉。玄衣朱里，冠后双尾，肩上翻起的象牙白襟。
function xiaoWei(v:V) {
  dye(v,['cape','hips','spine','chest','armL','armR'],new Map([[0x5a5a64,ink],[0x6e2024,red],[0x4c1618,wine]]));
  mirror(v,'head',4,61,-8,5,65,-3,red);
  mirror(v,'head',4,54,-10,5,62,-8,wine);
  mirror(v,'head',4,54,-10,5,55,-8,brass);
  mirror(v,'chest',3,34,7,7,37,8,white);
  mirror(v,'chest',5,37,-5,7,38,7,white);
  mirror(v,'chest',4,32,8,6,34,8,red);
  panel(v,'chest',-2,32,8,1,35,8,brass);
  panel(v,'chest',-1,33,9,0,34,9,red);
  panel(v,'hips',-3,14,7,2,20,8,ink);
  panel(v,'hips',-2,11,7,1,14,8,red);
  panel(v,'hips',-2,12,8,1,12,8,brass);
  mirror(v,'cape',3,13,-9,5,30,-8,red);
}

const styles = new Map<string,[string,(v:V)=>void]>([
  ['pb_heishan',['屠刚',tuGang]], ['pb_feixiong',['樊稠',fanChou]], ['pb_xianzhen',['魏续',weiXu]],
  ['pb_yingge',['墨鸦',moYa]], ['pb_tiebi',['蔡中',caiZhong]], ['pb_daowei',['司空校尉',xiaoWei]],
]);
const cache=new Map<string,ModelDef>();

// 模板按定义对象而不是按 ID 缓存，沿用 ID 可以保留原有动画和表情。
export function guardianLook(kind:string,model:string):ModelDef {
  const style=styles.get(kind);
  if(!style) return modelDef(model);
  const previous=cache.get(kind);
  if(previous && previous.id===model) return previous;
  const base=modelDef(model), [name,dress]=style;
  const next:ModelDef={...base,name,group:'首领',build(){
    const v=base.build();
    dress(v);
    return v;
  }};
  cache.set(kind,next);
  return next;
}
