import type { VoxChar } from '../look/voxkit';

// B · 清冷侠客。用高腰短袍、长靴改变上下身的视觉比例，手调的五官与关节位置照旧。
export function sculptReed(v: VoxChar) {
  const ink=0x152232, blue=0x254656, sky=0x486979, pale=0xbed2d1, cream=0xe7dfca;
  const red=0xb52d24, cord=0x792321, gold=0xc89b54;
  for (const [key,c] of v.cells){
    const {x,y,z,part}=c;
    if(['chest','sashT','legL','legR','hips','spine'].includes(part)){
      v.cells.delete(key);
    }else if(part==='hat'&&y<59){
      // 沿用原笠轮廓，乌青漆竹面，赭边，缺口处以红绳收束。
      const edge=Math.hypot(x+.5,z+.5);
      c.c=y===49 ? 0x201f24 : y===50 && edge>16.5 ? 0x96643b :
        c.c===0x8e6f52 ? 0x56503e : c.c===0x281f19 ? 0x18212a :
        c.c===0x3d3027?0x242d34:0x384249;
      if(x<=-13&&z>=3&&z<=5&&y>=50&&edge>=14)c.c=red;
    }else if(part==='armL'||part==='armR')c.c=blue;
    else if(part==='foreL'||part==='foreR')c.c=ink;
    else if(part.startsWith('hrA') && c.c===0xbab4ae)c.c=0x9ca8b2;
  }
  // 窄立领，交襟折过胸口，叠到右胁。两侧袖山与上臂一起运动。
  v.part('chest').box(-5,32,-3,4,36,2,blue).box(-4,32,3,3,36,3,blue)
    .box(-4,37,-2,3,37,2,ink).box(-3,38,-3,2,39,-2,sky)
    .box(-3,38,-1,-3,39,1,cream).box(2,38,-1,2,39,1,cream)
    .box(-3,36,2,2,37,3,cream).box(-1,36,3,0,37,3,ink)
    .box(-5,35,3,-2,36,3,pale).box(-3,34,3,0,35,3,pale)
    .box(1,35,3,4,36,3,sky).box(-1,33,3,2,34,3,sky)
    .box(-3,32,3,0,32,3,sky).box(-5,32,3,-4,33,3,ink)
    .box(1,36,4,3,37,4,cream).box(0,34,4,1,35,4,pale)
    .box(-2,33,4,0,34,4,pale).box(-4,32,4,-2,33,4,0x8ca8ac);
  for(const l of [true,false]){
    const side=l?'L':'R',x=l?5:-9;
    v.part('arm'+side).box(x,30,-2,x+3,35,1,blue)
      .box(x,34,1,x+3,35,1,sky).box(x,30,-2,x+3,30,1,ink);
    v.part('chest').box(l?3:-8,36,-2,l?7:-4,36,1,blue)
      .box(l?3:-7,37,-2,l?6:-4,37,1,sky);
    v.part('sh'+side).box(x,35,-2,x+3,36,2,l?blue:pale)
      .box(x+1,37,-1,x+2,37,1,l?sky:cream);
    const xw=l?6:-9;
    v.part('fore'+side).box(xw,22,-2,xw+2,26,0,ink)
      .box(xw,26,-2,xw+2,26,0,0x766047).box(xw,22,-2,xw+2,22,0,sky)
      .set(l?8:-9,26,-1,gold);
    const leg=l?'legL':'legR',x0=l?2:-6;
    v.part(leg).box(x0,12,-2,x0+3,21,1,ink).box(x0,12,-2,x0+3,13,1,0x202331);
    const lo=l?0:-6,hi=l?5:-1;
    v.box(lo,18,-3,hi,20,3,blue).box(lo,17,-3,hi,17,3,0x192e3e);
    const xo=l?6:-7;
    v.box(xo,16,-3,xo,19,1,sky).box(xo,14,-3,xo,15,0,blue);
    const end=l?16:14;
    v.box(lo,end,-3,hi,16,-2,ink).box(lo,end,-3,hi,end,-3,sky);
    if(!l) v.box(-5,15,3,-1,16,3,blue).box(-5,15,3,-1,15,3,sky);
    else v.box(1,14,3,5,18,3,blue).box(2,13,3,5,14,3,sky)
      .box(5,14,2,6,18,2,blue).box(5,12,1,6,14,1,ink);
    const fold=l?4:-5;
    v.box(fold,16,3,fold,19,3,0x1a3648).box(fold,15,-4,fold,19,-4,sky);
    // 靴面高至膝下，暗蓝皮革配旧铜束带，保持足底原接地面。
    v.part('shin'+side).box(x0,4,-2,x0+3,9,1,0x222b36)
      .box(x0,10,-2,x0+3,10,1,0x72583e).set(l?5:-6,10,0,gold)
      .box(x0,5,1,x0+3,5,1,0x474040).box(x0+1,6,1,x0+2,9,1,0x35414a);
    v.part('foot'+side).box(x0,0,-2,x0+3,0,5,0x211d21)
      .box(x0,1,-2,x0+3,3,2,0x202832).box(x0,1,3,x0+3,1,5,0x2d3438)
      .box(x0,2,3,x0+3,2,4,0x414b50).box(x0+1,2,4,x0+2,2,4,0x927556);
  }
  v.part('spine').box(-4,29,-3,3,31,3,blue).box(-4,30,3,-3,31,3,sky);
  // 腰带、铜扣与裙腰共用髋骨，腰身转动时也不会露出蓝色的关节补面。
  v.part('hips').box(-5,26,-3,4,28,3,red)
    .box(-5,27,3,4,27,3,cord).box(-5,28,3,4,28,3,0xdc4630)
    .box(-5,26,4,4,28,4,red).box(-5,28,4,4,28,4,0xd4402f)
    .box(-4,26,5,-2,28,5,gold).set(-3,27,5,ink);
  v.part('hips').box(-5,21,-3,4,25,3,blue).box(-6,20,-3,5,22,3,blue)
    .box(-5,24,3,4,25,3,ink).box(-5,21,3,-4,23,3,sky)
    .box(-5,24,4,4,25,4,ink).box(3,22,3,4,23,3,0x1a3648);
  // 月白单肩巾，后幅留白衬托红色长绦。
  v.part('chest').box(-6,34,3,-4,36,3,pale).box(-5,33,3,-4,33,3,0x899da0)
    .box(-6,35,-3,-4,36,-2,pale).box(-5,37,-2,-3,37,2,cream)
    .box(-6,33,-4,-1,36,-4,pale).box(-6,32,-4,-4,32,-4,sky)
    .box(2,34,4,3,35,4,gold).set(2,35,4,0xf0d792);
  v.bonesAbs.get('sashT')!.p.set(-2,25,5);
  v.part('sashT').box(-3,16,5,-2,25,5,red).box(-3,16,5,-3,20,5,cord);
  for(let y=7;y<=25;y++){
    const p=y>=21?'hipSlv1':y>=17?'hipSlv2':'hipSlv3';
    v.part(p).box(-6,y,-6,-4,y,-6,y===9?gold:red).set(-6,y,-6,cord);
  }
  v.part('hips').box(-6,23,-5,-4,25,-4,cord);
}
