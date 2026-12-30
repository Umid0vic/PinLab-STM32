"""One Blood WebAssembly model for the native and browser simulators."""
from atexit import register
from functools import lru_cache
from pathlib import Path
from threading import local

try:
    from pinlab_blood import invoke as _browser_invoke
except ModuleNotFoundError as exc:
    if exc.name != 'pinlab_blood':
        raise
    _browser_invoke = None


@lru_cache(maxsize=1)
def _native_module():
    from wasmtime import Engine, Module

    engine = Engine()
    model = Path(__file__).with_name('blood') / 'peripherals.wasm'
    return engine, Module.from_file(engine, str(model))


_thread = local()


def _native_instance():
    # The HTTP service can execute boards in parallel. Each thread owns its
    # Store; all stores use the same compiled, stateless Blood module.
    if not hasattr(_thread, 'instance'):
        from wasmtime import Instance, Store

        engine, module = _native_module()
        store = Store(engine)
        instance = Instance(store, module, [])
        exports = instance.exports(store)
        constructors = exports.get('__wasm_call_ctors')
        if constructors is not None:
            constructors(store)
        _thread.instance = store, exports
    return _thread.instance


@register
def _close_native():
    # Release the main thread store and the compiled module while Wasmtime's
    # C library is still available. Other threads release stores on exit.
    if hasattr(_thread, 'instance'):
        store, exports = _thread.instance
        del _thread.instance, exports
        store.close()
    if _native_module.cache_info().currsize:
        engine, module = _native_module()
        _native_module.cache_clear()
        module.close()
        engine.close()


def _signed(value, width):
    value = int(value) & ((1 << width) - 1)
    return value - (1 << width) if value >= 1 << (width - 1) else value


def _invoke(name, args, wide):
    if _browser_invoke is not None:
        # Pass scalars directly to the JavaScript adapter. WebAssembly i64
        # values cross the browser boundary as BigInt without loss of precision.
        wide_mask = sum(1 << index for index in wide)
        return int(_browser_invoke(name, wide_mask, *args))
    store, exports = _native_instance()
    values = [_signed(value, 64 if index in wide else 32) for index, value in enumerate(args)]
    return int(exports[name](store, *values))


# These exports are pure functions over register snapshots. Reuse an identical
# result across CPU slices instead of paying a host-to-WASM call for every poll.
_CACHEABLE = frozenset({
    'gpio_port_levels', 'gpio_drivers', 'gpio_write', 'timer_pwm_active',
    'clock_aux', 'clock_state', 'clock_core_bus', 'clock_second_bus',
    'adc_sequence', 'adc_start_control', 'uart_status', 'tmp102_word',
    'systick_interval', 'systick_next', 'systick_current',
    'nvic_sources', 'nvic_exception', 'dma_pending', 'dma_ready',
    'dma_transfer_plan', 'dma_width_mask', 'i2c_read', 'spi_read',
})


@lru_cache(maxsize=4096)
def _cached_invoke(name, args, wide):
    return _invoke(name, args, wide)


def _call(name, args, wide):
    if name in _CACHEABLE:
        return _cached_invoke(name, args, wide)
    return _invoke(name, args, wide)


def u32(name, *args, wide=()):
    """Call a model export with unsigned i32 output."""
    return _call(name, args, wide) & 0xFFFFFFFF


def u64(name, *args, wide=()):
    """Call a model export with unsigned i64 output."""
    return _call(name, args, wide) & 0xFFFFFFFFFFFFFFFF
