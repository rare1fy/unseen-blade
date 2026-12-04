// 据点人物的台词和局外成长的文案（agy 写，我核对；act-20）。who 用 dialogue.ts CAST 的 id。
/** a word when the heroine walks up to someone and presses 斩 (one picked at random) */
import SCRIPT from './scriptData.json';
const SC = SCRIPT as Record<string, Array<{ who: string; text: string }>>;
const pool = (id: string, fallback: string[]) => (SC[id]?.length ? SC[id].map(l => l.text) : fallback);
export const NPC_LINES: Record<string, string[]> = {"duwu": ["白哥，肉饼刚出炉，揣两块路上垫肚子！", "我这三根指头搓的麻绳，结实着呢，带上？", "白哥，水囊灌满烈酒了，外头风硬，暖暖身。", "别省那几个钱，白哥，吃饱了才有力气砍人！"], "sunao": ["裹胸布勒那么紧，不怕闷死？过来下针。", "死丫头命真硬，流这么多血还没断气。", "别拿瞎眼唬老身，我剩这只眼比你亮堂。", "药罐子煨着呢，想多活几日就把衣裳褪了。"], "fengtiebi": ["刀拿来。", "火正旺，要锻什么。", "缺口崩得不轻。", "残铁够了就放砧上。"], "luzhao": ["我要借你的刀铺路，你自然不能死得太早。", "东边药畦我已按水势整好，各取所需罢了。", "文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。", "名册上又添了新动静。门阀的账，迟早都要算清。"], "huanyue": ["破庙那一刀我可记着，你不准死在杂碎手里。", "等你身上的伤养利索了，再来接我三剑。", "石阶上喝一口山泉酿，倒比洛阳城里的酒痛快。刀换了手，就去西边大试剑坪先劈两下听听响。", "快刀重势、重刀破阵、断刃听声——哪一柄顺手，全看你自己。", "步子虚成这样？接着，多出来的金创药。"]};
/** act-246: 杜五初醒生疏阶段干粮邀约（改口称「白哥」前先拘谨称「刘兄弟」） */
export const MEAL_OFFER_T0: string[] = [
  '刘兄弟，窑里刚拢上火，挑样干粮垫垫肚子再出门吧。',
  '外头乱得很，挑一样揣怀里，俺不敢多问，保命要紧。',
];
/** act-246: 据点五人三阶慢热关系台词池（Lv.0 生疏戒备 → Lv.1 渐生默契 → Lv.2 托付交心） */
export const NPC_TIER_LINES: Record<'duwu' | 'sunao' | 'fengtiebi' | 'luzhao' | 'huanyue', [string[], string[], string[]]> = {
  duwu: [
    [
      '刘兄弟放心，俺离远点烤火，绝不乱碰你的刀。',
      '死人老实，不抢食也不骗人。俺宁可守着死人。',
      '左手少这两根指头？荒年抢半块饼，叫人剁的。',
    ],
    [
      '那片麦子烧了三天，俺蹲沟里闻了三天糊味。',
      '白哥，你半夜磨刀那沙沙声，听得俺后背发凉。',
      '胡饼刚从灶灰里扒出来，揣怀里，出刀不心慌。',
      '白哥瞅着比俺还小，满头头发咋全白了？',
    ],
    [
      '俺瓦罐里攒了些五铢钱，等你忙完，咱打壶好酒。',
      '路滑，早些回来，俺在窑门口点着柴堆等你。',
      '胡饼刚从灶灰里扒出来，揣怀里，出刀不心慌。',
    ],
  ],
  sunao: [
    [
      '药钱都记在窑壁上了。活着带沸血药引回来抵账，别死在外头。',
      '外头尽是死人烂肉，看不见，倒省得脏了眼。',
    ],
    [
      '束胸布勒那么死，换气不顺。这破窑里没人看你。',
      '老身这只瞎眼，是在宫墙里哭坏的。你这双呢？',
      '杜五那愣头青，到现在还当你是条铁打的好汉。',
      '苦药在瓦罐里咕嘟着。喝一口，能多挺半宿。',
    ],
    [
      '伸手烤烤炭火。肉长的手冻僵了，刀可不认人。',
      '去吧。灶上给你留着温水，回来把血泥洗掉。',
      '苦药在瓦罐里咕嘟着。喝一口，能多挺半宿。',
    ],
  ],
  fengtiebi: [
    ['刀拿来。', '残铁够了就放砧上。'],
    ['火正旺，要锻什么。', '缺口崩得不轻。'],
    ['夺回来的文家刀，我都擦过油了。师兄泉下能瞑目。', '这把乌沉越淬越像当年寒山坞的火色。别折在半路。'],
  ],
  luzhao: [
    ['我要借你的刀铺路，你自然不能死得太早。', '东边药畦我已按水势整好，各取所需罢了。'],
    ['文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。', '我要借你的刀铺路，你自然不能死得太早。'],
    ['名册上又添了新动静。门阀的账，迟早都要算清。', '文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。'],
  ],
  huanyue: [
    ['破庙那一刀我可记着，你不准死在杂碎手里。', '等你身上的伤养利索了，再来接我三剑。'],
    ['石阶上喝一口山泉酿，倒比洛阳城里的酒痛快。刀换了手，就去西边大试剑坪先劈两下听听响。', '快刀重势、重刀破阵、断刃听声——哪一柄顺手，全看你自己。'],
    ['步子虚成这样？接着，多出来的金创药。', '快刀重势、重刀破阵、断刃听声——哪一柄顺手，全看你自己。'],
  ],
};
/** the line before the smith's / the healer's upgrade list */
export const UP_LINES: Record<string, string[]> = {"sunao": ["沸血药引备好了，忍着点，扎偏一寸可不怪我。", "坐稳了，这几针下去，鬼门关前也能抢回条命。"], "fengtiebi": ["按稳刀脊，看火。", "残铁入炉，别眨眼。"]};
/** not enough to pay */
export const POOR_LINES: Record<string, string> = {"sunao": "药引不够，老身总不能拿白水给你熬命。", "fengtiebi": "铁不够，下趟多带点。"};
/** the upgrades' names and two lines (meta.ts ids) */
export const UP_COPY: Record<string, [string, string, string]> = {"blade": ["百辟刀身", "残铁重打，刀口更狠", "每级伤害 +5% · 暴击 +2%"], "haste": ["极锋开刃", "薄刃轻磨，挥刀更疾", "每级出刀速度 +5%"], "charge": ["淬柄纳气", "握柄通脉，藏锋聚气更快", "加快藏锋蓄力与攻击回气"], "darts": ["袖底镖匣", "匣槽改宽，暗器趁手", "每级 +1 枚飞镖 · 装填缩短 12%"], "reroll": ["重铸炉火", "回炉再炼，换牌重挑", "每级每局多 1 次重选机会"], "manual": ["寒山旧谱", "每局动身出窑之前", "可先挑一本旧刀谱"], "vigor": ["沸血筋骨", "烈药行针，身子骨硬", "每级气血上限 +12"], "breath": ["绝处闭息", "每局抵挡一次致命伤", "免死并保留 25% 气血"], "intent": ["出鞘杀意", "每间开战前自动蓄势", "自带 1 格杀意与半格真气"], "leech": ["破势养气", "破势或完美闪避回复气血", "每级回复 3 点气血"], "ear": ["贯耳听宫", "长针刺穴，耳力更尖", "敌人出招变慢，更易闪避与破势"]};
/** the haul on the way home: alive / dragged back ({iron}, {herb}) */
const HAUL_BODY = "百辟残铁 {iron} · 沸血药引 {herb}";
export const HAUL = [["活着带回", HAUL_BODY], ["血里捞回", HAUL_BODY]] as const;

