@echo off
REM Stop the services (data is kept).
cd /d "%~dp0"
wsl -d Ubuntu docker compose stop
