# Print station helper (opened at sign-in by open-station.vbs; see install-station.ps1)
# Exit code 10 = closed on purpose. Any other end: open-station.vbs starts it again.
#  1. Opens the scan page full screen in its own Chrome window (Edge if there is no Chrome).
#  2. Answers that page on http://127.0.0.1:17653 (this computer only, this web site only):
#     which printers there are and how they are doing, which one to use, is the QR scanner plugged in,
#     print these pages, remember the staff login (encrypted for this Windows user), exit.
#  3. Brings the scan page back to the front when nobody has used the computer for a minute,
#     because a scanner types into whatever window is in front. Also right away when a printer driver puts
#     its own window in front while printing (Canon IJ Status Monitor does), so the next scan is not lost.
# It never reads what is typed or scanned: scans go to the web page like keyboard input. To tell a person who
# switches windows from a window that pushes itself in front, it only looks at mouse buttons, Alt+Tab and the Windows key.
# ASCII only on purpose: Windows PowerShell 5.1 reads scripts without a BOM as the ANSI code page.
param(
  [string]$Url = 'https://pakkred-supply.pkkhossupply.workers.dev/#/scan?station=1',
  [int]$Port = 17653,
  [switch]$NoBrowser   # answer the page only (tests)
)
$version = 3
$ErrorActionPreference = 'SilentlyContinue'
$dir = Join-Path $env:LOCALAPPDATA 'print-station'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$log = Join-Path $dir 'station.log'
$configFile = Join-Path $dir 'config.json'
$loginFile = Join-Path $dir 'login.dat'
$site = ([Uri]$Url).GetLeftPart([UriPartial]::Authority)
function Write-StationLog([string]$m) {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 200KB) { Move-Item -Force $log "$log.old" }
  Add-Content -Path $log -Value ('{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $m) -Encoding UTF8
}

# ---------- One instance per signed-in user ----------
# Already running (icon double-clicked again): ask it to show its window. It may also be closing: wait for that.
$mutex = New-Object System.Threading.Mutex($false, 'Local\PakkredPrintStation')
$mine = $false
for ($i = 0; $i -lt 8 -and -not $mine; $i++) {
  try { $mine = $mutex.WaitOne(1500) } catch [System.Threading.AbandonedMutexException] { $mine = $true } catch { $mine = $false }
  if (-not $mine) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "http://127.0.0.1:$Port/front" -Headers @{ Origin = $site; 'X-Station' = '1' } -TimeoutSec 8 -ErrorAction Stop
      if ($r.StatusCode -eq 200) { exit 10 }
    } catch { }
  }
}
if (-not $mine) { Write-StationLog 'another copy is running but does not answer'; exit 10 }

# ---------- Settings ----------
$config = @{ printer = ''; scanner = ''; front = $true }
if (Test-Path $configFile) {
  try {
    $j = Get-Content -Path $configFile -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    if ($j.printer) { $config.printer = [string]$j.printer }
    if ($j.scanner) { $config.scanner = [string]$j.scanner }
    if ($null -ne $j.front) { $config.front = [bool]$j.front }
  } catch { Write-StationLog "config.json unreadable: $($_.Exception.Message)" }
}
function Save-Config { ConvertTo-Json $config | Set-Content -Path $configFile -Encoding UTF8 }

