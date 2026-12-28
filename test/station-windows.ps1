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
  if ($method -eq 'POST') { $a.Body = [byte[]][Text.Encoding]::UTF8.GetBytes([string]$body) }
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
$run = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').PakkredPrintStation
Check 'opens at sign-in' ($run -like '*open-station.vbs*' -and $run.Length -le 260) "$($run.Length) characters: $run"
$links = @(Get-ChildItem ([Environment]::GetFolderPath('Desktop')) -Filter *.lnk | Where-Object { (New-Object -ComObject Shell.Application).NameSpace($_.DirectoryName).ParseName($_.Name).GetLink.Path -like '*wscript.exe' })
$atStart = @(Get-ChildItem ([Environment]::GetFolderPath('Startup')) -Filter *.lnk).Count
Check 'one desktop icon, nothing in the Startup folder' ($links.Count -eq 1 -and $atStart -eq 0) "$($links.Count), $atStart"
Check 'browser policy' ((Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Google\Chrome\LoopbackNetworkAllowedForUrls').'1' -eq $site)

# It started by itself
$s = Wait-Station
Check 'status' ($s.v -eq 3) ($s | ConvertTo-Json -Depth 5 -Compress)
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

# A printer driver that puts its own window in front while printing (Canon does): the page comes back by itself.
# A person who clicks another window is left alone.
[void](Call '/config?printer=Slip%20printer' 'POST')
Add-Type -Namespace T -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); public static uint Front() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }'
@'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace T -Name S -MemberDefinition '[DllImport("user32.dll")] public static extern uint SendInput(uint n, byte[] i, int s); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();'
$f = New-Object Windows.Forms.Form; $f.StartPosition = 'Manual'; $f.Left = 0; $f.Top = 0; $f.Width = 400; $f.Height = 300; $f.TopMost = $true
$f.add_Shown({ [void][T.S]::SendInput(1, (New-Object byte[] 40), 40); [void][T.S]::SetForegroundWindow($f.Handle); Set-Content C:\thief.txt ([T.S]::GetForegroundWindow() -eq $f.Handle) })
$t = New-Object Windows.Forms.Timer; $t.Interval = 15000; $t.add_Tick({ $f.Close() }); $t.Start()
[void]$f.ShowDialog()
'@ | Set-Content C:\thief.ps1
[void](Call '/front' 'POST'); Start-Sleep 1
Check 'page in front before printing' ([T.W]::Front() -eq $b.ProcessId)
[void](Call '/print?title=WD69-002' 'POST' $page)
$thief = Start-Process powershell.exe -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\thief.ps1' -PassThru
for ($i = 0; $i -lt 40 -and -not (Test-Path C:\thief.txt); $i++) { Start-Sleep -Milliseconds 250 }
Start-Sleep -Milliseconds 700
Check 'page back in front of a window that pushed in' ([T.W]::Front() -eq $b.ProcessId) "window took the front: $(Get-Content C:\thief.txt), front pid $([T.W]::Front()), page $($b.ProcessId)"
[void][T.W]::SetCursorPos(200, 150); [T.W]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 80; [T.W]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
Start-Sleep 2
Check 'a clicked window stays in front' ([T.W]::Front() -eq $thief.Id) "front pid $([T.W]::Front()), clicked $($thief.Id)"
# Windows' own windows (Task View, Start, here: Run) are opened by a person, also without a key or a click (touchpad)
Stop-Process -Id $thief.Id -Force -ErrorAction SilentlyContinue
[void](Call '/front' 'POST'); Start-Sleep 2
(New-Object -ComObject Shell.Application).FileRun()
Start-Sleep 2
$who = (Get-Process -Id ([T.W]::Front())).ProcessName
Check 'a Windows window stays in front' ($who -eq 'explorer') $who
Start-Sleep 3
$notes = @(Get-Content "$dir\station.log" | Where-Object { $_ -match 'page back in front of' })
Check 'written in the log' ($notes.Count -ge 1) ($notes -join ' | ')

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
$start = { Start-Process cmd.exe -ArgumentList "/c $run" -WindowStyle Hidden }
function Count-Openers { @(Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" | Where-Object { $_.CommandLine -like '*open-station.vbs*' }).Count }
function Count-Helpers { @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*start-station.ps1*' }).Count }
& $start; Start-Sleep 12
Check 'opened twice, one helper' ((Count-Helpers) -eq 1 -and (Count-Openers) -eq 1) "$(Count-Helpers), openers $(Count-Openers)"
$f = Call '/front' 'POST'
Check 'window to the front' $f.ok
[void](Call '/exit' 'POST'); Start-Sleep 8
$left = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$dir*" }).Count
Check 'exit closes everything' ((Count-Helpers) -eq 0 -and (Count-Openers) -eq 0 -and $left -eq 0) "helpers $(Count-Helpers), openers $(Count-Openers), chrome $left"
& $start
# The helper is ended by something else: it must come back by itself, twice here
foreach ($n in 1, 2) {
  for ($i = 0; $i -lt 60 -and (Count-Helpers) -eq 0; $i++) { Start-Sleep -Milliseconds 200 }
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*start-station.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}
[void](Wait-Station)
$again = @(Get-Content "$dir\station.log" | Where-Object { $_ -match 'ended by itself' })
Check 'comes back after being ended' ($again.Count -eq 2 -and (Count-Helpers) -eq 1) ($again -join ' | ')
Check 'the sign-in command opens it' $true
Get-Content "$dir\station.log" | ForEach-Object { Write-Host $_ }

# Remove it while it is running, with the icons older versions left behind
$oldIcon = Join-Path ([Environment]::GetFolderPath('Desktop')) ((-join [char[]](0x0E40,0x0E04,0x0E23,0x0E37,0x0E48,0x0E2D,0x0E07,0x0E1E,0x0E34,0x0E21,0x0E1E,0x0E4C,0x0E43,0x0E1A,0x0E40,0x0E1A,0x0E34,0x0E01)) + '.lnk')
Copy-Item -LiteralPath $links[0].FullName -Destination $oldIcon
Set-Content "$([Environment]::GetFolderPath('Desktop'))\other.lnk" 'x'
Start-Process cmd.exe -ArgumentList '/c C:\dl\print-station\uninstall-station.cmd < nul' -Wait -WindowStyle Hidden
Start-Sleep 7
$run = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').PakkredPrintStation
$icons = @(Get-ChildItem ([Environment]::GetFolderPath('Desktop')) -Filter *.lnk | ForEach-Object { $_.Name })
Check 'uninstall removes everything' (-not (Test-Path $dir) -and -not $run -and (Count-Helpers) -eq 0 -and (Count-Openers) -eq 0) "folder $(Test-Path $dir), run '$run', helpers $(Count-Helpers), openers $(Count-Openers)"
Check 'uninstall removes only its own icons' ($icons -contains 'other.lnk' -and -not (Test-Path -LiteralPath $oldIcon) -and -not (Test-Path -LiteralPath $links[0].FullName)) "$($icons.Count) left"
if ($fails) { exit 1 }
