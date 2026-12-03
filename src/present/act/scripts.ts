// 第一章的立绘对话台词（agy 写，docs/STORY.md 第 8 节，我核对）。who 用 dialogue.ts CAST 的 id。
import type { Line } from './dialogue';
const L = (who: string, text: string): Line => ({ who, text });
// act-30: the script the user writes with agy (docs/对白/剧本.md → `npm run script` → scriptData.json); a section there replaces the
// lines below; sections it does not have keep the code's
import SCRIPT from './scriptData.json';
const S = SCRIPT as Record<string, Line[]>;
const pick = (id: string, fallback: Line[]) => (S[id]?.length ? S[id] : fallback);
const pool = (id: string, fallback: string[]) => (S[id]?.length ? S[id].map(l => l.text) : fallback);

/** the first time she wakes in the hideout (debug talkTest only; the prologue's waking is PRO_WAKE) */
export const WAKE_DUWU: Line[] = [L('duwu', '白哥！别乱动，你肋下还插着孙婆婆的银针！'), L('jiangjin', '……刀呢。'), L('duwu', '在火堆边烤着呢！')];
export const WAKE_SUNAO: Line[] = [L('sunao', '醒了？命倒硬。'), L('jiangjin', '银针拔了，我要出门。')];
/** 11-19 剧情改版: each region's boss, before and after the fight (index 0 = 石雷 … 4 = 崔玄; ch5_after is the blade at his throat,
 *  then the ending she picks) */
export const CH_BEFORE: Line[][] = [1, 2, 3, 4, 5].map(n => pick(`ch${n}_before`, []));
export const CH_AFTER: Line[][] = [1, 2, 3, 4, 5].map(n => pick(`ch${n}_after`, []));
export const CHULEI_BEFORE = CH_BEFORE[0], CHULEI_AFTER = CH_AFTER[0];
/** the three endings (A 一个人走进雪里 / B 不杀、只带走阿爹那柄 / C 回破窑挂满刀架) and the choices' words, in that order */
export const ENDING: Record<'a' | 'b' | 'c', Line[]> = { a: pick('ending_a', []), b: pick('ending_b', []), c: pick('ending_c', []) };
export const ENDING_A_NO_DUWU: Line[] = pick('ending_a_no_duwu', ENDING.a);
export const ENDING_C_NO_DUWU: Line[] = pick('ending_c_no_duwu', ENDING.c);
export const DUWU_ROAD_1: Line[] = pick('duwu_road_1', []);
export const DUWU_ROAD_2: Line[] = pick('duwu_road_2', []);
export const DUWU_BONDS: Line[][] = [1, 2, 3, 4].map(n => pick(`duwu_bond_${n}`, []));
export const DUWU_MISSING: Line[] = pick('duwu_missing', []);
export const NORTH_CLUE_1: Line[] = pick('north_clue_1', []);
export const NORTH_CLUE_2: Line[] = pick('north_clue_2', []);
export const NORTH_GEN_3: Line[] = pick('north_gen_3', []);
export const NORTH_GEN_4: Line[] = pick('north_gen_4', []);
export const DUWU_DIE_NORTH: Line[] = pick('duwu_die_north', pick('duwu_die', []));
export const DUWU_DIE: Line[] = DUWU_DIE_NORTH;
export const NORTH_BEFORE: Line[][] = [1, 2, 3, 4].map(n => pick(`north_before_${n}`, []));
export const NORTH_AFTER: Line[][] = [1, 2, 3, 4].map(n => pick(`north_after_${n}`, []));
export const NORTH_ENDING: Line[] = pick('north_ending', []);
export const TRUE_ENDING: Line[] = pick('true_ending', []);
export const DUWU_MEMORIAL_INTRO: Line[] = pick('duwu_memorial_intro', []);
export const DEATH_SUNAO_AFTER_DUWU: string[] = pool('death_sunao_after_duwu', []);
export const ENDING_PICK: string[] = pool('ending_pick', ['挥刀封喉，独入风雪', '留刀阁内，抽身而去', '斩断恩仇，抱刀归窑']);
export const ENDING_DESC: string[] = ['一刀封喉，孤身没入风雪', '留他性命，只带阿爹旧刀', '斩尽血仇，抱三十刀归窑'];
/** act-114 三国名将客串（一～四关：赵云 / 吕布 / 夏侯惇 / 陆逊） */
export const GEN_BEFORE: Line[][] = [1, 2, 3, 4].map(n => pick(`gen${n}_before`, []));
export const GEN_AFTER: Line[][] = [1, 2, 3, 4].map(n => pick(`gen${n}_after`, []));
/** what they say when she is dragged back after a death (one line each, picked at random) */
export const DEATH_POOL: Record<string, string[]> = {
  duwu: pool('death_duwu', ['白哥！我顺着刀环声才在泥沟里摸到你，险些晚了！', '黄巾贼换了巡山哨卡，下次走东边麦田，我挂了铜铃。', '别硬撑了，你吐出来的全是黑血，先喝口热米汤！',
    '那帮杂碎怕了！听说他们把破庙前院全埋上了火油罐。', '我的灰驴都累吐沫子了，白哥，咱歇半个时辰再去成吗？', '你的暗红腰布掉死人堆里了，我拼死给你捡回来了，洗净了。']),
  sunao: pool('death_sunao', ['又被抬回来了？再偏半寸，老身就直接给你钉棺材板了。', '咬碎闭息散的狠劲倒是利索，张嘴，把这碗乌头汤咽下去！', '耳后听宫穴给你扎透了，下次那群杂碎放冷箭，听准点！', '肩骨裂了三道缝，别拿你那双死人眼瞪我，忍着疼！']),
  fengtiebi: ['刀崩了口子，放着，我重淬。', '手还抖，先歇着，刀我来磨。', '十枚新柳叶镖，收好。', '命硬，这就够了。'],
};
/** a random line from someone's death pool, as a one-line scene */
export function deathLine(who: keyof typeof DEATH_POOL, rnd = Math.random): Line[] {
  const pool = DEATH_POOL[who]; return [L(who, pool[Math.floor(rnd() * pool.length) % pool.length])];
}

