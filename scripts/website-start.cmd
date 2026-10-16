@echo off
rem The website for the demo (called by demo-start.cmd): build it, then start it on :3000.
rem The build needs no internet (the fonts are in frontend\public\fonts). If it fails anyway, the
rem last build is started instead.
cd /d "%~dp0..\frontend"
call pnpm build
if errorlevel 1 (
  echo.
  echo The build failed. Starting the last build.
  findstr /c:"127.0.0.1:8001" .next\routes-manifest.json >nul 2>&1 && echo WARNING: the last build talks to the e2e API ^(:8001^), not the demo API ^(:8000^): fix the build error and run demo-start.cmd again.
  echo.
)
call pnpm start
