/* Harmonia — AI 作曲协议：提示词 / 调用 / JSON 修复 / 规范化为工程 */
(function (global) {
  'use strict';
  const T = global.Theory, I = global.Instruments;

  const PROVIDERS = [
    { id: 'deepseek', name: 'DeepSeek', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash', think: 'deepseek', link: 'https://platform.deepseek.com/api_keys' },
    { id: 'qwen', name: '通义千问 (阿里云百炼)', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', think: 'qwen', link: 'https://bailian.console.aliyun.com/' },
    { id: 'moonshot', name: 'Kimi (Moonshot)', baseURL: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-32k', think: 'thinking', link: 'https://platform.moonshot.cn/console/api-keys' },
    { id: 'zhipu', name: '智谱 GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus', think: 'thinking', link: 'https://open.bigmodel.cn/usercenter/apikeys' },
    { id: 'doubao', name: '豆包 (火山方舟)', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', model: '填写推理接入点 ID', think: 'thinking', link: 'https://console.volcengine.com/ark' },
    { id: 'openai', name: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o', think: 'openai', link: 'https://platform.openai.com/api-keys' },
    { id: 'openrouter', name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4', think: 'openrouter', link: 'https://openrouter.ai/keys' },
    { id: 'ollama', name: 'Ollama 本地模型', baseURL: 'http://localhost:11434/v1', model: 'qwen2.5:14b', think: 'ollama', link: 'https://ollama.com' },
    { id: 'custom', name: '自定义（OpenAI 兼容）', baseURL: '', model: '', think: 'auto' }
  ];

  // ---------------------------------------------------------------- 思考模式：不同服务商的开关参数不同
  const THINK_STYLES = {
    auto: '自动识别',
    deepseek: 'DeepSeek：thinking.type + reasoning_effort',
    thinking: 'thinking.type（智谱 / 豆包 / Kimi 等）',
    qwen: 'enable_thinking（通义千问）',
    openai: 'reasoning_effort（OpenAI）',
    openrouter: 'reasoning（OpenRouter）',
    ollama: 'reasoning_effort（Ollama）',
    none: '不发送参数（由模型自己决定）'
  };
  function detectThinkStyle(s) {
    if (s.thinkStyle && s.thinkStyle !== 'auto' && THINK_STYLES[s.thinkStyle]) return s.thinkStyle;
    const pv = PROVIDERS.find(p => p.id === s.provider);
    if (pv && pv.think && pv.think !== 'auto') return pv.think;
    const u = String(s.baseURL || '').toLowerCase(), m = String(s.model || '').toLowerCase();
    if (u.includes('deepseek.com')) return 'deepseek';
    if (u.includes('dashscope') || u.includes('aliyuncs')) return 'qwen';
    if (u.includes('bigmodel') || u.includes('z.ai') || u.includes('volces') || u.includes('moonshot')) return 'thinking';
    if (u.includes('openrouter')) return 'openrouter';
    if (u.includes('api.openai.com')) return 'openai';
    if (u.includes(':11434') || u.includes('ollama')) return 'ollama';
    if (/qwen|qwq/.test(m)) return 'qwen';
    if (/deepseek/.test(m)) return 'deepseek';
    if (/glm|doubao|seed|kimi/.test(m)) return 'thinking';
    if (/^(o\d|gpt-5)/.test(m)) return 'openai';
    return 'none';
  }
  /** 返回需要合并进请求体的参数；temperature 为 undefined 表示不发送温度 */
  function thinkingRequest(s) {
    const on = !!s.thinking, style = detectThinkStyle(s), eff = s.thinkEffort || 'medium';
    let extra = {}, temperature = s.temperature ?? 0.85;
    switch (style) {
      case 'deepseek':
        extra = on ? { thinking: { type: 'enabled' }, reasoning_effort: { low: 'low', medium: 'high', high: 'max' }[eff] } : { thinking: { type: 'disabled' } };
        break;
      case 'thinking': extra = { thinking: { type: on ? 'enabled' : 'disabled' } }; break;
      case 'qwen': extra = { enable_thinking: on }; break;
      case 'openai':
        extra = { reasoning_effort: on ? eff : 'none' };
        if (on) temperature = undefined;   // OpenAI 推理模型不接受 temperature
        break;
      case 'openrouter': extra = { reasoning: on ? { effort: eff } : { enabled: false } }; break;
      case 'ollama': extra = { reasoning_effort: on ? eff : 'none' }; break;
      default: extra = {};
    }
    return { style, on, extra, temperature };
  }
  /** 有的模型把思考过程写在正文的 <think>…</think> 里，拆分出来 */
  function splitThink(text) {
    const m = String(text || '').match(/^\s*<think(?:ing)?>([\s\S]*?)(<\/think(?:ing)?>|$)/i);
    if (!m) return { think: '', answer: text || '', open: false };
    return { think: m[1], answer: text.slice(m[0].length), open: !m[2] };
  }

  const STYLES = 'pad|pulse8|pianoPop|arpeggio|arpeggio16|spreadArp|broken|fingerpick|strum|stab|ballad|bassline|bass8|octaveBass|walking|bassSustain';
  function systemPrompt() {
    const inst = I.LIST.map(i => `${i.id}（${i.name}，音域 ${T.midiToName(i.range[0])}-${T.midiToName(i.range[1])}）`).join('、');
    const drums = T.DRUMS.map(d => d.key).join(', ');
    return `你是 Harmonia 的首席 AI 作曲家与编曲师，精通乐理、和声、配器与各类音乐风格（流行、古典、爵士、电子、影视配乐、中国民族音乐等）。
你的任务：根据创作者的创作思路，只使用软件内置乐器，写出完整、动听、有情绪起伏、层次丰满的多声部作品。

【可用乐器 instrument id】
${inst}

【创作方法——让音乐有感染力】
A. 先规划：在思路说明里写清曲式（例如 前奏4 - 主歌8 - 预副歌4 - 副歌8 - 尾奏4 小节）、每段能量 1~5、主歌与副歌各自的和声进行、每段由哪些声部演奏，并把曲式写进 JSON 的 sections。
B. 旋律：
  1) 先设计一个 1~2 小节、节奏鲜明的核心动机，之后用重复、模进（整体移高或移低）、节奏变奏、扩展来发展；副歌要有一句让人记住的"钩子"。
  2) 节奏要有长短对比：混合使用附点、切分、八分、十六分、长音和休止；不要连续出现 4 个以上相同时值；每个乐句（2 或 4 小节）结尾用长音或休止"呼吸"。
  3) 音区与高潮：主歌在中音区、起伏小；副歌整体抬高 3~6 度；全曲最高音放在副歌高潮处，只出现 1~2 次。
  4) 以级进为主，适度使用 4~6 度跳进制造情绪，跳进后反向级进回落；强拍多落和弦音，弱拍可以用经过音、辅助音、倚音（落在强拍再解决）增加张力。
C. 和声：不要全曲只循环一组四和弦；主歌与副歌用不同的进行；适当使用七和弦、挂留和弦（sus4 解决到大三和弦）、转位低音（如 C/E）、副属和弦（如 E7→Am）、借用和弦（如大调里的 iv、bVII）；段落结尾用属和弦推进，全曲结尾落在主和弦。
D. 配器与层次：
  1) 按音区分工：低音 E1~C3、和声 C3~C5、主旋律 C4~C6、高音点缀 C6 以上，不要让多个声部挤在同一音区。
  2) 前奏和主歌精简（2~3 个声部），预副歌逐步加入，副歌最丰满（5~7 个声部：八度重叠的旋律、弦乐长音、琶音、对位旋律、完整鼓组），尾奏渐弱。
  3) 至少写一条与主旋律互补的副旋律或对位：在主旋律长音或休止时活跃，主旋律密集时安静。
  4) 伴奏轨可以分段更换织体和力度，例如 "sections": [{"bars":[0,8],"style":"broken","velocity":0.5},{"bars":[8,16],"style":"pianoPop","velocity":0.75}]。
  5) 鼓组分段变化：主歌稀疏、副歌饱满；每段最后一小节写过门（嗵鼓或军鼓十六分），新段落第一拍加 crash。
E. 力度（音符第 4 个数）必须有起伏：安静 0.4~0.6，中等 0.65~0.8，高潮 0.85~1；每个乐句内部也要有强弱。

【输出格式】先用 3~6 句中文说明创作思路（曲式与每段能量、和声、配器分工、情绪走向），然后输出且只输出一个 \`\`\`json 代码块：
{
  "title": "曲名",
  "bpm": 92,
  "key": "A",
  "scale": "minor",
  "timeSig": [4, 4],
  "bars": 24,
  "sections": [ {"name": "前奏", "bars": [0, 4], "energy": 1}, {"name": "主歌", "bars": [4, 12], "energy": 2}, {"name": "副歌", "bars": [12, 20], "energy": 4}, {"name": "尾奏", "bars": [20, 24], "energy": 1} ],
  "chords": [ {"bar": 0, "chord": "Am", "beats": 4}, {"bar": 1, "chord": "F", "beats": 2}, {"bar": 1, "beat": 2, "chord": "G", "beats": 2} ],
  "tracks": [
    { "name": "主旋律", "role": "melody", "instrument": "piano", "volume": 0.85, "reverb": 0.3,
      "notes": [ ["E5", 16, 1.5, 0.7], ["D5", 17.5, 0.5, 0.6], ["C5", 18, 0.75, 0.72], ["D5", 18.75, 0.25, 0.6], ["E5", 19, 1, 0.78] ] },
    { "name": "副旋律", "role": "counter", "instrument": "cello", "notes": [ ["A3", 17, 1, 0.55], ["C4", 18, 2, 0.6] ] },
    { "name": "钢琴伴奏", "role": "harmony", "instrument": "piano", "chords": "global",
      "sections": [ {"bars": [0, 12], "style": "broken", "velocity": 0.5}, {"bars": [12, 24], "style": "pianoPop", "velocity": 0.72} ] },
    { "name": "弦乐", "role": "harmony", "instrument": "strings", "style": "pad", "voicing": "open", "chords": "global", "volume": 0.5 },
    { "name": "低音", "role": "bass", "instrument": "bass", "chords": "global",
      "sections": [ {"bars": [4, 12], "style": "bassline", "velocity": 0.6}, {"bars": [12, 20], "style": "bass8", "velocity": 0.8} ] },
    { "name": "鼓组", "role": "drums", "instrument": "drums",
      "sections": [ { "bars": [4, 12], "pattern": { "kick": "x.......x.......", "rim": "....x.......x...", "hihat": "x.x.x.x.x.x.x.x." } },
                    { "bars": [12, 20], "pattern": { "kick": "x.....x.x.......", "snare": "....x.......x...", "hihat": "xoxoxoxoxoxoxoxo" } } ],
      "notes": [ ["tomhigh", 46, 0.5, 0.8], ["tommid", 46.5, 0.5, 0.85], ["tomlow", 47, 1, 0.9], ["crash", 48, 1, 0.9] ] }
  ]
}

【规则】
1. notes 中每个音符为 [音名, 起始拍, 时值拍数, 力度]。起始拍是从乐曲开头算起的绝对拍数（第 n 小节第 1 拍 = n × 每小节拍数），音名如 C4（中央 C）、F#3、Bb5。和弦可用 "beat" 指定小节内的起始拍。
2. 主旋律和副旋律必须逐音写出，遵守上面的旋律方法；音符不得超出所选乐器音域。
3. 和声、伴奏、低音可以用 "style" 加 "chords" 自动展开（可选 style：${STYLES}），也可以用 sections 分段指定 style 和 velocity；"chords": "global" 表示使用顶层 chords；"voicing" 可选 close（密集）、open（开放，更宽广）、spread（低音根音加上方和弦）。需要更精细时直接写 notes。
4. 鼓组用 sections 的 pattern 步进字符串：16 个字符等于一小节十六分音符，x=正常 X=重音 o=轻（ghost） .=休止；可用鼓件：${drums}。过门和镲片写在 notes 中（音名处填鼓件名）。
5. 每个轨道写 role：melody（主旋律）| counter（副旋律）| harmony（和声）| arp（琶音）| bass（低音）| drums（鼓组）。
6. 时长匹配用户需求；没有说明时写 24~32 小节，至少包含两个对比鲜明的段落。
7. JSON 必须合法：不要注释、不要省略号、不要尾随逗号。篇幅很长时，优先保证 JSON 完整。`;
  }

  function projectToCompact(p, maxNotes = 1600) {
    const total = p.tracks.reduce((a, t) => a + t.notes.length, 0);
    const per = total > maxNotes ? Math.max(40, Math.floor(maxNotes / p.tracks.length)) : Infinity;
    return {
      title: p.title, bpm: p.bpm, key: p.key, scale: p.scale, timeSig: p.timeSig, bars: p.bars,
      sections: (p.sections || []).map(x => ({ name: x.name, bars: x.bars, energy: x.energy })),
      chords: (p.chords || []).slice(0, 128).map(c => ({ start: c.start, chord: c.chord, beats: c.dur })),
      tracks: p.tracks.map(t => {
        const isDrum = I.BY_ID[I.resolve(t.instrument)]?.drum;
        return {
          name: t.name, role: t.role || undefined, instrument: t.instrument, volume: +(t.volume ?? 0.8).toFixed(2), pan: +(t.pan ?? 0).toFixed(2), reverb: +(t.reverb ?? 0.25).toFixed(2),
          notes: t.notes.slice(0, per).map(n => [isDrum ? (T.DRUMS.find(d => d.midi === n.pitch)?.key || n.pitch) : T.midiToName(n.pitch), +n.start.toFixed(3), +n.dur.toFixed(3), +(n.vel ?? 0.8).toFixed(2)]),
          truncated: t.notes.length > per ? `仅展示前 ${per} 个音符，共 ${t.notes.length} 个` : undefined
        };
      })
    };
  }

  function buildMessages(mode, userText, project, history, extra = {}) {
    const msgs = [{ role: 'system', content: systemPrompt() }];
    (history || []).slice(-6).forEach(m => msgs.push(m));
    let content = userText;
    const cur = project ? JSON.stringify(projectToCompact(project)) : '';
    const bpb = project ? (project.timeSig || [4, 4])[0] : 4;
    if (mode === 'new') content = `【新建创作】创作思路：${userText}`;
    else if (mode === 'edit') content = `【修改当前工程】当前工程 JSON：\n${cur}\n\n修改要求：${userText}\n请输出修改后的完整工程 JSON（所有轨道，未修改部分保持原样）。`;
    else if (mode === 'addTrack') content = `【添加新声部】当前工程 JSON：\n${cur}\n\n要求：${userText}\n只输出需要新增的轨道：{"tracks":[...]}（可同时给出 "chords"），新声部要与现有和声、节奏严格契合。`;
    else if (mode === 'extend') content = `【续写】当前工程 JSON：\n${cur}\n\n请从第 ${project.bars} 小节（绝对起始拍 ${project.bars * bpb}）开始续写 ${extra.bars || 8} 小节。要求：${userText || '自然发展并形成对比或高潮'}\n输出 {"bars": 新的总小节数, "chords":[仅新增部分], "tracks":[...]}，轨道 name 与现有轨道一致则合并，音符起始拍使用绝对拍数。`;
    else if (mode === 'analyze') content = `【音乐理解】以下是 Harmonia 对一首上传曲目的自动识别结果：\n${extra.summary}\n\n${userText || '请用专业但易懂的语言解读这首曲子：风格流派、情绪、曲式、和声特点、可能的配器与创作技巧；然后基于它的调性、速度与和弦进行，用内置乐器重新编配一个 16 小节的致敬版本（输出 JSON）。'}`;
    else content = `${userText}${project ? '\n\n（参考：当前工程 JSON）\n' + cur : ''}`;
    msgs.push({ role: 'user', content });
    return msgs;
  }

  // ---------------------------------------------------------------- JSON 提取与修复
  function extractJSON(text) {
    if (!text) return null;
    let s = null;
    const fence = text.match(/```(?:json|JSON)?\s*([\s\S]*?)(```|$)/);
    if (fence && fence[1].includes('{')) s = fence[1];
    else { const i = text.indexOf('{'); if (i >= 0) s = text.slice(i); }
    if (!s) return null;
    s = s.slice(s.indexOf('{'));
    const tryParse = x => { try { return JSON.parse(x); } catch (_) { return undefined; } };
    let r = tryParse(s.slice(0, s.lastIndexOf('}') + 1));
    if (r !== undefined) return r;
    return tryParse(repairJSON(s));
  }
  function repairJSON(s) {
    s = s.replace(/\/\/[^\n"]*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/,\s*([}\]])/g, '$1');
    // 截断修复：逐字符扫描，记录最后一个「完整值」的位置，补全括号
    const stack = [];
    let inStr = false, esc = false, lastSafe = -1, safeStack = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
      else if (c === '}' || c === ']') { stack.pop(); lastSafe = i; safeStack = stack.slice(); if (!stack.length) return s.slice(0, i + 1); }
      else if (c === ',') { lastSafe = i - 1; safeStack = stack.slice(); }
    }
    if (lastSafe < 0) return s;
    let out = s.slice(0, lastSafe + 1).replace(/,\s*$/, '');
    out = out.replace(/[,:]\s*$/, '').replace(/,\s*"[^"]*"\s*$/, '');
    return out + safeStack.reverse().join('');
  }

  // ---------------------------------------------------------------- 规范化
  let uid = Date.now() % 100000;
  const newId = () => 't' + (uid++).toString(36);
  const PALETTE = ['#0A84FF', '#FF375F', '#30D158', '#FF9F0A', '#BF5AF2', '#64D2FF', '#FFD60A', '#FF453A', '#5E5CE6', '#00C7BE', '#AC8E68', '#FF6482'];
  function parseNote(n, isDrum) {
    let pitch, start, dur, vel;
    if (Array.isArray(n)) [pitch, start, dur, vel] = n;
    else if (n && typeof n === 'object') { pitch = n.pitch ?? n.note ?? n.p ?? n.n; start = n.start ?? n.time ?? n.s ?? n.t; dur = n.dur ?? n.duration ?? n.d ?? n.len ?? n.length; vel = n.vel ?? n.velocity ?? n.v; }
    else return null;
    let midi = null;
    if (isDrum && typeof pitch === 'string' && T.DRUM_BY_KEY[pitch.toLowerCase()]) midi = T.DRUM_BY_KEY[pitch.toLowerCase()].midi;
    if (midi == null) midi = T.noteToMidi(pitch);
    start = +start; dur = +(dur ?? 1); vel = vel == null ? 0.8 : +vel;
    if (vel > 1.5) vel = vel / 127;
    if (midi == null || !isFinite(start) || !isFinite(dur) || start < 0 || dur <= 0 || midi < 0 || midi > 127) return null;
    return { pitch: midi, start: +start.toFixed(4), dur: +Math.max(0.05, dur).toFixed(4), vel: Math.max(0.05, Math.min(1, isFinite(vel) ? vel : 0.8)) };
  }
  /** 把 AI 返回（或任意来源）的 JSON 规范化为工程中的轨道 */
  function normalizeTracks(json, ctx) {
    const key = T.normalizeKey(ctx.key), scale = T.SCALES[ctx.scale] ? ctx.scale : 'major';
    const bpb = (ctx.timeSig || [4, 4])[0];
    const globalChords = T.normalizeChordList(json.chords || ctx.chords || [], bpb);
    const out = [];
    (json.tracks || []).forEach((t, i) => {
      if (!t) return;
      const instrument = I.resolve(t.instrument || t.inst || t.program);
      const isDrum = !!I.BY_ID[instrument].drum;
      let notes = (t.notes || []).map(n => parseNote(n, isDrum)).filter(Boolean);
      const harmSecs = !isDrum && Array.isArray(t.sections) ? t.sections.filter(x => x && typeof x.style === 'string' && Array.isArray(x.bars) && x.bars.length >= 2) : [];
      const octC = o => (o != null && isFinite(+o) ? (+o + 1) * 12 : undefined);
      if (!isDrum && (t.style || harmSecs.length)) {
        const list = t.chords === 'global' || !t.chords ? globalChords : T.normalizeChordList(t.chords, bpb);
        const opts = { key, scale, beatsPerBar: bpb, velocity: clampNum(t.velocity, 0.05, 1, 0.65), center: octC(t.octave), voicing: t.voicing, state: {} };
        if (harmSecs.length) {
          harmSecs.forEach(x => {
            const a = (+x.bars[0] || 0) * bpb, b = (+x.bars[1] || 0) * bpb;
            if (b <= a) return;
            notes = notes.concat(T.expandChords(T.clipChords(list, a, b), x.style, Object.assign({}, opts, {
              velocity: clampNum(x.velocity, 0.05, 1, opts.velocity), center: x.octave != null ? octC(x.octave) : opts.center, voicing: x.voicing || opts.voicing
            })));
          });
        } else notes = notes.concat(T.expandChords(list, t.style, opts));
      }
      if (isDrum) {
        const secs = Array.isArray(t.sections) ? t.sections : [];
        if (t.drumPattern || t.pattern) secs.push({ bars: t.patternBars || [0, ctx.bars || 16], pattern: t.drumPattern || t.pattern });
        secs.forEach(sec => {
          const [a, b] = Array.isArray(sec.bars) ? sec.bars : [0, ctx.bars || 16];
          notes = notes.concat(T.expandDrumPattern(sec.pattern || {}, +a || 0, +b || (ctx.bars || 16), bpb, { swing: +sec.swing || +t.swing || 0 }));
        });
      }
      if (!isDrum) {
        const [lo, hi] = I.BY_ID[instrument].range;
        notes.forEach(n => { while (n.pitch < lo - 12) n.pitch += 12; while (n.pitch > hi + 12) n.pitch -= 12; });
      }
      notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      out.push({
        id: newId(), name: t.name || I.BY_ID[instrument].name, instrument,
        volume: clampNum(t.volume, 0, 1, 0.8), pan: clampNum(t.pan, -1, 1, 0), reverb: clampNum(t.reverb, 0, 1, isDrum ? 0.05 : 0.28), delay: clampNum(t.delay, 0, 1, 0),
        role: typeof t.role === 'string' ? t.role.toLowerCase().slice(0, 12) : null,
        style: typeof t.style === 'string' ? t.style : (harmSecs[0] ? harmSecs[0].style : null),
        _auto: { pan: t.pan == null, reverb: t.reverb == null, delay: t.delay == null },
        mute: false, solo: false, color: t.color || PALETTE[(ctx.colorOffset || 0) + i % PALETTE.length] || PALETTE[i % PALETTE.length], notes
      });
    });
    return { tracks: out, chords: globalChords };
  }
  const clampNum = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };

  function normalizeSections(list, bars) {
    if (!Array.isArray(list)) return [];
    const out = list.filter(x => x && Array.isArray(x.bars) && x.bars.length >= 2)
      .map(x => ({ name: String(x.name || '').slice(0, 12), bars: [Math.max(0, Math.round(+x.bars[0] || 0)), Math.round(+x.bars[1] || 0)], energy: isFinite(+x.energy) && x.energy !== null && x.energy !== '' ? Math.max(1, Math.min(5, Math.round(+x.energy))) : null }))
      .filter(x => x.bars[1] > x.bars[0] && (!bars || x.bars[0] < bars))
      .sort((a, b) => a.bars[0] - b.bars[0]);
    return out.slice(0, 64);
  }
  function compositionToProject(json, base = {}) {
    const timeSig = Array.isArray(json.timeSig) && json.timeSig.length === 2 ? json.timeSig.map(Number) : (base.timeSig || [4, 4]);
    const ctx = { key: json.key || base.key || 'C', scale: json.scale || base.scale || 'major', timeSig, bars: +json.bars || base.bars || 16 };
    const { tracks, chords } = normalizeTracks(json, ctx);
    const bpb = timeSig[0];
    const maxEnd = Math.max(0, ...tracks.flatMap(t => t.notes.map(n => n.start + n.dur)));
    const bars = Math.max(+json.bars || 0, Math.ceil(maxEnd / bpb), 4);
    return {
      title: json.title || base.title || '未命名作品', bpm: clampNum(json.bpm, 30, 260, base.bpm || 100), key: T.normalizeKey(ctx.key),
      scale: T.SCALES[ctx.scale] ? ctx.scale : 'major', timeSig, bars, chords, tracks,
      sections: Array.isArray(json.sections) ? normalizeSections(json.sections, bars) : (base.sections || [])
    };
  }

  // ---------------------------------------------------------------- 调用
  let reqSeq = 0;
  let currentId = null;
  /** onDelta(text) 接收正文，onThink(text) 接收思考过程；opts.noThinking 时不发送思考参数 */
  async function chat(settings, messages, onDelta, onThink, opts = {}) {
    if (!settings.baseURL || !settings.model) throw new Error('请先在「设置」中配置 AI 服务（接口地址与模型）');
    const id = 'r' + (++reqSeq) + '_' + Date.now();
    currentId = id;
    const tr = opts.noThinking ? { extra: null, temperature: settings.temperature ?? 0.85 } : thinkingRequest(settings);
    const offs = [
      global.native.onAiChunk((rid, text) => { if (rid === id) onDelta && onDelta(text); }),
      global.native.onAiThink ? global.native.onAiThink((rid, text) => { if (rid === id) onThink && onThink(text); }) : () => {},
      global.native.onAiReset ? global.native.onAiReset(rid => { if (rid === id) opts.onReset && opts.onReset(); }) : () => {}
    ];
    try {
      const res = await global.native.aiChat({
        id, baseURL: settings.baseURL, apiKey: settings.apiKey, model: settings.model, messages,
        temperature: opts.temperature ?? tr.temperature, temperatureFallback: settings.temperature ?? 0.85,
        maxTokens: opts.maxTokens || settings.maxTokens || 8192, extra: tr.extra
      });
      res.id = id;
      res.thinkStyle = tr.style;
      return res;
    } finally { offs.forEach(f => f()); if (currentId === id) currentId = null; }
  }
  function abort() { if (currentId) global.native.aiAbort(currentId); }
  const busy = () => !!currentId;

  global.AI = { PROVIDERS, systemPrompt, buildMessages, extractJSON, repairJSON, normalizeTracks, compositionToProject, projectToCompact, normalizeSections, chat, abort, busy, PALETTE, newId, THINK_STYLES, detectThinkStyle, thinkingRequest, splitThink };
})(window);
