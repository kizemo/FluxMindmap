# M4 取证：对「NSIS 安装后的」exe 打开 .fmm，抓窗口像素，证明安装件真的把文件内容渲染出来。
#
# 为什么不走 CDP：本机 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS 对 WebView2 158 不生效
# （见 docs/handoff-m1.md 坑 10），开调试端口必须改 tauri.conf.json 重新构建，
# 而重新构建出来的二进制与交付安装包内那份字节不同 —— 等于测的不是交付物。
# 改用「真实安装件 + 真实启动参数路径 + 真实像素」做证。
#
# 判别力设计：
#   同一台机器、同一个安装件，抓两份图 —— 一份「带 .fmm 启动参数」、一份「不带」。
#   只取**画布区**（裁掉标题栏与菜单栏，否则标题文字本身就含文件名，会造成假差异）求 SHA256：
#   两个画布哈希**必须不同** ⇒ 画布内容由文件内容决定 ⇒ 文件真的被加载并渲染了。
#   若哈希相同 ⇒ 文件没被加载（应用忽略启动参数或解析失败）——这是能判红的判据。
#
# 抓屏用 PrintWindow（不依赖屏幕是否可见），并按窗口真实 DPI 换算位图尺寸。
param(
  [string]$Fixture = 'F:\soft\00selfmade\FluxMindmap\reports\tmp-m4-open.fmm',
  [string]$Out = 'F:\soft\00selfmade\FluxMindmap\reports\m4-install-window.png',
  [string]$Label = 'with-file'
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$code = @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class Cap4 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetThreadDesktop(uint t);
  [DllImport("user32.dll")] public static extern bool GetUserObjectInformation(IntPtr h, int i, StringBuilder p, int n, out int len);
}
"@
Add-Type -TypeDefinition $code -Language CSharp

# 抓屏前先确认当前线程在 Default 桌面：影刀虚拟桌面上抓到的是失真画面
$sb = New-Object System.Text.StringBuilder 256
$len = 0
[void][Cap4]::GetUserObjectInformation([Cap4]::GetThreadDesktop(0), 2, $sb, 256, [ref]$len)
Write-Output ("DESKTOP=" + $sb.ToString())

$exe = Join-Path $env:LOCALAPPDATA 'FluxMindmap\fluxmindmap.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "installed exe missing: $exe" }

Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

# 等价于资源管理器里双击 .fmm：把文件作为启动参数交给已安装 exe
if ($Label -eq 'with-file') {
  if (-not (Test-Path -LiteralPath $Fixture)) { throw "fixture missing: $Fixture" }
  $p = Start-Process -FilePath $exe -ArgumentList "`"$Fixture`"" -PassThru
} else {
  $p = Start-Process -FilePath $exe -PassThru
}
Start-Sleep -Seconds 9
$p.Refresh()
$hwnd = $p.MainWindowHandle
if ($hwnd -eq [IntPtr]::Zero) { Stop-Process -Id $p.Id -Force; throw 'no main window' }
Write-Output ("TITLE=" + $p.MainWindowTitle)
Write-Output ("PROC=" + $p.Path)
[void][Cap4]::SetForegroundWindow($hwnd)
Start-Sleep -Milliseconds 1200

$r = New-Object Cap4+RECT
[void][Cap4]::GetWindowRect($hwnd, [ref]$r)
$lw = $r.Right - $r.Left
$lh = $r.Bottom - $r.Top
$dpi = [Cap4]::GetDpiForWindow($hwnd)
$scale = $dpi / 96.0
$w = [int][Math]::Round($lw * $scale)
$h = [int][Math]::Round($lh * $scale)
Write-Output ("LOGICAL_SIZE=$lw x $lh DPI=$dpi SCALE=$scale BITMAP=$w x $h")

$bmp = New-Object System.Drawing.Bitmap $w, $h
$gfx = [System.Drawing.Graphics]::FromImage($bmp)
$gfx.Clear([System.Drawing.Color]::White)
$hdc = $gfx.GetHdc()
$ok = [Cap4]::PrintWindow($hwnd, $hdc, 2)
$gfx.ReleaseHdc($hdc)
$gfx.Dispose()

# 客观像素统计：非白像素占比 / 不同颜色数 / 主题色像素数（每 2 px 采样一次）
$nonWhite = 0
$accent = 0
$colors = New-Object 'System.Collections.Generic.HashSet[int]'
$rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
$data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$stride = $data.Stride
$bytes = New-Object byte[] ($stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
$bmp.UnlockBits($data)
for ($y = 0; $y -lt $h; $y += 2) {
  $row = $y * $stride
  for ($x = 0; $x -lt $w; $x += 2) {
    $i = $row + $x * 4
    $bb = $bytes[$i]; $gg = $bytes[$i + 1]; $rr = $bytes[$i + 2]
    if (-not ($rr -gt 245 -and $gg -gt 245 -and $bb -gt 245)) { $nonWhite++ }
    [void]$colors.Add(($rr -shl 16) -bor ($gg -shl 8) -bor $bb)
    if (($rr -gt 55 -and $rr -lt 135) -and ($gg -gt 75 -and $gg -lt 155) -and ($bb -gt 185 -and $bb -lt 250)) { $accent++ }
  }
}
$sampled = [int]([Math]::Ceiling($w / 2) * [Math]::Ceiling($h / 2))

$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)

# 画布区：裁掉标题栏 + 菜单栏（标题里就含文件名，留着会造成假差异）
$cropTop = 200
$canvas = New-Object System.Drawing.Bitmap $w, ($h - $cropTop)
$cg = [System.Drawing.Graphics]::FromImage($canvas)
$cg.DrawImage($bmp, (New-Object System.Drawing.Rectangle 0, 0, $w, ($h - $cropTop)), (New-Object System.Drawing.Rectangle 0, $cropTop, $w, ($h - $cropTop)), [System.Drawing.GraphicsUnit]::Pixel)
$cg.Dispose()
$canvasPath = [System.IO.Path]::ChangeExtension($Out, '.canvas.png')
$canvas.Save($canvasPath, [System.Drawing.Imaging.ImageFormat]::Png)
$canvasHash = (Get-FileHash -LiteralPath $canvasPath -Algorithm SHA256).Hash
$canvas.Dispose()
$bmp.Dispose()

Write-Output ("PRINTWINDOW_OK=$ok")
Write-Output ("PNG=$Out SIZE=" + (Get-Item -LiteralPath $Out).Length)
Write-Output ("CANVAS_PNG=$canvasPath CANVAS_SHA256=$canvasHash")
Write-Output ("SAMPLED=$sampled NONWHITE=$nonWhite NONWHITE_RATIO=" + [Math]::Round($nonWhite / $sampled, 4) + " DISTINCT_COLORS=" + $colors.Count + " ACCENT_PX=$accent")

[void]$p.CloseMainWindow()
if (-not $p.WaitForExit(8000)) { Stop-Process -Id $p.Id -Force }
Write-Output 'CLOSED=1'
