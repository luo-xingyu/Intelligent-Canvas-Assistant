"""Isolated student flows; use smoke_server.py."""

from demo_state import override_snapshot
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.set_default_timeout(7000)
    page.add_init_script(
        "window.showDirectoryPicker=()=>navigator.storage.getDirectory()"
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("localStorage.onboardingComplete='1'")
    override_snapshot(
        page,
        lambda state: state["items"]["a0"].update(
            rich="<p><strong>重要要求</strong></p>" * 40
        ),
    )
    page.goto("http://127.0.0.1:5181")
    page.click("#nav0")
    page.wait_for_selector(".workItem")
    assert page.locator(".workItem").count() == 3
    page.get_by_test_id("work-state").get_by_text("已提交").click()
    assert page.locator(".workItem").count() == 1
    page.get_by_test_id("work-state").get_by_text("未提交").click()
    page.click("text=展开全部说明")
    assert page.evaluate(
        "document.querySelector('#assignmentText').clientHeight >= document.querySelector('#assignmentText').scrollHeight"
    )
    page.click("text=收起说明")
    page.get_by_text("提交说明.txt", exact=True).click()
    page.wait_for_selector("#fileBody:has-text('实验结果')")
    page.click("button:has-text('保存到云盘同步目录')")
    page.get_by_test_id("confirm-prompt").get_by_role("button", name="确认",exact=True).click()
    page.wait_for_selector("button:has-text('已保存到')")
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.click("text=技能与自动化")
    page.click("button:has-text('新建技能')")
    page.fill("#goal", "查未来三天未交作业，再查最新公告")
    page.click("button:has-text('生成技能')")
    page.wait_for_selector(".step")
    assert page.locator(".step").count() == 2
    page.locator(".ant-select-selector:has(#toolChoice)").click()
    page.locator(".ant-select-item-option-content:visible").filter(has_text="预览待办").first.click()
    page.click("button:has-text('添加一步')")
    assert page.locator("#interval").is_disabled()
    page.locator(".actionBody").screenshot(path="/tmp/skillView.png")
    page.keyboard.press("Escape")
    page.locator(f"#nav{1}").click()
    page.get_by_text("加入待办", exact=True).first.click()
    page.wait_for_selector("#t0")
    assert page.get_attribute("#t0", "type") == "datetime-local"
    page.click("button:has-text('10 分钟后')")
    page.locator(".actionBody").screenshot(path="/tmp/todoView.png")
    page.click("button:has-text('预览待办')")
    page.get_by_role("button", name="取消操作").click()
    assert not errors, errors
    print(
        "PASS: filters, attachment preview, local save, generated skill choices, reminder picker"
    )
    browser.close()
