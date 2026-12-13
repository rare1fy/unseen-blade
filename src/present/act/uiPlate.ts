// act-136 统一硬边像素铁木铭牌体系（全分辨率 UiText 层渲染，横平竖直、零渐变雾感、兼容微信小游戏）：
// 用于全游戏场景头顶名牌、最近交互高亮牌、摊位货签、出口高札浮签、防遮挡秘藏浮标，以及选卡/据点界面的顶栏抬头、实体货币牌、页签与信物详情栏。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { loadImage, makeCanvas, markPersistentCanvas } from '../../platform/index';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { icon as drawPixIcon } from '../v2/overlay';
import { bodyMidY, bodyText, bodyW, BODY_FONT } from '../ui3d/bodyFont';
import { PAD, padName, paintGlyph, glyphArt, GLYPH_H, paintKeyCap, keyCapWidth, KEYCAP_H, actKey, BIND, uiBackLabel, uiExpandLabel } from './pad';
import { language, t as localize } from './i18n';
import { uiScale, uiFitScale, uiTextScale, uiTexDpr, uiSafeInsets, freeCanvasTex } from './uiScale';
import { SKIN } from './skin';
import { glossaryOf, pickChipTerms, termIdForWord, type TermId } from './glossary';

export interface TermHit { termId: TermId; x: number; y: number; w: number; h: number }
export interface RichLineOpts {
  hits?: TermHit[];
  showChips?: boolean;
  activeTermId?: TermId | null;
  /** Optional pre-selected set of TermIds allowed to render as lacquer chip boxes across a wrapped sentence. */
  chipAllow?: ReadonlySet<TermId>;
  /** Tracks TermIds already boxed in the current sentence so no TermId is boxed twice (only mutated during draw). */
  chipped?: Set<TermId>;
  /** Max lacquer chips per sentence when chipAllow is omitted (default 2). */
  maxChips?: number;
}

function hexRgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export type MiniIcon =
  | 'coin' | 'iron' | 'herb' | 'chest' | 'mythic' | 'scroll' | 'heal'
  | 'forge' | 'stele' | 'star' | 'starOff' | 'door' | 'leaf' | 'blade' | 'talk'
  | 'blood' | 'poise' | 'shadow' | 'gale' | 'meta' | 'boss'
  | 'grasp' | 'hp' | 'atk' | 'parry' | 'ult' | 'dash' | 'shield' | 'lock'
  | 'bolt' | 'frost' | 'fire' | 'dart' | 'crit';

/** Draw crisp axis-aligned 9x9 pixel icon centered at (cx, cy) with block size u (device px). */
export function drawMiniIcon(g: CanvasRenderingContext2D, kind: MiniIcon, cx: number, cy: number, sz: number) {
  const u = Math.max(1, Math.round(sz / 9));
  const x0 = Math.round(cx - u * 4.5), y0 = Math.round(cy - u * 4.5);
  const R = (rx: number, ry: number, rw: number, rh: number, col: string) => {
    g.fillStyle = col; g.fillRect(x0 + rx * u, y0 + ry * u, rw * u, rh * u);
  };
  switch (kind) {
    case 'coin':
      R(1, 0, 7, 9, '#1a1008'); R(0, 1, 9, 7, '#1a1008');
      R(2, 1, 5, 7, '#e2a246'); R(1, 2, 7, 5, '#e2a246');
      R(2, 1, 5, 1, '#fff0a8');
      R(3, 3, 3, 3, '#3c240c');
      break;
    case 'iron':
      R(1, 4, 7, 4, '#14161c'); R(2, 2, 5, 3, '#14161c');
      R(1, 5, 7, 2, '#5a6274'); R(2, 3, 5, 2, '#a8b4c8');
      R(3, 2, 3, 1, '#dde6f4'); R(5, 3, 2, 2, '#ff9842');
      break;
    case 'herb':
      R(3, 5, 3, 4, '#0c2014'); R(1, 2, 7, 4, '#0c2014'); R(3, 0, 3, 3, '#0c2014');
      R(4, 5, 1, 3, '#2d7648');
      R(1, 3, 3, 2, '#66e494'); R(5, 3, 3, 2, '#66e494');
      R(3, 1, 3, 3, '#a8ffca'); R(4, 1, 1, 1, '#e8fff0');
      break;
    case 'chest':
    case 'mythic': {
      const body = kind === 'mythic' ? '#c83424' : '#8a3220';
      const rim = kind === 'mythic' ? '#ffe066' : '#e2b24a';
      const core = kind === 'mythic' ? '#fff4b8' : '#ffd878';
      R(0, 1, 9, 8, '#160d0a');
      R(1, 2, 7, 6, body);
      R(1, 2, 7, 1, rim); R(1, 4, 7, 1, rim); R(1, 2, 1, 6, rim); R(7, 2, 1, 6, rim);
      R(4, 4, 1, 2, core);
      break;
    }
    case 'scroll':
      R(0, 1, 9, 7, '#18110a');
      R(1, 2, 7, 5, '#d4b878'); R(1, 2, 7, 1, '#f2dfa8');
      R(0, 1, 1, 7, '#7a5224'); R(8, 1, 1, 7, '#7a5224');
      R(3, 2, 1, 5, '#a82c22'); R(6, 2, 1, 5, '#a82c22');
      break;
    case 'heal':
      R(2, 0, 5, 9, '#0c2416'); R(0, 2, 9, 5, '#0c2416');
      R(3, 1, 3, 7, '#66e494'); R(1, 3, 7, 3, '#66e494');
      R(3, 1, 3, 2, '#c8ffdc');
      break;
    case 'forge':
      R(1, 1, 5, 3, '#161418'); R(2, 2, 3, 1, '#e8b060');
      R(3, 4, 1, 3, '#9a6e38');
      R(0, 6, 9, 3, '#161418'); R(1, 7, 7, 1, '#9aa4b4');
      break;
    case 'stele':
      R(2, 0, 5, 2, '#14121c'); R(1, 2, 7, 7, '#14121c');
      R(2, 2, 5, 6, '#7a7e92'); R(3, 1, 3, 1, '#b8a0ff');
      R(4, 3, 1, 4, '#242030');
      break;
    case 'star':
      R(4, 0, 1, 9, '#ffe27a'); R(0, 4, 9, 1, '#ffe27a');
      R(3, 2, 3, 5, '#ffc848'); R(2, 3, 5, 3, '#ffc848');
      R(4, 3, 1, 2, '#fff8d4');
      break;
    case 'starOff':
      R(4, 1, 1, 7, '#5c5864'); R(1, 4, 7, 1, '#5c5864');
      R(3, 3, 3, 3, '#44404c');
      break;
    case 'door':
      R(1, 0, 7, 9, '#16110c');
      R(2, 1, 5, 7, '#7a542e'); R(3, 2, 3, 6, '#ffd27a');
      R(4, 3, 1, 4, '#fff6cc');
      break;
    case 'leaf':
      R(2, 1, 5, 6, '#122416'); R(3, 2, 3, 4, '#78e898');
      R(4, 1, 2, 2, '#c8ffd8'); R(4, 6, 1, 2, '#3c7a4c');
      break;
    case 'blade':
    case 'atk':
      R(4, 0, 1, 6, '#e8eef8'); R(3, 1, 1, 4, '#9aa6b8');
      R(2, 6, 5, 1, '#d8a248'); R(4, 7, 1, 2, '#b83228');
      break;
    case 'talk':
      R(1, 1, 7, 6, '#14121a'); R(2, 2, 5, 4, '#f2e8d6');
      R(3, 3, 1, 1, '#262028'); R(5, 3, 1, 1, '#262028');
      R(2, 7, 2, 1, '#f2e8d6');
      break;
    case 'blood':
      // Crimson blood-blade drop emblem (血刃)
      R(4, 0, 1, 2, '#1c080a'); R(3, 1, 3, 3, '#1c080a'); R(2, 3, 5, 5, '#1c080a'); R(3, 8, 3, 1, '#1c080a');
      R(4, 1, 1, 2, '#ff6a60'); R(3, 3, 3, 4, '#e6322c'); R(2, 4, 5, 3, '#d82824'); R(3, 7, 3, 1, '#a81c1a');
      R(4, 3, 1, 2, '#ffd6cc'); R(3, 4, 1, 1, '#fff0ec');
      break;
    case 'poise':
      // Golden shattered shield / heavy crest (破势)
      R(1, 0, 7, 6, '#1a1206'); R(2, 6, 5, 2, '#1a1206'); R(3, 8, 3, 1, '#1a1206');
      R(2, 1, 5, 5, '#e8a832'); R(3, 6, 3, 1, '#c88420'); R(4, 7, 1, 1, '#a06418');
      R(2, 1, 5, 1, '#fff0a8'); R(2, 2, 2, 3, '#ffd258');
      // Diagonal crack slash across shield
      R(6, 1, 1, 1, '#1a1206'); R(5, 2, 1, 2, '#fff8dc'); R(4, 4, 1, 1, '#fff8dc'); R(3, 5, 1, 1, '#1a1206');
      break;
    case 'shadow':
      // Indigo-violet willow dart / shuriken emblem (影镖)
      R(4, 0, 1, 9, '#121428'); R(0, 4, 9, 1, '#121428'); R(2, 2, 5, 5, '#121428');
      R(4, 1, 1, 7, '#a4b4ff'); R(1, 4, 7, 1, '#a4b4ff');
      R(3, 3, 3, 3, '#6e7ee8'); R(4, 4, 1, 1, '#ffffff');
      R(4, 1, 1, 2, '#eef2ff'); R(6, 4, 2, 1, '#eef2ff');
      break;
    case 'gale':
      // Jade-cyan soaring wing / wind crest (凌空)
      R(1, 1, 7, 7, '#0a201c');
      R(2, 1, 6, 2, '#76f0cc'); R(1, 3, 6, 2, '#48d4aa'); R(2, 5, 5, 2, '#2ca888');
      R(3, 1, 4, 1, '#e0fff6'); R(2, 3, 3, 1, '#b8ffee');
      R(1, 6, 3, 2, '#76f0cc');
      break;
    case 'meta':
      // Twin meta currency emblem: iron ingot left + jade herb right (残铁药引)
      R(0, 2, 5, 6, '#14141c'); R(1, 4, 3, 3, '#7a869c'); R(1, 3, 3, 1, '#cfd8ec'); R(3, 4, 1, 2, '#ff9842');
      R(4, 1, 5, 7, '#0c2016'); R(5, 3, 3, 3, '#66e494'); R(6, 2, 2, 2, '#c8ffdc'); R(6, 6, 1, 2, '#2d7648');
      break;
    case 'boss':
      // Crimson horned boss emblem (首领)
      R(0, 0, 2, 3, '#1e0608'); R(7, 0, 2, 3, '#1e0608');
      R(1, 2, 7, 6, '#1e0608'); R(2, 7, 5, 2, '#1e0608');
      R(1, 1, 1, 2, '#ffd066'); R(7, 1, 1, 2, '#ffd066');
      R(2, 3, 5, 4, '#d82a24'); R(3, 7, 3, 1, '#a81e1a');
      R(3, 4, 1, 1, '#fff6cc'); R(5, 4, 1, 1, '#fff6cc');
      R(4, 6, 1, 1, '#1e0608');
      break;
    case 'grasp':
      // Hades-2-style jade meditation diamond seal (悟性玉印)
      R(3, 0, 3, 9, '#081812'); R(1, 2, 7, 5, '#081812'); R(0, 3, 9, 3, '#081812');
      R(4, 1, 1, 7, '#64e6a4'); R(2, 3, 5, 3, '#64e6a4'); R(3, 2, 3, 5, '#8ef8c0');
      R(4, 3, 1, 2, '#ffffff');
      break;
    case 'hp':
      R(1, 1, 3, 3, '#1a080c'); R(5, 1, 3, 3, '#1a080c'); R(0, 2, 9, 3, '#1a080c');
      R(1, 4, 7, 2, '#1a080c'); R(2, 6, 5, 2, '#1a080c'); R(3, 7, 3, 2, '#1a080c');
      R(1, 2, 3, 3, '#e84852'); R(5, 2, 3, 3, '#e84852'); R(2, 3, 5, 3, '#e84852');
      R(3, 6, 3, 1, '#e84852'); R(4, 7, 1, 1, '#e84852');
      R(2, 2, 1, 1, '#ffc4c8');
      break;
    case 'parry':
      R(2, 0, 5, 9, '#1a1408'); R(0, 2, 9, 5, '#1a1408');
      R(3, 1, 3, 1, '#ffe484'); R(3, 7, 3, 1, '#ffe484');
      R(1, 3, 1, 3, '#ffe484'); R(7, 3, 1, 3, '#ffe484');
      R(4, 2, 1, 5, '#fff8dc'); R(2, 4, 5, 1, '#fff8dc');
      break;
    case 'ult':
      R(1, 1, 7, 7, '#1a1206');
      R(2, 1, 5, 1, '#ffd258'); R(6, 2, 2, 5, '#ffd258'); R(2, 7, 5, 1, '#ffd258');
      R(5, 2, 1, 5, '#fff4b8'); R(3, 4, 3, 1, '#ff9838');
      break;
    case 'dash':
      R(0, 3, 6, 3, '#0a1824'); R(4, 1, 4, 7, '#0a1824');
      R(1, 4, 6, 1, '#82dcff'); R(5, 2, 1, 5, '#82dcff'); R(6, 3, 1, 3, '#d6f4ff'); R(7, 4, 1, 1, '#ffffff');
      break;
    case 'shield':
      R(1, 0, 7, 6, '#12161e'); R(2, 6, 5, 2, '#12161e'); R(3, 8, 3, 1, '#12161e');
      R(2, 1, 5, 5, '#7aa4d8'); R(3, 6, 3, 1, '#7aa4d8'); R(4, 7, 1, 1, '#7aa4d8');
      R(2, 1, 5, 1, '#cde6ff'); R(4, 2, 1, 4, '#ffe088');
      break;
    case 'lock':
      R(2, 0, 5, 4, '#0c0c10'); R(1, 3, 7, 6, '#0c0c10');
      R(3, 1, 3, 1, '#9ca4b4'); R(3, 2, 1, 2, '#9ca4b4'); R(5, 2, 1, 2, '#9ca4b4');
      R(2, 4, 5, 4, '#7a8090'); R(4, 5, 1, 2, '#1a1820');
      break;
    case 'bolt':
      R(4, 0, 3, 3, '#1a1406'); R(2, 2, 5, 4, '#1a1406'); R(3, 5, 3, 4, '#1a1406');
      R(5, 1, 1, 2, '#fff4a8'); R(3, 3, 4, 1, '#ffe058'); R(4, 4, 2, 2, '#ffc436'); R(3, 6, 2, 2, '#ffe058');
      break;
    case 'frost':
      R(4, 0, 1, 9, '#a4f4ff'); R(0, 4, 9, 1, '#a4f4ff');
      R(2, 2, 1, 1, '#68d4f4'); R(6, 2, 1, 1, '#68d4f4'); R(2, 6, 1, 1, '#68d4f4'); R(6, 6, 1, 1, '#68d4f4');
      R(3, 3, 3, 3, '#68d4f4'); R(4, 4, 1, 1, '#ffffff');
      break;
    case 'fire':
      R(3, 0, 3, 3, '#1c0c06'); R(1, 2, 7, 6, '#1c0c06'); R(2, 7, 5, 2, '#1c0c06');
      R(4, 1, 1, 2, '#ff8636'); R(2, 3, 5, 4, '#ff6828'); R(3, 4, 3, 4, '#ffc444'); R(4, 5, 1, 2, '#fff8c8');
      break;
    case 'dart':
      R(4, 0, 1, 9, '#d8ecff'); R(3, 2, 3, 2, '#ffffff'); R(3, 6, 3, 2, '#d85058');
      break;
    case 'crit':
      R(4, 0, 1, 9, '#ff8844'); R(0, 4, 9, 1, '#ff8844');
      R(3, 2, 3, 5, '#ffd058'); R(2, 3, 5, 3, '#ffd058'); R(4, 4, 1, 1, '#ffffff');
      break;
  }
}

// ---------------------------------------------------------------- Hades-2-style inline pixel-icon rich text & cost chips
/** Crisp 7×7 axis-aligned inline icons embedded right inside description text lines. */
const INLINE_MINI: Record<string, string[]> = {
  blade:  ['...#...', '...#...', '...#...', '...#...', '.#####.', '...#...', '..###..'],
  blood:  ['...#...', '..###..', '..###..', '.#####.', '.#####.', '..###..', '.......'],
  bone:   ['.#...#.', '..###..', '...#...', '...#...', '...#...', '..###..', '.#...#.'],
  dart:   ['...#...', '..###..', '...#...', '...#...', '..###..', '..#.#..', '..###..'],
  dash:   ['.......', '....#..', '######.', '#######', '######.', '....#..', '.......'],
  heart:  ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...', '.......'],
  draw:   ['#######', '...#...', '...#...', '...#...', '...#...', '..###..', '...#...'],
  qi:     ['.......', '.#####.', '.#ooo#.', '.#ooo#.', '.#ooo#.', '.#####.', '.......'],
  ingot:  ['.......', '.......', '.#####.', '#######', '#######', '.......', '.......'],
  up:     ['...#...', '..###..', '.#####.', '...#...', '...#...', '...#...', '.......'],
  stun:   ['.#...#.', '###.###', '.#...#.', '.......', '...#...', '..###..', '...#...'],
  moon:   ['.......', '#.....#', '##...##', '.#####.', '..###..', '.......', '.......'],
  // act-151: Hades 2 currencies, grasp, defense, elements, parry, crit
  herb:   ['...#...', '..###..', '###.###', '.#####.', '...#...', '...#...', '..###..'],
  iron:   ['.......', '..###..', '.#####.', '#######', '#######', '.......', '.......'],
  coin:   ['..###..', '.#####.', '##...##', '##...##', '##...##', '.#####.', '..###..'],
  grasp:  ['...#...', '..###..', '.##o##.', '###o###', '.##o##.', '..###..', '...#...'],
  shield: ['.#####.', '#######', '###o###', '###o###', '.#####.', '..###..', '...#...'],
  parry:  ['..###..', '.#.#.#.', '###o###', '.#.#.#.', '..###..', '.......', '.......'],
  bolt:   ['....##.', '...##..', '..####.', '...##..', '..##...', '.##....', '.......'],
  frost:  ['...#...', '.#.#.#.', '..###..', '###o###', '..###..', '.#.#.#.', '...#...'],
  fire:   ['...#...', '..###..', '.##o##.', '###o###', '#######', '.#####.', '..###..'],
  crit:   ['...#...', '...#...', '..###..', '###o###', '..###..', '...#...', '...#...'],
};

// act-237: Curated, act-232/act-234-synced keyword table.
// Inline 7x7 icons ONLY appear on the 4 hard currencies/resources (铜钱/残铁/药引/悟性);
// all other gameplay keywords use clean semantic color without icon clutter.
const KEYS: Array<[string, string | null, string]> = ([
  // 1. Currencies & meta resources (ONLY group with inline icons)
  ['铜钱', 'coin', '#ffe074'], ['残铁', 'iron', '#c4d2e8'], ['药引', 'herb', '#7cf0a8'], ['悟性', 'grasp', '#8ef8c0'],

  // 2. Four build archetypes & core mechanics (strictly aligned with ARCH_INFO palette)
  // 血刃 (#ff6e64)
  ['血刃', null, '#ff6e64'], ['血爆', null, '#ff6e64'], ['流血', null, '#ff6e64'], ['淌血', null, '#ff6e64'],
  ['失血', null, '#ff6e64'], ['嗜血', null, '#ff6e64'], ['饮血', null, '#ff6e64'], ['斩杀', null, '#ff6e64'],
  // 破势 (#ffd268)
  ['重削架势', null, '#ffd268'], ['削架势', null, '#ffd268'],
  ['重破架势', null, '#ffd268'], ['专破架势', null, '#ffd268'], ['巨额破势', null, '#ffd268'], ['重破势', null, '#ffd268'],
  ['识破', null, '#ffd268'], ['破势', null, '#ffd268'], ['破甲', null, '#ffd268'], ['破盾', null, '#ffd268'], ['架势', null, '#ffd268'],
  ['碎甲', null, '#ffd268'], ['趁虚', null, '#ffd268'], ['弹反', null, '#ffd268'], ['破招', null, '#ffd268'],
  ['内伤', null, '#ffd268'], ['重锋', null, '#ffd268'], ['断骨', null, '#ffd268'], ['崩劲', null, '#ffd268'],
  // 影脉 (#a4b4ff)
  ['影脉', null, '#a4b4ff'], ['点穴定身', null, '#a4b4ff'], ['点穴', null, '#a4b4ff'], ['截脉', null, '#a4b4ff'],
  ['暗影印', null, '#a4b4ff'], ['影印', null, '#a4b4ff'], ['影爆', null, '#a4b4ff'], ['大影刃', null, '#a4b4ff'],
  ['影刃', null, '#a4b4ff'], ['影针', null, '#a4b4ff'], ['霜镖', null, '#a4b4ff'], ['柳叶镖', null, '#a4b4ff'],
  ['飞镖', null, '#a4b4ff'], ['追影', null, '#a4b4ff'], ['回息', null, '#a4b4ff'], ['假身', null, '#a4b4ff'],
  ['受控', null, '#a4b4ff'], ['失衡', null, '#a4b4ff'], ['定身', null, '#a4b4ff'], ['残影', null, '#a4b4ff'],
  // 化劲 (#76e8c4)
  ['化劲', null, '#76e8c4'], ['护体真气盾', null, '#76e8c4'], ['真气盾', null, '#76e8c4'], ['护体', null, '#76e8c4'],
  ['借力', null, '#76e8c4'], ['乘风', null, '#76e8c4'], ['愈战', null, '#76e8c4'], ['完美闪避', null, '#76e8c4'],
  ['极限闪避', null, '#76e8c4'], ['疾闪', null, '#76e8c4'], ['闪避', null, '#76e8c4'], ['冲刺', null, '#76e8c4'],
  ['攻速', null, '#76e8c4'], ['移速', null, '#76e8c4'], ['提速', null, '#76e8c4'], ['连击', null, '#76e8c4'], ['浮空', null, '#76e8c4'],

  // 3. Survivability & combat resources
  ['疗伤', null, '#7ee89c'], ['回血', null, '#7ee89c'], ['回气', null, '#7ee89c'], ['回复', null, '#7ee89c'],
  ['气血上限', null, '#ff848c'], ['生命上限', null, '#ff848c'], ['气血', null, '#ff848c'], ['生命', null, '#ff848c'],
  ['霸体减伤', null, '#8ec4ff'], ['护酒免伤', null, '#8ec4ff'], ['护盾', null, '#8ec4ff'], ['减伤', null, '#8ec4ff'],
  ['免伤', null, '#8ec4ff'], ['霸体', null, '#8ec4ff'], ['无敌', null, '#8ec4ff'],
  ['回真气', null, '#8cf2e6'], ['半格气', null, '#8cf2e6'], ['一格气', null, '#8cf2e6'], ['真气', null, '#8cf2e6'],
  ['攒杀意', null, '#ffb858'], ['杀意', null, '#ffb858'], ['杀气', null, '#ffb858'], ['不见刀', null, '#ffb858'], ['绝技', null, '#ffb858'],

  // 4. Critical hits & weapon elements
  ['下刀必暴', null, '#ff9852'], ['下击必暴', null, '#ff9852'], ['全击必暴', null, '#ff9852'], ['必暴击', null, '#ff9852'],
  ['必暴', null, '#ff9852'], ['暴击', null, '#ff9852'], ['会心', null, '#ff9852'], ['爆发', null, '#ff9852'],
  ['听声一闪', null, '#ff9852'], ['二段一闪', null, '#ff9852'], ['一闪', null, '#ff9852'],
  ['天雷', null, '#ffe468'], ['惊雷', null, '#ffe468'], ['落雷', null, '#ffe468'], ['雷裂', null, '#ffe468'],
  ['雷枪', null, '#ffe468'], ['雷爆', null, '#ffe468'], ['雷震', null, '#ffe468'], ['雷柱', null, '#ffe468'], ['雷光', null, '#ffe468'],
  ['寒气', null, '#84ecff'], ['冻结', null, '#84ecff'], ['追霜', null, '#84ecff'], ['霜爆', null, '#84ecff'], ['寒影', null, '#84ecff'],
  ['火油', null, '#ff8c42'], ['灼烧', null, '#ff8c42'],

  // 5. Core moves, weapon arts, 16 exclusive manuals & upgrade nouns
  ['藏锋', null, '#f4d282'], ['见切', null, '#f4d282'], ['箭步斩', null, '#f4d282'], ['裂阵斩', null, '#f4d282'],
  ['穿风斩', null, '#f4d282'], ['回锋斩', null, '#f4d282'], ['劈山', null, '#f4d282'], ['连环刀', null, '#f4d282'],
  ['惊雷三斩', null, '#f4d282'], ['霜鳞六连', null, '#f4d282'], ['无锋两式', null, '#f4d282'], ['空中二段跳', null, '#f4d282'], ['二段跳', null, '#f4d282'],
  ['二段居合', null, '#f4d282'], ['地裂剑气', null, '#f4d282'], ['水墨震波', null, '#f4d282'], ['清弹幕', null, '#f4d282'],
  ['听声窗', null, '#f4d282'], ['气劲地裂波', null, '#f4d282'], ['断招', null, '#f4d282'],
  ['月牙刀芒', null, '#f4d282'], ['追步双绝', null, '#f4d282'], ['裂地劈山', null, '#f4d282'], ['升龙断云', null, '#f4d282'],
  ['八方雷旋', null, '#f4d282'], ['奔雷贯阵', null, '#f4d282'], ['穿心雷踹', null, '#f4d282'], ['陨星掠地', null, '#f4d282'],
  ['满天撒星', null, '#f4d282'], ['回旋霜镖', null, '#f4d282'], ['错身留影', null, '#f4d282'], ['寻声牵红', null, '#f4d282'],
  ['崩劲震岳', null, '#f4d282'], ['一闪连环', null, '#f4d282'], ['错身一闪', null, '#f4d282'], ['断岳气斩', null, '#f4d282'],
  ['秘传', null, '#f4d282'], ['刀谱', null, '#f4d282'], ['心法', null, '#f4d282'], ['常驻加护', null, '#f4d282'],
] as Array<[string, string | null, string]>).sort((a, b) => b[0].length - a[0].length);

