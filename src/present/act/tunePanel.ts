// 调参面板（调试用的 DOM 面板，只在开发 / 试玩时用）：按 ` 键或点右上角的「调」打开。
// 四大分页：画面调参（实时参数总览 + 一键复制）/ 剧情切关 / 玩法调试 / 界面系统。
import { TUNE, TUNE_UI, type TuneKey } from './tune';
import { HAS_DOM } from '../../platform/index';
import { PAUSE } from '../engine/clock';
import { UI_LOOK } from '../look/uiLook';
import { uiSafeInsets } from './uiScale';
import { CRAFT, DH_GRADE, PX_POLISH, setCraft, setDhGrade, setPxPolish, type CraftMode } from '../look/craft';
import { PX, setPixel } from '../look/pixel';
import { LOOK_SNAPSHOT, LOOK_TUNER, RIG_STATE, resetLookTuner, type BloomMode } from '../look/styleRig';

/** extra buttons in the panel: a label (re-read after each click), what it does, and which tab it belongs to */
export interface TuneAction {
  label: () => string;
  run: () => void;
  /** 'play' = 玩法调试 tab, 'sys' = 界面/系统 tab (default) */
  group?: 'play' | 'sys';
}
/** open / close the panel from code (the title screen's 设置); a no-op until installActTune has run */
export let toggleActTune = () => {};
/** 11-18 / dual-route: the regions to jump into (supports both South 5-act and North 4-act routes) */
export interface TuneRouteSpec {
  id: 'south' | 'north';
  label: string;
  shortPrefix?: string;
  regions: string[];
  rooms(ri: number): number;
  go(ri: number, room: number, type: 'fight' | 'elite' | 'shop' | 'rest' | 'boon' | 'boss'): string | void;
}
export interface TuneJump {
  regions: string[];
  go(ri: number, room: number, type: 'fight' | 'elite' | 'shop' | 'rest' | 'boon' | 'boss'): string | void;
  rooms(ri: number): number;
  routes?: TuneRouteSpec[];
}
export interface TuneStoryNode {
  id: string;
  act: string;
  label: string;
  title?: string;
  accent?: 'gold' | 'crimson';
}
export interface TuneStoryNav {
  nodes: TuneStoryNode[];
  current: () => number;
  jump: (idx: number) => void;
  step: (delta: number) => void;
  inFight?: () => boolean;
  onChange?: (cb: () => void) => void;
}
export interface TuneQuickGroup {
  title: string;
  items: Array<{
    label: string;
    title?: string;
    accent?: 'gold' | 'crimson';
    run: () => string | void;
  }>;
}

const STYLE_LABELS: Record<CraftMode, string> = {
  off: '经典',
  dunhuang: '敦煌壁画',
  ink: '国风版画',
  hd2d: 'HD-2D',
  diorama: '精致微缩',
};
const BLOOM_LABELS: Record<string, string> = {
  auto: '自动',
  smooth: '原生丝滑',
  bands: '像素分层',
  off: '关',
  smooth_native: '原生丝滑HDR',
  smooth_art: '平滑泛光',
};

