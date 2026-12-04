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
/** act-246: 杜五四段据点羁绊（带出征门槛 + 互动态度选项，从拘谨「刘兄弟」渐进过渡至「白哥」） */
export const DUWU_BONDS: Line[][] = [
  // 羁绊① · 补破袄（首次血战归窑后触发：杜五试探改口称「白哥」）
  [
    {
      who: 'duwu',
      text: '刘兄弟，昨夜见你袄子叫黄巾刀劈开了口子，俺趁你睡着拿粗麻线缝上了。针脚丑，可夜里挡风。',
      mood: 'worry',
      choices: [
        {
          id: 'bond1_warm',
          tag: '默许',
          label: '……针脚挺密',
          sfx: 'warm',
          postBeat: 0.32,
          echo: '默许靠近，杜五试探改口',
          echoSeal: '暖',
          echoTone: 'warm',
          reply: [
            { who: 'jiangjin', text: '……针脚挺密。', mood: 'calm' },
            { who: 'duwu', text: '嘿，那……往后俺叫你一声白哥，成不成？衣裳再破了扔灶边俺接着缝！', mood: 'grin' },
          ],
        },
        {
          id: 'bond1_cold',
          tag: '戒备',
          label: '下次别碰我衣裳',
          sfx: 'cold',
          postBeat: 0.30,
          echo: '仍守防线，杜五小心应下',
          echoSeal: '戒',
          echoTone: 'cold',
          reply: [
            { who: 'jiangjin', text: '下次别趁我睡着动我东西。', mood: 'calm' },
            { who: 'duwu', text: '是、是，俺错了！……可你一个人在外头拼命，俺叫你声白哥，总得替你缝口破袄不是？', mood: 'worry' },
          ],
        },
      ],
    },
  ],
  // 羁绊② · 攒钱扯布（两次出征或踏入洛阳后触发）
  [
    {
      who: 'duwu',
      text: '瓦罐里刚攒到四百二十钱了！等凑满六百，开春先扯一丈厚棉布，给咱俩各裁件新夹袄。',
      mood: 'grin',
      choices: [
        {
          id: 'bond2_refuse',
          tag: '推辞',
          label: '我不用，你自己留着',
          sfx: 'cold',
          postBeat: 0.28,
          echo: '冷言推辞，心底记着',
          echoSeal: '寒',
          echoTone: 'cold',
          reply: [
            { who: 'jiangjin', text: '我不用。你自己留着。', mood: 'calm' },
            { who: 'duwu', text: '那哪成！你整宿在雪堆里打滚，回头冻僵了手怎么握刀？俺顺手的事儿！', mood: 'grin' },
          ],
        },
        {
          id: 'bond2_care',
          tag: '嘱咐',
          label: '先给自己裁件厚的',
          sfx: 'warm',
          postBeat: 0.32,
          echo: '难得松口，嘱他添衣',
          echoSeal: '情',
          echoTone: 'warm',
          reply: [
            { who: 'jiangjin', text: '你天天赶夜路，先给自己裁。', mood: 'calm' },
            { who: 'duwu', text: '哈哈，白哥倒先惦记起俺来了！放心，一丈布够咱俩一人一件！', mood: 'grin' },
          ],
        },
      ],
    },
  ],
  pick('duwu_bond_3', []),
  pick('duwu_bond_4', []),
];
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
/** act-218 / act-225 / act-227 / act-246 序章互动式对白（全量核对因果顺畅、反应闭环、去提前熟络与信息穿帮） */
export const PRO_AMBUSH: Line[] = [
  L('sentry', '摸他怀里！肯定藏着干粮！'),
  {
    ...L('sentry2', '少废话，先把袄子扒了！'),
    timer: 6,
    defaultChoice: 0,
    choices: [
      {
        id: 'amb_cold',
        tag: '冷锋',
        label: '拿稳你的刀',
        sfx: 'blade',
        postBeat: 0.34,
        echo: '冷言震慑，先夺气势',
        echoSeal: '锋',
        echoTone: 'blade',
        reply: [
          L('jiangjin', '刀都晃出声了，拿稳点。'),
          L('sentry2', '嘴硬！兄弟们上，宰了再搜！'),
        ],
      },
      {
        id: 'amb_warn',
        tag: '克制',
        label: '滚，我只找姓崔的',
        sfx: 'cold',
        postBeat: 0.34,
        echo: '直言寻仇，志在崔玄',
        echoSeal: '寒',
        echoTone: 'cold',
        reply: [
          L('jiangjin', '不想死就滚开。我只找崔玄。'),
          L('sentry2', '姓崔的？装什么鬼，剁了再说！'),
        ],
      },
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
          { who: 'cuixuan', text: '口气不小。让我见识见识你的刀。', mood: 'blade' },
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
          { who: 'cuixuan', text: '能活过这三招，我再慢慢告诉你。', mood: 'blade' },
        ],
      },
      {
        id: 'cx_silent',
        tag: '沉默',
        label: '按镡亮刀',
        sfx: 'blade',
        postBeat: 0.62,
        echo: '听声按镡，以刃作答',
        echoSeal: '锋',
        echoTone: 'blade',
        reply: [
          { who: 'cuixuan', text: '好灵的耳朵。让我见识见识你的刀。', mood: 'blade' },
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
          { who: 'jiangjin', text: '……我不喝外人的东西。', mood: 'calm' },
          { who: 'sunao', text: '红炭烫烂的眼，熬成雪的头发……好重的仇。', mood: 'soft' },
          { who: 'duwu', text: '不喝拉倒……哎，小兄弟，你叫啥名？', mood: 'worry' },
          { who: 'jiangjin', text: '……刘白。', mood: 'calm' },
          { who: 'duwu', text: '刘兄弟……这是城外破瓦窑，俺不图害你，你先将就养着。', mood: 'worry' },
        ],
      },
      {
        id: 'wake_drink',
        tag: '记账',
        label: '抿一口热汤',
        sfx: 'warm',
        postBeat: 0.52,
        echo: '记下汤债，暂留破窑',
        echoSeal: '情',
        echoTone: 'warm',
        reply: [
          { who: 'jiangjin', text: '……这碗汤，连同救命的账，我一并记着。', mood: 'calm' },
          { who: 'sunao', text: '红炭烫烂的眼，熬成雪的头发……好重的仇。', mood: 'soft' },
          { who: 'duwu', text: '兄弟肯喝就行！那个……不知恩公怎么称呼？', mood: 'grin' },
          { who: 'jiangjin', text: '……刘白。', mood: 'calm' },
          { who: 'duwu', text: '刘兄弟，外头风雪大，这是城外破瓦窑，你先将就养着。', mood: 'calm' },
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
        echo: '记下破庙渠帅石雷',
        echoSeal: '记',
        echoTone: 'warm',
        reply: [
          { who: 'sunao', text: '城外破庙那个黄巾渠帅石雷，腰里别着把跟你一样的缺环亮钢刀，逢人便炫耀。', mood: 'stern' },
          L('jiangjin', '……救命的账，我活着回来算。'),
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------- act-246 据点三大同伴入驻剧情（交代完整来龙去脉 + 戒备试探选项）
/** 冯铁臂入驻 · 寒山叩砧（阶段 1：第 1 关推进 2 间带回百辟残铁后触发） */
export const ARRIVAL_FENG: Line[] = [
  { who: 'jiangjin', text: '……三轻两重。谁教你这么敲铁的。', mood: 'fierce' },
  L('fengtiebi', '寒山坞，旧炉号。听见残村传出缺环乌沉刀的风声，一路找来的。'),
  {
    who: 'fengtiebi',
    text: '七年前那夜，阎虎剁了我右腕。你爹没淬完的最后一坯……果然在你腰上。',
    choices: [
      {
        id: 'arr_feng_blade',
        tag: '验铁',
        label: '亮出刀环缺口',
        sfx: 'blade',
        postBeat: 0.40,
        echo: '师叔重逢，旧炉复燃',
        echoSeal: '炉',
        echoTone: 'warm',
        reply: [
          { who: 'jiangjin', text: '……你是冯师叔。', mood: 'calm' },
          L('fengtiebi', '别叫师叔。师兄的刀崩了口子，我看着刺眼。残铁放砧上，窑火我给你烧着。'),
        ],
      },
      {
        id: 'arr_feng_guard',
        tag: '戒备',
        label: '凭什么信你？',
        sfx: 'cold',
        postBeat: 0.36,
        echo: '验铁辨真，方许开炉',
        echoSeal: '戒',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '死人堆里爬出来的，不信活人嘴上功夫。', mood: 'fierce' },
          L('fengtiebi', '好，有你爹的性子。听这火候——刀淬不顺手，你拿这只铁箍抵命。'),
        ],
      },
    ],
  },
  L('fengtiebi', '这口乌漆匣子是我从火场废墟里抢出来的，归你了。炉子，我来点。'),
];

/** 韩越入驻 · 破庙寻刀（阶段 2：斩杀石雷夺回首柄名刀后触发） */
export const ARRIVAL_HUANYUE: Line[] = [
  L('huanyue', '破庙里那具雷公尸，是你一刀抹的喉？可惜，我晚到了一炷香。'),
  { who: 'jiangjin', text: '找石雷的，还是找我的。', mood: 'fierce' },
  {
    who: 'huanyue',
    text: '沛国韩越，前羽林郎。本去破庙试石雷手里那柄寒山百辟刀，倒叫你抢了先。',
    choices: [
      {
        id: 'arr_hy_warn',
        tag: '驱客',
        label: '滚出古窑，或者出剑',
        sfx: 'blade',
        postBeat: 0.36,
        echo: '宿敌立约，试锋坪开',
        echoSeal: '锋',
        echoTone: 'blade',
        reply: [
          { who: 'jiangjin', text: '这破窑不留闲人。滚，或者出剑。', mood: 'fierce' },
          L('huanyue', '哈！就等你这股狠劲！伤还没养利索呢，韩某不趁人之危。'),
        ],
      },
      {
        id: 'arr_hy_ask',
        tag: '质问',
        label: '你是崔玄派来的？',
        sfx: 'ask',
        postBeat: 0.34,
        echo: '明辨敌友，各凭锋芒',
        echoSeal: '问',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '司空府花了多少银子，买你来探路？', mood: 'fierce' },
          L('huanyue', '哼，韩某的剑从不卖给官府狗贼。我只认天下快刀。'),
        ],
      },
    ],
  },
  L('huanyue', '破庙那座旧刀架我顺手给你捎来了。西边平地我立了试锋碑——三十把刀凑齐前，不准死在杂碎手里！'),
];

