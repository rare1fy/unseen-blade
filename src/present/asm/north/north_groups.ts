// 北出官道（N1–N4）四大区域专属地标（landmarks）、两翼道具组（groups）与零碎填充（filler）：
// 严守：
//  - 全部组件在 y = 0 牢靠落地，floatingCells === 0；
//  - 每个道具组的实际占地（y <= 8 身体层）严格在声明 foot 内；
//  - 所有 'S' 近镜头两翼组严守 h <= 1.35（体素 y <= 17，<= 1.26m），确保 L3/R3/BL/BR/BC 稳定落位且不遮挡视线；
//  - 地标前缘（+z）严格 <= +20 格（距 -11.0m 仍在 -9.6m 以北，绝不侵入参道 z0 = -9.4m）；
//  - 灯光严格受控（每翼组 <= 1 盏，每地标 <= 2 盏）。
import type { Ctx } from '../../scenes/stage';
import type { Group, Landmark, Place } from '../types';
import {
  NR, frame, up, faceOf, orient, wp, safeLight, tieredRoof,
  buildBeaconTower, buildPrisonCage, buildBannerPole, buildHitchingPost,
  buildFrontierCart, buildChevalN1, buildDeadPoplar,
  buildAlchemyCauldron, buildHerbRack, buildPoisonVat, buildValleyTree,
  buildMossBoulder, buildBambooLantern,
  buildBaipiRack, buildWarDrum, buildIronAnvil, buildIronCheval,
  buildArmoredChest, buildHubenTent,
  buildGoStonePillar, buildBronzeCraneLamp, buildCliffPine,
  buildSnowBalustrade, buildGoLantern, buildSnowBoulder,
} from './north_kit';

const lit = (p: Place) => p.lamp > 0.25 || p.time === 'dusk' || p.time === 'night';

// ================================================================== 北一 · 荒驿官道 / 捉夫囚营
export const N1_LANDMARKS: Landmark[] = [
  {
    id: 'nr1_beacon_lm', name: '烽火官驿台', foot: { w: 10.4, d: 4.6 }, tags: ['tower', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      // 宽阔夯土护台（z ∈ [-22..+18] => 41格 = 2.87m，前缘在 -9.6m 以北，完全避开参道）
      B(-64, 0, -20, 64, 4, 16, NR.earthD);
      B(-62, 5, -18, 62, 5, 14, NR.ochreL);
      const U = up(B, 6);
      // 两侧夯土边墙与垛口
      for (const s of [-1, 1]) {
        U(s * 22, 0, -14, s * 60, 20, -4, NR.earthW);
        U(s * 22, 7, -14, s * 60, 7, -4, NR.ochreD);
        U(s * 22, 14, -14, s * 60, 14, -4, NR.ochreD);
        U(s * 22, 21, -15, s * 60, 22, -3, NR.ochreL);
        buildBannerPole(U, s < 0 ? -50 : 40, 2, NR.flagRed, NR.gold, 38);
      }
      // 正中夯土烽火主楼
      buildBeaconTower(c, U, 0, -4, p.x, p.z, lit(p), { r: 16, tall: 38, light: lit(p), yBase: 6 });
      // 前阶木囚笼与火盆
      buildPrisonCage(U, -36, 4);
      U(32, 0, 2, 40, 5, 10, NR.ironD);
      if (lit(p)) {
        U(33, 6, 3, 39, 9, 9, NR.fire, 1);
        safeLight(c, wp(p.x, p.z, 0, 36, 17, 6), 0xff9840, 2.2, 7.5);
      }
    },
  },
  {
    id: 'nr1_post_gate_lm', name: '荒驿牌楼', foot: { w: 10.2, d: 4.2 }, tags: ['gate', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      // 双侧夯土墩台与中央高挑汉代官驿木牌楼
      for (const s of [-1, 1]) {
        B(s * 26, 0, -16, s * 62, 22, 12, NR.earthW);
        B(s * 26, 0, -16, s * 62, 4, 12, NR.earthD);
        B(s * 25, 23, -17, s * 63, 24, 13, NR.ochreL);
        // 牌楼立柱
        const px = s * 22;
        B(px - 4, 0, -6, px + 4, 5, 6, NR.earthD);
        B(px - 2, 6, -3, px + 2, 54, 3, NR.postWoodD);
        B(px - 3, 55, -4, px + 3, 56, 4, NR.postWoodL);
        // 旗杆
        buildBannerPole(up(B, 25), s < 0 ? -48 : 38, 0, NR.flagRed, NR.gold, 32);
      }
      // 牌楼横枋、匾额与青灰瓦檐
      B(-30, 36, -3, 30, 40, 3, NR.postWood);
      B(-34, 45, -4, 34, 49, 4, NR.postWoodD);
      B(-16, 41, -3, 16, 44, 4, NR.flagRedD);
      B(-12, 42, 4, 12, 43, 4, NR.gold);
      tieredRoof(B, -38, 38, -10, 10, 50, {
        body: NR.clayTile, dark: NR.clayTileD, light: NR.clayTileL,
      }, { tiers: 2, th: 3, finials: true });
      if (lit(p)) {
        for (const s of [-1, 1]) {
          B(s * 14 - 2, 29, 3, s * 14 + 2, 35, 6, NR.lampWarm, 1);
          B(s * 14 - 1, 35, 3, s * 14 + 1, 36, 5, NR.postWoodD);
        }
        safeLight(c, wp(p.x, p.z, 0, 0, 33, 8), 0xffa650, 2.6, 8.5);
      }
    },
  },
];

