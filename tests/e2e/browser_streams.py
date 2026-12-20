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
    browser.close()
    print("PASS shared NDJSON, Markdown and math")