/** 卢昭入驻 · 逃火入窑（阶段 3：深入洛阳 3 间或斩杀阎虎后触发） */
export const ARRIVAL_LUZHAO: Line[] = [
  { who: 'jiangjin', text: '止步。东桥暗渠外人寻不到，你是谁。', mood: 'fierce' },
  L('luzhao', '洛阳卢氏，卢昭。你杀进火烧洛阳搅乱飞熊军营那夜，我借你的空档逃出了囚车。'),
  {
    who: 'luzhao',
    text: '西凉骑兵满山搜捕，你这破窑背山临水正好藏身。放心，我不白住。',
    choices: [
      {
        id: 'arr_lz_deal',
        tag: '交易',
        label: '说你的筹码',
        sfx: 'cold',
        postBeat: 0.34,
        echo: '以谍换刃，冷盟初成',
        echoSeal: '盟',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '破窑不养闲人。你能拿什么换一条活路。', mood: 'calm' },
          L('luzhao', '东边荒坡我替孙婆婆整出药圃；下邳封寒、乌林周默的动向与朝堂账册，我替你查。条件只有一个——顺手清掉名单上碍眼的狗。'),
        ],
      },
      {
        id: 'arr_lz_doubt',
        tag: '质疑',
        label: '世家贵女，也信瞎子的刀？',
        sfx: 'ask',
        postBeat: 0.34,
        echo: '互为镜面，各取所需',
        echoSeal: '镜',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '世家门阀的人，嘴里从没半句实话。', mood: 'fierce' },
          L('luzhao', '正因我看透了门阀，才只信你手里那把真敢杀人的刀。东坡药圃与前路密报归你，你我各取所需。'),
        ],
      },
    ],
  },
  { who: 'jiangjin', text: '你查人，我杀。敢耍花样，先斩你。', mood: 'fierce' },
];

