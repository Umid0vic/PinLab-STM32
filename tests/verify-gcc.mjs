// Build each exported HAL project with Arm GCC and simulate its flash image.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { unzipSync } from 'fflate'
import { halLessons } from '../web/src/halLessons.js'
import { flashBytes } from '../engine/js/firmware.mjs'
import { testRuntime } from './runtime.mjs'

const INPUTS = { tmp102: 26.5, mcp3008: 724, adc: 3333 }
// PB0 at 100 and 600 ms, followed by the complete UART lines.
const EXPECTED = {
  'hal-blink': [[1, 0], []],
  'hal-uart': [[1, 0], ['LED: ON', 'LED: OFF']],
  'hal-i2c': [[0, 0], ['TMP102: 26.5000 C', 'TMP102: 26.5000 C']],
  'hal-spi': [[1, 1], ['CH0: 724', 'CH0: 724', 'CH0: 724']],
  'hal-dma': [[1, 1], ['Copy OK', 'Copy OK']],
  'hal-uart-dma': [[1, 0], ['USART1 via DMA', 'USART1 via DMA']],
  'hal-adc-dma': [[1, 1], ['ADC1: 3333', 'ADC1: 3333', 'ADC1: 3333']],
  'hal-i2c-dma': [[0, 0], ['I2C DMA: 26.5000 C', 'I2C DMA: 26.5000 C']],
  'hal-spi-dma': [[1, 1], ['SPI DMA: 724', 'SPI DMA: 724', 'SPI DMA: 724']],
}

function requireTool(tool) {
  const result = spawnSync(tool, ['--version'], { stdio: 'ignore' })
  if (result.error || result.status !== 0) throw Error(`Missing or unusable tool on PATH: ${tool}`)
}

async function build(tools, source, sample = false) {
  const work = await mkdtemp(join(tmpdir(), 'pinlab-gcc-'))
  try {
    const files = unzipSync(sample ? tools.sampleProject() : tools.exportCube(source))
    // This ZIP comes from PinLab's own export. Keep the extraction within the
    // temporary directory even if a future archive contains extra files.
    for (const [name, data] of Object.entries(files)) {
      const path = resolve(work, name)
      const inside = relative(work, path)
      if (!inside.startsWith(`BluePill${sep}`) || inside.split(sep).includes('..')) {
        throw Error(`Unexpected exported path: ${name}`)
      }
      if (name.endsWith('/')) {
        await mkdir(path, { recursive: true })
      } else {
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, data)
      }
    }
    const root = join(work, 'BluePill')
    assert.deepEqual(await readFile(join(root, 'Core/Src/main.c')), Buffer.from(source), 'Export changed main.c')
    const result = spawnSync('make', ['-j3', '-s'], { cwd: root, stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw Error(`Arm GCC build failed with status ${result.status}.`)
    const elf = await readFile(join(root, 'build/bluepill.elf'))
    const hex = await readFile(join(root, 'build/bluepill.hex'))
    assert.deepEqual(flashBytes(elf, 'elf'), flashBytes(hex, 'hex'), 'Mismatched ELF and HEX load images')
    return elf
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

function simulate(runtime, elf) {
  const board = runtime.fromBinary(flashBytes(elf, 'elf'))
  try {
    let serial = '', first = null
    for (let iteration = 0; iteration < 60; iteration++) {
      const state = board.tick(100, INPUTS)
      if (state.stopped || state.error) throw Error(state.error || 'Board stopped unexpectedly')
      serial += state.serial
      if (first === null && state.time >= 100) first = state.pins.PB0
      if (state.time >= 600) {
        const lines = serial.split(/\r\n|\n|\r/)
        if (lines.at(-1) === '') lines.pop()
        return [[first, state.pins.PB0], lines]
      }
    }
    throw Error('Board did not reach 600 ms')
  } finally {
    board.close()
  }
}

async function main() {
  for (const tool of ['make', 'arm-none-eabi-gcc', 'arm-none-eabi-objcopy', 'arm-none-eabi-size']) requireTool(tool)
  assert.deepEqual(halLessons.map(lesson => lesson.id).sort(), Object.keys(EXPECTED).sort(), 'Update EXPECTED to cover the HAL lesson set')
  const { runtime, getTools } = await testRuntime()
  const tools = await getTools()
  const demo = tools.importProject(tools.sampleProject())
  assert.deepEqual(simulate(runtime, await build(tools, demo.source, true)), [[1, 0], ['LED ON', 'LED OFF']], 'Unexpected multi-file CubeIDE sample behavior')
  console.log('PASS CubeIDE sample')
  for (const { id, source } of halLessons) {
    console.log(`Building ${id}`)
    assert.deepEqual(simulate(runtime, await build(tools, source)), EXPECTED[id], id)
    console.log(`PASS ${id}`)
  }
}

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
