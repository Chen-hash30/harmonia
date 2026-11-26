# Architecture

[简体中文](ARCHITECTURE.md) | English

This document is for developers who want to read or change Harmonia's code: how the modules divide the work, how data flows, what the file formats look like, and where to start for common extensions.

## Overview

Harmonia is an Electron app with two processes:

- **Main process** (`main.js`): windows, file I/O, AI network requests, sample downloads and cache, the project library, logging.
- **Renderer process** (`src/`): the whole UI, audio synthesis and playback, music theory, music analysis.

The renderer code has **no build step and no framework**. `src/index.html` loads the scripts in `src/js/` in order; each script is an immediately invoked function that exposes a single global object on `window`. The two processes talk only through `window.native`, exposed by `preload.js` (`contextIsolation` is on, so the renderer cannot use Node.js directly).

## Renderer modules

In the order `index.html` loads them:

| File | Global | Responsibility | Depends on |
|---|---|---|---|
| `boot-guard.js` | — | Startup guard: explains what went wrong if a script is missing or throws while loading | — |
| `theory.js` | `Theory` | Note names, scales, chord parsing (incl. Roman numerals), voice leading, accompaniment patterns, drum patterns, offline composer, jianpu conversion | — |
| `instruments.js` | `Instruments` | Definitions and synthesis of the 29 instruments (subtractive, FM, Karplus-Strong) and the synthesized drum kits; hands off to `Samples` when real samples are loaded | `Theory` |
| `samples.js` | `Samples` | Real-sample source catalog, on-demand download, decode and preprocessing, pitched and looped playback, acoustic drum kits (velocity layers, round robins, multi-mic, hi-hat choke) | `Instruments`, `window.native` |
| `engine.js` | `AudioEngine`, `encodeWAV` | Audio engine: look-ahead scheduling, looping, metronome, master bus (reverb, delay, EQ, compression, limiting), humanize, offline rendering, WAV encoding | `Instruments` |
| `midi.js` | `MidiIO` | Standard MIDI File (Type 1) import / export | `Instruments` |
| `analyzer.js` | `Analyzer` | Music analysis: tempo, meter, key, chords, melody, bass, drums, instrument features | `Theory` |
| `ai.js` | `AI` | Provider presets, thinking-mode parameters, composition prompt, score JSON extraction and repair, score-to-project conversion | `Theory`, `Instruments`, `window.native` |
| `enhance.js` | `Enhance` | Arrangement enhancer: fills missing parts, dynamics, drum fills, stereo placement | `Theory`, `Instruments`, `AI` |
| `livewrite.js` | `LiveFX` | Live writing: turns the partial streamed JSON into a preview project and schedules the fly-in of each note | `Theory`, `AI` |
| `pianoroll.js` | `PianoRoll` | Piano roll (Canvas) | `Theory`, `Instruments`, `LiveFX` |
| `arrange.js` | `Arrange` | Arrangement overview (Canvas) | `Instruments`, `LiveFX` |
| `score.js` | `ScoreView` | Jianpu engraving (Canvas) | `Theory`, `Instruments` |
| `app.js` | `App` | Application controller: state, undo / redo, pages, AI chat, project library, settings | all of the above |

`theory.js`, `instruments.js`, `samples.js`, `ai.js`, `midi.js`, `enhance.js` and `livewrite.js` do not touch the DOM; `scripts/test.js` loads them directly in Node.js for unit tests.

## Main process and IPC

| Channel | Purpose |
|---|---|
| `settings:get` / `settings:set` | Read / write settings; the API key is encrypted with `safeStorage` |
| `theme:set` | Switch dark / light and update the window button colors |
| `app:launch-file` | Read the `.hmproj` file the app was launched with |
| `file:save` / `file:save-many` / `file:open` / `file:read-path` | Save and open files (exports, stems, imports) |
| `shell:open` / `shell:show` | Open a link in the browser, show a file in Explorer |
| `ai:chat` / `ai:abort` | Start or abort an AI request. Streamed results arrive as `ai:chunk` (answer) and `ai:think` (reasoning) events; `ai:reset` is sent when the thinking parameters are rejected and the request is retried without them |
| `samples:ensure` / `samples:status` / `samples:read` | Download (4 in parallel, trying several sources in turn), check and read cached samples; progress arrives as `samples:progress` events |
| `samples:cache-info` / `samples:clear` / `samples:open-dir` | Cache info, clear, open folder |
| `lib:list` / `lib:save` / `lib:load` / `lib:delete` / `lib:open-dir` | Project library and chat history CRUD; `lib:save-sync` (`ipcMain.on`) saves synchronously before the window closes |
| `storage:get` / `storage:choose` / `storage:set` / `storage:open` | Show, pick and change (optionally moving existing data) the data location |
| `log:error` / `log:info` / `app:log-path` / `app:clear-safe` | Write to the log, get the log path, clear the safe-mode flag |

The main process also handles:

