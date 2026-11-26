param([switch]$Dev, [switch]$Safe)
# Harmonia 一键打包 / 开发运行脚本（PowerShell）
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
function Info($m) { Write-Host $m -ForegroundColor Cyan }
function Ok($m)   { Write-Host $m -ForegroundColor Green }
function Warn($m) { Write-Host $m -ForegroundColor Yellow }
function Err($m)  { Write-Host $m -ForegroundColor Red }
function Finish($code) { Write-Host ''; Read-Host '按回车键退出' | Out-Null; exit $code }

Write-Host ''
Write-Host ' ================================================' -ForegroundColor Magenta
Write-Host '    Harmonia · AI 音乐写谱创作工作室' -ForegroundColor Magenta
Write-Host ' ================================================' -ForegroundColor Magenta
Write-Host ''

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Err '[错误] 没有检测到 Node.js，请先安装 Node.js 18 或更高版本（推荐 LTS 版）'
  Start-Process 'https://nodejs.org/zh-cn'
  Finish 1
}
Info ("[1/5] 已检测到 Node.js " + (node -v))

# 国内镜像加速（在海外网络可删除这三行）
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
$env:npm_config_registry = 'https://registry.npmmirror.com'

# ---------------- 开发模式：直接运行
function Stop-Leftovers {
  # 结束残留的 Harmonia 进程（它们会占住「单实例锁」，导致新启动的窗口立刻退出）
  $left = @(Get-Process -Name 'Harmonia' -ErrorAction SilentlyContinue)
  $left += @(Get-Process -Name 'electron' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -like "*harmonia*" })
  if ($left.Count -gt 0) {
    Warn ("发现 {0} 个残留的 Harmonia 进程，正在结束..." -f $left.Count)
    $left | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 800
  }
}
$logPath = Join-Path $env:APPDATA 'Harmonia\harmonia.log'

if ($Dev) {
  Set-Location $src
  Stop-Leftovers
  if (-not (Test-Path 'node_modules\electron')) {
    Info '首次运行，正在安装依赖...'
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { Err '[错误] 依赖安装失败，请检查网络'; Finish 1 }
  }
  $electron = Join-Path $src 'node_modules\electron\dist\electron.exe'
  if (-not (Test-Path $electron)) {
    Warn 'Electron 程序文件缺失，正在重新安装...'
    if (Test-Path 'node_modules\electron') { Remove-Item 'node_modules\electron' -Recurse -Force -ErrorAction SilentlyContinue }
    npm install --no-audit --no-fund
  }
  $args2 = @('.', '--enable-logging')
  if ($Safe) { $args2 += '--safe-mode'; Warn '安全模式：已关闭显卡硬件加速' }
  Info '[2/2] 正在启动 Harmonia（这个窗口会显示运行日志，关闭软件后可在这里查看报错）'
  Write-Host ''
  $env:ELECTRON_ENABLE_LOGGING = '1'
  $before = 0
  if (Test-Path $logPath) { $before = @(Get-Content $logPath -Encoding UTF8).Count }
  Info ("运行目录：" + $src)
  & $electron @args2
  $code = $LASTEXITCODE
  Write-Host ''
  if ($code -eq 0) { Ok "Harmonia 已退出（退出码 0）" } else { Err "Harmonia 异常退出（退出码 $code）" }
  if (Test-Path $logPath) {
    Write-Host ''
    Info "本次运行的日志（完整日志：$logPath）："
    $lines = @(Get-Content $logPath -Encoding UTF8 | Select-Object -Skip $before)
    if ($lines.Count -eq 0) { Write-Host '  （无）' }
    $lines | Select-Object -Last 40 | ForEach-Object {
      if ($_ -match '错误|异常|失败|Error') { Err "  $_" } else { Write-Host "  $_" }
    }
  }
  Finish $code
}

# ---------------- 在纯英文路径下打包（避免中文路径导致打包工具出错）
$isAscii = { param($p) $p -match '^[\x00-\x7F]+$' }
if (& $isAscii $env:LOCALAPPDATA) { $stage = Join-Path $env:LOCALAPPDATA 'HarmoniaBuild' }
else { $stage = Join-Path $env:SystemDrive 'HarmoniaBuild' }
Info "[2/5] 正在把工程复制到打包目录：$stage"
New-Item -ItemType Directory -Force -Path $stage | Out-Null
robocopy "$src" "$stage" /MIR /XD node_modules dist .git /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Err '[错误] 复制工程文件失败'; Finish 1 }
Set-Location $stage

Info '[3/5] 正在安装依赖（首次约 1~5 分钟，请耐心等待）...'
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Err '[错误] 依赖安装失败，请检查网络后重新运行 build.bat'; Finish 1 }

# 关闭正在运行的 Harmonia，避免 exe 被占用
Stop-Leftovers
if (Test-Path "$stage\dist") { Remove-Item "$stage\dist" -Recurse -Force -ErrorAction SilentlyContinue }

Info '[4/5] 正在生成 Windows 安装包...'
npx --no-install electron-builder --win nsis --x64
if ($LASTEXITCODE -ne 0) {
  Warn ''
  Warn '写入 exe 图标/版本信息时被拦截（通常是杀毒软件实时防护锁定了文件）。'
  Warn '正在改用兼容模式重新打包（跳过写入 exe 版本信息，安装包与快捷方式图标不受影响）...'
  Start-Sleep -Seconds 2
  Get-Process -Name 'Harmonia' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  if (Test-Path "$stage\dist") { Remove-Item "$stage\dist" -Recurse -Force -ErrorAction SilentlyContinue }
  npx --no-install electron-builder --win nsis --x64 '-c.win.signAndEditExecutable=false'
  if ($LASTEXITCODE -ne 0) {
    Err ''
    Err '[错误] 打包仍然失败，请尝试：'
    Err '  1. 暂时关闭 360 / 火绒 / Windows Defender 实时防护，或把下面的文件夹加入信任：'
    Err "     $stage"
    Err "     $env:LOCALAPPDATA\electron-builder"
    Err '  2. 右键 build.bat 选择「以管理员身份运行」'
    Err '  3. 把上面的完整输出截图发给开发者'
    Finish 1
  }
}

Info '[5/5] 正在把安装包复制回工程目录...'
$out = Join-Path $src 'dist'
New-Item -ItemType Directory -Force -Path $out | Out-Null
Get-ChildItem "$stage\dist\*.exe" | Copy-Item -Destination $out -Force
Ok ''
Ok '打包完成！安装包：'
Get-ChildItem "$out\*.exe" | ForEach-Object { Ok ('  ' + $_.FullName) }
Start-Process explorer.exe $out
Finish 0
