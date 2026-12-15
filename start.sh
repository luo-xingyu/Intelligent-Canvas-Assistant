#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ -f .env ] || cp .env.example .env
[ -x .venv/bin/python ] || python3 -m venv .venv
if ! cmp -s requirements.txt .venv/installed.txt; then
  .venv/bin/python -m pip install -r requirements.txt
  cp requirements.txt .venv/installed.txt
fi
if [ -z "${WSL_DISTRO_NAME:-}" ] && [ ! -d .venv/gtk/webview ]; then
  .venv/bin/python -m pip install --target .venv/gtk 'pywebview==6.2.1'
fi
if [ -n "${WSL_DISTRO_NAME:-}" ] && [ -f scripts/build_native.py ]; then
  .venv/bin/python scripts/build_native.py
fi
.venv/bin/python scripts/build_frontend.py
exec .venv/bin/python app.py "${1:---open}"
