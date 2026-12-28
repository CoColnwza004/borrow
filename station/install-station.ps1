# Installs the print station for the signed-in Windows user (admin only for the browser policies):
#  - stops the station if it is running, then copies start-station.ps1 and open-station.vbs to %LOCALAPPDATA%\print-station
#  - HKCU ...\CurrentVersion\Run: opens it at every sign-in through open-station.vbs, which starts it again if it is ended
#    (older versions used a shortcut in the Startup folder, which is removed)
#  - Desktop: shortcut to run it now / again
#  - Chrome and Edge policies, machine-wide, one UAC prompt:
#      LoopbackNetworkAllowedForUrls / LocalNetworkAccessAllowedForUrls  = our web site may talk to the helper on 127.0.0.1
#      PrintPreviewUseSystemDefaultPrinter = when the helper is not running, print on the Windows default printer
#  - starts the station
# Run:  install-station.cmd  (double-click)  or  powershell -ExecutionPolicy Bypass -File install-station.ps1
# Remove: uninstall-station.cmd (double-click)  or  install-station.ps1 -Uninstall
param([string]$Url = 'https://pakkred-supply.pkkhossupply.workers.dev/#/scan?station=1', [switch]$Uninstall, [switch]$NoStart)
$ErrorActionPreference = 'Stop'
# Thai names built from code points (this file is ASCII: Windows PowerShell 5.1 reads it as ANSI)
$name = -join [char[]](0x0E2A,0x0E41,0x0E01,0x0E19,0x0E15,0x0E31,0x0E4B,0x0E27,0x2D,0x0E1E,0x0E34,0x0E21,0x0E1E,0x0E4C,0x0E43,0x0E1A,0x0E40,0x0E1A,0x0E34,0x0E01)   # scan ticket - print slip
$old  = -join [char[]](0x0E40,0x0E04,0x0E23,0x0E37,0x0E48,0x0E2D,0x0E07,0x0E1E,0x0E34,0x0E21,0x0E1E,0x0E4C,0x0E43,0x0E1A,0x0E40,0x0E1A,0x0E34,0x0E01)                # print station (#/print)
$dir = Join-Path $env:LOCALAPPDATA 'print-station'
$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('Desktop')
$script = Join-Path $dir 'start-station.ps1'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$approvedKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$runName = 'PakkredPrintStation'

function Remove-StationLink([string]$folder, [string]$base) {
  $p = Join-Path $folder "$base.lnk"
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force; Write-Host "removed $p" }
}

# Stop the running station (older versions too): the helper first, then its own Chrome window. Other Chrome windows are not touched.
function Stop-Station {
  # first what would start it again
  Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" | Where-Object { $_.CommandLine -like '*print-station\open-station.vbs*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*print-station\start-station.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  $b = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$dir*" -and $_.CommandLine -notlike '*--type=*' })
  foreach ($x in $b) { $p = Get-Process -Id $x.ProcessId -ErrorAction SilentlyContinue; if ($p) { [void]$p.CloseMainWindow() } }
  if ($b) { Start-Sleep 3 }
  foreach ($x in $b) { Stop-Process -Id $x.ProcessId -Force -ErrorAction SilentlyContinue }
}

Stop-Station
if ($Uninstall) {
  Remove-ItemProperty -Path $runKey -Name $runName -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $approvedKey -Name $runName -ErrorAction SilentlyContinue
  foreach ($folder in @($startup, $desktop)) { foreach ($n in @($name, $old)) { Remove-StationLink $folder $n } }
  # The program, the remembered login, the log and the station's own Chrome profile. Chrome may hold files for a moment.
  for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath $dir); $i++) {
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $dir) { Start-Sleep 1 }
  }
  if (Test-Path -LiteralPath $dir) { Write-Warning "Some files are still in use. Restart the computer, then delete $dir"; exit 1 }
  Write-Host 'Removed. The station does not open at sign-in any more.'
  Write-Host 'Kept: printers, your normal Chrome, and the Chrome/Edge policies (see chrome://policy).'
  exit
}

