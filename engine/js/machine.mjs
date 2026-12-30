// Execute ARM Thumb firmware with the shared Blood STM32 board model.
import { CpuError, createCpuRuntime, readWord, widthMask, wordBytes } from './cpu.mjs'
import { ElfFile } from './elf.mjs'
import { Peripherals, SYSTICK, VTOR } from './peripherals.mjs'

export const FLASH = 0x08000000
export const FLASH_SIZE = 64 * 1024
export const SRAM = 0x20000000
export const RAM_SIZE = 20 * 1024
const RETURN = 0x1ffff000
const PERIPHERALS = 0x40000000
const PERIPHERAL_SIZE = 0x30000
const registerNames = [...Array.from({ length: 13 }, (_, i) => `r${i}`), 'sp', 'lr', 'pc', 'xpsr']
const FRAME = ['r0', 'r1', 'r2', 'r3', 'r12', 'lr', 'pc', 'xpsr']

const hex = value => (value >>> 0).toString(16).toUpperCase().padStart(8, '0')

function bisectRight(values, address) {
  let start = 0
  let end = values.length
  while (start < end) {
    const middle = (start + end) >>> 1
    if (address < values[middle]) end = middle
    else start = middle + 1
  }
  return start
}

class Machine {
  constructor(runtime) {
    this.runtime = runtime
    this.constants = runtime.cpuRuntime.constants
    this.cpu = runtime.cpuRuntime.createCpu()
    this.board = new Peripherals(runtime.model)
    this.registers = runtime.registers
    this.raw = false
    this.elf = new Uint8Array()
    this.warnings = ''
    this.defaultVector = null
    this.addresses = []
    this.locations = new Map()
    this.lineAddresses = new Map()
    this.stopped = false
    this.error = ''
    this.breakHit = false
    this.resumeAt = null
    this.breakpoints = new Map()
    this.sleepUntil = 0
    this.usedService = false
    this.irqContext = null
    this.irqReturn = false
    try { this.mapMemory() } catch (error) { this.close(); throw error }
  }

  close() { this.cpu.close() }
  get pc() { return this.cpu.reg_read(this.registers.pc) }

  mapMemory() {
    const { constants: uc, cpu } = this
    for (const [address, size] of [[FLASH, FLASH_SIZE], [0, FLASH_SIZE], [RETURN, 4096]]) {
      cpu.mem_map(address, size, uc.PROT_READ | uc.PROT_EXEC)
    }
    cpu.mem_map(SRAM, RAM_SIZE)
    cpu.mem_write(RETURN, Uint8Array.of(0xfa, 0xdf)) // SVC #250, end the simulated interrupt.
    for (const [base, size] of [[PERIPHERALS, PERIPHERAL_SIZE], [0xe000e000, 0x1000]]) {
      cpu.mmio_map(base, size, (offset, width) => this.read(offset, width, base),
        (offset, width, value) => this.write(offset, width, value, base))
    }
    // Cortex-M3 bit-band alias words address individual SRAM/peripheral bits.
    for (const [base, size] of [[SRAM, RAM_SIZE], [PERIPHERALS, PERIPHERAL_SIZE]]) {
      cpu.mmio_map(base + 0x02000000, size * 32, offset => this.readBit(offset, base),
        (offset, width, value) => this.writeBit(offset, value, base))
    }
    cpu.hook_add(uc.HOOK_INTR, (_, kind) => this.interrupt(kind))
    cpu.hook_add(uc.HOOK_MEM_INVALID, (_, access, address) => this.fault(Number(address)))
  }

