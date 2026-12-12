// Each fight teaches one threat, combines it, then asks for a clean elite fight.
// Reference encounters for previews, migration and solo boss staging. The live route rolls in run.ts.
import { MAP_BY_ID } from '../asm/roomMaps';
import type { EKind } from './enemy';
import type { RouteId } from './regionDef';
import type { RoomPlan } from './run';

type Foe = EKind | `${EKind}*`;
type Encounter = [map: string, ...waves: Foe[][]];
interface Chapter {
  opening: Encounter;
  second: Encounter;
  third: Encounter;
  elite: Encounter;
  camp: string;
  boss: Encounter;
  lateRest?: boolean;
}

const south: Chapter[] = [
  {
    opening: ['crossroads', ['hj_mob', 'hj_blade'], ['hj_blade', 'hj_archer', 'hj_mob']],
    second: ['courtyards', ['hj_sickle', 'hj_mob'], ['hj_archer', 'hj_blade'], ['hj_brute', 'hj_mob']],
    camp: 'yard_1',
    third: ['threshing', ['hj_hound', 'hj_blade', 'hj_mob'], ['hj_brute', 'hj_taoist', 'hj_blade']],
    elite: ['hj_mill', ['hj_archer', 'hj_sickle', 'hj_mob'], ['hj_blade*', 'hj_archer', 'hj_hound']],
    boss: ['hj_boss_temple', ['hj_boss']],
  },
  {
    opening: ['bronze_street', ['ly_looter', 'ly_halberd'], ['ly_shield', 'ly_looter', 'ly_xbow']],
    second: ['ly_kiln', ['ly_torch', 'ly_looter', 'ly_halberd'], ['ly_shield', 'ly_torch', 'ly_looter']],
    // Lu Zhao enters after the third fight. Keep the second roadside meal separate.
    third: ['fallen_hall', ['ly_rider', 'ly_looter'], ['ly_rider', 'ly_halberd', 'ly_xbow', 'ly_looter']],
    lateRest: true, camp: 'yard_2',
    elite: ['palace_road', ['ly_shield', 'ly_halberd', 'ly_xbow'], ['ly_rider*', 'ly_torch', 'ly_looter']],
    boss: ['mint', ['ly_boss']],
  },
  {
    opening: ['xp_ferry', ['xp_diver', 'xp_conscript', 'xp_conscript'], ['xp_needle', 'xp_diver', 'xp_conscript']],
    second: ['islands', ['xp_chain', 'xp_conscript', 'xp_conscript'], ['xp_chain', 'xp_needle', 'xp_diver']],
    camp: 'yard_3',
    third: ['xp_sluice', ['xp_diver', 'xp_frost', 'xp_conscript'], ['xp_chain', 'xp_assassin', 'xp_conscript', 'xp_frost']],
    elite: ['xp_barbican', ['xp_chain', 'xp_needle', 'xp_diver'], ['xp_assassin*', 'xp_frost', 'xp_conscript']],
    boss: ['baimen', ['xp_boss']],
  },
  {
    opening: ['wl_jetty', ['wl_shield', 'wl_spear', 'wl_spear'], ['wl_chain', 'wl_xbow', 'wl_spear']],
    second: ['wl_chains', ['wl_diver', 'wl_spear', 'wl_spear'], ['wl_diver', 'wl_shield', 'wl_chain', 'wl_xbow']],
    camp: 'yard_4',
    third: ['wl_fireship', ['wl_oil', 'wl_chain', 'wl_spear'], ['wl_oil', 'wl_shield', 'wl_xbow', 'wl_diver']],
    elite: ['wl_drumcamp', ['wl_shield', 'wl_spear', 'wl_xbow'], ['wl_chain*', 'wl_spear', 'wl_oil', 'wl_diver']],
    boss: ['wl_flagship', ['wl_boss']],
  },
  {
    opening: ['cx_study', ['cx_club', 'cx_sword', 'cx_club'], ['cx_guard', 'cx_sword', 'cx_zhu']],
    second: ['cx_bamboo', ['cx_shade', 'cx_sword', 'cx_club'], ['cx_guard', 'cx_shade', 'cx_club', 'cx_zhu']],
    camp: 'yard_5', lateRest: true,
    third: ['cx_archive', ['cx_shade', 'cx_zhu', 'cx_sword'], ['cx_guard', 'cx_sword', 'cx_club', 'cx_shade']],
    elite: ['cx_vault_wing', ['cx_sword*', 'cx_club', 'cx_club'], ['cx_guard*', 'cx_zhu', 'cx_sword', 'cx_shade']],
    boss: ['cx_hall', ['cx_boss']],
  },
];

