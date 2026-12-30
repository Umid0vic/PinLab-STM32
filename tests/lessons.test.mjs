// Run the exact firmware sources in the lesson picker on the browser engine.
import assert from 'node:assert/strict'
import { test, before } from 'node:test'
import { unzipSync } from 'fflate'
import { lessons } from '../web/src/lessons.js'
import { roundEven } from '../engine/js/blood.mjs'
import { testRuntime } from './runtime.mjs'

const sources = new Map(lessons.map(lesson => [lesson.id, lesson.source]))
const cases = new Map()
const adcPercent = percent => roundEven(percent * 4095 / 100)
const hexByte = byte => byte.toString(16).padStart(2, '0').toUpperCase()
const text = new TextDecoder()
let runtime
before(async () => { runtime = await testRuntime() })

function includes(actual, expected) {
  assert.ok(actual.includes(expected), `Expected ${JSON.stringify(expected)} in ${JSON.stringify(actual)}`)
}

class LessonRun {
  constructor(machine) {
    this.machine = machine
    this.inputs = { adc: 0, adc3: 0, motion: false, button: false, distance: 0, tmp102: null,
      mcp3008: null, rx: '', breakpoints: [] }
    this.state = null
    this.events = []
  }

  advance(ms, changes = {}) {
    // Like the UI, send RX bytes once but hold the other inputs steady.
    Object.assign(this.inputs, changes)
    let output = ''
    this.events = []
    while (ms > 0) {
      const interval = Math.min(100, ms)
      this.state = this.machine.tick(interval, this.inputs)
      this.inputs.rx = ''
      assert.equal(this.state.error, '')
      assert.equal(this.state.stopped, false)
      output += this.state.serial
      this.events.push(...this.state.bus.map(event => [event.bus, event.detail.trim().replace(/\s+/g, ' ')]))
      ms -= interval
    }
    return output
  }

  get led() { return this.state.pins.PB0 }

  hasEvent(bus, detail) {
    assert.ok(this.events.some(([name, message]) => name === bus && message === detail),
      `Missing ${bus}: ${detail}; actual ${JSON.stringify(this.events)}`)
  }
}

async function boot(t, id, replacement) {
  let source = sources.get(id)
  assert.ok(source, `Missing lesson ${id}`)
  if (replacement) {
    includes(source, replacement[0])
    source = source.replaceAll(...replacement)
  }
  const machine = await runtime.machine(source)
  t.after(() => machine.close())
  return new LessonRun(machine)
}

function lesson(id, fn) { cases.set(id, fn) }

for (const id of ['blink', 'gpio', 'hal-blink']) {
  lesson(id, run => {
    for (const [duration, state] of [[100, 1], [500, 0], [500, 1]]) {
      run.advance(duration)
      assert.equal(run.led, state)
    }
  })
}

lesson('button', run => {
  for (const button of [false, true, false]) {
    run.advance(50, { button })
    assert.equal(run.led, Number(button))
  }
})

lesson('uart', run => {
  includes(run.advance(100), 'Send 1')
  includes(run.advance(100, { rx: '1\n' }), 'LED on')
  assert.equal(run.led, 1)
  assert.equal(run.advance(100, { rx: 'x\n' }), '')
  assert.equal(run.led, 1)
  includes(run.advance(100, { rx: '0\n' }), 'LED off')
  assert.equal(run.led, 0)
})

lesson('pot', run => {
  for (const [adc, mv] of [[0, 0], [2048, 1650], [4095, 3300]]) {
    includes(run.advance(300, { adc }), `ADC: ${adc}  |  mV: ${mv}\n`)
  }
})

lesson('light', run => {
  for (const percent of [34, 39, 40, 41, 100, 0]) {
    const result = run.advance(550, { adc: adcPercent(percent) })
    includes(result, `Light: ${percent}%  |  LED: ${percent < 40 ? 'ON' : 'OFF'}\n`)
    assert.equal(run.led, Number(percent < 40))
  }
})

lesson('temp', run => {
  for (const c of [-10, 0, 25, 29, 30, 45]) {
    const adc = roundEven((500 + 10 * c) * 4095 / 3300)
    includes(run.advance(550, { adc }), `Temperature: ${c} C\n`)
    assert.equal(run.led, Number(c >= 30))
  }
})

lesson('pwm', run => {
  for (const percent of [0, 25, 50, 100]) {
    includes(run.advance(150, { adc: adcPercent(percent) }), `Duty: ${percent}%\n`)
    assert.equal(run.state.duty, percent)
  }
})

lesson('motion', run => {
  assert.equal(run.advance(100), '')
  assert.equal(run.advance(300, { motion: true }), 'Motion events: 1\n')
  assert.equal(run.led, 1)
  assert.equal(run.advance(100, { motion: false }), '')
  assert.equal(run.led, 0)
  assert.equal(run.advance(100, { motion: true }), 'Motion events: 2\n')
})

