# M2 验收取证（原生菜单侧）：从 Win32 侧确认窗口真的挂上了菜单，
# 并把菜单结构（顶层项 + 子项标题）抓出来。
#
# 用法: pwsh -File reports\probe-native-menu.ps1
# 输出: reports\m2-menu.json

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class NativeMenuProbe {
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  public static extern int GetMenuStringW(IntPtr hMenu, uint uIDItem, StringBuilder lpString, int cchMax, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  public const uint MF_BYPOSITION = 0x400;
  public static string ItemText(IntPtr hMenu, int pos) {
    StringBuilder sb = new StringBuilder(512);
    int n = GetMenuStringW(hMenu, (uint)pos, sb, sb.Capacity, MF_BYPOSITION);
    return n > 0 ? sb.ToString() : "";
  }
}
"@

$proc = Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) {
  Write-Output '{"error":"fluxmindmap window not found"}'
  exit 2
}

$hwnd = $proc.MainWindowHandle
$hMenu = [NativeMenuProbe]::GetMenu($hwnd)
$result = [ordered]@{
  pid = $proc.Id
  hwnd = $hwnd.ToInt64()
  hMenu = $hMenu.ToInt64()
  hasMenu = ($hMenu.ToInt64() -ne 0)
  topLevel = @()
  topLevelCount = 0
}

if ($result.hasMenu) {
  $count = [NativeMenuProbe]::GetMenuItemCount($hMenu)
  $result.topLevelCount = $count
  $tops = @()
  for ($i = 0; $i -lt $count; $i++) {
    $text = [NativeMenuProbe]::ItemText($hMenu, $i)
    $sub = [NativeMenuProbe]::GetSubMenu($hMenu, $i)
    $items = @()
    if ($sub.ToInt64() -ne 0) {
      $sc = [NativeMenuProbe]::GetMenuItemCount($sub)
      for ($j = 0; $j -lt $sc; $j++) {
        $st = [NativeMenuProbe]::ItemText($sub, $j)
        if ($st -ne '') { $items += $st }
      }
    }
    $tops += [ordered]@{ title = $text; items = $items }
  }
  $result.topLevel = $tops
}

$json = $result | ConvertTo-Json -Depth 6
$out = 'F:\soft\00selfmade\FluxMindmap\reports\m2-menu.json'
Set-Content -Path $out -Value $json -Encoding utf8
Write-Output $json
