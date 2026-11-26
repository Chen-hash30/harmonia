/* Harmonia — 标准 MIDI 文件 (SMF Type 1) 导入 / 导出 */
(function (global) {
  'use strict';
  const PPQ = 480;
  const GM_PROGRAM = {
    piano: 0, epiano: 4, organ: 19, musicbox: 10, celesta: 9, strings: 48, violin: 40, cello: 42, harp: 46,
    guitar: 25, eguitar: 27, bass: 33, synthBass: 38, flute: 73, clarinet: 71, sax: 65, brass: 61, marimba: 12,
    vibraphone: 11, lead: 80, pluck: 84, pad: 89, choir: 52, guzheng: 107, pipa: 106, erhu: 110, dizi: 77
  };
  function programToInstrument(p) {
    if (p <= 3 || p === 6 || p === 7) return 'piano';
    if (p <= 5) return 'epiano';
    if (p === 10) return 'musicbox';
    if (p === 11) return 'vibraphone';
    if (p === 12 || p === 13 || p === 108) return 'marimba';
    if (p <= 15) return 'celesta';
    if (p <= 23) return 'organ';
    if (p <= 25 || p === 104 || p === 105) return 'guitar';
    if (p <= 31) return 'eguitar';
    if (p <= 37) return 'bass';
    if (p <= 39) return 'synthBass';
    if (p <= 41) return 'violin';
    if (p <= 43 || p === 47) return 'cello';
    if (p === 46) return 'harp';
    if (p <= 51 || p === 55) return 'strings';
    if (p <= 54) return 'choir';
    if (p <= 63) return 'brass';
    if (p <= 67) return 'sax';
    if (p <= 71) return 'clarinet';
    if (p === 77 || p === 111) return 'dizi';
    if (p <= 79) return 'flute';
    if (p === 84) return 'pluck';
    if (p <= 87) return 'lead';
    if (p === 106) return 'pipa';
    if (p === 107) return 'guzheng';
    if (p === 109 || p === 110) return 'erhu';
    if (p >= 112 && p <= 119) return 'drums';
    return 'pad';
  }

  // ---------------------------------------------------------------- 导出
  function vlq(n) {
    const bytes = [n & 0x7f];
    while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
    return bytes;
  }
  const str = s => Array.from(new TextEncoder().encode(s));
  function chunk(type, data) {
    const len = data.length;
    return [...str(type), (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...data];
  }
  function exportMidi(project) {
    const bpb = (project.timeSig || [4, 4])[0];
    const den = (project.timeSig || [4, 4])[1];
    const tempo = Math.round(60000000 / project.bpm);
    const conductor = [
      0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255,
      0, 0xff, 0x58, 4, bpb, Math.round(Math.log2(den)), 24, 8,
      ...[0, 0xff, 0x03, ...vlq(str(project.title || 'Harmonia').length), ...str(project.title || 'Harmonia')],
      0, 0xff, 0x2f, 0
    ];
    const chunks = [chunk('MTrk', conductor)];
    let chan = 0;
    project.tracks.forEach(t => {
      const isDrum = global.Instruments.BY_ID[global.Instruments.resolve(t.instrument)]?.drum;
      let ch = isDrum ? 9 : chan;
      if (!isDrum) { chan++; if (chan === 9) chan++; if (chan > 15) chan = 0; }
      const evs = [];
      t.notes.forEach(n => {
        const s = Math.round(n.start * PPQ), e = Math.max(s + 1, Math.round((n.start + n.dur) * PPQ));
        const v = Math.max(1, Math.min(127, Math.round((n.vel ?? 0.8) * 127)));
        evs.push({ t: s, d: [0x90 | ch, n.pitch & 127, v], o: 1 });
        evs.push({ t: e, d: [0x80 | ch, n.pitch & 127, 0], o: 0 });
      });
      evs.sort((a, b) => a.t - b.t || a.o - b.o);
      const name = str(t.name || 'Track');
      const data = [0, 0xff, 0x03, ...vlq(name.length), ...name];
      if (!isDrum) data.push(0, 0xc0 | ch, GM_PROGRAM[t.instrument] ?? 0);
      data.push(0, 0xb0 | ch, 7, Math.round((t.volume ?? 0.8) * 127), 0, 0xb0 | ch, 10, Math.round(((t.pan ?? 0) + 1) * 63.5));
      let last = 0;
      evs.forEach(ev => { data.push(...vlq(ev.t - last), ...ev.d); last = ev.t; });
      data.push(0, 0xff, 0x2f, 0);
      chunks.push(chunk('MTrk', data));
    });
    const header = chunk('MThd', [0, 1, (chunks.length >> 8) & 255, chunks.length & 255, (PPQ >> 8) & 255, PPQ & 255]);
    const all = header.concat(...chunks);
    return new Uint8Array(all).buffer;
  }

  // ---------------------------------------------------------------- 导入
  function importMidi(arrayBuffer) {
    const b = new Uint8Array(arrayBuffer);
    let p = 0;
    const u32 = () => (b[p++] << 24 | b[p++] << 16 | b[p++] << 8 | b[p++]) >>> 0;
    const u16 = () => (b[p++] << 8 | b[p++]);
    const rd = () => { let n = 0, c; do { c = b[p++]; n = (n << 7) | (c & 0x7f); } while (c & 0x80 && p < b.length); return n; };
    const tag = () => String.fromCharCode(b[p++], b[p++], b[p++], b[p++]);
    if (tag() !== 'MThd') throw new Error('不是有效的 MIDI 文件');
    const hlen = u32(); u16(); const ntr = u16(); const div = u16(); p += hlen - 6;
    if (div & 0x8000) throw new Error('暂不支持 SMPTE 时间格式的 MIDI');
    let bpm = 120, ts = [4, 4], title = '';
    const groups = new Map();
    for (let tr = 0; tr < ntr && p < b.length; tr++) {
      if (tag() !== 'MTrk') break;
      const len = u32(); const end = p + len;
      let tick = 0, status = 0, trackName = '';
      const programs = {};
      const open = {};
      while (p < end) {
        tick += rd();
        let st = b[p];
        if (st & 0x80) { p++; if (st < 0xf0) status = st; } else st = status;
        const type = st & 0xf0, ch = st & 0x0f;
        if (st === 0xff) {
          const mt = b[p++]; const ml = rd(); const md = b.slice(p, p + ml); p += ml;
          if (mt === 0x51 && ml === 3 && bpm === 120) bpm = Math.round(60000000 / (md[0] << 16 | md[1] << 8 | md[2]));
          else if (mt === 0x58) ts = [md[0], Math.pow(2, md[1])];
          else if (mt === 0x03) { trackName = new TextDecoder().decode(md); if (!title) title = trackName; }
          else if (mt === 0x2f) break;
        } else if (st === 0xf0 || st === 0xf7) { p += rd(); }
        else if (type === 0x90 || type === 0x80) {
          const pitch = b[p++], vel = b[p++];
          const k = ch + ':' + pitch;
          if (type === 0x90 && vel > 0) { (open[k] = open[k] || []).push({ tick, vel }); }
          else if (open[k] && open[k].length) {
            const o = open[k].shift();
            const gk = tr + ':' + ch;
            if (!groups.has(gk)) groups.set(gk, { name: trackName, ch, program: programs[ch] ?? 0, notes: [] });
            const g = groups.get(gk);
            g.program = programs[ch] ?? g.program; if (trackName) g.name = trackName;
            g.notes.push({ pitch, start: o.tick / div, dur: Math.max(0.05, (tick - o.tick) / div), vel: +(o.vel / 127).toFixed(2) });
          }
        } else if (type === 0xc0) { programs[ch] = b[p++]; }
        else if (type === 0xd0) { p++; }
        else if (type === 0xa0 || type === 0xb0 || type === 0xe0) { p += 2; }
        else { p++; }
      }
      p = end;
    }
    const tracks = [];
    let maxEnd = 0;
    groups.forEach(g => {
      if (!g.notes.length) return;
      const inst = g.ch === 9 ? 'drums' : programToInstrument(g.program);
      g.notes.forEach(n => { maxEnd = Math.max(maxEnd, n.start + n.dur); });
      tracks.push({ name: g.name || global.Instruments.BY_ID[inst].name, instrument: inst, volume: 0.8, pan: 0, reverb: 0.25, notes: g.notes.sort((a, b) => a.start - b.start) });
    });
    if (!tracks.length) throw new Error('MIDI 文件中没有找到音符');
    return { title: title || '导入的 MIDI', bpm, timeSig: ts, bars: Math.max(4, Math.ceil(maxEnd / ts[0])), tracks };
  }

  global.MidiIO = { exportMidi, importMidi, GM_PROGRAM, programToInstrument };
})(window);
