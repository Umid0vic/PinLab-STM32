"""Integration checks for flash formats and the standalone ST-LINK helper.

The programmer lookup and subprocess are mocked for every CLI invocation.
"""
import hashlib
from contextlib import redirect_stderr, redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
from struct import pack, pack_into
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from engine import Machine
from engine.compiler import compile_firmware
from engine.firmware import flash_bytes, flash_package, hex_text
from engine.hal import flash_bluepill as cli

FLASH = 0x08000000
STACK = 0x20005000
# Initial SP, Thumb reset address and a two-byte self-branch.
IMAGE = pack('<IIH', STACK, FLASH + 9, 0xE7FE)


def hex_record(offset, kind, payload=b''):
    """Build individual records independently for sparse and malformed fixtures."""
    row = pack('>BHB', len(payload), offset, kind) + payload
    return b':' + row.hex().encode() + b'%02X\n' % (-sum(row) & 255)


def single_segment_elf():
    ident = b'\x7fELF\x01\x01\x01'
    header = pack('<16sHHIIIIIHHHHHH', ident, 2, 40, 1, FLASH + 9, 52, 0, 0,
                  52, 32, 1, 0, 0, 0)
    segment = pack('<8I', 1, 84, FLASH, FLASH, len(IMAGE), len(IMAGE), 5, 4)
    return header + segment + IMAGE


class FirmwareTests(unittest.TestCase):
    def test_hal_elf_boots_as_raw_flash(self):
        # The mutable initial value must come from the physical flash address
        # of .data, even though its virtual address is in SRAM.
        source = r'''
#include "stm32f1xx_hal.h"

static uint8_t greeting[] = "Boot\r\n";
int main(void) {
    HAL_Init();
    __HAL_RCC_USART1_CLK_ENABLE();
    UART_HandleTypeDef uart = {0};
    uart.Instance = USART1;
    uart.Init.BaudRate = 115200;
    uart.Init.Mode = UART_MODE_TX;
    if (HAL_UART_Init(&uart) != HAL_OK) return 1;
    for (;;) {
        HAL_UART_Transmit(&uart, greeting, sizeof greeting - 1, 20);
        greeting[0] = 'R';
        HAL_Delay(50);
    }
}
'''
        elf, _ = compile_firmware(source)
        image = flash_bytes(elf, 'elf')
        board = Machine.from_binary(image)
        self.assertEqual(board.tick(0, {})['registers']['sp'], STACK)
        state = board.tick(80, {})
        self.assertEqual(state['serial'], 'Boot\r\nRoot\r\n')
        self.assertFalse(state['error'])
        self.assertFalse(state['stopped'])
        self.assertEqual(state['line'], 0)
        self.assertEqual(flash_bytes(hex_text(image).encode(), 'hex'), image)

    def test_elf_header_and_segment_bounds(self):
        elf = single_segment_elf()
        self.assertEqual(flash_bytes(elf, 'elf'), IMAGE)
        for offset, fmt, value in [
            (4, 'B', 2), (5, 'B', 2), (16, 'H', 1), (18, 'H', 3),
            (28, 'I', len(elf)), (42, 'H', 24), (44, 'H', 129),
            (56, 'I', len(elf)), (60, 'I', STACK - 4),
            (64, 'I', FLASH - 1), (72, 'I', len(IMAGE) - 1),
        ]:
            with self.subTest(offset=offset):
                invalid = bytearray(elf)
                pack_into('<' + fmt, invalid, offset, value)
                with self.assertRaises(ValueError):
                    flash_bytes(bytes(invalid), 'elf')
        with self.assertRaises(ValueError):
            flash_bytes(elf[:-1], 'elf')

    def test_bin_and_hex_round_trip(self):
        for size in (10, 16, 17, 65536):
            with self.subTest(size=size):
                image = IMAGE.ljust(size, b'\xA5')
                self.assertEqual(flash_bytes(image, 'bin'), image)
                text = hex_text(image)
                self.assertTrue(text.startswith(':020000040800F2\n'))
                self.assertTrue(text.endswith(':00000001FF\n'))
                self.assertEqual(flash_bytes(text.replace('\n', '\r\n').encode(), 'hex'), image)

    def test_sparse_hex_and_missing_reset_instruction(self):
        prefix = hex_record(0, 4, b'\x08\x00')
        vectors = hex_record(0, 0, pack('<II', STACK, FLASH + 17))
        code = hex_record(16, 0, b'\xFE\xE7')
        eof = hex_record(0, 1)
        sparse = flash_bytes(prefix + vectors + code + eof, 'hex')
        self.assertEqual(sparse, pack('<II', STACK, FLASH + 17) + b'\xff' * 8 + b'\xfe\xe7')
        with self.assertRaisesRegex(ValueError, 'Incomplete'):
            flash_bytes(prefix + vectors + hex_record(24, 0, b'\x00') + eof, 'hex')

    def test_invalid_hex_records(self):
        prefix, data, eof = hex_text(IMAGE).encode().splitlines(keepends=True)
        for tag, payload in {
            'checksum': prefix + data[:-3] + b'00\n' + eof,
            'non-hex': prefix + data.replace(b'FE', b'XX') + eof,
            'missing EOF': prefix + data,
            'after EOF': prefix + data + eof + data,
            'overlap': prefix + data + data + eof,
            'before flash': data + eof,
            'past flash': prefix + data + hex_record(65535, 0, b'xx') + eof,
            'unsupported record': prefix + data + hex_record(0, 7) + eof,
        }.items():
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                flash_bytes(payload, 'hex')

    def test_invalid_vectors_rejected_before_packaging(self):
        for tag, image in {
            'empty': b'',
            'too long': IMAGE.ljust(65537, b'\x00'),
            'SP alignment': pack('<I', STACK - 1) + IMAGE[4:],
            'SP above SRAM': pack('<I', STACK + 4) + IMAGE[4:],
            'SP below SRAM': pack('<I', 0x1ffffffc) + IMAGE[4:],
            'not Thumb': pack('<IIH', STACK, FLASH + 8, 0xe7fe),
            'inside vectors': pack('<IIH', STACK, FLASH + 5, 0xe7fe),
            'past image': pack('<IIH', STACK, FLASH + 11, 0xe7fe),
            'partial instruction': IMAGE[:-1],
        }.items():
            with self.subTest(tag=tag):
                with self.assertRaises(ValueError):
                    cli.validate_image(image)
                with self.assertRaises(ValueError):
                    flash_bytes(image, 'bin')
                with self.assertRaises(ValueError):
                    flash_package(image)

    def test_zip_contains_matching_images_digest_helper_and_notices(self):
        with ZipFile(BytesIO(flash_package(IMAGE))) as package:
            self.assertIsNone(package.testzip())
            self.assertEqual(set(package.namelist()), {
                'BluePill/bluepill.bin', 'BluePill/bluepill.hex', 'BluePill/bluepill.sha256',
                'BluePill/flash_bluepill.py', 'BluePill/FLASHING.md', 'BluePill/SOURCES.md',
                'BluePill/Drivers/CMSIS/LICENSE.txt',
                'BluePill/Drivers/CMSIS/Device/ST/STM32F1xx/License.md',
                'BluePill/Drivers/STM32F1xx_HAL_Driver/LICENSE.md',
            })
            self.assertEqual(package.read('BluePill/bluepill.bin'), IMAGE)
            self.assertEqual(flash_bytes(package.read('BluePill/bluepill.hex'), 'hex'), IMAGE)
            digest = package.read('BluePill/bluepill.sha256').decode().strip()
            self.assertEqual(digest, hashlib.sha256(IMAGE).hexdigest())
            self.assertEqual(package.read('BluePill/flash_bluepill.py'), Path(cli.__file__).read_bytes())


