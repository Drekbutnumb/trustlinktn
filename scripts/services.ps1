# Dev services (Postgres, Redis, storage) in WSL Ubuntu with Docker Engine.
#   start : start the containers and keep Ubuntu awake (hidden background process)
#   stop  : stop the containers and shut Ubuntu down -> all its RAM goes back to Windows
#   status: show what's running
param([ValidateSet("start", "stop", "status")][string]$Action = "status")

$Root = Split-Path -Parent $PSScriptRoot
$Distro = "Ubuntu"
$KeepAliveArgs = "--exec sleep infinity"

function Get-KeepAlive {
    Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" |
        Where-Object { $_.CommandLine -like "*-d $Distro $KeepAliveArgs*" }
}

switch ($Action) {
    "start" {
        if (-not (Get-KeepAlive)) {
            # WSL shuts Ubuntu down when nothing on Windows uses it; this keeps it up.
            Start-Process wsl.exe -WindowStyle Hidden -ArgumentList "-d $Distro $KeepAliveArgs"
        }
        Push-Location $Root
        wsl -d $Distro docker compose up -d
        Pop-Location
    }
    "stop" {
        Push-Location $Root
        wsl -d $Distro docker compose stop
        Pop-Location
        Get-KeepAlive | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
        wsl --terminate $Distro | Out-Null
        Write-Host "Services stopped, Ubuntu shut down (memory released)."
    }
    "status" {
        $alive = [bool](Get-KeepAlive)
        Write-Host "Keep-alive running: $alive"
        Push-Location $Root
        wsl -d $Distro docker compose ps --format "{{.Service}}: {{.Status}}"
        Pop-Location
    }
}