export function installActTune(
  actions: TuneAction[] = [],
  jump?: TuneJump,
  quickGroups: TuneQuickGroup[] = [],
  story?: TuneStoryNav,
) {
  if (!HAS_DOM || !__DEBUG_UI__) return;

  const FONT = '12px/1.4 system-ui,"Microsoft YaHei",sans-serif';
  const MONO = '11px/1.45 Consolas,"SFMono-Regular",Menlo,"Microsoft YaHei",monospace';

  const btn = document.createElement('div');
  btn.textContent = '调';
  Object.assign(btn.style, {
    position: 'fixed', right: '8px', top: '8px', width: '30px', height: '30px', lineHeight: '30px', textAlign: 'center',
    font: '14px/30px system-ui,"Microsoft YaHei",sans-serif', color: '#e8dcc0', background: 'rgba(24,20,30,0.84)',
    border: '1px solid #8a7456', borderRadius: '4px', cursor: 'pointer', zIndex: '22', userSelect: 'none',
  });

  const pane = document.createElement('div');
  Object.assign(pane.style, {
    position: 'fixed', right: '8px', top: '44px', width: '348px', maxWidth: '94vw', maxHeight: '86vh',
    display: 'none', flexDirection: 'column', overflow: 'hidden',
    background: 'rgba(16,15,22,0.96)', border: '1px solid #967c56', borderRadius: '6px',
    boxShadow: '0 10px 28px rgba(0,0,0,0.65)', font: FONT, color: '#e8dcc0', zIndex: '22',
  });

  const styleMini = (b: HTMLButtonElement, on = false, accent?: 'gold' | 'crimson' | 'muted') => {
    const bg = on ? '#7d5f32' : accent === 'crimson' ? '#582022' : accent === 'gold' ? '#46361c' : accent === 'muted' ? '#1c1a24' : '#24202e';
    const bd = on ? '#ffd98a' : accent === 'crimson' ? '#c85848' : accent === 'gold' ? '#c89a48' : accent === 'muted' ? '#3a3444' : '#52473a';
    const fg = on ? '#fff9ea' : accent === 'crimson' ? '#ffd6cc' : accent === 'gold' ? '#ffe6a8' : accent === 'muted' ? '#857d72' : '#e4d8bc';
    Object.assign(b.style, {
      flex: '1 0 auto', padding: '4px 7px', minWidth: '46px', cursor: 'pointer',
      background: bg, color: fg, border: `1px solid ${bd}`, borderRadius: '3px',
      font: '12px/1.3 system-ui,"Microsoft YaHei",sans-serif', textAlign: 'center',
    });
  };

  const styleRowBtn = (b: HTMLButtonElement) => {
    Object.assign(b.style, {
      width: '100%', padding: '6px 9px', margin: '0 0 5px', cursor: 'pointer', textAlign: 'left',
      background: '#23202d', color: '#ede1c6', border: '1px solid #52473a', borderRadius: '4px',
      font: FONT,
    });
  };

  const mkCard = (title: string, subtitle?: string) => {
    const box = document.createElement('div');
    Object.assign(box.style, {
      margin: '0 0 8px', padding: '7px 8px', border: '1px solid #4c4033',
      borderRadius: '5px', background: 'rgba(28,25,36,0.72)',
    });
    const head = document.createElement('div');
    Object.assign(head.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '0 0 5px' });
    const t = document.createElement('span');
    t.textContent = title;
    Object.assign(t.style, { color: '#ffd98a', fontWeight: '600', fontSize: '12px' });
    head.append(t);
    if (subtitle) {
      const s = document.createElement('span');
      s.textContent = subtitle;
      Object.assign(s.style, { color: '#9c9180', fontSize: '11px' });
      head.append(s);
    }
    box.append(head);
    return box;
  };

  // --- Header bar: FPS + active mode badge + close button ---
  const header = document.createElement('div');
  Object.assign(header.style, {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px',
    padding: '6px 9px', background: 'rgba(28,24,36,0.95)', borderBottom: '1px solid #544636',
    flexShrink: '0',
  });
  const fps = document.createElement('div');
  fps.textContent = '帧率：--';
  Object.assign(fps.style, { color: '#ffd98a', fontWeight: '600', fontSize: '12px', whiteSpace: 'nowrap' });
  const badge = document.createElement('div');
  Object.assign(badge.style, {
    color: '#b8ccdc', fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1', textAlign: 'right',
  });
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '×';
  Object.assign(closeBtn.style, {
    width: '22px', height: '22px', lineHeight: '18px', padding: '0', cursor: 'pointer',
    background: '#2c2536', color: '#e8dcc0', border: '1px solid #685844', borderRadius: '3px', fontSize: '14px',
  });
  header.append(fps, badge, closeBtn);
  pane.append(header);

  // --- 4 Top-Level Tabs ---
  type TabId = 'look' | 'story' | 'play' | 'sys';
  let activeTab: TabId = 'look';
  const tabBar = document.createElement('div');
  Object.assign(tabBar.style, {
    display: 'flex', gap: '4px', padding: '6px 8px', background: 'rgba(20,18,28,0.95)',
    borderBottom: '1px solid #4c4033', flexShrink: '0',
  });
  const body = document.createElement('div');
  Object.assign(body.style, { flex: '1 1 auto', overflowY: 'auto', padding: '8px 9px 10px' });

  const tabSpecs: Array<{ id: TabId; label: string }> = [
    { id: 'look', label: '画面调参' },
    { id: 'story', label: '剧情/切关' },
    { id: 'play', label: '玩法调试' },
    { id: 'sys', label: '界面/系统' },
  ];
  const tabBtns: Record<TabId, HTMLButtonElement> = {} as Record<TabId, HTMLButtonElement>;
  const tabViews: Record<TabId, HTMLDivElement> = {} as Record<TabId, HTMLDivElement>;

  const syncAllCallbacks: Array<() => void> = [];
  const syncAll = () => { for (const fn of syncAllCallbacks) fn(); };

  let lookFooter: HTMLDivElement | null = null;
  const setTab = (id: TabId) => {
    activeTab = id;
    for (const sp of tabSpecs) {
      styleMini(tabBtns[sp.id], sp.id === activeTab);
      tabBtns[sp.id].style.padding = '5px 4px';
      tabViews[sp.id].style.display = sp.id === activeTab ? 'block' : 'none';
    }
    if (lookFooter) lookFooter.style.display = activeTab === 'look' ? 'flex' : 'none';
    syncAll();
  };

  for (const sp of tabSpecs) {
    const b = document.createElement('button');
    b.textContent = sp.label;
    b.onclick = () => setTab(sp.id);
    tabBtns[sp.id] = b;
    tabBar.append(b);
    const v = document.createElement('div');
    v.style.display = 'none';
    tabViews[sp.id] = v;
    body.append(v);
  }
  pane.append(tabBar, body);

  // =========================================================================
  // TAB 1: 画面调参 (Visual & Rendering Studio — zero hidden state!)
  // =========================================================================
  const lookTab = tabViews.look;

  // 1A. Style preset pills
  const styleCard = mkCard('1. 画面风格预设', '直选预设（自动配推荐像素档）');
  const styleRow = document.createElement('div');
  Object.assign(styleRow.style, { display: 'flex', flexWrap: 'wrap', gap: '4px' });
  const styleOrder: CraftMode[] = ['dunhuang', 'off', 'ink', 'hd2d', 'diorama'];
  const stylePills = new Map<CraftMode, HTMLButtonElement>();
  for (const m of styleOrder) {
    const b = document.createElement('button');
    b.textContent = STYLE_LABELS[m];
    b.onclick = () => { setCraft(m); syncAll(); };
    stylePills.set(m, b);
    styleRow.append(b);
  }
  styleCard.append(styleRow);
  lookTab.append(styleCard);

  // 1B. Pixel / resolution mode pills
  const pxCard = mkCard('2. 分辨率 / 像素档位', '可独立覆写（不改风格）');
  const pxRow = document.createElement('div');
  Object.assign(pxRow.style, { display: 'flex', flexWrap: 'wrap', gap: '4px' });
  const pxSpecs: Array<{ id: string; label: string; on: boolean; size: number }> = [
    { id: 'off', label: '原生平滑(0x)', on: false, size: 0 },
    { id: '1', label: '1x 精细', on: true, size: 1 },
    { id: '2', label: '2x 经典', on: true, size: 2 },
    { id: '3', label: '3x 复古', on: true, size: 3 },
  ];
  const pxPills = new Map<string, HTMLButtonElement>();
  for (const ps of pxSpecs) {
    const b = document.createElement('button');
    b.textContent = ps.label;
    b.onclick = () => {
      if (ps.on) setPixel(true, ps.size); else setPixel(false);
      try { localStorage.setItem('ub.px', ps.id); } catch { /* private mode */ }
      syncAll();
    };
    pxPills.set(ps.id, b);
    pxRow.append(b);
  }
  pxCard.append(pxRow);
  lookTab.append(pxCard);

  // 1C. Core pipeline switches
  const pipeCard = mkCard('3. 渲染管线开关', '精确控制底层通道');
  const swRow1 = document.createElement('div');
  Object.assign(swRow1.style, { display: 'flex', gap: '4px', margin: '0 0 5px' });
  const btnDh = document.createElement('button');
  btnDh.onclick = () => { setDhGrade(!DH_GRADE.on); syncAll(); };
  const btnPol = document.createElement('button');
  btnPol.onclick = () => { setPxPolish(!PX_POLISH.on); syncAll(); };
  const btnRig = document.createElement('button');
  btnRig.onclick = () => {
    if (!PX.on) {
      // In native smooth (0x) mode, toggle rigInStd explicitly (and keep RIG_STATE.enabled true when turning on)
      LOOK_TUNER.rigInStd = !LOOK_TUNER.rigInStd;
      if (LOOK_TUNER.rigInStd) RIG_STATE.enabled = true;
    } else {
      RIG_STATE.enabled = !RIG_STATE.enabled;
    }
    syncAll();
  };
  swRow1.append(btnDh, btnPol, btnRig);

  const bloomHead = document.createElement('div');
  bloomHead.textContent = '泛光模式（可在 2x 像素上直开原生丝滑泛光）';
  Object.assign(bloomHead.style, { color: '#b4a894', fontSize: '11px', margin: '3px 0 4px' });
  const bloomRow = document.createElement('div');
  Object.assign(bloomRow.style, { display: 'flex', gap: '4px' });
  const bloomModes: BloomMode[] = ['auto', 'smooth', 'bands', 'off'];
  const bloomPills = new Map<BloomMode, HTMLButtonElement>();
  for (const bm of bloomModes) {
    const b = document.createElement('button');
    b.textContent = BLOOM_LABELS[bm];
    b.onclick = () => { LOOK_TUNER.bloomMode = bm; syncAll(); };
    bloomPills.set(bm, b);
    bloomRow.append(b);
  }
  pipeCard.append(swRow1, bloomHead, bloomRow);
  lookTab.append(pipeCard);

  // 1D. Live fine-tuning sliders
  const slCard = mkCard('4. 实时参数微调', '1.00 = 当前风格默认');
  interface LookSliderSpec {
    label: string;
    min: number;
    max: number;
    step: number;
    get: () => number;
    set: (v: number) => void;
  }
  const lookSliders: LookSliderSpec[] = [
    { label: '曝光倍率', min: 0.70, max: 1.40, step: 0.02, get: () => LOOK_TUNER.expMul, set: v => { LOOK_TUNER.expMul = v; } },
    { label: '明暗对比', min: 0.30, max: 1.70, step: 0.05, get: () => LOOK_TUNER.contrastMul, set: v => { LOOK_TUNER.contrastMul = v; } },
    { label: '饱和度', min: 0.60, max: 1.50, step: 0.02, get: () => LOOK_TUNER.satMul, set: v => { LOOK_TUNER.satMul = v; } },
    { label: '接触阴影 AO', min: 0.00, max: 1.80, step: 0.05, get: () => LOOK_TUNER.aoMul, set: v => { LOOK_TUNER.aoMul = v; } },
    { label: '描边强度', min: 0.00, max: 1.80, step: 0.05, get: () => LOOK_TUNER.inkMul, set: v => { LOOK_TUNER.inkMul = v; } },
    { label: '壁画/宣纸肌理', min: 0.00, max: 2.00, step: 0.05, get: () => CRAFT.grain, set: v => { CRAFT.grain = v; } },
    { label: '空气远雾', min: 0.00, max: 2.00, step: 0.05, get: () => LOOK_TUNER.hazeMul, set: v => { LOOK_TUNER.hazeMul = v; } },
  ];
  const sliderSyncs: Array<() => void> = [];
  const appendSliders = (card: HTMLDivElement, specs: LookSliderSpec[]) => {
    for (const s of specs) {
      const wrap = document.createElement('div');
      wrap.style.margin = '0 0 4px';
      const top = document.createElement('div');
      Object.assign(top.style, { display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#dfd3b8' });
      const nameEl = document.createElement('span'); nameEl.textContent = s.label;
      const valEl = document.createElement('span'); valEl.style.color = '#ffd98a'; valEl.style.fontFamily = 'Consolas,monospace';
      top.append(nameEl, valEl);
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = String(s.min); inp.max = String(s.max); inp.step = String(s.step);
      Object.assign(inp.style, { width: '100%', height: '14px', accentColor: '#d4a24a', cursor: 'pointer', margin: '1px 0 0' });
      const upd = () => {
        const v = s.get();
        inp.value = String(v);
        valEl.textContent = v.toFixed(2);
      };
      inp.oninput = () => { s.set(+inp.value); upd(); renderReadout(); };
      upd();
      sliderSyncs.push(upd);
      wrap.append(top, inp);
      card.append(wrap);
    }
  };
  appendSliders(slCard, lookSliders);
  lookTab.append(slCard);

  // 1D-2. Dunhuang filter & 3D light balance sliders (exposed for direct title/night cyan & lighting tuning!)
  const dhCard = mkCard('5. 敦煌滤镜与光影精调', '调青感 / 色温 / 暗部 / 3D光');
  const dhSliders: LookSliderSpec[] = [
    { label: '滤镜混合强度 (默认 0.46)', min: 0.00, max: 1.00, step: 0.02, get: () => LOOK_TUNER.dhFilterMix, set: v => { LOOK_TUNER.dhFilterMix = v; } },
    { label: '石青/青绿比重 (降=去青偏墨蓝)', min: 0.00, max: 1.40, step: 0.05, get: () => LOOK_TUNER.dhCyan, set: v => { LOOK_TUNER.dhCyan = v; } },
    { label: '整体暖冷色温 (-冷 / +暖赭)', min: -0.30, max: 0.30, step: 0.02, get: () => LOOK_TUNER.dhWarmth, set: v => { LOOK_TUNER.dhWarmth = v; } },
    { label: '暗部抬升 (-深压 / +提亮)', min: -0.08, max: 0.12, step: 0.01, get: () => LOOK_TUNER.dhShadowLift, set: v => { LOOK_TUNER.dhShadowLift = v; } },
    { label: '壁画色阶阶梯感 (0=平滑)', min: 0.00, max: 1.00, step: 0.04, get: () => LOOK_TUNER.dhQuant, set: v => { LOOK_TUNER.dhQuant = v; } },
    { label: '夜空染色强度 (0=保留原夜空)', min: 0.00, max: 1.00, step: 0.04, get: () => LOOK_TUNER.dhSkyTint, set: v => { LOOK_TUNER.dhSkyTint = v; } },
    { label: '朱砂/金箔点缀强度', min: 0.00, max: 1.80, step: 0.05, get: () => LOOK_TUNER.dhAccent, set: v => { LOOK_TUNER.dhAccent = v; } },
    { label: '3D 主光倍率 (Key)', min: 0.60, max: 1.50, step: 0.05, get: () => LOOK_TUNER.keyMul, set: v => { LOOK_TUNER.keyMul = v; } },
    { label: '3D 天地环境光倍率 (Hemi)', min: 0.50, max: 1.50, step: 0.05, get: () => LOOK_TUNER.hemiMul, set: v => { LOOK_TUNER.hemiMul = v; } },
  ];
  appendSliders(dhCard, dhSliders);
  lookTab.append(dhCard);

  // 1E. Ground-truth live GPU parameter readout (scrollable) + sticky footer Copy / Reset (always visible without scrolling!)
  const readCard = mkCard('6. 当前生效参数（GPU 实测）', '所见即所得');
  const readPre = document.createElement('pre');
  Object.assign(readPre.style, {
    margin: '0', padding: '6px 7px', borderRadius: '4px',
    background: '#111018', border: '1px solid #3c342b', color: '#cfe0ea',
    font: MONO, whiteSpace: 'pre-wrap', wordBreak: 'break-all', userSelect: 'text',
  });
  lookFooter = document.createElement('div');
  Object.assign(lookFooter.style, {
    display: 'flex', gap: '6px', padding: '7px 9px', background: 'rgba(24,20,32,0.98)',
    borderTop: '1px solid #544636', flexShrink: '0',
  });
  const copyLookBtn = document.createElement('button');
  copyLookBtn.textContent = '复制当前画面参数';
  styleMini(copyLookBtn, true);
  copyLookBtn.style.padding = '6px 8px';
  const resetLookBtn = document.createElement('button');
  resetLookBtn.textContent = '重置微调';
  styleMini(resetLookBtn, false);
  resetLookBtn.style.padding = '6px 8px';
  resetLookBtn.style.flex = '0 0 auto';

  const buildLookExport = () => ({
    preset: {
      craftMode: CRAFT.mode,
      craftLabel: STYLE_LABELS[CRAFT.mode],
      pixelOn: PX.on,
      pixelSize: PX.on ? PX.size : 0,
    },
    toggles: {
      dhGrade: DH_GRADE.on,
      pxPolish: PX_POLISH.on,
      styleRig: LOOK_SNAPSHOT.rigActive,
      rigInStd: LOOK_TUNER.rigInStd,
      bloomMode: LOOK_TUNER.bloomMode,
    },
    overrides: {
      expMul: +LOOK_TUNER.expMul.toFixed(2),
      contrastMul: +LOOK_TUNER.contrastMul.toFixed(2),
      satMul: +LOOK_TUNER.satMul.toFixed(2),
      aoMul: +LOOK_TUNER.aoMul.toFixed(2),
      inkMul: +LOOK_TUNER.inkMul.toFixed(2),
      grain: +CRAFT.grain.toFixed(2),
      hazeMul: +LOOK_TUNER.hazeMul.toFixed(2),
      keyMul: +LOOK_TUNER.keyMul.toFixed(2),
      hemiMul: +LOOK_TUNER.hemiMul.toFixed(2),
    },
    dunhuangFilter: {
      filterMix: +LOOK_TUNER.dhFilterMix.toFixed(2),
      cyan: +LOOK_TUNER.dhCyan.toFixed(2),
      warmth: +LOOK_TUNER.dhWarmth.toFixed(2),
      shadowLift: +LOOK_TUNER.dhShadowLift.toFixed(2),
      quant: +LOOK_TUNER.dhQuant.toFixed(2),
      skyTint: +LOOK_TUNER.dhSkyTint.toFixed(2),
      accent: +LOOK_TUNER.dhAccent.toFixed(2),
    },
    effectiveGpu: { ...LOOK_SNAPSHOT },
  });

  const renderReadout = () => {
    const s = LOOK_SNAPSHOT;
    const pxTxt = PX.on ? `${PX.size}x 像素 (${s.artRes})` : `原生平滑 0x (${s.artRes}${s.msaa > 0 ? ` · MSAA ${s.msaa}x` : ''})`;
    const rigTxt = s.rigActive ? `开 (${s.rigProfile})` : `关 (场景原光)`;
    const dhTxt = s.dhGradeActive ? (CRAFT.mode === 'dunhuang' ? '开 (敦煌本体)' : '开 (4阶色阶+矿彩)') : '关';
    const blTxt = BLOOM_LABELS[s.bloomActual] ?? s.bloomActual;
    badge.textContent = `${STYLE_LABELS[CRAFT.mode]} · ${PX.on ? PX.size + 'x' : '原生0x'}`;
    readPre.textContent =
      `风格: ${STYLE_LABELS[CRAFT.mode]} (${CRAFT.mode})\n` +
      `像素: ${pxTxt}\n` +
      `3D灯光适配: ${rigTxt} (主光×${s.keyMul} 环境×${s.hemiMul})\n` +
      `敦煌矿彩: ${dhTxt} | 经典增强: ${s.pxPolishActive ? '开' : '关'}\n` +
      `滤镜: 混合 ${s.dhFilterMix} · 石青 ${s.dhCyan} · 暖冷 ${s.dhWarmth} · 暗升 ${s.dhShadowLift}\n` +
      `      阶梯 ${s.dhQuant} · 天染 ${s.dhSkyTint} · 点缀 ${s.dhAccent}\n` +
      `泛光实际: ${blTxt}\n` +
      `曝光 ${s.exposure} · 对比倍率 ${s.contrastMul} (S曲 ${s.curve}) · 饱和 ${s.sat}\n` +
      `接触AO ${s.aoStr} · 描边 ${s.ink} · 肌理 ${s.grain} · 远雾 ${s.hazeStr}`;
  };

  copyLookBtn.onclick = () => {
    const txt = JSON.stringify(buildLookExport(), null, 2);
    void navigator.clipboard?.writeText(txt);
    copyLookBtn.textContent = '已复制！可直接粘贴发我';
    setTimeout(() => { copyLookBtn.textContent = '复制当前画面参数'; }, 1500);
  };
  resetLookBtn.onclick = () => { resetLookTuner(); syncAll(); };

  lookFooter.append(copyLookBtn, resetLookBtn);
  readCard.append(readPre);
  lookTab.append(readCard);
  pane.append(lookFooter);

  syncAllCallbacks.push(() => {
    for (const [m, b] of stylePills.entries()) styleMini(b, CRAFT.mode === m);
    const curPx = PX.on ? String(PX.size) : 'off';
    for (const [id, b] of pxPills.entries()) styleMini(b, curPx === id);
    const isClassic = CRAFT.mode === 'off';
    btnDh.textContent = CRAFT.mode === 'dunhuang' ? '敦煌矿彩:本体' : `敦煌矿彩:${DH_GRADE.on ? '开' : '关'}`;
    styleMini(btnDh, isClassic ? DH_GRADE.on : CRAFT.mode === 'dunhuang', !isClassic && CRAFT.mode !== 'dunhuang' ? 'muted' : undefined);
    btnPol.textContent = `经典增强:${PX_POLISH.on ? '开' : '关'}`;
    styleMini(btnPol, isClassic && PX_POLISH.on, !isClassic ? 'muted' : undefined);
    const rigNow = PX.on ? RIG_STATE.enabled : (RIG_STATE.enabled && LOOK_TUNER.rigInStd);
    btnRig.textContent = `3D灯光:${rigNow ? '开' : '关'}`;
    styleMini(btnRig, rigNow);
    for (const [bm, b] of bloomPills.entries()) styleMini(b, LOOK_TUNER.bloomMode === bm);
    for (const fn of sliderSyncs) fn();
    renderReadout();
  });

  // =========================================================================
  // TAB 2: 剧情 / 切关 (Story Director + Dual-Route Quick Jump + Quick Groups)
  // =========================================================================
  const storyTab = tabViews.story;
  let storyBar: HTMLDivElement | null = null;

  if (story && story.nodes.length) {
    storyBar = document.createElement('div');
    Object.assign(storyBar.style, {
      position: 'fixed', right: '44px', top: '8px', height: '30px', display: 'flex', alignItems: 'center', gap: '4px',
      padding: '0 6px', background: 'rgba(22,18,28,0.84)', border: '1px solid #8a7456', borderRadius: '4px',
      font: '12px/1 system-ui,"Microsoft YaHei",sans-serif', color: '#f0e2c4', zIndex: '22', userSelect: 'none',
    });
    const mkBarBtn = (txt: string, accent?: 'gold') => {
      const b = document.createElement('button');
      b.textContent = txt;
      Object.assign(b.style, {
        height: '22px', padding: '0 7px', cursor: 'pointer', borderRadius: '3px',
        background: accent === 'gold' ? '#5c4320' : '#2c2536',
        color: accent === 'gold' ? '#ffe8a8' : '#e8dcc0',
        border: `1px solid ${accent === 'gold' ? '#d4a24a' : '#685844'}`,
        font: '12px/20px system-ui,"Microsoft YaHei",sans-serif',
      });
      return b;
    };
    const barPrev = mkBarBtn('◀'); barPrev.title = '上一剧情节点';
    const barLbl = document.createElement('span');
    Object.assign(barLbl.style, { maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', padding: '0 3px', color: '#ffd88a' });
    barLbl.title = '点此展开/收起剧情节点目录';
    const barNext = mkBarBtn('▶ 下一剧情', 'gold'); barNext.title = '直接跳到下一个剧情节点之前';
    storyBar.append(barPrev, barLbl, barNext);
    storyBar.onpointerdown = e => e.stopPropagation();

    const sBox = mkCard('剧情节点导演', '顺序连看 / 定向选点');
    const navRow = document.createElement('div');
    Object.assign(navRow.style, { display: 'flex', gap: '4px', margin: '0 0 5px' });
    const pPrev = document.createElement('button'); pPrev.textContent = '◀ 上一节点'; styleMini(pPrev);
    const pReplay = document.createElement('button'); pReplay.textContent = '重播本幕'; styleMini(pReplay);
    const pNext = document.createElement('button'); pNext.textContent = '▶ 下一剧情'; styleMini(pNext, false, 'gold');
    navRow.append(pPrev, pReplay, pNext);

    const sel = document.createElement('select');
    Object.assign(sel.style, {
      width: '100%', margin: '0 0 6px', padding: '4px 6px', borderRadius: '3px',
      background: '#1c1824', color: '#ffe8b8', border: '1px solid #8a7048',
      font: '12px/1.35 system-ui,"Microsoft YaHei",sans-serif', cursor: 'pointer',
    });
    const groups = new Map<string, Array<{ node: TuneStoryNode; idx: number }>>();
    story.nodes.forEach((node, idx) => {
      const list = groups.get(node.act) ?? [];
      list.push({ node, idx });
      groups.set(node.act, list);
    });
    const nodeBtns: HTMLButtonElement[] = [];
    const listWrap = document.createElement('div');
    Object.assign(listWrap.style, { maxHeight: '240px', overflowY: 'auto', paddingRight: '2px', borderTop: '1px solid #4a3c2c', paddingTop: '4px' });
    for (const [actTitle, entries] of groups.entries()) {
      const og = document.createElement('optgroup'); og.label = actTitle;
      const gTitle = document.createElement('div'); gTitle.textContent = actTitle;
      Object.assign(gTitle.style, { margin: '4px 0 3px', color: '#d8b470', fontSize: '11px', fontWeight: '600' });
      const row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '3px', margin: '0 0 4px' });
      for (const { node, idx } of entries) {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${String(idx + 1).padStart(2, '0')}. ${node.label}`;
        og.append(opt);

        const b = document.createElement('button');
        b.textContent = `${String(idx + 1).padStart(2, '0')} ${node.label}`;
        if (node.title) b.title = node.title;
        styleMini(b, false, node.accent);
        b.style.fontSize = '11px';
        b.style.padding = '3px 5px';
        b.onclick = () => { pane.style.display = 'none'; story.jump(idx); syncStoryUi(); };
        row.append(b);
        nodeBtns[idx] = b;
      }
      sel.append(og);
      listWrap.append(gTitle, row);
    }

    const syncStoryUi = () => {
      const ci = story.current();
      const total = story.nodes.length;
      if (ci >= 0 && ci < total) {
        const cur = story.nodes[ci];
        barLbl.textContent = `${String(ci + 1).padStart(2, '0')}/${total} ${cur.label}`;
        sel.value = String(ci);
      } else {
        barLbl.textContent = `剧情目录 (共${total}幕)`;
        sel.selectedIndex = 0;
      }
      story.nodes.forEach((node, idx) => {
        const b = nodeBtns[idx];
        if (!b) return;
        styleMini(b, idx === ci, node.accent);
        b.style.fontSize = '11px';
        b.style.padding = '3px 5px';
      });
    };

    sel.onchange = () => { const idx = Number(sel.value); if (Number.isFinite(idx)) { pane.style.display = 'none'; story.jump(idx); syncStoryUi(); } };
    barPrev.onclick = () => { story.step(-1); syncStoryUi(); };
    barNext.onclick = () => { story.step(1); syncStoryUi(); };
    barLbl.onclick = () => {
      const opening = pane.style.display === 'none';
      if (opening) { pane.style.display = 'flex'; setTab('story'); }
      else if (activeTab !== 'story') setTab('story');
      else pane.style.display = 'none';
      syncStoryUi();
    };
    pPrev.onclick = () => { pane.style.display = 'none'; story.step(-1); syncStoryUi(); };
    pReplay.onclick = () => { pane.style.display = 'none'; story.jump(Math.max(0, story.current())); syncStoryUi(); };
    pNext.onclick = () => { pane.style.display = 'none'; story.step(1); syncStoryUi(); };
    story.onChange?.(syncStoryUi);
    syncStoryUi();

    sBox.append(navRow, sel, listWrap);
    storyTab.append(sBox);
  }

  if (jump) {
    const box = mkCard('快速切关', '南/北双线房间直跳');
    const routes: TuneRouteSpec[] = jump.routes?.length
      ? jump.routes
      : [{ id: 'south', label: '南门旧道', regions: jump.regions, rooms: jump.rooms, go: jump.go }];
    let rti = 0, ri = 0;
    const routeRow = document.createElement('div');
    Object.assign(routeRow.style, { display: 'flex', gap: '4px', margin: '0 0 5px' });
    const regRow = document.createElement('div'), roomRow = document.createElement('div'), note = document.createElement('div');
    Object.assign(regRow.style, { display: 'flex', flexWrap: 'wrap', gap: '3px', margin: '0 0 4px' });
    Object.assign(roomRow.style, { display: 'flex', flexWrap: 'wrap', gap: '3px' });
    Object.assign(note.style, { margin: '4px 0 0', color: '#c8a070', minHeight: '1em', fontSize: '11px' });
    const drawRooms = () => {
      const cur = routes[rti];
      roomRow.textContent = '';
      const n = cur.rooms(ri), add = (label: string, room: number, type: Parameters<TuneJump['go']>[2], accent?: 'gold' | 'crimson') => {
        const b = document.createElement('button'); b.textContent = label; styleMini(b, false, accent);
        b.onclick = () => { const why = cur.go(ri, room, type); if (why) { note.textContent = why; return; } note.textContent = `${cur.regions[ri]} · ${label}`; pane.style.display = 'none'; };
        roomRow.append(b);
      };
      for (let i = 0; i < n; i++) add(`第${i + 1}间`, i, 'fight');
      add('死士', 2, 'elite'); add('行商', 2, 'shop'); add('歇脚', 2, 'rest'); add('遗卷', 2, 'boon'); add('首领', n, 'boss', 'crimson');
    };
    const drawRegions = () => {
      const cur = routes[rti];
      regRow.textContent = '';
      const cn = '一二三四五六七八九十';
      const btns: HTMLButtonElement[] = [];
      cur.regions.forEach((name, i) => {
        const b = document.createElement('button');
        b.textContent = cur.shortPrefix ? `${cur.shortPrefix}${cn[i] ?? i + 1}` : `${cn[i] ?? i + 1}关`;
        b.title = name; styleMini(b, i === ri);
        b.onclick = () => { ri = i; btns.forEach((x, k) => styleMini(x, k === ri)); drawRooms(); note.textContent = `${cur.label} · ${name}`; };
        regRow.append(b); btns.push(b);
      });
      drawRooms();
      note.textContent = `${cur.label} · ${cur.regions[ri] ?? ''}`;
    };
    if (routes.length > 1) {
      const rBtns: HTMLButtonElement[] = [];
      routes.forEach((rt, idx) => {
        const b = document.createElement('button'); b.textContent = rt.label; styleMini(b, idx === rti);
        b.onclick = () => { rti = idx; ri = 0; rBtns.forEach((x, k) => styleMini(x, k === rti)); drawRegions(); };
        routeRow.append(b); rBtns.push(b);
      });
      box.append(routeRow);
    }
    drawRegions();
    box.append(regRow, roomRow, note);
    storyTab.append(box);
  }

  if (quickGroups.length) {
    const qBox = mkCard('快捷入口');
    const qNote = document.createElement('div');
    Object.assign(qNote.style, { margin: '4px 0 0', color: '#e0b870', minHeight: '1em', fontSize: '11px' });
    for (const grp of quickGroups) {
      const gHead = document.createElement('div');
      gHead.textContent = grp.title;
      Object.assign(gHead.style, { margin: '4px 0 3px', color: '#ffd88a', fontWeight: '600' });
      const row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '3px', margin: '0 0 4px' });
      for (const item of grp.items) {
        const b = document.createElement('button');
        b.textContent = item.label;
        if (item.title) b.title = item.title;
        styleMini(b, false, item.accent);
        b.onclick = () => {
          const why = item.run();
          if (why) { qNote.textContent = why; return; }
          qNote.textContent = `已切入：${item.label}`;
          pane.style.display = 'none';
        };
        row.append(b);
      }
      qBox.append(gHead, row);
    }
    qBox.append(qNote);
    storyTab.prepend(qBox);
  }

  // =========================================================================
  // TAB 3: 玩法调试 (Play toggles + Combat TUNE_UI sliders)
  // =========================================================================
  const playTab = tabViews.play;
  const sysTab = tabViews.sys;

  const actionRefs: Array<{ btn: HTMLButtonElement; label: () => string }> = [];
  const playActions = actions.filter(a => a.group === 'play');
  const sysActions = actions.filter(a => a.group !== 'play');

  if (playActions.length) {
    const pCard = mkCard('测试开关');
    for (const a of playActions) {
      const b = document.createElement('button');
      styleRowBtn(b);
      b.textContent = a.label();
      b.onclick = () => { a.run(); syncAll(); };
      actionRefs.push({ btn: b, label: a.label });
      pCard.append(b);
    }
    playTab.append(pCard);
  }

  const tuneCard = mkCard('战斗手感参数', '实时生效');
  for (const [k, name, lo, hi, step] of TUNE_UI) {
    const row = document.createElement('div'); row.style.margin = '0 0 5px';
    const top = document.createElement('div');
    Object.assign(top.style, { display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#dfd3b8' });
    const nameEl = document.createElement('span'); nameEl.textContent = name;
    const valEl = document.createElement('span'); valEl.style.color = '#ffd98a'; valEl.style.fontFamily = 'Consolas,monospace';
    top.append(nameEl, valEl);
    const inp = document.createElement('input');
    inp.type = 'range'; inp.min = String(lo); inp.max = String(hi); inp.step = String(step); inp.value = String(TUNE[k]);
    Object.assign(inp.style, { width: '100%', height: '14px', accentColor: '#d4a24a', cursor: 'pointer', margin: '1px 0 0' });
    const show = () => { valEl.textContent = (+TUNE[k]).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0); };
    inp.oninput = () => { (TUNE as Record<TuneKey, number>)[k] = +inp.value; show(); };
    show();
    row.append(top, inp);
    tuneCard.append(row);
  }
  const copyTune = document.createElement('button');
  copyTune.textContent = '复制战斗数值 JSON';
  styleMini(copyTune, true);
  copyTune.style.width = '100%';
  copyTune.style.marginTop = '4px';
  copyTune.style.padding = '6px 8px';
  copyTune.onclick = () => {
    const s = JSON.stringify(TUNE);
    void navigator.clipboard?.writeText(s);
    copyTune.textContent = '已复制';
    setTimeout(() => { copyTune.textContent = '复制战斗数值 JSON'; }, 1200);
  };
  tuneCard.append(copyTune);
  playTab.append(tuneCard);

  // =========================================================================
  // TAB 4: 界面 / 系统 (System & UI settings — synced on every click!)
  // =========================================================================
  const sysCard = mkCard('界面与系统设置', '画面风格/像素已归入「画面调参」页');
  for (const a of sysActions) {
    const b = document.createElement('button');
    styleRowBtn(b);
    b.textContent = a.label();
    b.onclick = () => { a.run(); syncAll(); };
    actionRefs.push({ btn: b, label: a.label });
    sysCard.append(b);
  }
  sysTab.append(sysCard);

  syncAllCallbacks.push(() => {
    for (const r of actionRefs) r.btn.textContent = r.label();
  });

  // --- Frame loop: safe insets + FPS + live GPU snapshot refresh while open ---
  {
    let n = 0, t0 = performance.now(), lastRead = 0;
    const tick = () => {
      n++;
      const safe = uiSafeInsets(window.innerWidth || 1280, window.innerHeight || 720);
      const rEdge = Math.max(8, safe.topRight + 4);
      const tEdge = Math.max(8, safe.top + 6);
      btn.style.right = `${rEdge}px`;
      btn.style.top = `${tEdge}px`;
      pane.style.right = `${rEdge}px`;
      pane.style.top = `${tEdge + 36}px`;
      if (storyBar) {
        storyBar.style.right = `${rEdge + 36}px`;
        storyBar.style.top = `${tEdge}px`;
      }
      const open = pane.style.display !== 'none';
      const hideDbgBar = (PAUSE.on || UI_LOOK.modalDim > 0.12 || !!document.getElementById('ub-screening')) && !open;
      btn.style.display = hideDbgBar ? 'none' : 'block';
      // Keep the top-right enemy and dialogue area clear during normal play.
      // Opening 调 or following a selected story node retains the transport controls.
      if (storyBar) {
        const playing = !open && story?.inFight?.() && story.current() < 0;
        storyBar.style.display = hideDbgBar || playing ? 'none' : 'flex';
      }
      const t = performance.now();
      if (t - t0 >= 500) {
        if (open) fps.textContent = `帧率：${Math.round(n * 1000 / (t - t0))}`;
        n = 0; t0 = t;
      }
      if (open && activeTab === 'look' && t - lastRead >= 250) {
        lastRead = t;
        renderReadout();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const toggle = () => {
    const opening = pane.style.display === 'none';
    pane.style.display = opening ? 'flex' : 'none';
    if (opening) syncAll();
  };
  toggleActTune = toggle;
  btn.onclick = toggle;
  closeBtn.onclick = () => { pane.style.display = 'none'; };
  btn.onpointerdown = e => e.stopPropagation();
  pane.onpointerdown = e => e.stopPropagation();
  window.addEventListener('keydown', e => { if (e.key === '`') toggle(); });
  setTab('look');
  if (storyBar) document.body.append(storyBar, btn, pane);
  else document.body.append(btn, pane);
}
