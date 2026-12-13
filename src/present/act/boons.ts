import { msg } from './i18n';
// 局内秘传（B5 扩容至 44 张：零操作耦合，四流派各 9 张机制牌 + 8 张跨流派合璧牌）：
//   · 所有改变按键动作、派生招式、攻击形态/弹道的内容全部归入刀谱或武器自带；
//   · 秘传彻底不绑具体按键（slot 全为 null），4 把武器 100% 通用兼容；
//   · 跨流派合璧牌（arch + arch2）同时计入两流派成势/极势，双持前置时刷新权重 ×3.2；
//   · 每追击一章，持有上限 BOON_CAP(7) 自动 +2（boonCapFor）。
export type School = 'sr';
export const SCHOOL_NAMES: Record<School, string> = { sr: '秘传' };
export const TIER_NAMES = ['凡品', '珍品', '绝品'] as const;
export type BoonSlot = 'attack' | 'dash' | 'dart' | 'stance' | 'jump' | null;
/** 4 build archetypes — 2-piece & 3-piece resonances give every weapon full build identity */
export type Archetype = 'blood' | 'poise' | 'shadow' | 'gale';
export const ARCH_INFO: Record<Archetype, { name: string; col: string; hex: number; b2: string; b3: string }> = {
  blood:  { name: '血刃', col: '#ff6e64', hex: 0xff5a50, b2: '流血与血爆伤害 +50%', b3: '血爆回血且下刀必暴' },
  poise:  { name: '破势', col: '#ffd268', hex: 0xffc448, b2: '全招削架势 +35%', b3: '破甲后所有攻击必暴且增伤' },
  shadow: { name: '影脉', col: '#a4b4ff', hex: 0x8ea0ff, b2: '点穴更久 · 飞镖加伤', b3: '点穴或影爆时追加大影刃' },
  gale:   { name: '化劲', col: '#76e8c4', hex: 0x56d8b0, b2: '护盾更厚 · 移速冲刺加快', b3: '识破或完美闪避后短时攻速暴涨' },
};
export interface Boon {
  id: string;
  school: School;
  name: string;
  desc: string[];
  col: string;
  glyph: string[];
  slot?: BoonSlot;
  arch?: Archetype;
  /** Optional second archetype for cross-school Duo boons (counts toward both resonances!) */
  arch2?: Archetype;
  eff?: string;
  note?: string;
  vals?: [number, number, number];
  unit?: string;
  vals2?: [number, number, number];
  unit2?: string;
}
export type BoonId =
  // 血刃 (9)
  | 'bleed' | 'behead' | 'drink' | 'bloodlust'
  | 'bloodMist' | 'scarVow' | 'clotBurst' | 'crimsonStep' | 'arteryCut'
  // 破势 (9)
  | 'sunder' | 'exploit' | 'focusQi' | 'heavyEdge'
  | 'quakeBreak' | 'ironStance' | 'guardCrack' | 'counterBell' | 'firstCrack'
  // 影脉 (9)
  | 'pin' | 'shadowMark' | 'shadowEcho' | 'quickBreath'
  | 'dartChain' | 'needlePop' | 'darkSnare' | 'phantomStep' | 'backStab'
  // 化劲 (9)
  | 'swiftWind' | 'wardQi' | 'counterEdge' | 'momentum'
  | 'windShield' | 'galeStep' | 'tempestCombo' | 'cloudRecover' | 'qiOverflow'
  // 跨流派合璧 (8)
  | 'crimsonShade' | 'shatterBleed' | 'galeBleed' | 'shadowBreak'
  | 'steelWind' | 'mistDart' | 'bloodWard' | 'thunderMark';

export interface SkillBoon extends Boon { id: BoonId; eff: string; note: string; slot: BoonSlot; arch: Archetype; arch2?: Archetype }
type BoonDef = Omit<SkillBoon, 'desc'>;
export interface BoonPick { boon: Boon; tier: number; fromTier?: number }
export interface Perks { /** 刀谱 */ moves: Record<string, boolean>; owned: Record<string, number> }
export const newPerks = (): Perks => ({ moves: {}, owned: {} });
export const boonTier = (tier: number) => Number.isFinite(tier) ? Math.max(0, Math.min(2, Math.floor(tier))) : 0;
export const tierOf = (p: Perks, id: string) => p.owned[id] == null ? -1 : boonTier(p.owned[id]);
/** owns this boon (any tier) */
export const hasBoon = (p: Perks, id: string) => tierOf(p, id) >= 0;
export const v = (p: Perks, id: string) => { const t = tierOf(p, id); return t < 0 ? 0 : BOONS.find(b => b.id === id)?.vals?.[t] ?? 0; };
export const v2 = (p: Perks, id: string) => { const t = tierOf(p, id); return t < 0 ? 0 : BOONS.find(b => b.id === id)?.vals2?.[t] ?? 0; };
export const isBladeHit = (kind: string) => /^k[1-5]$/.test(kind) || ['rel', 'plunge', 'launch', 'parry', 'echo', 'rel2', 'pass', 'overhead', 'chase', 'wave', 'rift', 'burst', 'pierce', 'acut', 'acutF', 'acutS', 'swoop', 'kick', 'stomp'].includes(kind);
export const boonTag = (_b: Boon, tier: number) => TIER_NAMES[boonTier(tier)];
export const SLOT_NAMES: Record<Exclude<BoonSlot, null>, string> = { attack: '斩', dash: '冲刺', dart: '镖', stance: '藏锋', jump: '跳' };

