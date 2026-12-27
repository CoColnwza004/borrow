' Opens the print station without any window and keeps it open (run at sign-in and from the desktop icon).
' On the counter PC something ends PowerShell within a second of being started at sign-in, with no crash report,
' while the same command works a few minutes later. So: start it again until it stays, and write down the exit code.
' start-station.ps1 ends with code 10 when it closes on purpose (Exit, window closed, already running): then stop here.
Option Explicit
Dim sh, fso, dir, cmd, code, started, fails
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = sh.ExpandEnvironmentStrings("%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe") & _
  " -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\start-station.ps1"""
If WScript.Arguments.Count > 0 Then cmd = cmd & " -Url """ & WScript.Arguments(0) & """"

fails = 0
Do
  started = Now
  code = -1
  On Error Resume Next
  code = sh.Run(cmd, 0, True)
  On Error GoTo 0
  If code = 10 Then WScript.Quit 0
  If DateDiff("s", started, Now) > 120 Then fails = 0
  fails = fails + 1
  Note "station ended by itself after " & DateDiff("s", started, Now) & " s, code " & code & " (try " & fails & ")"
  If fails >= 60 Then Note "gave up opening the station": WScript.Quit 1
  WScript.Sleep 5000
Loop

Sub Note(text)
  Dim f, t
  t = Now
  On Error Resume Next
  Set f = fso.OpenTextFile(dir & "\station.log", 8, True)
  f.WriteLine Year(t) & "-" & Two(Month(t)) & "-" & Two(Day(t)) & " " & Two(Hour(t)) & ":" & Two(Minute(t)) & ":" & Two(Second(t)) & " " & text
  f.Close
  On Error GoTo 0
End Sub
Function Two(n)
  Two = Right("0" & n, 2)
End Function
