"""Exercise the packaged GTK shell against a local fixture, not a Canvas account."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import threading

root = Path(sys.argv[1]).resolve()
spec = importlib.util.spec_from_file_location("shell", root / "native/linux_window.py")
shell = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shell)
seen = []


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(b"""<html><body>Workspace<script>
        setTimeout(()=>location.assign('/native/local'), 350)
        </script></body></html>""")

    def do_POST(self):
        if self.headers.get("X-Canvas") == "local":
            seen.append(self.path)
        self.send_response(200)
        self.end_headers()


def on_route(window, route):
    seen.append(route)
    window.destroy()


with (
    tempfile.TemporaryDirectory() as temp,
    ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server,
):
    os.environ["XDG_DATA_HOME"] = temp
    shell.LOCAL = "http://127.0.0.1:" + str(server.server_port)
    shell.webbrowser.open = lambda url: seen.append("unexpected fallback")
    shell.launch = on_route
    threading.Thread(target=server.serve_forever, daemon=True).start()
    watchdog = threading.Timer(45, lambda: os._exit(2))
    watchdog.daemon = True
    watchdog.start()
    shell.main()
    watchdog.cancel()
    if seen != ["/native/local", "/api/windowClosed"]:
        print((Path(temp) / "zhike/desktop.log").read_text(), file=sys.stderr)
        raise AssertionError(seen)
    print("GTK navigation and close passed")
