"""Small memory-mapped peripheral models for the Blue Pill training board."""
from collections import defaultdict, deque

from .blood_runtime import u32, u64

from .clocks import ClockTree, RCC, CFGR, BDCR, CSR, FLASH_ACR
from .dma import ADC, USART, DMA, DMA1, CHANNELS, AHBENR
from .serial_bus import I2C, I2C1, I_DR, SR1, SR2, SPI, SPI1, S_DR, S_SR

APB2, APB1 = RCC + 0x18, RCC + 0x1C
GPIOA, GPIOB, GPIOC = 0x40010800, 0x40010C00, 0x40011000
PORTS = (GPIOA, GPIOB, GPIOC)
DRIVERS = ('input', 'low', 'high', 'pulldown', 'pullup', 'analog')
PINS = {
    f'P{letter}{n}': (port, n)
    for port, letter in zip(PORTS, 'ABC')
    for n in range(13 if letter == 'C' else 0, 16)
}
ADC_PINS = ('PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1')
TIM3 = 0x40000400
ISER, ICER = 0xE000E100, 0xE000E180
ISPR, ICPR = 0xE000E200, 0xE000E280
IABR = 0xE000E300
VTOR = 0xE000ED08
SYSTICK = 0xE000E010
CLOCK = 0x4002F000  # simulator only
APB2_BITS = {GPIOA: 2, GPIOB: 3, GPIOC: 4, ADC: 9, SPI1: 12, USART: 14}
APB_REGS = {
    'RCC_CR': RCC, 'RCC_CFGR': CFGR, 'FLASH_ACR': FLASH_ACR,
    'RCC_APB2ENR': APB2, 'RCC_APB1ENR': APB1, 'GPIOA_CRL': GPIOA,
    'GPIOA_IDR': GPIOA + 8, 'GPIOB_CRL': GPIOB, 'GPIOB_IDR': GPIOB + 8,
    'GPIOB_ODR': GPIOB + 12, 'GPIOC_CRH': GPIOC + 4, 'GPIOC_ODR': GPIOC + 12,
    'ADC1_DR': ADC + 76, 'USART1_BRR': USART + 8, 'TIM3_CCR3': TIM3 + 60,
    'RCC_AHBENR': AHBENR, 'USART1_CR3': USART + 20, 'ADC1_CR2': ADC + 8,
    'I2C1_CR1': I2C1, 'I2C1_SR1': SR1, 'I2C1_SR2': SR2, 'I2C1_DR': I_DR,
    'SPI1_CR1': SPI1, 'SPI1_SR': S_SR, 'SPI1_DR': S_DR, 'DMA1_ISR': DMA1,
    **{f'DMA1_CNDTR{i+1}': base + 4 for i, base in enumerate(CHANNELS)},
    'NVIC_ISER0': ISER, 'NVIC_ISER1': ISER + 4,
    'SysTick_LOAD': SYSTICK + 4, 'SysTick_CTRL': SYSTICK,
}


