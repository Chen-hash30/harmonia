/* Harmonia — 乐理核心：音名 / 音阶 / 和弦 / 伴奏织体 / 鼓型 / 本地算法作曲 / 简谱换算 */
(function (global) {
  'use strict';
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const ENHARMONIC = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
  const SOLFEGE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  const SOLFEGE_CN = ['哆', '来', '咪', '发', '嗦', '啦', '西'];
  const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];

  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
    melodicMinor: [0, 2, 3, 5, 7, 9, 11],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    pentatonic: [0, 2, 4, 7, 9],
    minorPentatonic: [0, 3, 5, 7, 10],
    blues: [0, 3, 5, 6, 7, 10],
    chineseYu: [0, 3, 5, 7, 10]
  };
  const SCALE_LABELS = {
    major: '大调 Major', minor: '自然小调 Minor', harmonicMinor: '和声小调', melodicMinor: '旋律小调',
    dorian: '多利亚 Dorian', phrygian: '弗里几亚 Phrygian', lydian: '利底亚 Lydian', mixolydian: '混合利底亚',
    pentatonic: '五声宫调式', minorPentatonic: '小调五声', blues: '布鲁斯 Blues', chineseYu: '五声羽调式'
  };
  const MINORISH = new Set(['minor', 'harmonicMinor', 'melodicMinor', 'dorian', 'phrygian', 'minorPentatonic', 'blues', 'chineseYu']);

  const CHORD_TYPES = {
    '': [0, 4, 7], 'm': [0, 3, 7], 'dim': [0, 3, 6], 'aug': [0, 4, 8],
    '7': [0, 4, 7, 10], 'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10], 'mmaj7': [0, 3, 7, 11],
    'm7b5': [0, 3, 6, 10], 'dim7': [0, 3, 6, 9], '6': [0, 4, 7, 9], 'm6': [0, 3, 7, 9],
    'sus2': [0, 2, 7], 'sus4': [0, 5, 7], '7sus4': [0, 5, 7, 10], 'add9': [0, 4, 7, 14], 'madd9': [0, 3, 7, 14],
    '9': [0, 4, 7, 10, 14], 'maj9': [0, 4, 7, 11, 14], 'm9': [0, 3, 7, 10, 14], '11': [0, 4, 7, 10, 14, 17],
    'm11': [0, 3, 7, 10, 14, 17], '13': [0, 4, 7, 10, 14, 21], '5': [0, 7]
  };
  const QUALITY_ALIASES = {
    'M': '', 'maj': '', 'major': '', 'min': 'm', 'minor': 'm', '-': 'm', 'mi': 'm',
    'M7': 'maj7', 'Maj7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'ma7': 'maj7', 'min7': 'm7', '-7': 'm7', 'mi7': 'm7',
    'ø': 'm7b5', 'ø7': 'm7b5', 'o': 'dim', '°': 'dim', 'o7': 'dim7', '°7': 'dim7', '+': 'aug',
    'sus': 'sus4', 'M9': 'maj9', 'min9': 'm9', 'dom7': '7', 'mM7': 'mmaj7'
  };

  const DRUMS = [
    { key: 'kick', midi: 36, label: '底鼓 Kick' },
    { key: 'rim', midi: 37, label: '边击 Rim' },
    { key: 'snare', midi: 38, label: '军鼓 Snare' },
    { key: 'clap', midi: 39, label: '拍手 Clap' },
    { key: 'hihat', midi: 42, label: '闭镲 Hi-hat' },
    { key: 'pedalhat', midi: 44, label: '踩镲 Pedal' },
    { key: 'tomlow', midi: 45, label: '低音嗵 Tom L' },
    { key: 'openhat', midi: 46, label: '开镲 Open Hat' },
    { key: 'tommid', midi: 47, label: '中音嗵 Tom M' },
    { key: 'crash', midi: 49, label: '吊镲 Crash' },
    { key: 'tomhigh', midi: 50, label: '高音嗵 Tom H' },
    { key: 'ride', midi: 51, label: '叮叮镲 Ride' },
    { key: 'tambourine', midi: 54, label: '铃鼓 Tamb' },
    { key: 'shaker', midi: 70, label: '沙锤 Shaker' }
  ];
  const DRUM_BY_KEY = {};
  DRUMS.forEach(d => { DRUM_BY_KEY[d.key] = d; });
  Object.assign(DRUM_BY_KEY, {
    bd: DRUM_BY_KEY.kick, bassdrum: DRUM_BY_KEY.kick, kick2: { midi: 35 }, sd: DRUM_BY_KEY.snare, sn: DRUM_BY_KEY.snare,
    hh: DRUM_BY_KEY.hihat, closedhat: DRUM_BY_KEY.hihat, hat: DRUM_BY_KEY.hihat, chh: DRUM_BY_KEY.hihat,
    oh: DRUM_BY_KEY.openhat, ohh: DRUM_BY_KEY.openhat, cymbal: DRUM_BY_KEY.crash, cr: DRUM_BY_KEY.crash,
    tom: DRUM_BY_KEY.tommid, tom1: DRUM_BY_KEY.tomhigh, tom2: DRUM_BY_KEY.tommid, tom3: DRUM_BY_KEY.tomlow,
    floortom: DRUM_BY_KEY.tomlow, cp: DRUM_BY_KEY.clap, rimshot: DRUM_BY_KEY.rim, rd: DRUM_BY_KEY.ride, tamb: DRUM_BY_KEY.tambourine
  });
  const DRUM_LABEL = {};
  DRUMS.forEach(d => { DRUM_LABEL[d.midi] = d.label; });
  DRUM_LABEL[35] = '底鼓2 Kick2';

  // ---------------------------------------------------------------- 基础换算
  function normalizeKey(k) {
    if (!k) return 'C';
    let s = String(k).trim().replace('♯', '#').replace('♭', 'b');
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (ENHARMONIC[s]) s = ENHARMONIC[s];
    return NOTE_NAMES.includes(s) ? s : 'C';
  }
  function pcOf(name) { return NOTE_NAMES.indexOf(normalizeKey(name)); }
  function noteToMidi(n) {
    if (typeof n === 'number' && isFinite(n)) return Math.round(n);
    if (typeof n !== 'string') return null;
    const s = n.trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
    const m = s.match(/^([A-Ga-g])([#b♯♭]?)(-?\d+)$/);
    if (!m) return null;
    let pc = NOTE_NAMES.indexOf(m[1].toUpperCase());
    if (m[2] === '#' || m[2] === '♯') pc += 1;
    if (m[2] === 'b' || m[2] === '♭') pc -= 1;
    return (parseInt(m[3], 10) + 1) * 12 + pc;
  }
  function midiToName(m) { return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function ftom(f) { return 69 + 12 * Math.log2(f / 440); }
  function isBlack(m) { return [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12); }
  function scalePcs(key, scale) {
    const root = pcOf(key);
    return (SCALES[scale] || SCALES.major).map(i => (root + i) % 12);
  }
  function inScale(m, key, scale) { return scalePcs(key, scale).includes(((m % 12) + 12) % 12); }
  function snapToScale(m, key, scale) {
    if (inScale(m, key, scale)) return m;
    for (let d = 1; d < 6; d++) {
      if (inScale(m - d, key, scale)) return m - d;
      if (inScale(m + d, key, scale)) return m + d;
    }
    return m;
  }

  // ---------------------------------------------------------------- 和弦解析
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  function parseRoman(sym, key, scale) {
    const m = String(sym).trim().match(/^([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(°|o|ø|\+)?(.*)$/);
    if (!m) return null;
    const upper = m[2] === m[2].toUpperCase();
    const deg = ROMAN.indexOf(m[2].toUpperCase());
    let sc = SCALES[scale] || SCALES.major;
    if (sc.length < 7) sc = MINORISH.has(scale) ? SCALES.minor : SCALES.major;
    let rootPc = (pcOf(key) + sc[deg]) % 12;
    if (m[1] === 'b') rootPc = (rootPc + 11) % 12;
    if (m[1] === '#') rootPc = (rootPc + 1) % 12;
    let q = upper ? '' : 'm';
    if (m[3] === '°' || m[3] === 'o') q = 'dim';
    if (m[3] === 'ø') q = 'm7b5';
    if (m[3] === '+') q = 'aug';
    let ext = (m[4] || '').trim();
    if (ext === '7') q = q === 'dim' ? 'dim7' : (q === 'm' ? 'm7' : (q === 'm7b5' ? 'm7b5' : '7'));
    else if (ext) q = (q === 'm' && !ext.startsWith('m') ? 'm' : '') + ext;
    if (!(q in CHORD_TYPES)) q = QUALITY_ALIASES[q] ?? (upper ? '' : 'm');
    return { root: rootPc, quality: q, intervals: CHORD_TYPES[q] || CHORD_TYPES[''], bass: rootPc, name: NOTE_NAMES[rootPc] + q };
  }
  function parseChord(sym, key, scale) {
    if (!sym) return null;
    const s = String(sym).trim().replace('♯', '#').replace('♭', 'b');
    const m = s.match(/^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
    if (!m) return key ? parseRoman(s, key, scale) : null;
    const root = pcOf(m[1] + m[2]);
    let q = m[3].trim();
    if (!(q in CHORD_TYPES)) q = QUALITY_ALIASES[q] ?? (q.startsWith('m') && !q.startsWith('maj') ? 'm7' : '');
    if (!(q in CHORD_TYPES)) q = '';
    const bass = m[4] ? pcOf(m[4]) : root;
    return { root, quality: q, intervals: CHORD_TYPES[q], bass, name: NOTE_NAMES[root] + q + (m[4] ? '/' + normalizeKey(m[4]) : '') };
  }
  // 以 center 附近为中心排列和弦（简单闭合排列）
  function voiceChord(ch, center = 60, maxNotes = 4) {
    let base = center - 6 + ((ch.root - (center - 6)) % 12 + 12) % 12;
    let notes = ch.intervals.slice(0, maxNotes).map(i => base + i);
    while (notes[notes.length - 1] > center + 10) notes = notes.map(n => n - 12);
    return notes.sort((a, b) => a - b);
  }
  // ---------------------------------------------------------------- 声部进行（Voice Leading）
  /** 按重要性排序的和弦音级：三音、七音/六音、根音、延伸音、五音 */
  function chordTones(ch) {
    const iv = ch.intervals;
    const hasThird = iv.some(x => x % 12 === 3 || x % 12 === 4);
    const third = [], seventh = [], ext = [], fifth = [];
    iv.forEach(x => {
      if (x === 0) return;
      const m = x % 12;
      if (x >= 12) ext.push(m);
      else if (m === 3 || m === 4 || (!hasThird && (m === 2 || m === 5))) third.push(m);
      else if (m === 9 || m === 10 || m === 11) seventh.push(m);
      else fifth.push(m);
    });
    const order = [...third, ...seventh, 0, ...ext, ...fifth];
    return [...new Set(order.map(m => (ch.root + m) % 12))];
  }
  function stackUp(pcs, startPitch) {
    const out = [startPitch];
    for (let k = 1; k < pcs.length; k++) {
      let p = out[out.length - 1] + 1;
      while (((p % 12) + 12) % 12 !== pcs[k]) p++;
      out.push(p);
    }
    return out;
  }
  /**
   * 为和弦选一个排列：与上一个和弦的声部移动最小、整体靠近 center。
   * mode：close（密集）| open（开放，drop-2）| spread（低音根音 + 上方密集）
   */
  function voiceLead(ch, center = 60, n = 4, prev = null, mode = 'close') {
    let tones = chordTones(ch).slice(0, n);
    if (tones.length < n && tones.length >= 2) tones = tones.concat([ch.root % 12]).slice(0, n);
    const sorted = [...tones].sort((a, b) => a - b);
    const cands = [];
    for (let r = 0; r < sorted.length; r++) {
      const pcs = sorted.slice(r).concat(sorted.slice(0, r));
      for (let o = Math.floor((center - 20) / 12); o <= Math.ceil((center + 8) / 12); o++) {
        const v = stackUp(pcs, o * 12 + pcs[0]);
        cands.push(v);
        if (mode === 'open' && v.length >= 4) { const d = v.slice(); d[d.length - 2] -= 12; cands.push(d.sort((a, b) => a - b)); }
        if (mode === 'spread') { const low = v[0] - 12 - ((v[0] - 12 - ch.root) % 12 + 12) % 12; cands.push([low, ...v.slice(v[0] % 12 === ch.root % 12 ? 1 : 0)]); }
      }
    }
    const lo = center - (mode === 'spread' ? 26 : mode === 'open' ? 17 : 13), hi = center + (mode === 'open' ? 16 : 14);
    let best = null, bc = Infinity;
    cands.forEach(v => {
      if (v[0] < lo || v[v.length - 1] > hi || v[0] < 21) return;
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      let cost = Math.abs(mean - center) * (prev ? 0.35 : 1);
      if (prev && prev.length) {
        v.forEach(p => { cost += Math.min(...prev.map(q => Math.abs(p - q))); });
        prev.forEach(q => { cost += 0.5 * Math.min(...v.map(p => Math.abs(p - q))); });
        // 最高音（听感上的「内旋律」）尽量平稳
        cost += 0.6 * Math.abs(v[v.length - 1] - prev[prev.length - 1]);
      }
      if (cost < bc) { bc = cost; best = v; }
    });
    return best || voiceChord(ch, center, n);
  }

  function chordsInKey(key, scale) {
    const sc = (SCALES[scale] && SCALES[scale].length === 7) ? SCALES[scale] : (MINORISH.has(scale) ? SCALES.minor : SCALES.major);
    const root = pcOf(key);
    return sc.map((iv, d) => {
      const third = (sc[(d + 2) % 7] - iv + 12) % 12;
      const fifth = (sc[(d + 4) % 7] - iv + 12) % 12;
      let q = third === 4 ? (fifth === 8 ? 'aug' : '') : (fifth === 6 ? 'dim' : 'm');
      return NOTE_NAMES[(root + iv) % 12] + q;
    });
  }

  // ---------------------------------------------------------------- 伴奏织体展开
  /** chords: [{start, dur, chord}]（单位：拍）或 [{bar, beats, chord}] */
  function normalizeChordList(list, beatsPerBar) {
    const out = [];
    let cursor = 0;
    for (const c of list || []) {
      if (!c) continue;
      const sym = typeof c === 'string' ? c : (c.chord || c.name || c.symbol);
      let start, dur;
      if (typeof c === 'object' && c.start != null) start = +c.start;
      else if (typeof c === 'object' && c.bar != null) start = (+c.bar) * beatsPerBar + (+c.beat || 0);
      else start = cursor;
      dur = (typeof c === 'object' && (c.dur ?? c.beats ?? c.duration)) != null ? +(c.dur ?? c.beats ?? c.duration) : beatsPerBar;
      if (!sym || !isFinite(start) || !isFinite(dur) || dur <= 0) continue;
      out.push({ start, dur, chord: sym });
      cursor = start + dur;
    }
    return out;
  }
  const LOW_STYLES = ['bass', 'bassline', 'walking', 'octaveBass', 'bass8', 'rockBass', 'bassSustain'];
  /**
   * 把和弦进行展开成伴奏音符。
   * opts.voicing：close | open | spread；opts.state：跨段落保持声部进行（{ prev }）
   */
  function expandChords(list, style, opts = {}) {
    const bpb = opts.beatsPerBar || 4;
    const key = opts.key || 'C', scale = opts.scale || 'major';
    const vel = opts.velocity ?? 0.7;
    const center = opts.center ?? (LOW_STYLES.includes(style) ? 40 : style === 'spreadArp' ? 55 : 60);
    const state = opts.state || {};
    const voicingMode = opts.voicing || (style === 'pad' || style === 'strings' ? 'open' : 'close');
    const notes = [];
    const add = (p, s, d, v = vel) => { if (d > 0.01 && p >= 0 && p <= 127) notes.push({ pitch: p, start: +s.toFixed(4), dur: +d.toFixed(4), vel: Math.max(0.05, Math.min(1, v)) }); };
    const acc = tt => { const pb = ((tt % bpb) + bpb) % bpb; return pb < 1e-6 ? 1 : Math.abs(pb % 1) < 1e-6 ? (bpb % 2 === 0 && Math.abs(pb - bpb / 2) < 1e-6 ? 0.93 : 0.88) : Math.abs(pb % 0.5) < 1e-6 ? 0.8 : 0.74; };
    const chords = normalizeChordList(list, bpb);
    chords.forEach((c, ci) => {
      const ch = parseChord(c.chord, key, scale);
      if (!ch) return;
      const nv = style === 'strum' ? 5 : (style === 'pad' || style === 'block' || style === 'strings' || style === 'pulse8' || style === 'stab') ? 4 : 4;
      const v = LOW_STYLES.includes(style) ? voiceChord(ch, center, 4) : voiceLead(ch, center, nv, state.prev, voicingMode);
      if (!LOW_STYLES.includes(style)) state.prev = v;
      const bassNote = center - 6 + ((ch.bass - (center - 6)) % 12 + 12) % 12;
      const end = c.start + c.dur;
      const clip = (s, d) => Math.min(d, end - s);
      switch (style) {
        case 'arpeggio': case 'arp': case 'arpeggio16': {
          const step = style === 'arpeggio16' ? 0.25 : 0.5;
          const seq = [...v, v[0] + 12];
          // 相邻和弦交替使用不同的分解方式，避免机械重复
          const pats = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [4, 3, 2, 1, 0, 1, 2, 3]];
          const pat = pats[ci % 2 === 0 ? 0 : (ci % 4 === 1 ? 1 : 2)].map(k => Math.min(k, seq.length - 1));
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += step, i++) add(seq[pat[i % pat.length]], tt, step * 0.95, vel * acc(tt));
          break;
        }
        case 'spreadArp': {
          // 跨两个八度的宽琶音（影视、抒情常用）
          const r = center - 12 + ((ch.root - (center - 12)) % 12 + 12) % 12;
          const third = ch.intervals.find(x => x % 12 === 3 || x % 12 === 4) ?? 4;
          const fifth = ch.intervals.find(x => x === 7 || x === 6 || x === 8) ?? 7;
          const seq = [r, r + fifth, r + 12, r + 12 + third, r + 12 + fifth, r + 24, r + 12 + fifth, r + 12 + third];
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += 0.25, i++) add(seq[i % seq.length], tt, i % seq.length === 0 ? Math.min(1.5, end - tt) : 0.5, vel * (i % 8 === 0 ? 1 : 0.72));
          break;
        }
        case 'broken': case 'alberti': {
          const lo = v[0], hi = v[v.length - 1], mid = v[1] ?? v[0];
          const seq = [lo, hi, mid, hi];
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += 0.5, i++) add(seq[i % 4], tt, 0.48, vel * (i % 2 ? 0.75 : 0.95));
          break;
        }
        case 'fingerpick': {
          // 指弹：拇指根音与五音交替，其余手指在反拍弹高音
          const root = bassNote < center - 18 ? bassNote + 12 : bassNote;
          const fifth = root + 7;
          const top = v.slice(-3);
          for (let b = 0; b < c.dur - 0.001; b += 1) {
            add(b % 2 === 0 ? root : fifth, c.start + b, clip(c.start + b, 1.9), vel * (b === 0 ? 1 : 0.85));
            add(top[(b * 2 + 1) % top.length], c.start + b + 0.5, clip(c.start + b + 0.5, 1.2), vel * 0.7);
            if (b % 2 === 1) add(top[top.length - 1], c.start + b, clip(c.start + b, 1), vel * 0.62);
          }
          break;
        }
        case 'strum': {
          const hits = [0, 1, 1.5, 2.5, 3, 3.5].filter(h => h < c.dur);
          hits.forEach((h, hi) => {
            const down = hi % 2 === 0;
            const ord = down ? v : [...v].reverse();
            ord.forEach((p, k) => add(p, c.start + h + k * 0.025, Math.min(0.9, c.dur - h) - k * 0.025, vel * (h % 1 === 0 ? 1 : 0.72)));
          });
          break;
        }
        case 'stab': case 'offbeat': {
          for (let tt = c.start + 0.5; tt < end - 0.001; tt += 1) v.forEach(p => add(p, tt, 0.3, vel));
          break;
        }
        case 'pulse8': {
          // 八分音符和弦律动（流行、电子）
          const accents = [1, 0.6, 0.76, 0.6, 0.9, 0.6, 0.76, 0.66];
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += 0.5, i++) v.forEach(p => add(p, tt, 0.42, vel * accents[i % 8]));
          break;
        }
        case 'pianoPop': {
          // 流行钢琴：左手根音 + 五度，右手和弦在 1 拍、2 拍半（切分）、4 拍
          const lh = bassNote - 12 < 28 ? bassNote : bassNote - 12;
          add(lh, c.start, clip(c.start, 1.9), vel);
          if (c.dur > 2) add(lh + 7, c.start + 2, clip(c.start + 2, 1.9), vel * 0.8);
          const rh = v.map(p => p + (v[0] < center ? 12 : 0));
          [[0, 1.4, 0.92], [1.5, 0.9, 0.78], [3, 0.95, 0.82]].forEach(([o, d, k]) => { if (o < c.dur - 0.01) rh.forEach(p => add(p, c.start + o, clip(c.start + o, d), vel * k)); });
          break;
        }
        case 'ballad': case 'pianoBallad': {
          add(bassNote - 12, c.start, c.dur * 0.98, vel);
          add(bassNote - 5 >= bassNote - 12 ? bassNote - 5 : bassNote, c.start + Math.min(1.5, c.dur / 2), c.dur / 2, vel * 0.7);
          for (let tt = c.start; tt < end - 0.001; tt += 1) v.forEach(p => add(p + 12, tt + 0.02, 0.95, vel * (tt === c.start ? 0.8 : 0.6)));
          break;
        }
        case 'bass': case 'bassline': {
          add(bassNote, c.start, Math.min(c.dur, 1.5) - 0.05, vel);
          if (c.dur > 2) add(bassNote, c.start + 1.5, 0.45, vel * 0.8);
          if (c.dur > 2.5) add(bassNote + 7 <= center + 8 ? bassNote + 7 : bassNote - 5, c.start + 2, 1.0, vel * 0.85);
          if (c.dur > 3.5) add(bassNote, c.start + 3, 0.9, vel * 0.8);
          break;
        }
        case 'bassSustain': {
          add(bassNote, c.start, c.dur - 0.05, vel);
          break;
        }
        case 'bass8': case 'rockBass': {
          for (let tt = c.start; tt < end - 0.001; tt += 0.5) add(bassNote, tt, 0.45, vel * (((tt - c.start) % 1) ? 0.75 : 1));
          break;
        }
        case 'octaveBass': {
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += 0.5, i++) add(bassNote + (i % 2 ? 12 : 0), tt, 0.45, vel);
          break;
        }
        case 'walking': {
          const next = chords[ci + 1] ? parseChord(chords[ci + 1].chord, key, scale) : ch;
          const target = center - 6 + (((next ? next.root : ch.root) - (center - 6)) % 12 + 12) % 12;
          const tones = [bassNote, bassNote + ch.intervals[1], bassNote + ch.intervals[2], target + (target > bassNote ? -1 : 1)];
          let i = 0;
          for (let tt = c.start; tt < end - 0.001; tt += 1, i++) add(tones[i % 4], tt, 0.92, vel * (i ? 0.85 : 1));
          break;
        }
        default: { // pad / block / strings
          v.forEach(p => add(p, c.start, c.dur - 0.02, vel));
        }
      }
    });
    return notes;
  }
  /** 截取 [a, b) 拍之间的和弦 */
  function clipChords(list, a, b) {
    return (list || []).filter(c => c.start < b - 1e-6 && c.start + c.dur > a + 1e-6)
      .map(c => ({ start: Math.max(a, c.start), dur: Math.min(b, c.start + c.dur) - Math.max(a, c.start), chord: c.chord }));
  }

  // ---------------------------------------------------------------- 鼓型展开
  /** pattern: {kick:"x...x...", snare:"....x..."}; bars: [from, to) */
  function expandDrumPattern(pattern, fromBar, toBar, beatsPerBar = 4, opts = {}) {
    const notes = [];
    const swing = opts.swing || 0;
    for (const [name, str] of Object.entries(pattern || {})) {
      const d = DRUM_BY_KEY[String(name).toLowerCase()] || (noteToMidi(name) != null ? { midi: noteToMidi(name) } : null);
      if (!d || typeof str !== 'string') continue;
      const steps = str.replace(/[\s|]/g, '');
      if (!steps.length) continue;
      const perBar = steps.length >= 16 ? 16 : steps.length;
      const stepBeats = beatsPerBar / perBar;
      const spanBars = Math.max(1, Math.round(steps.length / perBar));
      for (let bar = fromBar; bar < toBar; bar += spanBars) {
        for (let i = 0; i < steps.length; i++) {
          const ch = steps[i];
          if (ch === '.' || ch === '-' || ch === '_' || ch === '0') continue;
          const v = ch === 'X' ? 1 : ch === 'o' ? 0.45 : ch === 'x' ? 0.85 : 0.7;
          let st = bar * beatsPerBar + i * stepBeats;
          if (swing && i % 2 === 1) st += stepBeats * swing;
          if (st >= toBar * beatsPerBar) break;
          notes.push({ pitch: d.midi, start: +st.toFixed(4), dur: +Math.min(stepBeats, 0.5).toFixed(4), vel: v });
        }
      }
    }
    return notes;
  }

  // ---------------------------------------------------------------- 本地算法作曲（无需 AI）
  const LOCAL_STYLES = {
    pop: { label: '流行 Pop', scale: 'major', bpm: 100, prog: ['I', 'V', 'vi', 'IV'], tracks: [['lead', 'piano'], ['pad', 'strings', 'pad'], ['bass', 'synthBass', 'bassline'], ['drums', 'drums', 'pop']] },
    ballad: { label: '抒情钢琴', scale: 'major', bpm: 72, prog: ['I', 'vi', 'IV', 'V'], tracks: [['lead', 'piano'], ['acc', 'piano', 'broken'], ['pad', 'strings', 'pad']] },
    chinese: { label: '中国风', scale: 'pentatonic', bpm: 82, prog: ['I', 'vi', 'IV', 'V'], tracks: [['lead', 'dizi'], ['acc', 'guzheng', 'arpeggio'], ['pad', 'strings', 'pad'], ['bass', 'cello', 'bassline'], ['drums', 'drums', 'soft']] },
    lofi: { label: 'Lo-fi', scale: 'major', bpm: 78, prog: ['ii7', 'V7', 'Imaj7', 'vi7'], tracks: [['lead', 'epiano'], ['acc', 'epiano', 'pad'], ['bass', 'bass', 'bassline'], ['drums', 'drums', 'lofi']] },
    epic: { label: '史诗影视', scale: 'minor', bpm: 90, prog: ['i', 'VI', 'III', 'VII'], tracks: [['lead', 'brass'], ['acc', 'strings', 'arpeggio16'], ['pad', 'choir', 'pad'], ['bass', 'cello', 'octaveBass'], ['drums', 'drums', 'epic']] },
    edm: { label: '电子舞曲', scale: 'minor', bpm: 124, prog: ['i', 'VI', 'III', 'VII'], tracks: [['lead', 'lead'], ['acc', 'pluck', 'arpeggio16'], ['pad', 'pad', 'stab'], ['bass', 'synthBass', 'octaveBass'], ['drums', 'drums808', 'house']] },
    jazz: { label: '爵士 Jazz', scale: 'major', bpm: 110, prog: ['ii7', 'V7', 'Imaj7', 'vi7'], tracks: [['lead', 'sax'], ['acc', 'epiano', 'stab'], ['bass', 'bass', 'walking'], ['drums', 'drums', 'jazz']] }
  };
  const LOCAL_DRUMS = {
    pop: { kick: 'x.....x.x.......', snare: '....x.......x...', hihat: 'x.x.x.x.x.x.x.x.' },
    soft: { kick: 'x.......x.......', rim: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' },
    lofi: { kick: 'x......x..x.....', snare: '....x.......x...', hihat: 'x.xox.xox.xox.xo' },
    epic: { tomlow: 'x..x..x.x.......', kick: 'x.......x.x.....', snare: '....x.......X...', crash: 'x...............' },
    house: { kick: 'x...x...x...x...', clap: '....x.......x...', openhat: '..x...x...x...x.', hihat: 'x.x.x.x.x.x.x.x.' },
    jazz: { ride: 'x..xx..xx..xx..x', pedalhat: '....x.......x...', kick: 'x.........x.....' }
  };
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function generateLocal({ style = 'pop', key = 'C', bars = 16, bpm, seed = Date.now() } = {}) {
    const st = LOCAL_STYLES[style] || LOCAL_STYLES.pop;
    const R = rng(seed);
    const scale = st.scale;
    const bpb = 4;
    const chordList = [];
    for (let b = 0; b < bars; b++) {
      const sym = st.prog[b % st.prog.length];
      const c = parseRoman(sym, key, scale);
      chordList.push({ start: b * bpb, dur: bpb, chord: c ? c.name : 'C' });
    }
    const tracks = [];
    for (const [role, inst, tex] of st.tracks) {
      let notes;
      if (role === 'lead') notes = generateMelody(chordList, key, scale, bars, R);
      else if (role === 'drums') notes = expandDrumPattern(LOCAL_DRUMS[tex] || LOCAL_DRUMS.pop, 0, bars, bpb, { swing: tex === 'jazz' || tex === 'lofi' ? 0.33 : 0 });
      else notes = expandChords(chordList, tex, { key, scale, beatsPerBar: bpb, velocity: role === 'pad' ? 0.5 : 0.65 });
      const names = { lead: '主旋律', acc: '伴奏', pad: '铺底', bass: '低音', drums: '鼓组' };
      const roleOf = { lead: 'melody', acc: /arp|broken/.test(tex || '') ? 'arp' : 'harmony', pad: 'harmony', bass: 'bass', drums: 'drums' };
      tracks.push({ name: names[role], role: roleOf[role], style: role === 'lead' || role === 'drums' ? null : tex, instrument: inst, volume: role === 'lead' ? 0.85 : role === 'pad' ? 0.55 : 0.72, pan: role === 'acc' ? -0.2 : role === 'pad' ? 0.15 : 0, reverb: role === 'drums' ? 0.05 : 0.3, notes });
    }
    return { title: st.label + ' · ' + key + (MINORISH.has(scale) ? 'm' : ''), bpm: bpm || st.bpm, key, scale, timeSig: [4, 4], bars, tracks, chords: chordList, explanation: `使用本地算法生成：${st.label}风格，${key} ${SCALE_LABELS[scale]}，和弦进行 ${st.prog.join(' – ')}，乐句结构 A-A'-B-A。` };
  }
  function generateMelody(chordList, key, scale, bars, R) {
    const pcs = scalePcs(key, scale);
    const pool = [];
    for (let m = 57; m <= 81; m++) if (pcs.includes(m % 12)) pool.push(m);
    const rhythms = [
      [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1.5], [3.5, 0.5]],
      [[0, 0.5], [0.5, 0.5], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1]],
      [[0, 1.5], [1.5, 0.5], [2, 2]],
      [[0, 0.75], [0.75, 0.25], [1, 1], [2, 1], [3, 1]],
      [[0, 2], [2, 1], [3, 1]]
    ];
    const notes = [];
    let prevIdx = Math.floor(pool.length / 2);
    const motifs = {};
    const sectionOf = b => { const ph = Math.floor(b / 4) % 4; return ['A', 'A2', 'B', 'A'][ph]; };
    for (let b = 0; b < bars; b++) {
      const sec = sectionOf(b);
      const inPhrase = b % 4;
      const ch = parseChord(chordList[b].chord, key, scale);
      const chordPcs = ch ? ch.intervals.map(i => (ch.root + i) % 12) : pcs;
      const mkey = (sec === 'A2' ? 'A' : sec) + inPhrase;
      let rh = motifs[mkey]?.rh || rhythms[Math.floor(R() * rhythms.length)];
      if (inPhrase === 3) rh = [[0, 1], [1, 1], [2, 2]];
      const shape = [];
      rh.forEach(([s, d], i) => {
        const strong = s % 2 === 0;
        let idx;
        if (motifs[mkey] && sec !== 'B' && !(sec === 'A2' && inPhrase === 3)) {
          idx = Math.max(0, Math.min(pool.length - 1, motifs[mkey].shape[i] ?? prevIdx));
        } else {
          const stepChoices = [-2, -1, -1, 1, 1, 2, 0, 3, -3];
          idx = prevIdx + stepChoices[Math.floor(R() * stepChoices.length)];
          if (sec === 'B') idx += 1;
          idx = Math.max(2, Math.min(pool.length - 3, idx));
          if (strong) {
            let best = idx, bd = 99;
            for (let k = idx - 2; k <= idx + 2; k++) if (pool[k] != null && chordPcs.includes(pool[k] % 12) && Math.abs(k - idx) < bd) { bd = Math.abs(k - idx); best = k; }
            idx = best;
          }
        }
        if (inPhrase === 3 && i === rh.length - 1) {
          let best = idx, bd = 99;
          for (let k = 0; k < pool.length; k++) if (chordPcs[0] === pool[k] % 12 && Math.abs(k - idx) < bd) { bd = Math.abs(k - idx); best = k; }
          idx = best;
        }
        shape.push(idx);
        prevIdx = idx;
        notes.push({ pitch: pool[idx], start: b * 4 + s, dur: d * 0.95, vel: strong ? 0.85 : 0.7 });
      });
      if (!motifs[mkey]) motifs[mkey] = { rh, shape };
    }
    return notes;
  }

  // ---------------------------------------------------------------- 简谱（首调唱名）
  function jianpuTonic(key, scale) {
    let pc = pcOf(key);
    if (MINORISH.has(scale)) pc = (pc + 3) % 12; // 小调按关系大调记谱（6 为主音）
    return pc;
  }
  const JP_MAP = [[1, ''], [1, '#'], [2, ''], [3, 'b'], [3, ''], [4, ''], [4, '#'], [5, ''], [5, '#'], [6, ''], [7, 'b'], [7, '']];
  function toJianpu(midi, tonicPc) {
    let ref = 60 + tonicPc;
    if (tonicPc > 6) ref -= 12;
    const diff = midi - ref;
    const oct = Math.floor(diff / 12);
    const [num, acc] = JP_MAP[((diff % 12) + 12) % 12];
    return { num, acc, oct };
  }

  global.Theory = {
    NOTE_NAMES, SOLFEGE, SOLFEGE_CN, WHITE_PCS, SCALES, SCALE_LABELS, MINORISH, CHORD_TYPES, DRUMS, DRUM_BY_KEY, DRUM_LABEL,
    LOCAL_STYLES, normalizeKey, pcOf, noteToMidi, midiToName, mtof, ftom, isBlack, scalePcs, inScale, snapToScale,
    parseChord, parseRoman, voiceChord, voiceLead, chordTones, chordsInKey, normalizeChordList, expandChords, clipChords, expandDrumPattern, LOW_STYLES,
    generateLocal, jianpuTonic, toJianpu
  };
})(window);
