// Preload bridge exposing window.__ubSteam safely via contextBridge (matches src/types/globals.d.ts SteamBridgeApi).
const { contextBridge, ipcRenderer } = require('electron');

const meta = ipcRenderer.sendSync('ub:steam:meta') || { isElectron: true, steamReady: false, appId: 0, language: '' };

contextBridge.exposeInMainWorld('__ubSteam', {
  isElectron: !!meta.isElectron,
  steamReady: !!meta.steamReady,
  appId: Number(meta.appId) || 0,
  language: typeof meta.language === 'string' ? meta.language : '',
  unlockAchievement: (id) => ipcRenderer.invoke('ub:steam:unlockAchievement', id),
  setRichPresence: (key, value) => ipcRenderer.send('ub:steam:setRichPresence', key, value),
  clearRichPresence: () => ipcRenderer.send('ub:steam:clearRichPresence'),
  cloudRead: (file) => ipcRenderer.invoke('ub:steam:cloudRead', file),
  cloudWrite: (file, data) => ipcRenderer.invoke('ub:steam:cloudWrite', file, data),
  cloudDelete: (file) => ipcRenderer.invoke('ub:steam:cloudDelete', file),
  getDisplayMode: () => ipcRenderer.invoke('ub:window:getDisplayMode'),
  setDisplayMode: (mode) => ipcRenderer.invoke('ub:window:setDisplayMode', mode),
  reportError: (payload) => ipcRenderer.send('ub:log:error', payload),
  openLogDir: () => ipcRenderer.invoke('ub:log:openDir'),
  quit: () => ipcRenderer.send('ub:app:quit'),
  onOverlay: (cb) => {
    const handler = (_event, active) => { try { cb(!!active); } catch { /* isolate */ } };
    ipcRenderer.on('ub:steam:overlay', handler);
    return () => ipcRenderer.removeListener('ub:steam:overlay', handler);
  },
  onBeforeQuit: (cb) => {
    const handler = () => { try { cb(); } catch { /* isolate */ } };
    ipcRenderer.on('ub:app:beforeQuit', handler);
    return () => ipcRenderer.removeListener('ub:app:beforeQuit', handler);
  },
});
