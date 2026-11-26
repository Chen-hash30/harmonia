/* Harmonia — 音频引擎：总线 / 混响 / 精确调度 / 循环 / 节拍器 / 离线渲染 / WAV 编码 */
(function (global) {
  'use strict';
  const I = global.Instruments;
  const LOOKAHEAD = 0.18;  // 秒
  const TICK = 25;         // 毫秒

  function makeImpulse(ctx, seconds = 2.8, decay = 3.2) {
    const sr = ctx.sampleRate, len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const tt = i / len;
        lp += 0.55 * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - tt, decay) * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      }
    }
    return buf;
  }

  const biquad = (ctx, type, f, q, g) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; if (g != null) b.gain.value = g; return b; };
  function buildMaster(ctx, dest) {
    const input = ctx.createGain();
    const master = ctx.createGain(); master.gain.value = 0.85;
    // 混响：低切 → 预延迟 → 卷积 → 高频阻尼（更自然、不糊）
    const reverbIn = ctx.createGain();
    const lowcut = biquad(ctx, 'highpass', 180);
    const pre = ctx.createDelay(0.2); pre.delayTime.value = 0.022;
    const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx);
    const damp = biquad(ctx, 'lowpass', 7200, 0.5);
    const reverbOut = ctx.createGain(); reverbOut.gain.value = 0.55;
    reverbIn.connect(lowcut); lowcut.connect(pre); pre.connect(conv); conv.connect(damp); damp.connect(reverbOut); reverbOut.connect(master);
    // 立体声乒乓延迟（附点八分，随速度变化）
    const delayIn = ctx.createGain();
    const dHp = biquad(ctx, 'highpass', 320), dLp = biquad(ctx, 'lowpass', 4200, 0.5);
    const dl = ctx.createDelay(2), dr = ctx.createDelay(2);
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const pl = ctx.createStereoPanner(); pl.pan.value = -0.6;
    const pr = ctx.createStereoPanner(); pr.pan.value = 0.6;
    const dOut = ctx.createGain(); dOut.gain.value = 0.6;
    delayIn.connect(dHp); dHp.connect(dLp); dLp.connect(dl);
    dl.connect(pl); pl.connect(dOut); dl.connect(dr); dr.connect(pr); pr.connect(dOut); dr.connect(fb); fb.connect(dl);
    dOut.connect(master);
    const setDelayTime = (spb, at) => { const tt = Math.min(1.9, Math.max(0.05, spb * 0.75)); [dl, dr].forEach(d => { if (at != null) d.delayTime.setTargetAtTime(tt, at, 0.05); else d.delayTime.value = tt; }); };
    setDelayTime(0.5);
    // 母带：轻微的低频温暖、减少中低频浑浊、提亮空气感，然后压缩与限幅
    const eqLow = biquad(ctx, 'lowshelf', 110, null, 1.2);
    const eqMud = biquad(ctx, 'peaking', 320, 0.9, -1.2);
    const eqAir = biquad(ctx, 'highshelf', 9500, null, 1.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.18;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08;
    input.connect(master); master.connect(eqLow); eqLow.connect(eqMud); eqMud.connect(eqAir); eqAir.connect(comp); comp.connect(limiter); limiter.connect(dest);
    return { input, master, reverbIn, delayIn, setDelayTime, comp, limiter };
  }

  function trackChain(ctx, bus, reverbIn, track, delayIn) {
    const vol = ctx.createGain(); vol.gain.value = track.volume ?? 0.8;
    const pan = ctx.createStereoPanner(); pan.pan.value = track.pan ?? 0;
    const send = ctx.createGain(); send.gain.value = track.reverb ?? 0.25;
    vol.connect(pan); pan.connect(bus); pan.connect(send); send.connect(reverbIn);
    let dsend = null;
    if (delayIn) { dsend = ctx.createGain(); dsend.gain.value = track.delay ?? 0; pan.connect(dsend); dsend.connect(delayIn); }
    return { in: vol, vol, pan, send, dsend };
  }
  // 人性化演奏：每个音符固定的细微时值与力度偏移（同一个音符每次播放和导出都一样）
  function humanJitter(ti, n) {
    let x = (Math.imul(ti + 1, 73856093) ^ Math.imul(Math.round(n.start * 960) + 7, 19349663) ^ Math.imul(n.pitch + 13, 83492791)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 2246822519) >>> 0; const a = (x & 0xffff) / 0xffff - 0.5;
    x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0; const b = (x & 0xffff) / 0xffff - 0.5;
    return [a, b];
  }
  function humanize(ti, n, drum, amount) {
    if (!amount) return [0, n.vel ?? 0.8];
    const [a, b] = humanJitter(ti, n);
    const range = drum ? (n.pitch === 35 || n.pitch === 36 ? 0.006 : 0.01) : 0.018;   // 秒（总范围）
    return [a * range * amount, Math.max(0.05, Math.min(1, (n.vel ?? 0.8) * (1 + b * 0.1 * amount)))];
  }
  const audible = (tracks) => {
    const anySolo = tracks.some(t => t.solo);
    return t => !t.mute && (!anySolo || t.solo);
  };

  class Engine {
    constructor() {
      this.ctx = null; this.playing = false; this.loop = true; this.loopRange = null; this.humanize = 1;
      this.metronome = false; this.getProject = () => null; this.onStop = null;
      this.startBeat = 0;
    }
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      this.ctx = new (global.AudioContext || global.webkitAudioContext)({ latencyHint: 'interactive' });
      const m = buildMaster(this.ctx, this.ctx.destination);
      Object.assign(this, m);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.78;
      this.limiter.connect(this.analyser);
      this.preview = this.ctx.createGain(); this.preview.gain.value = 0.8;
      const ps = this.ctx.createGain(); ps.gain.value = 0.25;
      this.preview.connect(this.input); this.preview.connect(ps); ps.connect(this.reverbIn);
    }
    setMasterVolume(v) { this.init(); this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
    spb(p) { return 60 / ((p || this.getProject()).bpm || 120); }
    beatsPerBar(p) { return ((p || this.getProject()).timeSig || [4, 4])[0]; }
    endBeat(p) { p = p || this.getProject(); return (p.bars || 16) * this.beatsPerBar(p); }

    /** 试听单个音符（钢琴卷帘、音色库、键盘输入） */
    previewNote(inst, midi, dur = 0.6, vel = 0.85) {
      this.init();
      I.play(this.ctx, this.preview, inst, midi, this.ctx.currentTime + 0.01, dur, vel);
    }
    previewChord(inst, notes, dur = 1.2, vel = 0.7) { notes.forEach(n => this.previewNote(inst, n, dur, vel)); }

    // ------------------------------------------------------------ 传输控制
    play(fromBeat = 0) {
      this.init();
      if (this.playing) this.stop(true);
      const p = this.getProject();
      const ctx = this.ctx;
      this.session = { bus: ctx.createGain(), chains: new Map() };
      this.session.bus.connect(this.input);
      this.setDelayTime(60 / p.bpm);
      p.tracks.forEach(t => this.session.chains.set(t.id, trackChain(ctx, this.session.bus, this.reverbIn, t, this.delayIn)));
      this.playing = true;
      this.anchorBeat = fromBeat;
      this.anchorTime = ctx.currentTime + 0.06;
      this.anchorBpm = p.bpm;
      this.schedBeat = fromBeat;
      this.startBeat = fromBeat;
      this._tick();
      this.timer = setInterval(() => this._tick(), TICK);
    }
    stop(silent) {
      if (!this.playing) return;
      clearInterval(this.timer);
      this.playing = false;
      const s = this.session;
      if (s) {
        const now = this.ctx.currentTime;
        s.bus.gain.setTargetAtTime(0, now, 0.015);
        setTimeout(() => { try { s.bus.disconnect(); } catch (_) {} }, 300);
      }
      this.session = null;
      if (!silent && this.onStop) this.onStop();
    }
    timeOfBeat(b) { return this.anchorTime + (b - this.anchorBeat) * 60 / this.anchorBpm; }
    currentBeat() {
      if (!this.playing) return null;
      const b = this.anchorBeat + (this.ctx.currentTime - this.anchorTime) * this.anchorBpm / 60;
      return Math.max(this.startBeat, b);
    }
    /** 播放中改变速度：以当前位置为新锚点 */
    retempo() {
      if (!this.playing) return;
      const p = this.getProject();
      const now = this.ctx.currentTime;
      const b = this.anchorBeat + (now - this.anchorTime) * this.anchorBpm / 60;
      this.anchorBeat = b; this.anchorTime = now; this.anchorBpm = p.bpm;
      this.setDelayTime(60 / p.bpm, now);
    }
    updateMix() {
      if (!this.session) return;
      const p = this.getProject();
      const now = this.ctx.currentTime;
      const ok = audible(p.tracks);
      p.tracks.forEach(t => {
        let c = this.session.chains.get(t.id);
        if (!c) { c = trackChain(this.ctx, this.session.bus, this.reverbIn, t, this.delayIn); this.session.chains.set(t.id, c); }
        c.vol.gain.setTargetAtTime(ok(t) ? (t.volume ?? 0.8) : 0, now, 0.02);
        c.pan.pan.setTargetAtTime(t.pan ?? 0, now, 0.02);
        c.send.gain.setTargetAtTime(t.reverb ?? 0.25, now, 0.02);
        if (c.dsend) c.dsend.gain.setTargetAtTime(t.delay ?? 0, now, 0.02);
      });
    }
    _range() {
      const end = this.endBeat();
      if (this.loopRange && this.loopRange[1] > this.loopRange[0]) return [this.loopRange[0], Math.min(this.loopRange[1], end)];
      return [0, end];
    }
    _tick() {
      if (!this.playing) return;
      const p = this.getProject();
      if (p.bpm !== this.anchorBpm) this.retempo();
      const horizon = this.ctx.currentTime + LOOKAHEAD;
      let horizonBeat = this.anchorBeat + (horizon - this.anchorTime) * this.anchorBpm / 60;
      let guard = 0;
      while (this.schedBeat < horizonBeat && guard++ < 8) {
        const [ls, le] = this._range();
        const segEnd = Math.min(horizonBeat, this.loop ? le : this.endBeat());
        if (segEnd > this.schedBeat) this._schedule(p, this.schedBeat, segEnd);
        this.schedBeat = Math.max(this.schedBeat, segEnd);
        const stopAt = this.loop ? le : this.endBeat();
        if (this.schedBeat >= stopAt - 1e-6) {
          if (this.loop) {
            const tEnd = this.timeOfBeat(stopAt);
            this.anchorTime = tEnd; this.anchorBeat = ls; this.schedBeat = ls; this.startBeat = ls;
            horizonBeat = this.anchorBeat + (horizon - this.anchorTime) * this.anchorBpm / 60;
          } else {
            const ms = (this.timeOfBeat(stopAt) - this.ctx.currentTime) * 1000;
            clearInterval(this.timer);
            setTimeout(() => this.stop(), Math.max(0, ms) + 60);
            return;
          }
        }
      }
    }
    _schedule(p, a, b) {
      const ok = audible(p.tracks);
      const spb = 60 / this.anchorBpm;
      const now = this.ctx.currentTime;
      p.tracks.forEach((t, ti) => {
        if (!ok(t)) return;
        let chain = this.session.chains.get(t.id);
        if (!chain) { chain = trackChain(this.ctx, this.session.bus, this.reverbIn, t, this.delayIn); this.session.chains.set(t.id, chain); }
        const drum = !!(I.BY_ID[I.resolve(t.instrument)] || {}).drum;
        for (const n of t.notes) {
          if (n.start >= a && n.start < b) {
            const [dt, v] = humanize(ti, n, drum, this.humanize);
            const when = Math.max(now, this.timeOfBeat(n.start) + dt);
            if (this.timeOfBeat(n.start) < now - 0.005) continue;
            try { I.play(this.ctx, chain.in, t.instrument, n.pitch, when, n.dur * spb, v); } catch (e) { console.warn(e); }
          }
        }
      });
      if (this.metronome) {
        const bpb = this.beatsPerBar(p);
        for (let k = Math.ceil(a - 1e-6); k < b; k++) this._click(this.timeOfBeat(k), k % bpb === 0);
      }
    }
    _click(t, accent) {
      if (t < this.ctx.currentTime) return;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = accent ? 1660 : 1100;
      g.gain.setValueAtTime(accent ? 0.35 : 0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(this.session ? this.session.bus : this.input);
      o.start(t); o.stop(t + 0.06);
    }

    // ------------------------------------------------------------ 离线渲染
    async renderProject(p, { sampleRate = 44100, tail = 3, onlyTrackId = null } = {}) {
      const spb = 60 / p.bpm;
      const bpb = (p.timeSig || [4, 4])[0];
      let endBeat = (p.bars || 16) * bpb;
      const seconds = endBeat * spb + tail;
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
      const m = buildMaster(ctx, ctx.destination);
      m.master.gain.value = this.master ? this.master.gain.value : 0.85;
      m.setDelayTime(spb);
      const ok = audible(p.tracks);
      p.tracks.forEach((t, ti) => {
        if (onlyTrackId ? t.id !== onlyTrackId : !ok(t)) return;
        const c = trackChain(ctx, m.input, m.reverbIn, t, m.delayIn);
        const drum = !!(I.BY_ID[I.resolve(t.instrument)] || {}).drum;
        for (const n of t.notes) {
          if (n.start >= endBeat) continue;
          const [dt, v] = humanize(ti, n, drum, this.humanize);
          I.play(ctx, c.in, t.instrument, n.pitch, Math.max(0.01, 0.05 + n.start * spb + dt), n.dur * spb, v);
        }
      });
      return ctx.startRendering();
    }
    async renderNote(inst, midi, dur = 1.5, tail = 1.5, sampleRate = 44100, channels = 2) {
      const ctx = new OfflineAudioContext(channels, Math.ceil((dur + tail) * sampleRate), sampleRate);
      const g = ctx.createGain(); g.gain.value = 0.9; g.connect(ctx.destination);
      I.play(ctx, g, inst, midi, 0.01, dur, 0.85);
      return ctx.startRendering();
    }
  }

  // ---------------------------------------------------------------- WAV 编码（16-bit PCM）
  function encodeWAV(buffer, { normalize = true } = {}) {
    const ch = buffer.numberOfChannels, sr = buffer.sampleRate, len = buffer.length;
    const data = [];
    let peak = 0;
    for (let c = 0; c < ch; c++) { const d = buffer.getChannelData(c); data.push(d); for (let i = 0; i < len; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; } }
    const gainN = normalize && peak > 0 ? Math.min(4, 0.97 / peak) : 1;
    const bytes = 44 + len * ch * 2;
    const ab = new ArrayBuffer(bytes);
    const v = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, bytes - 8, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    ws(36, 'data'); v.setUint32(40, len * ch * 2, true);
    let o = 44;
    for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i] * gainN));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
    return ab;
  }

  global.AudioEngine = new Engine();
  global.encodeWAV = encodeWAV;
})(window);
