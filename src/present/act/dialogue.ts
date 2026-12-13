import { language, t, wrapWords } from './i18n';
// 立绘对话（act-20，用户：「对话就弄立绘对话的形式，不要用timeline演对话」；老街机手绘像素立绘风格）：
// act-114 全面打磨：
//   - InkLine 去掉平滑渐变黑晕与雾带，改硬边像素墨托 + 像素刻线，严格符合体素/像素风格铁律；
//   - InkLine 与 Dialogue.advance() 完全同步：点击一次立刻全显当前旁白，再点翻页；
//   - Dialogue / InkLine 画布尺寸不变时复用 CanvasTexture（零高频 GPU 纹理创建销毁）并统一走 makeCanvas；
//   - 新增标点微顿、无配音行轻敲音（textTick）、高潮关键句微震/闪白、长按跳过当前对话（像素方环）、自动播放；
//   - 名将名册补全：赵云 / 吕布 / 夏侯惇 / 陆逊。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { text, textW, type Overlay } from '../v2/overlay';
import { bodyText, bodyW, BODY_FONT, NOTR } from '../ui3d/bodyFont';
import { PIX_H } from '../v2/pix';
import { cue } from '../../audio/cues';
import { sayLine, warmLines } from '../../audio/voice';
import { audio } from '../../audio/audio';
import { GL } from '../engine/world';
import { GRADE } from '../look/post';
import { shake, FX } from '../engine/clock';
import { loadImage, makeCanvas, markPersistentCanvas } from '../../platform/index';
import { paintPixelSkipRing } from './timeline';
import { PAD, isTouchLayout, padRumble, paintGlyph, glyphArt, GLYPH_H, paintKeyCap, keyCapWidth, KEYCAP_H } from './pad';
import { drawPixelPlaque } from './uiPlate';
import { SKIN } from './skin';
import { uiScale, uiSafeInsets } from './uiScale';
import { ACTIVE_TALK } from '../look/actorFace';

