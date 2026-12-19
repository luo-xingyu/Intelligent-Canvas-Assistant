"""Student workspace on smoke_server.py. Block all action confirmations."""

from demo_state import snapshot
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(
        "**/api/confirm",
        lambda route: (errors.append("unexpected confirmation"), route.abort()),
    )
    page.goto("http://127.0.0.1:5181/?desktop=1")
    test = page.get_by_test_id
    expect(test("skip")).to_be_visible()
    test("skip").click()
    expect(test("skip")).not_to_be_visible()
    expect(test("deadline-0")).to_be_visible()
    expect(test("sync")).to_be_enabled()
    snapshot(page)
    test("nav-courses").click()
    test("course-0").click()
    tabs = test("course-tabs").get_by_role("tab")
    expect(tabs).to_have_count(6)
    expect(tabs.first).to_have_text("概览")
    expect(page.get_by_text("最近资料与公告")).to_be_visible()
    for i in range(6):
        tabs.nth(i).click()
        expect(tabs.nth(i)).to_have_attribute("aria-selected", "true")
        expect(test("course-tabs").get_by_role("tabpanel")).to_be_visible()
    test("nav-files").click()
    expect(page.locator("input#q")).to_have_count(1)
    expect(test("search-mode")).to_contain_text("按文件名")
    test("file-search").fill("优化基础")
    rows = page.locator(".fileLine")
    expect(rows).to_have_count(1)
    test("file-search").clear()
    rows.first.press("Space")
    reader = test("quick-look")
    expect(reader).to_contain_text("优化基础")
    page.keyboard.press("ArrowDown")
    expect(reader).to_contain_text("课堂讲义")
    page.keyboard.press("ArrowUp")
    expect(reader).to_contain_text("优化基础")
    page.keyboard.press("Escape")
    rows.first.get_by_role("checkbox").check()
    expect(test("file-actions")).to_contain_text("已选 1 项")
    test("nav-assignments").click()
    test("work-a0").click()
    expect(page.locator("#detail h1")).to_have_text("Survey 调研报告")
    test("work-a1").click()
    expect(page.locator("#detail h1")).to_have_text("梯度下降实验")
    test("draft-upload").set_input_files(
        dict(
            name="学号_姓名.pdf",
            mimeType="application/pdf",
            buffer=page.request.get("http://127.0.0.1:5181/sample/2").body(),
        )
    )
    test("preview-submission").click()
    expect(test("confirm-action")).to_contain_text("学号_姓名.pdf")
    page.get_by_role("button", name="取消操作").click()
    test("nav-settings").click()
    expect(test("theme-mode")).to_be_visible()
    for section, control in {
        "canvas": '[name="CANVAS_TOKEN"]',
        "ai": '[data-testid="model-picker"]',
        "codex": "#askCodex",
        "storage": "#storeForm input[name=local]",
        "sync": "#cadence",
        "about": '[data-testid="update"]',
    }.items():
        test("settings-" + section).click()
        expect(page.locator(control)).to_be_visible()
    assert not errors, errors
    b.close()
    print("PASS course tabs, file navigation, draft preview, settings")
