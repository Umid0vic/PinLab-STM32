// STM32 bus adapters for Blood transitions, byte queues and trace messages.
import { highWord, lowWord, roundEven } from './blood.mjs'

export const I2C1 = 0x40005400, SPI1 = 0x40013000
export const I_DR = I2C1 + 16, SR1 = I2C1 + 20, SR2 = I2C1 + 24
export const S_CR2 = SPI1 + 4, S_SR = SPI1 + 8, S_DR = SPI1 + 12

// Shared ABI with blood/src/serial.blood. The low three control bits are
// persistent state. The remaining bits specify queue or trace operations.
const I2C_STATE = 7, I2C_READING = 2
const I2C_END_WRITE = 8, I2C_CLEAR_TX = 16, I2C_CLEAR_RX = 32
const I2C_CLEAR_START = 64, I2C_NACK = 128, I2C_PREPARE_READ = 256
const I2C_PUSH_TX = 512, I2C_POP_RX = 1024, I2C_TRUNC_RX = 2048, I2C_LOG_READ = 4096
const I2C_UPDATE_WORD = 1 << 18, I2C_LOG_WRITE = 1 << 19

const hexByte = byte => byte.toString(16).padStart(2, '0').toUpperCase()
const hex = bytes => bytes.map(hexByte).join(' ')

// 7-bit addressing, TMP102 register pointer and two-byte readout.
export class I2C {
  constructor(board) {
    this.board = board
    this.r = board.reg
    this.model = board.model
    this.temp = null
    this.pointer = 0
    this.device = [0, 0x60A0, 0x4B00, 0x5000]
    this.rx = []
    this.tx = []
    this.state = 0
  }

  endWrite() {
    const [first = 0, second = 0, third = 0] = this.tx
    const result = this.model.i2c_finish_write(this.state, this.pointer, this.tx.length,
      first, second, third)
    this.pointer = (result >>> 16) & 3
    if (result & I2C_UPDATE_WORD) this.device[this.pointer] = result & 65535
    if (result & I2C_LOG_WRITE) this.board.log('I2C1', `0x48 W  ${hex(this.tx) || 'ACK'}`)
    this.tx.length = 0
  }

  apply(packed) {
    const value = lowWord(packed)
    const high = highWord(packed)
    this.r[SR1] = value >>> 16
    this.r[SR2] = high & 65535
    const control = high >>> 16
    this.state = control & I2C_STATE
    return [value & 65535, control]
  }

  write(addr, value) {
    const r = this.r
    const packed = this.model.i2c_write(addr - I2C1, value, r[SR1], r[SR2], this.state,
      Number(this.temp !== null), this.tx.length)
    // Complete the preceding transaction with its original state first.
    if ((highWord(packed) >>> 16) & I2C_END_WRITE) this.endWrite()
    const [next, control] = this.apply(packed)
    if (control & I2C_CLEAR_TX) this.tx.length = 0
    if (control & I2C_CLEAR_RX) this.rx.length = 0
    if (control & I2C_CLEAR_START) r[I2C1] &= ~0x100
    if (control & I2C_NACK) {
      const rw = this.state & I2C_READING ? 'R' : 'W'
      this.board.log('I2C1', `0x${hexByte(next >>> 1)} ${rw}  NACK`)
    }
    if (control & I2C_PREPARE_READ) {
      this.device[0] = this.model.tmp102_word(roundEven(this.temp * 16), this.device[1]) >>> 0
      const word = this.device[this.pointer]
      this.rx.push(word >>> 8, word & 255)
    }
    if (control & I2C_PUSH_TX) this.tx.push(next)
    r[addr] = next
  }

  read(addr) {
    const r = this.r
    const packed = this.model.i2c_read(addr - I2C1, r[addr], r[I2C1], r[SR1], r[SR2],
      this.state, this.rx.length, this.rx[0] ?? 0)
    const [value, control] = this.apply(packed)
    if (control & I2C_TRUNC_RX) this.rx.pop()
    if (control & I2C_LOG_READ) this.board.log('I2C1', `0x48 R  ${hex(this.rx)}`)
    if (control & I2C_POP_RX) {
      this.rx.shift()
      r[addr] = value
    }
    return value
  }
}

// 8-bit, MSB-first SPI1 transactions with PA4 as active-low chip select.
export class SPI {
  constructor(board) {
    this.board = board
    this.r = board.reg
    this.model = board.model
    this.r[S_SR] = 2 // TXE
    this.code = null
    this.selected = false
    this.tx = []
    this.rx = []
  }

  select(selected) {
    if (this.selected !== selected) {
      if (this.tx.length) this.logFrame()
      this.selected = selected
    }
  }

  logFrame() {
    const suffix = !this.selected ? '  CS high' : (this.code === null ? '  disconnected' : '')
    this.board.log('SPI1', `TX ${hex(this.tx)}  RX ${hex(this.rx)}${suffix}`)
    this.tx.length = 0
    this.rx.length = 0
  }

  exchange(byte) {
    const [first = 0, second = 0] = this.tx
    const packed = this.model.spi_exchange(byte, this.tx.length, first, second,
      Number(this.code !== null), Number(this.selected), this.code ?? 0)
    const result = packed & 255
    this.tx.push(byte)
    this.rx.push(result)
    if (packed & 256) this.logFrame()
    return result
  }

  write(addr, value) {
    const r = this.r
    const packed = this.model.spi_write(addr - SPI1, value, r[SPI1], r[S_SR])
    const action = highWord(packed)
    if (action === 0) return
    const word = lowWord(packed)
    let next = word & 65535
    if (action === 3) next = (this.exchange(next >>> 8) << 8) | this.exchange(next & 255)
    else if (action === 2) next = this.exchange(next & 255)
    r[addr] = next
    r[S_SR] = word >>> 16
  }

  read(addr) {
    if (addr === S_DR) this.r[S_SR] = this.model.spi_read(addr - SPI1, this.r[S_SR])
    return this.r[addr]
  }
}