export const N1_GROUPS: Group[] = [
  {
    id: 'nr1_stable', name: '驿站马棚', tags: ['building', 'post'],
    foot: { w: 3.4, d: 4.0 }, h: 3.8, kinds: ['wing', 'corner'], size: 'L', weight: 1.5, max: 2,
    build(c, p) {
      const r = faceOf(p.s || 1);
      const B = frame(c.w, p.x, p.z, r);
      // 敞开式官驿马棚（2.52m 真实人柱高，总高 ~3.7m！）
      B(-24, 0, -18, 24, 2, 18, NR.earthD);
      B(-23, 3, -17, 23, 38, -13, NR.earthW);
      B(-23, 14, -17, 23, 14, -13, NR.ochreD);
      B(-23, 26, -17, 23, 26, -13, NR.ochreD);
      for (const px of [-22, 0, 20]) {
        B(px, 3, 14, px + 2, 36, 16, NR.postWoodD);
      }
      B(-23, 35, 14, 23, 37, 16, NR.postWood);
      tieredRoof(B, -26, 26, -20, 20, 38, {
        body: NR.clayTile, dark: NR.clayTileD, light: NR.clayTileL,
      }, { tiers: 2, th: 4, finials: false });
      // 马槽与草料垛
      B(-18, 3, -11, 4, 9, -4, NR.postWood);
      B(-16, 10, -10, 2, 11, -5, NR.straw);
      B(8, 3, -11, 20, 11, 2, NR.straw);
      B(9, 12, -10, 19, 14, 1, NR.strawL);
      // 挂灯
      if (lit(p)) {
        B(-1, 29, 15, 2, 34, 17, NR.lampWarm, 1);
        safeLight(c, wp(p.x, p.z, r, 0, 31, 20), 0xffa44e, 1.8, 5.5);
      }
    },
  },
  {
    id: 'nr1_cart', name: '官军辎重车', tags: ['stores', 'post'],
    foot: { w: 2.8, d: 2.8 }, h: 1.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p));
      buildFrontierCart(B, 0, 0);
    },
  },
  {
    id: 'nr1_cage', name: '捉夫囚笼', tags: ['post', 'light'],
    foot: { w: 2.2, d: 2.0 }, h: 1.7, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2,
    build(c, p) {
      const r = orient(p);
      const B = frame(c.w, p.x, p.z, r);
      buildPrisonCage(B, 0, 0);
      if (lit(p)) {
        B(-2, 22, 5, 1, 24, 7, NR.lampWarm, 1);
        safeLight(c, wp(p.x, p.z, r, 0, 24, 10), 0xff9a44, 1.6, 5.0);
      }
    },
  },
  {
    id: 'nr1_poplar', name: '塞北枯杨', tags: ['tree', 'tall'],
    foot: { w: 2.2, d: 2.2 }, h: 3.4, kinds: ['wing', 'corner'], size: 'M', weight: 1.4, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildDeadPoplar(B, 0, 0, 42 + Math.floor(p.rnd(1) * 6), p.seed);
    },
  },
  {
    id: 'nr1_hitch', name: '拴马桩架', tags: ['low', 'post'],
    foot: { w: 1.8, d: 1.6 }, h: 1.1, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.6, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildHitchingPost(B, 0, 0);
    },
  },
  {
    id: 'nr1_cheval', name: '边军拒马', tags: ['low', 'post'],
    foot: { w: 2.0, d: 1.6 }, h: 0.9, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildChevalN1(B, 0, 0, 11);
    },
  },
  {
    id: 'nr1_banner_post', name: '捉夫令旗', tags: ['tall', 'light'],
    foot: { w: 1.6, d: 1.6 }, h: 3.2, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.1, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildBannerPole(B, -4, -2, NR.flagRed, NR.gold, 38);
      B(4, 0, -2, 10, 5, 4, NR.ironD);
      if (lit(p)) {
        B(5, 6, -1, 9, 9, 3, NR.fire, 1);
        safeLight(c, wp(p.x, p.z, 0, 7, 11, 1), 0xff9a3e, 1.8, 5.5);
      }
    },
  },
];

