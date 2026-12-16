import errno
import pytest
from scripts.wsl_interop import launch


def test_interop_preserves_first_argument(monkeypatch):
    monkeypatch.setenv("WSL_DISTRO_NAME", "Ubuntu")
    monkeypatch.setattr("scripts.wsl_interop.Path.is_file", lambda _: True)
    monkeypatch.setattr("scripts.wsl_interop.shutil.which", lambda _: "/mnt/c/node.exe")

    def start(args):
        if args[0] != "/init":
            raise OSError(errno.ENOEXEC, "Exec format error")
        return args

    assert launch(start, ["node.exe", "login.cjs"]) == [
        "/init",
        "/mnt/c/node.exe",
        "node.exe",
        "login.cjs",
    ]


def test_interop_propagates_permission_error(monkeypatch):
    monkeypatch.setenv("WSL_DISTRO_NAME", "Ubuntu")

    def denied(args):
        raise PermissionError(errno.EACCES, "Denied")

    with pytest.raises(PermissionError):
        launch(denied, ["app.exe"])
