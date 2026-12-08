# M5 真机验收：安装路径策略 + M4 回归
#
# 三个路径场景（本轮新增的核心）：
#   S1 已有安装 → 覆盖安装在原路径（不跳去 D 盘）
#   S2 清场后全新安装 → D:\Program Files\fluxmindmap（若 D 盘不存在则回落 C:\Program Files\fluxmindmap）
#   S3 卸载后重装 → 仍装同一路径
#
# 判据全部取自系统真实状态：
#   - 安装目录 = NSIS 写入 HKCU\Software\kizemo\FluxMindmap 默认值的那一条
#   - 文件存在性 = 磁盘实际状态
#   - 双击打开 = 进程实际路径 + 窗口标题
# 不做「应该能」式推断。
#
# 用法: pwsh -File reports\m5-install-verify.ps1 [-Installer <path>]
# 退出码 0 = 全部通过；1 = 有失败项。

param(
  [string]$Installer = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe',
  [string]$LegacyInstaller = 'F:\soft\00selfmade\FluxMindmap\reports\m4-setup-legacy.exe',
  [string]$FreshDir = 'D:\Program Files\fluxmindmap',
  [string]$FallbackDir = 'C:\Program Files\fluxmindmap',
  [string]$SevenZip = 'C:\Program Files\7-Zip\7z.exe'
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
  # 判据不能用 target\release\fluxmindmap.exe：打包器在 makensis 取样之后又改写了 release 里的 exe。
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

function Get-PackageListing([string]$installer, [string]$sevenZip) {
  if (-not (Test-Path -LiteralPath $sevenZip)) { return @() }
  $lines = & $sevenZip l -slt $installer 2>&1
  $names = @()
  foreach ($l in $lines) { if ($l -like 'Path = *') { $names += ($l -replace '^Path = ', '') } }
  return $names
}

function Stop-App {
  Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
}

function Install-Package([string]$exe) {
  $p = Start-Process -FilePath $exe -ArgumentList '/S' -PassThru -Wait
  return $p.ExitCode
}

function Get-RecordedInstallDir {
  # NSIS 模板写的是 HKCU\Software\kizemo\FluxMindmap 的默认值（$INSTDIR）
  $k = 'HKCU:\Software\kizemo\FluxMindmap'
  if (Test-Path -LiteralPath $k) {
    $v = (Get-Item -LiteralPath $k).GetValue('')
    if ($v) { return [string]$v }
  }
  return $null
}

function Clear-RecordedInstallKeys {
  # 用 reg.exe 删（与清场步骤同源，不依赖 Remove-Item 的 provider 行为）
  foreach ($k in @('HKCU\Software\kizemo\FluxMindmap', 'HKCU\Software\Classes\.fmm', 'HKCU\Software\Classes\FluxMindmap Map')) {
    & reg.exe delete $k /f 2>&1 | Out-Null
  }
}

function Wait-DirGone([string]$dir, [int]$seconds = 30) {
  for ($i = 0; $i -lt ($seconds * 2); $i++) {
    Start-Sleep -Milliseconds 500
    if (-not (Test-Path -LiteralPath $dir)) { return $true }
  }
  return $false
}

# ---------------------------------------------------------------- 0. 安装器
if (-not (Test-Path -LiteralPath $Installer)) {
  Emit 'installer-exists' $false @{ path = $Installer }
} else {
  $ih = Get-Item -LiteralPath $Installer
  Emit 'installer-exists' $true @{ path = $Installer; bytes = $ih.Length; sha256 = (Get-Sha256 $Installer) }

  $pkg = Get-PackageListing $Installer $SevenZip
  $hasBootstrapper = @($pkg | Where-Object { $_ -match 'Webview2Setup' }).Count -gt 0
  $hasNotices = @($pkg | Where-Object { $_ -match 'THIRD-PARTY-NOTICES' }).Count -gt 0
  Emit 'package-payload' (($hasBootstrapper) -and ($hasNotices)) @{
    webview2BootstrapperInPackage = $hasBootstrapper
    thirdPartyNoticesInPackage = $hasNotices
    fileCount = $pkg.Count
    entries = ($pkg | Select-Object -First 40)
  }

  # ================================================================ S1 已有安装 → 原地覆盖
  # 夹具：先用 M4 时期的旧安装包在旧默认路径装一遍（旧包不认新路径策略），
  # 制造「机器上已有安装」的现场；再用新安装包覆盖安装，判据＝安装目录不变、不被搬到 D 盘。
  $legacy = $LegacyInstaller
  if ($legacy -and (Test-Path -LiteralPath $legacy)) {
    Stop-App
    $lcode = Install-Package $legacy
    Start-Sleep -Milliseconds 1500
    $legacyDir = Get-RecordedInstallDir
    Emit 's1-fixture-legacy-install' (($lcode -eq 0) -and ([bool]$legacyDir)) @{
      legacyInstaller = $legacy
      exitCode = $lcode
      recordedInstallDir = $legacyDir
      expectedLegacyDir = (Join-Path $env:LOCALAPPDATA 'FluxMindmap')
      note = '旧包用旧默认路径（currentUser → %LOCALAPPDATA%），用来造「已有安装」现场'
    }
  }
  $prevDir = Get-RecordedInstallDir
  if ($prevDir) {
    Stop-App
    $code1 = Install-Package $Installer
    Start-Sleep -Milliseconds 1500
    $dir1 = Get-RecordedInstallDir
    $exe1 = Join-Path $dir1 'fluxmindmap.exe'
    Emit 's1-existing-install-stays-in-place' (($code1 -eq 0) -and ($dir1 -eq $prevDir) -and (Test-Path -LiteralPath $exe1)) @{
      exitCode = $code1
      previousInstallDir = $prevDir
      afterInstallDir = $dir1
      movedToFreshDir = ($dir1 -eq $FreshDir)
      exePresent = (Test-Path -LiteralPath $exe1)
      note = '判据＝新安装包不把已有安装搬去 D 盘，仍覆盖安装在原路径'
    }
  } else {
    Emit 's1-existing-install-stays-in-place' $false @{ reason = 'no pre-existing install to restore'; legacyInstallerPresent = [bool]($legacy -and (Test-Path -LiteralPath $legacy)) }
  }

  # ================================================================ S2 清场 → 全新安装落 D 盘
  $prevDir2 = Get-RecordedInstallDir
  if ($prevDir2) {
    $un = Join-Path $prevDir2 'uninstall.exe'
    if (Test-Path -LiteralPath $un) {
      $up = Start-Process -FilePath $un -ArgumentList '/S' -PassThru -Wait
      $ucode = $up.ExitCode
    } else { $ucode = $null }
    $gone = Wait-DirGone $prevDir2
    Clear-RecordedInstallKeys
    Start-Sleep -Milliseconds 500
    Emit 's2-field-cleared' ((-not (Test-Path -LiteralPath $prevDir2)) -and ($null -eq (Get-RecordedInstallDir))) @{
      uninstallExitCode = $ucode
      dirRemoved = $gone
      recordedDirAfterClear = (Get-RecordedInstallDir)
    }
  }

  $code2 = Install-Package $Installer
  Start-Sleep -Milliseconds 1500
  $dir2 = Get-RecordedInstallDir
  $exe2 = Join-Path $dir2 'fluxmindmap.exe'
  $expectedFresh = if (Test-Path -LiteralPath 'D:\') { $FreshDir } else { $FallbackDir }
  Emit 's2-fresh-install-lands-on-target-drive' (($code2 -eq 0) -and ($dir2 -eq $expectedFresh) -and (Test-Path -LiteralPath $exe2)) @{
    exitCode = $code2
    expectedDir = $expectedFresh
    actualDir = $dir2
    driveDExists = (Test-Path -LiteralPath 'D:\')
    exePresent = (Test-Path -LiteralPath $exe2)
    dirExists = (Test-Path -LiteralPath $dir2)
  }

  # ================================================================ S3 卸载 → 重装 → 同路径
  $un2 = Join-Path $dir2 'uninstall.exe'
  $ucode2 = $null
  if (Test-Path -LiteralPath $un2) {
    $up2 = Start-Process -FilePath $un2 -ArgumentList '/S' -PassThru -Wait
    $ucode2 = $up2.ExitCode
  }
  $gone2 = Wait-DirGone $dir2
  $code3 = Install-Package $Installer
  Start-Sleep -Milliseconds 1200
  $dir3 = Get-RecordedInstallDir
  $exe3 = Join-Path $dir3 'fluxmindmap.exe'
  $instHash = Get-Sha256 $exe3
  Emit 's3-reinstall-same-path' (($code3 -eq 0) -and ($dir3 -eq $dir2) -and (Test-Path -LiteralPath $exe3)) @{
    uninstallExitCode = $ucode2
    dirRemoved = $gone2
    reinstallExitCode = $code3
    dirBefore = $dir2
    dirAfter = $dir3
    exePresent = (Test-Path -LiteralPath $exe3)
  }

  # ================================================================ M4 回归项
  # 1) 安装出的 exe == 包内 payload
  $payload = Get-PayloadHash $Installer $SevenZip
  Emit 'installed-exe-matches-payload' (($null -ne $payload.hash) -and ($instHash -eq $payload.hash)) @{
    installedSha256 = $instHash
    payloadSha256 = $payload.hash
    payloadPath = $payload.path
    payloadError = $payload.error
  }

  # 2) 第三方声明随安装落地
  $notices = Join-Path $dir3 'THIRD-PARTY-NOTICES.txt'
  $nb = if (Test-Path -LiteralPath $notices) { (Get-Item -LiteralPath $notices).Length } else { 0 }
  Emit 'third-party-notices-installed' (Test-Path -LiteralPath $notices) @{ path = $notices; bytes = $nb }

  # 3) 开始菜单快捷方式
  $programs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  $startMenuCandidates = @((Join-Path $programs 'FluxMindmap\FluxMindmap.lnk'), (Join-Path $programs 'FluxMindmap.lnk'))
  $startMenu = $startMenuCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  Emit 'start-menu-shortcut' ([bool]$startMenu) @{ path = $startMenu; candidates = $startMenuCandidates }

  # 4) 卸载器存在
  $uninstaller = Join-Path $dir3 'uninstall.exe'
  Emit 'uninstaller-present' (Test-Path -LiteralPath $uninstaller) @{ path = $uninstaller }

  # 5) .fmm 注册表关联
  $assocKey = 'HKCU:\Software\Classes\.fmm'
  $progId = $null; $cmd = $null
  if (Test-Path $assocKey) {
    $progId = (Get-Item $assocKey).GetValue('')
    $cmdKey = "HKCU:\Software\Classes\$progId\shell\open\command"
    if (Test-Path $cmdKey) { $cmd = (Get-Item $cmdKey).GetValue('') }
  }
  $cmdLooksRight = ($cmd -and ($cmd -like "*$exe3*") -and ($cmd -like '*%1*'))
  Emit 'registry-fmm-assoc' (($cmdLooksRight) -and (Test-Path $assocKey)) @{
    assocKey = $assocKey; progId = $progId; openCommand = $cmd; expectedExe = $exe3
  }

  # 6) 双击 .fmm 真被打开
  $fixture = Join-Path $reports 'tmp-m5-open.fmm'
  $leaf = [System.IO.Path]::GetFileName($fixture)
  $fixtureJson = [ordered]@{
    nodeData = [ordered]@{
      id = 'root'; topic = 'M5 Install Probe'
      children = @(
        [ordered]@{ id = 'c1'; topic = 'M5 打开验证' },
        [ordered]@{ id = 'c2'; topic = 'M5 安装验证' }
      )
    }
  }
  ($fixtureJson | ConvertTo-Json -Depth 12 -Compress) | Out-File -LiteralPath $fixture -Encoding utf8 -NoNewline
  Stop-App
  $launchErr = $null
  try { Start-Process -FilePath $fixture -ErrorAction Stop | Out-Null } catch { $launchErr = $_.Exception.Message }
  $openDetail = @{ launchError = $launchErr; fixture = $fixture }
  $openPass = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    foreach ($proc in @(Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue)) {
      $path = ''; $title = ''
      try { $path = $proc.Path } catch { $path = '<no access>' }
      try { $title = $proc.MainWindowTitle } catch { $title = '' }
      $openDetail.procPath = $path; $openDetail.windowTitle = $title; $openDetail.pid = $proc.Id
      if ($path -eq $exe3 -and $title -like "*$leaf*") { $openPass = $true; break }
    }
    if ($openPass) { break }
  }
  Emit 'double-click-opens' $openPass $openDetail
  Stop-App
}

$failed = @($results | Where-Object { -not $_.pass }).Count
$summary = [ordered]@{ summary = $true; total = $results.Count; failed = $failed }
(($results | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 6 }) + ($summary | ConvertTo-Json -Compress -Depth 6)) -join "`n" |
  Out-File -LiteralPath (Join-Path $reports 'm5-install-verify.jsonl') -Encoding utf8
Write-Output ($summary | ConvertTo-Json -Compress -Depth 6)

exit ($(if ($failed -gt 0) { 1 } else { 0 }))
