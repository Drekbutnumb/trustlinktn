@echo off
REM Start Postgres, Redis and storage (Ubuntu, Docker Engine) and keep them up.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\services.ps1" start
