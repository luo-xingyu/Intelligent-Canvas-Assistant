"""Run against smoke_server.py, never a live account."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport=dict(width=1280, height=890))
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.intro3='1'")
    page.goto("http://127.0.0.1:5181")
    page.click("#nav0")
    page.wait_for_selector("#upload")
    page.click("#settingsLink")
    page.click("text=同步与提醒")
    page.check("#login")
    assert page.is_checked("#resident") and not page.is_checked("#desktop")
    page.locator("dialog").screenshot(path="/tmp/settings.png")
    page.click("dialog button:text('取消')")
    page.locator(f"#nav{3}").click()
    page.fill("#input", "创建技能「我的周报」：查未交作业，再查最新公告")
    page.press("#input", "Enter")
    page.wait_for_selector("#skillPlan")
    assert page.input_value("#skillName") == "我的周报"
    page.click("dialog button:text('保存')")
    page.locator("#tasks .line").filter(has_text="我的周报").first.locator(
        "button:text('运行')"
    ).click()
    page.wait_for_selector("#jobList em:text('完成')")
    page.locator("dialog").screenshot(path="/tmp/tasks.png")
    page.locator("#tasks .line").filter(has_text="会议提醒").first.locator(
        "button:text('运行')"
    ).click()
    page.click("button:text('核对并确认')")
    page.click("dialog button:text('取消')")
    page.wait_for_function("!pending")
    assert not page.evaluate("Object.keys(data.todos).length")
    assert not errors, errors
    print("PASS: skill generation, execution, confirmation and cancellation")
    browser.close()
