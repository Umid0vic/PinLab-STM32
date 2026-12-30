import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { highWord, lowWord } from './blood.mjs'
import { RCC, CFGR } from './clocks.mjs'
import { ADC, USART, DMA1, AHBENR, CHANNELS } from './dma.mjs'
import { I2C1, I_DR, SR1, SR2, SPI1, S_DR } from './serial-bus.mjs'
import { Peripherals, APB1, APB2, GPIOA, GPIOB, TIM3, ISER, ISPR, IABR, SYSTICK } from './peripherals.mjs'

const model = new WebAssembly.Instance(new WebAssembly.Module(
  readFileSync(new URL('../blood/peripherals.wasm', import.meta.url)),
)).exports
model.__wasm_call_ctors?.()

function board() {
  const result = new Peripherals(model)
  result.write(APB1, 0x200002)
  result.write(APB2, 0x521C)
  result.write(AHBENR, 1)
  return result
}

test('Blood ABI preserves unsigned addresses and 64-bit time', () => {
  const words = model.dma_transfer_addresses(0, 0xFFFFFFFF, 0xFFFFFFFF, 0, 0)
  assert.equal(lowWord(words), 0xFFFFFFFF)
  assert.equal(highWord(words), 0xFFFFFFFF)
  assert.equal(model.dma_width_mask(4) >>> 0, 0xFFFFFFFF)
  assert.equal(model.timer_counter(0, 1, 4294967796n, 8_000_000, 7, 999), 796)
})

test('clock tree, SysTick deadline and NVIC high interrupt word', () => {
  const b = board()
  b.write(CFGR, 2 | (7 << 18) | (4 << 8) | 0x10000)
  b.write(RCC, 0x1000000)
  assert.equal(b.clocks.hclk, 72_000_000)
  assert.equal(b.clocks.pclk1, 36_000_000)
  assert.equal(b.clocks.tim3, 72_000_000)
  b.write(SYSTICK + 4, 71999)
  b.write(SYSTICK, 7)
  assert.equal(b.systickAt, 1000)
  b.advance(500)
  assert.equal(b.read(SYSTICK + 8), 35999)
  b.advance(1000)
  assert.equal(b.nextException(), 15)
  assert.equal(b.read(SYSTICK), 65543)
  assert.equal(b.read(SYSTICK), 7)
  b.enterIrq(15)
  assert.equal(b.nextException(), null)
  b.advance(2500)
  assert.equal(b.systickAt, 3000)
  assert.equal(b.nextException(), 15)
  b.enterIrq(15)
  b.write(ISER + 4, 0x80000000)
  b.write(ISPR + 4, 0x80000000)
  assert.equal(b.nextException(), 79)
  b.enterIrq(79)
  assert.equal(b.read(IABR + 4), 0x80000000)
  assert.equal(b.nextException(), null)
  b.leaveIrq()
  assert.equal(b.read(IABR + 4), 0)
})

test('GPIO input pull, external patch and HC-SR04 echo cache', () => {
  const b = board()
  b.write(GPIOA, 8 << 4, 15 << 4)
  b.write(GPIOA + 16, 1 << 1)
  b.inputs({ patches: { PA1: 0 }, distance: 50 })
  assert.equal(b.read(GPIOA + 8) & 2, 0)
  b.inputs({ patches: {}, distance: 50 })
  assert.equal(b.read(GPIOA + 8) & 2, 2)
  b.write(GPIOB, 3 << 24, 15 << 24)
  b.write(GPIOB + 16, 1 << 6)
  b.advance(10)
  b.write(GPIOB + 16, 1 << (16 + 6))
  assert.equal(b.read(GPIOB + 8) & 128, 0)
  b.advance(210)
  for (let i = 0; i < 10; i++) assert.equal(b.read(GPIOB + 8) & 128, 128)
  b.advance(3110)
  assert.equal(b.read(GPIOB + 8) & 128, 0)
})

test('TIM3 PWM duty and pin change with virtual time', () => {
  const b = board()
  b.write(GPIOB, 11, 15)
  b.write(TIM3 + 40, 7)
  b.write(TIM3 + 44, 999)
  b.write(TIM3 + 60, 250)
  b.write(TIM3 + 28, 96)
  b.write(TIM3 + 32, 256)
  b.write(TIM3, 1)
  const frame = b.snapshot()
  assert.equal(frame.duty, 25)
  assert.equal(frame.pwmHz, 1000)
  assert.equal(frame.drivers.PB0, 'pwm')
  assert.equal(frame.pins.PB0, 1)
  b.advance(250)
  assert.equal(b.snapshot().pins.PB0, 0)
  b.advance(1000)
  assert.equal(b.snapshot().pins.PB0, 1)
})

