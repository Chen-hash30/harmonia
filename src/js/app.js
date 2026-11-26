/* Harmonia — 应用主控制器 */
(function () {
  'use strict';
  const T = window.Theory, I = window.Instruments, E = window.AudioEngine;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => (isFinite(+v) && v !== null && v !== '' ? +v : d);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 浏览器调试时的降级实现（正式运行于 Electron 时由 preload 提供）
  if (!window.native) {
    window.native = {
      platform: 'web', getSettings: async () => JSON.parse(localStorage.getItem('harmonia.settings') || '{}'),
      setSettings: async s => localStorage.setItem('harmonia.settings', JSON.stringify(s)), setTheme: async () => {}, launchFile: async () => null,
      saveFile: async ({ defaultPath, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = defaultPath; a.click(); return defaultPath; },
      saveMany: async ({ files }) => { for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.data])); a.download = f.name.replace(/\//g, '_'); a.click(); await sleep(60); } return '下载目录'; },
      openFile: async () => null, readPath: async () => null, openExternal: async u => window.open(u), showInFolder: async () => {},
      aiChat: async () => ({ ok: false, error: '浏览器模式下无法调用 AI，请在 Electron 中运行' }), aiAbort: async () => {}, onAiChunk: () => () => {}, onOpenProjectPath: () => {}
    };
  }
  if (!window.native.libList) {
    const lk = k => 'harmonia.lib.' + k;
    const lget = k => { try { return JSON.parse(localStorage.getItem(lk(k)) || '{}'); } catch (_) { return {}; } };
    const lput = (k, id, meta, data) => { const all = lget(k); const m = Object.assign({}, meta, { id, updated: Date.now() }); if (!m.created) m.created = m.updated; all[id] = { meta: m, data }; localStorage.setItem(lk(k), JSON.stringify(all)); return m; };
    Object.assign(window.native, {
      libList: async k => Object.values(lget(k)).map(x => x.meta).sort((a, b) => (b.updated || 0) - (a.updated || 0)),
      libSave: async (k, id, meta, data) => { try { return { ok: true, meta: lput(k, id, meta, data) }; } catch (e) { return { ok: false, error: e.message }; } },
      libSaveSync: (k, id, meta, data) => { try { lput(k, id, meta, data); return true; } catch (_) { return false; } },
      libLoad: async (k, id) => lget(k)[id] || null,
      libDelete: async (k, id) => { const all = lget(k); delete all[id]; localStorage.setItem(lk(k), JSON.stringify(all)); return true; },
      libOpenDir: async () => {}
    });
  }

  const App = {
    project: null, selTrackId: null, playhead: 0, history: [], hIndex: -1, settings: {}, engine: E,
    view: 'studio', tab: 'roll', aiMode: 'new', conv: null, dirty: false, analysis: null, kbOct: 4, libOct: 4, libCat: '全部'
  };
  window.App = App;

  // ================================================================ 通用 UI：提示 / 菜单 / 弹窗 / 忙碌层
  function toast(msg, type = 'ok', ms = 2600) {
    const el = document.createElement('div');
    el.className = 'toast ' + type; el.textContent = msg;
    $('#toastRoot').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s, transform .3s'; el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(() => el.remove(), 320); }, ms);
  }
  function closeMenu() { $('#menuRoot').innerHTML = ''; }
  function showMenu(x, y, items) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'menu';
    items.forEach(it => {
      if (it === '-') { m.appendChild(document.createElement('hr')); return; }
      if (it.label && !it.action) { const l = document.createElement('div'); l.className = 'menu-label'; l.textContent = it.label; m.appendChild(l); return; }
      const b = document.createElement('button');
      if (it.danger) b.className = 'danger';
      b.innerHTML = (it.icon ? `<svg><use href="#i-${it.icon}"/></svg>` : '<svg></svg>') + `<span>${esc(it.text)}</span>`;
      b.title = it.text;
      b.onclick = e => { e.stopPropagation(); closeMenu(); it.action(); };
      m.appendChild(b);
    });
    $('#menuRoot').appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 10) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 10) + 'px';
  }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) closeMenu(); });
  function modal({ title, body = '', actions = [{ text: '好', value: true, primary: true }], onOpen }) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<div class="modal"><h3>${esc(title)}</h3>${body}<div class="modal-actions"></div></div>`;
      const box = back.querySelector('.modal-actions');
      const done = v => { back.remove(); resolve(v); };
      actions.forEach(a => { const b = document.createElement('button'); b.className = 'pill-btn' + (a.primary ? ' primary' : ''); b.textContent = a.text; b.onclick = () => done(typeof a.value === 'function' ? a.value(back) : a.value); box.appendChild(b); });
      back.addEventListener('pointerdown', e => { if (e.target === back) done(null); });
      $('#modalRoot').appendChild(back);
      if (onOpen) onOpen(back);
    });
  }
  function busy(text, opts = {}) {
    const el = document.createElement('div');
    el.className = 'busy-overlay';
    el.innerHTML = `<div class="busy-card"><div class="spinner"></div><span>${esc(text)}</span>${opts.skipText ? `<button class="mini-btn busy-skip">${esc(opts.skipText)}</button>` : ''}</div>`;
    document.body.appendChild(el);
    if (opts.onSkip) el.querySelector('.busy-skip').onclick = () => { el.remove(); opts.onSkip(); };
    return { update: t => { const sp = el.querySelector('span'); if (sp) sp.textContent = t; }, close: () => el.remove() };
  }

  // ================================================================ 真实采样：按需下载 / 载入
  const trackInsts = p => (p || App.project).tracks.filter(t => !t.mute).map(t => t.instrument);
  const srcSize = id => (Samples.sourcesFor(id).find(x => x.id === Samples.sourceOf(id)) || {}).size || 0;
  function bgLoad(id) { if (Samples.pending([id]).length) Samples.load(id); }
  async function ensureSamples(ids, { skippable = true } = {}) {
    let need = Samples.pending(ids);
    if (!need.length) return true;
    await Samples.prepare(need, { cachedOnly: true });
    need = Samples.pending(need);
    if (!need.length) return true;
    const total = need.reduce((a, id) => a + srcSize(id), 0);
    return new Promise(resolve => {
      let settled = false;
      const names = need.map(id => I.BY_ID[id].name).join('、');
      const b = busy(`正在准备真实采样：${names}（约 ${Samples.sizeLabel(total)}，只需下载一次）`, skippable ? { skipText: '先用合成音色播放', onSkip: () => { settled = true; resolve(false); toast('采样将在后台继续下载，完成后自动切换为真实音色', 'ok', 3500); } } : {});
      const off = Samples.onStatus((k, st) => {
        if (settled || !st) return;
        const id = k.split('|')[0];
        if (need.includes(id)) b.update(`正在${st.phase === 'decode' ? '载入' : '下载'}「${I.BY_ID[id].name}」采样 ${st.done || 0}/${st.total || '?'}　·　共 ${need.length} 种乐器，约 ${Samples.sizeLabel(total)}`);
      });
      Samples.prepare(need).then(r => {
        off();
        if (r.failed.length) toast(`${r.failed.map(id => I.BY_ID[id].name).join('、')} 的采样下载失败，已使用合成音色。可在「设置 → 真实采样」更换下载源`, 'err', 6000);
        else if (settled) toast('真实采样已就绪', 'ok');
        refreshLibraryStatus();
        if (!settled) { settled = true; b.close(); resolve(true); }
      });
    });
  }

  // ================================================================ 工程数据
  function newTrack(name, instrument, color) {
    return { id: AI.newId(), name, instrument: I.resolve(instrument), volume: 0.8, pan: 0, reverb: 0.25, mute: false, solo: false, color: color || AI.PALETTE[(App.project?.tracks.length || 0) % AI.PALETTE.length], notes: [] };
  }
  const newPid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const newCid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function ensure(p) {
    p = p || {};
    p.id = typeof p.id === 'string' && /^[\w-]{1,64}$/.test(p.id) ? p.id : newPid();
    p.created = num(p.created, Date.now());
    p.title = p.title || '未命名作品';
    p.bpm = clamp(Math.round(num(p.bpm, 100)), 30, 260);
    p.key = T.normalizeKey(p.key);
    p.scale = T.SCALES[p.scale] ? p.scale : 'major';
    p.timeSig = Array.isArray(p.timeSig) && [2, 3, 4, 5].includes(+p.timeSig[0]) ? [+p.timeSig[0], 4] : [4, 4];
    const bpb = p.timeSig[0];
    p.tracks = (p.tracks || []).map((t, i) => ({
      id: t.id || AI.newId(), name: t.name || '轨道 ' + (i + 1), instrument: I.resolve(t.instrument),
      volume: clamp(num(t.volume, 0.8), 0, 1), pan: clamp(num(t.pan, 0), -1, 1), reverb: clamp(num(t.reverb, 0.25), 0, 1), delay: clamp(num(t.delay, 0), 0, 1),
      role: ['melody', 'counter', 'harmony', 'arp', 'bass', 'drums', 'double'].includes(t.role) ? t.role : null,
      style: typeof t.style === 'string' ? t.style.slice(0, 24) : null,
      mute: !!t.mute, solo: !!t.solo, color: t.color || AI.PALETTE[i % AI.PALETTE.length],
      notes: (t.notes || []).filter(n => n && isFinite(n.pitch) && isFinite(n.start) && isFinite(n.dur) && n.dur > 0)
        .map(n => ({ pitch: clamp(Math.round(n.pitch), 0, 127), start: Math.max(0, +n.start), dur: Math.max(0.03, +n.dur), vel: clamp(num(n.vel, 0.8), 0.05, 1) }))
        .sort((a, b) => a.start - b.start)
    }));
    if (!p.tracks.length) p.tracks.push({ ...newTrack('钢琴', 'piano', AI.PALETTE[0]) });
    p.chords = T.normalizeChordList(p.chords || [], bpb);
    const maxEnd = Math.max(0, ...p.tracks.flatMap(t => t.notes.map(n => n.start + n.dur)));
    p.bars = clamp(Math.round(num(p.bars, 0)) || Math.ceil(maxEnd / bpb) || 16, 1, 512);
    p.sections = AI.normalizeSections(p.sections, p.bars);
    return p;
  }
  App.currentTrack = () => {
    const p = App.project;
    if (!p || !p.tracks || !p.tracks.length) return null;
    return p.tracks.find(t => t.id === App.selTrackId) || p.tracks[0];
  };
  // AI 实时写谱期间，画布显示预览工程
  App.live = null;
  App.viewProject = () => (App.live ? App.live.project : App.project);
  App.viewTrack = () => {
    if (!App.live) return App.currentTrack();
    const p = App.live.project;
    if (!p || !p.tracks.length) return null;
    return p.tracks.find(t => t.id === App.live.selId) || p.tracks[p.tracks.length - 1];
  };
  App.commit = (label) => {
    const snap = JSON.stringify(App.project);
    if (App.history[App.hIndex] === snap) { refreshAll(); return; }
    App.history = App.history.slice(0, App.hIndex + 1);
    App.history.push(snap);
    if (App.history.length > 150) App.history.shift();
    App.hIndex = App.history.length - 1;
    refreshAll();
    E.updateMix();
    scheduleSave();
  };
  function resetHistory() { App.history = [JSON.stringify(App.project)]; App.hIndex = 0; }
  /**
   * 载入工程。asNew：作为新作品存入项目库（分配新 ID）；
   * 切换到另一个作品时会先把当前作品写盘，并重置撤销记录。
   */
  function loadProject(p, { fresh = false, label = '载入工程', asNew = false } = {}) {
    if (E.playing) E.stop(true);
    if (E.__preview) resetEngineProject();
    const prevId = App.project && App.project.id;
    if (App.booted && App.dirty) saveSync();
    p = p || {};
    if (asNew) { p.id = newPid(); p.created = Date.now(); }
    App.project = ensure(p);
    const switched = App.project.id !== prevId;
    App.selTrackId = App.project.tracks[0].id;
    App.playhead = 0;
    E.loopRange = null;
    if (fresh || switched) resetHistory(); else App.commit(label);
    if (asNew) scheduleSave();
    else if (switched) setSaveState(App.booted ? 'saved' : '');
    if (switched && App.booted && App.settings.lastProjectId !== App.project.id) { App.settings.lastProjectId = App.project.id; saveSettings(); }
    roll.focusNotes();
    refreshAll();
    $('#projectTitle').textContent = App.project.title;
  }

  // ================================================================ 项目库：自动保存
  function projectMeta(p) {
    const bpb = p.timeSig[0], total = Math.max(1, p.bars * bpb);
    const pts = [];
    let notes = 0;
    p.tracks.forEach((t, ti) => {
      notes += t.notes.length;
      const drum = I.BY_ID[I.resolve(t.instrument)].drum;
      const step = Math.max(1, Math.ceil(t.notes.length / 140));
      for (let k = 0; k < t.notes.length; k += step) {
        const n = t.notes[k];
        if (n.start >= total) break;
        const y = drum ? 88 + (n.pitch % 10) : clamp(Math.round((96 - n.pitch) / 72 * 100), 0, 100);
        pts.push([Math.round(n.start / total * 1000), y, ti, Math.max(4, Math.round(n.dur / total * 1000))]);
      }
    });
    return { title: p.title, bpm: p.bpm, key: p.key, scale: p.scale, bars: p.bars, tracks: p.tracks.length, notes, created: p.created, preview: { c: p.tracks.map(t => t.color), n: pts.slice(0, 600) } };
  }
  let saveTimer = null;
  function setSaveState(st, err) {
    const el = $('#saveState'); if (!el) return;
    el.className = 'save-state ' + (st || '');
    el.textContent = { saving: '保存中…', saved: '已保存', error: '保存失败' }[st] || '';
    el.title = err ? String(err) : (st === 'saved' ? '作品已自动保存到项目库' : '');
  }
  function scheduleSave() {
    if (!App.booted || !App.project) return;
    App.dirty = true;
    setSaveState('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 900);
  }
  async function saveNow() {
    clearTimeout(saveTimer);
    if (!App.booted || !App.project) return null;
    const p = App.project;
    let r;
    try { r = await native.libSave('projects', p.id, projectMeta(p), p); } catch (e) { r = { ok: false, error: e.message }; }
    if (r && r.ok) {
      if (App.project === p) { App.dirty = false; setSaveState('saved'); }
      if (App.settings.lastProjectId !== p.id) { App.settings.lastProjectId = p.id; saveSettings(); }
      if (App.view === 'projects') renderProjects();
    } else { setSaveState('error', r && r.error); reportError('保存作品失败', r && r.error); }
    return r;
  }
  function saveSync() {
    clearTimeout(saveTimer);
    if (!App.project || !native.libSaveSync) return;
    try { if (native.libSaveSync('projects', App.project.id, projectMeta(App.project), App.project)) App.dirty = false; } catch (_) {}
  }
  function undo() {
    if (App.hIndex <= 0) return toast('没有可撤销的操作', 'err', 1400);
    App.hIndex--; restore();
  }
  function redo() {
    if (App.hIndex >= App.history.length - 1) return toast('没有可重做的操作', 'err', 1400);
    App.hIndex++; restore();
  }
  function restore() {
    const sel = App.selTrackId;
    App.project = JSON.parse(App.history[App.hIndex]);
    if (!App.project.tracks.some(t => t.id === sel)) App.selTrackId = App.project.tracks[0]?.id;
    roll.sel.clear();
    refreshAll(); E.updateMix();
    scheduleSave();
  }
  App.seek = b => {
    App.playhead = Math.max(0, b);
    if (E.playing) E.play(App.playhead);
    updatePos(App.playhead);
    roll.invalidate(); arrange.invalidate();
  };
  App.setLoopRange = r => { E.loopRange = r && r[1] > r[0] ? r : null; roll.invalidate(); arrange.invalidate(); };
  App.previewNote = (p, dur = 0.5, vel = 0.85) => { if (App.settings.preview === false || !App.currentTrack()) return; const inst = App.currentTrack().instrument; bgLoad(inst); E.previewNote(inst, p, dur, vel); };
  App.selectTrack = id => {
    if (App.selTrackId === id) return;
    App.selTrackId = id;
    roll.focusNotes();
    refreshAll();
  };

  // ================================================================ 组件实例
  // 在创建任何界面组件之前先放入一个有效的空工程：之后 App.project 永远不会是 null，
  // 尺寸监听、键盘事件、渲染循环无论多早触发都能读到合法数据
  App.project = ensure({ title: '未命名作品', bars: 16, tracks: [newTrack('钢琴', 'piano', AI.PALETTE[0])] });
  App.selTrackId = App.project.tracks[0].id;
  App.BUILD = '1.0.7-20261126';
  // 作者与项目信息（设置 → 关于）
  const ABOUT = { author: '橙子陈', github: 'Chen-hash30', repo: 'https://github.com/Chen-hash30/harmonia' };

  const roll = new PianoRoll($('#rollCanvas'), App);
  App.roll = roll;
  const arrange = new Arrange($('#arrangeCanvas'), $('#arrangeCanvasWrap'), App);
  const score = new ScoreView($('#scoreCanvas'), $('#scorePane'), App);
  E.getProject = () => App.project;

  // ================================================================ 刷新
  const INST_OPTIONS = I.categories.map(c => `<optgroup label="${c}">${I.LIST.filter(i => i.cat === c).map(i => `<option value="${i.id}">${i.name}</option>`).join('')}</optgroup>`).join('');
  function renderTracks() {
    if (App.live) return renderLiveTracks();
    $('#trackList').classList.remove('live');
    const p = App.project;
    $('#trackList').innerHTML = p.tracks.map(t => `
      <div class="track ${t.id === App.selTrackId ? 'sel' : ''}" data-id="${t.id}" style="--c:${t.color}">
        <div class="track-row">
          <div class="track-name" title="双击重命名">${esc(t.name)}</div>
          <button class="ms m ${t.mute ? 'on' : ''}" data-act="mute" title="静音">M</button>
          <button class="ms s ${t.solo ? 'on' : ''}" data-act="solo" title="独奏">S</button>
          <button class="icon-btn" data-act="more" title="更多"><svg><use href="#i-more"/></svg></button>
        </div>
        <div class="track-row">
          <select class="inst-select" data-act="inst">${INST_OPTIONS}</select>
          <input type="range" class="slider" data-act="vol" min="0" max="1" step="0.01" value="${t.volume}" title="音量" />
        </div>
      </div>`).join('');
    p.tracks.forEach(t => { const s = $(`.track[data-id="${t.id}"] .inst-select`); if (s) s.value = t.instrument; });
  }
  function syncToolbar() {
    if (App.live) return syncLiveToolbar();
    const p = App.project;
    if (document.activeElement !== $('#bpmInput')) $('#bpmInput').value = p.bpm;
    $('#keySelect').value = p.key;
    $('#scaleSelect').value = p.scale;
    $('#tsSelect').value = p.timeSig[0] + '/4';
    if (document.activeElement !== $('#barsInput')) $('#barsInput').value = p.bars;
    if (document.activeElement !== $('#projectTitle')) $('#projectTitle').textContent = p.title;
    const t = App.currentTrack();
    $('#editorTrackName').innerHTML = `<i style="background:${t.color}"></i><span class="et">${esc(t.name)} <em>· ${I.BY_ID[t.instrument].name} · ${t.notes.length} 个音符</em></span>`;
    $('#panSlider').value = t.pan; $('#revSlider').value = t.reverb; $('#dlySlider').value = t.delay || 0;
    $('#btnLoop').classList.toggle('on', E.loop);
    $('#btnMetro').classList.toggle('on', E.metronome);
  }
  function refreshAll() {
    renderTracks(); syncToolbar();
    arrange.resize(); roll.clampScroll(); roll.invalidate();
    if (App.tab === 'score') score.render();
  }
  function updatePos(b) {
    const bpb = App.project.timeSig[0];
    const bar = Math.floor(b / bpb) + 1, beat = Math.floor(b % bpb) + 1, tk = Math.floor((b % 1) * 100);
    $('#posDisplay').textContent = `${String(bar).padStart(3, '0')} · ${beat} · ${String(tk).padStart(2, '0')}`;
  }

  // ================================================================ 渲染循环 & 频谱
  const viz = $('#viz'), vg = viz ? viz.getContext('2d') : null;
  let vizData = null;
  function drawViz() {
    if (!viz) return;
    const dpr = devicePixelRatio || 1, w = viz.clientWidth, h = viz.clientHeight;
    if (!w) return;
    if (viz.width !== Math.round(w * dpr)) { viz.width = Math.round(w * dpr); viz.height = Math.round(h * dpr); }
    vg.setTransform(dpr, 0, 0, dpr, 0, 0);
    vg.clearRect(0, 0, w, h);
    const N = 28;
    if (E.analyser) { if (!vizData) vizData = new Uint8Array(E.analyser.frequencyBinCount); E.analyser.getByteFrequencyData(vizData); }
    const grd = vg.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, '#5E5CE6'); grd.addColorStop(0.5, '#BF5AF2'); grd.addColorStop(1, '#FF375F');
    vg.fillStyle = grd;
    const bw = (w - 16) / N;
    for (let i = 0; i < N; i++) {
      let v = 0;
      if (vizData) { const a = Math.floor(Math.pow(i / N, 1.8) * 300) + 1, b = Math.floor(Math.pow((i + 1) / N, 1.8) * 300) + 2; for (let k = a; k < b; k++) v = Math.max(v, vizData[k]); v /= 255; }
      const bh = Math.max(2, v * (h - 10));
      __rr(vg, 8 + i * bw + 1, (h - bh) / 2, Math.max(1.5, bw - 2.5), bh, 1.5);
      vg.globalAlpha = 0.35 + v * 0.65; vg.fill();
    }
    vg.globalAlpha = 1;
  }
  function frame() {
    let pb = null;
    if (E.playing) { pb = E.currentBeat(); App.playhead = pb; updatePos(pb); }
    if (App.view === 'studio') {
      if (App.live) liveTick(performance.now());
      if (E.playing || roll.dirty || App.live) roll.render(pb);
      if (E.playing || arrange.dirty || App.live) arrange.render(pb);
      drawViz();
    }
    if (App.view === 'analyze' && anaPlay.src) drawAnalysis();
    requestAnimationFrame(frame);
  }

  // ================================================================ 传输控制
  function setPlayUI() {
    const b = $('#btnPlay');
    b.classList.toggle('playing', E.playing);
    b.innerHTML = `<svg><use href="#i-${E.playing ? 'pause' : 'play'}"/></svg>`;
  }
  function resetEngineProject() {
    E.getProject = () => App.project;
    if (E.__preview) { E.loop = E.__preview.loop; E.onStop = E.__preview.onStop; E.__preview = null; }
    const b = document.querySelector('#btnAnaPreview'); if (b) b.innerHTML = '<svg><use href="#i-piano"/></svg>试听识别结果';
  }
  let playLock = false;
  async function togglePlay() {
    if (E.playing) { E.stop(true); finishRecording(); if (E.__preview) resetEngineProject(); setPlayUI(); return; }
    if (playLock) return;
    playLock = true;
    try { E.init(); await ensureSamples(trackInsts()); } finally { playLock = false; }
    if (E.playing) return;
    resetEngineProject(); stopAnaAudio(); E.play(App.playhead >= E.endBeat() ? 0 : App.playhead);
    setPlayUI();
  }
  function stopAll() {
    if (E.playing) E.stop(true);
    if (E.__preview) resetEngineProject();
    finishRecording();
    App.playhead = E.loopRange ? E.loopRange[0] : 0;
    updatePos(App.playhead); setPlayUI(); roll.invalidate(); arrange.invalidate();
  }
  E.onStop = () => { App.playhead = 0; updatePos(0); setPlayUI(); finishRecording(); roll.invalidate(); arrange.invalidate(); };

  // ================================================================ 录制：电脑键盘 & MIDI 键盘
  const KB = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12 };
  const KB_DRUM = { a: 36, s: 38, d: 42, f: 46, g: 39, h: 45, j: 47, k: 49, w: 37, e: 44, t: 50, y: 51, u: 54 };
  const held = new Map();
  let recAdded = 0;
  const recording = () => $('#btnRec').classList.contains('on');
  function noteOn(pitch, vel = 0.85, id) {
    const t = App.currentTrack();
    E.previewNote(t.instrument, pitch, I.BY_ID[t.instrument].drum ? 0.3 : 2.5, vel);
    if (recording() && E.playing) held.set(id, { pitch, vel, start: E.currentBeat() });
    roll.pressedKey = pitch; roll.invalidate();
  }
  function noteOff(id) {
    const h = held.get(id);
    roll.pressedKey = null; roll.invalidate();
    if (!h) return;
    held.delete(id);
    const t = App.currentTrack();
    let end = E.playing ? E.currentBeat() : h.start + 0.5;
    if (end < h.start) end = h.start + 0.25;
    const s = roll.snap || 0;
    const start = s ? Math.round(h.start / s) * s : h.start;
    t.notes.push({ pitch: h.pitch, start: +start.toFixed(4), dur: +Math.max(s || 0.1, end - h.start).toFixed(4), vel: h.vel });
    recAdded++;
    roll.invalidate(); arrange.invalidate();
  }
  function finishRecording() {
    held.forEach((_, id) => noteOff(id));
    if (recAdded) { App.currentTrack().notes.sort((a, b) => a.start - b.start); App.commit('录制'); toast(`已录制 ${recAdded} 个音符`); recAdded = 0; }
  }
  try {
    navigator.requestMIDIAccess && navigator.requestMIDIAccess().then(acc => {
      const bind = () => acc.inputs.forEach(inp => {
        inp.onmidimessage = ev => {
          const [st, d1, d2] = ev.data; const type = st & 0xf0;
          if (type === 0x90 && d2 > 0) noteOn(d1, d2 / 127, 'midi' + d1);
          else if (type === 0x80 || (type === 0x90 && d2 === 0)) noteOff('midi' + d1);
        };
      });
      bind(); acc.onstatechange = bind;
    }).catch(() => {});
  } catch (_) {}

  // ================================================================ 键盘快捷键
  const typing = el => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  document.addEventListener('keydown', e => {
    if (!App.project || App.live) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (ctrl && k === 's') { e.preventDefault(); saveProject(); return; }
    if (ctrl && k === 'o') { e.preventDefault(); openProject(); return; }
    if (typing(e.target)) return;
    if (App.view !== 'studio' && App.view !== 'library') return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); return; }
    if (App.view === 'library' && !ctrl) return;
    if (ctrl) {
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
      else if (k === 'a') { e.preventDefault(); roll.selectAll(); }
      else if (k === 'c') { e.preventDefault(); roll.copy(false); toast('已复制', 'ok', 900); }
      else if (k === 'x') { e.preventDefault(); roll.copy(true); }
      else if (k === 'v') { e.preventDefault(); roll.paste(); }
      else if (k === 'd') { e.preventDefault(); roll.duplicate(); }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); roll.deleteSel(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); roll.transpose(e.shiftKey ? 12 : 1); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); roll.transpose(e.shiftKey ? -12 : -1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); roll.nudge(-1); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); roll.nudge(1); return; }
    if (e.key === 'Home') { App.seek(0); return; }
    if (e.key === 'Escape') { roll.sel.clear(); roll.invalidate(); return; }
    if (k === 'b') return setTool('draw');
    if (k === 'v') return setTool('select');
    if (k === 'q') return roll.quantize();
    if (k === 'l') return $('#btnLoop').click();
    if (k === 'm') return $('#btnMetro').click();
    if (k === 'r') return $('#btnRec').click();
    if (k === 'z') { App.kbOct = Math.max(1, App.kbOct - 1); toast('键盘八度：C' + App.kbOct, 'ok', 900); return; }
    if (k === 'x') { App.kbOct = Math.min(7, App.kbOct + 1); toast('键盘八度：C' + App.kbOct, 'ok', 900); return; }
    if (e.repeat) return;
    const drum = I.BY_ID[App.currentTrack().instrument].drum;
    if (drum && KB_DRUM[k] != null) { noteOn(KB_DRUM[k], 0.9, 'kb' + k); return; }
    if (!drum && KB[k] != null) noteOn((App.kbOct + 1) * 12 + KB[k], 0.85, 'kb' + k);
  });
  document.addEventListener('keyup', e => { if (!App.project || App.live) return; const k = e.key.toLowerCase(); if (held.has('kb' + k) || roll.pressedKey != null) noteOff('kb' + k); });

  // ================================================================ 文件：打开 / 保存 / 导出
  async function saveProject() {
    const r = await saveNow();
    if (r && r.ok) toast('已保存到项目库');
    else toast('保存失败：' + ((r && r.error) || '未知错误'), 'err', 4000);
  }
  async function exportProjectFile(p = App.project) {
    const path = await native.saveFile({ defaultPath: (p.title || '未命名作品') + '.hmproj', filters: [{ name: 'Harmonia 工程', extensions: ['hmproj'] }], data: JSON.stringify({ app: 'Harmonia', version: 1, project: p }, null, 1) });
    if (path) toast('已导出：' + path);
  }
  async function openProject() {
    const f = await native.openFile({ filters: [{ name: 'Harmonia 工程 / MIDI', extensions: ['hmproj', 'json', 'mid', 'midi'] }] });
    if (!f) return;
    try {
      if (/\.midi?$/i.test(f.name)) loadProject(MidiIO.importMidi(f.data), { asNew: true });
      else { const j = JSON.parse(new TextDecoder().decode(f.data)); loadProject(j.project || j, { asNew: true }); }
      setView('studio');
      toast('已打开：' + f.name);
    } catch (err) { toast('打开失败：' + err.message, 'err', 4000); }
  }
  async function exportWav(onlyTrack) {
    await ensureSamples(onlyTrack ? [onlyTrack.instrument] : trackInsts(), { skippable: false });
    const b = busy('正在离线渲染音频…');
    try {
      await sleep(30);
      const buf = await E.renderProject(App.project, { onlyTrackId: onlyTrack ? onlyTrack.id : null });
      const wav = encodeWAV(buf);
      b.close();
      const name = (App.project.title || 'Harmonia') + (onlyTrack ? ' - ' + onlyTrack.name : '') + '.wav';
      const path = await native.saveFile({ defaultPath: name, filters: [{ name: 'WAV 音频', extensions: ['wav'] }], data: wav });
      if (path) toast('已导出：' + path);
    } catch (err) { b.close(); toast('渲染失败：' + err.message, 'err', 4000); }
  }
  async function exportStems() {
    await ensureSamples(App.project.tracks.map(t => t.instrument), { skippable: false });
    const b = busy('正在渲染分轨…');
    try {
      const files = [];
      for (const [i, t] of App.project.tracks.entries()) {
        b.update(`正在渲染分轨 ${i + 1}/${App.project.tracks.length}：${t.name}`);
        await sleep(10);
        const buf = await E.renderProject(App.project, { onlyTrackId: t.id });
        files.push({ name: `${App.project.title || 'Harmonia'} 分轨/${String(i + 1).padStart(2, '0')} ${t.name.replace(/[\\/:*?"<>|]/g, '_')}.wav`, data: encodeWAV(buf, { normalize: false }) });
      }
      b.close();
      const dir = await native.saveMany({ files });
      if (dir) toast('分轨已导出到：' + dir);
    } catch (err) { b.close(); toast('导出失败：' + err.message, 'err', 4000); }
  }
  async function exportMidi() {
    const path = await native.saveFile({ defaultPath: (App.project.title || 'Harmonia') + '.mid', filters: [{ name: 'MIDI', extensions: ['mid'] }], data: MidiIO.exportMidi(App.project) });
    if (path) toast('已导出 MIDI：' + path);
  }
  async function exportScore() {
    if (App.tab !== 'score') { setTab('score'); await sleep(60); }
    score.render();
    const url = score.toPNG();
    const bin = atob(url.split(',')[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const path = await native.saveFile({ defaultPath: `${App.project.title} - ${App.currentTrack().name} 简谱.png`, filters: [{ name: 'PNG 图片', extensions: ['png'] }], data: arr.buffer });
    if (path) toast('简谱已导出：' + path);
  }

  // ================================================================ 工具栏事件
  function initToolbar() {
    $('#keySelect').innerHTML = T.NOTE_NAMES.map(n => `<option value="${n}">${n.replace('#', '♯')}</option>`).join('');
    $('#scaleSelect').innerHTML = Object.entries(T.SCALE_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    $('#tsSelect').innerHTML = ['2/4', '3/4', '4/4', '5/4'].map(v => `<option value="${v}">${v}</option>`).join('');
    $('#btnPlay').onclick = togglePlay;
    $('#btnStop').onclick = stopAll;
    $('#btnHome').onclick = () => App.seek(0);
    $('#btnLoop').onclick = () => { E.loop = !E.loop; syncToolbar(); };
    $('#btnMetro').onclick = () => { E.metronome = !E.metronome; syncToolbar(); };
    $('#btnRec').onclick = () => {
      const on = !$('#btnRec').classList.contains('on');
      $('#btnRec').classList.toggle('on', on);
      if (on) { toast('录制已就绪：播放时用电脑键盘 A–K 或 MIDI 键盘演奏', 'ok', 3200); if (!E.playing) togglePlay(); }
      else finishRecording();
    };
    $('#bpmInput').onchange = e => { App.project.bpm = clamp(Math.round(+e.target.value || 100), 30, 260); App.commit('修改速度'); };
    $('#barsInput').onchange = e => { App.project.bars = clamp(Math.round(+e.target.value || 16), 1, 512); App.commit('修改长度'); };
    $('#tsSelect').onchange = e => { App.project.timeSig = [+e.target.value.split('/')[0], 4]; App.commit('修改拍号'); };
    $('#scaleSelect').onchange = e => { App.project.scale = e.target.value; App.commit('修改音阶'); };
    $('#keySelect').onchange = async e => {
      const p = App.project, from = T.pcOf(p.key), to = T.pcOf(e.target.value);
      let k = ((to - from) % 12 + 12) % 12; if (k > 6) k -= 12;
      const hasNotes = p.tracks.some(t => t.notes.length && !I.BY_ID[t.instrument].drum);
      p.key = e.target.value;
      if (hasNotes && k) {
        const r = await modal({ title: '移调整首作品？', body: `<p>把所有旋律与和声轨道一起移动 ${k > 0 ? '+' : ''}${k} 个半音到 ${p.key} 调，和弦标记也会同步变化。</p>`, actions: [{ text: '只改调号', value: false }, { text: '一起移调', value: true, primary: true }] });
        if (r) {
          p.tracks.forEach(t => { if (!I.BY_ID[t.instrument].drum) t.notes.forEach(n => { n.pitch = clamp(n.pitch + k, 0, 127); }); });
          p.chords.forEach(c => { const ch = T.parseChord(c.chord); if (ch) c.chord = T.NOTE_NAMES[(ch.root + k + 12) % 12] + ch.quality + (ch.bass !== ch.root ? '/' + T.NOTE_NAMES[(ch.bass + k + 12) % 12] : ''); });
        }
      }
      App.commit('修改调性');
    };
    $('#projectTitle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    $('#projectTitle').addEventListener('blur', e => { const v = e.target.textContent.trim() || '未命名作品'; if (v !== App.project.title) { App.project.title = v; App.commit('重命名'); } });
    $('#masterVol').oninput = e => E.setMasterVolume(+e.target.value);
    $('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
    $('#btnSave').onclick = saveProject;
    $('#btnOpen').onclick = e => openMenu(e.currentTarget);
    $('#btnNew').onclick = newProjectDialog;
    $('#btnExport').onclick = e => {
      const r = e.currentTarget.getBoundingClientRect();
      showMenu(r.left - 120, r.bottom + 6, [
        { label: '导出' },
        { text: '混音 WAV 音频', icon: 'wave', action: () => exportWav() },
        { text: '分轨 WAV（Stems）', icon: 'studio', action: exportStems },
        { text: 'MIDI 文件', icon: 'piano', action: exportMidi },
        { text: '当前轨道简谱 PNG', icon: 'score', action: exportScore },
        '-',
        { text: '工程文件 (.hmproj)', icon: 'save', action: () => exportProjectFile() }
      ]);
    };
    $('#btnAddTrack').onclick = e => {
      if (App.live) return toast('AI 正在写谱，请稍候', 'err', 1500);
      const r = e.currentTarget.getBoundingClientRect();
      const items = [{ label: '选择乐器' }];
      I.categories.forEach(c => items.push({ text: `${c}（${I.LIST.filter(i => i.cat === c).length} 种）`, icon: 'plus', action: () => pickInstrumentForNewTrack(c) }));
      showMenu(r.left, r.bottom + 6, items);
    };
    // 轨道列表事件委托
    const tl = $('#trackList');
    tl.addEventListener('click', e => {
      if (App.live) {
        const lt = e.target.closest('.live-track');
        if (lt) { App.live.selId = lt.dataset.lid; App.live.pinned = true; App.live.follow = true; renderLiveTracks(); }
        return;
      }
      const el = e.target.closest('.track'); if (!el) return;
      const t = App.project.tracks.find(x => x.id === el.dataset.id); if (!t) return;
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'mute') { t.mute = !t.mute; App.commit('静音'); }
      else if (act === 'solo') { t.solo = !t.solo; App.commit('独奏'); }
      else if (act === 'more') { const r = e.target.closest('button').getBoundingClientRect(); trackMenu(t, r.right, r.bottom); }
      else if (act !== 'inst' && act !== 'vol') App.selectTrack(t.id);
    });
    tl.addEventListener('dblclick', e => { if (App.live) return; const n = e.target.closest('.track-name'); if (n) renameTrack(n); });
    tl.addEventListener('input', e => { if (App.live) return;
      if (e.target.dataset.act !== 'vol') return;
      const t = App.project.tracks.find(x => x.id === e.target.closest('.track').dataset.id);
      t.volume = +e.target.value; E.updateMix();
    });
    tl.addEventListener('change', e => { if (App.live) return;
      const t = App.project.tracks.find(x => x.id === e.target.closest('.track')?.dataset.id); if (!t) return;
      if (e.target.dataset.act === 'vol') App.commit('音量');
      if (e.target.dataset.act === 'inst') {
        const wasDrum = I.BY_ID[t.instrument].drum;
        t.instrument = e.target.value;
        App.selTrackId = t.id;
        if (wasDrum !== !!I.BY_ID[t.instrument].drum) roll.focusNotes();
        e.target.blur();
        App.commit('更换乐器');
        E.previewNote(t.instrument, I.BY_ID[t.instrument].drum ? 38 : 60, 0.8);
      }
    });
    tl.addEventListener('contextmenu', e => { if (App.live) { e.preventDefault(); return; } const el = e.target.closest('.track'); if (!el) return; e.preventDefault(); trackMenu(App.project.tracks.find(x => x.id === el.dataset.id), e.clientX, e.clientY); });
    // 编辑器
    $('#editorTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
    $('#toolSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool); });
    $('#snapSelect').onchange = e => { roll.snap = +e.target.value; roll.invalidate(); };
    $('#btnQuantize').onclick = () => roll.quantize();
    $('#btnScaleSnap').onclick = () => roll.snapToScale();
    $('#btnHumanize').onclick = () => roll.humanize();
    $('#btnChordFill').onclick = chordFill;
    $('#btnScorePng').onclick = exportScore;
    $('#panSlider').oninput = e => { App.currentTrack().pan = +e.target.value; E.updateMix(); };
    $('#panSlider').onchange = () => App.commit('声像');
    $('#revSlider').oninput = e => { App.currentTrack().reverb = +e.target.value; E.updateMix(); };
    $('#revSlider').onchange = () => App.commit('混响');
    $('#dlySlider').oninput = e => { App.currentTrack().delay = +e.target.value; E.updateMix(); };
    $('#dlySlider').onchange = () => App.commit('延迟');
    // 分隔条
    const sp = $('#splitter'), ar = $('.arrange');
    sp.addEventListener('pointerdown', e => {
      sp.setPointerCapture(e.pointerId);
      const y0 = e.clientY, h0 = ar.getBoundingClientRect().height, total = $('.studio-body').getBoundingClientRect().height;
      const mv = ev => { ar.style.height = clamp(h0 + ev.clientY - y0, 120, total - 220) + 'px'; };
      const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); };
      sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up);
    });
  }
  function setTool(t) { roll.tool = t; $$('#toolSeg button').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); }
  function setTab(tab) {
    App.tab = tab;
    $$('#editorTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    $('#rollPane').classList.toggle('hidden', tab !== 'roll');
    $('#scorePane').classList.toggle('hidden', tab !== 'score');
    $('#rollTools').classList.toggle('hidden', tab !== 'roll');
    $('#mixMini').classList.toggle('hidden', tab !== 'roll');
    $('#scoreTools').classList.toggle('hidden', tab !== 'score');
    if (tab === 'score') score.render(); else roll.resize();
  }
  function renameTrack(n) {
    n.contentEditable = 'true'; n.focus();
    document.getSelection().selectAllChildren(n);
    const t = App.project.tracks.find(x => x.id === n.closest('.track').dataset.id);
    const done = () => { n.contentEditable = 'false'; const v = n.textContent.trim(); if (v && v !== t.name) { t.name = v; App.commit('重命名轨道'); } else n.textContent = t.name; };
    n.addEventListener('blur', done, { once: true });
    n.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); n.blur(); } e.stopPropagation(); });
  }
  function pickInstrumentForNewTrack(cat) {
    const list = I.LIST.filter(i => i.cat === cat);
    setTimeout(() => {
      const r = $('#btnAddTrack').getBoundingClientRect();
      showMenu(r.left, r.bottom + 6, [{ label: cat }, ...list.map(i => ({ text: `${i.name}  ${i.en}`, icon: 'plus', action: () => {
        const t = newTrack(i.name, i.id); App.project.tracks.push(t); App.selTrackId = t.id; roll.focusNotes(); App.commit('添加轨道'); E.previewNote(i.id, i.drum ? 36 : 60, 0.8);
      } }))]);
    }, 10);
  }
  function trackMenu(t, x, y) {
    const p = App.project, idx = p.tracks.indexOf(t);
    showMenu(x, y, [
      { label: t.name },
      { text: '重命名', icon: 'pencil', action: () => renameTrack($(`.track[data-id="${t.id}"] .track-name`)) },
      { text: '复制轨道', icon: 'plus', action: () => { const c = JSON.parse(JSON.stringify(t)); c.id = AI.newId(); c.name += ' 副本'; p.tracks.splice(idx + 1, 0, c); App.commit('复制轨道'); } },
      { text: '用和弦生成织体…', icon: 'chord', action: () => { App.selectTrack(t.id); chordFill(); } },
      { text: '让 AI 改写这一轨', icon: 'spark', action: () => { setAiMode('edit'); $('#aiInput').value = `请只改写「${t.name}」这一轨（${I.BY_ID[t.instrument].name}），让它`; $('#aiInput').focus(); } },
      { text: '导出此轨 WAV', icon: 'export', action: () => exportWav(t) },
      '-',
      { text: '上移', icon: 'undo', action: () => { if (idx > 0) { p.tracks.splice(idx, 1); p.tracks.splice(idx - 1, 0, t); App.commit('移动轨道'); } } },
      { text: '下移', icon: 'redo', action: () => { if (idx < p.tracks.length - 1) { p.tracks.splice(idx, 1); p.tracks.splice(idx + 1, 0, t); App.commit('移动轨道'); } } },
      { text: '清空音符', icon: 'close', action: () => { t.notes = []; App.commit('清空轨道'); } },
      { text: '删除轨道', icon: 'trash', danger: true, action: () => { if (p.tracks.length <= 1) return toast('至少保留一个轨道', 'err'); p.tracks.splice(idx, 1); if (App.selTrackId === t.id) App.selTrackId = p.tracks[Math.max(0, idx - 1)].id; roll.focusNotes(); App.commit('删除轨道'); } }
    ]);
  }
  async function chordFill() {
    const p = App.project, t = App.currentTrack(), bpb = p.timeSig[0];
    if (I.BY_ID[t.instrument].drum) return toast('鼓组轨道无法生成和弦织体', 'err');
    const cur = p.chords.length ? p.chords.map(c => c.dur === bpb ? c.chord : `${c.chord}:${c.dur}`).join(' ') : (T.MINORISH.has(p.scale) ? 'i VI III VII' : 'I V vi IV');
    const styles = [['pad', '柱式长音（铺底）'], ['arpeggio', '八分琶音'], ['arpeggio16', '十六分琶音'], ['broken', '分解和弦（阿尔贝蒂）'], ['ballad', '抒情钢琴'], ['strum', '吉他扫弦'], ['stab', '反拍切音'], ['bassline', '低音线'], ['bass8', '八分低音'], ['octaveBass', '八度跳跃低音'], ['walking', '爵士行走低音']];
    const r = await modal({
      title: '和弦织体生成',
      body: `<p>输入和弦进行（空格分隔，每个和弦默认占一小节；可用 <b>Am7:2</b> 指定拍数，也可以用罗马数字 <b>I V vi IV</b>）。不够长时会循环到整首曲子结束。</p>
        <div class="form"><label>和弦进行<input id="mdChords" value="${esc(cur)}" /></label>
        <label>织体<select id="mdStyle" class="inst-select" style="height:34px">${styles.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" id="mdReplace" checked /> 替换本轨已有音符</label></div>`,
      actions: [{ text: '取消', value: null }, { text: '生成', primary: true, value: back => ({ chords: back.querySelector('#mdChords').value, style: back.querySelector('#mdStyle').value, replace: back.querySelector('#mdReplace').checked }) }],
      onOpen: back => { const lowish = I.BY_ID[t.instrument].range[1] < 70 || /bass|cello/i.test(t.instrument); back.querySelector('#mdStyle').value = lowish ? 'bassline' : (t.instrument === 'guitar' ? 'strum' : 'pad'); }
    });
    if (!r) return;
    const tokens = r.chords.split(/[\s|,，]+/).filter(Boolean);
    if (!tokens.length) return;
    const list = [];
    let cursor = 0, i = 0;
    const total = p.bars * bpb;
    while (cursor < total && i < 4096) {
      const tok = tokens[i % tokens.length]; i++;
      const [sym, beats] = tok.split(':');
      const ch = T.parseChord(sym, p.key, p.scale);
      const d = beats ? +beats : bpb;
      if (ch) list.push({ start: cursor, dur: Math.min(d, total - cursor), chord: ch.name });
      cursor += d;
      if (!ch && i > tokens.length * 2 && !list.length) break;
    }
    if (!list.length) return toast('无法识别和弦进行', 'err');
    p.chords = list;
    const notes = T.expandChords(list, r.style, { key: p.key, scale: p.scale, beatsPerBar: bpb, velocity: 0.68, center: /bass|walking/i.test(r.style) ? 40 : (I.BY_ID[t.instrument].range[0] > 50 ? 66 : 60) });
    t.notes = (r.replace ? [] : t.notes).concat(notes).sort((a, b) => a.start - b.start);
    roll.focusNotes();
    App.commit('和弦织体');
    toast(`已生成 ${notes.length} 个音符`);
  }

  // ================================================================ 项目库视图
  const EMPTY_PROJECT = () => ({ title: '未命名作品', bpm: 100, key: 'C', scale: 'major', bars: 16, tracks: [newTrack('主旋律', 'piano', AI.PALETTE[0]), newTrack('伴奏', 'strings', AI.PALETTE[1]), newTrack('低音', 'bass', AI.PALETTE[2]), newTrack('鼓组', 'drums', AI.PALETTE[3])] });
  async function newProjectDialog() {
    const r = await modal({ title: '新建作品', body: '<p>当前作品已自动保存，可以随时在「项目」里打开。</p>', actions: [{ text: '取消', value: null }, { text: '离线算法作曲', value: 'gen' }, { text: '空白作品', value: 'blank', primary: true }] });
    if (r === 'blank') { loadProject(EMPTY_PROJECT(), { asNew: true }); setView('studio'); }
    else if (r === 'gen') localGenerate();
  }
  async function openLibraryProject(id, { silent = false } = {}) {
    if (App.project && id === App.project.id) { setView('studio'); return true; }
    let r = null;
    try { r = await native.libLoad('projects', id); } catch (_) {}
    if (!r || !r.data) { if (!silent) toast('无法打开这个作品，文件可能已损坏', 'err'); return false; }
    r.data.id = id;
    loadProject(r.data, { fresh: true });
    setView('studio');
    if (!silent) toast('已打开：' + App.project.title);
    return true;
  }
  async function openMenu(anchor) {
    let list = [];
    try { list = await native.libList('projects'); } catch (_) {}
    const recent = list.filter(x => !App.project || x.id !== App.project.id).slice(0, 6);
    const r = anchor.getBoundingClientRect();
    showMenu(r.left - 100, r.bottom + 6, [
      { text: '项目库…', icon: 'projects', action: () => setView('projects') },
      { text: '打开文件（.hmproj / MIDI）…', icon: 'folder', action: openProject },
      ...(recent.length ? ['-', { label: '最近的作品' }, ...recent.map(p => ({ text: `${p.title || '未命名作品'}　${relTime(p.updated)}`, icon: 'doc', action: () => openLibraryProject(p.id) }))] : [])
    ]);
  }
  function drawThumb(cv, meta) {
    const dpr = devicePixelRatio || 1, w = cv.clientWidth || 260, h = cv.clientHeight || 84;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = roll.theme;
    g.fillStyle = th['roll-row'] || '#1c1c20'; g.fillRect(0, 0, w, h);
    const bars = meta.bars || 16;
    g.fillStyle = th['roll-line'] || 'rgba(255,255,255,.05)';
    const step = bars > 32 ? 8 : 4;
    for (let b = step; b < bars; b += step) g.fillRect(Math.round(b / bars * w), 0, 1, h);
    const pv = meta.preview || { c: [], n: [] };
    pv.n.forEach(([x, y, ci, dw]) => {
      g.fillStyle = __hexA(pv.c[ci] || '#0A84FF', 0.9);
      g.fillRect(6 + x / 1000 * (w - 12), 6 + y / 100 * (h - 14), Math.max(1.5, (dw || 6) / 1000 * (w - 12)), 2);
    });
    if (!pv.n.length) { g.fillStyle = th['text-3'] || '#777'; g.font = `12px ${roll.ff}`; g.textAlign = 'center'; g.fillText('空白作品', w / 2, h / 2 + 4); }
  }
  async function renderProjects() {
    let list = [];
    try { list = await native.libList('projects'); } catch (_) {}
    const q = $('#projSearch').value.trim().toLowerCase();
    const sort = $('#projSort').value;
    let items = list.filter(p => !q || (p.title || '').toLowerCase().includes(q));
    if (sort === 'title') items.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-CN'));
    else if (sort === 'created') items.sort((a, b) => (b.created || 0) - (a.created || 0));
    const curId = App.project && App.project.id;
    $('#projCount').textContent = `共 ${list.length} 个作品`;
    $('#projGrid').innerHTML = items.length ? items.map(p => `
      <div class="proj-card ${p.id === curId ? 'cur' : ''}" data-id="${p.id}">
        <canvas class="proj-thumb"></canvas>
        <div class="proj-info">
          <div class="proj-row"><div class="proj-title" title="${esc(p.title)}">${esc(p.title || '未命名作品')}</div>${p.id === curId ? '<span class="tag cur-tag">当前</span>' : ''}<button class="icon-btn" data-act="more" title="更多"><svg><use href="#i-more"/></svg></button></div>
          <div class="proj-meta">${esc((p.key || 'C').replace('#', '♯'))} ${T.MINORISH.has(p.scale) ? '小调' : '大调'} · ${p.bpm || 100} BPM · ${p.bars || 0} 小节 · ${p.tracks || 0} 轨 · ${p.notes || 0} 个音符</div>
          <div class="proj-time">修改于 ${esc(relTime(p.updated))}</div>
        </div>
      </div>`).join('') : `<div class="empty-tip big">${q ? '没有匹配的作品' : '还没有作品。点击「新建工程」开始创作。'}</div>`;
    const byId = Object.fromEntries(list.map(p => [p.id, p]));
    $$('#projGrid .proj-card').forEach(c => drawThumb(c.querySelector('canvas'), byId[c.dataset.id]));
  }
  async function loadProjectData(id) {
    if (App.project && id === App.project.id) return JSON.parse(JSON.stringify(App.project));
    const r = await native.libLoad('projects', id);
    return r && r.data ? r.data : null;
  }
  function projectCardMenu(id, x, y) {
    showMenu(x, y, [
      { text: '打开', icon: 'folder', action: () => openLibraryProject(id) },
      { text: '重命名', icon: 'pencil', action: async () => {
        const cur = (await native.libList('projects')).find(p => p.id === id);
        const v = await modal({ title: '重命名作品', body: '<div class="form"><label>名称<input id="mdName" /></label></div>', actions: [{ text: '取消', value: null }, { text: '确定', primary: true, value: b => b.querySelector('#mdName').value.trim() }], onOpen: b => { const i = b.querySelector('#mdName'); i.value = cur ? cur.title : ''; i.focus(); i.select(); } });
        if (!v) return;
        if (App.project && App.project.id === id) { App.project.title = v; $('#projectTitle').textContent = v; App.commit('重命名'); await saveNow(); }
        else { const d = await loadProjectData(id); if (!d) return; d.title = v; d.id = id; await native.libSave('projects', id, projectMeta(ensure(d)), d); }
        renderProjects();
      } },
      { text: '创建副本', icon: 'plus', action: async () => {
        const d = await loadProjectData(id); if (!d) return toast('读取失败', 'err');
        d.id = newPid(); d.created = Date.now(); d.title = (d.title || '未命名作品') + ' 副本';
        const p = ensure(d);
        await native.libSave('projects', p.id, projectMeta(p), p);
        renderProjects(); toast('已创建副本：' + p.title);
      } },
      { text: '导出工程文件', icon: 'export', action: async () => { const d = await loadProjectData(id); if (d) exportProjectFile(d); } },
      '-',
      { text: '删除', icon: 'trash', danger: true, action: async () => {
        const ok = await modal({ title: '删除这个作品？', body: '<p>作品文件会被移到系统回收站，需要时可以从回收站还原。</p>', actions: [{ text: '取消', value: false }, { text: '删除', value: true, primary: true }] });
        if (!ok) return;
        const wasCur = App.project && App.project.id === id;
        await native.libDelete('projects', id);
        if (wasCur) {
          App.dirty = false; clearTimeout(saveTimer);
          const rest = await native.libList('projects');
          if (!(rest[0] && await openLibraryProject(rest[0].id, { silent: true }))) loadProject(EMPTY_PROJECT(), { asNew: true });
          setView('projects');
        }
        renderProjects(); toast('已移到回收站');
      } }
    ]);
  }
  function initProjects() {
    $('#projSearch').oninput = renderProjects;
    $('#projSort').onchange = renderProjects;
    $('#btnProjNew').onclick = newProjectDialog;
    $('#btnProjImport').onclick = openProject;
    $('#btnProjDir').onclick = () => native.libOpenDir && native.libOpenDir('projects');
    $('#projGrid').addEventListener('click', e => {
      const c = e.target.closest('.proj-card'); if (!c) return;
      const more = e.target.closest('[data-act="more"]');
      if (more) { const r = more.getBoundingClientRect(); projectCardMenu(c.dataset.id, r.right - 180, r.bottom + 4); return; }
      openLibraryProject(c.dataset.id);
    });
    $('#projGrid').addEventListener('contextmenu', e => { const c = e.target.closest('.proj-card'); if (!c) return; e.preventDefault(); projectCardMenu(c.dataset.id, e.clientX, e.clientY); });
  }

  // ================================================================ 视图切换 & 外观
  function setView(v) {
    App.view = v;
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    if (v === 'studio') { requestAnimationFrame(() => { roll.resize(); arrange.resize(); }); }
    if (v === 'analyze' && App.analysis) setTimeout(drawAnalysis, 30);
    if (v === 'projects') { if (App.dirty) saveNow(); renderProjects(); }
  }
  function applyTheme(mode) {
    document.body.classList.toggle('theme-dark', mode !== 'light');
    document.body.classList.toggle('theme-light', mode === 'light');
    $$('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.theme === mode));
    native.setTheme(mode === 'light' ? 'light' : 'dark');
    setTimeout(() => { roll.refreshTheme(); arrange.invalidate(); if (App.tab === 'score') score.render(); if (App.analysis) drawAnalysis(); }, 30);
  }
  function applyAccent(hex) {
    const n = parseInt(hex.slice(1), 16);
    document.documentElement.style.setProperty('--accent', hex);
    document.documentElement.style.setProperty('--accent-rgb', `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`);
    $$('.swatch').forEach(s => s.classList.toggle('on', s.dataset.c === hex));
    setTimeout(() => roll.refreshTheme(), 20);
  }
  async function saveSettings() { await native.setSettings(App.settings); }

  // ================================================================ AI 面板
  const CHIPS = {
    new: ['温暖治愈的流行抒情，前奏-主歌-副歌-尾奏，副歌有明显高潮，32 小节', '雨夜 Lo-fi，电钢琴主奏，85 BPM，24 小节', '中国风：古筝琶音、竹笛主旋律、二胡对位，五声音阶', '电影配乐：弦乐、铜管、合唱，从安静逐渐推向高潮', 'C 大调钢琴独奏慢板，适合睡前', '电子舞曲，128 BPM，强劲的合成贝斯', '爵士：萨克斯主奏、电钢琴、行走低音', '轻快的流行，木吉他扫弦，副歌好记', '巴洛克风格，小提琴与大提琴对位'],
    edit: ['旋律加入切分和长短对比，副歌抬高音区形成高潮', '加一条与主旋律呼应的对位副旋律', '副歌加厚：八度叠加、弦乐长音和琶音', '和声更丰富：加入七和弦、挂留和副属和弦', '加入鼓过门和段落之间的力度起伏', '主旋律改得更抒情'],
    addTrack: ['加一个与主旋律对位的大提琴声部', '加一条律动感强的贝斯', '加鼓组：主歌轻、副歌重', '加一层弦乐铺底', '加古筝琶音点缀'],
    extend: ['续写 8 小节副歌，形成全曲高潮', '续写安静的尾奏，结束在主和弦', '续写桥段，转到关系小调再回来'],
    chat: ['解释当前作品的和声进行', '给三个改编方向', '主旋律有哪些可以改进的地方', '起几个曲名']
  };
  function setAiMode(m) {
    App.aiMode = m;
    $$('#aiModes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    $('#chips').innerHTML = (CHIPS[m] || []).map(c => `<button class="chip">${esc(c)}</button>`).join('');
    const ph = { new: '描述你的创作思路……例如：雨夜城市里一段温柔的 Lo-fi，电钢琴主奏，85 BPM，24 小节', edit: '告诉 AI 如何修改当前作品……', addTrack: '想加一个什么样的声部？', extend: '续写的方向（可留空）……', chat: '和 AI 聊聊音乐……' };
    $('#aiInput').placeholder = ph[m] || '';
  }
  function updateModelBadge() { $('#aiModel').textContent = App.settings.model ? App.settings.model : '未配置 · 点击设置'; }
  // ================================================================ AI 对话：记录、渲染、发送
  const MODE_LABEL = { new: '新建创作', edit: '修改', addTrack: '添加声部', extend: '续写', chat: '对话', analyze: '音乐理解' };
  function relTime(ts) {
    if (!ts) return '';
    const d = Date.now() - ts;
    if (d < 60e3) return '刚刚';
    if (d < 3600e3) return Math.floor(d / 60e3) + ' 分钟前';
    const dt = new Date(ts), now = new Date();
    const hm = String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
    if (dt.toDateString() === now.toDateString()) return '今天 ' + hm;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (dt.toDateString() === y.toDateString()) return '昨天 ' + hm;
    return (dt.getFullYear() === now.getFullYear() ? '' : dt.getFullYear() + '年') + (dt.getMonth() + 1) + '月' + dt.getDate() + '日';
  }
  const emptyConv = () => ({ id: newCid(), title: '新对话', created: Date.now(), messages: [] });
  function renderWelcome() {
    const el = document.createElement('div');
    el.className = 'msg ai welcome';
    el.innerHTML = '<div class="bubble">描述你想要的音乐：风格、情绪、主奏乐器、速度和长度。AI 会用内置乐器生成多轨编曲，生成后可以在钢琴卷帘和简谱里继续修改。</div>';
    $('#chatLog').appendChild(el);
  }
  function addMsg(role, html) {
    const w = $('#chatLog .welcome'); if (w) w.remove();
    const el = document.createElement('div');
    el.className = 'msg ' + role;
    el.innerHTML = `<div class="bubble">${html}</div>`;
    $('#chatLog').appendChild(el);
    $('#chatLog').scrollTop = 1e9;
    return el;
  }
  function splitReply(text) {
    const i = text.search(/```|\{\s*"(title|tracks|bpm)"/);
    return i >= 0 ? { prose: text.slice(0, i).trim(), code: text.slice(i) } : { prose: text.trim(), code: '' };
  }
  function thinkBlock(text, secs, open) {
    const d = document.createElement('details');
    d.className = 'think';
    if (open) d.open = true;
    d.innerHTML = `<summary><svg><use href="#i-bulb"/></svg><span class="think-sum"></span></summary><div class="think-body"></div>`;
    d.querySelector('.think-sum').textContent = `思考过程${secs ? ' · ' + secs + ' 秒' : ''} · ${text.length} 字`;
    d.querySelector('.think-body').textContent = text;
    return d;
  }
  /** 渲染一条已完成的消息；opts.result 为本轮刚应用的结果（用于显示「播放 / 撤销」） */
  function renderMessage(m, opts = {}) {
    if (m.role === 'user') return addMsg('user', esc(m.display || m.text || '（续写）') + `<div class="msg-mode">${MODE_LABEL[m.mode] || ''}</div>`);
    const el = addMsg('ai', '');
    const bubble = el.querySelector('.bubble');
    if (m.think) el.insertBefore(thinkBlock(m.think, m.thinkSecs), bubble);
    if (m.error) bubble.innerHTML = `<span class="err-text">请求失败：${esc(m.error)}</span><br/><span class="hint">请检查「设置」里的接口地址、API Key、模型名称和网络连接。</span>`;
    else bubble.textContent = m.prose || (m.aborted ? '（已停止）' : m.json ? '（已生成乐谱）' : '');
    if (!m.prose && !m.error && !m.aborted && !m.json) bubble.remove();
    if (m.notice) { const n = document.createElement('div'); n.className = 'code-chip warn'; n.textContent = m.notice; el.appendChild(n); }
    if (m.noJson) { const n = document.createElement('div'); n.className = 'code-chip warn'; n.textContent = '没有解析到乐谱数据。可以重试，或换一个能力更强的模型。'; el.appendChild(n); }
    if (m.applyError) { const n = document.createElement('div'); n.className = 'code-chip err'; n.textContent = '应用失败：' + m.applyError; el.appendChild(n); }
    if (m.enhanced && m.enhanced.length) { const n = document.createElement('div'); n.className = 'code-chip'; n.textContent = '编曲增强：' + m.enhanced.join('、'); n.title = '可以在「设置 → AI 服务 → 编曲增强」中调整或关闭'; el.appendChild(n); }
    if (m.json) {
      const apply = document.createElement('div');
      apply.className = 'apply';
      el.appendChild(apply);
      const btn = (txt, primary, fn) => { const b = document.createElement('button'); b.className = 'mini-btn' + (primary ? ' accent' : ''); b.textContent = txt; b.onclick = fn; apply.appendChild(b); return b; };
      const r = opts.result;
      if (r && r.applied) {
        btn('播放', true, () => { App.seek(0); if (!E.playing) togglePlay(); });
        if (r.kind === 'new' && r.prevId) btn('回到之前的作品', false, () => openLibraryProject(r.prevId));
        else if (r.before >= 0) btn('撤销本次生成', false, () => { if (App.project.id === r.projectId && App.hIndex > r.before) { App.hIndex = r.before; restore(); toast('已撤销'); } else toast('当前作品已切换，无法撤销', 'err'); });
      } else {
        const run = mode => { try { const json = JSON.parse(m.json); const res = applyComposition(json, mode); if (res.applied) { setView('studio'); App.seek(0); } } catch (err) { toast('应用失败：' + err.message, 'err', 4000); } };
        if (m.mode === 'addTrack') btn('添加到当前作品', true, () => run('addTrack'));
        else if (m.mode === 'extend') btn('续写到当前作品', true, () => run('extend'));
        else btn('应用为新作品', true, () => run('new'));
      }
    }
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = [m.model, m.secs ? m.secs + 's' : '', m.thinkOn ? '思考' : '', m.aborted ? '已中止' : '', m.projectTitle ? '《' + m.projectTitle + '》' : ''].filter(Boolean).join(' · ');
    el.appendChild(meta);
    return el;
  }
  function renderConversation() {
    $('#chatLog').innerHTML = '';
    const c = App.conv;
    if (!c.messages.length) renderWelcome();
    else c.messages.forEach(m => renderMessage(m));
    $('#convTitle').textContent = c.title || '新对话';
    $('#convTitle').title = c.title || '';
    $('#chatLog').scrollTop = 1e9;
  }
  function convContext() {
    const ms = App.conv.messages, out = [];
    for (let i = 0; i < ms.length - 1; i++) {
      const u = ms[i], a = ms[i + 1];
      if (u.role !== 'user' || a.role !== 'assistant' || a.error) continue;
      out.push({ role: 'user', content: (u.text || u.display || MODE_LABEL[u.mode] || '').slice(0, 600) });
      out.push({ role: 'assistant', content: ((a.prose || '').slice(0, 1200) + (a.json ? '\n[已输出乐谱 JSON]' : '')) || '（已输出乐谱）' });
      i++;
    }
    return out.slice(-6);
  }
  async function saveConv() {
    const c = App.conv;
    if (!c || !c.messages.length) return;
    const lastUser = [...c.messages].reverse().find(m => m.role === 'user');
    const meta = { title: c.title, created: c.created, count: c.messages.length, preview: (lastUser && (lastUser.display || lastUser.text) || '').slice(0, 60) };
    try { await native.libSave('chats', c.id, meta, c); } catch (e) { reportError('保存对话失败', e); }
    if (App.settings.lastConvId !== c.id) { App.settings.lastConvId = c.id; saveSettings(); }
    if (!$('#convPanel').classList.contains('hidden')) renderConvList();
  }
  function newConversation({ silent } = {}) {
    if (AI.busy()) { toast('AI 正在回答，请先停止', 'err'); return; }
    App.conv = emptyConv();
    renderConversation();
    closeConvPanel();
    if (App.settings.lastConvId) { App.settings.lastConvId = null; saveSettings(); }
    if (!silent) { $('#aiInput').focus(); }
  }
  async function openConversation(id) {
    if (AI.busy()) { toast('AI 正在回答，请先停止', 'err'); return; }
    const r = await native.libLoad('chats', id);
    if (!r || !r.data) { toast('这条对话已无法打开', 'err'); return; }
    App.conv = Object.assign(emptyConv(), r.data, { id });
    renderConversation();
    closeConvPanel();
    if (App.settings.lastConvId !== id) { App.settings.lastConvId = id; saveSettings(); }
  }
  function closeConvPanel() { $('#convPanel').classList.add('hidden'); $('#btnConvHistory').classList.remove('on'); }
  async function renderConvList() {
    const list = await native.libList('chats');
    const q = $('#convSearch').value.trim().toLowerCase();
    const items = list.filter(c => !q || (c.title || '').toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q));
    $('#convList').innerHTML = items.length ? items.map(c => `
      <div class="conv-item ${App.conv && c.id === App.conv.id ? 'on' : ''}" data-id="${c.id}">
        <div class="ci-main"><div class="ci-title">${esc(c.title || '新对话')}</div><div class="ci-sub">${esc(relTime(c.updated))} · ${c.count || 0} 条${c.preview ? ' · ' + esc(c.preview) : ''}</div></div>
        <button class="icon-btn" data-act="del" title="删除"><svg><use href="#i-trash"/></svg></button>
      </div>`).join('') : `<div class="empty-tip">${q ? '没有匹配的对话' : '还没有历史对话'}</div>`;
  }
  function updateThinkBtn() {
    const on = !!App.settings.thinking;
    const style = AI.detectThinkStyle(App.settings);
    const b = $('#btnThink');
    b.classList.toggle('on', on);
    const eff = { low: '轻度', medium: '标准', high: '深度' }[App.settings.thinkEffort || 'medium'];
    b.title = `思考模式：${on ? '开（' + eff + '）' : '关'}\n参数格式：${AI.THINK_STYLES[style]}${style === 'none' ? '\n当前格式不会发送开关参数，是否思考由模型决定' : ''}\n点击切换`;
  }

  // ================================================================ AI 实时写谱：音符飞入轨道
  const LIVE_MODES = ['new', 'edit', 'addTrack', 'extend'];
  function liveBase(mode) {
    const p = App.project;
    if (mode === 'new' || mode === 'edit') return Object.assign({}, p, { tracks: [], chords: mode === 'edit' ? p.chords : [] });
    return Object.assign({}, p, { tracks: p.tracks.slice() });
  }
  function startLive(mode) {
    App.live = { mode, births: new Map(), lastBirth: {}, queueEnd: 0, project: liveBase(mode), selId: null, follow: true, pinned: false, writing: new Set(), els: new Map(), landed: 0, total: 0, tracksNew: 0 };
    roll.sel.clear();
    $('#trackList').innerHTML = '';
    $('#trackList').classList.add('live');
    $('.arrange').classList.add('writing');
    const b = $('#liveBadge'); b.classList.remove('hidden');
    b.textContent = { new: 'AI 正在写谱', edit: 'AI 正在改写', addTrack: 'AI 正在加声部', extend: 'AI 正在续写' }[mode];
    renderLiveTracks(); syncLiveToolbar();
  }
  function resetLive() {
    const L = App.live; if (!L) return;
    L.births.clear(); L.lastBirth = {}; L.queueEnd = 0; L.selId = null; L.pinned = false; L.follow = true;
    L.project = liveBase(L.mode);
    $('#trackList').innerHTML = ''; L.els = new Map();
    renderLiveTracks();
  }
  /** 用最新解析到的（半截）乐谱更新预览 */
  function liveApplyJSON(json) {
    const L = App.live; if (!L || !json || typeof json !== 'object') return;
    let prj;
    try { prj = LiveFX.buildPreview(json, L.mode, App.project); } catch (e) { return; }
    const now = performance.now();
    const fresh = LiveFX.schedule(L, prj, now);
    L.project = prj;
    if (fresh.length && !L.pinned) L.selId = fresh[fresh.length - 1][0].id;
    if (!L.selId || !prj.tracks.some(t => t.id === L.selId)) L.selId = prj.tracks.length ? prj.tracks[prj.tracks.length - 1].id : null;
    if (fresh.length && App.view !== 'studio') setView('studio');
    renderLiveTracks(); syncLiveToolbar();
    arrange.invalidate(); roll.invalidate();
  }
  function renderLiveTracks() {
    const L = App.live; if (!L) return;
    const list = $('#trackList');
    const ids = new Set();
    L.project.tracks.forEach((t, i) => {
      ids.add(t.id);
      let el = L.els.get(t.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'track live-track' + (/^(lv|enh)/.test(String(t.id)) ? ' enter' : '');
        el.dataset.lid = t.id;
        el.innerHTML = '<div class="track-row"><div class="track-name"></div><span class="lt-count"></span></div><div class="track-row"><span class="lt-inst"></span><span class="lt-bar"><i></i></span></div>';
        L.els.set(t.id, el);
      }
      if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null);
      el.style.setProperty('--c', t.color);
      el.querySelector('.track-name').textContent = t.name;
      el.querySelector('.lt-inst').textContent = I.BY_ID[I.resolve(t.instrument)].name;
      el.classList.toggle('sel', t.id === (App.viewTrack() || {}).id);
    });
    L.els.forEach((el, id) => { if (!ids.has(id)) { el.remove(); L.els.delete(id); } });
  }
  let liveTickAt = 0;
  function liveTick(now) {
    const L = App.live;
    if (!L || now - liveTickAt < 80) return;
    liveTickAt = now;
    let landedNew = 0, totalNew = 0, tracksNew = 0;
    L.writing = new Set();
    L.project.tracks.forEach(t => {
      let landed = 0, has = false;
      t.notes.forEach(n => {
        if (!n._k) { landed++; return; }
        has = true; totalNew++;
        const b = L.births.get(n._k);
        if (b == null || b + LiveFX.DUR * 0.6 <= now) { landed++; landedNew++; }
      });
      if (has) tracksNew++;
      if ((L.lastBirth[t.id] || -1e9) > now - 500) L.writing.add(t.id);
      const el = L.els.get(t.id);
      if (el) {
        const c = el.querySelector('.lt-count'), txt = landed + ' 个音符';
        if (c.textContent !== txt) c.textContent = txt;
        el.classList.toggle('writing', L.writing.has(t.id));
      }
    });
    L.landed = landedNew; L.total = totalNew; L.tracksNew = tracksNew;
    const b = $('#liveBadge');
    const head = { new: 'AI 正在写谱', edit: 'AI 正在改写', addTrack: 'AI 正在加声部', extend: 'AI 正在续写' }[L.mode];
    const txt = totalNew ? `${head} · ${tracksNew} 轨 · ${landedNew} 个音符` : head;
    if (b.textContent !== txt) b.textContent = txt;
    const vt = App.viewTrack();
    if (vt && L._lastSel !== vt.id) { L._lastSel = vt.id; renderLiveTracks(); syncLiveToolbar(); }
  }
  function syncLiveToolbar() {
    const L = App.live; if (!L) return;
    const p = L.project;
    if (L.mode === 'new' || L.mode === 'edit') {
      if (document.activeElement !== $('#bpmInput')) $('#bpmInput').value = p.bpm;
      $('#keySelect').value = p.key; $('#scaleSelect').value = p.scale; $('#tsSelect').value = p.timeSig[0] + '/4';
    }
    if (document.activeElement !== $('#barsInput')) $('#barsInput').value = p.bars;
    const t = App.viewTrack();
    $('#editorTrackName').innerHTML = t
      ? `<i style="background:${t.color}"></i><span class="et">${esc(t.name)} <em>· ${I.BY_ID[I.resolve(t.instrument)].name} · 写入中</em></span>`
      : `<span class="et"><em>等待 AI 写入音符…</em></span>`;
  }
  function liveChipText(code) {
    const L = App.live;
    return L && L.total ? `正在写谱 · ${L.tracksNew} 轨 · ${L.landed} 个音符` : `正在生成乐谱… ${code.length} 字符`;
  }
  /** 写谱结束：等最后一批音符落位，然后退出预览；返回用于无缝衔接的视图状态 */
  async function finishLive(json, el) {
    const L = App.live; if (!L) return null;
    if (json) {
      liveApplyJSON(json);
      if ((L.mode === 'new' || L.mode === 'edit') && enhanceLevel() !== 'off') {
        try {
          const rep = Enhance.apply(L.project, { level: enhanceLevel(), mark: true });
          if (rep.length) { LiveFX.schedule(L, L.project, performance.now() + 120); renderLiveTracks(); arrange.invalidate(); const b = $('#liveBadge'); if (b) b.textContent = '编曲增强中…'; }
        } catch (e) { reportError('预览编曲增强失败', e); }
      }
      const chip = el && el.querySelector('.code-chip');
      if (chip) chip.textContent = '正在落笔…';
      const wait = Math.min(2600, Math.max(0, L.queueEnd + LiveFX.DUR + LiveFX.FLASH * 0.5 - performance.now()));
      if (wait > 0) await sleep(wait);
    }
    const t = App.viewTrack();
    const cap = { selName: t && t.name, sx: roll.scrollX, sy: roll.scrollY, had: L.births.size > 0 };
    App.live = null;
    $('#trackList').classList.remove('live');
    $('.arrange').classList.remove('writing');
    $('#liveBadge').classList.add('hidden');
    return cap;
  }
  function restoreLiveView(cap, applied) {
    if (cap && applied && cap.had) {
      const t = App.project.tracks.find(x => x.name === cap.selName);
      if (t) App.selTrackId = t.id;
      roll.scrollX = cap.sx; roll.scrollY = cap.sy; roll.clampScroll();
    }
    refreshAll(); arrange.resize(); roll.invalidate();
  }

  async function sendAI(textOverride, modeOverride, extra) {
    if (AI.busy()) { AI.abort(); return; }
    const mode = modeOverride || App.aiMode;
    const text = (textOverride ?? $('#aiInput').value).trim();
    if (!text && (mode === 'new' || mode === 'edit' || mode === 'addTrack' || mode === 'chat')) { $('#aiInput').focus(); return toast('先写下你的创作思路吧', 'err', 1600); }
    if (!App.settings.baseURL || !App.settings.model) {
      const r = await modal({ title: '还没有连接 AI 模型', body: '<p>在「设置」中填写 AI 服务的接口地址、API Key 和模型名称就能开始 AI 作曲，支持 DeepSeek、通义千问、Kimi、智谱、OpenAI、Ollama 等。<br/>也可以先用「离线作曲」体验。</p>', actions: [{ text: '离线作曲', value: 'local' }, { text: '去设置', value: 'set', primary: true }] });
      if (r === 'set') setView('settings'); else if (r === 'local') localGenerate();
      return;
    }
    closeConvPanel();
    if (!textOverride) $('#aiInput').value = '';
    const conv = App.conv;
    const history = convContext();
    const userMsg = { role: 'user', text, display: extra?.display || '', mode, ts: Date.now() };
    conv.messages.push(userMsg);
    if (!conv.title || conv.title === '新对话') { conv.title = (extra?.display || text || MODE_LABEL[mode]).replace(/\s+/g, ' ').slice(0, 28); $('#convTitle').textContent = conv.title; }
    renderMessage(userMsg);

    // ---- 流式显示：思考过程 + 正文
    const el = addMsg('ai', '<span class="typing"><i></i><i></i><i></i></span>');
    const bubble = el.querySelector('.bubble');
    const tb = thinkBlock('', 0, true); tb.classList.add('live', 'hidden');
    el.insertBefore(tb, bubble);
    const tbSum = tb.querySelector('.think-sum'), tbBody = tb.querySelector('.think-body');
    $('#aiPanel').classList.add('busy');
    $('#btnSend').classList.add('stop');
    $('#btnSend').innerHTML = '<svg><use href="#i-stop"/></svg>';
    const messages = AI.buildMessages(mode, text, App.project, history, extra);
    const liveOn = LIVE_MODES.includes(mode) && App.settings.liveWrite !== false;
    if (liveOn) startLive(mode);
    let lastLive = 0;
    let full = '', thinkAcc = '', pending = false, tThink = 0, tAnswer = 0, collapsed = false;
    const t0 = performance.now();
    const paint = () => {
      pending = false;
      const st = AI.splitThink(full);
      const think = thinkAcc + st.think;
      const { prose, code } = splitReply(st.answer);
      const answering = !!(prose || code) && !st.open;
      if (liveOn && code && App.live) {
        const tNow = performance.now();
        if (tNow - lastLive > 110) { lastLive = tNow; let pj = null; try { pj = AI.extractJSON(code); } catch (_) {} if (pj) liveApplyJSON(pj); }
      }
      if (think) {
        tb.classList.remove('hidden');
        tbBody.textContent = think.length > 20000 ? '…' + think.slice(-20000) : think;
        tbSum.textContent = answering ? `思考过程 · ${((tAnswer - tThink) / 1000).toFixed(1)} 秒 · ${think.length} 字` : `正在思考… ${think.length} 字`;
        if (!answering) tbBody.scrollTop = 1e9;
        if (answering && !collapsed) { collapsed = true; tb.open = false; }
      }
      if (answering || !think) bubble.innerHTML = esc(prose) + (code ? `<div class="code-chip${App.live && App.live.total ? ' live-chip' : ''}">${liveChipText(code)}</div>` : '') + (!prose && !code ? '<span class="typing"><i></i><i></i><i></i></span>' : '');
      else bubble.innerHTML = '';
      $('#chatLog').scrollTop = 1e9;
    };
    const kick = () => { if (!pending) { pending = true; requestAnimationFrame(paint); } };
    let res;
    try {
      res = await AI.chat(App.settings, messages,
        d => { full += d; if (!tAnswer && d.trim()) tAnswer = performance.now(); kick(); },
        d => { thinkAcc += d; if (!tThink) tThink = performance.now(); kick(); },
        { onReset: () => { full = ''; thinkAcc = ''; tThink = tAnswer = 0; collapsed = false; if (App.live) resetLive(); kick(); } });
    } catch (err) { res = { ok: false, error: err.message }; }
    $('#aiPanel').classList.remove('busy');
    $('#btnSend').classList.remove('stop');
    $('#btnSend').innerHTML = '<svg><use href="#i-send"/></svg>';
    if (res.text != null && res.text !== '') full = res.text;
    if (res.reasoning) thinkAcc = res.reasoning;
    const st = AI.splitThink(full);
    const think = (thinkAcc + st.think).trim();
    const { prose } = splitReply(st.answer);
    const msg = {
      role: 'assistant', mode, ts: Date.now(), model: App.settings.model, secs: +((performance.now() - t0) / 1000).toFixed(1),
      prose, think: think.slice(0, 40000), thinkSecs: tThink ? +(((tAnswer || performance.now()) - tThink) / 1000).toFixed(1) : (think ? null : undefined),
      thinkOn: !!App.settings.thinking, aborted: !!res.aborted, notice: res.notice || '', projectTitle: App.project.title
    };
    if (!res.ok && !res.aborted && !st.answer.trim()) msg.error = res.error || '未知错误';
    const json = msg.error ? null : AI.extractJSON(st.answer);
    const liveCap = await finishLive(json && LIVE_MODES.includes(mode) ? json : null, el);
    let result = null;
    if (json) {
      msg.json = JSON.stringify(json);
      if (mode !== 'chat' && mode !== 'analyze') {
        try { result = applyComposition(json, mode); msg.projectTitle = App.project.title; if (result && result.enhanced) msg.enhanced = result.enhanced; }
        catch (err) { msg.applyError = err.message; }
      }
    } else if (!msg.error && !msg.aborted && mode !== 'chat' && mode !== 'analyze') msg.noJson = true;
    if (liveCap) restoreLiveView(liveCap, !!(result && result.applied));
    conv.messages.push(msg);
    el.remove();
    renderMessage(msg, { result });
    if (result && result.applied) { if (App.view !== 'studio') setView('studio'); App.seek(0); }
    saveConv();
  }
  const enhanceLevel = () => (Enhance.LEVELS[App.settings.enhance] ? App.settings.enhance : 'standard');
  /** 应用 AI 返回的乐谱；返回 { applied, kind, prevId, before, projectId, enhanced } */
  function applyComposition(json, mode) {
    const p = App.project;
    if (!mode) return { applied: false };
    if (mode === 'new' || mode === 'edit' || (json.tracks && json.tracks.length && json.bpm && mode !== 'addTrack' && mode !== 'extend')) {
      const asNew = mode !== 'edit';
      const np = AI.compositionToProject(json, asNew ? {} : p);
      if (!np.tracks.length || !np.tracks.some(t => t.notes.length)) throw new Error('AI 返回的乐谱没有音符');
      let enhanced = [];
      try { enhanced = Enhance.apply(np, { level: enhanceLevel() }); } catch (e) { reportError('编曲增强失败', e); }
      const prevId = p.id, before = App.hIndex;
      if (!asNew) { np.id = p.id; np.created = p.created; }
      loadProject(np, asNew ? { asNew: true } : { label: 'AI 修改' });
      const n = np.tracks.reduce((a, t) => a + t.notes.length, 0);
      toast(`AI 已完成：${np.tracks.length} 个声部 · ${n} 个音符 · ${np.bars} 小节${asNew ? '（已存为新作品）' : ''}`, 'ok', 3200);
      return { applied: true, kind: asNew ? 'new' : 'edit', prevId, before, projectId: App.project.id, enhanced };
    }
    const before = App.hIndex;
    const ctx = { key: p.key, scale: p.scale, timeSig: p.timeSig, bars: +json.bars || p.bars, chords: json.chords ? undefined : p.chords, colorOffset: p.tracks.length };
    if (json.chords && mode === 'extend') { const add = T.normalizeChordList(json.chords, p.timeSig[0]); p.chords = p.chords.concat(add.filter(c => c.start >= p.bars * p.timeSig[0] - 1e-6)); ctx.chords = add; }
    else if (json.chords && !p.chords.length) p.chords = T.normalizeChordList(json.chords, p.timeSig[0]);
    const { tracks } = AI.normalizeTracks(json, ctx);
    if (!tracks.length) throw new Error('AI 没有返回任何轨道');
    let added = 0;
    tracks.forEach((t, i) => {
      const same = mode === 'extend' && p.tracks.find(o => o.name === t.name || (o.instrument === t.instrument && !p.tracks.some(x => x.name === t.name)));
      if (same) { same.notes = same.notes.concat(t.notes).sort((a, b) => a.start - b.start); }
      else {
        t.color = AI.PALETTE[(p.tracks.length + i) % AI.PALETTE.length];
        if (enhanceLevel() !== 'off') { try { const tmp = Object.assign({}, p, { tracks: [t], sections: p.sections }); Enhance.apply(tmp, { level: 'standard' }); delete t._auto; } catch (_) {} }
        p.tracks.push(t); App.selTrackId = t.id;
      }
      added += t.notes.length;
    });
    const bpb = p.timeSig[0];
    const maxEnd = Math.max(0, ...p.tracks.flatMap(t => t.notes.map(n => n.start + n.dur)));
    p.bars = Math.max(p.bars, +json.bars || 0, Math.ceil(maxEnd / bpb - 1e-6));
    roll.focusNotes();
    App.commit(mode === 'extend' ? 'AI 续写' : 'AI 添加声部');
    toast(mode === 'extend' ? `已续写至 ${p.bars} 小节，新增 ${added} 个音符` : `已添加 ${tracks.length} 个声部`, 'ok', 3000);
    return { applied: true, kind: 'add', before, projectId: p.id };
  }
  async function localGenerate() {
    const r = await modal({
      title: '离线算法作曲',
      body: `<p>不需要联网，使用内置乐理规则生成和声进行、动机发展的旋律与配器。</p>
        <div class="form"><label>风格<select id="lgStyle" class="inst-select" style="height:34px">${Object.entries(T.LOCAL_STYLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
        <div class="form-row"><label>调<select id="lgKey" class="inst-select" style="height:34px">${T.NOTE_NAMES.map(n => `<option>${n}</option>`).join('')}</select></label>
        <label>小节数<select id="lgBars" class="inst-select" style="height:34px"><option>8</option><option selected>16</option><option>24</option><option>32</option></select></label></div></div>`,
      actions: [{ text: '取消', value: null }, { text: '生成', primary: true, value: b => ({ style: b.querySelector('#lgStyle').value, key: b.querySelector('#lgKey').value, bars: +b.querySelector('#lgBars').value }) }],
      onOpen: b => { b.querySelector('#lgKey').value = ['C', 'D', 'F', 'G', 'A'][Math.floor(Math.random() * 5)]; }
    });
    if (!r) return;
    const p = T.generateLocal({ ...r, seed: Date.now() });
    try { Enhance.apply(p, { level: enhanceLevel() }); } catch (e) { reportError('编曲增强失败', e); }
    loadProject(p, { asNew: true });
    setView('studio');
    addMsg('ai', esc(p.explanation));
    toast('已生成：' + p.title);
  }
  function initAI() {
    $('#aiModes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setAiMode(b.dataset.mode); });
    $('#chips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) { $('#aiInput').value = c.textContent; $('#aiInput').focus(); } });
    $('#btnSend').onclick = () => sendAI();
    $('#aiInput').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendAI(); } });
    $('#btnLocalGen').onclick = localGenerate;
    $('#aiModel').onclick = () => setView('settings');
    $('#btnConvNew').onclick = () => newConversation();
    $('#btnConvNew2').onclick = () => newConversation();
    $('#btnConvHistory').onclick = () => {
      const p = $('#convPanel');
      if (!p.classList.contains('hidden')) return closeConvPanel();
      p.classList.remove('hidden'); $('#btnConvHistory').classList.add('on');
      $('#convSearch').value = ''; renderConvList(); $('#convSearch').focus();
    };
    $('#btnConvClose').onclick = closeConvPanel;
    $('#convSearch').oninput = () => renderConvList();
    $('#convList').addEventListener('click', async e => {
      const it = e.target.closest('.conv-item'); if (!it) return;
      if (e.target.closest('[data-act="del"]')) {
        const ok = await modal({ title: '删除这条对话？', body: '<p>对话记录会被移到回收站，已生成的作品不受影响。</p>', actions: [{ text: '取消', value: false }, { text: '删除', value: true, primary: true }] });
        if (!ok) return;
        await native.libDelete('chats', it.dataset.id);
        if (App.conv && App.conv.id === it.dataset.id) { App.conv = emptyConv(); renderConversation(); }
        renderConvList();
        return;
      }
      openConversation(it.dataset.id);
    });
    $('#btnThink').onclick = () => {
      App.settings.thinking = !App.settings.thinking;
      saveSettings(); updateThinkBtn();
      toast(App.settings.thinking ? '已开启思考模式：回答前会先推理，速度更慢、效果通常更好' : '已关闭思考模式', 'ok', 2200);
    };
    $('#btnTogglePanel').onclick = () => { $('#app').classList.toggle('no-panel'); setTimeout(() => { roll.resize(); arrange.resize(); }, 480); };
    setAiMode('new');
  }

  // ================================================================ 音色库
  const DRUM7 = [[36, '底鼓'], [38, '军鼓'], [42, '闭镲'], [46, '开镲'], [39, '拍手'], [45, '嗵鼓'], [49, '吊镲']];
  function noteInOct(inst, i, oct) {
    let m = (oct + 1) * 12 + T.WHITE_PCS[i];
    while (m < inst.range[0]) m += 12;
    while (m > inst.range[1]) m -= 12;
    return m;
  }
  function renderLibrary() {
    $('#catTabs').innerHTML = ['全部', ...I.categories].map(c => `<button class="cat-tab ${c === App.libCat ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('');
    $('#octSeg').innerHTML = [2, 3, 4, 5, 6].map(o => `<button class="${o === App.libOct ? 'on' : ''}" data-oct="${o}">C${o}</button>`).join('');
    const list = I.LIST.filter(i => App.libCat === '全部' || i.cat === App.libCat);
    $('#instGrid').innerHTML = list.map(inst => `
      <div class="inst-card" style="--c:${inst.color}" data-id="${inst.id}">
        <div class="inst-top"><div class="inst-icon">${esc(inst.name[0])}</div><div><div class="inst-name">${esc(inst.name)}</div><div class="inst-en">${esc(inst.en)} · ${esc(inst.cat)}</div></div></div>
        <div class="inst-desc">${esc(inst.desc)}</div>
        <div class="seven">${inst.drum
          ? DRUM7.map(([m, l], i) => `<button data-i="${i}" data-midi="${m}"><b>${l}</b><span>${T.DRUM_LABEL[m].split(' ')[1] || ''}</span></button>`).join('')
          : T.SOLFEGE.map((s, i) => { const m = noteInOct(inst, i, App.libOct); return `<button data-i="${i}" data-midi="${m}" title="${s} · ${T.midiToName(m)}"><b>${i + 1}</b><span>${s}</span><i>${T.midiToName(m)}</i></button>`; }).join('')}</div>
        ${srcRow(inst)}
        <div class="inst-foot"><span class="inst-range">${inst.drum ? drumRangeText(inst.id) : '音域 ' + T.midiToName(inst.range[0]) + ' – ' + T.midiToName(inst.range[1])}</span>
          <span style="display:flex;gap:6px"><button class="mini-btn" data-act="phrase"><svg><use href="#i-play"/></svg>乐句</button><button class="mini-btn" data-act="use">用于当前轨</button><button class="mini-btn" data-act="pack" title="导出该乐器所有八度的七音采样"><svg><use href="#i-export"/></svg></button></span></div>
      </div>`).join('');
  }
  function srcRow(inst) {
    const list = Samples.sourcesFor(inst.id);
    const cur = Samples.sourceOf(inst.id);
    if (list.length < 2) return `<div class="src-row"><span class="src-status">实时合成${inst.drum ? '鼓组' : ''}</span></div>`;
    const tip = s => s.title || s.approx || (s.id === 'synth' ? '实时合成，无需下载' : Samples.LIBS[s.id].full + ' · ' + Samples.LIBS[s.id].license) + (s.size ? ' · ' + Samples.sizeLabel(s.size) : '');
    const ctl = list.length > 3
      ? `<select class="inst-select src-select" title="选择音源">${list.map(s => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''} title="${esc(tip(s))}">${esc(s.label)}${s.size ? '（' + Samples.sizeLabel(s.size) + '）' : ''}</option>`).join('')}</select>`
      : `<div class="segmented small src-seg">${list.map(s => `<button data-src="${s.id}" class="${s.id === cur ? 'on' : ''}" title="${esc(tip(s))}">${esc(s.label)}</button>`).join('')}</div>`;
    return `<div class="src-row">${ctl}<span class="src-status" data-status="${inst.id}">${srcStatusHTML(inst.id)}</span></div>`;
  }
  const drumRangeText = id => { const K = Samples.DRUM_KITS[Samples.sourceOf(id)]; return id === 'drums' && K ? K.title.split(' · ')[0] + ' · 原声录音' : '14 件鼓件'; };
  function srcStatusHTML(id) {
    const src = Samples.sourceOf(id);
    if (src === 'synth') return '实时合成';
    if (!Samples.enabled) return '真实采样已关闭';
    const st = Samples.statusOf(id);
    if (Samples.isReady(id) || st.state === 'ready') return `<b class="ok">已载入</b>`;
    if (st.state === 'loading') return `${st.phase === 'decode' ? '载入' : '下载'}中 ${st.done || 0}/${st.total || '?'}`;
    if (st.state === 'error') return `<button class="link-btn" data-act="dl" title="${esc(st.error || '')}">下载失败，重试</button>`;
    return `<button class="link-btn" data-act="dl">下载 ${Samples.sizeLabel(srcSize(id))}</button>`;
  }
  function refreshLibraryStatus() {
    $$('[data-status]').forEach(el => { el.innerHTML = srcStatusHTML(el.dataset.status); });
    refreshCacheInfo();
  }
  let libStatusTimer = null;
  Samples.onStatus(() => { clearTimeout(libStatusTimer); libStatusTimer = setTimeout(refreshLibraryStatus, 60); });
  async function chooseSource(id, src) {
    App.settings.sampleSources = Object.assign({}, App.settings.sampleSources, { [id]: src });
    Samples.configure(App.settings);
    saveSettings();
    $$(`.inst-card[data-id="${id}"] .src-seg button`).forEach(b => b.classList.toggle('on', b.dataset.src === src));
    const sel = $(`.inst-card[data-id="${id}"] .src-select`); if (sel) sel.value = src;
    if (I.BY_ID[id].drum) { const r = $(`.inst-card[data-id="${id}"] .inst-range`); if (r) r.textContent = drumRangeText(id); }
    refreshLibraryStatus();
    if (src !== 'synth' && Samples.enabled) {
      const ok = await Samples.load(id, src);
      refreshLibraryStatus();
      if (ok) { if (I.BY_ID[id].drum) playPhrase(I.BY_ID[id]); else E.previewChord(id, [60, 64, 67].map(m => clampToRange(id, m)), 1.4, 0.75); const K = Samples.DRUM_KITS[src]; toast(`「${I.BY_ID[id].name}」已切换为 ${K ? K.title.split(' · ')[0] + '（' + K.label + '）' : Samples.LIBS[src].full}`); }
      else toast(`采样下载失败：${Samples.statusOf(id, src).error || ''}`, 'err', 5000);
    } else if (I.BY_ID[id].drum) playPhrase(I.BY_ID[id]); else E.previewChord(id, [60, 64, 67].map(m => clampToRange(id, m)), 1.4, 0.75);
  }
  function clampToRange(id, m) { const r = I.BY_ID[id].range; while (m < r[0]) m += 12; while (m > r[1]) m -= 12; return m; }
  function initLibrary() {
    renderLibrary();
    $('#instGrid').addEventListener('change', e => { const sel = e.target.closest('.src-select'); if (sel) chooseSource(sel.closest('.inst-card').dataset.id, sel.value); });
    $('#instGrid').addEventListener('click', e => {
      const sb = e.target.closest('.src-seg button');
      if (sb) { chooseSource(sb.closest('.inst-card').dataset.id, sb.dataset.src); return; }
      const dl = e.target.closest('[data-act="dl"]');
      if (dl) { const id = dl.closest('.inst-card').dataset.id; Samples.unload(id, Samples.sourceOf(id)); chooseSource(id, Samples.sourceOf(id)); }
    });
    $('#catTabs').addEventListener('click', e => { const b = e.target.closest('.cat-tab'); if (b) { App.libCat = b.dataset.cat; renderLibrary(); } });
    $('#octSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { App.libOct = +b.dataset.oct; renderLibrary(); } });
    $('#instGrid').addEventListener('pointerdown', e => {
      const b = e.target.closest('.seven button'); if (!b) return;
      const id = b.closest('.inst-card').dataset.id;
      if (Samples.pending([id]).length) Samples.load(id, null, { cachedOnly: true });
      E.previewNote(id, +b.dataset.midi, 1.1, 0.85);
      b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 180);
    });
    $('#instGrid').addEventListener('click', e => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      const inst = I.BY_ID[a.closest('.inst-card').dataset.id];
      if (a.dataset.act === 'phrase') playPhrase(inst);
      if (a.dataset.act === 'use') {
        const t = App.currentTrack(); t.instrument = inst.id; roll.focusNotes(); App.commit('更换乐器'); toast(`「${t.name}」已改用 ${inst.name}`);
      }
      if (a.dataset.act === 'pack') exportPack([inst], inst.drum ? [0] : [1, 2, 3, 4, 5, 6, 7].filter(o => { const lo = (o + 1) * 12, hi = lo + 11; return hi >= inst.range[0] && lo <= inst.range[1]; }));
    });
    $('#btnExportPack').onclick = () => exportPack(I.LIST, [App.libOct]);
  }
  async function playPhrase(inst) {
    E.init();
    await ensureSamples([inst.id]);
    const t0 = E.ctx.currentTime + 0.05;
    if (inst.drum) {
      const pat = [[36, 0, .95], [42, 0, .8], [42, .5, .55], [38, 1, .9], [42, 1, .8], [42, 1.5, .55], [36, 1.75, .75], [36, 2, .9], [42, 2, .8], [42, 2.5, .55], [38, 3, .92], [46, 3, .7],
        [36, 4, .95], [42, 4, .8], [42, 4.5, .55], [38, 5, .9], [42, 5, .8], [50, 6, .8], [50, 6.25, .7], [47, 6.5, .85], [45, 6.75, .9], [43, 7, .95], [41, 7.5, .95], [49, 8, .95], [36, 8, .95]];
      pat.forEach(([m, b, v]) => I.play(E.ctx, E.preview, inst.id, m, t0 + b * 0.32, 0.2, v));
      return;
    }
    const base = noteInOct(inst, 0, App.libOct);
    const seq = [0, 2, 4, 5, 7, 9, 11, 12, 7, 4, 0];
    seq.forEach((iv, i) => I.play(E.ctx, E.preview, inst.id, base + iv, t0 + i * 0.2, i === seq.length - 1 ? 1.2 : 0.22, 0.8));
    [0, 4, 7].forEach(iv => I.play(E.ctx, E.preview, inst.id, base + iv, t0 + seq.length * 0.2 + 0.1, 1.6, 0.6));
  }
  async function exportPack(insts, octaves) {
    const jobs = [];
    insts.forEach(inst => {
      if (inst.drum) T.DRUMS.forEach(d => jobs.push({ inst, midi: d.midi, name: `${inst.en}/${inst.id}_${d.key}.wav` }));
      else octaves.forEach(o => T.SOLFEGE.forEach((s, i) => {
        const m = (o + 1) * 12 + T.WHITE_PCS[i];
        if (m >= inst.range[0] && m <= inst.range[1]) jobs.push({ inst, midi: m, name: `${inst.en}/${inst.id}_${i + 1}_${s}_${T.midiToName(m)}.wav` });
      }));
    });
    if (!jobs.length) return toast('所选八度超出乐器音域', 'err');
    await ensureSamples(insts.map(i => i.id));
    const b = busy(`正在渲染采样 0/${jobs.length}`);
    try {
      const files = [];
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        if (i % 4 === 0) { b.update(`正在渲染采样 ${i}/${jobs.length}：${j.inst.name}`); await sleep(0); }
        const buf = await E.renderNote(j.inst.id, j.midi, j.inst.drum ? 0.3 : 1.2, j.inst.drum ? 1.8 : 1.3, 44100, 1);
        files.push({ name: 'Harmonia 采样包/' + j.name, data: encodeWAV(buf) });
      }
      b.close();
      const dir = await native.saveMany({ files });
      if (dir) toast(`已导出 ${files.length} 个采样到：${dir}`, 'ok', 4000);
    } catch (err) { b.close(); toast('导出失败：' + err.message, 'err', 4000); }
  }

  // ================================================================ 音乐识别
  const anaPlay = { src: null, buf: null, t0: 0 };
  function stopAnaAudio() { if (anaPlay.src) { try { anaPlay.src.stop(); } catch (_) {} anaPlay.src = null; $('#btnAnaPlay').innerHTML = '<svg><use href="#i-play"/></svg>播放原曲'; drawAnalysis(); } }
  function initAnalyze() {
    const dz = $('#dropZone');
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handleAudioFile(f); });
    document.addEventListener('dragover', e => e.preventDefault());
    document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f || e.target.closest('#dropZone')) return; if (/\.(hmproj|json)$/i.test(f.name)) f.text().then(t => { const j = JSON.parse(t); loadProject(j.project || j, { asNew: true }); setView('studio'); }).catch(err => toast('无法打开：' + err.message, 'err')); else { setView('analyze'); handleAudioFile(f); } });
    $('#btnPickAudio').onclick = () => $('#audioFile').click();
    $('#audioFile').onchange = e => { const f = e.target.files[0]; if (f) handleAudioFile(f); e.target.value = ''; };
    $('#btnAnaPlay').onclick = async () => {
      if (anaPlay.src) return stopAnaAudio();
      if (!App.analysisBytes) return;
      if (E.playing) togglePlay();
      E.init();
      if (!anaPlay.buf) anaPlay.buf = await E.ctx.decodeAudioData(App.analysisBytes.slice(0));
      const s = E.ctx.createBufferSource(); s.buffer = anaPlay.buf; s.connect(E.master);
      s.onended = () => { if (anaPlay.src === s) stopAnaAudio(); };
      s.start(); anaPlay.src = s; anaPlay.t0 = E.ctx.currentTime;
      $('#btnAnaPlay').innerHTML = '<svg><use href="#i-stop"/></svg>停止';
    };
    $('#btnAnaPreview').onclick = async () => {
      if (!App.analysis) return;
      if (E.playing && E.__preview) { E.stop(); return; }
      if (E.playing) E.stop(true);
      stopAnaAudio();
      const tmp = ensure(projectFromAnalysis(App.analysis));
      E.init();
      await ensureSamples(trackInsts(tmp));
      E.getProject = () => tmp;
      E.__preview = { loop: E.loop, onStop: E.onStop };
      E.loop = false;
      E.onStop = () => { resetEngineProject(); if (App.project) { App.playhead = 0; updatePos(0); } setPlayUI(); };
      E.play(0);
      $('#btnAnaPreview').innerHTML = '<svg><use href="#i-stop"/></svg>停止试听';
    };
    $('#btnAnaImport').onclick = () => { if (!App.analysis) return; if (E.playing) E.stop(true); resetEngineProject(); loadProject(projectFromAnalysis(App.analysis), { asNew: true }); setView('studio'); toast('识别结果已导入为可编辑工程'); };
    $('#btnAnaAI').onclick = () => {
      if (!App.analysis) return;
      if ($('#app').classList.contains('no-panel')) $('#app').classList.remove('no-panel');
      sendAI('', 'analyze', { summary: `文件名：${App.analysisName}\n` + Analyzer.summarize(App.analysis), display: `分析《${App.analysisName}》并重新编曲` });
    };
    $('#anaChords').addEventListener('click', e => { const c = e.target.closest('.chord-pill'); if (!c) return; const ch = T.parseChord(c.dataset.chord); if (ch) E.previewChord('piano', T.voiceChord(ch, 60), 1.2); });
    new ResizeObserver(() => { if (App.analysis && App.view === 'analyze') drawAnalysis(); }).observe($('.ana-wave'));
  }
  async function handleAudioFile(file) {
    if (/\.midi?$/i.test(file.name)) {
      try { const p = MidiIO.importMidi(await file.arrayBuffer()); loadProject(p, { asNew: true }); setView('studio'); toast(`MIDI 已导入：${p.tracks.length} 个轨道`); }
      catch (err) { toast('MIDI 解析失败：' + err.message, 'err', 4000); }
      return;
    }
    stopAnaAudio();
    anaPlay.buf = null;
    $('#anaProgress').classList.remove('hidden');
    $('#anaResult').classList.add('hidden');
    const setP = (v, t) => { $('#anaBar').style.width = (v * 100).toFixed(1) + '%'; $('#anaText').textContent = `${t}  ${(v * 100).toFixed(0)}%`; };
    try {
      const bytes = await file.arrayBuffer();
      App.analysisBytes = bytes;
      App.analysisName = file.name.replace(/\.[^.]+$/, '');
      const res = await Analyzer.analyze(bytes, setP);
      App.analysis = res;
      $('#anaProgress').classList.add('hidden');
      renderAnalysis(res);
    } catch (err) {
      console.error(err);
      $('#anaText').textContent = '分析失败：' + (err.message || '无法解码该音频格式');
      toast('分析失败：' + (err.message || err), 'err', 4000);
    }
  }
  function renderAnalysis(a) {
    $('#anaResult').classList.remove('hidden');
    $('#anaFileName').textContent = `${App.analysisName} · ${Math.floor(a.duration / 60)}:${String(Math.floor(a.duration % 60)).padStart(2, '0')}${a.analyzedSeconds < a.duration ? `（已分析前 ${Math.round(a.analyzedSeconds)} 秒）` : ''}`;
    $('#anaBpm').textContent = a.bpm;
    $('#anaBpmConf').textContent = `置信度 ${Math.round(a.tempoConfidence * 100)}%`;
    $('#anaKey').textContent = `${a.key.replace('#', '♯')} ${a.scale === 'major' ? '大调' : '小调'}`;
    $('#anaKeyConf').textContent = `置信度 ${Math.round(a.keyConfidence * 100)}% · 备选 ${a.keyAlternatives.slice(0, 2).map(k => k.key + (k.scale === 'major' ? '' : 'm')).join(' / ')}`;
    $('#anaTs').textContent = `${a.timeSig[0]}/4`;
    $('#anaTuning').textContent = `调音偏差 ${a.tuningCents > 0 ? '+' : ''}${a.tuningCents} 音分`;
    $('#anaNotes').textContent = a.melody.length + a.bass.length;
    $('#anaNotesSub').textContent = `旋律 ${a.melody.length} · 低音 ${a.bass.length} · 鼓点 ${a.drums.length}`;
    const bpb = a.timeSig[0];
    $('#anaChords').innerHTML = a.chords.length ? a.chords.slice(0, 160).map(c => `<div class="chord-pill" data-chord="${esc(c.chord)}"><b>${esc(c.chord)}</b><span>第 ${Math.floor(c.start / bpb) + 1} 小节</span></div>`).join('') : '<span style="color:var(--text-3)">未识别到稳定的和声</span>';
    $('#anaInst').innerHTML = a.instruments.map(i => `<div class="inst-bar"><div class="inst-bar-top"><span>${esc(i.label)}</span><span>${Math.round(i.score * 100)}%</span></div><div class="inst-bar-track"><i style="width:0"></i></div><div class="inst-bar-hint">依据：${esc(i.hint)} · 建议乐器 ${I.BY_ID[i.suggest].name}</div></div>`).join('');
    $('#anaChroma').innerHTML = a.chroma.map((v, i) => `<div><i style="height:0"></i><span>${T.NOTE_NAMES[i]}</span></div>`).join('');
    requestAnimationFrame(() => {
      $$('#anaInst .inst-bar-track i').forEach((el, k) => { el.style.width = Math.round(a.instruments[k].score * 100) + '%'; });
      $$('#anaChroma i').forEach((el, k) => { el.style.height = Math.max(3, a.chroma[k] * 100) + '%'; });
      drawAnalysis();
    });
  }
  function drawAnalysis() {
    const a = App.analysis; if (!a) return;
    const cv = $('#anaCanvas'), dpr = devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const th = roll.theme;
    g.clearRect(0, 0, w, h);
    const pk = a.display.peaks, mid = h / 2;
    g.fillStyle = __hexA(th.accent || '#0A84FF', 0.45);
    const step = w / pk.length, mx = Math.max(...pk) || 1;
    for (let i = 0; i < pk.length; i++) { const v = pk[i] / mx * (h * 0.42); g.fillRect(i * step, mid - v, Math.max(1, step - 0.3), v * 2); }
    // 小节线 & 和弦
    const spb = 60 / (a.bpmExact || a.bpm), bpb = a.timeSig[0], secW = w / a.analyzedSeconds;
    g.font = `700 10px ${roll.ff}`;
    for (let bar = 0; ; bar++) {
      const s = a.downbeatSec + (bar - a.pickupBars) * bpb * spb;
      if (s > a.analyzedSeconds) break;
      if (s < 0) continue;
      g.fillStyle = th['roll-bar']; g.fillRect(s * secW, 0, 1, h);
    }
    a.chords.forEach(c => { const s = a.downbeatSec + (c.start - a.pickupBars * bpb) * spb; if (s >= 0 && c.dur * spb * secW > 22) { g.fillStyle = th.text; g.fillText(c.chord, s * secW + 3, 13); } });
    // 旋律音高曲线
    const pitch = a.display.pitch, hop = a.display.pitchHop;
    g.strokeStyle = '#FF9F0A'; g.lineWidth = 1.5; g.beginPath();
    let pen = false;
    for (let i = 0; i < pitch.length; i++) {
      const m = pitch[i];
      if (!m) { pen = false; continue; }
      const x = (i * hop + (a.display.pitchOffset || 0)) * secW, y = h - 8 - ((m - 44) / 52) * (h - 26);
      if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
    }
    g.stroke();
    if (anaPlay.src) { const x = (E.ctx.currentTime - anaPlay.t0) * secW; g.fillStyle = th.accent || '#0A84FF'; g.fillRect(x, 0, 2, h); }
  }
  function projectFromAnalysis(a) {
    const melInst = (() => { const top = a.instruments.filter(i => ['vocal', 'pluck', 'sustain', 'synth'].includes(i.id))[0]; return { vocal: 'flute', pluck: top?.suggest || 'piano', sustain: 'violin', synth: 'lead' }[top?.id] || 'piano'; })();
    const bassInst = a.instruments.find(i => i.id === 'bass')?.suggest || 'bass';
    const tracks = [];
    if (a.melody.length) tracks.push({ name: '主旋律（识别）', instrument: melInst, volume: 0.85, reverb: 0.3, notes: a.melody });
    if (a.chords.length) tracks.push({ name: '和声（识别）', instrument: a.instruments.find(i => i.id === 'sustain')?.score > 0.5 ? 'strings' : 'pad', volume: 0.45, reverb: 0.35, notes: T.expandChords(a.chords, 'pad', { key: a.key, scale: a.scale, beatsPerBar: a.timeSig[0], velocity: 0.55 }) });
    if (a.bass.length) tracks.push({ name: '低音（识别）', instrument: bassInst, volume: 0.75, reverb: 0.1, notes: a.bass });
    if (a.drums.length) tracks.push({ name: '鼓点（识别）', instrument: 'drums', volume: 0.7, reverb: 0.1, notes: a.drums });
    if (!tracks.length) tracks.push({ name: '钢琴', instrument: 'piano', notes: [] });
    return { title: (App.analysisName || '识别结果') + ' · 识别', bpm: a.bpm, key: a.key, scale: a.scale, timeSig: a.timeSig, bars: a.bars, chords: a.chords, tracks };
  }

  // ================================================================ 设置
  function initSettings() {
    const s = App.settings;
    $('#providerGrid').innerHTML = AI.PROVIDERS.map(p => `<button class="provider ${s.provider === p.id ? 'on' : ''}" data-id="${p.id}">${esc(p.name)}<small>${esc(p.model || '自定义')}</small></button>`).join('');
    $('#setBase').value = s.baseURL || ''; $('#setKey').value = s.apiKey || ''; $('#setModel').value = s.model || '';
    $('#setTemp').value = s.temperature ?? 0.85; $('#tempVal').textContent = (+$('#setTemp').value).toFixed(2);
    $('#setMaxTok').value = s.maxTokens || 8192;
    $('#setFollow').checked = s.follow !== false; $('#setPreview').checked = s.preview !== false;
    roll.follow = s.follow !== false;
    $('#providerGrid').onclick = e => {
      const b = e.target.closest('.provider'); if (!b) return;
      const p = AI.PROVIDERS.find(x => x.id === b.dataset.id);
      $$('.provider').forEach(x => x.classList.toggle('on', x === b));
      if (p.baseURL) $('#setBase').value = p.baseURL;
      if (p.model) $('#setModel').value = p.model;
      if (p.id === 'ollama') $('#setKey').value = '';
      App.settings.provider = p.id;
      updateThinkBtn();
    };
    $('#setThinkStyle').innerHTML = Object.entries(AI.THINK_STYLES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('#setThinkStyle').value = s.thinkStyle || 'auto';
    $('#setThinkEffort').value = s.thinkEffort || 'medium';
    $('#setThinkStyle').onchange = e => { App.settings.thinkStyle = e.target.value; saveSettings(); updateThinkBtn(); };
    $('#setThinkEffort').onchange = e => { App.settings.thinkEffort = e.target.value; saveSettings(); updateThinkBtn(); };
    $('#btnKeyLink').onclick = () => { const p = AI.PROVIDERS.find(x => x.id === App.settings.provider); if (p?.link) native.openExternal(p.link); else toast('请先选择一个服务商', 'err'); };
    $('#setTemp').oninput = e => { $('#tempVal').textContent = (+e.target.value).toFixed(2); };
    const collect = () => Object.assign(App.settings, { baseURL: $('#setBase').value.trim(), apiKey: $('#setKey').value.trim(), model: $('#setModel').value.trim(), temperature: +$('#setTemp').value, maxTokens: +$('#setMaxTok').value || 8192 });
    $('#btnSaveAI').onclick = async () => { collect(); await saveSettings(); updateModelBadge(); updateThinkBtn(); toast('AI 设置已保存'); };
    $('#btnTestAI').onclick = async () => {
      collect();
      const tr = $('#testResult'); tr.className = 'test-result'; tr.textContent = '正在连接…';
      const t0 = performance.now(); let out = '';
      try {
        const r = await AI.chat({ ...App.settings }, [{ role: 'user', content: '请只回复两个字：成功' }], d => { out += d; }, null, { noThinking: true, maxTokens: 40, temperature: 0 });
        if (r.ok || r.text) { tr.className = 'test-result ok'; tr.textContent = `✓ 连接成功（${((performance.now() - t0) / 1000).toFixed(1)}s）：${(r.text || out).slice(0, 60)}`; await saveSettings(); updateModelBadge(); }
        else { tr.className = 'test-result err'; tr.textContent = '✗ ' + r.error; }
      } catch (err) { tr.className = 'test-result err'; tr.textContent = '✗ ' + err.message; }
    };
    $('#themeSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; App.settings.theme = b.dataset.theme; applyTheme(b.dataset.theme); saveSettings(); };
    $('#btnTheme').onclick = () => { App.settings.theme = App.settings.theme === 'light' ? 'dark' : 'light'; applyTheme(App.settings.theme); saveSettings(); };
    const sw = ['#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F', '#FF9F0A', '#30D158', '#64D2FF'];
    $('#accentSwatches').innerHTML = sw.map(c => `<button class="swatch" data-c="${c}" style="--c:${c}"></button>`).join('');
    $('#accentSwatches').onclick = e => { const b = e.target.closest('.swatch'); if (!b) return; App.settings.accent = b.dataset.c; applyAccent(b.dataset.c); saveSettings(); };
    // ---- 真实采样
    $('#setSamples').checked = App.settings.samplesEnabled !== false;
    $('#setMirror').value = App.settings.sampleMirror || 'jsdelivr';
    $('#setMirrorCustom').value = App.settings.sampleMirrorCustom || '';
    $('#mirrorCustomRow').classList.toggle('hidden', $('#setMirror').value !== 'custom');
    $('#setSamples').onchange = e => { App.settings.samplesEnabled = e.target.checked; Samples.configure(App.settings); saveSettings(); refreshLibraryStatus(); toast(e.target.checked ? '已启用真实采样' : '已关闭真实采样，全部使用合成音色'); };
    $('#setMirror').onchange = e => { App.settings.sampleMirror = e.target.value; $('#mirrorCustomRow').classList.toggle('hidden', e.target.value !== 'custom'); Samples.configure(App.settings); saveSettings(); };
    $('#setMirrorCustom').onchange = e => { App.settings.sampleMirrorCustom = e.target.value.trim(); Samples.configure(App.settings); saveSettings(); };
    $('#btnSampleAll').onclick = async () => {
      const ids = I.LIST.filter(i => Samples.sourceOf(i.id) !== 'synth').map(i => i.id);
      if (!Samples.enabled) return toast('请先启用真实采样', 'err');
      await ensureSamples(ids);
    };
    $('#btnSampleDir').onclick = () => native.samplesOpenDir && native.samplesOpenDir();
    $('#btnSampleClear').onclick = async () => {
      const r = await modal({ title: '清除采样缓存？', body: '<p>已下载的真实采样会被删除，下次使用时需要重新下载。</p>', actions: [{ text: '取消', value: false }, { text: '清除', value: true, primary: true }] });
      if (!r) return;
      await native.samplesClear(); Samples.clearAll(); refreshLibraryStatus(); toast('采样缓存已清除');
    };
    // ---- 关于
    const ghUrl = 'https://github.com/' + ABOUT.github;
    $('#aboutVersion').textContent = App.BUILD;
    $('#aboutAuthor').textContent = ABOUT.author;
    $('#aboutHandle').textContent = '@' + ABOUT.github;
    $('#aboutHandle').title = ghUrl;
    $('#aboutHandle').onclick = e => { e.preventDefault(); native.openExternal(ghUrl); };
    $('#btnAboutAuthor').title = ghUrl;
    $('#btnAboutAuthor').onclick = () => native.openExternal(ghUrl);
    $('#btnAboutRepo').title = ABOUT.repo;
    $('#btnAboutRepo').onclick = () => native.openExternal(ABOUT.repo);
    $('#btnAboutIssues').title = ABOUT.repo + '/issues';
    $('#btnAboutIssues').onclick = () => native.openExternal(ABOUT.repo + '/issues');
    // ---- 数据存储位置
    $('#btnStorageOpen').onclick = () => native.storageOpen && native.storageOpen();
    $('#btnStorageChange').onclick = () => changeStorage(false);
    $('#btnStorageReset').onclick = () => changeStorage(true);
    refreshStorageInfo();
    $('#samplesTotal').textContent = Samples.sizeLabel(Samples.defaultTotal());
    refreshCacheInfo();
    $('#setFollow').onchange = e => { App.settings.follow = e.target.checked; roll.follow = e.target.checked; saveSettings(); };
    $('#setPreview').onchange = e => { App.settings.preview = e.target.checked; saveSettings(); };
    $('#setLiveWrite').checked = App.settings.liveWrite !== false;
    $('#setHumanize').checked = App.settings.humanize !== false;
    $('#setHumanize').onchange = e => { App.settings.humanize = e.target.checked; E.humanize = e.target.checked ? 1 : 0; saveSettings(); };
    $('#setEnhance').value = enhanceLevel();
    $('#setEnhance').onchange = e => { App.settings.enhance = e.target.value; saveSettings(); };
    $('#setLiveWrite').onchange = e => { App.settings.liveWrite = e.target.checked; saveSettings(); };
  }

  async function refreshStorageInfo() {
    if (!native.storageGet) { $('#storageDir').textContent = '浏览器模式下不可用'; return; }
    try {
      const st = await native.storageGet();
      $('#storageDir').textContent = st.dir + (st.isDefault ? '（默认）' : '');
      $('#storageStats').textContent = `作品 ${Math.max(0, st.projects.count - 1)} 个 · 对话 ${Math.max(0, st.chats.count - 1)} 条 · 采样 ${st.samples.count} 个文件（${Samples.sizeLabel(st.samples.total)}）`;
      $('#btnStorageReset').disabled = st.isDefault;
    } catch (e) { $('#storageDir').textContent = '读取失败：' + e.message; }
  }
  async function changeStorage(toDefault) {
    if (!native.storageSet) return toast('浏览器模式下不可用', 'err');
    if (AI.busy()) return toast('AI 正在回答，请稍后再改', 'err');
    let dir = null;
    if (!toDefault) { dir = await native.storageChoose(); if (!dir) return; }
    const st = await native.storageGet();
    const hasData = st.projects.count + st.chats.count + st.samples.count > 0;
    let move = false;
    if (hasData) {
      const r = await modal({
        title: toDefault ? '恢复默认存储位置' : '更改存储位置',
        body: `<p>新位置：<b>${esc(dir || st.defaultDir)}</b><br/>现在的数据（${Math.max(0, st.projects.count - 1)} 个作品、${Samples.sizeLabel(st.samples.total)} 采样）要一起移过去吗？</p><p class="hint">「只切换」会让软件改用新位置，旧位置的数据保留不动，之后可以手动处理。</p>`,
        actions: [{ text: '取消', value: null }, { text: '只切换', value: 'switch' }, { text: '移动数据', value: 'move', primary: true }]
      });
      if (!r) return;
      move = r === 'move';
    }
    await saveNow(); await saveConv();
    const b = busy(move ? '正在移动数据，请不要关闭软件…' : '正在切换存储位置…');
    const res = await native.storageSet(toDefault ? null : dir, move);
    b.close();
    if (!res.ok) return toast('更改失败：' + res.error, 'err', 5000);
    if (res.unchanged) return toast('已经是这个位置了');
    // 当前作品和对话写入新位置
    await saveNow(); await saveConv();
    refreshStorageInfo(); refreshCacheInfo();
    if (!move) { Samples.clearAll(); refreshLibraryStatus(); }
    toast(move ? `数据已移动到：${res.dir}` : `已切换到：${res.dir}`, 'ok', 4000);
  }
  async function refreshCacheInfo() {
    if (!native.samplesCacheInfo) return;
    try { const c = await native.samplesCacheInfo(); const el = $('#cacheInfo'); if (el) el.textContent = `本机缓存：${c.count} 个文件，${Samples.sizeLabel(c.total)}`; } catch (_) {}
  }

  // ================================================================ 启动
  async function boot() {
    try { App.settings = (await native.getSettings()) || {}; } catch (_) { App.settings = {}; }
    if (!App.settings.drumKitV2) {
      App.settings.drumKitV2 = true;
      if (App.settings.sampleSources && App.settings.sampleSources.drums === 'vd') App.settings.sampleSources.drums = 'vdc';
      saveSettings();
    }
    Samples.configure(App.settings);
    E.humanize = App.settings.humanize === false ? 0 : 1;
    applyTheme(App.settings.theme || 'dark');
    applyAccent(App.settings.accent || '#0A84FF');
    initToolbar(); initAI(); initLibrary(); initAnalyze(); initSettings(); updateModelBadge();
    $$('.nav-item').forEach(b => b.onclick = () => setView(b.dataset.view));
    initProjects();
    // DeepSeek 已停用 deepseek-chat / deepseek-reasoner 两个旧模型名
    if (/deepseek\.com/i.test(App.settings.baseURL || '') && /^deepseek-(chat|reasoner)$/.test(App.settings.model || '')) {
      App.settings.model = 'deepseek-flash'; saveSettings(); updateModelBadge(); initSettings();
      setTimeout(() => toast('DeepSeek 已停用旧模型名，已自动改为 deepseek-flash', 'ok', 4000), 800);
    }
    updateThinkBtn();
    const demo = () => { const d = T.generateLocal({ style: 'ballad', key: 'C', bars: 16, seed: 20261125 }); d.title = '欢迎使用 Harmonia'; return d; };
    App.booted = true;
    let opened = false;
    try {
      const lf = await native.launchFile();
      if (lf) { const j = JSON.parse(lf.text); loadProject(j.project || j, { asNew: true }); opened = true; }
    } catch (e) { reportError('打开启动文件失败', e); }
    if (!opened) {
      try {
        const list = await native.libList('projects');
        const pick = list.find(x => x.id === App.settings.lastProjectId) || list[0];
        if (pick) opened = await openLibraryProject(pick.id, { silent: true });
      } catch (e) { reportError('读取项目库失败', e); }
    }
    if (!opened) {
      // 旧版本把作品存在浏览器缓存里，迁移到项目库
      try { const old = localStorage.getItem('harmonia.autosave'); if (old) { loadProject(JSON.parse(old), { asNew: true }); opened = true; await saveNow(); localStorage.removeItem('harmonia.autosave'); } } catch (e) { reportError('迁移旧作品失败', e); }
    }
    if (!opened) {
      try { loadProject(demo(), { asNew: true }); } catch (e) { reportError('载入示例失败', e); loadProject(EMPTY_PROJECT(), { asNew: true }); }
    }
    setView('studio');
    // 对话：恢复上次的对话
    App.conv = emptyConv();
    if (App.settings.lastConvId) {
      try { const r = await native.libLoad('chats', App.settings.lastConvId); if (r && r.data) App.conv = Object.assign(emptyConv(), r.data, { id: App.settings.lastConvId }); } catch (_) {}
    }
    renderConversation();
    try { native.logInfo && native.logInfo(`界面已就绪 build=${App.BUILD} 作品=${App.project.id} 轨道=${App.project.tracks.length}`); } catch (_) {}
    native.onOpenProjectPath(async p => { const txt = await native.readPath(p); if (txt) { try { const j = JSON.parse(txt); loadProject(j.project || j, { asNew: true }); setView('studio'); } catch (e) { toast('无法打开：' + e.message, 'err'); } } });
    addEventListener('beforeunload', () => { if (App.dirty) saveSync(); });
    setPlayUI();
    requestAnimationFrame(frame);
    // 后台载入已缓存的采样（不会触发下载）
    setTimeout(() => Samples.prepare(trackInsts(), { cachedOnly: true }).then(refreshLibraryStatus), 600);
  }
  function reportError(title, e) {
    const msg = `${title}：${(e && e.stack) || e}`;
    console.error(msg);
    try { native.logError && native.logError(msg); } catch (_) {}
  }
  function showFatal(e) {
    reportError('启动失败', e);
    const el = document.createElement('div');
    el.className = 'modal-back';
    el.innerHTML = `<div class="modal"><h3>Harmonia 启动时出错</h3><p>界面没有完整加载。请把下面的内容截图发给开发者，或者按 F12 查看详细信息。</p><pre class="err-pre"></pre><div class="modal-actions"><button class="pill-btn" id="fatalReset">清除自动保存并重新加载</button><button class="pill-btn primary" id="fatalReload">重新加载</button></div></div>`;
    el.querySelector('.err-pre').textContent = String((e && e.stack) || e).slice(0, 3000);
    document.body.appendChild(el);
    el.querySelector('#fatalReload').onclick = () => location.reload();
    el.querySelector('#fatalReset').onclick = () => { try { localStorage.removeItem('harmonia.autosave'); } catch (_) {} location.reload(); };
  }
  boot().catch(showFatal);
})();
