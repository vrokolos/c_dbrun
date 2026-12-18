@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-global.ps1" %*
endlocal
