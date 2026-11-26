/* Harmonia — 内置乐器合成引擎（Web Audio 实时合成，无需外部采样，可用于实时播放与离线渲染） */
(function (global) {
  'use strict';
  const T = global.Theory;
  const noiseCache = new Map();
  const ksCache = new Map();
  const waveCache = new WeakMap();
  const curveCache = new Map();

  // ---------------------------------------------------------------- 工具函数
  function noiseBuf(ctx) {
    const sr = ctx.sampleRate;
    if (!noiseCache.has(sr)) {
      const b = ctx.createBuffer(1, sr * 2, sr);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseCache.set(sr, b);
    }
    return noiseCache.get(sr);
  }
  function noise(ctx, t, end) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf(ctx);
    s.loop = true;
    s.start(t, Math.random() * 1.5);
    s.stop(end);
    return s;
  }
  function osc(ctx, type, freq, t, end, detune = 0) {
    const o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(freq, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.start(t);
    o.stop(end);
    return o;
  }
  function gain(ctx, v = 1) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function filter(ctx, type, freq, q = 0.7, g = 0) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = Math.min(freq, ctx.sampleRate * 0.45); f.Q.value = q; f.gain.value = g;
    return f;
  }
  function periodic(ctx, id, partials) {
    let m = waveCache.get(ctx);
    if (!m) { m = new Map(); waveCache.set(ctx, m); }
    if (!m.has(id)) {
      const real = new Float32Array(partials.length + 1), imag = new Float32Array(partials.length + 1);
      partials.forEach((a, i) => { imag[i + 1] = a; });
      m.set(id, ctx.createPeriodicWave(real, imag));
    }
    return m.get(id);
  }
  function satCurve(amount) {
    if (!curveCache.has(amount)) {
      const n = 1024, c = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
      curveCache.set(amount, c);
    }
    return curveCache.get(amount);
  }
  /** ADSR 包络，返回声音彻底结束的时间 */
  function adsr(p, t, dur, { a = 0.01, d = 0.2, s = 0.7, r = 0.2, peak = 1 }) {
    a = Math.min(a, Math.max(0.003, dur * 0.85));
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.setTargetAtTime(Math.max(peak * s, 0.0001), t + a, Math.max(d, 0.002) / 3);
    p.setTargetAtTime(0.0001, t + dur, Math.max(r, 0.005) / 4);
    return t + dur + r * 1.6 + 0.05;
  }
  /** 衰减型包络（钢琴、拨弦类）：起音后自然衰减，松键时快速释放 */
  function pluckEnv(p, t, dur, { a = 0.003, tau = 1, r = 0.15, peak = 1 }) {
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.setTargetAtTime(0.0001, t + a, tau);
    p.setTargetAtTime(0.0001, t + Math.max(dur, a + 0.01), r / 4);
    return t + Math.min(dur + r * 1.6, a + tau * 5) + 0.05;
  }
  function vibrato(ctx, params, t, end, { rate = 5, depth = 10, delay = 0.2 }) {
    const l = osc(ctx, 'sine', rate, t, end);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(depth, t + delay + 0.25);
    l.connect(g);
    params.forEach(p => g.connect(p));
  }
  const velAmp = v => Math.pow(Math.max(0.05, Math.min(1, v)), 1.4);

  // ---------------------------------------------------------------- 通用减法合成音色
  function subtractive(ctx, out, f, t, dur, vel, p) {
    const end = t + dur + (p.r || 0.2) * 1.6 + 0.1;
    const amp = gain(ctx, 0);
    const env = adsr(amp.gain, t, dur, { a: p.a, d: p.d, s: p.s, r: p.r, peak: velAmp(vel) * (p.level || 0.3) });
    let node = amp;
    let flt = null;
    if (p.cutoff) {
      flt = filter(ctx, p.ftype || 'lowpass', 100, p.q || 0.7);
      const base = Math.min(p.cutoffTrack ? f * p.cutoffTrack : p.cutoff, p.cutoff);
      const peakF = Math.min(base * (1 + (p.fenv || 0) * (0.4 + vel * 0.6)), 18000);
      const fp = flt.frequency;
      if (p.fenv) {
        fp.setValueAtTime(base, t);
        fp.linearRampToValueAtTime(peakF, t + (p.fattack || 0.005));
        fp.setTargetAtTime(base * (p.fsustain ?? 1), t + (p.fattack || 0.005), (p.fdecay || 0.2) / 3);
      } else fp.setValueAtTime(base, t);
      flt.connect(amp);
      node = flt;
    }
    const pitchParams = [];
    (p.oscs || [{ type: 'sawtooth' }]).forEach(o => {
      const type = o.wave ? periodic(ctx, o.wave.id, o.wave.partials) : (o.type || 'sawtooth');
      const ox = osc(ctx, type, f * (o.ratio || 1), t, end, o.detune || 0);
      const og = gain(ctx, o.gain ?? 1);
      ox.connect(og); og.connect(node);
      pitchParams.push(ox.detune);
      if (p.scoop) { ox.detune.setValueAtTime((o.detune || 0) - p.scoop, t); ox.detune.linearRampToValueAtTime(o.detune || 0, t + (p.scoopTime || 0.07)); }
    });
    if (p.vib) vibrato(ctx, pitchParams, t, end, p.vib);
    if (p.formants) {
      // 共振峰（合唱/人声质感）：把滤波输出再送入并联带通
      const sum = gain(ctx, p.formantGain || 3);
      amp.disconnect();
      p.formants.forEach(([fr, g, q]) => { const bp = filter(ctx, 'bandpass', fr, q || 8); const bg = gain(ctx, g); amp.connect(bp); bp.connect(bg); bg.connect(sum); });
      node = sum;
      sum.connect(out);
    } else amp.connect(out);
    if (p.noise) {
      const n = noise(ctx, t, end);
      const nf = filter(ctx, p.noise.type || 'bandpass', p.noise.track ? f * p.noise.track : p.noise.freq, p.noise.q || 1);
      const ng = gain(ctx, 0);
      adsr(ng.gain, t, dur, { a: p.noise.a ?? p.a, d: p.noise.d ?? 0.1, s: p.noise.s ?? 0.3, r: p.r, peak: velAmp(vel) * p.noise.gain });
      n.connect(nf); nf.connect(ng); ng.connect(out);
    }
    return env;
  }

  // ---------------------------------------------------------------- FM 合成（电钢琴、钟、八音盒）
  function fm(ctx, out, f, t, dur, vel, p) {
    const end = t + Math.min(dur + p.r * 2, p.tau * 5 + dur) + 0.2;
    const car = osc(ctx, 'sine', f, t, end);
    const amp = gain(ctx, 0);
    const ret = pluckEnv(amp.gain, t, dur, { a: p.a || 0.002, tau: p.tau, r: p.r, peak: velAmp(vel) * (p.level || 0.35) });
    (p.mods || []).forEach(m => {
      const mo = osc(ctx, 'sine', f * m.ratio, t, end);
      const mg = ctx.createGain();
      const idx = m.index * f * (0.5 + vel * 0.7);
      mg.gain.setValueAtTime(idx, t);
      mg.gain.setTargetAtTime(idx * (m.sustain || 0.05), t, m.tau);
      mo.connect(mg); mg.connect(car.frequency);
    });
    if (p.partials) {
      p.partials.forEach(([ratio, g, tau]) => {
        const o2 = osc(ctx, 'sine', f * ratio, t, end);
        const g2 = gain(ctx, 0);
        pluckEnv(g2.gain, t, dur, { a: 0.001, tau: tau, r: p.r, peak: velAmp(vel) * (p.level || 0.35) * g });
        o2.connect(g2); g2.connect(out);
      });
    }
    car.connect(amp); amp.connect(out);
    return ret;
  }

  // ---------------------------------------------------------------- 钢琴（双弦失谐 + 亮度包络 + 击弦噪声）
  function piano(ctx, out, f, t, dur, vel, midi) {
    const tau = Math.max(0.6, 3.2 - (midi - 36) * 0.035);
    const end = t + Math.min(dur + 0.6, tau * 5) + 0.1;
    const wave = periodic(ctx, 'piano', [1, 0.55, 0.28, 0.2, 0.12, 0.08, 0.05, 0.03, 0.02]);
    const lp = filter(ctx, 'lowpass', 100, 0.5);
    const bright = Math.min(16000, f * (3 + vel * 9) + 600);
    lp.frequency.setValueAtTime(bright, t);
    lp.frequency.setTargetAtTime(Math.min(bright, f * 2.5 + 400), t + 0.01, tau * 0.35);
    const amp = gain(ctx, 0);
    const ret = pluckEnv(amp.gain, t, dur, { a: 0.002, tau, r: 0.28, peak: velAmp(vel) * 0.32 });
    [-2.5, 2.5].forEach(dt => { const o = osc(ctx, wave, f, t, end, dt); o.connect(lp); });
    if (midi < 52) { const o = osc(ctx, 'sine', f, t, end); const g = gain(ctx, 0.5); o.connect(g); g.connect(lp); }
    lp.connect(amp); amp.connect(out);
    // 击弦噪声
    const n = noise(ctx, t, t + 0.06);
    const nf = filter(ctx, 'bandpass', Math.min(f * 4, 5000), 1.2);
    const ng = gain(ctx, 0);
    ng.gain.setValueAtTime(velAmp(vel) * 0.06, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(nf); nf.connect(ng); ng.connect(out);
    return ret;
  }

  // ---------------------------------------------------------------- Karplus-Strong 拨弦物理建模（吉他、古筝、琵琶、竖琴、贝斯）
  function ksBuffer(ctx, id, midi, { decay = 3, bright = 0.6, damp = 0.5, pick = 0 }) {
    const sr = ctx.sampleRate;
    const key = sr + '|' + id + '|' + midi;
    if (ksCache.has(key)) return ksCache.get(key);
    const f = T.mtof(midi);
    const N = Math.max(2, Math.floor(sr / f - damp));
    const actual = sr / (N + damp);
    const len = Math.floor(sr * Math.min(decay * 1.1, 5));
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const ring = new Float32Array(N);
    let lp = 0, mean = 0;
    for (let i = 0; i < N; i++) { lp += bright * ((Math.random() * 2 - 1) - lp); ring[i] = lp; mean += lp; }
    mean /= N;
    for (let i = 0; i < N; i++) ring[i] -= mean;
    if (pick > 0) { const pd = Math.max(1, Math.floor(N * pick)); const tmp = ring.slice(); for (let i = 0; i < N; i++) ring[i] = tmp[i] - tmp[(i + pd) % N]; }
    const rho = Math.pow(0.001, 1 / (decay * actual));
    let idx = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const cur = ring[idx];
      const nx = ring[(idx + 1) % N];
      d[i] = cur;
      ring[idx] = rho * ((1 - damp) * cur + damp * nx);
      idx = (idx + 1) % N;
      if (i < N * 4) peak = Math.max(peak, Math.abs(cur));
    }
    const norm = peak > 0 ? 0.8 / peak : 1;
    for (let i = 0; i < len; i++) d[i] *= norm;
    const res = { buffer: buf, rate: f / actual };
    ksCache.set(key, res);
    if (ksCache.size > 360) ksCache.delete(ksCache.keys().next().value);
    return res;
  }
  function pluck(ctx, out, midi, t, dur, vel, p, id) {
    const { buffer, rate } = ksBuffer(ctx, id, midi, p);
    const play1 = (st, d, v) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(rate, st);
      const g = gain(ctx, 0);
      g.gain.setValueAtTime(velAmp(v) * (p.level || 0.5), st);
      g.gain.setTargetAtTime(0.0001, st + d, (p.r || 0.12) / 4);
      let node = src;
      if (p.lowpass) { const lf = filter(ctx, 'lowpass', p.lowpass * (0.5 + v * 0.6), 0.6); src.connect(lf); node = lf; }
      if (p.body) { const bf = filter(ctx, 'peaking', p.body, 1.2, 5); node.connect(bf); node = bf; }
      node.connect(g); g.connect(out);
      if (p.vib) {
        const l = osc(ctx, 'sine', p.vib.rate, st, st + buffer.duration);
        const lg = ctx.createGain();
        lg.gain.setValueAtTime(0, st);
        lg.gain.linearRampToValueAtTime(rate * p.vib.depth, st + p.vib.delay + 0.3);
        l.connect(lg); lg.connect(src.playbackRate);
      }
      if (p.bend) { src.playbackRate.setValueAtTime(rate * Math.pow(2, -p.bend / 1200), st); src.playbackRate.linearRampToValueAtTime(rate, st + 0.06); }
      const stopAt = Math.min(st + buffer.duration, st + d + (p.r || 0.12) * 2 + 0.05);
      src.start(st);
      src.stop(stopAt);
      return stopAt;
    };
    if (p.tremolo && dur > 0.55) {
      // 琵琶「轮指」：长音用快速重复弹奏表现
      let last = t;
      const step = 0.085;
      for (let k = 0, st = t; st < t + dur && k < 40; st += step, k++) last = play1(st, step * 1.6, vel * (k % 4 === 0 ? 1 : 0.7));
      return last;
    }
    return play1(t, dur, vel);
  }

  // ---------------------------------------------------------------- 鼓组
  function drum(ctx, out, midi, t, vel, kit) {
    const v = velAmp(vel);
    const e808 = kit === 'drums808';
    const env = (g, peak, decay, st = t) => { g.gain.setValueAtTime(peak, st); g.gain.exponentialRampToValueAtTime(0.0001, st + decay); return st + decay + 0.02; };
    const noiseHit = (type, freq, q, peak, decay, st = t) => {
      const n = noise(ctx, st, st + decay + 0.05);
      const f = filter(ctx, type, freq, q);
      const g = gain(ctx, 0);
      n.connect(f); f.connect(g); g.connect(out);
      return env(g, peak, decay, st);
    };
    const tone = (type, f0, f1, sweep, peak, decay, st = t, shaper) => {
      const o = osc(ctx, type, f0, st, st + decay + 0.05);
      o.frequency.exponentialRampToValueAtTime(f1, st + sweep);
      const g = gain(ctx, 0);
      if (shaper) { const ws = ctx.createWaveShaper(); ws.curve = satCurve(shaper); o.connect(ws); ws.connect(g); } else o.connect(g);
      g.connect(out);
      return env(g, peak, decay, st);
    };
    switch (midi) {
      case 35: case 36:
        if (e808) return tone('sine', 62, 41, 0.35, v * 1.1, 1.1, t, 2.2);
        tone('sine', 160, 48, 0.11, v * 1.0, 0.42);
        return noiseHit('highpass', 2500, 0.7, v * 0.18, 0.012);
      case 37:
        tone('triangle', 1750, 1600, 0.02, v * 0.3, 0.04);
        return noiseHit('bandpass', 2200, 3, v * 0.35, 0.035);
      case 38: case 40:
        tone('triangle', e808 ? 220 : 190, 160, 0.06, v * 0.45, 0.11);
        tone('sine', 330, 280, 0.05, v * 0.2, 0.07);
        return noiseHit('highpass', e808 ? 1800 : 1200, 0.8, v * 0.55, e808 ? 0.16 : 0.2);
      case 39: {
        let e = 0;
        [0, 0.011, 0.023].forEach(o => noiseHit('bandpass', 1300, 1.6, v * 0.55, 0.012, t + o));
        e = noiseHit('bandpass', 1200, 1.2, v * 0.45, 0.18, t + 0.03);
        return e;
      }
      case 42: return noiseHit('highpass', 7500, 0.9, v * 0.28, e808 ? 0.04 : 0.055);
      case 44: return noiseHit('highpass', 6500, 0.9, v * 0.16, 0.07);
      case 46: return noiseHit('highpass', 7000, 0.8, v * 0.26, 0.38);
      case 41: case 43: case 45: tone('sine', 105, 72, 0.2, v * 0.75, 0.42); return noiseHit('lowpass', 900, 0.7, v * 0.06, 0.05);
      case 47: case 48: tone('sine', 150, 102, 0.18, v * 0.7, 0.36); return noiseHit('lowpass', 1100, 0.7, v * 0.06, 0.05);
      case 50: tone('sine', 205, 140, 0.15, v * 0.65, 0.3); return noiseHit('lowpass', 1400, 0.7, v * 0.06, 0.05);
      case 49: case 57: noiseHit('highpass', 4500, 0.6, v * 0.32, 1.8); return noiseHit('bandpass', 9000, 0.8, v * 0.12, 2.2);
      case 51: case 59: noiseHit('bandpass', 8500, 1.2, v * 0.14, 0.7); return tone('sine', 5100, 5000, 0.1, v * 0.04, 0.6);
      case 54: { let e = 0; [0, 0.015, 0.03].forEach(o => { e = noiseHit('bandpass', 9500, 3, v * 0.22, 0.09, t + o); }); return e; }
      case 70: case 82: {
        const n = noise(ctx, t, t + 0.15);
        const f = filter(ctx, 'bandpass', 6200, 1.5);
        const g = gain(ctx, 0);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        n.connect(f); f.connect(g); g.connect(out);
        return t + 0.15;
      }
      default:
        return tone('sine', T.mtof(midi), T.mtof(midi) * 0.7, 0.15, v * 0.5, 0.3);
    }
  }

  // ---------------------------------------------------------------- 乐器目录
  const W_CLAR = { id: 'clar', partials: [1, 0, 0.45, 0, 0.25, 0, 0.12, 0, 0.06] };
  const W_ORGAN = { id: 'organ', partials: [0.55, 1, 0.65, 0.5, 0, 0.35, 0, 0.3] };
  const LIST = [
    // 键盘
    { id: 'piano', name: '三角钢琴', en: 'Grand Piano', cat: '键盘', color: '#0A84FF', range: [21, 108], desc: '明亮温暖的音乐会三角钢琴，力度敏感', play: (c, o, f, t, d, v, m) => piano(c, o, f, t, d, v, m) },
    { id: 'epiano', name: '电钢琴', en: 'Electric Piano', cat: '键盘', color: '#5E5CE6', range: [28, 103], desc: 'FM 合成的经典 Rhodes 风格电钢琴', play: (c, o, f, t, d, v) => fm(c, o, f, t, d, v, { tau: 1.4, r: 0.25, level: 0.3, mods: [{ ratio: 1, index: 1.6, tau: 0.35, sustain: 0.15 }, { ratio: 14, index: 0.35, tau: 0.03 }] }) },
    { id: 'organ', name: '管风琴', en: 'Organ', cat: '键盘', color: '#BF5AF2', range: [36, 96], desc: '拉杆式风琴，带旋转扬声器颤音', play: (c, o, f, t, d, v) => subtractive(c, o, f / 2, t, d, v, { oscs: [{ wave: W_ORGAN }], a: 0.01, d: 0.1, s: 1, r: 0.08, level: 0.22, vib: { rate: 6.2, depth: 7, delay: 0 } }) },
    { id: 'musicbox', name: '八音盒', en: 'Music Box', cat: '键盘', color: '#FF9F0A', range: [60, 108], desc: '清脆梦幻的金属簧片音色', play: (c, o, f, t, d, v) => fm(c, o, f, t, d, v, { tau: 0.7, r: 0.6, level: 0.25, partials: [[4.02, 0.3, 0.25], [10.3, 0.12, 0.08]] }) },
    { id: 'celesta', name: '钟琴', en: 'Glockenspiel', cat: '键盘', color: '#FFD60A', range: [60, 108], desc: '晶莹剔透的钟琴/钢片琴', play: (c, o, f, t, d, v) => fm(c, o, f, t, d, v, { tau: 1.2, r: 0.8, level: 0.22, mods: [{ ratio: 3.5, index: 2.2, tau: 0.5 }] }) },
    // 弦乐
    { id: 'strings', name: '弦乐组', en: 'String Ensemble', cat: '弦乐', color: '#FF375F', range: [28, 100], desc: '温暖宽广的交响弦乐群', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -11 }, { detune: 0 }, { detune: 11 }], cutoff: 5200, cutoffTrack: 7, q: 0.6, a: 0.18, d: 0.4, s: 0.85, r: 0.4, level: 0.13, vib: { rate: 5.4, depth: 11, delay: 0.3 } }) },
    { id: 'violin', name: '小提琴', en: 'Violin', cat: '弦乐', color: '#FF6482', range: [55, 103], desc: '富有歌唱性的独奏小提琴', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -4 }, { detune: 4 }], cutoff: 7000, cutoffTrack: 9, q: 0.8, a: 0.07, d: 0.3, s: 0.85, r: 0.25, level: 0.16, vib: { rate: 6, depth: 18, delay: 0.18 }, noise: { gain: 0.02, type: 'highpass', freq: 3000, a: 0.05, d: 0.2, s: 0.2 } }) },
    { id: 'cello', name: '大提琴', en: 'Cello', cat: '弦乐', color: '#D70015', range: [36, 76], desc: '深沉醇厚的大提琴', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -5 }, { detune: 5 }], cutoff: 2600, cutoffTrack: 8, q: 0.8, a: 0.1, d: 0.3, s: 0.88, r: 0.3, level: 0.2, vib: { rate: 5, depth: 14, delay: 0.25 } }) },
    { id: 'harp', name: '竖琴', en: 'Harp', cat: '弦乐', color: '#FF8FA3', range: [24, 103], desc: '物理建模竖琴，余韵悠长', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, Math.max(d, 1.2), v, { decay: 3.2, bright: 0.45, damp: 0.5, level: 0.5, r: 0.8 }, 'harp') },
    // 吉他 / 贝斯
    { id: 'guitar', name: '木吉他', en: 'Acoustic Guitar', cat: '吉他贝斯', color: '#FF9F0A', range: [40, 88], desc: 'Karplus-Strong 物理建模民谣吉他', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, d, v, { decay: 2.6, bright: 0.7, damp: 0.5, pick: 0.13, lowpass: 5200, body: 210, level: 0.45, r: 0.15 }, 'guitar') },
    { id: 'eguitar', name: '电吉他', en: 'Clean E-Guitar', cat: '吉他贝斯', color: '#FF453A', range: [40, 88], desc: '清音电吉他，带轻微合唱', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, d, v, { decay: 3.2, bright: 0.85, damp: 0.42, pick: 0.2, lowpass: 3800, level: 0.42, r: 0.12, vib: { rate: 4.5, depth: 0.0015, delay: 0.4 } }, 'eguitar') },
    { id: 'bass', name: '电贝斯', en: 'Electric Bass', cat: '吉他贝斯', color: '#30D158', range: [28, 67], desc: '饱满有弹性的指弹电贝斯', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, d, v, { decay: 2.2, bright: 0.5, damp: 0.5, pick: 0.25, lowpass: 1300, level: 0.75, r: 0.08 }, 'bass') },
    { id: 'synthBass', name: '合成贝斯', en: 'Synth Bass', cat: '吉他贝斯', color: '#32D74B', range: [24, 64], desc: '电子音乐中强劲的模拟合成贝斯', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'sawtooth' }, { type: 'square', ratio: 0.5, gain: 0.6 }], cutoff: 260, q: 5, fenv: 7, fdecay: 0.25, fsustain: 1, a: 0.004, d: 0.3, s: 0.7, r: 0.08, level: 0.3 }) },
    // 管乐
    { id: 'flute', name: '长笛', en: 'Flute', cat: '管乐', color: '#64D2FF', range: [60, 96], desc: '柔美空灵、带气息声的长笛', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'sine' }, { type: 'triangle', ratio: 2, gain: 0.12 }], a: 0.07, d: 0.2, s: 0.9, r: 0.14, level: 0.3, vib: { rate: 5, depth: 9, delay: 0.3 }, noise: { gain: 0.05, track: 1, q: 2.5, d: 0.3, s: 0.5 } }) },
    { id: 'clarinet', name: '单簧管', en: 'Clarinet', cat: '管乐', color: '#40C8E0', range: [50, 91], desc: '木质温润的单簧管', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ wave: W_CLAR }], cutoff: 3600, cutoffTrack: 5, q: 0.8, a: 0.05, d: 0.2, s: 0.9, r: 0.09, level: 0.3, vib: { rate: 5, depth: 5, delay: 0.4 } }) },
    { id: 'sax', name: '萨克斯', en: 'Saxophone', cat: '管乐', color: '#FFB340', range: [49, 81], desc: '慵懒性感的中音萨克斯', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'sawtooth' }, { type: 'square', gain: 0.3, detune: 5 }], cutoff: 3200, cutoffTrack: 6, q: 1.5, fenv: 1.2, fattack: 0.06, fdecay: 0.4, a: 0.05, d: 0.3, s: 0.85, r: 0.12, level: 0.17, scoop: 60, vib: { rate: 5.2, depth: 16, delay: 0.25 }, noise: { gain: 0.03, type: 'bandpass', freq: 2500, q: 1, s: 0.3 } }) },
    { id: 'brass', name: '铜管组', en: 'Brass Section', cat: '管乐', color: '#FFCC00', range: [40, 84], desc: '辉煌嘹亮的号角铜管', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -6 }, { detune: 6 }], cutoff: 4000, cutoffTrack: 1.2, q: 1, fenv: 5, fattack: 0.07, fdecay: 0.5, fsustain: 2.5, a: 0.04, d: 0.3, s: 0.85, r: 0.14, level: 0.17, vib: { rate: 5, depth: 6, delay: 0.4 } }) },
    // 打击乐
    { id: 'marimba', name: '马林巴', en: 'Marimba', cat: '打击乐', color: '#AC8E68', range: [45, 96], desc: '木质共鸣的马林巴琴', play: (c, o, f, t, d, v, m) => fm(c, o, f, t, Math.max(d, 0.4), v, { tau: Math.max(0.12, 0.6 - (m - 45) * 0.008), r: 0.2, level: 0.42, partials: [[3.93, 0.18, 0.05], [9.2, 0.05, 0.02]] }) },
    { id: 'vibraphone', name: '颤音琴', en: 'Vibraphone', cat: '打击乐', color: '#98989D', range: [53, 89], desc: '爵士常用的金属颤音琴', play: (c, o, f, t, d, v) => fm(c, o, f, t, d, v, { tau: 1.6, r: 0.5, level: 0.3, partials: [[4, 0.12, 0.3]], mods: [{ ratio: 1, index: 0.2, tau: 0.2 }] }) },
    { id: 'drums', name: '原声鼓组', en: 'Acoustic Kit', cat: '打击乐', color: '#8E8E93', drum: true, range: [35, 70], desc: '底鼓、军鼓、镲片、嗵鼓完整鼓组' },
    { id: 'drums808', name: '808 电子鼓', en: 'TR-808 Kit', cat: '打击乐', color: '#636366', drum: true, range: [35, 70], desc: '嘻哈与电子乐的灵魂 808 鼓机' },
    // 合成器
    { id: 'lead', name: '主音合成器', en: 'Synth Lead', cat: '合成器', color: '#00C7BE', range: [48, 96], desc: '穿透力强的锯齿+方波主音', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'square', gain: 0.6 }, { type: 'sawtooth', detune: 8 }], cutoff: 4200, q: 2, fenv: 1, fdecay: 0.3, a: 0.008, d: 0.2, s: 0.8, r: 0.12, level: 0.14, vib: { rate: 5.5, depth: 9, delay: 0.35 } }) },
    { id: 'pluck', name: '拨弦合成', en: 'Synth Pluck', cat: '合成器', color: '#66D4CF', range: [48, 96], desc: 'EDM 常用的短促拨弦合成音', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -9 }, { detune: 9 }], cutoff: 400, q: 3, fenv: 10, fdecay: 0.18, a: 0.002, d: 0.35, s: 0, r: 0.2, level: 0.2 }) },
    { id: 'pad', name: '温暖铺底', en: 'Warm Pad', cat: '合成器', color: '#5E5CE6', range: [36, 96], desc: '柔和宽广的氛围铺底', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -13 }, { detune: 13 }, { type: 'triangle', ratio: 2, gain: 0.4 }], cutoff: 1500, q: 0.6, a: 0.6, d: 1, s: 0.85, r: 1.2, level: 0.11, vib: { rate: 0.3, depth: 6, delay: 0 } }) },
    { id: 'choir', name: '人声合唱', en: 'Choir Aahs', cat: '合成器', color: '#BF5AF2', range: [48, 84], desc: '共振峰合成的「啊」声合唱', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ detune: -9 }, { detune: 0 }, { detune: 9 }], a: 0.28, d: 0.4, s: 0.9, r: 0.45, level: 0.16, formants: [[730, 1, 7], [1090, 0.55, 8], [2440, 0.3, 9]], formantGain: 3.5, vib: { rate: 5, depth: 14, delay: 0.25 } }) },
    // 民族乐器
    { id: 'guzheng', name: '古筝', en: 'Guzheng', cat: '民族乐器', color: '#FF453A', range: [38, 91], desc: '物理建模古筝，带按音颤韵', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, Math.max(d, 0.9), v, { decay: 3.6, bright: 0.82, damp: 0.4, pick: 0.08, level: 0.45, r: 0.5, vib: { rate: 5.5, depth: 0.004, delay: 0.25 }, body: 700 }, 'guzheng') },
    { id: 'pipa', name: '琵琶', en: 'Pipa', cat: '民族乐器', color: '#FF6961', range: [45, 93], desc: '清脆铿锵，长音自动「轮指」', play: (c, o, f, t, d, v, m) => pluck(c, o, m, t, d, v, { decay: 1.4, bright: 0.92, damp: 0.35, pick: 0.06, level: 0.42, r: 0.1, tremolo: true, body: 1200 }, 'pipa') },
    { id: 'erhu', name: '二胡', en: 'Erhu', cat: '民族乐器', color: '#C9402C', range: [62, 93], desc: '如泣如诉的二胡，带滑音与揉弦', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'sawtooth' }, { type: 'sawtooth', detune: 3, gain: 0.5 }], cutoff: 4200, q: 0.8, a: 0.09, d: 0.3, s: 0.85, r: 0.2, level: 0.13, scoop: 90, scoopTime: 0.1, vib: { rate: 6.2, depth: 28, delay: 0.15 }, formants: [[1000, 1, 2], [2600, 0.5, 3], [520, 0.4, 2]], formantGain: 2.2 }) },
    { id: 'dizi', name: '竹笛', en: 'Dizi', cat: '民族乐器', color: '#34C759', range: [67, 98], desc: '清亮悠扬的中国竹笛', play: (c, o, f, t, d, v) => subtractive(c, o, f, t, d, v, { oscs: [{ type: 'sine' }, { type: 'sine', ratio: 2, gain: 0.18 }, { type: 'sine', ratio: 3, gain: 0.08 }], a: 0.05, d: 0.2, s: 0.88, r: 0.12, level: 0.27, scoop: 45, scoopTime: 0.06, vib: { rate: 5.6, depth: 16, delay: 0.2 }, noise: { gain: 0.07, track: 2, q: 3, d: 0.25, s: 0.45 } }) }
  ];
  const BY_ID = {};
  LIST.forEach(i => { BY_ID[i.id] = i; });
  const ALIASES = {
    'grand piano': 'piano', 'acoustic piano': 'piano', keys: 'piano', rhodes: 'epiano', 'electric piano': 'epiano', ep: 'epiano',
    string: 'strings', violins: 'violin', viola: 'violin', contrabass: 'cello', 'double bass': 'cello',
    'acoustic guitar': 'guitar', 'electric guitar': 'eguitar', 'bass guitar': 'bass', 'electric bass': 'bass', 'synth bass': 'synthBass', synthbass: 'synthBass', '808': 'drums808',
    'drum kit': 'drums', drum: 'drums', kit: 'drums', percussion: 'drums', trumpet: 'brass', horn: 'brass', trombone: 'brass', horns: 'brass',
    saxophone: 'sax', bells: 'celesta', glockenspiel: 'celesta', bell: 'celesta', 'music box': 'musicbox', vibes: 'vibraphone',
    synth: 'lead', 'synth lead': 'lead', arp: 'pluck', 'synth pad': 'pad', vocals: 'choir', vocal: 'choir', voice: 'choir',
    zheng: 'guzheng', 'chinese flute': 'dizi', bamboo: 'dizi', xiao: 'dizi', oboe: 'clarinet', bassoon: 'clarinet'
  };
  function resolve(id) {
    if (!id) return 'piano';
    if (BY_ID[id]) return id;
    const low = String(id).toLowerCase().trim();
    const hit = LIST.find(i => i.id.toLowerCase() === low || i.en.toLowerCase() === low || i.name === id);
    if (hit) return hit.id;
    if (ALIASES[low]) return ALIASES[low];
    const part = Object.keys(ALIASES).find(k => low.includes(k));
    return part ? ALIASES[part] : 'piano';
  }

  /** 演奏单个音符。返回声音结束时间 */
  function play(ctx, out, id, midi, time, dur, vel = 0.8) {
    const inst = BY_ID[resolve(id)];
    dur = Math.max(0.03, dur);
    if (inst.drum) {
      if (global.Samples && global.Samples.playDrum) {
        try { const r = global.Samples.playDrum(ctx, out, inst.id, midi, time, vel); if (r != null) return r; } catch (e) { console.warn('鼓采样播放失败，改用合成', e); }
      }
      return drum(ctx, out, midi, time, vel, inst.id);
    }
    if (global.Samples) {
      try { const r = global.Samples.play(ctx, out, inst.id, midi, time, dur, vel); if (r != null) return r; } catch (e) { console.warn('采样播放失败，改用合成', e); }
    }
    const f = T.mtof(midi);
    return inst.play(ctx, out, f, time, dur, vel, midi);
  }

  global.Instruments = { LIST, BY_ID, resolve, play, categories: [...new Set(LIST.map(i => i.cat))] };
})(window);
