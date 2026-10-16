# The jury demo in one click, and its data saved / put back.
#   start       : services, the API (reachable from a phone on the same Wi-Fi), the worker, the website
#                 (production build) and the phone app's Expo server, each in its own window; then the
#                 phone check below
#   phone-check : what a phone (Expo Go or the jury APK) needs from this PC, each line [ok] or [fix]
#                 with the command: the addresses in .env and mobile\.env.local, the firewall ports
#                 8000 / 3000 / 8081 / 8333, and storage reachable from the network (mobile\README.md)
#   snapshot    : save the demo database as it is now (after `uv run python -m app.demo.seed --yes-wipe`)
#   restore     : put that saved state back in seconds (and clear Redis: rate limits, SMS codes, caches)
# Called by demo-start.cmd, demo-snapshot.cmd and demo-restore.cmd at the repo root; the phone check
# alone: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\demo.ps1 phone-check
param([ValidateSet("start", "snapshot", "restore", "phone-check")][string]$Action = "start")

$Root = Split-Path -Parent $PSScriptRoot
$Distro = "Ubuntu"
$Dump = Join-Path $Root "data\demo-snapshot.dump"
$MobileEnv = Join-Path $Root "mobile\.env.local"
# Windows Mobile Hotspot always gives the PC this address. The jury APK (mobile\eas.json, profile
# "preview") points there, so it works on any Wi-Fi once the phone joins the PC's hotspot.
$HotspotIp = "192.168.137.1"
# What a phone opens on this PC (the rule names match mobile\README.md).
$PhonePorts = @(
    [pscustomobject]@{ Port = 8000; What = "API"; Rule = "TrustLinkTN API" },
    [pscustomobject]@{ Port = 3000; What = "website"; Rule = "TrustLinkTN website" },
    [pscustomobject]@{ Port = 8081; What = "phone app, Expo"; Rule = "TrustLinkTN app (Expo)" },
    [pscustomobject]@{ Port = 8333; What = "storage: uploads, proof, photos"; Rule = "TrustLinkTN storage" }
)

function Read-EnvFile([string]$Path, [string]$Name) {
    if (-not (Test-Path $Path)) { return "" }
    $line = Get-Content $Path | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -First 1
    if (-not $line) { return "" }
    return ($line -split "=", 2)[1].Trim().Trim('"').Trim("'")
}
function Read-Env([string]$Name, [string]$Default) {
    $value = Read-EnvFile (Join-Path $Root ".env") $Name
    if ($value) { return $value } else { return $Default }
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

# ---------------------------------------------------------------------------------------------------
# Phone check

function Get-HostOf([string]$Url) {
    if ($Url -match "^[a-zA-Z][a-zA-Z0-9+.-]*://(\[[^\]]+\]|[^/:?#\s]+)") { return $Matches[1] }
    return ""
}

function Get-PcAddresses {
    # IPv4 addresses a phone can reach (not loopback, link-local, WSL or Hyper-V's own switch)
    return @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
            $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and
            $_.InterfaceAlias -notmatch "WSL|Default Switch|Loopback|Bluetooth"
        } | ForEach-Object { [pscustomobject]@{ Ip = $_.IPAddress; Alias = $_.InterfaceAlias } })
}

function Select-PhoneAddress($Addresses) {
    # the address of mobile\.env.local when it is one of this PC's, else the hotspot, else Wi-Fi, else any
    $ips = @($Addresses | ForEach-Object { $_.Ip })
    $configured = Get-HostOf (Read-EnvFile $MobileEnv "EXPO_PUBLIC_API_ORIGIN")
    if ($configured -and ($ips -contains $configured)) { return $configured }
    if ($ips -contains $HotspotIp) { return $HotspotIp }
    $wifi = @($Addresses | Where-Object { $_.Alias -match "Wi-Fi|Wireless|WLAN" })
    if ($wifi.Count -gt 0) { return $wifi[0].Ip }
    if ($ips.Count -gt 0) { return $ips[0] }
    return ""
}

function Get-OpenTcpPorts {
    # Local TCP ports opened by enabled inbound "allow" rules of the active network profile ("*" = all:
    # the firewall is off). $null when the rules can't be read. Read through COM: works without
    # administrator rights and in every Windows language.
    try {
        $fw = New-Object -ComObject HNetCfg.FwPolicy2
        $profiles = $fw.CurrentProfileTypes
        $on = $false
        foreach ($p in 1, 2, 4) { if (($profiles -band $p) -and $fw.FirewallEnabled($p)) { $on = $true } }
        if (-not $on) { return , @("*") }
        $open = New-Object System.Collections.Generic.List[string]
        foreach ($rule in $fw.Rules) {
            if (-not $rule.Enabled -or $rule.Direction -ne 1 -or $rule.Action -ne 1) { continue }
            if ($rule.Protocol -ne 6) { continue }
            if (-not ($rule.Profiles -band $profiles)) { continue }
            $ports = "$($rule.LocalPorts)"
            if ($ports -eq "*" -or $ports -eq "") {
                # every port, but only when the rule is not limited to one program or service
                if (-not $rule.ApplicationName -and -not $rule.ServiceName) { $open.Add("*") }
                continue
            }
            foreach ($part in ($ports -split ",")) { $open.Add($part.Trim()) }
        }
        return , $open.ToArray()
    }
    catch { return $null }
}

