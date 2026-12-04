import { describe, expect, it } from 'vitest';
import { uiScale, uiFitScale, uiTextScale, uiSafeInsets } from '../src/present/act/uiScale';
import { PAD, uiBackLabel, uiPrimaryBtnLabel, uiSubBtnLabel, uiExpandLabel, uiInspectLabel, uiConsoleFooter } from '../src/present/act/pad';
import { skillIcon3D, skillUpgradeIcon3D } from '../src/present/act/skillIcons';
import { itemModel } from '../src/present/act/itemModels';
import { computeGameClubRect } from '../src/present/act/gameClubBadge';
import { classifyBanner, regionSealGlyph } from '../src/present/act/skin';

const SRC = Object.fromEntries(
  Object.entries(
    import.meta.glob('../src/present/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
  ).map(([k, v]) => [k.slice(3), v]),
);

describe('uiScale responsive scaling (act-146)', () => {
  it('matches baseline 1.0 at 720p and scales cleanly across mobile, 1080p, 2K, and 4K', () => {
    expect(uiScale(1280, 720)).toBeCloseTo(1.0, 5);
    expect(uiScale(1920, 1080)).toBeCloseTo(1.5, 5);
    expect(uiScale(2560, 1440)).toBeCloseTo(2.0, 5);
    expect(uiScale(3840, 2160)).toBeCloseTo(2.8, 5);
    expect(uiScale(844, 390)).toBeCloseTo(0.72, 5);
    expect(uiScale(844, 390, 0.62)).toBeCloseTo(0.62, 5);
  });

  it('constrains narrow or ultrawide viewports by the tighter axis', () => {
    // 1280x1440 split-screen: width caps scale at 1.0 instead of overflowing at 2.0
    expect(uiScale(1280, 1440)).toBeCloseTo(1.0, 5);
    // 3440x1440 ultrawide: height caps scale at 2.0
    expect(uiScale(3440, 1440)).toBeCloseTo(2.0, 5);
  });

  it('unifies PC and WeChat scene transitions on withLoadingBlade without __WX__ branching', () => {
    const src = SRC['src/present/scenes/transWipe.ts'];
    expect(src).toBeTruthy();
    expect(src).toContain('withLoadingBlade');
    expect(src).not.toContain('__WX__');
    expect(src).not.toContain('wipeCover(');
  });

  it('removes legacy 1.18-1.25 /720 caps from act UI modules', () => {
    const files = [
      'src/present/act/dialogue.ts',
      'src/present/act/barks.ts',
      'src/present/act/uiPlate.ts',
      'src/present/act/cards3d.ts',
      'src/present/act/hud.ts',
      'src/present/act/pauseMenu.ts',
      'src/present/act/skillList.ts',
      'src/present/act/timeline.ts',
      'src/present/act/tutorial.ts',
      'src/present/act/title.ts',
      'src/present/act/cards.ts',
    ];
    for (const f of files) {
      const src = SRC[f];
      expect(src, `${f} should exist`).toBeTruthy();
      expect(src, `${f} should import uiScale`).toContain("from './uiScale'");
      expect(src, `${f} should not cap scale at 1.18-1.25`).not.toMatch(/Math\.min\(\s*1\.[12]\d*\s*,.*\/\s*720/);
    }
  });

  it('provides true proportional mobile scaling (uiFitScale) and notch/capsule safe insets (act-201)', () => {
    expect(uiFitScale(1280, 720)).toBeCloseTo(1.0, 4);
    expect(uiFitScale(844, 390)).toBeCloseTo(390 / 720, 4);

    (globalThis as { __ubSafeTest?: unknown }).__ubSafeTest = {
      left: 48,
      right: 34,
      top: 0,
      bottom: 21,
      menuRect: { left: 745, top: 8, right: 832, bottom: 40, width: 87, height: 32 },
    };
    try {
      const safe = uiSafeInsets(844, 390);
      expect(safe.left).toBe(48);
      expect(safe.right).toBe(34);
      expect(safe.bottom).toBe(21);
      expect(safe.topRight).toBeGreaterThanOrEqual(844 - 745 + 6);
      expect(safe.capsuleBottom).toBe(46);
      expect(safe.compact).toBe(true);
    } finally {
      delete (globalThis as { __ubSafeTest?: unknown }).__ubSafeTest;
    }
  });

  it('never leaks PC keyboard keys when PAD.device is touch or pad (act-201)', () => {
    const prev = PAD.device;
    try {
      const pcLeak = /\b(Enter|Esc|Tab|Space|Shift|View|LB|RB)\b|Q\s*\/\s*E|F\s*\/\s*X/i;
      for (const kind of ['forgeWeapon', 'forgeIron', 'altar', 'manual', 'boon', 'heroOverview', 'heroMoves', 'heroBoons', 'lantern', 'simpleLeave', 'simplePick'] as const) {
        expect(uiConsoleFooter(kind, 'touch')).not.toMatch(pcLeak);
        expect(uiConsoleFooter(kind, 'pad')).not.toMatch(/\b(Enter|Esc|Tab)\b|Q\s*\/\s*E/);
        expect(uiConsoleFooter(kind, 'key')).not.toMatch(/\b(LB|RB|View)\b/);
      }
      expect(uiBackLabel('touch')).toBe('◀ 返回');
      expect(uiPrimaryBtnLabel('佩带', 'touch')).toBe('佩带');
      expect(uiSubBtnLabel('淬炼升阶', 'touch')).toBe('淬炼升阶');
      expect(uiExpandLabel('拓悟性', 'touch')).toBe('拓悟性');
      expect(uiInspectLabel('touch')).toBe('刀客');
    } finally {
      PAD.device = prev;
    }
  });

  it('maps boons, manuals, and relics to high-recognizability AtlasIcon3D while keeping HUD sabre/dart/boot 3D voxel models (act-201)', () => {
    const boonTok = skillIcon3D('bleed');
    const upTok = skillUpgradeIcon3D('bleed');
    const manTok = skillIcon3D('chase');
    const arcTok = itemModel('medBowl');
    const sabreVoxel = itemModel('sabre');
    expect(boonTok).toBeTruthy();
    expect(upTok).toBeTruthy();
    expect(manTok).toBeTruthy();
    expect(arcTok).toBeTruthy();
    expect(sabreVoxel).toBeTruthy();
    boonTok.dispose();
    upTok.dispose();
    manTok.dispose();
    arcTok?.dispose();
    sabreVoxel?.dispose();
  });

  it('curves mobile typography scale (uiTextScale) up by ~28-34% on phones while keeping 720p/1080p/2K desktop untouched (act-208)', () => {
    expect(uiTextScale(1280, 720)).toBeCloseTo(1.0, 5);
    expect(uiTextScale(1920, 1080)).toBeCloseTo(1.5, 5);
    expect(uiTextScale(2560, 1440)).toBeCloseTo(2.0, 5);

    const kIphone14 = uiTextScale(844, 390);
    const kIphone16Max = uiTextScale(932, 430);
    expect(kIphone14).toBeGreaterThan(0.72);
    expect(kIphone14).toBeGreaterThan(uiFitScale(844, 390) * 1.30);
    expect(kIphone16Max).toBeGreaterThan(0.75);
    expect(kIphone16Max).toBeGreaterThan(uiFitScale(932, 430) * 1.25);

    // Pause GameClub badge clears the bottom loadout/wallet status bar on mobile
    const rPause = computeGameClubRect({ kind: 'pause' }, 932, 430, 92, 34)!;
    const footBarY = 430 - 38;
    expect(rPause.top + rPause.height).toBeLessThanOrEqual(footBarY - 6);
  });

  it('promotes room-entry banners to high-contrast clear tier, maps all region seals accurately, and renders SkinBanner in L.text.scene (act-209)', () => {
    expect(classifyBanner('阎虎', '董卓旧部 · 飞熊校尉', 2.2, '#ff8a6a')).toBe('boss');
    expect(classifyBanner('黄巾残村', '苍天已死，饿殍塞道', 2.6, '#ffe2b0')).toBe('region');
    expect(classifyBanner('断碑古窑', '', 1.6)).toBe('region');
    expect(classifyBanner('第一间 · 荒村', '', 1.6)).toBe('clear');
    expect(classifyBanner('第 四 间 · 秘传', '', 1.6)).toBe('clear');
    expect(classifyBanner('Room 3 · Boon', '', 1.6)).toBe('clear');
    expect(classifyBanner('清场', '', 1.0, '#ffe6a0')).toBe('clear');
    expect(classifyBanner('去路', '走进一条路口', 1.2)).toBe('clear');
    expect(classifyBanner('败北', '', 1.6, '#ff6a5a')).toBe('clear');
    expect(classifyBanner('第 2 波', '', 0.9)).toBe('toast');
    expect(classifyBanner('流派成势 · 破势', '全招破势加三成半', 2.2, '#e8a832')).toBe('toast');

    expect(regionSealGlyph('黄巾残村')).toBe('壹');
    expect(regionSealGlyph('荒驿官道')).toBe('壹');
    expect(regionSealGlyph('洛阳余烬')).toBe('贰');
    expect(regionSealGlyph('毒雾药坞')).toBe('贰');
    expect(regionSealGlyph('下邳寒沼')).toBe('叁');
    expect(regionSealGlyph('铁甲军寨')).toBe('叁');
    expect(regionSealGlyph('锁江')).toBe('肆');
    expect(regionSealGlyph('函谷玄台')).toBe('肆');
    expect(regionSealGlyph('许都雪')).toBe('伍');
    expect(regionSealGlyph('断碑古窑')).toBe('窑');

    const skinSrc = SRC['src/present/act/skin.ts'];
    expect(skinSrc).toContain('this.L.text.scene.add(this.m)');
    expect(skinSrc).toContain('uiTextScale(L.w, L.h');
  });

  it('uses carved vermilion [贰]/[叁] seal chops for synergy readouts and avoids dev/AI jargon in player copy (act-212)', () => {
    const showSrc = SRC['src/present/act/show.ts'];
    const hudSrc = SRC['src/present/act/hud.ts'];
    const skinSrc = SRC['src/present/act/skin.ts'];
    const uiPlateSrc = SRC['src/present/act/uiPlate.ts'];

    // Synergy banner & HUD use carved vermilion [贰]/[叁] seals instead of programmatic `破势(2)`
    expect(skinSrc).toContain('drawVermilionSeal(g, sealX, sealY, sealSz, sealSz, [seal], sd)');
    expect(showSrc).toContain("n >= 3 ? '叁' : '贰'");
    expect(showSrc).not.toContain('流派成势 · ${ai.name}(${n})');
    expect(hudSrc).toContain("this.hudPlates.setBuildPanel('hud.skills'");
    expect(hudSrc).not.toContain('${localize(s.name)}(${s.count})');
    expect(uiPlateSrc).toContain("language === 'en' ? '叁' : '叁'".replace("'叁' : '叁'", "'III' : '叁'"));

    // Zero programmer/AI-note phrases in player-facing copy modules
    const playerFiles = [
      'src/present/act/boons.ts',
      'src/present/act/weapons.ts',
      'src/present/act/skillInfo.ts',
      'src/present/act/manuals.ts',
      'src/present/act/keepsakes.ts',
      'src/present/act/meta.ts',
      'src/present/act/hideoutLines.ts',
      'src/present/act/stations.ts',
      'src/present/act/collectors.ts',
      'src/present/act/pauseMenu.ts',
      'src/present/act/show.ts',
    ];
    const banned = ['(6秒CD)', '体素雷柱', '零帧瞬接', '零帧取消', '普通战斗 ·', '不用打怪 ·', '原型到此', '出厂默认配置', '调参项', '无敌帧'];
    for (const f of playerFiles) {
      for (const word of banned) {
        expect(SRC[f], `${f} should not contain programmatic copy "${word}"`).not.toContain(word);
      }
    }
  });
});
