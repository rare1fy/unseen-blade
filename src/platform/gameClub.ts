// 微信小游戏「游戏圈」平台适配层（https://developers.weixin.qq.com/minigame/dev/guide/open-ability/game-club.html）
// 关键实战要点：
//   1. 游戏圈仅能通过原生浮层 wx.createGameClubButton() 响应真实用户点击唤起，且不支持动态 setStyle，
//      位置/尺寸变更必须先 destroy() 再重建；平时切换显隐仅调用 hide()/show() 零开销。
//   2. 部分 Android 基础库会把透明文字按钮画成黑白块，手机上继续用 1×1 透明 PNG 覆盖自绘牌匾。
//      开发者工具的自定义图片按钮在创建时会报 updateImageView:fail，模拟器单独使用透明文字热区。
//   3. 严格避让微信右上角胶囊（wx.getMenuButtonBoundingClientRect）与刘海屏安全区（safeArea），并在进入战斗、
//      打开选牌/对话/典藏阁/暂停二级页/转场竹帘时立即 hide()，绝不挡住游戏 UI 或操作。

export interface GameClubRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SafeAreaRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface GameClubConfig {
  /** 留空默认跳本小游戏官方游戏圈首页；如需直跳指定活动/攻略帖，在微信 MP 后台获取 openlink 填入即可 */
  openlink: string;
  /** 是否开启微信原生红点（基础库 >= 2.30.3 支持） */
  hasRedDot: boolean;
  /** true 时使用微信自带原生 icon，false 时用 1×1 全透明 PNG 覆盖游戏内自绘硬边像素牌匾 */
  useNativeIcon: boolean;
  /** useNativeIcon=true 时的原生图标样式：'green' | 'white' | 'dark' | 'light' */
  nativeIcon: 'green' | 'white' | 'dark' | 'light';
  /** 本地 1×1 全透明贴图路径（由 tools/build-wechat.mjs 写入主包，仅 67 字节） */
  transparentImage: string;
}

export const GAME_CLUB_CONFIG: GameClubConfig = {
  openlink: '',
  hasRedDot: false,
  useNativeIcon: false,
  nativeIcon: 'dark',
  transparentImage: 'assets/px_blank.png',
};

interface WxGameClubBtn {
  show(): void;
  hide(): void;
  destroy(): void;
  onTap?(cb: (res?: unknown) => void): void;
  offTap?(cb: (res?: unknown) => void): void;
}

let btn: WxGameClubBtn | null = null;
let btnVisible = false;
let lastKey = '';
let lastRect: GameClubRect | null = null;
let tapHandler: (() => void) | null = null;
const boundTap = () => {
  try {
    tapHandler?.();
  } catch { /* ignore */ }
};

function getWx(): any {
  return typeof wx !== 'undefined' && wx ? wx : null;
}

/** Unified mini-game host lookup (WeChat / Douyin / TapTap) for safeArea and top-right native capsule metrics. */
function getMiniHost(cap?: string): any {
  const g: any = typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis;
  const gThis: any = globalThis;
  const cands = [
    typeof wx !== 'undefined' ? wx : null,
    typeof tt !== 'undefined' ? tt : null,
    g?.wx,
    g?.tt,
    g?.tap,
    g?.tj,
    gThis?.tap,
    gThis?.tj,
  ];
  for (const h of cands) {
    if (h && (!cap || typeof h[cap] === 'function')) return h;
  }
  return null;
}

/** 是否具备微信小游戏原生游戏圈按钮能力（TapTap 小游戏端不展示微信游戏圈） */
export function gameClubSupported(): boolean {
  const g = typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis;
  if ((g as { __ubTapMiniGame?: boolean }).__ubTapMiniGame) return false;
  const w = getWx();
  return !!(w && typeof w.createGameClubButton === 'function');
}

// HUD、场内牌匾和游戏圈会在同一帧多次询问安全区。同步跨端查询只留给布局变化。
interface MiniLayout {
  safe?: SafeAreaRect;
  menu?: GameClubRect;
  w?: number;
  h?: number;
  expires: number;
}
const layouts = new WeakMap<object, MiniLayout>();
function miniLayout(host: any): MiniLayout {
  let layout = layouts.get(host);
  if (!layout) {
    const entry: MiniLayout = { expires: 0 };
    const invalidate = () => { entry.expires = 0; };
    try { host.onWindowResize?.(invalidate); } catch { /* older host */ }
    try { host.onShow?.(invalidate); } catch { /* older host */ }
    layouts.set(host, entry);
    layout = entry;
  }
  // Older hosts can omit the resize event or update their capsule after startup.
  const now = performance.now();
  if (now >= layout.expires) {
    layout.expires = now + 1000;
    layout.safe = layout.menu = undefined;
  }
  return layout;
}

/** 读取小游戏逻辑窗口尺寸与刘海屏安全区（微信 / 抖音 / TapTap 通用，优先 getWindowInfo，回退 getSystemInfoSync） */
export function wxWindowSafeArea(fallbackW: number, fallbackH: number): SafeAreaRect {
  const w = getMiniHost('getWindowInfo') ?? getMiniHost('getSystemInfoSync');
  const layout = w && miniLayout(w);
  if (layout) {
    if (layout.w === fallbackW && layout.h === fallbackH && layout.safe) return layout.safe;
    layout.w = fallbackW; layout.h = fallbackH;
    layout.safe = layout.menu = undefined;
  }
  let info: any = null;
  try {
    if (w && typeof w.getWindowInfo === 'function') info = w.getWindowInfo();
    else if (w && typeof w.getSystemInfoSync === 'function') info = w.getSystemInfoSync();
  } catch { /* ignore */ }
  const ww = Number(info?.windowWidth) || fallbackW;
  const wh = Number(info?.windowHeight) || fallbackH;
  const sa = info?.safeArea;
  if (sa && typeof sa.left === 'number' && typeof sa.right === 'number' && sa.right > sa.left) {
    return layout.safe = {
      left: Math.max(0, sa.left),
      right: Math.min(ww, sa.right),
      top: Math.max(0, sa.top ?? 0),
      bottom: Math.min(wh, sa.bottom ?? wh),
      width: ww,
      height: wh,
    };
  }
  return { left: 0, right: ww, top: 0, bottom: wh, width: ww, height: wh };
}

