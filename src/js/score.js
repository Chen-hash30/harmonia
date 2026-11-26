/* Harmonia — 简谱（数字谱）排版渲染 */
(function (global) {
  'use strict';
  const T = global.Theory, I = global.Instruments;
  const r4 = v => Math.round(v * 4) / 4;

  class ScoreView {
    constructor(canvas, pane, app) {
      this.cv = canvas; this.pane = pane; this.app = app; this.g = canvas.getContext('2d');
      new ResizeObserver(() => { if (!pane.classList.contains('hidden')) this.render(); }).observe(pane);
    }
    /** 单声部化 + 量化 → 时间线片段 */
    timeline(t, totalBeats) {
      let notes = t.notes.map(n => ({ pitch: n.pitch, start: r4(n.start), dur: r4(n.dur) || 0.25 })).sort((a, b) => a.start - b.start || b.pitch - a.pitch);
      const mono = [];
      notes.forEach(n => { const l = mono[mono.length - 1]; if (l && l.start === n.start) return; mono.push(n); });
      for (let i = 0; i < mono.length - 1; i++) if (mono[i].start + mono[i].dur > mono[i + 1].start) mono[i].dur = mono[i + 1].start - mono[i].start;
      const segs = [];
      let cur = 0;
      mono.forEach(n => {
        if (n.start >= totalBeats) return;
        if (n.start > cur) segs.push({ start: cur, dur: n.start - cur, pitch: null });
        const d = Math.min(n.dur, totalBeats - n.start);
        if (d > 0) segs.push({ start: n.start, dur: d, pitch: n.pitch });
        cur = n.start + d;
      });
      if (cur < totalBeats) segs.push({ start: cur, dur: totalBeats - cur, pitch: null });
      return segs;
    }
    render() {
      const p = this.app.project, t = this.app.currentTrack();
      if (!p || !t) return;
      const g = this.g, th = this.app.roll.theme, ff = this.app.roll.ff;
      const dpr = global.devicePixelRatio || 1;
      const W = Math.max(600, this.pane.clientWidth - 2);
      const bpb = p.timeSig[0], totalBeats = p.bars * bpb;
      const drum = I.BY_ID[I.resolve(t.instrument)].drum;
      const margin = 48, minBeatW = 46;
      const barMinW = bpb * minBeatW + 14;
      const perLine = Math.max(1, Math.floor((W - margin * 2) / barMinW));
      const barW = (W - margin * 2) / perLine;
      const beatW = (barW - 14) / bpb;
      const lineH = 96, headH = 124;
      const lines = Math.ceil(p.bars / perLine);
      const H = drum ? 260 : headH + lines * lineH + 40;
      this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ink = th.text || '#111', soft = th['text-2'] || '#666', acc = th.accent || '#0A84FF';
      g.fillStyle = th['roll-bg'] || '#fff'; g.fillRect(0, 0, W, H);
      // 标题
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillStyle = ink; g.font = `800 26px ${ff}`; g.fillText(p.title || '未命名作品', W / 2, 52);
      g.fillStyle = soft; g.font = `500 12.5px ${ff}`; g.fillText(`${t.name} · ${I.BY_ID[I.resolve(t.instrument)].name}`, W / 2, 76);
      const tonicPc = T.jianpuTonic(p.key, p.scale);
      g.textAlign = 'left'; g.fillStyle = ink; g.font = `700 15px ${ff}`;
      g.fillText(`1 = ${T.NOTE_NAMES[tonicPc].replace('#', '♯')}   ${p.timeSig[0]}/${p.timeSig[1]}`, margin, 104);
      g.textAlign = 'right'; g.fillText(`♩ = ${p.bpm}`, W - margin, 104);
      g.textAlign = 'left';
      if (drum) {
        g.fillStyle = soft; g.font = `500 14px ${ff}`; g.textAlign = 'center';
        g.fillText('鼓组轨道没有固定音高，不适用简谱。请在编曲轨道中选择一个旋律或和声轨道。', W / 2, 180);
        return;
      }
      const segs = this.timeline(t, totalBeats);
      // 切分为拍内片段
      const pieces = [];
      segs.forEach((s, si) => {
        let a = s.start;
        const end = s.start + s.dur;
        while (a < end - 1e-6) {
          const bi = Math.floor(a + 1e-6), e = Math.min(end, bi + 1);
          pieces.push({ beat: bi, off: a - bi, dur: e - a, pitch: s.pitch, cont: a > s.start + 1e-6, seg: si, segStartOnBeat: Math.abs(s.start - Math.round(s.start)) < 1e-6 });
          a = e;
        }
      });
      const byBeat = new Map();
      pieces.forEach(pc => { if (!byBeat.has(pc.beat)) byBeat.set(pc.beat, []); byBeat.get(pc.beat).push(pc); });
      const pos = (beat) => {
        const bar = Math.floor(beat / bpb), line = Math.floor(bar / perLine), col = bar % perLine;
        return { x: margin + col * barW + 10 + (beat - bar * bpb) * beatW, y: headH + line * lineH + 46, bar, line, col };
      };
      // 和弦标记
      g.font = `700 12px ${ff}`; g.fillStyle = acc;
      (p.chords || []).forEach(c => { if (c.start >= totalBeats) return; const q = pos(c.start); g.fillText(c.chord, q.x - 2, q.y - 34); });
      // 小节线
      for (let bar = 0; bar < p.bars; bar++) {
        const line = Math.floor(bar / perLine), col = bar % perLine;
        const x = margin + (col + 1) * barW, y = headH + line * lineH + 46;
        g.fillStyle = ink;
        if (bar === p.bars - 1) { g.fillRect(x - 5, y - 22, 1.3, 30); g.fillRect(x - 2, y - 22, 3, 30); }
        else g.fillRect(x, y - 22, 1.2, 30);
        if (col === 0) { g.fillStyle = soft; g.font = `500 9.5px ${ff}`; g.fillText(String(bar + 1), margin - 18, y - 22); }
      }
      // 音符
      const lastX = {};
      const numFont = `600 19px ${ff}`;
      byBeat.forEach((list, beat) => {
        const base = pos(beat);
        const lineGroups = { 1: [], 2: [] };
        list.forEach((pc, idx) => {
          const x = base.x + (pc.off + pc.dur / 2) * beatW;
          const y = base.y;
          const full = list.length === 1 && pc.dur > 0.999;
          let text, isDot = false;
          if (pc.pitch == null) text = '0';
          else if (pc.cont && full) text = '–';
          else if (pc.cont && idx === 0 && pc.off === 0 && pc.dur === 0.5 && pc.segStartOnBeat && (pieces.find(q => q.seg === pc.seg && q.beat === beat - 1)?.dur === 1)) { text = '·'; isDot = true; }
          else text = null;
          const lines = full ? 0 : pc.dur <= 0.25 + 1e-6 ? 2 : pc.dur < 0.999 ? 1 : 0;
          if (lines >= 1 && !isDot) lineGroups[1].push(x);
          if (lines >= 2 && !isDot) lineGroups[2].push(x);
          g.textAlign = 'center'; g.fillStyle = ink;
          if (text) {
            g.font = text === '·' ? `900 22px ${ff}` : numFont;
            g.fillText(text, x, y);
          } else {
            const jp = T.toJianpu(pc.pitch, tonicPc);
            g.font = numFont; g.fillText(String(jp.num), x, y);
            if (jp.acc) { g.font = `600 11px ${ff}`; g.fillText(jp.acc === '#' ? '♯' : '♭', x - 9, y - 10); }
            for (let k = 0; k < Math.abs(jp.oct) && k < 3; k++) {
              g.beginPath();
              if (jp.oct > 0) g.arc(x, y - 21 - k * 6, 2, 0, Math.PI * 2);
              else g.arc(x, y + 8 + lines * 4 + k * 6, 2, 0, Math.PI * 2);
              g.fill();
            }
            if (pc.dur === 0.75) { g.font = `900 16px ${ff}`; g.fillText('·', x + 10, y); }
            if (pc.cont && lastX[pc.seg] != null) {
              // 连音线
              const x0 = lastX[pc.seg];
              g.strokeStyle = ink; g.lineWidth = 1.2; g.beginPath();
              g.moveTo(x0 + 2, y - 22); g.quadraticCurveTo((x0 + x) / 2, y - 32, x - 2, y - 22); g.stroke();
            }
          }
          if (!isDot) lastX[pc.seg] = x;
        });
        // 减时线（下划线）
        [1, 2].forEach(lv => {
          const xs = lineGroups[lv]; if (!xs.length) return;
          const half = beatW / (list.length * 2) * 0.8;
          g.fillStyle = ink;
          g.fillRect(Math.min(...xs) - Math.max(6, half), base.y + 3 + (lv - 1) * 4, Math.max(...xs) - Math.min(...xs) + Math.max(12, half * 2), 1.4);
        });
      });
      g.textAlign = 'left';
      g.fillStyle = soft; g.font = `500 10px ${ff}`;
      g.fillText('Harmonia · AI 音乐写谱', margin, H - 16);
    }
    toPNG() { return this.cv.toDataURL('image/png'); }
  }
  global.ScoreView = ScoreView;
})(window);
