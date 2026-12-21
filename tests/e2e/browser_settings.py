"""Run only against isolated smoke_server.py, never a live account."""

from demo_state import override_snapshot
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1280, "height": 800})
    page.set_default_timeout(5500)
    page.on("pageerror", lambda e: print(str(e)[:100]))
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#nav0")
    page.wait_for_selector("#upload", state="attached")
    page.click("#settingsLink")
    page.click("text=同步与提醒")
    assert "浏览器" not in page.inner_text(".serviceForm")
    page.click("#settingsLink")
    page.click("text=Canvas 账号")
    page.locator(".serviceForm").screenshot(path="/tmp/zkcanvas.png")
    page.once("dialog", lambda d: d.accept())
    assert page.locator(".serviceForm details").first.evaluate("el => el.open")
    page.fill("[name=CANVAS_TOKEN]", "fixture")
    assert page.locator('[name="CANVAS_TOKEN"]').get_attribute("required") is not None
    page.get_by_test_id("settings-ai").click()
    page.fill("[name=MODEL]", "qwen")
    assert page.input_value("[name=MODEL]") == "qwen"
    page.locator(".serviceForm").screenshot(path="/tmp/zkai.png")
    page.click("#probe")
    page.wait_for_selector("text=请填写 API Key")
    with page.expect_response("**/api/connections") as saved:
        page.click("text=保存模型")
    assert saved.value.ok
    page.reload()
    page.wait_for_selector("#nav0")
    page.click("#settingsLink")
    page.click("text=Canvas 账号")
    page.get_by_test_id("settings-ai").click()
    assert page.input_value("[name=MODEL]") == "qwen"
    page.keyboard.press("Escape")

    def no_weeks(state):
        for item in state["items"].values():
            if item["kind"] == "f":
                item["week"] = 0

    override_snapshot(page, no_weeks)
    page.reload()
    page.get_by_test_id("nav-files").click()
    page.wait_for_selector(".fileLine")
    assert "周次" not in page.inner_text("body")
    b.close()
print("desktop settings pass", flush=True)