export const ARRIVAL_BY_ZONE = {
  forge: ARRIVAL_FENG,
  rack: ARRIVAL_HUANYUE,
  garden: ARRIVAL_LUZHAO,
} as const;

// ---------------------------------------------------------------- act-252 三大据点同伴「大世界初遇」对话（与专属登场/离场过场配套）
/** 冯铁臂初遇 · 第一章黄巾残村（过第 2 间后废砧叩铁认亲，交代先赴城外古窑点火） */
export const ARRIVAL_FENG_FIELD: Line[] = [
  { who: 'jiangjin', text: '……三轻两重。谁教你这么敲铁的。', mood: 'fierce' },
  L('fengtiebi', '寒山坞，旧炉号。听见残村传出缺环乌沉刀的风声，一路找来的。'),
  {
    who: 'fengtiebi',
    text: '七年前那夜，阎虎剁了我右腕。你爹没淬完的最后一坯……果然在你腰上。',
    choices: [
      {
        id: 'arr_feng_blade',
        tag: '验铁',
        label: '亮出刀环缺口',
        sfx: 'blade',
        postBeat: 0.40,
        echo: '师叔重逢，旧炉复燃',
        echoSeal: '炉',
        echoTone: 'warm',
        reply: [
          { who: 'jiangjin', text: '……你是冯师叔。', mood: 'calm' },
          L('fengtiebi', '别叫师叔。师兄的刀崩了口子，我看着刺眼。残铁放砧上，窑火我给你烧着。'),
        ],
      },
      {
        id: 'arr_feng_guard',
        tag: '戒备',
        label: '凭什么信你？',
        sfx: 'cold',
        postBeat: 0.36,
        echo: '验铁辨真，方许开炉',
        echoSeal: '戒',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '死人堆里爬出来的，不信活人嘴上功夫。', mood: 'fierce' },
          L('fengtiebi', '好，有你爹的性子。听这火候——刀淬不顺手，你拿这只铁箍抵命。'),
        ],
      },
    ],
  },
  L('fengtiebi', '这口乌漆匣子是我从火场废墟里抢出来的，归你了。城外破瓦窑的冷炉，我去替你先点上。'),
];

