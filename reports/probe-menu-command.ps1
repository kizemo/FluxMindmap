# M2 验收取证（菜单命令侧）：直接向窗口发 WM_COMMAND（等价于点菜单项），
# 验证「原生菜单项 → 菜单事件 → 前端动作 → 窗口标题」这条链路。
#
# 为什么要单独测：SendKeys 发的 Ctrl+N 落在有焦点的 WebView2 子窗口上，
# 父窗口菜单拿不到加速键 —— 这是 WebView2 宿主里菜单加速键的已知焦点问题，
# 与「菜单项本身能不能触发」是两回事，必须拆开验。
#
# 用法: pwsh -File reports\probe-menu-command.ps1
# 输出: 控制台输出 + reports\m2-menu-command.json

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WinMenuCmd {
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  public static extern int GetMenuStringW(IntPtr hMenu, uint uIDItem, StringBuilder lpString, int cchMax, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  public const uint MF_BYPOSITION = 0x400;
  public const uint WM_COMMAND = 0x0111;
  public static string ItemText(IntPtr hMenu, int pos) {
    StringBuilder sb = new StringBuilder(512);
    int n = GetMenuStringW(hMenu, (uint)pos, sb, sb.Capacity, MF_BYPOSITION);
    return n > 0 ? sb.ToString() : "";
  }
}
"@

$proc = Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) {
  Write-Output '{"error":"fluxmindmap window not found"}'
  exit 2
}

$hwnd = $proc.MainWindowHandle
$proc.Refresh()
$titleBefore = $proc.MainWindowTitle

$hMenu = [WinMenuCmd]::GetMenu($hwnd)
if ($hMenu.ToInt64() -eq 0) {
  Write-Output '{"error":"window has no HMENU"}'
  exit 2
}

# 「文件」是第 0 个顶层项，「新建」是它下面的第 0 个子项。
$fileSub = [WinMenuCmd]::GetSubMenu($hMenu, 0)
$fileTitle = [WinMenuCmd]::ItemText($hMenu, 0)
$newTitle = [WinMenuCmd]::ItemText($fileSub, 0)
$newId = [WinMenuCmd]::GetMenuItemID($fileSub, 0)

$sent = [WinMenuCmd]::PostMessage($hwnd, [WinMenuCmd]::WM_COMMAND, [IntPtr]$newId, [IntPtr]::Zero)
Start-Sleep -Seconds 3

$proc.Refresh()
$titleAfter = $proc.MainWindowTitle
$pass = $titleAfter -like '*新导图*'

$result = [ordered]@{
  hwnd = $hwnd.ToInt64()
  fileMenu = $fileTitle
  newItem = $newTitle
  newItemId = $newId
  postMessageSent = $sent
  titleBefore = $titleBefore
  titleAfter = $titleAfter
  pass = $pass
}
$json = $result | ConvertTo-Json -Depth 4
Set-Content -Path 'F:\soft\00selfmade\FluxMindmap\reports\m2-menu-command.json' -Value $json -Encoding utf8
Write-Output $json
if ($pass) { exit 0 } else { exit 1 }
