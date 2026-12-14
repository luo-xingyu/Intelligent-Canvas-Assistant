@echo off
cd /d "%~dp0"
if exist ".venv\bin\python" (
  wsl.exe --cd "%CD%" .venv/bin/python app.py --open
) else (
  if not exist ".env" copy .env.example .env
  if not exist ".winenv\Scripts\python.exe" py -3 -m venv .winenv
  .winenv\Scripts\python.exe -m pip install -r requirements.txt || goto end
  .winenv\Scripts\python.exe app.py --open
)
:end
pause
