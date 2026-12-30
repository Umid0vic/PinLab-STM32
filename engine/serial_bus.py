"""STM32F1 master transfers to the kit's TMP102 and MCP3008."""
from collections import deque


I2C1, SPI1 = 0x40005400, 0x40013000
I_DR, SR1, SR2 = I2C1 + 16, I2C1 + 20, I2C1 + 24
S_CR2, S_SR, S_DR = SPI1 + 4, SPI1 + 8, SPI1 + 12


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
        self.addr_seen = False
        self.addressed = False
        self.reading = False

    def _end_write(self):
        if self.addressed and not self.reading:
            if self.tx:
                self.pointer = self.tx[0] & 3
                if len(self.tx) >= 3 and self.pointer:
                    self.device[self.pointer] = int.from_bytes(self.tx[1:3], 'big')
            self.board.log('I2C1', f'0x48 W  {self.tx.hex(" ").upper() or "ACK"}')
        self.addressed = False
        self.tx.clear()

    def _address(self, data):
        r = self.r
        r[I2C1] &= ~0x100
        address = data >> 1
        self.reading = bool(data & 1)
        if self.temp is None or address != 0x48:
            r[SR1] = 0x400  # AF, address was not acknowledged
            rw = 'R' if self.reading else 'W'
            self.board.log('I2C1', f'0x{address:02X} {rw}  NACK')
            return
        self.addressed = True
        self.addr_seen = False
        r[SR1] = 2  # ADDR, cleared by reading SR1 then SR2
        r[SR2] = 3 if self.reading else 7
        if self.reading:
            # TMP102 default mode is a signed 12-bit code in bits 15..4.
            shift = 3 if self.device[1] & 0x10 else 4
            self.device[0] = (round(self.temp * 16) << shift) & 0xffff
            self.rx.extend(self.device[self.pointer].to_bytes(2, 'big'))

    def write(self, addr, value):
        r = self.r
        value &= 0xffff
        if addr == I2C1:
            if value & 0x8000 or not value & 1:
                self.addressed = False
                self.rx.clear()
                self.tx.clear()
                r[SR1] = r[SR2] = 0
            elif value & 0x100:  # START or repeated START
                self._end_write()
                self.rx.clear()
                r[SR1], r[SR2] = 1, 3  # SB, MSL and BUSY
            elif value & 0x200:
                self._end_write()
                # For a two-byte transfer the STM32 sets STOP before reading DR.
                r[SR1] &= 0x444
                r[SR2] = 0
                value &= ~0x200
        elif addr == I_DR:
            value &= 255
            if r[SR1] & 1:
                self._address(value)
            elif self.addressed and not self.reading:
                if len(self.tx) < 32:
                    self.tx.append(value)
                r[SR1] = 0x84  # TXE and BTF
        elif addr == SR1:
            value &= r[SR1]
        r[addr] = value

    def read(self, addr):
        r = self.r
        if addr == SR1 and r[SR1] & 2:
            self.addr_seen = True
        elif addr == SR2 and self.addr_seen:
            self.addr_seen = False
            if self.reading:
                # For a one-byte read ACK is disabled before clearing ADDR.
                if not r[I2C1] & 0xC00 and len(self.rx) == 2:
                    self.rx.pop()
                r[SR1] = 0x44 if len(self.rx) == 2 else 0x40
                data = bytes(self.rx).hex(' ').upper()
                self.board.log('I2C1', f'0x48 R  {data}')
            else:
                r[SR1] = 0x80
        elif addr == I_DR and self.rx:
            r[I_DR] = self.rx.popleft()
            r[SR1] = 0x40 if self.rx else 0
        return r[addr]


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
        self.tx.append(byte)
        pos = len(self.tx)
        if self.code is None or not self.selected:
            result = 0xff
        elif pos == 1:
            result = 0
        else:
            # MCP3008 start byte, single-ended channel select, dummy byte.
            code = self.code if self.tx[0] == 1 and self.tx[1] & 0xf0 == 0x80 else 0
            result = (code >> 8) & 3 if pos == 2 else code & 255
        self.rx.append(result)
        if pos == 3:
            self._log_frame()
        return result

    def write(self, addr, value):
        r = self.r
        if addr == S_DR:
            if r[SPI1] & 0x40:  # SPE
                if r[SPI1] & 0x800:  # DFF
                    r[addr] = self._exchange((value >> 8) & 255) << 8 | self._exchange(value & 255)
                else:
                    r[addr] = self._exchange(value & 255)
                r[S_SR] |= 3  # TXE, RXNE
            return
        if addr != S_SR:
            r[addr] = value & 0xffff

    def read(self, addr):
        if addr == S_DR:
            self.r[S_SR] &= ~1
        return self.r[addr]
