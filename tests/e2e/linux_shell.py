"""Exercise the packaged GTK shell against a local fixture, not a Canvas account."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import mimetypes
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
        path = self.path.split("?", 1)[0]
        static = root / "static"
        if path == "/":
            index = (static / "dist/index.html").read_bytes()
            probe = b"""<script>
            localStorage.onboardingComplete = '1';
            const readyCheck = setInterval(() => {
              if (!document.querySelector('#syncButton:enabled')) return;
              clearInterval(readyCheck);
              document.getElementById('settingsLink').click();
              const settingsCheck = setInterval(() => {
                const storage = document.querySelector('[data-testid="settings-storage"]');
                if(!storage) return;
                clearInterval(settingsCheck);
                storage.click();
                const dialogCheck = setInterval(() => {
                  if (!document.getElementById('storeForm')) return;
                  clearInterval(dialogCheck);
                  campus('local');
                }, 50);
              }, 50);
            }, 50);
            </script>"""
            self.respond(index.replace(b"</head>", probe + b"</head>"), "text/html")
            return
        asset = (
            static / "dist" / path[1:]
            if path.startswith("/assets/")
            else root / path[1:]
        ).resolve()
        if not asset.is_relative_to(static) or not asset.is_file():
            self.send_error(404)
            return
        self.respond(
            asset.read_bytes(),
            mimetypes.guess_type(asset)[0] or "application/octet-stream",
        )

    def respond(self, content, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        if self.headers.get("X-Canvas") != "local":
            self.send_error(403)
            return
        if self.path == "/api/windowClosed":
            seen.append(self.path)
        responses = {
            "/api/state": b'{"profile":"fixture","items":{},"courses":{},"model":"demo","todos":{}}',
            "/api/queue": b"[]",
            "/api/storage": b'{"local":"","cloud":""}',
            "/api/windowClosed": b"{}",
        }
        if self.path not in responses:
            self.send_error(404)
            return
        self.respond(responses[self.path], "application/json")


def on_route(window, route):
    seen.append(route)
    # Use the same pywebview evaluation path as the native folder chooser.
    value = window.evaluate_js(
        "setDirectory('local', btoa('/demo')); document.getElementById('storeForm').elements.local.value"
    )
    seen.append(value)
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
    if seen != ["/native/local", "/demo", "/api/windowClosed"]:
        print((Path(temp) / "zhike/desktop.log").read_text(), file=sys.stderr)
        raise AssertionError(seen)
    print("GTK navigation and close passed")
