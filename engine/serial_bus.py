"""STM32 bus adapters for Blood register transitions and host trace queues."""
from collections import deque

from .blood_runtime import u32, u64

I2C1, SPI1 = 0x40005400, 0x40013000
I_DR, SR1, SR2 = I2C1 + 16, I2C1 + 20, I2C1 + 24
S_CR2, S_SR, S_DR = SPI1 + 4, SPI1 + 8, SPI1 + 12

# Shared ABI with blood/src/serial.blood. The low three control bits are
# persistent state. The remaining bits tell the adapter which I/O to perform.
I2C_STATE = 7
I2C_READING = 2
I2C_END_WRITE, I2C_CLEAR_TX, I2C_CLEAR_RX = 8, 16, 32
I2C_CLEAR_START, I2C_NACK, I2C_PREPARE_READ = 64, 128, 256
I2C_PUSH_TX, I2C_POP_RX, I2C_TRUNC_RX, I2C_LOG_READ = 512, 1024, 2048, 4096
I2C_UPDATE_WORD, I2C_LOG_WRITE = 1 << 18, 1 << 19


class I2C:
    """7-bit addressing, TMP102 register pointer and two-byte readout."""

    def __init__(self, board):
        self.board = board
        self.r = board.reg
        self.temp = None
        self.pointer = 0
        self.device = [0, 0x60A0, 0x4B00, 0x5000]
        self.rx = deque()
        self.tx = bytearray()
        self.state = 0

    def _end_write(self):
        first, second, third = (self.tx[:3] + bytearray(3))[:3]
        result = u32('i2c_finish_write', self.state, self.pointer, len(self.tx),
                     first, second, third)
        self.pointer = (result >> 16) & 3
        if result & I2C_UPDATE_WORD:
            self.device[self.pointer] = result & 65535
        if result & I2C_LOG_WRITE:
            self.board.log('I2C1', f'0x48 W  {self.tx.hex(" ").upper() or "ACK"}')
        self.tx.clear()

    def _apply(self, packed):
        value = packed & 65535
        self.r[SR1] = (packed >> 16) & 65535
        self.r[SR2] = (packed >> 32) & 65535
        control = packed >> 48
        self.state = control & I2C_STATE
        return value, control

    def write(self, addr, value):
        r = self.r
        packed = u64('i2c_write', addr - I2C1, value, r[SR1], r[SR2], self.state,
                     int(self.temp is not None), len(self.tx))
        # Complete the preceding transaction with its original state first.
        if packed >> 48 & I2C_END_WRITE:
            self._end_write()
        value, control = self._apply(packed)
        if control & I2C_CLEAR_TX:
            self.tx.clear()
        if control & I2C_CLEAR_RX:
            self.rx.clear()
        if control & I2C_CLEAR_START:
            r[I2C1] &= ~0x100
        if control & I2C_NACK:
            rw = 'R' if self.state & I2C_READING else 'W'
            self.board.log('I2C1', f'0x{value >> 1:02X} {rw}  NACK')
        if control & I2C_PREPARE_READ:
            self.device[0] = u32('tmp102_word', round(self.temp * 16), self.device[1])
            self.rx.extend(self.device[self.pointer].to_bytes(2, 'big'))
        if control & I2C_PUSH_TX:
            self.tx.append(value)
        r[addr] = value

    def read(self, addr):
        r = self.r
        first = self.rx[0] if self.rx else 0
        packed = u64('i2c_read', addr - I2C1, r[addr], r[I2C1], r[SR1], r[SR2],
                     self.state, len(self.rx), first)
        value, control = self._apply(packed)
        if control & I2C_TRUNC_RX:
            self.rx.pop()
        if control & I2C_LOG_READ:
            data = bytes(self.rx).hex(' ').upper()
            self.board.log('I2C1', f'0x48 R  {data}')
        if control & I2C_POP_RX:
            self.rx.popleft()
            r[addr] = value
        return value


class SPI:
    """8-bit, MSB-first SPI1 transactions with PA4 as active-low chip select."""

    def __init__(self, board):
        self.board = board
        self.r = board.reg
        self.r[S_SR] = 2  # TXE
        self.code = None
        self.selected = False
        self.tx = bytearray()
        self.rx = bytearray()

    def select(self, selected):
        if self.selected != selected:
            if self.tx:
                self._log_frame()
            self.selected = selected

    def _log_frame(self):
        sent, received = self.tx.hex(' ').upper(), self.rx.hex(' ').upper()
        suffix = '  CS high' if not self.selected else ('  disconnected' if self.code is None else '')
        self.board.log('SPI1', f'TX {sent}  RX {received}{suffix}')
        self.tx.clear()
        self.rx.clear()

    def _exchange(self, byte):
        first, second = (self.tx[:2] + bytearray(2))[:2]
        packed = u32('spi_exchange', byte, len(self.tx), first, second,
                     int(self.code is not None), int(self.selected), self.code or 0)
        result = packed & 255
        self.tx.append(byte)
        self.rx.append(result)
        if packed & 256:
            self._log_frame()
        return result

    def write(self, addr, value):
        r = self.r
        packed = u64('spi_write', addr - SPI1, value, r[SPI1], r[S_SR])
        action = packed >> 32
        if action == 0:
            return
        value = packed & 65535
        if action == 3:
            value = self._exchange(value >> 8) << 8 | self._exchange(value & 255)
        elif action == 2:
            value = self._exchange(value & 255)
        r[addr] = value
        r[S_SR] = (packed >> 16) & 65535

    def read(self, addr):
        if addr == S_DR:
            self.r[S_SR] = u32('spi_read', addr - SPI1, self.r[S_SR])
        return self.r[addr]