const DEFS: BoonDef[] = [
  // ================================================================ 血刃 (9 张：流血 · 传染 · 死爆 · 斩杀 · 卖血)
  {
    id: 'bleed', school: 'sr', slot: null, arch: 'blood', name: '见红',
    eff: '命中叠加流血，叠满五层血爆',
    note: '每层每秒失血 {v} 点 · 血爆伤 {v2}',
    vals: [1.2, 1.8, 2.5], vals2: [180, 240, 310], unit2: '%', col: '#d4484e',
    glyph: ['....#.....', '...###....', '..#####...', '..##o##...', '...###..#.', '.#.....###', '###....#o#', '#o#.....#.', '.#........', '..........'],
  },
  {
    id: 'behead', school: 'sr', slot: null, arch: 'blood', name: '枭首',
    eff: '残血杂兵一刀枭首，首领残血重创',
    note: '血量低于 {v} 斩杀 · 首领残血增伤 +{v2}',
    vals: [10, 14, 18], unit: '%', vals2: [20, 32, 45], unit2: '%', col: '#e25c54',
    glyph: ['.########.', '.#oooooo#.', '.########.', '....##....', '....##....', '....##....', '..........', '.o..o..o..', '##########', '##########'],
  },
  {
    id: 'drink', school: 'sr', slot: null, arch: 'blood', name: '饮血',
    eff: '斩杀敌人或血爆时吸回气血',
    note: '每次回血 {v} 点 · 单间上限 {v2} 点',
    vals: [2, 3, 5], vals2: [18, 24, 32], col: '#c44a50',
    glyph: ['..........', '#oooooooo#', '##########', '.########.', '.########.', '..######..', '....##....', '....##....', '..######..', '..........'],
  },
  {
    id: 'bloodlust', school: 'sr', slot: null, arch: 'blood', name: '嗜血',
    eff: '攻击流血敌人时伤害与暴击大增',
    note: '对流血敌增伤 +{v} · 暴击 +{v2}',
    vals: [18, 28, 40], unit: '%', vals2: [12, 20, 30], unit2: '%', col: '#ff6e64',
    glyph: ['..##..##..', '.########.', '##########', '##o####o##', '.########.', '..######..', '...####...', '....##....', '....##....', '..........'],
  },
  {
    id: 'bloodMist', school: 'sr', slot: null, arch: 'blood', name: '血雾',
    eff: '血爆溅射周身，染红附近敌兵',
    note: '溅射伤 {v} 血爆伤 · 附 {v2} 层流血',
    vals: [60, 85, 115], unit: '%', vals2: [2, 3, 3], col: '#dc444c',
    glyph: ['..#....#..', '.###..###.', '..##oo##..', '.#oooooo#.', '###oooo###', '.#oooooo#.', '..##oo##..', '.###..###.', '..#....#..', '..........'],
  },
  {
    id: 'scarVow', school: 'sr', slot: null, arch: 'blood', name: '血债',
    eff: '自身血越少，出刀越快越狠',
    note: '每少一成血增伤 +{v} · 攻速 +{v2}',
    vals: [5, 8, 11], unit: '%', vals2: [2, 3, 4], unit2: '%', col: '#c8343c',
    glyph: ['....##....', '...####...', '..##oo##..', '.##....##.', '.##.##.##.', '..######..', '...#oo#...', '..##..##..', '.##....##.', '..........'],
  },
  {
    id: 'clotBurst', school: 'sr', slot: null, arch: 'blood', name: '凝煞',
    eff: '流血敌倒下炸开血雨伤及近敌',
    note: '死爆伤 {v} 刀伤 · 波及 {v2} 米',
    vals: [140, 200, 270], unit: '%', vals2: [2.8, 3.3, 3.8], col: '#e85258',
    glyph: ['....##....', '.#..##..#.', '..######..', '.##oooo##.', '###o##o###', '.##oooo##.', '..######..', '.#..##..#.', '....##....', '..........'],
  },
  {
    id: 'crimsonStep', school: 'sr', slot: null, arch: 'blood', name: '踏血',
    eff: '冲刺掠过流血敌再扯开一次血口',
    note: '额外伤 {v} 刀伤 · 冷却 {v2} 秒',
    vals: [75, 110, 150], unit: '%', vals2: [1.2, 1.0, 0.8], col: '#f0625c',
    glyph: ['.......##.', '.....####.', '...####oo.', '.####oo...', '###oo.....', '.##..###..', '....##o#..', '...##..#..', '..........', '..........'],
  },
  {
    id: 'arteryCut', school: 'sr', slot: null, arch: 'blood', name: '断脉',
    eff: '暴击立叠多层流血并拖长失血',
    note: '暴击叠 {v} 层 · 流血持续 +{v2}',
    vals: [2, 2, 3], vals2: [40, 65, 95], unit2: '%', col: '#cf3e48',
    glyph: ['........#.', '.......##.', '......##..', '.#...##...', '###.##o...', '.####o#...', '..##..#...', '.##.......', '#.........', '..........'],
  },

  // ================================================================ 破势 (9 张：碎甲 · 震波 · 沉桩 · 弹反 · 重伤)
  {
    id: 'sunder', school: 'sr', slot: null, arch: 'poise', name: '碎甲',
    eff: '全招削架势更快，破甲更易受重创',
    note: '削架势 +{v} · 破甲易伤 +{v2}',
    vals: [25, 40, 60], unit: '%', vals2: [18, 28, 40], unit2: '%', col: '#f2bd48',
    glyph: ['.########.', '##oo##oo##', '####..####', '###....###', '##..##..##', '.###..###.', '..##..##..', '...####...', '....##....', '..........'],
  },
  {
    id: 'exploit', school: 'sr', slot: null, arch: 'poise', name: '趁虚',
    eff: '专攻破甲、失衡或点穴定身之敌',
    note: '对受控与破甲敌增伤 +{v}',
    vals: [28, 44, 62], unit: '%', col: '#ffd268',
    glyph: ['....##....', '...####...', '..##oo##..', '.##....##.', '##..##..##', '.##....##.', '..##oo##..', '...####...', '....##....', '..........'],
  },
  {
    id: 'focusQi', school: 'sr', slot: null, arch: 'poise', name: '蓄锐',
    eff: '识破或破势，多回真气与杀意',
    note: '回真气 +{v} · 攒杀意 +{v2}',
    vals: [35, 55, 80], unit: '%', vals2: [25, 40, 60], unit2: '%', col: '#ffe090',
    glyph: ['....##....', '...####...', '..######..', '.##oooo##.', '##oo##oo##', '.##oooo##.', '..######..', '...####...', '....##....', '..........'],
  },
  {
    id: 'heavyEdge', school: 'sr', slot: null, arch: 'poise', name: '重锋',
    eff: '重击或暴击震伤内腑，附带内伤',
    note: '额外伤 {v} 敌血上限 · 冷却 {v2} 秒',
    vals: [5, 7, 9], unit: '%', vals2: [3, 3, 3], col: '#e8a642',
    glyph: ['....##....', '...####...', '...####...', '..######..', '..##oo##..', '..######..', '...####...', '.########.', '....##....', '....##....'],
  },
  {
    id: 'quakeBreak', school: 'sr', slot: null, arch: 'poise', name: '崩山',
    eff: '击破架势震出气浪，连削旁敌架势',
    note: '气浪伤 {v} 刀伤 · 溅削架势 {v2}',
    vals: [110, 160, 220], unit: '%', vals2: [28, 40, 55], col: '#f0b844',
    glyph: ['....##....', '...####...', '..##oo##..', '.###oo###.', '####oo####', '..#.##.#..', '.#..##..#.', '##########', '..........', '..........'],
  },
  {
    id: 'ironStance', school: 'sr', slot: null, arch: 'poise', name: '沉桩',
    eff: '蓄力藏锋期间减伤，出鞘更沉重',
    note: '蓄力减伤 {v} · 出鞘增伤 +{v2}',
    vals: [30, 45, 60], unit: '%', vals2: [22, 34, 48], unit2: '%', col: '#dca038',
    glyph: ['..######..', '.##oooo##.', '.##....##.', '.########.', '..######..', '...####...', '..##..##..', '.###..###.', '##########', '..........'],
  },
  {
    id: 'guardCrack', school: 'sr', slot: null, arch: 'poise', name: '裂盾',
    eff: '破甲瞬间立得护盾并延长倒地',
    note: '破甲得盾 {v} 点 · 破甲延长 {v2} 秒',
    vals: [12, 18, 26], vals2: [0.6, 1.0, 1.5], col: '#f6c85c',
    glyph: ['.###..###.', '###o..o###', '###....###', '##..oo..##', '##..oo..##', '.##....##.', '..##..##..', '...####...', '....##....', '..........'],
  },
  {
    id: 'counterBell', school: 'sr', slot: null, arch: 'poise', name: '金钟',
    eff: '弹反震退近敌并立斩一道金芒',
    note: '金芒伤 {v} 刀伤 · 多削架势 +{v2}',
    vals: [140, 200, 270], unit: '%', vals2: [20, 32, 46], col: '#ffda74',
    glyph: ['...####...', '..######..', '.##oooo##.', '.##o##o##.', '.##o##o##.', '##########', '##oooooo##', '....##....', '...####...', '..........'],
  },
  {
    id: 'firstCrack', school: 'sr', slot: null, arch: 'poise', name: '先声',
    eff: '对满血敌人首刀必暴且重削架势',
    note: '首刀削架势 +{v} · 增伤 +{v2}',
    vals: [60, 95, 135], unit: '%', vals2: [20, 32, 46], unit2: '%', col: '#ebb24c',
    glyph: ['....##....', '...#oo#...', '..##oo##..', '####oo####', '..##oo##..', '...#oo#...', '....##....', '...####...', '..##..##..', '..........'],
  },

  // ================================================================ 影脉 (9 张：点穴 · 影印 · 弹镖 · 爆镖 · 暗袭)
  {
    id: 'pin', school: 'sr', slot: null, arch: 'shadow', name: '截脉',
    eff: '飞镖打断敌人蓄力，点穴原地定身',
    note: '点穴定身 {v} · 精英减半 · 首领短定并重削架势',
    vals: [2.2, 3.0, 3.8], unit: '秒', col: '#a8d8f8',
    glyph: ['....##....', '....##....', '....##....', '...####...', '.#..##..#.', '..#.##.#..', '...####...', '..#....#..', '.#......#.', '..........'],
  },
  {
    id: 'shadowMark', school: 'sr', slot: null, arch: 'shadow', name: '影印',
    eff: '飞镖轻斩挂影引，重击引爆全场',
    note: '引爆全场带印目标造成 {v} 刀伤',
    vals: [115, 165, 220], unit: '%', col: '#9a8cf8',
    glyph: ['..######..', '.##....##.', '##..##..##', '##.#oo#.##', '##..##..##', '.##....##.', '..######..', '....##....', '...####...', '..........'],
  },
  {
    id: 'shadowEcho', school: 'sr', slot: null, arch: 'shadow', name: '追影',
    eff: '打中点穴或带印之敌召影刃补斩',
    note: '影刃伤害 {v} · 冷却 0.45 秒',
    vals: [45, 70, 95], unit: '%', col: '#b4a8ff',
    glyph: ['..##......', '..##..##..', '..##..##..', '..##..##..', '..##..##..', '..##..##..', '.####.##..', '..##.####.', '..oo..##..', '......oo..'],
  },
  {
    id: 'quickBreath', school: 'sr', slot: null, arch: 'shadow', name: '回息',
    eff: '飞镖自动装填更快，命中多攒杀意',
    note: '装填提速 +{v} · 命中杀意 +{v2}',
    vals: [30, 48, 70], unit: '%', vals2: [20, 35, 50], unit2: '%', col: '#8ea8f0',
    glyph: ['...####...', '.##....##.', '##..##..##', '#..####..#', '#..#oo#..#', '#..####..#', '##..##..##', '.##....##.', '...####...', '..........'],
  },
  {
    id: 'dartChain', school: 'sr', slot: null, arch: 'shadow', name: '连星',
    eff: '飞镖命中后弹射附近另一名敌人',
    note: '弹射伤 {v} 镖伤 · 最多弹 {v2} 人',
    vals: [65, 90, 120], unit: '%', vals2: [1, 2, 2], col: '#9cc4ff',
    glyph: ['#.........', '##........', '.##..oo...', '..####....', '....####..', '...oo..##.', '........##', '.........#', '..........', '..........'],
  },
  {
    id: 'needlePop', school: 'sr', slot: null, arch: 'shadow', name: '透骨',
    eff: '斩爆扎身飞镖引发周身暗影震爆',
    note: '爆镖溅伤 {v} 刀伤 · 多回真气 +{v2}',
    vals: [100, 145, 200], unit: '%', vals2: [0.2, 0.35, 0.5], col: '#8c98f8',
    glyph: ['....##....', '.#..##..#.', '..#.##.#..', '...oooo...', '###o##o###', '...oooo...', '..#.##.#..', '.#..##..#.', '....##....', '..........'],
  },
  {
    id: 'darkSnare', school: 'sr', slot: null, arch: 'shadow', name: '暗绊',
    eff: '影爆或点穴令敌迟缓，出手大慢',
    note: '敌迟缓 {v} · 持续 {v2} 秒',
    vals: [25, 35, 45], unit: '%', vals2: [2.6, 3.4, 4.2], col: '#7c8cf0',
    glyph: ['.########.', '#..oooo..#', '#.o....o.#', '#.o.##.o.#', '#.o.##.o.#', '#.o....o.#', '#..oooo..#', '.########.', '..........', '..........'],
  },
  {
    id: 'phantomStep', school: 'sr', slot: null, arch: 'shadow', name: '留影',
    eff: '完美闪避原地留影，片刻反斩追兵',
    note: '残影斩伤 {v} 刀伤 · 附叠影印',
    vals: [130, 185, 250], unit: '%', col: '#b0a2ff',
    glyph: ['...####...', '..##oo##..', '..######..', '...####...', '.##.##.##.', '..#.oo.#..', '...####...', '..##..##..', '.##....##.', '..........'],
  },
  {
    id: 'backStab', school: 'sr', slot: null, arch: 'shadow', name: '袭背',
    eff: '绕至敌后出刀必暴并挂暗影引线',
    note: '背击增伤 +{v} · 引爆增伤 +{v2}%',
    vals: [30, 45, 65], unit: '%', vals2: [15, 25, 40], col: '#a494fc',
    glyph: ['......##..', '.....###..', '....####..', '...##oo...', '..##oo....', '.####.....', '####......', '##........', '..........', '..........'],
  },

  // ================================================================ 化劲 (9 张：攻速 · 护盾 · 冲刺风刃 · 旋风 · 满气)
  {
    id: 'swiftWind', school: 'sr', slot: null, arch: 'gale', name: '乘风',
    eff: '连续攻击或闪避叠层，提攻速移速',
    note: '满层攻速 +{v} · 移速 +{v2}',
    vals: [14, 22, 32], unit: '%', vals2: [12, 18, 25], unit2: '%', col: '#76e8c4',
    glyph: ['..........', '...#####..', '.##....##.', '####..####', '..######..', '#####.....', '...#####..', '.##.......', '..........', '..........'],
  },
  {
    id: 'wardQi', school: 'sr', slot: null, arch: 'gale', name: '护体',
    eff: '隔片刻凝结真气盾，有盾出刀增伤',
    note: '护盾 {v} 点 · 未破增伤 +{v2}',
    vals: [14, 22, 32], vals2: [12, 18, 25], unit2: '%', col: '#5ad8b8',
    glyph: ['..######..', '.##oooo##.', '##o####o##', '##o#oo#o##', '##o####o##', '.##oooo##.', '..######..', '...####...', '....##....', '..........'],
  },
  {
    id: 'counterEdge', school: 'sr', slot: null, arch: 'gale', name: '借力',
    eff: '完美闪避或识破后，下击必暴重创',
    note: '下击必暴且增伤 +{v}',
    vals: [40, 65, 95], unit: '%', col: '#92f0d4',
    glyph: ['....##....', '...####...', '..##..##..', '####..####', '..######..', '....##....', '...####...', '..##..##..', '.##....##.', '..........'],
  },
  {
    id: 'momentum', school: 'sr', slot: null, arch: 'gale', name: '愈战',
    eff: '连击越高攻势越盛，越打越凶猛',
    note: '每 4 连击增伤 +{v} · 上限 +{v2}',
    vals: [6, 9, 13], unit: '%', vals2: [30, 45, 65], unit2: '%', col: '#68dfb0',
    glyph: ['........##', '.......###', '......####', '.....##.##', '....##..##', '...##...##', '..##....##', '.##.....##', '##########', '..........'],
  },
  {
    id: 'windShield', school: 'sr', slot: null, arch: 'gale', name: '碎风',
    eff: '真气盾破时炸开风浪，震退近敌',
    note: '风浪伤 {v} 刀伤 · 盾冷却 -{v2}',
    vals: [130, 190, 260], unit: '%', vals2: [20, 32, 45], unit2: '%', col: '#62e0be',
    glyph: ['..#....#..', '.##oooo##.', '#.o####o.#', '#.o#..#o.#', '#.o####o.#', '.##oooo##.', '..#....#..', '.#......#.', '..........', '..........'],
  },
  {
    id: 'galeStep', school: 'sr', slot: null, arch: 'gale', name: '穿风',
    eff: '冲刺穿过敌人顺手留下一道风刃',
    note: '风刃伤 {v} 刀伤 · 冲刺冷 -{v2}',
    vals: [85, 125, 170], unit: '%', vals2: [10, 16, 22], unit2: '%', col: '#7ef2cc',
    glyph: ['........##', '......####', '....###oo.', '..###oo...', '###oo.....', '.oo###....', '....###...', '......##..', '..........', '..........'],
  },
  {
    id: 'tempestCombo', school: 'sr', slot: null, arch: 'gale', name: '风卷',
    eff: '每满八连击挥出扫荡周身的旋风',
    note: '旋风伤 {v} 刀伤 · 范围 {v2} 米',
    vals: [120, 175, 240], unit: '%', vals2: [2.8, 3.2, 3.6], col: '#58d8aa',
    glyph: ['..######..', '.##oooo##.', '##......##', '#..####..#', '#.##oo##.#', '#..####..#', '##......##', '.##oooo##.', '..######..', '..........'],
  },
  {
    id: 'cloudRecover', school: 'sr', slot: null, arch: 'gale', name: '行云',
    eff: '完美闪避立回真气并瞬补飞镖',
    note: '回真气 {v} · 瞬补 {v2} 枚飞镖',
    vals: [0.5, 0.8, 1.2], vals2: [1, 1, 2], col: '#8af6da',
    glyph: ['...####...', '.########.', '###oooo###', '##########', '.########.', '...#..#...', '..##..##..', '.##....##.', '..........', '..........'],
  },
  {
    id: 'qiOverflow', school: 'sr', slot: null, arch: 'gale', name: '满盈',
    eff: '真气满格时斩击附带疾风剑气',
    note: '剑气伤 {v} 刀伤 · 冷却 {v2} 秒',
    vals: [55, 85, 120], unit: '%', vals2: [0.65, 0.55, 0.45], col: '#72ecc4',
    glyph: ['......###.', '.....####.', '....###oo.', '...###oo..', '..###oo...', '.###oo....', '###oo.....', '##........', '..........', '..........'],
  },

  // ================================================================ 跨流派合璧 (8 张：双流派共振，兼计两派成势/极势)
  {
    id: 'crimsonShade', school: 'sr', slot: null, arch: 'blood', arch2: 'shadow', name: '血影交锋',
    eff: '血爆立叠双层影印，影爆亦叠流血',
    note: '双爆增伤 +{v} · 兼计血刃与影脉',
    vals: [25, 40, 58], unit: '%', col: '#d878b4',
    glyph: ['..##..##..', '.###..###.', '###oooo###', '##o####o##', '##o####o##', '###oooo###', '.###..###.', '..##..##..', '..........', '..........'],
  },
  {
    id: 'shatterBleed', school: 'sr', slot: null, arch: 'poise', arch2: 'blood', name: '裂甲见血',
    eff: '破甲瞬间立爆流血，无血亦叠三层',
    note: '破甲血爆 +{v} · 兼计破势与血刃',
    vals: [30, 48, 70], unit: '%', col: '#f28e54',
    glyph: ['.########.', '##oo##oo##', '###oooo###', '##..oo..##', '.###oo###.', '..##oo##..', '...####...', '....##....', '..........', '..........'],
  },
  {
    id: 'galeBleed', school: 'sr', slot: null, arch: 'gale', arch2: 'blood', name: '疾风饮露',
    eff: '乘风叠满每刀叠流血并微回气血',
    note: '满层回血 {v} 点 · 冷却 {v2} 秒',
    vals: [2, 3, 4], vals2: [2.4, 2.0, 1.6], col: '#d49a86',
    glyph: ['....##....', '...####...', '..##oo##..', '####..####', '..######..', '.###oo###.', '..##..##..', '..........', '..........', '..........'],
  },
  {
    id: 'shadowBreak', school: 'sr', slot: null, arch: 'shadow', arch2: 'poise', name: '点穴崩势',
    eff: '点穴定身期间受架势伤大幅飙升',
    note: '定身削势 +{v} · 定身 +{v2} 秒',
    vals: [70, 105, 145], unit: '%', vals2: [0.5, 0.8, 1.2], col: '#d0be98',
    glyph: ['....##....', '...####...', '.########.', '##.oooo.##', '##.o##o.##', '.########.', '...####...', '....##....', '..........', '..........'],
  },
  {
    id: 'steelWind', school: 'sr', slot: null, arch: 'gale', arch2: 'poise', name: '御风破阵',
    eff: '完美闪避立出破势风斩重削追兵',
    note: '闪反削势 +{v} · 波及 {v2} 米',
    vals: [45, 70, 100], unit: '%', vals2: [2.4, 2.9, 3.4], col: '#bce08c',
    glyph: ['....##....', '..######..', '.##oooo##.', '####..####', '##.oooo.##', '.###..###.', '..##..##..', '....##....', '..........', '..........'],
  },
  {
    id: 'mistDart', school: 'sr', slot: null, arch: 'gale', arch2: 'shadow', name: '风行暗器',
    eff: '冲刺落步自动朝近敌甩出影镖',
    note: '影镖伤 {v} 镖伤 · 冷却 {v2} 秒',
    vals: [90, 130, 180], unit: '%', vals2: [1.4, 1.1, 0.8], col: '#8ccce8',
    glyph: ['.......##.', '.....####.', '...###oo##', '.###oo....', '##oo..###.', '....####..', '..####....', '..........', '..........', '..........'],
  },
  {
    id: 'bloodWard', school: 'sr', slot: null, arch: 'blood', arch2: 'gale', name: '血盾互生',
    eff: '血爆与饮血溢出回血化为真气盾',
    note: '转盾比例 {v} · 盾上限 +{v2}',
    vals: [120, 165, 220], unit: '%', vals2: [12, 18, 26], col: '#ba9a8c',
    glyph: ['..######..', '.##oooo##.', '##o####o##', '##o####o##', '.##oooo##.', '..######..', '...#oo#...', '....##....', '..........', '..........'],
  },
  {
    id: 'thunderMark', school: 'sr', slot: null, arch: 'poise', arch2: 'shadow', name: '碎印震魂',
    eff: '影爆重削敌人架势，破甲立引影爆',
    note: '影爆削势 {v} · 破甲引爆 +{v2}',
    vals: [24, 36, 50], vals2: [20, 35, 55], unit2: '%', col: '#ccb6b8',
    glyph: ['..######..', '.##oooo##.', '##..##..##', '##.oooo.##', '##..##..##', '.##oooo##.', '..######..', '....##....', '..........', '..........'],
  },
];

