# Print station launcher (runs at Windows sign-in from the Startup folder; see install-station.ps1)
#  1. Makes the USB printer that is plugged in the Windows default printer, and keeps doing so:
#     plug a USB printer in later and it becomes the default within a few seconds; unplug it and
#     the previous default (e.g. a network printer) comes back.
#  2. Opens the scan page in its own Chrome window (Edge if there is no Chrome) with
#     --kiosk-printing, so a scanned ticket prints on the default printer without a print dialog.
# ASCII only on purpose: Windows PowerShell 5.1 reads scripts without a BOM as the ANSI code page.
param(
  [string]$Url = 'https://pakkred-supply.pkkhossupply.workers.dev/#/scan?station=1',
  [switch]$NoBrowser,  # set the printer only
  [switch]$Once        # check once, do not keep watching
)
$ErrorActionPreference = 'SilentlyContinue'
$dir = Join-Path $env:LOCALAPPDATA 'print-station'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$log = Join-Path $dir 'station.log'
function Write-StationLog([string]$m) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 200KB) { Move-Item -Force $log "$log.old" }
  Add-Content -Path $log -Value ('{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $m) -Encoding UTF8
}

# One instance per signed-in user
$mutex = New-Object System.Threading.Mutex($false, 'Local\PakkredPrintStation')
if (-not $mutex.WaitOne(0)) { exit }

# Windows must not move the default printer by itself ("Let Windows manage my default printer" = off)
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows' -Name LegacyDefaultPrinterMode -Value 1 -Type DWord

function Get-DefaultPrinterName {
  (Get-CimInstance Win32_Printer -Filter 'Default=TRUE' | Select-Object -First 1).Name
}
function Set-DefaultPrinterName([string]$name) {
  $p = Get-CimInstance Win32_Printer | Where-Object { $_.Name -eq $name } | Select-Object -First 1
  if (-not $p) { return $false }
  if ($p.Default) { return $true }
  $r = Invoke-CimMethod -InputObject $p -MethodName SetDefaultPrinter
  if ($r.ReturnValue -eq 0) { Write-StationLog "default printer -> $name"; return $true }
  (New-Object -ComObject WScript.Network).SetDefaultPrinter($name)
  Write-StationLog "default printer -> $name (WScript)"
  return $true
}
# The USB printer that is plugged in now: a print queue on a USB port whose USB device is present
function Get-UsbPrinterName {
  $queues = @(Get-Printer | Where-Object { $_.PortName -like 'USB*' })
  if (-not $queues) { return $null }
  $devices = @(Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USBPRINT\*' -and $_.Status -eq 'OK' } | ForEach-Object { $_.FriendlyName })
  if (-not $devices) { return $null }
  foreach ($q in $queues) {
    foreach ($d in $devices) {
      if ($q.Name -like "$d*" -or $d -like "$($q.Name)*" -or $q.DriverName -like "$d*") { return $q.Name }
    }
  }
  # Names differ (renamed queue): take a USB queue that Windows does not show as offline
  $on = $queues | Where-Object { "$($_.PrinterStatus)" -notmatch 'Offline' } | Select-Object -First 1
  if ($on) { return $on.Name }
  return $null
}

# Wait for the print spooler at boot
for ($i = 0; $i -lt 30 -and (Get-Service Spooler).Status -ne 'Running'; $i++) { Start-Sleep 2 }

$fallback = Get-DefaultPrinterName
if ($fallback -and (Get-Printer -Name $fallback).PortName -like 'USB*') { $fallback = $null }
Write-StationLog "start - default=$fallback"

# USB devices can take a few seconds to appear after sign-in
$usb = $null
for ($i = 0; $i -lt 10 -and -not $usb; $i++) { $usb = Get-UsbPrinterName; if (-not $usb) { Start-Sleep 2 } }
if ($usb) { [void](Set-DefaultPrinterName $usb) } else { Write-StationLog 'no USB printer plugged in - keeping default' }

if (-not $NoBrowser) {
  $running = Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('chrome.exe', 'msedge.exe') -and $_.CommandLine -like "*$dir*" }
  if (-not $running) {
    $browser = @(
      "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
      "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
      "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($browser) {
      Start-Process -FilePath $browser -ArgumentList @('--kiosk-printing', '--no-first-run', '--no-default-browser-check', "--user-data-dir=`"$dir`"", "--app=$Url")
      Write-StationLog "opened $Url in $browser"
    } else { Write-StationLog 'Chrome / Edge not found' }
  }
}
if ($Once) { exit }

# Keep watching: plug in -> USB printer becomes default; unplug -> previous default comes back
$last = $usb
while ($true) {
  Start-Sleep 5
  $now = Get-UsbPrinterName
  if ($now -eq $last) { continue }
  if ($now) { [void](Set-DefaultPrinterName $now) }
  elseif ($fallback) { Write-StationLog "USB printer $last unplugged"; [void](Set-DefaultPrinterName $fallback) }
  $last = $now
}
