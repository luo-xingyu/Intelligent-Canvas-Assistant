"""GTK shell. Run with system Python so GI matches the host WebKit ABI."""

import base64
import json
import logging
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
from urllib.request import ProxyHandler, Request, build_opener
import webbrowser

LOCAL = "http://127.0.0.1:5178"
PAN = "https://pan.sjtu.edu.cn"
CANVAS = "https://oc.sjtu.edu.cn"
ROOT = Path(__file__).resolve().parents[1]


def post(action, **data):
    req = Request(
        LOCAL + "/api/" + action,
        json.dumps(data).encode(),
        {"Content-Type": "application/json", "X-Canvas": "local"},
    )
    return build_opener(ProxyHandler({})).open(req, timeout=180)


def destination(route):
    video = re.fullmatch(r"/native/video/(\d+)/(\d+)", route)
    upload = re.fullmatch(r"/native/upload/(f\d+(?:-\d+)?|[a-f0-9]{24})", route)
    if video:
        return f"{CANVAS}/courses/{video[1]}/external_tools/{video[2]}", None
    if route == "/native/recordings":
        return (
            CANVAS + "/accounts/1/external_tools/3136?launch_type=global_navigation",
            None,
        )
    if route == "/native/pan" or upload:
        return PAN + "/", upload[1] if upload else None
    raise ValueError("未知校园入口")


def prepare_upload(key, folder):
    with post("cloudFile", key=key) as response:
        name = base64.b64decode(response.headers["X-ZhiKe-Name"]).decode()
        if Path(name).name != name or name in ("", ".", ".."):
            raise ValueError("文件名无效")
        path = Path(folder) / name
        path.write_bytes(response.read())
        return path


def launch(window, route):
    if route in ("/native/local", "/native/cloud", "/native/vault"):
        paths = window.create_file_dialog(webview.FileDialog.FOLDER)
        if paths:
            value = base64.b64encode(str(paths[0]).encode()).decode()
            window.evaluate_js(f"setDirectory('{route[8:]}','{value}')")
        return
    try:
        url, key = destination(route)
    except ValueError:
        return
    temp = None
    path = None
    if key:
        temp = tempfile.TemporaryDirectory(prefix="zhike-")
        try:
            path = prepare_upload(key, temp.name)
        except (OSError, ValueError, KeyError):
            temp.cleanup()
            window.evaluate_js("tell('文件准备失败，请检查课程权限')")
            return
    child = webview.create_window("知课 · 校园服务", url, width=1180, height=820)
    if temp:
        child.events.closed += temp.cleanup

    def bind():
        nonlocal path
        view = gtk_backend.BrowserView.instances.get(child.uid)
        if not view:
            return False

        def choose(widget, request):
            nonlocal path
            if not path or not (widget.get_uri() or "").startswith(PAN + "/"):
                return False
            dialog = Gtk.MessageDialog(
                transient_for=child.native,
                modal=True,
                buttons=Gtk.ButtonsType.YES_NO,
                text=f"上传 {path.name} 到当前云盘目录？",
            )
            answer = dialog.run()
            dialog.destroy()
            if answer == Gtk.ResponseType.YES:
                request.select_files([str(path)])
                path = None
            else:
                request.cancel()
            return True

        if path:
            view.webview.connect("run-file-chooser", choose)
        script = (ROOT / "native/windows/lecture.js").read_text("utf8")
        view.manager.add_script(
            WebKit2.UserScript.new(
                script,
                WebKit2.UserContentInjectedFrames.ALL_FRAMES,
                WebKit2.UserScriptInjectionTime.END,
                None,
                None,
            )
        )
        view.webview.run_javascript(script, None, None, None)
        return False

    GLib.idle_add(bind)


def connect(window):
    view = gtk_backend.BrowserView.instances[window.uid].webview

    def intercept(widget, decision, kind):
        if kind != WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            return False
        url = decision.get_navigation_action().get_request().get_uri()
        if url.startswith(LOCAL + "/native/"):
            decision.ignore()
            threading.Thread(
                target=launch, args=(window, url[len(LOCAL) :]), daemon=True
            ).start()
            return True
        if url.startswith("https://"):
            decision.ignore()
            webbrowser.open(url)
            return True
        return False

    view.connect("decide-policy", intercept)


def main():
    global webview, gtk_backend, GLib, Gtk, WebKit2
    cache = (
        Path(os.getenv("XDG_DATA_HOME", str(Path.home() / ".local/share"))) / "zhike"
    )
    cache.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=cache / "desktop.log", level=logging.WARNING)
    # Only pure Python shell dependencies; GI comes from the distribution.
    for vendor in (ROOT / "gtk", ROOT / ".venv/gtk"):
        if vendor.is_dir():
            sys.path.insert(0, str(vendor))
    try:
        if not (os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY")):
            raise RuntimeError("没有可用图形会话")
        import webview
        from webview.platforms import gtk as gtk_backend
        from gi.repository import GLib, Gtk, WebKit2

        if not Gtk.init_check()[0]:
            raise RuntimeError("GTK 无法连接显示器")
        webview.settings["ALLOW_DOWNLOADS"] = True
        url = LOCAL + "/?desktop=1" + ("#updates" if "--updates" in sys.argv else "")
        window = webview.create_window("知课", url, width=1280, height=850)
        window.events.before_show += connect
        webview.start(
            gui="gtk", private_mode=False, storage_path=str(cache / "webview")
        )
    except Exception:
        logging.exception("GTK / WebKit2GTK 不可用，使用默认浏览器")
        webbrowser.open(LOCAL)
        return
    try:
        post("windowClosed").close()
    except OSError:
        logging.exception("关闭通知失败")


if __name__ == "__main__":
    main()
