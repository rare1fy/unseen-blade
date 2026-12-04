// 北道第三关 · 铁甲军寨（全新黑铁演武场景 nr3_camp / nr3_forge + 百辟刀卫 nr_baipi / 虎贲重戟 nr_halberd + 原创首领铁镇）
import type { RegionDef } from '../regionDef';
import type { RoomType } from '../run';
import './northFoes';

type Rnd = () => number;
const pick = <T>(a: T[], r: Rnd) => a[Math.floor(r() * a.length) % a.length];

export function wavesN3(type: RoomType, depth: number, r: Rnd): string[][] {
  if (type === 'boss') return BOSS_WAVES_N3.map(w => [...w]);
  if (type === 'elite') {
    const head = pick(['nr_baipi', 'nr_halberd'], r) + '*';
    return [
      [head, 'nr_baipi', 'nr_halberd', 'nr_baipi'],
      [depth >= 2 ? 'nr_halberd*' : 'nr_baipi*', 'nr_baipi', 'nr_halberd', 'nr_baipi'],
    ];
  }
  if (type !== 'fight') return [];
  if (depth === 0) return [
    ['nr_baipi', 'nr_halberd', 'nr_baipi'],
    ['nr_halberd', 'nr_baipi', 'nr_baipi', 'nr_halberd'],
  ];
  if (depth >= 3) return [
    ['nr_baipi', 'nr_halberd', 'nr_baipi', 'nr_halberd'],
    ['nr_baipi', 'nr_baipi', 'nr_halberd'],
    ['nr_halberd*', 'nr_baipi*', 'nr_baipi', 'nr_halberd'],
  ];
  return [
    ['nr_baipi', 'nr_halberd', 'nr_baipi', 'nr_halberd'],
    ['nr_baipi*', 'nr_halberd', 'nr_baipi', 'nr_halberd'],
  ];
}

const BOSS_WAVES_N3 = [
  ['nr_baipi', 'nr_halberd', 'nr_baipi'],
  ['nr3_boss', 'nr_baipi'],
];

export const NORTH_3: RegionDef = {
  id: 'n3_camp',
  name: '铁甲军寨',
  tag: '虎贲连营，寒刃铸兵',
  locales: ['nr3_camp'],
  bossLocale: 'nr3_forge',
  rooms: 6,
  waves: wavesN3,
  bossWaves: BOSS_WAVES_N3,
  boss: 'nr3_boss',
  spec: { season: 'autumn', time: 'night', weather: 'clear' },
  music: { fight: 'bgm_elite', boss: 'bgm_boss' },
};