const EN_KEYS: Array<[string, string | null, string]> = ([
  ['Coins', 'coin', '#ffe074'], ['Iron', 'iron', '#c4d2e8'], ['Herbs', 'herb', '#7cf0a8'], ['Herb', 'herb', '#7cf0a8'], ['Grasp', 'grasp', '#8ef8c0'],
  ['Blood Burst', null, '#ff6e64'], ['Bleed', null, '#ff6e64'], ['Execute', null, '#ff6e64'], ['Blood', null, '#ff6e64'],
  ['Poise', null, '#ffd268'], ['Armor Break', null, '#ffd268'], ['Parries', null, '#ffd268'], ['Parry', null, '#ffd268'], ['Guard Break', null, '#ffd268'],
  ['Shadow-Pulse', null, '#a4b4ff'], ['Shadow Mark', null, '#a4b4ff'], ['Acupoint', null, '#a4b4ff'], ['Willow Dart', null, '#a4b4ff'], ['Dart', null, '#a4b4ff'], ['Shadow', null, '#a4b4ff'],
  ['Fluidity', null, '#76e8c4'], ['Perfect Dodge', null, '#76e8c4'], ['Qi Shield', null, '#76e8c4'], ['Shield', null, '#8ec4ff'], ['Hyper-Armor', null, '#8ec4ff'],
  ['Max HP', null, '#ff848c'], ['HP', null, '#ff848c'], ['Heal', null, '#7ee89c'], ['Kill Intent', null, '#ffb858'], ['Qi', null, '#8cf2e6'],
  ['Crit', null, '#ff9852'], ['Flash', null, '#ff9852'], ['Lightning', null, '#ffe468'], ['Frost', null, '#84ecff'],
  ['Boon', null, '#f4d282'], ['Manual', null, '#f4d282'],
] as Array<[string, string | null, string]>).sort((a, b) => b[0].length - a[0].length);

// Tooltip action/outcome highlight table (named KEY_HINTS so i18n scanner recognizes lookup tokens).
// Warm gold (#ffd878) = key trigger/action; coral-crimson (#ff867c) = damage/burst/kill outcome; jade (#82f0be) = control/defense/resource outcome.
const KEY_HINTS: ReadonlyArray<readonly [string, string]> = ([
  // Key Triggers & Actions (warm gold)
  ['敌招命中前松手', '#ffd878'], ['擦身瞬间闪避', '#ffd878'], ['长按攻击键', '#ffd878'], ['长按攻击', '#ffd878'],
  ['护盾未破期间', '#ffd878'], ['最大气血比例', '#ffd878'], ['柳叶镖命中', '#ffd878'], ['飞镖打断', '#ffd878'],
  ['削空架势', '#ffd878'], ['追霜拔刀', '#ffd878'], ['挑离地面', '#ffd878'], ['迎敌松手', '#ffd878'],
  ['蓄力出招', '#ffd878'], ['蓄力起手', '#ffd878'], ['叠满四层', '#ffd878'], ['蓄满三格', '#ffd878'],
  ['普攻命中', '#ffd878'], ['出招期间', '#ffd878'], ['脚下亮红圈', '#ffd878'], ['完美闪避', '#ffd878'],
  ['低血量', '#ffd878'], ['叠满', '#ffd878'], ['重击', '#ffd878'], ['破甲', '#ffd878'], ['残血', '#ffd878'],
  ['识破', '#ffd878'], ['破势', '#ffd878'], ['藏锋', '#ffd878'], ['弹箭', '#ffd878'], ['松手', '#ffd878'],
  // Damage / Burst / Kill Outcomes (coral-crimson)
  ['持续损耗敌方气血', '#ff867c'], ['出刀伤害额外提升', '#ff867c'], ['高额爆发伤害', '#ff867c'],
  ['高额暗影伤害', '#ff867c'], ['自动引爆影爆', '#ff867c'], ['佩刀专属绝技', '#ff867c'],
  ['专属拔刀技', '#ff867c'], ['一次性引爆', '#ff867c'], ['一刀毙命', '#ff867c'],
  ['大幅增伤', '#ff867c'], ['高伤反击', '#ff867c'], ['额外扣血', '#ff867c'],
  ['赤金一闪', '#ff867c'], ['必定暴击', '#ff867c'], ['更易受重创', '#ff867c'], ['血爆', '#ff867c'],
  // Control / Defense / Resource Outcomes (jade-emerald)
  ['不会被敌方攻击打断硬直', '#82f0be'], ['吸收受到的伤害', '#82f0be'], ['半空持续追斩', '#82f0be'],
  ['破甲断招', '#82f0be'], ['架开攻击', '#82f0be'], ['重削架势', '#82f0be'], ['弹回飞箭', '#82f0be'],
  ['原地定身', '#82f0be'], ['打断其出招', '#82f0be'], ['打断其攻击', '#82f0be'], ['短暂失衡', '#82f0be'], ['踉跄露绽', '#82f0be'], ['短暂慢放', '#82f0be'],
  ['刷新冲刺', '#82f0be'], ['积攒杀意', '#82f0be'], ['无法反击', '#82f0be'], ['硬顶换招', '#82f0be'],
  ['蓄势重招', '#82f0be'], ['全场影针', '#82f0be'], ['易伤期', '#82f0be'], ['回真气', '#82f0be'],
  ['回锋斩', '#82f0be'], ['暗影印', '#82f0be'], ['杀意', '#82f0be'], ['回气', '#82f0be'],
] as Array<[string, string]>).sort((a, b) => b[0].length - a[0].length);

const EN_TIP_KEYS: ReadonlyArray<readonly [string, string]> = ([
  // Triggers & Actions (warm gold)
  ['Hold Attack', '#ffd878'], ['Perfect Dodge', '#ffd878'], ['Frost-Chase stance draw', '#ffd878'],
  ['Willow Dart', '#ffd878'], ['Interrupting', '#ffd878'], ['Emptying it', '#ffd878'],
  ['Max stacks', '#ffd878'], ['At 4 stacks', '#ffd878'], ['while intact', '#ffd878'],
  ['Parry', '#ffd878'], ['parries', '#ffd878'], ['Poise', '#ffd878'], ['Stance', '#ffd878'],
  ['low-HP', '#ffd878'], ['low HP', '#ffd878'], ['windup', '#ffd878'],
  // Damage / Burst / Kill Outcomes (coral-crimson)
  ['instant execution', '#ff867c'], ['heavy bonus damage', '#ff867c'], ['heavy shadow damage', '#ff867c'],
  ['heavy damage', '#ff867c'], ['Blood Burst', '#ff867c'], ['guaranteed-crit', '#ff867c'],
  ['weapon ultimate', '#ff867c'], ['boosts your blade damage', '#ff867c'], ['detonated all at once', '#ff867c'],
  ['bonus damage', '#ff867c'], ['extra damage', '#ff867c'], ['counter-slash', '#ff867c'],
  // Control / Defense / Resource Outcomes (jade-emerald)
  ['Absorbs incoming damage', '#82f0be'], ['Prevents stagger', '#82f0be'], ['increases damage taken', '#82f0be'],
  ['breaks their guard', '#82f0be'], ['deflect arrows', '#82f0be'], ['freezes them', '#82f0be'],
  ['brief slow-mo', '#82f0be'], ['refreshing Dash', '#82f0be'], ['cannot retaliate', '#82f0be'],
  ['cancels their attack', '#82f0be'], ['staggers them', '#82f0be'], ['Kill Intent', '#82f0be'],
  ['Shadow Marks', '#82f0be'], ['Qi', '#82f0be'],
] as Array<[string, string]>).sort((a, b) => b[0].length - a[0].length);

function tokenizeTooltip(raw: string): Array<{ text: string; col: string }> {
  const loc = localize(raw);
  const isEn = language === 'en';
  const tbl = isEn ? EN_TIP_KEYS : KEY_HINTS;
  const baseCol = '#e8dfd0';
  const numCol = '#fff4b8';
  const wordBoundary = (s: string, idx: number, len: number) => {
    const prev = idx > 0 ? s[idx - 1] : '';
    const next = idx + len < s.length ? s[idx + len] : '';
    return !/[A-Za-z]/.test(prev) && !/[A-Za-z]/.test(next);
  };
  const out: Array<{ text: string; col: string }> = [];
  const push = (text: string, col: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.col === col) last.text += text;
    else out.push({ text, col });
  };
  let i = 0;
  while (i < loc.length) {
    const rest = loc.slice(i);
    const k = isEn
      ? tbl.find(([w]) => rest.startsWith(w) && wordBoundary(loc, i, w.length))
      : tbl.find(([w]) => rest.startsWith(w));
    if (k) {
      push(k[0], k[1]);
      i += k[0].length;
      continue;
    }
    const n = rest.match(RICH_NUM);
    if (n && (i === 0 || !/[一二三四五六七八九十A-Za-z]/.test(loc[i - 1]))) {
      push(n[1], numCol);
      i += n[1].length;
      continue;
    }
    push(loc[i], baseCol);
    i++;
  }
  return out;
}

const RICH_NUM = /^([+\-−]?[0-9]+(?:\.[0-9]+)?(?:%|秒|点|枚|倍|层|阶|格|米|次|s|m)?|[一二三四五六七八九十百半两]+(?:秒|点|成|枚|倍|层|阶|格|米|段|圈|刀|招)|珍品|绝品|凡品|高阶|三选一)/;

/** Restrained rich inline text: highlights curated keywords & numbers, renders carved lacquer inlay chips on inspectable glossary terms, and records hit rects. */
export function richLine(
  g: CanvasRenderingContext2D | null,
  line: string,
  x: number,
  y: number,
  px: number,
  base: string,
  numCol = '#ffffff',
  keys = true,
  showIcons = true,
  align: 'left' | 'center' | 'right' = 'left',
  opts?: RichLineOpts,
): number {
  line = localize(line);
  if (g && align !== 'left') {
    const measOpts: RichLineOpts | undefined = opts
      ? { showChips: opts.showChips, chipAllow: opts.chipAllow, chipped: opts.chipped ? new Set(opts.chipped) : undefined, maxChips: opts.maxChips }
      : undefined;
    const w = richLine(null, line, 0, 0, px, base, numCol, keys, showIcons, 'left', measOpts);
    const ox = align === 'center' ? x - w / 2 : x - w;
    return richLine(g, line, ox, y, px, base, numCol, keys, showIcons, 'left', opts);
  }
  const isEn = language === 'en';
  const showChips = opts?.showChips !== false;
  const activeTermId = opts?.activeTermId ?? null;
  const chipAllow = showChips ? (opts?.chipAllow ?? pickChipTerms([line], isEn, opts?.maxChips ?? 2)) : null;
  const usedChips = g ? (opts?.chipped ?? new Set<TermId>()) : new Set<TermId>(opts?.chipped);
  const wordBoundary = (s: string, idx: number, len: number) => {
    const prev = idx > 0 ? s[idx - 1] : '';
    const next = idx + len < s.length ? s[idx + len] : '';
    return !/[A-Za-z]/.test(prev) && !/[A-Za-z]/.test(next);
  };
  let i = 0, cx = x, plain = '';
  const flush = () => {
    if (!plain) return;
    if (g) bodyText(g, plain, cx, y, px, base, 'left', '#08060c');
    cx += bodyW(plain, px);
    plain = '';
  };
  while (i < line.length) {
    const rest = line.slice(i);
    const k = !keys ? undefined : isEn
      ? EN_KEYS.find(([w]) => rest.startsWith(w) && wordBoundary(line, i, w.length))
      : KEYS.find(([w]) => rest.startsWith(w));
    if (k) {
      flush();
      const rawTid = showChips ? termIdForWord(k[0], isEn) : null;
      const tid = rawTid && chipAllow?.has(rawTid) && !usedChips.has(rawTid) ? rawTid : null;
      const wordW = bodyW(k[0], px);
      if (tid) {
        usedChips.add(tid);
        // Classy carved dark-lacquer inlay chip + micro top-right antique diamond pip (zero cheap web underline!)
        const padX = Math.max(2, Math.round(px * 0.18));
        const gapX = Math.max(2, Math.round(px * 0.10));
        const bw = Math.max(1, Math.round(px / 18));
        const pip = Math.max(2, Math.round(px * 0.13));
        const chipX = Math.round(cx + gapX);
        const chipY = Math.round(y - px * 0.14);
        const chipW = Math.ceil(wordW) + padX * 2 + Math.round(pip * 0.6);
        const chipH = Math.round(px * 1.18);
        const isAct = activeTermId === tid;
        if (g) {
          g.fillStyle = hexRgba(k[2], isAct ? 0.30 : 0.13);
          g.fillRect(chipX, chipY, chipW, chipH);
          g.fillStyle = hexRgba(k[2], isAct ? 0.92 : 0.38);
          g.fillRect(chipX, chipY, chipW, bw);
          g.fillRect(chipX, chipY + chipH - bw, chipW, bw);
          g.fillRect(chipX, chipY, bw, chipH);
          g.fillRect(chipX + chipW - bw, chipY, bw, chipH);
          // Micro top-right diamond spark inside the chip corner
          const dx = chipX + chipW - bw - Math.max(2, Math.round(pip * 0.85));
          const dy = chipY + bw + Math.max(2, Math.round(pip * 0.85));
          const dr = Math.max(1, Math.round(pip * 0.55));
          g.fillStyle = isAct ? '#fff8df' : k[2];
          for (let oy = -dr; oy <= dr; oy++) {
            const sp = dr - Math.abs(oy);
            g.fillRect(dx - sp, dy + oy, sp * 2 + 1, 1);
          }
          bodyText(g, k[0], chipX + padX, y, px, isAct ? '#fffef4' : k[2], 'left', '#08060c');
          opts?.hits?.push({ termId: tid, x: chipX, y: chipY, w: chipW, h: chipH });
        }
        cx = chipX + chipW + gapX;
        i += k[0].length;
        continue;
      }
      if (showIcons && k[1] && INLINE_MINI[k[1]]) {
        const c = Math.max(1, Math.round(px / 8.2)), iw = 7 * c;
        if (g) drawPixIcon(g, INLINE_MINI[k[1]], Math.round(cx + 1), Math.round(y + (px * 0.94 - iw) / 2), c, { main: k[2], acc: '#ffffff' });
        cx += iw + Math.round(px * 0.22);
      }
      if (g) bodyText(g, k[0], cx, y, px, k[2], 'left', '#08060c');
      cx += wordW;
      i += k[0].length;
      continue;
    }
    const n = rest.match(RICH_NUM);
    if (n && (i === 0 || !/[一二三四五六七八九十A-Za-z]/.test(line[i - 1]))) {
      flush();
      if (g) bodyText(g, n[1], cx, y, px, numCol, 'left', '#08060c');
      cx += bodyW(n[1], px);
      i += n[1].length;
      continue;
    }
    plain += line[i];
    i++;
  }
  flush();
  return cx - x;
}

/** Measure / draw Hades-2-style `[Icon] have/need` (red numerator when short) or `[Icon] need` chip. Returns width in device px. */
export function drawCostChip(
  g: CanvasRenderingContext2D | null,
  cur: 'iron' | 'herb' | 'coin' | 'grasp',
  amount: number,
  have: number | undefined,
  x: number,
  midY: number,
  scale: number,
  dpr: number,
): number {
  const tH = PIX_H * scale;
  const icoSz = Math.round(tH * 1.04);
  const gap = Math.round(4 * dpr);
  const short = have != null && have < amount;
  const okCol = cur === 'herb' ? '#9efcc4' : cur === 'grasp' ? '#9cf8c8' : '#ffe278';
  if (short && have != null) {
    const a = String(have), b = `/${amount}`;
    const wA = pixW(a) * scale, wB = pixW(b) * scale;
    if (g) {
      drawMiniIcon(g, cur, x + icoSz / 2, midY, icoSz);
      const ty = Math.round(midY - tH / 2);
      drawPix(g, a, x + icoSz + gap, ty, { scale, color: '#ff7a6c', outline: '#08060c', align: 'left' });
      drawPix(g, b, x + icoSz + gap + wA, ty, { scale, color: '#c4b8b0', outline: '#08060c', align: 'left' });
    }
    return icoSz + gap + wA + wB;
  }
  const s = String(amount);
  const wS = pixW(s) * scale;
  if (g) {
    drawMiniIcon(g, cur, x + icoSz / 2, midY, icoSz);
    drawPix(g, s, x + icoSz + gap, Math.round(midY - tH / 2), { scale, color: okCol, outline: '#08060c', align: 'left' });
  }
  return icoSz + gap + wS;
}

/** Paint a hard-stepped pixel iron/lacquer plaque (zero smooth gradients, strictly axis-aligned). */
export function drawPixelPlaque(
  g: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  p: number,
  o: { bg?: string; hi?: string; border?: string; inner?: string; accent?: string; rivets?: boolean; accentBar?: string; active?: boolean } = {},
) {
  const X = Math.round(x), Y = Math.round(y), W = Math.round(w), H = Math.round(h), u = Math.max(1, Math.round(p));
  const sk = SKIN.id;
  const act = !!o.active;
  const outer = o.border ?? (sk === 'lacquer' ? '#0d0507' : sk === 'bamboo' ? '#22150a' : '#0a080d');
  const inner = o.inner ?? (sk === 'lacquer' ? (act ? '#ffdc78' : '#d8a238') : sk === 'bamboo' ? (act ? '#f2d98c' : '#c8ab68') : (act ? '#f0be64' : '#8c7248'));
  const bg = o.bg ?? (sk === 'lacquer' ? (act ? '#3a1214' : '#1b0b0e') : sk === 'bamboo' ? (act ? '#523d20' : '#382a16') : (act ? '#2c2116' : '#15121b'));
  const hi = o.hi ?? (sk === 'lacquer' ? (act ? '#741e1a' : '#4e1618') : sk === 'bamboo' ? (act ? '#7c5f32' : '#5e4726') : (act ? '#4a3620' : '#252030'));
  const rivetDefault = sk === 'lacquer' ? '#d8342a' : sk === 'bamboo' ? '#c23026' : '#d29e4c';
  // outer silhouette with 1-step notched corners
  g.fillStyle = outer;
  g.fillRect(X + u, Y, W - 2 * u, H);
  g.fillRect(X, Y + u, W, H - 2 * u);
  // metal / gold / bamboo inner rim
  g.fillStyle = inner;
  g.fillRect(X + u * 2, Y + u, W - 4 * u, H - 2 * u);
  g.fillRect(X + u, Y + u * 2, W - 2 * u, H - 4 * u);
  // core body
  g.fillStyle = bg;
  g.fillRect(X + u * 2, Y + u * 2, W - 4 * u, H - 4 * u);
  // Bamboo skin: crisp vertical bamboo-slat seam texture + hemp cord top/bottom binding strips
  if (sk === 'bamboo' && W > u * 10 && H > u * 6) {
    const slatStep = Math.max(u * 6, Math.round(14 * (u / 2)));
    g.fillStyle = act ? '#433118' : '#2c2010';
    for (let sx = X + u * 2 + slatStep; sx < X + W - u * 3; sx += slatStep) {
      g.fillRect(sx, Y + u * 2, u, H - u * 4);
    }
    g.fillStyle = '#24160a';
    g.fillRect(X + u * 2, Y + u * 3, W - 4 * u, u);
    g.fillRect(X + u * 2, Y + H - u * 4, W - 4 * u, u);
  }
  // crisp top highlight band (1 unit)
  if (H > u * 7) {
    g.fillStyle = hi;
    g.fillRect(X + u * 2, Y + u * 2, W - 4 * u, u);
    if (sk === 'lacquer') {
      g.fillStyle = '#a4241c';
      g.fillRect(X + u * 2, Y + H - u * 3, W - 4 * u, u);
    }
  }
  // optional left vertical accent stripe
  if (o.accentBar) {
    g.fillStyle = o.accentBar;
    g.fillRect(X + u * 2, Y + u * 2, u * 2, H - 4 * u);
  }
  // optional 4 corner rivets / lacquer seals
  if (o.rivets && W > u * 12 && H > u * 10) {
    g.fillStyle = sk === 'iron' ? (o.accent ?? rivetDefault) : rivetDefault;
    for (const [rx, ry] of [
      [X + u * 3, Y + u * 3],
      [X + W - u * 4, Y + u * 3],
      [X + u * 3, Y + H - u * 4],
      [X + W - u * 4, Y + H - u * 4],
    ]) g.fillRect(rx, ry, u, u);
  }
}

