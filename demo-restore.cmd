@echo off
REM The jury demo: see scripts\demo.ps1 (restore).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\demo.ps1" restore
