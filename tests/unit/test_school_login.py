import school


def test_login_waits_for_window_and_blocks_duplicate_launch(monkeypatch):
    launches = []
    monkeypatch.setattr(school, "states", {})
    monkeypatch.setattr(school, "sessions", {})
    monkeypatch.setattr(
        school.threading.Thread, "start", lambda thread: launches.append(thread)
    )
    request = {"site": "pan", "op": "login"}
    for _ in range(2):
        assert school.handle(None, request)["status"] == "正在打开登录窗口"
    assert len(launches) == 1


def test_missing_browser_library_reports_recovery(monkeypatch):
    monkeypatch.setattr(school, "windows_login", lambda site: False)
    import playwright.sync_api

    def fail():
        raise RuntimeError("error while loading shared libraries: libnspr4.so")

    monkeypatch.setattr(school, "states", {"pan": school.OPENING})
    monkeypatch.setattr(playwright.sync_api, "sync_playwright", fail)
    school.interactive("pan")
    assert school.handle(None, {"site": "pan", "op": "status"})["repair"]


def test_appimage_login_uses_host_even_without_distro_name(monkeypatch, tmp_path):
    import sys
    from contextlib import nullcontext
    from types import SimpleNamespace

    monkeypatch.delenv("WSL_DISTRO_NAME", raising=False)
    monkeypatch.setenv("WSL_INTEROP", "/run/WSL/example_interop")
    monkeypatch.setattr(school, "__file__", str(tmp_path / "school.py"))
    (tmp_path / "native").mkdir()
    (tmp_path / "native/wsl_interop.py").touch()
    monkeypatch.setattr(school, "windows_node", lambda: "node.exe")
    monkeypatch.setattr(school.subprocess, "check_output", lambda cmd, **kw: cmd[-1])
    calls = []

    def start(process, args, **opts):
        calls.append(args[3])
        return nullcontext(SimpleNamespace(stdout=['"open"']))

    monkeypatch.setitem(sys.modules, "native.wsl_interop", SimpleNamespace(launch=start))
    assert school.windows_login("probe")
    assert calls == ["probe"]
