// Hands-on wiring and live sensor regression checks.
import { test, expect } from '@playwright/test'

const errors = new WeakMap()
test.beforeEach(({ page }) => {
  const messages = []
  errors.set(page, messages)
  page.on('pageerror', error => messages.push(error.message))
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

async function center(locator) {
  const b = await locator.boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}
const socket = (page, name) => page.locator(`[data-socket="${name}"]`)
const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()

async function drag(page, locator, x, y) {
  await page.mouse.move(...await center(locator))
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 7 })
  await page.mouse.up()
}

test('desktop wiring, faults, undo, library drag, keyboard and persistence', async ({ page: p }) => {
  await p.goto('?lesson=hal-i2c')
  await expect(p.locator('.Running')).toBeVisible({ timeout: 30000 })
  await expect(p.locator('.stream')).toContainText('TMP102: 22.5000 C')
  await expect(p.getByRole('button', { name: 'Auto wiring' })).toHaveAttribute('aria-pressed', 'true')
  const tmp = p.locator('[data-part=tmp102] .circuitPart')
  const [x, y] = await center(tmp)
  await drag(p, tmp, x + 24, y + 56)
  const pos = await center(tmp)
  expect(pos[1]).toBeGreaterThan(y + 35)
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(p.locator('[data-wire]')).toHaveCount(6)
  await click(p, 'Manual wiring')
  await click(p, 'Clear wires')
  await expect(p.locator('[data-wire]')).toHaveCount(0)
  await expect(p.locator('.stream .message').last()).toContainText('read failed')
  await drag(p, socket(p, 'tmp102/GND'), ...await center(socket(p, 'GND3')))
  await drag(p, socket(p, '3V3B'), ...await center(socket(p, 'tmp102/3V3')))
  for (const [terminal, pin] of [['SDA', 'PB7'], ['SCL', 'PB5']]) {
    await socket(p, `tmp102/${terminal}`).click()
    await socket(p, pin).click()
  }
  await expect(socket(p, 'tmp102/SCL')).toHaveClass(/\bfault\b/)
  await click(p, 'Wiring')
  await expect(p.locator('dialog')).toContainText('Connect to PB6')
  await p.getByRole('combobox', { name: 'TMP102 SCL' }).selectOption('PB6')
  await expect(p.locator('dialog')).toContainText('1 of 2 ready')
  await click(p, 'Close')
  await expect(p.locator('.stream .message').last()).toContainText('22.5000')
  await p.locator('input[type=range]').first().fill('31')
  await expect(p.locator('.stream .message').last()).toContainText('31.0000')
  const lamp = p.locator('[data-part=led]')
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 0 percent')
  for (const [terminal, pin] of [['A', 'PB0'], ['K', 'GND']]) {
    await socket(p, pin).focus()
    await p.keyboard.press('Enter')
    await socket(p, `led/${terminal}`).focus()
    await p.keyboard.press('Space')
  }
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 100 percent')
  // Click on the visible section near the breakout, away from other cables.
  const trace = p.locator('[data-wire="tmp102/SCL"] .cutWire')
  const point = await trace.evaluate(path => {
    const pt = path.getPointAtLength(path.getTotalLength() - 19).matrixTransform(path.getScreenCTM())
    return [pt.x, pt.y]
  })
  await p.mouse.click(...point)
  await expect(trace).toHaveCount(0)
  await expect(p.locator('.stream .message').last()).toContainText('read failed')
  await click(p, 'Undo circuit change')
  await expect(p.locator('.stream .message').last()).toContainText('31.0000')
  await expect(p.locator('.Running')).toBeVisible()
  await click(p, 'Add sensor')
  const grip = p.locator('[data-add=light] .partGrip')
  await grip.waitFor()
  await p.waitForTimeout(200)
  await drag(p, grip, 500, 165)
  await expect(p.locator('[data-part=light]')).toBeVisible()
  await expect(socket(p, 'light/S')).toHaveAttribute('aria-label', 'Photoresistor S open')
  await click(p, 'Auto wiring')
  await expect(p.locator('.spec.light')).toContainText('PA0')
  await click(p, 'Manual wiring')
  await expect(socket(p, 'light/S')).toHaveAttribute('aria-label', 'Photoresistor S open')
  await p.locator('[data-part=light]').press('ArrowDown')
  const location = await tmp.getAttribute('transform')
  await p.reload()
  await expect(tmp).toHaveAttribute('transform', location)
  await expect(socket(p, 'tmp102/GND')).toHaveAttribute('aria-label', 'TMP102 GND to GND')
  await expect(socket(p, 'light/S')).toHaveAttribute('aria-label', 'Photoresistor S open')
  await click(p, 'Reset layout')
  expect(await tmp.getAttribute('transform')).not.toBe(location)
  await click(p, 'Wiring')
  await click(p, 'Auto-connect all')
  await expect(p.locator('dialog')).toContainText('3 of 3 ready')
  await click(p, 'Close')
  await click(p, 'Auto wiring')
  await click(p, 'Add sensor')
  await p.locator('[data-add=button]').click()
  await expect(p.locator('.spec.button')).toContainText('PA1')
  await click(p, 'Manual wiring')
  await expect(socket(p, 'button/S')).toHaveAttribute('aria-label', 'Push button S to PA1')
})

