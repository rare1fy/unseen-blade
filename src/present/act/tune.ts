// 动作原型的手感参数（调参面板 act/tunePanel.ts 直接改这里，改完即时生效）。
// 11-16 用户调过一轮：跟手 42、顿帧 1.4、震屏 2、镜头高 11.6 / 后退 16.4 / 视角 45、前引 0.6，其余是第一版。
// 11-18 act-43 反馈：用户调的一版写回默认（冲刺冷却 0.6、出刀速度 0.8、普攻 7、出刀前冲 0.6、按住 0.35 才算藏锋、蓄满 0.65、
// 一闪停顿 0.3、劈山 12、顿帧 1.5、震屏 2.5、敌人出手间隔 1.3、镜头前引 0.8）
// 出征与读档都从未缩放值起算。序章和各房间会改写 TUNE，不能用它倒推出下一局的基准。
export const foeBaseline = (windupMul = 1) => ({
  hp: 1, dmg: 1, aggression: 0.95 / Math.max(0.5, windupMul), calm: 0.72, attackers: 2,
});
const base = foeBaseline();
export const TUNE = {
  // 主角
  heroSpeed: 5.4,        // 跑速 m/s
  heroAccel: 42,         // 起步 / 转向的跟手程度（越大越跟手）
  dashDist: 3.6, dashTime: 0.2, dashCd: 0.58, dashIframe: 0.19,
  /** 五段连斩每一刀的时长（秒：横斩、反撩、回身旋斩、连刺、跃起重劈）；整体再乘 atkSpeed 的倒数 */
  // 11-16 用户：「攻击动作有点太快了」「攻击的动作频率还是有点太高了」→ 每刀加长，且要做完 chainAt 才接下一刀
  // 11-18 用户：「现在一招一式节奏都差不多」→ 快、快、蓄、连、重：每刀的时间按 hero.ts CUT_T 重新分配（起手先慢后快、两三帧砍到、
  // 停住、慢收），下一刀从「这一刀停完」开始接（不再一律做完 75%）；这里只是每刀的总长
  // act-234 / act-241 轻重武器攻速分层: 基准攻速回调至 0.87（开场出刀清脆不笨重），具体快慢由四柄名刀各自 durMul 拉开（霜鳞快、寒山稳、无锋厚、惊雷沉）
  k1: 0.46, k2: 0.46, k3: 0.62, k4: 0.58, k5: 0.88, atkSpeed: 0.87,
  atkRange: 1.95, atkDmg: 6, finDmg: 18,
  /** 出刀往前冲（米，各段再乘自己的倍数：横斩 1、反撩 0.8、旋斩 0.4、连刺 1.2、重劈 1.5）；前面有敌人时冲到离它多远停下（米） */
  atkLunge: 0.6, lungeStop: 0.7,
  /** 按住多久算蓄力（秒），蓄满要多久 */
  holdToCharge: 0.35, chargeFull: 0.65, relDist: 3.8, relDmg: 14,
  /** 入鞘（按住斩）时的移速，跑速的几成 —— 11-16 用户问「见切的时候不能移动是吗」：能挪，原来写死 0.3，现在可调 */
  stanceSpeed: 0.35,
  /** 飞镖（act-13 用户：影分身「比较鸡肋」→「改成丢飞镖的普攻」）：伤害、两枚之间的间隔（秒，按住连甩）、速度、射程（米） */
  dartDmg: 4, dartCd: 0.3, dartSpeed: 26, dartRange: 10,
  /** act-14 用户「飞刀太bt了，没有CD，囤3把刀然后转CD吧」：身上囤几把，用完后冷却几秒补满 */
  dartCharges: 3, dartReload: 4,
  /** 招式联动（act-14 用户：「几个基础操作要有招式联动」）：穿风斩冲多远（米）、伤害；追影——飞镖插在敌人身上可追的时间（秒） */
  dashCutDist: 2.1, dashCutDmg: 9, chaseWin: 2,
  /** 派生窗口（11-17 用户：「连招的窗口很多都太短了，很难放的出来，更很难被玩家感知到」）：冲刺在地上停下后，冲刺类派生（穿风斩 / 回身镖 /
   *  穿心腿）还能接多久（秒）；砍中类派生（挑云 / 迎面镖）在出刀那一下后多久内都算（秒，下一刀已经开始也算）；游身斩在冲刺后多久内（秒） */
  linkDash: 0.3, linkCut: 0.5, linkKeep: 0.6,
  /** 气（11-17 用户：「缺少了一个限制放强力技能的战斗资源，比如能量」）：三格，连招和派生砍中攒、藏锋拔刀一次花一格。攒气倍率；每间屋开场至少
   *  几格；屏息——藏锋蓄满后最多再撑几秒，到头吐气收势、这一格白花 */
  qiGain: 1, qiStart: 1, stanceHold: 1.2,
  // 11-18 一闪：箭步斩 / 破势冲到头后，世界停住多久再裂开（秒）
  iaiBeat: 0.16,   // (11-18 用户：「一闪的顿帧时间有点太长了，稍微减短一点点」: 0.3 → 0.22；又在面板里调了一版：「现在0.16效果好点」→ 0.16)
  /** 跳：最高点离地（米）、整段滞空（秒）；下劈的伤害和冲击半径 */
  jumpH: 1.3, jumpT: 0.55, plungeDmg: 12, plungeR: 2.1,
  /** 二段跳（11-16 用户「要有二段跳！」）：空中再按跳，再往上蹿多高（米），带一个前空翻 */
  jump2H: 1.8,   // act-14 用户「二段跳高度不够」：1.0 → 1.8
  heroHp: 100, hurtIframe: 0.55,
  // 打击感
  hitstop: 1.5, shake: 2.5, knock: 1,
  /** 砍飞箭那一下：顿帧（秒）、之后慢放多久（秒）、弹回去的伤害 */
  deflectStop: 0.11, deflectSlow: 0.18, deflectDmg: 16,
  /** 砍箭窗口（秒）：每一刀从命中前 0.1 秒起，刀挡箭这么久（act-07 用户：「砍箭的反馈窗口太短了」） */
  deflectWin: 0.35,
  /** 完美闪避（冲刺无敌时躲过一记会打中的攻击，或跳过低招）：慢放多久（秒）；奖励「反击」持续多久（秒）、下一刀伤害倍数 */
  dodgeSlow: 0.35, counterTime: 2, counterMul: 1.6,
  /** 居合 · 见切（act-09 用户：「居合那种招数，按住，看准时机出招霸体反弹」）：松手抽刀后多久之内挨打算见切（秒）、反弹给出手者的伤害 */
  iaiWin: 0.25, iaiReflect: 18,
  /** 绝 · 一刀（杀意满三格后随时可按绝技键直出，不再弹出慢放 QTE） */
  ultDmg: 52,
  /** act-265 氛围优先 QTE：爽快有代入感的电影级拼刀（2.1s · 轻按/按住皆可稳推）与宽容连环接刀（±0.32s + 撞心微慢放） */
  clashTime: 2.1, clashPush: 0.155, clashElite: 0.30, clashBoss: 0.38, chainWin: 0.32, qteCamD: 7.4, qteCamH: 2.65,
  // 敌人
  enemyHp: base.hp, enemyDmg: base.dmg, aggression: base.aggression,
  atkCalm: base.calm,
  /** 近战和远程合计，随章节逐步增至四人。 */
  maxAttackers: base.attackers,
  /** 摇杆：0 = 左下区域里按哪儿出在哪儿（之后底座不动），1 = 固定在左下角 */
  stickFixed: 0,
  // 镜头
  camH: 11.6, camD: 16.4, camFov: 45, camLead: 0.45,
  // 28a 破庙 · 石雷（雷认铜 + 阙柱 + 天公降雷）
  templeCopperRange: 2.6,     // 雷认铜吸引半径（米）
  templeCopperCd: 5.0,        // 铜钟 / 阙柱被劈后冷却（秒，余音未散）
  templeFlagBlastR: 2.2,      // 雷旗被雷劈中炸开半径（米）
  templeFlagBlastDmg: 30,     // 雷旗炸开对旁边护法的伤害
  templeQueAutoMin: 6.0,      // 二阶段阙柱自己挨雷间隔下限（秒）
  templeQueAutoMax: 9.0,      // 二阶段阙柱自己挨雷间隔上限（秒）
  templeQueArcR: 1.8,         // 阙柱脚地面电弧伤人半径（米）
  templeSkyCallCd: 11.0,      // 三阶段新招「天公降雷」间隔（秒）
  templeSkyStampGap: 0.55,    // 戟杆顿地三下间隔（秒）
  templeSkyWarnR: 3.2,        // 天公降雷大圈预警半径（米）
  templeSkyWinStart: 0.15,    // 第三下顿地后破势接雷窗口起点（秒）
  templeSkyWinEnd: 0.55,      // 第三下顿地后破势接雷窗口终点（秒）
  templeSkyCatchRange: 7.0,   // 破势接雷最大距离（米）
  templeSkyCatchPct: 0.12,    // 接住后雷劈进石雷的最大血量比例（12%）
  templeSkyKneelDur: 2.0,     // 接住后石雷跪地时间（秒）
  templeSkyMissMul: 1.5,      // 没接住时大圈落雷伤害倍率（现有单道雷的 1.5 倍）
};
export type TuneKey = keyof typeof TUNE;

