<div align="center">

<img src="build/icon.png" width="96" alt="Harmonia 图标" />

# Harmonia · AI 音乐写谱创作工作室

**用一句话描述你想要的音乐，AI 用内置乐器写出完整的多轨编曲；也能识别上传的曲子，让 AI 读懂音乐。**

简体中文 | [English](README.en.md)

[![CI](https://github.com/Chen-hash30/harmonia/actions/workflows/ci.yml/badge.svg)](https://github.com/Chen-hash30/harmonia/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0A84FF)
![Electron](https://img.shields.io/badge/Electron-33-47848F)

</div>

<p align="center">
  <img src="docs/images/studio.png" width="100%" alt="Harmonia 主界面：多轨编曲、钢琴卷帘与 AI 面板" />
</p>

## 目录

- [功能](#功能)
- [界面预览](#界面预览)
- [下载安装](#下载安装)
- [从源码运行](#从源码运行)
- [配置 AI](#配置-ai)
- [快捷键](#快捷键)
- [常见问题](#常见问题)
- [数据与隐私](#数据与隐私)
- [项目结构](#项目结构)
- [已知局限](#已知局限)
- [参与贡献](#参与贡献)
- [作者](#作者)
- [致谢与许可证](#致谢与许可证)

## 功能

### AI 作曲

| 模式 | 说明 |
|---|---|
| 新建创作 | 根据创作思路生成整首多轨作品，存为新作品 |
| 修改 | 把当前作品交给 AI，按要求改写（例如「副歌更有高潮」「改成小调」） |
| 加声部 | 在现有和声与节奏上加入新声部（对位、贝斯、鼓、铺底等） |
| 续写 | 从当前结尾往后续写若干小节 |
| 对话 | 讨论乐理、分析和声、给出改编建议 |

- **兼容所有 OpenAI 格式的接口**：内置 DeepSeek、通义千问、Kimi、智谱 GLM、豆包、OpenAI、OpenRouter、Ollama 本地模型的预设，也可以填写任意自定义接口。
- **实时写谱**：AI 一边输出，音符一边飞入编曲轨道和钢琴卷帘，画面自动跟随正在写入的位置。
- **思考模式**：输入框旁一键开关。不同服务商开关思考的参数不同，软件会自动识别；模型不接受参数时会自动去掉参数重试。
- **作曲方法写进了提示词**：AI 会先规划曲式和每段能量，再写动机明确、长短有致、副歌有高潮的旋律，并使用更丰富的和声与配器层次。
- **编曲增强**：AI 写完后自动补齐缺少的低音与铺底，加入力度起伏、鼓过门和声场布局；「丰满」档还会给副歌加旋律八度叠加和琶音层。**不会改动 AI 写的旋律。**
- **离线作曲**：不联网也能用内置乐理算法生成 7 种风格（流行、抒情钢琴、中国风、Lo-fi、史诗影视、电子舞曲、爵士）。
- **对话历史**：可以新建对话、搜索和回到以前的对话；生成过的乐谱可以重新应用。

### 编辑与写谱

- 多轨编曲总览、钢琴卷帘：画笔 / 选择、拖动、改时值、框选、复制粘贴、重复、移调、量化、吸附调式、人性化、力度编辑。
- **简谱**自动排版：减时线、增时线、附点、高低音点、升降号、连音线、和弦标记，可导出 PNG。
- **和弦织体**：柱式、八分律动、流行钢琴、琶音、宽琶音、分解和弦、指弹、扫弦、反拍、抒情钢琴、多种低音型；支持罗马数字（I V vi IV）。伴奏按**声部进行**自动选择最平滑的和弦排列。
- 循环区、节拍器、撤销 / 重做（150 步）。
- 电脑键盘（A–K）和 **MIDI 键盘**实时演奏与录制。
- **项目库**：作品修改后约 1 秒自动保存到本机，可搜索、排序、重命名、复制、删除（进回收站）。

### 音色

- **29 种内置乐器**，用 Web Audio 实时合成（减法合成、FM 合成、Karplus-Strong 物理建模），包括键盘、弦乐、吉他贝斯、管乐、打击乐、合成器和古筝、琵琶、二胡、竹笛等民族乐器。每种乐器都能试听七个音（Do Re Mi Fa Sol La Si）并导出 WAV 七音采样包。
- **真实录音采样**，按需下载，每种乐器可单独切换：

  | 音源 | 乐器 | 大小 |
  |---|---|---|
  | Salamander Grand Piano | 三角钢琴 | 约 3.4 MB |
  | VSCO 2 Community Edition | 弦乐组、小提琴、大提琴、竖琴、长笛、单簧管、铜管、马林巴、钟琴 | 每种 6–42 MB |
  | FluidR3_GM | 电钢琴、风琴、吉他、贝斯、萨克斯、合成器、合唱等 | 每种约 0.3–0.7 MB |
  | 原声鼓组（4 套） | 爵士·近距（默认）、流行·Pearl、摇滚·Ludwig、爵士·房间 | 5–34 MB |

  鼓组有多力度层、轮换采样，开镲会被闭镲正确切断。

- 播放与导出带混响、随速度同步的乒乓延迟、母带均衡与压缩，以及细微的**人性化演奏**（时值与力度变化）。

### 音乐识别

上传 MP3 / WAV / FLAC / OGG / M4A 或 MIDI 文件，识别：

- **速度与拍号**（起音检测 + 自相关）
- **调性**（色度特征 + Krumhansl-Kessler 调性轮廓，自动校正调音偏差）
- **和弦进行**（逐拍模板匹配，结合低音与调内权重）
- **主旋律 / 低音**（谐波显著性与 McLeod 基频检测）
- **鼓点**（底鼓、军鼓、镲片分频段检测）
- **乐器特征**（基于声学特征的估计）

结果可以一键导入为可编辑作品，或交给 AI 分析后重新编曲。

### 导出

WAV 混音、分轨 WAV、MIDI、简谱 PNG、工程文件 `.hmproj`。

## 界面预览

| 音乐识别 | 项目库 |
|---|---|
| ![音乐识别：速度、调性、和弦进行与乐器识别](docs/images/recognize.png) | ![项目库：作品自动保存、搜索与排序](docs/images/projects.png) |

| 音色库 | 设置 |
|---|---|
| ![音色库：29 种内置乐器与真实采样切换](docs/images/instruments.png) | ![设置：AI 服务、外观与快捷键](docs/images/settings.png) |

[▶ 观看功能演示视频](docs/videos/demo.mp4)（约 1 分 34 秒，在 GitHub 上点击即可播放）

## 下载安装

到 [Releases](https://github.com/Chen-hash30/harmonia/releases) 下载最新的 `Harmonia-Setup-<版本号>.exe`，双击安装。

- 系统要求：Windows 10 / 11（64 位）
- 安装包没有代码签名，首次运行时 Windows SmartScreen 可能提示「未知发布者」，点「更多信息 → 仍要运行」。

## 从源码运行

需要 [Node.js](https://nodejs.org/zh-cn) 18 或更高版本（推荐 20 / 22 LTS）和 Git。

```bash
git clone https://github.com/Chen-hash30/harmonia.git
cd harmonia
npm install
npm start
```

**国内网络**：下载 Electron 很慢时，先设置镜像再执行 `npm install`：

```bash
# PowerShell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
# macOS / Linux
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
```

**Windows 一键脚本**（已内置国内镜像）：

| 脚本 | 用途 |
|---|---|
| `run.bat` | 开发运行，窗口里显示运行日志 |
| `run-safe.bat` | 安全模式运行（关闭显卡硬件加速） |
| `build.bat` | 打包成 `dist\Harmonia-Setup-<版本号>.exe` |

**其他命令**：

| 命令 | 用途 |
|---|---|
| `npm test` | 语法检查与核心逻辑测试（只用 Node.js 内置模块，不需要先安装依赖） |
| `npm run dist` | 打包 Windows 安装包 |
| `npm run dist:dir` | 只生成免安装目录 `dist/win-unpacked` |

开发时按 **F12** 打开开发者工具。

> macOS / Linux 上 `npm start` 应该可以运行，但没有经过测试，打包配置目前只包含 Windows。欢迎提交适配。

## 配置 AI

1. 打开「设置 → AI 服务」，选择服务商（会自动填入接口地址和推荐模型）。
2. 填写 API Key，点「测试连接」，成功后点「保存」。
3. 回到 AI 面板，描述你想要的音乐。

**API Key 用系统级加密**（Electron `safeStorage`）保存在本机，不会上传到任何地方。

让作品更好的建议：

- 用能力更强的模型，并打开「思考」。
- 描述得具体一些，例如：「温暖的流行抒情，前奏-主歌-副歌-尾奏，32 小节，副歌有明显高潮，钢琴主奏加弦乐」。
- 模型支持的话，把「最大输出 Tokens」调到 16000 左右，避免乐谱写到一半被截断。
- 生成后用「修改」模式继续打磨，例如「加一条对位副旋律」「副歌加厚」。

## 快捷键

| 按键 | 功能 | 按键 | 功能 |
|---|---|---|---|
| Space | 播放 / 暂停 | Ctrl+Z / Ctrl+Y | 撤销 / 重做 |
| B / V | 画笔 / 选择工具 | Delete | 删除所选 |
| Ctrl+C / V / X / D | 复制 / 粘贴 / 剪切 / 重复 | ↑ ↓（+Shift） | 移调半音（八度） |
| ← → | 按网格移动 | Q | 量化 |
| L / M / R | 循环 / 节拍器 / 录制 | A–K，Z / X | 键盘弹奏，切换八度 |
| Ctrl+滚轮 | 横向缩放 | Alt+滚轮 | 纵向缩放 |
| 双击音符 / 右键拖动 | 删除音符 | Alt+拖动 | 复制音符 |
| Ctrl+S / Ctrl+O | 保存 / 打开 | Ctrl+Enter | 发送给 AI |

## 常见问题

<details>
<summary><b>启动后马上闪退</b></summary>

1. 打开任务管理器，结束所有 `Harmonia` 进程后重试。软件只允许同时运行一个，残留的后台进程会让新窗口立即退出。
2. 用 `run-safe.bat`（或 `npm start -- --safe-mode`）以安全模式启动，关闭显卡硬件加速。
3. 查看日志 `%APPDATA%\Harmonia\harmonia.log`，提 Issue 时附上最后几十行。
</details>

<details>
<summary><b>真实采样下载失败</b></summary>

在「设置 → 真实采样音色」更换下载源（jsDelivr 各节点、GitHub，或自定义代理前缀）。某个下载源失败时，软件会自动依次尝试其他下载源。下载会走系统代理。
</details>

<details>
<summary><b>AI 回答了，但没有生成乐谱 / 乐谱写到一半</b></summary>

- 把「最大输出 Tokens」调大（思考内容也会占用输出长度）。
- 换一个能力更强的模型。
- 软件会自动修复被截断的 JSON，但被截掉的部分无法恢复。
</details>

<details>
<summary><b>打包失败</b></summary>

- 提示 `Cannot create symbolic link`：右键 `build.bat` 选「以管理员身份运行」，或在 Windows 设置里开启「开发人员模式」。
- 写入 exe 图标被拦截：脚本会自动改用兼容模式重新打包；仍然失败时，暂时关闭杀毒软件的实时防护。
- 脚本会把工程复制到纯英文路径下打包，避免中文路径导致的问题。
</details>

<details>
<summary><b>作品和采样存在哪里</b></summary>

默认在 `%APPDATA%\Harmonia`，可以在「设置 → 数据存储位置」改到其他盘，并选择是否把现有数据一起移过去。详见[数据与隐私](#数据与隐私)。
</details>

## 数据与隐私

Harmonia **没有任何统计或遥测**。它只在以下情况联网：

| 连接 | 什么时候 | 发送的内容 |
|---|---|---|
| 你配置的 AI 接口 | 你在 AI 面板发送请求时 | 你的描述、当前作品的乐谱数据（修改 / 加声部 / 续写时），或识别结果摘要 |
| jsDelivr / GitHub | 第一次使用某个真实采样音源时 | 只下载公开的采样文件 |

本机数据位置：

| 内容 | 位置 |
|---|---|
| 设置、API Key（加密）、运行日志 | `%APPDATA%\Harmonia` |
| 作品库、对话记录、采样缓存 | 默认 `%APPDATA%\Harmonia`，可在设置中更改 |

## 项目结构

```
harmonia/
├── main.js              Electron 主进程：窗口、文件、AI 流式请求、采样下载、项目库、日志
├── preload.js           主进程与界面之间的安全桥接
├── package.json         依赖与打包配置（electron-builder，NSIS 安装包）
├── build.bat / build.ps1  Windows 一键打包
├── run.bat / run-safe.bat 开发运行 / 安全模式运行
├── scripts/test.js      自动测试
├── build/               应用图标
├── docs/                架构说明、文件格式、截图与演示视频
└── src/
    ├── index.html       界面结构
    ├── styles.css       样式（深色 / 浅色主题）
    └── js/
        ├── theory.js      乐理：音阶、和弦、声部进行、伴奏织体、鼓型、离线作曲、简谱换算
        ├── instruments.js 29 种乐器的合成引擎
        ├── samples.js     真实采样：音源目录、按需下载、解码、变调播放、原声鼓组
        ├── engine.js      音频引擎：调度、混响、延迟、母带、人性化、离线渲染、WAV 编码
        ├── analyzer.js    音乐识别
        ├── ai.js          AI 作曲协议：提示词、思考参数、JSON 修复、乐谱转工程
        ├── enhance.js     编曲增强
        ├── livewrite.js   实时写谱：流式解析与飞入动画
        ├── midi.js        MIDI 导入导出
        ├── pianoroll.js   钢琴卷帘
        ├── arrange.js     编曲总览
        ├── score.js       简谱排版
        ├── boot-guard.js  启动保护（脚本缺失时显示原因）
        └── app.js         应用主控制器
```

模块之间的关系、工程文件格式和 AI 乐谱协议见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 已知局限

- 界面目前只有中文。欢迎贡献多语言支持。
- 只在 Windows 上测试和打包过。
- 内置乐器是程序合成的，没有真实采样那么细腻；808 电子鼓、二胡、拨弦合成目前只有合成音色。
- 古筝、琵琶、竹笛没有找到合适授权的真实采样，可切换到 FluidR3 的日本筝、三味线、尺八作为近似。
- 乐器识别是基于声学特征的估计；旋律提取对主旋律突出的曲子效果最好。导入 MIDI 可以得到完全准确的音符。
- AI 作曲质量很依赖所用的模型。

## 参与贡献

欢迎提交 Issue 和 Pull Request。开始之前请阅读 [贡献指南](CONTRIBUTING.md) 和 [行为准则](CODE_OF_CONDUCT.md)。安全问题请按 [安全策略](SECURITY.md) 私下报告。

更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 作者

**橙子陈**（[@Chen-hash30](https://github.com/Chen-hash30)）

## 致谢与许可证

- **代码**：[MIT License](LICENSE)。
- **采样**：仓库里**不包含**任何采样文件，软件运行时从各采样库的公开仓库下载，各自的作者与授权（CC0、CC BY 3.0、CC BY-SA 3.0）见 [CREDITS.md](CREDITS.md)。公开发布使用了 CC BY / CC BY-SA 采样的作品时，请注明采样来源。
- 感谢所有采样库作者，以及 [Electron](https://www.electronjs.org/)、[electron-builder](https://www.electron.build/)。
