// 模型预览台（?lab，act-21 + 脸部/材质360°自由转盘升级）。
// 支持左键拖拽360°环绕、滚轮无级缩放（直达脸部特写）、右键/Shift拖拽调观察高度、人物朝向/受光角度旋转、
// 全皮肤一键切换、五态表情实时预览、2×像素/高清原画一键切换、并排对比与招式动作演示。
// 这是给用户看模型用的工具页，不是游戏界面，所以用普通网页控件。
import { onUpdate } from '../engine/world';
import { OPT } from '../engine/perfOpts';
import type { FaceExpr } from '../look/actorFace';
import { WEAPON_ORDER, WEAPONS, type WeaponId } from './weapons';

export type { FaceExpr };
export type Btn = 'attack' | 'dash' | 'special' | 'jump';
export interface LabHost {
  /** the hero back at the mark, facing sunlit +Z */ home(): void;
  hold(b: Btn, sec: number): void;
  stick(x: number, y: number, sec: number): void;
  /** the camera: base / look (world) and fov, or null = the game's own camera */ cam(base: number[] | null, look?: number[], fov?: number): void;
  hero(): { x: number; y: number; z: number; yaw: number };
  /** rotate hero (and comparison actor) in place to inspect lighting from every angle */ setYaw?(yaw: number): void;
  /** where the side-by-side model stands, or null */ other(): { x: number; z: number } | null;
  model(): string; setModel(id: string): void;
  /** query or switch the hero's equipped Wen-family blade inside ?lab */ weapon?(): WeaponId; setWeapon?(id: WeaponId): void;
  compare(on: boolean, otherId?: string): void;
  pixel(on?: boolean): boolean;
  /** toggle or query combat HUD visibility */ hud?(on?: boolean): boolean;
  /** show or tuck aside the wooden sparring dummy */ dummy?(on: boolean): void;
  /** override face expression for inspection, or null for automatic */ faceExpr?(expr?: FaceExpr | null): FaceExpr | null;
  arrow(d: number): void;
  intent(n: number): void;
  stats(): { calls: number; tris: number };
}
type Step = [number, () => void];

const MODEL_LABELS: Record<string, string> = {
  fine_hat: '斗笠 · 主款',
  fine_travel: '行旅短披',
  fine_reed: '清冷侠客',
  fine_cinema: '风中长氅',
  fine_white: '白发 · 主款',
  fine_snow: '雪夜白蓑',
  fine_obsidian: '玄铁短氅',
  fine_crimson: '朱缨赤客',
  fine_hat_classic: '斗笠 · 经典',
  fine_white_classic: '白发 · 经典',
  npc_luzhao: '卢昭 · 世家女',
  slim_white: '7cm 旧版',
};

const EXPR_LIST: Array<[FaceExpr, string]> = [
  ['idle', '待机'],
  ['talk', '说话'],
  ['battle', '战斗'],
  ['hurt', '受伤'],
  ['soft', '柔和'],
];

