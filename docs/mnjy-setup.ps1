param(
    [string]$Project = 'D:\project\mnjy',
    [switch]$OldServerStopped
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$TunnelDir = 'D:\installation\cloudflared\mnjy'
$TunnelId  = 'fa0729fc-03dd-4e53-9154-9998f6c258f4'
$Port      = 8765

$Python      = 'D:\installation\python\python.exe'
$PythonW     = 'D:\installation\python\pythonw.exe'
$Cloudflared = 'D:\installation\cloudflared\cloudflared.exe'

if (-not (Test-Path $Python)) {
    $cmd = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($cmd) {
        $Python  = $cmd.Source
        $PythonW = Join-Path (Split-Path $cmd.Source) 'pythonw.exe'
    }
}
if (-not (Test-Path $Cloudflared)) {
    $cmd = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
    if ($cmd) { $Cloudflared = $cmd.Source }
}

function Assert-Path([string]$Path, [string]$Label) {
    if (-not (Test-Path $Path)) { throw "Missing ${Label}: $Path" }
}

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script in an elevated PowerShell (Run as Administrator).'
}

Assert-Path $Project 'project folder'
Assert-Path (Join-Path $Project 'app.py') 'app.py'
Assert-Path (Join-Path $Project 'scripts\daily_close.py') 'daily_close.py'
Assert-Path (Join-Path $Project 'data\accounts.sqlite3') 'accounts.sqlite3'
Assert-Path $Python 'python.exe'
Assert-Path $PythonW 'pythonw.exe'
Assert-Path $Cloudflared 'cloudflared.exe'

$ver = (& $Python -c "import sys; print('%d.%d' % sys.version_info[:2])" | Select-Object -Last 1)
if ([version]$ver -lt [version]'3.10') { throw "Python 3.10+ is required, found $ver" }

Write-Host ''
Write-Host 'BEFORE CONTINUING:' -ForegroundColor Yellow
Write-Host '  1. OLD server: cloudflared-mnjy is stopped'
Write-Host '  2. OLD server: mnjy-app and mnjy-daily-close are stopped'
Write-Host '  3. This server has the final project folder including data'
Write-Host ''
if (-not $OldServerStopped) {
    $answer = Read-Host 'Type YES to start'
    if ($answer -ne 'YES') { throw 'Cancelled' }
}

foreach ($name in @('mnjy-app', 'mnjy-daily-close')) {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($task) { Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue }
}
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $Port is already in use."
}

Set-TimeZone -Id 'China Standard Time'

icacls $Project /grant '*S-1-5-18:(OI)(CI)F' /T /Q | Out-Null
icacls $Project /grant '*S-1-5-32-544:(OI)(CI)F' /T /Q | Out-Null

$checkScript = @'
import sqlite3, pathlib, sys
root = pathlib.Path(sys.argv[1])
index_path = root / "data" / "accounts.sqlite3"
paths = [index_path]
index = sqlite3.connect(str(index_path))
index.row_factory = sqlite3.Row
for row in index.execute("SELECT id, db_path FROM accounts ORDER BY id"):
    p = root / row["db_path"]
    print(f"account {row['id']}: {p} exists={p.exists()}")
    if not p.exists():
        raise SystemExit(1)
    paths.append(p)
index.close()
paths += sorted((root / "data" / "accounts").glob("account_*.sqlite3"))
for p in dict.fromkeys(paths):
    con = sqlite3.connect(str(p))
    result = con.execute("PRAGMA integrity_check").fetchone()[0]
    con.close()
    print(f"{p.name}: {result}")
    if result != "ok":
        raise SystemExit(1)
'@

$tmpCheck = Join-Path $env:TEMP ('mnjy_check_' + [guid]::NewGuid().ToString('N') + '.py')
[IO.File]::WriteAllText($tmpCheck, $checkScript, [System.Text.UTF8Encoding]::new($false))
try {
    & $Python $tmpCheck $Project
    if ($LASTEXITCODE -ne 0) { throw 'SQLite integrity check failed' }
} finally {
    Remove-Item $tmpCheck -Force -ErrorAction SilentlyContinue
}

$appArgs = '"{0}" --host 127.0.0.1 --port {1}' -f (Join-Path $Project 'app.py'), $Port
$appAction = New-ScheduledTaskAction -Execute $PythonW -Argument $appArgs -WorkingDirectory $Project
$appTrigger = New-ScheduledTaskTrigger -AtStartup
$appSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'mnjy-app' -Action $appAction -Trigger $appTrigger -Settings $appSettings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

$dailyArgs = '"{0}"' -f (Join-Path $Project 'scripts\daily_close.py')
$dailyAction = New-ScheduledTaskAction -Execute $Python -Argument $dailyArgs -WorkingDirectory $Project
$dailyTrigger = New-ScheduledTaskTrigger -Daily -At '16:30'
$dailySettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'mnjy-daily-close' -Action $dailyAction -Trigger $dailyTrigger -Settings $dailySettings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

