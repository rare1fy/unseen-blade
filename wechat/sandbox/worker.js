// A dedicated worker has neither window nor document. Keep each WeChat script's bindings
// local: the adapter's fetch and navigator are not web worker globals.
const env = {};
const errors = self.__simErrors = [];
const describe = e => String(e?.stack || e?.message || e);
self.addEventListener('error', e => errors.push(describe(e.error || e.message)));
self.addEventListener('unhandledrejection', e => errors.push(describe(e.reason)));
self.onmessage = async ({ data: m }) => {
  try {
    if (m.boot) return await boot(m.boot);
    if (m.touch) touch(m.touch);
    if (m.snapshot) {
      const blob = await env.canvas.convertToBlob({ type: 'image/png' });
      return self.postMessage({ id: m.id, blob });
    }
    const value = m.eval ? await (0, eval)(m.eval) : true;
    self.postMessage({ id: m.id, value: JSON.parse(JSON.stringify(value ?? null)) });
  } catch (e) {
    const err = describe(e);
    self.postMessage(m.boot ? { booted: false, err, before: env.before } : { id: m.id, err });
  }
};

async function boot(o) {
  const before = env.before = { document: typeof document, window: typeof window, HTMLElement: typeof HTMLElement,
    CSSStyleDeclaration: typeof CSSStyleDeclaration, getComputedStyle: typeof getComputedStyle, Image: typeof Image };
  const W = o.w, H = o.h, dpr = o.dpr || 1, base = new URL(o.base);
  const touchCb = env.touchCb = { start: [], move: [], end: [], cancel: [] };
  const calls = { createCanvas: 0, createImage: 0, readFileSync: 0, readFile: 0, loadSubpackage: 0 };
  const store = new Map();
  const local = name => {
    const url = new URL(name, base);
    if (url.origin !== self.location.origin || !url.pathname.startsWith(base.pathname)) throw Error('Not a package asset');
    return url;
  };
  async function asset(name) {
    const r = await fetch(local(name));
    if (!r.ok) throw Error('Package asset ' + name + ': HTTP ' + r.status);
    return r;
  }
  async function run(name) {
    const code = await (await asset(name)).text();
    new Function(code + '\n//# sourceURL=' + local(name).href)();
  }
  const manifest = await (await asset('game.json')).json();
  const roots = new Map((manifest.subpackages || manifest.subPackages || []).map(p => [p.name, p.root]));
  const loading = new Map(), loaded = self.__simSubs = Object.create(null);
  const files = {
    readFileSync(name, encoding) {
      calls.readFileSync++;
      const x = new XMLHttpRequest();
      x.open('GET', local(name), false);
      x.responseType = 'arraybuffer';
      x.send();
      if (x.status !== 200) throw Error('readFileSync ' + name + ': HTTP ' + x.status);
      return encoding ? new TextDecoder(encoding).decode(x.response) : x.response;
    },
    readFile(opts) {
      calls.readFile++;
      asset(opts.filePath).then(r => opts.encoding ? r.text() : r.arrayBuffer())
        .then(data => opts.success?.({ data }), e => opts.fail?.({ errMsg: describe(e) }))
        .finally(() => opts.complete?.());
    },
  };
  // Use a canvas as the simulated wx image. WebGL ignores UNPACK_FLIP_Y_WEBGL
  // on ImageBitmap, so passing one directly inverts the dialogue portraits.
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const fn of ['texImage2D', 'texSubImage2D']) {
      const orig = C.prototype[fn];
      C.prototype[fn] = function (...a) { return orig.apply(this, a.map(x => x?.__wxSurface || x)); };
    }
  }
  const api = {
    createCanvas() {
      calls.createCanvas++;
      if (!env.canvas) return env.canvas = new OffscreenCanvas(Math.round(W * dpr), Math.round(H * dpr));
      return new OffscreenCanvas(1, 1);
    },
    getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, screenWidth: W, screenHeight: H, pixelRatio: dpr, platform: 'devtools', system: 'sandbox', statusBarHeight: o.safeTop || 0,
      safeArea: { left: 0, right: W, top: o.safeTop || 0, bottom: H - (o.safeBottom || 0), width: W, height: H - (o.safeTop || 0) - (o.safeBottom || 0) } }),
    onTouchStart: f => touchCb.start.push(f), onTouchMove: f => touchCb.move.push(f), onTouchEnd: f => touchCb.end.push(f), onTouchCancel: f => touchCb.cancel.push(f),
    onWindowResize() {}, getLaunchOptionsSync: () => ({ query: o.query || {} }),
    createImage() {
      calls.createImage++;
      return {
        width: 0, height: 0, onload: null, onerror: null,
        get src() { return this._src; },
        set src(value) {
          this._src = value;
          asset(value).then(r => r.blob()).then(blob => createImageBitmap(blob)).then(bitmap => {
            const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
            try {
              surface.getContext('2d').drawImage(bitmap, 0, 0);
            } finally { bitmap.close(); }
            this.__wxSurface = surface;
            this.width = surface.width;
            this.height = surface.height;
            this.onload?.();
          }, e => this.onerror?.({ errMsg: describe(e) }));
        },
      };
    },
    getFileSystemManager: () => files,
    loadSubpackage(opts) {
      calls.loadSubpackage++;
      const name = opts.name;
      if (!loading.has(name)) {
        const root = roots.get(name);
        const job = root ? run(root.replace(/\/?$/, '/') + 'game.js') : Promise.reject(Error('Unknown subpackage ' + name));
        loading.set(name, job.then(() => { loaded[name] = Math.round(performance.now()); }));
      }
      const listeners = new Set();
      loading.get(name).then(() => {
        for (const cb of listeners) cb({ progress: 100 });
        opts.success?.({ errMsg: 'loadSubpackage:ok' });
      }, e => {
        loading.delete(name);
        const errMsg = 'loadSubpackage:fail ' + name + ' ' + describe(e);
        errors.push(errMsg);
        opts.fail?.({ errMsg });
      }).finally(() => opts.complete?.());
      return { onProgressUpdate: cb => listeners.add(cb), offProgressUpdate: cb => listeners.delete(cb) };
    },
    request(opts) {
      asset(opts.url).then(r => r.text()).then(data => opts.success?.({ data, statusCode: 200 }), e => opts.fail?.({ errMsg: describe(e) }));
    },
    getStorageSync: k => store.get(k) ?? '', setStorageSync: (k,v) => store.set(k,v), removeStorageSync: k => store.delete(k),
    loadFont: () => null, vibrateShort() {}, onHide() {}, onShow() {},
    createInnerAudioContext: () => ({ play() {}, stop() {}, pause() {}, destroy() {} }),
  };
  self.GameGlobal = self;
  self[o.api || 'wx'] = api;
  self.__PXUI_TEST = { fixedTime: o.fixedTime, preserve: true };
  const started = performance.now();
  await run(o.gameJs);
  while (true) {
    if (self.__bootError || errors.length) throw Error(self.__bootError || errors[0]);
    const dh = self.__dh;
    if ((self.__dhready ?? self.__booted) && dh && (!dh.frames || dh.frames() > 0)) break;
    if (performance.now() - started > o.timeout) throw Error('Game did not reach __dhready. Loaded: ' + Object.keys(loaded));
    await new Promise(r => setTimeout(r, 50));
  }
  self.postMessage({ booted: true, before, calls, loaded, readyMs: Math.round(performance.now() - started),
    after: { document: typeof document, fakeDocument: !!(self.document && !self.document.querySelector) } });
}

function touch(t) {
  const point = { identifier: 1, clientX: t.x, clientY: t.y };
  const ev = { touches: t.type === 'end' || t.type === 'cancel' ? [] : [point], changedTouches: [point], timeStamp: Date.now() };
  for (const f of env.touchCb[t.type] || []) f(ev);
}
