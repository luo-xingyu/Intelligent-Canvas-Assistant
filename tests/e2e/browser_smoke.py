from urllib.parse import urljoin
from playwright.sync_api import sync_playwright
import os, time, tempfile

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    page = b.new_page(viewport={"width": 1350, "height": 920})
    page.on("pageerror", lambda e: print("ERROR", e))
    page.set_default_timeout(4500)
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto(os.getenv("TEST_URL", "http://127.0.0.1:5181"))
    page.click("#nav0")
    page.wait_for_selector("#upload", state="attached")
    assert "演示模式" in page.inner_text("#mode")
    assert "本地规则" in page.get_attribute("#mode", "title")
    page.screenshot(path=os.path.join(tempfile.gettempdir(), "canvas.png"))

    def click(t):
        page.get_by_text(t, exact=True).first.click()

    def nav(i):
        page.locator(f"#nav{i}").click()

    def ask(t):
        page.fill("#input", t)
        page.press("#input", "Enter")

    start = time.perf_counter()
    nav(3)
    held = []
    page.route("**/api/chat", lambda r: held.append(r), times=1)
    ask("查看最新公告")
    page.wait_for_selector("#phase")
    assert page.locator("form button.primary").is_disabled()
    page.locator(".chatPanel").screenshot(
        path=os.path.join(tempfile.gettempdir(), "chat-wait.png")
    )
    held.pop().fulfill(status=502, json={"error": "模型暂时不可用"})
    page.wait_for_selector("[role=alert]")
    assert "模型暂时不可用" in page.inner_text("#history")
    click("重试")
    page.wait_for_selector("#history .line")
    page.route("**/api/chat", lambda route: held.append(route), times=1)
    ask("查看最新公告")
    page.wait_for_selector("#phase")
    click("停止等待")
    held.pop().abort()
    page.wait_for_selector("text=已停止等待。")
    assert page.locator("form button.primary").is_enabled()

    def partial(route):
        route.fulfill(
            json=dict(
                op="search",
                scope=["f0"],
                remaining=["f0"],
                query="梯度下降",
                ids=[],
                hits=[],
            )
        )

    page.route("**/api/chat", partial, times=1)
    ask("哪些课件讲过梯度下降")
    page.route("**/api/index", lambda route: held.append(route), times=1)
    click("检索其余 1 份资料")
    page.wait_for_selector("text=正在建立索引 1/1")
    held.pop().continue_()
    page.wait_for_selector("#history .line:has-text('优化基础')")
    page.reload()
    page.wait_for_selector("#nav0")
    nav(3)
    start = time.perf_counter()
    ask("未来三天未提交的作业")
    page.wait_for_selector("#history .line")
    assert page.locator("#history .line").count() == 2
    print("三天作业", round(time.perf_counter() - start, 3))
    ask("检查其中第二项")
    page.wait_for_selector("#upload", state="attached")
    assert "梯度下降实验" in page.inner_text(".review-card")
    page.set_input_files(
        "#upload",
        dict(
            name="学号_姓名.pdf",
            mimeType="application/pdf",
            buffer=page.request.get(urljoin(page.url, "/sample/2")).body(),
        ),
    )
    click("预览提交")
    page.get_by_role("button", name="取消操作").click()
    nav(3)
    start = time.perf_counter()
    ask("查看最新公告")
    page.wait_for_selector('#history .line:has-text("展示会")')
    ask("把这条会议公告加入待办")
    click("预览待办")
    click("确认执行")
    page.get_by_text("查看待办", exact=True).click()
    assert "携带演示文件" in page.inner_text(".panel")
    print("会议待办", round(time.perf_counter() - start, 3))
    start = time.perf_counter()
    nav(2)
    page.get_by_test_id("search-mode").click()
    page.locator(".ant-select-item-option-content:text-is('搜正文内容')").click()
    page.fill("#q", "过拟合与正则化")
    page.press("#q", "Enter")
    page.wait_for_selector(".fileLine:has(.snippet)")
    assert page.locator(".fileLine:has(.snippet)").count() == 2
    print("知识点检索", round(time.perf_counter() - start, 3))
    page.locator("button:has-text('全选结果')").click()
    click("打包 / 合并 / 摘要")
    click("合并资料")
    click("确认执行")
    page.wait_for_selector(".actionBody a")
    print(page.inner_text(".actionBody"))
    b.close()
