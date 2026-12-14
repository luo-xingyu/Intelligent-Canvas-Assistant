from playwright.sync_api import sync_playwright
import os, time, tempfile

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1350, "height": 920})
    page.on("pageerror", lambda e: print("ERROR", e))
    page.set_default_timeout(4500)
    page.goto(os.getenv("TEST_URL", "http://127.0.0.1:5181"))
    page.wait_for_selector("#upload")
    assert "演示课程" in page.inner_text("#mode")
    assert "本地规则" in page.inner_text("#mode")
    page.screenshot(path=os.path.join(tempfile.gettempdir(), "canvas.png"))

    def click(t):
        page.get_by_text(t, exact=True).first.click()

    def nav(i):
        page.locator("nav button").nth(i).click()

    def ask(t):
        page.fill("#input", t)
        page.press("#input", "Enter")

    start = time.perf_counter()
    nav(3)
    ask("未来三天未提交的作业")
    page.wait_for_selector("#history .line")
    assert page.locator("#history .line").count() == 2
    print("三天作业", round(time.perf_counter() - start, 3))
    ask("检查其中第二项")
    page.wait_for_selector("#upload")
    assert "梯度下降实验" in page.inner_text("#detail")
    page.set_input_files(
        "#upload",
        dict(
            name="学号_姓名.pdf",
            mimeType="application/pdf",
            buffer=page.request.get(page.url + "sample/2").body(),
        ),
    )
    click("准备提交")
    click("取消")
    nav(3)
    start = time.perf_counter()
    ask("查看最新公告")
    page.wait_for_selector('#history .line:has-text("展示会")')
    ask("把这条会议公告加入待办")
    click("预览待办")
    click("确认执行")
    page.locator("dialog button").first.click()
    assert "携带演示文件" in page.inner_text(".panel")
    print("会议待办", round(time.perf_counter() - start, 3))
    start = time.perf_counter()
    nav(2)
    page.fill("#q", "过拟合与正则化")
    click("搜索内容")
    page.wait_for_selector("article .line")
    assert page.locator("article .line").count() == 2
    print("知识点检索", round(time.perf_counter() - start, 3))
    click("全选结果")
    click("合并资料")
    click("确认执行")
    page.wait_for_selector("dialog a")
    print(page.inner_text("dialog"))
    b.close()
