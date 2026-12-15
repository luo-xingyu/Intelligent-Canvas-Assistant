@echo off
cd /d "%~dp0"
wsl.exe --cd "%CD%" sh ./start.sh %1
if errorlevel 1 pause
