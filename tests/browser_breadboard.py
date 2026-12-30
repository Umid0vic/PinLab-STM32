"""Build circuits through the UI and check live firmware responses on a local PinLab server."""
import json
import os
import re
from shutil import which

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get('PINLAB_URL', 'http://127.0.0.1:3000/')


def center(loc):
    box = loc.bounding_box()
    return box['x'] + box['width']/2, box['y'] + box['height']/2


def button(p, name):
    return p.get_by_role('button', name=name, exact=True).first


def socket(p, name):
    return p.locator(f'[data-hole="{name}"]')


def item(p, name):
    return p.locator(f'[data-item="{name}"]')


def drag(p, loc, to):
    p.mouse.move(*center(loc))
    p.mouse.down()
    p.mouse.move(*center(to), steps=7)
    p.mouse.up()


def lit(p, ref, expected=True):
    expect(item(p, ref)).to_have_attribute('data-brightness', re.compile('^[1-9]') if expected else '0')


def bench(p):
    p.goto(URL+'?lesson=breadboard')
    l = p.locator
    expect(l('.bbTray')).to_be_visible()
    click = lambda name: button(p, name).click()
    drag(p, l('[data-tool=resistor]'), socket(p, 'C7'))
    expect(l('.bbStatus')).to_contain_text('C7 → C11')
    click('Back to parts')
    click('LED')
    socket(p, 'E11').click()
    click('Back to parts')
    drag(p, socket(p, '3V3'), socket(p, 'A7'))
    socket(p, 'GND').click()
    socket(p, 'A13').click()
    lit(p, 'D1')
    expect(l('.bbCount')).to_contain_text('4 parts')
    click('Voltage probe')
    socket(p, 'B11').click()
    socket(p, 'B13').click()
    expect(l('.bbStatus')).to_contain_text(re.compile(r'B11 − B13 · [12]\.\d+ V'))
    click('Voltage probe')
    item(p, 'R1').click()
    old = int(item(p, 'D1').get_attribute('data-brightness'))
    p.get_by_label('Resistor presets').select_option('1000')
    assert 0 < int(item(p, 'D1').get_attribute('data-brightness')) < old
    drag(p, item(p, 'R1'), socket(p, 'G9'))
    expect(l('.bbStatus')).to_contain_text('G7 → G11')
    lit(p, 'D1', False)
    click('Undo')
    lit(p, 'D1')
    item(p, 'D1').click()
    click('Swap leads')
    lit(p, 'D1', False)
    click('Undo')
    lit(p, 'D1')
    lug = l('[data-lug=A13]')
    lug.click()
    drag(p, lug, socket(p, 'A15'))
    lit(p, 'D1', False)
    p.reload()
    lit(p, 'D1', False)
    lug = l('[data-lug=A15]')
    lug.click()
    drag(p, lug, socket(p, 'A13'))
    lit(p, 'D1')
    click('Back to parts')
    click('Circuit tools')
    with p.expect_download() as save:
        click('Save circuit file')
    path = save.value.path()
    parts = json.loads(path.read_text())['parts']
    assert [a['color'] for a in parts if a['kind'] == 'wire'] == ['red', 'black']
    assert parts[0]['value'] == 1000
    click('Close')
    click('Clear breadboard')
    expect(l('[data-item]')).to_have_count(0)
    click('Circuit tools')
    l('.bbDrawer input[type=file]').set_input_files(
        {'name': 'circuit.json', 'mimeType': 'application/json', 'buffer': path.read_bytes()})
    lit(p, 'D1')
    click('Clear breadboard')
    drag(p, socket(p, 'GND'), socket(p, '3V3'))
    l('.bbFault').click()
    expect(l('.bbDrawer')).to_contain_text('Short between')
    click('Close')
    click('Undo')
    click('Undo')
    lit(p, 'D1')
    click('Return to sensors')
    expect(l('.canvas')).to_be_visible()
    click('Breadboard')
    lit(p, 'D1')
    click('Expand breadboard')
    expect(l('.codePane')).not_to_be_visible()
    click('Show editor')
    expect(l('.codePane')).to_be_visible()
    print('Placement, probe, editing, rewiring, persistence, files, warnings and views passed.')