class FlashHelperTests(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.path = Path(work.name) / 'Image with spaces.bin'
        self.path.write_bytes(IMAGE)
        self.digest = hashlib.sha256(IMAGE).hexdigest()
        self.manifest = self.path.with_suffix('.sha256')
        self.manifest.write_text(self.digest + '\n', encoding='ascii')
        self.stdout, self.stderr = StringIO(), StringIO()
        self.programmer = '/mock path/STM32_Programmer_CLI'
        self.which = self.enterContext(patch.object(cli.shutil, 'which', return_value=self.programmer))
        self.run = self.enterContext(patch.object(cli.subprocess, 'run', autospec=True))
        self.run.return_value.returncode = 0

    def invoke(self, *args):
        argv = ['flash_bluepill.py', str(self.path), *args]
        with patch.object(cli.sys, 'argv', argv), redirect_stdout(self.stdout), redirect_stderr(self.stderr):
            return cli.main()

    def test_default_dry_run_never_looks_for_a_programmer(self):
        self.assertEqual(self.invoke(), 0)
        self.which.assert_not_called()
        self.run.assert_not_called()
        output = self.stdout.getvalue()
        self.assertIn('Dry run complete', output)
        self.assertIn(self.digest, output)
        self.assertIn('0x08000009', output)

    def test_flash_uses_exact_swd_write_verify_reset_arguments(self):
        self.assertEqual(self.invoke('--flash', '--serial', 'A01234', '--cli', 'AlternateCLITool'), 0)
        self.which.assert_called_once_with('AlternateCLITool')
        self.run.assert_called_once_with([
            self.programmer, '-c', 'port=SWD', 'freq=1000', 'sn=A01234',
            '-w', str(self.path.resolve()), '0x08000000', '-v', '-rst',
        ], check=False)

    def test_programmer_failure_is_returned(self):
        self.run.return_value.returncode = 7
        self.assertEqual(self.invoke('--flash'), 7)
        self.which.assert_called_once_with('STM32_Programmer_CLI')
        self.run.assert_called_once_with([
            self.programmer, '-c', 'port=SWD', 'freq=1000',
            '-w', str(self.path.resolve()), '0x08000000', '-v', '-rst',
        ], check=False)

    def test_modified_image_never_reaches_programmer(self):
        self.path.write_bytes(IMAGE + b'\x00')
        with self.assertRaises(SystemExit):
            self.invoke('--flash')
        self.assertIn('differs', self.stderr.getvalue())
        self.which.assert_not_called()
        self.run.assert_not_called()

    def test_bad_arguments_or_missing_programmer(self):
        with self.assertRaises(SystemExit):
            self.invoke('--flash', '--serial', 'bad-probe')
        self.which.return_value = None
        with self.assertRaises(SystemExit):
            self.invoke('--flash')
        self.run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
