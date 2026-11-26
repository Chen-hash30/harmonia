/* Harmonia — 音乐识别：解码 → 节拍/速度 → 调性 → 和弦 → 旋律/低音转录 → 鼓点 → 乐器特征识别 */
(function (global) {
  'use strict';
  const T = global.Theory;
  const SR = 22050;
  const yieldUI = () => new Promise(r => setTimeout(r, 0));

  // ---------------------------------------------------------------- FFT（基 2 迭代实现）
  const fftCache = new Map();
  function getFFT(n) {
    if (fftCache.has(n)) return fftCache.get(n);
    const bits = Math.log2(n);
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    const fn = (re, im, inverse) => {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = i, k = 0; j < i + half; j++, k += step) {
            const l = j + half, c = cos[k], s = inverse ? sin[k] : -sin[k];
            const tr = re[l] * c - im[l] * s, ti = re[l] * s + im[l] * c;
            re[l] = re[j] - tr; im[l] = im[j] - ti; re[j] += tr; im[j] += ti;
          }
        }
      }
    };
    fftCache.set(n, fn);
    return fn;
  }

  // ---------------------------------------------------------------- McLeod 基频检测（NSDF）
  function makeMPM(W) {
    const N = W * 2, fft = getFFT(N);
    const re = new Float64Array(N), im = new Float64Array(N), nsdf = new Float64Array(W);
    return function (x, off, sr, fmin, fmax) {
      re.fill(0); im.fill(0);
      let energy = 0;
      for (let i = 0; i < W; i++) { const v = x[off + i] || 0; re[i] = v; energy += v * v; }
      const rms = Math.sqrt(energy / W);
      if (rms < 1e-4) return { f: 0, clarity: 0, rms };
      fft(re, im, false);
      for (let i = 0; i < N; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
      fft(re, im, true);
      const tauMin = Math.max(2, Math.floor(sr / fmax)), tauMax = Math.min(W - 2, Math.ceil(sr / fmin));
      let m = 2 * energy;
      nsdf[0] = 1;
      for (let t = 1; t <= tauMax + 1; t++) {
        const a = x[off + t - 1] || 0, b = x[off + W - t] || 0;
        m -= a * a + b * b;
        nsdf[t] = m > 1e-9 ? 2 * (re[t] / N) / m : 0;
      }
      // 正向过零之间的峰值
      const peaks = [];
      let t = 1;
      while (t < tauMax && nsdf[t] > 0) t++;
      while (t < tauMax) {
        while (t < tauMax && nsdf[t] <= 0) t++;
        let best = t, bv = -1;
        while (t < tauMax && nsdf[t] > 0) { if (nsdf[t] > bv) { bv = nsdf[t]; best = t; } t++; }
        if (bv > 0 && best >= tauMin) peaks.push([best, bv]);
      }
      if (!peaks.length) return { f: 0, clarity: 0, rms };
      const maxV = Math.max(...peaks.map(p => p[1]));
      const pk = peaks.find(p => p[1] >= maxV * 0.88);
      const i0 = pk[0];
      const y0 = nsdf[i0 - 1], y1 = nsdf[i0], y2 = nsdf[i0 + 1];
      const den = y0 - 2 * y1 + y2;
      const shift = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
      return { f: sr / (i0 + Math.max(-0.5, Math.min(0.5, shift))), clarity: pk[1], rms };
    };
  }

  async function renderAt(decoded, seconds, sr, filters = []) {
    const oc = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * sr)), sr);
    const src = oc.createBufferSource();
    src.buffer = decoded;
    let node = src;
    filters.forEach(([type, freq, q]) => { const f = oc.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.707; node.connect(f); node = f; });
    node.connect(oc.destination);
    src.start(0);
    const r = await oc.startRendering();
    return r.getChannelData(0);
  }

  const median = arr => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };
  const mean = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const sigm = (x, k = 1) => 1 / (1 + Math.exp(-k * x));

  // ---------------------------------------------------------------- 音高轨迹 → 音符
  function trackToNotes(frames, hopSec, { minMidi, maxMidi, minFrames = 2, clarityThr = 0.75, gate = 0, tuning = 0, t0 = 0, mergeGap = 0 }) {
    const mid = frames.map(fr => (fr.f > 0 && fr.clarity >= clarityThr && fr.rms >= gate) ? T.ftom(fr.f) - tuning : 0)
      .map(m => (m >= minMidi - 0.5 && m <= maxMidi + 0.5) ? m : 0);
    // 中值平滑（5 帧）
    const sm = mid.map((_, i) => {
      const w = mid.slice(Math.max(0, i - 2), i + 3);
      const voiced = w.filter(v => v > 0);
      return voiced.length * 2 > w.length ? median(voiced) : 0;
    });
    const notes = [];
    let cur = null;
    const flush = () => {
      if (cur && cur.vals.length >= minFrames) notes.push({ pitch: Math.round(median(cur.vals)), t: t0 + cur.start * hopSec, d: cur.vals.length * hopSec, vel: clamp01(0.45 + cur.amp / cur.vals.length * 6), i0: cur.start, i1: cur.start + cur.vals.length, ar: cur.amp / cur.vals.length });
      cur = null;
    };
    sm.forEach((m, i) => {
      if (!m) { flush(); return; }
      if (cur && Math.abs(m - median(cur.vals.slice(-4))) < 0.65) { cur.vals.push(m); cur.amp += frames[i].rms; }
      else { flush(); cur = { start: i, vals: [m], amp: frames[i].rms }; }
    });
    flush();
    // 合并极短间隙的同音
    const merged = [];
    notes.forEach(n => {
      const last = merged[merged.length - 1];
      let ok = last && last.pitch === n.pitch && n.t - (last.t + last.d) < Math.max(hopSec * 1.5, mergeGap);
      if (ok && mergeGap && n.i0 - last.i1 > 1) {
        let g = 0, c = 0; for (let k = last.i1; k < n.i0; k++) { g += frames[k].rms; c++; }
        ok = c === 0 || g / c > 0.5 * last.ar;
      }
      if (ok) { last.d = n.t + n.d - last.t; last.i1 = n.i1; }
      else merged.push(n);
    });
    return merged;
  }

  // ---------------------------------------------------------------- 调性（Krumhansl-Kessler 调性轮廓）
  const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function corr(a, b) {
    const ma = mean(a), mb = mean(b);
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return n / Math.sqrt(da * db + 1e-12);
  }
  function detectKey(chroma) {
    const res = [];
    for (let r = 0; r < 12; r++) {
      const rot = i => chroma[(i + r) % 12];
      const c = Array.from({ length: 12 }, (_, i) => rot(i));
      res.push({ key: T.NOTE_NAMES[r], scale: 'major', score: corr(c, KK_MAJ) });
      res.push({ key: T.NOTE_NAMES[r], scale: 'minor', score: corr(c, KK_MIN) });
    }
    res.sort((a, b) => b.score - a.score);
    return { ...res[0], confidence: clamp01((res[0].score - res[1].score) * 4 + res[0].score * 0.5), alternatives: res.slice(1, 4) };
  }

  // ---------------------------------------------------------------- 和弦识别（模板匹配 + 调内加权）
  function chordTemplates(key, scale) {
    const inKey = new Set(T.chordsInKey(key, scale));
    const list = [];
    for (let r = 0; r < 12; r++) {
      [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['sus4', [0, 5, 7]]].forEach(([q, iv]) => {
        const tpl = new Array(12).fill(0);
        iv.forEach((x, k) => { tpl[(r + x) % 12] = k === 0 ? 1.2 : 1; });
        const name = T.NOTE_NAMES[r] + q;
        const base = T.NOTE_NAMES[r] + (q.startsWith('m') && q !== 'maj7' ? 'm' : '');
        const bonus = inKey.has(base) ? 0.06 : 0;
        const penalty = q === '' || q === 'm' ? 0 : 0.06;
        list.push({ name, tpl, bonus: bonus - penalty, root: r, ext: iv.length > 3 ? iv[3] : (q === 'sus4' ? 5 : null), tri: q === 'sus4' ? [0, 0, 7] : iv });
      });
    }
    return list;
  }
  function cosine(a, b) { let n = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { n += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return n / Math.sqrt(x * y + 1e-12); }

  // ---------------------------------------------------------------- 主分析流程
  async function analyze(arrayBuffer, onProgress = () => {}, opts = {}) {
    const maxSec = opts.maxSeconds || 300;
    onProgress(0.02, '正在解码音频…');
    const tmp = new OfflineAudioContext(1, 1, 44100);
    const decoded = await tmp.decodeAudioData(arrayBuffer.slice(0));
    const seconds = Math.min(decoded.duration, maxSec);
    onProgress(0.06, '重采样与滤波…');
    const full = await renderAt(decoded, seconds, SR);
    const melodySig = await renderAt(decoded, seconds, SR, [['highpass', 170, 0.7], ['highpass', 170, 0.7], ['lowpass', 5000, 0.7]]);
    const BSR = 11025;
    const bassSig = await renderAt(decoded, seconds, BSR, [['lowpass', 260, 0.7], ['lowpass', 260, 0.7], ['highpass', 32, 0.7]]);

    // 波形概览
    const peaks = new Float32Array(1600);
    const per = Math.max(1, Math.floor(full.length / 1600));
    for (let i = 0; i < 1600; i++) { let mx = 0; for (let j = i * per; j < Math.min(full.length, (i + 1) * per); j++) { const a = Math.abs(full[j]); if (a > mx) mx = a; } peaks[i] = mx; }

    // ---------- 频谱帧：色度、谱通量、频带能量、质心、平坦度
    onProgress(0.1, '频谱分析…');
    const NFFT = 2048, HOP = 512, hopSec = HOP / SR, nBins = NFFT / 2;
    const fft = getFFT(NFFT);
    const win = new Float64Array(NFFT).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT));
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
    const binPc = new Int8Array(nBins).fill(-1);
    const binW = new Float32Array(nBins);
    const binLo = new Uint8Array(nBins);
    for (let k = 1; k < nBins; k++) {
      const f = k * SR / NFFT;
      if (f >= 55 && f <= 4200) { const m = T.ftom(f); binPc[k] = ((Math.round(m) % 12) + 12) % 12; binW[k] = 1 - Math.min(1, Math.abs(m - Math.round(m)) * 1.6); binLo[k] = f >= 98 && f <= 1050 ? 1 : 0; }
    }
    const bandOf = f => f < 150 ? 0 : f < 400 ? 1 : f < 2500 ? 2 : f < 6000 ? 3 : 4;
    const binBand = new Int8Array(nBins).map((_, k) => bandOf(k * SR / NFFT));
    const nFrames = Math.max(1, Math.floor((full.length - NFFT) / HOP));
    const chromaF = [], chromaLoF = [], flux = new Float32Array(nFrames), fluxLow = new Float32Array(nFrames), fluxMid = new Float32Array(nFrames), fluxHigh = new Float32Array(nFrames);
    const bands = [], centroid = new Float32Array(nFrames), flat = new Float32Array(nFrames), frameE = new Float32Array(nFrames);
    let prevLm = new Float32Array(nBins);
    for (let fi = 0; fi < nFrames; fi++) {
      const off = fi * HOP;
      for (let i = 0; i < NFFT; i++) { re[i] = full[off + i] * win[i]; im[i] = 0; }
      fft(re, im, false);
      const chroma = new Float32Array(12), chromaLo = new Float32Array(12);
      const be = new Float32Array(5);
      let fl = 0, flL = 0, flM = 0, flH = 0, cNum = 0, cDen = 0, logSum = 0, linSum = 0, hiCount = 0;
      const lmArr = new Float32Array(nBins);
      for (let k = 1; k < nBins; k++) {
        const mg = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        const lm = Math.log(1 + 100 * mg);
        lmArr[k] = lm;
        const d = lm - prevLm[k];
        if (d > 0) { fl += d; const b = binBand[k]; if (b === 0) flL += d; else if (b === 2) flM += d; else if (b >= 3) flH += d; }
        if (binPc[k] >= 0) { chroma[binPc[k]] += lm * binW[k]; if (binLo[k]) chromaLo[binPc[k]] += lm * binW[k] * (1 + 150 / (k * SR / NFFT)); }
        be[binBand[k]] += mg * mg;
        cNum += k * mg; cDen += mg;
        if (k > nBins * 0.25) { logSum += Math.log(mg + 1e-9); linSum += mg; hiCount++; }
      }
      prevLm = lmArr;
      flux[fi] = fl; fluxLow[fi] = flL; fluxMid[fi] = flM; fluxHigh[fi] = flH;
      chromaF.push(chroma); chromaLoF.push(chromaLo); bands.push(be);
      centroid[fi] = cDen > 0 ? (cNum / cDen) * SR / NFFT : 0;
      flat[fi] = hiCount && linSum > 0 ? Math.exp(logSum / hiCount) / (linSum / hiCount) : 0;
      frameE[fi] = be.reduce((a, b) => a + b, 0);
      if (fi % 300 === 0) { onProgress(0.1 + 0.3 * fi / nFrames, '频谱分析…'); await yieldUI(); }
    }

    // ---------- 速度与节拍
    onProgress(0.42, '检测速度与节拍…');
    const cOff = (NFFT / 2) / SR;            // 帧中心时间偏移
    const fr = 1 / hopSec;
    // 分频段归一化加权：低频（底鼓/低音）与中频（军鼓/和声变化）决定拍点，高频镲片权重较低，避免八分音符相位混淆
    const bandNorm = arr => { const m = mean(Array.from(arr)) || 1; return Array.from(arr, v => v / m); };
    const oL = bandNorm(fluxLow), oM = bandNorm(fluxMid), oH = bandNorm(fluxHigh);
    const onset = oL.map((v, i) => v * 1.0 + oM[i] * 0.8 + oH[i] * 0.3);
    const W = Math.round(fr * 0.5);
    const env = onset.map((v, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - W); j < Math.min(onset.length, i + W); j++) { s += onset[j]; c++; } return Math.max(0, v - s / c); });
    const acf = lag => { let s = 0; for (let i = 0; i + lag < env.length; i++) s += env[i] * env[i + lag]; return s / (env.length - lag); };
    let best = { bpm: 120, score: -1 };
    const scores = [];
    for (let bpm = 60; bpm <= 200; bpm += 0.25) {
      const lag = 60 * fr / bpm;
      const l0 = Math.floor(lag), fracL = lag - l0;
      const a = acf(l0) * (1 - fracL) + acf(l0 + 1) * fracL;
      const a2 = (acf(Math.round(lag * 2)) + acf(Math.round(lag / 2))) * 0.25;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110) / 0.75, 2));
      const sc = (a + a2) * prior;
      scores.push([bpm, sc]);
      if (sc > best.score) best = { bpm, score: sc };
    }
    // 精细化：在 ±1.2 BPM 内用梳状对齐寻找最佳速度（避免长曲目相位漂移）
    let fine = best.bpm, fineScore = -1;
    for (let b = best.bpm - 1.2; b <= best.bpm + 1.2001; b += 0.05) {
      const per = 60 * fr / b;
      for (let ph = 0; ph < per; ph += 0.5) { let sc = 0; for (let t = ph; t < env.length; t += per) sc += env[Math.round(t)] || 0; if (sc > fineScore) { fineScore = sc; fine = b; } }
    }
    const bpmExact = Math.abs(fine - Math.round(fine)) < 0.2 ? Math.round(fine) : fine;
    let bpm = Math.round(bpmExact);
    const sortedSc = scores.map(s => s[1]).sort((a, b) => b - a);
    const tempoConf = clamp01((best.score - median(sortedSc)) / (best.score + 1e-9));
    const period = 60 * fr / bpmExact;
    // 拍点相位（帧）
    let bestPhase = 0, bestPS = -1;
    for (let ph = 0; ph < period; ph += 0.25) {
      let s = 0;
      for (let t = ph; t < env.length; t += period) { const k = Math.round(t); s += (env[k] || 0) + 0.5 * ((env[k - 1] || 0) + (env[k + 1] || 0)); }
      if (s > bestPS) { bestPS = s; bestPhase = ph; }
    }
    // 每拍：低频起音强度 + 和声变化（和弦通常在强拍变化）
    const lowEnv = Array.from(fluxLow);
    const beatFrames = [];
    for (let t = bestPhase; t < nFrames; t += period) beatFrames.push(t);
    const chromaAvg = (f0, f1) => { const c = new Array(12).fill(0); for (let f = Math.max(0, Math.floor(f0)); f < Math.min(nFrames, Math.floor(f1)); f++) for (let k = 0; k < 12; k++) c[k] += chromaLoF[f][k]; return c; };
    const cosD = (x, y) => { let n = 0, a = 0, b = 0; for (let k = 0; k < 12; k++) { n += x[k] * y[k]; a += x[k] * x[k]; b += y[k] * y[k]; } return 1 - n / Math.sqrt(a * b + 1e-12); };
    const nov = beatFrames.map((t, i) => i === 0 ? 0 : cosD(chromaAvg(t - period, t), chromaAvg(t, t + period)));
    const lowB = beatFrames.map(t => lowEnv[Math.round(t)] || 0);
    const nm = mean(nov) || 1, lm = mean(lowB) || 1;
    const accent = beatFrames.map((_, i) => nov[i] / nm * 1.4 + lowB[i] / lm * 0.6);
    const contrast = bp => {
      const st = new Array(bp).fill(0), cnt = new Array(bp).fill(0);
      accent.forEach((v, i) => { st[i % bp] += v; cnt[i % bp]++; });
      const avg = st.map((v, i) => v / Math.max(1, cnt[i]));
      const mx = Math.max(...avg), mu = mean(avg);
      return { idx: avg.indexOf(mx), ratio: mx / (mu + 1e-9) };
    };
    const c4 = contrast(4), c3 = contrast(3);
    const bpb = (c3.ratio > c4.ratio * 1.12 && acf(Math.round(period * 3)) > acf(Math.round(period * 4))) ? 3 : 4;
    const downIdx = (bpb === 3 ? c3 : c4).idx;
    const spb = 60 / bpmExact;
    let downbeatSec = (bestPhase + downIdx * period) * hopSec + cOff;
    while (downbeatSec - spb * bpb > -spb * 0.25) downbeatSec -= spb * bpb;
    while (downbeatSec < -spb * 0.25) downbeatSec += spb * bpb;
    let pickupBars = 1;
    if (downbeatSec < spb * 0.5) { pickupBars = 0; }
    const secToBeat = s => (s - downbeatSec) / spb + pickupBars * bpb;

    // ---------- 旋律音高（谐波显著性：在多声部混音中寻找最突出的谐波序列）
    onProgress(0.5, '提取主旋律音高…');
    const MN = 4096, MHOP = 512, mHopSec = MHOP / SR, mOff = (MN / 2) / SR;
    const mfft = getFFT(MN);
    const mwin = new Float64Array(MN).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / MN));
    const mre = new Float64Array(MN), mim = new Float64Array(MN), mmag = new Float32Array(MN / 2);
    const binHz = SR / MN;
    const cands = []; for (let m = 48; m <= 93.001; m += 0.2) cands.push(m);
    const candF = cands.map(m => T.mtof(m));
    const HW = [1, 0.8, 0.64, 0.51, 0.41, 0.33, 0.26, 0.21];
    const sal = new Float32Array(cands.length);
    const melFrames = [];
    const nM = Math.max(0, Math.floor((melodySig.length - MN) / MHOP));
    for (let i = 0; i < nM; i++) {
      const off = i * MHOP; let e = 0;
      for (let k = 0; k < MN; k++) { const v = melodySig[off + k]; mre[k] = v * mwin[k]; mim[k] = 0; e += v * v; }
      const rms = Math.sqrt(e / MN);
      if (rms < 1e-4) { melFrames.push({ f: 0, clarity: 0, rms, sal: 0 }); continue; }
      mfft(mre, mim, false);
      for (let k = 0; k < MN / 2; k++) mmag[k] = Math.sqrt(Math.sqrt(mre[k] * mre[k] + mim[k] * mim[k]));
      let bestS = -1, bi = 0;
      for (let c = 0; c < cands.length; c++) {
        const f0 = candF[c]; let sm = 0, fund = 0, maxh = 0;
        for (let h = 1; h <= 8; h++) {
          const b = Math.round(f0 * h / binHz); if (b >= MN / 2 - 2) break;
          const m = Math.max(mmag[b - 1], mmag[b], mmag[b + 1]);
          sm += HW[h - 1] * m; if (h === 1) fund = m; if (m > maxh) maxh = m;
        }
        sm *= 0.35 + 0.65 * Math.min(1, fund / (maxh + 1e-9));
        sal[c] = sm; if (sm > bestS) { bestS = sm; bi = c; }
      }
      let m0 = cands[bi];
      if (bi > 0 && bi < cands.length - 1) { const y0 = sal[bi - 1], y1 = sal[bi], y2 = sal[bi + 1]; const d = y0 - 2 * y1 + y2; if (d < 0) m0 += 0.2 * Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / d)); }
      melFrames.push({ f: T.mtof(m0), clarity: 0, rms, sal: bestS });
      if (i % 250 === 0) { onProgress(0.5 + 0.2 * i / Math.max(1, nM), '提取主旋律音高…'); await yieldUI(); }
    }
    const salRef = pct(melFrames.map(f => f.sal), 0.95) || 1;
    melFrames.forEach(f => { f.clarity = Math.min(1, f.sal / salRef); });
    const voicedM = melFrames.filter(f => f.f > 0 && f.clarity > 0.45);
    // 全局调音偏差（录音不在 A=440 时校正）
    let sx = 0, sy = 0;
    voicedM.forEach(f => { const d = T.ftom(f.f); const ang = 2 * Math.PI * (d - Math.round(d)); sx += Math.cos(ang); sy += Math.sin(ang); });
    const tuning = voicedM.length ? Math.atan2(sy, sx) / (2 * Math.PI) : 0;
    const gateM = pct(melFrames.map(f => f.rms), 0.9) * 0.12;
    const melodyRaw = trackToNotes(melFrames, mHopSec, { minMidi: 48, maxMidi: 93, minFrames: 3, clarityThr: 0.4, gate: gateM, tuning, t0: mOff });

    // ---------- 低音
    onProgress(0.72, '提取低音线条…');
    const BW = 1024, BHOP = 256, bHopSec = BHOP / BSR;
    const bmpm = makeMPM(BW);
    const bassFrames = [];
    const nB = Math.max(0, Math.floor((bassSig.length - BW) / BHOP));
    for (let i = 0; i < nB; i++) {
      bassFrames.push(bmpm(bassSig, i * BHOP, BSR, 36, 260));
      if (i % 400 === 0) { onProgress(0.72 + 0.1 * i / Math.max(1, nB), '提取低音线条…'); await yieldUI(); }
    }
    const gateB = pct(bassFrames.map(f => f.rms), 0.9) * 0.18;
    const bassRaw = trackToNotes(bassFrames, bHopSec, { minMidi: 24, maxMidi: 60, minFrames: 4, clarityThr: 0.8, gate: gateB, tuning, t0: (BW / 2) / BSR, mergeGap: 0.16 });

    // ---------- 调性
    onProgress(0.84, '识别调性与和弦…');
    const chromaTotal = new Array(12).fill(0);
    chromaF.forEach((c, i) => { const w = Math.sqrt(frameE[i]); for (let k = 0; k < 12; k++) chromaTotal[k] += c[k] * w; });
    const hist = new Array(12).fill(0);
    melodyRaw.forEach(n => { hist[n.pitch % 12] += n.d; });
    bassRaw.forEach(n => { hist[n.pitch % 12] += n.d * 1.3; });
    const norm = a => { const m = Math.max(...a) || 1; return a.map(v => v / m); };
    const chromaN = norm(chromaTotal), histN = norm(hist);
    const combined = chromaN.map((v, i) => v + 0.6 * histN[i]);
    const key = detectKey(combined);

    // ---------- 和弦（逐拍）
    const tpls = chordTemplates(key.key, key.scale);
    const beatChords = [];
    const totalBeats = Math.ceil(secToBeat(seconds));
    const eMed = median(Array.from(frameE));
    for (let b = 0; b < totalBeats; b++) {
      const s0 = downbeatSec + (b - pickupBars * bpb) * spb, s1 = s0 + spb;
      const f0 = Math.max(0, Math.floor((s0 - cOff) / hopSec)), f1 = Math.min(nFrames, Math.ceil((s1 - cOff) / hopSec));
      if (f1 <= f0) { beatChords.push(null); continue; }
      const c = new Array(12).fill(0); let e = 0;
      for (let f = f0; f < f1; f++) { const w = (oL[f] > 2.5 || oH[f] > 3) ? 0.25 : 1; for (let k = 0; k < 12; k++) c[k] += chromaLoF[f][k] * w; e += frameE[f]; }
      // 低音加权：低音音级通常就是和弦根音
      let bassPc = -1, bassOv = 0;
      bassRaw.forEach(n => { const ov = Math.min(s1, n.t + n.d) - Math.max(s0, n.t); if (ov > bassOv) { bassOv = ov; bassPc = n.pitch % 12; } });
      if (bassPc >= 0) c[bassPc] += Math.max(...c) * 0.3;
      if (e / (f1 - f0) < eMed * 0.05) { beatChords.push(null); continue; }
      const mn = Math.min(...c);
      const cc = c.map(v => v - mn);
      let bestC = null, bs = -1;
      tpls.forEach(tp => {
        if (tp.ext != null) { const tri = (cc[tp.root] + cc[(tp.root + tp.tri[1]) % 12] + cc[(tp.root + tp.tri[2]) % 12]) / 3; if (cc[(tp.root + tp.ext) % 12] < (tp.ext === 5 ? 0.6 : 0.72) * tri) return; if (tp.ext === 5 && tp.tri[1] === 0 && (cc[(tp.root + 4) % 12] > 0.35 * tri || cc[(tp.root + 3) % 12] > 0.35 * tri)) return; }
        const s = cosine(cc, tp.tpl) + tp.bonus + (tp.root === bassPc ? 0.07 : 0); if (s > bs) { bs = s; bestC = tp.name; }
      });
      beatChords.push(bestC);
    }
    // 平滑：每小节取 1~2 个和弦
    const chords = [];
    const nBars = Math.ceil(totalBeats / bpb);
    for (let bar = 0; bar < nBars; bar++) {
      const seg = beatChords.slice(bar * bpb, (bar + 1) * bpb);
      const halves = bpb === 4 ? [seg.slice(0, 2), seg.slice(2, 4)] : [seg];
      const top = arr => { const cnt = {}; arr.forEach(c => { if (c) cnt[c] = (cnt[c] || 0) + 1; }); const e = Object.entries(cnt).sort((a, b) => b[1] - a[1]); return e[0] ? e[0][0] : null; };
      const whole = top(seg);
      if (halves.length === 2) {
        const h1 = top(halves[0]), h2 = top(halves[1]);
        if (h1 && h2 && h1 !== h2 && halves[0].filter(c => c === h1).length === 2 && halves[1].filter(c => c === h2).length === 2) {
          chords.push({ start: bar * bpb, dur: 2, chord: h1 }, { start: bar * bpb + 2, dur: 2, chord: h2 });
          continue;
        }
      }
      if (whole) chords.push({ start: bar * bpb, dur: bpb, chord: whole });
    }
    const chordsMerged = [];
    chords.forEach(c => { const l = chordsMerged[chordsMerged.length - 1]; if (l && l.chord === c.chord && l.start + l.dur === c.start && l.dur < bpb * 2) l.dur += c.dur; else chordsMerged.push({ ...c }); });

    // ---------- 鼓点转录
    onProgress(0.9, '识别鼓点与乐器…');
    const pickOnsets = (fn, minGapSec, k) => {
      const out = [];
      const w = Math.round(fr * 0.4);
      let last = -1e9;
      for (let i = 1; i < fn.length - 1; i++) {
        if (fn[i] < fn[i - 1] || fn[i] < fn[i + 1]) continue;
        let s = 0, s2 = 0, c = 0;
        for (let j = Math.max(0, i - w); j < Math.min(fn.length, i + w); j++) { s += fn[j]; s2 += fn[j] * fn[j]; c++; }
        const m = s / c, sd = Math.sqrt(Math.max(0, s2 / c - m * m));
        if (fn[i] > m + k * sd && fn[i] > 0.5 && i * hopSec - last > minGapSec) { out.push({ t: i * hopSec + cOff, i, v: fn[i] }); last = i * hopSec; }
      }
      return out;
    };
    const kicks = pickOnsets(fluxLow, 0.12, 1.4), snares = pickOnsets(fluxMid, 0.12, 1.6), hats = pickOnsets(fluxHigh, 0.07, 1.2);

    // ---------- 乐器特征识别（启发式）
    const totalE = bands.reduce((a, b) => a + b.reduce((x, y) => x + y, 0), 0) + 1e-12;
    const bandShare = [0, 1, 2, 3, 4].map(k => bands.reduce((a, b) => a + b[k], 0) / totalE);
    const fluxHighMean = mean(Array.from(fluxHigh)), fluxHighStd = Math.sqrt(mean(Array.from(fluxHigh).map(v => (v - fluxHighMean) ** 2)));
    const hatPeriodicity = (() => {
      const lag8 = Math.round(period / 2), lag4 = Math.round(period);
      const h = Array.from(fluxHigh); const m = mean(h);
      const ac = lag => { let s = 0, d = 0; for (let i = 0; i + lag < h.length; i++) { s += (h[i] - m) * (h[i + lag] - m); } for (let i = 0; i < h.length; i++) d += (h[i] - m) ** 2; return s / (d + 1e-9); };
      return Math.max(ac(lag8), ac(lag4));
    })();
    const kickPeriodicity = (() => {
      const h = Array.from(fluxLow); const m = mean(h);
      const lag = Math.round(period);
      let s = 0, d = 0; for (let i = 0; i + lag < h.length; i++) s += (h[i] - m) * (h[i + lag] - m); for (let i = 0; i < h.length; i++) d += (h[i] - m) ** 2;
      return s / (d + 1e-9);
    })();
    const flatMean = mean(Array.from(flat));
    const centroidMean = mean(Array.from(centroid).filter(v => v > 0));
    const voicedRatio = voicedM.length / Math.max(1, melFrames.length);
    const bassVoiced = bassFrames.filter(f => f.f > 0 && f.clarity > 0.8 && f.rms > gateB).length / Math.max(1, bassFrames.length);
    // 颤音检测：旋律音符内部 4-8Hz、20-120 音分的周期性音高波动
    let vibNotes = 0, longNotes = 0;
    melodyRaw.filter(n => n.d > 0.35).forEach(n => {
      longNotes++;
      const i0 = Math.round((n.t - mOff) / mHopSec), i1 = Math.round((n.t + n.d - mOff) / mHopSec);
      const cents = melFrames.slice(i0, i1).filter(f => f.f > 0).map(f => (T.ftom(f.f) - tuning - n.pitch) * 100);
      if (cents.length < 8) return;
      const mc = mean(cents); let zc = 0; let dev = 0;
      for (let i = 1; i < cents.length; i++) { if ((cents[i - 1] - mc) * (cents[i] - mc) < 0) zc++; dev += Math.abs(cents[i] - mc); }
      const rate = zc / 2 / (cents.length * mHopSec); dev /= cents.length;
      if (rate > 3.5 && rate < 9 && dev > 8 && dev < 80) vibNotes++;
    });
    const vibratoRatio = longNotes ? vibNotes / longNotes : 0;
    // 起音-衰减形态：拨弦/钢琴类在起音后迅速衰减；持续类（弦乐、风琴、管乐）保持
    const midE = bands.map(b => b[2] + b[3]);
    const decayRatios = [];
    pickOnsets(fluxMid, 0.2, 1.2).forEach(o => {
      const i = o.i, j = i + Math.round(0.28 / hopSec);
      if (j < midE.length) { let pk = 0; for (let k = i; k < i + 4 && k < midE.length; k++) pk = Math.max(pk, midE[k]); decayRatios.push(Math.sqrt(midE[j] / (pk + 1e-12))); }
    });
    const decayMed = decayRatios.length ? median(decayRatios) : 0.8;
    const sustainLevel = mean(midE.map((v, i) => frameE[i] > 0 ? v / frameE[i] : 0));

    const drumScore = clamp01(sigm((hatPeriodicity - 0.12) * 12) * 0.5 + sigm((kickPeriodicity - 0.1) * 12) * 0.3 + clamp01((fluxHighStd / (fluxHighMean + 1e-9) - 0.6)) * 0.3);
    const bassScore = clamp01((bandShare[0] / 0.25) * 0.6 + bassVoiced * 0.8);
    const vocalScore = clamp01(vibratoRatio * 1.3 + voicedRatio * 0.5 + (centroidMean > 900 && centroidMean < 3200 ? 0.1 : 0) - (decayMed < 0.45 ? 0.2 : 0));
    const pluckScore = clamp01((0.75 - decayMed) * 1.8 + 0.15);
    const sustainScore = clamp01((decayMed - 0.45) * 1.6 + (vibratoRatio < 0.3 ? 0.15 : 0));
    const synthScore = clamp01((centroidMean > 2600 ? 0.35 : 0) + (kickPeriodicity > 0.25 ? 0.25 : 0) + (flatMean > 0.25 ? 0.25 : 0) + (bandShare[4] > 0.08 ? 0.15 : 0));
    const instruments = [
      { id: 'drums', label: '鼓组 / 打击乐', score: drumScore, suggest: 'drums', hint: '高频镲片规律性与底鼓周期' },
      { id: 'bass', label: '贝斯 / 低音乐器', score: bassScore, suggest: bandShare[0] > 0.35 ? 'synthBass' : 'bass', hint: '150Hz 以下能量占比与低频音高清晰度' },
      { id: 'vocal', label: '人声 / 带颤音的旋律乐器', score: vocalScore, suggest: 'choir', hint: '4–8Hz 音高颤动（颤音）' },
      { id: 'pluck', label: '钢琴 / 拨弦类（吉他、古筝等）', score: pluckScore, suggest: centroidMean > 1800 ? 'guitar' : 'piano', hint: '起音后快速衰减的包络' },
      { id: 'sustain', label: '弦乐 / 铺底 / 风琴等持续音', score: sustainScore, suggest: 'strings', hint: '起音后能量保持' },
      { id: 'synth', label: '电子合成器', score: synthScore, suggest: 'lead', hint: '高频亮度、噪声成分与四拍律动' }
    ].sort((a, b) => b.score - a.score);

    // ---------- 起音对齐：把音符起点吸附到最近的真实起音
    const snapOn = (arr, ons) => arr.forEach(n => {
      let bestT = null, bd = 1e9;
      for (const t of ons) { const d = n.t - t; if (d >= -0.04 && d <= 0.17 && Math.abs(d) < bd) { bd = Math.abs(d); bestT = t; } if (t > n.t + 0.05) break; }
      if (bestT != null) { n.d += n.t - bestT; n.t = bestT; }
    });
    snapOn(melodyRaw, pickOnsets(fluxMid, 0.05, 0.8).map(o => o.t));
    for (let i = melodyRaw.length - 1; i >= 0; i--) {
      const n = melodyRaw[i], pv = melodyRaw[i - 1], nx = melodyRaw[i + 1];
      const far = x => !x || Math.abs(x.pitch - n.pitch) > 9;
      if (n.d < 0.16 && far(pv) && far(nx)) melodyRaw.splice(i, 1);
    }
    [melodyRaw[0], bassRaw[0]].forEach(n => { if (n && n.t <= 0.2) { n.d += n.t; n.t = 0; } });
    snapOn(bassRaw, pickOnsets(fluxLow, 0.05, 0.8).map(o => o.t));

    // ---------- 转换为「拍」并量化
    const q = 0.25;
    const toBeatNotes = (arr, minDur) => arr.map(n => {
      const s = Math.round(secToBeat(n.t) / q) * q;
      const d = Math.max(minDur, Math.round((n.d / spb) / q) * q);
      return { pitch: n.pitch, start: Math.max(0, s), dur: d, vel: +n.vel.toFixed(2) };
    }).filter((n, i, a) => !(i > 0 && a[i - 1].start === n.start && a[i - 1].pitch === n.pitch));
    const melody = toBeatNotes(melodyRaw, 0.25);
    const bassNotes = toBeatNotes(bassRaw, 0.5);
    const drumNotes = [];
    if (drumScore > 0.35) {
      const pushD = (list, pitch, vk) => list.forEach(o => { const s = Math.round(secToBeat(o.t) / q) * q; if (s >= 0) drumNotes.push({ pitch, start: s, dur: 0.25, vel: clamp01(0.5 + o.v / 40 * vk) }); });
      pushD(kicks, 36, 1); pushD(snares.filter(s => !kicks.some(k => Math.abs(k.t - s.t) < 0.03)), 38, 1); pushD(hats, 42, 0.6);
      drumNotes.sort((a, b) => a.start - b.start);
    }
    const bars = Math.max(4, Math.ceil(totalBeats / bpb));
    onProgress(1, '完成');

    return {
      duration: decoded.duration, analyzedSeconds: seconds, sampleRate: decoded.sampleRate, channels: decoded.numberOfChannels,
      debug: { bestPhase: +bestPhase.toFixed(2), period: +period.toFixed(3), downIdx, c3: +c3.ratio.toFixed(3), c4: +c4.ratio.toFixed(3) },
      bpm, bpmExact: +bpmExact.toFixed(2), tempoConfidence: tempoConf, timeSig: [bpb, 4], downbeatSec, pickupBars,
      key: key.key, scale: key.scale, keyConfidence: key.confidence, keyAlternatives: key.alternatives,
      tuningCents: Math.round(tuning * 100), chroma: chromaN,
      chords: chordsMerged, melody, bass: bassNotes, drums: drumNotes, bars,
      instruments,
      features: {
        lowEnergyShare: +bandShare[0].toFixed(3), highEnergyShare: +bandShare[4].toFixed(3), spectralCentroidHz: Math.round(centroidMean),
        spectralFlatness: +flatMean.toFixed(3), melodyVoicedRatio: +voicedRatio.toFixed(2), vibratoRatio: +vibratoRatio.toFixed(2),
        attackDecayRatio: +decayMed.toFixed(2), hatPeriodicity: +hatPeriodicity.toFixed(2), kickPeriodicity: +kickPeriodicity.toFixed(2), midSustain: +sustainLevel.toFixed(2)
      },
      display: { peaks: Array.from(peaks), pitch: melFrames.map(f => (f.f > 0 && f.clarity > 0.4 && f.rms > gateM) ? T.ftom(f.f) - tuning : 0), pitchHop: mHopSec, pitchOffset: mOff }
    };
  }

  /** 生成给 AI 阅读的紧凑文字摘要 */
  function summarize(a) {
    const nm = n => T.midiToName(n.pitch) + '@' + n.start + '/' + n.dur;
    return [
      `时长 ${a.duration.toFixed(1)}s，速度约 ${a.bpm} BPM（置信度 ${(a.tempoConfidence * 100).toFixed(0)}%），拍号 ${a.timeSig[0]}/4`,
      `调性：${a.key} ${a.scale === 'major' ? '大调' : '小调'}（置信度 ${(a.keyConfidence * 100).toFixed(0)}%），备选：${a.keyAlternatives.map(k => k.key + (k.scale === 'major' ? '' : 'm')).join(', ')}，调音偏差 ${a.tuningCents} 音分`,
      `和弦进行（拍:和弦）：${a.chords.slice(0, 48).map(c => c.start + ':' + c.chord).join(' ')}`,
      `主旋律（音名@起始拍/时值，前 80 个）：${a.melody.slice(0, 80).map(nm).join(' ')}`,
      `低音（前 48 个）：${a.bass.slice(0, 48).map(nm).join(' ')}`,
      `鼓点：底鼓 ${a.drums.filter(d => d.pitch === 36).length} 次，军鼓 ${a.drums.filter(d => d.pitch === 38).length} 次，镲 ${a.drums.filter(d => d.pitch === 42).length} 次`,
      `乐器特征估计：${a.instruments.map(i => i.label + ' ' + Math.round(i.score * 100) + '%').join('；')}`,
      `声学特征：${JSON.stringify(a.features)}`
    ].join('\n');
  }

  global.Analyzer = { analyze, summarize };
})(window);
