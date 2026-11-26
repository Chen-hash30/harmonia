#!/usr/bin/env node
/*
 * Harmonia 自动测试 / Automated tests
 * 语法检查 + 核心逻辑单元测试。只用 Node.js 内置模块，不需要 npm install。
 * Syntax check + unit tests for the core logic. Uses Node.js built-ins only, no install needed.
 *
 * 用法 / Usage:  npm test   或 / or   node scripts/test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const JS_DIR = 'src/js';
const SOURCES = ['main.js', 'preload.js', 'scripts/test.js']
  .concat(fs.readdirSync(path.join(ROOT, JS_DIR)).filter(f => f.endsWith('.js')).sort().map(f => JS_DIR + '/' + f));
// 不依赖浏览器 / Electron 的纯逻辑模块（按依赖顺序加载）
const MODULES = ['theory.js', 'instruments.js', 'samples.js', 'ai.js', 'midi.js', 'enhance.js', 'livewrite.js'].map(f => JS_DIR + '/' + f);

let passed = 0, failed = 0;
const ok = name => { passed++; console.log('  \u2713 ' + name); };
const bad = (name, err) => { failed++; console.log('  \u2717 ' + name + '\n      ' + String((err && err.message) || err).split('\n').join('\n      ')); };

function check(cond, msg) { if (!cond) throw new Error(msg || '断言失败 / assertion failed'); }
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error((msg ? msg + '\n' : '') + '实际 / actual:   ' + a + '\n期望 / expected: ' + e);
}

// ---------------------------------------------------------------- 测试用例 / Test cases
// ---- CASES BEGIN
function defineTests(W, test, check, eq) {
  const T = W.Theory, I = W.Instruments, S = W.Samples, AI = W.AI, M = W.MidiIO, EN = W.Enhance, LF = W.LiveFX;
  const clone = o => JSON.parse(JSON.stringify(o));
  const sig = p => p.tracks.map(t => [t.name, t.instrument, t.pan, t.notes.map(n => n.pitch + '@' + n.start + '/' + n.dur + '~' + n.vel).join(',')].join(':')).join('|');

  test('内置乐器 / built-in instruments: 29', () => {
    check(I.LIST.length === 29, '乐器数量 ' + I.LIST.length);
    eq(['Grand Piano', 'zheng', 'trumpet', '808'].map(I.resolve), ['piano', 'guzheng', 'brass', 'drums808']);
  });

  test('乐理 / theory: chord parsing', () => {
    eq(T.parseChord('Am7').intervals, [0, 3, 7, 10]);
    eq(T.parseChord('F#m7b5').intervals, [0, 3, 6, 10]);
    check(T.parseChord('G/B').bass === T.pcOf('B'), 'G/B 的低音应为 B');
    eq(['I', 'V', 'vi', 'IV'].map(r => T.parseRoman(r, 'C', 'major').name), ['C', 'G', 'Am', 'F']);
    eq(T.chordsInKey('G', 'major'), ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim']);
  });

  test('乐理 / theory: voice leading is smoother than fixed voicing', () => {
    const chs = ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'Am7'].map(c => T.parseChord(c));
    const move = vs => { let s = 0, n = 0; for (let i = 1; i < vs.length; i++) vs[i].forEach(p => { s += Math.min(...vs[i - 1].map(q => Math.abs(p - q))); n++; }); return s / n; };
    let prev = null;
    const led = chs.map(c => (prev = T.voiceLead(c, 60, 4, prev)));
    const fixed = chs.map(c => T.voiceChord(c, 60, 4));
    check(move(led) < move(fixed), `声部进行 ${move(led).toFixed(2)} 应小于固定排列 ${move(fixed).toFixed(2)}`);
  });

  test('乐理 / theory: accompaniment patterns and drum patterns', () => {
    const cl = [{ bar: 0, chord: 'C', beats: 4 }, { bar: 1, chord: 'Am', beats: 4 }, { bar: 2, chord: 'F', beats: 4 }, { bar: 3, chord: 'G7', beats: 4 }];
    'pad|pulse8|pianoPop|arpeggio|arpeggio16|spreadArp|broken|fingerpick|strum|stab|ballad|bassline|bass8|octaveBass|walking|bassSustain'.split('|').forEach(st => {
      const n = T.expandChords(cl, st, { key: 'C' });
      check(n.length > 0, st + ' 没有生成音符');
      check(n.every(x => x.start >= 0 && x.start < 16 && x.dur > 0 && x.pitch >= 0 && x.pitch <= 127), st + ' 生成了越界的音符');
    });
    eq(T.expandDrumPattern({ kick: 'x...x...x...x...', snare: '....x.......x...', hh: 'x.x.x.x.x.x.x.x.' }, 0, 2, 4).length, 28);
  });

  test('离线作曲 / offline composer: all 7 styles', () => {
    Object.keys(T.LOCAL_STYLES).forEach(st => {
      const p = T.generateLocal({ style: st, key: 'D', bars: 16, seed: 42 });
      check(p.tracks.length >= 3 && p.tracks.every(t => t.notes.length > 0), st + ' 生成的声部不完整');
    });
  });

  test('AI: repairs truncated JSON', () => {
    const j = AI.extractJSON('说明\n```json\n{"title":"雨夜","bpm":84,"tracks":[{"name":"a","instrument":"piano","notes":[["C4",0,1],["E4",1,1]]},{"name":"b","instrument":"strings","notes":[["C4",0,4],["G4"');
    check(j && j.tracks.length === 2, '应解析出 2 个轨道');
    eq(j.tracks[1].notes, [['C4', 0, 4]]);
    eq(AI.extractJSON('```json\n{"a":1, "b":[1,2,],}\n```'), { a: 1, b: [1, 2] });
  });

  test('AI: thinking-mode request parameters', () => {
    eq(AI.thinkingRequest({ provider: 'deepseek', thinking: true, thinkEffort: 'medium' }).extra, { thinking: { type: 'enabled' }, reasoning_effort: 'high' });
    eq(AI.thinkingRequest({ provider: 'qwen', thinking: false }).extra, { enable_thinking: false });
    eq(AI.thinkingRequest({ provider: 'zhipu', thinking: false }).extra, { thinking: { type: 'disabled' } });
    check(AI.thinkingRequest({ provider: 'openai', thinking: true }).temperature === undefined, 'OpenAI 推理模式不应发送 temperature');
    const s = AI.splitThink('<think>分析</think>答案');
    check(s.think === '分析' && s.answer === '答案', 'splitThink 拆分错误');
  });

  test('AI: score JSON → project (sections, per-section patterns)', () => {
    const p = AI.compositionToProject({
      bpm: 90, key: 'G', scale: 'major', bars: 16,
      sections: [{ name: '主歌', bars: [0, 8], energy: 2 }, { name: '副歌', bars: [8, 16], energy: 4 }],
      chords: Array.from({ length: 16 }, (_, b) => ({ bar: b, chord: ['G', 'Em7', 'Cmaj7', 'D/F#'][b % 4] })),
      tracks: [{ name: '钢琴', instrument: 'piano', chords: 'global', sections: [{ bars: [0, 8], style: 'broken', velocity: 0.5 }, { bars: [8, 16], style: 'pianoPop', velocity: 0.75 }] }]
    }, {});
    eq(p.sections.map(s => s.energy), [2, 4]);
    const n = p.tracks[0].notes;
    eq([n.filter(x => x.start < 32).length, n.filter(x => x.start >= 32).length], [64, 112], '分段织体的音符数量');
  });

  test('MIDI: export → import round trip', () => {
    const p = T.generateLocal({ style: 'chinese', key: 'G', bars: 8, seed: 7 });
    const back = M.importMidi(M.exportMidi(p));
    check(back.bpm === p.bpm, `BPM ${back.bpm} ≠ ${p.bpm}`);
    eq(back.tracks.map(t => t.notes.length), p.tracks.map(t => t.notes.length));
  });

  test('实时写谱 / live writing: no flicker, preview matches final result', () => {
    const json = {
      title: 't', bpm: 96, key: 'C', scale: 'major', bars: 8,
      chords: Array.from({ length: 8 }, (_, b) => ({ bar: b, chord: ['C', 'G', 'Am', 'F'][b % 4], beats: 4 })),
      tracks: [
        { name: '主旋律', instrument: 'piano', notes: Array.from({ length: 32 }, (_, i) => [['C5', 'D5', 'E5', 'G5'][i % 4], i, 0.75, 0.8]) },
        { name: '铺底', instrument: 'pad', style: 'pad', chords: 'global' },
        { name: '鼓', instrument: 'drums', sections: [{ bars: [0, 8], pattern: { kick: 'x.......x.......', hihat: 'x.x.x.x.x.x.x.x.' } }] }
      ]
    };
    const text = '```json\n' + JSON.stringify(json) + '\n```';
    const L = { births: new Map(), lastBirth: {}, queueEnd: 0 };
    let prev = new Set(), flicker = 0, last = null;
    for (let i = 20; i <= text.length + 20; i += 20) {
      const pj = AI.extractJSON(text.slice(0, i));
      if (!pj) continue;
      last = LF.buildPreview(pj, 'new', { tracks: [] });
      LF.schedule(L, last, i);
      const keys = new Set();
      last.tracks.forEach(t => t.notes.forEach(n => n._k && keys.add(n._k)));
      prev.forEach(k => { if (!keys.has(k)) flicker++; });
      prev = keys;
    }
    check(flicker === 0, `有 ${flicker} 个音符出现后又消失`);
    const strip = p => p.tracks.map(t => t.notes.map(n => n.pitch + '@' + n.start + '/' + n.dur).join(',')).join('|');
    check(strip(last) === strip(AI.compositionToProject(json, {})), '预览与最终结果不一致');
  });

  test('编曲增强 / arrangement enhancer: fills parts, keeps melody, deterministic', () => {
    const thin = {
      title: 'thin', bpm: 92, key: 'C', scale: 'major', timeSig: [4, 4], bars: 24,
      sections: [{ name: '主歌', bars: [0, 8], energy: 2 }, { name: '副歌', bars: [8, 16], energy: 4 }, { name: '尾奏', bars: [16, 24], energy: 2 }],
      chords: Array.from({ length: 24 }, (_, b) => ({ bar: b, chord: ['C', 'G', 'Am', 'F'][b % 4], beats: 4 })),
      tracks: [
        { name: '主旋律', instrument: 'piano', notes: Array.from({ length: 96 }, (_, i) => [['E5', 'D5', 'C5', 'D5', 'G5', 'E5', 'D5', 'C5'][i % 8], i, 1, 0.8]) },
        { name: '鼓', instrument: 'drums', sections: [{ bars: [0, 24], pattern: { kick: 'x.......x.......', snare: '....x.......x...', hihat: 'x.x.x.x.x.x.x.x.' } }] }
      ]
    };
    const a = AI.compositionToProject(clone(thin), {});
    const melody = JSON.stringify(a.tracks[0].notes.map(n => [n.pitch, n.start, n.dur]));
    const rep = EN.apply(a, { level: 'rich' });
    check(rep.includes('补充低音声部') && rep.includes('补充弦乐铺底'), '应补充低音与铺底，实际：' + rep.join('、'));
    check(JSON.stringify(a.tracks[0].notes.map(n => [n.pitch, n.start, n.dur])) === melody, '主旋律的音高或节奏被改动了');
    const b = AI.compositionToProject(clone(thin), {});
    EN.apply(b, { level: 'rich' });
    check(sig(a) === sig(b), '同样的输入应得到同样的结果');
    check(EN.apply(AI.compositionToProject(clone(thin), {}), { level: 'off' }).length === 0, 'off 档不应做任何改动');
  });

  test('采样 / samples: sources and drum kits', () => {
    S.configure({});
    check(S.sourceOf('piano') === 'salamander', '钢琴默认应为 Salamander');
    check(S.sourceOf('drums') === 'vdc', '鼓组默认应为近距话筒版');
    ['vdc', 'avlbp', 'avlrz', 'vd'].forEach(k => check(S.fileList('drums', k).length > 0, k + ' 没有文件'));
    I.LIST.forEach(i => check(S.sourcesFor(i.id).length >= 1, i.id + ' 没有可用音源'));
    check(S.fileList('drums', 'vdc').every(f => /^vd\//.test(f.cache) && !f.cache.includes('..')), '缓存路径不安全');
  });
}
// ---- CASES END

// ---------------------------------------------------------------- 运行 / Run
console.log('\nHarmonia 测试 / tests\n');
console.log('语法检查 / syntax');
for (const f of SOURCES) {
  try { new vm.Script(read(f), { filename: f }); ok(f); } catch (e) { bad(f, e); }
}

console.log('\n单元测试 / unit tests');
const sandbox = { console, TextEncoder, TextDecoder, performance: { now: () => Date.now() }, setTimeout, clearTimeout };
sandbox.window = sandbox;
vm.createContext(sandbox);
let loaded = true;
for (const f of MODULES) {
  try { vm.runInContext(read(f), sandbox, { filename: f }); } catch (e) { bad('加载 / load ' + f, e); loaded = false; }
}
if (loaded) {
  const tests = [];
  defineTests(sandbox, (name, fn) => tests.push([name, fn]), check, eq);
  for (const [name, fn] of tests) {
    try { fn(); ok(name); } catch (e) { bad(name, e); }
  }
}

console.log(`\n${failed ? '失败 / FAILED' : '全部通过 / ALL PASSED'}：${passed} 通过 / passed，${failed} 失败 / failed\n`);
process.exit(failed ? 1 : 0);
