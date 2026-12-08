# FluxMindmap M1 真机验收探针
# 只做只读检查：启动 exe，确认窗口出现，确认进程存活，然后优雅关闭。
# 不抓屏（影刀虚拟桌面会干扰取帧），证据取自窗口句柄与进程状态。
$ErrorActionPreference = 'Stop'

$exe = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw "exe not found: $exe" }

$fi = Get-Item -LiteralPath $exe
Write-Output ("EXE_SIZE=" + $fi.Length)
Write-Output ("EXE_MTIME=" + $fi.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))

$p = Start-Process -FilePath $exe -PassThru
Start-Sleep -Seconds 8

$p.Refresh()
$alive = -not $p.HasExited
Write-Output ("PID=" + $p.Id)
Write-Output ("ALIVE=" + $alive)

if ($alive) {
    Write-Output ("MAIN_WINDOW_HANDLE=" + $p.MainWindowHandle)
    Write-Output ("MAIN_WINDOW_TITLE=" + $p.MainWindowTitle)
    Write-Output ("WS_BYTES=" + $p.WorkingSet64)
    Write-Output ("RESPONDING=" + $p.Responding)
} else {
    Write-Output ("EXIT_CODE=" + $p.ExitCode)
}

if ($alive) {
    # 优雅关闭：CloseMainWindow 内部即 WM_CLOSE
    $closed = $p.CloseMainWindow()
    Write-Output ("CLOSE_MAIN_WINDOW_SENT=" + $closed)
    if (-not $p.WaitForExit(8000)) {
        Stop-Process -Id $p.Id -Force
        Write-Output "FORCE_KILLED=1"
    } else {
        Write-Output ("EXIT_CODE_AFTER_CLOSE=" + $p.ExitCode)
    }
}
