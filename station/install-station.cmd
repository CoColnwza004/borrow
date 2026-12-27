@echo off
rem Double-click to install the print station for this Windows user (Windows asks for admin once)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-station.ps1" %*
pause
