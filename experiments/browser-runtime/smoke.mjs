import { readFile } from 'node:fs/promises'
import { loadPyodide } from 'pyodide'
import { installUnicornBridge } from './unicorn-bridge.mjs'
import { installBloodBridge } from './blood-bridge.mjs'

const loadStart = performance.now()
const py = await loadPyodide()
await installBloodBridge(py, await readFile(new URL('../../engine/blood/peripherals.wasm', import.meta.url)))
const runtime = await installUnicornBridge(py, await readFile(new URL('./unicorn_shim.py', import.meta.url), 'utf8'))
console.log(`Runtime initialization: ${Math.round(performance.now() - loadStart)} ms`)
py.runPython(`
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS
from unicorn.arm_const import UC_ARM_REG_R0
cpu = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
cpu.mem_map(0x10000, 4096)
cpu.mem_write(0x10000, b'\\x01\\x20\\x02\\x30\\xfe\\xe7')
cpu.emu_start(0x10001, 0, count=2)
assert cpu.reg_read(UC_ARM_REG_R0) == 3
# Verify an address-specific breakpoint added after a translated block exists.
from unicorn import UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_PC
cpu.emu_start(0x10001, 0, count=2)
hits = []
def hit(cpu, address, size, user):
    hits.append(address)
    cpu.emu_stop()
key = cpu.hook_add(UC_HOOK_CODE, hit, begin=0x10002, end=0x10002)
cpu.ctl_flush_tb()
cpu.emu_start(0x10001, 0, count=2)
assert hits == [0x10002]
assert cpu.reg_read(UC_ARM_REG_PC) == 0x10002
cpu.hook_del(key)
cpu.ctl_flush_tb()
cpu.emu_start(0x10001, 0, count=2)
assert hits == [0x10002]
cpu.close()
print('Thumb CPU execution passed')
`)

// Only the CPU, existing peripheral models, and boot of prebuilt binary are
// in this experiment. No host compiler or disassembly is required.
for (const name of ['__init__.py', 'clocks.py', 'blood_runtime.py', 'dma.py', 'peripherals.py', 'serial_bus.py']) {
  const data = await readFile(new URL(`../../engine/${name}`, import.meta.url))
  if (!py.FS.analyzePath('/engine').exists) py.FS.mkdir('/engine')
  py.FS.writeFile(`/engine/${name}`, data)
}
py.FS.writeFile('/bluepill.bin', await readFile(new URL('../../sample/bluepill.bin', import.meta.url)))
const firmwareStart = performance.now()
py.runPython(`
import sys, types
sys.path.insert(0, "/")
capstone = types.ModuleType('capstone')
class NoDisassembler:
    def __init__(self, *args): pass
    def disasm(self, *args, **kwargs): return iter(())
capstone.Cs = NoDisassembler
capstone.CS_ARCH_ARM = capstone.CS_MODE_THUMB = capstone.CS_MODE_MCLASS = 0
sys.modules['capstone'] = capstone
elf_file = types.ModuleType('elftools.elf.elffile')
elf_file.ELFFile = None
sys.modules['elftools.elf.elffile'] = elf_file
compiler = types.ModuleType('engine.compiler')
compiler.BuildError = ValueError
compiler.compile_firmware = None
sys.modules['engine.compiler'] = compiler
from engine import Machine
machine = Machine.from_binary(open('/bluepill.bin', 'rb').read())
logs = []
levels = set()
for i in range(500):
    frame = machine.tick(100, {})
    if frame['serial']:
        print('serial @', frame['time'], frame['serial'].strip())
        logs.append(frame['serial'])
    levels.add(frame['pins']['PB0'])
    if frame['error'] or frame['stopped']:
        raise RuntimeError(frame['error'] or 'Firmware stopped')
    if frame['time'] >= 1200:
        break
print('Virtual time:', frame['time'], 'GPIO PB0 states:', levels)
assert 'LED ON' in ''.join(logs) and 'LED OFF' in ''.join(logs)
assert levels == {0, 1}
machine.cpu.close()
print('Existing Machine/Peripherals + real sample firmware passed')
from time import perf_counter
from statistics import median
boots, runs = [], []
with open('/bluepill.bin', 'rb') as binary:
    firmware = binary.read()
for index in range(5):
    start = perf_counter()
    machine = Machine.from_binary(firmware)
    boot = perf_counter()
    logs, levels = [], set()
    for i in range(500):
        frame = machine.tick(100, {})
        logs.append(frame['serial'])
        levels.add(frame['pins']['PB0'])
        if frame['time'] >= 1200 or frame['stopped'] or frame['error']:
            break
    assert levels == {0, 1} and 'LED ON' in ''.join(logs) and 'LED OFF' in ''.join(logs)
    boots.append((boot - start) * 1000)
    runs.append((perf_counter() - boot) * 1000)
    machine.cpu.close()
print(f'WASM sample median of 5 | boot {median(boots):.1f} ms | run {median(runs):.1f} ms')

`)
console.log(`Firmware experiment total wall time (six samples): ${Math.round(performance.now() - firmwareStart)} ms`)

// Regression check for a known limitation in this upstream WASM module.
// A fault can poison the module; the host must discard its worker.
py.runPython(`
from unicorn import Uc, UcError, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS
from unicorn.arm_const import UC_ARM_REG_R1
cpu = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
cpu.mem_map(0x10000, 4096)
cpu.mem_write(0x10000, b'\\x08\\x68')  # ldr r0, [r1]
cpu.reg_write(UC_ARM_REG_R1, 0x50000000)
try:
    cpu.emu_start(0x10001, 0, count=1)
except UcError:
    pass
finally:
    cpu.close()
`)
if (!runtime.getFatalError()) throw Error('Expected the module to report a fatal WASM trap')
console.log('Known invalid-memory trap detected; discard this runtime instance.')
