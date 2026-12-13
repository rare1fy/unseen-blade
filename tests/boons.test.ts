import { describe, expect, it, vi } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { ARCH_INFO, BOONS, BOON_CAP, TIER_NAMES, applyBoon, archCounts, boonFits, boonReady, boonTag, drawBoons, hasBoon, isBladeHit, migrateOwnedBoons, newPerks, tierOf, upgradeBoon, v, v2 } from '../src/present/act/boons';
import { fillVals, fillUpgradeVals } from '../src/present/act/cards';
import { entryOfBoon, entryOfManual, entryOfOwnedBoon } from '../src/present/act/skillFace';
import { MANUALS } from '../src/present/act/manuals';
import { WEAPON_ORDER } from '../src/present/act/weapons';
import FONT from '../ui/font.js';

vi.mock('../src/present/fx/fx', () => ({ trailSeg: vi.fn(), fxRing: vi.fn(), fxSparks: vi.fn(), fxSmoke: vi.fn() }));
vi.mock('../src/present/fx/skillFx', () => ({ fxAfterimage: vi.fn() }));
vi.mock('../src/present/fx/blocks', () => ({ addBlock: vi.fn() }));
vi.mock('../src/present/v2/overlay', () => ({ text: vi.fn(), textW: vi.fn(() => 0), icon: vi.fn() }));
vi.mock('../src/present/bestiary/battle', () => ({ BattleActor: class {} }));
vi.mock('../src/present/ronin/models', () => ({}));
vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/asm/registry', () => ({ LOCALES: { hj_village: {}, hj_field: {}, hj_temple: {} } }));
import { updateFoe, type Foe, type FoeWorld } from '../src/present/act/enemy';
import { firstRoom, roomOf, regionFirstRoom, doorsFrom, settleReward } from '../src/present/act/run';

// 16 张零操作耦合构筑秘传（4 流派 × 4 张，全武器 100% 通用）
const values: Array<[string, 'blood' | 'poise' | 'shadow' | 'gale', number[], number[]?]> = [
  ['bleed', 'blood', [1.2, 1.8, 2.5], [180, 240, 310]],
  ['behead', 'blood', [10, 14, 18], [20, 32, 45]],
  ['drink', 'blood', [2, 3, 5], [18, 24, 32]],
  ['bloodlust', 'blood', [18, 28, 40], [12, 20, 30]],
  ['sunder', 'poise', [25, 40, 60], [18, 28, 40]],
  ['exploit', 'poise', [28, 44, 62]],
  ['focusQi', 'poise', [35, 55, 80], [25, 40, 60]],
  ['heavyEdge', 'poise', [5, 7, 9], [3, 3, 3]],
  ['pin', 'shadow', [2.2, 3.0, 3.8]],
  ['shadowMark', 'shadow', [115, 165, 220]],
  ['shadowEcho', 'shadow', [45, 70, 95]],
  ['quickBreath', 'shadow', [30, 48, 70], [20, 35, 50]],
  ['swiftWind', 'gale', [14, 22, 32], [12, 18, 25]],
  ['wardQi', 'gale', [14, 22, 32], [12, 18, 25]],
  ['counterEdge', 'gale', [40, 65, 95]],
  ['momentum', 'gale', [6, 9, 13], [30, 45, 65]],
];

