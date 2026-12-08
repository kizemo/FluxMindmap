@echo off
setlocal
REM Project-local, isolated install of rust-anything.
REM Nothing is written to global agent config: do NOT run "rust-anything setup".

set "CARGO_HOME=C:\Users\Duanyi\.cargo"
set "RUSTUP_HOME=C:\Users\Duanyi\.rustup"
set "TOOLBIN=C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin"
set "CARGO=%TOOLBIN%\cargo.exe"
set "ROOT=%~dp0."
REM build scripts (e.g. rustversion) shell out to "rustc"; this machine has no rustup shims in .cargo\bin
set "PATH=%TOOLBIN%;%PATH%"

if not exist "%CARGO%" (
  echo [ra] cargo not found at:
  echo      %CARGO%
  echo [ra] if the toolchain moved, update CARGO in this file.
  exit /b 1
)

echo [ra] installing rust-anything 5.2.0 into %ROOT%\bin
"%CARGO%" install rust-anything --version 5.2.0 --root "%ROOT%" --locked
if errorlevel 1 (
  echo [ra] install FAILED
  exit /b 1
)
echo [ra] done: test with  tools\ra\ra.cmd --version