@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-JPF.ps1" -PublicOnly -Port 4173
pause
