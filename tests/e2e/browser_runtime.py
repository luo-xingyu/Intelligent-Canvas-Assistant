"""Exercise both login retries without contacting a real account."""

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page()
    page.add_init_script("localStorage.onboardingComplete=1")
    page.set_default_timeout(7000)
    installed = []
    calls = []

    def runtime(route):
        body = route.request.post_data_json
        if body.get("op") == "install":
            assert body["key"] == "browser" and body["confirm"]
            installed.append(True)
        route.fulfill(
            json={
                "jobs": {
                    "browser": {
                        "state": "ready" if installed else "missing",
                        "text": "测试浏览器",
                    }
                }
            }
        )

    def school(route):
        d = route.request.post_data_json
        if d["op"] == "login":
            calls.append(d["site"])
        if d["op"] == "list":
            route.fulfill(
                json={"rows": [{"id": "a", "name": "可浏览", "folder": True}]}
            )
        else:
            route.fulfill(
                json={
                    "status": "已连接" if installed else "未连接",
                    "repair": d["op"] == "login",
                }
            )

    page.route("**/api/runtime", runtime)
    page.route("**/api/school", school)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#settingsLink")
    page.get_by_test_id("settings-about").click()
    for key in ("browser", "embedding", "rerank", "codex", "ocr"):
        expect(page.get_by_test_id("runtime-" + key)).to_be_visible()
    page.click("#nav4")
    for site, label in [("video", "选择课次"), ("pan", "浏览目录")]:
        installed.clear()
        calls.clear()
        if site == "pan":
            page.get_by_text("交大云盘", exact=True).first.click()
        page.click("text=" + label)
        page.get_by_role(
            "button", name="登录录播空间" if site == "video" else "登录交大云盘"
        ).click()
        page.get_by_text("下载并继续").click()
        page.get_by_text("暂不下载").click()
        assert not installed
        page.get_by_text("下载并继续").click()
        page.get_by_text("确认下载").click()
        page.wait_for_selector("[data-dir]")
        assert installed == [True] and calls == [site, site]
        page.keyboard.press("Escape")
    b.close()
    print("PASS: runtime settings, install consent and both automatic login retries")
