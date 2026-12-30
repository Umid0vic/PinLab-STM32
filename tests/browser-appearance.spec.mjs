import { test, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir } from 'node:fs/promises'

const shots = process.env.PINLAB_SHOTS
const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
const theme = (page, name) => expect(page.locator('html')).toHaveAttribute('data-theme', name)
const size = page => page.locator('.cm-scroller').evaluate(el => parseFloat(getComputedStyle(el).fontSize))
async function capture(page, name) {
  if (!shots) return
  await mkdir(shots, { recursive: true })
  await page.waitForTimeout(200)
  await page.screenshot({ path: path.join(shots, name + '.png') })
}
async function fits(page) {
  const errors = await page.locator('body, main, header, .runControls, .mobileNav, .themePop, .canvasTop, .inputs, .fileBar, .monitorBar, footer, .coachTabs, .drawerBody, .paths, .sensorControl').evaluateAll(elements => elements.filter(el => el.clientWidth > 0 &&
    (el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 1))
    .map(el => [el.className || el.tagName, el.scrollWidth, el.clientWidth]))
  assert.deepEqual(errors, [], JSON.stringify(page.viewportSize()))
  for (const selector of ['.mobileNav button', '.runControls button', '.nav', '.canvas .compact']) {
    const hidden = await page.locator(selector).evaluateAll(elements => elements.filter(el => {
      const box = el.getBoundingClientRect()
      return box.width && !el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }).map(el => el.title || el.innerText))
    assert.deepEqual(hidden, [], JSON.stringify(page.viewportSize()))
  }
}

test('Theme, editor size, saved code and cross-tab preferences', async ({ context, page }) => {
  const errors = []
  context.on('weberror', error => errors.push(error.error().message))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/?lesson=c-hello')
  await page.locator('.cm-content').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await theme(page, 'light')
  const originalSize = await size(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await theme(page, 'dark')
  const editor = page.locator('.cm-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('// Saved text')
  await page.locator('.cm-lineNumbers .cm-gutterElement').filter({ hasText: '5' }).first().click()
  await click(page, 'Appearance')
  await click(page, 'Light')
  await theme(page, 'light')
  await click(page, 'Increase editor text size')
  assert.ok(Math.abs(await size(page) - originalSize - 1) < 0.1)
  await expect(editor).toContainText('// Saved text')
  await expect(page.locator('.breakDot')).toBeVisible()
  await capture(page, 'appearance')
  await page.keyboard.press('Escape')
  await expect(page.locator('.themeBtn')).toBeFocused()
  await page.reload()
  await editor.waitFor()
  await theme(page, 'light')
  assert.ok(Math.abs(await size(page) - originalSize - 1) < 0.1)
  const other = await context.newPage()
  await other.goto('/?lesson=c-pointer')
  await other.locator('.coach').waitFor()
  await click(other, 'Appearance')
  await click(other, 'Dark')
  await theme(other, 'dark')
  await theme(page, 'dark')
  await click(other, 'Reset editor text size')
  await other.keyboard.press('Escape')
  await capture(other, 'dark-lesson')
  await other.close()
  assert.ok(Math.abs(await size(page) - originalSize) < 0.1)
  await click(page, 'Appearance')
  await click(page, 'System')
  await page.emulateMedia({ colorScheme: 'light' })
  await theme(page, 'light')
  assert.deepEqual(errors, [])
})

test('Live workbench theme, split pane and 15 viewports', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?lesson=hal-i2c')
  await expect(page.locator('.Running')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('.stream')).toContainText('TMP102')
  await page.locator('input[type=range]').first().fill('31')
  const lamp = page.locator('.svgAction').last()
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 100 percent')
  await capture(page, 'illustrated-light')
  await click(page, 'Appearance')
  await click(page, 'Dark')
  await page.keyboard.press('Escape')
  await expect(page.locator('.Running')).toBeVisible()
  await expect(lamp).toHaveAttribute('aria-label', 'Red LED 100 percent')
  await click(page, 'Bus trace')
  await expect(page.locator('.monitor .trace')).toContainText('0x48')
  await capture(page, 'illustrated-dark')
  for (const [width, height] of [[320, 568], [360, 720], [390, 844], [510, 760], [550, 690],
    [640, 360], [768, 1024], [780, 750], [781, 720], [844, 390], [920, 660],
    [1024, 768], [1110, 680], [1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(120)
    if (width <= 780) {
      await click(page, 'Simulator')
      await fits(page)
      if (width === 390) await capture(page, 'illustrated-phone')
      await click(page, 'Code & monitor')
    }
    await fits(page)
    if ([320, 390, 640, 781].includes(width)) {
      await click(page, 'Appearance')
      assert.ok(await page.locator('.themePop').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await click(page, 'Light')
      await page.keyboard.press('Escape')
      await theme(page, 'light')
      await click(page, 'Appearance')
      await click(page, 'Dark')
      await page.keyboard.press('Escape')
    }
    if ([320, 390, 844].includes(width)) await capture(page, 'layout-' + width)
  }
  await page.setViewportSize({ width: 900, height: 700 })
  const bar = await page.locator('.vDivider').boundingBox()
  await page.mouse.move(bar.x + 3, bar.y + 70)
  await page.mouse.down()
  for (const x of [100, 800]) {
    await page.mouse.move(x, 200, { steps: 4 })
    await fits(page)
  }
  await page.mouse.up()
  assert.deepEqual(errors, [])
})
