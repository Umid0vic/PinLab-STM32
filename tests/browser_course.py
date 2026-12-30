"""Run the C basics course in Chromium against a live PinLab server."""
import os
from pathlib import Path
from shutil import which

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("PINLAB_URL", "http://127.0.0.1:3000/")
SHOTS = os.environ.get("PINLAB_SHOTS")
HELLO = r'''#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Hello, C!\n");
    return 0;
}
'''


def capture(page, name):
    if SHOTS:
        page.screenshot(path=Path(SHOTS) / f"course-{name}.png", animations="disabled")


def click(page, name):
    page.get_by_role("button", name=name, exact=True).click()


def tab(page, name):
    page.locator(".coachTabs button").filter(has_text=name).click()


def edit(page, source):
    page.get_by_label("C source editor").click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text(source)


def fits(page):
    # Detect clipped controls and sideways scrolling, including hidden panels
    # once they have been revealed through the normal mobile navigation.
    widths = page.locator("body, header, footer, .coachTabs, .coachScroll, .mobileNav, "
                          ".monitorBar, .fileBar, .coachHead").evaluate_all(
        """items => items.filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
        .map(e => [e.className || e.tagName, e.scrollWidth, e.clientWidth])"""
    )
    assert not widths, (page.viewport_size, widths)


def start(page):
    page.goto(URL)
    click(page, "Learn C")
    expect(page.locator(".coach h2")).to_have_text("Hello, STM32!")
    expect(page.locator(".coachOutput")).to_have_text("Hello, STM32!")
    fits(page)


def first_lesson(page):
    start(page)
    capture(page, "start")
    line = page.locator(".explainLines button").filter(has_text="serialPrint(")
    line.click()
    expect(line).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".cm-line.pausedLine")).to_have_text(r'serialPrint("Hello, STM32!\n");')
    capture(page, "highlight")
    line.click()
    expect(page.locator(".pausedLine")).to_have_count(0)
    click(page, "Run code")
    expect(page.locator(".status")).to_have_text("Finished")
    expect(page.locator(".message > span")).to_have_text("Hello, STM32!")
    capture(page, "learn")
    click(page, "Try the challenge")
    expect(page.locator(".coachOutput")).to_have_text("Hello, C!")
    click(page, "Check my code")
    warning = page.locator(".coachNote.warn")
    expect(warning).to_contain_text("Check output line 1")
    expect(warning).to_contain_text('Expected "Hello, C!"')
    expect(warning).to_contain_text('Received "Hello, STM32!"')
    capture(page, "mismatch")

    hint = page.get_by_text("Show hint", exact=True)
    hint.click()
    expect(page.locator(".coachHelp p")).to_contain_text("replace only STM32")
    solution = page.get_by_text("Compare with a solution", exact=True)
    solution.click()
    expect(page.locator(".coachHelp pre")).to_have_text(HELLO)
    expect(page.locator(".cm-content")).to_contain_text("Hello, STM32!")
    capture(page, "solution")
    solution.click()
    hint.click()

    edit(page, HELLO.replace('");', '")'))
    click(page, "Check my code")
    expect(page.locator(".errorLine")).to_contain_text("serialPrint")
    expect(warning).to_contain_text("semicolon")
    capture(page, "syntax")
    edit(page, HELLO.replace(r"\n", ""))
    click(page, "Check my code")
    expect(warning).to_contain_text("final newline")
    edit(page, HELLO)
    click(page, "Check my code")
    expect(page.locator(".coachNote.pass")).to_contain_text("Output matches!")
    expect(page.locator(".message > span")).to_have_text("Hello, C!")
    capture(page, "practice")
    click(page, "Take the quiz")
    click(page, "In place of 115200")
    expect(page.locator(".coach [role=status]")).to_contain_text("Try again")
    expect(page.locator(".coachNote.pass")).to_have_count(0)
    click(page, "Between the double quotes")
    expect(page.locator(".coachNote.pass")).to_contain_text("Lesson complete.")
    capture(page, "complete")

    page.reload()
    expect(page.locator(".cm-content")).to_contain_text("Hello, C!")
    tab(page, "Quiz")
    expect(page.locator(".coachNote.pass")).to_contain_text("Lesson complete.")
    page.locator(".coachHead button").first.click()
    expect(page.locator(".progressLabel")).to_have_text("1 of 26 complete")
    expect(page.locator("dialog .items .done")).to_have_count(1)
    capture(page, "progress")
    click(page, "Close")
    click(page, "Next · Print two lines")
    expect(page.locator(".coach h2")).to_have_text("Print two lines")
    click(page, "Run code")
    expect(page.locator(".message > span")).to_have_text(["Power on", "Ready"])
    capture(page, "second")


