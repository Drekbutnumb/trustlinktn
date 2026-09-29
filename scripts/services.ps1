# Dev services (Postgres, Redis, storage) in WSL Ubuntu with Docker Engine.
#   start : start the containers, wait until they're healthy, keep Ubuntu awake,
#           and launch the idle watcher
#   stop  : stop the containers and shut Ubuntu down -> all its RAM goes back to Windows
#   status: show what's running
#   watch : (internal) stop everything after $IdleMinutes without any connection
# The backend starts them automatically when needed (app/core/dev_services.py).
param(
    [ValidateSet("start", "stop", "status", "watch")][string]$Action = "status",
    [int]$IdleMinutes = 30
)

$Root = Split-Path -Parent $PSScriptRoot
$Distro = "Ubuntu"
$KeepAliveArgs = "--exec sleep infinity"
$Ports = 5432, 6379, 8333

function Get-KeepAlive {
    Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" |
        Where-Object { $_.CommandLine -like "*-d $Distro $KeepAliveArgs*" }
}

function Get-Watcher {
    Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.CommandLine -like "*services.ps1*watch*" -and $_.ProcessId -ne $PID }
}

function Compose([string[]]$ComposeArgs) {
    Push-Location $Root
    wsl -d $Distro docker compose @ComposeArgs
    Pop-Location
}

function Stop-Services {
    Compose @("stop")
    Get-KeepAlive | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    wsl --terminate $Distro | Out-Null
}

switch ($Action) {
    "start" {
        if (-not (Get-KeepAlive)) {
            # WSL shuts Ubuntu down when nothing on Windows uses it; this keeps it up.
            Start-Process wsl.exe -WindowStyle Hidden -ArgumentList "-d $Distro $KeepAliveArgs"
        }
        Compose @("up", "-d")
        # Wait until every service reports healthy (max ~60 s).
        for ($i = 0; $i -lt 30; $i++) {
            Push-Location $Root
            $health = wsl -d $Distro docker compose ps --format "{{.Health}}"
            Pop-Location
            $healthy = @($health | Where-Object { $_ -eq "healthy" }).Count
            if ($healthy -ge 3) { break }
            Start-Sleep -Seconds 2
        }
        if (-not (Get-Watcher)) {
            Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @(
                "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"",
                "watch", "-IdleMinutes", $IdleMinutes
            )
        }
    }
    "stop" {
        Stop-Services
        Get-Watcher | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Write-Host "Services stopped, Ubuntu shut down (memory released)."
    }
    "status" {
        Write-Host "Keep-alive running: $([bool](Get-KeepAlive))"
        Write-Host "Idle watcher running: $([bool](Get-Watcher))"
        Compose @("ps", "--format", "{{.Service}}: {{.Status}}")
    }
    "watch" {
        $idle = 0
        while ($true) {
            Start-Sleep -Seconds 60
            if (-not (Get-KeepAlive)) { break }  # stopped by hand
            $inUse = Get-NetTCPConnection -State Established -RemotePort $Ports -ErrorAction SilentlyContinue
            if ($inUse) { $idle = 0 } else { $idle++ }
            if ($idle -ge $IdleMinutes) {
                Stop-Services
                break
            }
        }
    }
}
