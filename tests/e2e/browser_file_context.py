"""Check duplicate filenames and page-level selection with isolated course data."""
from playwright.sync_api import expect, sync_playwright

from demo_state import override_snapshot


def populate(state):
    items = state["items"]
    example = items["f0"]
    for key in list(items):
        if items[key]["kind"] == "f":
            del items[key]
    for i in range(total):
        key = f"f{i}"
        items[key] = dict(example, id=key, name="课堂讲义.pdf", week=i + 1, folder="讲义")


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for total in (30, 31):
        page = browser.new_page(viewport={"width": 1024, "height": 768})
        page.add_init_script("localStorage.onboardingComplete='1'")
        override_snapshot(page, populate)
        page.goto("http://127.0.0.1:5181/?desktop=1")
        t = page.get_by_test_id
        t("nav-files").click()
        expect(page.locator(".fileLine")).to_have_count(30)
        header = page.locator("thead input[type=checkbox]")
        expect(header).to_have_count(int(total > 30))
        if total > 30:
            header.click()
            expect(page.locator(".fileLine input:checked")).to_have_count(30)
        page.keyboard.press("Control+k")
        t("command-input").fill("课堂讲义")
        for i in (1, 2):
            expect(page.locator(".results")).to_contain_text(f"讲义 · 第 {i} 周")
        page.keyboard.press("Escape")
        t("nav-campus").click()
        t("campus-tabs").get_by_text("交大云盘", exact=True).click()
        for i in (1, 2):
            expect(page.locator("#panFiles")).to_contain_text(f"讲义 · 第 {i} 周")
        page.close()
    browser.close()
