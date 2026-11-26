// Harmonia · AI 音乐写谱创作工作室 —— Electron 主进程
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, nativeTheme, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
let mainWindow = null;

// ---------------------------------------------------------------- 错误日志（%APPDATA%\Harmonia\harmonia.log）
const logFile = () => { try { return path.join(app.getPath('userData'), 'harmonia.log'); } catch (_) { return path.join(require('os').tmpdir(), 'harmonia.log'); } };
function log(...args) {
  const line = `[${new Date().toISOString()}] ` + args.map(a => (a && a.stack) ? a.stack : (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') + '\n';
  try { process.stdout.write(line); } catch (_) {}
  try {
    const f = logFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f) && fs.statSync(f).size > 2 * 1024 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, line, 'utf8');
  } catch (_) {}
}
let errorShown = false;
function fatal(title, err) {
  log(title, err);
  if (errorShown) return;
  errorShown = true;
  try { dialog.showErrorBox('Harmonia 出错了', `${title}\n\n${(err && err.stack) || err}\n\n日志文件：${logFile()}`); } catch (_) {}
}
process.on('uncaughtException', e => fatal('主进程异常', e));
process.on('unhandledRejection', e => log('未处理的 Promise 异常', e));

// 安全模式：带 --safe-mode 启动，或上次 GPU 进程崩溃后自动关闭硬件加速
const gpuFlag = () => path.join(app.getPath('userData'), 'gpu-crashed.flag');
let safeMode = process.argv.includes('--safe-mode') || process.env.HARMONIA_SAFE === '1';
try { if (fs.existsSync(gpuFlag())) safeMode = true; } catch (_) {}
if (safeMode) { app.disableHardwareAcceleration(); }
log('========== 启动 ==========', { build: '1.0.7-20261126', version: app.getVersion(), appPath: __dirname, electron: process.versions.electron, platform: process.platform, release: require('os').release(), safeMode, argv: process.argv.slice(1) });
const aiControllers = new Map();
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

// ---------------------------------------------------------------- 设置存储（API Key 使用系统级加密）
function readSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    if (raw.apiKeyEnc && safeStorage.isEncryptionAvailable()) {
      try { raw.apiKey = safeStorage.decryptString(Buffer.from(raw.apiKeyEnc, 'base64')); } catch (_) { raw.apiKey = ''; }
    }
    delete raw.apiKeyEnc;
    return raw;
  } catch (_) {
    return {};
  }
}
function writeSettings(s) {
  const copy = { ...s };
  if (copy.apiKey && safeStorage.isEncryptionAvailable()) {
    copy.apiKeyEnc = safeStorage.encryptString(copy.apiKey).toString('base64');
    delete copy.apiKey;
  }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(copy, null, 2), 'utf8');
}

// ---------------------------------------------------------------- 窗口
function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function createWindow() {
  nativeTheme.themeSource = 'dark';
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#161618',
    title: 'Harmonia',
    icon: path.join(__dirname, 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e8e8ef', height: 44 },
    trafficLightPosition: { x: 16, y: 14 },
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });
  Menu.setApplicationMenu(null);
  const wc = mainWindow.webContents;
  wc.on('did-fail-load', (_e, code, desc, url) => fatal('页面加载失败', `${code} ${desc} ${url}`));
  wc.on('render-process-gone', (_e, d) => {
    log('界面进程退出', d);
    if (d.reason === 'clean-exit') return;
    const r = dialog.showMessageBoxSync(mainWindow, { type: 'error', title: 'Harmonia', message: '界面进程意外退出（' + d.reason + '）', detail: '日志文件：' + logFile(), buttons: ['重新加载', '退出'], defaultId: 0 });
    if (r === 0) wc.reload(); else app.quit();
  });
  wc.on('unresponsive', () => log('界面无响应'));
  wc.on('console-message', (_e, level, message, line, sourceId) => { if (level >= 2) log('[界面]', `${message} (${path.basename(sourceId || '')}:${line})`); });
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html')).catch(e => fatal('页面加载失败', e));
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') mainWindow.webContents.toggleDevTools();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log('已有一个 Harmonia 在运行，本次启动交给它显示窗口后退出');
  app.quit();
} else {
  // 再次启动时：把已有窗口显示出来（即使它之前处于隐藏状态）
  app.on('second-instance', (_e, argv) => {
    log('检测到再次启动，显示已有窗口');
    showWindow();
    const f = argv.find(a => a.endsWith('.hmproj'));
    if (f && mainWindow) mainWindow.webContents.send('open-project-path', f);
  });
  app.on('child-process-gone', (_e, d) => {
    log('子进程退出', d);
    if (d.type === 'GPU' && d.reason !== 'clean-exit' && !safeMode) { try { fs.writeFileSync(gpuFlag(), new Date().toISOString()); } catch (_) {} log('GPU 进程崩溃，下次启动将自动进入安全模式'); }
  });
  app.whenReady().then(() => { try { createWindow(); } catch (e) { fatal('创建窗口失败', e); } }).catch(e => fatal('启动失败', e));
}
app.on('window-all-closed', () => app.quit());

