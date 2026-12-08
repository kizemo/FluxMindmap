# M6 真机验收：installMode = perMachine（机器级安装）
#
# 与 M5 的差别（本轮核心）：
#   M5 = currentUser（HKCU，无 UAC 弹窗，装 %LOCALAPPDATA%）
#   M6 = perMachine（HKLM，RequestExecutionLevel admin，装 D:\Program Files\fluxmindmap）
#
# 关键语义变化（都由 NSIS 的 SHELL_CONTEXT / SHCTX 根键驱动）：
#   - 安装目录记录：HKLM\Software\kizemo\FluxMindmap（M5 是 HKCU）
#   - .fmm 关联：    HKLM\Software\Classes\.fmm（M5 是 HKCU）
#   - 卸载键：      HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\FluxMindmap
#   - 开始菜单：    All Users（%ProgramData%\...\Programs，M5 是 %APPDATA%\...）
#   - HKCU 下必须**没有**这些键 —— 这正是 perMachine「机器级」的判据
#
# 场景：
#   S1 清场 → 全新安装 → 落 D:\Program Files\fluxmindmap（HKLM 记账）
#   S2 重装 → 仍同一路径（原地覆盖，不搬家）
#   S3 双击 .fmm 真被打开（走机器级关联）
#   S4 卸载 → 目录消失、HKLM 键清干净、.fmm 扩展名键不残留
#
# 判据全部取自系统真实状态，不做「应该能」式推断。
#
# 用法: pwsh -File reports\m6-install-verify.ps1 [-Installer <path>]
# 退出码 0 = 全部通过；1 = 有失败项。

param(
  [string]$Installer = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe',
  [string]$FreshDir = 'D:\Program Files\fluxmindmap',
  [string]$FallbackDir = 'C:\Program Files\fluxmindmap',
  [string]$SevenZip = 'C:\Program Files\7-Zip\7z.exe',
  [string]$GeneratedNsi = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\nsis\x64\installer.nsi'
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
  $tmp = Join-Path $env:TEMP ('fm6-payload-' + [System.Guid]::NewGuid().ToString('N'))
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
    try { [System.IO.Directory]::Delete($tmp, $true) } catch { }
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
  # perMachine：NSIS 模板用 SHCTX 写 HKLM\Software\kizemo\FluxMindmap 的默认值（$INSTDIR）
  $k = 'HKLM:\Software\kizemo\FluxMindmap'
  if (Test-Path -LiteralPath $k) {
    $v = (Get-Item -LiteralPath $k).GetValue('')
    if ($v) { return [string]$v }
  }
  return $null
}

function Get-HkcuRecordedInstallDir {
  $k = 'HKCU:\Software\kizemo\FluxMindmap'
  if (Test-Path -LiteralPath $k) {
    $v = (Get-Item -LiteralPath $k).GetValue('')
    if ($v) { return [string]$v }
  }
  return $null
}

function Remove-RegKey([string]$key) {
  # 用 reg.exe 删（不依赖 Remove-Item 的 provider 行为）
  & reg.exe delete $key /f 2>&1 | Out-Null
}

function Clear-RecordedInstallKeys {
  foreach ($k in @(
      'HKLM\Software\kizemo\FluxMindmap',
      'HKCU\Software\kizemo\FluxMindmap',
      'HKLM\Software\Classes\.fmm',
      'HKCU\Software\Classes\.fmm',
      'HKLM\Software\Classes\FluxMindmap Map',
      'HKCU\Software\Classes\FluxMindmap Map'
    )) { Remove-RegKey $k }
}