export const BOONS: SkillBoon[] = DEFS.map(d => ({ ...d, desc: [d.eff, d.note] }));
export const BOON_CAP = 7;
/** 跨章继承构筑，秘传持有上限依次为 7、9、11…… */
export const boonCapFor = (chaseDepth = 0) => BOON_CAP + Math.max(0, Math.floor(chaseDepth)) * 2;

const VALID_BOON_IDS = new Set<string>(BOONS.map(b => b.id));
/** Smooth migration for legacy run checkpoints created before the zero-input boon rework. */
const LEGACY_BOON_MAP: Record<string, BoonId> = {
  extra: 'bloodlust',
  bladeWind: 'sunder', spin: 'exploit', twinDraw: 'focusQi', burst: 'heavyEdge',
  decoy: 'shadowMark', darts3: 'shadowEcho', boomerang: 'quickBreath',
  pierce: 'swiftWind', passCut: 'counterEdge', rift: 'wardQi', vault: 'momentum',
};
export function migrateOwnedBoons(owned: Record<string, number> | undefined | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!owned) return out;
  for (const [k, tier] of Object.entries(owned)) {
    const id = VALID_BOON_IDS.has(k) ? k : LEGACY_BOON_MAP[k];
    if (!id) continue;
    out[id] = Math.max(out[id] ?? 0, boonTier(tier));
  }
  return out;
}

