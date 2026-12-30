import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { unzipSync } from 'fflate'

const shots = process.env.PINLAB_SHOTS
const bytesEqual = (a, b) => assert.equal(Buffer.compare(Buffer.from(a), Buffer.from(b)), 0)
const text = data => new TextDecoder().decode(data)

test('Cube import, editing, export, persistence, IOC, ELF, BIN, HEX, flash kit and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 850 })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const click = name => page.getByRole('button', { name, exact: true }).first().click()

  async function snap(name) {
    if (!shots) return
    await mkdir(shots, { recursive: true })
    await page.waitForTimeout(240)
    await page.screenshot({ path: join(shots, name + '.png') })
  }

  async function download(action) {
    const [file] = await Promise.all([page.waitForEvent('download'), action()])
    return readFile(await file.path())
  }

  async function flashKit() {
    await click('Cube tools')
    await click('Flash')
    await expect(page.locator('.cubeDigest')).toContainText('bytes')
    await snap('flash')
    const kit = unzipSync(await download(() => click('Download flash kit')))
    const image = kit['BluePill/bluepill.bin']
    const sha = createHash('sha256').update(image).digest('hex')
    assert.equal(sha, text(kit['BluePill/bluepill.sha256']).trim())
    assert.ok(Object.hasOwn(kit, 'BluePill/flash_bluepill.mjs'))
    await expect(page.locator('.cubeDigest')).toContainText(sha)
    await click('Close')
    return [image, kit['BluePill/bluepill.hex']]
  }

  function upload(name, data) {
    return page.locator('dialog input[type=file]').setInputFiles({
      name, mimeType: 'application/octet-stream', buffer: Buffer.from(data),
    })
  }

  try {
    await page.goto('/')
    await expect(page.locator('.Running')).toBeVisible({ timeout: 30000 })
    await click('Cube tools')
    await snap('cube')
    const sample = await download(() => page.getByTitle('Download sample project').click())
    const files = unzipSync(sample)
    const ioc = files['BluePill/reference/BluePill.ioc']
    const original = files['BluePill/Core/Inc/main.h']
    const project = files['BluePill/.project']
    await upload('pins.ioc', ioc)
    await expect(page.locator('.cubeReport')).toContainText('GPIO_Output')
    await expect(page.locator('.cubeReport')).toContainText('PA9')
    await snap('ioc')
    await upload('corrupt.bin', Buffer.from('no vector'))
    await expect(page.getByRole('alert')).toContainText('stack')
    await upload('demo.zip', sample)
    await expect(page.locator('.cubeReport')).toContainText('Core/Src/main.c')
    await snap('cube-report')
    await click('Open project')
    await click('Run')
    await expect(page.locator('.stream')).toContainText('LED OFF')
    await click('Project files')
    await snap('files')
    await page.locator('.cubeFiles button').filter({ hasText: 'Core/Inc/main.h' }).click()
    const source = page.locator('.cm-content')
    await expect(source).toContainText('BLINK_PERIOD_MS')
    const changed = text(original).replace('500U', '100U')
    assert.notEqual(changed, text(original))
    await source.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(changed)
    await click('Run')
    await expect(page.locator('.stream')).toContainText('LED OFF')
    await snap('edited')
    const exported = unzipSync(await download(() => click('Export project')))
    bytesEqual(exported['BluePill/.project'], project)
    bytesEqual(exported['BluePill/reference/BluePill.ioc'], ioc)
    bytesEqual(exported['BluePill/Core/Inc/main.h'], Buffer.from(changed))
    await click('File options')
    const elf = await download(() => page.getByText('Download simulator ELF').click())
    const [image, hex] = await flashKit()
    await page.reload()
    await click('Project files')
    await page.locator('.cubeFiles button').filter({ hasText: 'Core/Inc/main.h' }).click()
    await expect(source).toContainText('100U')
    for (const [suffix, data] of [['bin', image], ['hex', hex], ['elf', elf]]) {
      await click('Cube tools')
      await upload('demo.' + suffix, data)
      await click('Open firmware')
      await expect(page.locator('.firmwareInfo')).toContainText('0x08000000')
      await click('Run')
      await expect(page.locator('.stream')).toContainText('LED OFF')
      await snap('firmware')
      bytesEqual((await flashKit())[0], image)
    }
    await click('Cube tools')
    await page.locator('.cubeEntry button').filter({ hasText: 'BluePill' }).first().click()
    await click('Project files')
    await page.locator('.cubeFiles button').filter({ hasText: 'project.ioc' }).click()
    await expect(page.locator('.cm-content')).toContainText('File.Version')
    await page.setViewportSize({ width: 375, height: 800 })
    await click('Code & monitor')
    await click('Project files')
    await snap('files-mobile')
    await page.locator('.cubeFiles button').filter({ hasText: 'Core/Src/usart.c' }).click()
    await expect(page.locator('.cm-content')).toContainText('UART_HandleTypeDef')
    for (const selector of ['header', '.fileBar', '.monitorBar']) {
      assert.ok(await page.locator(selector).evaluate(element => element.scrollWidth <= element.clientWidth + 1), selector)
    }
    await click('Cube tools')
    await snap('cube-mobile')
    await click('Try a sample project')
    await expect(page.locator('.cubeReport')).toContainText('BluePill')
    await click('Close')
    assert.deepEqual(errors, [])
  } catch (error) {
    await snap('cube-error')
    console.error(errors)
    throw error
  }
})
