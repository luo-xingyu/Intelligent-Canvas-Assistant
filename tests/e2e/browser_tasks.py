"""Run against smoke_server.py, never a live account."""

from uuid import uuid4
from demo_state import snapshot
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport=dict(width=1280, height=890))
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181")
    page.click("#nav0")
    page.wait_for_selector("#upload", state="attached")
    page.click("#settingsLink")
    page.click("text=同步与提醒")
    page.check("#login")
    assert page.is_checked("#resident") and not page.is_checked("#desktop")
    page.locator(".serviceForm").screenshot(path="/tmp/settings.png")
    page.locator(f"#nav{3}").click()
    name = "我的周报" + uuid4().hex[:6]
    page.fill("#input", f"创建技能「{name}」：查未交作业，再查最新公告")
    page.press("#input", "Enter")
    page.wait_for_selector("#skillPlan")
    assert page.input_value("#skillName") == name
    page.click(".actionBody button:has-text('保存')")
    page.locator("#tasks .line").filter(has_text=name).first.locator(
        "button:has-text('运行')"
    ).click()
    page.wait_for_selector("#jobList em:text('完成')")
    page.locator(".actionBody").screenshot(path="/tmp/tasks.png")
    before = snapshot(page)["todos"]
    page.locator("#tasks .line").filter(has_text="会议提醒").first.locator(
        "button:has-text('运行')"
    ).click()
    page.click("button:has-text('核对并确认')")
    with page.expect_response("**/api/cancel") as cancelled:
        page.get_by_role("button", name="取消操作").click()
    assert cancelled.value.ok
    assert snapshot(page)["todos"] == before
    assert not errors, errors
    print("PASS: skill generation, execution, confirmation and cancellation")
    browser.close()