- **Single instance:** launching again brings the existing window to the front.
- **Error log:** uncaught exceptions, renderer exits, page-load failures and renderer errors are written to `harmonia.log`.
- **Safe mode:** started with `--safe-mode`, or after the GPU process has crashed, hardware acceleration is turned off.

## Main data flows

**AI composition**

1. `sendAI` in `app.js` calls `AI.buildMessages`, which builds the system prompt and attaches a compact copy of the current score (in Edit / Add part / Extend).
2. `AI.chat` asks the main process (via `native.aiChat`) to make a streaming request, adding thinking parameters from `AI.thinkingRequest`.
3. The answer and the reasoning stream back as events. About every 110 ms, `LiveFX.buildPreview` parses the partial JSON received so far into a preview project and `LiveFX.schedule` schedules the new notes to fly in; the piano roll and arrangement overview draw the animation from it.
4. When the answer is complete, `AI.extractJSON` extracts and repairs the JSON, `AI.compositionToProject` converts it to a project, `Enhance.apply` enhances the arrangement, and `loadProject` loads it and saves it to the library.

**Playback**

`AudioEngine` schedules every 25 ms, 0.18 s ahead, calling `Instruments.play`. When real samples are loaded, `Samples.play` / `Samples.playDrum` plays them; otherwise the synthesized voice is used. Offline export uses the same path (`renderProject`), so exports sound the same as playback.

**Real samples**

`Samples.load` asks the main process (via `native.samplesEnsure`) to download missing files into the cache, reads them back with `native.samplesRead`, decodes them with `decodeAudioData`, then preprocesses them: trims leading silence, normalizes level and computes loop points. Drum kits are organized as piece → velocity layer → round robin → microphone; all microphones of one hit start from the same offset so their phase stays aligned.

**Music analysis**

`Analyzer.analyze` decodes, resamples and filters with an `OfflineAudioContext`, then does the spectral analysis, beat and key detection, chord matching and melody / bass extraction in the renderer. It yields to the main thread regularly so the UI stays responsive.

## Storage layout

```
%APPDATA%\Harmonia\              Electron's userData folder
├── settings.json                Settings (API key encrypted)
├── storage.json                 Custom data location
├── harmonia.log                 Log (rotated above 2 MB)
└── gpu-crashed.flag             Marker that the GPU process crashed (start in safe mode while present)

<data location>\                 Same as above by default; configurable in Settings
├── library\
│   ├── projects\<id>.json       Projects, plus an index.json
│   └── chats\<id>.json          AI chats, plus an index.json
└── samples\                     Sample cache, one folder per source (vsco, salamander, fluid, vd, avl)
```

The project library and the sample cache write to a temporary file first and then rename it, so a power cut mid-write cannot corrupt a file. A missing or damaged `index.json` is rebuilt automatically.

## Project file format (`.hmproj`)

A `.hmproj` file is UTF-8 JSON; project files in the library use the same structure. **All times are in beats:** in x/4 time a beat is a quarter note, and the first beat of bar n (counting from 0) is n × beats per bar.

```json
{
  "app": "Harmonia",
  "version": 1,
  "project": {
    "id": "p…",
    "title": "Morning Light",
    "bpm": 92,
    "key": "C",
    "scale": "major",
    "timeSig": [4, 4],
    "bars": 24,
    "chords": [{ "start": 0, "dur": 4, "chord": "Cmaj7" }],
    "sections": [{ "name": "Verse", "bars": [0, 8], "energy": 2 }],
    "tracks": [
      {
        "id": "t…", "name": "Melody", "instrument": "piano",
        "volume": 0.85, "pan": 0, "reverb": 0.3, "delay": 0.1,
        "role": "melody", "style": null, "mute": false, "solo": false, "color": "#0A84FF",
        "notes": [{ "pitch": 76, "start": 0, "dur": 1.5, "vel": 0.72 }]
      }
    ]
  }
}
```

| Field | Notes |
|---|---|
| `bpm` | 30–260 |
| `key` | `C` `C#` `D` `D#` `E` `F` `F#` `G` `G#` `A` `A#` `B` |
| `scale` | `major` `minor` `harmonicMinor` `melodicMinor` `dorian` `phrygian` `lydian` `mixolydian` `pentatonic` `minorPentatonic` `blues` `chineseYu` |
| `timeSig` | `[2–5, 4]` |
| `bars` | 1–512 |
| `chords[].chord` | Chord name (`Am7`, `F#m7b5`, `G/B`, …) |
| `sections[].energy` | 1–5, optional |
| `tracks[].instrument` | Instrument id, see `LIST` in `instruments.js` |
| `tracks[].role` | `melody` `counter` `harmony` `arp` `bass` `drums` `double` or `null` |
| `notes[].pitch` | MIDI pitch 0–127 (middle C = 60). Drum tracks use GM drum notes (kick 36, snare 38, closed hi-hat 42, …) |
| `notes[].vel` | Velocity 0.05–1 |