def review_and_debug(page):
    page.locator(".coachHead button").first.click()
    click(page, "Flashcards")
    remaining = page.locator(".deck .eyebrow")
    expect(remaining).to_contain_text("26 remaining")
    expect(page.locator(".deck small")).to_contain_text("C1 · Hello, STM32!")
    click(page, "Reveal answer")
    expect(page.locator(".deck")).to_contain_text("USART1")
    capture(page, "flashcards")
    click(page, "Review again")
    expect(remaining).to_contain_text("26 remaining")
    expect(page.locator(".deck small")).to_contain_text("C2 · Print two lines")
    click(page, "Reveal answer")
    click(page, "Got it")
    expect(remaining).to_contain_text("25 remaining")
    expect(page.locator(".deck small")).to_contain_text("C3 ·")
    page.locator(".backDeck").click()
    expect(page.locator(".progressLabel")).to_have_text("1 of 26 complete")
    search = page.get_by_label("Search lessons")
    search.fill("unknown_function()")
    items = page.locator("dialog .items button")
    expect(items).to_have_count(0)
    expect(page.locator("dialog")).to_contain_text("No match")
    search.fill("report(23)")
    expect(items).to_have_count(1)
    expect(items).to_contain_text("Remember the last reading")
    capture(page, "search")
    items.click()

    # Keep a unique edit in Practice while fixing the separate Debug program.
    tab(page, "Practice")
    editor = page.locator(".cm-content")
    edit(page, editor.inner_text().replace("report(23)", "report(27)"))
    tab(page, "Debug")
    expect(editor).to_contain_text("static int samples")
    expect(editor).not_to_contain_text("report(27)")
    click(page, "Check fix")
    expect(page.locator(".coachNote.warn")).to_contain_text('Received "0"')
    capture(page, "debug")
    edit(page, editor.inner_text().replace("    int samples = 0;\n", ""))
    click(page, "Check fix")
    expect(page.locator(".coachNote.pass")).to_contain_text("Output matches!")
    expect(page.locator(".message > span")).to_have_text("3")
    capture(page, "fixed")
    tab(page, "Practice")
    expect(editor).to_contain_text("report(27)")
    page.reload()
    expect(editor).to_contain_text("report(27)")
    tab(page, "Debug")
    click(page, "Check fix")
    expect(page.locator(".coachNote.pass")).to_contain_text("Output matches!")
    tab(page, "Quiz")
    expect(page.get_by_role("button", name="Finish the coding challenge")).to_be_visible()


def pointer_trace(page):
    page.locator(".coachHead button").first.click()
    expect(page.locator(".progressLabel")).to_have_text("1 of 26 complete")
    page.get_by_label("Search lessons").fill("ADD_ONE")
    page.locator("dialog .items button").filter(has_text="Change a value through its address").click()
    trace = page.locator(".memoryTrace")
    values = trace.locator(".traceCell strong")
    expect(page.locator(".recall a")).to_have_attribute(
        "href", "https://umid0vic.github.io/c-lang/pointers.html")
    page.locator(".recall summary").click()
    expect(page.locator(".recall details p")).to_contain_text("address")
    expect(trace.locator(".traceRestart")).to_be_disabled()
    expect(trace.locator(".traceBack")).to_be_disabled()
    for i, (pointer, value) in enumerate([
        ("—", "7"), ("—", "7"), ("0x20000020", "7"), ("0x20000020", "7"),
        ("0x20000020", "8"), ("—", "8"),
    ], start=1):
        if i > 1:
            trace.locator(".traceNext").click()
        expect(trace).to_have_attribute("data-step", str(i))
        expect(values).to_have_text([pointer, value])
    expect(trace.locator(".traceNext")).to_be_disabled()
    expect(trace.locator(".traceOutput")).to_contain_text("8")
    trace.locator(".traceBack").click()
    expect(trace).to_have_attribute("data-step", "5")
    expect(trace.locator(".traceCode")).to_contain_text("*p = *p + 1")
    trace.scroll_into_view_if_needed()
    capture(page, "pointer")
    trace.locator(".traceRestart").click()
    expect(values).to_have_text(["—", "7"])
    click(page, "Run code")
    expect(page.locator(".message > span")).to_have_text("8")