function Wait-Health([string]$Url, [int]$Attempts = 20) {
    for ($i = 0; $i -lt $Attempts; $i++) {
        try {
            $r = Invoke-RestMethod -Uri $Url -TimeoutSec 3
            if ($r.ok) { return $true }
        } catch { }
        Start-Sleep -Seconds 1
    }
    return $false
}

Start-ScheduledTask -TaskName 'mnjy-app'
if (-not (Wait-Health "http://127.0.0.1:$Port/api/health" 30)) {
    $info = Get-ScheduledTaskInfo -TaskName 'mnjy-app'
    Write-Host ("LastTaskResult: 0x{0:X}" -f $info.LastTaskResult) -ForegroundColor Red
    $log = Join-Path $Project 'data\server.log'
    if (Test-Path $log) { Get-Content $log -Tail 40 }
    throw 'App did not become healthy.'
}
Write-Host 'App health: OK' -ForegroundColor Green

$configPath = Join-Path $TunnelDir 'config.yml'
$credPath   = Join-Path $TunnelDir ($TunnelId + '.json')
Assert-Path $configPath 'tunnel config'
Assert-Path $credPath 'tunnel credentials'

$configText = [IO.File]::ReadAllText($configPath)
if ($configText -notmatch ('(?m)^tunnel:\s*' + [regex]::Escape($TunnelId))) {
    throw "config.yml does not reference tunnel $TunnelId"
}
if ($configText -notmatch '(?m)^credentials-file:') {
    throw 'config.yml has no credentials-file line'
}
$credForward = $credPath.Replace('\', '/')
$configText = [regex]::Replace($configText, '(?m)^credentials-file:.*$', "credentials-file: $credForward")
[IO.File]::WriteAllText($configPath, $configText, [System.Text.UTF8Encoding]::new($false))
# NOTE: icacls /T with /inheritance:r empties file DACLs (deny-all for SYSTEM); lock the dir and grant files separately.
icacls $TunnelDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /Q | Out-Null
Get-ChildItem $TunnelDir -File | ForEach-Object {
    icacls $_.FullName /grant '*S-1-5-18:F' '*S-1-5-32-544:F' /Q | Out-Null
}

$serviceName = 'cloudflared-mnjy'
if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
    Stop-Service $serviceName -Force -ErrorAction SilentlyContinue
    sc.exe delete $serviceName | Out-Null
    for ($i = 0; $i -lt 10; $i++) {
        if (-not (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Seconds 1
    }
}
$binPath = '"{0}" --config "{1}" tunnel run mnjy' -f $Cloudflared, $configPath
New-Service -Name $serviceName -BinaryPathName $binPath -DisplayName 'Cloudflare Tunnel (mnjy)' -StartupType Automatic | Out-Null
sc.exe config $serviceName start= delayed-auto | Out-Null
sc.exe failure $serviceName reset= 86400 actions= restart/30000/restart/30000/restart/30000 | Out-Null
Start-Service $serviceName
Start-Sleep -Seconds 5
if ((Get-Service $serviceName).Status -ne 'Running') {
    Write-Host 'cloudflared is not running. Test in the foreground:' -ForegroundColor Red
    Write-Host "& `"$Cloudflared`" --config `"$configPath`" tunnel run mnjy"
    throw 'cloudflared service failed to start.'
}
Write-Host 'cloudflared: Running' -ForegroundColor Green

$token = [guid]::NewGuid().ToString('N')
$checkName = 'migration-check-' + $token + '.txt'
$checkFile = Join-Path (Join-Path $Project 'static') $checkName
[IO.File]::WriteAllText($checkFile, $token, [System.Text.UTF8Encoding]::new($false))
try {
    $verified = $false
    for ($i = 0; $i -lt 20; $i++) {
        try {
            $url = "https://tinlongyin.com/static/$checkName?x=" + [guid]::NewGuid().ToString('N')
            $resp = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 8
            if (([string]$resp.Content).Trim() -eq $token) { $verified = $true; break }
        } catch { }
        Start-Sleep -Seconds 2
    }
    if (-not $verified) {
        throw 'Public traffic is not reaching this server. Stop cloudflared-mnjy on the OLD server, then retry.'
    }
} finally {
    Remove-Item $checkFile -Force -ErrorAction SilentlyContinue
}
Write-Host 'Traffic verification: OK' -ForegroundColor Green

foreach ($url in @('https://tinlongyin.com/api/health', 'https://www.tinlongyin.com/api/health', 'https://mnjy.tinlongyin.com/api/health')) {
    if (-not (Wait-Health $url 15)) { throw "Public health failed: $url" }
    Write-Host "OK $url" -ForegroundColor Green
}

Write-Host ''
Write-Host 'Startup complete.' -ForegroundColor Green
Write-Host 'Browser check: 3 accounts, trades, HK fee 116160/133840, annual 11/25.'
Write-Host 'Then reboot this server and verify public health again.' -ForegroundColor Yellow