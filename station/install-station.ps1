# Installs the print station for the signed-in Windows user (admin only for the one browser policy):
#  - copies start-station.ps1 to %LOCALAPPDATA%\print-station
#  - Startup folder: shortcut that runs it hidden at every sign-in (replaces the older shortcut that opened #/print)
#  - Desktop: shortcut to run it now / again
#  - Chrome and Edge print to the Windows default printer, not the printer used last
#    (policy PrintPreviewUseSystemDefaultPrinter, machine-wide: asks for admin once via UAC)
# Run:  install-station.cmd  (double-click)  or  powershell -ExecutionPolicy Bypass -File install-station.ps1
# Remove: install-station.ps1 -Uninstall
param([string]$Url = 'https://pakkred-supply.pkkhossupply.workers.dev/#/scan?station=1', [switch]$Uninstall)
$ErrorActionPreference = 'Stop'
# Thai names built from code points (this file is ASCII: Windows PowerShell 5.1 reads it as ANSI)
$name = -join [char[]](0x0E2A,0x0E41,0x0E01,0x0E19,0x0E15,0x0E31,0x0E4B,0x0E27,0x2D,0x0E1E,0x0E34,0x0E21,0x0E1E,0x0E4C,0x0E43,0x0E1A,0x0E40,0x0E1A,0x0E34,0x0E01)   # scan ticket - print slip
$old  = -join [char[]](0x0E40,0x0E04,0x0E23,0x0E37,0x0E48,0x0E2D,0x0E07,0x0E1E,0x0E34,0x0E21,0x0E1E,0x0E4C,0x0E43,0x0E1A,0x0E40,0x0E1A,0x0E34,0x0E01)                # print station (#/print)
$dir = Join-Path $env:LOCALAPPDATA 'print-station'
$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('Desktop')
$script = Join-Path $dir 'start-station.ps1'

function Remove-StationLink([string]$folder, [string]$base) {
  $p = Join-Path $folder "$base.lnk"
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force; Write-Host "removed $p" }
}

if ($Uninstall) {
  Remove-StationLink $startup $name
  Remove-StationLink $desktop $name
  Write-Host 'Uninstalled (the Chrome profile in %LOCALAPPDATA%\print-station is kept).'
  Write-Host 'To also undo the browser policy, as admin: reg delete "HKLM\SOFTWARE\Policies\Google\Chrome" /v PrintPreviewUseSystemDefaultPrinter /f'
  exit
}

New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'start-station.ps1') -Destination $script -Force

$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$argLine = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Url `"$Url`""
$icon = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$sh = New-Object -ComObject WScript.Shell
foreach ($folder in @($startup, $desktop)) {
  # WScript.Shell cannot save a Thai file name: save under an ASCII name, then rename
  $tmp = Join-Path $folder 'print-station-tmp.lnk'
  $l = $sh.CreateShortcut($tmp)
  $l.TargetPath = $ps
  $l.Arguments = $argLine
  $l.WorkingDirectory = $dir
  $l.WindowStyle = 7
  if ($icon) { $l.IconLocation = "$icon,0" }
  $l.Description = 'Scan ticket and print the withdrawal slip on the USB printer'
  $l.Save()
  Remove-StationLink $folder $name
  Rename-Item -LiteralPath $tmp -NewName "$name.lnk"
  Write-Host "shortcut: $(Join-Path $folder "$name.lnk")"
}
# The old Startup shortcut opened #/print in the same Chrome profile: one window is enough
Remove-StationLink $startup $old

# Chrome normally preselects the printer used last; this policy makes it use the Windows default
# (= the USB printer start-station.ps1 picked). Policies live under HKLM and need admin: one UAC prompt.
function Test-PrintPolicy {
  foreach ($k in @('HKLM:\SOFTWARE\Policies\Google\Chrome', 'HKCU:\Software\Policies\Google\Chrome')) {
    if ((Get-ItemProperty -Path $k -Name PrintPreviewUseSystemDefaultPrinter -ErrorAction SilentlyContinue).PrintPreviewUseSystemDefaultPrinter -eq 1) { return $true }
  }
  return $false
}
if (-not (Test-PrintPolicy)) {
  Write-Host 'Windows will ask for admin permission once (Chrome/Edge: print to the default printer)...'
  $reg = 'reg add "HKLM\SOFTWARE\Policies\Google\Chrome" /v PrintPreviewUseSystemDefaultPrinter /t REG_DWORD /d 1 /f & reg add "HKLM\SOFTWARE\Policies\Microsoft\Edge" /v PrintPreviewUseSystemDefaultPrinter /t REG_DWORD /d 1 /f'
  try { Start-Process -FilePath cmd.exe -ArgumentList "/c $reg" -Verb RunAs -Wait -WindowStyle Hidden } catch { }
  if (Test-PrintPolicy) { Write-Host 'Browser policy set.' }
  else { Write-Warning 'Browser policy NOT set (admin permission refused). Printing still works, but after switching printers Chrome may keep the printer it used last.' }
}
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows' -Name LegacyDefaultPrinterMode -Value 1 -Type DWord
Write-Host 'Installed. It runs at every sign-in; double-click the desktop shortcut to start it now.'
