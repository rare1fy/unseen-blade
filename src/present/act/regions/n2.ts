// 北道第二关 · 毒雾药坞（全新碧绿毒沼场景 nr2_mire / nr2_kiln + 爆毒敌兵 nr_potter / nr_blowdart + 原创首领殷毒）
import type { RegionDef } from '../regionDef';
import type { RoomType } from '../run';
import './northFoes';

type Rnd = () => number;
const pick = <T>(a: T[], r: Rnd) => a[Math.floor(r() * a.length) % a.length];

export function wavesN2(type: RoomType, depth: number, r: Rnd): string[][] {
  if (type === 'boss') return BOSS_WAVES_N2.map(w => [...w]);
  if (type === 'elite') {
    const head = pick(['nr_potter', 'nr_blowdart'], r) + '*';
    return [
      [head, 'nr_potter', 'nr_blowdart', 'nr_potter'],
      [depth >= 2 ? 'nr_blowdart*' : 'nr_potter*', 'nr_potter', 'nr_blowdart', 'nr_blowdart'],
    ];
  }
  if (type !== 'fight') return [];
  if (depth === 0) return [
    ['nr_potter', 'nr_blowdart', 'nr_potter'],
    ['nr_potter', 'nr_blowdart', 'nr_blowdart', 'nr_potter'],
  ];
  if (depth >= 3) return [
    ['nr_potter', 'nr_blowdart', 'nr_potter', 'nr_blowdart'],
    ['nr_blowdart', 'nr_potter', 'nr_blowdart'],
    ['nr_potter*', 'nr_blowdart*', 'nr_potter', 'nr_blowdart'],
  ];
  return [
    ['nr_potter', 'nr_blowdart', 'nr_potter', 'nr_blowdart'],
    ['nr_potter*', 'nr_blowdart', 'nr_potter', 'nr_blowdart'],
  ];
}

const BOSS_WAVES_N2 = [
  ['nr_potter', 'nr_blowdart', 'nr_potter'],
  ['nr2_boss', 'nr_blowdart'],
];

export const NORTH_2: RegionDef = {
  id: 'n2_valley',
  name: '毒雾药坞',
  tag: '碧毒翻沼，百草炼丹',
  locales: ['nr2_mire'],
  bossLocale: 'nr2_kiln',
  rooms: 5,
  waves: wavesN2,
  bossWaves: BOSS_WAVES_N2,
  boss: 'nr2_boss',
  spec: { season: 'winter', weather: 'mist', time: 'night' },
  music: { fight: 'bgm_battle', boss: 'bgm_boss' },
};
