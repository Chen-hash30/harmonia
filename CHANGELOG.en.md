# Changelog

[简体中文](CHANGELOG.md) | English

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.7] - 2026-11-26

### Added
- An About section in Settings: version, author with GitHub profile, source code and issue links.
- Open-source release: Chinese and English docs, contributing guide, code of conduct, security policy, issue and PR templates.
- Automated tests via `npm test`: syntax check and core logic unit tests.
- GitHub Actions: tests on every push; pushing a `v*` tag builds the Windows installer and publishes it to Releases.

### Security
- Only http(s) links can be opened in the browser.

## [1.0.6] - 2026-11-26

### Changed
- The default acoustic drum kit is now "Jazz · close-mic" (Virtuosity Drums kick and snare close mics plus overheads): drier and punchier. Settings that used the "room" version switch over automatically.
- Two new dry drum kits, "Pop · Pearl" and "Rock · Ludwig" (AVL Drumkits), with a real hand-clap sample and the original per-piece panning.
- Multi-mic samples start from the same offset, avoiding the hollow sound of misaligned phase.
- The default drum-track reverb for new projects dropped from 0.12 to 0.05.

## [1.0.5] - 2026-11-26

### Changed
- Rewritten composition prompt: the AI plans the form and section energy first, and writes melodies with a motif, rhythmic contrast and a climax, with richer harmony and orchestration.
- Accompaniment uses voice leading, so chords move more smoothly.
- New accompaniment patterns: eighth-note pulse, pop piano, wide arpeggio, fingerpicking, sustained bass. Patterns and velocity can change per section.
- New arrangement enhancer (off / standard / rich): fills in bass and pads, adds dynamics, drum fills and stereo placement, and chorus octave doubling and arpeggios. It never changes the melody the AI wrote.
- Audio: tempo-synced ping-pong delay, reverb pre-delay and damping, master EQ, humanized playback.
- New Delay slider above the piano roll.

## [1.0.4] - 2026-11-25

### Added
- Live writing: while the AI streams, notes fly into the arrangement and piano roll, and the view follows the writing position.

## [1.0.3] - 2026-11-25

### Added
- Acoustic drum kit samples (Virtuosity Drums): velocity layers, round robins, hi-hat choke.

## [1.0.2] - 2026-11-25

### Added
- Project library: projects save automatically and can be searched, sorted, renamed, duplicated and deleted.
- New AI chats and chat history.
- Thinking-mode toggle that picks the parameter format per provider, with a manual override.
- Custom data location, with the option to move existing data.

### Changed
- The DeepSeek preset model is now `deepseek-flash` (the old names were retired); existing settings are updated automatically.

## [1.0.1] - 2026-11-25

### Added
- Real recorded samples: Salamander piano, VSCO 2 orchestral, FluidR3 general instruments; downloaded on demand and switchable per instrument.
- Error log, startup guard, safe mode (`run-safe.bat`).

### Changed
- Flat UI redesign; toolbar buttons no longer get pushed out of reach.
- The build script is now PowerShell: it builds from an ASCII-only path and retries in a compatibility mode if writing the exe icon is blocked.

### Fixed
- The app closing immediately after start.
- The AI panel's input box appearing in the wrong place.

## [1.0.0] - 2026-11-25

### Added
- First version: AI composition (new, edit, add part, extend, chat), 29 synthesized instruments, piano roll and jianpu, chord-based accompaniment, music analysis, WAV / MIDI / jianpu export, offline composer.

[Unreleased]: https://github.com/Chen-hash30/harmonia/compare/v1.0.7...HEAD
[1.0.7]: https://github.com/Chen-hash30/harmonia/releases/tag/v1.0.7
