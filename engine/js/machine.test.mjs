import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createCompiler } from '../../experiments/browser-compiler/compiler.mjs'
import { collectSupport } from '../../experiments/browser-compiler/support.mjs'
import { cLessons } from '../../web/src/cLessons.js'
import { createMachineRuntime, FLASH, FLASH_SIZE, SRAM, RAM_SIZE } from './machine.mjs'
import { parseLoadSegments } from './elf.mjs'

const unicornRequire = createRequire(new URL('../../experiments/browser-runtime/package.json', import.meta.url))
const capstoneRequire = createRequire(new URL('../../experiments/browser-app/package.json', import.meta.url))
const createUnicorn = unicornRequire('@alexaltea/unicorn-js/arm')
const createCapstone = capstoneRequire('@alexaltea/capstone-js')
const capstoneWasmUrl = join(dirname(capstoneRequire.resolve('@alexaltea/capstone-js')), 'capstone.wasm')
const wasmBytes = await readFile(new URL('../blood/peripherals.wasm', import.meta.url))
const support = await collectSupport()
support['compiler_rt.o'] = gunzipSync(await readFile(new URL('../../experiments/browser-compiler/runtime/compiler_rt.o.gz', import.meta.url)))
const compiler = createCompiler({ support })

async function makeRuntime() {
  const { instance } = await WebAssembly.instantiate(wasmBytes)
  instance.exports.__wasm_call_ctors?.()
  return createMachineRuntime({ createUnicorn, createCapstone, capstoneWasmUrl, model: instance.exports })
}
const runtime = await makeRuntime()

async function compiled(source, files = null, use = runtime) {
  const { elf, warnings } = await compiler.compile(source, files)
  return use.fromElf(elf, warnings)
}

async function withProgram(body, check, prelude = '') {
  const machine = await compiled(`#include "lab.h"\n${prelude}\nint main(void) {\n${body}\nreturn 0;\n}`)
  try { check(machine) } finally { machine.close() }
}

function image(...instructions) {
  const bytes = new Uint8Array(8 + 2 * instructions.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, SRAM + RAM_SIZE, true)
  view.setUint32(4, FLASH + 9, true)
  for (const [i, instruction] of instructions.entries()) view.setUint16(8 + i * 2, instruction, true)
  return bytes
}

test('initialized .data and zeroed storage', async () => {
  await withProgram(`serialBegin(9600);
    char label[] = "Initialized and zeroed storage: ";
    serialPrint(label); serialPrintInt(value + blank);`, machine => {
    const state = machine.tick(10, {})
    assert.equal(state.error, '')
    assert.equal(state.stopped, true)
    assert.equal(state.serial, 'Initialized and zeroed storage: 42')
    assert.equal(machine.tick(10, {}).serial, '')
  }, 'volatile int value = 42; volatile int blank;')
})

test('software float and 64-bit division', async () => {
  await withProgram(`serialBegin(115200);
    int raw = analogRead(PA3);
    volatile float f = raw / 2.0f;
    volatile double g = raw * 3.125;
    volatile uint64_t z = 123456789012ULL;
    serialPrintInt((int)(g - f)); serialWrite(' '); serialPrintInt(z / raw);`, machine => {
    const state = machine.tick(50, { adc3: 2048 })
    assert.equal(state.error, '')
    assert.equal(state.stopped, true)
    assert.equal(state.serial, `5376 ${123456789012n / 2048n}`)
  })
})

test('GPIO clock gate and BSRR', async () => {
  await withProgram(`GPIOB->CRL = 0x22222222;
    RCC->APB2ENR = RCC_APB2ENR_IOPBEN;
    GPIOB->ODR = 3; delay(10);
    GPIOB->CRL = 0x22222222;
    GPIOB->BSRR = (1u << 16) | (1u << 2); delay(10);
    GPIOB->BRR = 1u << 1;`, machine => {
    const a = machine.tick(1, {})
    assert.equal(a.pins.PB0, 0)
    assert.equal(a.pins.PC13, 1)
    assert.equal(a.apb.GPIOB_ODR, 3)
    const b = machine.tick(10, {})
    assert.deepEqual([b.pins.PB0, b.pins.PB1, b.pins.PB2], [0, 1, 1])
    assert.equal(machine.tick(10, {}).apb.GPIOB_ODR, 4)
  })
})