lesson('distance', run => {
  for (const distance of [100, 30, 31, 2, 400]) {
    includes(run.advance(250, { distance }), `Distance: ${distance} cm\n`)
    assert.equal(run.led, Number(distance <= 30))
  }
})

lesson('timing', run => {
  run.advance(100)
  assert.equal(run.state.pins.PC13, 1)
  run.advance(50, { button: true })
  assert.equal(run.led, 1)
  assert.equal(run.state.pins.PC13, 1)
  run.advance(450, { button: false })
  assert.equal(run.led, 0)
  assert.equal(run.state.pins.PC13, 0)
})

lesson('systick', run => {
  includes(run.advance(100), 'Ticks: 0\n')
  assert.equal(run.led, 0)
  assert.equal(run.advance(500), '')
  assert.equal(run.led, 1)
  assert.match(run.advance(500), /Ticks: (99|100|101)\n/)
  assert.equal(run.led, 0)
})

lesson('asm', run => {
  for (const adc of [0, 255, 256, 2048, 4095]) {
    includes(run.advance(300, { adc }), `Level: ${adc >>> 8}\n`)
  }
})

lesson('porch', run => {
  // At 40% the previous crossing determines the state of the light.
  for (const [percent, motion, dark] of [
    [20, false, true], [20, true, true], [40, true, true], [45, true, true],
    [46, true, false], [40, true, false], [35, true, false], [34, true, true], [34, false, true],
  ]) {
    const result = run.advance(250, { adc: adcPercent(percent), motion })
    includes(result, dark ? 'Dark' : 'Bright')
    includes(result, motion ? 'Motion' : 'Idle')
    assert.equal(run.led, Number(dark && motion))
  }
})

lesson('hal-uart', run => {
  for (const [duration, state] of [[100, 1], [500, 0], [500, 1]]) {
    assert.equal(run.advance(duration), `LED: ${state ? 'ON' : 'OFF'}\r\n`)
    assert.equal(run.led, state)
  }
})

lesson('hal-i2c', run => {
  for (const tmp102 of [22.5, 29.9375, 30, -0.0625, -40, 125]) {
    includes(run.advance(550, { tmp102 }), `TMP102: ${tmp102.toFixed(4)} C\r\n`)
    assert.equal(run.led, Number(tmp102 >= 30))
    const word = (Math.trunc(tmp102 * 16) << 4) & 0xFFFF
    assert.deepEqual(run.events.slice(0, 2), [
      ['I2C1', '0x48 W 00'], ['I2C1', `0x48 R ${hexByte(word >>> 8)} ${hexByte(word & 255)}`],
    ])
  }
  includes(run.advance(650, { tmp102: null }), 'TMP102 read failed')
  assert.equal(run.led, 0)
  includes(run.advance(650, { tmp102: 32 }), 'TMP102: 32.0000 C')
  assert.equal(run.led, 1)
})

lesson('hal-spi', run => {
  for (const mcp3008 of [0, 511, 512, 1023]) {
    includes(run.advance(300, { mcp3008 }), `CH0: ${mcp3008}\r\n`)
    assert.equal(run.led, Number(mcp3008 >= 512))
    assert.equal(run.state.pins.PA4, 1)
    run.hasEvent('SPI1', `TX 01 80 00 RX 00 ${hexByte(mcp3008 >>> 8)} ${hexByte(mcp3008 & 255)}`)
  }
})

lesson('hal-dma', run => {
  assert.equal(run.advance(1100), 'Copy OK\r\n'.repeat(3))
  assert.equal(run.led, 1)
  assert.equal(run.events.filter(([bus, detail]) => bus === 'DMA1' && detail === 'CH1 Memory copy 4 × 4 B').length, 3)
})

lesson('hal-uart-dma', run => {
  // The completion callback toggles PB0. A missing IRQ fails the next send.
  for (const [duration, state] of [[100, 1], [500, 0], [500, 1]]) {
    assert.equal(run.advance(duration), 'USART1 via DMA\r\n')
    run.hasEvent('DMA1', 'CH4 USART1 TX 16 × 1 B')
    assert.equal(run.led, state)
  }
})

lesson('hal-adc-dma', run => {
  for (const adc of [0, 2047, 2048, 4095]) {
    includes(run.advance(300, { adc }), `ADC1: ${adc}\r\n`)
    run.hasEvent('DMA1', 'CH1 ADC1 RX 1 × 4 B')
    assert.equal(run.led, Number(adc >= 2048))
  }
})