  loadElf(bytes, warnings = '') {
    this.elf = bytes
    this.warnings = warnings
    const elf = new ElfFile(bytes)
    for (const segment of elf.segments) {
      if (!segment.fileSize) continue
      const address = segment.physicalAddress
      if (address < FLASH || address > FLASH + FLASH_SIZE - segment.fileSize) {
        throw Error('Firmware load section outside 64 KiB flash.')
      }
      this.cpu.mem_write(address, segment.data)
      this.cpu.mem_write(address - FLASH, segment.data)
    }
    for (const row of elf.lineRows()) {
      if (row.address < FLASH || row.address >= FLASH + FLASH_SIZE) continue
      if (row.endSequence || row.file !== 'main.c') this.locations.set(row.address, 0)
      else if (row.line) {
        this.locations.set(row.address, row.line)
        if (row.isStmt && !this.lineAddresses.has(row.line)) this.lineAddresses.set(row.line, row.address)
      }
    }
    this.addresses = Array.from(this.locations.keys()).sort((a, b) => a - b)
    const cpu = this.cpu
    const vector = cpu.mem_read(FLASH, 8)
    const sp = readWord(vector)
    const entry = readWord(vector, 4)
    const mainSymbol = elf.symbol('main')
    if (mainSymbol === undefined) throw Error('Compiled firmware has no main() symbol.')
    const main = (mainSymbol & ~1) >>> 0
    this.defaultVector = elf.symbol('Default_Handler') ?? null
    const exit = elf.symbol('PinLab_Exit')
    if (exit !== undefined) {
      const address = (exit & ~1) >>> 0
      cpu.hook_add(this.constants.HOOK_CODE, () => this.exit(), address, address)
    }
    cpu.reg_write(this.registers.sp, sp)
    cpu.emu_start(entry, main, 100000)
    if (this.pc !== main || this.stopped) throw Error(this.error || 'The reset handler could not reach main().')
  }

  loadBinary(image) {
    if (!(image instanceof Uint8Array) || image.length < 8 || image.length > FLASH_SIZE) {
      throw Error('Expected an 8-byte to 64 KiB flash image.')
    }
    const sp = readWord(image)
    const entry = readWord(image, 4)
    if (sp % 4 || sp <= SRAM || sp > SRAM + RAM_SIZE) {
      throw Error('Initial stack pointer must be word-aligned in the 20 KiB SRAM.')
    }
    const reset = (entry & ~1) >>> 0
    if (!(entry & 1) || reset < FLASH + 8 || reset > FLASH + image.length - 2) {
      throw Error('Reset vector must point to Thumb code in the supplied flash image.')
    }
    this.raw = true
    const contents = new Uint8Array(FLASH_SIZE).fill(0xff)
    contents.set(image)
    this.cpu.mem_write(FLASH, contents)
    this.cpu.mem_write(0, contents)
    this.cpu.reg_write(this.registers.sp, sp)
    this.cpu.reg_write(this.registers.pc, entry)
  }

  exit() {
    this.stopped = true
    this.cpu.emu_stop()
  }

  fault(address) {
    this.error = `Invalid memory access at 0x${hex(address)}, PC 0x${hex(this.pc)}.`
    this.stopped = true
    return false
  }

  read(offset, size, base) {
    const address = base + offset
    return ((this.board.read((address & ~3) >>> 0) >>> (8 * (offset & 3))) & widthMask(size)) >>> 0
  }

  write(offset, size, value, base) {
    const address = base + offset
    const shift = 8 * (offset & 3)
    this.board.write((address & ~3) >>> 0, (value << shift) >>> 0, (widthMask(size) << shift) >>> 0)
  }

  readBit(offset, base) {
    const word = Math.floor(offset / 128)
    const bit = (Math.floor(offset / 4)) % 32
    const address = base + word * 4
    const value = base === SRAM ? readWord(this.cpu.mem_read(address, 4)) : this.board.read(address)
    return (value >>> bit) & 1
  }

  writeBit(offset, value, base) {
    const word = Math.floor(offset / 128)
    const bit = (Math.floor(offset / 4)) % 32
    const address = base + word * 4
    const mask = (1 << bit) >>> 0
    const data = ((value & 1) << bit) >>> 0
    if (base === SRAM) {
      const original = readWord(this.cpu.mem_read(address, 4))
      this.cpu.mem_write(address, wordBytes((original & ~mask) | data))
    } else this.board.write(address, data, mask)
  }

  interrupt(kind) {
    this.cpu.emu_stop()
    this.usedService = true
    if (kind !== 2 || this.pc < 2) {
      this.error = `Unhandled processor exception ${kind} at 0x${hex(this.pc)}.`
      this.stopped = true
      return
    }
    const command = this.cpu.mem_read(this.pc - 2, 1)[0]
    if (command === 250 && this.irqContext !== null && this.pc === RETURN + 2) {
      this.irqReturn = true
    } else if (this.raw) {
      this.error = `SVC #${command} is unsupported in imported binary firmware.`
      this.stopped = true
    } else if (command === 0) this.stopped = true
    else if (command === 1 || command === 2) {
      if (this.irqContext !== null) {
        this.stopped = true
        this.error = 'Keep interrupt handlers short. Call delay or delayUs only in main.'
      } else {
        const duration = this.cpu.reg_read(this.registers.r0) * (command === 2 ? 1000 : 1)
        this.sleepUntil = this.board.us + Math.max(duration, 1)
      }
    } else {
      this.error = `Unsupported SVC #${command}.`
      this.stopped = true
    }
  }