test('Cortex-M3 bit-band aliases', async () => {
  await withProgram(`pinMode(PB0, OUTPUT); pinMode(PB1, OUTPUT); digitalWrite(PB1, HIGH);
    volatile uint32_t *pb0 = (volatile uint32_t *)0x42218180u;
    *pb0 = 1;
    volatile uint32_t *flags = (volatile uint32_t *)0x20000100u;
    volatile uint32_t *bit = (volatile uint32_t *)0x22002038u;
    *flags = 5; *bit = *pb0;
    serialBegin(9600); serialPrintInt(*flags); serialWrite(' '); serialPrintInt(*bit);`, machine => {
    const state = machine.tick(10, {})
    assert.equal(state.apb.GPIOB_ODR, 3)
    assert.equal(state.serial, '16389 1')
  })
})

test('PA3 ADC, UART RX and timestamps', async () => {
  await withProgram(`serialBegin(115200);
    serialPrintInt(analogRead(PA0)); serialWrite(' ');
    serialPrintInt(analogRead(PA3)); serialWrite(' ');
    serialPrintInt(serialRead()); serialWrite(' '); serialPrintInt(serialRead());`, machine => {
    assert.equal(machine.tick(10, { adc: 123, adc3: 456, rx: 'A' }).serial, '123 456 65 -1')
  })
  await withProgram(String.raw`serialBegin(9600); serialPrint("A\n\r\n");
    delay(10); serialPrint("B"); delay(5); serialPrint("C\n");
    delay(15); serialPrint("D"); delay(10); serialPrint("E\n");`, machine => {
    const a = machine.tick(35, {})
    assert.equal(a.serial, 'A\n\r\nBC\nD')
    assert.deepEqual(a.serialTimes, [0, 10, 30])
    const b = machine.tick(10, {})
    assert.equal(b.serial, 'E\n')
    assert.deepEqual(b.serialTimes, [40])
    assert.deepEqual(machine.tick(10, {}).serialTimes, [])
  })
})

test('ultrasonic timeout and PWM clamp', async () => {
  await withProgram('serialBegin(115200); serialPrintInt(distanceCm()); pwmWrite(PB0, 153); delay(500);', machine => {
    let state, serial = ''
    for (let i = 0; i < 10; i++) {
      state = machine.tick(100, { distance: 0 })
      serial += state.serial
      if (state.time >= 100 || state.stopped) break
    }
    assert.equal(serial, '-1')
    assert.equal(state.duty, 100)
    assert.equal(state.pwmHz, 1000)
  })
})

test('SysTick preemption and short period rejection', async () => {
  await withProgram(`SysTick->LOAD = 7999; SysTick->CTRL = 7; delay(20);
    serialBegin(9600); serialPrintInt(count);`, machine => {
    assert.equal(machine.tick(30, {}).serial, '20')
  }, 'volatile int count; void SysTick_Handler(void) { count++; }')
  await withProgram('SysTick->LOAD = 4; SysTick->CTRL = 7; delay(10);', machine => {
    assert.match(machine.tick(10, {}).error, /1 ms/)
  })
})

test('breakpoint resume on the same line', async () => {
  await withProgram('while (1) {\n    delay(10);\n}', machine => {
    const options = { breakpoints: [5] }
    let state
    for (let n = 0; n < 3; n++) {
      state = machine.tick(100, options)
      assert.equal(state.break, true)
      assert.equal(state.line, 5)
      assert.equal(state.time, n * 10)
    }
    const stepped = machine.tick(-1, options)
    assert.equal(stepped.break, false)
    assert.notEqual(stepped.registers.pc, state.registers.pc)
  })
})

