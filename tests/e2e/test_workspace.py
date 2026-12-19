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
    test = page.get_by_test_id
    test("skip").click()
    for name in [
        "courses",
        "assignments",
        "assistant",
        "campus",
        "settings",
        "calendar",
        "files",
    ]:
        test("nav-" + name).click()
        page.wait_for_url("**#/" + name)
    test("transfers").click()
    page.wait_for_selector(".ant-drawer-title")
    page.keyboard.press("Escape")
    page.keyboard.press("Control+k")
    page.fill("#global", "优化基础")
    test("result-0").click()
    page.wait_for_function("document.querySelector('#fileBody .pdfSheet')?.naturalWidth > 0")
    page.get_by_text("原版 PDF", exact=True).click()
    page.wait_for_selector("#fileBody iframe")
    page.keyboard.press("Escape")
    page.click("#nav8")
    page.click("text=添加日程")
    page.fill("input[name=subject]", "期末复习")
    page.click(".actionBody .primary")
    page.wait_for_selector("text=期末复习")
    page.click("#nav2")
    page.locator(".fileLine input").first.check()
    test("file-actions").get_by_text("问 AI").click()
    page.fill("#question", "概括资料")
    test("send").click()
    page.wait_for_selector(".ant-drawer-body details")
    page.keyboard.press("Escape")
    page.click("#settingsLink")
    page.click("text=存储与云盘同步")
    page.fill("input[name=local]", tmp)
    page.click("#storeForm .primary")
    page.click("#nav2")
    page.locator(".fileLine input").first.check()
    page.click("text=下载到本机")
    page.wait_for_selector(".ant-drawer-body:has-text('已下载')")
    assert not errors, errors
    print(
        "PASS dashboard, navigation, preview, calendar, referenced answer, storage and transfer"
    )
    b.close()
