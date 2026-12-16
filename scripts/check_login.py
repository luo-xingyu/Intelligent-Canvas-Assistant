"""Offline installer gate: real visible browser, synthetic school responses only."""

from playwright.sync_api import sync_playwright
import school

with sync_playwright() as pw:
    browser = school.launch(pw)
    try:
        for site, url in school.LOGIN.items():
            page = browser.new_page()
            page.route(
                "**/*",
                lambda route: route.fulfill(
                    content_type="text/html", body="<title>Login</title>"
                ),
            )
            page.goto(url)
            assert page.title() == "Login" and page.url == url
            page.close()
            print(site, "login window OK")
    finally:
        browser.close()
