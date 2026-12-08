import { language, msg, t } from './i18n';
// 局内「暂歇」全无框寒芒主菜单 & 统一双页签「系统设置 · 键位映射」 & 三页签「刀客」主机面板（act-199 / act-205）：
//   · 暂歇（page === 'main' | 'ask' | 'askTitle'）：无框留白水墨刀锋字排（配合 show.ts 低机位 3/4 电影定格刘白特写），右下角收拢佩刀/成势/三资；
//   · 系统设置（page === 'set' | 'keys'）：共用顶底 1px 铜金通栏（常规设置 · 键位映射 二合一），左列步进器/开关行，右列说明与设备操控速览；
//   · 刀客（page === 'build'）：总览（3D 刘白转台 + 极简三槽）· 刀法（3D 演武场）· 秘传（精雕 3D 秘印与成势检视）。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { onRealUpdate } from '../engine/world';
import { PAUSE } from '../engine/clock';
import { cue } from '../../audio/cues';
import { PIX_H, pixW } from '../v2/pix';
import {
  ALL_ACTIONS, ACTION_WORD, BIND, PAD, padNav, paintGlyph, glyphArt, keyName, padName,
  rebind, resetBinds, activePad, padBtnDown, GLYPH_H, paintKeyCap, KEYCAP_H, uiConsoleFooter,
  controlPresetLabel, toggleControlPreset, syncPadCursor, type ActionName, type Nav,
} from './pad';
import type { BtnName } from './input';
import { SkillList, type Section } from './skillList';
import { MoveStage, type HeroShowcaseData } from './moveStage';
import { UI_WORDS } from './skillInfo';
import { UiPlatePool, type TabRect, type TermHit } from './uiPlate';
import { extractGlossaryTerms, type TermId } from './glossary';
import { uiFitScale, uiTextScale, uiTexDpr, uiSafeInsets, freeCanvasTex } from './uiScale';
import { HAS_DOM, makeCanvas, markPersistentCanvas, onMiniMemoryWarning, G } from '../../platform/index';
import { BODY_FONT, bodyMidY, bodyText, bodyW, onBodyFontChange } from '../ui3d/bodyFont';
import type { ModelDef } from '../bestiary/models';
import type { WeaponId } from './weapons';
import { weaponUiModel, glyphIcon3D } from './cardBoard';
import { itemModel, itemForCard } from './itemModels';
import { skillIcon3D, skillUpgradeIcon3D } from './skillIcons';
import type { SkillEntry } from './skillFace';
import { trimIconTemplates, type Model3D } from '../ui3d/models3d';

export interface MenuSetting { id?: string; label: () => string; run: () => void; step?: (dir: -1 | 1) => void; show?: () => boolean }
export interface PauseHost {
  L: UiLayer;
  settings: MenuSetting[];
  canGiveUp(): boolean;
  giveUp(): void;
  toTitle?(): void;
  onRun?(): boolean;
  runLabel?(): string;
  statusLine?(): string;
  closed(): void;
  buildTabs?(): { overview: Section[]; weapon: Section[]; boons: Section[] };
  heroStats?(): HeroShowcaseData;
  wallet?(): { iron?: number; herb?: number; coins?: number };
  boonCount?(): { count: number; cap: number };
  build?(): Section[];
  owned?(): Section[];
  skills?(): Section[];
  preview?(id: string): boolean;
  previewing?(): boolean;
  stopPreview?(): void;
  miniContext?(): { def: ModelDef; weaponId: WeaponId; weaponLv: number; hatOff?: boolean };
}
type Page = 'main' | 'keys' | 'set' | 'ask' | 'askTitle' | 'build' | 'owned' | 'skills';
interface Row { id: string; label: () => string; badge?: () => string; groupBreak?: boolean; act?: ActionName; run?: () => void; step?: (dir: -1 | 1) => void }

class PlaneLayer {
  m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  private canvas: HTMLCanvasElement | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private cw = 0;
  private ch = 0;
  private key = '';
  w = 0; h = 0;
  constructor(private L: UiLayer, order = 60, private ortho = false) {
    this.m.renderOrder = order;
    this.m.userData.noTilt = true;
    this.m.visible = false;
    (ortho ? L.text.scene : L.scene).add(this.m);
  }
  set(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, cw: number, ch: number, dpr: number) => void) {
    const dpr = uiTexDpr(this.L, w, h);
    const cw = Math.max(4, Math.round(w * dpr));
    const ch = Math.max(4, Math.round(h * dpr));
    const full = `${key}|${cw}x${ch}|${dpr}|${language}|${BODY_FONT.version}`;
    this.w = w; this.h = h;
    if (full !== this.key) {
      this.key = full;
      if (!this.canvas || !this.tex || this.cw !== cw || this.ch !== ch) {
        freeCanvasTex(this.tex, true);
        const c = markPersistentCanvas(makeCanvas(cw, ch) as HTMLCanvasElement);
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = true;
        draw(g, cw, ch, dpr);
        const tx = new THREE.CanvasTexture(c);
        tx.magFilter = THREE.LinearFilter;
        tx.minFilter = THREE.LinearFilter;
        tx.generateMipmaps = false;
        tx.colorSpace = THREE.SRGBColorSpace;
        this.canvas = c;
        this.cw = cw;
        this.ch = ch;
        this.tex = tx;
        const mat = this.m.material as THREE.MeshBasicMaterial;
        mat.map = tx;
        mat.needsUpdate = true;
      } else {
        const g = this.canvas.getContext('2d')!;
        g.setTransform?.(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cw, ch);
        g.imageSmoothingEnabled = true;
        draw(g, cw, ch, dpr);
        this.tex.needsUpdate = true;
      }
    }
  }
  place(cx: number, cy: number, a: number, z = 6) {
    if (this.ortho) {
      this.m.position.set(Math.round(cx), -Math.round(cy), 0);
      this.m.scale.set(Math.max(1, Math.round(this.w)), Math.max(1, Math.round(this.h)), 1);
    } else {
      this.L.at(cx, cy, z, this.m.position);
      this.m.scale.set(this.L.px(this.w, z), this.L.px(this.h, z), 1);
    }
    (this.m.material as THREE.MeshBasicMaterial).opacity = a;
    this.m.visible = a > 0.01;
  }
  hide() { this.m.visible = false; }
  release() {
    this.m.visible = false;
    if (!this.tex && !this.canvas) return;
    const mat = this.m.material as THREE.MeshBasicMaterial;
    mat.map = null;
    mat.needsUpdate = true;
    freeCanvasTex(this.tex, true);
    this.tex = null;
    this.canvas = null;
    this.cw = 0;
    this.ch = 0;
    this.key = '';
  }
  invalidate() { this.key = ''; }
  dispose() {
    this.release();
    this.m.parent?.remove(this.m);
    this.m.geometry.dispose();
    (this.m.material as THREE.Material).dispose();
  }
}

function drawGoldDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col = '#f2cb72') {
  g.save();
  g.strokeStyle = col;
  g.lineWidth = Math.max(1.2, r * 0.28);
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.lineTo(cx + r, cy);
  g.lineTo(cx, cy + r);
  g.lineTo(cx - r, cy);
  g.closePath();
  g.stroke();
  g.fillStyle = '#fff9e8';
  g.beginPath();
  g.arc(cx, cy, Math.max(1, r * 0.24), 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Paint a restrained feathered antique-gold hairline under the focused Pause row (matching TitleRow). */
function drawFocusHairline(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, dpr: number) {
  const span = Math.max(40, x1 - x0);
  const lineH = Math.max(1, Math.round(dpr * 1.25));
  const grad = g.createLinearGradient(x0, 0, x0 + span, 0);
  grad.addColorStop(0, 'rgba(216, 172, 92, 0)');
  grad.addColorStop(0.14, 'rgba(246, 208, 124, 0.92)');
  grad.addColorStop(0.45, 'rgba(255, 244, 212, 0.96)');
  grad.addColorStop(0.78, 'rgba(214, 170, 92, 0.56)');
  grad.addColorStop(1, 'rgba(214, 170, 92, 0)');
  g.fillStyle = grad;
  g.fillRect(x0, y, span, lineH);
}

function drawVermilionChop(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c1: string, c2: string, dpr: number) {
  const rad = Math.max(2, w * 0.2);
  g.save();
  g.fillStyle = 'rgba(182, 38, 28, 0.90)';
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(246, 222, 202, 0.48)';
  g.lineWidth = Math.max(1, dpr * 0.85);
  g.strokeRect(x + dpr * 1.6, y + dpr * 1.6, w - dpr * 3.2, h - dpr * 3.2);
  const fpx = Math.max(9, Math.round(w * 0.62));
  bodyText(g, c1, x + w * 0.5, y + h * 0.13, fpx, '#f8ecdc', 'center');
  bodyText(g, c2, x + w * 0.5, y + h * 0.52, fpx, '#f8ecdc', 'center');
  g.restore();
}

function settingHelpOf(rawTitle: string): { title: string; lines: string[] } {
  if (/总音量|Master Volume/i.test(rawTitle)) {
    return {
      title: '总音量',
      lines: [
        '统一调节音乐、音效与人物配音的整体输出音量（0%–100%）。',
        '按左右方向键或点击两侧箭头可按 10% 增减，即时生效。',
      ],
    };
  }
  if (/音乐音量|音乐：|Music Volume|Music/i.test(rawTitle)) {
    return {
      title: '音乐音量',
      lines: [
        '调节古窑、战斗与首领配乐的音量（0%–100%）。',
        '与对话压低及曲目淡入淡出按比例叠加，不会互相覆盖。',
      ],
    };
  }
  if (/音效音量|音效：|SFX Volume|SFX/i.test(rawTitle)) {
    return {
      title: '音效音量',
      lines: [
        '调节刀剑斩击、破势弹反、界面点击与风雨环境声的音量（0%–100%）。',
        '按左右方向键或点击两侧箭头可按 10% 增减。',
      ],
    };
  }
  if (/语音音量|语音：|Voice Volume|Voice/i.test(rawTitle)) {
    return {
      title: '语音音量',
      lines: [
        '调节剧情对白与角色配音的音量（0%–100%）。',
        '调至 0% 可静音配音并仅保留文字字幕。',
      ],
    };
  }
  if (/震屏强度|震屏|Screen Shake/i.test(rawTitle)) {
    return {
      title: '震屏强度',
      lines: [
        '调节重击、破势与受击时的镜头震动幅度（0%–100%）。',
        '容易晕屏时可调低或关闭，不影响顿帧与打击判定。',
      ],
    };
  }
  if (/闪白效果|闪白|Screen Flash/i.test(rawTitle)) {
    return {
      title: '闪白效果',
      lines: [
        '控制一闪、破势、重创与处决时是否触发全屏闪白或血红闪光。',
        '对强闪光敏感的玩家建议关闭，不影响其余战斗特效。',
      ],
    };
  }
  if (/打开日志文件夹|Log Folder/i.test(rawTitle)) {
    return {
      title: '打开日志文件夹',
      lines: [
        '在系统文件管理器中打开本地错误与崩溃日志目录。',
        '日志仅存于本机，不会自动上传；反馈问题时可附上最近日志。',
      ],
    };
  }
  if (/试一下震动|Test.*Vibrate|Test.*Rumble/i.test(rawTitle)) {
    return {
      title: '测试震动',
      lines: [
        '立即触发一次重击震动，用于确认当前设备或手柄是否支持震动功能。',
        '若没有反应，请检查手机系统震动开关、静音设置或浏览器权限。',
      ],
    };
  }
  if (/震动|Vibrate|Haptic/i.test(rawTitle)) {
    return {
      title: '震动反馈',
      lines: [
        '控制战斗中拼刀、破甲与绝技命中时是否触发设备震动。',
        '手柄与移动端支持不同强度的震动反馈，可在下方点击「试一下震动」测试。',
      ],
    };
  }
  if (/正文字体|字体|Font/i.test(rawTitle)) {
    return {
      title: '正文字体',
      lines: [
        '切换界面正文与对话字幕的显示字体（文楷 / 宋体 / 黑体 / 像素）。',
        '修改后即时生效，可按屏幕清晰度与阅读习惯选择。',
      ],
    };
  }
  if (/行头|Outfit/i.test(rawTitle)) {
    return {
      title: '主角行头外观',
      lines: [
        '在已解锁的刘白外观之间即时切换（新版沧桑暗笠与旧版经典行头默认可用）。',
        '更多典藏行头可在古窑长明灯中解锁。',
      ],
    };
  }
  if (/造型|外观|Look/i.test(rawTitle)) {
    return {
      title: '主角外观',
      lines: [
        '快速切换主角的基础造型（斗笠 / 白发）。',
        '仅改变外观表现，不影响任何战斗数值或招式。',
      ],
    };
  }
  if (/像素|Pixel/i.test(rawTitle)) {
    return {
      title: '像素颗粒度',
      lines: [
        '调节 3D 场景的像素块倍率（1x / 2x / 3x / 关）。',
        '倍率越高复古像素感越强；选「关」以原生分辨率显示，界面文字始终高清。',
      ],
    };
  }
  if (/画面风格|风格|Craft|Style/i.test(rawTitle)) {
    return {
      title: '画面风格',
      lines: [
        '切换游戏整体渲染预设（敦煌壁画 / 经典 / 国风版画 / HD-2D / 精致微缩）。',
        '不同预设在轮廓描边、景深和光影对比上各有侧重，切换后立即生效。',
      ],
    };
  }
  if (/画质|Quality/i.test(rawTitle)) {
    return {
      title: '画面质量',
      lines: [
        '控制阴影分辨率、动态光照、MSAA 与接触遮蔽（自动 / 极致 / 高 / 中 / 低）。',
        '桌面端选「极致」可解锁 4K 软阴影、全程 4x MSAA 与 16 采样体素环境遮蔽。',
      ],
    };
  }
  if (/显示模式|显示：|Display/i.test(rawTitle)) {
    return {
      title: '显示模式',
      lines: [
        '在无边框全屏、独占全屏与窗口模式间切换。',
        '推荐使用无边框全屏，切屏流畅且完整兼容 Steam 叠层界面。',
      ],
    };
  }
  if (/帧率上限|帧率：|FPS Cap/i.test(rawTitle)) {
    return {
      title: '帧率上限',
      lines: [
        '调节画面刷新上限（原生高刷 / 60 / 120 / 144 / 240 FPS）。',
        '选「原生高刷」可跟随高刷新率显示器丝滑同步，零软件跳帧抖动。',
      ],
    };
  }
  if (/拼刀按住|Clash Hold/i.test(rawTitle)) {
    return {
      title: '拼刀按住代替连点',
      lines: [
        '开启后，拼刀角力 QTE 只需按住攻击键或跳跃键即可稳定发力推条，无需高频连点。',
        '保留连点操作兼容，随时可在设置中自由切换。',
      ],
    };
  }
  if (/护心模式|God Mode/i.test(rawTitle)) {
    return {
      title: '护心模式',
      lines: [
        '开启后立即获得 20% 受击减伤，此后每次战败额外增加 2%（最高 80%）。',
        '随时可自由开关，不影响任何剧情、武器或成就解锁。',
      ],
    };
  }
  if (/退出到桌面|Quit/i.test(rawTitle)) {
    return {
      title: '退出到桌面',
      lines: [
        '自动保存当前局外进度与房间断点存档，随后安全退出游戏。',
        '下次启动可从当前房间继续征程。',
      ],
    };
  }
  if (/操控方案|Control.*Preset/i.test(rawTitle)) {
    return {
      title: '操控方案预设',
      lines: [
        '一键切换键鼠方案（WASD + 鼠标左/右键 + Shift + F）与纯键盘方案（WASD + J/K/L + F）。',
        '两套方案均保留常用备用键，下方各项也可自由单独改配（支持键盘、鼠标与手柄）。',
      ],
    };
  }
  if (/操作界面|布局|操作模式|UI Mode/i.test(rawTitle)) {
    return {
      title: '操作界面布局',
      lines: [
        '控制 HUD 与按键提示的显示模式（自动 / 键鼠手柄 / 触屏）。',
        '「自动」会按最近一次输入设备自动切换，也可在此手动锁定。',
      ],
    };
  }
  if (/操作提示|引导|Tutorial|Hint/i.test(rawTitle)) {
    return {
      title: '新手操作提示',
      lines: [
        '控制序章教学与机关交互旁是否显示简短的操作按键提示。',
        '熟悉全部操作后可关闭此项，减少屏幕文字干扰。',
      ],
    };
  }
  if (/水墨|Ink/i.test(rawTitle)) {
    return {
      title: '黑白水墨滤镜',
      lines: [
        '开启后将画面转为黑白水墨色调，仅保留红色与金色战斗特效。',
        '需先在古窑长明灯解锁，解锁后可随时开关。',
      ],
    };
  }
  if (/界面|Skin/i.test(rawTitle)) {
    return {
      title: '界面材质皮肤',
      lines: [
        '切换血条与技能按钮的外观主题（兵戈铁器 / 汉代漆器 / 竹简木牌）。',
        '可在古窑长明灯中累计解锁更多主题。',
      ],
    };
  }
  if (/帧率|FPS|Meter/i.test(rawTitle)) {
    return {
      title: '帧率统计显示',
      lines: [
        '开启后在屏幕角落显示实时帧率（FPS）与渲染耗时。',
        '主要用于性能观察，日常游玩建议保持关闭。',
      ],
    };
  }
  if (/语言|Language/i.test(rawTitle)) {
    return {
      title: '界面与文本语言',
      lines: [
        '在「简体中文」与「English」之间即时切换。',
        '菜单、技能说明与剧情对白都会同步切换。',
      ],
    };
  }
  return {
    title: rawTitle,
    lines: [
      '修改设置后会自动保存到本地，下次启动游戏继续生效。',
      '使用左右方向键、确认键或直接点击即可切换。',
    ],
  };
}

const ACTION_FULL_TITLE: Record<ActionName, string> = {
  attack: '攻击 / 长按藏锋',
  dash: '冲刺 / 闪避',
  jump: '跳跃 / 二段跳',
  special: '柳叶镖（远程）',
  ult: '绝技（不见刀）',
  interact: '交互 / 交谈',
};

const ACTION_HELP: Record<ActionName, string[]> = {
  attack: ['点按发动普通连斩；长按收刀蓄力进入「藏锋」，在敌人攻击命中前松手可触发破势弹反。', '在空中按攻击键可施展下劈重击「劈山」。'],
  dash: ['向移动方向快速冲刺，起步瞬间可避开伤害；擦身躲过敌招可触发完美闪避。', '在空中同样可以冲刺，用于跨越沟渠或调整落点。'],
  jump: ['起跳躲避贴地横扫、翻越矮障与窄沟；佩寒山旧刀、霜鳞短刃时自带空中二段跳。', '从高台跃下施展劈山可获得更大的冲击范围与伤害。'],
  special: ['点按向最近敌人投掷柳叶镖，可用于打断普通蓄力、断绳或引爆火油坛；长按可用鼠标或摇杆瞄准方向投掷。', '搭配「影脉」流派秘传可触发点穴定身、暗影印引爆与影刃追斩。'],
  ult: ['杀意蓄满三格后触发绝技机会窗，倒计时内按下即可释放当前佩刀专属绝技。', '可通过主攻击键或专用绝技键触发。'],
  interact: ['在据点或安全房间靠近人物、铁砧、药畦、商摊或石碑时按下，用于交谈、锻造、采收与祈福。', '与攻击键独立分开，可在据点自由练刀而不误触对话。'],
};

interface OverviewSlot3D {
  key: string;
  root: THREE.Group;
  back: THREE.Mesh;
  model: Model3D;
}

const DEFAULT_KS_GLYPH = ['...####...', '..#oooo#..', '.#oooooo#.', '.#oo##oo#.', '.#oo##oo#.', '.#oooooo#.', '..#oooo#..', '...####...', '....##....', '...####...'];

interface HitRowRect {
  i: number;
  x: number;
  y: number;
  w: number;
  h: number;
  toggle?: { on: boolean; x0: number; midX: number; x1: number };
}

export class PauseMenu {
  on = false;
  page: Page = 'main';
  fromTitle = false;
  private quickClose = false;
  private sel = 0;
  private setScrollPx = 0;
  private setScrollMax = 0;
  private setScrollVel = 0;
  private setListBox = { x: 0, y: 0, w: 0, h: 0 };
  private setRowStep = 46;
  private rows: Row[] = [];
  private rowRects: HitRowRect[] = [];
  private toggleGeoms = new Map<number, { on: boolean; x0: number; midX: number; x1: number }>();
  private stepperGeoms = new Map<number, { x0: number; midX: number; x1: number }>();
  private t = 0;
  private openT = 0;
  private pageT = 0;
  private fade = 0;
  private wait: { i: number; t: number; startedAt: number; prev: boolean[] } | null = null;
  get waitingRebind(): boolean { return this.on && !!this.wait; }

  private mainPlane: PlaneLayer;
  private setPlane: PlaneLayer;
  private list: SkillList;
  private stage: MoveStage;
  private listRel = 0;
  private heroTab: 0 | 1 | 2 = 0;
  private tabPlates: UiPlatePool;
  private tabRects: TabRect[] = [];
  private topBackRect: { x: number; y: number; w: number; h: number } | null = null;
  private footerRects: Array<{ raw: string; x: number; y: number; w: number; h: number }> = [];
  private heroDrag: { x: number; moved: number } | null = null;
  private overviewSlots3D: Array<OverviewSlot3D | null> = [null, null, null];
  private relicEmblem3D: OverviewSlot3D | null = null;
  private backHot = 0;

  constructor(private host: PauseHost) {
    const L = host.L;
    this.mainPlane = new PlaneLayer(L, 60);
    this.setPlane = new PlaneLayer(L, 58, true);
    this.list = new SkillList(L);
    this.stage = new MoveStage(L);
    this.tabPlates = new UiPlatePool(L);
    onBodyFontChange(() => {
      this.mainPlane.invalidate();
      this.setPlane.invalidate();
    });
    onMiniMemoryWarning(() => {
      if (!this.on) {
        this.mainPlane.release();
        this.setPlane.release();
      } else if (this.inBuild) {
        this.mainPlane.release();
        this.setPlane.release();
      } else if (this.inSettings) {
        this.mainPlane.release();
      } else {
        this.setPlane.release();
      }
    });
    if (HAS_DOM) {
      window.addEventListener('keydown', e => this.key(e), true);
      window.addEventListener('wheel', e => {
        if (!this.on) return;
        if (this.list.on && this.heroTab !== 0) this.list.scrollBy(e.deltaY * 0.6);
        else if (this.inSettings && this.setScrollMax > 0) {
          this.setScrollVel = 0;
          this.setScrollPx = Math.max(0, Math.min(this.setScrollMax, this.setScrollPx + e.deltaY * 0.75));
        }
      }, { passive: true });
    }
    onRealUpdate(rdt => this.update(rdt));
  }

  private get inBuild() { return this.page === 'build'; }
  private get inSettings() { return this.page === 'set' || this.page === 'keys'; }
  private get previewing() { return !!this.host.previewing?.(); }

  private clearOverviewSlots3D() {
    for (let i = 0; i < 3; i++) {
      const s = this.overviewSlots3D[i];
      if (!s) continue;
      s.model.dispose();
      s.back.geometry.dispose();
      (s.back.material as THREE.Material).dispose();
      s.root.parent?.remove(s.root);
      this.overviewSlots3D[i] = null;
    }
  }

  private setOverviewSlotsVisible(v: boolean) {
    for (const s of this.overviewSlots3D) if (s) s.root.visible = v;
  }

  private clearRelicEmblem3D() {
    const s = this.relicEmblem3D;
    if (!s) return;
    s.model.dispose();
    s.back.geometry.dispose();
    (s.back.material as THREE.Material).dispose();
    s.root.parent?.remove(s.root);
    this.relicEmblem3D = null;
  }

  private setRelicEmblemVisible(v: boolean) {
    if (this.relicEmblem3D) this.relicEmblem3D.root.visible = v;
  }

  private syncRelicEmblem3D(e: SkillEntry | null) {
    const rc = this.stage.relicCenter;
    if (!e || !rc || this.previewing) {
      this.setRelicEmblemVisible(false);
      return;
    }
    const L = this.host.L;
    const key = `${e.kind}:${e.id}:${e.icon}:${e.upgrade ? 1 : 0}`;
    if (!this.relicEmblem3D || this.relicEmblem3D.key !== key) {
      this.clearRelicEmblem3D();
      const root = new THREE.Group();
      root.userData.noTilt = true;
      const back = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0x07080d, transparent: true, opacity: 0.94, depthWrite: false }),
      );
      back.renderOrder = 58;
      root.add(back);
      const realKey = e.customGlyph ? itemForCard(e.id) : null;
      const model = (realKey ? itemModel(realKey) : null)
        ?? (e.customGlyph ? glyphIcon3D(`rel_${e.kind}_${e.id}`, e.customGlyph, e.col) : (e.upgrade ? skillUpgradeIcon3D(e.icon) : skillIcon3D(e.icon)));
      model.traverse(o => { o.renderOrder = 63; });
      root.add(model);
      L.scene.add(root);
      this.relicEmblem3D = { key, root, back, model };
    }
    const cur = this.relicEmblem3D;
    L.at(rc.x, rc.y, 0.12, cur.root.position);
    const u = L.px(1, 0.12);
    cur.back.scale.set(rc.size * u, rc.size * u, 1);
    cur.model.position.set(0, 0, 0.24);
    cur.model.scale.setScalar(rc.size * 0.78 * u);
    cur.model.rotation.set(0.24, -0.24, 0);
    cur.model.idle(this.t, 0.012, 0.18);
    cur.model.setGlow(1.16);
    cur.model.setDim(0);
    cur.root.visible = true;
  }

  open(page: Page = 'main', o: { fromTitle?: boolean; quickClose?: boolean; tab?: 0 | 1 | 2 } = {}) {
    const p: Page = page === 'owned' || page === 'skills' ? 'build' : page;
    this.fromTitle = !!o.fromTitle;
    this.quickClose = !!o.quickClose;
    this.heroTab = o.tab ?? 0;
    this.stage.overviewSlot = 0;
    this.on = true;
    PAUSE.menu = true;
    if (!this.fromTitle) PAUSE.on = true;
    this.openT = 0;
    this.wait = null;
    padNav.sync();
    cue('scroll', 0.6);
    this.go(p, true);
  }

  private releaseClosedAssets() {
    this.mainPlane.release();
    this.setPlane.release();
    this.list.close();
    this.stage.hide();
    this.tipMode = null;
    this.clearOverviewSlots3D();
    this.clearRelicEmblem3D();
    this.tabPlates.hidePrefix('pause.');
    this.tabRects = [];
    this.topBackRect = null;
    this.footerRects = [];
    this.rowRects = [];
    if (typeof GameGlobal !== 'undefined' || G.__ubTapMiniGame) trimIconTemplates(14);
  }

  close() {
    if (!this.on) return;
    this.host.stopPreview?.();
    this.on = false;
    this.wait = null;
    this.setDrag = null;
    this.downAt = -1;
    this.setScrollVel = 0;
    PAUSE.menu = false;
    PAUSE.on = false;
    cue('deselect', 0.4);
    this.releaseClosedAssets();
    this.host.closed();
  }

  private build(): Row[] {
    const h = this.host;
    if (this.page === 'main') {
      const hasBuild = !!(h.buildTabs || h.build || h.owned || h.skills);
      const showKeysRow = PAD.device !== 'touch';
      const exitRows: Row[] = [
        ...(h.canGiveUp() ? [{ id: 'quit', label: () => '归返古窑' }] : []),
        ...(h.toTitle ? [{ id: 'title', label: () => h.onRun?.() ? '存盘退出' : '回主画面' }] : []),
      ];
      if (exitRows.length > 0) exitRows[0].groupBreak = true;
      return [
        { id: 'resume', label: () => (h.onRun?.() ? '继续战斗' : '继续') },
        ...(hasBuild ? [{
          id: 'build',
          label: () => '刀客总览',
          badge: () => {
            const bc = h.boonCount?.();
            return bc && bc.count > 0 ? msg`秘传 ${bc.count}/${bc.cap}` : '';
          },
        }] : []),
        { id: 'set', label: () => '器用设置' },
        ...(showKeysRow ? [{ id: 'keys', label: () => '按键改配' }] : []),
        ...exitRows,
      ];
    }
    if (this.page === 'build') return [];
    if (this.page === 'keys') {
      return [
        { id: 'preset', label: () => controlPresetLabel() },
        ...ALL_ACTIONS.map((a, idx) => ({ id: 'act', act: a, label: () => ACTION_FULL_TITLE[a] ?? ACTION_WORD[a], groupBreak: idx === 0 })),
        { id: 'reset', label: () => '恢复默认键位', groupBreak: true },
      ];
    }
    if (this.page === 'set') {
      return h.settings.filter(s => !s.show || s.show()).map((s, i) => ({ id: s.id ?? `s${i}`, label: s.label, run: s.run, step: s.step }));
    }
    if (this.page === 'askTitle') return [{ id: 'yesTitle', label: () => '存盘退出' }, { id: 'no', label: () => '继续留下' }];
    return [{ id: 'yes', label: () => '确认归返古窑' }, { id: 'no', label: () => '再战片刻' }];
  }

  private openHeroTab(tab: 0 | 1 | 2, focusId?: string, silent = false) {
    this.heroTab = tab;
    this.tipMode = null;
    this.tabPlates.hide('pause.glossary');
    this.stage.setActiveTerm(null);
    if (tab === 0 && this.host.heroStats) {
      this.list.close();
      this.stage.overviewHot = -1;
    } else {
      this.setOverviewSlotsVisible(false);
      const tabs = this.host.buildTabs?.();
      const secs = tabs
        ? (tab === 1 ? tabs.weapon : tabs.boons)
        : (this.host.build?.() ?? this.host.skills?.() ?? this.host.owned?.() ?? []);
      this.list.open(secs);
      if (focusId) this.list.selectById(focusId);
    }
    if (!silent) cue('tick', 0.35);
  }

  setHeroTab(tab: 0 | 1 | 2) {
    if (this.on && this.page === 'build') this.openHeroTab(tab);
  }

  private go(page: Page, first = false) {
    const p: Page = page === 'owned' || page === 'skills' ? 'build' : page;
    this.page = p;
    this.tipMode = null;
    this.tabPlates.hide('pause.glossary');
    this.stage.setActiveTerm(null);
    this.rows = this.build();
    this.wait = null;
    this.sel = p === 'ask' || p === 'askTitle' ? 1 : 0;
    this.setScrollPx = 0;
    this.setScrollMax = 0;
    this.setScrollVel = 0;
    this.setDrag = null;
    this.downAt = -1;
    this.rowRects = [];
    this.pageT = 0;
    if (!first) cue('tick', 0.35);
    if (p === 'build') {
      this.mainPlane.release();
      this.setPlane.release();
      this.openHeroTab(this.heroTab, undefined, true);
    } else {
      this.list.close();
      this.stage.hide();
      this.clearOverviewSlots3D();
      this.clearRelicEmblem3D();
      if (!this.inSettings) {
        this.setPlane.release();
        this.tabPlates.hidePrefix('pause.');
        this.tabRects = [];
        this.topBackRect = null;
        this.footerRects = [];
      } else {
        this.mainPlane.release();
      }
    }
  }

  private activateOverviewSlot(slot: 0 | 1 | 2) {
    if (slot === 0) {
      this.openHeroTab(1, 'lianhuan');
      cue('select', 0.45);
    } else if (slot === 1) {
      const hs = this.host.heroStats?.();
      this.openHeroTab(2, hs?.keepsakeId ? 'ks_' + hs.keepsakeId : undefined);
      cue('select', 0.45);
    } else {
      this.openHeroTab(2);
      cue('select', 0.45);
    }
  }

  private listOk() {
    if (this.heroTab === 0 && this.host.heroStats) {
      this.activateOverviewSlot(this.stage.overviewSlot);
      return;
    }
    const e = this.list.entry;
    if (!e) return;
    if (e.kind === 'manual' && this.host.preview?.(e.id)) { cue('select', 0.5); return; }
  }

  private tipMode: null | { kind: 'single'; termId: TermId; anchor: TermHit; pinned: boolean } | { kind: 'sheet' } = null;

  private buildGlossaryTerms(): TermId[] {
    if (!this.inBuild || this.heroTab <= 0) return [];
    const e = this.list.entry;
    if (!e) return [];
    return extractGlossaryTerms([e.effect, e.num, e.resNote]);
  }

  private dismissGlossary(): boolean {
    if (!this.tipMode) return false;
    this.tipMode = null;
    this.tabPlates.hide('pause.glossary');
    this.stage.setActiveTerm(null);
    cue('deselect', 0.3);
    return true;
  }

  toggleGlossary(): boolean {
    if (!this.on || !this.inBuild || this.heroTab <= 0 || this.previewing) return false;
    if (this.tipMode?.kind === 'sheet') {
      return this.dismissGlossary();
    }
    const terms = this.buildGlossaryTerms();
    if (!terms.length) return false;
    this.tipMode = { kind: 'sheet' };
    this.stage.setActiveTerm(null);
    cue('click', 0.35);
    return true;
  }

  private back() {
    if (this.dismissGlossary()) return;
    if (this.previewing) { this.host.stopPreview?.(); cue('deselect', 0.4); return; }
    if (this.wait) { this.wait = null; cue('deselect', 0.4); return; }
    if (this.page === 'main' || (this.inSettings && this.fromTitle) || (this.page === 'build' && this.quickClose)) {
      this.close();
      return;
    }
    const was = this.page;
    cue('deselect', 0.4);
    this.go('main');
    const wantId = was === 'ask' ? 'quit' : was === 'askTitle' ? 'title' : was === 'keys' ? 'keys' : was;
    const idx = this.rows.findIndex(r => r.id === wantId);
    this.sel = idx >= 0 ? idx : Math.max(0, this.rows.findIndex(r => r.id === 'set'));
  }

  private ok() {
    const r = this.rows[this.sel];
    if (!r) return;
    switch (r.id) {
      case 'resume': this.close(); return;
      case 'keys': cue('select', 0.5); this.go('keys'); return;
      case 'set': cue('select', 0.5); this.go('set'); return;
      case 'build': case 'owned': case 'skills': cue('select', 0.5); this.heroTab = 0; this.go('build'); return;
      case 'quit': cue('select', 0.5); this.go('ask'); return;
      case 'title': cue('select', 0.5); if (this.host.onRun?.()) this.go('askTitle'); else this.leaveToTitle(); return;
      case 'yesTitle': this.leaveToTitle(); return;
      case 'back': case 'no': this.back(); return;
      case 'yes':
        this.on = false; this.wait = null; PAUSE.menu = false; PAUSE.on = false;
        this.releaseClosedAssets();
        this.host.closed(); this.host.giveUp();
        return;
      case 'preset': toggleControlPreset(); cue('select', 0.5); this.rows = this.build(); return;
      case 'reset': resetBinds(); cue('select', 0.6); this.rows = this.build(); return;
      case 'act': {
        const p = activePad();
        this.wait = { i: this.sel, t: 5, startedAt: performance.now(), prev: p ? p.buttons.map((_, idx) => padBtnDown(p, idx)) : [] };
        cue('select', 0.4);
        return;
      }
      default:
        if (r.run) {
          r.run();
          if (r.id !== 'language') cue('click', 0.5);
          this.rows = this.build();
          this.sel = Math.min(this.sel, Math.max(0, this.rows.length - 1));
        }
    }
  }

  private leaveToTitle() {
    this.on = false; this.wait = null; PAUSE.menu = false; PAUSE.on = false;
    this.releaseClosedAssets();
    this.host.closed(); this.host.toTitle?.();
  }

  private moveSel(d: number) {
    if (this.inBuild) {
      if (this.heroTab === 0 && this.host.heroStats) {
        this.stage.overviewSlot = ((this.stage.overviewSlot + d + 3) % 3) as 0 | 1 | 2;
        cue('tick', 0.3);
        return;
      }
      if (this.list.on) {
        this.list.move(d);
        if (this.tipMode?.kind === 'single') { this.tipMode = null; this.stage.setActiveTerm(null); }
        else if (this.tipMode?.kind === 'sheet' && !this.buildGlossaryTerms().length) this.tipMode = null;
        cue('tick', 0.3);
        return;
      }
    }
    const n = this.rows.length;
    if (!n) return;
    this.sel = (this.sel + d + n) % n;
    if (this.inSettings) this.ensureSetSelVisible();
    cue('tick', 0.3);
  }

  private ensureSetSelVisible() {
    const viewH = this.setListBox.h;
    const step = Math.max(24, this.setRowStep);
    if (viewH <= 0 || this.setScrollMax <= 0) return;
    const rowTop = this.sel * step;
    const rowBot = rowTop + step;
    const pad = Math.round(step * 0.25);
    this.setScrollVel = 0;
    if (rowTop < this.setScrollPx + pad) {
      this.setScrollPx = Math.max(0, rowTop - pad);
    } else if (rowBot > this.setScrollPx + viewH - pad) {
      this.setScrollPx = Math.min(this.setScrollMax, rowBot - viewH + pad);
    }
  }

  private stepHeroTab(d: number) {
    if (!this.inBuild || !this.host.buildTabs) return;
    const next = ((this.heroTab + d + 3) % 3) as 0 | 1 | 2;
    this.openHeroTab(next);
  }

  private switchSettingsTab(toKeys: boolean) {
    const target: Page = toKeys ? 'keys' : 'set';
    if (this.page !== target) this.go(target);
  }

  private stepSetting(dir: -1 | 1) {
    const r = this.rows[this.sel];
    if (!r) return;
    if (r.step) {
      r.step(dir);
      cue('tick', 0.4);
      this.rows = this.build();
      this.sel = Math.min(this.sel, Math.max(0, this.rows.length - 1));
    } else {
      this.ok();
    }
  }

  private key(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || /^f\d+$/.test(k)) return;
    const heroTabKey = this.inBuild && !!this.host.buildTabs && ['q', 'e', 'arrowleft', 'arrowright', 'a', 'd'].includes(k);
    const glossaryKey = this.inBuild && this.heroTab > 0 && !this.previewing && (k === 'h' || k === '?' || k === '/');
    const setTabKey = this.inSettings && (k === 'q' || k === 'e');
    const setCycleKey = (this.page === 'set' || (this.page === 'keys' && this.rows[this.sel]?.id === 'preset'))
      && (k === 'arrowleft' || k === 'arrowright' || k === 'a' || k === 'd');
    const nav = ['arrowup', 'w', 'arrowdown', 's', 'enter', ' ', 'j', 'escape', 'backspace'].includes(k)
      || (this.inBuild && (k === 'pageup' || k === 'pagedown' || k === 'tab'))
      || heroTabKey || glossaryKey || setTabKey || setCycleKey;
    if (!this.wait && !nav) return;
    e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
    if (e.repeat && !this.inBuild) return;
    PAD.device = 'key'; syncPadCursor('key');
    if (this.wait) {
      if (k === 'escape') { this.wait = null; cue('deselect', 0.4); return; }
      this.bind('key', k);
      return;
    }
    if (k === 'arrowup' || k === 'w') this.moveSel(-1);
    else if (k === 'arrowdown' || k === 's') this.moveSel(1);
    else if (k === 'pageup' && this.list.on) this.list.scrollBy(-this.host.L.h * 0.5);
    else if (k === 'pagedown' && this.list.on) this.list.scrollBy(this.host.L.h * 0.5);
    else if (e.repeat) return;
    else if (glossaryKey) this.toggleGlossary();
    else if (heroTabKey) this.stepHeroTab(k === 'q' || k === 'arrowleft' || k === 'a' ? -1 : 1);
    else if (setTabKey) this.switchSettingsTab(this.page === 'set');
    else if (setCycleKey) this.stepSetting(k === 'arrowleft' || k === 'a' ? -1 : 1);
    else if (k === 'enter' || k === ' ' || k === 'j') { if (this.inBuild) this.listOk(); else this.ok(); }
    else this.back();
  }

  private bind(kind: 'key' | 'pad', code: string | number) {
    const w = this.wait, r = w ? this.rows[w.i] : null;
    if (!w || !r?.act) return;
    const res = rebind(kind, r.act, code);
    if (res === 'reserved') { cue('deny', 0.5); return; }
    this.wait = null;
    cue(res === 'ok' ? 'select' : 'click', 0.5);
    padNav.sync();
  }
  /** Desktop mouse button rebind (`0`=LMB, `1`=MMB, `2`=RMB, `3`/`4`=side buttons) while waiting for a key. */
  mouseRebind(button: number): boolean {
    if (!this.on || !this.wait) return false;
    if (performance.now() - this.wait.startedAt < 160) return true;
    if (button < 0 || button > 4) return false;
    PAD.device = 'key'; syncPadCursor('key');
    this.bind('key', `mouse${button}`);
    return true;
  }
  /** Right-click = Back in Pause/Settings/Hero menus (or binds RMB when actively waiting for a key!). */
  backFromMouse(): boolean {
    if (!this.on) return false;
    if (this.wait) return this.mouseRebind(2);
    this.back();
    return true;
  }

  private drag: { y: number; moved: number } | null = null;
  private setDrag: { startY: number; lastY: number; moved: number; scrolled: boolean; vel: number; lastT: number } | null = null;
  private downBack = false;
  private downDemo = false;
  private downSlot: 0 | 1 | 2 | -1 = -1;
  private downAt = -1;

  pointer(type: string, x: number, y: number, touch = false): boolean {
    if (!this.on) return false;
    if (this.wait) return true;

    // Top Console Bar Back & Tabs (shared by `刀客` and `系统设置 · 键位映射`)
    if ((this.inBuild && !this.previewing) || this.inSettings) {
      if (this.topBackRect) {
        const rb = this.topBackRect;
        const onTopBack = x >= rb.x && x <= rb.x + rb.w && y >= rb.y && y <= rb.y + rb.h;
        if (type === 'move') this.backHot = onTopBack ? 1 : 0;
        if (type === 'down' && onTopBack) { this.downBack = true; return true; }
        if (type === 'up' && this.downBack) {
          this.downBack = false;
          if (onTopBack) { if (touch) PAD.device = 'touch'; this.back(); }
          return true;
        }
      }
      if (type === 'down' || type === 'up') {
        const hitTab = this.tabRects.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        if (hitTab >= 0) {
          if (type === 'up') {
            if (touch) PAD.device = 'touch';
            if (this.inBuild) {
              if (hitTab !== this.heroTab) this.openHeroTab(hitTab as 0 | 1 | 2);
            } else {
              this.switchSettingsTab(hitTab === 1);
            }
          }
          return true;
        }
        const hitFoot = this.footerRects.find(fr => x >= fr.x && x <= fr.x + fr.w && y >= fr.y && y <= fr.y + fr.h);
        if (hitFoot) {
          if (type === 'up') {
            if (touch) PAD.device = 'touch';
            if (/Esc|\bB\b|返回/i.test(hitFoot.raw)) this.back();
            else if (/术语|Glossary/i.test(hitFoot.raw)) this.toggleGlossary();
            else if (/Q\s*\/\s*E|切换页签|切页/i.test(hitFoot.raw)) {
              if (this.inBuild) this.stepHeroTab(1);
              else this.switchSettingsTab(this.page === 'set');
            } else if (/Enter|\bA\b|查看详情|切换|确认/i.test(hitFoot.raw)) {
              if (this.inBuild) this.listOk(); else this.ok();
            }
          }
          return true;
        }
      }
    }

    if (this.inBuild) {
      if (this.previewing) { if (type === 'up') { this.host.stopPreview?.(); cue('deselect', 0.4); } return true; }
      if (this.heroTab === 0 && this.host.heroStats) {
        const hitSlot = this.stage.hitOverviewSlot(x, y);
        if (type === 'move') {
          this.stage.overviewHot = hitSlot;
          if (hitSlot !== -1 && hitSlot !== this.stage.overviewSlot) {
            this.stage.overviewSlot = hitSlot;
            cue('tick', 0.2);
          }
        }
        if (type === 'down' && hitSlot !== -1) {
          this.stage.overviewSlot = hitSlot;
          this.downSlot = hitSlot;
          return true;
        }
        if (type === 'up' && this.downSlot !== -1) {
          const picked = this.downSlot as 0 | 1 | 2;
          this.downSlot = -1;
          if (picked === hitSlot) {
            if (touch) PAD.device = 'touch';
            this.activateOverviewSlot(picked);
          }
          return true;
        }
        if (type === 'down' && this.stage.hitViewport(x, y)) { this.heroDrag = { x, moved: 0 }; return true; }
        if (type === 'move' && this.heroDrag) {
          const dx = x - this.heroDrag.x;
          this.heroDrag.x = x; this.heroDrag.moved += Math.abs(dx);
          this.stage.dragYaw(dx);
          return true;
        }
        if (type === 'up' && this.heroDrag) { this.heroDrag = null; return true; }
        return true;
      }
      const pad = touch || PAD.device === 'touch' ? 7 : 3;
      const hitTerm = this.stage.termHits.find(h => x >= h.x - pad && x <= h.x + h.w + pad && y >= h.y - pad && y <= h.y + h.h + pad);
      if (type === 'move' && !touch && this.tipMode?.kind !== 'sheet') {
        if (hitTerm) {
          if (!this.tipMode || this.tipMode.kind !== 'single' || this.tipMode.termId !== hitTerm.termId) {
            this.tipMode = { kind: 'single', termId: hitTerm.termId, anchor: hitTerm, pinned: false };
          }
        } else if (this.tipMode?.kind === 'single' && !this.tipMode.pinned) {
          this.tipMode = null;
        }
      }
      if (type === 'down') {
        if (hitTerm) {
          if (touch) PAD.device = 'touch';
          if (this.tipMode?.kind === 'single' && this.tipMode.pinned && this.tipMode.termId === hitTerm.termId) {
            this.dismissGlossary();
          } else {
            this.tipMode = { kind: 'single', termId: hitTerm.termId, anchor: hitTerm, pinned: true };
            cue('click', 0.35);
          }
          return true;
        }
        if (this.tipMode && (this.tipMode.kind === 'sheet' || this.tipMode.pinned)) {
          this.dismissGlossary();
          return true;
        }
      }
      const onDemo = this.stage.hitDemoBtn(x, y);
      if (type === 'move') this.stage.demoBtnHot = onDemo;
      if (type === 'down' && onDemo) { this.downDemo = true; return true; }
      if (type === 'up' && this.downDemo) { this.downDemo = false; if (onDemo) { if (touch) PAD.device = 'touch'; this.listOk(); } return true; }
      if (type === 'down') { this.drag = { y, moved: 0 }; }
      else if (type === 'move' && this.drag) { const d = this.drag.y - y; this.drag.moved += Math.abs(d); this.drag.y = y; this.list.scrollBy(d); }
      else if (type === 'up' && this.drag) {
        const tap = this.drag.moved < 8; this.drag = null;
        const li = this.list.hit(x, y);
        if (tap && li >= 0) { this.list.sel = li; cue('tick', 0.25); }
      }
      else if (type === 'move') { const li = this.list.hit(x, y); if (li >= 0 && li !== this.list.sel) { this.list.sel = li; cue('tick', 0.25); } }
      return true;
    }

    // Main Pause / Confirm / Settings rows hit-test
    const hit = this.rowRects.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    const hitIdx = hit ? hit.i : -1;
    // Desktop mouse hover updates focus ONLY when NOT touch and NOT actively dragging/scrolling!
    if (type === 'move' && !touch && !this.setDrag && hitIdx >= 0 && hitIdx !== this.sel) {
      this.sel = hitIdx;
      cue('tick', 0.25);
    }
    if (type === 'down') {
      this.downAt = hitIdx;
      if (this.inSettings) {
        this.setScrollVel = 0;
        const b = this.setListBox;
        const inList = b.w > 0 && x >= b.x - 12 && x <= b.x + b.w + 18 && y >= b.y - 8 && y <= b.y + b.h + 8;
        if (inList && this.setScrollMax > 0) {
          this.setDrag = { startY: y, lastY: y, moved: 0, scrolled: false, vel: 0, lastT: performance.now() };
        } else {
          this.setDrag = null;
        }
      }
    }
    if (type === 'move' && this.inSettings && this.setDrag) {
      const now = performance.now();
      const dtMs = Math.max(4, now - this.setDrag.lastT);
      const dy = this.setDrag.lastY - y;
      this.setDrag.moved = Math.max(this.setDrag.moved, Math.abs(y - this.setDrag.startY));
      if (this.setDrag.scrolled || this.setDrag.moved >= 6) {
        this.setDrag.scrolled = true;
        this.downAt = -1; // scrolling strictly cancels tap selection so finger drag NEVER selects or toggles a row
        this.setScrollPx = Math.max(0, Math.min(this.setScrollMax, this.setScrollPx + dy));
        const instVel = (dy / dtMs) * 1000;
        this.setDrag.vel = this.setDrag.vel * 0.45 + instVel * 0.55;
      }
      this.setDrag.lastY = y;
      this.setDrag.lastT = now;
    }
    if (type === 'up' || type === 'cancel') {
      const was = this.downAt;
      const sd = this.setDrag;
      const scrolled = !!sd && (sd.scrolled || sd.moved >= 8);
      if (type === 'up' && sd?.scrolled && Math.abs(sd.vel) > 60) {
        this.setScrollVel = Math.max(-1600, Math.min(1600, sd.vel));
      }
      this.downAt = -1;
      this.setDrag = null;
      if (type === 'up' && !scrolled && hitIdx >= 0 && hitIdx === was) {
        this.sel = hitIdx;
        if (touch) PAD.device = 'touch';
        const tg = this.toggleGeoms.get(hitIdx);
        const sg = this.stepperGeoms.get(hitIdx);
        if (tg && x >= tg.x0 && x <= tg.x1) {
          const wantOn = x < tg.midX;
          if (wantOn !== tg.on) this.ok();
          else cue('tick', 0.2);
        } else if (sg && x >= sg.x0 && x <= sg.x1 && this.rows[hitIdx]?.step) {
          this.stepSetting(x < sg.midX ? -1 : 1);
        } else {
          this.ok();
        }
      }
    }
    return true;
  }

  renderMiniWorld(renderer: THREE.WebGLRenderer) {
    if (this.on && this.inBuild && !this.previewing) this.stage.renderMiniWorld(renderer);
  }

  private syncOverviewSlotModels(hs: HeroShowcaseData, mc: { def: ModelDef; weaponId: WeaponId; weaponLv: number } | undefined) {
    const L = this.host.L;
    const wid = mc?.weaponId ?? 'hanshan';
    const specs: Array<{ key: string; make: () => Model3D }> = [
      { key: `wep:${wid}`, make: () => weaponUiModel(wid, false) },
      {
        key: `ks:${hs.keepsakeId ?? 'none'}`,
        make: () => (hs.keepsakeId ? itemModel('ks_' + hs.keepsakeId) : itemModel('keepsakeBox'))
          ?? glyphIcon3D(`ov_ks_${hs.keepsakeId ?? 'none'}`, hs.keepsakeGlyph ?? DEFAULT_KS_GLYPH, 0x5c6270),
      },
      {
        key: `arc:${hs.arcanaModelKey ?? 'medBowl'}`,
        make: () => itemModel(hs.arcanaModelKey ?? 'medBowl') ?? itemModel('medBowl')!,
      },
    ];
    for (let i = 0; i < 3; i++) {
      const sp = specs[i];
      let cur = this.overviewSlots3D[i];
      if (!cur || cur.key !== sp.key) {
        if (cur) {
          cur.model.dispose();
          cur.back.geometry.dispose();
          (cur.back.material as THREE.Material).dispose();
          cur.root.parent?.remove(cur.root);
        }
        const root = new THREE.Group();
        root.userData.noTilt = true;
        const back = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({ color: 0x2c2012, transparent: true, opacity: 0, depthWrite: false }),
        );
        back.renderOrder = 58;
        root.add(back);
        const model = sp.make();
        model.traverse(o => { o.renderOrder = 63; });
        root.add(model);
        L.scene.add(root);
        cur = this.overviewSlots3D[i] = { key: sp.key, root, back, model };
      }
      const center = this.stage.slotCenters[i];
      const rect = this.stage.slotRects[i];
      if (center && rect) {
        const focused = this.stage.overviewSlot === i || this.stage.overviewHot === i;
        L.at(rect.x + rect.w / 2, rect.y + rect.h / 2, 0.1, cur.root.position);
        const u = L.px(1, 0.1);
        cur.back.scale.set(rect.w * u, rect.h * u, 1);
        const bm = cur.back.material as THREE.MeshBasicMaterial;
        bm.color.setHex(focused ? 0x2d1f11 : 0x0b0c12);
        bm.opacity = focused ? 0.82 : 0.62;

        const dx = (center.x - (rect.x + rect.w / 2)) * u;
        const dy = ((rect.y + rect.h / 2) - center.y) * u;
        cur.model.position.set(dx, dy, 0.24);
        cur.model.scale.setScalar(center.size * (i === 0 ? 1.02 : 0.88) * u);
        if (i === 0) {
          cur.model.rotation.set(0, 0, 0.18);
          cur.model.idle(this.t, 0.012, 0.16);
        } else {
          cur.model.rotation.set(0.24, -0.24, 0);
          cur.model.idle(this.t, 0.012, 0.18);
        }
        cur.model.setGlow(focused ? 1.18 : 0.92);
        cur.model.setDim(i === 1 && !hs.keepsakeId ? 0.58 : focused ? 0 : 0.10);
        cur.root.visible = !this.previewing;
      } else {
        cur.root.visible = false;
      }
    }
  }

  private renderMainPause() {
    const L = this.host.L, W = L.w, H = L.h;
    const kk = uiFitScale(W, H, 0.56, 2.8);
    const tk = uiTextScale(W, H);
    const isMob = H < 540;
    const safe = uiSafeInsets(W, H);
    const ent = Math.min(1, this.pageT / 0.22);

    const headTitle = this.page === 'ask' ? '归返古窑' : this.page === 'askTitle' ? '存盘退出' : '暂歇';
    const sealC1 = this.page === 'ask' ? '折' : this.page === 'askTitle' ? '封' : '止';
    const sealC2 = this.page === 'ask' ? '返' : this.page === 'askTitle' ? '刀' : '戈';
    const subNote = this.page === 'ask'
      ? '视同战死：本趟秘传尽失，残铁与药引照常带回'
      : this.page === 'askTitle'
        ? '保留当前房间与构筑进度，下次「继续江湖」接着打'
        : (this.host.runLabel?.() ?? (this.host.onRun?.() ? '江湖途中' : '断碑古窑 · 备战'));
    const statusStr = this.host.statusLine?.() ?? '';
    const leftPrompt = PAD.device === 'touch'
      ? ''
      : PAD.device === 'pad'
        ? `十字键 ${t('选择')} · ${padName(0)} ${t('确认')} · ${padName(1)} ${t('继续')}`
        : `↑ ↓ ${t('选择')} · Enter ${t('确认')} · Esc ${t('继续')}`;

    const rowData = this.rows.map(r => ({
      lbl: t(r.label()),
      bdg: r.badge ? r.badge() : '',
      brk: !!r.groupBreak,
    }));

    const leftX = Math.max(48 * kk, safe.left + 26 * kk);
    const rightEdge = W - Math.max(42 * kk, safe.right + 22 * kk);
    const footBarY = isMob
      ? H - Math.max(36, Math.round(safe.bottom * 0.65 + 24))
      : H - Math.max(38 * kk, safe.bottom * 0.6 + 26 * kk);
    const topStart = isMob
      ? Math.max(24, safe.top + Math.round(16 * kk))
      : Math.max(52 * kk, safe.top + 24 * kk);

    // Precompute exact CSS row hitboxes so pointer click/hover aligns 1:1 with drawn text!
    const titleH = Math.round(isMob ? 48 * tk : 54 * kk);
    const subH = Math.round(isMob ? 24 * tk : 24 * kk);
    const ruleY = topStart + titleH + subH + Math.round(isMob ? 8 : 12 * kk);
    const availRowsH = Math.max(120, footBarY - Math.round(isMob ? 12 : 18 * kk) - (ruleY + Math.round(isMob ? 12 : 20 * kk)));
    const extraBreaks = rowData.filter(d => d.brk).length;
    const rowH = Math.max(
      isMob ? 34 : 26,
      Math.min(
        Math.round(isMob ? H * 0.095 : 44 * kk),
        Math.floor(availRowsH / Math.max(1, rowData.length + extraBreaks * 0.42)),
      ),
    );
    const breakGap = Math.round(rowH * 0.40);
    const colW = Math.min(Math.round(isMob ? 340 * tk : 330 * kk), Math.round(W * (isMob ? 0.44 : 0.34)));

    const nextRects: HitRowRect[] = [];
    let curY = ruleY + Math.round(isMob ? 12 : 18 * kk);
    rowData.forEach((d, idx) => {
      if (d.brk) curY += breakGap;
      nextRects.push({ i: idx, x: leftX - 12 * kk, y: curY, w: colW + 24 * kk, h: rowH });
      curY += rowH;
    });
    this.rowRects = nextRects;

    const pKey = [
      'pm5', W, H, this.page, this.sel, headTitle, subNote, statusStr, leftPrompt,
      safe.left, safe.right, safe.top, safe.bottom,
      rowData.map(d => `${d.lbl}:${d.bdg}:${d.brk ? 1 : 0}`).join('|'),
    ].join('~');

    this.mainPlane.set(pKey, W, H, (g, cw, ch, dpr) => {
      // 1. Soft atmospheric sumi-ink vignette along the left 48% ONLY (leaves 3D Liu Bai on the right 100% vivid!)
      const bgGrad = g.createLinearGradient(0, 0, cw * 0.56, 0);
      bgGrad.addColorStop(0, 'rgba(4, 5, 10, 0.82)');
      bgGrad.addColorStop(0.58, 'rgba(6, 7, 13, 0.54)');
      bgGrad.addColorStop(0.86, 'rgba(6, 7, 13, 0.16)');
      bgGrad.addColorStop(1, 'rgba(4, 5, 10, 0)');
      g.fillStyle = bgGrad;
      g.fillRect(0, 0, Math.round(cw * 0.58), ch);

      // Subtle bottom strip gradient so the bottom hairline & status readout stay legible on bright snow/stone
      const botBand = Math.round((isMob ? 56 : 68 * kk) * dpr);
      const botGrad = g.createLinearGradient(0, ch - botBand, 0, ch);
      botGrad.addColorStop(0, 'rgba(4, 5, 10, 0)');
      botGrad.addColorStop(1, 'rgba(4, 5, 10, 0.78)');
      g.fillStyle = botGrad;
      g.fillRect(0, ch - botBand, cw, botBand);

      // 2. Calligraphic dry-brush header "暂 歇" + vermilion seal [止戈]
      const lx = Math.round(leftX * dpr);
      const ty = Math.round(topStart * dpr);
      const headLoc = language === 'zh' && headTitle.length === 2 ? `${headTitle[0]} ${headTitle[1]}` : t(headTitle);
      const headPx = Math.max(Math.round(32 * dpr), Math.round((isMob ? 46 * tk : 50 * kk) * dpr));
      g.save();
      g.font = `900 ${headPx}px ${BODY_FONT.family}`;
      g.textBaseline = 'top';
      g.textAlign = 'left';
      g.fillStyle = '#05060a';
      g.fillText(headLoc, lx + Math.round(2 * dpr), ty + Math.round(3 * dpr));
      g.fillStyle = '#f6efe0';
      g.fillText(headLoc, lx, ty);
      const headW = g.measureText(headLoc).width;
      g.restore();

      if (language === 'zh') {
        const sw = Math.max(Math.round(18 * dpr), Math.round((isMob ? 23 * tk : 24 * kk) * dpr));
        const sh = Math.round(sw * 1.62);
        drawVermilionChop(g, lx + headW + Math.round(14 * kk * dpr), ty + Math.round(5 * kk * dpr), sw, sh, sealC1, sealC2, dpr);
      }

      // 3. Chapter / room subtitle + 1px antique-gold hairline divider
      const subPx = Math.max(Math.round(14.5 * dpr), Math.round(17.5 * tk * dpr));
      const subTxt = t(subNote);
      let fitSub = subPx;
      const maxSubW = Math.round(cw * (isMob ? 0.50 : 0.44));
      while (fitSub > Math.round(11.5 * dpr) && bodyW(subTxt, fitSub) > maxSubW) fitSub--;
      bodyText(g, subTxt, lx, Math.round((topStart + titleH) * dpr), fitSub, '#dcd0ba', 'left', '#06070b');

      const ry = Math.round(ruleY * dpr);
      const ruleSpan = Math.round((colW + 24 * kk) * dpr);
      const rGrad = g.createLinearGradient(lx, 0, lx + ruleSpan, 0);
      rGrad.addColorStop(0, 'rgba(208, 168, 96, 0.72)');
      rGrad.addColorStop(0.75, 'rgba(208, 168, 96, 0.28)');
      rGrad.addColorStop(1, 'rgba(208, 168, 96, 0)');
      g.fillStyle = rGrad;
      g.fillRect(lx, ry, ruleSpan, Math.max(1, Math.round(dpr)));

      // 4. Frameless menu rows (focused row gets sumi-ink wash + ◈ + curved cold-steel Han sabre underline!)
      nextRects.forEach((rc, idx) => {
        const d = rowData[idx];
        const sel = idx === this.sel;
        const rx = Math.round(leftX * dpr);
        const ry0 = Math.round(rc.y * dpr);
        const rh = Math.round(rc.h * dpr);
        const rw = Math.round(colW * dpr);
        const bgTop = ry0 - Math.round(rh * 0.06);
        const bgBot = ry0 + rh - Math.round(rh * 0.10);
        const midY = Math.round((bgTop + bgBot) * 0.5);

        if (sel) {
          const ink = g.createLinearGradient(rx - Math.round(18 * kk * dpr), 0, rx + rw, 0);
          ink.addColorStop(0, 'rgba(5, 6, 10, 0)');
          ink.addColorStop(0.08, 'rgba(6, 7, 12, 0.80)');
          ink.addColorStop(0.62, 'rgba(18, 14, 11, 0.58)');
          ink.addColorStop(1, 'rgba(5, 6, 10, 0)');
          g.fillStyle = ink;
          g.fillRect(rx - Math.round(18 * kk * dpr), bgTop, rw + Math.round(18 * kk * dpr), bgBot - bgTop);

          drawGoldDiamond(g, rx - Math.round(2 * kk * dpr), midY, Math.max(4, Math.round(rh * 0.14)), '#f2cb72');
          drawFocusHairline(g, rx - Math.round(10 * kk * dpr), rx + Math.round(rw * 0.94), bgBot, dpr);
        }

        const textX = rx + Math.round(16 * kk * dpr);
        let fpx = Math.max(Math.round(16.5 * dpr), Math.round(rh * (sel ? 0.56 : 0.50)));
        while (fpx > Math.round(12.5 * dpr) && bodyW(d.lbl, fpx) > rw * 0.72) fpx--;
        const txtCol = sel ? '#fff8e8' : (d.brk || idx > 0 && rowData.slice(0, idx).some(x => x.brk) ? '#c2b8a8' : '#ded6c6');
        bodyText(g, d.lbl, textX, bodyMidY(midY, fpx), fpx, txtCol, 'left', '#06070b');

        if (d.bdg) {
          const bpx = Math.max(Math.round(13.5 * dpr), Math.round(rh * 0.36));
          const bTxt = d.bdg;
          const bw = Math.ceil(bodyW(bTxt, bpx)) + Math.round(14 * tk * dpr);
          const bh = Math.round(bpx * 1.38);
          const bx = textX + Math.ceil(bodyW(d.lbl, fpx)) + Math.round(12 * kk * dpr);
          const by = Math.round(midY - bh * 0.5);
          g.fillStyle = 'rgba(58, 42, 22, 0.76)';
          g.fillRect(bx, by, bw, bh);
          g.strokeStyle = 'rgba(210, 168, 92, 0.56)';
          g.lineWidth = Math.max(1, dpr * 0.85);
          g.strokeRect(bx, by, bw, bh);
          bodyText(g, bTxt, bx + bw * 0.5, bodyMidY(midY, bpx), bpx, '#f0ce82', 'center', '#06070b');
        }
      });

      // 5. Full-width 1px bottom bronze hairline + left legend + right loadout/wallet summary
      const fby = Math.round(footBarY * dpr);
      const rxMax = Math.round(rightEdge * dpr);
      g.fillStyle = 'rgba(168, 134, 82, 0.56)';
      g.fillRect(lx, fby, Math.max(40, rxMax - lx), Math.max(1, Math.round(dpr)));

      const footTextY = fby + Math.round((isMob ? 6 : 9 * kk) * dpr);
      const footPx = Math.max(Math.round(14 * dpr), Math.round(15.5 * tk * dpr));
      if (leftPrompt) {
        bodyText(g, leftPrompt, lx, footTextY, footPx, '#c4baa8', 'left', '#06070b');
      }
      if (statusStr) {
        let spx = footPx;
        const maxStatW = leftPrompt ? (rxMax - lx) * 0.62 : (rxMax - lx) * 0.94;
        while (spx > Math.round(11 * dpr) && bodyW(statusStr, spx) > maxStatW) spx--;
        bodyText(g, statusStr, rxMax, footTextY, spx, '#ebe0ca', 'right', '#06070b');
      }
    });

    this.mainPlane.place(W * 0.5, H * 0.5, ent * this.fade, 6);
  }

  private renderUnifiedSettings() {
    const L = this.host.L, W = L.w, H = L.h;
    const kk = uiFitScale(W, H, 0.56, 2.8);
    const tk = uiTextScale(W, H);
    const isMob = H < 540;
    const safe = uiSafeInsets(W, H);
    const ent = Math.min(1, this.pageT / 0.20);

    // 1. Top Console Bar (`[Esc] 返回 | 设置   常规 · 按键`)
    const tabs = [
      { id: 'set', label: '常规' },
      { id: 'keys', label: '按键' },
    ];
    const topRes = this.tabPlates.setConsoleTopBar('pause.topBar', {
      title: '设置',
      backHot: !!this.backHot,
      tabs,
      activeTab: this.page === 'keys' ? 1 : 0,
      wallet: this.fromTitle ? undefined : this.host.wallet?.(),
      visible: true,
    });
    this.topBackRect = topRes.backRect;
    this.tabRects = topRes.tabRects;

    // 2. Bottom Console Footer
    const footStr = PAD.device === 'touch'
      ? ''
      : PAD.device === 'pad'
        ? (this.page === 'keys'
          ? `十字键 选择 | ${padName(0)} 改键 | LB / RB 切换页签 | ${padName(1)} 返回`
          : `十字键 选择 | ◀ ▶ / ${padName(0)} 切换 | LB / RB 切换页签 | ${padName(1)} 返回`)
        : (this.page === 'keys'
          ? '↑↓ 选择 | Enter 改键 | Q / E 切换页签 | Esc 返回'
          : '↑↓ 选择 | ← → / Enter 切换 | Q / E 切换页签 | Esc 返回');
    if (footStr) {
      const footY = H - Math.max(safe.compact ? 17 : 28 * kk, safe.bottom * 0.5 + 15);
      this.footerRects = this.tabPlates.setFooter('pause.footer', footStr, safe.left + (W - safe.left - safe.right) * 0.5, footY, true);
    } else {
      this.footerRects = [];
      this.tabPlates.hide('pause.footer');
    }

    const topBarH = Math.max(topRes.barH, Math.round(H * 0.082), safe.capsuleBottom + 8, safe.top + 34);
    const botBarH = footStr ? Math.round(H * (safe.compact ? 0.078 : 0.086)) + safe.bottom * 0.45 : Math.max(12, safe.bottom + 10);
    const yTop = topBarH + Math.round((isMob ? 8 : 14) * kk);
    const yBot = H - botBarH - Math.round((isMob ? 8 : 12) * kk);
    const bandH = Math.max(160, yBot - yTop);

    const xMin = Math.max(36 * kk, safe.left + 16);
    const xMax = W - Math.max(36 * kk, safe.right + 16);
    const bandW = Math.max(320, xMax - xMin);
    const leftColW = Math.round(bandW * 0.555);
    const rightW = Math.round(bandW * 0.410);
    const rightX = xMax - rightW;

    const gapY = Math.round(6 * kk);
    // Size rows comfortably, and when scrollable tune rowH slightly so the bottom edge ALWAYS shows a clear ~45% half-row peek
    const baseRowH = Math.max(isMob ? 46 : 42, Math.round((isMob ? 54 : 52) * tk));
    let rowH = Math.min(Math.round(58 * tk), baseRowH);
    const rawContentH = this.rows.length * rowH + Math.max(0, this.rows.length - 1) * gapY;
    const isScrollable = rawContentH > bandH + 2;
    if (isScrollable) {
      const approxFull = Math.max(4, Math.floor((bandH + gapY) / (rowH + gapY)));
      const peekH = Math.floor((bandH - approxFull * gapY) / (approxFull + 0.52));
      if (peekH >= (isMob ? 40 : 38) && peekH <= Math.round(62 * tk)) {
        rowH = peekH;
      }
    }
    const stepY = rowH + gapY;
    this.setRowStep = stepY;

    const contentH = this.rows.length * rowH + Math.max(0, this.rows.length - 1) * gapY;
    const scrollable = contentH > bandH + 2;
    const viewH = scrollable ? bandH : contentH;
    const listStartY = scrollable ? yTop : yTop + Math.max(0, Math.round((bandH - contentH) * 0.36));
    const trackW = scrollable ? Math.max(5, Math.round(6 * kk)) : 0;
    const trackGap = scrollable ? Math.max(8, Math.round(10 * kk)) : 0;
    const leftW = leftColW - trackW - trackGap;

    this.setScrollMax = Math.max(0, contentH - viewH);
    this.setScrollPx = Math.max(0, Math.min(this.setScrollMax, this.setScrollPx));
    this.setListBox = { x: xMin, y: listStartY, w: leftColW, h: viewH };

    // Only hit-test rows that are actually visible inside the clipped scroll viewport (clamped to [listStartY, listStartY + viewH])
    const viewTop = listStartY;
    const viewBot = listStartY + viewH;
    const nextRects: HitRowRect[] = [];
    for (let realIdx = 0; realIdx < this.rows.length; realIdx++) {
      const y0 = listStartY + realIdx * stepY - this.setScrollPx;
      const y1 = y0 + rowH;
      if (y1 <= viewTop + 4 || y0 >= viewBot - 4) continue;
      const cy0 = Math.max(viewTop, y0);
      const cy1 = Math.min(viewBot, y1);
      if (cy1 - cy0 >= 12) {
        nextRects.push({ i: realIdx, x: xMin, y: cy0, w: leftW, h: cy1 - cy0 });
      }
    }
    this.rowRects = nextRects;

    const blink = this.wait ? Math.floor(this.t * 3) % 2 : 0;
    const rowSig = this.rows.map((r, idx) => {
      if (r.act) {
        return `${r.act}:${BIND.key[r.act][0]}:${BIND.pad[r.act][0]}:${this.wait?.i === idx ? 'W' + blink : ''}`;
      }
      return t(r.label());
    }).join('|');

    const scrollKey = Math.round(this.setScrollPx * 2);
    const pKey = `pset6|${W}x${H}|${this.page}|${this.sel}|${scrollKey}|${PAD.device}|${PAD.family}|${rowSig}|${safe.left},${safe.right},${safe.top},${safe.bottom},${safe.capsuleBottom}`;

    this.setPlane.set(pKey, W, H, (g, _cw, _ch, dpr) => {
      this.toggleGeoms.clear();
      this.stepperGeoms.clear();
      const b = Math.max(1, Math.round(dpr));
      const clipX = Math.round((xMin - 2) * dpr);
      const clipY = Math.round(viewTop * dpr);
      const clipW = Math.round((leftW + 4) * dpr);
      const clipH = Math.round(viewH * dpr);

      // 1. Left Column: Clipped Smooth-Scroll Matte Obsidian-Ink Rows
      g.save();
      g.beginPath();
      g.rect(clipX, clipY, clipW, clipH);
      g.clip();
      for (let realIdx = 0; realIdx < this.rows.length; realIdx++) {
        const yCss = listStartY + realIdx * stepY - this.setScrollPx;
        if (yCss + rowH <= viewTop || yCss >= viewBot) continue;
        const r = this.rows[realIdx];
        const sel = realIdx === this.sel;
        const rx = Math.round(xMin * dpr);
        const ry = Math.round(yCss * dpr);
        const rw = Math.round(leftW * dpr);
        const rh = Math.round(rowH * dpr);
        const midY = Math.round(ry + rh * 0.5);

        if (sel) {
          g.fillStyle = 'rgba(54, 39, 21, 0.90)';
          g.fillRect(rx, ry, rw, rh);
          const barW = Math.max(3, Math.round(4.5 * kk * dpr));
          g.fillStyle = '#f4ce6e';
          g.fillRect(rx, ry, barW, rh);
          g.fillStyle = '#c89e52';
          g.fillRect(rx + barW, ry, rw - barW, b);
          g.fillRect(rx + barW, ry + rh - b, rw - barW, b);
          g.fillRect(rx + rw - b, ry, b, rh);
        } else {
          g.fillStyle = 'rgba(10, 11, 16, 0.78)';
          g.fillRect(rx, ry, rw, rh);
          g.fillStyle = 'rgba(116, 94, 66, 0.48)';
          g.fillRect(rx, ry + rh - b, rw, b);
        }

        const padX = Math.round(18 * kk * dpr);
        const fpx = Math.max(Math.round(15.5 * dpr), Math.min(Math.round(rh * 0.50), Math.round((isMob ? 21.5 * tk : 20 * kk) * dpr)));

        if (r.act) {
          const waiting = this.wait?.i === realIdx;
          const a = r.act;
          const titleTxt = t(r.label());
          let lpx = fpx;
          while (lpx > Math.round(12 * dpr) && bodyW(titleTxt, lpx) > rw * 0.52) lpx--;
          bodyText(g, titleTxt, rx + padX, bodyMidY(midY, lpx), lpx, sel ? '#fff8e8' : '#e4dcd0', 'left', '#06070b');

          if (waiting) {
            const wTxt = t('请按键…');
            bodyText(g, wTxt, rx + rw - padX, bodyMidY(midY, fpx), fpx, blink ? '#ffe89c' : '#f4b860', 'right', '#06070b');
          } else {
            // Draw crisp keyboard keycap + gamepad button glyph side-by-side
            const kkCode = BIND.key[a][0];
            const pb = BIND.pad[a][0];
            const gs = Math.max(1, Math.round((rh * 0.44) / GLYPH_H));
            const gw = glyphArt(pb).w * gs;
            const gx = rx + rw - padX - gw;
            g.imageSmoothingEnabled = false;
            paintGlyph(g, pb, Math.round(gx), Math.round(midY - (GLYPH_H * gs) / 2), gs);
            const ks = Math.max(1, Math.round((rh * 0.40) / KEYCAP_H));
            const kName = keyName(kkCode);
            const kwEst = Math.max(KEYCAP_H * ks, (pixW(t(kName)) + 8) * ks);
            paintKeyCap(g, kName, Math.round(gx - Math.round(12 * kk * dpr) - kwEst), Math.round(midY - (KEYCAP_H * ks) / 2), ks);
            g.imageSmoothingEnabled = true;
          }
          continue;
        }

        const full = t(r.label());
        const colonIdx = full.search(/[：:]/);
        if (colonIdx > 0) {
          const leftLbl = full.slice(0, colonIdx).trim();
          const rightVal = full.slice(colonIdx + 1).trim();
          let lpx = fpx;
          while (lpx > Math.round(12 * dpr) && bodyW(leftLbl, lpx) > rw * 0.48) lpx--;
          bodyText(g, leftLbl, rx + padX, bodyMidY(midY, lpx), lpx, sel ? '#fff8e8' : '#e4dcd0', 'left', '#06070b');

          const isOn = /^(开|开启|On|Enabled)$/i.test(rightVal);
          const isOff = /^(关|关闭|Off|Disabled)$/i.test(rightVal);
          if (isOn || isOff) {
            // Refined obsidian-lacquer & antique-gold segmented toggle (`开 | 关`), geometrically centered with custom diamond pip!
            const onWord = language === 'en' ? 'ON' : '开';
            const offWord = language === 'en' ? 'OFF' : '关';
            const swPx = Math.max(Math.round(13 * dpr), Math.min(Math.round(rh * 0.42), Math.round(17 * tk * dpr)));
            const diaR = Math.max(Math.round(3 * dpr), Math.round(swPx * 0.21));
            const diaGap = Math.round(6 * dpr);
            const segPadX = Math.max(Math.round(11 * dpr), Math.round(15 * kk * dpr));
            const maxWordW = Math.max(bodyW(onWord, swPx), bodyW(offWord, swPx));
            const segW = Math.min(
              Math.floor(rw * 0.21),
              Math.max(Math.round(52 * kk * dpr), Math.ceil(diaR * 2 + diaGap + maxWordW + segPadX * 2)),
            );
            const segH = Math.max(Math.round(24 * dpr), Math.round(rh * 0.64));
            const totalSwW = segW * 2;
            const sx0 = rx + rw - padX - totalSwW;
            const sy0 = Math.round(midY - segH * 0.5);
            // Record exact CSS-px toggle geometry for direct `开` / `关` clicking
            this.toggleGeoms.set(realIdx, { on: isOn, x0: sx0 / dpr, midX: (sx0 + segW) / dpr, x1: (sx0 + totalSwW) / dpr });

            // Outer recessed obsidian trough + muted bronze hairline
            g.fillStyle = 'rgba(6, 7, 12, 0.94)';
            g.fillRect(sx0, sy0, totalSwW, segH);
            g.fillStyle = 'rgba(154, 124, 82, 0.48)';
            g.fillRect(sx0, sy0, totalSwW, b);
            g.fillRect(sx0, sy0 + segH - b, totalSwW, b);
            g.fillRect(sx0, sy0, b, segH);
            g.fillRect(sx0 + totalSwW - b, sy0, b, segH);
            // Center hairline divider
            g.fillStyle = 'rgba(136, 112, 78, 0.34)';
            g.fillRect(sx0 + segW, sy0 + Math.round(4 * dpr), b, segH - Math.round(8 * dpr));

            [true, false].forEach((slotOn, sIdx) => {
              const active = slotOn === isOn;
              const px0 = sx0 + sIdx * segW;
              const word = slotOn ? onWord : offWord;
              const wordW = Math.ceil(bodyW(word, swPx));
              if (active) {
                const bg = g.createLinearGradient(px0, sy0, px0, sy0 + segH);
                if (slotOn) {
                  bg.addColorStop(0, 'rgba(98, 70, 28, 0.96)');
                  bg.addColorStop(1, 'rgba(56, 39, 15, 0.96)');
                } else {
                  bg.addColorStop(0, 'rgba(48, 50, 62, 0.95)');
                  bg.addColorStop(1, 'rgba(28, 30, 38, 0.95)');
                }
                g.fillStyle = bg;
                g.fillRect(px0 + b, sy0 + b, segW - b * 2, segH - b * 2);
                const rimCol = slotOn ? '#e4bc66' : '#8e887e';
                g.fillStyle = rimCol;
                g.fillRect(px0, sy0, segW, b);
                g.fillRect(px0, sy0 + segH - b, segW, b);
                g.fillRect(px0, sy0, b, segH);
                g.fillRect(px0 + segW - b, sy0, b, segH);
                // Crisp 2px illuminated bottom accent bar + subtle top bevel
                g.fillStyle = slotOn ? '#ffea9c' : '#b2a89c';
                g.fillRect(px0 + b, sy0 + segH - b * 2, segW - b * 2, b * 2);
                if (slotOn) {
                  g.fillStyle = 'rgba(255, 244, 198, 0.32)';
                  g.fillRect(px0 + b, sy0 + b, segW - b * 2, b);
                }

                // Geometrically centered custom diamond pip + label (zero Unicode overflow!)
                const contentW = diaR * 2 + diaGap + wordW;
                const startX = px0 + Math.round((segW - contentW) * 0.5);
                const dCx = startX + diaR;
                g.save();
                g.beginPath();
                g.moveTo(dCx, midY - diaR);
                g.lineTo(dCx + diaR, midY);
                g.lineTo(dCx, midY + diaR);
                g.lineTo(dCx - diaR, midY);
                g.closePath();
                if (slotOn) {
                  g.fillStyle = '#ffe898';
                  g.fill();
                  g.fillStyle = '#fffce6';
                  g.fillRect(Math.round(dCx - b * 0.5), Math.round(midY - b * 0.5), b, b);
                } else {
                  g.strokeStyle = '#bcb4a8';
                  g.lineWidth = Math.max(1.2, b * 1.1);
                  g.stroke();
                }
                g.restore();
                bodyText(g, word, startX + diaR * 2 + diaGap, bodyMidY(midY, swPx), swPx, slotOn ? '#fff8e6' : '#e6ddd0', 'left', '#06070b');
              } else {
                bodyText(g, word, px0 + segW * 0.5, bodyMidY(midY, swPx), swPx, '#746c62', 'center', '#06070b');
              }
            });
          } else {
            // Console stepper with crisp vector chevrons aligned to the right edge
            let vpx = Math.max(Math.round(14 * dpr), Math.min(Math.round(rh * 0.44), Math.round(18 * tk * dpr)));
            const triH = Math.max(Math.round(5 * dpr), Math.round(vpx * 0.30));
            const triW = Math.round(triH * 0.85);
            const arrowPad = Math.round(12 * kk * dpr);
            const maxValW = Math.max(40, rw * 0.44 - (triW + arrowPad) * 2);
            while (vpx > Math.round(11.5 * dpr) && bodyW(rightVal, vpx) > maxValW) vpx--;
            const valW = Math.ceil(bodyW(rightVal, vpx));
            const minSpan = Math.max(Math.round(104 * kk * dpr), valW + (triW + arrowPad) * 2);
            const rightEdge = rx + rw - padX;
            const leftEdge = rightEdge - minSpan;
            const valCx = Math.round((leftEdge + rightEdge) * 0.5);
            this.stepperGeoms.set(realIdx, { x0: (leftEdge - triW - arrowPad) / dpr, midX: valCx / dpr, x1: (rightEdge + triW + arrowPad) / dpr });
            const triCol = sel ? '#f0ca72' : '#9c8c72';
            const drawTri = (tipX: number, dir: -1 | 1) => {
              g.fillStyle = triCol;
              g.beginPath();
              g.moveTo(tipX, midY);
              g.lineTo(tipX - dir * triW, midY - triH);
              g.lineTo(tipX - dir * triW, midY + triH);
              g.closePath();
              g.fill();
            };
            drawTri(leftEdge, -1);
            drawTri(rightEdge, 1);
            bodyText(g, rightVal, valCx, bodyMidY(midY, vpx), vpx, sel ? '#ffe69c' : '#e2d6c0', 'center', '#06070b');
          }
        } else {
          bodyText(g, full, rx + padX, bodyMidY(midY, fpx), fpx, sel ? '#fff8e8' : '#e4dcd0', 'left', '#06070b');
          const actWord = r.id === 'reset' ? t('重置') : r.id === 'openLogs' ? t('打开') : r.id === 'quitDesktop' ? t('退出') : t('测试');
          const apx = Math.max(Math.round(13 * dpr), Math.min(Math.round(rh * 0.42), Math.round(16.5 * tk * dpr)));
          const btnH = Math.max(Math.round(24 * dpr), Math.round(rh * 0.62));
          const btnW = Math.max(Math.round(68 * kk * dpr), Math.ceil(bodyW(actWord, apx)) + Math.round(28 * kk * dpr));
          const bx0 = rx + rw - padX - btnW;
          const by0 = Math.round(midY - btnH * 0.5);
          g.fillStyle = sel ? 'rgba(84, 60, 24, 0.90)' : 'rgba(18, 19, 26, 0.88)';
          g.fillRect(bx0, by0, btnW, btnH);
          g.fillStyle = sel ? '#e4bc66' : 'rgba(154, 124, 82, 0.58)';
          g.fillRect(bx0, by0, btnW, b);
          g.fillRect(bx0, by0 + btnH - b, btnW, b);
          g.fillRect(bx0, by0, b, btnH);
          g.fillRect(bx0 + btnW - b, by0, b, btnH);
          bodyText(g, actWord, bx0 + btnW * 0.5, bodyMidY(midY, apx), apx, sel ? '#fff8e6' : '#d6cbb8', 'center', '#06070b');
        }
      }

      // Soft obsidian scroll-edge fade (light enough so the half-peeking row stays legible!) + high-contrast obsidian-gold chevron badge
      const canUp = this.setScrollPx > 2;
      const canDown = this.setScrollPx < this.setScrollMax - 2;
      const drawScrollBadge = (cx: number, cy: number, dir: -1 | 1) => {
        const bw2 = Math.round((dir > 0 ? 46 : 38) * kk * dpr);
        const bh2 = Math.round(16 * kk * dpr);
        const bx2 = Math.round(cx - bw2 * 0.5);
        const by2 = Math.round(cy - bh2 * 0.5);
        g.fillStyle = 'rgba(10, 11, 16, 0.94)';
        g.fillRect(bx2, by2, bw2, bh2);
        g.fillStyle = 'rgba(228, 188, 102, 0.78)';
        g.fillRect(bx2, by2, bw2, b);
        g.fillRect(bx2, by2 + bh2 - b, bw2, b);
        g.fillRect(bx2, by2, b, bh2);
        g.fillRect(bx2 + bw2 - b, by2, b, bh2);
        const cw = Math.round(6.5 * kk * dpr);
        const ch = Math.round(3.8 * kk * dpr);
        g.strokeStyle = '#ffe292';
        g.lineWidth = Math.max(1.8, 2 * dpr);
        g.beginPath();
        if (dir > 0) {
          g.moveTo(cx - cw, cy - ch * 1.15); g.lineTo(cx, cy - ch * 0.05); g.lineTo(cx + cw, cy - ch * 1.15);
          g.moveTo(cx - cw * 0.78, cy + ch * 0.15); g.lineTo(cx, cy + ch * 1.15); g.lineTo(cx + cw * 0.78, cy + ch * 0.15);
        } else {
          g.moveTo(cx - cw, cy + ch * 0.65); g.lineTo(cx, cy - ch * 0.65); g.lineTo(cx + cw, cy + ch * 0.65);
        }
        g.stroke();
      };
      if (canUp) {
        const fh = Math.round(18 * kk * dpr);
        const fg = g.createLinearGradient(0, clipY, 0, clipY + fh);
        fg.addColorStop(0, 'rgba(6, 7, 11, 0.72)');
        fg.addColorStop(1, 'rgba(6, 7, 11, 0)');
        g.fillStyle = fg;
        g.fillRect(clipX, clipY, clipW, fh);
        drawScrollBadge(Math.round((xMin + leftW * 0.5) * dpr), clipY + Math.round(9 * kk * dpr), -1);
      }
      if (canDown) {
        const fh = Math.round(22 * kk * dpr);
        const fy = clipY + clipH - fh;
        const fg = g.createLinearGradient(0, fy, 0, clipY + clipH);
        fg.addColorStop(0, 'rgba(6, 7, 11, 0)');
        fg.addColorStop(1, 'rgba(6, 7, 11, 0.72)');
        g.fillStyle = fg;
        g.fillRect(clipX, fy, clipW, fh);
        drawScrollBadge(Math.round((xMin + leftW * 0.5) * dpr), clipY + clipH - Math.round(9 * kk * dpr), 1);
      }
      g.restore();

      // Crisp right-edge vertical obsidian scrollbar rail (with bronze track outline) + proportional antique-gold thumb
      if (scrollable && this.setScrollMax > 0) {
        const tx = Math.round((xMin + leftW + trackGap) * dpr);
        const tw = Math.max(4, Math.round(trackW * dpr));
        const ty = clipY + Math.round(2 * dpr);
        const th = Math.max(24, clipH - Math.round(4 * dpr));
        g.fillStyle = 'rgba(10, 11, 16, 0.90)';
        g.fillRect(tx, ty, tw, th);
        g.fillStyle = 'rgba(182, 146, 88, 0.42)';
        g.fillRect(tx, ty, tw, b);
        g.fillRect(tx, ty + th - b, tw, b);
        g.fillRect(tx, ty, b, th);
        g.fillRect(tx + tw - b, ty, b, th);
        const ratio = Math.min(1, viewH / Math.max(1, contentH));
        const thumbH = Math.max(Math.round(30 * kk * dpr), Math.round((th - b * 2) * ratio));
        const prog = this.setScrollPx / Math.max(1, this.setScrollMax);
        const thumbY = ty + b + Math.round((th - b * 2 - thumbH) * prog);
        g.fillStyle = '#e4bc66';
        g.fillRect(tx + b, thumbY, Math.max(2, tw - b * 2), thumbH);
        g.fillStyle = '#fff2be';
        g.fillRect(tx + b, thumbY, Math.max(2, tw - b * 2), Math.max(2, b * 2));
      }

      // 2. Right Column: Matte Obsidian Description + Device Control Quick-Sheet
      const bx = Math.round(rightX * dpr);
      const by = Math.round(listStartY * dpr);
      const bw = Math.round(rightW * dpr);
      const bh = Math.max(Math.round(viewH * dpr), Math.round(bandH * (isMob ? 0.90 : 0.78) * dpr));
      g.fillStyle = 'rgba(9, 10, 15, 0.86)';
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = 'rgba(182, 146, 88, 0.58)';
      g.lineWidth = Math.max(1, dpr);
      g.strokeRect(bx, by, bw, bh);

      // Subtle corner ticks
      const ct = Math.round(10 * kk * dpr);
      g.fillStyle = '#e8c274';
      for (const [cx, cy, sx, sy] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) {
        g.fillRect(sx > 0 ? cx : cx - ct, sy > 0 ? cy : cy - b, ct, b * 2);
        g.fillRect(sx > 0 ? cx : cx - b * 2, sy > 0 ? cy : cy - ct, b * 2, ct);
      }

      const inPad = Math.round(20 * kk * dpr);
      const maxTxtW = bw - inPad * 2;
      let cy = by + Math.round(18 * kk * dpr);

      const curRow = this.rows[this.sel];
      let infoTitle = '选项说明';
      let infoLines: string[] = [];
      if (curRow?.act) {
        infoTitle = ACTION_FULL_TITLE[curRow.act] ?? ACTION_WORD[curRow.act];
        infoLines = ACTION_HELP[curRow.act] ?? [];
      } else if (curRow?.id === 'reset') {
        infoTitle = '恢复默认键位';
        infoLines = ['将攻击、冲刺、跳跃与飞镖的键鼠及手柄按键还原为默认设置。'];
      } else if (curRow) {
        const raw = curRow.label();
        const cIdx = raw.search(/[：:]/);
        const help = settingHelpOf(cIdx > 0 ? raw.slice(0, cIdx) : raw);
        infoTitle = help.title;
        infoLines = help.lines;
      }

      const hPx = Math.max(Math.round(16 * dpr), Math.round(21 * tk * dpr));
      let fitHPx = hPx;
      while (fitHPx > Math.round(13 * dpr) && bodyW(t(infoTitle), fitHPx) > maxTxtW) fitHPx--;
      bodyText(g, t(infoTitle), bx + inPad, cy, fitHPx, '#f6dfb0', 'left', '#06070b');
      cy += Math.round(fitHPx * 1.40);

      g.fillStyle = 'rgba(168, 134, 82, 0.36)';
      g.fillRect(bx + inPad, cy, maxTxtW, b);
      cy += Math.round(10 * kk * dpr);

      const pPx = Math.max(Math.round(13.5 * dpr), Math.round(15.5 * tk * dpr));
      const noLineStart = /^[。，、；：！？）》」』.,;:!?)]$/;
      const wrapDraw = (para: string, col: string) => {
        const loc = t(para);
        const chars = language === 'en' ? loc.split(' ') : [...loc];
        let line = '';
        for (const token of chars) {
          const cand = line ? (language === 'en' ? `${line} ${token}` : line + token) : token;
          if (bodyW(cand, pPx) > maxTxtW && line) {
            let flush = line;
            let carry = token;
            if (language !== 'en' && noLineStart.test(token) && [...line].length > 1) {
              const arr = [...line];
              carry = arr.pop()! + token;
              flush = arr.join('');
            }
            if (cy + pPx * 1.25 < by + bh * 0.58) {
              bodyText(g, flush, bx + inPad, cy, pPx, col, 'left', '#06070b');
              cy += Math.round(pPx * 1.34);
            }
            line = carry;
          } else {
            line = cand;
          }
        }
        if (line && cy + pPx * 1.25 < by + bh * 0.60) {
          bodyText(g, line, bx + inPad, cy, pPx, col, 'left', '#06070b');
          cy += Math.round(pPx * 1.40);
        }
      };
      for (const ln of infoLines) wrapDraw(ln, '#e0d7c8');

      // Device-adaptive Quick Control Reference at lower half of right card (strictly separated by device!)
      const refTop = Math.max(cy + Math.round(6 * kk * dpr), by + Math.round(bh * 0.57));
      if (refTop + Math.round(54 * kk * dpr) < by + bh - Math.round(10 * kk * dpr)) {
        g.fillStyle = 'rgba(168, 134, 82, 0.32)';
        g.fillRect(bx + inPad, refTop, maxTxtW, b);
        const secPx = Math.max(Math.round(14 * dpr), Math.round(16 * tk * dpr));
        const refHeader = PAD.device === 'touch' ? '触屏操控速览' : PAD.device === 'pad' ? '手柄键位速览' : '键鼠键位速览';
        bodyText(g, t(refHeader), bx + inPad, refTop + Math.round(8 * kk * dpr), secPx, '#e6c47a', 'left', '#06070b');
        let ry2 = refTop + Math.round(8 * kk * dpr + secPx * 1.38);
        const itemPx = Math.max(Math.round(13 * dpr), Math.round(14.5 * tk * dpr));
        const summaryRows = PAD.device === 'touch'
          ? [
              ['左半屏摇杆', '移动与转向'],
              ['右下主钮「斩」', '点按连斩 · 长按藏锋'],
              ['右下三钮', '疾冲 · 腾跃 · 柳叶镖'],
            ]
          : PAD.device === 'pad'
            ? [
                ['左摇杆 / 十字键', '移动'],
                [`${padName(BIND.pad.attack[0])} / ${padName(BIND.pad.dash[0])}`, '斩击藏锋 · 冲刺'],
                [`${padName(BIND.pad.jump[0])} / ${padName(BIND.pad.special[0])}`, '腾跃 · 柳叶镖'],
                [`${padName(BIND.pad.interact[0])} / ${padName(BIND.pad.ult[0])}`, '交互 · 不见刀'],
              ]
            : [
                ['WASD / 方向键', '移动'],
                [`${keyName(BIND.key.attack[0])} / ${keyName(BIND.key.dash[0])}`, '斩击藏锋 · 冲刺'],
                [`${keyName(BIND.key.jump[0])} / ${keyName(BIND.key.special[0])}`, '腾跃 · 柳叶镖'],
                [`${keyName(BIND.key.interact[0])} / ${keyName(BIND.key.ult[0])}`, '交互 · 不见刀'],
              ];
        for (const [kCol, vCol] of summaryRows) {
          if (ry2 + itemPx > by + bh - Math.round(8 * kk * dpr)) break;
          bodyText(g, t(kCol), bx + inPad, ry2, itemPx, '#f4ecdc', 'left', '#06070b');
          bodyText(g, t(vCol), bx + bw - inPad, ry2, itemPx, '#c8beae', 'right', '#06070b');
          ry2 += Math.round(itemPx * 1.36);
        }
      }
    });

    this.setPlane.place(W * 0.5, H * 0.5, ent * this.fade, 6);
  }

  private update(rdt: number) {
    const L = this.host.L;
    this.fade += ((this.on ? 1 : 0) - this.fade) * Math.min(1, rdt * 12);
    if (!this.on) {
      this.mainPlane.hide();
      this.setPlane.hide();
      this.stage.hide();
      this.setOverviewSlotsVisible(false);
      this.setRelicEmblemVisible(false);
      this.tabPlates.hidePrefix('pause.');
      this.tabRects = [];
      this.topBackRect = null;
      this.footerRects = [];
      this.rowRects = [];
      return;
    }

    this.t += rdt;
    this.openT += rdt;
    this.pageT += rdt;

    if (this.wait) {
      const w = this.wait;
      w.t -= rdt;
      const p = activePad(), now = p ? p.buttons.map((_, idx) => padBtnDown(p, idx)) : [];
      const hit = now.findIndex((v, i) => v && !w.prev[i]);
      w.prev = now;
      if (hit === 9) { this.wait = null; cue('deselect', 0.4); padNav.sync(); }
      else if (hit >= 0) { PAD.device = 'pad'; syncPadCursor('pad'); this.bind('pad', hit); }
      else if (w.t <= 0) { this.wait = null; cue('deselect', 0.3); }
      if (!this.wait) padNav.sync();
    } else {
      const n: Nav = padNav.poll(rdt);
      if (this.openT > 0.12) {
        if (n.up) this.moveSel(-1);
        else if (n.down) this.moveSel(1);
        else if (this.inBuild && this.host.buildTabs && (n.left || n.right || n.lb || n.rb)) this.stepHeroTab(n.left || n.lb ? -1 : 1);
        else if (this.inSettings && (n.lb || n.rb)) this.switchSettingsTab(this.page === 'set');
        else if ((n.left || n.right) && (this.page === 'set' || (this.page === 'keys' && this.rows[this.sel]?.id === 'preset'))) this.stepSetting(n.left ? -1 : 1);
        if (n.ok) { if (this.inBuild) this.listOk(); else this.ok(); }
        else if (n.rs && this.inBuild && this.heroTab > 0) this.toggleGlossary();
        else if (n.back || (this.inBuild && n.select)) this.back();
        else if (n.start) { this.host.stopPreview?.(); this.close(); }
      }
    }
    if (!this.on) return;

    if (this.inBuild) {
      this.mainPlane.hide();
      this.setPlane.hide();
      const W = L.w, H = L.h;
      const kk = uiFitScale(W, H, 0.56, 2.8);
      const safe = uiSafeInsets(W, H);
      if (!this.previewing) {
        const bc = this.host.boonCount?.();
        const boonTabLbl = bc && bc.count > 0 ? msg`秘传 ${bc.count}/${bc.cap}` : '秘传';
        const tabs = [
          { id: 'overview', label: '总览' },
          { id: 'weapon', label: '刀法' },
          { id: 'boons', label: boonTabLbl },
        ];
        const topRes = this.tabPlates.setConsoleTopBar('pause.topBar', {
          title: UI_WORDS.build,
          backHot: !!this.backHot,
          tabs,
          activeTab: this.heroTab,
          wallet: this.host.wallet?.(),
          visible: true,
        });
        this.topBackRect = topRes.backRect;
        this.tabRects = topRes.tabRects;
        let footTxt = uiConsoleFooter(this.heroTab === 0 ? 'heroOverview' : this.heroTab === 2 ? 'heroBoons' : 'heroMoves');
        if (footTxt && this.heroTab > 0 && PAD.device !== 'touch' && this.buildGlossaryTerms().length > 0 && !/术语|Glossary/i.test(footTxt)) {
          const gHint = PAD.device === 'pad' ? `${padName(11)} ${t('术语')}` : `H ${t('术语')}`;
          footTxt = `${footTxt} | ${gHint}`;
        }
        if (footTxt) {
          const footY = H - Math.max(safe.compact ? 17 : 28 * kk, safe.bottom * 0.5 + 15);
          this.footerRects = this.tabPlates.setFooter('pause.footer', footTxt, safe.left + (W - safe.left - safe.right) * 0.5, footY, true);
        } else {
          this.footerRects = [];
          this.tabPlates.hide('pause.footer');
        }
      } else {
        this.tabPlates.hidePrefix('pause.');
        this.tabRects = [];
        this.topBackRect = null;
        this.footerRects = [];
      }

      const want = !this.previewing ? 1 : 0;
      this.listRel += (want - this.listRel) * Math.min(1, rdt * 12);
      const mc = this.host.miniContext?.();
      if (mc) this.stage.setContext(mc.def, mc.weaponId, mc.weaponLv, !!mc.hatOff);
      const isOverview = this.heroTab === 0 && !!this.host.heroStats;
      if (this.previewing) {
        this.stage.hide(true);
        this.setOverviewSlotsVisible(false);
        this.setRelicEmblemVisible(false);
      } else if (isOverview) {
        this.setRelicEmblemVisible(false);
        const hs = this.host.heroStats!();
        this.stage.layout(W / 2, H / 2, W, H);
        this.stage.setHeroShowcase(hs);
        this.stage.update(rdt, this.listRel);
        this.syncOverviewSlotModels(hs, mc);
      } else {
        this.setOverviewSlotsVisible(false);
        const hasSafe = safe.compact || safe.left > 0 || safe.right > 0 || safe.topRight > 0;
        let selEntry: SkillEntry | null = null;
        if (!hasSafe) {
          this.list.layout(W * 0.1734, H * 0.1111, H * 0.8889, W * 0.2875, true);
          this.list.update(rdt, this.listRel);
          selEntry = this.list.entry;
          this.stage.mode = 'inspector';
          this.stage.relicMode = this.heroTab === 2;
          this.stage.emptyNote = this.heroTab === 2 ? '闯关斩敌可获秘传石牌 · 于孙婆婆处可参悟心法' : null;
          this.stage.setEntry(selEntry, !!selEntry && selEntry.kind === 'manual' && !!this.host.preview);
          this.stage.layout(W * 0.6602, H * 0.4958, W * 0.6203, H * 0.7750);
          this.stage.update(rdt, this.listRel);
        } else {
          const topBarH = Math.max(this.topBackRect?.h ?? 0, Math.round(H * 0.082), safe.capsuleBottom + 6, safe.top + 32);
          const footTxt = uiConsoleFooter(this.heroTab === 2 ? 'heroBoons' : 'heroMoves');
          const botM = footTxt ? Math.round(H * 0.076) + 6 : Math.max(10, safe.bottom + 8);
          const yTop = topBarH + 8;
          const yBot = H - botM;
          const xMin = Math.max(16, safe.left + 12);
          const xMax = W - Math.max(16, safe.right + 12);
          const bandW = Math.max(300, xMax - xMin);
          const listW = bandW * 0.308;
          const stageW = bandW * 0.658;
          this.list.layout(xMin + listW * 0.5, yTop, yBot, listW, true);
          this.list.update(rdt, this.listRel);
          selEntry = this.list.entry;
          this.stage.mode = 'inspector';
          this.stage.relicMode = this.heroTab === 2;
          this.stage.emptyNote = this.heroTab === 2 ? '闯关斩敌可获秘传石牌 · 于孙婆婆处可参悟心法' : null;
          this.stage.setEntry(selEntry, !!selEntry && selEntry.kind === 'manual' && !!this.host.preview);
          this.stage.layout(xMax - stageW * 0.5, (yTop + yBot) * 0.5, stageW, Math.max(160, yBot - yTop));
          this.stage.update(rdt, this.listRel);
        }
        if (this.heroTab === 2) this.syncRelicEmblem3D(selEntry);
        else this.setRelicEmblemVisible(false);
        this.stage.setActiveTerm(this.tipMode?.kind === 'single' ? this.tipMode.termId : null);
        if (!this.previewing && this.tipMode) {
          if (this.tipMode.kind === 'single') {
            this.tabPlates.setGlossaryTip('pause.glossary', { terms: [this.tipMode.termId], anchor: this.tipMode.anchor, visible: true });
          } else {
            const terms = this.buildGlossaryTerms();
            if (terms.length) this.tabPlates.setGlossaryTip('pause.glossary', { terms, visible: true });
            else this.tabPlates.hide('pause.glossary');
          }
        } else {
          this.tabPlates.hide('pause.glossary');
        }
      }
      return;
    }

    this.stage.hide();
    this.setOverviewSlotsVisible(false);
    this.setRelicEmblemVisible(false);

    if (this.inSettings) {
      this.mainPlane.hide();
      if (!this.setDrag && Math.abs(this.setScrollVel) > 6 && this.setScrollMax > 0) {
        const next = this.setScrollPx + this.setScrollVel * rdt;
        if (next <= 0) { this.setScrollPx = 0; this.setScrollVel = 0; }
        else if (next >= this.setScrollMax) { this.setScrollPx = this.setScrollMax; this.setScrollVel = 0; }
        else { this.setScrollPx = next; this.setScrollVel *= Math.exp(-9.5 * rdt); }
      }
      this.renderUnifiedSettings();
    } else {
      this.setPlane.hide();
      this.tabPlates.hidePrefix('pause.');
      this.tabRects = [];
      this.topBackRect = null;
      this.footerRects = [];
      this.renderMainPause();
    }
  }
}
