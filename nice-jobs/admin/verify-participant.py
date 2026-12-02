"""Smoke-test the isolated local participant demo. Requires Selenium, Chromium and chromedriver."""
import argparse
import shutil
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from selenium import webdriver
from selenium.common.exceptions import ElementClickInterceptedException, StaleElementReferenceException
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

SCREENS = (
    "home", "journey-map", "missions", "training-resources", "mentor", "vision",
    "opportunities", "opportunity-details", "admission-tracker", "share-resources",
    "earnings-overview", "progress-30", "worker-profile",
)


def verify(browser, port, screenshots, journey_only=False, monthly_only=False):
    base = f"http://127.0.0.1:{port}/sites/jobs/gateway"
    wait = WebDriverWait(browser, 45, ignored_exceptions=(StaleElementReferenceException,))

    def visible(by, selector):
        return wait.until(lambda d: next((e for e in d.find_elements(by, selector) if e.is_displayed()), False))

    def press(label):
        def submit(_driver):
            button = visible(By.XPATH, f"//button[normalize-space(.)='{label}']")
            browser.execute_script("arguments[0].scrollIntoView({block:'center'})", button)
            try:
                button.click()
                return True
            except ElementClickInterceptedException:
                return False
        wait.until(submit)

    def text_appears(text):
        wait.until(lambda d: text in d.find_element(By.TAG_NAME, "body").text)

    def visit(view):
        browser.get(base + "?view=" + view)
        visible(By.CSS_SELECTOR, "#nicejobs-main h1")
        wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, "[data-loading]") and not d.find_elements(By.CSS_SELECTOR, "[inert] #nicejobs-main"))
        body = browser.find_element(By.TAG_NAME, "body").text
        assert "outside Rahul" not in body and "Application error" not in body, view

    def check_monthly_scenarios():
        def select_scenario(label):
            visit("home")
            press("Local demo · Scenario controls")
            form = visible(By.XPATH, "//button[normalize-space(.)='Load scenario']/ancestor::form")
            revision = form.find_element(By.NAME, "revision").get_attribute("value")
            form.find_element(By.CSS_SELECTOR, "button[aria-haspopup='listbox']").click()
            def choose(_driver):
                option = visible(By.XPATH, f"//*[@role='option'][normalize-space(.)='{label}']")
                browser.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})", option)
                try:
                    option.click()
                    return True
                except ElementClickInterceptedException:
                    return False
            wait.until(choose)
            press("Load scenario")
            text_appears("Demo scenario loaded.")
            wait.until(lambda d: any(field.get_attribute("value") != revision for field in
                d.find_elements(By.XPATH, "//button[normalize-space(.)='Load scenario']/ancestor::form//input[@name='revision']")))

        def check_totals(admissions, earned, remaining):
            visit("home")
            goal = visible(By.CSS_SELECTOR, "section[aria-label='Monthly earnings goal']")
            assert [e.text for e in goal.find_elements(By.TAG_NAME, "strong")] == ["₹50,000", earned, remaining]
            assert f"{admissions} verified admissions this month" in goal.text
            visible(By.LINK_TEXT, "2 active opportunities").click()
            for role, opportunity in (("Academic Advisor", "AIRA Startup Skool"), ("Defence Career Mentor", "Nidus Academy")):
                card = visible(By.XPATH, f"//article[h2[normalize-space(.)='{role}']]")
                assert opportunity in card.text and "Assignment accepted" in card.text, card.text
            visit("home")
            visible(By.LINK_TEXT, "View earnings").click()
            text_appears("My Earnings")
            for label, value in (("Verified Admissions", str(admissions)), ("Current Earnings", earned), ("To Reach", remaining)):
                assert visible(By.XPATH, f"//dt[normalize-space(.)='{label}']/following-sibling::dd").text == value, label
            return visible(By.CSS_SELECTOR, "button[aria-label^='Change month,']").text

        select_scenario("Monthly earning target achieved")
        first_month = check_totals(5, "₹50,000", "₹0")
        visit("monthly-review")
        text_appears("Monthly target achieved")
        press("Start next month")
        text_appears("Current cycle")
        next_month = check_totals(0, "₹0", "₹50,000")
        assert next_month != first_month
        visible(By.LINK_TEXT, first_month).click()
        wait.until(lambda d: any(e.text == first_month for e in d.find_elements(By.CSS_SELECTOR, "button[aria-label^='Change month,']")))
        assert visible(By.XPATH, "//dt[normalize-space(.)='Current Earnings']/following-sibling::dd").text == "₹50,000"
        assert visible(By.XPATH, "//dt[normalize-space(.)='Verified Admissions']/following-sibling::dd").text == "5"
        select_scenario("New month started")
        assert check_totals(0, "₹0", "₹50,000") == next_month
        print(f"Monthly scenarios passed: {first_month} with five admissions and ₹50,000; {next_month} with zero current earnings, both assignments retained and previous earnings preserved.", flush=True)

    browser.set_window_size(1440, 1000)
    browser.execute_cdp_cmd("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
    browser.get(base + "?demo=rahul")
    browser.add_cookie({"name": "nicejobs-appearance", "value": "light", "path": "/"})
    browser.refresh()
    press("Open participant demo")
    wait.until(lambda d: d.get_cookie("nicejobs_local_demo"))
    if monthly_only:
        check_monthly_scenarios()
        return
    for width in (() if journey_only else (1440, 390, 768)):
        browser.execute_cdp_cmd("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce" if width == 768 else "no-preference"}]})
        browser.set_window_size(width, 1000 if width == 1440 else 850)
        for view in SCREENS:
            visit(view)
            assert browser.execute_script("return document.documentElement.scrollWidth <= innerWidth + 1"), (width, view)
            if width < 900:
                visible(By.CSS_SELECTOR, "nav[aria-label='Quick navigation']")
            if screenshots and (view == "home" or width == 1440 and view in {"journey-map", "earnings-overview", "progress-30"}):
                browser.save_screenshot(str(screenshots / f"{width}-{view}.png"))
        print(f"All {len(SCREENS)} screens passed at {width}px", flush=True)

    browser.set_window_size(1440, 1000)
    browser.execute_cdp_cmd("Emulation.setEmulatedMedia", {"features": [{"name":"prefers-reduced-motion","value":"reduce"}]})
    level_names = ("Welcome to NICEJOBS", "AIRA Startup Skool", "Nidus Academy", "Future Opportunity", "Future Opportunity")

    def expect_level(level):
        # The map also contains these names. Wait for the detail route and its heading.
        expected = {"view": ["level-details"], "level": [f"level-{level}"]}
        wait.until(lambda d: parse_qs(urlparse(d.current_url).query) == expected)
        wait.until(lambda d: any(h.is_displayed() and h.text == level_names[level - 1]
                                 for h in d.find_elements(By.CSS_SELECTOR, "#nicejobs-main h1")))

    visit("journey-map")
    def projected_flags(driver):
        flags = driver.find_elements(By.CSS_SELECTOR, "[aria-label='Choose a milestone'] [data-level] button")
        if len(flags) == 5 and driver.execute_script("""
            return arguments[0].every(button => button.isConnected && button.offsetParent
                && button.parentElement.getBoundingClientRect().width > 0);
        """, flags):
            return flags
        return False

    flags = wait.until(projected_flags)
    # The level must first grow and move into the camera's central field of view.
    # Sample its projected cloth and pole, independent of navigation timing.
    browser.execute_script("""
        const flag = arguments[0].closest('[data-level]');
        const stage = flag.closest('[role=group][data-night]');
        const initialWidth = flag.getBoundingClientRect().width;
        sessionStorage.removeItem('qa-focused-flag');
        const observer = new MutationObserver(() => {
            if (!flag.isConnected || !location.search.includes('view=journey-map')) return;
            const view = stage.getBoundingClientRect(), rect = flag.getBoundingClientRect();
            const x = (rect.x + rect.width / 2 - view.x) / view.width;
            const y = (rect.y + rect.height / 2 - view.y) / view.height;
            if (rect.width > initialWidth * 1.4 && Math.abs(x - .5) < .12 && Math.abs(y - .5) < .15) {
                sessionStorage.setItem('qa-focused-flag', flag.dataset.level);
                observer.disconnect();
            }
        });
        observer.observe(flag, {attributes: true, attributeFilter: ['style']});
    """, flags[2])
    browser.execute_cdp_cmd("Emulation.setEmulatedMedia", {"features": [{"name":"prefers-reduced-motion","value":"no-preference"}]})
    flags[2].send_keys(Keys.ENTER)
    expect_level(3)
    assert browser.execute_script("return sessionStorage.getItem('qa-focused-flag')") == "3", "Level 3 opened before its camera approach"
    browser.execute_cdp_cmd("Emulation.setEmulatedMedia", {"features": [{"name":"prefers-reduced-motion","value":"reduce"}]})

    # Artwork positions measured on the rendered 735 × 414 scene. Selecting the DOM element
    # directly would miss regressions where the pointer target separates from the drawing.
    artwork_points = (
        (1, 105, 339),  # Lower shaft, below the white flag
        (3, 443, 161),  # Woven Level 3 label
        (4, 524, 105),  # Gold finial
        (5, 627, 142),  # Exposed pole below the distant flag
        (2, 259, 294),  # Lower shaft, below the active flag
    )
    for touch in (False, True):
        if touch:
            browser.execute_cdp_cmd("Emulation.setDeviceMetricsOverride", {
                "width": 390, "height": 850, "mobile": True, "deviceScaleFactor": 2
            })
            browser.execute_cdp_cmd("Emulation.setTouchEmulationEnabled", {"enabled": True})
        for level, art_x, art_y in artwork_points:
            visit("journey-map")
            stage = visible(By.CSS_SELECTOR, "[aria-label='Cherry blossom mountain trail overlooking Mount Fuji']")
            visible(By.CSS_SELECTOR, "[aria-label='Choose a milestone']")
            browser.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})", stage)
            wait.until(lambda d: d.execute_script("""
                return [...arguments[0].querySelectorAll('[data-level]')].filter(
                    el => el.style.width && el.getBoundingClientRect().width > 0
                ).length === 5;
            """, stage))
            x, y, hit = browser.execute_script("""
                const rect = arguments[0].getBoundingClientRect();
                const x = rect.left + arguments[1] * rect.width / 735;
                const y = rect.top + arguments[2] * rect.height / 414;
                return [x, y, document.elementFromPoint(x,y)?.closest('[data-level]')?.dataset.level];
            """, stage, art_x, art_y)
            assert hit == str(level), ("touch" if touch else "mouse", level, art_x, art_y, hit)
            if touch:
                browser.execute_cdp_cmd("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
                browser.execute_cdp_cmd("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            else:
                for event in ("mousePressed", "mouseReleased"):
                    browser.execute_cdp_cmd("Input.dispatchMouseEvent", {"type": event, "x": x, "y": y, "button": "left", "clickCount": 1})
            expect_level(level)
        print(f"Rendered cloth, finial and pole taps opened all five levels using {'touch' if touch else 'mouse'}.", flush=True)
    browser.execute_cdp_cmd("Emulation.setTouchEmulationEnabled", {"enabled": False})
    browser.execute_cdp_cmd("Emulation.clearDeviceMetricsOverride", {})

    # Continue from the open AIRA flag through its real mission and task links.
    visible(By.CSS_SELECTOR, "#nicejobs-main a[href$='mission=l2-m07']").click()
    visible(By.CSS_SELECTOR, "#nicejobs-main a[href$='task=l2-m07-t1']").click()
    press("Start task")
    visible(By.CSS_SELECTOR, "#nicejobs-main [data-status='In Progress']")
    note = "Meera requested a PBA overview. I will ask when she would like a call before following up."
    answer = visible(By.CSS_SELECTOR, "textarea[name=answer]")
    revision = answer.find_element(By.XPATH, "ancestor::form//input[@name='revision']").get_attribute("value")
    answer.send_keys(note)
    press("Save draft")
    wait.until(lambda d: d.find_element(By.XPATH, "//textarea[@name='answer']/ancestor::form//input[@name='revision']").get_attribute("value") != revision)
    browser.refresh()
    assert visible(By.CSS_SELECTOR, "textarea[name=answer]").get_attribute("value") == note
    press("Submit activity")
    visible(By.CSS_SELECTOR, "#nicejobs-main [data-status=Completed]")
    browser.refresh()
    visible(By.CSS_SELECTOR, "#nicejobs-main [data-status=Completed]")
    text_appears(note)
    visible(By.CSS_SELECTOR, "#nicejobs-main a[href$='mission=l2-m07']").click()
    visible(By.CSS_SELECTOR, "#nicejobs-main a[href$='task=l2-m07-t1'] [data-status=Completed]")
    print("All five flag destinations, task start, draft persistence and mission completion passed.", flush=True)
    if journey_only:
        return

    visit("mentor")
    visible(By.CSS_SELECTOR, "textarea[name=question]").send_keys("How close am I to my target?")
    press("Send message")
    text_appears("Verified demo entitlement")
    visit("notifications")
    press("Mark read")
    press("Mark unread")
    visit("worker-help&topic=request")
    visible(By.NAME, "subject").send_keys("Rehearsal question")
    visible(By.NAME, "message").send_keys("Please review my demo progress.")
    press("Save demo request")
    text_appears("Rehearsal question")

    visit("worker-profile")
    visible(By.LINK_TEXT, "Edit personal details").click()
    name = visible(By.NAME, "name")
    name.send_keys(Keys.CONTROL, "a")
    name.send_keys("Rahul Test")
    press("Save changes")
    wait.until(lambda d: d.find_element(By.ID, "account-name").text == "Rahul Test")
    visit("home")
    text_appears("Rahul Test")
    print("Flag navigation, guidance, notification updates, support and profile persistence passed.")
    check_monthly_scenarios()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=3100)
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--journey-only", action="store_true", help="Check all flags and persisted task progress in a fresh demo workspace")
    parser.add_argument("--monthly-only", action="store_true", help="Verify scenario switching, earnings and monthly rollover")
    args = parser.parse_args()
    options = webdriver.ChromeOptions()
    options.binary_location = shutil.which("chromium") or "/usr/bin/chromium"
    for option in ("--headless=new", "--disable-background-networking", "--no-first-run", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"):
        options.add_argument(option)
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with webdriver.Chrome(options=options, service=Service(shutil.which("chromedriver") or "/usr/bin/chromedriver")) as driver:
        verify(driver, args.port, args.screenshots, args.journey_only, args.monthly_only)
