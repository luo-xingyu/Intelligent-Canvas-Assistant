"""Out-of-process document extraction; only completed PDF pages are resumable."""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing


def extract(path, name, checkpoint, output):
    import documents
    raw = path.read_bytes()
    if checkpoint:
        with closing(sqlite3.connect(checkpoint)) as db:
            db.execute("CREATE TABLE IF NOT EXISTS pages(page INTEGER PRIMARY KEY, label TEXT, body TEXT)")
            start = db.execute("SELECT count(*) FROM pages").fetchone()[0]
            for i, (label, body) in enumerate(documents.pages(name, raw, start), start + 1):
                with db:
                    db.execute("INSERT INTO pages VALUES (?,?,?)", (i, label, body))
            parts = documents.chunks(db.execute("SELECT label,body FROM pages ORDER BY page"))
    else:
        parts = documents.parse(name, raw)
    output.write_text(json.dumps(parts, ensure_ascii=False), encoding="utf8")


def parse_path(path, name, task=None):
    checkpoint = None
    if task is not None and name.lower().endswith(".pdf"):
        checkpoint = path.with_suffix(".pages.db")
        if checkpoint.is_symlink():
            raise ValueError("无效的索引路径")
    with tempfile.TemporaryDirectory() as tmp:
        result = Path(tmp) / "parts.json"
        env = {k:v for k,v in os.environ.items() if k.upper() in {
            "PATH","SYSTEMROOT","WINDIR","TEMP","TMP","HOME","USERPROFILE","LOCALAPPDATA",
            "APPDATA","LD_LIBRARY_PATH","LANG","LC_ALL","OCR_IMAGES","PYTHONNOUSERSITE"}}
        args = [sys.executable, "-B", str(Path(__file__).resolve()), str(path),
                Path(name).suffix, str(checkpoint or ""), str(result)]
        with subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as proc:
            try:
                while proc.poll() is None:
                    if task is not None:
                        if task["stop"].is_set() or task["shutdown"].is_set():
                            return None
                        if checkpoint and checkpoint.exists():
                            try:
                                with closing(sqlite3.connect(checkpoint, timeout=.02)) as db:
                                    task["pages"] = db.execute("SELECT count(*) FROM pages").fetchone()[0]
                            except sqlite3.OperationalError:
                                pass  # child is creating the table or committing
                    time.sleep(.1)
            finally:
                if proc.poll() is None:
                    proc.kill()
        if proc.returncode or not result.is_file():
            raise ValueError("文档解析失败")
        return json.loads(result.read_text(encoding="utf8"))


if __name__ == "__main__":
    _, source, ext, db, dest = sys.argv
    extract(Path(source), "document" + ext, Path(db) if db else None, Path(dest))
