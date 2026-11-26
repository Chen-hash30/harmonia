# 架构说明

简体中文 | [English](ARCHITECTURE.en.md)

这份文档写给想阅读或修改 Harmonia 代码的开发者：模块怎么分工、数据怎么流动、文件格式是什么样的，以及常见的扩展该从哪里下手。

## 总览

Harmonia 是一个 Electron 应用，分成两个进程：

- **主进程**（`main.js`）：窗口、文件读写、AI 网络请求、采样下载与缓存、项目库、日志。
- **界面进程**（`src/`）：全部界面、音频合成与播放、乐理、音乐识别。

界面代码**没有构建步骤，也不依赖任何框架**。`src/index.html` 按顺序加载 `src/js/` 下的脚本，每个脚本都是一个立即执行函数，只向 `window` 暴露一个全局对象。两个进程之间只通过 `preload.js` 暴露的 `window.native` 通信（开启了 `contextIsolation`，界面进程不能直接使用 Node.js）。

## 界面模块

按 `index.html` 中的加载顺序：

| 文件 | 全局对象 | 职责 | 依赖 |
|---|---|---|---|
| `boot-guard.js` | — | 启动保护：脚本缺失或加载报错时显示原因 | — |
| `theory.js` | `Theory` | 音名、音阶、和弦解析（含罗马数字）、声部进行、伴奏织体、鼓型展开、离线作曲、简谱换算 | — |
| `instruments.js` | `Instruments` | 29 种乐器的定义与合成（减法、FM、Karplus-Strong）、合成鼓组；有真实采样时交给 `Samples` 播放 | `Theory` |
| `samples.js` | `Samples` | 真实采样音源目录、按需下载、解码预处理、变调与循环播放、原声鼓组（力度层、轮换、多话筒、踩镲闭合） | `Instruments`、`window.native` |
| `engine.js` | `AudioEngine`、`encodeWAV` | 音频引擎：前瞻调度、循环、节拍器、总线（混响、延迟、均衡、压缩、限幅）、人性化、离线渲染、WAV 编码 | `Instruments` |
| `midi.js` | `MidiIO` | 标准 MIDI 文件（Type 1）导入导出 | `Instruments` |
| `analyzer.js` | `Analyzer` | 音乐识别：速度、拍号、调性、和弦、旋律、低音、鼓点、乐器特征 | `Theory` |
| `ai.js` | `AI` | 服务商预设、思考模式参数、作曲提示词、乐谱 JSON 提取与修复、乐谱转工程 | `Theory`、`Instruments`、`window.native` |
| `enhance.js` | `Enhance` | 编曲增强：补齐声部、力度起伏、鼓过门、声场布局 | `Theory`、`Instruments`、`AI` |
| `livewrite.js` | `LiveFX` | 实时写谱：把流式返回的半截 JSON 解析成预览工程，安排音符飞入的时间 | `Theory`、`AI` |
| `pianoroll.js` | `PianoRoll` | 钢琴卷帘（Canvas） | `Theory`、`Instruments`、`LiveFX` |
| `arrange.js` | `Arrange` | 编曲总览（Canvas） | `Instruments`、`LiveFX` |
| `score.js` | `ScoreView` | 简谱排版（Canvas） | `Theory`、`Instruments` |
| `app.js` | `App` | 应用主控制器：状态、撤销重做、各页面、AI 对话、项目库、设置 | 以上全部 |

`theory.js`、`instruments.js`、`samples.js`、`ai.js`、`midi.js`、`enhance.js`、`livewrite.js` 不依赖 DOM，`scripts/test.js` 在 Node.js 里直接加载它们做单元测试。

## 主进程与 IPC

