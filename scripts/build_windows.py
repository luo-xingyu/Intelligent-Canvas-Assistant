"""Build with a clean Windows Python 3.12 x64 environment and matching embedded ZIP."""

from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os, shutil, tempfile
from build_native import build
import msilib as m
from msilib import schema, sequence

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / "VERSION").read_text().strip()
APP = "ZhiKe"


def stage(folder):
    runtime = folder / "runtime"
    with ZipFile("data/build/python.zip") as z:
        z.extractall(runtime)
    (runtime / "python312._pth").write_text(
        "python312.zip\n.\n..\nLib/site-packages\nimport site\n"
    )
    shutil.copytree(
        ".winenv/Lib/site-packages",
        runtime / "Lib/site-packages",
        ignore=shutil.ignore_patterns(
            "__pycache__", "*.pyc", "pip", "pip-*.dist-info", "direct_url.json"
        ),
    )
    for name in "app canvas school downloads updater codex_bridge connections connector desktop documents filters guidance intelligence reader student retrieval service skills workflows".split():
        shutil.copy(name + ".py", folder)
    for name in ["VERSION", "tray.ps1", ".env.example", "README.md"]:
        shutil.copy(name, folder)
    shutil.copytree("native/windows", folder / "native/windows")
    shutil.copytree("static", folder / "static")
    (folder / "start.cmd").write_text("""@echo off
cd /d "%~dp0"
if not exist .env copy .env.example .env
if "%~1"=="--background" (
  start "" runtime\\pythonw.exe app.py --background
) else (
  runtime\\python.exe app.py --open
  if errorlevel 1 pause
)
""")


def installer(folder):
    db = m.init_database(
        "dist/ZhiKe-x64.msi", schema, APP, m.gen_uuid(), VERSION, "ZhiKe"
    )
    m.add_tables(db, sequence)
    cab = m.CAB("zhike")
    root = m.Directory(db, cab, None, str(folder), "TARGETDIR", "SourceDir")
    local = m.Directory(db, cab, root, "", "LocalAppDataFolder", ".")
    m.Directory(db, cab, root, "", "ProgramMenuFolder", ".")
    app = m.Directory(db, cab, local, "", "INSTALLDIR", "ZhiKe")
    m.Feature(db, "Main", APP, APP, 1).set_current()

    def add(dir, path):
        for entry in sorted(path.iterdir()):
            if entry.is_dir():
                child = m.Directory(
                    db,
                    cab,
                    dir,
                    entry.name,
                    "D" + str(len(m._directories)),
                    dir.make_short(entry.name) + "|" + entry.name,
                )
                add(child, entry)
            else:
                dir.add_file(entry.name)

    add(app, folder)
    m.add_data(
        db,
        "Shortcut",
        [
            (
                "ZhiKeStart",
                "ProgramMenuFolder",
                "ZhiKe",
                app.component,
                "[INSTALLDIR]start.cmd",
                None,
                None,
                None,
                None,
                None,
                1,
                "INSTALLDIR",
            )
        ],
    )
    cab.commit(db)
    db.Commit()


if __name__ == "__main__":
    os.chdir(ROOT)
    build()
    Path("dist").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        stage(folder)
        with ZipFile(
            "dist/ZhiKe-portable.zip", "w", ZIP_DEFLATED, compresslevel=3
        ) as z:
            for path in folder.rglob("*"):
                if path.is_file():
                    z.write(path, Path(APP) / path.relative_to(folder))
        installer(folder)