// ---------------------------------------------------------------- act-29 开篇（方案 1，agy · gemini-3.8-flash-high 写，11-17）
/** the cold open's last line (寒山坞, that night), then the two cards over the snowy village */
// 11-19 (neon 重写，用户挑过): the black cards and the two place captions are one section, cold_cards — the cards first, the last
// two lines the place captions; the second-to-last card is her father's words (the slow heartbeat ring)
const COLD = pick('cold_cards', [
  L('caption', '东汉末年，天下大乱，群雄争锋。'),
  L('caption', '寒山坞文家铸成三十柄名刀，一夜惨遭灭门夺刃。'),
  ...pick('pro_cold', [L('caption', '唯有铁匠之女被炉火烫瞎双眼，死里逃生。')]),
  L('caption', '七年了，她蒙眼提刀走出山野，只为寻仇。'),
  L('caption', '七年后'),
  L('caption', '许都 · 冬'),
]).map(l => l.text);
export const COLD_CARDS = COLD.slice(0, -2);
export const PRO_COLD = COLD_CARDS[COLD_CARDS.length - 2] ?? COLD_CARDS[0];
export const PRO_CAPTIONS = COLD.slice(-2);   // (11-19: no year; history only the backdrop)
/** act-218 / act-225 / act-227 序章互动式对白（全量核对分支承接，保留 100% 原配音台词，三段式交互落印 + 3D 演出留白 + 汉印后果回响） */
export const PRO_AMBUSH: Line[] = [
  L('sentry', '摸他怀里！肯定藏着干粮！'),
  {
    ...L('sentry2', '少废话，先把袄子扒了！'),
    timer: 6,
    defaultChoice: 0,
    choices: [
      { id: 'amb_cold', tag: '冷锋', label: '拿稳你的刀', sfx: 'blade', postBeat: 0.34, echo: '冷言震慑，先夺气势', echoSeal: '锋', echoTone: 'blade', reply: [L('jiangjin', '刀都晃出声了，拿稳点。')] },
      { id: 'amb_warn', tag: '克制', label: '滚，我只找姓崔的', sfx: 'cold', postBeat: 0.34, echo: '直言寻仇，志在崔玄', echoSeal: '寒', echoTone: 'cold', reply: [L('jiangjin', '不想死就滚开。我只找崔玄。')] },
      { id: 'amb_draw', tag: '沉默', label: '沉默拔刀', end: true, sfx: 'blade', echo: '不发一言，先声拔刃', echoSeal: '斩', echoTone: 'blade' },
    ],
  },
  { who: 'act', text: '', action: { verb: '拔刀迎敌', swipe: 'right', dur: 0.26, custom: true } },
];

