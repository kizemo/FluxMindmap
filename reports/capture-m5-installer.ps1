# 抓 NSIS 安装器关键页面的像素证据
#
# 目的（两项，都是「应该能」必须变成「看见了」）：
#   1) 许可证页真的显示 MIT 全文
#      （实测结论：NSIS 的 LicenseData 是【编译期】指令，makensis 编译时就把 ${LICENSE}
#        指向的文件读进安装包文本表，所以上游模板直接用构建机路径就是对的，
#        不需要（也不能）再 File 进包——NSIS 的 File 指令不允许出现在顶层。）
#   2) 目录页的默认安装路径就是 D:\Program Files\fluxmindmap
#
# 做法：先静默卸载清场（避免上游的「重装/卸载」自定义页挡住目录页），
#       再交互式启动安装器 → 翻页 → 逐页 PrintWindow 抓图 → 取消。
#
# 用法: pwsh -File reports\capture-m5-installer.ps1
# 退出码 0 = 抓到页；1 = 没抓到。

param(
  [string]$Installer = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe',
  [string]$OutDir = 'F:\soft\00selfmade\FluxMindmap\reports'
)

$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Win32Cap {
  [DllImport("user32.dll", SetLastError=true)] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
'@

$log = Join-Path $OutDir 'm5-installer-capture.log'
function Log($m) { "$((Get-Date).ToString('HH:mm:ss'))|$m" | Out-File -LiteralPath $log -Encoding utf8 -Append; Write-Output $m }

# ---------------------------------------------------------------- 0. 清场
$rec = 'HKCU:\Software\kizemo\FluxMindmap'
$prev = $null
if (Test-Path -LiteralPath $rec) { $prev = (Get-Item -LiteralPath $rec).GetValue('') }
if ($prev) {
  $un = Join-Path $prev 'uninstall.exe'
  if (Test-Path -LiteralPath $un) {
    $p = Start-Process -FilePath $un -ArgumentList '/S' -PassThru -Wait
    Log "uninstall|exit=$($p.ExitCode)|dir=$prev"
  }
  foreach ($k in @('HKCU\Software\kizemo\FluxMindmap', 'HKCU\Software\Classes\.fmm', 'HKCU\Software\Classes\FluxMindmap Map')) {
    & reg.exe delete $k /f 2>&1 | Out-Null
  }
  Log "cleared|prev=$prev"
} else {
  Log 'cleared|nothing-installed'
}

# ---------------------------------------------------------------- 1. 启动交互式安装器
$proc = Start-Process -FilePath $Installer -PassThru
Log "started|pid=$($proc.Id)"

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 500
  $proc.Refresh()
  if ($proc.MainWindowHandle -ne [IntPtr]::Zero) { $hwnd = $proc.MainWindowHandle; break }
}
if ($hwnd -eq [IntPtr]::Zero) {
  Log 'FAIL|no-window'
  try { $proc.Kill() } catch { }
  exit 1
}
Log "window|hwnd=$hwnd|title=$($proc.MainWindowTitle)"

function Save-Shot([string]$name) {
  $path = Join-Path $OutDir ("m5-installer-$name.png")
  $r = New-Object Win32Cap+RECT
  [void][Win32Cap]::GetWindowRect($hwnd, [ref]$r)
  $w = $r.Right - $r.Left; $h = $r.Bottom - $r.Top
  if ($w -le 0 -or $h -le 0) { Log "shot|$name|FAIL|size=$w x $h"; return $false }
  # 本进程是 DPI-unaware，GetWindowRect 给的是【逻辑】坐标；位图必须按窗口 DPI 放大，
  # 否则 PrintWindow 只画得下左上角一块（本机 DPI 168 / scale 1.75）。——同 M4 已验证做法
  $dpi = [Win32Cap]::GetDpiForWindow($hwnd)
  if ($dpi -le 0) { $dpi = 96 }
  $scale = $dpi / 96.0
  $pw = [int][Math]::Round($w * $scale); $ph = [int][Math]::Round($h * $scale)
  $bmp = New-Object Drawing.Bitmap $pw, $ph
  $g = [Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  $ok = [Win32Cap]::PrintWindow($hwnd, $hdc, 2)
  $g.ReleaseHdc($hdc); $g.Dispose()
  $bmp.Save($path, [Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Log "shot|$name|ok=$ok|dpi=$dpi|logical=${w}x${h}|bmp=${pw}x${ph}|bytes=$((Get-Item -LiteralPath $path).Length)|title=$($proc.MainWindowTitle)"
  return $true
}

[void][Win32Cap]::SetForegroundWindow($hwnd)
Start-Sleep -Milliseconds 800
[void](Save-Shot 'page0-welcome')

# 翻到许可证页
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 1800
[void](Save-Shot 'page1-license')

# 翻到目录页
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 1800
[void](Save-Shot 'page2-dir')

# 取消安装（目录页按 ESC = 取消，不会真的装）
[System.Windows.Forms.SendKeys]::SendWait('{ESC}')
Start-Sleep -Milliseconds 2000
$proc.Refresh()
if (-not $proc.HasExited) {
  Log 'cancelling-by-kill'
  try { $proc.Kill() } catch { }
}
Start-Sleep -Milliseconds 500
$still = Test-Path -LiteralPath 'D:\Program Files\fluxmindmap'
Log "after-cancel|dirStillExists=$still"
exit 0
