// Check an STM32F103C8 flash image locally, optionally program it via ST-LINK.
import { createHash } from 'node:crypto'
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const FLASH = 0x08000000, SIZE = 64 * 1024
const SRAM = 0x20000000, RAM_SIZE = 20 * 1024
const usage = `Usage: node flash_bluepill.mjs [bluepill.bin] [--flash] [--cli <path>] [--serial <number>]

Check the image and its SHA-256 manifest. The default dry run does not access a device.
Use --flash to write through STM32CubeProgrammer, verify the image and reset the target.`

function validateImage(image) {
  if (image.length < 8 || image.length > SIZE) {
    throw Error('Expected an STM32F103C8 image of 8 to 65536 bytes starting at 0x08000000.')
  }
  const sp = image.readUInt32LE(0), reset = image.readUInt32LE(4)
  if (!(SRAM < sp && sp <= SRAM + RAM_SIZE) || sp % 4) {
    throw Error('The initial stack pointer must be aligned inside STM32F103C8 SRAM.')
  }
  if (!(reset & 1) || !(FLASH + 8 <= reset - 1 && reset - 1 <= FLASH + image.length - 2)) {
    throw Error('The reset vector must point to a Thumb instruction inside the flash image.')
  }
  return [sp, reset]
}

function readImage(path) {
  const file = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(SIZE + 1)
    let used = 0
    while (used < buffer.length) {
      const count = readSync(file, buffer, used, buffer.length - used, null)
      if (!count) break
      used += count
    }
    return buffer.subarray(0, used)
  } finally {
    closeSync(file)
  }
}

const address = number => '0x' + number.toString(16).padStart(8, '0').toUpperCase()

export function main(args = process.argv.slice(2), run = spawnSync, log = console.log) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    flash: { type: 'boolean' }, cli: { type: 'string', default: 'STM32_Programmer_CLI' },
    serial: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) {
    log(usage)
    return 0
  }
  if (positionals.length > 1) throw Error(usage)
  const path = positionals[0] || 'bluepill.bin'
  if (extname(path).toLowerCase() !== '.bin') throw Error('Choose the raw .bin file. Use CubeProgrammer directly for HEX or ELF.')
  const image = readImage(path)
  const [sp, reset] = validateImage(image)
  const digest = createHash('sha256').update(image).digest('hex')
  const manifest = path.slice(0, -4) + '.sha256'
  if (existsSync(manifest) && readFileSync(manifest, 'utf8').trim() !== digest) {
    throw Error('This file differs from the simulator image. Export a fresh copy or check your build.')
  }
  log(`${basename(path)}   ${image.length} bytes at ${address(FLASH)}`)
  log(`Initial SP ${address(sp)}   Reset vector ${address(reset)}`)
  log(`SHA-256 ${digest}`)
  if (!values.flash) {
    log('Dry run complete. No device accessed. Verify the chip and wiring before using --flash.')
    return 0
  }
  const connection = ['-c', 'port=SWD', 'freq=1000']
  if (values.serial) {
    if (!/^[A-Za-z0-9]+$/.test(values.serial)) throw Error('Specify an alphanumeric probe serial number.')
    connection.push('sn=' + values.serial)
  }
  // Pass arguments directly to the ST tool. No shell, project script, option
  // byte change or mass-erase command is part of this helper.
  const result = run(values.cli, [...connection, '-w', resolve(path), '0x08000000', '-v', '-rst'], { stdio: 'inherit' })
  if (result.error?.code === 'ENOENT') {
    throw Error('Install STM32CubeProgrammer and set --cli to its STM32_Programmer_CLI executable.')
  }
  if (result.error) throw result.error
  return result.status ?? 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
