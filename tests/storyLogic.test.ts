import { describe, it, expect } from 'vitest';
import { fresh } from '../src/present/act/profile';
import voiceSrc from '../src/audio/voice.ts?raw';
import {
  PRO_AMBUSH, PRO_CUIXUAN, PRO_FALL, PRO_DAWN, PRO_WAKE, DUWU_BONDS,
  DUWU_MISSING, DUWU_MISSING_CART, DUWU_MISSING_GATE_CUT, DUWU_MISSING_GATE_VOW,
  DUWU_MEMORIAL_INTRO, DUWU_ROAD_1, DUWU_ROAD_2,
  NORTH_CLUE_1, NORTH_CLUE_2, NORTH_GEN_3, NORTH_GEN_4,
  DUWU_DIE_NORTH, DUWU_DIE_NORTH_A, DUWU_DIE_NORTH_B,
  CH_BEFORE, CH_AFTER, NORTH_BEFORE, NORTH_AFTER,
  ENDING, ENDING_A_NO_DUWU, ENDING_C_NO_DUWU, NORTH_ENDING, NORTH_ENDING_CLEARED, TRUE_ENDING,
  DEATH_SUNAO_AFTER_DUWU, DEATH_SUNAO_WALL_LINES, DUWU_TALLY_LINES, duwuDeathTallyLine,
  DEATH_BIG_CHAR, DEATH_SUBTITLES_ALIVE, DEATH_SUBTITLE_NO_DUWU_WALL, pickDeathSubtitle,
  availableEndings, hasDeepWarmth, southernHomecoming, deathLine,
  GEN_BEFORE, GEN_AFTER,
  ARRIVAL_FENG, ARRIVAL_HUANYUE, ARRIVAL_LUZHAO, ARRIVAL_BY_ZONE,
  ARRIVAL_FENG_FIELD, ARRIVAL_HUANYUE_FIELD, ARRIVAL_LUZHAO_FIELD, ARRIVAL_FIELD_BY_NPC,
  npcBondTier, pickNpcLine, pickMealOffer,
  UP_TALK, POOR_TALK, MEAL_TALK,
} from '../src/present/act/scripts';
import { MEAL_OFFER_T0, NPC_TIER_LINES } from '../src/present/act/hideoutLines';
import { HIDEOUT_ZONES, zoneMonumentLabels } from '../src/present/act/hideoutProgress';
import SCRIPT_DATA from '../src/present/act/scriptData.json';
import type { Line } from '../src/present/act/dialogue';

function collectSpokenLines(lines: ReadonlyArray<Line>): Array<{ who: string; text: string }> {
  const out: Array<{ who: string; text: string }> = [];
  for (const l of lines) {
    if (l.who && l.text) out.push({ who: l.who, text: l.text });
    if (l.choices) {
      for (const opt of l.choices) {
        if (opt.reply) out.push(...collectSpokenLines(opt.reply));
      }
    }
  }
  return out;
}