export const N1_FILLER: Group[] = [
  {
    id: 'nr1_milestone', name: '官道里桩', tags: ['small'],
    foot: { w: 0.8, d: 0.8 }, h: 1.0, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-3, 0, -3, 3, 2, 3, NR.earthD);
      B(-2, 3, -2, 2, 12, 2, NR.ochre);
      B(-2, 13, -2, 2, 13, 2, NR.ochreL);
    },
  },
  {
    id: 'nr1_fodder', name: '草料垛', tags: ['small'],
    foot: { w: 1.1, d: 1.0 }, h: 0.7, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-6, 0, -5, 6, 5, 5, NR.straw);
      B(-6, 2, -5, 6, 2, 5, NR.postWoodD);
      B(-5, 6, -4, 5, 8, 4, NR.strawL);
    },
  },
];

// ================================================================== 北二 · 毒雾药谷 / 百草丹炉台
export const N2_LANDMARKS: Landmark[] = [
  {
    id: 'nr2_cauldron_lm', name: '百草镇谷巨鼎', foot: { w: 10.4, d: 4.8 }, tags: ['cauldron', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      // 二层青灰苔石祭坛（严格 z ∈ [-22..+18]）
      B(-64, 0, -22, 64, 4, 18, NR.mireStoneD);
      B(-60, 5, -18, 60, 7, 14, NR.mireStone);
      B(-60, 7, -18, 60, 7, 14, NR.moss);
      const U = up(B, 8);
      // 正中巨型青铜三足炼丹炉
      buildAlchemyCauldron(c, U, 0, -2, p.x, p.z, true, true, 8);
      // 两侧晾药竹架与渗毒陶缸
      buildHerbRack(U, -36, -6);
      buildHerbRack(U, 36, -6);
      for (const s of [-1, 1]) {
        B(s * 54 - 3, 0, 4, s * 54 + 3, 14, 10, NR.bronzeD);
        B(s * 54 - 2, 15, 5, s * 54 + 2, 18, 9, NR.venomL, 1);
      }
      safeLight(c, wp(p.x, p.z, 0, 0, 38, 6), 0x52f084, 2.4, 9.0);
    },
  },
  {
    id: 'nr2_pavilion_lm', name: '悬崖采药亭', foot: { w: 10.0, d: 4.4 }, tags: ['building', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-58, 0, -20, 58, 5, 16, NR.mireStoneD);
      B(-56, 6, -18, 56, 6, 14, NR.mireStoneL);
      const U = up(B, 7);
      // 采药竹亭柱网 + 墨绿青石重檐
      for (const px of [-46, -16, 14, 44]) {
        for (const pz of [-14, 10]) {
          U(px, 0, pz, px + 2, 28, pz + 2, NR.bambooD);
        }
      }
      U(-48, 27, -15, 48, 29, 13, NR.bamboo);
      tieredRoof(U, -54, 54, -20, 18, 30, {
        body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL,
      }, { tiers: 3, th: 4, finials: true });
      // 亭内副丹炉与试药陶缸阵
      buildAlchemyCauldron(c, U, 0, -2, p.x, p.z, false, true, 7);
      for (const vx of [-32, -22, 22, 32]) buildPoisonVat(U, vx, 2, 3, 7);
    },
  },
];

