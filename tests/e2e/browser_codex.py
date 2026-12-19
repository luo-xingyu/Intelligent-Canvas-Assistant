"""Run against smoke_server.py. Never invoke the user's CLI or edit MCP config."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1100, "height": 780})
    page.set_default_timeout(8000)
    page.add_init_script("localStorage.onboardingComplete=1")
    page.route(
        "**/api/codex",
        lambda route: route.fulfill(
            json=dict(
                installed=True,
                version="codex-cli test",
                loggedIn=True,
                registration="missing",
            )
        ),
    )
    requests = []

    def reply(route):
        requests.append(route.request.post_data_json)
        route.fulfill(
            content_type="application/x-ndjson",
            body='{"delta":"12 月 25 日"}\n{"done":true}\n',
        )

    page.route("**/api/codexChat", reply)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#settingsLink")
    page.click("text=外部助手")
    page.click("#askCodex")
    assert "Codex CLI" in page.locator(".ant-segmented-item-selected").last.inner_text()
    page.fill("#input", "截止日期？")
    page.press("#input", "Enter")
    page.get_by_test_id("confirm-prompt").get_by_role("button",name="取消",exact=True).click()
    assert not requests
    page.press("#input", "Enter")
    page.get_by_test_id("confirm-prompt").get_by_role("button",name="确认",exact=True).click()
    page.wait_for_selector('#history:has-text("12 月 25 日")')
    assert len(requests) == 1 and not requests[0]["courses"]
    assert requests[0]["consent"] and not requests[0]["history"]
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.fill("#input", "我正在输入的问题")
    page.click("text=@ 引用")
    assert page.input_value("#input") == "我正在输入的问题"
    page.get_by_test_id("chat-references").wait_for()
    assert not page.get_by_test_id("mentor-drawer").is_visible()
    browser.close()
