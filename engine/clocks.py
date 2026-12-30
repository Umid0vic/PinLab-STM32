"""Clock selection and dividers for the STM32F103 medium-density Blue Pill."""
RCC = 0x40021000
CR, CFGR, BDCR, CSR = RCC, RCC + 4, RCC + 32, RCC + 36
FLASH_ACR = 0x40022000

HSI_HZ = HSE_HZ = 8_000_000
HSI_ON, HSE_ON, PLL_ON = 1, 1 << 16, 1 << 24
READY_BITS = (HSI_ON | HSE_ON | PLL_ON) << 1
AHB_DIV = (1,) * 8 + (2, 4, 8, 16, 64, 128, 256, 512)
APB_DIV = (1, 1, 1, 1, 2, 4, 8, 16)


class ClockTree:
    def __init__(self, registers):
        self.r = registers
        self.r[CR] = 0x83  # HSI enabled and ready, default trim
        self.hclk = self.pclk1 = self.pclk2 = self.tim3 = HSI_HZ

    def write(self, address, value):
        r = self.r
        if address == FLASH_ACR:
            # PREFETCH status follows the enable bit. LATENCY is retained.
            r[address] = (value & 31) | ((value & 16) << 1)
            return
        if address in (BDCR, CSR):
            # LSE and LSI are ready immediately after enable.
            r[address] = (value & ~2) | ((value & 1) << 1)
            return
        current = r[CFGR] >> 2 & 3
        if address == CR:
            # An oscillator driving SYSCLK cannot be turned off in place.
            value |= (HSI_ON, HSE_ON, PLL_ON)[current]
            if value & PLL_ON:
                value |= HSE_ON if r[CFGR] & (1 << 16) else HSI_ON
            r[CR] = (value & ~READY_BITS) | ((value & (HSI_ON | HSE_ON | PLL_ON)) << 1)
        elif address == CFGR:
            r[CFGR] = (value & ~12) | (current << 2)  # SWS is read-only
        requested = r[CFGR] & 3
        if requested < 3 and r[CR] & (HSI_ON, HSE_ON, PLL_ON)[requested]:
            current = requested
            r[CFGR] = (r[CFGR] & ~12) | (current << 2)
        cfg = r[CFGR]
        pll_input = HSI_HZ // 2
        if cfg & (1 << 16):
            pll_input = HSE_HZ // (2 if cfg & (1 << 17) else 1)
        pll = pll_input * min(16, 2 + (cfg >> 18 & 15))
        sysclk = (HSI_HZ, HSE_HZ, pll)[current]
        self.hclk = sysclk // AHB_DIV[cfg >> 4 & 15]
        div1, div2 = APB_DIV[cfg >> 8 & 7], APB_DIV[cfg >> 11 & 7]
        self.pclk1 = self.hclk // div1
        self.pclk2 = self.hclk // div2
        self.tim3 = self.pclk1 * (2 if div1 > 1 else 1)
