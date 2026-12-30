import { test, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

test('Browser compiler, ARM ELF, errors, fault recovery and local requests', async ({ page, context, baseURL }) => {
  const requests = []
  context.on('request', request => requests.push([request.method(), request.url()]))
  await page.goto('/')
  await expect(page.locator('.Running')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('.stream')).toContainText('TMP102: 22.5000 C')
  await page.getByLabel('TMP102 value').fill('30')
  await page.getByLabel('TMP102 value').press('Enter')
  await expect(page.locator('.stream')).toContainText('TMP102: 30.0000 C')
  await expect(page.getByRole('button', { name: 'Red LED 100 percent' })).toBeVisible()
  await page.getByRole('button', { name: 'Bus trace' }).click()
  await expect(page.locator('.trace')).toContainText('0x48 R 1E 00')
  await page.getByRole('button', { name: 'Learn C', exact: true }).click()
  const editor = page.getByLabel('C source editor')
  async function run(source) {
    await editor.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(source)
    await page.getByRole('button', { name: 'Run code', exact: true }).click()
  }
  await run('#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Local C works!\\n"); return 0; }')
  await expect(editor).toContainText('Local C works!')
  await expect(page.locator('.status')).toHaveText('Finished')
  await expect(page.locator('.stream')).toContainText('Local C works!')
  await page.getByRole('button', { name: 'File options' }).click()
  const [elfDownload] = await Promise.all([page.waitForEvent('download'), page.getByText('Download simulator ELF').click()])
  const elf = await readFile(await elfDownload.path())
  assert.deepEqual([...elf.subarray(0, 4)], [0x7f, 69, 76, 70])
  assert.equal(elf.readUInt16LE(18), 40)
  await run('int main(void) { invalid syntax; }')
  await expect(page.locator('.status')).toHaveText('Error')
  await expect(page.locator('.stream')).toContainText('error:')
  await run('int main(void) { *(volatile unsigned *)0x60000000 = 1; return 0; }')
  await expect(page.locator('.status')).toHaveText('Error')
  await run('#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Recovered!\\n"); return 0; }')
  await expect(page.locator('.status')).toHaveText('Finished')
  await expect(page.locator('.stream')).toContainText('Recovered!')
  await page.getByRole('button', { name: 'Cube tools', exact: true }).first().click()
  const [archive] = await Promise.all([page.waitForEvent('download'), page.getByTitle('Download sample project').click()])
  assert.ok(unzipSync(await readFile(await archive.path()))['BluePill/Core/Src/main.c'])
  assert.ok(requests.length)
  assert.ok(requests.every(([method, url]) => method === 'GET' && new URL(url).origin === new URL(baseURL).origin && !url.includes('/api/')))
  assert.ok(requests.every(([, url]) => !/pyodide|engine\.zip|\.py(?:\?|$)/i.test(url)), 'Python asset requested')
})
