# Contributing

[简体中文](CONTRIBUTING.md) | English

Thanks for helping with Harmonia! Questions, documentation fixes, bug fixes, new features, translations and suggestions for good open-source samples are all welcome.

## Opening an issue

- **Bug reports:** use the bug report template. Describe the steps, what you expected and what happened, and include:
  - the app version (the `build=…` in the first log line)
  - your Windows version
  - the last few dozen lines of `%APPDATA%\Harmonia\harmonia.log`
  - for AI-related problems, the provider and model you use
- **Feature requests:** use the feature request template and explain the problem you want to solve and why.
- Please search existing issues first.
- **Do not report security problems in public issues.** Follow the [security policy](SECURITY.md) instead.
- Blur out any **API key** in screenshots or logs.

## Development setup

```bash
git clone https://github.com/Chen-hash30/harmonia.git
cd harmonia
npm install
npm start        # run the app; press F12 for DevTools
npm test         # syntax check and unit tests
```

On Windows you can also double-click `run.bat`. If downloading Electron is slow (e.g. in mainland China), set `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` before `npm install`.

See [docs/ARCHITECTURE.en.md](docs/ARCHITECTURE.en.md) for the code structure and what each module does.

## Pull requests

1. Fork the repository and create a branch from `main`, e.g. `fix/sample-download` or `feat/staff-notation`.
2. Keep each PR focused on one change so it is easy to review.
3. Before submitting, make sure that:
   - `npm test` passes;
   - you have tried the change in the app with `npm start`;
   - UI changes include a screenshot or recording in the PR;
   - user-facing changes update both `README.md` and `README.en.md`, and add a line under "Unreleased" in `CHANGELOG.md` and `CHANGELOG.en.md`.
4. Fill in the PR template.

### Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) are recommended, in Chinese or English:

```
fix: sample downloads fail behind a proxy
feat(ai): support a new thinking-parameter format
docs: add FAQ entries to the English README
```

## Code conventions

- **No build step and no frontend framework.** Renderer code is plain scripts loaded in order; each file is an immediately invoked function that exposes one global object (see the architecture doc).
- Logic that does not need the DOM (music theory, the AI protocol, MIDI, the arrangement enhancer, …) belongs in the pure-logic modules, with tests in `scripts/test.js`.
- 2-space indentation, semicolons and single quotes; follow the existing style (see `.editorconfig`).
- Comments may be in Chinese or English. Explain *why*, not just *what*.
- The UI text is currently Chinese. Keep any new UI text short and direct.

### Adding samples

Real samples are an important part of this project. When adding a sample library:

- The license must allow redistribution and commercial use, e.g. CC0, CC BY or CC BY-SA. **Samples that are "personal use only" or forbid redistribution cannot be accepted.**
- The samples must live in a public GitHub repository and be downloaded at run time. **Do not commit sample files to this repository.**
- Measure the actual pitch of every sample rather than trusting file names.
- Credit the authors and license in `CREDITS.md`, `CREDITS.en.md` and the Settings page.

See [docs/ARCHITECTURE.en.md](docs/ARCHITECTURE.en.md#add-a-sample-library) for the steps.

### Translations

The UI is Chinese only for now. If you would like to add other languages, please open an issue first to agree on an approach (for example, moving UI strings into language files) so work does not clash.

## License

Code contributed to this repository is licensed under the [MIT License](LICENSE). By submitting a PR you confirm that you have the right to contribute the code under that license.

Please follow the [code of conduct](CODE_OF_CONDUCT.md) when taking part in this project.
