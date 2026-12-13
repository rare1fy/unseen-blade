import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMinigamePlatform } from 'pxui/platform/index.js';
import { Dialogue } from '../src/present/act/dialogue';
import { Hero, type HeroWorld } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { ActHud } from '../src/present/act/hud';
import { Input, type BtnName } from '../src/present/act/input';
import { PAD } from '../src/present/act/pad';
import { ActShow } from '../src/present/act/show';
import { Tutorial } from '../src/present/act/tutorial';
import { V3 } from '../src/present/engine/world';
import { UiLayer } from '../src/present/ui3d/layer';

const { uiMode, device } = PAD;
let hero: Hero;
beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return { fillRect() {}, clearRect() {}, drawImage() {} }; }
  });
  PAD.uiMode = 'auto'; PAD.device = 'touch';
  hero = new Hero(V3(), FINE_WHITE);
});
afterEach(() => {
  hero.a.dispose();
  vi.unstubAllGlobals();
  Object.assign(PAD, { uiMode, device });
});

const point = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY });
type Point = ReturnType<typeof point>;
function setup() {
  const L = new UiLayer();
  L.resize(844, 390, 2);
  const hud = new ActHud(L), inp = new Input(), tut = new Tutorial(L);
  hud.layout(L.w, L.h); hud.on = true;
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    L, hud, inp, tut, hero, phase: 'fight', pause: {}, timeline: {}, dialogue: {}, cards: {}, demo: {}, establishShot: {},
    hitWorldInteract: () => null,
  });
  const handlers: Record<string, (e?: unknown) => void> = {};
  const on = (name: string) => (f: (e?: unknown) => void) => { handlers[name] = f; };
  const platform = createMinigamePlatform({
    getSystemInfoSync: () => ({}), onTouchStart: on('down'), onTouchEnd: on('up'),
    onTouchMove: on('move'), onTouchCancel: on('cancel'), onHide: on('hide'),
  }, 'wx');
  platform.onPointer(e => show['pointer'](e.type, e.id, e.x, e.y, true));
  const emit = (event: string, changedTouches: Point[], touches?: Point[]) => handlers[event]({ changedTouches, touches });
  const button = (name: BtnName, id = -1) => point(id, hud.btns[name].x, hud.btns[name].y);
  const left = point(-5, 185, 260);
  const push = () => { emit('down', [point(-5, 110, 260)]); emit('move', [left]); };
  const dart = vi.fn(), swing = vi.fn(() => 1);
  const world = { foes: [], dart, swing, clamp() {}, stickWorld: () => V3(inp.move.x, 0, -inp.move.y) } as unknown as HeroWorld;
  const step = (frames: number) => {
    for (let i = 0; i < frames; i++) { inp.frame(1 / 60); hero.update(1 / 60, inp, world); }
  };
  return { hud, inp, show, tut, emit, button, push, left, step, dart, swing, hide: () => handlers.hide() };
}

