/* Harmonia — 编曲增强：在 AI 写完之后补齐缺失声部、加入力度起伏、鼓过门、副歌加厚与声场布局。
 * 原则：不改动 AI 写的旋律音高与节奏；只在缺什么时补什么；结果是确定的（同样的输入得到同样的输出）。 */
(function (global) {
  'use strict';
  const T = global.Theory, I = global.Instruments;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const near = (x, y) => Math.abs(x - y) < 1e-4;
  const TOMS = [41, 43, 45, 47, 48, 50];
  const SYNTHY = ['lead', 'pluck', 'pad', 'synthBass', 'drums808'];
  const LEVELS = { off: '关闭', standard: '标准', rich: '丰满' };

  // ---------------------------------------------------------------- 段落与能量
  function sectionsOf(p) {
    const bpb = p.timeSig[0], bars = p.bars;
    const given = (Array.isArray(p.sections) ? p.sections : []).filter(s => s && s.bars && s.bars[1] > s.bars[0]).map(s => ({ name: s.name || '', a: s.bars[0], b: Math.min(bars, s.bars[1]), energy: s.energy }));
    const secs = [];
    let cur = 0;
    const len = bars >= 16 ? 8 : 4;
    const fillGap = (a, b) => { for (let x = a; x < b; x += len) secs.push({ name: '', a: x, b: Math.min(b, x + len), energy: null }); };
    given.filter(s => s.a < bars).forEach(s => { if (s.a > cur) fillGap(cur, s.a); if (s.b > Math.max(cur, s.a)) { secs.push({ ...s, a: Math.max(cur, s.a) }); cur = s.b; } });
    if (cur < bars) fillGap(cur, bars);
    // 没有给出能量的段落：按发声轨道数与音符密度推断（相对比较，避免全曲同一能量）
    const score = secs.map(s => {
      let n = 0, tr = 0;
      p.tracks.forEach(t => { const c = t.notes.filter(x => x.start >= s.a * bpb && x.start < s.b * bpb).length; n += c; if (c) tr++; });
      return { n: n / Math.max(1, s.b - s.a), tr };
    });
    const mxN = Math.max(1e-6, ...score.map(x => x.n)), mxT = Math.max(1, ...score.map(x => x.tr));
    const sc = score.map(x => 0.6 * x.n / mxN + 0.4 * x.tr / mxT);
    const lo = Math.min(...sc), hi = Math.max(...sc);
    secs.forEach((s, i) => {
      if (s.energy >= 1) return;
      s.energy = hi - lo > 0.15 ? Math.round(2 + 3 * (sc[i] - lo) / (hi - lo)) : 3;
      s.inferred = true;
    });
    return secs;
  }
  const secAt = (secs, bar) => secs.find(s => bar >= s.a && bar < s.b) || secs[secs.length - 1];

  // ---------------------------------------------------------------- 声部角色
  function classify(p) {
    const roles = p.tracks.map(t => {
      const inst = I.BY_ID[I.resolve(t.instrument)];
      if (inst.drum) return 'drums';
      const hint = String(t.role || '').toLowerCase();
      if (['melody', 'counter', 'harmony', 'bass', 'arp', 'double'].includes(hint)) return hint;
      if (hint === 'lead') return 'melody';
      if (hint === 'pad') return 'harmony';
      if (!t.notes.length) return 'empty';
      const mean = avg(t.notes.map(n => n.pitch));
      const starts = new Map();
      t.notes.forEach(n => { const k = n.start.toFixed(3); starts.set(k, (starts.get(k) || 0) + 1); });
      const poly = t.notes.filter(n => starts.get(n.start.toFixed(3)) > 1).length / t.notes.length;
      const style = String(t.style || '');
      if (/bass|walking/i.test(style) || (mean < 50 && poly < 0.25)) return 'bass';
      if (/arp|broken|alberti|fingerpick/i.test(style)) return 'arp';
      if (style || poly >= 0.4) return 'harmony';
      return 'line';
    });
    if (!roles.includes('melody')) {
      let best = -1, bs = -Infinity;
      roles.forEach((r, i) => { if (r !== 'line') return; const t = p.tracks[i]; const s = avg(t.notes.map(n => n.pitch)) * 2 + Math.min(200, t.notes.length) * 0.15; if (s > bs) { bs = s; best = i; } });
      if (best >= 0) roles[best] = 'melody';
    }
    return roles.map(r => (r === 'line' ? 'counter' : r));
  }

  // ---------------------------------------------------------------- 力度起伏
  function isFlat(notes) {
    if (notes.length < 6) return false;
    const vs = notes.map(n => n.vel ?? 0.8), m = avg(vs);
    return Math.sqrt(avg(vs.map(v => (v - m) * (v - m)))) < 0.05;
  }
  function shapeDynamics(p, secs, t, role) {
    const bpb = p.timeSig[0];
    t.notes.forEach(n => {
      const pos = ((n.start % bpb) + bpb) % bpb;
      let acc;
      if (role === 'drums' && (n.pitch === 42 || n.pitch === 44)) acc = near(pos % 1, 0) ? 1 : near(pos % 0.5, 0) ? 0.72 : 0.56;   // 踩镲：正拍重、反拍轻，产生律动
      else if (role === 'drums') acc = near(pos, 0) ? 1.05 : 1;
      else acc = near(pos, 0) ? 1.07 : (bpb % 2 === 0 && near(pos, bpb / 2)) ? 1.02 : near(pos % 1, 0) ? 0.97 : near(pos % 0.5, 0) ? 0.9 : 0.86;
      const bar = Math.floor(n.start / bpb);
      const s = secAt(secs, bar);
      const ph = ((n.start - s.a * bpb) % (4 * bpb)) / (4 * bpb);          // 四小节乐句内的位置
      const arc = role === 'drums' ? 1 : 0.95 + 0.1 * Math.sin(Math.PI * Math.min(1, ph / 0.8));
      const en = 0.82 + 0.07 * (s.energy - 1);                            // 能量 1→0.82，5→1.10
      n.vel = +clamp((n.vel ?? 0.8) * acc * arc * en, 0.2, 1).toFixed(3);
    });
  }

  // ---------------------------------------------------------------- 鼓过门与吊镲
  const FILL_SMALL = [[0, 38, 0.52], [0.25, 38, 0.6], [0.5, 38, 0.7], [0.75, 38, 0.84]];
  const FILL_BIG = [[0, 38, 0.62], [0.25, 38, 0.5], [0.5, 38, 0.72], [0.75, 38, 0.62], [1, 50, 0.8], [1.25, 50, 0.72], [1.5, 47, 0.86], [1.75, 45, 0.95]];
  function addFills(p, secs, t, tag) {
    const bpb = p.timeSig[0];
    let fills = 0;
    secs.forEach((s, i) => {
      if (i === 0) return;
      const prev = secs[i - 1];
      const boundary = s.a * bpb;
      const big = s.energy >= prev.energy && s.energy >= 3;
      const len = big ? Math.min(2, bpb / 2) : 1;
      const from = boundary - len;
      if (from < 0) return;
      if (!t.notes.some(n => n.start >= prev.a * bpb && n.start < boundary)) return;           // 上一段没有鼓，不加过门
      if (t.notes.some(n => n.start >= from - 1e-6 && n.start < boundary && TOMS.includes(n.pitch))) return;   // AI 已经写了过门
      t.notes = t.notes.filter(n => !(n.start >= from - 1e-6 && n.start < boundary && [37, 38, 40, 42, 44, 46].includes(n.pitch)));
      (big ? FILL_BIG : FILL_SMALL).forEach(([o, pitch, v]) => { if (o < len) t.notes.push(tag({ pitch, start: +(from + o).toFixed(4), dur: 0.25, vel: v })); });
      if (s.energy >= 3 && !t.notes.some(n => near(n.start, boundary) && (n.pitch === 49 || n.pitch === 57)))
        t.notes.push(tag({ pitch: 49, start: boundary, dur: 1, vel: big ? 0.92 : 0.75 }));
      if (s.energy >= 3 && !t.notes.some(n => near(n.start, boundary) && (n.pitch === 36 || n.pitch === 35)))
        t.notes.push(tag({ pitch: 36, start: boundary, dur: 0.25, vel: 0.9 }));
      fills++;
    });
    t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    return fills;
  }

  // ---------------------------------------------------------------- 主入口
  /**
   * 对工程做编曲增强（原地修改），返回本次所做改动的说明列表。
   * level：off | standard | rich；mark：给新增音符打标记，用于实时写谱的飞入动画。
   */
  function apply(p, { level = 'standard', mark = false } = {}) {
    const report = [];
    if (!p || !Array.isArray(p.tracks) || !p.tracks.length || level === 'off' || !LEVELS[level]) return report;
    const bpb = (p.timeSig || [4, 4])[0];
    const key = p.key, scale = p.scale;
    const chords = T.normalizeChordList(p.chords || [], bpb);
    let seq = 0;
    const tag = n => { if (mark) n._k = 'enh|' + n.pitch + '|' + n.start.toFixed(3) + '|' + (seq++); return n; };
    const synthy = p.tracks.some(t => SYNTHY.includes(t.instrument));
    const secs = sectionsOf(p);
    let roles = classify(p);
    const added = [];
    const mkTrack = (name, instrument, notes, role, mix) => {
      const t = { id: 'enh-' + role + '-' + p.tracks.length, name, instrument, role, style: null, volume: mix.volume, pan: mix.pan || 0, reverb: mix.reverb, delay: 0,
        mute: false, solo: false, color: global.AI.PALETTE[p.tracks.length % global.AI.PALETTE.length], notes: notes.map(tag), _auto: { pan: true, reverb: true, delay: true } };
      p.tracks.push(t); added.push(t); roles.push(role);
      return t;
    };
    const bySection = (fn) => { const out = []; const state = {}; secs.forEach(s => { const r = fn(s); if (r) out.push(...T.expandChords(T.clipChords(chords, s.a * bpb, s.b * bpb), r.style, Object.assign({ key, scale, beatsPerBar: bpb, state }, r))); }); return out; };

    // 1. 补齐低音与和声铺底（需要和弦进行）
    if (chords.length) {
      if (!roles.includes('bass')) {
        const notes = bySection(s => (s.energy <= 1 ? null : { style: s.energy <= 2 ? 'bassSustain' : s.energy <= 3 ? 'bassline' : (synthy ? 'octaveBass' : 'bass8'), velocity: 0.72 }));
        if (notes.length) { mkTrack('低音（自动补充）', synthy ? 'synthBass' : 'bass', notes, 'bass', { volume: 0.74, reverb: 0.05 }); report.push('补充低音声部'); }
      }
      if (!roles.includes('harmony')) {
        const notes = bySection(() => ({ style: 'pad', voicing: 'open', velocity: 0.5, center: 60 }));
        if (notes.length) { mkTrack('铺底（自动补充）', synthy ? 'pad' : 'strings', notes, 'harmony', { volume: 0.5, reverb: 0.42 }); report.push(synthy ? '补充合成铺底' : '补充弦乐铺底'); }
      }
    }

    // 2. 丰满：副歌旋律八度叠加、琶音层
    if (level === 'rich') {
      const maxE = Math.max(...secs.map(s => s.energy));
      const hot = secs.filter(s => s.energy >= 4 || (maxE >= 3 && s.energy === maxE));
      const inHot = n => hot.some(s => n.start >= s.a * bpb - 1e-6 && n.start < s.b * bpb);
      const mi = roles.indexOf('melody');
      if (hot.length && mi >= 0 && !roles.includes('double')) {
        const mel = p.tracks[mi];
        const mean = avg(mel.notes.map(n => n.pitch));
        const up = mean < 70;
        const inst = up ? (['strings', 'violin'].includes(mel.instrument) ? 'flute' : 'strings') : (mel.instrument === 'strings' ? 'cello' : 'strings');
        const [lo, hi] = I.BY_ID[inst].range;
        const notes = mel.notes.filter(inHot).map(n => ({ pitch: n.pitch + (up ? 12 : -12), start: n.start, dur: n.dur, vel: +clamp((n.vel ?? 0.8) * 0.55, 0.2, 1).toFixed(3) })).filter(n => n.pitch >= lo && n.pitch <= hi);
        if (notes.length >= 4) { mkTrack('旋律八度叠加', inst, notes, 'double', { volume: 0.5, reverb: 0.38 }); report.push('副歌旋律八度叠加'); }
      }
      if (hot.length && chords.length && !roles.includes('arp')) {
        const notes = bySection(s => (hot.includes(s) ? { style: p.bpm <= 104 ? 'arpeggio16' : 'arpeggio', velocity: 0.62, center: 72 } : null));
        if (notes.length) { mkTrack('琶音（自动补充）', synthy ? 'pluck' : 'harp', notes, 'arp', { volume: 0.46, reverb: 0.34 }); report.push('副歌琶音层'); }
      }
    }

    // 3. 力度起伏：只处理力度一成不变的声部，以及新补充的声部
    let shaped = 0;
    p.tracks.forEach((t, i) => { if (added.includes(t) || isFlat(t.notes)) { shapeDynamics(p, secs, t, roles[i]); if (!added.includes(t)) shaped++; } });
    if (shaped) report.push(`力度起伏（${shaped} 个声部）`);

    // 4. 鼓过门与段落吊镲
    const di = roles.indexOf('drums');
    if (di >= 0 && secs.length > 1) { const f = addFills(p, secs, p.tracks[di], tag); if (f) report.push(`${f} 处鼓过门`); }

    // 5. 声场：只调整 AI 没有指定的声像、混响、延迟
    const ROLE_REV = { melody: 0.3, counter: 0.32, harmony: 0.4, arp: 0.34, double: 0.38, bass: 0.05, drums: 0.05 };
    let side = -1, mixed = false;
    p.tracks.forEach((t, i) => {
      const a = t._auto; if (!a) return;
      const r = roles[i];
      if (a.pan && ['harmony', 'arp', 'counter', 'double'].includes(r)) { t.pan = +(side * (r === 'arp' ? 0.34 : 0.22)).toFixed(2); side = -side; mixed = true; }
      if (a.reverb && ROLE_REV[r] != null) { t.reverb = ROLE_REV[r]; mixed = true; }
      if (a.delay && (r === 'melody' || r === 'arp') && p.bpm <= 150) { t.delay = r === 'melody' ? 0.1 : 0.14; mixed = true; }
    });
    if (mixed) report.push('声像与空间布局');
    p.tracks.forEach(t => { delete t._auto; });
    return report;
  }

  global.Enhance = { apply, sectionsOf, classify, LEVELS };
})(window);
