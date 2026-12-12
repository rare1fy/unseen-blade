import { describe, expect, it } from 'vitest';
import { FINE_HAT } from '../src/present/act/heroineFine';
import { HJ_DEFS, buildShiLei } from '../src/present/act/foes/hj_models';
import { sculptTravel } from '../src/present/act/liuBaiTravel';
import { sculptReed } from '../src/present/act/liuBaiReed';
import { sculptCinema } from '../src/present/act/liuBaiCinema';
import { ROSTER } from '../src/present/bestiary/models';
import { castPages } from '../src/castGroups';
import { BattleActor } from '../src/present/bestiary/battle';
import { prepareActorFaceModel } from '../src/present/look/actorFace';
import '../src/present/act/foes/generals_pose';
import '../src/present/act/foes/hj_poses';
import type { VoxChar } from '../src/present/look/voxkit';

function snapshot(v: VoxChar, parts: string[], colors = true) {
  return [...v.cells.values()].filter(c => parts.includes(c.part))
    .map(c => [c.part, c.x, c.y, c.z, colors ? c.c : ''].join('/')).sort();
}
function checkRig(v: VoxChar) {
  const parts = new Set([...v.cells.values()].map(c => c.part));
  expect([...parts].filter(p => !v.bonesAbs.has(p))).toEqual([]);
  expect(Math.min(...[...v.cells.values()].map(c => c.y))).toBe(0);
}
describe('人物试装', () => {
  const base = FINE_HAT;
  const pages = castPages();
  const original = base.build();
  const pairs=pages.filter(p=>p.study==='pair');
  it('精雕五人使用游戏定义，保留上一版各自的面孔、手部和骨架',()=>{
    expect(pairs.map(p=>p.line[1].id)).toEqual(['gen_lubu','gen_zhaoyun','hj_boss','nr2_boss','gen_huatuo']);
    expect(pages.find(p=>p.study==='five')?.line).toEqual(pairs.map(p=>p.line[1]));
    for(const {line:[old,live]} of pairs) {
      expect(ROSTER.find(d=>d.id===live.id)).toBe(live);
      expect(old.previousLook).toBe(true);
      expect(live.previousLook).toBeUndefined();
      const before=old.build(), now=live.build();
      expect(now.bonesAbs).toEqual(before.bonesAbs);
      expect(snapshot(now,['handR'])).toEqual(snapshot(before,['handR']));
      // The new jade flask hides fewer fingers. Compare every exposed cell
      // in both directions, excluding only the old and new flask's footprint.
      for (const [src,dst] of [[before,now],[now,before]]) {
        for (const c of src.cells.values()) {
          if(c.part!=='handL')continue;
          const at=dst.get(c.x,c.y,c.z);
          if(live.id==='gen_huatuo' && at?.part==='offhand')continue;
          expect([at?.part,at?.c],live.id).toEqual(['handL',c.c]);
        }
      }
      expect(snapshot(now,['chest'])).not.toEqual(snapshot(before,['chest']));
      expect(prepareActorFaceModel(before,old.id,old.previousLook)?.principal).toBeUndefined();
      expect(prepareActorFaceModel(now,live.id)?.principal).toBeTruthy();
    }
  });
  it('精雕待机改变身姿，定格时不累积姿势，进入动作时退出待机',()=>{
    for (const {line:[old,live]} of pairs) {
      const x=new BattleActor(old), y=new BattleActor(live);
      try {
        for(const a of [x,y]){a.t=3.8;a.update(0);}
        expect(x.bones.spine.rotation.x).not.toBeCloseTo(y.bones.spine.rotation.x,3);
        const elbow=y.bones.foreR.rotation.x;
        y.update(0);
        expect(y.bones.foreR.rotation.x).toBeCloseTo(elbow,5);
        if(live.id==='gen_huatuo'){
          const face=y.bonePos('head');
          const hand=y.bonePos('handR',0,-.075,0);
          expect(hand.distanceTo(face)).toBeLessThan(.55);
          y.t=6.8;y.update(0);
          expect(Math.abs(y.bones.foreR.rotation.x-elbow)).toBeGreaterThan(1);
        }
        for(const a of [x,y]){a.t=7.1;a.roar();a.update(.1);}
        expect(y.bones.spine.rotation.x).toBeCloseTo(x.bones.spine.rotation.x,5);
      }finally{x.dispose();y.dispose();}
    }
  });
  it('图鉴调用实装的刘白皮肤，守关人各有自己的造型，兵种没有遗漏',()=>{
    const all=pages.flatMap(page=>page.line);
    const ids=new Set(all.map(d=>d.id));
    const combat=ROSTER.filter(d=>/^(hj|ly|xp|wl|cx|nr\d?|gen|npc)_/.test(d.id));
    expect(combat.filter(d=>!ids.has(d.id)).map(d=>d.id)).toEqual([]);
    expect(pages[0].line.map(d=>d.id)).toEqual(['fine_hat','fine_travel','fine_reed','fine_cinema']);
    for(const [i,edit] of [sculptTravel,sculptReed,sculptCinema].entries()){
      const check=base.build();edit(check);
      const game=pages[0].line[i+1].build();
      expect([...check.cells.values()]).toEqual([...game.cells.values()]);
    }
    for (const chief of [...pages[6].line,...pages[7].line]){
      const common=ROSTER.find(d=>d.id===chief.id)!;
      expect(common).not.toBe(chief);
      const before=common.build(),after=chief.build();
      expect(after.bonesAbs).toEqual(before.bonesAbs);
      expect(after.cells.size).not.toEqual(before.cells.size);
    }
  });
  for (const edit of [sculptTravel, sculptReed, sculptCinema]) {
    it(edit.name + ' 保留手调脸、竹笠缺口、宽度与接地面', () => {
      const v = base.build();
      edit(v);
      const face = ['head', 'jaw', 'bfA1', 'bfB1'];
      expect(snapshot(v, face)).toEqual(snapshot(original, face));
      expect(snapshot(v, ['hat'], false)).toEqual(snapshot(original, ['hat'], false));
      expect(snapshot(v, ['chest'])).not.toEqual(snapshot(original, ['chest']));
      checkRig(v);
    });
  }
  it('石雷保留原关节、手部轴心与接地面', () => {
    const v = HJ_DEFS.boss.build();
    const old = buildShiLei(true);
    const joints = [...old.bonesAbs.keys()];
    expect(snapshot(v, ['chest'])).not.toEqual(snapshot(old,['chest']));
    for (const name of joints) expect(v.bonesAbs.get(name)).toEqual(old.bonesAbs.get(name));
    expect([...v.bonesAbs.keys()]).toEqual(joints);
    checkRig(v);
  });
});
