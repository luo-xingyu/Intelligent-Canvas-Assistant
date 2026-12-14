"""Isolated demo for browser_smoke.py, independent of personal configuration."""

import os
from tempfile import TemporaryDirectory

os.environ.update(MODE="demo", API_KEY="")
import app
from service import Service

if __name__ == "__main__":
    with TemporaryDirectory() as root:
        app.s = Service(root)
        app.app.run(port=5181)
