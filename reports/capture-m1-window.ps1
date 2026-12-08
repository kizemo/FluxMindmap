# 启动 FluxMindmap exe，按窗口真实 DPI 抓取完整窗口像素。
# 关键点：GetWindowRect 在非 DPI 感知进程里返回的是「虚拟化逻辑坐标」，
# 而 PrintWindow 按设备像素绘制，直接用它建位图会只截到窗口左上角一块，
# 看上去像「导图跑偏」。所以这里用 GetDpiForWindow 换算成物理尺寸再建位图。
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$code = @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class Cap3 {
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
[void][Cap3]::GetUserObjectInformation([Cap3]::GetThreadDesktop(0), 2, $sb, 256, [ref]$len)
Write-Output ("DESKTOP=" + $sb.ToString())

$exe = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe'
$out = 'F:\soft\00selfmade\FluxMindmap\reports\m1-window.png'

$p = Start-Process -FilePath $exe -PassThru
Start-Sleep -Seconds 9
$p.Refresh()
$hwnd = $p.MainWindowHandle
if ($hwnd -eq [IntPtr]::Zero) { Stop-Process -Id $p.Id -Force; throw "no main window" }
[void][Cap3]::SetForegroundWindow($hwnd)
Start-Sleep -Milliseconds 1200

$r = New-Object Cap3+RECT
[void][Cap3]::GetWindowRect($hwnd, [ref]$r)
$lw = $r.Right - $r.Left
$lh = $r.Bottom - $r.Top
$dpi = [Cap3]::GetDpiForWindow($hwnd)
$scale = $dpi / 96.0
$w = [int][Math]::Round($lw * $scale)
$h = [int][Math]::Round($lh * $scale)
Write-Output ("LOGICAL_SIZE=$lw x $lh  DPI=$dpi  SCALE=$scale  BITMAP=$w x $h")

$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::White)
$hdc = $g.GetHdc()
$ok = [Cap3]::PrintWindow($hwnd, $hdc, 2)
$g.ReleaseHdc($hdc)
$g.Dispose()
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output ("PRINTWINDOW_OK=" + $ok)
Write-Output ("PNG=" + $out + " SIZE=" + (Get-Item -LiteralPath $out).Length)

[void]$p.CloseMainWindow()
if (-not $p.WaitForExit(8000)) { Stop-Process -Id $p.Id -Force }
Write-Output "CLOSED=1"