export const N2_GROUPS: Group[] = [
  {
    id: 'nr2_shed', name: '采药竹棚', tags: ['building', 'mire'],
    foot: { w: 3.4, d: 4.0 }, h: 3.6, kinds: ['wing', 'corner'], size: 'L', weight: 1.5, max: 2,
    build(c, p) {
      const r = faceOf(p.s || 1);
      const B = frame(c.w, p.x, p.z, r);
      B(-22, 0, -16, 22, 2, 16, NR.mireStoneD);
      B(-20, 3, -15, 20, 36, -12, NR.bamboo);
      for (const px of [-20, 0, 18]) {
        B(px, 3, -15, px + 2, 36, -13, NR.bambooD);
        B(px, 3, 12, px + 2, 36, 14, NR.bambooD);
      }
      B(-21, 34, 12, 21, 36, 14, NR.bamboo);
      for (let hx = -16; hx <= 14; hx += 6) {
        B(hx, 26, 12, hx + 3, 33, 13, NR.venomD);
      }
      tieredRoof(B, -24, 24, -18, 18, 37, {
        body: NR.slateTile, dark: NR.slateTileD, light: NR.slateTileL,
      }, { tiers: 2, th: 4 });
      buildPoisonVat(up(B, 3), -10, 0, 3, 7);
      buildPoisonVat(up(B, 3), 8, 2, 3, 6);
    },
  },
  {
    id: 'nr2_valley_tree', name: '垂藤药谷古树', tags: ['tree', 'tall'],
    foot: { w: 2.8, d: 2.8 }, h: 3.8, kinds: ['wing', 'corner'], size: 'L', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildValleyTree(B, 0, 0, 44 + Math.floor(p.rnd(1) * 6), p.seed);
    },
  },
  {
    id: 'nr2_herb_rack', name: '晾药竹架', tags: ['mire'],
    foot: { w: 2.4, d: 2.0 }, h: 1.8, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.4, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildHerbRack(B, 0, -2);
    },
  },
  {
    id: 'nr2_cauldron_small', name: '炼毒副炉', tags: ['cauldron', 'light'],
    foot: { w: 2.2, d: 2.2 }, h: 1.9, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildAlchemyCauldron(c, B, 0, 0, p.x, p.z, false, true, 0);
    },
  },
  {
    id: 'nr2_vats', name: '试药毒缸群', tags: ['low', 'mire'],
    foot: { w: 2.0, d: 1.8 }, h: 1.0, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.6, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildPoisonVat(B, -6, -3, 3, 7);
      buildPoisonVat(B, 5, -2, 3, 8);
      buildPoisonVat(B, 0, 6, 3, 6);
    },
  },
  {
    id: 'nr2_boulder', name: '青苔毒谷怪石', tags: ['low', 'rock'],
    foot: { w: 2.0, d: 1.8 }, h: 1.2, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.4, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildMossBoulder(B, 0, 0, 9, 13, 7);
    },
  },
  {
    id: 'nr2_bamboo_lamp', name: '竹骨毒火灯', tags: ['low', 'light'],
    foot: { w: 1.2, d: 1.2 }, h: 1.3, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.3, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildBambooLantern(c, B, 0, 0, p.x, p.z, lit(p), true, 0);
    },
  },
];