describe('秘传：零操作耦合纯构筑词条（四流派 × 四张）', () => {
  it('44 张全部 slot=null 且全武器通用（四流派各 9 张 + 8 张跨流派合璧，全武器均能凑满三件套）', () => {
    expect(BOONS.length).toBeGreaterThanOrEqual(40);
    expect(BOONS.length).toBe(44);
    expect(new Set(BOONS.map(b => b.id)).size).toBe(44);
    const pureByArch: Record<string, number> = {};
    let duoCount = 0;
    for (const b of BOONS) {
      expect(b.slot, b.id).toBeNull();
      if (b.arch2) duoCount++;
      else pureByArch[b.arch] = (pureByArch[b.arch] ?? 0) + 1;
      for (const wid of WEAPON_ORDER) expect(boonFits(b.id, wid), `${b.id}/${wid}`).toBe(true);
    }
    expect(pureByArch).toEqual({ blood: 9, poise: 9, shadow: 9, gale: 9 });
    expect(duoCount).toBe(8);
    expect(ARCH_INFO.shadow.name).toBe('影脉');
    expect(ARCH_INFO.gale.name).toBe('化劲');
  });

  it('效果一句、数值一行分开写：字库齐全、≤16 字、不混入按键词', () => {
    const chars = new Set((FONT as { chars: string }).chars);
    for (const b of BOONS) {
      expect(b.eff, b.id).toBeTruthy();
      expect(b.note, b.id).toBeTruthy();
      expect(b.desc).toEqual([b.eff, b.note]);
      // 87c2af1 plain-copy rewrite: behead reads 21 chars for clear mob vs boss distinction (was <= 16)
      expect([...b.eff].length, `${b.id}: ${b.eff}`).toBeLessThanOrEqual(22);
      expect(b.eff, b.id).not.toMatch(/[0-9{}%＋+]|按键|按住|按下/);
      expect(b.glyph).toHaveLength(10);
      for (const row of b.glyph) { expect(row).toHaveLength(10); expect(row).toMatch(/^[.#o]+$/); }
      for (const tier of [0, 1, 2]) {
        const filled = fillVals(b.note, b, tier);
        expect(filled, b.id).not.toMatch(/[{}]/);
        for (const c of filled) if (c.charCodeAt(0) > 0x7e && c !== '·') expect(chars.has(c), `${b.id} note: ${c}`).toBe(true);
      }
      for (const c of b.name + b.eff) if (c.charCodeAt(0) > 0x7e && c !== '·') expect(chars.has(c), `${b.id}: ${c}`).toBe(true);
    }
    expect(TIER_NAMES).toEqual(['凡品', '珍品', '绝品']);
    expect(boonTag(BOONS[0], 2)).toBe('绝品');
  });

  it('已收编进刀谱的旧改招秘传全部移出秘传池，旧存档可通过 migrateOwnedBoons 平滑迁移', () => {
    for (const id of ['bladeWind', 'spin', 'pierce', 'passCut', 'decoy', 'darts3', 'boomerang', 'twinDraw', 'burst', 'rift', 'vault', 'extra']) {
      expect(BOONS.some(b => b.id === id), id).toBe(false);
      const p = newPerks(); applyBoon(p, id, 2); expect(tierOf(p, id)).toBe(-1); expect(hasBoon(p, id)).toBe(false);
    }
    expect(migrateOwnedBoons({ bleed: 1, bladeWind: 2, passCut: 0, decoy: 1, darts3: 2 })).toEqual({
      bleed: 1,
      sunder: 2,
      counterEdge: 0,
      shadowMark: 1,
      shadowEcho: 2,
    });
  });

  it('抽卡不重复，全武器同享完整 44 张秘传池，满 7 张后仅抽已持升阶', () => {
    const p = newPerks(); BOONS.slice(0, 6).forEach(b => applyBoon(p, b.id));
    const picks = drawBoons('any', 60, () => 0, p);
    expect(picks).toHaveLength(BOONS.length);
    expect(new Set(picks.map(x => x.boon.id)).size).toBe(picks.length);
    for (const x of picks) {
      if (hasBoon(p, x.boon.id)) { expect(x.fromTier).toBe(0); expect(x.tier).toBe(1); }
      else expect(x.fromTier).toBeUndefined();
    }
    applyBoon(p, BOONS[6].id); expect(BOON_CAP).toBe(7);
    const fullUp = drawBoons('any', 3, () => 0, p);
    expect(fullUp).toHaveLength(3);
    expect(fullUp.every(x => hasBoon(p, x.boon.id) && x.fromTier === 0 && x.tier === 1)).toBe(true);
    for (let i = 0; i < 7; i++) applyBoon(p, BOONS[i].id, 2);
    expect(drawBoons('any', 3, () => 0, p)).toEqual([]);
    // All 4 weapons (including blunt & thunder) can draw all 44 boons!
    for (const wid of WEAPON_ORDER) {
      const drawn = drawBoons('any', 60, () => 0, newPerks(), undefined, null, null, wid).map(x => x.boon.id);
      expect(drawn, wid).toHaveLength(BOONS.length);
    }
    for (const [roll, tier] of [[0.69, 0], [0.7, 1], [0.949, 1], [0.95, 2], [0.999, 2]]) expect(drawBoons('any', 1, () => roll, newPerks())[0].tier).toBe(tier);
    expect(drawBoons('any', 2, () => 0.5, newPerks(), [0, 0, 1]).every(x => x.tier === 2)).toBe(true);
    expect(drawBoons('any', 0, Math.random, p)).toEqual([]);
  });

  it('磨刀只升档，重复拾取不会降档', () => {
    const p = newPerks(); expect(tierOf(p, 'sunder')).toBe(-1); expect(v(p, 'sunder')).toBe(0);
    applyBoon(p, 'sunder'); expect(tierOf(p, 'sunder')).toBe(0); expect(hasBoon(p, 'sunder')).toBe(true);
    expect(upgradeBoon(p, 'sunder')).toBe(true); expect(tierOf(p, 'sunder')).toBe(1);
    expect(upgradeBoon(p, 'sunder')).toBe(true); expect(tierOf(p, 'sunder')).toBe(2);
    expect(upgradeBoon(p, 'sunder')).toBe(false); applyBoon(p, 'sunder', 0); expect(tierOf(p, 'sunder')).toBe(2);
    expect(upgradeBoon(p, 'bleed')).toBe(false);
    expect(p.moves).toEqual({});
  });

  it.each(values)('%s 的三档主、辅数值准确', (id, _arch, primary, secondary) => {
    const p = newPerks(); const b = BOONS.find(b => b.id === id)!;
    for (const tier of [0, 1, 2]) {
      applyBoon(p, id, tier); expect(tierOf(p, id)).toBe(tier);
      expect(v(p, id)).toBe(primary[tier]); expect(b.vals?.[tier]).toBe(primary[tier]);
      expect(v2(p, id)).toBe(secondary?.[tier] ?? 0);
    }
  });

  it('卡面数值按档填、升阶直显旧值→新值、截脉点穴与趁虚文案清晰', () => {
    const b = (id: string) => BOONS.find(x => x.id === id)!;
    expect(fillVals(b('sunder').note, b('sunder'), 1)).toBe('削架势 +40% · 破甲易伤 +28%');
    expect(fillVals(b('pin').note, b('pin'), 2)).toBe('点穴定身 3.8秒 · 精英减半 · 首领短定并重削架势');
    expect(fillVals(b('wardQi').note, b('wardQi'), 0)).toBe('护盾 14 点 · 未破增伤 +12%');
    expect(fillUpgradeVals(b('sunder').note, b('sunder'), 0, 1)).toBe('削架势 +25% → 40% · 破甲易伤 +18% → 28%');
    expect(fillUpgradeVals(b('bleed').note, b('bleed'), 0, 1)).toBe('每层每秒失血 1.2 → 1.8 点 · 血爆伤 180% → 240%');
    expect(fillUpgradeVals(b('pin').note, b('pin'), 1, 2)).toBe('点穴定身 3秒 → 3.8秒 · 精英减半 · 首领短定并重削架势');

    const up = entryOfBoon(b('sunder'), 1, { poise: 1 }, 0);
    expect(up.tag).toBe('凡→珍');
    expect(up.badge?.text).toBe('品阶精进');
    expect(up.resNote).toBeUndefined();
    expect(up.steps).toBeNull();
    expect(up.upgrade?.diff).toContain('25% → 40%');
    expect(up.upgrade?.slotLabel).toBe('全招通用');
    const fresh = entryOfBoon(b('sunder'), 1, { poise: 1 });
    expect(fresh.tag).toBe('强化·珍');
    expect(fresh.steps).toBeNull();
    expect(fresh.slotBtn).toBeNull();
    const man = entryOfManual(MANUALS[0]);
    expect(man.tag).toBe('新招式');
  });

  it('哈迪斯2流派门保证：进入指定流派门时，三选一优先全给该流派秘传', () => {
    for (const arch of ['blood', 'poise', 'shadow', 'gale'] as const) {
      const picks = drawBoons('any', 3, () => 0.3, newPerks(), [0.7, 0.25, 0.05], null, arch);
      expect(picks).toHaveLength(3);
      expect(picks.every(p => p.boon.arch === arch || p.boon.arch2 === arch), arch).toBe(true);
    }
  });

  it('斩击类型含新刀谱派生（月牙/裂地/震岳/雷枪/断云/掠地/飞踹/寻声），不含飞镖与环境伤害', () => {
    for (const kind of ['k1', 'k2', 'k3', 'k4', 'k5', 'rel', 'rel2', 'plunge', 'launch', 'parry', 'echo', 'pass', 'overhead', 'chase', 'wave', 'rift', 'burst', 'pierce', 'acut', 'swoop', 'kick', 'stomp']) {
      expect(isBladeHit(kind), kind).toBe(true);
    }
    for (const kind of ['dart', 'wind', 'school', 'wall', 'prop', 'dcut', 'arrow']) {
      expect(isBladeHit(kind), kind).toBe(false);
    }
  });
});

describe('哈迪斯2强化节奏与可见门奖励', () => {
  it('只带碎甲进血刃门，不能同时只给嗜血、血雾、凝煞。保留原有品阶和抽取次数', () => {
    const p = newPerks();
    applyBoon(p, 'sunder');
    const rolls = [0.35, 0.07, 0.35, 0.88, 0.51, 0.96];
    const picks = drawBoons('any', 3, () => rolls.shift()!, p, undefined, null, 'blood');
    expect(rolls).toHaveLength(0);
    expect(picks.map(c => c.tier)).toEqual([0, 1, 2]);
    expect(picks.slice(0, 2).map(c => c.boon.id)).toEqual(['bloodlust', 'bloodMist']);
    expect(['bleed', 'arteryCut', 'behead', 'drink', 'scarVow', 'shatterBleed', 'galeBleed']).toContain(picks[2].boon.id);
  });
  it('已有流血来源时保留整手联动，换门不靠流派计数猜前置', () => {
    const p = newPerks();
    applyBoon(p, 'bleed', 2);
    const rolls = [0.20, 0.07, 0.22, 0.88, 0.35, 0.96];
    const picks = drawBoons('any', 3, () => rolls.shift()!, p, undefined, null, 'blood');
    expect(picks.map(c => c.boon.id)).toEqual(['bloodlust', 'bloodMist', 'clotBurst']);
    expect(boonReady(p, 'bloodWard')).toBe(false);
    applyBoon(p, 'bloodlust');
    expect(boonReady(p, 'bloodWard')).toBe(true);
    expect(boonReady(p, 'crimsonShade')).toBe(true);
  });

  it('辨别流血与血爆、挂印与影爆，不能让缺少来源的两张合璧互相充当前置', () => {
    const p = newPerks();
    for (const id of ['shadowEcho', 'windShield', 'galeBleed'] as const) expect(boonReady(p, id)).toBe(true);
    applyBoon(p, 'galeBleed');
    expect(boonReady(p, 'bloodlust')).toBe(true);
    expect(boonReady(p, 'bloodMist')).toBe(false);
    applyBoon(p, 'crimsonShade');
    expect(boonReady(p, 'bloodMist')).toBe(true);
    const s = newPerks();
    applyBoon(s, 'crimsonShade');
    expect(boonReady(s, 'thunderMark')).toBe(false);
    applyBoon(s, 'phantomStep');
    expect(boonReady(s, 'thunderMark')).toBe(true);
    expect(boonReady(s, 'darkSnare')).toBe(false);
    applyBoon(s, 'thunderMark');
    expect(boonReady(s, 'darkSnare')).toBe(true);
    expect(boonReady(s, 'shadowBreak')).toBe(false);
    applyBoon(s, 'pin');
    expect(boonReady(s, 'shadowBreak')).toBe(true);
  });

  it('已有一门重抽或转入任意流派都能选到当下可用的牌，不挤掉流派和品质保底', () => {
    let seed = 72191;
    const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
    const p = newPerks();
    applyBoon(p, 'sunder');
    const dormant = ['bloodlust', 'bloodMist', 'clotBurst', 'crimsonStep', 'bloodWard', 'darkSnare', 'shadowBreak', 'thunderMark', 'crimsonShade'];
    for (const arch of ['blood', 'poise', 'shadow', 'gale', null] as const) {
      for (let i = 0; i < 128; i++) {
        const cards = drawBoons('any', 3, random, p, [0, 0.72, 0.28], 'shadow', arch);
        expect(new Set(cards.map(c => c.boon.id)).size).toBe(3);
        expect(cards.every(c => !arch || c.boon.arch === arch || c.boon.arch2 === arch)).toBe(true);
        expect(cards.every(c => c.tier >= 1)).toBe(true);
        expect(cards.some(c => !dormant.includes(c.boon.id))).toBe(true);
      }
    }
  });

  it('裂甲见血兼计两派，秘传页及升阶都显示血刃已成势，不多算升阶为第三张', () => {
    const p = newPerks();
    const duo = BOONS.find(b => b.id === 'shatterBleed')!;
    const first = BOONS.find(b => b.id === 'bleed')!;
    applyBoon(p, first.id);
    applyBoon(p, duo.id);
    const counts = archCounts(p);
    expect(counts).toMatchObject({ blood: 2, poise: 1 });
    for (const b of [first, duo]) {
      const entry = entryOfOwnedBoon(b, 0, counts);
      expect(entry.badge?.text).toBe('血刃 · 贰重成势');
      expect(entry.resNote).toBe('成势 · ' + ARCH_INFO.blood.b2);
    }
    expect(entryOfBoon(duo, 1, counts, 0).resNote).toBe('成势 · ' + ARCH_INFO.blood.b2);
    applyBoon(p, 'sunder');
    applyBoon(p, 'drink');
    const entry = entryOfOwnedBoon(duo, 0, archCounts(p));
    expect(entry.archName).toBe('破势×血刃');
    expect(entry.resNote).toBe('极势 · ' + ARCH_INFO.blood.b3);
  });
  it('已有构筑后，随机三选一可以继续联动、转向或升阶，无固定升阶位', () => {
    const p = newPerks();
    applyBoon(p, 'bleed');
    const seen = new Set<string>();
    const upgrades = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const picks = drawBoons('any', 3, () => i / 200, p);
      expect(new Set(picks.map(c => c.boon.id)).size).toBe(3);
      picks.forEach(c => seen.add(c.boon.id));
      upgrades.add(picks.findIndex(c => c.fromTier != null));
    }
    expect(seen.has('bloodlust')).toBe(true);
    expect(seen.has('pin')).toBe(true);
    expect(upgrades.has(-1)).toBe(true);
    expect(upgrades.has(0)).toBe(true);
  });
  it('单章和独行第一间给流派秘传，死士房给重赏资源或珍绝秘传', () => {
    for (const mode of ['chapter', 'gauntlet'] as const) for (const x of [0, 0.3, 0.6, 0.99]) {
      const fr = firstRoom(() => x, 'south', 0, mode).reward;
      expect(fr?.k).toBe('boon');
      expect(fr && fr.k === 'boon' && fr.arch).toBeTruthy();
    }
    expect(roomOf('elite', 2, () => 0.1).reward).toEqual({ k: 'meta', iron: 6, herb: 6 });
    const er = roomOf('elite', 2, () => 0.6).reward;
    expect(er?.k).toBe('boon');
    expect(er && er.k === 'boon' && er.arch).toBeTruthy();
  });
  it('携带上限 7 张：死士房按 30% 残铁药引 / 70% 秘传（含升阶）分配；满 7 张后乱兵房不出秘传门', () => {
    const some = { boons: 3, ups: 2 }, full = { boons: BOON_CAP, ups: 4 }, maxed = { boons: BOON_CAP, ups: 0 };
    expect(roomOf('elite', 2, () => 0.1, 0, some).reward).toEqual({ k: 'meta', iron: 6, herb: 6 });
    expect(roomOf('elite', 2, () => 0.45, 0, some).reward?.k).toBe('boon');
    expect(roomOf('elite', 2, () => 0.8, 0, some).reward?.k).toBe('boon');
    expect(roomOf('elite', 2, () => 0.45, 1, full).reward).toEqual({ k: 'boon' });
    expect(roomOf('elite', 2, () => 0.8, 1, full).reward).toEqual({ k: 'boon' });
    expect(roomOf('elite', 2, () => 0.45, 0, maxed).reward).toEqual({ k: 'coins', n: 40 });
    for (let i = 0; i < 200; i++) expect(roomOf('fight', 2, () => (i + 0.5) / 200, 0, full).reward?.k).not.toBe('boon');
    expect(regionFirstRoom(1, () => 0.3, 'south', 'chapter').reward?.k).toBe('boon');
    expect(regionFirstRoom(1, () => 0.3, 'south', 'gauntlet').reward).toEqual({ k: 'meta', iron: 6, herb: 6 });
    expect(regionFirstRoom(2, () => 0.3, 'south', 'gauntlet').reward).toEqual({ k: 'manual' });
    expect(regionFirstRoom(3, () => 0.3, 'south', 'gauntlet').reward?.k).toBe('coins');
    expect(regionFirstRoom(4, () => 0.3, 'south', 'gauntlet').reward?.k).toBe('coins');
    for (let s = 0; s < 40; s++) { let k = s * 7 + 1; const rnd = () => { k = (k * 1103515245 + 12345) % 2147483648; return k / 2147483648; };
      expect(doorsFrom(3, ['fight', 'fight', 'elite', 'fight'], rnd, 0, { mode: 'gauntlet', boons: 1, ups: 0 }).some(d => d.type === 'shop')).toBe(true); }
  });
  it('乱兵房按模式分配节点占比（单章 45% 秘传加速构筑；千里独行 30% 残铁药引 / 10% 秘传）；非战斗房无清场奖励', () => {
    const n = 2000;
    const chSeen: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n, rw = roomOf('fight', 2, () => x).reward!;
      chSeen[rw.k] = (chSeen[rw.k] ?? 0) + 1;
      if (rw.k === 'boon') expect(rw.arch).toBeTruthy();
    }
    expect(chSeen.manual ?? 0).toBe(0);
    expect(chSeen.boon / n).toBeGreaterThan(0.42); expect(chSeen.boon / n).toBeLessThan(0.48);
    expect(chSeen.meta).toBeGreaterThan(0); expect(chSeen.coins).toBeGreaterThan(0); expect(chSeen.maxHp).toBeGreaterThan(0); expect(chSeen.heal).toBeGreaterThan(0);

    const gSeen: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n, rw = roomOf('fight', 2, () => x, 0, { boons: 0, ups: 0, mode: 'gauntlet' }).reward!;
      gSeen[rw.k] = (gSeen[rw.k] ?? 0) + 1;
      if (rw.k === 'boon') expect(rw.arch).toBeTruthy();
    }
    expect(gSeen.manual ?? 0).toBe(0);
    expect(gSeen.boon / n).toBeGreaterThan(0.08); expect(gSeen.boon / n).toBeLessThan(0.13);
    expect(gSeen.meta / n).toBeGreaterThan(0.27); expect(gSeen.meta / n).toBeLessThan(0.33);
    expect(gSeen.heal / n).toBeGreaterThan(0.17);
    expect(gSeen.coins).toBeGreaterThan(0); expect(gSeen.maxHp).toBeGreaterThan(0);
    for (const t of ['shop', 'rest', 'boon', 'boss'] as const) expect(roomOf(t, 2, Math.random).reward).toBeNull();
  });
  it('act-199 门是提前一间画好的：手牌后来满了，乱兵门转铜钱、死士门在可升阶时转无流派秘传升阶、全绝品时转铜钱', () => {
    const door = (type: 'fight' | 'elite' | 'shop', reward: ReturnType<typeof roomOf>['reward'], region = 2) => ({ type, locale: 'x', reward, waves: [], region });
    const boon = { k: 'boon' as const, arch: 'blood' as const };
    expect(settleReward(door('elite', boon), { boons: BOON_CAP - 1, ups: 3 })).toBe(boon);
    expect(settleReward(door('fight', boon), { boons: 0, ups: 0 })).toBe(boon);
    expect(settleReward(door('elite', boon), { boons: BOON_CAP, ups: 2 })).toEqual({ k: 'boon' });
    expect(settleReward(door('elite', boon), { boons: BOON_CAP, ups: 0 })).toEqual({ k: 'coins', n: 56 });
    expect(settleReward(door('fight', boon), { boons: BOON_CAP, ups: 2 })).toEqual({ k: 'coins', n: 46 });
    expect(settleReward(door('elite', { k: 'up' } as never), { boons: 4, ups: 0 })).toEqual({ k: 'boon' });
    expect(settleReward(door('elite', { k: 'up' } as never), { boons: BOON_CAP, ups: 0 })).toEqual({ k: 'coins', n: 56 });
    expect(settleReward(door('elite', { k: 'up' } as never), { boons: 4, ups: 1 })).toEqual({ k: 'boon' });
    const heal = { k: 'heal' as const };
    expect(settleReward(door('fight', heal), { boons: BOON_CAP, ups: 0 })).toBe(heal);
    expect(settleReward(door('shop', null), { boons: BOON_CAP, ups: 0 })).toBeNull();
  });
});

