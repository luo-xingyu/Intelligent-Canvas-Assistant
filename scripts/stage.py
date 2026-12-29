"""Release payload allowlist. Never copy a developer profile or virtual environment."""

from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / "VERSION").read_text(encoding="ascii").strip()
MODULES = """app ai_gateway archive_jobs profile_store canvas campus_files local_data school runtime_manager downloads updater codex_bridge connections connector
desktop documents document_worker filters guidance intelligence reader student retrieval service skills timetable workflows""".split()


def payload(dest, windows=False):
    dest.mkdir(parents=True, exist_ok=True)
    for name in [*(f"{module}.py" for module in MODULES), "VERSION", ".env.example"]:
        shutil.copy2(ROOT / name, dest)
    static = ROOT / "static"
    if not (static / "dist/index.html").is_file():
        raise SystemExit("Build frontend first: python scripts/build_frontend.py")
    shutil.copytree(static / "dist", dest / "static/dist")
    for filename in ("zhike.svg", "LUCIDE-LICENSE.txt", "math/LICENSE"):
        path = dest / "static" / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(static / filename, path)
    native = dest / "native/windows"
    native.mkdir(parents=True)
    if windows:
        shutil.copy2(ROOT / "tray.ps1", dest)
        for file in (
            "ZhiKe.exe",
            "Microsoft.Web.WebView2.Core.dll",
            "Microsoft.Web.WebView2.WinForms.dll",
            "WebView2Loader.dll",
            "handoff.js",
            "LICENSE.txt",
            "NOTICE.txt",
        ):
            shutil.copy2(ROOT / "native/windows" / file, native)
    else:
        shutil.copy2(ROOT / "native/linux_window.py", dest / "native")
        shutil.copy2(ROOT / "scripts/wsl_interop.py", dest / "native")
    shutil.copy2(ROOT / "native/windows/lecture.js", native)
    shutil.copy2(ROOT / "native/windows/login.cjs", native)


def prune(folder):
    for path in list(folder.rglob("*")):
        if (
            path.name in {"tests", "__pycache__", ".local-browsers", "test"}
            and path.is_dir()
        ):
            shutil.rmtree(path)
        elif path.suffix in {".pyc", ".pyo"} or path.name == "direct_url.json":
            path.unlink(missing_ok=True)


if __name__ == "__main__":
    import sys

    directory = Path(sys.argv[1])
    payload(directory / "app")
    prune(directory)