test('live C input and LED reassignment', async ({ page: p }) => {
  await p.goto('?lesson=light')
  await expect(p.locator('.Running')).toBeVisible({ timeout: 30000 })
  await p.locator('.cm-content').click()
  await p.keyboard.press('ControlOrMeta+a')
  await p.keyboard.insertText(`#include "lab.h"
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
}`)
  await click(p, 'Manual wiring')
  await click(p, 'Run')
  const msg = p.locator('.stream .message').last()
  await expect(msg).toContainText('0')
  await drag(p, socket(p, 'light/S'), ...await center(socket(p, 'PB1')))
  await expect(msg).toContainText('1310')
  const lamp = p.locator('[data-part=led]')
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 0 percent')
  await drag(p, socket(p, 'PB10'), ...await center(socket(p, 'led/A')))
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 100 percent')
  await click(p, 'Plotter')
  await p.getByLabel('Plot input').selectOption('PB1')
  await expect(p.locator('.plotLegend')).toContainText('1310')
  await p.locator('input[type=range]').first().fill('0')
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 0 percent')
  await click(p, 'Auto wiring')
  await expect(p.locator('.spec.light')).toContainText('PA0')
  await click(p, 'Manual wiring')
  await p.getByTitle('Zoom in').click()
  await socket(p, 'light/S').click()
  await p.keyboard.press('Escape')
  await expect(socket(p, 'light/S')).toHaveAttribute('aria-pressed', 'false')
  await drag(p, socket(p, 'light/S'), ...await center(socket(p, 'PA3')))
  await expect(p.locator('.spec.light')).toContainText('PA3')
  await click(p, 'Undo circuit change')
  await expect(p.locator('.spec.light')).toContainText('PB1')
})

test.describe('touch wiring', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' })
  test('touch gestures, portrait and landscape', async ({ page: p }) => {
    await p.goto('?lesson=light')
    await expect(p.locator('.Running')).toBeVisible({ timeout: 30000 })
    await p.getByRole('button', { name: 'Manual wiring' }).tap()
    await p.getByRole('button', { name: 'Clear wires' }).tap()
    for (const [label, pin] of [['S', 'PA0'], ['+', '3V3'], ['–', 'GND']]) {
      await socket(p, `light/${label}`).tap()
      await socket(p, pin).tap()
    }
    await expect(p.locator('.spec.light')).toContainText('PA0')
    await click(p, 'Add sensor')
    const grip = p.locator('[data-add=temp] .partGrip')
    await grip.waitFor()
    await p.waitForTimeout(250)
    const cdp = await p.context().newCDPSession(p)
    async function touchDrag(locator, dx, dy) {
      const [x, y] = await center(locator)
      for (let i = 0; i < 9; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: x + (dx - x) * i / 8, y: y + (dy - y) * i / 8 }],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await touchDrag(grip, 280, 210)
    await expect(p.locator('[data-part=temp]')).toBeVisible()
    await touchDrag(socket(p, 'temp/S'), ...await center(socket(p, 'PA3')))
    await expect(socket(p, 'temp/S')).toHaveAttribute('aria-label', 'TMP36 S to PA3')
    await expect(p.locator('.spec.temp')).toContainText('Open')
    for (const [width, height] of [[320, 568], [390, 844], [640, 360], [768, 1024], [844, 390], [1024, 768], [1280, 720]]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(140)
      for (const selector of ['.canvasTop', '.canvasBottom', '.wireHint']) {
        expect(await p.locator(selector).evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${selector}: ${width}`).toBe(true)
      }
      expect(await p.locator('.canvas button').evaluateAll(buttons => buttons.every(b => {
        const r = b.getBoundingClientRect()
        return !r.width || b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })), `Controls at ${width}px`).toBe(true)
    }
  })
})
