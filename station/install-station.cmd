@echo off
rem Double-click to install the print station for this Windows user (Windows asks for admin once)
if not exist "%~dp0install-station.ps1" goto zipped
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-station.ps1" %*
pause
exit /b
:zipped
echo.
echo  Please extract the zip first: right-click print-station.zip, choose "Extract All",
echo  then double-click install-station.cmd in the new folder.
echo.
pause
