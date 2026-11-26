// 预加载脚本：向渲染进程安全暴露有限的 API
const { contextBridge, ipcRenderer } = require('electron');

window.addEventListener('error', e => { try { ipcRenderer.invoke('log:error', (e.error && e.error.stack) || e.message); } catch (_) {} });
window.addEventListener('unhandledrejection', e => { try { ipcRenderer.invoke('log:error', 'Promise: ' + ((e.reason && e.reason.stack) || e.reason)); } catch (_) {} });

contextBridge.exposeInMainWorld('native', {
  logError: msg => ipcRenderer.invoke('log:error', msg),
  logInfo: msg => ipcRenderer.invoke('log:info', msg),
  logPath: () => ipcRenderer.invoke('app:log-path'),
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: s => ipcRenderer.invoke('settings:set', s),
  setTheme: m => ipcRenderer.invoke('theme:set', m),
  launchFile: () => ipcRenderer.invoke('app:launch-file'),
  saveFile: opts => ipcRenderer.invoke('file:save', opts),
  saveMany: opts => ipcRenderer.invoke('file:save-many', opts),
  openFile: opts => ipcRenderer.invoke('file:open', opts),
  readPath: p => ipcRenderer.invoke('file:read-path', p),
  openExternal: url => ipcRenderer.invoke('shell:open', url),
  showInFolder: p => ipcRenderer.invoke('shell:show', p),
  aiChat: req => ipcRenderer.invoke('ai:chat', req),
  aiAbort: id => ipcRenderer.invoke('ai:abort', id),
  onAiChunk: cb => {
    const h = (_e, id, text) => cb(id, text);
    ipcRenderer.on('ai:chunk', h);
    return () => ipcRenderer.removeListener('ai:chunk', h);
  },
  onAiThink: cb => {
    const h = (_e, id, text) => cb(id, text);
    ipcRenderer.on('ai:think', h);
    return () => ipcRenderer.removeListener('ai:think', h);
  },
  onAiReset: cb => {
    const h = (_e, id) => cb(id);
    ipcRenderer.on('ai:reset', h);
    return () => ipcRenderer.removeListener('ai:reset', h);
  },
  libList: kind => ipcRenderer.invoke('lib:list', kind),
  libSave: (kind, id, meta, data) => ipcRenderer.invoke('lib:save', { kind, id, meta, data }),
  libSaveSync: (kind, id, meta, data) => ipcRenderer.sendSync('lib:save-sync', { kind, id, meta, data }),
  libLoad: (kind, id) => ipcRenderer.invoke('lib:load', { kind, id }),
  libDelete: (kind, id) => ipcRenderer.invoke('lib:delete', { kind, id }),
  libOpenDir: kind => ipcRenderer.invoke('lib:open-dir', kind),
  storageGet: () => ipcRenderer.invoke('storage:get'),
  storageChoose: () => ipcRenderer.invoke('storage:choose'),
  storageSet: (dir, move) => ipcRenderer.invoke('storage:set', { dir, move }),
  storageOpen: () => ipcRenderer.invoke('storage:open'),
  onOpenProjectPath: cb => ipcRenderer.on('open-project-path', (_e, p) => cb(p)),
  samplesEnsure: req => ipcRenderer.invoke('samples:ensure', req),
  samplesStatus: rels => ipcRenderer.invoke('samples:status', rels),
  samplesRead: rel => ipcRenderer.invoke('samples:read', rel),
  samplesCacheInfo: () => ipcRenderer.invoke('samples:cache-info'),
  samplesClear: () => ipcRenderer.invoke('samples:clear'),
  samplesOpenDir: () => ipcRenderer.invoke('samples:open-dir'),
  onSamplesProgress: cb => ipcRenderer.on('samples:progress', (_e, key, done, total, bytes) => cb(key, done, total, bytes))
});