export const PRO_CUIXUAN: Line[] = [
  L('cuixuan', '前门早下钥了，阁下翻错了墙。'),
  L('jiangjin', '寒山坞文家，三十柄百辟刀。'),
  {
    who: 'cuixuan',
    text: '算来，确是这个年纪了。',
    timer: 7,
    defaultChoice: 0,
    choices: [
      {
        id: 'cx_blood',
        tag: '决绝',
        label: '收了刀，就还命',
        sfx: 'blade',
        postBeat: 0.36,
        echo: '直斥血债，寸步不让',
        echoSeal: '仇',
        echoTone: 'blade',
        reply: [
          L('jiangjin', '收了文家的刀，便该还文家的命。'),
          L('cuixuan', '好灵的耳朵。让我见识见识你的刀。'),
        ],
      },
      {
        id: 'cx_ask',
        tag: '追问',
        label: '那夜谁下的手？',
        sfx: 'ask',
        postBeat: 0.32,
        echo: '追问真凶，试探崔玄',
        echoSeal: '追',
        echoTone: 'warm',
        reply: [
          L('jiangjin', '那夜在寒山坞下手的，还有谁？'),
          L('cuixuan', '能活过这三招，我再慢慢告诉你。'),
        ],
      },
      {
        id: 'cx_silent',
        tag: '沉默',
        label: '按镡亮刀',
        sfx: 'blade',
        postBeat: 0.56,
        echo: '静按刀镡，以刃作答',
        echoSeal: '锋',
        echoTone: 'blade',
        reply: [
          L('cuixuan', '好灵的耳朵。让我见识见识你的刀。'),
        ],
      },
    ],
  },
];

export const PRO_FALL: Line[] = [
  { who: 'act', text: '', action: { verb: '伸手抓刀', swipe: 'right', dur: 0.36, sfx: 'reach', postBeat: 0.78 } },
  L('cuixuan', '那四个拿刀的，你一个还没杀过。'),
  L('cuixuan', '现在找我，太早了。'),
  L('cuixuan', '拖去后门，扔进乱葬沟。'),
];

export const PRO_DAWN: Line[] = [
  L('duwu', '崔府后沟这死人，冻得梆硬，衣裳都扒不下来。'),
  L('duwu', '咦，白毛小子怀里死箍着把亮钢刀，值钱货！'),
  { who: 'act', text: '', action: { verb: '扣住他手腕', swipe: 'up', dur: 0.26, sfx: 'grab', postBeat: 0.62 } },
  L('duwu', '娘哎！……活、活的？！'),
];

