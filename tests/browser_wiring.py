"""Hands-on wiring and live sensor regression checks. Run against a private PinLab instance."""
import os
import re
from shutil import which
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get('PINLAB_URL', 'http://127.0.0.1:3000/')


def center(loc):
    b = loc.bounding_box()
    return (b['x'] + b['width']/2, b['y'] + b['height']/2)


def socket(page, name):
    return page.locator(f'[data-socket="{name}"]')


def click(page, name):
    page.get_by_role('button', name=name, exact=True).first.click()


def drag(page, loc, x, y):
    page.mouse.move(*center(loc))
    page.mouse.down()
    page.mouse.move(x, y, steps=7)
    page.mouse.up()


def desktop(p):
    p.goto(URL+'?lesson=hal-i2c')
    expect(p.locator('.Running')).to_be_visible(timeout=30000)
    expect(p.locator('.stream')).to_contain_text('TMP102: 22.5000 C')
    expect(p.get_by_role('button', name='Auto wiring')).to_have_attribute('aria-pressed', 'true')
    tmp = p.locator('[data-part=tmp102] .circuitPart')
    x, y = center(tmp)
    drag(p, tmp, x+24, y+56)
    pos = center(tmp)
    assert pos[1] > y+35, (pos, y)
    assert p.locator('dialog').count() == 0
    expect(p.locator('[data-wire]')).to_have_count(6)
    click(p, 'Manual wiring')
    click(p, 'Clear wires')
    expect(p.locator('[data-wire]')).to_have_count(0)
    expect(p.locator('.stream .message').last).to_contain_text('read failed')
    drag(p, socket(p,'tmp102/GND'), *center(socket(p,'GND3')))
    drag(p, socket(p,'3V3B'), *center(socket(p,'tmp102/3V3')))
    for terminal,pin in [('SDA','PB7'),('SCL','PB5')]:
        socket(p,'tmp102/'+terminal).click()
        socket(p,pin).click()
    expect(socket(p,'tmp102/SCL')).to_have_class(re.compile(r'\bfault\b'))
    click(p,'Wiring')
    expect(p.locator('dialog')).to_contain_text('Connect to PB6')
    p.get_by_role('combobox', name='TMP102 SCL').select_option('PB6')
    expect(p.locator('dialog')).to_contain_text('1 of 2 ready')
    click(p,'Close')
    expect(p.locator('.stream .message').last).to_contain_text('22.5000')
    p.locator('input[type=range]').first.fill('31')
    expect(p.locator('.stream .message').last).to_contain_text('31.0000')
    lamp = p.locator('[data-part=led]')
    expect(lamp).to_have_attribute('aria-label','Red LED 0 percent')
    for terminal,pin in [('A','PB0'),('K','GND')]:
        socket(p,pin).focus()
        p.keyboard.press('Enter')
        socket(p,'led/'+terminal).focus()
        p.keyboard.press('Space')
    expect(lamp).to_have_attribute('aria-label','Red LED 100 percent')
    # Click on the visible section near the breakout, away from other cables.
    trace = p.locator('[data-wire="tmp102/SCL"] .cutWire')
    pos = trace.evaluate("""path=>{
        const pt=path.getPointAtLength(path.getTotalLength()-19).matrixTransform(path.getScreenCTM())
        return [pt.x,pt.y]
    }""")
    p.mouse.click(*pos)
    expect(trace).to_have_count(0)
    expect(p.locator('.stream .message').last).to_contain_text('read failed')
    click(p,'Undo circuit change')
    expect(p.locator('.stream .message').last).to_contain_text('31.0000')
    expect(p.locator('.Running')).to_be_visible()
    click(p,'Add sensor')
    grip=p.locator('[data-add=light] .partGrip')
    grip.wait_for()
    p.wait_for_timeout(200)
    drag(p,grip,500,165)
    expect(p.locator('[data-part=light]')).to_be_visible()
    expect(socket(p,'light/S')).to_have_attribute('aria-label','Photoresistor S open')
    click(p,'Auto wiring')
    expect(p.locator('.spec.light')).to_contain_text('PA0')
    click(p,'Manual wiring')
    expect(socket(p,'light/S')).to_have_attribute('aria-label','Photoresistor S open')
    p.locator('[data-part=light]').press('ArrowDown')
    location = tmp.get_attribute('transform')
    p.reload()
    expect(tmp).to_have_attribute('transform', location)
    expect(socket(p,'tmp102/GND')).to_have_attribute('aria-label','TMP102 GND to GND')
    expect(socket(p,'light/S')).to_have_attribute('aria-label','Photoresistor S open')
    click(p,'Reset layout')
    assert tmp.get_attribute('transform') != location
    click(p,'Wiring')
    click(p,'Auto-connect all')
    expect(p.locator('dialog')).to_contain_text('3 of 3 ready')
    click(p,'Close')
    click(p,'Auto wiring')
    click(p,'Add sensor')
    p.locator('[data-add=button]').click()
    expect(p.locator('.spec.button')).to_contain_text('PA1')
    click(p,'Manual wiring')
    expect(socket(p,'button/S')).to_have_attribute('aria-label','Push button S to PA1')
    print('Desktop wiring, faults, undo, library drag, keyboard and persistence passed.')


