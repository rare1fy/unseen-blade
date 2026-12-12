// Each fight teaches one threat, combines it, then asks for a clean elite fight.
// No random room rolls here. Story staging, saved games and preloading use the same plan.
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
    third: ['xp_sluice', ['xp_frost', 'xp_assassin', 'xp_conscript'], ['xp_chain', 'xp_diver', 'xp_conscript', 'xp_frost']],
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
    third: ['cx_pavilion', ['cx_shade', 'cx_zhu', 'cx_sword'], ['cx_guard', 'cx_sword', 'cx_club', 'cx_shade']],
    elite: ['cx_vault_wing', ['cx_sword*', 'cx_club', 'cx_club'], ['cx_guard*', 'cx_zhu', 'cx_sword', 'cx_shade']],
    boss: ['cx_hall', ['cx_boss']],
  },
];

// North has two combat maps per chapter. Revisit each after the roadside scene,
// changing the enemy formation to exploit what the traveller just taught her.
function northern(a: string, b: string, camp: string, arena: string, one: EKind, two: EKind, boss: EKind): Chapter {
  return {
    opening: [a, [one, one], [one, two, one]],
    second: [b, [two, one, two], [one, one, two]],
    camp,
    third: [a, [two, one, one], [`${one}*`, two, one]],
    elite: [b, [one, two, one], [`${two}*`, one, two]],
    boss: [arena, [boss]],
  };
}
const north = [
  northern('nr1_post_road', 'nr1_stockade', 'nr1_calm', 'nr1_boss_yard', 'nr_jailer', 'nr_lasso', 'nr1_boss'),
  northern('nr2_poison_mire', 'nr2_alchemy_terrace', 'nr2_calm', 'nr2_boss_kiln', 'nr_potter', 'nr_blowdart', 'nr2_boss'),
  northern('nr3_iron_gate', 'nr3_arsenal', 'nr3_calm', 'nr3_boss_forge', 'nr_baipi', 'nr_halberd', 'nr3_boss'),
  northern('nr4_hangu_wall', 'nr4_chess_court', 'nr4_calm', 'nr4_boss_board', 'nr_chess_w', 'nr_chess_b', 'nr4_boss'),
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
