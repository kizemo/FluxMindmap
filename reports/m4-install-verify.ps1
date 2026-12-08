# M4 真机验收：NSIS 安装器 → 安装 → 快捷方式 → .fmm 注册表关联 → 关联打开 → 卸载 → 重装
#
# 这是 M3 唯一遗留的真机未验项（「双击 .fmm 真的用 FluxMindmap 打开」）的验收脚本。
# 判据全部取自系统真实状态：文件是否存在、注册表写了什么、进程跑的是哪个 exe、
# 窗口标题里有没有目标文件名。不做「应该能」式推断。
#
# 用法: pwsh -File reports\m4-install-verify.ps1 [-Installer <path>] [-SkipUninstallCycle]
#   -SkipUninstallCycle 只验安装与关联，不做卸载/重装那一轮。
# 退出码 0 = 全部通过；1 = 有失败项。

param(
  [string]$Installer = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe',
  [string]$InstallDir = "$env:LOCALAPPDATA\FluxMindmap",
  [string]$BundledExe = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe',
  [string]$SevenZip = 'C:\Program Files\7-Zip\7z.exe',
  [switch]$SkipUninstallCycle
)

$ErrorActionPreference = 'Continue'
$reports = 'F:\soft\00selfmade\FluxMindmap\reports'
$results = @()

function Emit($name, $pass, $detail) {
  $script:results += [ordered]@{ item = $name; pass = $pass; detail = $detail }
  Write-Output ($script:results[-1] | ConvertTo-Json -Compress -Depth 6)
}