Every field is validated and corrected on load (`ensure` in `app.js`); missing or out-of-range values fall back to defaults.

## AI score protocol

The AI returns a JSON format that is more compact than the project file and easier for a language model to write. The full rules live in `systemPrompt()` in `ai.js`. In short:

```json
{
  "title": "Title", "bpm": 92, "key": "A", "scale": "minor", "timeSig": [4, 4], "bars": 24,
  "sections": [{ "name": "Chorus", "bars": [12, 20], "energy": 4 }],
  "chords": [{ "bar": 0, "chord": "Am", "beats": 4 }, { "bar": 1, "beat": 2, "chord": "G", "beats": 2 }],
  "tracks": [
    { "name": "Melody", "role": "melody", "instrument": "piano", "notes": [["E5", 16, 1.5, 0.7]] },
    { "name": "Piano", "role": "harmony", "instrument": "piano", "chords": "global",
      "sections": [{ "bars": [0, 12], "style": "broken", "velocity": 0.5 }, { "bars": [12, 24], "style": "pianoPop" }] },
    { "name": "Strings", "instrument": "strings", "style": "pad", "voicing": "open", "chords": "global" },
    { "name": "Drums", "role": "drums", "instrument": "drums",
      "sections": [{ "bars": [4, 12], "pattern": { "kick": "x.......x.......", "hihat": "x.x.x.x.x.x.x.x." } }],
      "notes": [["crash", 48, 1, 0.9]] }
  ]
}
```

- **Notes:** `[name, start beat, length in beats, velocity]`. Names such as `C4`, `F#3`, `Bb5`; drum tracks may use drum piece names.
- **Chords:** chord names or Roman numerals (`I` `vi` `V7` `bVII`); `bar` + `beat` set the position, `beats` the length.
- **Accompaniment patterns** (`style`): `pad` `pulse8` `pianoPop` `arpeggio` `arpeggio16` `spreadArp` `broken` `fingerpick` `strum` `stab` `ballad` `bassline` `bass8` `octaveBass` `walking` `bassSustain`. `voicing` can be `close`, `open` or `spread`.
- **Drum patterns:** 16 characters are one bar of sixteenth notes: `x` normal, `X` accent, `o` ghost, `.` rest. Drum pieces: `kick` `rim` `snare` `clap` `hihat` `pedalhat` `openhat` `tomlow` `tommid` `tomhigh` `crash` `ride` `tambourine` `shaker`.

`AI.extractJSON` handles code fences, trailing commas, comments and truncated JSON; `AI.compositionToProject` converts the score into a project. `LiveFX.buildPreview` follows the same rules, so the live preview matches the final result exactly.

## Extending Harmonia

### Add an instrument

1. Add an entry to `LIST` in `instruments.js`: `{ id, name, en, cat, color, range: [lowest, highest], desc, play(ctx, out, freq, time, dur, vel, midi) }`. `play` must return the time the sound ends.
2. Add its GM program number to `GM_PROGRAM` in `midi.js` so MIDI export uses the right patch.
3. If there are suitable real samples, configure them in `samples.js` (see below).
4. The AI prompt lists every instrument in `LIST` automatically; nothing else needs changing.

### Add a sample library

1. Samples must live in a **public GitHub repository** (the app downloads via jsDelivr or GitHub), under a license that allows redistribution, such as CC0, CC BY or CC BY-SA.
2. Register the repository in `LIBS` in `samples.js`, generate the download list in `fileList` (path, actual sounding MIDI pitch, size, cache path), and offer it as a source in `sourcesFor`.
3. **Measure the pitch of every sample** rather than trusting file names; some libraries' names are an octave off.
4. Credit the authors and license in `CREDITS.md`, `CREDITS.en.md` and the "Sample sources and licenses" (采样来源与授权) section of the Settings page.

Drum kits are configured in `DRUM_KITS`: each piece lists `[path, velocity layer, round robin, bytes, microphone]`, and `map` maps GM drum notes to pieces.

### Add an AI provider or a thinking-parameter format

- Provider preset: add `{ id, name, baseURL, model, think, link }` to `PROVIDERS` in `ai.js`.
- New thinking-parameter format: register it in `THINK_STYLES` and generate the request fields in `thinkingRequest`; update `detectThinkStyle` if it should be detected from the URL or model name.

### Add an accompaniment pattern

Add a `case` to `expandChords` in `theory.js`, add its name to `STYLES` in `ai.js`, and add it to the pattern list in the tests in `scripts/test.js`.

## Tests

```bash
npm test
```

`scripts/test.js` uses only Node.js built-ins. It syntax-checks every script, then loads the DOM-free modules in an isolated context and runs unit tests for music theory, the AI protocol, MIDI, live writing, the arrangement enhancer and the sample configuration. The UI and audio playback have no automated tests yet, so please check your changes by running `npm start`.
