"""Subset of the native Unicorn Python API that PinLab Machine uses."""
import sys
import types

from pyodide.ffi import JsException, create_proxy, to_js
from pinlab_unicorn_js import constants, createCpu


class UcError(Exception):
    pass


class Uc:
    def __init__(self, arch, mode):
        self._cpu = createCpu(arch, mode)
        self._hooks = {}
        self._next_hook = 0

    def _invoke(self, method, *args):
        try:
            return getattr(self._cpu, method)(*args)
        except JsException as exc:
            raise UcError(str(exc)) from exc

    def reg_read(self, register):
        return self._invoke('reg_read', register)

    def reg_write(self, register, value):
        self._invoke('reg_write', register, value)

    def mem_map(self, address, size, perms=7):
        self._invoke('mem_map', address, size, perms)

    def mem_read(self, address, size):
        return bytes(self._invoke('mem_read', address, size).to_py())

    def mem_write(self, address, data):
        self._invoke('mem_write', address, to_js(bytes(data)))

    def emu_start(self, begin, until, timeout=0, count=0):
        self._invoke('emu_start', begin, until, timeout, count)

    def emu_stop(self):
        self._invoke('emu_stop')

    def context_save(self):
        return self._invoke('context_save')

    def context_restore(self, context):
        self._invoke('context_restore', context)

    def ctl_set_cpu_model(self, model):
        # The JS wrapper exposes no CPU model control. Cortex-M3 is the
        # supported target for this trial; use the core's M-class default.
        if model != arm_const.UC_CPU_ARM_CORTEX_M3:
            raise NotImplementedError('Only Cortex-M3 mode is in this experiment')

    def ctl_flush_tb(self):
        # Unicorn invalidates its translation blocks when hooks change. Its
        # explicit flush control is absent in the public JS wrapper.
        pass

    def _add_hook(self, kind, callback, begin, end):
        proxy = create_proxy(callback)
        try:
            hook = self._invoke('hook_add', kind, proxy, begin, end)
        except Exception:
            proxy.destroy()
            raise
        self._next_hook += 1
        self._hooks[self._next_hook] = (hook, proxy)
        return self._next_hook

    def hook_add(self, kind, callback, user_data=None, begin=1, end=0):
        return self._add_hook(kind, lambda *args: callback(self, *args, user_data), begin, end)

    def hook_del(self, key):
        hook, proxy = self._hooks.pop(key)
        try:
            self._invoke('hook_del', hook)
        finally:
            proxy.destroy()

    def close(self):
        if self._cpu is None:
            return
        try:
            for key in list(self._hooks):
                self.hook_del(key)
            self._invoke('close')
        finally:
            # Always release the Python callbacks, including a failed hook.
            for hook, proxy in self._hooks.values():
                proxy.destroy()
            self._hooks.clear()
            self._cpu = None

    def mmio_map(self, address, size, read, read_data, write, write_data):
        self.mem_map(address, size, unicorn.UC_PROT_READ | unicorn.UC_PROT_WRITE)

        def on_read(event, target, width, value):
            data = read(self, target - address, width, read_data)
            self.mem_write(target, data.to_bytes(width, 'little'))

        def on_write(event, target, width, value):
            mask = (1 << (width * 8)) - 1
            write(self, target - address, width, value & mask, write_data)

        self._add_hook(unicorn.UC_HOOK_MEM_READ, on_read, address, address + size - 1)
        self._add_hook(unicorn.UC_HOOK_MEM_WRITE, on_write, address, address + size - 1)


unicorn = types.ModuleType('unicorn')
arm_const = types.ModuleType('unicorn.arm_const')
for name, value in constants.to_py().items():
    module = arm_const if name.startswith('ARM_REG_') else unicorn
    setattr(module, 'UC_' + name, value)
arm_const.UC_CPU_ARM_CORTEX_M3 = 0  # Sentinel; no C CPU-model control is exposed.
unicorn.Uc = Uc
unicorn.UcError = UcError
unicorn.arm_const = arm_const
sys.modules['unicorn'] = unicorn
sys.modules['unicorn.arm_const'] = arm_const
