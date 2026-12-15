"""Official-origin routing is simulated entirely in Playwright."""

from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(6000)
    page.add_init_script(
        'const orig=Element.prototype.attachShadow;Element.prototype.attachShadow=function(){return orig.call(this,{mode: "open"})}'
    )
    page.add_init_script(path=Path(__file__).resolve().parents[2] / "native/windows/lecture.js")
    page.route(
        "**/*",
        lambda r: r.fulfill(
            content_type="text/html",
            body="""<meta charset="UTF-8"><title>测试课</title><video width="600"></video><script>
    const v=document.querySelector('video');
    Object.defineProperty(v,"duration",{value:100});
    Object.defineProperty(v,"currentTime",{value:35,writable:true});
    const t=v.addTextTrack("subtitles");t.mode="hidden";t.addCue(new VTTCue(20,24,"课程字幕"));
    </script>""",
        ),
    )
    page.goto("https://v.sjtu.edu.cn/fixture")
    page.wait_for_timeout(2500)
    page.click("#open")
    page.fill("#note", "重点")
    page.click("#add")
    print(page.locator("#list").inner_text(), flush=True)
    page.click("text=课程字幕")
    assert page.evaluate("document.querySelector('video').currentTime") == 20
    page.fill("#filter", "重点")
    assert page.locator("#list button").count() == 1
    page.click("#list button")
    assert page.evaluate("document.body.lastChild.style.position") == "fixed"
    page.evaluate(
        "()=>document.querySelector('video').dispatchEvent(new Event('timeupdate'))"
    )
    assert page.evaluate("Object.values(localStorage).some(v=>v.includes('35'))")
    browser.close()
    print("PASS lecture injection and time record")
