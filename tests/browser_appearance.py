"""Appearance, text size, cross-tab persistence and responsive workbench regression checks."""
import os
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright, expect


URL = os.environ.get("PINLAB_URL", "http://127.0.0.1:3000/")
SHOTS = os.environ.get("PINLAB_SHOTS")


def capture(page, name):
    if SHOTS:
        page.wait_for_timeout(200)
        page.screenshot(path=Path(SHOTS) / (name + ".png"))


def click(page, name):
    page.get_by_role("button", name=name, exact=True).first.click()


def theme(page, name):
    expect(page.locator("html")).to_have_attribute("data-theme", name)


def size(page):
    return page.locator(".cm-scroller").evaluate("e => parseFloat(getComputedStyle(e).fontSize)")


def fits(page):
    errors = page.locator(
        "body, main, header, .runControls, .mobileNav, .themePop, .canvasTop, .inputs, "
        ".fileBar, .monitorBar, footer, .coachTabs, .drawerBody, .paths, .sensorControl"
    ).evaluate_all("""elements => elements.filter(e => e.clientWidth > 0 &&
          (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1))
          .map(e => [e.className || e.tagName, e.scrollWidth, e.clientWidth])""")
    assert not errors, (page.viewport_size, errors)
    for selector in (".mobileNav button", ".runControls button", ".nav", ".canvas .compact"):
        hidden = page.locator(selector).evaluate_all("""elements => elements.filter(e => {
            const b = e.getBoundingClientRect()
            return b.width && !e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
        }).map(e=>e.title || e.innerText)""")
        assert not hidden, (page.viewport_size, hidden)


def appearance(context):
    page = context.new_page()
    page.goto(URL + "?lesson=c-hello")
    page.locator(".cm-content").wait_for()
    page.evaluate("document.fonts.ready")
    theme(page, "light")
    original_size = size(page)
    page.emulate_media(color_scheme="dark")
    theme(page, "dark")
    editor = page.locator(".cm-content")
    editor.click()
    page.keyboard.press("Control+End")
    page.keyboard.insert_text("// Saved text")
    page.locator(".cm-lineNumbers .cm-gutterElement").filter(has_text="5").first.click()
    click(page, "Appearance")
    click(page, "Light")
    theme(page, "light")
    click(page, "Increase editor text size")
    assert abs(size(page) - original_size - 1) < 0.1
    expect(editor).to_contain_text("// Saved text")
    expect(page.locator(".breakDot")).to_be_visible()
    capture(page, "appearance")
    page.keyboard.press("Escape")
    expect(page.locator(".themeBtn")).to_be_focused()
    page.reload()
    page.locator(".cm-content").wait_for()
    theme(page, "light")
    assert abs(size(page) - original_size - 1) < 0.1
    other = context.new_page()
    other.goto(URL + "?lesson=c-pointer")
    other.locator(".coach").wait_for()
    click(other, "Appearance")
    click(other, "Dark")
    theme(other, "dark")
    theme(page, "dark")
    click(other, "Reset editor text size")
    other.keyboard.press("Escape")
    capture(other, "dark-lesson")
    other.close()
    assert abs(size(page) - original_size) < 0.1
    click(page, "Appearance")
    click(page, "System")
    page.emulate_media(color_scheme="light")
    theme(page, "light")
    page.close()


def workbench(context):
    page = context.new_page()
    page.goto(URL + "?lesson=hal-i2c")
    expect(page.locator(".Running")).to_be_visible(timeout=30000)
    expect(page.locator(".stream")).to_contain_text("TMP102")
    page.locator("input[type=range]").first.fill("31")
    expect(page.locator(".svgAction").last).to_have_attribute("aria-label", "Red LED 100 percent")
    capture(page, "illustrated-light")
    click(page, "Appearance")
    click(page, "Dark")
    page.keyboard.press("Escape")
    expect(page.locator(".Running")).to_be_visible()
    expect(page.locator(".svgAction").last).to_have_attribute("aria-label", "Red LED 100 percent")
    click(page, "Bus trace")
    expect(page.locator(".monitor .trace")).to_contain_text("0x48")
    capture(page, "illustrated-dark")
    for w, h in [(320, 568), (360, 720), (390, 844), (510, 760), (550, 690),
                 (640, 360), (768, 1024), (780, 750), (781, 720), (844, 390),
                 (920, 660), (1024, 768), (1110, 680), (1280, 720), (1920, 1080)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(120)
        if w <= 780:
            click(page, "Simulator")
            fits(page)
            if w == 390:
                capture(page, "illustrated-phone")
            click(page, "Code & monitor")
        fits(page)
        if w in (320, 390, 640, 781):
            click(page, "Appearance")
            menu = page.locator(".themePop")
            assert menu.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
            click(page, "Light")
            page.keyboard.press("Escape")
            theme(page, "light")
            click(page, "Appearance")
            click(page, "Dark")
            page.keyboard.press("Escape")
        if w in (320, 390, 844):
            capture(page, "layout-" + str(w))
    # A split pane can be narrower than the viewport.
    page.set_viewport_size({"width": 900, "height": 700})
    bar = page.locator(".vDivider").bounding_box()
    page.mouse.move(bar["x"]+3, bar["y"]+70)
    page.mouse.down()
    for x in (100, 800):
        page.mouse.move(x, 200, steps=4)
        fits(page)
    page.mouse.up()
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=which("chromium")) as browser:
            context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
            errors = []
            context.on("weberror", lambda error: errors.append(str(error.error)))
            appearance(context)
            workbench(context)
            assert not errors, errors
            print("Live appearance, editor text size, saved choices, split panes and 15 viewports passed.")