lesson('hal-i2c-dma', run => {
  for (const tmp102 of [-0.0625, 29.9375, 30, 125]) {
    includes(run.advance(550, { tmp102 }), `I2C DMA: ${tmp102.toFixed(4)} C\r\n`)
    assert.equal(run.led, Number(tmp102 >= 30))
    run.hasEvent('DMA1', 'CH7 I2C1 RX 2 × 1 B')
  }
  includes(run.advance(650, { tmp102: null }), 'I2C DMA failed')
  run.hasEvent('I2C1', '0x48 W NACK')
  // This failed read requires restarting the board, even after reconnection.
  assert.equal(run.advance(650, { tmp102: 22.5 }), '')
  assert.deepEqual(run.events, [])
})

lesson('hal-spi-dma', run => {
  for (const mcp3008 of [0, 511, 512, 1023]) {
    includes(run.advance(300, { mcp3008 }), `SPI DMA: ${mcp3008}\r\n`)
    run.hasEvent('DMA1', 'CH2 SPI1 RX 3 × 1 B')
    run.hasEvent('DMA1', 'CH3 SPI1 TX 3 × 1 B')
    assert.equal(run.state.pins.PA4, 1)
    assert.equal(run.led, Number(mcp3008 >= 512))
  }
  includes(run.advance(300, { mcp3008: null }), 'Check SPI wiring')
  assert.equal(run.led, 0)
  includes(run.advance(300, { mcp3008: 1023 }), 'SPI DMA: 1023')
  assert.equal(run.led, 1)
})

test('curriculum covers all published lessons and complete guidance', () => {
  assert.equal(lessons.length, sources.size, 'Duplicate lesson id')
  assert.deepEqual([...cases.keys()].sort(), [...sources.keys()].sort(), 'Missing simulation test')
  for (const lesson of lessons) {
    assert.ok(lesson.answer >= 0 && lesson.answer < lesson.choices.length)
    assert.equal(new Set(lesson.choices).size, lesson.choices.length)
    assert.ok(lesson.steps.length)
    for (const field of ['description', 'challenge', 'hint', 'question', 'explanation']) assert.ok(lesson[field], `${lesson.id}: ${field}`)
  }
})

for (const [id, check] of cases) test(`lesson ${id}`, async t => check(await boot(t, id)))

test('assembly source breakpoint and instruction step', async t => {
  const run = await boot(t, 'asm')
  Object.assign(run.inputs, { adc: 2048, breakpoints: [10] })
  const initial = run.machine.tick(100, run.inputs)
  assert.equal(initial.break, true)
  assert.equal(initial.line, 10)
  const [mnemonic, ...rest] = initial.asm.split(' ')
  assert.equal(mnemonic, 'lsrs')
  const [dest, src, amount] = rest.join(' ').split(', ')
  assert.equal(amount, '#8')
  assert.equal(initial.registers[src], 2048)
  const stepped = run.machine.tick(-1, run.inputs)
  assert.equal(stepped.registers[dest], 8)
})

test('all HAL project exports contain source and target assets', async () => {
  const tools = await runtime.getTools()
  for (const [name, source] of sources) {
    if (!name.startsWith('hal-')) continue
    const project = unzipSync(tools.exportProject(source))
    assert.equal(text.decode(project['BluePill/Core/Src/main.c']), source)
    const paths = ['Makefile', 'STM32F103C8.ld', 'Core/Src/startup.c', 'Core/Inc/stm32f1xx_hal_conf.h',
      'Drivers/CMSIS/Include/core_cm3.h', 'Drivers/CMSIS/Device/ST/STM32F1xx/Source/Templates/system_stm32f1xx.c',
      ...['gpio', 'uart', 'i2c', 'spi', 'dma', 'adc'].map(mod => `Drivers/STM32F1xx_HAL_Driver/Src/stm32f1xx_hal_${mod}.c`)]
    for (const path of paths) assert.ok(project[`BluePill/${path}`]?.length, `Missing ${name}: ${path}`)
  }
})

test('reject simulator-only firmware exports', async () => {
  const tools = await runtime.getTools()
  for (const source of [sources.get('light'), '#include "lab.h"\n' + sources.get('hal-i2c')]) {
    assert.throws(() => tools.exportProject(source), /lab\.h/)
  }
})

test('DMA destination increment experiment detects mismatch', async t => {
  const run = await boot(t, 'hal-dma', ['DMA_MINC_ENABLE', 'DMA_MINC_DISABLE'])
  assert.equal(run.advance(100), 'Mismatch\r\n')
  assert.equal(run.led, 0)
})

for (const bus of ['i2c', 'spi']) {
  test(`${bus.toUpperCase()} DMA completion timeout`, async t => {
    const run = await boot(t, `hal-${bus}-dma`, ['result = HAL_OK;', 'result = HAL_BUSY;'])
    assert.equal(run.advance(60, { tmp102: 20, mcp3008: 42 }), '')
    includes(run.advance(80), `${bus.toUpperCase()} DMA failed`)
    if (bus === 'spi') assert.equal(run.state.pins.PA4, 1)
  })
}
