"""GTK shell. Run with system Python so GI matches the host WebKit ABI."""

import base64
import json
import logging
import os
from pathlib import Path
import re
import sys
import subprocess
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


def host_window(url):
    """Avoid an unresponsive WSLg app window on minimal WSL desktops."""
    if not os.getenv("WSL_INTEROP") or not (ROOT / "native/wsl_interop.py").is_file():
        return False
    from wsl_interop import launch as start_host

    for path in (
        "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe",
        "/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ):
        if Path(path).is_file():
            try:
                proc = start_host(subprocess.Popen, [path, "--app=" + url])
                return proc.wait(timeout=1) == 0
            except subprocess.TimeoutExpired:
                return True
            except OSError:
                logging.exception("无法打开宿主窗口")
    return False


def compatibility_window(cache):
    """Run under the AppImage Python, not the host's GI interpreter."""
    sys.path.insert(0, str(ROOT))
    import school
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        chrome = Path(pw.chromium.executable_path)
    if not chrome.is_file() and not offer_browser():
        return
    url = LOCAL + ("/#updates" if "--updates" in sys.argv else "/")
    proc = subprocess.run(
        [
            str(chrome),
            "--user-data-dir=" + str(cache / "chromium"),
            "--no-first-run",
            "--no-default-browser-check",
            "--app=" + url,
        ],
        env=school.browser_env(),
    )
    if proc.returncode:
        from tkinter import messagebox

        messagebox.showerror("知课", "兼容窗口启动失败。请检查图形环境或安装 WebKit2GTK。")


def offer_browser():
    import tkinter as tk
    from tkinter import ttk

    window = tk.Tk()
    window.title("知课 · 首次启动")
    frame = ttk.Frame(window, padding=24)
    frame.pack()
    ttk.Label(frame, text="需要安装窗口组件", font=("", 14, "bold")).pack(anchor="w")
    status = ttk.Label(
        frame,
        wraplength=390,
        text=(
            "未找到 WebKit2GTK 或默认浏览器。可下载 Chromium（约 210 MB），"
            "用于打开知课和校园登录窗口。只安装到当前用户目录。"
        ),
    )
    status.pack(pady=16, anchor="w")
    ready = False

    def poll(start=False):
        nonlocal ready
        button.configure(state="disabled")
        try:
            args = dict(op="install", key="browser", confirm=True) if start else {}
            with post("runtime", **args) as response:
                job = json.load(response)["jobs"]["browser"]
            percent = job.get("percent")
            status.configure(text=job["text"] + (f" · {percent}%" if percent is not None else ""))
            if job["state"] == "busy":
                window.after(800, poll)
                return
            if job["state"] == "ready":
                ready = True
                window.destroy()
                return
        except (OSError, ValueError, KeyError):
            status.configure(text="无法连接知课后台，请重新打开知课。")
        button.configure(text="重试", state="normal")

    button = ttk.Button(frame, text="下载并打开", command=lambda: poll(True))
    button.pack(side="right")
    ttk.Button(frame, text="取消", command=window.destroy).pack(side="left")
    window.mainloop()
    return ready


def main():
    global webview, gtk_backend, GLib, Gtk, WebKit2
    cache = (
        Path(os.getenv("XDG_DATA_HOME", str(Path.home() / ".local/share"))) / "zhike"
    )
    cache.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=cache / "desktop.log", level=logging.WARNING)
    if "--compat" in sys.argv:
        compatibility_window(cache)
        return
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
        if host_window(LOCAL + ("/#updates" if "--updates" in sys.argv else "/")):
            return
        if webbrowser.open(LOCAL):
            return
        bundled = ROOT.parent / "runtime/bin/python3"
        if bundled.is_file() and os.getenv("DISPLAY"):
            os.execv(
                str(bundled),
                [str(bundled), str(Path(__file__).resolve()), "--compat", *sys.argv[1:]],
            )
        return
    try:
        post("windowClosed").close()
    except OSError:
        logging.exception("关闭通知失败")


if __name__ == "__main__":
    main()