# ---------- Printers ----------
$script:printers = @()
function Get-PrinterState($p) {
  if ($p.WorkOffline -or $p.DetectedErrorState -eq 9 -or $p.PrinterStatus -eq 7) { return 'offline' }
  switch ([int]$p.DetectedErrorState) {
    4 { return 'paper' }
    6 { return 'toner' }
    7 { return 'door' }
    8 { return 'jam' }
    10 { return 'error' }
  }
  if (([int]$p.PrinterState -band 1) -eq 1) { return 'paused' }
  return 'ok'
}
function Update-Printers {
  $jobs = @{}
  foreach ($j in @(Get-CimInstance Win32_PrintJob)) {
    $n = [string]$j.Name
    $c = $n.LastIndexOf(',')
    if ($c -gt 0) { $n = $n.Substring(0, $c); $jobs[$n] = 1 + [int]$jobs[$n] }
  }
  $list = @()
  foreach ($p in @(Get-CimInstance Win32_Printer)) {
    if (-not $p.Name) { continue }
    $list += @{
      name = [string]$p.Name; default = [bool]$p.Default; usb = ([string]$p.PortName -like 'USB*')
      # prints to a file or a program, not on paper
      virtual = ([string]$p.PortName -match '^(PORTPROMPT|FILE|nul|SHRFAX|XPSPort|OneNote|Microsoft\.)' -or [string]$p.DriverName -match 'PDF|XPS|OneNote|Fax')
      prompt = ([string]$p.PortName -match '^(PORTPROMPT|FILE):')   # asks for a file name: would wait forever behind the page
      state = (Get-PrinterState $p); jobs = [int]$jobs[[string]$p.Name]; driver = [string]$p.DriverName
    }
  }
  $script:printers = $list
}
# The printer to use: the one picked on the page, else the USB printer that is plugged in, else the Windows default,
# else (the default only makes files) the first real printer that is on
function Get-ActivePrinter {
  if ($config.printer) { return $script:printers | Where-Object { $_.name -eq $config.printer } | Select-Object -First 1 }
  $real = @($script:printers | Where-Object { -not $_.virtual })
  foreach ($p in $real) { if ($p.usb -and $p.state -ne 'offline') { return $p } }
  foreach ($p in $real) { if ($p.default) { return $p } }
  foreach ($p in $real) { if ($p.state -ne 'offline') { return $p } }
  return $script:printers | Where-Object { $_.default } | Select-Object -First 1
}

$script:pages = @()
$script:pageNo = 0
$script:pageError = ''
# Prints full-page A4 pictures straight to one printer: no dialog, the Windows default printer is not touched
function Send-Pages([object[]]$images, [string]$printer, [string]$title) {
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName System.Drawing
  $streams = @()
  $script:pages = @()
  $script:pageNo = 0
  $script:pageError = ''
  $doc = New-Object System.Drawing.Printing.PrintDocument
  try {
    foreach ($b in $images) {
      $ms = New-Object System.IO.MemoryStream(, [byte[]]$b)
      $streams += $ms
      $script:pages += [System.Drawing.Image]::FromStream($ms)
    }
    $doc.DocumentName = $title
    $doc.PrinterSettings.PrinterName = $printer
    if (-not $doc.PrinterSettings.IsValid) { throw 'printer-missing' }
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    foreach ($s in $doc.PrinterSettings.PaperSizes) {
      if ($s.Kind -eq [System.Drawing.Printing.PaperKind]::A4) { $doc.DefaultPageSettings.PaperSize = $s; break }
    }
    $doc.DefaultPageSettings.Landscape = $false
    $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    $doc.OriginAtMargins = $false
    $doc.add_PrintPage({
      param($src, $e)
      try {
        $img = $script:pages[$script:pageNo]
        # 1/100 inch. The drawing origin is the printable area, so step back to the paper edge.
        $w = [single]$e.PageBounds.Width
        $h = [single]($w * $img.Height / $img.Width)
        $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $e.Graphics.DrawImage($img, [single](-$e.PageSettings.HardMarginX), [single](-$e.PageSettings.HardMarginY), $w, $h)
        $script:pageNo++
        $e.HasMorePages = $script:pageNo -lt $script:pages.Count
      } catch { $script:pageError = $_.Exception.Message; $e.Cancel = $true }
    })
    $doc.Print()
    if ($script:pageError) { throw $script:pageError }
  } finally {
    $doc.Dispose()
    foreach ($i in $script:pages) { $i.Dispose() }
    foreach ($s in $streams) { $s.Dispose() }
    $script:pages = @()
  }
}

