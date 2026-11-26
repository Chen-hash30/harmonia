<div align="center">

<img src="build/icon.png" width="96" alt="Harmonia icon" />

# Harmonia · AI Music Composition Studio

**Describe the music you want in a sentence, and AI writes a complete multi-track arrangement with built-in instruments. It can also analyze an uploaded song so the AI understands the music.**

[简体中文](README.md) | English

[![CI](https://github.com/Chen-hash30/harmonia/actions/workflows/ci.yml/badge.svg)](https://github.com/Chen-hash30/harmonia/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0A84FF)
![Electron](https://img.shields.io/badge/Electron-33-47848F)

</div>

<p align="center">
  <img src="docs/images/studio.png" width="100%" alt="Harmonia main window: multi-track arrangement, piano roll and AI panel" />
</p>

> **Note:** the user interface is currently in Simplified Chinese only. Translations are very welcome; see [Contributing](#contributing).

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Download](#download)
- [Run from source](#run-from-source)
- [Set up AI](#set-up-ai)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [FAQ](#faq)
- [Data and privacy](#data-and-privacy)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [Author](#author)
- [Credits and license](#credits-and-license)

## Features

### AI composition

| Mode | What it does |
|---|---|
| New | Writes a complete multi-track piece from your description and saves it as a new project |
| Edit | Rewrites the current project as you ask (e.g. "make the chorus build to a climax", "change to minor") |
| Add part | Adds a new part over the existing harmony and rhythm (counter-melody, bass, drums, pads…) |
| Extend | Continues the piece from its current ending |
| Chat | Discusses music theory, analyzes harmony, suggests arrangements |

- **Works with any OpenAI-compatible API.** Presets for DeepSeek, Qwen (Alibaba Bailian), Kimi, Zhipu GLM, Doubao, OpenAI, OpenRouter and local Ollama, plus any custom endpoint.
- **Live writing:** while the AI streams its answer, notes fly into the arrangement and the piano roll, and the view follows the position being written.
- **Thinking mode:** one toggle next to the input box. Providers use different parameters to turn reasoning on and off; Harmonia detects which one to send, and retries without it if the model rejects it.
- **Composition craft built into the prompt:** the AI plans the form and the energy of each section first, then writes melodies with a clear motif, varied rhythm and a real climax, with richer harmony and layered orchestration.
- **Arrangement enhancer:** after the AI finishes, Harmonia fills in a missing bass or pad, adds dynamics, drum fills and stereo placement. The "Rich" level also doubles the chorus melody an octave apart and adds an arpeggio layer. **It never changes the melody the AI wrote.**
- **Offline composer:** without any network, a built-in rule-based composer writes 7 styles (pop, piano ballad, Chinese style, lo-fi, epic, EDM, jazz).
- **Chat history:** start new chats, search and reopen old ones, and re-apply scores they generated.

### Editing and notation

- Multi-track arrangement overview and a piano roll: draw / select, move, resize, box select, copy / paste, duplicate, transpose, quantize, snap to scale, humanize, velocity editing.
- **Jianpu** (numbered musical notation) engraved automatically, with beams, dots, octave dots, accidentals, ties and chord symbols; exportable as PNG.
- **Chord-based accompaniment:** block chords, eighth-note pulse, pop piano, arpeggios, wide arpeggios, Alberti bass, fingerpicking, strumming, off-beat stabs, ballad piano and several bass patterns, with Roman numeral input (I V vi IV). Chords are voiced with **voice leading** so the accompaniment moves smoothly.
- Loop range, metronome, undo / redo (150 steps).
- Play and record from the computer keyboard (A–K) or a **MIDI keyboard**.
- **Project library:** every change is saved locally within about a second; search, sort, rename, duplicate, delete (to the recycle bin).

### Sounds

- **29 built-in instruments** synthesized in real time with Web Audio (subtractive, FM, Karplus-Strong physical modeling): keyboards, strings, guitars and bass, winds, percussion, synths, and Chinese instruments (guzheng, pipa, erhu, dizi). Audition the seven scale notes (Do Re Mi Fa Sol La Si) of each one and export them as a WAV sample pack.
- **Real recorded samples**, downloaded on demand and switchable per instrument:

  | Source | Instruments | Size |
  |---|---|---|
  | Salamander Grand Piano | Grand piano | ~3.4 MB |
  | VSCO 2 Community Edition | Strings, violin, cello, harp, flute, clarinet, brass, marimba, glockenspiel | 6–42 MB each |
  | FluidR3_GM | Electric piano, organ, guitars, bass, sax, synths, choir and more | ~0.3–0.7 MB each |
  | Acoustic drum kits (4) | Jazz close-mic (default), Pop · Pearl, Rock · Ludwig, Jazz room | 5–34 MB |

  The drum kits use multiple velocity layers and round robins, and a closed hi-hat correctly chokes an open one.

- Playback and export go through reverb, a tempo-synced ping-pong delay, master EQ and compression, with subtle **humanized timing and velocity**.

### Music analysis

Upload MP3 / WAV / FLAC / OGG / M4A or MIDI and Harmonia detects:

- **Tempo and meter** (onset detection + autocorrelation)
- **Key** (chroma features + Krumhansl-Kessler key profiles, with tuning correction)
- **Chord progression** (beat-wise template matching weighted by bass and key)
- **Melody and bass** (harmonic salience and the McLeod pitch method)
- **Drum hits** (kick, snare and cymbals by frequency band)
- **Instrument characteristics** (estimated from acoustic features)

Import the result as an editable project, or hand it to the AI to analyze and re-arrange.

### Export

WAV mix, WAV stems, MIDI, jianpu PNG, and project files (`.hmproj`).

## Screenshots

| Music analysis | Project library |
|---|---|
| ![Music analysis: tempo, key, chords and instrument detection](docs/images/recognize.png) | ![Project library: autosave, search and sorting](docs/images/projects.png) |

| Sound library | Settings |
|---|---|
| ![Sound library: 29 built-in instruments and real samples](docs/images/instruments.png) | ![Settings: AI services, appearance and shortcuts](docs/images/settings.png) |

[▶ Watch the demo video](docs/videos/demo.mp4) (1 min 34 s; click to play on GitHub)

## Download

Download the latest `Harmonia-Setup-<version>.exe` from [Releases](https://github.com/Chen-hash30/harmonia/releases) and run it.

- Requirements: Windows 10 / 11 (64-bit)
- The installer is not code-signed, so Windows SmartScreen may warn about an unknown publisher on first run. Click "More info → Run anyway".

## Run from source

You need [Node.js](https://nodejs.org/) 18 or later (20 / 22 LTS recommended) and Git.

```bash
git clone https://github.com/Chen-hash30/harmonia.git
cd harmonia
npm install
npm start
```

**Windows helper scripts** (they use a mirror in mainland China to speed up downloads; you can remove those lines in `build.ps1`):

| Script | Purpose |
|---|---|
| `run.bat` | Run in development mode with a log window |
| `run-safe.bat` | Run in safe mode (hardware acceleration off) |
| `build.bat` | Build `dist\Harmonia-Setup-<version>.exe` |

**Other commands:**

| Command | Purpose |
|---|---|
| `npm test` | Syntax check and core logic tests (Node.js built-ins only, no install needed) |
| `npm run dist` | Build the Windows installer |
| `npm run dist:dir` | Build an unpacked app in `dist/win-unpacked` |

Press **F12** to open DevTools.

> `npm start` should work on macOS and Linux, but it has not been tested there, and packaging is currently configured for Windows only. Contributions are welcome.

## Set up AI

1. Open Settings (设置) → AI service (AI 服务) and pick a provider; the endpoint and a suggested model are filled in.
2. Enter your API key, click Test connection (测试连接), then Save (保存).
3. Go back to the AI panel and describe the music you want.

**Your API key is encrypted with the operating system's key store** (Electron `safeStorage`) and stays on your computer.

Tips for better results:

- Use a stronger model and turn on Thinking (思考).
- Be specific, e.g. "warm pop ballad, intro – verse – chorus – outro, 32 bars, a clear climax in the chorus, piano lead with strings". Prompts can be in English.
- If your model allows it, raise Max output tokens (最大输出 Tokens) to around 16000 so long scores are not cut off.
- Refine afterwards in Edit mode, e.g. "add a counter-melody", "make the chorus fuller".

## Keyboard shortcuts

| Key | Action | Key | Action |
|---|---|---|---|
| Space | Play / pause | Ctrl+Z / Ctrl+Y | Undo / redo |
| B / V | Draw / select tool | Delete | Delete selection |
| Ctrl+C / V / X / D | Copy / paste / cut / duplicate | ↑ ↓ (+Shift) | Transpose a semitone (an octave) |
| ← → | Nudge by grid | Q | Quantize |
| L / M / R | Loop / metronome / record | A–K, Z / X | Play notes, change octave |
| Ctrl+wheel | Zoom horizontally | Alt+wheel | Zoom vertically |
| Double-click / right-drag | Delete notes | Alt+drag | Copy notes |
| Ctrl+S / Ctrl+O | Save / open | Ctrl+Enter | Send to AI |

## FAQ

<details>
<summary><b>The app closes right after starting</b></summary>

1. Open Task Manager and end every `Harmonia` process, then try again. Only one instance can run at a time, so a leftover background process makes a new window exit immediately.
2. Start in safe mode with `run-safe.bat` (or `npm start -- --safe-mode`) to turn off hardware acceleration.
3. Check the log at `%APPDATA%\Harmonia\harmonia.log` and attach its last few dozen lines to an issue.
</details>

<details>
<summary><b>Sample downloads fail</b></summary>

Switch the download source in Settings → Real samples (真实采样音色): jsDelivr nodes, GitHub, or a custom proxy prefix. When one source fails, the app tries the others automatically. Downloads use the system proxy.
</details>

<details>
<summary><b>The AI answered but no score was created, or the score stops halfway</b></summary>

- Raise Max output tokens (reasoning also counts toward the output length).
- Try a stronger model.
- Harmonia repairs truncated JSON automatically, but it cannot recover the part that was cut off.
</details>

<details>
<summary><b>Building the installer fails</b></summary>

- `Cannot create symbolic link`: right-click `build.bat` → Run as administrator, or turn on Developer Mode in Windows Settings.
- Writing the exe icon is blocked: the script retries automatically in a compatibility mode; if it still fails, temporarily turn off your antivirus's real-time protection.
- The script copies the project to an ASCII-only path before building, to avoid problems with non-ASCII paths.
</details>

<details>
<summary><b>Where are my projects and samples stored?</b></summary>

By default in `%APPDATA%\Harmonia`. You can move them to another drive in Settings → Data location (数据存储位置), optionally moving existing data too. See [Data and privacy](#data-and-privacy).
</details>

## Data and privacy

Harmonia has **no analytics or telemetry**. It only connects to the network in these cases:

| Connection | When | What is sent |
|---|---|---|
| The AI endpoint you configure | When you send a request in the AI panel | Your prompt, the current project's score (in Edit / Add part / Extend), or an analysis summary |
| jsDelivr / GitHub | The first time you use a real-sample source | Only downloads of public sample files |

Local data:

| What | Where |
|---|---|
| Settings, API key (encrypted), logs | `%APPDATA%\Harmonia` |
| Project library, chat history, sample cache | `%APPDATA%\Harmonia` by default; configurable in Settings |

## Project structure

```
harmonia/
├── main.js              Electron main process: windows, files, streaming AI requests, sample downloads, project library, logging
├── preload.js           Secure bridge between the main process and the UI
├── package.json         Dependencies and packaging (electron-builder, NSIS installer)
├── build.bat / build.ps1  One-click Windows build
├── run.bat / run-safe.bat Development run / safe-mode run
├── scripts/test.js      Automated tests
├── build/               App icons
├── docs/                Architecture, file formats, screenshots and demo video
└── src/
    ├── index.html       UI markup
    ├── styles.css       Styles (dark / light themes)
    └── js/
        ├── theory.js      Music theory: scales, chords, voice leading, accompaniment, drum patterns, offline composer, jianpu
        ├── instruments.js Synthesis engine for the 29 instruments
        ├── samples.js     Real samples: source catalog, on-demand download, decoding, pitched playback, drum kits
        ├── engine.js      Audio engine: scheduling, reverb, delay, mastering, humanize, offline render, WAV encoding
        ├── analyzer.js    Music analysis
        ├── ai.js          AI score protocol: prompts, thinking parameters, JSON repair, score-to-project conversion
        ├── enhance.js     Arrangement enhancer
        ├── livewrite.js   Live writing: streaming parse and fly-in animation
        ├── midi.js        MIDI import / export
        ├── pianoroll.js   Piano roll
        ├── arrange.js     Arrangement overview
        ├── score.js       Jianpu engraving
        ├── boot-guard.js  Startup guard (explains what is missing if a script fails)
        └── app.js         Application controller
```

See [docs/ARCHITECTURE.en.md](docs/ARCHITECTURE.en.md) for how the modules fit together, the project file format and the AI score protocol.

## Known limitations

- The UI is Chinese only for now. Translations are welcome.
- Tested and packaged on Windows only.
- The built-in instruments are synthesized and less detailed than real samples; the 808 kit, erhu and synth pluck are synthesized only.
- No suitably licensed real samples were found for guzheng, pipa and dizi; you can switch them to FluidR3's koto, shamisen and shakuhachi as approximations.
- Instrument recognition is an estimate from acoustic features; melody extraction works best when the lead is prominent. Importing MIDI gives exact notes.
- The quality of AI compositions depends heavily on the model you use.

## Contributing

Issues and pull requests are welcome. Please read the [contributing guide](CONTRIBUTING.en.md) and the [code of conduct](CODE_OF_CONDUCT.md) first. Report security issues privately as described in the [security policy](SECURITY.md).

See [CHANGELOG.en.md](CHANGELOG.en.md) for release notes.

## Author

**橙子陈 (Chen)** ([@Chen-hash30](https://github.com/Chen-hash30))

## Credits and license

- **Code:** [MIT License](LICENSE).
- **Samples:** this repository **does not contain** any sample files. The app downloads them at run time from each library's public repository; authors and licenses (CC0, CC BY 3.0, CC BY-SA 3.0) are listed in [CREDITS.en.md](CREDITS.en.md). If you publish music that uses CC BY / CC BY-SA samples, please credit them.
- Thanks to all the sample library authors, and to [Electron](https://www.electronjs.org/) and [electron-builder](https://www.electron.build/).
