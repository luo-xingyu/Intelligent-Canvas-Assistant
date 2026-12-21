"""Read-only course backup and review controls in the isolated demo."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1024, "height": 768})
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto(os.environ["TEST_URL"])
    page.click("#nav7")
    page.get_by_text("批量备份", exact=True).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_text("离线资料包", exact=True).click()
    ok = dialog.get_by_text("准备离线资料", exact=True)
    assert ok.is_enabled()
    dialog.locator("input[type=checkbox]").first.click()
    assert ok.is_disabled()
    page.keyboard.press("Escape")
    page.get_by_test_id("course-0").click()
    page.get_by_text("期末复习", exact=True).first.click()
    dialog.get_by_text("安排考前复习", exact=False).click()
    dialog.get_by_placeholder("考试日期").wait_for()
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    browser.close()
    print("PASS semester selection, offline export controls and exam planner")