/** 韩越初遇 · 第一章破庙石雷战后（越墙飞剑登场，扛走庙内旧刀架往古窑立试锋碑） */
export const ARRIVAL_HUANYUE_FIELD: Line[] = [
  L('huanyue', '破庙里那具雷公尸，是你一刀抹的喉？可惜，我晚到了一炷香。'),
  { who: 'jiangjin', text: '找石雷的，还是找我的。', mood: 'fierce' },
  {
    who: 'huanyue',
    text: '沛国韩越，前羽林郎。本去破庙试石雷手里那柄寒山百辟刀，倒叫你抢了先。',
    choices: [
      {
        id: 'arr_hy_warn',
        tag: '驱客',
        label: '滚开，或者出剑',
        sfx: 'blade',
        postBeat: 0.36,
        echo: '宿敌立约，试锋坪开',
        echoSeal: '锋',
        echoTone: 'blade',
        reply: [
          { who: 'jiangjin', text: '挡路的，滚，或者出剑。', mood: 'fierce' },
          L('huanyue', '哈！就等你这股狠劲！伤还没养利索呢，韩某不趁人之危。'),
        ],
      },
      {
        id: 'arr_hy_ask',
        tag: '质问',
        label: '你是崔玄派来的？',
        sfx: 'ask',
        postBeat: 0.34,
        echo: '明辨敌友，各凭锋芒',
        echoSeal: '问',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '司空府花了多少银子，买你来探路？', mood: 'fierce' },
          L('huanyue', '哼，韩某的剑从不卖给官府狗贼。我只认天下快刀。'),
        ],
      },
    ],
  },
  L('huanyue', '庙里这座旧刀架我替你扛去城外破窑，西边空地再给你立座试锋碑——三十把刀凑齐前，不准死在杂碎手里！'),
];

/** 卢昭初遇 · 第二章洛阳焚街（破翻覆燃火西凉囚车步出，冷盟换藏身与前路密报） */
export const ARRIVAL_LUZHAO_FIELD: Line[] = [
  { who: 'jiangjin', text: '止步。囚车里出来的，你是谁。', mood: 'fierce' },
  L('luzhao', '洛阳卢氏，卢昭。刚借你搅乱飞熊军营的空档，逃出了囚车。'),
  {
    who: 'luzhao',
    text: '西凉骑兵封死了城门，听说你落脚在嵩山断碑古窑——背山临水正好藏身。放心，我不白住。',
    choices: [
      {
        id: 'arr_lz_deal',
        tag: '交易',
        label: '说你的筹码',
        sfx: 'cold',
        postBeat: 0.34,
        echo: '以谍换刃，冷盟初成',
        echoSeal: '盟',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '破窑不养闲人。你能拿什么换一条活路。', mood: 'calm' },
          L('luzhao', '东边荒坡我替孙婆婆整出药圃；下邳封寒、乌林周默的动向与朝堂账册，我替你查。条件只有一个——顺手清掉名单上碍眼的狗。'),
        ],
      },
      {
        id: 'arr_lz_doubt',
        tag: '质疑',
        label: '世家贵女，也信瞎子的刀？',
        sfx: 'ask',
        postBeat: 0.34,
        echo: '互为镜面，各取所需',
        echoSeal: '镜',
        echoTone: 'cold',
        reply: [
          { who: 'jiangjin', text: '世家门阀的人，嘴里从没半句实话。', mood: 'fierce' },
          L('luzhao', '正因我看透了门阀，才只信你手里那把真敢杀人的刀。东坡药圃与前路密报归你，你我各取所需。'),
        ],
      },
    ],
  },
  { who: 'jiangjin', text: '你查人，我杀。敢耍花样，先斩你。', mood: 'fierce' },
];

