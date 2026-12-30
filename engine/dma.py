"""DMA1 channel registers and bounded transfer servicing between CPU slices."""
from .serial_bus import SPI1, S_CR2, S_SR, S_DR, I2C1, I_DR, SR1

DMA1 = 0x40020000
AHBENR = 0x40021014
ADC, USART = 0x40012400, 0x40013800
CHANNELS = tuple(DMA1 + 8 + n * 20 for n in range(7))
PERIPHERALS = {
    # Channel index, DR address, direction, label
    0: (ADC + 76, False, 'ADC1 RX'),
    1: (S_DR, False, 'SPI1 RX'),
    2: (S_DR, True, 'SPI1 TX'),
    3: (USART + 4, True, 'USART1 TX'),
    4: (USART + 4, False, 'USART1 RX'),
    5: (I_DR, True, 'I2C1 TX'),
    6: (I_DR, False, 'I2C1 RX'),
}


class DMA:
    def __init__(self, board):
        self.board = board
        self.r = board.reg
        self.counts = [0] * 7
        self.active = set()

    def write(self, addr, value):
        r = self.r
        if addr == DMA1 + 4:  # IFCR, write one to clear
            for n in range(7):
                flags = (value >> (4 * n)) & 15
                if flags:
                    r[DMA1] &= ~((15 if flags & 1 else flags) << (4 * n))
                    if not r[DMA1] & (14 << (4 * n)):
                        r[DMA1] &= ~(1 << (4 * n))
        elif CHANNELS[0] <= addr < CHANNELS[-1] + 16:
            n, offset = divmod(addr - CHANNELS[0], 20)
            ccr = CHANNELS[n]
            if offset == 0:
                if value & 1 and not r[ccr] & 1:
                    self.counts[n] = r[ccr + 4]
                    if self.counts[n]:
                        self.active.add(n)
                elif not value & 1:
                    self.active.discard(n)
                r[ccr] = value & 0x7fff
            elif not r[ccr] & 1:  # Counters and addresses lock while enabled.
                r[addr] = value & (65535 if offset == 4 else 0xffffffff)

    def pending(self):
        if not self.r[DMA1] or not self.r[AHBENR] & 1:
            return 0
        mask = 0
        for n, ccr in enumerate(CHANNELS):
            if (self.r[DMA1] >> (4 * n)) & self.r[ccr] & 14:
                mask |= 1 << (11 + n)
        return mask

    def _ready(self, n):
        r = self.r
        if not self.board._enabled(PERIPHERALS[n][0] & ~0x3ff):
            return False
        if n == 0:
            return r[ADC + 8] & 256 and r[ADC] & 2
        if n in (1, 2):
            if n == 2 and r[S_CR2] & 1 and r[S_SR] & 1:
                return False  # let the paired RX channel drain the last byte
            flag = 1 if n == 1 else 2
            return r[SPI1] & 0x40 and r[S_CR2] & flag and r[S_SR] & flag
        if n in (3, 4):
            request, status = (128, 128) if n == 3 else (64, 32)
            return r[USART + 20] & request and self.board.read(USART) & status
        return r[I2C1 + 4] & 0x800 and r[SR1] & (128 if n == 5 else 64)

    @staticmethod
    def _read(cpu, addr, size):
        # DMA operates only on the emulated flash and SRAM. Never dispatch
        # arbitrary addresses through MMIO, where accesses could recurse.
        if (0 <= addr <= 65536 - size or
                0x08000000 <= addr <= 0x08010000 - size or
                0x20000000 <= addr <= 0x20005000 - size):
            return int.from_bytes(cpu.mem_read(addr, size), 'little')
        raise ValueError('DMA source outside memory')

    @staticmethod
    def _write(cpu, addr, size, data):
        if 0x20000000 <= addr <= 0x20005000 - size:
            data &= (1 << (size * 8)) - 1
            cpu.mem_write(addr, data.to_bytes(size, 'little'))
        else:
            raise ValueError('DMA destination outside SRAM')

    def _transfer(self, cpu, n):
        r = self.r
        ccr = CHANNELS[n]
        ctl = r[ccr]
        memory_copy, tx = bool(ctl & 0x4000), bool(ctl & 16)
        psize, msize = 1 << (ctl >> 8 & 3), 1 << (ctl >> 10 & 3)
        paddr, maddr = r[ccr + 8], r[ccr + 12]
        done = self.counts[n] - r[ccr + 4]
        if ctl & 64:
            paddr += done * psize
        if ctl & 128:
            maddr += done * msize
        base, send, label = PERIPHERALS[n]
        try:
            if max(psize, msize) > 4:
                raise ValueError('Reserved DMA width')
            if memory_copy:
                label = 'Memory copy'
                if tx:
                    self._write(cpu, paddr, psize, self._read(cpu, maddr, msize))
                else:
                    self._write(cpu, maddr, msize, self._read(cpu, paddr, psize))
            elif paddr != base or send != tx:
                raise ValueError('Unsupported peripheral request')
            elif tx:
                mask = (1 << (psize * 8)) - 1
                self.board.write(paddr, self._read(cpu, maddr, msize) & mask, mask)
            else:
                value = self.board.read(paddr) & ((1 << (psize * 8)) - 1)
                self._write(cpu, maddr, msize, value)
        except ValueError as exc:
            self.active.discard(n)
            r[ccr] &= ~1
            r[DMA1] |= 9 << (n * 4)  # TEIF, GIF
            self.board.log('DMA1', f'CH{n+1}  {exc}')
            return False
        r[ccr + 4] -= 1
        left = r[ccr + 4]
        if left == 0:
            r[DMA1] |= 3 << (n * 4)  # TCIF, GIF
            self.board.log('DMA1', f'CH{n+1}  {label}  {self.counts[n]} × {msize} B')
            if (ctl & 32) and not memory_copy:
                r[ccr + 4] = self.counts[n]
            else:
                self.active.discard(n)
            return False
        if left == self.counts[n] // 2:
            r[DMA1] |= 5 << (n * 4)  # HTIF, GIF
            if ctl & 4:
                return False
        return True

    def service(self, cpu):
        if not self.active or not self.r[AHBENR] & 1:
            return
        # One item per active channel per round. Interleave SPI RX and TX
        # so each incoming byte is consumed before clocking the next one.
        ready = sorted(self.active)
        for _ in range(128):
            progress = False
            for n in ready[:]:
                if not self.r[CHANNELS[n]] & 0x4000 and not self._ready(n):
                    continue
                progress = True
                if not self._transfer(cpu, n):
                    ready.remove(n)
            if not progress or not ready:
                return