  enterIrq(number) {
    const { board, cpu, registers } = this
    board.enterIrq(number)
    const vtor = (board.reg[VTOR] & ~127) >>> 0
    if (!(vtor < FLASH_SIZE || (vtor >= FLASH && vtor < FLASH + FLASH_SIZE) ||
          (vtor >= SRAM && vtor < SRAM + RAM_SIZE))) {
      this.error = 'Vector table outside flash or SRAM.'
      this.stopped = true
      return
    }
    const vector = readWord(cpu.mem_read(vtor + number * 4, 4))
    if (vector === this.defaultVector) {
      this.error = `IRQ ${number - 16} entered Default_Handler. Provide an interrupt handler.`
      this.stopped = true
      return
    }
    if (!(vector & 1)) {
      this.error = `Invalid interrupt vector for exception ${number}.`
      this.stopped = true
      return
    }
    this.irqContext = cpu.context_save()
    this.irqReturn = false
    const sp = ((cpu.reg_read(registers.sp) - 32) & ~7) >>> 0
    if (sp < SRAM || sp > SRAM + RAM_SIZE - 32) {
      this.error = 'Stack overflow during interrupt entry.'
      this.stopped = true
      return
    }
    const frame = new Uint8Array(32)
    const view = new DataView(frame.buffer)
    for (const [index, name] of FRAME.entries()) view.setUint32(index * 4, cpu.reg_read(registers[name]), true)
    cpu.mem_write(sp, frame)
    cpu.reg_write(registers.sp, sp)
    cpu.reg_write(registers.lr, RETURN | 1)
    cpu.reg_write(this.constants.ARM_REG_IPSR, number)
    cpu.reg_write(registers.pc, vector)
  }

  onBreakpoint(address) {
    if (this.resumeAt === address) {
      this.resumeAt = null
      return
    }
    this.resumeAt = address
    this.breakHit = true
    this.cpu.emu_stop()
  }

  setBreakpoints(lines) {
    const active = new Set(lines.filter(line => this.lineAddresses.has(line)).map(line => this.lineAddresses.get(line)))
    for (const [address, hook] of this.breakpoints) {
      if (active.has(address)) continue
      this.cpu.hook_del(hook)
      this.breakpoints.delete(address)
    }
    for (const address of active) {
      if (this.breakpoints.has(address)) continue
      const hook = this.cpu.hook_add(this.constants.HOOK_CODE, (_, pc) => this.onBreakpoint(Number(pc)), address, address)
      this.breakpoints.set(address, hook)
    }
    if (!active.has(this.resumeAt)) this.resumeAt = null
  }

  run(ms) {
    const { board, cpu } = this
    const single = ms === -1
    const target = board.us + ms * 1000
    // A runaway user loop must yield to the UI even if it never calls delay.
    const deadline = performance.now() + 180
    while (!this.stopped && (single || board.us < target)) {
      if (performance.now() >= deadline) break
      if (board.systickAt && board.reg[SYSTICK] & 2 && board.systickPeriod < 1000) {
        this.error = 'The simulator supports SysTick interrupts at periods of 1 ms or longer.'
        this.stopped = true
        break
      }
      if (this.irqContext === null) {
        const number = board.nextException()
        if (number && !cpu.reg_read(this.constants.ARM_REG_PRIMASK)) {
          this.enterIrq(number)
          if (this.stopped) break
        } else if (this.sleepUntil > board.us) {
          let wake = this.sleepUntil
          if (board.systickAt && board.reg[SYSTICK] & 2) wake = Math.min(wake, board.systickAt)
          if (board.dma.active.size) {
            wake = Math.min(wake, board.us + 250)
            board.dma.service(cpu)
          }
          board.advance(single ? wake : Math.min(wake, target))
          continue
        }
      }
      // At most 250 us per CPU slice. Delays advance directly to their deadline.
      let span = Math.min(250, target - board.us)
      if (board.systickAt) span = Math.min(span, board.systickAt - board.us)
      this.usedService = false
      cpu.emu_start(this.pc | 1, 0, single ? 1 : Math.max(1, span * 2))
      if (board.dma.active.size) board.dma.service(cpu)
      if (this.irqContext !== null && this.irqReturn) {
        board.leaveIrq()
        cpu.context_restore(this.irqContext)
        this.irqContext = null
      }
      if (single || this.breakHit) break
      if (!this.usedService) board.advance(board.us + span)
    }
  }

