@echo off
setlocal
cd /d "%~dp0"
if not exist ".env" copy .env.example .env
if not exist ".winenv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (python -m venv .winenv) else (py -3 -m venv .winenv)
)
if not exist ".winenv\Scripts\python.exe" goto fail
fc /b requirements.txt .winenv\installed.txt >nul 2>nul
if errorlevel 1 (
 .winenv\Scripts\python.exe -m pip install -r requirements.txt || goto fail
 copy /y requirements.txt .winenv\installed.txt >nul
)
.winenv\Scripts\python.exe scripts\build_frontend.py || goto fail
if exist scripts\build_native.py (
 .winenv\Scripts\python.exe scripts\build_native.py || goto fail
)
if "%~1"=="--background" (
 start "" .winenv\Scripts\pythonw.exe app.py --background
 exit /b 0
)
.winenv\Scripts\python.exe app.py --open || goto fail
exit /b 0
:fail
echo Check Python 3.11-3.13 and pip.
pause
exit /b 1
