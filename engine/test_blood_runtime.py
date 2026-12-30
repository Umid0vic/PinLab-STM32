"""Check unsigned WebAssembly interop and virtual-time register caching."""
from concurrent.futures import ThreadPoolExecutor
import unittest

from .blood_runtime import u32, u64
from .peripherals import APB2, GPIOB, Peripherals


class BloodRuntimeTests(unittest.TestCase):
    def test_unsigned_values_and_wide_arguments(self):
        self.assertEqual(u32('dma_width_mask', 4), 0xFFFFFFFF)
        self.assertEqual(u64('dma_transfer_addresses', 0, 0xFFFFFFFF, 0xFFFFFFFF, 0, 0),
                         0xFFFFFFFFFFFFFFFF)
        self.assertEqual(u32('timer_counter', 0, 1, 4294967796, 8000000, 7, 999, wide=(2,)), 796)

    def test_parallel_native_instances(self):
        def resolve(level):
            return u32('gpio_levels', 0x33333333, 0x33333333, level, 0, 0, 1)

        with ThreadPoolExecutor(max_workers=4) as executor:
            self.assertEqual(list(executor.map(resolve, range(16))), list(range(16)))

    def test_gpio_b_input_cache_follows_virtual_time(self):
        board = Peripherals()
        board.reg[APB2] |= 1 << 3
        board.echo_on, board.echo_off = 0, 10
        for _ in range(10):
            self.assertTrue(board.read(GPIOB + 8) & (1 << 7))
        board.advance(11)
        self.assertFalse(board.read(GPIOB + 8) & (1 << 7))
