"""End-to-end study loop on smoke_server.py, no remote writes."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1100, "height": 780})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)) or print(e, flush=True))
    page.set_default_timeout(6800)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    for _ in range(4):
        page.click("dialog button:text('下一步')")
    page.click("dialog button:text('开始使用')")
    page.click("text=选择课程")
    page.locator("dialog .entry").first.click()
    page.click("text=安排复习")
    page.click("#reviewPlan .primary")
    page.click("text=打开复习材料")
    assert page.locator("#chips button").count()
    page.keyboard.press("Escape")
    page.click("#nav9")
    page.click("text=评分规则与试算")
    page.fill("[name=score]", "80")
    page.fill("[name=weight]", "60")
    page.fill("[name=goal]", "84")
    assert "90 分" in page.inner_text("#projected")
    page.keyboard.press("Escape")
    page.click("#settingsLink")
    page.click("text=外部助手")
    page.click("text=手动配置与其他 MCP 客户端")
    page.wait_for_selector("#mcp:has-text('connector.py')")
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.fill("#input", "未来三天未提交的作业")
    page.press("#input", "Enter")
    page.wait_for_selector("#history .line")
    page.wait_for_function("!activeChat")
    page.click("text=历史会话")
    page.click("text=新建对话")
    page.click("text=历史会话")
    page.locator("dialog .line button").first.click()
    page.wait_for_selector("#history .archived")
    page.click("#nav8")
    with page.expect_download() as d:
        page.click("text=导出 ICS")
    assert "BEGIN:VEVENT" in d.value.path().read_text()
    page.click("#nav4")
    page.evaluate(
        """() => {modal('<div id="test"></div>');currentFile='fixture';player($('test'),'fixture','/sample/1')}"""
    )
    page.set_input_files(
        "dialog input[type=file]",
        dict(
            name="intro.vtt",
            mimeType="text/vtt",
            buffer=b"WEBVTT\n\n00:00:03.000 --> 00:00:05.000\nHello class",
        ),
    )
    page.wait_for_selector("#timeline:has-text('Hello class')")
    page.fill("#note", "重点")
    page.click("text=记笔记")
    page.fill("#subSearch", "重点")
    assert page.locator("#timeline button").count() == 1
    assert not errors, errors
    b.close()
    print(
        "PASS onboarding, study plan, grade projection, MCP, chats, ICS, subtitles and notes"
    )