/** act-176: Universal high-contrast ivory-white + dark-outline 4-corner L-brackets for hover/focus (never collides with green/gold/purple themes!). */
export function drawFocusBrackets(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: number) {
  const X = Math.round(x), Y = Math.round(y), W = Math.round(w), H = Math.round(h);
  const u = Math.max(1, Math.round(p));
  const len = Math.max(u * 4, Math.min(Math.round(Math.min(W, H) * 0.28), u * 7));
  const drawL = (cx: number, cy: number, sx: number, sy: number, pad: number, col: string) => {
    g.fillStyle = col;
    const t = u + pad * 2;
    const L = len + pad * 2;
    const hx = sx > 0 ? cx - pad : cx - L + pad;
    const hy = sy > 0 ? cy - pad : cy - t + pad;
    const vx = sx > 0 ? cx - pad : cx - t + pad;
    const vy = sy > 0 ? cy - pad : cy - L + pad;
    g.fillRect(hx, hy, L, t);
    g.fillRect(vx, vy, t, L);
  };
  const corners: Array<[number, number, number, number]> = [
    [X, Y, 1, 1], [X + W, Y, -1, 1], [X, Y + H, 1, -1], [X + W, Y + H, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) drawL(cx, cy, sx, sy, Math.max(1, Math.round(u * 0.6)), '#08060c');
  for (const [cx, cy, sx, sy] of corners) drawL(cx, cy, sx, sy, 0, '#fffef2');
}

/** Paint either a gamepad button glyph or a crisp keyboard keycap for an action, returning drawn width in device px. */
export function drawActionBadge(g: CanvasRenderingContext2D, kind: 'attack' | 'interact' | 'alt' | 'tab' | 'esc', x: number, cy: number, targetH: number): number {
  const dev = PAD.device;
  if (dev === 'touch') return 0;
  if (dev === 'pad') {
    const idx = kind === 'interact' ? BIND.pad.interact[0] : kind === 'attack' ? BIND.pad.attack[0] : kind === 'alt' ? 3 : kind === 'tab' ? 4 : 1;
    const gs = Math.max(1, Math.round(targetH / GLYPH_H));
    const aw = glyphArt(idx).w * gs;
    paintGlyph(g, idx, Math.round(x), Math.round(cy - (GLYPH_H * gs) / 2), gs);
    return aw;
  }
  const label = kind === 'interact' ? actKey('interact') : kind === 'attack' ? actKey('attack') : kind === 'alt' ? 'Q' : kind === 'tab' ? 'TAB' : 'ESC';
  const ks = Math.max(1, Math.round(targetH / KEYCAP_H));
  const res = paintKeyCap(g, label, Math.round(x), Math.round(cy - (KEYCAP_H * ks) / 2), ks, kind === 'attack' || kind === 'interact');
  return res.w;
}

export function measureActionBadge(kind: 'attack' | 'interact' | 'alt' | 'tab' | 'esc', targetH: number): number {
  const dev = PAD.device;
  if (dev === 'touch') return 0;
  if (dev === 'pad') {
    const idx = kind === 'interact' ? BIND.pad.interact[0] : kind === 'attack' ? BIND.pad.attack[0] : kind === 'alt' ? 3 : kind === 'tab' ? 4 : 1;
    const gs = Math.max(1, Math.round(targetH / GLYPH_H));
    return glyphArt(idx).w * gs;
  }
  const label = kind === 'interact' ? actKey('interact') : kind === 'attack' ? actKey('attack') : kind === 'alt' ? 'Q' : kind === 'tab' ? 'TAB' : 'ESC';
  const ks = Math.max(1, Math.round(targetH / KEYCAP_H));
  return keyCapWidth(label) * ks;
}

interface PlateSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  canvas: HTMLCanvasElement | null;
  tex: THREE.CanvasTexture | null;
  key: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
  termHits?: TermHit[];
}

export interface TagSpec {
  x: number;
  y: number;
  text: string;
  sub?: string;
  color?: string;
  accent?: string;
  icon?: MiniIcon;
  /** Hades-2 door reward mode: large high-contrast framed emblem medallion + crisp two-line reward & utility readout */
  emblem?: boolean;
  /** act-214: sleek frameless feathered sumi-ink + antique-gold hairline exit signpost (replaces heavy neon rectangle) */
  frameless?: boolean;
  price?: number;
  poor?: boolean;
  scale?: number;
  align?: 'center' | 'left';
  minX?: number;
  minY?: number;
  maxY?: number;
  visible?: boolean;
  order?: number;
  /** render in L.underText (after 3D world, cleanly underneath 3D HUD HP bar / buttons) */
  underUi?: boolean;
}

export interface InteractSpec {
  x: number;
  y: number;
  title: string;
  sub?: string;
  action?: string;
  color?: string;
  accent?: string;
  icon?: MiniIcon;
  price?: number;
  poor?: boolean;
  disabled?: boolean;
  showKey?: boolean;
  minY?: number;
  visible?: boolean;
  order?: number;
  /** render in L.underText (after 3D world, cleanly underneath 3D HUD HP bar / buttons) */
  underUi?: boolean;
}

export interface HeaderSpec {
  x: number;
  y: number;
  title: string;
  sub?: string;
  color?: string;
  accent?: string;
  align?: 'center' | 'left';
  seal?: string;
  boxed?: boolean;
  visible?: boolean;
}

export interface ConsoleTopBarSpec {
  title: string;
  backLabel?: string;
  backHot?: boolean;
  tabs?: Array<{ id: string; label: string; badge?: boolean }>;
  activeTab?: number;
  grasp?: {
    used: number;
    cap: number;
    nextCost: number | null;
    have?: number;
    canExpand: boolean;
    btnHot?: boolean;
  };
  wallet?: { coins?: number; iron?: number; herb?: number; focus?: 'coins' | 'iron' | 'herb' };
  visible?: boolean;
}

export interface WalletSpec {
  x: number;
  y: number;
  coins?: number;
  iron?: number;
  herb?: number;
  focus?: 'coins' | 'iron' | 'herb';
  visible?: boolean;
}

export interface DetailSpec {
  x: number;
  y: number;
  w: number;
  title: string;
  badge?: string;
  badgeCol?: string;
  stars?: number;
  starsMax?: number;
  line1: string;
  line2?: string;
  action?: string;
  actionHot?: boolean;
  accent?: string;
  activeTermId?: TermId | null;
  visible?: boolean;
}

export interface WorkbenchStatRow {
  label: string;
  before: string;
  after?: string;
  highlight?: boolean;
  icon?: MiniIcon;
}

export interface WorkbenchCost {
  cur: 'iron' | 'herb' | 'coin' | 'grasp';
  amount: number;
  have?: number;
}

export interface WorkbenchSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  activeTermId?: TermId | null;
  theme: 'forge' | 'medic';
  layoutStyle?: 'altar' | 'weapon' | 'forge';
  iconKey?: string;
  title: string;
  sub?: string;
  trait?: string;
  graspCost?: number;
  lv: number;
  maxLv: number;
  stats: WorkbenchStatRow[];
  note?: string;
  btnLabel: string;
  btnCost?: WorkbenchCost;
  btnEnabled: boolean;
  btnHot?: boolean;
  subBtnLabel?: string;
  subBtnCost?: WorkbenchCost;
  subBtnEnabled?: boolean;
  subBtnHot?: boolean;
  accent?: string;
  visible?: boolean;
}

export interface GraspBarSpec {
  x: number;
  y: number;
  used: number;
  cap: number;
  nextCost: number | null;
  have?: number;
  canExpand: boolean;
  btnHot?: boolean;
  visible?: boolean;
}

export interface OilTrackSpec {
  oil: number;
  milestones: number[];
  x: number;
  y: number;
  btnHot?: boolean;
  visible?: boolean;
}

export interface TabRect { id: string; x: number; y: number; w: number; h: number }

export class UiPlatePool {
  private slots = new Map<string, PlateSlot>();
  constructor(private L: UiLayer) {}

