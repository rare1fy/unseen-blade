// Offline gallery only. All motions pass through the same actions, pose hooks and
// accessory solvers as gameplay. No AI, collision, game clock speed or save edits.
import { movesOf } from './present/act/animCatalog';
import { Action } from './present/actors/rig';
import type { BattleActor } from './present/bestiary/battle';
import { ACTIVE_TALK } from './present/look/actorFace';
import { childPose, fatherPose, killerPose } from './present/act/hanshan_people';
import './present/act/foes/r45_pose';

type Move = readonly [name:string, duration:number, contact:number, technique?:string];
const moves:Record<string,Move[]> = {
  gen_zhaoyun: [['attack',.72,.48,'flurry'],['attack',.64,.48,'dragonDive'],['attack',.56,.48,'thrust']],
  gen_lubu: [['attack',1.17,.55,'sweep'],['attack',1.58,.61,'slam'],['attack',1.35,.5,'whirl']],
  gen_xiahoudun: [['attack',1.15,.55,'cleave'],['attack',.98,.5,'upSlash']],
  gen_luxun: [['cast',.92,.48,'fireWave'],['salute',1.1,.5]],
  gen_huatuo: [['cast',1.8,.62],['talk',1.5,.5]],
  gen_zhangliao: [['attack',1.14,.54,'sweep'],['salute',1.1,.5]],
};
function actionFor(a:BattleActor, n:number) {
  const id=a.def.id.replace(/_old$/, '');
  const list=moves[id];
  if(list) {
    const [name,duration,at,atk]=list[n%list.length];
    return new Action(name,duration,at,{atk,dist:.4});
  }
  const cycle=movesOf(id);
  const m=cycle[n%cycle.length];
  return new Action(m.name,m.dur,m.at,{atk:m.atk||undefined,dist:m.atk==='lunge'?0:.6});
}
export class Rehearsal {
  private round=0;
  private wait=0;
  private step=0;
  constructor(readonly actor:BattleActor){}
  reset() {
    this.actor.act?.cancel();
    this.actor.revive();
    this.actor.setRunning(false,0);
    this.round=this.wait=this.step=0;
    this.actor.flash=0;
    ACTIVE_TALK.who='';ACTIVE_TALK.typing=false;
  }
  combat(mode:number,dt:number) {
    const a=this.actor;
    a.setRunning(mode===1,mode===1?(a.def.kind==='quad'?3.4:2.35):0);
    if(mode<2 || a.act) return;
    this.wait-=dt;
    if(this.wait>0)return;
    if(mode===2)a.play(actionFor(a,this.round));
    if(mode===3)a.hurt(.82,this.round%2?-.92:.92);
    if(mode===4){
      if(a.dead){a.revive();this.wait=.55;return;}
      a.fall(a.yaw+(this.round%2?-.65:.65));
    }
    this.wait=mode===3?.86:.62;
    this.round++;
  }
  people(mode:number,dt:number,time:number) {
    const a=this.actor, id=a.def.id;
    const walking=mode===1, reacting=mode===2, w=(1-Math.cos(time*2.4))*.5;
    this.step+=dt*6.4;
    if(id.startsWith('npc_')) {
      Object.assign(a,{walkPh:walking?this.step:undefined,walkW:walking?1:0,field:walking,stand:walking||id==='npc_huanyue'});
      ACTIVE_TALK.who=reacting?id.slice(4):'';
      ACTIVE_TALK.typing=reacting;
    } else if(id.startsWith('child_')){
      Object.assign(childPose(a),{walk:walking?1.03:0,crouch:reacting?.75:0,peek:reacting?w:0,look:reacting?.8-w:0});
    } else if(id.startsWith('killer_')){
      Object.assign(killerPose(a),{walk:walking?1.6:0,look:reacting?w:0,down:reacting?w*.8:0,reach:reacting?w:0});
    } else if(id.startsWith('wen_')){
      fatherPose(a).flinch=reacting?w:0;
    }
  }
}