class Peripherals:
    def __init__(self):
        # Virtual time is measured in microseconds. The core starts on 8 MHz HSI.
        self.us = 0
        self.reg = defaultdict(int, {TIM3 + 44: 0xffff, USART: 0xc0})
        self.clocks = ClockTree(self.reg)
        for base in PORTS:
            self.reg[base] = self.reg[base + 4] = 0x44444444
        self.tx = bytearray()
        self.tx_times = []
        self.new_line = True
        self.rx = deque(maxlen=4096)
        self.adc = [0] * 32
        self.input_cache = {}
        self.uart_cache = None
        self.pulse_start = None
        self.echo_on = self.echo_off = 0
        self.systick_at = None
        self.systick_period = None
        self.irq_pending = False
        self.timer_start = 0
        self.dma = DMA(self)
        self.i2c = I2C(self)
        self.spi = SPI(self)
        self.adc_rank = 0
        self.bus = deque(maxlen=256)
        self.inputs({})

    def log(self, bus, detail):
        self.bus.append({'time': self.us / 1000, 'bus': bus, 'detail': detail})

    def inputs(self, signals):
        self.input_cache.clear()
        self.distance = signals.get('distance', 0)
        patches = signals.get('patches')
        # A manual map replaces the whole circuit for this tick. Explicit
        # zero drives a pin low, while an absent wire allows internal pulls.
        legacy = patches is None
        if legacy:
            patches = {
                'PA0': signals.get('adc', 0), 'PA1': 4095 * bool(signals.get('button')),
                'PA2': 4095 * bool(signals.get('motion')), 'PA3': signals.get('adc3', 0),
            }
        self.adc[:len(ADC_PINS)] = [patches.get(pin, 0) for pin in ADC_PINS]
        self.wired = dict.fromkeys(PORTS, 0)
        self.levels = dict.fromkeys(PORTS, 0)
        for pin, value in patches.items():
            port, n = PINS[pin]
            self.wired[port] |= 1 << n
            if value >= 2048:
                self.levels[port] |= 1 << n
        if 'PC13' not in patches:
            self.levels[GPIOC] |= 1 << 13  # LED and series resistor pull PC13 up when undriven.
        if legacy or self.distance:
            self.wired[GPIOB] |= 1 << 7  # The HC-SR04 drives PB7 low outside its echo pulse.
            self.levels[GPIOB] &= ~(1 << 7)
        if not self.distance:
            self.echo_on = self.echo_off = 0
            self.pulse_start = None
        self.i2c.temp = signals.get('tmp102')
        self.spi.code = signals.get('mcp3008')
        self.rx.extend(signals.get('rx', '').encode('utf-8', 'replace'))

    def _mode(self, port, index):
        return (self.reg[port + (4 if index >= 8 else 0)] >> (4 * (index & 7))) & 15

    def _pins(self, port, digital=False):
        r = self.reg
        port_b = port == GPIOB
        pwm = port_b and self._pwm_active()
        return u32('gpio_port_levels', PORTS.index(port), r[port], r[port + 4], r[port + 12],
                   self.wired[port], self.levels[port], digital,
                   port_b and self.echo_on <= self.us < self.echo_off,
                   r[USART + 12] if port == GPIOA else 0,
                   port_b and self.i2c.temp is not None and r[I2C1] & 1,
                   pwm, pwm and self._counter() < r[TIM3 + 60])

    def _pwm_active(self):
        r = self.reg
        # Skip the model call when the timer clock is disabled or stopped.
        return bool(r[APB1] & 2 and r[TIM3] & 1 and
                    u32('timer_pwm_active', r[GPIOB], r[APB1], r[TIM3],
                        r[TIM3 + 32], r[TIM3 + 28]))

    def _counter(self):
        r = self.reg
        return u32('timer_counter', r[TIM3 + 36], r[TIM3], self.us - self.timer_start,
                   self.clocks.tim3, r[TIM3 + 40], r[TIM3 + 44], wide=(2,))

    def _gpio_write(self, port, offset, value, mask):
        addr = port + offset
        old = self.reg[port + 12]
        if offset in (0, 4, 12, 16, 20):
            result = u64('gpio_write', old, self.reg.get(addr, 0), offset, value, mask)
            if offset in (0, 4, 12):
                self.reg[addr] = result & 0xFFFFFFFF
            self.reg[port + 12] = result >> 32
        new = self.reg[port + 12]
        if port == GPIOA:
            self.spi.select(bool(self._mode(GPIOA, 4) & 3) and not new & 16)
        if port == GPIOB and (old ^ new) & 64 and self._mode(GPIOB, 6) & 3:
            if new & 64:
                self.pulse_start = self.us
            elif self.pulse_start is not None and self.us - self.pulse_start >= 10:
                self.echo_on = self.us + 200
                self.echo_off = self.echo_on + self.distance * 58
                self.pulse_start = None

    def _systick_interval(self):
        return u64('systick_interval', self.reg[SYSTICK], self.reg[SYSTICK + 4], self.clocks.hclk)

    def _systick_write(self, addr, value):
        r = self.reg
        if addr == SYSTICK:
            r[addr] = value & 7
        elif addr == SYSTICK + 4:
            r[addr] = value & 0xFFFFFF
        elif addr == SYSTICK + 8:
            r[SYSTICK] &= ~65536
        if r[SYSTICK] & 1 and r[SYSTICK + 4]:
            self.systick_period = self._systick_interval()
            self.systick_at = self.us + self.systick_period
        else:
            self.systick_at = self.systick_period = None
            self.irq_pending = False

    def advance(self, us):
        # GPIOB only changes with virtual time when PWM is active or the echo
        # state changes. A disconnected sensor can be polled thousands of times
        # during its timeout without recomputing an identical register value.
        if GPIOB in self.input_cache and us != self.us:
            before = self.echo_on <= self.us < self.echo_off
            after = self.echo_on <= us < self.echo_off
            if before != after or self._pwm_active():
                self.input_cache.pop(GPIOB, None)
        self.us = us
        if self.systick_at is not None and us >= self.systick_at:
            # A change in the RCC clock applies to subsequent reloads.
            self.systick_period = self._systick_interval()
            self.systick_at += u64('systick_next', us - self.systick_at, 0,
                                   self.systick_period, wide=(0, 1, 2))
            self.reg[SYSTICK] |= 65536
            if self.reg[SYSTICK] & 2:
                self.irq_pending = True

    def _adc_sample(self):
        r = self.reg
        sequence = u32('adc_sequence', r[ADC + 4], r[ADC + 44], r[ADC + 48],
                       r[ADC + 52], self.adc_rank)
        r[ADC + 76] = self.adc[sequence & 31] << (4 if r[ADC + 8] & 0x800 else 0)
        r[ADC] |= 0x12  # STRT + EOC
        self.adc_rank = sequence >> 5

    def _irq_sources(self):
        r = self.reg
        return u64('nvic_sources', self.dma.pending(), r[USART + 12],
                   self.read(USART) if r[USART + 12] & 0x2000 else 0,
                   r[ADC + 4], r[ADC], r[I2C1 + 4], r[SR1], r[SPI1 + 4], r[S_SR])

    def next_exception(self):
        if self.irq_pending:
            return 15
        r = self.reg
        # Avoid crossing the WASM bridge in CPU slices with all IRQs disabled.
        if r[ISER] or r[ISER + 4]:
            return u32('nvic_exception', r[ISER], r[ISER + 4], self._irq_sources(),
                       r[ISPR], r[ISPR + 4], wide=(2,)) or None
        return None

    def enter_irq(self, number):
        if number == 15:
            self.irq_pending = False
        else:
            bank, bit = divmod(number - 16, 32)
            self.reg[ISPR + bank * 4] &= ~(1 << bit)
            self.reg[IABR + bank * 4] = 1 << bit

    def leave_irq(self):
        self.reg[IABR] = self.reg[IABR + 4] = 0

    def _enabled(self, base):
        if base in APB2_BITS:
            return self.reg[APB2] & (1 << APB2_BITS[base])
        if base == DMA1:
            return self.reg[AHBENR] & 1
        if base == I2C1:
            return self.reg[APB1] & (1 << 21)
        if base == TIM3:
            return self.reg[APB1] & 2
        return True

    def read(self, addr):
        base = addr & ~0x3ff
        r = self.reg
        if not self._enabled(base):
            return 0
        if base == I2C1:
            return self.i2c.read(addr)
        if base == SPI1:
            return self.spi.read(addr)
        if addr in (ICER, ICER + 4):
            return r[addr - 128]
        if addr in (ISPR, ISPR + 4, ICPR, ICPR + 4):
            bank = addr & 4
            return r[ISPR + bank] | (self._irq_sources() >> (bank * 8) & 0xffffffff)
        if base in PORTS and addr == base + 8:
            if base not in self.input_cache:
                self.input_cache[base] = self._pins(base, True)
            return self.input_cache[base]
        if addr == USART:
            key = (r[USART], r[USART + 12], bool(self.rx))
            if self.uart_cache is None or self.uart_cache[0] != key:
                self.uart_cache = key, u32('uart_status', *key)
            return self.uart_cache[1]
        if addr == USART + 4:
            return self.rx.popleft() if self.rx and self.read(USART) & 32 else 0
        if addr == ADC + 76:
            value = r[addr]
            r[ADC] &= ~2
            if r[ADC + 8] & 1 and (self.adc_rank or r[ADC + 8] & 2):
                self._adc_sample()
            return value
        if addr == CLOCK:
            return self.us & 0xffffffff
        if addr == CLOCK + 4:
            return (self.us // 1000) & 0xffffffff
        if addr == TIM3 + 36:
            return self._counter()
        if addr == SYSTICK:
            ctrl = r[SYSTICK]
            r[SYSTICK] &= ~65536
            return ctrl
        if addr == SYSTICK + 8 and self.systick_at is not None:
            return u32('systick_current', self.systick_at - self.us, r[SYSTICK],
                       r[SYSTICK + 4], self.clocks.hclk, wide=(0,))
        return r[addr]

    def write(self, addr, value, mask):
        base = addr & ~0x3ff
        r = self.reg
        if not self._enabled(base):
            return
        if addr in (ISER, ISER + 4, ISPR, ISPR + 4):
            r[addr] |= value
            return
        if addr in (ICER, ICER + 4, ICPR, ICPR + 4):
            r[addr - 128] &= ~value
            return
        if base in PORTS:
            self.input_cache.pop(base, None)
            self._gpio_write(base, addr - base, value, mask)
            return
        value |= r[addr] & ~mask
        if addr in (RCC, CFGR, APB1, I2C1) or base == TIM3:
            self.input_cache.pop(GPIOB, None)
        if addr in (RCC, CFGR, CSR, BDCR, FLASH_ACR):
            if addr in (RCC, CFGR) and r[TIM3] & 1:
                r[TIM3 + 36] = self._counter()
                self.timer_start = self.us
            self.clocks.write(addr, value)
            return
        if base == DMA1:
            self.dma.write(addr, value)
            return
        if base == I2C1:
            self.i2c.write(addr, value)
            return
        if base == SPI1:
            self.spi.write(addr, value)
            return
        if SYSTICK <= addr <= SYSTICK + 12:
            self._systick_write(addr, value)
            return
        if addr == USART:
            r[USART] &= value | 0x80  # TXE is read-only, TC clears on writing zero.
            return
        if addr == USART + 12:
            self.input_cache.pop(GPIOA, None)
        if addr == USART + 4:
            r[USART] |= 0xc0
            if r[USART + 12] & 0x2008 == 0x2008 and len(self.tx) < 8192:
                byte = value & 255
                self.tx.append(byte)
                if byte == 10:
                    self.new_line = True
                elif self.new_line and byte != 13:
                    self.tx_times.append(self.us / 1000)
                    self.new_line = False
        if addr == ADC:
            r[addr] &= value
            return
        if addr == ADC + 8:
            result = u64('adc_start_control', value, r[addr])
            r[addr] = result & 0xFFFFFFFF
            if result >> 32:
                self.adc_rank = 0
                self._adc_sample()
            return
        if base == TIM3:
            value &= 65535
            if addr == TIM3 and (value ^ r[addr]) & 1:
                r[TIM3 + 36] = self._counter()
                self.timer_start = self.us
            if addr == TIM3 + 36:
                self.timer_start = self.us
        r[addr] = value

    def snapshot(self):
        r = self.reg
        levels = {port: self._pins(port) for port in PORTS}
        pins = {name: (levels[port] >> n) & 1 for name, (port, n) in PINS.items()}
        packed_drivers = {port: u64('gpio_drivers', r[port], r[port + 4],
                                     r[port + 12], levels[port]) for port in PORTS}
        drivers = {pin: DRIVERS[(packed_drivers[port] >> (3 * bit)) & 7]
                   for pin, (port, bit) in PINS.items()}
        duty = hz = None
        if self._pwm_active():
            drivers['PB0'] = 'pwm'
            period = r[TIM3 + 44] + 1
            duty = min(100, round(100 * r[TIM3 + 60] / period, 2))
            hz = round(self.clocks.tim3 / (r[TIM3 + 40] + 1) / period)
        brr = r[USART + 8]
        serial = self.tx.decode('utf-8', errors='replace')
        self.tx.clear()
        # A partial line at the start of the next response gets its own stamp.
        # The monitor keeps the original stamp when joining fragments.
        serial_times, self.tx_times = self.tx_times, []
        bus = list(self.bus)
        self.bus.clear()
        self.new_line = True
        return {
            'time': self.us / 1000, 'serial': serial, 'serialTimes': serial_times, 'bus': bus,
            'pins': pins, 'drivers': drivers, 'duty': duty, 'pwmHz': hz,
            'clockHz': self.clocks.hclk,
            'baud': round(self.clocks.pclk2 / brr) if brr and r[USART + 12] & 0x2000 else None,
            'apb': {name: self.read(addr) if addr in (GPIOA + 8, GPIOB + 8) else r[addr]
                    for name, addr in APB_REGS.items()},
        }
