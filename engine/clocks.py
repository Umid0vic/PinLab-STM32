"""Clock register storage and Blood model adapter for the STM32F103."""

from .blood_runtime import u32, u64

RCC = 0x40021000
CR, CFGR, BDCR, CSR = RCC, RCC + 4, RCC + 32, RCC + 36
FLASH_ACR = 0x40022000
HSI_HZ = HSE_HZ = 8_000_000


class ClockTree:
    def __init__(self, registers):
        self.r = registers
        self.r[CR] = 0x83  # HSI enabled and ready, default trim
        self.hclk = self.pclk1 = self.pclk2 = self.tim3 = HSI_HZ

    def write(self, address, value):
        r = self.r
        if address in (FLASH_ACR, BDCR, CSR):
            r[address] = u32('clock_aux', int(address != FLASH_ACR), value)
            return
        registers = u64('clock_state', r[CR], r[CFGR], int(address == CFGR), value)
        r[CR], r[CFGR] = registers & 0xFFFFFFFF, registers >> 32
        core_bus = u64('clock_core_bus', r[CFGR])
        second_bus = u64('clock_second_bus', r[CFGR])
        self.hclk, self.pclk1 = core_bus & 0xFFFFFFFF, core_bus >> 32
        self.pclk2, self.tim3 = second_bus & 0xFFFFFFFF, second_bus >> 32
