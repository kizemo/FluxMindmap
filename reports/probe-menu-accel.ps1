# M2 验收取证（菜单加速键侧）：用 Windows 真实键盘事件发 Ctrl+N，
# 验证「原生菜单加速键 → 菜单事件 → 前端动作 → 窗口标题」这条链路真的通。
#
# 为什么不走 CDP：交付版不带调试端口（additionalBrowserArgs 已移除），
# 而「新建」这个动作会把窗口标题改成 "● 新导图 — FluxMindmap"，
# 直接读窗口标题就能判定，不需要打开调试端口。
#
# 用法: pwsh -File reports\probe-menu-accel.ps1
# 输出: 控制台输出 + reports\m2-accel-send.json

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinAccel {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
}
"@

$proc = Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) {
  Write-Output '{"error":"fluxmindmap window not found"}'
  exit 2
}

$hwnd = $proc.MainWindowHandle
$titleBefore = $proc.MainWindowTitle

[WinAccel]::ShowWindow($hwnd, 9) | Out-Null   # SW_RESTORE
[WinAccel]::BringWindowToTop($hwnd) | Out-Null
[WinAccel]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 1200

$isForeground = ([WinAccel]::GetForegroundWindow() -eq $hwnd)

# Ctrl+N 对应「文件 → 新建」。选它是因为它不弹任何系统对话框，
# 点了也不会把流程卡住（打开/保存会弹原生对话框，无法自动关）。
[System.Windows.Forms.SendKeys]::SendWait('^n')
Start-Sleep -Seconds 3

$proc.Refresh()
$titleAfter = $proc.MainWindowTitle
# 「新建」之后标题会带上未保存标记 ●（文件名仍是「未命名」，因为还没存过盘），
# 标题变了且带 ● 就说明快捷键/菜单动作真的走到了前端。
$pass = ($titleAfter -ne $titleBefore) -and ($titleAfter -like '*●*')

$result = [ordered]@{
  hwnd = $hwnd.ToInt64()
  foregroundBefore = $isForeground
  sentKey = 'Ctrl+N'
  titleBefore = $titleBefore
  titleAfter = $titleAfter
  pass = $pass
}
$json = $result | ConvertTo-Json -Depth 4
Set-Content -Path 'F:\soft\00selfmade\FluxMindmap\reports\m2-accel-send.json' -Value $json -Encoding utf8
Write-Output $json
if ($pass) { exit 0 } else { exit 1 }
