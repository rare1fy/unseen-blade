// 全招式与特效演武场（act-140 初版 → act-251 重整）：
// 打开方式：网址加 ?moves，或桌面的「不见刀_全招式预览.html」。
// 顶部常驻四柄名刀一键切换，右侧 5 大分页清晰归类，零杂乱堆砌：
//   1. 核心招式：普攻 / 冲刺斩 / 藏锋拔刀 / 柳叶镖 / 普通劈山 vs 高空坠斩（按刀重分级裂地）/ 破势弹反 / 当前名刀绝技
//   2. QTE · 特效：拼刀角力 / 连环破势 / 子弹时间·听弦断箭（支持「亲手按 J 实操」与「自动代打看演出」切换）+ 四把名刀大招收尾直测 + 飘字检视
//   3. 名刀 · 刀谱：紧跟顶部所选名刀，只呈现当前名刀的专属技 + 绝技 + 4 本专属刀谱（单本隔离，一眼看清质变）
//   4. 流派秘传：16 项秘传按「血刃 / 破势 / 影脉 / 化劲」四大流派着色分组
//   5. 沙盒模拟：一键切换 7 种靶阵、射箭、满杀意、一闪就绪、全刀谱开关、单类/全局巡演
import { onUpdate } from '../engine/world';
import { FX } from '../engine/clock';
import { WEAPON_ORDER, WEAPONS, type WeaponId } from './weapons';
import { MANUALS } from './manuals';
import { BOONS, type BoonId } from './boons';

export type Btn = 'attack' | 'dash' | 'special' | 'jump';
export type StageFormation = 'line' | 'ring' | 'close' | 'far' | 'lowhp' | 'decoy' | 'duel';
export type QtePreviewKind = 'clash' | 'chain' | 'arrow';
export interface StageSetup {
  weapon?: WeaponId;
  weaponLv?: number;
  manuals?: string[] | 'all';
  boons?: Partial<Record<BoonId, number>>;
  formation?: StageFormation;
  heroHp?: number;
  intent?: number;
  freeFlash?: boolean;
  qi?: number;
}
export interface QtePreviewState {
  mode: QtePreviewKind | null;
  stage: string;
  m: number;
  beat: number;
  beats: number;
  toBeat: number | null;
}
export interface MovesHost {
  resetStage(setup?: StageSetup): void;
  weapon(): WeaponId;
  setWeapon(id: WeaponId, lv?: number): void;
  hold(b: Btn, sec: number): void;
  stick(x: number, y: number, sec: number): void;
  arrow(d: number): void;
  hero(): { x: number; y: number; z: number; yaw: number };
  cam(base: number[] | null, look?: number[], fov?: number): void;
  setSpeed(s: number): void;
  speed(): number;
  ult(): void;
  qte(kind: QtePreviewKind): boolean;
  qteState(): QtePreviewState;
  abortQte(): void;
  popups(): void;
  setIntent(n: number): void;
  grantFreeFlash(): void;
}

type TabId = 'core' | 'qte' | 'weapon' | 'boon' | 'sandbox';
type CatId = 'core' | 'qte' | 'ult' | 'weapon' | 'manual' | 'boon';
type BoonSchool = 'bleed' | 'poise' | 'shadow' | 'flow';

const CAT_LABEL: Record<CatId, string> = {
  core: '核心招式',
  qte: '水墨 QTE',
  ult: '名刀绝技',
  weapon: '名刀招牌',
  manual: '刀谱派生',
  boon: '流派秘传',
};
const CAT_COL: Record<CatId, string> = {
  core: '#e8dcc2',
  qte: '#ff7b5c',
  ult: '#ffd86b',
  weapon: '#f2c462',
  manual: '#7de0c2',
  boon: '#d49cff',
};
const WEAPON_WEIGHT: Record<WeaponId, { tag: string; trait: string; ultTitle: string }> = {
  hanshan: { tag: '中刀 · 5段', trait: '清冷均衡 · 末刀月牙 · 普通落斩浅裂痕', ultTitle: '寒山 · 斩雪收刀' },
  thunder: { tag: '重刀 · 3段', trait: '霸体厚重 · 裂阵落雷 · 落地重裂坑', ultTitle: '惊雷 · 负刀引雷' },
  frost: { tag: '轻刃 · 6段', trait: '极速连斩 · 霜针霜爆 · 落地轻霜尘无大坑', ultTitle: '霜鳞 · 转刃冰绽' },
  blunt: { tag: '重刃 · 2段', trait: '破势听声 · 弹反一闪 · 落地震岳裂地', ultTitle: '无锋 · 插刀震岳' },
};

interface StepEvent {
  at: number;
  run: (ctx: RunCtx) => void;
}
interface RunCtx {
  host: MovesHost;
  tap: (b: Btn) => void;
  hold: (b: Btn, gameSec: number) => void;
  stick: (x: number, y: number, gameSec: number) => void;
}
interface MoveEntry {
  id: string;
  tab: TabId;
  cat: CatId;
  subGroup?: string;
  school?: BoonSchool;
  name: string;
  short?: string;
  keys: string;
  tip: string;
  accent?: string;
  /** forced weapon (omitted = follows top weapon selector!) */
  weapon?: WeaponId;
  /** isolate specific manual(s) so base vs manual difference is unmistakable */
  manuals?: string[] | 'all';
  boon?: BoonId;
  formation?: StageFormation;
  heroHp?: number;
  intent?: number;
  freeFlash?: boolean;
  /** forces 'game' camera so cinematic QTE / over-the-shoulder / Ult camera works cleanly */
  useGameCam?: boolean;
  /** interactive QTE entry (never auto-reset mid-QTE) */
  qteKind?: QtePreviewKind;
  span: number;
  steps: (wid: WeaponId) => StepEvent[];
}

function comboSteps(wid: WeaponId, maxCuts?: number): StepEvent[] {
  const n = Math.min(maxCuts ?? WEAPONS[wid].cuts.length, WEAPONS[wid].cuts.length);
  const gaps: Record<WeaponId, number[]> = {
    hanshan: [0, 0.32, 0.64, 1.08, 1.54],
    thunder: [0, 0.46, 0.94],
    frost: [0, 0.22, 0.44, 0.74, 0.98, 1.34],
    blunt: [0, 0.36],
  };
  const ts = gaps[wid];
  const out: StepEvent[] = [];
  for (let i = 0; i < n; i++) out.push({ at: ts[i] ?? i * 0.34, run: c => c.tap('attack') });
  return out;
}

const manualMap = new Map(MANUALS.map(m => [m.id, m]));
const boonMap = new Map(BOONS.map(b => [b.id, b]));
const mDesc = (id: string) => manualMap.get(id as never)?.desc[0] ?? '';
const bDesc = (id: BoonId) => boonMap.get(id)?.eff ?? '';

