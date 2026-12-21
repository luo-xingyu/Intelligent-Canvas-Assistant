"""Check compact and wide desktop layouts against the isolated demo."""

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1024, "height": 768})
    page.set_default_timeout(7000)
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181")
    for width, height in [(1024, 768), (1440, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        page.click("#nav8")
        expect(page.locator(".calendarGrid .otherMonth").first).to_be_visible()
        expect(page.locator('.calendarGrid [aria-current="date"]')).to_have_count(1)
        assert page.locator("#today").evaluate("el => el.scrollWidth <= el.clientWidth")
        assert "作业中心" in page.locator("#nav0").get_attribute("aria-label")
        page.keyboard.press("Control+k")
        modal = page.locator(".ant-modal-content:visible")
        expect(modal).to_be_visible()
        assert modal.evaluate("el => getComputedStyle(el).backgroundColor.startsWith('rgb(')")
        page.get_by_test_id("command-input").press("Escape")
        expect(modal).to_have_count(0)
        page.click("#nav0")
        page.get_by_text("编辑本地规则", exact=True).first.click()
        expect(modal).to_be_visible()
        assert modal.evaluate("el => getComputedStyle(el).backgroundColor.startsWith('rgb(')")
        modal.locator(".ant-modal-close").click()
        expect(modal).to_have_count(0)
        page.get_by_test_id("theme-toggle").click()
        page.click("#collapse")
    print("PASS: calendar, header, collapsed navigation and solid modal surfaces")