def sensor_lesson(page):
    page.locator(".coachHead button").first.click()
    page.locator("dialog .items button").filter(has_text="Drive the red LED").click()
    expect(page.locator(".coach h2")).to_have_text("Drive the red LED")
    click(page, "Circuit")
    slider = page.get_by_role("slider", name="Light level")
    expect(slider).to_have_value("32")
    click(page, "Run")
    expect(page.locator(".message > span")).to_have_text("Lamp on")
    expect(page.get_by_label("Red LED 100 percent")).to_be_visible()
    slider.fill("50")
    click(page, "Run")
    expect(page.locator(".message > span")).to_have_text("Lamp off")
    expect(page.get_by_label("Red LED 0 percent")).to_be_visible()
    capture(page, "sensor")
    click(page, "Back to C lesson")
    tab(page, "Practice")
    # At 50% the starter prints the target accidentally. A check must restore 32%.
    click(page, "Check my code")
    expect(page.locator(".coachNote.warn")).to_contain_text('Received "Lamp on"')
    code = page.locator(".cm-content").inner_text()
    edit(page, code.replace("light < 2048", "light >= 2048"))
    click(page, "Check my code")
    expect(page.locator(".coachNote.pass")).to_contain_text("Output matches!")
    click(page, "Circuit")
    expect(slider).to_have_value("32")
    expect(page.get_by_label("Red LED 0 percent")).to_be_visible()


def register_lesson(page):
    click(page, "Back to C lesson")
    page.locator(".coachHead button").first.click()
    page.locator("dialog .items button").filter(has_text="Trace a C call on ARM").click()
    expect(page.locator(".coach h2")).to_have_text("Trace a C call on ARM")
    gutter = page.locator(".cm-lineNumbers").get_by_text("9", exact=True)
    gutter.click()
    expect(page.locator(".breakDot")).to_be_visible()
    click(page, "Run")
    expect(page.locator(".status")).to_have_text("Breakpoint")
    click(page, "HEX")
    opcode = page.locator(".disasm strong")
    pc = page.locator(".disasm code")
    step = page.get_by_title("Step one ARM instruction")
    regs = page.locator(".grid0>div")
    expect(opcode).to_contain_text("bl #")
    expect(regs.nth(0)).to_have_text("R042")
    expect(regs.nth(1)).to_have_text("R17")
    capture(page, "registers")
    for instruction in ("subs r0, r0, r1", "bx lr"):
        for _ in range(16):
            if opcode.inner_text() == instruction:
                break
            previous = pc.inner_text()
            step.click()
            expect(pc).not_to_have_text(previous)
        expect(opcode).to_have_text(instruction)
        previous = pc.inner_text()
        step.click()
        expect(pc).not_to_have_text(previous)
        expect(regs.nth(0)).to_have_text("R035")
    expect(page.locator(".cm-line.pausedLine")).to_contain_text("corrected(42, 7)")
    gutter.click()
    click(page, "Resume")
    click(page, "Serial monitor")
    expect(page.locator(".message > span")).to_have_text("35")


def mobile_lesson(page):
    start(page)
    for width in (320, 375, 780, 800, 1024, 390):
        page.set_viewport_size({"width": width, "height": 844})
        fits(page)
    capture(page, "mobile-lesson")
    click(page, "Run code")
    expect(page.locator(".message > span")).to_have_text("Hello, STM32!")
    fits(page)
    edit(page, HELLO)
    capture(page, "mobile-code")
    page.locator(".mobileNav button").filter(has_text="C lesson").click()
    tab(page, "Practice")
    click(page, "Check my code")
    expect(page.locator(".coachNote.pass")).to_contain_text("Output matches!")
    fits(page)
    capture(page, "mobile-practice")
    click(page, "Take the quiz")
    click(page, "Between the double quotes")
    expect(page.locator(".coachNote.pass")).to_contain_text("Lesson complete.")
    fits(page)
    capture(page, "mobile-quiz")


def run():
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=which("chromium")) as browser:
            for mobile in (False, True):
                size = {"width": 390, "height": 844} if mobile else {"width": 1366, "height": 850}
                page = browser.new_page(viewport=size, is_mobile=mobile, has_touch=mobile)
                page.set_default_timeout(10000)
                errors = []
                page.on("pageerror", lambda exc: errors.append(str(exc)))
                try:
                    if mobile:
                        mobile_lesson(page)
                    else:
                        first_lesson(page)
                        review_and_debug(page)
                        pointer_trace(page)
                        sensor_lesson(page)
                        register_lesson(page)
                    assert not errors, errors
                except Exception:
                    capture(page, "failure")
                    print("Browser errors", errors)
                    raise
                finally:
                    page.close()
    print("C course, search, flashcards, debug, pointer trace, ARM steps, LED and mobile passed.")


if __name__ == "__main__":
    run()