export const ARRIVAL_FIELD_BY_NPC = {
  fengtiebi: ARRIVAL_FENG_FIELD,
  huanyue: ARRIVAL_HUANYUE_FIELD,
  luzhao: ARRIVAL_LUZHAO_FIELD,
} as const;

// ---------------------------------------------------------------- act-40 (用户：「我感觉还有很多对话没配音」): the hideout's lines from the final
// script too (docs/对白/剧本5.md) — the talk pools, the stele, the provisions, the needles — so they are the user's words and voiced;
// hideoutLines.ts stays as the fallback for anything the script has no section for (冯铁臂, 卢昭, 韩越)
import { NPC_LINES, NPC_TIER_LINES, MEAL_OFFER_T0, STELE_LINES, MEAL_LINES, UP_LINES, POOR_LINES } from './hideoutLines';
import type { Profile } from './profile';
const one = (id: string, fallback: string) => (S[id]?.[0]?.text ?? fallback);
export const NPC_TALK: Record<string, string[]> = { ...NPC_LINES, duwu: pool('npc_duwu', NPC_LINES.duwu), sunao: pool('npc_sunao', NPC_LINES.sunao) };
/** act-246: Query an NPC's slow-burn relationship tier (0 = guarded/wary, 1 = warming/respect, 2 = deep trust) */
export function npcBondTier(id: 'duwu' | 'sunao' | 'fengtiebi' | 'luzhao' | 'huanyue', p: Profile): 0 | 1 | 2 {
  const down = bossesDown(p.seen ?? {});
  if (id === 'duwu') {
    if (p.seen?.['duwu_bond_2'] || (p.bonds?.['duwu'] ?? 0) >= 3) return 2;
    if (p.seen?.['duwu_bond_1'] || p.seen?.['duwu_road_1']) return 1;
    return 0;
  }
  if (id === 'sunao') {
    if (down >= 2 || p.seen?.['duwu_dead'] || p.seen?.['north_unlocked']) return 2;
    if (down >= 1 || p.runs >= 2) return 1;
    return 0;
  }
  if (id === 'fengtiebi') {
    if (down >= 2 || Object.values(p.weaponLv ?? {}).some(v => (v ?? 0) >= 2)) return 2;
    if (down >= 1 || Object.values(p.perks ?? {}).some(v => (v ?? 0) >= 1)) return 1;
    return 0;
  }
  if (id === 'huanyue') {
    if (down >= 3 || p.wins > 0) return 2;
    if (down >= 2) return 1;
    return 0;
  }
  // luzhao
  if (down >= 3 || p.seen?.['north_unlocked']) return 2;
  if (down >= 2) return 1;
  return 0;
}
/** act-246: Pick a hideout NPC line strictly matching their current relationship tier AND prologue choice memory */
export function pickNpcLine(id: string, p: Profile, rnd = Math.random): string {
  const known = id as keyof typeof NPC_TIER_LINES;
  if (!(known in NPC_TIER_LINES)) {
    const pool0 = NPC_TALK[id] ?? [];
    return pool0.length ? pool0[Math.floor(rnd() * pool0.length) % pool0.length] : '';
  }
  const tier = npcBondTier(known, p);
  const list = [...NPC_TIER_LINES[known][tier]];
  // Honor prologue soup choice memory (choice_wake_drink vs choice_wake_refuse) with zero contradiction!
  if (known === 'duwu' && tier === 0) {
    if (p.seen?.['choice_wake_drink']) list[0] = '刘兄弟，热汤还留着半锅，要出门前尽管盛。';
  } else if (known === 'sunao' && tier === 0) {
    if (p.seen?.['choice_wake_drink']) list.push('肯喝那傻小子的汤，倒算还留着半口活人烟火气。');
    else if (p.seen?.['choice_wake_refuse']) list.push('嘴上不肯喝外人的汤，倒记得杜五替你付的药钱。');
  }
  return list[Math.floor(rnd() * list.length) % list.length] ?? '';
}
/** act-246: Pick Du Wu's ration offer line matching whether he has earned calling her 「白哥」 yet */
export function pickMealOffer(p: Profile, rnd = Math.random): string {
  const list = npcBondTier('duwu', p) === 0 ? MEAL_OFFER_T0 : MEAL_TALK.offer;
  return list[Math.floor(rnd() * list.length) % list.length] ?? list[0];
}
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

