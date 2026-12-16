"""Verify computed styles, not just theme token values, in the built UI."""

from demo_state import snapshot
from playwright.sync_api import expect, sync_playwright


def luminance(rgb):
    def channel(v):
        x = v / 255
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4

    return sum(channel(c) * w for c, w in zip(rgb, (0.2126, 0.7152, 0.0722)))


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1360, "height": 900})
    page.add_init_script("localStorage.onboardingComplete='1'")
    page.goto("http://127.0.0.1:5181/?desktop=1")
    test = page.get_by_test_id
    expect(test("sync")).to_be_enabled()
    snapshot(page)
    page.add_style_tag(content="* {transition:none!important;animation:none!important}")
    ratios = []
    for mode in ("浅色", "深色"):
        test("nav-settings").click()
        test("theme-mode").get_by_text(mode, exact=True).click()
        for name in ("teal", "sjtu", "blue", "indigo", "amber", "slate"):
            test("accent-" + name).click()
            test("nav-files").click()
            button = page.get_by_role("button", name="全选结果", exact=False)
            expect(button).to_be_visible()
            color = page.evaluate("""() => {
                const node = document.createElement('span');
                node.style.color = 'var(--accent)';
                document.body.append(node);
                const color = getComputedStyle(node).color;
                node.remove();
                return color;
            }""")
            expect(button).to_have_css("color", color)
            test("nav-assignments").click()
            expect(page.get_by_text("重新提取", exact=True)).to_have_css("color", color)
            test("nav-settings").click()
            test("settings-canvas").click()
            primary = page.get_by_role("button", name="保存并同步")
            for target in (primary, test("mentor")):
                expect(target).to_have_css("background-color", color)
                fg, bg = target.evaluate("""el => {
                    const s = getComputedStyle(el);
                    return [s.color,s.backgroundColor].map(c=>c.match(/[0-9]+/g).map(Number))
                }""")
                low, high = sorted((luminance(fg), luminance(bg)))
                ratio = (high + 0.05) / (low + 0.05)
                assert ratio >= 4.5, (mode, name, fg, bg, ratio)
                ratios.append(ratio)
            test("settings-appearance").click()
    print(f"PASS: 12 theme combinations, minimum button contrast {min(ratios):.2f}:1")
    browser.close()
