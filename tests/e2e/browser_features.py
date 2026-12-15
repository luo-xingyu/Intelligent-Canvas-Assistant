"""Run against smoke_server.py. No real submission or desktop notifications."""

from playwright.sync_api import sync_playwright
import os, tempfile
from urllib.parse import urljoin

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport=dict(width=1350, height=920))
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(7000)
    page.add_init_script("""
        window.notifyLog=[];
        class FakeNotification { static permission="granted";static async requestPermission(){return "granted"}
          constructor(title){notifyLog.push(title)}
        }
        window.Notification=FakeNotification;
        window.showDirectoryPicker=()=>navigator.storage.getDirectory();
    """)
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181")
    page.click("#nav0")
    page.wait_for_selector("#upload", state="attached")
    page.click("#settingsLink")
    page.get_by_text("同步与提醒", exact=True).click()
    page.check("#desktop")
    page.select_option("#cadence", "5")
    page.locator("#service-sync .primary").click()
    assert page.evaluate("notifyLog.length===1")
    page.evaluate("notifyUpdates(data)")
    assert page.evaluate("notifyLog.length===1")

    def chat():
        page.locator(f"#nav{3}").click()

    def ask(q):
        page.fill("#input", q)
        page.press("#input", "Enter")
        page.wait_for_function("!activeChat")

    chat()
    ask(
        "帮我看看最近有哪些作业还没有完成，按照紧急程度排序，并告诉我每个作业需要提交什么"
    )
    assert page.locator(".requirement").count() == 10
    assert page.evaluate("context.join()") == "a0,a1,a2"
    page.reload()
    page.wait_for_selector("#nav0")
    chat()
    assert page.locator(".archived").count() >= 4
    ask("帮我检查第二个作业")
    assert "梯度下降实验" in page.inner_text(".review-card")
    page.set_input_files(
        "#upload",
        dict(
            name="测试.pdf",
            mimeType="application/pdf",
            buffer=page.request.get(urljoin(page.url, "/sample/2")).body(),
        ),
    )
    page.wait_for_selector("#checks")
    assert "未通过" not in page.inner_text("#checks")
    page.screenshot(path=os.path.join(tempfile.gettempdir(), "inline.png"))
    ask("提交这份作业")
    page.get_by_test_id("confirm-action").get_by_role("dialog").wait_for()
    assert "测试.pdf" in page.get_by_test_id("confirm-action").inner_text()
    page.get_by_text("取消操作", exact=True).click()
    ask("哪些材料解释了过拟合和正则化")
    page.wait_for_selector("#history details")
    page.screenshot(path=os.path.join(tempfile.gettempdir(), "answer.png"))
    page.locator("#history summary").first.click()
    page.locator("#history details[open] button").first.click()
    page.wait_for_selector(".highlight")
    page.locator("dialog button").last.click()
    ask("合并这些文件")
    page.get_by_text("确认执行", exact=True).click()
    page.get_by_text("选择目录并保存文件", exact=True).click()
    page.wait_for_selector('dialog button:has-text("已保存 4 项")')
    assert page.evaluate(
        "async()=>{const d=await navigator.storage.getDirectory();return (await (await d.getFileHandle('合集.pdf')).getFile()).size>500}"
    )
    page.locator("dialog button").last.click()
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_text("清空对话", exact=True).click()
    assert page.evaluate("!context.length&&!localStorage.getItem(historyKey)")
    page.locator(f"#nav{2}").click()
    if page.get_by_text("清空", exact=True).count():
        page.get_by_text("清空", exact=True).click()
    page.locator(".fileLine input[type=checkbox]").first.check()
    page.get_by_text("修改资料类型", exact=True).click()
    week = page.evaluate("items[chosen[0]].week")
    page.select_option("#labelType", "实验资料")
    page.get_by_text("预览修改", exact=True).click()
    page.get_by_text("确认执行", exact=True).click()
    page.wait_for_selector("dialog:has-text('已更新 1 份资料')")
    page.locator("dialog button").last.click()
    assert page.evaluate("items[chosen[0]].week") == week
    assert page.evaluate("items[chosen[0]].category") == "实验资料"
    page.clock.install()
    page.evaluate("data.live=true;scheduleSync()")
    with page.expect_response("**/api/sync") as refresh:
        page.clock.fast_forward(300001)
    assert refresh.value.status == 200
    assert not errors, errors
    print(
        "PASS: scoped history, multi-step query, inline check/cancel, references, notifications, OPFS export"
    )
    browser.close()
