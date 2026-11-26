/* Harmonia — 钢琴卷帘编辑器（Canvas） */
(function (global) {
  'use strict';
  const T = global.Theory, I = global.Instruments;

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function hexA(hex, a) {
    if (typeof hex !== 'string' || !/^#?[0-9a-fA-F]{3,6}$/.test(hex.trim())) hex = '#0A84FF';
    const h = hex.trim().replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  class PianoRoll {
    constructor(canvas, app) {
      this.cv = canvas; this.app = app; this.g = canvas.getContext('2d');
      this.ppb = 72; this.rowH = 16; this.scrollX = 0; this.scrollY = 0; this.W = 0; this.H = 0; this._pendingFocus = false;
      this.keyW = 68; this.rulerH = 34; this.velH = 64;
      this.snap = 0.25; this.tool = 'draw'; this.sel = new Set(); this.lastDur = 1;
      this.drag = null; this.pressedKey = null; this.dirty = true; this.follow = true;
      this.theme = {};
      this.refreshTheme();
      new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
      canvas.addEventListener('pointerdown', e => this.down(e));
      canvas.addEventListener('pointermove', e => this.move(e));
      canvas.addEventListener('pointerup', e => this.up(e));
      canvas.addEventListener('pointercancel', e => this.up(e));
      canvas.addEventListener('dblclick', e => this.dbl(e));
      canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
      canvas.addEventListener('contextmenu', e => e.preventDefault());
      canvas.addEventListener('pointerleave', () => { this.hoverRow = null; this.invalidate(); });
    }
    refreshTheme() {
      const cs = getComputedStyle(document.body);
      ['--roll-bg', '--roll-row', '--roll-black', '--roll-line', '--roll-bar', '--key-white', '--key-black', '--text', '--text-2', '--text-3', '--accent', '--fill', '--fill-2', '--line-2', '--glass-strong']
        .forEach(k => { this.theme[k.slice(2)] = cs.getPropertyValue(k).trim(); });
      this.ff = cs.fontFamily;
      this.invalidate();
    }
    resize() {
      const r = this.cv.parentElement.getBoundingClientRect();
      const dpr = global.devicePixelRatio || 1;
      this.W = Math.max(100, r.width); this.H = Math.max(100, r.height);
      this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!this.project) { this.invalidate(); return; }
      if (this._pendingFocus && r.height > 120) { this._pendingFocus = false; this.focusNotes(); }
      this.clampScroll();
      this.invalidate();
    }
    invalidate() { this.dirty = true; }
    // AI 实时写谱期间显示预览工程，结束后回到正式工程
    get track() { return this.app.viewTrack ? this.app.viewTrack() : this.app.currentTrack(); }
    get project() { return this.app.viewProject ? this.app.viewProject() : this.app.project; }
    isDrum() { const t = this.track; return !!(t && I.BY_ID[I.resolve(t.instrument)].drum); }
    drumRows() {
      const set = new Set(T.DRUMS.map(d => d.midi));
      (this.track?.notes || []).forEach(n => set.add(n.pitch));
      return [...set].sort((a, b) => b - a);
    }
    rowsCount() { return this.isDrum() ? this.drumRows().length : 128; }
    rowHeight() { return this.isDrum() ? Math.max(22, this.rowH + 6) : this.rowH; }
    pitchAtRow(r) { return this.isDrum() ? this.drumRows()[Math.max(0, Math.min(this.drumRows().length - 1, r))] : 127 - Math.max(0, Math.min(127, r)); }
    rowOfPitch(p) { return this.isDrum() ? this.drumRows().indexOf(p) : 127 - p; }
    gridBottom() { return this.H - this.velH; }
    xOf(b) { return this.keyW + b * this.ppb - this.scrollX; }
    beatAt(x) { return (x - this.keyW + this.scrollX) / this.ppb; }
    yOfRow(r) { return this.rulerH + r * this.rowHeight() - this.scrollY; }
    rowAt(y) { return Math.floor((y - this.rulerH + this.scrollY) / this.rowHeight()); }
    snapR(b) { return this.snap ? Math.round(b / this.snap) * this.snap : b; }
    snapF(b) { return this.snap ? Math.floor(b / this.snap + 1e-6) * this.snap : b; }
    endBeat() { const p = this.project; return p ? p.bars * p.timeSig[0] : 64; }
    clampScroll() {
      if (!this.project) return;
      if (!isFinite(this.scrollY)) this.scrollY = 0;
      if (!isFinite(this.scrollX)) this.scrollX = 0;
      const maxY = Math.max(0, this.rowsCount() * this.rowHeight() - (this.gridBottom() - this.rulerH));
      this.scrollY = Math.max(0, Math.min(maxY, this.scrollY));
      const maxX = Math.max(0, (this.endBeat() + 8) * this.ppb - (this.W - this.keyW));
      this.scrollX = Math.max(0, Math.min(maxX, this.scrollX));
    }
    focusNotes() {
      const t = this.track;
      if (!t || !this.project) return;
      if (!this.H || this.H < 130) { this._pendingFocus = true; this.sel.clear(); return; }
      if (this.isDrum()) { this.scrollY = 0; }
      else {
        const ps = t.notes.map(n => n.pitch);
        const c = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 62;
        this.scrollY = this.rowOfPitch(Math.round(c)) * this.rowHeight() - (this.gridBottom() - this.rulerH) / 2;
      }
      this.sel.clear();
      this.clampScroll(); this.invalidate();
    }

    // ------------------------------------------------------------ 命中测试
    noteAt(x, y) {
      const t = this.track; if (!t) return null;
      const r = this.rowAt(y);
      const p = this.pitchAtRow(r);
      const b = this.beatAt(x);
      for (let i = t.notes.length - 1; i >= 0; i--) {
        const n = t.notes[i];
        if (n.pitch === p && b >= n.start && b <= n.start + n.dur) return n;
      }
      return null;
    }
    area(x, y) {
      if (y < this.rulerH) return x < this.keyW ? 'corner' : 'ruler';
      if (y > this.gridBottom()) return x < this.keyW ? 'corner' : 'vel';
      return x < this.keyW ? 'keys' : 'grid';
    }

    // ------------------------------------------------------------ 鼠标交互
    down(e) {
      if (this.app.live) return;
      if (!this.project || !this.track) return;
      const t = this.track; if (!t) return;
      this.cv.focus();
      const x = e.offsetX, y = e.offsetY, area = this.area(x, y);
      this.cv.setPointerCapture(e.pointerId);
      const beat = this.beatAt(x);
      if (area === 'ruler') {
        if (e.shiftKey) { const b = Math.max(0, Math.round(beat)); this.drag = { mode: 'loop', a: b }; this.app.setLoopRange([b, b]); }
        else { this.drag = { mode: 'seek' }; this.app.seek(Math.max(0, this.snapF(beat))); }
        return;
      }
      if (area === 'keys') {
        const p = this.pitchAtRow(this.rowAt(y));
        this.pressedKey = p; this.app.previewNote(p, 0.8); this.drag = { mode: 'keys' }; this.invalidate();
        return;
      }
      if (area === 'vel') { this.drag = { mode: 'vel', changed: false }; this.velAt(x, y); return; }
      if (area !== 'grid') return;
      const n = this.noteAt(x, y);
      if (e.button === 2) { this.drag = { mode: 'erase', changed: false }; this.eraseAt(x, y); return; }
      if (n) {
        if (e.shiftKey && this.sel.has(n)) { this.sel.delete(n); this.invalidate(); return; }
        if (!this.sel.has(n)) { if (!e.shiftKey) this.sel.clear(); this.sel.add(n); }
        if (e.altKey) {
          const copies = [...this.sel].map(o => ({ ...o }));
          t.notes.push(...copies); this.sel = new Set(copies);
        }
        const edge = this.xOf(n.start + n.dur) - x < Math.min(8, (n.dur * this.ppb) / 3);
        const orig = new Map([...this.sel].map(o => [o, { start: o.start, dur: o.dur, pitch: o.pitch }]));
        this.drag = { mode: edge ? 'resize' : 'move', note: n, orig, anchorBeat: beat, anchorRow: this.rowAt(y), changed: !!e.altKey, lastPitch: n.pitch };
        this.app.previewNote(n.pitch, Math.min(0.6, n.dur * 60 / this.project.bpm), n.vel);
        this.invalidate();
        return;
      }
      if (this.tool === 'draw' && !e.ctrlKey) {
        const p = this.pitchAtRow(this.rowAt(y));
        const st = Math.max(0, this.snapF(beat));
        const nn = { pitch: p, start: +st.toFixed(4), dur: this.isDrum() ? Math.max(this.snap || 0.25, 0.25) : this.lastDur, vel: 0.8 };
        t.notes.push(nn);
        this.sel.clear(); this.sel.add(nn);
        this.drag = { mode: 'create', note: nn, changed: true };
        this.app.previewNote(p, 0.5);
        this.invalidate();
        return;
      }
      if (!e.shiftKey) this.sel.clear();
      this.drag = { mode: 'box', x0: x, y0: y, x1: x, y1: y, base: new Set(this.sel) };
      this.invalidate();
    }
    move(e) {
      if (!this.project || !this.track) return;
      const x = e.offsetX, y = e.offsetY;
      const d = this.drag;
      this.hoverRow = this.area(x, y) === 'grid' || this.area(x, y) === 'keys' ? this.rowAt(y) : null;
      if (!d) {
        const a = this.area(x, y);
        let cur = 'default';
        if (a === 'grid') {
          const n = this.noteAt(x, y);
          if (n) cur = this.xOf(n.start + n.dur) - x < Math.min(8, (n.dur * this.ppb) / 3) ? 'ew-resize' : 'grab';
          else cur = this.tool === 'draw' ? 'crosshair' : 'default';
        } else if (a === 'ruler') cur = 'pointer';
        else if (a === 'vel') cur = 'ns-resize';
        else if (a === 'keys') cur = 'pointer';
        this.cv.style.cursor = cur;
        this.invalidate();
        return;
      }
      const beat = this.beatAt(x);
      if (d.mode === 'seek') { this.app.seek(Math.max(0, this.snapF(beat))); return; }
      if (d.mode === 'loop') { const b = Math.max(0, Math.round(beat)); this.app.setLoopRange([Math.min(d.a, b), Math.max(d.a, b)]); return; }
      if (d.mode === 'keys') {
        const p = this.pitchAtRow(this.rowAt(y));
        if (p !== this.pressedKey) { this.pressedKey = p; this.app.previewNote(p, 0.6); this.invalidate(); }
        return;
      }
      if (d.mode === 'vel') { this.velAt(x, y); return; }
      if (d.mode === 'erase') { this.eraseAt(x, y); return; }
      if (d.mode === 'box') { d.x1 = x; d.y1 = y; this.boxSelect(); this.autoscroll(x, y); return; }
      const dB = this.snap ? Math.round((beat - d.anchorBeat) / this.snap) * this.snap : beat - d.anchorBeat;
      if (d.mode === 'create') {
        const end = this.snap ? Math.ceil(beat / this.snap - 1e-6) * this.snap : beat;
        d.note.dur = +Math.max(this.snap || 0.05, end - d.note.start).toFixed(4);
        this.lastDur = d.note.dur;
        this.invalidate(); this.autoscroll(x, y);
        return;
      }
      if (d.mode === 'move') {
        const dRow = this.rowAt(y) - d.anchorRow;
        const minStart = Math.min(...[...d.orig.values()].map(o => o.start));
        const dBc = Math.max(-minStart, dB);
        d.orig.forEach((o, n) => {
          n.start = +(o.start + dBc).toFixed(4);
          if (this.isDrum()) { const rows = this.drumRows(); const r0 = rows.indexOf(o.pitch); n.pitch = rows[Math.max(0, Math.min(rows.length - 1, r0 + dRow))]; }
          else n.pitch = Math.max(0, Math.min(127, o.pitch - dRow));
        });
        if (dBc !== 0 || dRow !== 0) d.changed = true;
        if (d.note.pitch !== d.lastPitch) { d.lastPitch = d.note.pitch; this.app.previewNote(d.note.pitch, 0.3, d.note.vel); }
        this.invalidate(); this.autoscroll(x, y);
        return;
      }
      if (d.mode === 'resize') {
        d.orig.forEach((o, n) => { n.dur = +Math.max(this.snap || 0.05, o.dur + dB).toFixed(4); });
        this.lastDur = d.note.dur;
        d.changed = true;
        this.invalidate();
      }
    }
    up(e) {
      const d = this.drag; this.drag = null;
      try { this.cv.releasePointerCapture(e.pointerId); } catch (_) {}
      if (this.pressedKey != null) { this.pressedKey = null; this.invalidate(); }
      if (!d) return;
      if (d.mode === 'box') { this.invalidate(); return; }
      if (d.changed) {
        const t = this.track;
        t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
        this.app.commit(d.mode === 'create' ? '添加音符' : d.mode === 'erase' ? '删除音符' : d.mode === 'vel' ? '调整力度' : '编辑音符');
      }
      this.invalidate();
    }
    dbl(e) {
      if (this.app.live) return;
      if (!this.project || !this.track) return;
      if (this.area(e.offsetX, e.offsetY) !== 'grid') return;
      const n = this.noteAt(e.offsetX, e.offsetY);
      if (!n) return;
      const t = this.track;
      t.notes.splice(t.notes.indexOf(n), 1);
      this.sel.delete(n);
      this.app.commit('删除音符');
      this.invalidate();
    }
    eraseAt(x, y) {
      const n = this.noteAt(x, y);
      if (n) { const t = this.track; t.notes.splice(t.notes.indexOf(n), 1); this.sel.delete(n); this.drag.changed = true; this.invalidate(); }
    }
    velAt(x, y) {
      const t = this.track;
      const top = this.gridBottom() + 8, h = this.velH - 14;
      const v = Math.max(0.05, Math.min(1, 1 - (y - top) / h));
      const b = this.beatAt(x);
      const tol = 6 / this.ppb;
      const targets = t.notes.filter(n => Math.abs(n.start - b) <= tol);
      const apply = targets.some(n => this.sel.has(n)) ? [...this.sel] : targets;
      apply.forEach(n => { n.vel = +v.toFixed(2); });
      if (apply.length) { this.drag.changed = true; this.invalidate(); }
    }
    boxSelect() {
      const d = this.drag, t = this.track;
      const b0 = this.beatAt(Math.min(d.x0, d.x1)), b1 = this.beatAt(Math.max(d.x0, d.x1));
      const r0 = this.rowAt(Math.min(d.y0, d.y1)), r1 = this.rowAt(Math.max(d.y0, d.y1));
      this.sel = new Set(d.base);
      t.notes.forEach(n => {
        const r = this.rowOfPitch(n.pitch);
        if (r >= r0 && r <= r1 && n.start + n.dur >= b0 && n.start <= b1) this.sel.add(n);
      });
      this.invalidate();
    }
    autoscroll(x, y) {
      let dx = 0, dy = 0;
      if (x > this.W - 30) dx = 14; else if (x < this.keyW + 10 && this.scrollX > 0) dx = -14;
      if (y > this.gridBottom() - 16) dy = 10; else if (y < this.rulerH + 10) dy = -10;
      if (dx || dy) { this.scrollX += dx; this.scrollY += dy; this.clampScroll(); }
    }
    wheel(e) {
      if (!this.project || !this.track) { e.preventDefault(); return; }
      if (this.app.live) this.app.live.follow = false;   // 手动滚动后不再自动跟随
      e.preventDefault();
      if (e.ctrlKey) {
        const b = this.beatAt(e.offsetX);
        this.ppb = Math.max(12, Math.min(400, this.ppb * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        this.scrollX = b * this.ppb - (e.offsetX - this.keyW);
      } else if (e.altKey) {
        const r = (e.offsetY - this.rulerH + this.scrollY) / this.rowHeight();
        this.rowH = Math.max(8, Math.min(34, this.rowH + (e.deltaY < 0 ? 1 : -1)));
        this.scrollY = r * this.rowHeight() - (e.offsetY - this.rulerH);
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        this.scrollX += (e.deltaX || e.deltaY);
      } else this.scrollY += e.deltaY;
      this.clampScroll(); this.invalidate();
    }

    // ------------------------------------------------------------ 编辑命令
    deleteSel() { const t = this.track; if (!this.sel.size) return; t.notes = t.notes.filter(n => !this.sel.has(n)); this.sel.clear(); this.app.commit('删除音符'); }
    selectAll() { this.sel = new Set(this.track.notes); this.invalidate(); }
    copy(cut) {
      if (!this.sel.size) return;
      const arr = [...this.sel]; const m = Math.min(...arr.map(n => n.start));
      const span = Math.max(...arr.map(n => n.start + n.dur)) - m;
      global.__clip = { notes: arr.map(n => ({ ...n, start: n.start - m })), span };
      if (cut) this.deleteSel();
    }
    paste() {
      const c = global.__clip; if (!c) return;
      const at = this.snapF(this.app.playhead || 0);
      const nn = c.notes.map(n => ({ ...n, start: +(n.start + at).toFixed(4) }));
      this.track.notes.push(...nn); this.track.notes.sort((a, b) => a.start - b.start);
      this.sel = new Set(nn); this.app.commit('粘贴');
    }
    duplicate() {
      if (!this.sel.size) return;
      const arr = [...this.sel]; const m = Math.min(...arr.map(n => n.start)); const e = Math.max(...arr.map(n => n.start + n.dur));
      const bpb = this.project.timeSig[0];
      const span = Math.ceil((e - m) / bpb - 1e-6) * bpb || bpb;
      const nn = arr.map(n => ({ ...n, start: +(n.start + span).toFixed(4) }));
      this.track.notes.push(...nn); this.track.notes.sort((a, b) => a.start - b.start);
      this.sel = new Set(nn); this.app.commit('重复');
    }
    transpose(k) {
      const list = this.sel.size ? [...this.sel] : this.track.notes;
      if (this.isDrum()) return;
      list.forEach(n => { n.pitch = Math.max(0, Math.min(127, n.pitch + k)); });
      this.app.commit(k > 0 ? '升调' : '降调');
    }
    nudge(dir) {
      const s = this.snap || 0.25;
      [...this.sel].forEach(n => { n.start = Math.max(0, +(n.start + dir * s).toFixed(4)); });
      if (this.sel.size) this.app.commit('移动');
    }
    quantize() {
      const s = this.snap || 0.25;
      const list = this.sel.size ? [...this.sel] : this.track.notes;
      list.forEach(n => { n.start = +(Math.round(n.start / s) * s).toFixed(4); n.dur = +Math.max(s, Math.round(n.dur / s) * s).toFixed(4); });
      this.app.commit('量化');
    }
    snapToScale() {
      if (this.isDrum()) return;
      const p = this.project;
      const list = this.sel.size ? [...this.sel] : this.track.notes;
      list.forEach(n => { n.pitch = T.snapToScale(n.pitch, p.key, p.scale); });
      this.app.commit('吸附调式');
    }
    humanize() {
      const list = this.sel.size ? [...this.sel] : this.track.notes;
      list.forEach(n => { n.vel = +Math.max(0.1, Math.min(1, (n.vel ?? 0.8) + (Math.random() - 0.5) * 0.16)).toFixed(2); n.start = Math.max(0, +(n.start + (Math.random() - 0.5) * 0.02).toFixed(4)); });
      this.app.commit('人性化');
    }

    // ------------------------------------------------------------ 绘制
    /** 实时写谱时镜头平滑跟随正在写入的位置 */
    liveFollow() {
      const L = this.app.live, t = this.track;
      if (!L || !L.follow || !t || !this.W) return;
      const now = performance.now();
      let maxS = -1, lo = 127, hi = 0;
      t.notes.forEach(n => {
        if (LiveFX.progress(L, n, now) <= 0) return;
        if (n.start > maxS) maxS = n.start;
        if (n.pitch < lo) lo = n.pitch;
        if (n.pitch > hi) hi = n.pitch;
      });
      if (maxS < 0) return;
      const view = this.W - this.keyW, xx = maxS * this.ppb;
      let tx = this.scrollX;
      if (xx > this.scrollX + view * 0.8 || xx < this.scrollX + view * 0.04) tx = Math.max(0, xx - view * 0.55);
      const ty = this.isDrum() ? 0 : this.rowOfPitch(Math.round((lo + hi) / 2)) * this.rowHeight() - (this.gridBottom() - this.rulerH) / 2;
      this.scrollX += (tx - this.scrollX) * 0.1;
      this.scrollY += (ty - this.scrollY) * 0.08;
      this.clampScroll();
    }
    render(playBeat) {
      const p = this.project, t = this.track;
      if (!p || !this.W) return;
      if (playBeat != null && this.follow && this.app.engine.playing) {
        const px = this.xOf(playBeat);
        if (px > this.W - 60 || px < this.keyW) { this.scrollX = playBeat * this.ppb - (this.W - this.keyW) * 0.12; this.clampScroll(); }
      }
      this.liveFollow();
      const g = this.g, th = this.theme, W = this.W, GB = this.gridBottom();
      const rh = this.rowHeight();
      const L0 = this.app.live, now0 = performance.now();
      const drum = this.isDrum();
      g.clearRect(0, 0, W, this.H);
      g.fillStyle = th['roll-bg']; g.fillRect(0, 0, W, this.H);
      const color = t ? t.color : '#0A84FF';
      const scalePcs = T.scalePcs(p.key, p.scale);
      const tonic = T.pcOf(p.key);
      const r0 = Math.max(0, Math.floor(this.scrollY / rh)), r1 = Math.min(this.rowsCount() - 1, Math.ceil((this.scrollY + GB - this.rulerH) / rh));
      // ---- 行背景
      g.save();
      g.beginPath(); g.rect(this.keyW, this.rulerH, W - this.keyW, GB - this.rulerH); g.clip();
      for (let r = r0; r <= r1; r++) {
        const y = this.yOfRow(r), pitch = this.pitchAtRow(r), pc = pitch % 12;
        g.fillStyle = drum ? (r % 2 ? th['roll-black'] : th['roll-row']) : (T.isBlack(pitch) ? th['roll-black'] : th['roll-row']);
        g.fillRect(this.keyW, y, W - this.keyW, rh);
        if (!drum && scalePcs.includes(pc)) { g.fillStyle = hexA(th.accent || '#0A84FF', pc === tonic ? 0.09 : 0.035); g.fillRect(this.keyW, y, W - this.keyW, rh); }
        if (this.hoverRow === r) { g.fillStyle = hexA(color, 0.07); g.fillRect(this.keyW, y, W - this.keyW, rh); }
        g.fillStyle = (!drum && pc === 0) ? th['roll-bar'] : th['roll-line'];
        g.fillRect(this.keyW, y + rh - 1, W - this.keyW, 1);
      }
      // ---- 纵向网格
      const bpb = p.timeSig[0];
      const b0 = Math.floor(this.beatAt(this.keyW)), b1 = Math.ceil(this.beatAt(W));
      const sub = this.snap && this.snap * this.ppb >= 7 ? this.snap : (this.ppb >= 28 ? 0.5 : 1);
      for (let b = Math.max(0, b0); b <= b1; b += sub) {
        const x = Math.round(this.xOf(b)) + 0.5;
        const isBar = Math.abs(b % bpb) < 1e-6, isBeat = Math.abs(b - Math.round(b)) < 1e-6;
        g.fillStyle = isBar ? th['roll-bar'] : isBeat ? th['roll-line'] : th['roll-line'];
        g.globalAlpha = isBar ? 1 : isBeat ? 1 : 0.5;
        g.fillRect(x - 0.5, this.rulerH, 1, GB - this.rulerH);
        if (isBar) { g.globalAlpha = 0.5; g.fillRect(x + 0.5, this.rulerH, 1, GB - this.rulerH); }
      }
      g.globalAlpha = 1;
      // ---- 循环区 & 工程外区域
      const lr = this.app.engine.loopRange;
      if (lr && lr[1] > lr[0]) { g.fillStyle = hexA(th.accent || '#0A84FF', 0.05); g.fillRect(this.xOf(lr[0]), this.rulerH, (lr[1] - lr[0]) * this.ppb, GB - this.rulerH); }
      const ex = this.xOf(this.endBeat());
      if (ex < W) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(ex, this.rulerH, W - ex, GB - this.rulerH); }
      // ---- 其它轨道幽灵音符
      if (!drum) {
        p.tracks.forEach(o => {
          if (o === t || I.BY_ID[I.resolve(o.instrument)].drum) return;
          g.fillStyle = hexA(o.color, 0.16);
          o.notes.forEach(n => {
            if (L0 && n._k && LiveFX.progress(L0, n, now0) < 1) return;
            const x = this.xOf(n.start), w = n.dur * this.ppb;
            if (x > W || x + w < this.keyW) return;
            const y = this.yOfRow(this.rowOfPitch(n.pitch));
            if (y < this.rulerH - rh || y > GB) return;
            g.fillRect(x, y + 2, Math.max(2, w - 1), rh - 4);
          });
        });
      }
      // ---- 当前轨道音符
      if (t) {
        const showName = rh >= 13;
        g.font = `600 ${Math.min(11, rh - 4)}px ${this.ff}`;
        g.textBaseline = 'middle';
        t.notes.forEach(n => {
          let x = this.xOf(n.start), w = Math.max(3, n.dur * this.ppb - 1);
          const r = this.rowOfPitch(n.pitch);
          let y = this.yOfRow(r);
          let alpha = 1, glow = 0, fl = 0;
          if (L0 && n._k) {
            // AI 写谱：音符从右侧（AI 面板方向）滑入，略带下落弧线，落位后闪一下
            const pr = LiveFX.progress(L0, n, now0);
            if (pr <= 0) return;
            if (pr < 1) {
              const e = LiveFX.ease(pr);
              x += (W + 36 - x) * (1 - e);
              y -= 30 * (1 - e) * (1 - e);
              w *= 0.5 + 0.5 * e;
              alpha = Math.min(1, pr * 2.4);
              glow = 1 - e;
            } else fl = LiveFX.flash(L0, n, now0);
          }
          if (x > W + 40 || x + w < this.keyW) return;
          if (y < this.rulerH - rh - 34 || y > GB) return;
          const s = this.sel.has(n);
          const v = n.vel ?? 0.8;
          g.globalAlpha = alpha;
          if (glow > 0.02) { g.shadowColor = color; g.shadowBlur = 18 * glow; }
          rr(g, x + 0.5, y + 1.5, w, rh - 3, Math.min(5, rh / 3));
          g.fillStyle = hexA(color, 0.55 + v * 0.45); g.fill();
          g.shadowBlur = 0;
          if (fl > 0) { g.fillStyle = `rgba(255,255,255,${(0.55 * fl * fl).toFixed(3)})`; g.fill(); }
          if (s) { g.lineWidth = 1.6; g.strokeStyle = '#ffffff'; g.stroke(); }
          else { g.lineWidth = 1; g.strokeStyle = hexA('#000000', 0.25); g.stroke(); }
          if (showName && w > 28) {
            g.fillStyle = 'rgba(255,255,255,0.92)';
            g.fillText(drum ? (T.DRUM_LABEL[n.pitch] || n.pitch).split(' ')[0] : T.midiToName(n.pitch), x + 5, y + rh / 2 + 0.5);
          }
          g.globalAlpha = 1;
        });
      }
      // ---- 框选
      if (this.drag && this.drag.mode === 'box') {
        const d = this.drag;
        g.fillStyle = hexA(th.accent || '#0A84FF', 0.12); g.strokeStyle = hexA(th.accent || '#0A84FF', 0.8); g.lineWidth = 1;
        g.fillRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
        g.strokeRect(Math.min(d.x0, d.x1) + 0.5, Math.min(d.y0, d.y1) + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      }
      g.restore();

      // ---- 力度区
      g.fillStyle = th['roll-black']; g.fillRect(this.keyW, GB, W - this.keyW, this.velH);
      g.fillStyle = th['roll-bar']; g.fillRect(this.keyW, GB, W - this.keyW, 1);
      if (t) {
        const top = GB + 8, h = this.velH - 14;
        g.save(); g.beginPath(); g.rect(this.keyW, GB, W - this.keyW, this.velH); g.clip();
        t.notes.forEach(n => {
          if (L0 && n._k && LiveFX.progress(L0, n, now0) < 1) return;
          const x = this.xOf(n.start); if (x < this.keyW - 4 || x > W) return;
          const v = n.vel ?? 0.8, yy = top + h * (1 - v);
          g.fillStyle = this.sel.has(n) ? '#ffffff' : hexA(color, 0.85);
          g.fillRect(x, yy, 2, top + h - yy);
          g.beginPath(); g.arc(x + 1, yy, 3.2, 0, Math.PI * 2); g.fill();
        });
        g.restore();
      }
      g.fillStyle = th['roll-bg']; g.fillRect(0, GB, this.keyW, this.velH);
      g.fillStyle = th['text-3']; g.font = `600 10px ${this.ff}`; g.textBaseline = 'middle';
      g.fillText('力度', 12, GB + this.velH / 2);

      // ---- 琴键
      g.save(); g.beginPath(); g.rect(0, this.rulerH, this.keyW, GB - this.rulerH); g.clip();
      for (let r = r0; r <= r1; r++) {
        const y = this.yOfRow(r), pitch = this.pitchAtRow(r);
        const pressed = this.pressedKey === pitch;
        if (drum) {
          g.fillStyle = pressed ? (th.accent || '#0A84FF') : (r % 2 ? th['roll-black'] : th['roll-row']);
          g.fillRect(0, y, this.keyW, rh);
          g.fillStyle = pressed ? '#fff' : th['text-2']; g.font = `500 10.5px ${this.ff}`;
          g.fillText((T.DRUM_LABEL[pitch] || ('#' + pitch)).split(' ')[0], 8, y + rh / 2);
        } else {
          const black = T.isBlack(pitch);
          g.fillStyle = pressed ? (th.accent || '#0A84FF') : black ? th['key-black'] : th['key-white'];
          g.fillRect(0, y, black ? this.keyW * 0.62 : this.keyW, rh);
          if (!black) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y + rh - 1, this.keyW, 1); }
          if (pitch % 12 === 0 || (rh >= 14 && !black)) {
            g.fillStyle = pressed ? '#fff' : pitch % 12 === 0 ? '#1d1d1f' : '#8e8e93';
            g.font = `${pitch % 12 === 0 ? 700 : 500} ${Math.min(10.5, rh - 3)}px ${this.ff}`;
            g.textAlign = 'right'; g.fillText(T.midiToName(pitch), this.keyW - 6, y + rh / 2 + 0.5); g.textAlign = 'left';
          }
        }
      }
      g.restore();
      g.fillStyle = th['roll-bar']; g.fillRect(this.keyW - 1, this.rulerH, 1, GB - this.rulerH);

      // ---- 标尺 + 和弦
      g.fillStyle = th['roll-bg']; g.fillRect(0, 0, W, this.rulerH);
      g.save(); g.beginPath(); g.rect(this.keyW, 0, W - this.keyW, this.rulerH); g.clip();
      if (lr && lr[1] > lr[0]) { g.fillStyle = hexA(th.accent || '#0A84FF', 0.35); rr(g, this.xOf(lr[0]), 2, (lr[1] - lr[0]) * this.ppb, 6, 3); g.fill(); }
      g.font = `600 10.5px ${this.ff}`; g.textBaseline = 'alphabetic';
      for (let b = Math.max(0, Math.floor(b0 / bpb) * bpb); b <= b1; b += bpb) {
        const x = this.xOf(b);
        g.fillStyle = th['text-2']; g.fillText(String(b / bpb + 1), x + 4, 18);
        g.fillStyle = th['roll-bar']; g.fillRect(x, 8, 1, this.rulerH - 8);
      }
      (p.chords || []).forEach(c => {
        const x = this.xOf(c.start), w = c.dur * this.ppb;
        if (x > W || x + w < this.keyW) return;
        g.fillStyle = hexA(color, 0.18); rr(g, x + 1, 21, Math.max(4, w - 2), 12, 4); g.fill();
        g.fillStyle = th.text; g.font = `700 9.5px ${this.ff}`;
        if (w > 18) g.fillText(c.chord, x + 5, 30.5);
      });
      g.restore();
      g.fillStyle = th['roll-bar']; g.fillRect(0, this.rulerH - 1, W, 1);
      g.fillStyle = th['roll-bg']; g.fillRect(0, 0, this.keyW, this.rulerH);
      g.fillStyle = th['text-3']; g.font = `600 10px ${this.ff}`;
      g.fillText(drum ? '鼓件' : p.key + ' ' + (T.MINORISH.has(p.scale) ? 'min' : 'maj'), 10, 20);

      // ---- 播放头
      const ph = playBeat != null ? playBeat : this.app.playhead;
      const px = this.xOf(ph || 0);
      if (px >= this.keyW && px <= W) {
        g.fillStyle = th.accent || '#0A84FF';
        g.fillRect(px - 0.5, this.rulerH, 1.5, GB - this.rulerH);
        g.beginPath(); g.moveTo(px - 6, 0); g.lineTo(px + 7, 0); g.lineTo(px + 0.5, 9); g.closePath(); g.fill();
      }
      this.dirty = false;
    }
  }
  global.PianoRoll = PianoRoll;
  global.__rr = rr; global.__hexA = hexA;
})(window);
