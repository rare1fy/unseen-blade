// 第一章的立绘对话台词（agy 写，docs/STORY.md 第 8 节，我核对）。who 用 dialogue.ts CAST 的 id。
import type { ActionSpec, Line } from './dialogue';
const L = (who: string, text: string): Line => ({ who, text });
const ACT = (action: ActionSpec): Line => ({ who: 'act', text: '', action });
// act-30: the script the user writes with agy (docs/对白/剧本.md → `npm run script` → scriptData.json); a section there replaces the
// lines below; sections it does not have keep the code's
import SCRIPT from './scriptData.json';
const S = SCRIPT as Record<string, Line[]>;
const pick = (id: string, fallback: Line[]) => (S[id]?.length ? S[id] : fallback);
/** act-255: De-narrate a scriptData section — strip all passive `who: 'act'` stage-direction boxes while keeping exact voiced spoken text & poetic captions intact! */
const noAct = (id: string, fallback: Line[] = []): Line[] => pick(id, fallback).filter(l => l.who !== 'act');
/** act-255: Insert a Detroit-style interactive swipe action into a de-narrated script at `at` (negative indexes count from the end) */
const withAct = (id: string, at: number, action: ActionSpec, fallback: Line[] = []): Line[] => {
  const base = noAct(id, fallback);
  const idx = at < 0 ? Math.max(0, base.length + at) : Math.min(base.length, at);
  return [...base.slice(0, idx), ACT(action), ...base.slice(idx)];
};
const pool = (id: string, fallback: string[]) => (S[id]?.length ? S[id].map(l => l.text) : fallback);

