# 安全策略 / Security Policy

简体中文 | [English](#english)

## 支持的版本

只有最新发布的版本会收到安全修复。

## 报告漏洞

**请不要在公开的 Issue 里报告安全问题。**

请使用 GitHub 的私密漏洞报告功能：打开仓库的 **Security → Report a vulnerability**。报告里请写清楚：

- 受影响的版本；
- 复现步骤或概念验证；
- 可能造成的影响。

我们会尽快确认收到，修复后在更新记录里致谢（如果你愿意）。

## 与安全相关的设计

- **API Key** 使用 Electron `safeStorage`（Windows 上即 DPAPI）加密后保存在本机的 `settings.json`，只在向你配置的 AI 接口发请求时使用。
- 界面进程开启了 `contextIsolation`，关闭了 `nodeIntegration`，只能通过 `preload.js` 暴露的有限接口访问系统。
- 页面设置了内容安全策略（CSP），不加载外部脚本。
- 项目库和采样缓存的文件名都会校验，拒绝 `..` 等路径穿越。
- 软件没有统计或遥测。

---

<a id="english"></a>

## English

### Supported versions

Only the latest release receives security fixes.

### Reporting a vulnerability

**Please do not report security problems in public issues.**

Use GitHub's private vulnerability reporting: open the repository's **Security → Report a vulnerability**. Please include:

- the affected version;
- steps to reproduce or a proof of concept;
- the possible impact.

We will acknowledge your report as soon as we can and, if you wish, credit you in the release notes once it is fixed.

### Security-related design

- The **API key** is encrypted with Electron `safeStorage` (DPAPI on Windows) and stored locally in `settings.json`. It is only used for requests to the AI endpoint you configure.
- The renderer runs with `contextIsolation` on and `nodeIntegration` off, and can only reach the system through the limited API exposed by `preload.js`.
- The page sets a Content Security Policy and loads no external scripts.
- File names in the project library and the sample cache are validated, rejecting path traversal such as `..`.
- The app has no analytics or telemetry.