# ---------- QR scanner (a USB keyboard to Windows) ----------
$script:keyboards = @()
$script:names = @{}
$scannerWords = 'scan|barcode|bar code|qr|2d|clabel|honeywell|metrologic|zebra|symbol|datalogic|newland|netum|eyoyo|tera|inateck|symcode|newpos|imager'
# Makers of ordinary keyboards, mice and laptops: never picked by themselves
$notScanner = '046D|045E|413C|03F0|17EF|05AC|04CA|0B05|1532|258A|3938|1C4F|04D9'
function Get-UsbName([string]$key) {
  if ($script:names.ContainsKey($key)) { return $script:names[$key] }
  $name = ''
  foreach ($d in @(Get-PnpDevice -PresentOnly -InstanceId "USB\$key*")) {
    $v = [string](Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc').Data
    if ($v) { $name = $v; break }
  }
  $script:names[$key] = $name.Trim()
  return $script:names[$key]
}
function Update-Keyboards {
  $list = @()
  $seen = @{}
  foreach ($d in @(Get-PnpDevice -PresentOnly -Class Keyboard)) {
    # USB: HID\VID_0C2E&PID_0B61&MI_00\...   Bluetooth: HID\{...}_DEV_VID&02046D_PID&B342...
    if ([string]$d.InstanceId -notmatch 'VID[_&]([0-9A-F]+)[_&]PID[_&]([0-9A-F]+)') { continue }
    $key = $Matches[0]
    $vid = $Matches[1]
    if ($seen[$key]) { continue }
    $seen[$key] = $true
    $name = Get-UsbName $key
    $list += @{ id = $key; name = $name; likely = ($name -match $scannerWords); other = ($vid.Substring([Math]::Max(0, $vid.Length - 4)) -match "^($notScanner)$") }
  }
  $script:keyboards = $list
}
# link: on = plugged in, off = not plugged in, pick = several keyboards, the page asks which one is the scanner
function Get-Scanner {
  if ($config.scanner) {
    $k = $script:keyboards | Where-Object { $_.id -eq $config.scanner } | Select-Object -First 1
    if ($k) { return @{ link = 'on'; id = $k.id; name = $k.name } }
    return @{ link = 'off'; id = $config.scanner; name = '' }
  }
  $c = @($script:keyboards | Where-Object { $_.likely })
  if ($c.Count -eq 0) { $c = @($script:keyboards | Where-Object { -not $_.other }) }
  if ($c.Count -eq 1) { return @{ link = 'on'; id = $c[0].id; name = $c[0].name } }
  if ($c.Count -gt 1) { return @{ link = 'pick'; id = ''; name = '' } }
  return @{ link = 'off'; id = ''; name = '' }
}

# ---------- Browser window ----------
function Get-StationBrowser {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" |
    Where-Object { $_.CommandLine -like "*$dir*" -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1
}
function Start-StationBrowser {
  $browser = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if (-not $browser) { Write-StationLog 'Chrome / Edge not found'; return }
  Start-Process -FilePath $browser -ArgumentList @('--kiosk-printing', '--start-fullscreen', '--autoplay-policy=no-user-gesture-required',
    '--hide-crash-restore-bubble', '--no-first-run', '--no-default-browser-check', "--user-data-dir=`"$dir`"", "--app=$Url")
  Write-StationLog "opened $Url in $browser"
}
Add-Type -Namespace Pakkred -Name Win -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int cmd);
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct LastInput { public uint size; public uint time; }
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LastInput i);
public static uint IdleSeconds() { LastInput i = new LastInput(); i.size = 8; if (!GetLastInputInfo(ref i)) return 0; return unchecked((uint)System.Environment.TickCount - i.time) / 1000; }
public static uint FrontPid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern uint SendInput(uint n, byte[] input, int size);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsIconic(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetClassName(System.IntPtr h, System.Text.StringBuilder s, int n);
// Windows lets a program change the front window only if it made the last input: send one empty mouse move (moves nothing)
static bool Raise(System.IntPtr h) {
  if (GetForegroundWindow() == h) return true;
  int size = System.IntPtr.Size == 8 ? 40 : 28;
  SendInput(1, new byte[size], size);
  if (IsIconic(h)) ShowWindow(h, 9);
  SetForegroundWindow(h);
  return GetForegroundWindow() == h;
}
public static bool ToFront(System.IntPtr h) { if (Raise(h)) return true; ShowWindow(h, 6); ShowWindow(h, 3); SetForegroundWindow(h); return GetForegroundWindow() == h; }

// ---- Keeps the scan page in front while printing ----
// Works only for a while after a print, only if the page was in front, and never against a person who switches windows.
public static volatile int StationPid = 0;
static long until = 0;
static readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
static readonly System.Collections.Queue notes = System.Collections.Queue.Synchronized(new System.Collections.Queue());
public static void HoldFor(int seconds) { System.Threading.Interlocked.Exchange(ref until, clock.ElapsedMilliseconds + seconds * 1000L); }
public static string NextNote() { return notes.Count > 0 ? (string)notes.Dequeue() : null; }
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] struct Spot { public int x; public int y; }
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetCursorPos(out Spot p);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr WindowFromPoint(Spot p);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr GetAncestor(System.IntPtr h, uint what);
static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }
static bool Used(int key) { return GetAsyncKeyState(key) != 0; }   // down now, or pressed since the last look
static bool PersonSwitches(System.IntPtr page) {
  if (Used(1) | Used(2) | Used(4)) { Spot p; GetCursorPos(out p); if (GetAncestor(WindowFromPoint(p), 2) != page) return true; }   // a click on the page itself is no switch
  return Used(0x5B) || Used(0x5C) || (Down(0x12) && (Down(9) || Down(0x1B) || Down(0x73))) || (Down(0x11) && Down(0x1B));
}
static string Describe(System.IntPtr h) {
  uint p; GetWindowThreadProcessId(h, out p);
  System.Text.StringBuilder c = new System.Text.StringBuilder(128); GetClassName(h, c, 128);
  string n = "?"; try { n = System.Diagnostics.Process.GetProcessById((int)p).ProcessName; } catch { }
  return n + "/" + c;
}
public static void StartGuard() {
  System.Threading.Thread t = new System.Threading.Thread(Guard);
  t.IsBackground = true;
  t.Start();
}
static void Guard() {
  System.IntPtr page = System.IntPtr.Zero;   // the page's window while it is, or should be, in front
  long person = -10000, first = 0;
  int tries = 0;
  string over = null;   // the window the page was just pulled over (Windows switches a moment later)
  while (true) {
    System.Threading.Thread.Sleep(30);
    try {
      long now = clock.ElapsedMilliseconds;
      if (PersonSwitches(page)) person = now;
      System.IntPtr f = GetForegroundWindow();
      if (f == System.IntPtr.Zero) continue;   // in between two windows, or the lock screen
      uint pid; GetWindowThreadProcessId(f, out pid);
      if (StationPid != 0 && pid == (uint)StationPid) {
        page = f;
        if (over != null) { notes.Enqueue("page back in front of " + over); over = null; }
        continue;
      }
      if (page == System.IntPtr.Zero) continue;
      if (now - person < 1000 || now > System.Threading.Interlocked.Read(ref until)) { page = System.IntPtr.Zero; over = null; continue; }
      string who = Describe(f);
      if (System.Text.RegularExpressions.Regex.IsMatch(who, "^(explorer|StartMenuExperienceHost|SearchHost|SearchApp|ShellExperienceHost|ShellHost|LockApp)/")) { page = System.IntPtr.Zero; over = null; continue; }   // Task View, taskbar, Start: a person, also by touchpad
      if (now - first > 10000) { first = now; tries = 0; }
      if (++tries > 20) { notes.Enqueue("gave up keeping the page in front of " + who); page = System.IntPtr.Zero; over = null; continue; }
      over = who;
      Raise(page);
    } catch { }
  }
}
'@
function Show-Station {
  $b = Get-StationBrowser
  if (-not $b) { return $false }
  $p = Get-Process -Id $b.ProcessId
  if (-not $p -or $p.MainWindowHandle -eq [IntPtr]::Zero) { return $false }
  if ([Pakkred.Win]::FrontPid() -eq [uint32]$b.ProcessId) { return $true }
  return [Pakkred.Win]::ToFront($p.MainWindowHandle)
}

# ---------- Answers for the page ----------
$script:quit = $false
function Get-Status {
  $a = Get-ActivePrinter
  @{
    v = $version
    printers = @($script:printers | ForEach-Object { @{ name = $_.name; default = $_.default; usb = $_.usb; virtual = $_.virtual; state = $_.state; jobs = $_.jobs } })
    printer = @{ picked = $config.printer; name = $(if ($a) { $a.name } else { '' }); state = $(if ($a) { $a.state } else { 'missing' }); jobs = $(if ($a) { $a.jobs } else { 0 }); virtual = $(if ($a) { $a.virtual } else { $false }) }
    scanner = (Get-Scanner)
    keyboards = @($script:keyboards | ForEach-Object { @{ id = $_.id; name = $_.name; likely = $_.likely } })
    picked_scanner = $config.scanner
    front = $config.front
    login = (Test-Path $loginFile)
  }
}
function Invoke-Station([string]$method, [string]$path, [hashtable]$q, [string]$body) {
  $ErrorActionPreference = 'Stop'
  switch ("$method $path") {
    'GET /status' { return Get-Status }
    'POST /config' {
      if ($q.ContainsKey('printer')) { $config.printer = $q.printer; Write-StationLog "printer picked: $($q.printer)" }
      if ($q.ContainsKey('scanner')) { $config.scanner = $q.scanner; Write-StationLog "scanner picked: $($q.scanner)" }
      if ($q.ContainsKey('front')) { $config.front = $q.front -eq '1' }
      Save-Config
      return Get-Status
    }
    'POST /print' {
      Update-Printers
      $p = Get-ActivePrinter
      if (-not $p) { throw 'printer-missing' }
      if ($p.prompt) { throw 'printer-prompt' }
      $images = @()
      foreach ($line in $body.Split("`n")) { if ($line.Trim()) { $images += , [Convert]::FromBase64String($line.Trim()) } }
      if ($images.Count -eq 0) { throw 'no-pages' }
      $title = $(if ($q.title) { $q.title } else { 'slip' })
      if ($config.front) { [Pakkred.Win]::HoldFor(120) }   # the driver's own window can come at any time while it prints
      Send-Pages $images $p.name $title
      if ($config.front) { [Pakkred.Win]::HoldFor(120) }
      Write-StationLog "printed $title ($($images.Count) page) on $($p.name), state $($p.state)"
      return @{ ok = $true; printer = $p.name; state = $p.state }
    }
    'GET /login' {
      if (-not (Test-Path $loginFile)) { return @{ user = ''; pin = '' } }
      $s = (Get-Content -Path $loginFile -Raw).Trim() | ConvertTo-SecureString
      $c = New-Object System.Management.Automation.PSCredential('x', $s)
      $two = $c.GetNetworkCredential().Password.Split("`n")
      return @{ user = $two[0]; pin = $two[1] }
    }
    'POST /login' {
      if ($body) { ConvertTo-SecureString $body -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Path $loginFile -Encoding ASCII }
      elseif (Test-Path $loginFile) { Remove-Item -LiteralPath $loginFile -Force }
      return @{ ok = $true }
    }
    'POST /front' {
      if (-not $NoBrowser -and -not (Get-StationBrowser)) { Start-StationBrowser; return @{ ok = $true } }
      return @{ ok = [bool](Show-Station) }
    }
    'POST /exit' { $script:quit = $true; return @{ ok = $true } }
  }
  throw 'not-found'
}

# ---------- Small web server ----------
function Read-Request($client) {
  $stream = $client.GetStream()
  $stream.ReadTimeout = 5000
  $buf = New-Object byte[] 65536
  $data = New-Object System.IO.MemoryStream
  $head = $null
  $need = -1
  while ($true) {
    if ($null -eq $head) {
      $text = [Text.Encoding]::ASCII.GetString($data.ToArray())
      $end = $text.IndexOf("`r`n`r`n")
      if ($end -ge 0) {
        $head = $text.Substring(0, $end)
        $len = 0
        if ($head -match '(?im)^content-length:\s*(\d+)') { $len = [int64]$Matches[1] }
        if ($len -gt 80MB) { throw 'too-big' }
        $start = $end + 4
        $need = $start + $len
      } elseif ($data.Length -gt 32KB) { throw 'bad-request' }
    }
    if ($need -ge 0 -and $data.Length -ge $need) { break }
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { throw 'closed' }
    $data.Write($buf, 0, $n)
  }
  $lines = $head -split "`r`n"
  $first = $lines[0].Split(' ')
  $h = @{}
  foreach ($l in $lines[1..($lines.Count - 1)]) { $c = $l.IndexOf(':'); if ($c -gt 0) { $h[$l.Substring(0, $c).ToLower()] = $l.Substring($c + 1).Trim() } }
  $target = $first[1].Split('?')
  $q = @{}
  if ($target.Count -gt 1) {
    foreach ($kv in $target[1].Split('&')) {
      $e = $kv.IndexOf('=')
      if ($e -gt 0) { $q[$kv.Substring(0, $e)] = [Uri]::UnescapeDataString($kv.Substring($e + 1).Replace('+', ' ')) }
    }
  }
  return @{ method = $first[0]; path = $target[0]; q = $q; headers = $h; body = [Text.Encoding]::UTF8.GetString($data.ToArray(), $start, $need - $start) }
}
function Send-Response($client, [int]$code, $body) {
  $json = [byte[]]@()
  if ($null -ne $body) { $json = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $body -Depth 5 -Compress)) }
  $head = "HTTP/1.1 $code X`r`nAccess-Control-Allow-Origin: $site`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST`r`nAccess-Control-Allow-Headers: x-station`r`n" +
    "Access-Control-Allow-Private-Network: true`r`nAccess-Control-Max-Age: 600`r`nCache-Control: no-store`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($json.Length)`r`nConnection: close`r`n`r`n"
  $b = [Text.Encoding]::ASCII.GetBytes($head)
  $s = $client.GetStream()
  $s.WriteTimeout = 5000
  $s.Write($b, 0, $b.Length)
  if ($json.Length) { $s.Write($json, 0, $json.Length) }
  $s.Flush()
}
function Invoke-Client($client) {
  $ErrorActionPreference = 'Stop'
  try {
    $r = Read-Request $client
    # Only our own web page may talk to this helper (other web sites and rebound host names are refused)
    if ($r.headers['origin'] -ne $site -or $r.headers['host'] -ne "127.0.0.1:$Port") { Send-Response $client 403 @{ error = 'forbidden' }; return }
    if ($r.method -eq 'OPTIONS') { Send-Response $client 204 $null; return }
    if ($r.headers['x-station'] -ne '1') { Send-Response $client 403 @{ error = 'forbidden' }; return }
    try { $out = Invoke-Station $r.method $r.path $r.q $r.body } catch {
      $m = $_.Exception.Message
      Write-StationLog "$($r.method) $($r.path) failed: $m"
      Send-Response $client $(if ($m -eq 'not-found') { 404 } else { 500 }) @{ error = $m }
      return
    }
    Send-Response $client 200 $out
  } catch { } finally { $client.Close() }
}