export const N2_FILLER: Group[] = [
  {
    id: 'nr2_pot', name: '渗毒药坛', tags: ['small'],
    foot: { w: 0.9, d: 0.9 }, h: 0.7, kinds: ['wing'], size: 'S', max: 6,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildPoisonVat(B, 0, 0, 3, 6);
    },
  },
  {
    id: 'nr2_bamboo_clump', name: '阴谷翠竹', tags: ['small'],
    foot: { w: 1.0, d: 1.0 }, h: 1.3, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-4, 0, -4, 4, 1, 4, NR.mireStoneD);
      for (const [dx, dz, hh] of [[-2, -2, 16], [2, -1, 14], [0, 2, 17], [-3, 2, 12]] as const) {
        B(dx, 2, dz, dx + 1, hh, dz + 1, NR.bambooD);
        B(dx, Math.floor(hh * 0.5), dz, dx + 1, Math.floor(hh * 0.5), dz + 1, NR.bambooL);
        B(dx - 1, hh - 2, dz - 1, dx + 2, hh, dz + 2, NR.moss);
      }
    },
  },
];

// ================================================================== 北三 · 铁甲军寨 / 虎贲点将台
export const N3_LANDMARKS: Landmark[] = [
  {
    id: 'nr3_command_lm', name: '虎贲中军大帐', foot: { w: 10.4, d: 4.8 }, tags: ['camp', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      // 黑铁玄石点将台基（z ∈ [-22..+18]）
      B(-64, 0, -22, 64, 5, 18, NR.ironStoneD);
      B(-62, 6, -20, 62, 6, 16, NR.ironL);
      B(-62, 6, 16, 62, 6, 16, NR.gold);
      const U = up(B, 7);
      // 虎贲黑金大帐
      buildHubenTent(U, 30, 14, 34, lit(p), true);
      // 两侧虎贲黑金大纛 + 战鼓 + 烈焰铁炬
      for (const s of [-1, 1]) {
        buildBannerPole(U, s < 0 ? -50 : 40, 2, NR.ironD, NR.gold, 46);
        buildWarDrum(U, s * 44, -8);
        U(s * 24 - 3, 0, 10, s * 24 + 3, 8, 16, NR.ironD);
        if (lit(p)) {
          U(s * 24 - 2, 9, 11, s * 24 + 2, 13, 15, NR.fire, 1);
          safeLight(c, wp(p.x, p.z, 0, s * 24, 22, 13), 0xffa042, 2.4, 8.0);
        }
      }
    },
  },
  {
    id: 'nr3_forge_lm', name: '百辟铸兵炉台', foot: { w: 10.2, d: 4.6 }, tags: ['forge', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-60, 0, -20, 60, 5, 16, NR.ironStoneD);
      B(-58, 6, -18, 58, 6, 14, NR.iron);
      const U = up(B, 7);
      // 中央铆铁铸兵高炉
      U(-18, 0, -16, 18, 28, 6, NR.ironD);
      for (let y = 6; y < 26; y += 6) U(-19, y, -16, 19, y + 1, 6, NR.ironL);
      U(-19, 27, -17, 19, 29, 7, NR.goldD);
      // 炉口炭火
      U(-9, 2, 5, 9, 13, 7, NR.ember, 1);
      U(-6, 4, 6, 6, 11, 7, NR.fireL, 1);
      // 高炉烟囱
      U(-8, 30, -10, 8, 48, 2, NR.ironD);
      U(-9, 40, -11, 9, 41, 3, NR.ironL);
      // 两侧百辟刀兵架与锻砧
      buildBaipiRack(U, -38, 2);
      buildBaipiRack(U, 38, 2);
      if (lit(p)) {
        safeLight(c, wp(p.x, p.z, 0, 0, 18, 12), 0xff8c30, 3.0, 9.5);
      }
    },
  },
];

