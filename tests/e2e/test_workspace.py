"""Use only with isolated smoke_server.py."""

from playwright.sync_api import sync_playwright
import tempfile

with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1366, "height": 850})
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)) or print(e, flush=True))
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("text=先体验演示课程")
    page.screenshot(path="/tmp/overview.png")
    for n in [7, 0, 1, 3, 4, 5, 9, 10, 11, 8, 2]:
        page.click("#nav" + str(n) if n != 11 else "#settingsLink")
        assert page.inner_text("#view"), n
        if n in [2, 8, 11]:
            page.screenshot(path="/tmp/page%d.png" % n)
    page.keyboard.press("Control+k")
    page.fill("#global", "优化基础")
    page.click("#found .entry")
    page.wait_for_selector("#fileBody iframe")
    page.keyboard.press("Escape")
    page.click("#nav8")
    page.click("text=添加日程")
    page.fill("input[name=subject]", "期末复习")
    page.click("dialog .primary")
    page.wait_for_selector("text=期末复习")
    page.click("#nav2")
    page.locator(".fileCell input").first.check()
    page.click(".selection button:text('问 AI')")
    page.fill("#question", "概括资料")
    page.click("#sendTutor")
    page.wait_for_selector("#tutorResult details")
    page.keyboard.press("Escape")
    page.click("#settingsLink")
    page.click("text=云盘与存储")
    page.fill("input[name=local]", tmp)
    page.click("#storeForm .primary")
    page.click("#nav2")
    page.click("text=下载到本机")
    page.wait_for_selector("#transferList:has-text('已下载')")
    assert not errors, errors
    print(
        "PASS dashboard, navigation, preview, calendar, referenced answer, storage and transfer"
    )
    b.close()