  private slot(key: string, order = 48, underUi = false): PlateSlot {
    const targetScene = underUi ? this.L.underText : this.L.text.scene;
    let s = this.slots.get(key);
    if (!s) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.renderOrder = order;
      mesh.visible = false;
      targetScene.add(mesh);
      s = { mesh, mat, canvas: null, tex: null, key: '', w: 1, h: 1, cx: 0, cy: 0 };
      this.slots.set(key, s);
    } else {
      if (s.mesh.parent !== targetScene) targetScene.add(s.mesh);
      if (s.mesh.renderOrder !== order) s.mesh.renderOrder = order;
    }
    return s;
  }

  /** Reuse ONE persistent 2D canvas per PlateSlot so hover/focus/currency redraws NEVER allocate orphan wx.createCanvas() IOSurfaces! */
  private acquireCanvas(s: PlateSlot, w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
    const W = Math.max(4, Math.ceil(w));
    const H = Math.max(4, Math.ceil(h));
    let c = s.canvas;
    if (!c) {
      c = s.canvas = markPersistentCanvas(makeCanvas(W, H) as HTMLCanvasElement);
    } else if (c.width !== W || c.height !== H) {
      if (s.tex) { s.tex.dispose(); s.tex = null; }
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    return { c, g };
  }

  private upload(s: PlateSlot, c: HTMLCanvasElement, dpr: number, linear = false) {
    const filt = linear ? THREE.LinearFilter : THREE.NearestFilter;
    if (!s.tex) {
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.magFilter = tex.minFilter = filt;
      s.tex = tex;
      s.mat.map = tex;
      s.mat.needsUpdate = true;
    } else {
      if (s.tex.magFilter !== filt) {
        s.tex.magFilter = s.tex.minFilter = filt;
      }
      s.tex.needsUpdate = true;
    }
    s.w = c.width / dpr;
    s.h = c.height / dpr;
  }

  private place(s: PlateSlot, cx: number, cy: number, visible: boolean, alpha = 1, clamp = true, minY = 6, maxY?: number, minXOverride?: number) {
    const L = this.L;
    let x = cx, y = cy;
    if (clamp) {
      const safe = uiSafeInsets(L.w, L.h);
      const lo = Math.max(6, minY, safe.top + 4) + s.h / 2;
      const hi = (maxY ?? (L.h - Math.max(8, safe.bottom + 4))) - s.h / 2;
      y = hi >= lo ? Math.min(hi, Math.max(lo, y)) : lo;
      const inCapsuleZone = safe.capsuleBottom > 0 && (y - s.h / 2) < safe.capsuleBottom;
      const minX = Math.max(8, safe.left + 6, minXOverride ?? 0) + s.w / 2;
      const maxX = L.w - Math.max(8, (inCapsuleZone ? safe.topRight : safe.right) + 6) - s.w / 2;
      x = maxX >= minX ? Math.min(maxX, Math.max(minX, x)) : (minX + maxX) * 0.5;
    }
    s.cx = x; s.cy = y;
    s.mesh.scale.set(s.w, s.h, 1);
    s.mesh.position.set(Math.round(x), -Math.round(y), 0);
    s.mat.opacity = alpha;
    s.mesh.visible = visible && alpha > 0.01 && !!s.tex;
  }

  /** Compact 1-line world-space pixel plaque (overhead NPC name, shop price tag, exit route board, occluded treasure marker). */
  setTag(key: string, spec: TagSpec) {
    const s = this.slot(key, spec.order ?? 46, !!spec.underUi);
    if (spec.visible === false || !spec.text) { s.mesh.visible = false; return; }
    const dpr = uiTexDpr(this.L, 260, 64);
    const kk = uiScale(this.L.w, this.L.h, 0.80, 2.8) * (spec.scale ?? 1);
    const title = localize(spec.text);
    const sub = spec.sub ? localize(spec.sub) : '';
    const hasPrice = (spec.price ?? 0) > 0;
    const pKey = `tag2|${SKIN.id}|${title}|${sub}|${spec.color ?? ''}|${spec.accent ?? ''}|${spec.icon ?? ''}|${spec.emblem ? 1 : 0}|${spec.frameless ? 1 : 0}|${spec.price ?? 0}|${spec.poor ? 1 : 0}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const u = Math.max(1, Math.round(1.5 * kk * dpr));
      const pScale = Math.max(1, Math.round(((spec.emblem ? 15.5 : 13.5) * kk * dpr) / PIX_H));
      const txtH = PIX_H * pScale;
      const subPx = Math.max(Math.round(11.5 * dpr), Math.round((spec.emblem ? 11.8 : 12) * kk * dpr));
      const rimCol = spec.poor ? '#9c362c' : (spec.accent ?? '#d4a652');
      if (spec.emblem && spec.frameless && spec.icon) {
        // act-214 / act-237: Frameless feathered sumi-ink wash + crisp antique-gold hairline & pure-color richLine subtitle
        const icoBox = Math.round(24 * kk * dpr);
        const icoSz = Math.round(icoBox * 0.84);
        const wingX = Math.round(24 * kk * dpr);
        const padY = Math.round(7 * kk * dpr);
        const gap = Math.round(7 * kk * dpr);
        const tw = pixW(title) * pScale;
        const sw = sub ? Math.ceil(richLine(null, sub, 0, 0, subPx, '#dfd4be', '#fff4b8', true, false, 'left', { showChips: false })) : 0;
        const lineGap = Math.round(5 * kk * dpr);
        const topW = icoBox + gap + tw;
        const innerW = Math.max(topW, sw);
        const W = Math.round(innerW + wingX * 2);
        const H = Math.round(Math.max(icoBox, txtH) + (sub ? lineGap + subPx : 0) + padY * 2 + Math.round(4 * kk * dpr));
        const { c, g } = this.acquireCanvas(s, Math.max(12, W), Math.max(12, H));
        // Soft feathered sumi-ink plateau (highest opacity behind text, dissolving smoothly into the world)
        g.save();
        const hg = g.createLinearGradient(0, 0, c.width, 0);
        hg.addColorStop(0, 'rgba(6, 5, 10, 0)');
        hg.addColorStop(0.14, 'rgba(6, 5, 10, 0.72)');
        hg.addColorStop(0.24, 'rgba(6, 5, 10, 0.90)');
        hg.addColorStop(0.76, 'rgba(6, 5, 10, 0.90)');
        hg.addColorStop(0.86, 'rgba(6, 5, 10, 0.72)');
        hg.addColorStop(1, 'rgba(6, 5, 10, 0)');
        g.fillStyle = hg;
        g.fillRect(0, 0, c.width, c.height);
        const vg = g.createLinearGradient(0, 0, 0, c.height);
        vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vg.addColorStop(0.18, 'rgba(0, 0, 0, 1)');
        vg.addColorStop(0.82, 'rgba(0, 0, 0, 1)');
        vg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = vg;
        g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'source-over';
        g.restore();
        const rowH = Math.max(icoBox, txtH);
        const topY = padY;
        const startX = Math.round((c.width - topW) / 2);
        // Subtle dark circular emblem halo + crisp pixel icon (no neon square frame)
        const icx = startX + icoBox / 2, icy = topY + rowH / 2;
        g.save();
        g.beginPath();
        g.arc(icx, icy, icoBox * 0.52, 0, Math.PI * 2);
        g.fillStyle = 'rgba(14, 12, 18, 0.92)';
        g.fill();
        g.strokeStyle = rimCol;
        g.lineWidth = Math.max(1.2, 1.15 * dpr);
        g.stroke();
        g.restore();
        drawMiniIcon(g, spec.icon, icx, icy, icoSz);
        drawPix(g, title, startX + icoBox + gap, Math.round(icy - txtH / 2), { scale: pScale, color: spec.color ?? '#fff4d4', outline: '#07050b', align: 'left' });
        // Thin antique-gold hairline + center diamond right beneath the title row
        const ruleY = Math.round(topY + rowH + Math.max(2, Math.round(2.5 * kk * dpr)));
        const lg = g.createLinearGradient(wingX * 0.5, 0, c.width - wingX * 0.5, 0);
        lg.addColorStop(0, 'rgba(218, 178, 96, 0)');
        lg.addColorStop(0.22, 'rgba(218, 178, 96, 0.72)');
        lg.addColorStop(0.5, 'rgba(255, 230, 152, 0.92)');
        lg.addColorStop(0.78, 'rgba(218, 178, 96, 0.72)');
        lg.addColorStop(1, 'rgba(218, 178, 96, 0)');
        g.fillStyle = lg;
        g.fillRect(Math.round(wingX * 0.5), ruleY, Math.round(c.width - wingX), Math.max(1, Math.round(1.1 * dpr)));
        const dr = Math.max(2, Math.round(2.4 * dpr)), dcx = Math.round(c.width / 2);
        g.save();
        g.beginPath();
        g.moveTo(dcx, ruleY - dr); g.lineTo(dcx + dr * 1.2, ruleY + 0.5); g.lineTo(dcx, ruleY + dr + 1); g.lineTo(dcx - dr * 1.2, ruleY + 0.5);
        g.closePath();
        g.fillStyle = '#f6d686'; g.fill();
        g.restore();
        if (sub) {
          richLine(g, sub, Math.round(c.width / 2), ruleY + Math.round(3.5 * kk * dpr), subPx, '#dfd4be', '#fff4b8', true, false, 'center', { showChips: false });
        }
        this.upload(s, c, dpr, true);
      } else if (spec.emblem && spec.icon) {
        const medSz = Math.round(32 * kk * dpr);
        const icoSz = Math.round(medSz * 0.76);
        const padX = Math.round(9 * kk * dpr), padY = Math.round(5 * kk * dpr), gap = Math.round(8 * kk * dpr);
        const tw = pixW(title) * pScale;
        const sw = sub ? Math.ceil(bodyW(sub, subPx)) : 0;
        const textW = Math.max(tw, sw);
        const lineGap = Math.round(3 * kk * dpr);
        const textH = sub ? txtH + lineGap + subPx : txtH;
        const W = padX * 2 + u * 2 + medSz + gap + textW + u * 2;
        const H = Math.max(medSz, textH) + padY * 2 + u * 2;
        const { c, g } = this.acquireCanvas(s, Math.max(8, W), Math.max(8, H));
        drawPixelPlaque(g, 0, 0, c.width, c.height, u, {
          inner: rimCol, accentBar: rimCol,
        });
        const midY = c.height / 2;
        const mx = padX + u * 3;
        const my = Math.round(midY - medSz / 2);
        g.fillStyle = '#08060c'; g.fillRect(mx - u, my - u, medSz + u * 2, medSz + u * 2);
        g.fillStyle = rimCol; g.fillRect(mx, my, medSz, medSz);
        g.fillStyle = '#1b1626'; g.fillRect(mx + u, my + u, medSz - u * 2, medSz - u * 2);
        drawMiniIcon(g, spec.icon, mx + medSz / 2, midY, icoSz);
        const tx = mx + medSz + gap;
        const ty = Math.round(midY - textH / 2);
        drawPix(g, title, tx, ty, { scale: pScale, color: spec.color ?? '#fff4d4', outline: '#08060c', align: 'left' });
        if (sub) {
          bodyText(g, sub, tx, ty + txtH + lineGap - Math.round(1 * dpr), subPx, '#dfd3be', 'left', '#08060c');
        }
        this.upload(s, c, dpr, BODY_FONT.current !== 'pixel' && !!sub);
      } else {
        const b = Math.max(1, Math.round(dpr));
        const icoSz = spec.icon ? Math.round(txtH * 0.90) : 0;
        const padX = Math.round(6 * kk * dpr), padY = Math.round(3.5 * kk * dpr), gap = Math.round(4.5 * kk * dpr);
        const tw = pixW(title) * pScale;
        const sw = sub ? Math.ceil(bodyW(sub, subPx)) : 0;
        const priceTxt = hasPrice ? `${spec.price}` : '';
        const coinSz = hasPrice ? Math.round(txtH * 0.85) : 0;
        const pw = hasPrice ? coinSz + Math.round(2.5 * kk * dpr) + pixW(priceTxt) * pScale : 0;
        let W = padX * 2 + b * 2 + tw;
        if (icoSz) W += icoSz + gap;
        if (sw) W += gap + Math.round(3 * kk * dpr) + sw;
        if (pw) W += gap + Math.round(3 * kk * dpr) + pw;
        const H = Math.max(txtH, subPx, icoSz) + padY * 2 + b * 2;
        const { c, g } = this.acquireCanvas(s, Math.max(8, W), Math.max(8, H));
        g.fillStyle = 'rgba(11, 9, 17, 0.82)';
        g.fillRect(b, b, c.width - b * 2, c.height - b * 2);
        g.fillStyle = rimCol;
        g.fillRect(b, 0, c.width - b * 2, b);
        g.fillRect(b, c.height - b, c.width - b * 2, b);
        g.fillRect(0, b, b, c.height - b * 2);
        g.fillRect(c.width - b, b, b, c.height - b * 2);
        let cx = padX + b;
        const midY = c.height / 2;
        if (spec.icon) {
          drawMiniIcon(g, spec.icon, cx + icoSz / 2, midY, icoSz);
          cx += icoSz + gap;
        }
        drawPix(g, title, cx, Math.round(midY - txtH / 2), { scale: pScale, color: spec.color ?? '#f4ecd8', outline: '#09070c', align: 'left' });
        cx += tw;
        if (sub) {
          cx += gap;
          g.fillStyle = '#5c5266';
          g.fillRect(Math.round(cx), Math.round(midY - txtH * 0.32), b, Math.round(txtH * 0.64));
          cx += Math.round(4 * kk * dpr);
          bodyText(g, sub, cx, Math.round(midY - subPx * 0.54), subPx, '#d4cab6', 'left', '#09070c');
          cx += sw;
        }
        if (hasPrice) {
          cx += gap;
          g.fillStyle = '#5c5266';
          g.fillRect(Math.round(cx), Math.round(midY - txtH * 0.32), b, Math.round(txtH * 0.64));
          cx += Math.round(4 * kk * dpr);
          drawMiniIcon(g, 'coin', cx + coinSz / 2, midY, coinSz);
          cx += coinSz + Math.round(2.5 * kk * dpr);
          drawPix(g, priceTxt, cx, Math.round(midY - txtH / 2), { scale: pScale, color: spec.poor ? '#ff7c6a' : '#ffd872', outline: '#09070c', align: 'left' });
        }
        this.upload(s, c, dpr, BODY_FONT.current !== 'pixel' && !!sub);
      }
    }
    const placeX = spec.align === 'left' ? spec.x + s.w / 2 : spec.x;
    this.place(s, placeX, spec.y, true, 1, true, spec.minY ?? 8, spec.maxY, spec.minX);
  }

  /** Highlighted interactive plaque for the nearest NPC / shop stall / campfire / garden / monument. */
  setInteract(key: string, spec: InteractSpec) {
    const s = this.slot(key, spec.order ?? 49);
    if (spec.visible === false || !spec.title) { s.mesh.visible = false; return; }
    const dpr = uiTexDpr(this.L, 320, 120);
    const kk = uiScale(this.L.w, this.L.h, 0.80, 2.8);
    const title = localize(spec.title);
    const sub = spec.sub ? localize(spec.sub) : '';
    const action = spec.action ? localize(spec.action) : '';
    const hasPrice = (spec.price ?? 0) > 0;
    const showKey = spec.showKey !== false && !spec.poor && !spec.disabled && PAD.device !== 'touch';
    const pKey = `int|${SKIN.id}|${title}|${sub}|${action}|${spec.color ?? ''}|${spec.accent ?? ''}|${spec.icon ?? ''}|${spec.price ?? 0}|${spec.poor ? 1 : 0}|${spec.disabled ? 1 : 0}|${showKey ? 1 : 0}|${PAD.device}|${PAD.family}|${actKey('interact')}|${BIND.pad.interact[0]}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const u = Math.max(1, Math.round(1.6 * kk * dpr));
      const tScale = Math.max(1, Math.round((16 * kk * dpr) / PIX_H));
      const tH = PIX_H * tScale;
      const subPx = Math.max(Math.round(13 * dpr), Math.round(13 * kk * dpr));
      const actScale = Math.max(1, Math.round((13.5 * kk * dpr) / PIX_H));
      const actH = PIX_H * actScale;
      const padX = Math.round(10 * kk * dpr), padY = Math.round(6 * kk * dpr), gap = Math.round(6 * kk * dpr);
      const icoSz = spec.icon ? Math.round(tH * 1.0) : 0;
      const tw = pixW(title) * tScale;
      const priceTxt = hasPrice ? `${spec.price}` : '';
      const coinSz = hasPrice ? Math.round(tH * 0.9) : 0;
      const priceW = hasPrice ? coinSz + Math.round(4 * kk * dpr) + pixW(priceTxt) * tScale + Math.round(8 * kk * dpr) : 0;
      const row1W = (icoSz ? icoSz + gap : 0) + tw + priceW;
      const row2W = sub ? Math.ceil(bodyW(sub, subPx)) : 0;
      const badgeH = Math.round(Math.max(actH * 1.15, 16 * kk * dpr));
      const keyW = showKey ? measureActionBadge('interact', badgeH) : 0;
      const actW = action ? (keyW ? keyW + Math.round(5 * kk * dpr) : 0) + pixW(action) * actScale : 0;
      const innerW = Math.max(row1W, row2W, actW, Math.round(108 * kk * dpr));
      const W = innerW + padX * 2 + u * 2;
      let H = padY * 2 + u * 2 + Math.max(tH, icoSz);
      if (sub) H += Math.round(6 * kk * dpr) + Math.ceil(subPx * 1.25);
      if (action) H += Math.round(8 * kk * dpr) + Math.max(actH, badgeH) + Math.round(4 * kk * dpr);
      const { c, g } = this.acquireCanvas(s, W, H);
      const rim = spec.poor ? '#c44032' : spec.disabled ? '#5c5a64' : (spec.accent ?? '#d8a64e');
      drawPixelPlaque(g, 0, 0, c.width, c.height, u, {
        inner: rim, accent: rim, rivets: true,
      });
      let cy = padY + u;
      let cx = padX + u;
      const r1H = Math.max(tH, icoSz);
      if (spec.icon) {
        drawMiniIcon(g, spec.icon, cx + icoSz / 2, cy + r1H / 2, icoSz);
        cx += icoSz + gap;
      }
      drawPix(g, title, cx, Math.round(cy + (r1H - tH) / 2), { scale: tScale, color: spec.disabled ? '#b0a8a0' : (spec.color ?? '#fff2cc'), outline: '#08060c', align: 'left' });
      if (hasPrice) {
        const pxEnd = c.width - padX - u;
        const pTxtW = pixW(priceTxt) * tScale;
        drawPix(g, priceTxt, pxEnd, Math.round(cy + (r1H - tH) / 2), { scale: tScale, color: spec.poor ? '#ff7c6a' : '#ffd872', outline: '#08060c', align: 'right' });
        drawMiniIcon(g, 'coin', pxEnd - pTxtW - Math.round(4 * kk * dpr) - coinSz / 2, cy + r1H / 2, coinSz);
      }
      cy += r1H;
      if (sub) {
        cy += Math.round(6 * kk * dpr);
        bodyText(g, sub, padX + u, cy, subPx, spec.poor ? '#ffaba0' : spec.disabled ? '#a49ea8' : '#e6dcc8', 'left', '#08060c');
        cy += Math.ceil(subPx * 1.25);
      }
      if (action) {
        cy += Math.round(5 * kk * dpr);
        g.fillStyle = '#383044';
        g.fillRect(padX + u, cy, c.width - (padX + u) * 2, Math.max(1, Math.round(kk * dpr)));
        cy += Math.round(5 * kk * dpr);
        const r3H = Math.max(actH, badgeH);
        const r3Mid = cy + r3H / 2;
        let ax = Math.round((c.width - actW) / 2);
        if (showKey && keyW > 0) {
          ax += drawActionBadge(g, 'interact', ax, r3Mid, badgeH) + Math.round(6 * kk * dpr);
        }
        const actCol = spec.poor ? '#ff8272' : spec.disabled ? '#9c96a0' : '#ffe290';
        drawPix(g, action, ax, Math.round(r3Mid - actH / 2), { scale: actScale, color: actCol, outline: '#08060c', align: 'left' });
      }
      this.upload(s, c, dpr, BODY_FONT.current !== 'pixel' && !!sub);
    }
    this.place(s, spec.x, spec.y, true, 1, true, spec.minY ?? 10);
  }

  /** Unboxed Ghost-of-Tsushima / Black-Myth-Wukong console header (or left-aligned manual title) with optional vermilion seal chop. */
  setHeader(key: string, spec: HeaderSpec) {
    const s = this.slot(key, 52);
    if (spec.visible === false || !spec.title) { s.mesh.visible = false; return; }
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const dpr = uiTexDpr(this.L, this.L.w * 0.65, 80);
    const title = localize(spec.title);
    const sub = spec.sub ? localize(spec.sub) : '';
    const align = spec.align ?? 'center';
    const seal = spec.seal ?? '';
    const pKey = `hdr6|${title}|${sub}|${align}|${seal}|${spec.boxed ? 1 : 0}|${spec.color ?? ''}|${spec.accent ?? ''}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const b = Math.max(1, Math.round(dpr));
      const tScale = Math.max(1, Math.round(((align === 'left' ? 36 : spec.boxed ? 22 : 36) * tk * dpr) / PIX_H));
      const tH = PIX_H * tScale;
      const subPx = Math.max(Math.round(14 * dpr), Math.round((align === 'left' ? 18.5 : 17.5) * tk * dpr));
      const spacedTitle = language === 'zh' && [...title].length <= 6 && !title.includes(' ') ? [...title].join('  ') : title;
      const tw = pixW(spacedTitle) * tScale;
      const sealSz = seal ? Math.max(Math.round(20 * dpr), Math.round(28 * tk * dpr)) : 0;
      const sealGap = seal ? Math.round(12 * kk * dpr) : 0;
      const wingW = align === 'center' && !spec.boxed ? Math.round(132 * kk * dpr) : 0;
      const wingGap = wingW ? Math.round(18 * kk * dpr) : 0;
      const sw = sub ? Math.ceil(bodyW(sub, subPx)) : 0;
      const row1W = tw + sealGap + sealSz + (wingW ? (wingW + wingGap) * 2 : 0);
      const padX = align === 'left' ? Math.round(4 * kk * dpr) : Math.round(16 * kk * dpr);
      const padY = Math.round(6 * kk * dpr);
      const W = Math.max(row1W, sw, Math.round(160 * kk * dpr)) + padX * 2;
      const H = padY * 2 + tH + (sub ? Math.round(8 * kk * dpr) + Math.ceil(subPx * 1.35) : 0);
      const { c, g } = this.acquireCanvas(s, W, H);
      if (spec.boxed) {
        drawPixelPlaque(g, 0, 0, c.width, c.height, Math.max(1, Math.round(1.6 * kk * dpr)), {
          inner: spec.accent, accent: spec.color ?? '#ffd888', rivets: false,
        });
      }
      const topY = padY;
      const titleBlockW = tw + sealGap + sealSz;
      const tx0 = align === 'left' ? padX : Math.round((c.width - titleBlockW) / 2);
      if (wingW > 0) {
        const lineY = Math.round(topY + tH * 0.54);
        g.fillStyle = 'rgba(208, 166, 94, 0.76)';
        g.fillRect(Math.max(4, tx0 - wingGap - wingW), lineY, wingW, b);
        g.fillRect(tx0 + titleBlockW + wingGap, lineY, wingW, b);
      }
      drawPix(g, spacedTitle, tx0, topY, { scale: tScale, color: spec.color ?? '#f6efe0', outline: '#07060a', align: 'left' });
      if (seal) {
        const sx = tx0 + tw + sealGap;
        const sy = Math.round(topY + (tH - sealSz) / 2);
        g.fillStyle = 'rgba(34, 10, 10, 0.92)';
        g.fillRect(sx, sy, sealSz, sealSz);
        g.fillStyle = '#cf3e30';
        g.fillRect(sx, sy, sealSz, b); g.fillRect(sx, sy + sealSz - b, sealSz, b);
        g.fillRect(sx, sy, b, sealSz); g.fillRect(sx + sealSz - b, sy, b, sealSz);
        const inP = Math.max(1, Math.round(2 * kk * dpr));
        g.fillStyle = 'rgba(232, 86, 70, 0.58)';
        g.fillRect(sx + inP, sy + inP, sealSz - inP * 2, b);
        g.fillRect(sx + inP, sy + sealSz - inP - b, sealSz - inP * 2, b);
        g.fillRect(sx + inP, sy + inP, b, sealSz - inP * 2);
        g.fillRect(sx + sealSz - inP - b, sy + inP, b, sealSz - inP * 2);
        const sPx = Math.max(Math.round(12.5 * dpr), Math.round(16 * tk * dpr));
        bodyText(g, localize(seal), Math.round(sx + sealSz / 2), Math.round(sy + (sealSz - sPx * 1.12) / 2), sPx, '#eb5c4c', 'center', '#160505');
      }
      if (sub) {
        const subY = topY + tH + Math.round(8 * kk * dpr);
        if (align === 'left') {
          bodyText(g, sub, padX, subY, subPx, '#d6ccb8', 'left', '#07060a');
        } else {
          bodyText(g, sub, c.width / 2, subY, subPx, '#dcd2c0', 'center', '#07060a');
        }
      }
      this.upload(s, c, dpr, true);
    }
    const placeX = align === 'left' ? spec.x + s.w / 2 : spec.x;
    this.place(s, placeX, spec.y, true, 1, true, 4);
  }

  /** Top-right unboxed console currency readout ([铁] 铁 42   [药] 药 28   [钱] 钱 135) — auto-dodges WeChat capsule via place()! */
  setWallet(key: string, spec: WalletSpec) {
    const s = this.slot(key, 52);
    if (spec.visible === false) { s.mesh.visible = false; return; }
    const items: Array<{ icon: MiniIcon; label: string; val: number; col: string; hot: boolean }> = [];
    if (spec.iron != null) items.push({ icon: 'iron', label: '铁', val: spec.iron, col: '#eae0d0', hot: spec.focus === 'iron' });
    if (spec.herb != null) items.push({ icon: 'herb', label: '药', val: spec.herb, col: '#d4f0dc', hot: spec.focus === 'herb' });
    if (spec.coins != null) items.push({ icon: 'coin', label: '钱', val: spec.coins, col: '#f8e09e', hot: spec.focus === 'coins' });
    if (!items.length) { s.mesh.visible = false; return; }
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const dpr = uiTexDpr(this.L, 320, 48);
    const pKey = `wal6|${items.map(i => `${i.icon}:${i.val}:${i.hot ? 1 : 0}`).join(',')}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const fpx = Math.max(Math.round(14.5 * dpr), Math.round(18.5 * tk * dpr));
      const icoSz = Math.max(Math.round(15 * dpr), Math.round(20 * tk * dpr));
      const padX = Math.round(8 * kk * dpr), padY = Math.round(5 * kk * dpr), segGap = Math.round(18 * kk * dpr), iGap = Math.round(6 * kk * dpr);
      const segs = items.map(it => {
        const txt = `${localize(it.label)} ${it.val}`;
        return { ...it, txt, w: icoSz + iGap + Math.ceil(bodyW(txt, fpx)) };
      });
      const totalW = segs.reduce((a, b, idx) => a + b.w + (idx ? segGap : 0), 0);
      const W = totalW + padX * 2;
      const H = Math.max(Math.ceil(fpx * 1.25), icoSz) + padY * 2;
      const { c, g } = this.acquireCanvas(s, W, H);
      let cx = padX;
      const midY = c.height / 2;
      segs.forEach(sg => {
        drawMiniIcon(g, sg.icon, cx + icoSz / 2, midY, icoSz);
        bodyText(g, sg.txt, cx + icoSz + iGap, Math.round(midY - fpx * 0.56), fpx, sg.hot ? '#fff8d8' : sg.col, 'left', '#07060a');
        cx += sg.w + segGap;
      });
      this.upload(s, c, dpr, true);
    }
    this.place(s, spec.x - s.w / 2, spec.y, true, 1, true, 4);
  }

  /** Unboxed typographic console tab bar (e.g. 总览 · 刀法 · 秘传, 名刀 · 铁炉) with vermilion-gold underline on active tab. */
  setTabs(key: string, tabs: Array<{ id: string; label: string; badge?: boolean }>, activeIdx: number, cx: number, cy: number): TabRect[] {
    const s = this.slot(key, 52);
    if (!tabs.length) { s.mesh.visible = false; return []; }
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const dpr = uiTexDpr(this.L, this.L.w * 0.7, 56);
    const pKey = `tabs6|${tabs.map(t => `${t.id}:${localize(t.label)}:${t.badge ? 1 : 0}`).join('|')}|${activeIdx}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    const b = Math.max(1, Math.round(dpr));
    const compactRow = tabs.length >= 4 && this.L.w < 960;
    const fpx = Math.max(Math.round(15 * dpr), Math.round((compactRow ? 17 : 21) * tk * dpr));
    const tabPadX = Math.round((compactRow ? 12 : 20) * kk * dpr);
    const dotSpace = Math.round((compactRow ? 18 : 30) * kk * dpr);
    const padY = Math.round(6 * kk * dpr);
    const minW = Math.round((tabs.length >= 4 ? (compactRow ? 68 : 92) : 98) * kk * dpr);
    const labels = tabs.map(tb => {
      const raw = localize(tb.label);
      return language === 'zh' && [...raw].length === 2 ? `${raw[0]} ${raw[1]}` : raw;
    });
    const widths = labels.map((lbl, idx) => Math.max(minW, Math.ceil(bodyW(lbl, fpx)) + tabPadX * 2 + (tabs[idx].badge ? Math.round(10 * kk * dpr) : 0)));
    const totalW = widths.reduce((a, w, idx) => a + w + (idx ? dotSpace : 0), 0);
    const H = Math.ceil(fpx * 1.25) + padY * 2 + Math.round(8 * kk * dpr);
    if (pKey !== s.key) {
      s.key = pKey;
      const { c, g } = this.acquireCanvas(s, totalW, H);
      let tx = 0;
      const midY = Math.round(H * 0.44);
      tabs.forEach((tb, i) => {
        const w = widths[i], on = i === activeIdx;
        if (i > 0) {
          const dx = Math.round(tx - dotSpace / 2);
          g.fillStyle = '#8a7c68';
          g.fillRect(dx - b, midY - b, b * 2, b * 2);
        }
        bodyText(g, labels[i], tx + w / 2, Math.round(midY - fpx * 0.56), fpx, on ? '#fff8e4' : '#a89f92', 'center', '#07060a');
        if (on) {
          const uw = Math.max(Math.round(44 * kk * dpr), Math.round(w * 0.72));
          const ux = Math.round(tx + (w - uw) / 2);
          const uy = H - Math.round(4 * kk * dpr);
          const uh = Math.max(2, Math.round(2.5 * kk * dpr));
          g.fillStyle = '#cf442e';
          g.fillRect(ux, uy, uw, uh);
          g.fillStyle = '#f6c262';
          g.fillRect(Math.round(ux + uw * 0.26), uy, Math.round(uw * 0.48), b);
        }
        if (tb.badge) {
          const bs = Math.max(4, Math.round(5.5 * kk * dpr));
          const bx = Math.round(tx + w / 2 + bodyW(labels[i], fpx) / 2 + 5 * kk * dpr);
          const by = Math.round(midY - fpx * 0.46);
          g.fillStyle = '#07060a'; g.fillRect(bx - b, by - b, bs + 2 * b, bs + 2 * b);
          g.fillStyle = '#ecc058'; g.fillRect(bx, by, bs, bs);
        }
        tx += w + dotSpace;
      });
      this.upload(s, c, dpr, true);
    }
    this.place(s, cx, cy, true, 1, true, 4);
    const left0 = s.cx - s.w / 2;
    const rects: TabRect[] = [];
    let rx = 0;
    tabs.forEach((tb, i) => {
      const wCss = widths[i] / dpr;
      rects.push({ id: tb.id, x: left0 + rx, y: s.cy - s.h / 2, w: wCss, h: s.h });
      rx += wCss + dotSpace / dpr;
    });
    return rects;
  }

  /** Full-width Console Top Bar (`[◄ 返回 / Esc / B] | 标题` + center Tabs/Grasp + right Currencies) — safe-area & WeChat capsule aware! */
  setConsoleTopBar(key: string, spec: ConsoleTopBarSpec): {
    barH: number;
    backRect: { x: number; y: number; w: number; h: number };
    tabRects: TabRect[];
    graspBtnRect: { x: number; y: number; w: number; h: number } | null;
  } {
    const s = this.slot(key, 53);
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const safe = uiSafeInsets(this.L.w, this.L.h);
    const barH = Math.round(Math.max(safe.compact ? 40 : 50 * kk, this.L.h * (safe.compact ? 0.102 : 0.078), safe.top + 30 * kk));
    if (spec.visible === false) {
      s.mesh.visible = false;
      return { barH, backRect: { x: 0, y: 0, w: 0, h: 0 }, tabRects: [], graspBtnRect: null };
    }
    const dpr = uiTexDpr(this.L, this.L.w, barH);
    const W = Math.max(64, Math.round(this.L.w * dpr));
    const H = Math.max(28, Math.round(barH * dpr));
    const b = Math.max(1, Math.round(dpr));
    const titleRaw = localize(spec.title);
    const title = language === 'zh' && [...titleRaw].length <= 4 && !titleRaw.includes(' ') ? [...titleRaw].join(' ') : titleRaw;
    const backTxt = spec.backLabel ? localize(spec.backLabel) : uiBackLabel(PAD.device);
    const expLabelTxt = uiExpandLabel('拓悟性', PAD.device);
    const tabSig = spec.tabs ? spec.tabs.map(t => `${t.id}:${localize(t.label)}:${t.badge ? 1 : 0}`).join('|') + `@${spec.activeTab ?? 0}` : '';
    const grp = spec.grasp;
    const grpSig = grp ? `${grp.used}/${grp.cap}:${grp.nextCost ?? -1}:${grp.have ?? -1}:${grp.canExpand ? 1 : 0}:${grp.btnHot ? 1 : 0}:${expLabelTxt}` : '';
    const wal = spec.wallet;
    const walSig = wal ? `${wal.iron ?? ''},${wal.herb ?? ''},${wal.coins ?? ''},${wal.focus ?? ''}` : '';
    const safeSig = `${safe.left},${safe.topRight},${safe.top}`;
    const pKey = `ctop6|${W}x${H}|${safeSig}|${title}|${backTxt}|${spec.backHot ? 1 : 0}|${tabSig}|${grpSig}|${walSig}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;

    const leftMargin = Math.round(Math.max(this.L.w * 0.024, safe.left + 12) * dpr);
    const rightMargin = Math.round(Math.max(this.L.w * 0.024, safe.topRight + 10) * dpr);
    const topOff = Math.round(safe.top * 0.45 * dpr);
    const midY = Math.round(topOff + (H - topOff) * 0.49);

    const backPx = Math.max(Math.round(14 * dpr), Math.round(17.5 * tk * dpr));
    const titlePx = Math.max(Math.round(16.5 * dpr), Math.round((titleRaw.length <= 2 ? 28 : 22) * tk * dpr));
    const tabPx = Math.max(Math.round(15.5 * dpr), Math.round(21 * tk * dpr));
    const grpPx = Math.max(Math.round(14 * dpr), Math.round(18 * tk * dpr));
    const grpBtnPx = Math.max(Math.round(13.5 * dpr), Math.round(16 * tk * dpr));
    const walPx = Math.max(Math.round(14 * dpr), Math.round(18 * tk * dpr));

    const backTxtW = Math.ceil(bodyW(backTxt, backPx));
    const backW = backTxtW + Math.round(18 * kk * dpr);
    const sepX1 = leftMargin + backTxtW + Math.round(16 * kk * dpr);
    const titleX = sepX1 + Math.round(18 * kk * dpr);
    const leftBlockEnd = titleX + Math.ceil(bodyW(title, titlePx));

    // Pre-measure right wallet so center Tabs / Grasp NEVER collide with either the left title or the capsule-shifted wallet!
    const wItems: Array<{ icon: MiniIcon; label: string; val: number; col: string; hot: boolean }> = [];
    if (wal) {
      if (wal.iron != null) wItems.push({ icon: 'iron', label: '铁', val: wal.iron, col: '#eae0d0', hot: wal.focus === 'iron' });
      if (wal.herb != null) wItems.push({ icon: 'herb', label: '药', val: wal.herb, col: '#d4f0dc', hot: wal.focus === 'herb' });
      if (wal.coins != null) wItems.push({ icon: 'coin', label: '钱', val: wal.coins, col: '#f8e09e', hot: wal.focus === 'coins' });
    }
    const wIcoSz = Math.max(Math.round(14.5 * dpr), Math.round(19 * tk * dpr));
    const wSegGap = Math.round((safe.compact ? 14 : 20) * kk * dpr);
    const wIGap = Math.round(6 * kk * dpr);
    const wSegs = wItems.map(it => {
      const txt = `${localize(it.label)} ${it.val}`;
      return { ...it, txt, w: wIcoSz + wIGap + Math.ceil(bodyW(txt, walPx)) };
    });
    const walTotW = wSegs.reduce((a, sg, idx) => a + sg.w + (idx ? wSegGap : 0), 0);
    const walStartX = W - rightMargin - walTotW;
    const rightBlockStart = wSegs.length ? walStartX - Math.round(18 * kk * dpr) : W - rightMargin;

    const availStart = leftBlockEnd + Math.round(18 * kk * dpr);
    const availEnd = Math.max(availStart + 40, rightBlockStart - Math.round(14 * kk * dpr));
    const asymmetric = Math.abs(rightMargin - leftMargin) > Math.round(24 * dpr);

    const tabRects: TabRect[] = [];
    let graspBtnDev: { x: number; y: number; w: number; h: number } | null = null;

    const tabs = spec.tabs ?? [];
    const tabLabels = tabs.map(tb => {
      const raw = localize(tb.label);
      return language === 'zh' && [...raw].length === 2 ? `${raw[0]} ${raw[1]}` : raw;
    });
    const tabPadX = Math.round((safe.compact ? 14 : 22) * kk * dpr);
    const dotSpace = Math.round((safe.compact ? 22 : 40) * kk * dpr);
    const tabWidths = tabLabels.map((lbl, idx) => Math.max(Math.round((safe.compact ? 62 : 94) * kk * dpr), Math.ceil(bodyW(lbl, tabPx)) + tabPadX * 2 + (tabs[idx].badge ? Math.round(10 * kk * dpr) : 0)));
    const tabsTotalW = tabWidths.reduce((a, w, idx) => a + w + (idx ? dotSpace : 0), 0);
    let tabsStartX = asymmetric ? Math.round((availStart + availEnd - tabsTotalW) / 2) : Math.round((W - tabsTotalW) / 2);
    tabsStartX = Math.max(availStart, Math.min(Math.max(availStart, availEnd - tabsTotalW), tabsStartX));
    if (tabs.length) {
      let rx = tabsStartX;
      tabs.forEach((tb, idx) => {
        tabRects.push({ id: tb.id, x: rx / dpr, y: 0, w: tabWidths[idx] / dpr, h: barH });
        rx += tabWidths[idx] + dotSpace;
      });
    }

    let grpStartX = 0, grpLeftPartW = 0, grpSepGap = 0, grpBtnW = 0, grpBtnH = 0, grpPipSz = 0, grpPipGap = 0, grpMaxPips = 0, grpExpPre = '';
    if (grp) {
      const gLbl = localize('悟性');
      const numTxt = `${grp.used} / ${grp.cap}`;
      grpPipSz = Math.max(Math.round(7 * dpr), Math.round(11.5 * kk * dpr));
      grpPipGap = Math.max(Math.round(3 * dpr), Math.round(6.5 * kk * dpr));
      grpMaxPips = Math.min(safe.compact ? 10 : 14, grp.cap);
      const pipsW = grpMaxPips * grpPipSz + Math.max(0, grpMaxPips - 1) * grpPipGap;
      grpExpPre = grp.nextCost == null ? `[ ${localize('悟性圆满')} ]` : `[ ${expLabelTxt}  ${localize('药')}${grp.nextCost} ]`;
      grpBtnW = Math.ceil(bodyW(grpExpPre, grpBtnPx)) + Math.round(20 * kk * dpr);
      grpBtnH = Math.max(Math.round(22 * dpr), Math.round(32 * kk * dpr));
      grpLeftPartW = Math.ceil(bodyW(gLbl, grpPx)) + Math.round(10 * kk * dpr) + Math.ceil(bodyW(numTxt, grpPx)) + Math.round(14 * kk * dpr) + pipsW;
      grpSepGap = Math.round((safe.compact ? 12 : 20) * kk * dpr);
      const grpTotalW = grpLeftPartW + grpSepGap * 2 + grpBtnW;
      grpStartX = asymmetric ? Math.round((availStart + availEnd - grpTotalW) / 2) : Math.round((W - grpTotalW) / 2 + 14 * kk * dpr);
      grpStartX = Math.max(availStart, Math.min(Math.max(availStart, availEnd - grpTotalW), grpStartX));
      if (grp.nextCost != null) {
        graspBtnDev = { x: grpStartX + grpLeftPartW + grpSepGap * 2, y: Math.round(midY - grpBtnH / 2), w: grpBtnW, h: grpBtnH };
      }
    }

    if (pKey !== s.key) {
      s.key = pKey;
      const { c, g } = this.acquireCanvas(s, W, H);
      g.fillStyle = 'rgba(7, 8, 12, 0.86)';
      g.fillRect(0, 0, W, H - b);
      g.fillStyle = 'rgba(136, 108, 70, 0.78)';
      g.fillRect(leftMargin, H - b, Math.max(32, W - leftMargin - rightMargin), b);

      // 1. Left: Back + Title (safely inset past left notch!)
      bodyText(g, backTxt, leftMargin, Math.round(midY - backPx * 0.56), backPx, spec.backHot ? '#fff8dc' : '#ded6c6', 'left', '#07060a');
      g.fillStyle = '#78664c';
      g.fillRect(sepX1, Math.round(midY - 10 * kk * dpr), b, Math.round(20 * kk * dpr));
      bodyText(g, title, titleX, Math.round(midY - titlePx * 0.56), titlePx, '#f7f0e2', 'left', '#07060a');

      // 2. Center: Tabs OR Grasp Capacity Bar
      if (tabs.length) {
        let tx = tabsStartX;
        tabs.forEach((tb, idx) => {
          const w = tabWidths[idx], on = idx === (spec.activeTab ?? 0);
          if (idx > 0) {
            const dx = Math.round(tx - dotSpace / 2);
            g.fillStyle = '#887a66';
            g.fillRect(dx - b, midY - b, b * 2, b * 2);
          }
          bodyText(g, tabLabels[idx], tx + w / 2, Math.round(midY - tabPx * 0.56), tabPx, on ? '#fff9e8' : '#a89f90', 'center', '#07060a');
          if (on) {
            const uw = Math.max(Math.round(42 * kk * dpr), Math.round(w * 0.72));
            const ux = Math.round(tx + (w - uw) / 2);
            const uh = Math.max(2, Math.round(3 * kk * dpr));
            g.fillStyle = 'rgba(208, 74, 46, 0.22)';
            g.fillRect(ux - Math.round(6 * kk * dpr), H - Math.round(9 * kk * dpr), uw + Math.round(12 * kk * dpr), Math.round(9 * kk * dpr));
            g.fillStyle = '#cf442e';
            g.fillRect(ux, H - uh, uw, uh);
            g.fillStyle = '#f8c868';
            g.fillRect(Math.round(ux + uw * 0.25), H - uh, Math.round(uw * 0.50), b);
          }
          if (tb.badge) {
            const bs = Math.max(4, Math.round(5 * kk * dpr));
            const bx = Math.round(tx + w / 2 + bodyW(tabLabels[idx], tabPx) / 2 + 4 * kk * dpr);
            const by = Math.round(midY - tabPx * 0.45);
            g.fillStyle = '#07060a'; g.fillRect(bx - b, by - b, bs + 2 * b, bs + 2 * b);
            g.fillStyle = '#ecc058'; g.fillRect(bx, by, bs, bs);
          }
          tx += w + dotSpace;
        });
      } else if (grp) {
        const gLbl = localize('悟性');
        const numTxt = `${grp.used} / ${grp.cap}`;
        let gx = grpStartX;
        bodyText(g, gLbl, gx, Math.round(midY - grpPx * 0.56), grpPx, '#e4dcd0', 'left', '#07060a');
        gx += Math.ceil(bodyW(gLbl, grpPx)) + Math.round(10 * kk * dpr);
        bodyText(g, numTxt, gx, Math.round(midY - grpPx * 0.56), grpPx, '#fff5d8', 'left', '#07060a');
        gx += Math.ceil(bodyW(numTxt, grpPx)) + Math.round(14 * kk * dpr);
        for (let i = 0; i < grpMaxPips; i++) {
          const lit = i < grp.used;
          const r = Math.round(grpPipSz / 2);
          const dcx = gx + r, dcy = midY;
          for (let dy = -r; dy <= r; dy++) {
            const span = r - Math.abs(dy);
            g.fillStyle = lit ? '#a8e2b8' : '#746e64';
            g.fillRect(dcx - span, dcy + dy, span * 2 + 1, 1);
            if (!lit && Math.abs(dy) < r && span > 1) {
              g.fillStyle = '#121216';
              g.fillRect(dcx - span + b, dcy + dy, (span - b) * 2 + 1, 1);
            }
          }
          gx += grpPipSz + grpPipGap;
        }
        gx += grpSepGap;
        g.fillStyle = '#78664c';
        g.fillRect(gx, Math.round(midY - 9 * kk * dpr), b, Math.round(18 * kk * dpr));
        gx += grpSepGap;
        const btnY = Math.round(midY - grpBtnH / 2);
        const can = grp.nextCost != null && grp.canExpand;
        const short = grp.nextCost != null && grp.have != null && grp.have < grp.nextCost;
        const hot = can && !!grp.btnHot;
        g.fillStyle = hot ? 'rgba(64, 52, 32, 0.90)' : 'rgba(18, 22, 24, 0.88)';
        g.fillRect(gx, btnY, grpBtnW, grpBtnH);
        const rim = grp.nextCost == null ? '#586258' : !can ? '#68544c' : hot ? '#fffef2' : '#aa9462';
        g.fillStyle = rim;
        g.fillRect(gx, btnY, grpBtnW, b); g.fillRect(gx, btnY + grpBtnH - b, grpBtnW, b);
        g.fillRect(gx, btnY, b, grpBtnH); g.fillRect(gx + grpBtnW - b, btnY, b, grpBtnH);
        if (grp.nextCost != null && short) {
          const p1 = `[ ${expLabelTxt}  `;
          const p2 = `${localize('药')}${grp.nextCost}`;
          const p3 = ' ]';
          const w1 = bodyW(p1, grpBtnPx), w2 = bodyW(p2, grpBtnPx), w3 = bodyW(p3, grpBtnPx);
          const sx0 = Math.round(gx + (grpBtnW - (w1 + w2 + w3)) / 2);
          const ty = Math.round(midY - grpBtnPx * 0.56);
          bodyText(g, p1, sx0, ty, grpBtnPx, '#cfc6b8', 'left', '#07060a');
          bodyText(g, p2, sx0 + w1, ty, grpBtnPx, '#ff7e70', 'left', '#07060a');
          bodyText(g, p3, sx0 + w1 + w2, ty, grpBtnPx, '#cfc6b8', 'left', '#07060a');
        } else {
          bodyText(g, grpExpPre, Math.round(gx + grpBtnW / 2), Math.round(midY - grpBtnPx * 0.56), grpBtnPx, grp.nextCost == null ? '#9ebaa6' : hot ? '#fffef4' : '#ede3ce', 'center', '#07060a');
        }
      }

      // 3. Right: Currency readout cleanly to the LEFT of any WeChat top-right capsule!
      if (wSegs.length) {
        let wx = walStartX;
        if (tabs.length || grp) {
          g.fillStyle = '#78664c';
          g.fillRect(wx - Math.round(14 * kk * dpr), Math.round(midY - 9 * kk * dpr), b, Math.round(18 * kk * dpr));
        }
        wSegs.forEach(sg => {
          drawMiniIcon(g, sg.icon, wx + wIcoSz / 2, midY, wIcoSz);
          bodyText(g, sg.txt, wx + wIcoSz + wIGap, Math.round(midY - walPx * 0.56), walPx, sg.hot ? '#fff8d8' : sg.col, 'left', '#07060a');
          wx += sg.w + wSegGap;
        });
      }
      this.upload(s, c, dpr, true);
    }
    this.place(s, this.L.w / 2, barH / 2, true, 1, false);
    return {
      barH,
      backRect: { x: Math.max(0, (leftMargin - Math.round(8 * dpr)) / dpr), y: 0, w: (backW + Math.round(16 * dpr)) / dpr, h: barH },
      tabRects,
      graspBtnRect: graspBtnDev ? { x: graspBtnDev.x / dpr, y: Math.max(0, graspBtnDev.y / dpr - 4), w: graspBtnDev.w / dpr, h: graspBtnDev.h / dpr + 8 } : null,
    };
  }

  /** Large bottom iron-bronze detail plaque (used for the 4x2 Keepsake showcase). */
  setDetail(key: string, spec: DetailSpec): { x: number; y: number; w: number; h: number } | null {
    const s = this.slot(key, 51);
    if (spec.visible === false || !spec.title) { s.mesh.visible = false; return null; }
    const kk = uiFitScale(this.L.w, this.L.h, 0.58);
    const tk = uiTextScale(this.L.w, this.L.h);
    const dpr = uiTexDpr(this.L, spec.w, 120);
    const title = localize(spec.title);
    const badge = spec.badge ? localize(spec.badge) : '';
    const l1 = localize(spec.line1);
    const l2 = spec.line2 ? localize(spec.line2) : '';
    const act = spec.action ? localize(spec.action) : '';
    const pKey = `det7|${SKIN.id}|${Math.round(spec.w)}|${title}|${badge}|${spec.badgeCol ?? ''}|${spec.stars ?? 0}/${spec.starsMax ?? 0}|${l1}|${l2}|${act}|${spec.actionHot ? 1 : 0}|${spec.accent ?? ''}|${spec.activeTermId ?? ''}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const devHits: TermHit[] = [];
      const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: spec.activeTermId ?? null };
      const u = Math.max(1, Math.round(1.8 * kk * dpr));
      const W = Math.round(spec.w * dpr);
      const tScale = Math.max(1, Math.round((17 * tk * dpr) / PIX_H));
      const tH = PIX_H * tScale;
      const bScale = Math.max(1, Math.round((12.5 * tk * dpr) / PIX_H));
      const bH = PIX_H * bScale;
      const f1 = Math.max(Math.round(13.5 * dpr), Math.round(14.5 * tk * dpr)), f2 = Math.max(Math.round(12.5 * dpr), Math.round(13 * tk * dpr));
      const padX = Math.round(16 * kk * dpr), padY = Math.round(8 * kk * dpr);
      const compactAct = !l2 && !!act;
      const H = padY * 2 + u * 2 + tH + Math.round(6 * kk * dpr) + Math.ceil(f1 * 1.32) + (l2 ? Math.round(4 * kk * dpr) + Math.ceil(f2 * 1.28) : 0);
      const { c, g } = this.acquireCanvas(s, Math.max(16, W), Math.max(16, H));
      drawPixelPlaque(g, 0, 0, c.width, c.height, u, {
        inner: spec.accent ?? undefined, accent: spec.accent ?? undefined, rivets: true,
      });
      const x0 = padX + u;
      let y = padY + u;
      const actScale = Math.max(1, Math.floor((13.5 * kk * dpr) / PIX_H));
      const actW = act ? pixW(act) * actScale + Math.round(20 * kk * dpr) : 0;
      const actH = act ? PIX_H * actScale + Math.round(10 * kk * dpr) : 0;
      drawPix(g, title, x0, y, { scale: tScale, color: '#fff2cc', outline: '#08060c', align: 'left' });
      let tx = x0 + pixW(title) * tScale + Math.round(12 * kk * dpr);
      if (badge) {
        const bdr = Math.max(1, Math.round(kk * dpr));
        const bw = pixW(badge) * bScale + Math.round(12 * kk * dpr), bh = bH + Math.round(6 * kk * dpr);
        const by = Math.round(y + (tH - bh) / 2);
        const bc = spec.badgeCol ?? '#ffd878';
        g.fillStyle = bc; g.fillRect(tx, by, bw, bh);
        g.fillStyle = '#120e16'; g.fillRect(tx + bdr, by + bdr, bw - 2 * bdr, bh - 2 * bdr);
        drawPix(g, badge, tx + Math.round(6 * kk * dpr), by + Math.round(3 * kk * dpr), { scale: bScale, color: bc, outline: null, align: 'left' });
        tx += bw + Math.round(10 * kk * dpr);
      }
      if ((spec.starsMax ?? 0) > 0) {
        const stSz = Math.round(tH * 0.9), stGap = Math.round(4 * kk * dpr);
        let sx = c.width - padX - u - stSz / 2;
        for (let i = (spec.starsMax ?? 3) - 1; i >= 0; i--) {
          drawMiniIcon(g, i < (spec.stars ?? 0) ? 'star' : 'starOff', sx, y + tH / 2, stSz);
          sx -= stSz + stGap;
        }
      }
      y += tH + Math.round(6 * kk * dpr);
      const maxTextW = c.width - (padX + u) * 2 - (compactAct ? actW + Math.round(16 * kk * dpr) : 0);
      let p1 = f1;
      if (compactAct) {
        while (p1 > Math.round(10 * dpr) && bodyW(l1, p1) > maxTextW) p1 -= 1;
        bodyText(g, l1, x0, y, p1, '#efe5d0', 'left', '#08060c');
      } else {
        while (p1 > Math.round(10 * dpr) && richLine(null, l1, 0, 0, p1, '#f4ebd8', '#fff6cc', true, true) > maxTextW) p1 -= 1;
        richLine(g, l1, x0, y, p1, '#f4ebd8', '#fff6cc', true, true, 'left', rOpts);
      }
      if (l2) {
        y += Math.ceil(f1 * 1.32) + Math.round(4 * kk * dpr);
        let p2 = f2;
        const actReserve = act ? Math.round(140 * kk * dpr) : 0;
        while (p2 > Math.round(9.5 * dpr) && richLine(null, l2, 0, 0, p2, '#bcb4a4', '#ffe8a8', true, true) > maxTextW - actReserve) p2 -= 1;
        richLine(g, l2, x0, y, p2, '#bcb4a4', '#ffe8a8', true, true, 'left', rOpts);
      }
      if (act) {
        const ax = c.width - padX - u - actW;
        const ay = compactAct ? Math.round((c.height - actH) / 2) : Math.round(y - Math.round(2 * kk * dpr));
        const hot = !!spec.actionHot;
        drawPixelPlaque(g, ax, ay, actW, actH, Math.max(1, Math.round(1.5 * kk * dpr)), {
          bg: hot ? '#4c2c12' : '#2e1d10', hi: hot ? '#72441c' : '#4a301a', border: '#08060c',
          inner: hot ? '#fffef2' : (spec.accent ?? '#d4a24e'),
          rivets: compactAct,
        });
        drawPix(g, act, ax + actW / 2, Math.round(ay + (actH - PIX_H * actScale) / 2), { scale: actScale, color: hot ? '#fffef2' : '#ffe69c', outline: '#08060c', align: 'center' });
        if (hot) drawFocusBrackets(g, ax, ay, actW, actH, Math.max(1, Math.round(1.5 * kk * dpr)));
      }
      s.termHits = devHits.map(h => ({ termId: h.termId, x: h.x / dpr, y: h.y / dpr, w: h.w / dpr, h: h.h / dpr }));
      this.upload(s, c, dpr, BODY_FONT.current !== 'pixel');
    }
    this.place(s, spec.x, spec.y, true, 1, true, 6);
    if (!act) return null;
    const bwCss = Math.max(96 * kk, (pixW(act) * Math.max(1, Math.floor((13.5 * kk * dpr) / PIX_H)) / dpr) + 22 * kk);
    const bhCss = 34 * kk;
    return {
      x: s.cx + s.w / 2 - 18 * kk - bwCss,
      y: !l2 ? s.cy - bhCss / 2 : s.cy + s.h / 2 - 10 * kk - bhCss,
      w: bwCss,
      h: bhCss,
    };
  }

  /** act-199 / act-201 / act-238: Proportionally-scaled Console Inspector Panel with clickable glossary term hits! */
  setWorkbench(key: string, spec: WorkbenchSpec): {
    btnRect: { x: number; y: number; w: number; h: number } | null;
    subBtnRect: { x: number; y: number; w: number; h: number } | null;
    showcase: { x: number; y: number; w: number; h: number };
    emblem: { x: number; y: number; size: number } | null;
    termHits: TermHit[];
  } {
    const s = this.slot(key, 48);
    if (spec.visible === false || !spec.title) {
      s.mesh.visible = false;
      return { btnRect: null, subBtnRect: null, showcase: { x: spec.x, y: spec.y, w: 120, h: 80 }, emblem: null, termHits: [] };
    }
    const style = spec.layoutStyle ?? (spec.theme === 'medic' ? 'altar' : 'forge');
    const refW = style === 'altar' ? 550 : 828;
    const refH = style === 'altar' ? 524 : 548;
    // Exact box-proportional scale: 1.00 on 1280×720, ~0.55 on 844×390 so content NEVER overflows into buttons!
    const kk = Math.max(0.46, Math.min(2.8, Math.min(spec.w / refW, spec.h / refH)));
    const tk = kk < 0.92 ? Math.pow(kk, 0.58) : kk;
    const dpr = uiTexDpr(this.L, spec.w, spec.h);
    const titleRaw = localize(spec.title);
    const title = language === 'zh' && [...titleRaw].length <= 5 && !titleRaw.includes(' ') ? [...titleRaw].join(' ') : titleRaw;
    const sub = spec.sub ? localize(spec.sub) : '';
    const trait = spec.trait ? localize(spec.trait) : '';
    const note = spec.note ? localize(spec.note) : '';
    const btnLbl = localize(spec.btnLabel);
    const subBtnLbl = spec.subBtnLabel ? localize(spec.subBtnLabel) : '';
    const statSig = spec.stats.map(r => `${r.icon ?? ''}:${localize(r.label)}:${localize(r.before)}>${r.after ? localize(r.after) : ''}:${r.highlight ? 1 : 0}`).join('|');
    const costSig = spec.btnCost ? `${spec.btnCost.cur}:${spec.btnCost.have ?? ''}/${spec.btnCost.amount}` : '';
    const subCostSig = spec.subBtnCost ? `${spec.subBtnCost.cur}:${spec.subBtnCost.have ?? ''}/${spec.subBtnCost.amount}` : '';
    const pKey = `wb9|${Math.round(spec.w)}x${Math.round(spec.h)}|${style}|${spec.theme}|${spec.iconKey ?? ''}|${title}|${sub}|${trait}|${spec.graspCost ?? -1}|${spec.lv}/${spec.maxLv}|${statSig}|${note}|${btnLbl}|${costSig}|${spec.btnEnabled ? 1 : 0}|${spec.btnHot ? 1 : 0}|${subBtnLbl}|${subCostSig}|${spec.subBtnEnabled ? 1 : 0}|${spec.subBtnHot ? 1 : 0}|${spec.activeTermId ?? ''}|${kk.toFixed(3)}|${dpr}|${language}|${BODY_FONT.version}`;

    const b = Math.max(1, Math.round(dpr));
    const W = Math.max(40, Math.round(spec.w * dpr));
    const H = Math.max(80, Math.round(spec.h * dpr));

    const bayX = 0, bayW = W;
    const bayY = 0;
    const bayH = style === 'weapon' ? Math.round(H * (kk < 0.78 ? 0.54 : 0.60)) : 0;
    const padX = style === 'weapon' ? Math.round(10 * kk * dpr) : Math.round((style === 'altar' ? 24 : 28) * kk * dpr);
    const textX = padX;
    const textW = W - padX * 2;
    const padTop = Math.round(24 * kk * dpr);
    const icoBox = Math.max(Math.round(48 * dpr), Math.round((style === 'altar' ? 88 : 92) * kk * dpr));
    const padBot = style === 'weapon' ? Math.round(6 * kk * dpr) : Math.round(16 * kk * dpr);

    // Compute exact button rectangles in device px (generous touch height floor >= 30px CSS on mobile)
    let btn1Dev: { x: number; y: number; w: number; h: number } | null = null;
    let btn2Dev: { x: number; y: number; w: number; h: number } | null = null;
    if (style === 'altar') {
      const bh = Math.max(Math.round(30 * dpr), Math.round(46 * kk * dpr));
      const gap = Math.max(Math.round(6 * dpr), Math.round(12 * kk * dpr));
      const b2Y = H - padBot - bh;
      const b1Y = subBtnLbl ? b2Y - gap - bh : b2Y;
      btn1Dev = { x: textX, y: b1Y, w: textW, h: bh };
      if (subBtnLbl) btn2Dev = { x: textX, y: b2Y, w: textW, h: bh };
    } else if (style === 'weapon') {
      const bh = Math.max(Math.round(30 * dpr), Math.round(42 * kk * dpr));
      const by = H - padBot - bh;
      const b2W = subBtnLbl ? Math.round(Math.min(284 * tk * dpr, textW * 0.42)) : 0;
      const b2X = textX + textW - b2W;
      const b1W = Math.round(Math.min(184 * tk * dpr, textW * 0.28));
      const b1X = subBtnLbl ? b2X - Math.round(12 * kk * dpr) - b1W : textX + textW - b1W;
      btn1Dev = { x: b1X, y: by, w: b1W, h: bh };
      if (subBtnLbl) btn2Dev = { x: b2X, y: by, w: b2W, h: bh };
    } else {
      const bh = Math.max(Math.round(30 * dpr), Math.round(46 * kk * dpr));
      const by = H - padBot - bh;
      btn1Dev = { x: textX, y: by, w: textW, h: bh };
    }

    if (pKey !== s.key) {
      s.key = pKey;
      const devHits: TermHit[] = [];
      const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: spec.activeTermId ?? null };
      const { c, g } = this.acquireCanvas(s, W, H);

      const rankNames = ['未入门', '一阶', '二阶', '三阶'];
      const pipSz = Math.max(Math.round(7 * dpr), Math.round(11 * kk * dpr)), pipGap = Math.max(Math.round(3 * dpr), Math.round(7 * kk * dpr));
      const rkPx = Math.max(Math.round(13 * dpr), Math.round(18 * tk * dpr));
      const titlePx = Math.max(Math.round(17 * dpr), Math.round(28 * tk * dpr));
      const tH = Math.ceil(titlePx * 1.15);
      const safeFloorY = btn1Dev ? btn1Dev.y - Math.round(8 * kk * dpr) : H;

      if (style === 'weapon') {
        // ── 3D Weapon Showcase Bay (only kept for 人物 & 武器!) + 360° Drag Hint ──
        const backTop = Math.max(0, bayH - Math.round(12 * kk * dpr));
        g.fillStyle = 'rgba(8, 8, 13, 0.58)';
        g.fillRect(0, backTop + Math.round(12 * kk * dpr), W, H - (backTop + Math.round(12 * kk * dpr)));

        const cr = Math.max(Math.round(8 * dpr), Math.round(15 * kk * dpr));
        g.fillStyle = '#aa8c58';
        for (const [cx, cy, sx, sy] of [
          [bayX, bayY, 1, 1],
          [bayX + bayW, bayY, -1, 1],
          [bayX, bayY + bayH, 1, -1],
          [bayX + bayW, bayY + bayH, -1, -1],
        ]) {
          g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
          g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
          const inP = Math.max(2, Math.round(4 * kk * dpr)), cr2 = Math.max(3, Math.round(6 * kk * dpr));
          g.fillRect(sx > 0 ? cx + inP : cx - inP - cr2, sy > 0 ? cy + inP : cy - inP - b, cr2, b);
          g.fillRect(sx > 0 ? cx + inP : cx - inP - b, sy > 0 ? cy + inP : cy - inP - cr2, b, cr2);
        }

        // Subtle ◄ 拖拽旋转 ► prompt at bottom of the 3D weapon showcase bay
        {
          const dragY = bayY + bayH - Math.round(15 * kk * dpr);
          const dragCx = Math.round(bayX + bayW / 2);
          const dragTxt = localize('拖拽旋转');
          const dp = Math.max(Math.round(12 * dpr), Math.round(14.5 * tk * dpr));
          const tw = Math.ceil(bodyW(dragTxt, dp));
          bodyText(g, dragTxt, dragCx, Math.round(dragY - dp * 0.55), dp, '#d6ccb8', 'center', '#07060a');
          const au = Math.max(1, Math.round(1.5 * kk * dpr));
          g.fillStyle = '#d4c094';
          const lx = dragCx - Math.round(tw / 2) - Math.round(13 * kk * dpr);
          const rx = dragCx + Math.round(tw / 2) + Math.round(13 * kk * dpr);
          for (let k = 0; k < 4; k++) {
            g.fillRect(lx + k * au, dragY - k * au, au, (k * 2 + 1) * au);
            g.fillRect(rx - k * au, dragY - k * au, au, (k * 2 + 1) * au);
          }
        }

        let curY = bayY + bayH + Math.round(16 * kk * dpr);
        bodyText(g, title, textX, curY, titlePx, '#f7f0e2', 'left', '#07060a');
        if (spec.maxLv > 0) {
          const rkTxt = spec.lv > 0 ? localize(rankNames[Math.min(3, spec.lv)] ?? `${spec.lv}阶`) : localize('未淬炼');
          const pipsY = Math.round(curY + (tH - pipSz) / 2);
          let px = textX + Math.ceil(bodyW(title, titlePx)) + Math.round(18 * kk * dpr);
          for (let i = 0; i < spec.maxLv; i++) {
            const lit = i < spec.lv;
            if (lit) {
              const r = Math.round(pipSz / 2), dcx = px + r, dcy = Math.round(curY + tH / 2);
              g.fillStyle = '#eec86a';
              for (let dy = -r; dy <= r; dy++) { const sp = r - Math.abs(dy); g.fillRect(dcx - sp, dcy + dy, sp * 2 + 1, 1); }
            } else {
              g.fillStyle = '#927f60';
              g.fillRect(px, pipsY, pipSz, b); g.fillRect(px, pipsY + pipSz - b, pipSz, b);
              g.fillRect(px, pipsY, b, pipSz); g.fillRect(px + pipSz - b, pipsY, b, pipSz);
            }
            px += pipSz + pipGap;
          }
          bodyText(g, rkTxt, px + Math.round(8 * kk * dpr), Math.round(curY + (tH - rkPx * 1.08) / 2), rkPx, '#dfd4c0', 'left', '#07060a');
        }
        curY += tH + Math.round(8 * kk * dpr);

        if (trait) {
          let tp = Math.max(Math.round(14 * dpr), Math.round(20 * tk * dpr));
          while (tp > Math.round(11.5 * dpr) && richLine(null, trait, 0, 0, tp, '#f0e8d6', '#fff6c8', true, true) > textW) tp--;
          richLine(g, trait, textX, curY, tp, '#f0e8d6', '#fff6c8', true, true, 'left', rOpts);
        }
        const divY = (btn1Dev ? btn1Dev.y : H - Math.round(50 * kk * dpr)) - Math.round(10 * kk * dpr);
        g.fillStyle = 'rgba(128, 104, 72, 0.72)';
        g.fillRect(bayX, divY, bayW, b);
        if (note && btn1Dev) {
          const midBot = Math.round(btn1Dev.y + btn1Dev.h / 2);
          const np = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
          const maxNoteW = Math.max(60, btn1Dev.x - textX - Math.round(14 * kk * dpr));
          const pipeIdx = note.indexOf('|');
          if (pipeIdx > 0) {
            const head = note.slice(0, pipeIdx).trim();
            const tail = note.slice(pipeIdx + 1).trim();
            bodyText(g, head, textX, Math.round(midBot - np * 0.56), np, '#d6ccb8', 'left', '#07060a');
            const sepX = textX + Math.ceil(bodyW(head, np)) + Math.round(10 * kk * dpr);
            g.fillStyle = '#78664c';
            g.fillRect(sepX, Math.round(midBot - 9 * kk * dpr), b, Math.round(18 * kk * dpr));
            let rpx = np;
            const tailX = sepX + Math.round(10 * kk * dpr);
            while (rpx > Math.round(11 * dpr) && richLine(null, tail, 0, 0, rpx, '#f0e8d6', '#90f0b8', true, true) > (textX + maxNoteW - tailX)) rpx--;
            richLine(g, tail, tailX, Math.round(midBot - rpx * 0.56), rpx, '#f0e8d6', '#90f0b8', true, true, 'left', rOpts);
          } else {
            let rpx = np;
            while (rpx > Math.round(11 * dpr) && richLine(null, note, 0, 0, rpx, '#dfd5c2', '#90f0b8', true, true) > maxNoteW) rpx--;
            richLine(g, note, textX, Math.round(midBot - rpx * 0.56), rpx, '#dfd5c2', '#90f0b8', true, true, 'left', rOpts);
          }
        }
      } else {
        // ── Pure 2D Dark-Wuxia Scroll Detail Panel (`altar` 孙婆婆悟性牌阵 & `forge` 古窑铁炉 — zero 3D icon surveillance bay!) ──
        const isAltar = style === 'altar';
        g.fillStyle = isAltar ? 'rgba(9, 12, 14, 0.88)' : 'rgba(12, 10, 15, 0.88)';
        g.fillRect(0, 0, W, H);
        const washH = Math.round(138 * kk * dpr);
        const hg = g.createLinearGradient(0, 0, 0, washH);
        hg.addColorStop(0, isAltar ? 'rgba(72, 152, 108, 0.15)' : 'rgba(182, 134, 62, 0.15)');
        hg.addColorStop(1, 'rgba(10, 10, 14, 0)');
        g.fillStyle = hg;
        g.fillRect(b, b, W - b * 2, washH);

        g.fillStyle = isAltar ? 'rgba(126, 178, 146, 0.42)' : 'rgba(170, 140, 88, 0.46)';
        g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b);
        g.fillRect(0, 0, b, H); g.fillRect(W - b, 0, b, H);

        const cr = Math.max(Math.round(8 * dpr), Math.round(15 * kk * dpr));
        g.fillStyle = isAltar ? '#8ec8a6' : '#c8a25e';
        for (const [cx, cy, sx, sy] of [
          [0, 0, 1, 1],
          [W, 0, -1, 1],
          [0, H, 1, -1],
          [W, H, -1, -1],
        ]) {
          g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
          g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
          const inP = Math.max(2, Math.round(4 * kk * dpr)), cr2 = Math.max(3, Math.round(6 * kk * dpr));
          g.fillRect(sx > 0 ? cx + inP : cx - inP - cr2, sy > 0 ? cy + inP : cy - inP - b, cr2, b);
          g.fillRect(sx > 0 ? cx + inP : cx - inP - b, sy > 0 ? cy + inP : cy - inP - cr2, b, cr2);
        }

        // Header Row: Punched-through 3D Voxel Emblem Socket + Right Title / Rank Pips / Subtitle
        const isLockedAltar = isAltar && spec.lv <= 0;
        const icoX = textX, icoY = padTop;
        g.clearRect(icoX, icoY, icoBox, icoBox);
        const rg = g.createRadialGradient(icoX + icoBox / 2, icoY + icoBox / 2, icoBox * 0.22, icoX + icoBox / 2, icoY + icoBox / 2, icoBox * 0.62);
        rg.addColorStop(0, 'rgba(8, 8, 12, 0)');
        rg.addColorStop(1, isLockedAltar ? 'rgba(110, 118, 138, 0.20)' : isAltar ? 'rgba(116, 224, 160, 0.20)' : 'rgba(232, 184, 88, 0.20)');
        g.fillStyle = rg;
        g.fillRect(icoX + b, icoY + b, icoBox - b * 2, icoBox - b * 2);
        g.fillStyle = isLockedAltar ? '#667084' : isAltar ? '#84caa0' : '#cfa65c';
        g.fillRect(icoX, icoY, icoBox, b); g.fillRect(icoX, icoY + icoBox - b, icoBox, b);
        g.fillRect(icoX, icoY, b, icoBox); g.fillRect(icoX + icoBox - b, icoY, b, icoBox);
        if (isLockedAltar) {
          const lSz = Math.max(Math.round(14 * dpr), Math.round(18 * kk * dpr));
          const lx = icoX + icoBox - Math.round(lSz * 0.62);
          const ly = icoY + icoBox - Math.round(lSz * 0.62);
          g.fillStyle = 'rgba(8, 9, 14, 0.92)';
          g.fillRect(lx - Math.round(lSz * 0.56), ly - Math.round(lSz * 0.56), Math.round(lSz * 1.12), Math.round(lSz * 1.12));
          drawMiniIcon(g, 'lock', lx, ly, lSz);
        }

        const hdrX = icoX + icoBox + Math.round(18 * kk * dpr);
        const rxEnd = textX + textW;
        const hdrAvailW = Math.max(60, rxEnd - hdrX);
        const subPx = Math.max(Math.round(13 * dpr), Math.round(18 * tk * dpr));
        const sH = Math.ceil(subPx * 1.18);
        const hdrGap = Math.round(6 * kk * dpr);
        const row1Y = Math.max(icoY, Math.round(icoY + (icoBox - (tH + hdrGap + sH)) / 2));
        const row2Y = row1Y + tH + hdrGap;

        bodyText(g, title, hdrX, row1Y, titlePx, isLockedAltar ? '#c6ccd8' : '#f7f0e2', 'left', '#07060a');
        if (spec.maxLv > 0) {
          const rkTxt = spec.lv > 0
            ? localize(rankNames[Math.min(3, spec.lv)] ?? `${spec.lv}阶`)
            : localize(isAltar ? '未参悟' : '未锻造');
          const rkW = Math.ceil(bodyW(rkTxt, rkPx));
          const pipsY = Math.round(row1Y + (tH - pipSz) / 2);
          bodyText(g, rkTxt, rxEnd, Math.round(row1Y + (tH - rkPx * 1.08) / 2), rkPx, isLockedAltar ? '#9aa4b8' : '#dfd4c0', 'right', '#07060a');
          if (isLockedAltar) {
            const lkSz = Math.max(Math.round(11 * dpr), Math.round(14 * tk * dpr));
            drawMiniIcon(g, 'lock', rxEnd - rkW - Math.round(10 * kk * dpr) - Math.round(lkSz * 0.5), Math.round(row1Y + tH * 0.48), lkSz);
          } else {
            let px = rxEnd - rkW - Math.round(10 * kk * dpr) - pipSz;
            for (let i = spec.maxLv - 1; i >= 0; i--) {
              const lit = i < spec.lv;
              if (lit) {
                g.fillStyle = isAltar ? '#a8e0b8' : '#eec86a';
                g.fillRect(px, pipsY, pipSz, pipSz);
              } else {
                g.fillStyle = '#807a72';
                g.fillRect(px, pipsY, pipSz, b); g.fillRect(px, pipsY + pipSz - b, pipSz, b);
                g.fillRect(px, pipsY, b, pipSz); g.fillRect(px + pipSz - b, pipsY, b, pipSz);
              }
              px -= pipSz + pipGap;
            }
          }
        }

        if (isAltar) {
          if (spec.graspCost != null && spec.graspCost > 0) {
            const gLbl = localize('占用悟性');
            bodyText(g, gLbl, hdrX, row2Y, subPx, '#d8cebe', 'left', '#07060a');
            const dcx = hdrX + Math.ceil(bodyW(gLbl, subPx)) + Math.round(14 * kk * dpr);
            const dcy = Math.round(row2Y + subPx * 0.56);
            const r = Math.max(3, Math.round(6 * kk * dpr));
            g.fillStyle = '#aae0ba';
            for (let dy = -r; dy <= r; dy++) { const sp = r - Math.abs(dy); g.fillRect(dcx - sp, dcy + dy, sp * 2 + 1, 1); }
            bodyText(g, String(spec.graspCost), dcx + r + Math.round(7 * kk * dpr), row2Y, subPx, '#f6efe0', 'left', '#07060a');
          } else if (sub) {
            let sp = subPx;
            while (sp > Math.round(11 * dpr) && bodyW(sub, sp) > hdrAvailW) sp--;
            bodyText(g, sub, hdrX, row2Y, sp, '#9ee4ba', 'left', '#07060a');
          }
        } else if (sub) {
          let sp = subPx;
          while (sp > Math.round(11 * dpr) && richLine(null, sub, 0, 0, sp, '#ddd4c4', '#ffeaad', true, true) > hdrAvailW) sp--;
          richLine(g, sub, hdrX, row2Y, sp, '#ddd4c4', '#ffeaad', true, true, 'left', rOpts);
        }

        let curY = icoY + icoBox + Math.round(14 * kk * dpr);
        g.fillStyle = isAltar ? 'rgba(108, 152, 126, 0.56)' : 'rgba(138, 112, 74, 0.64)';
        g.fillRect(textX, curY, textW, b);
        curY += Math.round(14 * kk * dpr);

        if (isAltar) {
          if (trait && curY + Math.round(16 * dpr) <= safeFloorY) {
            let tp = Math.max(Math.round(14.5 * dpr), Math.round(21 * tk * dpr));
            while (tp > Math.round(11.5 * dpr) && richLine(null, trait, 0, 0, tp, '#f2ead8', '#fff6d0', true, true) > textW) tp--;
            richLine(g, trait, textX, curY, tp, '#f2ead8', '#fff6d0', true, true, 'left', rOpts);
            curY += Math.ceil(tp * 1.42) + Math.round(6 * kk * dpr);
          }
          // Recessed jade progression bars for all spec.stats rows (1 or 2 rows)
          const barH = Math.max(Math.round(28 * dpr), Math.round((spec.stats.length > 1 ? 42 : 48) * kk * dpr));
          const barGap = Math.round((spec.stats.length > 1 ? 8 : 12) * kk * dpr);
          for (let si = 0; si < spec.stats.length; si++) {
            const st = spec.stats[si];
            if (!st || curY + barH > safeFloorY) break;
            g.fillStyle = 'rgba(13, 24, 20, 0.80)';
            g.fillRect(textX, curY, textW, barH);
            g.fillStyle = 'rgba(116, 178, 140, 0.44)';
            g.fillRect(textX, curY, textW, b); g.fillRect(textX, curY + barH - b, textW, b);
            g.fillRect(textX, curY, b, barH); g.fillRect(textX + textW - b, curY, b, barH);
            const mid = Math.round(curY + barH / 2);
            const vp = Math.max(Math.round(14 * dpr), Math.round((spec.stats.length > 1 ? 18 : 19) * tk * dpr));
            const inPad = Math.round(16 * kk * dpr);
            const lTxt = localize(st.label), bTxt = localize(st.before), aTxt = st.after ? localize(st.after) : '';
            bodyText(g, lTxt, textX + inPad, Math.round(mid - vp * 0.56), vp, '#e0efe6', 'left', '#07060a');
            const rEdge = rxEnd - inPad;
            if (aTxt) {
              const ar = '  →  ';
              const aW = bodyW(aTxt, vp), arW = bodyW(ar, vp);
              bodyText(g, aTxt, rEdge, Math.round(mid - vp * 0.56), vp, '#90f0b8', 'right', '#07060a');
              bodyText(g, ar, rEdge - aW, Math.round(mid - vp * 0.56), vp, '#a8beb2', 'right', '#07060a');
              bodyText(g, bTxt, rEdge - aW - arW, Math.round(mid - vp * 0.56), vp, '#dcd2c0', 'right', '#07060a');
            } else {
              bodyText(g, bTxt, rEdge, Math.round(mid - vp * 0.56), vp, '#9ef2be', 'right', '#07060a');
            }
            curY += barH + (si === spec.stats.length - 1 ? Math.round(12 * kk * dpr) : barGap);
          }
          if (note && curY + Math.round(14 * dpr) <= safeFloorY) {
            const np = Math.max(Math.round(13.5 * dpr), Math.round(17.5 * tk * dpr));
            const arrowIdx = note.indexOf('→');
            if (arrowIdx > 0) {
              const leftPart = note.slice(0, arrowIdx + 1) + ' ';
              const rightPart = note.slice(arrowIdx + 1).trim();
              bodyText(g, leftPart, textX, curY, np, '#c2cec6', 'left', '#07060a');
              bodyText(g, rightPart, textX + bodyW(leftPart, np), curY, np, '#90f0b8', 'left', '#07060a');
            } else {
              bodyText(g, note, textX, curY, np, '#c2cec6', 'left', '#07060a');
            }
          }
        } else {
          // Forge Iron Upgrades: Recessed bronze-iron stat rows +跨局永久生效 footer note
          const rowH = Math.max(Math.round(30 * dpr), Math.round(48 * kk * dpr));
          const vp = Math.max(Math.round(14 * dpr), Math.round(19 * tk * dpr));
          const inPad = Math.round(16 * kk * dpr);
          for (const r of spec.stats.slice(0, 3)) {
            if (curY + rowH > safeFloorY) break;
            g.fillStyle = 'rgba(18, 15, 22, 0.80)';
            g.fillRect(textX, curY, textW, rowH);
            g.fillStyle = 'rgba(148, 120, 78, 0.40)';
            g.fillRect(textX, curY, textW, b); g.fillRect(textX, curY + rowH - b, textW, b);
            g.fillRect(textX, curY, b, rowH); g.fillRect(textX + textW - b, curY, b, rowH);
            const mid = Math.round(curY + rowH / 2);
            const lTxt = localize(r.label), bTxt = localize(r.before), aTxt = r.after ? localize(r.after) : '';
            bodyText(g, lTxt, textX + inPad, Math.round(mid - vp * 0.56), vp, '#ece3d4', 'left', '#07060a');
            const rEdge = rxEnd - inPad;
            if (aTxt) {
              const ar = '  →  ';
              const aW = bodyW(aTxt, vp), arW = bodyW(ar, vp);
              bodyText(g, aTxt, rEdge, Math.round(mid - vp * 0.56), vp, '#90f0b8', 'right', '#07060a');
              bodyText(g, ar, rEdge - aW, Math.round(mid - vp * 0.56), vp, '#b8ae9e', 'right', '#07060a');
              bodyText(g, bTxt, rEdge - aW - arW, Math.round(mid - vp * 0.56), vp, '#dcd2c0', 'right', '#07060a');
            } else {
              bodyText(g, bTxt, rEdge, Math.round(mid - vp * 0.56), vp, '#f6ece0', 'right', '#07060a');
            }
            curY += rowH + Math.round(8 * kk * dpr);
          }
          const loreTxt = localize('古窑百炼 · 历战长存');
          const lp = Math.max(Math.round(13 * dpr), Math.round(16.5 * tk * dpr));
          if (curY + Math.ceil(lp * 1.2) <= safeFloorY) {
            bodyText(g, loreTxt, textX, curY + Math.round(4 * kk * dpr), lp, '#b6aa96', 'left', '#07060a');
          }
        }
      }

      const paintConsoleBtn = (
        rect: { x: number; y: number; w: number; h: number },
        lbl: string,
        cost: WorkbenchCost | undefined,
        enabled: boolean,
        hot: boolean,
        variant: 'gold' | 'celadon' | 'quiet',
      ) => {
        const { x: bx, y: by, w: bw, h: bh } = rect;
        const bMid = Math.round(by + bh / 2);
        let bpx = Math.max(Math.round(14 * dpr), Math.round((style === 'altar' ? 18.5 : 18) * tk * dpr));
        if (variant === 'quiet' && !enabled) {
          const qTxt = `[ ${lbl} ]`;
          while (bpx > Math.round(9.5 * dpr) && bodyW(qTxt, bpx) > bw - Math.round(8 * kk * dpr)) bpx--;
          bodyText(g, qTxt, bx + Math.round(bw / 2), Math.round(bMid - bpx * 0.56), bpx, '#b8ae9e', 'center', '#07060a');
          return;
        }
        g.fillStyle = !enabled
          ? 'rgba(16, 16, 22, 0.80)'
          : hot
            ? (variant === 'celadon' ? 'rgba(34, 58, 46, 0.94)' : 'rgba(60, 44, 24, 0.94)')
            : (variant === 'celadon' ? 'rgba(18, 30, 26, 0.88)' : 'rgba(28, 22, 14, 0.88)');
        g.fillRect(bx, by, bw, bh);
        const rim = !enabled ? '#58524c' : hot ? '#fffef2' : (variant === 'celadon' ? '#92baa2' : '#d2a858');
        g.fillStyle = rim;
        g.fillRect(bx, by, bw, b); g.fillRect(bx, by + bh - b, bw, b);
        g.fillRect(bx, by, b, bh); g.fillRect(bx + bw - b, by, b, bh);
        if (hot) drawFocusBrackets(g, bx, by, bw, bh, Math.max(1, Math.round(1.5 * kk * dpr)));

        if (style === 'altar') {
          const curName = cost ? localize(cost.cur === 'herb' ? '药' : cost.cur === 'iron' ? '铁' : cost.cur === 'coin' ? '钱' : '悟') : '';
          const short = cost && cost.have != null && cost.have < cost.amount;
          const pLead = cost ? `[ ${lbl}   ` : `[ ${lbl} ]`;
          const pCost = cost ? `${curName} ${cost.amount}` : '';
          const pTail = cost ? ' ]' : '';
          const fullTxt = pLead + pCost + pTail;
          while (bpx > Math.round(9.5 * dpr) && bodyW(fullTxt, bpx) > bw - Math.round(14 * kk * dpr)) bpx--;
          const txtCol = !enabled && !short ? '#a0988e' : hot ? '#fffef4' : (variant === 'celadon' ? '#e4f4ea' : '#f8efe0');
          if (cost && short) {
            const w1 = bodyW(pLead, bpx), w2 = bodyW(pCost, bpx), w3 = bodyW(pTail, bpx);
            const sx0 = Math.round(bx + (bw - (w1 + w2 + w3)) / 2);
            const ty = Math.round(bMid - bpx * 0.56);
            bodyText(g, pLead, sx0, ty, bpx, '#cfc6b8', 'left', '#07060a');
            bodyText(g, pCost, sx0 + w1, ty, bpx, '#ff8072', 'left', '#07060a');
            bodyText(g, pTail, sx0 + w1 + w2, ty, bpx, '#cfc6b8', 'left', '#07060a');
          } else {
            bodyText(g, fullTxt, Math.round(bx + bw / 2), Math.round(bMid - bpx * 0.56), bpx, txtCol, 'center', '#07060a');
          }
          return;
        }
        const gapC = Math.round(10 * kk * dpr);
        const curLbl = cost ? `${localize(cost.cur === 'iron' ? '铁' : cost.cur === 'herb' ? '药' : cost.cur === 'coin' ? '钱' : '悟')} ${cost.amount}` : '';
        const isz = Math.max(Math.round(12 * dpr), Math.round(18 * kk * dpr));
        const calcW = () => Math.ceil(bodyW(lbl, bpx)) + (cost ? gapC + isz + Math.round(5 * dpr) + Math.ceil(bodyW(curLbl, bpx)) : 0);
        while (bpx > Math.round(9.5 * dpr) && calcW() > bw - Math.round(14 * kk * dpr)) bpx--;
        const tot = calcW();
        let tx = Math.round(bx + (bw - tot) / 2);
        const short = cost && cost.have != null && cost.have < cost.amount;
        const txtCol = !enabled && !short ? '#a0988e' : hot ? '#fffef4' : (variant === 'celadon' ? '#e4f4ea' : '#f8efe0');
        bodyText(g, lbl, tx, Math.round(bMid - bpx * 0.56), bpx, txtCol, 'left', '#07060a');
        if (cost) {
          tx += Math.ceil(bodyW(lbl, bpx)) + gapC;
          drawMiniIcon(g, cost.cur, tx + isz / 2, bMid, isz);
          bodyText(g, curLbl, tx + isz + Math.round(5 * dpr), Math.round(bMid - bpx * 0.56), bpx, short ? '#ff8072' : '#f8efe0', 'left', '#07060a');
        }
      };

      if (btn1Dev) {
        const quietEquipped = !spec.btnEnabled && !spec.btnCost;
        paintConsoleBtn(btn1Dev, btnLbl, spec.btnCost, spec.btnEnabled, spec.btnEnabled && !!spec.btnHot, quietEquipped ? 'quiet' : 'gold');
      }
      if (btn2Dev && subBtnLbl) {
        const quietMax = !spec.subBtnEnabled && !spec.subBtnCost;
        paintConsoleBtn(btn2Dev, subBtnLbl, spec.subBtnCost, !!spec.subBtnEnabled, !!spec.subBtnEnabled && !!spec.subBtnHot, quietMax ? 'quiet' : style === 'altar' ? 'celadon' : 'gold');
      }
      s.termHits = devHits.map(h => ({ termId: h.termId, x: h.x / dpr, y: h.y / dpr, w: h.w / dpr, h: h.h / dpr }));
      this.upload(s, c, dpr, true);
    }
    this.place(s, spec.x, spec.y, true, 1, false);
    const left0 = s.cx - s.w / 2, top0 = s.cy - s.h / 2;
    return {
      btnRect: btn1Dev ? { x: left0 + btn1Dev.x / dpr, y: top0 + btn1Dev.y / dpr, w: btn1Dev.w / dpr, h: btn1Dev.h / dpr } : null,
      subBtnRect: btn2Dev ? { x: left0 + btn2Dev.x / dpr, y: top0 + btn2Dev.y / dpr, w: btn2Dev.w / dpr, h: btn2Dev.h / dpr } : null,
      showcase: { x: s.cx, y: top0 + (bayY + bayH / 2) / dpr, w: bayW / dpr, h: bayH / dpr },
      emblem: style === 'weapon' ? null : { x: left0 + (textX + icoBox / 2) / dpr, y: top0 + (padTop + icoBox / 2) / dpr, size: icoBox / dpr },
      termHits: (s.termHits ?? []).map(h => ({ termId: h.termId, x: left0 + h.x, y: top0 + h.y, w: h.w, h: h.h })),
    };
  }

  /** act-149: Hades 2-style top 悟性上限 (Grasp) bar with glowing jade pips + clickable 「拓悟性 +2」 button */
  setGraspBar(key: string, spec: GraspBarSpec): { btnRect: { x: number; y: number; w: number; h: number } | null } {
    const s = this.slot(key, 52);
    if (spec.visible === false) { s.mesh.visible = false; return { btnRect: null }; }
    const kk = uiFitScale(this.L.w, this.L.h);
    const dpr = uiTexDpr(this.L, 420, 48);
    const lbl = localize('悟性');
    const expTxt = spec.nextCost == null ? localize('悟性圆满') : localize('拓悟性 +2');
    const pKey = `grp5|${spec.used}/${spec.cap}|${spec.nextCost ?? -1}|${spec.have ?? -1}|${spec.canExpand ? 1 : 0}|${spec.btnHot ? 1 : 0}|${kk.toFixed(2)}|${dpr}|${language}`;
    const u = Math.max(1, Math.round(1.6 * kk * dpr));
    const pScale = Math.max(1, Math.floor((13.5 * kk * dpr) / PIX_H));
    const tH = PIX_H * pScale;
    const grpIcoSz = Math.round(tH * 1.08);
    const pipSz = Math.round(9 * kk * dpr), pipGap = Math.round(3.5 * kk * dpr);
    const maxPips = Math.min(18, spec.cap);
    const pipsW = maxPips * pipSz + Math.max(0, maxPips - 1) * pipGap;
    const numTxt = `${spec.used}/${spec.cap}`;
    const padX = Math.round(14 * kk * dpr), padY = Math.round(7 * kk * dpr), gap = Math.round(9 * kk * dpr);
    const costChipW = spec.nextCost != null ? drawCostChip(null, 'herb', spec.nextCost, spec.have, 0, 0, pScale, dpr) : 0;
    const expInnerW = pixW(expTxt) * pScale + (spec.nextCost != null ? Math.round(7 * kk * dpr) + costChipW : 0);
    const expBtnW = expInnerW + Math.round(20 * kk * dpr);
    const expBtnH = tH + Math.round(10 * kk * dpr);
    const leftW = grpIcoSz + Math.round(5 * kk * dpr) + pixW(lbl) * pScale + gap + pixW(numTxt) * pScale + gap + pipsW;
    const W = padX * 2 + u * 2 + leftW + Math.round(18 * kk * dpr) + expBtnW;
    const H = Math.max(tH, expBtnH) + padY * 2 + u * 2;
    const btnX = W - padX - u - expBtnW;
    const btnY = Math.round((H - expBtnH) / 2);
    if (pKey !== s.key) {
      s.key = pKey;
      const { c, g } = this.acquireCanvas(s, W, H);
      drawPixelPlaque(g, 0, 0, c.width, c.height, u, {
        bg: '#101d17', hi: '#1e362a', border: '#07050a', inner: '#56b47e', accent: '#98f6ba', rivets: true,
      });
      const midY = c.height / 2;
      let cx = padX + u;
      drawMiniIcon(g, 'grasp', cx + grpIcoSz / 2, midY, grpIcoSz);
      cx += grpIcoSz + Math.round(5 * kk * dpr);
      drawPix(g, lbl, cx, Math.round(midY - tH / 2), { scale: pScale, color: '#9cf4bc', outline: '#08060c', align: 'left' });
      cx += pixW(lbl) * pScale + gap;
      drawPix(g, numTxt, cx, Math.round(midY - tH / 2), { scale: pScale, color: '#fff2c4', outline: '#08060c', align: 'left' });
      cx += pixW(numTxt) * pScale + gap;
      const bdr = Math.max(1, Math.round(kk * dpr));
      for (let i = 0; i < maxPips; i++) {
        const lit = i < spec.used;
        const py = Math.round(midY - pipSz / 2);
        g.fillStyle = '#080b0a'; g.fillRect(cx - bdr, py - bdr, pipSz + 2 * bdr, pipSz + 2 * bdr);
        g.fillStyle = lit ? '#84f6b0' : '#263830';
        g.fillRect(cx, py, pipSz, pipSz);
        if (lit) { g.fillStyle = '#e8fff0'; g.fillRect(cx + bdr, py + bdr, Math.max(1, Math.round(pipSz * 0.35)), Math.max(1, Math.round(pipSz * 0.35))); }
        cx += pipSz + pipGap;
      }
      const can = spec.nextCost != null && spec.canExpand;
      const hot = can && !!spec.btnHot;
      drawPixelPlaque(g, btnX, btnY, expBtnW, expBtnH, Math.max(1, Math.round(1.4 * kk * dpr)), {
        bg: !can ? '#1a1e1c' : hot ? '#26583c' : '#183e28',
        hi: !can ? '#262c29' : hot ? '#3a7e56' : '#265c3c',
        border: '#07050a',
        inner: !can ? '#4c5852' : hot ? '#fffef2' : '#80ecaa',
      });
      let ex = Math.round(btnX + (expBtnW - expInnerW) / 2);
      drawPix(g, expTxt, ex, Math.round(midY - tH / 2), { scale: pScale, color: !can ? '#b2bab4' : hot ? '#fffef4' : '#d6ffe6', outline: '#08060c', align: 'left' });
      if (spec.nextCost != null) {
        ex += pixW(expTxt) * pScale + Math.round(7 * kk * dpr);
        drawCostChip(g, 'herb', spec.nextCost, spec.have, ex, midY, pScale, dpr);
      }
      if (hot) drawFocusBrackets(g, btnX, btnY, expBtnW, expBtnH, Math.max(1, Math.round(1.4 * kk * dpr)));
      this.upload(s, c, dpr, false);
    }
    this.place(s, spec.x, spec.y, true, 1, true, 6);
    if (spec.nextCost == null) return { btnRect: null };
    const left0 = s.cx - s.w / 2, top0 = s.cy - s.h / 2;
    return { btnRect: { x: left0 + btnX / dpr, y: top0 + btnY / dpr, w: expBtnW / dpr, h: expBtnH / dpr } };
  }

  /** act-215: Purely graphical, text-free Build & Schools emblem strip under the coin bar
   *  (pixel school icons + 3 crisp progress pips + carved vermilion `[贰]`/`[叁]` chop; tiny scroll icon for manuals / empty state). */
  setBuildPanel(
    key: string,
    spec: {
      manualCount?: number;
      schools: Array<{ id?: MiniIcon; name: string; count: number; col: string }>;
      x: number;
      y: number;
      scale?: number;
      visible?: boolean;
    },
  ) {
    const s = this.slot(key, 48);
    if (spec.visible === false) { s.mesh.visible = false; return; }
    const dpr = uiTexDpr(this.L, 140, 100);
    const tk = Math.max(0.80, spec.scale ?? 1);
    const schools = spec.schools.slice(0, 3);
    const manuals = Math.max(0, Math.min(5, spec.manualCount ?? 0));
    const sig = schools.map(it => `${it.id ?? ''}:${it.name}:${it.count}:${it.col}`).join('|');
    const pKey = `bicon|${manuals}|${sig}|${tk.toFixed(2)}|${dpr}|${language}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const b = Math.max(1, Math.round(dpr));
      const icoSz = Math.max(14, Math.round(15 * tk * dpr));
      const padX = Math.round(5 * tk * dpr);
      const padY = Math.round(4 * tk * dpr);
      const pipW = Math.round(5.5 * tk * dpr), pipH = Math.round(6.5 * tk * dpr), pipGap = Math.round(2.5 * tk * dpr);
      const pipsW = pipW * 3 + pipGap * 2;
      const chopSz = Math.round(14 * tk * dpr);
      const rowH = Math.max(icoSz, chopSz) + Math.round(3 * tk * dpr);
      const rowGap = Math.round(3 * tk * dpr);

      if (schools.length === 0 && manuals === 0) {
        // Minimal clickable bamboo-scroll emblem at run start (zero text, clean corner-tick icon)
        const boxSz = icoSz + padX * 2;
        const { c, g } = this.acquireCanvas(s, boxSz, boxSz);
        g.fillStyle = 'rgba(10, 9, 15, 0.56)';
        g.fillRect(b, b, boxSz - b * 2, boxSz - b * 2);
        const tick = Math.max(2, Math.round(3 * dpr));
        g.fillStyle = 'rgba(216, 176, 98, 0.78)';
        g.fillRect(0, 0, tick, b); g.fillRect(0, 0, b, tick);
        g.fillRect(boxSz - tick, 0, tick, b); g.fillRect(boxSz - b, 0, b, tick);
        g.fillRect(0, boxSz - b, tick, b); g.fillRect(0, boxSz - tick, b, tick);
        g.fillRect(boxSz - tick, boxSz - b, tick, b); g.fillRect(boxSz - b, boxSz - tick, b, tick);
        drawMiniIcon(g, 'scroll', boxSz * 0.5, boxSz * 0.5, icoSz);
        this.upload(s, c, dpr, true);
      } else {
        const hasAnySeal = schools.some(sc => sc.count >= 2);
        const manualPipsW = manuals > 0 ? manuals * pipW + Math.max(0, manuals - 1) * pipGap : 0;
        const schoolRowW = icoSz + Math.round(6 * tk * dpr) + pipsW + (hasAnySeal ? Math.round(5 * tk * dpr) + chopSz : 0);
        const manualRowW = manuals > 0 ? icoSz + Math.round(6 * tk * dpr) + manualPipsW : 0;
        const rowCount = schools.length + (manuals > 0 ? 1 : 0);
        const W = padX + Math.max(schoolRowW, manualRowW) + Math.round(12 * tk * dpr);
        const H = padY * 2 + rowCount * rowH + Math.max(0, rowCount - 1) * rowGap;
        const { c, g } = this.acquireCanvas(s, W, H);
        // Ultra-lightweight right-fading ink shadow (zero heavy box or border)
        const bg = g.createLinearGradient(0, 0, W, 0);
        bg.addColorStop(0, 'rgba(10, 9, 15, 0.58)');
        bg.addColorStop(0.76, 'rgba(10, 9, 15, 0.36)');
        bg.addColorStop(1, 'rgba(10, 9, 15, 0)');
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);

        let ry = padY;
        // School rows: [pixel school emblem] + [■ ■ □] + [optional vermilion 贰/叁 chop] (ZERO text words!)
        for (const sc of schools) {
          const rMid = ry + rowH * 0.5;
          const active = sc.count >= 2;
          const iconKind: MiniIcon = sc.id ?? (/血/.test(sc.name) ? 'blood' : /破/.test(sc.name) ? 'poise' : /影/.test(sc.name) ? 'shadow' : 'gale');
          drawMiniIcon(g, iconKind, padX + icoSz * 0.5, rMid, icoSz);

          const pipsStartX = padX + icoSz + Math.round(6 * tk * dpr);
          const pipY = Math.round(rMid - pipH * 0.5);
          for (let pi = 0; pi < 3; pi++) {
            const px = pipsStartX + pi * (pipW + pipGap);
            const filled = pi < sc.count;
            g.fillStyle = '#09070c';
            g.fillRect(px - b, pipY - b, pipW + b * 2, pipH + b * 2);
            g.fillStyle = filled ? sc.col : 'rgba(56, 50, 70, 0.72)';
            g.fillRect(px, pipY, pipW, pipH);
            if (filled) {
              g.fillStyle = 'rgba(255, 255, 255, 0.38)';
              g.fillRect(px, pipY, pipW, Math.max(1, Math.round(1.2 * dpr)));
            }
          }

          if (active) {
            const seal = sc.count >= 3 ? (language === 'en' ? 'III' : '叁') : (language === 'en' ? 'II' : '贰');
            const sealX = pipsStartX + pipsW + Math.round(5 * tk * dpr);
            const sy = Math.round(rMid - chopSz * 0.5);
            g.fillStyle = '#0a0406';
            g.fillRect(sealX - b, sy - b, chopSz + b * 2, chopSz + b * 2);
            g.fillStyle = '#bc241c';
            g.fillRect(sealX, sy, chopSz, chopSz);
            g.fillStyle = 'rgba(255, 214, 194, 0.68)';
            g.fillRect(sealX + b, sy + b, chopSz - b * 2, b);
            g.fillRect(sealX + b, sy + chopSz - b * 2, chopSz - b * 2, b);
            g.fillRect(sealX + b, sy + b, b, chopSz - b * 2);
            g.fillRect(sealX + chopSz - b * 2, sy + b, b, chopSz - b * 2);
            const gp = Math.max(Math.round(9 * dpr), Math.round(chopSz * (language === 'en' ? 0.56 : 0.72)));
            bodyText(g, seal, sealX + chopSz * 0.5, Math.round(rMid - gp * 0.55), gp, '#fff6ec', 'center', '#5a0c0a');
          }
          ry += rowH + rowGap;
        }

        // Learned manuals (刀谱) row, only if > 0: [pixel scroll icon] + [golden pip squares]
        if (manuals > 0) {
          const rMid = ry + rowH * 0.5;
          drawMiniIcon(g, 'scroll', padX + icoSz * 0.5, rMid, icoSz);
          const pipsStartX = padX + icoSz + Math.round(6 * tk * dpr);
          const pipY = Math.round(rMid - pipH * 0.5);
          for (let mi = 0; mi < manuals; mi++) {
            const px = pipsStartX + mi * (pipW + pipGap);
            g.fillStyle = '#0c0806';
            g.fillRect(px - b, pipY - b, pipW + b * 2, pipH + b * 2);
            g.fillStyle = '#e8ba58';
            g.fillRect(px, pipY, pipW, pipH);
            g.fillStyle = '#fff2be';
            g.fillRect(px, pipY, pipW, Math.max(1, Math.round(1.2 * dpr)));
          }
        }
        this.upload(s, c, dpr, true);
      }
    }
    this.place(s, spec.x + s.w * 0.5, spec.y + s.h * 0.5, true, 1, false);
  }

  /** act-212: Crisp HUD archetype synergy strip with carved vermilion `[贰]` / `[叁]` seal chops (replaces programmatic `破势(2)`!). */
  setSynergyRow(
    key: string,
    items: Array<{ name: string; count: number; col: string }>,
    x: number,
    y: number,
    scale = 1,
    visible = true,
  ) {
    const s = this.slot(key, 48);
    if (!visible || !items.length) { s.mesh.visible = false; return; }
    const dpr = uiTexDpr(this.L, 300, 32);
    const tk = Math.max(0.76, scale);
    const sig = items.map(it => `${it.name}:${it.count}:${it.col}`).join('|');
    const pKey = `syn2|${sig}|${tk.toFixed(2)}|${dpr}|${language}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const fpx = Math.max(Math.round(14 * dpr), Math.round(18 * tk * dpr));
      const chopSz = Math.round(fpx * 1.12);
      const padX = Math.round(4 * dpr);
      const padY = Math.round(3 * dpr);
      const innerGap = Math.round(5 * dpr);
      const itemGap = Math.round(12 * dpr);
      const parts = items.map(it => {
        const nm = localize(it.name);
        const seal = it.count >= 3 ? (language === 'en' ? 'III' : '叁') : (language === 'en' ? 'II' : '贰');
        const nw = Math.ceil(bodyW(nm, fpx));
        const sw = language === 'en' ? Math.max(chopSz, Math.ceil(bodyW(seal, Math.round(fpx * 0.72))) + Math.round(8 * dpr)) : chopSz;
        return { nm, seal, col: it.col, nw, sw, w: nw + innerGap + sw };
      });
      const W = Math.max(16, padX * 2 + parts.reduce((a, p) => a + p.w, 0) + Math.max(0, parts.length - 1) * itemGap);
      const H = Math.max(16, Math.max(fpx, chopSz) + padY * 2);
      const { c, g } = this.acquireCanvas(s, W, H);
      const midY = Math.round(H * 0.5);
      let cx = padX;
      parts.forEach((p, idx) => {
        if (idx > 0) cx += itemGap;
        bodyText(g, p.nm, cx, Math.round(midY - fpx * 0.54), fpx, p.col, 'left', '#0b080a');
        const sx = cx + p.nw + innerGap;
        const sy = Math.round(midY - chopSz * 0.5);
        const b = Math.max(1, Math.round(dpr));
        // Carved vermilion lacquer seal chop `[贰]` / `[叁]`
        g.fillStyle = '#0a0406';
        g.fillRect(sx - b, sy - b, p.sw + b * 2, chopSz + b * 2);
        const sg = g.createLinearGradient(sx, sy, sx, sy + chopSz);
        sg.addColorStop(0, '#c22b22');
        sg.addColorStop(1, '#8c1712');
        g.fillStyle = sg;
        g.fillRect(sx, sy, p.sw, chopSz);
        g.fillStyle = 'rgba(255, 224, 206, 0.76)';
        g.fillRect(sx + b, sy + b, p.sw - b * 2, b);
        g.fillRect(sx + b, sy + chopSz - b * 2, p.sw - b * 2, b);
        g.fillRect(sx + b, sy + b, b, chopSz - b * 2);
        g.fillRect(sx + p.sw - b * 2, sy + b, b, chopSz - b * 2);
        const gp = Math.max(Math.round(10 * dpr), Math.round(chopSz * (language === 'en' ? 0.62 : 0.72)));
        bodyText(g, p.seal, sx + p.sw * 0.5, Math.round(midY - gp * 0.55), gp, '#fff4ea', 'center', '#5a0c0a');
        cx = sx + p.sw;
      });
      this.upload(s, c, dpr, true);
    }
    this.place(s, x + s.w * 0.5, y + s.h * 0.5, true, 1, false);
  }

  getRect(key: string): { x: number; y: number; w: number; h: number } | null {
    const s = this.slots.get(key);
    if (!s || !s.mesh.visible) return null;
    return { x: s.cx - s.w / 2, y: s.cy - s.h / 2, w: s.w, h: s.h };
  }

  /** Full-width Console Footer Bar (1px bronze top hairline + safe-area aware legend; slim on mobile touch!). */
  setFooter(key: string, text: string, _cx: number, _cy: number, visible = true): Array<{ raw: string; x: number; y: number; w: number; h: number }> {
    const s = this.slot(key, 52);
    if (!visible || !text) { s.mesh.visible = false; return []; }
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const safe = uiSafeInsets(this.L.w, this.L.h);
    const txt = localize(text);
    const isTouchCompact = safe.compact && PAD.device === 'touch';
    const barH = Math.round(Math.max(isTouchCompact ? 28 : 32, (isTouchCompact ? 42 : 56) * kk, this.L.h * (isTouchCompact ? 0.072 : 0.0847)) + safe.bottom * 0.45);
    const dpr = uiTexDpr(this.L, this.L.w, barH);
    const W = Math.max(64, Math.round(this.L.w * dpr));
    const H = Math.max(22, Math.round(barH * dpr));
    let fpx = Math.max(Math.round(13.5 * dpr), Math.round(17 * tk * dpr));
    const parts = txt.split(/\s*\|\s*/).filter(Boolean);
    const sepSpace = Math.round((parts.length >= 5 ? 40 : 58) * kk * dpr);
    const minLeft = Math.round(Math.max(this.L.w * 0.024, safe.left + 10) * dpr);
    const minRight = Math.round(Math.max(this.L.w * 0.024, safe.right + 10) * dpr);
    let partWs = parts.map(p => Math.ceil(bodyW(p, fpx)));
    let totW = partWs.reduce((a, w, idx) => a + w + (idx ? sepSpace : 0), 0);
    while (fpx > Math.round(10.5 * dpr) && totW > W - minLeft - minRight) {
      fpx--;
      partWs = parts.map(p => Math.ceil(bodyW(p, fpx)));
      totW = partWs.reduce((a, w, idx) => a + w + (idx ? sepSpace : 0), 0);
    }
    const startX = Math.max(minLeft, Math.round((W - totW) / 2));

    const pKey = `ftr6|${W}x${H}|${safe.left},${safe.right},${safe.bottom}|${txt}|${kk.toFixed(2)}|${dpr}|${language}|${BODY_FONT.version}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const b = Math.max(1, Math.round(dpr));
      const leftM = Math.round(Math.max(this.L.w * 0.024, safe.left + 10) * dpr);
      const rightM = Math.round(Math.max(this.L.w * 0.024, safe.right + 10) * dpr);
      const { c, g } = this.acquireCanvas(s, W, H);
      g.fillStyle = 'rgba(6, 7, 11, 0.86)';
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(136, 108, 70, 0.72)';
      g.fillRect(leftM, 0, Math.max(32, W - leftM - rightM), b);

      let px = startX;
      const botOff = Math.round(safe.bottom * 0.35 * dpr);
      const midY = Math.round((H - botOff) * 0.48);
      const ty = Math.round(midY - fpx * 0.56);
      parts.forEach((p, idx) => {
        if (idx > 0) {
          const sx = Math.round(px - sepSpace / 2);
          g.fillStyle = '#6e5e48';
          g.fillRect(sx, Math.round(midY - 8 * kk * dpr), b, Math.round(16 * kk * dpr));
        }
        const mKey = p.match(/^((?:[↑↓←→◀▶×✕○□△−+]+(?:\s+[↑↓←→◀▶×✕○□△−+]+)*|方向键\s*\/\s*点击|方向键|十字键|[A-Za-z0-9]+(?:\s*\/\s*[A-Za-z0-9]+)?))\s+(.+)$/);
        if (mKey) {
          const kStr = mKey[1] + '  ';
          const vStr = mKey[2];
          bodyText(g, kStr, px, ty, fpx, '#f6efe0', 'left', '#07060a');
          bodyText(g, vStr, px + bodyW(kStr, fpx), ty, fpx, '#d2c8b6', 'left', '#07060a');
        } else {
          bodyText(g, p, px, ty, fpx, '#e4dcd0', 'left', '#07060a');
        }
        px += partWs[idx] + sepSpace;
      });
      this.upload(s, c, dpr, true);
    }
    const topY = this.L.h - barH;
    this.place(s, this.L.w / 2, this.L.h - barH / 2, true, 1, false);
    const out: Array<{ raw: string; x: number; y: number; w: number; h: number }> = [];
    let rx = startX / dpr;
    parts.forEach((p, idx) => {
      const wCss = partWs[idx] / dpr;
      out.push({ raw: p, x: rx - 10 * kk, y: topY, w: wCss + 20 * kk, h: barH });
      rx += wCss + sepSpace / dpr;
    });
    return out;
  }

  /** act-199: Console Focus Reticle — crisp ivory-white 4-corner L-brackets hugging just outside the selected tile/row. */
  setFocusFrame(key: string, cx: number, cy: number, w: number, h: number, visible = true, breathe = 0) {
    const s = this.slot(key, 54);
    if (!visible || w < 16 || h < 16) { s.mesh.visible = false; return; }
    const kk = uiFitScale(this.L.w, this.L.h, 0.58);
    const pad = Math.round((5 + breathe * 0.5) * kk);
    const Wcss = Math.round(w + pad * 2);
    const Hcss = Math.round(h + pad * 2);
    const dpr = uiTexDpr(this.L, Wcss, Hcss);
    const pKey = `foc5|${Wcss}x${Hcss}|${kk.toFixed(2)}|${dpr}`;
    if (pKey !== s.key) {
      s.key = pKey;
      const W = Math.max(24, Math.round(Wcss * dpr));
      const H = Math.max(24, Math.round(Hcss * dpr));
      const { c, g } = this.acquireCanvas(s, W, H);
      const u = Math.max(2, Math.round(2.2 * kk * dpr));
      const bx = Math.round(2 * kk * dpr);
      const by = Math.round(2 * kk * dpr);
      const bw = W - bx * 2;
      const bh = H - by * 2;
      drawFocusBrackets(g, bx, by, bw, bh, u);
      this.upload(s, c, dpr, false);
    }
    this.place(s, cx, cy, true, 1, false);
  }

  /** act-185: Bespoke 古窑长明灯 5-Lamp Oil Progress Track + standalone [+ 添油] button. */
  setOilTrack(key: string, spec: OilTrackSpec): { btnRect: { x: number; y: number; w: number; h: number } | null } {
    const s = this.slot(key, 52);
    if (spec.visible === false) { s.mesh.visible = false; return { btnRect: null }; }
    const kk = uiFitScale(this.L.w, this.L.h, 0.60);
    const dpr = uiTexDpr(this.L, 480, 56);
    const maxAt = spec.milestones[spec.milestones.length - 1] ?? 20;
    const maxed = spec.oil >= maxAt;
    const btnTxt = maxed ? localize('已圆满') : localize('+ 添油');
    const pKey = `oil5|${spec.oil}|${spec.milestones.join(',')}|${spec.btnHot ? 1 : 0}|${kk.toFixed(2)}|${dpr}|${language}`;
    const u = Math.max(1, Math.round(1.6 * kk * dpr));
    const pScale = Math.max(1, Math.floor((12.5 * kk * dpr) / PIX_H));
    const nScale = Math.max(1, Math.floor((11 * kk * dpr) / PIX_H));
    const tH = PIX_H * pScale;
    const fireSz = Math.round(tH * 1.05);
    const numTxt = `${Math.min(spec.oil, maxAt)}/${maxAt}`;
    const padX = Math.round(14 * kk * dpr);
    const padY = Math.round(6 * kk * dpr);
    const leftW = fireSz + Math.round(5 * kk * dpr) + pixW(numTxt) * pScale;
    const nodeGap = Math.round((this.L.w < 960 ? 34 : 52) * kk * dpr);
    const nodeSpan = Math.max(1, spec.milestones.length - 1) * nodeGap + Math.round(28 * kk * dpr);
    const btnW = pixW(btnTxt) * pScale + Math.round(22 * kk * dpr);
    const btnH = tH + Math.round(9 * kk * dpr);
    const W = padX * 2 + u * 2 + leftW + Math.round(20 * kk * dpr) + nodeSpan + Math.round(20 * kk * dpr) + btnW;
    const H = Math.max(btnH + Math.round(6 * kk * dpr), Math.round(36 * kk * dpr)) + padY * 2 + u * 2;
    const btnX = W - padX - u - btnW;
    const btnY = Math.round((H - btnH) / 2);

    if (pKey !== s.key) {
      s.key = pKey;
      const { c, g } = this.acquireCanvas(s, W, H);
      drawPixelPlaque(g, 0, 0, c.width, c.height, u, {
        bg: '#161110', hi: '#2c1e16', border: '#07050a', inner: '#c88e3e', accent: '#ffe078', rivets: true,
      });
      const midY = Math.round(c.height / 2);

      let cx = padX + u;
      drawMiniIcon(g, 'fire', cx + fireSz / 2, midY, fireSz);
      cx += fireSz + Math.round(5 * kk * dpr);
      drawPix(g, numTxt, cx, Math.round(midY - tH / 2), { scale: pScale, color: '#ffe48c', outline: '#08060c', align: 'left' });

      const trackX0 = cx + pixW(numTxt) * pScale + Math.round(34 * kk * dpr);
      const trackY = Math.round(midY - 3 * kk * dpr);
      const barH = Math.max(2, Math.round(3 * kk * dpr));
      const nodes = spec.milestones;
      const nodeXs = nodes.map((_, idx) => trackX0 + idx * nodeGap);
      if (nodeXs.length >= 2) {
        const xA = nodeXs[0], xB = nodeXs[nodeXs.length - 1];
        g.fillStyle = '#09070a';
        g.fillRect(xA, trackY - Math.round(barH / 2) - 1, xB - xA, barH + 2);
        g.fillStyle = '#332824';
        g.fillRect(xA, trackY - Math.round(barH / 2), xB - xA, barH);
        let fillX = xA;
        for (let i = 0; i < nodes.length - 1; i++) {
          const b2 = nodes[i + 1];
          if (spec.oil >= nodes[i]) {
            const frac = Math.max(0, Math.min(1, (spec.oil - nodes[i]) / Math.max(1, b2 - nodes[i])));
            fillX = nodeXs[i] + (nodeXs[i + 1] - nodeXs[i]) * frac;
          }
        }
        if (spec.oil >= nodes[nodes.length - 1]) fillX = xB;
        if (fillX > xA) {
          g.fillStyle = '#f2b848';
          g.fillRect(xA, trackY - Math.round(barH / 2), Math.round(fillX - xA), barH);
          g.fillStyle = '#fff0a8';
          g.fillRect(xA, trackY - Math.round(barH / 2), Math.round(fillX - xA), Math.max(1, Math.round(dpr)));
        }
      }
      const lp = Math.max(1, Math.round(1.6 * kk * dpr));
      for (let i = 0; i < nodes.length; i++) {
        const nx = nodeXs[i], at = nodes[i], lit = spec.oil >= at;
        g.fillStyle = '#07050a';
        g.fillRect(nx - 4 * lp, trackY - 1 * lp, 8 * lp, 5 * lp);
        g.fillStyle = lit ? '#e0a240' : '#4a424c';
        g.fillRect(nx - 3 * lp, trackY, 6 * lp, 3 * lp);
        g.fillStyle = lit ? '#ffe694' : '#645a68';
        g.fillRect(nx - 2 * lp, trackY, 4 * lp, lp);
        if (lit) {
          g.fillStyle = '#ff7e28';
          g.fillRect(nx - 2 * lp, trackY - 3 * lp, 4 * lp, 3 * lp);
          g.fillStyle = '#ffe05c';
          g.fillRect(nx - lp, trackY - 5 * lp, 2 * lp, 4 * lp);
          g.fillStyle = '#fffef0';
          g.fillRect(nx - lp, trackY - 3 * lp, 2 * lp, 2 * lp);
        }
        drawPix(g, String(at), nx, trackY + Math.round(5.5 * kk * dpr), {
          scale: nScale, color: lit ? '#ffe896' : '#80767e', outline: '#08060c', align: 'center',
        });
      }

      const hot = !maxed && !!spec.btnHot;
      drawPixelPlaque(g, btnX, btnY, btnW, btnH, Math.max(1, Math.round(1.3 * kk * dpr)), {
        bg: maxed ? '#221c18' : hot ? '#583412' : '#3a220e',
        hi: maxed ? '#322922' : hot ? '#824c1a' : '#583416',
        border: '#07050a',
        inner: maxed ? '#6c5a44' : hot ? '#fffef2' : '#f2b84c',
        rivets: !maxed,
      });
      if (hot) drawFocusBrackets(g, btnX, btnY, btnW, btnH, Math.max(1, Math.round(1.5 * kk * dpr)));
      drawPix(g, btnTxt, btnX + Math.round(btnW / 2), Math.round(midY - tH / 2), {
        scale: pScale, color: maxed ? '#a89a84' : hot ? '#fffef2' : '#ffe696', outline: '#08060c', align: 'center',
      });
      this.upload(s, c, dpr, false);
    }
    this.place(s, spec.x, spec.y, true, 1, false);
    const left0 = s.cx - s.w / 2, top0 = s.cy - s.h / 2;
    return {
      btnRect: maxed ? null : { x: left0 + btnX / dpr, y: top0 + btnY / dpr, w: btnW / dpr, h: btnH / dpr },
    };
  }

  /** act-238: Obsidian-gold glossary tooltip bubble (single anchored term on touch/hover, or stacked sheet on H/RS). */
  setGlossaryTip(
    key: string,
    spec: {
      terms: TermId[];
      anchor?: { x: number; y: number; w: number; h: number } | null;
      visible?: boolean;
    },
  ): { x: number; y: number; w: number; h: number } | null {
    const s = this.slot(key, 74);
    const list = spec.terms.map(id => glossaryOf(id)).filter((x): x is NonNullable<typeof x> => !!x);
    if (spec.visible === false || !list.length) {
      s.mesh.visible = false;
      return null;
    }
    const Wv = this.L.w, Hv = this.L.h;
    const safe = uiSafeInsets(Wv, Hv);
    const kk = uiFitScale(Wv, Hv, 0.56, 2.2);
    const tk = uiTextScale(Wv, Hv);
    const isMulti = list.length > 1 || !spec.anchor;
    const maxW = Math.min(Wv - safe.left - safe.right - 24, Math.round((isMulti ? 410 : 340) * Math.max(0.76, kk)));
    const dpr = uiTexDpr(this.L, maxW, 240);
    const dev = PAD.device;
    const footHint = isMulti
      ? localize(dev === 'touch' ? '点空白处关闭' : dev === 'pad' ? '按 RS / B 关闭' : '按 H / Esc 关闭')
      : dev === 'touch' ? localize('点空白处关闭') : '';

    const pKey = `gtip2|${list.map(t => t.id).join(',')}|${maxW}|${footHint}|${dpr}|${language}|${BODY_FONT.version}`;
    const b = Math.max(1, Math.round(dpr));
    const padX = Math.round(16 * kk * dpr);
    const padY = Math.round(13 * kk * dpr);
    const titlePx = Math.max(Math.round(14.5 * dpr), Math.round(18.5 * tk * dpr));
    const tagPx = Math.max(Math.round(11 * dpr), Math.round(13 * tk * dpr));
    const bodyPx = Math.max(Math.round(12.5 * dpr), Math.round(15 * tk * dpr));
    const footPx = Math.max(Math.round(11 * dpr), Math.round(12.5 * tk * dpr));
    const innerW = Math.max(120, Math.round(maxW * dpr) - padX * 2);
    const noLineStart = /^[。，、；：！？）》」』.,;:!?)]$/;

    type StyledSpan = { text: string; col: string };
    const wrapStyledLines = (txt: string, px: number, limW: number): StyledSpan[][] => {
      const spans = tokenizeTooltip(txt);
      const pieces: StyledSpan[] = [];
      if (language === 'en') {
        for (const sp of spans) {
          for (const tok of sp.text.match(/\S+|\s+/g) ?? []) pieces.push({ text: tok, col: sp.col });
        }
      } else {
        for (const sp of spans) {
          for (const ch of [...sp.text]) pieces.push({ text: ch, col: sp.col });
        }
      }
      const mergeRuns = (arr: StyledSpan[]): StyledSpan[] => {
        const res: StyledSpan[] = [];
        for (const p of arr) {
          const prev = res[res.length - 1];
          if (prev && prev.col === p.col) prev.text += p.text;
          else res.push({ text: p.text, col: p.col });
        }
        return res;
      };
      const lines: StyledSpan[][] = [];
      let cur: StyledSpan[] = [];
      let curStr = '';
      for (const piece of pieces) {
        if (language === 'en' && !cur.length && /^\s+$/.test(piece.text)) continue;
        const candStr = curStr + piece.text;
        if (bodyW(candStr, px) > limW && cur.length) {
          if (language !== 'en' && noLineStart.test(piece.text) && cur.length > 1) {
            const carried = cur.pop()!;
            lines.push(mergeRuns(cur));
            cur = [carried, piece];
            curStr = carried.text + piece.text;
          } else {
            lines.push(mergeRuns(cur));
            if (language === 'en' && /^\s+$/.test(piece.text)) {
              cur = []; curStr = '';
            } else {
              cur = [piece]; curStr = piece.text;
            }
          }
        } else {
          cur.push(piece);
          curStr = candStr;
        }
      }
      if (cur.length) lines.push(mergeRuns(cur));
      return lines;
    };

    if (pKey !== s.key) {
      s.key = pKey;
      const blocks = list.map(tm => ({
        tm,
        title: localize(tm.title),
        tag: localize(tm.tag),
        lines: wrapStyledLines(tm.desc, bodyPx, innerW),
      }));
      const lineStep = Math.round(bodyPx * 1.34);
      const hdrH = Math.round(titlePx * 1.24);
      const itemGap = Math.round(12 * kk * dpr);
      let totalH = padY * 2;
      blocks.forEach((bk, idx) => {
        if (idx > 0) totalH += itemGap + b + Math.round(10 * kk * dpr);
        totalH += hdrH + Math.round(6 * kk * dpr) + bk.lines.length * lineStep;
      });
      if (footHint) totalH += Math.round(8 * kk * dpr) + Math.round(footPx * 1.30);

      const W = Math.round(maxW * dpr);
      const H = Math.max(Math.round(52 * dpr), totalH);
      const { c, g } = this.acquireCanvas(s, W, H);

      // Matte obsidian lacquer body + subtle warm top glow + crisp antique-gold hairline rim & 4 corner ticks
      g.fillStyle = 'rgba(8, 9, 14, 0.96)';
      g.fillRect(0, 0, W, H);
      const leadCol = blocks[0].tm.color;
      const tg = g.createLinearGradient(0, 0, 0, Math.round(54 * kk * dpr));
      tg.addColorStop(0, hexRgba(leadCol, 0.14));
      tg.addColorStop(1, 'rgba(8, 9, 14, 0)');
      g.fillStyle = tg;
      g.fillRect(b, b, W - b * 2, Math.min(H - b * 2, Math.round(54 * kk * dpr)));

      g.fillStyle = 'rgba(208, 168, 96, 0.68)';
      g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b);
      g.fillRect(0, 0, b, H); g.fillRect(W - b, 0, b, H);

      const ct = Math.round(8 * kk * dpr);
      g.fillStyle = '#f2ce78';
      for (const [cx0, cy0, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) {
        g.fillRect(sx > 0 ? cx0 : cx0 - ct, sy > 0 ? cy0 : cy0 - b * 2, ct, b * 2);
        g.fillRect(sx > 0 ? cx0 : cx0 - b * 2, sy > 0 ? cy0 : cy0 - ct, b * 2, ct);
      }

      let cy = padY;
      blocks.forEach((bk, idx) => {
        if (idx > 0) {
          cy += Math.round(4 * kk * dpr);
          g.fillStyle = 'rgba(168, 134, 82, 0.34)';
          g.fillRect(padX, cy, innerW, b);
          cy += b + Math.round(10 * kk * dpr);
        }
        const dr = Math.max(3, Math.round(titlePx * 0.24));
        const dCx = padX + dr;
        const dCy = Math.round(cy + hdrH * 0.48);
        g.fillStyle = bk.tm.color;
        for (let oy = -dr; oy <= dr; oy++) {
          const sp = dr - Math.abs(oy);
          g.fillRect(dCx - sp, dCy + oy, sp * 2 + 1, 1);
        }
        bodyText(g, bk.title, padX + dr * 2 + Math.round(8 * kk * dpr), bodyMidY(dCy, titlePx), titlePx, bk.tm.color, 'left', '#05060a');

        // Compact right-aligned category chip
        const tw = Math.ceil(bodyW(bk.tag, tagPx)) + Math.round(12 * kk * dpr);
        const th = Math.round(tagPx * 1.38);
        const tx = W - padX - tw;
        const ty = Math.round(dCy - th * 0.5);
        g.fillStyle = hexRgba(bk.tm.color, 0.16);
        g.fillRect(tx, ty, tw, th);
        g.fillStyle = hexRgba(bk.tm.color, 0.50);
        g.fillRect(tx, ty, tw, b); g.fillRect(tx, ty + th - b, tw, b);
        g.fillRect(tx, ty, b, th); g.fillRect(tx + tw - b, ty, b, th);
        bodyText(g, bk.tag, tx + tw * 0.5, bodyMidY(dCy, tagPx), tagPx, bk.tm.color, 'center', '#05060a');

        cy += hdrH + Math.round(6 * kk * dpr);
        for (const runs of bk.lines) {
          let lx = padX;
          for (const sp of runs) {
            bodyText(g, sp.text, lx, cy, bodyPx, sp.col, 'left', '#05060a');
            lx += bodyW(sp.text, bodyPx);
          }
          cy += lineStep;
        }
      });

      if (footHint) {
        cy += Math.round(6 * kk * dpr);
        bodyText(g, footHint, W * 0.5, cy, footPx, '#a89f8e', 'center', '#05060a');
      }
      this.upload(s, c, dpr, true);
    }

    const tipW = s.w, tipH = s.h;
    const minX = safe.left + 12 + tipW / 2;
    const maxX = Wv - safe.right - 12 - tipW / 2;
    const minY = Math.max(safe.top + 12, 46) + tipH / 2;
    const maxY = Hv - safe.bottom - 16 - tipH / 2;
    let cx = Wv * 0.5, cy = Hv * 0.5;
    if (!isMulti && spec.anchor) {
      const a = spec.anchor;
      cx = a.x + a.w * 0.5;
      const aboveY = a.y - 10 - tipH / 2;
      const belowY = a.y + a.h + 10 + tipH / 2;
      cy = aboveY >= minY ? aboveY : belowY;
    }
    cx = minX <= maxX ? Math.max(minX, Math.min(maxX, cx)) : Wv * 0.5;
    cy = minY <= maxY ? Math.max(minY, Math.min(maxY, cy)) : Hv * 0.5;
    this.place(s, cx, cy, true, 1, false);
    return { x: cx - tipW / 2, y: cy - tipH / 2, w: tipW, h: tipH };
  }

  /** Return screen-space CSS hit rects for inspectable glossary terms painted on the given slot. */
  termHitsOf(key: string): TermHit[] {
    const s = this.slots.get(key);
    if (!s || !s.mesh.visible || !s.termHits?.length) return [];
    const left0 = s.cx - s.w / 2, top0 = s.cy - s.h / 2;
    return s.termHits.map(h => ({ termId: h.termId, x: left0 + h.x, y: top0 + h.y, w: h.w, h: h.h }));
  }

  /** Hit-test visible plates in screen CSS coordinates (highest renderOrder first, then closest center). */
  hitVisible(x: number, y: number, pad = 10, filter?: (key: string) => boolean): string | null {
    let bestKey: string | null = null;
    let bestOrder = -1e9;
    let bestDist = 1e9;
    for (const [k, s] of this.slots) {
      if (!s.mesh.visible || !s.tex || s.w <= 0 || s.h <= 0) continue;
      if (filter && !filter(k)) continue;
      const hw = s.w * 0.5 + pad;
      const hh = s.h * 0.5 + pad;
      if (Math.abs(x - s.cx) > hw || Math.abs(y - s.cy) > hh) continue;
      const ord = s.mesh.renderOrder;
      const dist = Math.hypot(x - s.cx, y - s.cy);
      if (ord > bestOrder || (ord === bestOrder && dist < bestDist)) {
        bestKey = k;
        bestOrder = ord;
        bestDist = dist;
      }
    }
    return bestKey;
  }

  hide(key: string) {
    const s = this.slots.get(key);
    if (s) s.mesh.visible = false;
  }

  hidePrefix(prefix: string) {
    for (const [k, s] of this.slots) if (k.startsWith(prefix)) s.mesh.visible = false;
  }

  clear() {
    for (const s of this.slots.values()) {
      s.mesh.parent?.remove(s.mesh);
      s.mesh.geometry.dispose();
      freeCanvasTex(s.tex);
      if (s.canvas) { try { s.canvas.width = 1; s.canvas.height = 1; } catch { /* ignore */ } s.canvas = null; }
      s.mat.dispose();
    }
    this.slots.clear();
  }
}