describe('act-246: 剧情逻辑、选项反应与 NPC 慢热三阶关系', () => {
  it('杜五失踪期间不回窑迎门或记账，仍保留归窑动作和风雪题词', () => {
    const missing = southernHomecoming('missing');
    expect(missing.welcome.map(l => l.who)).toEqual(['jiangjin']);
    expect(missing.farewell.map(l => l.who)).toEqual(['caption']);
    expect(missing.hearth.some(l => l.who === 'duwu' || l.text.includes('到死'))).toBe(false);
    expect(missing.hearth.flatMap(l => l.action ? [l.action.verb] : [])).toEqual(['解开蒙眼布', '捧起热汤']);
    expect(southernHomecoming('present').welcome.some(l => l.who === 'duwu')).toBe(true);
    expect(southernHomecoming('dead').hearth).toEqual(ENDING_C_NO_DUWU);
    for (const who of ['duwu', 'sunao', 'fengtiebi']) for (let i = 0; i < 100; i++) {
      const [line] = deathLine(who, () => i / 100, true);
      expect(line.who).not.toBe('duwu');
      expect(line.text).not.toContain('杜五');
    }
  });
  it('杜五两次送饭不预设羁绊称呼，接饼动作衔接递饼与收下', () => {
    const food = [...DUWU_ROAD_1, ...DUWU_ROAD_2].filter(l => l.who === 'duwu');
    expect(food).toHaveLength(6);
    expect(food.some(l => /白哥|六百/.test(l.text))).toBe(false);
    const handoff = DUWU_ROAD_2.findIndex(l => l.action?.verb === '接过胡饼');
    expect(DUWU_ROAD_2[handoff - 1].text).toContain('胡饼');
    expect(DUWU_ROAD_2[handoff + 1].who).toBe('jiangjin');
    expect(DUWU_ROAD_2[handoff + 1].text).toContain('收下');
  });
  it('序章三幕（伏兵/崔玄/初醒）不再出现错位台词、瞬熟「白哥」或超前知道「寒山刀」', () => {
    const ambChoices = PRO_AMBUSH.find(l => l.choices)?.choices ?? [];
    expect(ambChoices.map(c => c.id)).toEqual(['amb_cold', 'amb_warn', 'amb_draw']);
    // 嘴硬与警告分支都必须有伏兵恼羞反击台词，不会静默跳走
    expect(ambChoices[0].reply?.some(r => r.who === 'sentry2')).toBe(true);
    expect(ambChoices[1].reply?.some(r => r.who === 'sentry2')).toBe(true);

    const cxChoices = PRO_CUIXUAN.find(l => l.choices)?.choices ?? [];
    const cxBlood = cxChoices.find(c => c.id === 'cx_blood');
    const cxSilent = cxChoices.find(c => c.id === 'cx_silent');
    // 讨血债分支绝不再错用「好灵的耳朵」；只有沉默听声分支才触发「好灵的耳朵」
    expect(cxBlood?.reply?.some(r => r.text.includes('好灵的耳朵'))).toBe(false);
    expect(cxBlood?.reply?.some(r => r.text.includes('口气不小'))).toBe(true);
    expect(cxSilent?.reply?.some(r => r.text.includes('好灵的耳朵'))).toBe(true);

    const wakeAll = collectSpokenLines(PRO_WAKE);
    // 刚醒时杜五绝不直接喊「白哥」，也不应提前认识「寒山刀」
    expect(wakeAll.some(l => l.who === 'duwu' && l.text.includes('白哥'))).toBe(false);
    expect(wakeAll.some(l => l.who === 'duwu' && l.text.includes('寒山刀'))).toBe(false);
    // 问「第一个拿刀的在哪」应由孙媪交代石雷线索，且喝汤分支也必须保留孙媪红炭验伤与问名过渡
    const wakeChoices = PRO_WAKE.flatMap(l => l.choices ?? []);
    const drinkReply = wakeChoices.find(c => c.id === 'wake_drink')?.reply ?? [];
    expect(drinkReply.some(l => l.who === 'sunao' && l.text.includes('红炭'))).toBe(true);
    expect(drinkReply.some(l => l.who === 'jiangjin' && l.text.includes('刘白'))).toBe(true);
    const whoReply = wakeChoices.find(c => c.id === 'wake_who')?.reply ?? [];
    expect(whoReply.some(l => l.who === 'sunao' && l.text.includes('石雷'))).toBe(true);
  });

  it('全库玩家可见台词与据点指引已彻底清除「桓越」「断发」与旧「这酒呛嗓子」穿帮', () => {
    const combined = [
      ...collectSpokenLines(PRO_AMBUSH),
      ...collectSpokenLines(PRO_CUIXUAN),
      ...collectSpokenLines(PRO_WAKE),
      ...DUWU_BONDS.flatMap(collectSpokenLines),
      ...collectSpokenLines(ARRIVAL_FENG),
      ...collectSpokenLines(ARRIVAL_HUANYUE),
      ...collectSpokenLines(ARRIVAL_LUZHAO),
      ...collectSpokenLines(ARRIVAL_FENG_FIELD),
      ...collectSpokenLines(ARRIVAL_HUANYUE_FIELD),
      ...collectSpokenLines(ARRIVAL_LUZHAO_FIELD),
      ...Object.values(SCRIPT_DATA).flat(),
    ].map(l => l.text).join('\n');

    expect(combined).not.toContain('桓越');
    expect(combined).not.toContain('断发之仇');
    expect(combined).not.toContain('呛嗓子');
    expect(combined).not.toContain('恩公');
    expect(JSON.stringify(HIDEOUT_ZONES)).not.toContain('桓越');
    expect(JSON.stringify(NPC_TIER_LINES)).not.toContain('桓越');
    expect(JSON.stringify(NPC_TIER_LINES)).not.toContain('断发之仇');
    expect(MEAL_TALK.after.wine).toContain('老姜配红枣');
  });

  it('五位据点 NPC 均具备 Lv0/Lv1/Lv2 三阶慢热关系，且初阶尊重序章选择记忆不自相矛盾', () => {
    const p = fresh();
    expect(npcBondTier('duwu', p)).toBe(0);
    expect(npcBondTier('sunao', p)).toBe(0);
    expect(npcBondTier('fengtiebi', p)).toBe(0);
    expect(npcBondTier('huanyue', p)).toBe(0);
    expect(npcBondTier('luzhao', p)).toBe(0);

    // 序章选了「不喝」：初阶杜五绝不提「喝了俺的汤」，且招呼挑干粮时只称「刘兄弟」不喊「白哥」
    p.seen['choice_wake_refuse'] = 1;
    for (let i = 0; i < 12; i++) {
      const line = pickNpcLine('duwu', p);
      expect(line).not.toContain('白哥');
      expect(line).not.toContain('热汤还留着半锅');
      const offer = pickMealOffer(p);
      expect(offer).not.toContain('白哥');
    }

    // 序章选了「喝了」：初阶杜五与孙媪都会记得喝汤这件事，但仍维持初识分寸
    const pDrink = fresh();
    pDrink.seen['choice_wake_drink'] = 1;
    const duwuDrinkSet = new Set(Array.from({ length: 120 }, () => pickNpcLine('duwu', pDrink)));
    expect([...duwuDrinkSet].some(s => s.includes('热汤还留着半锅'))).toBe(true);
    expect([...duwuDrinkSet].every(s => !s.includes('白哥'))).toBe(true);
    const sunaoDrinkSet = new Set(Array.from({ length: 120 }, () => pickNpcLine('sunao', pDrink)));
    expect([...sunaoDrinkSet].some(s => s.includes('活人烟火气'))).toBe(true);

    // 经历羁绊①「补破袄改口」后，杜五升入 Lv1，此后才自然改口「白哥」
    p.seen['duwu_bond_1'] = 1;
    expect(npcBondTier('duwu', p)).toBe(1);
    const offerLv1 = new Set(Array.from({ length: 120 }, () => pickMealOffer(p)));
    expect([...offerLv1].some(s => s.includes('白哥'))).toBe(true);

    // 三大新人随出战与讨债进度逐阶升温到 Lv2；杜五必须经历羁绊②才会升入 Lv2（绝不单靠打 Boss 跳级）
    p.runs = 4;
    p.seen['ch1_boss_after'] = 1;
    p.seen['ch2_boss_after'] = 1;
    p.seen['ch3_boss_after'] = 1;
    expect(npcBondTier('duwu', p)).toBe(1);
    p.seen['duwu_bond_2'] = 1;
    expect(npcBondTier('duwu', p)).toBe(2);
    expect(npcBondTier('sunao', p)).toBe(2);
    expect(npcBondTier('fengtiebi', p)).toBe(2);
    expect(npcBondTier('huanyue', p)).toBe(2);
    expect(npcBondTier('luzhao', p)).toBe(2);
  });

  it('三大新人入驻演出均包含完整来龙去脉与 2 选 1 互动分支，且所有新旧核心台词均已在 voice.ts 建档', () => {
    for (const [zone, lines] of Object.entries(ARRIVAL_BY_ZONE)) {
      const choiceLine = lines.find(l => l.choices && l.choices.length >= 2);
      expect(choiceLine, `zone ${zone} 必须包含玩家互动选项`).toBeTruthy();
      for (const opt of choiceLine!.choices!) {
        expect(opt.reply && opt.reply.length >= 2, `zone ${zone}/${opt.id} 必须有完整回应台词`).toBe(true);
      }
    }

    for (const [npc, lines] of Object.entries(ARRIVAL_FIELD_BY_NPC)) {
      const choiceLine = lines.find(l => l.choices && l.choices.length >= 2);
      expect(choiceLine, `field newcomer ${npc} 必须包含玩家互动选项`).toBeTruthy();
      for (const opt of choiceLine!.choices!) {
        expect(opt.reply && opt.reply.length >= 2, `field newcomer ${npc}/${opt.id} 必须有完整回应台词`).toBe(true);
      }
    }

    // act-252: 野外初遇完成后，回据点工碑应自动切换为熟络落成文案而非陌生来客文案
    const pMet = fresh();
    expect(zoneMonumentLabels('forge', pMet).alreadyMet).toBe(false);
    expect(zoneMonumentLabels('forge', pMet).beacon).toContain('窑口来客');
    pMet.seen['met_fengtiebi'] = 1;
    pMet.seen['met_huanyue'] = 1;
    pMet.seen['met_luzhao'] = 1;
    expect(zoneMonumentLabels('forge', pMet)).toMatchObject({ alreadyMet: true, beacon: '古窑锻坊 · 冯师叔已至' });
    expect(zoneMonumentLabels('rack', pMet)).toMatchObject({ alreadyMet: true, beacon: '文家刀廊 · 韩越已扛架来' });
    expect(zoneMonumentLabels('garden', pMet)).toMatchObject({ alreadyMet: true, beacon: '东桥药圃 · 卢昭已整田' });

    // 读取 voice.ts 与 scriptData.json，校验所有新剧本和慢热池台词都在 voice 注册表中且 MP3 文件物理存在
    const voiceFiles = import.meta.glob('../src/assets/voice/*/*.mp3', { query: '?url', import: 'default', eager: true });
    const registered = new Set<string>();
    const missingMp3: string[] = [];
    for (const [sec, rows] of Object.entries(SCRIPT_DATA as Record<string, Array<{ who: string; text: string }>>)) {
      rows.forEach((r, i) => {
        const dir = r.who === 'sentry2' ? 'sentry' : r.who;
        const p = `../src/assets/voice/${dir}/${sec}_${i}.mp3`;
        if (p in voiceFiles) registered.add(`${r.who}|${r.text}`);
      });
    }
    const extraRe = /\[\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\]/g;
    let m: RegExpExecArray | null;
    while ((m = extraRe.exec(voiceSrc)) !== null) {
      const dir = m[1] === 'sentry2' ? 'sentry' : m[1];
      const p = `../src/assets/voice/${dir}/${m[2]}.mp3`;
      if (p in voiceFiles) registered.add(`${m[1]}|${m[3]}`);
      else missingMp3.push(`${dir}/${m[2]}.mp3`);
    }
    expect(missingMp3, 'EXTRA_VOICES 中所有 MP3 文件必须物理存在').toEqual([]);

    const mustBeVoiced: Array<{ who: string; text: string }> = [
      ...collectSpokenLines(PRO_AMBUSH),
      ...collectSpokenLines(PRO_CUIXUAN),
      ...collectSpokenLines(PRO_WAKE),
      ...DUWU_BONDS.flatMap(collectSpokenLines),
      ...collectSpokenLines(ARRIVAL_FENG),
      ...collectSpokenLines(ARRIVAL_HUANYUE),
      ...collectSpokenLines(ARRIVAL_LUZHAO),
      ...collectSpokenLines(ARRIVAL_FENG_FIELD),
      ...collectSpokenLines(ARRIVAL_HUANYUE_FIELD),
      ...collectSpokenLines(ARRIVAL_LUZHAO_FIELD),
      ...MEAL_OFFER_T0.map(text => ({ who: 'duwu', text })),
      ...(UP_TALK.fengtiebi ?? []).map(text => ({ who: 'fengtiebi', text })),
      ...(UP_TALK.sunao ?? []).map(text => ({ who: 'sunao', text })),
      ...(POOR_TALK.fengtiebi ? [{ who: 'fengtiebi', text: POOR_TALK.fengtiebi }] : []),
      ...(POOR_TALK.sunao ? [{ who: 'sunao', text: POOR_TALK.sunao }] : []),
      { who: 'duwu', text: '刘兄弟，热汤还留着半锅，要出门前尽管盛。' },
      { who: 'sunao', text: '肯喝那傻小子的汤，倒算还留着半口活人烟火气。' },
      { who: 'sunao', text: '嘴上不肯喝外人的汤，倒记得杜五替你付的药钱。' },
      ...Object.entries(NPC_TIER_LINES).flatMap(([who, tiers]) =>
        tiers.flat().map(text => ({ who, text })),
      ),
      ...DUWU_TALLY_LINES.map(text => ({ who: 'duwu', text })),
      ...DEATH_SUNAO_WALL_LINES.map(text => ({ who: 'sunao', text })),
      ...collectSpokenLines(NORTH_ENDING_CLEARED),
    ];

    const missingVoice = mustBeVoiced
      .filter(item => !registered.has(`${item.who}|${item.text}`))
      .map(item => `${item.who}|${item.text}`);
    expect(missingVoice, '所有核心剧情、选项分支与三阶据点台词都必须已注册配音').toEqual([]);
  });

  it('act-255: 全流程剧情彻底去旁白化（零干瘪 act 旁白框），关键演出配有底特律式滑动交互且 100% 保留完整配音', () => {
    const allStoryScenes: Record<string, ReadonlyArray<Line>> = {
      PRO_AMBUSH, PRO_CUIXUAN, PRO_FALL, PRO_DAWN, PRO_WAKE,
      DUWU_MISSING, DUWU_MISSING_CART, DUWU_MISSING_GATE_CUT, DUWU_MISSING_GATE_VOW,
      DUWU_MEMORIAL_INTRO, DUWU_ROAD_1, DUWU_ROAD_2,
      NORTH_CLUE_1, NORTH_CLUE_2, NORTH_GEN_3, NORTH_GEN_4,
      DUWU_DIE_NORTH, DUWU_DIE_NORTH_A, DUWU_DIE_NORTH_B,
      ENDING_A: ENDING.a, ENDING_B: ENDING.b, ENDING_C: ENDING.c,
      ENDING_A_NO_DUWU, ENDING_C_NO_DUWU, NORTH_ENDING, TRUE_ENDING,
      ARRIVAL_FENG, ARRIVAL_HUANYUE, ARRIVAL_LUZHAO,
      ARRIVAL_FENG_FIELD, ARRIVAL_HUANYUE_FIELD, ARRIVAL_LUZHAO_FIELD,
      ...Object.fromEntries(CH_BEFORE.map((s, i) => [`CH_BEFORE_${i + 1}`, s])),
      ...Object.fromEntries(CH_AFTER.map((s, i) => [`CH_AFTER_${i + 1}`, s])),
      ...Object.fromEntries(NORTH_BEFORE.map((s, i) => [`NORTH_BEFORE_${i + 1}`, s])),
      ...Object.fromEntries(NORTH_AFTER.map((s, i) => [`NORTH_AFTER_${i + 1}`, s])),
      ...Object.fromEntries(GEN_BEFORE.map((s, i) => [`GEN_BEFORE_${i + 1}`, s])),
      ...Object.fromEntries(GEN_AFTER.map((s, i) => [`GEN_AFTER_${i + 1}`, s])),
      ...Object.fromEntries(DUWU_BONDS.map((s, i) => [`DUWU_BOND_${i + 1}`, s])),
    };

    // 1. 全流程绝不允许残存任何干瘪的 who:'act' 文字旁白（仅有 action 互动节点允许使用 who:'act', text:''）
    const residualNarration: string[] = [];
    for (const [name, lines] of Object.entries(allStoryScenes)) {
      for (const l of lines) {
        if (l.who === 'act' && l.text.trim().length > 0) {
          residualNarration.push(`${name}: ${l.text}`);
        }
      }
    }
    expect(residualNarration, '全流程剧情脚本不得残留任何文字旁白框').toEqual([]);

    // 2. 重点演出必须配有对应底特律式滑动交互
    const verbs = (lines: ReadonlyArray<Line>) => lines.map(l => l.action?.verb).filter(Boolean);
    expect(verbs(DUWU_MISSING)).toEqual(['俯身验车', '斩断铁链']);
    expect(verbs(DUWU_DIE_NORTH)).toEqual(['扑雪扶住他', '起身按刀']);
    expect(verbs(DUWU_ROAD_2)).toEqual(['接过胡饼']);
    expect(verbs(NORTH_CLUE_2)).toEqual(['服散攥袖']);
    expect(CH_AFTER.slice(0, 4).map(verbs)).toEqual([['按灰抹喉'], ['横刃断颈'], ['一刀断喉'], ['挥刀了结']]);
    expect(NORTH_AFTER.map(verbs)).toEqual([['斩栅入谷'], ['断喉夺令'], ['拔刃斩甲'], ['一刀落定']]);
    expect(verbs(ENDING.b)).toEqual(['归鞘放刀']);
    expect(verbs(ENDING.c)).toEqual(['解开蒙眼布', '捧起热汤']);
    expect(verbs(TRUE_ENDING)).toEqual(['摘下蒙眼布']);

    // 3. 去旁白化后的全部主支线角色台词必须 100% 映射至物理 MP3 配音文件
    const voiceFiles = import.meta.glob('../src/assets/voice/*/*.mp3', { query: '?url', import: 'default', eager: true });
    const registered = new Set<string>();
    for (const [sec, rows] of Object.entries(SCRIPT_DATA as Record<string, Array<{ who: string; text: string }>>)) {
      rows.forEach((r, i) => {
        const dir = r.who === 'sentry2' ? 'sentry' : r.who;
        if (`../src/assets/voice/${dir}/${sec}_${i}.mp3` in voiceFiles) registered.add(`${r.who}|${r.text}`);
      });
    }
    const extraRe = /\[\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\]/g;
    let m: RegExpExecArray | null;
    while ((m = extraRe.exec(voiceSrc)) !== null) {
      const dir = m[1] === 'sentry2' ? 'sentry' : m[1];
      if (`../src/assets/voice/${dir}/${m[2]}.mp3` in voiceFiles) registered.add(`${m[1]}|${m[3]}`);
    }
    const missingStoryVoice: string[] = [];
    for (const [name, lines] of Object.entries(allStoryScenes)) {
      if (name.startsWith('GEN_')) continue; // act-147 已移除旧南门名将奇遇，主线三国名将全走 NORTH_CLUE / NORTH_GEN
      for (const l of collectSpokenLines(lines)) {
        if (l.who === 'act' || l.who === 'caption') continue;
        if (!registered.has(`${l.who}|${l.text}`)) missingStoryVoice.push(`${name}: ${l.who}|${l.text}`);
      }
    }
    expect(missingStoryVoice, '全流程去旁白化剧情所有台词必须保持 100% 配音覆盖').toEqual([]);
  });

  it('C1/C2/C3/C4/C6/C7/C8.1: 北线解耦、双顺序兼容、去标语、杜五日常与记账、早期选择挂钩结局', () => {
    // C1: 北线彻底解耦文家三十刀与「崔玄是刀笔吏」矛盾
    const northAll = [
      ...NORTH_BEFORE.flat(), ...NORTH_AFTER.flat(),
      ...NORTH_GEN_3, ...NORTH_GEN_4,
    ].map(l => l.text).join('\n');
    expect(northAll).not.toContain('刀笔吏');
    expect(northAll).not.toContain('私吞百辟刀');
    expect(northAll).not.toContain('寒山坞的百辟刀');
    expect(northAll).not.toContain('从南门杀到');

    // 杜五留了半块饼，北二诀别时才有饼可递。南三旧奇遇撤下后，北四是夏侯惇首次登场。
    const witness = NORTH_CLUE_1.find(l => l.who === 'xuhuang' && l.text.includes('左手缺两指'));
    expect(witness?.text).toMatch(/半块.*孩子.*半块.*怀里/);
    expect(DUWU_DIE_NORTH_A.some(l => l.who === 'duwu' && l.text.includes('饼还揣里衣'))).toBe(true);
    const greeting = NORTH_GEN_4.find(l => l.who === 'xiahoudun');
    expect(greeting?.text).toContain('函谷玄台');
    expect(greeting?.text).not.toMatch(/又是你|这回/);

    // C2: 北道单线结局含双顺序变体
    expect(NORTH_ENDING.some(l => l.text.includes('司空府'))).toBe(true);
    expect(NORTH_ENDING_CLEARED.some(l => l.text.includes('司空府'))).toBe(false);
    expect(NORTH_ENDING_CLEARED.some(l => l.text.includes('炉子还烧着'))).toBe(true);

    // C3: 清除宣言与标语落款
    const endingSlogans = [...NORTH_ENDING, ...TRUE_ENDING].map(l => `${l.text}|${l.action?.echo ?? ''}`).join('\n');
    expect(endingSlogans).not.toContain('孤刃照雪');
    expect(endingSlogans).not.toContain('长夜有火');
    expect(endingSlogans).not.toContain('乱世未歇');
    expect(endingSlogans).not.toContain('刀还会出鞘');
    expect(TRUE_ENDING.some(l => l.who === 'jiangjin' && l.text === '火还没灭。')).toBe(true);

    // C4: 杜五羁绊③不播北道情报、羁绊④无死亡旗帜；北道传闻已移至孙婆婆/卢昭
    const b3Text = DUWU_BONDS[2].map(l => l.text).join('\n');
    const b4Text = DUWU_BONDS[3].map(l => l.text).join('\n');
    expect(b3Text).not.toContain('药坞');
    expect(b3Text).not.toContain('官军');
    expect(b4Text).not.toContain('赶黑前准回来');
    expect(b4Text).not.toContain('锅里给你温着汤');
    expect(NPC_TIER_LINES.sunao[1].some(s => s.includes('药坞'))).toBe(true);
    expect(NPC_TIER_LINES.luzhao[1].some(s => s.includes('药坞'))).toBe(true);
    // 杜五日常三阶词池大幅扩充且 Lv0 绝不喊「白哥」
    expect(NPC_TIER_LINES.duwu.flat().length).toBeGreaterThanOrEqual(20);
    expect(NPC_TIER_LINES.duwu[0].every(s => !s.includes('白哥'))).toBe(true);

    // C6: 早期态度选择真正决定结局 C 是否解锁
    const pCold = fresh();
    pCold.seen['choice_wake_refuse'] = 1;
    expect(availableEndings(pCold)).toEqual(['a', 'b']);
    expect(hasDeepWarmth(pCold)).toBe(false);

    const pWarmLate = fresh();
    pWarmLate.seen['choice_wake_refuse'] = 1;
    pWarmLate.seen['choice_bond1_warm'] = 1;
    expect(availableEndings(pWarmLate)).toEqual(['a', 'b', 'c']);
    expect(hasDeepWarmth(pWarmLate)).toBe(false);

    const pWarmDeep = fresh();
    pWarmDeep.seen['choice_wake_drink'] = 1;
    pWarmDeep.seen['duwu_road_2'] = 1;
    expect(availableEndings(pWarmDeep)).toEqual(['a', 'b', 'c']);
    expect(hasDeepWarmth(pWarmDeep)).toBe(true);

    // C7: 五人三阶闲话全面扩充
    for (const who of ['duwu', 'sunao', 'fengtiebi', 'luzhao', 'huanyue'] as const) {
      expect(NPC_TIER_LINES[who][0].length).toBeGreaterThanOrEqual(4);
      expect(NPC_TIER_LINES[who][1].length).toBeGreaterThanOrEqual(3);
      expect(NPC_TIER_LINES[who][2].length).toBeGreaterThanOrEqual(3);
    }

    // C8.1: 杜五记账 12 句按死亡次数轮换 + 杜五死后孙婆婆窑墙台词
    expect(DUWU_TALLY_LINES.length).toBe(12);
    expect(duwuDeathTallyLine(1)[0].text).toBe(DUWU_TALLY_LINES[0]);
    expect(duwuDeathTallyLine(12)[0].text).toBe(DUWU_TALLY_LINES[11]);
    expect(duwuDeathTallyLine(13)[0].text).toBe(DUWU_TALLY_LINES[0]);
    expect(DEATH_SUNAO_WALL_LINES.length).toBe(2);
    expect(DEATH_SUNAO_AFTER_DUWU.length).toBeGreaterThanOrEqual(4);

    // C5: 北道名将时间线校准（北一赵云换徐晃，四人去「帮挡外援」工具人台词，各自带清晰动机与实战作用）
    expect(NORTH_CLUE_1.some(l => l.who === 'xuhuang')).toBe(true);
    expect(NORTH_CLUE_1.some(l => l.who === 'zhaoyun')).toBe(false);
    expect(NORTH_GEN_3.map(l => l.text).join('\n')).not.toContain('外营巡骑由我引开');
    expect(NORTH_GEN_4.map(l => l.text).join('\n')).not.toContain('外关援军老子替你挡住');

    // C8.2: 死亡画面大字「卒」+ 8 句小字随机轮换（含杜五死后炭印停更变体）
    expect(DEATH_BIG_CHAR).toBe('卒');
    expect(DEATH_SUBTITLES_ALIVE.length).toBe(8);
    expect(pickDeathSubtitle(false, () => 2 / 8)).toBe('窑墙上，又多一道炭印。');
    expect(pickDeathSubtitle(true, () => 2 / 8)).toBe(DEATH_SUBTITLE_NO_DUWU_WALL);
  });
});