/** Zero-input boons are 100% universal across all 4 weapons (no weapon ever locks out an archetype!). */
export const boonFits = (id: string, weaponId?: string | null) => {
  void weaponId;
  return VALID_BOON_IDS.has(id);
};
export const boonCount = (p: Perks) => BOONS.reduce((n, b) => n + (tierOf(p, b.id) >= 0 ? 1 : 0), 0);
export const upgradableBoons = (p: Perks) => BOONS.filter(b => { const t = tierOf(p, b.id); return t >= 0 && t < 2; });
export const freshBoons = (p: Perks, weaponId?: string | null, cap = BOON_CAP) =>
  boonCount(p) >= cap ? [] : BOONS.filter(b => tierOf(p, b.id) < 0 && boonFits(b.id, weaponId));
export function archCounts(p: Perks): Record<Archetype, number> {
  const c: Record<Archetype, number> = { blood: 0, poise: 0, shadow: 0, gale: 0 };
  for (const b of BOONS) {
    if (tierOf(p, b.id) >= 0) {
      c[b.arch]++;
      if (b.arch2) c[b.arch2]++;
    }
  }
  return c;
}
export function archTier(p: Perks, a: Archetype): 0 | 2 | 3 {
  const n = archCounts(p)[a];
  return n >= 3 ? 3 : n >= 2 ? 2 : 0;
}
export function applyBoon(p: Perks, id: string, tier = 0) {
  const resolved = VALID_BOON_IDS.has(id) ? id : LEGACY_BOON_MAP[id];
  if (resolved) p.owned[resolved] = Math.max(p.owned[resolved] ?? 0, boonTier(tier));
}
export function upgradeBoon(p: Perks, id: string): boolean {
  if (tierOf(p, id) < 0 || tierOf(p, id) >= 2) return false;
  p.owned[id]++;
  return true;
}
// 开局仍按原有精选池抽。后续允许提前拿联动牌，但三选一至少留一张现有构筑能触发的牌。
const NEEDS_SETUP = new Set<BoonId>([
  'bloodlust', 'bloodMist', 'clotBurst', 'crimsonStep', 'bloodWard', 'windShield',
  'shadowEcho', 'darkSnare', 'shadowBreak', 'galeBleed', 'thunderMark', 'crimsonShade',
]);
const OPENERS: BoonId[] = ['bleed', 'sunder', 'pin', 'swiftWind', 'wardQi', 'shadowMark', 'counterEdge', 'heavyEdge'];

