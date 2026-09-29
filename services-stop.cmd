@echo off
REM Stop the services and shut Ubuntu down: all its memory goes back to Windows. Data is kept.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\services.ps1" stop
