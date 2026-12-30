"""Check an STM32F103C8 flash image locally, optionally program it via ST-LINK."""
import argparse
import hashlib
from pathlib import Path
import shutil
import struct
import subprocess
import sys

FLASH = 0x08000000
SIZE = 64 * 1024
SRAM = 0x20000000
RAM_SIZE = 20 * 1024


def validate_image(image):
    if not 8 <= len(image) <= SIZE:
        raise ValueError('Expected an STM32F103C8 image of 8 to 65536 bytes starting at 0x08000000.')
    sp, reset = struct.unpack_from('<II', image)
    if not (SRAM < sp <= SRAM + RAM_SIZE) or sp % 4:
        raise ValueError('The initial stack pointer must be aligned inside STM32F103C8 SRAM.')
    if not reset & 1 or not FLASH + 8 <= reset - 1 <= FLASH + len(image) - 2:
        raise ValueError('The reset vector must point to a Thumb instruction inside the flash image.')
    return sp, reset


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', nargs='?', default='bluepill.bin', type=Path)
    parser.add_argument('--flash', action='store_true',
                        help='Write the specified image over SWD, verify it and reset the target')
    parser.add_argument('--cli', default='STM32_Programmer_CLI', help='Path to STM32CubeProgrammer CLI')
    parser.add_argument('--serial', help='ST-LINK serial number when several probes are attached')
    args = parser.parse_args()
    if args.image.suffix.lower() != '.bin':
        parser.error('Choose the raw .bin file. Use CubeProgrammer directly for HEX or ELF.')
    with args.image.open('rb') as f:
        image = f.read(SIZE + 1)
    sp, reset = validate_image(image)
    digest = hashlib.sha256(image).hexdigest()
    manifest = args.image.with_suffix('.sha256')
    if manifest.is_file() and manifest.read_text(encoding='ascii').strip() != digest:
        parser.error('This file differs from the simulator image. Export a fresh copy or check your build.')
    print(f'{args.image.name}   {len(image)} bytes at 0x{FLASH:08X}')
    print(f'Initial SP 0x{sp:08X}   Reset vector 0x{reset:08X}')
    print(f'SHA-256 {digest}')
    if not args.flash:
        print('Dry run complete. No device accessed. Verify the chip and wiring before using --flash.')
        return 0
    cli = shutil.which(args.cli)
    if not cli:
        parser.error('Install STM32CubeProgrammer and set --cli to its STM32_Programmer_CLI executable.')
    conn = ['-c', 'port=SWD', 'freq=1000']
    if args.serial:
        if not args.serial.isalnum():
            parser.error('Specify an alphanumeric probe serial number.')
        conn.append('sn=' + args.serial)
    # No shell, project build scripts, option-byte changes or mass-erase operations.
    return subprocess.run([cli, *conn, '-w', str(args.image.resolve()), '0x08000000',
                           '-v', '-rst'], check=False).returncode


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError) as error:
        sys.exit(str(error))