test('real DWARF breakpoint and Thumb call walkthrough', async () => {
  const lesson = cLessons.find(lesson => lesson.id === 'c-registers')
  const machine = await compiled(lesson.source)
  try {
    let state = machine.tick(100, { breakpoints: [9] })
    assert.equal(state.break, true)
    assert.equal(state.line, 9)
    assert.match(state.asm, /^bl #/)
    assert.equal(state.registers.r0, 42)
    assert.equal(state.registers.r1, 7)
    for (const instruction of ['subs r0, r0, r1', 'bx lr']) {
      for (let i = 0; i < 16 && state.asm !== instruction; i++) {
        const previous = state.registers.pc
        state = machine.tick(-1, { breakpoints: [9] })
        assert.notEqual(state.registers.pc, previous)
      }
      assert.equal(state.asm, instruction)
      const previous = state.registers.pc
      state = machine.tick(-1, { breakpoints: [9] })
      assert.notEqual(state.registers.pc, previous)
      assert.equal(state.registers.r0, 35)
    }
    assert.equal(state.line, 9)
    state = machine.tick(100, {})
    assert.equal(state.serial, '35\n')
    assert.equal(state.stopped, true)
  } finally { machine.close() }
})

test('watchdog allows the server to respond to runaway firmware', async () => {
  await withProgram('while (1) {}', machine => {
    for (let i = 0; i < 2; i++) {
      const state = machine.tick(10, {})
      assert.equal(state.stopped, false)
      assert.equal(state.error, '')
    }
    assert.equal(machine.tick(0, {}).time, 20)
  })
})

test('raw Thumb instruction and unsupported SVC', () => {
  const machine = runtime.fromBinary(image(0x201c, 0xdf01))
  try {
    assert.match(machine.tick(0, {}).asm, /^movs/)
    const state = machine.tick(-1, {})
    assert.equal(state.registers.r0, 28)
    assert.equal(state.registers.pc, FLASH + 10)
    assert.equal(state.line, 0)
    assert.match(machine.tick(10, {}).error, /SVC/)
  } finally { machine.close() }
})

test('invalid raw firmware vectors are rejected', () => {
  const good = image(0xe7fe)
  for (const bytes of [new Uint8Array(), new Uint8Array(FLASH_SIZE+1), good.subarray(0, 9)]) {
    assert.throws(() => runtime.fromBinary(bytes))
  }
  for (const [offset, value] of [[0, 0x70000000], [0, SRAM+1], [4, FLASH+8], [4, FLASH+11]]) {
    const bytes = good.slice()
    new DataView(bytes.buffer).setUint32(offset, value, true)
    assert.throws(() => runtime.fromBinary(bytes))
  }
})

test('HAL flash image boots using physical load addresses', async () => {
  const source = await readFile(new URL('../../examples/15-hal-blink.c', import.meta.url), 'utf8')
  const { elf } = await compiler.compile(source)
  const bytes = new Uint8Array(FLASH_SIZE).fill(0xff)
  for (const segment of parseLoadSegments(elf).segments) {
    if (segment.fileSize) bytes.set(segment.data, segment.physicalAddress - FLASH)
  }
  const machine = runtime.fromBinary(bytes)
  try {
    assert.equal(machine.tick(0, {}).registers.sp, SRAM + RAM_SIZE)
    const levels = new Set()
    for (let i = 0; i < 12; i++) {
      const state = machine.tick(100, {})
      assert.equal(state.error, '')
      assert.equal(state.line, 0)
      levels.add(state.pins.PB0)
    }
    assert.deepEqual([...levels].sort(), [0, 1])
  } finally { machine.close() }
})

const examples = [
  ['17-hal-i2c.c', /TMP102: 30\.0000 C/],
  ['18-hal-spi.c', /CH0: 512/],
  ['19-hal-dma.c', /Copy OK/],
  ['20-hal-uart-dma.c', /USART1 via DMA/],
  ['21-hal-adc-dma.c', /ADC1: 2048/],
  ['22-hal-i2c-dma.c', /I2C DMA: 30\.0000 C/],
  ['23-hal-spi-dma.c', /SPI DMA: 512/],
]
for (const [name, expected] of examples) {
  test(`HAL firmware: ${name}`, async () => {
    const machine = await compiled(await readFile(new URL(`../../examples/${name}`, import.meta.url), 'utf8'))
    try {
      let serial = ''
      let state
      for (let i = 0; i < 100; i++) {
        state = machine.tick(100, { adc: 2048, tmp102: 30, mcp3008: 512 })
        assert.equal(state.error, '')
        serial += state.serial
        if (state.time >= 1200 || state.stopped) break
      }
      assert.ok(state.time >= 1200)
      assert.match(serial, expected)
    } finally { machine.close() }
  })
}

test('unmapped memory fault and fresh-runtime recovery', async () => {
  const faultRuntime = await makeRuntime()
  // ldr r0, [pc, #0]; ldr r0, [r0]; .word 0x60000000
  const faulty = faultRuntime.fromBinary(image(0x4800, 0x6800, 0, 0x6000))
  try {
    let failed = false
    try {
      const state = faulty.tick(10, {})
      failed = state.stopped && state.error.includes('60000000')
    } catch (error) {
      failed = Boolean(faultRuntime.getFatalError()) || faulty.error.includes('60000000')
    }
    assert.ok(failed, 'Fault must stop the invalid firmware or invalidate its worker.')
  } finally { faulty.close() }
  const recovered = await makeRuntime()
  const machine = await compiled('#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Recovered!"); return 0; }', null, recovered)
  try {
    const state = machine.tick(100, {})
    assert.equal(state.serial, 'Recovered!')
    assert.equal(state.error, '')
    assert.equal(state.stopped, true)
    assert.equal(recovered.getFatalError(), null)
  } finally { machine.close() }
})
