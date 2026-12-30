"""End-to-end check of the built kit. Run against a private, live server."""
import os
from zipfile import ZipFile
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("PINLAB_URL", "http://127.0.0.1:3000/")
SHOTS = os.environ.get("PINLAB_SHOTS")
errors = []


def screenshot(name):
    if SHOTS:
        page.wait_for_timeout(230)
        page.screenshot(path=Path(SHOTS) / (name + ".png"))


def click(text):
    page.get_by_role("button", name=text, exact=True).click()


def project(name):
    page.locator(".projectBtn").click()
    page.locator(".projects button").filter(has_text=name).click()


def add(name):
    click("Add sensor")
    page.locator("dialog .items button").filter(has_text=name).click()


def level(value):
    page.get_by_role("slider").first.fill(str(value))


def led(percent):
    expect(page.locator(".svgAction").last).to_have_attribute("aria-label", f"Red LED {percent} percent")


def check_hal():
    expect(page.locator(".Running")).to_be_visible(timeout=20000)
    expect(page.locator(".stream")).to_contain_text("TMP102: 22.5000 C")
    led(0)
    screenshot("hal-home")
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("0x48 R 16 80")
    temp = page.get_by_label("TMP102 value")
    temp.fill("29.9375")
    temp.press("Enter")
    expect(page.locator(".trace")).to_contain_text("0x48 R 1D F0")
    led(0)
    temp.fill("30")
    temp.press("Enter")
    led(100)
    expect(page.locator(".trace")).to_contain_text("0x48 R 1E 00")
    screenshot("trace")
    for width in (320,375,390,800,1024,1180,1440):
        page.set_viewport_size(dict(width=width,height=840))
        if width == 320:
            click("Code & monitor")
        for selector in (".monitorBar",".fileBar","header",".inputs"):
            assert page.locator(selector).evaluate("e => e.scrollWidth <= e.clientWidth+1"), (selector,width)
        if width == 390:
            screenshot("mobile-trace")
    click("Serial monitor")
    click("HAL drivers")
    page.locator(".driverFiles button").filter(has_text="stm32f1xx_hal_i2c.h").click()
    expect(page.locator(".cm-content")).to_contain_text("stm32f1xx_hal_i2c.h")
    page.locator(".fileTab").first.click()
    with page.expect_download() as archive:
        click("Export project")
    with ZipFile(archive.value.path()) as z:
        assert z.testzip() is None
        assert 'HAL_I2C_Mem_Read' in z.read('BluePill/Core/Src/main.c').decode()
        assert 'BluePill/Makefile' in z.namelist()
    click("Add sensor")
    expect(page.locator("dialog .items button").filter(has_text="HC-SR04")).to_be_disabled()
    click("Close")
    page.locator(".spec.tmp102").click()
    expect(page.locator("dialog")).to_contain_text("0x1E00")
    click("Disconnect sensor")
    expect(page.locator(".stream")).to_contain_text("read failed")
    add("TMP102")
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("NACK")
    page.get_by_title("Lessons", exact=True).click()
    screenshot("hal-lessons")
    page.locator("dialog .items button").filter(has_text="MCP3008").click()
    click("Open lesson in simulator")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("CH0: 512")
    led(100)
    code = page.get_by_label("MCP3008 value")
    code.fill("511")
    code.press("Enter")
    led(0)
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("TX 01 80 00 RX 00 01 FF")
    screenshot("spi")
    project("Transmit with DMA")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("USART1 via DMA")
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("CH4 USART1 TX")
    screenshot("uart-dma")
    project("Capture ADC")
    click("Run")
    level(65)
    expect(page.locator(".stream")).to_contain_text("ADC1: 2662")
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("CH1 ADC1 RX")
    project("Read temperature with I²C DMA")
    level(-0.0625)
    click("Run")
    expect(page.locator(".stream")).to_contain_text("I2C DMA: -0.0625 C")
    click("Bus trace")
    expect(page.locator(".trace")).to_contain_text("CH7 I2C1 RX")
    expect(page.locator(".trace")).to_contain_text("0x48 R FF F0")
    project("Exchange bytes with SPI DMA")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("SPI DMA: 512")
    click("Bus trace")
    for fragment in ("CH2 SPI1 RX", "CH3 SPI1 TX", "TX 01 80 00 RX 00 02 00"):
        expect(page.locator(".trace")).to_contain_text(fragment)
    screenshot("spi-dma")
    project("My HAL project")
    expect(page.locator(".cm-content")).to_contain_text("HAL_Init")
    click("Run")
    expect(page.locator(".Running")).to_be_visible()
    page.set_viewport_size(dict(width=1366,height=850))


