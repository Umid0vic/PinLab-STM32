import assert from 'node:assert/strict'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

const shots = process.env.PINLAB_SHOTS
const HELLO = String.raw`#include "lab.h"

int main(void) {
    serialBegin(115200);
    serialPrint("Hello, C!\n");
    return 0;
}
`

async function capture(page, name) {
  if (shots) await page.screenshot({ path: join(shots, `course-${name}.png`), animations: 'disabled' })
}
const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
const tab = (page, name) => page.locator('.coachTabs button').filter({ hasText: name }).click()
async function edit(page, source) {
  await page.getByLabel('C source editor').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(source)
}

async function fits(page) {
  // Detect clipped controls and sideways scrolling after mobile panels open.
  const widths = await page.locator('body, header, footer, .coachTabs, .coachScroll, .mobileNav, .monitorBar, .fileBar, .coachHead')
    .evaluateAll(items => items.filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
      .map(e => [e.className || e.tagName, e.scrollWidth, e.clientWidth]))
  assert.deepEqual(widths, [], `Viewport ${JSON.stringify(page.viewportSize())}`)
}

async function start(page) {
  await page.goto('/')
  await click(page, 'Learn C')
  await expect(page.locator('.coach h2')).toHaveText('Hello, STM32!')
  await expect(page.locator('.coachOutput')).toHaveText('Hello, STM32!')
  await fits(page)
}

async function firstLesson(page) {
  await start(page)
  await capture(page, 'start')
  const line = page.locator('.explainLines button').filter({ hasText: 'serialPrint(' })
  await line.click()
  await expect(line).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cm-line.pausedLine')).toHaveText(String.raw`serialPrint("Hello, STM32!\n");`)
  await capture(page, 'highlight')
  await line.click()
  await expect(page.locator('.pausedLine')).toHaveCount(0)
  await click(page, 'Run code')
  await expect(page.locator('.status')).toHaveText('Finished')
  await expect(page.locator('.message > span')).toHaveText('Hello, STM32!')
  await capture(page, 'learn')
  await click(page, 'Try the challenge')
  await expect(page.locator('.coachOutput')).toHaveText('Hello, C!')
  await click(page, 'Check my code')
  const warning = page.locator('.coachNote.warn')
  await expect(warning).toContainText('Check output line 1')
  await expect(warning).toContainText('Expected "Hello, C!"')
  await expect(warning).toContainText('Received "Hello, STM32!"')
  await capture(page, 'mismatch')

  const hint = page.getByText('Show hint', { exact: true })
  await hint.click()
  await expect(page.locator('.coachHelp p')).toContainText('replace only STM32')
  const solution = page.getByText('Compare with a solution', { exact: true })
  await solution.click()
  await expect(page.locator('.coachHelp pre')).toHaveText(HELLO)
  await expect(page.locator('.cm-content')).toContainText('Hello, STM32!')
  await capture(page, 'solution')
  await solution.click()
  await hint.click()

  await edit(page, HELLO.replace('");', '")'))
  await click(page, 'Check my code')
  await expect(page.locator('.errorLine')).toContainText('serialPrint')
  await expect(warning).toContainText('semicolon')
  await capture(page, 'syntax')
  await edit(page, HELLO.replace(String.raw`\n`, ''))
  await click(page, 'Check my code')
  await expect(warning).toContainText('final newline')
  await edit(page, HELLO)
  await click(page, 'Check my code')
  await expect(page.locator('.coachNote.pass')).toContainText('Output matches!')
  await expect(page.locator('.message > span')).toHaveText('Hello, C!')
  await capture(page, 'practice')
  await click(page, 'Take the quiz')
  await click(page, 'In place of 115200')
  await expect(page.locator('.coach [role=status]')).toContainText('Try again')
  await expect(page.locator('.coachNote.pass')).toHaveCount(0)
  await click(page, 'Between the double quotes')
  await expect(page.locator('.coachNote.pass')).toContainText('Lesson complete.')
  await capture(page, 'complete')

  await page.reload()
  await expect(page.locator('.cm-content')).toContainText('Hello, C!')
  await tab(page, 'Quiz')
  await expect(page.locator('.coachNote.pass')).toContainText('Lesson complete.')
  await page.locator('.coachHead button').first().click()
  await expect(page.locator('.progressLabel')).toHaveText('1 of 26 complete')
  await expect(page.locator('dialog .items .done')).toHaveCount(1)
  await capture(page, 'progress')
  await click(page, 'Close')
  await click(page, 'Next · Print two lines')
  await expect(page.locator('.coach h2')).toHaveText('Print two lines')
  await click(page, 'Run code')
  await expect(page.locator('.message > span')).toHaveText(['Power on', 'Ready'])
  await capture(page, 'second')
}

