"""Cross-page reading, local notes, course organization and portable progress."""
from playwright.sync_api import sync_playwright, expect
from demo_state import snapshot
import json

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 850})
    page.set_default_timeout(10000)
    page.add_init_script("localStorage.onboardingComplete=1")
    page.goto("http://127.0.0.1:5181/?desktop=1")
    snapshot(page)
    test = page.get_by_test_id
    test("nav-courses").click()
    page.get_by_label("置顶课程").last.click()
    expect(page.get_by_label("取消置顶")).to_have_count(1)
    test("nav-files").click()
    page.locator(".fileLine").first.press("Space")
    page.get_by_text("边读边问", exact=True).click()
    pane = test("reading-pane")
    page.wait_for_function("document.querySelector('#fileBody img')?.naturalWidth > 0")
    pane.get_by_text("本页文字", exact=False).click()
    pane.get_by_text("总结", exact=True).click()
    pane.get_by_text("加入笔记草稿", exact=True).click()
    pane.get_by_text("追加到笔记", exact=True).click()
    pane.locator(".markdown").wait_for()
    expect(pane).to_contain_text("笔记 /")
    expect(pane.get_by_text("打开笔记文件夹", exact=True)).to_be_visible()
    pane.get_by_text("书签", exact=True).click()
    pane.get_by_text("收藏第 1 页", exact=True).click()
    pane.get_by_role("button", name="第 1 页").wait_for()
    page.get_by_text("固定标签",exact=True).click()
    page.keyboard.press("Escape")
    test("nav-settings").click()
    test("settings-local").click()
    with page.expect_download() as report:
        page.get_by_text("导出脱敏诊断报告").click()
    data = json.loads(report.value.path().read_text("utf8"))
    assert data["items"] > 0 and "profile" not in data
    with page.expect_download() as progress:
        page.get_by_text("导出学习记录", exact=True).click()
    backup = json.loads(progress.value.path().read_text("utf8"))
    assert backup["prefs"]["openTabs"] and "archive.policies" not in backup["prefs"]
    assert "chat" not in backup
    page.evaluate("""profile => {
      const k = 'canvas.chat.v1.' + profile;
      localStorage.setItem(k, JSON.stringify({rows:[{mine:true,text:'备份检查'}],context:[]}));
      localStorage.setItem(k+'.preferences', JSON.stringify({minutes:15,notify:false}));
    }""", backup["profile"])
    page.get_by_label("本地备份包含对话").click()
    with page.expect_download() as local:
        page.get_by_text("导出学习记录", exact=True).click()
    restored = json.loads(local.value.path().read_text("utf8"))
    assert json.loads(restored["chat"]["current"])["rows"][0]["text"] == "备份检查"
    assert restored["prefs"]["preferences"]["minutes"] == 15
    browser.close()
    print("PASS reading, page bookmark, Markdown, diagnostics and progress export")
