# M3 取证：命令行参数里的 .fmm 是否被真正打开（文件关联的核心链路）。
#
# 安装器会写注册表，让双击 .fmm 变成 `fluxmindmap.exe "<path>"`。本机未做 NSIS 打包，
# 注册表那一半无法验证；这里验证它的落点：带路径启动时，程序是否打开该文件。
#
# 用法: pwsh -File reports\probe-startup-arg.ps1 [-Exe <path>] [-WithCdp] [-OutFile <name>]
#   -WithCdp 仅在带调试端口的验收版上用，额外验证 take_startup_file 只消费一次。
# 退出码 0 = 通过；1 = 未通过。

param(
  [string]$Exe = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe',
  [switch]$WithCdp,
  [string]$OutFile = 'm4-startup.jsonl'
)

$ErrorActionPreference = 'Continue'
$reports = 'F:\soft\00selfmade\FluxMindmap\reports'
$mapFile = Join-Path $reports 'tmp-m3-startup.fmm'
$marker = 'M3 Startup Arg Probe'
$results = @()

function Emit($name, $pass, $detail) {
  $script:results += [ordered]@{ item = $name; pass = $pass; detail = $detail }
  Write-Output ($script:results[-1] | ConvertTo-Json -Compress -Depth 5)
}

# 造夹具：一个只有根节点的最小导图（nodeData 是 Record<id, NodeObj>）
$fixture = [ordered]@{
  nodeData = [ordered]@{
    'root' = [ordered]@{
      id         = 'root'
      topic      = $marker
      root       = $true
      children   = @()
      direction  = 0
      expanded   = $true
      style      = [ordered]@{ fontSize = '16'; color = '#333333'; background = '#ffffff' }
    }
  }
  arrows    = @()
  summaries = @()
  direction = 0
  theme     = [ordered]@{
    name    = 'Latte'
    palette = @('#4964d8', '#6a71f0')
    cssVar  = [ordered]@{ '--node-color' = '#333333'; '--bgcolor' = '#ffffff' }
  }
  layout    = 'mind'
}
($fixture | ConvertTo-Json -Depth 12 -Compress) | Out-File -LiteralPath $mapFile -Encoding utf8 -NoNewline

if (-not (Test-Path -LiteralPath $Exe)) {
  Emit 'startup-arg' $false @{ reason = "exe not found: $Exe" }
} else {
  Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Milliseconds 800

  $p = Start-Process -FilePath $Exe -ArgumentList "`"$mapFile`"" -WorkingDirectory 'F:\soft\00selfmade\FluxMindmap' -PassThru
  $leaf = [System.IO.Path]::GetFileName($mapFile)

  # 窗口先出现、标题后更新，所以必须在标题里等到文件名的痕迹；等不到就判红。
  $title = ''
  $hits = @()
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    $proc = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
    if (-not $proc) { $hits += "process exited at ${i}" ; break }
    $t = $proc.MainWindowTitle
    if ($t) {
      if ($hits.Count -eq 0 -or $hits[-1] -ne $t) { $hits += $t }
      if ($t -like "*$leaf*") { $title = $t; break }
      $title = $t
    }
  }
  Emit 'startup-arg' ($title -like "*$leaf*") @{ expectedLeaf = $leaf; windowTitle = $title; pid = $p.Id; titleHistory = $hits }

  if ($WithCdp) {
    # 轮询代替固定 sleep。
    # 先只读 appState.path（不消费 startup 槽），等路径落成目标文件；
    # 再取一次 take_startup_file，断言它已被应用消费掉（应为 null）。
    # 表达式返回**对象**而非 JSON 字符串：cdp-eval.cjs 会对返回值再 JSON.stringify 一次，
    # 若这里返回字符串，PowerShell 侧 ConvertFrom-Json 只能得到字符串，.path/.take 恒为 null。
    $exprPath = "(async()=>({path: __fm.state().path}))()"
    $exprTake = "(async()=>({take: await __TAURI_INTERNALS__.invoke('take_startup_file'), path: __fm.state().path}))()"
    $state = $null
    $raw2 = ''
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 1000
      $raw = & node (Join-Path $reports 'cdp-eval.cjs') $exprPath 2>&1
      if ($LASTEXITCODE -ne 0) { $raw2 = "$raw"; continue }
      try {
        $o = $raw | ConvertFrom-Json
        $state = $o
        if ("$($o.path)" -like "*$leaf*") { break }
      } catch { $raw2 = "unparsable cdp output: $raw" }
    }
    if ("$($state.path)" -like "*$leaf*") {
      $raw2 = & node (Join-Path $reports 'cdp-eval.cjs') $exprTake 2>&1
      $code = $LASTEXITCODE
      if ($code -eq 0) {
        try {
          $obj = $raw2 | ConvertFrom-Json
          Emit 'startup-one-shot' ($null -eq $obj.take -and "$($obj.path)" -like "*$leaf*") @{ take = $obj.take; statePath = $obj.path }
        } catch {
          Emit 'startup-one-shot' $false @{ reason = 'unparsable cdp output'; raw = "$raw2" }
        }
      } else {
        Emit 'startup-one-shot' $false @{ reason = 'cdp unreachable'; raw = "$raw2" }
      }
    } else {
      Emit 'startup-one-shot' $false @{ reason = 'state.path never matched leaf'; statePath = "$($state.path)"; raw = "$raw2" }
    }
  }
}

$failed = @($results | Where-Object { -not $_.pass }).Count
$summary = [ordered]@{ summary = $true; total = $results.Count; failed = $failed }
(($results | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 5 }) + ($summary | ConvertTo-Json -Compress -Depth 5)) -join "`n" |
  Out-File -LiteralPath (Join-Path $reports $OutFile) -Encoding utf8
Write-Output ($summary | ConvertTo-Json -Compress -Depth 5)

exit ($(if ($failed -gt 0) { 1 } else { 0 }))