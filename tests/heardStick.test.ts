import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActShow } from '../src/present/act/show';
import { ActHud } from '../src/present/act/hud';
import { Input } from '../src/present/act/input';
import { PAD } from '../src/present/act/pad';
import { Tutorial } from '../src/present/act/tutorial';
import { UiLayer } from '../src/present/ui3d/layer';

const { uiMode, device } = PAD;
beforeEach(() => {
  // Only the raster backing of the pixel labels is absent in node. Use the real HUD meshes.
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return { fillRect() {}, clearRect() {}, drawImage() {} }; }
  });
  PAD.uiMode = 'auto';
  PAD.device = 'touch';
});
afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(PAD, { uiMode, device });
});

function setup() {
  const L = new UiLayer();
  L.resize(844, 390, 2);
  const hud = new ActHud(L), inp = new Input(), tut = new Tutorial(L);
  hud.layout(L.w, L.h);
  hud.on = false;
  tut.enabled = true;
  const heard = { walked: 0, t: 1, still: 1 };
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    L, hud, inp, tut, heard, heardWalk: true, phase: 'intro', pause: {}, timeline: {}, dialogue: {}, cards: {}, demo: {}, establishShot: {},
  });
  const step = () => {
    tut.post(show.hero, hud.btns, () => {});
    show['updatePlayHud'](1 / 60, []);
  };
  return { L, hud, inp, heard, show, tut, step, plate: tut['plate'] };
}

describe('序章听声 · 移动教学', () => {
  it('先出可用的摇杆，后出相邻提示，第一步收字，停步再提示', () => {
    const { hud, heard, step, plate, tut, show } = setup();
    const root = hud.stick.root;
    step();
    expect(root.visible).toBe(true);
    expect(plate.visible).toBe(false);
    expect(hud.flask.root.visible || Object.values(hud.btns).some(b => b.root.visible)).toBe(false);
    heard.t = heard.still = 5.2;
    step();
    expect(plate.visible && root.visible).toBe(true);
    expect(plate.position.x).toBeLessThan(0);
    expect(plate.position.y).toBeGreaterThan(root.position.y);
    heard.walked = 0.15; heard.still = 0;
    step();
    expect(plate.visible).toBe(false);
    expect(root.visible).toBe(true);
    heard.still = 4;
    step();
    expect(plate.visible).toBe(true);
    show['hideWorldPlates']();
    hud.update(0, show.inp, []);
    expect(plate.visible || root.visible).toBe(false);
    tut.enabled = false;
    step();
    expect(plate.visible).toBe(false);
    expect(root.visible).toBe(true);
    show['heardWalk'] = false;
    step();
    expect(root.visible).toBe(false);
  });

  it('屏幕右侧可起拖，第二根手指不抢杆，取消后回到左下', () => {
    const { L, hud, inp, step, show } = setup();
    const pointer = (type: string, id: number, x: number, y: number) => show['pointer'](type, id, x, y, true);
    pointer('down', 0, 650, 240);
    pointer('move', 0, 650, 190);
    pointer('down', 9, 100, 250);
    pointer('up', 9, 100, 250);
    inp.frame(1 / 60);
    step();
    expect(inp.move.y).toBeGreaterThan(0);
    expect(inp.stick.id).toBe(0);
    expect(hud.stick.root.position).toEqual(L.at(650, 240));
    pointer('cancel', 0, 650, 190);
    inp.frame(1 / 60);
    step();
    expect(inp.stick.id).toBeNull();
    expect(inp.move.y).toBe(0);
    expect(hud.stick.root.position).toEqual(L.at(hud.stickHome.x, hud.stickHome.y));
  });

  it('贴着边缘按下也能看见底座，原地按住不会误走', () => {
    vi.stubGlobal('__ubSafeTest', { left: 48, bottom: 12 });
    const { L, inp, hud, step, heard, plate } = setup();
    heard.t = heard.still = 5.5;
    inp.stickDown(7, 4, L.h - 2);
    step();
    inp.frame(1 / 60);
    const r = hud.stickSize / 2;
    expect(hud.stick.root.position.x).toBeGreaterThan(L.at(48 + r, 0).x);
    expect(hud.stick.root.position.y).toBeGreaterThan(L.at(0, L.h - 12 - r).y);
    expect(plate.visible).toBe(true);
    expect(Math.hypot(inp.move.x, inp.move.y)).toBe(0);
  });

  it('键鼠、手柄与自动演示不出虚拟杆，触摸提示始终配有摇杆', () => {
    const { hud, inp, step, show, heard, plate } = setup();
    heard.t = heard.still = 5;
    for (const dev of ['key', 'pad'] as const) {
      inp.lastDevice = dev;
      step();
      expect(hud.stick.root.visible).toBe(false);
      expect(plate.visible).toBe(true);
    }
    PAD.uiMode = 'desktop';
    inp.lastDevice = 'touch';
    step();
    expect(plate.visible && hud.stick.root.visible).toBe(true);
    show.botOn = true;
    step();
    expect(plate.visible || hud.stick.root.visible).toBe(false);
  });
});
