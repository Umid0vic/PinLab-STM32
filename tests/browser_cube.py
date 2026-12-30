"""End-to-end Cube project, firmware import, saving and flash-kit download."""
import hashlib
import os
from pathlib import Path
from shutil import which
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("PINLAB_URL", "http://127.0.0.1:3000/")
SHOTS = os.environ.get("PINLAB_SHOTS")


def click(name):
    page.get_by_role("button", name=name, exact=True).first.click()


def snap(name):
    if SHOTS:
        page.wait_for_timeout(240)
        page.screenshot(path=Path(SHOTS) / (name + ".png"))


def fetch(action):
    with page.expect_download() as download:
        action()
    return download.value.path()


def flash_kit():
    click("Cube tools")
    click("Flash")
    expect(page.locator(".cubeDigest")).to_contain_text("bytes")
    snap("flash")
    with ZipFile(fetch(lambda: click("Download flash kit"))) as kit:
        data = kit.read("BluePill/bluepill.bin")
        sha = hashlib.sha256(data).hexdigest()
        assert sha == kit.read("BluePill/bluepill.sha256").decode().strip()
        assert "BluePill/flash_bluepill.py" in kit.namelist()
        expect(page.locator(".cubeDigest")).to_contain_text(sha)
        text = kit.read("BluePill/bluepill.hex")
    click("Close")
    return data, text


def upload(name, data):
    page.locator("dialog input[type=file]").set_input_files({
        "name": name, "mimeType": "application/octet-stream", "buffer": data
    })


def run():
    page.goto(URL)
    expect(page.locator(".Running")).to_be_visible(timeout=30000)
    click("Cube tools")
    snap("cube")
    sample = fetch(lambda: page.get_by_title('Download sample project').click())
    with ZipFile(sample) as z:
        ioc = z.read("BluePill/reference/BluePill.ioc")
        original = z.read("BluePill/Core/Inc/main.h")
        project = z.read("BluePill/.project")
    upload("pins.ioc", ioc)
    expect(page.locator(".cubeReport")).to_contain_text("GPIO_Output")
    expect(page.locator(".cubeReport")).to_contain_text("PA9")
    snap("ioc")
    upload("corrupt.bin", b"no vector")
    expect(page.get_by_role("alert")).to_contain_text("stack")
    upload("demo.zip", sample.read_bytes())
    expect(page.locator(".cubeReport")).to_contain_text("Core/Src/main.c")
    snap("cube-report")
    click("Open project")
    click("Run")
    expect(page.locator(".stream")).to_contain_text("LED OFF")
    click("Project files")
    snap("files")
    page.locator(".cubeFiles button").filter(has_text="Core/Inc/main.h").click()
    source = page.locator(".cm-content")
    expect(source).to_contain_text("BLINK_PERIOD_MS")
    changed = original.decode().replace("500U", "100U")
    assert changed != original.decode()
    source.click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text(changed)
    click("Run")
    expect(page.locator(".stream")).to_contain_text("LED OFF")
    snap("edited")
    exported = fetch(lambda: click("Export project"))
    with ZipFile(exported) as z:
        assert z.read("BluePill/.project") == project
        assert z.read("BluePill/reference/BluePill.ioc") == ioc
        assert z.read("BluePill/Core/Inc/main.h") == changed.encode()
    click("File options")
    elf = fetch(lambda: page.get_by_text("Download simulator ELF").click()).read_bytes()
    image, hex_file = flash_kit()
    page.reload()
    click("Project files")
    page.locator(".cubeFiles button").filter(has_text="Core/Inc/main.h").click()
    expect(source).to_contain_text("100U")
    for suffix, data in [("bin", image), ("hex", hex_file), ("elf", elf)]:
        click("Cube tools")
        upload("demo." + suffix, data)
        click("Open firmware")
        expect(page.locator(".firmwareInfo")).to_contain_text("0x08000000")
        click("Run")
        expect(page.locator(".stream")).to_contain_text("LED OFF")
        snap("firmware")
        assert flash_kit()[0] == image
    click("Cube tools")
    page.locator(".cubeEntry button").filter(has_text="BluePill").first.click()
    click("Project files")
    page.locator(".cubeFiles button").filter(has_text="project.ioc").click()
    expect(page.locator(".cm-content")).to_contain_text("File.Version")
    page.set_viewport_size(dict(width=375,height=800))
    click("Code & monitor")
    click("Project files")
    snap("files-mobile")
    page.locator(".cubeFiles button").filter(has_text="Core/Src/usart.c").click()
    expect(page.locator(".cm-content")).to_contain_text("UART_HandleTypeDef")
    for selector in ("header", ".fileBar", ".monitorBar"):
        assert page.locator(selector).evaluate("e => e.scrollWidth <= e.clientWidth+1"), selector
    click("Cube tools")
    snap("cube-mobile")
    click("Try a sample project")
    expect(page.locator(".cubeReport")).to_contain_text("BluePill")
    click("Close")
    assert not errors, errors


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=which('chromium')) as browser:
        errors = []
        page = browser.new_page(viewport={"width":1366,"height":850})
        page.set_default_timeout(10000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            run()
            print("Cube import, editing, export, persistence, IOC, ELF, BIN, HEX, flash kit and mobile passed.")
        except Exception:
            snap("cube-error")
            print(errors)
            raise
