// STM32F103 clock register storage. Blood calculates clock transitions.
import { highWord, lowWord } from './blood.mjs'

export const RCC = 0x40021000
export const CR = RCC, CFGR = RCC + 4, BDCR = RCC + 32, CSR = RCC + 36
export const FLASH_ACR = 0x40022000
export const HSI_HZ = 8_000_000

export class ClockTree {
  constructor(registers, model) {
    this.r = registers
    this.model = model
    this.r[CR] = 0x83 // HSI enabled and ready, default trim
    this.hclk = this.pclk1 = this.pclk2 = this.tim3 = HSI_HZ
  }

  write(address, value) {
    const r = this.r, model = this.model
    if (address === FLASH_ACR || address === BDCR || address === CSR) {
      r[address] = model.clock_aux(Number(address !== FLASH_ACR), value)
      return
    }
    const registers = model.clock_state(r[CR], r[CFGR], Number(address === CFGR), value)
    r[CR] = lowWord(registers)
    r[CFGR] = highWord(registers)
    const coreBus = model.clock_core_bus(r[CFGR])
    const secondBus = model.clock_second_bus(r[CFGR])
    this.hclk = lowWord(coreBus)
    this.pclk1 = highWord(coreBus)
    this.pclk2 = lowWord(secondBus)
    this.tim3 = highWord(secondBus)
  }
}
