"""Stage a self-contained 64-bit Python application for NSIS."""

import os
import shutil
import subprocess
import sys
from urllib.request import urlopen
from zipfile import ZipFile

from build_native import build
from stage import ROOT, payload, prune

PYTHON = "3.12.10"
STAGE = ROOT / "build/windows"


def main():
    build()
    (ROOT / "dist").mkdir(exist_ok=True)
    if STAGE.exists():
        shutil.rmtree(STAGE)
    payload(STAGE, windows=True)
    runtime = STAGE / "runtime"
    name = f"python-{PYTHON}-embed-amd64.zip"
    archive = ROOT / "build" / name
    if not archive.exists():
        with urlopen(
            f"https://www.python.org/ftp/python/{PYTHON}/{name}", timeout=120
        ) as response:
            archive.with_suffix(".part").write_bytes(response.read())
        archive.with_suffix(".part").replace(archive)
    with ZipFile(archive) as z:
        z.extractall(runtime)
    (runtime / "python312._pth").write_text(
        "python312.zip\n.\n..\nLib/site-packages\nimport site\n", encoding="ascii"
    )
    pip = [sys.executable, "-m", "pip"] if os.name == "nt" else ["uv", "pip"]
    platform_args = (
        []
        if os.name == "nt"
        else ["--python-platform", "windows", "--python-version", "3.12"]
    )
    subprocess.run(
        [
            *pip,
            "install",
            *platform_args,
            "--only-binary=:all:",
            "--no-compile" if os.name == "nt" else "--link-mode=copy",
            "--target",
            str(runtime / "Lib/site-packages"),
            "-r",
            str(ROOT / "requirements.txt"),
        ],
        check=True,
        cwd=ROOT,
    )
    prune(STAGE)


if __name__ == "__main__":
    main()
