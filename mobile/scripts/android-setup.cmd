@echo off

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