/** 杜五's provisions for the next trip (agy, 11-17): pick one; it goes with her on the next run only */
export const MEALS: Array<{ id: 'feast' | 'purse' | 'wine'; name: string; desc: string }> = [{"id": "feast", "name": "炙肉胡饼", "desc": "这一趟血量上限+15"}, {"id": "purse", "name": "五铢钱囊", "desc": "这一趟出门带40枚铜钱"}, {"id": "wine", "name": "姜枣热茶", "desc": "攻速+8% · 移速+6% · 攒气+20%"}];
export const MEAL_LINES: { offer: string[]; packed: string[]; after: Record<string, string> } = {"offer": ["白哥，窑里刚拢上火，挑样趁手的带上再走呗。", "外头死人比活人多，俺老杜别的不会，管饱还在行。", "空着肚子咋拼刀子？紧着挑一样，骡车套好等你咧。"], "packed": ["白哥，东西都揣怀里咧，快去快回！", "古窑家底就这点，莫看俺咧，赶紧动身吧。"], "after": {"feast": "俺拿三根指头揉的面，瓷实，吃饱了抗揍！", "purse": "收尸攒下的铜钱，白哥路上也好打点。", "wine": "老姜配红枣熬滚了，喝下去身轻手快，出刀顺溜！"}};

/** 刘白 at the stele of names (agy, 11-17): none struck yet / 褚雷 struck / the moment she cuts his name */
export const STELE_LINES: { none: string[]; one: string[]; strike: string } = {"none": ["四行刻痕还在指下硌着，一个都没平。", "石雷二字抠得最深，指腹按下去，眼窝还烫。", "碑石冻手，笔画尚浅，得拿血再喂一遍。"], "one": ["第一道刀痕极深，崩开的石茬有些扎手。", "石雷那行断了，指下还剩三个名字。", "摸过这记新劈的深槽，眼底那捧沸灰才算凉透。"], "strike": "刀入青石三寸，字碎。石雷，这一笔销了。"};
// act-30: the script the user writes with agy (docs/对白/剧本.md → `npm run script`) replaces these pools where it has them
NPC_LINES.duwu = pool('npc_duwu', NPC_LINES.duwu); NPC_LINES.sunao = pool('npc_sunao', NPC_LINES.sunao);
STELE_LINES.none = pool('stele_none', STELE_LINES.none); STELE_LINES.one = pool('stele_one', STELE_LINES.one); STELE_LINES.strike = pool('stele_strike', [STELE_LINES.strike])[0];