describe('触点中断', () => {
  it.each(['空取消', '空抬手', '后台'])('%s会放开摇杆和蓄力，不出刀也不跳过教学', mode => {
    const { hud, inp, tut, emit, button, push, step, swing, hide } = setup();
    const attack = button('attack'), qi = hero.qi;
    push(); emit('down', [attack]); step(30);
    expect(inp.move.x).toBe(1);
    expect(hero.st).toBe('charge');
    tut.force('parry');
    if (mode === '后台') hide();
    else emit(mode === '空取消' ? 'cancel' : 'up', [], []);
    expect(hud.btns.attack.pid).toBeNull();
    expect(inp.stick.id).toBeNull();
    expect(tut.cur).toBe('stance');
    emit('up', [attack], []); step(1);
    expect(inp.move.x).toBe(0);
    expect(inp.b.attack).toMatchObject({ down: false, pressed: false, released: false });
    expect(hero.st).toBe('free');
    expect(hero.qi).toBe(qi);
    expect(swing).not.toHaveBeenCalled();
    emit('down', [attack]); step(1);
    expect(inp.b.attack.pressed).toBe(true);
  });
  it('只丢失瞄准指时保留移动，正常松手后已经扣弹的飞镖仍能出手', () => {
    const { inp, show, emit, button, push, left, step, dart } = setup();
    const aim = button('special'), ammo = hero.dartAmmo;
    push(); emit('down', [aim]); step(16);
    expect(hero.aiming).toBe(true);
    emit('cancel', [], [left]); step(10);
    expect(inp.move.x).toBe(1);
    expect(inp.aimDrag.id).toBeNull();
    expect(hero.aiming).toBe(false);
    expect(hero.dartAmmo).toBe(ammo);
    expect(dart).not.toHaveBeenCalled();
    emit('down', [aim]); step(16);
    emit('up', [aim], [left]); step(1);
    expect(inp.move.x).toBe(1);
    expect(hero.dartAmmo).toBe(ammo - 1);
    show['cancelActiveInput'](); step(10);
    expect(dart).toHaveBeenCalledTimes(1);
  });
  it('第三指不抢摇杆或攻击，松开摇杆保留蓄力，暂停中取消能正常收回', () => {
    const { inp, hud, show, emit, button, push, left, step } = setup();
    const attack = button('attack'), other = point(3, 130, 260);
    push(); emit('down', [attack]); step(30);
    const owner = hud.btns.attack.pid;
    emit('down', [other]); emit('up', [other], [left, attack]);
    emit('down', [button('attack', 3)]); emit('cancel', [button('attack', 3)], [left, attack]); step(1);
    expect(inp.move.x).toBe(1);
    expect(hud.btns.attack.pid).toBe(owner);
    emit('up', [left], [attack]); step(1);
    expect(inp.move.x).toBe(0);
    expect(hero.st).toBe('charge');
    Object.assign(show, { pause: { on: true, pointer: vi.fn() } });
    emit('cancel', [attack]);
    expect(hud.btns.attack.pid).toBeNull();
    expect(hero.st).toBe('free');
  });
  it('暂停时松手，恢复不出刀，不扣气', () => {
    const { show, emit, button, step } = setup();
    const attack = button('attack'), qi = hero.qi;
    emit('down', [attack]); step(30);
    expect(hero.st).toBe('charge');
    Object.assign(show, { pauseHud: true, pause: { on: true, pointer: vi.fn() }, cards: { setHidden: vi.fn() } });
    emit('up', [attack], []);
    show['unpaused'](); step(1);
    expect(hero.st).toBe('free');
    expect(hero.qi).toBe(qi);
  });
  it('一指正常松开，另一指被漏报，只执行正常松开的动作', () => {
    const { emit, button, step, dart } = setup();
    const attack = button('attack'), aim = button('special', 7);
    emit('down', [attack, aim]); step(5);
    emit('up', [aim], []); step(8);
    expect(hero.st).toBe('free');
    expect(dart).toHaveBeenCalledTimes(1);
  });
  it('同帧取消不补按，同帧短点保留，复用触点先撤掉旧按键', () => {
    const { inp, emit, button, show } = setup();
    const dash = button('dash'), jump = button('jump');
    emit('down', [dash]); emit('cancel', [dash]); inp.frame(1 / 60);
    expect(inp.b.dash.pressed).toBe(false);
    emit('down', [dash]); emit('down', [jump]); emit('up', [jump], []); inp.frame(1 / 60);
    expect(inp.b.dash.pressed).toBe(false);
    expect(inp.b.jump.pressed).toBe(true);
    emit('down', [dash]); emit('up', [dash], []); show['cancelActiveInput'](); inp.frame(1 / 60);
    expect(inp.b.dash.pressed).toBe(false);
  });
  it('剧情动作划过一半后系统取消不确认，正常抬手仍可确认', () => {
    const finishAction = vi.fn();
    const dialogue: Dialogue = Object.assign(Object.create(Dialogue.prototype), {
      on: true, lines: [{ action: { swipe: 'right' } }], i: 0, L: { w: 844, h: 390 }, finishAction,
    });
    for (const event of ['cancel', 'up']) {
      dialogue.pointer('down', 200, 160);
      dialogue.pointer('move', 255, 160);
      dialogue.pointer(event, 255, 160);
      expect(finishAction).toHaveBeenCalledTimes(event === 'up' ? 1 : 0);
    }
  });
});
