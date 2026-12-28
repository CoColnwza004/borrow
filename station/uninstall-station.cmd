@echo off
rem Double-click to remove the print station from this Windows user
if not exist "%~dp0install-station.ps1" goto zipped
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-station.ps1" -Uninstall
pause
exit /b
:zipped
echo.
echo  Please extract the zip first: right-click it, choose "Extract All",
echo  then double-click uninstall-station.cmd in the new folder.
echo.
pause