def reroute(p):
    p.goto(URL+'?lesson=light')
    expect(p.locator('.Running')).to_be_visible(timeout=30000)
    p.locator('.cm-content').click()
    p.keyboard.press('ControlOrMeta+a')
    p.keyboard.insert_text('''#include "lab.h"
int main(void){
  serialBegin(115200);
  pinMode(PB1, INPUT_ANALOG);
  pinMode(PB10, OUTPUT);
  for(;;){
    int n = analogRead(PB1);
    digitalWrite(PB10, n > 1000);
    serialPrintInt(n);
    serialPrint("\\n");
    delay(150);
  }
}''')
    click(p,'Manual wiring')
    click(p,'Run')
    msg=p.locator('.stream .message').last
    expect(msg).to_contain_text('0')
    drag(p,socket(p,'light/S'), *center(socket(p,'PB1')))
    expect(msg).to_contain_text('1310')
    lamp=p.locator('[data-part=led]')
    expect(lamp).to_have_attribute('aria-label','Red LED 0 percent')
    drag(p,socket(p,'PB10'), *center(socket(p,'led/A')))
    expect(lamp).to_have_attribute('aria-label','Red LED 100 percent')
    click(p,'Plotter')
    p.get_by_label('Plot input').select_option('PB1')
    expect(p.locator('.plotLegend')).to_contain_text('1310')
    p.locator('input[type=range]').first.fill('0')
    expect(lamp).to_have_attribute('aria-label','Red LED 0 percent')
    click(p,'Auto wiring')
    expect(p.locator('.spec.light')).to_contain_text('PA0')
    click(p,'Manual wiring')
    p.get_by_title('Zoom in').click()
    socket(p,'light/S').click()
    p.keyboard.press('Escape')
    expect(socket(p,'light/S')).to_have_attribute('aria-pressed','false')
    drag(p,socket(p,'light/S'), *center(socket(p,'PA3')))
    expect(p.locator('.spec.light')).to_contain_text('PA3')
    click(p,'Undo circuit change')
    expect(p.locator('.spec.light')).to_contain_text('PB1')
    print('Live C input and LED reassignment passed.')


def mobile(p):
    p.goto(URL+'?lesson=light')
    expect(p.locator('.Running')).to_be_visible(timeout=30000)
    p.get_by_role('button',name='Manual wiring').tap()
    p.get_by_role('button',name='Clear wires').tap()
    for label, pin in [('S','PA0'),('+','3V3'),('–','GND')]:
        socket(p,'light/'+label).tap()
        socket(p,pin).tap()
    expect(p.locator('.spec.light')).to_contain_text('PA0')
    click(p,'Add sensor')
    grip=p.locator('[data-add=temp] .partGrip')
    grip.wait_for()
    p.wait_for_timeout(250)
    cdp = p.context.new_cdp_session(p)
    def touch_drag(loc,dx,dy):
        x,y=center(loc)
        for i in range(9):
            cdp.send('Input.dispatchTouchEvent', {
                'type':'touchMove' if i else 'touchStart',
                'touchPoints':[{'x':x+(dx-x)*i/8,'y':y+(dy-y)*i/8}]
            })
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    touch_drag(grip,280,210)
    expect(p.locator('[data-part=temp]')).to_be_visible()
    touch_drag(socket(p,'temp/S'),*center(socket(p,'PA3')))
    expect(socket(p,'temp/S')).to_have_attribute('aria-label','TMP36 S to PA3')
    expect(p.locator('.spec.temp')).to_contain_text('Open')
    for w,h in [(320,568),(390,844),(640,360),(768,1024),(844,390),(1024,768),(1280,720)]:
        p.set_viewport_size({'width':w,'height':h})
        p.wait_for_timeout(140)
        for selector in ('.canvasTop','.canvasBottom','.wireHint'):
            assert p.locator(selector).evaluate("e=> e.scrollWidth<=e.clientWidth+1"), (selector,w)
        assert p.locator('.canvas button').evaluate_all("""buttons=>buttons.every(b=>{
            const r=b.getBoundingClientRect()
            return !r.width || b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        })"""),w
    print('Touch gestures, portrait and landscape passed.')


if __name__ == '__main__':
    with sync_playwright() as pw, pw.chromium.launch(executable_path=which('chromium')) as browser:
        for check in [desktop,reroute,mobile]:
            phone = check is mobile
            p=browser.new_page(viewport={'width':390,'height':844} if phone else
                               {'width':1440,'height':900},
                               has_touch=phone,color_scheme='dark' if phone else 'light')
            errors=[]
            p.on('pageerror',lambda e: errors.append(str(e)))
            check(p)
            assert not errors,errors
            p.close()
