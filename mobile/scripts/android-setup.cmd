@echo off
rem Android tools for building and running the phone app on this PC (approved 2026-10-16).
rem Java 17 and the command-line tools are already unpacked (no installer, no admin):
rem   %USERPROFILE%\.jdks\jdk-17.0.20.1+1   and   %LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest
rem This script asks YOU to read and accept Google's Android SDK licences, then installs what
rem React Native 0.86 needs (SDK 36, build tools 36.0.0, NDK 27.1) + an emulator (about 5-7 GB).
rem Run it once from a normal terminal:   mobile\scripts\android-setup.cmd

set "JAVA_HOME=%USERPROFILE%\.jdks\jdk-17.0.20.1+1"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\cmdline-tools\latest\bin;%ANDROID_HOME%\platform-tools;%PATH%"

echo.
echo === 1. Read and accept the Android SDK licences (type y for each) ===
call sdkmanager --licenses

echo.
echo === 2. SDK 36, build tools, NDK, emulator and a phone image ===
call sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006" "emulator" "system-images;android-36;google_apis;x86_64"

echo.
echo === 3. A Pixel-like emulator named trustlink ===
echo no | call avdmanager create avd -n trustlink -k "system-images;android-36;google_apis;x86_64" -d pixel_7 --force

echo.
echo Done. Set these two for your user once (System settings ^> Environment variables), or tell Claude:
echo   JAVA_HOME=%JAVA_HOME%
echo   ANDROID_HOME=%ANDROID_HOME%
echo The emulator needs "Windows Hypervisor Platform" turned on (Windows features); WSL2 usually has it.
