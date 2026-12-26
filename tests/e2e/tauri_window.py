"""Run the candidate shell against the real production bundle, with isolated demo state."""
import os
from contextlib import chdir
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root))
os.environ.update(MODE="demo", CANVAS_TOKEN="", API_KEY="", ALLOW_SUBMIT="false")
with tempfile.TemporaryDirectory() as temp, chdir(temp):
    import app
    from werkzeug.serving import make_server

    app.s = app.Service(temp)
    app.s.sync()
    rendered = threading.Event()

    @app.app.get("/__e2e__/rendered")
    def signal():
        rendered.set()
        return "ok"

    server = make_server("127.0.0.1", 5181, app.app, threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    exe = "zhike-window.exe" if os.name == "nt" else "zhike-window"
    start = time.monotonic()
    with subprocess.Popen([root / "native/tauri/target/debug" / exe, "--smoke"], cwd=root) as child:
        try:
            while not rendered.wait(.1):
                if child.poll() is not None or time.monotonic() - start > 60:
                    raise RuntimeError("Desktop course list did not render")
            print(f"Time to course list: {time.monotonic()-start:.3f}s")
        finally:
            child.terminate()
            server.shutdown()
