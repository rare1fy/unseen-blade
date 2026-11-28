// 调参面板（调试用的 DOM 面板，和骰子版 v2/tunePanel 一样只在开发 / 试玩时用）：按 ` 键或点右上角的「调」打开。
// 拉条即时生效；「复制」把当前数值拷成一行 JSON，发给我写回代码。
import { TUNE, TUNE_UI, type TuneKey } from './tune';
import { HAS_DOM } from '../../platform/index';
import { PAUSE } from '../engine/clock';
import { UI_LOOK } from '../look/uiLook';

/** extra buttons at the top of the panel: a label (re-read after each click) and what it does */
export interface TuneAction { label: () => string; run: () => void }
/** open / close the panel from code (the title screen's 设置); a no-op until installActTune has run */
export let toggleActTune = () => {};
/** 11-18 (用户：「你帮我在调试面板加一个快速切关，我好测试关卡」): the regions to jump into and how */
export interface TuneJump {
  /** the regions' names in order (第一关 …) */ regions: string[];
  /** go to region ri's room: room = its index in the region (0 = the first room), the boss room = rooms; type = what kind of room.
   *  Returns why it could not (a cutscene / a talk running), or nothing when it went */
  go(ri: number, room: number, type: 'fight' | 'elite' | 'shop' | 'rest' | 'boon' | 'boss'): string | void;
  /** the fight rooms before the boss in region ri */ rooms(ri: number): number;
}
export function installActTune(actions: TuneAction[] = [], jump?: TuneJump) {
  if (!HAS_DOM || !__DEBUG_UI__) return;
  const btn = document.createElement('div');
  btn.textContent = '调'; Object.assign(btn.style, { position: 'fixed', right: '8px', top: '8px', width: '30px', height: '30px', lineHeight: '30px', textAlign: 'center',
    font: '14px/30px system-ui,"Microsoft YaHei",sans-serif', color: '#e8dcc0', background: 'rgba(30,26,36,0.72)', border: '1px solid #8a7456', borderRadius: '4px', cursor: 'pointer', zIndex: '20', userSelect: 'none' });
  const pane = document.createElement('div');
  Object.assign(pane.style, { position: 'fixed', right: '8px', top: '44px', width: '260px', maxHeight: '80vh', overflowY: 'auto', padding: '8px 10px', background: 'rgba(20,18,26,0.92)',
    border: '1px solid #8a7456', borderRadius: '6px', font: '12px/1.4 system-ui,"Microsoft YaHei",sans-serif', color: '#e8dcc0', zIndex: '20', display: 'none' });
  // the frame rate (act-14 用户在手机上说帧率低): frames counted over half a second, shown while the panel is open
  const fps = document.createElement('div'); fps.style.margin = '0 0 6px'; pane.append(fps);
  {
    let n = 0, t0 = performance.now();
    const tick = () => {
      n++;
      const modalOpen = PAUSE.on || UI_LOOK.modalDim > 0.12;
      btn.style.display = modalOpen && pane.style.display === 'none' ? 'none' : 'block';
      const t = performance.now();
      if (t - t0 >= 500) { if (pane.style.display !== 'none') fps.textContent = `帧率：${Math.round(n * 1000 / (t - t0))}`; n = 0; t0 = t; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  if (jump) {
    // 快速切关: pick the region, then the room — a new run starts there (the region's foes scaled as in a real run)
    const box = document.createElement('div'); Object.assign(box.style, { margin: '0 0 8px', padding: '6px', border: '1px solid #5a4a36', borderRadius: '4px' });
    const head = document.createElement('div'); head.textContent = '快速切关'; head.style.margin = '0 0 4px'; box.append(head);
    const regRow = document.createElement('div'), roomRow = document.createElement('div'), note = document.createElement('div');
    Object.assign(regRow.style, { display: 'flex', flexWrap: 'wrap', gap: '3px', margin: '0 0 4px' }); Object.assign(roomRow.style, { display: 'flex', flexWrap: 'wrap', gap: '3px' });
    Object.assign(note.style, { margin: '4px 0 0', color: '#c8a070', minHeight: '1em' });
    let ri = 0;
    const small = (b: HTMLButtonElement, on = false) => Object.assign(b.style, { flex: '1 0 auto', padding: '3px 4px', minWidth: '44px', background: on ? '#8a6a3a' : '', color: on ? '#fff4dc' : '' });
    const regBtns = jump.regions.map((name, i) => {
      const b = document.createElement('button'); b.textContent = `${'一二三四五六七八九十'[i] ?? i + 1}关`; b.title = name; small(b, i === ri);
      b.onclick = () => { ri = i; regBtns.forEach((x, k) => small(x, k === ri)); drawRooms(); note.textContent = name; }; regRow.append(b); return b;
    });
    const drawRooms = () => {
      roomRow.textContent = '';
      const n = jump.rooms(ri), add = (label: string, room: number, type: Parameters<TuneJump['go']>[2]) => {
        const b = document.createElement('button'); b.textContent = label; small(b);
        b.onclick = () => { const why = jump.go(ri, room, type); if (why) { note.textContent = why; return; } note.textContent = `${jump.regions[ri]} · ${label}`; pane.style.display = 'none'; };
        roomRow.append(b);
      };
      for (let i = 0; i < n; i++) add(`第${i + 1}间`, i, 'fight');
      add('死士', 2, 'elite'); add('行商', 2, 'shop'); add('歇脚', 2, 'rest'); add('遗卷', 2, 'boon'); add('头目', n, 'boss');
    };
    drawRooms(); note.textContent = jump.regions[0] ?? '';
    box.append(regRow, roomRow, note); pane.append(box);
  }
  for (const a of actions) {
    const b = document.createElement('button'); b.textContent = a.label(); Object.assign(b.style, { width: '100%', margin: '2px 0 6px' });
    b.onclick = () => { a.run(); b.textContent = a.label(); }; pane.append(b);
  }
  for (const [k, name, lo, hi, step] of TUNE_UI) {
    const row = document.createElement('div'); row.style.margin = '4px 0';
    const lab = document.createElement('div'); const inp = document.createElement('input'); inp.type = 'range'; inp.min = String(lo); inp.max = String(hi); inp.step = String(step); inp.value = String(TUNE[k]); inp.style.width = '100%';
    const show = () => { lab.textContent = `${name}：${(+TUNE[k]).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}`; };
    inp.oninput = () => { (TUNE as Record<TuneKey, number>)[k] = +inp.value; show(); };
    show(); row.append(lab, inp); pane.append(row);
  }
  const copy = document.createElement('button'); copy.textContent = '复制当前数值'; Object.assign(copy.style, { marginTop: '6px', width: '100%' });
  copy.onclick = () => { const s = JSON.stringify(TUNE); void navigator.clipboard?.writeText(s); copy.textContent = '已复制'; setTimeout(() => (copy.textContent = '复制当前数值'), 1200); };
  pane.append(copy);
  const toggle = () => { pane.style.display = pane.style.display === 'none' ? 'block' : 'none'; };
  toggleActTune = toggle;
  btn.onclick = toggle; btn.onpointerdown = e => e.stopPropagation(); pane.onpointerdown = e => e.stopPropagation();
  window.addEventListener('keydown', e => { if (e.key === '`') toggle(); });
  document.body.append(btn, pane);
}
