"""Run only against isolated smoke_server.py, never a live account."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1280, "height": 800})
    page.set_default_timeout(5500)
    page.on("pageerror", lambda e: print(str(e)[:100]))
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#nav0")
    page.wait_for_selector("#upload")
    page.click("#settingsLink")
    page.click("text=同步与提醒")
    assert "浏览器" not in page.inner_text("dialog")
    page.click('dialog button:text("取消")')
    page.click("#settingsLink")
    page.click("text=Canvas 账号")
    page.locator("dialog").screenshot(path="/tmp/zkcanvas.png")
    page.once("dialog", lambda d: d.accept())
    page.fill("[name=CANVAS_TOKEN]", "fixture")
    assert page.input_value("[name=MODE]") == "live"
    page.click('button:text("AI 模型")')
    page.select_option("#modelPicker", "qwen")
    assert page.input_value("[name=MODEL]") == "qwen"
    page.locator("dialog").screenshot(path="/tmp/zkai.png")
    page.click("#probe")
    page.wait_for_selector("text=请填写 API Key")
    page.click("text=保存模型")
    page.wait_for_selector("dialog", state="hidden")
    page.reload()
    page.wait_for_selector("#nav0")
    page.click("#settingsLink")
    page.click("text=Canvas 账号")
    page.click('button:text("AI 模型")')
    assert page.input_value("#modelPicker") == "qwen"
    page.keyboard.press("Escape")
    page.evaluate('all("f").forEach(x=>x.week=0);show(2)')
    assert "周次" not in page.inner_text("#view")
    b.close()
print("desktop settings pass", flush=True)
