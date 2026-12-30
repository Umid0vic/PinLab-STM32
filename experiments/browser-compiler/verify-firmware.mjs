// Execute compiler-generated ARM firmware with the JavaScript simulator.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { testRuntime } from '../../tests/runtime.mjs'

const EXPECTED = {
  '17-hal-i2c.c.elf': 'TMP102: 30.0000 C',
  '18-hal-spi.c.elf': 'CH0: 600',
  '19-hal-dma.c.elf': 'Copy OK',
  '20-hal-uart-dma.c.elf': 'USART1 via DMA',
  '21-hal-adc-dma.c.elf': 'ADC1: 4000',
  '22-hal-i2c-dma.c.elf': 'I2C DMA: 30.0000 C',
  '23-hal-spi-dma.c.elf': 'SPI DMA: 600',
  'arithmetic.elf': '5 1250000000\n',
}
const HIGH = new Set(['01-blink.c.elf', '02-button.c.elf', '15-hal-blink.c.elf'])

async function main(directory) {
  if (!directory) throw Error('Specify the ELF fixture directory. Generate it with PINLAB_COMPILER_TEST_DIR first.')
  const firmware = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.elf')).map(entry => entry.name).sort()
  assert.ok(firmware.length >= 24, 'Generate the 23 numbered lessons and the arithmetic example first.')
  const { runtime } = await testRuntime()
  for (const name of firmware) {
    const machine = runtime.fromElf(await readFile(join(directory, name)))
    try {
      const frame = machine.tick(100, { button: true, tmp102: 30, adc: 4000, mcp3008: 600 })
      assert.equal(frame.error, '', `${name}: ${frame.error}`)
      if (Object.hasOwn(EXPECTED, name)) assert.ok(frame.serial.includes(EXPECTED[name]), `${name}: ${frame.serial}`)
      if (HIGH.has(name)) assert.equal(frame.pins.PB0, 1, name)
      console.log(`${name}: OK`)
    } finally {
      machine.close()
    }
  }
}

try {
  await main(process.argv[2])
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