def firmware(p):
    p.goto(URL+'?lesson=bread-button')
    stream = p.locator('.stream')
    expect(stream).to_contain_text('STOP', timeout=20000)
    lit(p, 'D1')
    p.mouse.move(*center(item(p, 'SW1')))
    p.mouse.down()
    expect(stream).to_contain_text('GO')
    lit(p, 'D2')
    lit(p, 'D1', False)
    p.mouse.up()
    lit(p, 'D1')
    lit(p, 'D2', False)
    button(p, 'Examples').click()
    p.locator('.bbDrawer').get_by_role('button', name=re.compile('Measure a knob')).click()
    expect(stream).to_contain_text('1650 mV')
    item(p, 'RV1').click()
    p.get_by_label('Potentiometer position').press('Home')
    expect(stream).to_contain_text('0 counts | 0 mV')
    p.goto(URL+'?lesson=bread-light')
    expect(stream).to_contain_text('| ON')
    item(p, 'LDR1').click()
    p.get_by_label('Light level').press('End')
    expect(stream).to_contain_text('| OFF')
    lit(p, 'D1', False)
    p.goto(URL+'?lesson=bread-rc')
    expect(stream).to_contain_text('1000 ms')
    button(p, 'Pause').click()
    item(p, 'C1').click()
    p.wait_for_timeout(300)
    reading = p.locator('.bbMeter b')
    volts = reading.inner_text()
    assert 1.0 < float(volts.split()[0]) < 3.3, volts
    p.wait_for_timeout(350)
    expect(reading).to_have_text(volts)
    button(p, 'Resume').click()
    expect(reading).not_to_have_text(volts)
    p.goto(URL+'?lesson=bread-blink')
    lit(p, 'D1')
    lit(p, 'D1', False)
    expect(stream).to_contain_text('LED off')
    print('All five live firmware projects passed.')


def touch(p):
    p.goto(URL+'?lesson=breadboard')
    source = p.locator('[data-tool=resistor]')
    source.wait_for()
    cdp = p.context.new_cdp_session(p)
    x, y = center(source)
    tx, ty = center(socket(p, 'D5'))
    for i in range(9):
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touchMove' if i else 'touchStart',
            'touchPoints': [{'x': x+(tx-x)*i/8, 'y': y+(ty-y)*i/8}]
        })
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    expect(p.locator('.bbStatus')).to_contain_text('D5 → D9')
    button(p, 'Back to parts').tap()
    button(p, 'LED').tap()
    socket(p, 'E9').tap()
    button(p, 'Back to parts').tap()
    for pin in ('3V3', 'A5', 'GND', 'A11'):
        socket(p, pin).tap()
    lit(p, 'D1')
    for w, h in ((320, 568), (390, 844), (640, 360), (844, 390), (1024, 768), (1280, 720)):
        p.set_viewport_size(dict(width=w, height=h))
        p.wait_for_timeout(150)
        for selector in ('.breadLab', '.bbDock', '.bbTray', '.bbTop', '.bbFoot'):
            assert p.locator(selector).evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (selector,w)
        assert p.locator('.breadLab button').evaluate_all("""buttons=>buttons.every(b=>{
            const r=b.getBoundingClientRect()
            return !r.width || b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        })"""),w
    print('Touch placement, wiring and responsive controls passed.')


if __name__ == '__main__':
    with sync_playwright() as pw, pw.chromium.launch(executable_path=which('chromium')) as browser:
        for check in (bench, firmware, touch):
            phone = check is touch
            page = browser.new_page(viewport={'width':390,'height':844} if phone else
                                    {'width':1440,'height':900},
                                    has_touch=phone, color_scheme='dark' if phone else 'light')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.set_default_timeout(6000)
            check(page)
            assert not errors, errors
            page.close()
