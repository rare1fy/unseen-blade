// No-DOM sandbox: a dedicated Web Worker has no document, no window, no DOM and no CSS. A fake `wx` (or `tt`) gives the
// built mini-game what the real WeChat/Douyin runtime gives: the screen canvas (OffscreenCanvas + WebGL), system info,
// touch callbacks, createImage, a package file system (sync XHR), storage and audio stubs. Then game.js is loaded as-is.
const env = {};
self.onmessage = async e => {
  const m = e.data;
  if (m.boot) boot(m.boot);
  else if (m.touch) touch({ ...m.touch, id: m.id });
  else if (m.eval) { let v, err = null; try { v = await (0, eval)(m.eval); v = JSON.parse(JSON.stringify(v ?? null)); } catch (x) { err = String(x && x.stack || x); } self.postMessage({ id: m.id, value: v, err }); }
  else if (m.snapshot) { const bmp = env.canvas.transferToImageBitmap ? null : null; const c = env.canvas; const blob = await c.convertToBlob({ type: 'image/png' }); self.postMessage({ id: m.id, blob }); }
};
function boot(o) {
  env.before = { document: typeof document, window: typeof window, HTMLElement: typeof HTMLElement, CSSStyleDeclaration: typeof CSSStyleDeclaration, getComputedStyle: typeof getComputedStyle, Image: typeof Image };
  const W = o.w, H = o.h, dpr = o.dpr || 1, base = o.base; const touchCb = { start: [], move: [], end: [], cancel: [] }; env.touchCb = touchCb;
  // three/pxui pass wx images straight to texImage2D (as on the real runtime): unwrap our stand-in objects for the browser's WebGL
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) { if (!C) continue; for (const fn of ['texImage2D', 'texSubImage2D']) { const orig = C.prototype[fn]; C.prototype[fn] = function (...a) { return orig.apply(this, a.map(x => x && x.__bitmap ? x.__bitmap : x)); }; } }
  let first = null; const calls = env.calls = { createCanvas: 0, createImage: 0, readFileSync: 0, documentUse: 0 };
  const api = {
    createCanvas() { calls.createCanvas++; if (!first) { first = new OffscreenCanvas(Math.round(W * dpr), Math.round(H * dpr)); env.canvas = first; return first; } return new OffscreenCanvas(1, 1); },
    getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, screenWidth: W, screenHeight: H, pixelRatio: dpr, platform: 'devtools', system: 'sandbox', statusBarHeight: o.safeTop || 0,
      safeArea: { left: 0, right: W, top: o.safeTop || 0, bottom: H - (o.safeBottom || 0), width: W, height: H - (o.safeTop || 0) - (o.safeBottom || 0) } }),
    onTouchStart: f => touchCb.start.push(f), onTouchMove: f => touchCb.move.push(f), onTouchEnd: f => touchCb.end.push(f), onTouchCancel: f => touchCb.cancel.push(f),
    onWindowResize() {}, getLaunchOptionsSync: () => ({ query: o.query || {} }),
    createImage() { calls.createImage++; const im = { width: 0, height: 0, onload: null, onerror: null, _src: '' };
      Object.defineProperty(im, 'src', { get() { return this._src; }, set(v) { this._src = v; fetch(new URL(v, base)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => createImageBitmap(b)).then(bmp => { im.__bitmap = bmp; im.width = bmp.width; im.height = bmp.height; im.onload && im.onload(); }).catch(err => im.onerror && im.onerror({ errMsg: String(err) })); } });
      return im; },
    getFileSystemManager: () => ({ readFileSync(p, enc) { calls.readFileSync++; const x = new XMLHttpRequest(); x.open('GET', new URL(p, base), false); x.send(); if (x.status !== 200) throw new Error('readFileSync ' + p + ' ' + x.status); return x.responseText; } }),
    request(o2) { fetch(new URL(o2.url, base)).then(r => r.text()).then(t => o2.success && o2.success({ data: t, statusCode: 200 })).catch(e2 => o2.fail && o2.fail(e2)); },
    getStorageSync: k => env.store?.[k] ?? '', setStorageSync: (k, v) => { (env.store ||= {})[k] = v; },
    createInnerAudioContext: () => ({ play() {}, stop() {}, pause() {}, destroy() {} }),
  };
  self.GameGlobal = self; self[o.api || 'wx'] = api;
  self.__PXUI_TEST = { fixedTime: o.fixedTime, preserve: true };
  try { importScripts(o.gameJs); } catch (err) { self.postMessage({ booted: false, err: String(err && err.stack || err), before: env.before }); return; }
  const t0 = Date.now(); (function wait() { if (self.__booted) return self.postMessage({ booted: true, before: env.before, after: { document: typeof document, fakeDocument: !!(self.document && !self.document.querySelector) }, calls });
    if (self.__bootError || Date.now() - t0 > 15000) return self.postMessage({ booted: false, err: self.__bootError || 'timeout', before: env.before }); setTimeout(wait, 50); })();
}
function touch(t) { const ev = { touches: t.type === 'end' ? [] : [{ identifier: 1, clientX: t.x, clientY: t.y }], changedTouches: [{ identifier: 1, clientX: t.x, clientY: t.y }], timeStamp: Date.now() };
  for (const f of env.touchCb[t.type] || []) f(ev); self.postMessage({ id: t.id, ok: true }); }
