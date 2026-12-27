"""Mock school API so no login, download or upload is performed."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1120, "height": 800})
    page.set_default_timeout(5000)
    page.add_init_script("localStorage.onboardingComplete=1")
    seen = []

    def api(route):
        d = route.request.post_data_json
        seen.append(d)
        if d["op"] == "media":
            route.fulfill(json={"url": "about:blank#cloud-pdf"})
        elif d["op"] == "list":
            folder = d.get("folder")
            name = "软件工程 · 第 3 讲" if d["site"] == "video" else "课程资料"
            rows = [dict(id="12", name=name, folder=not folder)]
            if d["site"] == "pan" and not folder:
                rows.extend(
                    [
                        dict(
                            id="实验报告.pdf",
                            name="实验报告.pdf",
                            folder=False,
                            size=1572864,
                        ),
                        dict(
                            id="考试安排.xlsx",
                            name="考试安排.xlsx",
                            folder=False,
                            size=2048,
                        ),
                        dict(id="课堂笔记", name="课堂笔记", folder=True),
                        dict(
                            id="课程展示.pptx",
                            name="课程展示.pptx",
                            folder=False,
                            size=8388608,
                        ),
                        dict(id="代码.zip", name="代码.zip", folder=False, size=0),
                    ]
                )
            route.fulfill(json=dict(rows=rows))
        else:
            route.fulfill(json=dict(status="已连接", jobs=[]))

    page.route("**/api/school", api)
    page.goto("http://127.0.0.1:5181/?desktop=1")
    page.click("#nav4")
    page.click("text=选择课次")
    page.click("[data-dir]")
    page.check("#allLessons")
    page.click("#saveLessons")
    page.wait_for_selector("#schoolJobs")
    assert any(x["op"] == "batch" and x["types"] == ["字幕", "课件"] for x in seen)
    page.keyboard.press("Escape")
    page.get_by_text("交大云盘", exact=True).first.click()
    page.click("text=浏览目录")
    page.wait_for_selector(".cloudBrowser")
    assert page.locator(".cloudName").first.inner_text() == "课程资料"
    assert page.get_by_text("1.5 MB").is_visible()
    assert page.get_by_text("0 B", exact=True).is_visible()
    page.get_by_placeholder("搜索当前目录").fill("PDF")
    assert page.locator(".cloudName").count() == 1
    page.locator(".cloudOpen").click()
    frame = page.locator('iframe[title="云盘 PDF 预览"]')
    frame.wait_for()
    assert frame.get_attribute("src") == "about:blank#cloud-pdf"
    assert any(d.get("path") == "实验报告.pdf" and d["op"] == "media" for d in seen)
    page.keyboard.press("Escape")
    frame.wait_for(state="hidden")
    page.locator(".cloudBrowser").wait_for()
    page.get_by_label("路径 实验报告.pdf").click()
    page.get_by_text("/实验报告.pdf").wait_for()
    page.get_by_placeholder("搜索当前目录").fill("不存在")
    page.get_by_text("清空搜索").click()
    page.locator(".cloudTools .ant-select").click()
    page.get_by_text("大小降序", exact=True).click()
    assert page.locator(".cloudName").nth(2).inner_text() == "课程展示.pptx"
    page.get_by_role("button", name="刷新目录").click()
    page.wait_for_selector(".cloudBrowser")
    page.click("[data-dir]")
    page.wait_for_selector("#schoolBack")
    assert any(x.get("folder") == "12" and x["op"] == "list" for x in seen)
    page.click("#schoolBack")
    page.wait_for_selector("[data-dir]")
    page.keyboard.press("Escape")
    page.locator("#panFiles").get_by_text("上传到交大云盘").first.click()
    page.get_by_text("选择云盘目录").click()
    page.wait_for_selector(".cloudPending")
    page.locator("[data-dir]").first.click()
    page.wait_for_selector("#schoolBack")
    page.get_by_text("上传到当前目录").click()
    page.get_by_test_id("confirm-prompt").get_by_role("button",name="取消",exact=True).click()
    assert not any(d["op"] == "upload" for d in seen)
    b.close()