// ---------------------------------------------------------------- IPC：设置
ipcMain.handle('settings:get', () => readSettings());
ipcMain.handle('settings:set', (_e, s) => { writeSettings(s || {}); return true; });
ipcMain.handle('theme:set', (_e, mode) => {
  nativeTheme.themeSource = mode;
  if (mainWindow && process.platform === 'win32') {
    const dark = mode === 'dark' || (mode === 'system' && nativeTheme.shouldUseDarkColors);
    try { mainWindow.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#e8e8ef' : '#1d1d1f', height: 44 }); } catch (_) {}
  }
  return true;
});
ipcMain.handle('app:launch-file', () => {
  const f = process.argv.find(a => a.endsWith('.hmproj'));
  if (!f) return null;
  try { return { path: f, text: fs.readFileSync(f, 'utf8') }; } catch (_) { return null; }
});

// ---------------------------------------------------------------- IPC：文件对话框
ipcMain.handle('file:save', async (_e, { defaultPath, filters, data, encoding }) => {
  const r = await dialog.showSaveDialog(mainWindow, { defaultPath, filters });
  if (r.canceled || !r.filePath) return null;
  const buf = typeof data === 'string' ? Buffer.from(data, encoding || 'utf8') : Buffer.from(data);
  fs.writeFileSync(r.filePath, buf);
  return r.filePath;
});
ipcMain.handle('file:save-many', async (_e, { files }) => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'], title: '选择导出文件夹' });
  if (r.canceled || !r.filePaths[0]) return null;
  const dir = r.filePaths[0];
  for (const f of files) {
    const full = path.join(dir, f.name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.from(f.data));
  }
  return dir;
});
ipcMain.handle('file:open', async (_e, { filters, asText }) => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  const buf = fs.readFileSync(p);
  return { path: p, name: path.basename(p), data: asText ? buf.toString('utf8') : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
});
ipcMain.handle('file:read-path', async (_e, p) => {
  try { return fs.readFileSync(p, 'utf8'); } catch (_) { return null; }
});
ipcMain.handle('shell:open', (_e, url) => {
  // 只允许用系统浏览器打开网页链接，拒绝 file:、自定义协议等
  try { const u = new URL(String(url)); if (u.protocol === 'https:' || u.protocol === 'http:') return shell.openExternal(u.href); } catch (_) {}
  log('拒绝打开的链接', String(url).slice(0, 200));
  return false;
});
ipcMain.handle('shell:show', (_e, p) => shell.showItemInFolder(p));