New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'start-station.ps1') -Destination $script -Force
$opener = Join-Path $dir 'open-station.vbs'
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'open-station.vbs') -Destination $opener -Force
Unblock-File -LiteralPath $script, $opener
# Started from inside a Store-type app (the Claude desktop app is one), Windows quietly keeps these files in that app's
# own storage: everything looks installed, but at sign-in and from the desktop icon the files do not exist.
# Windows' management service runs outside such apps, so ask it.
if (-not (Get-CimInstance CIM_DataFile -Filter "Name='$($opener.Replace('\', '\\').Replace("'", "\'"))'")) {
  Write-Warning 'NOT installed: this was started from inside another app that keeps the files to itself. Open the folder in File Explorer and double-click install-station.cmd.'
  exit 1
}

$ws = Join-Path $env:SystemRoot 'System32\wscript.exe'
$argLine = "//B //Nologo `"$opener`""
# Windows ignores a Run entry over 260 characters, so name the address only when it is not the usual one
if ($PSBoundParameters.ContainsKey('Url')) { $argLine += " `"$Url`"" }
if ("$ws $argLine".Length -gt 260) { Write-Warning 'The start command is too long: Windows may not open the station at sign-in.' }
$icon = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$sh = New-Object -ComObject WScript.Shell
foreach ($folder in @($desktop)) {
  # WScript.Shell cannot save a Thai file name: save under an ASCII name, then rename
  $tmp = Join-Path $folder 'print-station-tmp.lnk'
  $l = $sh.CreateShortcut($tmp)
  $l.TargetPath = $ws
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
# Sign-in: one way only, so remove what older versions left in the Startup folder
Remove-StationLink $startup $name
Remove-StationLink $startup $old
if (-not (Test-Path $runKey)) { New-Item -Path $runKey -Force | Out-Null }
Set-ItemProperty -Path $runKey -Name $runName -Value "$ws $argLine"
# Turned off in Task Manager earlier: installing again turns it on
Remove-ItemProperty -Path $approvedKey -Name $runName -ErrorAction SilentlyContinue
Write-Host 'opens at sign-in: yes'

# Browser policies live under HKLM and need admin: one UAC prompt, only for what is missing.
$site = ([Uri]$Url).GetLeftPart([UriPartial]::Authority)
function Get-PolicyCommands {
  foreach ($root in @('SOFTWARE\Policies\Google\Chrome', 'SOFTWARE\Policies\Microsoft\Edge')) {
    if ((Get-ItemProperty -Path "HKLM:\$root" -Name PrintPreviewUseSystemDefaultPrinter -ErrorAction SilentlyContinue).PrintPreviewUseSystemDefaultPrinter -ne 1) {
      "reg add `"HKLM\$root`" /v PrintPreviewUseSystemDefaultPrinter /t REG_DWORD /d 1 /f"
    }
    # Lists of web sites, one numbered value each: keep what is there and add ours at the end
    foreach ($name in @('LoopbackNetworkAllowedForUrls', 'LocalNetworkAccessAllowedForUrls')) {
      $max = 0
      $found = $false
      $k = Get-Item -Path "HKLM:\$root\$name" -ErrorAction SilentlyContinue
      if ($k) { foreach ($v in $k.GetValueNames()) { if ($k.GetValue($v) -eq $site) { $found = $true }; if ($v -match '^\d+$') { $max = [Math]::Max($max, [int]$v) } } }
      if (-not $found) { "reg add `"HKLM\$root\$name`" /v $($max + 1) /t REG_SZ /d `"$site`" /f" }
    }
  }
}
$todo = @(Get-PolicyCommands)
if ($todo) {
  Write-Host 'Windows will ask for admin permission once (browser settings for this web site)...'
  try { Start-Process -FilePath cmd.exe -ArgumentList "/c $($todo -join ' & ')" -Verb RunAs -Wait -WindowStyle Hidden } catch { }
  if (@(Get-PolicyCommands)) { Write-Warning 'Browser settings NOT set (admin permission refused). When Chrome asks to access other apps and services on this device, click Allow.' }
  else { Write-Host 'Browser settings done.' }
}
if (-not $NoStart) {
  Start-Process -FilePath $ws -ArgumentList $argLine -WorkingDirectory $dir
  Write-Host 'Starting the station...'
}
Write-Host 'Installed. It opens by itself at every sign-in; the desktop shortcut opens it again after Exit.'
