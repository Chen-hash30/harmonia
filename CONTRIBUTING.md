# 贡献指南

简体中文 | [English](CONTRIBUTING.en.md)

感谢你愿意为 Harmonia 出力！提问题、改文档、修 bug、加功能、做翻译、推荐好的开源采样，都非常欢迎。

## 提 Issue

- **报告 bug**：用「Bug 报告」模板，写清楚操作步骤、期望结果和实际结果，并附上：
  - 软件版本（日志第一行的 `build=…`）
  - Windows 版本
  - 日志 `%APPDATA%\Harmonia\harmonia.log` 的最后几十行
  - 和 AI 有关的问题，再写上所用的服务商与模型
- **功能建议**：用「功能建议」模板，说明想解决什么问题、为什么需要。
- 提交前先搜索一下，看看是否已经有人提过。
- **安全问题请不要公开提 Issue**，按 [安全策略](SECURITY.md) 私下报告。
- 截图或日志里如果有 **API Key**，请先打码。

## 搭建开发环境

```bash
git clone https://github.com/Chen-hash30/harmonia.git
cd harmonia
npm install
npm start        # 启动；按 F12 打开开发者工具
npm test         # 语法检查与单元测试
```

Windows 上也可以直接双击 `run.bat`。国内网络下载 Electron 慢时，设置环境变量 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后再执行 `npm install`。

代码结构和各模块的职责见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 提交 Pull Request

1. Fork 仓库，从 `main` 新建分支，例如 `fix/sample-download`、`feat/staff-notation`。
2. 每个 PR 只做一件事，方便审阅。
3. 修改后确认：
   - `npm test` 全部通过；
   - 用 `npm start` 实际试过你改动的功能；
   - 改动涉及界面时，在 PR 里附上截图或录屏；
   - 新增或修改用户能看到的功能时，同时更新 `README.md` 与 `README.en.md`，并在 `CHANGELOG.md` 与 `CHANGELOG.en.md` 的「未发布」一节写一行。
4. 按模板填写 PR 说明。

### 提交信息

推荐使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/) 格式，中英文都可以：

```
fix: 修复采样下载在代理环境下失败的问题
feat(ai): 支持新的思考参数格式
docs: 补充英文 README 的常见问题
```

## 代码约定

- **不引入构建步骤和前端框架**。界面代码是按顺序加载的普通脚本，每个文件用立即执行函数只暴露一个全局对象（见架构说明）。
- 不依赖 DOM 的逻辑（乐理、AI 协议、MIDI、编曲增强等）放在纯逻辑模块里，并在 `scripts/test.js` 里加测试。
- 缩进 2 个空格，使用分号和单引号，以现有代码风格为准（见 `.editorconfig`）。
- 注释用中文或英文都可以，写清楚「为什么」而不只是「做什么」。
- 界面文字目前是中文。新增界面文字时请保持简洁、直接。

### 新增采样

真实采样是这个项目的重要部分，加入新采样库时：

- 授权必须允许再分发和商用，例如 CC0、CC BY、CC BY-SA；**不接受「仅限个人使用」或不允许再分发的采样**。
- 采样必须放在公开的 GitHub 仓库里，软件运行时下载，**不要把采样文件提交到本仓库**。
- 实测每个采样的实际音高，不要只看文件名。
- 在 `CREDITS.md`、`CREDITS.en.md` 和设置页里写上作者与授权。

具体步骤见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#新增一个采样库)。

### 翻译

界面目前只有中文。如果你想做多语言支持，请先开一个 Issue 讨论方案（例如把界面文字集中到语言文件里），避免和其他人的工作冲突。

## 许可

提交到本仓库的代码将按 [MIT License](LICENSE) 授权。提交 PR 即表示你有权以该协议提供这些代码。

参与本项目请遵守 [行为准则](CODE_OF_CONDUCT.md)。
