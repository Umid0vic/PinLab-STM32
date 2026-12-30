// DMA1 register service. Blood determines the request and its transfer plan;
// the host executes memory accesses to the emulated CPU and peripherals.
import { highWord, lowWord } from './blood.mjs'
import { SPI1, S_CR2, S_SR, S_DR, I2C1, I_DR, SR1 } from './serial-bus.mjs'

export const DMA1 = 0x40020000
export const AHBENR = 0x40021014
export const ADC = 0x40012400, USART = 0x40013800
export const CHANNELS = Array.from({ length: 7 }, (_, n) => DMA1 + 8 + n * 20)
const PERIPHERALS = [
  [ADC + 76, false, 'ADC1 RX'],
  [S_DR, false, 'SPI1 RX'],
  [S_DR, true, 'SPI1 TX'],
  [USART + 4, true, 'USART1 TX'],
  [USART + 4, false, 'USART1 RX'],
  [I_DR, true, 'I2C1 TX'],
  [I_DR, false, 'I2C1 RX'],
]

// Control, DMA request and status registers for each channel. UART status
// is computed by the board because it reflects bytes in the receive queue.
const REQUESTS = [
  [ADC + 8, 0, ADC],
  [SPI1, S_CR2, S_SR],
  [SPI1, S_CR2, S_SR],
  [0, USART + 20, USART],
  [0, USART + 20, USART],
  [0, I2C1 + 4, SR1],
  [0, I2C1 + 4, SR1],
]

class DMAError extends Error {}

export class DMA {
  constructor(board) {
    this.board = board
    this.r = board.reg
    this.model = board.model
    this.counts = new Uint16Array(7)
    this.active = new Set()
  }

  write(addr, value) {
    const r = this.r, model = this.model
    if (addr === DMA1 + 4) { // IFCR, write one to clear.
      r[DMA1] = model.dma_clear_flags(r[DMA1], value)
    } else if (addr >= CHANNELS[0] && addr < CHANNELS.at(-1) + 16) {
      const n = Math.floor((addr - CHANNELS[0]) / 20)
      const offset = (addr - CHANNELS[0]) % 20
      const ccr = CHANNELS[n]
      if (offset === 0) {
        const state = model.dma_channel_write(r[ccr], value, r[ccr + 4], this.counts[n], Number(this.active.has(n)))
        const low = lowWord(state)
        r[ccr] = low & 65535
        this.counts[n] = low >>> 16
        if (highWord(state)) this.active.add(n)
        else this.active.delete(n)
      } else {
        const result = model.dma_register_write(r[ccr], offset, value)
        if (highWord(result)) r[addr] = lowWord(result)
      }
    }
  }

  pending() {
    const r = this.r
    if (!r[DMA1] || !(r[AHBENR] & 1)) return 0
    return this.model.dma_pending(r[DMA1], r[AHBENR], ...CHANNELS.map(ccr => r[ccr])) >>> 0
  }

  ready(n) {
    const r = this.r
    const [primary, request, status] = REQUESTS[n]
    const enabled = this.board.enabled((PERIPHERALS[n][0] & ~0x3FF) >>> 0)
    return this.model.dma_ready(n, r[CHANNELS[n]], Number(Boolean(enabled)),
      primary ? r[primary] : 0, request ? r[request] : 0,
      status === USART ? this.board.read(status) : r[status])
  }

  readMemory(cpu, addr, size) {
    // DMA accesses only emulated SRAM and flash. MMIO callbacks can recurse.
    if (!this.model.dma_memory_range(addr, size, 0)) throw new DMAError('DMA source outside memory')
    const bytes = cpu.mem_read(addr, size)
    let value = 0
    for (let i = 0; i < size; i++) value |= bytes[i] << (8 * i)
    return value >>> 0
  }

  writeMemory(cpu, addr, size, data) {
    if (!this.model.dma_memory_range(addr, size, 1)) throw new DMAError('DMA destination outside SRAM')
    const value = data & this.model.dma_width_mask(size)
    const bytes = new Uint8Array(size)
    for (let i = 0; i < size; i++) bytes[i] = value >>> (i * 8)
    cpu.mem_write(addr, bytes)
  }

  transfer(cpu, n) {
    const r = this.r, model = this.model
    const ccr = CHANNELS[n]
    const ctl = r[ccr]
    const count = this.counts[n], left = r[ccr + 4]
    const addresses = model.dma_transfer_addresses(ctl, r[ccr + 8], r[ccr + 12], count, left)
    const paddr = lowWord(addresses), maddr = highWord(addresses)
    let [base, send, label] = PERIPHERALS[n]
    const plan = model.dma_transfer_plan(ctl, paddr, base, Number(send))
    const psize = plan & 15, msize = (plan >>> 4) & 15, operation = plan >>> 8
    try {
      if (operation === 0) throw new DMAError('Reserved DMA width')
      if (operation === 1) throw new DMAError('Unsupported peripheral request')
      if (operation === 2 || operation === 3) {
        label = 'Memory copy'
        if (operation === 2) this.writeMemory(cpu, paddr, psize, this.readMemory(cpu, maddr, msize))
        else this.writeMemory(cpu, maddr, msize, this.readMemory(cpu, paddr, psize))
      } else if (operation === 4) {
        const mask = model.dma_width_mask(psize) >>> 0
        this.board.write(paddr, (this.readMemory(cpu, maddr, msize) & mask) >>> 0, mask)
      } else {
        const value = (this.board.read(paddr) & model.dma_width_mask(psize)) >>> 0
        this.writeMemory(cpu, maddr, msize, value)
      }
    } catch (error) {
      if (!(error instanceof DMAError)) throw error
      const state = model.dma_transfer_failure(ctl, r[DMA1], n)
      r[DMA1] = lowWord(state)
      r[ccr] = highWord(state)
      this.active.delete(n)
      this.board.log('DMA1', `CH${n + 1}  ${error.message}`)
      return false
    }
    const state = model.dma_transfer_finish(ctl, r[DMA1], n, count, left)
    const high = highWord(state)
    r[DMA1] = lowWord(state)
    r[ccr + 4] = high & 65535
    const action = high >>> 16
    if (action === 2 || action === 3) {
      this.board.log('DMA1', `CH${n + 1}  ${label}  ${count} × ${msize} B`)
      if (action === 2) this.active.delete(n)
    }
    return action === 0
  }

  service(cpu) {
    if (!this.active.size || !(this.r[AHBENR] & 1)) return
    // One item per active channel per round. Interleave SPI RX and TX so
    // each incoming byte is consumed before clocking the next one.
    let ready = Array.from(this.active).sort((a, b) => a - b)
    for (let round = 0; round < 128; round++) {
      let progress = false
      const remaining = []
      for (const n of ready) {
        if (!this.ready(n)) {
          remaining.push(n)
          continue
        }
        progress = true
        if (this.transfer(cpu, n)) remaining.push(n)
      }
      ready = remaining
      if (!progress || !ready.length) return
    }
  }
}
