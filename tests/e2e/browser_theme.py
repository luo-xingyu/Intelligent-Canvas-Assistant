"""Exercise the production bundle on the isolated demo service only."""

from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(color_scheme="light")
    page.set_default_timeout(5500)
    errors, insecure, native, confirmations = [], [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "request",
        lambda r: (
            insecure.append(r.url)
            if r.method == "POST"
            and "/api/" in r.url
            and r.headers.get("x-canvas") != "local"
            else None
        ),
    )
    page.route("**/native/**", lambda r: (native.append(r.request.url), r.fulfill(status=204)))
    page.route("**/api/confirm", lambda r: (confirmations.append(True), r.abort()))
    page.goto("http://127.0.0.1:5181/?desktop=1")
    test = page.get_by_test_id
    test("skip").click()
    # Inspect the actual stylesheets served by Flask, including generated styles.
    styles = page.evaluate("""() => Array.from(document.styleSheets,
        sheet => Array.from(sheet.cssRules, rule => rule.cssText).join(' ')
    ).join(' ')""")
    assert "--accent" in styles
    assert "invert(" not in styles.lower()
    test("nav-settings").click()
    html = page.locator("html")
    expect(html).to_have_attribute("data-theme", "light")
    page.emulate_media(color_scheme="dark")
    expect(html).to_have_attribute("data-theme", "dark")
    for mode, key in [("浅色", "light"), ("深色", "dark")]:
        test("theme-mode").get_by_text(mode, exact=True).click()
        expect(html).to_have_attribute("data-theme", key)
        for name in ["sjtu", "teal", "blue", "indigo", "amber", "slate"]:
            test("accent-" + name).click()
            expect(test("accent-" + name)).to_have_attribute("aria-pressed", "true")
            color = page.evaluate(
                "getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()"
            )
            assert color.lower() == page.evaluate(
                "getComputedStyle(document.querySelector('[aria-pressed=true][data-testid^=accent]')).getPropertyValue('--'+document.documentElement.dataset.theme).trim().toLowerCase()"
            )
    test("custom-color").click()
    picker = page.locator(".ant-color-picker-input input").first
    picker.fill("7744aa")
    picker.press("Enter")
    page.wait_for_function(
        "getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase()==='#7744aa'"
    )
    test("custom-color").click()
    test("density").get_by_text("紧凑").click()
    for size in [13, 14, 15, 16]:
        test("font-size").get_by_text(f"{size} px").click()
        expect(html).to_have_css("font-size", f"{size}px")
    test("collapse").click()
    page.reload()
    expect(html).to_have_attribute("data-density", "compact")
    expect(html).to_have_css("font-size", "16px")
    expect(html).to_have_attribute("data-theme", "dark")
    expect(page.locator(".shell")).to_have_class("shell slim")
    expect(test("sync")).to_be_enabled()
    page.keyboard.press("Control+k")
    test("command-input").fill("课程资料")
    test("command-input").press("Enter")
    page.wait_for_url("**/?desktop=1#/files")
    page.locator(".fileLine").first.press("Space")
    page.wait_for_selector("#fileBody")
    page.keyboard.press("Escape")
    page.go_back()
    expect(test("theme-mode")).to_be_visible()
    test("nav-campus").click()
    tabs = test("campus-tabs").get_by_role("tab")
    expect(tabs).to_have_count(2)
    expect(test("page-content")).to_contain_text("课堂回放")
    tabs.nth(1).click()
    page.wait_for_selector("#panFiles")
    page.evaluate("campus('pan')")
    tabs.first.click()
    expect(test("page-content")).to_contain_text("课堂回放")
    assert native == ["http://127.0.0.1:5181/native/pan"]
    page.route(
        "**/api/preview",
        lambda r: r.fulfill(
            json={
                "token": r.request.post_data_json["token"],
                "preview": {"op": "submit", "objects": ["模拟作业"], "params": {}},
            }
        ),
    )
    page.route("**/api/cancel", lambda r: r.fulfill(json={}))
    page.goto("http://127.0.0.1:5181/?desktop=1#review/sample")
    expect(page.get_by_text("模拟作业", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    assert not (errors or insecure or confirmations), (errors, insecure, confirmations)
    browser.close()
    print(
        "PASS theme, persistence, routing, command palette, preview and desktop bridge"
    )
