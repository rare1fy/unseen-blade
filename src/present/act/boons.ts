import { msg } from './i18n';
// 局内秘传（彻底三层重划：零操作耦合，纯流派状态 / 控场 / 资源 / 乘区词条，16 张，4 流派 × 4 张）：
//   · 所有改变按键动作、派生招式、攻击形态/弹道的内容全部归入刀谱或武器自带；
//   · 秘传彻底不绑具体按键（slot 全为 null），4 把武器 100% 通用兼容，不再屏蔽任何秘传；
//   · 「截脉」重做为武侠点穴控制：飞镖打断敌人蓄力/施法时触发点穴，原地定身不动 2.2~3.8 秒。
export type School = 'sr';
export const SCHOOL_NAMES: Record<School, string> = { sr: '秘传' };
export const TIER_NAMES = ['凡品', '珍品', '绝品'] as const;
export type BoonSlot = 'attack' | 'dash' | 'dart' | 'stance' | 'jump' | null;
/** 4 build archetypes (4 boons each) — 2-piece & 3-piece resonances give every weapon full build identity */
export type Archetype = 'blood' | 'poise' | 'shadow' | 'gale';
export const ARCH_INFO: Record<Archetype, { name: string; col: string; hex: number; b2: string; b3: string }> = {
  blood:  { name: '血刃', col: '#ff6e64', hex: 0xff5a50, b2: '流血与血爆伤害 +50%', b3: '血爆回血且下刀必暴' },
  poise:  { name: '破势', col: '#ffd268', hex: 0xffc448, b2: '全招削架势 +35%', b3: '破甲后所有攻击必暴且增伤' },
  shadow: { name: '影脉', col: '#a4b4ff', hex: 0x8ea0ff, b2: '点穴更久 · 飞镖加伤', b3: '点穴或影爆时追加大影刃' },
  gale:   { name: '化劲', col: '#76e8c4', hex: 0x56d8b0, b2: '护盾更厚 · 移速冲刺加快', b3: '破势或完美闪避后短时攻速暴涨' },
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
  eff?: string;
  note?: string;
  vals?: [number, number, number];
  unit?: string;
  vals2?: [number, number, number];
  unit2?: string;
}
export type BoonId =
  | 'bleed' | 'behead' | 'drink' | 'bloodlust'
  | 'sunder' | 'exploit' | 'focusQi' | 'heavyEdge'
  | 'pin' | 'shadowMark' | 'shadowEcho' | 'quickBreath'
  | 'swiftWind' | 'wardQi' | 'counterEdge' | 'momentum';
export interface SkillBoon extends Boon { id: BoonId; eff: string; note: string; slot: BoonSlot; arch: Archetype }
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
  // ---------------------------------------------------------------- 血刃（持续流血 · 斩杀 · 续航）
  {
    id: 'bleed', school: 'sr', slot: null, arch: 'blood', name: '见红',
    eff: '命中叠加流血，叠满五层血爆',
    note: '每层每秒失血 {v} 点 · 血爆伤 {v2}',
    vals: [1.2, 1.8, 2.5], vals2: [180, 240, 310], unit2: '%', col: '#d4484e',
    glyph: ['....#.....', '...###....', '..#####...', '..##o##...', '...###..#.', '.#.....###', '###....#o#', '#o#.....#.', '.#........', '..........'],
  },
  {
    id: 'behead', school: 'sr', slot: null, arch: 'blood', name: '枭首',
    eff: '普通敌残血亮红圈一刀斩杀，首领残血大幅增伤',
    note: '血量低于 {v} 斩杀 · 首领 30% 血以下增伤 +{v2}',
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
    eff: '攻击流血敌人时伤害与暴击率大增',
    note: '对流血敌增伤 +{v} · 暴击 +{v2}',
    vals: [18, 28, 40], unit: '%', vals2: [12, 20, 30], unit2: '%', col: '#ff6e64',
    glyph: ['..##..##..', '.########.', '##########', '##o####o##', '.########.', '..######..', '...####...', '....##....', '....##....', '..........'],
  },

  // ---------------------------------------------------------------- 破势（碎甲 · 趁虚 · 爆发）
  {
    id: 'sunder', school: 'sr', slot: null, arch: 'poise', name: '碎甲',
    eff: '全招削减架势更快，破甲后敌人更易受重创',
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
    eff: '破势弹反成功时，回复更多真气并多攒杀意',
    note: '回真气 +{v} · 攒杀意 +{v2}',
    vals: [35, 55, 80], unit: '%', vals2: [25, 40, 60], unit2: '%', col: '#ffe090',
    glyph: ['....##....', '...####...', '..######..', '.##oooo##.', '##oo##oo##', '.##oooo##.', '..######..', '...####...', '....##....', '..........'],
  },
  {
    id: 'heavyEdge', school: 'sr', slot: null, arch: 'poise', name: '重锋',
    eff: '重击与暴击附带内伤，按敌血上限额外扣血',
    note: '额外内伤 {v} 敌血上限 · 首领减半',
    vals: [4, 6, 8], unit: '%', col: '#e8a642',
    glyph: ['....##....', '...####...', '...####...', '..######..', '..##oo##..', '..######..', '...####...', '.########.', '....##....', '....##....'],
  },

  // ---------------------------------------------------------------- 影脉（截脉点穴 · 影印 · 追影）
  {
    id: 'pin', school: 'sr', slot: null, arch: 'shadow', name: '截脉',
    eff: '飞镖打断敌人蓄力，触发点穴原地定身',
    note: '点穴定身 {v} · 精英减半 · 首领短定并重削架势',
    vals: [2.2, 3.0, 3.8], unit: '秒', col: '#a8d8f8',
    glyph: ['....##....', '....##....', '....##....', '...####...', '.#..##..#.', '..#.##.#..', '...####...', '..#....#..', '.#......#.', '..........'],
  },
  {
    id: 'shadowMark', school: 'sr', slot: null, arch: 'shadow', name: '影印',
    eff: '命中叠暗影印，满四层自动影爆',
    note: '引爆伤害 {v} 刀伤 · 飞镖一次叠两层',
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
    eff: '飞镖自动装填更快，命中额外积攒杀意',
    note: '装填提速 +{v} · 命中杀意 +{v2}',
    vals: [30, 48, 70], unit: '%', vals2: [20, 35, 50], unit2: '%', col: '#8ea8f0',
    glyph: ['...####...', '.##....##.', '##..##..##', '#..####..#', '#..#oo#..#', '#..####..#', '##..##..##', '.##....##.', '...####...', '..........'],
  },

  // ---------------------------------------------------------------- 化劲（攻速 · 护体 · 借力 · 连势）
  {
    id: 'swiftWind', school: 'sr', slot: null, arch: 'gale', name: '乘风',
    eff: '连续攻击或闪避叠层，提升攻速与移速',
    note: '满层攻速 +{v} · 移速 +{v2}',
    vals: [14, 22, 32], unit: '%', vals2: [12, 18, 25], unit2: '%', col: '#76e8c4',
    glyph: ['..........', '...#####..', '.##....##.', '####..####', '..######..', '#####.....', '...#####..', '.##.......', '..........', '..........'],
  },
  {
    id: 'wardQi', school: 'sr', slot: null, arch: 'gale', name: '护体',
    eff: '每隔片刻自动凝结真气盾，有盾时攻击增伤',
    note: '护盾 {v} 点 · 未破增伤 +{v2}',
    vals: [14, 22, 32], vals2: [12, 18, 25], unit2: '%', col: '#5ad8b8',
    glyph: ['..######..', '.##oooo##.', '##o####o##', '##o#oo#o##', '##o####o##', '.##oooo##.', '..######..', '...####...', '....##....', '..........'],
  },
  {
    id: 'counterEdge', school: 'sr', slot: null, arch: 'gale', name: '借力',
    eff: '完美闪避或破势后，下一击必暴且大幅增伤',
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
];