export function openLab(h: LabHost, models: Array<{ id: string; name?: string }>) {
  const T: number[] = [];
  const run = (steps: Step[]) => {
    for (const t of T) clearTimeout(t);
    T.length = 0;
    h.dummy?.(true);
    h.home();
    if (focus === 'face') applyFocus('full');
    for (const [ms, fn] of steps) T.push(window.setTimeout(fn, ms + 250));
  };
  const tap = (b: Btn, ms = 0): Step => [ms, () => h.hold(b, 0.07)];
  // the moves: the same buttons a player presses, in the same rhythm
  const MOVES: Array<[string, Step[]]> = [
    ['连环刀（五刀）', [tap('attack'), tap('attack', 520), tap('attack', 1060), tap('attack', 1720), tap('attack', 2560)]],
    ['藏锋 → 箭步斩', [[0, () => h.hold('attack', 0.95)]]],
    ['破势（接一箭）', [[0, () => h.hold('attack', 1.05)], [350, () => h.arrow(6)]]],
    ['冲刺', [tap('dash')]],
    ['穿风斩', [tap('dash'), tap('attack', 90)]],
    ['跳 · 二段跳 · 劈山', [tap('jump'), tap('jump', 380), tap('attack', 760)]],
    ['柳叶镖', [tap('special'), tap('special', 330), tap('special', 660)]],
    ['回身镖', [tap('dash'), tap('special', 90)]],
    ['挑云（斩 → 跳）', [tap('attack'), tap('jump', 260)]],
    ['迎面镖（斩 → 镖）', [tap('attack'), tap('special', 260)]],
    ['游身斩（斩 → 冲）', [tap('attack'), tap('dash', 260)]],
    ['扫八方（两刀一顿）', [tap('attack'), tap('attack', 520), tap('attack', 1500)]],
    ['穿心腿（冲 → 跳）', [tap('dash'), tap('jump', 90)]],
    ['不见刀（满杀气 + 破势）', [[0, () => h.intent(3)], [0, () => h.hold('attack', 1.05)], [350, () => h.arrow(6)]]],
    ['跑一圈', [[0, () => h.stick(1, 0, 0.7)], [700, () => h.stick(0, 1, 0.6)], [1300, () => h.stick(-1, 0, 0.7)], [2000, () => h.stick(0, -1, 0.6)]]],
  ];
  const DEMO: Step[] = [];
  { let t = 0; for (const [, steps] of MOVES.slice(0, 13)) { const last = Math.max(...steps.map(s => s[0])); for (const [ms, fn] of steps) DEMO.push([t + ms, fn]); t += last + 2600; DEMO.push([t - 300, () => h.home()]); } }

  // ---------------------------------------------------------------- turntable camera state
  type FocusPreset = 'face' | 'bust' | 'full';
  const FOCUS_DEF: Record<FocusPreset, { y: number; dist: number; fov: number; pitch: number }> = {
    face: { y: 1.50, dist: 2.25, fov: 26, pitch: 0.03 },
    bust: { y: 1.26, dist: 3.05, fov: 28, pitch: 0.08 },
    full: { y: 0.98, dist: 4.85, fov: 32, pitch: 0.16 },
  };
  let focus: FocusPreset = 'face';
  let gameCam = false;
  let ang = -0.44;    // world azimuth relative to hero.yaw (0 = dead front, -0.44 = front-left 3/4)
  let pitch = FOCUS_DEF.face.pitch;
  let dist = FOCUS_DEF.face.dist;
  let fov = FOCUS_DEF.face.fov;
  let focusY = FOCUS_DEF.face.y;
  let camSpin = false;
  let modelSpin = false;
  let modelYaw = 0;   // radians (-PI..PI), 0 = facing sunlit +Z
  let curExpr: FaceExpr = 'idle';
  let cmp = false;

  const applyFocus = (f: FocusPreset, keepAngle = true) => {
    focus = f;
    gameCam = false;
    const d = FOCUS_DEF[f];
    focusY = d.y;
    dist = d.dist;
    fov = d.fov;
    pitch = d.pitch;
    if (!keepAngle) ang = -0.44;
    if (f === 'face') h.dummy?.(false);
  };

  // Start clean: crisp HD (toggle 2× pixel with 1 click), HUD off, dummy tucked away, idle expression locked cleanly
  h.pixel(false);
  h.hud?.(false);
  h.dummy?.(false);
  h.faceExpr?.(curExpr);

  onUpdate((dt) => {
    if (modelSpin && h.setYaw) {
      modelYaw += dt * 0.55;
      if (modelYaw > Math.PI) modelYaw -= Math.PI * 2;
      h.setYaw(modelYaw);
      yawSlider.value = String(Math.round((modelYaw * 180) / Math.PI));
      yawVal.textContent = `${yawSlider.value}°`;
    }
    if (gameCam) return;
    const p = h.hero(), o = h.other();
    if (camSpin) ang += dt * 0.45;
    const a = p.yaw + ang;
    const cx = o ? (p.x + o.x) / 2 : p.x;
    const cz = o ? (p.z + o.z) / 2 : p.z;
    const d = o ? Math.max(dist, focus === 'face' ? 3.6 : 5.6) : dist;
    const ly = focusY + p.y * 0.8;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    // Slight screen-right target nudge when panel is expanded so model centers in the open left viewport
    const panelOpen = box.style.display !== 'none';
    const shift = panelOpen ? d * 0.055 : 0;
    const rx = Math.cos(a) * shift, rz = -Math.sin(a) * shift;
    const tx = cx + rx, tz = cz + rz;
    h.cam([tx + Math.sin(a) * cp * d, ly + sp * d, tz + Math.cos(a) * cp * d], [tx, ly, tz], fov);
  });

  // ---------------------------------------------------------------- viewport mouse / touch controls
  let drag: { x: number; y: number; mode: 'orbit' | 'pan' } | null = null;
  const onUi = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('#lab, #labToggle, #labHint');
  window.addEventListener('pointerdown', (e) => {
    if (onUi(e)) return;
    const pan = e.button === 2 || e.button === 1 || e.shiftKey;
    drag = { x: e.clientX, y: e.clientY, mode: pan ? 'pan' : 'orbit' };
    if (gameCam) { gameCam = false; refresh(); }
    if (!pan && camSpin) { camSpin = false; refresh(); }
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.mode === 'pan') {
      focusY = Math.max(0.32, Math.min(1.82, focusY + dy * 0.0028));
    } else {
      ang -= dx * 0.0085;
      pitch = Math.max(-0.42, Math.min(1.18, pitch + dy * 0.007));
    }
  });
  window.addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('pointercancel', () => { drag = null; });
  window.addEventListener('contextmenu', (e) => { if (!onUi(e)) e.preventDefault(); });
  window.addEventListener('wheel', (e) => {
    if (onUi(e)) return;
    if (gameCam) { gameCam = false; refresh(); }
    dist = Math.max(0.85, Math.min(8.5, dist * (e.deltaY > 0 ? 1.1 : 0.9)));
  }, { passive: true });
  window.addEventListener('dblclick', (e) => {
    if (onUi(e)) return;
    applyFocus(focus, false);
    refresh();
  });

  // ---------------------------------------------------------------- UI panel
  const css = `
    #lab{position:fixed;right:10px;top:10px;bottom:10px;width:244px;overflow:auto;
      background:rgba(16,14,19,.86);backdrop-filter:blur(6px);color:#f2e8d5;
      font:12px/1.35 system-ui,'Microsoft YaHei',sans-serif;border:1px solid #6b342b;
      border-radius:8px;padding:10px;z-index:50;-webkit-user-select:none;user-select:none;
      box-shadow:0 8px 28px rgba(0,0,0,.45)}
    #lab .ttl{display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;
      border-bottom:1px solid rgba(226,184,106,.22);margin-bottom:4px}
    #lab .ttl strong{font-size:13px;color:#f0c97a;letter-spacing:.5px}
    #lab h3{margin:9px 0 4px;font-size:11px;color:#d9b36c;font-weight:600;letter-spacing:.4px}
    #lab .row{display:flex;flex-wrap:wrap;gap:4px}
    #lab button{flex:1 1 92px;background:#2a232a;color:#f0e6d2;border:1px solid #524547;
      border-radius:4px;padding:5px 6px;font:inherit;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s}
    #lab button:hover{background:#3a2e34;border-color:#8a6558}
    #lab button:active,#lab button.on{background:#822c23;border-color:#d44b3e;color:#fff}
    #lab button.sm{flex:1 1 60px;padding:4px 4px;font-size:11px}
    #lab .sliderRow{display:flex;align-items:center;gap:6px;margin-top:5px;background:#221c22;
      border:1px solid #453a3c;border-radius:4px;padding:5px 7px}
    #lab .sliderRow label{white-space:nowrap;flex-shrink:0;color:#d8cbb6}
    #lab .sliderRow input[type=range]{flex:1;min-width:0;accent-color:#c94a3b;cursor:pointer}
    #lab .sliderRow span{min-width:30px;flex-shrink:0;text-align:right;font-variant-numeric:tabular-nums;color:#e2c693;font-size:11px}
    #lab details{margin-top:8px;border-top:1px solid rgba(255,255,255,.08);padding-top:6px}
    #lab summary{cursor:pointer;font-size:11px;color:#d9b36c;font-weight:600;margin-bottom:5px;outline:none}
    #lab .info{font-size:11px;color:#b2a494;margin-top:8px;white-space:pre-line;line-height:1.45}
    #labToggle{position:fixed;right:10px;top:10px;z-index:51;display:none;background:#822c23;color:#fff;
      border:1px solid #d44b3e;border-radius:5px;padding:6px 12px;font:12px system-ui,'Microsoft YaHei';cursor:pointer}
    #labHint{position:fixed;left:12px;top:10px;z-index:49;background:rgba(16,14,19,.72);color:#e6dac4;
      border:1px solid rgba(226,184,106,.26);border-radius:6px;padding:6px 10px;
      font:12px/1.35 system-ui,'Microsoft YaHei',sans-serif;pointer-events:none;letter-spacing:.2px}
    #labHint b{color:#f0c97a;font-weight:600}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const hint = document.createElement('div');
  hint.id = 'labHint';
  hint.innerHTML = '<b>角色模型预览台</b> ｜ 左键拖：360°环绕 · 滚轮：缩放 · 右键拖：调高度 · 双击：复位';
  document.body.appendChild(hint);

  const box = document.createElement('div'); box.id = 'lab'; document.body.appendChild(box);
  const show = document.createElement('button'); show.id = 'labToggle'; show.textContent = '展开面板'; document.body.appendChild(show);
  show.onclick = () => { box.style.display = ''; show.style.display = 'none'; };

  const ttl = document.createElement('div'); ttl.className = 'ttl';
  ttl.innerHTML = '<strong>模型预览台</strong>';
  const hideTop = document.createElement('button');
  hideTop.textContent = '收起';
  hideTop.style.cssText = 'flex:0 0 auto;padding:2px 8px;font-size:11px';
  hideTop.onclick = () => { box.style.display = 'none'; show.style.display = ''; };
  ttl.appendChild(hideTop);
  box.appendChild(ttl);

  const sec = (t: string, parent: HTMLElement = box) => {
    if (t) { const e = document.createElement('h3'); e.textContent = t; parent.appendChild(e); }
    const r = document.createElement('div'); r.className = 'row'; parent.appendChild(r);
    return r;
  };
  const btn = (r: HTMLElement, t: string, fn: () => void, cls = '') => {
    const b = document.createElement('button'); b.textContent = t; if (cls) b.className = cls;
    b.onclick = (e) => { e.stopPropagation(); fn(); refresh(); };
    b.onpointerdown = (e) => e.stopPropagation();
    r.appendChild(b); return b;
  };

  // 1. Focus & Camera Presets
  const focR = sec('机位景别');
  const fBtns = ([['face', '脸部特写'], ['bust', '半身'], ['full', '全身']] as const).map(([f, t]) =>
    [f, btn(focR, t, () => applyFocus(f, true))] as const
  );

  const angR = sec('快捷角度');
  btn(angR, '正面', () => { gameCam = false; camSpin = false; ang = 0; pitch = focus === 'face' ? 0.02 : pitch; }, 'sm');
  btn(angR, '左 3/4', () => { gameCam = false; camSpin = false; ang = -0.46; }, 'sm');
  btn(angR, '右 3/4', () => { gameCam = false; camSpin = false; ang = 0.46; }, 'sm');
  btn(angR, '左侧', () => { gameCam = false; camSpin = false; ang = -Math.PI / 2; pitch = 0.02; }, 'sm');
  btn(angR, '右侧', () => { gameCam = false; camSpin = false; ang = Math.PI / 2; pitch = 0.02; }, 'sm');
  btn(angR, '背面', () => { gameCam = false; camSpin = false; ang = Math.PI; }, 'sm');

  const modeR = sec('转盘与画质');
  const spinBtn = btn(modeR, '镜头转圈', () => { gameCam = false; camSpin = !camSpin; });
  const mSpinBtn = btn(modeR, '人物自转', () => { modelSpin = !modelSpin; });
  const pxBtn = btn(modeR, '2× 像素', () => { h.pixel(!h.pixel()); });
  const gameBtn = btn(modeR, '游戏镜头', () => { gameCam = !gameCam; if (gameCam) h.cam(null); });

  // Lighting / character rotation slider
  const yawRow = document.createElement('div'); yawRow.className = 'sliderRow';
  const yawLbl = document.createElement('label'); yawLbl.textContent = '受光朝向'; yawLbl.style.fontSize = '11px';
  const yawSlider = document.createElement('input');
  yawSlider.type = 'range'; yawSlider.min = '-180'; yawSlider.max = '180'; yawSlider.value = '0';
  const yawVal = document.createElement('span'); yawVal.textContent = '0°';
  yawSlider.oninput = () => {
    modelSpin = false;
    modelYaw = (Number(yawSlider.value) * Math.PI) / 180;
    yawVal.textContent = `${yawSlider.value}°`;
    h.setYaw?.(modelYaw);
    refresh();
  };
  yawSlider.onpointerdown = (e) => e.stopPropagation();
  const yawReset = document.createElement('button');
  yawReset.textContent = '回正';
  yawReset.style.cssText = 'flex:0 0 auto;padding:2px 6px;font-size:11px';
  yawReset.onclick = (e) => {
    e.stopPropagation();
    modelSpin = false; modelYaw = 0; yawSlider.value = '0'; yawVal.textContent = '0°';
    h.setYaw?.(0); refresh();
  };
  yawRow.append(yawLbl, yawSlider, yawVal, yawReset);
  box.appendChild(yawRow);

  // 2. Skins & Characters
  const skinR = sec('角色与皮肤');
  const mBtns = models.map(m => [m.id, btn(skinR, MODEL_LABELS[m.id] ?? m.name ?? m.id, () => {
    h.setModel(m.id);
    h.setYaw?.(modelYaw);
    h.faceExpr?.(curExpr);
  })] as const);
  const cmpBtn = btn(skinR, '并排对比', () => { cmp = !cmp; h.compare(cmp); h.setYaw?.(modelYaw); h.faceExpr?.(curExpr); });

  // 2.5 Wen-family Blades
  const wBtns: Array<readonly [WeaponId, HTMLButtonElement]> = [];
  if (h.setWeapon) {
    const wepR = sec('文家四刀');
    for (const wid of WEAPON_ORDER) {
      wBtns.push([wid, btn(wepR, WEAPONS[wid].name, () => {
        h.setWeapon?.(wid);
        h.setYaw?.(modelYaw);
      }, 'sm')] as const);
    }
  }

  // 3. Face Expressions
  const expR = sec('面部表情');
  const eBtns = EXPR_LIST.map(([ex, label]) => [ex, btn(expR, label, () => {
    curExpr = ex;
    h.faceExpr?.(ex);
  }, 'sm')] as const);

  // 4. Collapsible Combat Moves
  const det = document.createElement('details');
  const sum = document.createElement('summary'); sum.textContent = '招式动作演示（展开）';
  det.appendChild(sum);
  const mvR = sec('', det);
  btn(mvR, '▶ 全部演示一遍', () => run(DEMO));
  for (const [t, steps] of MOVES) btn(mvR, t, () => run(steps));
  box.appendChild(det);

  // 5. Debug / Render toggles
  const dbgR = sec('调试开关');
  const atlasBtn = btn(dbgR, '路线A图集：开', () => { OPT.atlasActors = !OPT.atlasActors; h.setModel(h.model()); h.setYaw?.(modelYaw); h.faceExpr?.(curExpr); tick(); });
  const hudBtn = btn(dbgR, '显示 HUD', () => { h.hud?.(!h.hud()); });

  const info = document.createElement('div'); info.className = 'info'; box.appendChild(info);

  const refresh = () => {
    for (const [f, b] of fBtns) b.classList.toggle('on', !gameCam && focus === f);
    for (const [id, b] of mBtns) b.classList.toggle('on', h.model() === id);
    if (h.weapon) for (const [wid, b] of wBtns) b.classList.toggle('on', h.weapon() === wid);
    for (const [ex, b] of eBtns) b.classList.toggle('on', curExpr === ex);
    spinBtn.classList.toggle('on', !gameCam && camSpin);
    mSpinBtn.classList.toggle('on', modelSpin);
    pxBtn.classList.toggle('on', h.pixel());
    pxBtn.textContent = h.pixel() ? '2× 像素：开' : '2× 像素：关';
    gameBtn.classList.toggle('on', gameCam);
    cmpBtn.classList.toggle('on', cmp);
    atlasBtn.classList.toggle('on', OPT.atlasActors);
    atlasBtn.textContent = OPT.atlasActors ? '路线A图集：开' : '旧版逐格：开';
    if (h.hud) hudBtn.classList.toggle('on', h.hud());
  };

  const tick = () => {
    const s = h.stats();
    info.textContent = `键盘：WASD 走 · J 斩 · K 冲 · L 镖 · 空格 跳\n每帧绘制 ${s.calls} 次 · ${Math.round(s.tris / 1000)}k 三角面`;
  };
  window.setInterval(tick, 1000);
  tick();
  refresh();
}
