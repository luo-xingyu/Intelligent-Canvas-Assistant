"""Run browser scenarios serially: the demo service has one draft per assignment."""

import json
import os
from pathlib import Path
import subprocess
import sys
from urllib.request import build_opener, ProxyHandler

HERE = Path(__file__).resolve().parent
DEMO = "http://127.0.0.1:5181"


def main():
    if not (HERE.parents[1] / "static/dist/index.html").is_file():
        raise SystemExit("Build the UI first: python scripts/build_frontend.py")
    local = build_opener(ProxyHandler({}))
    scripts = [*sorted(HERE.glob("browser_*.py")), HERE / "test_workspace.py"]
    for script in scripts:
        try:
            with local.open(DEMO + "/__e2e__/demo", timeout=5) as response:
                isolated = json.load(response).get("isolated") is True
        except (OSError, ValueError) as error:
            raise SystemExit("Start tests/e2e/smoke_server.py on port 5181") from error
        if not isolated:
            raise SystemExit("Refusing to run against a connected Canvas account")
        print(f"Running {script.name}", flush=True)
        subprocess.run(
            [sys.executable, str(script)],
            env={**os.environ, "TEST_URL": DEMO},
            check=True,
        )
    print(f"PASS: {len(scripts)} browser scenarios")


if __name__ == "__main__":
    main()