const ENTRIES: MoveEntry[] = [
  // ================================================================ TAB 1: 核心招式（随上方所选名刀实时演示）
  {
    id: 'core_combo', tab: 'core', cat: 'core', subGroup: '普攻与位移',
    name: '普攻全连段（随当前名刀）', short: '普攻全连段',
    keys: '连续点按 斩（J）',
    tip: '不带刀谱的纯净普攻连段，切上方名刀即可对比段数、攻速与光效基准（寒冰短刃不再误跳爆镖）',
    formation: 'line', manuals: [], span: 2.9,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'core_dash_cut', tab: 'core', cat: 'core', subGroup: '普攻与位移',
    name: '穿风斩（冲刺斩）', short: '穿风斩',
    keys: '冲刺（K）→ 斩（J）',
    tip: '穿身无碰撞突进接横斩，可快速切入或绕背',
    formation: 'line', manuals: [], span: 1.9,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.25); c.tap('dash'); } },
      { at: 0.11, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'core_stance', tab: 'core', cat: 'core', subGroup: '普攻与位移',
    name: '藏锋 · 蓄力拔刀', short: '藏锋拔刀',
    keys: '长按 斩（J）至鸣锋后松手',
    tip: '随当前名刀触发专属拔刀：寒山箭步斩 / 惊雷裂阵斩 / 霜鳞追霜 / 无锋听声一闪',
    formation: 'line', manuals: [], span: 2.6,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 1.05) }],
  },
  {
    id: 'core_dart', tab: 'core', cat: 'core', subGroup: '普攻与位移',
    name: '柳叶镖（三连射）', short: '柳叶镖三连',
    keys: '连按 镖（L）× 3',
    tip: '纯净基础三连飞镖钉身，之后普攻命中才触发「爆镖」引爆',
    formation: 'far', manuals: [], span: 2.0,
    steps: () => [
      { at: 0.0, run: c => c.tap('special') },
      { at: 0.28, run: c => c.tap('special') },
      { at: 0.56, run: c => c.tap('special') },
    ],
  },
  {
    id: 'core_plunge', tab: 'core', cat: 'core', subGroup: '落斩与裂地（按刀重分级）',
    name: '普通劈山（单跳落斩）', short: '普通劈山 · 轻重对比',
    keys: '跳（空格）→ 空中 斩（J）',
    tip: '切换上方名刀可直观对比地面反馈：霜鳞仅起轻霜尘无裂缝 / 寒山浅裂3道 / 惊雷与无锋重坑碎石',
    formation: 'close', manuals: [], span: 2.1,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.26); c.tap('jump'); } },
      { at: 0.28, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'core_high_plunge', tab: 'core', cat: 'core', subGroup: '落斩与裂地（按刀重分级）',
    name: '天降劈山（二段跳高空坠斩）', short: '高空坠斩 · 重裂地',
    keys: '二段跳（空格×2）→ 空中 斩（J）',
    tip: '落差 ≥ 2.05m 触发高空强化：霜鳞极浅冰划痕 / 寒山中裂坑 / 惊雷与无锋大范围裂地石浪与2倍破势',
    formation: 'close', manuals: [], span: 2.5,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.36); c.tap('jump'); } },
      { at: 0.24, run: c => c.tap('jump') },
      { at: 0.52, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'core_parry', tab: 'core', cat: 'core', subGroup: '破势与绝技',
    name: '破势弹反（接箭一闪）', short: '破势弹反',
    keys: '长按 斩（J）藏锋接来箭 / 敌招',
    tip: '藏锋精准弹飞来箭并触发金铁一闪与破势收益',
    formation: 'line', manuals: [], span: 2.3,
    steps: () => [
      { at: 0.0, run: c => c.hold('attack', 1.05) },
      { at: 0.34, run: c => c.host.arrow(5.8) },
    ],
  },
  {
    id: 'core_ult', tab: 'core', cat: 'ult', subGroup: '破势与绝技',
    name: '名刀绝技 · 直出大招（含耍帅收尾）', short: '当前名刀绝技',
    accent: '#ffd86b',
    keys: '满 3 格杀意直接触发（切上方四把刀看不同大招与收尾）',
    tip: '直出当前名刀全套大招连斩与专属收尾定格（寒山斩雪收刀 / 惊雷负刀引雷 / 霜鳞转刃冰绽 / 无锋插刀震岳）',
    formation: 'close', manuals: [], intent: 3, useGameCam: true, span: 4.5,
    steps: () => [{ at: 0.05, run: c => c.host.ult() }],
  },

  // ================================================================ TAB 2: QTE · 特效与大招收尾
  {
    id: 'qte_arrow', tab: 'qte', cat: 'qte', subGroup: '水墨朱印 QTE 演武',
    name: '子弹时间 · 听弦断箭（3/4 过肩视角）', short: '听弦 · 断箭 QTE',
    accent: '#7cd8f4',
    keys: '3/4 过肩正对来箭 · 白框缩进红框时按 J 斩箭',
    tip: '0.72秒干笔预兆 + 3D 弹道风痕 → 固定红框与匀速收拢白框双框合一 → 黄金窗「斩! J」反杀收刀',
    formation: 'far', manuals: [], useGameCam: true, qteKind: 'arrow', span: 8.0,
    steps: () => [{ at: 0.08, run: c => { c.host.qte('arrow'); } }],
  },
  {
    id: 'qte_clash', tab: 'qte', cat: 'qte', subGroup: '水墨朱印 QTE 演武',
    name: '拼刀角力 · 朱印墨槽', short: '拼刀角力 QTE',
    accent: '#f0b848',
    keys: '预兆结束后疯狂连点 J（敌兵有两段发力反压）',
    tip: '7° 斜向干笔墨槽 + 金玉/朱血双流 + 胜线竖金刃 + 碰撞点灼烧「拼」字朱印与火星',
    formation: 'duel', manuals: [], useGameCam: true, qteKind: 'clash', span: 8.5,
    steps: () => [{ at: 0.08, run: c => { c.host.qte('clash'); } }],
  },
  {
    id: 'qte_chain', tab: 'qte', cat: 'qte', subGroup: '水墨朱印 QTE 演武',
    name: '连环破势 · 变速接刀', short: '连环破势 QTE',
    accent: '#ff7058',
    keys: '留意敌刃蓄势变拍 · 双刃撞入中央「接！」朱印时按 J',
    tip: '立体像素菱钻计数 + 干笔墨带 + 双斜插像素汉刀合击，含蓄势假动作与早按防抖',
    formation: 'duel', manuals: [], useGameCam: true, qteKind: 'chain', span: 8.5,
    steps: () => [{ at: 0.08, run: c => { c.host.qte('chain'); } }],
  },
  {
    id: 'ult_hanshan', tab: 'qte', cat: 'ult', subGroup: '四把名刀大招与收尾对比',
    weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '寒山旧刀 · 绝技「斩雪收刀」', short: '寒山 · 绝技',
    keys: '满杀意一键直出（含收刀归鞘定格）',
    tip: '素银疾影十字穿梭连斩，末尾振雪归鞘、衣袂驻风定格收尾',
    formation: 'close', manuals: [], intent: 3, useGameCam: true, span: 4.5,
    steps: () => [{ at: 0.05, run: c => c.host.ult() }],
  },
  {
    id: 'ult_thunder', tab: 'qte', cat: 'ult', subGroup: '四把名刀大招与收尾对比',
    weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '惊雷陌刀 · 绝技「负刀引雷」', short: '惊雷 · 绝技',
    keys: '满杀意一键直出（含肩扛陌刀引雷收尾）',
    tip: '蓄力重劈裂阵 + 连续体素落雷轰击，末尾单手扛刀回望、焦金余电收势',
    formation: 'close', manuals: [], intent: 3, useGameCam: true, span: 4.6,
    steps: () => [{ at: 0.05, run: c => c.host.ult() }],
  },
  {
    id: 'ult_frost', tab: 'qte', cat: 'ult', subGroup: '四把名刀大招与收尾对比',
    weapon: 'frost', accent: WEAPONS.frost.col,
    name: '霜鳞短刃 · 绝技「转刃冰绽」', short: '霜鳞 · 绝技',
    keys: '满杀意一键直出（含转刃冰花定格）',
    tip: '极速霜影多段瞬闪穿刺，末尾反手旋刃、霜华绽散轻盈落地收尾',
    formation: 'close', manuals: [], intent: 3, useGameCam: true, span: 4.5,
    steps: () => [{ at: 0.05, run: c => c.host.ult() }],
  },
  {
    id: 'ult_blunt', tab: 'qte', cat: 'ult', subGroup: '四把名刀大招与收尾对比',
    weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '无锋断刃 · 绝技「插刀震岳」', short: '无锋 · 绝技',
    keys: '满杀意一键直出（含单膝插刀震岳收尾）',
    tip: '赤金断岳重斩 + 震岳冲击波，末尾断刃贯地定岳、余震烟尘收势',
    formation: 'close', manuals: [], intent: 3, useGameCam: true, span: 4.6,
    steps: () => [{ at: 0.05, run: c => c.host.ult() }],
  },
  {
    id: 'fx_popups', tab: 'qte', cat: 'qte', subGroup: '战斗反馈与飘字检视',
    name: '四档像素飘字与高光斩印', short: '四档飘字检视',
    accent: '#ffe078',
    keys: '一键展示普攻 / 重击 / 暴击 / 破势 / 血爆 / 斩印 / 气竭',
    tip: '同屏检视战斗飘字层级、墨影描边与光度基准（不过曝不糊眼）',
    formation: 'close', manuals: [], span: 2.6,
    steps: () => [{ at: 0.1, run: c => c.host.popups() }],
  },
  {
    id: 'fx_frost_no_pop', tab: 'qte', cat: 'qte', subGroup: '战斗反馈与飘字检视',
    weapon: 'frost', accent: WEAPONS.frost.col,
    name: '寒冰短刃 6 段普攻（校验无误爆镖）', short: '寒冰普攻校验',
    keys: '连续 6 段普攻（只挂霜针印记，不跳爆镖）',
    tip: '验证第 3 / 6 刀挂霜针后普攻绝不再误跳「爆镖」，只有实投飞镖钉身才爆镖',
    formation: 'line', manuals: [], span: 2.6,
    steps: () => comboSteps('frost'),
  },

  // ================================================================ TAB 3: 名刀 · 刀谱（按当前名刀清晰过滤显示！）
  // —— 寒山旧刀 ——
  {
    id: 'wep_hanshan', tab: 'weapon', cat: 'weapon', weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '寒山旧刀 · 末刀月牙（招牌技）', short: '招牌 · 末刀月牙',
    keys: '寒山五段连斩（满阶末刀带窄月牙）',
    tip: '清冷素银五段连环，收尾重劈甩出窄月牙刀气贯通前排',
    formation: 'line', manuals: [], span: 3.1,
    steps: () => comboSteps('hanshan'),
  },
  {
    id: 'man_hs_wave', tab: 'weapon', cat: 'manual', weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '刀谱 · 月牙刀芒', short: '月牙刀芒',
    keys: '寒山五段连斩（第3刀扩圈、第5刀双层巨型月牙）',
    tip: `${mDesc('hs_wave')} · 第3刀扩圈横扫，第5刀甩出双层 14m 巨型月牙刀光`,
    formation: 'line', manuals: ['hs_wave'], span: 3.1,
    steps: () => comboSteps('hanshan'),
  },
  {
    id: 'man_hs_twin', tab: 'weapon', cat: 'manual', weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '刀谱 · 追步双绝', short: '追步双绝',
    keys: '长按 斩（J）至蓄满松手',
    tip: `${mDesc('hs_twin')} · 箭步斩后自动二段折返奔袭重斩`,
    formation: 'line', manuals: ['hs_twin'], span: 2.9,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 1.05) }],
  },
  {
    id: 'man_hs_rift', tab: 'weapon', cat: 'manual', weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '刀谱 · 裂地劈山', short: '裂地劈山',
    keys: '跳（空格）→ 空中 斩（J）',
    tip: `${mDesc('hs_rift')} · 落地劈出 8.5m 裂地刀气掀飞整排敌人（对比基础劈山变化一目了然）`,
    formation: 'line', manuals: ['hs_rift'], span: 2.5,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.25); c.tap('jump'); } },
      { at: 0.28, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'man_hs_cloud', tab: 'weapon', cat: 'manual', weapon: 'hanshan', accent: WEAPONS.hanshan.col,
    name: '刀谱 · 升龙断云', short: '升龙断云',
    keys: '斩 → 跳（升龙）→ 空中连按 斩 × 3',
    tip: `${mDesc('hs_cloud')} · 升龙挑空接空三连，首领也可凌空压斩`,
    formation: 'close', manuals: ['hs_cloud'], span: 3.0,
    steps: () => [
      { at: 0.0, run: c => c.tap('attack') },
      { at: 0.24, run: c => c.tap('jump') },
      { at: 0.62, run: c => c.tap('attack') },
      { at: 0.88, run: c => c.tap('attack') },
      { at: 1.16, run: c => c.tap('attack') },
    ],
  },

  // —— 惊雷陌刀 ——
  {
    id: 'wep_thunder', tab: 'weapon', cat: 'weapon', weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '惊雷陌刀 · 裂阵斩（招牌技）', short: '招牌 · 裂阵斩',
    keys: '长按 斩（J）至蓄满松手',
    tip: '锻金重刀劈出 6.5m 焦金雷裂冲击波，并召体素落雷轰击命中敌兵',
    formation: 'line', manuals: [], span: 2.8,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 1.05) }],
  },
  {
    id: 'man_th_whirl', tab: 'weapon', cat: 'manual', weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '刀谱 · 八方雷旋', short: '八方雷旋',
    keys: '斩（J）→ 斩（J）→ 停顿半拍 → 斩（J）',
    tip: `${mDesc('th_whirl')} · 二刀收招停半拍接斩，爆出两圈 3.8m 雷光旋风清场`,
    formation: 'ring', manuals: ['th_whirl'], span: 3.3,
    steps: () => [
      { at: 0.0, run: c => c.tap('attack') },
      { at: 0.45, run: c => c.tap('attack') },
      { at: 1.62, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'man_th_bolt', tab: 'weapon', cat: 'manual', weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '刀谱 · 奔雷贯阵', short: '奔雷贯阵',
    keys: '长按 斩（J）裂阵斩 / 惊雷二刀（J→J）',
    tip: `${mDesc('th_bolt')} · 8.0m 不可格挡破盾金雷枪贯通整排`,
    formation: 'line', manuals: ['th_bolt'], span: 2.8,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 1.05) }],
  },
  {
    id: 'man_th_kick', tab: 'weapon', cat: 'manual', weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '刀谱 · 穿心雷踹', short: '穿心雷踹',
    keys: '冲刺（K）→ 跳（空格）',
    tip: `${mDesc('th_kick')} · 霸体飞踹引爆雷霆震击，强力破势`,
    formation: 'line', manuals: ['th_kick'], span: 2.3,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.25); c.tap('dash'); } },
      { at: 0.11, run: c => c.tap('jump') },
    ],
  },
  {
    id: 'man_th_meteor', tab: 'weapon', cat: 'manual', weapon: 'thunder', accent: WEAPONS.thunder.col,
    name: '刀谱 · 陨星掠地', short: '陨星掠地',
    keys: '跳（空格）→ 空中冲刺（K）',
    tip: `${mDesc('th_meteor')} · 3.6m 雷霆掠地俯冲砸阵，踏顶亦可震雷`,
    formation: 'line', manuals: ['th_meteor'], span: 2.4,
    steps: () => [
      { at: 0.0, run: c => c.tap('jump') },
      { at: 0.26, run: c => { c.stick(1, 0, 0.30); c.tap('dash'); } },
    ],
  },

  // —— 霜鳞短刃 ——
  {
    id: 'wep_frost', tab: 'weapon', cat: 'weapon', weapon: 'frost', accent: WEAPONS.frost.col,
    name: '霜鳞短刃 · 追霜霜爆（招牌技）', short: '招牌 · 追霜霜爆',
    keys: '三刀钉霜针 → 长按 斩（J）穿刺引爆',
    tip: '第三刀钉下冰青影针（不误爆镖），随后藏锋「追霜」穿身引爆寒霜爆裂',
    formation: 'line', manuals: [], span: 3.1,
    steps: () => [
      { at: 0.0, run: c => c.tap('attack') },
      { at: 0.22, run: c => c.tap('attack') },
      { at: 0.46, run: c => c.tap('attack') },
      { at: 0.92, run: c => c.hold('attack', 0.88) },
    ],
  },
  {
    id: 'man_fr_fan', tab: 'weapon', cat: 'manual', weapon: 'frost', accent: WEAPONS.frost.col,
    name: '刀谱 · 满天撒星', short: '满天撒星',
    keys: '点按 镖（L） / 斩后接镖',
    tip: `${mDesc('fr_fan')} · 五镖大扇形齐射并自带迎面镖与回身镖`,
    formation: 'far', manuals: ['fr_fan'], span: 2.2,
    steps: () => [
      { at: 0.0, run: c => c.tap('special') },
      { at: 0.45, run: c => c.tap('special') },
    ],
  },
  {
    id: 'man_fr_return', tab: 'weapon', cat: 'manual', weapon: 'frost', accent: WEAPONS.frost.col,
    name: '刀谱 · 回旋霜镖', short: '回旋霜镖',
    keys: '点按 镖（L）',
    tip: `${mDesc('fr_return')} · 霜镖飞至尽头折返贯穿，返程 150% 伤害并钉针`,
    formation: 'line', manuals: ['fr_return'], span: 2.5,
    steps: () => [{ at: 0.0, run: c => c.tap('special') }],
  },
  {
    id: 'man_fr_mirage', tab: 'weapon', cat: 'manual', weapon: 'frost', accent: WEAPONS.frost.col,
    name: '刀谱 · 错身留影', short: '错身留影',
    keys: '冲刺（K）穿过敌身',
    tip: `${mDesc('fr_mirage')} · 穿身 125% 霜斩并留爆针假身诱敌`,
    formation: 'close', manuals: ['fr_mirage'], span: 2.6,
    steps: () => [{ at: 0.0, run: c => { c.stick(1, 0, 0.30); c.tap('dash'); } }],
  },
  {
    id: 'man_fr_chase', tab: 'weapon', cat: 'manual', weapon: 'frost', accent: WEAPONS.frost.col,
    name: '刀谱 · 寻声牵红', short: '寻声牵红',
    keys: '镖（L）命中 → 斩（J）瞬步 / 再按镖拉人',
    tip: `${mDesc('fr_chase')} · 寻声 240% 必暴背斩，再按镖牵红拉至刀前`,
    formation: 'far', manuals: ['fr_chase'], span: 2.3,
    steps: () => [
      { at: 0.0, run: c => c.tap('special') },
      { at: 0.34, run: c => c.tap('attack') },
    ],
  },

  // —— 无锋断刃 ——
  {
    id: 'wep_blunt', tab: 'weapon', cat: 'weapon', weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '无锋断刃 · 听声一闪（招牌技）', short: '招牌 · 听声一闪',
    keys: '破势赋「一闪就绪」→ 长按 斩（J）瞬发',
    tip: '无锋破势后免费刷新赤金「听声一闪」，长距疾掠斩穿前路敌兵',
    formation: 'line', manuals: [], freeFlash: true, span: 2.4,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 0.55) }],
  },
  {
    id: 'man_bl_quake', tab: 'weapon', cat: 'manual', weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '刀谱 · 崩劲震岳', short: '崩劲震岳',
    keys: '藏锋（长按 J）接敌招或来箭',
    tip: `${mDesc('bl_quake')} · 4.8m 墨金震岳波震清箭雨并重创全屏架势`,
    formation: 'ring', manuals: ['bl_quake'], span: 2.5,
    steps: () => [
      { at: 0.0, run: c => c.hold('attack', 1.05) },
      { at: 0.34, run: c => c.host.arrow(5.6) },
    ],
  },
  {
    id: 'man_bl_flash2', tab: 'weapon', cat: 'manual', weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '刀谱 · 一闪连环', short: '一闪连环',
    keys: '一闪就绪 → 长按 斩（J）瞬发',
    tip: `${mDesc('bl_flash2')} · 听声一闪后自动 160% 二段 6.5m 折返连闪`,
    formation: 'line', manuals: ['bl_flash2'], freeFlash: true, span: 2.6,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 0.55) }],
  },
  {
    id: 'man_bl_shadow', tab: 'weapon', cat: 'manual', weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '刀谱 · 错身一闪', short: '错身一闪',
    keys: '冲刺（K）穿身 / 跳后空中冲刺',
    tip: `${mDesc('bl_shadow')} · 穿身 135% 顺斩并延长 2.4 秒弹反判定窗`,
    formation: 'close', manuals: ['bl_shadow'], span: 2.2,
    steps: () => [{ at: 0.0, run: c => { c.stick(1, 0, 0.30); c.tap('dash'); } }],
  },
  {
    id: 'man_bl_cleave', tab: 'weapon', cat: 'manual', weapon: 'blunt', accent: WEAPONS.blunt.col,
    name: '刀谱 · 断岳气斩', short: '断岳气斩',
    keys: '跳（空格）→ 空中 斩（J） / 无锋二段重斩',
    tip: `${mDesc('bl_cleave')} · 劈山劈出 8m 断岳裂地，二段重斩轰出厚重钝浪`,
    formation: 'line', manuals: ['bl_cleave'], span: 2.5,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.25); c.tap('jump'); } },
      { at: 0.28, run: c => c.tap('attack') },
    ],
  },

  // ================================================================ TAB 4: 流派秘传（4 大流派 × 4 项）
  // —— 血刃 ——
  {
    id: 'boon_bleed', tab: 'boon', cat: 'boon', school: 'bleed', boon: 'bleed', name: '血刃 · 见红', short: '见红',
    accent: '#c84b52', keys: '任意招式命中叠流血（满 5 层血爆）',
    tip: `${bDesc('bleed')} · 刀弧泛赤红血尾，叠满流血引爆高额血爆`,
    formation: 'close', manuals: [], span: 2.8,
    steps: wid => comboSteps(wid, Math.min(4, WEAPONS[wid].cuts.length)),
  },
  {
    id: 'boon_behead', tab: 'boon', cat: 'boon', school: 'bleed', boon: 'behead', name: '血刃 · 枭首', short: '枭首',
    accent: '#d65a52', keys: '残血目标一刀斩杀（首领 ≤30% 增伤）',
    tip: `${bDesc('behead')} · 残血目标脚下亮起斩首红环，挨一刀立毙`,
    formation: 'lowhp', manuals: [], span: 2.1,
    steps: () => [{ at: 0.25, run: c => c.tap('attack') }],
  },
  {
    id: 'boon_drink', tab: 'boon', cat: 'boon', school: 'bleed', boon: 'drink', name: '血刃 · 饮血', short: '饮血',
    accent: '#d65860', keys: '斩杀敌人或触发血爆时回血',
    tip: `${bDesc('drink')} · 斩杀或血爆迸出赤红血珠回流主角疗伤`,
    formation: 'lowhp', heroHp: 58, manuals: [], span: 2.3,
    steps: () => [{ at: 0.20, run: c => c.tap('attack') }],
  },
  {
    id: 'boon_bloodlust', tab: 'boon', cat: 'boon', school: 'bleed', boon: 'bloodlust', name: '血刃 · 嗜血', short: '嗜血',
    accent: '#e05850', keys: '攻击流血敌人增伤并大幅提升暴击',
    tip: `${bDesc('bloodlust')} · 专克流血目标，连斩越砍越凶`,
    formation: 'close', manuals: [], span: 2.8,
    steps: wid => comboSteps(wid),
  },
  // —— 破势 ——
  {
    id: 'boon_sunder', tab: 'boon', cat: 'boon', school: 'poise', boon: 'sunder', name: '破势 · 碎甲', short: '碎甲',
    accent: '#e8c068', keys: '全招削架势加深，破势后易伤',
    tip: `${bDesc('sunder')} · 全武器通用破盾削势，破势瞬间易伤翻涌`,
    formation: 'line', manuals: [], span: 2.8,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'boon_exploit', tab: 'boon', cat: 'boon', school: 'poise', boon: 'exploit', name: '破势 · 趁虚', short: '趁虚',
    accent: '#ffd878', keys: '攻击破势 / 硬直 / 点穴敌人大幅增伤',
    tip: `${bDesc('exploit')} · 专打破势、硬直与截脉点穴定身目标`,
    formation: 'close', manuals: [], span: 2.7,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'boon_focusQi', tab: 'boon', cat: 'boon', school: 'poise', boon: 'focusQi', name: '破势 · 蓄锐', short: '蓄锐',
    accent: '#f2c860', keys: '破势或弹反瞬间回气并涨杀意',
    tip: `${bDesc('focusQi')} · 弹反与破势迅速充盈罡气与杀意格`,
    formation: 'ring', manuals: [], span: 2.5,
    steps: () => [
      { at: 0.0, run: c => c.hold('attack', 1.05) },
      { at: 0.34, run: c => c.host.arrow(5.6) },
    ],
  },
  {
    id: 'boon_heavyEdge', tab: 'boon', cat: 'boon', school: 'poise', boon: 'heavyEdge', name: '破势 · 重锋', short: '重锋',
    accent: '#e0a850', keys: '暴击或重击附加目标最大生命内伤',
    tip: `${bDesc('heavyEdge')} · 对厚血精英与首领稳定打出百分比内伤`,
    formation: 'line', manuals: [], span: 2.6,
    steps: () => [{ at: 0.0, run: c => c.hold('attack', 0.92) }],
  },
  // —— 影脉 ——
  {
    id: 'boon_pin', tab: 'boon', cat: 'boon', school: 'shadow', boon: 'pin', name: '影脉 · 截脉（打断点穴）', short: '★ 截脉',
    accent: '#b48cff', keys: '镖（L）打断敌出招 → 点穴定身',
    tip: `${bDesc('pin')} · 打断敌起手/施法时点穴定身，金紫穴环锁死原地`,
    formation: 'far', manuals: [], span: 2.4,
    steps: () => [{ at: 0.0, run: c => c.tap('special') }],
  },
  {
    id: 'boon_shadowMark', tab: 'boon', cat: 'boon', school: 'shadow', boon: 'shadowMark', name: '影脉 · 影印', short: '影印',
    accent: '#8a96e8', keys: '任意命中叠影印（满 4 层引爆）',
    tip: `${bDesc('shadowMark')} · 叠满 4 层触发靛紫影爆波及周围敌群`,
    formation: 'close', manuals: [], span: 2.8,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'boon_shadowEcho', tab: 'boon', cat: 'boon', school: 'shadow', boon: 'shadowEcho', name: '影脉 · 追影', short: '追影',
    accent: '#98a8ff', keys: '暴击 / 命中点穴或带影印敌人触发影刀补斩',
    tip: `${bDesc('shadowEcho')} · 延迟 0.12 秒浮现靛紫影刀十字补斩`,
    formation: 'close', manuals: [], span: 2.9,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'boon_quickBreath', tab: 'boon', cat: 'boon', school: 'shadow', boon: 'quickBreath', name: '影脉 · 回息', short: '回息',
    accent: '#78d8e8', keys: '飞镖装填加快，镖命中回杀意',
    tip: `${bDesc('quickBreath')} · 高频连镖不断档，远程攒杀意飞快`,
    formation: 'far', manuals: [], span: 2.1,
    steps: () => [
      { at: 0.0, run: c => c.tap('special') },
      { at: 0.30, run: c => c.tap('special') },
      { at: 0.60, run: c => c.tap('special') },
    ],
  },
  // —— 化劲 ——
  {
    id: 'boon_swiftWind', tab: 'boon', cat: 'boon', school: 'flow', boon: 'swiftWind', name: '化劲 · 乘风', short: '乘风',
    accent: '#68dca8', keys: '命中与闪避叠加攻速与移速',
    tip: `${bDesc('swiftWind')} · 越打越快，攻速移速层层叠加如御疾风`,
    formation: 'close', manuals: [], span: 2.7,
    steps: wid => comboSteps(wid),
  },
  {
    id: 'boon_wardQi', tab: 'boon', cat: 'boon', school: 'flow', boon: 'wardQi', name: '化劲 · 护体', short: '护体',
    accent: '#58c898', keys: '每隔 12 秒生成护体罡盾，有盾增伤',
    tip: `${bDesc('wardQi')} · 自动生成碧玉护体罡盾抵伤并附带常驻增伤`,
    formation: 'close', manuals: [], span: 2.4,
    steps: wid => comboSteps(wid, Math.min(3, WEAPONS[wid].cuts.length)),
  },
  {
    id: 'boon_counterEdge', tab: 'boon', cat: 'boon', school: 'flow', boon: 'counterEdge', name: '化劲 · 借力', short: '借力',
    accent: '#82f0c8', keys: '极限闪避或弹反后下一击必暴增伤',
    tip: `${bDesc('counterEdge')} · 闪避 / 弹反接反手一刀稳出必暴重创`,
    formation: 'line', manuals: [], span: 2.2,
    steps: () => [
      { at: 0.0, run: c => { c.stick(1, 0, 0.24); c.tap('dash'); } },
      { at: 0.16, run: c => c.tap('attack') },
    ],
  },
  {
    id: 'boon_momentum', tab: 'boon', cat: 'boon', school: 'flow', boon: 'momentum', name: '化劲 · 愈战', short: '愈战',
    accent: '#78e898', keys: '连击数越高伤害越高',
    tip: `${bDesc('momentum')} · 持续连击不断增伤，越战越勇`,
    formation: 'close', manuals: [], span: 2.9,
    steps: wid => comboSteps(wid),
  },
];