export const N3_GROUPS: Group[] = [
  {
    id: 'nr3_tent', name: '虎贲黑金营帐', tags: ['camp', 'building'],
    foot: { w: 3.4, d: 3.8 }, h: 3.4, kinds: ['wing', 'corner'], size: 'L', weight: 1.5, max: 2,
    build(c, p) {
      const r = faceOf(p.s || 1);
      const B = frame(c.w, p.x, p.z, r);
      buildHubenTent(B, 20, 14, 34, lit(p), p.rnd(1) < 0.45);
      if (lit(p)) safeLight(c, wp(p.x, p.z, r, 0, 18, 18), 0xff9c40, 1.6, 5.0);
    },
  },
  {
    id: 'nr3_blade_rack', name: '百辟刀架', tags: ['armory'],
    foot: { w: 2.4, d: 1.6 }, h: 1.8, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildBaipiRack(B, 0, 0);
    },
  },
  {
    id: 'nr3_war_drum', name: '虎贲战鼓', tags: ['armory'],
    foot: { w: 2.2, d: 2.0 }, h: 1.8, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p));
      buildWarDrum(B, 0, 0);
    },
  },
  {
    id: 'nr3_banner_stand', name: '黑金虎贲大纛', tags: ['tall', 'light'],
    foot: { w: 2.0, d: 1.6 }, h: 3.4, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.2, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildBannerPole(B, -6, 0, NR.ironD, NR.gold, 42);
      B(4, 0, -3, 10, 6, 3, NR.ironD);
      if (lit(p)) {
        B(5, 7, -2, 9, 10, 2, NR.fire, 1);
        safeLight(c, wp(p.x, p.z, 0, 7, 12, 0), 0xff9a3c, 1.8, 5.5);
      }
    },
  },
  {
    id: 'nr3_anvil', name: '锻兵炭砧', tags: ['low', 'forge', 'light'],
    foot: { w: 2.0, d: 1.6 }, h: 1.1, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildIronAnvil(B, 0, 0, lit(p));
      if (lit(p)) safeLight(c, wp(p.x, p.z, 0, 6, 13, 0), 0xff8a2c, 1.5, 4.5);
    },
  },
  {
    id: 'nr3_iron_cheval', name: '铁刺拒马', tags: ['low', 'camp'],
    foot: { w: 2.2, d: 1.4 }, h: 0.9, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildIronCheval(B, 0, 0, 11);
    },
  },
  {
    id: 'nr3_supply_chest', name: '玄铁军械箱', tags: ['low', 'stores'],
    foot: { w: 2.0, d: 1.6 }, h: 1.0, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.4, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildArmoredChest(B, 0, 0);
    },
  },
];

export const N3_FILLER: Group[] = [
  {
    id: 'nr3_shield_post', name: '铁盾架', tags: ['small'],
    foot: { w: 0.9, d: 0.9 }, h: 1.0, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-4, 0, -2, 4, 2, 2, NR.ironStoneD);
      B(-3, 3, -1, 3, 12, 1, NR.ironD);
      B(-2, 4, 1, 2, 11, 1, NR.ironL);
      B(-1, 6, 2, 1, 8, 2, NR.gold);
    },
  },
  {
    id: 'nr3_charcoal', name: '炭火堆', tags: ['small'],
    foot: { w: 1.1, d: 1.1 }, h: 0.6, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-5, 0, -5, 5, 3, 5, NR.ironStoneD);
      B(-4, 4, -4, 4, 5, 4, NR.ironD);
      B(-2, 6, -2, 2, 7, 2, NR.ember, 1);
    },
  },
];

