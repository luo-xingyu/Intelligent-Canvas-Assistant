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
    page.fill("[name=MODEL]", "fixture-model")
    # The shared demo must not switch subsequent scenarios to the real CLI.
    page.route(
        "**/api/connections",
        lambda route: route.fulfill(json={"ok": True, "model": "fixture-model"})
        if route.request.post_data_json.get("op") == "profile"
        else route.continue_(),
    )
    with page.expect_request("**/api/connections") as saving:
        page.get_by_text("保存模型", exact=True).click()
    assert saving.value.post_data_json["AI_PROVIDER"] == "codex"
    assert saving.value.post_data_json["MODEL"] == "fixture-model"
    page.click("#nav3")
    page.fill("#input", "我正在输入的问题")
    page.click("text=@ 引用")
    assert page.input_value("#input") == "我正在输入的问题"
    page.get_by_test_id("chat-references").wait_for()
    assert not page.get_by_test_id("mentor-drawer").is_visible()
    browser.close()
