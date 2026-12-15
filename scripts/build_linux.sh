#!/bin/bash
# Ubuntu x86-64 build host: uv, mksquashfs, nfpm, type-2 AppImage runtime.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
VERSION=$(cat VERSION)
B=${ZHIKE_BUILD:-$(mktemp -d)}
D="$B/ZhiKe"
mkdir -p "$D/app/native" "$ROOT/dist"
if [[ ! -d "$B/env" ]]; then uv venv --python 3.12 "$B/env"; fi
uv pip install --python "$B/env/bin/python" -r requirements.txt PySide6
if [[ ! -d "$D/runtime" ]]; then
 cp -a "$("$B/env/bin/python" -c 'import sys;print(sys.base_prefix)')/." "$D/runtime/"
 cp -a "$B/env/lib/python3.12/site-packages/." "$D/runtime/lib/python3.12/site-packages/"
fi
if [[ -n "${ZHIKE_COMPAT:-}" ]]; then
 mkdir -p "$D/compat"
 cp -a "$ZHIKE_COMPAT"/usr/lib/x86_64-linux-gnu/. "$D/compat/"
 cp -a "$ZHIKE_COMPAT"/usr/share/doc "$D/compat/"
fi
cp VERSION app.py canvas.py school.py downloads.py updater.py codex_bridge.py connections.py connector.py desktop.py documents.py filters.py guidance.py intelligence.py reader.py retrieval.py service.py skills.py student.py workflows.py .env.example README.md "$D/app"
cp -r static "$D/app/"
mkdir -p "$D/app/native/windows"
cp native/windows/lecture.js "$D/app/native/windows/"
cp native/linux_window.py "$D/app/native"
cat >"$D/AppRun" <<'SH'
#!/bin/sh
set -eu
here=$(dirname "$(readlink -f "$0")")
export ZHIKE_START="${APPIMAGE:-$here/AppRun}"
unset PYTHONPATH PYTHONHOME WSL_DISTRO_NAME
if [ -d "$here/compat" ] && ldd "$here/runtime/lib/python3.12/site-packages/PySide6/Qt/lib/libQt6WebEngineCore.so.6" "$here/runtime/lib/python3.12/site-packages/PySide6/Qt/plugins/platforms/libqxcb.so" | grep -q 'not found'; then
 export LD_LIBRARY_PATH="${LD_LIBRARY_PATH:+$LD_LIBRARY_PATH:}$here/compat"
fi
export PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1
dir="${XDG_DATA_HOME:-$HOME/.local/share}/zhike"
umask 077
mkdir -p "$dir"
cd "$dir"
[ -e .env ] || cp "$here/app/.env.example" .env
if [ "${1:-}" = --mcp ]; then exec "$here/runtime/bin/python3" "$here/app/connector.py"; fi
exec "$here/runtime/bin/python3" "$here/app/app.py" "${1:---open}"
SH
chmod +x "$D/AppRun"
cat >"$D/zhike.desktop" <<'DESK'
[Desktop Entry]
Type=Application
Name=ZhiKe
Name[zh_CN]=知课
Exec=zhike
Icon=zhike
Terminal=false
Categories=Education;
DESK
cp static/zhike.svg "$D/zhike.svg"
cd "$B"
out="$ROOT/dist"
export GZIP=-1
export GOMAXPROCS=4
tar czf "$out/ZhiKe-linux-portable.tar.gz" ZhiKe &
pid=$!
mksquashfs "$D" app.sq -noappend -comp zstd -processors 3 -no-progress
cat "${APPIMAGE_RUNTIME:-$B/runtime}" app.sq >"$out/ZhiKe-x86_64.AppImage"
chmod +x "$out/ZhiKe-x86_64.AppImage"
cat >nfpm.yaml <<YAML
name: zhike
arch: amd64
platform: linux
version: $VERSION
maintainer: ZhiKe
description: ZhiKe student desktop for Canvas
contents:
  - {src: ./ZhiKe, dst: /opt/zhike, type: tree}
  - {src: /opt/zhike/AppRun, dst: /usr/bin/zhike, type: symlink}
  - {src: ./ZhiKe/zhike.desktop, dst: /usr/share/applications/zhike.desktop}
  - {src: ./ZhiKe/zhike.svg, dst: /usr/share/icons/hicolor/scalable/apps/zhike.svg}
YAML
nfpm pkg -p deb -t "$out/ZhiKe-amd64.deb"
nfpm pkg -p rpm -t "$out/ZhiKe-x86_64.rpm"
wait "$pid"