| 通道 | 作用 |
|---|---|
| `settings:get` / `settings:set` | 读写设置；API Key 用 `safeStorage` 加密后存储 |
| `theme:set` | 切换深色 / 浅色，同步窗口按钮颜色 |
| `app:launch-file` | 读取双击 `.hmproj` 启动时带的文件 |
| `file:save` / `file:save-many` / `file:open` / `file:read-path` | 保存与打开文件（导出、分轨导出、导入） |
| `shell:open` / `shell:show` | 用浏览器打开链接、在资源管理器中显示文件 |
| `ai:chat` / `ai:abort` | 发起或中止 AI 请求。流式结果通过事件 `ai:chunk`（正文）、`ai:think`（思考过程）推送；思考参数被拒绝而去掉参数重试时发送 `ai:reset` |
| `samples:ensure` / `samples:status` / `samples:read` | 下载（4 路并发、多个下载源依次尝试）、检查、读取采样缓存；进度通过事件 `samples:progress` 推送 |
| `samples:cache-info` / `samples:clear` / `samples:open-dir` | 采样缓存信息、清除、打开文件夹 |
| `lib:list` / `lib:save` / `lib:load` / `lib:delete` / `lib:open-dir` | 项目库与对话记录的增删查；`lib:save-sync`（`ipcMain.on`）用于关闭窗口前同步保存 |
| `storage:get` / `storage:choose` / `storage:set` / `storage:open` | 查看、选择、更改（可移动现有数据）数据存储位置 |
| `log:error` / `log:info` / `app:log-path` / `app:clear-safe` | 写日志、取得日志路径、清除安全模式标记 |

主进程还负责：

- **单实例**：再次启动时把已有窗口调到前台。
- **错误日志**：未捕获的异常、界面进程退出、页面加载失败、界面里的报错都会写进 `harmonia.log`。
- **安全模式**：带 `--safe-mode` 启动，或上次显卡进程崩溃过，就关闭硬件加速。

## 主要数据流

**AI 作曲**

1. `app.js` 的 `sendAI` 调用 `AI.buildMessages`，生成系统提示词，并附上当前作品的精简乐谱（修改、加声部、续写时）。
2. `AI.chat` 通过 `native.aiChat` 让主进程发起流式请求，按 `AI.thinkingRequest` 附上思考参数。
3. 正文与思考过程通过事件实时推回界面。约每 110 毫秒，`LiveFX.buildPreview` 把已收到的半截 JSON 解析成预览工程，`LiveFX.schedule` 安排新音符飞入，钢琴卷帘和编曲总览据此绘制动画。
4. 回答结束后，`AI.extractJSON` 提取并修复 JSON，`AI.compositionToProject` 转成工程，`Enhance.apply` 做编曲增强，`loadProject` 载入，并自动保存到项目库。

**播放**

`AudioEngine` 每 25 毫秒调度一次，提前 0.18 秒排好音符，调用 `Instruments.play`。有已载入的真实采样时由 `Samples.play` / `Samples.playDrum` 播放，否则使用合成音色。离线导出走同一套逻辑（`renderProject`），因此导出与试听一致。

**真实采样**

`Samples.load` 通过 `native.samplesEnsure` 让主进程下载缺少的文件到缓存目录，然后用 `native.samplesRead` 读回、`decodeAudioData` 解码，再做预处理：去掉开头静音、统一响度、计算循环点。原声鼓组按「鼓件 → 力度层 → 轮换 → 话筒」整理，同一下击打的多个话筒用同一个起点播放，保证相位一致。

**音乐识别**

`Analyzer.analyze` 先用 `OfflineAudioContext` 解码、重采样并滤波，再在界面进程里完成频谱分析、节拍与调性检测、和弦匹配、旋律与低音提取。分析会分段让出主线程，界面不会卡死。

## 存储布局

```
%APPDATA%\Harmonia\              Electron 的 userData 目录
├── settings.json                设置（API Key 已加密）
├── storage.json                 自定义数据存储位置
├── harmonia.log                 运行日志（超过 2 MB 时轮换）
└── gpu-crashed.flag             显卡进程崩溃过的标记（存在时以安全模式启动）

<数据存储位置>\                  默认同上，可在设置中更改
├── library\
│   ├── projects\<id>.json       作品，外加 index.json 索引
│   └── chats\<id>.json          AI 对话记录，外加 index.json 索引
└── samples\                     采样缓存，按音源分目录（vsco、salamander、fluid、vd、avl）
```