function Get-Sha256([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
}

function Get-PayloadHash([string]$installer, [string]$sevenZip) {
  # 从安装包本体里抠出 payload exe 求 hash。
  # 判据不能用 target\release\fluxmindmap.exe：打包器在 makensis 取样之后又改写了 release 里的 exe，
  # 两者字节数相同但内容不同（实测 3512832 B vs 3512832 B，hash 不同）。
  # 「安装出的 exe == 安装包内那份」才是有鉴别力的判据。
  if (-not (Test-Path -LiteralPath $sevenZip)) { return @{ hash = $null; error = "7z not found: $sevenZip" } }
  $tmp = Join-Path $env:TEMP ('fm-payload-' + [System.Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp -Force | Out-Null
  try {
    & $sevenZip x -y "-o$tmp" $installer 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { return @{ hash = $null; error = "7z exit $LASTEXITCODE" } }
    $cand = Get-ChildItem -LiteralPath $tmp -Recurse -Filter 'fluxmindmap.exe' -File | Select-Object -First 1
    if (-not $cand) {
      $tree = (Get-ChildItem -LiteralPath $tmp -Recurse -File | ForEach-Object { $_.FullName.Substring($tmp.Length) }) -join ';'
      return @{ hash = $null; error = 'fluxmindmap.exe not found in payload'; tree = $tree }
    }
    return @{ hash = (Get-FileHash -LiteralPath $cand.FullName -Algorithm SHA256).Hash; path = $cand.FullName }
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Stop-App {
  Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
}

function Install-Package([string]$exe) {
  $p = Start-Process -FilePath $exe -ArgumentList '/S' -PassThru -Wait
  return $p.ExitCode
}

# ---------------------------------------------------------------- 0. 安装器
if (-not (Test-Path -LiteralPath $Installer)) {
  Emit 'installer-exists' $false @{ path = $Installer }
} else {
  $ih = Get-Item -LiteralPath $Installer
  Emit 'installer-exists' $true @{ path = $Installer; bytes = $ih.Length; sha256 = (Get-Sha256 $Installer) }

  # ------------------------------------------------------------ 1. 静默安装
  Stop-App
  $code = Install-Package $Installer
  $installedExe = Join-Path $InstallDir 'fluxmindmap.exe'
  Start-Sleep -Milliseconds 1200
  Emit 'install-exit' ($code -eq 0) @{ exitCode = $code; installDir = $InstallDir }

  $existed = Test-Path -LiteralPath $installedExe
  $instHash = Get-Sha256 $installedExe
  $releaseHash = Get-Sha256 $BundledExe
  $payload = Get-PayloadHash $Installer $SevenZip
  $payloadHash = $payload.hash
  $sameBytes = ($existed -and ($null -ne $payloadHash) -and ($instHash -eq $payloadHash))
  Emit 'installed-exe' $sameBytes @{
    path = $installedExe
    installedSha256 = $instHash
    payloadSha256 = $payloadHash
    payloadPath = $payload.path
    payloadError = $payload.error
    releaseSha256 = $releaseHash
    releaseMatchesPayload = ($releaseHash -eq $payloadHash)
    sameBytes = $sameBytes
    note = '判据＝安装出的 exe 与安装包内 payload 逐字节一致；不与 target\release 比（打包器会二次改写 release exe）'
  }

  # ------------------------------------------------------------ 2. 开始菜单 / 卸载器
  # 未设置 startMenuFolder 时，Tauri 把快捷方式直接放在「程序」根目录，没有 FluxMindmap 子目录
  $programs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  $startMenuCandidates = @(
    (Join-Path $programs 'FluxMindmap\FluxMindmap.lnk'),
    (Join-Path $programs 'FluxMindmap.lnk')
  )
  $startMenu = $startMenuCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  $uninstaller = Join-Path $InstallDir 'uninstall.exe'
  Emit 'start-menu-shortcut' ([bool]$startMenu) @{ path = $startMenu; candidates = $startMenuCandidates }
  Emit 'uninstaller-present' (Test-Path -LiteralPath $uninstaller) @{ path = $uninstaller }

  # ------------------------------------------------------------ 3. .fmm 注册表关联
  $assocKey = 'HKCU:\Software\Classes\.fmm'
  $progId = $null
  $cmd = $null
  if (Test-Path $assocKey) {
    $progId = (Get-Item $assocKey).GetValue('')
    $cmdKey = "HKCU:\Software\Classes\$progId\shell\open\command"
    if (Test-Path $cmdKey) { $cmd = (Get-Item $cmdKey).GetValue('') }
  }
  $cmdLooksRight = ($cmd -and ($cmd -like "*$installedExe*") -and ($cmd -like '*%1*'))
  Emit 'registry-fmm-assoc' ($cmdLooksRight -and (Test-Path $assocKey)) @{
    assocKey = $assocKey
    progId = $progId
    openCommand = $cmd
    expectedExe = $installedExe
  }

  # ------------------------------------------------------------ 4. 双击 .fmm 真的被打开
  # 夹具：与 probe-startup-arg.ps1 同构的最小 .fmm
  $fixture = Join-Path $reports 'tmp-m4-open.fmm'
  $leaf = [System.IO.Path]::GetFileName($fixture)
  # 夹具结构照抄 M2 验收里「确证能还原」的那份（reports\cdp-verify-m2.cjs 第 99-108 行）：
  #   nodeData 是**单个根节点**（不是 {root:{...}} 映射），且**不要**写 style ——
  #   Latte 主题的根节点是深底白字，夹具若写 style.color=#333333 就变成深底深字（文字看不见）。
  # 这一条是本轮真机截图抓出来的：标题判据当时是绿的，但画面上节点是空的。
  $fixtureJson = [ordered]@{
    nodeData = [ordered]@{
      id = 'root'; topic = 'M4 Install Probe'
      children = @(
        [ordered]@{ id = 'c1'; topic = 'M4 打开验证' },
        [ordered]@{ id = 'c2'; topic = 'M4 安装验证' }
      )
    }
  }
  ($fixtureJson | ConvertTo-Json -Depth 12 -Compress) | Out-File -LiteralPath $fixture -Encoding utf8 -NoNewline

  Stop-App
  $launchErr = $null
  try {
    Start-Process -FilePath $fixture -ErrorAction Stop | Out-Null
  } catch {
    $launchErr = $_.Exception.Message
  }

  # 轮询：等「进程来自安装目录 + 窗口标题含文件名」同时成立
  $openDetail = @{ launchError = $launchErr; fixture = $fixture }
  $openPass = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $procs = Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue
    foreach ($proc in $procs) {
      $path = ''
      try { $path = $proc.Path } catch { $path = '<no access>' }
      $title = ''
      try { $title = $proc.MainWindowTitle } catch { $title = '' }
      $openDetail.procPath = $path
      $openDetail.windowTitle = $title
      $openDetail.pid = $proc.Id
      if ($path -eq $installedExe -and $title -like "*$leaf*") { $openPass = $true; break }
    }
    if ($openPass) { break }
  }
  Emit 'double-click-opens' $openPass $openDetail
  Stop-App

  # ------------------------------------------------------------ 5. 卸载 → 6. 重装
  if (-not $SkipUninstallCycle) {
    $ucode = $null
    if (Test-Path -LiteralPath $uninstaller) {
      $up = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru -Wait
      $ucode = $up.ExitCode
    }
    # 轮询等目录真的消失
    $gone = $false
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 500
      if (-not (Test-Path -LiteralPath $installedExe)) { $gone = $true; break }
    }
    # 轮询等 .fmm 扩展名键真的消失（上游 APP_UNASSOCIATE 只删 progid 键，扩展名键要靠 POSTUNINSTALL 钩子补刀）
    $assocGone = $false
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 500
      if (-not (Test-Path $assocKey)) { $assocGone = $true; break }
    }
    $progIdGone = -not (Test-Path 'HKCU:\Software\Classes\FluxMindmap Map')
    Emit 'uninstall' (($gone) -and ($assocGone) -and ($progIdGone) -and ($ucode -eq 0)) @{
      exitCode = $ucode
      installDirRemoved = $gone
      assocKeyRemoved = $assocGone
      progIdKeyRemoved = $progIdGone
    }

    $rcode = Install-Package $Installer
    Start-Sleep -Milliseconds 1200
    $reHash = Get-Sha256 $installedExe
    $reProgId = $null
    if (Test-Path $assocKey) { $reProgId = (Get-Item $assocKey).GetValue('') }
    Emit 'reinstall' (($rcode -eq 0) -and (Test-Path -LiteralPath $installedExe) -and ($reHash -eq $instHash) -and ($reProgId -eq 'FluxMindmap Map')) @{
      exitCode = $rcode
      installedSha256 = $reHash
      expectedSha256 = $instHash
      assocKeyPresent = (Test-Path $assocKey)
      progId = $reProgId
    }
  }
}

$failed = @($results | Where-Object { -not $_.pass }).Count
$summary = [ordered]@{ summary = $true; total = $results.Count; failed = $failed }
(($results | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 6 }) + ($summary | ConvertTo-Json -Compress -Depth 6)) -join "`n" |
  Out-File -LiteralPath (Join-Path $reports 'm4-install-verify.jsonl') -Encoding utf8
Write-Output ($summary | ConvertTo-Json -Compress -Depth 6)

exit ($(if ($failed -gt 0) { 1 } else { 0 }))
