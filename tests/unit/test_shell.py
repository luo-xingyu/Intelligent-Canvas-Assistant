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