const SCHOOL_META: Array<{ id: BoonSchool; name: string; col: string }> = [
  { id: 'bleed', name: '血刃流（流血 · 斩杀）', col: '#d85452' },
  { id: 'poise', name: '破势流（削势 · 内伤）', col: '#e8c068' },
  { id: 'shadow', name: '影脉流（点穴 · 影爆）', col: '#a48cff' },
  { id: 'flow', name: '化劲流（疾风 · 护盾）', col: '#68dca8' },
];

const FORMATION_OPTS: Array<{ id: StageFormation; label: string }> = [
  { id: 'line', label: '一字长蛇' },
  { id: 'ring', label: '四面合围' },
  { id: 'close', label: '近身密集' },
  { id: 'far', label: '远程靶阵' },
  { id: 'lowhp', label: '残血斩杀' },
  { id: 'duel', label: '精英单挑' },
  { id: 'decoy', label: '假身诱敌' },
];

export function openMovesPreview(h: MovesHost) {
  // ---------------------------------------------------------------- playback & state
  let activeTab: TabId = 'core';
  let active: MoveEntry = ENTRIES[0];
  let queue: StepEvent[] = [];
  let qi = 0;
  let elapsed = 0;
  let prep = 0;
  let span = 2.6;
  let loopOn = true;
  let manualFreeOn = false;
  let qteAutoPlay = false; // default false = player taps J to genuinely test QTE feel!
  let sandboxAllManuals = false;
  let sandboxFormation: StageFormation = 'line';
  let frozen = false;
  let savedSpeed = 1.0;
  let tourList: MoveEntry[] = [];
  let tourIdx = 0;
  let started = false;
  let qteBotCd = 0;
  let lastBeatHit = -1;

  const currentSpeed = () => Math.max(0.15, frozen ? savedSpeed : h.speed());
  const runCtx: RunCtx = {
    host: h,
    tap: b => h.hold(b, 0.055),
    hold: (b, gameSec) => h.hold(b, gameSec / currentSpeed()),
    stick: (x, y, gameSec) => h.stick(x, y, gameSec / currentSpeed()),
  };

  function unfreeze() {
    if (frozen) {
      frozen = false;
      h.setSpeed(savedSpeed);
    }
  }
  function setSpeedValue(s: number) {
    savedSpeed = s;
    frozen = false;
    h.setSpeed(s);
    refreshUI();
  }
  function toggleFreeze() {
    if (frozen) {
      frozen = false;
      h.setSpeed(savedSpeed);
    } else {
      savedSpeed = Math.max(0.25, h.speed() || 1);
      frozen = true;
      h.setSpeed(0);
    }
    refreshUI();
  }

  function entriesInTab(tab: TabId): MoveEntry[] {
    if (tab === 'weapon') {
      const wid = h.weapon();
      return ENTRIES.filter(e => e.tab === 'weapon' && e.weapon === wid);
    }
    return ENTRIES.filter(e => e.tab === tab);
  }

  function playMove(e: MoveEntry, opts: { keepTour?: boolean; overrideWeapon?: WeaponId } = {}) {
    started = true;
    unfreeze();
    if (!opts.keepTour) tourList = [];
    manualFreeOn = false;
    active = e;
    const wid = opts.overrideWeapon ?? e.weapon ?? h.weapon();
    if (e.useGameCam && view !== 'game') {
      view = 'game';
      h.cam(null);
    }
    const boons: Partial<Record<BoonId, number>> = {};
    if (e.boon) boons[e.boon] = 2;
    const manuals = e.manuals !== undefined ? e.manuals : (sandboxAllManuals ? 'all' : []);
    h.resetStage({
      weapon: wid,
      weaponLv: 3,
      manuals,
      boons,
      formation: e.formation ?? 'line',
      heroHp: e.heroHp ?? 100,
      intent: e.intent ?? 0,
      freeFlash: !!e.freeFlash,
      qi: 3,
    });
    queue = e.steps(wid).slice().sort((a, b) => a.at - b.at);
    qi = 0;
    elapsed = 0;
    prep = e.qteKind ? 0.08 : 0.20;
    span = e.span;
    qteBotCd = 0;
    lastBeatHit = -1;
    refreshUI();
  }

  function enterFreeMode(form: StageFormation = sandboxFormation) {
    started = true;
    unfreeze();
    tourList = [];
    manualFreeOn = true;
    loopOn = false;
    queue = [];
    sandboxFormation = form;
    h.resetStage({
      weapon: h.weapon(),
      weaponLv: 3,
      manuals: sandboxAllManuals ? 'all' : [],
      formation: form,
      intent: 3,
      qi: 3,
    });
    refreshUI();
  }

  function switchWeapon(wid: WeaponId) {
    unfreeze();
    h.setWeapon(wid, 3);
    if (activeTab === 'weapon') {
      renderTabBody();
      const firstOfWep = ENTRIES.find(e => e.tab === 'weapon' && e.weapon === wid);
      if (firstOfWep) { playMove(firstOfWep); return; }
    }
    if (manualFreeOn) {
      h.resetStage({
        weapon: wid,
        weaponLv: 3,
        manuals: sandboxAllManuals ? 'all' : [],
        formation: sandboxFormation,
        intent: 3,
        qi: 3,
      });
      refreshUI();
      return;
    }
    // If current move is weapon-agnostic (Core / Boon / QTE), immediately replay it with the new weapon!
    if (!active.weapon) {
      playMove(active, { overrideWeapon: wid });
    } else if (active.cat === 'ult') {
      const ultEntry = ENTRIES.find(e => e.id === `ult_${wid}`);
      if (ultEntry) playMove(ultEntry);
      else playMove(active);
    } else {
      const coreCombo = ENTRIES[0];
      playMove(coreCombo, { overrideWeapon: wid });
    }
  }

  function stepMove(delta: number) {
    const list = entriesInTab(activeTab);
    if (!list.length) return;
    const idx = list.findIndex(x => x.id === active.id);
    const next = list[(idx < 0 ? 0 : idx + delta + list.length) % list.length];
    playMove(next);
  }

  function startTour(list: MoveEntry[]) {
    if (!list.length) return;
    tourList = list;
    tourIdx = 0;
    playMove(tourList[0], { keepTour: true });
  }

  // ---------------------------------------------------------------- camera control + mouse orbit
  type CamMode = 'game' | 'side' | 'front' | 'orbit';
  let view: CamMode = 'game';
  let ang = 0.72;
  let pitch = 0.34;
  let dist = 7.2;
  let spin = true;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const setView = (v: CamMode) => {
    view = v;
    if (v === 'game') h.cam(null);
    else if (v === 'side') { ang = Math.PI * 0.56; pitch = 0.28; dist = 6.2; }
    else if (v === 'front') { ang = Math.PI + 0.35; pitch = 0.24; dist = 5.6; }
    else if (v === 'orbit') { pitch = 0.34; dist = 6.8; spin = true; }
    refreshUI();
  };

  window.addEventListener('pointerdown', e => {
    if ((e.target as HTMLElement)?.closest('#mvPanel,#mvToggle,#mvCard')) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (Math.hypot(dx, dy) > 2 && view === 'game') {
      view = 'orbit';
      spin = false;
      ang = 0.22;
      pitch = 0.42;
      dist = 8.4;
      refreshUI();
    }
    if (view !== 'game') {
      spin = false;
      ang -= dx * 0.008;
      pitch = Math.max(0.08, Math.min(1.08, pitch + dy * 0.006));
    }
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('wheel', e => {
    if ((e.target as HTMLElement)?.closest('#mvPanel')) return;
    if (view === 'game') {
      view = 'orbit';
      spin = false;
      ang = 0.18;
      pitch = 0.42;
      dist = 8.4;
      refreshUI();
    }
    dist = Math.max(2.8, Math.min(14, dist + Math.sign(e.deltaY) * 0.6));
  }, { passive: true });

  // Convenient studio hotkeys (1-4 weapon, R replay, P freeze, [ ] prev/next)
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === '1') switchWeapon('hanshan');
    else if (e.key === '2') switchWeapon('thunder');
    else if (e.key === '3') switchWeapon('frost');
    else if (e.key === '4') switchWeapon('blunt');
    else if (e.key === 'r' || e.key === 'R') playMove(active);
    else if (e.key === 'p' || e.key === 'P') toggleFreeze();
    else if (e.key === '[') stepMove(-1);
    else if (e.key === ']') stepMove(1);
  });

  // ---------------------------------------------------------------- main update loop
  let realLastMs = performance.now();
  onUpdate((dt) => {
    const nowMs = performance.now();
    const rdt = Math.min(0.05, Math.max(0, (nowMs - realLastMs) / 1000));
    realLastMs = nowMs;

    const qst = h.qteState();
    const inQte = qst.mode !== null;

    // Optional QTE Auto-Play bot so user can watch full QTE win choreography hands-free!
    if (inQte && qteAutoPlay && !frozen && qst.stage === 'run') {
      qteBotCd -= rdt;
      if (qst.mode === 'clash') {
        if (qteBotCd <= 0) {
          h.hold('attack', 0.04);
          qteBotCd = 0.072; // ~13.8 taps/sec — beats surge pressure cleanly!
        }
      } else if (qst.mode === 'chain' || qst.mode === 'arrow') {
        const winTol = qst.mode === 'arrow' ? 0.036 : 0.045;
        if (qst.toBeat !== null && qst.toBeat <= winTol && qst.toBeat >= -0.05 && lastBeatHit !== qst.beat) {
          lastBeatHit = qst.beat;
          h.hold('attack', 0.045);
        }
      }
    }

    // Advance scripted move steps on game-clock dt (never interrupts an active QTE or manual sandbox mode!)
    if (!frozen && !manualFreeOn && (queue.length > 0 || loopOn || tourList.length > 0)) {
      if (prep > 0) {
        prep -= dt;
      } else {
        // While a QTE is actively running, pause auto-loop expiration until QTE finishes!
        if (!inQte) elapsed += dt;
        while (qi < queue.length && elapsed >= queue[qi].at) {
          queue[qi].run(runCtx);
          qi++;
        }
        if (!inQte && elapsed >= span) {
          if (tourList.length > 0) {
            tourIdx = (tourIdx + 1) % tourList.length;
            playMove(tourList[tourIdx], { keepTour: true });
          } else if (loopOn && !active.qteKind) {
            playMove(active);
          } else {
            queue = [];
          }
        }
      }
    }

    // Update camera override (works even while frozen so you can 3D-orbit any frozen pose!)
    if (view === 'game') return;
    const p = h.hero();
    if (view === 'orbit' && spin && !frozen) ang += rdt * 0.34;
    const a = view === 'orbit' ? ang : view === 'side' ? 0.14 : Math.PI * 0.5 + 0.32;
    const fy = p.y * 0.65;
    const cx = p.x + 1.15;
    const cz = p.z;
    const hd = Math.cos(pitch) * dist;
    const vy = Math.sin(pitch) * dist + 1.05 + fy;
    h.cam([cx + Math.sin(a) * hd, vy, cz + Math.cos(a) * hd], [cx, 0.95 + fy, cz], 34);
  });

  // ---------------------------------------------------------------- DOM UI (wuxia ink-gold studio)
  const css = `
    #mvCard{position:fixed;left:14px;top:14px;width:420px;max-width:calc(100vw - 360px);padding:11px 14px;border-radius:8px;
      background:rgba(12,11,16,.84);border:1px solid rgba(214,174,104,.38);border-left:4px solid #e2b86a;
      color:#f2ead8;font:12.5px/1.45 system-ui,'Microsoft YaHei',sans-serif;z-index:50;
      box-shadow:0 8px 24px rgba(0,0,0,.48)}
    #mvCard .meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;font-size:11px}
    #mvCard .metaL{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    #mvCard .badge{padding:1px 7px;border-radius:3px;font-weight:700;background:#272022;border:1px solid currentColor}
    #mvCard .wep{color:#d8ccb4}
    #mvCard .spd{color:#ffd878;font-weight:600}
    #mvCard .nav{display:flex;gap:4px}
    #mvCard .nav button{background:#241f25;color:#e4d8c0;border:1px solid #564a46;border-radius:4px;padding:1px 7px;font:11px inherit;cursor:pointer}
    #mvCard .nav button:hover{background:#382e34;border-color:#c8a060}
    #mvCard .title{font-size:17px;font-weight:700;letter-spacing:.4px;color:#fff7e8;margin:2px 0 5px}
    #mvCard .keys{display:inline-block;padding:2px 8px;border-radius:4px;background:rgba(226,184,106,.14);
      border:1px solid rgba(226,184,106,.34);color:#ffe4a8;font-size:11.5px;margin-bottom:5px}
    #mvCard .tip{font-size:12px;color:#d6cbb8}
    #mvFoot{position:fixed;left:14px;bottom:12px;padding:6px 11px;border-radius:6px;
      background:rgba(12,11,16,.76);border:1px solid rgba(255,255,255,.12);color:#c2b7a4;
      font:11px/1.4 system-ui,'Microsoft YaHei',sans-serif;z-index:49;pointer-events:none}
    #mvPanel{position:fixed;right:10px;top:10px;bottom:10px;width:326px;display:flex;flex-direction:column;
      background:rgba(14,13,18,.91);color:#f0e6d2;border:1px solid rgba(196,150,88,.45);border-radius:9px;
      font:12px/1.35 system-ui,'Microsoft YaHei',sans-serif;z-index:52;-webkit-user-select:none;user-select:none;
      box-shadow:0 12px 32px rgba(0,0,0,.58)}
    #mvPanel .hd{display:flex;align-items:center;justify-content:space-between;padding:9px 11px 7px;
      border-bottom:1px solid rgba(255,255,255,.09)}
    #mvPanel .hd strong{font-size:14px;color:#f5d592;letter-spacing:.6px}
    #mvPanel .hd small{font-size:10.5px;color:#9b8f7c;margin-left:6px;font-weight:400}
    #mvPanel .hd button{background:#2a2224;color:#d6cab6;border:1px solid #594944;border-radius:4px;
      padding:2px 8px;font:11px inherit;cursor:pointer}
    #mvPanel .wepBar{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:7px 9px;
      border-bottom:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02)}
    #mvPanel .wepBtn{display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 3px;
      background:#211c23;color:#ddd2be;border:1px solid #443b40;border-radius:5px;cursor:pointer;font:11.5px/1.15 inherit}
    #mvPanel .wepBtn:hover{background:#312830;border-color:#8a7256}
    #mvPanel .wepBtn.on{background:#3c2c1c;border-color:#f0c46c;color:#fff5d6;font-weight:700;box-shadow:inset 0 0 0 1px rgba(240,196,108,.35)}
    #mvPanel .wepBtn span{font-size:9.5px;color:#a89c88;font-weight:400}
    #mvPanel .wepBtn.on span{color:#f0cf88}
    #mvPanel .ctrl{padding:7px 9px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:4px}
    #mvPanel .tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:3px;padding:6px 8px;
      border-bottom:1px solid rgba(214,174,104,.24);background:rgba(10,9,13,.55)}
    #mvPanel .tab{padding:5px 2px;border-radius:4px;background:#1c1820;color:#b8ad99;border:1px solid #352e34;
      font:11px/1.15 inherit;cursor:pointer;text-align:center;font-weight:600}
    #mvPanel .tab:hover{color:#f4ead4;border-color:#6e5b46}
    #mvPanel .tab.on{background:#7d2d24;border-color:#e8aa5e;color:#fff7e6}
    #mvPanel .body{flex:1;overflow-y:auto;padding:7px 10px 14px}
    #mvPanel .body::-webkit-scrollbar{width:6px}
    #mvPanel .body::-webkit-scrollbar-thumb{background:rgba(214,174,104,.35);border-radius:3px}
    #mvPanel h3{margin:10px 0 5px;font-size:11px;color:#e2b86a;font-weight:700;letter-spacing:.4px;
      display:flex;align-items:center;justify-content:space-between;padding-left:6px;border-left:2px solid #e2b86a}
    #mvPanel h3:first-child{margin-top:2px}
    #mvPanel h3 span{font-weight:400;color:#998d7a;font-size:10.5px}
    #mvPanel .wepInfo{padding:7px 9px;border-radius:6px;background:rgba(255,255,255,.035);
      border:1px solid rgba(255,255,255,.09);margin-bottom:8px;font-size:11px;color:#d6cbb6}
    #mvPanel .wepInfo b{color:#fff3d6;font-size:12.5px}
    #mvPanel .modeBar{display:flex;gap:4px;margin-bottom:8px;padding:5px;border-radius:6px;
      background:rgba(125,45,36,.16);border:1px solid rgba(226,162,90,.28)}
    #mvPanel .row{display:flex;flex-wrap:wrap;gap:4px}
    #mvPanel .grid2{display:grid;grid-template-columns:1fr 1fr;gap:5px}
    #mvPanel .grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px}
    #mvPanel button.b{background:#231e25;color:#eee3cf;border:1px solid #493f44;border-radius:5px;
      padding:6px 7px;font:11.5px/1.2 inherit;cursor:pointer;text-align:center;transition:background .1s,border-color .1s}
    #mvPanel button.b:hover{background:#342b33;border-color:#9a7b58}
    #mvPanel button.b.on{background:#7d2d24;border-color:#e8aa5e;color:#fff7e6;font-weight:600}
    #mvPanel button.b.full{grid-column:1 / -1}
    #mvPanel button.b.sm{padding:4px 5px;font-size:11px;flex:1 1 auto}
    #mvToggle{position:fixed;right:12px;top:12px;z-index:53;display:none;background:#7d2d24;color:#fff4dc;
      border:1px solid #e2b86a;border-radius:6px;padding:7px 13px;font:13px system-ui,'Microsoft YaHei',sans-serif;cursor:pointer}
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // Left floating description card with Prev / Next buttons
  const card = document.createElement('div');
  card.id = 'mvCard';
  card.innerHTML = `<div class="meta"><div class="metaL"><span class="badge"></span><span class="wep"></span><span class="spd"></span></div>
    <div class="nav"><button id="mvPrev" title="上一招 [">◀</button><button id="mvNext" title="下一招 ]">▶</button></div></div>
    <div class="title"></div><div class="keys"></div><div class="tip"></div>`;
  document.body.appendChild(card);
  (card.querySelector('#mvPrev') as HTMLButtonElement).onclick = () => stepMove(-1);
  (card.querySelector('#mvNext') as HTMLButtonElement).onclick = () => stepMove(1);

  const foot = document.createElement('div');
  foot.id = 'mvFoot';
  foot.textContent = '快捷键：1-4 切刀 · R 重放 · P 冻结帧 · [ ] 切招 ｜ 手操：WASD / J 斩 / K 冲刺 / L 镖 / 空格跳 ｜ 拖拽转视角 · 滚轮缩放';
  document.body.appendChild(foot);

  const panel = document.createElement('div');
  panel.id = 'mvPanel';
  document.body.appendChild(panel);

  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'mvToggle';
  toggleBtn.textContent = '展开演武面板';
  toggleBtn.onclick = () => { panel.style.display = ''; toggleBtn.style.display = 'none'; };
  document.body.appendChild(toggleBtn);

  const hd = document.createElement('div');
  hd.className = 'hd';
  hd.innerHTML = '<div><strong>《不见刀》演武台</strong><small>招式 · QTE · 特效</small></div>';
  const hideBtn = document.createElement('button');
  hideBtn.textContent = '收起';
  hideBtn.onclick = () => { panel.style.display = 'none'; toggleBtn.style.display = ''; };
  hd.appendChild(hideBtn);
  panel.appendChild(hd);

  // Always-visible 4-Weapon selector bar
  const wepBar = document.createElement('div');
  wepBar.className = 'wepBar';
  panel.appendChild(wepBar);
  const wepBtns = WEAPON_ORDER.map((wid, idx) => {
    const w = WEAPONS[wid];
    const b = document.createElement('button');
    b.className = 'wepBtn';
    b.style.borderTop = `3px solid ${w.col}`;
    b.innerHTML = `${w.name.slice(0, 2)}<span>${idx + 1} · ${w.cuts.length}段</span>`;
    b.title = `${w.name}（按 ${idx + 1} 切换）`;
    b.onclick = ev => { ev.stopPropagation(); switchWeapon(wid); };
    b.onpointerdown = ev => ev.stopPropagation();
    wepBar.appendChild(b);
    return [wid, b] as const;
  });

  // Compact playback + speed + camera controls
  const ctrl = document.createElement('div');
  ctrl.className = 'ctrl';
  panel.appendChild(ctrl);

  const mkBtn = (parent: HTMLElement, text: string, cls: string, fn: () => void) => {
    const b = document.createElement('button');
    b.className = 'b ' + cls;
    b.textContent = text;
    b.onclick = ev => { ev.stopPropagation(); fn(); refreshUI(); };
    b.onpointerdown = ev => ev.stopPropagation();
    parent.appendChild(b);
    return b;
  };

  const playRow = document.createElement('div'); playRow.className = 'row'; ctrl.appendChild(playRow);
  mkBtn(playRow, '↺ 重放', 'sm', () => playMove(active));
  const loopBtn = mkBtn(playRow, '🔁 循环', 'sm', () => {
    manualFreeOn = false;
    loopOn = !loopOn;
    if (loopOn && queue.length === 0 && !active.qteKind) playMove(active);
  });
  const freeBtn = mkBtn(playRow, '🎮 手操', 'sm', () => {
    if (manualFreeOn) playMove(active);
    else enterFreeMode();
  });
  const freezeBtn = mkBtn(playRow, '⏸ 冻结', 'sm', () => toggleFreeze());

  const spdRow = document.createElement('div'); spdRow.className = 'row'; ctrl.appendChild(spdRow);
  const spdBtns = ([
    [1.0, '1× 原速'],
    [0.5, '0.5× 慢放'],
    [0.25, '0.25× 细看'],
  ] as const).map(([s, label]) => [s, mkBtn(spdRow, label, 'sm', () => setSpeedValue(s))] as const);

  const camRow = document.createElement('div'); camRow.className = 'row'; ctrl.appendChild(camRow);
  const camBtns = ([
    ['game', '实战'],
    ['side', '侧景'],
    ['front', '正面'],
    ['orbit', '环绕'],
  ] as const).map(([v, label]) => [v, mkBtn(camRow, label, 'sm', () => setView(v))] as const);
  mkBtn(camRow, '＋', 'sm', () => { if (view === 'game') setView('orbit'); dist = Math.max(2.8, dist - 0.9); });
  mkBtn(camRow, '－', 'sm', () => { if (view === 'game') setView('orbit'); dist = Math.min(14, dist + 0.9); });

  // 5 Clean Navigation Tabs
  const tabBar = document.createElement('div');
  tabBar.className = 'tabs';
  panel.appendChild(tabBar);
  const TAB_DEFS: Array<{ id: TabId; label: string }> = [
    { id: 'core', label: '核心招式' },
    { id: 'qte', label: 'QTE特效' },
    { id: 'weapon', label: '名刀刀谱' },
    { id: 'boon', label: '流派秘传' },
    { id: 'sandbox', label: '沙盒模拟' },
  ];
  const tabBtns = TAB_DEFS.map(t => {
    const b = document.createElement('button');
    b.className = 'tab';
    b.textContent = t.label;
    b.onclick = ev => {
      ev.stopPropagation();
      activeTab = t.id;
      renderTabBody();
      refreshUI();
    };
    b.onpointerdown = ev => ev.stopPropagation();
    tabBar.appendChild(b);
    return [t.id, b] as const;
  });

  // Dynamic Tab Body
  const body = document.createElement('div');
  body.className = 'body';
  panel.appendChild(body);

  let moveBtns = new Map<string, HTMLButtonElement>();
  let formBtns = new Map<StageFormation, HTMLButtonElement>();
  let qteModeBtns: Array<[boolean, HTMLButtonElement]> = [];
  let allManBtn: HTMLButtonElement | null = null;
  let tourAllBtn: HTMLButtonElement | null = null;

  const addSec = (title: string, sub: string, gridCls = 'grid2', col?: string) => {
    const h3 = document.createElement('h3');
    h3.innerHTML = `${title}<span>${sub}</span>`;
    if (col) { h3.style.color = col; h3.style.borderLeftColor = col; }
    body.appendChild(h3);
    const g = document.createElement('div');
    g.className = gridCls;
    body.appendChild(g);
    return g;
  };

  function addEntryBtn(parent: HTMLElement, e: MoveEntry, extraCls = '') {
    const b = mkBtn(parent, e.short ?? e.name, extraCls, () => playMove(e));
    if (e.accent) b.style.borderLeft = `3px solid ${e.accent}`;
    moveBtns.set(e.id, b);
    return b;
  }

  function renderTabBody() {
    body.innerHTML = '';
    moveBtns = new Map();
    formBtns = new Map();
    qteModeBtns = [];
    allManBtn = null;
    tourAllBtn = null;

    if (activeTab === 'core') {
      const groups = ['普攻与位移', '落斩与裂地（按刀重分级）', '破势与绝技'];
      for (const grp of groups) {
        const list = ENTRIES.filter(e => e.tab === 'core' && e.subGroup === grp);
        const sub = grp.includes('裂地') ? '切上方四刀对比' : `${list.length} 项`;
        const g = addSec(grp, sub, 'grid2');
        for (const e of list) addEntryBtn(g, e);
      }
      const tip = document.createElement('div');
      tip.className = 'wepInfo';
      tip.style.marginTop = '10px';
      tip.innerHTML = '<b>提示：</b>核心招式均不挂载刀谱（纯净形态）。点击顶部四把名刀可直接用新刀重放当前招式！';
      body.appendChild(tip);
    } else if (activeTab === 'qte') {
      // QTE control mode switch: Manual Tap vs Auto Demo
      const modeBar = document.createElement('div');
      modeBar.className = 'modeBar';
      body.appendChild(modeBar);
      qteModeBtns = ([
        [false, '🎮 亲手按 J 体验'],
        [true, '🤖 自动代打看演出'],
      ] as const).map(([auto, label]) => [
        auto,
        mkBtn(modeBar, label, 'sm', () => { qteAutoPlay = auto; }),
      ] as [boolean, HTMLButtonElement]);

      const gQte = addSec('水墨朱印 QTE 演武', '点击即刻触发 · 自动切特写镜头', 'grid2', '#ff8a68');
      for (const e of ENTRIES.filter(x => x.tab === 'qte' && x.subGroup === '水墨朱印 QTE 演武')) {
        addEntryBtn(gQte, e, e.id === 'qte_arrow' ? 'full' : '');
      }

      const gUlt = addSec('四把名刀大招与收尾对比', '直出绝技 · 看耍帅定格', 'grid2', '#ffd86b');
      for (const e of ENTRIES.filter(x => x.tab === 'qte' && x.subGroup === '四把名刀大招与收尾对比')) {
        addEntryBtn(gUlt, e);
      }

      const gFx = addSec('战斗飘字与特效校验', '光度基准 · 无误爆镖', 'grid2', '#8ce2c6');
      for (const e of ENTRIES.filter(x => x.tab === 'qte' && x.subGroup === '战斗反馈与飘字检视')) {
        addEntryBtn(gFx, e);
      }
    } else if (activeTab === 'weapon') {
      const wid = h.weapon(), w = WEAPONS[wid], info = WEAPON_WEIGHT[wid];
      const box = document.createElement('div');
      box.className = 'wepInfo';
      box.style.borderLeft = `3px solid ${w.col}`;
      box.innerHTML = `<b>${w.name}</b> <span style="color:${w.col}">(${info.tag})</span><br>${info.trait}`;
      body.appendChild(box);

      const gSig = addSec(`${w.name} · 招牌与绝技`, '纯净无刀谱', 'grid2', w.col);
      const sigEntry = ENTRIES.find(e => e.tab === 'weapon' && e.cat === 'weapon' && e.weapon === wid);
      if (sigEntry) addEntryBtn(gSig, sigEntry);
      const ultEntry = ENTRIES.find(e => e.id === `ult_${wid}`);
      if (ultEntry) addEntryBtn(gSig, ultEntry);

      const gMan = addSec(`${w.name} · 专属刀谱（4 本）`, '单本隔离 · 形态质变', 'grid2', '#7de0c2');
      for (const e of ENTRIES.filter(x => x.tab === 'weapon' && x.cat === 'manual' && x.weapon === wid)) {
        addEntryBtn(gMan, e);
      }

      const gOther = addSec('快速切换其他名刀', '也可按键盘 1-4', 'grid3');
      for (const otherId of WEAPON_ORDER) {
        if (otherId === wid) continue;
        const ow = WEAPONS[otherId];
        const ob = mkBtn(gOther, ow.name.slice(0, 2), 'sm', () => switchWeapon(otherId));
        ob.style.borderLeft = `3px solid ${ow.col}`;
      }
    } else if (activeTab === 'boon') {
      for (const sc of SCHOOL_META) {
        const g = addSec(sc.name, '绝品 3 阶演示', 'grid2', sc.col);
        for (const e of ENTRIES.filter(x => x.tab === 'boon' && x.school === sc.id)) {
          addEntryBtn(g, e);
        }
      }
    } else if (activeTab === 'sandbox') {
      const gForm = addSec('一键切换靶阵（自由手操）', 'WASD / J / K / L / 空格', 'grid2');
      for (const f of FORMATION_OPTS) {
        const b = mkBtn(gForm, f.label, '', () => enterFreeMode(f.id));
        formBtns.set(f.id, b);
      }

      const gAct = addSec('快捷模拟事件', '不用敲控制台命令', 'grid2', '#ffd86b');
      mkBtn(gAct, '🏹 射一箭来袭', '', () => { unfreeze(); h.arrow(6.2); });
      mkBtn(gAct, '🔥 释放当前大招', '', () => { unfreeze(); view = 'game'; h.cam(null); h.ult(); });
      mkBtn(gAct, '⚡ 满 3 格杀意', '', () => { h.setIntent(3); });
      mkBtn(gAct, '✨ 刷新一闪就绪', '', () => { h.grantFreeFlash(); });
      mkBtn(gAct, '💬 四档像素飘字', '', () => { h.popups(); });
      allManBtn = mkBtn(gAct, '全刀谱叠加：关', '', () => {
        sandboxAllManuals = !sandboxAllManuals;
        enterFreeMode(sandboxFormation);
      });

      const gQ = addSec('一键直出 QTE', '即时拉进演出', 'grid3', '#ff8a68');
      mkBtn(gQ, '拼刀', 'sm', () => { const e = ENTRIES.find(x => x.id === 'qte_clash'); if (e) playMove(e); });
      mkBtn(gQ, '连斩', 'sm', () => { const e = ENTRIES.find(x => x.id === 'qte_chain'); if (e) playMove(e); });
      mkBtn(gQ, '断箭', 'sm', () => { const e = ENTRIES.find(x => x.id === 'qte_arrow'); if (e) playMove(e); });

      const gTour = addSec('自动巡演', '无人值守循环播放', 'grid2', '#7de0c2');
      mkBtn(gTour, '▶ 巡演核心招式', '', () => startTour(ENTRIES.filter(x => x.tab === 'core')));
      tourAllBtn = mkBtn(gTour, '▶ 全招式总巡演', '', () => {
        if (tourList.length > 0) { tourList = []; queue = []; }
        else startTour(ENTRIES.filter(x => !x.qteKind));
      });
    }
  }

  function refreshUI() {
    const wid = h.weapon(), wdef = WEAPONS[wid], spd = h.speed();
    const badge = card.querySelector('.badge') as HTMLElement;
    const wepEl = card.querySelector('.wep') as HTMLElement;
    const spdEl = card.querySelector('.spd') as HTMLElement;
    const titleEl = card.querySelector('.title') as HTMLElement;
    const keysEl = card.querySelector('.keys') as HTMLElement;
    const tipEl = card.querySelector('.tip') as HTMLElement;

    if (manualFreeOn) {
      badge.textContent = '手操演武';
      badge.style.color = '#7de0c2';
      card.style.borderLeftColor = wdef.col;
      titleEl.textContent = `自由手操 · ${wdef.name}`;
      keysEl.textContent = `靶阵：${FORMATION_OPTS.find(x => x.id === sandboxFormation)?.label ?? sandboxFormation} · ${sandboxAllManuals ? '全刀谱已开启' : '纯净基础招式'}`;
      tipEl.textContent = '已停止自动循环，可自由试招、连段、藏锋接箭或在「沙盒模拟」一键刷事件';
    } else {
      badge.textContent = CAT_LABEL[active.cat];
      badge.style.color = CAT_COL[active.cat];
      card.style.borderLeftColor = active.accent ?? CAT_COL[active.cat];
      titleEl.textContent = active.name;
      keysEl.textContent = `按法：${active.keys}`;
      tipEl.textContent = active.tip;
    }

    wepEl.textContent = `${wdef.name}（${WEAPON_WEIGHT[wid].tag}）`;
    spdEl.textContent = frozen
      ? '· 已冻结帧（可拖拽旋转观察）'
      : spd < 0.99
        ? `· ${spd}× 慢放`
        : tourList.length > 0
          ? `· 巡演 ${tourIdx + 1}/${tourList.length}`
          : active.qteKind
            ? (qteAutoPlay ? '· QTE 自动代打' : '· 请按 J 亲手操作')
            : loopOn && !manualFreeOn
              ? '· 单招循环中'
              : '';

    for (const [id, b] of wepBtns) b.classList.toggle('on', wid === id);
    for (const [id, b] of tabBtns) b.classList.toggle('on', activeTab === id);
    for (const [s, b] of spdBtns) b.classList.toggle('on', !frozen && Math.abs(spd - s) < 0.02);
    for (const [v, b] of camBtns) b.classList.toggle('on', view === v);
    loopBtn.classList.toggle('on', loopOn && !manualFreeOn);
    freeBtn.classList.toggle('on', manualFreeOn);
    freezeBtn.classList.toggle('on', frozen);
    freezeBtn.textContent = frozen ? '▶ 继续' : '⏸ 冻结';

    for (const [id, b] of moveBtns) b.classList.toggle('on', !manualFreeOn && active.id === id);
    for (const [f, b] of formBtns) b.classList.toggle('on', manualFreeOn && sandboxFormation === f);
    for (const [auto, b] of qteModeBtns) b.classList.toggle('on', qteAutoPlay === auto);
    if (allManBtn) {
      allManBtn.classList.toggle('on', sandboxAllManuals);
      allManBtn.textContent = sandboxAllManuals ? '全刀谱叠加：开' : '全刀谱叠加：关';
    }
    if (tourAllBtn) {
      tourAllBtn.classList.toggle('on', tourList.length > 0);
      tourAllBtn.textContent = tourList.length > 0 ? '■ 停止巡演' : '▶ 全招式总巡演';
    }
  }

  renderTabBody();
  refreshUI();
  window.setTimeout(() => { if (!started) playMove(ENTRIES[0]); }, 350);
}
