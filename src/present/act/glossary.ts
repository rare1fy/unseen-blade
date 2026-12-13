// act-238: Curated gameplay glossary terms for interactive rich-text tooltips (Touch tap / Mouse hover / Keyboard H / Gamepad RS).
export type TermId =
  | 'bleed'
  | 'execute'
  | 'poise'
  | 'parry'
  | 'internal'
  | 'acupoint'
  | 'shadowMark'
  | 'needle'
  | 'interrupt'
  | 'qiShield'
  | 'perfDodge'
  | 'airborne'
  | 'hyperArmor'
  | 'stance'
  | 'flash'
  | 'qi'
  | 'intent';

export interface GlossaryTerm {
  id: TermId;
  title: string;
  tag: string;
  color: string;
  desc: string;
}

export const GLOSSARY_TERMS: GlossaryTerm[] = [
  {
    id: 'bleed',
    title: '流血 · 血爆',
    tag: '血刃',
    color: '#ff6e64',
    desc: '持续损耗敌方气血，最多叠 5 层；叠满或被重击、破甲引爆时触发血爆，造成高额爆发伤害。',
  },
  {
    id: 'execute',
    title: '斩杀',
    tag: '血刃',
    color: '#ff6e64',
    desc: '普通敌人残血时脚下亮红圈，命中即一刀毙命；面对首领时改为低血量大幅增伤。',
  },
  {
    id: 'poise',
    title: '架势 · 破势',
    tag: '破势',
    color: '#ffd268',
    desc: '精英与首领血条下方的白条代表架势。削空即破势，敌人破甲易伤，你也能回真气、攒杀意。',
  },
  {
    id: 'parry',
    title: '识破 · 弹反',
    tag: '破势',
    color: '#ffd268',
    desc: '长按攻击进入藏锋，在敌招命中前松手即可架开攻击、重削架势并弹回飞箭，顺势衔接高伤反击。',
  },
  {
    id: 'internal',
    title: '内伤',
    tag: '破势',
    color: '#ffd268',
    desc: '按敌方最大气血比例额外扣血，对高血量精英与首领效果尤为显著。',
  },
  {
    id: 'acupoint',
    title: '点穴 · 截脉',
    tag: '影脉',
    color: '#a4b4ff',
    desc: '飞镖打断敌人蓄力出招时触发点穴，令其原地定身数秒无法行动（精英减半，首领短定并重削架势）。',
  },
  {
    id: 'shadowMark',
    title: '暗影印 · 影爆',
    tag: '影脉',
    color: '#a4b4ff',
    desc: '命中叠加暗影印（飞镖一次叠两层），叠满四层自动引爆影爆，造成高额暗影伤害。',
  },
  {
    id: 'needle',
    title: '影针',
    tag: '影脉',
    color: '#a4b4ff',
    desc: '霜鳞短刃与对应刀谱钉入敌身的寒铁细针，施展追霜拔刀时可一次性引爆全场影针。',
  },
  {
    id: 'interrupt',
    title: '断招 · 受控',
    tag: '机制',
    color: '#a4b4ff',
    desc: '柳叶镖命中正在蓄力出招的普通敌人，可直接打断其攻击并使其短暂失衡。',
  },
  {
    id: 'qiShield',
    title: '护体真气盾',
    tag: '化劲',
    color: '#76e8c4',
    desc: '优先替你吸收受到的伤害；护盾未破期间，自身出刀伤害额外提升。',
  },
  {
    id: 'perfDodge',
    title: '完美闪避',
    tag: '化劲',
    color: '#76e8c4',
    desc: '在敌招擦身瞬间闪避触发短暂慢放，立获高伤回锋斩反击机会并刷新冲刺、积攒杀意。',
  },
  {
    id: 'airborne',
    title: '浮空',
    tag: '机制',
    color: '#76e8c4',
    desc: '将普通敌人挑离地面并在半空持续追斩，浮空期间敌人无法反击且更易受重创。',
  },
  {
    id: 'hyperArmor',
    title: '霸体 · 免伤',
    tag: '防护',
    color: '#8ec4ff',
    desc: '出招期间不会被敌方攻击打断硬直，配合减伤可硬顶换招压制敌群。',
  },
  {
    id: 'stance',
    title: '藏锋',
    tag: '刀法',
    color: '#f4d282',
    desc: '消耗一格真气，长按攻击键收刀蓄势；松手施展当前佩刀专属拔刀技，迎敌松手可触发识破。',
  },
  {
    id: 'flash',
    title: '听声一闪',
    tag: '刀法',
    color: '#ff9852',
    desc: '无锋断刃专属居合绝学：识破或完美闪避后立得赤金一闪，拔刀瞬斩必定暴击。',
  },
  {
    id: 'qi',
    title: '真气',
    tag: '能量',
    color: '#8cf2e6',
    desc: '斩钮外弧的三格真气槽，普攻命中、识破与破势均可回气，用于施展藏锋与各类蓄势重招。',
  },
  {
    id: 'intent',
    title: '杀意 · 绝技',
    tag: '能量',
    color: '#ffb858',
    desc: '血条下方的三格金锭，通过识破、完美闪避、弹箭与破势积攒；蓄满三格即可施展佩刀专属绝技。',
  },
];