// 伏墙从后续波次取兵。三个近战分守两处墙，吊桥则让首名近战守在绳桩所在岸。
const north: Chapter[] = [
  {
    // 先学绕车避索，再听墙后脚步；过桥后进栅营，把对付押差和套索的动作串起来。
    opening: ['nr1_cartway', ['nr_jailer', 'nr_jailer'], ['nr_lasso', 'nr_jailer', 'nr_jailer']],
    second: ['nr1_reed_lane', ['nr_jailer', 'nr_lasso', 'nr_lasso'], ['nr_jailer', 'nr_jailer', 'nr_jailer']],
    camp: 'nr1_calm',
    third: ['nr1_rope_crossing', ['nr_jailer', 'nr_lasso', 'nr_jailer'], ['nr_jailer*', 'nr_lasso', 'nr_jailer']],
    // 末波从双叉夹击换为双索错拍，侧闪第一道后仍须看住另一侧。
    elite: ['nr1_stockade', ['nr_jailer', 'nr_jailer', 'nr_lasso'], ['nr_lasso*', 'nr_jailer', 'nr_lasso']],
    boss: ['nr1_boss_yard', ['nr1_boss']],
  },
  {
    // 让第一团毒雾只占一条堤。药臼坪留两个伏口，退毒渠可绕后，最后在长堤上留退路。
    opening: ['nr2_herb_banks', ['nr_potter', 'nr_blowdart'], ['nr_potter', 'nr_potter', 'nr_blowdart']],
    second: ['nr2_mortar', ['nr_blowdart', 'nr_potter', 'nr_blowdart'], ['nr_potter', 'nr_potter', 'nr_potter']],
    camp: 'nr2_calm',
    third: ['nr2_drain', ['nr_potter', 'nr_blowdart', 'nr_blowdart'], ['nr_potter*', 'nr_blowdart', 'nr_potter']],
    elite: ['nr2_alchemy_terrace', ['nr_potter', 'nr_potter', 'nr_blowdart'], ['nr_blowdart*', 'nr_potter', 'nr_blowdart']],
    boss: ['nr2_boss_kiln', ['nr2_boss']],
  },
  {
    // 前院单练躲重戟，后院加入刀卫。再借油坛、壕沟分割队形，终场从两侧合围。
    opening: ['nr3_iron_gate', ['nr_halberd', 'nr_halberd'], ['nr_baipi', 'nr_baipi', 'nr_halberd']],
    second: ['nr3_cinder', ['nr_baipi', 'nr_halberd', 'nr_baipi'], ['nr_halberd', 'nr_baipi', 'nr_halberd']],
    camp: 'nr3_calm',
    third: ['nr3_gantry', ['nr_halberd', 'nr_baipi', 'nr_baipi'], ['nr_baipi*', 'nr_halberd', 'nr_baipi']],
    elite: ['nr3_pincer', ['nr_baipi', 'nr_halberd', 'nr_halberd'], ['nr_halberd*', 'nr_baipi', 'nr_baipi']],
    boss: ['nr3_boss_forge', ['nr3_boss']],
  },
  {
    // 先分辨白卫的突进与黑卫的落点，劫角听伏，双眼换位，玄台再争天元。
    opening: ['nr4_stars', ['nr_chess_w', 'nr_chess_w'], ['nr_chess_b', 'nr_chess_w', 'nr_chess_b']],
    second: ['nr4_corner', ['nr_chess_b', 'nr_chess_w', 'nr_chess_w'], ['nr_chess_w', 'nr_chess_b', 'nr_chess_b']],
    camp: 'nr4_calm',
    third: ['nr4_eyes', ['nr_chess_b', 'nr_chess_b', 'nr_chess_w'], ['nr_chess_w*', 'nr_chess_b', 'nr_chess_w']],
    elite: ['nr4_chess_court', ['nr_chess_w', 'nr_chess_b', 'nr_chess_w'], ['nr_chess_b*', 'nr_chess_w', 'nr_chess_b']],
    boss: ['nr4_boss_board', ['nr4_boss']],
  },
];

export function campRoomIndex(route: RouteId, region: number) {
  return (route === 'north' ? north : south)[region].lateRest ? 3 : 2;
}

export function chapterRoom(route: RouteId, region: number, room: number): RoomPlan {
  const ch = (route === 'north' ? north : south)[region];
  const rest = campRoomIndex(route, region);
  const type = room === 6 ? 'boss' : room === 5 ? 'shop' : room === 4 ? 'elite' : room === rest ? 'rest' : 'fight';
  const [map, ...waves]: Encounter = type === 'boss' ? ch.boss : type === 'shop' || type === 'rest' ? [ch.camp]
    : type === 'elite' ? ch.elite : room === 0 ? ch.opening : room === 1 ? ch.second : ch.third;
  return {
    region, type, map, locale: MAP_BY_ID[map].locale, waves: waves.map(w => w.slice()),
    reward: room === 0 ? { k: 'manual' } : type === 'fight' || type === 'elite' ? { k: 'boon' } : null,
  };
}
