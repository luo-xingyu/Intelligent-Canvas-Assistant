#!/bin/sh
set -eu
here=$(pwd)
version=$(cat VERSION)
dir="${XDG_DATA_HOME:-$HOME/.local/share}/zhike"
mkdir -p "$dir"
umask 077
runtime="$dir/runtime-$version"
if [ ! -x "$runtime/bin/python3" ]; then
    temp=$(mktemp -d "$dir/unpack.XXXXXX")
    trap 'rm -rf "$temp"' EXIT
    tar -xzf "$here/runtime.tar.gz" -C "$temp"
    mv -T "$temp/runtime" "$runtime"
    rmdir "$temp"
    trap - EXIT
fi
unset PYTHONHOME PYTHONPATH
export PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1
cd "$dir"
[ -e .env ] || cp "$here/.env.example" .env
exec "$runtime/bin/python3" "$here/app.py" "${1:---open}"