export type SwipeDir = 'right' | 'left' | 'up' | 'down';
export type EchoTone = 'warm' | 'cold' | 'blade';
export interface ActionSpec {
  verb: string;
  hold?: number;
  /** Detroit-style directional swipe/slide gesture (touch/mouse drag, matching WASD/Arrow hold on keyboard, stick/d-pad push on gamepad) */
  swipe?: SwipeDir;
  /** Duration (s) for keyboard/gamepad directional slide to fill 0 -> 1 (default 0.28s) */
  dur?: number;
  /** Suppress default completion flash/SFX when caller runs a bespoke 3D climax (e.g. playOpeningDrawClash) */
  custom?: boolean;
  /** Contextual completion SFX profile for non-sword beats */
  sfx?: 'reach' | 'grab' | 'rise';
  /** Cinematic UI-free 3D payoff hold (s) after the swipe lock-in burst finishes, before advancing to the next line */
  postBeat?: number;
  /** Optional auto-timeout (s) for optional interactive swipe nodes (fires onActionTimeout & closes without completing). */
  timeout?: number;
  /** Optional Han-seal consequence echo shown in top-left corner after completion */
  echo?: string;
  echoSeal?: string;
  echoTone?: EchoTone;
}
export interface ChoiceOption {
  label: string;
  tag?: string;
  id?: string;
  reply?: Line[];
  /** Picking this choice closes the dialogue immediately (e.g. 「沉默拔刀」 launches straight into the draw-clash) */
  end?: boolean;
  /** Distinct tactile confirmation SFX profile on commit */
  sfx?: 'blade' | 'cold' | 'warm' | 'ask';
  /** Cinematic UI-free 3D reaction hold (s) after choice seal-stamp finishes, before the reply line opens */
  postBeat?: number;
  /** Restrained Han-seal consequence echo toast shown in top-left corner */
  echo?: string;
  echoSeal?: string;
  echoTone?: EchoTone;
}
export interface Line {
  who: string;
  text: string;
  mood?: string;
  /** Walking-Dead style attitude choices shown once this line finishes revealing */
  choices?: ChoiceOption[];
  /** Optional countdown seconds for choices (0/omitted = unhurried; >0 = stepped gold timer bar auto-picking defaultChoice) */
  timer?: number;
  defaultChoice?: number;
  /** Detroit-style interactive story verb replacing passive (act) narration */
  action?: ActionSpec;
}
export interface TalkHooks {
  onActionProgress?: (frac: number, line: Line) => void;
  onActionDone?: (line: Line) => void;
  onActionTimeout?: (line: Line) => void;
}
interface Speaker { name: string; side: 'L' | 'R'; mute?: boolean }
/** the cast: ids match the portrait files (src/assets/portraits/<id>.png) and docs/STORY.md */
export const CAST: Record<string, Speaker> = {
  jiangjin: { name: '刘白', side: 'L' }, duwu: { name: '杜五', side: 'R' }, sunao: { name: '孙婆婆', side: 'R' }, fengtiebi: { name: '冯铁臂', side: 'R' },
  luzhao: { name: '卢昭', side: 'R' }, huanyue: { name: '韩越', side: 'R' }, chulei: { name: '石雷', side: 'R' }, yanhu: { name: '阎虎', side: 'R' },
  fengzhen: { name: '封寒', side: 'R' }, zhouan: { name: '周默', side: 'R' }, cuixuan: { name: '崔玄', side: 'R' },
  /** 北出官道（第二入口）四位原创首领 */
  lifeng: { name: '厉锋', side: 'R' }, yindu: { name: '殷毒', side: 'R' }, tiezhen: { name: '铁镇', side: 'R' }, xieyuan: { name: '谢渊', side: 'R' },
  /** 三国名将（南门奇遇 + 北道主线） */
  xuhuang: { name: '徐晃', side: 'R' }, zhaoyun: { name: '赵云', side: 'R' }, lubu: { name: '吕布', side: 'R' }, xiahoudun: { name: '夏侯惇', side: 'R' }, luxun: { name: '陆逊', side: 'R' },
  huatuo: { name: '华佗', side: 'R' }, zhangliao: { name: '张辽', side: 'R' },
  /** 11-19 / act-127: the snowy village's two sentries (sly skinny sentry + burly scowling sentry2) */
  sentry: { name: '黄巾哨兵', side: 'R' },
  sentry2: { name: '黄巾哨兵', side: 'R' },
  /** act-29: a line of action (in brackets, grey, no name): nobody speaks, both portraits slide out */
  act: { name: '', side: 'L', mute: true },
};
const files = import.meta.glob('../../assets/portraits/*.png', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const PORTRAIT: Record<string, string> = {};
for (const [p, url] of Object.entries(files)) PORTRAIT[p.split('/').pop()!.replace('.png', '')] = url;

/** Resolve the expressive portrait variant for a spoken line based on character, costume state (Liu Bai hat on/off), explicit mood, and voice-matched emotion cues. */
export function resolvePortrait(who: string, text: string, mood?: string, heroHat = true): string {
  const baseWho = who;
  let want = baseWho;
  if (baseWho === 'xuhuang') return PORTRAIT['xuhuang'] ? 'xuhuang' : 'zhangliao';
  if (baseWho === 'lifeng' || baseWho === 'yindu' || baseWho === 'tiezhen' || baseWho === 'xieyuan') {
    if (mood === 'defeat' || mood === 'bitter' || /呃啊|咳……|药坞就在|太尉|崔玄不过|熄么/.test(text)) want = baseWho + '_defeat';
    else want = baseWho;
    return PORTRAIT[want] ? want : baseWho;
  }
  if (baseWho === 'jiangjin') {
    if (mood === 'calm') want = heroHat ? 'jiangjin_hat' : 'jiangjin';
    else if (mood === 'hurt' || (!heroHat && /肋|血|痛|伤口|刀呢|我的刀|把刀给我|银针|躺|散架/.test(text))) want = 'jiangjin_hurt';
    else if (heroHat) {
      if (mood === 'fierce' || /还文家的命|归位|陪她|闭嘴|命|斩|滚|拿稳|仇|销了|欠|债|放开|拔刀|来吧|碎尸万段|痛快|带回来|撑住|谁教你|止步|不信活人/.test(text)) want = 'jiangjin_hat_fierce';
      else want = 'jiangjin_hat';
    } else want = 'jiangjin';
  } else if (mood === 'calm') {
    want = baseWho;
  } else if (baseWho === 'duwu') {
    if (mood === 'shock' || /娘哎|活、活的|诈尸|别乱动|不要命|吓|？！/.test(text)) want = 'duwu_shock';
    else if (mood === 'grin' || /撵上|兔子快|搭两间|头一回|锅里温着肉汤|快烤火|手冻红了|成不成|惦记起俺|姜配红枣/.test(text)) want = 'duwu_grin';
    else if (mood === 'worry' || /吐|血|麦饼|保重|小心|活着|白发|惨|缝|衣裳|肉饼|水囊|吃饱|半死|干粮|歇|火堆里|这毒脏|僵了|喝不着|没穿热乎|俺错了|不图害你|不敢多问/.test(text)) want = 'duwu_worry';
    else if (/捡了便宜|值钱货|火堆边烤着|拖回来的|叫你白哥|安心养着|热汤|暖暖|手艺|尝尝|热乎|好酒|挑一样|带些|放心|肯喝就行/.test(text)) want = 'duwu_grin';
  } else if (baseWho === 'sunao') {
    if (mood === 'stern' || /别乱挺|断肋|扎破肺|跨不进去|张嘴|闭嘴|瞪|忍着|咽下去|扎透|钉棺材|木棍|推回去|裹胸布|死丫头|唬老身|忍着点|不够|捻针|下针|药钱都记|别死在外头|破庙那个/.test(text)) want = 'sunao_stern';
    else if (mood === 'soft' || /好重的仇|可怜|烤烤手|热水|活着回来|苦|叹|留了|去吧|熬|药罐|阿皎|闺女|暖|傻小子|挖出来|白养|温着汤|摆了一只碗|摘了布|破布摘了|汤还烫着|活人烟火气/.test(text)) want = 'sunao_soft';
  } else if (baseWho === 'cuixuan') {
    if (mood === 'defeat' || /亲爹|动手吧|够了|了结|认出|像你娘|抵上喉咙|反倒抖|真不杀我|破了前门/.test(text)) want = 'cuixuan_defeat';
    else if (mood === 'blade' || /刀在我这|四个人|那四个|太早了|见识见识你的刀|能活过这三招|口气不小|听好了|配|拔刀|出刀吧|杀|第几柄|灯灭|乱葬沟|棋局/.test(text)) want = 'cuixuan_blade';
  } else if (baseWho === 'chulei') {
    if (mood === 'panic' || /饶|别杀|不是我|求|饶命|放过|我说|供|崔|洛阳|阎虎/.test(text)) want = 'chulei_panic';
  } else if (baseWho === 'yanhu') {
    if (mood === 'defeat' || /崔府|乐伎|歌伎|逃出来|封寒|下邳|吐血|咳|不是铁匠|呃啊|真当那娘们|药坞/.test(text)) want = 'yanhu_defeat';
    else if (mood === 'rage' || /哈！|老子|烧得|砸|杀|滚|高炉|推进去|捉夫/.test(text)) want = 'yanhu_rage';
  } else if (baseWho === 'fengzhen') {
    if (mood === 'defeat' || /灭口|追杀|收账|周默|乌林|咳|替他|每一个|太尉|军寨/.test(text)) want = 'fengzhen_defeat';
    else if (mood === 'smirk' || /漆匣|拇指|药酒|脉象|故人|试我|新配|废药渣|药引/.test(text)) want = 'fengzhen_smirk';
  } else if (baseWho === 'zhouan') {
    if (mood === 'bitter' || /亲爹|烧干净|认出|愧|对不住|姜汤|感念|那夜|连那|贱婢|清掉|腊月二十三|咳|百辟刀/.test(text)) want = 'zhouan_bitter';
  } else if (baseWho === 'zhaoyun') {
    if (mood === 'fight' || /并肩|杀出去|枪|迎敌|贼兵|好刀法/.test(text)) want = 'zhaoyun_fight';
  } else if (baseWho === 'lubu') {
    if (mood === 'smirk' || /有点意思|倒敢|不错|哈哈|方天画戟/.test(text)) want = 'lubu_smirk';
  } else if (baseWho === 'xiahoudun') {
    if (mood === 'respect' || /暗处|不在战场|敬|同道|去吧/.test(text)) want = 'xiahoudun_respect';
  } else if (baseWho === 'luxun') {
    if (mood === 'smile' || /巧了|同行|火势已成|走不脱|笑|铁索/.test(text)) want = 'luxun_smile';
  }
  return PORTRAIT[want] ? want : baseWho;
}
const texCache = new Map<string, THREE.Texture>();
function portraitTex(id: string, ready: (t: THREE.Texture) => void) {
  const url = PORTRAIT[id]; if (!url) return null;
  let tx = texCache.get(id);
  if (!tx) {
    tx = new THREE.Texture(); tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestFilter; tx.generateMipmaps = false; tx.colorSpace = THREE.SRGBColorSpace; texCache.set(id, tx);
    const ref = tx;
    loadImage(url, im => { ref.image = im; ref.needsUpdate = true; ready(ref); }, e => console.warn('[portrait]', id, e));
  } else if (tx.image) ready(tx);
  return tx;
}

const BG = '#14121c', EDGE_G = '#c8963a', EDGE_R = '#a8302a', NAME = '#ffd27a', BODY = '#f2e8d6', MUTE = '#a8a2a8';
const CPS = 34;   // base characters per second (with punctuation micro-pauses)
interface Side { mesh: THREE.Mesh | null; who: string; id: string; k: number; on: number; aspect: number; ih: number; pop: number; jolt: number; was: boolean; away: number }

/** the line's HD body font size (CSS px), scaling proportionally from mobile (19px) -> 720p (26px) -> 1080p (39px) -> 2K (52px) */
const fontPx = (uScale: number) => Math.round(26 * uScale);
const tx = (s: string) => t(s);
const rawText = (g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, col: string) => bodyText(g, NOTR + s, x, y, px, col);
const rawW = (s: string, px: number) => (s ? bodyW(NOTR + s, px) : 0);

/** punctuation micro-pause weights (in extra character-ticks) for natural speech cadence */
function pauseWeight(ch: string): number {
  if (ch === '…' || ch === '—') return 3.2;
  if (ch === '。' || ch === '！' || ch === '？' || ch === '!' || ch === '?') return 3.8;
  if (ch === '，' || ch === '、' || ch === ',' || ch === '；') return 1.8;
  return 0;
}
/** dramatic emphasis detection (subtle box/portrait shake or brief blade flash on pivotal story beats) */
const EMPHASIS_SHAKE = /亲爹|烧干净|阿皎|闭嘴|呕出血|挑飞|断喉|一刀|砸地|画戟|火光骤起|吃曹某|少废话|活、活的|惊醒|废药渣|杜五！|碎尸万段/;
const EMPHASIS_FLASH = /（[^）]*(?:挑飞|断喉|一送一收|挥刀|斩断|出鞘|砸地|火光骤起)[^）]*）/;

/** act-114 居中像素墨字: hard-stepped pixel ink bar (no smooth radial vignette, no linear fog band),
 *  synced 1:1 with Dialogue's shown count so a tap reveals the entire line immediately, reusing one CanvasTexture */
class InkLine {
  private m: THREE.Mesh;
  private c: HTMLCanvasElement = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
  private tex: THREE.CanvasTexture | null = null;
  private texW = 0; private texH = 0;
  private k = 0; private key = ''; private wPx = 0; private hPx = 0;
  constructor(private L: UiLayer, private ov: Overlay | null = null) {
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.m.renderOrder = 61; this.m.visible = false; (ov ? ov.scene : L.scene).add(this.m);
  }
  set(on: boolean, line: Line, shown: number, total: number, dt: number, shakeX = 0, shakeY = 0) {
    this.k += ((on ? 1 : 0) - this.k) * Math.min(1, dt * 8);
    if (on) this.paint(line, shown, total);
    this.place(shakeX, shakeY);
  }
  fadeOut(dt: number) { if (this.k <= 0) return; this.k = Math.max(0, this.k - dt * 7); this.place(0, 0); }
  off() { /* faded out smoothly in fadeOut() */ }
  private paint(line: Line, shown: number, total: number) {
    const L = this.L, dpr = Math.max(1, Math.round(L.dpr || 1));
    const uScale = uiScale(L.w, L.h, 0.72, 2.8);
    const fpx = Math.round(30 * uScale * dpr);
    const fullTr = tx(line.text), raw = fullTr.replace(/^（|）$/g, '');
    // map Dialogue's shown count (over fullTr, which may include leading/trailing brackets) onto raw
    const leadTrim = fullTr.startsWith('（') ? 1 : 0;
    const rawTotal = [...raw].length;
    const rawShown = shown >= total ? rawTotal : Math.max(1, Math.min(rawTotal, shown - leadTrim));
    const key = `${raw}|${rawShown}|${L.w}x${L.h}|${dpr}|${BODY_FONT.version}`;
    if (key === this.key) return; this.key = key;

    const maxW = Math.round(Math.min(L.w * 0.72, 860 * uScale) * dpr);
    const rows: string[] = [];
    if (language === 'en') rows.push(...wrapWords(raw, maxW, s => rawW(s, fpx)));
    else { let r = ''; for (const ch of [...raw]) { if (rawW(r + ch, fpx) > maxW) { rows.push(r); r = ''; } r += ch; } if (r) rows.push(r); }

    const lineH = Math.round(fpx * 1.5), rule = Math.round(Math.min(L.w * 0.055, 56 * uScale) * dpr), gapX = Math.round(14 * uScale * dpr);
    const padX = Math.round(18 * uScale * dpr), padY = Math.round(10 * uScale * dpr), p = Math.max(1, Math.round(2 * uScale * dpr));
    const widest = Math.max(...rows.map(r => rawW(r, fpx)), 1);
    const W = widest + 2 * (rule + gapX + padX), H = rows.length * lineH + padY * 2;
    const c = this.c;
    const resized = c.width !== W || c.height !== H;
    if (resized) { c.width = W; c.height = H; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);

    // act-136: forged iron-bronze pixel narration plaque (matches main dialogue box, zero smooth fog)
    drawPixelPlaque(g, 0, 0, W, H, p, {
      bg: '#13101a', hi: '#262034', border: '#06050a', inner: '#c49642', accent: '#e0b054', rivets: true,
    });

    // two crisp pixel flanking rules (stepped thickness, solid color, no fog)
    const sy = Math.round(H / 2), ru = Math.max(1, Math.round(uScale * dpr));
    const leftX = padX, rightX = W - padX - rule;
    g.fillStyle = '#b99c68';
    g.fillRect(leftX + Math.round(rule * 0.35), sy - ru, Math.round(rule * 0.65), ru * 2);
    g.fillRect(rightX, sy - ru, Math.round(rule * 0.65), ru * 2);
    g.fillStyle = '#6c5a3e';
    g.fillRect(leftX, sy, Math.round(rule * 0.35), ru);
    g.fillRect(rightX + Math.round(rule * 0.65), sy, Math.round(rule * 0.35), ru);

    // characters revealed cleanly up to rawShown
    let left = rawShown;
    rows.forEach((r, ri) => {
      if (left <= 0) return;
      const rw = rawW(r, fpx), x = Math.round((W - rw) / 2), y = Math.round(padY + ri * lineH + (lineH - fpx) / 2);
      const chars = [...r], take = Math.min(chars.length, left);
      const part = chars.slice(0, take).join('');
      const o = Math.max(1, Math.round(uScale * dpr * 1.2));
      for (const [ox, oy] of [[-o, 0], [o, 0], [0, -o], [0, o]]) rawText(g, part, x + ox, y + oy, fpx, '#06050b');
      rawText(g, part, x, y, fpx, '#f6efe0');
      left -= chars.length;
    });

    // subtle pixel "next" caret when complete
    if (rawShown >= rawTotal) {
      const bx = W - Math.round(18 * uScale * dpr), by = H - Math.round(12 * uScale * dpr);
      g.fillStyle = NAME;
      for (let r = 0; r < 3; r++) g.fillRect(bx + r * ru, by + r * ru, (6 - r * 2) * ru, ru);
    }

    const hd = BODY_FONT.current !== 'pixel';
    if (!this.tex || resized) {
      this.tex?.dispose();
      this.tex = new THREE.CanvasTexture(c);
      this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false;
      this.tex.magFilter = this.tex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      const mm = this.m.material as THREE.MeshBasicMaterial; mm.map = this.tex; mm.needsUpdate = true;
      this.texW = W; this.texH = H;
    } else {
      this.tex.magFilter = this.tex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.tex.needsUpdate = true;
    }
    this.wPx = W / dpr; this.hPx = H / dpr;
  }
  private place(sx: number, sy: number) {
    const L = this.L, a = this.k * this.k * (3 - 2 * this.k);
    this.m.visible = a > 0.01 && !!this.tex;
    if (this.m.visible) {
      const cx = Math.round(L.w / 2 + sx), cy = Math.round(L.h * 0.78 + (1 - a) * 10 + sy);
      if (this.ov) { this.m.position.set(cx, -cy, 0); this.m.scale.set(this.wPx, this.hPx, 1); }
      else { L.at(cx, cy, 0, this.m.position); this.m.scale.set(L.px(this.wPx), L.px(this.hPx), 1); }
      (this.m.material as THREE.MeshBasicMaterial).opacity = a;
    }
  }
}

export class Dialogue {
  on = false;
  /** act-114: optional auto-advance (waits for voice + reading beat, toggled via Tab or setting) */
  autoPlay = false;
  /** Whether Liu Bai is currently wearing her conical bamboo hat (true outside / combat, false healing/resting in kiln) */
  heroHat = true;
  private box: THREE.Mesh; private boxTex: THREE.CanvasTexture | null = null;
  private boxW = 0; private boxH = 0;
  private canvas: HTMLCanvasElement = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
  /** act-136: independent raised bronze-iron name plaque seated on top-left or top-right rim of the dialogue box */
  private nameMesh: THREE.Mesh; private nameTex: THREE.CanvasTexture | null = null;
  private nameCanvas: HTMLCanvasElement = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
  private nameKey = ''; private nameW = 1; private nameH = 1;
  private sides: Record<'L' | 'R', Side> = {
    L: { mesh: null, who: '', id: '', k: 0, on: 0, aspect: 0.8, ih: 144, pop: 0, jolt: 0, was: false, away: 0 },
    R: { mesh: null, who: '', id: '', k: 0, on: 0, aspect: 0.8, ih: 144, pop: 0, jolt: 0, was: false, away: 0 },
  };
  private outK = 0; private lastSpeaker: 'L' | 'R' | null = null;
  private onLine: ((i: number, line: Line) => void) | null = null;
  private onChoice: ((opt: ChoiceOption, idx: number) => void) | null = null;
  private onActionProgress: ((frac: number, line: Line) => void) | null = null;
  private onActionDone: ((line: Line) => void) | null = null;
  private onActionTimeout: ((line: Line) => void) | null = null;
  private ink: InkLine;
  private lines: Line[] = []; private i = 0; private shown = 0; private charBudget = 0; private t = 0;
  private done: (() => void) | null = null; private drawn = ''; private openT = 0;
  private autoWait = 0; private shakeT = 0; private tickCount = 0; private flashLeft = 0;
  /** long-press skip for an entire dialogue conversation (0.65 s hold -> pixel square ring) */
  private holding = false; private holdT = 0; private skipped = false;
  get wasSkipped() { return this.skipped; }
  private skipRing: THREE.Mesh; private skipCanvas: HTMLCanvasElement; private skipTex: THREE.CanvasTexture; private skipStep = -1;
  /** act-218 / act-225: Codex-matched ortho pixel choice plaques + Detroit-style directional swipe rails */
  private ov: Overlay | null = null;
  actionAnchor: { x: number; y: number; size: number } | null = null;
  private choiceMesh: THREE.Mesh; private choiceCanvas: HTMLCanvasElement; private choiceTex: THREE.CanvasTexture | null = null;
  private choiceKey = ''; private choiceW = 1; private choiceH = 1;
  private choiceRowH = 56; private choiceGapY = 10; private choiceTimerH = 26;
  private choiceSel = 0; private choiceTimer = 0; private choiceOpen = false;
  private choiceBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  private actionMesh: THREE.Mesh; private actionCanvas: HTMLCanvasElement; private actionTex: THREE.CanvasTexture | null = null;
  private actionKey = ''; private actionW = 1; private actionH = 1;
  private actionBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private actionHolding = false; private actionHoldT = 0; private actionElapsed = 0;
  private swipeFrac = 0; private swipeTickStep = 0; private swipeNudgeT = 0;
  private swipeKeyDir: SwipeDir | null = null;
  private swipePadVec = { x: 0, y: 0 };
  private swipeDrag: { active: boolean; x0: number; y0: number; moved: number } | null = null;
  /** Post-interaction 3-phase feedback states: commit lock-in -> UI-free 3D payoff hold -> Han-seal consequence echo */
  private choiceLast = { cx: 0, cy: 0, wPx: 360, hasTimer: false, timerFrac: -1 };
  private actionLast = { cx: 0, cy: 0 };
  private choiceCommit: { idx: number; opt: ChoiceOption; t: number; dur: number; hasTimer: boolean; timerFrac: number; cx: number; cy: number; wPx: number } | null = null;
  private actionCommit: { line: Line; t: number; dur: number; cx: number; cy: number } | null = null;
  private postBeat: { t: number; dur: number; minT: number; onComplete: () => void } | null = null;
  private echoMesh: THREE.Mesh; private echoCanvas: HTMLCanvasElement; private echoTex: THREE.CanvasTexture | null = null;
  private echoKey = ''; private echoW = 1; private echoH = 1;
  private echoState: { seal: string; text: string; tone: EchoTone; t: number; dur: number } | null = null;

  constructor(private L: UiLayer, ov: Overlay | null = null) {
    this.ov = ov;
    this.box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [0, 0, 0, 0, 0, 0].map((_, i) => new THREE.MeshBasicMaterial({ color: i === 4 ? 0xffffff : 0x16141d, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })));
    this.box.renderOrder = 60; this.box.visible = false; L.scene.add(this.box);
    this.nameMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.nameMesh.renderOrder = 62; this.nameMesh.visible = false; L.scene.add(this.nameMesh);
    this.ink = new InkLine(L, ov);
    this.skipCanvas = markPersistentCanvas(makeCanvas(16, 16) as HTMLCanvasElement); this.skipCanvas.width = 16; this.skipCanvas.height = 16;
    this.skipTex = new THREE.CanvasTexture(this.skipCanvas);
    this.skipTex.magFilter = this.skipTex.minFilter = THREE.NearestFilter; this.skipTex.generateMipmaps = false; this.skipTex.colorSpace = THREE.SRGBColorSpace;
    this.skipRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.skipTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.skipRing.renderOrder = 70; this.skipRing.visible = false; L.scene.add(this.skipRing);
    this.choiceCanvas = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
    this.choiceMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.choiceMesh.renderOrder = 66; this.choiceMesh.visible = false; (ov ? ov.scene : L.scene).add(this.choiceMesh);
    this.actionCanvas = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
    this.actionMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.actionMesh.renderOrder = 66; this.actionMesh.visible = false; (ov ? ov.scene : L.scene).add(this.actionMesh);
    this.echoCanvas = markPersistentCanvas(makeCanvas(64, 32) as HTMLCanvasElement);
    this.echoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.echoMesh.renderOrder = 68; this.echoMesh.visible = false; (ov ? ov.scene : L.scene).add(this.echoMesh);
  }
  /** Current action beat state for spotlighting the real HUD Attack button (hidden on Detroit-style swipe beats, which render their own gesture rail) */
  actionState(): { active: boolean; hold: boolean; frac: number; holding: boolean } | null {
    if (!this.on) return null;
    const act = this.lines[this.i]?.action;
    if (!act || act.swipe) return null;
    const holdNeed = act.hold ?? 0;
    return { active: true, hold: holdNeed > 0, frac: holdNeed > 0 ? Math.min(1, this.actionHoldT / holdNeed) : 0, holding: this.actionHolding };
  }
  /** play lines; resolves when the last is dismissed (or skipped by long press) */
  play(lines: Line[], onLine?: (i: number, line: Line) => void, onChoice?: (opt: ChoiceOption, idx: number) => void, hooks?: TalkHooks): Promise<void> {
    if (this.done) {
      const prev = this.done;
      this.done = null;
      prev();
    }
    this.onLine = onLine ?? null;
    this.onChoice = onChoice ?? null;
    this.onActionProgress = hooks?.onActionProgress ?? null;
    this.onActionDone = hooks?.onActionDone ?? null;
    this.onActionTimeout = hooks?.onActionTimeout ?? null;
    this.lines = lines.filter(l => l.text || l.action).map(l => (!l.action && /^（[^（）]*）$/.test(l.text.trim()) ? { ...l, who: 'act' } : l));
    this.i = 0; this.shown = 0; this.charBudget = 0; this.t = 0; this.drawn = ''; this.on = true; this.openT = 0; this.box.visible = true;
    this.outK = 0; this.autoWait = 0; this.shakeT = 0; this.tickCount = 0; this.holding = false; this.holdT = 0; this.skipped = false; this.skipStep = -1;
    this.resetInteractive();
    for (const s of ['L', 'R'] as const) {
      const S = this.sides[s];
      if (S.mesh) { this.L.scene.remove(S.mesh); (S.mesh.material as THREE.Material).dispose(); S.mesh.geometry.dispose(); S.mesh = null; }
      S.who = ''; S.id = ''; S.on = 0; S.k = 0; S.pop = 0; S.jolt = 0; S.was = false; S.away = 0;
    }
    { const l = this.lines[0], sp = l && CAST[l.who]; if (sp && l.who !== 'act' && !l.action) this.setPortrait(sp.side, l.who, resolvePortrait(l.who, l.text, l.mood, this.heroHat)); }
    warmLines(this.lines, 4);
    cue('scroll', 0.4); this.say();
    return new Promise(res => { this.done = res; });
  }
  private resetInteractive() {
    this.choiceOpen = false; this.choiceSel = 0; this.choiceTimer = 0; this.choiceKey = ''; this.choiceBoxes = [];
    this.choiceMesh.visible = false;
    (this.choiceMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    this.actionHolding = false; this.actionHoldT = 0; this.actionElapsed = 0; this.actionKey = '';
    this.actionMesh.visible = false;
    (this.actionMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    this.swipeFrac = 0; this.swipeTickStep = 0; this.swipeNudgeT = 0;
    this.swipeKeyDir = null; this.swipePadVec = { x: 0, y: 0 }; this.swipeDrag = null;
    this.choiceCommit = null; this.actionCommit = null; this.postBeat = null;
    // Prevent hold-to-skip leaking from a tap/click that just transitioned into a choice or action beat
    this.holding = false; this.holdT = 0; this.skipRing.visible = false;
  }
  get inChoice() { return this.on && (this.choiceOpen || !!this.choiceCommit); }
  get inAction() { return this.on && (!!this.lines[this.i]?.action || !!this.actionCommit); }
  get feedbackPhase(): 'idle' | 'choiceCommit' | 'actionCommit' | 'postBeat' {
    if (this.choiceCommit) return 'choiceCommit';
    if (this.actionCommit) return 'actionCommit';
    if (this.postBeat) return 'postBeat';
    return 'idle';
  }
  get activeEcho(): string | null { return this.echoState ? this.echoState.text : null; }
  get actionSwipe(): SwipeDir | null { return this.on && !this.actionCommit && !this.postBeat ? (this.lines[this.i]?.action?.swipe ?? null) : null; }
  get currentActionFrac(): number {
    if (!this.on) return 0;
    if (this.actionCommit) return 1;
    const act = this.lines[this.i]?.action;
    if (!act) return 0;
    if (act.swipe) return this.swipeFrac;
    return act.hold && act.hold > 0 ? Math.min(1, this.actionHoldT / act.hold) : 0;
  }
  /** Show a restrained Han-seal consequence echo toast in the top-left corner (persists gracefully across dialogue close) */
  showEcho(seal: string, textStr: string, tone: EchoTone = 'blade') {
    this.echoState = { seal, text: textStr, tone, t: 0, dur: 2.75 };
    this.echoKey = '';
  }
  /** hold Escape / pointer / pad Back for 0.65 s to skip the entire conversation */
  holdSkip(down: boolean) { if (this.on || !down) this.holding = down; }
  toggleAuto() { this.autoPlay = !this.autoPlay; return this.autoPlay; }
  private setPortrait(side: 'L' | 'R', who: string, id: string) {
    const S = this.sides[side];
    if (S.id === id && S.who === who && S.mesh) return;
    const sameChar = S.who === who && !!S.mesh;
    S.who = who; S.id = id;
    if (sameChar) {
      // Same character changing expression/pose: instant crisp swap + subtle pop (no awkward off-screen slide!)
      const m = S.mesh!, mat = m.material as THREE.MeshBasicMaterial;
      S.pop = Math.max(S.pop, 0.78);
      if (/_(shock|rage|fierce|panic|hurt|defeat)$/.test(id)) S.jolt = 1;
      const tex = portraitTex(id, tt => { if (S.id !== id) return; mat.map = tt; mat.needsUpdate = true; const img = tt.image as { width: number; height: number }; S.aspect = img.width / img.height; S.ih = img.height; m.visible = this.on; });
      if (tex) { mat.map = tex; mat.needsUpdate = true; if (tex.image) { const img = tex.image as { width: number; height: number }; S.aspect = img.width / img.height; S.ih = img.height; m.visible = this.on; } }
      return;
    }
    S.k = 0;
    if (S.mesh) { this.L.scene.remove(S.mesh); (S.mesh.material as THREE.Material).dispose(); S.mesh.geometry.dispose(); S.mesh = null; }
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.5, color: 0xffffff });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.renderOrder = 59; m.visible = false; this.L.scene.add(m); S.mesh = m;
    const tex = portraitTex(id, tt => { if (S.id !== id) return; mat.map = tt; mat.needsUpdate = true; const img = tt.image as { width: number; height: number }; S.aspect = img.width / img.height; S.ih = img.height; m.visible = this.on; });
    if (!tex) { m.visible = false; return; }
    mat.map = tex; if (tex.image) { const img = tex.image as { width: number; height: number }; S.aspect = img.width / img.height; S.ih = img.height; m.visible = true; }
  }
  /** a tap / Enter / the cut button: completes the current line, confirms choice, or nudges/fires interactive action beat */
  advance() {
    if (!this.on) return false;
    // During commit lock-in stamp, absorb accidental double-taps; during postBeat payoff hold, allow early skip after minT
    if (this.choiceCommit || this.actionCommit) return true;
    if (this.postBeat) {
      if (this.postBeat.t >= this.postBeat.minT) {
        const cb = this.postBeat.onComplete;
        this.postBeat = null;
        cb();
      }
      return true;
    }
    const line = this.lines[this.i];
    if (line?.action) {
      if (line.action.swipe) {
        this.nudgeSwipe();
        return true;
      }
      if (line.action.hold && line.action.hold > 0) { this.actionHolding = true; return true; }
      this.finishAction();
      return true;
    }
    const total = line ? [...t(line.text)].length : 0;
    if (line && this.shown < total) {
      this.shown = total;
      if (line.choices?.length) this.openChoices(line);
      return true;
    }
    if (this.choiceOpen && line?.choices?.length) {
      this.pickChoice(this.choiceSel);
      return true;
    }
    this.stepNext();
    return true;
  }
  /** QA auto-bot advance: flushes any active commit/postBeat and completes swipe action beats automatically */
  botAdvance() {
    if (!this.on) return false;
    if (this.choiceCommit) { this.completeChoiceCommit(); return true; }
    if (this.actionCommit) { this.completeActionCommit(); return true; }
    if (this.postBeat) { const cb = this.postBeat.onComplete; this.postBeat = null; cb(); return true; }
    if (this.lines[this.i]?.action?.swipe) { this.finishAction(); return true; }
    return this.advance();
  }
  private swipeVec(dir: SwipeDir): [number, number] {
    if (dir === 'right') return [1, 0];
    if (dir === 'left') return [-1, 0];
    if (dir === 'up') return [0, -1];
    return [0, 1];
  }
  private nudgeSwipe() {
    this.swipeNudgeT = 0.62;
    cue('click', 0.28);
    padRumble('light');
  }
  private setSwipeFrac(v: number) {
    const next = Math.max(0, Math.min(1, v));
    this.swipeFrac = next;
    const step = Math.floor(next * 4);
    if (step > this.swipeTickStep && step < 4) {
      this.swipeTickStep = step;
      cue('click', 0.22 + step * 0.08);
      padRumble('light');
    } else if (next < 0.08) {
      this.swipeTickStep = 0;
    }
  }
  /** Keyboard equivalent for Detroit-style directional swipe beats (W/↑, S/↓, A/←, D/→) */
  swipeKey(dir: SwipeDir | null, down: boolean): boolean {
    if (!this.on) return false;
    if (this.choiceCommit || this.actionCommit || this.postBeat) { this.swipeKeyDir = null; return true; }
    const want = this.lines[this.i]?.action?.swipe;
    if (!want) { this.swipeKeyDir = null; return false; }
    if (!down) {
      if (!dir || this.swipeKeyDir === dir) this.swipeKeyDir = null;
      return true;
    }
    if (dir === want) {
      this.swipeKeyDir = dir;
      return true;
    }
    this.nudgeSwipe();
    return true;
  }
  /** Gamepad analog stick / D-pad vector in screen coordinates (x right+, y down+) for directional swipe beats */
  swipePad(x: number, y: number) {
    this.swipePadVec.x = x;
    this.swipePadVec.y = y;
  }
  private stepNext() {
    this.resetInteractive();
    this.i++; this.shown = 0; this.charBudget = 0; this.t = 0; this.autoWait = 0; this.tickCount = 0;
    if (this.i >= this.lines.length) { this.close(); return; }
    const next = this.lines[this.i], sp = CAST[next.who];
    if (sp && next.who !== 'act' && !next.action) this.setPortrait(sp.side, next.who, resolvePortrait(next.who, next.text, next.mood, this.heroHat));
    cue('click', 0.2); this.say();
  }
  private openChoices(line: Line) {
    if (this.choiceOpen || !line.choices?.length) return;
    this.choiceOpen = true;
    this.choiceSel = Math.max(0, Math.min(line.choices.length - 1, line.defaultChoice ?? 0));
    this.choiceTimer = line.timer && line.timer > 0 ? line.timer : 0;
    this.choiceKey = '';
    this.holding = false; this.holdT = 0; this.skipRing.visible = false;
    cue('scroll', 0.28);
  }
  private pickChoice(idx: number) {
    const line = this.lines[this.i];
    if (!line?.choices?.length || this.choiceCommit || this.actionCommit || this.postBeat) return;
    const clamped = Math.max(0, Math.min(line.choices.length - 1, idx));
    const opt = line.choices[clamped];
    this.choiceSel = clamped;
    this.choiceOpen = false;
    this.choiceBoxes = [];
    this.holding = false; this.holdT = 0; this.skipRing.visible = false;
    // Rich distinct tactile confirmation SFX + haptic pulse per choice tone
    if (opt.sfx === 'blade') {
      cue('sheathe', 0.48);
      cue('bladeRing', 0.45);
      padRumble('medium');
      this.shakeT = Math.max(this.shakeT, 0.16);
    } else if (opt.sfx === 'warm') {
      cue('select', 0.65);
      cue('scroll', 0.36);
      padRumble('light');
    } else if (opt.sfx === 'cold') {
      cue('clack', 0.68);
      cue('snowWind', 0.44);
      padRumble('light');
    } else if (opt.sfx === 'ask') {
      cue('clack', 0.56);
      cue('select', 0.50);
      padRumble('light');
    } else {
      cue('select', 0.60);
      cue('clack', 0.44);
      padRumble('light');
    }
    // Trigger 3D choice reaction immediately so character pose/camera responds in real time under the seal stamp!
    this.onChoice?.(opt, clamped);
    if (opt.echo) {
      const seal = opt.echoSeal ?? (opt.tag ? [...opt.tag][0] : '印');
      this.showEcho(seal, opt.echo, opt.echoTone ?? (opt.sfx === 'warm' ? 'warm' : opt.sfx === 'cold' ? 'cold' : 'blade'));
    }
    this.choiceCommit = {
      idx: clamped,
      opt,
      t: 0,
      dur: opt.end ? 0.22 : 0.28,
      hasTimer: this.choiceLast.hasTimer,
      timerFrac: this.choiceLast.timerFrac,
      cx: this.choiceLast.cx || Math.round(this.L.w * 0.5),
      cy: this.choiceLast.cy || Math.round(this.L.h * 0.42),
      wPx: this.choiceLast.wPx || 360,
    };
    this.choiceKey = '';
  }
  private completeChoiceCommit() {
    const cc = this.choiceCommit;
    if (!cc) return;
    this.choiceCommit = null;
    this.choiceMesh.visible = false;
    (this.choiceMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    const opt = cc.opt;
    if (opt.end) { this.close(); return; }
    if (opt.reply?.length) {
      this.lines.splice(this.i + 1, 0, ...opt.reply);
      warmLines(opt.reply, 2);
    }
    const hold = opt.postBeat ?? 0;
    if (hold > 0.04) {
      this.enterPostBeat(hold, () => this.stepNext());
      return;
    }
    this.stepNext();
  }
  private finishAction() {
    const line = this.lines[this.i];
    if (!line?.action || this.actionCommit || this.choiceCommit || this.postBeat) return;
    this.swipeFrac = 1;
    this.actionHolding = false;
    this.swipeKeyDir = null;
    this.swipeDrag = null;
    this.onActionProgress?.(1, line);
    this.onActionDone?.(line);
    if (line.action.custom) {
      cue('bladeRing', 0.62);
      padRumble('medium');
    } else if (line.action.sfx === 'reach') {
      cue('snowWind', 0.52);
      cue('whoosh', 0.48);
      shake(0.09);
      padRumble('light');
    } else if (line.action.sfx === 'grab') {
      cue('clack', 0.92);
      cue('land', 0.55);
      shake(0.18);
      padRumble('heavy');
      if (FX.flashOn) {
        GRADE.flashCol.setRGB(0.88, 0.94, 1);
        this.flashLeft = Math.max(this.flashLeft, 0.16);
        GRADE.flash = Math.max(GRADE.flash, this.flashLeft);
      }
    } else if (line.action.sfx === 'rise') {
      cue('whoosh', 0.55);
      cue('land', 0.38);
      cue('breath', 0.48);
      shake(0.10);
      padRumble('medium');
    } else {
      cue(line.action.hold ? 'draw' : 'parry', 0.72);
      shake(0.14);
      if (FX.flashOn) {
        GRADE.flashCol.setRGB(1, 1, 1);
        this.flashLeft = Math.max(this.flashLeft, 0.22);
        GRADE.flash = Math.max(GRADE.flash, this.flashLeft);
      }
    }
    if (line.action.echo) {
      this.showEcho(line.action.echoSeal ?? '成', line.action.echo, line.action.echoTone ?? 'blade');
    }
    this.actionCommit = {
      line,
      t: 0,
      dur: line.action.custom ? 0.19 : 0.25,
      cx: this.actionLast.cx || Math.round(this.L.w * 0.5),
      cy: this.actionLast.cy || Math.round(this.L.h * 0.76),
    };
    this.actionKey = '';
  }
  private completeActionCommit() {
    const ac = this.actionCommit;
    if (!ac) return;
    this.actionCommit = null;
    this.actionMesh.visible = false;
    (this.actionMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    const hold = ac.line.action?.postBeat ?? 0;
    if (hold > 0.04) {
      this.enterPostBeat(hold, () => this.stepNext());
      return;
    }
    this.stepNext();
  }
  private enterPostBeat(dur: number, onComplete: () => void) {
    this.box.visible = false;
    this.nameMesh.visible = false;
    this.choiceMesh.visible = false;
    this.actionMesh.visible = false;
    this.holding = false; this.holdT = 0; this.skipRing.visible = false;
    this.postBeat = { t: 0, dur, minT: Math.min(0.28, dur * 0.5), onComplete };
  }
  /** Keyboard / gamepad navigation for dialogue choices & interactive beats */
  nav(cmd: 'up' | 'down' | 'ok' | number): boolean {
    if (!this.on) return false;
    const line = this.lines[this.i];
    if (this.choiceOpen && line?.choices?.length) {
      const n = line.choices.length;
      if (typeof cmd === 'number') {
        if (cmd >= 0 && cmd < n) { this.pickChoice(cmd); return true; }
        return false;
      }
      if (cmd === 'up') { this.choiceSel = (this.choiceSel + n - 1) % n; cue('click', 0.18); return true; }
      if (cmd === 'down') { this.choiceSel = (this.choiceSel + 1) % n; cue('click', 0.18); return true; }
      if (cmd === 'ok') { this.pickChoice(this.choiceSel); return true; }
    }
    if (cmd === 'ok') return this.advance();
    return false;
  }
  /** Release hold for Detroit-style hold action beats */
  holdAction(down: boolean) {
    if (!this.on || !this.lines[this.i]?.action?.hold) { this.actionHolding = false; return; }
    this.actionHolding = down;
  }
  /** Pointer handler for dialogue: direct choice click/hover, Detroit-style swipe drag, hold-action press/release, or tap-to-advance */
  pointer(type: string, x: number, y: number): boolean {
    if (!this.on) return false;
    if (this.choiceCommit || this.actionCommit) {
      if (type === 'up' || type === 'cancel') this.holdSkip(false);
      return true;
    }
    if (this.postBeat) {
      if (type === 'down') this.advance();
      else if (type === 'up' || type === 'cancel') this.holdSkip(false);
      return true;
    }
    const line = this.lines[this.i];
    if (this.choiceOpen && line?.choices?.length) {
      const hit = this.choiceBoxes.findIndex(b => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
      if (type === 'move' && hit >= 0 && hit !== this.choiceSel) { this.choiceSel = hit; cue('click', 0.12); return true; }
      if (type === 'down') {
        if (hit >= 0) { this.pickChoice(hit); return true; }
        this.holdSkip(true);
        return true;
      }
      if (type === 'up' || type === 'cancel') this.holdSkip(false);
      return true;
    }
    if (line?.action) {
      this.holdSkip(false);
      if (line.action.swipe) {
        const [vx, vy] = this.swipeVec(line.action.swipe);
        if (type === 'down') {
          this.swipeDrag = { active: true, x0: x, y0: y, moved: 0 };
        } else if (type === 'move' && this.swipeDrag?.active) {
          const dx = x - this.swipeDrag.x0, dy = y - this.swipeDrag.y0;
          this.swipeDrag.moved = Math.max(this.swipeDrag.moved, Math.hypot(dx, dy));
          const proj = dx * vx + dy * vy;
          const perp = Math.abs(dx * -vy + dy * vx);
          const touchNow = isTouchLayout(PAD.device);
          const span = touchNow
            ? Math.max(72, Math.min(108, Math.min(this.L.w, this.L.h) * 0.21))
            : Math.max(96, Math.min(156, Math.min(this.L.w, this.L.h) * 0.24));
          if (proj > 4 && perp <= Math.max(64, proj * 1.35)) {
            const f = Math.max(0, Math.min(1, proj / span));
            this.setSwipeFrac(f);
            this.onActionProgress?.(this.swipeFrac, line);
            if (this.swipeFrac >= (touchNow ? 0.85 : 0.88)) {
              this.swipeDrag = null;
              this.finishAction();
            }
          } else if (proj <= 0) {
            this.setSwipeFrac(0);
          }
        } else if (type === 'up' || type === 'cancel') {
          const drag = this.swipeDrag;
          this.swipeDrag = null;
          if (type === 'cancel') { this.setSwipeFrac(0); return true; }
          if (drag?.active) {
            if (this.swipeFrac >= (isTouchLayout(PAD.device) ? 0.52 : 0.58)) {
              this.finishAction();
            } else if (drag.moved < 16) {
              // Tapped without dragging: give crisp directional nudge bounce so the swipe direction is unmistakable
              this.nudgeSwipe();
            }
          }
        }
        return true;
      }
      if (type === 'down') {
        const a = this.actionAnchor;
        const onBtn = !a || Math.hypot(x - a.x, y - a.y) <= Math.max(56, a.size * 0.92);
        const onPlaque = x >= this.actionBox.x0 - 16 && x <= this.actionBox.x1 + 16 && y >= this.actionBox.y0 - 16 && y <= this.actionBox.y1 + 16;
        // Touch & desktop: accept press on the glowing real Attack button OR its adjacent verb plaque (and right-bottom quadrant)
        if (onBtn || onPlaque || (x >= this.L.w * 0.45 && y >= this.L.h * 0.45)) {
          if (line.action.hold && line.action.hold > 0) this.actionHolding = true;
          else this.finishAction();
        }
      } else if (type === 'up' || type === 'cancel') {
        this.actionHolding = false;
      }
      return true;
    }
    if (type === 'down') {
      this.advance();
      // Only start hold-to-skip if we are STILL on a standard line (never leak holding=true into a choice or action beat!)
      if (this.on && !this.choiceOpen && !this.choiceCommit && !this.actionCommit && !this.postBeat && !this.lines[this.i]?.action) this.holdSkip(true);
    } else if (type === 'up' || type === 'cancel') {
      this.holdSkip(false);
    }
    return true;
  }
  /** skip every remaining line cleanly (firing onLine & default choice callbacks along the way) */
  skipAll() {
    if (!this.on) return;
    this.skipped = true;
    this.choiceCommit = null; this.actionCommit = null; this.postBeat = null;
    while (this.i < this.lines.length) {
      const cur = this.lines[this.i];
      if (cur?.choices?.length && this.choiceOpen) {
        const defIdx = Math.max(0, Math.min(cur.choices.length - 1, cur.defaultChoice ?? 0));
        this.onChoice?.(cur.choices[defIdx], defIdx);
      }
      this.i++;
      if (this.i < this.lines.length) {
        const l = this.lines[this.i];
        if (l) this.onLine?.(this.i, l);
      }
    }
    this.close();
  }
  private say() {
    const l = this.lines[this.i]; if (!l) return;
    if (!l.action) sayLine(l.who, l.text);
    if (this.i + 1 < this.lines.length) warmLines(this.lines.slice(this.i + 1, this.i + 3), 2);
    // act-114: subtle emotional micro-effects on key beats
    if (!l.action && EMPHASIS_SHAKE.test(l.text)) this.shakeT = 0.24;
    if (l.who === 'act' && !l.action && EMPHASIS_FLASH.test(l.text)) {
      if (FX.flashOn) {
        GRADE.flashCol.setRGB(1, 1, 1);
        this.flashLeft = Math.max(this.flashLeft, 0.28);
        GRADE.flash = Math.max(GRADE.flash, this.flashLeft);
      }
      shake(0.14);
    }
    this.onLine?.(this.i, l);
  }
  private close() {
    audio.stopVoice();
    ACTIVE_TALK.who = ''; ACTIVE_TALK.typing = false;
    this.on = false; this.holding = false; this.holdT = 0; this.skipRing.visible = false;
    this.resetInteractive();
    this.box.visible = false; this.nameMesh.visible = false; this.outK = 1; this.ink.off();
    const d = this.done; this.done = null; d?.();
  }
  /** act-136 / act-146: independent raised bronze-iron name plaque scaled cleanly across mobile, 720p, 1080p, 2K & 4K */
  private paintNamePlaque(name: string, right: boolean, uScale: number) {
    const dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const key = `${SKIN.id}|${name}|${right ? 1 : 0}|${uScale.toFixed(2)}|${dpr}|${language}`;
    if (key === this.nameKey) return;
    this.nameKey = key;
    const S = Math.max(1, Math.round(2 * uScale * dpr));
    const u = Math.max(1, Math.round(2 * uScale * dpr));
    const tw = textW(name, S), th = PIX_H * S;
    const padX = Math.round(16 * uScale * dpr), padY = Math.round(7 * uScale * dpr);
    const cw = Math.max(Math.round(92 * uScale * dpr), tw + padX * 2 + u * 4);
    const ch = th + padY * 2 + u * 2;
    const c = this.nameCanvas;
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);
    drawPixelPlaque(g, 0, 0, cw, ch, u, {
      active: true, accent: '#ffe08a', rivets: true,
      accentBar: right ? undefined : EDGE_R,
    });
    if (right) {
      g.fillStyle = EDGE_G;
      g.fillRect(cw - u * 4, u * 2, u * 2, ch - u * 4);
    }
    text(g, name, Math.round((cw - tw) / 2), Math.round((ch - th) / 2), S, NAME, 'left', '#07050b');
    if (!this.nameTex || resized) {
      this.nameTex?.dispose();
      this.nameTex = new THREE.CanvasTexture(c);
      this.nameTex.generateMipmaps = false; this.nameTex.colorSpace = THREE.SRGBColorSpace;
      this.nameTex.magFilter = this.nameTex.minFilter = THREE.NearestFilter;
      const mat = this.nameMesh.material as THREE.MeshBasicMaterial;
      mat.map = this.nameTex; mat.needsUpdate = true;
    } else {
      this.nameTex.needsUpdate = true;
    }
    this.nameW = cw / dpr; this.nameH = ch / dpr;
  }
  /** act-136 / act-146: forged iron-bronze lacquer dialogue box scaling cleanly across mobile, 720p, 1080p, 2K & 4K */
  private paint(line: Line, n: number, wPx: number, hPx: number, uScale: number) {
    const sp = CAST[line.who], c = this.canvas, dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const cw = Math.round(wPx * dpr), ch = Math.round(hPx * dpr);
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);
    const u = Math.max(1, Math.round(2 * uScale * dpr));
    const right = sp?.side === 'R';
    // Stepped forged-iron outer plate + bronze inner trim + deep ink lacquer body + corner rivets
    drawPixelPlaque(g, 0, 0, cw, ch, u, {
      rivets: false,
    });
    // Warm bronze inner hairline frame + corner bracket rivets
    const inset = u * 3;
    g.fillStyle = EDGE_G;
    g.fillRect(inset, inset, cw - inset * 2, u);
    g.fillRect(inset, ch - inset - u, cw - inset * 2, u);
    g.fillRect(inset, inset, u, ch - inset * 2);
    g.fillRect(cw - inset - u, inset, u, ch - inset * 2);
    // Corner bronze rivets
    g.fillStyle = '#e2b25c';
    for (const [rx, ry] of [
      [u * 2, u * 2], [cw - u * 3, u * 2], [u * 2, ch - u * 3], [cw - u * 3, ch - u * 3],
    ]) g.fillRect(rx, ry, u, u);
    // Subtle crimson/gold speaker side accent bar inside frame
    g.fillStyle = right ? '#a87d36' : EDGE_R;
    g.fillRect(right ? cw - inset - u * 3 : inset + u * 2, inset + u * 2, u * 2, ch - (inset + u * 2) * 2);

    // Body text: ALWAYS left-aligned with clean proportional margins
    const fpx = Math.round(fontPx(uScale) * dpr);
    const full = t(line.text), chars = [...full].slice(0, n);
    const padH = Math.round(20 * uScale * dpr);
    const padTop = Math.round(16 * uScale * dpr);
    const maxW = cw - padH * 2;
    const lineH = Math.round(fpx * 1.38);
    const footH = PAD.device === 'touch' ? Math.round(10 * uScale * dpr) : Math.round(28 * uScale * dpr);
    let row = '', y = padTop;
    const col = sp?.mute ? MUTE : BODY;
    if (language === 'en') {
      let left = n;
      for (const fullRow of wrapWords(full, maxW, str => bodyW(str, fpx))) {
        if (left <= 0) break;
        bodyText(g, fullRow.slice(0, left), padH, y, fpx, col, 'left', '#07050b');
        left -= fullRow.length + 1; y += lineH;
      }
    } else {
      for (const ch of chars) {
        if (bodyW(row + ch, fpx) > maxW) {
          bodyText(g, row, padH, y, fpx, col, 'left', '#07050b');
          row = ''; y += lineH;
        }
        row += ch;
      }
      if (row) bodyText(g, row, padH, y, fpx, col, 'left', '#07050b');
    }

    // Dedicated recessed footer bar at bottom of dialogue box
    const dev = PAD.device;
    if (dev === 'touch') {
      if (n >= [...full].length) {
        const cu = Math.max(1, Math.round(uScale * dpr));
        const bx = cw - Math.round(22 * uScale * dpr), by = ch - Math.round(16 * uScale * dpr);
        g.fillStyle = NAME;
        for (let r = 0; r < 4; r++) g.fillRect(bx + r * cu, by + r * cu, (8 - r * 2) * cu, cu);
      }
    } else {
      const fTop = ch - footH - inset - u;
      g.fillStyle = '#0f0d16';
      g.fillRect(inset + u, fTop, cw - (inset + u) * 2, footH);
      g.fillStyle = '#332c40';
      g.fillRect(inset + u * 2, fTop, cw - (inset + u * 2) * 2, Math.max(1, Math.round(uScale * dpr)));
      const hs = Math.max(1, Math.round(1.18 * uScale * dpr));
      const padF = Math.round(14 * uScale * dpr), gap = Math.round(5 * uScale * dpr), segGap = Math.round(13 * uScale * dpr);
      const footY = fTop + Math.round(footH / 2);
      let rx = cw - padF;
      const drawWord = (w: string, colW: string) => {
        const ww = textW(w, hs);
        rx -= ww;
        text(g, w, rx, Math.round(footY - (PIX_H * hs) / 2), hs, colW, 'left', '#05040a');
        rx -= gap;
      };
      if (dev === 'pad') {
        const gs = Math.max(1, Math.round((PIX_H * hs * 1.15) / GLYPH_H));
        drawWord('长按跳过', '#b6ad9c');
        const g1 = glyphArt(1).w * gs; rx -= g1;
        paintGlyph(g, 1, Math.round(rx), Math.round(footY - (GLYPH_H * gs) / 2), gs);
        rx -= segGap;
        drawWord(n >= [...full].length ? '继续' : '全显', NAME);
        const g0 = glyphArt(0).w * gs; rx -= g0;
        paintGlyph(g, 0, Math.round(rx), Math.round(footY - (GLYPH_H * gs) / 2), gs);
      } else {
        const ks = Math.max(1, Math.round(hs * 0.78));
        drawWord('长按跳过', '#b6ad9c');
        const kwEsc = keyCapWidth('ESC') * ks; rx -= kwEsc;
        paintKeyCap(g, 'ESC', Math.round(rx), Math.round(footY - (KEYCAP_H * ks) / 2), ks);
        rx -= segGap;
        drawWord(this.autoPlay ? '自动:开' : '自动', this.autoPlay ? '#a8f0c8' : '#b6ad9c');
        const kwTab = keyCapWidth('TAB') * ks; rx -= kwTab;
        paintKeyCap(g, 'TAB', Math.round(rx), Math.round(footY - (KEYCAP_H * ks) / 2), ks);
        rx -= segGap;
        drawWord(n >= [...full].length ? '继续' : '全显', NAME);
        const kwSpc = keyCapWidth('空格') * ks; rx -= kwSpc;
        paintKeyCap(g, '空格', Math.round(rx), Math.round(footY - (KEYCAP_H * ks) / 2), ks, n >= [...full].length);
      }
    }
    const hd = BODY_FONT.current !== 'pixel';
    if (!this.boxTex || resized || this.boxW !== cw || this.boxH !== ch) {
      this.boxTex?.dispose();
      this.boxTex = new THREE.CanvasTexture(c);
      this.boxTex.generateMipmaps = false; this.boxTex.colorSpace = THREE.SRGBColorSpace;
      this.boxTex.magFilter = this.boxTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      const fm = (this.box.material as THREE.MeshBasicMaterial[])[4]; fm.map = this.boxTex; fm.needsUpdate = true;
      this.boxW = cw; this.boxH = ch;
    } else {
      this.boxTex.magFilter = this.boxTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.boxTex.needsUpdate = true;
    }
  }
  update(dt: number) {
    // Always decay any flash triggered by dialogue action/emphasis even after dialogue closes (prevents 0.22 white veil lingering into combat!)
    if (!FX.flashOn) {
      this.flashLeft = 0;
      GRADE.flash = 0;
    } else if (this.flashLeft > 0) {
      const prev = this.flashLeft;
      this.flashLeft = Math.max(0, this.flashLeft - dt * 1.8);
      if (GRADE.flash <= prev + 0.02) GRADE.flash = this.flashLeft;
    }
    // Han-seal consequence echo toast keeps animating smoothly across dialogue transitions & close!
    this.updateEcho(dt);
    if (!this.on) {
      ACTIVE_TALK.who = ''; ACTIVE_TALK.typing = false;
      this.ink.fadeOut(dt);
      if (this.outK > 0) {
        this.outK = Math.max(0, this.outK - dt * 5); this.portraits(dt, this.lastSpeaker, 0, 0);
        if (this.outK <= 0) for (const s of ['L', 'R'] as const) { const S = this.sides[s]; if (S.mesh) S.mesh.visible = false; S.who = ''; S.id = ''; }
      }
      return;
    }
    const L = this.L, line = this.lines[this.i]; if (!line) return;
    this.openT = Math.min(1, this.openT + dt * 5);
    this.t += dt;
    if (this.shakeT > 0) this.shakeT = Math.max(0, this.shakeT - dt);
    const sx = this.shakeT > 0 ? Math.round(Math.sin(this.shakeT * 95) * 4 * (this.shakeT / 0.24)) : 0;
    const sy = this.shakeT > 0 ? Math.round(Math.cos(this.shakeT * 75) * 2.5 * (this.shakeT / 0.24)) : 0;

    // Phase 3: UI-free 3D payoff breathing hold (let the 3D reach / wrist-grab / stand-up / coil play cleanly before opening the reply!)
    if (this.postBeat) {
      this.box.visible = false; this.nameMesh.visible = false; this.choiceMesh.visible = false; this.actionMesh.visible = false;
      this.ink.fadeOut(dt);
      ACTIVE_TALK.who = ''; ACTIVE_TALK.typing = false;
      this.lastSpeaker = null;
      this.portraits(dt, null, 0, 0);
      this.postBeat.t += dt;
      if (this.postBeat.t >= this.postBeat.dur) {
        const cb = this.postBeat.onComplete;
        this.postBeat = null;
        cb();
      }
      return;
    }

    // Phase 1B: Swipe / action completion lock-in burst (endpoint diamond starburst + molten-gold rail flash before vanishing!)
    if (this.actionCommit) {
      const ac = this.actionCommit;
      ac.t += dt;
      const u = Math.min(1, ac.t / Math.max(0.08, ac.dur));
      this.box.visible = false; this.nameMesh.visible = false; this.choiceMesh.visible = false;
      this.ink.fadeOut(dt);
      const uScale = uiScale(L.w, L.h, 0.72, 2.8);
      const act = ac.line.action!;
      if (act.swipe) {
        this.paintSwipeAction(act, 1, 0, uScale, u);
      } else {
        this.paintAction(act, 1, uScale);
      }
      const dir = act.swipe ?? 'right';
      const [vx, vy] = this.swipeVec(dir);
      const punch = Math.sin(Math.min(1, u / 0.35) * Math.PI) * 5 * uScale;
      const cx = Math.round(ac.cx + vx * punch);
      const cy = Math.round(ac.cy + vy * punch);
      const alpha = u > 0.68 ? Math.max(0, 1 - (u - 0.68) / 0.32) : 1;
      (this.actionMesh.material as THREE.MeshBasicMaterial).opacity = alpha;
      this.actionMesh.visible = alpha > 0.01;
      if (this.ov) { this.actionMesh.position.set(cx, -cy, 0); this.actionMesh.scale.set(this.actionW, this.actionH, 1); }
      else { L.at(cx, cy, L.px(6 * uScale), this.actionMesh.position); this.actionMesh.scale.set(L.px(this.actionW, L.px(6 * uScale)), L.px(this.actionH, L.px(6 * uScale)), 1); }
      this.lastSpeaker = null;
      this.portraits(dt, null, sx, sy);
      if (ac.t >= ac.dur) this.completeActionCommit();
      return;
    }

    // act-218 / act-225: Detroit-style directional swipe/slide gesture rail (or hold/tap plaque anchored to Attack button)
    if (line.action) {
      this.box.visible = false; this.nameMesh.visible = false; this.choiceMesh.visible = false;
      this.ink.fadeOut(dt);
      if (line.action.timeout && line.action.timeout > 0) {
        this.actionElapsed += dt;
        if (this.actionElapsed >= line.action.timeout && this.swipeFrac < 0.99) {
          this.onActionTimeout?.(line);
          this.stepNext();
          return;
        }
      }
      const uScale = uiScale(L.w, L.h, 0.72, 2.8);
      const safe = uiSafeInsets(L.w, L.h);
      if (line.action.swipe) {
        const dir = line.action.swipe;
        const [vx, vy] = this.swipeVec(dir);
        let drive = 0;
        if (this.swipeKeyDir === dir) {
          drive = 1;
        } else {
          const pProj = this.swipePadVec.x * vx + this.swipePadVec.y * vy;
          if (pProj > 0.32) drive = Math.min(1.25, (pProj - 0.22) / 0.65);
        }
        if (drive > 0) {
          const dur = line.action.dur ?? 0.28;
          this.setSwipeFrac(this.swipeFrac + (dt / dur) * drive);
          if (this.swipeFrac >= 1) { this.finishAction(); return; }
        } else if (!this.swipeDrag?.active && this.swipeFrac > 0) {
          this.setSwipeFrac(this.swipeFrac - dt * 3.8);
        }
        if (this.swipeNudgeT > 0) this.swipeNudgeT = Math.max(0, this.swipeNudgeT - dt);
        this.onActionProgress?.(this.swipeFrac, line);
        const nudgeBump = this.swipeNudgeT > 0 ? Math.sin((this.swipeNudgeT / 0.62) * Math.PI) * 0.24 : 0;
        this.paintSwipeAction(line.action, this.swipeFrac, nudgeBump, uScale, -1);
        const horiz = dir === 'right' || dir === 'left';
        const touchUI = isTouchLayout(PAD.device);
        let cx: number, cy: number;
        if (touchUI) {
          // Anchor directly to the real right-thumb combat arc (Attack button resting spot, clear of right/bottom screen bezels & OS gestures!)
          const a = this.actionAnchor;
          const ax = a && a.size > 0 ? a.x : L.w - safe.right - Math.round(104 * uScale);
          const ay = a && a.size > 0 ? a.y : L.h - safe.bottom - Math.round(96 * uScale);
          if (horiz) {
            cx = Math.round(ax - Math.round(44 * uScale));
            cy = Math.round(ay - Math.round(8 * uScale));
          } else {
            // Vertical rail sits on the right edge of the plaque: align its bottom start knob right onto the thumb's Attack resting spot!
            const railRightInset = Math.round(28 * uScale);
            cx = Math.round(ax + railRightInset - this.actionW / 2);
            cy = Math.round(ay - this.actionH * 0.34);
          }
          const padR = Math.max(36, Math.round(46 * uScale));
          const padB = Math.max(34, Math.round(42 * uScale));
          cx = Math.max(Math.round(safe.left + this.actionW / 2 + 16), Math.min(Math.round(L.w - safe.right - padR - this.actionW / 2), cx));
          cy = Math.max(Math.round(safe.top + this.actionH / 2 + 16), Math.min(Math.round(L.h - safe.bottom - padB - this.actionH / 2), cy));
        } else {
          cx = horiz ? Math.round(L.w * 0.5) : Math.round(L.w * 0.70);
          cy = horiz ? Math.round(L.h * 0.80) : Math.round(L.h * 0.60);
          cx = Math.max(Math.round(safe.left + this.actionW / 2 + 14), Math.min(Math.round(L.w - safe.right - this.actionW / 2 - 14), cx));
          cy = Math.max(Math.round(safe.top + this.actionH / 2 + 12), Math.min(Math.round(L.h - safe.bottom - this.actionH / 2 - 12), cy));
        }
        this.actionLast = { cx, cy };
        this.actionBox = { x0: cx - this.actionW / 2, y0: cy - this.actionH / 2, x1: cx + this.actionW / 2, y1: cy + this.actionH / 2 };
        (this.actionMesh.material as THREE.MeshBasicMaterial).opacity = 1;
        this.actionMesh.visible = true;
        if (this.ov) { this.actionMesh.position.set(cx, -cy, 0); this.actionMesh.scale.set(this.actionW, this.actionH, 1); }
        else { L.at(cx, cy, L.px(6 * uScale), this.actionMesh.position); this.actionMesh.scale.set(L.px(this.actionW, L.px(6 * uScale)), L.px(this.actionH, L.px(6 * uScale)), 1); }
        this.lastSpeaker = null;
        this.portraits(dt, null, sx, sy);
        return;
      }
      const holdNeed = line.action.hold ?? 0;
      if (holdNeed > 0) {
        this.actionHoldT = this.actionHolding ? this.actionHoldT + dt : Math.max(0, this.actionHoldT - dt * 2.5);
        if (this.actionHoldT >= holdNeed) { this.finishAction(); return; }
      }
      const frac = holdNeed > 0 ? Math.min(1, this.actionHoldT / holdNeed) : 0;
      this.onActionProgress?.(frac, line);
      this.paintAction(line.action, frac, uScale);
      const anchor = this.actionAnchor;
      let cx: number, cy: number;
      if (anchor && anchor.size > 0) {
        const gap = Math.round(Math.max(12, 16 * uScale));
        cx = Math.round(anchor.x - anchor.size * 0.58 - gap - this.actionW / 2);
        cy = Math.round(anchor.y);
        // Clamp safely inside viewport if attack button is near center (PC horizontal dock)
        cx = Math.max(Math.round(safe.left + this.actionW / 2 + 12), Math.min(Math.round(L.w - safe.right - this.actionW / 2 - 12), cx));
        if (Math.abs(cx - anchor.x) < (this.actionW + anchor.size) * 0.45) {
          // Sit cleanly directly above the real Attack button if PC dock is centered horizontally
          cx = Math.round(anchor.x);
          cy = Math.round(anchor.y - anchor.size * 0.62 - this.actionH / 2 - Math.max(12, 16 * uScale));
        }
        cy = Math.max(Math.round(safe.top + this.actionH / 2 + 10), Math.min(Math.round(L.h - safe.bottom - this.actionH / 2 - 10), cy));
      } else {
        cx = Math.round(L.w * 0.68);
        cy = Math.round(L.h * 0.78);
      }
      this.actionLast = { cx, cy };
      this.actionBox = { x0: cx - this.actionW / 2, y0: cy - this.actionH / 2, x1: cx + this.actionW / 2, y1: cy + this.actionH / 2 };
      (this.actionMesh.material as THREE.MeshBasicMaterial).opacity = 1;
      this.actionMesh.visible = true;
      if (this.ov) { this.actionMesh.position.set(cx, -cy, 0); this.actionMesh.scale.set(this.actionW, this.actionH, 1); }
      else { L.at(cx, cy, L.px(6 * uScale), this.actionMesh.position); this.actionMesh.scale.set(L.px(this.actionW, L.px(6 * uScale)), L.px(this.actionH, L.px(6 * uScale)), 1); }
      this.lastSpeaker = null;
      this.portraits(dt, null, sx, sy);
      return;
    }
    this.actionMesh.visible = false;

    // character reveal with punctuation micro-pauses
    const fullChars = [...t(line.text)], total = fullChars.length;
    if (this.shown < total) {
      const rate = CPS * (language === 'en' ? 2.1 : 1) * (line.who === 'act' ? 0.82 : 1);
      this.charBudget += dt * rate;
      while (this.shown < total && this.charBudget >= 1) {
        const ch = fullChars[this.shown];
        const cost = 1 + pauseWeight(ch);
        if (this.charBudget < cost && this.shown > 0) break;
        this.charBudget -= cost;
        this.shown++;
        // subtle tactile tick on unvoiced / mute lines
        if (!audio.voicing && pauseWeight(ch) === 0 && ch !== '（' && ch !== '）' && ch !== ' ') {
          this.tickCount++;
          if (this.tickCount % 3 === 1) cue('textTick', 0.28);
        }
      }
      if (this.shown >= total && line.choices?.length && !this.choiceCommit) this.openChoices(line);
    } else if (line.choices?.length && !this.choiceCommit) {
      if (!this.choiceOpen) this.openChoices(line);
      if (line.timer && line.timer > 0) {
        this.choiceTimer = Math.max(0, this.choiceTimer - dt);
        if (this.choiceTimer <= 0) { this.pickChoice(line.defaultChoice ?? 0); return; }
      }
    } else if (this.autoPlay && !this.choiceCommit) {
      // wait until voice finishes + short breathing pause, then advance automatically
      if (!audio.voicing) {
        this.autoWait += dt;
        const hold = Math.max(0.75, Math.min(2.2, total * 0.045));
        if (this.autoWait >= hold) { this.advance(); return; }
      }
    }

    // long-press skip entire conversation (0.65 s hold)
    const uScale = uiScale(L.w, L.h, 0.72, 2.8);
    const safe = uiSafeInsets(L.w, L.h);
    this.holdT = this.holding ? this.holdT + dt : Math.max(0, this.holdT - dt * 3.5);
    this.skipRing.visible = this.holdT > 0.14;
    if (this.skipRing.visible) {
      const step = Math.max(1, Math.min(16, Math.ceil((this.holdT / 0.65) * 16)));
      if (step !== this.skipStep) { this.skipStep = step; paintPixelSkipRing(this.skipCanvas, step); this.skipTex.needsUpdate = true; }
      L.at(L.w - Math.max(Math.round(34 * uScale), safe.right + 24), L.h - Math.max(Math.round(34 * uScale), safe.bottom + 24), 0, this.skipRing.position); this.skipRing.scale.setScalar(L.px(Math.round(32 * uScale)));
    }
    if (this.holdT >= 0.65) { this.skipAll(); return; }

    const fpx0 = fontPx(uScale);
    const padH = Math.round(20 * uScale), padTop = Math.round(16 * uScale);
    const wPx = Math.round(Math.min(L.w - safe.left - safe.right - 36, Math.max(420 * uScale, fpx0 * 17 + padH * 2), 540 * uScale));
    const rowsFit = Math.max(1, Math.ceil(bodyW(t(line.text), fpx0) / Math.max(1, wPx - padH * 2)));
    const rows = Math.min(4, Math.max(2, rowsFit));
    const footExtra = PAD.device === 'touch' ? Math.round(10 * uScale) : Math.round(34 * uScale);
    const hPx = Math.round(padTop + rows * Math.round(fpx0 * 1.38) + Math.round(12 * uScale) + footExtra);
    const narr = line.who === 'act';
    ACTIVE_TALK.who = narr ? '' : line.who;
    ACTIVE_TALK.typing = !narr && (this.shown < total || !!audio.voicing);
    this.box.visible = !narr;
    this.ink.set(narr, line, this.shown, total, dt, sx, sy);
    const sp = CAST[line.who];
    if (!narr) {
      const key = `${SKIN.id}|${this.i}|${this.shown}|${this.shown >= total ? 1 : 0}|${wPx}|${hPx}|${uScale.toFixed(2)}|${BODY_FONT.version}|${PAD.device}|${PAD.family}|${this.autoPlay ? 1 : 0}|${language}`;
      if (key !== this.drawn) { this.drawn = key; this.paint(line, this.shown, wPx, hPx, uScale); }
      // Gently bias box away from a solo portrait so it never covers the speaker; center cleanly when both sides are present
      const hasL = !!this.sides.L.who, hasR = !!this.sides.R.who;
      const sideShift = hasL && !hasR ? L.w * 0.08 : hasR && !hasL ? -L.w * 0.08 : 0;
      const safeCenterX = safe.left + (L.w - safe.left - safe.right) * 0.5;
      const boxCx = Math.round(Math.max(safe.left + wPx / 2 + 8, Math.min(L.w - safe.right - wPx / 2 - 8, safeCenterX + sideShift)));
      const y = L.h - hPx / 2 - Math.max(10 * uScale, L.h * 0.025, safe.bottom + 6) + (1 - this.openT) * 28 * uScale + sy;
      L.at(boxCx + sx, y, 0, this.box.position); this.box.scale.set(L.px(wPx), L.px(hPx), L.px(Math.round(8 * uScale)));
      const speakerName = sp?.name ?? line.who;
      const right = sp?.side === 'R';
      if (speakerName) {
        this.paintNamePlaque(speakerName, right, uScale);
        const edgeInset = Math.round(12 * uScale);
        const nx = right
          ? boxCx + wPx / 2 - this.nameW / 2 - edgeInset + sx
          : boxCx - wPx / 2 + this.nameW / 2 + edgeInset + sx;
        const ny = y - hPx / 2 - this.nameH * 0.34;
        L.at(nx, ny, L.px(6 * uScale), this.nameMesh.position);
        this.nameMesh.scale.set(L.px(this.nameW, L.px(6 * uScale)), L.px(this.nameH, L.px(6 * uScale)), 1);
        this.nameMesh.visible = true;
      } else {
        this.nameMesh.visible = false;
      }
      // act-218 / act-219: Codex-matched large pixel choice plaques centered cleanly in the open courtyard gap ABOVE the dialogue box & strictly BETWEEN portraits (zero overlap with faces or dialogue box!)
      if (this.choiceCommit && line.choices?.length) {
        const cc = this.choiceCommit;
        cc.t += dt;
        const u = Math.min(1, cc.t / Math.max(0.08, cc.dur));
        this.paintChoices(line.choices, cc.hasTimer ? cc.timerFrac : -1, cc.wPx, uScale, { idx: cc.idx, u });
        const punchY = -Math.round(Math.sin(Math.min(1, u / 0.36) * Math.PI) * 3.5 * uScale);
        const alpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
        (this.choiceMesh.material as THREE.MeshBasicMaterial).opacity = alpha;
        this.choiceMesh.visible = alpha > 0.01;
        const choiceCx = cc.cx, choiceCy = cc.cy + punchY;
        if (this.ov) { this.choiceMesh.position.set(choiceCx, -choiceCy, 0); this.choiceMesh.scale.set(this.choiceW, this.choiceH, 1); }
        else { L.at(choiceCx, choiceCy, L.px(7 * uScale), this.choiceMesh.position); this.choiceMesh.scale.set(L.px(this.choiceW, L.px(7 * uScale)), L.px(this.choiceH, L.px(7 * uScale)), 1); }
        if (cc.t >= cc.dur) {
          this.completeChoiceCommit();
          return;
        }
      } else if (this.choiceOpen && line.choices?.length) {
        const timerFrac = line.timer && line.timer > 0 ? Math.max(0, Math.min(1, this.choiceTimer / line.timer)) : -1;
        // Keep choice plaques inside the clean open horizontal window between both portraits (<=36% width when both sides visible)
        const maxWFrac = hasL && hasR ? 0.355 : 0.42;
        const cwWant = Math.round(Math.min(L.w - safe.left - safe.right - 40, Math.max(296, Math.min(L.w * maxWFrac, 456 * uScale))));
        this.paintChoices(line.choices, timerFrac, cwWant, uScale);
        const topOfBox = y - hPx / 2 - Math.max(this.nameH * 0.85, Math.round(18 * uScale)) - Math.round(10 * uScale);
        const topSafe = Math.max(safe.top + 10, Math.round(L.h * 0.05));
        const availH = Math.max(this.choiceH, topOfBox - topSafe);
        const choiceCy = Math.round(topSafe + availH * 0.44);
        const portraitBias = hasL && hasR ? -L.w * 0.015 : hasL ? L.w * 0.06 : hasR ? -L.w * 0.06 : 0;
        const choiceCx = Math.round(Math.max(safe.left + this.choiceW / 2 + 10, Math.min(L.w - safe.right - this.choiceW / 2 - 10, safeCenterX + portraitBias)));
        this.choiceLast = { cx: choiceCx, cy: choiceCy, wPx: cwWant, hasTimer: timerFrac >= 0, timerFrac };
        (this.choiceMesh.material as THREE.MeshBasicMaterial).opacity = 1;
        this.choiceMesh.visible = true;
        if (this.ov) { this.choiceMesh.position.set(choiceCx, -choiceCy, 0); this.choiceMesh.scale.set(this.choiceW, this.choiceH, 1); }
        else { L.at(choiceCx, choiceCy, L.px(7 * uScale), this.choiceMesh.position); this.choiceMesh.scale.set(L.px(this.choiceW, L.px(7 * uScale)), L.px(this.choiceH, L.px(7 * uScale)), 1); }
        this.updateChoiceBoxes(line.choices.length, choiceCx, choiceCy, timerFrac >= 0);
      } else {
        this.choiceMesh.visible = false;
      }
    } else {
      this.nameMesh.visible = false;
      this.choiceMesh.visible = false;
    }
    this.lastSpeaker = line.who === 'act' ? null : sp?.side ?? null;
    this.portraits(dt, this.lastSpeaker, sx, sy);
  }
  private updateChoiceBoxes(n: number, cx: number, cy: number, hasTimer: boolean) {
    const topY = cy - this.choiceH / 2;
    const leftX = cx - this.choiceW / 2;
    const timerPad = hasTimer ? this.choiceTimerH : 0;
    this.choiceBoxes = [];
    for (let i = 0; i < n; i++) {
      const y0 = topY + timerPad + i * (this.choiceRowH + this.choiceGapY);
      this.choiceBoxes.push({ x0: leftX, y0, x1: leftX + this.choiceW, y1: y0 + this.choiceRowH });
    }
  }
  /** Helper: draw a crisp stepped pixel diamond centered at (cx, cy) */
  private fillPixelDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, hollow = false, holeCol = '#14111c') {
    g.fillStyle = col;
    for (let dy = -r; dy <= r; dy++) {
      const sp = r - Math.abs(dy);
      g.fillRect(cx - sp, cy + dy, sp * 2 + 1, 1);
    }
    if (hollow && r >= 3) {
      const ir = Math.max(1, r - Math.max(2, Math.round(r * 0.42)));
      g.fillStyle = holeCol;
      for (let dy = -ir; dy <= ir; dy++) {
        const sp = ir - Math.abs(dy);
        g.fillRect(cx - sp, cy + dy, sp * 2 + 1, 1);
      }
    }
  }
  private paintChoices(choices: ChoiceOption[], timerFrac: number, wPx: number, uScale: number, commit?: { idx: number; u: number }) {
    const dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const timerQ = timerFrac >= 0 ? Math.round(timerFrac * 48) : -1;
    const commitQ = commit ? `${commit.idx}:${Math.round(commit.u * 24)}` : '';
    // Generous touch/PC row height (>= 48 CSS px even on 932x430 mobile!) without crowding the dialogue box
    const maxStackH = Math.max(160, Math.round(this.L.h * 0.56));
    const timerCss = timerFrac >= 0 ? Math.max(24, Math.round(30 * uScale)) : 0;
    const gapCss = Math.max(8, Math.round(12 * uScale));
    const rawRowCss = Math.max(48, Math.round(62 * uScale));
    const fitRowCss = Math.floor((maxStackH - timerCss - Math.max(0, choices.length - 1) * gapCss) / Math.max(1, choices.length));
    const rowCss = Math.max(42, Math.min(rawRowCss, fitRowCss));
    const key = `${this.i}|${this.choiceSel}|${timerQ}|${commitQ}|${wPx}|${rowCss}|${uScale.toFixed(2)}|${dpr}|${PAD.device}|${language}`;
    if (key === this.choiceKey) return;
    this.choiceKey = key;
    this.choiceRowH = rowCss;
    this.choiceGapY = gapCss;
    this.choiceTimerH = timerCss;
    const rowH = Math.round(rowCss * dpr);
    const gapY = Math.round(gapCss * dpr);
    const timerPad = Math.round(timerCss * dpr);
    const cw = Math.round(wPx * dpr);
    const ch = timerPad + choices.length * rowH + Math.max(0, choices.length - 1) * gapY;
    const c = this.choiceCanvas;
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);
    const u = Math.max(1, Math.round(2 * Math.max(0.85, uScale) * dpr));

    // Top bidirectional stepped-pixel gold/crimson countdown bar with center diamond (fades cleanly once committed)
    if (timerFrac >= 0) {
      g.save();
      if (commit) g.globalAlpha = Math.max(0, 1 - commit.u * 2.8);
      const barY = Math.round(timerPad * 0.36);
      const barH = Math.max(4 * u, Math.round(10 * uScale * dpr));
      const barW = Math.round(cw * 0.92);
      const barX = Math.round((cw - barW) / 2);
      // Dark iron outer frame
      g.fillStyle = '#07060b';
      g.fillRect(barX - u, barY - u, barW + u * 2, barH + u * 2);
      g.fillStyle = '#7e683e';
      g.fillRect(barX, barY, barW, u);
      g.fillRect(barX, barY + barH - u, barW, u);
      g.fillStyle = '#22151b';
      g.fillRect(barX + u, barY + u, barW - u * 2, barH - u * 2);
      // Symmetrically shrinking inner fill (crimson urgent outer tips + bright antique gold core)
      const innerMax = barW - u * 2;
      const fillW = Math.max(0, Math.round(innerMax * timerFrac));
      if (fillW > 0) {
        const fx = Math.round(cw / 2 - fillW / 2);
        const urgent = timerFrac < 0.32;
        g.fillStyle = urgent ? '#c43428' : '#b8322a';
        g.fillRect(fx, barY + u, fillW, barH - u * 2);
        const goldW = urgent ? Math.round(fillW * 0.35) : Math.round(fillW * 0.62);
        const gx = Math.round(cw / 2 - goldW / 2);
        g.fillStyle = urgent ? '#f0a054' : '#e8c268';
        g.fillRect(gx, barY + u, goldW, barH - u * 2);
        g.fillStyle = '#fff0b8';
        g.fillRect(gx, barY + u, goldW, Math.max(1, Math.round((barH - u * 2) * 0.38)));
      }
      // Center stepped antique-gold hollow diamond
      const dR = Math.max(Math.round(barH * 0.95), 5 * u);
      const dCy = barY + Math.round(barH / 2);
      this.fillPixelDiamond(g, Math.round(cw / 2), dCy, dR + u, '#07060b');
      this.fillPixelDiamond(g, Math.round(cw / 2), dCy, dR, '#f2d282', true, '#18131d');
      this.fillPixelDiamond(g, Math.round(cw / 2), dCy, Math.max(2, Math.round(dR * 0.32)), '#fff4cc');
      g.restore();
    }

    const fpx = Math.round(Math.max(19, Math.min(26, rowCss * 0.44)) * dpr);
    const tagPx = Math.round(Math.max(15, Math.min(20, rowCss * 0.33)) * dpr);
    const ks = Math.max(1, Math.round(Math.max(1.15, 1.35 * uScale) * dpr));
    choices.forEach((opt, idx) => {
      const isChosen = commit ? idx === commit.idx : false;
      const isDimmed = commit ? idx !== commit.idx : false;
      const dimAlpha = isDimmed ? Math.max(0, 1 - commit!.u * 2.5) : 1;
      if (dimAlpha <= 0.02) return;
      g.save();
      g.globalAlpha = dimAlpha;
      const ry = timerPad + idx * (rowH + gapY);
      const active = commit ? isChosen : idx === this.choiceSel;
      const flashK = isChosen ? Math.max(0, 1 - commit!.u * 1.45) : 0;
      drawPixelPlaque(g, 0, ry, cw, rowH, u, {
        active,
        bg: isChosen ? '#261b24' : active ? '#18141f' : '#12101a',
        hi: isChosen ? '#443038' : active ? '#2c2436' : '#1b1824',
        border: '#06050a',
        inner: isChosen ? '#fff2b0' : active ? '#f0cf7a' : '#686070',
        accent: isChosen ? '#fffbe0' : active ? '#ffeaa8' : '#8a7e6e',
        rivets: true,
        accentBar: active ? (isChosen ? '#e84836' : EDGE_R) : undefined,
      });
      // Subtle diagonal golden sheen across focused plaque, or crisp lock-in gold sweep on commit!
      if (isChosen) {
        const cu = commit!.u;
        if (flashK > 0.02) {
          g.fillStyle = `rgba(255, 236, 168, ${(0.28 * flashK).toFixed(2)})`;
          g.fillRect(u * 3, ry + u * 2, cw - u * 6, rowH - u * 4);
        }
        const bandW = Math.round(cw * 0.24);
        const bx = Math.round(-bandW + (cw + bandW * 1.4) * Math.min(1, cu * 1.35));
        g.save();
        g.beginPath();
        g.rect(u * 3, ry + u * 2, cw - u * 6, rowH - u * 4);
        g.clip();
        g.fillStyle = 'rgba(255, 248, 210, 0.34)';
        g.fillRect(bx, ry + u * 2, bandW, rowH - u * 4);
        g.fillStyle = 'rgba(255, 252, 235, 0.55)';
        g.fillRect(bx + Math.round(bandW * 0.35), ry + u * 2, Math.max(u * 2, Math.round(bandW * 0.22)), rowH - u * 4);
        g.restore();
      } else if (active) {
        g.fillStyle = 'rgba(240, 207, 122, 0.08)';
        g.fillRect(u * 4, ry + u * 2, Math.round(cw * 0.42), rowH - u * 4);
      }
      const midY = ry + Math.round(rowH / 2);
      let lx = Math.round(Math.max(20, 24 * uScale) * dpr);
      // Focused row gets crisp double antique-gold pixel diamond cursor (Codex mockup)
      if (active) {
        const dr = Math.max(3, Math.round(4.5 * Math.max(0.85, uScale) * dpr));
        this.fillPixelDiamond(g, lx + dr, midY, dr, isChosen ? '#fff8cc' : '#f2d282', true, '#241a18');
        this.fillPixelDiamond(g, lx + dr * 3 + u, midY, dr, '#fff8d4', true, isChosen ? '#b82e22' : '#64201a');
        lx += dr * 4 + Math.round(12 * uScale * dpr);
      }
      // Keyboard-only crisp square keycap [1]/[2]/[3] (hidden on touch/pad!)
      if (PAD.device === 'key') {
        const cap = String(idx + 1);
        const kw = keyCapWidth(cap) * ks;
        paintKeyCap(g, cap, lx, Math.round(midY - (KEYCAP_H * ks) / 2), ks, active);
        lx += kw + Math.round(12 * uScale * dpr);
      }
      // Han-style bordered seal box (vermilion stamp flash when committed!)
      if (opt.tag) {
        const tagStr = t(opt.tag);
        const padT = Math.round(8 * Math.max(0.85, uScale) * dpr);
        const tw = bodyW(tagStr, tagPx) + padT * 2;
        const th = Math.round(tagPx * 1.42);
        const ty = Math.round(midY - th / 2);
        const isSilent = opt.tag === '沉默' || opt.tag === '孤冷';
        const sealBg = isChosen ? '#c42f24' : active ? '#8e241e' : isSilent ? '#20242e' : '#2c231a';
        const sealRim = isChosen ? '#fff0a8' : active ? '#f07c64' : isSilent ? '#7e8898' : '#b89452';
        const sealTxt = isChosen ? '#ffffff' : active ? '#fff4dc' : isSilent ? '#c4ccd8' : '#e0c488';
        g.fillStyle = '#07050a';
        g.fillRect(lx - u, ty - u, tw + u * 2, th + u * 2);
        g.fillStyle = sealBg;
        g.fillRect(lx, ty, tw, th);
        g.fillStyle = sealRim;
        g.fillRect(lx, ty, tw, u);
        g.fillRect(lx, ty + th - u, tw, u);
        g.fillRect(lx, ty, u, th);
        g.fillRect(lx + tw - u, ty, u, th);
        // 4-corner vermilion seal stamp impact sparks on commit!
        if (isChosen && commit!.u < 0.72) {
          const sp = Math.round((1 + commit!.u * 3.5) * u);
          g.fillStyle = '#fff5c8';
          g.fillRect(lx - sp, ty - sp, u * 2, u); g.fillRect(lx - sp, ty - sp, u, u * 2);
          g.fillRect(lx + tw + sp - u * 2, ty - sp, u * 2, u); g.fillRect(lx + tw + sp - u, ty - sp, u, u * 2);
          g.fillRect(lx - sp, ty + th + sp - u, u * 2, u); g.fillRect(lx - sp, ty + th + sp - u * 2, u, u * 2);
          g.fillRect(lx + tw + sp - u * 2, ty + th + sp - u, u * 2, u); g.fillRect(lx + tw + sp - u, ty + th + sp - u * 2, u, u * 2);
        }
        bodyText(g, tagStr, lx + padT, Math.round(midY - tagPx / 2), tagPx, sealTxt, 'left', '#07050b');
        lx += tw + Math.round(14 * Math.max(0.85, uScale) * dpr);
      }
      bodyText(g, t(opt.label), lx, Math.round(midY - fpx / 2), fpx, isChosen ? '#ffffff' : active ? '#fff8e6' : '#ded6c8', 'left', '#07050b');
      // Right-end golden pixel star burst locking in the chosen plaque!
      if (isChosen) {
        const starX = cw - Math.round(22 * uScale * dpr);
        const burstR = Math.round((4 + commit!.u * 6) * Math.max(0.85, uScale) * dpr);
        this.fillPixelDiamond(g, starX, midY, Math.max(3, Math.round(5 * uScale * dpr)), '#fff4c4');
        this.fillPixelDiamond(g, starX, midY, Math.max(2, Math.round(2.5 * uScale * dpr)), '#b82e22');
        g.fillStyle = '#fffbe4';
        g.fillRect(starX - burstR, midY - Math.floor(u / 2), burstR * 2, u);
        g.fillRect(starX - Math.floor(u / 2), midY - burstR, u, burstR * 2);
      }
      g.restore();
    });
    const hd = BODY_FONT.current !== 'pixel';
    if (!this.choiceTex || resized) {
      this.choiceTex?.dispose();
      this.choiceTex = new THREE.CanvasTexture(c);
      this.choiceTex.colorSpace = THREE.SRGBColorSpace; this.choiceTex.generateMipmaps = false;
      this.choiceTex.magFilter = this.choiceTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      (this.choiceMesh.material as THREE.MeshBasicMaterial).map = this.choiceTex;
      (this.choiceMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    } else {
      this.choiceTex.magFilter = this.choiceTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.choiceTex.needsUpdate = true;
    }
    this.choiceW = cw / dpr; this.choiceH = ch / dpr;
  }
  /** act-219: Sleek Han-style verb plaque anchored directly beside the REAL bottom-right Attack button (NO fake floating sword!) */
  private paintAction(act: { verb: string; hold?: number }, frac: number, uScale: number) {
    const dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const fq = Math.round(frac * 36);
    const pulse = Math.round(Math.sin(this.t * 5.5) * 2);
    const key = `${act.verb}|${act.hold ?? 0}|${fq}|${pulse}|${uScale.toFixed(2)}|${dpr}|${PAD.device}|${language}`;
    if (key === this.actionKey) return;
    this.actionKey = key;
    const isHold = !!(act.hold && act.hold > 0);
    const s = Math.max(0.82, uScale);
    const fpx = Math.round(Math.max(22, 27 * s) * dpr);
    const sealPx = Math.round(Math.max(13, 15 * s) * dpr);
    const verb = t(act.verb);
    const sealText = t(
      PAD.device === 'touch'
        ? (isHold ? '长按攻击' : '点击攻击')
        : (isHold ? '长按' : '点按'),
    );
    const padX = Math.round(22 * s * dpr);
    const topSealH = Math.round(sealPx * 1.48);
    const bodyH = Math.round(fpx * 1.45) + Math.round(24 * s * dpr) + (isHold ? Math.round(14 * s * dpr) : 0);
    const verbW = bodyW(verb, fpx);
    const sealW = bodyW(sealText, sealPx) + Math.round(18 * s * dpr);
    const chevW = Math.round(16 * s * dpr);
    const cw = Math.max(Math.round(210 * s * dpr), padX * 2 + verbW + chevW + Math.round(10 * s * dpr), sealW + Math.round(40 * s * dpr));
    const topOff = Math.round(topSealH * 0.55);
    const ch = topOff + bodyH;
    const c = this.actionCanvas;
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);
    const u = Math.max(1, Math.round(2 * s * dpr));
    // Double-gold chamfered dark-ink main plaque
    drawPixelPlaque(g, 0, topOff, cw, bodyH, u, {
      active: true, bg: '#14111c', hi: '#251e30', border: '#06050a',
      inner: pulse >= 0 ? '#f0cf7a' : '#c89e48', accent: '#ffeaa8', rivets: true,
    });
    // Top raised vermilion mini-seal ("长按"/"长按攻击" or "点按"/"点击攻击")
    const sx = Math.round((cw - sealW) / 2);
    g.fillStyle = '#07050a';
    g.fillRect(sx - u, 0, sealW + u * 2, topSealH + u);
    g.fillStyle = '#92241d';
    g.fillRect(sx, u, sealW, topSealH - u);
    g.fillStyle = '#f0a070';
    g.fillRect(sx, u, sealW, u);
    g.fillRect(sx, topSealH - u, sealW, u);
    g.fillRect(sx, u, u, topSealH - u);
    g.fillRect(sx + sealW - u, u, u, topSealH - u);
    bodyText(g, sealText, Math.round(cw / 2), Math.round(topSealH * 0.5 - sealPx * 0.48) + Math.round(u * 0.5), sealPx, '#fff4dc', 'center', '#07050b');
    // Bold crisp ivory verb + right-pointing golden pixel chevron toward the real Attack button
    const textCenterY = topOff + Math.round((bodyH - (isHold ? 12 * s * dpr : 0)) * 0.54);
    const vx = Math.round((cw - verbW - chevW) / 2);
    bodyText(g, verb, vx, Math.round(textCenterY - fpx / 2), fpx, '#fff6e4', 'left', '#07050b');
    // Stepped pixel right-chevron pointing to the real bottom-right Attack button
    const cx0 = vx + verbW + Math.round(10 * s * dpr) + (pulse > 0 ? u : 0);
    const cr = Math.max(3, Math.round(5 * s * dpr));
    g.fillStyle = '#f2d282';
    for (let dy = -cr; dy <= cr; dy++) {
      const len = cr - Math.abs(dy) + 1;
      g.fillRect(cx0, textCenterY + dy, Math.max(u, len), 1);
    }
    // Integrated horizontal stepped-pixel golden charge bar for hold beats
    if (isHold) {
      const barY = ch - u * 5;
      const barH = u * 2;
      const barW = cw - padX * 2;
      g.fillStyle = '#09070e';
      g.fillRect(padX - u, barY - u, barW + u * 2, barH + u * 2);
      g.fillStyle = '#241e2c';
      g.fillRect(padX, barY, barW, barH);
      if (frac > 0) {
        const fw = Math.round(barW * frac);
        g.fillStyle = '#e8be58';
        g.fillRect(padX, barY, fw, barH);
        g.fillStyle = '#fff4c8';
        g.fillRect(padX, barY, fw, Math.max(1, Math.round(barH / 2)));
        // Crisp white-gold pixel spark cross at the charge tip
        const tipX = padX + fw, tipY = barY + Math.round(barH / 2);
        g.fillStyle = '#fffaf0';
        g.fillRect(tipX - u * 2, tipY, u * 4, u);
        g.fillRect(tipX, tipY - u * 2, u, u * 4);
      }
    }
    const hd = BODY_FONT.current !== 'pixel';
    if (!this.actionTex || resized) {
      this.actionTex?.dispose();
      this.actionTex = new THREE.CanvasTexture(c);
      this.actionTex.colorSpace = THREE.SRGBColorSpace; this.actionTex.generateMipmaps = false;
      this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      (this.actionMesh.material as THREE.MeshBasicMaterial).map = this.actionTex;
      (this.actionMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    } else {
      this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.actionTex.needsUpdate = true;
    }
    this.actionW = cw / dpr; this.actionH = ch / dpr;
  }
  /** Helper: draw a crisp stepped pixel directional chevron centered at (cx, cy) */
  private fillPixelChevron(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, dir: SwipeDir, col: string, thick = 2) {
    g.fillStyle = col;
    for (let i = -r; i <= r; i++) {
      const d = r - Math.abs(i);
      if (dir === 'right') g.fillRect(cx - Math.round(r * 0.5) + d, cy + i, thick, 1);
      else if (dir === 'left') g.fillRect(cx + Math.round(r * 0.5) - d - thick + 1, cy + i, thick, 1);
      else if (dir === 'up') g.fillRect(cx + i, cy + Math.round(r * 0.5) - d - thick + 1, 1, thick);
      else g.fillRect(cx + i, cy - Math.round(r * 0.5) + d, 1, thick);
    }
  }
  /** Helper: draw a crisp stepped-pixel 8-ray starburst + diamond shockwave when a swipe locks into its destination socket */
  private paintSwipeBurst(g: CanvasRenderingContext2D, cx: number, cy: number, baseR: number, u: number, commitU: number) {
    const cu = Math.max(0, Math.min(1, commitU));
    const ringR = Math.round(baseR * (1.15 + cu * 1.45));
    const rayLen = Math.round(baseR * (1.2 + (1 - Math.abs(cu - 0.35) * 1.2) * 1.45));
    // Hollow expanding golden-ivory stepped diamond shockwave
    g.fillStyle = cu < 0.45 ? '#fffbe6' : '#ffd872';
    for (let dy = -ringR; dy <= ringR; dy++) {
      const sp = ringR - Math.abs(dy);
      g.fillRect(cx - sp, cy + dy, u, 1);
      g.fillRect(cx + sp - u + 1, cy + dy, u, 1);
    }
    // Crisp cardinal ivory-gold slash cross
    g.fillStyle = '#ffffff';
    g.fillRect(cx - rayLen, cy - Math.floor(u / 2), rayLen * 2, u);
    g.fillRect(cx - Math.floor(u / 2), cy - rayLen, u, rayLen * 2);
    // Stepped diagonal sparks shooting outward
    const diag = Math.round(ringR * 0.68);
    g.fillStyle = '#ffe588';
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      g.fillRect(cx + dx * diag - Math.floor(u / 2), cy + dy * diag - Math.floor(u / 2), u * 2, u * 2);
    }
  }
  /** act-225: Detroit-style forged-iron & antique-gold pixel swipe/slide gesture rail (horizontal or vertical) with device-adaptive prompt */
  private paintSwipeAction(act: ActionSpec, frac: number, nudgeBump: number, uScale: number, commitU = -1) {
    const dir = act.swipe ?? 'right';
    const dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const eff = commitU >= 0 ? 1 : Math.max(0, Math.min(1, Math.max(frac, nudgeBump)));
    const fq = Math.round(eff * 48);
    const cq = commitU >= 0 ? Math.round(commitU * 20) : -1;
    const animStep = Math.floor(this.t * 10) % 12;
    const nudging = nudgeBump > 0.01 ? 1 : 0;
    const touchUI = isTouchLayout(PAD.device);
    const key = `SW|${act.verb}|${dir}|${fq}|${cq}|${animStep}|${nudging}|${uScale.toFixed(2)}|${dpr}|${PAD.device}|${touchUI ? 1 : 0}|${PAD.family}|${language}`;
    if (key === this.actionKey) return;
    this.actionKey = key;

    const committed = commitU >= 0;
    const s = Math.max(0.76, uScale);
    const u = Math.max(1, Math.round(2 * s * dpr));
    const fpx = Math.round(Math.max(22, 27 * s) * dpr);
    const sealPx = Math.round(Math.max(13, 15 * s) * dpr);
    const dev = PAD.device;
    const verb = t(act.verb);
    const keyCap = dir === 'right' ? 'D' : dir === 'left' ? 'A' : dir === 'up' ? 'W' : 'S';
    const sealRaw =
      dev === 'touch'
        ? (dir === 'right' ? '向右滑动' : dir === 'left' ? '向左滑动' : dir === 'up' ? '向上滑动' : '向下滑动')
        : dev === 'pad'
          ? (dir === 'right' ? '右推摇杆' : dir === 'left' ? '左推摇杆' : dir === 'up' ? '上推摇杆' : '下推摇杆')
          : (dir === 'right' ? '向右拖曳 · 按住' : dir === 'left' ? '向左拖曳 · 按住' : dir === 'up' ? '向上拖曳 · 按住' : '向下拖曳 · 按住');
    const sealText = t(sealRaw);
    const ks = Math.max(1, Math.round(Math.max(1.05, 1.2 * s) * dpr));
    const capW = dev === 'key' ? keyCapWidth(keyCap) * ks : 0;
    const capGap = dev === 'key' ? Math.round(7 * s * dpr) : 0;
    const sealInnerW = bodyW(sealText, sealPx) + capGap + capW;
    const sealPadX = Math.round(14 * s * dpr);
    const sealW = sealInnerW + sealPadX * 2;
    const topSealH = Math.max(Math.round(sealPx * 1.56), dev === 'key' ? KEYCAP_H * ks + u * 4 : 0);
    const verbW = bodyW(verb, fpx);
    const horiz = dir === 'right' || dir === 'left';

    const c = this.actionCanvas;
    let cw = 1, ch = 1;

    if (horiz) {
      const trackW = Math.round((touchUI ? Math.max(170, 208 * s) : Math.max(246, 304 * s)) * dpr);
      const trackH = Math.round((touchUI ? Math.max(24, 27 * s) : Math.max(24, 28 * s)) * dpr);
      const padX = Math.round((touchUI ? 18 : 24) * s * dpr);
      cw = Math.max(trackW + padX * 2, verbW + padX * 2, sealW + Math.round(36 * s * dpr));
      const topOff = Math.round(topSealH * 0.56);
      const bodyH = Math.round(fpx * 1.42) + trackH + Math.round(44 * s * dpr);
      ch = topOff + bodyH;
      const resized = c.width !== cw || c.height !== ch;
      if (resized) { c.width = cw; c.height = ch; }
      const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, cw, ch);

      // Main forged-iron dark lacquer plaque
      drawPixelPlaque(g, 0, topOff, cw, bodyH, u, {
        active: true, bg: committed ? '#241b24' : '#13101b', hi: committed ? '#3f2e3a' : '#241e30', border: '#06050a',
        inner: committed ? '#fff6c4' : eff > 0.1 || nudging ? '#ffe082' : '#d8ae56', accent: committed ? '#ffffff' : '#fff0b4', rivets: true,
      });
      if (committed) {
        const flashK = Math.max(0, 1 - commitU * 1.4);
        if (flashK > 0.02) {
          g.fillStyle = `rgba(255, 240, 180, ${(0.28 * flashK).toFixed(2)})`;
          g.fillRect(u * 3, topOff + u * 2, cw - u * 6, bodyH - u * 4);
        }
      }

      // Top raised vermilion device badge + inline pixel keycap [D]/[A] on desktop
      const sx = Math.round((cw - sealW) / 2);
      g.fillStyle = '#07050a'; g.fillRect(sx - u, 0, sealW + u * 2, topSealH + u);
      g.fillStyle = committed ? '#c83424' : nudging ? '#b83226' : '#8e221b'; g.fillRect(sx, u, sealW, topSealH - u);
      g.fillStyle = committed ? '#fff8cc' : nudging ? '#ffe49e' : '#f0a070';
      g.fillRect(sx, u, sealW, u); g.fillRect(sx, topSealH - u, sealW, u);
      g.fillRect(sx, u, u, topSealH - u); g.fillRect(sx + sealW - u, u, u, topSealH - u);
      const sealMidY = Math.round(topSealH * 0.52);
      const slx = Math.round((cw - sealInnerW) / 2);
      bodyText(g, sealText, slx, Math.round(sealMidY - sealPx * 0.48), sealPx, '#fff5de', 'left', '#07050b');
      if (dev === 'key') {
        paintKeyCap(g, keyCap, slx + bodyW(sealText, sealPx) + capGap, Math.round(sealMidY - (KEYCAP_H * ks) / 2), ks, true);
      }

      // Bold story verb centered with clean breathing room below the top seal
      const verbY = topSealH + Math.round(10 * s * dpr);
      bodyText(g, verb, Math.round(cw / 2), verbY, fpx, committed ? '#ffffff' : '#fff8e8', 'center', '#07050b');

      // Forged-iron horizontal swipe track
      const tx0 = Math.round((cw - trackW) / 2);
      const ty0 = ch - trackH - Math.round(14 * s * dpr);
      const trackMidY = ty0 + Math.round(trackH / 2);
      g.fillStyle = '#06050a'; g.fillRect(tx0 - u, ty0 - u, trackW + u * 2, trackH + u * 2);
      g.fillStyle = committed ? '#fff2b0' : '#7e663e'; g.fillRect(tx0, ty0, trackW, u); g.fillRect(tx0, ty0 + trackH - u, trackW, u);
      g.fillRect(tx0, ty0, u, trackH); g.fillRect(tx0 + trackW - u, ty0, u, trackH);
      g.fillStyle = committed ? '#322620' : '#181422'; g.fillRect(tx0 + u, ty0 + u, trackW - u * 2, trackH - u * 2);

      // Travel range inside track
      const padKnob = Math.round(trackH * 0.62);
      const startX = dir === 'right' ? tx0 + padKnob : tx0 + trackW - padKnob;
      const endX = dir === 'right' ? tx0 + trackW - padKnob : tx0 + padKnob;
      const knobX = Math.round(startX + (endX - startX) * eff);

      // Animated marching golden chevrons showing exact swipe direction
      const chevR = Math.max(3, Math.round(trackH * 0.24));
      for (let k = 0; k < 5; k++) {
        const uPos = ((k + animStep / 12) / 5);
        const cx = Math.round(startX + (endX - startX) * (0.14 + uPos * 0.74));
        const activeChev = uPos > eff;
        const col = activeChev ? (k === Math.floor(animStep / 3) % 5 ? '#ffe89c' : '#9c7e42') : '#54462e';
        this.fillPixelChevron(g, cx, trackMidY, chevR, dir, col, Math.max(2, u));
      }

      // Molten gold -> ivory stepped fill trail behind sliding knob
      const fillL = Math.min(startX, knobX), fillW = Math.abs(knobX - startX);
      if (fillW > 0) {
        const barH = Math.max(u * 2, Math.round(trackH * (committed ? 0.66 : 0.44)));
        const barY = trackMidY - Math.round(barH / 2);
        g.fillStyle = committed ? '#ffd86a' : '#d49a36'; g.fillRect(fillL, barY, fillW, barH);
        g.fillStyle = committed ? '#fff8cc' : '#ffe588'; g.fillRect(fillL, barY, fillW, Math.max(1, Math.round(barH * 0.62)));
        g.fillStyle = '#ffffff'; g.fillRect(fillL, barY, fillW, Math.max(1, Math.round(barH * (committed ? 0.38 : 0.24))));
      }

      // Destination target diamond socket
      const tgtR = Math.max(4, Math.round(trackH * 0.34));
      this.fillPixelDiamond(g, endX, trackMidY, tgtR + u, '#07050a');
      this.fillPixelDiamond(g, endX, trackMidY, tgtR, committed ? '#ffffff' : eff >= 0.75 ? '#ff7452' : '#d6b05c', true, committed ? '#fff0a8' : eff >= 0.75 ? '#ffe49e' : '#1b1626');

      // Sliding forged-gold hilt/grip diamond knob + bright leading spark cross
      const knobR = Math.max(6, Math.round(trackH * 0.56));
      this.fillPixelDiamond(g, knobX, trackMidY, knobR + u, '#06050a');
      this.fillPixelDiamond(g, knobX, trackMidY, knobR, committed ? '#ffffff' : eff > 0.08 ? '#fff0b2' : '#f0cb72');
      this.fillPixelDiamond(g, knobX, trackMidY, Math.max(3, Math.round(knobR * 0.56)), committed ? '#d83828' : '#98261e');
      this.fillPixelDiamond(g, knobX, trackMidY, Math.max(2, Math.round(knobR * 0.28)), '#fff8e0');
      if (committed) {
        this.paintSwipeBurst(g, endX, trackMidY, knobR, u, commitU);
      } else if (eff > 0.05) {
        g.fillStyle = '#fffaf0';
        g.fillRect(knobX - u * 3, trackMidY, u * 6, u);
        g.fillRect(knobX, trackMidY - u * 3, u, u * 6);
      }

      const hd = BODY_FONT.current !== 'pixel';
      if (!this.actionTex || resized) {
        this.actionTex?.dispose();
        this.actionTex = new THREE.CanvasTexture(c);
        this.actionTex.colorSpace = THREE.SRGBColorSpace; this.actionTex.generateMipmaps = false;
        this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
        (this.actionMesh.material as THREE.MeshBasicMaterial).map = this.actionTex;
        (this.actionMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
      } else {
        this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
        this.actionTex.needsUpdate = true;
      }
      this.actionW = cw / dpr; this.actionH = ch / dpr;
      return;
    }

    // Vertical swipe rail ('up' | 'down'): sleek Han verb plaque on left + tall forged-iron vertical track on right
    const trackW = Math.round((touchUI ? Math.max(28, 32 * s) : Math.max(30, 34 * s)) * dpr);
    const trackH = Math.round((touchUI ? Math.max(134, 158 * s) : Math.max(152, 184 * s)) * dpr);
    const gapX = Math.round((touchUI ? 10 : 14) * s * dpr);
    const leftPadX = Math.round((touchUI ? 16 : 20) * s * dpr);
    const leftW = Math.max(verbW + leftPadX * 2, sealW + Math.round(24 * s * dpr), Math.round((touchUI ? 148 : 188) * s * dpr));
    const railPad = Math.round(12 * s * dpr);
    cw = leftW + gapX + trackW + railPad * 2;
    ch = trackH + railPad * 2;
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);

    // Left verb & instruction plaque vertically centered alongside the rail
    const topOff = Math.round(topSealH * 0.56);
    const leftBodyH = Math.round(fpx * 1.54) + Math.round(34 * s * dpr);
    const leftTotH = topOff + leftBodyH;
    const ly0 = Math.round((ch - leftTotH) / 2);
    drawPixelPlaque(g, 0, ly0 + topOff, leftW, leftBodyH, u, {
      active: true, bg: committed ? '#241b24' : '#13101b', hi: committed ? '#3f2e3a' : '#241e30', border: '#06050a',
      inner: committed ? '#fff6c4' : eff > 0.1 || nudging ? '#ffe082' : '#d8ae56', accent: committed ? '#ffffff' : '#fff0b4', rivets: true,
    });
    if (committed) {
      const flashK = Math.max(0, 1 - commitU * 1.4);
      if (flashK > 0.02) {
        g.fillStyle = `rgba(255, 240, 180, ${(0.28 * flashK).toFixed(2)})`;
        g.fillRect(u * 3, ly0 + topOff + u * 2, leftW - u * 6, leftBodyH - u * 4);
      }
    }
    const sx = Math.round((leftW - sealW) / 2);
    g.fillStyle = '#07050a'; g.fillRect(sx - u, ly0, sealW + u * 2, topSealH + u);
    g.fillStyle = committed ? '#c83424' : nudging ? '#b83226' : '#8e221b'; g.fillRect(sx, ly0 + u, sealW, topSealH - u);
    g.fillStyle = committed ? '#fff8cc' : nudging ? '#ffe49e' : '#f0a070';
    g.fillRect(sx, ly0 + u, sealW, u); g.fillRect(sx, ly0 + topSealH - u, sealW, u);
    g.fillRect(sx, ly0 + u, u, topSealH - u); g.fillRect(sx + sealW - u, ly0 + u, u, topSealH - u);
    const sealMidY = ly0 + Math.round(topSealH * 0.52);
    const slx = Math.round((leftW - sealInnerW) / 2);
    bodyText(g, sealText, slx, Math.round(sealMidY - sealPx * 0.48), sealPx, '#fff5de', 'left', '#07050b');
    if (dev === 'key') {
      paintKeyCap(g, keyCap, slx + bodyW(sealText, sealPx) + capGap, Math.round(sealMidY - (KEYCAP_H * ks) / 2), ks, true);
    }
    const verbMidY = ly0 + topSealH + Math.round((leftTotH - topSealH) * 0.48);
    bodyText(g, verb, Math.round(leftW / 2), Math.round(verbMidY - fpx / 2), fpx, committed ? '#ffffff' : '#fff8e8', 'center', '#07050b');

    // Right tall forged-iron vertical track
    const tx0 = leftW + gapX + railPad;
    const ty0 = railPad;
    const trackMidX = tx0 + Math.round(trackW / 2);
    g.fillStyle = '#06050a'; g.fillRect(tx0 - u, ty0 - u, trackW + u * 2, trackH + u * 2);
    g.fillStyle = committed ? '#fff2b0' : eff > 0.1 || nudging ? '#f2cf78' : '#8c7246';
    g.fillRect(tx0, ty0, trackW, u); g.fillRect(tx0, ty0 + trackH - u, trackW, u);
    g.fillRect(tx0, ty0, u, trackH); g.fillRect(tx0 + trackW - u, ty0, u, trackH);
    g.fillStyle = committed ? '#322620' : '#181422'; g.fillRect(tx0 + u, ty0 + u, trackW - u * 2, trackH - u * 2);

    const padKnob = Math.round(trackW * 0.62);
    const startY = dir === 'up' ? ty0 + trackH - padKnob : ty0 + padKnob;
    const endY = dir === 'up' ? ty0 + padKnob : ty0 + trackH - padKnob;
    const knobY = Math.round(startY + (endY - startY) * eff);

    // Animated marching vertical golden chevrons
    const chevR = Math.max(3, Math.round(trackW * 0.24));
    for (let k = 0; k < 5; k++) {
      const uPos = ((k + animStep / 12) / 5);
      const cy = Math.round(startY + (endY - startY) * (0.14 + uPos * 0.74));
      const activeChev = uPos > eff;
      const col = activeChev ? (k === Math.floor(animStep / 3) % 5 ? '#ffe89c' : '#9c7e42') : '#54462e';
      this.fillPixelChevron(g, trackMidX, cy, chevR, dir, col, Math.max(2, u));
    }

    // Molten gold -> ivory stepped fill trail behind rising knob
    const fillT = Math.min(startY, knobY), fillH = Math.abs(knobY - startY);
    if (fillH > 0) {
      const barW = Math.max(u * 2, Math.round(trackW * (committed ? 0.66 : 0.44)));
      const barX = trackMidX - Math.round(barW / 2);
      g.fillStyle = committed ? '#ffd86a' : '#d49a36'; g.fillRect(barX, fillT, barW, fillH);
      g.fillStyle = committed ? '#fff8cc' : '#ffe588'; g.fillRect(barX, fillT, Math.max(1, Math.round(barW * 0.62)), fillH);
      g.fillStyle = '#ffffff'; g.fillRect(barX, fillT, Math.max(1, Math.round(barW * (committed ? 0.38 : 0.24))), fillH);
    }

    // Destination socket diamond at top (or bottom)
    const tgtR = Math.max(4, Math.round(trackW * 0.34));
    this.fillPixelDiamond(g, trackMidX, endY, tgtR + u, '#07050a');
    this.fillPixelDiamond(g, trackMidX, endY, tgtR, committed ? '#ffffff' : eff >= 0.75 ? '#ff7452' : '#d6b05c', true, committed ? '#fff0a8' : eff >= 0.75 ? '#ffe49e' : '#1b1626');

    // Sliding forged-gold grip diamond knob
    const knobR = Math.max(6, Math.round(trackW * 0.56));
    this.fillPixelDiamond(g, trackMidX, knobY, knobR + u, '#06050a');
    this.fillPixelDiamond(g, trackMidX, knobY, knobR, committed ? '#ffffff' : eff > 0.08 ? '#fff0b2' : '#f0cb72');
    this.fillPixelDiamond(g, trackMidX, knobY, Math.max(3, Math.round(knobR * 0.56)), committed ? '#d83828' : '#98261e');
    this.fillPixelDiamond(g, trackMidX, knobY, Math.max(2, Math.round(knobR * 0.28)), '#fff8e0');
    if (committed) {
      this.paintSwipeBurst(g, trackMidX, endY, knobR, u, commitU);
    } else if (eff > 0.05) {
      g.fillStyle = '#fffaf0';
      g.fillRect(trackMidX - u * 3, knobY, u * 6, u);
      g.fillRect(trackMidX, knobY - u * 3, u, u * 6);
    }

    const hd = BODY_FONT.current !== 'pixel';
    if (!this.actionTex || resized) {
      this.actionTex?.dispose();
      this.actionTex = new THREE.CanvasTexture(c);
      this.actionTex.colorSpace = THREE.SRGBColorSpace; this.actionTex.generateMipmaps = false;
      this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      (this.actionMesh.material as THREE.MeshBasicMaterial).map = this.actionTex;
      (this.actionMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    } else {
      this.actionTex.magFilter = this.actionTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.actionTex.needsUpdate = true;
    }
    this.actionW = cw / dpr; this.actionH = ch / dpr;
  }
  /** Top-left restrained Han-seal consequence echo ("杜五记在了心里" / "静按刀镡，以刃作答") */
  private updateEcho(dt: number) {
    const es = this.echoState;
    if (!es) { this.echoMesh.visible = false; return; }
    es.t += dt;
    if (es.t >= es.dur) {
      this.echoState = null;
      this.echoMesh.visible = false;
      return;
    }
    const L = this.L;
    const uScale = uiScale(L.w, L.h, 0.72, 2.8);
    const safe = uiSafeInsets(L.w, L.h);
    const inU = Math.min(1, es.t / 0.22);
    const outU = es.t > es.dur - 0.55 ? Math.max(0, 1 - (es.t - (es.dur - 0.55)) / 0.55) : 1;
    const alpha = Math.min(inU * inU * (3 - 2 * inU), outU);
    const stampU = Math.min(1, es.t / 0.28);
    this.paintEcho(es.seal, es.text, es.tone, stampU, uScale);
    const easeIn = 1 - Math.pow(1 - inU, 3);
    const slideX = Math.round(-(1 - easeIn) * 24 * uScale);
    const driftY = Math.round(-(1 - outU) * 6 * uScale);
    const cx = Math.round(safe.left + 18 * uScale + this.echoW / 2 + slideX);
    const cy = Math.round(safe.top + 16 * uScale + this.echoH / 2 + driftY);
    (this.echoMesh.material as THREE.MeshBasicMaterial).opacity = alpha;
    this.echoMesh.visible = alpha > 0.01;
    if (this.ov) { this.echoMesh.position.set(cx, -cy, 0); this.echoMesh.scale.set(this.echoW, this.echoH, 1); }
    else { L.at(cx, cy, L.px(8 * uScale), this.echoMesh.position); this.echoMesh.scale.set(L.px(this.echoW, L.px(8 * uScale)), L.px(this.echoH, L.px(8 * uScale)), 1); }
  }
  private paintEcho(seal: string, textRaw: string, tone: EchoTone, stampU: number, uScale: number) {
    const dpr = Math.max(1, Math.round(this.L.dpr || 1));
    const sq = Math.round(stampU * 14);
    const key = `EC|${seal}|${textRaw}|${tone}|${sq}|${uScale.toFixed(2)}|${dpr}|${language}`;
    if (key === this.echoKey) return;
    this.echoKey = key;

    const s = Math.max(0.76, uScale);
    const u = Math.max(1, Math.round(2 * s * dpr));
    const fpx = Math.round(Math.max(17, 20 * s) * dpr);
    const sealPx = Math.round(Math.max(16, 19 * s) * dpr);
    const msgStr = t(textRaw);
    const sealStr = language === 'en' ? (tone === 'warm' ? '+' : tone === 'cold' ? '-' : '*') : t(seal);
    const sealBox = Math.round(Math.max(28, 34 * s) * dpr);
    const padX = Math.round(14 * s * dpr);
    const gapX = Math.round(11 * s * dpr);
    const padY = Math.round(9 * s * dpr);
    const textWpx = bodyW(msgStr, fpx);
    const cw = padX + sealBox + gapX + textWpx + Math.round(18 * s * dpr);
    const ch = Math.max(sealBox + padY * 2, Math.round(fpx * 1.45) + padY * 2);
    const c = this.echoCanvas;
    const resized = c.width !== cw || c.height !== ch;
    if (resized) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cw, ch);

    const pal =
      tone === 'warm'
        ? { rim: '#e8b95c', acc: '#ffe9a8', sBg: '#a84220', sRim: '#ffd480', bar: '#e09644' }
        : tone === 'cold'
          ? { rim: '#7e96b2', acc: '#c8dced', sBg: '#233246', sRim: '#a8c2dc', bar: '#6e8aa8' }
          : { rim: '#d8a64e', acc: '#ffe8a0', sBg: '#96221c', sRim: '#f48668', bar: '#c43228' };

    drawPixelPlaque(g, 0, 0, cw, ch, u, {
      active: true, bg: '#12101a', hi: '#221c2c', border: '#06050a',
      inner: pal.rim, accent: pal.acc, rivets: true, accentBar: pal.bar,
    });
    // Initial light sweep across the echo ribbon as the Han chop stamps down
    if (stampU < 0.95) {
      const bandW = Math.round(cw * 0.22);
      const bx = Math.round(-bandW + (cw + bandW) * stampU);
      g.save();
      g.beginPath();
      g.rect(u * 3, u * 2, cw - u * 6, ch - u * 4);
      g.clip();
      g.fillStyle = 'rgba(255, 244, 200, 0.24)';
      g.fillRect(bx, u * 2, bandW, ch - u * 4);
      g.restore();
    }

    const midY = Math.round(ch / 2);
    const sx = padX;
    const sy = Math.round(midY - sealBox / 2);
    // Square Han chop seal box
    g.fillStyle = '#06050a';
    g.fillRect(sx - u, sy - u, sealBox + u * 2, sealBox + u * 2);
    g.fillStyle = pal.sBg;
    g.fillRect(sx, sy, sealBox, sealBox);
    g.fillStyle = pal.sRim;
    g.fillRect(sx, sy, sealBox, u);
    g.fillRect(sx, sy + sealBox - u, sealBox, u);
    g.fillRect(sx, sy, u, sealBox);
    g.fillRect(sx + sealBox - u, sy, u, sealBox);
    bodyText(g, sealStr, Math.round(sx + sealBox / 2), Math.round(midY - sealPx / 2), sealPx, '#fff6e2', 'center', '#07050b');

    if (stampU < 0.72) {
      const sp = Math.round((1 + stampU * 2.5) * u);
      g.fillStyle = '#fff5cc';
      g.fillRect(sx - sp, sy - sp, u * 2, u);
      g.fillRect(sx + sealBox + sp - u * 2, sy - sp, u * 2, u);
      g.fillRect(sx - sp, sy + sealBox + sp - u, u * 2, u);
      g.fillRect(sx + sealBox + sp - u * 2, sy + sealBox + sp - u, u * 2, u);
    }

    const tx = sx + sealBox + gapX;
    bodyText(g, msgStr, tx, Math.round(midY - fpx / 2), fpx, '#f6eee0', 'left', '#07050b');

    const hd = BODY_FONT.current !== 'pixel';
    if (!this.echoTex || resized) {
      this.echoTex?.dispose();
      this.echoTex = new THREE.CanvasTexture(c);
      this.echoTex.colorSpace = THREE.SRGBColorSpace; this.echoTex.generateMipmaps = false;
      this.echoTex.magFilter = this.echoTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      (this.echoMesh.material as THREE.MeshBasicMaterial).map = this.echoTex;
      (this.echoMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    } else {
      this.echoTex.magFilter = this.echoTex.minFilter = hd ? THREE.LinearFilter : THREE.NearestFilter;
      this.echoTex.needsUpdate = true;
    }
    this.echoW = cw / dpr; this.echoH = ch / dpr;
  }
  private portraits(dt: number, speaker: 'L' | 'R' | null, sx: number, sy: number) {
    const L = this.L, dpr = GL.renderer?.getPixelRatio() || L.dpr || 1, Z = -0.5;
    const snap = (v: number) => Math.round(v * dpr) / dpr;
    for (const s of ['L', 'R'] as const) {
      const S = this.sides[s]; if (!S.mesh) continue;
      const speaking = speaker === s;
      if (speaking && !S.was) {
        S.pop = 1;
        if (/_(shock|rage|fierce|panic)$/.test(S.id)) S.jolt = 1;
      }
      S.was = speaking;
      S.on += ((speaking ? 1 : 0) - S.on) * Math.min(1, dt * (speaking ? 14 : 7));
      S.k = Math.min(1, S.k + dt * 3.2);
      S.pop = Math.max(0, S.pop - dt / 0.24);
      S.jolt = Math.max(0, S.jolt - dt / 0.34);
      const curL = this.lines[this.i];
      const narr = this.on && (curL?.who === 'act' || !!curL?.action || !!this.postBeat); S.away += ((narr ? 1 : 0) - S.away) * Math.min(1, dt * 9);
      const inK = 1 - Math.pow(1 - S.k, 3), outK = this.on ? 0 : 1 - this.outK * this.outK, dir = s === 'L' ? 1 : -1;
      const pkDev = Math.max(2, Math.round((L.h * dpr) / S.ih));
      const pk = (pkDev * (0.85 + 0.15 * S.on)) / dpr, hP = S.ih * pk, wP = Math.round(S.ih * S.aspect) * pk;
      const home = s === 'L' ? wP * 0.4 : L.w - wP * 0.4;
      const step = L.w * 0.018 * S.on - L.w * 0.035 * (1 - S.on);
      // Expressive emotion-driven micro-motion (100% integer-pixel snapped so pixel art stays razor sharp)
      const isIntense = /_(shock|rage|fierce|panic)$/.test(S.id);
      const isPain = /_(hurt|worry|defeat|bitter)$/.test(S.id);
      const isUpbeat = /_(grin|smile)$/.test(S.id);
      const joltX = speaking && S.jolt > 0 ? Math.sin(S.jolt * 38) * (isIntense ? 7.5 : 4.2) * S.jolt : 0;
      const painTremor = speaking && isPain ? Math.sin(this.t * 26) * 0.9 : 0;
      const breathY = speaking ? Math.sin(this.t * (isPain ? 2.1 : 3.0)) * (isPain ? 2.8 : 1.8) : 0;
      const popAmp = Math.max(6, L.h * (isUpbeat ? 0.022 : isIntense ? 0.019 : 0.014));
      const painDrop = isPain && speaking ? L.h * 0.012 : 0;
      const cx = home + dir * step - dir * ((1 - inK) + outK + S.away) * wP * 0.95 + (speaking ? sx * 1.2 + joltX + painTremor : 0);
      const top = Math.max(L.h * 0.05, L.h * 1.04 - hP) + (1 - S.on) * L.h * 0.03 + painDrop - Math.sin(S.pop * Math.PI) * popAmp + breathY + (speaking ? sy : 0);
      const left = snap(cx - wP / 2), y0 = snap(top);
      L.at(left + wP / 2, y0 + hP / 2, Z, S.mesh.position); S.mesh.scale.set(L.px(wP, Z), L.px(hP, Z), 1);
      const k = S.on, mat = S.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setRGB(0.17 + 0.83 * k, 0.18 + 0.82 * k, 0.25 + 0.75 * k);
      S.mesh.renderOrder = speaking ? 59 : 58;
      S.mesh.visible = !!mat.map?.image;
    }
  }
}