/** 只看拿到这一张后的构筑，不能把同屏其余两张当作前置。 */
export function boonReady(p: Perks, id: BoonId): boolean {
  const has = (key: BoonId) => key === id || hasBoon(p, key);
  // 疾风饮露能靠六连击起手，但单靠它只流血，不血爆。血影交锋须先有一种爆发来源。
  const burst = has('bleed') || has('arteryCut') || has('shatterBleed') || (has('galeBleed') && has('crimsonShade'));
  const marked = has('shadowMark') || has('backStab');
  const canMark = marked || has('phantomStep') || (burst && has('crimsonShade'));
  const shadowBurst = marked || (canMark && has('thunderMark'));
  const bloodBurst = burst || (shadowBurst && has('crimsonShade'));
  switch (id) {
    case 'bloodlust': case 'clotBurst': case 'crimsonStep': return bloodBurst || has('galeBleed');
    case 'bloodMist': return bloodBurst;
    case 'crimsonShade': return bloodBurst || shadowBurst;
    case 'bloodWard': return has('drink') || has('galeBleed') ||
      (bloodBurst && archCounts(p).blood + (hasBoon(p, id) ? 0 : 1) >= 3);
    case 'shadowBreak': return has('pin');
    case 'darkSnare': return has('pin') || shadowBurst;
    case 'thunderMark': return canMark;
    // 碎风自带护盾，追影也可由普通暴击触发。
    default: return true;
  }
}

