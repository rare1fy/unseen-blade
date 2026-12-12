import { ROSTER, type ModelDef } from './present/bestiary/models';
import { installVoxEdits } from './present/bestiary/voxEdit';
import { HJ_DEFS, buildShiLei } from './present/act/foes/hj_models';
import { guardianLook } from './present/act/foes/guardianDetail';
import { previousGeneral } from './present/act/foes/generals_models';
import { previousHuaTuo, previousYinDu } from './present/act/foes/north_models';
import './present/act/blind2';
import './present/act/foes/ly_models';
import './present/act/foes/xp_models';
import './present/act/foes/r45_models';
import './present/act/hideout_people';
import './present/act/hanshan_people';

export interface CastPage { title:string; line:ModelDef[]; names:string[]; study?:'pair'|'five' }
export function castPages():CastPage[] {
  if(!installVoxEdits().includes('fine_hat')) throw Error('缺少手调斗笠');
  const rows:CastPage[]=[];
  const page=(title:string,ids:string|ModelDef[],names?:string[])=>{
    const line=typeof ids==='string'?ids.split(' ').map(id=>{
      const def=ROSTER.find(d=>d.id===id);
      if(!def)throw Error('未载入 '+id);
      return def;
    }):ids;
    rows.push({title,line,names:names??line.map(d=>d.name.split(' · ').pop()!)});
  };
  page('刘白 · 宽笠','fine_hat fine_travel fine_reed fine_cinema',['沧桑暗笠','行旅短披','清冷侠客','风中长氅']);
  page('石雷 · 对照',[{...HJ_DEFS.boss,id:'hj_boss_old',build:()=>buildShiLei(true)},HJ_DEFS.boss],['黄巾渠帅','赤须雷符']);
  page('南线 · 仇人','ly_boss xp_boss wl_boss cx_boss',['阎虎','封寒','周默','崔玄']);
  page('北道 · 首领','nr1_boss nr2_boss nr3_boss nr4_boss');
  page('名将 · 一','gen_zhaoyun gen_lubu gen_xiahoudun');
  page('名将 · 二','gen_luxun gen_huatuo gen_zhangliao');
  page('镇守 · 一',[guardianLook('pb_heishan','hj_brute_e'),guardianLook('pb_feixiong','ly_halberd_e'),guardianLook('pb_xianzhen','ly_rider_e')],['屠刚','樊稠','魏续']);
  page('镇守 · 二',[guardianLook('pb_yingge','xp_assassin_e'),guardianLook('pb_tiebi','wl_shield_e'),guardianLook('pb_daowei','cx_guard_e')],['墨鸦','蔡中','司空校尉']);
  page('断碑古窑','npc_duwu npc_sunao npc_fengtiebi');
  page('据点与行商','npc_luzhao npc_huanyue npc_merchant npc_donkey');
  page('寒山坞 · 文家','wen_father wen_smith wen_elder wen_guard');
  page('寒山坞 · 雪夜','child_wenjiao child_wenjiao_white killer_cloak killer_big',['文皎','白发文皎','斗篷凶徒','七年前的石雷']);
  page('刘白 · 行头','fine_white fine_snow fine_obsidian fine_crimson',['残锋素发','雪夜白蓑','玄铁短氅','朱缨赤客']);
  page('刘白 · 旧款','fine_hat_classic fine_white_classic',['竹笠青衫','素发蓝袍']);
  for(const [prefix,area] of Object.entries({hj:'黄巾',ly:'西凉',xp:'下邳',wl:'水寨',cx:'崔府',nr:'北道'})) {
    const line=ROSTER.filter(d=>d.id.startsWith(prefix+'_')&&!d.id.startsWith('nr_captive_')&&d.group!=='首领'&&!d.id.endsWith('_boss'));
    for(let i=0;i<line.length;i+=4) page(area+' · 兵将 '+(i/4+1),line.slice(i,i+4));
  }
  page('北道 · 被俘民夫','nr_captive_a nr_captive_b nr_captive_c');
  const revisions: [string,string,ModelDef['build']][]=[
    ['gen_lubu','吕布',()=>previousGeneral('gen_lubu')],
    ['gen_zhaoyun','赵云',()=>previousGeneral('gen_zhaoyun')],
    ['hj_boss','石雷',()=>buildShiLei(false,true)],
    ['nr2_boss','殷毒',previousYinDu],
    ['gen_huatuo','华佗',previousHuaTuo],
  ];
  const five=revisions.map(([id])=>ROSTER.find(d=>d.id===id)!);
  rows.push({title:'精雕 · 五人同台',line:five,names:revisions.map(row=>row[1]),study:'five'});
  revisions.forEach(([,name,build],i)=>{
    const live=five[i];
    rows.push({title:'精雕 · '+name,line:[{...live,previousLook:true,build},live],
      names:[name+' · 上一版',name+' · 精雕'],study:'pair'});
  });
  return rows;
}