function Test-PortOpen($OpenPorts, [int]$Port) {
    foreach ($part in $OpenPorts) {
        if ($part -eq "*" -or $part -eq "$Port") { return $true }
        if ($part -match "^(\d+)-(\d+)$" -and $Port -ge [int]$Matches[1] -and $Port -le [int]$Matches[2]) { return $true }
    }
    return $false
}

function Test-Tcp([string]$HostName, [int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { return ($client.ConnectAsync($HostName, $Port).Wait(1500) -and $client.Connected) }
    catch { return $false }
    finally { $client.Close() }
}

function Test-PortProxy([string]$Ip, [int]$Port) {
    foreach ($line in @(netsh interface portproxy show v4tov4 2>$null)) {
        if ($line -match "^\s*(\S+)\s+(\d+)\s+\S+\s+\d+\s*$" -and [int]$Matches[2] -eq $Port -and
            ($Matches[1] -eq $Ip -or $Matches[1] -eq "0.0.0.0" -or $Matches[1] -eq "*")) { return $true }
    }
    return $false
}

function Write-Check([bool]$Ok, [string]$Text, [string[]]$Fix) {
    if ($Ok) {
        Write-Host "  [ok]  $Text" -ForegroundColor Green
        return
    }
    Write-Host "  [fix] $Text" -ForegroundColor Yellow
    foreach ($line in $Fix) { if ($line) { Write-Host "        $line" } }
}

function Show-PhoneCheck {
    $addresses = Get-PcAddresses
    $ip = Select-PhoneAddress $addresses
    Write-Host ""
    if (-not $ip) {
        Write-Host "Phone: this PC has no network address, a phone can't reach it. Turn on Wi-Fi or the Mobile Hotspot." -ForegroundColor Yellow
        return
    }
    $api = "http://${ip}:8000"
    $web = "http://${ip}:3000"
    $storage = "http://${ip}:8333"
    Write-Host "Phone (Expo Go or the jury APK): this PC is $ip on the network"
    Write-Host "  API $api   website $web   storage $storage"
    if ($ip -eq $HotspotIp) {
        Write-Host "  (the PC's Mobile Hotspot: the phone joins it; the jury APK of eas.json points here)"
    }
    else {
        Write-Host "  (the jury APK of eas.json expects $HotspotIp, the PC's Mobile Hotspot; Expo Go works on this address)"
    }
    $others = @($addresses | Where-Object { $_.Ip -ne $ip } | ForEach-Object { "$($_.Ip) ($($_.Alias))" })
    if ($others.Count -gt 0) { Write-Host "  other addresses of this PC: $($others -join ', ')" }

    # 1. the app's addresses (mobile\.env.local; not set = the address of the QR code, the same PC)
    foreach ($entry in @(@("EXPO_PUBLIC_API_ORIGIN", $api), @("EXPO_PUBLIC_WEB_ORIGIN", $web))) {
        $name = $entry[0]
        $want = $entry[1]
        $have = Read-EnvFile $MobileEnv $name
        if (-not $have) {
            Write-Check $true "mobile\.env.local: $name not set (the app takes $want from the QR code)"
        }
        else {
            Write-Check ((Get-HostOf $have) -eq $ip) "mobile\.env.local: $name=$have" @(
                "set $name=$want (or remove the line), then restart the Expo window")
        }
    }

    # 2. the API's addresses (.env): presigned uploads and files, links in messages and QR codes
    $s3 = Read-Env "S3_PUBLIC_ENDPOINT_URL" ""
    if (-not $s3) {
        Write-Check $false ".env: S3_PUBLIC_ENDPOINT_URL is empty (uploads, proof and photos would send a phone to 127.0.0.1)" @(
            "set S3_PUBLIC_ENDPOINT_URL=$storage in .env, then restart the API and worker windows")
    }
    else {
        Write-Check ((Get-HostOf $s3) -eq $ip) ".env: S3_PUBLIC_ENDPOINT_URL=$s3" @(
            "set S3_PUBLIC_ENDPOINT_URL=$storage in .env, then restart the API and worker windows")
    }
    $base = Read-Env "PUBLIC_BASE_URL" "http://127.0.0.1:3000"
    Write-Check ((Get-HostOf $base) -eq $ip) ".env: PUBLIC_BASE_URL=$base (links in messages, receipts and QR codes)" @(
        "set PUBLIC_BASE_URL=$web in .env, then restart the API and worker windows")

    # 3. the Windows firewall
    $open = Get-OpenTcpPorts
    if ($null -eq $open) {
        Write-Host "  [?]   the firewall rules could not be read: allow TCP 8000, 3000, 8081 and 8333 by hand (mobile\README.md)"
    }
    else {
        foreach ($entry in $PhonePorts) {
            $isOpen = Test-PortOpen $open $entry.Port
            if ($isOpen) { $state = "open" } else { $state = "closed" }
            Write-Check $isOpen "firewall: port $($entry.Port) $state ($($entry.What))" @(
                "in an administrator terminal:",
                "netsh advfirewall firewall add rule name=`"$($entry.Rule)`" dir=in action=allow protocol=TCP localport=$($entry.Port)")
        }
    }

    # 4. storage from the network: WSL forwards its ports to 127.0.0.1 only
    if (-not (Test-Tcp "127.0.0.1" 8333)) {
        Write-Check $false "storage does not answer on 127.0.0.1:8333" @("start the services: services-start.cmd")
    }
    elseif (Test-Tcp $ip 8333) {
        Write-Check $true "storage answers on ${ip}:8333"
    }
    elseif (Test-PortProxy $ip 8333) {
        Write-Check $false "storage does not answer on ${ip}:8333 although the port proxy exists" @(
            "in an administrator terminal: Restart-Service iphlpsvc")
    }
    else {
        Write-Check $false "storage does not answer on ${ip}:8333 (WSL forwards its ports to 127.0.0.1 only)" @(
            "in an administrator terminal:",
            "netsh interface portproxy add v4tov4 listenaddress=$ip listenport=8333 connectaddress=127.0.0.1 connectport=8333")
    }
}

# ---------------------------------------------------------------------------------------------------

switch ($Action) {
    "start" {
        & (Join-Path $PSScriptRoot "services.ps1") start
        $ip = Select-PhoneAddress (Get-PcAddresses)
        # uvicorn itself (not `fastapi run`): idle connections kept 75 s, longer than the website's
        # proxy keeps them, so the proxy never reuses one the API is closing (a bare 500).
        Start-Window "TrustLinkTN API :8000" (Join-Path $Root "backend") "uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-keep-alive 75"
        Start-Window "TrustLinkTN worker" (Join-Path $Root "backend") "uv run arq app.workers.main.WorkerSettings"
        Start-Window "TrustLinkTN website :3000" (Join-Path $Root "frontend") "call `"$(Join-Path $PSScriptRoot 'website-start.cmd')`""
        # The QR code carries the address chosen for the phone: the app finds the API (:8000) and the
        # website (:3000) on the same PC (mobile/src/lib/config.ts).
        $expo = "pnpm start"
        if ($ip) { $expo = "set `"REACT_NATIVE_PACKAGER_HOSTNAME=$ip`" && pnpm start" }
        Start-Window "TrustLinkTN phone app (Expo)" (Join-Path $Root "mobile") $expo
        Write-Host ""
        Write-Host "Website: http://127.0.0.1:3000 (ready after its build, about 3 minutes)"
        Show-PhoneCheck
        Write-Host ""
        Write-Host "Put the demo data back between rehearsals: demo-restore.cmd"
    }
    "phone-check" {
        Show-PhoneCheck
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
        # The seed writes dates relative to the moment it ran (deadlines, "the last 24 h", orders that
        # finish by themselves after 7 days): an old snapshot brings old dates back.
        $age = (Get-Date) - (Get-Item $Dump).LastWriteTime
        if ($age.TotalHours -ge 12) {
            Write-Host ""
            Write-Host "WARNING: this snapshot is $([math]::Floor($age.TotalHours)) hours old ($((Get-Item $Dump).LastWriteTime))." -ForegroundColor Yellow
            Write-Host "Its deadlines, 'last 24 h' scenes and 7-day steps are counted from that time." -ForegroundColor Yellow
            Write-Host "On demo day, seed again instead (docs/demo-script.md 'Before the demo'), then demo-snapshot.cmd." -ForegroundColor Yellow
            Write-Host ""
        }
        $linuxDump = (wsl -d $Distro wslpath -a ($Dump -replace "\\", "/")).Trim()
        Push-Location $Root
        wsl -d $Distro sh -c "docker compose exec -T postgres pg_restore -U $User -d $Db --clean --if-exists --no-owner < '$linuxDump'"
        Compose @("exec", "-T", "redis", "redis-cli", "-n", $RedisDb, "FLUSHDB") | Out-Null
        Pop-Location
        Write-Host "The demo data is back to the saved state (Redis cleared: rate limits, codes, caches)."
        Write-Host "Restart the API window if it was running (its caches)."
    }
}
