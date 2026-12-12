// Web-only gallery. Reuses game definitions and never changes the selected outfit.
import * as T from 'three';
import { initPlatform } from './platform';
import { scene, V3 } from './present/engine/world';
import { clock } from './present/engine/clock';
import { OPT } from './present/engine/perfOpts';
import { BattleActor } from './present/bestiary/battle';
import { poseCaptiveCrouch, poseCaptiveFlee } from './present/act/captivePose';
import { Rehearsal } from './castPlayback';
import { castPages } from './castGroups';
import './present/act/foes/generals_pose';
import './present/act/foes/hj_poses';
import { motionOf } from './present/act/ninjaAct';
import { ACTOR_CEL_LIGHT } from './present/look/actorFace';
initPlatform();
OPT.batch=false;
OPT.poseLod=false;
const pages=castPages();
const $=(id:string)=>document.getElementById(id)!;
const wrap=$('scene'), canvas=wrap.querySelector('canvas')!;
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const cam=new T.OrthographicCamera(-1,1,1,-1,0.1,90);
ACTOR_CEL_LIGHT.value.set(-.52,.76,.56).normalize();
const sun=new T.DirectionalLight(0xfff1d9,2.5);
sun.position.set(-1.8,8,2.3);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-7,right:7,top:5,bottom:-5,near:.1,far:25});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048,1536);sun.shadow.bias=-.0003;
const floor=new T.Mesh(new T.PlaneGeometry(70,70),new T.ShadowMaterial({opacity:.14,color:0x3e2917}));
floor.receiveShadow=true;floor.rotation.x=-Math.PI/2;floor.position.y=-.007;
scene.add(floor,sun,new T.HemisphereLight(0xfff3db,0xafafa7,1.75));
const disc=document.createElement('canvas');disc.width=disc.height=128;
const ctx=disc.getContext('2d')!,fade=ctx.createRadialGradient(64,64,1,64,64,64);
fade.addColorStop(0,'#2f1c0de0');fade.addColorStop(.48,'#35250e77');fade.addColorStop(1,'#39291300');
ctx.fillStyle=fade;ctx.fillRect(0,0,128,128);
const shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(disc),transparent:true,depthWrite:false,opacity:.46});
const plane=new T.PlaneGeometry(1,1);
function loadPage(page:number){
  return pages[page].line.map(d=>{
  const a=new BattleActor(d);a.t=3.8;
  if (d.id==='npc_huanyue') Object.assign(a,{stand:true});
  a.meshes.forEach(m=>{m.castShadow=!Array.isArray(m.material)&&!m.material.transparent;});
  const shadow=new T.Mesh(plane,shade);shadow.rotation.x=-Math.PI/2;
  scene.add(shadow);
  return {a,shadow,playback:new Rehearsal(a)};
  });
}
const firstStudy=pages.findIndex(p=>p.study==='pair');
const selected=pages.findIndex(p=>p.study==='five'?location.hash==='#five':p.study==='pair'&&location.hash==='#'+p.line[1].id);
let cast=selected<0?firstStudy:selected,look=0,angle=0,movement=0,zoom=1,rotation=0,pitch=0,spin=false;
if(!location.hash||location.hash==='#action'){cast=3;movement=2;}
let actors=loadPage(cast);
const liuBai=()=>cast===0||cast===12||cast===13;
const captives=()=>pages[cast].line[0].id.startsWith('nr_captive_');
const townsfolk=()=>captives()||(cast>=8&&cast<=11);
let paused=false,slow=false,stepOnce=false,fresh=true;
function syncPlayback(){
  $('slow').setAttribute('aria-pressed',String(slow));
  $('pause').setAttribute('aria-pressed',String(paused));
  $('pause').textContent=paused?'继续':'暂停';
}
$('slow').onclick=()=>{slow=!slow;syncPlayback();};
$('pause').onclick=()=>{paused=!paused;syncPlayback();};
$('step').onclick=()=>{paused=true;stepOnce=true;syncPlayback();};
window.addEventListener('keydown',e=>{
  if(e.code!=='Space'||e.target instanceof HTMLButtonElement||e.target instanceof HTMLSelectElement)return;
  e.preventDefault();if(!e.repeat)$('pause').click();
});
const select=$('roster') as HTMLSelectElement;
pages.forEach((page,i)=>select.add(new Option(page.title,String(i))));
function go(index:number){
  for(const {a,shadow,playback} of actors){playback.reset();a.dispose();shadow.removeFromParent();}
  cast=(index+pages.length)%pages.length;look=0;movement=0;
  actors=loadPage(cast);fresh=true;paused=false;stepOnce=false;syncPlayback();resetView();ui();
}
select.onchange=()=>go(select.selectedIndex);
$('prev').onclick=()=>go(cast-1);
$('next').onclick=()=>go(cast+1);
$('silhouette').onclick=()=>{
  const mono=canvas.classList.toggle('mono');
  $('silhouette').setAttribute('aria-pressed',String(mono));
};
let columns=4,rows=1,sw=0,sh=0;
const views=()=>look===0?actors.map((_,i)=>i):[look-1];
const buttons=(id:string,names:string[],index:number,click:(i:number)=>void)=>{
  const el=$(id);
  el.replaceChildren(...names.map((name,i)=>{
    const b=document.createElement('button');b.textContent=name;
    b.setAttribute('aria-pressed',String(i===index));b.onclick=()=>click(i);return b;
  }));
};
function layout(){
  const w=wrap.clientWidth,h=wrap.clientHeight;
  if(!w||!h)return;
  if(w!==sw||h!==sh){sw=w;sh=h;renderer.setSize(w,h);}
  const ids=views(),size=ids.length;
  columns=size===5&&w/h<1.47?(w/h<.88?2:3):w/h<1.02&&size===4?2:w/h<.75&&size<=3?1:size;
  rows=Math.ceil(size/columns);
  // The same orthographic lens is used for every occupied cell, including the edge slots.
  const cw=w/columns,ch=h/rows, label=ch<285?35:60;
  const lateral=spin||angle===-1||angle===1;
  const hero=cast===0||cast===12||cast===13,stone=cast===1;
  const study=pages[cast].study;
  const tallest=Math.max(...ids.map(i=>actors[i].a.top));
  const mounted=ids.some(i=>actors[i].a.def.id.startsWith('ly_rider'));
  const envelope=hero?2.53:stone?3.85:Math.max(2.3,tallest*1.23);
  const extent=hero?(lateral&&movement===1?3.8:lateral?2.96:2.63)
    :stone?(lateral||movement?5.25:3.72)
    :lateral?(mounted?5.8:5.2):mounted?3.85:cast===2||cast===23?4.12:Math.max(2.7,tallest*1.12);
  const close=angle===5;
  // Held props exceed the upright rest bounds. Leave air above the tallest one.
  const headroom:Record<string,number>={hj_boss:3.67,gen_lubu:3.18,gen_zhaoyun:2.75,nr2_boss:2.72,gen_huatuo:2.39};
  const height=study?Math.max(tallest*1.10,...ids.map(i=>headroom[actors[i].a.def.id]??0)):envelope;
  const fit=study==='five'&&!lateral?2.84:study==='pair'&&lateral?4.35:extent;
  const moving=!hero&&!townsfolk()&&movement>=2;
  const margin=moving?(movement===4?Math.max(5,fit):Math.max(3.55,fit*1.15)):fit;
  const frame=close?Math.max(1.42,1.56*ch/cw)/zoom:Math.max((moving?1.12:1)*height*(ch/(ch-label)),margin*ch/cw)/zoom;
  const width=frame*cw/ch;
  const offset=lateral?0:hero?(angle===2?-.08:.08):cast===2||cast===23?(angle===2?.17:-.17):0;
  Object.assign(cam,{left:offset-width/2,right:offset+width/2,top:frame/2,bottom:-frame/2});
  const subject=actors[ids[0]].a.def.id;
  const faceY=subject==='hj_boss'?2.02:subject==='gen_lubu'?1.65:subject==='gen_zhaoyun'?1.58:subject==='nr2_boss'?1.75:1.54;
  const y=(close?faceY:hero?1.02:stone?1.47:study?height*.452:tallest*.51)-label*frame/(2*ch);
  cam.position.set(0,y+12*Math.sin(pitch),12*Math.cos(pitch));cam.lookAt(0,y,0);cam.updateProjectionMatrix();
  $('labels').style.gridTemplateColumns='repeat('+columns+',1fr)';
  $('labels').style.gridTemplateRows='repeat('+rows+',1fr)';
  $('labels').style.top='0';
  $('labels').classList.toggle('contrast',close||zoom>1.12);
  $('labels').style.bottom=study==='five'&&rows===1&&!close?Math.max(.025*h, (h-2*y*h/frame)*.40-label*.5)+'px':'2.5%';
  $('labels').replaceChildren(...ids.map(i=>{
    const el=document.createElement('div');el.className='label';
    const stamp=document.createElement('i'),title=document.createElement('b');
    const d=pages[cast].line[i];
    if (size===5 && columns===2 && i===4) el.style.gridColumn='1 / 3';
    if (size===5 && columns===3 && i>=3) el.style.transform='translateX(50%)';
    stamp.textContent=study==='pair'?['前','新'][i]:study==='five'?String(i+1):cast===0?['原','A','B','C'][i]:cast===1?['原','新'][i]:
      cast>=14&&!captives()?(d.group==='精英'?'精':d.id.endsWith('_b')?'异':'普'):String(i+1);
    title.textContent=pages[cast].names[i];el.append(stamp,title);return el;
  }));
}
function resetView(i=0){
  angle=i;zoom=1;spin=i===4;
  rotation=[-.16,Math.PI/2,Math.PI+.18,.34,0,-.09][i];pitch=i===3?.595:i===5?.02:.085;
}
function ui(){
  select.selectedIndex=cast;
  const hero=cast===0||cast===12||cast===13,stone=cast===1;
  const names=pages[cast].names;
  const study=pages[cast].study;
  buttons('looks',cast===0?['并排','原版','A','B','C']:study==='pair'?['并排','上一版','精雕']:stone?['并排','原版','重塑']:['并排',...names.map((_,i)=>String(i+1))],look,i=>{look=i;zoom=1;fresh=true;ui();});
  const angles=['正面','侧面','背面','俯视','转台'];
  if(study==='pair') angles.push('近景');
  buttons('angle',angles,angle,i=>{resetView(i);ui();});
  const options=hero?['站立','跑动','蓄势']:cast===10?['待机','惊觉']:
    captives()?['蜷伏','逃离','受惊']:townsfolk()?['待机','行进',cast===11?'回望':'应答']:
    ['待机','行进','出招','受击',...(actors.every(({a})=>a.foe)?['倒地']:[]),...(stone?['怒喝']:[])];
  buttons('motion',options,movement,i=>{
    movement=i;paused=false;stepOnce=false;fresh=true;syncPlayback();
    for(const {playback} of actors)playback.reset();
    ui();
  });
  $('hint').textContent=look?names[look-1]+'　·　拖动转身，双击复位':pages[cast].title+'　·　'+names.join('　/　');
  layout();
}
let last=0,poseTime=3.8;
function draw(t:number){
  const wall=last?Math.min(.05,(t-last)/1000):.016;last=t;
  const dt=stepOnce?1/60:paused?0:wall*(slow?.25:1);
  stepOnce=false;
  if(spin)rotation+=wall*.56;
  poseTime+=dt;
  clock.dt=clock.rdt=dt;clock.time+=dt;clock.rtime+=dt;clock.frame++;
  renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
  const pool=actors,ids=views();
  // Keep every member on the same clock when switching between solo and group.
  pool.forEach(({a,shadow},i)=>{
    a.root.visible=true;
    a.place(V3(),rotation);
    if(dt>0||fresh){
      a.t=poseTime-dt;
      if(liuBai()){
        const m=motionOf(a);m.run=movement===1?1:0;m.phase=clock.time*11;m.charge=movement===2?1:0;
      }else if(townsfolk()){
        pool[i].playback.people(cast===10&&movement?2:movement,dt,poseTime);
      }else if(cast===1&&movement===4){
        if(!a.act)a.roar();
      }else pool[i].playback.combat(movement,dt);
      a.update(dt);
      if(captives()){
        if(movement===1)poseCaptiveFlee(a, (poseTime*13)%(8*Math.PI), 1, i);
        else poseCaptiveCrouch(a,poseTime,i,movement===2?1:.35);
      }
    }
    a.root.visible=shadow.visible=false;
  });
  ids.forEach((i,cell)=>{
    const {a,shadow}=pool[i], x=cell%columns,y=rows-1-Math.floor(cell/columns);
    const w=sw/columns,h=sh/rows;
    const empty=rows*columns-ids.length;
    const x0=(x+(y===0?empty*.5:0))*w;
    renderer.setViewport(x0,y*h,w,h);renderer.setScissor(x0,y*h,w,h);
    a.root.visible=shadow.visible=true;
    shadow.scale.set(a.top*.58,a.top*.37,1);
    renderer.render(scene,cam);
    a.root.visible=shadow.visible=false;
  });
  renderer.setScissorTest(false);
  fresh=false;
  $('message').hidden=true;
  requestAnimationFrame(draw);
}
let drag:{x:number;y:number}|null=null;
canvas.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{
  if(!drag)return;
  spin=false;angle=-1;
  rotation+=(e.clientX-drag.x)*.012;pitch=T.MathUtils.clamp(pitch+(e.clientY-drag.y)*.006,-.06,1.26);
  drag={x:e.clientX,y:e.clientY};layout();
  $('angle').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed','false'));
};
canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.62,2.25);layout();};
canvas.ondblclick=()=>{resetView();ui();};
new ResizeObserver(layout).observe(wrap);
resetView();ui();requestAnimationFrame(draw);
