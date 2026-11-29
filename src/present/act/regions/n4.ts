// 北道第四关 · 函谷玄台（全新黑白大棋盘雪关 nr4_pass / nr4_board + 黑白棋卫 nr_chess_w / nr_chess_b + 原创终局首领谢渊）
import type { RegionDef } from '../regionDef';
import type { RoomType } from '../run';
import './northFoes';

type Rnd = () => number;
const pick = <T>(a: T[], r: Rnd) => a[Math.floor(r() * a.length) % a.length];

export function wavesN4(type: RoomType, depth: number, r: Rnd): string[][] {
  if (type === 'boss') return BOSS_WAVES_N4.map(w => [...w]);
  if (type === 'elite') {
    const head = pick(['nr_chess_w', 'nr_chess_b'], r) + '*';
    return [
      [head, 'nr_chess_w', 'nr_chess_b', 'nr_chess_w'],
      [depth >= 2 ? 'nr_chess_b*' : 'nr_chess_w*', 'nr_chess_w', 'nr_chess_b', 'nr_chess_b'],
    ];
  }
  if (type !== 'fight') return [];
  if (depth === 0) return [
    ['nr_chess_w', 'nr_chess_b', 'nr_chess_w'],
    ['nr_chess_w', 'nr_chess_b', 'nr_chess_w', 'nr_chess_b'],
  ];
  if (depth >= 3) return [
    ['nr_chess_w', 'nr_chess_b', 'nr_chess_w', 'nr_chess_b'],
    ['nr_chess_w', 'nr_chess_w', 'nr_chess_b'],
    ['nr_chess_w*', 'nr_chess_b*', 'nr_chess_w', 'nr_chess_b'],
  ];
  return [
    ['nr_chess_w', 'nr_chess_b', 'nr_chess_w', 'nr_chess_b'],
    ['nr_chess_b*', 'nr_chess_w', 'nr_chess_w', 'nr_chess_b'],
  ];
}

const BOSS_WAVES_N4 = [
  ['nr_chess_w', 'nr_chess_b', 'nr_chess_w'],
  ['nr4_boss'],
];

export const NORTH_4: RegionDef = {
  id: 'n4_pass',
  name: '函谷玄台',
  tag: '雄关雪压，黑白棋局',
  locales: ['nr4_pass'],
  bossLocale: 'nr4_board',
  rooms: 5,
  waves: wavesN4,
  bossWaves: BOSS_WAVES_N4,
  boss: 'nr4_boss',
  spec: { season: 'winter', weather: 'snow', time: 'night' },
  music: { fight: 'bgm_elite', boss: 'bgm_boss' },
};
