# The jury demo in one click, and its data saved / put back.
#   start    : services, the API (reachable from a phone on the same Wi-Fi), the worker, the website
#              (production build) and the phone app's Expo server, each in its own window
#   snapshot : save the demo database as it is now (after `uv run python -m app.demo.seed --yes-wipe`)
#   restore  : put that saved state back in seconds (and clear Redis: rate limits, SMS codes, caches)
# Called by demo-start.cmd, demo-snapshot.cmd and demo-restore.cmd at the repo root.
param([ValidateSet("start", "snapshot", "restore")][string]$Action = "start")

$Root = Split-Path -Parent $PSScriptRoot
$Distro = "Ubuntu"
$Dump = Join-Path $Root "data\demo-snapshot.dump"

function Read-Env([string]$Name, [string]$Default) {
    $line = Get-Content (Join-Path $Root ".env") | Where-Object { $_ -match "^$Name=" } | Select-Object -First 1
    if ($line) { return ($line -split "=", 2)[1].Trim() } else { return $Default }
}
$Db = Read-Env "POSTGRES_DB" "trustlink"
$User = Read-Env "POSTGRES_USER" "trustlink"
$RedisDb = Read-Env "REDIS_DB" "0"

function Compose([string[]]$ComposeArgs) {
    Push-Location $Root
    wsl -d $Distro docker compose @ComposeArgs
    Pop-Location
}

function Start-Window([string]$Title, [string]$Dir, [string]$Command) {
    Start-Process cmd.exe -ArgumentList "/k", "title $Title && cd /d `"$Dir`" && $Command" -WorkingDirectory $Dir
}

switch ($Action) {
    "start" {
        & (Join-Path $PSScriptRoot "services.ps1") start
        Start-Window "TrustLinkTN API :8000" (Join-Path $Root "backend") "uv run fastapi run app/main.py --host 0.0.0.0 --port 8000"
        Start-Window "TrustLinkTN worker" (Join-Path $Root "backend") "uv run arq app.workers.main.WorkerSettings"
        Start-Window "TrustLinkTN website :3000" (Join-Path $Root "frontend") "pnpm build && pnpm start"
        Start-Window "TrustLinkTN phone app (Expo)" (Join-Path $Root "mobile") "pnpm start"
        $ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -match "Wi-Fi|Wireless|WLAN" -and $_.IPAddress -notlike "169.*" } | Select-Object -First 1).IPAddress
        Write-Host ""
        Write-Host "Website: http://127.0.0.1:3000 (ready after its build, about 3 minutes)"
        if ($ip) {
            Write-Host "Phone: mobile\.env.local must say EXPO_PUBLIC_API_ORIGIN=http://${ip}:8000 ; scan the QR code with Expo Go"
        }
        Write-Host "Put the demo data back between rehearsals: demo-restore.cmd"
    }
    "snapshot" {
        New-Item -ItemType Directory -Force (Split-Path $Dump) | Out-Null
        # the bytes stay on the Linux side (PowerShell 5.1 pipes would turn them into text)
        $linuxDump = (wsl -d $Distro wslpath -a ($Dump -replace "\\", "/")).Trim()
        Push-Location $Root
        wsl -d $Distro sh -c "docker compose exec -T postgres pg_dump -U $User -Fc $Db > '$linuxDump'"
        Pop-Location
        if ((Get-Item $Dump).Length -lt 1024) { Write-Error "The snapshot looks empty: are the services up (services-start.cmd)?"; exit 1 }
        Write-Host "Saved the demo database to $Dump ($([math]::Round((Get-Item $Dump).Length / 1MB, 1)) MB)."
    }
    "restore" {
        if (-not (Test-Path $Dump)) { Write-Error "No snapshot yet: run demo-snapshot.cmd once after seeding."; exit 1 }
        $linuxDump = (wsl -d $Distro wslpath -a ($Dump -replace "\\", "/")).Trim()
        Push-Location $Root
        wsl -d $Distro sh -c "docker compose exec -T postgres pg_restore -U $User -d $Db --clean --if-exists --no-owner < '$linuxDump'"
        Compose @("exec", "-T", "redis", "redis-cli", "-n", $RedisDb, "FLUSHDB") | Out-Null
        Pop-Location
        Write-Host "The demo data is back to the saved state (Redis cleared: rate limits, codes, caches)."
        Write-Host "Restart the API window if it was running (its caches)."
    }
}
