import base64
from types import SimpleNamespace
import pytest
from native import linux_window as shell


def test_endpoints():
    assert shell.destination("/native/video/23/7") == (
        "https://oc.sjtu.edu.cn/courses/23/external_tools/7",
        None,
    )
    assert shell.destination("/native/pan") == ("https://pan.sjtu.edu.cn/", None)
    assert shell.destination("/native/upload/f1-2")[1] == "f1-2"
    assert "external_tools/3136" in shell.destination("/native/recordings")[0]
    with pytest.raises(ValueError):
        shell.destination("/native/upload/../.env")


@pytest.mark.parametrize("key", ["local", "cloud"])
def test_directory_callback(monkeypatch, key):
    monkeypatch.setattr(
        shell,
        "webview",
        SimpleNamespace(FileDialog=SimpleNamespace(FOLDER=20)),
        raising=False,
    )
    calls = []
    w = SimpleNamespace(
        create_file_dialog=lambda kind: ["/tmp/课程"], evaluate_js=calls.append
    )
    shell.launch(w, "/native/" + key)
    value = base64.b64encode("/tmp/课程".encode()).decode()
    assert calls == [f"setDirectory('{key}','{value}')"]


def test_headless_fallback(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    for name in ("DISPLAY", "WAYLAND_DISPLAY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(shell.webbrowser, "open", calls.append)
    shell.main()
    assert calls == [shell.LOCAL]


def test_minimal_linux_uses_packaged_prompt_only_without_browser(monkeypatch, tmp_path):
    root = tmp_path / "app"
    bundled = tmp_path / "runtime/bin/python3"
    bundled.parent.mkdir(parents=True)
    bundled.touch()
    monkeypatch.setattr(shell, "ROOT", root)
    monkeypatch.setenv("DISPLAY", ":1")
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    monkeypatch.setitem(shell.sys.modules, "webview", None)
    monkeypatch.setattr(shell.sys, "argv", ["linux_window.py", "--updates"])
    launches = []
    monkeypatch.setattr(shell.os, "execv", lambda exe, argv: launches.append((exe, argv)))
    monkeypatch.setattr(shell.webbrowser, "open", lambda url: True)
    shell.main()
    assert not launches
    monkeypatch.setattr(shell.webbrowser, "open", lambda url: False)
    shell.main()
    assert launches == [(str(bundled), [str(bundled), shell.__file__, "--compat", "--updates"])]


def test_packaged_wsl_host_window(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(shell, "ROOT", tmp_path)
    monkeypatch.delenv("WSL_INTEROP", raising=False)
    assert not shell.host_window(shell.LOCAL)
    monkeypatch.setenv("WSL_INTEROP", "/run/WSL/test_interop")
    monkeypatch.setattr(shell.Path, "is_file", lambda p: True)

    def start_host(start, args):
        calls.append(args)
        return SimpleNamespace(wait=lambda timeout: 0)

    monkeypatch.setitem(shell.sys.modules, "wsl_interop", SimpleNamespace(launch=start_host))
    assert shell.host_window(shell.LOCAL)
    assert calls[0][1] == "--app=" + shell.LOCAL
