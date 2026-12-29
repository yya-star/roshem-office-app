# window.ps1 <docx> [exe]: התוכנה כמו שהמשתמש מפעיל אותה – החלון נפתח עם שם המסמך, וסגירתו מסיימת את התוכנה
param([string]$doc, [string]$exe = (Join-Path (Split-Path $PSScriptRoot) 'dist\roshem-office.exe'))
$data = Join-Path $env:TEMP "RoshemOffice"
$t = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process -FilePath $exe -ArgumentList "-data `"$data`" `"$doc`"" -PassThru
$name = [IO.Path]::GetFileName($doc)
$win = $null
while ($t.Elapsed.TotalSeconds -lt 60 -and -not $win -and -not $p.HasExited) {
  Start-Sleep -Milliseconds 300
  $p.Refresh()
  if ($p.MainWindowTitle -like "*$name*") { $win = $p }
}
"window with the document name: $([bool]$win) after $([int]$t.Elapsed.TotalSeconds)s"
if ($win) {
  Start-Sleep 6
  "close sent: $($p.CloseMainWindow())"
  "program ended with the window: $($p.WaitForExit(20000))"
}
if (-not $p.HasExited) { cmd /c "taskkill /PID $($p.Id) /T /F >nul 2>&1"; 'stopped by the test' }
"left over folders: $(@(Get-ChildItem $data -Filter run-*).Count)"