// ---------------------------------------------------------------- IPC：AI（OpenAI 兼容接口，流式输出，支持思考模式）
async function aiRequest(event, id, { baseURL, apiKey, model, messages, temperature, maxTokens, extra }, controller) {
  const url = String(baseURL || '').replace(/\/+$/, '') + '/chat/completions';
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey;
  const body = { model, messages, stream: true };
  if (temperature != null) body.temperature = temperature;
  if (maxTokens) body.max_tokens = maxTokens;
  Object.assign(body, extra || {});
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
  if (!res.ok) {
    const t = await res.text();
    const err = new Error(`HTTP ${res.status}：${t.slice(0, 600)}`);
    err.status = res.status;
    throw err;
  }
  let text = '', reasoning = '';
  const emit = (content, think) => {
    if (think) { reasoning += think; event.sender.send('ai:think', id, think); }
    if (content) { text += content; event.sender.send('ai:chunk', id, content); }
  };
  const pickThink = o => (o && (typeof o.reasoning_content === 'string' ? o.reasoning_content : typeof o.reasoning === 'string' ? o.reasoning : typeof o.thinking === 'string' ? o.thinking : '')) || '';
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/event-stream') && !ct.includes('stream')) {
    const j = await res.json();
    const msg = j?.choices?.[0]?.message || {};
    emit(msg.content || '', pickThink(msg));
    return { text, reasoning };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const j = JSON.parse(payload);
        const ch = j?.choices?.[0] || {};
        const d = ch.delta || ch.message || {};
        emit(typeof d.content === 'string' ? d.content : '', pickThink(d));
      } catch (_) { /* 忽略心跳等非 JSON 行 */ }
    }
  }
  return { text, reasoning };
}
ipcMain.handle('ai:chat', async (event, req) => {
  const controller = new AbortController();
  aiControllers.set(req.id, controller);
  let notice = '';
  try {
    let r;
    try {
      r = await aiRequest(event, req.id, req, controller);
    } catch (err) {
      // 模型不认识思考开关参数时（400/422），去掉这些参数再试一次
      const hasExtra = req.extra && Object.keys(req.extra).length;
      if (err.name !== 'AbortError' && hasExtra && (err.status === 400 || err.status === 422)) {
        log('思考参数被拒绝，改用默认方式重试', String(err.message).slice(0, 300));
        notice = '这个模型不接受思考开关参数，已按模型默认方式回答。可以在「设置 → AI 服务 → 思考参数格式」里换一种格式。';
        event.sender.send('ai:reset', req.id);
        r = await aiRequest(event, req.id, { ...req, extra: null, temperature: req.temperatureFallback ?? req.temperature }, controller);
      } else throw err;
    }
    return { ok: true, text: r.text, reasoning: r.reasoning, notice };
  } catch (err) {
    if (err.name === 'AbortError') return { ok: false, aborted: true, notice };
    return { ok: false, error: String(err.message || err), notice };
  } finally {
    aiControllers.delete(req.id);
  }
});
ipcMain.handle('ai:abort', (_e, id) => {
  const c = aiControllers.get(id);
  if (c) c.abort();
  return true;
});