test('ADC regular sequence consumes external analog pin values', () => {
  const b = board()
  b.inputs({ patches: { PB1: 3000, PA0: 42 } })
  b.write(ADC + 4, 256)
  b.write(ADC + 44, 1 << 20)
  b.write(ADC + 52, 9)
  b.write(ADC + 8, 0x400003)
  assert.equal(b.read(ADC + 76), 3000)
  assert.equal(b.read(ADC + 76), 42)
  assert.equal(b.read(ADC + 76), 3000)
})

test('UART UTF-8 receive, transmit text, and trace timestamps', () => {
  const b = board()
  b.write(USART + 12, 0x200C)
  b.write(USART + 8, 833)
  b.inputs({ rx: 'é\uD800x' })
  assert.equal(b.read(USART), 0xE0)
  assert.deepEqual(Array.from({ length: 4 }, () => b.read(USART + 4)), [0xC3, 0xA9, 0x3F, 0x78])
  assert.equal(b.read(USART), 0xC0)
  b.advance(1000)
  for (const byte of [0xEF, 0xBB, 0xBF, 0xFF, 10]) b.write(USART + 4, byte)
  b.advance(3000)
  b.write(USART + 4, 65)
  const frame = b.snapshot()
  assert.equal(frame.serial, '\uFEFF\uFFFD\nA')
  assert.deepEqual(frame.serialTimes, [1, 3])
  assert.equal(b.snapshot().serial, '')
})

test('I2C TMP102 repeated start returns signed temperature bytes', () => {
  const b = board()
  b.inputs({ tmp102: -8.125 })
  b.write(I2C1, 0x101)
  b.write(I_DR, 0x90)
  assert.equal(b.read(SR1), 2)
  assert.equal(b.read(SR2), 7)
  b.write(I_DR, 0)
  b.write(I2C1, 0x501)
  b.write(I_DR, 0x91)
  assert.equal(b.read(SR1), 2)
  assert.equal(b.read(SR2), 3)
  assert.equal(b.read(I_DR), 0xF7)
  assert.equal(b.read(I_DR), 0xE0)
  assert.deepEqual(b.snapshot().bus.map(message => message.detail), ['0x48 W  00', '0x48 R  F7 E0'])
})

test('SPI MCP3008 honors chip select and reports disconnected replies', () => {
  const b = board()
  b.inputs({ mcp3008: 755 })
  b.write(GPIOA, 3 << 16, 15 << 16)
  b.write(SPI1, 0x40)
  const command = [1, 0x80, 0]
  function readCode() {
    return command.map(byte => {
      b.write(S_DR, byte)
      return b.read(S_DR)
    })
  }
  assert.deepEqual(readCode(), [0, 2, 243])
  assert.equal(b.snapshot().bus[0].detail, 'TX 01 80 00  RX 00 02 F3')
  b.inputs({ mcp3008: null })
  assert.deepEqual(readCode(), [255, 255, 255])
  assert.match(b.snapshot().bus[0].detail, /disconnected$/)
})

test('DMA copies bytes, reports completion and rejects MMIO destinations', () => {
  const b = board()
  const memory = new Map()
  const cpu = {
    mem_read: (addr, size) => Uint8Array.from({ length: size }, (_, i) => memory.get(addr + i) ?? ((addr + i) & 255)),
    mem_write: (addr, data) => data.forEach((value, i) => memory.set(addr + i, value)),
  }
  const channel = CHANNELS[0]
  b.write(ISER, 1 << 11)
  b.write(channel + 4, 4)
  b.write(channel + 8, 0x08000000)
  b.write(channel + 12, 0x20000000)
  b.write(channel, 0x40C3)
  b.dma.service(cpu)
  assert.deepEqual([...cpu.mem_read(0x20000000, 4)], [0, 1, 2, 3])
  assert.equal(b.read(DMA1), 7)
  assert.equal(b.nextException(), 27)
  assert.equal(b.dma.active.size, 0)
  assert.match(b.snapshot().bus[0].detail, /Memory copy  4 × 1 B/)
  b.write(DMA1 + 4, 1)
  assert.equal(b.read(DMA1), 0)
  b.write(channel, 0)
  b.write(channel + 4, 4)
  b.write(channel + 12, 0x40000000)
  b.write(channel, 0x4001)
  b.dma.service(cpu)
  assert.equal(b.read(DMA1), 9)
  assert.match(b.snapshot().bus[0].detail, /destination outside SRAM/)
})
