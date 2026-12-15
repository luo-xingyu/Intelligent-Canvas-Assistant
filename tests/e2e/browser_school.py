"""Mock school API so no login, download or upload is performed."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1120, "height": 800})
    page.set_default_timeout(5000)
    page.add_init_script("localStorage.onboardingComplete=1")
    seen = []

    def api(route):
        d = route.request.post_data_json
        seen.append(d)
        if d["op"] == "list":
            folder = d.get("folder")
            name = "软件工程 · 第 3 讲" if d["site"] == "video" else "课程资料"
            route.fulfill(json=dict(rows=[dict(id="12", name=name, folder=not folder)]))
        else:
            route.fulfill(json=dict(status="已连接", jobs=[]))

    page.route("**/api/school", api)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#nav4")
    page.click("text=选择课次")
    page.click("[data-dir]")
    page.check("#allLessons")
    page.click("#saveLessons")
    page.wait_for_selector("#schoolJobs")
    assert any(x["op"] == "batch" and x["types"] == ["字幕", "课件"] for x in seen)
    page.keyboard.press("Escape")
    page.get_by_text("交大云盘", exact=True).first.click()
    page.click("text=浏览目录")
    page.click("[data-dir]")
    page.wait_for_selector("#schoolBack")
    assert seen[-1]["folder"] == "12"
    page.click("#schoolBack")
    page.wait_for_selector("[data-dir]")
    b.close()