// 第二次携构筑跨章开始收束，第三次达到全值。古窑直开、首次追击都保留原曲线。
const lateStreak = (depth: number) => Math.min(1, Math.max(0, depth - 1) / 2);

/** 增伤合计超过 +100% 后，仅让超出部分递减。破势倍率和必暴仍完整结算。 */
export function streakDamageBonus(bonus: number, depth = 0) {
  return bonus - Math.max(0, bonus - 1) * .5 * lateStreak(depth);
}

/** 先按目标血量和身份分配威力，再用章节上限约束连战中不断增长的血量收益。 */
export function ultimateBudget(region: number, maxHp: number, boss: boolean, elite: boolean, mul = 1, depth = 0) {
  const base = Math.round(TUNE.ultDmg * (1 + 0.35 * region) * mul);
  if (boss) return Math.min(base * 2, Math.max(30, Math.round(maxHp * 0.13 * mul)));
  const damage = elite ? Math.min(base * 1.4, Math.max(24, Math.round(maxHp * 0.40 * mul)))
    : Math.min(base, Math.max(18, Math.round(maxHp * 0.80 * mul)));
  if (depth < 2) return damage;
  // 轻兵留足收割伤害。重兵血量越高，绝技从其血量中白拿的威力越少，锻刀倍率照常生效。
  const threshold = 16 + maxHp * (elite ? .32 : .45);
  return Math.round(damage - Math.max(0, damage - threshold) * .9 * lateStreak(depth));
}
/** 面板里显示的范围和中文名 */
export const TUNE_UI: Array<[TuneKey, string, number, number, number]> = [
  ['heroSpeed', '跑速', 3, 8, 0.1], ['heroAccel', '跟手', 8, 60, 1],
  ['dashDist', '冲刺距离', 1.5, 6, 0.1], ['dashTime', '冲刺时长', 0.1, 0.4, 0.01], ['dashCd', '冲刺冷却', 0, 1.2, 0.02],
  ['jumpH', '跳的高度', 0.5, 2.5, 0.05], ['jump2H', '二段跳高度', 0, 2.5, 0.05], ['jumpT', '滞空时间', 0.3, 1, 0.01], ['plungeDmg', '劈山伤害', 5, 40, 1], ['plungeR', '劈山范围', 1, 4, 0.1],
  ['atkSpeed', '出刀速度', 0.6, 1.6, 0.05], ['atkLunge', '出刀前冲', 0, 3, 0.05], ['lungeStop', '前冲停在离敌多远', 0.2, 2, 0.05],
  ['atkRange', '刀的距离', 1.2, 3, 0.05], ['atkDmg', '普攻伤害', 3, 20, 1], ['finDmg', '收尾一刀伤害', 6, 40, 1],
  ['holdToCharge', '按住多久算藏锋（短于它松手 = 一刀）', 0.12, 0.5, 0.01], ['stanceSpeed', '藏锋时移速（跑速的几成）', 0, 1, 0.05], ['chargeFull', '蓄满时间', 0.3, 1.5, 0.05], ['relDist', '突进距离', 2, 6, 0.1],
  ['dartDmg', '飞镖伤害', 1, 12, 1], ['dartCd', '飞镖间隔（秒）', 0.1, 1, 0.02], ['dartSpeed', '飞镖速度', 10, 40, 1], ['dartRange', '飞镖射程', 4, 16, 0.5], ['dartCharges', '飞镖囤几把', 1, 6, 1], ['dartReload', '飞镖冷却（秒）', 0.5, 10, 0.1],
  ['dashCutDist', '穿风斩距离', 1.0, 6, 0.1], ['dashCutDmg', '穿风斩伤害', 4, 40, 1], ['chaseWin', '寻声窗口（秒）', 0.4, 3, 0.1],
  ['linkDash', '派生窗口：冲刺停下后还能接（秒）', 0, 0.8, 0.02], ['linkCut', '派生窗口：砍中后多久内（秒）', 0.2, 1.2, 0.02], ['linkKeep', '派生窗口：游身斩（冲刺后，秒）', 0.2, 1.5, 0.05],
  ['qiGain', '攒气倍率', 0, 3, 0.1], ['qiStart', '每间屋开场的气（格）', 0, 3, 0.5], ['stanceHold', '屏息：藏锋蓄满后最多再撑（秒）', 0.3, 4, 0.1], ['iaiBeat', '一闪：冲到头后停多久再裂开（秒）', 0, 0.6, 0.01],
  ['hitstop', '顿帧', 0, 2.5, 0.05], ['shake', '震屏', 0, 3, 0.05], ['knock', '击退', 0, 2, 0.05],
  ['deflectWin', '砍箭窗口（秒）', 0.1, 0.8, 0.01], ['deflectStop', '弹箭顿帧', 0, 0.3, 0.01], ['deflectSlow', '弹箭慢放', 0, 0.6, 0.02], ['deflectDmg', '弹箭伤害', 4, 40, 1],
  ['dodgeSlow', '完美闪避慢放', 0, 1, 0.02], ['counterTime', '回锋斩持续（秒）', 0.5, 4, 0.1], ['counterMul', '回锋斩伤害倍数', 1, 4, 0.1],
  ['iaiWin', '破势窗口（秒）', 0.08, 0.6, 0.01], ['iaiReflect', '破势反弹伤害', 5, 60, 1], ['ultDmg', '不见刀伤害', 20, 150, 5],
  ['clashTime', '拼刀：定胜负（秒）', 1, 4, 0.1], ['clashPush', '拼刀：点一下推多少', 0.02, 0.25, 0.005], ['clashElite', '拼刀：精英回压（每秒）', 0, 1, 0.02], ['clashBoss', '拼刀：头目回压（每秒）', 0, 1.2, 0.02],
  ['chainWin', '连环破势：判定窗口（± 秒）', 0.04, 0.5, 0.01], ['qteCamD', 'QTE 镜头距离', 3, 12, 0.1], ['qteCamH', 'QTE 镜头高度', 1.2, 6, 0.1],
  ['enemyHp', '敌人血量', 0.3, 3, 0.05], ['enemyDmg', '敌人伤害', 0, 3, 0.05], ['aggression', '敌人凶度', 0.4, 2, 0.05], ['maxAttackers', '同时出手', 1, 5, 1], ['atkCalm', '出手间隙（秒）', 0, 2, 0.05],
  ['stickFixed', '摇杆（0 区域内浮动 / 1 固定）', 0, 1, 1],
  ['camH', '镜头高度', 4, 24, 0.2], ['camD', '镜头后退', 4, 24, 0.2], ['camFov', '视角', 20, 70, 1], ['camLead', '镜头前引', 0, 1.2, 0.02],
];