项目库和采样缓存都先写到临时文件再改名，避免写到一半断电导致文件损坏。`index.json` 丢失或损坏时会自动重建。

## 工程文件格式（`.hmproj`）

`.hmproj` 是 UTF-8 编码的 JSON。项目库里的作品文件结构相同。**时间单位一律是拍**：在 x/4 拍里，一拍是一个四分音符；第 n 小节（从 0 开始）的第一拍 = n × 每小节拍数。

```json
{
  "app": "Harmonia",
  "version": 1,
  "project": {
    "id": "p…",
    "title": "晨光",
    "bpm": 92,
    "key": "C",
    "scale": "major",
    "timeSig": [4, 4],
    "bars": 24,
    "chords": [{ "start": 0, "dur": 4, "chord": "Cmaj7" }],
    "sections": [{ "name": "主歌", "bars": [0, 8], "energy": 2 }],
    "tracks": [
      {
        "id": "t…", "name": "主旋律", "instrument": "piano",
        "volume": 0.85, "pan": 0, "reverb": 0.3, "delay": 0.1,
        "role": "melody", "style": null, "mute": false, "solo": false, "color": "#0A84FF",
        "notes": [{ "pitch": 76, "start": 0, "dur": 1.5, "vel": 0.72 }]
      }
    ]
  }
}
```

| 字段 | 说明 |
|---|---|
| `bpm` | 30–260 |
| `key` | `C` `C#` `D` `D#` `E` `F` `F#` `G` `G#` `A` `A#` `B` |
| `scale` | `major` `minor` `harmonicMinor` `melodicMinor` `dorian` `phrygian` `lydian` `mixolydian` `pentatonic` `minorPentatonic` `blues` `chineseYu` |
| `timeSig` | `[2–5, 4]` |
| `bars` | 1–512 |
| `chords[].chord` | 和弦名（`Am7`、`F#m7b5`、`G/B` 等） |
| `sections[].energy` | 1–5，可省略 |
| `tracks[].instrument` | 乐器 id，见 `instruments.js` 的 `LIST` |
| `tracks[].role` | `melody` `counter` `harmony` `arp` `bass` `drums` `double` 或 `null` |
| `notes[].pitch` | MIDI 音高 0–127（中央 C = 60）。鼓轨使用 GM 鼓音符（底鼓 36、军鼓 38、闭镲 42…） |
| `notes[].vel` | 力度 0.05–1 |

读取时会校验并修正所有字段（`app.js` 中的 `ensure`），缺失或超出范围的值会用默认值代替。

## AI 乐谱协议

AI 返回的是一种比工程文件更紧凑、更适合语言模型书写的 JSON，完整规则写在 `ai.js` 的 `systemPrompt()` 里。要点：

```json
{
  "title": "曲名", "bpm": 92, "key": "A", "scale": "minor", "timeSig": [4, 4], "bars": 24,
  "sections": [{ "name": "副歌", "bars": [12, 20], "energy": 4 }],
  "chords": [{ "bar": 0, "chord": "Am", "beats": 4 }, { "bar": 1, "beat": 2, "chord": "G", "beats": 2 }],
  "tracks": [
    { "name": "主旋律", "role": "melody", "instrument": "piano", "notes": [["E5", 16, 1.5, 0.7]] },
    { "name": "钢琴伴奏", "role": "harmony", "instrument": "piano", "chords": "global",
      "sections": [{ "bars": [0, 12], "style": "broken", "velocity": 0.5 }, { "bars": [12, 24], "style": "pianoPop" }] },
    { "name": "弦乐", "instrument": "strings", "style": "pad", "voicing": "open", "chords": "global" },
    { "name": "鼓组", "role": "drums", "instrument": "drums",
      "sections": [{ "bars": [4, 12], "pattern": { "kick": "x.......x.......", "hihat": "x.x.x.x.x.x.x.x." } }],
      "notes": [["crash", 48, 1, 0.9]] }
  ]
}
```

