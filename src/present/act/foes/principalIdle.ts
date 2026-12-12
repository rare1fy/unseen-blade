import { rot } from '../../actors/rig';
import type { BattleActor } from '../../bestiary/battle';

// Idle accents sit on the reset posture for a single frame. No writes to the
// root, feet or locomotion targets. A named action always owns the full pose.
function ease(n:number) {
  const x=Math.max(0, Math.min(1,n));
  return x*x*(3-2*x);
}
function breath(t:number, seconds:number) {
  const phase=(t/seconds)%1;
  return 2*ease(phase<.38?phase/.38:(1-phase)/.62)-1;
}

export function posePrincipalIdle(a:BattleActor, motion:number) {
  const k=1-ease(motion);
  if(k<.001)return;
  const t=a.t,b=a.bones;
  switch(a.def.id) {
    case 'gen_lubu': {
      // Still, high chin and a raised left shoulder. The two plumes already
      // have inertia in generals_pose, so the head supplies their only input.
      const air=breath(t,3.8), look=ease((Math.sin(.84*t)-.53)/.47);
      rot(b.spine,-.049*k,-.135*k);
      rot(b.chest,(-.036-.018*air)*k,-.048*k);
      rot(b.neck,(.025-.016*air)*k,(.24-.17*look)*k);
      rot(b.head,-.048*k,.032*k);
      rot(b.shL,-.08*k,0,.055*k);
      rot(b.armL,(.06+.026*air)*k,-.08*k,.12*k);
      rot(b.foreL,-.29*k,.15*k);
      rot(b.handL,.12*k,-.09*k);
      break;
    }
    case 'gen_zhaoyun': {
      // The chest is turned away, eyes ahead. Let the left elbow settle
      // below the shoulder so the white sleeve separates from the breastplate.
      const air=breath(t,3.4);
      rot(b.spine,-.025*k,-.16*k);
      rot(b.chest,(-.036+.009*air)*k,-.085*k);
      rot(b.neck,.022*k,.23*k);
      rot(b.head,.016*k,.054*Math.sin(1.03*t)*k);
      rot(b.armL,(.59-.025*air)*k,.30*k,.12*k);
      rot(b.foreL,.52*k);
      rot(b.handL,.09*k,-.15*k);
      break;
    }
    case 'hj_boss': {
      // Carry the weight of the fur on one side and project the chest.
      const air=breath(t,3.05), snort=ease((Math.sin(t*1.32+.8)-.78)/.22);
      rot(b.spine,.102*k,.09*k);
      rot(b.chest,(.018-.044*air)*k,.046*k,-.032*k);
      rot(b.neck,(-.145+.029*air)*k,-.115*k);
      rot(b.head,(-.047-.042*snort)*k,-.036*k);
      rot(b.armL,(-.11-.056*air)*k,.08*k,(.245+.04*air)*k);
      rot(b.foreL,-.255*k,.10*k,-.12*k);
      rot(b.handL,.145*k,-.20*k);
      rot(b.jaw,(.025+.042*snort)*k);
      rot(b.cape,(.075+.035*Math.sin(1.82*t-.7))*k,-.036*k);
      break;
    }
    case 'nr2_boss': {
      // Gaze slips sideways below the brim before the shoulder follows.
      const air=breath(t,4.65);
      const glance=Math.sin(.89*t);
      rot(b.spine,(.126-.018*air)*k,-.145*k);
      rot(b.chest,(.063+.013*air)*k,(.035+.066*Math.sin(.89*t-.63))*k,.04*k);
      rot(b.neck,-.146*k,(.095+.113*glance)*k);
      rot(b.head,.018*k,.043*glance*k);
      rot(b.hat,.012*Math.sin(1.65*t-.56)*k,-.023*Math.cos(.89*t)*k);
      rot(b.armL,(-.09+.038*air)*k,.17*k,.164*k);
      rot(b.foreL,-.24*k,-.13*k);
      rot(b.offhand,(.20+.055*Math.sin(1.63*t-.6))*k,0,.042*glance*k);
      break;
    }
    case 'gen_huatuo': {
      // A slow settling of the basket and an occasional stroke down the beard.
      // The unoccupied right hand follows an arc from the hip to the chin.
      const air=breath(t,4.9), q=t%8.6;
      const reach=ease((q-2.42)/1.1)*(1-ease((q-4.83)/1.06));
      const stroke=ease((q-3.65)/1.14)*reach;
      rot(b.spine,(.131+.013*air)*k,.14*k);
      rot(b.chest,(.095-.017*air)*k,.052*k,-.042*k);
      rot(b.neck,(-.17+.032*reach)*k,-.17*k);
      rot(b.head,(-.055+.033*stroke)*k,.045*Math.sin(t*.75)*k);
      rot(b.armL,-.056*k,.05*k,.076*k);
      rot(b.foreL,-.20*k);
      rot(b.offhand,(.078+.025*air)*k);
      rot(b.shR,0,(.23+.53*reach)*k);
      rot(b.armR,(-.205-.22*reach+.11*stroke)*k,0,(.015+.12*reach)*k);
      rot(b.foreR,(-.22-1.53*reach+.26*stroke)*k);
      rot(b.handR,(-.09-.26*reach)*k,-.095*k);
      rot(b.robe1,.016*air*k);
      rot(b.robe2,.021*Math.sin(1.53*t-.35)*k);
      break;
    }
  }
}