// ================================================================== 北四 · 函谷雪关 / 函谷玄台大棋盘
export const N4_LANDMARKS: Landmark[] = [
  {
    id: 'nr4_pass_tower_lm', name: '函谷黑曜关楼', foot: { w: 10.6, d: 4.8 }, tags: ['tower', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      // 黑曜雄关城台（z ∈ [-22..+18]）
      B(-66, 0, -22, 66, 5, 18, NR.obsD);
      B(-64, 6, -20, 64, 6, 16, NR.obsL);
      const U = up(B, 7);
      // 左右关城女墙 + 雉堞雪顶
      for (const s of [-1, 1]) {
        U(s * 26, 0, -16, s * 62, 26, 4, NR.obs);
        U(s * 26, 24, -16, s * 62, 25, 4, NR.goldD);
        for (let x = 28; x <= 56; x += 10) {
          U(s * x, 27, 0, s * (x + 5), 32, 4, NR.obsL);
          U(s * x, 33, 0, s * (x + 5), 33, 4, NR.snow);
        }
        // 两侧黑白棋石柱（100% 落在台基 z ∈ [-20..16] 内）
        buildGoStonePillar(c, U, s * 46, 6, p.x, p.z, s > 0, false, 7);
      }
      // 中央双层黑曜主阙
      U(-26, 0, -18, 26, 36, 10, NR.obs);
      U(-27, 32, -19, 27, 34, 11, NR.gold);
      for (const wx of [-12, 0, 12]) {
        U(wx - 3, 12, 10, wx + 3, 24, 10, NR.lampWarm, 1);
        U(wx - 4, 11, 10, wx + 4, 11, 11, NR.marble);
        U(wx - 4, 25, 10, wx + 4, 25, 11, NR.marble);
      }
      const r1 = tieredRoof(U, -32, 32, -22, 14, 37, {
        body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
      }, { tiers: 2, th: 4, finials: true });
      U(-14, r1 - 2, -10, 14, r1 + 12, 6, NR.obsD);
      U(-8, r1 + 2, 6, 8, r1 + 9, 6, NR.lampWarm, 1);
      tieredRoof(U, -19, 19, -14, 10, r1 + 13, {
        body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
      }, { tiers: 2, th: 3, finials: true });
      if (lit(p)) {
        safeLight(c, wp(p.x, p.z, 0, -18, 28, 14), 0xffd28a, 2.4, 9.0);
        safeLight(c, wp(p.x, p.z, 0, 18, 28, 14), 0xd8e8ff, 2.2, 9.0);
      }
    },
  },
  {
    id: 'nr4_go_altar_lm', name: '玄台天元石阙', foot: { w: 10.2, d: 4.4 }, tags: ['gate', 'tall', 'light'],
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-62, 0, -20, 62, 5, 16, NR.obsD);
      B(-60, 6, -18, 60, 6, 14, NR.marbleD);
      const U = up(B, 7);
      // 双侧黑曜鎏金汉阙 + 中央黑白巨石棋柱
      for (const s of [-1, 1]) {
        const qx = s * 38;
        U(qx - 12, 0, -12, qx + 12, 34, 8, NR.obs);
        U(qx - 13, 30, -13, qx + 13, 32, 9, NR.gold);
        tieredRoof(U, qx - 16, qx + 16, -16, 12, 35, {
          body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
        }, { tiers: 2, th: 3, finials: true });
        buildGoStonePillar(c, U, s * 14, 2, p.x, p.z, s > 0, true, 7);
      }
    },
  },
];