- **音符**：`[音名, 起始拍, 时值拍数, 力度]`。音名如 `C4`、`F#3`、`Bb5`；鼓轨的音名可以写鼓件名。
- **和弦**：可以用和弦名或罗马数字（`I` `vi` `V7` `bVII`），`bar` + `beat` 指定位置，`beats` 指定长度。
- **伴奏织体**（`style`）：`pad` `pulse8` `pianoPop` `arpeggio` `arpeggio16` `spreadArp` `broken` `fingerpick` `strum` `stab` `ballad` `bassline` `bass8` `octaveBass` `walking` `bassSustain`。`voicing` 可选 `close` `open` `spread`。
- **鼓型**：16 个字符代表一小节的十六分音符，`x` 正常、`X` 重音、`o` 轻击、`.` 休止。鼓件名：`kick` `rim` `snare` `clap` `hihat` `pedalhat` `openhat` `tomlow` `tommid` `tomhigh` `crash` `ride` `tambourine` `shaker`。

`AI.extractJSON` 能处理代码块、尾随逗号、注释，以及被截断的 JSON；`AI.compositionToProject` 把乐谱转换成工程。`LiveFX.buildPreview` 使用同一套规则，所以实时预览与最终结果完全一致。

## 扩展指南

### 新增一种乐器

1. 在 `instruments.js` 的 `LIST` 里加一项：`{ id, name, en, cat, color, range: [最低, 最高], desc, play(ctx, out, freq, time, dur, vel, midi) }`。`play` 必须返回声音结束的时间。
2. 在 `midi.js` 的 `GM_PROGRAM` 里加上对应的 GM 音色编号，导出 MIDI 时才会使用正确的音色。
3. 如果有合适的真实采样，在 `samples.js` 中配置（见下一节）。
4. AI 提示词会自动列出 `LIST` 里的所有乐器，不需要单独修改。

### 新增一个采样库

1. 采样必须放在**公开的 GitHub 仓库**里（软件通过 jsDelivr 或 GitHub 下载），授权必须允许再分发，例如 CC0、CC BY、CC BY-SA。
2. 在 `samples.js` 的 `LIBS` 中登记仓库，在 `fileList` 中生成要下载的文件列表（路径、实际发声的 MIDI 音高、大小、缓存路径），在 `sourcesFor` 中把它加为可选音源。
3. **实测每个采样的音高**，不要只看文件名，有的采样库文件名与实际音高差一个八度。
4. 在 `CREDITS.md` 和 `CREDITS.en.md`，以及设置页的「采样来源与授权」里写上作者与授权。

原声鼓组的配置在 `DRUM_KITS` 里：每个鼓件列出 `[路径, 力度层, 轮换序号, 字节数, 话筒]`，再用 `map` 把 GM 鼓音符对应到鼓件。

### 新增 AI 服务商或思考参数格式

- 服务商预设：在 `ai.js` 的 `PROVIDERS` 里加 `{ id, name, baseURL, model, think, link }`。
- 新的思考参数格式：在 `THINK_STYLES` 里登记，在 `thinkingRequest` 里生成请求参数；需要按网址或模型名自动识别时，修改 `detectThinkStyle`。

### 新增伴奏织体

在 `theory.js` 的 `expandChords` 里加一个 `case`，然后把名字加进 `ai.js` 的 `STYLES`，并在 `scripts/test.js` 的织体测试列表里加上它。

## 测试

```bash
npm test
```

`scripts/test.js` 只用 Node.js 内置模块：先对所有脚本做语法检查，再在隔离的上下文里加载不依赖 DOM 的模块，运行乐理、AI 协议、MIDI、实时写谱、编曲增强和采样配置的单元测试。界面与音频播放还没有自动化测试，修改后请手动运行 `npm start` 验证。
