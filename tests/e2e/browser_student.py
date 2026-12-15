"""Isolated student flows; use smoke_server.py."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.set_default_timeout(7000)
    page.add_init_script(
        "window.showDirectoryPicker=()=>navigator.storage.getDirectory()"
    )
    page.on("dialog", lambda d: d.accept())
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181")
    page.click("#nav0")
    page.wait_for_selector(".workItem")
    assert page.locator(".workItem").count() == 3
    page.locator(".tabs button").nth(1).click()
    assert page.locator(".workItem").count() == 1
    page.locator(".tabs button").first.click()
    page.evaluate(
        """()=>{items[selected].rich="<p><strong>重要要求</strong></p>".repeat(40);show(0)}"""
    )
    page.click("#fullText")
    assert page.evaluate(
        "document.querySelector('.rich').clientHeight >= document.querySelector('.rich').scrollHeight"
    )
    page.click("#fullText")
    page.locator(".attachments button").click()
    page.wait_for_selector("#fileBody:has-text('实验结果')")
    page.click("button:text('保存到云盘同步目录')")
    page.wait_for_selector("button:text('已保存到')")
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.click("text=技能与任务")
    page.click("button:text('新建技能')")
    page.fill("#goal", "查未来三天未交作业，再查最新公告")
    page.click("button:text('生成技能')")
    page.wait_for_selector(".step")
    assert page.locator(".step").count() == 2
    page.select_option("#toolChoice", "待办")
    page.click("button:text('添加一步')")
    assert page.locator("#interval").is_disabled()
    page.locator("dialog").screenshot(path="/tmp/skillView.png")
    page.keyboard.press("Escape")
    page.locator(f"#nav{1}").click()
    page.locator("article .primary").first.click()
    page.wait_for_selector("#t0")
    assert page.get_attribute("#t0", "type") == "datetime-local"
    page.click("button:text('10 分钟后')")
    page.locator("dialog").screenshot(path="/tmp/todoView.png")
    page.click("button:text('预览待办')")
    page.click("dialog button:text('取消')")
    assert not errors, errors
    print(
        "PASS: filters, attachment preview, local save, generated skill choices, reminder picker"
    )
    browser.close()
