"""Bounded ARM executable import. Only validated flash bytes enter the emulator."""
from hashlib import sha256
from io import BytesIO
from struct import unpack_from
from zipfile import ZIP_DEFLATED, ZipFile

from .hal.flash_bluepill import FLASH, SIZE, SRAM, RAM_SIZE, validate_image
from .compiler import HAL_DIR

MAX_ELF = 16 << 20


def _place(image, used, address, data):
    lo = address - FLASH
    hi = lo + len(data)
    if not 0 <= lo < hi <= SIZE:
        raise ValueError('The image must fit in 64 KiB of main flash starting at 0x08000000.')
    if any(used[lo:hi]):
        raise ValueError('Overlapping load ranges in the firmware image.')
    image[lo:hi] = data
    used[lo:hi] = b'\1' * len(data)


def _elf(data, image, used):
    # ELF32 little endian executable for ARM. No DWARF, strings or symbol tables
    # are processed. Use physical load addresses, including the .data initializer.
    if len(data) < 52 or data[:7] != b'\x7fELF\1\1\1':
        raise ValueError('Choose a little-endian 32-bit ARM ELF file.')
    kind, machine, version, _, offset = unpack_from('<HHIII', data, 16)
    stride, count = unpack_from('<HH', data, 42)
    if (kind, machine, version) != (2, 40, 1) or stride != 32 or not 1 <= count <= 128:
        raise ValueError('Choose a linked ARM executable with an ELF32 program table.')
    if offset < 52 or offset + stride * count > len(data):
        raise ValueError('Incomplete program table in the ELF file.')
    for i in range(count):
        kind, start, va, pa, size, mem = unpack_from('<6I', data, offset + stride * i)
        if kind != 1 or not mem and not size:
            continue
        if not (FLASH <= va and va + mem <= FLASH + SIZE or SRAM <= va and va + mem <= SRAM + RAM_SIZE):
            raise ValueError('A program segment exceeds the STM32F103C8 memory map.')
        if size > mem or size and start + size > len(data):
            raise ValueError('The ELF contains an invalid load segment.')
        if size:
            _place(image, used, pa, data[start:start + size])


def _hex(data, image, used):
    if len(data) > 1024 * 1024:
        raise ValueError('HEX file exceeds 1 MiB.')
    base, end = 0, False
    for i, line in enumerate(data.splitlines(), 1):
        if not line.strip():
            continue
        if end or line[:1] != b':' or len(line) > 521:
            raise ValueError(f'Unexpected Intel HEX data on line {i}.')
        try:
            rec = bytes.fromhex(line[1:].decode('ascii'))
        except (UnicodeError, ValueError):
            raise ValueError(f'Invalid Intel HEX digits on line {i}.') from None
        if len(rec) < 5 or rec[0] + 5 != len(rec) or sum(rec) & 255:
            raise ValueError(f'Check the Intel HEX length and checksum on line {i}.')
        address = int.from_bytes(rec[1:3], 'big')
        kind, block = rec[3], rec[4:-1]
        if kind == 0:
            _place(image, used, base + address, block)
        elif kind == 1 and not block and not address:
            end = True
        elif kind in (2, 4) and len(block) == 2 and not address:
            base = int.from_bytes(block, 'big') << (4 if kind == 2 else 16)
        elif not (kind in (3, 5) and len(block) == 4 and not address):
            raise ValueError(f'Unsupported Intel HEX record on line {i}.')
    if not end:
        raise ValueError('Missing Intel HEX end-of-file record.')


def flash_bytes(data, kind):
    if len(data) > MAX_ELF:
        raise ValueError('Firmware file exceeds 16 MiB.')
    if kind == 'bin':
        validate_image(data)
        return data
    if kind not in ('elf', 'hex'):
        raise ValueError('Choose .elf, .hex or .bin firmware.')
    image = bytearray(b'\xff' * SIZE)
    used = bytearray(SIZE)
    (_elf if kind == 'elf' else _hex)(data, image, used)
    output = bytes(image[:used.rfind(b'\1') + 1])
    _, reset = validate_image(output)
    if not all(used[:8]) or not all(used[reset-1-FLASH:reset+1-FLASH]):
        raise ValueError('Incomplete vector table or reset instruction.')
    return output


def hex_text(image):
    def line(kind, address, payload=b''):
        lead = bytes([len(payload)]) + address.to_bytes(2, 'big') + bytes([kind]) + payload
        return ':' + (lead + bytes([-sum(lead) & 255])).hex().upper() + '\n'
    return (line(4, 0, b'\x08\x00') +
            ''.join(line(0, i, image[i:i+16]) for i in range(0, len(image), 16)) + line(1, 0))


def flash_package(image):
    validate_image(image)
    buf = BytesIO()
    with ZipFile(buf, 'w', compression=ZIP_DEFLATED) as out:
        out.writestr('BluePill/bluepill.bin', image)
        out.writestr('BluePill/bluepill.hex', hex_text(image))
        out.writestr('BluePill/bluepill.sha256', sha256(image).hexdigest() + '\n')
        for name in ['flash_bluepill.py', 'FLASHING.md', 'SOURCES.md']:
            out.write(HAL_DIR / name, 'BluePill/' + name)
        for file in (HAL_DIR / 'Drivers').rglob('*'):
            if file.is_file() and file.name.lower().startswith('license.'):
                out.write(file, 'BluePill/' + str(file.relative_to(HAL_DIR)))
    return buf.getvalue()
