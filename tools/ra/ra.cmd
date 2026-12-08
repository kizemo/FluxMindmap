@echo off
setlocal
set "RA=%~dp0bin\rust-anything.exe"
if not exist "%RA%" (
  echo [ra] rust-anything is NOT installed yet.
  echo [ra] run:  tools\ra\install.cmd
  exit /b 1
)
"%RA%" %*