"""Execute compiled ARM Thumb firmware with a small STM32F103 board model."""
from bisect import bisect_right
from io import BytesIO
from struct import pack, unpack
from time import monotonic

from capstone import Cs, CS_ARCH_ARM, CS_MODE_THUMB, CS_MODE_MCLASS
from elftools.elf.elffile import ELFFile
import unicorn as uc
from unicorn import arm_const as arm

from .compiler import BuildError, compile_firmware
from .peripherals import Peripherals, SYSTICK, VTOR

FLASH, FLASH_SIZE = 0x08000000, 64 * 1024
SRAM, RAM_SIZE = 0x20000000, 20 * 1024
RETURN = 0x1FFFF000
PERIPHERALS, PERIPHERAL_SIZE = 0x40000000, 0x30000
REGISTERS = {
    name: getattr(arm, 'UC_ARM_REG_' + name.upper())
    for name in [*(f'r{i}' for i in range(13)), 'sp', 'lr', 'pc', 'xpsr']
}
FRAME = ['r0', 'r1', 'r2', 'r3', 'r12', 'lr', 'pc', 'xpsr']


class Machine:
    """One running program. The caller serializes access to tick for this board."""

    def __init__(self, source, files=None):
        elf, warnings = compile_firmware(source, files)
        self._load_elf(elf, warnings)

    @classmethod
    def from_elf(cls, elf, warnings=''):
        """Boot an executable produced by a PinLab-compatible compiler."""
        machine = cls.__new__(cls)
        machine._load_elf(elf, warnings)
        return machine

    def _load_elf(self, elf, warnings):
        self.elf, self.warnings = elf, warnings
        self._setup()
        try:
            self._boot(ELFFile(BytesIO(self.elf)))
        except Exception as exc:
            # Browser adapters own callback proxies that need explicit release.
            close = getattr(self.cpu, 'close', None)
            if close:
                close()
            if isinstance(exc, BuildError):
                raise
            raise BuildError('Could not boot this firmware. Check main and the memory layout.') from exc

    @classmethod
    def from_binary(cls, image):
        """Boot an STM32F103C8 flash image with no host symbol or DWARF parsing."""
        if not isinstance(image, (bytes, bytearray)) or not 8 <= len(image) <= FLASH_SIZE:
            raise BuildError('Expected an 8-byte to 64 KiB flash image.')
        image = bytes(image)
        sp, entry = unpack('<II', image[:8])
        if sp % 4 or not SRAM < sp <= SRAM + RAM_SIZE:
            raise BuildError('Initial stack pointer must be word-aligned in the 20 KiB SRAM.')
        if not entry & 1 or not FLASH + 8 <= (entry & ~1) <= FLASH + len(image) - 2:
            raise BuildError('Reset vector must point to Thumb code in the supplied flash image.')
        machine = cls.__new__(cls)
        machine.elf = b''
        machine.warnings = ''
        machine._setup()
        machine.raw = True
        cpu = machine.cpu
        contents = image.ljust(FLASH_SIZE, b'\xff')
        cpu.mem_write(FLASH, contents)
        cpu.mem_write(0, contents)
        cpu.reg_write(arm.UC_ARM_REG_SP, sp)
        cpu.reg_write(arm.UC_ARM_REG_PC, entry)
        return machine

    def _setup(self):
        self.raw = False
        self.default_vector = None
        self.addresses = []
        self.cpu = cpu = uc.Uc(uc.UC_ARCH_ARM, uc.UC_MODE_THUMB | uc.UC_MODE_MCLASS)
        cpu.ctl_set_cpu_model(arm.UC_CPU_ARM_CORTEX_M3)
        self.board = Peripherals()
        self.stopped = False
        self.error = ''
        self.break_hit = False
        self.resume_at = None
        self.breakpoints = {}
        self.sleep_until = 0
        self.used_service = False
        self.irq_context = None
        self.disassembler = Cs(CS_ARCH_ARM, CS_MODE_THUMB | CS_MODE_MCLASS)
        self.locations = {}
        self.line_addresses = {}
        self._map_memory()

    def _map_memory(self):
        cpu = self.cpu
        for address, size in [(FLASH, FLASH_SIZE), (0, FLASH_SIZE), (RETURN, 4096)]:
            cpu.mem_map(address, size, uc.UC_PROT_READ | uc.UC_PROT_EXEC)
        cpu.mem_map(SRAM, RAM_SIZE)
        cpu.mem_write(RETURN, b'\xfa\xdf')  # svc #250, end the simulated interrupt
        for base, size in [(PERIPHERALS, PERIPHERAL_SIZE), (0xE000E000, 0x1000)]:
            cpu.mmio_map(base, size, self._read, base, self._write, base)
        # Each Cortex-M3 bit-band alias word accesses one bit in its source
        # region. Only map the implemented SRAM and peripheral address ranges.
        for base, size in [(SRAM, RAM_SIZE), (PERIPHERALS, PERIPHERAL_SIZE)]:
            cpu.mmio_map(base + 0x02000000, size * 32,
                         self._read_bit, base, self._write_bit, base)
        cpu.hook_add(uc.UC_HOOK_INTR, self._interrupt)
        cpu.hook_add(uc.UC_HOOK_MEM_INVALID, self._fault)

    def _boot(self, elf):
        for segment in elf.iter_segments(type='PT_LOAD'):
            address = segment['p_paddr']
            if not segment['p_filesz']:
                continue
            if not FLASH <= address <= FLASH + FLASH_SIZE - segment['p_filesz']:
                raise BuildError('Firmware load section outside 64 KiB flash.')
            self.cpu.mem_write(address, segment.data())
            self.cpu.mem_write(address - FLASH, segment.data())
        for section in elf.iter_sections():
            if section.compressed or section.name.startswith('.zdebug'):
                raise BuildError('Compressed debug sections are unsupported.')
        debug = elf.get_dwarf_info(follow_links=False)
        for cu in debug.iter_CUs():
            lines = debug.line_program_for_CU(cu)
            if not lines:
                continue
            for entry in lines.get_entries():
                s = entry.state
                if s and FLASH <= s.address < FLASH + FLASH_SIZE:
                    name = lines.header.file_entry[s.file - 1].name
                    if s.end_sequence or name != b'main.c':
                        self.locations[s.address] = 0
                    elif s.line:
                        self.locations[s.address] = s.line
                        if s.is_stmt:
                            self.line_addresses.setdefault(s.line, s.address)
        self.addresses = sorted(self.locations)
        cpu = self.cpu
        sp, entry = unpack('<II', cpu.mem_read(FLASH, 8))
        symbols = elf.get_section_by_name('.symtab')
        main = symbols.get_symbol_by_name('main')[0]['st_value'] & ~1
        exits = symbols.get_symbol_by_name('PinLab_Exit')
        defaults = symbols.get_symbol_by_name('Default_Handler')
        self.default_vector = defaults[0]['st_value'] if defaults else None
        if exits:
            addr = exits[0]['st_value'] & ~1
            cpu.hook_add(uc.UC_HOOK_CODE, self._exit, begin=addr, end=addr)
        cpu.reg_write(arm.UC_ARM_REG_SP, sp)
        cpu.emu_start(entry, main, count=100000)
        if self.pc != main or self.stopped:
            raise BuildError(self.error or 'The reset handler could not reach main().')

    @property
    def pc(self):
        return self.cpu.reg_read(arm.UC_ARM_REG_PC)

    def _exit(self, cpu, address, size, user):
        self.stopped = True
        cpu.emu_stop()

    def _fault(self, cpu, access, addr, size, value, user):
        self.error = f'Invalid memory access at 0x{addr:08X}, PC 0x{self.pc:08X}.'
        self.stopped = True
        return False

    def _read(self, cpu, offset, size, base):
        addr = base + offset
        return (self.board.read(addr & ~3) >> (8 * (offset & 3))) & ((1 << (size * 8)) - 1)

    def _write(self, cpu, offset, size, value, base):
        addr = base + offset
        shift = 8 * (offset & 3)
        self.board.write(addr & ~3, value << shift, ((1 << (8 * size)) - 1) << shift)

    def _read_bit(self, cpu, offset, size, base):
        word, bit = divmod(offset // 4, 32)
        addr = base + word * 4
        value = (int.from_bytes(cpu.mem_read(addr, 4), 'little') if base == SRAM
                 else self.board.read(addr))
        return (value >> bit) & 1

    def _write_bit(self, cpu, offset, size, value, base):
        word, bit = divmod(offset // 4, 32)
        addr = base + word * 4
        mask = 1 << bit
        data = (value & 1) << bit
        if base == SRAM:
            original = int.from_bytes(cpu.mem_read(addr, 4), 'little')
            cpu.mem_write(addr, pack('<I', (original & ~mask) | data))
        else:
            self.board.write(addr, data, mask)

    def _interrupt(self, cpu, kind, user):
        # Unicorn handles the ISA while the lab handles the SVC environment.
        cpu.emu_stop()
        self.used_service = True
        if kind != 2 or self.pc < 2:
            self.error = f'Unhandled processor exception {kind} at 0x{self.pc:08X}.'
            self.stopped = True
            return
        command = cpu.mem_read(self.pc - 2, 1)[0]
        if command == 250 and self.irq_context is not None and self.pc == RETURN + 2:
            self.irq_return = True
        elif self.raw:
            self.error = f'SVC #{command} is unsupported in imported binary firmware.'
            self.stopped = True
        elif command == 0:
            self.stopped = True
        elif command in (1, 2):
            if self.irq_context is not None:
                self.stopped = True
                self.error = 'Keep interrupt handlers short. Call delay or delayUs only in main.'
            else:
                duration = cpu.reg_read(arm.UC_ARM_REG_R0) * (1000 if command == 2 else 1)
                self.sleep_until = self.board.us + max(duration, 1)
        else:
            self.error = f'Unsupported SVC #{command}.'
            self.stopped = True

    def _enter_irq(self, number):
        cpu = self.cpu
        self.board.enter_irq(number)
        vtor = self.board.reg[VTOR] & ~127
        if not (vtor < FLASH_SIZE or FLASH <= vtor < FLASH + FLASH_SIZE or
                SRAM <= vtor < SRAM + RAM_SIZE):
            self.error = 'Vector table outside flash or SRAM.'
            self.stopped = True
            return
        vector, = unpack('<I', cpu.mem_read(vtor + number * 4, 4))
        if vector == self.default_vector:
            self.error = f'IRQ {number - 16} entered Default_Handler. Provide an interrupt handler.'
            self.stopped = True
            return
        if not vector & 1:
            self.error = f'Invalid interrupt vector for exception {number}.'
            self.stopped = True
            return
        self.irq_context = cpu.context_save()
        self.irq_return = False
        sp = (cpu.reg_read(arm.UC_ARM_REG_SP) - 32) & ~7
        if not SRAM <= sp <= SRAM + RAM_SIZE - 32:
            self.error = 'Stack overflow during interrupt entry.'
            self.stopped = True
            return
        cpu.mem_write(sp, pack('<8I', *(cpu.reg_read(REGISTERS[n]) for n in FRAME)))
        cpu.reg_write(arm.UC_ARM_REG_SP, sp)
        cpu.reg_write(arm.UC_ARM_REG_LR, RETURN | 1)
        cpu.reg_write(arm.UC_ARM_REG_IPSR, number)
        cpu.reg_write(arm.UC_ARM_REG_PC, vector)

    def _break(self, cpu, address, size, user):
        if self.resume_at == address:
            self.resume_at = None
            return
        self.resume_at = address
        self.break_hit = True
        cpu.emu_stop()

    def _set_breakpoints(self, lines):
        active = {self.line_addresses[n] for n in lines if n in self.line_addresses}
        old = set(self.breakpoints)
        for address in old - active:
            self.cpu.hook_del(self.breakpoints.pop(address))
        for address in active - old:
            self.breakpoints[address] = self.cpu.hook_add(
                uc.UC_HOOK_CODE, self._break, begin=address, end=address)
        if active != old:
            self.cpu.ctl_flush_tb()
        if self.resume_at not in active:
            self.resume_at = None

    def _run(self, ms):
        board = self.board
        single = ms == -1
        target = board.us + ms * 1000
        # A runaway user loop must yield to the UI even if it never calls delay.
        deadline = monotonic() + 0.18
        while not self.stopped and (single or board.us < target):
            if monotonic() >= deadline:
                break
            if board.systick_at and board.reg[SYSTICK] & 2 and board.systick_period < 1000:
                self.error = 'The simulator supports SysTick interrupts at periods of 1 ms or longer.'
                self.stopped = True
                break
            if self.irq_context is None:
                number = board.next_exception()
                if number and not self.cpu.reg_read(arm.UC_ARM_REG_PRIMASK):
                    self._enter_irq(number)
                    if self.stopped:
                        break
                elif self.sleep_until > board.us:
                    wake = self.sleep_until
                    if board.systick_at and board.reg[SYSTICK] & 2:
                        wake = min(wake, board.systick_at)
                    if board.dma.active:
                        wake = min(wake, board.us + 250)
                        board.dma.service(self.cpu)
                    board.advance(wake if single else min(wake, target))
                    continue
            # At most 250 us per CPU slice. Delays advance directly to their deadline.
            span = min(250, target - board.us)
            if board.systick_at:
                span = min(span, board.systick_at - board.us)
            self.used_service = False
            self.cpu.emu_start(self.pc | 1, 0, count=1 if single else max(1, span * 2))
            if board.dma.active:
                board.dma.service(self.cpu)
            if self.irq_context is not None and self.irq_return:
                board.leave_irq()
                self.cpu.context_restore(self.irq_context)
                self.irq_context = None
            if single or self.break_hit:
                break
            if not self.used_service:
                board.advance(board.us + span)

    def _line(self, address):
        i = bisect_right(self.addresses, address)
        return self.locations[self.addresses[i - 1]] if i else 0

    def _source_line(self, registers):
        if self.raw:
            return 0
        line = self._line(registers['pc']) or self._line((registers['lr'] & ~1) - 2)
        if line or self.stopped:
            return line
        # A HAL helper may itself call HAL_GetTick, leaving LR inside library
        # code. Check saved Thumb return addresses for a call in main.c.
        sp = registers['sp']
        if SRAM <= sp < SRAM + RAM_SIZE:
            count = min(64, (SRAM + RAM_SIZE - sp) // 4)
            words = unpack(f'<{count}I', self.cpu.mem_read(sp, 4 * count))
            for word in words:
                address = word - 5  # LR is PC after a 32-bit BL, with T-bit set.
                if word & 1 and FLASH <= address < FLASH + FLASH_SIZE - 4:
                    line = self._line(address)
                    if line:
                        a, b = unpack('<HH', self.cpu.mem_read(address, 4))
                        if a & 0xf800 == 0xf000 and b & 0xd000 == 0xd000:
                            return line
        return 0

    def tick(self, ms, inputs):
        """Advance virtual time, snapshot at 0, or step one instruction at -1."""
        self.board.inputs(inputs)
        self.break_hit = False
        self._set_breakpoints([] if ms < 0 else inputs.get('breakpoints', ()))
        try:
            if ms:
                self._run(ms)
        except uc.UcError as exc:
            self.stopped = True
            self.error = self.error or f'CPU fault at 0x{self.pc:08X}: {exc}'
        registers = {k: self.cpu.reg_read(v) for k, v in REGISTERS.items()}
        pc = registers['pc']
        line = self._source_line(registers)
        asm = ''
        if (pc < FLASH_SIZE or FLASH <= pc < FLASH + FLASH_SIZE or
                SRAM <= pc < SRAM + RAM_SIZE or pc == RETURN):
            try:
                op = next(self.disassembler.disasm(self.cpu.mem_read(pc, 4), pc, count=1), None)
                if op:
                    asm = f'{op.mnemonic} {op.op_str}'.strip()
            except uc.UcError:
                pass
        result = self.board.snapshot()
        result.update({
            'registers': registers, 'asm': asm, 'stopped': self.stopped,
            'error': self.error, 'line': line, 'break': self.break_hit,
        })
        return result
