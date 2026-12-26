"""Exercise the actual installed interpreter and v4 -> v5 data boundary in a disposable folder."""
import json
import os
import sys
import tempfile
from pathlib import Path

app_dir = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(app_dir))
os.environ.update(MODE="demo", ALLOW_SUBMIT="false", API_KEY="", CANVAS_TOKEN="")
with tempfile.TemporaryDirectory() as temp:
    old = os.getcwd()
    os.chdir(temp)
    try:
        import service
        import student
        import profile_store
        import archive_jobs
        from documents import render, parse

        assert Path(service.__file__).resolve().parent == app_dir
        root = Path(temp) / "upgrade"
        root.mkdir()
        state = dict(items={"demo": {"kind":"f","id":"demo","rev":"r1","name":"slides.pdf",
                                     "parts":[["1","课件"]]}},
                     news=[], pending={}, todos={"one":{"name":"复习"}}, extra=["旧配置"])
        raw = json.dumps(state, ensure_ascii=False)
        legacy = root / "state.json"
        legacy.write_text(raw, "utf8")
        obj = service.Service(root)
        assert obj.s == state
        obj.s["todos"]["two"] = {"name":"复习二"}
        obj.save()
        assert service.Service(root).s == obj.s
        assert legacy.read_text("utf8") == raw
        assert profile_store.read(obj.db, dashboard=True)["todos"] == obj.s["todos"]
        assert not student.restore_queue(obj)
        assert not archive_jobs.load(obj)["jobs"]
        assert parse("lecture.pdf", render("Lecture 5"))
        print("Verified installed runtime: migration, reopen, backup, queues, PDF")
    finally:
        os.chdir(old)
