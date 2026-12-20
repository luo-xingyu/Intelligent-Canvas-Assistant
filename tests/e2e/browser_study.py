"""End-to-end study loop on smoke_server.py, no remote writes."""

from demo_state import override_snapshot
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1100, "height": 780})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)) or print(e, flush=True))
    page.set_default_timeout(6800)
    override_snapshot(
        page, lambda state: state["items"]["f0"].update(name="课堂录像.mp4")
    )
    page.goto("http://127.0.0.1:5181/?desktop=1")
    for _ in range(4):
        page.get_by_test_id("next").click()
    page.get_by_test_id("nav-assignments").click()
    page.wait_for_selector("#upload", state="attached")
    page.get_by_test_id("mentor").click()
    page.get_by_test_id("mentor-drawer").wait_for()
    page.get_by_test_id("review").click()
    plan = page.get_by_test_id("review-plan")
    plan.get_by_role("dialog").wait_for()
    for i in range(3):
        assert plan.get_by_test_id(f"review-name-{i}").input_value().strip()
    plan.get_by_test_id("add-round").click()
    plan.get_by_test_id("review-name-3").wait_for()
    plan.get_by_title("删除轮次").last.click()
    plan.get_by_test_id("review-name-3").wait_for(state="detached")
    page.get_by_role("button", name="加入学习日历").click()
    page.click("text=打开复习材料")
    page.get_by_test_id("references").locator(
        ".ant-select-selection-item"
    ).first.wait_for()
    page.keyboard.press("Escape")
    page.click("#nav9")
    page.click("text=评分规则与试算")
    page.fill("[name=score]", "80")
    page.fill("[name=weight]", "60")
    page.fill("[name=goal]", "84")
    assert "90 分" in page.inner_text("#projected")
    page.keyboard.press("Escape")
    page.click("#settingsLink")
    page.get_by_test_id("settings-codex").click()
    page.click("text=手动配置与其他 MCP 客户端")
    page.wait_for_selector("#mcp:has-text('connector.py')")
    page.keyboard.press("Escape")
    page.click("#nav3")
    page.fill("#input", "未来三天未提交的作业")
    page.press("#input", "Enter")
    page.wait_for_selector("#history .line")
    page.wait_for_selector("#phase", state="hidden")
    page.click("text=问答记录")
    page.locator(".actionBody").get_by_text("新建对话").click()
    page.click("text=问答记录")
    page.locator(".actionBody .line button").first.click()
    page.wait_for_selector("#history .archived")
    page.click("#nav8")
    with page.expect_download() as d:
        page.click("text=导出 ICS")
    assert "BEGIN:VEVENT" in d.value.path().read_text()
    page.get_by_test_id("nav-campus").click()
    page.get_by_text("播放", exact=True).click()
    page.set_input_files(
        "#fileBody input[type=file]",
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
