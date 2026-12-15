"""Bootstrap the source checkout, without requiring Node on packaged installations."""

from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "frontend"


def main():
    output = ROOT / "static/dist/index.html"
    sources = [
        WEB / name
        for name in (
            "index.html",
            "package.json",
            "package-lock.json",
            "vite.config.ts",
            "tsconfig.json",
        )
    ]
    sources.extend((WEB / "src").rglob("*.*"))
    sources.extend((ROOT / "static").glob("*.css"))
    if output.is_file() and all(
        p.stat().st_mtime <= output.stat().st_mtime for p in sources
    ):
        return
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit(
            "Install Node.js 22 and npm to build the desktop interface from source."
        )
    lock = WEB / "node_modules/.package-lock.json"
    if (
        not lock.is_file()
        or lock.stat().st_mtime < (WEB / "package-lock.json").stat().st_mtime
    ):
        subprocess.run([npm, "ci"], cwd=WEB, check=True)
    subprocess.run([npm, "run", "build"], cwd=WEB, check=True)


if __name__ == "__main__":
    main()