// ---------------------------------------------------------------- IPC：真实采样下载与缓存
// ---------------------------------------------------------------- 数据存储位置（作品、对话、采样）
// 配置保存在 %APPDATA%\Harmonia\storage.json，数据本身可以放在任意文件夹
const storageCfgFile = () => path.join(app.getPath('userData'), 'storage.json');
const defaultDataRoot = () => app.getPath('userData');
let dataRootCache = null;
function dataRoot() {
  if (dataRootCache) return dataRootCache;
  let dir = defaultDataRoot();
  try { const j = JSON.parse(fs.readFileSync(storageCfgFile(), 'utf8')); if (j && j.dataDir && fs.existsSync(j.dataDir)) dir = j.dataDir; else if (j && j.dataDir) log('自定义存储位置不可用，改用默认位置', j.dataDir); } catch (_) {}
  dataRootCache = dir;
  return dir;
}
const sampleDir = () => path.join(dataRoot(), 'samples');
const safeRel = rel => {
  const norm = path.normalize(String(rel)).replace(/^([/\\])+/, '');
  if (norm.includes('..')) throw new Error('非法路径');
  return path.join(sampleDir(), norm);
};
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
function mirrorUrls(f, mirror, custom) {
  const p = encPath(f.path);
  const raw = `https://raw.githubusercontent.com/${f.repo}/${f.ref}/${p}`;
  const all = {
    jsdelivr: `https://cdn.jsdelivr.net/gh/${f.repo}@${f.ref}/${p}`,
    fastly: `https://fastly.jsdelivr.net/gh/${f.repo}@${f.ref}/${p}`,
    gcore: `https://gcore.jsdelivr.net/gh/${f.repo}@${f.ref}/${p}`,
    testingcf: `https://testingcf.jsdelivr.net/gh/${f.repo}@${f.ref}/${p}`,
    github: raw
  };
  const order = [];
  if (mirror === 'custom' && custom) order.push(String(custom).trim().replace(/\/?$/, '/') + raw);
  if (all[mirror]) order.push(all[mirror]);
  ['jsdelivr', 'fastly', 'gcore', 'testingcf', 'github'].forEach(k => { if (!order.includes(all[k])) order.push(all[k]); });
  return order;
}
async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const { net } = require('electron');
    const doFetch = (net && net.fetch) ? net.fetch.bind(net) : fetch;
    const res = await doFetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Harmonia/1.0' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) throw new Error('返回了网页而不是音频');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2048) throw new Error('文件过小');
    return buf;
  } finally { clearTimeout(timer); }
}
ipcMain.handle('samples:ensure', async (event, { key, files, mirror, custom }) => {
  let done = 0, bytes = 0;
  const failed = [];
  const queue = files.slice();
  const send = () => { try { event.sender.send('samples:progress', key, done, files.length, bytes); } catch (_) {} };
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift();
      const dest = safeRel(f.cache);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 2048) { done++; send(); continue; }
      let ok = false, lastErr = '';
      for (const url of mirrorUrls(f, mirror, custom)) {
        try {
          const buf = await fetchWithTimeout(url, 60000);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          const tmp = dest + '.part';
          fs.writeFileSync(tmp, buf);
          fs.renameSync(tmp, dest);
          bytes += buf.length; ok = true; break;
        } catch (e) { lastErr = String(e.message || e); }
      }
      if (!ok) failed.push(f.path + '：' + lastErr);
      done++; send();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (failed.length > files.length * 0.4) return { ok: false, error: `${failed.length}/${files.length} 个文件下载失败（${failed[0]}）。请在设置中更换下载源后重试。` };
  return { ok: true, failed };
});
ipcMain.handle('samples:status', (_e, rels) => rels.map(r => { try { const p = safeRel(r); return fs.existsSync(p) && fs.statSync(p).size > 2048; } catch (_) { return false; } }));
ipcMain.handle('samples:read', (_e, rel) => { try { return fs.readFileSync(safeRel(rel)); } catch (_) { return null; } });
function dirSize(d) {
  let total = 0, count = 0;
  if (!fs.existsSync(d)) return { total, count };
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { const s = dirSize(p); total += s.total; count += s.count; } else { total += fs.statSync(p).size; count++; }
  }
  return { total, count };
}
ipcMain.handle('samples:cache-info', () => ({ dir: sampleDir(), ...dirSize(sampleDir()) }));
ipcMain.handle('samples:clear', () => { try { fs.rmSync(sampleDir(), { recursive: true, force: true }); } catch (_) {} return true; });
ipcMain.handle('samples:open-dir', () => { fs.mkdirSync(sampleDir(), { recursive: true }); return shell.openPath(sampleDir()); });

ipcMain.handle('log:error', (_e, msg) => { log('[界面错误]', String(msg).slice(0, 4000)); return true; });
ipcMain.handle('log:info', (_e, msg) => { log('[界面]', String(msg).slice(0, 1000)); return true; });
ipcMain.handle('app:log-path', () => logFile());
ipcMain.handle('app:clear-safe', () => { try { fs.unlinkSync(gpuFlag()); } catch (_) {} return true; });