export const PRO_WAKE: Line[] = [
  L('sunao', '别乱挺。三根断肋刚缚上，你想扎破肺？'),
  L('jiangjin', '……我的刀。'),
  L('duwu', '在火堆边烤着呢！俺从崔府后沟把你拖回来的！'),
  L('duwu', '先说好，俺本来图你这身行头，可不是白救你！'),
  L('sunao', '图行头？他把扒死人换的铜钱全塞给我，求我来接骨。'),
  {
    who: 'duwu',
    text: '俺那是怕死窑里晦气！来，喝碗热汤暖暖身子。',
    timer: 8,
    defaultChoice: 0,
    choices: [
      {
        id: 'wake_refuse',
        tag: '孤冷',
        label: '偏头推开',
        sfx: 'cold',
        postBeat: 0.48,
        echo: '冷拒温情，独背血仇',
        echoSeal: '寒',
        echoTone: 'cold',
        reply: [
          L('jiangjin', '……我不喝外人的东西。'),
          L('sunao', '红炭烫烂的眼，熬成雪的头发……好重的仇。'),
          L('duwu', '不喝拉倒……哎，小兄弟，你叫啥名？'),
          L('jiangjin', '……刘白。'),
          L('duwu', '得，往后叫你白哥！这是破瓦窑，你安心养着。'),
        ],
      },
      {
        id: 'wake_drink',
        tag: '记账',
        label: '抿一口热汤',
        sfx: 'warm',
        postBeat: 0.52,
        echo: '杜五记在了心里',
        echoSeal: '情',
        echoTone: 'warm',
        reply: [
          L('jiangjin', '……这碗汤，连同救命的账，我一并记着。'),
          L('jiangjin', '……刘白。'),
          L('duwu', '得，往后叫你白哥！这是破瓦窑，你安心养着。'),
        ],
      },
    ],
  },
  { who: 'act', text: '', action: { verb: '撑起身来', swipe: 'up', dur: 0.36, sfx: 'rise', postBeat: 0.96 } },
  L('jiangjin', '崔玄还在司空府。把刀给我。'),
  L('sunao', '你这副散架的身子，连崔府的门槛都跨不进去。'),
  {
    who: 'sunao',
    text: '够不着那位长史，先去寻你账上够得着的。',
    choices: [
      { id: 'wake_go', tag: '复仇', label: '账上第一笔，我去收', sfx: 'blade', postBeat: 0.34, echo: '杀意已定，先收首账', echoSeal: '锋', echoTone: 'blade', reply: [L('jiangjin', '……救命的账，我活着回来算。')] },
      {
        id: 'wake_who',
        tag: '追问',
        label: '第一个拿刀的在哪？',
        sfx: 'ask',
        postBeat: 0.28,
        echo: '记下残村头目石雷',
        echoSeal: '记',
        echoTone: 'warm',
        reply: [
          L('duwu', '城外残村的黄巾头目石雷！俺昨儿还听见他吹那把寒山刀！'),
          L('jiangjin', '……救命的账，我活着回来算。'),
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------- act-40 (用户：「我感觉还有很多对话没配音」): the hideout's lines from the final
// script too (docs/对白/剧本5.md) — the talk pools, the stele, the provisions, the needles — so they are the user's words and voiced;
// hideoutLines.ts stays as the fallback for anything the script has no section for (冯铁臂's silent business, 卢昭, 桓越)
import { NPC_LINES, STELE_LINES, MEAL_LINES, UP_LINES, POOR_LINES } from './hideoutLines';
const one = (id: string, fallback: string) => (S[id]?.[0]?.text ?? fallback);
export const NPC_TALK: Record<string, string[]> = { ...NPC_LINES, duwu: pool('npc_duwu', NPC_LINES.duwu), sunao: pool('npc_sunao', NPC_LINES.sunao) };
export const STELE_TALK = {
  none: pool('stele_none', STELE_LINES.none), one: pool('stele_one', STELE_LINES.one),
  /** 11-19 剧情改版: what she says at the stone with n names cut (0 … 5; five cut = stele_five, act-114) */
  byCount: [pool('stele_none', STELE_LINES.none), pool('stele_one', STELE_LINES.one), pool('stele_two', STELE_LINES.one), pool('stele_three', STELE_LINES.one), pool('stele_four', STELE_LINES.one), pool('stele_five', ['五个名字，全都划平了。'])],
  /** the cut down the n-th name (index 0 = 石雷 … 4 = 崔玄) */
  strike: [1, 2, 3, 4, 5].map(n => one(`stele_strike_${n}`, n === 5 ? '崔玄，销了。阿爹，这笔账平了。' : n === 1 ? one('stele_strike', STELE_LINES.strike) : STELE_LINES.strike)),
};
/** 11-19 剧情改版: a region's boss down for good (the five in order). The first four: their after-talk seen; 崔玄: dead by her hand
 *  (ending A or C; ending B leaves him alive and his name uncut) */
export const BOSS_AFTER = ['ch1_boss_after', 'ch2_boss_after', 'ch3_boss_after', 'ch4_boss_after', 'cuixuan_dead'] as const;
export const STRIKE_FLAG = ['strike_chulei', 'strike_2', 'strike_3', 'strike_4', 'strike_5'] as const;
const leading = (seen: Record<string, unknown>, ids: readonly string[]) => { let n = 0; while (n < ids.length && seen[ids[n]]) n++; return n; };
export const bossesDown = (seen: Record<string, unknown>) => leading(seen, BOSS_AFTER);
export const struckOnStele = (seen: Record<string, unknown>) => leading(seen, STRIKE_FLAG);
export const MEAL_TALK = { offer: pool('meal_offer', MEAL_LINES.offer), packed: pool('meal_packed', MEAL_LINES.packed),
  after: { feast: one('meal_feast', MEAL_LINES.after.feast), purse: one('meal_purse', MEAL_LINES.after.purse), wine: one('meal_wine', MEAL_LINES.after.wine) } as Record<string, string> };
export const UP_TALK: Record<string, string[]> = { ...UP_LINES, sunao: pool('up_sunao', UP_LINES.sunao ?? []) };
export const POOR_TALK: Record<string, string> = { ...POOR_LINES, sunao: one('poor_sunao', POOR_LINES.sunao) };