def check():
    page.goto(URL)
    check_hal()
    project("Automatic night light")
    expect(page.locator(".Running")).to_be_visible(timeout=15000)
    led(100)
    expect(page.locator(".stream")).to_contain_text("00:00.500")
    screenshot("home")
    level(40)
    led(0)
    expect(page.locator(".stream")).to_contain_text("LED: OFF")
    level(39)
    led(100)
    click("Pause")
    click("Plotter")
    expect(page.locator(".scope")).to_be_visible()
    click("Resume")
    click("Serial monitor")
    click("Lesson guide")
    screenshot("guide")
    page.locator(".choice").nth(2).click()
    expect(page.locator(".choice.right")).to_be_visible()
    click("Close")
    click("Wiring")
    page.locator("dialog button").filter(has_text="Red LED").click()
    expect(page.locator("dialog h2")).to_have_text("PB0")
    click("Close")
    click("PA0")
    expect(page.locator("dialog h2")).to_have_text("PA0")
    click("Close")
    page.get_by_title("Zoom in").click()
    expect(page.locator(".percent")).to_have_text("125%")
    page.get_by_title("Fit circuit").click()
    page.get_by_title("Lessons", exact=True).click()
    screenshot("lessons")
    page.locator("dialog .items button").filter(has_text="Send serial").click()
    click("Open lesson in simulator")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("Send 1")
    serial = page.get_by_label("Serial input")
    for value, expected in (("1", 100), ("0", 0)):
        serial.fill(value)
        serial.press("Enter")
        led(expected)
    project("Read a button")
    click("Run")
    expect(page.locator(".Running")).to_be_visible()
    page.locator(".hold").hover()
    page.mouse.down()
    led(100)
    page.mouse.up()
    led(0)
    project("Build a parking sensor")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("80")
    screenshot("parking")
    level(12)
    expect(page.locator(".stream")).to_contain_text("12")
    project("Write a Thumb instruction")
    gutter = page.locator(".cm-lineNumbers .cm-gutterElement").filter(has_text="10")
    gutter.click()
    expect(page.locator(".breakDot")).to_be_visible()
    click("Run")
    expect(page.locator(".status")).to_have_text("Breakpoint")
    expect(page.locator(".disasm")).to_contain_text("lsrs")
    click("HEX")
    expect(page.locator(".grid0>div").first).to_have_text("R02048")
    screenshot("regs")
    page.get_by_title("Step one ARM instruction").click()
    expect(page.locator(".grid0>div").first).to_have_text("R08")
    gutter.click()
    click("Resume")
    click("Serial monitor")
    expect(page.locator(".stream")).to_contain_text("Level: 8")
    project("smart porch")
    add("PIR sensor")
    click("Run")
    page.get_by_role("switch", name="No motion").click()
    led(100)
    level(60)
    led(0)
    screenshot("porch")
    add("TMP36")
    add("Push button")
    add("HC-SR04")
    screenshot("multi")
    page.locator(".spec.temp").click()
    expect(page.locator("dialog")).to_contain_text("PA3")
    click("Disconnect sensor")
    expect(page.locator(".spec.temp")).to_have_count(0)
    project("My project")
    source = page.locator(".cm-content")
    source.click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text("int main(void) { error; }")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("error:")
    expect(page.locator(".errorLine")).to_be_visible()
    source.click()
    page.keyboard.press("ControlOrMeta+a")
    program = '#include "lab.h"\nint main(void) {serialBegin(9600);serialPrint("Testing");return 0;}'
    page.keyboard.insert_text(program)
    page.keyboard.press("ControlOrMeta+Enter")
    expect(page.locator(".stream")).to_contain_text("Testing")
    expect(page.locator(".status")).to_have_text("Finished")
    click("File options")
    with page.expect_download() as download:
        page.get_by_text("Download simulator ELF").click()
    assert download.value.path().read_bytes()[:4] == b"\x7fELF"
    page.reload()
    expect(page.locator(".cm-content")).to_contain_text("Testing")
    page.set_viewport_size({"width":390, "height":844})
    project("Automatic night light")
    level(81)
    led(0)
    click("Code & monitor")
    expect(page.locator(".stream")).to_contain_text("81%")
    screenshot("mobile-code")
    click("Simulator")
    screenshot("mobile-home")
    assert page.evaluate("document.body.scrollWidth <= window.innerWidth")
    assert not errors, errors


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=which('chromium')) as browser:
        page = browser.new_page(viewport={"width":1366,"height":850})
        page.set_default_timeout(6000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            check()
        except Exception:
            screenshot("failure")
            print(errors)
            raise
        print("Browser simulation, debugging, lessons, editing, export and mobile passed.")
