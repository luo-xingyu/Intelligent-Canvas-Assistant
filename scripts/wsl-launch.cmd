@echo off
cd /d "%~dp0"
wsl.exe --cd "%CD%" sh ./wsl-launch.sh %1
if errorlevel 1 pause
