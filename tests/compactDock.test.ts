import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActHud } from '../src/present/act/hud';
import { PAD } from '../src/present/act/pad';
import { UiLayer } from '../src/present/ui3d/layer';

const { device, uiMode } = PAD;
beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return { fillRect() {}, clearRect() {}, drawImage() {} }; }
  });
  PAD.uiMode = 'auto';
});
afterEach(() => {
  Object.assign(PAD, { device, uiMode });
  vi.unstubAllGlobals();
});

describe('不见刀与战斗区', () => {
  it.each([[828, 295], [568, 320], [844, 390]])('小窗口 %i × %i 满格后让出角色脚下，触区仍在屏内', (w, h) => {
    PAD.device = 'key';
    const layer = new UiLayer();
    layer.resize(w, h, 1);
    const hud = new ActHud(layer);
    hud.layout(w, h);
    hud.on = true;
    const { ult, special } = hud.btns;
    expect(hud.hitsControl(ult.x, ult.y)).toBe(false);
    hud.setUltReady(true);
    expect(ult.x - 0.72 * ult.size).toBeGreaterThan(special.x + special.size / 2);
    expect(ult.x + 0.72 * ult.size).toBeLessThan(w);
    expect(ult.y + 0.72 * ult.size).toBeLessThan(h);
    expect(hud.hitsControl(ult.x, ult.y)).toBe(true);
    expect(hud.hitsControl(w / 2, h * 0.62)).toBe(false);
  });

  it('手柄标准高度仍居中上浮，触摸模式仍在闪避键左侧', () => {
    PAD.device = 'pad';
    const layer = new UiLayer();
    layer.resize(1280, 720, 1);
    const hud = new ActHud(layer);
    hud.layout(1280, 720);
    const { ult, dash } = hud.btns;
    expect(ult.x).toBeCloseTo(640);
    expect(ult.y + ult.size).toBeLessThan(dash.y);
    PAD.device = 'touch';
    hud.layout(844, 390);
    expect(ult.x).toBeLessThan(dash.x);
    expect(ult.y).toBeLessThan(dash.y);
  });
});
