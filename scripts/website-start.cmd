@echo off
rem The website for the demo (called by demo-start.cmd): build it, then start it on :3000.
rem The build fetches the fonts from Google Fonts: without the internet it fails, and the last build
rem is started instead (run demo-start.cmd once with the internet before demo day).
cd /d "%~dp0..\frontend"
call pnpm build
if errorlevel 1 (
  echo.
  echo The build failed ^(no internet? it fetches the fonts from Google Fonts^). Starting the last build.
  findstr /c:"127.0.0.1:8001" .next\routes-manifest.json >nul 2>&1 && echo WARNING: the last build talks to the e2e API ^(:8001^), not the demo API ^(:8000^): build once with the internet.
  echo.
)
call pnpm start
