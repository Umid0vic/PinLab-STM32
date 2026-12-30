// STM32F103 register storage and external I/O. Blood calculates peripheral
// state transitions. The host manages virtual time, queues and trace messages.
import { highWord, lowWord, registerBank, roundEven } from './blood.mjs'
import { ClockTree, RCC, CFGR, BDCR, CSR, FLASH_ACR } from './clocks.mjs'
import { ADC, USART, DMA, DMA1, CHANNELS, AHBENR } from './dma.mjs'
import { I2C, I2C1, I_DR, SR1, SR2, SPI, SPI1, S_DR, S_SR } from './serial-bus.mjs'

export const APB2 = RCC + 0x18, APB1 = RCC + 0x1C
export const GPIOA = 0x40010800, GPIOB = 0x40010C00, GPIOC = 0x40011000
export const PORTS = [GPIOA, GPIOB, GPIOC]
const DRIVERS = ['input', 'low', 'high', 'pulldown', 'pullup', 'analog']
export const PINS = Object.fromEntries(PORTS.flatMap((port, index) => {
  const first = index === 2 ? 13 : 0
  return Array.from({ length: 16 - first }, (_, i) => [`P${'ABC'[index]}${first + i}`, [port, first + i]])
}))
const ADC_PINS = ['PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1']
export const TIM3 = 0x40000400
export const ISER = 0xE000E100, ICER = 0xE000E180
export const ISPR = 0xE000E200, ICPR = 0xE000E280, IABR = 0xE000E300
export const VTOR = 0xE000ED08, SYSTICK = 0xE000E010
export const CLOCK = 0x4002F000 // simulator only
const APB2_BITS = { [GPIOA]: 2, [GPIOB]: 3, [GPIOC]: 4, [ADC]: 9, [SPI1]: 12, [USART]: 14 }
const APB_REGS = {
  RCC_CR: RCC, RCC_CFGR: CFGR, FLASH_ACR,
  RCC_APB2ENR: APB2, RCC_APB1ENR: APB1, GPIOA_CRL: GPIOA,
  GPIOA_IDR: GPIOA + 8, GPIOB_CRL: GPIOB, GPIOB_IDR: GPIOB + 8,
  GPIOB_ODR: GPIOB + 12, GPIOC_CRH: GPIOC + 4, GPIOC_ODR: GPIOC + 12,
  ADC1_DR: ADC + 76, USART1_BRR: USART + 8, TIM3_CCR3: TIM3 + 60,
  RCC_AHBENR: AHBENR, USART1_CR3: USART + 20, ADC1_CR2: ADC + 8,
  I2C1_CR1: I2C1, I2C1_SR1: SR1, I2C1_SR2: SR2, I2C1_DR: I_DR,
  SPI1_CR1: SPI1, SPI1_SR: S_SR, SPI1_DR: S_DR, DMA1_ISR: DMA1,
  ...Object.fromEntries(CHANNELS.map((base, i) => [`DMA1_CNDTR${i + 1}`, base + 4])),
  NVIC_ISER0: ISER, NVIC_ISER1: ISER + 4,
  SysTick_LOAD: SYSTICK + 4, SysTick_CTRL: SYSTICK,
}
const PIN_ENTRIES = Object.entries(PINS)
const APB_ENTRIES = Object.entries(APB_REGS)
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

// Exact half-cent values that binary floating-point can represent need
// tie-to-even rounding. For other values toFixed rounds the binary input.
function roundDuty(value) {
  if ((value * 8) % 2 === 1) return roundEven(value * 100) / 100
  return Number(value.toFixed(2))
}

export class Peripherals {
  constructor(model) {
    this.model = model
    // Virtual time uses microseconds. The core starts on 8 MHz HSI.
    this.us = 0
    this.reg = registerBank()
    this.reg[TIM3 + 44] = 0xFFFF
    this.reg[USART] = 0xC0
    this.clocks = new ClockTree(this.reg, model)
    for (const base of PORTS) this.reg[base] = this.reg[base + 4] = 0x44444444
    this.tx = []
    this.txTimes = []
    this.newLine = true
    this.rx = []
    this.adc = Array(32).fill(0)
    this.inputCache = new Map()
    this.uartCache = null
    this.pulseStart = null
    this.echoOn = this.echoOff = 0
    this.systickAt = this.systickPeriod = null
    this.irqPending = false
    this.timerStart = 0
    this.dma = new DMA(this)
    this.i2c = new I2C(this)
    this.spi = new SPI(this)
    this.adcRank = 0
    this.bus = []
    this.inputs({})
  }

  log(bus, detail) {
    this.bus.push({ time: this.us / 1000, bus, detail })
    if (this.bus.length > 256) this.bus.shift()
  }

