// Bounded binary, ELF32 and Intel HEX imports for the STM32F103C8.
import { parseLoadSegments } from './elf.mjs'
import { asBytes, packProjectArchive } from './project-zip.mjs'

export const FLASH = 0x08000000
export const SIZE = 64 * 1024
export const SRAM = 0x20000000
export const RAM_SIZE = 20 * 1024
const MAX_ELF = 16 * 1024 * 1024

export function validateImage(image) {
  if (!(image instanceof Uint8Array) || image.length < 8 || image.length > SIZE) {
    throw Error('Expected an STM32F103C8 image of 8 to 65536 bytes starting at 0x08000000.')
  }
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength)
  const sp = view.getUint32(0, true), reset = view.getUint32(4, true)
  if (!(SRAM < sp && sp <= SRAM + RAM_SIZE) || sp % 4) {
    throw Error('The initial stack pointer must be aligned inside STM32F103C8 SRAM.')
  }
  if (!(reset & 1) || !(FLASH + 8 <= reset - 1 && reset - 1 <= FLASH + image.length - 2)) {
    throw Error('The reset vector must point to a Thumb instruction inside the flash image.')
  }
  return [sp, reset]
}

function place(image, used, address, data) {
  const lo = address - FLASH, hi = lo + data.length
  if (!(0 <= lo && lo < hi && hi <= SIZE)) {
    throw Error('The image must fit in 64 KiB of main flash starting at 0x08000000.')
  }
  if (used.subarray(lo, hi).includes(1)) throw Error('Overlapping load ranges in the firmware image.')
  image.set(data, lo)
  used.fill(1, lo, hi)
}

function readELF(data, image, used) {
  // Only process the program table. In particular, imported executables need
  // no symbols, debug sections, or section table at all.
  for (const segment of parseLoadSegments(data).segments) {
    const { type, address, physicalAddress, fileSize, memorySize } = segment
    if (type !== 1 || (!fileSize && !memorySize)) continue
    if (!((FLASH <= address && address + memorySize <= FLASH + SIZE) ||
          (SRAM <= address && address + memorySize <= SRAM + RAM_SIZE))) {
      throw Error('A program segment exceeds the STM32F103C8 memory map.')
    }
    if (fileSize > memorySize) throw Error('The ELF contains an invalid load segment.')
    if (fileSize) place(image, used, physicalAddress, segment.data)
  }
}

function parseHexDigits(line, number) {
  const digits = line.slice(1)
  if (!/^(?:[ \t\f\v]*[0-9a-f]{2})*[ \t\f\v]*$/i.test(digits)) {
    throw Error(`Invalid Intel HEX digits on line ${number}.`)
  }
  const compact = digits.replace(/[ \t\f\v]/g, '')
  return Uint8Array.from(compact.match(/../g) || [], byte => parseInt(byte, 16))
}

function readHex(data, image, used) {
  if (data.length > 1024 * 1024) throw Error('HEX file exceeds 1 MiB.')
  let base = 0, end = false
  const lines = new TextDecoder('windows-1252').decode(data).split(/\r\n|\n|\r/)
  for (const [index, line] of lines.entries()) {
    const number = index + 1
    if (/^[ \t\f\v]*$/.test(line)) continue
    if (end || !line.startsWith(':') || line.length > 521) throw Error(`Unexpected Intel HEX data on line ${number}.`)
    const record = parseHexDigits(line, number)
    if (record.length < 5 || record[0] + 5 !== record.length || (record.reduce((sum, byte) => sum + byte, 0) & 255)) {
      throw Error(`Check the Intel HEX length and checksum on line ${number}.`)
    }
    const address = record[1] * 256 + record[2], kind = record[3], block = record.subarray(4, -1)
    if (kind === 0) place(image, used, base + address, block)
    else if (kind === 1 && !block.length && !address) end = true
    else if ((kind === 2 || kind === 4) && block.length === 2 && !address) {
      base = (block[0] * 256 + block[1]) * (kind === 2 ? 16 : 65536)
    } else if (!((kind === 3 || kind === 5) && block.length === 4 && !address)) {
      throw Error(`Unsupported Intel HEX record on line ${number}.`)
    }
  }
  if (!end) throw Error('Missing Intel HEX end-of-file record.')
}

export function flashBytes(data, kind) {
  if (!(data instanceof Uint8Array) || data.length > MAX_ELF) throw Error('Firmware file exceeds 16 MiB.')
  if (kind === 'bin') {
    validateImage(data)
    return data
  }
  if (kind !== 'elf' && kind !== 'hex') throw Error('Choose .elf, .hex or .bin firmware.')
  const image = new Uint8Array(SIZE).fill(255), used = new Uint8Array(SIZE)
  if (kind === 'elf') readELF(data, image, used)
  else readHex(data, image, used)
  const output = image.slice(0, used.lastIndexOf(1) + 1)
  const [, reset] = validateImage(output)
  if (used.subarray(0, 8).includes(0) || used.subarray(reset - 1 - FLASH, reset + 1 - FLASH).includes(0)) {
    throw Error('Incomplete vector table or reset instruction.')
  }
  return output
}

const hex = data => Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('')

export function hexText(image) {
  function line(kind, address, payload = []) {
    const lead = [payload.length, address >>> 8, address & 255, kind, ...payload]
    lead.push(-lead.reduce((sum, byte) => sum + byte, 0) & 255)
    return ':' + hex(lead).toUpperCase() + '\n'
  }
  const records = [line(4, 0, [0x08, 0x00])]
  for (let i = 0; i < image.length; i += 16) records.push(line(0, i, image.subarray(i, i + 16)))
  records.push(line(1, 0))
  return records.join('')
}

export async function sha256Hex(bytes) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

export async function flashPackage(image, assets) {
  validateImage(image)
  const entries = new Map([
    ['BluePill/bluepill.bin', image], ['BluePill/bluepill.hex', asBytes(hexText(image))],
    ['BluePill/bluepill.sha256', asBytes(await sha256Hex(image) + '\n')],
  ])
  for (const name of ['flash_bluepill.mjs', 'FLASHING.md', 'SOURCES.md']) entries.set('BluePill/' + name, assets[name])
  for (const [name, data] of Object.entries(assets)) {
    if (name.startsWith('Drivers/') && name.split('/').at(-1).toLowerCase().startsWith('license.')) {
      entries.set('BluePill/' + name, data)
    }
  }
  return packProjectArchive(entries)
}