export const BOONS: SkillBoon[] = DEFS.map(d => ({ ...d, desc: [d.eff, d.note] }));
export const BOON_CAP = 7;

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
export const freshBoons = (p: Perks, weaponId?: string | null) => boonCount(p) >= BOON_CAP ? [] : BOONS.filter(b => tierOf(p, b.id) < 0 && boonFits(b.id, weaponId));
export function archCounts(p: Perks): Record<Archetype, number> {
  const c: Record<Archetype, number> = { blood: 0, poise: 0, shadow: 0, gale: 0 };
  for (const b of BOONS) if (tierOf(p, b.id) >= 0) c[b.arch]++;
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
export function drawBoons(pool: 'any', n: number, rnd: () => number, p: Perks, odds = [0.7, 0.25, 0.05], archBias?: Archetype | null, doorArch?: Archetype | null, weaponId?: string | null): BoonPick[] {
  void pool;
  type Cand = { boon: SkillBoon; isUp: boolean };
  const fresh: Cand[] = freshBoons(p, weaponId).map(boon => ({ boon, isUp: false }));
  const ups: Cand[] = upgradableBoons(p).filter(b => boonFits(b.id, weaponId)).map(boon => ({ boon, isUp: true }));
  const poolCands: Cand[] = [...fresh, ...ups];
  const want = Math.min(Math.max(0, Math.floor(n)), poolCands.length);
  const weights = [0, 1, 2].map(i => Number.isFinite(odds[i]) ? Math.max(0, odds[i]) : 0), total = weights.reduce((a, b) => a + b, 0), out: BoonPick[] = [];
  const heldCount = boonCount(p);
  const ownedCounts = archCounts(p);
  const ownedArches = (Object.keys(ownedCounts) as Archetype[]).filter(a => ownedCounts[a] > 0);
  const convergeArches = ownedArches.length >= 2 ? new Set(ownedArches) : null;
  let pickedUpCount = 0;
  for (let i = 0; i < want; i++) {
    const doorMatches = doorArch ? poolCands.filter(c => c.boon.arch === doorArch) : [];
    const choices = doorMatches.length ? doorMatches : poolCands;
    let ix = 0;
    const ws = choices.map(c => {
      let w = c.isUp ? (heldCount >= 4 ? 1.15 : 0.75) : 1;
      if (c.isUp && pickedUpCount >= 1 && choices.some(x => !x.isUp)) w *= 0.35;
      if (archBias && !doorMatches.length && c.boon.arch === archBias) w *= 3.5;
      if (!doorMatches.length && !c.isUp && convergeArches && convergeArches.has(c.boon.arch)) w *= 1.85;
      return w;
    });
    const tw = ws.reduce((a, b) => a + b, 0);
    let r = rnd() * tw;
    ix = choices.length - 1;
    for (let k = 0; k < choices.length; k++) { r -= ws[k]; if (r <= 0) { ix = k; break; } }
    const chosen = choices[ix];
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