  inputs(signals) {
    this.inputCache.clear()
    this.distance = signals.distance ?? 0
    let patches = signals.patches
    // An explicit zero drives a pin low. An absent wire allows internal pulls.
    const legacy = patches == null
    if (legacy) {
      patches = {
        PA0: signals.adc ?? 0, PA1: 4095 * Number(Boolean(signals.button)),
        PA2: 4095 * Number(Boolean(signals.motion)), PA3: signals.adc3 ?? 0,
      }
    }
    for (let i = 0; i < ADC_PINS.length; i++) this.adc[i] = patches[ADC_PINS[i]] ?? 0
    this.wired = { [GPIOA]: 0, [GPIOB]: 0, [GPIOC]: 0 }
    this.levels = { [GPIOA]: 0, [GPIOB]: 0, [GPIOC]: 0 }
    for (const [pin, value] of Object.entries(patches)) {
      const [port, n] = PINS[pin]
      this.wired[port] |= 1 << n
      if (value >= 2048) this.levels[port] |= 1 << n
    }
    if (!Object.hasOwn(patches, 'PC13')) this.levels[GPIOC] |= 1 << 13
    if (legacy || this.distance) {
      // The HC-SR04 drives PB7 low outside its echo pulse.
      this.wired[GPIOB] |= 1 << 7
      this.levels[GPIOB] &= ~(1 << 7)
    }
    if (!this.distance) {
      this.echoOn = this.echoOff = 0
      this.pulseStart = null
    }
    this.i2c.temp = signals.tmp102 ?? null
    this.spi.code = signals.mcp3008 ?? null
    if (signals.rx) {
      // Match the receive queue's 4096-byte capacity and replacement policy.
      const text = signals.rx.replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, '?')
      const bytes = encoder.encode(text)
      this.rx.push(...bytes.subarray(Math.max(0, bytes.length - 4096)))
      if (this.rx.length > 4096) this.rx.splice(0, this.rx.length - 4096)
    }
  }

  mode(port, index) {
    return (this.reg[port + (index >= 8 ? 4 : 0)] >>> (4 * (index & 7))) & 15
  }

  pins(port, digital = false) {
    const r = this.reg
    const portB = port === GPIOB
    const pwm = portB && this.pwmActive()
    return this.model.gpio_port_levels(PORTS.indexOf(port), r[port], r[port + 4], r[port + 12],
      this.wired[port], this.levels[port], Number(digital),
      Number(portB && this.echoOn <= this.us && this.us < this.echoOff),
      port === GPIOA ? r[USART + 12] : 0,
      Number(portB && this.i2c.temp !== null && (r[I2C1] & 1)),
      Number(pwm), Number(pwm && this.counter() < r[TIM3 + 60])) >>> 0
  }

  pwmActive() {
    const r = this.reg
    // Skip the model call when the timer clock is disabled or stopped.
    return Boolean((r[APB1] & 2) && (r[TIM3] & 1) &&
      this.model.timer_pwm_active(r[GPIOB], r[APB1], r[TIM3], r[TIM3 + 32], r[TIM3 + 28]))
  }

  counter() {
    const r = this.reg
    return this.model.timer_counter(r[TIM3 + 36], r[TIM3], BigInt(this.us - this.timerStart),
      this.clocks.tim3, r[TIM3 + 40], r[TIM3 + 44]) >>> 0
  }

  gpioWrite(port, offset, value, mask) {
    const r = this.reg, addr = port + offset
    const old = r[port + 12]
    if ([0, 4, 12, 16, 20].includes(offset)) {
      const result = this.model.gpio_write(old, r[addr], offset, value, mask)
      if (offset === 0 || offset === 4 || offset === 12) r[addr] = lowWord(result)
      r[port + 12] = highWord(result)
    }
    const next = r[port + 12]
    if (port === GPIOA) this.spi.select(Boolean(this.mode(GPIOA, 4) & 3) && !(next & 16))
    if (port === GPIOB && ((old ^ next) & 64) && (this.mode(GPIOB, 6) & 3)) {
      if (next & 64) this.pulseStart = this.us
      else if (this.pulseStart !== null && this.us - this.pulseStart >= 10) {
        this.echoOn = this.us + 200
        this.echoOff = this.echoOn + this.distance * 58
        this.pulseStart = null
      }
    }
  }

  systickInterval() {
    return Number(this.model.systick_interval(this.reg[SYSTICK], this.reg[SYSTICK + 4], this.clocks.hclk))
  }

  systickWrite(addr, value) {
    const r = this.reg
    if (addr === SYSTICK) r[addr] = value & 7
    else if (addr === SYSTICK + 4) r[addr] = value & 0xFFFFFF
    else if (addr === SYSTICK + 8) r[SYSTICK] &= ~65536
    if ((r[SYSTICK] & 1) && r[SYSTICK + 4]) {
      this.systickPeriod = this.systickInterval()
      this.systickAt = this.us + this.systickPeriod
    } else {
      this.systickAt = this.systickPeriod = null
      this.irqPending = false
    }
  }

  advance(us) {
    // GPIOB changes with virtual time only when PWM is active or echo changes.
    if (this.inputCache.has(GPIOB) && us !== this.us) {
      const before = this.echoOn <= this.us && this.us < this.echoOff
      const after = this.echoOn <= us && us < this.echoOff
      if (before !== after || this.pwmActive()) this.inputCache.delete(GPIOB)
    }
    this.us = us
    if (this.systickAt !== null && us >= this.systickAt) {
      this.systickPeriod = this.systickInterval()
      this.systickAt += Number(this.model.systick_next(BigInt(us - this.systickAt), 0n, BigInt(this.systickPeriod)))
      this.reg[SYSTICK] |= 65536
      if (this.reg[SYSTICK] & 2) this.irqPending = true
    }
  }

  adcSample() {
    const r = this.reg
    const sequence = this.model.adc_sequence(r[ADC + 4], r[ADC + 44], r[ADC + 48],
      r[ADC + 52], this.adcRank)
    r[ADC + 76] = this.adc[sequence & 31] << ((r[ADC + 8] & 0x800) ? 4 : 0)
    r[ADC] |= 0x12 // STRT + EOC
    this.adcRank = sequence >>> 5
  }

  irqSources() {
    const r = this.reg
    return this.model.nvic_sources(this.dma.pending(), r[USART + 12],
      r[USART + 12] & 0x2000 ? this.read(USART) : 0,
      r[ADC + 4], r[ADC], r[I2C1 + 4], r[SR1], r[SPI1 + 4], r[S_SR])
  }

  nextException() {
    if (this.irqPending) return 15
    const r = this.reg
    if (r[ISER] || r[ISER + 4]) {
      return this.model.nvic_exception(r[ISER], r[ISER + 4], this.irqSources(), r[ISPR], r[ISPR + 4]) || null
    }
    return null
  }

  enterIrq(number) {
    if (number === 15) this.irqPending = false
    else {
      const bank = Math.floor((number - 16) / 32), bit = (number - 16) % 32
      this.reg[ISPR + bank * 4] &= ~(1 << bit)
      this.reg[IABR + bank * 4] = 1 << bit
    }
  }

  leaveIrq() {
    this.reg[IABR] = this.reg[IABR + 4] = 0
  }

  enabled(base) {
    if (Object.hasOwn(APB2_BITS, base)) return this.reg[APB2] & (1 << APB2_BITS[base])
    if (base === DMA1) return this.reg[AHBENR] & 1
    if (base === I2C1) return this.reg[APB1] & (1 << 21)
    if (base === TIM3) return this.reg[APB1] & 2
    return true
  }

  read(address) {
    const addr = address >>> 0
    const base = (addr & ~0x3FF) >>> 0
    const r = this.reg
    if (!this.enabled(base)) return 0
    if (base === I2C1) return this.i2c.read(addr)
    if (base === SPI1) return this.spi.read(addr)
    if (addr === ICER || addr === ICER + 4) return r[addr - 128]
    if (addr === ISPR || addr === ISPR + 4 || addr === ICPR || addr === ICPR + 4) {
      const bank = addr & 4
      const sources = bank ? highWord(this.irqSources()) : lowWord(this.irqSources())
      return (r[ISPR + bank] | sources) >>> 0
    }
    if (PORTS.includes(base) && addr === base + 8) {
      if (!this.inputCache.has(base)) this.inputCache.set(base, this.pins(base, true))
      return this.inputCache.get(base)
    }
    if (addr === USART) {
      const sr = r[USART], cr1 = r[USART + 12], hasRx = Boolean(this.rx.length)
      const cache = this.uartCache
      if (!cache || cache.sr !== sr || cache.cr1 !== cr1 || cache.hasRx !== hasRx) {
        this.uartCache = { sr, cr1, hasRx, value: this.model.uart_status(sr, cr1, Number(hasRx)) >>> 0 }
      }
      return this.uartCache.value
    }
    if (addr === USART + 4) return this.rx.length && (this.read(USART) & 32) ? this.rx.shift() : 0
    if (addr === ADC + 76) {
      const value = r[addr]
      r[ADC] &= ~2
      if ((r[ADC + 8] & 1) && (this.adcRank || (r[ADC + 8] & 2))) this.adcSample()
      return value
    }
    if (addr === CLOCK) return this.us >>> 0
    if (addr === CLOCK + 4) return Math.floor(this.us / 1000) >>> 0
    if (addr === TIM3 + 36) return this.counter()
    if (addr === SYSTICK) {
      const ctrl = r[SYSTICK]
      r[SYSTICK] &= ~65536
      return ctrl
    }
    if (addr === SYSTICK + 8 && this.systickAt !== null) {
      return this.model.systick_current(BigInt(this.systickAt - this.us), r[SYSTICK],
        r[SYSTICK + 4], this.clocks.hclk) >>> 0
    }
    return r[addr]
  }

  write(address, value, mask = 0xFFFFFFFF) {
    const addr = address >>> 0
    const base = (addr & ~0x3FF) >>> 0
    const r = this.reg
    if (!this.enabled(base)) return
    if (addr === ISER || addr === ISER + 4 || addr === ISPR || addr === ISPR + 4) {
      r[addr] |= value
      return
    }
    if (addr === ICER || addr === ICER + 4 || addr === ICPR || addr === ICPR + 4) {
      r[addr - 128] &= ~value
      return
    }
    if (PORTS.includes(base)) {
      this.inputCache.delete(base)
      this.gpioWrite(base, addr - base, value, mask)
      return
    }
    value = (value | (r[addr] & ~mask)) >>> 0
    if (addr === RCC || addr === CFGR || addr === APB1 || addr === I2C1 || base === TIM3) {
      this.inputCache.delete(GPIOB)
    }
    if (addr === RCC || addr === CFGR || addr === CSR || addr === BDCR || addr === FLASH_ACR) {
      if ((addr === RCC || addr === CFGR) && (r[TIM3] & 1)) {
        r[TIM3 + 36] = this.counter()
        this.timerStart = this.us
      }
      this.clocks.write(addr, value)
      return
    }
    if (base === DMA1) {
      this.dma.write(addr, value)
      return
    }
    if (base === I2C1) {
      this.i2c.write(addr, value)
      return
    }
    if (base === SPI1) {
      this.spi.write(addr, value)
      return
    }
    if (addr >= SYSTICK && addr <= SYSTICK + 12) {
      this.systickWrite(addr, value)
      return
    }
    if (addr === USART) {
      r[USART] &= value | 0x80 // TXE is read-only, TC clears on writing zero.
      return
    }
    if (addr === USART + 12) this.inputCache.delete(GPIOA)
    if (addr === USART + 4) {
      r[USART] |= 0xC0
      if ((r[USART + 12] & 0x2008) === 0x2008 && this.tx.length < 8192) {
        const byte = value & 255
        this.tx.push(byte)
        if (byte === 10) this.newLine = true
        else if (this.newLine && byte !== 13) {
          this.txTimes.push(this.us / 1000)
          this.newLine = false
        }
      }
    }
    if (addr === ADC) {
      r[addr] &= value
      return
    }
    if (addr === ADC + 8) {
      const result = this.model.adc_start_control(value, r[addr])
      r[addr] = lowWord(result)
      if (highWord(result)) {
        this.adcRank = 0
        this.adcSample()
      }
      return
    }
    if (base === TIM3) {
      value &= 65535
      if (addr === TIM3 && ((value ^ r[addr]) & 1)) {
        r[TIM3 + 36] = this.counter()
        this.timerStart = this.us
      }
      if (addr === TIM3 + 36) this.timerStart = this.us
    }
    r[addr] = value
  }

  snapshot() {
    const r = this.reg
    const levels = Object.fromEntries(PORTS.map(port => [port, this.pins(port)]))
    const packed = Object.fromEntries(PORTS.map(port => [port,
      this.model.gpio_drivers(r[port], r[port + 4], r[port + 12], levels[port])]))
    const pins = {}, drivers = {}
    for (const [name, [port, n]] of PIN_ENTRIES) {
      pins[name] = (levels[port] >>> n) & 1
      drivers[name] = DRIVERS[Number((packed[port] >> BigInt(3 * n)) & 7n)]
    }
    let duty = null, hz = null
    if (this.pwmActive()) {
      drivers.PB0 = 'pwm'
      const period = r[TIM3 + 44] + 1
      duty = Math.min(100, roundDuty(100 * r[TIM3 + 60] / period))
      hz = roundEven(this.clocks.tim3 / (r[TIM3 + 40] + 1) / period)
    }
    const brr = r[USART + 8]
    const serial = decoder.decode(Uint8Array.from(this.tx))
    this.tx.length = 0
    // A partial line at the start of the next response gets its own stamp.
    const serialTimes = this.txTimes
    this.txTimes = []
    const bus = this.bus
    this.bus = []
    this.newLine = true
    return {
      time: this.us / 1000, serial, serialTimes, bus,
      pins, drivers, duty, pwmHz: hz, clockHz: this.clocks.hclk,
      baud: brr && (r[USART + 12] & 0x2000) ? roundEven(this.clocks.pclk2 / brr) : null,
      apb: Object.fromEntries(APB_ENTRIES.map(([name, addr]) => [name,
        addr === GPIOA + 8 || addr === GPIOB + 8 ? this.read(addr) : r[addr]])),
    }
  }
}
