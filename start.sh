#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ -f .env ] || cp .env.example .env
[ -x .venv/bin/python ] || python3 -m venv .venv
if ! cmp -s requirements.txt .venv/installed.txt; then
  .venv/bin/python -m pip install -r requirements.txt
  cp requirements.txt .venv/installed.txt
fi
if [ -z "${WSL_DISTRO_NAME:-}" ] && ! .venv/bin/python -c 'import PySide6.QtWebEngineWidgets' 2>/dev/null; then
  .venv/bin/python -m pip install 'PySide6>=6.7,<7'
fi
if [ -n "${WSL_DISTRO_NAME:-}" ] && [ -f scripts/build_native.py ]; then
  .venv/bin/python scripts/build_native.py
fi
exec .venv/bin/python app.py "${1:---open}"