async function reviewAndDebug(page) {
  await page.locator('.coachHead button').first().click()
  await click(page, 'Flashcards')
  const remaining = page.locator('.deck .eyebrow')
  await expect(remaining).toContainText('26 remaining')
  await expect(page.locator('.deck small')).toContainText('C1 · Hello, STM32!')
  await click(page, 'Reveal answer')
  await expect(page.locator('.deck')).toContainText('USART1')
  await capture(page, 'flashcards')
  await click(page, 'Review again')
  await expect(remaining).toContainText('26 remaining')
  await expect(page.locator('.deck small')).toContainText('C2 · Print two lines')
  await click(page, 'Reveal answer')
  await click(page, 'Got it')
  await expect(remaining).toContainText('25 remaining')
  await expect(page.locator('.deck small')).toContainText('C3 ·')
  await page.locator('.backDeck').click()
  await expect(page.locator('.progressLabel')).toHaveText('1 of 26 complete')
  const search = page.getByLabel('Search lessons')
  await search.fill('unknown_function()')
  const items = page.locator('dialog .items button')
  await expect(items).toHaveCount(0)
  await expect(page.locator('dialog')).toContainText('No match')
  await search.fill('report(23)')
  await expect(items).toHaveCount(1)
  await expect(items).toContainText('Remember the last reading')
  await capture(page, 'search')
  await items.click()

  // Keep a unique edit in Practice while fixing the separate Debug program.
  await tab(page, 'Practice')
  const editor = page.locator('.cm-content')
  await edit(page, (await editor.innerText()).replace('report(23)', 'report(27)'))
  await tab(page, 'Debug')
  await expect(editor).toContainText('static int samples')
  await expect(editor).not.toContainText('report(27)')
  await click(page, 'Check fix')
  await expect(page.locator('.coachNote.warn')).toContainText('Received "0"')
  await capture(page, 'debug')
  await edit(page, (await editor.innerText()).replace('    int samples = 0;\n', ''))
  await click(page, 'Check fix')
  await expect(page.locator('.coachNote.pass')).toContainText('Output matches!')
  await expect(page.locator('.message > span')).toHaveText('3')
  await capture(page, 'fixed')
  await tab(page, 'Practice')
  await expect(editor).toContainText('report(27)')
  await page.reload()
  await expect(editor).toContainText('report(27)')
  await tab(page, 'Debug')
  await click(page, 'Check fix')
  await expect(page.locator('.coachNote.pass')).toContainText('Output matches!')
  await tab(page, 'Quiz')
  await expect(page.getByRole('button', { name: 'Finish the coding challenge' })).toBeVisible()
}

async function pointerTrace(page) {
  await page.locator('.coachHead button').first().click()
  await expect(page.locator('.progressLabel')).toHaveText('1 of 26 complete')
  await page.getByLabel('Search lessons').fill('ADD_ONE')
  await page.locator('dialog .items button').filter({ hasText: 'Change a value through its address' }).click()
  const trace = page.locator('.memoryTrace')
  const values = trace.locator('.traceCell strong')
  await expect(page.locator('.recall a')).toHaveAttribute('href', 'https://umid0vic.github.io/c-lang/pointers.html')
  await page.locator('.recall summary').click()
  await expect(page.locator('.recall details p')).toContainText('address')
  await expect(trace.locator('.traceRestart')).toBeDisabled()
  await expect(trace.locator('.traceBack')).toBeDisabled()
  for (const [index, [pointer, value]] of [
    ['—', '7'], ['—', '7'], ['0x20000020', '7'], ['0x20000020', '7'],
    ['0x20000020', '8'], ['—', '8'],
  ].entries()) {
    if (index) await trace.locator('.traceNext').click()
    await expect(trace).toHaveAttribute('data-step', String(index + 1))
    await expect(values).toHaveText([pointer, value])
  }
  await expect(trace.locator('.traceNext')).toBeDisabled()
  await expect(trace.locator('.traceOutput')).toContainText('8')
  await trace.locator('.traceBack').click()
  await expect(trace).toHaveAttribute('data-step', '5')
  await expect(trace.locator('.traceCode')).toContainText('*p = *p + 1')
  await trace.scrollIntoViewIfNeeded()
  await capture(page, 'pointer')
  await trace.locator('.traceRestart').click()
  await expect(values).toHaveText(['—', '7'])
  await click(page, 'Run code')
  await expect(page.locator('.message > span')).toHaveText('8')
}