const pos = () => new Vector3();
function foe(kind: Foe['kind'] = 'dummy', hp = 10): Foe {
  return { kind, hp, maxHp: 10, pos: pos(), vel: pos(), st: 'move', tele: null, extra: [], inv: 0, bleed: 2, bleedT: 0, bleedTick: 0, bleedDrop: 0, sunderT: 3,
    wob: { x: 0, z: 0, vx: 0, vz: 0 }, a: { root: new Object3D(), chest: pos, tint: vi.fn(), hurt: vi.fn(), hit: vi.fn(), play: vi.fn(), setRunning: vi.fn() } } as unknown as Foe;
}
function world(f: Foe): FoeWorld {
  return { foes: [f], heroPos: pos(), heroR: 0.4, heroY: 0, heroAlive: true, heroDodge: false, arrows: [], hurtHero: vi.fn(), killFoe: vi.fn(), bleedDamage: vi.fn(() => 3), bleedSpill: vi.fn(), dodged: vi.fn(), arrowHit: vi.fn(), clamp: vi.fn() };
}
describe('放血结算', () => {
  it('每秒结算、每 0.4 秒滴血，三秒未斩清层', () => {
    const f = foe(), w = world(f); updateFoe(f, w, 1);
    expect(w.bleedDamage).toHaveBeenCalledTimes(1); expect(w.bleedSpill).toHaveBeenCalledTimes(2);
    updateFoe(f, w, 2); expect(f.bleed).toBe(0); expect(f.bleedT).toBe(3);
    expect(w.bleedDamage).toHaveBeenCalledTimes(3);
  });
  it('出血致死走正常杀敌钩子', () => {
    const f = foe('bandit', 3), w = world(f); updateFoe(f, w, 1);
    expect(f.st).toBe('dead'); expect(w.killFoe).toHaveBeenCalledTimes(1);
  });
});