/** the first time she wakes in the hideout (debug talkTest only; the prologue's waking is PRO_WAKE) */
export const WAKE_DUWU: Line[] = [L('duwu', '白哥！别乱动，你肋下还插着孙婆婆的银针！'), L('jiangjin', '……刀呢。'), L('duwu', '在火堆边烤着呢！')];
export const WAKE_SUNAO: Line[] = [L('sunao', '醒了？命倒硬。'), L('jiangjin', '银针拔了，我要出门。')];
/** 11-19 / act-255: De-narrated South boss confrontations — 3D camera cuts & Detroit execution swipes replace every passive `(act)` narration box */
export const CH_BEFORE: Line[][] = [1, 2, 3, 4, 5].map(n => noAct(`ch${n}_before`, []));
export const CH_AFTER: Line[][] = [
  withAct('ch1_after', -1, { verb: '按灰抹喉', swipe: 'right', dur: 0.26, custom: true, postBeat: 0.95, echo: '收回第一柄文家刀', echoSeal: '斩', echoTone: 'blade' }),
  withAct('ch2_after', -1, { verb: '横刃断颈', swipe: 'right', dur: 0.26, custom: true, postBeat: 0.95, echo: '收回第二柄文家刀', echoSeal: '斩', echoTone: 'blade' }),
  withAct('ch3_after', -1, { verb: '一刀断喉', swipe: 'right', dur: 0.24, custom: true, postBeat: 0.95, echo: '夺回朱漆匣与第三刀', echoSeal: '斩', echoTone: 'blade' }),
  withAct('ch4_after', -2, { verb: '挥刀了结', swipe: 'right', dur: 0.28, custom: true, postBeat: 1.0, echo: '收回第四柄文家刀', echoSeal: '斩', echoTone: 'blade' }),
  noAct('ch5_after', []),
];
export const CHULEI_BEFORE = CH_BEFORE[0], CHULEI_AFTER = CH_AFTER[0];
/** act-255: De-narrated endings — 3D cinematography & interactive Detroit swipes replace every passive stage direction; final poetic `caption` epigraphs stay intact */
const endingCInteractive = (id: string, fallback: Line[] = []): Line[] => {
  const base = noAct(id, fallback);
  if (base.length < 2) return base;
  return [
    ACT({ verb: '解开蒙眼布', swipe: 'right', dur: 0.36, sfx: 'reach', postBeat: 0.85, echo: '雪夜已尽，重见窑火', echoSeal: '明', echoTone: 'warm' }),
    ...base.slice(0, -1),
    ACT({ verb: '捧起热汤', swipe: 'up', dur: 0.32, sfx: 'reach', postBeat: 0.70 }),
    base[base.length - 1],
  ];
};
export const ENDING: Record<'a' | 'b' | 'c', Line[]> = {
  a: noAct('ending_a', []),
  b: [
    ACT({ verb: '归鞘放刀', swipe: 'down', dur: 0.34, sfx: 'reach', postBeat: 0.80, echo: '归鞘留刀，只带父刃', echoSeal: '释', echoTone: 'warm' }),
    ...noAct('ending_b', []),
  ],
  c: endingCInteractive('ending_c'),
};
export const ENDING_A_NO_DUWU: Line[] = noAct('ending_a_no_duwu', ENDING.a);
export const ENDING_C_NO_DUWU: Line[] = endingCInteractive('ending_c_no_duwu', ENDING.c);
/** When the north road is open but Du Wu's fate is still unknown, leave his seat empty. */
export function southernHomecoming(state: 'present' | 'missing' | 'dead') {
  const atKiln = (line: Line) => state !== 'missing' || line.who !== 'duwu';
  const a = state === 'dead' ? ENDING_A_NO_DUWU : ENDING.a;
  const c = state === 'dead' ? ENDING_C_NO_DUWU : ENDING.c;
  return {
    welcome: a.filter(l => l.who !== 'caption' && atKiln(l)),
    farewell: a.filter(l => l.who === 'caption'),
    hearth: c.filter(atKiln),
  };
}
export const DUWU_ROAD_1: Line[] = noAct('duwu_road_1', []);
export const DUWU_ROAD_2: Line[] = withAct('duwu_road_2', 2, {
  verb: '接过胡饼', swipe: 'up', dur: 0.28, sfx: 'reach', postBeat: 0.48,
  echo: '收下热饼，心底微暖', echoSeal: '暖', echoTone: 'warm',
});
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
/** act-255: De-narrated Act II "灶冷空车 · 斩链开北道" — Part A at empty donkey cart (with 俯身验车 swipe), Part B at chained West-North gate (with 斩断铁链 swipe climax + closing vow) */
export const DUWU_MISSING_CART: Line[] = [
  L('sunao', '灰驴自己跑回来的。天黑透了，人没见影。'),
  ACT({ verb: '俯身验车', swipe: 'down', dur: 0.30, sfx: 'reach', postBeat: 0.65, echo: '指尖触得焦炭箭号', echoSeal: '迹', echoTone: 'cold' }),
  { who: 'jiangjin', text: '……是他留的记号。车板上有药渣味。', mood: 'fierce' },
  { who: 'sunao', text: '北边官驿这两日封道捉夫，专往毒雾药坞送人。傻小子是去换盐扯棉布撞进网里的！', mood: 'stern' },
];
export const DUWU_MISSING_GATE_CUT: Line[] = [
  ACT({ verb: '斩断铁链', swipe: 'right', dur: 0.32, custom: true, echo: '斩链破封，北道已开', echoSeal: '断', echoTone: 'blade' }),
];
export const DUWU_MISSING_GATE_VOW: Line[] = [
  { who: 'jiangjin', text: '我去把他带回来。', mood: 'fierce' },
];
export const DUWU_MISSING: Line[] = [...DUWU_MISSING_CART, ...DUWU_MISSING_GATE_CUT, ...DUWU_MISSING_GATE_VOW];
export const NORTH_CLUE_1: Line[] = noAct('north_clue_1', []);
export const NORTH_CLUE_2: Line[] = withAct('north_clue_2', -1, {
  verb: '服散攥袖', swipe: 'up', dur: 0.28, sfx: 'grab', postBeat: 0.55,
  echo: '服辟毒散，攥破袖入雾', echoSeal: '誓', echoTone: 'warm',
});
export const NORTH_GEN_3: Line[] = noAct('north_gen_3', []);
export const NORTH_GEN_4: Line[] = noAct('north_gen_4', []);
/** act-255: De-narrated Act IV Climax (毒雾药坞 · 杜五诀别) — Part A (with 扑雪扶住他 swipe) → 1.75s UI-free rolling-flatbread silence shot → Part B (with 起身按刀 swipe) */
export const DUWU_DIE_NORTH_A: Line[] = [
  L('yindu', '哦？墙角那块废药渣，姑娘认得？……今早捉来试新方子的，骨头太脆，半碗都没扛过去。'),
  ACT({ verb: '扑雪扶住他', swipe: 'down', dur: 0.30, sfx: 'reach', postBeat: 0.55 }),
  { who: 'duwu', text: '白、白哥……别碰俺……这毒脏……别沾你手上……', mood: 'worry' },
  { who: 'jiangjin', text: '杜五！……撑住。我背你回窑，找孙婆婆。', mood: 'fierce' },
  { who: 'duwu', text: '别费劲了……冷……棉袄买了……没穿热乎……饼还揣里衣呢……没沾药……热的……', mood: 'worry' },
];
export const DUWU_DIE_NORTH_B: Line[] = [
  L('yindu', '啧，可惜了半副好药引。连个名姓都没问出来，便断了气。'),
  ACT({ verb: '起身按刀', swipe: 'up', dur: 0.32, custom: true, postBeat: 0.55, echo: '风雪骤停，杀意如冰', echoSeal: '诛', echoTone: 'blade' }),
  { who: 'jiangjin', text: '……殷毒。你别想死得痛快。', mood: 'fierce' },
];
export const DUWU_DIE_NORTH: Line[] = [...DUWU_DIE_NORTH_A, ...DUWU_DIE_NORTH_B];
export const DUWU_DIE: Line[] = DUWU_DIE_NORTH;
export const NORTH_BEFORE: Line[][] = [1, 2, 3, 4].map(n => noAct(`north_before_${n}`, []));
export const NORTH_AFTER: Line[][] = [
  withAct('north_after_1', -1, { verb: '斩栅入谷', swipe: 'right', dur: 0.26, custom: true, postBeat: 0.85, echo: '斩断官驿木栅，直入北谷', echoSeal: '破', echoTone: 'blade' }),
  withAct('north_after_2', -1, { verb: '断喉夺令', swipe: 'right', dur: 0.26, custom: true, postBeat: 0.90, echo: '手刃殷毒，夺得虎贲军令', echoSeal: '诛', echoTone: 'blade' }),
  withAct('north_after_3', -1, { verb: '拔刃斩甲', swipe: 'right', dur: 0.28, custom: true, postBeat: 0.85, echo: '破铁甲军寨，剑指函谷', echoSeal: '斩', echoTone: 'blade' }),
  withAct('north_after_4', 99, { verb: '一刀落定', swipe: 'right', dur: 0.30, custom: true, postBeat: 1.0, echo: '斩执棋太尉，焚尽黑棋卷宗', echoSeal: '决', echoTone: 'blade' }),
];
export const NORTH_ENDING: Line[] = noAct('north_ending', []);
/** C2: 北道通关兜底（若南线已结且显式播北道单线结局，不再提「司空府还有一笔旧账」） */
export const NORTH_ENDING_CLEARED: Line[] = NORTH_ENDING.map((l, i, arr) =>
  i === arr.length - 1 && l.who === 'jiangjin' ? { ...l, text: '清了。炉子还烧着。' } : l,
);
export const TRUE_ENDING: Line[] = withAct('true_ending', 2, {
  verb: '摘下蒙眼布', swipe: 'right', dur: 0.36, sfx: 'reach', postBeat: 0.85,
  echo: '摘布见火，汤尚微温', echoSeal: '明', echoTone: 'warm',
});
export const DUWU_MEMORIAL_INTRO: Line[] = noAct('duwu_memorial_intro', []);
/** C8.1: 杜五死后窑墙炭印不再增加，孙婆婆对着窑墙的戳心台词 */
export const DEATH_SUNAO_WALL_LINES: string[] = [
  '窑墙上他替你划的那排炭印，往后再没人往上添一道了。别死在外头。',
  '灰驴把你驮回来，直拿脑袋蹭那面画满炭道的泥墙。……傻小子走了，你得替他多喘两口气。',
];
export const DEATH_SUNAO_AFTER_DUWU: string[] = [...pool('death_sunao_after_duwu', []), ...DEATH_SUNAO_WALL_LINES];
/** C8.1: 杜五记账 —— 每次被灰驴驮回窑，杜五在窑墙上划一道焦炭损一句（按 profile.deaths 轮换；杜五死后永不再加） */
export const DUWU_TALLY_LINES: string[] = [
  '墙上先替你划第一道炭印。别瞪俺，以后好跟孙婆婆结驴草钱。',
  '两道了！灰驴今儿背你回来，半道上直打喷嚏，嫌你一身血腥味呛鼻子。',
  '三道！俺那根焦炭快磨秃了，白哥你下回能不能挑个离窑近点的沟躺着？',
  '四道了啊。死人堆里那么多尸首，独你每次摔得最板正，怀里还死箍着刀。',
  '五道，凑够一巴掌！俺左手才三根指头，再多俺可数不过来了。',
  '六道！刚拖你进门，孙婆婆白眼都快翻上房梁了，让俺先给你灌黑汤。',
  '七道。前儿城外乱兵都传开了，说有个白毛杀神，砍死了明儿还来，吓得哨兵换了三茬。',
  '八道了白哥！灰驴如今不用俺牵绳，听见刀响自己就往乱葬沟里溜达。',
  '九道。袄子补丁摞补丁，快比人家铁甲还厚了，咱下回绕着那帮拎大锤的走成不？',
  '十道！墙根这一排快画满啦，回头俺得搬个矮凳垫脚，往高处划去。',
  '十一道。行吧，反正躺沟里又不要钱，锅里米汤还热着，喝完歇会儿再去。',
  '又多一道！白哥你这命比俺那头倔灰驴还硬，阎王爷八成嫌你话少，懒得收。',
];
export function duwuDeathTallyLine(deaths: number): Line[] {
  const idx = Math.max(0, (Math.max(1, Math.floor(deaths)) - 1) % DUWU_TALLY_LINES.length);
  return [L('duwu', DUWU_TALLY_LINES[idx])];
}
/** C8.2（12-05 用户拍板：大字「卒」+ 8 句小字随机轮换，画面由美术分支接入渲染） */
export const DEATH_BIG_CHAR = '卒';
export const DEATH_SUBTITLE_NO_DUWU_WALL = '窑墙上，再没人划炭印了。';
export const DEATH_SUBTITLES_ALIVE: string[] = [
  '灰驴已在沟口候着。',
  '刀没松手，人先躺了。',
  '窑墙上，又多一道炭印。',
  '再偏半寸，孙婆婆就真拿草席卷了。',
  '过河卒子，这回没迈过去。',
  '阎王爷嫌你话太少，退货了。',
  '这趟亏了半锅热汤。',
  '天冷，先回窑烤烤火。',
];
export function pickDeathSubtitle(duwuDead: boolean, rnd = Math.random): string {
  const list = duwuDead
    ? DEATH_SUBTITLES_ALIVE.map(s => (s === '窑墙上，又多一道炭印。' ? DEATH_SUBTITLE_NO_DUWU_WALL : s))
    : DEATH_SUBTITLES_ALIVE;
  return list[Math.floor(rnd() * list.length) % list.length];
}
export const ENDING_PICK: string[] = pool('ending_pick', ['挥刀封喉，独入风雪', '留刀阁内，抽身而去', '斩断恩仇，抱刀归窑']);
export const ENDING_DESC: string[] = ['一刀封喉，孤身没入风雪', '留他性命，只带阿爹旧刀', '斩尽血仇，抱三十刀归窑'];
export const ENDING_DESC_WARM_C = '记下那碗汤，斩尽血仇抱刀归窑';
/** act-114 / act-255 三国名将客串（一～四关：赵云 / 吕布 / 夏侯惇 / 陆逊 — 已彻底去旁白） */
export const GEN_BEFORE: Line[][] = [1, 2, 3, 4].map(n => noAct(`gen${n}_before`, []));
export const GEN_AFTER: Line[][] = [1, 2, 3, 4].map(n => noAct(`gen${n}_after`, []));
/** what they say when she is dragged back after a death (one line each, picked at random) */
export const DEATH_POOL: Record<string, string[]> = {
  duwu: pool('death_duwu', ['白哥！我顺着刀环声才在泥沟里摸到你，险些晚了！', '黄巾贼换了巡山哨卡，下次走东边麦田，我挂了铜铃。', '别硬撑了，你吐出来的全是黑血，先喝口热米汤！',
    '那帮杂碎怕了！听说他们把破庙前院全埋上了火油罐。', '我的灰驴都累吐沫子了，白哥，咱歇半个时辰再去成吗？', '你的暗红腰布掉死人堆里了，我拼死给你捡回来了，洗净了。']),
  sunao: pool('death_sunao', ['又被抬回来了？再偏半寸，老身就直接给你钉棺材板了。', '咬碎闭息散的狠劲倒是利索，张嘴，把这碗乌头汤咽下去！', '耳后听宫穴给你扎透了，下次那群杂碎放冷箭，听准点！', '肩骨裂了三道缝，别拿你那双死人眼瞪我，忍着疼！']),
  fengtiebi: ['刀崩了口子，放着，我重淬。', '手还抖，先歇着，刀我来磨。', '十枚新柳叶镖，收好。', '命硬，这就够了。'],
};
/** a random line from someone's death pool, as a one-line scene */
export function deathLine(who: keyof typeof DEATH_POOL, rnd = Math.random, duwuAbsent = false): Line[] {
  if (duwuAbsent && who === 'duwu') who = 'sunao';
  const pool = duwuAbsent ? DEATH_POOL[who].filter(text => !text.includes('杜五')) : DEATH_POOL[who];
  return [L(who, pool[Math.floor(rnd() * pool.length) % pool.length])];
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
          { who: 'duwu', text: '肯喝就行！哎，小兄弟怎么称呼？', mood: 'grin' },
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

// ---------------------------------------------------------------- act-246 / act-255 据点三大同伴入驻剧情（精简电影短锋，去说明书感）
/** 冯铁臂入驻 · 寒山叩砧（老档据点兜底） */
export const ARRIVAL_FENG: Line[] = [
  { who: 'jiangjin', text: '……三轻两重。谁教你这么敲铁的。', mood: 'fierce' },
  L('fengtiebi', '寒山坞旧炉号。缺环刀出世，我循声来的。'),
  {
    who: 'fengtiebi',
    text: '阎虎剁了我右腕。你爹没淬完的刀，果然在你手里。',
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
          L('fengtiebi', '少废话。你爹的刀崩了口，看着刺眼。'),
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
          { who: 'jiangjin', text: '死人堆里爬出来的，不信嘴。', mood: 'fierce' },
          L('fengtiebi', '像你爹。刀淬废了，拿我这命抵。'),
        ],
      },
    ],
  },
  L('fengtiebi', '火场抢出的旧匣子，归你。炉子，我来点。'),
];