async function sensorLesson(page) {
  await page.locator('.coachHead button').first().click()
  await page.locator('dialog .items button').filter({ hasText: 'Drive the red LED' }).click()
  await expect(page.locator('.coach h2')).toHaveText('Drive the red LED')
  await click(page, 'Circuit')
  const slider = page.getByRole('slider', { name: 'Light level' })
  await expect(slider).toHaveValue('32')
  await click(page, 'Run')
  await expect(page.locator('.message > span')).toHaveText('Lamp on')
  await expect(page.getByLabel('Red LED 100 percent')).toBeVisible()
  await slider.fill('50')
  await click(page, 'Run')
  await expect(page.locator('.message > span')).toHaveText('Lamp off')
  await expect(page.getByLabel('Red LED 0 percent')).toBeVisible()
  await capture(page, 'sensor')
  await click(page, 'Back to C lesson')
  await tab(page, 'Practice')
  // At 50% the starter prints the target accidentally. A check must restore 32%.
  await click(page, 'Check my code')
  await expect(page.locator('.coachNote.warn')).toContainText('Received "Lamp on"')
  const code = await page.locator('.cm-content').innerText()
  await edit(page, code.replace('light < 2048', 'light >= 2048'))
  await click(page, 'Check my code')
  await expect(page.locator('.coachNote.pass')).toContainText('Output matches!')
  await click(page, 'Circuit')
  await expect(slider).toHaveValue('32')
  await expect(page.getByLabel('Red LED 0 percent')).toBeVisible()
}

async function registerLesson(page) {
  await click(page, 'Back to C lesson')
  await page.locator('.coachHead button').first().click()
  await page.locator('dialog .items button').filter({ hasText: 'Trace a C call on ARM' }).click()
  await expect(page.locator('.coach h2')).toHaveText('Trace a C call on ARM')
  const gutter = page.locator('.cm-lineNumbers').getByText('9', { exact: true })
  await gutter.click()
  await expect(page.locator('.breakDot')).toBeVisible()
  await click(page, 'Run')
  await expect(page.locator('.status')).toHaveText('Breakpoint')
  await click(page, 'HEX')
  const opcode = page.locator('.disasm strong')
  const pc = page.locator('.disasm code')
  const step = page.getByTitle('Step one ARM instruction')
  const regs = page.locator('.grid0>div')
  await expect(opcode).toContainText('bl #')
  await expect(regs.nth(0)).toHaveText('R042')
  await expect(regs.nth(1)).toHaveText('R17')
  await capture(page, 'registers')
  for (const instruction of ['subs r0, r0, r1', 'bx lr']) {
    for (let i = 0; i < 16; i++) {
      if (await opcode.innerText() === instruction) break
      const previous = await pc.innerText()
      await step.click()
      await expect(pc).not.toHaveText(previous)
    }
    await expect(opcode).toHaveText(instruction)
    const previous = await pc.innerText()
    await step.click()
    await expect(pc).not.toHaveText(previous)
    await expect(regs.nth(0)).toHaveText('R035')
  }
  await expect(page.locator('.cm-line.pausedLine')).toContainText('corrected(42, 7)')
  await gutter.click()
  await click(page, 'Resume')
  await click(page, 'Serial monitor')
  await expect(page.locator('.message > span')).toHaveText('35')
}

async function mobileLesson(page) {
  await start(page)
  for (const width of [320, 375, 780, 800, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await fits(page)
  }
  await capture(page, 'mobile-lesson')
  await click(page, 'Run code')
  await expect(page.locator('.message > span')).toHaveText('Hello, STM32!')
  await fits(page)
  await edit(page, HELLO)
  await capture(page, 'mobile-code')
  await page.locator('.mobileNav button').filter({ hasText: 'C lesson' }).click()
  await tab(page, 'Practice')
  await click(page, 'Check my code')
  await expect(page.locator('.coachNote.pass')).toContainText('Output matches!')
  await fits(page)
  await capture(page, 'mobile-practice')
  await click(page, 'Take the quiz')
  await click(page, 'Between the double quotes')
  await expect(page.locator('.coachNote.pass')).toContainText('Lesson complete.')
  await fits(page)
  await capture(page, 'mobile-quiz')
}

test('C course, flashcards, debug, pointer trace, ARM steps and LED', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1366, height: 850 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await firstLesson(page)
  await reviewAndDebug(page)
  await pointerTrace(page)
  await sensorLesson(page)
  await registerLesson(page)
  assert.deepEqual(errors, [])
})

test.describe('mobile C course', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('learn, practice, mobile navigation and quiz', async ({ page }) => {
    test.setTimeout(120_000)
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    await mobileLesson(page)
    assert.deepEqual(errors, [])
  })
})