// ---------------------------------------------------------------- IPC：项目库与对话记录（%APPDATA%\Harmonia\library）
const LIB_KINDS = { projects: 'projects', chats: 'chats' };
const libDir = kind => path.join(dataRoot(), 'library', LIB_KINDS[kind] || 'misc');
const okId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
const indexFile = kind => path.join(libDir(kind), 'index.json');
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}
function rebuildIndex(kind) {
  const dir = libDir(kind);
  const out = {};
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json') || f === 'index.json') continue;
      try { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if (j && j.meta && okId(j.meta.id)) out[j.meta.id] = j.meta; } catch (e) { log('读取记录失败', f, e); }
    }
  }
  writeAtomic(indexFile(kind), JSON.stringify(out));
  return out;
}
function readIndex(kind) {
  try { return JSON.parse(fs.readFileSync(indexFile(kind), 'utf8')) || {}; } catch (_) { return rebuildIndex(kind); }
}
function libSave(kind, id, meta, data) {
  if (!LIB_KINDS[kind] || !okId(id)) throw new Error('非法 ID');
  const m = Object.assign({}, meta, { id, updated: Date.now() });
  if (!m.created) m.created = m.updated;
  writeAtomic(path.join(libDir(kind), id + '.json'), JSON.stringify({ meta: m, data }));
  const idx = readIndex(kind); idx[id] = m;
  writeAtomic(indexFile(kind), JSON.stringify(idx));
  return m;
}
ipcMain.handle('lib:list', (_e, kind) => Object.values(readIndex(kind)).sort((a, b) => (b.updated || 0) - (a.updated || 0)));
ipcMain.handle('lib:save', (_e, { kind, id, meta, data }) => { try { return { ok: true, meta: libSave(kind, id, meta, data) }; } catch (e) { log('保存失败', kind, id, e); return { ok: false, error: String(e.message || e) }; } });
ipcMain.on('lib:save-sync', (e, { kind, id, meta, data }) => { try { libSave(kind, id, meta, data); e.returnValue = true; } catch (err) { log('同步保存失败', err); e.returnValue = false; } });
ipcMain.handle('lib:load', (_e, { kind, id }) => {
  if (!okId(id)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(libDir(kind), id + '.json'), 'utf8')); } catch (e) { log('读取失败', kind, id, e); return null; }
});
ipcMain.handle('lib:delete', async (_e, { kind, id }) => {
  if (!okId(id)) return false;
  const f = path.join(libDir(kind), id + '.json');
  try { if (fs.existsSync(f)) { try { await shell.trashItem(f); } catch (_) { fs.unlinkSync(f); } } } catch (e) { log('删除失败', e); }
  const idx = readIndex(kind); delete idx[id];
  writeAtomic(indexFile(kind), JSON.stringify(idx));
  return true;
});
ipcMain.handle('lib:open-dir', (_e, kind) => { fs.mkdirSync(libDir(kind), { recursive: true }); return shell.openPath(libDir(kind)); });

// ---------------------------------------------------------------- IPC：更改数据存储位置
const sameOrInside = (a, b) => { const r = path.relative(path.resolve(b), path.resolve(a)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
ipcMain.handle('storage:get', () => {
  const root = dataRoot();
  return {
    dir: root, defaultDir: defaultDataRoot(), isDefault: path.resolve(root) === path.resolve(defaultDataRoot()),
    projects: dirSize(path.join(root, 'library', 'projects')), chats: dirSize(path.join(root, 'library', 'chats')), samples: dirSize(path.join(root, 'samples'))
  };
});
ipcMain.handle('storage:choose', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { title: '选择 Harmonia 数据存储位置', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});
ipcMain.handle('storage:set', async (_e, { dir, move }) => {
  try {
    const old = dataRoot();
    let target = dir ? path.resolve(dir) : defaultDataRoot();
    // 选的是空文件夹以外的普通目录时，统一放进 Harmonia 子文件夹，避免把文件散落在用户目录里
    if (dir && path.basename(target).toLowerCase() !== 'harmonia' && !fs.existsSync(path.join(target, 'library')) && !fs.existsSync(path.join(target, 'samples'))) target = path.join(target, 'Harmonia');
    if (path.resolve(target) === path.resolve(old)) return { ok: true, dir: target, unchanged: true };
    if (sameOrInside(target, old) || sameOrInside(old, target)) return { ok: false, error: '新位置不能在当前数据文件夹里面（或包含它）' };
    fs.mkdirSync(target, { recursive: true });
    const probe = path.join(target, '.harmonia-write-test');
    fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe);
    let copied = 0;
    if (move) {
      for (const sub of ['library', 'samples']) {
        const src = path.join(old, sub);
        if (!fs.existsSync(src)) continue;
        fs.cpSync(src, path.join(target, sub), { recursive: true, force: false, errorOnExist: false });
        copied += dirSize(src).count;
      }
    }
    writeAtomic(storageCfgFile(), JSON.stringify({ dataDir: path.resolve(target) === path.resolve(defaultDataRoot()) ? null : target }));
    dataRootCache = null;
    // 目标位置可能已有数据（合并），重建索引
    rebuildIndex('projects'); rebuildIndex('chats');
    if (move) {
      for (const sub of ['library', 'samples']) { try { fs.rmSync(path.join(old, sub), { recursive: true, force: true }); } catch (e) { log('清理旧数据失败', e); } }
    }
    log('数据存储位置已更改', { from: old, to: target, move, copied });
    return { ok: true, dir: target, copied };
  } catch (e) {
    log('更改存储位置失败', e);
    return { ok: false, error: String(e.message || e) };
  }
});
ipcMain.handle('storage:open', () => { fs.mkdirSync(dataRoot(), { recursive: true }); return shell.openPath(dataRoot()); });