/** 韩越入驻 · 破庙寻刀（老档据点兜底） */
export const ARRIVAL_HUANYUE: Line[] = [
  L('huanyue', '石雷是你一刀封喉的？可惜，晚了一步。'),
  { who: 'jiangjin', text: '找石雷的，还是找我的。', mood: 'fierce' },
  {
    who: 'huanyue',
    text: '沛国韩越。本想试石雷那把快刀，叫你抢了先。',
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
          L('huanyue', '哈！够狠！刚杀完人，我不趁人之危。'),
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
          { who: 'jiangjin', text: '崔玄花了多少钱，买你来探路？', mood: 'fierce' },
          L('huanyue', '呸，我的剑不卖官狗，只认快刀。'),
        ],
      },
    ],
  },
  L('huanyue', '刀架我捎来了。别死在杂碎手里，你的刀归我试！'),
];

/** 卢昭入驻 · 逃火入窑（老档据点兜底） */
export const ARRIVAL_LUZHAO: Line[] = [
  { who: 'jiangjin', text: '止步。东桥暗渠外人寻不到，你是谁。', mood: 'fierce' },
  L('luzhao', '洛阳卢昭。火烧洛阳那夜，借你的乱逃出来的。'),
  {
    who: 'luzhao',
    text: '追兵搜得紧，借你破窑藏身。我不白住。',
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
          { who: 'jiangjin', text: '说。拿什么换活路。', mood: 'calm' },
          L('luzhao', '药草我打理，仇家行踪我来查。你只管杀人。'),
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
          { who: 'jiangjin', text: '世家嘴里，没一句实话。', mood: 'fierce' },
          L('luzhao', '看透了世家，才只信真敢杀人的刀。各取所需。'),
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

// ---------------------------------------------------------------- act-252 / act-255 三大据点同伴「大世界初遇」对话（短锋克制，零说明书腔）
/** 冯铁臂初遇 · 第一章黄巾残村 */
export const ARRIVAL_FENG_FIELD: Line[] = [
  { who: 'jiangjin', text: '……三轻两重。谁教你这么敲铁的。', mood: 'fierce' },
  L('fengtiebi', '寒山坞旧炉号。缺环刀出世，我循声来的。'),
  {
    who: 'fengtiebi',
    text: '阎虎剁了我右腕。你爹没淬完的刀，果然在你手里。',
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
          L('fengtiebi', '少废话。你爹的刀崩了口，看着刺眼。'),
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
          { who: 'jiangjin', text: '死人堆里爬出来的，不信嘴。', mood: 'fierce' },
          L('fengtiebi', '像你爹。刀淬废了，拿我这命抵。'),
        ],
      },
    ],
  },
  L('fengtiebi', '火场抢出的旧匣子，归你。破窑冷炉，我去点。'),
];

