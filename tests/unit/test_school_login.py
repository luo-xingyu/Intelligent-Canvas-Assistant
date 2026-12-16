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