export const N4_GROUPS: Group[] = [
  {
    id: 'nr4_cliff_pine', name: '雪压孤松', tags: ['tree', 'tall'],
    foot: { w: 2.8, d: 2.8 }, h: 4.0, kinds: ['wing', 'corner'], size: 'L', weight: 1.6, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildCliffPine(B, 0, 0, 48 + Math.floor(p.rnd(1) * 6), p.seed);
    },
  },
  {
    id: 'nr4_pavilion', name: '雪关亭榭', tags: ['building', 'tall'],
    foot: { w: 3.4, d: 3.6 }, h: 4.2, kinds: ['wing', 'corner'], size: 'L', weight: 1.4, max: 2,
    build(c, p) {
      const r = faceOf(p.s || 1);
      const B = frame(c.w, p.x, p.z, r);
      B(-20, 0, -16, 20, 3, 16, NR.obsD);
      B(-19, 4, -15, 19, 4, 15, NR.marbleD);
      for (const px of [-17, 15]) for (const pz of [-13, 11]) {
        B(px, 5, pz, px + 2, 40, pz + 2, NR.obs);
        B(px, 35, pz, px + 2, 38, pz + 2, NR.gold);
      }
      B(-17, 5, -13, 17, 13, -11, NR.obsL);
      B(-17, 14, -13, 17, 14, -11, NR.snow);
      tieredRoof(B, -23, 23, -19, 19, 41, {
        body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
      }, { tiers: 2, th: 4, finials: true });
      // 亭心棋案
      B(-6, 5, -4, 6, 10, 4, NR.obsD);
      B(-7, 11, -5, 7, 12, 5, NR.marble);
      B(-5, 13, -3, 5, 13, 3, NR.goldD);
    },
  },
  {
    id: 'nr4_go_pillar_b', name: '玄石黑棋柱', tags: ['pillar', 'tall', 'light'],
    foot: { w: 2.2, d: 2.2 }, h: 3.0, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.4, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildGoStonePillar(c, B, 0, 0, p.x, p.z, false, lit(p), 0);
    },
  },
  {
    id: 'nr4_go_pillar_w', name: '白玉棋子柱', tags: ['pillar', 'tall', 'light'],
    foot: { w: 2.2, d: 2.2 }, h: 3.0, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.4, max: 2,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildGoStonePillar(c, B, 0, 0, p.x, p.z, true, lit(p), 0);
    },
  },
  {
    id: 'nr4_crane_lamp', name: '鎏金铜鹤灯', tags: ['low', 'light'],
    foot: { w: 1.4, d: 1.4 }, h: 1.3, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.6, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildBronzeCraneLamp(c, B, 0, 0, p.x, p.z, lit(p), true, 0);
    },
  },
  {
    id: 'nr4_balustrade', name: '寒雪石栏', tags: ['low', 'pass'],
    foot: { w: 2.2, d: 1.4 }, h: 1.1, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.5, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildSnowBalustrade(B, -12, 12, 0);
    },
  },
  {
    id: 'nr4_granite_boulder', name: '覆雪玄石', tags: ['low', 'rock'],
    foot: { w: 2.0, d: 1.8 }, h: 1.2, kinds: ['wing', 'back', 'corner'], size: 'S', weight: 1.4, max: 3,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildSnowBoulder(B, 0, 0, 9, 13, 7);
    },
  },
];

export const N4_FILLER: Group[] = [
  {
    id: 'nr4_go_marker', name: '黑白棋石墩', tags: ['small'],
    foot: { w: 0.9, d: 0.9 }, h: 1.0, kinds: ['wing'], size: 'S', max: 6,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      buildGoLantern(B, 0, 0, p.rnd(1) < 0.5, lit(p));
    },
  },
  {
    id: 'nr4_snow_rock', name: '雪棱碎岩', tags: ['small'],
    foot: { w: 1.1, d: 1.0 }, h: 0.7, kinds: ['wing'], size: 'S', max: 5,
    build(c, p) {
      const B = frame(c.w, p.x, p.z, 0);
      B(-5, 0, -4, 5, 4, 4, NR.obsD);
      B(-4, 5, -3, 4, 7, 3, NR.obsL);
      B(-3, 8, -2, 3, 8, 2, NR.snow);
    },
  },
];