// Match tokens mapping inline rich-text keywords to glossary term IDs (named KEY_HINTS so i18n scanner treats them as lookup tokens).
const KEY_HINTS: Record<TermId, { zh: string[]; en: string[] }> = {
  bleed: { zh: ['血爆', '流血', '淌血', '失血', '嗜血'], en: ['Blood Burst', 'Bleed'] },
  execute: { zh: ['斩杀'], en: ['Execute'] },
  poise: { zh: ['重削架势', '削架势', '重破架势', '专破架势', '巨额破势', '重破势', '破甲', '破盾', '架势', '碎甲', '断骨', '破势'], en: ['Armor Break', 'Guard Break', 'Poise'] },
  parry: { zh: ['识破', '弹反', '破招', '崩劲'], en: ['Parries', 'Parry', 'Deflect'] },
  internal: { zh: ['内伤'], en: ['Internal'] },
  acupoint: { zh: ['点穴定身', '点穴', '截脉'], en: ['Acupoint'] },
  shadowMark: { zh: ['暗影印', '影印', '影爆', '大影刃', '影刃'], en: ['Shadow Mark'] },
  needle: { zh: ['影针'], en: ['Shadow Needle'] },
  interrupt: { zh: ['断招', '受控', '失衡'], en: ['Interrupt'] },
  qiShield: { zh: ['护体真气盾', '真气盾', '护体', '护盾'], en: ['Qi Shield', 'Shield'] },
  perfDodge: { zh: ['完美闪避', '极限闪避', '借力'], en: ['Perfect Dodge'] },
  airborne: { zh: ['浮空'], en: ['Airborne'] },
  hyperArmor: { zh: ['霸体减伤', '霸体', '护酒免伤', '免伤', '无敌'], en: ['Hyper-Armor'] },
  stance: { zh: ['藏锋', '见切'], en: ['Sheathe', 'Stance'] },
  flash: { zh: ['听声一闪', '二段一闪', '一闪', '听声窗'], en: ['Flash'] },
  qi: { zh: ['回真气', '半格气', '一格气', '真气'], en: ['Qi'] },
  intent: { zh: ['攒杀意', '杀意', '杀气', '不见刀', '绝技'], en: ['Kill Intent'] },
};

const BY_ID = new Map<TermId, GlossaryTerm>();
const ZH_WORD_TO_TERM = new Map<string, TermId>();
const EN_WORD_TO_TERM = new Map<string, TermId>();
for (const term of GLOSSARY_TERMS) {
  BY_ID.set(term.id, term);
  const hints = KEY_HINTS[term.id];
  for (const w of hints.zh) ZH_WORD_TO_TERM.set(w, term.id);
  for (const w of hints.en) EN_WORD_TO_TERM.set(w, term.id);
}

export const glossaryOf = (id: TermId): GlossaryTerm | undefined => BY_ID.get(id);

export const TERM_PRIORITY: Record<TermId, number> = {
  acupoint: 100,
  shadowMark: 98,
  needle: 96,
  bleed: 94,
  internal: 92,
  poise: 90,
  flash: 88,
  qiShield: 86,
  hyperArmor: 84,
  airborne: 82,
  perfDodge: 80,
  parry: 78,
  stance: 76,
  execute: 74,
  interrupt: 72,
  intent: 30,
  qi: 25,
};

export const termPriority = (id: TermId): number => TERM_PRIORITY[id] ?? 50;

/** Select at most `maxChips` (1-2) highest-priority glossary TermIds worth boxing with lacquer chips in one sentence;
 *  all other keywords remain color-highlighted without cluttering the sentence with redundant boxes. */
export function pickChipTerms(lines: Array<string | undefined | null>, isEn = false, maxChips = 2): Set<TermId> {
  const found = extractGlossaryTerms(lines, isEn);
  if (!found.length || maxChips <= 0) return new Set();
  const high = found.filter(id => termPriority(id) >= 50);
  const pool = high.length > 0 ? high : found;
  const limit = high.length > 0 ? maxChips : Math.min(1, maxChips);
  const ranked = [...pool].sort((a, b) => termPriority(b) - termPriority(a));
  return new Set(ranked.slice(0, limit));
}
export const termIdForWord = (word: string, isEn = false): TermId | null =>
  (isEn ? EN_WORD_TO_TERM.get(word) : ZH_WORD_TO_TERM.get(word)) ?? null;

/** Collect unique glossary TermIds appearing in a list of text lines (ordered by first appearance). */
export function extractGlossaryTerms(lines: Array<string | undefined | null>, isEn = false): TermId[] {
  const seen = new Set<TermId>();
  const out: TermId[] = [];
  const words = [...(isEn ? EN_WORD_TO_TERM.keys() : ZH_WORD_TO_TERM.keys())].sort((a, b) => b.length - a.length);
  for (const raw of lines) {
    if (!raw) continue;
    let i = 0;
    while (i < raw.length) {
      const rest = raw.slice(i);
      let matched: string | null = null;
      for (const w of words) {
        if (!rest.startsWith(w)) continue;
        if (isEn) {
          const prev = i > 0 ? raw[i - 1] : '';
          const next = i + w.length < raw.length ? raw[i + w.length] : '';
          if (/[A-Za-z]/.test(prev) || /[A-Za-z]/.test(next)) continue;
        }
        matched = w;
        break;
      }
      if (matched) {
        const tid = (isEn ? EN_WORD_TO_TERM.get(matched) : ZH_WORD_TO_TERM.get(matched))!;
        if (!seen.has(tid)) { seen.add(tid); out.push(tid); }
        i += matched.length;
      } else {
        i++;
      }
    }
  }
  return out;
}
