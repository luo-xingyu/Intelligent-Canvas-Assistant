"""Local mocked NDJSON endpoints; no external model or Canvas credentials."""

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(6500)
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181/#/assistant")
    page.wait_for_selector("#input")
    page.route(
        "**/api/answer",
        lambda route: route.fulfill(
            content_type="application/x-ndjson",
            body='{"text":"**公式** $x^2$"}\n{"done":true}',
        ),
    )
    page.route("**/api/chat", lambda r: r.fulfill(json={"op": "answer", "ids": ["f0"]}))
    page.get_by_test_id("chat-input").fill("课程资料")
    page.get_by_test_id("chat-send").click()
    expect(page.locator("#history .markdown strong")).to_have_text("公式")
    expect(page.locator("#history .katex")).to_have_count(1)
    requests, cancels = [], []
    page.route("**/api/codexChat", lambda route: requests.append(route))

    def cancel(route):
        cancels.append(route.request.post_data_json)
        route.fulfill(json={"ok": True})

    page.route("**/api/codex", cancel)
    page.get_by_test_id("chat-engine").get_by_text("Codex CLI").click()
    page.fill("#input", "停止测试")
    with page.expect_request("**/api/codexChat") as pending:
        page.press("#input", "Enter")
        page.get_by_test_id("confirm-prompt").get_by_role("button",name="确认",exact=True).click()
    with page.expect_request("**/api/codex"):
        page.get_by_text("停止等待", exact=True).click()
    page.wait_for_selector("#history [role=alert]")
    assert cancels == [{"op": "cancel", "key": pending.value.post_data_json["key"]}]
    requests[0].abort()
    browser.close()
    print("PASS NDJSON, Markdown, math and Codex cancellation")
