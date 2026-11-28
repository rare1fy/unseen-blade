// 北道第一关 · 荒驿官道（全新场景 nr1_post / nr1_yard + 全新捉夫敌兵 nr_jailer / nr_lasso + 原创首领厉锋）
import type { RegionDef } from '../regionDef';
import type { RoomType } from '../run';
import './northFoes';

type Rnd = () => number;
const pick = <T>(a: T[], r: Rnd) => a[Math.floor(r() * a.length) % a.length];

export function wavesN1(type: RoomType, depth: number, r: Rnd): string[][] {
  if (type === 'boss') return BOSS_WAVES_N1.map(w => [...w]);
  if (type === 'elite') {
    const head = pick(['nr_jailer', 'nr_lasso'], r) + '*';
    return [
      [head, 'nr_jailer', 'nr_lasso', 'nr_jailer'],
      [depth >= 2 ? 'nr_lasso*' : 'nr_jailer*', 'nr_jailer', 'nr_lasso', 'nr_jailer'],
    ];
  }
  if (type !== 'fight') return [];
  if (depth === 0) return [
    ['nr_jailer', 'nr_jailer', 'nr_lasso'],
    ['nr_jailer', 'nr_lasso', 'nr_jailer', 'nr_lasso'],
  ];
  if (depth >= 3) return [
    ['nr_jailer', 'nr_lasso', 'nr_jailer', 'nr_lasso'],
    ['nr_lasso', 'nr_jailer', 'nr_jailer'],
    ['nr_jailer*', 'nr_lasso*', 'nr_jailer', 'nr_lasso'],
  ];
  return [
    ['nr_jailer', 'nr_lasso', 'nr_jailer', 'nr_jailer'],
    ['nr_jailer*', 'nr_lasso', 'nr_lasso', 'nr_jailer'],
  ];
}

const BOSS_WAVES_N1 = [
  ['nr_jailer', 'nr_lasso', 'nr_jailer'],
  ['nr1_boss', 'nr_lasso'],
];

export const NORTH_1: RegionDef = {
  id: 'n1_post',
  name: '荒驿官道',
  tag: '枯苇寒风，官军捉夫',
  locales: ['nr1_post'],
  bossLocale: 'nr1_yard',
  rooms: 5,
  waves: wavesN1,
  bossWaves: BOSS_WAVES_N1,
  boss: 'nr1_boss',
  spec: { season: 'autumn', weather: 'mist', time: 'dusk' },
  music: { fight: 'bgm_battle', boss: 'bgm_boss' },
};