/** 韩越初遇 · 第一章破庙石雷战后 */
export const ARRIVAL_HUANYUE_FIELD: Line[] = [
  L('huanyue', '石雷是你一刀封喉的？可惜，晚了一步。'),
  { who: 'jiangjin', text: '找石雷的，还是找我的。', mood: 'fierce' },
  {
    who: 'huanyue',
    text: '沛国韩越。本想试石雷那把快刀，叫你抢了先。',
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
          L('huanyue', '哈！够狠！刚杀完人，我不趁人之危。'),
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
          { who: 'jiangjin', text: '崔玄花了多少钱，买你来探路？', mood: 'fierce' },
          L('huanyue', '呸，我的剑不卖官狗，只认快刀。'),
        ],
      },
    ],
  },
  L('huanyue', '破窑等你。别死在杂碎手里，你的刀归我试！'),
];

/** 卢昭初遇 · 第二章洛阳焚街 */
export const ARRIVAL_LUZHAO_FIELD: Line[] = [
  { who: 'jiangjin', text: '止步。囚车里出来的，你是谁。', mood: 'fierce' },
  L('luzhao', '洛阳卢昭。借你的乱，砸开了铁锁。'),
  {
    who: 'luzhao',
    text: '城门封了，借你嵩山破窑避避风头。我不白住。',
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
          { who: 'jiangjin', text: '说。拿什么换活路。', mood: 'calm' },
          L('luzhao', '药草我打理，仇家行踪我来查。你只管杀人。'),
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
          { who: 'jiangjin', text: '世家嘴里，没一句实话。', mood: 'fierce' },
          L('luzhao', '看透了世家，才只信真敢杀人的刀。各取所需。'),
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
/** C6: 早期态度选择（喝热汤 / 补袄默许 / 嘱咐添衣 / 洛阳接胡饼）决定结局菜单是否解锁「抱刀归窑」(C) */
export function availableEndings(p: Profile): Array<'a' | 'b' | 'c'> {
  const seen = p.seen ?? {};
  const refusedPrologue = !!seen['choice_wake_refuse'];
  const openedUp = !!(seen['choice_wake_drink'] || seen['choice_bond1_warm'] || seen['choice_bond2_care'] || seen['duwu_road_2']);
  if (refusedPrologue && !openedUp) return ['a', 'b'];
  return ['a', 'b', 'c'];
}
/** C6: 序章喝汤且后续仍展露暖意时，结局 C 副标题给出呼应 */
export function hasDeepWarmth(p: Profile): boolean {
  const seen = p.seen ?? {};
  return !!seen['choice_wake_drink'] && !!(seen['choice_bond1_warm'] || seen['choice_bond2_care'] || seen['duwu_road_2']);
}
/** act-246 / C4 / C7: Pick a hideout NPC line strictly matching their current relationship tier AND prologue choice memory */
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

