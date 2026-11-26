/* Harmonia — AI 实时写谱：解析流式返回的半截 JSON，构建预览工程，并提供音符飞入动画所需的计算 */
(function (global) {
  'use strict';
  const DUR = 640;     // 单个音符飞行时长（毫秒）
  const FLASH = 360;   // 落位后的高光时长
  const ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 4);   // easeOutQuart：先快后慢，落位柔和

  /** 飞行进度：<=0 尚未出发，0~1 飞行中，>=1 已落位；没有标记的音符（原有音符）视为已落位 */
  function progress(L, n, now) {
    if (!L || !n._k) return 1;
    const b = L.births.get(n._k);
    return b == null ? 1 : (now - b) / DUR;
  }
  function flash(L, n, now) {
    if (!L || !n._k) return 0;
    const b = L.births.get(n._k);
    if (b == null) return 0;
    const q = (now - b - DUR) / FLASH;
    return q < 0 || q > 1 ? 0 : 1 - q;
  }

  /** 去掉还没写完整的音符 / 轨道 / 段落，避免预览里出现时值不对、随后又跳变的音符 */
  const hasDur = n => n && typeof n === 'object' && (n.dur ?? n.duration ?? n.d ?? n.len ?? n.length) != null;
  function sanitize(json) {
    const j = Object.assign({}, json);
    j.tracks = (Array.isArray(json.tracks) ? json.tracks : []).map(t => {
      if (!t || typeof t !== 'object' || typeof t.instrument !== 'string' || !t.instrument) return null;
      const c = Object.assign({}, t);
      if (Array.isArray(c.notes)) c.notes = c.notes.filter(n => Array.isArray(n) ? n.length >= 3 : hasDur(n));
      else delete c.notes;
      if (Array.isArray(c.sections)) c.sections = c.sections.filter(s => s && Array.isArray(s.bars) && s.bars.length >= 2 && ((s.pattern && typeof s.pattern === 'object') || typeof s.style === 'string'));
      else delete c.sections;
      if (c.pattern && typeof c.pattern !== 'object') delete c.pattern;
      if (c.drumPattern && typeof c.drumPattern !== 'object') delete c.drumPattern;
      if (Array.isArray(c.chords)) c.chords = c.chords.filter(x => typeof x === 'string' || (x && (x.chord || x.name || x.symbol)));
      return c;
    });
    if (Array.isArray(j.chords)) j.chords = j.chords.filter(x => typeof x === 'string' || (x && (x.chord || x.name || x.symbol)));
    else delete j.chords;
    return j;
  }
  /** 按「轨道序号 + 音高 + 起始拍」给音符一个稳定的标识，流式解析多次时同一个音符保持同一个标识 */
  function keyNotes(t, ti) {
    const seen = {};
    t.notes.forEach(n => {
      const k = ti + '|' + n.pitch + '|' + (+n.start).toFixed(3);
      const c = (seen[k] = (seen[k] || 0) + 1);
      n._k = k + '#' + c;
    });
  }
  const maxEnd = tracks => { let m = 0; tracks.forEach(t => t.notes.forEach(n => { if (n.start + n.dur > m) m = n.start + n.dur; })); return m; };

  /**
   * 由（可能不完整的）AI 乐谱 JSON 构建预览工程。
   * 与最终应用（App 中的 applyComposition）使用相同的规则，保证写完后画面无缝衔接。
   */
  function buildPreview(json, mode, base) {
    const AI = global.AI, T = global.Theory;
    const j = sanitize(json);
    const order = j.tracks.map((t, i) => (t ? i : -1)).filter(i => i >= 0);
    if (mode === 'new' || mode === 'edit') {
      const np = AI.compositionToProject(j, mode === 'edit' ? base : {});
      np.tracks.forEach((t, k) => { const ti = order[k]; t.id = 'lv' + ti; t._ti = ti; keyNotes(t, ti); });
      return np;
    }
    // 加声部 / 续写：在现有工程上叠加
    const bpb = base.timeSig[0];
    const ctx = { key: base.key, scale: base.scale, timeSig: base.timeSig, bars: +j.bars || base.bars, chords: j.chords ? undefined : base.chords, colorOffset: base.tracks.length };
    let chords = base.chords || [];
    if (j.chords && mode === 'extend') { const add = T.normalizeChordList(j.chords, bpb); chords = chords.concat(add.filter(c => c.start >= base.bars * bpb - 1e-6)); ctx.chords = add; }
    else if (j.chords && !chords.length) chords = T.normalizeChordList(j.chords, bpb);
    const { tracks } = AI.normalizeTracks(j, ctx);
    const out = base.tracks.slice();
    tracks.forEach((t, k) => {
      const ti = order[k];
      keyNotes(t, ti);
      const same = mode === 'extend' && out.find(o => o.name === t.name || (o.instrument === t.instrument && !out.some(x => x.name === t.name)));
      if (same) {
        out[out.indexOf(same)] = Object.assign({}, same, { notes: same.notes.concat(t.notes).sort((a, b) => a.start - b.start) });
      } else {
        t.color = AI.PALETTE[(out.length + k) % AI.PALETTE.length];
        t.id = 'lv' + ti; t._ti = ti;
        out.push(t);
      }
    });
    return Object.assign({}, base, { chords, tracks: out, bars: Math.max(base.bars, +j.bars || 0, Math.ceil(maxEnd(out) / bpb - 1e-6)) });
  }

  /**
   * 给新出现的音符安排出发时间：按轨道、再按时间先后依次飞入；
   * 一批音符越多间隔越短，积压过多时自动加速，保证画面始终跟得上 AI 的输出。
   */
  function schedule(L, project, now) {
    const fresh = [];
    project.tracks.forEach(t => t.notes.forEach(n => { if (n._k && !L.births.has(n._k)) fresh.push([t, n]); }));
    if (!fresh.length) return fresh;
    fresh.sort((a, b) => ((a[0]._ti ?? 0) - (b[0]._ti ?? 0)) || (a[1].start - b[1].start) || (a[1].pitch - b[1].pitch));
    L.queueEnd = Math.max(now, L.queueEnd || 0);
    const backlog = L.queueEnd - now;
    let gap = Math.max(3, Math.min(32, 420 / fresh.length));
    if (backlog > 900) gap = 1.5; else if (backlog > 500) gap = Math.min(gap, 6);
    fresh.forEach(([t, n]) => { L.queueEnd += gap; L.births.set(n._k, L.queueEnd); L.lastBirth[t.id] = L.queueEnd; });
    return fresh;
  }

  global.LiveFX = { DUR, FLASH, ease, progress, flash, sanitize, buildPreview, schedule };
})(window);
