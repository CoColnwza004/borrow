# Runs on a Windows test machine (GitHub Actions): installs the station from the zip people download, then uses it like the page does.
# ASCII only (Windows PowerShell 5.1). It changes shortcuts, policies and printers: do not run it on your own computer.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'For the test machine only' }
$fails = 0
function Check([string]$what, [bool]$ok, $more = '') {
  if ($ok) { Write-Host "::notice::ok   $what $more" } else { Write-Host "::error::FAIL $what $more"; $script:fails++ }
}
$site = 'https://example.com'   # stands in for our web site: a public https page without a Content-Security-Policy
$url = "$site/#/scan?station=1"
$api = 'http://127.0.0.1:17653'
$h = @{ Origin = $site; 'X-Station' = '1' }
function Call([string]$path, [string]$method = 'GET', $body = $null) {
  $a = @{ Uri = "$api$path"; Method = $method; Headers = $h; TimeoutSec = 60; UseBasicParsing = $true }
  if ($method -eq 'POST') { $a.Body = $(if ($body) { [Text.Encoding]::UTF8.GetBytes($body) } else { '' }) }
  $r = Invoke-WebRequest @a
  [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json
}
function Wait-Station { for ($i = 0; $i -lt 40; $i++) { try { return Call '/status' } catch { Start-Sleep 1 } }; throw 'the station does not answer' }
$dir = Join-Path $env:LOCALAPPDATA 'print-station'

# A printer that prints to a file without asking, so the page can be looked at
$pdf = 'C:\station-test.pdf'
Get-Service Spooler | Start-Service
Add-PrinterPort -Name $pdf
$driver = (Get-PrinterDriver | Where-Object { $_.Name -like 'Microsoft Print to PDF' }).Name
if (-not $driver) { Add-PrinterDriver -Name 'Microsoft Print To PDF'; $driver = 'Microsoft Print To PDF' }
Add-Printer -Name 'Slip printer' -DriverName $driver -PortName $pdf

# Install, exactly as from the download
Expand-Archive docs/station/print-station.zip C:\dl -Force
powershell -NoProfile -ExecutionPolicy Bypass -File C:\dl\print-station\install-station.ps1 -Url $url | Write-Host
Check 'installer exit code' ($LASTEXITCODE -eq 0) $LASTEXITCODE
$links = @(Get-ChildItem ([Environment]::GetFolderPath('Startup')), ([Environment]::GetFolderPath('Desktop')) -Filter *.lnk | Where-Object { (New-Object -ComObject Shell.Application).NameSpace($_.DirectoryName).ParseName($_.Name).GetLink.Path -like '*powershell.exe' })
Check 'shortcuts on the desktop and at sign-in' ($links.Count -eq 2) $links.Count
Check 'browser policy' ((Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Google\Chrome\LoopbackNetworkAllowedForUrls').'1' -eq $site)

# It started by itself
$s = Wait-Station
Check 'status' ($s.v -eq 2) ($s | ConvertTo-Json -Depth 5 -Compress)
for ($i = 0; $i -lt 30; $i++) { $b = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$dir*" -and $_.CommandLine -notlike '*--type=*' }; if ($b) { break }; Start-Sleep 1 }
Check 'browser window opened full screen' ([bool]$b -and $b.CommandLine -like '*--start-fullscreen*')

# Printing
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 1240, 1754
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.Clear([System.Drawing.Color]::White)
$g.DrawRectangle((New-Object System.Drawing.Pen ([System.Drawing.Color]::Black), 6), 70, 70, 1100, 1614)
$ms = New-Object System.IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$page = [Convert]::ToBase64String($ms.ToArray())
$s = Call '/config?printer=Slip%20printer' 'POST'
Check 'printer picked' ($s.printer.name -eq 'Slip printer') $s.printer.state
$r = Call '/print?title=WD69-001' 'POST' "$page`n$page"
for ($i = 0; $i -lt 20 -and -not ((Test-Path $pdf) -and (Get-Item $pdf).Length -gt 5000); $i++) { Start-Sleep 1 }
$raw = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($pdf))
$pages = ([regex]::Matches($raw, '/Type\s*/Page\b(?!s)')).Count
$box = [regex]::Match($raw, '/MediaBox\s*\[[^\]]+\]').Value
Check 'printed two pages' ($r.ok -and $pages -eq 2) "$pages pages, $box, $((Get-Item $pdf).Length) bytes"
Check 'paper is A4' ($box -match '59[45]' -and $box -match '84[12]') $box
$ask = @($s.printers | Where-Object { $_.name -eq 'Microsoft Print to PDF' })
if ($ask) {
  [void](Call '/config?printer=Microsoft%20Print%20to%20PDF' 'POST')
  try { [void](Call '/print?title=x' 'POST' $page); Check 'refuses a printer that asks for a file name' $false } catch { Check 'refuses a printer that asks for a file name' ($_.Exception.Message -match '500') }
}

# Remembered login: encrypted on disk, comes back the same
[void](Call '/login' 'POST' "printer`n9876")
$l = Call '/login'
Check 'login remembered' ($l.user -eq 'printer' -and $l.pin -eq '9876' -and (Get-Content "$dir\login.dat" -Raw) -notmatch '9876')
[void](Call '/login' 'POST')
Check 'login forgotten' (-not (Test-Path "$dir\login.dat"))

# A public https page in Chrome may talk to the helper without a question (browser policy from the installer)
$out = node test/station-windows.mjs $api
Check 'Chrome lets the page reach the helper' ("$out" -match '^200 ') "$out"

# Icon opened twice: still one helper. Exit closes the window and the helper, the icon opens both again.
$start = { Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dir\start-station.ps1`" -Url `"$url`"" }
function Count-Helpers { @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*start-station.ps1*' }).Count }
& $start; Start-Sleep 12
Check 'opened twice, one helper' ((Count-Helpers) -eq 1) (Count-Helpers)
$f = Call '/front' 'POST'
Check 'window to the front' $f.ok
[void](Call '/exit' 'POST'); Start-Sleep 8
$left = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$dir*" }).Count
Check 'exit closes everything' ((Count-Helpers) -eq 0 -and $left -eq 0) "helpers $(Count-Helpers), chrome $left"
& $start; [void](Wait-Station)
Check 'opens again from the icon' $true
Get-Content "$dir\station.log" | ForEach-Object { Write-Host $_ }
if ($fails) { exit 1 }
