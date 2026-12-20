#!/bin/bash
# Build on Ubuntu 22.04 x86-64. GTK/WebKit and its Python GI bindings stay on the host.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
: "${APPIMAGE_RUNTIME:?Set APPIMAGE_RUNTIME to the x86_64 type-2 runtime}"
B=$(mktemp -d)
trap 'rm -rf "$B"' EXIT
D=$B/ZhiKe
mkdir -p "$D/runtime/bin" "$D/runtime/lib" "$ROOT/dist"
uv python install 3.12
py=$(uv python find --managed-python 3.12)
prefix=$("$py" -c 'import sys;print(sys.base_prefix)')
cp -L "$py" "$D/runtime/bin/python3"
cp -a "$prefix/lib/libpython3.12.so.1.0" "$prefix/lib/python3.12" "$D/runtime/lib/"
# A small first-run dialog also works on minimal desktops without GTK or a browser.
cp -a "$prefix/lib/"{libtcl*.so,tcl[0-9]*,tk[0-9]*} "$D/runtime/lib/"
cp "$prefix/LICENSE"* "$D/runtime/" 2>/dev/null || true
site=$D/runtime/lib/python3.12/site-packages
# No package installer or IDLE in the immutable image.
rm -rf "$site" "$D/runtime/lib/python3.12/ensurepip" "$D/runtime/lib/python3.12/idlelib"
# RapidOCR needs cv2, not the OpenCV GUI. Resolve its other dependencies normally.
echo 'opencv-python-headless==4.11.0.86' >"$B/vision.in"
uv pip compile --python "$py" --no-emit-package opencv-python requirements.txt "$B/vision.in" -o "$B/runtime.txt" >/dev/null
uv pip install --python "$py" --link-mode=copy --target "$site" --no-deps -r "$B/runtime.txt"
uv pip install --python "$py" --link-mode=copy --target "$D/app/gtk" 'pywebview==6.2.1'
rm -rf "$D/app/gtk/webview/lib" "$site/playwright/driver/package/types"

# The Python OCR binding embeds ORT; the separate C SDK is not used.
rm -f "$site"/onnxruntime/capi/libonnxruntime.so.*
strip --strip-unneeded "$site/playwright/driver/node"
"$py" scripts/stage.py "$D"
cat >"$D/AppRun" <<'RUN'
#!/bin/sh
set -eu
here=$(dirname "$(readlink -f "$0")")
export ZHIKE_START="${APPIMAGE:-$here/AppRun}"
unset PYTHONHOME PYTHONPATH WSL_DISTRO_NAME
export PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1
umask 077
dir="${XDG_DATA_HOME:-$HOME/.local/share}/zhike"
mkdir -p "$dir"
cd "$dir"
[ -e .env ] || cp "$here/app/.env.example" .env
case "${1:-}" in
 --mcp) exec "$here/runtime/bin/python3" "$here/app/connector.py";;
 --self-test) exec "$here/runtime/bin/python3" -c 'import sys;sys.path.insert(0,sys.argv[1]);import app,school,cv2;from documents import reader;reader();print(app.student.VERSION)' "$here/app";;
esac
exec "$here/runtime/bin/python3" "$here/app/app.py" "${1:---open}"
RUN
chmod +x "$D/AppRun"
cat >"$D/zhike.desktop" <<'DESK'
[Desktop Entry]
Type=Application
Name=ZhiKe
Name[zh_CN]=知课
Exec=AppRun
Icon=zhike
Terminal=false
Categories=Education;
DESK
cp static/zhike.svg "$D/zhike.svg"
XDG_DATA_HOME="$B/test" "$D/AppRun" --self-test
mksquashfs "$D" "$B/app.sq" -noappend -comp zstd -Xcompression-level 22 -b 1M -processors 3 -no-progress -all-root
out="$ROOT/dist/ZhiKe-Linux-x86_64.AppImage"
cat "$APPIMAGE_RUNTIME" "$B/app.sq" >"$out"
chmod +x "$out"
XDG_DATA_HOME="$B/verification" "$out" --appimage-extract-and-run --self-test
du -h "$out"
