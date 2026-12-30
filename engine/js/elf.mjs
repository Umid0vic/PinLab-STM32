// ELF32 and DWARF line-table reader for the browser ARM compiler.
const ascii = new TextDecoder()
const ELF_ERROR = 'Choose a linked ARM executable with an ELF32 program table.'

function bytesView(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function bounded(bytes, offset, size, message) {
  if (offset > bytes.length || size > bytes.length - offset) throw Error(message)
  return bytes.subarray(offset, offset + size)
}

function stringAt(bytes, offset) {
  if (offset >= bytes.length) throw Error('Invalid ELF string table offset.')
  const end = bytes.indexOf(0, offset)
  if (end < 0) throw Error('Incomplete ELF string table.')
  return ascii.decode(bytes.subarray(offset, end))
}

// This function does not inspect optional ELF metadata. Imported firmware
// needs only the validated physical load segments, including .data contents.
export function parseLoadSegments(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 52 ||
      ![0x7f, 69, 76, 70, 1, 1, 1].every((n, i) => bytes[i] === n)) {
    throw Error('Choose a little-endian 32-bit ARM ELF file.')
  }
  const dv = bytesView(bytes)
  const type = dv.getUint16(16, true)
  const machine = dv.getUint16(18, true)
  const entry = dv.getUint32(24, true)
  const offset = dv.getUint32(28, true)
  const stride = dv.getUint16(42, true)
  const count = dv.getUint16(44, true)
  if (type !== 2 || machine !== 40 || dv.getUint32(20, true) !== 1 ||
      stride !== 32 || count < 1 || count > 128) throw Error(ELF_ERROR)
  if (offset < 52 || offset + stride * count > bytes.length) {
    throw Error('Incomplete program table in the ELF file.')
  }
  const segments = []
  for (let i = 0; i < count; i++) {
    const at = offset + stride * i
    const kind = dv.getUint32(at, true)
    if (kind !== 1) continue
    const start = dv.getUint32(at + 4, true)
    const fileSize = dv.getUint32(at + 16, true)
    const memorySize = dv.getUint32(at + 20, true)
    if (fileSize > memorySize) throw Error('The ELF contains an invalid load segment.')
    const data = fileSize ? bounded(bytes, start, fileSize, 'The ELF contains an invalid load segment.') : new Uint8Array()
    segments.push({ type: kind, offset: start, address: dv.getUint32(at + 8, true),
      physicalAddress: dv.getUint32(at + 12, true), fileSize, memorySize, data })
  }
  return { type, machine, entry, segments }
}

export class ElfFile {
  constructor(bytes) {
    Object.assign(this, parseLoadSegments(bytes))
    const dv = bytesView(bytes)
    const start = dv.getUint32(32, true)
    const stride = dv.getUint16(46, true)
    const count = dv.getUint16(48, true)
    const names = dv.getUint16(50, true)
    if (!count) throw Error('The ELF does not contain a section table.')
    if (stride !== 40 || count > 4096 || start < 52 || names >= count || start + stride * count > bytes.length) {
      throw Error('Invalid ELF section table.')
    }
    this.sections = []
    for (let i = 0; i < count; i++) {
      const at = start + stride * i
      const type = dv.getUint32(at + 4, true)
      const flags = dv.getUint32(at + 8, true)
      const offset = dv.getUint32(at + 16, true)
      const size = dv.getUint32(at + 20, true)
      const link = dv.getUint32(at + 24, true)
      const entrySize = dv.getUint32(at + 36, true)
      const data = type === 8 ? new Uint8Array() : bounded(bytes, offset, size, 'Invalid ELF section range.')
      this.sections.push({ nameOffset: dv.getUint32(at, true), type, flags, offset, size, link, entrySize, data })
    }
    const nameBytes = this.sections[names].data
    for (const section of this.sections) section.name = stringAt(nameBytes, section.nameOffset)
    this.byName = new Map(this.sections.map(section => [section.name, section]))
    this.symbols = new Map()
    const table = this.byName.get('.symtab')
    if (table) {
      if (table.entrySize !== 16 || table.size % table.entrySize || !this.sections[table.link]) {
        throw Error('Invalid ELF symbol table.')
      }
      const strings = this.sections[table.link].data
      const sv = bytesView(table.data)
      for (let at = 0; at < table.size; at += table.entrySize) {
        const name = stringAt(strings, sv.getUint32(at, true))
        if (!this.symbols.has(name)) this.symbols.set(name, sv.getUint32(at + 4, true))
      }
    }
  }

  symbol(name) { return this.symbols.get(name) }
  lineRows() {
    if (this.sections.some(s => s.flags & 0x800 || s.name.startsWith('.zdebug'))) {
      throw Error('Compressed debug sections are unsupported.')
    }
    const section = this.byName.get('.debug_line')
    return section ? dwarfLineRows(section.data) : []
  }
}

