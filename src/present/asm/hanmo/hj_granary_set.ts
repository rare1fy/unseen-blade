// 回字粮仓（hj_granary）室内布景模块：占位室内气氛、粮窖、板仓、墙外院地与室内地坪。
import type { Mood } from '../../scenes/stage';
import { moodFor } from '../sky';

const nightBase = moodFor('night', 'winter', 'clear');

/**
 * 室内图气氛值（照 asm/cui/cx_vault.ts 抄一份）：
 * 占位，美术线会换。
 */
export const GRANARY_PLACEHOLDER_MOOD: Mood = {
  ...nightBase,
  sky: false,
  bg: 0x1e1614,
  fog: 0x2a1d18,
  fogD: 0.015,
  earth: [0x2a2220, 0x2c2422, 0x261f1d],
  mistA: 0,
  hemiSky: 0xb69c84,
  hemiGround: 0x74584c,
  hemiI: 1.55,
  moon: 0xf2d0aa,
  moonI: 1.25,
  key: 0xffb878,
  keyI: 2.6,
  exposure: 1.28,
  bloomT: 1.15,
};

/** 按室内 look 名称取占位气氛（占位，美术线会换） */
export function indoorMoodFor(look: string): Mood {
  void look;
  return { ...GRANARY_PLACEHOLDER_MOOD };
}
