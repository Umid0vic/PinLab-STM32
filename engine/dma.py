"""DMA1 channel registers and bounded transfer servicing between CPU slices."""
from .blood_runtime import u32, u64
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

# Control, DMA request and status registers for each channel. UART status
# is computed by the board because it reflects bytes in the receive queue.
REQUESTS = (
    (ADC + 8, 0, ADC),
    (SPI1, S_CR2, S_SR),
    (SPI1, S_CR2, S_SR),
    (0, USART + 20, USART),
    (0, USART + 20, USART),
    (0, I2C1 + 4, SR1),
    (0, I2C1 + 4, SR1),
)


class DMA:
    def __init__(self, board):
        self.board = board
        self.r = board.reg
        self.counts = [0] * 7
        self.active = set()

    def write(self, addr, value):
        r = self.r
        if addr == DMA1 + 4:  # IFCR, write one to clear.
            r[DMA1] = u32('dma_clear_flags', r[DMA1], value)
        elif CHANNELS[0] <= addr < CHANNELS[-1] + 16:
            n, offset = divmod(addr - CHANNELS[0], 20)
            ccr = CHANNELS[n]
            if offset == 0:
                state = u64('dma_channel_write', r[ccr], value, r[ccr + 4],
                            self.counts[n], int(n in self.active))
                r[ccr] = state & 65535
                self.counts[n] = (state >> 16) & 65535
                if state >> 32:
                    self.active.add(n)
                else:
                    self.active.discard(n)
            else:
                result = u64('dma_register_write', r[ccr], offset, value)
                if result >> 32:
                    r[addr] = result & 0xffffffff

    def pending(self):
        r = self.r
        if not r[DMA1] or not r[AHBENR] & 1:
            return 0
        return u32('dma_pending', r[DMA1], r[AHBENR], *(r[ccr] for ccr in CHANNELS))

    def _ready(self, n):
        r = self.r
        primary, request, status = REQUESTS[n]
        clock_enabled = bool(self.board._enabled(PERIPHERALS[n][0] & ~0x3ff))
        return u32('dma_ready', n, r[CHANNELS[n]], int(clock_enabled),
                   r[primary] if primary else 0, r[request] if request else 0,
                   self.board.read(status) if status == USART else r[status])

    @staticmethod
    def _read(cpu, addr, size):
        # DMA operates only on the emulated flash and SRAM. Never dispatch
        # arbitrary addresses through MMIO, where accesses could recurse.
        if not u32('dma_memory_range', addr, size, 0):
            raise ValueError('DMA source outside memory')
        return int.from_bytes(cpu.mem_read(addr, size), 'little')

    @staticmethod
    def _write(cpu, addr, size, data):
        if not u32('dma_memory_range', addr, size, 1):
            raise ValueError('DMA destination outside SRAM')
        data &= u32('dma_width_mask', size)
        cpu.mem_write(addr, data.to_bytes(size, 'little'))

    def _transfer(self, cpu, n):
        r = self.r
        ccr = CHANNELS[n]
        ctl = r[ccr]
        count, left = self.counts[n], r[ccr + 4]
        addresses = u64('dma_transfer_addresses', ctl, r[ccr + 8], r[ccr + 12], count, left)
        paddr, maddr = addresses & 0xffffffff, addresses >> 32
        base, send, label = PERIPHERALS[n]
        plan = u32('dma_transfer_plan', ctl, paddr, base, int(send))
        psize, msize, operation = plan & 15, (plan >> 4) & 15, plan >> 8
        try:
            if operation == 0:
                raise ValueError('Reserved DMA width')
            if operation == 1:
                raise ValueError('Unsupported peripheral request')
            if operation in (2, 3):
                label = 'Memory copy'
                if operation == 2:
                    self._write(cpu, paddr, psize, self._read(cpu, maddr, msize))
                else:
                    self._write(cpu, maddr, msize, self._read(cpu, paddr, psize))
            elif operation == 4:
                mask = u32('dma_width_mask', psize)
                self.board.write(paddr, self._read(cpu, maddr, msize) & mask, mask)
            else:
                value = self.board.read(paddr) & u32('dma_width_mask', psize)
                self._write(cpu, maddr, msize, value)
        except ValueError as exc:
            state = u64('dma_transfer_failure', ctl, r[DMA1], n)
            r[DMA1], r[ccr] = state & 0xffffffff, state >> 32
            self.active.discard(n)
            self.board.log('DMA1', f'CH{n+1}  {exc}')
            return False
        state = u64('dma_transfer_finish', ctl, r[DMA1], n, count, left)
        r[DMA1], r[ccr + 4] = state & 0xffffffff, (state >> 32) & 65535
        action = state >> 48
        if action in (2, 3):
            self.board.log('DMA1', f'CH{n+1}  {label}  {count} × {msize} B')
            if action == 2:
                self.active.discard(n)
        return action == 0

    def service(self, cpu):
        if not self.active or not self.r[AHBENR] & 1:
            return
        # One item per active channel per round. Interleave SPI RX and TX
        # so each incoming byte is consumed before clocking the next one.
        ready = sorted(self.active)
        for _ in range(128):
            progress = False
            for n in ready[:]:
                if not self._ready(n):
                    continue
                progress = True
                if not self._transfer(cpu, n):
                    ready.remove(n)
            if not progress or not ready:
                return
