// Unseen Blade (不见刀) Steam Desktop Shell (Electron Main Process)
// Serves bundled `app/` (or `../dist-steam/` in local runs) over custom `ub://app/` scheme,
// initializes optional `steamworks.js` (with clean local-disk Cloud fallback when running offline),
// exposes IPC for Achievements, Cloud Save, Rich Presence, Display Mode, Overlay auto-pause, and safe Quit.
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, protocol, screen, shell } = require('electron');

// Local crash & error log writer (zero external telemetry; written strictly under userData/logs)
const LOG_MAX_BYTES = 512 * 1024;
const LOG_RECENT_MAX = 40;
const recentLogEntries = [];
let logBurstWindowStart = 0;
let logBurstCount = 0;

function getLogDir() {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getLogFilePath() {
  return path.join(getLogDir(), 'unseen-blade.log');
}

function writeLocalLog(level, source, message, detail = '') {
  try {
    const now = Date.now();
    if (now - logBurstWindowStart > 60_000) {
      logBurstWindowStart = now;
      logBurstCount = 0;
    }
    logBurstCount++;
    if (logBurstCount > 80) return;

    const ver = typeof app.getVersion === 'function' ? app.getVersion() : '0.0.0';
    const stamp = new Date(now).toISOString();
    const cleanMsg = String(message || '').replace(/\r?\n/g, ' ').slice(0, 1200);
    const cleanDetail = detail ? `\n${String(detail).slice(0, 4000)}` : '';
    const line = `[${stamp}] [v${ver}] [${level}] [${source}] ${cleanMsg}${cleanDetail}\n`;

    recentLogEntries.push(line.trim());
    if (recentLogEntries.length > LOG_RECENT_MAX) recentLogEntries.shift();

    const filePath = getLogFilePath();
    try {
      const st = fs.statSync(filePath);
      if (st.size >= LOG_MAX_BYTES) {
        const prev = path.join(getLogDir(), 'unseen-blade.prev.log');
        try { fs.unlinkSync(prev); } catch { /* none */ }
        fs.renameSync(filePath, prev);
      }
    } catch { /* first write */ }
    fs.appendFileSync(filePath, line, 'utf8');
  } catch { /* never crash while logging */ }
}

process.on('uncaughtException', (err) => {
  writeLocalLog('FATAL', 'main:uncaughtException', err?.message || String(err), err?.stack || '');
});
process.on('unhandledRejection', (reason) => {
  const msg = reason && typeof reason === 'object' && 'message' in reason ? reason.message : String(reason);
  const stack = reason && typeof reason === 'object' && 'stack' in reason ? reason.stack : '';
  writeLocalLog('ERROR', 'main:unhandledRejection', msg, stack);
});

// Set this to your official Steam AppID once Steamworks approves your app (0 = dev / steam_appid.txt mode).
const PRODUCTION_APP_ID = 0;

// Optional steamworks.js handle (loaded early so Overlay GPU switches are registered BEFORE app.whenReady()).
let steamworksMod = null;
try {
  steamworksMod = require('steamworks.js');
} catch {
  steamworksMod = null;
}

// Native desktop GPU & smooth high-refresh-rate VSync flags (never disable VSync — avoids tearing & coil whine!)
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('use-angle', 'd3d11');
}
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
// Allow instant WebAudio playback without waiting for a first click on Steam desktop
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// CRITICAL: steamworks.electronEnableSteamOverlay() appends `in-process-gpu` & `disable-direct-composition`,
// which Chromium ONLY honors if registered BEFORE app.whenReady()!
if (steamworksMod && typeof steamworksMod.electronEnableSteamOverlay === 'function' && process.env.UB_NO_OVERLAY !== '1') {
  try {
    steamworksMod.electronEnableSteamOverlay();
  } catch (err) {
    console.warn('[steam] electronEnableSteamOverlay skipped:', err?.message ?? err);
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ub',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function resolveAppDir() {
  const packed = path.join(__dirname, 'app');
  if (fs.existsSync(path.join(packed, 'index.html'))) return packed;
  const sibling = path.resolve(__dirname, '..', 'dist-steam');
  if (fs.existsSync(path.join(sibling, 'index.html'))) return sibling;
  return packed;
}

// Optional Steamworks SDK initialization (graceful local fallback if Steam client / steam_appid.txt is absent)
let steamClient = null;
let steamAppId = 0;
let steamLanguage = '';
const richPresenceKeys = new Set(['steam_display', 'status']);

function initSteamworks() {
  if (!steamworksMod) {
    console.log('[steam] Running in offline desktop mode (steamworks.js not installed).');
    return true;
  }
  try {
    const appIdEnv = Number(process.env.STEAM_APP_ID || 0);
    const hasDevAppIdTxt = fs.existsSync(path.join(__dirname, 'steam_appid.txt'))
      || fs.existsSync(path.join(process.cwd(), 'steam_appid.txt'));
    const targetAppId = appIdEnv > 0 ? appIdEnv : PRODUCTION_APP_ID;

    // In production Steam builds (PRODUCTION_APP_ID > 0, no dev URL / steam_appid.txt), ensure launched through Steam
    if (PRODUCTION_APP_ID > 0 && !process.env.UB_STEAM_DEV_URL && !hasDevAppIdTxt
      && typeof steamworksMod.restartAppIfNecessary === 'function') {
      if (steamworksMod.restartAppIfNecessary(PRODUCTION_APP_ID)) {
        console.log('[steam] Relaunching through Steam client...');
        app.quit();
        return false;
      }
    }

    steamClient = targetAppId > 0 ? steamworksMod.init(targetAppId) : steamworksMod.init();
    steamAppId = targetAppId || Number(steamClient?.utils?.getAppId?.() ?? 0);
    steamLanguage = String(steamClient?.apps?.currentGameLanguage?.() || '');
    console.log(
      '[steam] Steamworks initialized:',
      steamClient.localplayer?.getName?.() ?? 'ok',
      'appId:', steamAppId,
      'lang:', steamLanguage || '(default)',
    );
  } catch (err) {
    steamClient = null;
    steamAppId = 0;
    steamLanguage = '';
    console.log('[steam] Running in offline desktop mode (Steamworks unavailable):', err?.message ?? err);
  }
  return true;
}

function localCloudPath(file) {
  const safe = path.basename(String(file || 'save.json')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = path.join(app.getPath('userData'), 'steam-cloud');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, safe);
}

let mainWin = null;
let currentDisplayMode = 'windowed';
let isQuitting = false;

function videoPrefPath() {
  return path.join(app.getPath('userData'), 'video.json');
}
function loadSavedDisplayMode() {
  try {
    const raw = JSON.parse(fs.readFileSync(videoPrefPath(), 'utf8'));
    if (raw?.displayMode === 'borderless' || raw?.displayMode === 'fullscreen' || raw?.displayMode === 'windowed') {
      return raw.displayMode;
    }
  } catch { /* first launch */ }
  return 'windowed';
}
function saveDisplayMode(mode) {
  try { fs.writeFileSync(videoPrefPath(), JSON.stringify({ displayMode: mode }), 'utf8'); } catch { /* ignore */ }
}

function applyDisplayMode(win, mode) {
  if (!win || win.isDestroyed()) return;
  currentDisplayMode = mode;
  saveDisplayMode(mode);
  if (mode === 'fullscreen' || mode === 'borderless') {
    win.setFullScreenable(true);
    win.setFullScreen(true);
  } else {
    if (win.isFullScreen()) win.setFullScreen(false);
    win.setResizable(true);
    const disp = screen.getDisplayNearestPoint(win.getBounds());
    const w = Math.min(1600, Math.round(disp.workAreaSize.width * 0.85));
    const h = Math.min(900, Math.round(disp.workAreaSize.height * 0.85));
    win.setContentSize(w, h, false);
    win.center();
  }
}

function resolveWindowIcon() {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const baseDir = __dirname.replace(/app\.asar([\\/]|$)/, 'app.asar.unpacked$1');
  const candidate = path.join(baseDir, 'build', name);
  if (fs.existsSync(candidate)) return candidate;
  const fallback = path.join(__dirname, 'build', name);
  return fs.existsSync(fallback) ? fallback : undefined;
}

function createWindow() {
  const disp = screen.getPrimaryDisplay();
  currentDisplayMode = loadSavedDisplayMode();
  const startFull = currentDisplayMode === 'borderless' || currentDisplayMode === 'fullscreen';
  const win = new BrowserWindow({
    title: '不见刀 · Unseen Blade',
    icon: resolveWindowIcon(),
    width: Math.min(1600, Math.round(disp.workAreaSize.width * 0.85)),
    height: Math.min(900, Math.round(disp.workAreaSize.height * 0.85)),
    backgroundColor: '#07080d',
    autoHideMenuBar: true,
    useContentSize: true,
    frame: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  mainWin = win;

  // Classic PC shortcuts: Alt+Enter or F11 toggles borderless fullscreen <-> windowed anytime
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      event.preventDefault();
      applyDisplayMode(win, win.isFullScreen() ? 'windowed' : 'borderless');
    }
  });

  win.webContents.on('did-finish-load', () => {
    console.log('[steam] Renderer loaded cleanly:', win.webContents.getURL(), 'visible:', win.isVisible());
    if (startFull) win.setFullScreen(true);
    win.show();
    win.restore();
    win.moveTop();
    win.focus();
  });
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[steam] Renderer failed to load:', code, desc, url);
    writeLocalLog('ERROR', 'renderer:did-fail-load', `code=${code} desc=${desc} url=${url}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    const info = `reason=${details?.reason ?? 'unknown'} exitCode=${details?.exitCode ?? 'n/a'}`;
    console.error('[steam] Renderer process gone:', info);
    writeLocalLog('FATAL', 'renderer:render-process-gone', info, recentLogEntries.slice(-8).join('\n'));
  });
  win.on('unresponsive', () => {
    console.error('[steam] Main window unresponsive');
    writeLocalLog('WARN', 'window:unresponsive', 'Renderer window stopped responding');
  });
  win.on('responsive', () => {
    writeLocalLog('INFO', 'window:responsive', 'Renderer window resumed responding');
  });
  win.webContents.on('console-message', (ev) => {
    if (ev && (ev.level === 'warning' || ev.level === 'error')) {
      console.error(`[renderer:${ev.level}] ${ev.message} (${ev.sourceId}:${ev.lineNumber})`);
      if (ev.level === 'error') {
        writeLocalLog('ERROR', 'renderer:console', `${ev.message} (${ev.sourceId}:${ev.lineNumber})`);
      }
    }
  });

  // Auto-pause when the window loses focus (Alt+Tab / clicking another screen / external overlay)
  win.on('blur', () => {
    if (!win.isDestroyed()) win.webContents.send('ub:steam:overlay', true);
  });
  win.on('focus', () => {
    if (!win.isDestroyed()) win.webContents.send('ub:steam:overlay', false);
  });

  win.on('close', (e) => {
    if (isQuitting) return;
    e.preventDefault();
    isQuitting = true;
    try { win.webContents.send('ub:app:beforeQuit'); } catch { /* closing */ }
    setTimeout(() => {
      if (!win.isDestroyed()) win.destroy();
      app.quit();
    }, 350);
  });

  const devUrl = process.env.UB_STEAM_DEV_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadURL('ub://app/index.html');
  }
}

app.whenReady().then(() => {
  const appDir = resolveAppDir();
  protocol.handle('ub', async (request) => {
    const u = new URL(request.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
    const target = path.resolve(appDir, rel);
    if (!target.startsWith(appDir)) {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const ext = path.extname(target).toLowerCase();
      const data = await fs.promises.readFile(target);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });

  if (!initSteamworks()) return;
  writeLocalLog(
    'INFO',
    'main:boot',
    `platform=${process.platform}/${process.arch} electron=${process.versions.electron} steamReady=${!!steamClient} appId=${steamAppId} lang=${steamLanguage || 'default'}`,
  );

  // Bind Steam Overlay auto-pause notification when supported by the installed steamworks.js version
  try {
    if (steamClient?.callback?.register && steamClient?.callback?.SteamCallback?.GameOverlayActivated) {
      steamClient.callback.register(steamClient.callback.SteamCallback.GameOverlayActivated, (ev) => {
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('ub:steam:overlay', !!ev?.active);
        }
      });
    }
  } catch { /* optional */ }

  ipcMain.on('ub:steam:meta', (ev) => {
    ev.returnValue = {
      isElectron: true,
      steamReady: !!steamClient,
      appId: steamAppId,
      language: steamLanguage,
    };
  });
  ipcMain.handle('ub:steam:unlockAchievement', (_e, id) => {
    try {
      if (steamClient?.achievement?.activate) return !!steamClient.achievement.activate(String(id));
    } catch { /* offline */ }
    return false;
  });
  ipcMain.on('ub:steam:setRichPresence', (_e, key, value) => {
    try {
      const k = String(key);
      richPresenceKeys.add(k);
      steamClient?.localplayer?.setRichPresence?.(k, value == null ? null : String(value));
    } catch { /* offline */ }
  });
  ipcMain.on('ub:steam:clearRichPresence', () => {
    try {
      if (typeof steamClient?.localplayer?.clearRichPresence === 'function') {
        steamClient.localplayer.clearRichPresence();
      } else if (typeof steamClient?.localplayer?.setRichPresence === 'function') {
        for (const k of richPresenceKeys) steamClient.localplayer.setRichPresence(k, null);
      }
    } catch { /* offline */ }
  });
  ipcMain.handle('ub:steam:cloudRead', (_e, file) => {
    try {
      if (steamClient?.cloud?.isEnabledForApp?.() && steamClient.cloud.fileExists(String(file))) {
        return steamClient.cloud.readFile(String(file));
      }
    } catch { /* fallback to local */ }
    try {
      const p = localCloudPath(file);
      return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    } catch { return null; }
  });
  ipcMain.handle('ub:steam:cloudWrite', (_e, file, data) => {
    let ok = false;
    try {
      if (steamClient?.cloud?.isEnabledForApp?.()) {
        ok = !!steamClient.cloud.writeFile(String(file), String(data));
      }
    } catch { /* fallback to local */ }
    try {
      fs.writeFileSync(localCloudPath(file), String(data), 'utf8');
      return true;
    } catch { return ok; }
  });
  ipcMain.handle('ub:steam:cloudDelete', (_e, file) => {
    try { steamClient?.cloud?.deleteFile?.(String(file)); } catch { /* ignore */ }
    try {
      const p = localCloudPath(file);
      if (fs.existsSync(p)) fs.unlinkSync(p);
      return true;
    } catch { return false; }
  });
  ipcMain.handle('ub:window:getDisplayMode', () => currentDisplayMode);
  ipcMain.handle('ub:window:setDisplayMode', (_e, mode) => {
    if (mode === 'borderless' || mode === 'fullscreen' || mode === 'windowed') {
      applyDisplayMode(mainWin, mode);
    }
    return currentDisplayMode;
  });
  ipcMain.on('ub:log:error', (_e, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const kind = String(payload.kind || 'error');
    const loc = payload.source ? ` (${payload.source}:${payload.line ?? 0}:${payload.col ?? 0})` : '';
    const build = payload.build ? ` [build ${payload.build}]` : '';
    writeLocalLog('ERROR', `renderer:${kind}`, `${payload.message || 'Unknown error'}${loc}${build}`, payload.stack || '');
  });
  ipcMain.handle('ub:log:openDir', async () => {
    try {
      const dir = getLogDir();
      if (!fs.existsSync(getLogFilePath())) {
        writeLocalLog('INFO', 'main:logDir', 'Opened local diagnostics log folder');
      }
      const errMsg = await shell.openPath(dir);
      return !errMsg;
    } catch {
      return false;
    }
  });
  ipcMain.on('ub:app:quit', () => {
    if (isQuitting) return;
    isQuitting = true;
    // Brief grace window so localStorage & any just-dispatched cloudWrite IPC settle cleanly
    setTimeout(() => {
      if (mainWin && !mainWin.isDestroyed()) mainWin.destroy();
      app.quit();
    }, 120);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
