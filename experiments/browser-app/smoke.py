"""Verify real browser execution and confirm that project data stays on the device."""
import os
from pathlib import Path
from shutil import which
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get('PINLAB_URL', 'http://127.0.0.1:3081/')
expect.set_options(timeout=30000)

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=which('chromium')) as browser:
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        requests = []
        context.on('request', lambda request: requests.append((request.method, request.url)))
        page = context.new_page()
        page.goto(URL)
        expect(page.locator('.Running')).to_be_visible(timeout=60000)
        expect(page.locator('.stream')).to_contain_text('TMP102: 22.5000 C')
        page.get_by_label('TMP102 value').fill('30')
        page.get_by_label('TMP102 value').press('Enter')
        expect(page.locator('.stream')).to_contain_text('TMP102: 30.0000 C')
        expect(page.get_by_role('button', name='Red LED 100 percent')).to_be_visible()
        page.get_by_role('button', name='Bus trace').click()
        expect(page.locator('.trace')).to_contain_text('0x48 R 1E 00')
        print('HAL temperature, LED and I2C bus trace passed.', flush=True)

        page.get_by_role('button', name='Learn C', exact=True).click()
        editor = page.get_by_label('C source editor')
        editor.click()
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.insert_text('#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Local C works!\\n"); return 0; }')
        expect(editor).to_contain_text('Local C works!')
        page.get_by_role('button', name='Run code', exact=True).click()
        expect(page.locator('.status')).to_have_text('Finished')
        expect(page.locator('.stream')).to_contain_text('Local C works!')
        page.get_by_role('button', name='File options').click()
        with page.expect_download() as downloaded:
            page.get_by_text('Download simulator ELF').click()
        elf = Path(downloaded.value.path()).read_bytes()
        assert elf[:4] == b'\x7fELF' and int.from_bytes(elf[18:20], 'little') == 40
        print('Edited C compiled, ran and downloaded a real ARM ELF.', flush=True)

        editor.click()
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.insert_text('int main(void) { invalid syntax; }')
        page.get_by_role('button', name='Run code', exact=True).click()
        expect(page.locator('.status')).to_have_text('Error')
        expect(page.locator('.stream')).to_contain_text('error:')
        print('Full compiler diagnostic displayed.', flush=True)

        editor.click()
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.insert_text('int main(void) { *(volatile unsigned *)0x60000000 = 1; return 0; }')
        page.get_by_role('button', name='Run code', exact=True).click()
        expect(page.locator('.status')).to_have_text('Error')
        editor.click()
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.insert_text('#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Recovered!\\n"); return 0; }')
        page.get_by_role('button', name='Run code', exact=True).click()
        expect(page.locator('.status')).to_have_text('Finished')
        expect(page.locator('.stream')).to_contain_text('Recovered!')
        print('Invalid memory access reports an error and a new run recovers.', flush=True)

        page.get_by_role('button', name='Cube tools', exact=True).first.click()
        with page.expect_download() as downloaded:
            page.get_by_title('Download sample project').click()
        with ZipFile(downloaded.value.path()) as archive:
            assert 'BluePill/Core/Src/main.c' in archive.namelist()
            assert archive.testzip() is None
        print('Cube sample archive downloaded.', flush=True)

        assert requests, 'No browser requests captured'
        assert all(method == 'GET' and url.startswith(URL.split('?')[0]) and '/api/' not in url
                   for method, url in requests), requests
        print(f'{len(requests)} same-origin static requests; zero API requests or uploads.', flush=True)
