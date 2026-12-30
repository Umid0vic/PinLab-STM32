"""Portable STM32F103C8 project exports. Paths are fixed by the kit, never the client."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from .compiler import HAL_DIR, HAL_DRIVER, is_hal, uses_lab_header


def _files():
    for name in ('Makefile', 'README.md', 'SOURCES.md', 'STM32F103C8.ld', 'flash_bluepill.py', 'FLASHING.md'):
        yield HAL_DIR / name
    for folder in ('Drivers', 'Core'):
        for file in sorted((HAL_DIR / folder).rglob('*')):
            if file.is_file() and file.suffix in ('.h', '.c', '.txt', '.md') and file.name != 'main.c':
                yield file


READABLE = {p.name: p for p in _files()
            if p.suffix in ('.c', '.h') and p.is_relative_to(HAL_DIR / HAL_DRIVER)}
READABLE.update({name: HAL_DIR / 'Core' / part / name for name, part in
                 [('stm32f1xx_hal_conf.h', 'Inc'), ('startup.c', 'Src')]})


def export_project(source):
    if uses_lab_header(source):
        raise ValueError('The lab.h API is simulator-only. Open a HAL lesson to export a board project.')
    if not is_hal(source):
        raise ValueError('Choose an STM32 HAL example or include "stm32f1xx_hal.h" in main.c.')
    if len(source.encode()) > 131072 or '\0' in source:
        raise ValueError('Expected C source of at most 128 KiB.')
    buf = BytesIO()
    with ZipFile(buf, 'w', compression=ZIP_DEFLATED) as out:
        for path in _files():
            out.write(path, 'BluePill/' + path.relative_to(HAL_DIR).as_posix())
        out.writestr('BluePill/Core/Src/main.c', source)
    return buf.getvalue()