Write-StationLog "start v$version for $site"
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { Write-StationLog "port $Port is in use: the page cannot reach this helper"; $listener = $null }

for ($i = 0; $i -lt 30 -and -not $NoBrowser -and (Get-Service Spooler).Status -ne 'Running'; $i++) { Start-Sleep 1 }
Update-Printers
Update-Keyboards
$a = Get-ActivePrinter
Write-StationLog "printer: $(if ($a) { "$($a.name) ($($a.state))" } else { 'none' }), scanner: $((Get-Scanner).link)"

if (-not $NoBrowser -and -not (Get-StationBrowser)) {
  # Right after sign-in the network may not be up yet: wait up to 90 s so the page does not open on an error
  $u = [Uri]$Url
  for ($i = 0; $i -lt 45; $i++) {
    $t = New-Object System.Net.Sockets.TcpClient
    try { if ($t.ConnectAsync($u.Host, $u.Port).Wait(2000)) { $t.Close(); break } } catch { Start-Sleep 1 }
    $t.Close()
  }
  Start-StationBrowser
}

if (-not $NoBrowser) { [Pakkred.Win]::StartGuard() }
$waiting = New-Object System.Collections.ArrayList
$tick = 0
$next = [DateTime]::UtcNow.AddSeconds(3)
$gone = 0
while (-not $script:quit) {
  while ($listener -and $listener.Pending()) { [void]$waiting.Add(@{ c = $listener.AcceptTcpClient(); at = [DateTime]::UtcNow }) }
  # Browsers open spare connections: only serve the ones that have sent something, so none can block the others
  foreach ($w in @($waiting.ToArray())) {
    if ($w.c.Available -gt 0) { $waiting.Remove($w); Invoke-Client $w.c }
    elseif (([DateTime]::UtcNow - $w.at).TotalSeconds -gt 15) { $waiting.Remove($w); $w.c.Close() }
  }
  if ([DateTime]::UtcNow -ge $next) {
    $tick++
    if ($tick % 2) { Update-Keyboards } else { Update-Printers }
    if (-not $NoBrowser) {
      $b = Get-StationBrowser
      [Pakkred.Win]::StationPid = $(if ($b) { [int]$b.ProcessId } else { 0 })
      while ($n = [Pakkred.Win]::NextNote()) { Write-StationLog $n }
      if ($b) {
        $gone = 0
        if ($config.front -and [Pakkred.Win]::IdleSeconds() -ge 60) { [void](Show-Station) }
      } elseif (++$gone -ge 4) { Write-StationLog 'window closed'; break }
    }
    $next = [DateTime]::UtcNow.AddSeconds(2)
  }
  Start-Sleep -Milliseconds 40
}
if ($listener) { $listener.Stop() }
if (-not $NoBrowser) {
  $b = Get-StationBrowser
  if ($b) {
    [void](Get-Process -Id $b.ProcessId).CloseMainWindow()
    Start-Sleep 3
    if (Get-Process -Id $b.ProcessId) { Stop-Process -Id $b.ProcessId -Force }
  }
}
Write-StationLog 'exit'
$mutex.ReleaseMutex()
exit 10