  line(address) {
    const i = bisectRight(this.addresses, address)
    return i ? this.locations.get(this.addresses[i - 1]) : 0
  }

  sourceLine(registers) {
    if (this.raw) return 0
    let line = this.line(registers.pc) || this.line(((registers.lr & ~1) >>> 0) - 2)
    if (line || this.stopped) return line
    // HAL helpers can call one another. Inspect saved Thumb return addresses
    // on the stack to find the corresponding call in main.c.
    const sp = registers.sp
    if (sp >= SRAM && sp < SRAM + RAM_SIZE) {
      const count = Math.min(64, Math.floor((SRAM + RAM_SIZE - sp) / 4))
      const bytes = this.cpu.mem_read(sp, 4 * count)
      for (let offset = 0; offset < bytes.length; offset += 4) {
        const word = readWord(bytes, offset)
        const address = word - 5
        if (word & 1 && address >= FLASH && address < FLASH + FLASH_SIZE - 4) {
          line = this.line(address)
          if (line) {
            const code = readWord(this.cpu.mem_read(address, 4))
            if ((code & 0xf800) === 0xf000 && ((code >>> 16) & 0xd000) === 0xd000) return line
          }
        }
      }
    }
    return 0
  }

  tick(ms, inputs = {}) {
    this.board.inputs(inputs)
    this.breakHit = false
    this.setBreakpoints(ms < 0 ? [] : inputs.breakpoints ?? [])
    try { if (ms) this.run(ms) }
    catch (error) {
      if (!(error instanceof CpuError)) throw error
      this.stopped = true
      this.error ||= `CPU fault at 0x${hex(this.pc)}: ${error.message}`
    }
    const registers = Object.fromEntries(registerNames.map(name => [name, this.cpu.reg_read(this.registers[name])]))
    const pc = registers.pc
    const line = this.sourceLine(registers)
    let asm = ''
    if (pc < FLASH_SIZE || (pc >= FLASH && pc < FLASH + FLASH_SIZE) ||
        (pc >= SRAM && pc < SRAM + RAM_SIZE) || pc === RETURN) {
      try { asm = this.runtime.decode(this.cpu.mem_read(pc, 4), pc) }
      catch (error) { if (!(error instanceof CpuError)) throw error }
    }
    return { ...this.board.snapshot(), registers, asm, stopped: this.stopped,
      error: this.error, line, break: this.breakHit }
  }
}

export async function createMachineRuntime({ createUnicorn, createCapstone, capstoneWasmUrl, model }) {
  const [cpuRuntime, cs] = await Promise.all([
    createCpuRuntime(createUnicorn), createCapstone({ locateFile: () => capstoneWasmUrl }),
  ])
  const registers = Object.fromEntries(registerNames.map(name => [name, cpuRuntime.constants['ARM_REG_' + name.toUpperCase()]]))
  const decoder = new cs.Capstone(cs.ARCH_ARM, cs.MODE_THUMB | cs.MODE_MCLASS)
  const runtime = {
    cpuRuntime, registers, model,
    decode(bytes, address) {
      try {
        const op = decoder.disasm(bytes, BigInt(address), 1)[0]
        return op ? `${op.mnemonic} ${op.op_str}`.trim() : ''
      } catch (error) {
        // Capstone.js reports undecodable bytes with CS_ERR_OK. A raw
        // firmware instruction fault can legitimately finish on such bytes.
        if (typeof error === 'string' && error.includes('CS_ERR_OK')) return ''
        throw error
      }
    },
    fromElf(bytes, warnings = '') {
      const machine = new Machine(runtime)
      try { machine.loadElf(bytes, warnings) }
      catch (error) { machine.close(); throw error }
      return machine
    },
    fromBinary(bytes) {
      const machine = new Machine(runtime)
      try { machine.loadBinary(bytes) }
      catch (error) { machine.close(); throw error }
      return machine
    },
    getFatalError: cpuRuntime.getFatalError,
  }
  return runtime
}
