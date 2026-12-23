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
    page.goto("http://127.0.0.1:5181/#/settings?section=ai")
    page.locator('div[aria-label="模型接入方式"]').click()
    page.get_by_text("Codex CLI", exact=True).last.click()
    page.get_by_text("已登录", exact=True).wait_for()
    assert not page.locator("[name=API_KEY],[name=API_BASE_URL]").count()
    assert page.input_value("[name=MODEL]") == "default"
    # The shared demo must not switch subsequent scenarios to the real CLI.
    page.route(
        "**/api/connections",
        lambda route: route.fulfill(json={"ok": True, "model": "Codex 默认模型"})
        if route.request.post_data_json.get("op") == "profile"
        else route.continue_(),
    )
    with page.expect_request("**/api/connections") as saving:
        page.get_by_text("保存模型", exact=True).click()
    assert saving.value.post_data_json["AI_PROVIDER"] == "codex"
    assert saving.value.post_data_json["MODEL"] == "default"
    assert not {"API_KEY","API_BASE_URL"}.intersection(saving.value.post_data_json)
    page.click("#nav3")
    page.fill("#input", "我正在输入的问题")
    page.click("text=@ 引用")
    assert page.input_value("#input") == "我正在输入的问题"
    page.get_by_test_id("chat-references").wait_for()
    assert not page.get_by_test_id("mentor-drawer").is_visible()
    browser.close()
