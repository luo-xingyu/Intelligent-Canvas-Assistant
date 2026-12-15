"""Run against smoke_server.py. Never invoke the user's CLI or edit MCP config."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1100, "height": 780})
    page.set_default_timeout(8000)
    page.add_init_script("localStorage.intro3=1")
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
        route.fulfill(json=dict(answer="12 月 25 日 [1]", refs=[]))

    page.route("**/api/tutor", reply)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#settingsLink")
    page.click("text=外部助手")
    page.click("#askCodex")
    assert page.input_value("#answerProvider") == "codex"
    page.fill("#question", "截止日期？")
    page.once("dialog", lambda d: d.dismiss())
    page.click("#sendTutor")
    assert not requests
    page.once("dialog", lambda d: d.accept())
    page.click("#sendTutor")
    page.wait_for_selector('#tutorResult:has-text("12 月 25 日")')
    assert len(requests) == 1 and requests[0]["provider"] == "codex"
    assert requests[0]["consent"] and not requests[0]["ids"]
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.fill("#input", "我正在输入的问题")
    page.click("text=用 Codex 提问")
    assert page.input_value("#question") == "我正在输入的问题"
    browser.close()
