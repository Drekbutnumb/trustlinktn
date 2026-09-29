@echo off
REM Start Postgres, Redis and storage in Ubuntu (Docker Engine, no Docker Desktop).
cd /d "%~dp0"
wsl -d Ubuntu docker compose up -d
