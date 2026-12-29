# setup.ps1 <installer> <docx>: התקנה שקטה, פתיחת מסמך מהתוכנה המותקנת והסרה. לא רץ אם התוכנה כבר מותקנת
param([string]$setup, [string]$doc)
$dir = "$env:LOCALAPPDATA\Programs\RoshemOffice"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\RoshemOffice'
if ((Test-Path $dir) -or (Test-Path $key)) { 'already installed - not touching it'; exit 1 }
$t = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process $setup '/S' -PassThru -Wait
"setup: exit $($p.ExitCode), $([int]$t.Elapsed.TotalSeconds)s, $((Get-ItemProperty $key).DisplayName) $((Get-ItemProperty $key).DisplayVersion), files $(@(Get-ChildItem $dir -Recurse -File).Count)"
& "$PSScriptRoot\window.ps1" $doc "$dir\roshem-office.exe"
# ‎_?= מריץ את ההסרה במקום, כדי שאפשר יהיה לחכות לה
$p = Start-Process "$dir\Uninstall.exe" "/S _?=$dir" -PassThru -Wait
"uninstall: exit $($p.ExitCode)"
if ((Test-Path $dir) -and -not (Get-ChildItem $dir -Recurse -File | Where-Object Name -ne 'Uninstall.exe')) { Remove-Item $dir -Recurse }
$links = "$([Environment]::GetFolderPath('Desktop'))", "$([Environment]::GetFolderPath('Programs'))" | ForEach-Object { Get-ChildItem $_ -Filter 'רושם אופיס.lnk' }
"left: folder $(Test-Path $dir), registration $(Test-Path $key), file type $(Test-Path 'HKCU:\Software\Classes\RoshemOffice.Docx'), shortcuts $(@($links).Count)"
