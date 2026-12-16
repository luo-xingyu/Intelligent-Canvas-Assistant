"""Isolated demo for browser_smoke.py, independent of personal configuration."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tempfile import TemporaryDirectory

os.environ.update(MODE="demo", API_KEY="", RAG="basic", RERANK="off")
import app
from service import Service

if __name__ == "__main__":
    with TemporaryDirectory() as root:
        app.connections.ENV = Path(root) / ".env"
        os.environ["CANVAS_TOKEN"] = ""
        app.s = Service(root)
        import threading

        app.s.sync()
        threading.Thread(target=app.worker, daemon=True).start()

        @app.app.get("/__e2e__/demo")
        def demo_only():
            return {"isolated": app.s.client is None}

        app.app.run(port=5181)