function weightedPick<T extends { weight: number }>(pool: T[], roll: number) {
  let r = roll * pool.reduce((sum, c) => sum + c.weight, 0);
  for (const c of pool) {
    r -= c.weight;
    if (r <= 0) return { item: c, fraction: 1 + r / c.weight };
  }
  return { item: pool[pool.length - 1], fraction: 1 };
}

export function drawBoons(
  pool: 'any',
  n: number,
  rnd: () => number,
  p: Perks,
  odds = [0.7, 0.25, 0.05],
  archBias?: Archetype | null,
  doorArch?: Archetype | null,
  weaponId?: string | null,
  cap = BOON_CAP,
): BoonPick[] {
  void pool;
  type Cand = { boon: SkillBoon; isUp: boolean };
  const heldCount = boonCount(p);
  const openingSchool = !!doorArch && !heldCount && n <= 3;
  const fresh: Cand[] = freshBoons(p, weaponId, cap)
    .filter(b => !openingSchool || !NEEDS_SETUP.has(b.id))
    .map(boon => ({ boon, isUp: false }));
  const ups: Cand[] = upgradableBoons(p).filter(b => boonFits(b.id, weaponId)).map(boon => ({ boon, isUp: true }));
  const poolCands: Cand[] = [...fresh, ...ups];
  const want = Math.min(Math.max(0, Math.floor(n)), poolCands.length);
  const weights = [0, 1, 2].map(i => Number.isFinite(odds[i]) ? Math.max(0, odds[i]) : 0), total = weights.reduce((a, b) => a + b, 0), out: BoonPick[] = [];
  const ownedCounts = archCounts(p);
  const ownedArches = (Object.keys(ownedCounts) as Archetype[]).filter(a => ownedCounts[a] > 0);
  const convergeArches = ownedArches.length >= 2 ? new Set(ownedArches) : null;
  let pickedUpCount = 0, hasReady = false;
  for (let i = 0; i < want; i++) {
    const doorMatches = doorArch ? poolCands.filter(c => c.boon.arch === doorArch || c.boon.arch2 === doorArch) : [];
    const baseChoices = doorMatches.length ? doorMatches : poolCands;
    // On opening pick (0 owned, standard 3-choice), favor pure single-school starters over Duo boons so Room 1 builds cleanly
    const nonDuo = heldCount === 0 && want <= 3 ? baseChoices.filter(c => !c.boon.arch2) : [];
    let choices = nonDuo.length ? nonDuo : baseChoices;
    if (openingSchool && i === 0) {
      const starters = choices.filter(c => OPENERS.includes(c.boon.id));
      if (starters.length) choices = starters;
    }
    const weighted = choices.map(c => {
      let w = c.isUp ? (heldCount >= 4 ? 1.15 : 0.75) : 1;
      if (c.isUp && pickedUpCount >= 1 && choices.some(x => !x.isUp)) w *= 0.35;
      if (archBias && !doorMatches.length && (c.boon.arch === archBias || c.boon.arch2 === archBias)) w *= 3.5;
      if (c.boon.arch2 && !c.isUp) {
        const has1 = ownedCounts[c.boon.arch] > 0, has2 = ownedCounts[c.boon.arch2] > 0;
        if (has1 && has2) w *= 3.2;
        else if (has1 || has2) w *= 1.1;
        else w *= 0.25;
      } else if (!doorMatches.length && !c.isUp && convergeArches && convergeArches.has(c.boon.arch)) {
        w *= 1.85;
      }
      return { card: c, weight: w };
    });
    const { item, fraction } = weightedPick(weighted, rnd());
    let chosen = item.card;
    if (want <= 3 && !hasReady) {
      hasReady = boonReady(p, chosen.boon.id);
      if (!hasReady && i === want - 1) {
        // 只有整手落空才重分最后一张的权重区间。沿用本次随机数，优先保留新牌/升阶类型。
        const ready = weighted.filter(c => boonReady(p, c.card.boon.id));
        const sameKind = ready.filter(c => c.card.isUp === chosen.isUp);
        if (ready.length) chosen = weightedPick(sameKind.length ? sameKind : ready, fraction).item.card;
      }
    }
    const rmIdx = poolCands.indexOf(chosen);
    if (rmIdx >= 0) poolCands.splice(rmIdx, 1);
    if (chosen.isUp) {
      pickedUpCount++;
      const curT = boonTier(tierOf(p, chosen.boon.id));
      out.push({ boon: chosen.boon, fromTier: curT, tier: Math.min(2, curT + 1) });
    } else {
      const roll = rnd() * total, tier = total <= 0 || roll < weights[0] ? 0 : roll < weights[0] + weights[1] ? 1 : 2;
      out.push({ boon: chosen.boon, tier });
    }
  }
  return out;
}
/** Non-boon cards share CardPick; their copy also lives here. */
export function returnCard(kills: number, win = false, haul?: { iron: number; herb: number; canUp?: boolean; nextHint?: string | null }): BoonPick {
  const line1 = win ? '前路已清' : haul ? (haul.nextHint ? haul.nextHint : haul.canUp ? '回古窑可锻刀或参悟心法' : '回古窑休整再出发') : '回古窑再出发';
  const line2 = haul ? msg`斩敌 ${kills} · 残铁+${haul.iron} · 药引+${haul.herb}` : msg`此行斩敌 ${kills}`;
  return { boon: { id: win ? 'again' : 'retry', school: 'sr', name: win ? '此行功成' : '回古窑重整', desc: [line1, line2], col: '#b88b6c', glyph: BOONS.find(b => b.id === 'behead')!.glyph, vals: [0, 0, 0] }, tier: 0 };
}
