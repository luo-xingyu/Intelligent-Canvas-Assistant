"""Linux desktop shell. Campus websites use a separate, persistent web profile."""

import base64
import re
import sys
import tempfile
from pathlib import Path

import requests
from PySide6.QtCore import QUrl, QTimer, Qt, QThread, Signal
from PySide6.QtWidgets import (
    QApplication,
    QMainWindow,
    QMessageBox,
    QFileDialog,
    QLabel,
)
from PySide6.QtWebEngineCore import (
    QWebEnginePage,
    QWebEngineScript,
    QWebEngineProfile,
    QWebEngineSettings,
)
from PySide6.QtWebEngineWidgets import QWebEngineView

LOCAL = "http://127.0.0.1:5178"
PAN = "https://pan.sjtu.edu.cn"
CANVAS = "https://oc.sjtu.edu.cn"
windows = set()


def post(action, **data):
    session = requests.Session()
    session.trust_env = False
    r = session.post(
        LOCAL + "/api/" + action,
        json=data,
        headers={"X-Canvas": "local"},
        timeout=180,
        allow_redirects=False,
    )
    r.raise_for_status()
    return r


class FileLoader(QThread):
    ready = Signal(str)

    def __init__(self, key):
        super().__init__()
        self.key = key
        self.temp = tempfile.TemporaryDirectory(prefix="zhike-")

    def run(self):
        try:
            response = post("cloudFile", key=self.key)
            name = base64.b64decode(response.headers["X-ZhiKe-Name"]).decode()
            if Path(name).name != name or name in ("", ".", ".."):
                raise ValueError()
            file = Path(self.temp.name) / name
            file.write_bytes(response.content)
            self.ready.emit(str(file))
        except (requests.RequestException, ValueError, OSError, KeyError):
            self.ready.emit("")


def is_pan(url):
    return (
        url.scheme() == "https"
        and url.host() == "pan.sjtu.edu.cn"
        and url.port(443) == 443
    )


class Page(QWebEnginePage):
    def __init__(self, owner):
        super().__init__(local_profile if owner.home else campus_profile, owner)
        self.owner = owner

    def acceptNavigationRequest(self, url, kind, main):
        if not main:
            return True
        if self.owner.home:
            if url.toString().startswith(LOCAL + "/native/"):
                path = url.path()
                if path in ("/native/local", "/native/cloud"):
                    QTimer.singleShot(0, lambda: self.directory(path[8:]))
                else:
                    QTimer.singleShot(0, lambda: launch(path))
                return False
            if url.toString().startswith(LOCAL + "/"):
                return True
            if url.scheme() == "https":
                QTimer.singleShot(0, lambda: Window(url.toString()))
            return False
        return url.scheme() in ("https", "about", "blob")

    def directory(self, key):
        path = QFileDialog.getExistingDirectory(self.owner, "选择课程资料目录")
        if path:
            value = base64.b64encode(path.encode()).decode()
            self.runJavaScript(f"setDirectory('{key}','{value}')")

    def createWindow(self, kind):
        return Window("").page

    def chooseFiles(self, mode, old, types):
        win = self.owner
        if (
            win.path
            and is_pan(self.url())
            and mode
            in (
                self.FileSelectionMode.FileSelectOpen,
                self.FileSelectionMode.FileSelectOpenMultiple,
            )
        ):
            if (
                QMessageBox.question(
                    win,
                    "交大云盘",
                    "使用 " + Path(win.path).name + " 上传到当前云盘目录？",
                )
                == QMessageBox.Yes
            ):
                path = win.path
                win.path = None
                win.label.setText("请在云盘传输列表中查看上传结果")
                return [path]
            return []
        return super().chooseFiles(mode, old, types)


def download(item):
    path, _ = QFileDialog.getSaveFileName(None, "保存文件", item.downloadFileName())
    if path:
        item.setDownloadDirectory(str(Path(path).parent))
        item.setDownloadFileName(Path(path).name)
        item.accept()
    else:
        item.cancel()


class Window(QMainWindow):
    def __init__(self, url, home=False, key=None):
        super().__init__()
        windows.add(self)
        self.home = home
        self.path = None
        self.loader = None
        self.setAttribute(Qt.WA_DeleteOnClose)
        self.resize(1280, 850)
        self.setWindowTitle("知课 · Canvas 助手" if home else "知课 · 校园服务")
        self.view = QWebEngineView(self)
        self.page = Page(self)
        self.view.setPage(self.page)
        self.setCentralWidget(self.view)
        self.page.settings().setAttribute(
            QWebEngineSettings.FullScreenSupportEnabled, True
        )
        self.page.settings().setAttribute(QWebEngineSettings.PdfViewerEnabled, True)
        self.page.fullScreenRequested.connect(self.fullscreen)
        if not home:
            script = QWebEngineScript()
            script.setName("lecture-notes")
            script.setWorldId(QWebEngineScript.ScriptWorldId.ApplicationWorld)
            script.setRunsOnSubFrames(True)
            script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentReady)
            script.setSourceCode((Path(__file__).parent / "windows/lecture.js").read_text("utf8"))
            self.page.scripts().insert(script)
            self.bar = self.addToolBar("校园服务")
            self.bar.addAction("返回", self.view.back)
            self.bar.addAction("刷新", self.view.reload)
            self.label = QLabel("正在准备文件…" if key else "请通过学校页面登录")
            self.bar.addWidget(self.label)
            if key:
                self.loader = FileLoader(key)
                self.loader.ready.connect(self.prepared)
                self.loader.start()
        if url:
            self.view.load(QUrl(url))
        self.show()

    def prepared(self, path):
        self.path = path
        self.label.setText(
            "进入目标文件夹，点击云盘「上传文件」选择 " + Path(path).name
            if path
            else "读取文件失败，请检查资料权限"
        )

    def fullscreen(self, req):
        req.accept()
        if not self.home:
            self.bar.setVisible(not req.toggleOn())
        if req.toggleOn():
            self.showFullScreen()
        else:
            self.showNormal()

    def closeEvent(self, event):
        if self.loader and self.loader.isRunning():
            event.ignore()
            self.hide()
            if not getattr(self, "waiting", False):
                self.waiting = True
                self.loader.finished.connect(self.close)
            return
        if self.loader:
            self.loader.temp.cleanup()
        windows.discard(self)
        super().closeEvent(event)


def launch(path):
    m = re.fullmatch(r"/native/video/(\d+)/(\d+)", path)
    upload = re.fullmatch(r"/native/upload/(f\d+(?:-\d+)?|[a-f0-9]{24})", path)
    if m:
        Window(f"{CANVAS}/courses/{m[1]}/external_tools/{m[2]}")
    elif path == "/native/recordings":
        Window(CANVAS + "/accounts/1/external_tools/3136?launch_type=global_navigation")
    elif path == "/native/pan" or upload:
        Window(PAN + "/", key=upload[1] if upload else None)


if __name__ == "__main__":
    app = QApplication(sys.argv)
    app.setApplicationName("ZhiKe")
    local_profile = QWebEngineProfile("assistant", app)
    campus_profile = QWebEngineProfile("campus", app)
    for profile in (local_profile, campus_profile):
        profile.downloadRequested.connect(download)
    Window(
        LOCAL + "/?desktop=1" + ("#updates" if "--updates" in sys.argv else ""), True
    )
    app.exec()
    try:
        post("windowClosed")
    except requests.RequestException:
        pass