/** 读取小游戏右上角原生胶囊按钮区域（微信 / 抖音 / TapTap 通用，用于顶栏与和平态精准避让，防重叠） */
export function wxMenuButtonRect(): GameClubRect | null {
  const w = getMiniHost('getMenuButtonBoundingClientRect');
  if (!w || typeof w.getMenuButtonBoundingClientRect !== 'function') return null;
  const layout = miniLayout(w);
  if (layout.menu) return layout.menu;
  try {
    const r = w.getMenuButtonBoundingClientRect();
    if (r && typeof r.left === 'number' && typeof r.top === 'number' && r.width > 0 && r.height > 0) {
      return layout.menu = { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  } catch { /* ignore */ }
  return null;
}

function normalizeRect(r: GameClubRect): GameClubRect {
  // 微信原生 GameClubButton 建议最小触控区域 >= 40x40 逻辑像素
  const width = Math.max(40, Math.round(r.width));
  const height = Math.max(40, Math.round(r.height));
  const left = Math.max(0, Math.round(r.left));
  const top = Math.max(0, Math.round(r.top));
  return { left, top, width, height };
}

/**
 * 同步微信原生游戏圈按钮的显示与位置：
 * - `rect === null`：立刻隐藏（不销毁，零重建开销）
 * - `rect !== null`：若矩形未变仅 show()；若坐标/尺寸改变则安全 destroy() 后按新坐标重建
 */
export function syncGameClubButton(rect: GameClubRect | null, onTap?: () => void): boolean {
  tapHandler = onTap ?? null;
  const w = getWx();
  if (!w || typeof w.createGameClubButton !== 'function') return false;

  if (!rect) {
    if (btn && btnVisible) {
      try { btn.hide(); } catch { /* ignore */ }
      btnVisible = false;
    }
    return false;
  }

  const nr = normalizeRect(rect);
  const cfg = GAME_CLUB_CONFIG;
  const key = `${nr.left},${nr.top},${nr.width},${nr.height}|${cfg.useNativeIcon ? cfg.nativeIcon : cfg.transparentImage}|${cfg.openlink}|${cfg.hasRedDot ? 1 : 0}`;

  if (btn && key === lastKey) {
    if (!btnVisible) {
      try { btn.show(); } catch { /* ignore */ }
      btnVisible = true;
    }
    return true;
  }

  // 坐标或样式变化：微信原生按钮不支持动态修改 style，需先销毁旧实例再重建
  destroyGameClubButton();
  try {
    const opts: Record<string, unknown> = {
      type: 'image',
      style: {
        left: nr.left,
        top: nr.top,
        width: nr.width,
        height: nr.height,
      },
    };
    let devtools = false;
    try { devtools = w.getDeviceInfo?.()?.platform === 'devtools'; } catch { /* 保留旧基础库的图片按钮 */ }
    if (cfg.useNativeIcon) {
      opts.icon = cfg.nativeIcon;
    } else if (devtools) {
      opts.type = 'text';
      opts.text = ' ';
      opts.style = { ...nr, lineHeight: nr.height, backgroundColor: 'rgba(0,0,0,0)',
        color: 'rgba(0,0,0,0)', fontSize: 10, borderWidth: 0 };
    } else {
      opts.image = cfg.transparentImage;
    }
    if (cfg.openlink) opts.openlink = cfg.openlink;
    if (cfg.hasRedDot) opts.hasRedDot = true;

    btn = w.createGameClubButton(opts) as WxGameClubBtn;
    lastKey = key;
    lastRect = nr;
    if (btn && typeof btn.onTap === 'function') btn.onTap(boundTap);
    if (btn && typeof btn.show === 'function') btn.show();
    btnVisible = true;
    return true;
  } catch {
    btn = null;
    btnVisible = false;
    lastKey = '';
    lastRect = null;
    return false;
  }
}

/** 彻底销毁当前微信原生游戏圈按钮实例 */
export function destroyGameClubButton() {
  if (btn) {
    try { btn.offTap?.(boundTap); } catch { /* ignore */ }
    try { btn.hide?.(); } catch { /* ignore */ }
    try { btn.destroy?.(); } catch { /* ignore */ }
    btn = null;
  }
  btnVisible = false;
  lastKey = '';
  lastRect = null;
}

/** 调试与单测状态查询 */
export function getGameClubState() {
  return {
    supported: gameClubSupported(),
    mounted: !!btn,
    visible: btnVisible,
    rect: lastRect ? { ...lastRect } : null,
  };
}

/** 可选能力包装：读取游戏圈互动数据（wx.getGameClubData，需基础库 >= 2.25.4 与后台开通） */
export function fetchGameClubData(dataTypeList: Array<{ type: number; subKey?: string }>): Promise<any | null> {
  const w = getWx();
  if (!w || typeof w.getGameClubData !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      w.getGameClubData({
        dataTypeList,
        success: (res: unknown) => resolve(res),
        fail: () => resolve(null),
      });
    } catch {
      resolve(null);
    }
  });
}