class Cursor {
  constructor(bytes) {
    this.bytes = bytes
    this.view = bytesView(bytes)
    this.at = 0
    this.end = bytes.length
  }
  check(size) {
    if (size > this.end - this.at) throw Error('Incomplete DWARF line table.')
  }
  u8() { this.check(1); return this.bytes[this.at++] }
  u16() { this.check(2); const value = this.view.getUint16(this.at, true); this.at += 2; return value }
  u32() { this.check(4); const value = this.view.getUint32(this.at, true); this.at += 4; return value }
  uleb() { return this.leb(false) }
  sleb() { return this.leb(true) }
  leb(signed) {
    let value = 0
    let scale = 1
    let code
    do {
      code = this.u8()
      value += (code & 127) * scale
      scale *= 128
      if (!Number.isSafeInteger(value) || scale > 2 ** 56) throw Error('Invalid DWARF LEB128 number.')
    } while (code & 128)
    if (signed && code & 64) value -= scale
    return value
  }
  string() {
    const end = this.bytes.indexOf(0, this.at)
    if (end < this.at || end >= this.end) throw Error('Incomplete DWARF line table string.')
    const value = ascii.decode(this.bytes.subarray(this.at, end))
    this.at = end + 1
    return value
  }
}

// Interpret DWARF v2–v4 line programs. PinLab's bundled Clang requests v4
// line tables. File numbers are one-based as specified by these versions.
export function dwarfLineRows(bytes) {
  const cursor = new Cursor(bytes)
  const rows = []
  while (cursor.at < bytes.length) {
    cursor.end = bytes.length
    const length = cursor.u32()
    const end = cursor.at + length
    if (!length || length === 0xffffffff || end > bytes.length) throw Error('Invalid DWARF line unit.')
    cursor.end = end
    const version = cursor.u16()
    if (version < 2 || version > 4) throw Error('Unsupported DWARF line table version.')
    const headerLength = cursor.u32()
    const headerEnd = cursor.at + headerLength
    if (headerEnd > end) throw Error('Invalid DWARF line table header.')
    cursor.end = headerEnd
    const minimumInstructionLength = cursor.u8()
    const maximumOperations = version >= 4 ? cursor.u8() : 1
    const defaultIsStmt = Boolean(cursor.u8())
    const baseByte = cursor.u8()
    const lineBase = baseByte >= 128 ? baseByte - 256 : baseByte
    const lineRange = cursor.u8()
    const opcodeBase = cursor.u8()
    if (!minimumInstructionLength || !maximumOperations || !lineRange || !opcodeBase) {
      throw Error('Invalid DWARF line program parameters.')
    }
    const standardLengths = Array.from({ length: opcodeBase - 1 }, () => cursor.u8())
    while (cursor.string()) { /* directory entry */ }
    const files = ['']
    function fileEntry(name) {
      files.push(name)
      cursor.uleb() // directory index
      cursor.uleb() // modification time
      cursor.uleb() // file size
    }
    for (let name; (name = cursor.string());) fileEntry(name)
    cursor.at = headerEnd
    cursor.end = end
    let address, opIndex, file, line, isStmt
    const reset = () => { address = 0; opIndex = 0; file = 1; line = 1; isStmt = defaultIsStmt }
    reset()
    function advance(operations) {
      address += minimumInstructionLength * Math.floor((opIndex + operations) / maximumOperations)
      opIndex = (opIndex + operations) % maximumOperations
    }
    function emit(endSequence = false) {
      if (address < 0 || address > 0xffffffff || file < 1 || file >= files.length) {
        throw Error('Invalid DWARF line row.')
      }
      rows.push({ address, file: files[file], line, isStmt: !endSequence && isStmt, endSequence })
    }
    while (cursor.at < end) {
      const opcode = cursor.u8()
      if (opcode >= opcodeBase) {
        const adjusted = opcode - opcodeBase
        advance(Math.floor(adjusted / lineRange))
        line += lineBase + adjusted % lineRange
        emit()
        continue
      }
      switch (opcode) {
        case 0: { // extended opcode
          const size = cursor.uleb()
          const next = cursor.at + size
          if (!size || next > end) throw Error('Invalid DWARF extended opcode.')
          cursor.end = next
          switch (cursor.u8()) {
            case 1: emit(true); reset(); break // end_sequence
            case 2: address = cursor.u32(); opIndex = 0; break // set_address
            case 3: fileEntry(cursor.string()); break // define_file
            case 4: cursor.uleb(); break // set_discriminator
          }
          cursor.at = next
          cursor.end = end
          break
        }
        case 1: emit(); break // copy
        case 2: advance(cursor.uleb()); break // advance_pc
        case 3: line += cursor.sleb(); break // advance_line
        case 4: file = cursor.uleb(); break // set_file
        case 5: cursor.uleb(); break // set_column
        case 6: isStmt = !isStmt; break
        case 7: break // basic_block
        case 8: advance(Math.floor((255 - opcodeBase) / lineRange)); break
        case 9: address += cursor.u16(); opIndex = 0; break
        case 10: case 11: break // prologue_end, epilogue_begin
        case 12: cursor.uleb(); break // set_isa
        default:
          for (let i = 0; i < standardLengths[opcode - 1]; i++) cursor.uleb()
      }
    }
  }
  return rows
}
