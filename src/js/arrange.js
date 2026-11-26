/* Harmonia — 编曲总览（多轨区块视图；AI 写谱时音符从右侧飞入各轨道） */
(function (global) {
  'use strict';
  const T = global.Theory, I = global.Instruments;
  class Arrange {
    constructor(canvas, wrap, app) {
      this.cv = canvas; this.wrap = wrap; this.app = app; this.g = canvas.getContext('2d');
      this.rowH = 64; this.rulerH = 26; this.dirty = true; this.drag = null;
      new ResizeObserver(() => this.resize()).observe(wrap);
      canvas.addEventListener('pointerdown', e => this.down(e));
      canvas.addEventListener('pointermove', e => this.move(e));
      canvas.addEventListener('pointerup', e => { this.drag = null; try { canvas.releasePointerCapture(e.pointerId); } catch (_) {} });
    }
    get project() { return this.app.viewProject ? this.app.viewProject() : this.app.project; }
    invalidate() { this.dirty = true; }
    resize() {
      const p = this.project; if (!p) return;
      const dpr = global.devicePixelRatio || 1;
      this.W = Math.max(100, this.wrap.clientWidth);
      this.H = this.rulerH + Math.max(1, p.tracks.length) * this.rowH + 6;
      this.cv.style.height = this.H + 'px';
      this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.invalidate();
    }
    ppb() { const p = this.project; return (this.W - 14) / Math.max(1, p.bars * p.timeSig[0]); }
    beatAt(x) { return (x - 6) / this.ppb(); }
    down(e) {
      if (this.app.live) return;
      const p = this.project, x = e.offsetX, y = e.offsetY;
      if (!p) return;
      this.cv.setPointerCapture(e.pointerId);
      const b = Math.max(0, this.beatAt(x));
      if (y < this.rulerH) {
        if (e.shiftKey) { const bb = Math.round(b / p.timeSig[0]) * p.timeSig[0]; this.drag = { mode: 'loop', a: bb }; this.app.setLoopRange([bb, bb]); }
        else { this.drag = { mode: 'seek' }; this.app.seek(Math.floor(b)); }
        return;
      }
      const idx = Math.floor((y - this.rulerH) / this.rowH);
      if (p.tracks[idx]) this.app.selectTrack(p.tracks[idx].id);
      this.drag = { mode: 'seek' };
      this.app.seek(Math.floor(b));
    }
    move(e) {
      if (!this.drag || !this.project || this.app.live) return;
      const p = this.project, b = Math.max(0, this.beatAt(e.offsetX));
      if (this.drag.mode === 'seek') this.app.seek(Math.floor(b));
      else { const bpb = p.timeSig[0]; const bb = Math.round(b / bpb) * bpb; this.app.setLoopRange([Math.min(this.drag.a, bb), Math.max(this.drag.a, bb)]); }
    }
    render(playBeat) {
      const p = this.project; if (!p || !this.W) return;
      if (this.H !== this.rulerH + Math.max(1, p.tracks.length) * this.rowH + 6) this.resize();
      const g = this.g, th = this.app.roll.theme, ff = this.app.roll.ff;
      const W = this.W, ppb = this.ppb(), bpb = p.timeSig[0], ox = 6;
      const L = this.app.live, now = performance.now();
      const prog = n => (L && n._k ? LiveFX.progress(L, n, now) : 1);
      g.clearRect(0, 0, W, this.H);
      // 标尺
      g.font = `600 10px ${ff}`; g.textBaseline = 'middle';
      const step = ppb * bpb < 22 ? (ppb * bpb < 11 ? 8 : 4) : (ppb * bpb < 40 ? 2 : 1);
      for (let bar = 0; bar <= p.bars; bar++) {
        const x = ox + bar * bpb * ppb;
        g.fillStyle = th['roll-line']; g.fillRect(x, this.rulerH, 1, this.H - this.rulerH);
        if (bar % step === 0 && bar < p.bars) { g.fillStyle = th['text-3']; g.fillText(String(bar + 1), x + 3, 13); }
      }
      const lr = L ? null : this.app.engine.loopRange;
      if (lr && lr[1] > lr[0]) { g.fillStyle = __hexA(th.accent || '#0A84FF', 0.4); __rr(g, ox + lr[0] * ppb, 3, (lr[1] - lr[0]) * ppb, 5, 3); g.fill(); g.fillStyle = __hexA(th.accent || '#0A84FF', 0.05); g.fillRect(ox + lr[0] * ppb, this.rulerH, (lr[1] - lr[0]) * ppb, this.H); }
      (p.chords || []).forEach(c => {
        const x = ox + c.start * ppb, w = c.dur * ppb;
        if (w > 20) { g.fillStyle = th['text-2']; g.font = `700 9px ${ff}`; g.fillText(c.chord, x + 3, 22); }
      });
      // 轨道区块
      const selId = L ? L.selId : this.app.selTrackId;
      p.tracks.forEach((t, i) => {
        const y = this.rulerH + i * this.rowH;
        const top = y + 2, h = this.rowH - 8;
        if (t.id === selId) { g.fillStyle = th['fill'] || 'rgba(255,255,255,.04)'; g.fillRect(0, y, W, this.rowH - 4); }
        const drum = I.BY_ID[I.resolve(t.instrument)].drum;
        const used = new Array(p.bars).fill(false);
        let penX = -1;
        t.notes.forEach(n => {
          const pr = prog(n);
          if (pr < 0.85) return;   // 区块随音符落位逐渐生长
          if (L && n._k) penX = Math.max(penX, n.start + n.dur);
          const b0 = Math.floor(n.start / bpb), b1 = Math.floor((n.start + n.dur - 1e-6) / bpb);
          for (let b = b0; b <= b1 && b < p.bars; b++) used[b] = true;
        });
        let b = 0;
        const dim = t.mute || (p.tracks.some(o => o.solo) && !t.solo);
        const base = dim ? 0.35 : 1;
        g.globalAlpha = base;
        while (b < p.bars) {
          if (!used[b]) { b++; continue; }
          let e = b; while (e < p.bars && used[e]) e++;
          const x = ox + b * bpb * ppb + 1, w = (e - b) * bpb * ppb - 2;
          __rr(g, x, top, w, h, 7);
          g.fillStyle = __hexA(t.color, 0.2); g.fill();
          g.strokeStyle = __hexA(t.color, 0.7); g.lineWidth = 1; g.stroke();
          b = e;
        }
        // 迷你音符
        let lo = 127, hi = 0;
        t.notes.forEach(n => { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); });
        const span = Math.max(12, hi - lo);
        const rows = drum ? [...new Set(t.notes.map(n => n.pitch))].sort((a, c) => c - a) : null;
        const col = __hexA(t.color, 0.95);
        g.fillStyle = col;
        t.notes.forEach(n => {
          const pr = prog(n);
          if (pr <= 0) return;
          let x = ox + n.start * ppb, w = Math.max(1.2, n.dur * ppb - 0.5);
          let yy = drum ? top + 5 + (rows.indexOf(n.pitch) / Math.max(1, rows.length - 1)) * (h - 12)
            : top + 5 + (1 - (n.pitch - lo + (span - (hi - lo)) / 2) / span) * (h - 12);
          if (pr < 1) {
            const e = LiveFX.ease(pr);
            x += (W + 14 - x) * (1 - e);
            yy -= 10 * (1 - e) * (1 - e);
            g.globalAlpha = base * Math.min(1, pr * 2.4);
            g.fillRect(x, yy - 0.5, w, 3);
            g.globalAlpha = base;
            return;
          }
          const fl = L && n._k ? LiveFX.flash(L, n, now) : 0;
          if (fl > 0) { g.fillStyle = '#ffffff'; g.globalAlpha = base * (0.4 + 0.6 * (1 - fl)); g.fillRect(x, yy - 0.5, w, 3); g.fillStyle = col; g.globalAlpha = base; }
          g.fillRect(x, yy, w, 2);
        });
        // 写谱笔尖：标出这条轨道最新写到的位置
        if (L && penX > 0 && L.writing && L.writing.has(t.id)) {
          const px = ox + penX * ppb;
          g.fillStyle = __hexA(t.color, 0.9);
          g.fillRect(px - 1, top + 2, 2, h - 4);
          g.fillStyle = __hexA(t.color, 0.18);
          g.fillRect(px - 7, top + 2, 6, h - 4);
        }
        g.globalAlpha = 1;
      });
      // 播放头（写谱期间隐藏）
      if (!L) {
        const ph = playBeat != null ? playBeat : this.app.playhead;
        const px = ox + (ph || 0) * ppb;
        g.fillStyle = th.accent || '#0A84FF';
        g.fillRect(px - 0.5, 0, 1.5, this.H);
        g.beginPath(); g.moveTo(px - 5, 0); g.lineTo(px + 6, 0); g.lineTo(px + 0.5, 7); g.fill();
      }
      this.dirty = false;
    }
  }
  global.Arrange = Arrange;
})(window);