function Wait-DirGone([string]$dir, [int]$seconds = 30) {
  for ($i = 0; ($i -lt ($seconds * 2)); $i++) {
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
  Emit 'installer-exists' $true @{ path = $Installer; bytes = $ih.Length; sha256 = (Get-Sha256 $Installer); mtime = $ih.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss') }

  $pkg = Get-PackageListing $Installer $SevenZip
  $hasBootstrapper = @($pkg | Where-Object { $_ -match 'Webview2Setup' }).Count -gt 0
  $hasNotices = @($pkg | Where-Object { $_ -match 'THIRD-PARTY-NOTICES' }).Count -gt 0
  Emit 'package-payload' (($hasBootstrapper) -and ($hasNotices)) @{
    webview2BootstrapperInPackage = $hasBootstrapper
    thirdPartyNoticesInPackage = $hasNotices
    fileCount = $pkg.Count
    entries = ($pkg | Select-Object -First 40)
  }

  # ---------------- 生成的 installer.nsi：确认 installMode 真的落到 perMachine
  $nsi = $null
  $modeOk = $false; $elevOk = $false
  if (Test-Path -LiteralPath $GeneratedNsi) {
    $nsi = Get-Content -LiteralPath $GeneratedNsi -Raw
    $modeOk = ($nsi -match '!define INSTALLMODE "perMachine"')
    $elevOk = ($nsi -match '(?s)!if "\$\{INSTALLMODE\}" == "perMachine"\s*\r?\n\s*RequestExecutionLevel admin')
  }
  Emit 'nsis-installmode-permachine' ($modeOk -and $elevOk) @{
    generatedNsi = $GeneratedNsi
    installModeDefine = $(if ($nsi -match '!define INSTALLMODE "([a-zA-Z]+)"') { $Matches[1] } else { $null })
    requestExecutionLevelAdmin = $elevOk
  }

  # ================================================================ S0 清场
  # M5 遗留：currentUser 装过（HKCU），且 D:\Program Files\fluxmindmap 可能还在。
  # perMachine 的键在 HKLM，两者互不干扰，但 .fmm 扩展名键如果两处都在，
  # 双击时 HKCU 的旧值优先级更高 ⇒ 会打开旧路径的程序 ⇒ 必须先清干净。
  Stop-App
  $legacyDir = Get-HkcuRecordedInstallDir
  $legacyUninstall = $null
  if ($legacyDir) {
    $legacyUninstall = Join-Path $legacyDir 'uninstall.exe'
    if (Test-Path -LiteralPath $legacyUninstall) {
      $lp = Start-Process -FilePath $legacyUninstall -ArgumentList '/S' -PassThru -Wait
      $legacyExit = $lp.ExitCode
    } else { $legacyExit = $null }
  } else { $legacyExit = $null }
  Start-Sleep -Milliseconds 800
  $machineDir = Get-RecordedInstallDir
  $machineUninstall = $null
  if ($machineDir) {
    $machineUninstall = Join-Path $machineDir 'uninstall.exe'
    if (Test-Path -LiteralPath $machineUninstall) {
      $mp = Start-Process -FilePath $machineUninstall -ArgumentList '/S' -PassThru -Wait
      $machineExit = $mp.ExitCode
    } else { $machineExit = $null }
  } else { $machineExit = $null }
  Start-Sleep -Milliseconds 800
  Clear-RecordedInstallKeys
  $residual = @()
  foreach ($d in @($FreshDir, $FallbackDir, (Join-Path $env:LOCALAPPDATA 'FluxMindmap'))) {
    if ($d -and (Test-Path -LiteralPath $d)) { $residual += $d }
  }
  Emit 's0-field-cleared' ($residual.Count -eq 0) @{
    legacyCurrentUserInstallDir = $legacyDir
    legacyUninstallExitCode = $legacyExit
    previousMachineInstallDir = $machineDir
    machineUninstallExitCode = $machineExit
    residualDirs = $residual
    hkcuInstallDirAfterClear = (Get-HkcuRecordedInstallDir)
    hklmInstallDirAfterClear = (Get-RecordedInstallDir)
  }

  # ================================================================ S1 全新安装 → 机器级 + D 盘
  $code1 = Install-Package $Installer
  Start-Sleep -Milliseconds 2000
  $dir1 = Get-RecordedInstallDir
  $exe1 = Join-Path $dir1 'fluxmindmap.exe'
  $expectedFresh = if (Test-Path -LiteralPath 'D:\') { $FreshDir } else { $FallbackDir }
  Emit 's1-fresh-install-machine-scope' (($code1 -eq 0) -and ($dir1 -eq $expectedFresh) -and (Test-Path -LiteralPath $exe1)) @{
    exitCode = $code1
    expectedDir = $expectedFresh
    actualDir = $dir1
    driveDExists = (Test-Path -LiteralPath 'D:\')
    exePresent = (Test-Path -LiteralPath $exe1)
    dirExists = (Test-Path -LiteralPath $dir1)
    installDirRecordedIn = 'HKLM\Software\kizemo\FluxMindmap'
  }

  # ================================================================ S2 重装 → 同一路径
  $code2 = Install-Package $Installer
  Start-Sleep -Milliseconds 1500
  $dir2 = Get-RecordedInstallDir
  $exe2 = Join-Path $dir2 'fluxmindmap.exe'
  $instHash = Get-Sha256 $exe2
  Emit 's2-reinstall-same-path' (($code2 -eq 0) -and ($dir2 -eq $dir1) -and (Test-Path -LiteralPath $exe2)) @{
    reinstallExitCode = $code2
    dirBefore = $dir1
    dirAfter = $dir2
    exePresent = (Test-Path -LiteralPath $exe2)
  }

  # ---------------- 安装出的 exe == 包内 payload
  $payload = Get-PayloadHash $Installer $SevenZip
  Emit 'installed-exe-matches-payload' (($null -ne $payload.hash) -and ($instHash -eq $payload.hash)) @{
    installedSha256 = $instHash
    payloadSha256 = $payload.hash
    payloadPath = $payload.path
    payloadError = $payload.error
  }

  # ---------------- 第三方声明随安装落地
  $notices = Join-Path $dir2 'THIRD-PARTY-NOTICES.txt'
  $nb = if (Test-Path -LiteralPath $notices) { (Get-Item -LiteralPath $notices).Length } else { 0 }
  Emit 'third-party-notices-installed' (Test-Path -LiteralPath $notices) @{ path = $notices; bytes = $nb }

  # ---------------- 开始菜单快捷方式（perMachine ⇒ All Users）
  $allUsersPrograms = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'
  $userPrograms = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  $startMenuCandidates = @(
    (Join-Path $allUsersPrograms 'FluxMindmap\FluxMindmap.lnk'),
    (Join-Path $allUsersPrograms 'FluxMindmap.lnk'),
    (Join-Path $userPrograms 'FluxMindmap\FluxMindmap.lnk'),
    (Join-Path $userPrograms 'FluxMindmap.lnk')
  )
  $startMenu = $startMenuCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  $inAllUsers = $false
  if ($startMenu) { $inAllUsers = $startMenu.StartsWith($allUsersPrograms, [System.StringComparison]::OrdinalIgnoreCase) }
  Emit 'start-menu-shortcut-all-users' (([bool]$startMenu) -and $inAllUsers) @{
    path = $startMenu
    inAllUsers = $inAllUsers
    allUsersRoot = $allUsersPrograms
    candidates = $startMenuCandidates
  }

  # ---------------- 卸载器存在
  $uninstaller = Join-Path $dir2 'uninstall.exe'
  Emit 'uninstaller-present' (Test-Path -LiteralPath $uninstaller) @{ path = $uninstaller }

  # ---------------- .fmm 机器级关联
  $assocKey = 'HKLM:\Software\Classes\.fmm'
  $progId = $null; $cmd = $null
  if (Test-Path $assocKey) {
    $progId = (Get-Item $assocKey).GetValue('')
    $cmdKey = "HKLM:\Software\Classes\$progId\shell\open\command"
    if (Test-Path $cmdKey) { $cmd = (Get-Item $cmdKey).GetValue('') }
  }
  $cmdLooksRight = ($cmd -and ($cmd -like "*$exe2*") -and ($cmd -like '*%1*'))
  Emit 'registry-fmm-assoc-machine-scope' (($cmdLooksRight) -and (Test-Path $assocKey)) @{
    assocKey = $assocKey; progId = $progId; openCommand = $cmd; expectedExe = $exe2
  }

  # ---------------- HKCU 下必须没有机器级该有的键
  $hkcuAssoc = Test-Path 'HKCU:\Software\Classes\.fmm'
  $hkcuInstall = Test-Path 'HKCU:\Software\kizemo\FluxMindmap'
  Emit 'hkcu-free-of-machine-scope-keys' ((-not $hkcuAssoc) -and (-not $hkcuInstall)) @{
    hkcuFmmAssocPresent = $hkcuAssoc
    hkcuInstallDirKeyPresent = $hkcuInstall
    note = 'perMachine 的判据：机器级键只在 HKLM，HKCU 不得残留'
  }

  # ================================================================ S3 双击 .fmm 真被打开
  $fixture = Join-Path $reports 'tmp-m6-open.fmm'
  $leaf = [System.IO.Path]::GetFileName($fixture)
  $fixtureJson = [ordered]@{
    nodeData = [ordered]@{
      id = 'root'; topic = 'M6 PerMachine Probe'
      children = @(
        [ordered]@{ id = 'c1'; topic = 'M6 机器级关联验证' },
        [ordered]@{ id = 'c2'; topic = 'M6 安装验证' }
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
      if ($path -eq $exe2 -and $title -like "*$leaf*") { $openPass = $true; break }
    }
    if ($openPass) { break }
  }
  Emit 'double-click-opens' $openPass $openDetail
  Stop-App

  # ================================================================ S4 卸载 → 清干净
  $un4 = Join-Path $dir2 'uninstall.exe'
  $ucode4 = $null
  if (Test-Path -LiteralPath $un4) {
    $up4 = Start-Process -FilePath $un4 -ArgumentList '/S' -PassThru -Wait
    $ucode4 = $up4.ExitCode
  }
  $gone4 = Wait-DirGone $dir2
  Start-Sleep -Milliseconds 800
  $assocLeft = Test-Path 'HKLM:\Software\Classes\.fmm'
  $progidLeft = Test-Path 'HKLM:\Software\Classes\FluxMindmap Map'
  $uninstKeyLeft = Test-Path 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FluxMindmap'
  $installKey = Get-RecordedInstallDir
  # 判据：关联类键必须清干净（目录 + .fmm 扩展名键 + progid 键 + 卸载注册表键）。
  # 「安装路径记录键」(HKLM\Software\kizemo\FluxMindmap) 刻意**不**要求消失——
  # 见下一项 install-location-record-kept-for-reinstall。
  Emit 'uninstall-clears-machine-scope' ((-not $assocLeft) -and (-not $progidLeft) -and (-not $uninstKeyLeft) -and $gone4) @{
    uninstallExitCode = $ucode4
    dirRemoved = $gone4
    dir = $dir2
    fmmExtensionKeyLeft = $assocLeft
    progIdKeyLeft = $progidLeft
    uninstallRegistryKeyLeft = $uninstKeyLeft
    note = '关联类键与目录必须清干净；安装路径记录键刻意保留，见下一项'
  }

  # 上游既有行为（非 perMachine 引入）：Tauri 模板只在用户勾选「删除应用数据」时
  # 才删 MANUPRODUCTKEY，静默卸载不勾 ⇒ 键保留。
  # 对照实测（M4 旧包 currentUser 模式）：卸载后 HKCU\Software\kizemo\FluxMindmap 同样残留。
  # 保留它不是脏数据，而是「卸载后重装 → 仍装同一路径」的实现基础
  # （RestorePreviousInstallLocation 读的就是这个键）。
  Emit 'install-location-record-kept-for-reinstall' ($installKey -eq $dir2) @{
    installDirKeyValueAfter = $installKey
    expectedSameAsInstallDir = $dir2
    note = '上游行为：静默卸载不勾「删除应用数据」⇒ 路径记录键保留，供重装沿用原路径'
  }

  # ================================================================ S5 卸载后重装 → 仍同一路径
  # 直接验证上面保留路径记录键的实际用途。
  $code5 = Install-Package $Installer
  Start-Sleep -Milliseconds 1500
  $dir5 = Get-RecordedInstallDir
  Emit 's5-reinstall-after-uninstall-same-path' (($code5 -eq 0) -and ($dir5 -eq $dir2) -and (Test-Path -LiteralPath (Join-Path $dir5 'fluxmindmap.exe'))) @{
    reinstallExitCode = $code5
    expectedDir = $dir2
    actualDir = $dir5
    exePresent = (Test-Path -LiteralPath (Join-Path $dir5 'fluxmindmap.exe'))
  }
}

$failed = @($results | Where-Object { -not $_.pass }).Count
$summary = [ordered]@{ summary = $true; total = $results.Count; failed = $failed }
(($results | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 6 }) + ($summary | ConvertTo-Json -Compress -Depth 6)) -join "`n" |
  Out-File -LiteralPath (Join-Path $reports 'm6-install-verify.jsonl') -Encoding utf8
Write-Output ($summary | ConvertTo-Json -Compress -Depth 6)

exit ($(if ($failed -gt 0) { 1 } else { 0 }))
