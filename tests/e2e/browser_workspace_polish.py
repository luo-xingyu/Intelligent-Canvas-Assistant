"""Exercise a slow boot, keyboard focus, drawer switching and course actions."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1024, "height": 768})
    page.add_init_script("localStorage.onboardingComplete='1'")
    test = page.get_by_test_id
    errors, held, queues, loads = [], [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/api/state", lambda route: held.append(route), times=1)
    page.on("request", lambda r: queues.append(r) if r.url.endswith("/api/queue") else None)
    page.goto(os.environ["TEST_URL"], wait_until="domcontentloaded")
    expect(test("transfers")).to_be_disabled()
    test("nav-settings").click()
    expect(test("settings-canvas")).to_be_visible()
    expect(page.locator(".ant-skeleton")).to_have_count(0)
    assert held and not queues
    held.pop().continue_()
    expect(test("transfers")).to_be_enabled()
    page.route("**/api/connections", lambda route: loads.append(route), times=1)
    page.on("request", lambda r: errors.append("duplicate") if loads and r.url.endswith("/api/connections") else None)
    test("settings-canvas").click()
    page.wait_for_timeout(220)
    test("settings-ai").click()
    page.wait_for_timeout(200)
    test("settings-canvas").click()
    page.wait_for_timeout(180)
    assert len(loads) == 1
    loads.pop().continue_()
    expect(test("form-canvas")).to_contain_text("Canvas 令牌")
    for _ in range(3):
        page.keyboard.press("Control+k")
        expect(test("command-input")).to_be_focused()
        page.keyboard.press("Escape")
        expect(test("command-input")).not_to_be_visible()
    page.route("**/api/queue", lambda route: route.fulfill(status=503, json={"error":"稍后重试"}), times=1)
    test("transfers").click()
    expect(test("transfer-drawer")).to_contain_text("稍后重试")
    page.get_by_text("重新加载", exact=True).click()
    expect(test("transfer-drawer")).not_to_contain_text("稍后重试")
    for key, name in [("updates","通知与待办"),("mentor","随课问 AI"),("transfers","传输队列")]:
        test(key).evaluate("el=>el.click()")
        expect(page.locator(".ant-drawer-open")).to_have_count(1)
        expect(page.locator(".ant-drawer-open .ant-drawer-title")).to_contain_text(name)
    page.keyboard.press("Escape")
    test("nav-courses").click()
    test("course-0").click()
    page.get_by_text("备份课程", exact=False).first.click()
    expect(page.get_by_text("下载全部资料", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    tabs = test("course-tabs").get_by_role("tab")
    for i in [1, 2, 1, 2]:
        tabs.nth(i).click()
        expect(tabs.nth(i)).to_have_attribute("aria-selected","true")
    expect(page.get_by_role("columnheader", name="更新时间")).not_to_be_visible()
    expect(page.get_by_role("columnheader", name="大小")).not_to_be_visible()
    tabs.nth(5).click()
    url = page.url
    page.get_by_text("选择课次批量下载").click()
    expect(page.get_by_text("录播资料库")).to_be_visible()
    assert page.url == url and not errors, errors
    browser.close()
    print("PASS loading race, shared settings read, palette, drawer recovery and course actions")
